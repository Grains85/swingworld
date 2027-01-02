// ============================================================================
// Chunked Visible-Face Voxel Terrain & Architecture Mesher
// Shared compact quad format ("BKVX" v2) for BOTH Three.js Web and Unreal HQ.
//
// Each packed quad is 28 bytes (4-byte aligned, little-endian):
//   [0..11]  float32 x, y, z     (world-space quad center, metres)
//   [12..19] float32 su, sv      (full quad extent along face U and V axes)
//   [20]     uint8   r           (sRGB red 0..255, with per-block variation)
//   [21]     uint8   g           (sRGB green 0..255)
//   [22]     uint8   b           (sRGB blue 0..255)
//   [23]     uint8   dirFlags    (bits 0..2: face dir 0..5 = +X,-X,+Y,-Y,+Z,-Z;
//                                 bit 3: water; bit 4: emissive; bit 5: foliage)
//   [24..27] uint8   ao0..ao3    (per-corner ambient occlusion 0..255 -> 0..1)
// ============================================================================

import * as THREE from "three";

export const QUAD_STRIDE_BYTES = 28;

export const FACE_PX = 0; // +X
export const FACE_NX = 1; // -X
export const FACE_PY = 2; // +Y
export const FACE_NY = 3; // -Y
export const FACE_PZ = 4; // +Z
export const FACE_NZ = 5; // -Z

export const CHUNK_MAT_OPAQUE = 0;
export const CHUNK_MAT_WATER = 1 << 3;
export const CHUNK_MAT_EMISSIVE = 1 << 4;
export const CHUNK_MAT_FOLIAGE = 1 << 5;

export type VoxelChunkData = {
  id: string;
  quadCount: number;
  /** Packed little-endian quads, byteLength === quadCount * 28 */
  quads: ArrayBuffer;
};

// Face basis: normal (nx,ny,nz), tangent U (ux,uy,uz), bitangent V (vx,vy,vz)
// Winding: (-u,-v), (+u,-v), (+u,+v), (-u,+v) gives outward counter-clockwise normal!
const FACE_BASIS: readonly [
  number, number, number,
  number, number, number,
  number, number, number,
][] = [
  // 0: +X  n=(1,0,0)   u=(0,0,-1) v=(0,1,0)  u x v = (1,0,0)
  [1, 0, 0, 0, 0, -1, 0, 1, 0],
  // 1: -X  n=(-1,0,0)  u=(0,0,1)  v=(0,1,0)  u x v = (-1,0,0)
  [-1, 0, 0, 0, 0, 1, 0, 1, 0],
  // 2: +Y  n=(0,1,0)   u=(1,0,0)  v=(0,0,-1) u x v = (0,1,0)
  [0, 1, 0, 1, 0, 0, 0, 0, -1],
  // 3: -Y  n=(0,-1,0)  u=(1,0,0)  v=(0,0,1)  u x v = (0,-1,0)
  [0, -1, 0, 1, 0, 0, 0, 0, 1],
  // 4: +Z  n=(0,0,1)   u=(1,0,0)  v=(0,1,0)  u x v = (0,0,1)
  [0, 0, 1, 1, 0, 0, 0, 1, 0],
  // 5: -Z  n=(0,0,-1)  u=(-1,0,0) v=(0,1,0)  u x v = (0,0,-1)
  [0, 0, -1, -1, 0, 0, 0, 1, 0],
];

const AO_LUT = [255, 206, 164, 128] as const;

export function hash3i(x: number, y: number, z: number, seed = 1337): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 2147483647) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

export function packRgbFlags(r: number, g: number, b: number, matFlags = CHUNK_MAT_OPAQUE): number {
  const cr = r < 0 ? 0 : r > 255 ? 255 : r | 0;
  const cg = g < 0 ? 0 : g > 255 ? 255 : g | 0;
  const cb = b < 0 ? 0 : b > 255 ? 255 : b | 0;
  // Bit 31 marks occupied cell (so pure black is still non-zero)
  return (0x80000000 | ((matFlags & 0x38) << 21) | (cr << 16) | (cg << 8) | cb) >>> 0;
}

export function varyHexColor(hex: number, x: number, y: number, z: number, amount = 14, warmShift = 4): [number, number, number] {
  const h1 = hash3i(x, y, z, 911) - 0.5;
  const h2 = hash3i(x, y, z, 3571) - 0.5;
  const br = (hex >> 16) & 255;
  const bg = (hex >> 8) & 255;
  const bb = hex & 255;
  const d = h1 * amount * 2;
  const w = h2 * warmShift * 2;
  return [
    Math.max(0, Math.min(255, Math.round(br + d + w))),
    Math.max(0, Math.min(255, Math.round(bg + d + w * 0.35))),
    Math.max(0, Math.min(255, Math.round(bb + d - w * 0.6))),
  ];
}

// ----------------------------------------------------------------------------
// Growable Quad Stream -> VoxelChunkData
// ----------------------------------------------------------------------------

export class QuadStream {
  private buf: ArrayBuffer;
  private dv: DataView;
  private u8: Uint8Array;
  private cap: number;
  count = 0;

  constructor(initialQuads = 4096) {
    this.cap = Math.max(64, initialQuads);
    this.buf = new ArrayBuffer(this.cap * QUAD_STRIDE_BYTES);
    this.dv = new DataView(this.buf);
    this.u8 = new Uint8Array(this.buf);
  }

  private ensure(extra = 1): void {
    if (this.count + extra <= this.cap) return;
    const nextCap = Math.max(this.cap * 2, this.count + extra);
    const nextBuf = new ArrayBuffer(nextCap * QUAD_STRIDE_BYTES);
    new Uint8Array(nextBuf).set(this.u8.subarray(0, this.count * QUAD_STRIDE_BYTES));
    this.buf = nextBuf;
    this.dv = new DataView(this.buf);
    this.u8 = new Uint8Array(this.buf);
    this.cap = nextCap;
  }

  push(
    x: number,
    y: number,
    z: number,
    su: number,
    sv: number,
    r: number,
    g: number,
    b: number,
    dir: number,
    matFlags: number,
    ao0: number,
    ao1: number,
    ao2: number,
    ao3: number,
  ): void {
    this.ensure(1);
    const off = this.count * QUAD_STRIDE_BYTES;
    this.dv.setFloat32(off, x, true);
    this.dv.setFloat32(off + 4, y, true);
    this.dv.setFloat32(off + 8, z, true);
    this.dv.setFloat32(off + 12, su, true);
    this.dv.setFloat32(off + 16, sv, true);
    this.u8[off + 20] = r;
    this.u8[off + 21] = g;
    this.u8[off + 22] = b;
    this.u8[off + 23] = (dir & 7) | (matFlags & 0x38);
    this.u8[off + 24] = ao0;
    this.u8[off + 25] = ao1;
    this.u8[off + 26] = ao2;
    this.u8[off + 27] = ao3;
    this.count++;
  }

  toChunk(id: string): VoxelChunkData {
    return {
      id,
      quadCount: this.count,
      quads: this.buf.slice(0, this.count * QUAD_STRIDE_BYTES),
    };
  }
}

// ----------------------------------------------------------------------------
// Sparse Chunked Voxel Volume (supports 0.5m, 1.0m, 2.0m grids)
// Chunk size: 16 x 16 x 16 cells (4096 uint32 = 16 KB per active subchunk)
// ----------------------------------------------------------------------------

const CS = 16;
const CS_MASK = 15;
const CS_SHIFT = 4;

export class VoxelVolume {
  readonly step: number;
  private subchunks = new Map<number, Uint32Array>();

  constructor(step: number) {
    this.step = step;
  }

  private static chunkKey(cx: number, cy: number, cz: number): number {
    // Supports cx,cz in [-512..511], cy in [-128..383]
    return ((cx + 512) & 0x3ff) | (((cz + 512) & 0x3ff) << 10) | (((cy + 128) & 0x3ff) << 20);
  }

  private getOrCreateSub(cx: number, cy: number, cz: number): Uint32Array {
    const key = VoxelVolume.chunkKey(cx, cy, cz);
    let arr = this.subchunks.get(key);
    if (!arr) {
      arr = new Uint32Array(CS * CS * CS);
      this.subchunks.set(key, arr);
    }
    return arr;
  }

  setCell(gx: number, gy: number, gz: number, packed: number): void {
    const cx = gx >> CS_SHIFT;
    const cy = gy >> CS_SHIFT;
    const cz = gz >> CS_SHIFT;
    const lx = gx & CS_MASK;
    const ly = gy & CS_MASK;
    const lz = gz & CS_MASK;
    const arr = this.getOrCreateSub(cx, cy, cz);
    arr[(ly << 8) | (lz << 4) | lx] = packed;
  }

  setCellHex(gx: number, gy: number, gz: number, hex: number, matFlags = CHUNK_MAT_OPAQUE, vary = 12, warm = 4): void {
    const [r, g, b] = varyHexColor(hex, gx, gy, gz, vary, warm);
    this.setCell(gx, gy, gz, packRgbFlags(r, g, b, matFlags));
  }

  getCell(gx: number, gy: number, gz: number): number {
    const key = VoxelVolume.chunkKey(gx >> CS_SHIFT, gy >> CS_SHIFT, gz >> CS_SHIFT);
    const arr = this.subchunks.get(key);
    if (!arr) return 0;
    return arr[((gy & CS_MASK) << 8) | ((gz & CS_MASK) << 4) | (gx & CS_MASK)];
  }

  clearCell(gx: number, gy: number, gz: number): void {
    const key = VoxelVolume.chunkKey(gx >> CS_SHIFT, gy >> CS_SHIFT, gz >> CS_SHIFT);
    const arr = this.subchunks.get(key);
    if (!arr) return;
    arr[((gy & CS_MASK) << 8) | ((gz & CS_MASK) << 4) | (gx & CS_MASK)] = 0;
  }

  /** Fill an axis-aligned box in world coordinates [x0..x1, y0..y1, z0..z1] */
  fillWorldBox(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    hex: number,
    matFlags = CHUNK_MAT_OPAQUE,
    vary = 12,
    warm = 4,
  ): void {
    const inv = 1 / this.step;
    const gx0 = Math.floor(Math.min(x0, x1) * inv);
    const gx1 = Math.floor(Math.max(x0, x1) * inv);
    const gy0 = Math.floor(Math.min(y0, y1) * inv);
    const gy1 = Math.floor(Math.max(y0, y1) * inv);
    const gz0 = Math.floor(Math.min(z0, z1) * inv);
    const gz1 = Math.floor(Math.max(z0, z1) * inv);
    for (let gy = gy0; gy <= gy1; gy++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        for (let gx = gx0; gx <= gx1; gx++) {
          this.setCellHex(gx, gy, gz, hex, matFlags, vary, warm);
        }
      }
    }
  }

  /** Fill a box with masonry palette picking per cell */
  fillMasonryBox(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    palette: readonly number[],
    vary = 10,
    matFlags = CHUNK_MAT_OPAQUE,
  ): void {
    const inv = 1 / this.step;
    const gx0 = Math.floor(Math.min(x0, x1) * inv);
    const gx1 = Math.floor(Math.max(x0, x1) * inv);
    const gy0 = Math.floor(Math.min(y0, y1) * inv);
    const gy1 = Math.floor(Math.max(y0, y1) * inv);
    const gz0 = Math.floor(Math.min(z0, z1) * inv);
    const gz1 = Math.floor(Math.max(z0, z1) * inv);
    const len = palette.length;
    for (let gy = gy0; gy <= gy1; gy++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        for (let gx = gx0; gx <= gx1; gx++) {
          const idx = Math.floor(hash3i(gx, gy, gz, 4219) * len) % len;
          this.setCellHex(gx, gy, gz, palette[idx], matFlags, vary, 5);
        }
      }
    }
  }

  /** Fill a voxel sphere / ellipsoid in world coordinates */
  fillEllipsoid(
    cx: number,
    cy: number,
    cz: number,
    rx: number,
    ry: number,
    rz: number,
    palette: readonly number[],
    matFlags = CHUNK_MAT_OPAQUE,
    vary = 14,
    density = 1.0,
  ): void {
    const inv = 1 / this.step;
    const gx0 = Math.floor((cx - rx) * inv);
    const gx1 = Math.ceil((cx + rx) * inv);
    const gy0 = Math.floor((cy - ry) * inv);
    const gy1 = Math.ceil((cy + ry) * inv);
    const gz0 = Math.floor((cz - rz) * inv);
    const gz1 = Math.ceil((cz + rz) * inv);
    const irx = 1 / Math.max(0.01, rx);
    const iry = 1 / Math.max(0.01, ry);
    const irz = 1 / Math.max(0.01, rz);
    const len = palette.length;
    for (let gy = gy0; gy <= gy1; gy++) {
      const wy = (gy + 0.5) * this.step;
      const dy = (wy - cy) * iry;
      const dy2 = dy * dy;
      if (dy2 > 1.02) continue;
      for (let gz = gz0; gz <= gz1; gz++) {
        const wz = (gz + 0.5) * this.step;
        const dz = (wz - cz) * irz;
        const dyz2 = dy2 + dz * dz;
        if (dyz2 > 1.02) continue;
        for (let gx = gx0; gx <= gx1; gx++) {
          const wx = (gx + 0.5) * this.step;
          const dx = (wx - cx) * irx;
          const d2 = dyz2 + dx * dx;
          if (d2 > 1.0) continue;
          if (density < 1.0 && d2 > 0.58 && hash3i(gx, gy, gz, 7919) > density) continue;
          const idx = Math.floor(hash3i(gx, gy, gz, 1031) * len) % len;
          this.setCellHex(gx, gy, gz, palette[idx], matFlags, vary, 4);
        }
      }
    }
  }

  /** Carve air in an axis-aligned world box */
  carveWorldBox(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): void {
    const inv = 1 / this.step;
    const gx0 = Math.floor(Math.min(x0, x1) * inv);
    const gx1 = Math.floor(Math.max(x0, x1) * inv);
    const gy0 = Math.floor(Math.min(y0, y1) * inv);
    const gy1 = Math.floor(Math.max(y0, y1) * inv);
    const gz0 = Math.floor(Math.min(z0, z1) * inv);
    const gz1 = Math.floor(Math.max(z0, z1) * inv);
    for (let gy = gy0; gy <= gy1; gy++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        for (let gx = gx0; gx <= gx1; gx++) {
          this.clearCell(gx, gy, gz);
        }
      }
    }
  }

  private isOpaqueAt(gx: number, gy: number, gz: number): boolean {
    const v = this.getCell(gx, gy, gz);
    if (v === 0) return false;
    const flags = (v >>> 21) & 0x38;
    return (flags & CHUNK_MAT_WATER) === 0;
  }

  private cornerAo(
    gx: number,
    gy: number,
    gz: number,
    nx: number,
    ny: number,
    nz: number,
    ux: number,
    uy: number,
    uz: number,
    vx: number,
    vy: number,
    vz: number,
    su: number,
    sv: number,
  ): number {
    const ox = gx + nx;
    const oy = gy + ny;
    const oz = gz + nz;
    const s1 = this.isOpaqueAt(ox + ux * su, oy + uy * su, oz + uz * su) ? 1 : 0;
    const s2 = this.isOpaqueAt(ox + vx * sv, oy + vy * sv, oz + vz * sv) ? 1 : 0;
    if (s1 && s2) return AO_LUT[3];
    const c = this.isOpaqueAt(ox + ux * su + vx * sv, oy + uy * su + vy * sv, oz + uz * su + vz * sv) ? 1 : 0;
    return AO_LUT[s1 + s2 + c];
  }

  /**
   * Extract visible faces into spatial VoxelChunkData buckets (grouped by 64m world cells).
   */
  extractChunks(prefix: string, groupMeters = 96): VoxelChunkData[] {
    const streams = new Map<string, QuadStream>();
    const s = this.step;
    const hs = s * 0.5;

    for (const [key, arr] of this.subchunks) {
      const cx = (key & 0x3ff) - 512;
      const cz = ((key >>> 10) & 0x3ff) - 512;
      const cy = ((key >>> 20) & 0x3ff) - 128;
      const baseX = cx << CS_SHIFT;
      const baseY = cy << CS_SHIFT;
      const baseZ = cz << CS_SHIFT;

      const gxGroup = Math.floor((baseX * s) / groupMeters);
      const gzGroup = Math.floor((baseZ * s) / groupMeters);
      const bucketId = `${prefix}_${gxGroup}_${gzGroup}`;
      let stream = streams.get(bucketId);
      if (!stream) {
        stream = new QuadStream(2048);
        streams.set(bucketId, stream);
      }

      for (let ly = 0; ly < CS; ly++) {
        const gy = baseY + ly;
        const wy = (gy + 0.5) * s;
        for (let lz = 0; lz < CS; lz++) {
          const gz = baseZ + lz;
          const wz = (gz + 0.5) * s;
          const rowOff = (ly << 8) | (lz << 4);
          for (let lx = 0; lx < CS; lx++) {
            const packed = arr[rowOff | lx];
            if (packed === 0) continue;
            const gx = baseX + lx;
            const wx = (gx + 0.5) * s;

            const r = (packed >>> 16) & 255;
            const g = (packed >>> 8) & 255;
            const b = packed & 255;
            const matFlags = (packed >>> 21) & 0x38;
            const isWater = (matFlags & CHUNK_MAT_WATER) !== 0;
            const isEmissive = (matFlags & CHUNK_MAT_EMISSIVE) !== 0;

            for (let dir = 0; dir < 6; dir++) {
              const basis = FACE_BASIS[dir];
              const nx = basis[0];
              const ny = basis[1];
              const nz = basis[2];
              const nb = this.getCell(gx + nx, gy + ny, gz + nz);
              if (nb !== 0) {
                const nbWater = (((nb >>> 21) & 0x38) & CHUNK_MAT_WATER) !== 0;
                // Cull if neighbor is opaque, or if both are water
                if (!nbWater || isWater) continue;
              }
              // Skip downward underside faces below y = -2 to save triangles
              if (dir === FACE_NY && wy < 1.5) continue;

              const ux = basis[3], uy = basis[4], uz = basis[5];
              const vx = basis[6], vy = basis[7], vz = basis[8];
              let ao0 = 255, ao1 = 255, ao2 = 255, ao3 = 255;
              if (!isEmissive && !isWater) {
                ao0 = this.cornerAo(gx, gy, gz, nx, ny, nz, ux, uy, uz, vx, vy, vz, -1, -1);
                ao1 = this.cornerAo(gx, gy, gz, nx, ny, nz, ux, uy, uz, vx, vy, vz, 1, -1);
                ao2 = this.cornerAo(gx, gy, gz, nx, ny, nz, ux, uy, uz, vx, vy, vz, 1, 1);
                ao3 = this.cornerAo(gx, gy, gz, nx, ny, nz, ux, uy, uz, vx, vy, vz, -1, 1);
              }
              stream.push(
                wx + nx * hs,
                wy + ny * hs,
                wz + nz * hs,
                s,
                s,
                r,
                g,
                b,
                dir,
                matFlags,
                ao0,
                ao1,
                ao2,
                ao3,
              );
            }
          }
        }
      }
    }

    const out: VoxelChunkData[] = [];
    for (const [id, st] of streams) {
      if (st.count > 0) out.push(st.toChunk(id));
    }
    return out;
  }
}

// ----------------------------------------------------------------------------
// Procedural 16x16 Voxel Surface Texture (crisp tactile grain + subtle bevel)
// ----------------------------------------------------------------------------

let cachedVoxelTex: THREE.CanvasTexture | null = null;

export function getVoxelMicroTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  if (cachedVoxelTex) return cachedVoxelTex;
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const img = typeof ctx.createImageData === "function" ? ctx.createImageData(size, size) : null;
  if (!img || !img.data) return null;
  const d = img.data;
  // 8x8 texels per block face, upscaled cleanly to 64x64
  for (let y = 0; y < size; y++) {
    const ty = y >> 3;
    for (let x = 0; x < size; x++) {
      const tx = x >> 3;
      const edge = tx === 0 || ty === 0 || tx === 7 || ty === 7;
      const hiEdge = tx === 0 || ty === 0;
      const loEdge = tx === 7 || ty === 7;
      const n = (hash3i(tx, ty, 19, 773) - 0.5) * 10;
      let v = 244 + n;
      if (hiEdge) v += 4;
      else if (loEdge) v -= 7;
      else if (edge) v -= 3;
      const c = Math.max(205, Math.min(255, Math.round(v)));
      const idx = (y * size + x) * 4;
      d[idx] = c;
      d[idx + 1] = c;
      d[idx + 2] = c;
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  tex.userData.shared = true; // Active and preloaded terrain use the same singleton.
  cachedVoxelTex = tex;
  return tex;
}

// ----------------------------------------------------------------------------
// Three.js Builder from VoxelChunkData[]
// ----------------------------------------------------------------------------

function srgbToLinear(u8: number): number {
  const c = u8 / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

export type ChunkMeshStats = {
  chunkCount: number;
  meshCount: number;
  quadCount: number;
  triangleCount: number;
};

// Plain typed arrays and bounding data can move from a worker without
// serializing Three.js objects or recomputing bounds on the render thread.
export type ChunkSurface = {
  id: string;
  bucket: number;
  positions: Float32Array;
  normals: Float32Array;
  colors: Float32Array;
  uv: Float32Array;
  index: Uint16Array | Uint32Array;
  bounds: [number, number, number, number];
};

export function terrainTransfers(chunks: VoxelChunkData[], surfaces: ChunkSurface[]): Transferable[] {
  const buffers = new Set<Transferable>(chunks.map(c => c.quads));
  for (const surface of surfaces) {
    for (const attribute of [surface.positions, surface.normals, surface.colors, surface.uv, surface.index]) {
      buffers.add(attribute.buffer);
    }
  }
  return [...buffers];
}

export function prepareChunkSurfaces(chunks: readonly VoxelChunkData[]): ChunkSurface[] {
  const surfaces: ChunkSurface[] = [];
  // Separate buckets per chunk: 0=opaque, 1=water, 2=emissive
  for (const chunk of chunks) {
    if (chunk.quadCount <= 0) continue;
    const dv = new DataView(chunk.quads);
    const u8 = new Uint8Array(chunk.quads);

    const counts = [0, 0, 0];
    for (let i = 0; i < chunk.quadCount; i++) {
      const df = u8[i * QUAD_STRIDE_BYTES + 23];
      const bucket = (df & CHUNK_MAT_EMISSIVE) ? 2 : (df & CHUNK_MAT_WATER) ? 1 : 0;
      counts[bucket]++;
    }

    const posArrs = counts.map((c) => new Float32Array(c * 12));
    const normArrs = counts.map((c) => new Float32Array(c * 12));
    const colArrs = counts.map((c) => new Float32Array(c * 12));
    const uvArrs = counts.map((c) => new Float32Array(c * 8));
    const idxArrs = counts.map((c) => (c * 4 > 65535 ? new Uint32Array(c * 6) : new Uint16Array(c * 6)));
    const cursors = [0, 0, 0];

    for (let i = 0; i < chunk.quadCount; i++) {
      const off = i * QUAD_STRIDE_BYTES;
      const cx = dv.getFloat32(off, true);
      const cy = dv.getFloat32(off + 4, true);
      const cz = dv.getFloat32(off + 8, true);
      const su = dv.getFloat32(off + 12, true);
      const sv = dv.getFloat32(off + 16, true);
      const r8 = u8[off + 20];
      const g8 = u8[off + 21];
      const b8 = u8[off + 22];
      const df = u8[off + 23];
      const dir = df & 7;
      const bucket = (df & CHUNK_MAT_EMISSIVE) ? 2 : (df & CHUNK_MAT_WATER) ? 1 : 0;
      const ao0 = u8[off + 24] / 255;
      const ao1 = u8[off + 25] / 255;
      const ao2 = u8[off + 26] / 255;
      const ao3 = u8[off + 27] / 255;

      const basis = FACE_BASIS[dir < 6 ? dir : 2];
      const nx = basis[0], ny = basis[1], nz = basis[2];
      const ux = basis[3] * su * 0.5, uy = basis[4] * su * 0.5, uz = basis[5] * su * 0.5;
      const vx = basis[6] * sv * 0.5, vy = basis[7] * sv * 0.5, vz = basis[8] * sv * 0.5;

      // Subtle directional face shading (keeps midday bright while giving crisp block edges)
      const isFarMtn = chunk.id.startsWith("mountains") || chunk.id.startsWith("foothills");
      const faceShade = isFarMtn
        ? (dir === FACE_PY ? 0.94 : dir === FACE_NX ? 0.80 : dir === FACE_PX ? 0.91 : 0.87)
        : (dir === FACE_PY ? 1.08 : dir === FACE_PX ? 1.06 : dir === FACE_PZ ? 1.03 : dir === FACE_NX ? 0.70 : dir === FACE_NZ ? 0.76 : 0.68);
      const isCoolShade = !isFarMtn && (dir === FACE_NX || dir === FACE_NZ);
      const isWarmSun = !isFarMtn && (dir === FACE_PY || dir === FACE_PX || dir === FACE_PZ);
      const lr = srgbToLinear(r8) * faceShade * (isCoolShade ? 0.89 : isWarmSun ? 1.04 : 0.94);
      const lg = srgbToLinear(g8) * faceShade * (isCoolShade ? 0.95 : isWarmSun ? 1.01 : 0.99);
      const lb = srgbToLinear(b8) * faceShade * (isCoolShade ? 1.11 : isWarmSun ? 0.94 : 1.08);

      const q = cursors[bucket]++;
      const vBase = q * 4;
      const pOff = q * 12;
      const uOff = q * 8;
      const iOff = q * 6;

      const pos = posArrs[bucket];
      const norm = normArrs[bucket];
      const col = colArrs[bucket];
      const uv = uvArrs[bucket];
      const idx = idxArrs[bucket];

      // 4 corners: (-u,-v), (+u,-v), (+u,+v), (-u,+v)
      pos[pOff]     = cx - ux - vx; pos[pOff + 1]  = cy - uy - vy; pos[pOff + 2]  = cz - uz - vz;
      pos[pOff + 3] = cx + ux - vx; pos[pOff + 4]  = cy + uy - vy; pos[pOff + 5]  = cz + uz - vz;
      pos[pOff + 6] = cx + ux + vx; pos[pOff + 7]  = cy + uy + vy; pos[pOff + 8]  = cz + uz + vz;
      pos[pOff + 9] = cx - ux + vx; pos[pOff + 10] = cy - uy + vy; pos[pOff + 11] = cz - uz + vz;

      for (let k = 0; k < 4; k++) {
        norm[pOff + k * 3] = nx;
        norm[pOff + k * 3 + 1] = ny;
        norm[pOff + k * 3 + 2] = nz;
      }

      const aos = [ao0, ao1, ao2, ao3];
      for (let k = 0; k < 4; k++) {
        const a = aos[k];
        col[pOff + k * 3] = lr * a;
        col[pOff + k * 3 + 1] = lg * a;
        col[pOff + k * 3 + 2] = lb * a;
      }

      // Tile UV at 1 repeat per block (clamped so 4m mountain blocks have gentle grain)
      const tileU = Math.min(2, Math.max(1, Math.round(su)));
      const tileV = Math.min(2, Math.max(1, Math.round(sv)));
      uv[uOff] = 0; uv[uOff + 1] = 0;
      uv[uOff + 2] = tileU; uv[uOff + 3] = 0;
      uv[uOff + 4] = tileU; uv[uOff + 5] = tileV;
      uv[uOff + 6] = 0; uv[uOff + 7] = tileV;

      // Flip diagonal if AO interpolation looks cleaner (classic Minecraft AO quad flip)
      if (ao0 + ao2 > ao1 + ao3) {
        idx[iOff] = vBase; idx[iOff + 1] = vBase + 1; idx[iOff + 2] = vBase + 2;
        idx[iOff + 3] = vBase; idx[iOff + 4] = vBase + 2; idx[iOff + 5] = vBase + 3;
      } else {
        idx[iOff] = vBase + 1; idx[iOff + 1] = vBase + 2; idx[iOff + 2] = vBase + 3;
        idx[iOff + 3] = vBase + 1; idx[iOff + 4] = vBase + 3; idx[iOff + 5] = vBase;
      }
    }

    for (let b = 0; b < 3; b++) {
      if (counts[b] === 0) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(posArrs[b], 3));
      geo.computeBoundingSphere();
      const { center, radius } = geo.boundingSphere!;
      surfaces.push({
        id: chunk.id, bucket: b, positions: posArrs[b], normals: normArrs[b],
        colors: colArrs[b], uv: uvArrs[b], index: idxArrs[b],
        bounds: [center.x, center.y, center.z, radius],
      });
    }
  }
  return surfaces;
}

export function buildThreeChunkMeshes(chunks: readonly VoxelChunkData[], prepared?: ChunkSurface[]): {
  group: THREE.Group;
  stats: ChunkMeshStats;
} {
  const group = new THREE.Group();
  const tex = getVoxelMicroTexture();

  const opaqueMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.84,
    metalness: 0.03,
    map: tex ?? null,
  });

  const waterMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.08,
    metalness: 0.26,
    map: tex ?? null,
    emissive: new THREE.Color(0x10648c),
    emissiveIntensity: 0.28,
  });

  const emissiveMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.28,
    metalness: 0.08,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.62,
  });
  // Emissive uses vertex color via onBeforeCompile or Basic-like boost; MeshBasicMaterial-free PBR works well with emissiveMap=null,
  // or we use MeshLambertMaterial/MeshBasicMaterial for pure bright glowing crystals/lava/lanterns so they pop!
  const glowMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    vertexColors: true,
  });
  emissiveMat.dispose();

  const mats = [opaqueMat, waterMat, glowMat];
  const surfaces = prepared ?? prepareChunkSurfaces(chunks);
  const totalQuads = chunks.reduce((sum, chunk) => sum + chunk.quadCount, 0);
  for (const chunk of surfaces) {
    const b = chunk.bucket;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(chunk.positions, 3));
    geo.setAttribute("normal", new THREE.BufferAttribute(chunk.normals, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(chunk.colors, 3));
    geo.setAttribute("uv", new THREE.BufferAttribute(chunk.uv, 2));
    geo.setIndex(new THREE.BufferAttribute(chunk.index, 1));
    const [x, y, z, radius] = chunk.bounds;
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(x, y, z), radius);
    const isFarMtnMesh = b === 0 && (chunk.id.startsWith("mountains") || chunk.id.startsWith("foothills"));
    const meshMat = isFarMtnMesh
      ? new THREE.MeshBasicMaterial({ vertexColors: true, fog: true })
      : mats[b];
    const mesh = new THREE.Mesh(geo, meshMat);
    mesh.castShadow = b === 0 && !chunk.id.includes("mountains") && !chunk.id.includes("horizon") && !chunk.id.includes("_far");
    mesh.receiveShadow = b !== 2;
    group.add(mesh);
  }

  return {
    group,
    stats: {
      chunkCount: chunks.length,
      meshCount: surfaces.length,
      quadCount: totalQuads,
      triangleCount: totalQuads * 2,
    },
  };
}

