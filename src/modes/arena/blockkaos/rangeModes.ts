// ============================================================================
// Blockkaos Range — 5 Switchable Adult-Friendly Voxel Driving Ranges
//   1. Classic Voxel Range (50–250 m markers, target greens, elevation tiers)
//   2. Sky Targets (floating blocks, rings & giant banners)
//   3. Zombie Range (Walking-Dead style advancing voxel zombies + waves!)
//   4. Scattered Greens & Flags (7 distinct canyon/island/ledge pin targets)
//   5. Volcano / Castle Siege Range (destructible fortress & lava carries)
// ============================================================================

import { VoxelBuilder } from "./builder";
import {
  MobKind,
  VOXEL_FLAG_DESTRUCTIBLE,
  VOXEL_FLAG_GLOW,
  VOXEL_FLAG_TARGET,
  VOXEL_FLAG_TNT,
  VoxelMat,
  type VoxelSceneSpec,
} from "./palette";

export type RangeModeId = "classic" | "aerial" | "zombie" | "greens" | "volcano";

export type RangeModeMeta = {
  id: RangeModeId;
  index: number;
  titleSv: string;
  titleEn: string;
  shortSv: string;
  shortEn: string;
  subtitleSv: string;
  subtitleEn: string;
  objectiveSv: string;
  objectiveEn: string;
  mechanic: "range-classic" | "range-aerial" | "range-zombie" | "range-greens" | "range-volcano";
};

export const RANGE_MODES: readonly RangeModeMeta[] = [
  {
    id: "classic",
    index: 0,
    titleSv: "Classic Voxel Range",
    titleEn: "Classic Voxel Range",
    shortSv: "Classic",
    shortEn: "Classic",
    subtitleSv: "50–250 m · Målgreener & Höjdterrasser",
    subtitleEn: "50–250 m · Target Greens & Elevation Tiers",
    objectiveSv: "Träna carry, spinn och precision mot 50–250 m mål!",
    objectiveEn: "Dial in carry, spin & precision at 50–250 m targets!",
    mechanic: "range-classic",
  },
  {
    id: "aerial",
    index: 1,
    titleSv: "Prickskytte i luften",
    titleEn: "Sky Targets",
    shortSv: "Prickskytte",
    shortEn: "Aerial",
    subtitleSv: "Svävande måltavlor och TNT",
    subtitleEn: "Floating bullseyes and TNT",
    objectiveSv: "Träffa guld i mitten för dubbla poäng. Krossa flera mål i samma slag!",
    objectiveEn: "Hit the gold centre for double points. Break multiple targets with one shot!",
    mechanic: "range-aerial",
  },
  {
    id: "zombie",
    index: 2,
    titleSv: "Zombie Range",
    titleEn: "Zombie Range",
    shortSv: "Zombies",
    shortEn: "Zombies",
    subtitleSv: "Walking-Dead-stil · Framryckande zombie-vågor",
    subtitleEn: "Walking-Dead style · Advancing zombie waves",
    objectiveSv: "Stoppa zombie-horden med drivar och korta järn — headshot ger 2×!",
    objectiveEn: "Stop the advancing zombie horde — direct & headshot knockbacks score 2×!",
    mechanic: "range-zombie",
  },
  {
    id: "greens",
    index: 3,
    titleSv: "Scattered Greens & Flags",
    titleEn: "Scattered Greens & Flags",
    shortSv: "Greens",
    shortEn: "Greens",
    subtitleSv: "7 unika ö-, kanjon- & klippgreener (55–235 m)",
    subtitleEn: "7 island, canyon & ledge target greens (55–235 m)",
    objectiveSv: "Sök flaggan på 7 olika greener — wedge, järn och driver!",
    objectiveEn: "Pin-seek 7 scattered greens across canyons, islands & ledges!",
    mechanic: "range-greens",
  },
  {
    id: "volcano",
    index: 4,
    titleSv: "Volcano / Castle Siege",
    titleEn: "Volcano / Castle Siege Range",
    shortSv: "Siege",
    shortEn: "Siege",
    subtitleSv: "Förstörbar borg, lava-kanjon & belägringstorn",
    subtitleEn: "Destructible fortress, lava canyon & siege towers",
    objectiveSv: "Skjut över lavakanjonen och demolera belägringsfästningen!",
    objectiveEn: "Carry the lava canyon & demolish the siege fortress!",
    mechanic: "range-volcano",
  },
];

export function buildRangeMode(index: number): VoxelSceneSpec {
  const safeIdx = ((index % RANGE_MODES.length) + RANGE_MODES.length) % RANGE_MODES.length;
  const meta = RANGE_MODES[safeIdx];
  const b = new VoxelBuilder(3000 + safeIdx * 173);

  const isVolcano = meta.id === "volcano";
  const isZombie = meta.id === "zombie";
  const greens: Array<{ name: string; x: number; y: number; z: number; radius: number; distM: number }> = [];

  b.addGroundAndTee(220, 310, isVolcano ? VoxelMat.STONE_DARK : VoxelMat.GRASS, isVolcano ? VoxelMat.OBSIDIAN : VoxelMat.DIRT, 0);
  b.addMountainBackdrop(
    -265,
    300,
    12,
    isVolcano ? VoxelMat.OBSIDIAN : VoxelMat.STONE,
    isVolcano ? VoxelMat.LAVA : VoxelMat.SNOW,
    38,
    78,
  );

  for (let i = 0; i < 14; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const x = side * (56 + (i % 3) * 10);
    const z = -25 - i * 18;
    if (isVolcano) {
      b.add(x, 6, z, 3, 12, 3, VoxelMat.OBSIDIAN, 0);
      b.add(x, 12.6, z, 1.8, 2.2, 1.8, VoxelMat.LAVA, VOXEL_FLAG_GLOW);
    } else {
      b.addTree(x, 0, z, 9 + (i % 4) * 2, i % 4 === 0 ? VoxelMat.LEAVES_GOLD : VoxelMat.LEAVES, false);
    }
  }

  let targetPos: [number, number, number] = [0, 6, -120];

  if (meta.id === "classic") {
    const dists = [50, 100, 150, 200, 250];
    const colors = [VoxelMat.BANNER_GOLD, VoxelMat.BANNER_BLUE, VoxelMat.BANNER_RED, VoxelMat.CRYSTAL_CYAN, VoxelMat.GOLD];
    for (let i = 0; i < dists.length; i++) {
      const d = dists[i];
      b.addDistanceMarker(-38, 0, -d, colors[i]);
      b.addDistanceMarker(38, 0, -d, colors[i]);
      b.add(0, 0.06, -d, 72, 0.12, 0.55, VoxelMat.TARGET_WHITE, 0);
      const gx = (i % 2 === 0 ? -1 : 1) * (i === 0 ? 0 : 12 + (i % 2) * 8);
      const gy = i >= 3 ? 2.5 : i >= 1 ? 1.0 : 0;
      const rad = 7.5 + i * 1.1;
      b.addTargetGreen(gx, gy, -d, rad, colors[i], "green-" + d);
      greens.push({ name: d + " m", x: gx, y: gy, z: -d, radius: rad, distM: d });
    }
    targetPos = [greens[1].x, greens[1].y + 0.66, greens[1].z];
  } else if (meta.id === "aerial") {
    const bannerSpecs: Array<[number, number, number, number, typeof VoxelMat[keyof typeof VoxelMat], string]> = [
      [0, 10, -48, 8, VoxelMat.BANNER_RED, "banner-50"],
      [-18, 13, -72, 9, VoxelMat.BANNER_BLUE, "banner-75"],
      [18, 15, -88, 9, VoxelMat.BANNER_GOLD, "banner-90"],
      [0, 34, -112, 11, VoxelMat.CRYSTAL_CYAN, "banner-115"],
      [-24, 39, -138, 11, VoxelMat.BANNER_RED, "banner-140"],
      [24, 44, -158, 12, VoxelMat.CRYSTAL_MAGENTA, "banner-160"],
      [54, 53, -190, 14, VoxelMat.GOLD, "banner-190"],
    ];
    for (const [x, y, z, w, mat, tag] of bannerSpecs) {
      b.addBullseye(x, y, z, w, mat, tag);
      b.add(x - w * 0.85, y - 1.5, z + 3, 2.4, 2.4, 2.4, VoxelMat.TNT, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_TNT | VOXEL_FLAG_GLOW | VOXEL_FLAG_TARGET, tag);
      b.add(x + w * 0.85, y - 1.5, z + 3, 2.4, 2.4, 2.4, VoxelMat.GOLD, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_GLOW | VOXEL_FLAG_TARGET, tag);
    }
    for (const d of [50, 100, 150, 200]) {
      b.addDistanceMarker(-42, 0, -d, VoxelMat.BANNER_BLUE);
      b.addDistanceMarker(42, 0, -d, VoxelMat.BANNER_BLUE);
    }
    targetPos = [0, 10, -48];
  } else if (meta.id === "zombie") {
    b.add(0, 0.08, -110, 20, 0.16, 210, VoxelMat.STONE_DARK, 0);
    for (let d = 20; d <= 200; d += 14) {
      b.add(0, 0.17, -d, 0.8, 0.08, 6.0, VoxelMat.GOLD, 0);
    }
    b.addDestructibleWall(-16, 0, -26, 4, 2, 1.5, VoxelMat.PLANKS, 0);
    b.addDestructibleWall(16, 0, -26, 4, 2, 1.5, VoxelMat.PLANKS, 0);
    for (let i = 0; i < 6; i++) {
      const cx = (i % 2 === 0 ? -1 : 1) * (12 + (i % 3) * 8);
      const cz = -46 - i * 24;
      b.add(cx, 1.2, cz, 4.6, 2.2, 8.2, i % 2 === 0 ? VoxelMat.METAL_DARK : VoxelMat.BRICK_RED, VOXEL_FLAG_DESTRUCTIBLE);
      b.add(cx + (cx < 0 ? 3.5 : -3.5), 1.0, cz + 2, 1.6, 1.8, 1.6, VoxelMat.TNT, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_TNT | VOXEL_FLAG_GLOW);
    }
    for (let i = 0; i < 48; i++) {
      const zx = (b.rand() - 0.5) * 62;
      const zz = -42 - (i / 48) * 155 + (b.rand() - 0.5) * 8;
      b.addMob(MobKind.ZOMBIE, zx, 0, zz, {
        scale: 1.05 + (i % 3) * 0.12,
        speed: 1.4 + (i % 4) * 0.35,
        patrolR: 12,
        yaw: 0,
      });
    }
    targetPos = [0, 3, -85];
  } else if (meta.id === "greens") {
    b.add(-18, 0.08, -95, 58, 0.3, 62, VoxelMat.WATER, VOXEL_FLAG_GLOW);
    b.add(22, 0.08, -165, 64, 0.3, 68, VoxelMat.WATER, VOXEL_FLAG_GLOW);
    const specs: Array<{ name: string; x: number; y: number; z: number; r: number; flag: typeof VoxelMat[keyof typeof VoxelMat] }> = [
      { name: "55 m Wedge", x: -16, y: 0.2, z: -53, r: 7.5, flag: VoxelMat.BANNER_GOLD },
      { name: "85 m Island", x: -18, y: 0.8, z: -83, r: 8.0, flag: VoxelMat.BANNER_RED },
      { name: "115 m Ledge", x: 20, y: 4.5, z: -113, r: 8.5, flag: VoxelMat.BANNER_BLUE },
      { name: "145 m Canyon", x: -8, y: 2.0, z: -145, r: 9.0, flag: VoxelMat.BANNER_RED },
      { name: "175 m Island", x: 24, y: 1.0, z: -173, r: 9.5, flag: VoxelMat.BANNER_GOLD },
      { name: "205 m Cliff", x: -24, y: 6.0, z: -203, r: 10.0, flag: VoxelMat.CRYSTAL_CYAN },
      { name: "235 m Summit", x: 4, y: 8.0, z: -235, r: 11.0, flag: VoxelMat.GOLD },
    ];
    for (const s of specs) {
      b.addTargetGreen(s.x, s.y, s.z, s.r, s.flag, s.name);
      greens.push({ name: s.name, x: s.x, y: s.y, z: s.z, radius: s.r, distM: Math.round(Math.hypot(s.x, s.z)) });
    }
    targetPos = [-18, 1.46, -83];
  } else {
    b.add(0, 0.1, -78, 120, 0.4, 24, VoxelMat.LAVA, VOXEL_FLAG_GLOW);
    b.addBridge(0, 0, -78, 22, 6, VoxelMat.OBSIDIAN, VoxelMat.LAVA, "drawbridge");
    b.addTower(-22, 0, -56, 3, 6, 1.8, VoxelMat.COBBLE, VoxelMat.BANNER_RED, true, "siege-l");
    b.addTower(22, 0, -56, 3, 6, 1.8, VoxelMat.COBBLE, VoxelMat.BANNER_RED, true, "siege-r");
    b.addDestructibleWall(0, 0, -112, 12, 6, 2.0, VoxelMat.OBSIDIAN, 3, "fort-wall");
    b.addTower(-20, 0, -124, 4, 10, 2.0, VoxelMat.OBSIDIAN, VoxelMat.LAVA, true, "fort-l");
    b.addTower(20, 0, -124, 4, 10, 2.0, VoxelMat.OBSIDIAN, VoxelMat.LAVA, true, "fort-r");
    b.addTower(0, 0, -148, 6, 13, 2.1, VoxelMat.OBSIDIAN, VoxelMat.GOLD, true, "fort-keep");
    b.addTower(0, 0, -198, 5, 14, 2.2, VoxelMat.STONE_DARK, VoxelMat.LAVA, true, "volcano-spire");
    targetPos = [0, 12, -124];
  }

  return {
    mode: "range",
    stageId: meta.id,
    stageIndex: safeIdx,
    stageCount: RANGE_MODES.length,
    titleSv: meta.titleSv,
    titleEn: meta.titleEn,
    subtitleSv: meta.subtitleSv,
    subtitleEn: meta.subtitleEn,
    objectiveSv: meta.objectiveSv,
    objectiveEn: meta.objectiveEn,
    sunDir: [0.35, 0.85, 0.39],
    skyTopHex: isVolcano ? 0x2659b8 : isZombie ? 0x2b74c4 : 0x167ae8,
    skyHorizonHex: isVolcano ? 0xffae70 : isZombie ? 0xc8e4d8 : 0xa8e2ff,
    fogHex: isVolcano ? 0xf29c68 : 0x9edaff,
    groundHex: isVolcano ? 0x484e58 : 0x3eb836,
    waterLevel: -4,
    teePos: [0, 0.25, 0],
    targetPos,
    mechanic: meta.mechanic,
    parShots: 99,
    voxels: b.voxels,
    mobs: b.mobs,
    greens,
    // Same square footprints and top faces as VoxelBuilder.addTargetGreen.
    groundAt: greens.length ? (x, z) => {
      for (const g of greens) {
        const d = Math.max(Math.abs(x - g.x), Math.abs(z - g.z));
        if (d <= g.radius * 1.05) {
          return g.y + (d <= Math.max(1.3, g.radius * 0.24) ? 0.66 : d <= g.radius * 0.875 ? 0.595 : 0.425);
        }
      }
      return 0;
    } : undefined,
  };
}

