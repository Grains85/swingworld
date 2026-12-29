// Hole flyover camera path (key O).
// The shared flight follows the centre line around tall trees, cruises at a height set by the hole,
// descends from 85 m before the pin, circles the green for 2.4 s, settles for one second and returns
// to exactly the player's view in three seconds. The whole flight is baked at 60 frames per second.
// The camera never banks. Skipping blends directly from the current pose to the starting view.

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
  fov?: number[];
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
  /** the return cannot be flown gently and is replaced by a 0.25 s fade */
  returnFade?: boolean;
  legS: number;
  arcS?: number;
  cruiseH?: number;
  aspect?: number;
  short?: boolean;
  /** factor by which the total flight time was stretched */
  stretch?: number;
  elevated?: boolean;
};

export type FlyoverState = {
  plan: FlyoverPlan;
  t: number;
  /** when set, the camera is returning from this pose and time */
  ret: { from: FlyPose; at: number; dur: number; arc: number; shape: number } | null;
  done: boolean;
  /** when set, a fade back to the starting view began at this time */
  fadeAt: number | null;
  fadeCut: boolean;
  fadeFrom?: FlyPose;
  skipFade?: boolean;
  returnFadeActive?: boolean;
  fadeHeld?: boolean;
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
function polyLength(pts: XZ[]): number[] {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
  return cum;
}


// ---------- view ----------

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
  if (tr.fov) {
    fov = lerp(tr.fov[i], tr.fov[i + 1], k);
  } else if (tr.legS !== undefined) {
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

type P3 = { x: number; y: number; z: number };

/** Centripetal Catmull-Rom through the points, sampled densely. */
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
  const P1 = pts[i], P2 = pts[lo];
  // Reflect the end segments so the endpoint tangents retain the full speed.
  const P0 = i > 0 ? pts[i - 1] : { x: 2 * P1.x - P2.x, y: 2 * P1.y - P2.y, z: 2 * P1.z - P2.z };
  const P3p = lo + 1 < n ? pts[lo + 1] : { x: 2 * P2.x - P1.x, y: 2 * P2.y - P1.y, z: 2 * P2.z - P1.z };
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
export const FLY_CLEARANCE_M = 8;
export const FLY_CLIMB_S = 3.3;
export const FLY_TAKEOFF_S = 1.8;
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

/** Vertical lens angle for a horizontal field of view at the given aspect ratio. */
export function flyVerticalFov(horizontal: number, aspect = 16 / 9): number {
  return 2 * Math.atan(Math.tan(horizontal * Math.PI / 360) / aspect) * 180 / Math.PI;
}
export function flyHorizontalFov(vertical: number, aspect = 16 / 9): number {
  return 2 * Math.atan(Math.tan(vertical * Math.PI / 360) * aspect) * 180 / Math.PI;
}
/** About 13 s at 340 m and 16 s at 480 m. */
export function flyOutboundSeconds(lengthM: number): number {
  return Math.min(20, Math.max(6, 13 + (lengthM - 340) * (3 / 140)));
}
export const FLY_ARC_S = 2.4;
export const FLY_SETTLE_S = 1;
export const FLY_AERIAL_HFOV = 66.5;
export const FLY_GREEN_HFOV = 58;

function makeLine(input: XZ[]) {
  const pts: XZ[] = [];
  for (const p of input) {
    const last = pts[pts.length - 1];
    if (!last || Math.hypot(p.x - last.x, p.z - last.z) > 0.01) pts.push({ x: p.x, z: p.z });
  }
  if (pts.length === 1) pts.push({ x: pts[0].x, z: pts[0].z - 0.01 });
  if (!pts.length) pts.push({ x: 0, z: 0 }, { x: 0, z: -0.01 });
  const cum = polyLength(pts);
  const len = cum[cum.length - 1];
  const at = (d: number): FlySample => {
    if (d >= len) {
      const a = pts[pts.length - 2], b = pts[pts.length - 1];
      const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const tx = (b.x - a.x) / l, tz = (b.z - a.z) / l;
      return { x: b.x + tx * (d - len), z: b.z + tz * (d - len), tx, tz };
    }
    let lo = 1, hi = pts.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < d) lo = m + 1; else hi = m; }
    const i = lo - 1, a = pts[i], b = pts[lo];
    const l = (cum[lo] - cum[i]) || 1;
    const k = (Math.max(0, d) - cum[i]) / l;
    return { x: lerp(a.x, b.x, k), z: lerp(a.z, b.z, k), tx: (b.x - a.x) / l, tz: (b.z - a.z) / l };
  };
  const project = (x: number, z: number, from = 0, to = len): number => {
    let best = from, bd = Infinity;
    for (let i = 0; i < pts.length - 1; i++) {
      if (cum[i + 1] < from || cum[i] > to) continue;
      const a = pts[i], b = pts[i + 1];
      const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz;
      let d = cum[i] + clamp01(((x - a.x) * dx + (z - a.z) * dz) / (l2 || 1)) * (cum[i + 1] - cum[i]);
      d = Math.max(from, Math.min(to, d));
      const k = (d - cum[i]) / ((cum[i + 1] - cum[i]) || 1);
      const e = (a.x + dx * k - x) ** 2 + (a.z + dz * k - z) ** 2;
      if (e < bd) { bd = e; best = d; }
    }
    return best;
  };
  return { len, at, project };
}

function yawPitch(yaw: number, pitch: number): V3 {
  return [Math.cos(pitch) * Math.cos(yaw), Math.sin(pitch), Math.cos(pitch) * Math.sin(yaw)];
}
function angleLerp(a: number, b: number, w: number): number {
  let d = (b - a) % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI;
  if (d < -Math.PI) d += 2 * Math.PI;
  return a + d * w;
}

function buildFlyoverBase(start: FlyPose, g: FlyGround, ball: { x: number; z: number }, holeLengthM: number, aspect = 16 / 9): FlyoverPlan {
  const asp = Number.isFinite(aspect) && aspect > 0.2 ? aspect : 16 / 9;
  const obstacles = flyoverObstacles(g);
  const pinX = g.pinPos[0], pinZ = g.pinPos[1];
  const greenY = g.sampleHeight(pinX, pinZ);
  const pin: V3 = [pinX, greenY + 1.6, pinZ];
  const field = g as unknown as Partial<CourseField>;
  const par = field.hole?.par;
  const fullCentre = makeLine([...g.samples, { x: pinX, z: pinZ }]);
  const ballAlong = fullCentre.project(ball.x, ball.z);
  // Densify and smooth the centre line; only 37 samples define the course itself.
  const centrePts: XZ[] = [];
  const remainingCentre = Math.max(0, fullCentre.len - ballAlong);
  const cn = Math.max(2, Math.ceil(remainingCentre / 4));
  for (let i = 0; i <= cn; i++) centrePts.push(fullCentre.at(ballAlong + remainingCentre * i / cn));
  for (let pass = 0; pass < 3; pass++) {
    const prev = centrePts.map((p) => ({ ...p }));
    for (let i = 1; i < cn; i++) {
      centrePts[i] = {
        x: (prev[i - 1].x + 2 * prev[i].x + prev[i + 1].x) / 4,
        z: (prev[i - 1].z + 2 * prev[i].z + prev[i + 1].z) / 4,
      };
    }
  }
  const centre = makeLine(centrePts);
  const played = Math.hypot(ball.x - pinX, ball.z - pinZ);
  const lengthM = Math.max(remainingCentre, played) || holeLengthM;
  const long = par === 5 || lengthM >= 430;
  const cruiseH = long ? 27 : 21.5;

  // Spatial index of trees and landmarks.
  const CELL = 32;
  const grid = new Map<string, FlyObstacle[]>();
  let maxRadius = 1;
  for (const o of obstacles) {
    maxRadius = Math.max(maxRadius, o.r);
    const key = Math.floor(o.x / CELL) + "," + Math.floor(o.z / CELL);
    const list = grid.get(key);
    if (list) list.push(o); else grid.set(key, [o]);
  }
  const nearby = (x: number, z: number, reach: number): FlyObstacle[] => {
    const out: FlyObstacle[] = [];
    const r = reach + maxRadius;
    for (let ix = Math.floor((x - r) / CELL); ix <= Math.floor((x + r) / CELL); ix++)
      for (let iz = Math.floor((z - r) / CELL); iz <= Math.floor((z + r) / CELL); iz++) {
        const list = grid.get(ix + "," + iz);
        if (list) for (const o of list) out.push(o);
      }
    return out;
  };

  // Choose a clear arrival and a clear side for the green arc.
  const backPoint = centre.at(Math.max(0, centre.len - 40));
  let bx = backPoint.x - pinX, bz = backPoint.z - pinZ;
  if (Math.hypot(bx, bz) < 1) { bx = start.px - pinX; bz = start.pz - pinZ; }
  if (Math.hypot(bx, bz) < 1) { bx = 0; bz = 1; }
  const baseAngle = Math.atan2(bz, bx);
  const startPin = Math.hypot(start.px - pinX, start.pz - pinZ);
  const tiny = startPin < 30;
  const arrivalR = tiny ? Math.max(8, startPin * 0.8) : 21.8;

  const collisionCost = (x: number, y: number, z: number): number => {
    let c = 0;
    for (const o of nearby(x, z, 7)) {
      const d = Math.hypot(o.x - x, o.z - z);
      const reach = o.r + 3.8;
      if (d < reach + 3 && y < o.top + 3.2 && y > o.base - 5) {
        const w = 1 - smoother((d - reach) / 3);
        c += w * (4 + Math.min(30, o.top + 3.2 - y) * 0.25);
      }
    }
    return c;
  };

  // The whole close view stays 18–22 m from the pin and 8–9 m above the green.
  let greenTop = greenY + 8.95;
  const greenDrop = 0.25;
  const greenAlong = (a0: number, side: number, q: number): V3 => {
    const angle = a0 + side * (28 * Math.PI / 180) * q;
    const endR = Math.min(arrivalR - 0.4, 19.4);
    const r = arrivalR + (endR - arrivalR) * q;
    return [pinX + Math.cos(angle) * r, greenTop - greenDrop * smoother(q / 1.1), pinZ + Math.sin(angle) * r];
  };
  const greenPoint = (a0: number, side: number, q: number): V3 => greenAlong(a0, side, clamp01(q));

  const preApproach = centre.at(Math.max(0, centre.len - 65));
  const arriveDirX = (a0: number) => pinX + Math.cos(a0) * arrivalR - preApproach.x;
  const arriveDirZ = (a0: number) => pinZ + Math.sin(a0) * arrivalR - preApproach.z;
  let bestA = baseAngle, bestSide = 1, bestCost = Infinity;
  for (const deg of [0, 12, -12, 24, -24, 36, -36, 50, -50, 65, -65, 80, -80, 100, -100]) {
    const a0 = baseAngle + deg * Math.PI / 180;
    for (const side of [1, -1]) {
      let cost = Math.abs(deg) * 0.08;
      for (let k = 0; k <= 8; k++) {
        const p = greenPoint(a0, side, k / 8);
        cost += collisionCost(p[0], p[1], p[2]) * 2;
        cost += Math.max(0, flySurface(g, p[0], p[2]) + 8.45 - (greenY + 8.95)) * 80;
      }
      {
        // Prefer an arc whose first motion continues in the direction of arrival.
        const approachLen = Math.hypot(arriveDirX(a0), arriveDirZ(a0)) || 1;
        const tx = -Math.sin(a0) * side, tz = Math.cos(a0) * side;
        const dotIn = (tx * arriveDirX(a0) + tz * arriveDirZ(a0)) / approachLen;
        cost += (1 - dotIn) * 5;
      }
      // Prefer a clear sight line to the flag.
      for (const q of [0, 0.5, 1]) {
        const p = greenPoint(a0, side, q);
        for (let k = 1; k < 8; k++) {
          const u = k / 8;
          const x = lerp(p[0], pinX, u), z = lerp(p[2], pinZ, u), y = lerp(p[1], pin[1], u);
          if (g.sampleHeight(x, z) > y - 0.2) cost += 4;
          for (const o of nearby(x, z, 0)) if (Math.hypot(o.x - x, o.z - z) < o.r && o.top > y) cost += 3;
        }
      }
      if (cost < bestCost) { bestCost = cost; bestA = a0; bestSide = side; }
    }
  }
  for (let k = 0; k <= 48; k++) {
    const q = greenAlong(bestA, bestSide, 1.15 * k / 48);
    greenTop = Math.max(greenTop, flySurface(g, q[0], q[2]) + FLY_CLEARANCE_M + 0.12 + (greenTop - q[1]));
  }
  const arrive = greenPoint(bestA, bestSide, 0);

  // Outbound centre line, joined smoothly to the player's camera and to the arrival point.
  let endAlong = centre.len;
  for (let d = centre.len; d >= 0; d -= 1) {
    const p = centre.at(d);
    if (Math.hypot(p.x - pinX, p.z - pinZ) >= arrivalR) { endAlong = d; break; }
    endAlong = d;
  }
  const roughLen = Math.max(endAlong, Math.hypot(arrive[0] - start.px, arrive[2] - start.pz), 4);
  const N = Math.max(8, Math.ceil(roughLen / 2));
  const base: XZ[] = [];
  const startLine = fullCentre.project(start.px, start.pz);
  const cameraBehind = Math.max(0, ballAlong - startLine);
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    let c: XZ;
    // Extend backwards so the camera behind the ball joins the centre line ahead.
    const dd = lerp(-cameraBehind, endAlong, u);
    if (dd < 0) {
      const c0 = centre.at(0);
      c = { x: c0.x + c0.tx * dd, z: c0.z + c0.tz * dd };
    } else c = centre.at(dd);
    const travelled = u * roughLen;
    const left = (1 - u) * roughLen;
    const c0 = centre.at(0);
    const first = { x: c0.x - c0.tx * cameraBehind, z: c0.z - c0.tz * cameraBehind };
    const join = Math.max(12, Math.min(35, roughLen * 0.3));
    const ws = 1 - smoother(travelled / join);
    let x = c.x + (start.px - first.x) * ws;
    let z = c.z + (start.pz - first.z) * ws;
    const lastC = centre.at(endAlong);
    const we = 1 - smoother(left / Math.max(18, Math.min(55, roughLen * 0.4)));
    x = lerp(x, x + arrive[0] - lastC.x, we);
    z = lerp(z, z + arrive[2] - lastC.z, we);
    base.push({ x, z });
  }
  base[0] = { x: start.px, z: start.pz };
  base[N] = { x: arrive[0], z: arrive[2] };

  const targetHeight = (x: number, z: number, surface = flySurface(g, x, z)): number => {
    const d = Math.hypot(x - pinX, z - pinZ);
    const descent = smoother((85 - d) / Math.max(1, 85 - arrivalR));
    return lerp(surface + cruiseH, arrive[1], descent);
  };

  // Dynamic programming: pass tall trees and landmarks sideways instead of climbing over them.
  const offsets: number[] = [];
  for (let k = -8; k <= 8; k++) offsets.push(k * 2);
  const M = offsets.length, mid = 8;
  const normals: XZ[] = [];
  for (let i = 0; i <= N; i++) {
    const a = base[Math.max(0, i - 2)], b = base[Math.min(N, i + 2)];
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    normals.push({ x: -(b.z - a.z) / l, z: (b.x - a.x) / l });
  }
  // Solve every second point (about 4 m), then interpolate.
  const indices: number[] = [];
  for (let i = 0; i < N; i += 2) indices.push(i);
  indices.push(N);
  let dp = offsets.map((_, j) => (j === mid ? 0 : Infinity));
  const parents: Int16Array[] = [new Int16Array(M)];
  for (let s = 1; s < indices.length; s++) {
    const i = indices[s];
    const step = Math.max(0.5, Math.hypot(base[i].x - base[indices[s - 1]].x, base[i].z - base[indices[s - 1]].z));
    const maxJump = step > 3 ? 2 : 1;
    const next = new Array<number>(M).fill(Infinity);
    const parr = new Int16Array(M);
    const distStart = i / N * roughLen, distEnd = (N - i) / N * roughLen;
    const allowed = Math.min(16, distStart * 0.35, distEnd * 0.35);
    for (let j = 0; j < M; j++) {
      if (Math.abs(offsets[j]) > allowed + 1e-6) continue;
      const x = base[i].x + normals[i].x * offsets[j];
      const z = base[i].z + normals[i].z * offsets[j];
      const y = targetHeight(x, z);
      const local = offsets[j] * offsets[j] * 0.006 + collisionCost(x, y, z) * 3;
      for (let k = Math.max(0, j - maxJump); k <= Math.min(M - 1, j + maxJump); k++) {
        const c = dp[k] + (j - k) ** 2 * 0.45 + local;
        if (c < next[j]) { next[j] = c; parr[j] = k; }
      }
    }
    // Numerical fallback; the centre is always allowed.
    if (!next.some(Number.isFinite)) next[mid] = 0;
    dp = next;
    parents.push(parr);
  }
  const chosen = new Array<number>(indices.length).fill(mid);
  for (let s = indices.length - 1; s > 0; s--) chosen[s - 1] = parents[s][chosen[s]];
  let lateral = new Array<number>(N + 1).fill(0);
  for (let s = 0; s < indices.length - 1; s++) {
    const a = indices[s], b = indices[s + 1];
    for (let i = a; i <= b; i++) lateral[i] = lerp(offsets[chosen[s]], offsets[chosen[s + 1]], (i - a) / (b - a));
  }
  for (let pass = 0; pass < 2; pass++) {
    const prev = lateral;
    lateral = prev.map((v, i) => i === 0 || i === N ? 0 : (prev[i - 1] + 2 * v + prev[i + 1]) / 4);
  }
  const horizontal: XZ[] = base.map((p, i) => ({ x: p.x + normals[i].x * lateral[i], z: p.z + normals[i].z * lateral[i] }));
  horizontal[0] = { x: start.px, z: start.pz };
  horizontal[N] = { x: arrive[0], z: arrive[2] };
  if (!tiny) {
    const original = makeLine(horizontal);
    const span = Math.min(40, original.len * 0.25);
    const begin = original.len - span;
    const a = original.at(begin);
    const prev = original.at(Math.max(0, begin - 4)), next = original.at(begin + 4);
    const il = Math.hypot(next.x - prev.x, next.z - prev.z) || 1;
    const ix = (next.x - prev.x) / il, iz = (next.z - prev.z) / il;
    const endA = greenPoint(bestA, bestSide, 0), endB = greenPoint(bestA, bestSide, 0.02);
    const el = Math.hypot(endB[0] - endA[0], endB[2] - endA[2]) || 1;
    const ex = (endB[0] - endA[0]) / el, ez = (endB[2] - endA[2]) / el;
    const count = Math.max(2, Math.ceil(span / 2));
    // Keep the beginning of the curve and use unit-normalized Hermite tangents.
    const keep: XZ[] = [];
    for (let d = 0; d < begin; d += 2) {
      const q = original.at(d); keep.push({ x: q.x, z: q.z });
    }
    for (let k = 0; k <= count; k++) {
      const u = k / count, u2 = u * u, u3 = u2 * u;
      const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u;
      const h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
      keep.push({
        x: h00 * a.x + h10 * ix * span + h01 * arrive[0] + h11 * ex * span,
        z: h00 * a.z + h10 * iz * span + h01 * arrive[2] + h11 * ez * span,
      });
    }
    horizontal.splice(0, horizontal.length, ...keep);
  }
  const route = makeLine(horizontal);

  // One broad height envelope: never follow individual dips or bumps in the ground.
  const DN = Math.max(8, Math.ceil(route.len / 2));
  const dense: P3[] = [];
  const ground: number[] = [];
  for (let i = 0; i <= DN; i++) {
    const p = route.at(route.len * i / DN);
    dense.push({ x: p.x, y: 0, z: p.z });
    ground.push(flySurface(g, p.x, p.z));
  }
  const onLine: FlyObstacle[] = [];
  const spacing = Math.max(0.01, route.len / DN);
  const minCruise = long ? 24 : 19;
  const descentAt = (x: number, z: number) =>
    smoother((85 - Math.hypot(x - pinX, z - pinZ)) / Math.max(1, 85 - arrivalR));

  // Start from the highest ground needed for cruise and spread it forward and backward
  // with a limited slope. Gaussian low-pass removes the corners.
  let env = ground.map((h) => h + Math.max(minCruise, cruiseH - 2));
  const envSlope = 0.09;
  for (let i = 1; i <= DN; i++) env[i] = Math.max(env[i], env[i - 1] - envSlope * spacing);
  for (let i = DN - 1; i >= 0; i--) env[i] = Math.max(env[i], env[i + 1] - envSlope * spacing);

  const sigma = 40 / spacing;
  const kernelR = Math.ceil(sigma * 2.2);
  const kernel: number[] = [];
  for (let k = -kernelR; k <= kernelR; k++) kernel.push(Math.exp(-0.5 * (k / sigma) ** 2));
  const gaussian = (values: number[], edge: "hold" | "zero"): number[] => values.map((_, i) => {
    let sum = 0, weight = 0;
    for (let k = -kernelR; k <= kernelR; k++) {
      const j = i + k;
      const w = kernel[k + kernelR];
      const v = j < 0 || j > DN ? (edge === "zero" ? 0 : values[j < 0 ? 0 : DN]) : values[j];
      sum += v * w;
      weight += w;
    }
    return sum / weight;
  });
  env = gaussian(env, "hold");

  for (let i = 0; i <= DN; i++) {
    const p = dense[i];
    p.y = lerp(env[i], arrive[1], descentAt(p.x, p.z));
  }
  // Lift smoothly wherever the smoothed envelope is still too low.
  for (let pass = 0; pass < 5; pass++) {
    const deficit = dense.map((p, i) => {
      const d = descentAt(p.x, p.z);
      const required = Math.max(
        ground[i] + FLY_CLEARANCE_M + 0.3,
        lerp(ground[i] + minCruise, arrive[1], d) * (1 - d) + (ground[i] + FLY_CLEARANCE_M + 0.3) * d,
      );
      return i === DN ? 0 : Math.max(0, required - p.y);
    });
    if (!deficit.some((v) => v > 0.01)) break;
    // Spread the deficit, then low-pass. The widening radius exceeds the filter overlap.
    const spreadR = kernelR;
    const wide: number[] = new Array(DN + 1);
    const queue: number[] = [];
    let head = 0, right = -1;
    for (let i = 0; i <= DN; i++) {
      while (right < Math.min(DN, i + spreadR)) {
        right++;
        while (queue.length > head && deficit[queue[queue.length - 1]] <= deficit[right]) queue.pop();
        queue.push(right);
      }
      while (queue[head] < i - spreadR) head++;
      wide[i] = deficit[queue[head]];
    }
    const smooth = gaussian(wide, "hold");
    for (let i = 0; i < DN; i++) dense[i].y += smooth[i];
  }
  dense[DN] = { x: arrive[0], y: arrive[1], z: arrive[2] };
  for (let i = 1; i <= DN; i++) {
    const p = dense[i];
    for (const o of nearby(p.x, p.z, 3)) {
      if (Math.hypot(o.x - p.x, o.z - p.z) < o.r + 2.6 && p.y < o.top + 3.4 && !onLine.includes(o)) onLine.push(o);
    }
  }
  const denseCum = polyLength(dense);
  const L = denseCum[DN];
  const cruise = dense[Math.floor(DN / 2)].y;

  // Timing: 1.5 s smooth acceleration, steady cruise, then slow down to the speed of the green arc.
  const seconds = tiny ? 3 : flyOutboundSeconds(lengthM);
  const legFrames = Math.round(seconds * 60);
  const legS = legFrames * H;
  const arcS = FLY_ARC_S, settleS = FLY_SETTLE_S;
  const holdS = arcS + settleS;
  const outroS = 3;
  const returnAt = legS + holdS;

  const accS = Math.min(2.4, legS * 0.32);
  const decS = Math.min(4.5, legS * 0.4);
  const arcLength = (() => {
    let l = 0;
    let a = greenPoint(bestA, bestSide, 0);
    for (let k = 1; k <= 48; k++) {
      const b = greenPoint(bestA, bestSide, k / 48);
      l += vlen(vsub(b, a)); a = b;
    }
    return l;
  })();
  const endSpeed = arcLength / arcS;
  const weighted = 0.5 * accS + (legS - accS - decS) + 0.5 * decS;
  const cruiseSpeed = Math.max(endSpeed, (L - endSpeed * 0.5 * decS) / weighted);
  const speeds = new Array<number>(legFrames + 1).fill(0);
  for (let i = 0; i <= legFrames; i++) {
    const t = i * H;
    let v = cruiseSpeed;
    // Cubic ramps get the camera moving promptly while keeping acceleration below 36 m/s².
    const ramp = (x: number) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
    if (t < accS) v = cruiseSpeed * ramp(t / accS);
    else if (t > legS - decS) v = lerp(cruiseSpeed, endSpeed, ramp((t - (legS - decS)) / decS));
    speeds[i] = v;
  }
  const travel = [0];
  for (let i = 1; i <= legFrames; i++) travel.push(travel[i - 1] + (speeds[i - 1] + speeds[i]) * 0.5 * H);

  const iHold0 = legFrames;
  const iHold1 = iHold0 + Math.round(holdS / H);
  const n = iHold1 + Math.round(outroS / H) + 1;
  const pos: V3[] = new Array(n);
  for (let i = 0; i <= iHold0; i++) {
    const t = i * H;
    const d = L * travel[i] / (travel[legFrames] || 1);
    const p = arcAt(dense, denseCum, d);
    // Climb independently so the camera is 8 m up soon after leaving the tee.
    const climb = smoother(t / Math.min(FLY_CLIMB_S, legS * 0.6));
    pos[i] = [p.x, lerp(start.py, p.y, climb), p.z];
  }
  pos[0] = [start.px, start.py, start.pz];
  pos[iHold0] = [...arrive];
  {
    let progress = 0;
    const rate = (t: number) => (1 / arcS) * lerp(1, 0.25, smoother((t - 1.4) / 2.0));
    for (let i = iHold0 + 1; i <= iHold1; i++) {
      const t0 = (i - 1 - iHold0) * H, t1 = (i - iHold0) * H;
      progress += (rate(t0) + rate(t1)) * 0.5 * H;
      pos[i] = greenAlong(bestA, bestSide, progress);
    }
  }

  // ---- Smooth vertical flight in time ----------------------------------------------------
  // The envelope above clears the ground. Filter it again in time, climb into it once, and
  // descend once towards the green.
  const timeFilter = (values: number[], sigmaS: number): number[] => {
    // Three box filters approximate a Gaussian and run in linear time.
    const radius = Math.max(1, Math.round(sigmaS * 60));
    let cur = values;
    const len = values.length;
    for (let pass = 0; pass < 3; pass++) {
      const prefix = new Array<number>(len + 2 * radius + 1);
      prefix[0] = 0;
      for (let j = -radius; j < len + radius; j++) {
        const k = Math.max(0, Math.min(len - 1, j));
        prefix[j + radius + 1] = prefix[j + radius] + cur[k];
      }
      const next = new Array<number>(len);
      for (let i = 0; i < len; i++) next[i] = (prefix[i + 2 * radius + 1] - prefix[i]) / (2 * radius + 1);
      cur = next;
    }
    return cur;
  };
  const liftSmooth = (values: number[], deficit: number[], sigmaS: number): number[] => {
    const radius = Math.max(1, Math.round(sigmaS * 60)) * 3;
    const len = deficit.length;
    const wide = new Array<number>(len);
    const deque = new Int32Array(len);
    let head = 0, tail = 0, right = -1;
    for (let i = 0; i < len; i++) {
      while (right < Math.min(len - 1, i + radius)) {
        right++;
        while (tail > head && deficit[deque[tail - 1]] <= deficit[deque[right]]) tail--;
        deque[tail++] = right;
      }
      while (tail > head && deque[head] < i - radius) head++;
      wide[i] = deficit[deque[head]];
    }
    const add = timeFilter(wide, sigmaS);
    return values.map((v, i) => v + add[i]);
  };

  let descentI = iHold0;
  for (let i = 1; i <= iHold0; i++) {
    if (Math.hypot(pos[i][0] - pinX, pos[i][2] - pinZ) <= 85) { descentI = i; break; }
  }
  const climbS = Math.min(FLY_CLIMB_S, legS * 0.6);
  {
    const surfaces = pos.slice(0, iHold0 + 1).map((q) => flySurface(g, q[0], q[2]));
    const rawEnv = pos.slice(0, iHold0 + 1).map((_, i) => {
      const d = L * travel[i] / (travel[legFrames] || 1);
      let lo = 1, hi = DN;
      while (lo < hi) { const m = (lo + hi) >> 1; if (denseCum[m] < d) lo = m + 1; else hi = m; }
      const k = clamp01((d - denseCum[lo - 1]) / ((denseCum[lo] - denseCum[lo - 1]) || 1));
      return lerp(env[lo - 1], env[lo], k);
    });
    const td = tiny ? 0 : Math.max(0.5, descentI * H);
    const candidates: number[][] = [];
    const first = timeFilter(rawEnv, 0.4);
    candidates.push(first);
    candidates.push(timeFilter(rawEnv, 0.9));

    // Broad cruise curves: a straight slope or a single gentle bend above the terrain.
    const cruiseIdx: number[] = [];
    for (let i = Math.min(iHold0, Math.ceil(climbS / H)); i <= Math.min(iHold0, descentI); i += 3) cruiseIdx.push(i);
    if (descentI > 0) cruiseIdx.push(Math.min(iHold0, descentI));
    const a0 = rawEnv[Math.min(iHold0, Math.round(climbS / H))];
    const a1 = rawEnv[Math.min(iHold0, descentI)];
    const trend = a1 - a0;
    for (const curvature of [-12, 0, 12, 24]) {
      for (const shift of [-16, -8, 0, 8, 16]) {
        const slope = trend + shift;
        const shape = (i: number) => {
          const x = i * H / Math.max(1, td);
          const xx = Math.min(x, 1.4);
          return slope * xx + curvature * xx * xx;
        };
        let offset = -Infinity;
        for (const i of cruiseIdx) offset = Math.max(offset, surfaces[i] + minCruise + 0.35 - shape(i));
        if (!Number.isFinite(offset)) continue;
        // Prefer the nominal cruise height, but allow a little lower if needed for smoothness.
        const c = rawEnv.map((_, i) => offset + shape(i));
        candidates.push(c);
      }
    }

    const hiCruise = long ? 30 : 24;
    let best: number[] = [], bestScore = Infinity;
    const consider = (c: number[], startDescent: number, endEarlier: number) => {
      const ys = new Array<number>(iHold0 + 1);
      const finish = legS - endEarlier;
      for (let i = 0; i <= iHold0; i++) {
        const t = i * H;
        const down = smoother((t - startDescent) / Math.max(0.4, finish - startDescent));
        const cruisePart = lerp(c[i], arrive[1], down);
        ys[i] = lerp(start.py, cruisePart, smoother(t / climbS));
      }
      ys[0] = start.py;
      ys[iHold0] = arrive[1];

      // Elevated tees: rise first, then glide down after leaving the high ground.
      let unsafeTakeoff = false;
      const limit = Math.min(iHold0, Math.ceil(climbS / H));
      for (let i = 1; i <= limit; i++) {
        if (surfaces[i] > start.py - 6 && ys[i] < surfaces[i] + 1.6) { unsafeTakeoff = true; break; }
      }
      if (unsafeTakeoff) {
        let lastHigh = 0.6;
        for (let i = 1; i <= limit; i++) {
          if (surfaces[i] > start.py - 1.0) lastHigh = i * H;
        }
        const begin = Math.min(Math.max(0.7, lastHigh), legS * 0.3);
        const end = Math.min(legS, Math.max(climbS, begin + 2.4));
        const top = start.py + 5;
        for (let i = 1; i <= iHold0; i++) {
          const t = i * H;
          const down = smoother((t - startDescent) / Math.max(0.4, finish - startDescent));
          const cruisePart = lerp(c[i], arrive[1], down);
          const rising = lerp(start.py, Math.max(top, c[i]), smoother(t / climbS));
          ys[i] = lerp(rising, cruisePart, smoother((t - begin) / Math.max(0.5, end - begin)));
        }
        ys[iHold0] = arrive[1];
      }

      let score = 0, hits = 0, below = 0, within = 0, count = 0;
      let cleared = false;
      let maxA = 0;
      for (let i = 1; i <= iHold0; i++) {
        const t = i * H;
        const clear = ys[i] - surfaces[i];
        if (clear >= FLY_CLEARANCE_M + 0.15) cleared = true;
        if (((cleared || t >= climbS) && clear < FLY_CLEARANCE_M + 0.15) || clear < 1.2) hits++;
        if (i < iHold0) maxA = Math.max(maxA, Math.abs(ys[i + 1] - 2 * ys[i] + ys[i - 1]) / (H * H));
        if (t >= FLY_CLIMB_S && Math.hypot(pos[i][0] - pinX, pos[i][2] - pinZ) > 90 && i % 3 === 0) {
          count++;
          if (clear < minCruise - 0.5) below++;
          if (clear >= minCruise - 0.5 && clear <= hiCruise + 0.5) within++;
        }
      }
      if (count) {
        if (below > count * 0.1) score += 30 + 100 * below / count;
        if (!within) score += 60;
      }
      score += hits * 20 + Math.max(0, maxA - 24) * 12;
      // Measure acceleration reversals on the smoothed vertical acceleration.
      const prefix = new Array<number>(iHold0 + 1).fill(0);
      for (let i = 1; i < iHold0; i++) prefix[i] = (ys[i + 1] - 2 * ys[i] + ys[i - 1]) / (H * H);
      let signs = 0, last = 0, sum = 0;
      for (let i = 1; i <= Math.min(iHold0 - 1, 10); i++) sum += prefix[i];
      for (let i = 1; i < iHold0; i++) {
        const add = i + 9, rem = i - 10;
        if (i > 1) {
          if (add < iHold0) sum += prefix[add];
          if (rem >= 1) sum -= prefix[rem];
        }
        if (i % 3 !== 0) continue;
        const lo = Math.max(1, i - 9), hi = Math.min(iHold0 - 1, i + 9);
        const av = sum / Math.max(1, hi - lo + 1);
        const sg = av > 1.5 ? 1 : av < -1.5 ? -1 : 0;
        if (sg && sg !== last) { if (last) signs++; last = sg; }
      }
      score += Math.max(0, signs - 4) * 25;
      score += Math.max(0, td - startDescent) * 2;
      // Keep the cruise close to the requested height.
      let excess = 0;
      for (const i of cruiseIdx) excess += Math.max(0, c[i] - surfaces[i] - cruiseH);
      score += excess / Math.max(1, cruiseIdx.length) * 0.15;
      if (score < bestScore) { bestScore = score; best = ys; }
    };

    for (const c of candidates) {
      consider(c, td, 0);
      if (bestScore < 4) break;
    }
    if (bestScore >= 4 && !tiny) {
      // Large drops need a longer, gentler descent.
      const baseCandidates = candidates.slice(0, 2).concat(
        [candidates.reduce((bestC, c) => {
          const mid = Math.min(iHold0, descentI);
          return c[mid] < bestC[mid] ? c : bestC;
        }, candidates[0])]
      );
      for (const earlier of [0.75, 1.5, 2.25, 3]) {
        for (const c of baseCandidates) consider(c, Math.max(climbS, td - earlier), 0);
      }
      if (bestScore >= 4) {
        for (const earlier of [1.5, 3]) for (const c of candidates.slice(2)) consider(c, Math.max(climbS, td - earlier), 0);
      }
    }
    for (let i = 1; i <= iHold0; i++) pos[i][1] = best[i];
  }

  // Return: leave the settled view and join the corridor back to the tee without retracing
  // the green arc, which would reverse the camera.
  const settled = pos[iHold1];
  let joinI = DN - 1;
  while (joinI > 0 && L - denseCum[joinI] < Math.min(45, L * 0.3)) joinI--;
  const homePts: P3[] = [];
  {
    const join = dense[Math.max(0, joinI)];
    const before = dense[Math.max(0, joinI - 2)], after = dense[Math.max(0, joinI)];
    let dx = before.x - after.x, dz = before.z - after.z;
    const dl = Math.hypot(dx, dz) || 1;
    dx /= dl; dz /= dl;
    const span = Math.hypot(join.x - settled[0], join.z - settled[2]) || 1;
    const sx = (join.x - settled[0]) / span, sz = (join.z - settled[2]) / span;
    const count = Math.max(4, Math.ceil(span / 2));
    for (let k = 0; k < count; k++) {
      const u = k / count, u2 = u * u, u3 = u2 * u;
      const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u;
      const h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
      homePts.push({
        x: h00 * settled[0] + h10 * sx * span + h01 * join.x + h11 * dx * span,
        y: 0,
        z: h00 * settled[2] + h10 * sz * span + h01 * join.z + h11 * dz * span,
      });
    }
    for (let i = Math.max(0, joinI); i >= 0; i--) homePts.push({ x: dense[i].x, y: 0, z: dense[i].z });
  }
  for (let pass = 0; pass < 12; pass++) {
    const prev = homePts.map((q) => ({ ...q }));
    for (let i = 1; i < homePts.length - 1; i++) {
      homePts[i].x = (prev[i - 1].x + 2 * prev[i].x + prev[i + 1].x) / 4;
      homePts[i].z = (prev[i - 1].z + 2 * prev[i].z + prev[i + 1].z) / 4;
    }
  }
  const homeLine = makeLine(homePts);
  for (let i = iHold1 + 1; i < n; i++) {
    const u = clamp01((i - iHold1) / (n - 1 - iHold1));
    const q = homeLine.at(homeLine.len * returnEase(u));
    pos[i] = [q.x, 0, q.z];
  }
  pos[n - 1] = [start.px, start.py, start.pz];

  // Return height: one rise from the green and one broad descent to the tee.
  {
    let high = Math.max(settled[1], start.py + 10);
    for (let i = iHold1 + 1; i < n - 1; i++) {
      const q = pos[i];
      if (Math.hypot(q[0] - start.px, q[2] - start.pz) < FLY_TEE_RADIUS_M - 1) continue;
      high = Math.max(high, flySurface(g, q[0], q[2]) + 11);
    }
    let landingY = start.py;
    for (let i = iHold1 + 1; i < n - 1; i++) {
      const q = pos[i];
      const d = Math.hypot(q[0] - start.px, q[2] - start.pz);
      if (d >= FLY_TEE_RADIUS_M - 1 && d <= FLY_TEE_RADIUS_M + 16)
        landingY = Math.max(landingY, flySurface(g, q[0], q[2]) + FLY_CLEARANCE_M + 1);
    }
    landingY = Math.min(high, Math.max(landingY, Math.min(high, start.py + FLY_CLEARANCE_M + 1)));

    const rf = n - 1 - iHold1;
    let innerI = rf - 1;
    while (innerI > 0 && Math.hypot(pos[iHold1 + innerI][0] - start.px, pos[iHold1 + innerI][2] - start.pz) < FLY_TEE_RADIUS_M + 2) innerI--;
    const innerU = Math.max(0.05, innerI / rf);
    const riseEnd = Math.min(0.42, innerU * 0.55);

    // Require the highest ground in a short window ahead, with one metre of margin.
    const required = new Array<number>(rf + 1).fill(-Infinity);
    for (let k = 1; k <= innerI; k++) {
      let m = -Infinity;
      for (let j = k; j <= Math.min(innerI, k + 4); j++) {
        const q = pos[iHold1 + j];
        m = Math.max(m, flySurface(g, q[0], q[2]));
      }
      required[k] = m + FLY_CLEARANCE_M + 1;
    }

    let bestRet: number[] = [], bestDeficit = Infinity;
    for (const delay of [0, 0.15, 0.3, 0.45, 0.6, 0.72]) {
      const fallStart = lerp(riseEnd, innerU, delay);
      const ys = new Array<number>(rf + 1).fill(0);
      let deficit = 0;
      for (let k = 1; k < rf; k++) {
        const u = k / rf;
        if (u < riseEnd) ys[k] = lerp(settled[1], high, smoother(u / riseEnd));
        else if (u < innerU) ys[k] = lerp(high, landingY, smoother((u - fallStart) / (innerU - fallStart)));
        else ys[k] = lerp(landingY, start.py, smoother((u - innerU) / Math.max(1e-6, 1 - innerU)));
        if (k <= innerI) deficit += Math.max(0, required[k] - ys[k]);
      }
      if (deficit < bestDeficit) { bestDeficit = deficit; bestRet = ys; }
      if (deficit <= 1e-6) break;
    }
    for (let k = 1; k < rf; k++) pos[iHold1 + k][1] = bestRet[k];

    for (let pass = 0; pass < 5; pass++) {
      const ret = pos.slice(iHold1).map((q) => q[1]);
      const def = ret.map((y, k) => k === 0 || k > innerI ? 0 : Math.max(0, required[k] - y));
      if (!def.some((v) => v > 0.01)) break;
      const lifted = liftSmooth(ret, def, 0.15);
      for (let k = 1; k < rf; k++) {
        const u = k / rf;
        const w = smoother(u / 0.12) * smoother((1 - u) / Math.max(0.03, 1 - innerU));
        pos[iHold1 + k][1] = ret[k] + (lifted[k] - ret[k]) * w;
      }
    }
  }

  // Clearance envelope from the highest ground ahead, plus one metre. Smooth corrections
  // span broad intervals so the initial climb and the descent remain continuous.
  {
    let front = pos.slice(0, iHold0 + 1).map((q) => q[1]);
    const surf = pos.slice(0, iHold0 + 1).map((q) => flySurface(g, q[0], q[2]));
    let cleared = iHold0;
    for (let i = 1; i <= iHold0; i++) {
      if (front[i] >= surf[i] + FLY_CLEARANCE_M + 0.3) { cleared = i; break; }
    }
    const objects = new Array<number>(front.length).fill(-Infinity);
    for (let i = 1; i < iHold0; i++) {
      const q = pos[i];
      for (const o of nearby(q[0], q[2], 2.2)) {
        if (o.landmark && Math.hypot(o.x - q[0], o.z - q[2]) < o.r + 2.2 &&
            Math.hypot(q[0] - start.px, front[i] - start.py, q[2] - start.pz) >= 12) {
          objects[i] = Math.max(objects[i], o.top + 3.3);
        }
      }
    }

    const weight = front.map((_, i) => {
      const t = i * H;
      return smoother(t / Math.max(1.2, climbS * 0.7)) * smoother((legS - t) / 1.6);
    });
    for (let pass = 0; pass < 3; pass++) {
      let needs = false;
      const def = front.map((y, i) => {
        if (i <= cleared || i === iHold0) return 0;
        const pinD = Math.hypot(pos[i][0] - pinX, pos[i][2] - pinZ);
        const margin = lerp(0.15, 1.0, smoother((pinD - arrivalR) / 30));
        let high = surf[i];
        if (pinD > 85) {
          for (let j = i + 3; j <= Math.min(iHold0, i + 18); j += 3) high = Math.max(high, surf[j]);
        }
        if (y < surf[i] + FLY_CLEARANCE_M + 0.4 || y < objects[i]) needs = true;
        const target = Math.max(high + FLY_CLEARANCE_M + margin, objects[i]);
        if (target <= y) return 0;
        // Near the fixed endpoints, avoid amplifying a tiny deficit into a large correction.
        return (target - y) / Math.max(0.5, weight[i]);
      });
      if (!needs) break;
      const zero = new Array<number>(front.length).fill(0);
      const add = liftSmooth(zero, def, 0.55);
      front = front.map((y, i) => y + Math.max(0, add[i]) * weight[i]);
    }

    // Fix any remaining hard-clearance deficit with an asymmetric smooth bump.
    for (let pass = 0; pass < 12; pass++) {
      let worst = 0, at = -1;
      for (let i = cleared + 1; i < iHold0; i++) {
        const d = Math.max(surf[i] + FLY_CLEARANCE_M + 0.08, objects[i]) - front[i];
        if (d > worst) { worst = d; at = i; }
      }
      if (at < 0) break;
      const left = Math.min(at, 120), right = Math.min(iHold0 - at, 120);
      for (let i = at - left; i <= at + right; i++) {
        const x = i < at ? (at - i) / Math.max(1, left) : (i - at) / Math.max(1, right);
        const q = Math.max(0, 1 - x * x);
        front[i] += worst * q * q * q;
      }
    }
    for (let i = 1; i < iHold0; i++) pos[i][1] = front[i];
  }

  // Lens and view.
  const aerialFov = flyVerticalFov(FLY_AERIAL_HFOV, asp);
  const greenFov = flyVerticalFov(FLY_GREEN_HFOV, asp);
  const fovs: number[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const t = i * H;
    if (i <= iHold0) {
      const p = pos[i];
      const d = Math.hypot(p[0] - pinX, p[2] - pinZ);
      const out = lerp(start.fov, aerialFov, smoother(t / 1.5));
      // Distance can increase briefly at the start; fade the green lens in only near the end.
      const toGreen = smoother((85 - d) / Math.max(1, 85 - arrivalR)) * smoother(t / Math.max(1.5, legS * 0.35));
      fovs[i] = lerp(out, greenFov, toGreen);
    } else if (i <= iHold1) fovs[i] = greenFov;
    else fovs[i] = lerp(greenFov, start.fov, smoother((t - returnAt) / outroS));
  }
  const d0 = dirOf(start);
  const raw: V3[] = new Array(n);
  let along = centre.project(pos[0][0], pos[0][2]);
  let lastYaw = Math.atan2(d0[2], d0[0]);
  for (let i = 0; i <= iHold1; i++) {
    const p = pos[i];
    const t = i * H;
    along = centre.project(p[0], p[2], Math.max(0, along - 12), Math.min(centre.len, along + 25));
    const ahead = centre.at(Math.min(centre.len + 30, along + 55));
    let yaw = Math.atan2(ahead.z - p[2], ahead.x - p[0]);
    if (Math.hypot(ahead.z - p[2], ahead.x - p[0]) < 0.5) yaw = lastYaw;
    lastYaw = yaw;
    const d = Math.hypot(p[0] - pinX, p[2] - pinZ);
    const pinYaw = Math.atan2(pinZ - p[2], pinX - p[0]);
    const pinPitch = Math.atan2(pin[1] - p[1], Math.max(0.01, d));

    // Find the distant skyline straight ahead and put it about a quarter down from the top.
    const tanHalf = Math.tan(fovs[i] * Math.PI / 360);
    let horizon = 0;
    {
      let maxA = -Infinity;
      for (const reach of [120, 180, 260, 360, 480]) {
        const x = p[0] + Math.cos(yaw) * reach, z = p[2] + Math.sin(yaw) * reach;
        const a = Math.atan2(flySurface(g, x, z) - p[1], reach);
        maxA = Math.max(maxA, a);
      }
      horizon = Math.max(-0.12, Math.min(0.12, maxA));
    }
    // 24 % of the frame above the distant ground leaves room for sky; trees and mountains take a little.
    const skyPitch = horizon - Math.atan(0.52 * tanHalf);
    const toPin = smoother((100 - d) / (100 - arrivalR));
    const blend = tiny ? 1 : toPin;
    const y1 = angleLerp(yaw, pinYaw, blend);
    // Keep the aerial framing while turning towards the pin, then tilt down to the flag.
    const tilt = tiny ? 1 : smoother((70 - d) / Math.max(1, 70 - arrivalR));
    let pitch = lerp(skyPitch, pinPitch, i >= iHold0 ? 1 : tilt);
    if (i >= iHold0) pitch = pinPitch;
    const desired = yawPitch(i >= iHold0 ? pinYaw : y1, pitch);
    raw[i] = slerpDir(d0, desired, smoother(t / 1.8));
  }
  // Returning: hold the green view briefly, then turn back to the player's view.
  for (let i = iHold1 + 1; i < n; i++) {
    const u = (i - iHold1) / (n - 1 - iHold1);
    raw[i] = slerpDir(raw[iHold1], d0, smoother((u - 0.2) / 0.75));
  }
  let dirs = smoothDirs(raw, 0.22 / H, 2);
  dirs[0] = d0;
  dirs[n - 1] = d0;

  fovs[0] = start.fov;
  fovs[n - 1] = start.fov;

  const track: Track = {
    pos, dir: dirs, fov: fovs, h: H, begin: { ...start }, legS, end: { ...start },
  };
  return {
    start: { ...start }, introS: legS, cruiseS: 0, holdS, outroS, ground: g, obstacles, track, pin,
    returnAt, onLine, cruiseY: cruise, fadeEnd: false, legS, arcS, cruiseH, aspect: asp,
  };
}

function trackSample(tr: Track, time: number): { p: V3; d: V3; f: number } {
  const last = tr.pos.length - 1;
  const f = Math.max(0, Math.min(last, time / tr.h));
  const i = Math.min(last - 1, Math.floor(f));
  const k = f - i;
  const p0 = tr.pos[Math.max(0, i - 1)], p1 = tr.pos[i], p2 = tr.pos[i + 1], p3 = tr.pos[Math.min(last, i + 2)];
  const k2 = k * k, k3 = k2 * k;
  const h00 = 2 * k3 - 3 * k2 + 1, h10 = k3 - 2 * k2 + k;
  const h01 = -2 * k3 + 3 * k2, h11 = k3 - k2;
  const p = [0, 1, 2].map((a) =>
    h00 * p1[a] + h10 * (p2[a] - p0[a]) * 0.5 + h01 * p2[a] + h11 * (p3[a] - p1[a]) * 0.5) as V3;
  return {
    p,
    d: slerpDir(tr.dir[i], tr.dir[i + 1], k),
    f: tr.fov ? lerp(tr.fov[i], tr.fov[i + 1], k) : tr.begin.fov,
  };
}

/** A short flight rises gently towards the green and returns, without a separate aerial cruise. */
function shortFlyover(plan: FlyoverPlan): FlyoverPlan {
  const old = plan.track, start = plan.start, g = plan.ground;
  const pinX = plan.pin[0], pinZ = plan.pin[2];
  const distance = Math.hypot(start.px - pinX, start.pz - pinZ);
  const total = lerp(5.0, 6.0, clamp01((distance - 40) / 70));
  const outN = Math.round(total * 0.62 / H);
  const arcN = Math.round(total * 0.10 / H);
  const settleN = Math.round(total * 0.05 / H);
  const holdN = arcN + settleN;
  const retN = Math.round(total / H) - outN - holdN;
  const ret0 = outN + holdN, n = ret0 + retN + 1;
  const pos: V3[] = new Array(n);
  for (let i = 0; i <= outN; i++) pos[i] = trackSample(old, plan.legS * i / outN).p;
  for (let i = 1; i <= holdN; i++) pos[outN + i] = trackSample(old, plan.legS + plan.holdS * i / holdN).p;
  for (let i = 1; i <= retN; i++) pos[ret0 + i] = trackSample(old, plan.returnAt + plan.outroS * i / retN).p;
  pos[0] = [start.px, start.py, start.pz];
  pos[n - 1] = [start.px, start.py, start.pz];

  const arrive = pos[outN][1], settled = pos[ret0][1];
  // One gentle rise and descent. Choose a clearance between 14 and 18 m.
  const shapeOut = (u: number): number => lerp(start.py, arrive, smoother(u));
  const middle = Math.round(outN * 0.5);
  const midGround = flySurface(g, pos[middle][0], pos[middle][2]);
  let amplitude = Math.max(0, midGround + 16 - shapeOut(0.5));

  // Keep one broad curve; raise its whole arc rather than adding local bumps.
  const buildOut = (a: number): number[] => {
    const out: number[] = [];
    for (let i = 0; i <= outN; i++) {
      const u = i / outN;
      out.push(shapeOut(u) + a * Math.sin(Math.PI * u) ** 2);
    }
    return out;
  };
  let outY = buildOut(amplitude);
  for (let pass = 0; pass < 20; pass++) {
    let bad = false, cleared = false;
    for (let i = 1; i < outN; i++) {
      const c = outY[i] - flySurface(g, pos[i][0], pos[i][2]);
      if (c >= FLY_CLEARANCE_M + 0.3) cleared = true;
      if (c < 1.2 || (cleared && c < FLY_CLEARANCE_M + 0.3 && i < outN - 3)) bad = true;
    }
    if (!bad) break;
    amplitude += 0.75;
    outY = buildOut(amplitude);
  }
  for (let i = 1; i < outN; i++) pos[i][1] = outY[i];

  // Return over a broad arc, rising away from the green before descending to the tee.
  let high = Math.max(settled, start.py + 10);
  for (let i = ret0 + 1; i < n - 1; i++) {
    const q = pos[i];
    if (Math.hypot(q[0] - start.px, q[2] - start.pz) >= FLY_TEE_RADIUS_M - 1)
      high = Math.max(high, flySurface(g, q[0], q[2]) + 11);
  }
  // One broad return: rise once, stay high across the hole and descend once to the tee.
  // If the middle is still too low, increase the single peak of the whole curve.
  let best: number[] = [], bestDeficit = Infinity;
  for (let pass = 0; pass < 9; pass++) {
    const peakY = high + pass * 1.5;
    for (const hold of [0.4, 0.52, 0.62, 0.7, 0.76]) {
      const ys = new Array<number>(retN + 1);
      let deficit = 0;
      for (let k = 0; k <= retN; k++) {
        const u = k / retN, q = pos[ret0 + k];
        const up = lerp(settled, peakY, smoother(u / 0.34));
        const y = lerp(up, start.py, smoother((u - hold) / (1 - hold)));
        ys[k] = y;
        if (k === 0 || k === retN) continue;
        if (Math.hypot(q[0] - start.px, q[2] - start.pz) < FLY_TEE_RADIUS_M - 0.5) continue;
        deficit += Math.max(0, flySurface(g, q[0], q[2]) + FLY_CLEARANCE_M + 0.3 - y);
      }
      if (deficit < bestDeficit) { bestDeficit = deficit; best = ys; }
      if (deficit <= 1e-8) break;
    }
    if (bestDeficit <= 1e-8) break;
  }
  for (let k = 1; k < retN; k++) pos[ret0 + k][1] = best[k];

  const d0 = dirOf(start);
  const raw: V3[] = new Array(n);
  for (let i = 0; i <= ret0; i++) {
    const q = pos[i];
    const toward = vnorm([plan.pin[0] - q[0], plan.pin[1] - q[1], plan.pin[2] - q[2]]);
    raw[i] = slerpDir(d0, toward, smoother(i / (outN * 0.7)));
  }
  for (let i = ret0 + 1; i < n; i++) raw[i] = slerpDir(raw[ret0], d0, smoother((i - ret0) / retN));
  const dirs = smoothDirs(raw, 0.12 / H, 1);
  dirs[0] = d0;
  dirs[n - 1] = d0;
  const asp = plan.aspect ?? 16 / 9;
  const h0 = flyHorizontalFov(start.fov, asp);
  const narrow = flyVerticalFov(h0 - 3, asp);
  const fovs = pos.map((_, i) => {
    if (i <= outN) return lerp(start.fov, narrow, smoother(i / outN));
    if (i <= ret0) return narrow;
    return lerp(narrow, start.fov, smoother((i - ret0) / retN));
  });
  fovs[0] = start.fov;
  fovs[n - 1] = start.fov;
  return {
    ...plan, short: true,
    introS: outN * H, cruiseS: 0, legS: outN * H, arcS: arcN * H,
    holdS: holdN * H, returnAt: ret0 * H, outroS: retN * H, cruiseH: 16,
    track: { pos, dir: dirs, fov: fovs, h: H, begin: { ...start }, end: { ...start }, legS: outN * H },
  };
}

/** From a high tee, glide steadily downhill at no more than 6 m/s. */
function elevatedFlyover(plan: FlyoverPlan): FlyoverPlan {
  if (plan.short) return plan;
  const g = plan.ground, tr = plan.track, pos = tr.pos;
  const leg = Math.round(plan.legS / H), ret = Math.round(plan.returnAt / H), n = pos.length;
  const long = (plan.cruiseH ?? 21.5) > 23;
  const lo = long ? 24 : 19, hi = long ? 30 : 24;
  const cruise: number[] = [];
  for (let t = FLY_CLIMB_S; t < plan.legS; t += 0.1) {
    const q = pos[Math.min(n - 1, Math.round(t / H))];
    if (Math.hypot(q[0] - plan.pin[0], q[2] - plan.pin[2]) > 90) cruise.push(q[1] - flySurface(g, q[0], q[2]));
  }
  if (!cruise.length) return plan;
  const within = cruise.some((h) => h >= lo - 0.5 && h <= hi + 0.5);
  if (within || cruise.every((h) => h >= lo - 0.5 && h <= hi + 25)) return plan;
  const start = plan.start;
  const green = g.sampleHeight(plan.pin[0], plan.pin[2]);
  if (flySurface(g, start.px, start.pz) - green < 8) return plan;

  const drop = (topS: number, endT: number, fade: number): number[] => {
    const out = new Array<number>(ret + 1).fill(0);
    const speed = (t: number) => t <= topS || t >= endT ? 0 :
      5.95 * smoother((t - topS) / 1.1) * (1 - smoother((t - (endT - fade)) / fade));
    for (let i = 1; i <= ret; i++) out[i] = out[i - 1] + (speed((i - 1) * H) + speed(i * H)) * 0.5 * H;
    return out;
  };

  let best: number[] = [], bestBad = Infinity;
  for (const [top0, rise] of [[1.0, 1.5], [1.3, 2.5], [1.7, 4], [2.2, 6]]) {
    const topS = Math.min(top0, plan.legS * 0.2);
    const peak = start.py + rise;
    const ys = pos.map((q) => q[1]);
    const toGreen = drop(topS, plan.legS, Math.min(2.2, plan.legS * 0.25));
    const available = Math.max(0, peak - pos[leg][1]);
    if (toGreen[leg] >= available) {
      const scale = toGreen[leg] > 0 ? available / toGreen[leg] : 0;
      for (let i = 1; i <= leg; i++) {
        const t = i * H;
        ys[i] = t <= topS ? lerp(start.py, peak, smoother(t / topS)) : peak - toGreen[i] * scale;
      }
      // The glide reaches the original green with zero vertical speed, as the green arc begins.
      ys[leg] = pos[leg][1];
    } else {
      // Too short to reach the normal green height: continue the same glide across the green.
      const through = drop(topS, plan.returnAt, Math.min(3.0, plan.holdS));
      let scale = 1;
      for (let i = 1; i <= ret; i++) {
        if (through[i] <= 0) continue;
        const floor = i >= leg ? pos[i][1] : flySurface(g, pos[i][0], pos[i][2]) + FLY_CLEARANCE_M + 0.5;
        if (peak - through[i] < floor && peak > floor) scale = Math.min(scale, (peak - floor) / through[i]);
        else if (peak <= floor && i >= leg) scale = 0;
      }
      for (let i = 1; i <= ret; i++) {
        const t = i * H;
        ys[i] = t <= topS ? lerp(start.py, peak, smoother(t / topS)) : peak - through[i] * scale;
      }
    }

    let bad = 0, cleared = false;
    for (let i = 1; i <= ret; i++) {
      const c = ys[i] - flySurface(g, pos[i][0], pos[i][2]);
      if (c >= FLY_CLEARANCE_M + 0.1) cleared = true;
      if (c < 1.2 || ((cleared || i * H >= FLY_CLIMB_S) && c < FLY_CLEARANCE_M + 0.1)) bad++;
    }
    if (bad < bestBad) { bestBad = bad; best = ys; }
    if (bad === 0) break;
  }
  const ys = best;

  // Build one continuous return from the actual height above the green.
  if (ys[ret] > pos[ret][1] + 1e-4) {
    let top = ret;
    for (let i = ret + 1; i < n - 1; i++) if (pos[i][1] > pos[top][1]) top = i;
    if (top > ret + 1 && pos[top][1] >= ys[ret]) {
      for (let i = ret + 1; i < top; i++)
        ys[i] = lerp(ys[ret], pos[top][1], smoother((i - ret) / (top - ret)));
    } else {
      // Descend once, holding the higher view until the camera approaches the tee.
      const high = ys[ret];
      for (let i = ret + 1; i < n - 1; i++) {
        const u = (i - ret) / (n - 1 - ret);
        const held = lerp(high, Math.max(pos[i][1], high), smoother(u / 0.3));
        ys[i] = lerp(held, pos[i][1], smoother((u - 0.65) / 0.35));
      }
    }
  }

  const next = pos.map((q, i) => [q[0], ys[i], q[2]] as V3);
  // Turn gradually towards the pin and keep that view through the beginning of the return.
  const dirs = tr.dir.map((d) => [...d] as V3);
  const begin = Math.max(plan.legS * 0.4, plan.legS - 2.8);
  for (let i = 1; i < n - 1; i++) {
    const q = next[i];
    const toward = vnorm([plan.pin[0] - q[0], plan.pin[1] - q[1], plan.pin[2] - q[2]]);
    const w = i <= ret
      ? smoother((i * H - begin) / Math.max(0.1, plan.legS - begin))
      : 1 - smoother(((i - ret) / (n - 1 - ret) - 0.15) / 0.65);
    if (w > 0) dirs[i] = slerpDir(tr.dir[i], toward, w);
  }
  return { ...plan, elevated: true, track: { ...tr, pos: next, dir: dirs } };
}

function viewCoverage(q: V3, d: V3, fov: number, o: FlyObstacle): number {
  const right = vnorm(vcross(d, [0, 1, 0]));
  const up = vcross(right, d);
  const tv = Math.tan(fov * Math.PI / 360), th = tv * (16 / 9);
  const v: V3 = [o.x - q[0], o.base + (o.top - o.base) * 0.55 - q[1], o.z - q[2]];
  const z = vdot(v, d);
  if (z <= 1) return 0;
  const hw = o.r / (z * th), hh = (o.top - o.base) * 0.5 / (z * tv);
  const cx = vdot(v, right) / (z * th), cy = vdot(v, up) / (z * tv);
  const w = Math.min(1, cx + hw) - Math.max(-1, cx - hw);
  const h = Math.min(1, cy + hh) - Math.max(-1, cy - hh);
  return w > 0 && h > 0 ? w * h / 4 : 0;
}

function phaseOf(plan: FlyoverPlan, i: number): [number, number] {
  const leg = Math.round(plan.legS / H), ret = Math.round(plan.returnAt / H);
  if (i <= leg) return [0, leg];
  if (i < ret) return [leg, ret];
  return [ret, plan.track.pos.length - 1];
}

function broadWindow(i: number, at: number, a: number, b: number, width: number): number {
  if (i <= a || i >= b) return 0;
  if (i <= at) {
    const left = Math.min(width, at - a);
    return left > 0 && at - i < left ? 1 - smoother((at - i) / left) : 0;
  }
  const right = Math.min(width, b - at);
  return right > 0 && i - right * 0 >= at && i - at < right ? 1 - smoother((i - at) / right) : 0;
}

/** Route around set pieces on the side with most room, and clear trees that cover the view. */
function clearViewObstacles(plan: FlyoverPlan): FlyoverPlan {
  const tr = plan.track, start = plan.start, g = plan.ground;
  let pos = tr.pos.map((q) => [...q] as V3);
  let changed = false;
  const landmarks = plan.obstacles.filter((o) => o.landmark);

  const landmarkAt = (arr: V3[], i: number): FlyObstacle | undefined => {
    const q = arr[i];
    const last = arr[arr.length - 1];
    const near = Math.min(
      Math.hypot(q[0] - arr[0][0], q[1] - arr[0][1], q[2] - arr[0][2]),
      Math.hypot(q[0] - last[0], q[1] - last[1], q[2] - last[2]),
    );
    if (near < 12) return undefined;
    return landmarks.find((o) => Math.hypot(o.x - q[0], o.z - q[2]) < o.r + 2.4 && q[1] < o.top + 3.1);
  };

  const collisions = (arr: V3[], a: number, b: number): number => {
    let count = 0;
    for (let i = Math.max(1, a); i < Math.min(arr.length - 1, b); i += 2) {
      const q = arr[i];
      const home = Math.hypot(q[0] - start.px, q[2] - start.pz);
      const clear = q[1] - flySurface(g, q[0], q[2]);
      if (clear < 1.2 || (home >= FLY_TEE_RADIUS_M && i * H > 1.5 && clear < FLY_CLEARANCE_M)) count++;
      for (const o of landmarks) {
        if (home >= 12 && Math.hypot(o.x - q[0], o.z - q[2]) < o.r + 2.4 && q[1] < o.top + 3.1) count++;
      }
    }
    return count;
  };
  const treeFoot = (arr: V3[], a: number, b: number): number => {
    let count = 0;
    for (let i = Math.max(1, a); i < Math.min(arr.length - 1, b); i += 6) {
      const q = arr[i];
      for (const o of plan.obstacles) {
        if (!o.landmark && Math.abs(o.x - q[0]) < o.r + 2 && Math.abs(o.z - q[2]) < o.r + 2 &&
            Math.hypot(o.x - q[0], o.z - q[2]) < o.r + 2 && q[1] < o.top + 3) count++;
      }
    }
    return count;
  };

  for (let pass = 0; pass < 5 && landmarks.length; pass++) {
    let at = -1, obstacle: FlyObstacle | undefined;
    for (let i = 1; i < pos.length - 1; i++) {
      obstacle = landmarkAt(pos, i);
      if (obstacle) { at = i; break; }
    }
    if (at < 0 || !obstacle) break;
    const o = obstacle;
    const [a, b] = phaseOf(plan, at);
    // Use the closest approach to the set piece as the centre of the detour.
    let centre = at, closest = Infinity;
    for (let i = Math.max(a + 1, at - 60); i < Math.min(b, at + 90); i++) {
      const d = Math.hypot(pos[i][0] - o.x, pos[i][2] - o.z);
      if (d < closest) { closest = d; centre = i; }
    }
    const prev = pos[Math.max(a, centre - 5)], next = pos[Math.min(b, centre + 5)];
    const len = Math.hypot(next[0] - prev[0], next[2] - prev[2]) || 1;
    const nx = -(next[2] - prev[2]) / len, nz = (next[0] - prev[0]) / len;
    const signed = (pos[centre][0] - o.x) * nx + (pos[centre][2] - o.z) * nz;
    let best: V3[] | undefined, bestScore = Infinity;
    for (const side of [-1, 1]) {
      const target = side * (o.r + 6.5);
      const shift = target - signed;
      for (const width of [120, 180, 75]) {
        const cand = pos.map((q, i) => {
          const w = broadWindow(i, centre, a, b, width);
          return [q[0] + nx * shift * w, q[1], q[2] + nz * shift * w] as V3;
        });
        const lo = Math.max(a, centre - width), hi = Math.min(b, centre + width);
        const bad = collisions(cand, lo, hi + 1);
        const trees = treeFoot(cand, lo, hi + 1);
        const score = bad * 1000 + trees * 10 + Math.abs(shift) * 0.1;
        if (bad === 0 && score < bestScore) { bestScore = score; best = cand; }
      }
    }
    if (!best) {
      let need = 0;
      for (let i = Math.max(a + 1, centre - 90); i < Math.min(b, centre + 90); i++) {
        const q = pos[i];
        if (Math.hypot(q[0] - o.x, q[2] - o.z) < o.r + 2.4) need = Math.max(need, o.top + 3.5 - q[1]);
      }
      best = pos.map((q, i) => [q[0], q[1] + Math.max(0, need) * broadWindow(i, centre, a, b, 150), q[2]] as V3);
    }
    pos = best;
    changed = true;
  }

  const coverHits = (arr: V3[], a: number, b: number, stride = 3): { i: number; o: FlyObstacle }[] => {
    const hits: { i: number; o: FlyObstacle }[] = [];
    for (let i = Math.max(0, a); i <= Math.min(arr.length - 1, b); i += stride) {
      const q = arr[i];
      if (Math.hypot(q[0] - start.px, q[1] - start.py, q[2] - start.pz) < 12) continue;
      const d = tr.dir[i], fov = tr.fov ? tr.fov[i] : start.fov;
      const tv = Math.tan(fov * Math.PI / 360);
      for (const o of plan.obstacles) {
        const height = o.top - o.base;
        const bound = 2 * o.r * height / (tv * tv * (16 / 9) * 0.30);
        const dx = o.x - q[0], dz = o.z - q[2];
        if (dx * dx + dz * dz > bound) continue;
        const hold = i >= Math.round(plan.legS / H) && o.landmark;
        if (hold) continue;
        if (viewCoverage(q, d, fov, o) > (o.landmark ? 0.38 : 0.32)) {
          hits.push({ i, o });
          break;
        }
      }
    }
    return hits;
  };

  // Scan a coarse set first; check individual frames around any near-coverage is unnecessary
  // because a covering tree remains visible over several frames.
  let searchFrom = 0;
  for (let pass = 0; pass < 6; pass++) {
    const hits = coverHits(pos, searchFrom, pos.length - 1, 1);
    if (!hits.length) break;
    const hit = hits[0];
    const [a, b] = phaseOf(plan, hit.i);
    // Centre the correction on the middle of this group of covered frames.
    let end = hit.i;
    for (const h of hits) { if (h.i - end > 12 || h.i > b) break; end = h.i; }
    const centre = Math.max(a + 1, Math.min(b - 1, Math.round((hit.i + end) / 2)));
    const prev = pos[Math.max(a, centre - 5)], next = pos[Math.min(b, centre + 5)];
    const len = Math.hypot(next[0] - prev[0], next[2] - prev[2]) || 1;
    let nx = -(next[2] - prev[2]) / len, nz = (next[0] - prev[0]) / len;
    const q = pos[centre];
    if ((q[0] - hit.o.x) * nx + (q[2] - hit.o.z) * nz < 0) { nx = -nx; nz = -nz; }
    const width = Math.max(90, end - hit.i + 90);
    const lo = Math.max(a, centre - width), hi = Math.min(b, centre + width);
    let best: V3[] | undefined, bestCount = coverHits(pos, lo, hi, 1).length;
    const options: [number, number, boolean][] = [
      [2, 0, false], [3, 0, false], [4, 0, false], [0, 4, false], [0, 5, false], [0, 6, false],
      [0, 6, true], [4, 6, true],
      // Small additional movement if only a narrow margin of the view remains covered.
      [0, 1, true], [1, 1, true], [0, 2, true], [1, 2, true], [2, 2, true],
    ];
    const awayLen = Math.hypot(q[0] - hit.o.x, q[2] - hit.o.z) || 1;
    for (const [up, side, plateau] of options) {
      const dx = plateau ? (q[0] - hit.o.x) / awayLen : nx;
      const dz = plateau ? (q[2] - hit.o.z) / awayLen : nz;
      const cand = pos.map((p, i) => {
        let w = broadWindow(i, centre, a, b, width);
        if (plateau && i > a && i < b) {
          const edge = Math.min(hit.i, centre), far = Math.max(end, centre);
          if (i >= edge && i <= far) w = 1;
          else if (i < edge) w = broadWindow(i, edge, a, b, 75);
          else w = broadWindow(i, far, a, b, 75);
        }
        return [p[0] + dx * side * w, p[1] + up * w, p[2] + dz * side * w] as V3;
      });
      const count = coverHits(cand, lo, hi, 1).length;
      if (count < bestCount && collisions(cand, lo, hi + 1) <= collisions(pos, lo, hi + 1)) {
        best = cand; bestCount = count;
        if (count === 0) break;
      }
    }
    if (!best) { searchFrom = end + 1; continue; }
    pos = best;
    changed = true;
  }

  // Clear a remaining narrow margin by moving 1–2 m sideways and/or up.
  // Score the excess coverage itself, since a small move can improve many frames at once.
  const excess = (arr: V3[], from: number, to: number): number => {
    let sum = 0;
    for (let i = from; i <= to; i++) {
      const q = arr[i], d = tr.dir[i], fov = tr.fov ? tr.fov[i] : start.fov;
      if (Math.hypot(q[0] - start.px, q[1] - start.py, q[2] - start.pz) < 12) continue;
      for (const o of plan.obstacles) {
        const dx = o.x - q[0], dz = o.z - q[2];
        if (dx * dx + dz * dz > 250 * 250) continue;
        if (i >= Math.round(plan.legS / H) && o.landmark) continue;
        sum += Math.max(0, viewCoverage(q, d, fov, o) - (o.landmark ? 0.38 : 0.32));
      }
    }
    return sum;
  };
  let residualFrom = 0;
  for (let pass = 0; pass < 3; pass++) {
    const hits = coverHits(pos, residualFrom, pos.length - 1, 1);
    if (!hits.length) break;
    const hit = hits[0];
    const [a, b] = phaseOf(plan, hit.i);
    let end = hit.i;
    for (const h of hits) { if (h.i - end > 12 || h.i > b) break; end = h.i; }
    const centre = Math.round((hit.i + end) / 2);
    const prev = pos[Math.max(a, centre - 5)], next = pos[Math.min(b, centre + 5)];
    const len = Math.hypot(next[0] - prev[0], next[2] - prev[2]) || 1;
    let nx = -(next[2] - prev[2]) / len, nz = (next[0] - prev[0]) / len;
    const q = pos[centre];
    if ((q[0] - hit.o.x) * nx + (q[2] - hit.o.z) * nz < 0) { nx = -nx; nz = -nz; }
    const lo = Math.max(a, hit.i - 40), hi = Math.min(b, end + 40);
    let best: V3[] | undefined, bestScore = excess(pos, lo, hi);
    const baseCollisions = collisions(pos, lo, hi + 1);
    const options: [number, number][] = [[0, 1], [1, 0], [0, 2], [1, 2], [2, 0], [2, 2]];
    for (const [up, side] of options) {
      const cand = pos.map((p, i) => {
        let w = 0;
        if (i > a && i < b) {
          if (i >= hit.i && i <= end) w = 1;
          else if (i < hit.i) w = broadWindow(i, hit.i, a, b, 40);
          else w = broadWindow(i, end, a, b, 40);
        }
        return [p[0] + nx * side * w, p[1] + up * w, p[2] + nz * side * w] as V3;
      });
      const score = excess(cand, lo, hi);
      if (score < bestScore - 1e-8 && collisions(cand, lo, hi + 1) <= baseCollisions) {
        best = cand; bestScore = score;
        if (score <= 1e-8) break;
      }
    }
    if (!best) { residualFrom = end + 1; continue; }
    pos = best;
    changed = true;
  }
  return changed ? { ...plan, track: { ...tr, pos } } : plan;
}

/** Check the return between baked frames as well; raise only flights that still violate the minimum. */
function clearReturnGaps(plan: FlyoverPlan): FlyoverPlan {
  const g = plan.ground, start = plan.start;
  const ret = Math.round(plan.returnAt / H), n = plan.track.pos.length;
  let pos = plan.track.pos;
  let changed = false;
  for (let pass = 0; pass < 3; pass++) {
    let worst = 0, at = -1;
    for (let i = ret; i < n - 1; i++) {
      for (let k = 0; k < 4; k++) {
        const u = k / 4;
        const x = lerp(pos[i][0], pos[i + 1][0], u);
        const y = lerp(pos[i][1], pos[i + 1][1], u);
        const z = lerp(pos[i][2], pos[i + 1][2], u);
        if (Math.hypot(x - start.px, z - start.pz) < FLY_TEE_RADIUS_M) continue;
        const deficit = flySurface(g, x, z) + FLY_CLEARANCE_M + 0.04 - y;
        if (deficit > 0.04 && deficit > worst) { worst = deficit; at = i; }
      }
    }
    if (at < 0) break;
    if (!changed) { pos = pos.map((q) => [...q] as V3); changed = true; }
    const centre = Math.min(n - 2, Math.max(ret + 1, at));
    const amount = worst + 0.06;
    const leg = Math.round(plan.legS / H);
    // Lift the whole green arc by the same amount so that it keeps descending.
    const from = Math.max(0, leg - 120);
    for (let i = Math.max(1, from); i < n - 1; i++) {
      const w = i < leg ? smoother((i - from) / Math.max(1, leg - from))
        : i <= centre ? 1 : 1 - smoother((i - centre) / 75);
      pos[i][1] += amount * w;
    }
  }
  return changed ? { ...plan, track: { ...plan.track, pos } } : plan;
}

/** Uniform samples every 0.5 m along a polyline. */
function resampleArc(pts: V3[], step: number): { pts: V3[]; ds: number } {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + vlen(vsub(pts[i], pts[i - 1])));
  const total = cum[cum.length - 1];
  const n = Math.max(2, Math.round(total / step));
  const ds = total / n;
  const out: V3[] = [];
  let j = 0;
  for (let i = 0; i <= n; i++) {
    const d = Math.min(total, i * ds);
    while (j < cum.length - 2 && cum[j + 1] < d) j++;
    const span = cum[j + 1] - cum[j];
    const u = span > 1e-9 ? (d - cum[j]) / span : 0;
    out.push([
      lerp(pts[j][0], pts[j + 1][0], u),
      lerp(pts[j][1], pts[j + 1][1], u),
      lerp(pts[j][2], pts[j + 1][2], u),
    ]);
  }
  out[0] = [...pts[0]];
  out[out.length - 1] = [...pts[pts.length - 1]];
  return { pts: out, ds };
}

function samplePolyline(pts: V3[], cum: number[], d: number): V3 {
  const total = cum[cum.length - 1];
  const s = Math.min(total, Math.max(0, d));
  let lo = 1, hi = cum.length - 1;
  while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < s) lo = m + 1; else hi = m; }
  const i = lo - 1;
  const span = cum[lo] - cum[i];
  const u = span > 1e-9 ? (s - cum[i]) / span : 0;
  // Catmull-Rom for a C1 sample; the spline fit already made the curve C2.
  const p1 = pts[i], p2 = pts[lo];
  const p0 = i > 0 ? pts[i - 1] : p1;
  const p3 = lo + 1 < pts.length ? pts[lo + 1] : p2;
  const u2 = u * u, u3 = u2 * u;
  const out: V3 = [0, 0, 0];
  for (let k = 0; k < 3; k++) {
    out[k] = 0.5 * ((2 * p1[k]) + (-p0[k] + p2[k]) * u + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * u2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * u3);
  }
  return out;
}

function gaussArc(values: number[], ds: number, sigmaM: number): number[] {
  const sigma = Math.max(0.5, sigmaM / ds);
  const rad = Math.ceil(sigma * 3);
  return values.map((_, i) => {
    let sum = 0, wsum = 0;
    for (let j = -rad; j <= rad; j++) {
      const k = Math.max(0, Math.min(values.length - 1, i + j));
      const w = Math.exp(-0.5 * (j / sigma) ** 2);
      sum += values[k] * w;
      wsum += w;
    }
    return sum / wsum;
  });
}

/** One C2 fit: cubic B-spline smoothing, about 6 m, endpoints pinned. */
function fitCurve(pts: V3[], ds: number): V3[] {
  const n = pts.length;
  const out = pts.map((q) => [...q] as V3);
  // Repeated cubic B-spline averaging approximates a Gaussian of sigma ~6 m.
  const passes = Math.max(1, Math.round((6 / ds) ** 2 / 2));
  for (let pass = 0; pass < passes; pass++) {
    const prev = out.map((q) => [...q] as V3);
    for (let i = 1; i < n - 1; i++) {
      const a = prev[Math.max(0, i - 2)], b = prev[i - 1], c = prev[i], d = prev[i + 1], e = prev[Math.min(n - 1, i + 2)];
      for (let k = 0; k < 3; k++) out[i][k] = (a[k] + 4 * b[k] + 6 * c[k] + 4 * d[k] + e[k]) / 16;
    }
  }
  // Pin the ends smoothly so the start pose stays exact.
  const pin = Math.max(2, Math.round(8 / ds));
  for (let i = 1; i < n - 1; i++) {
    const w = smoother(i / pin) * smoother((n - 1 - i) / pin);
    for (let k = 0; k < 3; k++) out[i][k] = lerp(pts[i][k], out[i][k], w);
  }
  out[0] = [...pts[0]];
  out[n - 1] = [...pts[n - 1]];
  return out;
}

function liftClearance(pts: V3[], ds: number, g: FlyGround, start: FlyPose): V3[] {
  let worst = 0;
  let cleared = false;
  for (let i = 1; i < pts.length; i++) {
    const q = pts[i];
    const surf = flySurface(g, q[0], q[2]);
    const clear = q[1] - surf;
    if (clear >= FLY_CLEARANCE_M) cleared = true;
    const home = Math.hypot(q[0] - start.px, q[2] - start.pz);
    if (!cleared || home < FLY_TEE_RADIUS_M) continue;
    worst = Math.max(worst, surf + FLY_CLEARANCE_M + 0.15 - q[1]);
  }
  if (worst <= 0) return pts;
  const pin = Math.max(2, Math.round(10 / ds));
  return pts.map((q, i) => {
    const w = smoother(i / pin) * smoother((pts.length - 1 - i) / Math.max(2, Math.round(4 / ds)));
    return [q[0], q[1] + worst * w, q[2]] as V3;
  });
}

function curvatureAt(pts: V3[], ds: number): { kappa: number[]; heading: number[]; y2: number[] } {
  const n = pts.length;
  const kappa = new Array<number>(n).fill(0);
  const heading = new Array<number>(n).fill(0);
  const y2 = new Array<number>(n).fill(0);
  for (let i = 1; i < n - 1; i++) {
    const a = pts[i - 1], b = pts[i], c = pts[i + 1];
    const d1: V3 = [(c[0] - a[0]) / (2 * ds), (c[1] - a[1]) / (2 * ds), (c[2] - a[2]) / (2 * ds)];
    const d2: V3 = [(c[0] - 2 * b[0] + a[0]) / (ds * ds), (c[1] - 2 * b[1] + a[1]) / (ds * ds), (c[2] - 2 * b[2] + a[2]) / (ds * ds)];
    const cr = vcross(d1, d2);
    const sp = vlen(d1);
    kappa[i] = sp > 1e-6 ? vlen(cr) / (sp * sp * sp) : 0;
    y2[i] = d2[1];
    heading[i] = Math.atan2(d1[2], d1[0]);
  }
  kappa[0] = kappa[1]; kappa[n - 1] = kappa[n - 2];
  y2[0] = y2[1]; y2[n - 1] = y2[n - 2];
  heading[0] = heading[1]; heading[n - 1] = heading[n - 2];
  const dpsi = new Array<number>(n).fill(0);
  for (let i = 1; i < n - 1; i++) {
    let d = heading[i + 1] - heading[i - 1];
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    dpsi[i] = Math.abs(d) / (2 * ds);
  }
  dpsi[0] = dpsi[1]; dpsi[n - 1] = dpsi[n - 2];
  return { kappa: gaussArc(kappa, ds, 2), heading: dpsi, y2: gaussArc(y2.map(Math.abs), ds, 2) };
}

const A_TAN = 9;
const A_LAT = 12;
const TURN_PATH = 30 * Math.PI / 180;
const A_VERT = 18;

function speedProfile(pts: V3[], ds: number, cruise: number, greenFrom = Infinity, greenCap = Infinity): number[] {
  const n = pts.length;
  const { kappa, heading, y2 } = curvatureAt(pts, ds);
  const vmax = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    let v = cruise;
    if (kappa[i] > 1e-5) v = Math.min(v, Math.sqrt(A_LAT / kappa[i]));
    if (heading[i] > 1e-5) v = Math.min(v, TURN_PATH / heading[i]);
    if (y2[i] > 1e-5) v = Math.min(v, Math.sqrt(A_VERT / y2[i]));
    if (i * ds >= greenFrom) v = Math.min(v, greenCap);
    vmax[i] = Math.max(0.4, v);
  }
  const v = vmax.slice();
  v[0] = 0;
  v[n - 1] = 2.4;
  for (let i = 0; i < n - 1; i++) {
    const reach = Math.sqrt(v[i] * v[i] + 2 * A_TAN * ds);
    v[i + 1] = Math.min(v[i + 1], reach);
  }
  for (let i = n - 2; i >= 0; i--) {
    const reach = Math.sqrt(v[i + 1] * v[i + 1] + 2 * A_TAN * ds);
    v[i] = Math.min(v[i], reach);
  }
  let sm = gaussArc(v, ds, 8);
  sm[0] = 0;
  sm[n - 1] = 2.4;
  // Keep the smoothed profile feasible.
  for (let i = 0; i < n; i++) sm[i] = Math.min(sm[i], vmax[i]);
  for (let i = 0; i < n - 1; i++) sm[i + 1] = Math.min(sm[i + 1], Math.sqrt(sm[i] * sm[i] + 2 * A_TAN * ds));
  for (let i = n - 2; i >= 0; i--) sm[i] = Math.min(sm[i], Math.sqrt(sm[i + 1] * sm[i + 1] + 2 * A_TAN * ds));
  // First metre: s = 1/2 a t^2, so the start is smooth and already moving.
  for (let i = 1; i < n; i++) {
    const s = i * ds;
    const cap = Math.sqrt(2 * A_TAN * s);
    if (cap >= sm[i] && s > 0.4) break;
    sm[i] = Math.min(sm[i], cap);
  }
  sm[0] = 0;
  return sm;
}

function integrateTime(v: number[], ds: number): number[] {
  const t = [0];
  for (let i = 1; i < v.length; i++) {
    let dt: number;
    if (v[i] < 0.15 && v[i - 1] < 1.2) {
      const vv = Math.max(v[i - 1], 0.2);
      dt = ds / vv;
    } else {
      const vv = Math.max(0.15, 0.5 * (v[i - 1] + v[i]));
      dt = ds / vv;
    }
    t.push(t[i - 1] + dt);
  }
  return t;
}

function arcAtTime(times: number[], ds: number, t: number, speeds?: number[]): number {
  const last = times.length - 1;
  if (t <= 0) return 0;
  if (t >= times[last]) return last * ds;
  let lo = 1, hi = last;
  while (lo < hi) { const m = (lo + hi) >> 1; if (times[m] < t) lo = m + 1; else hi = m; }
  const i = lo - 1;
  const dt = times[lo] - times[i];
  const u = dt > 1e-9 ? (t - times[i]) / dt : 0;
  if (speeds && dt > 1e-9) {
    // Constant acceleration inside the segment, so speed is continuous across samples.
    const v0 = speeds![i], v1 = speeds![lo];
    const tau = t - times[i];
    const acc = (v1 * v1 - v0 * v0) / (2 * ds);
    const travelled = Math.abs(acc) < 1e-6 ? v0 * tau : v0 * tau + 0.5 * acc * tau * tau;
    return Math.min((i + 1) * ds, Math.max(i * ds, i * ds + travelled));
  }
  return (i + u) * ds;
}

function dirAlong(dirs: V3[], cum: number[], d: number): V3 {
  const total = cum[cum.length - 1];
  const s = Math.min(total, Math.max(0, d));
  let lo = 1, hi = cum.length - 1;
  while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < s) lo = m + 1; else hi = m; }
  const span = cum[lo] - cum[lo - 1];
  const u = span > 1e-9 ? (s - cum[lo - 1]) / span : 0;
  return slerpDir(dirs[lo - 1], dirs[lo], u);
}

function scalarAlong(vals: number[], cum: number[], d: number): number {
  const total = cum[cum.length - 1];
  const s = Math.min(total, Math.max(0, d));
  let lo = 1, hi = cum.length - 1;
  while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < s) lo = m + 1; else hi = m; }
  const span = cum[lo] - cum[lo - 1];
  const u = span > 1e-9 ? (s - cum[lo - 1]) / span : 0;
  return lerp(vals[lo - 1], vals[lo], u);
}

/** Critically damped follow of the look direction, time constant 0.35 s. */
function dampLook(targets: V3[], dt: number, tau: number): V3[] {
  const omega = 1 / tau;
  let x: V3 = [...targets[0]];
  let vel: V3 = [0, 0, 0];
  const out: V3[] = [[...targets[0]]];
  for (let i = 1; i < targets.length; i++) {
    const target = targets[i];
    for (let k = 0; k < 3; k++) {
      const acc = omega * omega * (target[k] - x[k]) - 2 * omega * vel[k];
      vel[k] += acc * dt;
      x[k] += vel[k] * dt;
    }
    out.push(vnorm(x));
    x = [...out[out.length - 1]];
  }
  out[0] = [...targets[0]];
  return out;
}

function transferDistance(a: V3, b: V3): number {
  return vlen(vsub(a, b));
}

/**
 * Replace the timing of the forward flight and green arc with one arc-length
 * speed profile. The geometric path is kept, then fitted to a C2 curve.
 */
function retimeFlyover(plan: FlyoverPlan): FlyoverPlan {
  const tr = plan.track, start = plan.start;
  const ret = Math.min(tr.pos.length - 1, Math.round(plan.returnAt / H));
  const leg = Math.min(ret, Math.round(plan.legS / H));
  const arcEnd = Math.min(ret, Math.round((plan.legS + (plan.arcS ?? FLY_ARC_S)) / H));
  const raw = tr.pos.slice(0, ret + 1).map((q) => [...q] as V3);
  raw[0] = [start.px, start.py, start.pz];
  const rawDirs = tr.dir.slice(0, ret + 1).map((d) => [...d] as V3);
  const rawFov = (tr.fov ?? tr.pos.map(() => start.fov)).slice(0, ret + 1);

  const sampled = resampleArc(raw, 0.5);
  let curve = fitCurve(sampled.pts, sampled.ds);
  curve = liftClearance(curve, sampled.ds, plan.ground, start);
  curve[0] = [start.px, start.py, start.pz];
  const refit = resampleArc(curve, 0.5);
  curve = refit.pts;
  sampled.ds = refit.ds;

  const rawCum = [0];
  for (let i = 1; i < raw.length; i++) rawCum.push(rawCum[i - 1] + vlen(vsub(raw[i], raw[i - 1])));
  const curveCum = [0];
  for (let i = 1; i < curve.length; i++) curveCum.push(curveCum[i - 1] + vlen(vsub(curve[i], curve[i - 1])));
  const rawLen = rawCum[rawCum.length - 1] || 1;
  const curveLen = curveCum[curveCum.length - 1] || 1;
  // Keep the arrival and the end of the green arc on the original geometry.
  const pinAt = (index: number) => {
    const target = raw[Math.min(raw.length - 1, index)];
    const frac = rawCum[Math.min(rawCum.length - 1, index)] / (rawCum[rawCum.length - 1] || 1);
    const at = Math.round(frac * (curve.length - 1));
    const delta: V3 = [target[0] - curve[at][0], target[1] - curve[at][1], target[2] - curve[at][2]];
    const width = Math.max(2, Math.round(12 / sampled.ds));
    for (let i = 1; i < curve.length - 1; i++) {
      const w = Math.max(0, 1 - Math.abs(i - at) / width);
      const ww = w * w * (3 - 2 * w);
      curve[i] = [curve[i][0] + delta[0] * ww, curve[i][1] + delta[1] * ww, curve[i][2] + delta[2] * ww];
    }
  };
  pinAt(leg);
  pinAt(ret);
  const mapS = (index: number) => curveLen * (rawCum[Math.min(rawCum.length - 1, index)] / rawLen);

  const desiredHi = 14;
  const allow = plan.short ? 1.40 : 1.25;
  const originalBudget = flyoverDuration(plan);
  let cruise = Math.min(58, Math.max(18, curveLen / 11));
  let best: { v: number[]; times: number[]; cruise: number } | null = null;
  for (let attempt = 0; attempt < 8; attempt++) {
    const greenLen = Math.max(1, curveLen - mapS(leg));
    const greenCap = plan.short ? Infinity : Math.max(2.6, greenLen / 3.55);
    const v = speedProfile(curve, sampled.ds, cruise, plan.short ? Infinity : mapS(leg), greenCap);
    const times = integrateTime(v, sampled.ds);
    const total = times[times.length - 1];
    best = { v, times, cruise };
    const budget = originalBudget * (plan.short ? 1.40 : 1.25);
    if ((total > desiredHi * allow || total + 3 > budget) && cruise < 57.5) {
      cruise = Math.min(58, cruise * Math.min(1.35, total / (desiredHi * 1.05)));
      continue;
    }
    if (total < 8 && cruise > 8) {
      cruise = Math.max(8, cruise * Math.max(0.7, total / 9));
      continue;
    }
    break;
  }
  const chosen = best!;
  const forwardS = chosen.times[chosen.times.length - 1];

  const legS0 = mapS(leg);
  const arcS0 = mapS(arcEnd);
  const timeAtS = (s: number) => {
    const times = chosen.times;
    const f = Math.min(curve.length - 1, Math.max(0, s / sampled.ds));
    const i = Math.min(times.length - 2, Math.floor(f));
    return lerp(times[i], times[i + 1], f - i);
  };
  let legS = timeAtS(legS0);
  let arcEndT = timeAtS(arcS0);
  let returnAt = forwardS;

  // Return: fade when the transfer is longer than 60 m, otherwise a smooth blend.
  const endP = curve[curve.length - 1];
  const back = transferDistance(endP, [start.px, start.py, start.pz]);
  const fadeReturn = back > 60;
  const outroS = 3;
  const framesF = Math.max(2, Math.round(returnAt / H));
  const framesR = fadeReturn ? 1 : Math.round(outroS / H);
  const pos: V3[] = [];
  const targets: V3[] = [];
  const fovs: number[] = [];
  for (let i = 0; i <= framesF; i++) {
    const t = Math.min(returnAt, i * H);
    const s = arcAtTime(chosen.times, sampled.ds, t, chosen.v);
    const sampledP = samplePolyline(curve, curveCum, s);
    pos.push([sampledP[0], sampledP[1], sampledP[2]]);
    const src = rawLen * (s / curveLen);
    targets.push(dirAlong(rawDirs, rawCum, src));
    fovs.push(scalarAlong(rawFov, rawCum, src));
  }
  pos[0] = [start.px, start.py, start.pz];
  targets[0] = dirOf(start);
  fovs[0] = start.fov;
  const greenDir: V3 = [...targets[targets.length - 1]] as V3;
  const greenFov = fovs[fovs.length - 1];
  if (fadeReturn) {
    // Keep samples past returnAt so the last index is not read as the tee pose.
    for (let k = 0; k < 3; k++) {
      pos.push([...pos[pos.length - 1]] as V3);
      targets.push([...targets[targets.length - 1]] as V3);
      fovs.push(fovs[fovs.length - 1]);
    }
  } else {
    const from = pos[pos.length - 1];
    for (let i = 1; i <= framesR; i++) {
      const u = smoother(i / framesR);
      pos.push([
        lerp(from[0], start.px, u),
        lerp(from[1], start.py, u),
        lerp(from[2], start.pz, u),
      ] as V3);
      targets.push(slerpDir(greenDir, dirOf(start), u));
      fovs.push(lerp(greenFov, start.fov, u));
    }
    pos[pos.length - 1] = [start.px, start.py, start.pz];
    targets[targets.length - 1] = dirOf(start);
    fovs[fovs.length - 1] = start.fov;
  }
  const dirs = dampLook(targets, H, 0.35);
  dirs[0] = dirOf(start);
  if (!fadeReturn) dirs[dirs.length - 1] = dirOf(start);

  legS = Math.round(legS / H) * H;
  const arcS = Math.max(H, Math.round((arcEndT - legS) / H) * H);
  returnAt = framesF * H;
  const holdS = Math.max(H, returnAt - legS);
  const actualOutro = 3;
  const duration = returnAt + actualOutro;
  const original = flyoverDuration(plan);
  return {
    ...plan,
    introS: legS,
    cruiseS: 0,
    legS,
    arcS,
    holdS,
    returnAt,
    outroS: actualOutro,
    returnFade: fadeReturn,
    fadeEnd: false,
    stretch: Math.max(1, duration / Math.max(original, 1e-6)),
    track: {
      ...tr,
      pos, dir: dirs, fov: fovs, h: H,
      begin: { ...start },
      end: { ...start },
      legS,
    },
  };
}

export function buildFlyover(start: FlyPose, g: FlyGround, ball: { x: number; z: number }, holeLengthM: number, aspect = 16 / 9): FlyoverPlan {
  let plan = buildFlyoverBase(start, g, ball, holeLengthM, aspect);
  if (Math.hypot(ball.x - g.pinPos[0], ball.z - g.pinPos[1]) < 110) plan = shortFlyover(plan);
  plan = elevatedFlyover(plan);
  plan = clearViewObstacles(plan);
  plan = clearReturnGaps(plan);
  return retimeFlyover(plan);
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

const SKIP_FADE_HALF = 0.125;

function skipHump(u: number, shape: number): number {
  const e = smoother(u);
  if (shape === 0) return Math.sin(Math.PI * e) ** 2;
  if (shape === 1) return smoother(u / 0.3) * (1 - smoother((u - 0.7) / 0.3));
  if (shape === 2) return smoother(u / 0.25) * (1 - smoother((e - 0.55) / 0.45));
  return smoother(u / 0.2) * (1 - smoother((e - 0.85) / 0.15));
}

function skipBlend(st: FlyoverState, from: FlyPose, u: number, hump: number, shape: number): FlyPose {
  const to = st.plan.start;
  if (u <= 0) return { ...from };
  if (u >= 1) return { ...to };
  const e = smoother(u);
  const px = lerp(from.px, to.px, e), pz = lerp(from.pz, to.pz, e);
  const py = lerp(from.py, to.py, e) + hump * skipHump(u, shape);
  const d = slerpDir(dirOf(from), dirOf(to), e);
  return { px, py, pz, lx: px + d[0] * 60, ly: py + d[1] * 60, lz: pz + d[2] * 60, fov: lerp(from.fov, to.fov, e) };
}

/** Skip directly from the current pose. Use a short fade if neither a direct blend nor a modest hump is safe. */
export function skipFlyover(st: FlyoverState): void {
  if (st.done || st.ret || st.fadeAt !== null) return;
  const here = { ...flyoverPose(st) };
  const to = st.plan.start;
  const g = st.plan.ground;
  const distance = Math.hypot(to.px - here.px, to.pz - here.pz);
  const dur = lerp(0.6, 0.8, clamp01(distance / 400));
  const minX = Math.min(here.px, to.px), maxX = Math.max(here.px, to.px);
  const minZ = Math.min(here.pz, to.pz), maxZ = Math.max(here.pz, to.pz);
  const obs = st.plan.obstacles.filter((o) =>
    o.x + o.r + 240 >= minX && o.x - o.r - 240 <= maxX &&
    o.z + o.r + 240 >= minZ && o.z - o.r - 240 <= maxZ);

  const frames = Math.ceil(dur / H);
  // Sample along the spatial line and at the rendered frame times.
  const times = new Set<number>();
  for (let k = 0; k <= frames; k++) times.add(k / frames);
  const steps = Math.max(40, Math.ceil(distance / 2));
  for (let k = 1; k < steps; k++) {
    // Invert smootherstep approximately by bisection so the spatial samples stay evenly spaced.
    const target = k / steps;
    let lo = 0, hi = 1;
    for (let j = 0; j < 24; j++) { const m = (lo + hi) / 2; if (smoother(m) < target) lo = m; else hi = m; }
    times.add((lo + hi) / 2);
  }
  const samples = [...times].sort((a, b) => a - b).map((u) => {
    const e = smoother(u);
    const x = lerp(here.px, to.px, e), z = lerp(here.pz, to.pz, e);
    return { u, e, x, z, y: lerp(here.py, to.py, e), surface: flySurface(g, x, z) };
  });
  // The corridor of each obstacle, cached for the different hump shapes.
  const corridors = samples.map((q) => obs.filter((o) => Math.hypot(o.x - q.x, o.z - q.z) < o.r + 2.2));

  const safe = (hump: number, shape: number): boolean => {
    let rising = here.py < flySurface(g, here.px, here.pz) + FLY_CLEARANCE_M;
    for (let k = 1; k < samples.length; k++) {
      const q = samples[k];
      const y = q.y + hump * skipHump(q.u, shape);
      const clear = y - q.surface;
      if (clear >= FLY_CLEARANCE_M) rising = false;
      const home = Math.hypot(q.x - to.px, q.z - to.pz);
      if (clear < (rising || home < FLY_TEE_RADIUS_M - 0.5 ? 1.0 : FLY_CLEARANCE_M)) return false;
      const dHere = Math.hypot(q.x - here.px, y - here.py, q.z - here.pz);
      const dTo = Math.hypot(q.x - to.px, y - to.py, q.z - to.pz);
      if (Math.min(dHere, dTo) < 12) continue;
      for (const o of corridors[k]) {
        if (y < o.top + 3.05) {
          // Keep the endpoint exception identical for rendered endpoints.
          return false;
        }
      }
    }
    // Check the view for objects covering a large part of the picture.
    for (let k = 1; k < frames * 3; k++) {
      const p = skipBlend(st, here, k / (frames * 3), hump, shape);
      if (Math.hypot(p.px - to.px, p.py - to.py, p.pz - to.pz) < 12) continue;
      const d = dirOf(p);
      const right = vnorm(vcross(d, [0, 1, 0]));
      const up = vcross(right, d);
      const tv = Math.tan(p.fov * Math.PI / 360), th = tv * (st.plan.aspect ?? 16 / 9);
      for (const o of obs) {
        const v: V3 = [o.x - p.px, o.base + (o.top - o.base) * 0.55 - p.py, o.z - p.pz];
        const z = vdot(v, d);
        if (z <= 1) continue;
        const hw = o.r / (z * th), hh = (o.top - o.base) * 0.5 / (z * tv);
        const cx = vdot(v, right) / (z * th), cy = vdot(v, up) / (z * tv);
        const w = Math.min(1, cx + hw) - Math.max(-1, cx - hw);
        const h = Math.min(1, cy + hh) - Math.max(-1, cy - hh);
        if (w > 0 && h > 0 && w * h / 4 > (o.landmark ? 0.38 : 0.32)) return false;
      }
    }
    return true;
  };

  if (safe(0, 0)) {
    st.ret = { from: here, at: st.t, dur, arc: 0, shape: 0 };
    return;
  }

  const options: { hump: number; shape: number }[] = [];
  for (let shape = 0; shape < 4; shape++) {
    let hump = 0, rising = here.py < flySurface(g, here.px, here.pz) + FLY_CLEARANCE_M;
    for (let k = 1; k < samples.length - 1; k++) {
      const q = samples[k];
      const home = Math.hypot(q.x - to.px, q.z - to.pz);
      let required = q.surface + FLY_CLEARANCE_M + 0.3;
      const dHere = Math.hypot(q.x - here.px, q.y - here.py, q.z - here.pz);
      if (Math.hypot(q.x - to.px, q.z - to.pz) >= 12 || Math.abs(q.y - to.py) >= 12) {
        for (const o of corridors[k]) required = Math.max(required, o.top + 3.2);
      } else if (dHere >= 12) {
        for (const o of corridors[k]) required = Math.max(required, o.top + 3.2);
      }
      if (home < FLY_TEE_RADIUS_M - 0.5) continue;
      if (rising) {
        if (q.y - q.surface >= FLY_CLEARANCE_M) rising = false;
        else required = q.surface + 1;
      }
      if (required > q.y) {
        const w = skipHump(q.u, shape);
        hump = Math.max(hump, w > 0.02 ? (required - q.y) / w : Infinity);
      }
    }
    if (hump <= 12) {
      // Try the calculated height and a few higher ones for visibility.
      for (const extra of [0, 2, 4, 6, 9, 12]) {
        const h = Math.min(12, Math.max(hump, extra));
        if (h > 0 && !options.some((o) => o.shape === shape && Math.abs(o.hump - h) < 0.01)) options.push({ hump: h, shape });
      }
    }
  }
  options.sort((a, b) => a.hump - b.hump);

  const motionOk = (hump: number, shape: number): boolean => {
    const ps: FlyPose[] = [];
    for (let k = 0; k <= frames; k++) ps.push(skipBlend(st, here, k / frames, hump, shape));
    const dt = dur / frames;
    for (let k = 1; k < ps.length; k++) {
      const turn = Math.acos(Math.max(-1, Math.min(1, vdot(dirOf(ps[k - 1]), dirOf(ps[k]))))) * 180 / Math.PI / dt;
      if (turn > 720) return false;
      if (k + 1 < ps.length) {
        const a = ps[k - 1], b = ps[k], c = ps[k + 1];
        // Compare the vertical acceleration introduced by the hump with the return limit.
        const baseA = (c.py - 2 * b.py + a.py) / (dt * dt);
        const humpA = hump * (skipHump((k + 1) / frames, shape) - 2 * skipHump(k / frames, shape) + skipHump((k - 1) / frames, shape)) / (dt * dt);
        if (Math.abs(humpA) > 1200 || Math.abs(baseA) > 1200) return false;
      }
    }
    return true;
  };
  for (const o of options) {
    if (motionOk(o.hump, o.shape) && safe(o.hump, o.shape)) {
      st.ret = { from: here, at: st.t, dur, arc: o.hump, shape: o.shape };
      return;
    }
  }
  st.fadeAt = st.t;
  st.fadeCut = false;
  st.fadeFrom = here;
  st.skipFade = true;
  st.fadeHeld = false;
}

export function advanceFlyover(st: FlyoverState, dt: number): void {
  st.t += dt;
  if (st.ret) {
    if (st.t - st.ret.at >= st.ret.dur - 1e-9) st.done = true;
    return;
  }
  if (st.fadeAt !== null) {
    const half = st.skipFade ? SKIP_FADE_HALF : FADE_HALF;
    if (st.skipFade && !st.fadeCut && st.t - st.fadeAt >= half - 1e-9) {
      // Guarantee a fully covered frame for the cut, even when frames straddle the midpoint.
      if (!st.fadeHeld) {
        st.fadeHeld = true;
      } else {
        st.fadeCut = true;
      }
      st.t = st.fadeAt + half;
      return;
    }
    if (st.t - st.fadeAt >= half - 1e-9) st.fadeCut = true;
    if (st.t - st.fadeAt >= 2 * half - 1e-9) st.done = true;
    return;
  }
  const dur = flyoverDuration(st.plan);
  if (st.plan.returnFade && st.t >= st.plan.returnAt - 1e-9) {
    st.fadeAt = st.plan.returnAt;
    st.t = st.plan.returnAt;
    st.fadeCut = false;
    st.fadeHeld = false;
    st.skipFade = true; // same guaranteed fully covered cut, lasting 0.25 s
    st.returnFadeActive = true;
    st.fadeFrom = plannedPose(st.plan, st.plan.returnAt);
    return;
  }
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
    const u = clamp01((st.t - st.ret.at) / st.ret.dur);
    if (u <= 0) return { ...st.ret.from };
    if (st.done || u >= 1) return { ...st.plan.start };
    return skipBlend(st, st.ret.from, u, st.ret.arc, st.ret.shape);
  }
  if (st.fadeAt !== null) {
    if (st.fadeCut || st.t - st.fadeAt >= FADE_HALF - 1e-9) return { ...st.plan.start };
    const from = { ...(st.fadeFrom ?? st.plan.start) };
    if (st.returnFadeActive) {
      const tau = Math.max(0, st.t - st.fadeAt);
      const i = Math.round(st.plan.returnAt / H), pos = st.plan.track.pos;
      const v = vsub(pos[i], pos[Math.max(0, i - 1)]);
      from.px += v[0] / H * tau; from.py += v[1] / H * tau; from.pz += v[2] / H * tau;
      from.lx += v[0] / H * tau; from.ly += v[1] / H * tau; from.lz += v[2] / H * tau;
    }
    return from;
  }
  return plannedPose(st.plan, st.t);
}

/** Full-screen fade 0..1 for this frame (0 = no fade). */
export function flyoverFade(st: FlyoverState | null): number {
  if (!st || st.fadeAt === null) return 0;
  const tau = st.t - st.fadeAt;
  const half = st.skipFade ? SKIP_FADE_HALF : FADE_HALF;
  if (tau <= 0) return 0;
  if (st.skipFade && Math.abs(tau - half) < 1e-9) return 1;
  if (tau < half) return smoother(tau / half);
  if (tau < 2 * half) return 1 - smoother((tau - half) / half);
  return 0;
}
