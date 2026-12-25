import * as THREE from "three";
import { L } from "../../../i18n/index";
import {
  Block,
  FLUID_BLOCKS,
  OPAQUE_BLOCKS,
  STRUCTURAL_BLOCKS,
  createBlockMaterials,
  getWorldTheme,
  hash2,
  tintBlockMaterials,
  type BlockId,
  type BlockMaterialPalette,
  type PlayMode,
  type WorldId,
  type WorldTheme,
} from "./worlds";
import { DEMOLISH_AT, type LandmarkKind } from "./missions";

export type VoxelHit = {
  ix: number;
  iy: number;
  iz: number;
  id: BlockId;
  x: number;
  y: number;
  z: number;
  collapsed?: boolean;
};

export type BlastResult = {
  solids: number;
  fluid: number;
  bonus: number;
  collapsed: number;
  tntPos: { x: number; y: number; z: number }[];
  newlyDemolished: LandmarkInfo[];
};

export type LandmarkInfo = {
  id: string;
  name: string;
  x: number;
  z: number;
  radius: number;
  initialBlocks: number;
  remainingBlocks: number;
  demolished: boolean;
  /** It is not brought under this many blocks for now (a boss, while a ball is in play); its dynamite goes all the same. */
  guard?: number;
  /** What kind of building it is (the open world's landmarks; the mission card draws it). */
  kind?: LandmarkKind;
};

/** Where a landmark stands now: its box in metres, the blocks left in it, and its dynamite. */
export type LandmarkShape = {
  count: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  centerX: number;
  centerZ: number;
  /** From its middle to its farthest corner, over the ground. */
  radius: number;
  tnt: { x: number; y: number; z: number }[];
};

export type SafeLie = {
  x: number;
  y: number;
  z: number;
  nudged: boolean;
};

/** What stands between a ball and a building (see BlockWorld.lookAlongLane). */
export type LaneView = {
  /** How far the land rises over what a ball and the eye clear, in metres; 0 when it does not. */
  hill: number;
  /** Another building stands in the way. */
  building: boolean;
};

/** A boss on its way up out of the ground. */
export type BossSite = {
  lm: LandmarkInfo;
  x: number;
  z: number;
  baseY: number;
  topY: number;
  /** The way its face is turned, over the ground. */
  faceX: number;
  faceZ: number;
};

/**
 * The boss: an angry head of blocks, seen from the front, top row first. w wall, a crown, b brow,
 * s the white of an eye and a tooth, p pupil, m the dark of its mouth, T dynamite.
 */
const BOSS_FACE: readonly string[] = [
  "a...a...a",
  "aa.aaa.aa",
  "wwwwwwwww",
  "bbwwwwwbb",
  "wbbwwwbbw",
  "wsswwwssw",
  "wspwwwpsw",
  "wwwwwwwww",
  "wsmsmsmsw",
  "wmmmTmmmw",
  "wwwwwwwww",
];
const BOSS_DEPTH = 5;

type RangeChunk = {
  cx: number;
  cz: number;
  ix0: number;
  ix1: number;
  iz0: number;
  iz1: number;
  dirty: boolean;
  meshes: Map<BlockId, THREE.InstancedMesh>;
};

type OpenChunk = {
  key: string;
  cx: number;
  cz: number;
  voxels: Uint8Array;
  landmarkMask: Uint8Array;
  landmarkKey: string | null;
  dirty: boolean;
  meshes: Map<BlockId, THREE.InstancedMesh>;
};

const ALL_RENDER_BLOCKS: readonly BlockId[] = [...OPAQUE_BLOCKS, ...FLUID_BLOCKS];

/**
 * The home village: the buildings the players have found (core/collection.ts, the village, in that
 * order), a street of them on either side of the way from the first tee to the gate, clear of the
 * line itself. Where each stands (its far left corner, in metres from the tee) and what it is built
 * of. No dynamite in these: a topped shot does not take the village with it.
 */
type HomeBuilding = { x: number; z: number; shape: "house" | "tower" | "light" | "keep"; w: number; d: number; h: number; wall: BlockId; roof: BlockId };
const HOME_VILLAGE: readonly HomeBuilding[] = [
  { x: -10.5, z: -31.5, shape: "house", w: 3, d: 3, h: 3, wall: Block.WOOD, roof: Block.PLANKS }, // the hut
  { x: 7.5, z: -33, shape: "house", w: 4, d: 4, h: 3, wall: Block.PLANKS, roof: Block.COBBLE }, // the cottage
  { x: -21, z: -34.5, shape: "house", w: 5, d: 4, h: 4, wall: Block.SANDSTONE, roof: Block.PLANKS }, // the bakery
  { x: 15, z: -34.5, shape: "house", w: 6, d: 4, h: 4, wall: Block.PLANKS, roof: Block.WOOD }, // the barn
  { x: -12, z: -45, shape: "house", w: 4, d: 4, h: 3, wall: Block.COBBLE, roof: Block.OBSIDIAN }, // the forge
  { x: 9, z: -45, shape: "tower", w: 3, d: 3, h: 7, wall: Block.COBBLE, roof: Block.PLANKS }, // the watchtower
  { x: -21, z: -46.5, shape: "light", w: 3, d: 3, h: 10, wall: Block.SNOW, roof: Block.GOLD }, // the lighthouse
  { x: 15, z: -48, shape: "keep", w: 5, d: 5, h: 5, wall: Block.STONE, roof: Block.GOLD }, // the castle
];
/** Buildings the home village can hold. */
export const HOME_VILLAGE_SIZE = HOME_VILLAGE.length;

// Open-world streaming constants: 30x30 chunks of 32x32 voxels @ 1.5m = 1,440m x 1,440m (~64x area of 180x180m)
const OPEN_VOXEL_SIZE = 1.5;
const OPEN_CHUNK_VOXELS = 32;
const OPEN_CHUNK_WORLD = OPEN_CHUNK_VOXELS * OPEN_VOXEL_SIZE; // 48m
const OPEN_HEIGHT = 20;
const OPEN_CHUNK_HALF = 15; // cx, cz in [-15 .. 14] -> 30 chunks -> 1,440m
const OPEN_STREAM_RADIUS = 3; // 7x7 = 49 chunks = 336m x 336m loaded around focus
const OPEN_UNLOAD_RADIUS = 4;

function smoothNoise(x: number, z: number): number {
  const x0 = Math.floor(x);
  const z0 = Math.floor(z);
  const fx = x - x0;
  const fz = z - z0;
  const sx = fx * fx * (3 - 2 * fx);
  const sz = fz * fz * (3 - 2 * fz);
  const n00 = hash2(x0, z0);
  const n10 = hash2(x0 + 1, z0);
  const n01 = hash2(x0, z0 + 1);
  const n11 = hash2(x0 + 1, z0 + 1);
  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sz;
}

function fbm(x: number, z: number): number {
  return (
    smoothNoise(x, z) * 0.55 +
    smoothNoise(x * 2.1, z * 2.1) * 0.28 +
    smoothNoise(x * 4.3, z * 4.3) * 0.17
  );
}

/** How much of a lava lake makes lava, and how much its shore (see lavaLake). */
const LAKE_EDGE = 0.5;
const LAKE_SHORE = 0.44;

function chunkKey(cx: number, cz: number): string {
  return cx + "," + cz;
}

function mod(n: number, m: number): number {
  return ((n % m) + m) % m;
}

export class BlockWorld {
  readonly group = new THREE.Group();
  theme: WorldTheme = getWorldTheme(0);
  playMode: PlayMode = "open";
  /** The time round the worlds: every round has its own buildings (the gate before the tee is always there). */
  round = 0;

  voxelSize = 1;
  width = 60;
  height = 24;
  depth = 104;
  originX = -30;
  originZ = -82;
  seaLevel = 5;
  teeSurface = 5;
  spawnX = 0;
  spawnZ = 3.2;

  // Range mode flat grid
  voxels = new Uint8Array(1);
  landmarkMap = new Int8Array(1);
  landmarks: LandmarkInfo[] = [];
  solidCount = 0;

  // Open-world streamed chunk state
  private readonly openChunks = new Map<string, OpenChunk>();
  private readonly destroyedDiffs = new Map<string, Set<number>>();
  private readonly landmarkRegistry = new Map<string, LandmarkInfo>();
  private activeBuildChunk: OpenChunk | null = null;
  private activeBuildLandmark: LandmarkInfo | null = null;
  private activeBuildIsNewLandmark = false;
  /** The boss's blocks not yet out of the ground, the lowest layer first. */
  private bossLayers: { ix: number; iy: number; iz: number; id: BlockId }[][] = [];
  private bossKey: string | null = null;
  /** Buildings standing in the home village (see HOME_VILLAGE). */
  private villageCount = 0;

  private readonly palette: BlockMaterialPalette;
  private readonly unitBox = new THREE.BoxGeometry(1, 1, 1);
  private readonly dummy = new THREE.Object3D();
  private rangeChunks: RangeChunk[] = [];
  private chunksX = 2;
  private chunksZ = 3;
  private activeLandmarkIdx = -1;

  constructor(worldId: WorldId = "gron-borg", playMode: PlayMode = "open") {
    this.palette = createBlockMaterials();
    this.generate(worldId, playMode);
  }

  get minX(): number {
    return this.playMode === "open"
      ? -OPEN_CHUNK_HALF * OPEN_CHUNK_WORLD - OPEN_CHUNK_WORLD / 2
      : this.originX;
  }

  get maxX(): number {
    return this.playMode === "open"
      ? OPEN_CHUNK_HALF * OPEN_CHUNK_WORLD - OPEN_CHUNK_WORLD / 2
      : this.originX + this.width * this.voxelSize;
  }

  get minZ(): number {
    return this.playMode === "open"
      ? -OPEN_CHUNK_HALF * OPEN_CHUNK_WORLD - OPEN_CHUNK_WORLD / 2
      : this.originZ;
  }

  get maxZ(): number {
    return this.playMode === "open"
      ? OPEN_CHUNK_HALF * OPEN_CHUNK_WORLD - OPEN_CHUNK_WORLD / 2
      : this.originZ + this.depth * this.voxelSize;
  }

  get totalWorldSizeM(): number {
    return this.playMode === "open" ? OPEN_CHUNK_HALF * 2 * OPEN_CHUNK_WORLD : this.depth * this.voxelSize;
  }

  /** No ball is set down on land higher than this (findSafeLie). */
  get maxLieY(): number {
    return (this.seaLevel + 6.5) * this.voxelSize;
  }

  /** The height of the land a landmark was built on, in metres. */
  landmarkGroundY(lm: LandmarkInfo): number {
    return this.terrainHeight(lm.x, lm.z) * this.voxelSize;
  }

  get loadedChunkCount(): number {
    return this.playMode === "open" ? this.openChunks.size : this.rangeChunks.length;
  }

  get destroyedDiffCount(): number {
    let total = 0;
    for (const set of this.destroyedDiffs.values()) total += set.size;
    return total;
  }

  index(ix: number, iy: number, iz: number): number {
    return ix + iz * this.width + iy * this.width * this.depth;
  }

  private openLocalIndex(lx: number, iy: number, lz: number): number {
    return lx + lz * OPEN_CHUNK_VOXELS + iy * OPEN_CHUNK_VOXELS * OPEN_CHUNK_VOXELS;
  }

  inBounds(ix: number, iy: number, iz: number): boolean {
    if (this.playMode === "open") {
      return iy >= 0 && iy < OPEN_HEIGHT;
    }
    return ix >= 0 && iy >= 0 && iz >= 0 && ix < this.width && iy < this.height && iz < this.depth;
  }

  isSolid(id: BlockId): boolean {
    return id !== Block.AIR && id !== Block.WATER && id !== Block.LAVA;
  }

  isFluid(id: BlockId): boolean {
    return id === Block.WATER || id === Block.LAVA;
  }

  worldToVoxel(x: number, y: number, z: number): { ix: number; iy: number; iz: number } {
    if (this.playMode === "open") {
      return {
        ix: Math.floor((x + OPEN_CHUNK_WORLD / 2) / OPEN_VOXEL_SIZE),
        iy: Math.floor(y / OPEN_VOXEL_SIZE),
        iz: Math.floor((z + OPEN_CHUNK_WORLD / 2) / OPEN_VOXEL_SIZE),
      };
    }
    return {
      ix: Math.floor((x - this.originX) / this.voxelSize),
      iy: Math.floor(y / this.voxelSize),
      iz: Math.floor((z - this.originZ) / this.voxelSize),
    };
  }

  voxelCenter(ix: number, iy: number, iz: number): THREE.Vector3 {
    if (this.playMode === "open") {
      return new THREE.Vector3(
        -OPEN_CHUNK_WORLD / 2 + (ix + 0.5) * OPEN_VOXEL_SIZE,
        (iy + 0.5) * OPEN_VOXEL_SIZE,
        -OPEN_CHUNK_WORLD / 2 + (iz + 0.5) * OPEN_VOXEL_SIZE,
      );
    }
    return new THREE.Vector3(
      this.originX + (ix + 0.5) * this.voxelSize,
      (iy + 0.5) * this.voxelSize,
      this.originZ + (iz + 0.5) * this.voxelSize,
    );
  }

  private worldToChunkCoord(x: number, z: number): { cx: number; cz: number } {
    return {
      cx: Math.floor((x + OPEN_CHUNK_WORLD / 2) / OPEN_CHUNK_WORLD),
      cz: Math.floor((z + OPEN_CHUNK_WORLD / 2) / OPEN_CHUNK_WORLD),
    };
  }

  private openVoxelToChunk(ix: number, iz: number): { cx: number; cz: number; lx: number; lz: number } {
    const cx = Math.floor(ix / OPEN_CHUNK_VOXELS);
    const cz = Math.floor(iz / OPEN_CHUNK_VOXELS);
    return {
      cx,
      cz,
      lx: mod(ix, OPEN_CHUNK_VOXELS),
      lz: mod(iz, OPEN_CHUNK_VOXELS),
    };
  }

  get(ix: number, iy: number, iz: number): BlockId {
    if (this.playMode === "open") {
      if (iy < 0 || iy >= OPEN_HEIGHT) return Block.AIR;
      const { cx, cz, lx, lz } = this.openVoxelToChunk(ix, iz);
      const chunk = this.openChunks.get(chunkKey(cx, cz));
      if (!chunk) return Block.AIR;
      return chunk.voxels[this.openLocalIndex(lx, iy, lz)] as BlockId;
    }
    if (!this.inBounds(ix, iy, iz)) return Block.AIR;
    return this.voxels[this.index(ix, iy, iz)] as BlockId;
  }

  groundHeight(x: number, z: number): number {
    if (this.playMode === "open") {
      const { ix, iz } = this.worldToVoxel(x, 0, z);
      const { cx, cz, lx, lz } = this.openVoxelToChunk(ix, iz);
      const chunk = this.openChunks.get(chunkKey(cx, cz));
      if (!chunk) {
        return this.terrainHeight(x, z) * OPEN_VOXEL_SIZE;
      }
      for (let iy = OPEN_HEIGHT - 1; iy >= 0; iy--) {
        if (this.isSolid(chunk.voxels[this.openLocalIndex(lx, iy, lz)] as BlockId)) {
          return (iy + 1) * OPEN_VOXEL_SIZE;
        }
      }
      return OPEN_VOXEL_SIZE;
    }
    const { ix, iz } = this.worldToVoxel(x, 0, z);
    if (ix < 0 || iz < 0 || ix >= this.width || iz >= this.depth) return this.teeSurface * this.voxelSize;
    for (let iy = this.height - 1; iy >= 0; iy--) {
      if (this.isSolid(this.get(ix, iy, iz))) return (iy + 1) * this.voxelSize;
    }
    return 0;
  }

  terrainVoxelHeight(x: number, z: number): number {
    return this.terrainHeight(x, z);
  }

  /** Highest solid surface at or below y (so horizontal flight into a tall wall doesn't snap onto its roof). */
  surfaceBelow(x: number, y: number, z: number): number {
    const startIy = Math.min(
      this.height - 1,
      Math.max(0, Math.floor((y + 0.35 * this.voxelSize) / this.voxelSize)),
    );
    if (this.playMode === "open") {
      const { ix, iz } = this.worldToVoxel(x, 0, z);
      const { cx, cz, lx, lz } = this.openVoxelToChunk(ix, iz);
      const chunk = this.openChunks.get(chunkKey(cx, cz));
      if (!chunk) {
        return this.terrainHeight(x, z) * OPEN_VOXEL_SIZE;
      }
      for (let iy = Math.min(OPEN_HEIGHT - 1, startIy); iy >= 0; iy--) {
        if (this.isSolid(chunk.voxels[this.openLocalIndex(lx, iy, lz)] as BlockId)) {
          return (iy + 1) * OPEN_VOXEL_SIZE;
        }
      }
      return OPEN_VOXEL_SIZE;
    }
    const { ix, iz } = this.worldToVoxel(x, 0, z);
    if (ix < 0 || iz < 0 || ix >= this.width || iz >= this.depth) return this.teeSurface * this.voxelSize;
    for (let iy = startIy; iy >= 0; iy--) {
      if (this.isSolid(this.get(ix, iy, iz))) return (iy + 1) * this.voxelSize;
    }
    return 0;
  }

  hasFluidAt(x: number, z: number): boolean {
    if (this.playMode === "open") {
      const { ix, iz } = this.worldToVoxel(x, 0, z);
      const { cx, cz, lx, lz } = this.openVoxelToChunk(ix, iz);
      const chunk = this.openChunks.get(chunkKey(cx, cz));
      if (!chunk) return this.inFluidChannel(x, z);
      for (let iy = OPEN_HEIGHT - 1; iy >= 0; iy--) {
        const id = chunk.voxels[this.openLocalIndex(lx, iy, lz)] as BlockId;
        if (this.isFluid(id)) return true;
        if (this.isSolid(id)) return false;
      }
      return false;
    }
    const { ix, iz } = this.worldToVoxel(x, 0, z);
    if (ix < 0 || iz < 0 || ix >= this.width || iz >= this.depth) return false;
    for (let iy = this.height - 1; iy >= 0; iy--) {
      const id = this.get(ix, iy, iz);
      if (this.isFluid(id)) return true;
      if (this.isSolid(id)) return false;
    }
    return false;
  }

  findSafeLie(x: number, z: number): SafeLie {
    const margin = this.playMode === "open" ? 28 : 6;
    const cx = THREE.MathUtils.clamp(x, this.minX + margin, this.maxX - margin);
    const cz = THREE.MathUtils.clamp(z, this.minZ + margin, this.maxZ - margin);

    if (this.playMode === "open") {
      this.streamAround(cx, cz, 16);
    }

    const isGoodSpot = (tx: number, tz: number): number | null => {
      if (tx < this.minX + margin || tx > this.maxX - margin || tz < this.minZ + margin || tz > this.maxZ - margin) {
        return null;
      }
      if (this.hasFluidAt(tx, tz)) return null;
      const gy = this.groundHeight(tx, tz);
      if (gy < this.voxelSize * 2) return null;
      if (gy > this.maxLieY) return null;
      const n1 = this.groundHeight(tx + this.voxelSize * 1.2, tz);
      const n2 = this.groundHeight(tx - this.voxelSize * 1.2, tz);
      const n3 = this.groundHeight(tx, tz + this.voxelSize * 1.2);
      const n4 = this.groundHeight(tx, tz - this.voxelSize * 1.2);
      const maxDiff = Math.max(Math.abs(n1 - gy), Math.abs(n2 - gy), Math.abs(n3 - gy), Math.abs(n4 - gy));
      if (maxDiff > this.voxelSize * 2.5) return null;
      return gy;
    };

    const directY = isGoodSpot(cx, cz);
    if (directY !== null && Math.hypot(cx - x, cz - z) < 0.5) {
      return { x: cx, y: directY, z: cz, nudged: false };
    }
    if (directY !== null) {
      return { x: cx, y: directY, z: cz, nudged: true };
    }

    for (let r = 2; r <= 32; r += 2.5) {
      for (let a = 0; a < 12; a++) {
        const ang = (a / 12) * Math.PI * 2;
        const tx = cx + Math.cos(ang) * r;
        const tz = cz + Math.sin(ang) * r;
        const gy = isGoodSpot(tx, tz);
        if (gy !== null) return { x: tx, y: gy, z: tz, nudged: true };
      }
    }

    const fallbackY = Math.max(this.teeSurface * this.voxelSize, this.groundHeight(this.spawnX, this.spawnZ));
    return { x: this.spawnX, y: fallbackY, z: this.spawnZ, nudged: true };
  }

  /**
   * @param weigh how many times farther off than it is a landmark counts in the choice (the
   *   distance returned is the true one); left out, the nearest is the nearest.
   */
  nearestIntactLandmark(
    x: number,
    z: number,
    weigh?: (lm: LandmarkInfo) => number,
  ): { landmark: LandmarkInfo; distance: number } | null {
    const source: Iterable<LandmarkInfo> =
      this.playMode === "open" ? this.getLoadedLandmarks() : this.landmarks;
    let best: LandmarkInfo | null = null;
    let bestDist = Infinity;
    for (const lm of source) {
      if (lm.demolished || lm.remainingBlocks <= 0) continue;
      const d = Math.hypot(lm.x - x, lm.z - z) * (weigh ? weigh(lm) : 1);
      if (d < bestDist) {
        bestDist = d;
        best = lm;
      }
    }
    if (best) return { landmark: best, distance: Math.hypot(best.x - x, best.z - z) };
    if (!best) {
      for (const lm of source) {
        const d = Math.hypot(lm.x - x, lm.z - z);
        if (d < bestDist) {
          bestDist = d;
          best = lm;
        }
      }
    }
    return best ? { landmark: best, distance: bestDist } : null;
  }

  private getLoadedLandmarks(): LandmarkInfo[] {
    const list: LandmarkInfo[] = [];
    for (const chunk of this.openChunks.values()) {
      if (!chunk.landmarkKey) continue;
      const lm = this.landmarkRegistry.get(chunk.landmarkKey);
      if (lm) list.push(lm);
    }
    return list;
  }

  demolishedCount(): number {
    if (this.playMode === "open") {
      let n = 0;
      for (const lm of this.landmarkRegistry.values()) if (lm.demolished) n += 1;
      return n;
    }
    let n = 0;
    for (const lm of this.landmarks) if (lm.demolished) n += 1;
    return n;
  }

  discoveredLandmarkCount(): number {
    return this.playMode === "open" ? this.landmarkRegistry.size : this.landmarks.length;
  }

  generate(worldId: WorldId = this.theme.id, playMode: PlayMode = this.playMode): void {
    this.theme = getWorldTheme(worldId);
    this.playMode = playMode;
    tintBlockMaterials(this.palette, this.theme);
    this.clearAllChunks();
    this.destroyedDiffs.clear();
    this.landmarkRegistry.clear();
    this.landmarks = [];
    this.activeLandmarkIdx = -1;
    this.bossLayers = [];
    this.bossKey = null;

    if (playMode === "open") {
      this.voxelSize = OPEN_VOXEL_SIZE;
      this.height = OPEN_HEIGHT;
      this.seaLevel = 4;
      this.teeSurface = 4;
      this.spawnX = 0;
      this.spawnZ = 0;
      this.voxels = new Uint8Array(1);
      this.landmarkMap = new Int8Array(1);
      this.solidCount = 0;
      this.streamAround(this.spawnX, this.spawnZ, (OPEN_STREAM_RADIUS * 2 + 1) ** 2);
      return;
    }

    // Range mode: full-scale 180m x 300m driving range (276m ahead of tee)
    this.voxelSize = 1.5;
    this.width = 120;
    this.height = 22;
    this.depth = 200;
    this.originX = -90;
    this.originZ = -270;
    this.seaLevel = 4;
    this.teeSurface = 4;
    this.spawnX = 0;
    this.spawnZ = 6;
    this.chunksX = 4;
    this.chunksZ = 6;

    const total = this.width * this.height * this.depth;
    this.voxels = new Uint8Array(total);
    this.landmarkMap = new Int8Array(total);
    this.landmarkMap.fill(-1);

    this.initRangeChunks();
    this.generateRangeTerrain();
    this.flattenRangeSpawn();
    this.plantRangeNature();
    this.buildRangeLandmarks();
    this.recountRangeSolids();
    this.rebuildAllRangeChunks();
  }

  streamAround(x: number, z: number, maxNewChunks = 3): number {
    if (this.playMode !== "open") return 0;
    const { cx: fcx, cz: fcz } = this.worldToChunkCoord(x, z);

    // 1. Unload distant chunks cleanly
    for (const [key, chunk] of this.openChunks) {
      // the boss is not built with its part of the world: while it stands that part stays
      if (key === this.bossKey && !this.landmarkRegistry.get(key)?.demolished) continue;
      if (
        Math.abs(chunk.cx - fcx) > OPEN_UNLOAD_RADIUS ||
        Math.abs(chunk.cz - fcz) > OPEN_UNLOAD_RADIUS
      ) {
        this.unloadOpenChunk(key, chunk);
      }
    }

    // 2. Gather missing chunks within active streaming radius, sorted nearest-first
    const needed: { cx: number; cz: number; dist2: number }[] = [];
    for (let dz = -OPEN_STREAM_RADIUS; dz <= OPEN_STREAM_RADIUS; dz++) {
      for (let dx = -OPEN_STREAM_RADIUS; dx <= OPEN_STREAM_RADIUS; dx++) {
        const cx = fcx + dx;
        const cz = fcz + dz;
        if (cx < -OPEN_CHUNK_HALF || cx >= OPEN_CHUNK_HALF || cz < -OPEN_CHUNK_HALF || cz >= OPEN_CHUNK_HALF) {
          continue;
        }
        if (this.openChunks.has(chunkKey(cx, cz))) continue;
        needed.push({ cx, cz, dist2: dx * dx + dz * dz });
      }
    }

    if (needed.length === 0) return 0;
    needed.sort((a, b) => a.dist2 - b.dist2);

    const count = Math.min(maxNewChunks, needed.length);
    const loaded: OpenChunk[] = [];
    for (let i = 0; i < count; i++) {
      const chunk = this.createOpenChunk(needed[i].cx, needed[i].cz);
      this.openChunks.set(chunk.key, chunk);
      loaded.push(chunk);
    }

    for (const chunk of loaded) {
      this.rebuildOpenChunk(chunk);
    }
    this.landmarks = this.getLoadedLandmarks();
    return loaded.length;
  }

  private unloadOpenChunk(key: string, chunk: OpenChunk): void {
    for (const mesh of chunk.meshes.values()) {
      this.group.remove(mesh);
    }
    chunk.meshes.clear();
    this.openChunks.delete(key);
  }

  private createOpenChunk(cx: number, cz: number): OpenChunk {
    const key = chunkKey(cx, cz);
    const total = OPEN_CHUNK_VOXELS * OPEN_HEIGHT * OPEN_CHUNK_VOXELS;
    const chunk: OpenChunk = {
      key,
      cx,
      cz,
      voxels: new Uint8Array(total),
      landmarkMask: new Uint8Array(total),
      landmarkKey: null,
      dirty: true,
      meshes: new Map(),
    };

    const baseIx = cx * OPEN_CHUNK_VOXELS;
    const baseIz = cz * OPEN_CHUNK_VOXELS;
    const themeId = this.theme.id;
    const fluid = this.theme.fluidBlock;

    // 1. Deterministic terrain & fluid
    for (let lz = 0; lz < OPEN_CHUNK_VOXELS; lz++) {
      for (let lx = 0; lx < OPEN_CHUNK_VOXELS; lx++) {
        const c = this.voxelCenter(baseIx + lx, 0, baseIz + lz);
        const h = this.terrainHeight(c.x, c.z);
        const inFluid = this.inFluidChannel(c.x, c.z);
        const shore = inFluid || this.nearFluid(c.x, c.z);

        for (let iy = 0; iy < OPEN_HEIGHT; iy++) {
          let id: BlockId = Block.AIR;
          if (iy < h) {
            if (themeId === "oken-pyramider") {
              id = iy >= h - 3 ? Block.SAND : Block.SANDSTONE;
            } else if (themeId === "isrike") {
              if (iy === h - 1) id = shore ? Block.ICE : Block.SNOW;
              else if (iy >= h - 3) id = Block.ICE;
              else id = Block.STONE;
            } else if (themeId === "lavaborg") {
              if (iy === h - 1) id = shore ? Block.OBSIDIAN : this.lavaVein(c.x, c.z) ? Block.MAGMA : iy >= this.seaLevel + 3 ? Block.OBSIDIAN : Block.STONE;
              else if (iy >= h - 2) id = Block.STONE;
              else id = Block.OBSIDIAN;
            } else {
              if (iy === h - 1) id = shore ? Block.SAND : iy >= this.seaLevel + 5 ? Block.STONE : Block.GRASS;
              else if (iy >= h - 3) id = shore ? Block.SAND : Block.DIRT;
              else id = Block.STONE;
            }
          } else if (inFluid && iy < this.seaLevel) {
            id = fluid;
          }
          if (id !== Block.AIR) {
            chunk.voxels[this.openLocalIndex(lx, iy, lz)] = id;
          }
        }
      }
    }

    // 2. Flatten spawn area in chunk (0, 0)
    if (cx === 0 && cz === 0) {
      const topBlock: BlockId =
        themeId === "oken-pyramider"
          ? Block.SAND
          : themeId === "isrike"
            ? Block.SNOW
            : themeId === "lavaborg"
              ? Block.STONE
              : Block.GRASS;
      const subBlock: BlockId =
        themeId === "oken-pyramider"
          ? Block.SANDSTONE
          : themeId === "isrike"
            ? Block.ICE
            : themeId === "lavaborg"
              ? Block.OBSIDIAN
              : Block.DIRT;
      for (let lz = 0; lz < OPEN_CHUNK_VOXELS; lz++) {
        for (let lx = 0; lx < OPEN_CHUNK_VOXELS; lx++) {
          const c = this.voxelCenter(baseIx + lx, 0, baseIz + lz);
          if (Math.hypot(c.x - this.spawnX, c.z - this.spawnZ) > 12) continue;
          for (let iy = 0; iy < OPEN_HEIGHT; iy++) {
            const id =
              iy < this.teeSurface - 2
                ? Block.STONE
                : iy < this.teeSurface - 1
                  ? subBlock
                  : iy < this.teeSurface
                    ? topBlock
                    : Block.AIR;
            chunk.voxels[this.openLocalIndex(lx, iy, lz)] = id;
          }
        }
      }
    }

    // 3. Deterministic nature (trees / palms / pines / basalt spires)
    this.activeBuildChunk = chunk;
    this.activeBuildLandmark = null;
    this.activeBuildIsNewLandmark = false;

    for (let lz = 3; lz < OPEN_CHUNK_VOXELS - 3; lz += 2) {
      for (let lx = 3; lx < OPEN_CHUNK_VOXELS - 3; lx += 2) {
        const gix = baseIx + lx;
        const giz = baseIz + lz;
        const c = this.voxelCenter(gix, 0, giz);
        if (Math.hypot(c.x - this.spawnX, c.z - this.spawnZ) < 22) continue;
        if (Math.abs(c.x - this.spawnX) < 14 && c.z > this.spawnZ - 6 && c.z < this.spawnZ + 24) continue;
        if (this.inFluidChannel(c.x, c.z)) continue;
        const r = hash2(gix * 1.7 + 3, giz * 2.3 + 5);
        if (r < 0.976) continue;
        const gy = this.openChunkGroundVoxelY(chunk, lx, lz);
        if (gy < 3 || gy > OPEN_HEIGHT - 7) continue;
        this.plantSingleTree(gix, gy, giz);
      }
    }

    // 4. Deterministic landmark for this chunk (guaranteed postcard vista near spawn + ~48% density across all 900 chunks!)
    this.maybeBuildOpenChunkLandmark(chunk);
    this.clearNatureInLandmark(chunk);
    this.activeBuildLandmark = null;
    this.buildHomeVillage(0, this.villageCount);

    this.activeBuildChunk = null;
    this.activeBuildLandmark = null;
    this.activeBuildIsNewLandmark = false;

    // 5. Re-apply persistent crater/collapse diffs for this chunk!
    const diffs = this.destroyedDiffs.get(key);
    if (diffs && diffs.size > 0) {
      for (const localIdx of diffs) {
        chunk.voxels[localIdx] = Block.AIR;
        chunk.landmarkMask[localIdx] = 0;
      }
    }

    // Update rough solidCount for compatibility
    let solids = 0;
    for (let i = 0; i < chunk.voxels.length; i++) {
      if (this.isSolid(chunk.voxels[i] as BlockId)) solids += 1;
    }
    this.solidCount = Math.max(this.solidCount, solids * 4);
    return chunk;
  }

  /**
   * The trees and spires that stand where a chunk's landmark was built are taken away: everything
   * above the land, inside the landmark's box and a block round it, that is not the landmark's own.
   * (A tree grew through a tower's wall, and a ball that struck it struck no tower.)
   */
  private clearNatureInLandmark(chunk: OpenChunk): void {
    if (!chunk.landmarkKey) return;
    let minLx = Infinity;
    let maxLx = -Infinity;
    let minLz = Infinity;
    let maxLz = -Infinity;
    for (let iy = 0; iy < OPEN_HEIGHT; iy++) {
      for (let lz = 0; lz < OPEN_CHUNK_VOXELS; lz++) {
        for (let lx = 0; lx < OPEN_CHUNK_VOXELS; lx++) {
          if (chunk.landmarkMask[this.openLocalIndex(lx, iy, lz)] !== 1) continue;
          if (lx < minLx) minLx = lx;
          if (lx > maxLx) maxLx = lx;
          if (lz < minLz) minLz = lz;
          if (lz > maxLz) maxLz = lz;
        }
      }
    }
    if (minLx > maxLx) return;
    const baseIx = chunk.cx * OPEN_CHUNK_VOXELS;
    const baseIz = chunk.cz * OPEN_CHUNK_VOXELS;
    for (let lz = Math.max(0, minLz - 1); lz <= Math.min(OPEN_CHUNK_VOXELS - 1, maxLz + 1); lz++) {
      for (let lx = Math.max(0, minLx - 1); lx <= Math.min(OPEN_CHUNK_VOXELS - 1, maxLx + 1); lx++) {
        const c = this.voxelCenter(baseIx + lx, 0, baseIz + lz);
        for (let iy = this.terrainHeight(c.x, c.z); iy < OPEN_HEIGHT; iy++) {
          const idx = this.openLocalIndex(lx, iy, lz);
          if (chunk.landmarkMask[idx] === 1) continue;
          if (this.isSolid(chunk.voxels[idx] as BlockId)) chunk.voxels[idx] = Block.AIR;
        }
      }
    }
  }

  private openChunkGroundVoxelY(chunk: OpenChunk, lx: number, lz: number): number {
    for (let iy = OPEN_HEIGHT - 1; iy >= 0; iy--) {
      if (this.isSolid(chunk.voxels[this.openLocalIndex(lx, iy, lz)] as BlockId)) return iy + 1;
    }
    return this.seaLevel;
  }

  private maybeBuildOpenChunkLandmark(chunk: OpenChunk): void {
    const { cx, cz, key } = chunk;
    if (cx === 0 && cz === 0) return; // Spawn meadow stays open

    const centerX = cx * OPEN_CHUNK_WORLD;
    const centerZ = cz * OPEN_CHUNK_WORLD;
    const id = this.theme.id;

    // Decide landmark kind deterministically
    let kind: "arch" | "castle" | "pyramid" | "village" | "windmill" | "tower" | "temple" | "obelisks" | "bridge" | null = null;
    let baseName = "";

    if (cx === 0 && cz === -1) {
      kind = "arch";
      baseName =
        id === "oken-pyramider"
          ? L("Sandstensporten", "Sandstone Gate")
          : id === "isrike"
            ? L("Kristallporten", "Crystal Gate")
            : id === "lavaborg"
              ? L("Basaltporten", "Basalt Gate")
              : L("Gyllene Porten", "Golden Gate");
    } else if (this.round === 0 && cx === 0 && cz === -2) {
      kind = id === "oken-pyramider" ? "pyramid" : "castle";
      baseName =
        id === "oken-pyramider"
          ? L("Stora Pyramiden", "Great Pyramid")
          : id === "isrike"
            ? L("Kristallslottet", "Crystal Palace")
            : id === "lavaborg"
              ? L("Obsidianborgen", "Obsidian Castle")
              : L("Stora Borgen", "Grand Castle");
    } else if (this.round === 0 && cx === -1 && cz === -1) {
      kind = id === "oken-pyramider" ? "obelisks" : id === "lavaborg" ? "temple" : "village";
      baseName =
        id === "oken-pyramider"
          ? L("Tvillingobeliskerna", "Twin Obelisks")
          : id === "isrike"
            ? L("Snöbyn", "Snow Village")
            : id === "lavaborg"
              ? L("Eldkristall-altaret", "Fire Crystal Altar")
              : L("Västra Byn", "West Village");
    } else if (this.round === 0 && cx === 1 && cz === -1) {
      kind = id === "gron-borg" ? "windmill" : id === "oken-pyramider" ? "temple" : "tower";
      baseName =
        id === "oken-pyramider"
          ? L("Sfinx-templet", "Sphinx Temple")
          : id === "isrike"
            ? L("Östra Isspiran", "East Ice Spire")
            : id === "lavaborg"
              ? L("Magmatornet", "Magma Tower")
              : L("Väderkvarnen", "The Windmill");
    } else {
      const salt = (id === "oken-pyramider" ? 13 : id === "isrike" ? 29 : id === "lavaborg" ? 47 : 3) + this.round * 61;
      const roll = hash2(cx * 17.3 + salt, cz * 29.1 + salt * 0.7);
      if (roll < 0.52) return; // ~48% of chunks have a landmark (~430 across 1,440x1,440m!)

      const pick = Math.floor(hash2(cx * 31.7 + salt, cz * 13.9 + 5) * 7);
      const compassPrefix =
        cz < -2 ? L("Norra ", "North ") : cz > 2 ? L("Södra ", "South ") : cx < -2 ? L("Västra ", "West ") : cx > 2 ? L("Östra ", "East ") : L("Stora ", "Great ");

      if (this.inFluidChannel(centerX, centerZ)) {
        kind = "bridge";
        baseName =
          compassPrefix +
          (id === "oken-pyramider"
            ? L("Oasbron", "Oasis Bridge")
            : id === "isrike"
              ? L("Isbron", "Ice Bridge")
              : id === "lavaborg"
                ? L("Lavabron", "Lava Bridge")
                : L("Stenbron", "Stone Bridge"));
      } else if (id === "gron-borg") {
        const pool: ("castle" | "village" | "windmill" | "tower" | "arch" | "temple" | "obelisks")[] = [
          "castle",
          "village",
          "windmill",
          "tower",
          "arch",
          "village",
          "tower",
        ];
        const names = [L("Borgen", "Castle"), L("Byn", "Village"), L("Väderkvarnen", "Windmill"), L("Vakttornet", "Watchtower"), L("Gyllene Porten", "Golden Gate"), L("Gården", "Farmstead"), L("Skogstornet", "Forest Tower")];
        kind = pool[pick];
        baseName = compassPrefix + names[pick];
      } else if (id === "oken-pyramider") {
        const pool: ("pyramid" | "temple" | "obelisks" | "tower" | "arch" | "pyramid" | "temple")[] = [
          "pyramid",
          "temple",
          "obelisks",
          "tower",
          "arch",
          "pyramid",
          "temple",
        ];
        const names = [L("Pyramiden", "Pyramid"), L("Templet", "Temple"), L("Obeliskerna", "Obelisks"), L("Ökentornet", "Desert Tower"), L("Sandstensporten", "Sandstone Gate"), L("Solpyramiden", "Sun Pyramid"), L("Sfinxen", "Sphinx")];
        kind = pool[pick];
        baseName = compassPrefix + names[pick];
      } else if (id === "isrike") {
        const pool: ("castle" | "village" | "tower" | "temple" | "arch" | "tower" | "village")[] = [
          "castle",
          "village",
          "tower",
          "temple",
          "arch",
          "tower",
          "village",
        ];
        const names = [L("Kristallslottet", "Crystal Palace"), L("Snöbyn", "Snow Village"), L("Isspiran", "Ice Spire"), L("Snöfästningen", "Snow Fortress"), L("Kristallporten", "Crystal Gate"), L("Norrskensfyren", "Aurora Beacon"), L("Igloobyn", "Igloo Village")];
        kind = pool[pick];
        baseName = compassPrefix + names[pick];
      } else {
        const pool: ("castle" | "temple" | "obelisks" | "tower" | "arch" | "castle" | "tower")[] = [
          "castle",
          "temple",
          "obelisks",
          "tower",
          "arch",
          "castle",
          "tower",
        ];
        const names = [L("Obsidianborgen", "Obsidian Castle"), L("Kristallaltaret", "Crystal Altar"), L("Vulkanpelarna", "Volcano Pillars"), L("Magmatornet", "Magma Tower"), L("Basaltporten", "Basalt Gate"), L("Lavacitadellet", "Lava Citadel"), L("Lavautposten", "Lava Outpost")];
        kind = pool[pick];
        baseName = compassPrefix + names[pick];
      }
    }

    if (!kind) return;

    // Offset slightly inside chunk center (keeping >= 9 voxels margin from chunk edges)
    const jx = cx === 0 && cz >= -2 ? 0 : (hash2(cx * 5.1, cz * 9.3) - 0.5) * 10;
    const jz = cx === 0 && cz >= -2 ? 0 : (hash2(cx * 8.7, cz * 4.1) - 0.5) * 10;
    const wx = centerX + jx;
    const wz = centerZ + jz;

    let lm = this.landmarkRegistry.get(key);
    const isNew = !lm;
    if (!lm) {
      lm = {
        id: key,
        name: baseName,
        x: wx,
        z: wz,
        radius: 14,
        initialBlocks: 0,
        remainingBlocks: 0,
        demolished: false,
        kind,
      };
      this.landmarkRegistry.set(key, lm);
    }

    chunk.landmarkKey = key;
    this.activeBuildLandmark = lm;
    this.activeBuildIsNewLandmark = isNew;

    const wallMat: BlockId =
      id === "oken-pyramider"
        ? Block.SANDSTONE
        : id === "isrike"
          ? Block.ICE
          : id === "lavaborg"
            ? Block.OBSIDIAN
            : Block.COBBLE;
    const accentMat: BlockId =
      id === "isrike" || id === "lavaborg" ? Block.CRYSTAL : Block.GOLD;
    const secondaryMat: BlockId =
      id === "oken-pyramider"
        ? Block.GOLD
        : id === "isrike"
          ? Block.SNOW
          : id === "lavaborg"
            ? Block.GOLD
            : Block.PLANKS;

    if (kind === "arch") this.buildArchway(wx, wz, wallMat, accentMat);
    else if (kind === "castle") this.buildCastle(wx, wz, wallMat, accentMat, secondaryMat);
    else if (kind === "pyramid") this.buildPyramid(wx, wz, wallMat, Block.GOLD, 6);
    else if (kind === "village") {
      this.buildHouse(wx - 5, wz - 3, 5, 4, 4, id === "isrike" ? Block.SNOW : wallMat, secondaryMat);
      this.buildHouse(wx + 2, wz + 2, 4, 4, 4, wallMat, accentMat);
    } else if (kind === "windmill") this.buildWindmill(wx, wz, wallMat, Block.PLANKS);
    else if (kind === "tower") this.buildWatchtower(wx, wz, wallMat, accentMat, 9);
    else if (kind === "temple") this.buildTemple(wx, wz, id === "isrike" ? Block.SNOW : wallMat, accentMat);
    else if (kind === "obelisks") {
      this.buildObelisk(wx - 3, wz, wallMat, accentMat, 9);
      this.buildObelisk(wx + 3, wz - 2, wallMat, Block.GOLD, 8);
    } else if (kind === "bridge") {
      this.buildBridge(wx, wz, wallMat, accentMat, 10, "z");
    }
  }

  blast(
    x: number,
    y: number,
    z: number,
    radius: number,
    fluidRadius: number,
    hits: VoxelHit[],
    safePos?: { x: number; z: number },
  ): BlastResult {
    const result: BlastResult = {
      solids: 0,
      fluid: 0,
      bonus: 0,
      collapsed: 0,
      tntPos: [],
      newlyDemolished: [],
    };
    const tntQueue: { x: number; y: number; z: number }[] = [];
    let minIx = Infinity;
    let maxIx = -Infinity;
    let minIz = Infinity;
    let maxIz = -Infinity;
    let minIy = this.height - 1;

    const removeVoxel = (ix: number, iy: number, iz: number, id: BlockId, isCollapse: boolean) => {
      if (this.isGuarded(ix, iy, iz, id)) return;
      const c = this.voxelCenter(ix, iy, iz);
      if (this.playMode === "open") {
        const { cx, cz, lx, lz } = this.openVoxelToChunk(ix, iz);
        const key = chunkKey(cx, cz);
        const chunk = this.openChunks.get(key);
        if (!chunk) return;
        const localIdx = this.openLocalIndex(lx, iy, lz);
        chunk.voxels[localIdx] = Block.AIR;
        let diffSet = this.destroyedDiffs.get(key);
        if (!diffSet) {
          diffSet = new Set<number>();
          this.destroyedDiffs.set(key, diffSet);
        }
        diffSet.add(localIdx);
        if (chunk.landmarkMask[localIdx] === 1 && chunk.landmarkKey) {
          chunk.landmarkMask[localIdx] = 0;
          const lm = this.landmarkRegistry.get(chunk.landmarkKey);
          if (lm) {
            lm.remainingBlocks = Math.max(0, lm.remainingBlocks - 1);
            if (!lm.demolished && lm.initialBlocks > 0 && lm.remainingBlocks / lm.initialBlocks <= DEMOLISH_AT) {
              lm.demolished = true;
              result.newlyDemolished.push(lm);
            }
          }
        }
        this.markOpenVoxelDirty(cx, cz, lx, lz);
      } else {
        const idx = this.index(ix, iy, iz);
        this.voxels[idx] = Block.AIR;
        this.onRangeLandmarkVoxelRemoved(idx, result.newlyDemolished);
        this.markRangeVoxelDirty(ix, iz);
      }

      if (this.isFluid(id)) {
        result.fluid += 1;
      } else {
        this.solidCount = Math.max(0, this.solidCount - 1);
        result.solids += 1;
        if (isCollapse) result.collapsed += 1;
        if (id === Block.GOLD || id === Block.CRYSTAL) result.bonus += 1;
        if (!isCollapse && id === Block.TNT && result.tntPos.length + tntQueue.length < 12) {
          tntQueue.push({ x: c.x, y: c.y, z: c.z });
        }
      }
      hits.push({ ix, iy, iz, id, x: c.x, y: c.y, z: c.z, collapsed: isCollapse || undefined });
    };

    const carveSphere = (cx: number, cy: number, cz: number, r: number, fr: number) => {
      const maxR = Math.max(r, fr);
      const minV = this.worldToVoxel(cx - maxR, cy - maxR, cz - maxR);
      const maxV = this.worldToVoxel(cx + maxR, cy + maxR, cz + maxR);
      const ix0 = this.playMode === "open" ? minV.ix - 1 : Math.max(0, minV.ix - 1);
      const ix1 = this.playMode === "open" ? maxV.ix + 1 : Math.min(this.width - 1, maxV.ix + 1);
      const iy0 = Math.max(1, minV.iy - 1);
      const iy1 = Math.min(this.height - 1, maxV.iy + 1);
      const iz0 = this.playMode === "open" ? minV.iz - 1 : Math.max(0, minV.iz - 1);
      const iz1 = this.playMode === "open" ? maxV.iz + 1 : Math.min(this.depth - 1, maxV.iz + 1);
      const r2 = r * r;
      const fr2 = fr * fr;

      for (let iy = iy0; iy <= iy1; iy++) {
        for (let iz = iz0; iz <= iz1; iz++) {
          for (let ix = ix0; ix <= ix1; ix++) {
            const id = this.get(ix, iy, iz);
            if (id === Block.AIR) continue;
            const c = this.voxelCenter(ix, iy, iz);
            if (safePos && Math.hypot(c.x - safePos.x, c.z - safePos.z) < 3.0 * this.voxelSize) {
              continue;
            }
            const dx = c.x - cx;
            const dy = c.y - cy;
            const dz = c.z - cz;
            const d2 = dx * dx + dy * dy + dz * dz;

            if (this.isFluid(id)) {
              if (d2 > fr2) continue;
              removeVoxel(ix, iy, iz, id, false);
            } else if (d2 <= r2) {
              removeVoxel(ix, iy, iz, id, false);
              if (ix < minIx) minIx = ix;
              if (ix > maxIx) maxIx = ix;
              if (iz < minIz) minIz = iz;
              if (iz > maxIz) maxIz = iz;
              if (iy < minIy) minIy = iy;
            }
          }
        }
      }
    };

    carveSphere(x, y, z, radius, fluidRadius);

    // Chain-reaction TNT detonations (massive blast radius!)
    while (tntQueue.length > 0 && result.tntPos.length < 12) {
      const tnt = tntQueue.shift()!;
      result.tntPos.push(tnt);
      const tntR = 4.2 * this.voxelSize;
      carveSphere(tnt.x, tnt.y, tnt.z, tntR, tntR + 2.2 * this.voxelSize);
    }

    // Cascading gravity collapse of unsupported structural blocks above the crater
    if (result.solids > 0 && minIx <= maxIx && minIz <= maxIz) {
      const pad = 2;
      const cx0 = this.playMode === "open" ? minIx - pad : Math.max(1, minIx - pad);
      const cx1 = this.playMode === "open" ? maxIx + pad : Math.min(this.width - 2, maxIx + pad);
      const cz0 = this.playMode === "open" ? minIz - pad : Math.max(1, minIz - pad);
      const cz1 = this.playMode === "open" ? maxIz + pad : Math.min(this.depth - 2, maxIz + pad);
      const cy0 = Math.max(1, minIy);

      for (let pass = 0; pass < 3; pass++) {
        let passCollapsed = 0;
        for (let iy = cy0; iy < this.height; iy++) {
          for (let iz = cz0; iz <= cz1; iz++) {
            for (let ix = cx0; ix <= cx1; ix++) {
              const id = this.get(ix, iy, iz);
              if (!STRUCTURAL_BLOCKS.has(id)) continue;
              const below = this.get(ix, iy - 1, iz);
              if (this.isSolid(below)) continue;

              let groundedNeighbors = 0;
              for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                if (this.isSolid(this.get(ix + dx, iy, iz + dz)) && this.isSolid(this.get(ix + dx, iy - 1, iz + dz))) {
                  groundedNeighbors += 1;
                }
              }
              if (groundedNeighbors >= 2) continue;

              removeVoxel(ix, iy, iz, id, true);
              passCollapsed += 1;
            }
          }
        }
        if (passCollapsed === 0) break;
      }
    }

    return result;
  }

  /** Remove a single voxel (used for tight, realistic horizontal golf-ball penetration). */
  removeSingleVoxel(
    ix: number,
    iy: number,
    iz: number,
    hits: VoxelHit[],
    newlyDemolished: LandmarkInfo[],
    isCollapse = false,
  ): { removed: boolean; id: BlockId; bonus: boolean; fluid: boolean } {
    const id = this.get(ix, iy, iz);
    if (id === Block.AIR || this.isGuarded(ix, iy, iz, id)) return { removed: false, id: Block.AIR, bonus: false, fluid: false };
    const c = this.voxelCenter(ix, iy, iz);
    if (this.playMode === "open") {
      const { cx, cz, lx, lz } = this.openVoxelToChunk(ix, iz);
      const key = chunkKey(cx, cz);
      const chunk = this.openChunks.get(key);
      if (!chunk) return { removed: false, id: Block.AIR, bonus: false, fluid: false };
      const localIdx = this.openLocalIndex(lx, iy, lz);
      chunk.voxels[localIdx] = Block.AIR;
      let diffSet = this.destroyedDiffs.get(key);
      if (!diffSet) {
        diffSet = new Set<number>();
        this.destroyedDiffs.set(key, diffSet);
      }
      diffSet.add(localIdx);
      if (chunk.landmarkMask[localIdx] === 1 && chunk.landmarkKey) {
        chunk.landmarkMask[localIdx] = 0;
        const lm = this.landmarkRegistry.get(chunk.landmarkKey);
        if (lm) {
          lm.remainingBlocks = Math.max(0, lm.remainingBlocks - 1);
          if (!lm.demolished && lm.initialBlocks > 0 && lm.remainingBlocks / lm.initialBlocks <= DEMOLISH_AT) {
            lm.demolished = true;
            newlyDemolished.push(lm);
          }
        }
      }
      this.markOpenVoxelDirty(cx, cz, lx, lz);
    } else {
      if (!this.inBounds(ix, iy, iz)) return { removed: false, id: Block.AIR, bonus: false, fluid: false };
      const idx = this.index(ix, iy, iz);
      this.voxels[idx] = Block.AIR;
      this.onRangeLandmarkVoxelRemoved(idx, newlyDemolished);
      this.markRangeVoxelDirty(ix, iz);
    }

    const fluid = this.isFluid(id);
    if (!fluid) {
      this.solidCount = Math.max(0, this.solidCount - 1);
    }
    hits.push({ ix, iy, iz, id, x: c.x, y: c.y, z: c.z, collapsed: isCollapse || undefined });
    return {
      removed: true,
      id,
      bonus: id === Block.GOLD || id === Block.CRYSTAL,
      fluid,
    };
  }

  /** Collapse unsupported structural blocks above a tight penetration hole. */
  collapseUnsupportedAround(
    minIx: number,
    maxIx: number,
    minIy: number,
    minIz: number,
    maxIz: number,
    hits: VoxelHit[],
    newlyDemolished: LandmarkInfo[],
  ): { collapsed: number; bonus: number } {
    let collapsed = 0;
    let bonus = 0;
    if (minIx > maxIx || minIz > maxIz) return { collapsed, bonus };
    const pad = 1;
    const cx0 = this.playMode === "open" ? minIx - pad : Math.max(1, minIx - pad);
    const cx1 = this.playMode === "open" ? maxIx + pad : Math.min(this.width - 2, maxIx + pad);
    const cz0 = this.playMode === "open" ? minIz - pad : Math.max(1, minIz - pad);
    const cz1 = this.playMode === "open" ? maxIz + pad : Math.min(this.depth - 2, maxIz + pad);
    const cy0 = Math.max(1, minIy);

    for (let pass = 0; pass < 3; pass++) {
      let passCollapsed = 0;
      for (let iy = cy0; iy < this.height; iy++) {
        for (let iz = cz0; iz <= cz1; iz++) {
          for (let ix = cx0; ix <= cx1; ix++) {
            const id = this.get(ix, iy, iz);
            if (!STRUCTURAL_BLOCKS.has(id)) continue;
            const below = this.get(ix, iy - 1, iz);
            if (this.isSolid(below)) continue;

            let groundedNeighbors = 0;
            for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
              if (this.isSolid(this.get(ix + dx, iy, iz + dz)) && this.isSolid(this.get(ix + dx, iy - 1, iz + dz))) {
                groundedNeighbors += 1;
              }
            }
            if (groundedNeighbors >= 2) continue;

            const rem = this.removeSingleVoxel(ix, iy, iz, hits, newlyDemolished, true);
            if (rem.removed) {
              collapsed += 1;
              if (rem.bonus) bonus += 1;
              passCollapsed += 1;
            }
          }
        }
      }
      if (passCollapsed === 0) break;
    }
    return { collapsed, bonus };
  }

  /** The block may not go: it is a boss's, and the ball in play has taken as much of it as one ball may. */
  private isGuarded(ix: number, iy: number, iz: number, id: BlockId): boolean {
    if (this.bossKey === null || id === Block.TNT) return false;
    const lm = this.landmarkAt(ix, iy, iz);
    return lm !== null && lm.guard !== undefined && !lm.demolished && lm.remainingBlocks <= lm.guard;
  }

  /** A house of the home village stands on this column. */
  private isVillageColumn(ix: number, iz: number): boolean {
    for (let i = 0; i < this.villageCount && i < HOME_VILLAGE.length; i++) {
      const b = HOME_VILLAGE[i];
      const o = this.worldToVoxel(b.x, 0, b.z);
      if (ix >= o.ix - 1 && ix <= o.ix + b.w && iz >= o.iz - 1 && iz <= o.iz + b.d) return true;
    }
    return false;
  }

  /** The columns of the lane from a ball to a building: from behind the player's eye to its wall, widening to the building. */
  private forEachLaneColumn(
    fromX: number,
    fromZ: number,
    toX: number,
    toZ: number,
    radius: number,
    visit: (ix: number, iz: number, x: number, z: number, d: number) => void,
  ): void {
    const dist = Math.hypot(toX - fromX, toZ - fromZ);
    if (dist < 0.01) return;
    const ux = (toX - fromX) / dist;
    const uz = (toZ - fromZ) / dist;
    const step = this.voxelSize * 0.7;
    const seen = new Set<number>();
    for (let d = -20; d < dist - radius * 0.7; d += step) {
      const t = Math.max(0, d / dist);
      const half = 3.2 + Math.max(0, radius * 0.85 - 3.2) * t;
      for (let side = -half; side <= half; side += step) {
        const x = fromX + ux * d - uz * side;
        const z = fromZ + uz * d + ux * side;
        const { ix, iz } = this.worldToVoxel(x, 0, z);
        const key = (ix + 100000) * 262144 + (iz + 100000);
        if (seen.has(key)) continue;
        seen.add(key);
        visit(ix, iz, x, z, d);
      }
    }
  }

  /** What stands in the lane from a ball lying at a place to a landmark. Trees are not told of: clearLane takes them away. */
  lookAlongLane(lm: LandmarkInfo | null, fromX: number, fromZ: number, toX: number, toZ: number, radius: number): LaneView {
    const vs = this.voxelSize;
    const fromY = this.terrainHeight(fromX, fromZ) * vs;
    let hill = 0;
    let building = false;
    this.forEachLaneColumn(fromX, fromZ, toX, toZ, radius, (ix, iz, x, z, d) => {
      const land = this.terrainHeight(x, z);
      // behind the ball the eye is 8 m up and 18 m back; before it a ball climbs a little as it goes
      const clears = d < -8 ? 4.6 : d < 0 ? 1.6 : 1.6 + Math.max(0, d - 8) * 0.07;
      hill = Math.max(hill, land * vs - fromY - clears);
      if (building) return;
      if (this.isVillageColumn(ix, iz)) {
        building = true;
        return;
      }
      for (let iy = Math.max(0, land - 1); iy < this.height; iy++) {
        if ((iy + 1) * vs <= fromY + 1.6) continue;
        const at = this.landmarkAt(ix, iy, iz);
        if (at && at !== lm) {
          building = true;
          return;
        }
      }
    });
    return { hill, building };
  }

  /**
   * The trees (and basalt spires) in the lane from a ball to a landmark are taken away, whole, so
   * that nothing hides the building and nothing stops the ball. Returns the blocks that went.
   */
  clearLane(fromX: number, fromZ: number, toX: number, toZ: number, radius: number, hits: VoxelHit[]): number {
    if (this.playMode !== "open") return 0;
    const isNature = (ix: number, iy: number, iz: number): boolean => {
      if (iy < 0 || iy >= this.height || !this.isSolid(this.get(ix, iy, iz))) return false;
      const c = this.voxelCenter(ix, iy, iz);
      if (iy < this.terrainHeight(c.x, c.z)) return false;
      return this.landmarkAt(ix, iy, iz) === null && !this.isVillageColumn(ix, iz);
    };
    const roots: [number, number, number][] = [];
    this.forEachLaneColumn(fromX, fromZ, toX, toZ, radius, (ix, iz, x, z) => {
      for (let iy = this.terrainHeight(x, z); iy < this.height; iy++) {
        if (isNature(ix, iy, iz)) roots.push([ix, iy, iz]);
      }
    });
    const none: LandmarkInfo[] = [];
    let removed = 0;
    for (const root of roots) {
      const stack = [root];
      let size = 0;
      while (stack.length > 0 && size < 400) {
        const [ix, iy, iz] = stack.pop()!;
        if (!isNature(ix, iy, iz)) continue;
        if (!this.removeSingleVoxel(ix, iy, iz, hits, none).removed) continue;
        size += 1;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dz = -1; dz <= 1; dz++) {
            for (let dx = -1; dx <= 1; dx++) if (dx || dy || dz) stack.push([ix + dx, iy + dy, iz + dz]);
          }
        }
      }
      removed += size;
    }
    if (removed > 0) this.rebuildIfDirty();
    return removed;
  }

  /** The nearest building of a kind that stands whole near a place, in the loaded world; failing that kind, the nearest of any but a bridge. */
  findBuilding(kind: LandmarkKind, x: number, z: number): LandmarkInfo | null {
    let best: LandmarkInfo | null = null;
    let bestCost = Infinity;
    for (const lm of this.getLoadedLandmarks()) {
      if (lm.demolished || lm.remainingBlocks < lm.initialBlocks || lm.kind === "boss") continue;
      const high = this.landmarkGroundY(lm) > this.maxLieY - 2;
      const cost = Math.hypot(lm.x - x, lm.z - z) + (lm.kind === kind ? 0 : lm.kind === "bridge" ? 900 : 400) + (high ? 250 : 0);
      if (cost < bestCost) {
        bestCost = cost;
        best = lm;
      }
    }
    return best;
  }

  /**
   * Open land for a challenge: a place to stand near (x, z) and a way to look, with no hill, no
   * building and as little water or lava as there is before it, `length` metres long.
   */
  findField(x: number, z: number, length: number): { x: number; y: number; z: number; yaw: number } {
    let best = { x: this.spawnX, y: this.teeSurface * this.voxelSize, z: this.spawnZ, yaw: 0 };
    let bestCost = Infinity;
    const vs = this.voxelSize;
    for (const out of [0, 18, 36, 54]) {
      for (let a = 0; a < (out === 0 ? 1 : 8); a++) {
        const px = x + Math.cos((a / 8) * Math.PI * 2) * out;
        const pz = z + Math.sin((a / 8) * Math.PI * 2) * out;
        const lie = this.findSafeLie(px, pz);
        if (Math.abs(lie.y - this.terrainHeight(lie.x, lie.z) * vs) > 0.1) continue;
        for (let k = 0; k < 12; k++) {
          const yaw = (k / 12) * Math.PI * 2;
          const ux = Math.sin(yaw);
          const uz = -Math.cos(yaw);
          let cost = out * 0.05;
          for (let d = 5; d <= length; d += 5) {
            for (const side of [-6, 0, 6]) {
              const gx = lie.x + ux * d - uz * side;
              const gz = lie.z + uz * d + ux * side;
              cost += Math.abs(this.terrainHeight(gx, gz) * vs - lie.y) * 0.5;
              if (this.inFluidChannel(gx, gz)) cost += d > length - 12 ? 8 : 2.5;
            }
          }
          if (cost >= bestCost) continue;
          const view = this.lookAlongLane(null, lie.x, lie.z, lie.x + ux * (length + 9), lie.z + uz * (length + 9), 9);
          cost += (view.building ? 200 : 0) + view.hill * 14;
          if (cost < bestCost) {
            bestCost = cost;
            best = { x: lie.x, y: lie.y, z: lie.z, yaw };
          }
        }
      }
    }
    return best;
  }

  /**
   * A place for the boss is found near the player: an empty, level part of the loaded world with
   * open land before its face. Its blocks come up with raiseBossLayer. Null when there is no such place.
   */
  prepareBoss(nearX: number, nearZ: number, name: string): BossSite | null {
    if (this.playMode !== "open") return null;
    const vs = this.voxelSize;
    let best: { chunk: OpenChunk; g: number; fx: number; fz: number; score: number } | null = null;
    for (const chunk of this.openChunks.values()) {
      if (chunk.landmarkKey || (chunk.cx === 0 && chunk.cz === 0)) continue;
      const x = chunk.cx * OPEN_CHUNK_WORLD + vs / 2;
      const z = chunk.cz * OPEN_CHUNK_WORLD + vs / 2;
      if (Math.abs(x) > 600 || Math.abs(z) > 600) continue;
      const away = Math.hypot(x - nearX, z - nearZ);
      if (away > 175) continue;
      let lo = Infinity;
      let hi = -Infinity;
      let wet = false;
      for (let dz = -7; dz <= 7; dz++) {
        for (let dx = -7; dx <= 7; dx++) {
          const h = this.terrainHeight(x + dx * vs, z + dz * vs);
          lo = Math.min(lo, h);
          hi = Math.max(hi, h);
          if (this.inFluidChannel(x + dx * vs, z + dz * vs)) wet = true;
        }
      }
      if (wet || lo < this.seaLevel - 1 || hi > OPEN_HEIGHT - BOSS_FACE.length || hi - lo > 3) continue;
      for (const [fx, fz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
        const px = x + fx * 27;
        const pz = z + fz * 27;
        if (this.inFluidChannel(px, pz)) continue;
        const view = this.lookAlongLane(null, px, pz, x, z, 9);
        if (view.building || view.hill > 1.5) continue;
        const step = Math.abs(this.terrainHeight(px, pz) - hi);
        const score = away + step * 25 + (hi - lo) * 15 + view.hill * 30;
        if (!best || score < best.score) best = { chunk, g: hi, fx, fz, score };
      }
    }
    if (!best) return null;
    const { chunk, g, fx, fz } = best;
    const id = this.theme.id;
    const wall = id === "oken-pyramider" ? Block.SANDSTONE : id === "isrike" ? Block.ICE : id === "lavaborg" ? Block.OBSIDIAN : Block.COBBLE;
    const crown = id === "isrike" || id === "lavaborg" ? Block.CRYSTAL : Block.GOLD;
    const brow = id === "lavaborg" ? Block.GOLD : Block.OBSIDIAN;
    const paint: Record<string, BlockId> = { w: wall, a: crown, b: brow, s: Block.SNOW, p: Block.OBSIDIAN, m: Block.OBSIDIAN, T: Block.TNT };
    const oix = chunk.cx * OPEN_CHUNK_VOXELS + OPEN_CHUNK_VOXELS / 2;
    const oiz = chunk.cz * OPEN_CHUNK_VOXELS + OPEN_CHUNK_VOXELS / 2;
    const rows = BOSS_FACE.length;
    const layers: { ix: number; iy: number; iz: number; id: BlockId }[][] = [];
    for (let y = 0; y < rows; y++) {
      const layer: { ix: number; iy: number; iz: number; id: BlockId }[] = [];
      const row = BOSS_FACE[rows - 1 - y];
      const put = (side: number, back: number, block: BlockId) =>
        layer.push({ ix: oix - fz * side - fx * back, iy: g + y, iz: oiz + fx * side - fz * back, id: block });
      for (let i = 0; i < row.length; i++) {
        const front = paint[row[i]];
        if (front === undefined) continue;
        for (let back = 0; back < BOSS_DEPTH; back++) put(i - 4, back - 2, back === 0 ? front : row[i] === "a" ? crown : wall);
      }
      // its two fists, on the ground before its shoulders
      if (y < 4) {
        for (const s of [-7, -6, 6, 7]) for (let back = -3; back < 0; back++) put(s, back, y === 3 ? crown : wall);
      }
      layers.push(layer);
    }
    // the feet reach down to the land where it falls away under them
    for (const b of [...layers[0]]) {
      const c = this.voxelCenter(b.ix, 0, b.iz);
      for (let iy = this.terrainHeight(c.x, c.z); iy < g; iy++) layers[0].push({ ...b, iy, id: wall });
    }
    const centre = this.voxelCenter(oix, 0, oiz);
    const lm: LandmarkInfo = {
      id: chunk.key,
      name,
      x: centre.x,
      z: centre.z,
      radius: 14,
      initialBlocks: 0,
      remainingBlocks: 0,
      demolished: false,
      kind: "boss",
    };
    this.landmarkRegistry.set(chunk.key, lm);
    chunk.landmarkKey = chunk.key;
    this.bossKey = chunk.key;
    this.bossLayers = layers;
    // what grew there makes way
    const gone: VoxelHit[] = [];
    this.clearLane(centre.x + fx * 27, centre.z + fz * 27, centre.x - fx * 12, centre.z - fz * 12, 14, gone);
    this.landmarks = this.getLoadedLandmarks();
    return { lm, x: centre.x, z: centre.z, baseY: g * vs, topY: (g + rows) * vs, faceX: fx, faceZ: fz };
  }

  /** The boss's next layer comes up. False when it stands whole. */
  raiseBossLayer(): boolean {
    const layer = this.bossLayers.shift();
    const chunk = this.bossKey ? this.openChunks.get(this.bossKey) : undefined;
    const lm = this.bossKey ? this.landmarkRegistry.get(this.bossKey) : undefined;
    if (!layer || !chunk || !lm) return false;
    this.activeBuildChunk = chunk;
    this.activeBuildLandmark = lm;
    this.activeBuildIsNewLandmark = true;
    for (const b of layer) this.setBlock(b.ix, b.iy, b.iz, b.id);
    this.activeBuildChunk = null;
    this.activeBuildLandmark = null;
    this.activeBuildIsNewLandmark = false;
    this.rebuildOpenChunk(chunk);
    return this.bossLayers.length > 0;
  }

  /** The landmark a block belongs to, while the block stands. */
  landmarkAt(ix: number, iy: number, iz: number): LandmarkInfo | null {
    if (this.playMode === "open") {
      if (iy < 0 || iy >= OPEN_HEIGHT) return null;
      const { cx, cz, lx, lz } = this.openVoxelToChunk(ix, iz);
      const chunk = this.openChunks.get(chunkKey(cx, cz));
      if (!chunk || !chunk.landmarkKey) return null;
      if (chunk.landmarkMask[this.openLocalIndex(lx, iy, lz)] !== 1) return null;
      return this.landmarkRegistry.get(chunk.landmarkKey) ?? null;
    }
    if (!this.inBounds(ix, iy, iz)) return null;
    const li = this.landmarkMap[this.index(ix, iy, iz)];
    return li >= 0 ? (this.landmarks[li] ?? null) : null;
  }

  /** Every block a landmark still has. False when it cannot be told (its part of the open world is not loaded). */
  private forEachLandmarkVoxel(
    lm: LandmarkInfo,
    visit: (ix: number, iy: number, iz: number, id: BlockId) => void,
  ): boolean {
    if (this.playMode === "open") {
      const chunk = this.openChunks.get(lm.id);
      if (!chunk || chunk.landmarkKey !== lm.id) return false;
      const baseX = chunk.cx * OPEN_CHUNK_VOXELS;
      const baseZ = chunk.cz * OPEN_CHUNK_VOXELS;
      for (let iy = 0; iy < OPEN_HEIGHT; iy++) {
        for (let lz = 0; lz < OPEN_CHUNK_VOXELS; lz++) {
          for (let lx = 0; lx < OPEN_CHUNK_VOXELS; lx++) {
            const idx = this.openLocalIndex(lx, iy, lz);
            if (chunk.landmarkMask[idx] !== 1) continue;
            const id = chunk.voxels[idx] as BlockId;
            if (id === Block.AIR) continue;
            visit(baseX + lx, iy, baseZ + lz, id);
          }
        }
      }
      return true;
    }
    const li = this.landmarks.indexOf(lm);
    if (li < 0) return false;
    for (let iy = 0; iy < this.height; iy++) {
      for (let iz = 0; iz < this.depth; iz++) {
        for (let ix = 0; ix < this.width; ix++) {
          const idx = this.index(ix, iy, iz);
          if (this.landmarkMap[idx] !== li) continue;
          const id = this.voxels[idx] as BlockId;
          if (id === Block.AIR) continue;
          visit(ix, iy, iz, id);
        }
      }
    }
    return true;
  }

  /** Where a landmark stands now; null when nothing of it is left (or it is not loaded). */
  landmarkShape(lm: LandmarkInfo): LandmarkShape | null {
    const vs = this.voxelSize;
    let count = 0;
    let minIx = Infinity;
    let maxIx = -Infinity;
    let minIy = Infinity;
    let maxIy = -Infinity;
    let minIz = Infinity;
    let maxIz = -Infinity;
    const tnt: { x: number; y: number; z: number }[] = [];
    const known = this.forEachLandmarkVoxel(lm, (ix, iy, iz, id) => {
      count += 1;
      if (ix < minIx) minIx = ix;
      if (ix > maxIx) maxIx = ix;
      if (iy < minIy) minIy = iy;
      if (iy > maxIy) maxIy = iy;
      if (iz < minIz) minIz = iz;
      if (iz > maxIz) maxIz = iz;
      if (id === Block.TNT) {
        const c = this.voxelCenter(ix, iy, iz);
        tnt.push({ x: c.x, y: c.y, z: c.z });
      }
    });
    if (!known || count === 0) return null;
    const lo = this.voxelCenter(minIx, minIy, minIz);
    const hi = this.voxelCenter(maxIx, maxIy, maxIz);
    const half = vs / 2;
    const minX = lo.x - half;
    const maxX = hi.x + half;
    const minZ = lo.z - half;
    const maxZ = hi.z + half;
    return {
      count,
      minX,
      maxX,
      minY: lo.y - half,
      maxY: hi.y + half,
      minZ,
      maxZ,
      centerX: (minX + maxX) / 2,
      centerZ: (minZ + maxZ) / 2,
      radius: Math.hypot(maxX - minX, maxZ - minZ) / 2,
      tnt,
    };
  }

  /**
   * Where to aim at a landmark from a place: where the most of it stands in the ball's way. A
   * ball leaves the ground at a low angle, so what counts is the blocks from a metre under the
   * player's feet to eight over them, in a stack and the stacks round it; a stack with dynamite
   * in it or beside it counts for two blocks more, and of two alike the nearer is taken. (A gate's
   * middle is its opening, and a ball aimed there flies through; one tall post is easily missed;
   * a piece of dynamite left lying alone in the grass is flown over.)
   */
  landmarkAimPoint(
    lm: LandmarkInfo,
    fromX: number,
    fromZ: number,
    fromY: number,
  ): { x: number; z: number; tnt: boolean } | null {
    type Column = { ix: number; iz: number; x: number; z: number; n: number; inReach: number; tnt: boolean };
    const columns = new Map<number, Column>();
    const keyOf = (ix: number, iz: number) => (ix + 100000) * 262144 + (iz + 100000);
    const known = this.forEachLandmarkVoxel(lm, (ix, iy, iz, id) => {
      const key = keyOf(ix, iz);
      const c = this.voxelCenter(ix, iy, iz);
      let col = columns.get(key);
      if (!col) {
        col = { ix, iz, x: c.x, z: c.z, n: 0, inReach: 0, tnt: false };
        columns.set(key, col);
      }
      col.n += 1;
      if (c.y >= fromY - 1 && c.y <= fromY + 8) col.inReach += 1;
      if (id === Block.TNT) col.tnt = true;
    });
    if (!known || columns.size === 0) return null;
    let anyInReach = false;
    for (const col of columns.values()) {
      if (col.inReach > 0) {
        anyInReach = true;
        break;
      }
    }
    let best: Column | null = null;
    let bestScore = -Infinity;
    let bestTnt = false;
    for (const col of columns.values()) {
      // (a building wholly above or below the ball's way: aim at the most of it there is)
      let mass = anyInReach ? col.inReach : col.n;
      let tnt = col.tnt;
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dz === 0) continue;
          const beside = columns.get(keyOf(col.ix + dx, col.iz + dz));
          if (!beside) continue;
          mass += (anyInReach ? beside.inReach : beside.n) * 0.5;
          if (beside.tnt && (dx === 0 || dz === 0)) tnt = true;
        }
      }
      const withTnt = tnt && mass >= 4;
      const score = mass + (withTnt ? 2 : 0) - Math.hypot(col.x - fromX, col.z - fromZ) / (12 * this.voxelSize);
      if (score > bestScore) {
        bestScore = score;
        best = col;
        bestTnt = withTnt;
      }
    }
    return best ? { x: best.x, z: best.z, tnt: bestTnt } : null;
  }

  /**
   * A landmark crumbles round a point: the `count` blocks of it nearest the point go, counted
   * over the ground far more than up and down, so that a slice of the wall comes away from top to
   * bottom and what is left still stands as tall as it did (a building worn down from the top is
   * a low heap that the next ball flies over). Its dynamite is left where it is. Then what the
   * blocks held up goes too.
   */
  crumbleLandmark(
    lm: LandmarkInfo,
    x: number,
    y: number,
    z: number,
    count: number,
    hits: VoxelHit[],
    newlyDemolished: LandmarkInfo[],
  ): { removed: number; bonus: number } {
    const near: { ix: number; iy: number; iz: number; d2: number }[] = [];
    const known = this.forEachLandmarkVoxel(lm, (ix, iy, iz, id) => {
      if (id === Block.TNT) return;
      const c = this.voxelCenter(ix, iy, iz);
      const dx = c.x - x;
      const dy = c.y - y;
      const dz = c.z - z;
      near.push({ ix, iy, iz, d2: dx * dx + dz * dz + dy * dy * 0.1 });
    });
    let removed = 0;
    let bonus = 0;
    if (!known || count <= 0 || near.length === 0) return { removed, bonus };
    near.sort((a, b) => a.d2 - b.d2);
    let minIx = Infinity;
    let maxIx = -Infinity;
    let minIz = Infinity;
    let maxIz = -Infinity;
    let minIy = this.height - 1;
    for (let i = 0; i < near.length && removed < count; i++) {
      const v = near[i];
      const rem = this.removeSingleVoxel(v.ix, v.iy, v.iz, hits, newlyDemolished, true);
      if (!rem.removed) continue;
      removed += 1;
      if (rem.bonus) bonus += 1;
      if (v.ix < minIx) minIx = v.ix;
      if (v.ix > maxIx) maxIx = v.ix;
      if (v.iz < minIz) minIz = v.iz;
      if (v.iz > maxIz) maxIz = v.iz;
      if (v.iy < minIy) minIy = v.iy;
    }
    if (removed > 0) {
      const fell = this.collapseUnsupportedAround(minIx, maxIx, minIy, minIz, maxIz, hits, newlyDemolished);
      removed += fell.collapsed;
      bonus += fell.bonus;
    }
    return { removed, bonus };
  }

  /**
   * The top `layers` layers of a landmark fall. Returns how many blocks went: 0 when nothing of
   * it is left to fall (or its part of the open world is not loaded).
   */
  collapseLandmarkTop(lm: LandmarkInfo, layers: number, hits: VoxelHit[]): number {
    let top = -1;
    const all: { ix: number; iy: number; iz: number }[] = [];
    const known = this.forEachLandmarkVoxel(lm, (ix, iy, iz) => {
      all.push({ ix, iy, iz });
      if (iy > top) top = iy;
    });
    if (!known || all.length === 0) return 0;
    const scratch: LandmarkInfo[] = [];
    let removed = 0;
    for (const v of all) {
      if (v.iy <= top - layers) continue;
      if (this.removeSingleVoxel(v.ix, v.iy, v.iz, hits, scratch, true).removed) removed += 1;
    }
    return removed;
  }

  /** Massive TNT detonation with cascading chain reactions to nearby TNT blocks. */
  detonateTnt(
    x: number,
    y: number,
    z: number,
    hits: VoxelHit[],
    safePos?: { x: number; z: number },
  ): BlastResult {
    const tntR = 4.2 * this.voxelSize;
    const res = this.blast(x, y, z, tntR, tntR + 2.2 * this.voxelSize, hits, safePos);
    // Ensure the initiating TNT position is always recorded even if blast already removed it
    const alreadyRecorded = res.tntPos.some((p) => Math.hypot(p.x - x, p.y - y, p.z - z) < this.voxelSize * 0.8);
    if (!alreadyRecorded) {
      res.tntPos.unshift({ x, y, z });
    }
    return res;
  }

  /**
   * The home village of the open world has this many buildings. Said before a world is made it is
   * built with the world; said for a world that stands, the buildings that are new are built at once.
   */
  setVillage(count: number): void {
    const next = Math.max(0, Math.min(HOME_VILLAGE_SIZE, Math.round(Number.isFinite(count) ? count : 0)));
    const before = this.villageCount;
    this.villageCount = next;
    if (this.playMode !== "open" || next <= before) return;
    for (const chunk of this.openChunks.values()) {
      this.activeBuildChunk = chunk;
      this.activeBuildLandmark = null;
      this.activeBuildIsNewLandmark = false;
      // drawn at once: the game redraws changed chunks only while a ball is flying
      if (this.buildHomeVillage(before, next)) this.rebuildOpenChunk(chunk);
    }
    this.activeBuildChunk = null;
  }

  /** Builds the home village's buildings `from`..`to` into the chunk being built; false when none of them stands in it. */
  private buildHomeVillage(from: number, to: number): boolean {
    const chunk = this.activeBuildChunk;
    if (this.playMode !== "open" || !chunk) return false;
    let built = false;
    for (let i = from; i < to && i < HOME_VILLAGE.length; i++) {
      const b = HOME_VILLAGE[i];
      const o = this.worldToVoxel(b.x, 0, b.z);
      // a building stands in the chunk its near corner is in, and is built whole there or not at all
      if (Math.floor(o.ix / OPEN_CHUNK_VOXELS) !== chunk.cx || Math.floor(o.iz / OPEN_CHUNK_VOXELS) !== chunk.cz) continue;
      const g = Math.max(this.seaLevel, this.groundVoxelY(b.x + (b.w * OPEN_VOXEL_SIZE) / 2, b.z + (b.d * OPEN_VOXEL_SIZE) / 2));
      // clear what stood there (a tree, a rise in the ground) and lay the floor it stands on
      for (let z = -1; z <= b.d; z++) {
        for (let x = -1; x <= b.w; x++) {
          for (let y = g; y < OPEN_HEIGHT; y++) this.setBlock(o.ix + x, y, o.iz + z, Block.AIR);
          if (x >= 0 && x < b.w && z >= 0 && z < b.d) {
            this.setBlock(o.ix + x, g - 1, o.iz + z, b.wall);
            this.setBlock(o.ix + x, g - 2, o.iz + z, b.wall);
          }
        }
      }
      if (b.shape === "house") this.homeHouse(o.ix, g, o.iz, b);
      else if (b.shape === "keep") this.homeKeep(o.ix, g, o.iz, b);
      else this.homeTower(o.ix, g, o.iz, b);
      built = true;
    }
    return built;
  }

  /** Four walls with a door and windows towards the tee, under a roof that steps in to its ridge. */
  private homeHouse(ix: number, g: number, iz: number, b: HomeBuilding): void {
    for (let z = 0; z < b.d; z++) {
      for (let x = 0; x < b.w; x++) {
        const edge = x === 0 || z === 0 || x === b.w - 1 || z === b.d - 1;
        if (!edge) continue;
        for (let y = 0; y < b.h; y++) {
          const front = z === b.d - 1;
          const door = front && x === Math.floor(b.w / 2) && y < 2;
          const window = front && y === 1 && b.w >= 5 && (x === 1 || x === b.w - 2);
          if (door || window) continue;
          this.setBlock(ix + x, g + y, iz + z, b.wall);
        }
      }
    }
    for (let k = 0; b.w - 2 * k > 0 && b.d - 2 * k > 0; k++) {
      for (let z = k; z < b.d - k; z++) {
        for (let x = k; x < b.w - k; x++) this.setBlock(ix + x, g + b.h + k, iz + z, b.roof);
      }
    }
  }

  /** A square shaft with a gallery round its top; a lighthouse is banded, with a lamp under its cap. */
  private homeTower(ix: number, g: number, iz: number, b: HomeBuilding): void {
    const light = b.shape === "light";
    for (let y = 0; y < b.h; y++) {
      for (let z = 0; z < 3; z++) {
        for (let x = 0; x < 3; x++) {
          if (x === 1 && z === 1) continue;
          if (z === 2 && x === 1 && y < 2) continue; // the door, towards the tee
          this.setBlock(ix + x, g + y, iz + z, light && y % 4 >= 2 ? Block.COBBLE : b.wall);
        }
      }
    }
    for (let z = -1; z <= 3; z++) {
      for (let x = -1; x <= 3; x++) {
        const rim = x === -1 || z === -1 || x === 3 || z === 3;
        this.setBlock(ix + x, g + b.h, iz + z, rim ? b.wall : light ? Block.CRYSTAL : b.roof);
        if (rim && !light && (x + z) % 2 === 0) this.setBlock(ix + x, g + b.h + 1, iz + z, b.wall);
      }
    }
    if (light) {
      this.setBlock(ix + 1, g + b.h + 1, iz + 1, Block.CRYSTAL);
      for (let z = 0; z < 3; z++) for (let x = 0; x < 3; x++) this.setBlock(ix + x, g + b.h + 2, iz + z, b.roof);
      this.setBlock(ix + 1, g + b.h + 3, iz + 1, b.roof);
    } else {
      this.setBlock(ix + 1, g + b.h + 1, iz + 1, b.roof);
      this.setBlock(ix + 1, g + b.h + 2, iz + 1, b.roof);
    }
  }

  /** A small castle: a curtain wall with a gate towards the tee, a tower at each corner, a keep inside. */
  private homeKeep(ix: number, g: number, iz: number, b: HomeBuilding): void {
    const last = b.w - 1;
    for (let z = 0; z <= last; z++) {
      for (let x = 0; x <= last; x++) {
        const corner = (x === 0 || x === last) && (z === 0 || z === last);
        const wall = x === 0 || z === 0 || x === last || z === last;
        const gate = z === last && x === Math.floor(b.w / 2);
        if (corner) {
          for (let y = 0; y < b.h + 2; y++) this.setBlock(ix + x, g + y, iz + z, b.wall);
          this.setBlock(ix + x, g + b.h + 2, iz + z, b.roof);
        } else if (wall) {
          for (let y = gate ? 2 : 0; y < b.h - 1; y++) this.setBlock(ix + x, g + y, iz + z, b.wall);
          if ((x + z) % 2 === 0) this.setBlock(ix + x, g + b.h - 1, iz + z, b.wall);
        } else if (x === Math.floor(b.w / 2) && z === Math.floor(b.d / 2)) {
          for (let y = 0; y < b.h + 3; y++) this.setBlock(ix + x, g + y, iz + z, y >= b.h + 1 ? b.roof : Block.PLANKS);
        }
      }
    }
  }

  rebuildIfDirty(): void {
    if (this.playMode === "open") {
      for (const chunk of this.openChunks.values()) {
        if (chunk.dirty) this.rebuildOpenChunk(chunk);
      }
      return;
    }
    for (const chunk of this.rangeChunks) {
      if (chunk.dirty) this.rebuildRangeChunk(chunk);
    }
  }

  dispose(): void {
    this.clearAllChunks();
    this.unitBox.dispose();
    this.palette.dispose();
  }

  private clearAllChunks(): void {
    for (const chunk of this.rangeChunks) {
      for (const mesh of chunk.meshes.values()) this.group.remove(mesh);
      chunk.meshes.clear();
    }
    this.rangeChunks = [];

    for (const chunk of this.openChunks.values()) {
      for (const mesh of chunk.meshes.values()) this.group.remove(mesh);
      chunk.meshes.clear();
    }
    this.openChunks.clear();
  }

  private markOpenVoxelDirty(cx: number, cz: number, lx: number, lz: number): void {
    const main = this.openChunks.get(chunkKey(cx, cz));
    if (main) main.dirty = true;
    if (lx === 0) {
      const n = this.openChunks.get(chunkKey(cx - 1, cz));
      if (n) n.dirty = true;
    } else if (lx === OPEN_CHUNK_VOXELS - 1) {
      const n = this.openChunks.get(chunkKey(cx + 1, cz));
      if (n) n.dirty = true;
    }
    if (lz === 0) {
      const n = this.openChunks.get(chunkKey(cx, cz - 1));
      if (n) n.dirty = true;
    } else if (lz === OPEN_CHUNK_VOXELS - 1) {
      const n = this.openChunks.get(chunkKey(cx, cz + 1));
      if (n) n.dirty = true;
    }
  }

  private rebuildOpenChunk(chunk: OpenChunk): void {
    const lists = new Map<BlockId, number[]>();
    const baseIx = chunk.cx * OPEN_CHUNK_VOXELS;
    const baseIz = chunk.cz * OPEN_CHUNK_VOXELS;

    for (let iy = 1; iy < OPEN_HEIGHT; iy++) {
      for (let lz = 0; lz < OPEN_CHUNK_VOXELS; lz++) {
        for (let lx = 0; lx < OPEN_CHUNK_VOXELS; lx++) {
          const id = chunk.voxels[this.openLocalIndex(lx, iy, lz)] as BlockId;
          if (id === Block.AIR) continue;
          if (!this.exposedOpen(chunk, lx, iy, lz, id)) continue;
          let list = lists.get(id);
          if (!list) {
            list = [];
            lists.set(id, list);
          }
          list.push(baseIx + lx, iy, baseIz + lz);
        }
      }
    }

    const s = OPEN_VOXEL_SIZE;
    for (const id of ALL_RENDER_BLOCKS) {
      const coords = lists.get(id);
      const count = coords ? coords.length / 3 : 0;
      let mesh = chunk.meshes.get(id);

      if (count === 0) {
        if (mesh) mesh.count = 0;
        continue;
      }

      if (!mesh || mesh.instanceMatrix.count < count) {
        if (mesh) this.group.remove(mesh);
        const cap = Math.max(count + 48, Math.ceil(count * 1.2));
        const mat = this.palette.materials.get(id);
        if (!mat) continue;
        mesh = new THREE.InstancedMesh(this.unitBox, mat, cap);
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.frustumCulled = false;
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        if (this.isFluid(id)) mesh.renderOrder = 2;
        chunk.meshes.set(id, mesh);
        this.group.add(mesh);
      }

      for (let i = 0; i < count; i++) {
        const gix = coords![i * 3];
        const iy = coords![i * 3 + 1];
        const giz = coords![i * 3 + 2];
        this.dummy.position.set(
          -OPEN_CHUNK_WORLD / 2 + (gix + 0.5) * s,
          (iy + 0.5) * s,
          -OPEN_CHUNK_WORLD / 2 + (giz + 0.5) * s,
        );
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.set(s, s, s);
        this.dummy.updateMatrix();
        mesh.setMatrixAt(i, this.dummy.matrix);
      }
      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = true;
    }

    chunk.dirty = false;
  }

  private exposedOpen(chunk: OpenChunk, lx: number, iy: number, lz: number, id: BlockId): boolean {
    const isFluid = this.isFluid(id);
    const check = (other: BlockId) => {
      if (other === Block.AIR) return true;
      if (!isFluid && this.isFluid(other)) return true;
      if (isFluid && !this.isFluid(other)) return true;
      return false;
    };
    const getNeighbor = (nlx: number, niy: number, nlz: number): BlockId => {
      if (niy < 0 || niy >= OPEN_HEIGHT) return Block.AIR;
      if (nlx >= 0 && nlx < OPEN_CHUNK_VOXELS && nlz >= 0 && nlz < OPEN_CHUNK_VOXELS) {
        return chunk.voxels[this.openLocalIndex(nlx, niy, nlz)] as BlockId;
      }
      const gix = chunk.cx * OPEN_CHUNK_VOXELS + nlx;
      const giz = chunk.cz * OPEN_CHUNK_VOXELS + nlz;
      const ncx = Math.floor(gix / OPEN_CHUNK_VOXELS);
      const ncz = Math.floor(giz / OPEN_CHUNK_VOXELS);
      const otherChunk = this.openChunks.get(chunkKey(ncx, ncz));
      if (!otherChunk) return Block.STONE; // Avoid ugly exposed side walls at world stream edge
      return otherChunk.voxels[this.openLocalIndex(mod(gix, OPEN_CHUNK_VOXELS), niy, mod(giz, OPEN_CHUNK_VOXELS))] as BlockId;
    };

    return (
      check(getNeighbor(lx + 1, iy, lz)) ||
      check(getNeighbor(lx - 1, iy, lz)) ||
      check(getNeighbor(lx, iy + 1, lz)) ||
      check(getNeighbor(lx, iy - 1, lz)) ||
      check(getNeighbor(lx, iy, lz + 1)) ||
      check(getNeighbor(lx, iy, lz - 1))
    );
  }

  // === RANGE MODE CHUNKS ===

  private onRangeLandmarkVoxelRemoved(idx: number, newlyDemolished: LandmarkInfo[]): void {
    const lmIdx = this.landmarkMap[idx];
    if (lmIdx < 0) return;
    this.landmarkMap[idx] = -1;
    const lm = this.landmarks[lmIdx];
    if (!lm) return;
    lm.remainingBlocks = Math.max(0, lm.remainingBlocks - 1);
    if (!lm.demolished && lm.initialBlocks > 0 && lm.remainingBlocks / lm.initialBlocks <= DEMOLISH_AT) {
      lm.demolished = true;
      newlyDemolished.push(lm);
    }
  }

  private initRangeChunks(): void {
    const stepX = Math.ceil(this.width / this.chunksX);
    const stepZ = Math.ceil(this.depth / this.chunksZ);
    for (let cz = 0; cz < this.chunksZ; cz++) {
      for (let cx = 0; cx < this.chunksX; cx++) {
        const ix0 = cx * stepX;
        const ix1 = Math.min(this.width - 1, ix0 + stepX - 1);
        const iz0 = cz * stepZ;
        const iz1 = Math.min(this.depth - 1, iz0 + stepZ - 1);
        this.rangeChunks.push({ cx, cz, ix0, ix1, iz0, iz1, dirty: true, meshes: new Map() });
      }
    }
  }

  private markRangeVoxelDirty(ix: number, iz: number): void {
    for (const c of this.rangeChunks) {
      if (ix >= c.ix0 - 1 && ix <= c.ix1 + 1 && iz >= c.iz0 - 1 && iz <= c.iz1 + 1) c.dirty = true;
    }
  }

  private rebuildAllRangeChunks(): void {
    for (const c of this.rangeChunks) this.rebuildRangeChunk(c);
  }

  private exposedRange(ix: number, iy: number, iz: number, id: BlockId): boolean {
    if (iy === 0) return false;
    const isFluid = this.isFluid(id);
    const check = (other: BlockId) => {
      if (other === Block.AIR) return true;
      if (!isFluid && this.isFluid(other)) return true;
      if (isFluid && !this.isFluid(other)) return true;
      return false;
    };
    return (
      check(this.get(ix + 1, iy, iz)) ||
      check(this.get(ix - 1, iy, iz)) ||
      check(this.get(ix, iy + 1, iz)) ||
      check(this.get(ix, iy - 1, iz)) ||
      check(this.get(ix, iy, iz + 1)) ||
      check(this.get(ix, iy, iz - 1))
    );
  }

  private rebuildRangeChunk(chunk: RangeChunk): void {
    const lists = new Map<BlockId, number[]>();
    for (let iy = 0; iy < this.height; iy++) {
      for (let iz = chunk.iz0; iz <= chunk.iz1; iz++) {
        for (let ix = chunk.ix0; ix <= chunk.ix1; ix++) {
          const id = this.get(ix, iy, iz);
          if (id === Block.AIR || !this.exposedRange(ix, iy, iz, id)) continue;
          let list = lists.get(id);
          if (!list) {
            list = [];
            lists.set(id, list);
          }
          list.push(ix, iy, iz);
        }
      }
    }

    const s = this.voxelSize;
    for (const id of ALL_RENDER_BLOCKS) {
      const coords = lists.get(id);
      const count = coords ? coords.length / 3 : 0;
      let mesh = chunk.meshes.get(id);

      if (count === 0) {
        if (mesh) mesh.count = 0;
        continue;
      }

      if (!mesh || mesh.instanceMatrix.count < count) {
        if (mesh) this.group.remove(mesh);
        const cap = Math.max(count + 96, Math.ceil(count * 1.25));
        const mat = this.palette.materials.get(id);
        if (!mat) continue;
        mesh = new THREE.InstancedMesh(this.unitBox, mat, cap);
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.frustumCulled = false;
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        if (this.isFluid(id)) mesh.renderOrder = 2;
        chunk.meshes.set(id, mesh);
        this.group.add(mesh);
      }

      for (let i = 0; i < count; i++) {
        const ix = coords![i * 3];
        const iy = coords![i * 3 + 1];
        const iz = coords![i * 3 + 2];
        this.dummy.position.set(
          this.originX + (ix + 0.5) * s,
          (iy + 0.5) * s,
          this.originZ + (iz + 0.5) * s,
        );
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.set(s, s, s);
        this.dummy.updateMatrix();
        mesh.setMatrixAt(i, this.dummy.matrix);
      }
      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = true;
    }

    chunk.dirty = false;
  }

  private recountRangeSolids(): void {
    let count = 0;
    for (let i = 0; i < this.voxels.length; i++) {
      if (this.isSolid(this.voxels[i] as BlockId)) count += 1;
    }
    this.solidCount = count;
  }

  // === TERRAIN & FLUID FUNCTIONS ===

  private inFluidChannel(wx: number, wz: number): boolean {
    if (this.playMode === "range") {
      const along = (wz + 114) / 7.5;
      const wave = Math.sin(wx * 0.045) * 2.2;
      return Math.abs(along + wave * 0.14) < 1 && Math.abs(wx) < 76;
    }
    if (Math.hypot(wx - this.spawnX, wz - this.spawnZ) < 26) return false;
    if (this.theme.id === "oken-pyramider") {
      // Scattered oases across the huge desert
      const n = fbm(wx * 0.011 + 4, wz * 0.011 - 7);
      return n > 0.72;
    }
    // Winding river network across the 1,440m open world
    const river1 = Math.sin(wx * 0.018) * 38 + Math.cos(wz * 0.012) * 24;
    const river2 = Math.sin(wz * 0.016 + 2.1) * 42;
    const lava = this.theme.id === "lavaborg";
    const wider = lava ? 2.5 : 0;
    if (Math.abs(wz - river1) < 8.5 + wider || Math.abs(wx - river2 - 90) < 7.5 + wider) return true;
    return lava && this.lavaLake(wx, wz) > LAKE_EDGE;
  }

  private nearFluid(wx: number, wz: number): boolean {
    if (this.playMode === "range") {
      return Math.abs((wz + 114) / 11.5) < 1 && Math.abs(wx) < 80;
    }
    if (this.theme.id === "oken-pyramider") {
      return fbm(wx * 0.011 + 4, wz * 0.011 - 7) > 0.67;
    }
    const river1 = Math.sin(wx * 0.018) * 38 + Math.cos(wz * 0.012) * 24;
    const river2 = Math.sin(wz * 0.016 + 2.1) * 42;
    const lava = this.theme.id === "lavaborg";
    const wider = lava ? 2.5 : 0;
    if (Math.abs(wz - river1) < 13 + wider || Math.abs(wx - river2 - 90) < 12 + wider) return true;
    return lava && this.lavaLake(wx, wz) > LAKE_SHORE;
  }

  /**
   * The lava world's lakes: how much of one there is at a place. They lie between the buildings,
   * never where one is built (the middle of a part of the world), and never on the way from the
   * first tee to the gate.
   */
  private lavaLake(wx: number, wz: number): number {
    const dx = Math.abs(wx - Math.round(wx / OPEN_CHUNK_WORLD) * OPEN_CHUNK_WORLD);
    const dz = Math.abs(wz - Math.round(wz / OPEN_CHUNK_WORLD) * OPEN_CHUNK_WORLD);
    const clear = Math.max(dx, dz);
    if (clear < 15) return 0;
    if (Math.abs(wx) < 9 && wz < 10 && wz > -60) return 0;
    return fbm(wx * 0.034 + 21, wz * 0.034 - 9) * Math.min(1, 0.6 + (clear - 15) * 0.1);
  }

  /** The fire shows through the ground here: thin veins of it, winding over the lava world. */
  private lavaVein(wx: number, wz: number): boolean {
    const n = fbm(wx * 0.026 - 5, wz * 0.026 + 13);
    return Math.abs(n - 0.5) < 0.012;
  }

  private terrainHeight(wx: number, wz: number): number {
    const spawnDist = Math.hypot(wx - this.spawnX, wz - this.spawnZ);
    const scale = this.playMode === "open" ? 0.016 : 0.042;
    const hills = fbm(wx * scale + 8, wz * scale + 3);
    const ridge = fbm(wx * scale * 0.55 - 2, wz * scale * 0.55 + 11);

    let h = this.seaLevel - 0.6 + hills * 3.4 + ridge * 2.2;
    if (this.theme.id === "oken-pyramider") {
      h = this.seaLevel - 0.2 + Math.sin(wx * 0.038 + wz * 0.022) * 1.4 + hills * 2.4;
    } else if (this.theme.id === "lavaborg") {
      h = this.seaLevel - 0.3 + hills * 3.8 + ridge * 2.6;
    }

    if (this.playMode === "range") {
      // Wide, playable driving-range landing fairway with scenic framing berms & backstop ridge
      const absX = Math.abs(wx - this.spawnX);
      const sideFactor = THREE.MathUtils.clamp((absX - 46) / 26, 0, 1);
      const backFactor = THREE.MathUtils.clamp((-236 - wz) / 26, 0, 1);
      const berm = Math.max(sideFactor, backFactor);
      const bermHeight = this.teeSurface + berm * (2.6 + hills * 3.4 + ridge * 1.8);
      h = THREE.MathUtils.lerp(this.teeSurface, bermHeight, berm);
    }

    if (this.inFluidChannel(wx, wz)) {
      h = Math.max(2, this.seaLevel - 2.2 + hills * 0.8);
    } else if (this.nearFluid(wx, wz)) {
      h = Math.min(h, this.seaLevel + 0.2 + hills * 0.4);
    }

    if (spawnDist < 14) h = this.teeSurface;
    else if (spawnDist < 22) {
      h = THREE.MathUtils.lerp(this.teeSurface, h, (spawnDist - 14) / 8);
    }

    return Math.max(2, Math.min(this.height - 9, Math.round(h)));
  }

  private generateRangeTerrain(): void {
    const themeId = this.theme.id;
    const fluid = this.theme.fluidBlock;
    for (let iz = 0; iz < this.depth; iz++) {
      for (let ix = 0; ix < this.width; ix++) {
        const c = this.voxelCenter(ix, 0, iz);
        const h = this.terrainHeight(c.x, c.z);
        const inFluid = this.inFluidChannel(c.x, c.z);
        const shore = inFluid || this.nearFluid(c.x, c.z);
        for (let iy = 0; iy < this.height; iy++) {
          let id: BlockId = Block.AIR;
          if (iy < h) {
            if (themeId === "oken-pyramider") id = iy >= h - 3 ? Block.SAND : Block.SANDSTONE;
            else if (themeId === "isrike") id = iy === h - 1 ? (shore ? Block.ICE : Block.SNOW) : iy >= h - 3 ? Block.ICE : Block.STONE;
            else if (themeId === "lavaborg") id = iy === h - 1 ? (shore ? Block.OBSIDIAN : this.lavaVein(c.x, c.z) ? Block.MAGMA : iy >= this.seaLevel + 3 ? Block.OBSIDIAN : Block.STONE) : iy >= h - 2 ? Block.STONE : Block.OBSIDIAN;
            else id = iy === h - 1 ? (shore ? Block.SAND : iy >= this.seaLevel + 5 ? Block.STONE : Block.GRASS) : iy >= h - 3 ? (shore ? Block.SAND : Block.DIRT) : Block.STONE;
          } else if (inFluid && iy < this.seaLevel) {
            id = fluid;
          }
          if (id !== Block.AIR) this.voxels[this.index(ix, iy, iz)] = id;
        }
      }
    }
  }

  private flattenRangeSpawn(): void {
    const topBlock: BlockId =
      this.theme.id === "oken-pyramider" ? Block.SAND : this.theme.id === "isrike" ? Block.SNOW : this.theme.id === "lavaborg" ? Block.STONE : Block.GRASS;
    const subBlock: BlockId =
      this.theme.id === "oken-pyramider" ? Block.SANDSTONE : this.theme.id === "isrike" ? Block.ICE : this.theme.id === "lavaborg" ? Block.OBSIDIAN : Block.DIRT;
    for (let iz = 0; iz < this.depth; iz++) {
      for (let ix = 0; ix < this.width; ix++) {
        const c = this.voxelCenter(ix, 0, iz);
        if (Math.hypot(c.x - this.spawnX, c.z - this.spawnZ) > 16) continue;
        for (let iy = 0; iy < this.height; iy++) {
          const id = iy < this.teeSurface - 2 ? Block.STONE : iy < this.teeSurface - 1 ? subBlock : iy < this.teeSurface ? topBlock : Block.AIR;
          this.voxels[this.index(ix, iy, iz)] = id;
        }
      }
    }
  }

  private setBlock(ix: number, iy: number, iz: number, id: BlockId): void {
    if (this.playMode === "open") {
      if (iy < 0 || iy >= OPEN_HEIGHT || !this.activeBuildChunk) return;
      const chunk = this.activeBuildChunk;
      const lx = ix - chunk.cx * OPEN_CHUNK_VOXELS;
      const lz = iz - chunk.cz * OPEN_CHUNK_VOXELS;
      if (lx < 0 || lx >= OPEN_CHUNK_VOXELS || lz < 0 || lz >= OPEN_CHUNK_VOXELS) return;
      const localIdx = this.openLocalIndex(lx, iy, lz);
      chunk.voxels[localIdx] = id;
      if (this.activeBuildLandmark && this.isSolid(id)) {
        if (chunk.landmarkMask[localIdx] !== 1) {
          chunk.landmarkMask[localIdx] = 1;
          if (this.activeBuildIsNewLandmark) {
            this.activeBuildLandmark.initialBlocks += 1;
            this.activeBuildLandmark.remainingBlocks += 1;
          }
        }
      }
      return;
    }
    if (!this.inBounds(ix, iy, iz)) return;
    const idx = this.index(ix, iy, iz);
    this.voxels[idx] = id;
    if (this.activeLandmarkIdx >= 0 && this.isSolid(id)) {
      if (this.landmarkMap[idx] !== this.activeLandmarkIdx) {
        this.landmarkMap[idx] = this.activeLandmarkIdx;
        const lm = this.landmarks[this.activeLandmarkIdx];
        lm.initialBlocks += 1;
        lm.remainingBlocks += 1;
      }
    }
  }

  private beginRangeLandmark(id: string, name: string, wx: number, wz: number, radius: number): void {
    this.activeLandmarkIdx = this.landmarks.length;
    this.landmarks.push({ id, name, x: wx, z: wz, radius, initialBlocks: 0, remainingBlocks: 0, demolished: false });
  }

  private endRangeLandmark(): void {
    this.activeLandmarkIdx = -1;
  }

  private groundVoxelY(wx: number, wz: number): number {
    const { ix, iz } = this.worldToVoxel(wx, 0, wz);
    // a landmark stands on the land: not on the crown of a tree that grows where it is built
    if (this.playMode === "open" && this.activeBuildLandmark) return this.terrainHeight(wx, wz);
    if (this.playMode === "open" && this.activeBuildChunk) {
      const lx = ix - this.activeBuildChunk.cx * OPEN_CHUNK_VOXELS;
      const lz = iz - this.activeBuildChunk.cz * OPEN_CHUNK_VOXELS;
      if (lx >= 0 && lx < OPEN_CHUNK_VOXELS && lz >= 0 && lz < OPEN_CHUNK_VOXELS) {
        return this.openChunkGroundVoxelY(this.activeBuildChunk, lx, lz);
      }
      return this.terrainHeight(wx, wz);
    }
    for (let iy = this.height - 1; iy >= 0; iy--) {
      if (this.isSolid(this.get(ix, iy, iz))) return iy + 1;
    }
    return this.seaLevel;
  }

  private plantSingleTree(ix: number, gy: number, iz: number): void {
    if (this.theme.id === "gron-borg") {
      const trunk = 3 + Math.floor(hash2(ix, iz) * 2);
      for (let t = 0; t < trunk; t++) this.setBlock(ix, gy + t, iz, Block.WOOD);
      const top = gy + trunk;
      for (let ly = -1; ly <= 2; ly++) {
        const rad = ly >= 1 ? 1 : 2;
        for (let lz = -rad; lz <= rad; lz++) {
          for (let lx = -rad; lx <= rad; lx++) {
            if (Math.abs(lx) === rad && Math.abs(lz) === rad && hash2(ix + lx, iz + lz) > 0.45) continue;
            this.setBlock(ix + lx, top + ly, iz + lz, Block.LEAVES);
          }
        }
      }
    } else if (this.theme.id === "oken-pyramider") {
      const trunk = 4 + Math.floor(hash2(ix, iz) * 2);
      for (let t = 0; t < trunk; t++) this.setBlock(ix, gy + t, iz, Block.WOOD);
      const top = gy + trunk;
      this.setBlock(ix, top, iz, Block.LEAVES);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [0, -2]]) {
        const drop = Math.abs(dx) === 2 || Math.abs(dz) === 2 ? -1 : 0;
        this.setBlock(ix + dx, top + drop, iz + dz, Block.LEAVES);
      }
    } else if (this.theme.id === "isrike") {
      const trunk = 3;
      for (let t = 0; t < trunk; t++) this.setBlock(ix, gy + t, iz, Block.WOOD);
      for (let ly = 0; ly <= 3; ly++) {
        const rad = ly === 3 ? 0 : ly >= 2 ? 1 : 2;
        for (let lz = -rad; lz <= rad; lz++) {
          for (let lx = -rad; lx <= rad; lx++) {
            if (Math.abs(lx) + Math.abs(lz) > rad + 1) continue;
            this.setBlock(ix + lx, gy + 2 + ly, iz + lz, ly >= 2 ? Block.SNOW : Block.LEAVES);
          }
        }
      }
    } else if (this.theme.id === "lavaborg") {
      const h = 3 + Math.floor(hash2(ix, iz) * 3);
      for (let t = 0; t < h; t++) this.setBlock(ix, gy + t, iz, Block.OBSIDIAN);
      if (hash2(ix + 7, iz + 2) > 0.55) this.setBlock(ix, gy + h, iz, Block.CRYSTAL);
    }
  }

  private plantRangeNature(): void {
    for (let iz = 4; iz < this.depth - 4; iz += 2) {
      for (let ix = 4; ix < this.width - 4; ix += 2) {
        const c = this.voxelCenter(ix, 0, iz);
        if (Math.hypot(c.x - this.spawnX, c.z - this.spawnZ) < 24) continue;
        // Keep central driving-range fairway wide open for clean sightlines & distance signs
        if (Math.abs(c.x - this.spawnX) < 50 && c.z > -238 && c.z < this.spawnZ + 12) continue;
        if (this.inFluidChannel(c.x, c.z)) continue;
        if (hash2(ix * 1.7 + 3, iz * 2.3 + 5) < 0.945) continue;
        const gy = this.groundVoxelY(c.x, c.z);
        if (gy < 3 || gy > this.height - 7) continue;
        this.plantSingleTree(ix, gy, iz);
      }
    }
  }

  private buildTntBunker(wx: number, wz: number, wall: BlockId, accent: BlockId): void {
    const o = this.worldToVoxel(wx, 0, wz);
    const g = this.groundVoxelY(wx, wz);
    // Wide bullseye target wall with exposed TNT core & gold trim
    for (let y = 0; y < 5; y++) {
      for (let dx = -3; dx <= 3; dx++) {
        const isEdge = Math.abs(dx) === 3 || y === 4;
        const isCenter = Math.abs(dx) <= 1 && y >= 1 && y <= 2;
        const id = isCenter ? Block.TNT : isEdge ? accent : wall;
        this.setBlock(o.ix + dx, g + y, o.iz, id);
        if (Math.abs(dx) <= 2 && y < 3) {
          this.setBlock(o.ix + dx, g + y, o.iz - 1, Math.abs(dx) === 0 && y === 1 ? Block.TNT : wall);
        }
      }
    }
    this.setBlock(o.ix, g + 5, o.iz, Block.GOLD);
  }

  private buildRangeLandmarks(): void {
    const id = this.theme.id;
    if (id === "gron-borg") {
      // Short range (38–74 m): wedges, chips & kids
      this.beginRangeLandmark("port", L("Gyllene Porten", "Golden Gate"), 0, -32, 14);
      this.buildArchway(0, -32, Block.COBBLE, Block.GOLD);
      this.endRangeLandmark();
      this.beginRangeLandmark("by", L("Nordiska Byn", "Nordic Village"), -26, -48, 16);
      this.buildHouse(-30, -45, 5, 4, 4, Block.COBBLE, Block.PLANKS);
      this.buildHouse(-21, -52, 4, 4, 5, Block.COBBLE, Block.GOLD);
      this.endRangeLandmark();
      this.beginRangeLandmark("kvarn", L("Väderkvarnen", "Windmill"), 28, -56, 14);
      this.buildWindmill(28, -56, Block.COBBLE, Block.PLANKS);
      this.endRangeLandmark();
      this.beginRangeLandmark("tnt-75", L("TNT-bunkern", "TNT Bunker"), -8, -68, 12);
      this.buildTntBunker(-8, -68, Block.COBBLE, Block.GOLD);
      this.endRangeLandmark();
      // Mid range (100–135 m): irons
      this.beginRangeLandmark("torn-mid", L("Östra Vakttornet", "East Watchtower"), 25, -96, 14);
      this.buildWatchtower(25, -96, Block.COBBLE, Block.GOLD, 10);
      this.endRangeLandmark();
      this.beginRangeLandmark("bro", L("Stenbron", "Stone Bridge"), 0, -114, 18);
      this.buildBridge(0, -114, Block.COBBLE, Block.GOLD, 14, "z");
      this.endRangeLandmark();
      this.beginRangeLandmark("torn-v", L("Västra Tornet", "West Tower"), -32, -132, 14);
      this.buildWatchtower(-32, -132, Block.COBBLE, Block.PLANKS, 11);
      this.endRangeLandmark();
      // Long range (165–235 m): woods & driver
      this.beginRangeLandmark("kvarn-lang", L("Långdistanskvarnen", "Long-Range Windmill"), 32, -166, 15);
      this.buildWindmill(32, -166, Block.COBBLE, Block.GOLD);
      this.endRangeLandmark();
      this.beginRangeLandmark("borg", L("Stora Borgen", "Grand Castle"), 0, -196, 22);
      this.buildCastle(0, -196, Block.COBBLE, Block.GOLD, Block.PLANKS);
      this.endRangeLandmark();
      this.beginRangeLandmark("fort-230", L("TNT-fästningen", "TNT Fortress"), 18, -228, 16);
      this.buildTntBunker(18, -228, Block.COBBLE, Block.GOLD);
      this.buildWatchtower(-18, -228, Block.COBBLE, Block.GOLD, 11);
      this.endRangeLandmark();
    } else if (id === "oken-pyramider") {
      this.beginRangeLandmark("valv", L("Sandstensporten", "Sandstone Gate"), 0, -32, 14);
      this.buildArchway(0, -32, Block.SANDSTONE, Block.GOLD);
      this.endRangeLandmark();
      this.beginRangeLandmark("obelisker", L("Tvillingobeliskerna", "Twin Obelisks"), -26, -48, 15);
      this.buildObelisk(-30, -45, Block.SANDSTONE, Block.GOLD, 9);
      this.buildObelisk(-22, -52, Block.SANDSTONE, Block.GOLD, 8);
      this.endRangeLandmark();
      this.beginRangeLandmark("tempel", L("Sfinx-templet", "Sphinx Temple"), 28, -56, 16);
      this.buildTemple(28, -56, Block.SANDSTONE, Block.GOLD);
      this.endRangeLandmark();
      this.beginRangeLandmark("tnt-75", L("TNT-valvet", "TNT Vault"), -8, -68, 12);
      this.buildTntBunker(-8, -68, Block.SANDSTONE, Block.GOLD);
      this.endRangeLandmark();
      this.beginRangeLandmark("obelisk-mid", L("Solobelisken", "Sun Obelisk"), 25, -96, 14);
      this.buildObelisk(25, -96, Block.SANDSTONE, Block.GOLD, 11);
      this.endRangeLandmark();
      this.beginRangeLandmark("oasbro", L("Oasbron", "Oasis Bridge"), 0, -114, 18);
      this.buildBridge(0, -114, Block.SANDSTONE, Block.GOLD, 14, "z");
      this.endRangeLandmark();
      this.beginRangeLandmark("tempel-v", L("Ökentemplet", "Desert Temple"), -32, -132, 16);
      this.buildTemple(-32, -132, Block.SANDSTONE, Block.GOLD);
      this.endRangeLandmark();
      this.beginRangeLandmark("pyr-sido", L("Sidopyramiden", "Side Pyramid"), 32, -166, 18);
      this.buildPyramid(32, -166, Block.SANDSTONE, Block.GOLD, 6);
      this.endRangeLandmark();
      this.beginRangeLandmark("pyramid", L("Stora Pyramiden", "Great Pyramid"), 0, -196, 24);
      this.buildPyramid(0, -196, Block.SANDSTONE, Block.GOLD, 8);
      this.endRangeLandmark();
      this.beginRangeLandmark("fort-230", L("Faraons TNT-mur", "Pharaoh TNT Wall"), 0, -228, 18);
      this.buildTntBunker(16, -228, Block.SANDSTONE, Block.GOLD);
      this.buildObelisk(-18, -228, Block.SANDSTONE, Block.GOLD, 11);
      this.endRangeLandmark();
    } else if (id === "isrike") {
      this.beginRangeLandmark("isvalv", L("Kristallporten", "Crystal Gate"), 0, -32, 14);
      this.buildArchway(0, -32, Block.ICE, Block.CRYSTAL);
      this.endRangeLandmark();
      this.beginRangeLandmark("igloo", L("Snöbyn", "Snow Village"), -26, -48, 16);
      this.buildHouse(-30, -45, 5, 4, 4, Block.SNOW, Block.ICE);
      this.buildHouse(-21, -52, 4, 4, 4, Block.ICE, Block.CRYSTAL);
      this.endRangeLandmark();
      this.beginRangeLandmark("spira", L("Isspiran", "Ice Spire"), 28, -56, 14);
      this.buildWatchtower(28, -56, Block.ICE, Block.CRYSTAL, 11);
      this.endRangeLandmark();
      this.beginRangeLandmark("tnt-75", L("Is-TNT-bunkern", "Ice TNT Bunker"), -8, -68, 12);
      this.buildTntBunker(-8, -68, Block.ICE, Block.CRYSTAL);
      this.endRangeLandmark();
      this.beginRangeLandmark("spira-mid", L("Frosttornet", "Frost Tower"), 25, -96, 14);
      this.buildWatchtower(25, -96, Block.SNOW, Block.CRYSTAL, 10);
      this.endRangeLandmark();
      this.beginRangeLandmark("isbro", L("Frusna Bron", "Frozen Bridge"), 0, -114, 18);
      this.buildBridge(0, -114, Block.ICE, Block.CRYSTAL, 14, "z");
      this.endRangeLandmark();
      this.beginRangeLandmark("is-tempel", L("Gletschertemplet", "Glacier Temple"), -32, -132, 16);
      this.buildTemple(-32, -132, Block.ICE, Block.CRYSTAL);
      this.endRangeLandmark();
      this.beginRangeLandmark("spira-lang", L("Polartornet", "Polar Tower"), 32, -166, 14);
      this.buildWatchtower(32, -166, Block.ICE, Block.CRYSTAL, 12);
      this.endRangeLandmark();
      this.beginRangeLandmark("slott", L("Kristallslottet", "Crystal Palace"), 0, -196, 22);
      this.buildCastle(0, -196, Block.ICE, Block.CRYSTAL, Block.SNOW);
      this.endRangeLandmark();
      this.beginRangeLandmark("fort-230", L("Isfästningen", "Ice Fortress"), 0, -228, 18);
      this.buildTntBunker(16, -228, Block.ICE, Block.CRYSTAL);
      this.buildWatchtower(-18, -228, Block.ICE, Block.CRYSTAL, 11);
      this.endRangeLandmark();
    } else {
      this.beginRangeLandmark("eldport", L("Basaltporten", "Basalt Gate"), 0, -32, 14);
      this.buildArchway(0, -32, Block.OBSIDIAN, Block.CRYSTAL);
      this.endRangeLandmark();
      this.beginRangeLandmark("pelare", L("Basaltpelarna", "Basalt Pillars"), -26, -48, 15);
      this.buildObelisk(-30, -45, Block.OBSIDIAN, Block.GOLD, 9);
      this.buildObelisk(-22, -52, Block.OBSIDIAN, Block.CRYSTAL, 10);
      this.endRangeLandmark();
      this.beginRangeLandmark("magmatorn", L("Magmatornet", "Magma Tower"), 28, -56, 14);
      this.buildWatchtower(28, -56, Block.OBSIDIAN, Block.GOLD, 11);
      this.endRangeLandmark();
      this.beginRangeLandmark("tnt-75", L("Krutförrådet", "Powder Bunker"), -8, -68, 12);
      this.buildTntBunker(-8, -68, Block.OBSIDIAN, Block.GOLD);
      this.endRangeLandmark();
      this.beginRangeLandmark("torn-mid", L("Eldtornet", "Fire Tower"), 25, -96, 14);
      this.buildWatchtower(25, -96, Block.OBSIDIAN, Block.CRYSTAL, 11);
      this.endRangeLandmark();
      this.beginRangeLandmark("lavabro", L("Lavabron", "Lava Bridge"), 0, -114, 18);
      this.buildBridge(0, -114, Block.OBSIDIAN, Block.GOLD, 14, "z");
      this.endRangeLandmark();
      this.beginRangeLandmark("obs-tempel", L("Vulkantemplet", "Volcano Temple"), -32, -132, 16);
      this.buildTemple(-32, -132, Block.OBSIDIAN, Block.GOLD);
      this.endRangeLandmark();
      this.beginRangeLandmark("torn-lang", L("Obsidianspiran", "Obsidian Spire"), 32, -166, 14);
      this.buildObelisk(32, -166, Block.OBSIDIAN, Block.CRYSTAL, 12);
      this.endRangeLandmark();
      this.beginRangeLandmark("citadell", L("Obsidianborgen", "Obsidian Citadel"), 0, -196, 22);
      this.buildCastle(0, -196, Block.OBSIDIAN, Block.CRYSTAL, Block.GOLD);
      this.endRangeLandmark();
      this.beginRangeLandmark("fort-230", L("Lavabunkern", "Lava Bunker"), 0, -228, 18);
      this.buildTntBunker(16, -228, Block.OBSIDIAN, Block.GOLD);
      this.buildWatchtower(-18, -228, Block.OBSIDIAN, Block.CRYSTAL, 11);
      this.endRangeLandmark();
    }
  }

  // === ARCHITECTURAL VOXEL BUILDERS ===

  private buildArchway(wx: number, wz: number, mat: BlockId, accent: BlockId): void {
    const o = this.worldToVoxel(wx, 0, wz);
    const g = this.groundVoxelY(wx, wz);
    for (let y = 0; y < 7; y++) {
      for (const dx of [-3, -2, 2, 3]) {
        this.setBlock(o.ix + dx, g + y, o.iz, mat);
        this.setBlock(o.ix + dx, g + y, o.iz + 1, mat);
      }
    }
    for (let dx = -4; dx <= 4; dx++) {
      this.setBlock(o.ix + dx, g + 7, o.iz, mat);
      this.setBlock(o.ix + dx, g + 7, o.iz + 1, mat);
      if (Math.abs(dx) % 2 === 0) this.setBlock(o.ix + dx, g + 8, o.iz, accent);
    }
    this.setBlock(o.ix, g + 8, o.iz, accent);
    this.setBlock(o.ix, g + 9, o.iz, accent);
    this.setBlock(o.ix - 2, g + 2, o.iz, Block.TNT);
    this.setBlock(o.ix + 2, g + 2, o.iz, Block.TNT);
  }

  private buildHouse(wx: number, wz: number, w: number, d: number, h: number, wall: BlockId, roof: BlockId): void {
    const o = this.worldToVoxel(wx, 0, wz);
    const g = this.groundVoxelY(wx, wz);
    for (let z = 0; z < d; z++) {
      for (let x = 0; x < w; x++) {
        for (let y = 0; y < h; y++) {
          const edge = x === 0 || z === 0 || x === w - 1 || z === d - 1;
          const door = z === d - 1 && x === Math.floor(w / 2) && y < 2;
          const win = edge && y === 2 && (x === 1 || x === w - 2);
          if (!edge && y < h - 1) continue;
          if (door || win) continue;
          this.setBlock(o.ix + x, g + y, o.iz + z, y === h - 1 ? roof : wall);
        }
        this.setBlock(o.ix + x, g - 1, o.iz + z, wall);
      }
    }
    for (let z = 1; z < d - 1; z++) {
      for (let x = 1; x < w - 1; x++) this.setBlock(o.ix + x, g + h, o.iz + z, roof);
    }
    this.setBlock(o.ix + Math.floor(w / 2), g + 1, o.iz + Math.floor(d / 2), Block.TNT);
    this.setBlock(o.ix - 1, g, o.iz + d - 1, Block.TNT);
  }

  private buildWatchtower(wx: number, wz: number, wall: BlockId, roof: BlockId, h: number): void {
    const o = this.worldToVoxel(wx, 0, wz);
    const g = this.groundVoxelY(wx, wz);
    for (let y = 0; y < h; y++) {
      const r = y >= h - 2 ? 2 : 1;
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          const edge = Math.abs(dx) === r || Math.abs(dz) === r;
          if (!edge && y < h - 1) continue;
          this.setBlock(o.ix + dx, g + y, o.iz + dz, y === h - 1 ? roof : wall);
        }
      }
    }
    for (let dz = -2; dz <= 2; dz++) {
      for (let dx = -2; dx <= 2; dx++) {
        if ((Math.abs(dx) === 2 || Math.abs(dz) === 2) && (dx + dz) % 2 === 0) {
          this.setBlock(o.ix + dx, g + h, o.iz + dz, roof);
        }
      }
    }
    this.setBlock(o.ix, g + h, o.iz, roof);
    this.setBlock(o.ix, g + h + 1, o.iz, roof);
    this.setBlock(o.ix, g + 1, o.iz, Block.TNT);
    this.setBlock(o.ix, g + 1, o.iz + 1, Block.TNT);
  }

  private buildWindmill(wx: number, wz: number, wall: BlockId, sails: BlockId): void {
    const o = this.worldToVoxel(wx, 0, wz);
    const g = this.groundVoxelY(wx, wz);
    for (let y = 0; y < 9; y++) {
      const r = y < 4 ? 2 : 1;
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) === r || Math.abs(dz) === r || y === 8) {
            this.setBlock(o.ix + dx, g + y, o.iz + dz, y === 8 ? Block.GOLD : wall);
          }
        }
      }
    }
    const hubY = g + 6;
    const hubZ = o.iz + 2;
    this.setBlock(o.ix, hubY, hubZ, Block.GOLD);
    for (let k = 1; k <= 4; k++) {
      this.setBlock(o.ix + k, hubY, hubZ, sails);
      this.setBlock(o.ix - k, hubY, hubZ, sails);
      this.setBlock(o.ix, hubY + k, hubZ, sails);
      this.setBlock(o.ix, hubY - k, hubZ, sails);
    }
    this.setBlock(o.ix, g + 2, o.iz, Block.TNT);
    this.setBlock(o.ix, g + 1, o.iz + 2, Block.TNT);
  }

  private buildCastle(wx: number, wz: number, wall: BlockId, roof: BlockId, keep: BlockId): void {
    const o = this.worldToVoxel(wx, 0, wz);
    const g = Math.max(this.seaLevel, this.groundVoxelY(wx, wz));
    const half = 5;
    for (let z = -half; z <= half; z++) {
      for (let x = -half; x <= half; x++) {
        const isWall = Math.abs(x) === half || Math.abs(z) === half;
        const isTower = Math.abs(x) >= half - 1 && Math.abs(z) >= half - 1;
        const gate = z === half && Math.abs(x) <= 1;
        const h = isTower ? 10 : isWall ? 6 : 1;
        for (let y = 0; y < h; y++) {
          if (!isWall && !isTower && y > 0) continue;
          if (gate && y < 3) continue;
          this.setBlock(o.ix + x, g + y, o.iz + z, wall);
        }
        if (isTower) {
          this.setBlock(o.ix + x, g + 10, o.iz + z, roof);
          if (Math.abs(x) === half && Math.abs(z) === half) this.setBlock(o.ix + x, g + 11, o.iz + z, roof);
        } else if (isWall && (x + z) % 2 === 0) {
          this.setBlock(o.ix + x, g + 6, o.iz + z, wall);
        }
      }
    }
    for (let z = -1; z <= 1; z++) {
      for (let x = -1; x <= 1; x++) {
        for (let y = 1; y < 9; y++) this.setBlock(o.ix + x, g + y, o.iz + z, y >= 7 ? roof : keep);
      }
    }
    this.setBlock(o.ix, g + 9, o.iz, roof);
    this.setBlock(o.ix, g + 10, o.iz, roof);
    this.setBlock(o.ix, g + 3, o.iz, Block.TNT);
    this.setBlock(o.ix - half, g + 3, o.iz + half, Block.TNT);
    this.setBlock(o.ix + half, g + 3, o.iz + half, Block.TNT);
    this.setBlock(o.ix - 3, g + 2, o.iz + half, Block.TNT);
    this.setBlock(o.ix + 3, g + 2, o.iz + half, Block.TNT);
  }

  private buildPyramid(wx: number, wz: number, mat: BlockId, capstone: BlockId, levels: number): void {
    const o = this.worldToVoxel(wx, 0, wz);
    const g = Math.max(this.seaLevel, this.groundVoxelY(wx, wz));
    for (let y = 0; y < levels; y++) {
      const r = levels - y;
      for (let z = -r; z <= r; z++) {
        for (let x = -r; x <= r; x++) {
          const shell = Math.abs(x) === r || Math.abs(z) === r || y === levels - 1;
          if (!shell) continue;
          const door = y < 2 && z === r && Math.abs(x) <= 1;
          if (door) continue;
          this.setBlock(o.ix + x, g + y, o.iz + z, y >= levels - 2 ? capstone : mat);
        }
      }
    }
    this.setBlock(o.ix, g + levels, o.iz, capstone);
    this.setBlock(o.ix, g + 1, o.iz, Block.TNT);
    this.setBlock(o.ix, g + 2, o.iz + 2, Block.TNT);
    this.setBlock(o.ix + 2, g + 1, o.iz + levels - 1, Block.TNT);
  }

  private buildTemple(wx: number, wz: number, mat: BlockId, accent: BlockId): void {
    const o = this.worldToVoxel(wx, 0, wz);
    const g = Math.max(this.seaLevel, this.groundVoxelY(wx, wz));
    for (let z = -3; z <= 3; z++) {
      for (let x = -3; x <= 3; x++) {
        this.setBlock(o.ix + x, g, o.iz + z, mat);
        const corner = Math.abs(x) === 3 || Math.abs(z) === 3;
        const pillar = corner && (x + z) % 2 === 0;
        if (pillar) {
          for (let y = 1; y <= 5; y++) this.setBlock(o.ix + x, g + y, o.iz + z, mat);
        }
        this.setBlock(o.ix + x, g + 6, o.iz + z, Math.abs(x) <= 1 && Math.abs(z) <= 1 ? accent : mat);
      }
    }
    this.setBlock(o.ix, g + 7, o.iz, accent);
    this.setBlock(o.ix, g + 8, o.iz, accent);
    this.setBlock(o.ix, g + 2, o.iz, Block.TNT);
    this.setBlock(o.ix, g + 1, o.iz + 3, Block.TNT);
  }

  private buildObelisk(wx: number, wz: number, mat: BlockId, tip: BlockId, h: number): void {
    const o = this.worldToVoxel(wx, 0, wz);
    const g = this.groundVoxelY(wx, wz);
    for (let z = -1; z <= 1; z++) {
      for (let x = -1; x <= 1; x++) {
        this.setBlock(o.ix + x, g, o.iz + z, mat);
        this.setBlock(o.ix + x, g + 1, o.iz + z, mat);
      }
    }
    for (let y = 2; y < h; y++) {
      this.setBlock(o.ix, g + y, o.iz, y >= h - 2 ? tip : mat);
      if (y < h - 3) {
        this.setBlock(o.ix + 1, g + y, o.iz, mat);
        this.setBlock(o.ix, g + y, o.iz + 1, mat);
      }
    }
    this.setBlock(o.ix, g + 2, o.iz, Block.TNT);
    this.setBlock(o.ix, g + 1, o.iz + 1, Block.TNT);
  }

  private buildBridge(wx: number, wz: number, mat: BlockId, rail: BlockId, length: number, axis: "x" | "z"): void {
    const o = this.worldToVoxel(wx, 0, wz);
    const deckY = this.seaLevel + 2;
    const half = Math.floor(length / 2);
    for (let i = -half; i <= half; i++) {
      const arch = Math.abs(i) <= 2 ? 1 : 0;
      for (let w = -2; w <= 2; w++) {
        const ix = axis === "z" ? o.ix + w : o.ix + i;
        const iz = axis === "z" ? o.iz + i : o.iz + w;
        this.setBlock(ix, deckY + arch, iz, mat);
        if (Math.abs(w) === 2) this.setBlock(ix, deckY + arch + 1, iz, i % 2 === 0 ? rail : mat);
        if (Math.abs(i) === half - 1 || Math.abs(i) === 3) {
          for (let py = 1; py < deckY + arch; py++) this.setBlock(ix, py, iz, mat);
        }
      }
    }
    this.setBlock(o.ix, deckY + 1, o.iz, Block.TNT);
    if (axis === "z") {
      this.setBlock(o.ix, deckY + 1, o.iz - 3, Block.TNT);
      this.setBlock(o.ix, deckY + 1, o.iz + 3, Block.TNT);
    } else {
      this.setBlock(o.ix - 3, deckY + 1, o.iz, Block.TNT);
      this.setBlock(o.ix + 3, deckY + 1, o.iz, Block.TNT);
    }
  }
}

