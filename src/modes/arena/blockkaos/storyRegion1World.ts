// ============================================================================
// Blockkaos Story — Region 1: Smaragddalen / Emerald Valley
// ONE continuous fine-voxel (0.5-1m) valley world spanning all 3 Act 1 places:
//   0: Solbyns Port (Sunlit Village Gate & Windmill)
//   1: Vattenfallsbron (33m Waterfall & Stone Bridge)
//   2: Byns Borgtorn (Hilltop Keep, Slime King Boss & Emerald Gate)
//
// Helper signatures (noise2D, fbm2D, addSpruceTree, addBirchTree, addShrub,
// addWildflowerPatch, addBoulder, addVoxelClouds) mirror swi-165-voxel-worlds
// so Story can import them directly from voxelWorld.ts once that branch lands.
// ============================================================================

import { VoxelBuilder } from "./builder";
import {
  MobKind,
  VOXEL_FLAG_BANNER,
  VOXEL_FLAG_BOSS,
  VOXEL_FLAG_DESTRUCTIBLE,
  VOXEL_FLAG_GLOW,
  VOXEL_FLAG_TARGET,
  VOXEL_FLAG_TNT,
  VoxelMat,
  type VoxelMatId,
  type VoxelSceneSpec,
} from "./palette";
import { REGION1_ID, REGION1_PLACES, REGION1_QUEST_TARGETS } from "./storyQuest";

// ----------------------------------------------------------------------------
// Deterministic noise & vegetation helpers (compatible with swi165 voxelWorld)
// ----------------------------------------------------------------------------

function hash2D(ix: number, iz: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

export function noise2D(x: number, z: number, seed = 1337): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2D(ix, iz, seed);
  const b = hash2D(ix + 1, iz, seed);
  const c = hash2D(ix, iz + 1, seed);
  const d = hash2D(ix + 1, iz + 1, seed);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function fbm2D(x: number, z: number, seed = 1337, octaves = 3): number {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    val += noise2D(x * freq, z * freq, seed + i * 97) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.02;
  }
  return val / norm;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

// ----------------------------------------------------------------------------
// Valley Road & Continuous Elevation Heightfield
// ----------------------------------------------------------------------------

const ROAD_ANCHORS: readonly [number, number, number][] = [
  [12, 0, 2.0],
  [0, 0, 2.0],       // Tee 1
  [-43, 4, 3.0],     // Village Gate
  [-59, 8, 4.0],     // Village Square
  [-84, -12, 6.0],   // Forest Bend
  [-105, -24, 7.0],  // Tee 2
  [-136, -21, 7.6],  // Bridge South Approach
  [-150, -20, 8.0],  // Stone Bridge Center
  [-164, -17, 8.8],  // Bridge North Approach
  [-195, 2, 13.0],   // Mountain Switchback
  [-227, 22, 18.0],  // Tee 3
  [-275, 18, 20.0],  // Keep Courtyard
  [-298, 18, 22.0],  // Emerald Gate
  [-330, 18, 23.0],
];

export function region1RoadAt(z: number): { x: number; y: number } {
  if (z >= ROAD_ANCHORS[0][0]) return { x: ROAD_ANCHORS[0][1], y: ROAD_ANCHORS[0][2] };
  const last = ROAD_ANCHORS[ROAD_ANCHORS.length - 1];
  if (z <= last[0]) return { x: last[1], y: last[2] };
  for (let i = 0; i < ROAD_ANCHORS.length - 1; i++) {
    const [z0, x0, y0] = ROAD_ANCHORS[i];
    const [z1, x1, y1] = ROAD_ANCHORS[i + 1];
    if (z <= z0 && z >= z1) {
      const t = (z0 - z) / Math.max(0.001, z0 - z1);
      const u = t * t * (3 - 2 * t);
      return { x: lerp(x0, x1, u), y: lerp(y0, y1, u) };
    }
  }
  return { x: 0, y: 2.0 };
}

/** Continuous heightfield (metres) used for both terrain voxels and ball ground bounce. */
export function region1GroundY(x: number, z: number): number {
  const road = region1RoadAt(z);
  const distRoad = Math.abs(x - road.x);

  // River gorge carved east-west around z = -150
  const riverCenterZ = -150 + Math.sin(x * 0.045) * 4.5;
  const distRiver = Math.abs(z - riverCenterZ);

  // Bridge deck stays at Y=8 across the river
  if (distRiver < 11 && Math.abs(x - (-20)) < 6.5) {
    return 8.0;
  }

  // Waterfall granite cliff towering on the west bank of the gorge
  if (x < -42 && z > -176 && z < -130) {
    const cliffT = clamp((-42 - x) / 14, 0, 1);
    const zFade = 1 - clamp(Math.abs(z + 153) / 26, 0, 1);
    const cliffH = 8 + cliffT * 27 * (0.55 + 0.45 * zFade);
    return Math.round(cliffH + fbm2D(x * 0.08, z * 0.08, 41) * 3);
  }

  // River channel
  if (distRiver < 8.5 && x > -46 && x < 72) {
    const bankT = clamp((distRiver - 5.2) / 3.3, 0, 1);
    return lerp(1.0, Math.max(2.5, road.y - 1.5), bankT);
  }

  // Flatten key playable plateaus (Tee 1, Village Square, Tee 2, Tee 3, Keep Courtyard)
  const flatSpots: readonly [number, number, number, number][] = [
    [0, 0, 11, 2.0],
    [8, -59, 14, 4.0],
    [-24, -105, 11, 7.0],
    [22, -227, 12, 18.0],
    [18, -278, 22, 20.0],
  ];
  for (const [fx, fz, fr, fy] of flatSpots) {
    const d = Math.hypot(x - fx, z - fz);
    if (d < fr) return fy;
  }

  // Windmill hill east of village
  const dWindmill = Math.hypot(x - 29, z - (-68));
  if (dWindmill < 16) {
    const wt = 1 - dWindmill / 16;
    return Math.round(lerp(road.y, 10.0, wt * wt * (3 - 2 * wt)));
  }

  // Valley walls rise smoothly in 1m terraces away from the road
  const hillStart = 9.0;
  const hillT = clamp((distRoad - hillStart) / 48, 0, 1);
  const undulation = (fbm2D(x * 0.032, z * 0.032, 73, 3) - 0.35) * 14;
  const valleyWall = hillT * hillT * 24 + hillT * Math.max(0, undulation);

  // Road itself stays smooth
  if (distRoad < 5.2) return road.y;
  const blend = clamp((distRoad - 5.2) / 5.0, 0, 1);
  return road.y + (valleyWall + Math.max(0, undulation * 0.25)) * blend;
}

// ----------------------------------------------------------------------------
// Fine-Voxel Vegetation, Props, Characters & Architecture (0.5 - 1.0 m blocks)
// ----------------------------------------------------------------------------

export function addSpruceTree(b: VoxelBuilder, x: number, baseY: number, z: number, height: number): void {
  const trunkH = Math.max(2.2, height * 0.32);
  b.add(x, baseY + trunkH * 0.5, z, 0.75, trunkH, 0.75, VoxelMat.WOOD, 0);
  const tiers = Math.max(3, Math.min(5, Math.round(height * 0.45)));
  for (let t = 0; t < tiers; t++) {
    const ty = baseY + trunkH * 0.75 + t * ((height - trunkH * 0.65) / tiers);
    const w = Math.max(0.9, (tiers - t) * 0.95 + 0.45);
    const mat = t % 2 === 0 ? VoxelMat.LEAVES : VoxelMat.GRASS;
    b.add(x, ty, z, w, 1.05, w, mat, 0);
  }
  b.add(x, baseY + height, z, 0.65, 0.9, 0.65, VoxelMat.LEAVES, 0);
}

export function addBirchTree(b: VoxelBuilder, x: number, baseY: number, z: number, height: number): void {
  const trunkH = Math.max(2.4, height * 0.52);
  b.add(x, baseY + trunkH * 0.5, z, 0.58, trunkH, 0.58, VoxelMat.SNOW, 0);
  b.add(x, baseY + trunkH * 0.35, z + 0.31, 0.45, 0.35, 0.08, VoxelMat.STONE_DARK, 0);
  const crownY = baseY + trunkH;
  b.add(x, crownY + 0.6, z, 2.8, 1.6, 2.8, VoxelMat.GRASS_BRIGHT, 0);
  b.add(x + 0.4, crownY + 1.8, z - 0.3, 2.0, 1.3, 2.0, VoxelMat.LEAVES_GOLD, 0);
}

export function addShrub(b: VoxelBuilder, x: number, baseY: number, z: number, scale = 1.0): void {
  b.add(x, baseY + 0.45 * scale, z, 1.15 * scale, 0.9 * scale, 1.15 * scale, VoxelMat.LEAVES, 0);
  b.add(x + 0.3 * scale, baseY + 0.85 * scale, z - 0.2 * scale, 0.7 * scale, 0.55 * scale, 0.7 * scale, VoxelMat.GRASS_BRIGHT, 0);
}

export function addWildflowerPatch(b: VoxelBuilder, cx: number, _baseY: number, cz: number, count = 5, radius = 2.4): void {
  const mats: VoxelMatId[] = [VoxelMat.BANNER_GOLD, VoxelMat.BANNER_RED, VoxelMat.BANNER_BLUE, VoxelMat.SNOW];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + cx * 0.3;
    const r = radius * (0.4 + ((i * 37) % 10) * 0.06);
    const fx = cx + Math.cos(a) * r;
    const fz = cz + Math.sin(a) * r;
    const fy = region1GroundY(fx, fz);
    b.add(fx, fy + 0.25, fz, 0.42, 0.45, 0.42, mats[i % mats.length], 0);
  }
}

export function addBoulder(b: VoxelBuilder, x: number, baseY: number, z: number, radius: number, mat: VoxelMatId, topMat?: VoxelMatId): void {
  b.add(x, baseY + radius * 0.45, z, radius * 1.6, radius * 0.95, radius * 1.5, mat, 0);
  b.add(x + radius * 0.2, baseY + radius * 0.9, z - radius * 0.15, radius * 1.0, radius * 0.65, radius * 0.95, topMat ?? VoxelMat.STONE, 0);
}

export function addVoxelClouds(b: VoxelBuilder, count: number, minY: number, maxY: number, zMin: number, zMax: number): void {
  for (let i = 0; i < count; i++) {
    const cx = -95 + ((i * 47) % 190);
    const cy = minY + ((i * 19) % Math.max(1, maxY - minY));
    const cz = zMin + ((i * 53) % Math.max(1, zMax - zMin));
    const w = 10 + (i % 4) * 4;
    b.add(cx, cy, cz, w, 2.2, 6.5, VoxelMat.SNOW, 0);
    b.add(cx - 2.5, cy + 1.8, cz, w * 0.62, 1.8, 4.8, VoxelMat.SNOW, 0);
  }
}

/** Byggmästare Ture / Master Builder Ture (2.5m voxel quest giver + floating golden '!'). */
function addQuestGiverTure(b: VoxelBuilder, x: number, y: number, z: number, showQuestMark: boolean): void {
  // Boots
  b.add(x - 0.32, y + 0.28, z, 0.42, 0.56, 0.48, VoxelMat.WOOD, 0);
  b.add(x + 0.32, y + 0.28, z, 0.42, 0.56, 0.48, VoxelMat.WOOD, 0);
  // Blue tunic body + golden belt
  b.add(x, y + 1.15, z, 1.15, 1.18, 0.72, VoxelMat.BANNER_BLUE, 0);
  b.add(x, y + 0.85, z, 1.22, 0.26, 0.78, VoxelMat.GOLD, VOXEL_FLAG_GLOW);
  // Head + white beard + builder cap
  b.add(x, y + 2.02, z, 0.86, 0.78, 0.82, VoxelMat.SAND, 0);
  b.add(x, y + 1.72, z + 0.34, 0.88, 0.56, 0.36, VoxelMat.SNOW, 0);
  b.add(x, y + 2.48, z, 0.96, 0.32, 0.96, VoxelMat.BANNER_RED, 0);
  // Enormous wooden hammer held on right side
  b.add(x + 0.92, y + 1.55, z + 0.25, 0.24, 1.65, 0.24, VoxelMat.WOOD, 0);
  b.add(x + 0.92, y + 2.38, z + 0.25, 0.55, 0.55, 1.15, VoxelMat.PLANKS, 0);
  // Floating WoW-style golden "!" quest marker above Ture
  if (showQuestMark) {
    b.add(x, y + 3.95, z, 0.42, 1.05, 0.42, VoxelMat.GOLD, VOXEL_FLAG_GLOW);
    b.add(x, y + 3.15, z, 0.42, 0.36, 0.42, VoxelMat.GOLD, VOXEL_FLAG_GLOW);
  }
}

/** Cozy fine-voxel Nordic timber cottage with red-brick pitched roof and glowing lantern. */
function addTimberCottage(b: VoxelBuilder, cx: number, baseY: number, cz: number, scale = 1.0): void {
  const w = 5.4 * scale;
  const d = 4.6 * scale;
  const h = 3.2 * scale;
  // Stone foundation
  b.add(cx, baseY + 0.35 * scale, cz, w + 0.4, 0.7 * scale, d + 0.4, VoxelMat.COBBLE, 0);
  // Timber walls & corner posts
  b.add(cx, baseY + 0.7 * scale + h * 0.5, cz, w, h, d, VoxelMat.PLANKS, 0);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      b.add(cx + sx * (w * 0.5), baseY + 0.7 * scale + h * 0.5, cz + sz * (d * 0.5), 0.55 * scale, h, 0.55 * scale, VoxelMat.WOOD, 0);
    }
  }
  // Glowing windows & door
  b.add(cx, baseY + 1.45 * scale, cz + d * 0.51, 1.1 * scale, 1.9 * scale, 0.25, VoxelMat.WOOD, 0);
  b.add(cx - 1.5 * scale, baseY + 2.2 * scale, cz + d * 0.51, 0.9 * scale, 0.9 * scale, 0.22, VoxelMat.GOLD, VOXEL_FLAG_GLOW);
  b.add(cx + 1.5 * scale, baseY + 2.2 * scale, cz + d * 0.51, 0.9 * scale, 0.9 * scale, 0.22, VoxelMat.GOLD, VOXEL_FLAG_GLOW);
  // Stepped red brick pitched roof
  for (let t = 0; t < 4; t++) {
    const rw = (w + 1.2) - t * 1.15 * scale;
    b.add(cx, baseY + (0.7 + h + 0.45 + t * 0.65) * scale, cz, rw, 0.68 * scale, d + 1.0, VoxelMat.BRICK_RED, 0);
  }
  // Stone chimney
  b.add(cx + w * 0.28, baseY + (h + 3.1) * scale, cz - d * 0.2, 0.85 * scale, 1.8 * scale, 0.85 * scale, VoxelMat.STONE_DARK, 0);
}

/** Golden Windmill on Windmill Hill (visible from Tee 1!). */
function addGoldenWindmill(b: VoxelBuilder, cx: number, baseY: number, cz: number): void {
  // Tapered stone & plank tower
  b.add(cx, baseY + 2.2, cz, 5.4, 4.4, 5.4, VoxelMat.COBBLE, 0);
  b.add(cx, baseY + 6.4, cz, 4.4, 4.2, 4.4, VoxelMat.PLANKS, 0);
  b.add(cx, baseY + 10.2, cz, 3.6, 3.6, 3.6, VoxelMat.PLANKS, 0);
  // Conical red roof
  b.add(cx, baseY + 12.6, cz, 4.4, 1.2, 4.4, VoxelMat.BRICK_RED, 0);
  b.add(cx, baseY + 13.8, cz, 2.8, 1.2, 2.8, VoxelMat.BRICK_RED, 0);
  b.add(cx, baseY + 14.9, cz, 1.3, 1.1, 1.3, VoxelMat.GOLD, VOXEL_FLAG_GLOW);
  // Giant golden-trimmed sails facing the village
  const hubY = baseY + 10.2;
  const hubZ = cz + 2.35;
  b.add(cx, hubY, hubZ, 1.2, 1.2, 0.9, VoxelMat.GOLD, VOXEL_FLAG_GLOW);
  b.add(cx, hubY, hubZ + 0.3, 0.65, 13.5, 0.45, VoxelMat.WOOD, 0);
  b.add(cx, hubY, hubZ + 0.3, 13.5, 0.65, 0.45, VoxelMat.WOOD, 0);
  // Sails canvas panels
  b.add(cx + 0.9, hubY + 3.8, hubZ + 0.35, 1.6, 4.6, 0.25, VoxelMat.SNOW, 0);
  b.add(cx - 0.9, hubY - 3.8, hubZ + 0.35, 1.6, 4.6, 0.25, VoxelMat.SNOW, 0);
  b.add(cx + 3.8, hubY - 0.9, hubZ + 0.35, 4.6, 1.6, 0.25, VoxelMat.SNOW, 0);
  b.add(cx - 3.8, hubY + 0.9, hubZ + 0.35, 4.6, 1.6, 0.25, VoxelMat.SNOW, 0);
}

// ----------------------------------------------------------------------------
// Place 1: Sunlit Village Gate & Golden Bell (Z = 0..-78)
// ----------------------------------------------------------------------------

function buildPlace1VillageGate(b: VoxelBuilder): void {
  const gx = 4;
  const gy = 3.0;
  const gz = -43;

  // Left & Right Stone/Timber Gate Towers (destructible upper sections + crates)
  for (const side of [-1, 1]) {
    const tx = gx + side * 5.5;
    // Solid base plinth
    b.add(tx, gy + 1.2, gz, 3.6, 2.4, 4.2, VoxelMat.COBBLE, 0);
    // Destructible timber & stone upper tower blocks (1m resolution)
    for (let ly = 0; ly < 6; ly++) {
      const mat = ly % 2 === 0 ? VoxelMat.PLANKS : VoxelMat.STONE;
      b.add(tx - 0.9, gy + 2.9 + ly * 1.0, gz, 1.6, 0.98, 3.2, mat, VOXEL_FLAG_DESTRUCTIBLE, "p1-gate");
      b.add(tx + 0.9, gy + 2.9 + ly * 1.0, gz, 1.6, 0.98, 3.2, mat, VOXEL_FLAG_DESTRUCTIBLE, "p1-gate");
    }
    // Red-brick pitched roof cap + blue/gold banner
    b.add(tx, gy + 9.5, gz, 4.2, 1.2, 4.4, VoxelMat.BRICK_RED, VOXEL_FLAG_DESTRUCTIBLE, "p1-gate");
    b.add(tx, gy + 10.6, gz, 2.6, 1.1, 2.8, VoxelMat.BRICK_RED, VOXEL_FLAG_DESTRUCTIBLE, "p1-gate");
    b.add(tx, gy + 6.2, gz + 2.0, 0.9, 3.2, 0.25, side < 0 ? VoxelMat.BANNER_BLUE : VoxelMat.BANNER_GOLD, VOXEL_FLAG_BANNER);

    // Side destructible supply crates & TNT barrel
    b.add(tx + side * 3.0, gy + 0.85, gz + 2.2, 1.5, 1.5, 1.5, VoxelMat.PLANKS, VOXEL_FLAG_DESTRUCTIBLE, "p1-crate");
    b.add(tx + side * 3.0, gy + 2.35, gz + 2.2, 1.35, 1.35, 1.35, VoxelMat.TNT, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_TNT, "p1-crate");
  }

  // Central Timber Arch Beam above road
  for (let ix = -3; ix <= 3; ix++) {
    b.add(gx + ix * 1.15, gy + 9.6, gz, 1.12, 1.1, 2.4, VoxelMat.WOOD, VOXEL_FLAG_DESTRUCTIBLE, "p1-arch");
    b.add(gx + ix * 1.15, gy + 10.7, gz, 1.12, 0.9, 2.8, VoxelMat.BRICK_RED, VOXEL_FLAG_DESTRUCTIBLE, "p1-arch");
  }

  // Wooden gate shutters (destructible)
  for (let ix = -2; ix <= 2; ix++) {
    for (let iy = 0; iy < 4; iy++) {
      b.add(gx + ix * 1.25, gy + 0.8 + iy * 1.15, gz, 1.18, 1.1, 0.85, VoxelMat.WOOD, VOXEL_FLAG_DESTRUCTIBLE, "p1-shutter");
    }
  }

  // HERO QUEST TARGET: Giant Golden Bell hanging in the central arch!
  const bell = REGION1_QUEST_TARGETS.bell;
  b.add(bell.x, bell.y + 1.4, bell.z, 0.65, 1.4, 0.65, VoxelMat.METAL_DARK, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_TARGET, bell.tag);
  b.add(bell.x, bell.y + 0.45, bell.z, 2.4, 1.3, 2.2, VoxelMat.GOLD, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_GLOW | VOXEL_FLAG_TARGET, bell.tag);
  b.add(bell.x, bell.y - 0.55, bell.z, 3.1, 1.1, 2.8, VoxelMat.GOLD, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_GLOW | VOXEL_FLAG_TARGET, bell.tag);
  b.add(bell.x, bell.y - 1.2, bell.z, 1.2, 0.95, 1.2, VoxelMat.TNT_CORE, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_TNT | VOXEL_FLAG_GLOW | VOXEL_FLAG_TARGET, bell.tag);

  // Village Square: 5 cozy cottages + lanterns + Golden Windmill
  addTimberCottage(b, -8, region1GroundY(-8, -56), -56, 1.0);
  addTimberCottage(b, 20, region1GroundY(20, -55), -55, 1.05);
  addTimberCottage(b, -4, region1GroundY(-4, -70), -70, 0.95);
  addTimberCottage(b, 17, region1GroundY(17, -71), -71, 1.0);
  addTimberCottage(b, 3, region1GroundY(3, -78), -78, 0.9);
  addGoldenWindmill(b, 29, 10.0, -68);

  // Warm village street lanterns
  for (const [lx, lz] of [[-2, -22], [8, -28], [2, -54], [14, -62]]) {
    const ly = region1GroundY(lx, lz);
    b.add(lx, ly + 1.4, lz, 0.35, 2.8, 0.35, VoxelMat.WOOD, 0);
    b.add(lx, ly + 2.95, lz, 0.65, 0.65, 0.65, VoxelMat.GOLD, VOXEL_FLAG_GLOW);
  }
}

// ----------------------------------------------------------------------------
// Place 2: 33m Waterfall & Three-Arch Stone Bridge (Z = -105..-175)
// ----------------------------------------------------------------------------

function buildPlace2WaterfallBridge(b: VoxelBuilder): void {
  // 33m Waterfall cascading down western granite cliff (-48, 34 -> 1, -153)
  const wx = -46;
  const wz = -153;
  // Granite cliff framing
  b.add(wx - 4, 18, wz - 6, 8, 35, 8, VoxelMat.STONE_DARK, 0);
  b.add(wx - 4, 18, wz + 6, 8, 35, 8, VoxelMat.STONE_DARK, 0);
  b.add(wx - 6, 17, wz, 6, 33, 12, VoxelMat.STONE, 0);
  // Three staggered turquoise water ribbons
  b.add(wx - 1.5, 26, wz, 2.2, 16, 6.2, VoxelMat.WATER, VOXEL_FLAG_GLOW);
  b.add(wx + 0.4, 14, wz - 1.2, 2.2, 15, 5.2, VoxelMat.WATER, VOXEL_FLAG_GLOW);
  b.add(wx + 1.6, 5.5, wz + 0.8, 2.4, 9.5, 6.0, VoxelMat.WATER, VOXEL_FLAG_GLOW);
  // White foam crest & splash pool
  b.add(wx - 1.2, 33.8, wz, 3.0, 1.0, 6.8, VoxelMat.SNOW, VOXEL_FLAG_GLOW);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    b.add(wx + 3.2 + Math.cos(a) * 3.0, 1.6 + (i % 2) * 0.4, wz + Math.sin(a) * 3.5, 2.4, 1.1, 2.4, i % 2 === 0 ? VoxelMat.SNOW : VoxelMat.ICE, VOXEL_FLAG_GLOW);
  }

  // Three-Arch Stone Bridge spanning the river at (-20, 8, -150) — NON-DESTRUCTIBLE deck!
  const bx = -20;
  const by = 8.0;
  const bz = -150;
  // Bridge piers standing in the river
  for (const pz of [-160, -154, -146, -140]) {
    b.add(bx - 4.2, 4.2, pz, 2.0, 7.2, 2.2, VoxelMat.STONE_DARK, 0);
    b.add(bx + 4.2, 4.2, pz, 2.0, 7.2, 2.2, VoxelMat.STONE_DARK, 0);
    b.add(bx, 6.4, pz, 8.6, 1.4, 2.2, VoxelMat.COBBLE, 0);
  }
  // Continuous sturdy bridge deck
  b.add(bx, by - 0.5, bz, 11.0, 1.1, 26.0, VoxelMat.COBBLE, 0);
  // Low stone parapets & bridge lanterns
  for (const side of [-1, 1]) {
    b.add(bx + side * 5.2, by + 0.65, bz, 0.85, 1.2, 26.0, VoxelMat.STONE, 0);
    for (const lz of [-160, -150, -140]) {
      b.add(bx + side * 5.2, by + 2.1, lz, 0.7, 1.6, 0.7, VoxelMat.STONE_DARK, 0);
      b.add(bx + side * 5.2, by + 3.1, lz, 0.75, 0.75, 0.75, VoxelMat.GOLD, VOXEL_FLAG_GLOW);
    }
  }

  // Corrupted Rockfall & Slime Blockade on top of the bridge (destructible!)
  for (let ix = -3; ix <= 3; ix++) {
    for (let iy = 0; iy < 4; iy++) {
      if (iy === 3 && Math.abs(ix) > 1) continue;
      const mat = (ix + iy) % 3 === 0 ? VoxelMat.ZOMBIE_SKIN : iy % 2 === 0 ? VoxelMat.STONE_DARK : VoxelMat.COBBLE;
      b.add(bx + ix * 1.4, by + 0.9 + iy * 1.35, bz + ((ix % 2) * 1.2), 1.38, 1.32, 2.2, mat, VOXEL_FLAG_DESTRUCTIBLE, "p2-rockfall");
    }
  }

  // HERO QUEST TARGETS: Left & Right TNT Charges on the bridge!
  const tL = REGION1_QUEST_TARGETS.tntLeft;
  const tR = REGION1_QUEST_TARGETS.tntRight;
  for (const t of [tL, tR]) {
    b.add(t.x, t.y - 1.2, t.z, 2.8, 2.4, 2.8, VoxelMat.TNT, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_TNT | VOXEL_FLAG_TARGET, t.tag);
    b.add(t.x, t.y + 1.1, t.z, 2.3, 2.2, 2.3, VoxelMat.TNT, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_TNT | VOXEL_FLAG_TARGET, t.tag);
    b.add(t.x, t.y + 3.0, t.z, 1.8, 1.8, 1.8, VoxelMat.TNT_CORE, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_TNT | VOXEL_FLAG_GLOW | VOXEL_FLAG_TARGET, t.tag);
    // Bright warning beacon above TNT stack
    b.add(t.x, t.y + 4.4, t.z, 1.1, 1.1, 1.1, VoxelMat.GOLD, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_GLOW | VOXEL_FLAG_TARGET, t.tag);
  }

  // Bouncing slime mobs on the bridge
  for (let i = 0; i < 5; i++) {
    b.addMob(MobKind.SLIME, bx - 3.6 + i * 1.8, by + 0.2, bz + 4.5, { scale: 1.0, hp: 1 });
  }
}

// ----------------------------------------------------------------------------
// Place 3: Hilltop Village Keep, Slime King Boss & Emerald Gate (Z = -227..-308)
// ----------------------------------------------------------------------------

function buildPlace3VillageKeep(b: VoxelBuilder): void {
  const kx = 18;
  const ky = 20.0;
  const kz = -275;

  // Twin Crenellated Watchtowers flanking the courtyard
  for (const side of [-1, 1]) {
    const tx = kx + side * 14.5;
    // Lower solid keep tower
    b.add(tx, ky + 4.0, kz, 6.2, 8.0, 6.2, VoxelMat.COBBLE, 0);
    // Upper destructible crenellations & spire
    for (let ly = 0; ly < 5; ly++) {
      b.add(tx, ky + 8.8 + ly * 1.25, kz, 5.4, 1.2, 5.4, ly % 2 === 0 ? VoxelMat.STONE : VoxelMat.COBBLE, VOXEL_FLAG_DESTRUCTIBLE, "p3-tower");
    }
    b.add(tx, ky + 15.6, kz, 4.6, 1.8, 4.6, VoxelMat.BRICK_RED, VOXEL_FLAG_DESTRUCTIBLE, "p3-tower");
    b.add(tx, ky + 17.5, kz, 2.4, 1.6, 2.4, VoxelMat.BRICK_RED, VOXEL_FLAG_DESTRUCTIBLE, "p3-tower");
    b.add(tx, ky + 11.5, kz + 3.0, 1.3, 4.8, 0.3, VoxelMat.BANNER_BLUE, VOXEL_FLAG_BANNER);
  }

  // Courtyard low stone side walls
  for (const side of [-1, 1]) {
    b.add(kx + side * 14.5, ky + 2.2, kz - 11, 2.2, 4.4, 18.0, VoxelMat.COBBLE, 0);
  }

  // HERO QUEST TARGETS 1 & 2: Left & Right Purple Shield Crystals!
  const cL = REGION1_QUEST_TARGETS.crystalLeft;
  const cR = REGION1_QUEST_TARGETS.crystalRight;
  for (const c of [cL, cR]) {
    // Stone pedestal
    b.add(c.x, ky + 1.2, c.z, 3.0, 2.4, 3.0, VoxelMat.STONE_DARK, 0);
    // Glowing magenta crystal obelisk (tall & unmistakable from Tee 3)
    b.add(c.x, c.y - 1.2, c.z, 2.8, 2.8, 2.8, VoxelMat.CRYSTAL_MAGENTA, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_GLOW | VOXEL_FLAG_TARGET, c.tag);
    b.add(c.x, c.y + 1.4, c.z, 2.4, 2.6, 2.4, VoxelMat.CRYSTAL_MAGENTA, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_GLOW | VOXEL_FLAG_TARGET, c.tag);
    b.add(c.x, c.y + 3.8, c.z, 1.8, 2.4, 1.8, VoxelMat.CRYSTAL_CYAN, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_GLOW | VOXEL_FLAG_TARGET, c.tag);
    // Energy beam stepping stones linking crystal toward the Slime King
    const dir = c.x < kx ? 1 : -1;
    b.add(c.x + dir * 2.5, c.y + 0.8, c.z - 4.0, 0.7, 0.7, 3.5, VoxelMat.CRYSTAL_MAGENTA, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_GLOW, c.tag);
  }

  // BOSS: Slimekungen / Slime King (8m lime-green voxel boss + Golden Crown!)
  const bx = 18;
  const by = 21.0;
  const bz = -282;
  // Massive tiered slime body (destructible boss voxels)
  for (let ix = -2; ix <= 2; ix++) {
    for (let iy = 0; iy < 4; iy++) {
      for (let iz = -1; iz <= 1; iz++) {
        if (iy === 3 && Math.abs(ix) === 2) continue;
        const mat = (ix + iy + iz) % 2 === 0 ? VoxelMat.ZOMBIE_SKIN : VoxelMat.GRASS_BRIGHT;
        b.add(bx + ix * 1.55, by + 0.9 + iy * 1.55, bz + iz * 1.55, 1.52, 1.52, 1.52, mat, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_BOSS, "p3-boss");
      }
    }
  }
  // Fierce obsidian eyes & mouth on front face
  b.add(bx - 1.6, by + 4.4, bz + 2.45, 1.1, 1.1, 0.5, VoxelMat.OBSIDIAN, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_BOSS, "p3-boss");
  b.add(bx + 1.6, by + 4.4, bz + 2.45, 1.1, 1.1, 0.5, VoxelMat.OBSIDIAN, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_BOSS, "p3-boss");
  b.add(bx, by + 2.4, bz + 2.45, 3.2, 0.85, 0.5, VoxelMat.OBSIDIAN, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_BOSS, "p3-boss");

  // HERO QUEST TARGET 3: Crooked Golden Crown atop Slime King!
  const cr = REGION1_QUEST_TARGETS.crown;
  b.add(cr.x, cr.y - 0.6, cr.z, 4.4, 1.2, 4.0, VoxelMat.GOLD, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_GLOW | VOXEL_FLAG_TARGET | VOXEL_FLAG_BOSS, cr.tag);
  for (const sx of [-1.6, 0, 1.6]) {
    b.add(cr.x + sx, cr.y + 0.7, cr.z + 1.4, 0.95, 1.5, 0.95, VoxelMat.GOLD, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_GLOW | VOXEL_FLAG_TARGET | VOXEL_FLAG_BOSS, cr.tag);
  }
  b.add(cr.x, cr.y + 1.2, cr.z + 1.75, 0.85, 0.85, 0.6, VoxelMat.CRYSTAL_CYAN, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_GLOW | VOXEL_FLAG_TARGET | VOXEL_FLAG_BOSS, cr.tag);

  // Monumental Emerald Gate to Act 2 behind the throne at (18, 22, -298)
  const egx = 18;
  const egy = 21.0;
  const egz = -298;
  for (const side of [-1, 1]) {
    b.add(egx + side * 6.5, egy + 6.5, egz, 3.4, 13.0, 3.4, VoxelMat.STONE_DARK, 0);
    b.add(egx + side * 6.5, egy + 13.8, egz, 4.2, 1.6, 4.2, VoxelMat.GOLD, VOXEL_FLAG_GLOW);
  }
  b.add(egx, egy + 13.2, egz, 16.5, 2.4, 3.6, VoxelMat.STONE, 0);
  b.add(egx, egy + 15.2, egz, 9.0, 1.8, 2.8, VoxelMat.GOLD, VOXEL_FLAG_GLOW);
  // Shimmering Emerald Portal core inside the gate
  b.add(egx, egy + 6.5, egz, 8.8, 10.5, 0.8, VoxelMat.CRYSTAL_CYAN, VOXEL_FLAG_GLOW);

  // Roaming Slime minions in the courtyard
  for (let i = 0; i < 8; i++) {
    b.addMob(MobKind.SLIME, kx - 9 + i * 2.6, ky + 0.2, kz + 6 - (i % 2) * 3, { scale: 1.05, hp: 1 });
  }
}

// ----------------------------------------------------------------------------
// Distant Horizon Silhouettes of Regions 2-5 (Visible from Tee 1!)
// ----------------------------------------------------------------------------

function buildHorizonLandmarks(b: VoxelBuilder): void {
  // Region 2: Crystal Spire (NW, turquoise & magenta crystal peak)
  b.add(-78, 30, -368, 28, 52, 24, VoxelMat.STONE_DARK, 0);
  b.add(-78, 62, -368, 14, 26, 14, VoxelMat.CRYSTAL_CYAN, VOXEL_FLAG_GLOW);
  b.add(-64, 48, -360, 8, 20, 8, VoxelMat.CRYSTAL_MAGENTA, VOXEL_FLAG_GLOW);

  // Region 3: Sky Peaks & Great White Sky Bridge (N, snowy twin peaks)
  b.add(-12, 38, -395, 28, 68, 26, VoxelMat.STONE, 0);
  b.add(-12, 74, -395, 18, 14, 18, VoxelMat.SNOW, 0);
  b.add(36, 42, -395, 30, 74, 26, VoxelMat.STONE, 0);
  b.add(36, 80, -395, 18, 14, 18, VoxelMat.SNOW, 0);
  // Great Sky Bridge spanning between peaks
  b.add(12, 56, -395, 34, 4.5, 6.0, VoxelMat.SNOW, VOXEL_FLAG_GLOW);

  // Region 4: Golden Desert Pyramid (NE, stepped sandstone pyramid)
  for (let t = 0; t < 5; t++) {
    const w = 44 - t * 8;
    b.add(108, 18 + t * 8, -372, w, 8, w, t === 4 ? VoxelMat.GOLD : VoxelMat.SANDSTONE, t === 4 ? VOXEL_FLAG_GLOW : 0);
  }

  // Region 5: Smoking Volcano Spire (Far North, colossal obsidian peak + lava glow)
  b.add(-24, 46, -445, 58, 86, 48, VoxelMat.OBSIDIAN, 0);
  b.add(-24, 94, -445, 30, 22, 26, VoxelMat.OBSIDIAN, 0);
  b.add(-24, 106, -445, 18, 8, 16, VoxelMat.LAVA, VOXEL_FLAG_GLOW);
}

// ----------------------------------------------------------------------------
// Continuous Stepped Valley Terrain & Forest Assembly
// ----------------------------------------------------------------------------

function buildValleyTerrainAndForest(b: VoxelBuilder): void {
  // 1. Stepped voxel terrain columns covering X in [-68, 68], Z in [14, -322]
  const stepX = 4.0;
  const stepZ = 4.0;
  for (let z = 14; z >= -322; z -= stepZ) {
    const road = region1RoadAt(z);
    for (let x = -68; x <= 68; x += stepX) {
      const distRoad = Math.abs(x - road.x);
      // Skip distant corners outside valley corridor to keep block budget tight & crisp
      if (distRoad > 54 && z < -20 && z > -290) continue;

      const riverCenterZ = -150 + Math.sin(x * 0.045) * 4.5;
      const distRiver = Math.abs(z - riverCenterZ);
      const isRiver = distRiver < 6.8 && x > -46 && x < 72 && !(Math.abs(x + 20) < 5.5 && distRiver < 9);

      if (isRiver) {
        b.add(x, 0.5, z, stepX + 0.15, 1.0, stepZ + 0.15, VoxelMat.WATER, VOXEL_FLAG_GLOW);
        continue;
      }

      const h = region1GroundY(x, z);
      const n = noise2D(x * 0.11, z * 0.11, 202);
      const steppedH = distRoad < 5.5 ? h : Math.round(h);

      let topMat: VoxelMatId;
      if (distRoad < 4.2) {
        topMat = n > 0.55 ? VoxelMat.SAND : VoxelMat.SANDSTONE;
      } else if (steppedH > 26) {
        topMat = n > 0.45 ? VoxelMat.STONE : VoxelMat.STONE_DARK;
      } else if (distRiver < 9.5 && x > -48) {
        topMat = VoxelMat.COBBLE;
      } else if (n < 0.45) {
        topMat = VoxelMat.GRASS;
      } else {
        topMat = VoxelMat.GRASS_BRIGHT;
      }

      // Single sturdy terrain column topped with bright cap
      const colH = Math.max(2.0, steppedH + 2.0);
      b.add(x, steppedH - colH * 0.5, z, stepX + 0.12, colH, stepZ + 0.12, topMat, 0);
    }
  }

  // 2. Fine 0.5-1m roadside curbstones, wildflowers, shrubs, and boulders
  for (let z = -4; z >= -292; z -= 8) {
    const road = region1RoadAt(z);
    if (Math.abs(z + 150) < 16) continue; // bridge spans river
    for (const side of [-1, 1]) {
      const cx = road.x + side * 4.5;
      const cy = region1GroundY(cx, z);
      b.add(cx, cy + 0.25, z, 0.75, 0.5, 0.9, VoxelMat.COBBLE, 0);
      if ((Math.abs(z) % 16) === 4) {
        addWildflowerPatch(b, cx + side * 2.4, cy, z, 4, 2.0);
      } else if ((Math.abs(z) % 24) === 12) {
        addShrub(b, cx + side * 2.6, cy, z, 0.95);
      }
    }
  }

  // 3. Lush Spruce & Birch Forests framing the hills (strictly outside playing lines!)
  const keepClear = (x: number, z: number): boolean => {
    const road = region1RoadAt(z);
    if (Math.abs(x - road.x) < 10.5) return true;
    // Keep tee-to-target corridors clear
    if (z <= 4 && z >= -48 && Math.abs(x - lerp(0, 4, clamp(-z / 43, 0, 1))) < 11) return true;
    if (z <= -98 && z >= -156 && Math.abs(x - lerp(-24, -20, clamp((-105 - z) / 45, 0, 1))) < 11) return true;
    if (z <= -220 && z >= -296 && Math.abs(x - 18) < 20) return true;
    // Keep village cottages & windmill clear
    if (z <= -48 && z >= -82 && x >= -14 && x <= 38) return true;
    // Keep river channel clear
    if (Math.abs(z + 150) < 12) return true;
    return false;
  };

  for (let z = 6; z >= -304; z -= 11) {
    for (let x = -56; x <= 56; x += 12) {
      const jx = x + (noise2D(x * 0.2, z * 0.2, 31) - 0.5) * 6;
      const jz = z + (noise2D(x * 0.2, z * 0.2, 59) - 0.5) * 6;
      if (keepClear(jx, jz)) continue;
      const n = noise2D(jx * 0.13, jz * 0.13, 91);
      if (n < 0.34) continue;
      const gy = region1GroundY(jx, jz);
      if (gy < 1.8 || gy > 30) continue;
      if (n > 0.68) {
        addBirchTree(b, jx, gy, jz, 5.2 + (n - 0.68) * 9);
      } else {
        addSpruceTree(b, jx, gy, jz, 6.4 + n * 6.5);
      }
    }
  }

  // Scenic boulders along riverbanks & waterfall pool
  for (const [rx, rz, rr] of [
    [-36, -142, 1.5], [-38, -158, 1.7], [-8, -141, 1.4], [4, -157, 1.8],
    [-16, -24, 1.4], [22, -32, 1.5], [-34, -92, 1.6], [36, -212, 1.7],
  ]) {
    addBoulder(b, rx, region1GroundY(rx, rz), rz, rr, VoxelMat.STONE_DARK, VoxelMat.STONE);
  }

  // Bright voxel clouds drifting overhead
  addVoxelClouds(b, 14, 58, 76, -340, 10);
}

// ----------------------------------------------------------------------------
// Public Builder: ONE continuous Region 1 World for Stages 0, 1, 2
// ----------------------------------------------------------------------------

export function buildRegion1StoryStage(stageIndex: number): VoxelSceneSpec {
  const idx = clamp(Math.floor(stageIndex), 0, REGION1_PLACES.length - 1);
  const place = REGION1_PLACES[idx];
  const b = new VoxelBuilder();

  // Build the entire continuous Emerald Valley world
  buildValleyTerrainAndForest(b);
  buildPlace1VillageGate(b);
  buildPlace2WaterfallBridge(b);
  buildPlace3VillageKeep(b);
  buildHorizonLandmarks(b);

  // Place Byggmästare Ture at all 3 encounter spots (active golden '!' at current stage!)
  for (const p of REGION1_PLACES) {
    addQuestGiverTure(b, p.turePos[0], p.turePos[1], p.turePos[2], p.stageIndex === idx);
  }

  return {
    mode: "story",
    regionId: REGION1_ID,
    stageId: place.stageId,
    stageIndex: idx,
    stageCount: 15,
    titleSv: place.title.sv,
    titleEn: place.title.en,
    subtitleSv: place.subtitle.sv,
    subtitleEn: place.subtitle.en,
    objectiveSv: place.dialogue.start.sv,
    objectiveEn: place.dialogue.start.en,
    // Bright midday Nordic sunshine, cobalt sky, saturated projector colors
    sunDir: [0.35, 0.92, 0.25],
    skyTopHex: 0x1680f0,
    skyHorizonHex: 0x8de0ff,
    fogHex: 0xa2e2ff,
    groundHex: 0x3eb836,
    waterLevel: 1.0,
    teePos: [...place.teePos],
    targetPos: [...place.targetPos],
    mechanic: "standard",
    parShots: idx === 2 ? 4 : 3,
    targetDestructionPct: idx === 0 ? 32 : idx === 1 ? 35 : 38,
    groundAt: region1GroundY,
    stageVoxelBounds: { zMin: place.zMin, zMax: place.zMax },
    voxels: b.voxels,
    mobs: b.mobs,
  };
}

