function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

export type PathSample = { time: number; x: number; y: number; z: number };

export type LaunchConditions = {
  ballSpeedMs: number;
  launchAngle: number;
  direction: number;
  backspinRpm: number;
  sidespinRpm: number;
};

export type LaunchSource = {
  speed: number;
  direction: number;
  loft: number;
  ballSpeedMs?: number;
  launchAngle?: number;
  backspinRpm?: number;
  sidespinRpm?: number;
};

export function launchFromShot(shot: LaunchSource): LaunchConditions {
  const ballSpeedMs = shot.ballSpeedMs ?? mappedBallSpeed(shot.speed);
  const launchAngle = shot.launchAngle ?? mappedLaunchAngle(shot.speed, shot.loft);
  return {
    ballSpeedMs: clamp(ballSpeedMs, 0.4, 90),
    launchAngle: clamp(launchAngle, 0, 0.7),
    direction: clamp(shot.direction, -1.1, 1.1),
    backspinRpm: shot.backspinRpm ?? estimatedBackspin(ballSpeedMs, launchAngle),
    sidespinRpm: shot.sidespinRpm ?? 0,
  };
}

export function launchFromPath(
  path: PathSample[],
  ballSpeedMs: number,
  direction: number,
  extras?: { launchAngle?: number | null; backspinRpm?: number | null; sidespinRpm?: number | null; totalDistance?: number | null },
): LaunchConditions {
  const launchAngle = extras?.launchAngle ?? angleFromPath(path) ?? fallbackAngle(ballSpeedMs, extras?.totalDistance);
  return launchFromShot({
    speed: clamp01(ballSpeedMs / 70),
    direction,
    loft: clamp01(launchAngle / 0.45),
    ballSpeedMs,
    launchAngle,
    backspinRpm: extras?.backspinRpm ?? undefined,
    sidespinRpm: extras?.sidespinRpm ?? undefined,
  });
}

export function angleFromPath(path: PathSample[]): number | null {
  if (path.length < 2) return null;
  const start = path[0];
  if (!start) return null;
  for (const point of path) {
    const dx = point.x - start.x;
    const dy = point.y - start.y;
    const dz = point.z - start.z;
    const horiz = Math.hypot(dx, dz);
    if (horiz < 0.08 && Math.abs(dy) < 0.02) continue;
    return clamp(Math.atan2(dy, Math.max(horiz, 1e-6)), 0, 0.7);
  }
  return null;
}

function mappedBallSpeed(speed: number): number {
  return 5.5 + clamp01(speed) * 52;
}

function mappedLaunchAngle(speed: number, loft: number): number {
  if (speed < 0.22) return 0.02 + clamp01(loft) * 0.04;
  return 0.05 + clamp01(loft) * 0.38;
}

function fallbackAngle(ballSpeedMs: number, totalDistance?: number | null): number {
  if ((totalDistance ?? 99) < 12 || ballSpeedMs < 9) return 0.04;
  if (ballSpeedMs < 28) return 0.18;
  return 0.22;
}

function estimatedBackspin(ballSpeedMs: number, launchAngle: number): number {
  if (ballSpeedMs < 8 && launchAngle < 0.06) return 350;
  return clamp(900 + launchAngle * 8200, 700, 9500);
}
