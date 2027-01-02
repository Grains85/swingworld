// ============================================================================
// Blockkaos Story — Region 2: KRISTALLGRUVAN / CRYSTAL MINES (Stages 3, 4, 5)
// Built on the exact same chunked visible-face voxel engine as Region 1.
// Completely distinct biome & silhouettes:
//   - Sunlit open-air terraced Alpine Crystal Quarry & Geode Gorge (650 m+)
//   - Warm ochre-sandstone & dark charcoal-slate cliff terraces (zero dark gloom!)
//   - Colossal 45-68 m glowing turquoise & amethyst crystal spires + sunlit cavern arches
//   - Place 1 (Stage 3): Övergivna Dagbrottet (Abandoned Quarry, timber trestle, twin switches)
//   - Place 2 (Stage 4): Resonanshallen (Crystal Cathedral amphitheater, lagoon, 3 colored pillars)
//   - Place 3 (Stage 5): Kristalldammen & Golemen (Underground Dam, 20 m Crystal Golem, 68 m Spire)
//   - No-cut arrival from Region 1's Emerald Portal at z = +26!
// ============================================================================

import { VoxelBuilder } from "./builder";
import {
  VOXEL_FLAG_BOSS,
  VOXEL_FLAG_DESTRUCTIBLE,
  VOXEL_FLAG_GLOW,
  VOXEL_FLAG_TARGET,
  VoxelMat,
  type VoxelSceneSpec,
} from "./palette";
import { REGION2_ID, REGION2_PLACES, REGION2_QUEST_TARGETS } from "./storyQuest";
import {
  CHUNK_MAT_EMISSIVE,
  CHUNK_MAT_OPAQUE,
  CHUNK_MAT_WATER,
  VoxelVolume,
  type VoxelChunkData,
} from "./voxelChunkMesher";

function hash2(x: number, z: number, seed = 17): number {
  const n = Math.sin(x * 127.1 + z * 311.7 + seed * 74.7) * 43758.5453;
  return n - Math.floor(n);
}

function hash3i(x: number, y: number, z: number, seed = 23): number {
  const n = Math.sin(x * 127.1 + y * 269.5 + z * 419.2 + seed * 53.3) * 43758.5453;
  return n - Math.floor(n);
}

function valueNoise2D(x: number, z: number, seed = 19): number {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const xf = x - xi;
  const zf = z - zi;
  const u = xf * xf * (3 - 2 * xf);
  const v = zf * zf * (3 - 2 * zf);
  const a = hash2(xi, zi, seed);
  const b = hash2(xi + 1, zi, seed);
  const c = hash2(xi, zi + 1, seed);
  const d = hash2(xi + 1, zi + 1, seed);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

function fbm2D(x: number, z: number, seed = 19, octaves = 3): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise2D(x * freq, z * freq, seed + i * 31) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.02;
  }
  return sum / norm;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp((x - e0) / Math.max(0.0001, e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

// Distinct warm-sandstone, charcoal-slate, glowing cyan & amethyst palettes (NOT a green valley!)
const PAL_SLATE = [0x7c93a5, 0x8ca3b5, 0x6f8698, 0x9ab0c0] as const;
const PAL_SANDSTONE = [0xe8c78f, 0xdcb57a, 0xf0d29e, 0xcfa66a] as const;
const PAL_QUARRY_FLOOR = [0xe5cfa8, 0xd9c096, 0xeddbb8, 0xcfb488] as const;
const PAL_TIMBER = [0x8b5a2b, 0x7a4d23, 0x9c6835, 0x6b411c] as const;
const PAL_CYAN_CRYSTAL = [0x22e8ff, 0x45f2ff, 0x0ed0eb, 0x80f8ff] as const;
const PAL_AMETHYST = [0xc054ff, 0xd478ff, 0xa238e6, 0xe69eff] as const;
const PAL_LAGOON = [0x14c8e6, 0x24d8f2, 0x0eb5d4] as const;

export const REGION2_WATER_LEVEL = 5.5;

/** Heightfield for Region 2: terraced canyon corridor flanked by soaring 95-145m jagged crystal peaks! */
export function region2GroundY(x: number, z: number): number {
  const nz = -z; // positive distance north into the gorge (0 -> 340+)
  // Continuous canyon floor profile (z=+48 down to z=-340):
  //   Arrival & Tee 4 plateau (nz < 18): y = 12.0
  //   Place 1 Quarry pit (nz = 24..82): recessed quarry bench y = 6.8
  //   Place 2 Resonance Hall (nz = 96..205): Tee 5 rim y = 8.0, shimmering cyan lagoon bowl y = 3.2 (nz=132..162), pillar dais y = 10.5
  //   Place 3 Crystal Dam & Golem (nz = 215..330): Tee 6 dam overlook y = 14.0, azure reservoir y = 3.5 (nz=250..280), boss dam plaza y = 16.5
  let floorY = 12.0;
  // Pit dip for Place 1 Quarry
  const pitT = smoothstep(14, 28, nz) * (1 - smoothstep(74, 92, nz));
  floorY -= pitT * 5.2;
  // Step down to Resonance Hall level (y = 8.0) around nz = 92..195
  const hallT = smoothstep(84, 102, nz) * (1 - smoothstep(192, 214, nz));
  floorY = floorY * (1 - hallT) + 8.0 * hallT;
  // Lagoon basin inside Resonance Hall (water at y=5.5, bed at y=3.0)
  const lagoonT = smoothstep(126, 138, nz) * (1 - smoothstep(158, 168, nz)) * (1 - smoothstep(16, 29, Math.abs(x)));
  floorY -= lagoonT * 5.0;
  // Raised pillar terrace at north end of Resonance Hall
  const daisT = smoothstep(162, 170, nz) * (1 - smoothstep(194, 206, nz));
  floorY += daisT * 2.5;
  // Step up to Place 3 Dam Overlook (y = 14.0) & Boss Plateau (y = 16.5)
  const p3T = smoothstep(198, 218, nz);
  floorY = floorY * (1 - p3T) + 14.0 * p3T;
  // Azure Dam Reservoir between Tee 6 overlook (nz=246) and Dam Wall (nz=280)
  const resT = smoothstep(245, 255, nz) * (1 - smoothstep(276, 284, nz)) * (1 - smoothstep(22, 36, Math.abs(x)));
  floorY -= resT * 11.0;
  // Monumental Boss Vault plateau north of Dam Wall
  floorY += smoothstep(278, 288, nz) * 2.5;

  // Asymmetric stepped 40-90m quarry cliffs & distant alpine crystal peaks surrounding the entire gorge (zero void!)
  const absX = Math.abs(x);
  const quarryWiden = (1 - smoothstep(68, 108, nz)) * 13.0;
  const damWiden = smoothstep(218, 250, nz) * 9.0;
  const asym = Math.sin(z * 0.019) * 11.0 + Math.cos(z * 0.043) * 5.5;
  const buttress = Math.max(0, Math.sin(z * 0.065 + (x > 0 ? 0.5 : 2.1))) * 7.5;
  const effX = Math.max(0, absX - quarryWiden - damWiden + (x > 0 ? asym * 0.55 : -asym * 0.55) + buttress);
  const innerCliff = smoothstep(28, 92, effX) * 74.0;
  const outerPeaks = smoothstep(86, 250, absX) * 86.0;
  const northBackdrop = smoothstep(332, 500, nz) * 96.0;
  const southBackdrop = smoothstep(42, 185, z) * 90.0;

  const ridgeNoise = fbm2D(x * 0.013, z * 0.013, 709, 3);
  const crag = (ridgeNoise - 0.25) * (34.0 * smoothstep(26, 85, absX) + 42.0 * smoothstep(305, 450, nz) + 28.0 * smoothstep(38, 140, z));

  let y = floorY + innerCliff + outerPeaks + northBackdrop + southBackdrop + Math.max(0, crag);
  // 6 overlapping sculptural crystal mountain masses across 3 depth layers (replaces uniform staircase bowl!)
  const r2Peaks: Array<[number, number, number, number, number]> = [
    [-115, -45, 72, 90, 58],   // West Quarry Massif
    [125, -80, 82, 95, 64],    // East Sunlit Ridge
    [-140, -210, 92, 110, 82], // NW Resonance Peak
    [135, -240, 88, 105, 78],  // NE Dam Crag
    [-190, -410, 155, 160, 138], // Far NW Snow Spire
    [160, -430, 165, 160, 146],  // Far NE Glacier Massif
  ];
  let peakBoost = 0;
  for (const [px, pz, rx, rz, ph] of r2Peaks) {
    const d = Math.hypot((x - px) / rx, (z - pz) / rz);
    if (d < 1.35) { const w = 1 - smoothstep(0.10, 1.32, d); peakBoost = Math.max(peakBoost, w * w * ph); }
  }
  y += peakBoost * 0.55;
  // Subtle broken quarry ledges ONLY on Place 1 west/east walls (never long regular staircases!)
  if (absX > 42 && absX < 74 && z < 10 && z > -86 && ridgeNoise > 0.42) {
    y = Math.round(y / 4.0) * 4.0;
  }
  return Math.max(2.0, y);
}

/** Build a soaring faceted crystal spire cluster (completely distinct silhouette!) */
function buildCrystalSpire(
  vol: VoxelVolume,
  cx: number,
  baseY: number,
  cz: number,
  radius: number,
  height: number,
  tiltX: number,
  tiltZ: number,
  pal: readonly number[],
): void {
  const steps = Math.max(6, Math.ceil(height / 1.4));
  for (let i = 0; i <= steps; i++) {
    const frac = i / steps;
    const y = baseY + frac * height;
    const r = radius * (1 - frac * 0.88);
    const ox = cx + tiltX * frac * height;
    const oz = cz + tiltZ * frac * height;
    const col = pal[Math.floor(hash3i(Math.round(ox), i, Math.round(oz), 41) * pal.length)];
    const mat = frac > 0.35 ? CHUNK_MAT_EMISSIVE : CHUNK_MAT_OPAQUE;
    vol.fillWorldBox(ox - r, y, oz - r, ox + r, y + 1.6, oz + r, col, mat, 10);
  }
}

/** Build a sunlit arched stone cavern rib spanning the gorge overhead (lets bright midday sun pour through!) */
function buildCavernArch(vol: VoxelVolume, zCenter: number, spanX: number, archTopY: number, thickness = 7): void {
  for (let x = -spanX; x <= spanX; x += 2.0) {
    const t = x / spanX;
    const archY = archTopY - t * t * (archTopY - 28);
    vol.fillMasonryBox(
      x - 1.5, archY - thickness * 0.6, zCenter - thickness * 0.5,
      x + 1.5, archY + thickness * 0.5, zCenter + thickness * 0.5,
      PAL_SLATE,
      10,
    );
    // Hanging amethyst crystal stalactites under the arch flanks
    if (Math.abs(x) > 16 && Math.abs(x) < spanX - 8 && Math.abs(Math.round(x)) % 12 === 0) {
      buildCrystalSpire(vol, x, archY - 11, zCenter, 1.4, 9.5, 0, 0, PAL_AMETHYST);
    }
  }
}

/** Place 1 (Stage 3): Abandoned Quarry — Arrival Portal, Timber Minecart Trestle, Quarry Crane & Crystal Clusters */
function buildPlace1Quarry(vol: VoxelVolume): void {
  // 1. Arrival Emerald Portal Arch behind Tee 4 (z = +24) for seamless no-cut arrival from Region 1!
  const py = 12.0;
  const pz = 24.0;
  vol.fillMasonryBox(-7.5, py, pz - 1.5, -4.5, py + 14.0, pz + 1.5, PAL_SLATE, 10);
  vol.fillMasonryBox(4.5, py, pz - 1.5, 7.5, py + 14.0, pz + 1.5, PAL_SLATE, 10);
  vol.fillWorldBox(-8.0, py + 13.5, pz - 1.8, 8.0, py + 15.8, pz + 1.8, 0xffd238, CHUNK_MAT_EMISSIVE, 6);
  vol.fillWorldBox(-4.3, py + 0.5, pz - 0.4, 4.3, py + 13.2, pz + 0.4, 0x26f0c8, CHUNK_MAT_EMISSIVE, 8);

  // 2. Timber Minecart Trestle Bridge spanning across the Quarry Pit at z = -48 (x = -26..+26)
  const trY = 7.0;
  const trZ = -48;
  // Wooden support bents
  for (const bx of [-22, -11, 0, 11, 22]) {
    vol.fillMasonryBox(bx - 1.0, 2.0, trZ - 2.2, bx + 1.0, trY, trZ + 2.2, PAL_TIMBER, 8);
  }
  // Trestle deck & twin iron minecart rails
  vol.fillMasonryBox(-28, trY - 0.6, trZ - 2.8, 28, trY + 0.4, trZ + 2.8, PAL_TIMBER, 8);
  vol.fillWorldBox(-28, trY + 0.4, trZ - 1.3, 28, trY + 0.85, trZ - 0.7, 0xdbeafe, CHUNK_MAT_OPAQUE, 4);
  vol.fillWorldBox(-28, trY + 0.4, trZ + 0.7, 28, trY + 0.85, trZ + 1.3, 0xdbeafe, CHUNK_MAT_OPAQUE, 4);

  // 3. Tall Timber Quarry Crane on East Pit Rim (x = 24, z = -42) holding the optional Golden Lantern side target!
  vol.fillMasonryBox(24, 6.0, -44, 28, 23.0, -40, PAL_TIMBER, 10);
  vol.fillMasonryBox(18, 21.5, -43, 29, 23.2, -41, PAL_TIMBER, 8); // jib arm reaching over pit
  vol.fillWorldBox(21.7, 17.5, -42.3, 22.3, 21.5, -41.7, 0x334155, CHUNK_MAT_OPAQUE, 4); // cable

  // 4. Quarry Crusher Millhouse on West Rim (x = -26, z = -56) with glowing cyan ore hopper
  vol.fillMasonryBox(-32, 6.0, -64, -21, 18.0, -50, PAL_SLATE, 10);
  vol.fillMasonryBox(-33, 18.0, -65, -20, 20.0, -49, PAL_SANDSTONE, 10);
  vol.fillWorldBox(-24, 11.0, -50.2, -20.5, 15.0, -49.2, 0x22e8ff, CHUNK_MAT_EMISSIVE, 6);

  // 5. Dramatic flanking Giant Cyan & Amethyst Crystal Spires framing the Quarry Vista (uncropped below HUD!)
  buildCrystalSpire(vol, -26, 10, -72, 4.2, 34, 0.14, 0.04, PAL_CYAN_CRYSTAL);
  buildCrystalSpire(vol, -19, 8, -76, 2.8, 22, 0.22, -0.05, PAL_AMETHYST);
  buildCrystalSpire(vol, 28, 10, -68, 4.5, 36, -0.15, 0.05, PAL_CYAN_CRYSTAL);
  buildCrystalSpire(vol, 20, 8, -74, 2.6, 21, -0.2, 0.04, PAL_AMETHYST);
  // Warm golden mine lanterns along Tee 4 rim (kept clear of center sightline)
  for (const [lx, lz] of [[-12, -10], [12, -10], [-16, -32], [16, -32]]) {
    const ly = region2GroundY(lx, lz);
    vol.fillWorldBox(lx - 0.3, ly, lz - 0.3, lx + 0.3, ly + 4.0, lz + 0.3, 0x5c3a1e, CHUNK_MAT_OPAQUE, 4);
    vol.fillWorldBox(lx - 0.5, ly + 3.6, lz - 0.5, lx + 0.5, ly + 4.6, lz + 0.5, 0xffdf6b, CHUNK_MAT_EMISSIVE, 4);
  }
}


/** Place 2 (Stage 4): Resonance Hall — Sunlit Open-Roof Crystal Cathedral, Lagoon, Colonnades & Resonance Arch */
function buildPlace2ResonanceHall(vol: VoxelVolume): void {
  // 1. Stepped circular amphitheater stone rim around the shimmering cyan lagoon (z = -132..-164)
  for (const sx of [-1, 1]) {
    const cx = sx * 26;
    // Cathedral colonnade pillars along the east & west amphitheater walls (leaving wide sunlit sky opening!)
    for (const cz of [-128, -144, -160, -176, -192]) {
      vol.fillMasonryBox(cx - 2.6, 4.0, cz - 2.6, cx + 2.6, 26.0, cz + 2.6, PAL_SLATE, 10);
      vol.fillMasonryBox(cx - 3.2, 25.0, cz - 3.2, cx + 3.2, 27.5, cz + 3.2, PAL_SANDSTONE, 8);
      // Glowing cyan & amethyst crystal sconces mounted on each cathedral pillar
      const col = cz % 32 === 0 ? 0x22e8ff : 0xd478ff;
      vol.fillWorldBox(cx - sx * 2.9, 15.0, cz - 0.9, cx - sx * 2.3, 18.5, cz + 0.9, col, CHUNK_MAT_EMISSIVE, 6);
    }
    // Flanking amethyst crystal clusters bursting out of the amphitheater walls
    buildCrystalSpire(vol, sx * 30, 12, -150, 3.6, 28, -sx * 0.22, 0.04, PAL_AMETHYST);
    buildCrystalSpire(vol, sx * 28, 10, -184, 4.0, 32, -sx * 0.16, -0.04, PAL_CYAN_CRYSTAL);
  }

  // 2. Monumental stepped dais & 3 carved stone pedestals for the Cyan, Amethyst & Gold Resonance Pillars!
  vol.fillMasonryBox(-24, 6.0, -184, 24, 10.5, -165, PAL_SANDSTONE, 10);
  vol.fillMasonryBox(-21, 10.5, -181, 21, 11.4, -168, PAL_SLATE, 8);
  for (const [px, pz, trimCol] of [[-16, -172, 0x22e8ff], [0, -178, 0xd478ff], [16, -172, 0xffd84d]] as const) {
    vol.fillMasonryBox(px - 3.0, 10.5, pz - 3.0, px + 3.0, 13.0, pz + 3.0, PAL_SLATE, 8);
    vol.fillWorldBox(px - 3.2, 12.6, pz - 3.2, px + 3.2, 13.3, pz + 3.2, trimCol, CHUNK_MAT_EMISSIVE, 6);
  }

  // 3. Grand Cathedral Resonance Vault Archway behind the pillars (z = -194) framing the distant 68m Crystal Spire!
  vol.fillMasonryBox(-22, 10.0, -197, -14, 43.0, -191, PAL_SLATE, 10);
  vol.fillMasonryBox(14, 10.0, -197, 22, 43.0, -191, PAL_SLATE, 10);
  vol.fillMasonryBox(-24, 41.0, -198, 24, 46.0, -190, PAL_SANDSTONE, 10);
  vol.fillWorldBox(-14, 42.5, -194.8, 14, 44.5, -193.2, 0x22e8ff, CHUNK_MAT_EMISSIVE, 6);

  // 4. Stepped stone boardwalk along Tee 5 amphitheater lip + glowing crystal stepping stones across the lagoon!
  vol.fillMasonryBox(-12, 7.0, -124, 12, 8.2, -112, PAL_SANDSTONE, 8);
  for (const sz of [-138, -146, -154]) {
    vol.fillMasonryBox(-3.0, 4.5, sz - 2.0, 3.0, 6.2, sz + 2.0, PAL_SANDSTONE, 6);
  }
}


/** Place 3 (Stage 5): Crystal Dam, Azure Reservoir, Twin Spillways, Sky Elevator Frame & 68m Crystal Spire */
function buildPlace3CrystalDamAndVault(vol: VoxelVolume): void {
  // 1. Monumental Stepped Crystal Dam Wall spanning the azure reservoir (z = -280..-288)
  vol.fillMasonryBox(-34, 4.0, -288, 34, 16.5, -280, PAL_SLATE, 10);
  vol.fillMasonryBox(-34, 15.5, -288, 34, 17.0, -279, PAL_SANDSTONE, 8);
  // Twin glowing turquoise spillway waterfalls pouring down the front of the dam into the azure reservoir!
  for (const sx of [-19, 19]) {
    vol.fillWorldBox(sx - 3.2, 5.2, -280.2, sx + 3.2, 16.2, -278.6, 0x22e8ff, CHUNK_MAT_WATER, 8);
    vol.fillWorldBox(sx - 3.8, 5.0, -278.8, sx + 3.8, 6.6, -276.0, 0xe8fbff, CHUNK_MAT_WATER, 6);
  }
  // Stepped sandstone approach pier on Tee 6 side (z = -246..-230)
  vol.fillMasonryBox(-12, 12.0, -246, 12, 14.2, -228, PAL_SANDSTONE, 8);

  // 2. Monumental Boss Vault Twin Obelisk Pylons & Sky Elevator Frame behind the 20m Crystal Golem!
  for (const sx of [-1, 1]) {
    const ox = sx * 18;
    vol.fillMasonryBox(ox - 4.0, 16.0, -308, ox + 4.0, 44.0, -300, PAL_SLATE, 10);
    vol.fillMasonryBox(ox - 4.6, 42.5, -308.6, ox + 4.6, 45.0, -299.4, PAL_SANDSTONE, 8);
    vol.fillWorldBox(ox - 1.2, 24.0, -300.2, ox + 1.2, 38.0, -299.4, 0x22e8ff, CHUNK_MAT_EMISSIVE, 6);
    vol.fillWorldBox(ox - 1.6, 45.0, -305.6, ox + 1.6, 49.5, -302.4, 0xffd238, CHUNK_MAT_EMISSIVE, 6);
  }
  // Sky Elevator Arch Frame set cleanly behind the Golem (z = -314, dormant stone while Golem stands)
  vol.fillMasonryBox(-13, 16.5, -316, -10, 40.0, -312, PAL_SANDSTONE, 8);
  vol.fillMasonryBox(10, 16.5, -316, 13, 40.0, -312, PAL_SANDSTONE, 8);
  vol.fillMasonryBox(-14, 39.0, -316.5, 14, 42.0, -311.5, PAL_SANDSTONE, 8);
  vol.fillWorldBox(-12, 41.5, -315.5, 12, 42.6, -312.5, 0xffd238, CHUNK_MAT_EMISSIVE, 6);
  // 3. Raised Obsidian Boss Dais under the 20m Crystal Golem
  vol.fillMasonryBox(-11, 16.5, -300, 11, 18.0, -289, PAL_SLATE, 8);

  // 4. Overhead sunlit stone cavern arches & Colossal 68m Turquoise Crystal Spire soaring behind the Vault!
  buildCavernArch(vol, -104, 52, 52, 6);
  buildCavernArch(vol, -162, 68, 72, 9);
  buildCavernArch(vol, -224, 58, 56, 6);
  buildCrystalSpire(vol, 0, 16, -326, 9.5, 68, 0.02, 0.0, PAL_CYAN_CRYSTAL);
  buildCrystalSpire(vol, -18, 16, -320, 5.5, 44, -0.18, 0.04, PAL_AMETHYST);
  buildCrystalSpire(vol, 18, 16, -320, 5.5, 46, 0.18, 0.04, PAL_AMETHYST);
}


function buildInnerGorgeTerrain(): VoxelChunkData[] {
  const vol = new VoxelVolume(1.0);
  const xMin = -112;
  const xMax = 112;
  const zMin = -344;
  const zMax = 48;

  // Every interior sample is also a neighbour of four other cells.
  // Include a one-cell border to keep the original cliff depths at the edges.
  const columns = xMax - xMin + 3;
  const heights = new Int32Array(columns * (zMax - zMin + 3));
  let sample = 0;
  for (let z = zMin - 1; z <= zMax + 1; z++) {
    for (let x = xMin - 1; x <= xMax + 1; x++) heights[sample++] = Math.round(region2GroundY(x, z));
  }
  for (let z = zMin; z <= zMax; z++) {
    for (let x = xMin; x <= xMax; x++) {
      const i = (z - zMin + 1) * columns + x - xMin + 1;
      const topY = heights[i];
      const minNb = Math.min(heights[i + 1], heights[i - 1], heights[i + columns], heights[i - columns]);
      const depth = Math.max(2, Math.min(14, topY - minNb + 2));

      const isLagoon = topY < REGION2_WATER_LEVEL && Math.abs(x) < 34 && z < -128 && z > -288;
      const isSteep = topY - minNb >= 3;
      const strataWarp = (fbm2D(x * 0.024, z * 0.024, 313, 2) - 0.5) * 14.0;
      const band = Math.floor((topY + strataWarp) / 11) % 3;

      for (let dy = 0; dy < depth; dy++) {
        const gy = topY - dy;
        let hex: number;
        if (dy === 0 && !isSteep && Math.abs(x) < 32) {
          // Sunlit warm ochre-sandstone quarry & cavern floor (bright & projector-readable!)
          hex = PAL_QUARRY_FLOOR[Math.floor(hash3i(x, gy, z, 11) * PAL_QUARRY_FLOOR.length)];
        } else if (dy === 0 && !isSteep && Math.abs(x) >= 32 && Math.abs(x) < 62 && hash3i(x, gy, z, 91) > 0.72) {
          hex = 0x5ca84c;
        } else if (band === 0) {
          hex = PAL_SANDSTONE[Math.floor(hash3i(x, gy, z, 29) * PAL_SANDSTONE.length)];
        } else {
          hex = PAL_SLATE[Math.floor(hash3i(x, gy, z, 47) * PAL_SLATE.length)];
        }
        vol.setCellHex(x, gy, z, hex, CHUNK_MAT_OPAQUE, 4, 2);
      }

      if (isLagoon) {
        const wy = Math.round(REGION2_WATER_LEVEL);
        const wHex = PAL_LAGOON[Math.floor(hash3i(x, wy, z, 67) * PAL_LAGOON.length)];
        vol.setCellHex(x, wy, z, wHex, CHUNK_MAT_WATER, 8, 2);
      }
    }
  }

  buildPlace1Quarry(vol);
  buildPlace2ResonanceHall(vol);
  buildPlace3CrystalDamAndVault(vol);
  return vol.extractChunks("r2-gorge", 112);
}

function buildOuterCrystalMountains(): VoxelChunkData[] {
  const vol = new VoxelVolume(4.0);
  const step = 4;
  for (let z = -560; z <= 240; z += step) {
    for (let x = -480; x <= 480; x += step) {
      if (x >= -108 && x <= 108 && z >= -340 && z <= 44) continue;
      const topY = Math.round(region2GroundY(x, z) / step) * step;
      const isSnowPeak = topY > 98;
      const isAmethystVein = hash3i(x, topY, z, 83) > 0.91 && topY > 55;
      const hex = isSnowPeak
        ? 0xe8f4ff
        : isAmethystVein
          ? PAL_AMETHYST[Math.floor(hash3i(x, topY, z, 91) * PAL_AMETHYST.length)]
          : topY % 16 === 0
            ? PAL_SANDSTONE[Math.floor(hash3i(x, topY, z, 97) * PAL_SANDSTONE.length)]
            : PAL_SLATE[Math.floor(hash3i(x, topY, z, 101) * PAL_SLATE.length)];
      const mat = isAmethystVein ? CHUNK_MAT_EMISSIVE : CHUNK_MAT_OPAQUE;
      const gx = Math.round(x / step), gz = Math.round(z / step), gyTop = Math.round(topY / step);
      for (let d = 0; d < 4; d++) { vol.setCellHex(gx, gyTop - d, gz, d === 0 ? hex : 0x6c7d94, d === 0 ? mat : CHUNK_MAT_OPAQUE, 8, 3); }
    }
  }
  return vol.extractChunks("r2-outer", 260);
}

let cachedRegion2Chunks: VoxelChunkData[] | null = null;
export function installMineChunks(chunks: VoxelChunkData[]): VoxelChunkData[] {
  return cachedRegion2Chunks ??= chunks;
}

export function getRegion2Chunks(): VoxelChunkData[] {
  if (!cachedRegion2Chunks) {
    cachedRegion2Chunks = [...buildInnerGorgeTerrain(), ...buildOuterCrystalMountains()];
  }
  return cachedRegion2Chunks;
}

function buildRegion2Destructibles(b: VoxelBuilder): void {
  // === PLACE 1: Twin Red/Gold Track Switches + Optional Crane Golden Lantern ===
  for (const sw of [REGION2_QUEST_TARGETS.switchLeft, REGION2_QUEST_TARGETS.switchRight]) {
    // Stone base pedestal
    for (let dx = -1; dx <= 1; dx++) {
      b.add(sw.x + dx * 1.1, sw.y - 1.1, sw.z, 1.1, 1.1, 1.4, VoxelMat.STONE, VOXEL_FLAG_DESTRUCTIBLE, sw.tag);
    }
    // Tall vibrant glowing Red & Gold Switch Lever Box (super readable from Tee 4!)
    for (let dy = 0; dy <= 3; dy++) {
      const mat = dy === 3 ? VoxelMat.GOLD : dy === 1 ? VoxelMat.SNOW : VoxelMat.TNT;
      b.add(sw.x, sw.y + dy * 1.15, sw.z, 2.2, 1.15, 2.0, mat, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_GLOW | VOXEL_FLAG_TARGET, sw.tag);
    }
  }
  // Optional Side Target 1: Hanging Quarry Crane Golden Lantern (+50 XP)
  const sc = REGION2_QUEST_TARGETS.sideCrane;
  b.add(sc.x, sc.y, sc.z, 2.6, 2.6, 2.6, VoxelMat.GOLD, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_GLOW | VOXEL_FLAG_TARGET, sc.tag);

  // === PLACE 2: Three Towering Colored Resonance Crystal Pillars (Cyan, Magenta, Gold) + Geode Side Target ===
  const pillars: Array<[{ x: number; y: number; z: number; tag: string }, (typeof VoxelMat)[keyof typeof VoxelMat]]> = [
    [REGION2_QUEST_TARGETS.pillarCyan, VoxelMat.CRYSTAL_CYAN],
    [REGION2_QUEST_TARGETS.pillarMagenta, VoxelMat.CRYSTAL_MAGENTA],
    [REGION2_QUEST_TARGETS.pillarGold, VoxelMat.GOLD],
  ];
  for (const [pt, mat] of pillars) {
    for (let dy = -3; dy <= 5; dy++) {
      const w = dy > 3 ? 2.0 : 3.0;
      b.add(pt.x, pt.y + dy * 1.35, pt.z, w, 1.35, w, dy === 5 ? VoxelMat.GOLD : mat, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_GLOW | VOXEL_FLAG_TARGET, pt.tag);
    }
  }
  // The vault slides vertically into the floor behind the three pedestals.
  // Keep the moving parts decorative so they never spoil a shot at a pillar.
  const gate = "vault-door";
  for (let x=-13;x<=13;x+=2) {
    b.add(x,25,-193,2,32,1.8,x%4===1 || x%4===-1 ? VoxelMat.SLATE_BLUE : VoxelMat.STONE_DARK,0,gate);
  }
  for (const y of [12,25,36,40]) b.add(0,y,-191.9,28,.65,.5,VoxelMat.GOLD,0,gate);
  for (const [i,[pt,mat]] of pillars.entries()) {
    const x = (i-1)*8;
    b.add(x,30,-191.6,6,6,.95,VoxelMat.OBSIDIAN,0,gate);
    b.add(x,30,-191,5,5,.5,VoxelMat.METAL_DARK,0,gate);
    b.add(x,26.9,-190.8,3,.65,.7,mat,0,gate);
    // Each jewel starts inside the door and moves into its socket on hit.
    for (let row=-2;row<=2;row++)
      b.add(x,30+row*.88,-193,4.4-1.6*Math.abs(row),.88,.8,mat,0,"vault-"+pt.tag);
  }
  const sg = REGION2_QUEST_TARGETS.sideGeode;
  b.add(sg.x, sg.y, sg.z, 2.8, 2.8, 2.8, VoxelMat.CRYSTAL_MAGENTA, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_GLOW | VOXEL_FLAG_TARGET, sg.tag);

  // === PLACE 3: 26m HEROIC ARTICULATED CRYSTAL GOLEM COLOSSUS (17m shoulders, 60-65% of Tee 6 frame!) ===
  const sl = REGION2_QUEST_TARGETS.shoulderLeft;
  const sr = REGION2_QUEST_TARGETS.shoulderRight;
  const gc = REGION2_QUEST_TARGETS.golemCore;
  const BF = VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_BOSS;
  const BFG = BF | VOXEL_FLAG_GLOW;
  const gz = -294.0;
  // 1. TWO MASSIVE SEPARATED ARMORED LEGS
  for (const sx of [-1, 1]) {
    const lx = sx * 4.8;
    b.add(lx, 19.0, gz + 0.4, 4.4, 2.2, 5.0, VoxelMat.STONE, BF, "r2-golem-body");
    b.add(lx, 21.8, gz, 3.6, 3.8, 4.0, VoxelMat.STONE, BF, "r2-golem-body");
    b.add(lx, 23.4, gz + 2.0, 3.8, 1.7, 1.2, VoxelMat.GOLD, BFG, "r2-golem-body");
    b.add(lx, 25.6, gz, 4.0, 3.6, 4.2, VoxelMat.STONE, BF, "r2-golem-body");
  }
  // 2. PELVIS & GOLDEN BELT
  b.add(0, 28.4, gz, 11.6, 2.4, 4.6, VoxelMat.OBSIDIAN, BF, "r2-golem-body");
  b.add(0, 28.4, gz + 2.4, 4.4, 1.8, 1.2, VoxelMat.GOLD, BFG, "r2-golem-body");
  // 3. BROAD HEROIC ARMORED TORSO + RECESSED GLOWING CYAN CRYSTAL HEART!
  b.add(0, 33.4, gz - 1.2, 14.0, 8.2, 2.8, VoxelMat.STONE, BF, "r2-golem-body");
  b.add(-5.2, 33.4, gz + 0.9, 3.8, 8.2, 3.6, VoxelMat.STONE, BF, "r2-golem-body");
  b.add(5.2, 33.4, gz + 0.9, 3.8, 8.2, 3.6, VoxelMat.STONE, BF, "r2-golem-body");
  b.add(0, 37.0, gz + 2.0, 12.8, 1.6, 1.6, VoxelMat.GOLD, BFG, "r2-golem-body");
  b.add(0, 29.8, gz + 2.0, 9.6, 1.4, 1.4, VoxelMat.GOLD, BFG, "r2-golem-body");
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      b.add(gc.x + dx * 1.55, gc.y + dy * 1.55, gc.z, 1.6, 1.6, 2.4, VoxelMat.CRYSTAL_CYAN, BFG | VOXEL_FLAG_TARGET, gc.tag);
    }
  }
  // Sliding halves protect the reusable heart. Leave collision on the
  // original core, including when a player tests the closed shield.
  for (const sign of [-1,1]) {
    const tag = "golem-shield";
    b.add(sign*1.35,gc.y,-290.65,2.7,5.5,.55,VoxelMat.METAL_DARK,0,tag);
    b.add(sign*.28,gc.y,-290.29,.5,5.5,.2,VoxelMat.GOLD,0,tag);
    b.add(sign*1.45,gc.y,-290.28,1.3,1.3,.24,VoxelMat.CRYSTAL_MAGENTA,0,tag);
  }
  for (let i=0;i<5;i++)
    b.add(i%2 ? .4 : -.25,gc.y-2+i,-292,1.05,1,.28,VoxelMat.OBSIDIAN,0,"golem-crack");

  // 4. 17m SHOULDER SPAN + TOWERING AMETHYST CRYSTAL PAULDRONS (Phase 1 Targets!)
  b.add(-8.6, 35.6, gz, 3.8, 4.4, 4.8, VoxelMat.OBSIDIAN, BF, "r2-golem-body");
  b.add(8.6, 35.6, gz, 3.8, 4.4, 4.8, VoxelMat.OBSIDIAN, BF, "r2-golem-body");
  for (const sh of [sl, sr]) {
    const sx = sh.x;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = 0; dy <= 2; dy++) {
        b.add(sx + dx * 1.35, sh.y + (dy - 1) * 1.45, sh.z, 1.45, 1.5, 3.8, dy === 2 ? VoxelMat.GOLD : VoxelMat.CRYSTAL_MAGENTA, BFG | VOXEL_FLAG_TARGET, sh.tag);
      }
    }
  }
  // 5. MASSIVE FLOATING ARTICULATED AMETHYST & GOLD FISTS
  for (const sx of [-1, 1]) {
    const fx = sx * 12.6;
    b.add(fx, 32.0, gz + 0.6, 3.6, 2.6, 3.4, VoxelMat.STONE, BF, "r2-golem-body");
    b.add(fx, 27.4, gz + 1.4, 5.2, 5.2, 4.8, VoxelMat.CRYSTAL_MAGENTA, BFG, "r2-golem-body");
    b.add(fx, 27.6, gz + 3.8, 4.8, 2.2, 1.2, VoxelMat.GOLD, BFG, "r2-golem-body");
    b.add(fx, 24.2, gz + 1.8, 2.8, 1.8, 2.6, VoxelMat.CRYSTAL_CYAN, BFG, "r2-golem-body");
  }
  // 6. HEROIC SCULPTED HEAD + FIERCE CYAN VISOR EYES + 3-PRONGED CROWN (top at y=46m!)
  b.add(0, 38.4, gz, 4.2, 1.8, 3.2, VoxelMat.OBSIDIAN, BF, "r2-golem-body");
  b.add(0, 41.2, gz + 0.2, 6.4, 4.6, 4.8, VoxelMat.STONE, BF, "r2-golem-body");
  b.add(0, 42.8, gz + 2.6, 6.8, 1.1, 1.2, VoxelMat.GOLD, BFG, "r2-golem-body");
  b.add(0, 39.4, gz + 2.5, 5.0, 1.1, 1.1, VoxelMat.GOLD, BFG, "r2-golem-body");
  b.add(-1.7, 41.2, gz + 2.7, 1.9, 1.4, 1.1, VoxelMat.CRYSTAL_CYAN, BFG, "r2-golem-body");
  b.add(1.7, 41.2, gz + 2.7, 1.9, 1.4, 1.1, VoxelMat.CRYSTAL_CYAN, BFG, "r2-golem-body");
  b.add(0, 45.2, gz + 0.2, 1.8, 3.6, 1.8, VoxelMat.CRYSTAL_MAGENTA, BFG, "r2-golem-body");
  b.add(-2.4, 44.5, gz + 0.2, 1.3, 2.4, 1.3, VoxelMat.GOLD, BFG, "r2-golem-body");
  b.add(2.4, 44.5, gz + 0.2, 1.3, 2.4, 1.3, VoxelMat.GOLD, BFG, "r2-golem-body");
  // Optional Side Target 3: Cracked Dam Valve (+50 XP)
  const sd = REGION2_QUEST_TARGETS.sideDam;
  b.add(sd.x, sd.y, sd.z, 2.8, 2.8, 2.8, VoxelMat.TNT, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_GLOW | VOXEL_FLAG_TARGET, sd.tag);
}

export function buildRegion2StoryStage(stageIndex: number): VoxelSceneSpec {
  const local = clamp(Math.floor(stageIndex) - 3, 0, REGION2_PLACES.length - 1);
  const place = REGION2_PLACES[local];
  const b = new VoxelBuilder(2000 + local * 101);
  buildRegion2Destructibles(b);
  const terrainChunks = getRegion2Chunks();

  return {
    mode: "story",
    stageId: place.stageId,
    stageIndex,
    stageCount: 15,
    titleSv: place.title.sv,
    titleEn: place.title.en,
    subtitleSv: place.subtitle.sv,
    subtitleEn: place.subtitle.en,
    objectiveSv: place.dialogue.start.sv,
    objectiveEn: place.dialogue.start.en,
    sunDir: [0.42, 0.90, 0.36],
    skyTopHex: 0x2698f5,
    skyHorizonHex: 0xb8eeff,
    fogHex: 0xbce6ff,
    groundHex: 0xcab08a,
    waterLevel: REGION2_WATER_LEVEL,
    teePos: [...place.teePos],
    targetPos: [...place.targetPos],
    mechanic: "standard",
    parShots: local === 2 ? 4 : 3,
    targetDestructionPct: 35,
    regionId: REGION2_ID,
    // A unit cell placed at y occupies [y, y+1]. Use its top for shots.
    groundAt: (x, z) => Math.round(region2GroundY(Math.floor(x), Math.floor(z))) + 1,
    stageVoxelBounds: { zMin: place.zMin, zMax: place.zMax },
    voxels: b.voxels,
    mobs: b.mobs,
    terrainChunks,
  };
}
