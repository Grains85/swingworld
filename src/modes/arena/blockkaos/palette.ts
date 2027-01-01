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

  // Extended World-Building Palette (appended for 100% backwards compatibility)
  GRASS_DEEP: 32,
  GRASS_MOSS: 33,
  GRASS_SUNLIT: 34,
  PATH_EARTH: 35,
  PATH_PALE: 36,
  SOIL_RICH: 37,
  GRANITE_LIGHT: 38,
  GRANITE_COOL: 39,
  GRANITE_WET: 40,
  SLATE_BLUE: 41,
  BASALT: 42,
  BASALT_LIGHT: 43,
  BASALT_CAP: 44,
  ASH_STONE: 45,
  ASH_LIGHT: 46,
  MTN_NEAR_GREEN: 47,
  MTN_MID_BLUE: 48,
  MTN_FAR_BLUE: 49,
  MTN_SNOW_WARM: 50,
  MTN_VOLC_FAR: 51,
  MTN_VOLC_PEAK: 52,
  WATER_DEEP: 53,
  WATER_SHALLOW: 54,
  WATER_FOAM: 55,
  WATER_FALL: 56,
  LAVA_CRUST: 57,
  LAVA_HOT: 58,
  LAVA_STREAK: 59,
  PINE_DARK: 60,
  PINE_MID: 61,
  PINE_TIP: 62,
  BIRCH_BARK: 63,
  BIRCH_LEAF: 64,
  FLOWER_YELLOW: 65,
  FLOWER_PINK: 66,
  FLOWER_BLUE: 67,
  FLOWER_WHITE: 68,
  TIMBER_DARK: 69,
  TIMBER_WARM: 70,
  SHINGLE_RED: 71,
  SHINGLE_DARK: 72,
  WINDOW_GLOW: 73,
  SANDSTONE_WARM: 74,
  CLOUD_TOP: 75,
  CLOUD_SHADOW: 76,
  SMOKE_WARM: 77,
  SLIME_LIME: 78,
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
  // Extended World-Building Palette
  entry(VoxelMat.GRASS_DEEP, "grass_deep", 0x2f8c30, 0.88, 0.0, 0),
  entry(VoxelMat.GRASS_MOSS, "grass_moss", 0x4b9938, 0.86, 0.0, 0),
  entry(VoxelMat.GRASS_SUNLIT, "grass_sunlit", 0x76cc40, 0.82, 0.0, 0),
  entry(VoxelMat.PATH_EARTH, "path_earth", 0xb69a62, 0.90, 0.0, 0),
  entry(VoxelMat.PATH_PALE, "path_pale", 0xd2ba7e, 0.88, 0.0, 0),
  entry(VoxelMat.SOIL_RICH, "soil_rich", 0x754b29, 0.92, 0.0, 0),
  entry(VoxelMat.GRANITE_LIGHT, "granite_light", 0xb5b1a6, 0.78, 0.04, 0),
  entry(VoxelMat.GRANITE_COOL, "granite_cool", 0x828e9b, 0.80, 0.06, 0),
  entry(VoxelMat.GRANITE_WET, "granite_wet", 0x46515c, 0.42, 0.12, 0),
  entry(VoxelMat.SLATE_BLUE, "slate_blue", 0x627387, 0.76, 0.08, 0),
  entry(VoxelMat.BASALT, "basalt", 0x5c5e72, 0.70, 0.14, 0),
  entry(VoxelMat.BASALT_LIGHT, "basalt_light", 0x7c7e92, 0.68, 0.12, 0),
  entry(VoxelMat.BASALT_CAP, "basalt_cap", 0x9495a8, 0.66, 0.10, 0),
  entry(VoxelMat.ASH_STONE, "ash_stone", 0x9b948c, 0.84, 0.04, 0),
  entry(VoxelMat.ASH_LIGHT, "ash_light", 0xbcb3a6, 0.82, 0.02, 0),
  entry(VoxelMat.MTN_NEAR_GREEN, "mtn_near_green", 0x4c8a62, 0.88, 0.0, 0),
  entry(VoxelMat.MTN_MID_BLUE, "mtn_mid_blue", 0x6794bf, 0.86, 0.0, 0),
  entry(VoxelMat.MTN_FAR_BLUE, "mtn_far_blue", 0x8eb8de, 0.86, 0.0, 0.04),
  entry(VoxelMat.MTN_SNOW_WARM, "mtn_snow_warm", 0xf2f6fc, 0.76, 0.0, 0.06),
  entry(VoxelMat.MTN_VOLC_FAR, "mtn_volc_far", 0x7a6573, 0.84, 0.0, 0.04),
  entry(VoxelMat.MTN_VOLC_PEAK, "mtn_volc_peak", 0x9e746e, 0.82, 0.0, 0.06),
  entry(VoxelMat.WATER_DEEP, "water_deep", 0x106482, 0.16, 0.14, 0.06),
  entry(VoxelMat.WATER_SHALLOW, "water_shallow", 0x3ec6cc, 0.18, 0.10, 0.10),
  entry(VoxelMat.WATER_FOAM, "water_foam", 0xe8fcff, 0.50, 0.0, 0.24),
  entry(VoxelMat.WATER_FALL, "water_fall", 0x73daf0, 0.22, 0.08, 0.22),
  entry(VoxelMat.LAVA_CRUST, "lava_crust", 0x663e44, 0.78, 0.08, 0.08),
  entry(VoxelMat.LAVA_HOT, "lava_hot", 0xffa52b, 0.24, 0.0, 0.95),
  entry(VoxelMat.LAVA_STREAK, "lava_streak", 0xffe072, 0.20, 0.0, 1.0),
  entry(VoxelMat.PINE_DARK, "pine_dark", 0x1e6632, 0.86, 0.0, 0),
  entry(VoxelMat.PINE_MID, "pine_mid", 0x2c823d, 0.84, 0.0, 0),
  entry(VoxelMat.PINE_TIP, "pine_tip", 0x4ca64a, 0.82, 0.0, 0),
  entry(VoxelMat.BIRCH_BARK, "birch_bark", 0xebe6dc, 0.80, 0.0, 0),
  entry(VoxelMat.BIRCH_LEAF, "birch_leaf", 0x6ec244, 0.82, 0.0, 0),
  entry(VoxelMat.FLOWER_YELLOW, "flower_yellow", 0xffdc36, 0.65, 0.0, 0.10),
  entry(VoxelMat.FLOWER_PINK, "flower_pink", 0xff6b9d, 0.65, 0.0, 0.08),
  entry(VoxelMat.FLOWER_BLUE, "flower_blue", 0x54a8ff, 0.65, 0.0, 0.08),
  entry(VoxelMat.FLOWER_WHITE, "flower_white", 0xfcfaf2, 0.68, 0.0, 0.06),
  entry(VoxelMat.TIMBER_DARK, "timber_dark", 0x5c371c, 0.82, 0.0, 0),
  entry(VoxelMat.TIMBER_WARM, "timber_warm", 0xa86932, 0.78, 0.0, 0),
  entry(VoxelMat.SHINGLE_RED, "shingle_red", 0xb83c2a, 0.76, 0.02, 0),
  entry(VoxelMat.SHINGLE_DARK, "shingle_dark", 0x7d261c, 0.78, 0.02, 0),
  entry(VoxelMat.WINDOW_GLOW, "window_glow", 0xffd86e, 0.25, 0.0, 0.82),
  entry(VoxelMat.SANDSTONE_WARM, "sandstone_warm", 0xe6be74, 0.80, 0.0, 0),
  entry(VoxelMat.CLOUD_TOP, "cloud_top", 0xfcfaf5, 0.90, 0.0, 0.12),
  entry(VoxelMat.CLOUD_SHADOW, "cloud_shadow", 0xcce0f5, 0.90, 0.0, 0.06),
  entry(VoxelMat.SMOKE_WARM, "smoke_warm", 0xe3cfc4, 0.92, 0.0, 0.08),
  entry(VoxelMat.SLIME_LIME, "slime_lime", 0xa8f04a, 0.28, 0.0, 0),
];

export const VOXEL_FLAG_DESTRUCTIBLE = 1 << 0;
export const VOXEL_FLAG_TNT = 1 << 1;
export const VOXEL_FLAG_STATIC_PROP = 0;
export const VOXEL_FLAG_GLOW = 1 << 2;
export const VOXEL_FLAG_TARGET = 1 << 3;
export const VOXEL_FLAG_BANNER = 1 << 4;
// Breaks on contact but never counts towards structural damage or TNT chains.
export const VOXEL_FLAG_TREE = 1 << 6;
// BKVX bit 7 identifies pieces participating in a structure's staged collapse.
export const VOXEL_FLAG_STRUCTURE = 1 << 7;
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
  kind: "breach" | "tnt" | "bomb" | "mob" | "wreck" | "shatter";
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
  worldBuilt?: boolean;
  biome?: string;
  voxels: VoxelBlock[];
  /** Optional static chunked visible-face terrain/architecture meshes (shared with Unreal HQ). */
  terrainChunks?: VoxelChunkData[];
  mobs: VoxelMob[];
  /** Optional target greens for Range Scattered Greens / Classic */
  greens?: Array<{ name: string; x: number; y: number; z: number; radius: number; distM: number }>;
};

