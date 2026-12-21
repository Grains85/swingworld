/** Parse GSPro currentRound.dat. UTF-8 JSON despite the extension. */

export type WorldPoint = { x: number; y: number; z: number };
export type PathPoint = { time: number; x: number; y: number; z: number };

export type RoundShot = {
  shotId: string;
  ballSpeed: number | null;
  totalDistance: number | null;
  startingPos: WorldPoint | null;
  endingPos: WorldPoint | null;
  ballStart: WorldPoint | null;
  targetDirection: number | null;
  path: PathPoint[];
  /** Vertical launch angle in degrees, when GSPro sends it. */
  launchAngleDeg: number | null;
  backspinRpm: number | null;
  sidespinRpm: number | null;
};

export function parseRoundDocument(text: string): RoundShot[] | null {
  let payload: unknown;
  try {
    payload = JSON.parse(text);
  } catch {
    return null;
  }
  if (!Array.isArray(payload)) return null;
  const shots: RoundShot[] = [];
  for (const item of payload) {
    if (!item || typeof item !== "object") continue;
    const parsed = shotFromItem(item as Record<string, unknown>);
    if (parsed) shots.push(parsed);
  }
  return shots;
}

function shotFromItem(item: Record<string, unknown>): RoundShot | null {
  const shotId = asId(item.ShotID);
  if (!shotId) return null;
  const active = asRecord(item.activeShot);
  const sd = active ? asRecord(active.sd) : null;
  return {
    shotId,
    ballSpeed: asFloat(item.BallSpeed),
    totalDistance: asFloat(item.TotalDistance),
    startingPos: point(item.StartingPOS),
    endingPos: point(item.EndingPOS),
    ballStart: sd ? point(sd.BallStartPos) : null,
    targetDirection: sd ? asFloat(sd.TargetDirection) : null,
    path: sd ? pathOf(sd.path) : [],
    launchAngleDeg: firstFloat(item.VLA, item.LaunchAngle, sd?.VLA, sd?.LaunchAngle),
    backspinRpm: firstFloat(item.BackSpin, item.Backspin, sd?.BackSpin, sd?.Backspin),
    sidespinRpm: firstFloat(item.SideSpin, item.Sidespin, sd?.SideSpin, sd?.Sidespin),
  };
}

function pathOf(value: unknown): PathPoint[] {
  if (!Array.isArray(value)) return [];
  const points: PathPoint[] = [];
  for (const item of value) {
    const rec = asRecord(item);
    if (!rec) continue;
    const time = asFloat(rec.time);
    const pos = point(rec.pos);
    if (time === null || !pos) continue;
    points.push({ time, x: pos.x, y: pos.y, z: pos.z });
  }
  return points;
}

function point(value: unknown): WorldPoint | null {
  const rec = asRecord(value);
  if (!rec) return null;
  const x = asFloat(rec.x);
  const y = asFloat(rec.y);
  const z = asFloat(rec.z);
  if (x === null || y === null || z === null) return null;
  return { x, y, z };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function asId(value: unknown): string | null {
  if (typeof value === "string") {
    const stripped = value.trim();
    return stripped || null;
  }
  if (typeof value === "number" && Number.isInteger(value)) return String(value);
  return null;
}

function asFloat(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return value;
}

function firstFloat(...values: unknown[]): number | null {
  for (const value of values) {
    const parsed = asFloat(value);
    if (parsed !== null) return parsed;
  }
  return null;
}
