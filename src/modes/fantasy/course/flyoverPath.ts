// Hole flyover camera path (key O).
//
// The flyover starts exactly at the view the player is looking at (position, look point and lens),
// eases up and along the played hole from the ball towards the green, holds over the green with
// the flag in view, and eases back to exactly the starting view. Skipping mid-flight turns back
// from wherever the camera is, with no jump in position, speed or direction.
//
// Everything here is a pure function of time, so the path can be sampled per frame in a test.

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

export type FlyoverPlan = {
  start: FlyPose;
  /** cruise poses from above the ball to above the green approach */
  cruise: FlyPose[];
  /** cumulative arc length of cruise positions, normalised */
  cum: number[];
  introS: number;
  cruiseS: number;
  holdS: number;
  outroS: number;
  ground: FlyGround;
};

export type FlyoverState = {
  plan: FlyoverPlan;
  t: number;
  /** when set, the camera is returning from this pose and time */
  ret: { from: FlyPose; at: number; dur: number; vel: FlyPose } | null;
  done: boolean;
};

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
  return { x: lerp(S[i].x, S[i + 1].x, t(k)), z: S[i].z + (S[i + 1].z - S[i].z) * k, tx, tz };
}
function t(k: number) { return k; }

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
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    h = Math.max(h, g.sampleHeight(x + Math.cos(a) * r, z + Math.sin(a) * r));
  }
  return h;
}

/** Clearance above the highest nearby ground while cruising: over trees and course furniture. */
export const CRUISE_CLEARANCE_M = 34;

export function buildFlyover(start: FlyPose, g: FlyGround, ball: { x: number; z: number }, holeLengthM: number): FlyoverPlan {
  const sBall = alongOf(g, ball.x, ball.z);
  const [pinX, pinZ] = g.pinPos;
  const sPin = alongOf(g, pinX, pinZ);
  // stop short of the pin so the green and the flag stay in front of the camera
  const sEnd = Math.max(sBall + 0.02, sPin - 0.11);
  const N = 48;
  const cruise: FlyPose[] = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const s = lerp(sBall, sEnd, u);
    const p = centreAt(g, s);
    // first cruise pose sits a little behind the ball, on the centre line, so the lift is gentle
    const back = 10 * (1 - smoother(u / 0.25));
    const cx = p.x - p.tx * back;
    const cz = p.z - p.tz * back;
    const ground = highGround(g, cx, cz, 14);
    // rise from a modest height to full clearance over the first part, ease down a little near the green
    const lift = 16 + (CRUISE_CLEARANCE_M - 16) * smoother(u / 0.35) - 6 * smoother((u - 0.8) / 0.2);
    // look ahead along the hole, then onto the pin
    const ahead = centreAt(g, Math.min(1, s + 0.22));
    const toPin = smoother((u - 0.55) / 0.4);
    const lx = lerp(ahead.x, pinX, toPin);
    const lz = lerp(ahead.z, pinZ, toPin);
    cruise.push({ px: cx, py: ground + lift, pz: cz, lx, ly: g.sampleHeight(lx, lz) + 1.5, lz, fov: start.fov });
  }
  const cum = [0];
  for (let i = 1; i < cruise.length; i++) {
    const a = cruise[i - 1], b = cruise[i];
    cum.push(cum[i - 1] + Math.hypot(b.px - a.px, b.py - a.py, b.pz - a.pz));
  }
  const total = cum[cum.length - 1] || 1;
  for (let i = 0; i < cum.length; i++) cum[i] /= total;
  const remaining = Math.max(40, (sEnd - sBall) * holeLengthM);
  return {
    start: { ...start },
    cruise,
    cum,
    introS: 2.4,
    cruiseS: Math.min(11, Math.max(5.5, remaining / 38)),
    holdS: 1.4,
    outroS: 3.0,
    ground: g,
  };
}

function cruiseAt(plan: FlyoverPlan, u: number): FlyPose {
  const e = smoother(u);
  const C = plan.cruise;
  let i = 1;
  while (i < plan.cum.length - 1 && plan.cum[i] < e) i++;
  const a = plan.cum[i - 1], b = plan.cum[i];
  const k = b > a ? clamp01((e - a) / (b - a)) : 0;
  // Catmull-Rom on positions and look points for a smooth curve through the samples
  const p0 = C[Math.max(0, i - 2)], p1 = C[i - 1], p2 = C[i], p3 = C[Math.min(C.length - 1, i + 1)];
  const cr = (a0: number, a1: number, a2: number, a3: number) =>
    0.5 * (2 * a1 + (-a0 + a2) * k + (2 * a0 - 5 * a1 + 4 * a2 - a3) * k * k + (-a0 + 3 * a1 - 3 * a2 + a3) * k * k * k);
  return {
    px: cr(p0.px, p1.px, p2.px, p3.px), py: cr(p0.py, p1.py, p2.py, p3.py), pz: cr(p0.pz, p1.pz, p2.pz, p3.pz),
    lx: cr(p0.lx, p1.lx, p2.lx, p3.lx), ly: cr(p0.ly, p1.ly, p2.ly, p3.ly), lz: cr(p0.lz, p1.lz, p2.lz, p3.lz),
    fov: plan.start.fov,
  };
}

/** The planned pose at time t (seconds since the flyover began), before any skip. */
export function plannedPose(plan: FlyoverPlan, t: number): FlyPose {
  const { introS, cruiseS, holdS, outroS } = plan;
  if (t <= 0) return { ...plan.start };
  if (t < introS) {
    const a = smoother(t / introS);
    const pose = lerpPose(plan.start, cruiseAt(plan, 0), a);
    // lift over the ground between the start view and the first cruise pose
    pose.py += Math.sin(Math.PI * a) * 4;
    return clearOfGround(plan, pose, Math.sin(Math.PI * a));
  }
  if (t < introS + cruiseS) return cruiseAt(plan, (t - introS) / cruiseS);
  const tOut = introS + cruiseS + holdS;
  if (t < tOut) return cruiseAt(plan, 1);
  if (t < tOut + outroS) return returnPose(plan, cruiseAt(plan, 1), (t - tOut) / outroS);
  return { ...plan.start };
}

function smoothMax(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.max(a, b) + h * h * k * 0.25;
}

function clearOfGround(plan: FlyoverPlan, pose: FlyPose, env: number): FlyPose {
  // never lifts the end poses themselves (env = 0 there)
  if (env <= 1e-4) return pose;
  const floor = highGround(plan.ground, pose.px, pose.pz, 10) + 1.2 + env * (CRUISE_CLEARANCE_M - 4);
  pose.py = smoothMax(pose.py, floor, 3);
  return pose;
}

/**
 * From `from` back to the starting view, u in 0..1. Smootherstep in time keeps speed zero at both
 * ends; the route is lifted over the ground in between and comes down exactly onto the start.
 */
function returnPose(plan: FlyoverPlan, from: FlyPose, u: number, v0?: FlyPose, dur = 1): FlyPose {
  const e = clamp01(u);
  let pose: FlyPose;
  let env: number;
  if (v0) {
    // cubic Hermite: leaves `from` with the velocity the camera already had, arrives at rest
    const u2 = e * e, u3 = u2 * e;
    const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + e, h01 = -2 * u3 + 3 * u2;
    const S = plan.start;
    const h = (f: keyof FlyPose) => h00 * from[f] + h10 * dur * v0[f] + h01 * S[f];
    pose = { px: h("px"), py: h("py"), pz: h("pz"), lx: h("lx"), ly: h("ly"), lz: h("lz"), fov: plan.start.fov };
    env = Math.sin(Math.PI * smoother(e));
  } else {
    const a = smoother(e);
    pose = lerpPose(from, plan.start, a);
    env = Math.sin(Math.PI * a);
  }
  // swing up a little on the way back so the return clears trees between green and ball
  pose.py += env * 10;
  pose.fov = plan.start.fov;
  return clearOfGround(plan, pose, env);
}

export function flyoverDuration(plan: FlyoverPlan): number {
  return plan.introS + plan.cruiseS + plan.holdS + plan.outroS;
}

export function startFlyoverState(plan: FlyoverPlan): FlyoverState {
  return { plan, t: 0, ret: null, done: false };
}

/** Skip: turn back smoothly from the current pose. */
export function skipFlyover(st: FlyoverState): void {
  if (st.ret || st.done) return;
  const from = flyoverPose(st);
  const eps = 1 / 240;
  const prev = flyoverPose({ ...st, t: Math.max(0, st.t - eps) });
  const span = st.t - Math.max(0, st.t - eps) || eps;
  const vel = { px: 0, py: 0, pz: 0, lx: 0, ly: 0, lz: 0, fov: 0 } as FlyPose;
  for (const f of ["px", "py", "pz", "lx", "ly", "lz"] as const) vel[f] = (from[f] - prev[f]) / span;
  const d = Math.hypot(from.px - st.plan.start.px, from.py - st.plan.start.py, from.pz - st.plan.start.pz);
  st.ret = { from, at: st.t, dur: Math.min(3.2, Math.max(1.6, 1.4 + d / 120)), vel };
}

export function advanceFlyover(st: FlyoverState, dt: number): void {
  st.t += dt;
  if (st.ret) {
    if (st.t - st.ret.at >= st.ret.dur) st.done = true;
  } else if (st.t >= flyoverDuration(st.plan)) {
    st.done = true;
  }
}

export function flyoverPose(st: FlyoverState): FlyPose {
  if (st.ret) {
    const u = (st.t - st.ret.at) / st.ret.dur;
    if (u >= 1) return { ...st.plan.start };
    return returnPose(st.plan, st.ret.from, u, st.ret.vel, st.ret.dur);
  }
  return plannedPose(st.plan, st.t);
}
