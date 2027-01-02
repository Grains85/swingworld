import * as THREE from "three";
import { clampToPlayableMap, CRYSTAL_FRONT_BASES, fromBase, getCrystalFrontMapHeight, RANGE_TEE_POS, type BaseId } from "./mapLayout";
import { makeFigure, type EnemyStructureKind, type EnemyUnitKind, type FigureKind, type FriendlyUnitKind } from "./figures";

export type BuildOptionId = "rangers" | "dome" | "rover" | "star";

export const BUILD_COSTS: Record<BuildOptionId, { shards: number; glow: number }> = {
  rangers: { shards: 40, glow: 0 },
  dome: { shards: 90, glow: 0 },
  rover: { shards: 110, glow: 40 },
  star: { shards: 140, glow: 90 },
};

export type { EnemyStructureKind, EnemyUnitKind, FriendlyUnitKind } from "./figures";

export type EnemyUnit = {
  id: number;
  kind: EnemyUnitKind;
  mesh: THREE.Group;
  hpFill?: THREE.Sprite;
  hpWidth?: number;
  x: number;
  z: number;
  homeX: number;
  homeZ: number;
  vx: number;
  vz: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  phase: number;
  hitRadius: number;
  aggro: boolean;
  fireCooldown: number;
  shardReward: number;
  glowReward: number;
};

export type EnemyStructure = {
  id: number;
  kind: EnemyStructureKind;
  baseId?: BaseId;
  mesh: THREE.Group;
  hpFill: THREE.Sprite;
  hpWidth: number;
  x: number;
  z: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  hitRadius: number;
  shardReward: number;
  glowReward: number;
  respawnTimer: number;
  fireCooldown: number;
};

export type FriendlyUnit = {
  id: number;
  kind: FriendlyUnitKind;
  mesh: THREE.Group;
  hpFill?: THREE.Sprite;
  hpWidth?: number;
  muzzleFlash?: THREE.Mesh;
  flashTimer: number;
  x: number;
  z: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  fireCooldown: number;
  phase: number;
};

type TracerBolt = {
  mesh: THREE.Mesh;
  start: THREE.Vector3;
  end: THREE.Vector3;
  t: number;
  duration: number;
};

type ThornStrike = {
  mesh: THREE.Mesh;
  t: number;
  duration: number;
};

export type ImpactOutcome = {
  kills: number;
  skittersKilled: number;
  spittersKilled: number;
  brutesKilled: number;
  structuresDestroyed: number;
  basesCaptured: BaseId[];
  shardsEarned: number;
  glowEarned: number;
  directHit: boolean;
  damaged: boolean;
  killedPositions: THREE.Vector3[];
  destroyedStructurePositions: THREE.Vector3[];
};

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/** Height over the ground and width of the health bar, for those who have one. */
const BAR: Partial<Record<FigureKind, readonly [number, number]>> = {
  brute: [5.6, 3.6], nest: [8.6, 5.6], "queen-nest": [15.5, 7], thorn: [4.8, 3.4], dome: [4.9, 3.8], rover: [3.8, 3.4], bunker: [6, 4.2], queen: [12.2, 9],
};

export class ConquestSim {
  readonly group = new THREE.Group();
  readonly enemies: EnemyUnit[] = [];
  readonly structures: EnemyStructure[] = [];
  readonly friendlies: FriendlyUnit[] = [];

  private readonly tracers: TracerBolt[] = [];
  private readonly thornStrikes: ThornStrike[] = [];
  private nextId = 1;
  private spawnTimer = 0;
  private modeKind: "conquest" | "survival" = "conquest";

  private readonly tracerGeo = new THREE.BoxGeometry(0.14, 0.14, 2.0);
  private readonly spitGeo = new THREE.SphereGeometry(0.3, 10, 8);
  private readonly spikeGeo = new THREE.ConeGeometry(0.45, 3.6, 5);

  private readonly barBack = new THREE.SpriteMaterial({ color: 0xffffff, depthWrite: false });
  private readonly flashGeo = new THREE.SphereGeometry(0.24, 10, 8);
  private readonly flashMat = new THREE.MeshBasicMaterial({ color: 0xbdf3ff });
  private readonly spikeMat = new THREE.MeshStandardMaterial({ color: 0xff7ad9, emissive: 0xff7ad9, emissiveIntensity: 0.5, roughness: 0.12 });

  private readonly coarseFigures: boolean;

  constructor(coarseFigures = false) {
    this.coarseFigures = coarseFigures;
    this.spitGeo.scale(1, 1, 1.4);
  }

  /** A white capsule with a coloured filling, always turned to the camera. */
  private addHealthBar(parent: THREE.Group, y: number, width: number): THREE.Sprite {
    const back = new THREE.Sprite(this.barBack);
    back.scale.set(width + 0.24, 0.5, 1);
    back.position.y = y;
    back.renderOrder = 8;
    const fill = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0x35c46a, depthWrite: false }));
    fill.scale.set(width, 0.28, 1);
    fill.position.y = y;
    fill.renderOrder = 9;
    back.visible = fill.visible = false; // (shown once there is something to show)
    fill.userData.back = back;
    parent.add(back, fill);
    return fill;
  }

  private updateHealthBarVisual(fill: THREE.Sprite | undefined, width: number, hp: number, maxHp: number): void {
    if (!fill) return;
    const ratio = clamp(hp / Math.max(1, maxHp), 0, 1);
    fill.visible = (fill.userData.back as THREE.Sprite).visible = ratio < 1;
    fill.scale.x = Math.max(0.001, ratio) * width;
    fill.material.color.setHex(ratio > 0.55 ? 0x35c46a : ratio > 0.25 ? 0xffb02e : 0xff5a4a);
  }

  resetConquest(): void {
    this.clearAll();
    this.modeKind = "conquest";
    this.spawnTimer = 0;

    // Three nests, each with thistles standing guard where its ramp comes up, and crabs at home round it.
    for (const id of ["west", "east", "north"] as const) {
      const b = CRYSTAL_FRONT_BASES[id];
      this.spawnStructure(id === "north" ? "queen-nest" : "nest", b.x, b.z, id);
      this.spawnStructure("thorn", ...fromBase(id, 20, -11));
      this.spawnStructure("thorn", ...fromBase(id, 20, 11));
      if (id === "north") this.spawnStructure("thorn", ...fromBase(id, 24, 0));
      this.spawnPack("skitter", ...fromBase(id, 9), id === "north" ? 13 : 11, 11);
      this.spawnPack("spitter", ...fromBase(id, 13), 3, 7);
      this.spawnPack("skitter", ...fromBase(id, 48), 9, 11);
      this.spawnPack("spitter", ...fromBase(id, 50, 4), 2, 6);
    }
    this.spawnPack("brute", ...fromBase("north", 12, -9), 1, 2);
    this.spawnPack("brute", ...fromBase("north", 12, 9), 1, 2);

    // the first ones the ball meets, a stone's throw from the landing site
    this.spawnPack("skitter", 5, 50, 11, 10);
    this.spawnPack("spitter", -4, 43, 2, 6);
    // and the ones who live round the great crystal
    this.spawnPack("skitter", 0, 2, 14, 13);
    this.spawnPack("spitter", 3, -4, 4, 9);

    this.spawnRangers(0, 84);
  }

  /** Survival (see siege.ts, which sends the crabs): an empty lane with three nests along it. */
  resetSurvival(): void {
    this.clearAll();
    this.modeKind = "survival";
    const at = (d: number) => RANGE_TEE_POS.z - d;
    // (they grow back after a while)
    this.spawnStructure("nest", 21, at(112));
    this.spawnStructure("nest", -23, at(150));
    this.spawnStructure("queen-nest", -4, at(200));
  }

  /** Somebody on our side, on a spot of their own. */
  placeFriendly(kind: FriendlyUnitKind, x: number, z: number, hp: number, turn: number): FriendlyUnit {
    const built = this.build(kind);
    built.mesh.position.set(x, getCrystalFrontMapHeight(x, z), z);
    built.mesh.rotation.y = turn;
    this.group.add(built.mesh);
    const unit: FriendlyUnit = {
      id: this.nextId++, kind, mesh: built.mesh, hpFill: built.hpFill, hpWidth: built.hpWidth, muzzleFlash: built.muzzleFlash, flashTimer: 0,
      x, z, hp, maxHp: hp, alive: true, fireCooldown: 0.3 + (this.nextId % 5) * 0.2, phase: (this.nextId * 0.6) % (Math.PI * 2),
    };
    this.friendlies.push(unit);
    return unit;
  }

  heal(f: FriendlyUnit): void {
    f.hp = f.maxHp;
    if (f.hpFill && f.hpWidth) this.updateHealthBarVisual(f.hpFill, f.hpWidth, f.hp, f.maxHp);
  }

  damageFriendly(f: FriendlyUnit, much: number): void {
    f.hp -= much;
    if (f.hpFill && f.hpWidth) this.updateHealthBarVisual(f.hpFill, f.hpWidth, f.hp, f.maxHp);
    if (f.hp > 0) return;
    f.alive = false;
    f.mesh.visible = false;
  }

  /** A crab spits at somebody. */
  spit(u: EnemyUnit, f: FriendlyUnit, up: number): void {
    this.spawnTracer(
      new THREE.Vector3(u.x, getCrystalFrontMapHeight(u.x, u.z) + up, u.z),
      new THREE.Vector3(f.x, getCrystalFrontMapHeight(f.x, f.z) + 1.6, f.z),
      u.kind === "queen" ? 0xff7ad9 : 0xffb13d, true);
  }

  /** A spark that jumps from one place to another. */
  spark(fromX: number, fromZ: number, toX: number, toZ: number, color: number): void {
    this.spawnTracer(new THREE.Vector3(fromX, getCrystalFrontMapHeight(fromX, fromZ) + 2, fromZ), new THREE.Vector3(toX, getCrystalFrontMapHeight(toX, toZ) + 0.8, toZ), color, true);
  }

  /** Those who are gone are taken away for good (survival never ends, so they would add up). */
  sweep(): void {
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const u = this.enemies[i];
      if (u.alive) continue;
      this.group.remove(u.mesh);
      u.hpFill?.material.dispose();
      this.enemies.splice(i, 1);
    }
  }

  private clearAll(): void {
    for (const u of this.enemies) this.group.remove(u.mesh);
    for (const s of this.structures) this.group.remove(s.mesh);
    for (const f of this.friendlies) this.group.remove(f.mesh);
    for (const tr of this.tracers) this.group.remove(tr.mesh);
    for (const sp of this.thornStrikes) this.group.remove(sp.mesh);
    this.enemies.length = 0;
    this.structures.length = 0;
    this.friendlies.length = 0;
    this.tracers.length = 0;
    this.thornStrikes.length = 0;
  }

  private build(kind: FigureKind): { mesh: THREE.Group; hpFill?: THREE.Sprite; hpWidth?: number; muzzleFlash?: THREE.Mesh } {
    const mesh = makeFigure(kind, this.coarseFigures);
    const bar = BAR[kind];
    let muzzleFlash: THREE.Mesh | undefined;
    if (kind === "ranger") {
      muzzleFlash = new THREE.Mesh(this.flashGeo, this.flashMat);
      muzzleFlash.position.set(0.12, 0.92, 1.35);
      muzzleFlash.visible = false;
      mesh.add(muzzleFlash);
    }
    if (!bar) return { mesh, muzzleFlash };
    return { mesh, muzzleFlash, hpFill: this.addHealthBar(mesh, bar[0], bar[1]), hpWidth: bar[1] };
  }

  spawnPack(kind: EnemyUnitKind, cx: number, cz: number, count: number, spread: number): void {
    for (let i = 0; i < count; i++) {
      const a = (i / Math.max(1, count)) * Math.PI * 2 + (this.nextId % 7) * 0.3;
      const r = count === 1 ? 0 : (0.28 + ((i * 37) % 100) / 135) * spread;
      const { x, z } = clampToPlayableMap(cx + Math.cos(a) * r, cz + Math.sin(a) * r);
      const built = this.build(kind);
      built.mesh.position.set(x, getCrystalFrontMapHeight(x, z), z);
      this.group.add(built.mesh);

      const hp = kind === "skitter" ? 28 : kind === "spitter" ? 65 : kind === "queen" ? 600 : 220;
      const hitRadius = kind === "skitter" ? 1.5 : kind === "spitter" ? 2.1 : kind === "queen" ? 7.5 : 3.2;
      const shardReward = kind === "skitter" ? 8 : kind === "spitter" ? 20 : 55;
      const glowReward = kind === "skitter" ? 0 : kind === "spitter" ? 6 : 22;

      this.enemies.push({
        id: this.nextId++,
        kind,
        mesh: built.mesh,
        hpFill: built.hpFill,
        hpWidth: built.hpWidth,
        x,
        z,
        homeX: x,
        homeZ: z,
        vx: 0,
        vz: 0,
        hp,
        maxHp: hp,
        alive: true,
        phase: (this.nextId * 0.73) % (Math.PI * 2),
        hitRadius,
        aggro: false,
        fireCooldown: 0.5 + (this.nextId % 5) * 0.25,
        shardReward,
        glowReward,
      });
    }
  }

  private spawnStructure(kind: EnemyStructureKind, x: number, z: number, baseId?: BaseId): void {
    const { mesh, hpFill, hpWidth } = this.build(kind);
    mesh.rotation.y = Math.atan2(-x, RANGE_TEE_POS.z - z);
    mesh.position.set(x, getCrystalFrontMapHeight(x, z), z);
    this.group.add(mesh);

    const maxHp = kind === "queen-nest" ? 480 : kind === "nest" ? 320 : 120;
    const hitRadius = kind === "queen-nest" ? 7.5 : kind === "nest" ? 6.0 : 3.0;
    const shardReward = kind === "queen-nest" ? 160 : kind === "nest" ? 120 : 40;
    const glowReward = kind === "queen-nest" ? 85 : kind === "nest" ? 60 : 15;

    this.structures.push({
      id: this.nextId++,
      kind,
      baseId,
      mesh,
      hpFill: hpFill!,
      hpWidth: hpWidth!,
      x,
      z,
      hp: maxHp,
      maxHp,
      alive: true,
      hitRadius,
      shardReward,
      glowReward,
      respawnTimer: 0,
      fireCooldown: 1.0,
    });
  }

  spawnRangers(x: number, z: number): FriendlyUnit[] {
    const created: FriendlyUnit[] = [];
    const offsets: [number, number][] = [
      [-3.4, -3.5],
      [3.4, -3.5],
      [-1.8, -6.2],
      [1.8, -6.2],
    ];
    for (const [dx, dz] of offsets) {
      const fx = clamp(x + dx, -115, 115);
      const fz = clamp(z + dz, -115, 115);
      const built = this.build("ranger");
      built.mesh.position.set(fx, getCrystalFrontMapHeight(fx, fz), fz);
      this.group.add(built.mesh);
      const unit: FriendlyUnit = {
        id: this.nextId++,
        kind: "ranger",
        mesh: built.mesh,
        muzzleFlash: built.muzzleFlash,
        flashTimer: 0,
        x: fx,
        z: fz,
        hp: 65,
        maxHp: 65,
        alive: true,
        fireCooldown: 0.25,
        phase: (this.nextId * 0.6) % (Math.PI * 2),
      };
      this.friendlies.push(unit);
      created.push(unit);
    }
    return created;
  }

  spawnDome(x: number, z: number): FriendlyUnit {
    const bx = clamp(x + ((this.friendlies.length % 2 === 0 ? -1 : 1) * 7.5), -114, 114);
    const bz = clamp(z - 6.5, -114, 114);
    const built = this.build("dome");
    built.mesh.position.set(bx, getCrystalFrontMapHeight(bx, bz), bz);
    this.group.add(built.mesh);
    const unit: FriendlyUnit = {
      id: this.nextId++,
      kind: "dome",
      mesh: built.mesh,
      hpFill: built.hpFill,
      hpWidth: built.hpWidth,
      flashTimer: 0,
      x: bx,
      z: bz,
      hp: 340,
      maxHp: 340,
      alive: true,
      fireCooldown: 0.2,
      phase: 0,
    };
    this.friendlies.push(unit);
    return unit;
  }

  spawnAlliedRover(x: number, z: number): FriendlyUnit {
    const count = this.friendlies.filter((f) => f.alive && f.kind === "rover").length;
    const side = count % 2 === 0 ? -1 : 1;
    const tx = clamp(x + side * (6.5 + Math.floor(count / 2) * 4.5), -114, 114);
    const tz = clamp(z + 2.5, -114, 114);
    const built = this.build("rover");
    built.mesh.position.set(tx, getCrystalFrontMapHeight(tx, tz), tz);
    this.group.add(built.mesh);
    const unit: FriendlyUnit = {
      id: this.nextId++,
      kind: "rover",
      mesh: built.mesh,
      hpFill: built.hpFill,
      hpWidth: built.hpWidth,
      flashTimer: 0,
      x: tx,
      z: tz,
      hp: 260,
      maxHp: 260,
      alive: true,
      fireCooldown: 0.5,
      phase: 0,
    };
    this.friendlies.push(unit);
    return unit;
  }

  private readonly boltMats = new Map<number, THREE.MeshBasicMaterial>();
  private boltMat(color: number): THREE.MeshBasicMaterial {
    let m = this.boltMats.get(color);
    if (!m) this.boltMats.set(color, (m = new THREE.MeshBasicMaterial({ color })));
    return m;
  }

  private spawnTracer(start: THREE.Vector3, end: THREE.Vector3, colorHex: number, isSpit = false): void {
    if (this.tracers.length > 56) return;
    const mesh = new THREE.Mesh(
      isSpit ? this.spitGeo : this.tracerGeo,
      this.boltMat(colorHex),
    );
    mesh.position.copy(start);
    mesh.lookAt(end);
    this.group.add(mesh);
    this.tracers.push({ mesh, start: start.clone(), end: end.clone(), t: 0, duration: isSpit ? 0.3 : 0.2 });
  }

  private spawnThornStrike(tx: number, tz: number): void {
    if (this.thornStrikes.length > 16) return;
    const spike = new THREE.Mesh(this.spikeGeo, this.spikeMat);
    spike.position.set(tx, getCrystalFrontMapHeight(tx, tz) + 0.4, tz);
    this.group.add(spike);
    this.thornStrikes.push({ mesh: spike, t: 0, duration: 0.42 });
  }

  /**
   * Resolves the ball landing: everything within its reach is hit, the closest hardest.
   */
  applyArtilleryImpact(
    impactX: number,
    impactZ: number,
    baseRadiusM: number,
    damageScale = 1.0,
    isStar = false,
  ): ImpactOutcome {
    const radius = isStar ? baseRadiusM * 2.6 : baseRadiusM;
    const unitDamage = (isStar ? 650 : 120) * damageScale;
    const structDamage = (isStar ? 460 : 145) * damageScale;

    let kills = 0;
    let skittersKilled = 0;
    let spittersKilled = 0;
    let brutesKilled = 0;
    let structuresDestroyed = 0;
    let shardsEarned = 0;
    let glowEarned = 0;
    let directHit = false, damaged = false;
    const basesCaptured: BaseId[] = [];
    const killedPositions: THREE.Vector3[] = [];
    const destroyedStructurePositions: THREE.Vector3[] = [];

    for (const u of this.enemies) {
      if (!u.alive) continue;
      const d = Math.hypot(u.x - impactX, u.z - impactZ);
      if (d <= radius + u.hitRadius) {
        if (d <= u.hitRadius + 3.2) directHit = true;
        const falloff = isStar ? 1.0 : clamp(1 - (d / (radius + u.hitRadius)) * 0.65, 0.35, 1.0);
        damaged = true;
        u.hp -= unitDamage * falloff;
        if (u.hpFill && u.hpWidth) {
          this.updateHealthBarVisual(u.hpFill, u.hpWidth, u.hp, u.maxHp);
        }
        if (u.hp <= 0) {
          u.alive = false;
          u.mesh.visible = false;
          kills++;
          if (u.kind === "skitter") skittersKilled++;
          else if (u.kind === "spitter") spittersKilled++;
          else brutesKilled++;
          shardsEarned += u.shardReward;
          glowEarned += u.glowReward;
          killedPositions.push(new THREE.Vector3(u.x, getCrystalFrontMapHeight(u.x, u.z) + 0.7, u.z));
        }
      }
    }

    for (const s of this.structures) {
      if (!s.alive) continue;
      const d = Math.hypot(s.x - impactX, s.z - impactZ);
      if (d <= radius + s.hitRadius) {
        if (d <= s.hitRadius + 4.5) directHit = true;
        const falloff = isStar ? 1.0 : clamp(1 - (d / (radius + s.hitRadius)) * 0.55, 0.45, 1.0);
        damaged = true;
        s.hp -= structDamage * falloff;
        this.updateStructureHpBar(s);
        if (s.hp <= 0) {
          s.alive = false;
          s.mesh.visible = false;
          s.respawnTimer = this.modeKind === "survival" ? 20 : 0;
          structuresDestroyed++;
          shardsEarned += s.shardReward;
          glowEarned += s.glowReward;
          if (s.baseId) basesCaptured.push(s.baseId);
          destroyedStructurePositions.push(new THREE.Vector3(s.x, getCrystalFrontMapHeight(s.x, s.z) + 2.0, s.z));
        }
      }
    }

    return {
      kills,
      skittersKilled,
      spittersKilled,
      brutesKilled,
      structuresDestroyed,
      basesCaptured,
      shardsEarned,
      glowEarned,
      directHit, damaged,
      killedPositions,
      destroyedStructurePositions,
    };
  }

  /**
   * Every allied rover sends a round of its own to where the ball came down.
   */
  fireAlliedRoverVolley(targetX: number, targetZ: number): ImpactOutcome | null {
    const rovers = this.friendlies.filter((f) => f.alive && f.kind === "rover");
    if (rovers.length === 0) return null;

    let combined: ImpactOutcome = {
      kills: 0,
      skittersKilled: 0,
      spittersKilled: 0,
      brutesKilled: 0,
      structuresDestroyed: 0,
      basesCaptured: [],
      shardsEarned: 0,
      glowEarned: 0,
      directHit: false, damaged: false,
      killedPositions: [],
      destroyedStructurePositions: [],
    };

    for (let i = 0; i < rovers.length; i++) {
      const rover = rovers[i];
      const ox = targetX + Math.cos(i * 2.1) * 4.2;
      const oz = targetZ + Math.sin(i * 2.1) * 4.2;
      const from = new THREE.Vector3(rover.x, getCrystalFrontMapHeight(rover.x, rover.z) + 1.8, rover.z);
      const to = new THREE.Vector3(ox, getCrystalFrontMapHeight(ox, oz) + 0.6, oz);
      this.spawnTracer(from, to, 0xffd76a);
      const res = this.applyArtilleryImpact(ox, oz, 10.5, 0.72, false);
      combined.kills += res.kills;
      combined.skittersKilled += res.skittersKilled;
      combined.spittersKilled += res.spittersKilled;
      combined.brutesKilled += res.brutesKilled;
      combined.structuresDestroyed += res.structuresDestroyed;
      combined.basesCaptured.push(...res.basesCaptured);
      combined.shardsEarned += res.shardsEarned;
      combined.glowEarned += res.glowEarned;
      combined.damaged ||= res.damaged;
      combined.directHit = combined.directHit || res.directHit;
      combined.killedPositions.push(...res.killedPositions);
      combined.destroyedStructurePositions.push(...res.destroyedStructurePositions);
    }

    return combined;
  }

  private updateStructureHpBar(s: EnemyStructure): void {
    this.updateHealthBarVisual(s.hpFill, s.hpWidth, s.hp, s.maxHp);
  }

  isAreaCleared(x: number, z: number, radiusM = 18): boolean {
    for (const u of this.enemies) {
      if (u.alive && Math.hypot(u.x - x, u.z - z) <= radiusM) return false;
    }
    for (const s of this.structures) {
      if (s.alive && Math.hypot(s.x - x, s.z - z) <= radiusM + s.hitRadius) return false;
    }
    return true;
  }

  remainingEnemyBases(): number {
    return this.structures.filter((s) => s.alive && (s.kind === "nest" || s.kind === "queen-nest") && s.baseId).length;
  }

  aliveEnemyCount(): number {
    let n = 0;
    for (const u of this.enemies) if (u.alive) n++;
    return n;
  }

  aliveFriendlyCount(kind?: FriendlyUnitKind): number {
    let n = 0;
    for (const f of this.friendlies) {
      if (f.alive && (!kind || f.kind === kind)) n++;
    }
    return n;
  }

  update(dt: number, elapsed: number, playerX: number, playerZ: number, incoming?: THREE.Vector3): { autoKills: number; shards: number; glow: number } {
    let autoKills = 0;
    let shards = 0;
    let glow = 0;

    // 1. Stardust, spit and thistle spikes on their way
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tr = this.tracers[i];
      tr.t += dt;
      const p = clamp(tr.t / tr.duration, 0, 1);
      tr.mesh.position.lerpVectors(tr.start, tr.end, p);
      if (tr.t >= tr.duration) {
        this.group.remove(tr.mesh);
        this.tracers.splice(i, 1);
      }
    }
    for (let i = this.thornStrikes.length - 1; i >= 0; i--) {
      const sp = this.thornStrikes[i];
      sp.t += dt;
      const p = clamp(sp.t / sp.duration, 0, 1);
      const scaleY = Math.sin(p * Math.PI);
      sp.mesh.scale.set(1, Math.max(0.05, scaleY), 1);
      if (sp.t >= sp.duration) {
        this.group.remove(sp.mesh);
        this.thornStrikes.splice(i, 1);
      }
    }

    // 2. The nests breathe, the thistles strike whoever comes near
    for (const s of this.structures) {
      if (!s.alive) continue;
      if (s.kind === "nest" || s.kind === "queen-nest") {
        const pulse = 1 + Math.sin(elapsed * 2.6 + s.id) * 0.035;
        s.mesh.scale.set(pulse, 1 / Math.sqrt(pulse), pulse);
      } else if (s.kind === "thorn" && this.modeKind === "conquest") {
        s.fireCooldown = Math.max(0, s.fireCooldown - dt);
        if (s.fireCooldown <= 0) {
          for (const f of this.friendlies) {
            if (!f.alive) continue;
            if (Math.hypot(f.x - s.x, f.z - s.z) <= 22) {
              s.fireCooldown = 1.65;
              this.spawnThornStrike(f.x, f.z);
              f.hp -= 18;
              if (f.hpFill && f.hpWidth) this.updateHealthBarVisual(f.hpFill, f.hpWidth, f.hp, f.maxHp);
              if (f.hp <= 0) {
                f.alive = false;
                f.mesh.visible = false;
              }
              break;
            }
          }
        }
      }
    }

    // 3. Periodic reinforcements
    this.spawnTimer += dt;
    if (this.modeKind === "conquest") {
      if (this.spawnTimer >= 11.0 && this.aliveEnemyCount() < 95) {
        this.spawnTimer = 0;
        const aliveBases = this.structures.filter((s) => s.alive && (s.kind === "nest" || s.kind === "queen-nest"));
        if (aliveBases.length > 0) {
          const src = aliveBases[Math.floor(elapsed) % aliveBases.length];
          this.spawnPack("skitter", src.x * 0.85, src.z * 0.85, 5, 6);
          for (let i = this.enemies.length - 5; i < this.enemies.length; i++) {
            if (this.enemies[i]) this.enemies[i].aggro = true;
          }
        }
      }
    } else {
      for (const s of this.structures) {
        if (!s.alive && s.respawnTimer > 0) {
          s.respawnTimer -= dt;
          if (s.respawnTimer <= 0) {
            s.alive = true;
            s.hp = s.maxHp;
            s.mesh.visible = true;
            this.updateStructureHpBar(s);
          }
        }
      }
    }

    // 4. Explorers, domes and rovers hose down the crabs that come near
    for (const f of this.friendlies) {
      if (!f.alive) continue;
      f.fireCooldown = Math.max(0, f.fireCooldown - dt);
      if (f.muzzleFlash) {
        f.flashTimer = Math.max(0, f.flashTimer - dt);
        f.muzzleFlash.visible = f.flashTimer > 0;
      }

      let bestUnit: EnemyUnit | null = null;
      let bestUnitDist = 9999;
      for (const u of this.enemies) {
        if (!u.alive) continue;
        // Leave the incoming shell's target to the player. Cover the flanks
        // instead of clearing a whole pack while the ball is still airborne.
        if (incoming && Math.hypot(u.x - incoming.x, u.z - incoming.z) <= 16) continue;
        const d = Math.hypot(u.x - f.x, u.z - f.z);
        if (d < bestUnitDist) {
          bestUnitDist = d;
          bestUnit = u;
        }
      }

      let bestStruct: EnemyStructure | null = null;
      let bestStructDist = 9999;
      for (const s of this.structures) {
        if (!s.alive) continue;
        const d = Math.hypot(s.x - f.x, s.z - f.z);
        if (d < bestStructDist) {
          bestStructDist = d;
          bestStruct = s;
        }
      }

      const range = f.kind === "dome" ? 34 : f.kind === "rover" ? 42 : f.kind === "bunker" ? 30 : 24;

      if (bestUnit && bestUnitDist <= range) {
        // (a bunker stands where it stands)
        if (f.kind !== "bunker") f.mesh.rotation.y = Math.atan2(bestUnit.x - f.x, bestUnit.z - f.z);
        if (f.fireCooldown <= 0) {
          f.fireCooldown = f.kind === "dome" ? 0.28 : f.kind === "rover" ? 1.8 : f.kind === "bunker" ? 1.1 : 0.42;
          f.flashTimer = 0.09;
          const from = new THREE.Vector3(f.x, getCrystalFrontMapHeight(f.x, f.z) + (f.kind === "bunker" ? 2 : 1.25), f.z);
          const to = new THREE.Vector3(bestUnit.x, getCrystalFrontMapHeight(bestUnit.x, bestUnit.z) + 0.6, bestUnit.z);
          this.spawnTracer(from, to, f.kind === "rover" ? 0xffb13d : 0x9ff0ff);
          // (in survival they hold the line; it is the balls that clear the ground)
          bestUnit.hp -= (f.kind === "dome" ? 20 : f.kind === "rover" ? 45 : 14) * (this.modeKind === "survival" ? 0.055 : 1);
          if (bestUnit.hpFill && bestUnit.hpWidth) {
            this.updateHealthBarVisual(bestUnit.hpFill, bestUnit.hpWidth, bestUnit.hp, bestUnit.maxHp);
          }
          if (bestUnit.hp <= 0) {
            bestUnit.alive = false;
            bestUnit.mesh.visible = false;
            autoKills++;
            shards += bestUnit.shardReward;
            glow += bestUnit.glowReward;
          }
        }
      } else if (f.kind === "ranger" && this.modeKind === "conquest") {
        const tx = bestUnit ? bestUnit.x : bestStruct ? bestStruct.x : 0;
        const tz = bestUnit ? bestUnit.z : bestStruct ? bestStruct.z : 0;
        const dx = tx - f.x;
        const dz = tz - f.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 14) {
          const spd = 6.2;
          f.x = clamp(f.x + (dx / dist) * spd * dt, -116, 116);
          f.z = clamp(f.z + (dz / dist) * spd * dt, -116, 116);
          f.mesh.position.set(f.x, getCrystalFrontMapHeight(f.x, f.z), f.z);
          f.mesh.rotation.y = Math.atan2(dx, dz);
        } else if (bestStruct && bestStructDist <= 24 && f.fireCooldown <= 0) {
          f.fireCooldown = 0.5;
          f.flashTimer = 0.09;
          const from = new THREE.Vector3(f.x, getCrystalFrontMapHeight(f.x, f.z) + 1.25, f.z);
          const to = new THREE.Vector3(bestStruct.x, getCrystalFrontMapHeight(bestStruct.x, bestStruct.z) + 1.8, bestStruct.z);
          this.spawnTracer(from, to, 0x9ff0ff);
          bestStruct.hp -= 12;
          this.updateStructureHpBar(bestStruct);
          if (bestStruct.hp <= 0) {
            bestStruct.alive = false;
            bestStruct.mesh.visible = false;
            shards += bestStruct.shardReward;
            glow += bestStruct.glowReward;
          }
        }
      }
    }

    // 5. The crabs move about, spit and snap (in survival siege.ts leads them)
    if (this.modeKind === "survival") return { autoKills, shards, glow };
    for (const u of this.enemies) {
      if (!u.alive) continue;
      u.fireCooldown = Math.max(0, u.fireCooldown - dt);

      let targetF: FriendlyUnit | null = null;
      let bestFDist = 28;
      for (const f of this.friendlies) {
        if (!f.alive) continue;
        const d = Math.hypot(f.x - u.x, f.z - u.z);
        if (d < bestFDist) {
          bestFDist = d;
          targetF = f;
        }
      }

      let gx = u.homeX + Math.sin(elapsed * 0.65 + u.phase) * 4.5;
      let gz = u.homeZ + Math.cos(elapsed * 0.6 + u.phase) * 4.5;
      let spd = u.kind === "skitter" ? 4.4 : u.kind === "spitter" ? 2.8 : 2.2;

      if (targetF) {
        gx = targetF.x;
        gz = targetF.z;
        spd *= 1.45;
        const attackRange = u.kind === "spitter" ? 18.0 : u.kind === "brute" ? 4.2 : 3.2;
        if (bestFDist <= attackRange && u.fireCooldown <= 0) {
          u.fireCooldown = u.kind === "spitter" ? 1.15 : 0.9;
          if (u.kind === "spitter") {
            const from = new THREE.Vector3(u.x, getCrystalFrontMapHeight(u.x, u.z) + 1.8, u.z);
            const to = new THREE.Vector3(targetF.x, getCrystalFrontMapHeight(targetF.x, targetF.z) + 1.0, targetF.z);
            this.spawnTracer(from, to, 0xffb13d, true);
          }
          targetF.hp -= u.kind === "brute" ? 28 : u.kind === "spitter" ? 12 : 7;
          if (targetF.hpFill && targetF.hpWidth) {
            this.updateHealthBarVisual(targetF.hpFill, targetF.hpWidth, targetF.hp, targetF.maxHp);
          }
          if (targetF.hp <= 0) {
            targetF.alive = false;
            targetF.mesh.visible = false;
          }
        }
      } else if (u.aggro) {
        gx = playerX * 0.65;
        gz = playerZ * 0.65;
        spd *= 1.1;
      }

      const dx = gx - u.x;
      const dz = gz - u.z;
      const dist = Math.hypot(dx, dz);
      const stopDist = targetF && u.kind === "spitter" ? 15.0 : 1.2;
      // Project only committed movement, never extrapolate idle wandering.
      u.vx = u.vz = 0;
      if (dist > stopDist) {
        if (targetF || u.aggro) {
          const speed = Math.min(spd, (dist - stopDist) / 3.5);
          u.vx = dx / dist * speed;
          u.vz = dz / dist * speed;
        }
        u.x = clamp(u.x + (dx / dist) * spd * dt, -118, 118);
        u.z = clamp(u.z + (dz / dist) * spd * dt, -118, 118);
        u.mesh.rotation.y = Math.atan2(dx, dz);
      } else if (targetF) {
        u.mesh.rotation.y = Math.atan2(dx, dz);
      }
      const stride =
        u.kind === "skitter"
          ? Math.abs(Math.sin(elapsed * 10.5 + u.phase)) * 0.16
          : u.kind === "brute"
            ? Math.abs(Math.sin(elapsed * 4.5 + u.phase)) * 0.12
            : 0;
      u.mesh.position.set(u.x, getCrystalFrontMapHeight(u.x, u.z) + stride, u.z);
    }

    return { autoKills, shards, glow };
  }
}
