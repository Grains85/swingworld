import { Vector3 } from "three";
import { type LaunchConditions } from "../../physics/launch";
import { createBallState, stepBall } from "../../physics/golfBall";

export function trajectory(
  shot: LaunchConditions,
  origin: Vector3,
  measured?: number,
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
  const reach = Math.min(
    gameDistance,
    4.5 * Math.sqrt(distance) + 0.05 * distance,
  );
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
    path.push(point.multiplyScalar(scale).add(origin));
  }
  const duration = Math.min(
    7,
    Math.max(1.2, Math.sqrt(gameDistance) * 0.4, (points.length - 1) / 120),
  );
  const peak = Math.max(...path.map((p) => p.y - origin.y));
  const profile = path.map((p) => {
    const x = Math.hypot(p.x - origin.x, p.z - origin.z);
    const y = p.y - origin.y;
    const width = Math.max(0.001, extent * scale);
    return [
      4 + (192 * x) / width,
      49 - (45 * y) / Math.max(width * 0.25, peak),
    ];
  });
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
