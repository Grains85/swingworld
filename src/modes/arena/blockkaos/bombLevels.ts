import {
  buildHeroColosseum,
  buildHeroCrystalCavern,
  buildHeroGiantTower,
  buildHeroGlacierCitadel,
  buildHeroGrandCathedral,
  buildHeroGreatPyramid,
  buildHeroHarbourFortress,
  buildHeroMarketSquare,
  buildHeroMedievalCastle,
  buildHeroMetropolisSkyline,
  buildHeroTropicalSkyline,
} from "./bombHeroTargets";
import type { VoxelChunkData } from "./voxelChunkMesher";
import { buildRemainingBombWorld, getBombWorldSky } from "./voxelWorldAll20";
// ============================================================================
// Blockkaos Bomb — 20 Escalating Voxel Demolition Levels
// Includes Johan's signature levels:
//   - Wrecking-Ball Rip-Through (Levels 2, 6, 14)
//   - 500 Mobs Blast Arena (Level 17)
//   - 500 TNT Globe Apocalypse (Level 18) with cinematic zoom-out!
// ============================================================================

import { VoxelBuilder } from "./builder";
import {
  buildLevel01AlpineClearing,
  buildLevel01TimberCabinTarget,
  buildLevel08GraniteGorgeWorld,
  buildLevel08DamTarget,
  buildLevel13VolcanicCalderaWorld,
  buildLevel13ObsidianBaseTarget,
} from "./voxelWorld";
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
  { id: "bomb-19-windmill", level: 17, titleSv: "Jätteväderkvarnen", titleEn: "Giant Voxel Windmill", subtitleSv: "Nivå 17 · Kvarnsprängning", subtitleEn: "Level 17 · Windmill Blast", objectiveSv: "Spräng den stora väderkvarnen med de fyra vingarna!", objectiveEn: "Blow up the giant windmill and its four sails!", mechanic: "standard", parShots: 3, targetPct: 45 },
  { id: "bomb-20-pirate-ship", level: 18, titleSv: "Piratskeppet", titleEn: "Pirate Galleon", subtitleSv: "Nivå 18 · Skeppsbrott", subtitleEn: "Level 18 · Shipwreck", objectiveSv: "Sänk piratskeppet med segel, master och kanoner!", objectiveEn: "Sink the pirate galleon with its sails, masts & cannons!", mechanic: "standard", parShots: 3, targetPct: 45 },
  { id: "bomb-17-500-mobs", level: 19, titleSv: "500 Mobs-Arenan!", titleEn: "500 Mobs Blast Arena!", subtitleSv: "Nivå 19 · Signaturnivå!", subtitleEn: "Level 19 · Signature Blast!", objectiveSv: "Slå bollen mitt i arenan — den laddar upp och skickar 500 mobs upp i luften!", objectiveEn: "Land the ball in the arena — it charges up & blasts all 500 mobs sky-high!", mechanic: "mobs-blast-500", parShots: 1, targetPct: 60 },
  { id: "bomb-18-500-tnt-globe", level: 20, titleSv: "500 TNT-Planeten!", titleEn: "500 TNT Globe Apocalypse!", subtitleSv: "Nivå 20 · Final-Apokalyps!", subtitleEn: "Level 20 · Final Apocalypse!", objectiveSv: "Träffa planeten full med 500 TNT — kameran zoomar ut när hela klotet sprängs!", objectiveEn: "Strike the 500-TNT voxel planet — camera zooms out for total detonation!", mechanic: "tnt-globe-500", parShots: 1, targetPct: 65 },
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

  const skyPreset = getBombWorldSky(meta.id);
  const worldBuilt = true;
  const biome = skyPreset.biome;
  let terrainChunks: VoxelChunkData[] | undefined;

  if (meta.id === "bomb-01-cabin") {
    terrainChunks = buildLevel01AlpineClearing(b);
  } else if (meta.id === "bomb-08-waterfall-dam") {
    terrainChunks = buildLevel08GraniteGorgeWorld(b);
  } else if (meta.id === "bomb-13-obsidian-base") {
    terrainChunks = buildLevel13VolcanicCalderaWorld(b);
  } else {
    terrainChunks = buildRemainingBombWorld(meta.id, b);
  }

  const bombContentStart = b.voxels.length;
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
    // GRAND MULTI-TIER FESTIVAL COLOSSEUM STADIUM — fills 65%+ of the frame at az=-56!
    const ax = 0;
    const az = -56;
    const arenaR = 29;
    const segs = 30;
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      if (Math.sin(a) > 0.52) continue;
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      const wx = ax + cosA * arenaR;
      const wz = az + sinA * arenaR;
      const innerX = ax + cosA * (arenaR - 3.6);
      const innerZ = az + sinA * (arenaR - 3.6);

      // Stepped inner seating terraces (warm limestone tiers)
      b.add(innerX, 1.1, innerZ, 5.8, 2.2, 5.8, VoxelMat.SANDSTONE, VOXEL_FLAG_DESTRUCTIBLE, "stadium-tier1");
      b.add(ax + cosA * (arenaR - 1.6), 3.3, az + sinA * (arenaR - 1.6), 5.6, 2.4, 5.6, VoxelMat.GRANITE_LIGHT, VOXEL_FLAG_DESTRUCTIBLE, "stadium-tier2");

      // Lower & Upper Colosseum arched piers + cornice trims
      const isPier = i % 2 === 0;
      const pierMat = isPier ? VoxelMat.SANDSTONE : VoxelMat.GRANITE_LIGHT;
      b.add(wx, 5.5, wz, 5.2, 11.0, 4.4, pierMat, VOXEL_FLAG_DESTRUCTIBLE, "stadium-wall");
      if (isPier) {
        b.add(wx, 13.5, wz, 4.8, 5.2, 4.0, VoxelMat.SANDSTONE, VOXEL_FLAG_DESTRUCTIBLE, "stadium-arch");
      } else {
        b.add(wx, 15.2, wz, 5.4, 1.9, 4.2, VoxelMat.SANDSTONE_WARM, VOXEL_FLAG_DESTRUCTIBLE, "stadium-lintel");
      }
      b.add(wx, 16.8, wz, 5.8, 1.3, 4.8, VoxelMat.GRANITE_LIGHT, VOXEL_FLAG_DESTRUCTIBLE, "stadium-cornice");
      const awningMat = i % 3 === 0 ? VoxelMat.BANNER_RED : i % 3 === 1 ? VoxelMat.BANNER_BLUE : VoxelMat.GOLD;
      b.add(ax + cosA * (arenaR - 1.8), 18.1, az + sinA * (arenaR - 1.8), 5.4, 1.1, 4.6, awningMat, VOXEL_FLAG_DESTRUCTIBLE, "stadium-awning");

      if (i % 3 === 0) {
        b.add(wx, 20.6, wz, 1.3, 4.8, 1.3, VoxelMat.TIMBER_DARK, VOXEL_FLAG_DESTRUCTIBLE, "stadium-pole");
        b.add(wx, 23.2, wz, 2.2, 2.2, 2.2, i % 6 === 0 ? VoxelMat.WINDOW_GLOW : VoxelMat.GOLD, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_GLOW, "stadium-torch");
      }
    }

    // GRAND CENTRAL ROYAL BOX / TRIUMPHAL ARCH at back of Colosseum
    for (const sx of [-7.5, 7.5]) {
      b.add(ax + sx, 11.5, az - arenaR - 1.0, 4.8, 23.0, 5.2, VoxelMat.SANDSTONE, VOXEL_FLAG_DESTRUCTIBLE, "royal-tower");
      b.add(ax + sx, 24.0, az - arenaR - 1.0, 5.6, 2.2, 5.8, VoxelMat.GOLD, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_GLOW, "royal-crown");
      b.add(ax + sx, 26.5, az - arenaR - 1.0, 2.4, 3.0, 2.4, VoxelMat.BANNER_RED, VOXEL_FLAG_DESTRUCTIBLE, "royal-spire");
    }
    b.add(ax, 19.5, az - arenaR - 1.0, 19.5, 3.6, 5.6, VoxelMat.GOLD, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_GLOW, "royal-arch");
    b.add(ax, 23.2, az - arenaR - 1.0, 8.5, 4.2, 3.4, VoxelMat.BANNER_RED, VOXEL_FLAG_DESTRUCTIBLE, "royal-crest");

    // Flanking grand entrance towers wide at x=±24
    for (const sx of [-24, 24]) {
      b.add(sx, 9.5, az + 17.5, 5.2, 19.0, 5.2, VoxelMat.SANDSTONE, VOXEL_FLAG_DESTRUCTIBLE, "gate-tower");
      b.add(sx, 20.2, az + 17.5, 6.0, 2.0, 6.0, VoxelMat.SANDSTONE_WARM, VOXEL_FLAG_DESTRUCTIBLE, "gate-cap");
      b.add(sx, 22.4, az + 17.5, 2.6, 2.6, 2.6, VoxelMat.WINDOW_GLOW, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_GLOW, "gate-lamp");
    }

    // Glowing central bullseye arena dais + concentric TNT celebration rings
    b.add(ax, 0.35, az, 15, 0.7, 15, VoxelMat.TARGET_RED, VOXEL_FLAG_GLOW);
    b.add(ax, 0.55, az, 8, 0.6, 8, VoxelMat.GOLD, VOXEL_FLAG_GLOW);
    for (let k = 0; k < 8; k++) {
      const ka = (k / 8) * Math.PI * 2;
      if (Math.sin(ka) < 0.35) b.add(ax + Math.cos(ka) * 22, 1.4, az + Math.sin(ka) * 22, 1.8, 2.2, 1.8, VoxelMat.GOLD, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_GLOW, "arena-brazier");
    }

    const kinds = [MobKind.ZOMBIE, MobKind.CREEPER, MobKind.SKELETON, MobKind.SLIME, MobKind.VILLAGER];
    for (let i = 0; i < 500; i++) {
      const goldenAngle = i * 2.3999632;
      const r = 2.2 + Math.sqrt((i + 0.5) / 500) * (arenaR - 6.0);
      const mx = ax + Math.cos(goldenAngle) * r;
      const mz = az + Math.sin(goldenAngle) * r;
      const my = r > 18.5 && Math.sin(goldenAngle) < 0.45 ? 2.2 : 0;
      const kind = kinds[i % kinds.length]!;
      b.addMob(kind, mx, my, mz, {
        scale: 1.05 + (i % 4) * 0.09,
        speed: 1.0 + (i % 5) * 0.25,
        patrolR: 3.0,
      });
    }
    targetPos = [ax, 2.5, az];
    epicCamPos = [0, 34, -8];
    epicCamLook = [ax, 12, az];
  } else {
    switch (meta.id) {
      case "bomb-01-cabin":
        targetPos = buildLevel01TimberCabinTarget(b);
        break;

      case "bomb-02-wrecking-walls":
        targetPos = buildHeroHarbourFortress(b);
        break;

      case "bomb-03-domino-towers":
        targetPos = buildHeroTropicalSkyline(b);
        break;

      case "bomb-04-village-square":
        targetPos = buildHeroMarketSquare(b);
        break;

      case "bomb-05-tnt-pyramid":
        targetPos = buildHeroGreatPyramid(b);
        break;

      case "bomb-06-wrecking-castle":
        targetPos = buildHeroMedievalCastle(b);
        break;

      case "bomb-07-crystal-cavern":
        targetPos = buildHeroCrystalCavern(b);
        break;

      case "bomb-08-waterfall-dam":
        targetPos = buildLevel08DamTarget(b);
        break;

      case "bomb-09-sky-islands":
        for (let i = 0; i < 4; i++) {
          const ix = (i % 2 === 0 ? -1 : 1) * (i < 2 ? 14 : 7);
          const iy = 3.5 + i * 3.2;
          const iz = -54 - i * 15;
          // Multi-tier floating emerald island with stepped rocky underside
          b.add(ix, iy, iz, 17, 2.8, 17, VoxelMat.GRASS, VOXEL_FLAG_DESTRUCTIBLE, "sky-" + i);
          b.add(ix, iy - 2.6, iz, 12, 2.8, 12, VoxelMat.COBBLE, VOXEL_FLAG_DESTRUCTIBLE, "sky-" + i);
          b.add(ix, iy - 5.2, iz, 7, 2.8, 7, VoxelMat.STONE_DARK, VOXEL_FLAG_DESTRUCTIBLE, "sky-" + i);
          // Stepped Golden Sun Temple shrine with arched portal & golden roof crown!
          b.add(ix, iy + 2.2, iz, 10, 1.6, 10, VoxelMat.SANDSTONE, VOXEL_FLAG_DESTRUCTIBLE, "sky-" + i);
          for (const [px, pz] of [[-3.4, -3.4], [3.4, -3.4], [-3.4, 3.4], [3.4, 3.4]] as const) {
            b.add(ix + px, iy + 6.0, iz + pz, 1.8, 6.2, 1.8, VoxelMat.SANDSTONE, VOXEL_FLAG_DESTRUCTIBLE, "sky-" + i);
          }
          b.add(ix, iy + 5.0, iz, 2.4, 2.4, 2.4, VoxelMat.TNT_CORE, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_TNT | VOXEL_FLAG_GLOW, "sky-" + i);
          b.add(ix, iy + 9.6, iz, 11, 1.6, 11, VoxelMat.GOLD, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_GLOW, "sky-" + i);
          b.add(ix, iy + 11.4, iz, 6.5, 1.8, 6.5, VoxelMat.BANNER_GOLD, VOXEL_FLAG_DESTRUCTIBLE, "sky-" + i);
        }
        // Glowing TNT fuse bridges linking island i to island i+1 (chain reaction across the sky).
        for (let i = 0; i < 3; i++) {
          const ax = (i % 2 === 0 ? -1 : 1) * (i < 2 ? 12 : 6);
          const ay = 3.5 + i * 3.2;
          const az = -54 - i * 15;
          const j = i + 1;
          const bx = (j % 2 === 0 ? -1 : 1) * (j < 2 ? 14 : 7);
          const by = 3.5 + j * 3.2;
          const bz = -54 - j * 15;
          const steps = 5;
          for (let k = 1; k < steps; k++) {
            const t = k / steps;
            b.add(ax + (bx - ax) * t, ay + (by - ay) * t + 0.4, az + (bz - az) * t, 1.7, 1.7, 1.7, k % 2 === 0 ? VoxelMat.TNT_CORE : VoxelMat.TNT, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_TNT | VOXEL_FLAG_GLOW, "sky-fuse");
          }
        }
        targetPos = [-12, 13, -56];
        break;

      case "bomb-10-downtown":
        targetPos = buildHeroMetropolisSkyline(b);
        break;

      case "bomb-11-glacier-citadel":
        targetPos = buildHeroGlacierCitadel(b);
        break;

      case "bomb-12-cathedral":
        targetPos = buildHeroGrandCathedral(b);
        break;

      case "bomb-13-obsidian-base":
        targetPos = buildLevel13ObsidianBaseTarget(b);
        break;

      case "bomb-14-wrecking-fortress":
        targetPos = buildHeroGiantTower(b);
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

      case "bomb-19-windmill": {
        const D = VOXEL_FLAG_DESTRUCTIBLE;
        const cz = -70;
        // Stone windmill tower, slightly tapering, with a red cap
        for (let y = 0; y < 9; y++) {
          const w = y < 4 ? 5 : y < 7 ? 4 : 3;
          const half = ((w - 1) * 1.9) * 0.5;
          for (let ix = 0; ix < w; ix++) for (let iz = 0; iz < w; iz++) {
            if (!(ix === 0 || ix === w - 1 || iz === 0 || iz === w - 1)) continue;
            b.add(-half + ix * 1.9, 0.95 + y * 1.9, cz - half + iz * 1.9, 1.86, 1.86, 1.86, y % 3 === 2 ? VoxelMat.COBBLE : VoxelMat.STONE, D, "mill");
          }
        }
        b.add(0, 0.95 + 9 * 1.9, cz, 7.2, 1.8, 7.2, VoxelMat.BRICK_RED, D, "mill");
        b.add(0, 0.95 + 10 * 1.9, cz, 4.2, 1.6, 4.2, VoxelMat.BRICK_RED, D, "mill");
        // Door + TNT heart
        b.add(0, 2.2, cz + 4.9, 2.2, 3.6, 0.6, VoxelMat.WOOD, D, "mill");
        b.add(0, 4.0, cz, 2.0, 2.0, 2.0, VoxelMat.TNT, D | VOXEL_FLAG_TNT | VOXEL_FLAG_GLOW, "mill");
        b.add(0, 9.0, cz, 2.0, 2.0, 2.0, VoxelMat.TNT, D | VOXEL_FLAG_TNT | VOXEL_FLAG_GLOW, "mill");
        // Four sails in an X on the front face, hub at y = 13
        const hubY = 13;
        const front = cz + 6.2;
        b.add(0, hubY, front, 2.4, 2.4, 1.6, VoxelMat.WOOD, D, "sail");
        for (let k = 0; k < 4; k++) {
          const a = Math.PI / 4 + (k * Math.PI) / 2;
          for (let d = 1; d <= 7; d++) {
            const sx = Math.cos(a) * d * 1.9;
            const sy = hubY + Math.sin(a) * d * 1.9;
            if (sy < 1.0) continue;
            b.add(sx, sy, front, 1.3, 1.3, 1.0, VoxelMat.WOOD, D, "sail");
            // cloth panel on one side of each spar
            const px = sx + Math.cos(a + Math.PI / 2) * 1.5;
            const py = sy + Math.sin(a + Math.PI / 2) * 1.5;
            if (py < 1.0) continue;
            b.add(px, py, front, 1.6, 1.6, 0.7, k % 2 === 0 ? VoxelMat.TARGET_WHITE : VoxelMat.BANNER_GOLD, D, "sail");
          }
        }
        // Grain sacks beside the mill
        for (const sx of [-11, -14, 11, 14]) b.add(sx, 1.2, cz + 4, 2.2, 2.4, 2.2, VoxelMat.SANDSTONE, D, "sack");
        targetPos = [0, 12, cz];
        break;
      }

      case "bomb-20-pirate-ship": {
        const D = VOXEL_FLAG_DESTRUCTIBLE;
        const cz = -72;
        // Sea under the ship
        b.add(0, 0.05, cz, 70, 0.3, 34, VoxelMat.WATER, VOXEL_FLAG_GLOW);
        // Hull: rows along X, narrowing toward the bow (+x) and stern, sides rise
        for (let ix = -8; ix <= 8; ix++) {
          const x = ix * 2.2;
          const taper = Math.abs(ix) >= 7 ? 2 : Math.abs(ix) >= 5 ? 3 : 4;
          for (let iz = -taper; iz <= taper; iz++) {
            const z = cz + iz * 2.0;
            const side = Math.abs(iz) === taper || Math.abs(ix) === 8;
            b.add(x, 1.0, z, 2.1, 1.8, 1.9, VoxelMat.WOOD, D, "hull");
            if (side) {
              b.add(x, 2.9, z, 2.1, 1.8, 1.9, ix % 3 === 0 ? VoxelMat.BRICK_RED : VoxelMat.WOOD, D, "hull");
              b.add(x, 4.7, z, 2.1, 1.8, 1.9, VoxelMat.WOOD, D, "hull");
            } else {
              b.add(x, 2.6, z, 2.1, 1.2, 1.9, VoxelMat.PLANKS, D, "deck");
            }
          }
        }
        // Stern castle
        for (let y = 0; y < 2; y++) for (let iz = -2; iz <= 2; iz++) b.add(-15.5, 6.4 + y * 1.9, cz + iz * 2.0, 4.2, 1.8, 1.9, VoxelMat.WOOD, D, "stern");
        // Two masts with sails and a skull flag
        for (const [mx, mh] of [[-5, 20], [7, 17]] as Array<[number, number]>) {
          for (let y = 3; y < mh; y += 1.8) b.add(mx, y + 3.2, cz, 1.2, 1.8, 1.2, VoxelMat.WOOD, D, "mast");
          const sailW = mx < 0 ? 7 : 6;
          for (let r = 0; r < 4; r++) for (let c = -sailW; c <= sailW; c++) {
            if (c === 0) continue;
            b.add(mx + c * 1.5, mh - 1.5 - r * 1.7, cz + 0.9, 1.45, 1.6, 0.5, (r + c) % 5 === 0 ? VoxelMat.BANNER_RED : VoxelMat.TARGET_WHITE, D, "sail");
          }
        }
        b.add(-5, 24.5, cz, 0.5, 2.2, 0.5, VoxelMat.WOOD, D, "mast");
        b.add(-2.6, 24.8, cz, 4.2, 2.4, 0.4, VoxelMat.METAL_DARK, D | VOXEL_FLAG_GLOW, "flag");
        // TNT cargo on deck
        for (const tx of [-10, 0, 2, 12]) b.add(tx, 4.1, cz, 1.8, 1.8, 1.8, VoxelMat.TNT, D | VOXEL_FLAG_TNT | VOXEL_FLAG_GLOW, "cargo");
        targetPos = [-5, 12, cz];
        break;
      }

      case "bomb-16-colosseum":
      default:
        targetPos = buildHeroColosseum(b);
        break;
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
    skyTopHex: skyPreset.skyTopHex,
    skyHorizonHex: skyPreset.skyHorizonHex,
    fogHex: skyPreset.fogHex,
    groundHex: isIce ? 0xeaf4ff : isDesert ? 0xf2d16b : isVolcano ? 0x4b515c : 0x3eb836,
    waterLevel: -4,
    teePos: [0, 0.25, 0],
    targetPos,
    mechanic: meta.mechanic,
    epicCamPos,
    epicCamLook,
    parShots: meta.parShots,
    targetDestructionPct: meta.targetPct,
    bombContentStart,
    worldBuilt,
    biome,
    voxels: b.voxels,
    terrainChunks,
    mobs: b.mobs,
  };
}

