// Reading a green: the putting surface measured once on a lattice, and what a putt does on it.
//
// The course's own height function is exact but slow (a few microseconds a call, and a rolling ball
// asks six times a step). A green is small, so it is surveyed once per hole on a quarter-metre lattice;
// the grid drawn on the green, the beads that run downhill on it and the read of a putt all work
// from that survey. No drawing here: this file runs as it is under node (server/puttingTest.mjs).
import { TURF } from "../../../physics/flight";

/** What the survey needs of a hole (CourseField has all of it). */
export type GreenSource = {
  hole: { greenPos: [number, number]; greenRadius: number };
  pinPos: [number, number];
  samples: { tx: number; tz: number }[];
  sampleHeight(x: number, z: number): number;
  greenNormDist(x: number, z: number): number;
};

/**
 * A green on a lattice. Its own frame has the cup at the origin, `v` along the way the hole is
 * played in and `u` to the right of that, so one line of the grid runs through the cup towards the
 * player coming up the fairway. Node (i, j) stands at u = u0 + i·cell, v = v0 + j·cell.
 */
export type GreenSurvey = {
  pinX: number;
  pinZ: number;
  /** Unit vector of the u axis (right of the line of play) and of the v axis (the line of play), in world x/z. */
  rx: number;
  rz: number;
  fx: number;
  fz: number;
  cell: number;
  n: number;
  u0: number;
  v0: number;
  /** Height of the ground (m). */
  height: Float32Array;
  /** Slope of the ground along u and along v (rise per metre). */
  gu: Float32Array;
  gv: Float32Array;
  /** How far outside the putting surface a node is (m; negative on the green). */
  edge: Float32Array;
  /** Width of the collar round the green that still counts as fringe (m). */
  fringeM: number;
};

/** Width of the fringe (courseTerrain.ts: sampleSurface). */
const FRINGE_M = 2.3;

/** Measure a hole's green: every node of a lattice of `cell` metres over the green and its fringe. */
export function surveyGreen(field: GreenSource, cell = 0.25): GreenSurvey {
  const [pinX, pinZ] = field.pinPos;
  const last = field.samples[field.samples.length - 1];
  const len = Math.hypot(last?.tx ?? 0, last?.tz ?? -1) || 1;
  const fx = (last?.tx ?? 0) / len;
  const fz = (last?.tz ?? -1) / len;
  const rx = -fz;
  const rz = fx;
  const r = field.hole.greenRadius;
  // (the green's outline wobbles out to 1.2 radii; the fringe and a little more lie beyond that)
  const half = r * 1.2 + FRINGE_M + 1.2;
  const cx = field.hole.greenPos[0] - pinX;
  const cz = field.hole.greenPos[1] - pinZ;
  const cu = cx * rx + cz * rz;
  const cv = cx * fx + cz * fz;
  const u0 = Math.floor((cu - half) / cell) * cell;
  const v0 = Math.floor((cv - half) / cell) * cell;
  const n = Math.ceil((2 * half) / cell) + 2;
  const height = new Float32Array(n * n);
  const edge = new Float32Array(n * n);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const u = u0 + i * cell;
      const v = v0 + j * cell;
      const x = pinX + u * rx + v * fx;
      const z = pinZ + u * rz + v * fz;
      height[j * n + i] = field.sampleHeight(x, z);
      edge[j * n + i] = (field.greenNormDist(x, z) - 1) * r;
    }
  }
  const gu = new Float32Array(n * n);
  const gv = new Float32Array(n * n);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const il = Math.max(0, i - 1);
      const ir = Math.min(n - 1, i + 1);
      const jl = Math.max(0, j - 1);
      const jr = Math.min(n - 1, j + 1);
      gu[j * n + i] = (height[j * n + ir] - height[j * n + il]) / ((ir - il) * cell);
      gv[j * n + i] = (height[jr * n + i] - height[jl * n + i]) / ((jr - jl) * cell);
    }
  }
  return { pinX, pinZ, rx, rz, fx, fz, cell, n, u0, v0, height, gu, gv, edge, fringeM: FRINGE_M };
}

export type GreenPoint = { h: number; gu: number; gv: number; edge: number; inside: boolean };

/** The ground at (u, v) of a survey, between its nodes. `inside` is false beyond the lattice. */
export function surveyAt(s: GreenSurvey, u: number, v: number, out: GreenPoint): GreenPoint {
  const fi = (u - s.u0) / s.cell;
  const fj = (v - s.v0) / s.cell;
  const n = s.n;
  out.inside = fi >= 0 && fj >= 0 && fi <= n - 1 && fj <= n - 1;
  const i = Math.max(0, Math.min(n - 2, Math.floor(fi)));
  const j = Math.max(0, Math.min(n - 2, Math.floor(fj)));
  const a = Math.max(0, Math.min(1, fi - i));
  const b = Math.max(0, Math.min(1, fj - j));
  const k = j * n + i;
  const w00 = (1 - a) * (1 - b);
  const w10 = a * (1 - b);
  const w01 = (1 - a) * b;
  const w11 = a * b;
  out.h = s.height[k] * w00 + s.height[k + 1] * w10 + s.height[k + n] * w01 + s.height[k + n + 1] * w11;
  out.gu = s.gu[k] * w00 + s.gu[k + 1] * w10 + s.gu[k + n] * w01 + s.gu[k + n + 1] * w11;
  out.gv = s.gv[k] * w00 + s.gv[k + 1] * w10 + s.gv[k + n] * w01 + s.gv[k + n + 1] * w11;
  out.edge = s.edge[k] * w00 + s.edge[k + 1] * w10 + s.edge[k + n] * w01 + s.edge[k + n + 1] * w11;
  return out;
}

/** World x/z of a point of the survey's frame. */
export function surveyToWorld(s: GreenSurvey, u: number, v: number): [number, number] {
  return [s.pinX + u * s.rx + v * s.fx, s.pinZ + u * s.rz + v * s.fz];
}

/** A world point in the survey's frame. */
export function worldToSurvey(s: GreenSurvey, x: number, z: number): [number, number] {
  const dx = x - s.pinX;
  const dz = z - s.pinZ;
  return [dx * s.rx + dz * s.rz, dx * s.fx + dz * s.fz];
}

/**
 * How long a putt plays: the length on level ground that takes the same pace. A rolling ball is
 * pulled by 5/7 of gravity along the slope and slowed by the green's rolling resistance, so a
 * metre of climb costs as much pace as (5/7)/resistance metres of level green (12.8 m at stimp 10).
 */
export function puttPlaysLikeM(distM: number, elevM: number): number {
  return Math.max(distM * 0.25, distM + ((5 / 7) / TURF.green.roll) * elevM);
}

/** The pace off the putter (m/s) that rolls a length of level green. */
export function puttPaceMs(lengthM: number, gravity = 9.81): number {
  return Math.sqrt(2 * TURF.green.roll * gravity * Math.max(0, lengthM));
}

const STEP = 1 / 120;
/** A read must still bring the ball this near the cup (m) when the putt is struck 3 % firmer or softer. */
const READ_HOLDS_M = 0.4;
/** The course engine ends a shot once the ball has been slower than this (m/s) for this long (s), after its first moments. */
const SETTLE_SPEED = 0.45;
const SETTLE_FOR = 0.55;
const SETTLE_AFTER = 0.45;

type Roll = { u: number; v: number; rested: boolean; t: number; /** The nearest the ball came to the cup (m). */ near: number };

/**
 * A ball rolling over the surveyed green from (u, v) with velocity (vu, vv): the same pull and the
 * same resistance as the game's own roll (physics/flight.ts: rollOnTurf), on the lattice instead
 * of the height function. Stops where the ball rests, leaves the fringe, or after `maxT` seconds.
 */
function roll(s: GreenSurvey, u: number, v: number, vu: number, vv: number, gravity: number, trace: number[] | null, maxT = 30): Roll {
  const p: GreenPoint = { h: 0, gu: 0, gv: 0, edge: 0, inside: true };
  let t = 0;
  let traced = 0;
  let slow = 0;
  let near = Infinity;
  if (trace) trace.push(u, v);
  while (t < maxT) {
    surveyAt(s, u, v, p);
    near = Math.min(near, Math.hypot(u, v));
    if (!p.inside || p.edge > s.fringeM) return { u, v, rested: false, t, near };
    const l2 = 1 + p.gu * p.gu + p.gv * p.gv;
    const l = Math.sqrt(l2);
    const turf = p.edge > 0 ? TURF.fringe : TURF.green;
    const resist = (turf.roll * gravity) / l;
    const pull = ((5 / 7) * gravity * Math.sqrt(l2 - 1)) / l;
    const speed = Math.hypot(vu, vv);
    // (at rest as the game calls it: stopped, or slower than a creep for half a second, see stepFlight)
    slow = speed < SETTLE_SPEED && t > SETTLE_AFTER ? slow + STEP : 0;
    if ((speed < 0.12 && pull <= resist) || slow > SETTLE_FOR) {
      if (trace) trace.push(u, v);
      return { u, v, rested: true, t, near };
    }
    vu -= ((5 / 7) * gravity * p.gu * STEP) / l2;
    vv -= ((5 / 7) * gravity * p.gv * STEP) / l2;
    const sp = Math.hypot(vu, vv);
    if (sp > 1e-6) {
      const k = Math.max(0, sp - resist * STEP) / sp;
      vu *= k;
      vv *= k;
    }
    u += vu * STEP;
    v += vv * STEP;
    t += STEP;
    if (trace) {
      traced += sp * STEP;
      if (traced >= 0.2) {
        traced = 0;
        trace.push(u, v);
      }
    }
  }
  return { u, v, rested: false, t, near };
}

export type PuttRead = {
  /** Flat distance from the ball to the cup, and the cup's height above the ball (m). */
  distM: number;
  elevM: number;
  /** The length the putt plays on level ground (m). */
  playsLikeM: number;
  /** The pace off the putter that takes the ball to the cup with a little to spare (m/s). */
  speedMs: number;
  /** The line to start the ball on, as the game measures a heading (0 towards -z, positive towards +x). */
  heading: number;
  /** Where that line passes the cup: metres to the right of it (negative: left). */
  aimOffsetM: number;
  /** The ball's way to the cup along that line, world x/z pairs a hand apart. */
  path: number[];
};

/**
 * Read a putt from (ballX, ballZ) on the surveyed green: the line and the pace that take the ball
 * to the cup and would leave it `pastM` beyond had it missed. Null where the ball is off the
 * lattice, or where no putt stops near the cup (a slope the ball will not rest on).
 */
export function readPutt(s: GreenSurvey, ballX: number, ballZ: number, gravity = 9.81, pastM = 0.3): PuttRead | null {
  const [bu, bv] = worldToSurvey(s, ballX, ballZ);
  const at: GreenPoint = { h: 0, gu: 0, gv: 0, edge: 0, inside: true };
  surveyAt(s, bu, bv, at);
  if (!at.inside || at.edge > s.fringeM) return null;
  const ballH = at.h;
  const pinH = surveyAt(s, 0, 0, at).h;
  const distM = Math.hypot(bu, bv);
  if (distM < 0.05) return null;
  const elevM = pinH - ballH;
  // the target: a little past the cup, on the straight line from the ball
  const du = -bu / distM;
  const dv = -bv / distM;
  const reach = distM + pastM;
  const direct = Math.atan2(du, dv);

  type Tried = { speed: number; ang: number; along: number; side: number; rested: boolean; miss: number };
  const tryPutt = (speed: number, ang: number): Tried => {
    const r = roll(s, bu, bv, Math.sin(ang) * speed, Math.cos(ang) * speed, gravity, null);
    const ru = r.u - bu;
    const rv = r.v - bv;
    const along = ru * du + rv * dv;
    const side = ru * dv - rv * du;
    return { speed, ang, along, side, rested: r.rested, miss: r.rested ? Math.hypot(along - reach, side) : 1e6 + Math.abs(along - reach) };
  };
  /** The pace, between two, that leaves the ball nearest the target on a line. */
  const search = (ang: number, lo: number, hi: number, steps: number): Tried => {
    let best = tryPutt((lo + hi) / 2, ang);
    for (let i = 0; i < steps; i++) {
      const mid = (lo + hi) / 2;
      const r = i === 0 ? best : tryPutt(mid, ang);
      if (r.miss < best.miss) best = r;
      // (a ball that ran off the green was struck too hard)
      if (!r.rested || r.along > reach) hi = mid;
      else lo = mid;
    }
    return best;
  };
  // the pace level ground would take, doubled, and never less than a firm tap
  const flat = puttPaceMs(Math.max(0.3, puttPlaysLikeM(reach, elevM)), gravity);
  let found = search(direct, 0.15, Math.max(2.5, flat * 2.2), 18);
  // the slope takes the ball off the line: start it off by as much the other way, and find the pace again
  for (let round = 0; round < 6; round++) {
    if (!found.rested || Math.abs(found.side) < 0.02) break;
    const ang = found.ang - Math.atan2(found.side, Math.max(0.5, found.along)) * 0.9;
    found = search(ang, found.speed * 0.8, found.speed * 1.25, 12);
  }
  if (!found.rested || found.miss > Math.max(0.25, distM * 0.04)) return null;
  // A read is worth giving only where it holds for a putt struck a shade firmer or softer: on a
  // slope the ball barely rests on, the line changes with every centimetre of pace
  for (const pace of [0.97, 1.03]) {
    const r = roll(s, bu, bv, Math.sin(found.ang) * found.speed * pace, Math.cos(found.ang) * found.speed * pace, gravity, null);
    if (r.near > READ_HOLDS_M) return null;
  }

  const trace: number[] = [];
  roll(s, bu, bv, Math.sin(found.ang) * found.speed, Math.cos(found.ang) * found.speed, gravity, trace);
  // (the way to the cup: what the ball would do beyond it is not part of the read)
  let nearestAt = 0;
  for (let i = 0, nearest = Infinity; i + 1 < trace.length; i += 2) {
    const d = Math.hypot(trace[i], trace[i + 1]);
    if (d < nearest) {
      nearest = d;
      nearestAt = i;
    }
  }
  const path: number[] = [];
  for (let i = 0; i <= nearestAt; i += 2) {
    const [x, z] = surveyToWorld(s, trace[i], trace[i + 1]);
    path.push(x, z);
  }
  const wx = Math.sin(found.ang) * s.rx + Math.cos(found.ang) * s.fx;
  const wz = Math.sin(found.ang) * s.rz + Math.cos(found.ang) * s.fz;
  return {
    distM,
    elevM,
    playsLikeM: puttPlaysLikeM(distM, elevM),
    speedMs: found.speed,
    heading: Math.atan2(wx, -wz),
    // (a larger angle is a turn from v towards u, which is a turn to the right: positive passes right of the cup)
    aimOffsetM: distM * Math.tan(Math.atan2(Math.sin(found.ang - direct), Math.cos(found.ang - direct))),
    path,
  };
}
