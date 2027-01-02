// ============================================================================
// Blockkaos Trilogy — Shared Procedural Voxel Architecture Builder
// Crafts rich, saturated, projector-popping voxel mountains, caves, bridges,
// waterfalls, castles, villages, pyramids, TNT globes, banners & mob swarms.
// ============================================================================

import {
  MobKind,
  VOXEL_FLAG_TREE,
  VOXEL_FLAG_BANNER,
  VOXEL_FLAG_BOSS,
  VOXEL_FLAG_DESTRUCTIBLE,
  VOXEL_FLAG_GLOW,
  VOXEL_FLAG_TARGET,
  VOXEL_FLAG_TNT,
  VoxelMat,
  type MobKindId,
  type VoxelBlock,
  type VoxelMatId,
  type VoxelMob,
} from "./palette";

export class VoxelBuilder {
  readonly voxels: VoxelBlock[] = [];
  readonly mobs: VoxelMob[] = [];
  private nextMobId = 1;

  /** Seeded deterministic PRNG for crisp reproducible worlds. */
  private seed: number;
  constructor(seed = 1337) {
    this.seed = seed >>> 0;
  }

  rand(): number {
    let x = this.seed;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.seed = x >>> 0;
    return (this.seed & 0xffffff) / 0x1000000;
  }

  add(
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    mat: VoxelMatId,
    flags = 0,
    tag?: string,
    hp = 1,
  ): void {
    this.voxels.push({ x, y, z, sx, sy, sz, mat, flags, alive: true, tag, hp });
  }

  /** Add a solid base ground pad + crisp tee platform at (0, 0, 0). */
  addGroundAndTee(
    widthM: number,
    depthM: number,
    groundMat: VoxelMatId = VoxelMat.GRASS,
    subMat: VoxelMatId = VoxelMat.DIRT,
    teeZ = 0,
  ): void {
    const centerZ = teeZ - depthM * 0.44;
    // Deep base slab (non-destructible floor)
    this.add(0, -3.5, centerZ, widthM, 5.0, depthM, subMat, 0);
    // Crisp checkered/striped voxel grass turf slabs
    const stripeCount = Math.min(20, Math.max(8, Math.round(depthM / 18)));
    const stripeD = depthM / stripeCount;
    for (let i = 0; i < stripeCount; i++) {
      const z = teeZ + depthM * 0.06 - (i + 0.5) * stripeD;
      const mat =
        groundMat === VoxelMat.GRASS && i % 2 === 1
          ? VoxelMat.GRASS_BRIGHT
          : groundMat;
      this.add(0, -0.5, z, widthM, 1.0, stripeD + 0.05, mat, 0);
    }
    this.addTee(teeZ);
  }

  addTee(teeZ = 0): void {
    // Crisp tee box mat + golden corner markers
    this.add(0, 0.08, teeZ, 7.0, 0.22, 5.0, VoxelMat.GRASS_BRIGHT, 0);
    this.add(0, 0.04, teeZ, 7.6, 0.16, 5.6, VoxelMat.PLANKS, 0);
    this.add(-3.2, 0.4, teeZ - 2.1, 0.5, 0.5, 0.5, VoxelMat.GOLD, VOXEL_FLAG_GLOW);
    this.add(3.2, 0.4, teeZ - 2.1, 0.5, 0.5, 0.5, VoxelMat.GOLD, VOXEL_FLAG_GLOW);
  }

  /** Stepped voxel mountain range framing the horizon (dramatic elevation!). */
  addMountainBackdrop(
    centerZ: number,
    spanX: number,
    peakCount: number,
    rockMat: VoxelMatId = VoxelMat.STONE,
    capMat: VoxelMatId = VoxelMat.SNOW,
    minH = 26,
    maxH = 62,
  ): void {
    for (let i = 0; i < peakCount; i++) {
      const t = peakCount === 1 ? 0.5 : i / (peakCount - 1);
      const px = (t - 0.5) * spanX + (this.rand() - 0.5) * 18;
      const pz = centerZ - (this.rand() * 26);
      const h = minH + this.rand() * (maxH - minH);
      const baseW = 24 + this.rand() * 24;
      const tiers = 5;
      for (let tier = 0; tier < tiers; tier++) {
        const frac = tier / tiers;
        const w = baseW * (1 - frac * 0.76);
        const th = h / tiers;
        const y = tier * th + th * 0.5;
        const mat = tier >= tiers - 1 ? capMat : tier === 0 ? VoxelMat.STONE_DARK : rockMat;
        this.add(px, y, pz, w, th + 0.2, w * 0.85, mat, 0);
      }
    }
  }

  /** Separate trunk sections and stepped, breakable crown tiles. */
  addTree(x: number, y: number, z: number, height = 8, leafMat: VoxelMatId = VoxelMat.LEAVES, shape: "pine" | "broad" | "palm" = "broad"): void {
    const pine = shape === "pine", palm = shape === "palm";
    const h = height * (pine ? .34 : palm ? .78 : .49);
    const n = Math.ceil(h / 1.65);
    const bark = leafMat === VoxelMat.BIRCH_LEAF ? VoxelMat.BIRCH_BARK : VoxelMat.WOOD;
    for (let i = 0; i < n; i++)
      this.add(x, y + (i + .5) * h/n, z, 1.2, h/n, 1.2, bark, VOXEL_FLAG_TREE, "tree");
    const layers = pine ? 5 : 3;
    const dy = (height - h) / layers;
    for (let j = 0; j < layers; j++) {
      const w = Math.min(8, height * .64) * (pine ? 1 - .2*j : palm ? [1,.75,.32][j] : [.88,1,.58][j]);
      const cells = w > 3 ? 3 : 1;
      const mat = pine ? j < 1 ? VoxelMat.PINE_DARK : j < 3 ? VoxelMat.PINE_MID : VoxelMat.PINE_TIP : leafMat;
      for (let xi = 0; xi < cells; xi++) for (let zi = 0; zi < cells; zi++) {
        const a = xi - (cells-1)/2, c = zi - (cells-1)/2;
        if (a && c && (palm || (j % 2 === 0 && a*c > 0))) continue;
        this.add(x+a*w/cells, y+h+(j+.5)*dy, z+c*w/cells, w/cells, dy, w/cells, mat, VOXEL_FLAG_TREE, "tree");
      }
    }
  }

  /** Destructible voxel wall with optional TNT core blocks. */
  addDestructibleWall(
    cx: number,
    baseY: number,
    cz: number,
    cols: number,
    rows: number,
    blockSize: number,
    wallMat: VoxelMatId,
    tntEvery = 0,
    tag?: string,
  ): void {
    const startX = cx - ((cols - 1) * blockSize) * 0.5;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const isTnt = tntEvery > 0 && r > 0 && r < rows - 1 && (c + r * 3) % tntEvery === 0;
        const mat = isTnt ? VoxelMat.TNT : wallMat;
        const flags = VOXEL_FLAG_DESTRUCTIBLE | (isTnt ? VOXEL_FLAG_TNT | VOXEL_FLAG_GLOW : 0);
        this.add(
          startX + c * blockSize,
          baseY + (r + 0.5) * blockSize,
          cz,
          blockSize * 0.98,
          blockSize * 0.98,
          blockSize * 0.98,
          mat,
          flags,
          tag,
        );
      }
    }
  }

  /** Hollow destructible voxel tower with battlements & optional TNT heart. */
  addTower(
    cx: number,
    baseY: number,
    cz: number,
    widthBlocks: number,
    heightBlocks: number,
    blockSize: number,
    wallMat: VoxelMatId,
    accentMat: VoxelMatId = VoxelMat.GOLD,
    hasTntCore = true,
    tag?: string,
  ): void {
    const half = ((widthBlocks - 1) * blockSize) * 0.5;
    for (let y = 0; y < heightBlocks; y++) {
      const py = baseY + (y + 0.5) * blockSize;
      for (let ix = 0; ix < widthBlocks; ix++) {
        for (let iz = 0; iz < widthBlocks; iz++) {
          const edge = ix === 0 || ix === widthBlocks - 1 || iz === 0 || iz === widthBlocks - 1;
          if (!edge) continue;
          // Battlement crenels on top row
          if (y === heightBlocks - 1 && (ix + iz) % 2 === 1) continue;
          const isAccent = y === heightBlocks - 2 && (ix === 0 || ix === widthBlocks - 1) && (iz === 0 || iz === widthBlocks - 1);
          this.add(
            cx - half + ix * blockSize,
            py,
            cz - half + iz * blockSize,
            blockSize * 0.98,
            blockSize * 0.98,
            blockSize * 0.98,
            isAccent ? accentMat : wallMat,
            VOXEL_FLAG_DESTRUCTIBLE | (isAccent ? VOXEL_FLAG_TARGET : 0),
            tag,
          );
        }
      }
    }
    if (hasTntCore) {
      const coreCount = Math.max(2, Math.floor(heightBlocks * 0.45));
      for (let k = 0; k < coreCount; k++) {
        this.add(
          cx,
          baseY + (1.5 + k * 1.6) * blockSize,
          cz,
          blockSize * 1.05,
          blockSize * 1.05,
          blockSize * 1.05,
          VoxelMat.TNT,
          VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_TNT | VOXEL_FLAG_GLOW,
          tag,
        );
      }
    }
  }

  /** Voxel village cottage with pitched roof & glowing gold window. */
  addCottage(cx: number, baseY: number, cz: number, blockSize = 1.6, roofMat: VoxelMatId = VoxelMat.BRICK_RED, tag?: string): void {
    const w = 4;
    const h = 3;
    const half = ((w - 1) * blockSize) * 0.5;
    for (let y = 0; y < h; y++) {
      for (let ix = 0; ix < w; ix++) {
        for (let iz = 0; iz < w; iz++) {
          const edge = ix === 0 || ix === w - 1 || iz === 0 || iz === w - 1;
          if (!edge) continue;
          // Front door cutout
          if (iz === w - 1 && y < 2 && ix === 1) continue;
          const isWin = y === 1 && ((iz === w - 1 && ix === 2) || (ix === 0 && iz === 1));
          this.add(
            cx - half + ix * blockSize,
            baseY + (y + 0.5) * blockSize,
            cz - half + iz * blockSize,
            blockSize * 0.98,
            blockSize * 0.98,
            blockSize * 0.98,
            isWin ? VoxelMat.GOLD : (ix === 0 || ix === w - 1) && (iz === 0 || iz === w - 1) ? VoxelMat.WOOD : VoxelMat.PLANKS,
            VOXEL_FLAG_DESTRUCTIBLE | (isWin ? VOXEL_FLAG_GLOW : 0),
            tag,
          );
        }
      }
    }
    // Pitched voxel roof
    this.add(cx, baseY + (h + 0.4) * blockSize, cz, (w + 0.6) * blockSize, blockSize * 0.9, (w + 0.6) * blockSize, roofMat, VOXEL_FLAG_DESTRUCTIBLE, tag);
    this.add(cx, baseY + (h + 1.2) * blockSize, cz, (w - 1.0) * blockSize, blockSize * 0.9, (w - 1.0) * blockSize, roofMat, VOXEL_FLAG_DESTRUCTIBLE, tag);
    // TNT surprise inside cottage
    this.add(cx, baseY + blockSize * 0.7, cz, blockSize, blockSize, blockSize, VoxelMat.TNT, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_TNT | VOXEL_FLAG_GLOW, tag);
  }

  /** Voxel bridge spanning a river or lava canyon. */
  addBridge(
    cx: number,
    baseY: number,
    cz: number,
    spanX: number,
    depthZ: number,
    deckMat: VoxelMatId = VoxelMat.COBBLE,
    fluidMat: VoxelMatId | null = VoxelMat.WATER,
    tag?: string,
  ): void {
    // River/lava below
    if (fluidMat !== null) this.add(cx, baseY - 0.15, cz, spanX + 34, 0.5, depthZ + 12, fluidMat, fluidMat === VoxelMat.LAVA ? VOXEL_FLAG_GLOW : 0);
    // Bridge deck blocks (destructible!)
    const segs = Math.max(6, Math.round(spanX / 2.2));
    const segW = spanX / segs;
    for (let i = 0; i < segs; i++) {
      const px = cx - spanX * 0.5 + (i + 0.5) * segW;
      const arch = Math.sin((i / (segs - 1)) * Math.PI) * 2.8;
      this.add(px, baseY + 1.5 + arch, cz, segW * 0.96, 1.3, depthZ, deckMat, VOXEL_FLAG_DESTRUCTIBLE, tag);
      // Railings
      if (i % 2 === 0) {
        this.add(px, baseY + 2.8 + arch, cz + depthZ * 0.45, 0.9, 1.4, 0.9, VoxelMat.WOOD, VOXEL_FLAG_DESTRUCTIBLE, tag);
        this.add(px, baseY + 2.8 + arch, cz - depthZ * 0.45, 0.9, 1.4, 0.9, VoxelMat.WOOD, VOXEL_FLAG_DESTRUCTIBLE, tag);
      }
      if (i === Math.floor(segs / 2)) {
        this.add(px, baseY + 3.0 + arch, cz, 1.8, 1.8, 1.8, VoxelMat.TNT, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_TNT | VOXEL_FLAG_GLOW, tag);
      }
    }
    // Stone piers
    this.add(cx - spanX * 0.32, baseY + 1.2, cz, 2.4, 4.0, depthZ + 1.0, VoxelMat.STONE_DARK, VOXEL_FLAG_DESTRUCTIBLE, tag);
    this.add(cx + spanX * 0.32, baseY + 1.2, cz, 2.4, 4.0, depthZ + 1.0, VoxelMat.STONE_DARK, VOXEL_FLAG_DESTRUCTIBLE, tag);
  }

  /** Dramatic voxel waterfall tumbling down a cliff into a glowing pool. */
  addWaterfall(cx: number, baseY: number, cz: number, height = 24, width = 8): void {
    // Cliff backdrop
    this.add(cx, baseY + height * 0.5, cz - 4.5, width + 16, height, 8, VoxelMat.STONE_DARK, 0);
    this.add(cx - width * 0.85, baseY + height * 0.55, cz - 2.0, 6, height + 3, 6, VoxelMat.STONE, 0);
    this.add(cx + width * 0.85, baseY + height * 0.55, cz - 2.0, 6, height + 3, 6, VoxelMat.STONE, 0);
    // Cascading water columns
    const steps = 6;
    for (let s = 0; s < steps; s++) {
      const y = baseY + (s + 0.5) * (height / steps);
      this.add(cx, y, cz + (s % 2 === 0 ? 0.3 : -0.1), width, height / steps + 0.4, 1.8, VoxelMat.WATER, VOXEL_FLAG_GLOW);
    }
    // White foam & splash pool
    this.add(cx, baseY + 0.6, cz + 1.8, width + 2.5, 1.2, 3.2, VoxelMat.SNOW, VOXEL_FLAG_GLOW);
    this.add(cx, baseY + 0.05, cz + 6.5, width + 10, 0.4, 12, VoxelMat.WATER, VOXEL_FLAG_GLOW);
  }

  /** Cave entrance arch with stalactites & glowing crystals. */
  addCaveArch(cx: number, baseY: number, cz: number, width = 26, height = 18, rockMat: VoxelMatId = VoxelMat.STONE_DARK): void {
    const pillarW = 6;
    this.add(cx - width * 0.5, baseY + height * 0.5, cz, pillarW, height, 10, rockMat, 0);
    this.add(cx + width * 0.5, baseY + height * 0.5, cz, pillarW, height, 10, rockMat, 0);
    this.add(cx, baseY + height + 3, cz, width + pillarW * 1.4, 7, 12, rockMat, 0);
    this.add(cx, baseY + height + 8, cz - 2, width * 0.8, 6, 10, VoxelMat.STONE, 0);
    // Glowing cave crystals hanging inside arch
    for (let i = -2; i <= 2; i++) {
      const mat = i % 2 === 0 ? VoxelMat.CRYSTAL_CYAN : VoxelMat.CRYSTAL_MAGENTA;
      this.add(cx + i * 3.8, baseY + height - 1.5, cz + 2.5, 1.3, 3.2, 1.3, mat, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_GLOW | VOXEL_FLAG_TARGET);
    }
  }

  /** Stepped rings with an actual breakable centre, not a painted backdrop. */
  addBullseye(cx: number, cy: number, cz: number, width: number, rim: VoxelMatId, tag: string): void {
    const cell = width / 8;
    for (let row = -4; row <= 4; row++) {
      for (let col = -4; col <= 4; col++) {
        const d = Math.hypot(row, col);
        if (d > 4.5) continue;
        const center = d <= 1;
        const mat = center ? VoxelMat.BANNER_GOLD : d <= 2.2 ? VoxelMat.BANNER_BLUE
          : d <= 3.3 ? VoxelMat.TARGET_WHITE : rim;
        this.add(cx + col * cell, cy + row * cell, cz + (center ? .55 : 0),
          cell * .98, cell * .98, cell * .8, mat,
          VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_TARGET | VOXEL_FLAG_BANNER,
          center ? tag + "-bull" : tag);
      }
    }
  }

  /** Target green with voxel fringe, cup, flagstick & bright waving flag. */
  addTargetGreen(cx: number, baseY: number, cz: number, radius: number, flagMat: VoxelMatId = VoxelMat.BANNER_RED, tag?: string): void {
    // Raised stone/grass pedestal if elevated
    if (baseY > 0.5) {
      this.add(cx, baseY * 0.5, cz, radius * 2.15, baseY, radius * 2.15, VoxelMat.STONE, 0);
    }
    // Outer fringe
    this.add(cx, baseY + 0.2, cz, radius * 2.1, 0.45, radius * 2.1, VoxelMat.GRASS, 0);
    // Crisp putting green surface
    this.add(cx, baseY + 0.42, cz, radius * 1.75, 0.35, radius * 1.75, VoxelMat.GRASS_BRIGHT, 0, tag);
    // Inner bullseye ring
    this.add(cx, baseY + 0.56, cz, Math.max(2.6, radius * 0.48), 0.2, Math.max(2.6, radius * 0.48), VoxelMat.TARGET_WHITE, 0, tag);
    // Tall flagpole + vivid banner flag
    this.add(cx, baseY + 4.8, cz, 0.35, 8.8, 0.35, VoxelMat.TARGET_WHITE, VOXEL_FLAG_GLOW, tag);
    this.add(cx + 1.9, baseY + 8.1, cz, 3.6, 2.0, 0.35, flagMat, VOXEL_FLAG_GLOW | VOXEL_FLAG_TARGET | VOXEL_FLAG_BANNER, tag);
  }

  /** Crisp voxel distance marker board (50m, 100m, 150m, 200m, 250m). */
  addDistanceMarker(x: number, y: number, z: number, accentMat: VoxelMatId): void {
    this.add(x, y + 1.6, z, 0.5, 3.2, 0.5, VoxelMat.WOOD, 0);
    this.add(x, y + 3.4, z, 4.4, 2.2, 0.6, VoxelMat.TARGET_WHITE, 0);
    this.add(x, y + 3.4, z + 0.12, 3.6, 1.4, 0.5, accentMat, VOXEL_FLAG_GLOW);
  }

  /** Giant voxel boss (Golem, Colossus, or Voxel Dragon) made of destructible blocks. */
  addVoxelBoss(cx: number, baseY: number, cz: number, bodyMat: VoxelMatId, eyeMat: VoxelMatId, scale = 1.0, tag = "boss"): void {
    const s = 1.8 * scale;
    // Legs
    this.add(cx - 2.2 * scale, baseY + 3.0 * scale, cz, s * 1.4, s * 3.2, s * 1.4, bodyMat, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_BOSS, tag, 2);
    this.add(cx + 2.2 * scale, baseY + 3.0 * scale, cz, s * 1.4, s * 3.2, s * 1.4, bodyMat, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_BOSS, tag, 2);
    // Torso (stacked destructible blocks + TNT heart!)
    for (let ry = 0; ry < 3; ry++) {
      for (let rx = -1; rx <= 1; rx++) {
        const isHeart = ry === 1 && rx === 0;
        this.add(
          cx + rx * s * 1.2,
          baseY + (6.4 + ry * 2.1) * scale,
          cz,
          s * 1.15,
          s * 1.15,
          s * 1.6,
          isHeart ? VoxelMat.TNT : bodyMat,
          VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_BOSS | (isHeart ? VOXEL_FLAG_TNT | VOXEL_FLAG_GLOW : 0),
          tag,
          isHeart ? 1 : 2,
        );
      }
    }
    // Arms
    this.add(cx - 4.6 * scale, baseY + 8.5 * scale, cz + 0.5, s * 1.1, s * 3.0, s * 1.1, bodyMat, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_BOSS, tag, 2);
    this.add(cx + 4.6 * scale, baseY + 8.5 * scale, cz + 0.5, s * 1.1, s * 3.0, s * 1.1, bodyMat, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_BOSS, tag, 2);
    // Head + glowing eyes + golden crown
    this.add(cx, baseY + 13.0 * scale, cz + 0.3, s * 2.2, s * 2.0, s * 2.0, bodyMat, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_BOSS, tag, 2);
    this.add(cx - 1.1 * scale, baseY + 13.3 * scale, cz + 2.2 * scale, s * 0.55, s * 0.55, s * 0.4, eyeMat, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_BOSS | VOXEL_FLAG_GLOW, tag);
    this.add(cx + 1.1 * scale, baseY + 13.3 * scale, cz + 2.2 * scale, s * 0.55, s * 0.55, s * 0.4, eyeMat, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_BOSS | VOXEL_FLAG_GLOW, tag);
    this.add(cx, baseY + 15.2 * scale, cz + 0.3, s * 2.0, s * 0.7, s * 1.8, VoxelMat.GOLD, VOXEL_FLAG_DESTRUCTIBLE | VOXEL_FLAG_BOSS | VOXEL_FLAG_GLOW, tag);
  }

  /** Add a roaming voxel mob (zombie, creeper, skeleton, slime, villager, golem). */
  addMob(
    kind: MobKindId,
    x: number,
    y: number,
    z: number,
    opts?: { scale?: number; speed?: number; patrolR?: number; hp?: number; yaw?: number },
  ): VoxelMob {
    const mob: VoxelMob = {
      id: this.nextMobId++,
      kind,
      x,
      y,
      z,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: opts?.yaw ?? (this.rand() * Math.PI * 2),
      scale: opts?.scale ?? (kind === MobKind.GOLEM ? 1.55 : kind === MobKind.SLIME ? 0.9 : 1.0),
      alive: true,
      blasted: false,
      hp: opts?.hp ?? (kind === MobKind.GOLEM ? 3 : 1),
      maxHp: opts?.hp ?? (kind === MobKind.GOLEM ? 3 : 1),
      speed: opts?.speed ?? (kind === MobKind.ZOMBIE ? 1.6 : 1.1),
      homeX: x,
      homeZ: z,
      patrolR: opts?.patrolR ?? 8,
      phase: this.rand() * Math.PI * 2,
    };
    this.mobs.push(mob);
    return mob;
  }
}

