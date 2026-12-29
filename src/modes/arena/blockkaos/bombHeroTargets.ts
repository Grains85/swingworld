import { addButtress, addGrandStairs, addTntBarrelStack, weatheredMat } from "./voxelArchKit";
import {
  MobKind,
  VOXEL_FLAG_DESTRUCTIBLE,
  VOXEL_FLAG_GLOW,
  VOXEL_FLAG_TNT,
  VoxelMat,
  type VoxelMatId,
} from "./palette";
import type { VoxelBuilder } from "./builder";

const D = VOXEL_FLAG_DESTRUCTIBLE;
const DT = VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_TNT | VOXEL_FLAG_GLOW;
const DG = VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_GLOW;

/** Helper: architectural tower with corner quoins, recessed glowing windows, battlements, and optional tapered spire roof. */
function addArchTower(
  b: VoxelBuilder,
  cx: number,
  cy: number,
  cz: number,
  wBlocks: number,
  hBlocks: number,
  bs: number,
  wallMat: VoxelMatId,
  trimMat: VoxelMatId,
  roofMat: VoxelMatId,
  tag: string,
  opts?: { spire?: boolean; tntBandY?: number; windowMat?: VoxelMatId },
): void {
  const half = ((wBlocks - 1) * bs) * 0.5;
  const winMat = opts?.windowMat ?? VoxelMat.WINDOW_GLOW;
  for (let y = 0; y < hBlocks; y++) {
    const wy = cy + (y + 0.5) * bs;
    for (let ix = 0; ix < wBlocks; ix++) {
      for (let iz = 0; iz < wBlocks; iz++) {
        const isEdge = ix === 0 || ix === wBlocks - 1 || iz === 0 || iz === wBlocks - 1;
        if (!isEdge) {
          if ((y === (opts?.tntBandY ?? 2) || y === Math.floor(hBlocks * 0.55) || y === hBlocks - 2) && ix === Math.floor(wBlocks / 2) && iz === Math.floor(wBlocks / 2)) {
            b.add(cx - half + ix * bs, wy, cz - half + iz * bs, bs * 0.96, bs * 0.96, bs * 0.96, VoxelMat.TNT_CORE, DT, tag);
          }
          continue;
        }
        const isCorner = (ix === 0 || ix === wBlocks - 1) && (iz === 0 || iz === wBlocks - 1);
        const isFront = iz === wBlocks - 1;
        const isWin = !isCorner && isFront && y >= 2 && y < hBlocks - 2 && y % 3 === 0 && (ix === Math.floor(wBlocks / 2) || (wBlocks >= 5 && (ix === 1 || ix === wBlocks - 2)));
        const isTnt = !isCorner && y === (opts?.tntBandY ?? 1) && (ix === Math.floor(wBlocks / 2) || iz === Math.floor(wBlocks / 2));
        const mat = isTnt ? VoxelMat.TNT : isWin ? winMat : (isCorner || y === 0 || y === hBlocks - 1) ? trimMat : wallMat;
        const flags = isTnt ? DT : isWin ? DG : D;
        b.add(cx - half + ix * bs, wy, cz - half + iz * bs, bs * 0.96, bs * 0.96, bs * 0.96, mat, flags, tag);
      }
    }
  }
  const topY = cy + hBlocks * bs;
  // Battlements / cornice
  for (let ix = 0; ix < wBlocks; ix++) {
    for (let iz = 0; iz < wBlocks; iz++) {
      const isEdge = ix === 0 || ix === wBlocks - 1 || iz === 0 || iz === wBlocks - 1;
      if (!isEdge) continue;
      if ((ix + iz) % 2 === 0) {
        b.add(cx - half + ix * bs, topY + bs * 0.45, cz - half + iz * bs, bs * 0.95, bs * 0.9, bs * 0.95, trimMat, D, tag);
      }
    }
  }
  if (opts?.spire) {
    const tiers = Math.max(3, Math.ceil(wBlocks * 0.9));
    for (let t = 0; t < tiers; t++) {
      const tw = Math.max(1, wBlocks - t);
      const th = ((tw - 1) * bs) * 0.5;
      for (let ix = 0; ix < tw; ix++) {
        for (let iz = 0; iz < tw; iz++) {
          const edge = ix === 0 || ix === tw - 1 || iz === 0 || iz === tw - 1;
          if (!edge && t < tiers - 1) continue;
          b.add(cx - th + ix * bs, topY + (t + 0.8) * bs * 0.92, cz - th + iz * bs, bs * 0.98, bs * 0.94, bs * 0.98, t === tiers - 1 ? VoxelMat.GOLD : roofMat, D, tag);
        }
      }
    }
    b.add(cx, topY + (tiers + 1.2) * bs * 0.92, cz, bs * 0.45, bs * 2.2, bs * 0.45, VoxelMat.GOLD, DG, tag);
  }
}

/** L2: Vermilion & dark-timber Harbour Fortress Gate with curved layered slate roofs & twin watchtowers (5 destructible layers!). */
export function buildHeroHarbourFortress(b: VoxelBuilder): [number, number, number] {
  // Twin flanking timber & vermilion watchtowers
  addArchTower(b, -15, 0, -54, 4, 9, 1.7, VoxelMat.BRICK_RED, VoxelMat.TIMBER_DARK, VoxelMat.SLATE_BLUE, "gate-l", { spire: true, tntBandY: 2 });
  addArchTower(b, 15, 0, -54, 4, 9, 1.7, VoxelMat.BRICK_RED, VoxelMat.TIMBER_DARK, VoxelMat.SLATE_BLUE, "gate-r", { spire: true, tntBandY: 2 });
  // 4 layered fortress gate walls behind each other with arched portals & overhanging slate pagoda eaves!
  const bs = 1.75;
  for (let w = 0; w < 4; w++) {
    const z = -48 - w * 11;
    const cols = 10 + (w % 2) * 2;
    const rows = 5 + Math.min(3, w);
    const half = ((cols - 1) * bs) * 0.5;
    for (let y = 0; y < rows; y++) {
      for (let ix = 0; ix < cols; ix++) {
        const isArch = y < 3 && Math.abs(ix - (cols - 1) / 2) < 1.7;
        if (isArch) continue;
        const isTnt = y === 3 && (ix === Math.floor(cols / 2) || ix === Math.floor(cols / 2) - 1);
        const isTrim = y === 0 || y === rows - 1 || ix === 0 || ix === cols - 1;
        const mat = isTnt ? VoxelMat.TNT : isTrim ? VoxelMat.TIMBER_DARK : w % 2 === 0 ? VoxelMat.BRICK_RED : VoxelMat.SANDSTONE;
        b.add(-half + ix * bs, (y + 0.5) * bs, z, bs * 0.96, bs * 0.96, bs * 0.96, mat, isTnt ? DT : D, "wall-" + w);
      }
    }
    // Overhanging curved slate pagoda roof eaves!
    for (let ix = -1; ix <= cols; ix++) {
      const tipLift = (ix <= 0 || ix >= cols - 1) ? 0.55 : 0;
      b.add(-half + ix * bs, (rows + 0.4) * bs + tipLift, z, bs * 1.05, bs * 0.7, bs * 1.9, VoxelMat.SLATE_BLUE, D, "roof-" + w);
    }
  }
  return [0, 8, -56];
}

/** L3: Real staggered Tropical Waterfront Skyline (9 skyscrapers with setbacks, glass bands, rooftop spires — spanning 65% of frame!). */
export function buildHeroTropicalSkyline(b: VoxelBuilder): [number, number, number] {
  const towers: ReadonlyArray<readonly [number, number, number, number, VoxelMatId, VoxelMatId]> = [
    // [x, z, w, h, wallMat, accentMat]
    [-26, -68, 4, 13, VoxelMat.GRANITE_LIGHT, VoxelMat.SLATE_BLUE],
    [-16, -58, 4, 16, VoxelMat.ICE, VoxelMat.SLATE_BLUE],
    [-6, -50, 4, 11, VoxelMat.SANDSTONE, VoxelMat.BANNER_RED],
    [6, -52, 4, 15, VoxelMat.ICE, VoxelMat.GOLD],
    [17, -60, 4, 19, VoxelMat.SLATE_BLUE, VoxelMat.WINDOW_GLOW],
    [28, -70, 4, 14, VoxelMat.GRANITE_LIGHT, VoxelMat.BANNER_GOLD],
    [-10, -76, 5, 22, VoxelMat.SLATE_BLUE, VoxelMat.WINDOW_GLOW],
    [8, -78, 5, 25, VoxelMat.ICE, VoxelMat.GOLD],
    [0, -92, 5, 20, VoxelMat.GRANITE_LIGHT, VoxelMat.SLATE_BLUE],
  ];
  for (let i = 0; i < towers.length; i++) {
    const [tx, tz, tw, th, wm, am] = towers[i];
    const bs = 1.65;
    const half = ((tw - 1) * bs) * 0.5;
    for (let y = 0; y < th; y++) {
      const shrink = y > th * 0.72 ? 1 : 0;
      const curW = Math.max(2, tw - shrink);
      const chalf = ((curW - 1) * bs) * 0.5;
      for (let ix = 0; ix < curW; ix++) {
        for (let iz = 0; iz < curW; iz++) {
          const edge = ix === 0 || ix === curW - 1 || iz === 0 || iz === curW - 1;
          if (!edge) continue;
          const isTnt = y === 2 && ix === Math.floor(curW / 2) && iz === curW - 1;
          const isWin = y >= 2 && y % 2 === 0 && (ix + iz) % 2 === 1;
          const mat = isTnt ? VoxelMat.TNT : isWin ? VoxelMat.WINDOW_GLOW : y === 0 ? am : wm;
          b.add(tx - chalf + ix * bs, (y + 0.5) * bs, tz - chalf + iz * bs, bs * 0.96, bs * 0.96, bs * 0.96, mat, isTnt ? DT : isWin ? DG : D, "domino-" + i);
        }
      }
    }
    // Rooftop antenna spire
    b.add(tx, (th + 1.8) * bs, tz, bs * 0.35, bs * 3.6, bs * 0.35, VoxelMat.GOLD, DG, "domino-" + i);
    void half;
  }
  // Street-level TNT chain linking all 9 tropical skyline towers so kids topple them in 1-3 shots!
  for (let x = -24; x <= 24; x += 6) {
    b.add(x, 1.4, -58, 2.2, 2.2, 2.2, VoxelMat.TNT_CORE, DT, "domino-chain");
    b.add(x, 1.4, -72, 2.2, 2.2, 2.2, VoxelMat.TNT_CORE, DT, "domino-chain");
  }
  return [0, 14, -58];
}

/** L4: Grand Countryside Market Hall + Clocktower Steeple surrounded by colourful market stalls & awnings! */
export function buildHeroMarketSquare(b: VoxelBuilder): [number, number, number] {
  // Central gabled clocktower market hall
  addArchTower(b, 0, 0, -68, 5, 11, 1.85, VoxelMat.GRANITE_LIGHT, VoxelMat.TIMBER_WARM, VoxelMat.BRICK_RED, "steeple", { spire: true, tntBandY: 2 });
  // Flanking larger half-timbered cottages
  b.addCottage(-20, 0, -56, 2.25, VoxelMat.BRICK_RED);
  b.addCottage(20, 0, -56, 2.25, VoxelMat.BANNER_BLUE);
  b.addCottage(-17, 0, -78, 2.25, VoxelMat.BANNER_GOLD);
  b.addCottage(17, 0, -78, 2.25, VoxelMat.BRICK_RED);
  // 6 vibrant market stalls with striped awnings & TNT barrels in the square!
  const stalls: ReadonlyArray<readonly [number, number, VoxelMatId]> = [
    [-10, -48, VoxelMat.BANNER_RED], [10, -48, VoxelMat.BANNER_BLUE],
    [-12, -62, VoxelMat.BANNER_GOLD], [12, -62, VoxelMat.BANNER_RED],
    [-6, -54, VoxelMat.BANNER_BLUE], [6, -54, VoxelMat.BANNER_GOLD],
  ];
  for (const [sx, sz, col] of stalls) {
    b.add(sx, 1.0, sz, 4.4, 2.0, 2.6, VoxelMat.TIMBER_WARM, D, "stall");
    b.add(sx, 3.3, sz, 5.2, 0.9, 3.4, col, D, "stall");
    b.add(sx, 2.1, sz, 1.4, 1.4, 1.4, VoxelMat.TNT, DT, "stall");
  }
  for (let i = 0; i < 12; i++) b.addMob(MobKind.VILLAGER, -18 + i * 3.3, 0, -44);
  return [0, 10, -64];
}

/** L5: Monumental 12-tier Stepped Great Pyramid (42m wide, 25m tall) with recessed portal, grand stairway, golden capstone & architectural TNT bands! */
export function buildHeroGreatPyramid(b: VoxelBuilder): [number, number, number] {
  // MONUMENTAL GOLDEN STEP PYRAMID — fills 65%+ of the frame at cz=-62 with temple portico, grand stairs, obelisks & TNT veins!
  const tiers = 14;
  const bs = 2.0;
  const cz = -62;
  for (let t = 0; t < tiers; t++) {
    const w = (tiers - t) * 2 + 1;
    const half = ((w - 1) * bs) * 0.5;
    for (let ix = 0; ix < w; ix++) {
      for (let iz = 0; iz < w; iz++) {
        const edge = ix === 0 || ix === w - 1 || iz === 0 || iz === w - 1;
        if (!edge && t < tiers - 2) continue;
        const isFront = iz === w - 1;
        const cxIdx = (w - 1) / 2;
        const isFrontPortal = isFront && t < 5 && Math.abs(ix - cxIdx) <= 2;
        if (isFrontPortal && t < 4 && Math.abs(ix - cxIdx) <= 1) continue;
        const isGoldCap = t >= tiers - 3;
        const isLapisBand = !isGoldCap && (t === 4 || t === 9) && ix % 2 === 0;
        const isTntVein = !isGoldCap && isFront && (t === 2 || t === 6 || t === 8) && Math.abs(ix - cxIdx) <= 6 && ix % 2 === 0;
        const mat = isGoldCap
          ? VoxelMat.GOLD
          : isTntVein
            ? VoxelMat.TNT
            : isLapisBand
              ? VoxelMat.BANNER_BLUE
              : weatheredMat(ix, t, iz, VoxelMat.SANDSTONE, VoxelMat.SAND, VoxelMat.SANDSTONE_WARM, 0);
        b.add(-half + ix * bs, (t + 0.5) * bs, cz - half + iz * bs, bs * 0.99, bs * 0.99, bs * 0.99, mat, isTntVein ? DT : isGoldCap ? DG : D, "pyr");
      }
    }
  }

  // Corner temple buttresses anchoring the pyramid base
  for (const sx of [-1, 1]) {
    addButtress(b, sx * 27.5, 0, cz + 25.5, 11, VoxelMat.SANDSTONE, VoxelMat.GOLD, "pyr-buttress");
  }

  // Recessed grand temple portico with flanking lotus columns, golden frieze & glowing braziers!
  for (const sx of [-1, 1]) {
    b.add(sx * 5.2, 5.2, cz + 28.5, 2.4, 10.4, 2.4, VoxelMat.SANDSTONE, D, "portico");
    b.add(sx * 5.2, 10.8, cz + 28.5, 3.0, 1.4, 3.0, VoxelMat.GOLD, DG, "portico");
    b.add(sx * 8.6, 3.8, cz + 29.8, 1.8, 7.6, 1.8, VoxelMat.SANDSTONE_WARM, D, "portico");
    b.add(sx * 8.6, 8.2, cz + 29.8, 1.6, 1.4, 1.6, VoxelMat.WINDOW_GLOW, DG, "portico");
  }
  b.add(0, 11.4, cz + 28.5, 14.5, 2.1, 3.2, VoxelMat.GOLD, DG, "portico");
  b.add(0, 13.0, cz + 28.2, 11.5, 1.3, 2.6, VoxelMat.BANNER_BLUE, D, "portico");

  // Grand ceremonial sandstone staircase with balustrades & entry lanterns leading right toward the tee!
  addGrandStairs(b, 0, 0, cz + 35.5, 6, 8.4, 0.95, 1.65, VoxelMat.SANDSTONE, VoxelMat.GOLD, "pyr-stair");

  // Glowing explosive inner sanctum & chain-detonation TNT core so 1-3 hits shatter the entire pyramid!
  addTntBarrelStack(b, 0, 1.2, cz + 25.5, 4, "pyr");
  for (const [tx, ty, tz] of [
    [0, 3.0, cz + 22], [0, 3.0, cz + 15], [0, 3.0, cz + 8], [-6, 3.0, cz + 14], [6, 3.0, cz + 14], [-10, 3.0, cz + 6], [10, 3.0, cz + 6],
    [-12, 3.0, cz - 4], [12, 3.0, cz - 4], [0, 9.5, cz], [0, 16.5, cz],
  ] as const) {
    b.add(tx, ty, tz, 2.6, 2.6, 2.6, VoxelMat.TNT_CORE, DT | VOXEL_FLAG_GLOW, "pyr");
  }

  // Twin monumental hieroglyphic obelisks wide on left & right edges (never blocking pyramid silhouette!)
  for (const px of [-31, 31]) {
    b.add(px, 1.5, cz + 22, 4.8, 3.0, 4.8, VoxelMat.SANDSTONE_WARM, D, "obelisk");
    b.add(px, 8.5, cz + 22, 3.2, 11.5, 3.2, VoxelMat.SANDSTONE, D, "obelisk");
    b.add(px, 15.6, cz + 22, 2.5, 2.8, 2.5, VoxelMat.GOLD, DG, "obelisk");
    b.add(px, 17.6, cz + 22, 1.5, 1.6, 1.5, VoxelMat.GOLD, DG, "obelisk");
  }
  return [0, 12.5, cz + 6];
}

/** L6: WHOLE GRAND MEDIEVAL CASTLE — 4 octagonal-feel corner towers with royal-blue spires, battlemented curtain walls, arched portcullis gatehouse & 30m central citadel keep! */
export function buildHeroMedievalCastle(b: VoxelBuilder): [number, number, number] {
  // Stepped royal barbican gatehouse + tiered limestone curtain wall with recessed dark portcullis arch & gold crest!
  const bs = 1.75;
  for (let ix = -9; ix <= 9; ix++) {
    const hMax = Math.abs(ix) <= 3 ? 8 : 5;
    for (let y = 0; y < hMax; y++) {
      const isGate = Math.abs(ix) <= 1 && y < 5;
      if (isGate) continue;
      if (y === hMax - 1 && ix % 2 !== 0) continue; // crisp battlements
      const isCrest = ix === 0 && y === 6;
      const isTnt = y === 2 && (ix === -5 || ix === 5);
      const isBanner = Math.abs(ix) === 3 && y >= 2 && y <= 5;
      const mat = isCrest ? VoxelMat.GOLD : isTnt ? VoxelMat.TNT : isBanner ? VoxelMat.BANNER_RED : y === 0 ? VoxelMat.STONE_DARK : ix % 3 === 0 ? VoxelMat.SANDSTONE : VoxelMat.GRANITE_LIGHT;
      b.add(ix * bs, (y + 0.5) * bs, -56, bs * 0.96, bs * 0.96, bs * 1.35, mat, isTnt ? DT : isCrest ? DG : D, "curtain");
    }
  }
  // Recessed dark portcullis arch + warm glowing courtyard hearth + TNT core
  b.add(0, 4.4, -58.5, 4.8, 8.2, 1.0, VoxelMat.OBSIDIAN, D, "portcullis");
  b.add(0, 1.6, -55.5, 2.2, 2.2, 2.2, VoxelMat.TNT_CORE, DT, "gate-tnt");
  // Tiered corner towers (outer towers shorter, rear towers taller, dominant central royal keep!)
  addArchTower(b, -18, 0, -56, 4, 7, 1.7, VoxelMat.GRANITE_LIGHT, VoxelMat.STONE_DARK, VoxelMat.BANNER_BLUE, "tower-fl", { spire: true, tntBandY: 2 });
  addArchTower(b, 18, 0, -56, 4, 7, 1.7, VoxelMat.GRANITE_LIGHT, VoxelMat.STONE_DARK, VoxelMat.BANNER_BLUE, "tower-fr", { spire: true, tntBandY: 2 });
  addArchTower(b, -23, 0, -76, 4, 10, 1.75, VoxelMat.SANDSTONE, VoxelMat.STONE_DARK, VoxelMat.BANNER_RED, "tower-bl", { spire: true, tntBandY: 2 });
  addArchTower(b, 23, 0, -76, 4, 10, 1.75, VoxelMat.SANDSTONE, VoxelMat.STONE_DARK, VoxelMat.BANNER_RED, "tower-br", { spire: true, tntBandY: 2 });
  // Dominant Royal Central Keep (clearly tallest hero spire with cobalt roof & gold finial!)
  addArchTower(b, 0, 0, -80, 6, 13, 1.8, VoxelMat.GRANITE_LIGHT, VoxelMat.STONE_DARK, VoxelMat.BANNER_BLUE, "keep", { spire: true, tntBandY: 2 });
  for (const [tx, tz] of [[-9, -58], [9, -58], [0, -66], [-11, -70], [11, -70]] as const) {
    b.add(tx, 1.2, tz, 2.1, 2.1, 2.1, VoxelMat.TNT_CORE, DT, "powder");
  }
  return [0, 11, -64];
}

/** L7: Dramatic Dark-Basalt Crystal Cavern Arch with asymmetrical clustered cyan & magenta spires (no blown-out white rectangle!). */
export function buildHeroCrystalCavern(b: VoxelBuilder): [number, number, number] {
  b.addCaveArch(0, 0, -58, 46, 30, VoxelMat.OBSIDIAN);
  b.addCaveArch(0, 0, -84, 48, 32, VoxelMat.STONE_DARK);
  const clusters: ReadonlyArray<readonly [number, number, number, VoxelMatId]> = [
    [-16, -68, 10, VoxelMat.CRYSTAL_CYAN],
    [-7, -74, 14, VoxelMat.CRYSTAL_MAGENTA],
    [3, -70, 17, VoxelMat.CRYSTAL_CYAN],
    [13, -76, 12, VoxelMat.CRYSTAL_MAGENTA],
    [21, -66, 9, VoxelMat.CRYSTAL_CYAN],
  ];
  for (let i = 0; i < clusters.length; i++) {
    const [cx, cz, h, mat] = clusters[i];
    for (let y = 0; y < h; y++) {
      const w = Math.max(1.2, 4.4 - (y / h) * 3.0);
      const isTnt = y === 2;
      b.add(cx + (y * 0.14 * (i % 2 === 0 ? 1 : -1)), (y + 0.5) * 1.75, cz, w, 1.72, w, isTnt ? VoxelMat.TNT : mat, isTnt ? DT : D, "crys");
    }
  }
  // Glowing crystal-core TNT chain along the cavern floor so 1-3 hits shatter all 5 crystal spires!
  for (let x = -16; x <= 20; x += 6) {
    b.add(x, 1.4, -70, 2.2, 2.2, 2.2, VoxelMat.TNT_CORE, DT, "crys");
  }
  return [3, 12, -70];
}

/** L10: True Asymmetric 10-Skyscraper Financial District (20m..52m) with glass-blue/navy/steel setbacks, lit window grids & skybridge! */
export function buildHeroMetropolisSkyline(b: VoxelBuilder): [number, number, number] {
  // Asymmetric world-class financial district spanning 65% of frame width with stepped setbacks, deep navy/steel/glass contrast & warm gold windows!
  const towers: ReadonlyArray<readonly [number, number, number, number, VoxelMatId, VoxelMatId]> = [
    [-32, -74, 5, 11, VoxelMat.SLATE_BLUE, VoxelMat.WINDOW_GLOW],
    [-19, -64, 6, 17, VoxelMat.STONE_DARK, VoxelMat.WINDOW_GLOW],
    [-6, -74, 6, 23, VoxelMat.SLATE_BLUE, VoxelMat.GOLD], // TALLEST HERO SKYSCRAPER (1/3 off-centre!)
    [9, -62, 5, 14, VoxelMat.GRANITE_LIGHT, VoxelMat.SLATE_BLUE],
    [22, -70, 6, 19, VoxelMat.STONE_DARK, VoxelMat.WINDOW_GLOW],
    [35, -78, 5, 13, VoxelMat.SLATE_BLUE, VoxelMat.GOLD],
    [8, -88, 6, 20, VoxelMat.SLATE_BLUE, VoxelMat.WINDOW_GLOW],
  ];
  for (let i = 0; i < towers.length; i++) {
    const [tx, tz, tw, th, wm, winM] = towers[i];
    const bs = 1.6;
    for (let y = 0; y < th; y++) {
      const curW = y > th * 0.78 ? Math.max(2, tw - 2) : y > th * 0.52 ? Math.max(3, tw - 1) : tw;
      const half = ((curW - 1) * bs) * 0.5;
      for (let ix = 0; ix < curW; ix++) {
        for (let iz = 0; iz < curW; iz++) {
          const edge = ix === 0 || ix === curW - 1 || iz === 0 || iz === curW - 1;
          if (!edge) continue;
          const isTnt = y === 2 && ix === Math.floor(curW / 2) && iz === curW - 1;
          const isWin = y >= 2 && y % 2 === 0 && ix > 0 && ix < curW - 1 && (ix % 2 === 1);
          const isAccent = y === Math.floor(th * 0.52) || y === th - 1;
          const mat = isTnt ? VoxelMat.TNT : isWin ? winM : isAccent ? VoxelMat.BANNER_GOLD : wm;
          b.add(tx - half + ix * bs, (y + 0.5) * bs, tz - half + iz * bs, bs * 0.96, bs * 0.96, bs * 0.96, mat, isTnt ? DT : D, "sky-" + i);
        }
      }
    }
    // Crisp steel needle spire (no blinding cyan bloom!)
    b.add(tx, (th + 2.0) * bs, tz, bs * 0.35, bs * 4.0, bs * 0.35, VoxelMat.GOLD, DG, "sky-" + i);
  }
  // Sleek steel-and-glass skybridge connecting left-center towers
  for (let x = -18; x <= 8; x += 2.0) {
    b.add(x, 13.5, -66, 1.9, 2.2, 2.8, x % 4 === 0 ? VoxelMat.WINDOW_GLOW : VoxelMat.STONE_DARK, D, "skybridge");
  }
  // Generous street-level demolition chain linking all 7 towers so kids topple the whole skyline in 1-3 shots!
  for (let x = -28; x <= 28; x += 7) {
    b.add(x, 1.3, -64, 2.2, 2.2, 2.2, VoxelMat.TNT_CORE, DT, "demo");
    b.add(x, 1.3, -74, 2.2, 2.2, 2.2, VoxelMat.TNT_CORE, DT, "demo");
  }
  return [-4, 15, -64];
}

/** L11: Seven Crystalline Glacier Spires (deep ice blue, mid ice, crisp highlights — ZERO flat white facade!) with central frozen gothic arch! */
export function buildHeroGlacierCitadel(b: VoxelBuilder): [number, number, number] {
  const spires: ReadonlyArray<readonly [number, number, number, VoxelMatId]> = [
    [-22, -68, 12, 4],
    [-13, -60, 15, 4],
    [-5, -72, 18, 5],
    [0, -76, 22, 5],
    [6, -70, 17, 5],
    [14, -60, 14, 4],
    [23, -68, 11, 4],
  ];
  for (let i = 0; i < spires.length; i++) {
    const [sx, sz, h, w] = spires[i];
    addArchTower(b, sx, 0, sz, w, h, 1.55, VoxelMat.SLATE_BLUE, VoxelMat.ICE, VoxelMat.CRYSTAL_CYAN, "spire-" + i, { spire: true, tntBandY: 2, windowMat: VoxelMat.CRYSTAL_CYAN });
  }
  // Frozen Gothic archway linking the foreground ice spires
  for (let x = -10; x <= 10; x += 2.0) {
    const archY = 10 + Math.cos((x / 10) * Math.PI * 0.5) * 4.5;
    b.add(x, archY, -58, 2.0, 2.2, 2.6, Math.abs(x) < 2.5 ? VoxelMat.TNT : VoxelMat.ICE, Math.abs(x) < 2.5 ? DT : D, "ice-arch");
  }
  return [0, 14, -68];
}

/** L12: Monumental Twin-Spire Gothic Cathedral with 24m bell towers, 30m central spire, recessed arched portal, buttresses & glowing circular ROSE WINDOW! */
export function buildHeroGrandCathedral(b: VoxelBuilder): [number, number, number] {
  // Twin 24m Gothic bell towers with dark-slate spires
  addArchTower(b, -13, 0, -64, 4, 14, 1.75, VoxelMat.SANDSTONE, VoxelMat.GRANITE_LIGHT, VoxelMat.SLATE_BLUE, "bell-l", { spire: true, tntBandY: 2 });
  addArchTower(b, 13, 0, -64, 4, 14, 1.75, VoxelMat.SANDSTONE, VoxelMat.GRANITE_LIGHT, VoxelMat.SLATE_BLUE, "bell-r", { spire: true, tntBandY: 2 });
  // Central nave facade with recessed arched portal + glowing circular stained-glass ROSE WINDOW!
  const bs = 1.75;
  for (let ix = -4; ix <= 4; ix++) {
    for (let y = 0; y < 10; y++) {
      const isDoor = Math.abs(ix) <= 1 && y < 4;
      if (isDoor) continue;
      const distRose = Math.hypot(ix, y - 6.5);
      const isRose = distRose <= 2.3;
      const isTnt = y === 4 && ix === 0;
      const mat = isTnt ? VoxelMat.TNT : isRose ? (distRose < 1.1 ? VoxelMat.GOLD : VoxelMat.CRYSTAL_MAGENTA) : (y === 9 || Math.abs(ix) === 4) ? VoxelMat.GRANITE_LIGHT : VoxelMat.SANDSTONE;
      b.add(ix * bs, (y + 0.5) * bs, -64, bs * 0.96, bs * 0.96, bs * 1.1, mat, isTnt ? DT : isRose ? DG : D, "nave");
    }
  }
  b.add(0, 1.8, -64, 2.2, 2.2, 2.2, VoxelMat.TNT_CORE, DT, "nave");
  // Soaring 30m central crossing spire behind the nave!
  addArchTower(b, 0, 0, -82, 5, 16, 1.8, VoxelMat.SANDSTONE, VoxelMat.GRANITE_LIGHT, VoxelMat.SLATE_BLUE, "apse", { spire: true, tntBandY: 3, windowMat: VoxelMat.CRYSTAL_MAGENTA });
  return [0, 13, -64];
}

/** L14: TRULY GIGANTIC 44m DARK-BASALT & GOLD MEGA-TOWER with reinforced buttresses, intermediate balconies, glowing amber windows & outer wrecking gates! */
export function buildHeroGiantTower(b: VoxelBuilder): [number, number, number] {
  // GIGANTORNET: ONE TRULY GIGANTIC 42m STEPPED OBSIDIAN & GOLD MEGA-TOWER filling the full height of the frame right below the HUD!
  const cz = -82;
  addArchTower(b, 0, 0, cz, 9, 6, 1.85, VoxelMat.OBSIDIAN, VoxelMat.STONE_DARK, VoxelMat.BANNER_RED, "giant-base", { tntBandY: 2, windowMat: VoxelMat.LAVA });
  // Projecting stone flying buttresses on the lower tower for monumental silhouette!
  for (const bx of [-10.5, 10.5]) {
    b.add(bx, 4.5, cz + 4, 3.2, 9.0, 4.2, VoxelMat.STONE_DARK, D, "buttress");
    b.add(bx, 9.8, cz + 4, 2.4, 2.0, 3.2, VoxelMat.GOLD, DG, "buttress");
  }
  // Glowing lava hearth & TNT core right at the front archway!
  b.add(0, 2.4, cz + 9.2, 5.2, 4.8, 1.6, VoxelMat.LAVA, DG, "hearth");
  b.add(0, 1.8, cz + 11.2, 2.5, 2.5, 2.5, VoxelMat.TNT_CORE, DT, "gate-tnt");
  // Upper stepped shaft (7x7) + towering belfry crown (5x5) + soaring crimson & gold spire!
  addArchTower(b, 0, 11.1, cz, 7, 6, 1.8, VoxelMat.STONE_DARK, VoxelMat.GOLD, VoxelMat.BANNER_RED, "giant-mid", { tntBandY: 2, windowMat: VoxelMat.LAVA });
  addArchTower(b, 0, 21.9, cz, 5, 5, 1.75, VoxelMat.OBSIDIAN, VoxelMat.GOLD, VoxelMat.BANNER_RED, "giant-top", { spire: true, tntBandY: 2, windowMat: VoxelMat.LAVA });
  // Two low outer gate walls in front so Wrecking-Ball smashes straight through into the base of the Giant Tower!
  for (let w = 0; w < 2; w++) {
    const z = -52 - w * 10;
    b.addDestructibleWall(0, 0, z, 6, 3, 1.7, w === 0 ? VoxelMat.COBBLE : VoxelMat.BRICK_RED, 2, "outer-" + w);
  }
  // Internal chain magazine up the entire shaft so one mighty shot collapses the Giant Tower!
  for (const [tx, ty, tz] of [[0, 2, -62], [0, 2, -72], [0, 12, cz], [0, 23, cz], [-6, 2, cz], [6, 2, cz]] as const) {
    b.add(tx, ty, tz, 2.3, 2.3, 2.3, VoxelMat.TNT_CORE, DT, "mag");
  }
  return [0, 16, cz];
}

/** L16: GENUINE ELLIPTICAL 3-TIER ROMAN COLOSSEUM (46m wide x 36m deep x 22m tall, rotated 18 deg) with recessed travertine arches & ruined upper rim! */
export function buildHeroColosseum(b: VoxelBuilder): [number, number, number] {
  const segs = 26;
  const rx = 23;
  const rz = 18;
  const cz = -74;
  const rot = 0.31; // 18 degrees rotation to expose elliptical curvature!
  const cosR = Math.cos(rot), sinR = Math.sin(rot);
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const lx = Math.cos(a) * rx;
    const lz = Math.sin(a) * rz;
    const wx = lx * cosR - lz * sinR;
    const wz = cz + lx * sinR + lz * cosR;
    // Partially ruined iconic Roman upper rim on the right-front arc!
    const maxY = (a > 0.3 && a < 1.9) ? 6 : 9;
    for (let y = 0; y < maxY; y++) {
      // Three clearly separated arcaded tiers: open archways at y = 1, 4, 7 on alternating bays!
      const isArchVoid = (y === 1 || y === 4 || y === 7) && (i % 2 === 1);
      if (isArchVoid) continue;
      const isCornice = y === 2 || y === 5 || y === 8;
      const isTnt = y === 0 && i % 3 === 0;
      const mat = isTnt ? VoxelMat.TNT : isCornice ? VoxelMat.GRANITE_LIGHT : (y % 3 === 0 ? VoxelMat.SANDSTONE : VoxelMat.SAND);
      b.add(wx, 1.15 + y * 2.15, wz, isCornice ? 5.6 : 4.8, 2.1, isCornice ? 3.2 : 2.5, mat, isTnt ? DT : D, "col");
    }
    if (i % 4 === 0 && maxY >= 8) {
      b.add(wx, 1.15 + maxY * 2.15, wz, 1.4, 3.2, 1.4, VoxelMat.BANNER_RED, D, "banner");
    }
  }
  // Golden Imperial Monument Obelisk inside the arena
  addArchTower(b, 0, 0, cz, 4, 10, 1.85, VoxelMat.SANDSTONE, VoxelMat.GOLD, VoxelMat.BANNER_RED, "center", { spire: true, tntBandY: 1 });
  return [0, 12, cz];
}
