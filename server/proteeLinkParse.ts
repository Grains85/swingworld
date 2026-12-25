/** Map ProTee Link SDK ball/club frames onto Swingworld shot units. */

export type ProteeLinkBall = {
  shotNumber: number;
  ballSpeedMs: number;
  launchDirectionDeg: number;
  launchAngleDeg: number;
  totalSpinRpm: number | null;
  spinAxisDeg: number | null;
  backSpinRpm: number | null;
  sideSpinRpm: number | null;
};

export type ProteeLinkClub = {
  shotNumber: number;
  clubSpeedMs: number | null;
  faceAngleDeg: number | null;
  swingPathDeg: number | null;
  attackAngleDeg: number | null;
};

export type ProteeLinkShot = {
  shotNumber: number;
  deviceId: string;
  ballSpeedMs: number;
  ballSpeedMph: number;
  vlaDeg: number;
  hlaDeg: number;
  totalSpinRpm: number | null;
  spinAxisDeg: number | null;
  backSpinRpm: number | null;
  sideSpinRpm: number | null;
  clubSpeedMph: number | null;
  clubPathDeg: number | null;
  faceAngleDeg: number | null;
  attackAngleDeg: number | null;
};

const MS_TO_MPH = 2.2369362920544;

function finite(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function parseProteeLinkBall(raw: Record<string, unknown>): ProteeLinkBall | null {
  const ballSpeedMs = finite(raw.ballSpeedMs);
  const launchAngleDeg = finite(raw.launchAngleDeg);
  const launchDirectionDeg = finite(raw.launchDirectionDeg);
  if (ballSpeedMs === null || launchAngleDeg === null || launchDirectionDeg === null) return null;
  if (ballSpeedMs <= 0) return null;
  return {
    shotNumber: finite(raw.shotNumber) ?? 0,
    ballSpeedMs,
    launchDirectionDeg,
    launchAngleDeg,
    totalSpinRpm: finite(raw.totalSpinRpm),
    spinAxisDeg: finite(raw.spinAxisDeg),
    backSpinRpm: finite(raw.backSpinRpm),
    sideSpinRpm: finite(raw.sideSpinRpm),
  };
}

export function parseProteeLinkClub(raw: Record<string, unknown>): ProteeLinkClub | null {
  const shotNumber = finite(raw.shotNumber);
  if (shotNumber === null) return null;
  return {
    shotNumber,
    clubSpeedMs: finite(raw.clubSpeedMs),
    faceAngleDeg: finite(raw.faceAngleDeg),
    swingPathDeg: finite(raw.swingPathDeg),
    attackAngleDeg: finite(raw.attackAngleDeg),
  };
}

export function proteeLinkShotFromBall(ball: ProteeLinkBall, club?: ProteeLinkClub | null): ProteeLinkShot {
  const clubSpeedMs = club?.clubSpeedMs ?? null;
  return {
    shotNumber: ball.shotNumber,
    deviceId: "ProTee VX",
    ballSpeedMs: ball.ballSpeedMs,
    ballSpeedMph: ball.ballSpeedMs * MS_TO_MPH,
    vlaDeg: ball.launchAngleDeg,
    hlaDeg: ball.launchDirectionDeg,
    totalSpinRpm: ball.totalSpinRpm,
    spinAxisDeg: ball.spinAxisDeg,
    backSpinRpm: ball.backSpinRpm,
    sideSpinRpm: ball.sideSpinRpm,
    clubSpeedMph: clubSpeedMs === null ? null : clubSpeedMs * MS_TO_MPH,
    clubPathDeg: club?.swingPathDeg ?? null,
    faceAngleDeg: club?.faceAngleDeg ?? null,
    attackAngleDeg: club?.attackAngleDeg ?? null,
  };
}

export function proteeLinkStatusReady(raw: Record<string, unknown>): boolean {
  if (raw.ready === true) return true;
  const text = typeof raw.raw === "string" ? raw.raw : "";
  if (/finding ball|not ready/i.test(text)) return false;
  return /ready for shot/i.test(text) || /"launchMonitorIsReadyForShot"\s*:\s*true/i.test(text);
}

export function proteeLinkStatusConnected(raw: Record<string, unknown>): boolean {
  if (raw.connected === true) return true;
  if (raw.connected === false) return false;
  const text = typeof raw.raw === "string" ? raw.raw : "";
  if (/disconnected|waiting for connection|validating/i.test(text)) return false;
  return /\bconnected\b/i.test(text);
}
