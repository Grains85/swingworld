/** Golf ball flight in SI units. Mass and size follow the Rules of Golf maxima/minima. */

export type Vec3 = { x: number; y: number; z: number };

export type BallState = {
  pos: Vec3;
  vel: Vec3;
  spin: Vec3;
  airborne: boolean;
};

export type StepResult = {
  bounced: boolean;
  stopped: boolean;
};

export const BALL_MASS = 0.04593;
export const BALL_RADIUS = 0.021335;
export const BALL_AREA = Math.PI * BALL_RADIUS * BALL_RADIUS;
export const GRAVITY = 9.80665;
export const AIR_DENSITY = 1.225;
export const SPIN_DECAY = 2e-5;

const FAIRWAY_RESTITUTION = 0.42;
const FAIRWAY_FRICTION = 0.38;
const ROLL_RESISTANCE = 0.14;
const STOP_SPEED = 0.08;
const BOUNCE_TO_ROLL = 0.55;
const MAX_SPIN_RATIO = 0.6;

export function rpmToRad(rpm: number): number {
  return (rpm * Math.PI) / 30;
}

export function launchVelocity(
  ballSpeedMs: number,
  launchAngle: number,
  direction: number,
): Vec3 {
  const horizontal = ballSpeedMs * Math.cos(launchAngle);
  return {
    x: Math.sin(direction) * horizontal,
    y: ballSpeedMs * Math.sin(launchAngle),
    z: -Math.cos(direction) * horizontal,
  };
}

export function launchSpin(velocity: Vec3, backspinRpm: number, sidespinRpm: number): Vec3 {
  const horiz = Math.hypot(velocity.x, velocity.z);
  const axisX = horiz > 1e-6 ? -velocity.z / horiz : 1;
  const axisZ = horiz > 1e-6 ? velocity.x / horiz : 0;
  const back = rpmToRad(backspinRpm);
  const side = rpmToRad(sidespinRpm);
  // Side spin is positive for a ball that bends to the right (spin axis tilted right, as launch
  // monitors report a fade or slice). Seen from above such a ball turns clockwise, so its spin
  // vector points down. (It pointed up here: every slice in the minigames bent left.)
  return {
    x: axisX * back,
    y: -side,
    z: axisZ * back,
  };
}

export function createBallState(
  pos: Vec3,
  ballSpeedMs: number,
  launchAngle: number,
  direction: number,
  backspinRpm: number,
  sidespinRpm: number,
): BallState {
  const vel = launchVelocity(ballSpeedMs, launchAngle, direction);
  const rolling = launchAngle < 0.035 && vel.y < 0.45;
  return {
    pos: { ...pos },
    vel: rolling ? { x: vel.x, y: 0, z: vel.z } : vel,
    spin: launchSpin(vel, backspinRpm, sidespinRpm),
    airborne: !rolling,
  };
}

export function stepBall(state: BallState, dt: number, groundY: number, gravityScale = 1): StepResult {
  const steps = Math.max(1, Math.ceil(dt / 0.004));
  const h = dt / steps;
  const gScale = Number.isFinite(gravityScale) && gravityScale > 0 ? gravityScale : 1;
  let bounced = false;
  for (let i = 0; i < steps; i++) {
    if (state.airborne) bounced = integrateFlight(state, h, groundY, gScale) || bounced;
    else integrateRoll(state, h, groundY, gScale);
  }
  const speed = Math.hypot(state.vel.x, state.vel.y, state.vel.z);
  const stopped = !state.airborne && speed < STOP_SPEED;
  if (stopped) {
    state.vel.x = 0;
    state.vel.y = 0;
    state.vel.z = 0;
    state.spin.x = 0;
    state.spin.y = 0;
    state.spin.z = 0;
  }
  return { bounced, stopped };
}

function integrateFlight(state: BallState, dt: number, groundY: number, gravityScale = 1): boolean {
  const acc = flightAccel(state.vel, state.spin, gravityScale);
  state.vel.x += acc.x * dt;
  state.vel.y += acc.y * dt;
  state.vel.z += acc.z * dt;
  state.pos.x += state.vel.x * dt;
  state.pos.y += state.vel.y * dt;
  state.pos.z += state.vel.z * dt;
  decaySpin(state, dt);

  if (state.pos.y > groundY || state.vel.y >= 0) return false;
  state.pos.y = groundY;
  return bounce(state);
}

function flightAccel(vel: Vec3, spin: Vec3, gravityScale = 1): Vec3 {
  const g = GRAVITY * gravityScale;
  const speed = Math.hypot(vel.x, vel.y, vel.z);
  if (speed < 1e-4) return { x: 0, y: -g, z: 0 };

  const spinRate = Math.hypot(spin.x, spin.y, spin.z);
  const spinRatio = Math.min(MAX_SPIN_RATIO, (spinRate * BALL_RADIUS) / speed);
  const cd = 0.1445 + 0.8832 * spinRatio - 0.7669 * spinRatio * spinRatio;
  const cl = 0.0598 + 1.1721 * spinRatio - 0.9573 * spinRatio * spinRatio;
  const q = (0.5 * AIR_DENSITY * BALL_AREA) / BALL_MASS;

  const drag = q * cd * speed;
  let ax = -drag * vel.x;
  let ay = -drag * vel.y - g;
  let az = -drag * vel.z;

  const cx = spin.y * vel.z - spin.z * vel.y;
  const cy = spin.z * vel.x - spin.x * vel.z;
  const cz = spin.x * vel.y - spin.y * vel.x;
  const cross = Math.hypot(cx, cy, cz);
  if (cross > 1e-6) {
    const lift = (q * cl * speed * speed) / cross;
    ax += lift * cx;
    ay += lift * cy;
    az += lift * cz;
  }
  return { x: ax, y: ay, z: az };
}

function decaySpin(state: BallState, dt: number): void {
  const speed = Math.hypot(state.vel.x, state.vel.y, state.vel.z);
  const factor = Math.exp((-SPIN_DECAY * speed * dt) / BALL_RADIUS);
  state.spin.x *= factor;
  state.spin.y *= factor;
  state.spin.z *= factor;
}

function bounce(state: BallState): boolean {
  const impact = -state.vel.y;
  state.vel.y = impact * FAIRWAY_RESTITUTION;
  state.vel.x *= 1 - FAIRWAY_FRICTION * 0.45;
  state.vel.z *= 1 - FAIRWAY_FRICTION * 0.45;

  const horiz = Math.hypot(state.vel.x, state.vel.z);
  if (horiz > 1e-4) {
    // Turf grabs the ball, but a bounce must not invent tour-level backspin.
    state.spin.x *= 0.42;
    state.spin.y *= 0.42;
    state.spin.z *= 0.42;
  }

  if (state.vel.y < BOUNCE_TO_ROLL) {
    state.vel.y = 0;
    state.airborne = false;
  }
  return true;
}

function integrateRoll(state: BallState, dt: number, groundY: number, gravityScale = 1): void {
  const speed = Math.hypot(state.vel.x, state.vel.z);
  if (speed > 1e-5) {
    const decel = ROLL_RESISTANCE * GRAVITY * gravityScale;
    const next = Math.max(0, speed - decel * dt);
    const scale = next / speed;
    state.vel.x *= scale;
    state.vel.z *= scale;
  }
  state.vel.y = 0;
  state.pos.x += state.vel.x * dt;
  state.pos.z += state.vel.z * dt;
  state.pos.y = groundY;

  const horiz = Math.hypot(state.vel.x, state.vel.z);
  if (horiz > 1e-4) {
    const rollSpin = horiz / BALL_RADIUS;
    state.spin.x = (state.vel.z / horiz) * rollSpin;
    state.spin.y *= Math.exp(-3 * dt);
    state.spin.z = (-state.vel.x / horiz) * rollSpin;
  }
}

export function simulateCarry(options: {
  ballSpeedMs: number;
  launchAngle: number;
  direction?: number;
  backspinRpm: number;
  sidespinRpm?: number;
  maxTime?: number;
}): { carry: number; apex: number; flightTime: number; landing: Vec3 } {
  const state = createBallState(
    { x: 0, y: BALL_RADIUS, z: 0 },
    options.ballSpeedMs,
    options.launchAngle,
    options.direction ?? 0,
    options.backspinRpm,
    options.sidespinRpm ?? 0,
  );
  const maxTime = options.maxTime ?? 12;
  let apex = state.pos.y;
  let t = 0;
  const dt = 0.004;
  while (t < maxTime) {
    const result = stepBall(state, dt, BALL_RADIUS);
    t += dt;
    apex = Math.max(apex, state.pos.y);
    if (result.bounced || !state.airborne) break;
  }
  return {
    carry: Math.hypot(state.pos.x, state.pos.z),
    apex,
    flightTime: t,
    landing: { ...state.pos },
  };
}
