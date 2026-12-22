import * as THREE from "three";
import { createContactShadow } from "../arena/proArenaAssets";
import { getLostTempleHeight, RAMP_TOP_Z } from "./lostTempleTerrain";

export type ZergKind = "zergling" | "hydralisk" | "ultralisk";

export type ZergUnit = {
  id: number;
  kind: ZergKind;
  mesh: THREE.Group;
  legs: THREE.Object3D[];
  claws: THREE.Object3D[];
  hpBarFill?: THREE.Mesh;
  x: number;
  z: number;
  startX: number;
  startZ: number;
  targetX: number;
  targetZ: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  phase: number;
  stepDist: number;
  baseDamage: number;
  hitRadius: number;
  baseScale: number;
  flashTimer: number;
};

export type SplashResult = {
  kills: number;
  zerglingsKilled: number;
  hydralisksKilled: number;
  ultralisksKilled: number;
  damaged: number;
  directHit: boolean;
  closestDistM: number;
  killedPositions: THREE.Vector3[];
};

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

export class ZergSwarm {
  readonly group = new THREE.Group();
  readonly units: ZergUnit[] = [];

  private nextId = 1;
  private rushActive = false;
  private rushProgress = 1;
  private rushDuration = 1.05;

  // Shared low-poly Zergling geometries so dense 60+ Zergling swarms stay silky 60fps
  private readonly lingBodyGeo = new THREE.SphereGeometry(0.62, 8, 6);
  private readonly lingCarapaceGeo = new THREE.ConeGeometry(0.55, 1.25, 5);
  private readonly lingHeadGeo = new THREE.BoxGeometry(0.58, 0.42, 0.62);
  private readonly lingEyeGeo = new THREE.SphereGeometry(0.08, 5, 5);
  private readonly lingClawGeo = new THREE.ConeGeometry(0.11, 0.95, 4);
  private readonly lingLegGeo = new THREE.BoxGeometry(0.14, 0.65, 0.16);
  private readonly lingTailGeo = new THREE.ConeGeometry(0.14, 1.05, 4);

  // Shared materials for 60 fps instanced-like efficiency
  private readonly lingBodyMat = new THREE.MeshStandardMaterial({
    color: 0x7c3f2c,
    roughness: 0.62,
    metalness: 0.14,
  });
  private readonly lingCarapaceMat = new THREE.MeshPhysicalMaterial({
    color: 0x6d28d9,
    roughness: 0.32,
    metalness: 0.28,
    clearcoat: 0.78,
    clearcoatRoughness: 0.2,
    envMapIntensity: 1.3,
  });
  private readonly hydraBodyMat = new THREE.MeshStandardMaterial({
    color: 0x583150,
    roughness: 0.56,
    metalness: 0.18,
  });
  private readonly hydraSpineMat = new THREE.MeshStandardMaterial({
    color: 0x4ade80,
    emissive: 0x16a34a,
    emissiveIntensity: 0.65,
    roughness: 0.35,
  });
  private readonly ultraArmorMat = new THREE.MeshPhysicalMaterial({
    color: 0x4c1d45,
    roughness: 0.3,
    metalness: 0.4,
    clearcoat: 0.85,
    clearcoatRoughness: 0.18,
    envMapIntensity: 1.4,
  });
  private readonly kaiserBladeMat = new THREE.MeshStandardMaterial({
    color: 0xfde68a,
    emissive: 0xd97706,
    emissiveIntensity: 0.35,
    roughness: 0.28,
    metalness: 0.45,
  });
  private readonly eyeAmberMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfbbf24).multiplyScalar(1.8), toneMapped: false });
  private readonly eyeGreenMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x4ade80).multiplyScalar(1.8), toneMapped: false });
  private readonly eyeRedMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff3b30).multiplyScalar(2.0), toneMapped: false });

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
  }

  clear(): void {
    for (const u of this.units) {
      this.group.remove(u.mesh);
    }
    this.units.length = 0;
    this.rushActive = false;
    this.rushProgress = 1;
  }

  setVisible(visible: boolean): void {
    this.group.visible = visible;
  }

  aliveCount(): number {
    let n = 0;
    for (const u of this.units) if (u.alive) n++;
    return n;
  }

  nearestDistanceM(): number | null {
    let best: number | null = null;
    for (const u of this.units) {
      if (!u.alive) continue;
      const d = Math.hypot(u.x, u.z);
      if (best === null || d < best) best = d;
    }
    return best;
  }

  isRushing(): boolean {
    return this.rushActive;
  }

  private buildZerglingMesh(): { root: THREE.Group; legs: THREE.Object3D[]; claws: THREE.Object3D[] } {
    const root = new THREE.Group();
    root.add(createContactShadow(0.85, 0.48));
    const body = new THREE.Mesh(this.lingBodyGeo, this.lingBodyMat);
    body.scale.set(0.95, 0.72, 1.55);
    body.position.set(0, 0.68, 0);
    root.add(body);

    const carapace = new THREE.Mesh(this.lingCarapaceGeo, this.lingCarapaceMat);
    carapace.rotation.x = Math.PI * 0.48;
    carapace.position.set(0, 0.98, -0.15);
    root.add(carapace);

    // Head facing +Z (toward Terran high ground)
    const head = new THREE.Mesh(this.lingHeadGeo, this.lingBodyMat);
    head.position.set(0, 0.72, 0.98);
    root.add(head);

    for (const ex of [-0.17, 0.17]) {
      const eye = new THREE.Mesh(this.lingEyeGeo, this.eyeAmberMat);
      eye.position.set(ex, 0.82, 1.28);
      root.add(eye);
    }

    const claws: THREE.Object3D[] = [];
    for (const sx of [-1, 1]) {
      const claw = new THREE.Mesh(this.lingClawGeo, this.kaiserBladeMat);
      claw.position.set(sx * 0.58, 0.78, 0.92);
      claw.rotation.x = Math.PI * 0.36;
      claw.rotation.z = -sx * 0.25;
      root.add(claw);
      claws.push(claw);
    }

    const legs: THREE.Object3D[] = [];
    for (const sx of [-1, 1]) {
      for (const sz of [-0.45, 0.35]) {
        const leg = new THREE.Mesh(this.lingLegGeo, this.lingCarapaceMat);
        leg.position.set(sx * 0.62, 0.34, sz);
        leg.rotation.z = sx * 0.35;
        root.add(leg);
        legs.push(leg);
      }
    }

    const tail = new THREE.Mesh(this.lingTailGeo, this.lingCarapaceMat);
    tail.rotation.x = -Math.PI * 0.38;
    tail.position.set(0, 0.78, -1.05);
    root.add(tail);

    return { root, legs, claws };
  }

  private buildHydraliskMesh(): { root: THREE.Group; legs: THREE.Object3D[]; claws: THREE.Object3D[]; hpBarFill: THREE.Mesh } {
    const root = new THREE.Group();
    // Serpentine lower tail base
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.92, 1.15, 8), this.hydraBodyMat);
    base.position.set(0, 0.58, -0.15);
    base.castShadow = true;
    root.add(base);

    // Tall torso + cobra hood
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.6, 1.75, 8), this.hydraBodyMat);
    torso.position.set(0, 1.85, 0.15);
    torso.rotation.x = 0.22;
    torso.castShadow = true;
    root.add(torso);

    const hood = new THREE.Mesh(new THREE.BoxGeometry(1.55, 1.15, 0.45), this.lingCarapaceMat);
    hood.position.set(0, 2.38, 0.22);
    root.add(hood);

    // Glowing venomous green dorsal spines
    for (let i = 0; i < 3; i++) {
      const spine = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.68, 5), this.hydraSpineMat);
      spine.position.set((i - 1) * 0.48, 2.95, 0.12);
      root.add(spine);
    }

    for (const ex of [-0.22, 0.22]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.1, 6, 6), this.eyeGreenMat);
      eye.position.set(ex, 2.52, 0.52);
      root.add(eye);
    }

    const claws: THREE.Object3D[] = [];
    for (const sx of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.ConeGeometry(0.16, 1.35, 5), this.kaiserBladeMat);
      arm.position.set(sx * 0.85, 1.8, 0.72);
      arm.rotation.x = Math.PI * 0.42;
      arm.rotation.z = -sx * 0.22;
      root.add(arm);
      claws.push(arm);
    }

    const hpBg = new THREE.Mesh(
      new THREE.PlaneGeometry(1.8, 0.22),
      new THREE.MeshBasicMaterial({ color: 0x0f172a, side: THREE.DoubleSide }),
    );
    hpBg.position.set(0, 3.65, 0);
    root.add(hpBg);
    const hpBarFill = new THREE.Mesh(
      new THREE.PlaneGeometry(1.7, 0.14),
      new THREE.MeshBasicMaterial({ color: 0x4ade80, side: THREE.DoubleSide }),
    );
    hpBarFill.position.set(0, 3.65, 0.03);
    root.add(hpBarFill);

    return { root, legs: [], claws, hpBarFill };
  }

  private buildUltraliskMesh(): { root: THREE.Group; legs: THREE.Object3D[]; claws: THREE.Object3D[]; hpBarFill: THREE.Mesh } {
    const root = new THREE.Group();

    const body = new THREE.Mesh(new THREE.DodecahedronGeometry(2.35, 1), this.ultraArmorMat);
    body.scale.set(1.15, 0.92, 1.38);
    body.position.set(0, 2.55, 0);
    body.castShadow = true;
    root.add(body);

    // Armored dorsal ridge plates
    for (let i = 0; i < 3; i++) {
      const plate = new THREE.Mesh(new THREE.BoxGeometry(2.4 - i * 0.3, 0.65, 1.25), this.lingCarapaceMat);
      plate.position.set(0, 4.15 - i * 0.25, 0.8 - i * 1.15);
      root.add(plate);
    }

    // Glowing magma eyes
    for (const ex of [-0.55, 0.55]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), this.eyeRedMat);
      eye.position.set(ex, 2.8, 2.95);
      root.add(eye);
    }

    // Iconic twin curved Kaiser Blades!
    const claws: THREE.Object3D[] = [];
    for (const sx of [-1, 1]) {
      const bladeGroup = new THREE.Group();
      bladeGroup.position.set(sx * 1.95, 2.35, 1.6);
      const blade = new THREE.Mesh(new THREE.ConeGeometry(0.45, 4.4, 5), this.kaiserBladeMat);
      blade.rotation.x = Math.PI * 0.44;
      blade.rotation.z = -sx * 0.28;
      blade.position.set(sx * 0.35, -0.1, 1.95);
      blade.castShadow = true;
      bladeGroup.add(blade);
      root.add(bladeGroup);
      claws.push(bladeGroup);
    }

    const legs: THREE.Object3D[] = [];
    for (const sx of [-1, 1]) {
      for (const sz of [-1.45, 1.1]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.62, 2.1, 7), this.ultraArmorMat);
        leg.position.set(sx * 2.05, 1.05, sz);
        leg.castShadow = true;
        root.add(leg);
        legs.push(leg);
      }
    }

    const hpBg = new THREE.Mesh(
      new THREE.PlaneGeometry(4.4, 0.42),
      new THREE.MeshBasicMaterial({ color: 0x0f172a, side: THREE.DoubleSide }),
    );
    hpBg.position.set(0, 5.55, 0);
    root.add(hpBg);
    const hpBarFill = new THREE.Mesh(
      new THREE.PlaneGeometry(4.2, 0.28),
      new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide }),
    );
    hpBarFill.position.set(0, 5.55, 0.04);
    root.add(hpBarFill);

    return { root, legs, claws, hpBarFill };
  }

  private addUnit(kind: ZergKind, x: number, z: number): ZergUnit {
    const built =
      kind === "zergling"
        ? this.buildZerglingMesh()
        : kind === "hydralisk"
          ? this.buildHydraliskMesh()
          : this.buildUltraliskMesh();

    const y = getLostTempleHeight(x, z);
    built.root.position.set(x, y, z);
    built.root.scale.setScalar(kind === "zergling" ? 0.42 : 1.0);
    this.group.add(built.root);

    const maxHp = kind === "zergling" ? 1.0 : kind === "hydralisk" ? 2.0 : 4.5;
    const unit: ZergUnit = {
      id: this.nextId++,
      kind,
      mesh: built.root,
      legs: built.legs,
      claws: built.claws,
      hpBarFill: "hpBarFill" in built ? (built.hpBarFill as THREE.Mesh) : undefined,
      x,
      z,
      startX: x,
      startZ: z,
      targetX: x,
      targetZ: z,
      hp: maxHp,
      maxHp,
      alive: true,
      phase: Math.random() * Math.PI * 2,
      stepDist: kind === "zergling" ? 24 : kind === "hydralisk" ? 18 : 14,
      baseDamage: kind === "zergling" ? 2 : kind === "hydralisk" ? 8 : 18,
      hitRadius: kind === "zergling" ? 0.8 : kind === "hydralisk" ? 1.7 : 3.2,
      baseScale: kind === "zergling" ? 0.42 : 1.0,
      flashTimer: 0,
    };
    this.units.push(unit);
    return unit;
  }

  /** Spawns a tactical Lost Temple wave with tight Zergling clusters, Hydralisks, and Ultralisk Boss on every 3rd wave. */
  spawnWave(wave: number): { total: number; hasUltralisk: boolean } {
    this.clear();

    const packCount = Math.min(4, 2 + Math.floor((wave - 1) / 2));
    // Huge Brood War Zergling swarms: 18-28 tiny Zerglings per pack!
    const lingsPerPack = Math.min(28, 16 + wave * 3);
    const hasHydras = wave >= 2;
    const hasUltralisk = wave % 3 === 0;

    // Pack anchor positions across 55..148 m so both wedges and mid-irons shine!
    const anchors: [number, number][] = [
      [-10, -58],
      [11, -86],
      [-7, -118],
      [9, -142],
    ];

    for (let p = 0; p < packCount; p++) {
      const [ax, az] = anchors[p % anchors.length];
      const jitterX = (Math.random() - 0.5) * 6;
      const jitterZ = (Math.random() - 0.5) * 8;
      for (let i = 0; i < lingsPerPack; i++) {
        const angle = (i / lingsPerPack) * Math.PI * 2 + Math.random() * 0.7;
        const rad = 0.8 + Math.sqrt(Math.random()) * 5.8;
        const ux = clamp(ax + jitterX + Math.cos(angle) * rad, -28, 28);
        const uz = clamp(az + jitterZ + Math.sin(angle) * rad, -156, -44);
        this.addUnit("zergling", ux, uz);
      }

      if (hasHydras) {
        const hydras = Math.min(3, 1 + Math.floor(wave / 2));
        for (let h = 0; h < hydras; h++) {
          const hx = clamp(ax + (h - (hydras - 1) * 0.5) * 3.8, -26, 26);
          const hz = clamp(az - 7 - Math.random() * 4, -158, -56);
          this.addUnit("hydralisk", hx, hz);
        }
      }
    }

    if (hasUltralisk) {
      const bossZ = -112 - Math.min(24, wave * 2);
      this.addUnit("ultralisk", (Math.random() - 0.5) * 10, bossZ);
    }

    return { total: this.units.length, hasUltralisk };
  }

  /** Evaluates artillery explosion at world (x, z) and applies splash/direct damage. */
  applyExplosion(impactX: number, impactZ: number, blastRadius: number, isEmp: boolean): SplashResult {
    let kills = 0;
    let zerglingsKilled = 0;
    let hydralisksKilled = 0;
    let ultralisksKilled = 0;
    let damaged = 0;
    let closestDistM = Infinity;
    const killedPositions: THREE.Vector3[] = [];

    const coreRadius = blastRadius * 0.55;
    const coreDmg = isEmp ? 3.2 : 2.3;
    const outerDmg = isEmp ? 1.8 : 1.15;

    for (const u of this.units) {
      if (!u.alive) continue;
      const dist = Math.hypot(u.x - impactX, u.z - impactZ);
      if (dist < closestDistM) closestDistM = dist;

      const effectiveDist = Math.max(0, dist - u.hitRadius * 0.45);
      if (effectiveDist <= blastRadius) {
        const dmg = effectiveDist <= coreRadius ? coreDmg : outerDmg;
        u.hp -= dmg;
        u.flashTimer = 0.25;
        damaged++;

        if (u.hp <= 0) {
          u.alive = false;
          u.mesh.visible = false;
          kills++;
          if (u.kind === "zergling") zerglingsKilled++;
          else if (u.kind === "hydralisk") hydralisksKilled++;
          else ultralisksKilled++;
          killedPositions.push(new THREE.Vector3(u.x, getLostTempleHeight(u.x, u.z) + 0.8, u.z));
        } else if (u.hpBarFill) {
          const r = clamp(u.hp / u.maxHp, 0.01, 1);
          u.hpBarFill.scale.x = r;
        }
      }
    }

    return {
      kills,
      zerglingsKilled,
      hydralisksKilled,
      ultralisksKilled,
      damaged,
      directHit: closestDistM <= coreRadius + 1.0 && kills > 0,
      closestDistM,
      killedPositions,
    };
  }

  /** Starts a synchronized turn-based Zerg rush up toward the ramp chokepoint. Returns base HP damage dealt by attackers at the ramp! */
  triggerRushAdvance(): { baseDamage: number; attackersAtRamp: number } {
    let baseDamage = 0;
    let attackersAtRamp = 0;

    for (const u of this.units) {
      if (!u.alive) continue;
      u.startX = u.x;
      u.startZ = u.z;

      const nextZ = Math.min(RAMP_TOP_Z - 0.8, u.z + u.stepDist);
      // Funnel smoothly toward the ramp chokepoint (x -> 0) as Zerg approach z = -38..-14
      let nextX = u.x;
      if (nextZ > -48) {
        const funnel = clamp((nextZ + 48) / 34, 0, 1);
        nextX = u.x * (1 - funnel * 0.65) + (Math.random() - 0.5) * 2.2;
        nextX = clamp(nextX, -5.8, 5.8);
      } else {
        nextX = clamp(u.x + (Math.random() - 0.5) * 4.5, -28, 28);
      }

      u.targetX = nextX;
      u.targetZ = nextZ;

      if (nextZ >= RAMP_TOP_Z - 2.6) {
        baseDamage += u.baseDamage;
        attackersAtRamp++;
      }
    }

    this.rushActive = true;
    this.rushProgress = 0;
    return { baseDamage, attackersAtRamp };
  }

  update(dt: number, elapsed: number): void {
    if (this.rushActive) {
      this.rushProgress = Math.min(1, this.rushProgress + dt / this.rushDuration);
      const ease = 1 - Math.pow(1 - this.rushProgress, 2.2);
      for (const u of this.units) {
        if (!u.alive) continue;
        u.x = u.startX + (u.targetX - u.startX) * ease;
        u.z = u.startZ + (u.targetZ - u.startZ) * ease;
      }
      if (this.rushProgress >= 1) {
        this.rushActive = false;
      }
    }

    const animSpeed = this.rushActive ? 16 : 6.5;
    for (const u of this.units) {
      if (!u.alive) continue;
      const y = getLostTempleHeight(u.x, u.z);
      const hop = this.rushActive ? Math.abs(Math.sin(elapsed * animSpeed + u.phase)) * 0.28 : Math.sin(elapsed * 4 + u.phase) * 0.04;
      u.mesh.position.set(u.x, y + hop, u.z);

      // Face toward the Terran ramp/base
      const dx = -u.x * 0.5;
      const dz = Math.max(4, RAMP_TOP_Z - u.z + 10);
      u.mesh.rotation.y = Math.atan2(dx, dz);

      // Animate scuttling legs & slashing claws
      for (let i = 0; i < u.legs.length; i++) {
        const sign = i % 2 === 0 ? 1 : -1;
        u.legs[i].rotation.x = Math.sin(elapsed * animSpeed + u.phase + sign) * (this.rushActive ? 0.55 : 0.16);
      }
      for (let i = 0; i < u.claws.length; i++) {
        const sign = i === 0 ? 1 : -1;
        u.claws[i].rotation.x =
          (u.kind === "ultralisk" ? 0.1 : Math.PI * 0.36) +
          Math.sin(elapsed * (animSpeed * 0.75) + u.phase + sign) * 0.22;
      }

      if (u.flashTimer > 0) {
        u.flashTimer = Math.max(0, u.flashTimer - dt);
        const s = u.baseScale * (1 + u.flashTimer * 0.35);
        u.mesh.scale.setScalar(s);
      } else {
        u.mesh.scale.setScalar(u.baseScale);
      }
    }
  }

  dispose(): void {
    this.clear();
    this.group.parent?.remove(this.group);
    this.lingBodyMat.dispose();
    this.lingBodyGeo.dispose();
    this.lingCarapaceGeo.dispose();
    this.lingHeadGeo.dispose();
    this.lingEyeGeo.dispose();
    this.lingClawGeo.dispose();
    this.lingLegGeo.dispose();
    this.lingTailGeo.dispose();
    this.lingCarapaceMat.dispose();
    this.hydraBodyMat.dispose();
    this.hydraSpineMat.dispose();
    this.ultraArmorMat.dispose();
    this.kaiserBladeMat.dispose();
    this.eyeAmberMat.dispose();
    this.eyeGreenMat.dispose();
    this.eyeRedMat.dispose();
  }
}

