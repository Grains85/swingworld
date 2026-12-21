import type { PathPoint, RoundShot, WorldPoint } from "./gsproParse.ts";

export type Side = "left" | "right" | "straight" | "unknown";

export type DirectionReading = {
  side: Side;
  /** Radians. Negative = left, positive = right, relative to aim. */
  direction: number;
  method: "early-path" | "start-end" | "none";
  aimDegrees: number | null;
  lateral: number | null;
  along: number | null;
  reason: string;
};

const START_TOLERANCE = 0.8;
const EARLY_ALONG_M = 8;
const STRAIGHT_DEG = 3.5;
const MIN_ALONG_M = 0.12;

/**
 * Early ball path relative to GSPro's TargetDirection.
 *
 * Unity is left-handed with +y up. Facing +z, world +x is right — the same
 * convention CaddieJ uses when it draws a putt sideways as `dx * fz - dz * fx`.
 * TargetDirection is treated as degrees from +z. That unit is assumed, not
 * verified on this machine.
 */
export function readDirection(shot: RoundShot): DirectionReading {
  const start = shot.ballStart ?? shot.startingPos;
  const aim = shot.targetDirection;
  if (aim === null) return unknown("saknar siktriktning");
  if (!start) {
    return unknown("saknar startposition");
  }

  const early = earlyPoint(shot.path, start);
  if (early) {
    return classify(start, early, aim, "early-path");
  }

  if (shot.endingPos) {
    return classify(start, shot.endingPos, aim, "start-end");
  }
  return unknown("ingen tidig bana och ingen slutposition");
}

export function sideFromDirection(direction: number, straightDeg = STRAIGHT_DEG): Side {
  const deg = (direction * 180) / Math.PI;
  if (Math.abs(deg) < straightDeg) return "straight";
  return deg < 0 ? "left" : "right";
}

function earlyPoint(path: PathPoint[], start: WorldPoint): PathPoint | null {
  if (path.length < 2) return null;
  const first = path[0];
  if (!first || planDistance(first, start) > START_TOLERANCE) {
    // Tail-only buffers do not contain the launch. Do not invent an early path.
    return null;
  }
  let chosen: PathPoint | null = null;
  for (const sample of path) {
    const along = planDistance(sample, start);
    if (along >= MIN_ALONG_M) chosen = sample;
    if (along >= EARLY_ALONG_M) break;
  }
  return chosen;
}

function classify(
  start: WorldPoint,
  point: WorldPoint,
  aimDegrees: number | null,
  method: DirectionReading["method"],
): DirectionReading {
  const dx = point.x - start.x;
  const dz = point.z - start.z;
  const aim = ((aimDegrees ?? 0) * Math.PI) / 180;
  const fx = Math.sin(aim);
  const fz = Math.cos(aim);
  const along = dx * fx + dz * fz;
  const lateral = dx * fz - dz * fx;
  if (along < MIN_ALONG_M && Math.hypot(dx, dz) < MIN_ALONG_M) {
    return {
      side: "unknown",
      direction: 0,
      method,
      aimDegrees,
      lateral,
      along,
      reason: "bollen rörde sig knappt framåt",
    };
  }
  const direction = Math.atan2(lateral, Math.max(along, 1e-6));
  return {
    side: sideFromDirection(direction),
    direction,
    method,
    aimDegrees,
    lateral,
    along,
    reason: method === "early-path" ? "tidig bana relativt sikte" : "start till slut relativt sikte",
  };
}

function planDistance(a: WorldPoint, b: WorldPoint): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

function unknown(reason: string): DirectionReading {
  return {
    side: "unknown",
    direction: 0,
    method: "none",
    aimDegrees: null,
    lateral: null,
    along: null,
    reason,
  };
}

export function speedFromShot(shot: RoundShot): number {
  const raw = shot.ballSpeed ?? 0;
  // BallSpeed is metres per second in CaddieJ's hardware check (~32.8 m/s → 118 km/h).
  const normalized = Math.min(1, Math.max(0.12, raw / 70));
  if ((shot.totalDistance ?? 99) < 12) return Math.min(normalized, 0.28);
  return normalized;
}
