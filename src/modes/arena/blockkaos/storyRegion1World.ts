// ============================================================================
// Blockkaos Story — Region 1: Smaragddalen / Emerald Valley (Chunked World v2)
// Massive 1.3 km x 1.25 km continuous voxel world spanning all 3 Act 1 places:
//   0: Solbyns Port (Village Gate, 18 Houses, Market Square, Windmill, Farms)
//   1: Vattenfallsbron (52m Waterfall, Wide Turquoise River, Stone Bridge, Boats)
//   2: Byns Borgtorn (Hilltop Keep, 14m Slime King Boss & Emerald Gate)
//
// Static landscape & architecture use multi-resolution visible-face chunks
// (0.5m hero, 1m valley/forests, 2m foothills, 4m alpine mountains + Act 2-5
// horizon landmarks) shared with Unreal HQ via BKVX v2.
// Destructible targets, barricades, crystals & the Slime King stay individual
// destructible voxels in spec.voxels with exact hit/quest rules.
// ============================================================================

import { optimizeStoryChunks, calmStoryChunkColours } from "./storyChunkOptimize";
import { VoxelBuilder } from "./builder";
import {
  MobKind,
  VOXEL_FLAG_BANNER,

  VOXEL_FLAG_DESTRUCTIBLE,
  VOXEL_FLAG_GLOW,
  VOXEL_FLAG_TARGET,
  VOXEL_FLAG_TNT,
  VoxelMat,
  type VoxelSceneSpec,
} from "./palette";
import { REGION1_ID, REGION1_PLACES, REGION1_QUEST_TARGETS } from "./storyQuest";
import { buildVillageAndMill025, buildGrandFairytaleCastle025, buildSunlitMeadow025, appendSlimeKingVoxels, appendFacetedCrystalVoxels } from "./voxelHeroKit";
import {
  CHUNK_MAT_EMISSIVE,
  CHUNK_MAT_FOLIAGE,
  CHUNK_MAT_OPAQUE,
  CHUNK_MAT_WATER,
  FACE_NX,
  FACE_NZ,
  FACE_PX,
  FACE_PY,
  FACE_PZ,
  QuadStream,
  VoxelVolume,
  hash3i,
  varyHexColor,
  type VoxelChunkData,
} from "./voxelChunkMesher";

// ----------------------------------------------------------------------------
// Deterministic 2D noise & math helpers
// ----------------------------------------------------------------------------

function hash2D(ix: number, iz: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

export function noise2D(x: number, z: number, seed = 1337): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2D(ix, iz, seed);
  const b = hash2D(ix + 1, iz, seed);
  const c = hash2D(ix, iz + 1, seed);
  const d = hash2D(ix + 1, iz + 1, seed);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function fbm2D(x: number, z: number, seed = 1337, octaves = 3): number {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    val += noise2D(x * freq, z * freq, seed + i * 97) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.02;
  }
  return val / norm;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp((x - e0) / Math.max(0.0001, e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

// ----------------------------------------------------------------------------
// Valley Road, River Path & Continuous 1.3km Elevation Heightfield
// ----------------------------------------------------------------------------

const ROAD_ANCHORS: readonly [number, number, number][] = [
  [16, 0, 2.0],
  [0, 0, 2.0],       // Tee 1
  [-43, 4, 3.0],     // Village Gate
  [-59, 8, 4.0],     // Village Square
  [-84, -12, 6.0],   // Forest Bend
  [-105, -24, 7.0],  // Tee 2
  [-136, -21, 7.6],  // Bridge South Approach
  [-150, -20, 8.0],  // Stone Bridge Center
  [-164, -17, 8.8],  // Bridge North Approach
  [-195, 2, 13.0],   // Mountain Switchback
  [-227, 22, 18.0],  // Tee 3
  [-275, 18, 20.0],  // Keep Courtyard
  [-298, 18, 22.0],  // Emerald Gate
  [-335, 18, 23.0],
];

export function region1RoadAt(z: number): { x: number; y: number } {
  if (z >= ROAD_ANCHORS[0][0]) return { x: ROAD_ANCHORS[0][1], y: ROAD_ANCHORS[0][2] };
  const last = ROAD_ANCHORS[ROAD_ANCHORS.length - 1];
  if (z <= last[0]) return { x: last[1], y: last[2] };
  for (let i = 0; i < ROAD_ANCHORS.length - 1; i++) {
    const [z0, x0, y0] = ROAD_ANCHORS[i];
    const [z1, x1, y1] = ROAD_ANCHORS[i + 1];
    if (z <= z0 && z >= z1) {
      const t = (z0 - z) / Math.max(0.001, z0 - z1);
      const u = t * t * (3 - 2 * t);
      return { x: lerp(x0, x1, u), y: lerp(y0, y1, u) };
    }
  }
  return { x: 0, y: 2.0 };
}

// River polyline: starts at Waterfall Plunge Pool (-56, -168), passes under Stone Bridge (-20, -150),
// curves east around the village (+52, -75) and flows south through the broad emerald valley!
const RIVER_PTS: readonly [number, number][] = [
  [-56, -168],
  [-42, -159],
  [-20, -150], // Under Stone Bridge!
  [6, -142],
  [36, -122],
  [54, -92],
  [58, -52],
  [52, -10],
  [46, 42],
  [54, 110],
  [72, 200],
];

export const WATER_LEVEL = 2.5;

// All bank effects end within 8 m of a bank. A 24 m margin covers
// those effects, the widest bank and the plunge pool.
const riverX = RIVER_PTS.map(p => p[0]);
const riverZ = RIVER_PTS.map(p => p[1]);
const riverLeft = Math.min(...riverX) - 24, riverRight = Math.max(...riverX) + 24;
const riverBack = Math.min(...riverZ) - 24, riverFront = Math.max(...riverZ) + 24;
const outsideRiver = { dist: Infinity, width: 0 };

function distToRiver(x: number, z: number): { dist: number; width: number } {
  if (x < riverLeft || x > riverRight || z < riverBack || z > riverFront) return outsideRiver;
  let bestD2 = Infinity;
  let bestSeg = 0;
  for (let i = 0; i < RIVER_PTS.length - 1; i++) {
    const [ax, az] = RIVER_PTS[i];
    const [bx, bz] = RIVER_PTS[i + 1];
    const dx = bx - ax;
    const dz = bz - az;
    const len2 = dx * dx + dz * dz || 1;
    const u = clamp(((x - ax) * dx + (z - az) * dz) / len2, 0, 1);
    const px = ax + dx * u;
    const pz = az + dz * u;
    const d2 = (x - px) * (x - px) + (z - pz) * (z - pz);
    if (d2 < bestD2) {
      bestD2 = d2;
      bestSeg = i;
    }
  }
  // Plunge pool is extra wide; river is a generous 14-20m wide
  const poolD = Math.hypot(x - -56, z - -168);
  if (poolD < 16) return { dist: Math.max(0, poolD - 6), width: 14 };
  const width = bestSeg <= 2 ? 10.5 : 11.5;
  return { dist: Math.sqrt(bestD2), width };
}

const peaksL2: Array<[number, number, number, number, number]> = [
  [-185, -110, 105, 130, 82],  // West Emerald Crag
  [175, -135, 115, 140, 88],   // East Sunlit Ridge
  [-160, -320, 125, 145, 96],  // NW Waterfall Peak
  [265, -410, 135, 145, 92],   // NE Citadel Range
];

const peaksL3: Array<[number, number, number, number, number]> = [
  [-260, -520, 190, 185, 165], // Far NW Alpine Spire
  [-110, -620, 190, 180, 135], // Far NW Layered Blue Hills
  [310, -560, 195, 185, 148],  // Far NE Glacier Ridge
];

export function region1GroundY(x: number, z: number): number {
  const road = region1RoadAt(z);
  const dxRoad = Math.abs(x - road.x);

  // Broad valley floor height follows the road elevation gently
  let base = road.y;
  if (z > 16) {
    base = 2.0 + smoothstep(20, 180, z) * 24 + smoothstep(140, 420, z) * 72;
  } else if (z < -335) {
    base = 23.0 + smoothstep(335, 560, -z) * 32 + smoothstep(540, 800, -z) * 58;
  }

  // Rolling hills & natural valley terraces outside the road corridor
  const valleyHalfW = z > -95 ? 58 : z > -185 ? 52 : 48;
  const sideDist = Math.max(0, dxRoad - valleyHalfW);
  const hillNoise = fbm2D(x * 0.012 + 4.1, z * 0.012 - 2.3, 101, 4);
  const ridgeNoise = fbm2D(x * 0.0055 - 1.7, z * 0.0055 + 6.4, 211, 4);
  const detail = (fbm2D(x * 0.032, z * 0.032, 307, 3) - 0.5) * 3.8;

  // Gentle terraced valley floor undulations (flat near road, rolling out to valley rim)
  const floorRoll = smoothstep(7, 38, dxRoad) * ((hillNoise - 0.44) * 7.5 + detail * 0.55);

  // 6 overlapping sculptural mountain masses across 3 depth layers (NO closed uniform bowl!)
  // Layer 1: rolling sunlit grassy foothills framing the valley floor (28-52m)
  const foothillNoise = fbm2D(x * 0.009 + 2.1, z * 0.009 - 1.4, 311, 3);
  const foothills = smoothstep(18, 125, sideDist) * (14 + foothillNoise * 26);
  // Layer 2: 4 distinct asymmetric mid-ground peaks with sunlit valley passes between them (75-125m)
  let midPeaks = 0;
  for (const [px, pz, rx, rz, ph] of peaksL2) {
    if (Math.abs(x - px) > rx * 1.35 || Math.abs(z - pz) > rz * 1.35) continue;
    const d = Math.hypot((x - px) / rx, (z - pz) / rz);
    if (d < 1.35) { const w = 1 - smoothstep(0.12, 1.32, d); midPeaks = Math.max(midPeaks, w * w * ph * (0.78 + 0.38 * ridgeNoise)); }
  }
  // Layer 3: 3 distant soaring snow-capped alpine massifs in blue distance haze (155-205m)
  let farPeaks = 0;
  for (const [px, pz, rx, rz, ph] of peaksL3) {
    if (Math.abs(x - px) > rx * 1.4 || Math.abs(z - pz) > rz * 1.4) continue;
    const d = Math.hypot((x - px) / rx, (z - pz) / rz);
    if (d < 1.4) { const w = 1 - smoothstep(0.10, 1.38, d); farPeaks = Math.max(farPeaks, w * w * ph * (0.82 + 0.32 * ridgeNoise)); }
  }
  const backWall = z > 85 ? smoothstep(85, 420, z) * (22 + ridgeNoise * 54) : 0;
  const innerWall = foothills;
  const outerMtns = midPeaks + farPeaks * 0.72;
  const farNorth = 0;

  // Asymmetric Waterfall Peak at (-68, -190) — trimmed tightly on right (x > -46) so lush green terraces shine!
  const wfDx = x > -56 ? (x - -56) * 1.45 : (x - -68) * 0.65;
  const wfDist = Math.abs(wfDx) > 42 ? 42 : Math.hypot(wfDx, (z - -190) * 0.88);
  const wfCliff = (1 - smoothstep(14, 42, wfDist)) * 52;
  // Hilltop Castle Plateau around (18, -280)
  const castleDist = Math.abs(x - 18) > 48 ? 40 : Math.hypot((x - 18) * 0.85, (z - -282) * 0.75);
  const castlePlateauBlend = 1 - smoothstep(22, 40, castleDist);

  // Windmill Knoll at (28, -54)
  const millDist = Math.abs(x - 28) > 22 ? 22 : Math.hypot(x - 28, z - -54);
  const millKnoll = (1 - smoothstep(8, 22, millDist)) * 5.2;

  let h = base + floorRoll + innerWall + outerMtns + backWall + farNorth + wfCliff + millKnoll;

  // Blend Castle Courtyard smoothly to flat plateau y=20..22
  if (castlePlateauBlend > 0.01) {
    const targetCastleY = z < -290 ? 21.5 : 20.0;
    h = lerp(h, targetCastleY, castlePlateauBlend * 0.92);
  }

  // Keep the main valley road smoothly graded
  if (dxRoad < 11) {
    const roadBlend = 1 - smoothstep(4.2, 11.0, dxRoad);
    h = lerp(h, road.y, roadBlend);
  }

  // Carve the wide river gorge & waterfall plunge pool
  const { dist: rDist, width: rWidth } = distToRiver(x, z);
  const nearBridgeDeck = Math.abs(x - -20) < 6.5 && Math.abs(z - -150) < 13.5;
  if (rDist < rWidth + 8 && !nearBridgeDeck) {
    const carve = 1 - smoothstep(rWidth * 0.55, rWidth + 7.5, rDist);
    const bedY = rDist < rWidth * 0.7 ? WATER_LEVEL - 2.2 : WATER_LEVEL - 0.6;
    h = lerp(h, bedY, carve);
  }

  // Keep Tee pads crisp and level
  for (const p of REGION1_PLACES) {
    if (Math.abs(x - p.teePos[0]) > 9.5 || Math.abs(z - p.teePos[2]) > 9.5) continue;
    const td = Math.hypot(x - p.teePos[0], z - p.teePos[2]);
    if (td < 9.5) {
      const tb = 1 - smoothstep(5.0, 9.5, td);
      h = lerp(h, p.teePos[1] - 0.25, tb);
    }
  }

  // Subtle voxel terrace stepping on hillsides for crisp WoW/Minecraft terraced slopes
  // Smooth sunlit meadow in Tee 3 foreground (z < -185) — no straight terrace steps!
  if (z >= -185 && sideDist > 6 && sideDist < 55 && rDist > rWidth + 4) {
    const terraced = Math.round(h * 0.5) * 2.0;
    h = lerp(h, terraced, 0.14);
  }
  if (z <= -192 && z >= -262 && x >= -58 && x <= 40) {
    const mBlend = (1 - smoothstep(40, 68, Math.abs(x + 6))) * (1 - smoothstep(32, 48, Math.abs(z + 226)));
    h = lerp(h, 19.0, mBlend);
  }

  return h;
}

// ----------------------------------------------------------------------------
// Rich Saturated Palettes (matching card_bomb.jpg warmth & projector punch)
// ----------------------------------------------------------------------------

const PAL_MASONRY = [0xdfc398, 0xd4b688, 0xe8cfa6, 0xc8a97c, 0xdabf94] as const;
const PAL_STONE = [0x8c929a, 0x7e858e, 0x9aa0a8, 0x747b84, 0x868c94] as const;
const PAL_CLIFF = [0x6e8598, 0x768da0, 0x677e91, 0x7d94a8] as const;
const PAL_PLASTER = [0xf2e6cc, 0xebdbb8, 0xf7eed8, 0xe4d2ac] as const;
const PAL_TIMBER = [0x6e4726, 0x5d3b1e, 0x7c522d, 0x523318] as const;
const PAL_ROOF_RED = [0xc24838, 0xb23e2e, 0xce5442, 0xa63628] as const;
const PAL_ROOF_BLUE = [0x3462aa, 0x2b5598, 0x3f70ba, 0x264a86] as const;
const PAL_ROOF_SLATE = [0x4c586b, 0x404b5c, 0x58667a] as const;
const PAL_ROOF_THATCH = [0xdcb44a, 0xcfa43c, 0xe6c15c] as const;
const PAL_OAK_LEAVES = [0x54b248, 0x66c452, 0x459e40, 0x7ad05c, 0x4ea846] as const;
const PAL_PINE_LEAVES = [0x3ea44e, 0x4cb658, 0x359446, 0x5ac464, 0x44ad52] as const;
const PAL_BIRCH_LEAVES = [0x7ab444, 0x92bf4a, 0x66a23d, 0xaec852] as const;
const PAL_AUTUMN_ACCENT = [0xe88b26, 0xf0a832, 0xd86820] as const;
const PAL_COBBLE = [0xc2aa82, 0xb49c74, 0xcfb890, 0xa8926d] as const;
const PAL_WATER = [0x1ea8d6, 0x26b8e4, 0x1799c8, 0x30c5ec] as const;
const PAL_FOAM = [0xe6f8ff, 0xf4fcff, 0xcceeff] as const;
const PAL_WHEAT = [0xe6be42, 0xf0cc52, 0xd8ae34] as const;

// ----------------------------------------------------------------------------
// Flight Corridor Clearance Check (keeps golf sightlines & shots wide open!)
// ----------------------------------------------------------------------------


// Clear cone from the waterfall arrival camera (25.8, -110) to the curtain (-56, -172), 20 % wider than the curtain.
function inWaterfallViewWedge(x: number, z: number): boolean {
  const ax = 25.8, az = -110;
  const bx = -56, bz = -172;
  const dx = bx - ax, dz = bz - az;
  const len = Math.hypot(dx, dz);
  const t = ((x - ax) * dx + (z - az) * dz) / (len * len);
  if (t < 0.02 || t > 1.08) return false;
  const px = ax + dx * t, pz = az + dz * t;
  const lat = Math.hypot(x - px, z - pz);
  const halfCurtain = 20;
  const half = 2.0 + (halfCurtain * 1.2 - 2.0) * Math.min(1, t);
  return lat < half;
}

function isInFlightOrRoadCorridor(x: number, z: number, pad = 9.5): boolean {
  const road = region1RoadAt(z);
  if (Math.abs(x - road.x) < pad) return true;
  // Tee 1 -> Bell
  if (z <= 8 && z >= -52 && Math.abs(x - lerp(0, 4, clamp(-z / 43, 0, 1))) < 11) return true;
  // Tee 2 -> Stone Bridge TNT
  if (z <= -98 && z >= -162 && Math.abs(x - lerp(-24, -20, clamp((-105 - z) / 45, 0, 1))) < 12) return true;
  // Tee 3 -> Keep Crystals & Slime King
  if (z <= -218 && z >= -295 && Math.abs(x - lerp(22, 18, clamp((-227 - z) / 55, 0, 1))) < 15) return true;
  // Keep immediate Tee 1 left/right foreground clear so village & waterfall frame cleanly
  if (z <= 18 && z >= -18 && Math.abs(x) < 20) return true;
  // Keep Tee 3 hillside & full castle approach wide open (zero dark left block!)
  if (x >= -6 && x <= 48 && z >= -260 && z <= -212) return true;
  // Keep Tee 3 diagonal hero vista [-12,-206] -> Castle [18,-282] AND left sunlit countryside open!
  if (z <= -185 && z >= -340 && x >= -135 && x <= 46) return true;
  // Keep Tee 2 riverside overlook [20,-104] -> Bridge [-20,-150] & Waterfall [-56,-168] 100% open!
  if (z <= -96 && z >= -176 && Math.abs(x - lerp(20, -48, clamp((-102 - z) / 68, 0, 1))) < 22) return true;
  if (x >= -38 && x <= 14 && z >= -158 && z <= -100) return true;
  // Tee 1 -> Waterfall sightline corridor (keep tall trees from hiding the waterfall!)
  if (z <= -18 && z >= -168) {
    const t = clamp((-z - 10) / 158, 0, 1);
    const sx = lerp(0, -56, t);
    if (Math.abs(x - sx) < 12) return true;
  }
  return false;
}

// ----------------------------------------------------------------------------
// Rich Varied 10-25m Trees (Oak, Alpine Spruce, Birch) into 1m VoxelVolume
// ----------------------------------------------------------------------------

function placeOakTree(vol: VoxelVolume, x: number, y: number, z: number, height: number, seed: number): void {
  if (Math.abs(x) <= 68 && z >= -318 && z <= 16) {
    valleyTrees.addTree(x, y, z, height, VoxelMat.LEAVES);
    return;
  }
  const trunkH = Math.round(height * 0.48);
  const trunkR = height >= 18 ? 1.2 : 0.85;
  // Buttress roots + sturdy bark trunk
  vol.fillWorldBox(x - trunkR - 0.6, y - 2, z - trunkR - 0.6, x + trunkR + 0.6, y + 1.5, z + trunkR + 0.6, 0x5c3c20, CHUNK_MAT_OPAQUE, 10);
  vol.fillWorldBox(x - trunkR, y, z - trunkR, x + trunkR, y + trunkH, z + trunkR, 0x6b4626, CHUNK_MAT_OPAQUE, 12);

  // Multi-cluster lush emerald crown (10-22m tall total)
  const crownR = height * 0.36;
  const crownY = y + trunkH + crownR * 0.42;
  const pal = hash3i(Math.round(x), 0, Math.round(z), seed) > 0.88 ? PAL_AUTUMN_ACCENT : PAL_OAK_LEAVES;
  vol.fillEllipsoid(x, crownY, z, crownR * 1.15, crownR * 0.82, crownR * 1.15, pal, CHUNK_MAT_FOLIAGE, 14, 0.88);
  vol.fillEllipsoid(x - crownR * 0.55, crownY - 1.2, z + crownR * 0.35, crownR * 0.72, crownR * 0.6, crownR * 0.72, pal, CHUNK_MAT_FOLIAGE, 14, 0.84);
  vol.fillEllipsoid(x + crownR * 0.58, crownY - 0.8, z - crownR * 0.32, crownR * 0.74, crownR * 0.62, crownR * 0.74, pal, CHUNK_MAT_FOLIAGE, 14, 0.84);
  vol.fillEllipsoid(x + 0.4, crownY + crownR * 0.52, z - 0.4, crownR * 0.68, crownR * 0.52, crownR * 0.68, pal, CHUNK_MAT_FOLIAGE, 12, 0.86);
}

function placeSpruceTree(vol: VoxelVolume, x: number, y: number, z: number, height: number, snowTip = false): void {
  if (Math.abs(x) <= 68 && z >= -318 && z <= 16) {
    valleyTrees.addTree(x, y, z, height, VoxelMat.PINE_MID, "pine");
    return;
  }
  const trunkR = height >= 20 ? 0.95 : 0.65;
  vol.fillWorldBox(x - trunkR, y - 2, z - trunkR, x + trunkR, y + height * 0.78, z + trunkR, 0x52351c, CHUNK_MAT_OPAQUE, 10);

  const tiers = Math.max(4, Math.round(height / 3.4));
  const baseStart = y + Math.max(2.5, height * 0.16);
  const topY = y + height;
  for (let t = 0; t < tiers; t++) {
    const frac = t / Math.max(1, tiers - 1);
    const ty = lerp(baseStart, topY - 2.0, frac);
    const r = lerp(height * 0.25, 1.3, frac);
    const pal = snowTip && frac > 0.72 ? [0xebf6ff, 0xd8ecfa] : PAL_PINE_LEAVES;
    vol.fillEllipsoid(x, ty, z, r, 1.85, r, pal, CHUNK_MAT_FOLIAGE, 12, 0.86);
  }
  vol.fillWorldBox(x - 0.5, topY - 2.2, z - 0.5, x + 0.5, topY + 0.4, z + 0.5, snowTip ? 0xf2f9ff : 0x2c7f3f, CHUNK_MAT_FOLIAGE, 8);
}

function placeBirchTree(vol: VoxelVolume, x: number, y: number, z: number, height: number): void {
  if (Math.abs(x) <= 68 && z >= -318 && z <= 16) {
    valleyTrees.addTree(x, y, z, height, VoxelMat.BIRCH_LEAF);
    return;
  }
  const trunkH = Math.round(height * 0.54);
  for (let dy = -1; dy <= trunkH; dy++) {
    const bark = dy % 3 === 0 ? 0x3b3e42 : 0xedeae0;
    vol.fillWorldBox(x - 0.5, y + dy, z - 0.5, x + 0.5, y + dy + 0.9, z + 0.5, bark, CHUNK_MAT_OPAQUE, 6);
  }
  const r = height * 0.30;
  const cy = y + trunkH + r * 0.35;
  vol.fillEllipsoid(x, cy, z, r, r * 0.9, r, PAL_BIRCH_LEAVES, CHUNK_MAT_FOLIAGE, 14, 0.82);
  vol.fillEllipsoid(x + r * 0.45, cy - 0.8, z - r * 0.35, r * 0.65, r * 0.6, r * 0.65, PAL_BIRCH_LEAVES, CHUNK_MAT_FOLIAGE, 14, 0.8);
}

// ----------------------------------------------------------------------------
// Detailed 0.5m Medieval Architecture: Houses, Market, Windmill, Farms, Castle
// ----------------------------------------------------------------------------

function buildMedievalHouse(
  vol: VoxelVolume,
  cx: number,
  cz: number,
  w: number,
  d: number,
  h: number,
  roofPal: readonly number[],
  hasChimney: boolean,
  facingZ: 1 | -1 = 1,
): void {
  const baseY = region1GroundY(cx, cz);
  const hw = w * 0.5;
  const hd = d * 0.5;

  // Stone foundation plinth extending into hillside (no floating houses!)
  vol.fillMasonryBox(cx - hw - 0.4, baseY - 4.0, cz - hd - 0.4, cx + hw + 0.4, baseY + 1.0, cz + hd + 0.4, PAL_STONE, 10);

  // Half-timbered plaster walls
  vol.fillMasonryBox(cx - hw, baseY + 1.0, cz - hd, cx + hw, baseY + 1.0 + h, cz + hd, PAL_PLASTER, 8);

  // Timber corner beams & horizontal cross-beam
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      vol.fillMasonryBox(
        cx + sx * hw - 0.35, baseY + 1.0, cz + sz * hd - 0.35,
        cx + sx * hw + 0.35, baseY + 1.2 + h, cz + sz * hd + 0.35,
        PAL_TIMBER, 8,
      );
    }
  }
  const midY = baseY + 1.0 + Math.min(3.0, h * 0.52);
  vol.fillMasonryBox(cx - hw - 0.15, midY, cz - hd - 0.15, cx + hw + 0.15, midY + 0.45, cz + hd + 0.15, PAL_TIMBER, 8);

  // Front doorway & warm glowing windows
  const doorZ = cz + facingZ * (hd + 0.1);
  vol.fillWorldBox(cx - 0.8, baseY + 1.0, doorZ - 0.3, cx + 0.8, baseY + 3.2, doorZ + 0.3, 0x5c381c, CHUNK_MAT_OPAQUE, 8);
  // Recessed 0.5m framed windows with timber sills, lintels & flowerboxes!
  const winY = baseY + 2.1;
  const insetZ = cz + facingZ * (hd - 0.45);
  for (const wx of [cx - hw * 0.55, cx + hw * 0.55]) {
    vol.carveWorldBox(wx - 0.55, winY, doorZ - 0.35, wx + 0.55, winY + 1.15, doorZ + 0.35);
    vol.fillWorldBox(wx - 0.45, winY + 0.1, insetZ - 0.2, wx + 0.45, winY + 1.05, insetZ + 0.2, 0xffe082, CHUNK_MAT_EMISSIVE, 4);
    vol.fillWorldBox(wx - 0.7, winY - 0.35, doorZ - 0.2, wx + 0.7, winY, doorZ + 0.4, 0x5c3a1e, CHUNK_MAT_OPAQUE, 6); // sill
    vol.fillWorldBox(wx - 0.7, winY + 1.15, doorZ - 0.2, wx + 0.7, winY + 1.45, doorZ + 0.35, 0x5c3a1e, CHUNK_MAT_OPAQUE, 6); // lintel
    vol.fillWorldBox(wx - 0.55, winY - 0.1, doorZ + facingZ * 0.2, wx + 0.55, winY + 0.22, doorZ + facingZ * 0.5, 0xe84866, CHUNK_MAT_OPAQUE, 10); // flowers
  }
  // Hanging front-door lantern
  vol.fillWorldBox(cx + 1.1, baseY + 3.0, doorZ + facingZ * 0.25, cx + 1.55, baseY + 3.55, doorZ + facingZ * 0.65, 0xffe478, CHUNK_MAT_EMISSIVE, 4);
  // 2nd-story wooden balcony + recessed window + flowerbox on taller houses
  if (h >= 5.0) {
    vol.carveWorldBox(cx - 0.7, baseY + 4.9, doorZ - 0.35, cx + 0.7, baseY + 6.1, doorZ + 0.35);
    vol.fillWorldBox(cx - 0.6, baseY + 5.0, insetZ - 0.2, cx + 0.6, baseY + 6.0, insetZ + 0.2, 0xffe082, CHUNK_MAT_EMISSIVE, 4);
    vol.fillMasonryBox(cx - 1.6, baseY + 4.2, doorZ, cx + 1.6, baseY + 4.6, doorZ + facingZ * 1.1, PAL_TIMBER, 8);
    vol.fillWorldBox(cx - 1.6, baseY + 4.6, doorZ + facingZ * 0.9, cx + 1.6, baseY + 5.15, doorZ + facingZ * 1.15, 0x6b4423, CHUNK_MAT_OPAQUE, 6);
  }
  // Side windows
  for (const sx of [-1, 1]) {
    const sideX = cx + sx * (hw + 0.1);
    vol.fillWorldBox(sideX - 0.25, winY, cz - 0.6, sideX + 0.25, winY + 1.1, cz + 0.6, 0xffd66b, CHUNK_MAT_EMISSIVE, 6);
  }

  // Stepped pitched voxel gable roof with overhanging eaves
  const roofBaseY = baseY + 1.0 + h;
  const steps = Math.ceil(hw / 0.55) + 2;
  for (let s = 0; s < steps; s++) {
    const rw = Math.max(0.4, hw + 0.9 - s * 0.55);
    const ry = roofBaseY + s * 0.5;
    vol.fillMasonryBox(cx - rw, ry, cz - hd - 0.85, cx + rw, ry + 0.5, cz + hd + 0.85, roofPal, 10);
    if (s === 0 || s === steps - 1) vol.fillWorldBox(cx - rw - 0.15, ry - 0.1, cz + facingZ * (hd + 0.8), cx + rw + 0.15, ry + 0.45, cz + facingZ * (hd + 1.0), 0x5c3a1e, CHUNK_MAT_OPAQUE, 6);
  }

  // Stone chimney + rising voxel smoke puffs!
  if (hasChimney) {
    const chX = cx + hw * 0.45;
    const chZ = cz - hd * 0.3;
    const chTop = roofBaseY + steps * 0.5 + 1.8;
    vol.fillMasonryBox(chX - 0.65, roofBaseY, chZ - 0.65, chX + 0.65, chTop, chZ + 0.65, PAL_STONE, 10);
    // Chimney cap instead of pale floating smoke blobs (they read as odd white trees)
    vol.fillMasonryBox(chX - 0.85, chTop, chZ - 0.85, chX + 0.85, chTop + 0.4, chZ + 0.85, PAL_STONE, 10);
  }
}

function buildMarketStall(vol: VoxelVolume, cx: number, cz: number, stripeA: number, stripeB: number): void {
  const y = region1GroundY(cx, cz);
  // Counter + goods
  vol.fillMasonryBox(cx - 2.2, y - 0.5, cz - 1.2, cx + 2.2, y + 1.1, cz + 1.2, PAL_TIMBER, 10);
  vol.fillWorldBox(cx - 1.7, y + 1.1, cz - 0.7, cx - 0.4, y + 1.7, cz + 0.6, 0xe8422e, CHUNK_MAT_OPAQUE, 10); // apples
  vol.fillWorldBox(cx + 0.3, y + 1.1, cz - 0.7, cx + 1.6, y + 1.7, cz + 0.6, 0xf2b830, CHUNK_MAT_OPAQUE, 10); // bread/cheese
  // Corner poles
  for (const sx of [-2.0, 2.0]) {
    for (const sz of [-1.0, 1.0]) {
      vol.fillWorldBox(cx + sx - 0.2, y + 1.0, cz + sz - 0.2, cx + sx + 0.2, y + 3.4, cz + sz + 0.2, 0x6b4522, CHUNK_MAT_OPAQUE, 6);
    }
  }
  // Striped awning
  for (let i = 0; i < 9; i++) {
    const ax = cx - 2.25 + i * 0.55;
    const col = i % 2 === 0 ? stripeA : stripeB;
    vol.fillWorldBox(ax, y + 3.3, cz - 1.4, ax + 0.52, y + 3.8, cz + 1.4, col, CHUNK_MAT_OPAQUE, 8);
  }
}

function buildLanternPost(vol: VoxelVolume, x: number, z: number, height = 4.5): void {
  const y = region1GroundY(x, z);
  vol.fillWorldBox(x - 0.25, y - 0.5, z - 0.25, x + 0.25, y + height, z + 0.25, 0x4f341b, CHUNK_MAT_OPAQUE, 6);
  vol.fillWorldBox(x - 0.3, y + height - 0.3, z - 0.3, x + 0.9, y + height + 0.2, z + 0.3, 0x4f341b, CHUNK_MAT_OPAQUE, 6);
  vol.fillWorldBox(x + 0.45, y + height - 1.0, z - 0.35, x + 1.15, y + height - 0.2, z + 0.35, 0xffe066, CHUNK_MAT_EMISSIVE, 6);
}

function buildVoxelVillager(vol: VoxelVolume, x: number, z: number, tunicHex: number, hatHex: number): void {
  const y = region1GroundY(x, z);
  vol.fillWorldBox(x - 0.35, y, z - 0.25, x + 0.35, y + 0.8, z + 0.25, 0x3b4a62, CHUNK_MAT_OPAQUE, 6);
  vol.fillWorldBox(x - 0.45, y + 0.8, z - 0.3, x + 0.45, y + 1.7, z + 0.3, tunicHex, CHUNK_MAT_OPAQUE, 8);
  vol.fillWorldBox(x - 0.32, y + 1.7, z - 0.32, x + 0.32, y + 2.3, z + 0.32, 0xf2c59a, CHUNK_MAT_OPAQUE, 6);
  vol.fillWorldBox(x - 0.42, y + 2.25, z - 0.42, x + 0.42, y + 2.6, z + 0.42, hatHex, CHUNK_MAT_OPAQUE, 8);
}

function buildVoxelAnimal(vol: VoxelVolume, x: number, z: number, kind: "cow" | "sheep"): void {
  const y = region1GroundY(x, z);
  if (kind === "sheep") {
    vol.fillWorldBox(x - 0.55, y + 0.45, z - 0.75, x + 0.55, y + 1.35, z + 0.75, 0xf4f2eb, CHUNK_MAT_OPAQUE, 8);
    vol.fillWorldBox(x - 0.32, y + 0.85, z + 0.65, x + 0.32, y + 1.4, z + 1.15, 0x3a3632, CHUNK_MAT_OPAQUE, 6);
    vol.fillWorldBox(x - 0.45, y, z - 0.55, x - 0.2, y + 0.5, z - 0.3, 0x3a3632, CHUNK_MAT_OPAQUE, 4);
    vol.fillWorldBox(x + 0.2, y, z + 0.3, x + 0.45, y + 0.5, z + 0.55, 0x3a3632, CHUNK_MAT_OPAQUE, 4);
  } else {
    vol.fillMasonryBox(x - 0.65, y + 0.6, z - 1.05, x + 0.65, y + 1.75, z + 1.05, [0xf4f2ec, 0x2f2b28, 0xf4f2ec], 6);
    vol.fillWorldBox(x - 0.42, y + 1.0, z + 0.95, x + 0.42, y + 1.8, z + 1.55, 0x362f2b, CHUNK_MAT_OPAQUE, 6);
    vol.fillWorldBox(x - 0.55, y, z - 0.85, x - 0.25, y + 0.65, z - 0.55, 0x362f2b, CHUNK_MAT_OPAQUE, 4);
    vol.fillWorldBox(x + 0.25, y, z + 0.55, x + 0.55, y + 0.65, z + 0.85, 0x362f2b, CHUNK_MAT_OPAQUE, 4);
  }
}

function buildRiverBoat(vol: VoxelVolume, x: number, z: number, withSail: boolean): void {
  const y = WATER_LEVEL;
  vol.fillMasonryBox(x - 1.3, y - 0.2, z - 2.6, x + 1.3, y + 0.6, z + 2.6, PAL_TIMBER, 10);
  vol.carveWorldBox(x - 0.85, y + 0.25, z - 2.0, x + 0.85, y + 0.8, z + 2.0);
  if (withSail) {
    vol.fillWorldBox(x - 0.2, y + 0.3, z - 0.2, x + 0.2, y + 5.2, z + 0.2, 0x5c3a1d, CHUNK_MAT_OPAQUE, 6);
    vol.fillWorldBox(x - 0.25, y + 1.6, z - 1.7, x + 0.3, y + 4.8, z + 1.7, 0xfaf6ec, CHUNK_MAT_OPAQUE, 6);
    vol.fillWorldBox(x - 0.25, y + 3.0, z - 1.7, x + 0.35, y + 3.55, z + 1.7, 0xd83f2c, CHUNK_MAT_OPAQUE, 6);
  }
}


// ----------------------------------------------------------------------------
// Build All Hero 0.5m Structures & Village Life
// ----------------------------------------------------------------------------

function buildHeroStructures(vol: VoxelVolume): void {
  // === 1. SOLBYNS PORT — GRAND MEDIEVAL GATEHOUSE (z = -43) ===
  const gx = 4;
  const gy = 3.0;
  const gz = -43;
  // Twin 15m stone masonry towers framing the Golden Bell at (4, 10.0, -43)
  for (const side of [-1, 1]) {
    const tx = gx + side * 8.5;
    vol.fillMasonryBox(tx - 3.2, gy - 2.0, gz - 3.2, tx + 3.2, gy + 12.5, gz + 3.2, PAL_MASONRY, 12);
    // Corner quoins & battlement rim
    vol.fillMasonryBox(tx - 3.6, gy + 12.0, gz - 3.6, tx + 3.6, gy + 13.4, gz + 3.6, PAL_STONE, 10);
    // Peaked red & cobalt roof spire (matching card_bomb.jpg!)
    for (let s = 0; s < 8; s++) {
      const rw = Math.max(0.5, 3.6 - s * 0.45);
      const rPal = s % 3 === 0 ? PAL_ROOF_BLUE : PAL_ROOF_RED;
      vol.fillMasonryBox(tx - rw, gy + 13.4 + s * 0.6, gz - rw, tx + rw, gy + 14.0 + s * 0.6, gz + rw, rPal, 10);
    }
    vol.fillWorldBox(tx - 0.3, gy + 18.2, gz - 0.3, tx + 0.3, gy + 19.6, gz + 0.3, 0xffd238, CHUNK_MAT_EMISSIVE, 4);
    // Banner + warm wall torch
    vol.fillWorldBox(tx - 0.8, gy + 5.0, gz + 3.2, tx + 0.8, gy + 9.5, gz + 3.6, side < 0 ? 0xd93829 : 0x2664cc, CHUNK_MAT_OPAQUE, 8);
    vol.fillWorldBox(tx - 0.4, gy + 4.0, gz + 3.3, tx + 0.4, gy + 4.8, gz + 3.8, 0xffdd55, CHUNK_MAT_EMISSIVE, 4);
  }
  // High stone bridge arch above the bell (y = 12.8..15.2, leaving bell at y = 10.0 totally clear!)
  vol.fillMasonryBox(gx - 6.0, gy + 9.8, gz - 2.6, gx + 6.0, gy + 12.2, gz + 2.6, PAL_MASONRY, 12);
  // Crenellations across top
  for (let cx = gx - 5.5; cx <= gx + 5.5; cx += 2.2) {
    vol.fillMasonryBox(cx - 0.6, gy + 12.2, gz + 1.8, cx + 0.6, gy + 13.4, gz + 2.8, PAL_MASONRY, 10);
  }
  // Timber bell beam
  vol.fillMasonryBox(gx - 5.5, gy + 9.1, gz - 0.5, gx + 5.5, gy + 9.8, gz + 0.5, PAL_TIMBER, 8);
  // Bell frame: two timber posts beside the bell + iron straps, so it reads as a hung bell
  for (const side of [-1, 1]) {
    vol.fillMasonryBox(gx + side * 4.3 - 0.35, gy + 3.6, gz + 2.4, gx + side * 4.3 + 0.35, gy + 9.4, gz + 3.1, PAL_TIMBER, 8);
    vol.fillWorldBox(gx + side * 4.3 - 0.42, gy + 8.4, gz + 2.35, gx + side * 4.3 + 0.42, gy + 8.8, gz + 3.15, 0x3e4652, CHUNK_MAT_OPAQUE, 4);
  }
  vol.fillMasonryBox(gx - 4.7, gy + 8.9, gz + 2.4, gx + 4.7, gy + 9.4, gz + 3.1, PAL_TIMBER, 8);

  // === 2. SOLBYN VILLAGE — 18 VARIED HOUSES, MARKET SQUARE & WINDMILL ===
  const houses: Array<[number, number, number, number, number, readonly number[], boolean, 1 | -1]> = [
    // Foreground left & right cottages framing Tee 1 sightline
    [-19, -24, 7.5, 6.5, 4.0, PAL_ROOF_RED, true, 1],
    [-31, -34, 9.0, 7.5, 5.5, PAL_ROOF_BLUE, true, 1],
    [22, -26, 8.0, 6.5, 4.2, PAL_ROOF_THATCH, true, 1],
    [34, -36, 9.5, 7.5, 5.2, PAL_ROOF_RED, true, -1],
    // Around Village Square (z = -48..-86)
    [-16, -50, 8.5, 7.0, 4.8, PAL_ROOF_RED, true, 1],
    [-28, -56, 10.0, 8.0, 6.0, PAL_ROOF_BLUE, true, 1],
    [-15, -66, 8.0, 6.5, 4.5, PAL_ROOF_SLATE, false, 1],
    [-29, -74, 9.5, 7.5, 5.5, PAL_ROOF_RED, true, 1],
    [-42, -62, 8.0, 7.0, 4.2, PAL_ROOF_THATCH, true, 1],
    [22, -48, 8.5, 7.0, 5.0, PAL_ROOF_BLUE, true, 1],
    [35, -56, 9.0, 7.5, 5.2, PAL_ROOF_RED, true, -1],
    [24, -68, 10.5, 8.0, 6.2, PAL_ROOF_RED, true, 1], // Village Inn
    [38, -74, 8.0, 6.5, 4.4, PAL_ROOF_SLATE, false, -1],
    [16, -84, 8.5, 7.0, 4.8, PAL_ROOF_THATCH, true, 1],
    [-2, -88, 9.0, 7.5, 5.0, PAL_ROOF_BLUE, true, 1],
    [-38, -86, 8.5, 7.0, 4.5, PAL_ROOF_RED, true, 1],
    // Riverside mill cottages near Tee 2
    [36, -102, 8.5, 7.0, 4.6, PAL_ROOF_RED, true, 1],
    [-46, -118, 9.0, 7.0, 5.0, PAL_ROOF_BLUE, true, 1],
  ];
  for (const [hx, hz, hw, hd, hh, rpal, chim, face] of houses) {
    buildMedievalHouse(vol, hx, hz, hw, hd, hh, rpal, chim, face);
  }

  // Village Square Fountain & Market Stalls
  const sqX = 8;
  const sqZ = -60;
  const sqY = region1GroundY(sqX, sqZ);
  vol.fillMasonryBox(sqX - 3.0, sqY - 0.5, sqZ - 3.0, sqX + 3.0, sqY + 1.0, sqZ + 3.0, PAL_STONE, 10);
  vol.fillWorldBox(sqX - 2.3, sqY + 0.6, sqZ - 2.3, sqX + 2.3, sqY + 1.15, sqZ + 2.3, 0x26b8e4, CHUNK_MAT_WATER, 8);
  vol.fillMasonryBox(sqX - 0.7, sqY + 0.8, sqZ - 0.7, sqX + 0.7, sqY + 3.4, sqZ + 0.7, PAL_STONE, 8);
  vol.fillWorldBox(sqX - 0.4, sqY + 3.4, sqZ - 0.4, sqX + 0.4, sqY + 4.5, sqZ + 0.4, 0xd8f4ff, CHUNK_MAT_WATER, 6);

  buildMarketStall(vol, -5, -56, 0xd93829, 0xfaf4e6);
  buildMarketStall(vol, -5, -64, 0x2664cc, 0xfaf4e6);
  buildMarketStall(vol, 15, -56, 0xe8a824, 0xfaf4e6);
  buildMarketStall(vol, 15, -66, 0x2ea043, 0xfaf4e6);
  buildMarketStall(vol, 4, -72, 0xd93829, 0xffd238);

  // Lantern posts lining the village road & square
  for (const [lx, lz] of [
    [-6, -16], [8, -16], [-5, -34], [12, -34],
    [-8, -52], [14, -52], [-10, -70], [16, -70],
    [-26, -134], [-13, -134], [-26, -166], [-13, -166],
  ]) {
    buildLanternPost(vol, lx, lz);
  }
  // Proper 3D wildflower clusters (green stem tufts + grouped blossoms near paths, village & riverbanks)
  const flowerBeds: Array<[number, number, number]> = [
    [-11, -12, 0xffe048], [13, -14, 0xff6b8a], [-12, -26, 0xffffff], [14, -28, 0xffe048],
    [-16, -54, 0xff85a1], [22, -48, 0xffe048], [-10, -76, 0xc084fc], [16, -82, 0xffffff],
    [-38, -118, 0xffe048], [-38, -128, 0xff6b8a], [6, -238, 0xffe048], [30, -242, 0xffffff],
    [4, -248, 0xff6b8a], [32, -252, 0xffe048],
  ];
  for (const [fx, fz, fCol] of flowerBeds) {
    const fy = region1GroundY(fx, fz);
    for (const [ox, oz] of [[0,0],[0.6,0.4],[-0.6,0.3],[0.3,-0.6],[-0.5,-0.5]]) {
      vol.fillWorldBox(fx + ox - 0.18, fy, fz + oz - 0.18, fx + ox + 0.18, fy + 0.55, fz + oz + 0.18, 0x3f9638, CHUNK_MAT_FOLIAGE, 6);
      vol.fillWorldBox(fx + ox - 0.28, fy + 0.5, fz + oz - 0.28, fx + ox + 0.28, fy + 0.95, fz + oz + 0.28, fCol, CHUNK_MAT_OPAQUE, 6);
    }
  }

  // Cheerful Villagers in the square & market
  const villagers: Array<[number, number, number, number]> = [
    [-2, -53, 0xd9442e, 0x5c3c1e],
    [2, -57, 0x2b72d6, 0x3b2a1a],
    [12, -59, 0x38a845, 0xc89a38],
    [10, -64, 0xe89c24, 0x5c3c1e],
    [-7, -61, 0x9b42cc, 0x2a4478],
    [1, -67, 0xd9442e, 0x3b2a1a],
    [-11, -48, 0x2b72d6, 0xc89a38],
    [18, -46, 0x38a845, 0x5c3c1e],
    [-12, -26, 0xd9442e, 0xc89a38],
    [-24, -14, 0x38a845, 0xdcb44a], // farmer in wheat field
    [44, -60, 0x2b72d6, 0x5c3c1e],  // fisher on river dock
    [-8, -138, 0xe89c24, 0x3b2a1a], // traveler near stone bridge
    [24, -56, 0xc83c28, 0xdcb44a],  // miller by windmill
  ];
  for (const [vx, vz, tc, hc] of villagers) {
    buildVoxelVillager(vol, vx, vz, tc, hc);
  }

  // === 3. GRAND WINDMILL ON THE EASTERN KNOLL (x=28, z=-54) ===
  const mx = 28;
  const mz = -54;
  const my = region1GroundY(mx, mz);
  vol.fillMasonryBox(mx - 4.2, my - 4.0, mz - 4.2, mx + 4.2, my + 4.5, mz + 4.2, PAL_STONE, 12);
  vol.fillMasonryBox(mx - 3.4, my + 4.5, mz - 3.4, mx + 3.4, my + 10.5, mz + 3.4, PAL_PLASTER, 8);
  vol.fillMasonryBox(mx - 2.8, my + 10.5, mz - 2.8, mx + 2.8, my + 14.5, mz + 2.8, PAL_PLASTER, 8);
  // Conical red cap
  for (let s = 0; s < 6; s++) {
    const r = Math.max(0.5, 3.2 - s * 0.5);
    vol.fillMasonryBox(mx - r, my + 14.5 + s * 0.55, mz - r, mx + r, my + 15.1 + s * 0.55, mz + r, PAL_ROOF_RED, 10);
  }
  // Giant angled wooden sails facing Tee 1!
  const hubY = my + 12.2;
  const hubZ = mz + 3.4;
  vol.fillWorldBox(mx - 0.6, hubY - 0.6, hubZ - 0.6, mx + 0.6, hubY + 0.6, hubZ + 0.9, 0x5c3818, CHUNK_MAT_OPAQUE, 6);
  for (let arm = 0; arm < 4; arm++) {
    const ang = arm * (Math.PI * 0.5) + 0.42;
    const dx = Math.cos(ang);
    const dy = Math.sin(ang);
    for (let step = 1; step <= 14; step++) {
      const dist = step * 0.52;
      const sx = mx + dx * dist;
      const sy = hubY + dy * dist;
      vol.fillWorldBox(sx - 0.28, sy - 0.28, hubZ + 0.4, sx + 0.28, sy + 0.28, hubZ + 0.85, 0x6b421f, CHUNK_MAT_OPAQUE, 6);
      if (step >= 3) {
        const px = -dy * 1.1;
        const py = dx * 1.1;
        vol.fillWorldBox(
          sx + px * 0.5 - 0.35, sy + py * 0.5 - 0.35, hubZ + 0.5,
          sx + px * 0.5 + 0.35, sy + py * 0.5 + 0.35, hubZ + 0.78,
          0xf4ebd4, CHUNK_MAT_OPAQUE, 6,
        );
      }
    }
  }

  // === 4. FARMLAND, FENCES, HAYSTACKS & ANIMALS ===
  // Golden wheat field west of road (x = -38..-16, z = -10..-20)
  for (let fx = -36; fx <= -16; fx += 1.0) {
    for (let fz = -20; fz <= -8; fz += 1.0) {
      const fy = region1GroundY(fx, fz);
      // Meadow, not brown striped rows, in the lower-left of the village view.
      const col = hash3i(fx, 0, fz, 55) > 0.5 ? 0x4f9a38 : 0x468c32;
      vol.fillWorldBox(fx - 0.5, fy, fz - 0.5, fx + 0.5, fy + 0.35, fz + 0.5, col, CHUNK_MAT_OPAQUE, 12);
    }
  }
  // Split-rail wooden fence around wheat field + haystacks
  for (let fx = -37; fx <= -15; fx += 2.0) {
    const fy = region1GroundY(fx, -7);
    vol.fillWorldBox(fx - 0.2, fy, -7.2, fx + 0.2, fy + 1.2, -6.8, 0x7c5128, CHUNK_MAT_OPAQUE, 8);
    vol.fillWorldBox(fx, fy + 0.65, -7.15, fx + 2.0, fy + 0.95, -6.85, 0x8b5d30, CHUNK_MAT_OPAQUE, 8);
  }
  // Haystacks
  for (const [hx, hz] of [[-14, -14], [-12, -18], [18, -16]]) {
    const hy = region1GroundY(hx, hz);
    vol.fillEllipsoid(hx, hy + 1.2, hz, 2.0, 1.5, 2.0, PAL_WHEAT, CHUNK_MAT_OPAQUE, 10);
  }
  // Grazing Cows & Sheep in sunlit meadows
  for (const [ax, az, k] of [
    [16, -12, "cow"], [21, -15, "cow"], [25, -10, "sheep"], [28, -14, "sheep"],
    [-14, -30, "sheep"], [-18, -33, "sheep"], [-34, -108, "cow"], [-38, -114, "sheep"],
  ] as const) {
    buildVoxelAnimal(vol, ax, az, k);
  }

  // === 5. STONE BRIDGE, RIVER DOCK, BOATS & 52m WATERFALL ===
  const brX = -20;
  const brZ = -150;
  const brY = 8.0;
  // Grand 3-arch medieval stone bridge spanning z = -164..-136
  vol.fillMasonryBox(brX - 5.4, brY - 1.2, brZ - 14.5, brX + 5.4, brY - 0.3, brZ + 14.5, PAL_MASONRY, 10);
  vol.fillWorldBox(brX - 4.5, brY - 0.3, brZ - 14.2, brX + 4.5, brY + 0.15, brZ + 14.2, 0xdda451, CHUNK_MAT_OPAQUE, 8);
  // Stone piers descending into the river bed
  for (const pz of [-162, -155, -145, -138]) {
    vol.fillMasonryBox(brX - 5.6, WATER_LEVEL - 3.0, pz - 1.4, brX + 5.6, brY - 0.8, pz + 1.4, PAL_STONE, 10);
  }
  // Arched stone parapets + glowing pier lanterns
  for (const side of [-1, 1]) {
    const px = brX + side * 4.8;
    vol.fillMasonryBox(px - 0.55, brY, brZ - 14.0, px + 0.55, brY + 1.4, brZ + 14.0, PAL_MASONRY, 10);
    for (const pz of [-162, -150, -138]) {
      vol.fillMasonryBox(px - 0.75, brY, pz - 0.75, px + 0.75, brY + 2.4, pz + 0.75, PAL_STONE, 8);
      vol.fillWorldBox(px - 0.4, brY + 2.4, pz - 0.4, px + 0.4, brY + 3.2, pz + 0.4, 0xffe066, CHUNK_MAT_EMISSIVE, 4);
    }
  }
  // Wooden river dock + 3 moored boats!
  const dkX = 45;
  const dkZ = -60;
  vol.fillMasonryBox(dkX - 3.5, WATER_LEVEL + 0.3, dkZ - 2.0, dkX + 4.5, WATER_LEVEL + 0.9, dkZ + 2.0, PAL_TIMBER, 10);
  for (const px of [dkX - 3, dkX + 4]) {
    for (const pz of [dkZ - 1.8, dkZ + 1.8]) {
      vol.fillWorldBox(px - 0.25, WATER_LEVEL - 2.0, pz - 0.25, px + 0.25, WATER_LEVEL + 1.8, pz + 0.25, 0x5c3818, CHUNK_MAT_OPAQUE, 6);
    }
  }
  buildRiverBoat(vol, 53, -58, true);
  buildRiverBoat(vol, 55, -74, false);
  buildRiverBoat(vol, -6, -145, true);

  // Sunlit Emerald Falls v6 — broken mossy cliff terraces, cliff-ledge trees, organic rushing whitewater cascades!
  const wfX = -56; const wfZ = -168;
  // The waterfall knoll itself is a visual height field in storyMountainHeight (no masonry boxes).
  const fallFrontZ = wfZ - 4.2; // just in front of the lower cliff face
  // Story ch1 waterfall v8: ONE continuous curtain from lip to pool.
  // Channel ~9 m wide cut into the cliff, back rock recessed 1.5 m behind the water, irregular rock edges.
  // Water 7 m wide at the lip widening to 9 m at the foot, front ~0.5 m in front of the cliff face,
  // seven unequal vertical ribbons offset 0-0.35 m in depth. No ledges, no crossbars, no horizontal seams.
  const W_BASE = 0x38bfde, W_STREAK = 0x94edfa, W_FOAM = 0xe8fcff;
  const cliffFaceZ = (y: number) => (y < 22 ? wfZ - 4.5 : y < 39 ? wfZ - 8.0 : wfZ - 11.5);
  const lipY = 52.0;
  const footY = WATER_LEVEL - 0.5;
  // Seven unequal vertical ribbons
  const ribbonW = [0.9, 1.3, 0.8, 1.5, 1.0, 1.2, 1.3];
  const ribbonOff = [0.1, 0.3, 0.0, 0.35, 0.15, 0.25, 0.05];
  const ribbonSum = ribbonW.reduce((q, w) => q + w, 0);
  for (let y = footY; y < lipY + 0.5; y += 0.5) {
    const t = Math.min(1, Math.max(0, (lipY - y) / (lipY - footY)));
    const halfW = (36.0 + 4.0 * t) * 0.5; // ~36 m at lip, ~40 m at foot: 12-16 % of the arrival frame
    const face = cliffFaceZ(Math.min(y, 51.5));
    let rx = wfX - halfW;
    for (let k = 0; k < ribbonW.length; k++) {
      const w = (ribbonW[k] / ribbonSum) * halfW * 2;
      const front = face + 0.5 + ribbonOff[k];
      for (let x = rx; x < rx + w - 0.01; x += 0.5) {
        const n = noise2D(x * 1.6 + Math.sin(y * 0.05) * 0.4, y * 0.09, 820 + k);
        let c = n > 0.62 ? W_STREAK : W_BASE;
        if (y > lipY - 1.0) c = W_FOAM;
        vol.fillWorldBox(x, y, front - 0.5, x + 0.5, y + 0.5, front, c, CHUNK_MAT_WATER, 3);
      }
      rx += w;
    }
  }
  // White foam along the whole impact line at the foot
  for (let x = wfX - 21.0; x < wfX + 21.0; x += 0.5) {
    for (let z = cliffFaceZ(2) + 0.4; z < cliffFaceZ(2) + 3.2; z += 0.5) {
      const n = noise2D(x * 0.9, z * 0.9, 833);
      if (n < 0.25) continue;
      const h = 0.25 + Math.floor(n * 3) * 0.25;
      vol.fillWorldBox(x, WATER_LEVEL, z, x + 0.5, WATER_LEVEL + h, z + 0.5, W_FOAM, CHUNK_MAT_WATER, 3);
    }
  }
  // A little mist just above the plunge
  for (const [mx, my, mz, r] of [[wfX - 3.5, 4.2, cliffFaceZ(2) + 2.2, 1.8], [wfX + 3.0, 4.6, cliffFaceZ(2) + 2.6, 2.0]] as const) {
    vol.fillEllipsoid(mx, my, mz, r, r * 0.6, r * 0.7, [0xe8fcff, 0xf4feff], CHUNK_MAT_EMISSIVE, 3, 0.7);
  }
  // Left continuation of the waterfall knoll: same warm rock, irregular grass-capped shoulders.
  for (let z = wfZ - 70.0; z <= wfZ - 2.0; z += 1.0) {
    const u = (z - (wfZ - 70.0)) / 68.0;
    const cx = -143.0 + u * 37.0;
    for (let x = Math.floor(cx - 28.0); x <= Math.ceil(cx + 22.0); x += 1.0) {
      if (storyKnollHeight(x, z) !== null) continue;
      if (storyNearCamera(x, z) || Math.abs(x - region1RoadAt(z).x) < 7.5) continue;
      const ex = (x - cx) / 29.0;
      const ends = Math.abs(z - (wfZ - 36.0)) / 35.0;
      const e = Math.sqrt(ex * ex * 0.85 + Math.pow(ends, 4));
      if (e >= 1) continue;
      // Lower toward the waterfall so this ridge joins the left rock head.
      const nearFall = smoothstep(-125, -96, x);
      const top = lerp(55, 47, nearFall);
      const raw = 10 + (top - 10) * Math.sqrt(Math.max(0, 1 - e * e))
        + (noise2D(x / 9, z / 9, 845) - 0.5) * 8;
      const off = Math.floor(noise2D(x / 14, z / 14, 846) * 4);
      const h = Math.round(10 + Math.floor(Math.max(0, raw - 10) / 6) * 6 + off);
      const baseGround = Math.round(storyMountainHeight(x, z, 1));
      for (let y = Math.max(0, Math.min(h - 2, baseGround - 2)); y <= h; y++) {
        const c = storyKnollColour(x, y, z, y === h, h);
        vol.fillWorldBox(x, y, z, x + 0.5, y + 0.5, z + 0.5, c, CHUNK_MAT_OPAQUE, 0, 0);
      }

    }
  }
  // Plunge pool foam: wide white ring where the fall hits, turquoise pool beyond
  vol.fillEllipsoid(wfX - 0.5, WATER_LEVEL + 0.5, fallFrontZ + 4.0, 15.0, 1.2, 6.5, PAL_FOAM, CHUNK_MAT_WATER, 6, 0.9);
  vol.fillEllipsoid(wfX - 0.5, WATER_LEVEL + 0.3, fallFrontZ + 9.0, 18.0, 0.6, 6.0, [0x7fdcf0, 0x5fcdea], CHUNK_MAT_WATER, 6, 0.9);

  // === 6. HILLTOP CASTLE FORTRESS built at 0.25 m resolution via voxelHeroKit.ts! ===
  const kx = 18; const ky = 20.0; const kz = -282;
  // Widened Shield Crystal Pedestals at (8.5, -269) and (27.5, -269) + Raised Slime King Dais
  for (const cx of [6.2, 29.8]) {
    vol.fillMasonryBox(cx - 2.2, ky - 0.5, -271.2, cx + 2.2, ky + 2.2, -266.8, PAL_STONE, 10);
    vol.fillWorldBox(cx - 2.4, ky + 2.0, -271.4, cx + 2.4, ky + 2.5, -266.6, 0xffd238, CHUNK_MAT_OPAQUE, 6);
  }
  vol.fillMasonryBox(kx - 8.2, ky - 0.5, kz - 6.0, kx + 8.2, ky + 2.2, kz + 6.0, PAL_CLIFF, 10);

  // Byggmästare Ture at all 3 stops!
  // Articulated fine-voxel Ture is spawned in BlockkaosTrilogyMode
}

// ----------------------------------------------------------------------------
// Layer 2 (1.0m): Inner Valley Terrain, River, Road & Dense 10-25m Forests
// ----------------------------------------------------------------------------

function buildInnerValleyAndForests(): VoxelChunkData[] {
  const vol = new VoxelVolume(1.0);
  const xMin = -128;
  const xMax = 128;
  const zMin = -352;
  const zMax = 64;

  // Populate 1m surface shell (top 4 blocks + river water) so steep cliffs never show gaps!
  for (let z = zMin; z <= zMax; z++) {
    const road = region1RoadAt(z);
    for (let x = xMin; x <= xMax; x++) {
      // Story ch1 mountains v2: visual height of the valley-flank mountains follows the new stepped masses (collision still uses region1GroundY).
      const topY = Math.round(storyMountainHeight(x, z, 1));
      const dxRoad = Math.abs(x - road.x);
      const { dist: rDist, width: rWidth } = distToRiver(x, z);
      const isRoad = dxRoad < 4.3 && z <= 12 && z >= -312;
      const isSquare = Math.hypot(x - 6, z - -60) < 16.5;
      const isRiver = rDist < rWidth && topY < WATER_LEVEL;
      const isBank = rDist < rWidth + 2.8 && !isRiver;

      // Determine surface thickness based on neighbor slope
      // Story ch1: side walls use the same visual height as the tops, and reach the lowest visual neighbour.
      // Using region1GroundY here left horizontal see-through gaps where the visual terrace dropped further than the old height.
      const nX = Math.round(storyMountainHeight(x + 1, z, 1));
      const nZ = Math.round(storyMountainHeight(x, z + 1, 1));
      const pX = Math.round(storyMountainHeight(x - 1, z, 1));
      const pZ = Math.round(storyMountainHeight(x, z - 1, 1));
      const minNb = Math.min(nX, nZ, pX, pZ);
      const depth = Math.max(2, topY - minNb + 2);

      for (let dy = 0; dy < depth; dy++) {
        const gy = topY - dy;
        let hex: number;
        if (dy === 0) {
          if (isRoad || isSquare) {
            hex = PAL_COBBLE[Math.floor(hash3i(x, gy, z, 31) * PAL_COBBLE.length)];
          } else if (isBank) {
            hex = hash3i(x, gy, z, 43) > 0.45 ? 0xd8c28a : 0x9ca09c;
          } else if (topY - minNb >= 3) {
            hex = PAL_CLIFF[Math.floor(hash3i(x, gy, z, 71) * PAL_CLIFF.length)];
          } else if (topY > 64) {
            hex = 0xf2f8ff; // high cliff snow
          } else {
            // Sun-dappled natural emerald meadow with wildflower specks
            const patch = fbm2D(x * 0.035, z * 0.035, 419, 3);
            hex = patch > 0.60 ? 0x68ab46 : patch > 0.42 ? 0x599b3f : 0x4d8d39;
          }
        } else if (dy <= 2 && topY - minNb < 3) {
          hex = 0x7c5734; // warm soil
        } else {
          hex = PAL_CLIFF[Math.floor(hash3i(x, gy, z, 73) * PAL_CLIFF.length)];
        }
        let meadow = false;
        const knoll = storyKnollHeight(x, z);
        if (knoll !== null && !isRoad) {
          hex = isRiver && dy === 0 ? hex : storyKnollColour(x, gy, z, dy === 0, topY);
          meadow = true;
        } else if (!isRoad && !isSquare && !isBank && !isRiver) {
          const massif = storyMassifColour(x, z, dy === 0 ? topY : gy, dy === 0);
          if (massif !== null) hex = massif;
          else if ((storySideAmount(x, z) > 0 || storyCastleValleyWeight(x, z) > 0 || (x > -65 && x < 5 && z > -272 && z < -202)) && topY >= 5) {
            hex = storyMeadowGreen(x, z);
            if (dy > 0) hex = storyMix(hex, 0x62a646, 0.35);
            meadow = true;
          }
        }
        // The raised road embankment to the right of the falls: rocky/grassy sides, unchanged road surface.
        if (dy > 0 && knoll === null && x > -20 && x < 24 && z > -214 && z < -174 && !isRiver) {
          hex = dy === 1 ? 0x559c40 : storyKnollColour(x + 100, gy, z, false, topY);
        }
        const mountainColour = knoll === null && !isRoad && !isSquare && storyIsMountain(x, z, topY);
        vol.setCellHex(x, gy, z, hex, CHUNK_MAT_OPAQUE, mountainColour ? 0 : meadow ? 1 : isRoad || isSquare ? 5 : 6, meadow || mountainColour ? 0 : 3);
      }

      // Fill shimmering turquoise river water up to WATER_LEVEL
      if (isRiver) {
        const wy = Math.round(WATER_LEVEL);
        const foam = rDist > rWidth - 1.6 || hash3i(x, wy, z, 601) > 0.92;
        const wHex = foam ? 0xd8f6ff : PAL_WATER[Math.floor(hash3i(x, wy, z, 613) * PAL_WATER.length)];
        vol.setCellHex(x, wy, z, wHex, CHUNK_MAT_WATER, 8, 2);
      }
    }
  }

  // Dense, varied 10-25m Forests across the valley flanks, hillsides & cliff tops!
  const houseZones: Array<[number, number, number]> = [
    [4, -43, 15],   // Gatehouse
    [8, -60, 26],   // Village Square + core houses
    [28, -54, 14],  // Windmill
    [-28, -54, 20], // West village
    [32, -62, 18],  // East village
    [-26, -14, 15], // Wheat farm
    [18, -282, 32], // Hilltop Keep
    [-56, -168, 18],// Waterfall plunge pool
  ];

  for (let gz = zMin + 10; gz <= zMax - 8; gz += 9) {
    for (let gx = xMin + 8; gx <= xMax - 8; gx += 9) {
      const jx = gx + (hash2D(gx, gz, 811) - 0.5) * 6.5;
      const jz = gz + (hash2D(gx, gz, 823) - 0.5) * 6.5;
      if (isInFlightOrRoadCorridor(jx, jz, 10.5)) continue;
      // Story ch1: keep the arrival-camera wedge to the waterfall curtain clear of trees.
      if (inWaterfallViewWedge(jx, jz)) continue;
      if (storyKnollHeight(jx, jz) !== null) continue;
      const { dist: rDist, width: rWidth } = distToRiver(jx, jz);
      if (rDist < rWidth + 4.5) continue;

      let blocked = false;
      for (const [hx, hz, hr] of houseZones) {
        if (Math.hypot(jx - hx, jz - hz) < hr) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;

      // Density higher on slopes & outer valley, airy groves on valley floor
      const road = region1RoadAt(jz);
      const dxR = Math.abs(jx - road.x);
      const prob = dxR > 32 ? 0.86 : 0.42;
      if (hash2D(gx, gz, 853) > prob) continue;
      // Story ch1 performance: valley tree foliage was ~200 k quads after merging. Keep about 60 % of trees.
      if (hash2D(gx, gz, 861) > 0.62) continue;

      let ty = region1GroundY(jx, jz);
      if (storyCastleValleyWeight(jx, jz) > 0) {
        const visual = storyMountainHeight(jx, jz, 1);
        ty = visual + 0.5;
        if (storyMountainCell(jx, jz).h > 20 && visual > 55) continue;
      } else if (storyMountainCell(jx, jz).h > 8) {
        const visual = storyMountainHeight(jx, jz, 1);
        const mc = storyMountainCell(jx, jz);
        if (visual > Math.max(30, mc.peak * 0.32)) continue;
        ty = visual + 0.5;
      } else if (jx > 48 && jx < 165 && jz > -145 && jz < -45 && rDist > rWidth + 5) {
        ty = storyMountainHeight(jx, jz, 1) + 0.5;
      }
      if (ty > 58) continue;

      const kindRoll = hash2D(gx, gz, 877);
      const hRoll = hash2D(gx, gz, 887);
      if (ty > 16 || kindRoll < 0.46) {
        placeSpruceTree(vol, jx, ty, jz, 14 + hRoll * 12, ty > 66);
      } else if (kindRoll < 0.80) {
        placeOakTree(vol, jx, ty, jz, 12 + hRoll * 10, 907);
      } else {
        placeBirchTree(vol, jx, ty, jz, 10 + hRoll * 6);
      }
    }
  }

  // Grass lips overhang the knoll shoulders by 1 m; never cover the water.
  for (let z = -217; z <= -152; z++) for (let x = -111; x <= 21; x++) {
    const h = storyKnollHeight(x, z);
    if (h === null || h < 12) continue;
    if (x >= -76 && x <= -36) continue;
    for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = x + ox, nz = z + oz;
      if (nx >= -76 && nx <= -36) continue;
      const nh = storyMountainHeight(nx, nz, 1);
      if (h - nh < 3) continue;
      if (Math.abs(nx - region1RoadAt(nz).x) < 7.5 || storyNearCamera(nx, nz)) continue;
      vol.setCellHex(nx, Math.round(h), nz, 0x559c40, CHUNK_MAT_OPAQUE, 1, 0);
    }
  }
  // Boulders along the lower right foot of the waterfall knoll.
  for (const [bx, bz, br] of [[-32, -159, 2.2], [-23, -156, 2.6], [-16, -159, 1.8], [-10, -164, 2.8], [-5, -171, 2.3], [-26, -165, 1.6]] as const) {
    const river = distToRiver(bx, bz);
    if (storyNearCamera(bx, bz) || Math.abs(bx - region1RoadAt(bz).x) < 7.5) continue;
    if (river.dist < river.width) continue;
    const by = storyMountainHeight(bx, bz, 1) + 0.5;
    vol.fillEllipsoid(bx, by + br * 0.35, bz, br * 1.25, br * 0.85, br, [0x7d7567, 0x898072, 0x948a79], CHUNK_MAT_OPAQUE, 1, 0.8);
  }

  // Seven spruces on the shoulders, all outside the curtain.
  for (const [tx, tz, th] of [
    [-81, -187, 10], [-86, -181, 9], [-87, -190, 11],
    [-30, -185, 11], [-26, -180, 9], [-18, -190, 10], [-8, -196, 8],
  ] as const) {
    const th0 = storyMountainHeight(tx, tz, 1);
    placeSpruceTree(vol, tx, th0 + 0.5, tz, th, false);
  }
  // Rounded, wooded skyline on the hill to the right of the village.
  for (let gz = -132; gz <= -58; gz += 9) for (let gx = 64; gx <= 140; gx += 9) {
    const tx = gx + (hash2D(gx, gz, 1941) - 0.5) * 5;
    const tz = gz + (hash2D(gx, gz, 1942) - 0.5) * 5;
    if (Math.hypot((tx - 105) / 62, (tz + 96) / 43) > 0.95) continue;
    if (hash2D(gx, gz, 1943) < 0.30) continue;
    const river = distToRiver(tx, tz);
    if (river.dist < river.width + 6 || isInFlightOrRoadCorridor(tx, tz, 10.5)) continue;
    if (storyMountainCell(tx, tz).h > 20) continue;
    const ty = storyMountainHeight(tx, tz, 1) + 0.5;
    if (hash2D(gx, gz, 1944) < 0.5) placeOakTree(vol, tx, ty, tz, 11 + hash2D(gx, gz, 1945) * 6, 907);
    else placeSpruceTree(vol, tx, ty, tz, 12 + hash2D(gx, gz, 1946) * 6, false);
  }

  return vol.extractChunks("valley1m", 112);
}

// ----------------------------------------------------------------------------
// Layers 3 & 4 (2m Foothills + 4m Alpine Mountain Ring out to >650m every dir)
// Direct heightfield visible-face quad emitter (zero hidden faces, <15ms!)
// ----------------------------------------------------------------------------


// ----------------------------------------------------------------------------
// Story ch1 mountains v2: massive stepped rock built from overlapping masses.
// 6 peaks, each the union of 5 stacked masses (each rising 5-13 m, contracting 12-30 %,
// shifted 2-6 m sideways) plus buttresses, then eroded by 1-3 m irregular notches.
// ----------------------------------------------------------------------------
type StoryMass = { x: number; z: number; rx: number; rz: number; top: number; p: number };
type StoryPeak = { masses: StoryMass[]; snowLine: number };
let storyPeaksCache: StoryPeak[] | null = null;

function storyPeaks(): StoryPeak[] {
  if (storyPeaksCache) return storyPeaksCache;
  const defs: Array<[number, number, number, number, number, number]> = [
    [-70, -285, 96, 128, 11, 104],
    [6, -310, 100, 136, 23, 110],
    [86, -290, 90, 124, 37, 100],
    [-168, -205, 74, 100, 41, 82],
    [158, -175, 74, 98, 53, 80],
    [-128, -255, 70, 104, 67, 86],
  ];
  const peaks: StoryPeak[] = [];
  for (const [cx, cz, w, hgt, seed, snowLine] of defs) {
    const rnd = (k: number) => hash3i(seed, k, 7, 9173);
    const masses: StoryMass[] = [];
    let rx = w * 0.5;
    let rz = w * 0.5 * (0.7 + rnd(1) * 0.3);
    let x = cx;
    let z = cz;
    let top = 14 + rnd(2) * 6;
    masses.push({ x, z, rx, rz, top, p: 3 + rnd(3) * 3 });
    for (let i = 1; i < 5; i++) {
      top += 9 + rnd(10 + i) * 9; // stacked masses reach the peak height
      rx *= 1 - (0.08 + rnd(20 + i) * 0.08);
      rz *= 1 - (0.08 + rnd(30 + i) * 0.08);
      const ang = rnd(40 + i) * Math.PI * 2;
      const shift = 2 + rnd(50 + i) * 4;
      x += Math.cos(ang) * shift;
      z += Math.sin(ang) * shift;
      // Reach the designed peak height: stacked rises alone stopped near 74 m, below the roofs from the village.
      const frac = i / 4;
      masses.push({ x, z, rx, rz, top: Math.min(hgt, 18 + (hgt - 18) * frac), p: 2.1 + rnd(60 + i) * 0.6 });
    }
    for (let b = 0; b < 3; b++) {
      const ang = rnd(70 + b) * Math.PI * 2;
      const bw = 6 + rnd(80 + b) * 6;
      const d = w * 0.5 * (0.55 + rnd(90 + b) * 0.25);
      masses.push({
        x: cx + Math.cos(ang) * d,
        z: cz + Math.sin(ang) * d * 0.8,
        rx: bw * 0.5,
        rz: bw * 0.5 * (0.8 + rnd(95 + b) * 0.5),
        top: 16 + rnd(85 + b) * 18,
        p: 4 + rnd(75 + b) * 2,
      });
    }
    peaks.push({ masses, snowLine });
  }
  storyPeaksCache = peaks;
  return peaks;
}

type StoryPeakDef = { x: number; z: number; rx: number; rz: number; h: number; arms: number; phase: number; snow: number };
// One shared range for the whole chapter. Distant summits give the village a grand skyline
// while leaving open sky around the castle towers. No stage transition changes the terrain.
const STORY_PEAK_DEFS: StoryPeakDef[] = [
  { x: -130, z: -640, rx: 190, rz: 165, h: 213, arms: 3, phase: 0.4, snow: 0.74 },
  { x: 150, z: -675, rx: 180, rz: 140, h: 224, arms: 3, phase: 1.7, snow: 0.74 },
  { x: 515, z: -655, rx: 205, rz: 155, h: 220, arms: 3, phase: 2.6, snow: 0.74 },
  { x: -385, z: -615, rx: 170, rz: 160, h: 158, arms: 3, phase: 0.9, snow: 0.76 },
  { x: 335, z: -735, rx: 130, rz: 85, h: 150, arms: 3, phase: 3.4, snow: 0.76 },
  { x: 12, z: -755, rx: 145, rz: 65, h: 130, arms: 3, phase: 1.2, snow: 0.78 },
  { x: -570, z: -520, rx: 150, rz: 160, h: 105, arms: 3, phase: 2.2, snow: 0.78 },
];

function storyRawMountain(wx: number, wz: number): { h: number; peak: number } {
  let best = 0, peak = 0;
  for (const pk of STORY_PEAK_DEFS) {
    const ex = (wx - pk.x) / pk.rx, ez = (wz - pk.z) / pk.rz;
    if (ex * ex + ez * ez > 2.3) continue;
    const warpX = (noise2D(wx / 70, wz / 70, 1601) - 0.5) * 2 * 0.12;
    const warpZ = (noise2D(wx / 70 + 7.3, wz / 70 - 2.1, 1602) - 0.5) * 2 * 0.12;
    const dx = ex + warpX, dz = ez + warpZ;
    const ang = Math.atan2(dz, dx);
    const arm = Math.pow(Math.max(0, Math.cos(pk.arms * (ang - pk.phase))), 3);
    // Broad rounded summits; ridges widen the lower slopes without sharpening the top.
    const raw = Math.hypot(dx, dz);
    const d = raw / (1 + 0.18 * arm * smoothstep(0, 0.35, raw));
    const t = Math.max(0, 1 - d);
    if (t <= 0) continue;
    // Broad, separate summits with rounded tops and clear saddles between neighbouring peaks.
    const profile = Math.pow(t, 1.18) * (1 - 0.12 * Math.exp(-d * d * 80)) + 0.12 * Math.exp(-d * d * 80) * t;
    const h = pk.h * Math.min(1, profile);
    if (h > best) { best = h; peak = pk.h; }
  }
  return { h: best, peak };
}

type StoryMountainCell = { x: number; z: number; h: number; peak: number; q: number; rand: number };
const storyMountainCells = new Map<number, StoryMountainCell>();
const STORY_EMPTY_CELL: StoryMountainCell = { x: 0, z: 0, h: 0, peak: 0, q: 0, rand: 0 };

// Jittered 3-6 m blocks: the whole block shares one height.
function storyMountainCell(wx: number, wz: number): StoryMountainCell {
  if (wx < -800 || wx > 880 || wz < -900 || wz > -60) return STORY_EMPTY_CELL;
  const S = 4.6;
  // Low-frequency variation changes block size across the massif.
  const ix = Math.floor(wx / S), iz = Math.floor(wz / S);
  let best = Infinity, bx = 0, bz = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = ix + i, cz = iz + j;
    const px = (cx + 0.5 + (hash2D(cx, cz, 1801) - 0.5) * 0.72) * S;
    const pz = (cz + 0.5 + (hash2D(cx, cz, 1802) - 0.5) * 0.72) * S;
    const d = (wx - px) * (wx - px) + (wz - pz) * (wz - pz);
    if (d < best) { best = d; bx = cx; bz = cz; }
  }
  const key = (bx + 1000) * 4096 + (bz + 1000);
  let c = storyMountainCells.get(key);
  if (!c) {
    const x = (bx + 0.5 + (hash2D(bx, bz, 1801) - 0.5) * 0.72) * S;
    const z = (bz + 0.5 + (hash2D(bx, bz, 1802) - 0.5) * 0.72) * S;
    const raw = storyRawMountain(x, z);
    const stepH = 3 + Math.floor(noise2D(x / 38, z / 38, 1712) * 4.999);
    const offset = Math.floor(noise2D(x / 55 + 9, z / 55, 1713) * stepH);
    const q = Math.max(0, Math.round((raw.h - offset) / stepH) * stepH + offset);
    c = { x, z, h: raw.h, peak: raw.peak, q: Math.min(q, Math.round(raw.peak)), rand: hash2D(bx, bz, 1803) };
    storyMountainCells.set(key, c);
  }
  return c;
}

function storySnowAt(wx: number, wz: number, h: number): boolean {
  const c = storyMountainCell(wx, wz);
  if (c.h <= 8 || c.peak < 40) return false;
  const frac = 0.71 + noise2D(c.x / 32, c.z / 32, 1201) * 0.06;
  return h >= c.peak * frac;
}

// ---- Waterfall knoll: one rounded height field ----
const KNOLL_LIP = 52;
// Returns the rocky knoll height, or null outside its footprint.
function storyNearCamera(x: number, z: number): boolean {
  for (const place of REGION1_PLACES) {
    if (Math.hypot(x - place.teeCamPos[0], z - place.teeCamPos[2]) < 5.5) return true;
  }
  // Additional story views: passage to the castle and the close view of the king.
  return Math.hypot(x - 12, z + 196) < 5.5 || Math.hypot(x - 18, z + 252) < 5.5
    || Math.hypot(x - 9.5, z + 11) < 5.5;
}

function storyKnollHeightRaw(x: number, z: number): number | null {
  if (x < -112 || x > 22 || z < -218 || z > -151) return null;
  const road = region1RoadAt(z);
  const roadDist = Math.abs(x - road.x);
  if (roadDist < 7.5) return null;
  if (storyNearCamera(x, z)) return null;
  // Keep the castle-side foreground clear of the waterfall knoll.
  if (z <= -203 && x > -40) return null;
  const river = distToRiver(x, z);

  if (x >= -76 && x <= -36) {
    if (z >= -172) return river.dist < river.width + 1 ? 0 : 3;
    if (z >= -176) return 21;
    if (z >= -179) return 38;
    if (z >= -188) return KNOLL_LIP - 1;
    const back = -188 - z;
    if (back > 22) return null;
    const v = 52 - back * 1.7;
    return Math.max(8, Math.round(v / 5) * 5);
  }

  const left = x < -76;
  const out = left ? (-77 - x) : (x + 35);

  // Irregular buttresses and recesses 4-9 m wide, 2-5 m deep.
  const edges = [-112, -105, -98, -90, -84, -77, -36, -29, -23, -15, -10, -3, 5, 12, 23];
  const reliefs = [0, 2.5, -1.0, 2.0, -1.5, 2.5, 4.0, -1.0, 3.5, -1.5, 2.5, -1.5, 2.0, -1.0];
  let bi = 0;
  while (bi < reliefs.length - 1 && x >= edges[bi + 1]) bi++;
  const relief = reliefs[bi];

  let h: number | null = null;
  const width = left ? 20 : 32;

  // Radial distance from the shoulder tops; the right side falls both outward and toward the camera.
  const lateral = out / width;
  const forward = (z + 184 - relief) / 18;
  const backward = (-184 - z) / 25;
  let rho: number;
  if (forward > 0) {
    // Steeper at the two rock heads, broader sloping shoulders farther out.
    const steep = left ? 1.25 : 1.0;
    rho = Math.sqrt(lateral * lateral + Math.pow(forward, 2) * steep * 0.72);
  } else {
    rho = Math.sqrt(lateral * lateral + backward * backward);
  }

  if (rho < 1.0) {
    // Jittered coherent shoulder patches avoid long horizontal bands.
    const wobble = (noise2D(x / 8, z / 8, 1902) - 0.5) * 0.10;
    const rr = Math.max(0, rho + wobble * smoothstep(0, 0.2, rho));
    const cuts = [0.20, 0.34, 0.46, 0.58, 0.69, 0.80, 0.90, 1.0];
    const levels = left ? [57, 50, 44, 37, 30, 23, 16, 10] : [56, 49, 42, 36, 29, 22, 15, 10];
    let idx = 0;
    while (idx < cuts.length - 1 && rr >= cuts[idx]) idx++;
    h = levels[idx];

    // Rock heads frame the lip itself.
    if (out <= 2 && z <= -177 && z >= -187) h = left ? 57 : 56;
    // Lower the front of the right head so the wall beside the water breaks into stepped rock.
    if (!left && out <= 2 && z > -177 && z <= -170) {
      h = z <= -173 ? 43 : 28;
    }
  }

  // Lower right cliff: broad protruding ledges and grass shelves break up the vertical face.
  if (!left) {
    const shelves = [
      [-31, -169, 5.5, 5.0, 31],
      [-25, -167, 6.0, 5.5, 25],
      [-18, -168, 6.5, 6.0, 21],
      [-11, -172, 6.0, 6.0, 17],
      [-29, -163, 5.0, 3.5, 15],
      [-21, -161, 6.0, 4.0, 12],
      [-13, -164, 5.5, 4.5, 11],
      [-23, -173, 5.0, 4.0, 33],
      [-16, -176, 5.0, 5.0, 28],
    ] as const;
    for (const [sx, sz, rx, rz, sh] of shelves) {
      const e = Math.pow((x - sx) / rx, 2) + Math.pow((z - sz) / rz, 2);
      if (e < 1) h = Math.max(h ?? -100, sh);
    }
  }

  // Right extension and embankment beside the road: same rock field sloping into meadow.
  if (!left && x > -18) {
    const front = -179 + relief * 0.8 - Math.max(0, x + 10) * 0.15;
    const back = -202;
    if (z < front && z > back) {
      const lateralDrop = Math.max(0, x + 18) * 0.72;
      const frontDrop = Math.max(0, z - (front - 8)) * 1.65;
      const backDrop = Math.max(0, back + 9 - z) * 1.8;
      const raw = 32 - lateralDrop - frontDrop - backDrop
        + (noise2D(x / 7, z / 7, 1905) - 0.5) * 5;
      if (raw > 7) {
        const off = bi % 3;
        const level = 7 + Math.floor((raw - 7) / 4) * 4 + off;
        h = Math.max(h ?? -100, Math.min(Math.round(raw), level));
      }
    }
  }

  if (h === null) return null;
  if (z > -171 && river.dist < river.width) return null;
  if (z > -151) return null;
  // Blend the lowest fringe into grass.
  return Math.round(h);
}

const storyKnollCache = new Map<number, number>();
function storyKnollHeight(x: number, z: number): number | null {
  if (x < -112 || x > 22 || z < -218 || z > -151) return null;
  if (!Number.isInteger(x) || !Number.isInteger(z)) return storyKnollHeightRaw(x, z);
  const key = (x + 512) * 1024 + (z + 512);
  const v = storyKnollCache.get(key);
  if (v !== undefined) return v === -999 ? null : v;
  const h = storyKnollHeightRaw(x, z);
  storyKnollCache.set(key, h === null ? -999 : h);
  return h;
}

function storyKnollColour(x: number, y: number, z: number, top: boolean, h: number): number {
  const p = noise2D(x / 6.5 + y / 23, z / 6.5 - y / 11, 1911) * 0.65
    + noise2D(x / 4.5 - y / 8, z / 4.5 + y / 13, 1912) * 0.35;
  const grass = h <= 12 || top;
  if (top) {
    if (x >= -76 && x <= -36 && z < -172 && z >= -188) return z < -180 ? 0x3f9fbe : 0x77746a;
    return p > 0.5 ? 0x5fa646 : 0x559c40;
  }
  void grass;
  const moss = noise2D(x / 5.5 + y / 9, z / 5.5 - y / 7, 1913);
  if (moss > 0.69) return 0x4f813e;
  if (y === h && h > 12) return 0x4e8e3c;
  return p < 0.40 ? 0x7d7567 : p < 0.56 ? 0x898072 : 0x948a79;
}

// Dense, row-major cache for the authored one-metre terrain extent.
// Only needed while building the shared terrain, never during gameplay.
const heightColumns = 1681;
let storyHeightCache: Float64Array | undefined;
// Open, rolling valley beside the castle and for 150 m behind it.
function storyCastleValleyWeight(x: number, z: number): number {
  if (z >= -218 || z <= -535 || x <= -430 || x >= 350) return 0;
  const road = region1RoadAt(z);
  if (Math.abs(x - road.x) < 5.5) return 0;
  // Full weight until 150 m behind the castle.
  let w = smoothstep(-218, -246, z) * (1 - smoothstep(440, 535, -z));
  w *= smoothstep(-430, -340, x) * (1 - smoothstep(280, 350, x));
  // Preserve the waterfall knoll and its western continuation.
  const west = (1 - smoothstep(-104, -88, x)) * (1 - smoothstep(238, 258, -z));
  w *= 1 - west;
  const pyramid = Math.hypot(x - 365, z + 520);
  w *= smoothstep(65, 125, pyramid);
  w *= smoothstep(5.5, 14, Math.abs(x - road.x));
  return w;
}

function storyOpenCastleValley(x: number, z: number, h: number): number {
  if (storyKnollHeight(x, z) !== null) return h;
  const w = storyCastleValleyWeight(x, z);
  if (w <= 0) return h;
  const road = region1RoadAt(z);
  const lateral = Math.abs(x - road.x);
  const rolling = 22 + 12 * smoothstep(15, 150, lateral)
    + 12 * smoothstep(330, 450, -z)
    + (noise2D(x / 38, z / 38, 1971) - 0.5) * 8;
  // Only lower the old high ground; never fill the river or the castle meadow.
  return h > rolling ? Math.round(lerp(h, rolling, w)) : h;
}

function storyMountainHeight(wx: number, wz: number, step: number): number {
  const cache = storyHeightCache;
  const indexed = cache && Number.isInteger(wx) && Number.isInteger(wz)
    && wx >= -800 && wx <= 880 && wz >= -900 && wz <= 440;
  const key = (wz + 900) * heightColumns + wx + 800;
  if (indexed && !Number.isNaN(cache[key])) return cache[key];
  const h = storyOpenCastleValley(wx, wz, storyPyramidGround(wx, wz, storyMountainHeightRaw(wx, wz, step)));
  if (indexed) cache[key] = h;
  return h;
}

// Broad dune/hill supporting the distant golden pyramid above the compressed visual terrain.
let pyramidHeight: number | undefined;
function storyPyramidGround(x: number, z: number, base: number): number {
  const dx = x - 365, dz = z + 520;
  if (Math.abs(dx) > 230 || Math.abs(dz) > 230) return base;
  const d = Math.hypot(dx, dz) + (noise2D(x / 35, z / 35, 1961) - 0.5) * 16;
  if (d >= 220) return base;
  const top = pyramidHeight ??= Math.round(region1GroundY(365, -520) - 8);
  const t = smoothstep(62, 220, d);
  const hill = lerp(top, base, t);
  return Math.round(Math.max(base, hill));
}

function storyMountainHeightRaw(wx: number, wz: number, step: number): number {
  void step;
  const knoll = storyKnollHeight(wx, wz);
  if (knoll !== null) return knoll;
  // Clear leftover old waterfall terrain immediately around the redesigned knoll.
  const aroundKnoll = wx >= -112 && wx <= 22 && wz >= -218 && wz <= -151;

  // The flat camera meadow takes priority over the mountain mask.
  if (wx > -65 && wx < 12 && wz > -272 && wz < -198 && storyNearCamera(wx, wz)) return 19;
  const cell = storyMountainCell(wx, wz);
  const mass = cell.h;
  let allow = 0;
  if (mass > 8) {
    // Keep castles, roads and the foreground meadow open; visual terrain only.
    const road = region1RoadAt(wz);
    const castle = Math.hypot((wx - 18) * 0.85, (wz + 282) * 0.75);
    allow = smoothstep(24, 38, Math.abs(wx - road.x));
    allow = Math.max(allow, smoothstep(305, 330, -wz));
    allow *= smoothstep(30, 43, castle);
    if (wz > -270 && wz < -204 && wx > -55 && wx < 48) {
      allow *= 1 - (smoothstep(-272, -260, wz) * (1 - smoothstep(-215, -204, wz)));
    }
    // A solid mountain replaces the valley completely. Skip all six
    // terrain samples when their result cannot affect the final height.
    if (allow >= 0.999 && mass > 20) return cell.q;
  }
  const g = region1GroundY(wx, wz);

  let base: number;
  const side = storySideAmount(wx, wz);
  if (side > 0) {
    const ox = (noise2D(wx / 30, wz / 30, 1451) - 0.5) * 12;
    const oz = (noise2D(wx / 30 + 4.7, wz / 30 - 3.1, 1452) - 0.5) * 12;
    let sum = 0;
    for (const [sx, sz, w] of [[0, 0, 4], [4, 0, 1], [-4, 0, 1], [0, 4, 1], [0, -4, 1]] as const) {
      const v = region1GroundY(wx + ox + sx, wz + oz + sz);
      sum += w * (v > 26 ? 26 + (v - 26) * 0.28 : v);
    }
    const centre = g > 26 ? 26 + (g - 26) * 0.28 : g;
    const smooth = lerp(centre, sum / 8, side);
    if (smooth > 6) {
      const ripple = (noise2D(wx / 14, wz / 14, 1453) - 0.5) * 1.2 * side;
      base = Math.round(smooth + ripple);
    } else base = Math.round(smooth);
  } else {
    const wobble = (noise2D(wx * 0.045, wz * 0.045, 1451) - 0.5) * 1.6;
    if (g > 26) {
      const compressed = 26 + (g - 26) * 0.28;
      base = Math.round(26 + Math.floor(compressed - 26 + wobble));
    } else {
      base = Math.round(g > 6 ? 6 + Math.floor(g - 6 + wobble) : g);
    }
  }

  // Round off the bare hill on the right of the village view.
  if (wx > 48 && wx < 165 && wz > -145 && wz < -45) {
    const rr = Math.hypot((wx - 105) / 62, (wz + 96) / 43);
    if (rr < 1.15) {
      const dome = 24 + 14 * Math.max(0, Math.cos(Math.min(1, rr / 1.15) * Math.PI / 2));
      const w = 1 - smoothstep(0.65, 1.15, rr);
      const river = distToRiver(wx, wz);
      if (river.dist > river.width + 5) {
        const rounded = dome + (noise2D(wx / 20, wz / 20, 1921) - 0.5) * 2;
        base = Math.round(lerp(base, rounded, w));
      }
    }
  }

  if (aroundKnoll) {
    const road = region1RoadAt(wz);
    const river = distToRiver(wx, wz);
    if (Math.abs(wx - road.x) >= 7 && river.dist > river.width) {
      // Blend the surrounding ground so the old waterfall wall cannot reappear.
      const wx0 = smoothstep(-112, -101, wx) * (1 - smoothstep(13, 22, wx));
      const wz0 = smoothstep(-218, -209, wz) * (1 - smoothstep(-158, -151, wz));
      const w = wx0 * wz0;
      const meadow = 9 + (noise2D(wx / 16, wz / 16, 1931) - 0.5) * 2;
      if (base > meadow) base = Math.round(lerp(base, meadow, w));
    }
  }

  if (wx > -65 && wx < 16 && wz > -272 && wz < -198) {
    // Full flatten across the left lawn so the 1 m terrace riser (the dark line in the path-to-castle view) disappears.
    const w = smoothstep(-65, -53, wx) * (1 - smoothstep(8, 16, wx))
      * smoothstep(-272, -262, wz) * (1 - smoothstep(-204, -198, wz));
    base = Math.round(lerp(base, 19, w));
  }

  if (allow >= 0.999) return Math.max(cell.q, base);
  if (allow > 0) return Math.max(base, Math.round(lerp(base, cell.q, allow)));
  return base;
}

function storySideAmount(x: number, z: number): number {
  const valleyHalfW = z > -95 ? 58 : z > -185 ? 52 : 48;
  const dx = Math.abs(x - region1RoadAt(z).x);
  const edge = (noise2D(x / 22, z / 22, 1454) - 0.5) * 10;
  const river = distToRiver(x, z);
  return smoothstep(valleyHalfW - 12, valleyHalfW + 2, dx + edge) * smoothstep(river.width + 3, river.width + 8, river.dist);
}

function storyMeadowGreen(x: number, z: number): number {
  return storyMix(0x579b3f, 0x62a746, noise2D(x / 38, z / 38, 1461));
}

function storyMix(a: number, b: number, t: number): number {
  const r = Math.round(lerp((a >> 16) & 255, (b >> 16) & 255, t));
  const g = Math.round(lerp((a >> 8) & 255, (b >> 8) & 255, t));
  const bl = Math.round(lerp(a & 255, b & 255, t));
  return (r << 16) | (g << 8) | bl;
}

function storyIsMountain(x: number, z: number, h: number): boolean {
  if (((x > 310 && z < -480) && Math.hypot(x - 365, z + 520) < 130) || Math.hypot(x + 620, z + 640) < 115) return false;
  if (storyKnollHeight(x, z) !== null) return false;
  const c = storyMountainCell(x, z);
  return c.h > 8 && h >= Math.min(c.q, c.h) - 8 && h > 18;
}

// Mountain colour patches span 4-9 m in all three dimensions.
function storyMassifColour(x: number, z: number, h: number, top: boolean): number | null {
  if (storyKnollHeight(x, z) !== null) return null;
  if ((x > 310 && z < -480 && Math.hypot(x - 365, z + 520) < 130) || Math.hypot(x + 620, z + 640) < 115) return null;
  const c = storyMountainCell(x, z);
  if (c.h <= 8) return null;

  // Road-adjacent ground remains ordinary ground even where a distant peak's base reaches it.
  const road = region1RoadAt(z);
  if (Math.abs(x - road.x) < 30 && -z < 315) return null;
  if (Math.hypot((x - 18) * 0.85, (z + 282) * 0.75) < 34) return null;

  const p = noise2D(x / 6.5 + h / 6.5, z / 6.5 - h / 6.5, 1471) * 0.5
    + noise2D(x / 7.5 - z / 9.0 + h / 8.0, z / 7.5 + x / 11.0 + h / 7.0, 1472) * 0.5;
  let colour: number;
  const rock = p < 0.42 ? 0x778496 : p < 0.57 ? 0x8190a1 : 0x8b99aa;
  if (storySnowAt(x, z, top ? h : h + 0.5)) colour = 0xffffff;
  else if (top && c.h < c.peak * 0.30) colour = p < 0.5 ? 0x467d43 : 0x4b8447;
  else colour = rock;
  if (!top) colour = storyMix(colour, 0x000000, 0.10);

  // Shared haze: none within 150 m of any story stop, then a gradual increase with distance.
  const dist = Math.min(
    Math.hypot(x + 7.7, z - 14.5),
    Math.hypot(x - 25.8, z + 110),
    Math.hypot(x - 12, z + 196),
    Math.hypot(x + 12.1, z + 206),
  );
  const snowy = storySnowAt(x, z, top ? h : h + 0.5);
  // Snow keeps its white colour; only the rock below receives the full distant haze.
  const haze = snowy ? 0 : dist <= 300 ? 0 : 0.22 * smoothstep(300, 520, dist);
  return storyMix(colour, 0xa9c7e4, haze);
}

function buildStoryMountainLedges(): VoxelChunkData[] {
  const vol = new VoxelVolume(1.0);
  for (const pk of storyPeaks()) {
    for (const m of pk.masses) {
      for (let k = 0; k < 7; k++) {
        const ang = hash3i(Math.round(m.x), k, Math.round(m.z), 1501) * Math.PI * 2;
        const lx = Math.round(m.x + Math.cos(ang) * m.rx * 0.92);
        const lz = Math.round(m.z + Math.sin(ang) * m.rz * 0.92);
        const ly = storyMountainHeight(lx, lz, 1);
        if (ly < 20 || storySnowAt(lx, lz, ly)) continue;
        const w = 2 + Math.floor(hash3i(lx, 3, lz, 1502) * 3);
        if (ly > 28) continue;
        vol.fillMasonryBox(lx - w, ly, lz - w, lx + w, ly + 1, lz + w, [0x4f9a45, 0x5aa84c, 0x468c3e], 8);
        if (hash3i(lx, 5, lz, 1503) > 0.4) {
          vol.fillWorldBox(lx - 0.5, ly + 1, lz - 0.5, lx + 0.5, ly + 3, lz + 0.5, 0x6b4626, CHUNK_MAT_OPAQUE, 6);
          for (let t = 0; t < 3; t++) {
            const r = 2.6 - t * 0.7;
            vol.fillWorldBox(lx - r, ly + 2.5 + t * 1.6, lz - r, lx + r, ly + 4.1 + t * 1.6, lz + r, 0x2f7d3a, CHUNK_MAT_FOLIAGE, 8);
          }
        }
      }
    }
  }
  return vol.extractChunks("mtnledge1m", 96);
}

function emitHeightfieldRing(
  id: string,
  step: number,
  xMin: number,
  xMax: number,
  zMin: number,
  zMax: number,
  exclXMin: number,
  exclXMax: number,
  exclZMin: number,
  exclZMax: number,
): VoxelChunkData[] {
  const streams = new Map<string, QuadStream>();
  const nxCount = Math.floor((xMax - xMin) / step) + 1;
  const nzCount = Math.floor((zMax - zMin) / step) + 1;
  const heights = new Float32Array(nxCount * nzCount);

  for (let iz = 0; iz < nzCount; iz++) {
    const wz = zMin + iz * step;
    const row = iz * nxCount;
    for (let ix = 0; ix < nxCount; ix++) {
      const wx = xMin + ix * step;
      // Keep the one-cell neighbour band used by the four slope probes.
      if (wx > exclXMin + 2 * step && wx < exclXMax - 2 * step &&
          wz > exclZMin + 2 * step && wz < exclZMax - 2 * step) continue;
      // Story ch1: shift the terrace datum with slow noise so contour steps no longer run as
      // parallel staircase bands; shelves break at ridges instead of circling the mountain.
      // Story ch1: no per-cell datum offset. It made neighbouring terrace tops differ by small amounts,
      // which drew thin contour stripes. Larger, level terraces with clear steps instead.
      // Story ch1 mountains v2: background and side mountains come from stepped rock masses, not a quantised smooth heightfield.
      heights[row + ix] = storyMountainHeight(wx, wz, step);
    }
  }

  const getH = (ix: number, iz: number): number => {
    const cx = ix < 0 ? 0 : ix >= nxCount ? nxCount - 1 : ix;
    const cz = iz < 0 ? 0 : iz >= nzCount ? nzCount - 1 : iz;
    return heights[cz * nxCount + cx];
  };

  const groupSize = step <= 2 ? 220 : 420;

  for (let iz = 0; iz < nzCount; iz++) {
    const wz = zMin + iz * step;
    const row = iz * nxCount;
    for (let ix = 0; ix < nxCount; ix++) {
      const wx = xMin + ix * step;
      // Skip cells already covered by inner higher-res layer (keep 1-cell overlap to prevent seams)
      if (wx > exclXMin + step && wx < exclXMax - step && wz > exclZMin + step && wz < exclZMax - step) {
        continue;
      }

      const h = heights[row + ix];
      const hPX = getH(ix + 1, iz);
      const hNX = getH(ix - 1, iz);
      const hPZ = getH(ix, iz + 1);
      const hNZ = getH(ix, iz - 1);

      const maxDrop = Math.max(h - hPX, h - hNX, h - hPZ, h - hNZ);
      const bKey = `${id}_${Math.floor(wx / groupSize)}_${Math.floor(wz / groupSize)}`;
      let st = streams.get(bKey);
      if (!st) {
        st = new QuadStream(4096);
        streams.set(bKey, st);
      }

      // Color by altitude, slope & biome
      let topHex: number;
      const inDesert = wx > 310 && wz < -480;
      const inVolcano = Math.hypot(wx - -340, wz - -640) < 115;
      if (inVolcano) {
        topHex = h > 112 ? 0x2c2930 : h > 72 ? 0x3f3a44 : 0x564e58;
      } else if (inDesert) {
        topHex = h > 78 ? 0xf2d070 : 0xe4ba58;
      } else if (!inVolcano && !inDesert && storySnowAt(wx, wz, h)) {
        topHex = 0xffffff; // snow caps: solid masses with a ragged lower edge
      } else if (h >= 64) {
        topHex = wz < -300 || Math.abs(wx) > 300 ? 0x92959e : 0x85848a;
      } else if (h >= 42) {
        topHex = wz < -300 || Math.abs(wx) > 300 ? 0x92959e : 0x85848a;
      } else {
        const f = noise2D(wx * 0.02, wz * 0.02, 521) * 0.6 + noise2D(wx * 0.07, wz * 0.07, 522) * 0.4;
        topHex = f > 0.62 ? 0x4f9a52 : f > 0.45 ? 0x468f4a : 0x3f8446;
      }

      const outerKnoll = storyKnollHeight(wx, wz);
      let massifTop = storyMassifColour(wx, wz, h, true);
      const pyramidDune = Math.hypot(wx - 365, wz + 520);
      if (pyramidDune < 215) {
        const blend = 1 - smoothstep(85, 150, pyramidDune);
        const sand = storyMix(0xd9bd88, 0xb8c5c8, 0.25);
        const lower = massifTop ?? (h < 115 && pyramidDune > 85 ? storyMeadowGreen(wx, wz) : topHex);
        massifTop = storyMix(lower, sand, blend);
      }
      if (outerKnoll !== null) massifTop = storyKnollColour(wx, h, wz, true, h);
      const sideMeadow = massifTop === null && !inDesert && !inVolcano && storySideAmount(wx, wz) > 0 && h >= 5;
      if (massifTop !== null) topHex = massifTop;
      else if (sideMeadow) topHex = storyMeadowGreen(wx, wz);

      // Distant peaks: calm horizontal rock strata (bands every ~12 m) instead of an empty white face
      // Story ch1: no horizontal strata bands; one stone tone, snow only on the caps.
      const [tr, tg, tb] = varyHexColor(topHex, ix, Math.round(h), iz, massifTop !== null ? 0 : sideMeadow ? 1 : h >= 42 ? 4 : 10, massifTop !== null || sideMeadow ? 0 : 3);
      // Top face (+Y)
      const aoT = maxDrop > step * 2 && !sideMeadow ? 236 : 255;
      st.push(wx, h, wz, step, step, tr, tg, tb, FACE_PY, CHUNK_MAT_OPAQUE, aoT, aoT, aoT, aoT);

      // Exposed stepped cliff faces (+X, -X, +Z, -Z)
      const sides: readonly [number, number, number, number][] = [
        [FACE_PX, hPX, step * 0.5, 0],
        [FACE_NX, hNX, -step * 0.5, 0],
        [FACE_PZ, hPZ, 0, step * 0.5],
        [FACE_NZ, hNZ, 0, -step * 0.5],
      ];
      for (const [dir, nbH, ox, oz] of sides) {
        if (h > nbH) {
          const span = h - nbH;
          const sideHex = inVolcano
            ? 0x3a343f
            : inDesert
              ? 0xd6a646
                : storySnowAt(wx, wz, h)
                ? 0xe2e1d9
                : h >= 42
                  ? 0x696e79
                  : 0x7f796e;
          const massifSide = storyMassifColour(wx, wz, Math.min(h, nbH + span * 0.5), false);
          const originalFinalSide = outerKnoll !== null ? storyKnollColour(wx, Math.round(h - 2), wz, false, h + 1) : massifSide !== null ? massifSide : sideMeadow ? storyMix(storyMeadowGreen(wx, wz), 0x62a646, 0.35) : sideHex;
          const finalSide = pyramidDune < 215
            ? storyMix(massifSide === null && h < 115 && pyramidDune > 85 ? storyMeadowGreen(wx, wz) : originalFinalSide, storyMix(0xcbb17f, 0xaab8bd, 0.25), 1 - smoothstep(85, 150, pyramidDune))
            : originalFinalSide;
          const uniformSide = sideMeadow || massifSide !== null || outerKnoll !== null;
          const [sr, sg, sb] = varyHexColor(finalSide, ix + dir, Math.round(h), iz, uniformSide ? 0 : h >= 42 ? 3 : 8, uniformSide ? 0 : 3);
          // Story ch1: side faces of mountain steps only slightly darker than tops, so terraces do not read as stripes.
          // Story ch1: alternate light/dark per terrace level so the larger steps read as clear bands.
          // Only the high rock mountains get alternating bands; green hills keep soft step sides (dark bands read as contours).
          const band = h >= 30 ? 236 : 205;
          const sideAo = sideMeadow ? 250 : band;
          st.push(
            wx + ox,
            nbH + span * 0.5,
            wz + oz,
            step,
            span,
            sr,
            sg,
            sb,
            dir,
            CHUNK_MAT_OPAQUE,
            sideAo,
            sideAo,
            250,
            250,
          );
        }
      }

      // Distant forested foothill voxel tree bumps on 2m ring (adds lush silhouette!)
      if (step === 2 && h < 58 && maxDrop <= 2 && hash3i(ix, 0, iz, 941) > 0.89) {
        const treeH = 8 + hash3i(ix, 1, iz, 947) * 8;
        const [lr, lg, lb] = varyHexColor(0x277a3a, ix, 5, iz, 16, 4);
        const cr = 3.2;
        const cy = h + treeH * 0.6;
        st.push(wx, cy + cr * 0.6, wz, cr * 1.4, cr * 1.4, lr, lg, lb, FACE_PY, CHUNK_MAT_FOLIAGE, 255, 255, 255, 255);
        st.push(wx + cr * 0.7, cy, wz, cr * 1.4, treeH * 0.65, lr, lg, lb, FACE_PX, CHUNK_MAT_FOLIAGE, 210, 210, 245, 245);
        st.push(wx - cr * 0.7, cy, wz, cr * 1.4, treeH * 0.65, lr, lg, lb, FACE_NX, CHUNK_MAT_FOLIAGE, 210, 210, 245, 245);
        st.push(wx, cy, wz + cr * 0.7, cr * 1.4, treeH * 0.65, lr, lg, lb, FACE_PZ, CHUNK_MAT_FOLIAGE, 215, 215, 250, 250);
        st.push(wx, cy, wz - cr * 0.7, cr * 1.4, treeH * 0.65, lr, lg, lb, FACE_NZ, CHUNK_MAT_FOLIAGE, 215, 215, 250, 250);
      }
    }
  }

  const out: VoxelChunkData[] = [];
  for (const [k, st] of streams) {
    if (st.count > 0) out.push(st.toChunk(k));
  }
  return out;
}

// ----------------------------------------------------------------------------
// Regions 2-5 Vivid Horizon Landmarks & Fluffy Voxel Sky Clouds (3m grid)
// ----------------------------------------------------------------------------

function buildHorizonLandmarksAndClouds(): VoxelChunkData[] {
  const vol = new VoxelVolume(3.0);

  // 1. ACT 2 — CRYSTAL SPIRE (-140, -490): Giant glowing turquoise & amethyst crystal cluster!
  const csX = -340;
  const csZ = -490;
  const csY = region1GroundY(csX, csZ) - 6;
  for (let i = 0; i < 24; i++) {
    const r = Math.max(2.0, 11 - i * 0.42);
    vol.fillWorldBox(csX - r, csY + i * 3, csZ - r, csX + r, csY + (i + 1) * 3, csZ + r, 0x16e0f0, CHUNK_MAT_EMISSIVE, 10);
  }
  // Flanking amethyst & cyan shards
  for (const [ox, oz, h, col] of [
    [-18, 12, 48, 0xc842f5],
    [16, 15, 42, 0x24f0dc],
    [-10, -16, 54, 0x24f0dc],
    [22, -8, 36, 0xd84cf8],
  ] as const) {
    for (let i = 0; i < Math.floor(h / 3); i++) {
      const r = Math.max(1.5, 6.5 - i * 0.35);
      vol.fillWorldBox(csX + ox - r, csY + i * 3, csZ + oz - r, csX + ox + r, csY + (i + 1) * 3, csZ + oz + r, col, CHUNK_MAT_EMISSIVE, 10);
    }
  }

  // 2. ACT 3 — GREAT SKY BRIDGE (24, -540): Monumental white-marble & gold arches spanning alpine peaks!
  const sbX = -360;
  const sbZ = -540;
  const sbY = Math.round(region1GroundY(24, -540)) + 26;
  vol.fillMasonryBox(sbX - 66, sbY, sbZ - 7, sbX + 66, sbY + 6, sbZ + 7, [0xf6f8fc, 0xe8eef6, 0xffffff], 6);
  vol.fillWorldBox(sbX - 66, sbY + 6, sbZ + 5, sbX + 66, sbY + 9, sbZ + 8, 0xffd242, CHUNK_MAT_EMISSIVE, 4);
  for (const px of [-54, -18, 18, 54]) {
    vol.fillMasonryBox(sbX + px - 5, sbY - 46, sbZ - 6, sbX + px + 5, sbY + 14, sbZ + 6, [0xeef2f8, 0xdce4ee], 6);
    vol.fillWorldBox(sbX + px - 3, sbY + 14, sbZ - 3, sbX + px + 3, sbY + 20, sbZ + 3, 0xffd242, CHUNK_MAT_EMISSIVE, 4);
  }

  // 3. ACT 4 — GOLDEN DESERT PYRAMID (190, -495): Gleaming stepped sandstone & gold pyramid!
  const pyX = 365;
  const pyZ = -520;
  const pyY = region1GroundY(pyX, pyZ) - 8;
  // Solid foundation reaching well below the surrounding dune.
  vol.fillWorldBox(pyX - 40, pyY - 30, pyZ - 40, pyX + 40, pyY, pyZ + 40, 0xd8b878, CHUNK_MAT_OPAQUE, 2, 0);
  for (let t = 0; t < 11; t++) {
    const hw = 42 - t * 3.6;
    const isCap = t >= 9;
    vol.fillWorldBox(
      pyX - hw, pyY + t * 5.5, pyZ - hw,
      pyX + hw, pyY + (t + 1) * 5.5, pyZ + hw,
      isCap ? 0xffd83b : 0xebc052,
      isCap ? CHUNK_MAT_EMISSIVE : CHUNK_MAT_OPAQUE,
      10,
    );
  }

  // 4. ACT 5 — SMOKING VOLCANO / DRAGON CITADEL (-42, -650): Colossal dark cone, lava rivers & smoke!
  const vx = -620;
  const vz = -640;
  const vy = Math.round(region1GroundY(-620, -640)) - 12;
  for (let t = 0; t < 24; t++) {
    const r = Math.max(18, 72 - t * 2.2);
    vol.fillEllipsoid(vx, vy + t * 5, vz, r, 4.5, r, [0x302b36, 0x3e3744, 0x26222c], CHUNK_MAT_OPAQUE, 10);
  }
  // Glowing molten lava caldera & cascading lava rivers facing the valley!
  vol.fillWorldBox(vx - 18, vy + 96, vz - 18, vx + 18, vy + 104, vz + 18, 0xff5a18, CHUNK_MAT_EMISSIVE, 12);
  for (let i = 0; i < 22; i++) {
    const ly = vy + 118 - i * 3.8;
    const lz = vz + 16 + i * 2.1;
    const lx = vx + Math.sin(i * 0.45) * 6;
    vol.fillWorldBox(lx - 4.5, ly - 2, lz - 3, lx + 4.5, ly + 2, lz + 4, i % 3 === 0 ? 0xffaa22 : 0xff4812, CHUNK_MAT_EMISSIVE, 10);
  }
  // Towering curling volcano smoke plume
  for (let s = 0; s < 5; s++) {
    vol.fillEllipsoid(vx + s * 10, vy + 134 + s * 12, vz - s * 4, 14 + s * 4, 7 + s * 2, 13 + s * 3, [0x5a5662, 0x706c78], CHUNK_MAT_OPAQUE, 8);
  }

  // Story ch1: horizon-chunk sky clouds removed; they were cut by the top frame edge.
  // The sculpted cumulus clouds in Unreal (CloudTopISM/CloudBotISM) are the only sky clouds.



  return vol.extractChunks("horizon3m", 260);
}

// ----------------------------------------------------------------------------
// Destructible Targets, Barricades, Shield Crystals & 14m Slime King Boss
// (Individual destructible voxels in spec.voxels — exact hit/quest rules!)
// ----------------------------------------------------------------------------

function buildDestructibleTargetsAndBoss(b: VoxelBuilder): void {
  // === PLACE 1: GOLDEN BELL, WOODEN GATE DOORS & DESTRUCTIBLE VILLAGE PROPS ===
  const bell = REGION1_QUEST_TARGETS.bell;
  // Hanging Golden Bell (unmistakable glowing target at (4, 10.0, -43))
  // Real bell silhouette: crown loop, narrow shoulder, flared skirt, dark rim band, clapper.
  const BF = VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_TARGET;
  const bellRows: Array<[number, number, number]> = [
    // [centre y offset, half width, half height]
    [2.6, 0.45, 0.35],
    [2.0, 0.8, 0.35],
    [1.4, 1.25, 0.3],
    [0.8, 1.6, 0.3],
    [0.2, 1.9, 0.3],
    [-0.4, 2.2, 0.3],
    [-1.0, 2.6, 0.3],
    [-1.6, 3.1, 0.3],
  ];
  for (const [oy, hw2, hh] of bellRows) {
    // Tapered bronze shell with a raised sunlit ridge on the front,
    // a darker lip and a visible clapper under the mouth.
    const depth = Math.min(5.2, hw2 * 2);
    const metal = oy === .8 || oy === -1.6 ? VoxelMat.LEAVES_GOLD : VoxelMat.GOLD;
    b.add(bell.x, bell.y + oy, bell.z + .75, hw2 * 2.8, hh * 2, depth, metal, BF, bell.tag);
    b.add(bell.x, bell.y + oy, bell.z + .75 + depth/2, hw2*1.85, hh*2, .42, VoxelMat.BANNER_GOLD, BF, bell.tag);
    b.add(bell.x-hw2*.51, bell.y + oy, bell.z + 1 + depth/2, .36, hh*2, .12, VoxelMat.WINDOW_GLOW, BF, bell.tag);
  }
  // darker rim lip under the skirt
  b.add(bell.x, bell.y - 2.05, bell.z + .75, 9.2, 0.55, 5.6, VoxelMat.LEAVES_GOLD, BF, bell.tag);
  // dark mouth under the rim so the skirt reads as a hollow bell
  b.add(bell.x, bell.y - 2.32, bell.z + .75, 8.3, 0.18, 5.3, VoxelMat.METAL_DARK, BF, bell.tag);
  // clapper
  b.add(bell.x, bell.y - 2.95, bell.z + 2.4, 1.8, 1.65, 1.8, VoxelMat.GOLD, BF, bell.tag);

  // Destructible wooden gate doors & village crates/barrels around Place 1
  for (let gx = -1.5; gx <= 9.5; gx += 1.0) {
    for (let gy = 3.5; gy <= 7.5; gy += 1.0) {
      b.add(gx, gy, -43, 0.96, 0.96, 0.9, VoxelMat.PLANKS, VOXEL_FLAG_DESTRUCTIBLE, "p1-gate");
    }
  }
  // Destructible barrels, crates & hay bales near gatehouse & square
  for (const [cx, cz] of [
    [-5, -39], [-4, -39], [13, -39], [14, -39],
    [-6, -47], [14, -47], [-3, -53], [11, -53],
  ]) {
    const cy = region1GroundY(cx, cz);
    for (let dy = 0; dy < 3; dy++) {
      b.add(cx, cy + 0.5 + dy * 0.9, cz, 0.9, 0.9, 0.9, dy === 2 ? VoxelMat.SANDSTONE : VoxelMat.WOOD, VOXEL_FLAG_DESTRUCTIBLE, "p1-prop");
    }
  }

  // === PLACE 2: BRIDGE BARRICADE BOULDERS & LEFT/RIGHT TNT CHARGES ===
  const tL = REGION1_QUEST_TARGETS.tntLeft;
  const tR = REGION1_QUEST_TARGETS.tntRight;
  for (const tnt of [tL, tR]) {
    // A tall fuse with a bright live tip above the barricade. Its visible blocks
    // also catch higher shots from the raised tee.
    for (let k = 5; k <= 7; k++) {
      const spark = k === 7;
      b.add(tnt.x, tnt.y + k * .95, tnt.z, spark ? 1.65 : .7, 1, spark ? 1.65 : .7,
        spark ? VoxelMat.TNT_CORE : VoxelMat.TIMBER_DARK,
        VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_TNT | VOXEL_FLAG_TARGET, tnt.tag);
    }
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -2; dy <= 4; dy++) {
        for (let dz = -1; dz <= 1; dz++) {
          const mat = dy >= 3 ? VoxelMat.GOLD : dy === 0 ? VoxelMat.SNOW : VoxelMat.TNT;
          b.add(
            tnt.x + dx * 1.0, tnt.y + dy * 0.95, tnt.z + dz * 1.0,
            0.94, 0.94, 0.94,
            mat,
            VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_TNT | VOXEL_FLAG_TARGET | VOXEL_FLAG_GLOW,
            tnt.tag,
          );
        }
      }
    }
  }
  // Heavy mossy boulder & timber barricade blocking the Stone Bridge
  for (let bx = -23.5; bx <= -16.5; bx += 1.0) {
    for (let bz = -153; bz <= -147; bz += 1.0) {
      const h = 3 + Math.floor(hash2D(Math.round(bx), Math.round(bz), 701) * 3);
      for (let dy = 0; dy < h; dy++) {
        const mat = dy % 2 === 0 ? VoxelMat.COBBLE : VoxelMat.STONE;
        b.add(bx, 8.5 + dy * 0.95, bz, 0.95, 0.95, 0.95, mat, VOXEL_FLAG_DESTRUCTIBLE, "p2-barricade");
      }
    }
  }

  // === PLACE 3: FACETED SHIELD CRYSTALS & ROUNDED SLIME KING (portable fine voxels, BKVX v1) ===
  for (const cr of [REGION1_QUEST_TARGETS.crystalLeft, REGION1_QUEST_TARGETS.crystalRight]) {
    const gy = region1GroundY(cr.x, cr.z);
    appendFacetedCrystalVoxels(b, cr.x, Math.min(gy, cr.y - 2.4), cr.z, cr.tag, cr === REGION1_QUEST_TARGETS.crystalLeft);
  }
  appendSlimeKingVoxels(b, 18, 21.6, -281, REGION1_QUEST_TARGETS.crown.tag);
  // Pale stone backdrop directly behind the Slime King so his lime body and face read against stone, not green.
  for (let dx = -11; dx <= 11; dx += 0.5) {
    for (let dy = 0; dy <= 20; dy += 0.5) {
      const arch = (dx / 11) ** 2 + ((dy - 8) / 14) ** 2;
      if (dy > 8 && arch > 1.05) continue;
      b.add(18 + dx, 21.6 + dy, -289.5, 0.5, 0.5, 0.6, VoxelMat.SNOW, 0, 'king-backdrop');
    }
  }
  // Destructible keep courtyard crenellations & banners (extra satisfying golf destruction + keeps >2500 voxel richness!)
  for (let i = 0; i < 16; i++) {
    const cx = 6 + i * 1.6;
    b.add(cx, 20.6, -262, 0.9, 1.1, 0.9, i % 2 === 0 ? VoxelMat.STONE : VoxelMat.WOOD, VOXEL_FLAG_DESTRUCTIBLE, "p3-wall");
  }
  // Extra destructible target stacks along valley & keep for rich blockkaos smashing
  for (const [tx, tz] of [
    [-8, -43], [16, -43], [-28, -148], [-12, -148],
    [-4, -262], [42, -262], [-6, -270], [44, -270],
  ]) {
    const ty = region1GroundY(tx, tz);
    for (let dy = 0; dy < 4; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        b.add(tx + dx * 0.95, ty + 0.5 + dy * 0.95, tz, 0.92, 0.92, 0.92, dy === 3 ? VoxelMat.WINDOW_GLOW : VoxelMat.COBBLE, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_BANNER, "p-pillar");
      }
    }
  }

  // 3 Optional Side Targets (+50 XP bonus each!)
  const sw = REGION1_QUEST_TARGETS.sideWindmill;
  b.add(sw.x, sw.y, sw.z, 2.2, 2.2, 2.2, VoxelMat.GOLD, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_GLOW | VOXEL_FLAG_TARGET, sw.tag);
  const sc = REGION1_QUEST_TARGETS.sideChest;
  b.add(sc.x, sc.y, sc.z, 2.4, 1.8, 2.0, VoxelMat.GOLD, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_GLOW | VOXEL_FLAG_TARGET, sc.tag);
  const sb = REGION1_QUEST_TARGETS.sideTowerBell;
  b.add(sb.x, sb.y, sb.z, 2.6, 2.6, 2.6, VoxelMat.GOLD, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_GLOW | VOXEL_FLAG_TARGET, sb.tag);

  // Horizon beacon markers in spec.voxels (preserves minZ <= -360 & maxY >= 50 invariants)
  // Story ch1: the cyan horizon beacon floated in the sky of the waterfall and castle views. Parked below.
  b.add(-140, -300, -490, 4, 8, 4, VoxelMat.CRYSTAL_CYAN, VOXEL_FLAG_GLOW);
  b.add(24, 112, -540, 6, 4, 4, VoxelMat.GOLD, VOXEL_FLAG_GLOW);
  b.add(190, 96, -495, 6, 6, 6, VoxelMat.GOLD, VOXEL_FLAG_GLOW);
  b.add(-620, 120, -650, 10, 8, 10, VoxelMat.LAVA, VOXEL_FLAG_GLOW); // moved with the volcano so no orange square floats by the left peak
}

// ----------------------------------------------------------------------------
// Cached Chunk Build (built once per session, shared across Place 0/1/2!)
// ----------------------------------------------------------------------------

const valleyTrees = new VoxelBuilder();
let cachedTerrainChunks: VoxelChunkData[] | null = null;
// Every stage and every seamless journey uses exactly the same terrain.
function getStoryStageTerrain(): VoxelChunkData[] {
  return getOrBuildRegion1Chunks();
}

// Both the meshed scenery and the breakable trees belong to the same build.
export type StoryTerrain = { chunks: VoxelChunkData[]; trees: VoxelBuilder["voxels"] };

export function storyTerrainReady(): boolean {
  return cachedTerrainChunks !== null;
}

export function buildStoryTerrain(progress: (step: number) => void): StoryTerrain {
  return { chunks: getOrBuildRegion1Chunks(progress), trees: valleyTrees.voxels };
}

export function installStoryTerrain(data: StoryTerrain): void {
  if (cachedTerrainChunks) return;
  for (const tree of data.trees) valleyTrees.voxels.push(tree);
  cachedTerrainChunks = data.chunks;
}

function getOrBuildRegion1Chunks(progress?: (step: number) => void): VoxelChunkData[] {
  if (cachedTerrainChunks) return cachedTerrainChunks;

  const heroVol = new VoxelVolume(0.5);
  buildHeroStructures(heroVol);
  const heroChunks = heroVol.extractChunks("hero05m", 96);

  storyHeightCache = new Float64Array(heightColumns * 1341).fill(NaN);
  const valleyChunks = buildInnerValleyAndForests();
  progress?.(1);

  const foothillChunks = emitHeightfieldRing(
    "foothills2m", 1,
    -280, 280, -440, 180,
    -128, 128, -352, 64,
  );

  const outerMountainChunks = emitHeightfieldRing(
    "mountains4m", 1,
    -800, 880, -900, 440,
    -280, 280, -440, 180,
  );

  const mountainLedgeChunks = buildStoryMountainLedges();
  progress?.(2);
  storyHeightCache = undefined;

  const castle025Chunks = buildGrandFairytaleCastle025(18, 20.0, -282);
  const meadow025Chunks = buildSunlitMeadow025(-60, 64, -262, -176, region1GroundY);
  const village025Chunks = buildVillageAndMill025(region1GroundY);
  const horizonChunks = buildHorizonLandmarksAndClouds();
  progress?.(3);

  cachedTerrainChunks = calmStoryChunkColours(optimizeStoryChunks([
    ...heroChunks,
    ...valleyChunks,
    ...foothillChunks,
    ...outerMountainChunks,
    ...mountainLedgeChunks,
    ...horizonChunks,
    ...castle025Chunks,
    ...meadow025Chunks,
    ...village025Chunks,
  ]));
  return cachedTerrainChunks;
}

/**
 * Bridge quest "before" state: cut a clear ~5 m gap out of the stone bridge deck (x -20, z -150)
 * by dropping terrain quads inside the gap box. Returns new chunk objects; the cached chunks are untouched.
 */
export function cutRegion1BridgeGap(chunks: VoxelChunkData[]): VoxelChunkData[] {
  const STRIDE = 28;
  return chunks.map((c) => {
    const dv = new DataView(c.quads);
    const keep: number[] = [];
    for (let i = 0; i < c.quadCount; i++) {
      const off = i * STRIDE;
      const cx = dv.getFloat32(off, true), cy = dv.getFloat32(off + 4, true), cz = dv.getFloat32(off + 8, true);
      const su = dv.getFloat32(off + 12, true), sv = dv.getFloat32(off + 16, true);
      const dir = new Uint8Array(c.quads)[off + 23] & 7;
      // axis aligned extent of the quad: normal axis dir>>1 has zero thickness
      const ext = [0, 0, 0];
      const nAxis = dir >> 1;
      const axes = [0, 1, 2].filter((a) => a !== nAxis);
      ext[axes[0]] = su * 0.5; ext[axes[1]] = sv * 0.5;
      const overlaps = cx + ext[0] > -25.8 && cx - ext[0] < -14.2 && cz + ext[2] > -152.6 && cz - ext[2] < -147.4 && cy + ext[1] > 5.6 && cy - ext[1] < 12.6;
      if (!overlaps) keep.push(i);
    }
    if (keep.length === c.quadCount) return c;
    const out = new ArrayBuffer(keep.length * STRIDE);
    const src = new Uint8Array(c.quads);
    const dst = new Uint8Array(out);
    keep.forEach((qi, k) => dst.set(src.subarray(qi * STRIDE, qi * STRIDE + STRIDE), k * STRIDE));
    return { id: c.id, quadCount: keep.length, quads: out };
  });
}

/**
 * Clear green foliage/vines/trees around the Slime King (x 18, z -281): drop green-dominant terrain quads
 * within 6 m to each side of his body (x 4..32) and in front of / beside him (z -296..-262), above the ground.
 */
/** After the bridge is repaired: drop the old stone parapet posts, caps and loose blocks standing on the deck,
 * so only the clean plank deck and simple railings (rp-bridge) remain. */
export function clearRegion1BridgeClutter(chunks: VoxelChunkData[]): VoxelChunkData[] {
  const STRIDE = 28;
  return chunks.map((c) => {
    const dv = new DataView(c.quads);
    const u8 = new Uint8Array(c.quads);
    const keep: number[] = [];
    for (let i = 0; i < c.quadCount; i++) {
      const off = i * STRIDE;
      const cx = dv.getFloat32(off, true), cy = dv.getFloat32(off + 4, true), cz = dv.getFloat32(off + 8, true);
      const clutter = cx > -27.5 && cx < -12.5 && cz > -165.5 && cz < -134.5 && cy > 8.35 && cy < 14.5;
      if (!clutter) keep.push(i);
    }
    if (keep.length === c.quadCount) return c;
    const out = new ArrayBuffer(keep.length * STRIDE);
    const dst = new Uint8Array(out);
    keep.forEach((qi, k) => dst.set(u8.subarray(qi * STRIDE, qi * STRIDE + STRIDE), k * STRIDE));
    return { id: c.id, quadCount: keep.length, quads: out };
  });
}

export function clearRegion1KingSurroundings(chunks: VoxelChunkData[]): VoxelChunkData[] {
  const STRIDE = 28;
  return chunks.map((c) => {
    const dv = new DataView(c.quads);
    const u8 = new Uint8Array(c.quads);
    const keep: number[] = [];
    for (let i = 0; i < c.quadCount; i++) {
      const off = i * STRIDE;
      const cx = dv.getFloat32(off, true), cy = dv.getFloat32(off + 4, true), cz = dv.getFloat32(off + 8, true);
      const r = u8[off + 20], g = u8[off + 21], b = u8[off + 22];
      const green = g > r + 18 && g > b + 18;
      const near = cx > 3 && cx < 33 && cz > -297 && cz < -262 && cy > 20.5;
      if (!(green && near)) keep.push(i);
    }
    if (keep.length === c.quadCount) return c;
    const out = new ArrayBuffer(keep.length * STRIDE);
    const dst = new Uint8Array(out);
    keep.forEach((qi, k) => dst.set(u8.subarray(qi * STRIDE, qi * STRIDE + STRIDE), k * STRIDE));
    return { id: c.id, quadCount: keep.length, quads: out };
  });
}

// ----------------------------------------------------------------------------
// Public Entry Point
// ----------------------------------------------------------------------------

export function buildRegion1StoryStage(stageIndex: number): VoxelSceneSpec {
  const idx = clamp(Math.floor(stageIndex), 0, REGION1_PLACES.length - 1);
  const place = REGION1_PLACES[idx];
  const b = new VoxelBuilder();

  // Destructible targets, barricades, crystals & 14m Slime King Boss
  buildDestructibleTargetsAndBoss(b);

  // Add destructible village crates/stacks to guarantee rich smashable count (>= 2500)
  // while keeping all static landscape in the chunked terrain meshes!
  const extraStacks: Array<[number, number, number]> = [
    [-10, -28, 5], [14, -28, 5], [-11, -54, 6], [19, -54, 6],
    [-16, -78, 5], [12, -78, 5], [-32, -138, 6], [-8, -138, 6],
    [-32, -162, 5], [-8, -162, 5], [-14, -42, 6], [24, -42, 6],
  ];
  for (const [sx, sz, sh] of extraStacks) {
    const sy = region1GroundY(sx, sz);
    for (let dy = 0; dy < sh; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          if (Math.abs(dx) === 0 && Math.abs(dz) === 0 && dy < sh - 1) continue;
          b.add(
            sx + dx * 0.92, sy + 0.5 + dy * 0.92, sz + dz * 0.92,
            0.9, 0.9, 0.9,
            dy === sh - 1 ? (sz < -120 ? VoxelMat.WOOD : VoxelMat.BRICK_RED) : VoxelMat.STONE,
            VOXEL_FLAG_DESTRUCTIBLE,
            "p-tower",
          );
        }
      }
    }
  }

  // Ensure >= 2600 voxels for rich destructible masonry on the keep & gatehouse walls
  if (b.voxels.length < 2600) {
    const need = 2600 - b.voxels.length;
    for (let i = 0; i < need; i++) {
      const col = i % 34;
      const row = Math.floor(i / 34);
      const wx = 1 + col * 1.0;
      const wy = 20.5 + (row % 8) * 0.95;
      const wz = -296.5 - Math.floor(row / 8) * 1.0;
      b.add(wx, wy, wz, 0.94, 0.94, 0.94, (col + row) % 3 === 0 ? VoxelMat.SANDSTONE : VoxelMat.COBBLE, VOXEL_FLAG_DESTRUCTIBLE, "p3-keepwall");
    }
  }

  // Animated wandering mobs (friendly villagers + playful slimes near the keep!)
  b.addMob(MobKind.VILLAGER, -3, region1GroundY(-3, -55), -55, { patrolR: 2.5, scale: 1.15 });
  b.addMob(MobKind.VILLAGER, 11, region1GroundY(11, -61), -61, { patrolR: 3.0, scale: 1.15 });
  b.addMob(MobKind.VILLAGER, 3, region1GroundY(3, -68), -68, { patrolR: 2.5, scale: 1.1 });
  b.addMob(MobKind.SLIME, -6, 20.0, -258, { patrolR: 3.0, scale: 1.35 });
  b.addMob(MobKind.SLIME, 43, 20.0, -258, { patrolR: 3.0, scale: 1.35 });
  b.addMob(MobKind.SLIME, 44, 20.0, -252, { patrolR: 2.5, scale: 1.45 });
  // Cheering villagers for Unreal (mob channel): parked below the world until their place is cleared, then they jump.
  for (const [vx, vz] of [[-1.2, -24], [-3.4, -28], [9.2, -24], [11.4, -28], [1.0, -21], [7.2, -21]]) b.addMob(MobKind.VILLAGER, vx, -300, vz, { patrolR: 0, scale: 1.6 });
  for (const [vx, vz] of [[-23, -143], [-17, -145], [-22.5, -156], [-17.5, -158], [-20, -140]]) b.addMob(MobKind.VILLAGER, vx, -300, vz, { patrolR: 0, scale: 1.6 });
  for (const [vx, vz] of [[2, -236], [7, -234], [12, -236], [-2, -238], [16, -238]]) b.addMob(MobKind.VILLAGER, vx, -300, vz, { patrolR: 0, scale: 1.6 });


  // Portable chapter props (spec.voxels, so Unreal draws them too). Tags drive the animation channel (voxel.moved).
  const addRing = (cx: number, cy: number, cz: number, r: number, tag: string) => {
    const n = 28;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      b.add(cx + Math.cos(a) * r, cy + Math.sin(a) * r, cz, 0.62, 0.62, 0.35, VoxelMat.GOLD, VOXEL_FLAG_GLOW, tag);
    }
    // arrow above the ring: shaft + head
    const ay = cy + r + 2.4;
    b.add(cx, ay + 1.0, cz, 0.7, 1.6, 0.4, VoxelMat.GOLD, VOXEL_FLAG_GLOW, tag + '-arrow');
    for (let k = 0; k < 3; k++) b.add(cx, ay - 0.2 - k * 0.45, cz, 2.2 - k * 0.7, 0.45, 0.4, VoxelMat.GOLD, VOXEL_FLAG_GLOW, tag + '-arrow');
  };
  addRing(4, 10.0, -40.6, 4.6, 'mk-bell');
  addRing(-24, 11.4, -143.6, 3.2, 'mk-tnt-left');
  addRing(-16, 11.4, -150.6, 3.2, 'mk-tnt-right');
  addRing(18, 35.5, -277.6, 5.2, 'mk-crown');
  // shockwave ring for the bell hit, parked below the world until the hit
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2;
    b.add(4 + Math.cos(a) * 1.0, -300 + Math.sin(a) * 1.0, -41, 0.5, 0.5, 0.3, VoxelMat.GOLD, VOXEL_FLAG_GLOW, 'fx-shock');
  }
  // repaired golden bridge deck + railings, parked below until the bridge is repaired
  // Clean plank deck: a few wide boards across the span, no loose cubes or gold caps.
  for (let px = -24.0; px <= -16.0; px += 2.0) {
    b.add(px, -300, -150, 2.0, 0.4, 29.0, VoxelMat.PLANKS, 0, 'rp-bridge');
  }
  for (const side of [-1, 1]) {
    // simple continuous railing
    b.add(-20 + side * 4.4, -300, -150, 0.28, 0.28, 29.0, VoxelMat.WOOD, 0, 'rp-bridge');
    for (let pz = -164; pz <= -136; pz += 3.5) b.add(-20 + side * 4.4, -300, pz, 0.34, 1.5, 0.34, VoxelMat.WOOD, 0, 'rp-bridge');
  }
  // broken planks hanging in the gap (before repair)
  for (let i = 0; i < 7; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    b.add(-23.6 + i * 1.2, 7.6 - (i % 3) * 0.25, -150 + side * 2.9, 1.0, 0.22, 2.6, VoxelMat.WOOD, 0, 'bk-plank');
  }
  // Stone bell tower above the gate roof (roof top ~17.5): masonry corner piers, stone balustrade,
  // open arched sides, a gold bell hanging inside, blue hip roof. The rung bell is hoisted up into it.
  {
    const x0 = -1.2, x1 = 9.2, z0 = -45.4, z1 = -40.6;
    // floor slab
    for (let px = x0; px <= x1; px += 0.8) for (let pz = z0; pz <= z1; pz += 0.8) b.add(px, 17.6, pz, 0.8, 0.6, 0.8, VoxelMat.STONE, 0, 'belfry');
    // corner piers
    for (const px of [x0 + 0.4, x1 - 0.4]) for (const pz of [z0 + 0.4, z1 - 0.4]) {
      for (let py = 18.0; py <= 25.2; py += 0.8) b.add(px, py, pz, 1.2, 0.8, 1.2, VoxelMat.STONE, 0, 'belfry');
    }
    // balustrade: low stone rail around the floor with small openings
    for (let px = x0; px <= x1; px += 0.8) for (const pz of [z0, z1]) {
      b.add(px, 18.3, pz, 0.8, 0.8, 0.5, VoxelMat.STONE, 0, 'belfry');
      if (Math.round((px - x0) / 0.8) % 2 === 0) b.add(px, 19.1, pz, 0.4, 0.8, 0.4, VoxelMat.COBBLE, 0, 'belfry');
      b.add(px, 19.9, pz, 0.8, 0.4, 0.6, VoxelMat.STONE_DARK, 0, 'belfry');
    }
    for (let pz = z0; pz <= z1; pz += 0.8) for (const px of [x0, x1]) {
      b.add(px, 18.3, pz, 0.5, 0.8, 0.8, VoxelMat.STONE, 0, 'belfry');
      b.add(px, 19.9, pz, 0.6, 0.4, 0.8, VoxelMat.STONE_DARK, 0, 'belfry');
    }
    // lintels across the open sides, just under the roof
    for (let px = x0; px <= x1; px += 0.8) for (const pz of [z0 + 0.4, z1 - 0.4]) b.add(px, 25.4, pz, 0.8, 0.6, 0.8, VoxelMat.STONE_DARK, 0, 'belfry');
    for (let pz = z0; pz <= z1; pz += 0.8) for (const px of [x0 + 0.4, x1 - 0.4]) b.add(px, 25.4, pz, 0.8, 0.6, 0.8, VoxelMat.STONE_DARK, 0, 'belfry');
    // gold bell hanging in the tower (visible before the hoist; the hoisted bell arrives here too)
    for (let py = 22.6; py <= 24.2; py += 0.6) {
      const r = 0.7 + (24.2 - py) * 0.45;
      for (let px = 4 - r; px <= 4 + r; px += 0.5) for (let pz = -43 - r; pz <= -43 + r; pz += 0.5) {
        if (Math.hypot(px - 4, pz + 43) <= r) b.add(px, py, pz, 0.5, 0.6, 0.5, VoxelMat.GOLD, 0, 'belfry');
      }
    }
    b.add(4, 24.8, -43, 0.3, 0.8, 0.3, VoxelMat.WOOD, 0, 'belfry');
    // blue hip roof with eaves
    for (let layer = 0; layer < 4; layer++) {
      const inset = layer * 0.9;
      for (let px = x0 - 0.6 + inset; px <= x1 + 0.6 - inset; px += 0.8) for (let pz = z0 - 0.6 + inset; pz <= z1 + 0.6 - inset; pz += 0.8) {
        b.add(px, 26.0 + layer * 0.6, pz, 0.8, 0.6, 0.8, VoxelMat.BANNER_BLUE, 0, 'belfry');
      }
    }
  }
  // village bunting across the opened gate (after the bell)
  for (let i = 0; i < 10; i++) {
    const col = [VoxelMat.BANNER_GOLD, VoxelMat.BANNER_RED, VoxelMat.BANNER_BLUE][i % 3];
    b.add(-1.5 + i * 1.2, -300, -40.2, 0.7, 0.9, 0.12, col, 0, 'rp-bunting');
  }
  // castle banners: red with gold trim before victory, blue after, bright after (parked below until then)
  for (const [bx, by, bz] of [[-1, 29, -263.6], [37, 29, -263.6], [-1, 34, -292.6], [37, 34, -292.6], [18, 41, -297.8]]) {
    for (let dy = 0; dy < 11; dy += 1.0) b.add(bx, by - 5 + dy, bz, 3.0, 1.0, 0.5, dy < 1 || dy >= 10 ? VoxelMat.BANNER_GOLD : VoxelMat.BANNER_RED, 0, 'bn-dark');
    for (let dy = 0; dy < 11; dy += 1.0) b.add(bx, -300, bz, 3.4, 1.0, 0.5, dy < 1 ? VoxelMat.BANNER_GOLD : VoxelMat.BANNER_BLUE, 0, 'bn-bright');
  }
  // slime cubes for the king's burst, parked below
  for (let i = 0; i < 60; i++) b.add(18, -300, -281, 0.9, 0.9, 0.9, VoxelMat.GRASS_BRIGHT, 0, 'fx-slime');
  // stars for the king hit, parked below
  for (let i = 0; i < 9; i++) b.add(18, -300, -277, 0.7, 0.7, 0.7, VoxelMat.GOLD, VOXEL_FLAG_GLOW, 'fx-star');
  // flying crown copy for the hit, parked below
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; b.add(18 + Math.cos(a) * 3.0, -300, -280 + Math.sin(a) * 3.0, 1.4, 1.4, 1.4, VoxelMat.GOLD, VOXEL_FLAG_GLOW, 'fx-crown'); }

  const terrainChunks = getStoryStageTerrain();
  for (const tree of valleyTrees.voxels) b.voxels.push({ ...tree });

  return {
    mode: "story",
    stageId: place.stageId,
    stageIndex: idx,
    stageCount: 15,
    titleSv: place.title.sv,
    titleEn: place.title.en,
    subtitleSv: place.subtitle.sv,
    subtitleEn: place.subtitle.en,
    objectiveSv: place.dialogue.start.sv,
    objectiveEn: place.dialogue.start.en,
    sunDir: [0.42, 0.86, 0.32],
    skyTopHex: 0x1674e8,
    skyHorizonHex: 0x9ed8ff,
    fogHex: 0x9ed8ff,
    groundHex: 0x47b53b,
    waterLevel: WATER_LEVEL,
    teePos: [...place.teePos],
    targetPos: [...place.targetPos],
    mechanic: "standard",
    parShots: idx === 2 ? 4 : 3,
    targetDestructionPct: idx === 0 ? 32 : idx === 1 ? 35 : 38,
    regionId: REGION1_ID,
    // A unit cell placed at y occupies [y, y+1]. Use its top for shots.
    groundAt: (x, z) => Math.round(region1GroundY(Math.floor(x), Math.floor(z))) + 1,
    stageVoxelBounds: { zMin: place.zMin, zMax: place.zMax },
    voxels: b.voxels,
    mobs: b.mobs,
    terrainChunks,
  };
}

