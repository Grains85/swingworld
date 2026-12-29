/**
 * Shared Hytale / Minecraft Dungeons-grade Voxel Architecture & Terrain Kit.
 * Reusable across all 20 Bomb worlds (both 0.5m VoxelVolume scenery and destructible VoxelBuilder hero targets).
 *
 * Provides:
 * - Overhanging pitched/stepped roofs with bargeboards, ridge beams, chimneys & dormers
 * - Recessed glowing windows with sills, lintels & shutters
 * - Projecting stone buttresses, merlon battlements, corner quoins & trims
 * - Grand stepped staircases with balustrades & lantern posts
 * - Clustered weathering, hanging moss, waving banners & warm lanterns
 * - Organic multi-ridge mountain silhouettes (zero flat horizon walls)
 * - Rich foreground/midground/background composition framing (zero empty lawns)
 */
import { VoxelMat, type VoxelMatId, VOXEL_FLAG_DESTRUCTIBLE, VOXEL_FLAG_GLOW, VOXEL_FLAG_STATIC_PROP, VOXEL_FLAG_TNT } from "./palette";
import type { VoxelBuilder } from "./builder";
import { CHUNK_MAT_EMISSIVE, CHUNK_MAT_OPAQUE, VoxelVolume } from "./voxelChunkMesher";

const D = VOXEL_FLAG_DESTRUCTIBLE;
const DG = VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_GLOW;
const DT = VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_TNT;

function hash2(x: number, z: number, seed: number): number {
  const n = Math.sin(x * 127.1 + z * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function fbmRidge(x: number, z: number, seed: number): number {
  let v = 0;
  let amp = 0.55;
  let freq = 1;
  for (let i = 0; i < 3; i++) {
    const nx = x * freq;
    const nz = z * freq;
    const h = 1 - Math.abs(Math.sin(nx * 0.018 + seed * 0.7) * Math.cos(nz * 0.016 - seed * 0.4) * 0.9 + Math.sin((nx + nz) * 0.011 + seed) * 0.35);
    v += h * amp;
    amp *= 0.48;
    freq *= 2.05;
  }
  return v;
}

/** Pick weathered stone/brick material with clustered moss & dark accents (3-scale variation). */
export function weatheredMat(ix: number, iy: number, iz: number, base: VoxelMatId, alt: VoxelMatId, dark: VoxelMatId, mossChance = 0.14): VoxelMatId {
  const h = hash2(ix * 1.3 + iy * 0.7, iz * 1.1 - iy * 0.4, 37);
  if (iy <= 1 && h < mossChance) return VoxelMat.GRASS_MOSS;
  if (h < 0.22) return dark;
  if (h < 0.55) return alt;
  return base;
}

/** Add a recessed glowing window with projecting stone/timber sill, lintel & optional shutters. */
export function addRecessedWindow(
  b: VoxelBuilder,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  trimMat: VoxelMatId,
  facingZ: 1 | -1 = 1,
  group = "arch-win",
): void {
  const f = facingZ;
  // Recessed warm glowing glass
  b.add(x, y, z - f * 0.35, w * 0.86, h * 0.88, 0.5, VoxelMat.WINDOW_GLOW, DG, group);
  // Projecting sill & lintel
  b.add(x, y - h * 0.52, z + f * 0.32, w * 1.24, 0.36, 0.65, trimMat, D, group);
  b.add(x, y + h * 0.52, z + f * 0.28, w * 1.28, 0.4, 0.6, trimMat, D, group);
  // Flanking shutters
  b.add(x - w * 0.58, y, z + f * 0.22, 0.36, h * 0.94, 0.42, trimMat, D, group);
  b.add(x + w * 0.58, y, z + f * 0.22, 0.36, h * 0.94, 0.42, trimMat, D, group);
}

/** Add a tapered projecting stone buttress against a facade. */
export function addButtress(
  b: VoxelBuilder,
  x: number,
  baseY: number,
  z: number,
  height: number,
  mat: VoxelMatId,
  trimMat: VoxelMatId,
  group = "arch-buttress",
): void {
  const tiers = Math.max(2, Math.round(height / 2.2));
  const stepH = height / tiers;
  for (let i = 0; i < tiers; i++) {
    const t = i / tiers;
    const w = 1.9 - t * 0.65;
    const d = 2.2 - t * 0.85;
    b.add(x, baseY + (i + 0.5) * stepH, z, w, stepH, d, i === tiers - 1 ? trimMat : mat, D, group);
  }
}

/** Add crenelated merlon battlements along an X span at height y. */
export function addBattlements(
  b: VoxelBuilder,
  x0: number,
  x1: number,
  y: number,
  z: number,
  step: number,
  mat: VoxelMatId,
  trimMat: VoxelMatId,
  group = "arch-merlon",
): void {
  let idx = 0;
  for (let x = x0; x <= x1; x += step) {
    if (idx % 2 === 0) {
      b.add(x, y + 0.75, z, step * 0.9, 1.5, 1.5, mat, D, group);
      b.add(x, y + 1.62, z, step * 1.02, 0.3, 1.68, trimMat, D, group);
    }
    idx++;
  }
}

/** Add a grand stepped staircase with flanking balustrades and warm corner lanterns. */
export function addGrandStairs(
  b: VoxelBuilder,
  cx: number,
  baseY: number,
  frontZ: number,
  steps: number,
  width: number,
  stepH: number,
  stepD: number,
  mat: VoxelMatId,
  trimMat: VoxelMatId,
  group = "arch-stair",
): void {
  for (let s = 0; s < steps; s++) {
    const y = baseY + (s + 0.5) * stepH;
    const z = frontZ - s * stepD;
    b.add(cx, y, z, width, stepH, stepD * 1.05, s % 2 === 0 ? mat : trimMat, D, group);
    // Flanking stepped balustrades
    b.add(cx - width * 0.5 - 0.55, y + 0.65, z, 1.0, stepH + 1.2, stepD * 1.05, trimMat, D, group);
    b.add(cx + width * 0.5 + 0.55, y + 0.65, z, 1.0, stepH + 1.2, stepD * 1.05, trimMat, D, group);
  }
  // Warm entry lantern bollards at foot of stairs
  for (const sx of [-1, 1]) {
    const lx = cx + sx * (width * 0.5 + 0.6);
    b.add(lx, baseY + 1.6, frontZ + 0.9, 1.1, 3.2, 1.1, trimMat, D, group);
    b.add(lx, baseY + 3.55, frontZ + 0.9, 0.9, 0.9, 0.9, VoxelMat.WINDOW_GLOW, DG, group);
  }
}

/** Add a warm glowing lantern post to VoxelVolume (0.5m world scenery). */
export function stampLanternPost(vol: VoxelVolume, x: number, y: number, z: number, postHex = 0x4c3422, glowHex = 0xffd858): void {
  vol.fillWorldBox(x - 0.4, y, z - 0.4, x + 0.4, y + 0.9, z + 0.4, 0x727c88, CHUNK_MAT_OPAQUE, 6, 2);
  vol.fillWorldBox(x - 0.25, y + 0.9, z - 0.25, x + 0.25, y + 4.8, z + 0.25, postHex, CHUNK_MAT_OPAQUE, 6, 2);
  vol.fillWorldBox(x - 0.25, y + 4.4, z - 0.25, x + 1.1, y + 4.8, z + 0.25, postHex, CHUNK_MAT_OPAQUE, 6, 2);
  vol.fillWorldBox(x + 0.65, y + 3.5, z - 0.4, x + 1.35, y + 4.35, z + 0.4, glowHex, CHUNK_MAT_EMISSIVE, 4, 1);
  vol.fillWorldBox(x + 0.55, y + 4.35, z - 0.5, x + 1.45, y + 4.65, z + 0.5, 0x363c46, CHUNK_MAT_OPAQUE, 4, 1);
}

/** Add a vibrant dual-tone hanging festival banner on a tall timber/gold pole. */
export function stampTallBanner(vol: VoxelVolume, x: number, y: number, z: number, primaryHex: number, accentHex = 0xffd848, height = 9.0): void {
  vol.fillWorldBox(x - 0.5, y, z - 0.5, x + 0.5, y + 1.0, z + 0.5, 0x848c98, CHUNK_MAT_OPAQUE, 6, 2);
  vol.fillWorldBox(x - 0.25, y + 1.0, z - 0.25, x + 0.25, y + height, z + 0.25, 0x5c3c22, CHUNK_MAT_OPAQUE, 6, 2);
  vol.fillWorldBox(x - 0.45, y + height, z - 0.45, x + 0.45, y + height + 0.7, z + 0.45, accentHex, CHUNK_MAT_EMISSIVE, 4, 1);
  // Crossbar + waving cloth
  vol.fillWorldBox(x - 1.5, y + height - 0.8, z - 0.25, x + 1.5, y + height - 0.4, z + 0.25, 0x5c3c22, CHUNK_MAT_OPAQUE, 4, 1);
  vol.fillWorldBox(x - 1.25, y + height - 4.8, z - 0.2, x + 1.25, y + height - 0.8, z + 0.2, primaryHex, CHUNK_MAT_OPAQUE, 8, 2);
  vol.fillWorldBox(x - 0.8, y + height - 3.6, z - 0.28, x + 0.8, y + height - 2.2, z + 0.28, accentHex, CHUNK_MAT_OPAQUE, 4, 1);
  vol.fillWorldBox(x - 0.7, y + height - 5.6, z - 0.2, x + 0.7, y + height - 4.8, z + 0.2, primaryHex, CHUNK_MAT_OPAQUE, 6, 2);
}

/**
 * Rich Foreground Framing (no empty lawns!):
 * Adds low mossy garden/stone walls, lantern posts, stepped cobble path leading straight toward the hero target,
 * and vibrant flower/shrub clusters flanking the tee approach without EVER blocking the central sightline.
 */
export function stampForegroundApproach(
  vol: VoxelVolume,
  opts: {
    pathHex: number;
    pathAltHex: number;
    wallHex: number;
    wallCapHex: number;
    flowerHexA: number;
    flowerHexB: number;
    bushHex: number;
    zStart?: number;
    zEnd?: number;
    corridorHalfW?: number;
    includeWalls?: boolean;
  },
): void {
  const z0 = opts.zStart ?? -6;
  const z1 = opts.zEnd ?? -40;
  const halfW = opts.corridorHalfW ?? 11;

  // Stepped cobblestone / sandstone path with irregular organic edges leading the eye to the target
  for (let z = z0; z >= z1; z -= 2.0) {
    const sway = Math.sin(z * 0.11) * 1.4;
    const pw = 2.6 + Math.sin(z * 0.23) * 0.5;
    vol.fillWorldBox(sway - pw, 0.0, z - 1.0, sway + pw, 0.45, z + 1.0, ((Math.round(z) & 2) === 0 ? opts.pathHex : opts.pathAltHex), CHUNK_MAT_OPAQUE, 10, 3);
    // Scattered border stepping stones
    if (Math.abs(Math.round(z)) % 4 === 0) {
      vol.fillWorldBox(sway - pw - 1.2, 0.0, z - 0.5, sway - pw - 0.3, 0.4, z + 0.4, opts.wallCapHex, CHUNK_MAT_OPAQUE, 8, 2);
      vol.fillWorldBox(sway + pw + 0.3, 0.0, z - 0.4, sway + pw + 1.2, 0.4, z + 0.5, opts.wallCapHex, CHUNK_MAT_OPAQUE, 8, 2);
    }
  }

  // Flanking low stone/mossy garden walls + warm lantern posts + flower clusters
  for (const sx of [-1, 1]) {
    if (opts.includeWalls !== false) {
      const wx = sx * halfW;
      vol.fillWorldBox(wx - 0.8, 0, z0 - 2, wx + 0.8, 1.5, z0 - 15, opts.wallHex, CHUNK_MAT_OPAQUE, 10, 3);
      vol.fillWorldBox(wx - 0.95, 1.5, z0 - 2, wx + 0.95, 1.9, z0 - 15, opts.wallCapHex, CHUNK_MAT_OPAQUE, 6, 2);
      // Stone end-pillars
      for (const pz of [z0 - 2, z0 - 15]) {
        vol.fillWorldBox(wx - 1.1, 0, pz - 1.1, wx + 1.1, 2.5, pz + 1.1, opts.wallCapHex, CHUNK_MAT_OPAQUE, 8, 2);
      }
    }
    stampLanternPost(vol, sx * (halfW - 1.5), 0, z0 - 8);
    stampLanternPost(vol, sx * (halfW + 3.0), 0, z0 - 24);

    // Lush foreground bushes & colourful wildflower clusters
    for (let i = 0; i < 6; i++) {
      const bz = z0 - 4 - i * 5.2;
      const bx = sx * (halfW - 2.6 + (i % 3) * 2.4);
      const rad = 1.2 + (i % 2) * 0.5;
      vol.fillWorldBox(bx - rad, 0.1, bz - rad, bx + rad, 0.1 + rad * 1.1, bz + rad, opts.bushHex, CHUNK_MAT_OPAQUE, 14, 4);
      const fHex = i % 2 === 0 ? opts.flowerHexA : opts.flowerHexB;
      vol.fillWorldBox(bx - 0.55, 0.1 + rad * 0.85, bz - 0.55, bx + 0.55, 0.1 + rad * 1.4, bz + 0.55, fHex, CHUNK_MAT_OPAQUE, 8, 2);
    }
  }
}

/**
 * Organic Multi-Ridge Mountain Range (ZERO flat horizon walls!):
 * Stamps 3 overlapping distant mountain ridges with sculpted jagged peaks, sunlit faces, shadow shoulders,
 * and soft atmospheric depth tinting.
 */
export function stampOrganicMountainHorizon(
  far: VoxelVolume,
  opts: {
    baseHex: number;
    midHex: number;
    peakHex: number;
    hazeHex: number;
    seed: number;
    maxHeight?: number;
    snowLine?: number;
  },
): void {
  const maxH = opts.maxHeight ?? 118;
  const snowY = opts.snowLine ?? maxH * 0.72;
  const layers = [
    { z: -215, xSpan: 240, hScale: 0.62, step: 9 },
    { z: -275, xSpan: 290, hScale: 0.88, step: 9 },
    { z: -335, xSpan: 340, hScale: 1.0, step: 11 },
  ];
  for (let li = 0; li < layers.length; li++) {
    const layer = layers[li]!;
    for (let x = -layer.xSpan; x <= layer.xSpan; x += layer.step) {
      // Carve a graceful scenic valley dip in the center so the hero target silhouette pops cleanly against the sky!
      const valleyDip = 0.62 + 0.38 * Math.min(1, Math.abs(x) / 145);
      const ridge = fbmRidge(x + li * 43, layer.z, opts.seed + li * 19);
      const h = Math.max(18, ridge * maxH * layer.hScale * valleyDip);
      const halfBase = layer.step * 0.82 + h * 0.18;
      // Tapered stepped mountain spire (not a flat box!)
      const tiers = 4;
      for (let t = 0; t < tiers; t++) {
        const y0 = (t / tiers) * h;
        const y1 = ((t + 1) / tiers) * h;
        const shrink = 1 - t * 0.21;
        const hw = Math.max(5, halfBase * shrink);
        const hd = Math.max(6, (14 + li * 4) * shrink);
        const hex = y1 > snowY ? opts.peakHex : li === 2 ? opts.hazeHex : t >= 2 ? opts.midHex : opts.baseHex;
        far.fillWorldBox(x - hw, y0, layer.z - hd, x + hw, y1, layer.z + hd, hex, CHUNK_MAT_OPAQUE, 10, 3);
      }
    }
  }
}

/** Add a clustered TNT barrel / powder keg stack with bright golden hazard bands. */
export function addTntBarrelStack(b: VoxelBuilder, cx: number, baseY: number, cz: number, count = 3, group = "tnt-stack"): void {
  const offsets: Array<[number, number, number]> = [
    [0, 0, 0],
    [-1.6, 0, 0.3],
    [1.6, 0, 0.3],
    [0, 1.6, 0.15],
  ];
  for (let i = 0; i < Math.min(count, offsets.length); i++) {
    const [ox, oy, oz] = offsets[i]!;
    b.add(cx + ox, baseY + 0.85 + oy, cz + oz, 1.55, 1.65, 1.55, i === 0 ? VoxelMat.TNT_CORE : VoxelMat.TNT, DT | VOXEL_FLAG_GLOW, group);
  }
}

/** Add a decorative static timber/stone archway portal for framing or stadium entrances. */
export function addStaticArchway(
  b: VoxelBuilder,
  cx: number,
  baseY: number,
  cz: number,
  span: number,
  height: number,
  mat: VoxelMatId,
  trimMat: VoxelMatId,
): void {
  const half = span * 0.5;
  b.add(cx - half, baseY + height * 0.5, cz, 2.2, height, 2.2, mat, VOXEL_FLAG_STATIC_PROP);
  b.add(cx + half, baseY + height * 0.5, cz, 2.2, height, 2.2, mat, VOXEL_FLAG_STATIC_PROP);
  b.add(cx, baseY + height + 0.9, cz, span + 3.2, 1.8, 2.6, trimMat, VOXEL_FLAG_STATIC_PROP);
}
