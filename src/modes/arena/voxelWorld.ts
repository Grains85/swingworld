import * as THREE from "three";

export const VOXEL = 1;
export const WORLD_W = 56;
export const WORLD_H = 22;
export const WORLD_D = 104;
export const SEA_LEVEL = 5;
export const TEE_X = 0;
export const TEE_Z = 3.2;
export const TEE_SURFACE = 5;
export const WORLD_Z0 = 22;

export const Block = {
  AIR: 0,
  GRASS: 1,
  DIRT: 2,
  STONE: 3,
  SAND: 4,
  WATER: 5,
  WOOD: 6,
  LEAVES: 7,
  PLANKS: 8,
  COBBLE: 9,
} as const;

export type BlockId = (typeof Block)[keyof typeof Block];

export type VoxelHit = {
  ix: number;
  iy: number;
  iz: number;
  id: BlockId;
  x: number;
  y: number;
  z: number;
};

const OPAQUE: BlockId[] = [
  Block.GRASS,
  Block.DIRT,
  Block.STONE,
  Block.SAND,
  Block.WOOD,
  Block.LEAVES,
  Block.PLANKS,
  Block.COBBLE,
];

const CAPACITY: Record<number, number> = {
  [Block.GRASS]: WORLD_W * WORLD_D,
  [Block.DIRT]: WORLD_W * WORLD_D * 5,
  [Block.STONE]: WORLD_W * WORLD_D * 14,
  [Block.SAND]: WORLD_W * WORLD_D * 3,
  [Block.WATER]: WORLD_W * WORLD_D * 7,
  [Block.WOOD]: 900,
  [Block.LEAVES]: 4200,
  [Block.PLANKS]: 2800,
  [Block.COBBLE]: 4200,
};

function hash2(x: number, z: number): number {
  const n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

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

function pixelTexture(
  paint: (data: Uint8ClampedArray, size: number) => void,
): THREE.CanvasTexture | THREE.DataTexture {
  const size = 16;
  if (typeof document !== "undefined") {
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext?.("2d");
    if (ctx && typeof ctx.createImageData === "function" && typeof ctx.putImageData === "function") {
      const image = ctx.createImageData(size, size);
      if (image?.data) {
        paint(image.data, size);
        ctx.putImageData(image, 0, 0);
        const texture = new THREE.CanvasTexture(canvas);
        texture.magFilter = THREE.NearestFilter;
        texture.minFilter = THREE.NearestFilter;
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.needsUpdate = true;
        return texture;
      }
    }
  }
  const data = new Uint8ClampedArray(size * size * 4);
  paint(data, size);
  const texture = new THREE.DataTexture(data, size, size);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function fillNoise(
  data: Uint8ClampedArray,
  size: number,
  base: [number, number, number],
  variance: number,
  speck?: [number, number, number],
): void {
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = hash2(x + 3, y + 9);
      const i = (y * size + x) * 4;
      const tone = speck && n > 0.82 ? speck : base;
      const jitter = (n - 0.5) * variance;
      data[i] = Math.max(0, Math.min(255, tone[0] + jitter));
      data[i + 1] = Math.max(0, Math.min(255, tone[1] + jitter));
      data[i + 2] = Math.max(0, Math.min(255, tone[2] + jitter * 0.6));
      data[i + 3] = 255;
    }
  }
}

function grassTop(data: Uint8ClampedArray, size: number): void {
  fillNoise(data, size, [86, 168, 62], 28, [120, 196, 74]);
}

function grassSide(data: Uint8ClampedArray, size: number): void {
  fillNoise(data, size, [122, 86, 52], 22, [98, 68, 40]);
  for (let y = 0; y < 5; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const n = hash2(x + 1, y + 4);
      data[i] = 78 + n * 30;
      data[i + 1] = 150 + n * 36;
      data[i + 2] = 52 + n * 18;
    }
  }
}

function dirtTex(data: Uint8ClampedArray, size: number): void {
  fillNoise(data, size, [122, 86, 52], 24, [96, 66, 38]);
}

function stoneTex(data: Uint8ClampedArray, size: number): void {
  fillNoise(data, size, [128, 128, 132], 26, [104, 106, 112]);
}

function sandTex(data: Uint8ClampedArray, size: number): void {
  fillNoise(data, size, [214, 198, 132], 18, [232, 216, 150]);
}

function waterTex(data: Uint8ClampedArray, size: number): void {
  fillNoise(data, size, [42, 108, 196], 22, [72, 156, 220]);
}

function woodTex(data: Uint8ClampedArray, size: number): void {
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const ring = x === 0 || x === size - 1 || y === 0 || y === size - 1;
      const n = hash2(x, y + 2);
      data[i] = ring ? 78 : 112 + n * 24;
      data[i + 1] = ring ? 52 : 78 + n * 16;
      data[i + 2] = ring ? 28 : 42 + n * 10;
      data[i + 3] = 255;
    }
  }
}

function leavesTex(data: Uint8ClampedArray, size: number): void {
  fillNoise(data, size, [46, 122, 42], 30, [68, 150, 52]);
}

function planksTex(data: Uint8ClampedArray, size: number): void {
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const seam = y % 4 === 0 || x === 8;
      const n = hash2(x + 5, y);
      data[i] = seam ? 118 : 168 + n * 18;
      data[i + 1] = seam ? 82 : 122 + n * 12;
      data[i + 2] = seam ? 46 : 68 + n * 8;
      data[i + 3] = 255;
    }
  }
}

function cobbleTex(data: Uint8ClampedArray, size: number): void {
  fillNoise(data, size, [112, 112, 118], 20, [86, 86, 92]);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (x % 4 === 0 || y % 4 === 0) {
        const i = (y * size + x) * 4;
        data[i] = 78;
        data[i + 1] = 78;
        data[i + 2] = 82;
      }
    }
  }
}

function lambert(map: THREE.Texture, extras?: THREE.MeshLambertMaterialParameters): THREE.MeshLambertMaterial {
  return new THREE.MeshLambertMaterial({ map, ...extras });
}

export class VoxelWorld {
  readonly group = new THREE.Group();
  readonly voxels = new Uint8Array(WORLD_W * WORLD_H * WORLD_D);
  solidCount = 0;

  private readonly meshes = new Map<number, THREE.InstancedMesh>();
  private readonly dummy = new THREE.Object3D();
  private readonly textures: THREE.Texture[] = [];
  private dirty = true;

  constructor() {
    this.buildMeshes();
    this.generate();
  }

  index(ix: number, iy: number, iz: number): number {
    return ix + iz * WORLD_W + iy * WORLD_W * WORLD_D;
  }

  inBounds(ix: number, iy: number, iz: number): boolean {
    return ix >= 0 && iy >= 0 && iz >= 0 && ix < WORLD_W && iy < WORLD_H && iz < WORLD_D;
  }

  get(ix: number, iy: number, iz: number): BlockId {
    if (!this.inBounds(ix, iy, iz)) return Block.AIR;
    return this.voxels[this.index(ix, iy, iz)] as BlockId;
  }

  worldToVoxel(x: number, y: number, z: number): { ix: number; iy: number; iz: number } {
    return {
      ix: Math.floor(x + WORLD_W / 2),
      iy: Math.floor(y),
      iz: Math.floor(WORLD_Z0 - z),
    };
  }

  voxelCenter(ix: number, iy: number, iz: number): THREE.Vector3 {
    return new THREE.Vector3(ix - WORLD_W / 2 + 0.5, iy + 0.5, WORLD_Z0 - iz - 0.5);
  }

  isSolid(id: BlockId): boolean {
    return id !== Block.AIR && id !== Block.WATER;
  }

  generate(): void {
    this.voxels.fill(Block.AIR);
    this.solidCount = 0;

    for (let iz = 0; iz < WORLD_D; iz++) {
      for (let ix = 0; ix < WORLD_W; ix++) {
        const wx = ix - WORLD_W / 2 + 0.5;
        const wz = WORLD_Z0 - iz - 0.5;
        const height = this.terrainHeight(wx, wz);
        const sea = this.inSea(wx, wz);
        const beach = sea || this.nearSea(wx, wz);
        for (let iy = 0; iy < WORLD_H; iy++) {
          let id: BlockId = Block.AIR;
          if (iy < height) {
            if (iy === height - 1) id = beach ? Block.SAND : iy >= 11 ? Block.STONE : Block.GRASS;
            else if (iy >= height - 3) id = beach ? Block.SAND : Block.DIRT;
            else id = Block.STONE;
          } else if (sea && iy < SEA_LEVEL) {
            id = Block.WATER;
          }
          if (id !== Block.AIR) {
            this.voxels[this.index(ix, iy, iz)] = id;
            if (id !== Block.WATER) this.solidCount += 1;
          }
        }
      }
    }

    this.flattenTee();
    this.plantTrees();
    this.buildVillage();
    this.buildCastle();
    this.recountSolids();
    this.dirty = true;
    this.rebuildMeshes();
  }

  groundHeight(x: number, z: number): number {
    const { ix, iz } = this.worldToVoxel(x, 0, z);
    for (let iy = WORLD_H - 1; iy >= 0; iy--) {
      if (this.isSolid(this.get(ix, iy, iz))) return iy + 1;
    }
    return 0;
  }

  blast(
    x: number,
    y: number,
    z: number,
    radius: number,
    waterRadius: number,
    hits: VoxelHit[],
  ): { solids: number; water: number } {
    const min = this.worldToVoxel(x - waterRadius, y - waterRadius, z + waterRadius);
    const max = this.worldToVoxel(x + waterRadius, y + waterRadius, z - waterRadius);
    const ix0 = Math.max(0, Math.min(min.ix, max.ix) - 1);
    const ix1 = Math.min(WORLD_W - 1, Math.max(min.ix, max.ix) + 1);
    const iy0 = Math.max(0, Math.min(min.iy, max.iy) - 1);
    const iy1 = Math.min(WORLD_H - 1, Math.max(min.iy, max.iy) + 1);
    const iz0 = Math.max(0, Math.min(min.iz, max.iz) - 1);
    const iz1 = Math.min(WORLD_D - 1, Math.max(min.iz, max.iz) + 1);
    let solids = 0;
    let water = 0;
    const r2 = radius * radius;
    const w2 = waterRadius * waterRadius;

    for (let iy = iy0; iy <= iy1; iy++) {
      for (let iz = iz0; iz <= iz1; iz++) {
        for (let ix = ix0; ix <= ix1; ix++) {
          const id = this.get(ix, iy, iz);
          if (id === Block.AIR) continue;
          const c = this.voxelCenter(ix, iy, iz);
          const dx = c.x - x;
          const dy = c.y - y;
          const dz = c.z - z;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (c.z > TEE_Z - 3.4 && Math.hypot(c.x - TEE_X, c.z - TEE_Z) < 5.2) continue;
          if (id === Block.WATER) {
            if (d2 > w2) continue;
            this.voxels[this.index(ix, iy, iz)] = Block.AIR;
            water += 1;
            hits.push({ ix, iy, iz, id, x: c.x, y: c.y, z: c.z });
          } else if (d2 <= r2) {
            this.voxels[this.index(ix, iy, iz)] = Block.AIR;
            this.solidCount = Math.max(0, this.solidCount - 1);
            solids += 1;
            hits.push({ ix, iy, iz, id, x: c.x, y: c.y, z: c.z });
          }
        }
      }
    }
    if (solids + water > 0) this.dirty = true;
    return { solids, water };
  }

  rebuildIfDirty(): void {
    if (!this.dirty) return;
    this.rebuildMeshes();
  }

  dispose(): void {
    for (const mesh of this.meshes.values()) {
      mesh.geometry.dispose();
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) mat.dispose();
    }
    for (const texture of this.textures) texture.dispose();
    this.meshes.clear();
  }

  private recountSolids(): void {
    let count = 0;
    for (let i = 0; i < this.voxels.length; i++) {
      const id = this.voxels[i];
      if (id !== Block.AIR && id !== Block.WATER) count += 1;
    }
    this.solidCount = count;
  }

  private terrainHeight(wx: number, wz: number): number {
    const teeDist = Math.hypot(wx - TEE_X, wz - TEE_Z);
    const hills = fbm(wx * 0.045 + 8, wz * 0.045 + 3);
    const ridge = fbm(wx * 0.02 - 2, wz * 0.018 + 11);
    let height = 4.2 + hills * 5.4 + ridge * 3.2;
    if (wz < -18) height += Math.min(5, (-18 - wz) * 0.06);
    if (this.inSea(wx, wz)) height = 2.1 + hills * 1.1;
    else if (this.nearSea(wx, wz)) height = Math.min(height, 4.4 + hills);
    if (teeDist < 9.5) height = TEE_SURFACE;
    else if (teeDist < 14) height = THREE.MathUtils.lerp(TEE_SURFACE, height, (teeDist - 9.5) / 4.5);
    if (Math.abs(wx) < 8 && wz < TEE_Z && wz > -18) height = Math.min(height, TEE_SURFACE + 1);
    return Math.max(2, Math.min(WORLD_H - 4, Math.round(height)));
  }

  private inSea(wx: number, wz: number): boolean {
    const along = (wz + 36) / 16;
    const width = 18 + Math.sin(wx * 0.08) * 3;
    return Math.abs(along) < 1 && Math.abs(wx) < width + 8;
  }

  private nearSea(wx: number, wz: number): boolean {
    const along = (wz + 36) / 20;
    return Math.abs(along) < 1 && Math.abs(wx) < 28;
  }

  private flattenTee(): void {
    for (let iz = 0; iz < WORLD_D; iz++) {
      for (let ix = 0; ix < WORLD_W; ix++) {
        const c = this.voxelCenter(ix, 0, iz);
        if (Math.abs(c.x - TEE_X) > 10 || c.z < TEE_Z - 8 || c.z > TEE_Z + 16) continue;
        for (let iy = 0; iy < WORLD_H; iy++) {
          const id = iy < TEE_SURFACE - 3 ? Block.STONE : iy < TEE_SURFACE - 1 ? Block.DIRT : iy < TEE_SURFACE ? Block.GRASS : Block.AIR;
          this.voxels[this.index(ix, iy, iz)] = id;
        }
      }
    }
  }

  private plantTrees(): void {
    for (let iz = 4; iz < WORLD_D - 4; iz += 1) {
      for (let ix = 3; ix < WORLD_W - 3; ix += 1) {
        const c = this.voxelCenter(ix, 0, iz);
        if (Math.hypot(c.x - TEE_X, c.z - TEE_Z) < 12) continue;
        if (Math.abs(c.x) < 7 && c.z < TEE_Z && c.z > -22) continue;
        if (this.inSea(c.x, c.z) || this.nearSea(c.x, c.z)) continue;
        if (hash2(ix * 1.7, iz * 2.3) < 0.962) continue;
        const ground = this.groundHeight(c.x, c.z);
        if (ground < 5 || ground > 14) continue;
        if (this.get(ix, ground - 1, iz) !== Block.GRASS) continue;
        const trunk = 4 + Math.floor(hash2(ix, iz) * 2);
        for (let t = 0; t < trunk; t++) this.setIfAirOrReplace(ix, ground + t, iz, Block.WOOD);
        const top = ground + trunk;
        for (let ly = -2; ly <= 2; ly++) {
          const radius = ly >= 1 ? 1 : 2;
          for (let lz = -radius; lz <= radius; lz++) {
            for (let lx = -radius; lx <= radius; lx++) {
              if (Math.abs(lx) === radius && Math.abs(lz) === radius && hash2(ix + lx, iz + lz) > 0.45) continue;
              this.setIfAirOrReplace(ix + lx, top + ly, iz + lz, Block.LEAVES);
            }
          }
        }
      }
    }
  }

  private buildVillage(): void {
    this.house(-16, -14, 5, 4, 4);
    this.house(-11, -18, 4, 4, 5);
    this.house(14, -16, 5, 5, 4);
    this.house(18, -12, 4, 4, 4);
  }

  private house(wx: number, wz: number, w: number, d: number, h: number): void {
    const origin = this.worldToVoxel(wx, 0, wz);
    const ground = this.groundHeight(wx, wz);
    for (let z = 0; z < d; z++) {
      for (let x = 0; x < w; x++) {
        for (let y = 0; y < h; y++) {
          const edge = x === 0 || z === 0 || x === w - 1 || z === d - 1;
          const door = z === 0 && x === Math.floor(w / 2) && y < 2;
          const window = edge && y === 2 && (x === 1 || x === w - 2);
          if (!edge && y < h - 1) continue;
          if (door || window) continue;
          this.setIfAirOrReplace(origin.ix + x, ground + y, origin.iz + z, y === h - 1 ? Block.PLANKS : Block.COBBLE);
        }
        this.setIfAirOrReplace(origin.ix + x, ground - 1, origin.iz, Block.COBBLE);
      }
    }
  }

  private buildCastle(): void {
    const cx = 0;
    const cz = -78;
    const origin = this.worldToVoxel(cx, 0, cz);
    const ground = Math.max(6, this.groundHeight(cx, cz));
    for (let z = -6; z <= 6; z++) {
      for (let x = -6; x <= 6; x++) {
        const wall = Math.abs(x) === 6 || Math.abs(z) === 6;
        const tower = Math.abs(x) >= 5 && Math.abs(z) >= 5;
        for (let y = 0; y < (tower ? 12 : wall ? 7 : 1); y++) {
          if (!wall && y > 0) continue;
          this.setIfAirOrReplace(origin.ix + x, ground + y, origin.iz + z, Block.COBBLE);
        }
        if (wall && (x + z) % 2 === 0) this.setIfAirOrReplace(origin.ix + x, ground + (tower ? 12 : 7), origin.iz + z, Block.COBBLE);
      }
    }
    for (let y = 0; y < 9; y++) this.setIfAirOrReplace(origin.ix, ground + y, origin.iz, Block.PLANKS);
  }

  private setIfAirOrReplace(ix: number, iy: number, iz: number, id: BlockId): void {
    if (!this.inBounds(ix, iy, iz)) return;
    this.voxels[this.index(ix, iy, iz)] = id;
  }

  private exposed(ix: number, iy: number, iz: number, id: BlockId): boolean {
    const neighbors: [number, number, number][] = [
      [ix + 1, iy, iz],
      [ix - 1, iy, iz],
      [ix, iy + 1, iz],
      [ix, iy - 1, iz],
      [ix, iy, iz + 1],
      [ix, iy, iz - 1],
    ];
    for (const [nx, ny, nz] of neighbors) {
      const other = this.get(nx, ny, nz);
      if (other === Block.AIR) return true;
      if (id !== Block.WATER && other === Block.WATER) return true;
      if (id === Block.WATER && other !== Block.WATER) return true;
    }
    return iy === 0;
  }

  private rebuildMeshes(): void {
    const counts = new Map<number, number>();
    for (const id of [...OPAQUE, Block.WATER]) counts.set(id, 0);

    for (let iy = 0; iy < WORLD_H; iy++) {
      for (let iz = 0; iz < WORLD_D; iz++) {
        for (let ix = 0; ix < WORLD_W; ix++) {
          const id = this.get(ix, iy, iz);
          if (id === Block.AIR || !this.exposed(ix, iy, iz, id)) continue;
          const mesh = this.meshes.get(id);
          if (!mesh) continue;
          const count = counts.get(id) ?? 0;
          if (count >= mesh.instanceMatrix.count) continue;
          const c = this.voxelCenter(ix, iy, iz);
          this.dummy.position.copy(c);
          this.dummy.rotation.set(0, 0, 0);
          this.dummy.scale.set(1, 1, 1);
          this.dummy.updateMatrix();
          mesh.setMatrixAt(count, this.dummy.matrix);
          counts.set(id, count + 1);
        }
      }
    }

    for (const [id, mesh] of this.meshes) {
      mesh.count = counts.get(id) ?? 0;
      mesh.instanceMatrix.needsUpdate = true;
    }
    this.dirty = false;
  }

  private buildMeshes(): void {
    const grassTopMap = this.track(pixelTexture(grassTop));
    const grassSideMap = this.track(pixelTexture(grassSide));
    const dirtMap = this.track(pixelTexture(dirtTex));
    const stoneMap = this.track(pixelTexture(stoneTex));
    const sandMap = this.track(pixelTexture(sandTex));
    const waterMap = this.track(pixelTexture(waterTex));
    const woodMap = this.track(pixelTexture(woodTex));
    const leavesMap = this.track(pixelTexture(leavesTex));
    const planksMap = this.track(pixelTexture(planksTex));
    const cobbleMap = this.track(pixelTexture(cobbleTex));

    const grassMats = [
      lambert(grassSideMap),
      lambert(grassSideMap),
      lambert(grassTopMap),
      lambert(dirtMap),
      lambert(grassSideMap),
      lambert(grassSideMap),
    ];

    this.addMesh(Block.GRASS, grassMats);
    this.addMesh(Block.DIRT, lambert(dirtMap));
    this.addMesh(Block.STONE, lambert(stoneMap));
    this.addMesh(Block.SAND, lambert(sandMap));
    this.addMesh(Block.WOOD, lambert(woodMap));
    this.addMesh(Block.LEAVES, lambert(leavesMap));
    this.addMesh(Block.PLANKS, lambert(planksMap));
    this.addMesh(Block.COBBLE, lambert(cobbleMap));
    this.addMesh(
      Block.WATER,
      lambert(waterMap, { transparent: true, opacity: 0.72, depthWrite: false }),
    );
  }

  private addMesh(id: BlockId, material: THREE.Material | THREE.Material[]): void {
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(VOXEL, VOXEL, VOXEL), material, CAPACITY[id] ?? 1024);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.count = 0;
    if (id === Block.WATER) mesh.renderOrder = 2;
    this.meshes.set(id, mesh);
    this.group.add(mesh);
  }

  private track<T extends THREE.Texture>(texture: T): T {
    this.textures.push(texture);
    return texture;
  }
}
