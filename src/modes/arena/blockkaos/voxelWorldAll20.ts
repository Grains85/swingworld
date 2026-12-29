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

function stampBanner(vol: VoxelVolume, wx: number, by: number, wz: number, colHex: number): void {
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
    farVol, -350, 350, -440, -88,
    (x, z) => {
      if (z > -155) {
        const blend = smoothstep((-z - 90) / 65);
        return apronWater ? -2.0 : (fbm2D(x * 0.02, z * 0.02, seed + 3, 2) * 8 * blend - 1.5);
      }
      const r1 = Math.exp(-Math.pow((z + 195) / 42, 2)) * (24 + fbm2D(x * 0.011, z * 0.011, seed + 11, 3) * 32);
      const r2 = Math.exp(-Math.pow((z + 295) / 52, 2)) * (40 + fbm2D(x * 0.0085, z * 0.0085, seed + 37, 3) * 48);
      const r3 = Math.exp(-Math.pow((z + 390) / 55, 2)) * (52 + fbm2D(x * 0.007, z * 0.007, seed + 71, 3) * 48);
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
    case "bomb-06-wrecking-castle": return { biome: "emerald-highlands", skyTopHex: 0x1470de, skyHorizonHex: 0xb4e2ff, fogHex: 0xa4d6f4 };
    case "bomb-07-crystal-cavern": return { biome: "crystal-canyon", skyTopHex: 0x2662dc, skyHorizonHex: 0xd0d8ff, fogHex: 0xbec8f4 };
    case "bomb-08-waterfall-dam": return { biome: "granite-gorge", skyTopHex: 0x1270de, skyHorizonHex: 0xb4e4ff, fogHex: 0xa6d8f5 };
    case "bomb-09-sky-islands": return { biome: "aether-archipelago", skyTopHex: 0x0c6ce8, skyHorizonHex: 0xbceeff, fogHex: 0xb2e6ff };
    case "bomb-10-downtown": return { biome: "metropolis-park", skyTopHex: 0x1678e8, skyHorizonHex: 0xbce8ff, fogHex: 0xb2e0f8 };
    case "bomb-11-glacier-citadel": return { biome: "arctic-fjord", skyTopHex: 0x1872e4, skyHorizonHex: 0xd2f0ff, fogHex: 0xc2e6fa };
    case "bomb-12-cathedral": return { biome: "autumn-maple-valley", skyTopHex: 0x1a74e2, skyHorizonHex: 0xffe0b8, fogHex: 0xf0d2ae };
    case "bomb-13-obsidian-base": return { biome: "volcanic-caldera", skyTopHex: 0x2660c8, skyHorizonHex: 0xffc088, fogHex: 0xf2b086 };
    case "bomb-14-wrecking-fortress": return { biome: "iron-siege-pass", skyTopHex: 0x1c6cd8, skyHorizonHex: 0xc8e4ff, fogHex: 0xb8d8f2 };
    case "bomb-15-gunpowder-canyon": return { biome: "red-rock-mesa", skyTopHex: 0x1c7ee6, skyHorizonHex: 0xffd4a8, fogHex: 0xf2c298 };
    case "bomb-16-colosseum": return { biome: "mediterranean-cypress", skyTopHex: 0x0f72ea, skyHorizonHex: 0xbceaff, fogHex: 0xb4e0f8 };
    case "bomb-19-windmill": return { biome: "tulip-polder", skyTopHex: 0x147ae8, skyHorizonHex: 0xc2eeff, fogHex: 0xb6e4fa };
    case "bomb-20-pirate-ship": return { biome: "tropical-cove", skyTopHex: 0x0878ea, skyHorizonHex: 0x9ef0ff, fogHex: 0x98e8f8 };
    case "bomb-17-500-mobs": return { biome: "festival-stadium", skyTopHex: 0x1478ec, skyHorizonHex: 0xbceaff, fogHex: 0xb2e2fa };
    case "bomb-18-500-tnt-globe": return { biome: "cosmic-observatory", skyTopHex: 0x030718, skyHorizonHex: 0x102254, fogHex: 0x091436 };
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
        if (x > 16) {
          const raw = Math.min(22, Math.pow((x - 16) / 11, 1.25) * 14) + (fbm2D(x * 0.06, z * 0.06, 201, 2) - 0.5) * 2.0;
          return Math.floor(raw / 2.5) * 2.5;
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
      stampFarMountainChain(far, -92, -310, 118, 0x489442, 0x76889e, 0xf6faff, 0xaad8f6, 202);
      stampClouds(far, [[-150, 96, -310, 44, 20], [80, 108, -350, 50, 22], [210, 92, -280, 38, 18]]);
      break;
    }

    case "bomb-03-domino-towers": {
      addTee(b, VoxelMat.GRANITE_LIGHT, VoxelMat.TIMBER_WARM);
      // ANGLED HARBOUR QUAY: wide open sparkling azure bay across the ENTIRE RIGHT (x > 9), bustling port quay on the left!
      fillCrust(near, -44, 44, -92, 10, (x, z) => {
        const quayEdge = 11 - (z + 40) * 0.14;
        if (x > quayEdge && z < -6) return -1.8;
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
      stampFarMountainChain(far, 110, -295, 108, 0x3b8e4c, 0x6e86a4, 0xe8f2ff, 0xa2daf8, 309, 0x1686c8, true);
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
      // WIDE OPEN GOLDEN DESERT & CURVING NILE OASIS LAGOON (zero flanking walls!)
      fillCrust(near, -44, 44, -92, 10, (x, z) => {
        const oasisD = Math.hypot((x - 18) / 22, (z + 28) / 18);
        if (oasisD < 1.0 && Math.abs(x) > 7) return -1.6;
        if (Math.hypot(x / 8, z / 7) < 1.0 || Math.hypot(x / 28, (z + 76) / 24) < 1.0) return 0;
        return Math.sin(x * 0.07 + z * 0.05) * 3.2 + (fbm2D(x * 0.035, z * 0.035, 503, 2) - 0.45) * 3.8;
      }, (x, y, z) => {
        if (y < -0.6) return { hex: 0x1aa8b8, matFlags: CHUNK_MAT_WATER, vary: 8 };
        const ripple = Math.sin(x * 0.35 + z * 0.2) > 0;
        return { hex: ripple ? 0xf2cf74 : 0xe4bc5c, subHex: 0xc99c48, vary: 10, warm: 6 };
      });
      for (const [px, pz, l] of [[19, -14, 1.2], [24, -22, -1.0], [28, -36, 1.4], [18, -42, -1.2], [-22, -20, -1.2]] as const) {
        stampPalm(near, px, 0, pz, 9.5, l);
      }
      for (const z of [-16, -34]) {
        for (const sx of [-12, 12]) {
          near.fillWorldBox(sx - 1.2, 0, z - 1.2, sx + 1.2, 8.5, z + 1.2, 0xdcb46c, CHUNK_MAT_OPAQUE, 8, 4);
          near.fillWorldBox(sx - 0.8, 8.5, z - 0.8, sx + 0.8, 10.0, z + 0.8, 0xffd242, CHUNK_MAT_EMISSIVE, 6, 2);
        }
      }
      for (const [px, pz, ph] of [[-110, -250, 62], [118, -280, 54]] as const) {
        for (let y = 0; y < ph; y += 4.5) {
          const half = (ph - y) * 0.95;
          far.fillWorldBox(px - half, y, pz - half, px + half, y + 4.5, pz + half, y > ph - 10 ? 0xffd858 : 0xe6be72, CHUNK_MAT_OPAQUE, 8, 4);
        }
      }
      stampFarMountainChain(far, 180, -340, 82, 0xd8a268, 0xc88a5e, 0xe8ba8c, 0xf6d8ae, 505, 0xe6be68, false);
      stampClouds(far, [[-140, 102, -330, 44, 18], [90, 110, -360, 48, 20]], 0xfff8ea, 0xf2d8b4);
      break;
    }

    case "bomb-06-wrecking-castle": {
      addTee(b, VoxelMat.COBBLE, VoxelMat.TIMBER_DARK);
      // TEE ACROSS WIDE HIGHLAND LOCH: open shimmering sapphire lake spanning left-to-right with narrow off-centre stone bridge!
      fillCrust(near, -44, 44, -92, 10, (x, z) => {
        if (z > -10 && Math.abs(x) < 16) return 0; // grassy tee headland
        if (z <= -48 && Math.abs(x) < 30) return 0; // castle island plateau
        const bridgeX = -4 + Math.sin(z * 0.08) * 3.5;
        if (z <= -10 && z > -48 && Math.abs(x - bridgeX) < 3.4) return 0.2;
        if (z <= -10 && z > -56) return -2.0; // WIDE OPEN HIGHLAND LOCH!
        return (fbm2D(x * 0.04, z * 0.04, 601, 3) - 0.4) * 5.0;
      }, (x, y, z) => {
        if (y < -0.8) return { hex: 0x167cb8, matFlags: CHUNK_MAT_WATER, vary: 8 };
        const bridgeX = -4 + Math.sin(z * 0.08) * 3.5;
        if (z <= -10 && z > -48 && Math.abs(x - bridgeX) < 3.4) return { hex: 0x9aa0a8, vary: 10 };
        const n = fbm2D(x * 0.08, z * 0.08, 613, 2);
        return { hex: n > 0.52 ? 0x58b83c : 0x3e9036, vary: 14 };
      });
      for (const [bx, bz, col] of [[-13, -12, 0xd83630], [13, -12, 0x2668dc], [-13, -24, 0xf2b828], [13, -24, 0xd83630]] as const) {
        stampBanner(near, bx, 0, bz, col);
      }
      near.fillWorldBox(-26, 0, -22, -20, 4.5, -16, 0xeee4d0, CHUNK_MAT_OPAQUE, 8, 2);
      near.fillWorldBox(-26.5, 4.5, -22.5, -19.5, 6.5, -15.5, 0xd83630, CHUNK_MAT_OPAQUE, 8, 3);
      for (const [tx, tz] of [[-32, -16], [-34, -44], [-30, -68], [28, -18], [34, -46], [30, -70]] as const) {
        stampConifer(near, tx, 8, tz, 12, 0x1e6038, 620 + tx);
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
      stampFarMountainChain(far, -68, -280, 118, 0x6e689c, 0x8c84bc, 0xe8e4ff, 0xbec8f4, 707);
      stampClouds(far, [[-145, 98, -320, 44, 20], [80, 108, -350, 50, 22]], 0xfaf4ff, 0xd4ccfa);
      break;
    }

    case "bomb-09-sky-islands": {
      addTee(b, VoxelMat.GRANITE_LIGHT, VoxelMat.GOLD);
      // TRUE FLOATING TEE ISLAND (tapered floating rock underneath, NO flat white ground washout!)
      near.fillWorldBox(-10, -2.5, -10, 10, 0.0, 9, 0x4eb834, CHUNK_MAT_OPAQUE, 14, 5);
      near.fillWorldBox(-7.5, -7.5, -7.5, 7.5, -2.5, 6.5, 0x7e6850, CHUNK_MAT_OPAQUE, 12, 3);
      near.fillWorldBox(-4.0, -13.0, -4.0, 4.0, -7.5, 3.5, 0x645648, CHUNK_MAT_OPAQUE, 10, 2);
      // Staggered multi-elevation floating islands with deep atmospheric separation & waterfalls!
      for (const [ix, iy, iz, ir, topCol] of [
        [-28, -3, -26, 7.5, 0x52bc38],
        [30, 6, -38, 9.0, 0x44ae32],
        [-34, 15, -66, 11.0, 0x64c640],
        [36, 22, -82, 11.0, 0x4cb638],
      ] as const) {
        near.fillWorldBox(ix - ir, iy, iz - ir, ix + ir, iy + 2.8, iz + ir, topCol, CHUNK_MAT_OPAQUE, 14, 5);
        near.fillWorldBox(ix - ir * 0.72, iy - 6.5, iz - ir * 0.72, ix + ir * 0.72, iy, iz + ir * 0.72, 0x7c6a58, CHUNK_MAT_OPAQUE, 12, 3);
        near.fillWorldBox(ix - ir * 0.36, iy - 13.5, iz - ir * 0.36, ix + ir * 0.36, iy - 6.5, iz + ir * 0.36, 0x5e544a, CHUNK_MAT_OPAQUE, 10, 2);
        near.fillWorldBox(ix - 1.3, iy - 22, iz + ir * 0.65, ix + 1.3, iy + 1.8, iz + ir * 0.9, 0x1eb4f0, CHUNK_MAT_WATER, 6, 2);
        stampDeciduous(near, ix, iy + 2.8, iz, 8.0, 0x6c4424, 0x76d642, 0x4aa42e, 900 + ix);
      }
      // Deep sky-blue shaded lower cloud sea FAR BELOW (zero projector whiteout!)
      stampClouds(far, [
        [-190, -48, -190, 95, 58], [0, -56, -240, 125, 72], [190, -44, -190, 95, 58],
        [-155, 98, -320, 48, 22], [115, 108, -350, 52, 22],
      ], 0x8cc8f4, 0x5498d8);
      for (const [fx, fy, fz, fr] of [[-115, 34, -220, 26], [105, 56, -260, 32], [-18, 72, -330, 38]] as const) {
        far.fillWorldBox(fx - fr, fy, fz - fr * 0.6, fx + fr, fy + 10, fz + fr * 0.6, 0x4eb44a, CHUNK_MAT_OPAQUE, 10, 3);
        far.fillWorldBox(fx - fr * 0.62, fy - 22, fz - fr * 0.4, fx + fr * 0.62, fy, fz + fr * 0.4, 0x6e7c94, CHUNK_MAT_OPAQUE, 10, 2);
        far.fillWorldBox(fx - 4, fy - 52, fz + fr * 0.5, fx + 4, fy + 6, fz + fr * 0.65, 0x2ec0f8, CHUNK_MAT_WATER, 6, 2);
      }
      break;
    }

    case "bomb-10-downtown": {
      addTee(b, VoxelMat.GRANITE_LIGHT, VoxelMat.METAL_DARK);
      // WATERFRONT PARK & DARK-SLATE METROPOLIS ESPLANADE: open sapphire bay across ENTIRE LEFT (x < -10), lush emerald park & rich charcoal-slate promenade (ZERO white glare!)
      fillCrust(near, -44, 44, -92, 10, (x, z) => {
        const bayEdge = -10 + Math.sin(z * 0.06) * 4.5;
        if (x < bayEdge && z < -8 && z > -54) return -1.8;
        return 0;
      }, (x, y, z) => {
        if (y < -0.5) return { hex: 0x1278be, matFlags: CHUNK_MAT_WATER, vary: 8 };
        if (x > 16) return { hex: 0x48a832, vary: 14 };
        return { hex: (Math.floor(x / 3) + Math.floor(z / 3)) % 2 === 0 ? 0x5e6674 : 0x505866, vary: 6 };
      });
      for (let z = -12; z >= -52; z -= 12) {
        stampDeciduous(near, -22, 0, z, 9.0, 0x6c4828, 0x72cc3e, 0x4ca232, 1000 + z);
        stampDeciduous(near, 22, 0, z, 9.0, 0x6c4828, 0x72cc3e, 0x4ca232, 1050 + z);
        for (const sx of [-14, 14]) {
          near.fillWorldBox(sx - 0.25, 0, z - 0.25, sx + 0.25, 5.5, z + 0.25, 0x3b424e, CHUNK_MAT_OPAQUE, 4, 1);
          near.fillWorldBox(sx - 0.5, 5.5, z - 0.5, sx + 0.5, 6.3, z + 0.5, 0xffe47a, CHUNK_MAT_EMISSIVE, 4, 2);
        }
      }
      near.fillWorldBox(-18.5, 0, -18, -15.5, 1.5, -13, 0xf8c828, CHUNK_MAT_OPAQUE, 6, 2);
      near.fillWorldBox(-18.2, 1.5, -17, -15.8, 2.5, -14.5, 0x98d8f8, CHUNK_MAT_OPAQUE, 4, 1);
      for (let i = 0; i < 11; i++) {
        const sx = -165 + i * 33;
        const sh = 42 + ((i * 29) % 58);
        const col = i % 3 === 0 ? 0xa8c2dc : i % 3 === 1 ? 0xc2d4e8 : 0x90aec8;
        far.fillWorldBox(sx - 11, 0, -245, sx + 11, sh, -225, col, CHUNK_MAT_OPAQUE, 8, 2);
      }
      stampFarMountainChain(far, 120, -350, 115, 0x5c8ab4, 0x7ea2c6, 0xf2f8ff, 0xaad8f6, 1010);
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
      }, (x, y) => {
        if (y < -0.8) return { hex: 0x0e5c9e, matFlags: CHUNK_MAT_WATER, vary: 8 };
        if (y > 5 && Math.abs(x) > 26) return { hex: 0x5882a8, subHex: 0x3e5c7c, vary: 12 };
        return { hex: 0x9cd0f2, subHex: 0x6ba8d8, vary: 10, warm: 0 };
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
      // OPEN RUGGED SIEGE PLAIN & IRON CRAG: wide sunlit battlefield with open valley on LEFT and craggy volcanic ridge rising ONLY on far right!
      fillCrust(near, -44, 44, -92, 10, (x, z) => {
        if (Math.abs(x) < 14 || z > -8) return 0;
        if (x > 22) return Math.min(18, Math.pow((x - 22) / 14, 1.25) * 12) + (fbm2D(x * 0.06, z * 0.06, 1401, 3) - 0.5) * 3.0;
        return (fbm2D(x * 0.04, z * 0.04, 1409, 2) - 0.55) * 3.5;
      }, (x, y, z) => {
        if (Math.abs(x) < 11 && z > -44) return { hex: 0x787c86, vary: 10 };
        return { hex: y > 9 ? 0x985e44 : y > 3 ? 0x686e7a : 0x5a7e3e, vary: 14 };
      });
      near.fillWorldBox(-22, 0, -24, -16, 1.5, -18, 0x784a26, CHUNK_MAT_OPAQUE, 8, 3);
      near.fillWorldBox(-20, 1.5, -22, -18, 9.0, -20, 0x623b1c, CHUNK_MAT_OPAQUE, 8, 3);
      near.fillWorldBox(-19.5, 8.0, -25, -18.5, 9.2, -14, 0x986436, CHUNK_MAT_OPAQUE, 8, 3);
      // Siege battering ram, broken defensive stone ramparts, rubble & flaming iron braziers!
      near.fillWorldBox(15, 0, -22, 22, 2.8, -16, 0x6e4220, CHUNK_MAT_OPAQUE, 8, 3);
      near.fillWorldBox(14, 2.8, -22.5, 23, 4.6, -15.5, 0x8c562c, CHUNK_MAT_OPAQUE, 8, 3);
      for (const [rx, rz] of [[-13, -14], [-15, -34], [13, -32], [15, -46]] as const) {
        near.fillWorldBox(rx - 1.6, 0, rz - 1.4, rx + 1.6, 2.4, rz + 1.4, 0x686e7a, CHUNK_MAT_OPAQUE, 10, 2);
        near.fillWorldBox(rx - 0.8, 2.4, rz - 0.8, rx + 0.8, 3.4, rz + 0.8, 0xff8c24, CHUNK_MAT_EMISSIVE, 6, 3);
      }
      // Monumental fortified stone citadel crown rising dramatically behind the 9 siege walls!
      near.fillWorldBox(-26, 0, -90, 26, 28, -84, 0x5c6270, CHUNK_MAT_OPAQUE, 10, 2);
      near.fillWorldBox(-14, 28, -90, 14, 38, -84, 0x6c7280, CHUNK_MAT_OPAQUE, 10, 2);
      for (const sx of [-24, -12, 0, 12, 24]) {
        near.fillWorldBox(sx - 3, 28, -90, sx + 3, 33, -84, 0x4c5260, CHUNK_MAT_OPAQUE, 8, 2);
        near.fillWorldBox(sx - 1.5, 33, -88, sx + 1.5, 35, -86, 0xff9828, CHUNK_MAT_EMISSIVE, 6, 2);
      }
      stampFarMountainChain(far, -82, -280, 128, 0x6e5a56, 0x7c8698, 0xf2f6ff, 0xb8d8f2, 1414);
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
        const riverX = 25 + Math.sin(z * 0.07) * 5.0;
        if (Math.abs(x - riverX) < 5.5 && z < -8) return -2.0;
        return (fbm2D(x * 0.04, z * 0.04, 1507, 2) - 0.5) * 1.4 * smoothstep(Math.abs(x) / 16);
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
      for (const [mx, mz, mr, mh] of [[-120, -250, 38, 72], [25, -310, 48, 86], [145, -260, 34, 68]] as const) {
        far.fillWorldBox(mx - mr, 0, mz - mr * 0.7, mx + mr, mh * 0.45, mz + mr * 0.7, 0xc8643c, CHUNK_MAT_OPAQUE, 10, 4);
        far.fillWorldBox(mx - mr * 0.7, mh * 0.45, mz - mr * 0.5, mx + mr * 0.7, mh, mz + mr * 0.5, 0xb84c2c, CHUNK_MAT_OPAQUE, 10, 4);
      }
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
        if (Math.abs(x) < 12 && z > -52) return { hex: (Math.floor(x / 4) + Math.floor(z / 4)) % 2 === 0 ? 0xe6d6b4 : 0xd6c49e, vary: 8 };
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
      stampFarMountainChain(far, 98, -295, 106, 0x4c9048, 0x7a8ca6, 0xe8eff8, 0xb4e0f8, 1616);
      stampClouds(far, [[-155, 98, -320, 44, 20], [35, 110, -365, 52, 22], [190, 94, -290, 38, 18]]);
      break;
    }

    case "bomb-19-windmill": {
      addTee(b, VoxelMat.COBBLE, VoxelMat.TIMBER_WARM);
      fillCrust(near, -44, 44, -92, 10, (x, z) => {
        if (x > 13 && x < 23 && z < 8 && z > -86) return -1.5;
        return 0;
      }, (x, y, z) => {
        if (y < -0.6) return { hex: 0x1c94d4, matFlags: CHUNK_MAT_WATER, vary: 6 };
        if (Math.abs(x) < 6 && z > -56) return { hex: 0xc8b89a, vary: 10 };
        if (x < -10 && z < -6 && z > -64) {
          const band = Math.abs(Math.floor(z / 4.5)) % 4;
          const cols = [0xf23842, 0xffd828, 0xa848ec, 0xff7c24];
          return { hex: cols[band], matFlags: CHUNK_MAT_FOLIAGE, vary: 10 };
        }
        if (x > 25 && z < -6 && z > -64) {
          const band = Math.abs(Math.floor(z / 4.5)) % 3;
          const cols = [0xffd828, 0xf23842, 0xff80b4];
          return { hex: cols[band], matFlags: CHUNK_MAT_FOLIAGE, vary: 10 };
        }
        return { hex: 0x62c43a, vary: 14 };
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
      for (let i = 0; i < 32; i++) {
        const a = (i / 32) * Math.PI * 2;
        const rx = Math.cos(a) * 26, rz = -62 + Math.sin(a) * 24;
        b.add(rx, 1.0, rz, 1.4, 2.0, 1.4, i % 2 === 0 ? VoxelMat.SANDSTONE : VoxelMat.GRANITE_LIGHT, VOXEL_FLAG_STATIC_PROP);
        b.add(rx, 2.6, rz, 0.9, 1.2, 0.9, i % 3 === 0 ? VoxelMat.BANNER_RED : i % 3 === 1 ? VoxelMat.BANNER_BLUE : VoxelMat.GOLD, VOXEL_FLAG_STATIC_PROP);
      }
      // OPEN SUNLIT FESTIVAL VALLEY WITH GENTLE ROLLING MEADOWS & CIRCULAR AMPHITHEATRE VISTA (zero flanking walls!)
      fillCrust(near, -44, 44, -92, 10, (x, z) => {
        const dArena = Math.hypot(x / 36, (z + 76) / 34);
        if (dArena < 1.0 || Math.hypot(x / 10, z / 8) < 1.0) return 0;
        return (fbm2D(x * 0.032, z * 0.032, 1901, 2) - 0.45) * 4.0;
      }, (x, _y, z) => {
        const n = noise2D(x * 0.14, z * 0.14, 1909);
        return { hex: n > 0.52 ? 0x68c63e : 0x4eab34, vary: 14 };
      });
      for (const [tx, tz] of [[-26, -16], [-30, -38], [26, -16], [30, -38]] as const) {
        stampDeciduous(near, tx, 2, tz, 9.5, 0x6c442a, 0xff9ad0, 0xf874b8, 1910 + tx);
      }
      for (const [bx, bz, c] of [[-18, -12, 0xf23842], [18, -12, 0x2688f4], [-18, -28, 0xffd024], [18, -28, 0x38cc52]] as const) {
        stampBanner(near, bx, 0, bz, c);
      }
      for (const [hx, hy, hz, c1, c2] of [[-90, 68, -220, 0xf23842, 0xffd828], [105, 76, -240, 0x2692f8, 0xffffff], [-15, 86, -280, 0xa848f0, 0xff8828]] as const) {
        far.fillWorldBox(hx - 12, hy, hz - 12, hx + 12, hy + 18, hz + 12, c1, CHUNK_MAT_OPAQUE, 6, 2);
        far.fillWorldBox(hx - 13, hy + 6, hz - 13, hx + 13, hy + 12, hz + 13, c2, CHUNK_MAT_OPAQUE, 6, 2);
        far.fillWorldBox(hx - 4, hy - 9, hz - 4, hx + 4, hy - 3, hz + 4, 0x8a542c, CHUNK_MAT_OPAQUE, 6, 2);
      }
      stampFarMountainChain(far, 72, -295, 118, 0x429246, 0x728aa6, 0xf6faff, 0xb2e2fa, 1919);
      stampClouds(far, [[-160, 100, -320, 44, 20], [180, 96, -290, 40, 18]]);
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
      // Curved glowing blue-cyan planetary atmosphere horizon FAR BELOW!
      for (let x = -280; x <= 280; x += 28) {
        const curveY = -72 - (x * x) * 0.00055;
        far.fillWorldBox(x - 16, curveY - 18, -320, x + 16, curveY, -170, 0x1664c8, CHUNK_MAT_OPAQUE, 10, 3);
        far.fillWorldBox(x - 16, curveY, -320, x + 16, curveY + 6, -170, 0x48c8ff, CHUNK_MAT_EMISSIVE, 6, 2);
      }
      break;
    }
  }

  return [
    ...near.extractChunks(id + "_near", 96),
    ...far.extractChunks(id + "_far", 280),
  ];
}

