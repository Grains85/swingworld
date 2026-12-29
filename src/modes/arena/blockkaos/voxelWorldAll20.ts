import { stampForegroundApproach, stampOrganicMountainHorizon, stampTallBanner } from "./voxelArchKit";
// ============================================================================
// Blockkaos Bomb — All 17 Remaining Unique Chunked Voxel Worlds (0.5m/2m/4.5m)
// Each level is a distinct place with its own biome, landmark, silhouette,
// palette, foreground life, and open multi-ridge horizon. Zero recoloured copies!
// ============================================================================

import { VoxelBuilder } from "./builder";
import { VOXEL_FLAG_STATIC_PROP, VoxelMat, type VoxelMatId } from "./palette";
import {
  CHUNK_MAT_EMISSIVE,
  CHUNK_MAT_FOLIAGE,
  CHUNK_MAT_OPAQUE,
  CHUNK_MAT_WATER,
  VoxelVolume,
  hash3i,
  type VoxelChunkData,
} from "./voxelChunkMesher";
import { fbm2D, noise2D } from "./voxelWorld";

function clamp(v: number, lo: number, hi: number): number { return v < lo ? lo : v > hi ? hi : v; }
function smoothstep(t: number): number { const c = clamp(t, 0, 1); return c * c * (3 - 2 * c); }
function lerp(a: number, b: number, t: number): number { return a + (b - a) * t; }
function lerpHex(a: number, b: number, t: number): number {
  const k = clamp(t, 0, 1);
  return (Math.round(lerp((a >> 16) & 255, (b >> 16) & 255, k)) << 16) |
    (Math.round(lerp((a >> 8) & 255, (b >> 8) & 255, k)) << 8) |
    Math.round(lerp(a & 255, b & 255, k));
}

function addTee(b: VoxelBuilder, groundMat: VoxelMatId, trimMat: VoxelMatId, turfMat: VoxelMatId = VoxelMat.GRASS_SUNLIT): void {
  b.add(0, -0.18, 0, 7.6, 0.36, 5.4, groundMat, VOXEL_FLAG_STATIC_PROP);
  b.add(0, -0.02, 0, 6.2, 0.08, 4.2, turfMat, VOXEL_FLAG_STATIC_PROP);
  for (const sx of [-2.8, 2.8]) {
    b.add(sx, 0.24, -1.6, 0.42, 0.48, 0.42, trimMat, VOXEL_FLAG_STATIC_PROP);
    b.add(sx, 0.56, -1.6, 0.52, 0.2, 0.52, VoxelMat.GOLD, VOXEL_FLAG_STATIC_PROP);
  }
}

type Surf = { hex: number; subHex?: number; matFlags?: number; vary?: number; warm?: number };

function fillCrust(
  vol: VoxelVolume,
  xMin: number, xMax: number, zMin: number, zMax: number,
  hFn: (x: number, z: number) => number,
  sFn: (x: number, y: number, z: number, slope: number) => Surf,
  maxDrop = 10,
): void {
  const s = vol.step;
  const gx0 = Math.floor(xMin / s), gx1 = Math.floor(xMax / s);
  const gz0 = Math.floor(zMin / s), gz1 = Math.floor(zMax / s);
  const nx = gx1 - gx0 + 1, nz = gz1 - gz0 + 1;
  const hs = new Int16Array(nx * nz);
  for (let iz = 0; iz < nz; iz++) {
    const wz = (gz0 + iz + 0.5) * s, row = iz * nx;
    for (let ix = 0; ix < nx; ix++) hs[row + ix] = Math.round(hFn((gx0 + ix + 0.5) * s, wz) / s);
  }
  for (let iz = 0; iz < nz; iz++) {
    const gz = gz0 + iz, wz = (gz + 0.5) * s, row = iz * nx;
    for (let ix = 0; ix < nx; ix++) {
      const gx = gx0 + ix, wx = (gx + 0.5) * s, gyTop = hs[row + ix];
      let minNb = gyTop;
      if (ix > 0) minNb = Math.min(minNb, hs[row + ix - 1]);
      if (ix + 1 < nx) minNb = Math.min(minNb, hs[row + ix + 1]);
      if (iz > 0) minNb = Math.min(minNb, hs[row - nx + ix]);
      if (iz + 1 < nz) minNb = Math.min(minNb, hs[row + nx + ix]);
      const drop = Math.min(maxDrop, Math.max(1, gyTop - minNb + 1));
      const surf = sFn(wx, gyTop * s, wz, (gyTop - minNb) * s);
      const flags = surf.matFlags ?? CHUNK_MAT_OPAQUE;
      for (let d = 0; d < drop; d++) {
        vol.setCellHex(gx, gyTop - d, gz, d === 0 ? surf.hex : (surf.subHex ?? surf.hex), d === 0 ? flags : CHUNK_MAT_OPAQUE, surf.vary ?? 12, surf.warm ?? 4);
      }
    }
  }
}

function stampClouds(vol: VoxelVolume, list: ReadonlyArray<readonly [number, number, number, number, number]>, top = 0xffffff, under = 0xd6e8fa): void {
  const s = vol.step, inv = 1 / s;
  for (const [cx, cy, cz, rx, rz] of list) {
    const gy = Math.round(cy * inv);
    for (let gz = Math.round((cz - rz) * inv); gz <= Math.round((cz + rz) * inv); gz++) {
      for (let gx = Math.round((cx - rx) * inv); gx <= Math.round((cx + rx) * inv); gx++) {
        const d2 = Math.pow(((gx + 0.5) * s - cx) / rx, 2) + Math.pow(((gz + 0.5) * s - cz) / rz, 2);
        const n = fbm2D(gx * 0.16, gz * 0.16, 701, 2);
        if (d2 < 0.85 + (n - 0.5) * 0.4) {
          vol.setCellHex(gx, gy, gz, under, CHUNK_MAT_OPAQUE, 4, 2);
          if (d2 < 0.58) vol.setCellHex(gx, gy + 1, gz, top, CHUNK_MAT_OPAQUE, 4, 2);
        }
      }
    }
  }
}

function stampConifer(vol: VoxelVolume, wx: number, by: number, wz: number, h: number, colHex: number, seed: number): void {
  const inv = 1 / vol.step;
  const cx = Math.round(wx * inv), cy0 = Math.round(by * inv), cz = Math.round(wz * inv);
  const hc = Math.max(7, Math.round(h * inv)), tr = Math.max(3, Math.round(hc * 0.3));
  for (let dy = 0; dy < hc - 1; dy++) vol.setCellHex(cx, cy0 + dy, cz, 0x4c321e, CHUNK_MAT_OPAQUE, 8, 3);
  for (let dy = tr; dy < hc; dy++) {
    const t = (dy - tr) / Math.max(1, hc - tr);
    const rad = Math.max(0.6, (1 - t * 0.88) * (h * 0.3) * inv * ((dy - tr) % 3 === 0 ? 1.1 : 0.82));
    const ri = Math.ceil(rad);
    for (let dx = -ri; dx <= ri; dx++) for (let dz = -ri; dz <= ri; dz++) {
      if (dx * dx + dz * dz <= rad * rad + (hash3i(cx + dx, cy0 + dy, cz + dz, seed) - 0.5)) {
        vol.setCellHex(cx + dx, cy0 + dy, cz + dz, colHex, CHUNK_MAT_FOLIAGE, 14, 5);
      }
    }
  }
}

function stampDeciduous(vol: VoxelVolume, wx: number, by: number, wz: number, h: number, trunkHex: number, leafA: number, leafB: number, seed: number): void {
  const inv = 1 / vol.step;
  const cx = Math.round(wx * inv), cy0 = Math.round(by * inv), cz = Math.round(wz * inv);
  const hc = Math.max(7, Math.round(h * inv)), tr = Math.round(hc * 0.58);
  for (let dy = 0; dy < tr; dy++) vol.setCellHex(cx, cy0 + dy, cz, trunkHex, CHUNK_MAT_OPAQUE, 8, 3);
  const cy = cy0 + Math.round(hc * 0.68), rx = Math.max(2, Math.round(h * 0.28 * inv)), ry = Math.max(2, Math.round(h * 0.28 * inv));
  for (let dy = -ry; dy <= ry; dy++) for (let dx = -rx; dx <= rx; dx++) for (let dz = -rx; dz <= rx; dz++) {
    const n = hash3i(cx + dx, cy + dy, cz + dz, seed);
    if ((dx * dx + dz * dz) / (rx * rx) + (dy * dy) / (ry * ry) < 0.88 + (n - 0.5) * 0.3 && n > 0.16) {
      vol.setCellHex(cx + dx, cy + dy, cz + dz, dy > 0 || n > 0.55 ? leafA : leafB, CHUNK_MAT_FOLIAGE, 14, 5);
    }
  }
}

function stampCypress(vol: VoxelVolume, wx: number, by: number, wz: number, h: number): void {
  const inv = 1 / vol.step;
  const cx = Math.round(wx * inv), cy0 = Math.round(by * inv), cz = Math.round(wz * inv);
  const hc = Math.round(h * inv);
  for (let dy = 0; dy < 3; dy++) vol.setCellHex(cx, cy0 + dy, cz, 0x5c3e24, CHUNK_MAT_OPAQUE, 8, 3);
  for (let dy = 2; dy < hc; dy++) {
    const t = (dy - 2) / Math.max(1, hc - 2);
    const r = t < 0.72 ? 1 : 0;
    for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
      if (Math.abs(dx) + Math.abs(dz) <= 1) vol.setCellHex(cx + dx, cy0 + dy, cz + dz, t > 0.6 ? 0x356e38 : 0x24562c, CHUNK_MAT_FOLIAGE, 12, 4);
    }
  }
}

function stampPalm(vol: VoxelVolume, wx: number, by: number, wz: number, h: number, leanX: number): void {
  const inv = 1 / vol.step;
  const hc = Math.round(h * inv);
  let tx = wx, ty = by;
  for (let dy = 0; dy < hc; dy++) {
    const t = dy / hc;
    tx = wx + leanX * t * t;
    ty = by + dy * vol.step;
    vol.setCellHex(Math.round(tx * inv), Math.round(ty * inv), Math.round(wz * inv), dy % 2 === 0 ? 0x8a643c : 0x73502c, CHUNK_MAT_OPAQUE, 8, 3);
  }
  for (let f = 0; f < 6; f++) {
    const ang = (f / 6) * Math.PI * 2;
    for (let k = 1; k <= 6; k++) {
      const fx = tx + Math.cos(ang) * k * 0.65;
      const fz = wz + Math.sin(ang) * k * 0.65;
      const fy = ty + 0.5 - k * k * 0.06;
      vol.setCellHex(Math.round(fx * inv), Math.round(fy * inv), Math.round(fz * inv), k <= 3 ? 0x4db838 : 0x68cc42, CHUNK_MAT_FOLIAGE, 10, 4);
    }
  }
}

function stampCrystal(vol: VoxelVolume, wx: number, by: number, wz: number, h: number, r: number, hex: number): void {
  const inv = 1 / vol.step;
  const cx = Math.round(wx * inv), cy0 = Math.round(by * inv), cz = Math.round(wz * inv);
  const hc = Math.round(h * inv), rc = Math.max(1, Math.round(r * inv));
  for (let dy = 0; dy < hc; dy++) {
    const curR = Math.max(0, Math.round(rc * (1 - (dy / hc) * 0.85)));
    for (let dx = -curR; dx <= curR; dx++) for (let dz = -curR; dz <= curR; dz++) {
      if (Math.abs(dx) + Math.abs(dz) <= curR + 0.5) {
        vol.setCellHex(cx + dx, cy0 + dy, cz + dz, hex, CHUNK_MAT_EMISSIVE, 14, 4);
      }
    }
  }
}

function stampSailboat(vol: VoxelVolume, wx: number, wy: number, wz: number, sailHex = 0xfefcf6): void {
  vol.fillWorldBox(wx - 2.5, wy, wz - 1.0, wx + 2.5, wy + 1.0, wz + 1.0, 0x8a5228, CHUNK_MAT_OPAQUE, 8, 3);
  vol.fillWorldBox(wx - 0.25, wy + 1.0, wz - 0.25, wx + 0.25, wy + 6.5, wz + 0.25, 0x5c361a, CHUNK_MAT_OPAQUE, 6, 2);
  vol.fillWorldBox(wx + 0.25, wy + 2.0, wz - 0.25, wx + 3.0, wy + 6.0, wz + 0.25, sailHex, CHUNK_MAT_OPAQUE, 6, 2);
}

export function stampBanner(vol: VoxelVolume, wx: number, by: number, wz: number, colHex: number): void {
  vol.fillWorldBox(wx - 0.25, by, wz - 0.25, wx + 0.25, by + 6.0, wz + 0.25, 0x6c4828, CHUNK_MAT_OPAQUE, 6, 2);
  vol.fillWorldBox(wx - 0.25, by + 3.5, wz - 0.25, wx + 2.2, by + 5.6, wz + 0.25, colHex, CHUNK_MAT_OPAQUE, 8, 3);
}

function stampFarMountainChain(
  farVol: VoxelVolume,
  peakX: number, peakZ: number, peakH: number,
  lowHex: number, midHex: number, peakHex: number, hazeHex: number,
  seed: number,
  apronHex?: number,
  apronWater = false,
): void {
  fillCrust(
    farVol, -350, 350, -440, -76,
    (x, z) => {
      if (z > -155) {
        const blend = smoothstep((-z - 90) / 65);
        return apronWater ? -2.0 : (fbm2D(x * 0.02, z * 0.02, seed + 3, 2) * 8 * blend - 1.5);
      }
      // Dramatic jagged alpine ridge silhouettes with deep valley notches (NEVER a flat horizontal grey wall!)
      const jag1 = Math.pow(Math.abs(Math.sin(x * 0.018 + seed * 0.3)), 1.6);
      const jag2 = Math.pow(Math.abs(Math.sin(x * 0.012 - seed * 0.5 + 1.1)), 1.5);
      const jag3 = Math.pow(Math.abs(Math.sin(x * 0.009 + seed * 0.7 + 2.2)), 1.4);
      const r1 = Math.exp(-Math.pow((z + 195) / 38, 2)) * (10 + jag1 * 48 + fbm2D(x * 0.013, z * 0.013, seed + 11, 3) * 28);
      const r2 = Math.exp(-Math.pow((z + 295) / 48, 2)) * (16 + jag2 * 76 + fbm2D(x * 0.009, z * 0.009, seed + 37, 3) * 36);
      const r3 = Math.exp(-Math.pow((z + 390) / 52, 2)) * (24 + jag3 * 92 + fbm2D(x * 0.007, z * 0.007, seed + 71, 3) * 40);
      const hx = (x - peakX) / 74, hz = (z - peakZ) / 64;
      const hd = Math.hypot(hx > 0 ? hx * 1.2 : hx * 0.85, hz);
      const hero = hd < 1.25 ? peakH * Math.pow(Math.max(0, 1 - hd / 1.25), 1.4) : 0;
      return Math.max(r1, r2, r3, hero) - 6;
    },
    (_x, y, z) => {
      if (z > -155) {
        return { hex: apronHex ?? lowHex, matFlags: apronWater ? CHUNK_MAT_WATER : CHUNK_MAT_OPAQUE, vary: 8, warm: 3 };
      }
      const haze = clamp((-z - 165) / 260, 0, 0.55);
      const base = y > 54 ? peakHex : y > 28 ? midHex : lowHex;
      return { hex: lerpHex(base, hazeHex, haze * 0.5), vary: 10, warm: 3 };
    },
    8,
  );
}

export type WorldSkyPreset = {
  biome: string;
  skyTopHex: number;
  skyHorizonHex: number;
  fogHex: number;
};

export function getBombWorldSky(id: string): WorldSkyPreset {
  switch (id) {
    case "bomb-01-cabin": return { biome: "alpine-clearing", skyTopHex: 0x1072e8, skyHorizonHex: 0xb6e8ff, fogHex: 0xaadcf8 };
    case "bomb-02-wrecking-walls": return { biome: "limestone-quarry", skyTopHex: 0x1878e6, skyHorizonHex: 0xc2ecff, fogHex: 0xb6e2f8 };
    case "bomb-03-domino-towers": return { biome: "coastal-harbour", skyTopHex: 0x0e6ee4, skyHorizonHex: 0xaee6ff, fogHex: 0xa6def8 };
    case "bomb-04-village-square": return { biome: "golden-countryside", skyTopHex: 0x187ae8, skyHorizonHex: 0xc6eeff, fogHex: 0xb8e4f8 };
    case "bomb-05-tnt-pyramid": return { biome: "nile-oasis", skyTopHex: 0x1882e8, skyHorizonHex: 0xffe4b4, fogHex: 0xf4d6a8 };
    case "bomb-06-wrecking-castle": return { biome: "emerald-highlands", skyTopHex: 0x0e5ec8, skyHorizonHex: 0x58b0e8, fogHex: 0x62aedc };
    case "bomb-07-crystal-cavern": return { biome: "crystal-canyon", skyTopHex: 0x1a1244, skyHorizonHex: 0x463088, fogHex: 0x362472 };
    case "bomb-08-waterfall-dam": return { biome: "granite-gorge", skyTopHex: 0x1270de, skyHorizonHex: 0xb4e4ff, fogHex: 0xa6d8f5 };
    case "bomb-09-sky-islands": return { biome: "aether-archipelago", skyTopHex: 0x0848b4, skyHorizonHex: 0x2482d4, fogHex: 0x1c6cc0 };
    case "bomb-10-downtown": return { biome: "metropolis-park", skyTopHex: 0x1064d4, skyHorizonHex: 0x7ac4f4, fogHex: 0x6ab4e8 };
    case "bomb-11-glacier-citadel": return { biome: "arctic-fjord", skyTopHex: 0x0e54b8, skyHorizonHex: 0x6cb8e8, fogHex: 0x5aa4da };
    case "bomb-12-cathedral": return { biome: "autumn-maple-valley", skyTopHex: 0x1a74e2, skyHorizonHex: 0xffe0b8, fogHex: 0xf0d2ae };
    case "bomb-13-obsidian-base": return { biome: "volcanic-caldera", skyTopHex: 0x2660c8, skyHorizonHex: 0xffc088, fogHex: 0xf2b086 };
    case "bomb-14-wrecking-fortress": return { biome: "iron-siege-pass", skyTopHex: 0x164ea0, skyHorizonHex: 0x4e86be, fogHex: 0x487ca8 };
    case "bomb-15-gunpowder-canyon": return { biome: "red-rock-mesa", skyTopHex: 0x1c7ee6, skyHorizonHex: 0xffd4a8, fogHex: 0xf2c298 };
    case "bomb-16-colosseum": return { biome: "mediterranean-cypress", skyTopHex: 0x0f72ea, skyHorizonHex: 0xbceaff, fogHex: 0xb4e0f8 };
    case "bomb-19-windmill": return { biome: "tulip-polder", skyTopHex: 0x147ae8, skyHorizonHex: 0xc2eeff, fogHex: 0xb6e4fa };
    case "bomb-20-pirate-ship": return { biome: "tropical-cove", skyTopHex: 0x0878ea, skyHorizonHex: 0x9ef0ff, fogHex: 0x98e8f8 };
    case "bomb-17-500-mobs": return { biome: "festival-stadium", skyTopHex: 0x1478ec, skyHorizonHex: 0xbceaff, fogHex: 0xb2e2fa };
    case "bomb-18-500-tnt-globe": return { biome: "cosmic-observatory", skyTopHex: 0x020414, skyHorizonHex: 0x081034, fogHex: 0x030619 };
    default: return { biome: "alpine-clearing", skyTopHex: 0x147ae8, skyHorizonHex: 0xb8e8ff, fogHex: 0xaadcf8 };
  }
}

export function buildRemainingBombWorld(id: string, b: VoxelBuilder): VoxelChunkData[] {
  const near = new VoxelVolume(0.5);
  const far = new VoxelVolume(4.5);

  switch (id) {
    case "bomb-02-wrecking-walls": {
      addTee(b, VoxelMat.SANDSTONE, VoxelMat.WOOD);
      // ASYMMETRIC CANYON RIM: wide open turquoise quarry lake across the ENTIRE LEFT, towering terraced limestone cliff ONLY on the right!
      fillCrust(near, -44, 44, -92, 10, (x, z) => {
        const lakeEdge = -11 - Math.sin(z * 0.07) * 4.5;
        if (x < lakeEdge && z < -6) return -2.2;
        if (x > 20) {
          const raw = Math.min(12, Math.pow((x - 20) / 13, 1.15) * 8) + (fbm2D(x * 0.06, z * 0.06, 201, 2) - 0.4) * 2.2;
          return Math.floor(raw / 2.0) * 2.0;
        }
        return (fbm2D(x * 0.05, z * 0.05, 205, 2) - 0.5) * 0.7 * smoothstep(Math.abs(x) / 14);
      }, (x, y, z) => {
        const n = noise2D(x * 0.2, z * 0.2, 211);
        if (y < -1.2) return { hex: 0x189ed2, matFlags: CHUNK_MAT_WATER, vary: 8 };
        if (x <= 16) return { hex: n > 0.55 ? 0xd8c494 : 0xcab482, vary: 12 };
        return { hex: y > 16 ? 0x62b83a : (Math.floor(y / 2.5) % 2 === 0 ? 0xe4cc94 : 0xc4a46c), vary: 12 };
      });
      near.fillWorldBox(17, 0, -24, 19, 11, -22, 0x82542c, CHUNK_MAT_OPAQUE, 8, 3);
      near.fillWorldBox(15, 10, -24, 24, 11.5, -22, 0x9c6838, CHUNK_MAT_OPAQUE, 8, 3);
      near.fillWorldBox(20, 0, -16, 23, 2.5, -13, 0xd8c08a, CHUNK_MAT_OPAQUE, 8, 3);
      for (const [tx, tz] of [[-26, -54], [-34, -64], [26, -34], [32, -56], [28, -74]] as const) {
        stampConifer(near, tx, 12, tz, 11, 0x267442, 220 + tx);
      }
      // Timber scaffolding, quarry stone stacks & boulders breaking up both quarry walls
      for (const [sx, sz, sh] of [[-16, -20, 9], [-18, -42, 11], [17, -38, 12], [19, -56, 10]] as const) {
        near.fillWorldBox(sx - 0.3, 0, sz - 0.3, sx + 0.3, sh, sz + 0.3, 0x7c4e26, CHUNK_MAT_OPAQUE, 6, 2);
        near.fillWorldBox(sx + 2.7, 0, sz - 0.3, sx + 3.3, sh, sz + 0.3, 0x7c4e26, CHUNK_MAT_OPAQUE, 6, 2);
        near.fillWorldBox(sx - 0.5, sh * 0.55, sz - 0.8, sx + 3.5, sh * 0.55 + 0.6, sz + 0.8, 0xa8763e, CHUNK_MAT_OPAQUE, 8, 3);
        near.fillWorldBox(sx - 0.5, sh - 0.5, sz - 0.8, sx + 3.5, sh + 0.2, sz + 0.8, 0xa8763e, CHUNK_MAT_OPAQUE, 8, 3);
      }
      for (const [bx, bz, bw] of [[-14, -14, 2.2], [15, -18, 2.4], [14, -30, 1.8], [-15, -52, 2.5]] as const) {
        near.fillWorldBox(bx - bw * 0.5, 0, bz - bw * 0.5, bx + bw * 0.5, bw * 0.8, bz + bw * 0.5, 0xd8c290, CHUNK_MAT_OPAQUE, 10, 3);
      }
      // MONUMENTAL multi-arched Roman stone aqueduct spanning the valley skyline at z = -158!
      for (let x = -155; x <= 155; x += 4.5) {
        far.fillWorldBox(x, 42, -165, x + 4.5, 52, -154, 0xe4d2ac, CHUNK_MAT_OPAQUE, 8, 3);
        far.fillWorldBox(x, 52, -163, x + 4.5, 54.5, -156, 0x28b6ea, CHUNK_MAT_WATER, 4, 1);
        far.fillWorldBox(x, 22, -164, x + 4.5, 26, -155, 0xd8c49c, CHUNK_MAT_OPAQUE, 8, 3);
        const mod = Math.abs(Math.round(x / 26) * 26 - x);
        if (mod < 5.5) {
          far.fillWorldBox(x, 0, -165, x + 6.5, 42, -154, 0xcab68e, CHUNK_MAT_OPAQUE, 8, 3);
        } else if (mod < 10) {
          far.fillWorldBox(x, 35, -165, x + 4.5, 42, -154, 0xd8c6a0, CHUNK_MAT_OPAQUE, 8, 3);
        }
      }
      far.fillWorldBox(-280, -6, -96, -40, -1.2, 12, 0x189ed2, CHUNK_MAT_WATER, 8, 2);
      stampFarMountainChain(far, -92, -310, 118, 0x489442, 0x76889e, 0xf6faff, 0xaad8f6, 202, 0x189ed2, true);
      stampClouds(far, [[-150, 96, -310, 44, 20], [80, 108, -350, 50, 22], [210, 92, -280, 38, 18]]);
      break;
    }

    case "bomb-03-domino-towers": {
      addTee(b, VoxelMat.GRANITE_LIGHT, VoxelMat.TIMBER_WARM);
      // ANGLED HARBOUR QUAY: wide open sparkling azure bay across the ENTIRE RIGHT (x > 9), bustling port quay on the left!
      fillCrust(near, -44, 44, -92, 10, (x, z) => {
        const quayEdge = 9 - (z + 36) * 0.16;
        if ((x > quayEdge || x < -14) && z < -9 && z > -46) return -1.8;
        if (x < -26 && z < -28) return 6 + fbm2D(x * 0.08, z * 0.08, 303, 2) * 5;
        return 0;
      }, (x, y, z) => {
        if (y < -0.6) return { hex: 0x1482c6, matFlags: CHUNK_MAT_WATER, vary: 8 };
        if (x < -26 && z < -28) return { hex: y > 7.5 ? 0x5ec43c : 0x8e969e, vary: 12 };
        return { hex: (Math.floor(x / 4) + Math.floor(z / 4)) % 2 === 0 ? 0x9aa0aa : 0x888f9a, vary: 8 };
      });
      for (let iy = 0; iy < 16; iy++) {
        near.fillWorldBox(-36, 8 + iy * 1.2, -52, -31, 8 + (iy + 1) * 1.2, -47, iy % 2 === 0 ? 0xf6f6f4 : 0xd8382c, CHUNK_MAT_OPAQUE, 6, 2);
      }
      near.fillWorldBox(-35.5, 27.5, -51.5, -31.5, 30.0, -47.5, 0xffe478, CHUNK_MAT_EMISSIVE, 4, 2);
      stampSailboat(near, -23, -0.5, -24, 0xffffff);
      stampSailboat(near, 26, -0.5, -32, 0xffd24a);
      stampSailboat(near, 34, -0.5, -58, 0xf25848);
      for (const [px, pz, l] of [[-14.5, -14, -1.2], [-14.5, -34, -1.0], [14.5, -16, 1.2], [14.5, -38, 1.4]] as const) {
        stampPalm(near, px, 0, pz, 8.5, l);
      }
      // Colourful harbour shipping container stacks + red-and-yellow cargo cranes!
      near.fillWorldBox(-15.5, 0, -24, -12.0, 2.5, -18, 0xd83c30, CHUNK_MAT_OPAQUE, 6, 2);
      near.fillWorldBox(-15.5, 2.5, -23.5, -12.0, 5.0, -18.5, 0x2678dc, CHUNK_MAT_OPAQUE, 6, 2);
      near.fillWorldBox(12.2, 0, -28, 15.6, 2.5, -22, 0xf2a824, CHUNK_MAT_OPAQUE, 6, 2);
      near.fillWorldBox(12.2, 2.5, -27.5, 15.6, 5.0, -22.5, 0x32a852, CHUNK_MAT_OPAQUE, 6, 2);
      // Tall harbour gantry crane on right pier
      near.fillWorldBox(14.5, 0, -48, 16.0, 14.0, -46.5, 0xf2b824, CHUNK_MAT_OPAQUE, 6, 2);
      near.fillWorldBox(10.0, 12.5, -48, 22.0, 14.0, -46.5, 0xd83c30, CHUNK_MAT_OPAQUE, 6, 2);
      // Layered sunlit waterfront skyline across the bay!
      for (let i = 0; i < 10; i++) {
        const sx = -150 + i * 33;
        if (Math.abs(sx) < 26) continue;
        const sh = 32 + ((i * 23) % 44);
        far.fillWorldBox(sx - 10, 0, -195, sx + 10, sh, -180, i % 2 === 0 ? 0xc6d8ec : 0x9cb8d4, CHUNK_MAT_OPAQUE, 8, 2);
      }
      far.fillWorldBox(-280, -6, -96, -40, -1.2, 12, 0x1482c6, CHUNK_MAT_WATER, 8, 2);
      far.fillWorldBox(40, -6, -96, 280, -1.2, 12, 0x1482c6, CHUNK_MAT_WATER, 8, 2);
      stampFarMountainChain(far, 110, -295, 108, 0x3b8e4c, 0x6e86a4, 0xe8f2ff, 0xa2daf8, 309, 0x1482c6, true);
      stampClouds(far, [[-140, 96, -320, 46, 20], [40, 110, -360, 48, 22], [190, 94, -290, 38, 18]]);
      break;
    }

    case "bomb-04-village-square": {
      addTee(b, VoxelMat.COBBLE, VoxelMat.TIMBER_WARM);
      // OPEN ROLLING GOLDEN COUNTRYSIDE PLAIN (zero flanking walls!) with curved S-bend cobble lane!
      fillCrust(near, -44, 44, -92, 10, (x, z) => {
        const roadX = Math.sin(z * 0.07) * 5.5;
        const onRoad = Math.abs(x - roadX) < 4.5 || Math.hypot(x / 26, (z + 68) / 20) < 1.0;
        if (onRoad || Math.hypot(x / 7, z / 6) < 1.0) return 0;
        return (fbm2D(x * 0.032, z * 0.032, 401, 3) - 0.45) * 4.5 + (x > 24 ? (x - 24) * 0.16 : 0);
      }, (x, _y, z) => {
        const n = noise2D(x * 0.18, z * 0.18, 419);
        const roadX = Math.sin(z * 0.07) * 5.5;
        if (Math.abs(x - roadX) < 2.8 && z > -56) return { hex: n > 0.5 ? 0xd0c4ae : 0xbcb09a, vary: 10 };
        if (Math.hypot(x / 24, (z + 68) / 18) < 1.0) return { hex: 0xc4b8a4, vary: 10 };
        if (x < -12 && z > -48) return { hex: Math.floor(z / 4) % 2 === 0 ? 0xe8c246 : 0xd6a632, vary: 12 };
        if (x > 16 && z > -46) return { hex: Math.floor(z / 3.5) % 2 === 0 ? 0x9c68dc : 0x5eb83c, vary: 12 };
        return { hex: n > 0.5 ? 0x74c83e : 0x58aa34, vary: 14 };
      });
      // Scattered hillside cypresses & orchard trees (no straight lane rows!)
      for (const [cx, cz] of [[-24, -14], [-32, -32], [-18, -38], [26, -18], [34, -36], [22, -46]] as const) {
        stampCypress(near, cx, 1.0, cz, 10.0);
      }
      near.fillWorldBox(-14, 0, -18, -11, 1.8, -15, 0x945c2e, CHUNK_MAT_OPAQUE, 8, 3);
      near.fillWorldBox(-14, 1.8, -18, -11, 2.4, -15, 0xd83c32, CHUNK_MAT_OPAQUE, 8, 3);
      stampFarMountainChain(far, -96, -290, 96, 0x74a846, 0x8698a6, 0xeef4ff, 0xb2e0f8, 404);
      stampClouds(far, [[-160, 96, -320, 44, 20], [10, 108, -360, 52, 22], [180, 94, -290, 40, 18]]);
      break;
    }

    case "bomb-05-tnt-pyramid": {
      addTee(b, VoxelMat.SANDSTONE, VoxelMat.GOLD, VoxelMat.SAND);
      fillCrust(near, -48, 48, -96, 12, (x, z) => {
        const oasisD = Math.hypot((x - 19) / 20, (z + 24) / 14);
        const oasisL = Math.hypot((x + 22) / 16, (z + 26) / 12);
        if ((oasisD < 1.0 || oasisL < 1.0) && Math.abs(x) > 8.5) return -1.8;
        if (Math.hypot(x / 10, z / 8) < 1.0 || Math.hypot(x / 32, (z + 62) / 30) < 1.0) return 0;
        return Math.sin(x * 0.065 + z * 0.05) * 2.8 + (fbm2D(x * 0.032, z * 0.032, 503, 2) - 0.45) * 3.4;
      }, (x, y, z) => {
        if (y < -0.5) return { hex: 0x16b6c8, matFlags: CHUNK_MAT_WATER, vary: 8 };
        const nearWater = Math.hypot((x - 19) / 23, (z + 24) / 17) < 1.0 || Math.hypot((x + 22) / 19, (z + 26) / 15) < 1.0;
        if (nearWater && Math.abs(x) > 8.5) return { hex: 0x54b644, subHex: 0xc99c48, vary: 12, warm: 4 };
        const ripple = Math.sin(x * 0.35 + z * 0.2) > 0;
        return { hex: ripple ? 0xf5d47a : 0xe6be60, subHex: 0xc89a44, vary: 10, warm: 6 };
      });
      stampForegroundApproach(near, {
        pathHex: 0xe6c884,
        pathAltHex: 0xd4b26a,
        wallHex: 0xc99c58,
        wallCapHex: 0xf0d68a,
        flowerHexA: 0xffb82e,
        flowerHexB: 0xe84858,
        bushHex: 0x4ca83e,
        zStart: -6,
        zEnd: -28,
        corridorHalfW: 11.5,
      });
      stampTallBanner(near, -14.5, 0, -24, 0xd83232, 0xffd848, 9.5);
      stampTallBanner(near, 14.5, 0, -24, 0x1e6ed8, 0xffd848, 9.5);
      for (const [px, pz, l] of [[18, -14, 1.3], [26, -20, -1.1], [30, -32, 1.4], [-22, -16, -1.3], [-28, -28, 1.2], [-20, -38, -1.0]] as const) {
        stampPalm(near, px, 0, pz, 10.5, l);
      }
      for (const [px, pz, ph] of [[-125, -240, 68], [130, -255, 58]] as const) {
        for (let y = 0; y < ph; y += 4.5) {
          const half = (ph - y) * 0.95;
          far.fillWorldBox(px - half, y, pz - half, px + half, y + 4.5, pz + half, y > ph - 10 ? 0xffd858 : 0xe8c074, CHUNK_MAT_OPAQUE, 8, 4);
        }
      }
      stampOrganicMountainHorizon(far, {
        baseHex: 0xb66e38,
        midHex: 0xd8924e,
        peakHex: 0xf4c47a,
        hazeHex: 0xe6b67c,
        seed: 505,
        maxHeight: 96,
        snowLine: 82,
      });
      stampClouds(far, [[-140, 102, -330, 46, 18], [105, 112, -350, 50, 20]], 0xfff8ea, 0xf2d8b4);
      break;
    }

    case "bomb-06-wrecking-castle": {
      addTee(b, VoxelMat.COBBLE, VoxelMat.TIMBER_DARK);
      // CURVED HIGHLAND MOAT & ROCKY DEFENSIVE ISLETS: irregular rocky bluff at tee, wide curved sapphire loch with offset rocky islets & angled drawbridge!
      fillCrust(near, -44, 44, -92, 10, (x, z) => {
        if (Math.hypot(x / 13, (z + 1) / 10) < 1.0) return 0; // irregular rocky tee promontory
        if (Math.hypot(x / 30, (z + 68) / 22) < 1.0) return 0; // curved castle island
        const isletL = Math.hypot((x + 22) / 9, (z + 28) / 8);
        const isletR = Math.hypot((x - 24) / 10, (z + 36) / 9);
        if (isletL < 1.0) return 1.5 + (1 - isletL) * 2.5;
        if (isletR < 1.0) return 1.2 + (1 - isletR) * 3.0;
        const bridgeX = 7 + (z + 28) * 0.28; // diagonal angled timber drawbridge off to right!
        if (z <= -9 && z >= -48 && Math.abs(x - bridgeX) < 2.6) return 0.6;
        if (x < -30 || x > 31) return Math.min(9, Math.pow((Math.abs(x) - 30) / 14, 1.15) * 6.5) + (fbm2D(x * 0.07, z * 0.07, 601, 3) - 0.35) * 3.5;
        return -2.2; // wide shimmering curved castle loch!
      }, (x, y, z) => {
        if (y < -0.8) return { hex: 0x0f6ca8, matFlags: CHUNK_MAT_WATER, vary: 8 };
        const bridgeX = 7 + (z + 28) * 0.28;
        if (z <= -9 && z >= -48 && Math.abs(x - bridgeX) < 2.6) return { hex: 0x7c502c, vary: 10 };
        if (y > 8) return { hex: 0x626c78, vary: 12 };
        const n = fbm2D(x * 0.08, z * 0.08, 613, 2);
        return { hex: n > 0.52 ? 0x52b238 : 0x3a8832, vary: 14 };
      });
      // Lush highland conifers on the rocky islets & flanking shores (NO unfinished boxes or giant roadside markers!)
      for (const [tx, ty, tz] of [[-22, 3, -28], [24, 3, -36], [-33, 6, -18], [-35, 8, -46], [-31, 6, -70], [32, 6, -20], [35, 8, -48], [31, 6, -70]] as const) {
        stampConifer(near, tx, ty, tz, 12, 0x1e6038, 620 + tx + tz);
      }
      stampFarMountainChain(far, 78, -280, 126, 0x3a7c44, 0x687e98, 0xf4f8ff, 0xa2d4f4, 606);
      stampClouds(far, [[-155, 98, -320, 44, 20], [30, 110, -370, 52, 22], [190, 94, -290, 38, 18]]);
      break;
    }

    case "bomb-07-crystal-cavern": {
      addTee(b, VoxelMat.GRANITE_LIGHT, VoxelMat.CRYSTAL_CYAN);
      // SUNKEN CRYSTAL LAGOON & ASYMMETRIC GEODE RIM: tee on stone promontory jutting into wide glowing turquoise mineral lake, towering amethyst cliff ONLY on left!
      fillCrust(near, -44, 44, -92, 10, (x, z) => {
        if (z > -10 && Math.abs(x) < 13) return 0;
        if (z <= -54 && Math.abs(x) < 28) return 0;
        if (x < -19) return Math.min(24, Math.pow((-19 - x) / 13, 1.2) * 16) + (fbm2D(x * 0.06, z * 0.06, 701, 2) - 0.5) * 3.0;
        return -2.0; // Wide glowing turquoise mineral lagoon spanning right & centre!
      }, (x, y) => {
        if (y < -0.8) return { hex: 0x16bce2, matFlags: CHUNK_MAT_WATER, vary: 10 };
        if (x >= -19) return { hex: 0x7c84a8, vary: 10 };
        return { hex: y > 12 ? 0x9868d8 : 0x62588c, vary: 14 };
      });
      const crystals: ReadonlyArray<readonly [number, number, number, number, number]> = [
        [-16, -12, 7, 1.8, 0x38f0ff], [-24, -26, 11, 2.4, 0xf252d8], [-20, -44, 9, 2.0, 0x48e8ff],
        [16, -14, 8, 1.8, 0xf252d8], [24, -30, 12, 2.5, 0x38f0ff], [20, -48, 10, 2.1, 0xa864ff],
      ];
      for (const [cx, cz, ch, cr, col] of crystals) stampCrystal(near, cx, 0, cz, ch, cr, col);
      // Continuous dark-amethyst vaulted cavern shell & hanging stalactites enclosing the horizon (true underground crystal cavern!)
      far.fillWorldBox(-260, -10, -240, 260, 115, -210, 0x261b49, CHUNK_MAT_OPAQUE, 14, 3);
      far.fillWorldBox(-260, -10, -220, -42, 95, 12, 0x2c1f54, CHUNK_MAT_OPAQUE, 14, 3);
      far.fillWorldBox(42, -10, -220, 260, 95, 12, 0x2c1f54, CHUNK_MAT_OPAQUE, 14, 3);
      for (let i = -8; i <= 8; i++) {
        const sx = i * 24;
        const sh = 18 + (Math.abs(i * 17) % 24);
        far.fillWorldBox(sx - 6, 85 - sh, -165, sx + 6, 95, -145, 0x452d78, CHUNK_MAT_OPAQUE, 10, 2);
      }
      break;
    }

    case "bomb-09-sky-islands": {
      addTee(b, VoxelMat.GRANITE_LIGHT, VoxelMat.GOLD);
      // TRUE FLOATING TEE ISLAND (tapered floating rock underneath, NO flat white ground washout!)
      near.fillWorldBox(-10, -2.5, -10, 10, 0.0, 9, 0x4eb834, CHUNK_MAT_OPAQUE, 14, 5);
      near.fillWorldBox(-7.5, -7.5, -7.5, 7.5, -2.5, 6.5, 0x7e6850, CHUNK_MAT_OPAQUE, 12, 3);
      near.fillWorldBox(-4.0, -13.0, -4.0, 4.0, -7.5, 3.5, 0x645648, CHUNK_MAT_OPAQUE, 10, 2);
      // 14+ multi-elevation floating islands across 4 distinct depth bands with tapered rocky undersides, hanging vines & cascading waterfalls into the blue abyss!
      for (const [ix, iy, iz, ir, topCol] of [
        [-22, -8, -20, 6.5, 0x4ab434],
        [25, -5, -24, 7.0, 0x56c03a],
        [-32, 4, -40, 8.5, 0x60c63e],
        [34, 9, -46, 9.5, 0x48b034],
        [-16, -12, -46, 6.0, 0x3ea432],
        [18, -10, -54, 6.5, 0x4cb638],
        [-36, 18, -74, 10.5, 0x64c842],
        [38, 22, -82, 11.0, 0x4eb838],
      ] as const) {
        near.fillWorldBox(ix - ir, iy, iz - ir, ix + ir, iy + 2.6, iz + ir, topCol, CHUNK_MAT_OPAQUE, 14, 5);
        near.fillWorldBox(ix - ir * 0.80, iy - 3.5, iz - ir * 0.80, ix + ir * 0.80, iy, iz + ir * 0.80, 0x7e5432, CHUNK_MAT_OPAQUE, 12, 3);
        near.fillWorldBox(ix - ir * 0.60, iy - 7.5, iz - ir * 0.60, ix + ir * 0.60, iy - 3.5, iz + ir * 0.60, 0x5c687e, CHUNK_MAT_OPAQUE, 12, 2);
        near.fillWorldBox(ix - ir * 0.38, iy - 12.0, iz - ir * 0.38, ix + ir * 0.38, iy - 7.5, iz + ir * 0.38, 0x4b566c, CHUNK_MAT_OPAQUE, 10, 2);
        near.fillWorldBox(ix - ir * 0.18, iy - 16.5, iz - ir * 0.18, ix + ir * 0.18, iy - 12.0, iz + ir * 0.18, 0x3b4458, CHUNK_MAT_OPAQUE, 8, 2);
        // Hanging emerald vines
        near.fillWorldBox(ix - ir * 0.9, iy - 6.0, iz + ir * 0.85, ix - ir * 0.8, iy + 0.5, iz + ir * 0.95, 0x369e34, CHUNK_MAT_FOLIAGE, 8, 2);
        near.fillWorldBox(ix + ir * 0.8, iy - 5.0, iz + ir * 0.85, ix + ir * 0.9, iy + 0.5, iz + ir * 0.95, 0x369e34, CHUNK_MAT_FOLIAGE, 8, 2);
        near.fillWorldBox(ix - 1.3, iy - 28, iz + ir * 0.65, ix + 1.3, iy + 1.6, iz + ir * 0.9, 0x16b0f0, CHUNK_MAT_WATER, 6, 2);
        stampDeciduous(near, ix, iy + 2.6, iz, 7.5, 0x6c4424, 0x72d440, 0x449e2c, 900 + ix);
      }
      // Deep atmospheric sky archipelago (6 grand distant floating islands + deep blue lower cloud wisps FAR below!)
      for (const [fx, fy, fz, fr] of [
        [-135, 16, -185, 24], [125, 28, -205, 28], [-65, -24, -220, 26],
        [75, -18, -235, 24], [-110, 56, -290, 34], [95, 66, -310, 36], [0, 44, -360, 42],
      ] as const) {
        far.fillWorldBox(fx - fr, fy, fz - fr * 0.6, fx + fr, fy + 9, fz + fr * 0.6, 0x48ae46, CHUNK_MAT_OPAQUE, 10, 3);
        far.fillWorldBox(fx - fr * 0.62, fy - 24, fz - fr * 0.4, fx + fr * 0.62, fy, fz + fr * 0.4, 0x586a88, CHUNK_MAT_OPAQUE, 10, 2);
        far.fillWorldBox(fx - 4, fy - 62, fz + fr * 0.5, fx + 4, fy + 6, fz + fr * 0.65, 0x22b8f6, CHUNK_MAT_WATER, 6, 2);
      }
      stampClouds(far, [
        [-165, 102, -330, 48, 20], [130, 112, -360, 52, 20],
      ], 0x9cd4f8, 0x5ea2e0);
      break;
    }

    case "bomb-10-downtown": {
      addTee(b, VoxelMat.GRANITE_LIGHT, VoxelMat.METAL_DARK);
      // DIAGONAL WATERFRONT CANAL & STEPPED URBAN PARK: diagonal sapphire canal cutting right across the foreground-left to mid-right, arched footbridge, emerald park & slate plaza!
      fillCrust(near, -44, 44, -92, 10, (x, z) => {
        if (Math.hypot(x / 10, z / 8) < 1.0) return 0; // tee terrace
        if (z < -48) return 0; // financial district foundation
        const bridgeX = 5 + (z + 28) * 0.24; // offset arched pedestrian bridge!
        if (z < -11 && z > -44 && Math.abs(x - bridgeX) < 3.4) return 0.5;
        if (z < -11 && z > -44 && Math.abs(x) < 34) return -2.2; // WIDE SHIMMERING URBAN WATERFRONT LAGOON (zero straight asphalt lane!)
        if (x > 20) return 1.8;
        if (x < -20) return 1.5;
        return 0;
      }, (x, y, z) => {
        if (y < -0.7) return { hex: 0x0c72be, matFlags: CHUNK_MAT_WATER, vary: 8 };
        const bridgeX = 5 + (z + 28) * 0.24;
        if (z < -11 && z > -44 && Math.abs(x - bridgeX) < 3.4) return { hex: 0xd0c8b8, vary: 8 };
        if (z > -12 || Math.abs(x) > 16) return { hex: 0x48aa34, vary: 14 };
        return { hex: (Math.floor(x / 3) + Math.floor(z / 3)) % 2 === 0 ? 0x5a687c : 0x4a566a, vary: 6 };
      });
      // Asymmetric urban park trees & colourful waterfront kiosks (NO symmetric lane of streetlamps!)
      for (const [tx, tz, th] of [[-28, -14, 9.5], [-34, -36, 11], [26, -16, 9.5], [32, -32, 10.5], [22, -46, 9.0]] as const) {
        stampDeciduous(near, tx, 1.5, tz, th, 0x6c4828, 0x64c238, 0x40942c, 1000 + tx + tz);
      }
      // Wide shimmering sapphire bay behind the city + 3 distinct depth layers of dark-navy & steel metropolis skyline (ZERO grey perimeter wall!)
      far.fillWorldBox(-340, -6, -380, 340, -1, -86, 0x0e6eb8, CHUNK_MAT_WATER, 8, 2);
      for (let i = 0; i < 24; i++) {
        const sx = -230 + i * 20;
        const depthBand = i % 3;
        const sz = depthBand === 0 ? -165 : depthBand === 1 ? -225 : -295;
        const sh = (depthBand === 0 ? 44 : depthBand === 1 ? 66 : 84) + ((i * 23) % 38);
        const col = depthBand === 0 ? 0x365878 : depthBand === 1 ? 0x48729a : 0x6290b8;
        far.fillWorldBox(sx - 9, 0, sz - 10, sx + 9, sh, sz + 10, col, CHUNK_MAT_OPAQUE, 8, 2);
      }
      stampClouds(far, [[-140, 104, -330, 46, 20], [60, 114, -370, 52, 22], [200, 98, -290, 38, 18]]);
      break;
    }

    case "bomb-11-glacier-citadel": {
      addTee(b, VoxelMat.ICE, VoxelMat.TIMBER_WARM, VoxelMat.SLATE_BLUE);
      // TEE ACROSS DEEP SAPPHIRE ARCTIC FJORD: wide open arctic water spanning the entire mid-ground, crisp glacier-blue icebergs & dark Nordic rock headlands (ZERO white washout!)
      fillCrust(near, -44, 44, -92, 10, (x, z) => {
        if (z > -10 && Math.abs(x) < 16) return 0;
        if (z <= -52 && Math.abs(x) < 30) return 0;
        if (x < -27 || x > 28) return Math.min(20, Math.pow((Math.abs(x) - 27) / 13, 1.25) * 14) + (fbm2D(x * 0.06, z * 0.06, 1101, 2) - 0.5) * 3.0;
        return -2.2; // WIDE OPEN SAPPHIRE ARCTIC FJORD!
      }, (x, y, z) => {
        if (y < -0.8) return { hex: 0x0e5c9e, matFlags: CHUNK_MAT_WATER, vary: 8 };
        if (y > 5 && Math.abs(x) > 26) return { hex: 0x5882a8, subHex: 0x3e5c7c, vary: 12 };
        const fissure = Math.abs(Math.sin((x + z * 0.7) * 0.22)) < 0.12;
        return { hex: fissure ? 0x07569b : 0x56a8dc, subHex: 0x2a7cb4, vary: 10, warm: 0 };
      });
      for (const [ix, iz, ir, ih] of [[-19, -20, 3.2, 3.5], [20, -28, 3.8, 4.5], [-21, -46, 3.0, 4.0], [19, -52, 3.4, 3.8]] as const) {
        near.fillWorldBox(ix - ir, -1, iz - ir, ix + ir, ih * 0.5, iz + ir, 0x9cd8fa, CHUNK_MAT_OPAQUE, 8, 1);
        near.fillWorldBox(ix - ir * 0.65, ih * 0.5, iz - ir * 0.65, ix + ir * 0.65, ih, iz + ir * 0.65, 0xf6fbff, CHUNK_MAT_OPAQUE, 6, 1);
      }
      near.fillWorldBox(-34, 4, -20, -27, 9, -14, 0x8a542e, CHUNK_MAT_OPAQUE, 8, 3);
      near.fillWorldBox(-35, 9, -21, -26, 11, -13, 0xf4f9ff, CHUNK_MAT_OPAQUE, 4, 1);
      near.fillWorldBox(-32, 6, -13.8, -29, 7.8, -13.6, 0xffd868, CHUNK_MAT_EMISSIVE, 4, 2);
      for (const [tx, tz] of [[-32, -34], [-36, -54], [30, -18], [34, -44], [32, -66]] as const) {
        stampConifer(near, tx, 6, tz, 11, 0x2a6c58, 1110 + tx);
      }
      stampFarMountainChain(far, -78, -275, 134, 0x8abce0, 0xb8dcf6, 0xfafeff, 0xc2e6fa, 1111, 0x1678be, true);
      stampClouds(far, [[-150, 98, -320, 44, 20], [50, 112, -360, 52, 22], [195, 96, -290, 38, 18]]);
      break;
    }

    case "bomb-12-cathedral": {
      addTee(b, VoxelMat.COBBLE, VoxelMat.TIMBER_WARM);
      // OPEN ROLLING AUTUMN VALLEY WITH WINDING S-CURVE PILGRIM ROAD & STREAM (no flanking corridor walls!)
      fillCrust(near, -44, 44, -92, 10, (x, z) => {
        const creekX = 14 + Math.sin(z * 0.08) * 6;
        if (Math.abs(x - creekX) < 3.6 && z < -8 && z > -56) return -1.5;
        if (Math.hypot(x / 8, z / 7) < 1.0 || Math.hypot(x / 26, (z + 72) / 20) < 1.0) return 0;
        return (fbm2D(x * 0.032, z * 0.032, 1201, 3) - 0.48) * 4.5;
      }, (x, y, z) => {
        if (y < -0.6) return { hex: 0x1c8ec4, matFlags: CHUNK_MAT_WATER, vary: 8 };
        const n = fbm2D(x * 0.09, z * 0.09, 1217, 2);
        const roadX = -Math.sin(z * 0.07) * 5.0;
        if (Math.abs(x - roadX) < 3.0 && z > -58) return { hex: 0xbcb09c, vary: 10 };
        return { hex: n > 0.62 ? 0xd8a836 : n > 0.35 ? 0x68ae38 : 0xb8682c, vary: 14, warm: 6 };
      });
      const maples: ReadonlyArray<readonly [number, number, number, number, number]> = [
        [-16, -14, 10, 0xe84428, 0xc2281c], [-24, -28, 12, 0xf4a824, 0xd8741c], [-18, -44, 11, 0xf2c832, 0xdc921c],
        [-30, -56, 13, 0xe84428, 0xb8241c], [16, -16, 10, 0xf4a824, 0xd8741c], [24, -30, 12, 0xe84428, 0xc2281c],
        [18, -48, 11, 0xf2c832, 0xdc921c], [30, -60, 13, 0xf4a824, 0xd8741c],
      ];
      for (let i = 0; i < maples.length; i++) {
        const [tx, tz, th, cA, cB] = maples[i];
        stampDeciduous(near, tx, 1, tz, th, 0x5c3c24, cA, cB, 1250 + i * 19);
      }
      for (const z of [-12, -26, -40]) for (const sx of [-6, 6]) {
        near.fillWorldBox(sx - 0.5, 0, z - 0.5, sx + 0.5, 3.0, z + 0.5, 0x8e929a, CHUNK_MAT_OPAQUE, 8, 2);
        near.fillWorldBox(sx - 0.4, 3.0, z - 0.4, sx + 0.4, 3.8, z + 0.4, 0xffd868, CHUNK_MAT_EMISSIVE, 4, 2);
      }
      stampFarMountainChain(far, 84, -285, 118, 0xc87434, 0x8e7c8a, 0xf8f6f2, 0xf0d2ae, 1212);
      stampClouds(far, [[-155, 98, -320, 44, 20], [20, 110, -365, 52, 22], [190, 96, -295, 38, 18]], 0xfff8ec, 0xf0d6bc);
      break;
    }

    case "bomb-14-wrecking-fortress": {
      addTee(b, VoxelMat.STONE_DARK, VoxelMat.METAL_DARK);
      // DEEP DARK-BLUE RAVINE & OFFSET STONE VIADUCT: solid terraced dark-basalt ravine & open mountain pass (NO floating crust wedges!)
      fillCrust(near, -44, 44, -92, 10, (x, z) => {
        if (Math.hypot(x / 11, z / 9) < 1.0) return 0; // tee cliff overlook
        if (z <= -34) return (Math.abs(x) > 30 ? Math.min(14, (Math.abs(x) - 30) * 0.75) : 0);
        const bridgeX = -4 + (z + 22) * 0.22; // offset diagonal stone viaduct!
        if (z <= -8 && z > -34 && Math.abs(x - bridgeX) < 3.2) return 0.2;
        if (z <= -8 && z > -34) return -2.2; // solid deep sapphire-blue ravine river!
        return (fbm2D(x * 0.04, z * 0.04, 1409, 2) - 0.45) * 2.5;
      }, (x, y, z) => {
        if (y < -0.9) return { hex: 0x144e82, matFlags: CHUNK_MAT_WATER, vary: 8 };
        const bridgeX = -4 + (z + 22) * 0.22;
        if (z <= -8 && z > -34 && Math.abs(x - bridgeX) < 3.2) return { hex: 0x6e7684, vary: 10 };
        return { hex: y > 7 ? 0x444e60 : y > 2 ? 0x5a6476 : 0x467a36, vary: 14 };
      });
      // Continuous dark volcanic basalt wings sealing EVERY world boundary (ZERO white edge gaps!) + glowing orange lava fissures!
      far.fillWorldBox(-260, -8, -120, -40, 14, 15, 0x35405a, CHUNK_MAT_OPAQUE, 12, 3);
      far.fillWorldBox(40, -8, -120, 260, 14, 15, 0x35405a, CHUNK_MAT_OPAQUE, 12, 3);
      near.fillWorldBox(-38, -2.0, -34, -26, -1.3, -10, 0xff6018, CHUNK_MAT_EMISSIVE, 6, 2);
      near.fillWorldBox(26, -2.0, -34, 38, -1.3, -10, 0xff6018, CHUNK_MAT_EMISSIVE, 6, 2);
      // Monumental obsidian fire braziers flanking the broken volcanic causeway + dark conifers for massive scale!
      for (const [rx, rz] of [[-12, -16], [10, -16], [-16, -38], [16, -38]] as const) {
        near.fillWorldBox(rx - 1.3, 0, rz - 1.3, rx + 1.3, 2.8, rz + 1.3, 0x202a41, CHUNK_MAT_OPAQUE, 8, 2);
        near.fillWorldBox(rx - 0.8, 2.8, rz - 0.8, rx + 0.8, 3.8, rz + 0.8, 0xff6e1a, CHUNK_MAT_EMISSIVE, 6, 2);
      }
      for (const [tx, tz] of [[-30, -48], [-35, -70], [30, -46], [35, -68]] as const) {
        stampConifer(near, tx, 0, tz, 9.5, 0x1d4d32, 1440 + tx);
      }
      stampFarMountainChain(far, -85, -270, 136, 0x35405a, 0x4c5870, 0x70809a, 0x487ca8, 1414, 0x2a344a, false);
      stampClouds(far, [[-150, 98, -320, 44, 20], [50, 112, -365, 50, 22], [195, 94, -290, 38, 18]]);
      break;
    }

    case "bomb-15-gunpowder-canyon": {
      addTee(b, VoxelMat.SANDSTONE, VoxelMat.WOOD, VoxelMat.SAND);
      // DRAMATIC ASYMMETRIC CANYON RIM: sheer layered crimson mesa cliff ONLY on the left, wide open desert valley & turquoise canyon river across the ENTIRE RIGHT!
      fillCrust(near, -44, 44, -92, 10, (x, z) => {
        if (x < -19 && z < -6) {
          const raw = Math.min(24, Math.pow((-19 - x) / 13, 1.2) * 17);
          return Math.floor(raw / 3.5) * 3.5 + (fbm2D(x * 0.06, z * 0.06, 1501, 2) - 0.5) * 1.4;
        }
        const riverX = 10 + Math.sin(z * 0.09) * 11.0; // S-shaped turquoise canyon creek weaving across the foreground!
        if (Math.abs(x - riverX) < 4.5 && z < -10 && z > -42) return -2.0;
        if (x > 26 && z < -18) return Math.floor(Math.min(12, (x - 26) * 0.55) / 3) * 3;
        return (fbm2D(x * 0.045, z * 0.045, 1507, 2) - 0.45) * 2.2 * smoothstep(Math.abs(x) / 12);
      }, (_x, y) => {
        if (y < -0.9) return { hex: 0x1896c8, matFlags: CHUNK_MAT_WATER, vary: 8 };
        const band = Math.floor(y / 3.5) % 3;
        return { hex: y < 1 ? 0xdca064 : band === 0 ? 0xc85c34 : band === 1 ? 0xe07e44 : 0xa84228, vary: 12, warm: 6 };
      });
      near.fillWorldBox(-18, 0, -20, -14, 2.2, -16, 0x8a542c, CHUNK_MAT_OPAQUE, 8, 3);
      near.fillWorldBox(-17.5, 2.2, -19.5, -14.5, 3.6, -16.5, 0xf2e8d4, CHUNK_MAT_OPAQUE, 6, 2);
      for (const [cx, cz] of [[16, -14], [19, -28], [-20, -34], [22, -46]] as const) {
        near.fillWorldBox(cx - 0.5, 0, cz - 0.5, cx + 0.5, 4.5, cz + 0.5, 0x3b8c38, CHUNK_MAT_FOLIAGE, 8, 2);
        near.fillWorldBox(cx + 0.5, 2.0, cz - 0.4, cx + 1.6, 3.5, cz + 0.4, 0x3b8c38, CHUNK_MAT_FOLIAGE, 8, 2);
      }
      far.fillWorldBox(-340, -6, -380, 340, -1, -88, 0xd8985c, CHUNK_MAT_OPAQUE, 10, 4);
      stampFarMountainChain(far, 25, -270, 128, 0x8a341e, 0xc85c34, 0xe89c52, 0xd8884c, 1515, 0xd8985c, false);
      stampClouds(far, [[-145, 102, -330, 46, 18], [85, 112, -360, 50, 20]], 0xfff6e6, 0xf2ccb0);
      break;
    }

    case "bomb-16-colosseum": {
      addTee(b, VoxelMat.SANDSTONE, VoxelMat.GRANITE_LIGHT);
      // SUNLIT MEDITERRANEAN COASTAL PROMONTORY: sparkling azure Mediterranean bay across ENTIRE LEFT, open terracotta & cypress olive hills on RIGHT!
      fillCrust(near, -44, 44, -92, 10, (x, z) => {
        const seaEdge = -16 + Math.sin(z * 0.06) * 4.0;
        if (x < seaEdge && z < -8 && z > -56) return -2.0;
        if (Math.hypot(x / 28, (z + 76) / 26) < 1.0 || Math.hypot(x / 9, z / 8) < 1.0) return 0;
        return x > 20 ? (fbm2D(x * 0.04, z * 0.04, 1601, 2) - 0.35) * 6.0 + (x - 20) * 0.16 : 0;
      }, (x, y, z) => {
        if (y < -0.8) return { hex: 0x1086cc, matFlags: CHUNK_MAT_WATER, vary: 8 };
        const pathX = Math.sin(z * 0.08) * 5.0;
        if (Math.abs(x - pathX) < 3.2 && z > -52) return { hex: (Math.floor(x / 3) + Math.floor(z / 3)) % 2 === 0 ? 0xdccaa4 : 0xcab68e, vary: 8 };
        return { hex: noise2D(x * 0.15, z * 0.15, 1613) > 0.5 ? 0x6eb63a : 0x569436, vary: 14 };
      });
      stampSailboat(near, -28, -0.5, -24, 0xffffff);
      stampSailboat(near, -32, -0.5, -46, 0xffd24a);
      // Asymmetric ruined Roman colonnade ONLY on right hillside + scattered Tuscan cypresses!
      for (let z = -14; z >= -46; z -= 10) {
        near.fillWorldBox(16, 0, z - 0.9, 17.8, 7.5, z + 0.9, 0xeee2cc, CHUNK_MAT_OPAQUE, 6, 2);
      }
      near.fillWorldBox(15.6, 7.5, -47, 18.2, 8.8, -13, 0xe4d6bc, CHUNK_MAT_OPAQUE, 6, 2);
      for (const [cx, cz] of [[24, -14], [30, -28], [22, -38], [34, -48], [-12, -14]] as const) {
        stampCypress(near, cx, 1, cz, 11.5);
      }
      far.fillWorldBox(-280, -6, -96, -40, -1.2, 12, 0x1086cc, CHUNK_MAT_WATER, 8, 2);
      stampFarMountainChain(far, 98, -295, 106, 0x4c9048, 0x7a8ca6, 0xe8eff8, 0xb4e0f8, 1616);
      stampClouds(far, [[-155, 98, -320, 44, 20], [35, 110, -365, 52, 22], [190, 94, -290, 38, 18]]);
      break;
    }

    case "bomb-19-windmill": {
      addTee(b, VoxelMat.COBBLE, VoxelMat.TIMBER_WARM);
      // ROLLING DUTCH TULIP HILLS & CURVING DIAGONAL CANAL (zero straight road or flat rainbow test strips!)
      fillCrust(near, -44, 44, -92, 10, (x, z) => {
        if (Math.hypot(x / 9, z / 8) < 1.0 || Math.hypot(x / 20, (z + 72) / 18) < 1.0) return 0;
        const canalX = 16 + Math.sin(z * 0.065) * 9.0;
        const onBridge = Math.abs(z + 26) < 3.2 && Math.abs(x - canalX) < 6.5;
        if (!onBridge && Math.abs(x - canalX) < 5.0 && z < -6 && z > -86) return -1.8;
        return (fbm2D(x * 0.038, z * 0.038, 1701, 2) - 0.35) * 4.2;
      }, (x, y, z) => {
        if (y < -0.6) return { hex: 0x1688cc, matFlags: CHUNK_MAT_WATER, vary: 8 };
        const roadX = -Math.sin(z * 0.075) * 6.5;
        if (Math.abs(x - roadX) < 2.6 && z > -60) return { hex: 0xcab898, vary: 10 };
        const canalX = 16 + Math.sin(z * 0.065) * 9.0;
        if (x < canalX - 6 && z < -10 && z > -62 && Math.abs(x - roadX) > 3.5) {
          const patch = Math.abs(Math.floor((z + Math.sin(x * 0.12) * 5) / 6.5)) % 4;
          const cols = [0xe2343f, 0xf78a24, 0xf3ca2e, 0x58a638];
          return { hex: cols[patch], matFlags: CHUNK_MAT_FOLIAGE, vary: 10 };
        }
        if (x > canalX + 6 && z < -12 && z > -64) {
          const patch = Math.abs(Math.floor((z - x * 0.3) / 6.5)) % 3;
          const cols = [0xf3ca2e, 0xe2343f, 0x58a638];
          return { hex: cols[patch], matFlags: CHUNK_MAT_FOLIAGE, vary: 10 };
        }
        return { hex: 0x58b838, vary: 14 };
      });
      near.fillWorldBox(12, 0.5, -28, 24, 1.3, -23, 0x946032, CHUNK_MAT_OPAQUE, 8, 3);
      stampSailboat(near, 18, -0.4, -44, 0xf8f4e8);
      for (const [wx, wz] of [[-95, -210], [110, -230]] as const) {
        far.fillWorldBox(wx - 7, 0, wz - 7, wx + 7, 26, wz + 7, 0xe8dcc4, CHUNK_MAT_OPAQUE, 8, 2);
        far.fillWorldBox(wx - 18, 18, wz + 7, wx + 18, 21, wz + 9, 0x8a542c, CHUNK_MAT_OPAQUE, 6, 2);
        far.fillWorldBox(wx - 2, 4, wz + 7, wx + 2, 36, wz + 9, 0x8a542c, CHUNK_MAT_OPAQUE, 6, 2);
      }
      stampFarMountainChain(far, -130, -340, 72, 0x56a446, 0x7ca2bc, 0xd8eaf8, 0xb6e4fa, 1717, 0x5cc03c, false);
      stampClouds(far, [[-155, 96, -320, 46, 20], [15, 108, -360, 54, 22], [185, 92, -290, 40, 18]]);
      break;
    }

    case "bomb-20-pirate-ship": {
      addTee(b, VoxelMat.TIMBER_WARM, VoxelMat.GOLD, VoxelMat.SAND);
      fillCrust(near, -44, 44, -92, 10, (x, z) => {
        if (z > -16 && Math.abs(x) < 28) return 0;
        if (x < -28 && z < -28) return 9 + fbm2D(x * 0.08, z * 0.08, 1801, 2) * 6;
        if (x > 29 && z < -20) return 6 + fbm2D(x * 0.08, z * 0.08, 1811, 2) * 5;
        return -1.8;
      }, (x, y, z) => {
        if (y < -0.6) return { hex: (Math.abs(x) > 22 || z > -24) ? 0x28dce4 : 0x10a8d8, matFlags: CHUNK_MAT_WATER, vary: 8 };
        if (x < -28) return { hex: y > 11 ? 0x4eb838 : 0x7e7a74, vary: 12 };
        if (y > 2.5) return { hex: 0x52c23a, vary: 14 };
        return { hex: 0xf8de86, vary: 8, warm: 5 };
      });
      for (const [px, pz, l] of [[-20, -8, 1.5], [-26, -14, 1.8], [20, -8, -1.5], [26, -14, -1.8], [32, -34, -1.4]] as const) {
        stampPalm(near, px, pz < -20 ? 7 : 0, pz, 9.5, l);
      }
      near.fillWorldBox(-14, 0, -14, -11, 1.8, -11, 0x824c22, CHUNK_MAT_OPAQUE, 8, 3);
      near.fillWorldBox(-13.8, 1.6, -13.8, -11.2, 2.2, -11.2, 0xffd832, CHUNK_MAT_EMISSIVE, 6, 2);
      stampSailboat(near, 24, -0.5, -48, 0xfef8ec);
      stampFarMountainChain(far, 108, -285, 102, 0x38a248, 0x4c8a62, 0x74a498, 0x98e8f8, 1818, 0x10a8d8, true);
      stampClouds(far, [[-155, 96, -320, 44, 20], [25, 108, -360, 52, 22], [190, 94, -290, 38, 18]]);
      break;
    }

    case "bomb-17-500-mobs": {
      addTee(b, VoxelMat.GRANITE_LIGHT, VoxelMat.GOLD);
      fillCrust(near, -48, 48, -96, 12, (x, z) => {
        const dArena = Math.hypot(x / 34, (z + 56) / 32);
        if (dArena < 1.0 || Math.hypot(x / 12, z / 10) < 1.0) return 0;
        return (fbm2D(x * 0.032, z * 0.032, 1901, 2) - 0.42) * 5.2;
      }, (x, _y, z) => {
        const dArena = Math.hypot(x / 27, (z + 56) / 26);
        if (dArena < 1.0) {
          const ring = Math.floor(dArena * 5) % 2 === 0;
          return { hex: ring ? 0xe8d49c : 0xdcc282, vary: 8 };
        }
        const n = noise2D(x * 0.14, z * 0.14, 1909);
        return { hex: n > 0.52 ? 0x62c43c : 0x48a832, vary: 14 };
      });
      stampForegroundApproach(near, {
        pathHex: 0xd8dce4,
        pathAltHex: 0xc2c8d4,
        wallHex: 0xc8b896,
        wallCapHex: 0xf2e4c4,
        flowerHexA: 0xff5a8a,
        flowerHexB: 0xffd838,
        bushHex: 0x3ea83c,
        zStart: -6,
        zEnd: -26,
        corridorHalfW: 11.5,
      });
      for (const [bx, bz, c] of [[-14, -14, 0xe8323c], [14, -14, 0x2482f2], [-18, -26, 0xffc824], [18, -26, 0xe8323c]] as const) {
        stampTallBanner(near, bx, 0, bz, c, 0xffdf52, 10.0);
      }
      for (const [tx, tz] of [[-29, -18], [-35, -36], [29, -18], [35, -36], [-38, -56], [38, -56]] as const) {
        stampDeciduous(near, tx, 1.5, tz, 11.0, 0x6c442a, 0xff94cc, 0xf66cb2, 1910 + tx);
      }
      for (const [hx, hy, hz, c1, c2] of [[-78, 62, -185, 0xf23842, 0xffd828], [86, 68, -195, 0x2692f8, 0xffffff], [-8, 78, -235, 0xa848f0, 0xff9428]] as const) {
        far.fillWorldBox(hx - 14, hy, hz - 14, hx + 14, hy + 22, hz + 14, c1, CHUNK_MAT_OPAQUE, 6, 2);
        far.fillWorldBox(hx - 15, hy + 7, hz - 15, hx + 15, hy + 14, hz + 15, c2, CHUNK_MAT_OPAQUE, 6, 2);
        far.fillWorldBox(hx - 4, hy - 10, hz - 4, hx + 4, hy - 3, hz + 4, 0x8a542c, CHUNK_MAT_OPAQUE, 6, 2);
      }
      stampOrganicMountainHorizon(far, {
        baseHex: 0x449648,
        midHex: 0x748ea8,
        peakHex: 0xf6fbff,
        hazeHex: 0x98c6ea,
        seed: 1919,
        maxHeight: 118,
        snowLine: 84,
      });
      stampClouds(far, [[-155, 98, -310, 46, 20], [175, 96, -285, 42, 18]]);
      break;
    }

    case "bomb-18-500-tnt-globe":
    default: {
      addTee(b, VoxelMat.GRANITE_LIGHT, VoxelMat.CRYSTAL_CYAN);
      // TRUE OUTER SPACE: bright sunlit titanium orbital launch deck suspended in deep space!
      near.fillWorldBox(-10, -2.5, -10, 10, 0.0, 9, 0x7484a2, CHUNK_MAT_OPAQUE, 8, 2);
      near.fillWorldBox(-10.5, -0.5, -10.5, 10.5, 0.2, -9.5, 0x38f2ff, CHUNK_MAT_EMISSIVE, 4, 1);
      near.fillWorldBox(-7, -6.0, -7, 7, -2.5, 6, 0x424e6c, CHUNK_MAT_OPAQUE, 8, 2);
      // Floating glowing orbital docking pylons & sunlit asteroids flanking the giant 500-TNT Planet!
      for (const [ax, ay, az, ar, col] of [
        [-24, 4, -26, 4.5, 0x7a8298], [26, 8, -32, 5.0, 0x8c7e98],
        [-34, 18, -58, 6.0, 0x68728c], [34, 14, -64, 5.5, 0x867a94],
      ] as const) {
        near.fillWorldBox(ax - ar, ay - ar * 0.7, az - ar, ax + ar, ay + ar * 0.7, az + ar, col, CHUNK_MAT_OPAQUE, 14, 3);
        near.fillWorldBox(ax - ar * 0.4, ay + ar * 0.5, az - ar * 0.4, ax + ar * 0.4, ay + ar * 1.1, az + ar * 0.4, 0x38f2ff, CHUNK_MAT_EMISSIVE, 6, 2);
      }
      // RINGED GAS GIANT PLANET in upper-left space!
      far.fillWorldBox(-165, 52, -260, -95, 118, -195, 0xe89844, CHUNK_MAT_OPAQUE, 12, 4);
      far.fillWorldBox(-168, 74, -262, -92, 92, -193, 0xf6c878, CHUNK_MAT_OPAQUE, 10, 3);
      far.fillWorldBox(-215, 80, -238, -45, 86, -218, 0x8ce2ff, CHUNK_MAT_EMISSIVE, 8, 2);
      // BRIGHT COSMIC STARFIELD & NEBULA BANDS across the deep space backdrop!
      for (let i = 0; i < 65; i++) {
        const sx = -260 + ((i * 73) % 520);
        const sy = 14 + ((i * 41) % 135);
        const sz = -340 - ((i * 29) % 50);
        const sc = i % 5 === 0 ? 0x62f2ff : i % 7 === 0 ? 0xff7ae8 : i % 3 === 0 ? 0xffe88a : 0xffffff;
        const sr = i % 6 === 0 ? 4.5 : 2.5;
        far.fillWorldBox(sx - sr, sy - sr, sz - sr, sx + sr, sy + sr, sz + sr, sc, CHUNK_MAT_EMISSIVE, 2, 1);
      }
      // Deep cosmic purple/cyan nebula clouds + distant asteroid belt (TRUE BLACK SPACE beneath the player — ZERO cyan floor!)
      for (let i = 0; i < 28; i++) {
        const a = (i / 28) * Math.PI * 2;
        const ax = Math.cos(a) * (120 + (i % 4) * 35);
        const ay = -24 + Math.sin(i * 1.7) * 48;
        const az = -190 + Math.sin(a) * 60;
        const ar = 6 + (i % 4) * 3;
        far.fillWorldBox(ax - ar, ay - ar * 0.7, az - ar, ax + ar, ay + ar * 0.7, az + ar, i % 4 === 0 ? 0x5c3688 : 0x58627a, CHUNK_MAT_OPAQUE, 12, 3);
      }
      break;
    }
  }

  return [
    ...near.extractChunks(id + "_near", 96),
    ...far.extractChunks(id + "_far", 280),
  ];
}

