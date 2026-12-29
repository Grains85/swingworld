import type { VoxelChunkData } from "./voxelChunkMesher";
// ============================================================================
// Blockkaos Trilogy — Open-Source Saturated PBR Voxel Palette
// Designed for high contrast & vivid readability on golf-simulator projectors
// under bright midday sun (both Unreal HQ & Three.js Web fallback).
// ============================================================================

export const VoxelMat = {
  GRASS: 0,
  GRASS_BRIGHT: 1,
  DIRT: 2,
  STONE: 3,
  STONE_DARK: 4,
  COBBLE: 5,
  SAND: 6,
  SANDSTONE: 7,
  WOOD: 8,
  PLANKS: 9,
  LEAVES: 10,
  LEAVES_GOLD: 11,
  WATER: 12,
  ICE: 13,
  SNOW: 14,
  GOLD: 15,
  TNT: 16,
  TNT_CORE: 17,
  OBSIDIAN: 18,
  LAVA: 19,
  CRYSTAL_CYAN: 20,
  CRYSTAL_MAGENTA: 21,
  BRICK_RED: 22,
  BANNER_RED: 23,
  BANNER_BLUE: 24,
  BANNER_GOLD: 25,
  ZOMBIE_SKIN: 26,
  ZOMBIE_SHIRT: 27,
  ZOMBIE_PANTS: 28,
  TARGET_WHITE: 29,
  TARGET_RED: 30,
  METAL_DARK: 31,
} as const;

export type VoxelMatId = (typeof VoxelMat)[keyof typeof VoxelMat];

export type VoxelPaletteEntry = {
  id: VoxelMatId;
  name: string;
  hex: number;
  r: number;
  g: number;
  b: number;
  rough: number;
  metal: number;
  emissive: number;
};

function rgb(hex: number): [number, number, number] {
  return [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
}

function entry(
  id: VoxelMatId,
  name: string,
  hex: number,
  rough = 0.78,
  metal = 0.0,
  emissive = 0.0,
): VoxelPaletteEntry {
  const [r, g, b] = rgb(hex);
  return { id, name, hex, r, g, b, rough, metal, emissive };
}

export const VOXEL_PALETTE: readonly VoxelPaletteEntry[] = [
  entry(VoxelMat.GRASS, "grass", 0x3eb836, 0.84),
  entry(VoxelMat.GRASS_BRIGHT, "grass_bright", 0x5ad442, 0.82),
  entry(VoxelMat.DIRT, "dirt", 0x8b5a2b, 0.90),
  entry(VoxelMat.STONE, "stone", 0x8e96a0, 0.78),
  entry(VoxelMat.STONE_DARK, "stone_dark", 0x5a626e, 0.82),
  entry(VoxelMat.COBBLE, "cobble", 0x767d88, 0.84),
  entry(VoxelMat.SAND, "sand", 0xf2d16b, 0.88),
  entry(VoxelMat.SANDSTONE, "sandstone", 0xe5b254, 0.82),
  entry(VoxelMat.WOOD, "wood", 0x7c4a24, 0.84),
  entry(VoxelMat.PLANKS, "planks", 0xc88e46, 0.76),
  entry(VoxelMat.LEAVES, "leaves", 0x269c34, 0.80),
  entry(VoxelMat.LEAVES_GOLD, "leaves_gold", 0xf5a623, 0.76),
  entry(VoxelMat.WATER, "water", 0x1b9ce5, 0.16, 0.05, 0.12),
  entry(VoxelMat.ICE, "ice", 0x6ce5ff, 0.18, 0.08, 0.18),
  entry(VoxelMat.SNOW, "snow", 0xf4f9ff, 0.72),
  entry(VoxelMat.GOLD, "gold", 0xffcf24, 0.25, 0.85, 0.22),
  entry(VoxelMat.TNT, "tnt", 0xe8281e, 0.62, 0.0, 0.15),
  entry(VoxelMat.TNT_CORE, "tnt_core", 0xffaa1d, 0.35, 0.0, 0.85),
  entry(VoxelMat.OBSIDIAN, "obsidian", 0x2b2438, 0.38, 0.18),
  entry(VoxelMat.LAVA, "lava", 0xff5a12, 0.25, 0.0, 1.35),
  entry(VoxelMat.CRYSTAL_CYAN, "crystal_cyan", 0x1eeeff, 0.14, 0.12, 1.15),
  entry(VoxelMat.CRYSTAL_MAGENTA, "crystal_magenta", 0xf038ff, 0.14, 0.12, 1.15),
  entry(VoxelMat.BRICK_RED, "brick_red", 0xc94132, 0.80),
  entry(VoxelMat.BANNER_RED, "banner_red", 0xff2b3a, 0.55, 0.0, 0.24),
  entry(VoxelMat.BANNER_BLUE, "banner_blue", 0x1e88ff, 0.55, 0.0, 0.24),
  entry(VoxelMat.BANNER_GOLD, "banner_gold", 0xffd62e, 0.45, 0.25, 0.32),
  entry(VoxelMat.ZOMBIE_SKIN, "zombie_skin", 0x58b847, 0.74),
  entry(VoxelMat.ZOMBIE_SHIRT, "zombie_shirt", 0x2b8ea8, 0.80),
  entry(VoxelMat.ZOMBIE_PANTS, "zombie_pants", 0x3b4278, 0.84),
  entry(VoxelMat.TARGET_WHITE, "target_white", 0xfafcff, 0.62),
  entry(VoxelMat.TARGET_RED, "target_red", 0xff2424, 0.56, 0.0, 0.16),
  entry(VoxelMat.METAL_DARK, "metal_dark", 0x3e4652, 0.35, 0.78),
];

export const VOXEL_FLAG_DESTRUCTIBLE = 1 << 0;
export const VOXEL_FLAG_TNT = 1 << 1;
export const VOXEL_FLAG_GLOW = 1 << 2;
export const VOXEL_FLAG_TARGET = 1 << 3;
export const VOXEL_FLAG_BANNER = 1 << 4;
export const VOXEL_FLAG_BOSS = 1 << 5;

export type VoxelBlock = {
  /** World center in metres (game axes: x right, y up, z back; tee looks toward -z). */
  x: number;
  y: number;
  z: number;
  /** Dimensions in metres. */
  sx: number;
  sy: number;
  sz: number;
  mat: VoxelMatId;
  flags: number;
  /** Runtime state: intact or destroyed. */
  alive: boolean;
  /** Optional target/group tag (e.g. "green-1", "boss", "tower-3"). */
  tag?: string;
  /** Optional hit points for armored/boss blocks (default 1). */
  hp?: number;
};

export const MobKind = {
  ZOMBIE: 0,
  CREEPER: 1,
  SKELETON: 2,
  GOLEM: 3,
  SLIME: 4,
  VILLAGER: 5,
  DRAGON: 6,
} as const;

export type MobKindId = (typeof MobKind)[keyof typeof MobKind];

export type VoxelMob = {
  id: number;
  kind: MobKindId;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  scale: number;
  alive: boolean;
  blasted: boolean;
  hp: number;
  maxHp: number;
  speed: number;
  homeX: number;
  homeZ: number;
  patrolR: number;
  phase: number;
};

export type VoxelExplosionEvent = {
  x: number;
  y: number;
  z: number;
  radius: number;
  power: number;
  kind: "tnt" | "bomb" | "mob" | "wreck" | "shatter";
  colorHex?: number;
};

export type TrilogyModeId = "story" | "bomb" | "range";

export type VoxelSceneSpec = {
  mode: TrilogyModeId;
  stageId: string;
  stageIndex: number;
  stageCount: number;
  titleSv: string;
  titleEn: string;
  subtitleSv: string;
  subtitleEn: string;
  objectiveSv: string;
  objectiveEn: string;
  /** Bright midday sun direction [x, y, z] in game axes. */
  sunDir: [number, number, number];
  skyTopHex: number;
  skyHorizonHex: number;
  fogHex: number;
  groundHex: number;
  waterLevel: number;
  teePos: [number, number, number];
  targetPos: [number, number, number];
  /** Special stage mechanics */
  mechanic: "standard" | "wrecking-ball" | "tnt-globe-500" | "mobs-blast-500" | "range-classic" | "range-aerial" | "range-zombie" | "range-greens" | "range-volcano";
  /** Optional camera zoom-out point during giant detonations (game axes). */
  epicCamPos?: [number, number, number];
  epicCamLook?: [number, number, number];
  /** Par / target shots or score threshold for stars */
  parShots: number;
  targetDestructionPct?: number;
  /** Optional continuous region identifier (e.g. Story Region 1). */
  regionId?: string;
  /** Optional terrain heightfield (metres) for elevated worlds. */
  groundAt?: (x: number, z: number) => number;
  /** Optional Z bounds for counting stage-local destructibles in a shared region world. */
  stageVoxelBounds?: { zMin: number; zMax: number };
  /** Bomb only: profile-dependent target scale and index where level-specific content starts. */
  targetScale?: number;
  bombContentStart?: number;
  voxels: VoxelBlock[];
  /** Optional static chunked visible-face terrain/architecture meshes (shared with Unreal HQ). */
  terrainChunks?: VoxelChunkData[];
  mobs: VoxelMob[];
  /** Optional target greens for Range Scattered Greens / Classic */
  greens?: Array<{ name: string; x: number; y: number; z: number; radius: number; distM: number }>;
};

