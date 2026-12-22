import * as THREE from "three";
import { getLostTempleMapHeight, LOST_TEMPLE_BASES, RANGE_TEE_POS, type BaseId } from "./mapLayout";
import { getTerranHazardTexture, getTerranSteelTextures, getZergChitinTextures } from "./scTextures";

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
  hpFill?: THREE.Mesh;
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
  mineralReward: number;
  gasReward: number;
};

export type EnemyStructure = {
  id: number;
  kind: EnemyStructureKind;
  baseId?: BaseId;
  mesh: THREE.Group;
  hpFill: THREE.Mesh;
  hpWidth: number;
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
  hpFill?: THREE.Mesh;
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

type SunkenSpine = {
  mesh: THREE.Mesh;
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

function makeSegmentedBarTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 16;
  const ctx = canvas.getContext?.("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, 128, 16);
  // Crisp StarCraft Brood War vertical segment dividers
  ctx.fillStyle = "rgba(10,15,24,0.85)";
  for (let x = 16; x < 128; x += 16) {
    ctx.fillRect(x - 1, 0, 2, 16);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export class ConquestSim {
  readonly group = new THREE.Group();
  readonly enemies: EnemyUnit[] = [];
  readonly structures: EnemyStructure[] = [];
  readonly friendlies: FriendlyUnit[] = [];

  private readonly tracers: TracerBolt[] = [];
  private readonly sunkenSpines: SunkenSpine[] = [];
  private nextId = 1;
  private spawnTimer = 0;
  private rangeWave = 1;
  private modeKind: "conquest" | "range" = "conquest";

  // Shared procedural PBR materials for glossy wet Zerg chitin & riveted Terran steel
  private readonly zergChitinTex = getZergChitinTextures();
  private readonly terranSteelTex = getTerranSteelTextures();
  private readonly terranHazardTex = getTerranHazardTexture();

  private readonly zergCarapaceMat = new THREE.MeshStandardMaterial({
    color: 0x7e22ce,
    ...(this.zergChitinTex ? { map: this.zergChitinTex.map, bumpMap: this.zergChitinTex.bumpMap, bumpScale: 0.22 } : {}),
    roughness: 0.32,
    metalness: 0.14,
  });
  private readonly zergBrownCarapaceMat = new THREE.MeshStandardMaterial({
    color: 0x6b2e46,
    ...(this.zergChitinTex ? { map: this.zergChitinTex.map, bumpMap: this.zergChitinTex.bumpMap, bumpScale: 0.24 } : {}),
    roughness: 0.36,
    metalness: 0.12,
  });
  private readonly zergFleshMat = new THREE.MeshStandardMaterial({ color: 0x9f1239, roughness: 0.44, metalness: 0.08 });
  private readonly zergClawMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.34 });
  private readonly zergHiveMat = new THREE.MeshStandardMaterial({
    color: 0x581c87,
    ...(this.zergChitinTex ? { map: this.zergChitinTex.map, bumpMap: this.zergChitinTex.bumpMap, bumpScale: 0.3 } : {}),
    roughness: 0.38,
    metalness: 0.14,
  });
  private readonly zergGlowMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xd97706,
    emissiveIntensity: 0.85,
  });
  private readonly zergEyeMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
  private readonly zergRedEyeMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });

  private readonly terranArmorMat = new THREE.MeshStandardMaterial({
    color: 0x2563eb,
    emissive: 0x1d4ed8,
    emissiveIntensity: 0.28,
    metalness: 0.64,
    roughness: 0.28,
  });
  private readonly terranSteelMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    ...(this.terranSteelTex ? { map: this.terranSteelTex.map, bumpMap: this.terranSteelTex.bumpMap, bumpScale: 0.18 } : {}),
    metalness: 0.74,
    roughness: 0.30,
  });
  private readonly terranHazardMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    ...(this.terranHazardTex ? { map: this.terranHazardTex } : { color: 0xeab308 }),
    metalness: 0.38,
    roughness: 0.45,
  });
  private readonly terranInsigniaMat = new THREE.MeshBasicMaterial({ color: 0xf1f5f9 });
  private readonly terranDarkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.8, roughness: 0.34 });
  private readonly terranVisorMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  private readonly muzzleFlashMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });

  private readonly selTerranMat = new THREE.MeshBasicMaterial({
    color: 0x22c55e,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
  });
  private readonly selZergMat = new THREE.MeshBasicMaterial({
    color: 0xef4444,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
  });

  private readonly lingBodyGeo = new THREE.SphereGeometry(0.62, 7, 5);
  private readonly lingHeadGeo = new THREE.BoxGeometry(0.50, 0.36, 0.62);
  private readonly lingClawGeo = new THREE.ConeGeometry(0.14, 0.76, 4);
  private readonly lingSpineGeo = new THREE.ConeGeometry(0.12, 0.42, 4);
  private readonly tracerGeo = new THREE.BoxGeometry(0.14, 0.14, 2.0);
  private readonly acidNeedleGeo = new THREE.ConeGeometry(0.11, 1.8, 5);
  private readonly sunkenSpikeGeo = new THREE.ConeGeometry(0.45, 3.6, 5);

  private readonly hpBgMat = new THREE.MeshBasicMaterial({ color: 0x050a14, side: THREE.DoubleSide });
  private readonly hpSegTex: THREE.CanvasTexture | null;

  constructor() {
    this.hpSegTex = makeSegmentedBarTexture();
    this.acidNeedleGeo.rotateX(Math.PI / 2);
  }

  private addSelectionCircle(parent: THREE.Group, radius: number, isTerran: boolean): void {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(radius * 0.85, radius, 24),
      isTerran ? this.selTerranMat : this.selZergMat,
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.12;
    parent.add(ring);
  }

  private addStarCraftHealthBar(parent: THREE.Group, y: number, width: number): THREE.Mesh {
    const bg = new THREE.Mesh(new THREE.PlaneGeometry(width + 0.24, 0.62), this.hpBgMat);
    bg.position.set(0, y, 0);
    parent.add(bg);

    const fillMat = new THREE.MeshBasicMaterial({
      color: 0x22c55e,
      ...(this.hpSegTex ? { map: this.hpSegTex } : {}),
      side: THREE.DoubleSide,
    });
    const hpFill = new THREE.Mesh(new THREE.PlaneGeometry(width, 0.44), fillMat);
    hpFill.position.set(0, y, 0.04);
    parent.add(hpFill);
    return hpFill;
  }

  private updateHealthBarVisual(hpFill: THREE.Mesh | undefined, width: number, hp: number, maxHp: number): void {
    if (!hpFill) return;
    const ratio = clamp(hp / Math.max(1, maxHp), 0, 1);
    hpFill.scale.x = Math.max(0.001, ratio);
    hpFill.position.x = -(1 - ratio) * (width * 0.5);
    const mat = hpFill.material as THREE.MeshBasicMaterial;
    // Classic StarCraft green -> yellow -> red health bar progression
    mat.color.setHex(ratio > 0.55 ? 0x22c55e : ratio > 0.25 ? 0xfacc15 : 0xef4444);
  }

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
    for (const sp of this.sunkenSpines) this.group.remove(sp.mesh);
    this.enemies.length = 0;
    this.structures.length = 0;
    this.friendlies.length = 0;
    this.tracers.length = 0;
    this.sunkenSpines.length = 0;
  }

  private buildEnemyMesh(kind: EnemyUnitKind): { mesh: THREE.Group; hpFill?: THREE.Mesh; hpWidth?: number } {
    const g = new THREE.Group();
    if (kind === "zergling") {
      // Unmistakable low-slung quadrupedal Brood War Zergling at dense 0.42x swarm scale
      const sub = new THREE.Group();
      const body = new THREE.Mesh(this.lingBodyGeo, this.zergBrownCarapaceMat);
      body.position.set(0, 0.56, 0);
      body.scale.set(0.95, 0.68, 1.45);
      sub.add(body);

      const abdo = new THREE.Mesh(this.lingBodyGeo, this.zergCarapaceMat);
      abdo.position.set(0, 0.50, -0.82);
      abdo.scale.set(0.7, 0.55, 0.9);
      sub.add(abdo);

      // Spiked dorsal ridge
      for (const sz of [-0.35, 0.15]) {
        const spine = new THREE.Mesh(this.lingSpineGeo, this.zergClawMat);
        spine.position.set(0, 0.98, sz);
        spine.rotation.x = -0.35;
        sub.add(spine);
      }

      const head = new THREE.Mesh(this.lingHeadGeo, this.zergFleshMat);
      head.position.set(0, 0.66, 0.85);
      sub.add(head);

      // Twin curved scythe arms
      for (const side of [-1, 1]) {
        const claw = new THREE.Mesh(this.lingClawGeo, this.zergClawMat);
        claw.position.set(side * 0.52, 0.68, 0.88);
        claw.rotation.x = Math.PI * 0.38;
        claw.rotation.z = side * -0.22;
        sub.add(claw);
      }
      sub.scale.setScalar(0.42);
      g.add(sub);
      this.addSelectionCircle(g, 0.85, false);
      return { mesh: g };
    } else if (kind === "hydralisk") {
      // Sinuous upright serpentine cobra Brood War Hydralisk
      const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.78, 0.65, 8), this.zergBrownCarapaceMat);
      tail.position.set(0, 0.32, -0.25);
      g.add(tail);

      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.58, 1.85, 8), this.zergCarapaceMat);
      torso.position.set(0, 1.25, 0.1);
      torso.rotation.x = 0.22;
      torso.castShadow = true;
      g.add(torso);

      // Ribbed cobra armored head crest
      const crest = new THREE.Mesh(new THREE.ConeGeometry(0.92, 1.15, 6), this.zergBrownCarapaceMat);
      crest.position.set(0, 2.25, 0.25);
      crest.scale.set(1.25, 1.0, 0.65);
      crest.rotation.x = 0.32;
      g.add(crest);

      const face = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.42, 0.65), this.zergFleshMat);
      face.position.set(0, 2.15, 0.55);
      g.add(face);
      for (const side of [-1, 1]) {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.11, 5, 4), this.zergEyeMat);
        eye.position.set(side * 0.22, 2.24, 0.84);
        g.add(eye);
      }

      // Twin curved bone scythe limbs
      for (const side of [-1, 1]) {
        const scythe = new THREE.Mesh(new THREE.ConeGeometry(0.16, 1.35, 5), this.zergClawMat);
        scythe.position.set(side * 0.72, 1.55, 0.58);
        scythe.rotation.x = Math.PI * 0.45;
        scythe.rotation.z = side * -0.35;
        g.add(scythe);
      }

      this.addSelectionCircle(g, 1.35, false);
      return { mesh: g };
    } else {
      // Massive hulking Brood War Ultralisk with giant ivory Kaiser Blades & segmented health bar!
      const body = new THREE.Mesh(new THREE.BoxGeometry(3.1, 2.2, 4.0), this.zergBrownCarapaceMat);
      body.position.set(0, 1.65, 0);
      body.castShadow = true;
      g.add(body);

      // Ribbed chitinous armor back plates
      for (const bz of [-1.0, 0, 1.0]) {
        const plate = new THREE.Mesh(new THREE.BoxGeometry(3.35, 0.52, 0.8), this.zergCarapaceMat);
        plate.position.set(0, 2.85, bz);
        g.add(plate);
      }

      // 4 heavy stomping legs
      for (const lx of [-1.45, 1.45]) {
        for (const lz of [-1.3, 1.3]) {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.55, 1.35, 6), this.zergHiveMat);
          leg.position.set(lx, 0.68, lz);
          g.add(leg);
        }
      }

      const head = new THREE.Mesh(new THREE.BoxGeometry(1.75, 1.35, 1.45), this.zergFleshMat);
      head.position.set(0, 1.55, 2.35);
      g.add(head);
      for (const side of [-1, 1]) {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.22, 6, 5), this.zergRedEyeMat);
        eye.position.set(side * 0.52, 1.8, 3.05);
        g.add(eye);
      }

      // Huge forward-curving ivory Kaiser Blades!
      for (const side of [-1, 1]) {
        const blade = new THREE.Mesh(new THREE.ConeGeometry(0.45, 3.6, 5), this.zergClawMat);
        blade.position.set(side * 1.95, 1.55, 2.65);
        blade.rotation.x = Math.PI * 0.44;
        blade.rotation.z = side * -0.28;
        blade.castShadow = true;
        g.add(blade);
      }

      this.addSelectionCircle(g, 3.3, false);
      const hpWidth = 3.8;
      const hpFill = this.addStarCraftHealthBar(g, 4.3, hpWidth);
      return { mesh: g, hpFill, hpWidth };
    }
  }

  private buildStructureMesh(kind: EnemyStructureKind): { mesh: THREE.Group; hpFill: THREE.Mesh; hpWidth: number } {
    const g = new THREE.Group();
    if (kind === "hatchery" || kind === "hive") {
      const isHive = kind === "hive";
      const s = isHive ? 1.36 : 1.02;

      // Ribbed chitinous purple-brown carapace shell
      const mound = new THREE.Mesh(new THREE.CylinderGeometry(4.3 * s, 6.2 * s, 2.8 * s, 10), this.zergHiveMat);
      mound.position.y = 1.4 * s;
      mound.castShadow = true;
      g.add(mound);

      // Fleshy crimson inner core
      const core = new THREE.Mesh(new THREE.SphereGeometry(3.0 * s, 10, 8), this.zergFleshMat);
      core.position.y = 2.65 * s;
      core.scale.set(1.18, 0.72, 1.18);
      g.add(core);

      // Curved bone/chitin ribs wrapping the Hatchery / towering Hive!
      const ribCount = isHive ? 8 : 5;
      for (let i = 0; i < ribCount; i++) {
        const a = (i / ribCount) * Math.PI * 2;
        const spireH = isHive ? 6.2 * s : 4.2 * s;
        const spire = new THREE.Mesh(
          new THREE.ConeGeometry(0.85 * s, spireH, 6),
          i % 2 === 0 ? this.zergBrownCarapaceMat : this.zergClawMat,
        );
        spire.position.set(Math.cos(a) * 3.5 * s, spireH * 0.45 + 1.2 * s, Math.sin(a) * 3.5 * s);
        spire.rotation.z = Math.cos(a) * (isHive ? 0.34 : -0.26);
        spire.rotation.x = -Math.sin(a) * (isHive ? 0.34 : -0.26);
        spire.castShadow = true;
        g.add(spire);
      }

      // Pulsating glowing amber/magenta organic core sac
      const sac = new THREE.Mesh(new THREE.SphereGeometry(1.45 * s, 8, 6), this.zergGlowMat);
      sac.position.y = (isHive ? 5.1 : 4.1) * s;
      sac.name = "pulse-core";
      g.add(sac);

      this.addSelectionCircle(g, 6.8 * s, false);
    } else {
      // Sunken Colony defensive turret with curved fleshy spike tentacles
      const base = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 2.75, 1.5, 8), this.zergHiveMat);
      base.position.y = 0.75;
      base.castShadow = true;
      g.add(base);

      const core = new THREE.Mesh(new THREE.SphereGeometry(1.45, 8, 6), this.zergFleshMat);
      core.position.y = 1.65;
      g.add(core);

      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + 0.4;
        const tent = new THREE.Mesh(new THREE.ConeGeometry(0.38, 2.6, 5), this.zergBrownCarapaceMat);
        tent.position.set(Math.cos(a) * 1.15, 2.5, Math.sin(a) * 1.15);
        tent.rotation.z = -Math.cos(a) * 0.45;
        tent.rotation.x = Math.sin(a) * 0.45;
        g.add(tent);
      }

      const centralSpike = new THREE.Mesh(new THREE.ConeGeometry(0.45, 2.4, 5), this.zergClawMat);
      centralSpike.position.y = 2.85;
      g.add(centralSpike);

      this.addSelectionCircle(g, 3.1, false);
    }

    // Crisp segmented StarCraft Health Bar
    const barY = kind === "hive" ? 9.8 : kind === "hatchery" ? 7.2 : 5.0;
    const hpWidth = kind === "sunken" ? 3.8 : 5.8;
    const hpFill = this.addStarCraftHealthBar(g, barY, hpWidth);

    return { mesh: g, hpFill, hpWidth };
  }

  private buildFriendlyMesh(kind: FriendlyUnitKind): {
    mesh: THREE.Group;
    hpFill?: THREE.Mesh;
    hpWidth?: number;
    muzzleFlash?: THREE.Mesh;
  } {
    const g = new THREE.Group();
    if (kind === "marine") {
      // Unmistakable chunky CMC-300 Powered Armor Space Marine!
      // Armored boots / legs
      for (const lx of [-0.22, 0.22]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.19, 0.62, 6), this.terranArmorMat);
        leg.position.set(lx, 0.31, 0);
        g.add(leg);
      }
      // Bulky chest torso
      const chest = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.72, 0.56), this.terranArmorMat);
      chest.position.y = 0.94;
      chest.castShadow = true;
      g.add(chest);
      // Iconic oversized curved CMC-300 shoulder pauldrons with white insignia trim!
      for (const sx of [-0.54, 0.54]) {
        const pauldron = new THREE.Mesh(new THREE.SphereGeometry(0.34, 8, 6), this.terranArmorMat);
        pauldron.position.set(sx, 1.18, 0.02);
        pauldron.scale.set(1.08, 0.92, 1.18);
        g.add(pauldron);
        const trim = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.34), this.terranInsigniaMat);
        trim.position.set(sx * 1.48, 1.22, 0.02);
        g.add(trim);
      }
      // Twin backpack thrusters
      const pack = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.62, 0.32), this.terranSteelMat);
      pack.position.set(0, 1.05, -0.38);
      g.add(pack);
      // Visored space-marine dome helmet
      const helm = new THREE.Mesh(new THREE.SphereGeometry(0.30, 8, 6), this.terranSteelMat);
      helm.position.y = 1.48;
      g.add(helm);
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.16, 0.18), this.terranVisorMat);
      visor.position.set(0, 1.50, 0.24);
      g.add(visor);
      // C-14 Impaler Gauss Rifle + rapid yellow muzzle flash!
      const rifle = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.20, 1.15), this.terranDarkMat);
      rifle.position.set(0.38, 0.98, 0.45);
      g.add(rifle);

      const muzzleFlash = new THREE.Mesh(new THREE.SphereGeometry(0.24, 6, 5), this.muzzleFlashMat);
      muzzleFlash.position.set(0.38, 0.98, 1.12);
      muzzleFlash.visible = false;
      g.add(muzzleFlash);

      this.addSelectionCircle(g, 0.95, true);
      return { mesh: g, muzzleFlash };
    } else if (kind === "bunker") {
      // Reinforced octagonal Terran Bunker with sloped armor ribs & glowing firing slits
      const hazBase = new THREE.Mesh(new THREE.CylinderGeometry(3.3, 3.65, 0.45, 8), this.terranHazardMat);
      hazBase.position.y = 0.22;
      g.add(hazBase);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(2.7, 3.35, 1.85, 8), this.terranSteelMat);
      base.position.y = 1.2;
      base.castShadow = true;
      g.add(base);
      const roof = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 2.65, 0.8, 8), this.terranArmorMat);
      roof.position.y = 2.3;
      g.add(roof);
      const hatch = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.05, 0.28, 8), this.terranDarkMat);
      hatch.position.y = 2.75;
      g.add(hatch);
      const slit = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 2.8, 0.34, 8), this.terranVisorMat);
      slit.position.y = 1.48;
      g.add(slit);

      this.addSelectionCircle(g, 3.8, true);
      const hpWidth = 4.2;
      const hpFill = this.addStarCraftHealthBar(g, 3.9, hpWidth);
      return { mesh: g, hpFill, hpWidth };
    } else {
      // Allied Arclite Siege Tank matching the player Command Tank silhouette!
      const hull = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.95, 3.6), this.terranSteelMat);
      hull.position.y = 0.72;
      hull.castShadow = true;
      g.add(hull);
      for (const sx of [-1.62, 1.62]) {
        const tread = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.8, 3.9), this.terranDarkMat);
        tread.position.set(sx, 0.42, 0);
        g.add(tread);
        const stab = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.34, 0.88), this.terranHazardMat);
        stab.position.set(sx * 1.25, 0.22, -1.1);
        g.add(stab);
      }
      const turret = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.85, 2.2), this.terranArmorMat);
      turret.position.y = 1.45;
      g.add(turret);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.26, 3.5, 8), this.terranDarkMat);
      barrel.rotation.x = Math.PI / 2 - 0.15;
      barrel.position.set(0, 1.72, -2.05);
      g.add(barrel);

      this.addSelectionCircle(g, 3.1, true);
      const hpWidth = 3.8;
      const hpFill = this.addStarCraftHealthBar(g, 3.3, hpWidth);
      return { mesh: g, hpFill, hpWidth };
    }
  }

  private spawnPack(kind: EnemyUnitKind, cx: number, cz: number, count: number, spread: number): void {
    for (let i = 0; i < count; i++) {
      const a = (i / Math.max(1, count)) * Math.PI * 2 + (this.nextId % 7) * 0.3;
      const r = count === 1 ? 0 : (0.28 + ((i * 37) % 100) / 135) * spread;
      const x = clamp(cx + Math.cos(a) * r, -118, 118);
      const z = clamp(cz + Math.sin(a) * r, -118, 118);
      const built = this.buildEnemyMesh(kind);
      built.mesh.position.set(x, getLostTempleMapHeight(x, z), z);
      this.group.add(built.mesh);

      const hp = kind === "zergling" ? 28 : kind === "hydralisk" ? 65 : 220;
      const hitRadius = kind === "zergling" ? 1.5 : kind === "hydralisk" ? 2.1 : 3.2;
      const mineralReward = kind === "zergling" ? 8 : kind === "hydralisk" ? 20 : 55;
      const gasReward = kind === "zergling" ? 0 : kind === "hydralisk" ? 6 : 22;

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
        mineralReward,
        gasReward,
      });
    }
  }

  private spawnStructure(kind: EnemyStructureKind, x: number, z: number, baseId?: BaseId): void {
    const { mesh, hpFill, hpWidth } = this.buildStructureMesh(kind);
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
      hpWidth,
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
      [-3.4, -3.5],
      [3.4, -3.5],
      [-1.8, -6.2],
      [1.8, -6.2],
    ];
    for (const [dx, dz] of offsets) {
      const fx = clamp(x + dx, -115, 115);
      const fz = clamp(z + dz, -115, 115);
      const built = this.buildFriendlyMesh("marine");
      built.mesh.position.set(fx, getLostTempleMapHeight(fx, fz), fz);
      this.group.add(built.mesh);
      const unit: FriendlyUnit = {
        id: this.nextId++,
        kind: "marine",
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

  spawnBunker(x: number, z: number): FriendlyUnit {
    const bx = clamp(x + ((this.friendlies.length % 2 === 0 ? -1 : 1) * 7.5), -114, 114);
    const bz = clamp(z - 6.5, -114, 114);
    const built = this.buildFriendlyMesh("bunker");
    built.mesh.position.set(bx, getLostTempleMapHeight(bx, bz), bz);
    this.group.add(built.mesh);
    const unit: FriendlyUnit = {
      id: this.nextId++,
      kind: "bunker",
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

  spawnAlliedTank(x: number, z: number): FriendlyUnit {
    const count = this.friendlies.filter((f) => f.alive && f.kind === "tank").length;
    const side = count % 2 === 0 ? -1 : 1;
    const tx = clamp(x + side * (6.5 + Math.floor(count / 2) * 4.5), -114, 114);
    const tz = clamp(z + 2.5, -114, 114);
    const built = this.buildFriendlyMesh("tank");
    built.mesh.position.set(tx, getLostTempleMapHeight(tx, tz), tz);
    this.group.add(built.mesh);
    const unit: FriendlyUnit = {
      id: this.nextId++,
      kind: "tank",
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

  private spawnTracer(start: THREE.Vector3, end: THREE.Vector3, colorHex: number, isAcidNeedle = false): void {
    if (this.tracers.length > 56) return;
    const mesh = new THREE.Mesh(
      isAcidNeedle ? this.acidNeedleGeo : this.tracerGeo,
      new THREE.MeshBasicMaterial({ color: colorHex }),
    );
    mesh.position.copy(start);
    mesh.lookAt(end);
    this.group.add(mesh);
    this.tracers.push({ mesh, start: start.clone(), end: end.clone(), t: 0, duration: isAcidNeedle ? 0.3 : 0.2 });
  }

  private spawnSunkenSpineStrike(tx: number, tz: number): void {
    if (this.sunkenSpines.length > 16) return;
    const spike = new THREE.Mesh(this.sunkenSpikeGeo, this.zergClawMat);
    spike.position.set(tx, getLostTempleMapHeight(tx, tz) + 0.4, tz);
    this.group.add(spike);
    this.sunkenSpines.push({ mesh: spike, t: 0, duration: 0.42 });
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
        if (u.hpFill && u.hpWidth) {
          this.updateHealthBarVisual(u.hpFill, u.hpWidth, u.hp, u.maxHp);
        }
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

    // 1. Update tracers & Sunken Colony subterranean spines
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
    for (let i = this.sunkenSpines.length - 1; i >= 0; i--) {
      const sp = this.sunkenSpines[i];
      sp.t += dt;
      const p = clamp(sp.t / sp.duration, 0, 1);
      const scaleY = Math.sin(p * Math.PI);
      sp.mesh.scale.set(1, Math.max(0.05, scaleY), 1);
      if (sp.t >= sp.duration) {
        this.group.remove(sp.mesh);
        this.sunkenSpines.splice(i, 1);
      }
    }

    // 2. Organic Zerg structure heartbeat + Sunken Colony defense strikes
    for (const s of this.structures) {
      if (!s.alive) continue;
      if (s.kind === "hatchery" || s.kind === "hive") {
        const pulse = 1 + Math.sin(elapsed * 2.6 + s.id) * 0.035;
        s.mesh.scale.set(pulse, 1 / Math.sqrt(pulse), pulse);
      } else if (s.kind === "sunken" && this.modeKind === "conquest") {
        s.fireCooldown = Math.max(0, s.fireCooldown - dt);
        if (s.fireCooldown <= 0) {
          for (const f of this.friendlies) {
            if (!f.alive) continue;
            if (Math.hypot(f.x - s.x, f.z - s.z) <= 22) {
              s.fireCooldown = 1.65;
              this.spawnSunkenSpineStrike(f.x, f.z);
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

    // 4. Friendly Marines, Bunkers & Allied Tanks fight nearby Zerg with bright yellow Gauss rifle tracers!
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
          f.fireCooldown = f.kind === "bunker" ? 0.28 : f.kind === "tank" ? 1.8 : 0.42;
          f.flashTimer = 0.09;
          const from = new THREE.Vector3(f.x, getLostTempleMapHeight(f.x, f.z) + 1.25, f.z);
          const to = new THREE.Vector3(bestUnit.x, getLostTempleMapHeight(bestUnit.x, bestUnit.z) + 0.6, bestUnit.z);
          // Classic bright-yellow C-14 Impaler Gauss Rifle / Bunker / Siege Tank tracers!
          this.spawnTracer(from, to, f.kind === "tank" ? 0xf97316 : 0xfef08a);
          bestUnit.hp -= f.kind === "bunker" ? 20 : f.kind === "tank" ? 45 : 14;
          if (bestUnit.hpFill && bestUnit.hpWidth) {
            this.updateHealthBarVisual(bestUnit.hpFill, bestUnit.hpWidth, bestUnit.hp, bestUnit.maxHp);
          }
          if (bestUnit.hp <= 0) {
            bestUnit.alive = false;
            bestUnit.mesh.visible = false;
            autoKills++;
            minerals += bestUnit.mineralReward;
            gas += bestUnit.gasReward;
          }
        }
      } else if (f.kind === "marine") {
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
          f.fireCooldown = 0.5;
          f.flashTimer = 0.09;
          const from = new THREE.Vector3(f.x, getLostTempleMapHeight(f.x, f.z) + 1.25, f.z);
          const to = new THREE.Vector3(bestStruct.x, getLostTempleMapHeight(bestStruct.x, bestStruct.z) + 1.8, bestStruct.z);
          this.spawnTracer(from, to, 0xfef08a);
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

    // 5. Enemy Zerg movement, Hydralisk neon-green acid needle spines & Ultralisk stomping!
    for (const u of this.enemies) {
      if (!u.alive) continue;
      u.fireCooldown = Math.max(0, u.fireCooldown - dt);

      if (this.modeKind === "range") {
        const orbitX = u.homeX + Math.sin(elapsed * 0.85 + u.phase) * 5.2;
        const orbitZ = u.homeZ + Math.cos(elapsed * 0.72 + u.phase) * 3.8;
        const dx = orbitX - u.x;
        const dz = orbitZ - u.z;
        u.x += dx * Math.min(1, dt * 1.8);
        u.z += dz * Math.min(1, dt * 1.8);
        const hop = u.kind === "zergling" ? Math.abs(Math.sin(elapsed * 10 + u.phase)) * 0.16 : 0;
        u.mesh.position.set(u.x, getLostTempleMapHeight(u.x, u.z) + hop, u.z);
        u.mesh.rotation.y = Math.atan2(dx, dz);
        continue;
      }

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
        const attackRange = u.kind === "hydralisk" ? 18.0 : u.kind === "ultralisk" ? 4.2 : 3.2;
        if (bestFDist <= attackRange && u.fireCooldown <= 0) {
          u.fireCooldown = u.kind === "hydralisk" ? 1.15 : 0.9;
          if (u.kind === "hydralisk") {
            // Iconic neon-green Hydralisk acid needle spine!
            const from = new THREE.Vector3(u.x, getLostTempleMapHeight(u.x, u.z) + 1.8, u.z);
            const to = new THREE.Vector3(targetF.x, getLostTempleMapHeight(targetF.x, targetF.z) + 1.0, targetF.z);
            this.spawnTracer(from, to, 0x4ade80, true);
          }
          targetF.hp -= u.kind === "ultralisk" ? 28 : u.kind === "hydralisk" ? 12 : 7;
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
      const stopDist = targetF && u.kind === "hydralisk" ? 15.0 : 1.2;
      if (dist > stopDist) {
        u.x = clamp(u.x + (dx / dist) * spd * dt, -118, 118);
        u.z = clamp(u.z + (dz / dist) * spd * dt, -118, 118);
        u.mesh.rotation.y = Math.atan2(dx, dz);
      } else if (targetF) {
        u.mesh.rotation.y = Math.atan2(dx, dz);
      }
      const stride =
        u.kind === "zergling"
          ? Math.abs(Math.sin(elapsed * 10.5 + u.phase)) * 0.16
          : u.kind === "ultralisk"
            ? Math.abs(Math.sin(elapsed * 4.5 + u.phase)) * 0.12
            : 0;
      u.mesh.position.set(u.x, getLostTempleMapHeight(u.x, u.z) + stride, u.z);
    }

    return { autoKills, minerals, gas };
  }
}
