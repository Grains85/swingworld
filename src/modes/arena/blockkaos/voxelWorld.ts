// ============================================================================
// Blockkaos Voxel World Generator — Fine 0.5m/2.0m/4.5m Chunked Voxel Worlds
// Uses shared VoxelVolume ("BKVX" v2) for crisp visible-face culled terrain,
// per-corner ambient occlusion, per-block colour variation, open multi-ridge
// horizons, snow-capped hero peaks, distant castles/villages, and lively props.
// Destructible targets remain in VoxelBuilder for full golf physics & TNT.
// ============================================================================

import { VoxelBuilder } from "./builder";
import {
  VOXEL_PALETTE,
  VOXEL_FLAG_TREE,
  VOXEL_FLAG_DESTRUCTIBLE,
  VOXEL_FLAG_GLOW,
  VOXEL_FLAG_STATIC_PROP,
  VOXEL_FLAG_TNT,
  VoxelMat,
  type VoxelMatId,
} from "./palette";
import {
  CHUNK_MAT_EMISSIVE,
  CHUNK_MAT_FOLIAGE,
  CHUNK_MAT_OPAQUE,
  CHUNK_MAT_WATER,
  VoxelVolume,
  hash3i,
  type VoxelChunkData,
} from "./voxelChunkMesher";

// ----------------------------------------------------------------------------
// Deterministic 2D Value Noise & fBm
// ----------------------------------------------------------------------------

function hash2(ix: number, iz: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function smoothstep(t: number): number {
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  return c * c * (3 - 2 * c);
}

export function noise2D(x: number, z: number, seed = 1337): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = smoothstep(x - ix);
  const fz = smoothstep(z - iz);
  const a = hash2(ix, iz, seed);
  const b = hash2(ix + 1, iz, seed);
  const c = hash2(ix, iz + 1, seed);
  const d = hash2(ix + 1, iz + 1, seed);
  const ab = a + (b - a) * fx;
  const cd = c + (d - c) * fx;
  return ab + (cd - ab) * fz;
}

export function fbm2D(x: number, z: number, seed = 1337, octaves = 3): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += noise2D(x * freq, z * freq, seed + i * 97) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return sum / norm;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpHex(hexA: number, hexB: number, t: number): number {
  const k = clamp(t, 0, 1);
  const r = Math.round(lerp((hexA >> 16) & 255, (hexB >> 16) & 255, k));
  const g = Math.round(lerp((hexA >> 8) & 255, (hexB >> 8) & 255, k));
  const b = Math.round(lerp(hexA & 255, hexB & 255, k));
  return (r << 16) | (g << 8) | b;
}

function distToPolylineXZ(
  x: number,
  z: number,
  pts: ReadonlyArray<readonly [number, number]>,
): { dist: number; t: number } {
  let bestD2 = Infinity;
  let bestT = 0;
  const segCount = pts.length - 1;
  for (let i = 0; i < segCount; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const dx = bx - ax;
    const dz = bz - az;
    const len2 = dx * dx + dz * dz || 1;
    const u = clamp(((x - ax) * dx + (z - az) * dz) / len2, 0, 1);
    const px = ax + dx * u;
    const pz = az + dz * u;
    const d2 = (x - px) * (x - px) + (z - pz) * (z - pz);
    if (d2 < bestD2) {
      bestD2 = d2;
      bestT = (i + u) / segCount;
    }
  }
  return { dist: Math.sqrt(bestD2), t: bestT };
}

// ----------------------------------------------------------------------------
// Shared Heightfield Crust Filler & Voxel Prop Stamps (for VoxelVolume)
// ----------------------------------------------------------------------------

type SurfaceSample = {
  hex: number;
  subHex?: number;
  matFlags?: number;
  vary?: number;
  warm?: number;
};

function fillHeightfieldCrust(
  vol: VoxelVolume,
  xMin: number,
  xMax: number,
  zMin: number,
  zMax: number,
  heightFn: (x: number, z: number) => number,
  surfaceFn: (x: number, y: number, z: number, slope: number) => SurfaceSample,
  baseCrust = 1,
  maxCliffDrop = 10,
): void {
  const s = vol.step;
  const gx0 = Math.floor(xMin / s);
  const gx1 = Math.floor(xMax / s);
  const gz0 = Math.floor(zMin / s);
  const gz1 = Math.floor(zMax / s);
  const nx = gx1 - gx0 + 1;
  const nz = gz1 - gz0 + 1;
  const heights = new Int16Array(nx * nz);

  for (let iz = 0; iz < nz; iz++) {
    const wz = (gz0 + iz + 0.5) * s;
    const row = iz * nx;
    for (let ix = 0; ix < nx; ix++) {
      const wx = (gx0 + ix + 0.5) * s;
      heights[row + ix] = Math.round(heightFn(wx, wz) / s);
    }
  }

  for (let iz = 0; iz < nz; iz++) {
    const gz = gz0 + iz;
    const wz = (gz + 0.5) * s;
    const row = iz * nx;
    for (let ix = 0; ix < nx; ix++) {
      const gx = gx0 + ix;
      const wx = (gx + 0.5) * s;
      const gyTop = heights[row + ix];
      let minNb = gyTop;
      if (ix > 0) minNb = Math.min(minNb, heights[row + ix - 1]);
      if (ix + 1 < nx) minNb = Math.min(minNb, heights[row + ix + 1]);
      if (iz > 0) minNb = Math.min(minNb, heights[row - nx + ix]);
      if (iz + 1 < nz) minNb = Math.min(minNb, heights[row + nx + ix]);

      const drop = Math.min(maxCliffDrop, Math.max(baseCrust, gyTop - minNb + 1));
      const slope = (gyTop - minNb) * s;
      const surf = surfaceFn(wx, gyTop * s, wz, slope);
      const flags = surf.matFlags ?? CHUNK_MAT_OPAQUE;
      const vary = surf.vary ?? 14;
      const warm = surf.warm ?? 5;
      const subHex = surf.subHex ?? surf.hex;

      for (let d = 0; d < drop; d++) {
        const gy = gyTop - d;
        const hex = d === 0 ? surf.hex : subHex;
        vol.setCellHex(gx, gy, gz, hex, d === 0 ? flags : CHUNK_MAT_OPAQUE, vary, warm);
      }
    }
  }
}

function addDetailedTeeMat(b: VoxelBuilder, groundMat: VoxelMatId, trimMat: VoxelMatId): void {
  b.add(0, -0.18, 0, 7.6, 0.36, 5.4, groundMat, VOXEL_FLAG_STATIC_PROP);
  b.add(0, -0.02, 0, 6.2, 0.08, 4.2, VoxelMat.GRASS_SUNLIT, VOXEL_FLAG_STATIC_PROP);
  // Natural flush stone border corners (no isolated yellow blocks in foreground)
  for (const sx of [-3.2, 3.2]) {
    b.add(sx, 0.04, -1.8, 0.44, 0.14, 0.44, trimMat, VOXEL_FLAG_STATIC_PROP);
  }
}

// ----------------------------------------------------------------------------
// Fine-Voxel Trees, Shrubs, Flowers, Boulders, Animals, Boats, Villagers, Birds
// ----------------------------------------------------------------------------

function stampSpruce(vol: VoxelVolume, wx: number, baseY: number, wz: number, height: number, seed: number): void {
  const s = vol.step;
  const inv = 1 / s;
  const cx = Math.round(wx * inv);
  const cy0 = Math.round(baseY * inv);
  const cz = Math.round(wz * inv);
  const hCells = Math.max(8, Math.round(height * inv));
  const trunkH = Math.max(3, Math.round(hCells * 0.32));

  for (let dx = -2; dx <= 2; dx++) {
    for (let dz = -2; dz <= 2; dz++) {
      if (dx * dx + dz * dz <= 4) {
        vol.setCellHex(cx + dx, cy0 - 1, cz + dz, 0x5c4228, CHUNK_MAT_OPAQUE, 12, 5);
      }
    }
  }
  for (let dy = 0; dy < trunkH + 2; dy++) {
    vol.setCellHex(cx, cy0 + dy, cz, 0x4c321e, CHUNK_MAT_OPAQUE, 10, 4);
  }
  const palette = [0x2c681c, 0x367a22, 0x428c26, 0x4e9a2a];
  const baseCol = palette[Math.abs(seed) % palette.length];
  for (let dy = trunkH; dy < hCells; dy++) {
    const t = (dy - trunkH) / Math.max(1, hCells - trunkH);
    const tierWave = ((dy - trunkH) % 3 === 0) ? 1.12 : ((dy - trunkH) % 3 === 1) ? 0.90 : 0.70;
    const rad = Math.max(0.6, (1 - t * 0.88) * (height * 0.31) * inv * tierWave);
    const rInt = Math.ceil(rad);
    const col = t > 0.48 ? lerpHex(baseCol, 0x82cc36, Math.min(0.62, (t - 0.48) * 1.15)) : baseCol;
    for (let dx = -rInt; dx <= rInt; dx++) {
      for (let dz = -rInt; dz <= rInt; dz++) {
        const d2 = dx * dx + dz * dz;
        const jit = (hash3i(cx + dx, cy0 + dy, cz + dz, seed) - 0.5) * 1.2;
        if (d2 <= (rad + jit * 0.32) * (rad + jit * 0.32)) {
          vol.setCellHex(cx + dx, cy0 + dy, cz + dz, col, CHUNK_MAT_FOLIAGE, 14, 5);
        }
      }
    }
  }
  vol.setCellHex(cx, cy0 + hCells, cz, 0x34884c, CHUNK_MAT_FOLIAGE, 10, 4);
}

function stampBirch(vol: VoxelVolume, wx: number, baseY: number, wz: number, height: number, seed: number): void {
  const s = vol.step;
  const inv = 1 / s;
  const cx = Math.round(wx * inv);
  const cy0 = Math.round(baseY * inv);
  const cz = Math.round(wz * inv);
  const hCells = Math.max(8, Math.round(height * inv));
  const trunkH = Math.round(hCells * 0.62);

  for (let dy = 0; dy < trunkH; dy++) {
    const isSpot = hash3i(cx, cy0 + dy, cz, seed + 17) > 0.72;
    vol.setCellHex(cx, cy0 + dy, cz, isSpot ? 0x3c3a36 : 0xebe6d8, CHUNK_MAT_OPAQUE, 8, 2);
  }
  const crownY = cy0 + Math.round(hCells * 0.68);
  const rx = Math.max(2, Math.round(height * 0.27 * inv));
  const ry = Math.max(2, Math.round(height * 0.30 * inv));
  for (let dy = -ry; dy <= ry; dy++) {
    for (let dx = -rx; dx <= rx; dx++) {
      for (let dz = -rx; dz <= rx; dz++) {
        const nd = (dx * dx + dz * dz) / (rx * rx) + (dy * dy) / (ry * ry);
        const n = hash3i(cx + dx, crownY + dy, cz + dz, seed + 41);
        if (nd < 0.90 + (n - 0.5) * 0.32 && n > 0.16) {
          const col = dy > 0 ? 0x90dc46 : n > 0.55 ? 0x70c63a : 0x56aa32;
          vol.setCellHex(cx + dx, crownY + dy, cz + dz, col, CHUNK_MAT_FOLIAGE, 15, 6);
        }
      }
    }
  }
}

function stampBoulder(vol: VoxelVolume, wx: number, baseY: number, wz: number, radius: number, hex: number, mossHex?: number): void {
  const s = vol.step;
  const inv = 1 / s;
  const cx = Math.round(wx * inv);
  const cy0 = Math.round(baseY * inv);
  const cz = Math.round(wz * inv);
  const r = Math.max(1, Math.round(radius * inv));
  const ry = Math.max(1, Math.round(r * 0.68));
  for (let dy = -1; dy <= ry; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        const nd = (dx * dx + dz * dz) / (r * r) + (dy * dy) / (ry * ry + 0.5);
        const n = hash3i(cx + dx, cy0 + dy, cz + dz, 409);
        if (nd <= 0.86 + (n - 0.5) * 0.34) {
          const isTop = mossHex && dy >= ry - 1 && n > 0.42;
          vol.setCellHex(cx + dx, cy0 + dy, cz + dz, isTop ? mossHex : hex, CHUNK_MAT_OPAQUE, 14, 4);
        }
      }
    }
  }
}

export function stampFlowerCluster(vol: VoxelVolume, wx: number, baseY: number, wz: number, hex: number, count: number, seed: number): void {
  const inv = 1 / vol.step;
  for (let i = 0; i < count; i++) {
    const a = hash2(i, seed, 17) * Math.PI * 2;
    const r = 0.4 + hash2(i, seed, 31) * 1.3;
    const gx = Math.round((wx + Math.cos(a) * r) * inv);
    const gz = Math.round((wz + Math.sin(a) * r) * inv);
    const gy = Math.round(baseY * inv);
    vol.setCellHex(gx, gy, gz, hex, CHUNK_MAT_FOLIAGE, 10, 4);
  }
}

export function stampSheep(vol: VoxelVolume, wx: number, baseY: number, wz: number, yawSign: 1 | -1): void {
  const inv = 1 / vol.step;
  const cx = Math.round(wx * inv);
  const cy = Math.round(baseY * inv);
  const cz = Math.round(wz * inv);
  vol.setCellHex(cx - 1, cy, cz, 0x3b332d, CHUNK_MAT_OPAQUE, 6, 2);
  vol.setCellHex(cx + 1, cy, cz, 0x3b332d, CHUNK_MAT_OPAQUE, 6, 2);
  vol.setCellHex(cx - 1, cy, cz + 1, 0x3b332d, CHUNK_MAT_OPAQUE, 6, 2);
  vol.setCellHex(cx + 1, cy, cz + 1, 0x3b332d, CHUNK_MAT_OPAQUE, 6, 2);
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = 0; dz <= 1; dz++) {
      vol.setCellHex(cx + dx, cy + 1, cz + dz, 0xf7f2e6, CHUNK_MAT_OPAQUE, 8, 3);
      vol.setCellHex(cx + dx, cy + 2, cz + dz, 0xfefbf4, CHUNK_MAT_OPAQUE, 6, 2);
    }
  }
  vol.setCellHex(cx + yawSign * 2, cy + 2, cz, 0x423832, CHUNK_MAT_OPAQUE, 6, 2);
  vol.setCellHex(cx + yawSign * 2, cy + 2, cz + 1, 0x423832, CHUNK_MAT_OPAQUE, 6, 2);
}

function stampVillager(vol: VoxelVolume, wx: number, baseY: number, wz: number, tunicHex: number): void {
  const inv = 1 / vol.step;
  const cx = Math.round(wx * inv);
  const cy = Math.round(baseY * inv);
  const cz = Math.round(wz * inv);
  vol.setCellHex(cx, cy, cz, 0x3c4c6e, CHUNK_MAT_OPAQUE, 6, 2);
  vol.setCellHex(cx, cy + 1, cz, 0x3c4c6e, CHUNK_MAT_OPAQUE, 6, 2);
  vol.setCellHex(cx, cy + 2, cz, tunicHex, CHUNK_MAT_OPAQUE, 10, 3);
  vol.setCellHex(cx, cy + 3, cz, tunicHex, CHUNK_MAT_OPAQUE, 10, 3);
  vol.setCellHex(cx, cy + 4, cz, 0xf2c29b, CHUNK_MAT_OPAQUE, 6, 2);
  vol.setCellHex(cx, cy + 5, cz, 0x6b4426, CHUNK_MAT_OPAQUE, 6, 2);
}

function stampRowboat(vol: VoxelVolume, wx: number, waterY: number, wz: number): void {
  const inv = 1 / vol.step;
  const cx = Math.round(wx * inv);
  const cy = Math.round(waterY * inv);
  const cz = Math.round(wz * inv);
  for (let dx = -3; dx <= 3; dx++) {
    const w = Math.abs(dx) === 3 ? 0 : 1;
    for (let dz = -w; dz <= w; dz++) {
      vol.setCellHex(cx + dx, cy, cz + dz, 0x7c4b26, CHUNK_MAT_OPAQUE, 10, 4);
      if (Math.abs(dz) === w || Math.abs(dx) === 3) {
        vol.setCellHex(cx + dx, cy + 1, cz + dz, 0x9c6234, CHUNK_MAT_OPAQUE, 10, 4);
      }
    }
  }
  vol.setCellHex(cx, cy + 1, cz, 0xb87a42, CHUNK_MAT_OPAQUE, 8, 3);
}

function stampSmokePlume(vol: VoxelVolume, wx: number, baseY: number, wz: number, puffs: number, driftX: number, driftZ: number, hex = 0xf4f7fc): void {
  const inv = 1 / vol.step;
  for (let i = 0; i < puffs; i++) {
    const t = i / Math.max(1, puffs - 1);
    const px = wx + driftX * t * t;
    const py = baseY + i * (vol.step * 2.1);
    const pz = wz + driftZ * t;
    const r = Math.max(1, Math.round((0.55 + t * 1.1) * inv));
    const gx0 = Math.round(px * inv);
    const gy0 = Math.round(py * inv);
    const gz0 = Math.round(pz * inv);
    for (let dx = -r; dx <= r; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dz = -r; dz <= r; dz++) {
          if (dx * dx + dy * dy * 2 + dz * dz <= r * r + 0.5) {
            vol.setCellHex(gx0 + dx, gy0 + dy, gz0 + dz, hex, CHUNK_MAT_OPAQUE, 6, 2);
          }
        }
      }
    }
  }
}

function stampSoaringBirds(vol: VoxelVolume, birds: ReadonlyArray<readonly [number, number, number]>): void {
  const inv = 1 / vol.step;
  for (const [bx, by, bz] of birds) {
    const gx = Math.round(bx * inv);
    const gy = Math.round(by * inv);
    const gz = Math.round(bz * inv);
    vol.setCellHex(gx, gy, gz, 0x2a3240, CHUNK_MAT_OPAQUE, 4, 1);
    vol.setCellHex(gx - 1, gy + 1, gz, 0x3b4454, CHUNK_MAT_OPAQUE, 4, 1);
    vol.setCellHex(gx + 1, gy + 1, gz, 0x3b4454, CHUNK_MAT_OPAQUE, 4, 1);
    vol.setCellHex(gx - 2, gy + 1, gz, 0xf2f6ff, CHUNK_MAT_OPAQUE, 4, 1);
    vol.setCellHex(gx + 2, gy + 1, gz, 0xf2f6ff, CHUNK_MAT_OPAQUE, 4, 1);
  }
}

// ----------------------------------------------------------------------------
// Shared Open Vista: Receding Ridges, Asymmetric Snow Hero Peak, Distant Castle, Clouds
// ----------------------------------------------------------------------------

function stampDistantCastle(vol: VoxelVolume, wx: number, baseY: number, wz: number): void {
  // Appropriately scaled distant hilltop castle (looks genuinely far away on a blue-hazed ridge!)
  const stone = 0xbec8d6;
  const keepStone = 0xd2dce8;
  const roof = 0xb8524c;
  vol.fillWorldBox(wx - 11, baseY, wz - 4, wx + 11, baseY + 8, wz + 4, stone, CHUNK_MAT_OPAQUE, 8, 2);
  vol.fillWorldBox(wx - 4.5, baseY + 6, wz - 4, wx + 4.5, baseY + 17, wz + 4, keepStone, CHUNK_MAT_OPAQUE, 8, 2);
  vol.fillWorldBox(wx - 5.2, baseY + 17, wz - 4.5, wx + 5.2, baseY + 21, wz + 4.5, roof, CHUNK_MAT_OPAQUE, 8, 2);
  for (const sx of [-10, 10]) {
    vol.fillWorldBox(wx + sx - 3, baseY, wz - 3.5, wx + sx + 3, baseY + 13, wz + 3.5, stone, CHUNK_MAT_OPAQUE, 8, 2);
    vol.fillWorldBox(wx + sx - 3.5, baseY + 13, wz - 4, wx + sx + 3.5, baseY + 16, wz + 4, roof, CHUNK_MAT_OPAQUE, 8, 2);
  }
}

function stampVoxelClouds(
  vol: VoxelVolume,
  specs: ReadonlyArray<readonly [number, number, number, number, number]>,
  warm = false,
): void {
  const s = vol.step;
  const topHex = warm ? 0xfffaf2 : 0xffffff;
  const midHex = warm ? 0xf6ecdc : 0xf2f8ff;
  const botHex = warm ? 0xdcc8b2 : 0xc6e2fc;
  for (const [cx, cy, cz, rx, _rz] of specs) {
    // 7 tall, puffy, nearly spherical overlapping cumulus lobes (pry ~ 0.78*prx -> genuinely rounded clusters, ZERO flat slabs!)
    const r = rx * 0.36;
    const lobes: ReadonlyArray<readonly [number, number, number, number, number, number]> = [
      [cx,              cy + r * 0.72, cz,              r * 1.15, r * 0.96, r * 0.95],
      [cx - r * 0.82,   cy + r * 0.32, cz + r * 0.18,   r * 0.92, r * 0.78, r * 0.82],
      [cx + r * 0.86,   cy + r * 0.28, cz - r * 0.15,   r * 0.90, r * 0.76, r * 0.82],
      [cx - r * 1.50,   cy - r * 0.08, cz + r * 0.08,   r * 0.68, r * 0.56, r * 0.64],
      [cx + r * 1.52,   cy - r * 0.10, cz - r * 0.08,   r * 0.66, r * 0.54, r * 0.62],
      [cx - r * 0.32,   cy + r * 1.12, cz + r * 0.12,   r * 0.76, r * 0.72, r * 0.70],
      [cx + r * 0.42,   cy + r * 1.04, cz - r * 0.10,   r * 0.70, r * 0.66, r * 0.66],
    ];
    for (const [px, py, pz, prx, pry, prz] of lobes) {
      for (let x = px - prx; x <= px + prx; x += s) {
        for (let z = pz - prz; z <= pz + prz; z += s) {
          for (let y = py - pry * 0.65; y <= py + pry; y += s) {
            const dx = (x - px) / prx;
            const dy = (y - py) / (y >= py ? pry : pry * 0.65);
            const dz = (z - pz) / prz;
            if (dx * dx + dy * dy + dz * dz <= 1.0) {
              const hex = dy > 0.18 ? topHex : dy > -0.22 ? midHex : botHex;
              vol.setCellHex(Math.round(x / s), Math.round(y / s), Math.round(z / s), hex, CHUNK_MAT_OPAQUE, 2, 1);
            }
          }
        }
      }
    }
  }
}
function addOpenAlpineFarVista(
  farVol: VoxelVolume,
  heroPeakX: number,
  heroPeakZ: number,
  heroPeakH: number,
  castleX: number,
  castleZ: number,
  seed: number,
): void {
  fillHeightfieldCrust(
    farVol,
    -350,
    350,
    -440,
    -160,
    (x, z) => {
      const distT = clamp((-z - 160) / 270, 0, 1);
      const r1 = Math.exp(-Math.pow((z + 195) / 40, 2)) * (26 + fbm2D(x * 0.011, z * 0.011, seed + 11, 3) * 34);
      const r2 = Math.exp(-Math.pow((z + 290) / 52, 2)) * (42 + fbm2D(x * 0.0085, z * 0.0085, seed + 37, 3) * 52);
      const r3 = Math.exp(-Math.pow((z + 390) / 56, 2)) * (56 + fbm2D(x * 0.007, z * 0.007, seed + 71, 3) * 52);
      // Asymmetric Matterhorn snow-covered hero peak (framed cleanly inside the upper sky!)
      const hx = (x - heroPeakX) / 72;
      const hz = (z - heroPeakZ) / 64;
      const asymX = hx > 0 ? hx * 1.24 : hx * 0.86;
      const hd = Math.sqrt(asymX * asymX + hz * hz);
      const hero = hd < 1.25
        ? heroPeakH * Math.pow(Math.max(0, 1 - hd / 1.25), 1.42) * (0.92 + 0.18 * fbm2D(x * 0.024, z * 0.024, seed + 109, 2))
        : 0;
      return Math.max(r1, r2, r3, hero) - 6 + distT * 4;
    },
    (x, y, z) => {
      const haze = clamp((-z - 170) / 260, 0, 0.58);
      const snowLine = 54 + (noise2D(x * 0.03, z * 0.03, seed + 19) - 0.5) * 14;
      let base: number;
      if (y > snowLine) {
        const sunFace = noise2D(x * 0.04, z * 0.04, seed + 5) > 0.30;
        base = sunFace ? 0xf8fbff : 0xdce8fa;
      } else if (y > 36) {
        base = lerpHex(0x6d7f96, 0x8ea4be, haze);
      } else if (y > 18) {
        base = lerpHex(0x327446, 0x608eac, haze * 0.9);
      } else {
        base = lerpHex(0x428c40, 0x669ab8, haze);
      }
      return { hex: lerpHex(base, 0xa2ccf0, haze * 0.45), vary: 10, warm: 3 };
    },
    1,
    9,
  );

  // Distant hilltop castle perched on a far blue-hazed ridge (properly scaled for distance!)
  const cY = 30 + fbm2D(castleX * 0.011, castleZ * 0.011, seed + 11, 3) * 28;
  stampDistantCastle(farVol, castleX, cY, castleZ);

  // 4.5m slab clouds removed — replaced by 1.0m rounded 6-lobe cloudVol!
}

// ============================================================================
// LEVEL 1: TRÄSTUGAN — Sunlit Alpine Clearing (0.5m/2.0m/4.5m Chunked World)
// ============================================================================

const L1_PATH: ReadonlyArray<readonly [number, number]> = [
  [0, 2], [-1.2, -10], [-2.5, -22], [-0.8, -35], [0.4, -46], [0, -55],
];

const L1_CREEK: ReadonlyArray<readonly [number, number]> = [
  [33, -84], [28, -74], [23, -64], [24, -52], [20, -40], [24, -26], [30, -14], [37, -2], [42, 8],
];

function l1TerrainHeight(x: number, z: number): number {
  const distPath = distToPolylineXZ(x, z, L1_PATH).dist;
  const creek = distToPolylineXZ(x, z, L1_CREEK);
  const cabinD = Math.hypot((x - 0) / 17.5, (z + 60) / 11.0);
  const cabinFlat = 1 - smoothstep((cabinD - 0.75) / 0.55);
  const teeD = Math.hypot(x / 7, z / 6);
  const teeFlat = 1 - smoothstep((teeD - 0.65) / 0.5);

  const leftRise = x < -16 ? Math.pow((-x - 16) / 38, 1.75) * 11.5 : 0;
  const rightRise = x > 24 ? Math.pow((x - 24) / 34, 1.75) * 10.5 : 0;

  const wfBluff = 0; // grey arch mound removed; stepped cliff built explicitly
  const backSlope = z < -76 ? Math.pow((-z - 76) / 28, 1.35) * 4.5 * (0.4 + 0.6 * clamp(Math.abs(x) / 38, 0, 1)) : 0;

  const roll =
    (fbm2D(x * 0.030, z * 0.030, 101, 3) - 0.48) * 1.6 +
    (noise2D(x * 0.09, z * 0.09, 207) - 0.5) * 0.35;
  const creekCut = creek.dist < 5.0 ? (1 - smoothstep((creek.dist - 2.2) / 2.8)) * 2.1 : 0;

  const raw = leftRise + rightRise + wfBluff + backSlope + roll;
  const pathFlatten = distPath < 3.6 ? (1 - smoothstep((distPath - 1.6) / 2.0)) * 0.8 : 0;
  const flatMask = Math.max(cabinFlat, teeFlat, pathFlatten);
  return raw * (1 - flatMask) - creekCut * (1 - cabinFlat);
}

export function buildLevel01AlpineClearing(b: VoxelBuilder): VoxelChunkData[] {
  addDetailedTeeMat(b, VoxelMat.GRANITE_LIGHT, VoxelMat.TIMBER_WARM);

  const nearVol = new VoxelVolume(0.5);
  const midVol = new VoxelVolume(2.0);
  const farVol = new VoxelVolume(4.5);

  fillHeightfieldCrust(
    nearVol,
    -44,
    43.5,
    -94,
    10,
    l1TerrainHeight,
    (x, y, z, slope) => {
      const pathD = distToPolylineXZ(x, z, L1_PATH).dist;
      const creek = distToPolylineXZ(x, z, L1_CREEK);
      const n1 = fbm2D(x * 0.08, z * 0.08, 313, 2);
      const n2 = noise2D(x * 0.22, z * 0.22, 509);

      if (pathD < 2.15 + (n2 - 0.5) * 0.65 && z <= 1 && z >= -54) {
        const isEdge = pathD > 1.55;
        return {
          hex: isEdge ? 0x9c8b68 : (n2 > 0.62 ? 0xc2b69c : 0xd6c49a),
          subHex: 0x735638,
          vary: 12,
          warm: 5,
        };
      }
      if (creek.dist < 3.1) {
        return { hex: 0x5c646a, subHex: 0x4b5056, vary: 12, warm: 2 };
      }
      if (slope > 1.35 || (y > 8.5 && n1 > 0.54)) {
        return { hex: n2 > 0.5 ? 0x868e96 : 0x737b84, subHex: 0x626a73, vary: 14, warm: 3 };
      }
      if (creek.dist < 4.3 && n2 > 0.45) {
        return { hex: 0x6e5a3e, subHex: 0x59442c, vary: 12, warm: 4 };
      }
      let grassHex = 0x68be38;
      if (n1 > 0.62) grassHex = 0x8cd642;       // warm sunlit yellow-green
      else if (n1 > 0.52 && n2 > 0.55) grassHex = 0xb4c648; // golden sunlit meadow patch
      else if (n1 < 0.32) grassHex = 0x4e8636;  // muted olive undergrowth
      else if (pathD < 3.5 && n2 > 0.45) grassHex = 0x8c7852; // worn earth path verge
      else if (n2 < 0.16 && Math.abs(x) > 13) grassHex = 0x705436; // exposed soil
      return { hex: grassHex, subHex: 0x6e4f32, vary: 16, warm: 6 };
    },
    1,
    10,
  );

  // Meandering creek + sparkling waterfall (unobstructed view!)
  for (let z = -82; z <= 8; z += 0.5) {
    for (let x = 14; x <= 43; x += 0.5) {
      const c = distToPolylineXZ(x, z, L1_CREEK);
      if (c.dist < 2.8) {
        const bedY = l1TerrainHeight(x, z);
        const waterY = Math.max(-0.55, bedY + 0.55);
        if (waterY <= 1.2) {
          const isFoam = c.dist > 2.2 || noise2D(x * 0.5, z * 0.5, 701) > 0.78;
          nearVol.setCellHex(Math.round(x * 2), Math.round(waterY * 2), Math.round(z * 2), isFoam ? 0xe4f7ff : 0x26a6dc, CHUNK_MAT_WATER, 10, 2);
        }
      }
    }
  }
  // Stepped brown-grey rock cliff with grass on top; waterfall runs down its FACE
  for (let x = 19; x <= 43; x += 0.5) {
    for (let z = -92; z <= -79; z += 0.5) {
      const side = Math.abs(x - 30.5);
      const terrace = Math.floor((z + 92) / 3.0); // steps back as it rises
      let top = 4.0 + terrace * 3.2 - Math.max(0, side - 7) * 0.7;
      top += (noise2D(x * 0.25, z * 0.25, 88) - 0.5) * 1.2;
      if (side < 4.2 && z > -84) top = Math.min(top, 3.0 + (z + 92) * 0.2); // notch where water leaves the top
      const base = Math.min(l1TerrainHeight(x, z), 0.5);
      for (let y = base; y <= top; y += 0.5) {
        const n = hash3i(Math.round(x * 2), Math.round(y * 2), Math.round(z * 2), 41);
        const isTop = y + 0.5 > top;
        const hex = isTop && !(side < 4.2 && z > -84) ? (n > 0.5 ? 0x5fae36 : 0x4f9a2e) : n > 0.66 ? 0x8a7d6c : n > 0.33 ? 0x776b5c : 0x655a4e;
        nearVol.setCellHex(Math.round(x * 2), Math.round(y * 2), Math.round(z * 2), hex, CHUNK_MAT_OPAQUE, 10, 3);
      }
    }
  }
  // water sheet on the front face, from the notch down to the pool
  for (let y = 0; y <= 12.5; y += 0.5) {
    const zFace = -78.6;
    const width = 3.2 + (12.5 - y) * 0.12;
    for (let dx = -width; dx <= width; dx += 0.5) {
      const foam = y < 1.5 || Math.abs(dx) > width - 0.6 || hash3i(Math.round(dx * 2), Math.round(y * 2), 9, 77) > 0.62;
      nearVol.setCellHex(Math.round((30.5 + dx) * 2), Math.round(y * 2), Math.round(zFace * 2), foam ? 0xf4fcff : 0x4cc8f6, CHUNK_MAT_WATER, 8, 2);
    }
  }

  // Foam pool at the foot of the waterfall
  for (let dx = -4.5; dx <= 4.5; dx += 0.5) {
    for (let dz = -3.0; dz <= 3.0; dz += 0.5) {
      const d = Math.hypot(dx / 4.5, dz / 3.0);
      if (d > 1) continue;
      const fy = Math.max(-0.5, l1TerrainHeight(30.5 + dx, -74.5 + dz) + 0.6);
      nearVol.setCellHex(Math.round((30.5 + dx) * 2), Math.round(fy * 2), Math.round((-74.5 + dz) * 2), d > 0.45 || hash2(Math.round(dx * 2), Math.round(dz * 2), 5) > 0.55 ? 0xf2fbff : 0x7fd8f8, CHUNK_MAT_WATER, 6, 1);
    }
  }

  // Arched timber footbridge
  for (let dx = -5.5; dx <= 5.5; dx += 0.5) {
    const archY = 1.6 + Math.cos((dx / 5.5) * Math.PI * 0.5) * 1.2;
    for (let dz = -2.0; dz <= 2.0; dz += 0.5) {
      nearVol.setCellHex(Math.round((24.0 + dx) * 2), Math.round(archY * 2), Math.round((-30 + dz) * 2), Math.abs(dz) < 1.6 ? 0xa8703a : 0x8f5b2e, CHUNK_MAT_OPAQUE, 10, 4);
      nearVol.setCellHex(Math.round((24.0 + dx) * 2), Math.round((archY - 0.5) * 2), Math.round((-30 + dz) * 2), 0x7a4a26, CHUNK_MAT_OPAQUE, 10, 4);
    }
    if (Math.abs(dx) % 2 < 0.6) {
      for (const dz of [-2.0, 2.0]) {
        for (const hy of [0.5, 1.0, 1.5]) nearVol.setCellHex(Math.round((24.0 + dx) * 2), Math.round((archY + hy) * 2), Math.round((-30 + dz) * 2), 0x6e4320, CHUNK_MAT_OPAQUE, 8, 3);
      }
    }
    for (const dz of [-2.0, 2.0]) nearVol.setCellHex(Math.round((24.0 + dx) * 2), Math.round((archY + 1.8) * 2), Math.round((-30 + dz) * 2), 0x8a5528, CHUNK_MAT_OPAQUE, 8, 3);
  }

  // Varied alpine forest (keeping the waterfall at x=30 and upper mountain skyline open!)
  const spruces: ReadonlyArray<readonly [number, number, number]> = [
    [-33, -27, 10.5], [-29, -18, 13.0], [-36, -10, 12.0], [-31, -41, 11.0],
    [-28, -36, 14.0], [-37, -30, 14.5], [-24, -48, 12.0], [-34, -54, 15.0],
    [-40, -46, 13.5], [-28, -66, 11.0], [-38, -72, 12.5],
    [22, -14, 10.0], [32, -22, 12.0], [38, -34, 14.0], [38, -54, 13.5],
    [40, -68, 14.5], 
  ];
  for (let i = 0; i < spruces.length; i++) {
    const [tx, tz, th] = spruces[i];
    b.addTree(tx, l1TerrainHeight(tx, tz), tz, th, VoxelMat.PINE_MID, "pine");
  }
  const birches: ReadonlyArray<readonly [number, number, number]> = [
    [-29.5, -31, 8.2], [-23, -38, 9.0], [-27, -58, 8.5],
    [16.0, -24, 8.2], [17.0, -48, 8.4],
  ];
  for (let i = 0; i < birches.length; i++) {
    const [tx, tz, th] = birches[i];
    b.addTree(tx, l1TerrainHeight(tx, tz), tz, th, VoxelMat.BIRCH_LEAF);
  }

  for (const [bx, bz, br] of [[-27, -12, 1.4], [-30, -26, 1.8], [15, -12, 1.4], [25, -68, 2.2], [35, -70, 2.0]] as const) {
    stampBoulder(nearVol, bx, l1TerrainHeight(bx, bz), bz, br, 0x7e858c, 0x5c8444);
  }

  // Life: villager by creek, rowboat, chimney smoke
  stampVillager(nearVol, 16.5, l1TerrainHeight(16.5, -38), -38, 0xd84638);
  stampRowboat(nearVol, 22.0, -0.3, -27);

  // Two tall left-edge spruces positioned so warm upper-left sunlight casts crisp diagonal tree shadows across the meadow!
  b.addTree(-31.0, l1TerrainHeight(-31.0, -35), -35, 14.0, VoxelMat.PINE_MID, "pine");
  b.addTree(-33.0, l1TerrainHeight(-33.0, -50), -50, 15.5, VoxelMat.PINE_MID, "pine");

  // Exact unquantized 0.10-0.22m foreground props (airy fence, 2 sheep, flower clumps) built in VoxelBuilder below!
  // Old boxy slab clouds removed — sculpted cumulus puffs built in cloudVol below.
  stampSoaringBirds(nearVol, [[-18, 28, -72], [-12, 31, -78], [16, 29, -68], [24, 33, -82]]);

  // The aerial view sees beyond both sides of the fine clearing. Continue
  // the slopes into the forest up to the rear ridge.
  for (const side of [-1,1]) {
    fillHeightfieldCrust(midVol, side<0 ? -136 : 44, side<0 ? -46 : 134, -82, 12,
      (x,z) => l1TerrainHeight(side*44,z) + Math.min(20,(Math.abs(x)-44)*.37)
        + 4*Math.sin(z*.12)*Math.min(1,(Math.abs(x)-44)/20),
      (x,_y,z) => ({hex: noise2D(x*.06,z*.06,613)>.5 ? 0x3f8a34 : 0x357a2e,vary:10,warm:4}), 3, 10);
  }
  // Close the exposed front of the two-metre ridge down to the valley floor.
  // Its normal one-cell surface is visible from below on the return to tee.
  const ridgeHeight = (x:number,z:number) => {
    const dist = clamp((-z - 84) / 92, 0, 1);
    const ridge = 1 - 0.18 * Math.exp(-(x * x) / (70 * 70));
    const roll = fbm2D(x * 0.016, z * 0.016, 419, 3);
    return (7 + dist * 20) * ridge + roll * 16 + Math.sin(x * 0.045 + 1.2) * 3.5 - 3;
  };
  for (let gx=-68; gx<68; gx++) {
    const top = Math.round(ridgeHeight(gx*2+1,-83)/2);
    for (let gy=-2; gy<top; gy++) midVol.setCellHex(gx,gy,-42,0x357a2e,CHUNK_MAT_OPAQUE,12,4);
  }
  // Layer 1: rounded wooded hills in warm green directly behind the lodge (opaque, varied heights)
  fillHeightfieldCrust(
    midVol,
    -135,
    135,
    -180,
    -84,
    ridgeHeight,
    (x, y, z) => {
      const n = noise2D(x * 0.07, z * 0.07, 613);
      if (y > 30) return { hex: n > 0.5 ? 0x6f7a70 : 0x626d64, vary: 10, warm: 3 };
      return { hex: n > 0.55 ? 0x3f8a34 : n > 0.3 ? 0x357a2e : 0x2d6a2a, vary: 10, warm: 4 };
    },
    1,
    6,
  );
  for (let i = 0; i < 150; i++) {
    const mx = (hash2(i, 3, 99) - 0.5) * 230;
    const mz = -88 - hash2(i, 7, 99) * 70;
    const dist = clamp((-mz - 84) / 92, 0, 1);
    const ridge = 1 - 0.18 * Math.exp(-(mx * mx) / (70 * 70));
    const my = (7 + dist * 20) * ridge + fbm2D(mx * 0.016, mz * 0.016, 419, 3) * 16 + Math.sin(mx * 0.045 + 1.2) * 3.5 - 3;
    if (my > 28) continue;
    const size = hash2(i, 11, 99);
    const th = size < 0.34 ? 9 : size < 0.72 ? 13 : 18;
    if (size > 0.82) stampBirch(midVol, mx, my - 0.5, mz, th * 0.7, 700 + i);
    else stampSpruce(midVol, mx, my - 0.5, mz, th, 700 + i);
  }
  // Layer 2: blue-green ridges behind the wooded hills
  const ridgeVol = new VoxelVolume(2.0);
  fillHeightfieldCrust(
    ridgeVol,
    -260,
    260,
    -250,
    -170,
    (x, z) => {
      const band = Math.exp(-Math.pow((z + 208) / 34, 2));
      return band * (40 + fbm2D(x * 0.012, z * 0.012, 733, 3) * 34 + Math.sin(x * 0.03) * 6) - 4;
    },
    (x, y) => {
      const n = noise2D(x * 0.05, y * 0.05, 741);
      if (y > 40) return { hex: 0x8fa6b4, vary: 8, warm: 2 };
      return { hex: n > 0.5 ? 0x4f8a86 : 0x447c7c, vary: 8, warm: 2 };
    },
    1,
    6,
  );
  // Layer 3: snow-capped voxel mountains, 1 m blocks, varied heights (no pale haze wash)
  const peakVol = new VoxelVolume(1.0);
  fillHeightfieldCrust(
    peakVol,
    -380,
    380,
    -460,
    -240,
    (x, z) => {
      const back = Math.exp(-Math.pow((z + 350) / 70, 2));
      const peaks = fbm2D(x * 0.0065, z * 0.0065, 517, 4);
      const jag = Math.abs(fbm2D(x * 0.02, z * 0.02, 523, 3) - 0.5);
      return back * (70 + peaks * 110 - jag * 16) - 8;
    },
    (x, y, z) => {
      const n = noise2D(x * 0.03, z * 0.03, 531);
      const snowLine = 58 + (n - 0.5) * 16;
      if (y > snowLine) return { hex: n > 0.35 ? 0xf6f9ff : 0xdde7f6, vary: 6, warm: 1 };
      if (y > 40) return { hex: n > 0.5 ? 0x7d8a9c : 0x6d7a8c, vary: 8, warm: 2 };
      return { hex: n > 0.5 ? 0x5a86a0 : 0x4f7a94, vary: 8, warm: 2 };
    },
    1,
    8,
  );
  stampDistantCastle(peakVol, 96, 34 + fbm2D(96 * 0.0065, -248 * 0.0065, 517, 4) * 20, -300);

  const cloudVol = new VoxelVolume(1.0);
  const stampFluffy = (cx: number, cy: number, cz: number, rx: number, ry: number) => {
    const lobes: [number, number, number, number, number][] = [
      [0, 0.15, 0, rx * 0.62, ry],
      [-rx * 0.62, -0.05, rx * 0.15, rx * 0.46, ry * 0.72],
      [rx * 0.58, 0.0, -rx * 0.12, rx * 0.42, ry * 0.66],
      [-rx * 0.22, 0.62, rx * 0.05, rx * 0.36, ry * 0.7],
      [rx * 0.24, 0.5, -rx * 0.08, rx * 0.3, ry * 0.6],
    ];
    const base = cy - ry * 0.45;
    for (const [lx, ly, lz, lrx, lry] of lobes) {
      for (let x = Math.floor(cx + lx - lrx); x <= Math.ceil(cx + lx + lrx); x++) {
        for (let y = Math.floor(cy + ly - lry); y <= Math.ceil(cy + ly + lry); y++) {
          for (let z = Math.floor(cz + lz - lrx * 0.7); z <= Math.ceil(cz + lz + lrx * 0.7); z++) {
            if (y < base) continue;
            const dx = (x - (cx + lx)) / lrx, dy = (y - (cy + ly)) / lry, dz = (z - (cz + lz)) / (lrx * 0.7);
            const n = hash3i(x, y, z, 17);
            if (dx * dx + dy * dy + dz * dz <= 1.0 + (n - 0.5) * 0.25) cloudVol.setCellHex(x, y, z, y <= base + 1 ? 0xe3ebf6 : 0xfffdf6);
          }
        }
      }
    }
  };
  stampFluffy(-118, 58, -170, 20, 11);
  stampFluffy(-58, 76, -230, 12, 8);
  stampFluffy(-8, 52, -150, 26, 13);
  stampFluffy(44, 84, -260, 9, 6);
  stampFluffy(92, 64, -190, 17, 10);
  stampFluffy(146, 90, -280, 11, 7);
  stampFluffy(-170, 70, -210, 8, 5);
  stampFluffy(20, 100, -300, 7, 4);

  return [
    ...nearVol.extractChunks("l1_near", 96),
    ...midVol.extractChunks("l1_mid", 180),
    ...farVol.extractChunks("l1_far", 280),
    ...ridgeVol.extractChunks("l1_ridge", 220),
    ...peakVol.extractChunks("l1_peak", 280),
    ...cloudVol.extractChunks("l1_cloud", 120),
  ];
}

export function buildLevel01TimberCabinTarget(b: VoxelBuilder): [number, number, number] {
  // HERO STORYBOOK ALPINE LODGE (0.25-0.50m architectural detail): dressed stone plinth, half-timbered cream walls with diagonal braces,
  // carved wooden balcony with balusters, multi-course crimson shingle roof, left turret, tall stone chimney, flower boxes & BIG RED TNT BARREL!
  const cz = -60;
  const W = 10.5; // half-width -> 21m wide hero lodge

  // 1. Dressed stone ashlar foundation plinth (staggered 1.5m x 0.65m granite & cobble courses + moss accents)
  for (let row = 0; row < 3; row++) {
    const wy = 0.35 + row * 0.65;
    for (let ix = -7; ix <= 7; ix++) {
      const mat = ((ix * 7 + row * 11) & 7) === 0 ? VoxelMat.GRASS_MOSS : (Math.abs(ix) + row) % 2 === 0 ? VoxelMat.GRANITE_LIGHT : VoxelMat.COBBLE;
      b.add(ix * 1.55, wy, cz + 3.8, 1.58, 0.66, 1.4, mat, VOXEL_FLAG_DESTRUCTIBLE, "lodge-base");
      b.add(ix * 1.55, wy, cz - 4.2, 1.58, 0.66, 1.4, mat, VOXEL_FLAG_DESTRUCTIBLE, "lodge-base");
    }
    for (let iz = -3; iz <= 3; iz++) {
      const mat = (Math.abs(iz) + row) % 2 === 0 ? VoxelMat.GRANITE_LIGHT : VoxelMat.COBBLE;
      b.add(-W - 0.6, wy, cz + iz * 1.35, 1.4, 0.66, 1.38, mat, VOXEL_FLAG_DESTRUCTIBLE, "lodge-base");
      b.add(W + 0.6, wy, cz + iz * 1.35, 1.4, 0.66, 1.38, mat, VOXEL_FLAG_DESTRUCTIBLE, "lodge-base");
    }
  }
  // Wide front stone porch deck & 3 stepped entrance stairs
  b.add(0, 0.95, cz + 5.8, 22.0, 1.9, 3.6, VoxelMat.GRANITE_LIGHT, VOXEL_FLAG_DESTRUCTIBLE, "lodge-base");
  b.add(0, 0.30, cz + 8.1, 7.6, 0.60, 1.2, VoxelMat.COBBLE, VOXEL_FLAG_DESTRUCTIBLE, "lodge-steps");
  b.add(0, 0.85, cz + 7.4, 6.8, 0.55, 1.0, VoxelMat.GRANITE_LIGHT, VOXEL_FLAG_DESTRUCTIBLE, "lodge-steps");

  // 2. Main walls: warm dressed stone lower story (y=2.0..5.6) + bright cream-plaster upper story (y=5.6..9.8)
  b.add(0, 3.8, cz - 0.2, W * 2 - 0.4, 3.6, 7.6, VoxelMat.STONE, VOXEL_FLAG_DESTRUCTIBLE, "lodge-wall");
  b.add(0, 7.7, cz - 0.2, W * 2 - 0.2, 4.2, 7.8, VoxelMat.SANDSTONE_WARM, VOXEL_FLAG_DESTRUCTIBLE, "lodge-wall");

  // Proud dark-oak half-timber frame: vertical posts, horizontal girts & stepped diagonal braces (0.35-0.45m crisp relief!)
  for (const px of [-W, -6.8, -3.2, 3.2, 6.8, W]) {
    b.add(px, 5.9, cz + 3.82, 0.48, 7.9, 0.46, VoxelMat.TIMBER_DARK, VOXEL_FLAG_DESTRUCTIBLE, "lodge-timber");
  }
  for (const py of [2.1, 5.7, 9.7]) {
    b.add(0, py, cz + 3.86, W * 2 + 0.6, 0.46, 0.50, VoxelMat.TIMBER_DARK, VOXEL_FLAG_DESTRUCTIBLE, "lodge-timber");
  }
  // Stepped diagonal half-timber braces on upper story bays
  for (const bx of [-8.6, 8.6]) {
    for (let k = 0; k < 5; k++) {
      const sign = bx < 0 ? 1 : -1;
      b.add(bx + sign * (k - 2) * 0.42, 6.3 + k * 0.68, cz + 3.88, 0.36, 0.52, 0.34, VoxelMat.TIMBER_WARM, VOXEL_FLAG_DESTRUCTIBLE, "lodge-timber");
    }
  }

  // Arched recessed dark-oak front doorway (center) with warm glowing transom
  b.add(0, 3.7, cz + 3.82, 3.2, 3.4, 0.35, VoxelMat.TIMBER_DARK, VOXEL_FLAG_DESTRUCTIBLE, "lodge-door");
  b.add(0, 3.6, cz + 3.96, 2.4, 3.0, 0.25, VoxelMat.TIMBER_WARM, VOXEL_FLAG_DESTRUCTIBLE, "lodge-door");
  b.add(0, 5.1, cz + 3.92, 2.4, 0.65, 0.28, VoxelMat.WINDOW_GLOW, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_GLOW, "lodge-win");

  // Crisp glowing mullioned windows (ground & upper stories) + dark shutters + 0.25m blooming flower boxes!
  for (const wx of [-5.0, 5.0]) {
    for (const wy of [3.9, 7.6]) {
      b.add(wx, wy, cz + 3.84, 2.3, 2.1, 0.32, VoxelMat.WINDOW_GLOW, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_GLOW, "lodge-win");
      // 0.22m dark-oak window cross mullions + surround
      b.add(wx, wy, cz + 3.98, 0.22, 2.1, 0.22, VoxelMat.TIMBER_DARK, VOXEL_FLAG_DESTRUCTIBLE, "lodge-win-trim");
      b.add(wx, wy, cz + 3.98, 2.3, 0.22, 0.22, VoxelMat.TIMBER_DARK, VOXEL_FLAG_DESTRUCTIBLE, "lodge-win-trim");
      b.add(wx, wy + 1.15, cz + 3.98, 2.8, 0.28, 0.42, VoxelMat.TIMBER_DARK, VOXEL_FLAG_DESTRUCTIBLE, "lodge-win-trim");
      b.add(wx, wy - 1.12, cz + 4.02, 2.7, 0.28, 0.50, VoxelMat.TIMBER_DARK, VOXEL_FLAG_DESTRUCTIBLE, "lodge-win-trim");
      // Colorful 0.25m flower box brimming with blooms!
      b.add(wx, wy - 0.88, cz + 4.28, 2.2, 0.36, 0.42, VoxelMat.TIMBER_WARM, VOXEL_FLAG_DESTRUCTIBLE, "lodge-flower");
      for (let fx = -0.85; fx <= 0.86; fx += 0.42) {
        const fMat = (Math.round(fx * 3) + (wx > 0 ? 1 : 0)) % 2 === 0 ? VoxelMat.FLOWER_PINK : VoxelMat.FLOWER_YELLOW;
        b.add(wx + fx, wy - 0.62, cz + 4.30, 0.32, 0.30, 0.32, fMat, VOXEL_FLAG_DESTRUCTIBLE, "lodge-flower");
      }
    }
  }

  // 3. Carved wooden upper balcony (y=5.65) with 0.22m vertical balusters, timber brackets & glowing porch lanterns!
  b.add(0, 5.62, cz + 5.1, 14.8, 0.38, 2.4, VoxelMat.TIMBER_DARK, VOXEL_FLAG_DESTRUCTIBLE, "lodge-balcony");
  b.add(0, 6.82, cz + 6.18, 14.8, 0.26, 0.28, VoxelMat.TIMBER_DARK, VOXEL_FLAG_DESTRUCTIBLE, "lodge-balcony");
  for (let bx = -7.2; bx <= 7.25; bx += 0.80) {
    b.add(bx, 6.24, cz + 6.18, 0.22, 0.96, 0.22, VoxelMat.TIMBER_WARM, VOXEL_FLAG_DESTRUCTIBLE, "lodge-balcony");
  }
  // Sturdy porch columns + warm glowing hanging lanterns
  for (const px of [-9.8, -4.4, 4.4, 9.8]) {
    b.add(px, 3.8, cz + 6.8, 0.56, 3.9, 0.56, VoxelMat.TIMBER_WARM, VOXEL_FLAG_DESTRUCTIBLE, "lodge-porch");
    b.add(px, 5.85, cz + 6.8, 0.82, 0.42, 0.82, VoxelMat.TIMBER_DARK, VOXEL_FLAG_DESTRUCTIBLE, "lodge-porch");
  }
  for (const lx of [-4.4, 4.4]) {
    b.add(lx, 4.85, cz + 7.25, 0.52, 0.62, 0.52, VoxelMat.WINDOW_GLOW, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_GLOW, "porch-lamp");
    b.add(lx, 5.26, cz + 7.25, 0.68, 0.20, 0.68, VoxelMat.METAL_DARK, VOXEL_FLAG_DESTRUCTIBLE, "porch-lamp");
  }

  // 4. Multi-course steep crimson shingle roof (14 crisp 0.60m courses with alternating dark/bright red shingle texture!)
  const roofBaseY = 9.8;
  for (let step = 0; step < 14; step++) {
    const wy = roofBaseY + step * 0.62;
    const zSpan = 6.2 - step * 0.44;
    const wSpan = W * 2 + 3.2;
    // Main roof volume + individual staggered front shingle course blocks
    b.add(0, wy, cz - 0.2, wSpan, 0.64, Math.max(0.8, zSpan * 2), step === 0 || step === 13 ? VoxelMat.TIMBER_DARK : VoxelMat.SHINGLE_RED, VOXEL_FLAG_DESTRUCTIBLE, "lodge-roof");
    if (step > 0 && step < 13) {
      for (let ix = -9; ix <= 9; ix++) {
        const dark = ((ix * 7 + step * 13) & 3) === 0;
        b.add(ix * 1.22, wy + 0.06, cz + zSpan - 0.1, 1.18, 0.56, 0.48, dark ? VoxelMat.SHINGLE_DARK : VoxelMat.SHINGLE_RED, VOXEL_FLAG_DESTRUCTIBLE, "lodge-roof");
      }
    }
  }
  // Exposed dark-oak eaves rafters under the front roof overhang
  for (let rx = -10.5; rx <= 10.6; rx += 1.75) {
    b.add(rx, roofBaseY - 0.28, cz + 5.7, 0.34, 0.34, 1.4, VoxelMat.TIMBER_DARK, VOXEL_FLAG_DESTRUCTIBLE, "lodge-rafter");
  }

  // 5. Soaring front A-frame dormer gable (breaks the roofline dramatically with half-timbered cream face + leaded loft window!)
  for (let step = 0; step < 13; step++) {
    const wy = roofBaseY + 0.4 + step * 0.72;
    const hw = Math.max(0.4, 5.2 - step * 0.40);
    b.add(0, wy, cz + 4.4, hw * 2, 0.74, 3.2, VoxelMat.SANDSTONE_WARM, VOXEL_FLAG_DESTRUCTIBLE, "lodge-front-gable");
    // Stepped dark-oak bargeboards + overhanging crimson roof cap
    b.add(-hw - 0.35, wy + 0.18, cz + 4.7, 0.72, 0.78, 3.6, VoxelMat.TIMBER_DARK, VOXEL_FLAG_DESTRUCTIBLE, "lodge-barge");
    b.add(hw + 0.35, wy + 0.18, cz + 4.7, 0.72, 0.78, 3.6, VoxelMat.TIMBER_DARK, VOXEL_FLAG_DESTRUCTIBLE, "lodge-barge");
    b.add(-hw - 0.42, wy + 0.55, cz + 4.75, 0.88, 0.38, 3.8, VoxelMat.SHINGLE_RED, VOXEL_FLAG_DESTRUCTIBLE, "lodge-barge");
    b.add(hw + 0.42, wy + 0.55, cz + 4.75, 0.88, 0.38, 3.8, VoxelMat.SHINGLE_RED, VOXEL_FLAG_DESTRUCTIBLE, "lodge-barge");
  }
  // Leaded loft window + timber mullions on the front gable
  b.add(0, roofBaseY + 3.2, cz + 6.08, 2.8, 3.0, 0.35, VoxelMat.WINDOW_GLOW, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_GLOW, "lodge-loft-win");
  b.add(0, roofBaseY + 3.2, cz + 6.24, 0.24, 3.0, 0.22, VoxelMat.TIMBER_DARK, VOXEL_FLAG_DESTRUCTIBLE, "lodge-loft-mullion");
  b.add(0, roofBaseY + 3.2, cz + 6.24, 2.8, 0.24, 0.22, VoxelMat.TIMBER_DARK, VOXEL_FLAG_DESTRUCTIBLE, "lodge-loft-mullion");
  b.add(0, roofBaseY + 1.65, cz + 6.22, 3.3, 0.34, 0.48, VoxelMat.TIMBER_DARK, VOXEL_FLAG_DESTRUCTIBLE, "lodge-loft-sill");
  b.add(0, roofBaseY + 4.82, cz + 6.22, 3.3, 0.34, 0.48, VoxelMat.TIMBER_DARK, VOXEL_FLAG_DESTRUCTIBLE, "lodge-loft-lintel");

  // 6. Asymmetric left storybook stone-and-timber turret with conical crimson roof & golden finial!
  const tx = -W - 2.4;
  const tz = cz - 0.6;
  for (let iy = 0; iy < 11; iy++) {
    const ty = 0.8 + iy * 1.32;
    const mat = iy < 6 ? (iy % 2 === 0 ? VoxelMat.GRANITE_LIGHT : VoxelMat.STONE) : VoxelMat.SANDSTONE_WARM;
    b.add(tx, ty, tz, 4.8, 1.34, 4.8, mat, VOXEL_FLAG_DESTRUCTIBLE, "lodge-turret");
    if (iy === 7) {
      b.add(tx, ty, tz + 2.45, 1.4, 2.0, 0.36, VoxelMat.WINDOW_GLOW, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_GLOW, "lodge-turret-win");
      b.add(tx, ty, tz + 2.60, 0.20, 2.0, 0.20, VoxelMat.TIMBER_DARK, VOXEL_FLAG_DESTRUCTIBLE, "lodge-turret-win");
    }
  }
  for (let step = 0; step < 9; step++) {
    const rw = Math.max(0.6, 6.2 - step * 0.68);
    b.add(tx, 15.2 + step * 0.92, tz, rw, 0.96, rw, step === 0 ? VoxelMat.TIMBER_DARK : step % 2 === 0 ? VoxelMat.SHINGLE_RED : VoxelMat.SHINGLE_DARK, VOXEL_FLAG_DESTRUCTIBLE, "lodge-turret-roof");
  }
  b.add(tx, 23.8, tz, 0.65, 1.6, 0.65, VoxelMat.GOLD, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_GLOW, "lodge-turret-finial");

  // 7. Tall off-center dressed-stone chimney rising boldly on the right!
  for (let iy = 0; iy < 17; iy++) {
    const cw = iy < 4 ? 3.2 : 2.3;
    const mat = iy % 3 === 0 ? VoxelMat.STONE_DARK : iy % 2 === 0 ? VoxelMat.GRANITE_LIGHT : VoxelMat.STONE;
    b.add(9.4, 1.1 + iy * 1.36, cz - 1.5, cw, 1.38, cw, mat, VOXEL_FLAG_DESTRUCTIBLE, "lodge-chimney");
  }
  b.add(9.4, 1.1 + 17 * 1.36, cz - 1.5, 2.95, 0.62, 2.95, VoxelMat.STONE_DARK, VOXEL_FLAG_DESTRUCTIBLE, "lodge-chimney");

  // 8. TRUE ROUND RED POWDER BARREL (12-stave cylindrical profile, bulging waist, circular forged-iron bands & curved burning fuse!)
  const kz = cz + 16.4;
  // Circular stone plinth
  b.add(0, 0.25, kz, 4.6, 0.50, 4.6, VoxelMat.GRANITE_LIGHT, VOXEL_FLAG_DESTRUCTIBLE, "lodge-tnt-pad");
  b.add(0, 0.25, kz, 5.2, 0.50, 3.4, VoxelMat.GRANITE_LIGHT, VOXEL_FLAG_DESTRUCTIBLE, "lodge-tnt-pad");
  b.add(0, 0.25, kz, 3.4, 0.50, 5.2, VoxelMat.GRANITE_LIGHT, VOXEL_FLAG_DESTRUCTIBLE, "lodge-tnt-pad");

  // Rounded cylindrical crimson barrel staves (bulging middle, tapered top & bottom!)
  const barrelRings: [number, number, number][] = [
    [0.85, 0.72, 1.75],
    [1.55, 0.74, 2.02],
    [2.30, 0.80, 2.22],
    [3.10, 0.82, 2.28],
    [3.90, 0.80, 2.20],
    [4.62, 0.72, 1.98],
    [5.25, 0.58, 1.70],
  ];
  for (const [ry, rh, rad] of barrelRings) {
    // 12 staves around the circle for an unmistakably ROUND barrel silhouette!
    for (let k = 0; k < 12; k++) {
      const ang = (k / 12) * Math.PI * 2;
      const sx = Math.cos(ang) * (rad - 0.22);
      const sz = kz + Math.sin(ang) * (rad - 0.22);
      const mat = k % 3 === 0 ? VoxelMat.SHINGLE_DARK : VoxelMat.TNT;
      b.add(sx, ry, sz, 0.76, rh, 0.76, mat, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_TNT, "lodge-tnt");
    }
    // Solid core fill
    b.add(0, ry, kz, rad * 1.48, rh, rad * 1.48, VoxelMat.TNT, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_TNT, "lodge-tnt");
  }
  // Wooden recessed barrel top lid
  b.add(0, 5.58, kz, 2.9, 0.24, 2.9, VoxelMat.TIMBER_WARM, VOXEL_FLAG_DESTRUCTIBLE, "lodge-tnt");
  // Two circular forged-iron barrel bands wrapping the round silhouette!
  for (const [hy, hrad] of [[1.62, 2.12], [4.54, 2.08]] as const) {
    for (let k = 0; k < 12; k++) {
      const ang = (k / 12) * Math.PI * 2;
      b.add(Math.cos(ang) * (hrad - 0.14), hy, kz + Math.sin(ang) * (hrad - 0.14), 0.78, 0.30, 0.78, VoxelMat.METAL_DARK, VOXEL_FLAG_DESTRUCTIBLE, "lodge-tnt");
    }
  }
  // Bold glowing TNT emblem plaque curved onto the front waist
  b.add(0, 3.10, kz + 2.26, 2.4, 0.92, 0.22, VoxelMat.WINDOW_GLOW, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_GLOW, "lodge-tnt");
  b.add(-0.72, 3.10, kz + 2.38, 0.42, 0.62, 0.14, VoxelMat.METAL_DARK, VOXEL_FLAG_DESTRUCTIBLE, "lodge-tnt");
  b.add(0.0,   3.10, kz + 2.38, 0.42, 0.62, 0.14, VoxelMat.METAL_DARK, VOXEL_FLAG_DESTRUCTIBLE, "lodge-tnt");
  b.add(0.72,  3.10, kz + 2.38, 0.42, 0.62, 0.14, VoxelMat.METAL_DARK, VOXEL_FLAG_DESTRUCTIBLE, "lodge-tnt");
  // Curved braided rope fuse + blazing orange-gold burning spark & flying embers!
  b.add(0.0,  5.90, kz,       0.24, 0.52, 0.24, VoxelMat.TIMBER_DARK, VOXEL_FLAG_DESTRUCTIBLE, "lodge-tnt");
  b.add(0.22, 6.26, kz + 0.14, 0.34, 0.38, 0.26, VoxelMat.TIMBER_WARM, VOXEL_FLAG_DESTRUCTIBLE, "lodge-tnt");
  b.add(0.52, 6.52, kz + 0.32, 0.32, 0.30, 0.26, VoxelMat.TIMBER_WARM, VOXEL_FLAG_DESTRUCTIBLE, "lodge-tnt");
  b.add(0.78, 6.72, kz + 0.42, 0.95, 0.95, 0.95, VoxelMat.WINDOW_GLOW, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_GLOW, "lodge-tnt");
  b.add(0.25, 7.15, kz + 0.60, 0.36, 0.36, 0.36, VoxelMat.LAVA,        VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_GLOW, "lodge-tnt");
  b.add(1.32, 7.02, kz + 0.25, 0.34, 0.34, 0.34, VoxelMat.WINDOW_GLOW, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_GLOW, "lodge-tnt");
  b.add(0.95, 7.27, kz + 0.55, 0.26, 0.26, 0.26, VoxelMat.LAVA,        VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_GLOW, "lodge-tnt");

  // Keep the charge, plinth, shot aim and collision together in front of the porch.
  const barrelScale = .91, barrelZ = cz + 12.8;
  {
    const S = barrelScale;
    for (const v of b.voxels) {
      if (v.tag !== "lodge-tnt" && v.tag !== "lodge-tnt-pad") continue;
      v.x = v.x * S;
      v.y = v.y * S;
      v.z = barrelZ + (v.z - kz) * S;
      v.sx *= S; v.sy *= S; v.sz *= S;
    }
  }

  // 9. EXACT UNQUANTIZED 0.10-0.22m FINE-VOXEL FOREGROUND PROPS (provably real 10-22cm cubes — ZERO grid quantization!)
  // (a) Airy rustic two-rail wooden pasture fence along the left meadow (0.16m posts + slim 0.10m rails with wide open daylight!)
  for (let fz = -12; fz >= -36; fz -= 3.2) {
    const fy = l1TerrainHeight(-9.6, fz);
    b.add(-9.6, fy + 0.58, fz, 0.16, 1.18, 0.16, VoxelMat.TIMBER_DARK, VOXEL_FLAG_STATIC_PROP);
    b.add(-9.6, fy + 1.20, fz, 0.20, 0.08, 0.20, VoxelMat.TIMBER_WARM, VOXEL_FLAG_STATIC_PROP);
    if (fz > -36) {
      const fy2 = l1TerrainHeight(-9.6, fz - 3.2);
      const rY = (fy + fy2) * 0.5;
      b.add(-9.56, rY + 0.48, fz - 1.6, 0.09, 0.11, 3.2, VoxelMat.TIMBER_WARM, VOXEL_FLAG_STATIC_PROP);
      b.add(-9.56, rY + 0.92, fz - 1.6, 0.09, 0.11, 3.2, VoxelMat.TIMBER_WARM, VOXEL_FLAG_STATIC_PROP);
    }
  }
  // (b) 2 adorable, super-readable fine-voxel grazing sheep (0.12m legs, 0.18-0.22m sculpted fleece, dark face + crisp white eyes + ears!)
  const addFineSheep = (sx: number, sz: number, dirX: number) => {
    const sy = l1TerrainHeight(sx, sz);
    // 4 slender 0.12m dark legs
    for (const lx of [-0.26, 0.26]) {
      for (const lz of [-0.34, 0.34]) {
        b.add(sx + lx, sy + 0.24, sz + lz, 0.12, 0.48, 0.12, VoxelMat.METAL_DARK, VOXEL_FLAG_STATIC_PROP);
      }
    }
    // Sculpted layered fluffy white wool body
    b.add(sx, sy + 0.68, sz, 0.78, 0.54, 1.04, VoxelMat.SNOW, VOXEL_FLAG_STATIC_PROP);
    b.add(sx, sy + 0.98, sz, 0.60, 0.18, 0.84, VoxelMat.SNOW, VOXEL_FLAG_STATIC_PROP);
    b.add(sx - dirX * 0.48, sy + 0.72, sz, 0.18, 0.22, 0.18, VoxelMat.SNOW, VOXEL_FLAG_STATIC_PROP); // fluffy tail
    // Charcoal head + white wool topknot + crisp white eyes + little ears!
    const hx = sx + dirX * 0.54;
    b.add(hx, sy + 0.76, sz, 0.36, 0.34, 0.36, VoxelMat.METAL_DARK, VOXEL_FLAG_STATIC_PROP);
    b.add(hx, sy + 0.97, sz, 0.30, 0.14, 0.30, VoxelMat.SNOW, VOXEL_FLAG_STATIC_PROP);
    b.add(hx + dirX * 0.16, sy + 0.80, sz - 0.11, 0.08, 0.08, 0.08, VoxelMat.SNOW, VOXEL_FLAG_STATIC_PROP);
    b.add(hx + dirX * 0.16, sy + 0.80, sz + 0.11, 0.08, 0.08, 0.08, VoxelMat.SNOW, VOXEL_FLAG_STATIC_PROP);
    b.add(hx - dirX * 0.04, sy + 0.84, sz - 0.23, 0.10, 0.12, 0.14, VoxelMat.METAL_DARK, VOXEL_FLAG_STATIC_PROP);
    b.add(hx - dirX * 0.04, sy + 0.84, sz + 0.23, 0.10, 0.12, 0.14, VoxelMat.METAL_DARK, VOXEL_FLAG_STATIC_PROP);
  };
  addFineSheep(-6.8, -22.5, 1);
  addFineSheep(-11.4, -27.5, 1);

  // (c) Delicate 0.12m wildflower clumps tucked near the fence & path edges
  for (const [fx, fz, fMat] of [
    [-8.4, -15.5, VoxelMat.FLOWER_YELLOW], [-8.8, -18.5, VoxelMat.FLOWER_PINK],
    [-6.2, -26.5, VoxelMat.FLOWER_YELLOW], [6.4, -17.5, VoxelMat.FLOWER_PINK],
    [7.8, -21.5, VoxelMat.FLOWER_YELLOW], [6.8, -27.0, VoxelMat.FLOWER_PINK],
    [-4.8, -17.0, VoxelMat.FLOWER_YELLOW], [5.2, -20.5, VoxelMat.FLOWER_YELLOW],
  ] as const) {
    const fy = l1TerrainHeight(fx, fz);
    for (const [ox, oz, h] of [[0, 0, 0.22], [0.18, 0.14, 0.18], [-0.15, 0.16, 0.20]] as const) {
      b.add(fx + ox, fy + h * 0.5, fz + oz, 0.07, h, 0.07, VoxelMat.GRASS, VOXEL_FLAG_STATIC_PROP);
      b.add(fx + ox, fy + h + 0.06, fz + oz, 0.13, 0.12, 0.13, fMat, VOXEL_FLAG_STATIC_PROP);
    }
  }

  // Hero props (0.6-1 m): lantern posts, barrels, mushroom group, crate stack — lived-in alpine lodge
  const gy = (x: number, z: number) => l1TerrainHeight(x, z);
  for (const [lx, lz] of [[-4.6, -43.5], [4.6, -43.5]] as const) {
    const y0 = gy(lx, lz);
    b.add(lx, y0 + 1.1, lz, 0.22, 2.2, 0.22, VoxelMat.TIMBER_DARK, VOXEL_FLAG_STATIC_PROP);
    b.add(lx, y0 + 2.35, lz, 0.5, 0.55, 0.5, VoxelMat.WINDOW_GLOW, VOXEL_FLAG_STATIC_PROP | VOXEL_FLAG_GLOW);
    b.add(lx, y0 + 2.7, lz, 0.66, 0.16, 0.66, VoxelMat.TIMBER_DARK, VOXEL_FLAG_STATIC_PROP);
  }
  const barrel = (bx: number, bz: number, sc: number) => {
    const y0 = gy(bx, bz);
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2;
      b.add(bx + Math.cos(a) * 0.36 * sc, y0 + 0.5 * sc, bz + Math.sin(a) * 0.36 * sc, 0.26 * sc, 1.0 * sc, 0.26 * sc, k % 3 === 0 ? VoxelMat.TIMBER_DARK : VoxelMat.TIMBER_WARM, VOXEL_FLAG_STATIC_PROP);
    }
    b.add(bx, y0 + 0.5 * sc, bz, 0.62 * sc, 1.0 * sc, 0.62 * sc, VoxelMat.TIMBER_WARM, VOXEL_FLAG_STATIC_PROP);
    b.add(bx, y0 + 1.02 * sc, bz, 0.7 * sc, 0.08 * sc, 0.7 * sc, VoxelMat.TIMBER_DARK, VOXEL_FLAG_STATIC_PROP);
    for (const hy of [0.22, 0.8]) b.add(bx, y0 + hy * sc, bz, 0.92 * sc, 0.1 * sc, 0.92 * sc, VoxelMat.METAL_DARK, VOXEL_FLAG_STATIC_PROP);
  };
  barrel(-7.6, -49.5, 1.0);
  barrel(-8.5, -50.2, 0.85);
  barrel(7.9, -50.0, 1.0);
  // crate stack by the right porch
  {
    const cx = 8.6, cz = -47.2, y0 = gy(cx, cz);
    b.add(cx, y0 + 0.4, cz, 0.8, 0.8, 0.8, VoxelMat.PLANKS, VOXEL_FLAG_STATIC_PROP);
    b.add(cx + 0.85, y0 + 0.36, cz + 0.2, 0.72, 0.72, 0.72, VoxelMat.WOOD, VOXEL_FLAG_STATIC_PROP);
    b.add(cx + 0.3, y0 + 1.14, cz + 0.1, 0.68, 0.68, 0.68, VoxelMat.PLANKS, VOXEL_FLAG_STATIC_PROP);
  }
  // mushroom group by the left fence
  for (const [mx, mz, ms] of [[-12.6, -19.5, 1.0], [-13.2, -20.3, 0.7], [-12.1, -20.4, 0.55]] as const) {
    const y0 = gy(mx, mz);
    b.add(mx, y0 + 0.25 * ms, mz, 0.18 * ms, 0.5 * ms, 0.18 * ms, VoxelMat.BIRCH_BARK, VOXEL_FLAG_STATIC_PROP);
    b.add(mx, y0 + 0.56 * ms, mz, 0.62 * ms, 0.18 * ms, 0.62 * ms, VoxelMat.BRICK_RED, VOXEL_FLAG_STATIC_PROP);
    b.add(mx, y0 + 0.7 * ms, mz, 0.36 * ms, 0.12 * ms, 0.36 * ms, VoxelMat.BRICK_RED, VOXEL_FLAG_STATIC_PROP);
  }

  return [0, 3.2 * barrelScale, barrelZ];
}

// ============================================================================
// LEVEL 8: VATTENFALLSDAMMEN — Giant Granite Gorge Dam + Visible Reservoir Lake
// ============================================================================

function l8CanyonHalfWidth(z: number): number {
  if (z < -76) return 44 + clamp((-z - 76) * 0.5, 0, 34);
  if (z < -56) return 36 + (z + 76) * 0.15;
  return 23 + smoothstep((z + 56) / 60) * 14;
}

function l8TerrainHeight(x: number, z: number): number {
  const ax = Math.abs(x);
  const halfW = l8CanyonHalfWidth(z);
  const teeD = Math.hypot(x / 7.5, z / 6.5);
  const teeFlat = 1 - smoothstep((teeD - 0.6) / 0.5);

  if (z < -76) {
    const basinFloor = 17.5;
    if (ax <= halfW) return basinFloor;
    const wall = Math.min(18, Math.pow((ax - halfW) / 16, 1.15) * 13);
    const strata = (fbm2D(x * 0.05, z * 0.05, 809, 3) - 0.5) * 3.5;
    return basinFloor + wall + strata;
  }

  const riverCenter = Math.sin(z * 0.055) * 3.5 + 2.0;
  const riverDist = Math.abs(x - riverCenter);
  const riverCut = riverDist < 8.5 ? (1 - smoothstep((riverDist - 4.5) / 4.0)) * 2.4 : 0;

  // Open sculpted gorge cliffs (max y = 23m so blue sky, reservoir lake, ridges & snow peak show above!)
  let cliff = 0;
  if (ax > halfW) {
    const d = ax - halfW;
    cliff = Math.min(23, Math.pow(d / 11.5, 1.18) * 15.0);
  }
  const rockNoise = (fbm2D(x * 0.065, z * 0.065, 821, 3) - 0.48) * 2.8;
  return (cliff + rockNoise - riverCut) * (1 - teeFlat);
}

export function buildLevel08GraniteGorgeWorld(b: VoxelBuilder): VoxelChunkData[] {
  addDetailedTeeMat(b, VoxelMat.GRANITE_LIGHT, VoxelMat.METAL_DARK);

  const nearVol = new VoxelVolume(0.5);
  const midVol = new VoxelVolume(2.0);
  const farVol = new VoxelVolume(4.5);

  // 1. Fine 0.5m sunlit granite gorge terrain
  fillHeightfieldCrust(
    nearVol,
    -46,
    46,
    -96,
    10,
    l8TerrainHeight,
    (x, y, z, slope) => {
      const n1 = fbm2D(x * 0.09, z * 0.09, 853, 2);
      const n2 = noise2D(x * 0.25, z * 0.25, 887);
      const riverCenter = Math.sin(z * 0.055) * 3.5 + 2.0;
      const riverDist = Math.abs(x - riverCenter);

      if (y < 0.8 && z > -70 && riverDist < 10.5) {
        return { hex: 0x525c68, subHex: 0x454e58, vary: 10, warm: 2 };
      }
      if (slope < 1.1 && (y < 2.2 || y > 18.5) && n1 > 0.32) {
        const gHex = n1 > 0.60 ? 0x62be3e : n1 > 0.44 ? 0x489838 : 0x5e8442;
        return { hex: gHex, subHex: 0x5d4c38, vary: 14, warm: 4 };
      }
      // Bright sunlit granite strata (no dark charcoal shadows!)
      const band = Math.floor((y + n1 * 2.5) / 3.0) % 4;
      const strataColors = [0x9aa2ab, 0x828b96, 0xa8aeb5, 0x747d88];
      const moss = slope < 1.5 && n2 > 0.68 ? 0x5e824e : strataColors[Math.abs(band)];
      return { hex: moss, subHex: 0x6e7782, vary: 14, warm: 3 };
    },
    1,
    12,
  );

  // 2. VISIBLE TURQUOISE RESERVOIR LAKE brimming behind the dam crest (y = 19.5m)
  for (let z = -96; z <= -74; z += 0.5) {
    const hw = Math.min(45, l8CanyonHalfWidth(z) + 2);
    for (let x = -hw; x <= hw; x += 0.5) {
      if (l8TerrainHeight(x, z) < 19.5) {
        const shimmer = noise2D(x * 0.25, z * 0.25, 919) > 0.78;
        nearVol.setCellHex(Math.round(x * 2), Math.round(19.5 * 2), Math.round(z * 2), shimmer ? 0x56d0f4 : 0x1e92d0, CHUNK_MAT_WATER, 8, 2);
      }
    }
  }

  // 3. Static heavy granite dam abutments spanning wall-to-wall into BOTH cliffs (crest y = 20.5m!)
  for (const side of [-1, 1]) {
    for (let y = 0; y <= 20.5; y += 0.5) {
      const frontZ = -63.5 - (y / 20.5) * 4.0;
      const xStart = side < 0 ? -45 : 22.5;
      const xEnd = side < 0 ? -22.5 : 45;
      const wet = y < 3.0;
      const isWalkway = Math.abs(y - 9.5) < 0.6 || Math.abs(y - 15.0) < 0.6 || y >= 19.5;
      const col = wet ? 0x545e6a : isWalkway ? 0xb4bcc4 : (Math.floor(y / 2.5) % 2 === 0 ? 0x929aa3 : 0x808994);
      nearVol.fillWorldBox(xStart, y, -75, xEnd, y + 0.5, frontZ, col, CHUNK_MAT_OPAQUE, 10, 2);
    }
    for (let x = side < 0 ? -42 : 24; x <= (side < 0 ? -24 : 42); x += 2) {
      nearVol.fillWorldBox(x - 0.25, 20.5, -67.8, x + 0.25, 22.0, -67.4, 0x3b444f, CHUNK_MAT_OPAQUE, 6, 1);
    }
    nearVol.fillWorldBox(side < 0 ? -42 : 24, 21.8, -67.8, side < 0 ? -24 : 42, 22.2, -67.4, 0xe2b234, CHUNK_MAT_OPAQUE, 6, 2);
  }
  // Turbine control house perched on left abutment (cleanly below HUD!)
  nearVol.fillWorldBox(-35, 20.5, -74, -24, 26.0, -68.0, 0xa2aab2, CHUNK_MAT_OPAQUE, 10, 2);
  nearVol.fillWorldBox(-35.5, 26.0, -74.5, -23.5, 27.2, -67.5, 0x4c5763, CHUNK_MAT_OPAQUE, 8, 2);
  nearVol.fillWorldBox(-33, 22.5, -67.9, -26, 24.5, -67.7, 0xffd268, CHUNK_MAT_EMISSIVE, 6, 2);

  // 4. THREE HUGE UNINTERRUPTED ROARING WATERFALLS + mist plumes + foaming gorge rapids
  const spillways: ReadonlyArray<readonly [number, number]> = [
    [0, 5.2],
    [-14.5, 2.8],
    [14.5, 2.8],
  ];
  for (const [sx, sw] of spillways) {
    for (let y = 0; y <= 19.5; y += 0.5) {
      const zFace = -63.0 - (y / 19.5) * 4.0 + Math.sin(y * 0.4) * 0.2;
      for (let dx = -sw; dx <= sw; dx += 0.5) {
        const adx = Math.abs(dx);
        const ribbon = Math.sin(dx * 1.65 + sx) > 0.35;
        const isCrestOrBase = y < 3.2 || y > 18.2;
        const hex = isCrestOrBase
          ? 0xeefbff
          : adx < sw * 0.38 && ribbon
            ? 0xc4f2ff
            : adx > sw - 0.8
              ? 0x1680be
              : 0x28aee6;
        nearVol.setCellHex(Math.round((sx + dx) * 2), Math.round(y * 2), Math.round(zFace * 2), hex, CHUNK_MAT_WATER, 6, 1);
      }
    }
    stampSmokePlume(nearVol, sx, 1.0, -61.5, 4, sx * 0.08, 2.0, 0xf0fbff);
  }

  for (let z = -62; z <= 8; z += 0.5) {
    const riverCenter = Math.sin(z * 0.055) * 3.5 + 2.0;
    const width = z < -48 ? 16.5 : 7.8;
    for (let x = riverCenter - width; x <= riverCenter + width; x += 0.5) {
      const bedY = l8TerrainHeight(x, z);
      if (bedY < -0.2) {
        const distFromMid = Math.abs(x - riverCenter) / Math.max(1, width);
        const wave = Math.sin(z * 0.45 + Math.abs(x - riverCenter) * 0.3);
        const isPlunge = z < -55.5;
        const isBankFoam = distFromMid > 0.84 && wave > -0.2;
        const hex = isPlunge ? (wave > 0.1 ? 0xecfaff : 0x9ce6ff)
          : isBankFoam ? 0xdcf6ff
          : distFromMid < 0.45 ? 0x1274b2
          : 0x1f9ad4;
        nearVol.setCellHex(Math.round(x * 2), Math.round(-0.4 * 2), Math.round(z * 2), hex, CHUNK_MAT_WATER, 6, 1);
      }
    }
  }

  // 5. Fuller foreground: left timber jetty + crates + engineer + boat, right boulders + trees
  nearVol.fillWorldBox(-22, 0.0, -28, -14, 0.8, -10, 0x8a5830, CHUNK_MAT_OPAQUE, 10, 4);
  for (let z = -27; z <= -11; z += 4) {
    nearVol.fillWorldBox(-14.5, -1.5, z - 0.3, -14.0, 1.8, z + 0.3, 0x5c381c, CHUNK_MAT_OPAQUE, 8, 3);
  }
  nearVol.fillWorldBox(-20.5, 0.8, -18, -18.5, 2.3, -16, 0xb27a3e, CHUNK_MAT_OPAQUE, 10, 4);
  nearVol.fillWorldBox(-19.5, 0.8, -15.5, -18.0, 1.8, -14, 0xc94432, CHUNK_MAT_OPAQUE, 10, 3);
  nearVol.fillWorldBox(-14.5, 1.8, -15.3, -14.0, 2.5, -14.7, 0xffd86b, CHUNK_MAT_EMISSIVE, 4, 2);
  stampVillager(nearVol, -16.5, 0.8, -20, 0xe8a828);
  stampRowboat(nearVol, -10.5, -0.3, -18);

  const gorgeTrees: ReadonlyArray<readonly [number, number, number, boolean]> = [
    [-26, -8, 11.5, false], [-33, -20, 13.5, false], [-29, -36, 12.0, true],
    [-37, -48, 14.0, false], [-41, -32, 12.5, false],
    [24, -10, 11.0, false], [31, -22, 13.5, false], [27, -34, 11.5, true],
    [35, -46, 14.5, false], [41, -30, 12.5, false],
  ];
  for (let i = 0; i < gorgeTrees.length; i++) {
    const [tx, tz, th, isBirch] = gorgeTrees[i];
    const ty = l8TerrainHeight(tx, tz);
    if (isBirch) b.addTree(tx, ty, tz, th, VoxelMat.BIRCH_LEAF);
    else b.addTree(tx, ty, tz, th, VoxelMat.PINE_MID, "pine");
  }
  for (const [bx, bz, br] of [[-16, -6, 1.7], [-18, -34, 2.1], [15, -14, 1.8], [18, -28, 2.2], [14, -42, 1.9]] as const) {
    stampBoulder(nearVol, bx, l8TerrainHeight(bx, bz), bz, br, 0x7a838e, 0x567e48);
  }
  stampSoaringBirds(nearVol, [[-16, 30, -78], [-8, 33, -86], [18, 31, -74], [26, 35, -90]]);

  // 6. Mid-distance reservoir lake & pine-clad mountain shores (2.0m blocks)
  fillHeightfieldCrust(
    midVol,
    -135,
    135,
    -180,
    -92,
    (x, z) => {
      const lakeW = 54 + Math.sin(z * 0.03) * 14;
      if (Math.abs(x) < lakeW && z > -155) return 19.0;
      const d = Math.max(0, Math.abs(x) - lakeW, (-z - 155) * 1.1);
      return 19.0 + Math.pow(d / 20, 1.2) * 15 + fbm2D(x * 0.02, z * 0.02, 877, 3) * 14;
    },
    (_x, y, z) => {
      if (y <= 19.8 && z > -155) return { hex: 0x1e90cc, matFlags: CHUNK_MAT_WATER, vary: 6, warm: 2 };
      if (y > 35) return { hex: 0x7a8694, vary: 12, warm: 3 };
      return { hex: 0x327840, vary: 14, warm: 4 };
    },
    1,
    8,
  );

  // 7. Open alpine vista + asymmetric snow hero peak on right + distant castle on left-far ridge + clouds!
  addOpenAlpineFarVista(farVol, 88, -280, 124, -92, -238, 808);

  return [
    ...nearVol.extractChunks("l8_near", 96),
    ...midVol.extractChunks("l8_mid", 180),
    ...farVol.extractChunks("l8_far", 280),
  ];
}

export function buildLevel08DamTarget(b: VoxelBuilder): [number, number, number] {
  // HUGE DESTRUCTIBLE CENTRAL DAM SECTION (crest y = 20.5m, wall-to-wall with abutments!)
  const s = 2.0;

  for (let iy = 0; iy < 10; iy++) {
    const wy = iy * s + 1.0;
    const batterZ = -64.0 - (iy / 9) * 3.8;
    const isCrest = iy === 9;
    const isWalk = iy === 4 || iy === 7;
    const isWet = iy <= 1;

    for (let ix = -11; ix <= 11; ix++) {
      const wx = ix * s;
      const inCenterSpill = Math.abs(wx) <= 4.5 && iy >= 8;
      const inSideSpill = (Math.abs(wx + 14.5) <= 2.4 || Math.abs(wx - 14.5) <= 2.4) && iy >= 8;
      if (inCenterSpill || inSideSpill) continue;

      const mat = isWet
        ? VoxelMat.STONE_DARK
        : isCrest || isWalk
          ? VoxelMat.GRANITE_LIGHT
          : ((ix + iy) % 3 === 0 ? VoxelMat.STONE_DARK : VoxelMat.STONE);
      b.add(wx, wy, batterZ - 2.0, s, s, 4.0, mat, VOXEL_FLAG_DESTRUCTIBLE, "dam-wall");
    }
  }

  // 4 massive tapering buttresses framing the 3 clean waterfalls
  for (const bx of [-19.5, -8.5, 8.5, 19.5]) {
    for (let iy = 0; iy < 10; iy++) {
      const wy = iy * s + 1.0;
      const depth = 5.8 - (iy / 9) * 2.6;
      const cz = -62.5 - (iy / 9) * 2.0;
      const mat = iy % 2 === 0 ? VoxelMat.STONE_DARK : VoxelMat.STONE;
      b.add(bx, wy, cz, 3.0, s, depth, mat, VOXEL_FLAG_DESTRUCTIBLE, "dam-buttress");
    }
    b.add(bx, 21.8, -67.8, 3.2, 2.4, 3.2, VoxelMat.METAL_DARK, VOXEL_FLAG_DESTRUCTIBLE, "dam-winch");
    b.add(bx, 23.4, -67.8, 1.4, 0.8, 1.4, VoxelMat.WINDOW_GLOW, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_GLOW, "dam-beacon");
  }

  // Industrial steel penstock pipes & maintenance catwalk across the dam face
  for (let ix = -10; ix <= 10; ix += 2) {
    b.add(ix * 2, 16.5, -63.4, 2.1, 0.55, 1.2, VoxelMat.METAL_DARK, VOXEL_FLAG_DESTRUCTIBLE, "dam-catwalk");
    b.add(ix * 2, 17.4, -62.9, 2.0, 0.25, 0.25, VoxelMat.GOLD, VOXEL_FLAG_DESTRUCTIBLE, "dam-rail");
  }
  for (const px of [-21.5, 21.5]) {
    b.add(px, 6.0, -61.8, 1.5, 10.0, 1.5, VoxelMat.METAL_DARK, VOXEL_FLAG_DESTRUCTIBLE, "dam-pipe");
  }
  // Integrated recessed armoured TNT charge alcoves at buttress bases & catwalk level
  for (const [tx, ty] of [
    [-8.5, 4.2], [8.5, 4.2], [-19.5, 4.2], [19.5, 4.2],
    [-8.5, 11.2], [8.5, 11.2],
  ] as const) {
    b.add(tx, ty, -61.6, 3.2, 2.6, 1.6, VoxelMat.METAL_DARK, VOXEL_FLAG_DESTRUCTIBLE, "dam-alcove");
    b.add(tx, ty + 1.4, -61.2, 3.2, 0.35, 1.8, VoxelMat.GOLD, VOXEL_FLAG_DESTRUCTIBLE, "dam-hazard-cap");
    b.add(tx, ty - 0.1, -61.0, 1.8, 1.7, 1.3, VoxelMat.TNT, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_TNT, "dam-tnt");
    b.add(tx, ty + 2.6, -61.8, 0.45, 2.2, 0.45, VoxelMat.WINDOW_GLOW, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_GLOW, "dam-conduit");
  }
  // Hidden internal TNT core charges inside the dam masonry so a hit triggers a spectacular chain breach in 2-3 shots!
  for (const cx of [-14, -4, 0, 4, 14]) {
    b.add(cx, 7.0, -66.5, 2.2, 2.2, 2.2, VoxelMat.TNT, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_TNT, "dam-core-tnt");
    b.add(cx, 13.0, -67.2, 2.2, 2.2, 2.2, VoxelMat.TNT, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_TNT, "dam-core-tnt");
  }

  return [0, 10.0, -63.5];
}

// ============================================================================
// LEVEL 13: VULKANBASEN — Open Sunlit Volcanic Caldera + Towering Erupting Volcano
// ============================================================================

function l13TerrainHeight(x: number, z: number): number {
  const teeD = Math.hypot(x / 7.5, z / 6.5);
  const teeFlat = 1 - smoothstep((teeD - 0.6) / 0.5);

  const causewayHalfW = z < -54 ? 19 : 8.5;
  const onCauseway = Math.abs(x) < causewayHalfW && z >= -80 && z <= 4;

  // OPEN, ASYMMETRIC volcanic caldera (wider & lower in foreground so bright sky + giant erupting volcano dominate!)
  const leftWallStart = -24 - Math.sin(z * 0.045) * 4.0;
  const rightWallStart = 27 + Math.cos(z * 0.04) * 4.5;

  let h = 0;
  if (x < leftWallStart) {
    const d = leftWallStart - x;
    h = Math.min(20, Math.pow(d / 12, 1.2) * 12.5);
  } else if (x > rightWallStart) {
    const d = x - rightWallStart;
    const raw = Math.min(16, Math.pow(d / 13, 1.15) * 10.5);
    h = Math.floor(raw / 3.0) * 3.0 + (raw % 3.0) * 0.35;
  } else if (!onCauseway) {
    h = -2.0;
  }

  const crag = (fbm2D(x * 0.07, z * 0.07, 1301, 3) - 0.48) * (onCauseway ? 0.35 : 3.2);
  return (h + crag) * (1 - teeFlat);
}

// Scenery shares one set of blocks for drawing, collision and local removal.
// Keep the terrain baked and never give these blocks structural damage credit.
export function bombScenery(b: VoxelBuilder) {
  return function prop(x: number, y: number, z: number, x1: number, y1: number, z1: number, hex: number, kind: number) {
    const distance = (c: number) => ((c >> 16) - (hex >> 16)) ** 2 +
      ((c >> 8 & 255) - (hex >> 8 & 255)) ** 2 + ((c & 255) - (hex & 255)) ** 2;
    const mat = VOXEL_PALETTE.reduce((a, c) => distance(c.hex) < distance(a.hex) ? c : a).id;
    const nx = Math.ceil((x1 - x) / 1.6), ny = Math.ceil((y1 - y) / 1.6), nz = Math.ceil((z1 - z) / 1.6);
    const dx = (x1 - x) / nx, dy = (y1 - y) / ny, dz = (z1 - z) / nz;
    const flags = VOXEL_FLAG_TREE | (kind === CHUNK_MAT_EMISSIVE ? VOXEL_FLAG_GLOW : 0);
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) for (let k = 0; k < nz; k++)
      b.add(x + (i + .5) * dx, y + (j + .5) * dy, z + (k + .5) * dz, dx, dy, dz, mat, flags, "scenery");
  };
}

function stampBasaltColumns(prop: ReturnType<typeof bombScenery>, cx: number, baseY: number, cz: number, count: number, maxH: number, seed: number): void {
  for (let i = 0; i < count; i++) {
    const ox = (hash2(i, seed, 13) - 0.5) * 6.5;
    const oz = (hash2(i, seed, 29) - 0.5) * 6.5;
    const h = 1.8 + hash2(i, seed, 53) * maxH;
    const w = 1.0 + (i % 2) * 0.5;
    const hex = i % 3 === 0 ? 0x525664 : 0x626674;
    prop(cx + ox - w * 0.5, baseY - 1, cz + oz - w * 0.5, cx + ox + w * 0.5, baseY + h, cz + oz + w * 0.5, hex, CHUNK_MAT_OPAQUE);
  }
}

export function buildLevel13VolcanicCalderaWorld(b: VoxelBuilder): VoxelChunkData[] {
  addDetailedTeeMat(b, VoxelMat.STONE_DARK, VoxelMat.GOLD);

  const nearVol = new VoxelVolume(0.5);
  const farVol = new VoxelVolume(4.0);

  // 1. Fine 0.5m sunlit volcanic caldera floor (warm ochre/rust basalt strata, never pitch-black!)
  fillHeightfieldCrust(
    nearVol,
    -46,
    46,
    -94,
    10,
    l13TerrainHeight,
    (x, y, z, slope) => {
      const n1 = fbm2D(x * 0.09, z * 0.09, 1319, 2);
      const n2 = noise2D(x * 0.28, z * 0.28, 1361);
      // Natural basalt stone causeway (no highway dashed yellow line!)
      if (Math.abs(x) < 8.5 && z >= -56 && z <= 3 && y > -0.8) {
        const isTrim = Math.abs(x) > 7.1;
        const crack = n1 > 0.72 && n2 > 0.68 && Math.abs(x) > 2.0 && z < -12;
        const weathered = n2 > 0.64 ? 0x807e86 : n2 < 0.25 ? 0x5a5d6a : 0x6d707e;
        return {
          hex: crack ? 0xff7a1c : isTrim ? 0x4a4e5c : weathered,
          subHex: 0x464b58,
          matFlags: crack ? CHUNK_MAT_EMISSIVE : CHUNK_MAT_OPAQUE,
          vary: 12,
          warm: 4,
        };
      }
      const strata = Math.floor((y + n1 * 3.0) / 3.8) % 4;
      if (y > 4 && strata === 2 && slope > 0.8) {
        return { hex: 0xa46a46, subHex: 0x6e5246, vary: 12, warm: 6 };
      }
      if (y > 8 && strata === 0) {
        return { hex: 0x7c6860, subHex: 0x585258, vary: 12, warm: 4 };
      }
      return { hex: n1 > 0.52 ? 0x626674 : 0x505462, subHex: 0x424654, vary: 12, warm: 4 };
    },
    1,
    12,
  );

  // 2. Multi-tone glowing lava rivers flanking the causeway
  for (let z = -92; z <= 8; z += 0.5) {
    for (let x = -30; x <= 32; x += 0.5) {
      const y = l13TerrainHeight(x, z);
      if (y <= -1.1) {
        const flow = fbm2D(x * 0.18, z * 0.12, 1399, 3);
        const vein = Math.abs(Math.sin(x * 0.35 + z * 0.16 + flow * 4.2));
        const core = vein > 0.97 || flow > 0.77;
        const crust = flow < 0.41;
        const hex = core ? 0xff9a22 : crust ? 0x672c28 : 0xda360b;
        nearVol.setCellHex(Math.round(x * 2), Math.round(-1.1 * 2), Math.round(z * 2), hex, crust ? CHUNK_MAT_OPAQUE : CHUNK_MAT_EMISSIVE, 10, 4);
      }
    }
  }

  // Side lava fall on left basalt cliff
  for (let y = -1; y <= 14; y += 0.5) {
    const xWf = -25.0 - (y / 14) * 7.5;
    for (let dz = -1.5; dz <= 1.5; dz += 0.5) {
      nearVol.setCellHex(Math.round(xWf * 2), Math.round(y * 2), Math.round((-42 + dz) * 2), Math.abs(dz) < 0.7 ? 0xffe870 : 0xff6614, CHUNK_MAT_EMISSIVE, 8, 4);
    }
  }

  const prop = bombScenery(b);
  // 3. Fuller foreground: basalt columns, iron beacons, crates, fumarole vents, right-ridge watchtower
  stampBasaltColumns(prop, -16, 0, -10, 5, 5.5, 131);
  stampBasaltColumns(prop, -23, 1, -26, 6, 7.5, 137);
  stampBasaltColumns(prop, 17, 0, -12, 5, 5.0, 149);
  stampBasaltColumns(prop, 24, 1, -30, 6, 6.5, 157);

  for (let z = -12; z >= -48; z -= 12) {
    for (const sx of [-8.8, 8.8]) {
      prop(sx - 1.0, 0, z - 1.0, sx + 1.0, 2.8, z + 1.0, 0x4a505e, CHUNK_MAT_OPAQUE);
      prop(sx - 0.65, 2.8, z - 0.65, sx + 0.65, 3.6, z + 0.65, 0x60ccff, CHUNK_MAT_EMISSIVE);
    }
  }
  prop(-13.5, 0, -18, -11.0, 1.8, -15.5, 0x6c7482, CHUNK_MAT_OPAQUE);
  prop(11.5, 0, -20, 13.8, 1.6, -17.8, 0xc9442c, CHUNK_MAT_OPAQUE);
  stampSmokePlume(nearVol, -20.0, 3.5, -22, 4, 2.5, -1.5, 0xe8e2da);
  stampSmokePlume(nearVol, 21.0, 3.0, -28, 4, 3.0, -2.0, 0xe8e2da);

  // Asymmetric volcanic watchtower on right upper terrace
  prop(33, 10, -68, 40, 21, -61, 0x4b505e, CHUNK_MAT_OPAQUE);
  prop(32, 21, -69, 41, 22.8, -60, 0x3a3e4a, CHUNK_MAT_OPAQUE);
  prop(35, 22.8, -66, 38, 24.5, -63, 0xff8a24, CHUNK_MAT_EMISSIVE);
  stampSoaringBirds(nearVol, [[-22, 28, -74], [-14, 32, -82], [24, 30, -78]]);

  // 4. TOWERING ERUPTING STRATOVOLCANO FRAMED 100% INSIDE THE UPPER SKY!
  // Positioned at z = -290, x = +30, summit y = 92m -> elevation angle ~17.6 deg (crater + lava rivers + ash plume ALL clearly visible below HUD!)
  const vx = 68;
  const vz = -285;
  const vRadius = 170;
  const vMaxH = 94;
  const craterR = 24;
  const lavaAngles = [1.08, 1.34, 1.58, 1.84, 2.10];

  fillHeightfieldCrust(
    farVol,
    -360,
    360,
    -460,
    -115,
    (x, z) => {
      const dx = x - vx;
      const dz = z - vz;
      const d = Math.hypot(dx * 0.94, dz);
      let cone = 0;
      if (d < vRadius) {
        const t = 1 - d / vRadius;
        const rib = 0.92 + 0.16 * fbm2D(x * 0.022, z * 0.022, 1423, 3);
        cone = vMaxH * Math.pow(t, 1.28) * rib;
        if (d < craterR) {
          const rimJagged = (noise2D(x * 0.08, z * 0.08, 1451) - 0.5) * 12;
          const bowl = (1 - d / craterR) * 18;
          cone = Math.max(vMaxH - 15, cone - bowl + rimJagged * (d / craterR));
        }
      }
      // Receding caldera ridges on left & far horizon
      const r1 = Math.exp(-Math.pow((z + 240) / 55, 2)) * (30 + fbm2D(x * 0.009, z * 0.009, 1481, 3) * 34);
      const r2 = Math.exp(-Math.pow((z + 390) / 60, 2)) * (44 + fbm2D(x * 0.007, z * 0.007, 1511, 3) * 42);
      return Math.max(cone, r1, r2) - 4;
    },
    (x, y, z) => {
      const dx = x - vx;
      const dz = z - vz;
      const d = Math.hypot(dx * 0.94, dz);
      const haze = clamp((-z - 170) / 280, 0, 0.42);

      // Blazing molten crater rim & summit glow!
      if (d < craterR * 1.1 && y > vMaxH - 22) {
        const core = d < craterR * 0.65;
        return { hex: core ? 0xfff48c : 0xff6e18, matFlags: CHUNK_MAT_EMISSIVE, vary: 10, warm: 4 };
      }
      // 5 wide, vivid branching lava rivers carving down the front flanks of the volcano!
      if (d < vRadius * 0.88 && z > vz - 20 && y > 10) {
        const ang = Math.atan2(dz, dx);
        const wiggle = (noise2D(x * 0.04, z * 0.04, 1553) - 0.5) * 0.14;
        for (const la of lavaAngles) {
          const diff = Math.abs(ang - (la + wiggle));
          if (diff < 0.055 + (1 - d / vRadius) * 0.035) {
            const isHot = diff < 0.028;
            return { hex: isHot ? 0xf6a849 : 0xd24912, matFlags: CHUNK_MAT_EMISSIVE, vary: 8, warm: 4 };
          }
        }
      }
      const n = fbm2D(x * 0.03, z * 0.03, 1579, 2);
      const base = y > 68 ? 0x484452 : n > 0.52 ? 0x8d5e46 : 0x5c5a68;
      return { hex: lerpHex(base, 0xe2b29c, haze * 0.52), vary: 12, warm: 4 };
    },
    1,
    10,
  );

  // DRAMATIC BILLOWING ERUPTION PLUME WITH BRIGHT ORANGE VOLCANIC UNDERGLOW (y = 88..134m at z = -290 -> right in upper sky!)
  for (let i = 0; i < 12; i++) {
    const t = i / 11;
    const px = vx + t * 34 + Math.sin(i * 0.85) * 9;
    const py = vMaxH - 6 + i * 5.0;
    const pz = vz + t * 16;
    const rx = 22 + t * 48;
    const rz = 16 + t * 30;
    const s = farVol.step;
    const inv = 1 / s;
    for (let gz = Math.round((pz - rz) * inv); gz <= Math.round((pz + rz) * inv); gz++) {
      for (let gx = Math.round((px - rx) * inv); gx <= Math.round((px + rx) * inv); gx++) {
        const nd = Math.pow(((gx + 0.5) * s - px) / rx, 2) + Math.pow(((gz + 0.5) * s - pz) / rz, 2);
        const n = hash3i(gx, i, gz, 1607);
        if (nd < 0.85 + (n - 0.5) * 0.35) {
          const gy = Math.round(py * inv);
          const isUnderglow = i <= 3 && nd < 0.6;
          const isSunlitTop = i >= 5 && n > 0.42;
          const hex = isUnderglow ? (i <= 1 ? 0xffb83c : 0xff7020) : isSunlitTop ? 0xe4d6cc : 0x8a8086;
          farVol.setCellHex(gx, gy, gz, hex, isUnderglow ? CHUNK_MAT_EMISSIVE : CHUNK_MAT_OPAQUE, 10, 4);
        }
      }
    }
  }

  stampVoxelClouds(farVol, [
    [-190, 98, -320, 46, 22],
    [-85, 112, -370, 44, 20],
    [185, 102, -320, 48, 22],
    [255, 90, -280, 38, 18],
  ], true);

  return [
    ...nearVol.extractChunks("l13_near", 96),
    ...farVol.extractChunks("l13_far", 280),
  ];
}

export function buildLevel13ObsidianBaseTarget(b: VoxelBuilder): [number, number, number] {
  const cz = -66;
  const s = 1.9;

  for (let iy = 0; iy < 7; iy++) {
    const wy = iy * s + 0.95;
    for (let ix = -8; ix <= 8; ix++) {
      const wx = ix * s;
      const isGate = Math.abs(ix) <= 1 && iy <= 3;
      if (isGate) {
        b.add(wx, wy, cz + 1.2, s, s, 0.9, iy === 0 ? VoxelMat.WINDOW_GLOW : VoxelMat.METAL_DARK, VOXEL_FLAG_DESTRUCTIBLE | (iy === 0 ? VOXEL_FLAG_GLOW : 0), "citadel-gate");
        continue;
      }
      const isRib = Math.abs(ix) === 3 || Math.abs(ix) === 6 || Math.abs(ix) === 8;
      const mat = isRib ? VoxelMat.SLATE_BLUE : iy === 6 || iy === 0 ? VoxelMat.GRANITE_WET : VoxelMat.OBSIDIAN;
      b.add(wx, wy, cz, s, s, isRib ? 3.4 : 2.2, mat, VOXEL_FLAG_DESTRUCTIBLE, "citadel-wall");
    }
  }

  for (const [tx, hLayers] of [[-14.5, 10], [14.5, 9]] as const) {
    for (let iy = 0; iy < hLayers; iy++) {
      const wy = iy * s + 0.95;
      const isBand = iy === 4 || iy === 7 || iy === hLayers - 1;
      b.add(tx, wy, cz - 1.5, 4.4, s, 4.4, isBand ? VoxelMat.SLATE_BLUE : VoxelMat.OBSIDIAN, VOXEL_FLAG_DESTRUCTIBLE, "citadel-tower");
      if (iy === 5 || iy === 7) {
        b.add(tx, wy, cz + 1.0, 1.4, 1.4, 0.8, VoxelMat.LAVA, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_GLOW, "tower-slit");
      }
    }
    b.add(tx, hLayers * s + 1.2, cz - 1.5, 2.2, 1.6, 2.2, VoxelMat.WINDOW_GLOW, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_GLOW, "tower-brazier");
  }

  for (let iy = 0; iy < 11; iy++) {
    const wy = iy * s + 0.95;
    for (const sx of [-4.2, 4.2]) {
      const taper = iy > 7 ? 0.8 : 1.0;
      b.add(sx, wy, cz - 4.5, 2.6 * taper, s, 2.8 * taper, iy % 3 === 0 ? VoxelMat.SLATE_BLUE : VoxelMat.OBSIDIAN, VOXEL_FLAG_DESTRUCTIBLE, "citadel-crown");
    }
  }
  b.add(0, 11.2 * s, cz - 4.5, 12.6, 1.9, 3.2, VoxelMat.SLATE_BLUE, VOXEL_FLAG_DESTRUCTIBLE, "citadel-arch");
  b.add(0, 12.3 * s, cz - 4.5, 8.4, 1.9, 2.8, VoxelMat.OBSIDIAN, VOXEL_FLAG_DESTRUCTIBLE, "citadel-arch");
  b.add(0, 13.4 * s, cz - 4.5, 4.4, 1.8, 2.4, VoxelMat.GRANITE_COOL, VOXEL_FLAG_DESTRUCTIBLE, "citadel-arch");
  for (const sx of [-6.8, 6.8]) {
    b.add(sx, 12.6 * s, cz - 4.5, 1.8, 3.8, 2.2, VoxelMat.SLATE_BLUE, VOXEL_FLAG_DESTRUCTIBLE, "citadel-horn");
    b.add(sx, 14.0 * s, cz - 4.5, 1.2, 1.2, 1.2, VoxelMat.LAVA, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_GLOW, "citadel-horn-glow");
  }
  b.add(0, 16.0, cz - 4.0, 4.2, 4.2, 4.2, VoxelMat.WINDOW_GLOW, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_GLOW, "magma-core");
  b.add(0, 16.0, cz - 1.8, 2.4, 2.4, 1.4, VoxelMat.TNT, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_TNT, "core-detonator");

  for (const [tx, ty, tz] of [
    [-6.5, 4.2, cz + 1.8], [6.5, 4.2, cz + 1.8],
    [-6.5, 9.6, cz + 1.6], [6.5, 9.6, cz + 1.6],
    [0, 9.5, cz + 1.6], [-11.0, 3.2, cz + 1.8], [11.0, 3.2, cz + 1.8],
  ] as const) {
    b.add(tx, ty, tz, 2.1, 2.1, 1.8, VoxelMat.TNT, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_TNT, "citadel-tnt");
    b.add(tx, ty + 2.2, tz - 0.3, 0.7, 2.2, 0.7, VoxelMat.LAVA, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_GLOW, "citadel-conduit");
  }

  return [0, 10.5, cz];
}

