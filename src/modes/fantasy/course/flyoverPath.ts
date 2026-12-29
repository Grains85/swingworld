// Hole flyover camera path (key O).
//
// The flyover starts exactly at the view the player is looking at (position, look point and lens),
// climbs once, cruises level along the played hole from the ball towards the green, holds over the
// green with the flag in view, and comes back along the same line, descending once onto exactly the
// starting view. Skipping at any time glides back to the starting view without passing it.
//
// The whole flight is baked once, when it starts, into a table of poses every 1/60 s:
//  - the height is one curve built from a dense, widened profile of the ground, the planned trees
//    and the landmarks along the route, smoothed and always above that profile. Nothing is clamped
//    per frame, so steps in the ground (voxel blocks, banks) or crown edges never kink the path;
//  - tall landmarks beside the line are passed by routing sideways around them, not by climbing;
//  - the view turns from the starting view onto the flag and keeps it in the picture until the
//    return begins.
// Everything is a pure function of time, so the path can be sampled per frame in a test.

import { planTrees } from "./treePlan";
import { placeSetPieces } from "./holeSetPieces";
import type { CourseField } from "./courseTerrain";

export type FlyPose = {
  px: number; py: number; pz: number;
  lx: number; ly: number; lz: number;
  fov: number;
};

export type FlySample = { x: number; z: number; tx: number; tz: number };

export type FlyGround = {
  samples: readonly FlySample[];
  pinPos: readonly [number, number];
  sampleHeight: (x: number, z: number) => number;
  readonly waterLevel?: number;
};

/** Something tall the camera must not fly through: a planned tree or a set piece. */
export type FlyObstacle = { x: number; z: number; base: number; top: number; r: number; landmark: boolean };

type V3 = [number, number, number];
type XZ = { x: number; z: number };

type Track = {
  /** position and view direction every H seconds */
  pos: V3[];
  dir: V3[];
  h: number;
  end: FlyPose;
  begin: FlyPose;
  /** seconds of flight before the hold in front of the green (for the closing FOV ease) */
  legS?: number;
};

export type FlyoverPlan = {
  start: FlyPose;
  introS: number;
  cruiseS: number;
  holdS: number;
  outroS: number;
  ground: FlyGround;
  obstacles: FlyObstacle[];
  track: Track;
  pin: V3;
  /** time the return begins */
  returnAt: number;
  /** tall landmarks standing on the flight line, which the camera has to climb over */
  onLine: FlyObstacle[];
  cruiseY: number;
  /** the flight ends over the green and fades back to the starting view */
  fadeEnd: boolean;
  legS: number;
};

export type FlyoverState = {
  plan: FlyoverPlan;
  t: number;
  /** when set, the camera is returning from this pose and time */
  ret: { from: FlyPose; at: number; dur: number; track: Track; fromT: number } | null;
  done: boolean;
  /** when set, a fade back to the starting view began at this time */
  fadeAt: number | null;
  fadeCut: boolean;
  fadeFrom?: FlyPose;
};

const H = 1 / 60;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
/** smootherstep: zero first and second derivative at both ends */
export function smoother(x: number): number {
  const t = clamp01(x);
  return t * t * t * (t * (t * 6 - 15) + 10);
}
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function lerpPose(a: FlyPose, b: FlyPose, t: number): FlyPose {
  return {
    px: lerp(a.px, b.px, t), py: lerp(a.py, b.py, t), pz: lerp(a.pz, b.pz, t),
    lx: lerp(a.lx, b.lx, t), ly: lerp(a.ly, b.ly, t), lz: lerp(a.lz, b.lz, t),
    fov: lerp(a.fov, b.fov, t),
  };
}

const vsub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const vlen = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const vnorm = (a: V3): V3 => { const l = vlen(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const vdot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const vcross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

function dirOf(p: FlyPose): V3 {
  return vnorm([p.lx - p.px, p.ly - p.py, p.lz - p.pz]);
}

/** Turn a towards b by the fraction w of the angle between them. */
function slerpDir(a: V3, b: V3, w: number): V3 {
  const d = Math.min(1, Math.max(-1, vdot(a, b)));
  const th = Math.acos(d);
  if (th < 1e-6) return w < 0.5 ? a : b;
  if (th > Math.PI - 1e-4) {
    // opposite: turn about the world up (or x) axis
    const axis: V3 = Math.abs(a[1]) < 0.9 ? vnorm(vcross(a, [0, 1, 0])) : [1, 0, 0];
    const c = Math.cos(w * th), s = Math.sin(w * th);
    const cr = vcross(axis, a);
    const dt = vdot(axis, a);
    return vnorm([a[0] * c + cr[0] * s + axis[0] * dt * (1 - c), a[1] * c + cr[1] * s + axis[1] * dt * (1 - c), a[2] * c + cr[2] * s + axis[2] * dt * (1 - c)]);
  }
  const s = Math.sin(th);
  const ka = Math.sin((1 - w) * th) / s, kb = Math.sin(w * th) / s;
  return vnorm([a[0] * ka + b[0] * kb, a[1] * ka + b[1] * kb, a[2] * ka + b[2] * kb]);
}

function centreAt(g: FlyGround, s: number): FlySample {
  const S = g.samples;
  const n = S.length - 1;
  const f = clamp01(s) * n;
  const i = Math.min(n - 1, Math.floor(f));
  const k = f - i;
  let tx = lerp(S[i].tx, S[i + 1].tx, k);
  let tz = lerp(S[i].tz, S[i + 1].tz, k);
  const len = Math.hypot(tx, tz) || 1;
  tx /= len; tz /= len;
  return { x: lerp(S[i].x, S[i + 1].x, k), z: S[i].z + (S[i + 1].z - S[i].z) * k, tx, tz };
}

/** Where along the centre line (0..1) the point (x, z) lies. */
export function alongOf(g: FlyGround, x: number, z: number): number {
  const S = g.samples;
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < S.length; i++) {
    const d = (S[i].x - x) ** 2 + (S[i].z - z) ** 2;
    if (d < bestD) { bestD = d; best = i; }
  }
  return best / (S.length - 1);
}

/** Highest ground within r metres around (x, z), so the camera clears rises beside it. */
function highGround(g: FlyGround, x: number, z: number, r: number): number {
  let h = g.sampleHeight(x, z);
  for (let ring = 1; ring <= 2; ring++) {
    const rr = (r * ring) / 2;
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2 + ring * 0.3;
      h = Math.max(h, g.sampleHeight(x + Math.cos(a) * rr, z + Math.sin(a) * rr));
    }
  }
  return h;
}

/** Clearance above the highest nearby ground while cruising: over trees and course furniture. */
export const CRUISE_CLEARANCE_M = 20;
/** Seconds the camera rises where it stands at the start, and descends onto it at the end. */
export const LIFT_S = 3.0;
/** Clearance kept over the top of a planned tree or landmark the camera passes. */
const OBSTACLE_CLEARANCE_M = 6;
/** An obstacle this much taller than the cruise clearance is routed around instead of climbed over. */
const TALL_M = 44;

const obstacleCache = new WeakMap<object, FlyObstacle[]>();

/** Planned trees and set pieces of the hole, when the ground is a CourseField. */
export function flyoverObstacles(g: FlyGround): FlyObstacle[] {
  const anyG = g as object;
  if (!("theme" in anyG) || !("hole" in anyG)) return [];
  const hit = obstacleCache.get(anyG);
  if (hit) return hit;
  const out: FlyObstacle[] = [];
  const field = g as unknown as CourseField;
  try {
    const plan = planTrees(field);
    for (const t of [...plan.trees, ...plan.strategicTrees]) {
      out.push({ x: t.x, z: t.z, base: t.y, top: t.y + t.height, r: t.crownRadius * (t.slim ?? 1), landmark: false });
    }
  } catch { /* a course without a tree plan */ }
  try {
    const sp = placeSetPieces(field);
    for (const p of sp.pillars) out.push({ x: p.x, z: p.z, base: p.y, top: p.y + p.height, r: p.radius, landmark: true });
  } catch { /* none */ }
  obstacleCache.set(anyG, out);
  return out;
}

/** Horizontal cruise route along the centre line, from just behind the ball to short of the green. */
/** A finishing viewpoint in front of the green: far enough back to show the whole green,
 *  its entrance and the surrounding hazards, and low enough for the flag to stand up in the picture. */
const finishCache = new WeakMap<object, { key: string; view: V3 | null }>();
function finishingView(g: FlyGround, ball: { x: number; z: number }, obstacles: FlyObstacle[], from: XZ): V3 | null {
  const key = ball.x + "," + ball.z + "," + g.pinPos[0] + "," + g.pinPos[1];
  const cached = finishCache.get(g);
  if (cached && cached.key === key && obstacles.length > 0) return cached.view;
  const view = chooseFinishingView(g, ball, obstacles, from);
  finishCache.set(g, { key, view });
  return view;
}
function chooseFinishingView(g: FlyGround, ball: { x: number; z: number }, obstacles: FlyObstacle[], from: XZ): V3 | null {
  const pinX = g.pinPos[0], pinZ = g.pinPos[1];
  const ground = g.sampleHeight(pinX, pinZ);
  const total = Math.hypot(ball.x - pinX, ball.z - pinZ);
  if (total < 35) return null;
  const f = g as unknown as Partial<CourseField>;
  const radius = f.hole?.greenRadius ?? 14;
  const distance = Math.min(total * 0.72, Math.max(34, Math.min(38, radius * 1.7 + 8)));
  const height = Math.max(20, Math.min(23, distance * 0.56));
  let bx = from.x - pinX, bz = from.z - pinZ;
  const sPin = alongOf(g, pinX, pinZ);
  const S = g.samples;
  // Approach along the last part of the hole.
  for (let i = S.length - 1; i >= 0; i--) {
    if (i / Math.max(1, S.length - 1) > sPin + 1e-6) continue;
    if (Math.hypot(S[i].x - pinX, S[i].z - pinZ) >= distance * 0.8) {
      bx = S[i].x - pinX; bz = S[i].z - pinZ;
      break;
    }
  }
  const len = Math.hypot(bx, bz) || 1;
  bx /= len; bz /= len;
  let best: V3 | null = null, bestCost = Infinity;
  for (const deg of [0, 12, -12, 24, -24, 36, -36]) {
    const a = deg * Math.PI / 180;
    const x = pinX + (bx * Math.cos(a) - bz * Math.sin(a)) * distance;
    const z = pinZ + (bx * Math.sin(a) + bz * Math.cos(a)) * distance;
    let y = Math.max(ground + height, highGround(g, x, z, 8) + 10);
    for (const o of obstacles) {
      const d = Math.hypot(o.x - x, o.z - z);
      if (d < o.r + 15) y = Math.max(y, o.top + OBSTACLE_CLEARANCE_M);
    }
    // Raise the viewpoint only as much as needed to see the cup and the whole flag.
    for (let k = 1; k < 20; k++) {
      const u = k / 20;
      const sx = lerp(x, pinX, u), sz = lerp(z, pinZ, u);
      const target = ground + 0.3;
      const required = (g.sampleHeight(sx, sz) + 1.0 - target * u) / (1 - u);
      y = Math.max(y, required);
      for (const o of obstacles) {
        if (Math.hypot(o.x - sx, o.z - sz) < o.r * 0.85) {
          y = Math.max(y, (o.top + 1 - target * u) / (1 - u));
        }
      }
    }
    const cost = Math.abs(deg) * 0.13 + Math.max(0, y - ground - height) * 1.8;
    if (cost < bestCost) { bestCost = cost; best = [x, y, z]; }
  }
  return best;
}

function cruiseRoute(g: FlyGround, ball: { x: number; z: number }): XZ[] {
  const sBall = alongOf(g, ball.x, ball.z);
  const sPin = alongOf(g, g.pinPos[0], g.pinPos[1]);
  // Stop along the centre line before the green, leaving room for the finishing view.
  const finishing = finishingView(g, ball, flyoverObstacles(g), g.samples[Math.round(sBall * (g.samples.length - 1))]);
  let sStop = sPin - 0.1;
  if (finishing) {
    const S = g.samples;
    const dEnd = Math.hypot(finishing[0] - g.pinPos[0], finishing[2] - g.pinPos[1]);
    for (let i = Math.min(S.length - 1, Math.round(sPin * (S.length - 1))); i >= 0; i--) {
      if (Math.hypot(S[i].x - g.pinPos[0], S[i].z - g.pinPos[1]) >= dEnd + 12) {
        sStop = i / (S.length - 1);
        break;
      }
    }
  }
  const sEnd = Math.max(sBall + 0.02, sStop);
  const N = 120;
  const pts: XZ[] = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const p = centreAt(g, lerp(sBall, sEnd, u));
    pts.push({ x: p.x, z: p.z });
  }
  // smooth the centre line a little so bends are gentle
  for (let pass = 0; pass < 3; pass++) {
    const next = pts.map((p) => ({ ...p }));
    for (let i = 2; i < N - 1; i++) {
      next[i].x = (pts[i - 2].x + 2 * pts[i - 1].x + 3 * pts[i].x + 2 * pts[i + 1].x + pts[i + 2].x) / 9;
      next[i].z = (pts[i - 2].z + 2 * pts[i - 1].z + 3 * pts[i].z + 2 * pts[i + 1].z + pts[i + 2].z) / 9;
    }
    pts.splice(0, pts.length, ...next);
  }
  return pts;
}

function polyLength(pts: XZ[]): number[] {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
  return cum;
}


function isTall(o: FlyObstacle): boolean {
  return o.top - o.base > TALL_M;
}

/**
 * Sideways offsets that carry the route around tall landmarks. Returns the holes' landmarks that
 * stand on the line itself (their middle within a few metres of it), which cannot be passed beside.
 */
function routeAroundTall(route: XZ[], obs: FlyObstacle[]): { route: XZ[]; onLine: FlyObstacle[] } {
  const n = route.length;
  const off = route.map(() => ({ x: 0, z: 0 }));
  const onLine: FlyObstacle[] = [];
  for (const o of obs) {
    if (!isTall(o)) continue;
    let near = 0, nearD = Infinity;
    for (let i = 0; i < n; i++) {
      const d = Math.hypot(route[i].x + off[i].x - o.x, route[i].z + off[i].z - o.z);
      if (d < nearD) { nearD = d; near = i; }
    }
    const clear = o.r + 10;
    if (nearD >= clear) continue;
    const a = route[Math.max(0, near - 2)], b = route[Math.min(n - 1, near + 2)];
    let tx = b.x - a.x, tz = b.z - a.z;
    const tl = Math.hypot(tx, tz) || 1;
    tx /= tl; tz /= tl;
    const nx = -tz, nz = tx;
    const px = route[near].x + off[near].x, pz = route[near].z + off[near].z;
    const side = (px - o.x) * nx + (pz - o.z) * nz;
    if (Math.hypot(o.x - route[near].x, o.z - route[near].z) < Math.max(4, o.r * 0.35)) onLine.push(o);
    const sgn = side >= 0 ? 1 : -1;
    const shift = clear - Math.abs(side);
    // spread the sideways bend over a long stretch of the route (about 70 m each way)
    let span = 2;
    let acc = 0;
    for (let i = near + 1; i < n && acc < 70; i++) { acc += Math.hypot(route[i].x - route[i - 1].x, route[i].z - route[i - 1].z); span = i - near; }
    span = Math.max(span, 4);
    for (let i = 0; i < n; i++) {
      const k = Math.abs(i - near) / span;
      if (k >= 1) continue;
      const w = 0.5 + 0.5 * Math.cos(Math.PI * k);
      off[i].x += nx * sgn * shift * w;
      off[i].z += nz * sgn * shift * w;
    }
  }
  return { route: route.map((p, i) => ({ x: p.x + off[i].x, z: p.z + off[i].z })), onLine };
}

/** Height the camera needs at (x, z): above the nearby ground and above anything tall there. */
function needAt(g: FlyGround, obs: FlyObstacle[], x: number, z: number): number {
  let need = highGround(g, x, z, 14) + CRUISE_CLEARANCE_M;
  for (const o of obs) {
    const d = Math.hypot(o.x - x, o.z - z);
    const reach = o.r + 3;
    if (d < reach) need = Math.max(need, o.top + OBSTACLE_CLEARANCE_M);
    else if (d < reach + 12) {
      const w = 1 - smoother((d - reach) / 12);
      need = Math.max(need, lerp(need, o.top + OBSTACLE_CLEARANCE_M, w));
    }
  }
  return need;
}

/** Gaussian smoothing of a series, edges held. */

/**
 * One height curve over the samples: a single climb from y0 up to a level cruise height that clears
 * everything along the route, then a single descent to y1. The requirement is widened and smoothed
 * first. The ends themselves are the player's own view and are left as they are; the climb has to be
 * above the requirement from `clearFrom` on, and the descent until `clearTo`.
 */
/** First sample farther than d metres (horizontally) from `from`. */

// ---------- view ----------

/** Direction from pos that looks at the flag with the flag a little above the middle of the picture. */
function lookAtPin(pos: V3, pin: V3): V3 {
  return vnorm(vsub(pin, pos));
}

function sampleTrack(tr: Track, t: number): FlyPose {
  const f = Math.max(0, t / tr.h);
  const last = tr.pos.length - 1;
  if (f >= last) return { ...tr.end };
  const i = Math.min(last - 1, Math.floor(f));
  const k = f - i;
  const p: V3 = [lerp(tr.pos[i][0], tr.pos[i + 1][0], k), lerp(tr.pos[i][1], tr.pos[i + 1][1], k), lerp(tr.pos[i][2], tr.pos[i + 1][2], k)];
  const d = slerpDir(tr.dir[i], tr.dir[i + 1], k);
  const dist = 60;
  // Ease the lens in from the player's FOV to 43 degrees over the last two seconds of flight,
  // so the green fills more of the frame while the camera settles in front of it.
  let fov = tr.begin.fov;
  if (tr.legS !== undefined) {
    // Wider lens through the flight so tall trees and landmarks beside the hole stay small in
    // frame; starts at the player's own lens and settles to 58 degrees for the green view.
    const wide = Math.max(tr.begin.fov, 66);
    const up = smoother(t / 2.0);
    const down = smoother((t - (tr.legS - 2.5)) / 2.5);
    fov = lerp(lerp(tr.begin.fov, wide, up), 58, down);
  }
  return { px: p[0], py: p[1], pz: p[2], lx: p[0] + d[0] * dist, ly: p[1] + d[1] * dist, lz: p[2] + d[2] * dist, fov };
}

/** Smooth a series of directions. */
function smoothDirs(dirs: V3[], sigma: number, passes = 2): V3[] {
  let cur = dirs;
  const rad = Math.ceil(sigma * 3);
  for (let pass = 0; pass < passes; pass++) {
    cur = cur.map((_, i) => {
      let s: V3 = [0, 0, 0];
      for (let j = -rad; j <= rad; j++) {
        const q = Math.min(cur.length - 1, Math.max(0, i + j));
        const w = Math.exp(-(j * j) / (2 * sigma * sigma));
        s = [s[0] + cur[q][0] * w, s[1] + cur[q][1] * w, s[2] + cur[q][2] * w];
      }
      return vnorm(s);
    });
  }
  return cur;
}

// ---------- one smooth curve from the starting view ----------

const V_MAX = 50; // m/s (limit 55)
const A_MAX = 22; // m/s^2 (limit 28)

const PEAK_A = 5.7736;

/** Shortest time for a rest-to-rest minimum-jerk move of length L within the speed and accel limits. */

type P3 = { x: number; y: number; z: number };

/** Centripetal Catmull-Rom through the points, sampled densely. */
function catmullRom(pts: P3[], per = 12): P3[] {
  if (pts.length < 2) return pts.map((p) => ({ ...p }));
  const ext = [pts[0], ...pts, pts[pts.length - 1]];
  const out: P3[] = [];
  const tj = (ti: number, a: P3, b: P3) => ti + Math.sqrt(Math.max(1e-6, Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)));
  for (let i = 1; i < ext.length - 2; i++) {
    const p0 = ext[i - 1], p1 = ext[i], p2 = ext[i + 1], p3 = ext[i + 2];
    const t0 = 0, t1 = tj(t0, p0, p1), t2 = tj(t1, p1, p2), t3 = tj(t2, p2, p3);
    const last = i === ext.length - 3;
    const steps = per;
    for (let k = 0; k < steps + (last ? 1 : 0); k++) {
      const t = t1 + ((t2 - t1) * k) / steps;
      const mix = (a: P3, b: P3, ta: number, tb: number): P3 => {
        const w = tb > ta ? (t - ta) / (tb - ta) : 0;
        return { x: lerp(a.x, b.x, w), y: lerp(a.y, b.y, w), z: lerp(a.z, b.z, w) };
      };
      const a1 = mix(p0, p1, t0, t1), a2 = mix(p1, p2, t1, t2), a3 = mix(p2, p3, t2, t3);
      const b1 = mix(a1, a2, t0, t2), b2 = mix(a2, a3, t1, t3);
      out.push(mix(b1, b2, t1, t2));
    }
  }
  return out;
}

function arcCum(pts: P3[]): number[] {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y, pts[i].z - pts[i - 1].z));
  return cum;
}

function arcAt(pts: P3[], cum: number[], d: number): P3 {
  const total = cum[cum.length - 1];
  const s = Math.min(total, Math.max(0, d));
  let lo = 1, hi = cum.length - 1;
  while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < s) lo = m + 1; else hi = m; }
  const i = lo - 1;
  const a = cum[i], b = cum[lo];
  const h = b - a;
  const k = h > 0 ? (s - a) / h : 0;
  const n = pts.length;
  const P0 = pts[Math.max(0, i - 1)], P1 = pts[i], P2 = pts[lo], P3p = pts[Math.min(n - 1, lo + 1)];
  // cubic Hermite with Catmull-Rom tangents (per unit arc), C1 across samples
  const m1 = { x: (P2.x - P0.x) / 2, y: (P2.y - P0.y) / 2, z: (P2.z - P0.z) / 2 };
  const m2 = { x: (P3p.x - P1.x) / 2, y: (P3p.y - P1.y) / 2, z: (P3p.z - P1.z) / 2 };
  const k2 = k * k, k3 = k2 * k;
  const h00 = 2 * k3 - 3 * k2 + 1, h10 = k3 - 2 * k2 + k, h01 = -2 * k3 + 3 * k2, h11 = k3 - k2;
  return {
    x: h00 * P1.x + h10 * m1.x + h01 * P2.x + h11 * m2.x,
    y: h00 * P1.y + h10 * m1.y + h01 * P2.y + h11 * m2.y,
    z: h00 * P1.z + h10 * m1.z + h01 * P2.z + h11 * m2.z,
  };
}

/** Turn-rate limit (deg/s) for the view. */
const TURN_MAX = 30;

function angBetween(a: V3, b: V3): number {
  return Math.acos(Math.min(1, Math.max(-1, vdot(a, b))));
}

/**
 * View directions along the flight: starts at the starting view, turns onto the flag, follows it,
 * and turns back to the starting view before the end. Smoothed, then limited to TURN_MAX.
 */
function viewDirs(pos: V3[], pin: V3, d0: V3, endAtStart: boolean, holdFrom: number, holdTo: number): V3[] {
  const n = pos.length;
  const raw: V3[] = pos.map((p, i) => {
    const toPin = lookAtPin(p, pin);
    if (i >= holdFrom || holdFrom <= 1) return toPin;
    const j = Math.min(n - 1, i + 6);
    const k = Math.max(0, i - 2);
    const fwd: V3 = [pos[j][0] - pos[k][0], (pos[j][1] - pos[k][1]) * 0.3, pos[j][2] - pos[k][2]];
    if (Math.hypot(fwd[0], fwd[2]) < 0.5) return toPin;
    const f = vnorm(fwd);
    // early and middle flight: look along the route, so the flag sits off centre and the
    // hole ahead (corner, landing area) stays in frame; blend onto the flag before the hold
    const u = i / holdFrom;
    const w = smoother((u - 0.62) / 0.36);
    return slerpDir(f, toPin, 0.25 + 0.75 * w);
  });
  let dirs = smoothDirs(raw, 0.35 / H, 2);
  const turnN = Math.round(2.4 / H);
  dirs = dirs.map((d, i) => {
    let q = d;
    if (i < turnN) q = slerpDir(d, d0, 1 - smoother(i / turnN));
    if (endAtStart && i > holdTo) {
      const w = (i - holdTo) / Math.max(1, n - 1 - holdTo);
      q = slerpDir(q, d0, smoother((w - 0.35) / 0.65));
    }
    return q;
  });
  void holdFrom;
  dirs = smoothDirs(dirs, 0.15 / H, 1);
  dirs[0] = d0;
  if (endAtStart) dirs[n - 1] = d0;
  // rate limit: forward and backward passes pull fast turns apart in time
  const maxStep = (TURN_MAX * Math.PI) / 180 * H;
  for (let pass = 0; pass < 6; pass++) {
    let worst = 0;
    for (let i = 1; i < n; i++) worst = Math.max(worst, angBetween(dirs[i - 1], dirs[i]));
    if (worst <= maxStep * 1.02) break;
    dirs = smoothDirs(dirs, 0.2 / H, 1);
    dirs[0] = d0;
    if (endAtStart) dirs[n - 1] = d0;
  }
  return dirs;
}


/**
 * Speed along the arc: limited by V_MAX, by lateral acceleration v^2 * curvature, and by
 * tangential acceleration. Starts and ends at rest with the acceleration easing in (jerk-limited).
 */
type SpeedProf = { T: number; t: number[]; s: number[]; v: number[]; m: number[] };

function speedProfile(pts: P3[], cum: number[]): SpeedProf {
  const L = cum[cum.length - 1];
  const N = Math.max(80, Math.ceil(L / 0.75));
  const ds = L / N;
  const P: P3[] = [];
  for (let i = 0; i <= N; i++) P.push(arcAt(pts, cum, i * ds));
  const v = new Array<number>(N + 1).fill(V_MAX);
  const A_LAT = 15;
  for (let i = 2; i < N - 1; i++) {
    const a = P[i - 2], b = P[i], c = P[i + 2];
    const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z;
    const wx = c.x - b.x, wy = c.y - b.y, wz = c.z - b.z;
    const lu = Math.hypot(ux, uy, uz) || 1, lw = Math.hypot(wx, wy, wz) || 1;
    const cosang = Math.min(1, Math.max(-1, (ux * wx + uy * wy + uz * wz) / (lu * lw)));
    const kappa = Math.acos(cosang) / ((lu + lw) / 2);
    if (kappa > 1e-6) v[i] = Math.min(v[i], Math.sqrt(A_LAT / kappa));
  }
  // spread low limits to neighbours so the limit itself changes gently
  for (let pass = 0; pass < 6; pass++) {
    const c = v.slice();
    for (let i = 1; i < N; i++) v[i] = Math.min(c[i], Math.min(c[i - 1], c[i + 1]) + 0.6);
  }
  v[0] = 0;
  v[N] = 0;
  const A_T = 8;
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 1; i <= N; i++) v[i] = Math.min(v[i], Math.sqrt(v[i - 1] * v[i - 1] + 2 * A_T * ds));
    for (let i = N - 1; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] * v[i + 1] + 2 * A_T * ds));
  }
  const t = [0];
  for (let i = 1; i <= N; i++) {
    const vm = (v[i] + v[i - 1]) / 2;
    t.push(t[i - 1] + (2 * ds) / Math.max(v[i] + v[i - 1], 1e-6));
    void vm;
  }
  // near rest the trapezoid overestimates time a little; fine
  let T = t[N];
  const s: number[] = [];
  for (let i = 0; i <= N; i++) s.push(i * ds);
  // stretch to at least the minimum-jerk duration for the length, and scale time so the
  // start and end accelerate gently
  const Tmin = Math.max(4, Math.sqrt((PEAK_A * L) / A_MAX) * 0.6);
  if (T < Tmin) {
    const k = Tmin / T;
    for (let i = 0; i <= N; i++) { t[i] *= k; v[i] /= k; }
    T = Tmin;
  }
  // monotone cubic (Fritsch-Carlson) tangents: smooth speed, no overshoot
  const m = new Array<number>(N + 1).fill(0);
  const dl: number[] = [];
  for (let i = 0; i < N; i++) dl.push((s[i + 1] - s[i]) / Math.max(1e-9, t[i + 1] - t[i]));
  for (let i = 1; i < N; i++) m[i] = dl[i - 1] * dl[i] <= 0 ? 0 : (dl[i - 1] + dl[i]) / 2;
  m[0] = 0;
  m[N] = 0;
  for (let i = 0; i < N; i++) {
    if (dl[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
    const a = m[i] / dl[i], b = m[i + 1] / dl[i];
    const q = a * a + b * b;
    if (q > 9) { const tau = 3 / Math.sqrt(q); m[i] = tau * a * dl[i]; m[i + 1] = tau * b * dl[i]; }
  }
  return { T, t, s, v, m };
}

/** Arc length at time, cubic Hermite between profile samples so speed is continuous. */
function profileAt(pr: SpeedProf, time: number): number {
  const t = pr.t;
  if (time <= 0) return 0;
  if (time >= pr.T) return pr.s[pr.s.length - 1];
  let lo = 1, hi = t.length - 1;
  while (lo < hi) { const m = (lo + hi) >> 1; if (t[m] < time) lo = m + 1; else hi = m; }
  const i = lo - 1;
  const dt = t[i + 1] - t[i];
  const u = dt > 0 ? (time - t[i]) / dt : 0;
  
  const u2 = u * u, u3 = u2 * u;
  const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
  return h00 * pr.s[i] + h10 * dt * pr.m[i] + h01 * pr.s[i + 1] + h11 * dt * pr.m[i + 1];
}

export const FLY_CLEARANCE_M = 8;
export const FLY_TAKEOFF_S = 0.9;
export const FLY_TEE_RADIUS_M = 8;
/** Return crosses a whole hole in at most three seconds; forward flight keeps its own lower limit. */
export const FLY_RETURN_SPEED_CAP = 320;

export function flySurface(g: FlyGround, x: number, z: number): number {
  const water = g.waterLevel;
  const ground = g.sampleHeight(x, z);
  return typeof water === "number" && Number.isFinite(water) ? Math.max(ground, water) : ground;
}

/** Smooth acceleration and deceleration around a steady middle, with zero speed at both ends. */
const RETURN_EASE: number[] = (() => {
  const N = 1000, ramp = 0.3;
  const vel = (u: number) => u < ramp ? smoother(u / ramp) : u > 1 - ramp ? smoother((1 - u) / ramp) : 1;
  const c = [0];
  for (let i = 1; i <= N; i++) c.push(c[i - 1] + (vel((i - 1) / N) + vel(i / N)) / (2 * N));
  return c.map((v) => v / c[N]);
})();
function returnEase(u: number): number {
  const x = clamp01(u) * (RETURN_EASE.length - 1);
  const i = Math.min(RETURN_EASE.length - 2, Math.floor(x));
  return lerp(RETURN_EASE[i], RETURN_EASE[i + 1], x - i);
}

export function buildFlyover(start: FlyPose, g: FlyGround, ball: { x: number; z: number }, holeLengthM: number): FlyoverPlan {
  void holeLengthM;
  const obstacles = flyoverObstacles(g);
  const pin: V3 = [g.pinPos[0], g.sampleHeight(g.pinPos[0], g.pinPos[1]) + 2.65, g.pinPos[1]];
  const routed = routeAroundTall(cruiseRoute(g, ball), obstacles);
  const route = routed.route;
  let bendAmount = 0;
  // Doglegs: drift up to 10 m towards the outside of the bend through the middle of the hole,
  // so the turn reads as a turn instead of a straight run at the flag.
  {
    const pinX = g.pinPos[0], pinZ = g.pinPos[1];
    const cx = pinX - ball.x, cz = pinZ - ball.z;
    const cl = Math.hypot(cx, cz) || 1;
    let bend = 0, bendSide = 0;
    for (const q of route) {
      const side = ((q.x - ball.x) * cz - (q.z - ball.z) * cx) / cl;
      if (Math.abs(side) > Math.abs(bend)) { bend = side; bendSide = Math.sign(side); }
    }
    bendAmount = Math.abs(bend);
    if (Math.abs(bend) > 18 && route.length > 2) {
      const cumR = polyLength(route);
      const totalR = cumR[cumR.length - 1] || 1;
      const nx = cz / cl, nz = -cx / cl;
      for (let i = 1; i < route.length; i++) {
        const u = cumR[i] / totalR;
        const w = Math.sin(Math.PI * Math.min(1, Math.max(0, u)));
        const shift = bendSide * 20 * w * w;
        route[i] = { x: route[i].x + nx * shift, z: route[i].z + nz * shift };
      }
    }
  }
  const S0: P3 = { x: start.px, y: start.py, z: start.pz };

  // forward direction of the hole at the ball
  const sBall = alongOf(g, ball.x, ball.z);
  const c0 = centreAt(g, sBall);
  let fx = c0.tx, fz = c0.tz;
  {
    const dx = g.pinPos[0] - start.px, dz = g.pinPos[1] - start.pz;
    if (fx * dx + fz * dz < 0) { fx = -fx; fz = -fz; }
  }
  const ahead = (p: XZ) => (p.x - S0.x) * fx + (p.z - S0.z) * fz;

  // first route point = first point ahead of the camera (at least 12 m ahead)
  let i0 = 0;
  while (i0 < route.length - 2 && ahead(route[i0]) < 12) i0++;
  const fwd = route.slice(i0);

  // horizontal curve: start, a lead point ahead in the start direction, then the route
  const lead: XZ = { x: S0.x + fx * 6, z: S0.z + fz * 6 };
  const horiz: XZ[] = [{ x: S0.x, z: S0.z }];
  if (ahead(fwd[0]) > 10) horiz.push(lead);
  for (const p of fwd) horiz.push({ x: p.x, z: p.z });
  const finish = finishingView(g, ball, obstacles, { x: S0.x, z: S0.z });
  if (finish) {
    horiz.push({ x: finish[0], z: finish[2] });
  }

  // heights: cruise clears the ground and everything along the route
  let cruise = S0.y;
  const needs = horiz.map((p) => needAt(g, obstacles, p.x, p.z));
  for (const v of needs) cruise = Math.max(cruise, v);
  // Composition: doglegs and long holes cruise higher in the middle so the corner,
  // the landing area and the hazards read before the camera turns to the green.
  {
    const holeLen = Math.hypot(g.pinPos[0] - ball.x, g.pinPos[1] - ball.z);
    const mid = horiz[Math.floor(horiz.length / 2)];
    const groundMid = g.sampleHeight(mid.x, mid.z);
    if (bendAmount > 18) cruise = Math.max(cruise, groundMid + 40);
    else if (holeLen > 380) cruise = Math.max(cruise, groundMid + 38);
  }
  const hcum = polyLength(horiz);
  const hLen = hcum[hcum.length - 1] || 1;
  const rise = cruise - S0.y;
  const climbLen = Math.min(hLen * 0.45, Math.max(60, rise * 3.2));

  const ctrl: P3[] = [];
  for (let i = 0; i < horiz.length; i++) {
    const u = hcum[i] / climbLen;
    const y = S0.y + rise * smoother(Math.pow(Math.min(1, u), 0.5));
    if (ctrl.length && Math.hypot(horiz[i].x - ctrl[ctrl.length - 1].x, horiz[i].z - ctrl[ctrl.length - 1].z) < 0.5 && i > 0) continue;
    ctrl.push({ x: horiz[i].x, y: i === 0 && ctrl.length === 0 ? S0.y : Math.max(y, i === 0 ? S0.y : -Infinity), z: horiz[i].z });
  }
  if (finish) {
    // Descend once, smoothly, during the last stretch; keep clear of trees and landmarks.
    const descentLen = Math.min(hLen * 0.55, 150);
    const finalY = Math.min(cruise, finish[1]);
    // ctrl may have dropped duplicate points, so use each control point's distance to the end.
    const tail = new Array<number>(ctrl.length).fill(0);
    for (let i = ctrl.length - 2; i >= 0; i--) tail[i] = tail[i + 1] + Math.hypot(ctrl[i + 1].x - ctrl[i].x, ctrl[i + 1].z - ctrl[i].z);
    const envelope = ctrl.map((q, i) => {
      const w = smoother(1 - tail[i] / Math.max(1, descentLen));
      return lerp(q.y, Math.min(q.y, finalY), w);
    });
    for (let i = 1; i < ctrl.length; i++) {
      const w = smoother(1 - tail[i] / Math.max(1, descentLen));
      if (w <= 0) continue;
      const q = ctrl[i];
      let safe = highGround(g, q.x, q.z, 10) + 8;
      for (const o of obstacles) {
        const d = Math.hypot(o.x - q.x, o.z - q.z);
        if (d < o.r + 15) {
          const k = d <= o.r + 5 ? 1 : 1 - smoother((d - o.r - 5) / 10);
          safe = Math.max(safe, lerp(safe, Math.max(safe, o.top + OBSTACLE_CLEARANCE_M), k));
        }
      }
      q.y = Math.min(q.y, Math.max(envelope[i], safe));
    }
    // Keep the descent from jumping at individual trees: take a widened upper envelope,
    // then smooth it. Only the descending part is changed.
    const lower = ctrl.map((q) => q.y);
    const widened = lower.slice();
    for (let i = 1; i < ctrl.length; i++) {
      if (tail[i] > descentLen) continue;
      for (let j = Math.max(1, i - 1); j <= Math.min(ctrl.length - 1, i + 1); j++) {
        const dd = Math.abs(tail[i] - tail[j]);
        if (dd <= 8) widened[i] = Math.max(widened[i], lower[j]);
      }
    }
    for (let pass = 0; pass < 5; pass++) {
      const c = widened.slice();
      for (let i = 1; i < ctrl.length - 1; i++) {
        if (tail[i] < descentLen) widened[i] = (c[i - 1] + 2 * c[i] + c[i + 1]) / 4;
      }
    }
    for (let i = 1; i < ctrl.length; i++) ctrl[i].y = widened[i];
  }
  // thin control points to about one every 12 m so the spline stays gentle
  const thin: P3[] = [ctrl[0]];
  for (let i = 1; i < ctrl.length - 1; i++) {
    const q = thin[thin.length - 1];
    if (Math.hypot(ctrl[i].x - q.x, ctrl[i].y - q.y, ctrl[i].z - q.z) >= 12) thin.push(ctrl[i]);
  }
  thin.push(ctrl[ctrl.length - 1]);
  let dense = catmullRom(thin, 16);
  dense[0] = { ...S0 };
  // round off the corners between straight spline samples (a few passes, ends fixed)
  for (let pass = 0; pass < 40; pass++) {
    const c = dense.map((p) => ({ ...p }));
    for (let i = 1; i < dense.length - 1; i++) {
      dense[i].x = c[i].x + 0.5 * ((c[i - 1].x + c[i + 1].x) / 2 - c[i].x);
      dense[i].y = c[i].y + 0.5 * ((c[i - 1].y + c[i + 1].y) / 2 - c[i].y);
      dense[i].z = c[i].z + 0.5 * ((c[i - 1].z + c[i + 1].z) / 2 - c[i].z);
    }
  }
  if (finish) {
    // Smoothing rounds off corners; restore clearance over obstacles on the descent.
    // Spread each correction over neighbouring samples so it cannot create a kink.
    const corrections: { i: number; rise: number }[] = [];
    for (let i = 1; i < dense.length; i++) {
      const q = dense[i];
      let safe = g.sampleHeight(q.x, q.z) + 3;
      for (const o of obstacles) {
        if (Math.abs(o.x - q.x) > o.r + 4 || Math.abs(o.z - q.z) > o.r + 4) continue;
        if (Math.hypot(o.x - q.x, o.z - q.z) < o.r + 4) safe = Math.max(safe, o.top + 3);
      }
      if (i > dense.length * 0.45 && q.y < safe) corrections.push({ i, rise: safe - q.y });
    }
    if (corrections.length) {
      const c = dense.map((q) => q.y);
      // Use the maximum correction in each local area.
      const lift = new Array<number>(dense.length).fill(0);
      const span = 48;
      for (const k of corrections) {
        for (let j = Math.max(1, k.i - span); j <= Math.min(dense.length - 1, k.i + span); j++) {
          const w = 0.5 + 0.5 * Math.cos(Math.PI * Math.abs(j - k.i) / span);
          lift[j] = Math.max(lift[j], k.rise * w);
        }
      }
      for (let i = 1; i < dense.length; i++) dense[i].y = c[i] + lift[i];
    }
  }

  // resample the smooth curve at even steps of its own arc length, so the arc-length
  // parameter advances at the geometric speed (no ripple inside each spline piece)
  {
    const c0 = arcCum(dense);
    const total0 = c0[c0.length - 1];
    const fine: P3[] = [];
    const M = Math.max(200, Math.ceil(total0 / 0.1));
    for (let i = 0; i <= M; i++) fine.push(arcAt(dense, c0, (total0 * i) / M));
    dense = fine;
  }
  // Local tree clearance: wherever the finished curve passes through or just over a crown,
  // lift only that stretch (spread along the path so the curve stays smooth). The start view is fixed.
  if (obstacles.length) {
    const TREE_MARGIN_M = 3.6;
    const SIDE_M = 2;
    const need = dense.map((q, i) => {
      if (i === 0) return q.y;
      let y = q.y;
      for (const o of obstacles) {
        if (Math.abs(o.x - q.x) > o.r + SIDE_M || Math.abs(o.z - q.z) > o.r + SIDE_M) continue;
        if (Math.hypot(o.x - q.x, o.z - q.z) < o.r + SIDE_M) y = Math.max(y, o.top + TREE_MARGIN_M);
      }
      return y;
    });
    if (need.some((y, i) => y > dense[i].y + 1e-6)) {
      const cumT = arcCum(dense);
      const lift = new Array<number>(dense.length).fill(0);
      const spanM = 28;
      for (let i = 1; i < dense.length; i++) {
        const rise = need[i] - dense[i].y;
        if (rise <= 1e-6) continue;
        for (let j = 1; j < dense.length; j++) {
          const dd = Math.abs(cumT[j] - cumT[i]);
          if (dd >= spanM) continue;
          const w = 0.5 + 0.5 * Math.cos(Math.PI * dd / spanM);
          lift[j] = Math.max(lift[j], rise * w);
        }
      }
      // the spread can dip under a crown between lifted samples; repeat against the spread result
      for (let pass = 0; pass < 3; pass++) {
        for (let i = 1; i < dense.length; i++) {
          const short = need[i] - (dense[i].y + lift[i]);
          if (short <= 1e-6) continue;
          for (let j = 1; j < dense.length; j++) {
            const dd = Math.abs(cumT[j] - cumT[i]);
            if (dd >= spanM) continue;
            const w = 0.5 + 0.5 * Math.cos(Math.PI * dd / spanM);
            lift[j] = Math.max(lift[j], lift[j] + short * w);
          }
          lift[i] += short;
        }
      }
      for (let i = 1; i < dense.length; i++) dense[i].y += lift[i];
    }
  }
  const cum = arcCum(dense);
  const L = cum[cum.length - 1];

  // timing: arc-length speed profile. Scale the clock as well as the duration so the slower
  // approved leg keeps moving all the way to the green.
  const prof = speedProfile(dense, cum);
  // Leave the approach while still moving and continue into the arc around the green.
  const trim = Math.min(6, L * 0.05);
  let cutT = prof.T;
  if (L > 1) {
    let lo = prof.T * 0.6, hi = prof.T;
    for (let k = 0; k < 24; k++) {
      const mid = (lo + hi) / 2;
      if (profileAt(prof, mid) < L - trim) lo = mid; else hi = mid;
    }
    cutT = hi;
  }
  const legS = Math.max(1, Math.round(cutT * 1.25 / H)) * H;
  const holdS = 144 * H; // 2.4 s, continuously moving
  const flyHome = true;
  const arrivePoint = arcAt(dense, cum, L > 1 ? L - trim : L);
  const arrive: V3 = [arrivePoint.x, arrivePoint.y, arrivePoint.z];

  // Descending arc around the pin, choosing the side with the clearest view.
  const ax = arrive[0] - pin[0], az = arrive[2] - pin[2];
  const r0 = Math.hypot(ax, az);
  const a0 = r0 > 0.01 ? Math.atan2(az, ax) : Math.atan2(start.pz - pin[2], start.px - pin[0]);
  const radius0 = Math.max(r0, 0);
  const r1 = Math.max(Math.min(r0, 14), r0 * 0.66);
  const green = (side: number, drop: number, u: number): V3 => {
    const q = clamp01(u);
    // positive speed throughout the arc
    const progress = 1.2 * q - 0.2 * q * q;
    const angle = a0 + side * (32 * Math.PI / 180) * progress * progress * (2 - progress);
    const r = r0 < 2 ? r0 + 4 * progress : lerp(radius0, r1, progress);
    return [pin[0] + Math.cos(angle) * r, arrive[1] - drop * progress, pin[2] + Math.sin(angle) * r];
  };
  let bestSide = 1, bestDrop = 0, bestCost = Infinity;
  for (const side of [1, -1]) {
    let allowedDrop = 9;
    for (let k = 1; k <= 24; k++) {
      const u = k / 24;
      const q = green(side, 0, u);
      const progress = 1.2 * u - 0.2 * u * u;
      let safe = flySurface(g, q[0], q[2]) + 8.8;
      for (const o of obstacles) {
        if (Math.hypot(o.x - q[0], o.z - q[2]) < o.r + 3) safe = Math.max(safe, o.top + 3.6);
      }
      allowedDrop = Math.min(allowedDrop, (q[1] - safe) / progress);
    }
    // Raise the arrival itself later if neither side is clear.
    let cost = 0;
    for (let k = 0; k <= 24; k += 3) {
      const q = green(side, Math.max(0, allowedDrop), k / 24);
      for (const o of obstacles) {
        if (!o.landmark) continue;
        const sightX = lerp(q[0], pin[0], 0.5), sightZ = lerp(q[2], pin[2], 0.5);
        if (Math.hypot(o.x - sightX, o.z - sightZ) < o.r) cost += 10;
      }
    }
    cost += 9 - Math.max(-20, allowedDrop);
    if (cost < bestCost) {
      bestCost = cost; bestSide = side; bestDrop = Math.max(0, allowedDrop);
    }
  }
  const greenEnd = green(bestSide, bestDrop, 1);

  // Return: one continuous arc back along the clear flight corridor to the starting view.
  const homeDx = start.px - greenEnd[0], homeDz = start.pz - greenEnd[2];
  const homeLen = Math.hypot(homeDx, homeDz);
  const outroS = (homeLen > 250 ? 180 : homeLen > 120 ? 168 : 156) * H;
  const arrivalD = L > 1 ? L - trim : L;
  // Follow the clear outbound corridor back, blending the end of the green arc into it.
  const returnBase: P3[] = [];
  const samplesReturn = Math.max(160, Math.ceil(L / 2));
  for (let k = 0; k <= samplesReturn * 2; k++) {
    const v = k / (samplesReturn * 2);
    const base = arcAt(dense, cum, arrivalD * (1 - v));
    const blend = 1 - smoother(v / 0.2);
    returnBase.push({
      x: base.x + (greenEnd[0] - arrive[0]) * blend,
      y: base.y + (greenEnd[1] - arrive[1]) * blend + 8 * Math.sin(Math.PI * v) ** 2,
      z: base.z + (greenEnd[2] - arrive[2]) * blend,
    });
  }
  returnBase[0] = { x: greenEnd[0], y: greenEnd[1], z: greenEnd[2] };
  returnBase[returnBase.length - 1] = { x: start.px, y: start.py, z: start.pz };
  // Smooth the return height into a broad rise and descent.
  for (let pass = 0; pass < 80; pass++) {
    const c = returnBase.map((q) => q.y);
    for (let k = 1; k < returnBase.length - 1; k++)
      returnBase[k].y = c[k] + 0.5 * ((c[k - 1] + c[k + 1]) / 2 - c[k]);
  }
  const home: P3[] = returnBase;
  const homeCum = arcCum(home);
  const homeArc = homeCum[homeCum.length - 1];

  const total = legS + holdS + outroS;
  const n = Math.round(total / H) + 1;
  const returnAt = legS + holdS;
  const pos: V3[] = [];
  for (let i = 0; i < n; i++) {
    const t = Math.min(total, i * H);
    if (t < legS - 1e-8) {
      const d = profileAt(prof, cutT * (t / legS));
      const p = arcAt(dense, cum, d);
      pos.push([p.x, p.y, p.z]);
    } else if (t < returnAt - 1e-8) {
      pos.push(green(bestSide, bestDrop, (t - legS) / holdS));
    } else {
      const u = clamp01((t - returnAt) / outroS);
      const p = arcAt(home, homeCum, homeArc * returnEase(u));
      pos.push([p.x, p.y, p.z]);
    }
  }
  pos[0] = [start.px, start.py, start.pz];
  pos[n - 1] = [start.px, start.py, start.pz];

  // Final clearance over ground and water. Preserve only the fixed tee views at either end,
  // reaching full clearance quickly after takeoff and landing only in the last few metres.
  {
    const deficit = pos.map((p) => Math.max(0, flySurface(g, p[0], p[2]) + FLY_CLEARANCE_M + 0.6 - p[1]));
    let lift = deficit;
    for (const radius of [12, 6, 6]) {
      // The first pass widens the required lift; the following passes smooth it without
      // lowering it below the requirement (total smoothing radius <= widening radius).
      const c = lift;
      const next = new Array<number>(n);
      for (let i = 0; i < n; i++) {
        let value = 0;
        if (radius === 12) {
          value = -Infinity;
          for (let j = Math.max(0, i - radius); j <= Math.min(n - 1, i + radius); j++) value = Math.max(value, c[j]);
        } else {
          for (let j = -radius; j <= radius; j++) value += c[Math.max(0, Math.min(n - 1, i + j))];
          value /= 2 * radius + 1;
        }
        next[i] = value;
      }
      lift = next;
    }
    for (let i = 1; i < n - 1; i++) {
      const t = i * H;
      const dist = Math.hypot(pos[i][0] - start.px, pos[i][2] - start.pz);
      const w = t < returnAt
        ? Math.max(smoother(t / FLY_TAKEOFF_S), smoother(dist / FLY_TEE_RADIUS_M))
        : smoother(dist / FLY_TEE_RADIUS_M);
      pos[i][1] += lift[i] * w;
    }
  }

  const d0 = dirOf(start);
  const iHold0 = Math.round(legS / H);
  const iHold1 = Math.round(returnAt / H);
  const dirs = viewDirs(pos, pin, d0, flyHome, iHold0, flyHome ? iHold1 : n - 1);

  const track: Track = { pos, dir: dirs, h: H, begin: { ...start }, legS: finish ? legS : undefined, end: flyHome ? { ...start } : poseOf(pos[n - 1], dirs[n - 1], start.fov) };
  return {
    start: { ...start }, introS: legS, cruiseS: 0, holdS, outroS, ground: g, obstacles, track, pin,
    returnAt, onLine: routed.onLine, cruiseY: cruise, fadeEnd: !flyHome, legS,
  };
}

function poseOf(p: V3, d: V3, fov: number): FlyPose {
  return { px: p[0], py: p[1], pz: p[2], lx: p[0] + d[0] * 60, ly: p[1] + d[1] * 60, lz: p[2] + d[2] * 60, fov };
}

export function flyoverDuration(plan: FlyoverPlan): number {
  return plan.introS + plan.cruiseS + plan.holdS + plan.outroS;
}

/** The planned pose at time t (seconds since the flyover began), before any skip. */
export function plannedPose(plan: FlyoverPlan, t: number): FlyPose {
  if (t <= 0) return { ...plan.start };
  if (t >= flyoverDuration(plan) - 1e-9) return { ...plan.track.end };
  return sampleTrack(plan.track, t);
}

export function startFlyoverState(plan: FlyoverPlan): FlyoverState {
  return { plan, t: 0, ret: null, done: false, fadeAt: null, fadeCut: false };
}

const FADE_HALF = 0.3;

/** Skip: glide straight back to the starting view in 0.35 s. No fade through black. */
export function skipFlyover(st: FlyoverState): void {
  if (st.done || st.ret || st.fadeAt !== null) return;
  const here = flyoverPose(st);
  const tr = st.plan.track;
  const last = Math.min(tr.pos.length - 1, Math.round((st.plan.legS + st.plan.holdS) / tr.h));
  let best = 0, bestD = Infinity;
  for (let i = 0; i <= last; i++) {
    const q = tr.pos[i];
    const d = (q[0] - here.px) ** 2 + (q[1] - here.py) ** 2 + (q[2] - here.pz) ** 2;
    if (d < bestD) { bestD = d; best = i; }
  }
  st.ret = { from: here, at: st.t, dur: 0.35, track: tr, fromT: best * tr.h };
}

export function advanceFlyover(st: FlyoverState, dt: number): void {
  st.t += dt;
  if (st.ret) {
    if (st.t - st.ret.at >= st.ret.dur - 1e-9) st.done = true;
    return;
  }
  if (st.fadeAt !== null) {
    if (st.t - st.fadeAt >= FADE_HALF - 1e-9) st.fadeCut = true;
    if (st.t - st.fadeAt >= 2 * FADE_HALF - 1e-9) st.done = true;
    return;
  }
  const dur = flyoverDuration(st.plan);
  if (st.plan.fadeEnd) {
    if (st.t >= dur - 1e-9) {
      // the flight ends over the green: fade back to the starting view
      st.fadeAt = dur;
      st.fadeFrom = { ...st.plan.track.end };
      if (st.t - dur >= FADE_HALF) st.fadeCut = true;
      if (st.t - dur >= 2 * FADE_HALF) st.done = true;
    }
  } else if (st.t >= dur - 1e-9) st.done = true;
}

export function flyoverPose(st: FlyoverState): FlyPose {
  if (st.ret) {
    const u = st.ret.dur > 0 ? (st.t - st.ret.at) / st.ret.dur : 1;
    const k = 1 - smoother(u);
    if (st.done || k <= 1e-4) return { ...st.plan.start };
    return plannedPose(st.plan, st.ret.fromT * k);
  }
  if (st.fadeAt !== null) {
    if (st.fadeCut || st.t - st.fadeAt >= FADE_HALF - 1e-9) return { ...st.plan.start };
    return { ...(st.fadeFrom ?? st.plan.start) };
  }
  return plannedPose(st.plan, st.t);
}

/** Full-screen fade 0..1 for this frame (0 = no fade). */
export function flyoverFade(st: FlyoverState | null): number {
  if (!st || st.fadeAt === null) return 0;
  const tau = st.t - st.fadeAt;
  if (tau <= 0) return 0;
  if (tau < FADE_HALF) return smoother(tau / FADE_HALF);
  if (tau < 2 * FADE_HALF) return 1 - smoother((tau - FADE_HALF) / FADE_HALF);
  return 0;
}
