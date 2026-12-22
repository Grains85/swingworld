/** Parse GSPro Player.log launch lines. These appear when the ball is struck, not when it stops. */

export type LaunchLogShot = {
  shotId: string;
  /** Raw GSPro id field (may reset across rounds/sessions). */
  rawId: string;
  /** GSPro LaunchExt `sp` is miles per hour. */
  ballSpeedMph: number;
  launchAngleDeg: number;
  /** Horizontal launch, degrees. Negative = left. */
  azimuthDeg: number;
  totalSpinRpm: number | null;
  spinAxisDeg: number | null;
};

export const MPH_TO_MS = 0.44704;

function parseNum(raw: string | undefined): number {
  if (!raw) return Number.NaN;
  return Number(raw.replace(",", "."));
}

function readField(body: string, key: string): string | undefined {
  const re = new RegExp(`(?:^|[,;\\s])${key}\\s+(-?\\d+(?:[.,]\\d+)?)`, "i");
  const m = re.exec(body);
  return m?.[1];
}

export function launchFromPlayerLogLine(line: string): LaunchLogShot | null {
  const idx = line.search(/LaunchExt\s+Vars:/i);
  if (idx === -1) return null;
  const body = line.slice(idx).replace(/^LaunchExt\s+Vars:\s*/i, "");

  const ballSpeedMph = parseNum(readField(body, "sp"));
  const launchAngleDeg = parseNum(readField(body, "el"));
  const azimuthDeg = parseNum(readField(body, "az"));
  if (![ballSpeedMph, launchAngleDeg, azimuthDeg].every(Number.isFinite)) return null;

  const totalSpinRpm = parseNum(readField(body, "ts"));
  const spinAxisDeg = parseNum(readField(body, "sa"));
  const rawIdMatch = /(?:^|[,\s;])id\s+([A-Za-z0-9_-]+)/i.exec(body);
  const rawId = rawIdMatch?.[1] ?? "0";

  return {
    shotId: `launch-${rawId}`,
    rawId,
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
