// ============================================================================
// Blockkaos Story — 15-Stage (~30-Minute) Voxel Adventure
// 5 Acts x 3 Chapters: Villages, Caves, Towering Mountains, Bridges,
// Waterfalls, Roaming Mobs, and Epic Voxel Bosses.
// ============================================================================

import { storyRealm } from "./storyRealms";
import { VoxelBuilder } from "./builder";
import { buildRegion1StoryStage } from "./storyRegion1World";
import { buildRegion2StoryStage } from "./storyRegion2World";
import {
  MobKind,
  VOXEL_FLAG_DESTRUCTIBLE,
  VOXEL_FLAG_GLOW,
  VOXEL_FLAG_TARGET,
  VOXEL_FLAG_TNT,
  VoxelMat,
  type VoxelSceneSpec,
} from "./palette";

export type StoryStageMeta = {
  id: string;
  act: number;
  chapter: number;
  titleSv: string;
  titleEn: string;
  subtitleSv: string;
  subtitleEn: string;
  objectiveSv: string;
  objectiveEn: string;
  parShots: number;
  targetPct: number;
};

export const STORY_STAGES: readonly StoryStageMeta[] = [
  // Act 1: Emerald Valley & Village
  { id: "act1-village-gate", act: 1, chapter: 1, titleSv: "Solbyns Port", titleEn: "Sunlit Village Gate", subtitleSv: "Akt 1 · Smaragddalen", subtitleEn: "Act 1 · Emerald Valley", objectiveSv: "Spräng byporten och den gyllene kvarnen!", objectiveEn: "Blast the village gate & golden windmill!", parShots: 3, targetPct: 35 },
  { id: "act1-waterfall-bridge", act: 1, chapter: 2, titleSv: "Vattenfallsbron", titleEn: "Waterfall Bridge", subtitleSv: "Akt 1 · Smaragddalen", subtitleEn: "Act 1 · Emerald Valley", objectiveSv: "Rasera stenbron framför vattenfallet!", objectiveEn: "Collapse the stone bridge before the waterfall!", parShots: 3, targetPct: 38 },
  { id: "act1-village-keep", act: 1, chapter: 3, titleSv: "Byns Borgtorn", titleEn: "Village Keep & Slimes", subtitleSv: "Akt 1 · Smaragddalen", subtitleEn: "Act 1 · Emerald Valley", objectiveSv: "Fäll vakttornen och rensa slem-mobsen!", objectiveEn: "Topple the watchtowers & clear the roaming slimes!", parShots: 4, targetPct: 40 },
  // Act 2: Whispering Caves & Crystal Mines
  { id: "act2-cave-entrance", act: 2, chapter: 4, titleSv: "Övergivna Dagbrottet", titleEn: "Abandoned Quarry", subtitleSv: "Akt 2 · Kristallgruvan", subtitleEn: "Act 2 · Crystal Mines", objectiveSv: "Skjut igenom grottporten och malmpelarna!", objectiveEn: "Smash through the cave seal & glowing ore pillars!", parShots: 3, targetPct: 36 },
  { id: "act2-crystal-cathedral", act: 2, chapter: 5, titleSv: "Resonanshallen", titleEn: "Resonance Hall", subtitleSv: "Akt 2 · Kristallgruvan", subtitleEn: "Act 2 · Crystal Mines", objectiveSv: "Kedjespräng kristallgeoderna i grottan!", objectiveEn: "Chain-detonate the giant crystal geodes!", parShots: 4, targetPct: 42 },
  { id: "act2-golem-vault", act: 2, chapter: 6, titleSv: "Kristalldammen & Golemen", titleEn: "Crystal Dam & The Golem", subtitleSv: "Akt 2 · Boss-strid", subtitleEn: "Act 2 · Boss Battle", objectiveSv: "Besegra Voxel-Stengolemen i guldvalvet!", objectiveEn: "Defeat the Voxel Stone Golem in the gold vault!", parShots: 4, targetPct: 45 },
  // Act 3: Sky Peaks & Mountain Passes
  { id: "act3-eagle-bridge", act: 3, chapter: 7, titleSv: "Örnpikens Hängbro", titleEn: "Eagle Peak Bridge", subtitleSv: "Akt 3 · Himmelsbergen", subtitleEn: "Act 3 · Sky Peaks", objectiveSv: "Kapa tvillingtornen över bergsklyftan!", objectiveEn: "Demolish the twin towers spanning the mountain gorge!", parShots: 3, targetPct: 38 },
  { id: "act3-snow-fortress", act: 3, chapter: 8, titleSv: "Snöfästningen", titleEn: "Alpine Snow Fortress", subtitleSv: "Akt 3 · Himmelsbergen", subtitleEn: "Act 3 · Sky Peaks", objectiveSv: "Krossa ismurarna och snövakterna!", objectiveEn: "Shatter the ice battlements & mountain sentries!", parShots: 4, targetPct: 40 },
  { id: "act3-sky-citadel", act: 3, chapter: 9, titleSv: "Molnportens Citadell", titleEn: "Cloud Gate Citadel", subtitleSv: "Akt 3 · Himmelsbergen", subtitleEn: "Act 3 · Sky Peaks", objectiveSv: "Rasera högfjällscitadellet vid vattenfallet!", objectiveEn: "Topple the high-altitude mountain citadel!", parShots: 4, targetPct: 42 },
  // Act 4: Golden Desert & Sunken Ruins
  { id: "act4-oasis-village", act: 4, chapter: 10, titleSv: "Oasens Vakttorn", titleEn: "Oasis Village & Towers", subtitleSv: "Akt 4 · Gyllene Öknen", subtitleEn: "Act 4 · Golden Desert", objectiveSv: "Spräng ökenobeliskerna och karavantornen!", objectiveEn: "Blast the desert obelisks & caravan towers!", parShots: 3, targetPct: 38 },
  { id: "act4-sun-pyramid", act: 4, chapter: 11, titleSv: "Solpyramiden", titleEn: "Sun Pyramid TNT Vault", subtitleSv: "Akt 4 · Gyllene Öknen", subtitleEn: "Act 4 · Golden Desert", objectiveSv: "Tänd krutkamrarna inne i Solpyramiden!", objectiveEn: "Ignite the hidden TNT vaults inside the Sun Pyramid!", parShots: 4, targetPct: 45 },
  { id: "act4-pharaoh-colossus", act: 4, chapter: 12, titleSv: "Faraos Koloss", titleEn: "Pharaoh Colossus Boss", subtitleSv: "Akt 4 · Boss-strid", subtitleEn: "Act 4 · Boss Battle", objectiveSv: "Fäll den gyllene Ökenkolossen!", objectiveEn: "Bring down the giant Golden Desert Colossus!", parShots: 4, targetPct: 45 },
  // Act 5: Obsidian Volcano & Dragon Keep
  { id: "act5-lava-bridge", act: 5, chapter: 13, titleSv: "Lavabron", titleEn: "Magma Bridge & Gate", subtitleSv: "Akt 5 · Vulkantronen", subtitleEn: "Act 5 · Dragon Keep", objectiveSv: "Släck eldmuren! Träffa båda tornens laddningar.", objectiveEn: "Hit both tower charges to extinguish the wall of fire!", parShots: 4, targetPct: 40 },
  { id: "act5-dragon-ramparts", act: 5, chapter: 14, titleSv: "Drakfästningens Mur", titleEn: "Dragon Ramparts & Legion", subtitleSv: "Akt 5 · Vulkantronen", subtitleEn: "Act 5 · Dragon Keep", objectiveSv: "Spräng portlåset och tornets hjärta!", objectiveEn: "Break the gate lock and the tower heart!", parShots: 4, targetPct: 42 },
  { id: "act5-voxel-dragon", act: 5, chapter: 15, titleSv: "Voxeldrakens Tron", titleEn: "Voxel Dragon Finale", subtitleSv: "Akt 5 · Finalboss", subtitleEn: "Act 5 · Final Boss", objectiveSv: "Besegra Voxeldraken och spräng vulkanens hjärta!", objectiveEn: "Defeat the Voxel Dragon & detonate the volcano core!", parShots: 5, targetPct: 48 },
];

export function buildStoryStage(index: number, prepared?: VoxelSceneSpec["terrainChunks"]): VoxelSceneSpec {
  const clamped = ((index % STORY_STAGES.length) + STORY_STAGES.length) % STORY_STAGES.length;
  if (clamped < 3) return buildRegion1StoryStage(clamped);
  if (clamped >= 3 && clamped <= 5) return buildRegion2StoryStage(clamped);
  const safeIdx = ((index % STORY_STAGES.length) + STORY_STAGES.length) % STORY_STAGES.length;
  const meta = STORY_STAGES[safeIdx];
  const b = new VoxelBuilder(1000 + safeIdx * 97);

  const isSnow = meta.act === 3;
  const isDesert = meta.act === 4;
  const isVolcano = meta.act === 5;
  b.addTee();

  let targetPos: [number, number, number] = [0, 8, -72];

  switch (meta.id) {
    case "act1-village-gate":
      b.addDestructibleWall(0, 0, -58, 9, 5, 1.8, VoxelMat.PLANKS, 3, "gate");
      b.addCottage(-16, 0, -76, 1.7, VoxelMat.BRICK_RED, "village");
      b.addCottage(16, 0, -76, 1.7, VoxelMat.BANNER_BLUE, "village");
      b.addTower(0, 0, -86, 4, 8, 1.8, VoxelMat.COBBLE, VoxelMat.GOLD, true, "windmill");
      b.add(0, 12.5, -81.5, 14, 1.5, 1.0, VoxelMat.GOLD, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_TARGET | VOXEL_FLAG_GLOW, "windmill");
      b.add(0, 12.5, -81.5, 1.5, 14, 1.0, VoxelMat.GOLD, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_TARGET | VOXEL_FLAG_GLOW, "windmill");
      for (let i = 0; i < 8; i++) b.addMob(MobKind.SLIME, -18 + i * 5, 0, -48 - (i % 2) * 8);
      targetPos = [0, 9, -82];
      break;

    case "act1-waterfall-bridge":
      b.addBridge(0, 0, -64, 34, 6.5, VoxelMat.COBBLE, VoxelMat.WATER, "bridge");
      b.addTower(-18, 0, -78, 3, 6, 1.8, VoxelMat.STONE, VoxelMat.GOLD, true, "tower");
      b.addTower(18, 0, -78, 3, 6, 1.8, VoxelMat.STONE, VoxelMat.GOLD, true, "tower");
      for (let i = 0; i < 10; i++) b.addMob(MobKind.ZOMBIE, -20 + i * 4.5, 0, -46);
      targetPos = [0, 6, -64];
      break;

    case "act1-village-keep":
      b.addTower(0, 0, -78, 5, 9, 1.9, VoxelMat.COBBLE, VoxelMat.BANNER_GOLD, true, "keep");
      b.addTower(-19, 0, -66, 3, 6, 1.8, VoxelMat.STONE, VoxelMat.BANNER_RED, true, "watch");
      b.addTower(19, 0, -66, 3, 6, 1.8, VoxelMat.STONE, VoxelMat.BANNER_BLUE, true, "watch");
      b.addCottage(-24, 0, -88, 1.6, VoxelMat.BRICK_RED);
      b.addCottage(24, 0, -88, 1.6, VoxelMat.BRICK_RED);
      for (let i = 0; i < 14; i++) b.addMob(MobKind.SLIME, -22 + (i % 7) * 7, 0, -46 - Math.floor(i / 7) * 12);
      targetPos = [0, 10, -78];
      break;

    case "act2-cave-entrance":
      b.addCaveArch(0, 0, -64, 30, 20, VoxelMat.STONE_DARK);
      b.addDestructibleWall(0, 0, -64, 8, 5, 1.9, VoxelMat.STONE, 2, "seal");
      b.addTower(-10, 0, -82, 3, 7, 1.8, VoxelMat.CRYSTAL_CYAN, VoxelMat.GOLD, true, "ore");
      b.addTower(10, 0, -82, 3, 7, 1.8, VoxelMat.CRYSTAL_MAGENTA, VoxelMat.GOLD, true, "ore");
      for (let i = 0; i < 12; i++) b.addMob(MobKind.CREEPER, -18 + i * 3.3, 0, -48 - (i % 3) * 5);
      targetPos = [0, 7, -64];
      break;

    case "act2-crystal-cathedral":
      b.addCaveArch(0, 0, -54, 42, 24, VoxelMat.STONE_DARK);
      b.addCaveArch(0, 0, -92, 38, 26, VoxelMat.STONE_DARK);
      for (let i = -2; i <= 2; i++) {
        const mat = i % 2 === 0 ? VoxelMat.CRYSTAL_CYAN : VoxelMat.CRYSTAL_MAGENTA;
        b.addTower(i * 11, 0, -74 + Math.abs(i) * 4, 3, 7 - Math.abs(i), 1.8, mat, VoxelMat.GOLD, true, "geode");
      }
      for (let i = 0; i < 12; i++) b.addMob(MobKind.SKELETON, -20 + i * 3.6, 0, -58);
      targetPos = [0, 9, -74];
      break;

    case "act2-golem-vault":
      b.addCaveArch(0, 0, -88, 44, 28, VoxelMat.STONE_DARK);
      b.addVoxelBoss(0, 0, -74, VoxelMat.STONE, VoxelMat.CRYSTAL_CYAN, 1.25, "boss");
      b.addTower(-18, 0, -70, 3, 6, 1.8, VoxelMat.GOLD, VoxelMat.TNT, true, "hoard");
      b.addTower(18, 0, -70, 3, 6, 1.8, VoxelMat.GOLD, VoxelMat.TNT, true, "hoard");
      for (let i = 0; i < 14; i++) b.addMob(MobKind.GOLEM, -22 + i * 3.4, 0, -52, { scale: 1.0, hp: 1 });
      targetPos = [0, 11, -74];
      break;

    case "act3-eagle-bridge":
      b.addBridge(0, 0, -68, 40, 7, VoxelMat.PLANKS, null, "bridge");
      b.addTower(-16, 0, -72, 4, 9, 1.8, VoxelMat.STONE, VoxelMat.CRYSTAL_CYAN, true, "twin");
      b.addTower(16, 0, -72, 4, 9, 1.8, VoxelMat.STONE, VoxelMat.CRYSTAL_CYAN, true, "twin");
      for (let i = 0; i < 10; i++) b.addMob(MobKind.SKELETON, -18 + i * 4, 0, -48);
      targetPos = [-16, 9, -72];
      break;

    case "act3-snow-fortress":
      b.addDestructibleWall(0, 0, -60, 11, 5, 1.9, VoxelMat.ICE, 3, "wall");
      b.addTower(-14, 0, -76, 4, 8, 1.8, VoxelMat.SNOW, VoxelMat.CRYSTAL_CYAN, true, "fort");
      b.addTower(14, 0, -76, 4, 8, 1.8, VoxelMat.SNOW, VoxelMat.CRYSTAL_CYAN, true, "fort");
      b.addTower(0, 0, -86, 5, 10, 1.8, VoxelMat.ICE, VoxelMat.GOLD, true, "fort");
      for (let i = 0; i < 14; i++) b.addMob(MobKind.ZOMBIE, -20 + i * 3.1, 0, -48);
      targetPos = [0, 10, -80];
      break;

    case "act3-sky-citadel":
      b.addTower(0, 0, -78, 6, 11, 1.8, VoxelMat.SNOW, VoxelMat.GOLD, true, "citadel");
      b.addBridge(0, 6, -62, 28, 5, VoxelMat.ICE, null, "skybridge");
      for (let i = 0; i < 16; i++) b.addMob(MobKind.CREEPER, -22 + i * 2.9, 0, -48);
      targetPos = [0, 12, -78];
      break;

    case "act4-oasis-village":
      b.addCottage(-18, 0, -74, 1.7, VoxelMat.SANDSTONE, "oasis");
      b.addCottage(18, 0, -74, 1.7, VoxelMat.SANDSTONE, "oasis");
      b.addTower(-10, 0, -84, 3, 9, 1.8, VoxelMat.SANDSTONE, VoxelMat.GOLD, true, "obelisk");
      b.addTower(10, 0, -84, 3, 9, 1.8, VoxelMat.SANDSTONE, VoxelMat.GOLD, true, "obelisk");
      for (let i = 0; i < 12; i++) b.addMob(MobKind.SKELETON, -18 + i * 3.3, 0, -44);
      targetPos = [0, 9, -82];
      break;

    case "act4-sun-pyramid": {
      const tiers = 7;
      for (let t = 0; t < tiers; t++) {
        const w = (tiers - t) * 2 + 1;
        const bs = 2.0;
        const half = ((w - 1) * bs) * 0.5;
        for (let ix = 0; ix < w; ix++) {
          for (let iz = 0; iz < w; iz++) {
            const edge = ix === 0 || ix === w - 1 || iz === 0 || iz === w - 1;
            if (!edge && t < tiers - 2) continue;
            const isTnt = (ix + iz + t) % 4 === 0 && t > 0;
            b.add(
              -half + ix * bs,
              (t + 0.5) * bs,
              -78 - half + iz * bs,
              bs * 0.98,
              bs * 0.98,
              bs * 0.98,
              t === tiers - 1 ? VoxelMat.GOLD : isTnt ? VoxelMat.TNT : VoxelMat.SANDSTONE,
              VOXEL_FLAG_DESTRUCTIBLE | (isTnt ? VOXEL_FLAG_TNT | VOXEL_FLAG_GLOW : 0),
              "pyramid",
            );
          }
        }
      }
      for (let i = 0; i < 12; i++) b.addMob(MobKind.ZOMBIE, -20 + i * 3.6, 0, -50);
      targetPos = [0, 10, -78];
      break;
    }

    case "act4-pharaoh-colossus":
      b.addVoxelBoss(0, 0, -76, VoxelMat.SANDSTONE, VoxelMat.OBSIDIAN, 1.35, "boss");
      // Striped nemes panels frame the eyes without covering the heart.
      for (const side of [-1,1]) {
        b.add(side*1.52,17.95,-72.4,2.52,1.55,.32,VoxelMat.OBSIDIAN,VOXEL_FLAG_DESTRUCTIBLE,"boss");
        b.add(side*1.33,17.97,-72.1,1.12,.66,.29,VoxelMat.CRYSTAL_CYAN,VOXEL_FLAG_DESTRUCTIBLE|VOXEL_FLAG_GLOW,"boss");
        for (let j=0;j<6;j++) {
          b.add(side*(3.25+j*.20),20.35-j*.96,-74.7,1.3,.94,2.4,
            j%2 ? VoxelMat.BANNER_BLUE : VoxelMat.GOLD,VOXEL_FLAG_DESTRUCTIBLE,"boss");
        }
      }
      b.add(0,21.6,-74.5,1.5,1.35,1.3,VoxelMat.GOLD,VOXEL_FLAG_DESTRUCTIBLE|VOXEL_FLAG_GLOW,"boss");
      b.addTower(-20, 0, -72, 3, 8, 1.8, VoxelMat.GOLD, VoxelMat.TNT, true, "pillar");
      b.addTower(20, 0, -72, 3, 8, 1.8, VoxelMat.GOLD, VoxelMat.TNT, true, "pillar");
      for (let i = 0; i < 16; i++) b.addMob(MobKind.SKELETON, -22 + i * 2.9, 0, -52);
      targetPos = [0, 12, -76];
      break;

    case "act5-lava-bridge":
      b.addBridge(0, 0, -64, 38, 7, VoxelMat.OBSIDIAN, null, "bridge");
      b.addTower(-16, 0, -76, 4, 9, 1.8, VoxelMat.OBSIDIAN, VoxelMat.LAVA, true, "lava-tower");
      b.addTower(16, 0, -76, 4, 9, 1.8, VoxelMat.OBSIDIAN, VoxelMat.LAVA, true, "lava-tower");
      // Each exposed charge feeds half the curtain across the road.
      for (const side of [-1,1]) {
        const x=side*16;
        b.add(x,9,-72,5.6,5.6,.65,VoxelMat.CRYSTAL_CYAN,VOXEL_FLAG_DESTRUCTIBLE|VOXEL_FLAG_GLOW,"forge-frame");
        b.add(x,9,-71,4,4,1.3,VoxelMat.TNT,VOXEL_FLAG_DESTRUCTIBLE|VOXEL_FLAG_TNT|VOXEL_FLAG_GLOW,"forge-lock");
        for (let j=0;j<8;j++) {
          const px=side*(j+.5)*1.5;
          const h=7+j*.65+1.4*Math.cos(j*2.7);
          b.add(px,h/2,-78,1.42,h,1.4,VoxelMat.LAVA,VOXEL_FLAG_GLOW,"forge-fire");
          b.add(px,h+.5,-78,1.18,.92,1.18,VoxelMat.GOLD,VOXEL_FLAG_GLOW,"forge-fire");
          b.add(px,h+2,-78,.52,.52,.52,VoxelMat.LAVA,VOXEL_FLAG_GLOW,"forge-fire");
        }
      }
      for (let i = 0; i < 16; i++) b.addMob(MobKind.ZOMBIE, -20 + i * 2.6, 0, -46);
      targetPos = [0, 9, -74];
      break;

    case "act5-dragon-ramparts":
      // A falling portcullis seals the keep during arrival. Only the lock
      // is a shot target, so moving bars never leave phantom hit volumes.
      for (const side of [-1,1]) {
        b.addTower(side*11,0,-58,3,9,1.8,VoxelMat.OBSIDIAN,VoxelMat.GOLD,false,"rampart");
        for (let j=0;j<4;j++) {
          const x=side*(1+j*2);
          b.add(x,7,-58,1.85,13.8,1.5,j%2 ? VoxelMat.BASALT_LIGHT : VoxelMat.OBSIDIAN,0,"portcullis");
          b.add(x,.55,-57,1.4,1,.46,VoxelMat.GOLD,0,"portcullis");
          b.add(x,10.5-j*.75,-57,1.85,.72,.44,VoxelMat.LAVA,VOXEL_FLAG_GLOW,"portcullis");
        }
      }
      b.add(0,14.4,-58,17,1.4,3,VoxelMat.OBSIDIAN,0,"portcullis");
      b.add(0,13.5,-56.4,16,.48,.4,VoxelMat.GOLD,0,"portcullis");
      b.add(0,6.6,-56,6,6,.7,VoxelMat.CRYSTAL_CYAN,VOXEL_FLAG_GLOW,"portcullis");
      b.add(0,6.6,-54.8,4.6,4.6,1.5,VoxelMat.TNT,VOXEL_FLAG_TNT|VOXEL_FLAG_DESTRUCTIBLE|VOXEL_FLAG_GLOW,"keep-lock");
      // A luminous pixel heart behind the square gate lock.
      b.add(0,8.5,-77.6,6,4,1.8,VoxelMat.CRYSTAL_MAGENTA,VOXEL_FLAG_TNT|VOXEL_FLAG_DESTRUCTIBLE|VOXEL_FLAG_GLOW,"keep-heart");
      for (const side of [-1,1]) {
        b.add(side*1.8,11.4,-77.6,2.4,1.8,1.8,VoxelMat.CRYSTAL_MAGENTA,VOXEL_FLAG_DESTRUCTIBLE|VOXEL_FLAG_GLOW,"keep-gem");
        b.add(side*3.6,9,-77.6,1.2,3,1.8,VoxelMat.CRYSTAL_MAGENTA,VOXEL_FLAG_DESTRUCTIBLE|VOXEL_FLAG_GLOW,"keep-gem");
      }
      for (let j=0;j<2;j++) b.add(0,5.9-j*1.2,-77.6,4-j*2,1.2,1.8,VoxelMat.CRYSTAL_MAGENTA,VOXEL_FLAG_DESTRUCTIBLE|VOXEL_FLAG_GLOW,"keep-gem");
      b.addTower(-18, 0, -78, 4, 9, 1.8, VoxelMat.OBSIDIAN, VoxelMat.LAVA, true, "bastion");
      b.addTower(0, 0, -84, 5, 10, 1.8, VoxelMat.OBSIDIAN, VoxelMat.GOLD, true, "bastion");
      b.addTower(18, 0, -78, 4, 9, 1.8, VoxelMat.OBSIDIAN, VoxelMat.LAVA, true, "bastion");
      for (let i = 0; i < 24; i++) b.addMob(i % 2 === 0 ? MobKind.ZOMBIE : MobKind.CREEPER, -24 + (i % 12) * 4.2, 0, -44 - Math.floor(i / 12) * 7);
      targetPos = [0, 10, -76];
      break;

    case "act5-voxel-dragon":
    default:
      b.addVoxelBoss(0, 0, -80, VoxelMat.OBSIDIAN, VoxelMat.LAVA, 1.55, "boss");
      // Carry the exposed heart motif through the breach to the dragon.
      const heart = b.voxels.find(v => v.tag === "boss" && (v.flags & VOXEL_FLAG_TNT))!;
      Object.assign(heart,{z:-76.5,sx:5.6,sy:5.8,sz:2,mat:VoxelMat.CRYSTAL_MAGENTA});
      // Jointed silhouette, hooked horns, muzzle and scalloped fire wings.
      for (const side of [-1, 1]) {
        const D = VOXEL_FLAG_DESTRUCTIBLE;
        b.add(side*3,24,-80,1.8,4,2,VoxelMat.BASALT,D,"boss");
        b.add(side*4,26.8,-80,1.5,2.4,1.6,VoxelMat.GOLD,D,"boss");
        b.add(side*4.8,28.5,-80,1,1.4,1.2,VoxelMat.SNOW,D,"boss");
        b.add(side*2.7,21.8,-76.5,3.2,.7,1.2,VoxelMat.LAVA_CRUST,D,"boss");
        b.add(side*1.35,19.2,-74.2,.85,.7,.5,VoxelMat.OBSIDIAN,D,"boss");
        b.add(side*1.9,17.4,-74.6,.65,1.3,.8,VoxelMat.SNOW,D,"boss");
        for (let i=0;i<11;i++) {
          const x = side*(5+i*2.25);
          const top = 17 + Math.min(i,6)*1.95 - Math.max(0,i-6)*1.45;
          const base = 13 + 3*Math.abs(Math.sin(i*Math.PI/4));
          b.add(x,top,-83,2.25,2.1,2.2,VoxelMat.OBSIDIAN,D,"dragon-wing");
          b.add(x,top-1.6,-83,2.25,1.1,1.8,VoxelMat.LAVA,D,"dragon-wing");
          const height = top-2.15-base;
          if (height>0) b.add(x,base+height/2,-83,2.25,height,1.4,
            i%4===0 ? VoxelMat.LAVA_CRUST : VoxelMat.BANNER_RED,D,"dragon-wing");
        }
      }
      b.add(0,18.7,-75.8,5.3,1.8,3,VoxelMat.BASALT,VOXEL_FLAG_DESTRUCTIBLE,"boss");
      b.addTower(-22, 0, -78, 4, 8, 1.8, VoxelMat.OBSIDIAN, VoxelMat.TNT, true, "spire");
      b.addTower(22, 0, -78, 4, 8, 1.8, VoxelMat.OBSIDIAN, VoxelMat.TNT, true, "spire");
      for (let i = 0; i < 20; i++) b.addMob(MobKind.CREEPER, -24 + i * 2.5, 0, -48);
      targetPos = [0, 14, -80];
      break;
  }

  // Split tall expanses of masonry into decorated courses, retaining every
  // original block, hit point, target flag and charge in the objective.
  const towers = new Set(["twin", "fort", "citadel", "obelisk", "pillar", "lava-tower", "bastion", "spire", "rampart", "wall"]);
  for (const v of b.voxels) {
    if (!v.tag || !towers.has(v.tag) || v.flags !== VOXEL_FLAG_DESTRUCTIBLE) continue;
    const row = Math.floor(v.y / v.sy);
    if (row === 0 || row === 5) v.mat = isSnow ? VoxelMat.SLATE_BLUE : isDesert ? VoxelMat.WOOD : VoxelMat.BASALT_LIGHT;
    if (row === 1 || row === 6) v.mat = isVolcano ? VoxelMat.LAVA_CRUST : VoxelMat.GOLD;
    if ((row === 3 || row === 4) && Math.round(Math.abs(v.x) / v.sx) % 3 === 0)
      v.mat = isVolcano ? VoxelMat.LAVA : isSnow ? VoxelMat.CRYSTAL_CYAN : VoxelMat.BANNER_BLUE;
  }

  return {
    mode: "story",
    stageId: meta.id,
    stageIndex: safeIdx,
    stageCount: STORY_STAGES.length,
    titleSv: meta.titleSv,
    titleEn: meta.titleEn,
    subtitleSv: meta.subtitleSv,
    subtitleEn: meta.subtitleEn,
    objectiveSv: meta.objectiveSv,
    objectiveEn: meta.objectiveEn,
    sunDir: [0.34, 0.85, 0.40],
    skyTopHex: isVolcano ? 0x2659b8 : isDesert ? 0x1680e8 : 0x1878e6,
    skyHorizonHex: isVolcano ? 0xff863b : isDesert ? 0x62dbff : 0x58d3ff,
    fogHex: isVolcano ? 0xf09c6e : isDesert ? 0xf5d698 : 0x9cd8ff,
    groundHex: isSnow ? 0xeaf4ff : isDesert ? 0xf2d16b : isVolcano ? 0x4b515c : 0x3eb836,
    waterLevel: -4,
    teePos: [0, 0.25, 0],
    targetPos,
    mechanic: "standard",
    parShots: meta.parShots,
    targetDestructionPct: meta.targetPct,
    terrainChunks: prepared ?? storyRealm(safeIdx),
    voxels: b.voxels,
    mobs: b.mobs,
  };
}

