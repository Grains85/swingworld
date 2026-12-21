import * as THREE from "three";

type TracerBeam = {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
};

type ImpactDecal = {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
};

/**
 * 3D AWP sniper rifle viewmodel mounted to the camera + supersonic tracer & shell casing FX.
 */
export class AwpRig {
  readonly viewGroup = new THREE.Group();
  readonly worldFxGroup = new THREE.Group();

  private readonly riflePivot = new THREE.Group();
  private readonly boltHandle: THREE.Mesh;
  private readonly muzzleFlash: THREE.Mesh;
  private readonly muzzleLight: THREE.PointLight;
  private readonly muzzleTip = new THREE.Object3D();
  private readonly shellMesh: THREE.Mesh;

  private recoil = 0;
  private flashTimer = 0;
  private boltTimer = 0;
  private shellActive = false;
  private shellLife = 0;
  private shellVel = new THREE.Vector3();
  private idleClock = 0;
  private bobIntensity = 0;

  private readonly tracers: TracerBeam[] = [];
  private readonly impacts: ImpactDecal[] = [];
  private readonly impactGeo = new THREE.CircleGeometry(0.11, 12);

  constructor() {
    // Positioned cleanly in lower-right foreground so it frames the tactical view without blocking the center
    this.viewGroup.position.set(0.32, -0.29, -0.58);
    this.viewGroup.add(this.riflePivot);

    const chassisMat = new THREE.MeshPhysicalMaterial({
      color: 0x465a36, // Brushed military olive-drab polymer stock
      roughness: 0.46,
      metalness: 0.12,
      clearcoat: 0.28,
      clearcoatRoughness: 0.38,
      envMapIntensity: 1.2,
    });
    const metalMat = new THREE.MeshStandardMaterial({
      color: 0x161a20, // Anodized matte-black fluted steel
      roughness: 0.24,
      metalness: 0.88,
      envMapIntensity: 1.4,
    });
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x677280,
      roughness: 0.22,
      metalness: 0.92,
      envMapIntensity: 1.5,
    });
    const lensMat = new THREE.MeshPhysicalMaterial({
      color: 0x0f3b5c,
      emissive: 0x0b2a44,
      emissiveIntensity: 0.55,
      roughness: 0.04,
      metalness: 0.2,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      envMapIntensity: 1.9,
    });

    // Olive-green thumbhole stock & forend chassis
    const forend = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.072, 0.54), chassisMat);
    forend.position.set(0, -0.02, -0.06);
    this.riflePivot.add(forend);

    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.088, 0.32), chassisMat);
    stock.position.set(0, -0.03, 0.34);
    this.riflePivot.add(stock);

    const cheekRest = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.035, 0.15), metalMat);
    cheekRest.position.set(0, 0.025, 0.3);
    this.riflePivot.add(cheekRest);

    // Matte-black receiver & detachable magazine
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.068, 0.28), metalMat);
    receiver.position.set(0, 0.024, 0.05);
    this.riflePivot.add(receiver);

    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.095, 0.1), metalMat);
    mag.position.set(0, -0.085, 0.04);
    mag.rotation.x = 0.08;
    this.riflePivot.add(mag);

    // Heavy fluted free-floating barrel + muzzle brake
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.021, 0.62, 12), metalMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.03, -0.36);
    this.riflePivot.add(barrel);

    const brake = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.036, 0.075), steelMat);
    brake.position.set(0, 0.03, -0.68);
    this.riflePivot.add(brake);

    // Folded bipod legs under forend
    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.22, 6), metalMat);
      leg.rotation.x = Math.PI / 2;
      leg.position.set(side * 0.038, -0.055, -0.24);
      this.riflePivot.add(leg);
    }

    // Sniper scope rail, mounts, tube & objective bell
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.018, 0.24), steelMat);
    rail.position.set(0, 0.066, 0.04);
    this.riflePivot.add(rail);

    const scopeTube = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.34, 14), metalMat);
    scopeTube.rotation.x = Math.PI / 2;
    scopeTube.position.set(0, 0.106, 0.02);
    this.riflePivot.add(scopeTube);

    const scopeBell = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.026, 0.1, 14), metalMat);
    scopeBell.rotation.x = Math.PI / 2;
    scopeBell.position.set(0, 0.106, -0.17);
    this.riflePivot.add(scopeBell);

    const scopeEyepiece = new THREE.Mesh(new THREE.CylinderGeometry(0.029, 0.025, 0.07, 14), metalMat);
    scopeEyepiece.rotation.x = Math.PI / 2;
    scopeEyepiece.position.set(0, 0.106, 0.21);
    this.riflePivot.add(scopeEyepiece);

    const rearLens = new THREE.Mesh(new THREE.CircleGeometry(0.024, 12), lensMat);
    rearLens.position.set(0, 0.106, 0.246);
    this.riflePivot.add(rearLens);

    // Bolt handle (animates on cycle!)
    this.boltHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.011, 0.07, 8), steelMat);
    this.boltHandle.rotation.z = -Math.PI / 2.2;
    this.boltHandle.position.set(0.045, 0.032, 0.11);
    this.riflePivot.add(this.boltHandle);

    // Muzzle tip anchor + flash cone + point light
    this.muzzleTip.position.set(0, 0.03, -0.73);
    this.riflePivot.add(this.muzzleTip);

    const flashMat = new THREE.MeshBasicMaterial({
      color: 0xffdf78,
      transparent: true,
      opacity: 0.95,
    });
    this.muzzleFlash = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.34, 7), flashMat);
    this.muzzleFlash.rotation.x = -Math.PI / 2;
    this.muzzleFlash.position.set(0, 0.03, -0.88);
    this.muzzleFlash.visible = false;
    this.riflePivot.add(this.muzzleFlash);

    this.muzzleLight = new THREE.PointLight(0xffb84d, 0, 5.5);
    this.muzzleLight.position.set(0, 0.06, -0.82);
    this.riflePivot.add(this.muzzleLight);

    // Spinning brass shell casing (ejected on bolt pull)
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xe6b84c,
      roughness: 0.25,
      metalness: 0.9,
    });
    this.shellMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.008, 0.048, 8), brassMat);
    this.shellMesh.visible = false;
    this.viewGroup.add(this.shellMesh);
  }

  setMoveBob(intensity: number): void {
    this.bobIntensity = intensity;
  }

  getMuzzleWorldPos(out = new THREE.Vector3()): THREE.Vector3 {
    this.muzzleTip.updateWorldMatrix(true, false);
    return this.muzzleTip.getWorldPosition(out);
  }

  triggerFire(targetWorldPos: THREE.Vector3, isHit: boolean): void {
    this.recoil = 1;
    this.flashTimer = 0.075;
    this.boltTimer = 0.72;
    this.muzzleFlash.visible = true;
    this.muzzleFlash.rotation.z = Math.random() * Math.PI * 2;
    this.muzzleLight.intensity = 4.2;

    // Eject brass shell casing
    this.shellActive = true;
    this.shellLife = 0.55;
    this.shellMesh.visible = true;
    this.shellMesh.position.set(0.05, 0.04, 0.08);
    this.shellMesh.rotation.set(0, 0, 0);
    this.shellVel.set(0.85 + Math.random() * 0.25, 0.65 + Math.random() * 0.2, 0.15);

    // Spawn supersonic AWP tracer beam from muzzle to exact impact point
    const start = this.getMuzzleWorldPos(new THREE.Vector3());
    const delta = new THREE.Vector3().subVectors(targetWorldPos, start);
    const len = Math.max(0.5, delta.length());
    const geo = new THREE.CylinderGeometry(0.018, 0.036, len, 6);
    geo.rotateX(Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: isHit ? 0xffe478 : 0xfff5d6,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(start).addScaledVector(delta, 0.5);
    mesh.lookAt(targetWorldPos);
    this.worldFxGroup.add(mesh);
    this.tracers.push({ mesh, mat, life: 0.48, maxLife: 0.48 });

    // Spawn crisp bullet impact mark on miss or surface hit
    if (!isHit) {
      const decalMat = new THREE.MeshBasicMaterial({
        color: 0x1c1814,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const decal = new THREE.Mesh(this.impactGeo, decalMat);
      decal.position.copy(targetWorldPos).addScaledVector(delta.normalize(), -0.04);
      decal.lookAt(start);
      this.worldFxGroup.add(decal);
      this.impacts.push({ mesh: decal, mat: decalMat, life: 6.5, maxLife: 6.5 });
    }
  }

  update(dt: number, aimOffsetX: number, aimOffsetY: number): void {
    this.idleClock += dt;

    // Subtle breathing + rail footstep bob + aim follow
    const breathX = Math.sin(this.idleClock * 1.4) * 0.004;
    const breathY = Math.cos(this.idleClock * 2.1) * 0.005;
    const moveBobX = Math.sin(this.idleClock * 7.5) * 0.022 * this.bobIntensity;
    const moveBobY = Math.abs(Math.cos(this.idleClock * 7.5)) * -0.026 * this.bobIntensity;

    // Punchy AWP recoil decay
    this.recoil = Math.max(0, this.recoil - dt * 3.4);
    const kick = this.recoil * this.recoil;

    this.riflePivot.position.set(
      breathX + moveBobX + aimOffsetX * 0.04,
      breathY + moveBobY + aimOffsetY * 0.03 + kick * 0.035,
      kick * 0.14,
    );
    this.riflePivot.rotation.set(
      kick * 0.24 + aimOffsetY * 0.06,
      -0.06 - aimOffsetX * 0.08,
      -kick * 0.07,
    );

    // Muzzle flash decay
    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      if (this.flashTimer <= 0) {
        this.muzzleFlash.visible = false;
        this.muzzleLight.intensity = 0;
      }
    }

    // Bolt-action cycle animation (lifts up & pulls back after recoil)
    if (this.boltTimer > 0) {
      this.boltTimer = Math.max(0, this.boltTimer - dt);
      const p = 1 - this.boltTimer / 0.72; // 0..1
      if (p > 0.25 && p < 0.85) {
        const bp = Math.sin(((p - 0.25) / 0.6) * Math.PI);
        this.boltHandle.rotation.z = -Math.PI / 2.2 + bp * 0.95;
        this.boltHandle.position.z = 0.11 + bp * 0.075;
      } else {
        this.boltHandle.rotation.z = -Math.PI / 2.2;
        this.boltHandle.position.z = 0.11;
      }
    }

    // Ejected brass shell physics
    if (this.shellActive) {
      this.shellLife -= dt;
      if (this.shellLife <= 0) {
        this.shellActive = false;
        this.shellMesh.visible = false;
      } else {
        this.shellVel.y -= 4.2 * dt;
        this.shellMesh.position.addScaledVector(this.shellVel, dt);
        this.shellMesh.rotation.x += dt * 18;
        this.shellMesh.rotation.z += dt * 14;
      }
    }

    // Fade supersonic tracers
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tr = this.tracers[i];
      tr.life -= dt;
      if (tr.life <= 0) {
        this.worldFxGroup.remove(tr.mesh);
        tr.mesh.geometry.dispose();
        tr.mat.dispose();
        this.tracers.splice(i, 1);
      } else {
        const frac = tr.life / tr.maxLife;
        tr.mat.opacity = frac * 0.92;
        tr.mesh.scale.set(frac * 0.9 + 0.15, frac * 0.9 + 0.15, 1);
      }
    }

    // Fade impact decals
    for (let i = this.impacts.length - 1; i >= 0; i--) {
      const imp = this.impacts[i];
      imp.life -= dt;
      if (imp.life <= 0) {
        this.worldFxGroup.remove(imp.mesh);
        imp.mat.dispose();
        this.impacts.splice(i, 1);
      } else if (imp.life < 1.2) {
        imp.mat.opacity = (imp.life / 1.2) * 0.78;
      }
    }
  }

  dispose(): void {
    this.impactGeo.dispose();
    for (const tr of this.tracers) {
      tr.mesh.geometry.dispose();
      tr.mat.dispose();
    }
    for (const imp of this.impacts) imp.mat.dispose();
    this.viewGroup.traverse((obj) => {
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
