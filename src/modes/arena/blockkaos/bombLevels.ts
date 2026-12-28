// ============================================================================
// Blockkaos Bomb — 18 Escalating Voxel Demolition Levels
// Includes Johan's signature levels:
//   - Wrecking-Ball Rip-Through (Levels 2, 6, 14)
//   - 500 Mobs Blast Arena (Level 17)
//   - 500 TNT Globe Apocalypse (Level 18) with cinematic zoom-out!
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

export type BombLevelMeta = {
  id: string;
  level: number;
  titleSv: string;
  titleEn: string;
  subtitleSv: string;
  subtitleEn: string;
  objectiveSv: string;
  objectiveEn: string;
  mechanic: "standard" | "wrecking-ball" | "tnt-globe-500" | "mobs-blast-500";
  parShots: number;
  targetPct: number;
};

export const BOMB_LEVELS: readonly BombLevelMeta[] = [
  { id: "bomb-01-cabin", level: 1, titleSv: "Trästugan", titleEn: "Timber Cabin", subtitleSv: "Nivå 1 · Uppvärmning", subtitleEn: "Level 1 · Warm-Up", objectiveSv: "Spräng trästugan och kruttunnan i luften!", objectiveEn: "Blow up the timber cabin & TNT barrel!", mechanic: "standard", parShots: 2, targetPct: 45 },
  { id: "bomb-02-wrecking-walls", level: 2, titleSv: "Wrecking-Ball: 5 Murar", titleEn: "Wrecking-Ball: 5 Walls", subtitleSv: "Nivå 2 · Rivningskula!", subtitleEn: "Level 2 · Wrecking-Ball!", objectiveSv: "Slå rakt igenom alla 5 murar i ett skott!", objectiveEn: "Rip straight through all 5 voxel walls in one shot!", mechanic: "wrecking-ball", parShots: 2, targetPct: 40 },
  { id: "bomb-03-domino-towers", level: 3, titleSv: "Dominoskraporna", titleEn: "Domino Skyscrapers", subtitleSv: "Nivå 3 · Kedjereaktion", subtitleEn: "Level 3 · Chain Reaction", objectiveSv: "Träffa första skrapan så alla 5 rasar!", objectiveEn: "Hit tower #1 to chain-demolish all 5 skyscrapers!", mechanic: "standard", parShots: 2, targetPct: 42 },
  { id: "bomb-04-village-square", level: 4, titleSv: "Bytorget", titleEn: "Voxel Village Square", subtitleSv: "Nivå 4 · Bysprängning", subtitleEn: "Level 4 · Village Blast", objectiveSv: "Förvandla hela bytorget till konfetti!", objectiveEn: "Turn the whole village square into flying voxels!", mechanic: "standard", parShots: 3, targetPct: 45 },
  { id: "bomb-05-tnt-pyramid", level: 5, titleSv: "TNT-Pyramiden", titleEn: "120-TNT Step Pyramid", subtitleSv: "Nivå 5 · Krutpyramid", subtitleEn: "Level 5 · TNT Pyramid", objectiveSv: "Tänd en enda TNT för att spränga hela pyramiden!", objectiveEn: "Ignite one TNT block to blow the whole pyramid!", mechanic: "standard", parShots: 2, targetPct: 50 },
  { id: "bomb-06-wrecking-castle", level: 6, titleSv: "Wrecking-Ball: Borgen", titleEn: "Wrecking-Ball: Castle", subtitleSv: "Nivå 6 · Rivningskula!", subtitleEn: "Level 6 · Wrecking-Ball!", objectiveSv: "Krossa rakt igenom borgen och innergården!", objectiveEn: "Tear straight through the multi-layer castle!", mechanic: "wrecking-ball", parShots: 3, targetPct: 45 },
  { id: "bomb-07-crystal-cavern", level: 7, titleSv: "Kristallgrottan", titleEn: "Crystal Cavern Collapse", subtitleSv: "Nivå 7 · Grottkollaps", subtitleEn: "Level 7 · Cavern Blast", objectiveSv: "Krossa kristallbågarna och ljuskronorna!", objectiveEn: "Shatter the crystal arches & TNT chandeliers!", mechanic: "standard", parShots: 3, targetPct: 42 },
  { id: "bomb-08-waterfall-dam", level: 8, titleSv: "Vattenfallsdammen", titleEn: "Waterfall Dam Breach", subtitleSv: "Nivå 8 · Dammbrott", subtitleEn: "Level 8 · Dam Breach", objectiveSv: "Spräng hål i den gigantiska stendammen!", objectiveEn: "Breach the giant stone waterfall dam!", mechanic: "standard", parShots: 3, targetPct: 42 },
  { id: "bomb-09-sky-islands", level: 9, titleSv: "Svävande Öar", titleEn: "Floating Sky Islands", subtitleSv: "Nivå 9 · Himmelskedja", subtitleEn: "Level 9 · Sky Chain", objectiveSv: "Kedjespräng alla 4 svävande öar!", objectiveEn: "Chain-detonate all 4 floating sky islands!", mechanic: "standard", parShots: 3, targetPct: 42 },
  { id: "bomb-10-downtown", level: 10, titleSv: "Skyskrapekvarteret", titleEn: "Voxel Downtown", subtitleSv: "Nivå 10 · Storstad", subtitleEn: "Level 10 · City Block", objectiveSv: "Jämna 6 skyskrapor med marken!", objectiveEn: "Level 6 TNT-packed voxel skyscrapers!", mechanic: "standard", parShots: 3, targetPct: 44 },
  { id: "bomb-11-glacier-citadel", level: 11, titleSv: "Isborgen", titleEn: "Glacier Citadel", subtitleSv: "Nivå 11 · Isfästning", subtitleEn: "Level 11 · Ice Citadel", objectiveSv: "Splittra isspirorna i tusen bitar!", objectiveEn: "Shatter the towering glacier spires!", mechanic: "standard", parShots: 3, targetPct: 44 },
  { id: "bomb-12-cathedral", level: 12, titleSv: "Katedralen", titleEn: "Grand Voxel Cathedral", subtitleSv: "Nivå 12 · Tvillingtorn", subtitleEn: "Level 12 · Twin Spires", objectiveSv: "Fäll klocktornen och mittskeppet!", objectiveEn: "Topple the twin bell towers & grand nave!", mechanic: "standard", parShots: 3, targetPct: 45 },
  { id: "bomb-13-obsidian-base", level: 13, titleSv: "Vulkanbasen", titleEn: "Obsidian Lava Base", subtitleSv: "Nivå 13 · Magmakrut", subtitleEn: "Level 13 · Magma Core", objectiveSv: "Spräng obsidianbunkern via TNT-ledningarna!", objectiveEn: "Blow the obsidian bunker via its TNT conduits!", mechanic: "standard", parShots: 3, targetPct: 45 },
  { id: "bomb-14-wrecking-fortress", level: 14, titleSv: "Wrecking-Ball: Giganttornet", titleEn: "Wrecking-Ball: Mega Keep", subtitleSv: "Nivå 14 · Super-Rivning!", subtitleEn: "Level 14 · Mega Wreck!", objectiveSv: "Skjut rakt igenom 9 lager borgmurar!", objectiveEn: "Blast straight through 9 layers of fortress walls!", mechanic: "wrecking-ball", parShots: 3, targetPct: 45 },
  { id: "bomb-15-gunpowder-canyon", level: 15, titleSv: "Krutdalen", titleEn: "250-TNT Gunpowder Canyon", subtitleSv: "Nivå 15 · Superkedja", subtitleEn: "Level 15 · Mega Fuse", objectiveSv: "Tänd stubinen som spränger hela dalen!", objectiveEn: "Light the canyon fuse for a 250-TNT cascade!", mechanic: "standard", parShots: 2, targetPct: 50 },
  { id: "bomb-16-colosseum", level: 16, titleSv: "Colosseum", titleEn: "Grand Voxel Colosseum", subtitleSv: "Nivå 16 · Arena-kollaps", subtitleEn: "Level 16 · Arena Blast", objectiveSv: "Rasera hela det gigantiska Colosseum!", objectiveEn: "Demolish the entire circular Colosseum!", mechanic: "standard", parShots: 3, targetPct: 46 },
  { id: "bomb-17-500-mobs", level: 17, titleSv: "500 Mobs-Arenan!", titleEn: "500 Mobs Blast Arena!", subtitleSv: "Nivå 17 · Signaturnivå!", subtitleEn: "Level 17 · Signature Blast!", objectiveSv: "Slå bollen mitt i arenan — den laddar upp och skickar 500 mobs upp i luften!", objectiveEn: "Land the ball in the arena — it charges up & blasts all 500 mobs sky-high!", mechanic: "mobs-blast-500", parShots: 1, targetPct: 60 },
  { id: "bomb-18-500-tnt-globe", level: 18, titleSv: "500 TNT-Planeten!", titleEn: "500 TNT Globe Apocalypse!", subtitleSv: "Nivå 18 · Final-Apokalyps!", subtitleEn: "Level 18 · Final Apocalypse!", objectiveSv: "Träffa planeten full med 500 TNT — kameran zoomar ut när hela klotet sprängs!", objectiveEn: "Strike the 500-TNT voxel planet — camera zooms out for total detonation!", mechanic: "tnt-globe-500", parShots: 1, targetPct: 65 },
];

export function buildBombLevel(index: number): VoxelSceneSpec {
  const safeIdx = ((index % BOMB_LEVELS.length) + BOMB_LEVELS.length) % BOMB_LEVELS.length;
  const meta = BOMB_LEVELS[safeIdx];
  const b = new VoxelBuilder(2000 + safeIdx * 131);

  const isIce = meta.id === "bomb-11-glacier-citadel";
  const isVolcano = meta.id === "bomb-13-obsidian-base";
  const isDesert = meta.id === "bomb-05-tnt-pyramid" || meta.id === "bomb-15-gunpowder-canyon";
  const isGlobe = meta.mechanic === "tnt-globe-500";
  const isMobs500 = meta.mechanic === "mobs-blast-500";

  const groundMat = isIce ? VoxelMat.SNOW : isDesert ? VoxelMat.SAND : isVolcano ? VoxelMat.STONE_DARK : VoxelMat.GRASS;
  b.addGroundAndTee(190, 240, groundMat, isDesert ? VoxelMat.SANDSTONE : VoxelMat.DIRT, 0);
  b.addMountainBackdrop(
    -170,
    250,
    10,
    isVolcano ? VoxelMat.OBSIDIAN : isDesert ? VoxelMat.SANDSTONE : VoxelMat.STONE,
    isVolcano ? VoxelMat.LAVA : VoxelMat.SNOW,
    32,
    70,
  );

  let targetPos: [number, number, number] = [0, 8, -72];
  let epicCamPos: [number, number, number] | undefined;
  let epicCamLook: [number, number, number] | undefined;

  if (isGlobe) {
    const gx = 0;
    const gy = 26;
    const gz = -82;
    const bs = 2.0;
    const radSteps = 6;
    let tntCount = 0;
    for (let ix = -radSteps; ix <= radSteps; ix++) {
      for (let iy = -radSteps; iy <= radSteps; iy++) {
        for (let iz = -radSteps; iz <= radSteps; iz++) {
          const d = Math.hypot(ix, iy, iz);
          if (d <= radSteps + 0.2 && d >= radSteps - 2.35) {
            const isGoldBand = Math.abs(iy) <= 0.5 && (Math.abs(ix) + Math.abs(iz)) % 3 === 0;
            const isCore = d < radSteps - 1.5;
            const mat = isCore ? VoxelMat.TNT_CORE : isGoldBand ? VoxelMat.GOLD : VoxelMat.TNT;
            b.add(
              gx + ix * bs,
              gy + iy * bs,
              gz + iz * bs,
              bs * 0.96,
              bs * 0.96,
              bs * 0.96,
              mat,
              VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_TNT | VOXEL_FLAG_GLOW | VOXEL_FLAG_TARGET,
              "tnt-globe",
            );
            tntCount++;
          }
        }
      }
    }
    let ringIdx = 0;
    while (tntCount < 500) {
      const a = (ringIdx / 64) * Math.PI * 2;
      const r = 15.5 + (ringIdx % 2) * 2.2;
      b.add(
        gx + Math.cos(a) * r,
        gy + Math.sin(ringIdx * 0.7) * 2.0,
        gz + Math.sin(a) * r,
        bs * 0.95,
        bs * 0.95,
        bs * 0.95,
        ringIdx % 3 === 0 ? VoxelMat.TNT_CORE : VoxelMat.TNT,
        VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_TNT | VOXEL_FLAG_GLOW,
        "tnt-globe",
      );
      tntCount++;
      ringIdx++;
    }
    for (let k = -1; k <= 1; k += 2) {
      b.add(k * 16, 6, gz, 3, 12, 3, VoxelMat.OBSIDIAN, 0);
      b.add(k * 16, 13, gz, 2, 3, 2, VoxelMat.CRYSTAL_CYAN, VOXEL_FLAG_GLOW);
    }
    targetPos = [gx, gy, gz];
    epicCamPos = [0, 52, 22];
    epicCamLook = [gx, gy, gz];
  } else if (isMobs500) {
    const ax = 0;
    const az = -76;
    const arenaR = 34;
    const segs = 28;
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      if (Math.sin(a) > 0.78) continue;
      const wx = ax + Math.cos(a) * arenaR;
      const wz = az + Math.sin(a) * arenaR;
      b.add(wx, 3.5, wz, 7.5, 7.0, 3.0, i % 2 === 0 ? VoxelMat.COBBLE : VoxelMat.STONE, VOXEL_FLAG_DESTRUCTIBLE);
      if (i % 3 === 0) {
        b.add(wx, 8.5, wz, 2.2, 3.5, 2.2, VoxelMat.BANNER_GOLD, VOXEL_FLAG_GLOW);
      }
    }
    b.add(ax, 0.25, az, 12, 0.5, 12, VoxelMat.TARGET_RED, VOXEL_FLAG_GLOW);
    b.add(ax, 0.35, az, 6, 0.5, 6, VoxelMat.GOLD, VOXEL_FLAG_GLOW);
    const kinds = [MobKind.ZOMBIE, MobKind.CREEPER, MobKind.SKELETON, MobKind.SLIME, MobKind.VILLAGER];
    for (let i = 0; i < 500; i++) {
      const goldenAngle = i * 2.3999632;
      const r = 3.2 + Math.sqrt((i + 0.5) / 500) * (arenaR - 5.0);
      const mx = ax + Math.cos(goldenAngle) * r;
      const mz = az + Math.sin(goldenAngle) * r;
      const kind = kinds[i % kinds.length];
      b.addMob(kind, mx, 0, mz, {
        scale: 0.95 + (i % 4) * 0.08,
        speed: 1.0 + (i % 5) * 0.25,
        patrolR: 3.5,
      });
    }
    targetPos = [ax, 2.5, az];
    epicCamPos = [0, 34, -8];
    epicCamLook = [ax, 12, az];
  } else {
    switch (meta.id) {
      case "bomb-01-cabin":
        b.addCottage(0, 0, -64, 2.1, VoxelMat.BRICK_RED, "cabin");
        b.addDestructibleWall(-12, 0, -64, 3, 3, 1.8, VoxelMat.WOOD, 2);
        b.addDestructibleWall(12, 0, -64, 3, 3, 1.8, VoxelMat.WOOD, 2);
        targetPos = [0, 5, -64];
        break;

      case "bomb-02-wrecking-walls":
        for (let w = 0; w < 5; w++) {
          const mat = w % 2 === 0 ? VoxelMat.BRICK_RED : VoxelMat.PLANKS;
          b.addDestructibleWall(0, 0, -48 - w * 11, 8, 5, 1.9, mat, 3, "wall-" + w);
        }
        targetPos = [0, 6, -68];
        break;

      case "bomb-03-domino-towers":
        for (let i = 0; i < 5; i++) {
          b.addTower(0, 0, -50 - i * 13, 3, 8 + i, 1.8, i % 2 === 0 ? VoxelMat.COBBLE : VoxelMat.PLANKS, VoxelMat.GOLD, true, "domino-" + i);
        }
        targetPos = [0, 8, -50];
        break;

      case "bomb-04-village-square":
        b.addCottage(-16, 0, -58, 1.7, VoxelMat.BRICK_RED);
        b.addCottage(16, 0, -58, 1.7, VoxelMat.BANNER_BLUE);
        b.addCottage(-14, 0, -80, 1.7, VoxelMat.BANNER_GOLD);
        b.addCottage(14, 0, -80, 1.7, VoxelMat.BRICK_RED);
        b.addTower(0, 0, -70, 4, 9, 1.8, VoxelMat.STONE, VoxelMat.GOLD, true, "steeple");
        for (let i = 0; i < 12; i++) b.addMob(MobKind.VILLAGER, -18 + i * 3.3, 0, -46);
        targetPos = [0, 8, -70];
        break;

      case "bomb-05-tnt-pyramid": {
        const tiers = 7;
        for (let t = 0; t < tiers; t++) {
          const w = (tiers - t) * 2 + 1;
          const bs = 1.9;
          const half = ((w - 1) * bs) * 0.5;
          for (let ix = 0; ix < w; ix++) {
            for (let iz = 0; iz < w; iz++) {
              const edge = ix === 0 || ix === w - 1 || iz === 0 || iz === w - 1;
              if (!edge && t < tiers - 2) continue;
              const isTnt = (ix + iz) % 2 === 0;
              b.add(-half + ix * bs, (t + 0.5) * bs, -74 - half + iz * bs, bs * 0.96, bs * 0.96, bs * 0.96, isTnt ? VoxelMat.TNT : VoxelMat.SANDSTONE, VOXEL_FLAG_DESTRUCTIBLE | (isTnt ? VOXEL_FLAG_TNT | VOXEL_FLAG_GLOW : 0), "pyr");
            }
          }
        }
        targetPos = [0, 8, -74];
        break;
      }

      case "bomb-06-wrecking-castle":
        b.addDestructibleWall(0, 0, -52, 10, 5, 1.9, VoxelMat.COBBLE, 3, "outer");
        b.addTower(-12, 0, -68, 4, 8, 1.8, VoxelMat.STONE, VoxelMat.BANNER_RED, true, "tower");
        b.addTower(12, 0, -68, 4, 8, 1.8, VoxelMat.STONE, VoxelMat.BANNER_RED, true, "tower");
        b.addDestructibleWall(0, 0, -68, 7, 6, 1.9, VoxelMat.STONE, 2, "mid");
        b.addTower(0, 0, -84, 5, 10, 1.9, VoxelMat.COBBLE, VoxelMat.GOLD, true, "keep");
        targetPos = [0, 8, -68];
        break;

      case "bomb-07-crystal-cavern":
        b.addCaveArch(0, 0, -62, 36, 22, VoxelMat.STONE_DARK);
        b.addCaveArch(0, 0, -86, 36, 24, VoxelMat.STONE_DARK);
        for (let i = -2; i <= 2; i++) {
          b.addTower(i * 9, 0, -74, 3, 7, 1.8, i % 2 === 0 ? VoxelMat.CRYSTAL_CYAN : VoxelMat.CRYSTAL_MAGENTA, VoxelMat.TNT, true, "crys");
        }
        targetPos = [0, 9, -74];
        break;

      case "bomb-08-waterfall-dam":
        b.addWaterfall(0, 0, -88, 28, 18);
        b.addDestructibleWall(0, 0, -68, 14, 7, 2.0, VoxelMat.STONE, 4, "dam");
        b.addTower(-16, 0, -68, 3, 8, 1.9, VoxelMat.STONE_DARK, VoxelMat.GOLD, true, "dam-l");
        b.addTower(16, 0, -68, 3, 8, 1.9, VoxelMat.STONE_DARK, VoxelMat.GOLD, true, "dam-r");
        targetPos = [0, 8, -68];
        break;

      case "bomb-09-sky-islands":
        for (let i = 0; i < 4; i++) {
          const ix = (i % 2 === 0 ? -1 : 1) * (i < 2 ? 12 : 6);
          const iy = 8 + i * 4.5;
          const iz = -56 - i * 14;
          b.add(ix, iy, iz, 13, 2.5, 13, VoxelMat.GRASS, VOXEL_FLAG_DESTRUCTIBLE);
          b.addTower(ix, iy + 1.2, iz, 3, 5, 1.7, VoxelMat.PLANKS, VoxelMat.GOLD, true, "sky-" + i);
        }
        targetPos = [-12, 13, -56];
        break;

      case "bomb-10-downtown":
        for (let r = 0; r < 2; r++) {
          for (let c = -1; c <= 1; c++) {
            b.addTower(c * 14, 0, -62 - r * 18, 4, 10 + ((c + r + 3) % 3) * 2, 1.8, (c + r) % 2 === 0 ? VoxelMat.STONE : VoxelMat.ICE, VoxelMat.GOLD, true, "sky");
          }
        }
        targetPos = [0, 12, -62];
        break;

      case "bomb-11-glacier-citadel":
        b.addTower(0, 0, -76, 5, 12, 1.9, VoxelMat.ICE, VoxelMat.CRYSTAL_CYAN, true, "spire");
        b.addTower(-15, 0, -66, 4, 9, 1.8, VoxelMat.SNOW, VoxelMat.ICE, true, "spire");
        b.addTower(15, 0, -66, 4, 9, 1.8, VoxelMat.SNOW, VoxelMat.ICE, true, "spire");
        b.addDestructibleWall(0, 0, -56, 10, 5, 1.8, VoxelMat.ICE, 3);
        targetPos = [0, 12, -76];
        break;

      case "bomb-12-cathedral":
        b.addTower(-12, 0, -68, 4, 12, 1.8, VoxelMat.STONE, VoxelMat.GOLD, true, "bell");
        b.addTower(12, 0, -68, 4, 12, 1.8, VoxelMat.STONE, VoxelMat.GOLD, true, "bell");
        b.addDestructibleWall(0, 0, -68, 7, 7, 1.9, VoxelMat.COBBLE, 3, "nave");
        b.addTower(0, 0, -84, 5, 10, 1.9, VoxelMat.STONE, VoxelMat.CRYSTAL_MAGENTA, true, "apse");
        targetPos = [0, 11, -68];
        break;

      case "bomb-13-obsidian-base":
        b.add(0, 0.08, -56, 58, 0.4, 10, VoxelMat.LAVA, VOXEL_FLAG_GLOW);
        b.addDestructibleWall(0, 0, -66, 11, 6, 1.9, VoxelMat.OBSIDIAN, 2, "bunker");
        b.addTower(-14, 0, -80, 4, 9, 1.9, VoxelMat.OBSIDIAN, VoxelMat.LAVA, true, "bunker");
        b.addTower(14, 0, -80, 4, 9, 1.9, VoxelMat.OBSIDIAN, VoxelMat.LAVA, true, "bunker");
        b.addTower(0, 0, -84, 5, 11, 1.9, VoxelMat.OBSIDIAN, VoxelMat.TNT, true, "core");
        targetPos = [0, 10, -76];
        break;

      case "bomb-14-wrecking-fortress":
        for (let w = 0; w < 9; w++) {
          const mat = w % 3 === 0 ? VoxelMat.COBBLE : w % 3 === 1 ? VoxelMat.BRICK_RED : VoxelMat.PLANKS;
          b.addDestructibleWall(0, 0, -44 - w * 8.5, 7, 5 + (w % 2), 1.85, mat, 3, "layer-" + w);
        }
        targetPos = [0, 7, -70];
        break;

      case "bomb-15-gunpowder-canyon":
        for (let i = 0; i < 60; i++) {
          const z = -42 - i * 1.1;
          const x = Math.sin(i * 0.25) * 14;
          b.add(x, 1.0, z, 1.8, 1.8, 1.8, VoxelMat.TNT, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_TNT | VOXEL_FLAG_GLOW, "fuse");
          b.add(x + 2.0, 1.0, z, 1.8, 1.8, 1.8, VoxelMat.TNT, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_TNT | VOXEL_FLAG_GLOW, "fuse");
          b.add(x, 2.8, z, 1.8, 1.8, 1.8, i % 3 === 0 ? VoxelMat.TNT_CORE : VoxelMat.TNT, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_TNT | VOXEL_FLAG_GLOW, "fuse");
          if (i % 2 === 0) {
            b.add(x - 2.0, 1.0, z, 1.8, 1.8, 1.8, VoxelMat.TNT, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_TNT | VOXEL_FLAG_GLOW, "fuse");
          }
        }
        b.addTower(0, 0, -108, 6, 10, 1.9, VoxelMat.SANDSTONE, VoxelMat.GOLD, true, "vault");
        targetPos = [0, 4, -50];
        epicCamPos = [0, 44, 16];
        epicCamLook = [0, 8, -80];
        break;

      case "bomb-16-colosseum":
      default: {
        const segs = 18;
        const r = 20;
        for (let i = 0; i < segs; i++) {
          const a = (i / segs) * Math.PI * 2;
          const cx = Math.cos(a) * r;
          const cz = -78 + Math.sin(a) * r;
          for (let y = 0; y < 5; y++) {
            const isTnt = y === 1 && i % 2 === 0;
            b.add(cx, 1.2 + y * 2.2, cz, 4.8, 2.1, 2.6, isTnt ? VoxelMat.TNT : VoxelMat.SANDSTONE, VOXEL_FLAG_DESTRUCTIBLE | (isTnt ? VOXEL_FLAG_TNT | VOXEL_FLAG_GLOW : 0), "col");
          }
        }
        b.addTower(0, 0, -78, 4, 8, 1.8, VoxelMat.GOLD, VoxelMat.TNT, true, "center");
        targetPos = [0, 9, -78];
        break;
      }
    }
  }

  return {
    mode: "bomb",
    stageId: meta.id,
    stageIndex: safeIdx,
    stageCount: BOMB_LEVELS.length,
    titleSv: meta.titleSv,
    titleEn: meta.titleEn,
    subtitleSv: meta.subtitleSv,
    subtitleEn: meta.subtitleEn,
    objectiveSv: meta.objectiveSv,
    objectiveEn: meta.objectiveEn,
    sunDir: [0.36, 0.84, 0.40],
    skyTopHex: isVolcano ? 0x2659b8 : isGlobe ? 0x1264d8 : 0x1878e6,
    skyHorizonHex: isVolcano ? 0xffb37a : isGlobe ? 0x99dcff : 0xa6e0ff,
    fogHex: isVolcano ? 0xf09c6e : 0x9cd8ff,
    groundHex: isIce ? 0xeaf4ff : isDesert ? 0xf2d16b : isVolcano ? 0x4b515c : 0x3eb836,
    waterLevel: -4,
    teePos: [0, 0.25, 0],
    targetPos,
    mechanic: meta.mechanic,
    epicCamPos,
    epicCamLook,
    parShots: meta.parShots,
    targetDestructionPct: meta.targetPct,
    voxels: b.voxels,
    mobs: b.mobs,
  };
}

