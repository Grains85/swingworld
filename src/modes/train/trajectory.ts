import { Vector3 } from "three";
import { type LaunchConditions } from "../../physics/launch";
import { createBallState, stepBall } from "../../physics/golfBall";
import { planToRest } from "../../physics/clickShot";

export function trajectory(
  shot: LaunchConditions,
  origin: Vector3,
  measured?: number,
  junior = false,
) {
  const ball = createBallState(
    { x: 0, y: 0, z: 0 },
    shot.ballSpeedMs,
    shot.launchAngle,
    shot.direction,
    shot.backspinRpm,
    shot.sidespinRpm,
  );
  const points = [new Vector3()];
  let extent = 0;
  // Scale the entire flight rather than changing drag and spin at launch.
  for (let i = 0; i < 3600; i++) {
    const { stopped } = stepBall(ball, 1 / 120, 0);
    const p = new Vector3().copy(ball.pos).multiplyScalar(10);
    extent = Math.max(extent, p.length());
    points.push(p);
    if (stopped) break;
  }
  // Reserve runway for drives. Use the same scale on all axes, including spin curvature.
  const last = points.at(-1)!;
  const calculated = Math.hypot(last.x, last.z) / 10;
  const distance = measured ?? calculated;
  const gameDistance = distance * 10;
  const natural = Math.min(
    gameDistance,
    4.5 * Math.sqrt(distance) + 0.05 * distance,
  );
  // Keep the measured stats and direction. Lift short shots into the first
  // ranks, taper the boost away and leave room behind the last robot.
  const reach = junior ? Math.min(85, natural + Math.min(natural * 2, 15) *
    (1 - Math.min(1, natural / 50)) ** 2) : natural;
  const scale = Math.min(
    reach / Math.max(0.00001, calculated * 10),
    100 / Math.max(0.001, extent),
  );
  // Preserve time between samples, including the deceleration after landing.
  const path: Vector3[] = [];
  const samples = Math.min(480, points.length - 1);
  for (let i = 0; i <= samples; i++) {
    const t = (i * (points.length - 1)) / samples;
    const k = Math.floor(t);
    const point = points[k]
      .clone()
      .lerp(points[Math.min(k + 1, points.length - 1)], t - k);
    point.multiplyScalar(scale);
    if (junior) point.y *= .68;
    path.push(point.add(origin));
  }
  const duration = Math.min(
    7,
    Math.max(1.2, Math.sqrt(gameDistance) * 0.4, (points.length - 1) / 120),
  );
  const peak = Math.max(...path.map((p) => p.y - origin.y));
  const profile = profileOf(path, origin, Math.max(0.001, extent * scale), peak);
  // The decorative tee raises the ball above the rails at address.
  const teeHeight = Math.max(0, origin.y - 0.48);
  for (const p of path)
    p.y -= teeHeight * Math.min(1, p.distanceTo(origin) / 1.8);
  return {
    path,
    duration,
    stats: {
      distance,
      gameDistance,
      measured: measured !== undefined,
      launch: shot,
      profile,
    },
  };
}

function profileOf(path: Vector3[], origin: Vector3, width: number, peak: number): number[][] {
  return path.map((p) => [
    4 + (192 * Math.hypot(p.x - origin.x, p.z - origin.z)) / width,
    49 - (45 * (p.y - origin.y)) / Math.max(width * 0.25, peak),
  ]);
}

/** The flight of a shot played with the mouse, in the field's own metres: it comes to rest on the clicked spot. */
export function trajectoryTo(origin: Vector3, target: { x: number; y: number; z: number }): ReturnType<typeof trajectory> {
  const { ball, roll, launch } = planToRest(origin, target);
  const points = [origin.clone()];
  for (let i = 0; i < 1800; i++) {
    const step = stepBall(ball, 1 / 120, target.y);
    roll?.follow(ball, step, 1 / 120);
    points.push(new Vector3().copy(ball.pos));
    if (step.stopped) break;
  }
  const path: Vector3[] = [];
  const samples = Math.min(480, points.length - 1);
  for (let i = 0; i <= samples; i++) path.push(points[Math.round((i * (points.length - 1)) / samples)].clone());
  const distance = Math.hypot(target.x - origin.x, target.z - origin.z);
  const peak = Math.max(0.001, ...path.map((p) => p.y - origin.y));
  return {
    path,
    duration: Math.min(7, Math.max(1.2, (points.length - 1) / 120)),
    stats: {
      distance: distance / 10,
      gameDistance: distance,
      measured: false,
      launch,
      profile: profileOf(path, origin, Math.max(0.001, distance), peak),
    },
  };
}
