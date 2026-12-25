/**
 * Shots played with the mouse: the ball goes to the spot that was clicked.
 *
 * A swing at the screen is played as it was struck. A shift + click has no swing behind it, only a
 * spot, so here it is worked out backwards: the strike whose flight comes down just short of the
 * spot, and a run-out that ends on it (planToRest), or the strike that goes through it (planThrough).
 */
import { createBallState, stepBall, GRAVITY, type BallState, type StepResult, type Vec3 } from "./golfBall.ts";
import type { LaunchConditions } from "./launch.ts";

const ROLL_DECEL = 0.14 * GRAVITY;
const HOP_KEEP = 0.42;
const BACKSPIN_RPM = 2600;
const MAX_SPEED = 130;

/** The run-out of a clicked shot: from where the ball first touches the ground it slows evenly to a stop on the spot. */
export class RollToRest {
  /** The ball lies on the spot. */
  done = false;
  private landed = false;
  private from = 1;
  private pace = 1;
  private readonly target: Vec3;

  constructor(target: Vec3) {
    this.target = target;
  }

  /** Called right after the ball has been stepped. Sets `step.stopped` when the ball has come to rest on the spot. */
  follow(ball: { pos: Vec3; vel: Vec3; airborne?: boolean }, step: StepResult, dt: number): void {
    if (this.done) return;
    const dx = this.target.x - ball.pos.x;
    const dz = this.target.z - ball.pos.z;
    const left = Math.hypot(dx, dz);
    if (!this.landed) {
      if (ball.airborne && !step.bounced) return;
      this.landed = true;
      this.from = Math.max(left, 1e-3);
      this.pace = Math.max(Math.hypot(ball.vel.x, ball.vel.z), Math.sqrt(2 * ROLL_DECEL * left), 0.6);
      // the hops are over by the time the ball is there
      ball.vel.y = Math.min(ball.vel.y, ((2 * left) / this.pace) * GRAVITY * (1 - HOP_KEEP) * 0.45);
    }
    const speed = this.pace * Math.sqrt(left / this.from);
    if (left < 0.03 || speed * dt >= left) {
      ball.pos.x = this.target.x;
      ball.pos.z = this.target.z;
      ball.vel.x = 0;
      ball.vel.y = 0;
      ball.vel.z = 0;
      if (ball.airborne !== undefined) {
        ball.airborne = false;
        ball.pos.y = this.target.y;
      }
      this.done = true;
      step.stopped = true;
      return;
    }
    step.stopped = false;
    ball.vel.x = (dx / left) * speed;
    ball.vel.z = (dz / left) * speed;
  }
}

export type ClickPlan = {
  ball: BallState;
  launch: LaunchConditions;
  /** Follows the ball after its first touch down; none for a shot that goes through its spot. */
  roll: RollToRest | null;
};

function plan(from: Vec3, speed: number, angle: number, heading: number, roll: RollToRest | null): ClickPlan {
  return {
    ball: createBallState(from, speed, angle, heading, BACKSPIN_RPM, 0),
    launch: { ballSpeedMs: speed, launchAngle: Math.max(0, angle), direction: heading, backspinRpm: BACKSPIN_RPM, sidespinRpm: 0 },
    roll,
  };
}

/**
 * The shot that comes to rest on `target` (heights are those of the ball's middle).
 * `groundAt`: the ball's height when it lies at a point; flat ground at the target's height if left out.
 * `carry`: it is to come down on the spot itself, not to roll the last bit.
 * `blocked`: something stands at a point; the ball is then lobbed higher, to come down behind it.
 */
export function planToRest(from: Vec3, target: Vec3, opts: { groundAt?: (x: number, z: number) => number; carry?: boolean; blocked?: (p: Vec3) => boolean } = {}): ClickPlan {
  const dx = target.x - from.x;
  const dz = target.z - from.z;
  const dist = Math.hypot(dx, dz);
  const heading = Math.atan2(dx, -dz);
  const roll = new RollToRest({ ...target });
  if (dist < 4 && Math.abs(target.y - from.y) < 0.4 && !opts.carry) {
    return plan(from, Math.max(0.5, Math.sqrt(2 * ROLL_DECEL * dist)), 0, heading, roll);
  }
  const landAt = opts.carry ? dist : dist - Math.min(5, Math.max(0.5, dist * 0.08));
  // (close to the spot the ground is the spot's: a roof that was clicked is landed on, not the street below)
  const ground = (x: number, z: number): number =>
    Math.hypot(x - target.x, z - target.z) < 6 || !opts.groundAt ? target.y : opts.groundAt(x, z);
  let struck = false;
  const carryOf = (speed: number, angle: number, look = false): number => {
    const ball = createBallState(from, speed, angle, heading, BACKSPIN_RPM, 0);
    for (let t = 0; t < 14; t += 1 / 60) {
      const { bounced } = stepBall(ball, 1 / 60, ground(ball.pos.x, ball.pos.z));
      const gone = Math.hypot(ball.pos.x - from.x, ball.pos.z - from.z);
      if (look && !bounced && opts.blocked?.(ball.pos)) struck = true;
      if (bounced || !ball.airborne || gone > dist * 1.5 + 5) return gone;
    }
    return Math.hypot(ball.pos.x - from.x, ball.pos.z - from.z);
  };
  let first: ClickPlan | null = null;
  for (const angle of dist < 12 ? [0.42, 0.7, 1] : [0.5, 0.7, 0.9, 1.1]) {
    let lo = 1;
    let hi = MAX_SPEED;
    for (let i = 0; i < 18; i++) {
      const mid = (lo + hi) / 2;
      if (carryOf(mid, angle) < landAt) lo = mid;
      else hi = mid;
    }
    const speed = (lo + hi) / 2;
    const out = plan(from, speed, angle, heading, roll);
    first ??= out;
    if (!opts.blocked) return out;
    struck = false;
    if (carryOf(speed, angle, true) >= landAt - 2 && !struck) return out;
  }
  // (walled in whichever way it is sent)
  return first!;
}

/**
 * The flattest shot at about `speed` that goes through `target` in the air (harder if it is out of reach).
 * With something in its way (`blocked`) it is tried softer, and so higher.
 */
export function planThrough(from: Vec3, target: Vec3, speed: number, opts: { groundY?: number; blocked?: (p: Vec3) => boolean } = {}): ClickPlan {
  const { groundY = -Infinity, blocked } = opts;
  const dx = target.x - from.x;
  const dz = target.z - from.z;
  const dist = Math.max(0.1, Math.hypot(dx, dz));
  const heading = Math.atan2(dx, -dz);
  let struck = false;
  const heightAt = (v: number, angle: number, look = false): number => {
    const ball = createBallState(from, v, angle, heading, BACKSPIN_RPM, 0);
    ball.airborne = true;
    ball.vel.y = v * Math.sin(angle);
    let gone = 0;
    let y = from.y;
    for (let t = 0; t < 10; t += 1 / 120) {
      stepBall(ball, 1 / 120, groundY);
      const now = Math.hypot(ball.pos.x - from.x, ball.pos.z - from.z);
      if (now >= dist) return y + ((ball.pos.y - y) * (dist - gone)) / Math.max(1e-6, now - gone);
      if (look && dist - now > 1.5 && blocked?.(ball.pos)) struck = true;
      gone = now;
      y = ball.pos.y;
    }
    return -Infinity;
  };
  let first: ClickPlan | null = null;
  for (const share of [1, 1.35, 0.8, 0.65, 0.5]) {
    let v = speed * share;
    while (v < MAX_SPEED && heightAt(v, 0.75) < target.y) v *= 1.15;
    let lo = -0.5;
    let hi = 0.75;
    for (let i = 0; i < 18; i++) {
      const mid = (lo + hi) / 2;
      if (heightAt(v, mid) < target.y) lo = mid;
      else hi = mid;
    }
    const angle = (lo + hi) / 2;
    const out = plan(from, v, angle, heading, null);
    out.ball.airborne = true;
    out.ball.vel.y = v * Math.sin(angle);
    first ??= out;
    if (!blocked) return out;
    struck = false;
    heightAt(v, angle, true);
    if (!struck) return out;
  }
  return first!;
}
