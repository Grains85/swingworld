// Skogspromenad med häst: winding sunlit forest trail geometry, rolling woodland hills, and brook valleys.
import { FOREST_STRETCHES, WALK_STOPS, firstWalkStopOf } from "./story";

/** Metres between consecutive stops along -Z. */
export const LEG = 18;
/** Distance ahead of a stop where the interactive prop / shot target sits. */
export const AHEAD = 10.5;
export const TRAIL_START = 36;
export const TRAIL_END = -(WALK_STOPS.length * LEG + 52);

export const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export const stopZ = (n: number): number => -n * LEG;

/** Winding forest footpath X position at world Z. */
export function pathX(z: number): number {
  return Math.sin(z * 0.031) * 6.8 + Math.sin(z * 0.013 + 1.1) * 4.2;
}

/** Derivative dX/dZ of the path for orienting the horse, bridges, and arches. */
export function pathSlopeX(z: number): number {
  return Math.cos(z * 0.031) * 6.8 * 0.031 + Math.cos(z * 0.013 + 1.1) * 4.2 * 0.013;
}

/** Yaw angle facing forward (-Z) along the curving path. */
export function pathYaw(z: number): number {
  return Math.atan2(-pathSlopeX(z), -1);
}

/** Stream crossing Z coordinates (for bridge stops). */
export const BRIDGE_ZS: readonly number[] = WALK_STOPS
  .filter((s) => s.kind === "bridge")
  .map((s) => stopZ(s.n) - 4.8);

/** Brook-cove Z coordinates (for drinking stops). */
export const DRINK_ZS: readonly number[] = WALK_STOPS
  .filter((s) => s.kind === "drink")
  .map((s) => stopZ(s.n));

/** Which forest stretch index a world Z belongs to. */
export function stretchAt(z: number): number {
  for (let i = FOREST_STRETCHES.length - 1; i >= 0; i--) {
    if (z <= stopZ(firstWalkStopOf(i)) + LEG * 0.5) return i;
  }
  return 0;
}

/** Fractional stretch blend for smooth ground/sky palette transitions. */
export function stretchBlend(z: number): { a: number; b: number; t: number } {
  let a = 0;
  for (let i = FOREST_STRETCHES.length - 1; i >= 0; i--) {
    const border = stopZ(firstWalkStopOf(i)) + LEG * 0.5;
    if (z <= border) {
      a = i;
      break;
    }
  }
  const next = Math.min(FOREST_STRETCHES.length - 1, a + 1);
  if (next === a) return { a, b: a, t: 0 };
  const borderNext = stopZ(firstWalkStopOf(next)) + LEG * 0.5;
  const t = smooth(borderNext + LEG * 1.4, borderNext - LEG * 0.6, z);
  return { a, b: next, t };
}

/** Height of the footpath centerline at world Z. */
export function pathY(z: number): number {
  const gentleRoll = Math.sin(z * 0.022) * 0.85 + Math.cos(z * 0.048) * 0.3;
  // Slightly level out at the start and finale paddocks
  const startFlat = 1 - smooth(8, -14, z);
  const endZ = stopZ(WALK_STRETCHES_END);
  const endFlat = smooth(endZ + 18, endZ - 6, z);
  let y = gentleRoll * (1 - Math.max(startFlat, endFlat) * 0.75);
  // Subtle dip near bridge crossings so the arched wooden bridge rises cleanly over the brook
  for (const bz of BRIDGE_ZS) {
    const d = Math.abs(z - bz);
    if (d < 9) y -= (1 - smooth(2.5, 9, d)) * 0.35;
  }
  return y;
}

const WALK_STRETCHES_END = WALK_STOPS.length - 1;

/** Ground elevation at any world (x, z): flat footpath in the center, rolling forest banks on both sides, creek beds under bridges & drink coves. */
export function groundY(x: number, z: number): number {
  const cx = pathX(z);
  const side = Math.abs(x - cx);
  const base = pathY(z);
  // Soft rolling woodland hills rising away from the path
  const bank = smooth(2.6, 13.5, side) * (1.8 + Math.sin(z * 0.055 + x * 0.08) * 0.9 + Math.cos(z * 0.03 - x * 0.06) * 0.65);
  const farHill = smooth(13, 38, side) * (4.2 + Math.sin(z * 0.035 + x * 0.05) * 2.1);
  let y = base + bank + farHill;

  // Carve stream bed across the trail at bridge stops
  for (const bz of BRIDGE_ZS) {
    const dz = Math.abs(z - bz);
    if (dz < 5.5) {
      const cut = 1 - smooth(1.6, 5.5, dz);
      y = Math.min(y, base - 0.85 * cut + smooth(18, 34, side) * 2.0);
    }
  }

  // Carve a gentle brook cove on the right (+X) side of drink stops
  for (const dz0 of DRINK_ZS) {
    const dz = z - (dz0 - 1.2);
    const dx = x - (cx + 4.4);
    const dist = Math.hypot(dx * 0.85, dz * 0.9);
    if (dist < 6.5) {
      const cut = 1 - smooth(2.2, 6.5, dist);
      y -= cut * 0.88;
    }
  }

  return y;
}

