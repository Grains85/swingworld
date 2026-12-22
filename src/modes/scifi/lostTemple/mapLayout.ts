import * as THREE from "three";

export const MAP_HALF_SIZE = 140; // 280 m x 280 m playable Lost Temple
export const BASE_ELEVATION = 5.0;
export const TEMPLE_ELEVATION = 3.2;
export const ISLAND_ELEVATION = 4.4;

export type BaseId = "south" | "north" | "west" | "east" | "center";

export type BaseSite = {
  id: BaseId;
  nameSv: string;
  nameEn: string;
  x: number;
  z: number;
  naturalX: number;
  naturalZ: number;
  rampX: number;
  rampZ: number;
  elevation: number;
  initialOwner: "terran" | "zerg" | "neutral";
  maxHp: number;
};

/**
 * Canonical StarCraft: Brood War "Lost Temple" 4-base layout scaled for golf simulator shots (~280m x 280m):
 * - 6 o'clock (South): Player Terran Main Base (0, +102) -> Natural (0, +52) [50 m]
 * - Center: Elevated Lost Temple Plateau (0, 0) [102 m from South]
 * - 9 o'clock (West): Zerg Expansion (-102, 0) -> Natural (-52, 0) [144 m from South]
 * - 3 o'clock (East): Zerg Expansion (+102, 0) -> Natural (+52, 0) [144 m from South]
 * - 12 o'clock (North): Zerg Hive Main Base (0, -102) -> Natural (0, -52) [204 m from South]
 */
export const LOST_TEMPLE_BASES: Record<BaseId, BaseSite> = {
  south: {
    id: "south",
    nameSv: "Södra basen (6)",
    nameEn: "South Base (6)",
    x: 0,
    z: 102,
    naturalX: 0,
    naturalZ: 52,
    rampX: 0,
    rampZ: 72,
    elevation: BASE_ELEVATION,
    initialOwner: "terran",
    maxHp: 500,
  },
  center: {
    id: "center",
    nameSv: "Mittemplet",
    nameEn: "Central Temple",
    x: 0,
    z: 0,
    naturalX: 0,
    naturalZ: 0,
    rampX: 0,
    rampZ: 24,
    elevation: TEMPLE_ELEVATION,
    initialOwner: "neutral",
    maxHp: 0,
  },
  west: {
    id: "west",
    nameSv: "Västra basen (9)",
    nameEn: "West Base (9)",
    x: -102,
    z: 0,
    naturalX: -52,
    naturalZ: 0,
    rampX: -72,
    rampZ: 0,
    elevation: BASE_ELEVATION,
    initialOwner: "zerg",
    maxHp: 320,
  },
  east: {
    id: "east",
    nameSv: "Östra basen (3)",
    nameEn: "East Base (3)",
    x: 102,
    z: 0,
    naturalX: 52,
    naturalZ: 0,
    rampX: 72,
    rampZ: 0,
    elevation: BASE_ELEVATION,
    initialOwner: "zerg",
    maxHp: 320,
  },
  north: {
    id: "north",
    nameSv: "Norra Hiven (12)",
    nameEn: "North Hive (12)",
    x: 0,
    z: -102,
    naturalX: 0,
    naturalZ: -52,
    rampX: 0,
    rampZ: -72,
    elevation: BASE_ELEVATION,
    initialOwner: "zerg",
    maxHp: 480,
  },
};

export const CORNER_ISLANDS: ReadonlyArray<{ x: number; z: number; radius: number }> = [
  { x: -104, z: -104, radius: 22 },
  { x: 104, z: -104, radius: 22 },
  { x: -104, z: 104, radius: 22 },
  { x: 104, z: 104, radius: 22 },
];

export const RANGE_TEE_POS = new THREE.Vector3(0, BASE_ELEVATION, 102);
export const RANGE_DISTANCE_MARKERS = [50, 100, 150, 200] as const;

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Evaluates one of the 4 clock-position elevated main bases + its inward-facing ramp.
 * localAlong > 0 is outward toward the map edge (base center at localAlong = 102);
 * localAcross is perpendicular to the ramp axis.
 */
function basePlateauHeight(localAlong: number, localAcross: number): number {
  // Base plateau sits around along in [80..124], |across| <= 26
  const inMainAcross = 1 - smoothstep(23, 30, Math.abs(localAcross));
  const inMainAlong = smoothstep(76, 84, localAlong) * (1 - smoothstep(122, 132, localAlong));
  const plateau = inMainAcross * inMainAlong * BASE_ELEVATION;

  // Narrow Brood War chokepoint ramp: along from 62 (low) -> 80 (high), |across| <= 8.5
  const inRampAcross = 1 - smoothstep(7.2, 11.0, Math.abs(localAcross));
  const rampSlope = smoothstep(61, 80, localAlong) * (1 - smoothstep(82, 86, localAlong));
  const ramp = inRampAcross * rampSlope * BASE_ELEVATION;

  return Math.max(plateau, ramp);
}

/**
 * Deterministic 280m x 280m Lost Temple heightfield:
 * - 4 elevated clock-position bases (6, 12, 9, 3 o'clock) at y = 5.0 m with inward ramps
 * - Central elevated Lost Temple plateau at (0, 0), y = 3.2 m with 4 symmetrical ramps (N/S/E/W)
 * - 4 corner mineral cliff islands at (±104, ±104), y = 4.4 m
 * - Gentle mossy jungle basin (~0..0.45 m) in the corridors & natural expansions
 * - Outer jungle canyon rim beyond |x|,|z| > 128
 */
export function getLostTempleMapHeight(x: number, z: number): number {
  // 4 elevated main bases + inward ramps
  const hSouth = basePlateauHeight(z, x);
  const hNorth = basePlateauHeight(-z, x);
  const hEast = basePlateauHeight(x, z);
  const hWest = basePlateauHeight(-x, z);
  let h = Math.max(hSouth, hNorth, hEast, hWest);

  // Central elevated Lost Temple plateau (radius ~21 m) + 4 cardinal ramps (radius 21..33 m)
  const rCenter = Math.hypot(x, z);
  const templeCore = (1 - smoothstep(19, 25, rCenter)) * TEMPLE_ELEVATION;
  const onNSRamp = 1 - smoothstep(6.0, 9.2, Math.abs(x));
  const onEWRamp = 1 - smoothstep(6.0, 9.2, Math.abs(z));
  const cardinalRampMask = Math.max(onNSRamp, onEWRamp);
  const templeRamp = (1 - smoothstep(20, 34, rCenter)) * cardinalRampMask * TEMPLE_ELEVATION;
  h = Math.max(h, templeCore, templeRamp);

  // 4 Corner mineral islands
  for (let i = 0; i < CORNER_ISLANDS.length; i++) {
    const isl = CORNER_ISLANDS[i];
    const d = Math.hypot(x - isl.x, z - isl.z);
    const ih = (1 - smoothstep(isl.radius - 4, isl.radius + 4, d)) * ISLAND_ELEVATION;
    if (ih > h) h = ih;
  }

  // Subtle organic jungle floor undulation in the low basin
  const basinFactor = 1 - smoothstep(0.2, 1.5, h);
  const undulation = (Math.sin(x * 0.055) * Math.cos(z * 0.055) * 0.22 + 0.18) * basinFactor;

  // Outer canyon rim beyond playable edges
  const edge = Math.max(Math.abs(x), Math.abs(z));
  const rim = smoothstep(126, 146, edge) * 9.5;

  return Math.max(0, h + undulation + rim);
}

/**
 * Returns true if (x, z) is on walkable/deployable ground (not deep inside a corner island or outside canyon walls).
 */
export function isPlayableGround(x: number, z: number): boolean {
  if (Math.abs(x) > 120 || Math.abs(z) > 120) return false;
  for (let i = 0; i < CORNER_ISLANDS.length; i++) {
    const isl = CORNER_ISLANDS[i];
    if (Math.hypot(x - isl.x, z - isl.z) < isl.radius + 3) return false;
  }
  return true;
}

/**
 * Clamps an arbitrary world point inside the playable Lost Temple battlefield.
 */
export function clampToPlayableMap(x: number, z: number): { x: number; z: number } {
  const cx = clamp(x, -118, 118);
  const cz = clamp(z, -118, 118);
  return { x: cx, z: cz };
}

