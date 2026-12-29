// Minigolf's ball: how it rolls over the felt, rebounds off the borders, is struck by what moves, flies
// off a ramp, goes round the loop, down a pipe, into the water and into the cup. Pure arithmetic (no
// three.js, no DOM): the same step moves the ball on screen, draws the line to aim along and tries
// out the shots the Barn profile is helped with. Everything that moves is a function of the clock,
// so a shot tried out in advance goes exactly as it will when it is played.
//
// The scale is a toy's: the ball is 0.24 across and a lane about 2.7 wide. x is to the right, z
// towards the player, so every hole is played towards -z.

export type P = readonly [number, number];
/** A round-ended bar at the height of the ball (both ends the same point: a post). */
export type Bar = { ax: number; az: number; bx: number; bz: number; r: number };
export type Bumper = { x: number; z: number; r: number; /** least speed it throws a ball off with (0: a plain post) */ kick: number };
export type Pad = { x0: number; x1: number; z0: number; z1: number; /** speed out = base + keep x speed in */ base: number; keep: number };
export type Pipe = { x: number; z: number; r: number; path: readonly (readonly [number, number, number])[]; dir: P; base: number; keep: number };
export type Loop = { z: number; x: number; half: number; radius: number; shift: number; base: number; keep: number };

export type Hole = {
  id: string;
  name: readonly [string, string];
  tip: readonly [string, string];
  par: number;
  cup: P;
  /** The borders: closed rings the ball stays inside. */
  outlines: readonly (readonly P[])[];
  /** Solid blocks standing in the lane. */
  islands: readonly (readonly P[])[];
  /** What is laid with felt, when that is not simply the outlines. */
  felt?: readonly (readonly P[])[];
  water: readonly (readonly P[])[];
  sand: readonly (readonly P[])[];
  pads: readonly Pad[];
  bumpers: readonly Bumper[];
  pipes: readonly Pipe[];
  loop?: Loop;
  height(x: number, z: number, t: number): number;
  /** What moves, at a time; always the same number of bars in the same order. */
  movers(t: number): Bar[];
  /** The circle they all move within: x, z, radius. */
  reach?: readonly [number, number, number];
  /** True where something moving can strike a ball lying still: it is not left there. */
  swept(x: number, z: number): boolean;
  /** Where a ball that has stopped in an impossible place is laid instead. */
  rest(x: number, z: number): P;
  /** From the tee to the cup, corner by corner (the cup last). */
  route: readonly P[];
};

export const BALL_R = 0.12;
export const CUP_R = 0.27;
export const G = 9.81;
export const FRICTION = 1.05;
export const SAND_FRICTION = 5.2;
export const WALL_BOUNCE = 0.74;
export const STEP = 1 / 240;
export const MAX_SPEED = 9.5;
const REST_SPEED = 0.07;
const GIVE_UP_S = 16;

export type Wall = { ax: number; az: number; bx: number; bz: number };

export type BallEventKind = "wall" | "bumper" | "mover" | "boost" | "loop" | "pipe" | "pipe-out" | "land" | "water" | "lip" | "hole" | "rest";
export type BallEvent = { kind: BallEventKind; x: number; y: number; z: number; v: number; i?: number };

export type Ball = {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  grounded: boolean;
  state: "rest" | "roll" | "loop" | "pipe" | "water" | "hole";
  /** seconds since it was struck */
  t: number;
  /** the loop's angle, or how far down the pipe */
  s: number;
  v0: number;
  /** which pipe it is in */
  pipe: number;
  /** the speed it came to the arrows with */
  given: number;
  onPad: boolean;
  /** seconds it has lain where something moving will strike it */
  still: number;
};

export type CupRule = { radius: number; speed: number };
export const CUP: CupRule = { radius: CUP_R, speed: 4.4 };
export const KIDS_CUP: CupRule = { radius: CUP_R * 1.2, speed: 5.2 };

const wallCache = new WeakMap<Hole, Wall[]>();

export function wallsOf(hole: Hole): Wall[] {
  let walls = wallCache.get(hole);
  if (!walls) {
    walls = [];
    for (const ring of [...hole.outlines, ...hole.islands]) {
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i];
        const b = ring[(i + 1) % ring.length];
        walls.push({ ax: a[0], az: a[1], bx: b[0], bz: b[1] });
      }
    }
    wallCache.set(hole, walls);
  }
  return walls;
}

export function inside(ring: readonly P[], x: number, z: number): boolean {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i];
    const b = ring[j];
    if (a[1] > z !== b[1] > z && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) hit = !hit;
  }
  return hit;
}

export const insideAny = (rings: readonly (readonly P[])[], x: number, z: number): boolean => rings.some((r) => inside(r, x, z));

/** The speed on the felt of a ball struck at `ms` metres a second: a putt keeps its measure, a full swing is held to what the hole can take. */
export function feltSpeed(ms: number): number {
  const v = Math.max(0, ms);
  return v <= 3.6 ? Math.max(0.7, v * 1.7) : 6.12 + (MAX_SPEED - 6.12) * (1 - Math.exp(-(v - 3.6) / 7));
}

export function newBall(hole: Hole, x: number, z: number, t = 0): Ball {
  return { x, y: hole.height(x, z, t), z, vx: 0, vy: 0, vz: 0, grounded: true, state: "rest", t: 0, s: 0, v0: 0, pipe: -1, given: 0, onPad: false, still: 0 };
}

/** Heading 0 is towards -z, positive to the right. */
export function strike(ball: Ball, heading: number, speed: number): void {
  const v = Math.min(MAX_SPEED, Math.max(0, speed));
  ball.vx = Math.sin(heading) * v;
  ball.vz = -Math.cos(heading) * v;
  ball.vy = 0;
  ball.t = 0;
  ball.state = "roll";
  ball.grounded = true;
  ball.onPad = false;
  ball.still = 0;
}

export function pipeLength(p: Pipe): number {
  let n = 0;
  for (let i = 1; i < p.path.length; i++) n += Math.hypot(p.path[i][0] - p.path[i - 1][0], p.path[i][1] - p.path[i - 1][1], p.path[i][2] - p.path[i - 1][2]);
  return n;
}

export function pipePoint(p: Pipe, s: number): [number, number, number] {
  let left = Math.max(0, s);
  for (let i = 1; i < p.path.length; i++) {
    const a = p.path[i - 1];
    const b = p.path[i];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    if (left <= d || i === p.path.length - 1) {
      const k = d > 0 ? Math.min(1, left / d) : 1;
      return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
    }
    left -= d;
  }
  return [...p.path[0]] as [number, number, number];
}

/** A point of the loop's track: `a` runs 0 .. 2 pi. */
export function loopPoint(l: Loop, a: number): [number, number, number] {
  const k = a / (Math.PI * 2);
  return [l.x + l.shift * k * k * (3 - 2 * k), l.radius * (1 - Math.cos(a)), l.z - l.radius * Math.sin(a) - 0.5 * k];
}

/** Push the ball out of a bar and turn its speed; returns how hard it met it (0: it did not). */
function meet(ball: Ball, ax: number, az: number, bx: number, bz: number, reach: number, bounce: number, wx: number, wz: number, kick: number): number {
  const ex = bx - ax;
  const ez = bz - az;
  const len2 = ex * ex + ez * ez;
  const u = len2 > 0 ? Math.max(0, Math.min(1, ((ball.x - ax) * ex + (ball.z - az) * ez) / len2)) : 0;
  let nx = ball.x - (ax + ex * u);
  let nz = ball.z - (az + ez * u);
  const d = Math.hypot(nx, nz);
  if (d >= reach) return 0;
  if (d < 1e-6) {
    nx = 0;
    nz = 1;
  } else {
    nx /= d;
    nz /= d;
  }
  ball.x += nx * (reach - d);
  ball.z += nz * (reach - d);
  const vn = (ball.vx - wx) * nx + (ball.vz - wz) * nz;
  if (vn >= 0) return 0;
  const out = Math.max(-vn * bounce, kick);
  ball.vx += (out - vn) * nx;
  ball.vz += (out - vn) * nz;
  return -vn;
}

/** One step of the clock for a ball in play. `now` is the hole's clock at the end of the step. */
export function stepBall(hole: Hole, ball: Ball, now: number, cup: CupRule, events: BallEvent[] | null = null): void {
  const h = STEP;
  if (ball.state === "rest" || ball.state === "water" || ball.state === "hole") return;
  ball.t += h;
  const say = (kind: BallEventKind, v = 0, i?: number) => events?.push({ kind, x: ball.x, y: ball.y, z: ball.z, v, i });

  if (ball.state === "loop") {
    const l = hole.loop as Loop;
    const v = Math.sqrt(Math.max(4, ball.v0 * ball.v0 - 2 * G * l.radius * (1 - Math.cos(ball.s))));
    ball.s += (v / l.radius) * h;
    if (ball.s >= Math.PI * 2) {
      const [x, y, z] = loopPoint(l, Math.PI * 2);
      ball.x = x;
      ball.y = y;
      ball.z = z;
      ball.vx = 0;
      ball.vy = 0;
      ball.vz = -(l.base + l.keep * ball.given);
      ball.state = "roll";
      say("land", 1);
    } else [ball.x, ball.y, ball.z] = loopPoint(l, ball.s);
    return;
  }
  if (ball.state === "pipe") {
    const p = hole.pipes[ball.pipe];
    const total = pipeLength(p);
    ball.s += Math.max(3.2, ball.v0) * h;
    [ball.x, ball.y, ball.z] = pipePoint(p, ball.s);
    if (ball.s >= total) {
      const v = p.base + p.keep * ball.v0;
      const n = Math.hypot(p.dir[0], p.dir[1]);
      ball.vx = (p.dir[0] / n) * v;
      ball.vz = (p.dir[1] / n) * v;
      ball.vy = 0;
      ball.y = hole.height(ball.x, ball.z, now);
      ball.state = "roll";
      say("pipe-out", v, ball.pipe);
      ball.pipe = -1;
    }
    return;
  }

  // free: gravity, then the ground takes away what goes into it
  const pz = ball.z;
  ball.vy -= G * h;
  ball.x += ball.vx * h;
  ball.y += ball.vy * h;
  ball.z += ball.vz * h;

  for (const w of wallsOf(hole)) {
    if (ball.x < Math.min(w.ax, w.bx) - BALL_R || ball.x > Math.max(w.ax, w.bx) + BALL_R || ball.z < Math.min(w.az, w.bz) - BALL_R || ball.z > Math.max(w.az, w.bz) + BALL_R) continue;
    const v = meet(ball, w.ax, w.az, w.bx, w.bz, BALL_R, WALL_BOUNCE, 0, 0, 0);
    if (v > 0.15) say("wall", v);
  }
  for (let i = 0; i < hole.bumpers.length; i++) {
    const b = hole.bumpers[i];
    const v = meet(ball, b.x, b.z, b.x, b.z, b.r + BALL_R, 0.8, 0, 0, b.kick);
    if (v > 0.15) say("bumper", v, i);
  }
  const near = hole.reach;
  const bars = near && Math.hypot(ball.x - near[0], ball.z - near[1]) < near[2] + 0.4 ? hole.movers(now) : [];
  if (bars.length > 0) {
    const was = hole.movers(now - h);
    for (let i = 0; i < bars.length; i++) {
      const b = bars[i];
      const a = was[i];
      const u = Math.max(0, Math.min(1, ((ball.x - b.ax) * (b.bx - b.ax) + (ball.z - b.az) * (b.bz - b.az)) / Math.max(1e-6, (b.bx - b.ax) ** 2 + (b.bz - b.az) ** 2)));
      let wx = (b.ax - a.ax + (b.bx - b.ax - a.bx + a.ax) * u) / h;
      let wz = (b.az - a.az + (b.bz - b.az - a.bz + a.az) * u) / h;
      // (a bar that has just come into the lane was nowhere a moment ago: it has no speed to give)
      if (Math.hypot(wx, wz) > 12) wx = wz = 0;
      const v = meet(ball, b.ax, b.az, b.bx, b.bz, b.r + BALL_R, 0.7, wx, wz, 0);
      if (v > 0.15) say("mover", v, i);
    }
  }

  const ground = hole.height(ball.x, ball.z, now);
  if (ball.y <= ground + 0.004) {
    const e = 0.02;
    const gx = (hole.height(ball.x + e, ball.z, now) - hole.height(ball.x - e, ball.z, now)) / (2 * e);
    const gz = (hole.height(ball.x, ball.z + e, now) - hole.height(ball.x, ball.z - e, now)) / (2 * e);
    // (the edge of a pit is not a slope)
    const steep = Math.hypot(gx, gz) > 2.5;
    const n = steep ? 1 : Math.sqrt(1 + gx * gx + gz * gz);
    const nx = steep ? 0 : -gx / n;
    const ny = 1 / n;
    const nz = steep ? 0 : -gz / n;
    if (ball.y < ground) ball.y = ground;
    const vn = ball.vx * nx + ball.vy * ny + ball.vz * nz;
    if (vn < 0) {
      const hop = !ball.grounded && -vn > 1.1 ? 0.28 : 0;
      ball.vx -= (1 + hop) * vn * nx;
      ball.vy -= (1 + hop) * vn * ny;
      ball.vz -= (1 + hop) * vn * nz;
      if (!ball.grounded && -vn > 0.8) say("land", -vn);
    }
    ball.grounded = true;
    const v = Math.hypot(ball.vx, ball.vy, ball.vz);
    const drag = (insideAny(hole.sand, ball.x, ball.z) ? SAND_FRICTION : FRICTION) * h;
    const pull = G * Math.hypot(gx, gz);
    if (v <= drag || (v < REST_SPEED && pull < FRICTION)) {
      ball.still += h;
      if (!hole.swept(ball.x, ball.z) || ball.still > 2.6 || ball.t > GIVE_UP_S) {
        [ball.x, ball.z] = hole.rest(ball.x, ball.z);
        ball.y = hole.height(ball.x, ball.z, now);
        ball.vx = ball.vy = ball.vz = 0;
        ball.state = "rest";
        say("rest");
        return;
      }
      ball.vx = ball.vy = ball.vz = 0;
    } else {
      const k = 1 - drag / v;
      ball.vx *= k;
      ball.vy *= k;
      ball.vz *= k;
    }
  } else if (ball.y > ground + 0.03) ball.grounded = false;
  if (ball.t > GIVE_UP_S) {
    ball.vx *= 0.97;
    ball.vz *= 0.97;
  }

  if (ball.y < -0.04 && insideAny(hole.water, ball.x, ball.z)) {
    ball.state = "water";
    say("water", Math.hypot(ball.vx, ball.vz));
    return;
  }

  // arrows on the felt: a push up the lane
  let on = false;
  for (const p of hole.pads) {
    if (ball.x < p.x0 || ball.x > p.x1 || ball.z < p.z0 || ball.z > p.z1) continue;
    on = true;
    if (!ball.onPad && ball.vz < 0) {
      const v = Math.hypot(ball.vx, ball.vz);
      ball.given = v; // (what the player gave it: it comes out of the loop with a share of that)
      ball.vx *= 0.15;
      ball.vz = -(p.base + p.keep * v);
      say("boost", v);
    }
  }
  ball.onPad = on;

  const l = hole.loop;
  if (l && pz > l.z && ball.z <= l.z && ball.vz < 0 && Math.abs(ball.x - l.x) < l.half) {
    const v = Math.hypot(ball.vx, ball.vz);
    if (v * v > 5 * G * l.radius) {
      ball.state = "loop";
      ball.v0 = v;
      ball.s = 0;
      say("loop", v);
      return;
    }
    // too slow for the loop: a little way up it, and back
    ball.vz *= -0.8;
  }
  for (let i = 0; i < hole.pipes.length; i++) {
    const p = hole.pipes[i];
    if (ball.vz >= 0 || Math.hypot(ball.x - p.x, ball.z - p.z) > p.r) continue;
    ball.state = "pipe";
    ball.pipe = i;
    ball.v0 = Math.hypot(ball.vx, ball.vz);
    ball.s = 0;
    say("pipe", ball.v0, i);
    return;
  }

  const dc = Math.hypot(ball.x - hole.cup[0], ball.z - hole.cup[1]);
  if (ball.grounded && dc < cup.radius) {
    const v = Math.hypot(ball.vx, ball.vz);
    // over the middle a brisk ball still drops; over the edge only a slow one does
    if (v < cup.speed * Math.sqrt(Math.max(0.04, 1 - (dc / cup.radius) ** 2))) {
      ball.state = "hole";
      say("hole", v);
    } else if (!ball.onPad) {
      ball.vx *= 1 - 1.6 * h;
      ball.vz *= 1 - 1.6 * h;
    }
  }
}

export type Outcome = { state: "rest" | "water" | "hole"; x: number; z: number; t: number };

/** Play a shot to its end without showing it. `see` is called with the ball along the way. */
export function tryShot(hole: Hole, x: number, z: number, heading: number, speed: number, now: number, cup: CupRule = CUP, see?: (b: Ball) => void): Outcome {
  const ball = newBall(hole, x, z, now);
  strike(ball, heading, speed);
  let t = now;
  for (let i = 0; i < 240 * 24; i++) {
    t += STEP;
    stepBall(hole, ball, t, cup);
    see?.(ball);
    if (ball.state === "rest" || ball.state === "water" || ball.state === "hole") return { state: ball.state, x: ball.x, z: ball.z, t: ball.t };
  }
  return { state: "rest", x: ball.x, z: ball.z, t: ball.t };
}

function crosses(ax: number, az: number, bx: number, bz: number, w: Wall): boolean {
  const o = (px: number, pz: number, qx: number, qz: number, rx: number, rz: number) => (qx - px) * (rz - pz) - (qz - pz) * (rx - px);
  return o(ax, az, bx, bz, w.ax, w.az) * o(ax, az, bx, bz, w.bx, w.bz) < 0 && o(w.ax, w.az, w.bx, w.bz, ax, az) * o(w.ax, w.az, w.bx, w.bz, bx, bz) < 0;
}

/** The same hole for repeated predictions: moving parts at an instant are computed once. Exactly the same physics. */
export function predictionHole(hole: Hole): Hole {
  const cached = new Map<number, Bar[]>();
  const copy: Hole = Object.create(hole, {
    movers: {
      value: (t: number): Bar[] => {
        let bars = cached.get(t);
        if (!bars) { bars = hole.movers(t); cached.set(t, bars); }
        return bars;
      },
    },
  });
  wallCache.set(copy, wallsOf(hole));
  return copy;
}

/** A ball can roll straight from a to b (what moves is not reckoned with). */
export function clearWay(hole: Hole, ax: number, az: number, bx: number, bz: number): boolean {
  const d = Math.hypot(bx - ax, bz - az);
  if (d < 1e-6) return true;
  const ox = (-(bz - az) / d) * BALL_R * 0.9;
  const oz = ((bx - ax) / d) * BALL_R * 0.9;
  for (const k of [-1, 0, 1]) {
    for (const w of wallsOf(hole)) if (crosses(ax + ox * k, az + oz * k, bx + ox * k, bz + oz * k, w)) return false;
  }
  return !hole.bumpers.some((b) => {
    const u = Math.max(0, Math.min(1, ((b.x - ax) * (bx - ax) + (b.z - az) * (bz - az)) / (d * d)));
    return Math.hypot(ax + (bx - ax) * u - b.x, az + (bz - az) * u - b.z) < b.r + BALL_R * 0.9;
  });
}

/** The next point to play for, and how far there is left to the cup by way of it. */
export function nextTarget(hole: Hole, x: number, z: number): { to: P; left: number } {
  const r = hole.route;
  let rest = 0;
  for (let i = r.length - 1; i >= 0; i--) {
    if (i < r.length - 1) rest += Math.hypot(r[i + 1][0] - r[i][0], r[i + 1][1] - r[i][1]);
    const d = Math.hypot(r[i][0] - x, r[i][1] - z);
    if (d > 0.3 || i === r.length - 1) if (clearWay(hole, x, z, r[i][0], r[i][1])) return { to: r[i], left: rest + d };
  }
  // out of sight of all of them: back to the nearest
  let best = r[r.length - 1];
  let bestD = Infinity;
  let left = Math.hypot(best[0] - x, best[1] - z) * 1.5;
  rest = 0;
  for (let i = r.length - 1; i >= 0; i--) {
    if (i < r.length - 1) rest += Math.hypot(r[i + 1][0] - r[i][0], r[i + 1][1] - r[i][1]);
    const d = Math.hypot(r[i][0] - x, r[i][1] - z);
    if (d < bestD && d > 0.3) {
      bestD = d;
      best = r[i];
      left = rest + d * 1.5;
    }
  }
  return { to: best, left };
}

export const headingTo = (x: number, z: number, to: P): number => Math.atan2(to[0] - x, -(to[1] - z));

export type Help = { /** how far from the swing's own line it may be turned (rad) */ turn: number; /** and its speed changed (share) */ pace: number };

/** What the shot is worth: in the cup is nought, otherwise the way left, and the water costs. */
function worth(hole: Hole, o: Outcome, from: P): number {
  if (o.state === "hole") return -1;
  if (o.state === "water") return nextTarget(hole, from[0], from[1]).left + 4;
  return nextTarget(hole, o.x, o.z).left;
}

/** The best shot near the one that was struck, as far as the player's level of help allows. */
export function helped(hole: Hole, x: number, z: number, heading: number, speed: number, now: number, cup: CupRule, help: Help): { heading: number; speed: number } {
  let best = { heading, speed };
  let bestW = Infinity;
  const turns = help.turn > 0 ? 4 : 0;
  for (let i = 0; i <= turns * 2; i++) {
    // (from the player's own line outwards: of two as good, the one nearer the swing is taken)
    const k = i === 0 ? 0 : (i % 2 ? 1 : -1) * Math.ceil(i / 2);
    const a = heading + (turns > 0 ? (k / turns) * help.turn : 0);
    for (const p of help.pace > 0 ? [0, 1, -0.6] : [0]) {
      const v = Math.min(MAX_SPEED, speed * (1 + p * help.pace));
      const w = worth(hole, tryShot(hole, x, z, a, v, now, cup), [x, z]) + Math.abs(k) * 0.05 + Math.abs(p) * 0.1;
      if (w < bestW - 1e-6) {
        bestW = w;
        best = { heading: a, speed: v };
      }
    }
  }
  return best;
}

/** The line a child is set up along: the straight way on, or a cleverer one off a border if a middling putt on it gets clearly nearer. */
export function goodLine(hole: Hole, x: number, z: number, now: number, cup: CupRule): number {
  const straight = headingTo(x, z, nextTarget(hole, x, z).to);
  let best = straight;
  let bestW = Infinity;
  for (let k = -6; k <= 6; k++) {
    const a = straight + k * 0.08;
    for (const v of [3.6, 5.2, 6.8]) {
      const w = worth(hole, tryShot(hole, x, z, a, v, now, cup), [x, z]) + Math.abs(k) * 0.12;
      if (w < bestW) {
        bestW = w;
        best = a;
      }
    }
  }
  return best;
}
