import * as THREE from "three";
import { getLostTempleMapHeight, LOST_TEMPLE_BASES, RANGE_TEE_POS, type BaseId } from "./mapLayout";

export type BuildOptionId = "marines" | "bunker" | "tank" | "nuke";

export const BUILD_COSTS: Record<BuildOptionId, { minerals: number; gas: number }> = {
  marines: { minerals: 50, gas: 0 },
  bunker: { minerals: 100, gas: 0 },
  tank: { minerals: 125, gas: 50 },
  nuke: { minerals: 150, gas: 100 },
};

export type EnemyUnitKind = "zergling" | "hydralisk" | "ultralisk";
export type EnemyStructureKind = "hatchery" | "hive" | "sunken";
export type FriendlyUnitKind = "marine" | "bunker" | "tank";

export type EnemyUnit = {
  id: number;
  kind: EnemyUnitKind;
  mesh: THREE.Group;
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
  mineralReward: number;
  gasReward: number;
};

export type EnemyStructure = {
  id: number;
  kind: EnemyStructureKind;
  baseId?: BaseId;
  mesh: THREE.Group;
  hpFill: THREE.Mesh;
  x: number;
  z: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  hitRadius: number;
  mineralReward: number;
  gasReward: number;
  respawnTimer: number;
  fireCooldown: number;
};

export type FriendlyUnit = {
  id: number;
  kind: FriendlyUnitKind;
  mesh: THREE.Group;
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

export type ImpactOutcome = {
  kills: number;
  zerglingsKilled: number;
  hydralisksKilled: number;
  ultralisksKilled: number;
  structuresDestroyed: number;
  basesCaptured: BaseId[];
  mineralsEarned: number;
  gasEarned: number;
  directHit: boolean;
  killedPositions: THREE.Vector3[];
  destroyedStructurePositions: THREE.Vector3[];
};

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

export class ConquestSim {
  readonly group = new THREE.Group();
  readonly enemies: EnemyUnit[] = [];
  readonly structures: EnemyStructure[] = [];
  readonly friendlies: FriendlyUnit[] = [];

  private readonly tracers: TracerBolt[] = [];
  private nextId = 1;
  private spawnTimer = 0;
  private rangeWave = 1;
  private modeKind: "conquest" | "range" = "conquest";

  // Shared materials & geometries for 60fps performance with dense swarms
  private readonly zergCarapaceMat = new THREE.MeshStandardMaterial({ color: 0x7e22ce, roughness: 0.55 });
  private readonly zergFleshMat = new THREE.MeshStandardMaterial({ color: 0x9f1239, roughness: 0.65 });
  private readonly zergClawMat = new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.45 });
  private readonly zergHiveMat = new THREE.MeshStandardMaterial({ color: 0x581c87, roughness: 0.72 });
  private readonly zergGlowMat = new THREE.MeshStandardMaterial({
    color: 0xe879f9,
    emissive: 0xc026d3,
    emissiveIntensity: 0.65,
  });

  private readonly terranArmorMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, metalness: 0.6, roughness: 0.35 });
  private readonly terranSteelMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.68, roughness: 0.35 });
  private readonly terranVisorMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });

  private readonly lingBodyGeo = new THREE.SphereGeometry(0.62, 7, 5);
  private readonly lingHeadGeo = new THREE.BoxGeometry(0.48, 0.36, 0.58);
  private readonly lingClawGeo = new THREE.ConeGeometry(0.14, 0.68, 4);
  private readonly tracerGeo = new THREE.BoxGeometry(0.14, 0.14, 1.8);

  private readonly hpBgGeo = new THREE.PlaneGeometry(5.6, 0.55);
  private readonly hpFgGeo = new THREE.PlaneGeometry(5.4, 0.42);
  private readonly hpBgMat = new THREE.MeshBasicMaterial({ color: 0x0f172a, side: THREE.DoubleSide });

  resetConquest(): void {
    this.clearAll();
    this.modeKind = "conquest";
    this.spawnTimer = 0;

    // 3 Enemy Zerg Bases (West 9, East 3, North 12) + Sunken Colonies guarding ramps
    this.spawnStructure("hatchery", LOST_TEMPLE_BASES.west.x, LOST_TEMPLE_BASES.west.z, "west");
    this.spawnStructure("sunken", -76, -8);
    this.spawnStructure("sunken", -76, 8);

    this.spawnStructure("hatchery", LOST_TEMPLE_BASES.east.x, LOST_TEMPLE_BASES.east.z, "east");
    this.spawnStructure("sunken", 76, -8);
    this.spawnStructure("sunken", 76, 8);

    this.spawnStructure("hive", LOST_TEMPLE_BASES.north.x, LOST_TEMPLE_BASES.north.z, "north");
    this.spawnStructure("sunken", -9, -76);
    this.spawnStructure("sunken", 9, -76);
    this.spawnStructure("sunken", 0, -90);

    // Enemy Zerg spread across the entire Lost Temple map:
    // 1. South Natural forward scouts (50m ahead of tee)
    this.spawnPack("zergling", 0, 50, 9, 10);
    this.spawnPack("hydralisk", 0, 44, 2, 6);

    // 2. Central Lost Temple plateau garrison (100m ahead)
    this.spawnPack("zergling", 0, 0, 12, 13);
    this.spawnPack("hydralisk", 0, -4, 4, 9);

    // 3. West Natural & Base garrison
    this.spawnPack("zergling", -52, 0, 10, 11);
    this.spawnPack("hydralisk", -56, 2, 3, 7);
    this.spawnPack("zergling", -96, 0, 10, 10);
    this.spawnPack("hydralisk", -98, -6, 3, 6);

    // 4. East Natural & Base garrison
    this.spawnPack("zergling", 52, 0, 10, 11);
    this.spawnPack("hydralisk", 56, -2, 3, 7);
    this.spawnPack("zergling", 96, 0, 10, 10);
    this.spawnPack("hydralisk", 98, 6, 3, 6);

    // 5. North Natural & Hive Royal Guard (including Ultralisks!)
    this.spawnPack("zergling", 0, -52, 10, 12);
    this.spawnPack("hydralisk", 0, -56, 4, 8);
    this.spawnPack("zergling", 0, -94, 12, 11);
    this.spawnPack("ultralisk", -8, -96, 1, 2);
    this.spawnPack("ultralisk", 8, -96, 1, 2);

    // Initial Terran defenders at South Base ramp (4 starting Marines!)
    this.spawnMarineSquad(0, 84);
  }

  resetRange(): void {
    this.clearAll();
    this.modeKind = "range";
    this.spawnTimer = 0;
    this.rangeWave = 1;

    // Target Hatcheries at 100m, 150m, 200m down the Range firing corridor (regenerate after 8s)
    this.spawnStructure("hatchery", -14, RANGE_TEE_POS.z - 100);
    this.spawnStructure("hatchery", 14, RANGE_TEE_POS.z - 150);
    this.spawnStructure("hive", 0, RANGE_TEE_POS.z - 200);

    // Dense Zergling swarms + Hydralisks + Ultralisks at 50m, 100m, 150m, 200m
    this.spawnPack("zergling", 0, RANGE_TEE_POS.z - 50, 16, 14);
    this.spawnPack("zergling", -8, RANGE_TEE_POS.z - 100, 16, 15);
    this.spawnPack("hydralisk", 10, RANGE_TEE_POS.z - 100, 4, 8);
    this.spawnPack("zergling", 6, RANGE_TEE_POS.z - 150, 16, 16);
    this.spawnPack("hydralisk", -10, RANGE_TEE_POS.z - 150, 4, 8);
    this.spawnPack("ultralisk", 0, RANGE_TEE_POS.z - 175, 2, 10);
    this.spawnPack("zergling", 0, RANGE_TEE_POS.z - 200, 14, 15);
  }

  getRangeWave(): number {
    return this.rangeWave;
  }

  private clearAll(): void {
    for (const u of this.enemies) this.group.remove(u.mesh);
    for (const s of this.structures) this.group.remove(s.mesh);
    for (const f of this.friendlies) this.group.remove(f.mesh);
    for (const tr of this.tracers) this.group.remove(tr.mesh);
    this.enemies.length = 0;
    this.structures.length = 0;
    this.friendlies.length = 0;
    this.tracers.length = 0;
  }

  private buildEnemyMesh(kind: EnemyUnitKind): THREE.Group {
    const g = new THREE.Group();
    if (kind === "zergling") {
      // Classic tiny 0.42x Zergling for satisfying dense swarms & crimson splatters!
      const body = new THREE.Mesh(this.lingBodyGeo, this.zergCarapaceMat);
      body.position.set(0, 0.52, 0);
      body.scale.set(1.0, 0.72, 1.35);
      g.add(body);

      const head = new THREE.Mesh(this.lingHeadGeo, this.zergFleshMat);
      head.position.set(0, 0.62, 0.72);
      g.add(head);

      for (const side of [-1, 1]) {
        const claw = new THREE.Mesh(this.lingClawGeo, this.zergClawMat);
        claw.position.set(side * 0.42, 0.65, 0.72);
        claw.rotation.x = Math.PI * 0.35;
        g.add(claw);
      }
      g.scale.setScalar(0.42);
    } else if (kind === "hydralisk") {
      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.65, 1.9, 7), this.zergCarapaceMat);
      torso.position.y = 1.05;
      g.add(torso);
      const crest = new THREE.Mesh(new THREE.ConeGeometry(0.75, 1.0, 6), this.zergFleshMat);
      crest.position.set(0, 2.05, 0.15);
      crest.rotation.x = 0.35;
      g.add(crest);
      g.scale.setScalar(0.95);
    } else {
      // Massive Ultralisk with giant ivory Kaiser blades!
      const body = new THREE.Mesh(new THREE.BoxGeometry(2.8, 2.1, 3.6), this.zergCarapaceMat);
      body.position.y = 1.45;
      body.castShadow = true;
      g.add(body);
      for (const side of [-1, 1]) {
        const tusk = new THREE.Mesh(new THREE.ConeGeometry(0.38, 2.8, 5), this.zergClawMat);
        tusk.position.set(side * 1.65, 1.35, 1.85);
        tusk.rotation.x = Math.PI * 0.42;
        tusk.rotation.z = side * -0.25;
        g.add(tusk);
      }
    }
    return g;
  }

  private buildStructureMesh(kind: EnemyStructureKind): { mesh: THREE.Group; hpFill: THREE.Mesh } {
    const g = new THREE.Group();
    if (kind === "hatchery" || kind === "hive") {
      const isHive = kind === "hive";
      const s = isHive ? 1.32 : 1.0;
      const mound = new THREE.Mesh(new THREE.CylinderGeometry(4.2 * s, 5.8 * s, 2.6 * s, 10), this.zergHiveMat);
      mound.position.y = 1.3 * s;
      mound.castShadow = true;
      g.add(mound);

      const core = new THREE.Mesh(new THREE.SphereGeometry(2.8 * s, 10, 8), this.zergFleshMat);
      core.position.y = 2.6 * s;
      core.scale.set(1.15, 0.72, 1.15);
      g.add(core);

      for (let i = 0; i < (isHive ? 6 : 4); i++) {
        const a = (i / (isHive ? 6 : 4)) * Math.PI * 2;
        const spire = new THREE.Mesh(new THREE.ConeGeometry(0.85 * s, 4.2 * s, 6), this.zergCarapaceMat);
        spire.position.set(Math.cos(a) * 3.4 * s, 3.2 * s, Math.sin(a) * 3.4 * s);
        spire.rotation.z = -Math.cos(a) * 0.25;
        spire.rotation.x = Math.sin(a) * 0.25;
        g.add(spire);
      }

      const sac = new THREE.Mesh(new THREE.SphereGeometry(1.35 * s, 8, 6), this.zergGlowMat);
      sac.position.y = 4.2 * s;
      g.add(sac);
    } else {
      // Sunken Colony defensive turret
      const base = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2.4, 1.4, 8), this.zergHiveMat);
      base.position.y = 0.7;
      g.add(base);
      const tentacle = new THREE.Mesh(new THREE.ConeGeometry(0.75, 2.9, 6), this.zergFleshMat);
      tentacle.position.y = 2.3;
      g.add(tentacle);
    }

    // Floating Health Bar
    const barY = kind === "hive" ? 8.6 : kind === "hatchery" ? 6.8 : 4.6;
    const bg = new THREE.Mesh(this.hpBgGeo, this.hpBgMat);
    bg.position.set(0, barY, 0);
    g.add(bg);

    const fillMat = new THREE.MeshBasicMaterial({ color: 0xe879f9, side: THREE.DoubleSide });
    const hpFill = new THREE.Mesh(this.hpFgGeo, fillMat);
    hpFill.position.set(0, barY, 0.04);
    g.add(hpFill);

    return { mesh: g, hpFill };
  }

  private buildFriendlyMesh(kind: FriendlyUnitKind): THREE.Group {
    const g = new THREE.Group();
    if (kind === "marine") {
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.42, 1.15, 7), this.terranArmorMat);
      body.position.y = 0.75;
      g.add(body);
      const helm = new THREE.Mesh(new THREE.SphereGeometry(0.32, 7, 6), this.terranArmorMat);
      helm.position.y = 1.48;
      g.add(helm);
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.14, 0.2), this.terranVisorMat);
      visor.position.set(0, 1.5, 0.26);
      g.add(visor);
      const rifle = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 0.95), this.terranSteelMat);
      rifle.position.set(0.32, 1.0, 0.35);
      g.add(rifle);
    } else if (kind === "bunker") {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.2, 2.0, 8), this.terranSteelMat);
      base.position.y = 1.0;
      base.castShadow = true;
      g.add(base);
      const roof = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 2.5, 0.75, 8), this.terranArmorMat);
      roof.position.y = 2.2;
      g.add(roof);
      const slit = new THREE.Mesh(new THREE.CylinderGeometry(2.68, 2.68, 0.32, 8), this.terranVisorMat);
      slit.position.y = 1.4;
      g.add(slit);
    } else {
      // Allied Siege Tank
      const hull = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.95, 3.4), this.terranSteelMat);
      hull.position.y = 0.65;
      hull.castShadow = true;
      g.add(hull);
      const turret = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.85, 2.1), this.terranArmorMat);
      turret.position.y = 1.35;
      g.add(turret);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 3.2, 8), this.terranSteelMat);
      barrel.rotation.x = Math.PI / 2 - 0.15;
      barrel.position.set(0, 1.6, -1.9);
      g.add(barrel);
    }
    return g;
  }

  private spawnPack(kind: EnemyUnitKind, cx: number, cz: number, count: number, spread: number): void {
    for (let i = 0; i < count; i++) {
      const a = (i / Math.max(1, count)) * Math.PI * 2 + (this.nextId % 7) * 0.3;
      const r = count === 1 ? 0 : (0.28 + ((i * 37) % 100) / 135) * spread;
      const x = clamp(cx + Math.cos(a) * r, -118, 118);
      const z = clamp(cz + Math.sin(a) * r, -118, 118);
      const mesh = this.buildEnemyMesh(kind);
      mesh.position.set(x, getLostTempleMapHeight(x, z), z);
      this.group.add(mesh);

      const hp = kind === "zergling" ? 28 : kind === "hydralisk" ? 65 : 220;
      const hitRadius = kind === "zergling" ? 1.5 : kind === "hydralisk" ? 2.1 : 3.2;
      const mineralReward = kind === "zergling" ? 8 : kind === "hydralisk" ? 20 : 55;
      const gasReward = kind === "zergling" ? 0 : kind === "hydralisk" ? 6 : 22;

      this.enemies.push({
        id: this.nextId++,
        kind,
        mesh,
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
        mineralReward,
        gasReward,
      });
    }
  }

  private spawnStructure(kind: EnemyStructureKind, x: number, z: number, baseId?: BaseId): void {
    const { mesh, hpFill } = this.buildStructureMesh(kind);
    mesh.position.set(x, getLostTempleMapHeight(x, z), z);
    this.group.add(mesh);

    const maxHp = kind === "hive" ? 480 : kind === "hatchery" ? 320 : 120;
    const hitRadius = kind === "hive" ? 7.5 : kind === "hatchery" ? 6.0 : 3.0;
    const mineralReward = kind === "hive" ? 160 : kind === "hatchery" ? 120 : 40;
    const gasReward = kind === "hive" ? 85 : kind === "hatchery" ? 60 : 15;

    this.structures.push({
      id: this.nextId++,
      kind,
      baseId,
      mesh,
      hpFill,
      x,
      z,
      hp: maxHp,
      maxHp,
      alive: true,
      hitRadius,
      mineralReward,
      gasReward,
      respawnTimer: 0,
      fireCooldown: 1.0,
    });
  }

  spawnMarineSquad(x: number, z: number): FriendlyUnit[] {
    const created: FriendlyUnit[] = [];
    const offsets: [number, number][] = [
      [-3.2, -3.5],
      [3.2, -3.5],
      [-1.8, -6.0],
      [1.8, -6.0],
    ];
    for (const [dx, dz] of offsets) {
      const fx = clamp(x + dx, -115, 115);
      const fz = clamp(z + dz, -115, 115);
      const mesh = this.buildFriendlyMesh("marine");
      mesh.position.set(fx, getLostTempleMapHeight(fx, fz), fz);
      this.group.add(mesh);
      const unit: FriendlyUnit = {
        id: this.nextId++,
        kind: "marine",
        mesh,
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

  spawnBunker(x: number, z: number): FriendlyUnit {
    const bx = clamp(x + ((this.friendlies.length % 2 === 0 ? -1 : 1) * 7.5), -114, 114);
    const bz = clamp(z - 6.5, -114, 114);
    const mesh = this.buildFriendlyMesh("bunker");
    mesh.position.set(bx, getLostTempleMapHeight(bx, bz), bz);
    this.group.add(mesh);
    const unit: FriendlyUnit = {
      id: this.nextId++,
      kind: "bunker",
      mesh,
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

  spawnAlliedTank(x: number, z: number): FriendlyUnit {
    const count = this.friendlies.filter((f) => f.alive && f.kind === "tank").length;
    const side = count % 2 === 0 ? -1 : 1;
    const tx = clamp(x + side * (6.5 + Math.floor(count / 2) * 4.5), -114, 114);
    const tz = clamp(z + 2.5, -114, 114);
    const mesh = this.buildFriendlyMesh("tank");
    mesh.position.set(tx, getLostTempleMapHeight(tx, tz), tz);
    this.group.add(mesh);
    const unit: FriendlyUnit = {
      id: this.nextId++,
      kind: "tank",
      mesh,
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

  private spawnTracer(start: THREE.Vector3, end: THREE.Vector3, colorHex: number): void {
    if (this.tracers.length > 48) return;
    const mesh = new THREE.Mesh(
      this.tracerGeo,
      new THREE.MeshBasicMaterial({ color: colorHex }),
    );
    mesh.position.copy(start);
    mesh.lookAt(end);
    this.group.add(mesh);
    this.tracers.push({ mesh, start: start.clone(), end: end.clone(), t: 0, duration: 0.22 });
  }

  /**
   * Resolves a player Siege Tank or Nuclear golf-shot impact against all Zerg units & structures.
   */
  applyArtilleryImpact(
    impactX: number,
    impactZ: number,
    baseRadiusM: number,
    damageScale = 1.0,
    isNuke = false,
  ): ImpactOutcome {
    const radius = isNuke ? baseRadiusM * 2.6 : baseRadiusM;
    const unitDamage = (isNuke ? 650 : 120) * damageScale;
    const structDamage = (isNuke ? 460 : 145) * damageScale;

    let kills = 0;
    let zerglingsKilled = 0;
    let hydralisksKilled = 0;
    let ultralisksKilled = 0;
    let structuresDestroyed = 0;
    let mineralsEarned = 0;
    let gasEarned = 0;
    let directHit = false;
    const basesCaptured: BaseId[] = [];
    const killedPositions: THREE.Vector3[] = [];
    const destroyedStructurePositions: THREE.Vector3[] = [];

    for (const u of this.enemies) {
      if (!u.alive) continue;
      const d = Math.hypot(u.x - impactX, u.z - impactZ);
      if (d <= radius + u.hitRadius) {
        if (d <= u.hitRadius + 3.2) directHit = true;
        const falloff = isNuke ? 1.0 : clamp(1 - (d / (radius + u.hitRadius)) * 0.65, 0.35, 1.0);
        u.hp -= unitDamage * falloff;
        if (u.hp <= 0) {
          u.alive = false;
          u.mesh.visible = false;
          kills++;
          if (u.kind === "zergling") zerglingsKilled++;
          else if (u.kind === "hydralisk") hydralisksKilled++;
          else ultralisksKilled++;
          mineralsEarned += u.mineralReward;
          gasEarned += u.gasReward;
          killedPositions.push(new THREE.Vector3(u.x, getLostTempleMapHeight(u.x, u.z) + 0.7, u.z));
        }
      }
    }

    for (const s of this.structures) {
      if (!s.alive) continue;
      const d = Math.hypot(s.x - impactX, s.z - impactZ);
      if (d <= radius + s.hitRadius) {
        if (d <= s.hitRadius + 4.5) directHit = true;
        const falloff = isNuke ? 1.0 : clamp(1 - (d / (radius + s.hitRadius)) * 0.55, 0.45, 1.0);
        s.hp -= structDamage * falloff;
        this.updateStructureHpBar(s);
        if (s.hp <= 0) {
          s.alive = false;
          s.mesh.visible = false;
          s.respawnTimer = this.modeKind === "range" ? 8.0 : 0;
          structuresDestroyed++;
          mineralsEarned += s.mineralReward;
          gasEarned += s.gasReward;
          if (s.baseId) basesCaptured.push(s.baseId);
          destroyedStructurePositions.push(new THREE.Vector3(s.x, getLostTempleMapHeight(s.x, s.z) + 2.0, s.z));
        }
      }
    }

    return {
      kills,
      zerglingsKilled,
      hydralisksKilled,
      ultralisksKilled,
      structuresDestroyed,
      basesCaptured,
      mineralsEarned,
      gasEarned,
      directHit,
      killedPositions,
      destroyedStructurePositions,
    };
  }

  /**
   * Fires synchronized extra artillery rounds from every deployed allied Siege Tank!
   */
  fireAlliedTankVolley(targetX: number, targetZ: number): ImpactOutcome | null {
    const tanks = this.friendlies.filter((f) => f.alive && f.kind === "tank");
    if (tanks.length === 0) return null;

    let combined: ImpactOutcome = {
      kills: 0,
      zerglingsKilled: 0,
      hydralisksKilled: 0,
      ultralisksKilled: 0,
      structuresDestroyed: 0,
      basesCaptured: [],
      mineralsEarned: 0,
      gasEarned: 0,
      directHit: false,
      killedPositions: [],
      destroyedStructurePositions: [],
    };

    for (let i = 0; i < tanks.length; i++) {
      const tank = tanks[i];
      const ox = targetX + Math.cos(i * 2.1) * 4.2;
      const oz = targetZ + Math.sin(i * 2.1) * 4.2;
      const from = new THREE.Vector3(tank.x, getLostTempleMapHeight(tank.x, tank.z) + 1.8, tank.z);
      const to = new THREE.Vector3(ox, getLostTempleMapHeight(ox, oz) + 0.6, oz);
      this.spawnTracer(from, to, 0xfbbf24);
      const res = this.applyArtilleryImpact(ox, oz, 10.5, 0.72, false);
      combined.kills += res.kills;
      combined.zerglingsKilled += res.zerglingsKilled;
      combined.hydralisksKilled += res.hydralisksKilled;
      combined.ultralisksKilled += res.ultralisksKilled;
      combined.structuresDestroyed += res.structuresDestroyed;
      combined.basesCaptured.push(...res.basesCaptured);
      combined.mineralsEarned += res.mineralsEarned;
      combined.gasEarned += res.gasEarned;
      combined.directHit = combined.directHit || res.directHit;
      combined.killedPositions.push(...res.killedPositions);
      combined.destroyedStructurePositions.push(...res.destroyedStructurePositions);
    }

    return combined;
  }

  private updateStructureHpBar(s: EnemyStructure): void {
    const ratio = clamp(s.hp / s.maxHp, 0, 1);
    s.hpFill.scale.x = Math.max(0.001, ratio);
    s.hpFill.position.x = -(1 - ratio) * 2.7;
    const mat = s.hpFill.material as THREE.MeshBasicMaterial;
    mat.color.setHex(ratio > 0.55 ? 0xe879f9 : ratio > 0.25 ? 0xf59e0b : 0xef4444);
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
    return this.structures.filter((s) => s.alive && (s.kind === "hatchery" || s.kind === "hive") && s.baseId).length;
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

  update(dt: number, elapsed: number, playerX: number, playerZ: number): { autoKills: number; minerals: number; gas: number } {
    let autoKills = 0;
    let minerals = 0;
    let gas = 0;

    // 1. Update tracers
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

    // 2. Periodic reinforcements
    this.spawnTimer += dt;
    if (this.modeKind === "conquest") {
      // Surviving Hatcheries periodically send small Zergling counter-attack squads
      if (this.spawnTimer >= 11.0 && this.aliveEnemyCount() < 95) {
        this.spawnTimer = 0;
        const aliveBases = this.structures.filter((s) => s.alive && (s.kind === "hatchery" || s.kind === "hive"));
        if (aliveBases.length > 0) {
          const src = aliveBases[Math.floor(elapsed) % aliveBases.length];
          this.spawnPack("zergling", src.x * 0.85, src.z * 0.85, 5, 6);
          for (let i = this.enemies.length - 5; i < this.enemies.length; i++) {
            if (this.enemies[i]) this.enemies[i].aggro = true;
          }
        }
      }
    } else {
      // Range mode: keep Zergling waves & target Hatcheries continuously replenished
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
      if (this.spawnTimer >= 5.5 && this.aliveEnemyCount() < 75) {
        this.spawnTimer = 0;
        this.rangeWave++;
        const distChoices = [50, 100, 150, 200];
        const d = distChoices[this.rangeWave % distChoices.length];
        const rx = ((this.rangeWave * 17) % 32) - 16;
        this.spawnPack("zergling", rx, RANGE_TEE_POS.z - d, 10, 11);
        if (this.rangeWave % 2 === 0) {
          this.spawnPack("hydralisk", -rx * 0.6, RANGE_TEE_POS.z - Math.min(180, d + 15), 2, 6);
        }
      }
    }

    // 3. Friendly Marines & Bunkers fight nearby Zerg!
    for (const f of this.friendlies) {
      if (!f.alive) continue;
      f.fireCooldown = Math.max(0, f.fireCooldown - dt);

      // Find nearest alive enemy unit or structure
      let bestUnit: EnemyUnit | null = null;
      let bestUnitDist = 9999;
      for (const u of this.enemies) {
        if (!u.alive) continue;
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

      const range = f.kind === "bunker" ? 34 : f.kind === "tank" ? 42 : 24;

      if (bestUnit && bestUnitDist <= range) {
        f.mesh.rotation.y = Math.atan2(bestUnit.x - f.x, bestUnit.z - f.z);
        if (f.fireCooldown <= 0) {
          f.fireCooldown = f.kind === "bunker" ? 0.32 : f.kind === "tank" ? 1.8 : 0.48;
          const from = new THREE.Vector3(f.x, getLostTempleMapHeight(f.x, f.z) + 1.3, f.z);
          const to = new THREE.Vector3(bestUnit.x, getLostTempleMapHeight(bestUnit.x, bestUnit.z) + 0.6, bestUnit.z);
          this.spawnTracer(from, to, f.kind === "tank" ? 0xfbbf24 : 0x38bdf8);
          bestUnit.hp -= f.kind === "bunker" ? 20 : f.kind === "tank" ? 45 : 14;
          if (bestUnit.hp <= 0) {
            bestUnit.alive = false;
            bestUnit.mesh.visible = false;
            autoKills++;
            minerals += bestUnit.mineralReward;
            gas += bestUnit.gasReward;
          }
        }
      } else if (f.kind === "marine") {
        // Marines march toward nearest enemy unit or enemy structure!
        const tx = bestUnit ? bestUnit.x : bestStruct ? bestStruct.x : 0;
        const tz = bestUnit ? bestUnit.z : bestStruct ? bestStruct.z : 0;
        const dx = tx - f.x;
        const dz = tz - f.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 14) {
          const spd = 6.2;
          f.x = clamp(f.x + (dx / dist) * spd * dt, -116, 116);
          f.z = clamp(f.z + (dz / dist) * spd * dt, -116, 116);
          f.mesh.position.set(f.x, getLostTempleMapHeight(f.x, f.z), f.z);
          f.mesh.rotation.y = Math.atan2(dx, dz);
        } else if (bestStruct && bestStructDist <= 24 && f.fireCooldown <= 0) {
          f.fireCooldown = 0.55;
          const from = new THREE.Vector3(f.x, getLostTempleMapHeight(f.x, f.z) + 1.3, f.z);
          const to = new THREE.Vector3(bestStruct.x, getLostTempleMapHeight(bestStruct.x, bestStruct.z) + 1.8, bestStruct.z);
          this.spawnTracer(from, to, 0x38bdf8);
          bestStruct.hp -= 12;
          this.updateStructureHpBar(bestStruct);
          if (bestStruct.hp <= 0) {
            bestStruct.alive = false;
            bestStruct.mesh.visible = false;
            minerals += bestStruct.mineralReward;
            gas += bestStruct.gasReward;
          }
        }
      }
    }

    // 4. Enemy Zerg organic movement & skirmish behavior
    for (const u of this.enemies) {
      if (!u.alive) continue;
      u.fireCooldown = Math.max(0, u.fireCooldown - dt);

      if (this.modeKind === "range") {
        // Patrol / swarm visibly inside their distance zone
        const orbitX = u.homeX + Math.sin(elapsed * 0.85 + u.phase) * 5.2;
        const orbitZ = u.homeZ + Math.cos(elapsed * 0.72 + u.phase) * 3.8;
        const dx = orbitX - u.x;
        const dz = orbitZ - u.z;
        u.x += dx * Math.min(1, dt * 1.8);
        u.z += dz * Math.min(1, dt * 1.8);
        u.mesh.position.set(u.x, getLostTempleMapHeight(u.x, u.z) + Math.abs(Math.sin(elapsed * 9 + u.phase)) * 0.14, u.z);
        u.mesh.rotation.y = Math.atan2(dx, dz);
        continue;
      }

      // Conquest: look for nearby Terran Marines/Bunkers or aggro toward Central Temple / player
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
      let spd = u.kind === "zergling" ? 4.4 : u.kind === "hydralisk" ? 2.8 : 2.2;

      if (targetF) {
        gx = targetF.x;
        gz = targetF.z;
        spd *= 1.45;
        if (bestFDist < 3.2 && u.fireCooldown <= 0) {
          u.fireCooldown = 0.9;
          targetF.hp -= u.kind === "ultralisk" ? 28 : u.kind === "hydralisk" ? 12 : 7;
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
      if (dist > 1.2) {
        u.x = clamp(u.x + (dx / dist) * spd * dt, -118, 118);
        u.z = clamp(u.z + (dz / dist) * spd * dt, -118, 118);
        u.mesh.rotation.y = Math.atan2(dx, dz);
      }
      const hop = u.kind === "zergling" ? Math.abs(Math.sin(elapsed * 10 + u.phase)) * 0.14 : 0;
      u.mesh.position.set(u.x, getLostTempleMapHeight(u.x, u.z) + hop, u.z);
    }

    return { autoKills, minerals, gas };
  }
}

