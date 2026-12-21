/** Parse GSPro Player.log launch lines. These appear when the ball is struck, not when it stops. */

export type LaunchLogShot = {
  shotId: string;
  /** GSPro LaunchExt `sp` is miles per hour. */
  ballSpeedMph: number;
  launchAngleDeg: number;
  /** Horizontal launch, degrees. Negative = left. */
  azimuthDeg: number;
  totalSpinRpm: number | null;
  spinAxisDeg: number | null;
};

const LAUNCH =
  /LaunchExt Vars:\s*sp\s+(-?[\d.]+),\s*el\s+(-?[\d.]+),\s*az\s+(-?[\d.]+),\s*ts\s+(-?[\d.]+),\s*sa\s+(-?[\d.]+)(?:,\s*cy\s+-?[\d.]+)?,\s*id\s+(\d+)/i;

export const MPH_TO_MS = 0.44704;

export function launchFromPlayerLogLine(line: string): LaunchLogShot | null {
  const match = LAUNCH.exec(line);
  if (!match) return null;
  const ballSpeedMph = Number(match[1]);
  const launchAngleDeg = Number(match[2]);
  const azimuthDeg = Number(match[3]);
  const totalSpinRpm = Number(match[4]);
  const spinAxisDeg = Number(match[5]);
  const id = match[6];
  if (![ballSpeedMph, launchAngleDeg, azimuthDeg].every(Number.isFinite) || !id) return null;
  return {
    shotId: `launch-${id}`,
    ballSpeedMph,
    launchAngleDeg,
    azimuthDeg,
    totalSpinRpm: Number.isFinite(totalSpinRpm) ? totalSpinRpm : null,
    spinAxisDeg: Number.isFinite(spinAxisDeg) ? spinAxisDeg : null,
  };
}

export function mphToMs(mph: number): number {
  return mph * MPH_TO_MS;
}

export function spinFromLaunch(shot: LaunchLogShot): { backspinRpm: number | null; sidespinRpm: number | null } {
  if (shot.totalSpinRpm === null || shot.spinAxisDeg === null) {
    return { backspinRpm: shot.totalSpinRpm, sidespinRpm: null };
  }
  const axis = (shot.spinAxisDeg * Math.PI) / 180;
  return {
    backspinRpm: shot.totalSpinRpm * Math.cos(axis),
    sidespinRpm: shot.totalSpinRpm * Math.sin(axis),
  };
}
