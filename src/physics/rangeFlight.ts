// Range flight: the same turf bounce and roll the golf courses use (flight.ts),
// so a driving range and Bullseye stop where GSPro and the launch monitor do.
import { contactTurf, spinFromLaunch, stepVelocity, touchesGround, type V3 } from "./flight.ts";
import type { BallState } from "./golfBall.ts";

export const RANGE_GRAVITY = 9.81;
/** Ball-middle height on a flat range tee (m). */
export const RANGE_BALL_Y = 0.15;
const FLAT_NORMAL: V3 = { x: 0, y: 1, z: 0 };

/** Ground normal from a height field. The vector points up, out of the turf. */
export function groundNormal(heightAt: (x: number, z: number) => number, x: number, z: number, out: V3 = { x: 0, y: 1, z: 0 }): V3 {
  const e = 0.35;
  const dx = (heightAt(x + e, z) - heightAt(x - e, z)) / (2 * e);
  const dz = (heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e);
  const nx = -dx;
  const ny = 1;
  const nz = -dz;
  const len = Math.hypot(nx, ny, nz) || 1;
  out.x = nx / len;
  out.y = ny / len;
  out.z = nz / len;
  return out;
}

/**
 * One step of a range ball. `groundY` is the height of the ball's middle when it lies on the turf.
 * Returns whether this step bounced or came to rest.
 */
export function stepRangeBall(
  ball: BallState,
  h: number,
  groundY: number,
  gravity: number,
  acc: V3,
  normal: V3 = FLAT_NORMAL,
  surface = "fairway",
): { bounced: boolean; stopped: boolean } {
  const aloft = ball.airborne && ball.pos.y > groundY + 0.05;
  stepVelocity(ball.vel, ball.spin, aloft, gravity, h, acc);
  ball.pos.x += ball.vel.x * h;
  ball.pos.y += ball.vel.y * h;
  ball.pos.z += ball.vel.z * h;
  if (!touchesGround(ball.pos.y - groundY, ball.vel, normal)) {
    ball.airborne = true;
    return { bounced: false, stopped: false };
  }
  ball.pos.y = groundY;
  const kind = contactTurf(ball.vel, ball.spin, normal, surface, gravity, h);
  ball.airborne = kind === "bounce";
  if (kind === "rest") {
    ball.vel.x = 0;
    ball.vel.y = 0;
    ball.vel.z = 0;
  }
  return { bounced: kind === "bounce", stopped: kind === "rest" };
}

/** Carry and total of a shot on a flat fairway, with the course turf. */
export function simulateRangeShot(options: {
  ballSpeedMs: number;
  launchAngle: number;
  direction?: number;
  backspinRpm: number;
  sidespinRpm?: number;
  gravity?: number;
}): { carry: number; total: number; flightTime: number } {
  const speed = options.ballSpeedMs;
  const la = options.launchAngle;
  const dir = options.direction ?? 0;
  const ball: BallState = {
    pos: { x: 0, y: RANGE_BALL_Y, z: 0 },
    vel: {
      x: Math.sin(dir) * Math.cos(la) * speed,
      y: Math.sin(la) * speed,
      z: -Math.cos(dir) * Math.cos(la) * speed,
    },
    spin: { x: 0, y: 0, z: 0 },
    airborne: true,
  };
  spinFromLaunch(ball.vel, options.backspinRpm, options.sidespinRpm ?? 0, ball.spin);

  const gravity = options.gravity ?? RANGE_GRAVITY;
  const acc: V3 = { x: 0, y: 0, z: 0 };
  const h = 1 / 240;
  let t = 0;
  let carry = 0;
  let landed = false;
  while (t < 20) {
    const res = stepRangeBall(ball, h, RANGE_BALL_Y, gravity, acc);
    t += h;
    if (res.bounced && !landed) {
      landed = true;
      carry = Math.hypot(ball.pos.x, ball.pos.z);
    }
    if (res.stopped) break;
  }
  const total = Math.hypot(ball.pos.x, ball.pos.z);
  return { carry: landed ? carry : total, total, flightTime: t };
}
