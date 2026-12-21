import * as THREE from "three";
import { createContactShadow } from "../arena/proArenaAssets";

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

    const vestMat = new THREE.MeshStandardMaterial({ color: 0x262d36, roughness: 0.72, metalness: 0.16 });
    const clothMat = new THREE.MeshStandardMaterial({ color: 0x3a434e, roughness: 0.86, metalness: 0.05 });
    const camoMat = new THREE.MeshStandardMaterial({ color: 0x565e46, roughness: 0.82, metalness: 0.08 });
    const leatherMat = new THREE.MeshStandardMaterial({ color: 0x1e2024, roughness: 0.62, metalness: 0.18 });
    const balaclavaMat = new THREE.MeshStandardMaterial({ color: 0x1e2228, roughness: 0.9, metalness: 0.04 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xcf9b76, roughness: 0.66, metalness: 0.02 });
    const helmetMat = new THREE.MeshPhysicalMaterial({
      color: 0x242a32,
      roughness: 0.42,
      metalness: 0.22,
      clearcoat: 0.22,
      clearcoatRoughness: 0.45,
    });
    const visorMat = new THREE.MeshPhysicalMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 0.42,
      roughness: 0.1,
      metalness: 0.55,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
    });
    const gunMat = new THREE.MeshStandardMaterial({ color: 0x191d22, roughness: 0.34, metalness: 0.76 });
    const gunPolymerMat = new THREE.MeshStandardMaterial({ color: 0x2c3036, roughness: 0.58, metalness: 0.22 });

    // Grounded contact shadow beneath boots
    const contactShadow = createContactShadow(0.48, 0.56);
    contactShadow.position.set(0, 0.015, 0.02);
    this.group.add(contactShadow);

    // Sculpted anatomical legs: tapered thighs, articulated knee pads, calves, and combat boots
    for (const side of [-1, 1]) {
      const hipX = side * 0.125;
      const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.082, 0.28, 8, 14), clothMat);
      thigh.position.set(hipX, 0.64, -0.01);
      thigh.rotation.x = 0.08;
      thigh.castShadow = true;
      this.bodyPivot.add(thigh);

      const kneePad = new THREE.Mesh(new THREE.SphereGeometry(0.078, 12, 10), leatherMat);
      kneePad.scale.set(0.95, 1.05, 0.75);
      kneePad.position.set(hipX, 0.45, 0.045);
      this.bodyPivot.add(kneePad);

      const calf = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.25, 8, 12), clothMat);
      calf.position.set(hipX, 0.26, -0.015);
      calf.rotation.x = -0.05;
      calf.castShadow = true;
      this.bodyPivot.add(calf);

      // Sculpted tactical combat boot (ankle collar + toe cap + sole)
      const bootAnkle = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.072, 0.13, 12), leatherMat);
      bootAnkle.position.set(hipX, 0.085, 0.0);
      bootAnkle.castShadow = true;
      const bootFoot = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.12, 6, 10), leatherMat);
      bootFoot.rotation.x = Math.PI / 2;
      bootFoot.scale.set(1.0, 1.0, 0.72);
      bootFoot.position.set(hipX, 0.045, 0.065);
      bootFoot.castShadow = true;
      this.bodyPivot.add(bootAnkle, bootFoot);
    }

    // Tapered athletic pelvis & tactical belt
    const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.17, 0.2, 14), clothMat);
    pelvis.scale.set(1.12, 1.0, 0.76);
    pelvis.position.set(0, 0.84, 0);
    pelvis.castShadow = true;
    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.198, 0.198, 0.055, 14), leatherMat);
    belt.scale.set(1.14, 1.0, 0.78);
    belt.position.set(0, 0.91, 0);
    this.bodyPivot.add(pelvis, belt);

    // Sculpted athletic upper torso + contoured ballistic plate carrier vest
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.225, 0.185, 0.48, 16), camoMat);
    torso.scale.set(1.18, 1.0, 0.74);
    torso.position.set(0, 1.15, 0);
    torso.castShadow = true;
    this.bodyPivot.add(torso);

    const frontPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.19, 0.38, 12), vestMat);
    frontPlate.scale.set(1.08, 1.0, 0.82);
    frontPlate.position.set(0, 1.16, 0.02);
    frontPlate.castShadow = true;
    this.bodyPivot.add(frontPlate);

    // 3 sculpted MOLLE rifle magazine pouches across chest
    for (const px of [-0.095, 0, 0.095]) {
      const pouch = new THREE.Mesh(new THREE.CapsuleGeometry(0.036, 0.09, 6, 8), camoMat);
      pouch.scale.set(1.0, 1.0, 0.65);
      pouch.position.set(px, 1.05, 0.185);
      this.bodyPivot.add(pouch);
    }

    // Neck + shoulder straps
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.078, 0.12, 12), balaclavaMat);
    neck.position.set(0, 1.43, 0);
    this.bodyPivot.add(neck);

    // Articulated shoulders, upper arms, forearms & gloved hands gripping the rifle
    for (const side of [-1, 1]) {
      const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.095, 12, 10), camoMat);
      shoulder.position.set(side * 0.275, 1.33, 0);
      shoulder.castShadow = true;
      this.bodyPivot.add(shoulder);

      const upperArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.062, 0.2, 8, 10), clothMat);
      upperArm.position.set(side * 0.275, 1.19, 0.08);
      upperArm.rotation.x = -0.55;
      upperArm.rotation.z = side * 0.14;
      upperArm.castShadow = true;
      this.bodyPivot.add(upperArm);

      const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.19, 8, 10), camoMat);
      forearm.position.set(side === 1 ? 0.19 : -0.02, 1.11, 0.27);
      forearm.rotation.x = -1.28;
      forearm.rotation.z = side === 1 ? 0.22 : -0.55;
      forearm.castShadow = true;
      this.bodyPivot.add(forearm);

      const glove = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 8), leatherMat);
      glove.position.set(side === 1 ? 0.15 : 0.12, 1.12, side === 1 ? 0.34 : 0.50);
      this.bodyPivot.add(glove);
    }

    // Detailed tactical carbine rifle (receiver, handguard, curved mag, stock, optic, barrel)
    const rifleGroup = new THREE.Group();
    rifleGroup.position.set(0.15, 1.15, 0.36);
    const rStock = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.036, 0.24, 8), gunPolymerMat);
    rStock.rotation.x = Math.PI / 2;
    rStock.position.set(0, -0.01, -0.22);
    const rReceiver = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.088, 0.32), gunMat);
    rReceiver.castShadow = true;
    const rHandguard = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.03, 0.28, 10), gunPolymerMat);
    rHandguard.rotation.x = Math.PI / 2;
    rHandguard.position.set(0, 0.01, 0.26);
    const rMag = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.15, 0.068), gunMat);
    rMag.position.set(0, -0.1, 0.08);
    rMag.rotation.x = 0.22;
    const rOptic = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.11, 10), gunMat);
    rOptic.rotation.x = Math.PI / 2;
    rOptic.position.set(0, 0.072, 0.02);
    const rifleBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.017, 0.38, 10), gunMat);
    rifleBarrel.rotation.x = Math.PI / 2;
    rifleBarrel.position.set(0, 0.015, 0.48);
    rifleGroup.add(rStock, rReceiver, rHandguard, rMag, rOptic, rifleBarrel);
    this.bodyPivot.add(rifleGroup);

    const flashMat = new THREE.MeshBasicMaterial({ color: 0xffd266, transparent: true, opacity: 0.9 });
    this.muzzleFlashMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), flashMat);
    this.muzzleFlashMesh.position.set(0.15, 1.165, 1.04);
    this.muzzleFlashMesh.visible = false;
    this.bodyPivot.add(this.muzzleFlashMesh);

    // Sculpted head with balaclava & exposed eye bridge
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.132, 16, 14), balaclavaMat);
    head.scale.set(0.94, 1.08, 0.98);
    head.position.set(0, 1.56, 0);
    head.castShadow = true;
    const faceBridge = new THREE.Mesh(new THREE.SphereGeometry(0.112, 12, 10), skinMat);
    faceBridge.scale.set(0.9, 0.42, 0.92);
    faceBridge.position.set(0, 1.57, 0.035);
    this.bodyPivot.add(head, faceBridge);

    // Sculpted ballistic FAST helmet + side rails + curved tactical goggles
    this.helmetGroup.position.set(0, 1.60, 0);
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.158, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.62),
      helmetMat,
    );
    dome.scale.set(0.98, 1.02, 1.06);
    dome.castShadow = true;
    this.helmetGroup.add(dome);

    const nvgMount = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.055, 0.035), gunMat);
    nvgMount.position.set(0, 0.055, 0.155);
    this.helmetGroup.add(nvgMount);

    // Curved amber-tinted tactical goggles wrapped around front of helmet
    const goggleLens = new THREE.Mesh(
      new THREE.CylinderGeometry(0.146, 0.146, 0.068, 16, 1, true, -0.78, 1.56),
      visorMat,
    );
    goggleLens.position.set(0, -0.022, 0.015);
    const goggleRim = new THREE.Mesh(
      new THREE.CylinderGeometry(0.149, 0.149, 0.082, 16, 1, true, -0.82, 1.64),
      leatherMat,
    );
    goggleRim.position.set(0, -0.022, 0.01);
    this.helmetGroup.add(goggleRim, goggleLens);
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
