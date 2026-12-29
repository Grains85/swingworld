// ============================================================================
// Blockkaos Voxel World Generator — Reusable Data-Driven Biome Worlds
// Builds dense, sunlit, fine-block voxel worlds (terrain, cliffs, rivers,
// waterfalls, trees, wildflowers, atmospheric mountain ranges, clouds, props)
// shared by both the Three.js Web fallback and Unreal Engine 5.9 HQ.
// ============================================================================

import { VoxelBuilder } from "./builder";
import {
  VOXEL_FLAG_DESTRUCTIBLE,
  VOXEL_FLAG_GLOW,
  VOXEL_FLAG_STATIC_PROP,
  VOXEL_FLAG_TNT,
  VoxelMat,
  type VoxelMatId,
} from "./palette";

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
  return t * t * (3 - 2 * t);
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

function quantize(v: number, step: number): number {
  return Math.round(v / step) * step;
}

// ----------------------------------------------------------------------------
// Polyline / Spline Distance Helper (for winding paths, creeks, lava rivers)
// ----------------------------------------------------------------------------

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
// Shared Tee Platform & Flight Clearance Mask
// ----------------------------------------------------------------------------

function addDetailedTeeMat(b: VoxelBuilder, groundMat: VoxelMatId, trimMat: VoxelMatId): void {
  // Subtle tee box framing so the golf ball reads crisply on a projector
  b.add(0, -0.18, 0, 7.6, 0.36, 5.4, groundMat, VOXEL_FLAG_STATIC_PROP);
  b.add(0, -0.02, 0, 6.2, 0.08, 4.2, VoxelMat.GRASS_SUNLIT, VOXEL_FLAG_STATIC_PROP);
  // Subtle corner tee markers outside the ball line
  for (const sx of [-2.8, 2.8]) {
    b.add(sx, 0.24, -1.6, 0.42, 0.48, 0.42, trimMat, VOXEL_FLAG_STATIC_PROP);
    b.add(sx, 0.56, -1.6, 0.52, 0.2, 0.52, VoxelMat.GOLD, VOXEL_FLAG_STATIC_PROP);
  }
}

function isFlightCorridorBlocked(x: number, z: number, halfWidth = 16.5, targetZ = -78): boolean {
  return z <= 10 && z >= targetZ && Math.abs(x) < halfWidth;
}

// ----------------------------------------------------------------------------
// Shared Organic Voxel Foliage (Spruce, Scots Pine, Birch, Shrubs, Flowers)
// ----------------------------------------------------------------------------

export function addSpruceTree(b: VoxelBuilder, x: number, baseY: number, z: number, height: number): void {
  const trunkW = clamp(height * 0.052, 0.42, 0.78);
  const trunkH = height * 0.55;
  b.add(x, baseY + trunkH * 0.5, z, trunkW, trunkH, trunkW, VoxelMat.TIMBER_DARK, VOXEL_FLAG_STATIC_PROP);

  // Fine irregular overlapping branch whorls (smaller voxel clusters, natural taper, zero slab-stack look)
  const tiers = Math.max(5, Math.min(9, Math.round(height * 0.52)));
  const startY = baseY + height * 0.18;
  const spanY = height * 0.82;
  const baseRad = clamp(height * 0.21, 1.5, 3.2);

  for (let t = 0; t < tiers; t++) {
    const frac = t / Math.max(1, tiers - 1);
    const ty = startY + frac * spanY;
    const rad = Math.max(0.45, baseRad * Math.pow(1 - frac * 0.86, 0.92));
    const tierH = clamp((spanY / tiers) * 1.15, 0.55, 1.15);
    const mat: VoxelMatId = frac > 0.72 ? VoxelMat.PINE_TIP : frac > 0.36 ? VoxelMat.PINE_MID : VoxelMat.PINE_DARK;

    // Inner core anchored to trunk
    b.add(x, ty, z, rad * 1.12, tierH, rad * 1.12, mat, VOXEL_FLAG_STATIC_PROP);
    // 4-5 asymmetrical drooping bough sub-clusters connected to core
    const lobes = rad > 1.7 ? 5 : 4;
    const a0 = b.rand() * Math.PI * 2;
    for (let k = 0; k < lobes; k++) {
      if (b.rand() < 0.18) continue;
      const a = a0 + (k / lobes) * Math.PI * 2 + (b.rand() - 0.5) * 0.42;
      const d = rad * (0.42 + b.rand() * 0.28);
      const lw = clamp(rad * (0.52 + b.rand() * 0.24), 0.5, 1.45);
      const lh = clamp(tierH * (0.72 + b.rand() * 0.35), 0.45, 1.05);
      const lMat = k % 3 === 0 ? VoxelMat.PINE_TIP : mat;
      b.add(x + Math.cos(a) * d, ty - 0.18 + (b.rand() - 0.5) * 0.22, z + Math.sin(a) * d, lw, lh, lw, lMat, VOXEL_FLAG_STATIC_PROP);
    }
  }
  b.add(x, baseY + height + 0.3, z, 0.55, 0.95, 0.55, VoxelMat.PINE_TIP, VOXEL_FLAG_STATIC_PROP);
}

export function addScotsPineTree(b: VoxelBuilder, x: number, baseY: number, z: number, height: number): void {
  // Tall exposed warm-bark trunk with asymmetrical sunlit umbrella crown
  const trunkH = height * 0.72;
  const leanX = (b.rand() - 0.5) * 1.2;
  b.add(x, baseY + trunkH * 0.28, z, 0.62, trunkH * 0.56, 0.62, VoxelMat.TIMBER_DARK, VOXEL_FLAG_STATIC_PROP);
  b.add(x + leanX * 0.5, baseY + trunkH * 0.72, z, 0.48, trunkH * 0.56, 0.48, VoxelMat.TIMBER_WARM, VOXEL_FLAG_STATIC_PROP);

  const cx = x + leanX;
  const cy = baseY + trunkH;
  const rad = clamp(height * 0.24, 2.0, 3.8);
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 2 + b.rand() * 0.5;
    const d = k === 0 ? 0 : rad * (0.35 + b.rand() * 0.42);
    const dy = k === 0 ? 1.2 : (b.rand() - 0.25) * 1.4;
    const w = clamp(rad * (0.55 + b.rand() * 0.32), 1.0, 2.3);
    const h = clamp(0.85 + b.rand() * 0.75, 0.75, 1.55);
    const mat: VoxelMatId = dy > 0.5 ? VoxelMat.PINE_TIP : k % 2 === 0 ? VoxelMat.PINE_MID : VoxelMat.PINE_DARK;
    b.add(cx + Math.cos(a) * d, cy + dy, z + Math.sin(a) * d, w, h, w, mat, VOXEL_FLAG_STATIC_PROP);
  }
}

export function addBirchTree(b: VoxelBuilder, x: number, baseY: number, z: number, height: number): void {
  const trunkH = height * 0.62;
  b.add(x, baseY + trunkH * 0.5, z, 0.48, trunkH, 0.48, VoxelMat.BIRCH_BARK, VOXEL_FLAG_STATIC_PROP);
  // Subtle dark bark bands
  for (let i = 0; i < 3; i++) {
    b.add(x, baseY + trunkH * (0.25 + i * 0.24), z, 0.52, 0.24, 0.52, VoxelMat.STONE_DARK, VOXEL_FLAG_STATIC_PROP);
  }
  const crownY = baseY + trunkH;
  const rad = clamp(height * 0.24, 1.5, 3.0);
  const clusters = 6;
  for (let k = 0; k < clusters; k++) {
    const a = (k / clusters) * Math.PI * 2 + b.rand() * 0.5;
    const d = (k === 0 ? 0 : rad * (0.35 + b.rand() * 0.45));
    const dy = (k === 0 ? rad * 0.55 : (b.rand() - 0.25) * rad * 0.65);
    const w = rad * (0.75 + b.rand() * 0.45);
    const mat: VoxelMatId = k % 3 === 0 ? VoxelMat.GRASS_SUNLIT : VoxelMat.BIRCH_LEAF;
    b.add(x + Math.cos(a) * d, crownY + dy, z + Math.sin(a) * d, w, w * 0.72, w, mat, VOXEL_FLAG_STATIC_PROP);
  }
}

export function addShrub(b: VoxelBuilder, x: number, baseY: number, z: number, scale = 1.0): void {
  const lobes = 3 + Math.floor(b.rand() * 3);
  for (let i = 0; i < lobes; i++) {
    const a = (i / lobes) * Math.PI * 2 + b.rand() * 0.6;
    const d = (i === 0 ? 0 : 0.45 * scale);
    const s = (0.75 + b.rand() * 0.55) * scale;
    const mat: VoxelMatId = i % 2 === 0 ? VoxelMat.GRASS_MOSS : VoxelMat.PINE_MID;
    b.add(x + Math.cos(a) * d, baseY + s * 0.42, z + Math.sin(a) * d, s, s * 0.78, s, mat, VOXEL_FLAG_STATIC_PROP);
  }
}

export function addWildflowerPatch(b: VoxelBuilder, cx: number, baseY: number, cz: number, count = 6, radius = 2.4): void {
  const colors: VoxelMatId[] = [
    VoxelMat.FLOWER_YELLOW,
    VoxelMat.FLOWER_PINK,
    VoxelMat.FLOWER_BLUE,
    VoxelMat.FLOWER_WHITE,
  ];
  for (let i = 0; i < count; i++) {
    const a = b.rand() * Math.PI * 2;
    const r = b.rand() * radius;
    const fx = cx + Math.cos(a) * r;
    const fz = cz + Math.sin(a) * r;
    const mat = colors[Math.floor(b.rand() * colors.length)];
    b.add(fx, baseY + 0.16, fz, 0.22, 0.32, 0.22, VoxelMat.GRASS_DEEP, VOXEL_FLAG_STATIC_PROP);
    b.add(fx, baseY + 0.38, fz, 0.34, 0.22, 0.34, mat, VOXEL_FLAG_STATIC_PROP);
  }
}

export function addBoulder(b: VoxelBuilder, x: number, baseY: number, z: number, radius: number, mat: VoxelMatId, topMat?: VoxelMatId): void {
  const r = radius;
  b.add(x, baseY + r * 0.42, z, r * 1.5, r * 0.9, r * 1.35, mat, VOXEL_FLAG_STATIC_PROP);
  b.add(x + r * 0.22, baseY + r * 0.78, z - r * 0.15, r * 0.95, r * 0.55, r * 0.88, topMat ?? mat, VOXEL_FLAG_STATIC_PROP);
  if (r > 0.9) {
    b.add(x - r * 0.45, baseY + r * 0.3, z + r * 0.28, r * 0.75, r * 0.55, r * 0.7, mat, VOXEL_FLAG_STATIC_PROP);
  }
}

// ----------------------------------------------------------------------------
// Shared Multi-Layer Atmospheric Distant Mountain Ranges (ZERO giant boxes!)
// ----------------------------------------------------------------------------

interface MountainLayerSpec {
  zCenter: number;
  zSpread: number;
  xSpan: number;
  colWidth: number;
  baseY: number;
  minH: number;
  maxH: number;
  seed: number;
  bodyMat: VoxelMatId;
  upperMat: VoxelMatId;
  capMat?: VoxelMatId;
  capThreshold?: number;
  ridgeFreq?: number;
}

export function addAtmosphericMountainLayer(b: VoxelBuilder, spec: MountainLayerSpec): void {
  // Build genuine tapered stepped mountain peaks & ridges (ZERO vertical barcode columns!)
  const peakCount = Math.max(7, Math.round((spec.xSpan * 2) / (spec.colWidth * 4.2)));
  for (let i = 0; i < peakCount; i++) {
    const frac = (i + 0.5) / peakCount;
    const baseX = lerp(-spec.xSpan, spec.xSpan, frac) + (noise2D(i * 3.7, spec.seed, spec.seed + 11) - 0.5) * spec.colWidth * 2.5;
    const zOff = (noise2D(i * 2.3, spec.seed + 5, spec.seed + 29) - 0.5) * spec.zSpread;
    const baseZ = spec.zCenter + zOff;
    const nH = fbm2D(baseX * (spec.ridgeFreq ?? 0.014) + 7.1, baseZ * 0.01, spec.seed, 3);
    const peakH = quantize(lerp(spec.minH, spec.maxH, Math.pow(clamp(nH * 1.15, 0, 1), 1.05)), 2.0);
    const baseW = spec.colWidth * (5.2 + noise2D(i * 1.9, 4.3, spec.seed) * 3.8);
    const baseD = baseW * 0.58;
    const tiers = Math.max(7, Math.min(12, Math.round(peakH / 6.5)));
    const skew = (noise2D(i * 5.1, 2.1, spec.seed) - 0.5) * baseW * 0.24;

    for (let t = 0; t < tiers; t++) {
      const tf = t / tiers;
      const th = peakH / tiers;
      const y = spec.baseY + t * th + th * 0.5;
      // Smooth concave-to-convex mountain shoulder taper
      const taper = Math.pow(1 - tf, 0.88);
      const w = Math.max(spec.colWidth * 0.9, baseW * taper);
      const d = Math.max(spec.colWidth * 0.7, baseD * taper);
      const x = baseX + skew * tf;
      const z = baseZ - d * 0.06 * tf;

      let mat = spec.bodyMat;
      if (spec.capMat !== undefined && y >= spec.baseY + (spec.capThreshold ?? spec.maxH * 0.64)) {
        mat = spec.capMat;
      } else if (tf > 0.48) {
        mat = spec.upperMat;
      }
      b.add(x, y, z, w, th + 0.35, d, mat, VOXEL_FLAG_STATIC_PROP);
    }
  }
}

export function addVoxelClouds(b: VoxelBuilder, count: number, minY: number, maxY: number, zMin: number, zMax: number, warmTint = false): void {
  const topMat = VoxelMat.CLOUD_TOP;
  const botMat = warmTint ? VoxelMat.SMOKE_WARM : VoxelMat.CLOUD_SHADOW;
  for (let i = 0; i < count; i++) {
    const cx = lerp(-180, 180, (i + 0.5) / count) + (b.rand() - 0.5) * 28;
    const cy = lerp(minY, maxY, b.rand());
    const cz = lerp(zMin, zMax, b.rand());
    const w = 12 + b.rand() * 14;
    const d = 6 + b.rand() * 6;
    b.add(cx, cy - 0.7, cz, w * 0.9, 1.5, d * 0.88, botMat, VOXEL_FLAG_STATIC_PROP);
    b.add(cx, cy + 0.9, cz, w, 2.2, d, topMat, VOXEL_FLAG_STATIC_PROP);
    b.add(cx - w * 0.24, cy + 2.4, cz + 0.8, w * 0.48, 2.2, d * 0.72, topMat, VOXEL_FLAG_STATIC_PROP);
    b.add(cx + w * 0.18, cy + 3.0, cz - 0.6, w * 0.44, 2.8, d * 0.68, topMat, VOXEL_FLAG_STATIC_PROP);
  }
}

// ----------------------------------------------------------------------------
// LEVEL 1: TRÄSTUGAN — Sunlit Swedish Alpine Clearing, Creek & Waterfall
// ----------------------------------------------------------------------------

const L1_PATH: ReadonlyArray<readonly [number, number]> = [
  [0, 2],
  [-1.8, -12],
  [2.2, -26],
  [-1.5, -40],
  [0.6, -52],
  [0, -60],
];

const L1_CREEK: ReadonlyArray<readonly [number, number]> = [
  [33, -90],
  [29, -74],
  [33, -58],
  [24, -42],
  [27, -26],
  [21, -10],
  [25, 8],
];

function l1TerrainHeight(x: number, z: number): number {
  // Flat open fairway around tee and cabin
  const distToCabin = Math.hypot(x, z + 64);
  const inTee = z > -8 && Math.abs(x) < 12;
  if (inTee) return 0;

  // Rolling hills on left flank (x < -17) and far right (x > 36) and rear ridge (z < -84)
  const leftHill = x < -15 ? Math.pow(clamp((-15 - x) / 48, 0, 1), 1.45) * 16.5 : 0;
  const rightRidge = x > 34 ? Math.pow(clamp((x - 34) / 38, 0, 1), 1.4) * 18.0 : 0;
  // Open central alpine valley vista behind cabin so player sees the 5-layer horizon massif!
  const valleyOpen = clamp((Math.abs(x) - 18) / 28, 0.14, 1.0);
  const rearRidge = z < -86 ? Math.pow(clamp((-86 - z) / 46, 0, 1), 1.35) * 20.0 * valleyOpen : 0;

  // Gentle organic meadow undulation outside the flight corridor
  const n = fbm2D(x * 0.038 + 4.1, z * 0.038 - 2.3, 101, 3);
  const ridgeWave = Math.sin(x * 0.055 + z * 0.03) * 0.9;
  const corridorFade = clamp((Math.abs(x) - 12) / 10, 0, 1);
  const clearingFade = clamp((distToCabin - 14) / 10, 0, 1);

  let h = (leftHill + rightRidge + rearRidge) * (0.68 + n * 0.65);
  h += (n - 0.45) * 2.6 * corridorFade * clearingFade + ridgeWave * corridorFade * clearingFade * 0.5;

  // Carve the creek bed on the right side
  const creek = distToPolylineXZ(x, z, L1_CREEK);
  const creekHalfW = lerp(3.4, 2.5, creek.t);
  if (creek.dist < creekHalfW + 3.2) {
    const bankT = clamp((creek.dist - creekHalfW) / 3.2, 0, 1);
    const bedY = -1.6;
    h = lerp(bedY, h, smoothstep(bankT));
  }

  // Keep cabin pad & flight corridor clean and level
  if (distToCabin < 14.5) {
    const padT = clamp((distToCabin - 10.5) / 4.0, 0, 1);
    h = lerp(0, h, smoothstep(padT));
  }
  if (Math.abs(x) < 14 && z <= 4 && z >= -74) {
    h = Math.min(h, 0.25);
  }
  return quantize(h, 0.5);
}

export function buildLevel01AlpineClearing(b: VoxelBuilder): void {
  // Base safety floor far below so no void ever shows through creek/seams
  b.add(0, -4.5, -90, 280, 2.0, 260, VoxelMat.SOIL_RICH, VOXEL_FLAG_STATIC_PROP);

  // 1. Stepped meadow & rolling hill heightfield (fine 1.75m cells in clearing, 3.5m on outer hills)
  const innerCell = 1.75;
  for (let z = 14; z >= -114; z -= innerCell) {
    for (let x = -56; x <= 56; x += innerCell) {
      const h = l1TerrainHeight(x, z);
      const creek = distToPolylineXZ(x, z, L1_CREEK);
      const path = distToPolylineXZ(x, z, L1_PATH);
      const n = noise2D(x * 0.14, z * 0.14, 707);

      // Creek water & wet stone bed
      if (creek.dist < 3.0 && z <= 8 && z >= -88) {
        b.add(x, -2.2, z, innerCell + 0.08, 1.4, innerCell + 0.08, VoxelMat.GRANITE_WET, VOXEL_FLAG_STATIC_PROP);
        const isDeep = creek.dist < 1.35;
        const isFoam = (Math.abs(z + 86) < 4.5 || Math.abs(z + 44) < 1.8 || Math.abs(z + 20) < 1.6) && n > 0.48;
        const wMat = isFoam ? VoxelMat.WATER_FOAM : isDeep ? VoxelMat.WATER_DEEP : VoxelMat.WATER_SHALLOW;
        b.add(x, -0.58, z, innerCell + 0.12, 0.42, innerCell + 0.12, wMat, VOXEL_FLAG_STATIC_PROP);
        continue;
      }

      const colH = Math.max(1.2, h + 3.5);
      const underMat: VoxelMatId = h > 13.0 ? VoxelMat.GRANITE_COOL : h > 4.5 ? VoxelMat.GRASS_DEEP : VoxelMat.SOIL_RICH;

      // Top cap material: pale earth path, wet bank, or varied lush meadow grass
      let topMat: VoxelMatId;
      if (path.dist < 1.85 + (n - 0.5) * 0.7 && z <= 3 && z >= -60) {
        topMat = n > 0.52 ? VoxelMat.PATH_PALE : VoxelMat.PATH_EARTH;
      } else if (creek.dist < 4.4 && h <= 0.5) {
        topMat = n > 0.5 ? VoxelMat.GRANITE_WET : VoxelMat.GRANITE_COOL;
      } else if (h > 17.5) {
        topMat = n > 0.55 ? VoxelMat.PINE_DARK : VoxelMat.GRASS_MOSS;
      } else if (n < 0.26) {
        topMat = VoxelMat.GRASS_DEEP;
      } else if (n < 0.56) {
        topMat = VoxelMat.GRASS;
      } else if (n < 0.80) {
        topMat = VoxelMat.GRASS_MOSS;
      } else {
        topMat = VoxelMat.GRASS_SUNLIT;
      }

      // Column body + crisp grass/earth cap
      b.add(x, h - colH * 0.5 - 0.25, z, innerCell + 0.06, colH, innerCell + 0.06, underMat, VOXEL_FLAG_STATIC_PROP);
      b.add(x, h - 0.18, z, innerCell + 0.08, 0.36, innerCell + 0.08, topMat, VOXEL_FLAG_STATIC_PROP);
    }
  }

  // Outer hillside extensions (left/right beyond ±56 and rear -114..-134)
  const outerCell = 4.0;
  for (let z = 12; z >= -132; z -= outerCell) {
    for (let x = -112; x <= 112; x += outerCell) {
      if (Math.abs(x) < 55 && z >= -113) continue;
      const h = l1TerrainHeight(x, z);
      const n = noise2D(x * 0.08, z * 0.08, 709);
      const colH = Math.max(2.0, h + 4.0);
      const topMat = n > 0.55 ? VoxelMat.PINE_MID : n > 0.25 ? VoxelMat.GRASS_DEEP : VoxelMat.PINE_DARK;
      b.add(x, h - colH * 0.5, z, outerCell + 0.12, colH, outerCell + 0.12, VoxelMat.GRASS_DEEP, VOXEL_FLAG_STATIC_PROP);
      b.add(x, h + 0.25, z, outerCell + 0.14, 0.65, outerCell + 0.14, topMat, VOXEL_FLAG_STATIC_PROP);
    }
  }

  // 2. 14m Multi-Ribbon Waterfall & Rocky Cliff on Right Rear (33, 0, -90)
  const wfX = 33;
  const wfZ = -90;
  for (let step = 0; step < 10; step++) {
    const sy = step * 1.65 + 0.8;
    const sw = 15 - step * 0.7;
    const rockMat: VoxelMatId = step % 3 === 0 ? VoxelMat.GRANITE_WET : step % 2 === 0 ? VoxelMat.GRANITE_COOL : VoxelMat.GRANITE_LIGHT;
    b.add(wfX + 1.5 + step * 0.35, sy, wfZ - 3.0 - step * 0.55, sw, 1.85, 8.5 - step * 0.3, rockMat, VOXEL_FLAG_STATIC_PROP);
    if (step % 2 === 1) {
      b.add(wfX + 1.2 + step * 0.35, sy + 1.0, wfZ - 2.8 - step * 0.55, sw * 0.9, 0.45, 7.0 - step * 0.25, VoxelMat.GRASS_MOSS, VOXEL_FLAG_STATIC_PROP);
    }
  }
  // 3 uneven water ribbons + projecting rocks + white foam plunge pool
  const ribbons = [-2.6, 0.2, 2.8];
  for (let r = 0; r < ribbons.length; r++) {
    const rx = wfX + ribbons[r];
    const rw = r === 1 ? 2.1 : 1.35;
    for (let k = 0; k < 11; k++) {
      const wy = 0.6 + k * 1.45;
      const wz = wfZ + 1.6 - k * 0.42;
      const mat = k < 2 || k === 5 ? VoxelMat.WATER_FOAM : VoxelMat.WATER_FALL;
      b.add(rx + (b.rand() - 0.5) * 0.25, wy, wz, rw, 1.65, 1.15, mat, VOXEL_FLAG_STATIC_PROP | VOXEL_FLAG_GLOW);
    }
  }
  // Plunge pool foam & wet bank boulders
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const fx = wfX + Math.cos(a) * (1.8 + b.rand() * 2.6);
    const fz = wfZ + 3.2 + Math.sin(a) * (1.4 + b.rand() * 2.2);
    b.add(fx, -0.32 + b.rand() * 0.45, fz, 1.2 + b.rand() * 0.8, 0.55, 1.2 + b.rand() * 0.8, VoxelMat.WATER_FOAM, VOXEL_FLAG_STATIC_PROP | VOXEL_FLAG_GLOW);
  }
  for (let i = 0; i < 26; i++) {
    const t = i / 25;
    const idx = Math.min(L1_CREEK.length - 2, Math.floor(t * (L1_CREEK.length - 1)));
    const u = t * (L1_CREEK.length - 1) - idx;
    const cx = lerp(L1_CREEK[idx][0], L1_CREEK[idx + 1][0], u);
    const cz = lerp(L1_CREEK[idx][1], L1_CREEK[idx + 1][1], u);
    const side = i % 2 === 0 ? -1 : 1;
    const bx = cx + side * (2.6 + b.rand() * 1.6);
    if (isFlightCorridorBlocked(bx, cz, 16.5, -75)) continue;
    addBoulder(b, bx, -0.5, cz, 0.55 + b.rand() * 0.75, VoxelMat.GRANITE_WET, VoxelMat.GRASS_MOSS);
  }

  // 3. Timber Footbridge crossing the creek at (27, -58)
  const brX = 32.5;
  const brZ = -58;
  for (let p = -4; p <= 4; p++) {
    const arch = Math.cos((p / 4) * Math.PI * 0.5) * 0.85;
    b.add(brX + p * 0.9, 0.2 + arch, brZ, 0.82, 0.26, 2.8, p % 2 === 0 ? VoxelMat.PLANKS : VoxelMat.TIMBER_WARM, VOXEL_FLAG_STATIC_PROP);
  }
  for (const rz of [-1.25, 1.25]) {
    for (const px of [-3.4, 0, 3.4]) {
      b.add(brX + px, 1.15, brZ + rz, 0.32, 1.6, 0.32, VoxelMat.TIMBER_DARK, VOXEL_FLAG_STATIC_PROP);
    }
    b.add(brX, 1.85, brZ + rz, 7.2, 0.24, 0.24, VoxelMat.TIMBER_WARM, VOXEL_FLAG_STATIC_PROP);
  }

  // 4. Dense Nordic Forest (Norway Spruce + Birch + Shrubs) on left hills, right ridge, rear forest
  for (let i = 0; i < 115; i++) {
    const zone = i % 3;
    let tx: number;
    let tz: number;
    if (zone === 0) {
      // Left rolling hills
      tx = -18.5 - b.rand() * 62;
      tz = 6 - b.rand() * 116;
    } else if (zone === 1) {
      // Right creek ridge & hills
      tx = 22 + b.rand() * 58;
      tz = 4 - b.rand() * 116;
    } else {
      // Rear forest ridge behind cabin
      tx = -68 + b.rand() * 136;
      tz = -84 - b.rand() * 38;
    }
    if (isFlightCorridorBlocked(tx, tz, 17.5, -78)) continue;
    const creek = distToPolylineXZ(tx, tz, L1_CREEK);
    if (creek.dist < 4.5) continue;
    if (Math.hypot(tx - wfX, tz - wfZ) < 11) continue;

    const ty = l1TerrainHeight(tx, tz);
    const h = 8.5 + b.rand() * 11.5;
    if (i % 5 === 0 && ty < 7) {
      addBirchTree(b, tx, ty, tz, 7.5 + b.rand() * 5.0);
    } else if (i % 4 === 1) {
      addScotsPineTree(b, tx, ty, tz, h * 1.08);
    } else {
      addSpruceTree(b, tx, ty, tz, h);
    }
  }

  // Foreground shrubs, boulders & wildflowers framing the tee clearing
  for (let i = 0; i < 42; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const sx = side * (14.5 + b.rand() * 14);
    const sz = 4 - b.rand() * 68;
    const creek = distToPolylineXZ(sx, sz, L1_CREEK);
    if (creek.dist < 3.6) continue;
    const sy = l1TerrainHeight(sx, sz);
    addShrub(b, sx, sy, sz, 0.8 + b.rand() * 0.9);
  }
  // Lush foreground wildflower clusters, fine voxel grass tufts & mossy pebbles (no flat golf mat!)
  for (let i = 0; i < 28; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const fx = side * (6.5 + b.rand() * 16);
    const fz = 5 - b.rand() * 48;
    if (distToPolylineXZ(fx, fz, L1_CREEK).dist < 3.6) continue;
    addWildflowerPatch(b, fx, l1TerrainHeight(fx, fz), fz, 6, 2.0);
  }
  for (let i = 0; i < 140; i++) {
    const gx = (b.rand() - 0.5) * 44;
    const gz = 6 - b.rand() * 54;
    if (Math.abs(gx) < 3.6 && gz > -6) continue; // keep tee clean
    if (distToPolylineXZ(gx, gz, L1_PATH).dist < 2.2) continue;
    if (distToPolylineXZ(gx, gz, L1_CREEK).dist < 3.4) continue;
    const gy = l1TerrainHeight(gx, gz);
    const isPebble = i % 7 === 0;
    if (isPebble) {
      b.add(gx, gy + 0.14, gz, 0.42, 0.26, 0.38, VoxelMat.GRANITE_COOL, VOXEL_FLAG_STATIC_PROP);
    } else {
      const mat = i % 3 === 0 ? VoxelMat.GRASS_SUNLIT : i % 2 === 0 ? VoxelMat.GRASS_MOSS : VoxelMat.GRASS_DEEP;
      b.add(gx, gy + 0.22, gz, 0.28, 0.44, 0.28, mat, VOXEL_FLAG_STATIC_PROP);
    }
  }

  // Split-rail timber fence & cozy hillside village huts (storytelling props!)
  for (let i = 0; i < 7; i++) {
    const fx = -16.5 - i * 2.2;
    const fz = -46 - i * 1.4;
    const fy = l1TerrainHeight(fx, fz);
    b.add(fx, fy + 0.65, fz, 0.28, 1.3, 0.28, VoxelMat.TIMBER_DARK, VOXEL_FLAG_STATIC_PROP);
    if (i < 6) {
      b.add(fx - 1.1, fy + 0.9, fz - 0.7, 2.4, 0.2, 0.2, VoxelMat.TIMBER_WARM, VOXEL_FLAG_STATIC_PROP);
      b.add(fx - 1.1, fy + 0.48, fz - 0.7, 2.4, 0.2, 0.2, VoxelMat.TIMBER_WARM, VOXEL_FLAG_STATIC_PROP);
    }
  }
  // Distant cozy village huts on the left hillside (non-destructible scenery)
  for (const [hx, hz, roof] of [
    [-34, -76, VoxelMat.SHINGLE_RED],
    [-44, -92, VoxelMat.BANNER_BLUE],
  ] as const) {
    const hy = l1TerrainHeight(hx, hz);
    b.add(hx, hy + 2.0, hz, 7.2, 4.0, 5.6, VoxelMat.TIMBER_WARM, VOXEL_FLAG_STATIC_PROP);
    b.add(hx, hy + 4.8, hz, 8.2, 1.4, 6.4, roof, VOXEL_FLAG_STATIC_PROP);
    b.add(hx, hy + 6.0, hz, 5.8, 1.2, 4.6, roof, VOXEL_FLAG_STATIC_PROP);
    b.add(hx, hy + 2.2, hz + 2.85, 1.4, 1.4, 0.2, VoxelMat.WINDOW_GLOW, VOXEL_FLAG_STATIC_PROP | VOXEL_FLAG_GLOW);
  }

  // 5. Enormous Multi-Layer Alpine Horizon Panorama (z = -155..-365, towering snow-capped massif!)
  addAtmosphericMountainLayer(b, {
    zCenter: -160,
    zSpread: 18,
    xSpan: 230,
    colWidth: 8.5,
    baseY: -4,
    minH: 26,
    maxH: 54,
    seed: 201,
    bodyMat: VoxelMat.PINE_DARK,
    upperMat: VoxelMat.MTN_NEAR_GREEN,
    ridgeFreq: 0.014,
  });
  addAtmosphericMountainLayer(b, {
    zCenter: -220,
    zSpread: 24,
    xSpan: 295,
    colWidth: 11.0,
    baseY: -6,
    minH: 52,
    maxH: 108,
    seed: 202,
    bodyMat: VoxelMat.SLATE_BLUE,
    upperMat: VoxelMat.MTN_MID_BLUE,
    capMat: VoxelMat.MTN_SNOW_WARM,
    capThreshold: 72,
    ridgeFreq: 0.011,
  });
  addAtmosphericMountainLayer(b, {
    zCenter: -295,
    zSpread: 28,
    xSpan: 360,
    colWidth: 14.0,
    baseY: -8,
    minH: 82,
    maxH: 162,
    seed: 203,
    bodyMat: VoxelMat.MTN_MID_BLUE,
    upperMat: VoxelMat.MTN_FAR_BLUE,
    capMat: VoxelMat.MTN_SNOW_WARM,
    capThreshold: 102,
    ridgeFreq: 0.009,
  });
  // Hero Snow-Capped Alpine Peak rising dramatically beyond the valley (left-of-center)
  for (let tier = 0; tier < 13; tier++) {
    const tf = tier / 12;
    const w = 110 * Math.pow(1 - tf, 0.85) + 10;
    const d = w * 0.56;
    const y = -4 + tier * 12.5 + 6;
    const mat = tier >= 8 ? VoxelMat.MTN_SNOW_WARM : tier >= 4 ? VoxelMat.MTN_MID_BLUE : VoxelMat.SLATE_BLUE;
    b.add(-48 + tier * 2.2, y, -325 - tier * 1.4, w, 13.0, d, mat, VOXEL_FLAG_STATIC_PROP);
  }

  // 6. Sunlit Cumulus Clouds & Tee Mat
  addVoxelClouds(b, 14, 58, 86, -65, -240, false);
  addDetailedTeeMat(b, VoxelMat.GRASS, VoxelMat.TIMBER_WARM);
}

export function buildLevel01TimberCabinTarget(b: VoxelBuilder): [number, number, number] {
  const D = VOXEL_FLAG_DESTRUCTIBLE;
  const cx = 0;
  const cz = -64;
  const bs = 0.85; // Fine architectural masonry/timber resolution!

  // 1. Stepped cobblestone foundation plinth with corner stone quoins (19 x 13 cells -> ~16m x 11m)
  for (let ix = -9; ix <= 9; ix++) {
    for (let iz = -6; iz <= 6; iz++) {
      const edge = Math.abs(ix) === 9 || Math.abs(iz) === 6;
      if (!edge) continue;
      const isCorner = Math.abs(ix) === 9 && Math.abs(iz) === 6;
      const mat = isCorner ? VoxelMat.GRANITE_LIGHT : (ix + iz) % 2 === 0 ? VoxelMat.COBBLE : VoxelMat.GRANITE_COOL;
      b.add(cx + ix * bs, 0.55, cz + iz * bs, bs * (isCorner ? 1.15 : 1.02), 1.15, bs * (isCorner ? 1.15 : 1.02), mat, D, "cabin");
    }
  }

  // 2. Ground & Upper Timber Log Courses with notched projecting log corners, framed windows & shutters
  for (let iy = 0; iy < 7; iy++) {
    const wy = 1.48 + iy * 0.72;
    for (let ix = -9; ix <= 9; ix++) {
      for (let iz = -6; iz <= 6; iz++) {
        const onX = Math.abs(ix) === 9;
        const onZ = Math.abs(iz) === 6;
        if (!onX && !onZ) continue;
        // Front arched doorway
        if (iz === 6 && Math.abs(ix) <= 1 && iy <= 3) continue;
        // Framed glowing multi-pane windows on front & sides
        const isFrontWin = iz === 6 && (Math.abs(ix) === 5 || Math.abs(ix) === 6) && (iy === 2 || iy === 3);
        const isShutter = iz === 6 && (Math.abs(ix) === 4 || Math.abs(ix) === 7) && (iy === 2 || iy === 3);
        const isSideWin = onX && Math.abs(iz) <= 1 && (iy === 2 || iy === 3);
        if (isFrontWin || isSideWin) {
          b.add(cx + ix * bs, wy, cz + iz * bs, bs * 0.92, 0.68, bs * 0.92, VoxelMat.WINDOW_GLOW, D | VOXEL_FLAG_GLOW, "cabin");
          continue;
        }
        if (isShutter) {
          b.add(cx + ix * bs, wy, cz + iz * bs + 0.12, bs * 0.95, 0.72, bs * 0.98, VoxelMat.SHINGLE_DARK, D, "cabin");
          continue;
        }
        const isCorner = onX && onZ;
        const logMat: VoxelMatId = isCorner
          ? VoxelMat.TIMBER_DARK
          : iy === 4
            ? VoxelMat.TIMBER_DARK
            : iy % 2 === 0
              ? VoxelMat.TIMBER_WARM
              : VoxelMat.PLANKS;
        const pad = isCorner ? 1.24 : 1.0;
        b.add(cx + ix * bs, wy, cz + iz * bs, bs * pad, 0.70, bs * pad, logMat, D, "cabin");
      }
    }
  }
  // White/cream window sills & flower boxes under front windows
  for (const wx of [-5.5 * bs, 5.5 * bs]) {
    b.add(cx + wx, 2.45, cz + 6.5 * bs, 2.1, 0.28, 0.55, VoxelMat.BIRCH_BARK, D, "cabin");
    b.add(cx + wx, 2.72, cz + 6.55 * bs, 1.8, 0.28, 0.42, VoxelMat.FLOWER_PINK, D, "cabin");
  }

  // 3. Covered Front Porch with wooden steps, timber pillars, railings & stacked firewood
  b.add(cx, 0.36, cz + 7.2, 13.8, 0.72, 3.0, VoxelMat.PLANKS, D, "cabin");
  b.add(cx, 0.18, cz + 8.9, 4.4, 0.36, 1.0, VoxelMat.TIMBER_WARM, D, "cabin");
  for (const px of [-6.0, -2.5, 2.5, 6.0]) {
    b.add(cx + px, 2.85, cz + 8.1, 0.48, 4.6, 0.48, VoxelMat.TIMBER_DARK, D, "cabin");
  }
  // Porch railing left & right
  for (const rx of [-4.25, 4.25]) {
    b.add(cx + rx, 1.55, cz + 8.1, 3.4, 0.24, 0.26, VoxelMat.TIMBER_WARM, D, "cabin");
    b.add(cx + rx, 1.05, cz + 8.1, 3.4, 0.22, 0.22, VoxelMat.TIMBER_DARK, D, "cabin");
  }
  // Porch timber eaves & shingle awning
  b.add(cx, 5.25, cz + 7.5, 14.4, 0.42, 3.4, VoxelMat.SHINGLE_RED, D, "cabin");
  b.add(cx, 4.95, cz + 8.2, 14.6, 0.28, 0.4, VoxelMat.TIMBER_DARK, D, "cabin");

  // 4. Deep Overhanging Stepped Pitched Red-Shingle Roof + Upper Gable Dormer Window!
  for (let r = 0; r < 7; r++) {
    const halfW = 10 - r;
    const ry = 6.55 + r * 0.76;
    for (let ix = -halfW; ix <= halfW; ix++) {
      for (let iz = -7; iz <= 7; iz++) {
        const isEdge = Math.abs(ix) === halfW || Math.abs(iz) === 7 || r === 6;
        if (!isEdge) continue;
        // Front gable timber wall inside the triangle
        const isFrontGable = iz === 7 && Math.abs(ix) < halfW && r < 6;
        if (isFrontGable) {
          const isAtticWin = Math.abs(ix) <= 1 && (r === 1 || r === 2);
          b.add(
            cx + ix * bs,
            ry,
            cz + 6 * bs,
            bs * 0.98,
            0.75,
            bs * 0.9,
            isAtticWin ? VoxelMat.WINDOW_GLOW : r % 2 === 0 ? VoxelMat.TIMBER_WARM : VoxelMat.PLANKS,
            D | (isAtticWin ? VOXEL_FLAG_GLOW : 0),
            "cabin",
          );
          continue;
        }
        const rMat: VoxelMatId =
          r === 6
            ? VoxelMat.TIMBER_DARK
            : Math.abs(iz) === 7
              ? VoxelMat.SHINGLE_DARK
              : (ix + iz + r) % 3 === 0
                ? VoxelMat.SHINGLE_DARK
                : (ix + iz) % 2 === 0
                  ? VoxelMat.SHINGLE_RED
                  : VoxelMat.BRICK_RED;
        b.add(cx + ix * bs, ry, cz + iz * bs, bs * 1.04, 0.78, bs * 1.04, rMat, D, "cabin");
      }
    }
  }

  // 5. Prominent Exposed Stone Chimney on front-right gable with masonry courses & warm smoke!
  for (let y = 0; y < 9; y++) {
    const chMat = y === 8 ? VoxelMat.GRANITE_LIGHT : y % 2 === 0 ? VoxelMat.COBBLE : VoxelMat.GRANITE_COOL;
    b.add(cx + 5.8, 6.2 + y * 0.85, cz + 1.8, y === 8 ? 2.0 : 1.65, 0.84, y === 8 ? 2.0 : 1.65, chMat, D, "cabin");
  }
  b.add(cx + 6.1, 14.4, cz + 1.8, 1.3, 1.0, 1.3, VoxelMat.SMOKE_WARM, VOXEL_FLAG_STATIC_PROP);
  b.add(cx + 6.9, 15.8, cz + 1.5, 1.9, 1.3, 1.7, VoxelMat.SMOKE_WARM, VOXEL_FLAG_STATIC_PROP);
  b.add(cx + 8.0, 17.5, cz + 1.2, 2.5, 1.5, 2.1, VoxelMat.SMOKE_WARM, VOXEL_FLAG_STATIC_PROP);

  // 6. Glowing TNT Powder Barrels & Wooden Crates on porch, doorway & flanking timber woodsheds
  const tntSpots: Array<[number, number, number]> = [
    [0, 1.5, cz + 6.4],
    [-1.4, 1.5, cz + 6.8],
    [1.4, 1.5, cz + 6.8],
    [0, 2.9, cz + 6.6],
    [0, 2.2, cz],
    [-3.5, 2.2, cz],
    [3.5, 2.2, cz],
  ];
  for (const [tx, ty, tz] of tntSpots) {
    b.add(tx, ty, tz, 1.35, 1.35, 1.35, ty > 2.4 ? VoxelMat.TNT_CORE : VoxelMat.TNT, D | VOXEL_FLAG_TNT | VOXEL_FLAG_GLOW, "cabin");
  }

  // Flanking timber woodsheds with pitched roofs, stacked firewood & TNT kegs
  for (const side of [-1, 1]) {
    const sx = side * 12.2;
    for (let ix = -1; ix <= 1; ix++) {
      for (let iy = 0; iy < 3; iy++) {
        const isTnt = ix === 0 && iy === 1;
        b.add(
          sx + ix * 1.25,
          0.75 + iy * 1.15,
          cz + 0.5,
          1.22,
          1.12,
          2.4,
          isTnt ? VoxelMat.TNT : iy === 0 ? VoxelMat.TIMBER_DARK : VoxelMat.TIMBER_WARM,
          D | (isTnt ? VOXEL_FLAG_TNT | VOXEL_FLAG_GLOW : 0),
          side < 0 ? "shed-l" : "shed-r",
        );
      }
    }
    b.add(sx, 4.1, cz + 0.5, 4.5, 0.55, 3.0, VoxelMat.SHINGLE_RED, D, side < 0 ? "shed-l" : "shed-r");
    b.add(sx, 4.65, cz + 0.5, 3.2, 0.5, 2.6, VoxelMat.SHINGLE_DARK, D, side < 0 ? "shed-l" : "shed-r");
  }

  return [0, 5.6, cz];
}

// ----------------------------------------------------------------------------
// LEVEL 8: VATTENFALLSDAMMEN — Monumental Granite Gorge, Reservoir & Rapids
// ----------------------------------------------------------------------------

const L8_RIVER: ReadonlyArray<readonly [number, number]> = [
  [0, -68],
  [2, -52],
  [7, -36],
  [12, -20],
  [16, -2],
  [19, 12],
];

function l8CanyonHalfWidth(z: number): number {
  if (z >= -35) return lerp(40, 30, clamp(-z / 35, 0, 1));
  if (z >= -72) return lerp(30, 23, clamp((-35 - z) / 37, 0, 1));
  if (z >= -120) return lerp(23, 36, clamp((-72 - z) / 48, 0, 1));
  return lerp(36, 52, clamp((-120 - z) / 50, 0, 1));
}

function l8TerrainHeight(x: number, z: number): number {
  const halfW = l8CanyonHalfWidth(z);
  const absX = Math.abs(x);
  const n = fbm2D(x * 0.045 + 9.2, z * 0.045 - 3.7, 801, 3);

  // Inside canyon floor
  if (absX < halfW) {
    // Upper reservoir basin behind dam (z < -72)
    if (z < -72) return 14.5;
    // Downstream valley floor with carved river bed
    const river = distToPolylineXZ(x, z, L8_RIVER);
    const riverHalfW = z < -54 ? 14.5 : 8.5;
    if (z > -12 && absX < 12) return 0; // tee terrace
    if (river.dist < riverHalfW) return -2.2;
    const bankT = clamp((river.dist - riverHalfW) / 6.0, 0, 1);
    return quantize(lerp(-2.0, 0.8 + (n - 0.5) * 1.4, smoothstep(bankT)), 0.5);
  }

  // Steep terraced granite canyon walls rising 28-58m
  const wallD = absX - halfW;
  const wallRise = Math.pow(clamp(wallD / 42, 0, 1), 0.92) * (36 + n * 24);
  const strata = Math.sin(wallD * 0.28 + z * 0.06) * 2.2;
  return quantize(2.5 + wallRise + strata, 1.0);
}

export function buildLevel08GraniteGorgeWorld(b: VoxelBuilder): void {
  b.add(0, -5.5, -100, 290, 2.0, 280, VoxelMat.GRANITE_WET, VOXEL_FLAG_STATIC_PROP);

  // 1. Downstream canyon floor, wet granite banks, rushing river & terraced canyon walls
  const cell = 2.2;
  for (let z = 14; z >= -126; z -= cell) {
    for (let x = -72; x <= 72; x += cell) {
      const h = l8TerrainHeight(x, z);
      const n = noise2D(x * 0.13, z * 0.13, 808);

      // Upper deep-teal reservoir behind the dam (z <= -72)
      if (z <= -72 && Math.abs(x) < l8CanyonHalfWidth(z) + 1.5) {
        const resMat = n > 0.72 ? VoxelMat.WATER : VoxelMat.WATER_DEEP;
        b.add(x, 16.4, z, cell + 0.12, 1.4, cell + 0.12, resMat, VOXEL_FLAG_STATIC_PROP);
        continue;
      }

      // Downstream plunge pool & rapids river (z > -66)
      if (z > -66 && h <= -1.8) {
        const isPlunge = z < -52 && Math.abs(x) < 16;
        const isCascade = (Math.abs(z + 44) < 2.2 || Math.abs(z + 28) < 2.2) && n > 0.35;
        const wMat: VoxelMatId =
          isPlunge && n > 0.42
            ? VoxelMat.WATER_FOAM
            : isCascade
              ? VoxelMat.WATER_FOAM
              : n > 0.52
                ? VoxelMat.WATER_SHALLOW
                : VoxelMat.WATER_DEEP;
        b.add(x, -1.6, z, cell + 0.12, 0.7, cell + 0.12, wMat, VOXEL_FLAG_STATIC_PROP);
        continue;
      }

      const colH = Math.max(1.5, h + 4.0);
      // 5-tone granite distribution on canyon cliffs + moss ledges + wet lower rock
      let bodyMat: VoxelMatId;
      let topMat: VoxelMatId;
      if (h < 1.5) {
        bodyMat = VoxelMat.GRANITE_WET;
        topMat = n > 0.6 ? VoxelMat.GRASS_MOSS : n > 0.3 ? VoxelMat.GRANITE_COOL : VoxelMat.GRANITE_WET;
      } else {
        bodyMat =
          n < 0.25
            ? VoxelMat.SLATE_BLUE
            : n < 0.58
              ? VoxelMat.GRANITE_COOL
              : n < 0.84
                ? VoxelMat.GRANITE_LIGHT
                : VoxelMat.GRANITE_WET;
        topMat = n > 0.58 ? VoxelMat.GRASS_MOSS : n > 0.35 ? VoxelMat.PINE_DARK : VoxelMat.GRANITE_LIGHT;
      }
      b.add(x, h - colH * 0.5 - 0.25, z, cell + 0.08, colH, cell + 0.08, bodyMat, VOXEL_FLAG_STATIC_PROP);
      b.add(x, h - 0.18, z, cell + 0.1, 0.42, cell + 0.1, topMat, VOXEL_FLAG_STATIC_PROP);
    }
  }

  // 2. Submerged river boulders with white foam wakes & canyon talus rocks
  for (let i = 0; i < 32; i++) {
    const t = 0.1 + (i / 31) * 0.82;
    const idx = Math.min(L8_RIVER.length - 2, Math.floor(t * (L8_RIVER.length - 1)));
    const u = t * (L8_RIVER.length - 1) - idx;
    const rx = lerp(L8_RIVER[idx][0], L8_RIVER[idx + 1][0], u) + (b.rand() - 0.5) * 14;
    const rz = lerp(L8_RIVER[idx][1], L8_RIVER[idx + 1][1], u);
    if (rz > -10 && Math.abs(rx) < 10) continue;
    const rad = 0.7 + b.rand() * 1.1;
    addBoulder(b, rx, -1.7, rz, rad, VoxelMat.GRANITE_WET, VoxelMat.GRANITE_COOL);
    b.add(rx, -1.18, rz + rad * 1.0, rad * 1.35, 0.32, rad * 1.1, VoxelMat.WATER_FOAM, VOXEL_FLAG_STATIC_PROP | VOXEL_FLAG_GLOW);
  }

  // 3. Dense Spruce Forests perched on canyon shelves & rims (110 trees)
  for (let i = 0; i < 110; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const tz = 6 - b.rand() * 124;
    const halfW = l8CanyonHalfWidth(tz);
    const tx = side * (halfW + 1.5 + b.rand() * 38);
    const ty = l8TerrainHeight(tx, tz);
    if (ty < 1.5) continue;
    const h = 7.5 + b.rand() * 11.0;
    addSpruceTree(b, tx, ty, tz, h);
  }

  // Foreground pines & wet granite boulders framing the tee
  for (const [fx, fz, fh] of [
    [-20, -6, 11],
    [-24, -18, 13],
    [22, -8, 10],
    [26, -22, 12],
    [-19, -32, 11],
  ] as const) {
    addSpruceTree(b, fx, Math.max(0, l8TerrainHeight(fx, fz)), fz, fh);
  }

  // 4. Monumental Snow-Dusted Alpine Gorge Horizon behind the reservoir (z = -165..-360!)
  addAtmosphericMountainLayer(b, {
    zCenter: -170,
    zSpread: 22,
    xSpan: 240,
    colWidth: 9.5,
    baseY: 2,
    minH: 36,
    maxH: 78,
    seed: 811,
    bodyMat: VoxelMat.SLATE_BLUE,
    upperMat: VoxelMat.MTN_MID_BLUE,
    capMat: VoxelMat.MTN_SNOW_WARM,
    capThreshold: 54,
    ridgeFreq: 0.014,
  });
  addAtmosphericMountainLayer(b, {
    zCenter: -245,
    zSpread: 28,
    xSpan: 320,
    colWidth: 12.5,
    baseY: -4,
    minH: 64,
    maxH: 138,
    seed: 812,
    bodyMat: VoxelMat.MTN_MID_BLUE,
    upperMat: VoxelMat.MTN_FAR_BLUE,
    capMat: VoxelMat.MTN_SNOW_WARM,
    capThreshold: 84,
    ridgeFreq: 0.010,
  });
  addAtmosphericMountainLayer(b, {
    zCenter: -325,
    zSpread: 30,
    xSpan: 390,
    colWidth: 15.0,
    baseY: -8,
    minH: 92,
    maxH: 175,
    seed: 813,
    bodyMat: VoxelMat.MTN_FAR_BLUE,
    upperMat: VoxelMat.MTN_FAR_BLUE,
    capMat: VoxelMat.MTN_SNOW_WARM,
    capThreshold: 112,
    ridgeFreq: 0.008,
  });
  // Foreground mossy rocks & grass tufts along tee granite terrace
  for (let i = 0; i < 65; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const fx = side * (6.5 + b.rand() * 22);
    const fz = 6 - b.rand() * 44;
    const fy = l8TerrainHeight(fx, fz);
    if (fy < -1.0) continue;
    if (i % 3 === 0) addBoulder(b, fx, fy, fz, 0.45 + b.rand() * 0.65, VoxelMat.GRANITE_COOL, VoxelMat.GRASS_MOSS);
    else b.add(fx, fy + 0.24, fz, 0.32, 0.48, 0.32, VoxelMat.GRASS_MOSS, VOXEL_FLAG_STATIC_PROP);
  }

  addVoxelClouds(b, 14, 62, 90, -70, -245, false);
  addDetailedTeeMat(b, VoxelMat.GRASS_MOSS, VoxelMat.GRANITE_LIGHT);
}

export function buildLevel08DamTarget(b: VoxelBuilder): [number, number, number] {
  const D = VOXEL_FLAG_DESTRUCTIBLE;
  const cz = -68;

  // 1. Tapered, shallow-curved masonry gravity dam (span x=-24..+24, height y=-1..18.5)
  const courses = 13;
  const ch = 1.45;
  for (let row = 0; row < courses; row++) {
    const y = -0.5 + row * ch;
    const isSeam = row === 4 || row === 8;
    const taperZ = row * 0.16; // thicker at base, tapered toward crest
    const stagger = (row % 2) * 0.9;

    for (let bx = -22; bx <= 22; bx += 2.0) {
      const x = bx + stagger * 0.5;
      // Shallow upstream bow curve
      const bow = (x * x) / (24 * 24) * 2.2;
      const z = cz - taperZ + bow;

      // 3 Spillway openings near the top (x = -12, 0, +12)
      const inSpill =
        row >= 9 &&
        (Math.abs(x + 12) < 2.2 || Math.abs(x) < 3.0 || Math.abs(x - 12) < 2.2);
      if (inSpill) continue;

      // High-visibility TNT breach charges across the lower-mid dam face
      const isTnt =
        (row === 3 || row === 6) &&
        (Math.abs(x) < 1.5 || Math.abs(Math.abs(x) - 8) < 1.5 || Math.abs(Math.abs(x) - 16) < 1.5);

      const nBlock = noise2D(x * 0.22 + row * 1.7, row * 0.55, 888);
      const mat: VoxelMatId = isTnt
        ? row === 3
          ? VoxelMat.TNT_CORE
          : VoxelMat.TNT
        : isSeam
          ? VoxelMat.SLATE_BLUE
          : row === courses - 1
            ? VoxelMat.SANDSTONE_WARM
            : row <= 1 && nBlock < 0.45
              ? VoxelMat.GRANITE_WET
              : nBlock < 0.34
                ? VoxelMat.GRANITE_COOL
                : nBlock < 0.72
                  ? VoxelMat.STONE
                  : VoxelMat.GRANITE_LIGHT;

      const depth = 4.2 - row * 0.16;
      b.add(
        x,
        y,
        z,
        1.96,
        ch * 0.96,
        depth,
        mat,
        D | (isTnt ? VOXEL_FLAG_TNT | VOXEL_FLAG_GLOW : 0),
        "dam",
      );
    }
  }

  // 2. Six projecting stepped masonry buttresses along the downstream face
  for (const bx of [-18, -10, -4.5, 4.5, 10, 18]) {
    const bow = (bx * bx) / (24 * 24) * 2.2;
    for (let row = 0; row < 11; row++) {
      const proj = 2.8 - row * 0.18;
      b.add(
        bx,
        -0.4 + row * 1.45,
        cz + bow + 2.0 + proj * 0.5,
        2.1,
        1.42,
        proj,
        row % 3 === 0 ? VoxelMat.GRANITE_WET : VoxelMat.GRANITE_COOL,
        D,
        "dam",
      );
    }
  }

  // 3. Three dramatic cascading waterfalls pouring through the spillways into foam plunge pool
  for (const [sx, sw] of [
    [-12, 3.8],
    [0, 5.2],
    [12, 3.8],
  ] as const) {
    const bow = (sx * sx) / (24 * 24) * 2.2;
    for (let k = 0; k < 12; k++) {
      const wy = -0.8 + k * 1.5;
      const wz = cz + bow + 3.2 - k * 0.18;
      const mat = k < 2 || k === 11 ? VoxelMat.WATER_FOAM : VoxelMat.WATER_FALL;
      b.add(sx, wy, wz, sw, 1.65, 1.15, mat, VOXEL_FLAG_STATIC_PROP | VOXEL_FLAG_GLOW);
    }
    // White plunge mist at spillway foot
    b.add(sx, -0.6, cz + bow + 4.4, sw * 1.45, 1.5, 2.8, VoxelMat.WATER_FOAM, VOXEL_FLAG_STATIC_PROP | VOXEL_FLAG_GLOW);
  }

  // 4. Twin stone control towers flanking the dam crest + timber crane gantry
  for (const side of [-1, 1]) {
    const tx = side * 17.5;
    for (let iy = 0; iy < 6; iy++) {
      const y = 18.8 + iy * 1.4;
      const isWin = iy === 3;
      const mat = iy === 5 ? VoxelMat.SHINGLE_DARK : isWin ? VoxelMat.WINDOW_GLOW : VoxelMat.GRANITE_LIGHT;
      b.add(
        tx,
        y,
        cz + 0.5,
        iy === 5 ? 5.6 : 4.6,
        1.35,
        iy === 5 ? 5.6 : 4.6,
        mat,
        D | (isWin ? VOXEL_FLAG_GLOW : 0),
        side < 0 ? "dam-l" : "dam-r",
      );
    }
    // TNT cap beacon on tower
    b.add(tx, 27.2, cz + 0.5, 2.2, 1.8, 2.2, VoxelMat.TNT, D | VOXEL_FLAG_TNT | VOXEL_FLAG_GLOW, side < 0 ? "dam-l" : "dam-r");
  }
  // Timber crane arm anchored directly into the right control tower
  b.add(14.0, 23.6, cz + 0.5, 5.2, 0.75, 0.75, VoxelMat.TIMBER_WARM, D, "dam-r");
  b.add(12.2, 22.1, cz + 0.5, 0.55, 2.8, 0.55, VoxelMat.TIMBER_DARK, D, "dam-r");

  // Dark iron sluice gate headers above each spillway + warm crest lantern posts
  for (const [sx, swGate] of [[-12, 4.4], [0, 5.8], [12, 4.4]] as const) {
    const bow = (sx * sx) / (24 * 24) * 2.2;
    b.add(sx, 15.8, cz + bow + 1.2, swGate + 1.4, 1.15, 2.2, VoxelMat.METAL_DARK, D, "dam");
  }
  for (const lx of [-15, -6, 6, 15]) {
    const bow = (lx * lx) / (24 * 24) * 2.2;
    b.add(lx, 19.6, cz + bow + 1.4, 0.45, 2.2, 0.45, VoxelMat.METAL_DARK, D, "dam");
    b.add(lx, 20.9, cz + bow + 1.4, 0.72, 0.72, 0.72, VoxelMat.WINDOW_GLOW, D | VOXEL_FLAG_GLOW, "dam");
  }
  return [0, 8.5, cz];
}

// ----------------------------------------------------------------------------
// LEVEL 13: VULKANBASEN — Sunlit Volcanic Caldera, Basalt Columns & Lava Rivers
// ----------------------------------------------------------------------------

const L13_LAVA_LEFT: ReadonlyArray<readonly [number, number]> = [
  [-46, -110],
  [-34, -88],
  [-40, -68],
  [-24, -50],
  [-30, -32],
  [-20, -10],
];

const L13_LAVA_RIGHT: ReadonlyArray<readonly [number, number]> = [
  [48, -108],
  [33, -84],
  [38, -62],
  [23, -44],
  [29, -24],
  [20, -6],
];

const L13_LAVA_CROSS: ReadonlyArray<readonly [number, number]> = [
  [-25, -48],
  [0, -45],
  [24, -44],
];

function l13TerrainHeight(x: number, z: number): number {
  // Open sunlit tee & central causeway corridor
  if (z > -12 && Math.abs(x) < 13) return 0;

  // Elliptical terraced caldera rim centered at (0, -72)
  const dx = x / 64;
  const dz = (z + 72) / 76;
  const r = Math.hypot(dx, dz);
  const angle = Math.atan2(z + 72, x);
  const n = fbm2D(x * 0.04 + 3.1, z * 0.04 - 5.4, 1301, 3);

  // Open front sector facing the tee (angle near +PI/2) so sunlight pours in!
  const frontAngleDiff = Math.abs(angle - Math.PI * 0.5);
  const frontOpen = clamp((frontAngleDiff - 0.52) / 0.45, 0, 1);

  // Three dramatic breaches in the caldera ring
  const breach =
    Math.abs(angle + Math.PI * 0.5) < 0.16 ||
    Math.abs(angle + Math.PI * 0.18) < 0.12 ||
    Math.abs(angle + Math.PI * 0.82) < 0.12
      ? 0.42
      : 1.0;

  let h = (n - 0.45) * 2.2;
  if (r > 0.68) {
    const rimT = clamp((r - 0.68) / 0.58, 0, 1);
    h += Math.pow(rimT, 1.15) * (34 + n * 24) * frontOpen * breach;
  }

  // Carve branching lava river channels
  const dL = distToPolylineXZ(x, z, L13_LAVA_LEFT).dist;
  const dR = distToPolylineXZ(x, z, L13_LAVA_RIGHT).dist;
  const dC = distToPolylineXZ(x, z, L13_LAVA_CROSS).dist;
  const lavaD = Math.min(dL, dR, dC + 1.2);
  if (lavaD < 4.5 && z < -4) {
    return -2.2;
  }

  // Keep fortress plateau & causeway corridor clear
  if (Math.hypot(x, z + 74) < 20) return Math.min(h, 0.25);
  if (Math.abs(x) < 13 && z <= 4 && z >= -68) return Math.min(h, 0.0);

  return quantize(h, 1.0);
}

function addBasaltColumnCluster(b: VoxelBuilder, cx: number, baseY: number, cz: number, count: number, maxH: number): void {
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + b.rand() * 0.5;
    const dist = i === 0 ? 0 : 1.1 + b.rand() * 3.4;
    const colW = 0.85 + b.rand() * 0.65;
    const colH = Math.max(2.0, maxH * (1 - dist / 6.5) * (0.6 + b.rand() * 0.5));
    const px = cx + Math.cos(a) * dist;
    const pz = cz + Math.sin(a) * dist;
    const bodyMat = i % 2 === 0 ? VoxelMat.BASALT : VoxelMat.BASALT_LIGHT;
    b.add(px, baseY + colH * 0.5, pz, colW, colH, colW, bodyMat, VOXEL_FLAG_STATIC_PROP);
    // Brighter sunlit upper cap so columns read crisply on a projector
    b.add(px, baseY + colH + 0.18, pz, colW * 0.94, 0.36, colW * 0.94, VoxelMat.BASALT_CAP, VOXEL_FLAG_STATIC_PROP);
  }
}

export function buildLevel13VolcanicCalderaWorld(b: VoxelBuilder): void {
  b.add(0, -5.0, -95, 290, 2.0, 280, VoxelMat.BASALT, VOXEL_FLAG_STATIC_PROP);

  // 1. Terraced sunlit ash & violet-grey basalt caldera floor/walls + molten lava rivers
  const cell = 2.4;
  for (let z = 14; z >= -130; z -= cell) {
    for (let x = -76; x <= 76; x += cell) {
      const h = l13TerrainHeight(x, z);
      const n = noise2D(x * 0.14, z * 0.14, 1313);

      // Molten lava channel: dark cooling crust edges + orange core + sparse hot yellow streaks
      if (h <= -1.9 && z < -4) {
        const dL = distToPolylineXZ(x, z, L13_LAVA_LEFT).dist;
        const dR = distToPolylineXZ(x, z, L13_LAVA_RIGHT).dist;
        const dC = distToPolylineXZ(x, z, L13_LAVA_CROSS).dist;
        const d = Math.min(dL, dR, dC + 1.0);
        let lMat: VoxelMatId;
        let glow = VOXEL_FLAG_GLOW;
        if (d > 3.1 || (n > 0.72 && d > 1.8)) {
          lMat = VoxelMat.LAVA_CRUST;
          glow = 0;
        } else if (d < 1.1 && n > 0.76) {
          lMat = VoxelMat.LAVA_STREAK;
        } else if (d < 1.9 && n > 0.42) {
          lMat = VoxelMat.LAVA_HOT;
        } else {
          lMat = VoxelMat.LAVA;
        }
        b.add(x, -1.75, z, cell + 0.12, 0.7, cell + 0.12, lMat, VOXEL_FLAG_STATIC_PROP | glow);
        continue;
      }

      const colH = Math.max(1.5, h + 4.0);
      const bodyMat: VoxelMatId =
        h > 14
          ? n > 0.5
            ? VoxelMat.BASALT
            : VoxelMat.BASALT_LIGHT
          : n > 0.55
            ? VoxelMat.ASH_STONE
            : VoxelMat.BASALT;
      const topMat: VoxelMatId =
        h < 1.5
          ? n > 0.52
            ? VoxelMat.ASH_LIGHT
            : VoxelMat.ASH_STONE
          : n > 0.65
            ? VoxelMat.BASALT_CAP
            : VoxelMat.BASALT_LIGHT;

      b.add(x, h - colH * 0.5 - 0.25, z, cell + 0.08, colH, cell + 0.08, bodyMat, VOXEL_FLAG_STATIC_PROP);
      b.add(x, h - 0.18, z, cell + 0.1, 0.42, cell + 0.1, topMat, VOXEL_FLAG_STATIC_PROP);
    }
  }

  // 2. Sunlit Ash-Grey Stone Causeway from tee to fortress (z=-10..-60) arching over cross-lava
  for (let z = -10; z >= -60; z -= 2.4) {
    const isBridgeArch = z <= -40 && z >= -50;
    for (let x = -4.8; x <= 4.8; x += 2.4) {
      const mat = (Math.round(x) + Math.round(z)) % 2 === 0 ? VoxelMat.ASH_LIGHT : VoxelMat.ASH_STONE;
      b.add(x, -0.18, z, 2.34, 0.48, 2.34, mat, VOXEL_FLAG_STATIC_PROP);
    }
    // Flush curb stones along causeway edges
    for (const sx of [-5.8, 5.8]) {
      b.add(sx, -0.05, z, 0.65, 0.62, 2.2, VoxelMat.BASALT_CAP, VOXEL_FLAG_STATIC_PROP);
    }
    // Support piers flanking the lava arch
    if (!isBridgeArch && Math.abs(z + 45) < 9) {
      for (const sx of [-4.2, 4.2]) {
        b.add(sx, -1.6, z, 1.8, 2.6, 1.8, VoxelMat.BASALT, VOXEL_FLAG_STATIC_PROP);
      }
    }
  }

  // Monumental stone braziers outside the flight corridor (|x| = 17.5)
  for (const bz of [-22, -40, -56]) {
    for (const side of [-1, 1]) {
      const bx = side * 17.5;
      b.add(bx, 1.6, bz, 2.2, 3.2, 2.2, VoxelMat.BASALT_LIGHT, VOXEL_FLAG_STATIC_PROP);
      b.add(bx, 3.5, bz, 2.8, 0.7, 2.8, VoxelMat.BASALT_CAP, VOXEL_FLAG_STATIC_PROP);
      b.add(bx, 4.3, bz, 1.6, 1.1, 1.6, VoxelMat.LAVA_HOT, VOXEL_FLAG_STATIC_PROP | VOXEL_FLAG_GLOW);
    }
  }

  // 3. 26 Stepped Basalt Column Clusters framing the caldera slopes
  for (let i = 0; i < 26; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const cz = -8 - (i / 26) * 105;
    const cx = side * (22 + b.rand() * 42);
    if (isFlightCorridorBlocked(cx, cz, 18.5, -88)) continue;
    const by = Math.max(-0.5, l13TerrainHeight(cx, cz));
    addBasaltColumnCluster(b, cx, by, cz, 6 + (i % 5), 5.5 + b.rand() * 11.5);
  }

  // 4. Two Glowing Cliffside Lava Falls carved into dark basalt channels on the caldera walls
  for (const [lx, lz] of [
    [-44, -96],
    [46, -92],
  ] as const) {
    const sign = lx < 0 ? -1 : 1;
    for (let k = 0; k < 10; k++) {
      const wy = -0.5 + k * 1.9;
      const px = lx + sign * k * 0.45;
      const pz = lz - k * 0.35;
      // Dark rock backing chute so the lava fall flows OUT of the cliff, never floating
      b.add(px + sign * 1.2, wy, pz - 1.1, 5.4, 2.2, 2.8, VoxelMat.BASALT, VOXEL_FLAG_STATIC_PROP);
      const mat = k % 3 === 0 ? VoxelMat.LAVA_HOT : VoxelMat.LAVA;
      b.add(px, wy, pz + 0.25, 2.6, 2.05, 1.1, mat, VOXEL_FLAG_STATIC_PROP | VOXEL_FLAG_GLOW);
    }
  }

  // 5. Distant Volcanic Ridge & Offset Smoking Summit (x = 36, z = -184)
  addAtmosphericMountainLayer(b, {
    zCenter: -165,
    zSpread: 22,
    xSpan: 220,
    colWidth: 9.5,
    baseY: -4,
    minH: 20,
    maxH: 58,
    seed: 1320,
    bodyMat: VoxelMat.MTN_VOLC_FAR,
    upperMat: VoxelMat.MTN_VOLC_PEAK,
    ridgeFreq: 0.015,
  });
  // Far volcanic mountain range receding to the horizon (z = -245..-335)
  addAtmosphericMountainLayer(b, {
    zCenter: -245,
    zSpread: 26,
    xSpan: 340,
    colWidth: 13.0,
    baseY: -6,
    minH: 45,
    maxH: 108,
    seed: 1321,
    bodyMat: VoxelMat.MTN_VOLC_FAR,
    upperMat: VoxelMat.MTN_VOLC_PEAK,
    ridgeFreq: 0.011,
  });
  // IMMENSE Active Volcano towering above the caldera (height 168m, glowing lava veins down its slopes!)
  const vx = 48;
  const vz = -240;
  for (let tier = 0; tier < 16; tier++) {
    const tf = tier / 15;
    const tw = 148 * Math.pow(1 - tf, 0.82) + 18;
    const ty = -4 + tier * 10.6 + 5.3;
    const mat = tier > 12 ? VoxelMat.LAVA_CRUST : tier > 6 ? VoxelMat.MTN_VOLC_PEAK : VoxelMat.MTN_VOLC_FAR;
    b.add(vx, ty, vz, tw, 11.2, tw * 0.68, mat, VOXEL_FLAG_STATIC_PROP);
    // Glowing lava fissure snaking down the volcano flank
    if (tier >= 2 && tier <= 14) {
      const fx = vx - tw * 0.18 + Math.sin(tier * 0.7) * 5.0;
      const fz = vz + tw * 0.35;
      b.add(fx, ty, fz, 3.6, 10.8, 2.2, tier > 10 ? VoxelMat.LAVA_HOT : VoxelMat.LAVA, VOXEL_FLAG_STATIC_PROP | VOXEL_FLAG_GLOW);
    }
  }
  // Glowing volcanic crater & billowing sunlit ash plume
  b.add(vx, 166, vz, 22, 4.5, 16, VoxelMat.LAVA_HOT, VOXEL_FLAG_STATIC_PROP | VOXEL_FLAG_GLOW);
  for (let p = 0; p < 8; p++) {
    const s = 12 + p * 5.4;
    b.add(vx + p * 14, 174 + p * 7.2, vz - p * 4, s * 1.5, s * 0.65, s, p < 2 ? VoxelMat.SMOKE_WARM : VoxelMat.CLOUD_TOP, VOXEL_FLAG_STATIC_PROP);
  }
  // Foreground volcanic rubble, basalt shards & glowing lava grates along causeway curbs
  for (let i = 0; i < 48; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const rx = side * (6.4 + b.rand() * 12);
    const rz = 5 - b.rand() * 54;
    const ry = Math.max(-0.2, l13TerrainHeight(rx, rz));
    if (ry < -1.0) continue;
    b.add(rx, ry + 0.28, rz, 0.55 + b.rand() * 0.75, 0.45 + b.rand() * 0.55, 0.55 + b.rand() * 0.75, i % 3 === 0 ? VoxelMat.BASALT_CAP : VoxelMat.BASALT, VOXEL_FLAG_STATIC_PROP);
  }
  for (const gz of [-18, -32, -52]) {
    for (const side of [-1, 1]) {
      b.add(side * 4.4, -0.02, gz, 1.3, 0.24, 2.2, VoxelMat.LAVA_HOT, VOXEL_FLAG_STATIC_PROP | VOXEL_FLAG_GLOW);
    }
  }

  addVoxelClouds(b, 10, 68, 96, -80, -230, true);
  addDetailedTeeMat(b, VoxelMat.ASH_STONE, VoxelMat.BASALT_CAP);
}

export function buildLevel13ObsidianBaseTarget(b: VoxelBuilder): [number, number, number] {
  const D = VOXEL_FLAG_DESTRUCTIBLE;

  // 1. Monumental coursed basalt & obsidian curtain wall with vertical buttresses & arched magma gate (z = -66)
  for (let row = 0; row < 6; row++) {
    const y = 0.85 + row * 1.45;
    for (let ix = -9; ix <= 9; ix++) {
      // Stepped battlements on top row
      if (row === 5 && Math.abs(ix) % 2 === 1) continue;
      // Arched gatehouse opening in center
      const isGate = (Math.abs(ix) <= 1 && row <= 2) || (ix === 0 && row === 3);
      if (isGate) {
        if (row === 0 && ix === 0) {
          b.add(0, 1.4, -66, 2.4, 2.4, 2.4, VoxelMat.TNT_CORE, D | VOXEL_FLAG_TNT | VOXEL_FLAG_GLOW, "bunker");
        }
        continue;
      }
      const isButtress = Math.abs(ix) === 2 || Math.abs(ix) === 6 || Math.abs(ix) === 9;
      const isTnt = row === 2 && (Math.abs(ix) === 4 || Math.abs(ix) === 7);
      const isSlit = row === 3 && Math.abs(ix) === 4;
      const mat: VoxelMatId = isTnt
        ? VoxelMat.TNT
        : isSlit
          ? VoxelMat.LAVA_HOT
          : row === 5
            ? VoxelMat.BASALT_CAP
            : isButtress
              ? VoxelMat.BASALT_LIGHT
              : row === 0
                ? VoxelMat.BASALT
                : VoxelMat.OBSIDIAN;
      const depth = isButtress ? 3.2 : 2.2;
      b.add(
        ix * 1.55,
        y,
        -66 + (isButtress ? 0.45 : 0),
        1.52,
        1.42,
        depth,
        mat,
        D | (isTnt ? VOXEL_FLAG_TNT | VOXEL_FLAG_GLOW : isSlit ? VOXEL_FLAG_GLOW : 0),
        "bunker",
      );
    }
  }

  // 2. Twin fortified obsidian bastion towers with vertical ribs & glowing arrow-slits (x = +-14.5, z = -76)
  for (const side of [-1, 1]) {
    const tx = side * 14.5;
    const tz = -76;
    for (let row = 0; row < 10; row++) {
      const y = 0.85 + row * 1.55;
      const w = row < 2 ? 7.6 : row === 9 ? 7.2 : 6.0;
      const bodyMat: VoxelMatId = row === 0 || row === 1 ? VoxelMat.BASALT : row === 9 ? VoxelMat.BASALT_CAP : VoxelMat.OBSIDIAN;
      b.add(tx, y, tz, w, 1.52, w, bodyMat, D, "bunker");
      // Vertical sunlit corner ribs so tower silhouettes read like real stone architecture
      if (row >= 2 && row <= 8) {
        for (const cx of [-1, 1]) {
          b.add(tx + cx * (w * 0.48), y, tz + w * 0.46, 1.0, 1.52, 1.0, VoxelMat.BASALT_LIGHT, D, "bunker");
        }
      }
      // Glowing vertical magma slit window on front face
      if (row === 5 || row === 6) {
        b.add(tx, y, tz + w * 0.52, 1.1, 1.48, 0.45, VoxelMat.LAVA_HOT, D | VOXEL_FLAG_GLOW, "bunker");
      }
      // Embedded TNT charge halfway up
      if (row === 3) {
        b.add(tx, y, tz + w * 0.52, 1.8, 1.5, 0.8, VoxelMat.TNT, D | VOXEL_FLAG_TNT | VOXEL_FLAG_GLOW, "bunker");
      }
    }
    // Crenellated corner merlons + glowing rooftop brazier
    for (const mx of [-2.8, 0, 2.8]) {
      b.add(tx + mx, 16.6, tz + 2.8, 1.35, 1.4, 1.35, VoxelMat.BASALT_CAP, D, "bunker");
    }
    b.add(tx, 16.9, tz, 2.4, 1.4, 2.4, VoxelMat.LAVA_HOT, D | VOXEL_FLAG_GLOW, "bunker");
  }

  // 3. Towering central obsidian citadel keep (x = 0, z = -82, height 23m)
  for (let row = 0; row < 12; row++) {
    const y = 0.9 + row * 1.7;
    const w = row < 3 ? 11.4 : row < 8 ? 9.2 : 7.2;
    const mat: VoxelMatId = row < 2 ? VoxelMat.BASALT : row === 11 ? VoxelMat.BASALT_CAP : VoxelMat.OBSIDIAN;
    b.add(0, y, -82, w, 1.66, w * 0.86, mat, D, "core");
    // Stepped vertical pilasters on front face
    for (const px of [-w * 0.44, -w * 0.18, w * 0.18, w * 0.44]) {
      b.add(px, y, -82 + w * 0.44, 0.95, 1.66, 0.85, VoxelMat.BASALT_LIGHT, D, "core");
    }
    // Glowing magma forge core windows & TNT weak points
    if (row === 4 || row === 5 || row === 8) {
      b.add(0, y, -82 + w * 0.46, 1.7, 1.55, 0.7, row === 5 ? VoxelMat.TNT_CORE : VoxelMat.LAVA_HOT, D | (row === 5 ? VOXEL_FLAG_TNT : 0) | VOXEL_FLAG_GLOW, "core");
    }
    if (row === 6) {
      for (const sx of [-2.8, 2.8]) {
        b.add(sx, y, -82 + w * 0.46, 1.7, 1.55, 0.8, VoxelMat.TNT, D | VOXEL_FLAG_TNT | VOXEL_FLAG_GLOW, "core");
      }
    }
  }
  // Crown battlements & central magma spire
  for (const mx of [-3.0, 0, 3.0]) {
    b.add(mx, 21.8, -82 + 2.8, 1.35, 1.6, 1.35, VoxelMat.BASALT_CAP, D, "core");
  }
  b.add(0, 22.8, -82, 3.6, 2.4, 3.6, VoxelMat.TNT_CORE, D | VOXEL_FLAG_TNT | VOXEL_FLAG_GLOW, "core");

  return [0, 9.5, -75];
}
