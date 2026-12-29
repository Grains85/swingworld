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
};

export type FlyoverState = {
  plan: FlyoverPlan;
  t: number;
  /** when set, the camera is returning from this pose and time */
  ret: { from: FlyPose; at: number; dur: number; track: Track } | null;
  done: boolean;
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
export const CRUISE_CLEARANCE_M = 30;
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
function cruiseRoute(g: FlyGround, ball: { x: number; z: number }): XZ[] {
  const sBall = alongOf(g, ball.x, ball.z);
  const sPin = alongOf(g, g.pinPos[0], g.pinPos[1]);
  const sEnd = Math.max(sBall + 0.02, sPin - 0.1);
  const N = 120;
  const pts: XZ[] = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const p = centreAt(g, lerp(sBall, sEnd, u));
    const back = 8 * (1 - smoother(u / 0.2));
    pts.push({ x: p.x - p.tx * back, z: p.z - p.tz * back });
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

function polyAt(pts: XZ[], cum: number[], d: number): XZ {
  const total = cum[cum.length - 1];
  const s = Math.min(total, Math.max(0, d));
  let i = 1;
  while (i < cum.length - 1 && cum[i] < s) i++;
  const a = cum[i - 1], b = cum[i];
  const k = b > a ? (s - a) / (b - a) : 0;
  return { x: lerp(pts[i - 1].x, pts[i].x, k), z: lerp(pts[i - 1].z, pts[i].z, k) };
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
function gauss(a: number[], sigma: number): number[] {
  const rad = Math.ceil(sigma * 3);
  const k: number[] = [];
  for (let j = -rad; j <= rad; j++) k.push(Math.exp(-(j * j) / (2 * sigma * sigma)));
  return a.map((_, i) => {
    let s = 0, w = 0;
    for (let j = -rad; j <= rad; j++) {
      const q = Math.min(a.length - 1, Math.max(0, i + j));
      s += a[q] * k[j + rad];
      w += k[j + rad];
    }
    return s / w;
  });
}

/**
 * One height curve over the samples: a single climb from y0 up to a level cruise height that clears
 * everything along the route, then a single descent to y1. The requirement is widened and smoothed
 * first. The ends themselves are the player's own view and are left as they are; the climb has to be
 * above the requirement from `clearFrom` on, and the descent until `clearTo`.
 */
/** First sample farther than d metres (horizontally) from `from`. */
function clearIdx(xs: XZ[], from: XZ, d: number): number {
  for (let i = 0; i < xs.length; i++) if (Math.hypot(xs[i].x - from.x, xs[i].z - from.z) > d) return i;
  return 0;
}

function heightCurve(need: number[], y0: number, y1: number, climbEnd0: number, descStart0: number, clearFrom: number, clearTo: number, minClimbS = 1.6): number[] {
  const n = need.length;
  const win = Math.round(0.8 / H);
  const wide = need.map((_, i) => {
    let m = need[i];
    for (let j = Math.max(0, i - win); j <= Math.min(n - 1, i + win); j++) m = Math.max(m, need[j]);
    return m;
  });
  const sm = gauss(gauss(wide, 0.3 / H), 0.3 / H).map((v, i) => Math.max(v, wide[i], need[i]));
  const cruise = Math.max(y0, y1, ...sm);
  const mid = Math.floor(n / 2);
  const minClimb = Math.max(4, Math.round(minClimbS / H));
  let climbEnd = Math.max(4, Math.min(climbEnd0, mid));
  const climbOk = (ce: number) => {
    for (let i = Math.max(1, Math.min(clearFrom, Math.round(0.2 / H))); i <= mid; i++) {
      const y = i >= ce ? cruise : y0 + (cruise - y0) * smoother(i / ce);
      if (y < sm[i] - 1e-6) return false;
    }
    return true;
  };
  while (climbEnd > Math.max(4, Math.round(0.7 / H)) && !climbOk(climbEnd)) climbEnd--;
  let descStart = Math.min(n - 1 - minClimb, Math.max(descStart0, mid));
  const descOk = (ds: number) => {
    for (let i = Math.min(n - 2, Math.max(clearTo, n - 1 - Math.round(0.2 / H))); i >= mid; i--) {
      const y = i <= ds ? cruise : cruise + (y1 - cruise) * smoother((i - ds) / (n - 1 - ds));
      if (y < sm[i] - 1e-6) return false;
    }
    return true;
  };
  while (descStart < n - 1 - minClimb && !descOk(descStart)) descStart++;
  // a short return: the climb and the descent meet in the middle, never overlap
  if (climbEnd > descStart) {
    const m = Math.round((climbEnd + descStart) / 2);
    climbEnd = Math.max(1, Math.min(m, n - 2));
    descStart = climbEnd;
  }
  const out = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    if (i <= climbEnd) out[i] = y0 + (cruise - y0) * smoother(i / climbEnd);
    else if (i >= descStart) out[i] = cruise + (y1 - cruise) * smoother((i - descStart) / (n - 1 - descStart));
    else out[i] = cruise;
  }
  out[0] = y0;
  out[n - 1] = y1;
  return out;
}
// ---------- view ----------

/** Narrow picture the flag must stay inside (16:10 is narrower than 16:9). */
const SAFE_ASPECT = 16 / 10;
const PIN_TOP = 0.5, PIN_BOTTOM = -0.82, PIN_SIDE = 0.8;

function pinNdc(pos: V3, f: V3, pin: V3, fov: number): { nx: number; ny: number; z: number } {
  let r = vcross(f, [0, 1, 0]);
  if (vlen(r) < 1e-6) r = [1, 0, 0];
  r = vnorm(r);
  const up = vcross(r, f);
  const v = vsub(pin, pos);
  const z = vdot(v, f);
  if (z <= 0.5) return { nx: 9, ny: 9, z };
  const tv = Math.tan((fov * Math.PI) / 360);
  return { nx: vdot(v, r) / (z * tv * SAFE_ASPECT), ny: vdot(v, up) / (z * tv), z };
}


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
  return { px: p[0], py: p[1], pz: p[2], lx: p[0] + d[0] * dist, ly: p[1] + d[1] * dist, lz: p[2] + d[2] * dist, fov: tr.begin.fov };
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

export function buildFlyover(start: FlyPose, g: FlyGround, ball: { x: number; z: number }, holeLengthM: number): FlyoverPlan {
  void holeLengthM;
  const obstacles = flyoverObstacles(g);
  const pin: V3 = [g.pinPos[0], g.sampleHeight(g.pinPos[0], g.pinPos[1]) + 2.65, g.pinPos[1]];
  const routed = routeAroundTall(cruiseRoute(g, ball), obstacles);
  const route = routed.route;
  const cum = polyLength(route);
  const routeLen = cum[cum.length - 1];

  const introS = 3.2;
  const cruiseS = Math.min(12, Math.max(6, routeLen / 34));
  const holdS = 1.6;
  const outroS = Math.min(8, Math.max(4.2, routeLen / 55));
  const total = introS + cruiseS + holdS + outroS;
  const n = Math.round(total / H) + 1;

  const S0: XZ = { x: start.px, z: start.pz };
  const A = route[0];
  const B = route[route.length - 1];
  const inLen = Math.hypot(A.x - S0.x, A.z - S0.z);

  // outbound progress: one ease from rest at the start to rest at the hold, over intro + cruise
  const xs: XZ[] = [];
  const outLen = inLen + routeLen;
  const tOut = introS + cruiseS;
  const tRet = tOut + holdS;
  for (let i = 0; i < n; i++) {
    const t = Math.min(total, i * H);
    if (t <= tOut) {
      const d = smoother(t / tOut) * outLen;
      if (d <= inLen && inLen > 1e-6) xs.push({ x: lerp(S0.x, A.x, d / inLen), z: lerp(S0.z, A.z, d / inLen) });
      else xs.push(polyAt(route, cum, d - inLen));
    } else if (t <= tRet) {
      xs.push({ ...B });
    } else {
      // return: retrace to the route start, then to the starting view, one ease from rest to rest
      const d = smoother((t - tRet) / outroS) * outLen;
      if (d <= routeLen) xs.push(polyAt(route, cum, routeLen - d));
      else if (inLen > 1e-6) xs.push({ x: lerp(A.x, S0.x, (d - routeLen) / inLen), z: lerp(A.z, S0.z, (d - routeLen) / inLen) });
      else xs.push({ ...S0 });
    }
  }
  xs[0] = { ...S0 };
  xs[n - 1] = { ...S0 };

  const need = xs.map((p) => needAt(g, obstacles, p.x, p.z));
  // climb ends when the outbound reaches the route start (or after the intro, whichever is later)
  let climbEnd = Math.round(1.3 / H);
  for (let i = 0; i < n; i++) {
    const t = i * H;
    if (t > tOut) break;
    if (Math.hypot(xs[i].x - A.x, xs[i].z - A.z) < 1.0) { climbEnd = Math.max(climbEnd, i); break; }
  }
  let descStart = n - 1 - Math.round(2.2 / H);
  for (let i = n - 1; i >= 0; i--) {
    if (i * H < tRet) break;
    if (Math.hypot(xs[i].x - A.x, xs[i].z - A.z) < 1.0) { descStart = Math.min(descStart, i); break; }
  }
  const ys = heightCurve(need, start.py, start.py, climbEnd, descStart, clearIdx(xs, S0, 14), n - 1 - clearIdx([...xs].reverse(), S0, 14));
  const pos: V3[] = xs.map((p, i) => [p.x, ys[i], p.z]);
  pos[0] = [start.px, start.py, start.pz];
  pos[n - 1] = [start.px, start.py, start.pz];

  // view: from the starting direction onto the flag, held on the flag until the return begins,
  // then back to the starting direction
  const d0 = dirOf(start);
  const iRet = Math.min(n - 1, Math.round(tRet / H));
  const raw: V3[] = pos.map((p) => lookAtPin(p, pin));
  let dirs = smoothDirs(raw, 0.3 / H, 2);
  const turnS = 2.2;
  const turnN = Math.round(turnS / H);
  dirs = dirs.map((d, i) => {
    const w0 = 1 - smoother(i / turnN);
    let q = w0 > 0 ? slerpDir(d, d0, w0) : d;
    if (i > iRet) {
      const w1 = smoother((i - iRet) / Math.max(1, n - 1 - iRet));
      // turn back towards the starting view late in the return
      q = slerpDir(q, d0, smoother((w1 - 0.45) / 0.55));
    }
    return q;
  });
  dirs = smoothDirs(dirs, 0.12 / H, 1);
  dirs[0] = d0;
  dirs[n - 1] = d0;

  const track: Track = { pos, dir: dirs, h: H, begin: { ...start }, end: { ...start } };
  return {
    start: { ...start }, introS, cruiseS, holdS, outroS, ground: g, obstacles, track, pin,
    returnAt: tRet, onLine: routed.onLine, cruiseY: ys[climbEnd] ?? start.py,
  };
}

export function flyoverDuration(plan: FlyoverPlan): number {
  return plan.introS + plan.cruiseS + plan.holdS + plan.outroS;
}

/** The planned pose at time t (seconds since the flyover began), before any skip. */
export function plannedPose(plan: FlyoverPlan, t: number): FlyPose {
  if (t <= 0) return { ...plan.start };
  if (t >= flyoverDuration(plan) - 1e-9) return { ...plan.start };
  return sampleTrack(plan.track, t);
}

export function startFlyoverState(plan: FlyoverPlan): FlyoverState {
  return { plan, t: 0, ret: null, done: false };
}

/**
 * Return from `from` to the starting view: a straight horizontal line home, height rising (if
 * needed) to clear what lies between and then descending once onto the start. The horizontal
 * progress is monotone, so the camera never passes the start.
 */
function buildReturn(plan: FlyoverPlan, from: FlyPose): Track {
  const S = plan.start;
  const dist = Math.hypot(from.px - S.px, from.py - S.py, from.pz - S.pz);
  const dur = Math.min(7, Math.max(2.2, 1.6 + dist / 80));
  const n = Math.max(8, Math.round(dur / H) + 1);
  const xs: XZ[] = [];
  for (let i = 0; i < n; i++) {
    const a = smoother(i / (n - 1));
    xs.push({ x: lerp(from.px, S.px, a), z: lerp(from.pz, S.pz, a) });
  }
  xs[0] = { x: from.px, z: from.pz };
  xs[n - 1] = { x: S.px, z: S.pz };
  const need = xs.map((p) => needAt(plan.ground, plan.obstacles, p.x, p.z));
  // height: ease from current height to a level that clears the way, hold, then descend to the start
  const ys = heightCurve(need, from.py, S.py, Math.round((n - 1) * 0.38), Math.round((n - 1) * 0.62), clearIdx(xs, xs[0], 14), n - 1 - clearIdx([...xs].reverse(), S.px !== undefined ? { x: S.px, z: S.pz } : xs[0], 14));
  // the return starts where the camera is: if it is already above the requirement, do not dip below
  // a straight, smooth descent unless something is in the way
  const pos: V3[] = xs.map((p, i) => [p.x, ys[i], p.z]);
  pos[0] = [from.px, from.py, from.pz];
  pos[n - 1] = [S.px, S.py, S.pz];
  const dFrom = dirOf(from);
  const d0 = dirOf(S);
  let dirs = smoothDirs(pos.map((p) => lookAtPin(p, plan.pin)), 0.3 / H, 2);
  const turnN = Math.round(Math.min(1.6, dur * 0.35) / H);
  dirs = dirs.map((d, i) => {
    const w0 = 1 - smoother(i / turnN);
    let q = w0 > 0 ? slerpDir(d, dFrom, w0) : d;
    const u = i / (n - 1);
    q = slerpDir(q, d0, smoother((u - 0.55) / 0.45));
    return q;
  });
  dirs = smoothDirs(dirs, 0.12 / H, 1);
  dirs[0] = dFrom;
  dirs[n - 1] = d0;
  return { pos, dir: dirs, h: H, begin: { ...from }, end: { ...S } };
}

/** Skip: turn back smoothly from the current pose, even if already returning. */
export function skipFlyover(st: FlyoverState): void {
  if (st.done) return;
  const from = flyoverPose(st);
  const track = buildReturn(st.plan, from);
  st.ret = { from, at: st.t, dur: (track.pos.length - 1) * H, track };
}

export function advanceFlyover(st: FlyoverState, dt: number): void {
  st.t += dt;
  if (st.ret) {
    if (st.t - st.ret.at >= st.ret.dur - 1e-9) st.done = true;
  } else if (st.t >= flyoverDuration(st.plan) - 1e-9) {
    st.done = true;
  }
}

export function flyoverPose(st: FlyoverState): FlyPose {
  if (st.ret) {
    const tau = st.t - st.ret.at;
    if (tau >= st.ret.dur - 1e-9) return { ...st.plan.start };
    if (tau <= 0) return { ...st.ret.from };
    return sampleTrack(st.ret.track, tau);
  }
  return plannedPose(st.plan, st.t);
}
