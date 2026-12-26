import * as THREE from "three";

// Kristallfronten: the lie of the land. A wide green crater with round mesas at its edge, a great crystal on
// the hill in its middle and two crystal lakes. The expedition has landed in the south; the crystal crabs have
// a nest on each of the other three mesas.

export const MAP_HALF_SIZE = 140;
export const BASE_ELEVATION = 5.0;
export const HEART_ELEVATION = 3.2;
export const WATER_LEVEL = -1.2;

export type BaseId = "south" | "north" | "west" | "east" | "center";
export type Owner = "ours" | "wild" | "neutral";

export type BaseSite = { id: BaseId; nameSv: string; nameEn: string; x: number; z: number; elevation: number; initialOwner: Owner };

export const CRYSTAL_FRONT_BASES: Record<BaseId, BaseSite> = {
  south: { id: "south", nameSv: "Landningsplatsen", nameEn: "The Landing Site", x: 0, z: 102, elevation: BASE_ELEVATION, initialOwner: "ours" },
  center: { id: "center", nameSv: "Stora kristallen", nameEn: "The Great Crystal", x: 0, z: 0, elevation: HEART_ELEVATION, initialOwner: "wild" },
  west: { id: "west", nameSv: "Ormbunkshöjden", nameEn: "Fern Heights", x: -94, z: 22, elevation: BASE_ELEVATION, initialOwner: "wild" },
  east: { id: "east", nameSv: "Solklippan", nameEn: "Sun Rock", x: 92, z: -34, elevation: BASE_ELEVATION, initialOwner: "wild" },
  north: { id: "north", nameSv: "Drottningboet", nameEn: "The Queen's Nest", x: -26, z: -102, elevation: BASE_ELEVATION, initialOwner: "wild" },
};

export const LAKES: readonly { x: number; z: number; radius: number }[] = [
  { x: 66, z: 52, radius: 23 },
  { x: -78, z: -56, radius: 21 },
  { x: 52, z: -92, radius: 15 },
];

export const RANGE_TEE_POS = new THREE.Vector3(0, BASE_ELEVATION, 102);
export const RANGE_DISTANCE_MARKERS = [50, 100, 150, 200] as const;

const MESA_RADIUS = 25;
const RAMP_HALF_WIDTH = 8;

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** A point on a base's own line towards the crater's middle: `out` metres from the base, `side` metres off the line. */
export function fromBase(id: BaseId, out: number, side = 0): [number, number] {
  const b = CRYSTAL_FRONT_BASES[id];
  const d = Math.hypot(b.x, b.z) || 1;
  const ux = -b.x / d;
  const uz = -b.z / d;
  return [b.x + ux * out - uz * side, b.z + uz * out + ux * side];
}

/** A round mesa with a wavy edge and one broad ramp down towards the middle of the crater. */
function mesaHeight(b: BaseSite, x: number, z: number): number {
  const dx = x - b.x;
  const dz = z - b.z;
  const r = Math.hypot(dx, dz);
  if (r > 60) return 0;
  const angle = Math.atan2(dz, dx);
  const edge = MESA_RADIUS + Math.sin(angle * 3 + b.x) * 1.6 + Math.sin(angle * 7 + b.z) * 0.7;
  const top = 1 - smoothstep(edge - 1.4, edge + 1.6, r);
  const d = Math.hypot(b.x, b.z);
  const along = (-dx * b.x - dz * b.z) / d;
  const across = (dx * b.z - dz * b.x) / d;
  const ramp = along > 0 ? (1 - smoothstep(18, 42, along)) * (1 - smoothstep(RAMP_HALF_WIDTH, RAMP_HALF_WIDTH + 2.5, Math.abs(across))) : 0;
  return Math.max(top, ramp) * b.elevation;
}

export function isOnRamp(x: number, z: number): boolean {
  for (const id of ["south", "north", "west", "east"] as const) {
    const b = CRYSTAL_FRONT_BASES[id];
    const d = Math.hypot(b.x, b.z);
    const dx = x - b.x;
    const dz = z - b.z;
    const along = (-dx * b.x - dz * b.z) / d;
    const across = (dx * b.z - dz * b.x) / d;
    if (along > 20 && along < 44 && Math.abs(across) < RAMP_HALF_WIDTH + 0.6) return true;
  }
  return false;
}

/** How deep (0..1) a point lies in one of the lakes. */
export function lakeDepth(x: number, z: number): number {
  let depth = 0;
  for (const l of LAKES) {
    // (most places are nowhere near a lake)
    if (Math.abs(x - l.x) > l.radius * 1.2 + 2 || Math.abs(z - l.z) > l.radius * 1.2 + 2) continue;
    const a = Math.atan2(z - l.z, x - l.x);
    const r = l.radius * (1 + 0.12 * Math.sin(a * 2 + l.x) + 0.06 * Math.sin(a * 5));
    depth = Math.max(depth, 1 - smoothstep(r - 6, r + 1.5, Math.hypot(x - l.x, z - l.z)));
  }
  return depth;
}

export function getCrystalFrontMapHeight(x: number, z: number): number {
  let h = 0;
  for (const id of ["south", "north", "west", "east"] as const) h = Math.max(h, mesaHeight(CRYSTAL_FRONT_BASES[id], x, z));
  // the hill of the great crystal: flat on top, easy slopes all round
  h = Math.max(h, (1 - smoothstep(15, 34, Math.hypot(x, z))) * HEART_ELEVATION);
  const low = 1 - smoothstep(0.2, 1.5, h);
  const roll = (Math.sin(x * 0.055) * Math.cos(z * 0.055) * 0.2 + 0.16 + Math.sin(x * 0.13 + z * 0.09) * 0.06) * low;
  const lake = lakeDepth(x, z) * low * -3.6;
  // the crater's wall
  const out = Math.hypot(x, z);
  const rim = smoothstep(130, 152, out) * (11 + Math.sin(Math.atan2(z, x) * 9) * 3);
  return h + roll + lake + rim;
}

/** Ground one can stand on: not in a lake, not on the crater's wall. */
export function isPlayableGround(x: number, z: number): boolean {
  return Math.hypot(x, z) < 128 && lakeDepth(x, z) < 0.3;
}

export function clampToPlayableMap(x: number, z: number): { x: number; z: number } {
  const r = Math.hypot(x, z);
  const k = r > 126 ? 126 / r : 1;
  return { x: x * k, z: z * k };
}
