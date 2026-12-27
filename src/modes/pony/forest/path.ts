// Skogspromenad med häst: 7-biome winding trail geometry with swamp basin, steep +32m mountain climb, snowy pass, and valley descent.
import { FOREST_STRETCHES, WALK_STOPS, firstWalkStopOf, type BiomeId } from "./story";

export const LEG = 18;
export const AHEAD = 10.5;
export const TRAIL_START = 36;
export const TRAIL_END = -(WALK_STOPS.length * LEG + 56);

export const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export const stopZ = (n: number): number => -n * LEG;

const idxOfBiome = (id: BiomeId): number => FOREST_STRETCHES.findIndex((s) => s.id === id);

export const SWAMP_START_Z = stopZ(firstWalkStopOf(idxOfBiome("swamp"))) + LEG * 0.45;
export const SWAMP_END_Z = stopZ(firstWalkStopOf(idxOfBiome("mountain"))) + LEG * 0.55;
export const MTN_START_Z = stopZ(firstWalkStopOf(idxOfBiome("mountain"))) + LEG * 0.4;
export const MTN_END_Z = stopZ(firstWalkStopOf(idxOfBiome("snow"))) + LEG * 0.4;
export const SNOW_START_Z = MTN_END_Z;
export const SNOW_END_Z = stopZ(firstWalkStopOf(idxOfBiome("valley"))) + LEG * 0.4;
export const VALLEY_END_Z = stopZ(WALK_STOPS.length - 1);

export const SWAMP_WATER_Y = -1.65;

/** Winding footpath X position, with dramatic mountain switchbacks in the mountain biome. */
export function pathX(z: number): number {
  const base = Math.sin(z * 0.028) * 6.5 + Math.sin(z * 0.012 + 1.1) * 4.0;
  // Stronger switchback S-curves during the steep mountain climb
  const mtnAmt = smooth(MTN_START_Z + 12, MTN_START_Z - 14, z) * (1 - smooth(MTN_END_Z + 10, MTN_END_Z - 14, z));
  const switchback = Math.sin(z * 0.048) * 7.5 * mtnAmt;
  return base + switchback;
}

export function pathSlopeX(z: number): number {
  const eps = 0.25;
  return (pathX(z + eps) - pathX(z - eps)) / (2 * eps);
}

export function pathYaw(z: number): number {
  return Math.atan2(-pathSlopeX(z), -1);
}

export const BRIDGE_ZS: readonly number[] = WALK_STOPS
  .filter((s) => s.kind === "bridge")
  .map((s) => stopZ(s.n) - 4.8);

export const DRINK_ZS: readonly number[] = WALK_STOPS
  .filter((s) => s.kind === "drink")
  .map((s) => stopZ(s.n));

export function stretchAt(z: number): number {
  for (let i = FOREST_STRETCHES.length - 1; i >= 0; i--) {
    if (z <= stopZ(firstWalkStopOf(i)) + LEG * 0.5) return i;
  }
  return 0;
}

export function biomeAt(z: number): BiomeId {
  return FOREST_STRETCHES[stretchAt(z)].id;
}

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
  const t = smooth(borderNext + LEG * 1.3, borderNext - LEG * 0.6, z);
  return { a, b: next, t };
}

/**
 * Trail centerline elevation:
 * - Birch / Brook / Dark Forest: gentle rolling woodland (0..2 m)
 * - Swamp: flat raised boardwalk over marshland (-1.15 m, water at -1.65 m)
 * - Mountain Climb: dramatic +32 m uphill climb (-1.15 m -> +31.5 m)!
 * - Snowy Alpine Pass: high snowy mountain pass (+31.5 m..+34.5 m)
 * - Golden Valley: sweeping scenic downhill descent (+32 m -> +3.0 m)
 */
export function pathY(z: number): number {
  const gentleRoll = Math.sin(z * 0.022) * 0.8 + Math.cos(z * 0.045) * 0.28;
  const startFlat = 1 - smooth(8, -14, z);

  // Dip smoothly down into the flat swamp boardwalk basin
  const inSwamp = smooth(SWAMP_START_Z + 18, SWAMP_START_Z - 8, z) * (1 - smooth(SWAMP_END_Z + 8, SWAMP_END_Z - 18, z));
  let y = gentleRoll * (1 - startFlat * 0.75) * (1 - inSwamp) + -1.15 * inSwamp;

  // Dramatic steep uphill mountain climb (+32.5 m!)
  const climb = smooth(MTN_START_Z + 4, MTN_END_Z + 6, z);
  // Sweeping scenic descent back down into the Golden Valley
  const descend = smooth(SNOW_END_Z + 6, VALLEY_END_Z + 24, z);
  const mountainHeight = 32.5 * climb - 29.5 * descend;
  // Extra alpine crest swell on the snowy pass
  const passSwell = smooth(SNOW_START_Z + 8, SNOW_START_Z - 26, z) * (1 - smooth(SNOW_END_Z + 26, SNOW_END_Z - 8, z)) * 2.4;

  y += mountainHeight + passSwell;

  // Subtle dip under bridge crossings outside the swamp (swamp bridges sit on the boardwalk)
  if (inSwamp < 0.5) {
    for (const bz of BRIDGE_ZS) {
      const d = Math.abs(z - bz);
      if (d < 8.5) y -= (1 - smooth(2.5, 8.5, d)) * 0.35;
    }
  }
  return y;
}

/** Ground elevation at any world (x, z), shaped dramatically per biome. */
export function groundY(x: number, z: number): number {
  const cx = pathX(z);
  const dx = x - cx;
  const side = Math.abs(dx);
  const base = pathY(z);

  // Swamp basin: ground drops below SWAMP_WATER_Y right beside the raised boardwalk so marsh water surrounds it!
  const inSwamp = smooth(SWAMP_START_Z + 10, SWAMP_START_Z - 6, z) * (1 - smooth(SWAMP_END_Z + 6, SWAMP_END_Z - 10, z));
  if (inSwamp > 0.01) {
    const marshBed = SWAMP_WATER_Y - 0.65 + smooth(18, 42, side) * 4.5 + Math.sin(x * 0.14 + z * 0.12) * 0.35;
    const normalGround = base + smooth(2.6, 13.5, side) * (1.8 + Math.sin(z * 0.055 + x * 0.08) * 0.85);
    const mixed = normalGround * (1 - inSwamp) + marshBed * inSwamp;
    // Keep narrow boardwalk corridor at deck height so feet/groundY queries on the path stay on the planks
    if (side < 2.2) return base;
    return mixed;
  }

  // Mountain biome: towering rocky cliff wall on the left (-X), dramatic drop-off + ridges on the right (+X)!
  const inMtn = smooth(MTN_START_Z + 12, MTN_START_Z - 10, z) * (1 - smooth(SNOW_END_Z + 10, SNOW_END_Z - 18, z));
  const bank = smooth(2.6, 13.5, side) * (1.9 + Math.sin(z * 0.055 + x * 0.08) * 0.9 + Math.cos(z * 0.03 - x * 0.06) * 0.65);
  const farHill = smooth(13, 38, side) * (4.4 + Math.sin(z * 0.035 + x * 0.05) * 2.2);
  let y = base + bank + farHill;

  if (inMtn > 0.01) {
    const cliffL = dx < -3.2 ? smooth(3.2, 18, -dx) * (9.5 + Math.sin(z * 0.09) * 2.8) : 0;
    const slopeR = dx > 3.5 ? smooth(3.5, 22, dx) * (4.5 + Math.cos(z * 0.07) * 2.0) : 0;
    y += (cliffL + slopeR) * inMtn;
  }

  // Stream beds under bridges
  for (const bz of BRIDGE_ZS) {
    const dz = Math.abs(z - bz);
    if (dz < 5.5) {
      const cut = 1 - smooth(1.6, 5.5, dz);
      y = Math.min(y, base - 0.85 * cut + smooth(18, 34, side) * 2.0);
    }
  }

  // Brook coves beside drink stops
  for (const dz0 of DRINK_ZS) {
    const dz = z - (dz0 - 1.2);
    const cdx = x - (cx + 4.4);
    const dist = Math.hypot(cdx * 0.85, dz * 0.9);
    if (dist < 6.5) {
      const cut = 1 - smooth(2.2, 6.5, dist);
      y -= cut * 0.88;
    }
  }

  return y;
}

