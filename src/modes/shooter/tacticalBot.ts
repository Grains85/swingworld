import * as THREE from "three";

export type BotSpawnSpec = {
  id: string;
  name: string;
  coverPos: [number, number, number];
  peekPos: [number, number, number];
  facingYaw: number;
  peekSpeed: number;
  phaseOffset: number;
  crouchAmp?: number;
  startExposed?: boolean;
};

export type BotHitKind = "head" | "body" | null;

export class TacticalBot {
  readonly id: string;
  readonly name: string;
  readonly group = new THREE.Group();
  readonly headHitMesh: THREE.Mesh;
  readonly bodyHitMesh: THREE.Mesh;
  private readonly bodyPivot = new THREE.Group();
  private readonly helmetGroup = new THREE.Group();
  private readonly coverPos: THREE.Vector3;
  private readonly peekPos: THREE.Vector3;
  private readonly facingYaw: number;
  private readonly peekSpeed: number;
  private readonly crouchAmp: number;
  private clock: number;
  private speedMult = 1;

  alive = true;
  private deathTimer = 0;
  private fallDir = 1;
  private headshotKilled = false;
  private helmetVel = new THREE.Vector3();
  private helmetDetached = false;
  private muzzleFlashMesh: THREE.Mesh;
  private flashTimer = 0;

  constructor(spec: BotSpawnSpec) {
    this.id = spec.id;
    this.name = spec.name;
    this.coverPos = new THREE.Vector3(...spec.coverPos);
    this.peekPos = new THREE.Vector3(...spec.peekPos);
    this.facingYaw = spec.facingYaw;
    this.peekSpeed = spec.peekSpeed;
    this.crouchAmp = spec.crouchAmp ?? 0.08;
    this.clock = spec.startExposed ? Math.PI * 0.5 : spec.phaseOffset;

    this.group.add(this.bodyPivot);

    const vestMat = new THREE.MeshStandardMaterial({ color: 0x222933, roughness: 0.72, metalness: 0.14 });
    const clothMat = new THREE.MeshStandardMaterial({ color: 0x353e4a, roughness: 0.85, metalness: 0.06 });
    const accentMat = new THREE.MeshStandardMaterial({ color: 0x566446, roughness: 0.76, metalness: 0.1 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xd9a780, roughness: 0.65 });
    const helmetMat = new THREE.MeshStandardMaterial({ color: 0x1b2028, roughness: 0.45, metalness: 0.28 });
    const visorMat = new THREE.MeshStandardMaterial({
      color: 0xff9b26,
      emissive: 0xff7b00,
      emissiveIntensity: 0.55,
      roughness: 0.2,
      metalness: 0.6,
    });
    const gunMat = new THREE.MeshStandardMaterial({ color: 0x181b1f, roughness: 0.42, metalness: 0.62 });

    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.78, 0.2), clothMat);
      leg.position.set(side * 0.13, 0.42, 0);
      leg.castShadow = true;
      this.bodyPivot.add(leg);

      const knee = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.16, 0.22), accentMat);
      knee.position.set(side * 0.13, 0.46, 0.02);
      this.bodyPivot.add(knee);

      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.14, 0.28), helmetMat);
      boot.position.set(side * 0.13, 0.07, 0.04);
      boot.castShadow = true;
      this.bodyPivot.add(boot);
    }

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.62, 0.28), vestMat);
    torso.position.set(0, 1.12, 0);
    torso.castShadow = true;
    this.bodyPivot.add(torso);

    const pouch = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.2, 0.08), accentMat);
    pouch.position.set(0, 1.05, 0.16);
    this.bodyPivot.add(pouch);

    for (const side of [-1, 1]) {
      const shoulder = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.2, 0.22), accentMat);
      shoulder.position.set(side * 0.31, 1.32, 0);
      shoulder.castShadow = true;
      this.bodyPivot.add(shoulder);

      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.42, 0.16), clothMat);
      arm.position.set(side * 0.29, 1.08, 0.12);
      arm.rotation.x = -0.65;
      arm.castShadow = true;
      this.bodyPivot.add(arm);
    }

    const rifleBody = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, 0.62), gunMat);
    rifleBody.position.set(0.16, 1.14, 0.38);
    rifleBody.castShadow = true;
    this.bodyPivot.add(rifleBody);

    const rifleBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.38, 8), gunMat);
    rifleBarrel.rotation.x = Math.PI / 2;
    rifleBarrel.position.set(0.16, 1.16, 0.78);
    this.bodyPivot.add(rifleBarrel);

    const flashMat = new THREE.MeshBasicMaterial({ color: 0xffd266, transparent: true, opacity: 0.9 });
    this.muzzleFlashMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 0), flashMat);
    this.muzzleFlashMesh.position.set(0.16, 1.16, 0.98);
    this.muzzleFlashMesh.visible = false;
    this.bodyPivot.add(this.muzzleFlashMesh);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 12), skinMat);
    head.position.set(0, 1.58, 0);
    head.castShadow = true;
    this.bodyPivot.add(head);

    this.helmetGroup.position.set(0, 1.62, 0);
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.175, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62),
      helmetMat,
    );
    dome.castShadow = true;
    this.helmetGroup.add(dome);

    const brim = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.04, 0.14), helmetMat);
    brim.position.set(0, 0.01, 0.12);
    this.helmetGroup.add(brim);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.085, 0.08), visorMat);
    visor.position.set(0, -0.025, 0.135);
    this.helmetGroup.add(visor);
    this.bodyPivot.add(this.helmetGroup);

    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    this.headHitMesh = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 8), hitMat);
    this.headHitMesh.position.set(0, 1.6, 0);
    this.headHitMesh.userData = { botId: this.id, hitKind: "head" as BotHitKind };
    this.bodyPivot.add(this.headHitMesh);

    this.bodyHitMesh = new THREE.Mesh(new THREE.BoxGeometry(0.68, 1.24, 0.44), hitMat);
    this.bodyHitMesh.position.set(0, 0.78, 0);
    this.bodyHitMesh.userData = { botId: this.id, hitKind: "body" as BotHitKind };
    this.bodyPivot.add(this.bodyHitMesh);

    this.reset(1);
  }

  reset(speedMultiplier: number): void {
    this.speedMult = speedMultiplier;
    this.alive = true;
    this.deathTimer = 0;
    this.headshotKilled = false;
    this.helmetDetached = false;
    this.group.visible = true;
    this.bodyPivot.rotation.set(0, 0, 0);
    this.bodyPivot.position.set(0, 0, 0);
    this.helmetGroup.position.set(0, 1.62, 0);
    this.helmetGroup.rotation.set(0, 0, 0);
    this.muzzleFlashMesh.visible = false;
    this.applyPose();
  }

  getPeekFactor(): number {
    const s = Math.sin(this.clock);
    const shaped = Math.max(-1, Math.min(1, s * 1.45));
    return (shaped + 1) * 0.5;
  }

  getHeadWorldPos(out = new THREE.Vector3()): THREE.Vector3 {
    this.group.updateMatrixWorld(true);
    return this.headHitMesh.getWorldPosition(out);
  }

  getBodyWorldPos(out = new THREE.Vector3()): THREE.Vector3 {
    this.group.updateMatrixWorld(true);
    return this.bodyHitMesh.getWorldPosition(out);
  }

  kill(headshot: boolean): void {
    if (!this.alive) return;
    this.alive = false;
    this.deathTimer = 0;
    this.headshotKilled = headshot;
    this.fallDir = Math.random() > 0.5 ? 1 : -1;
    if (headshot) {
      this.helmetDetached = true;
      this.helmetVel.set((Math.random() - 0.5) * 3.4, 4.2 + Math.random() * 1.6, -2.0 - Math.random() * 1.8);
    }
    this.muzzleFlashMesh.visible = false;
  }

  update(dt: number): void {
    if (this.alive) {
      this.clock += dt * this.peekSpeed * this.speedMult;
      this.applyPose();
      if (this.getPeekFactor() > 0.88) {
        this.flashTimer -= dt;
        if (this.flashTimer <= 0) {
          this.muzzleFlashMesh.visible = Math.random() < 0.14;
          this.flashTimer = 0.25 + Math.random() * 0.65;
        }
      } else {
        this.muzzleFlashMesh.visible = false;
      }
      return;
    }

    this.deathTimer += dt;
    const t = Math.min(1, this.deathTimer / 0.42);
    const ease = 1 - Math.pow(1 - t, 3);
    this.bodyPivot.rotation.x = -ease * (Math.PI * 0.48);
    this.bodyPivot.rotation.z = ease * this.fallDir * 0.35;
    this.bodyPivot.position.y = -ease * 0.18;

    if (this.helmetDetached) {
      this.helmetVel.y -= 12.5 * dt;
      this.helmetGroup.position.addScaledVector(this.helmetVel, dt);
      this.helmetGroup.rotation.x += dt * 9;
      this.helmetGroup.rotation.z += dt * 6;
      if (this.helmetGroup.position.y < 0.16) {
        this.helmetGroup.position.y = 0.16;
        this.helmetVel.y *= -0.3;
        this.helmetVel.x *= 0.65;
        this.helmetVel.z *= 0.65;
      }
    }

    if (this.deathTimer > (this.headshotKilled ? 2.2 : 1.8)) {
      this.group.visible = false;
    }
  }

  private applyPose(): void {
    const peek = this.getPeekFactor();
    this.group.position.lerpVectors(this.coverPos, this.peekPos, peek);
    const crouch = Math.sin(this.clock * 1.9) * this.crouchAmp * peek;
    this.group.position.y += Math.min(0, crouch);
    this.group.rotation.y = this.facingYaw + Math.sin(this.clock * 0.7) * 0.08;
    this.bodyPivot.rotation.z = (peek - 0.5) * -0.07;
  }

  dispose(): void {
    this.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          for (const m of obj.material) m.dispose();
        } else {
          obj.material.dispose();
        }
      }
    });
  }
}
