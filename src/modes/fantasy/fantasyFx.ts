import * as THREE from "three";

type Particle = {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  spin: THREE.Vector3;
  life: number;
  maxLife: number;
  gravity: number;
  scaleStart: number;
  scaleEnd: number;
};

type ShockRing = {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
};

export class FantasyFxSystem {
  private readonly group = new THREE.Group();
  private readonly particles: Particle[] = [];
  private readonly rings: ShockRing[] = [];
  private readonly boxGeo = new THREE.BoxGeometry(0.28, 0.16, 0.06);
  private readonly coinGeo = new THREE.CylinderGeometry(0.26, 0.26, 0.07, 14);
  private readonly sphereGeo = new THREE.SphereGeometry(0.22, 10, 10);
  private readonly octaGeo = new THREE.OctahedronGeometry(0.24, 0);
  private readonly ringGeo = new THREE.RingGeometry(0.55, 0.85, 28);
  private readonly matCache = new Map<string, THREE.MeshStandardMaterial>();

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
  }

  private getMat(color: number, emissiveIntensity = 0.25, metalness = 0.15, roughness = 0.35): THREE.MeshStandardMaterial {
    const key = `${color}-${emissiveIntensity}-${metalness}-${roughness}`;
    let mat = this.matCache.get(key);
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity,
        metalness,
        roughness,
      });
      this.matCache.set(key, mat);
    }
    return mat;
  }

  private spawn(
    geo: THREE.BufferGeometry,
    mat: THREE.MeshStandardMaterial,
    pos: THREE.Vector3,
    vel: THREE.Vector3,
    maxLife: number,
    gravity: number,
    scaleStart: number,
    scaleEnd = 0.05,
  ): void {
    if (this.particles.length > 360) {
      const oldest = this.particles.shift();
      if (oldest) this.group.remove(oldest.mesh);
    }
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(pos);
    mesh.scale.setScalar(scaleStart);
    this.group.add(mesh);
    this.particles.push({
      mesh,
      vel,
      spin: new THREE.Vector3(
        (Math.random() - 0.5) * 11,
        (Math.random() - 0.5) * 11,
        (Math.random() - 0.5) * 11,
      ),
      life: 0,
      maxLife,
      gravity,
      scaleStart,
      scaleEnd,
    });
  }

  confettiBurst(pos: THREE.Vector3, count = 42, spread = 1.0): void {
    const colors = [0xff4d6d, 0xffd60a, 0x00bbf9, 0x38b000, 0x9b5de5, 0xff9e00, 0xf9a8d4];
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (3.5 + Math.random() * 8.5) * spread;
      const vy = (5.5 + Math.random() * 9.5) * spread;
      this.spawn(
        this.boxGeo,
        this.getMat(colors[i % colors.length], 0.35, 0.1, 0.4),
        pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.8, 0.3, (Math.random() - 0.5) * 0.8)),
        new THREE.Vector3(Math.cos(ang) * spd, vy, Math.sin(ang) * spd),
        1.5 + Math.random() * 1.1,
        8.5,
        1.15,
        0.15,
      );
    }
  }

  goldCoinFountain(pos: THREE.Vector3, count = 34): void {
    const mat = this.getMat(0xfacc15, 0.42, 0.85, 0.22);
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 2.2 + Math.random() * 5.8;
      this.spawn(
        this.coinGeo,
        mat,
        pos.clone().add(new THREE.Vector3(0, 0.45, 0)),
        new THREE.Vector3(Math.cos(ang) * spd, 8.5 + Math.random() * 7.5, Math.sin(ang) * spd),
        1.4 + Math.random() * 0.9,
        15.0,
        1.1,
        0.4,
      );
    }
    this.warpRingFlash(pos, 0xfde047, 0.8, 6.5);
  }

  candyShower(pos: THREE.Vector3, count = 44): void {
    const colors = [0xff4d6d, 0xf472b6, 0x34d399, 0x60a5fa, 0xfacc15, 0xc084fc, 0xfb923c];
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 3.0 + Math.random() * 8.0;
      this.spawn(
        i % 2 === 0 ? this.sphereGeo : this.boxGeo,
        this.getMat(colors[i % colors.length], 0.35, 0.15, 0.25),
        pos.clone().add(new THREE.Vector3(0, 0.4, 0)),
        new THREE.Vector3(Math.cos(ang) * spd, 7.0 + Math.random() * 8.5, Math.sin(ang) * spd),
        1.5 + Math.random() * 1.0,
        11.5,
        1.2,
        0.2,
      );
    }
    this.warpRingFlash(pos, 0xf472b6, 0.9, 7.5);
  }

  magicSparkles(pos: THREE.Vector3, color = 0xfef08a, count = 24): void {
    const mat = this.getMat(color, 0.85, 0.2, 0.2);
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 1.4 + Math.random() * 4.5;
      this.spawn(
        this.octaGeo,
        mat,
        pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.9, 0.25, (Math.random() - 0.5) * 0.9)),
        new THREE.Vector3(Math.cos(ang) * spd, 3.2 + Math.random() * 5.8, Math.sin(ang) * spd),
        0.95 + Math.random() * 0.75,
        2.5,
        0.9,
        0.05,
      );
    }
  }

  dinoEggHatch(pos: THREE.Vector3, shellColor = 0xfef3c7, glowColor = 0x4ade80): void {
    const shellMat = this.getMat(shellColor, 0.15, 0.05, 0.5);
    for (let i = 0; i < 20; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 3.2 + Math.random() * 5.5;
      this.spawn(
        this.octaGeo,
        shellMat,
        pos.clone().add(new THREE.Vector3(0, 0.5, 0)),
        new THREE.Vector3(Math.cos(ang) * spd, 5.5 + Math.random() * 5.5, Math.sin(ang) * spd),
        1.1 + Math.random() * 0.6,
        14.0,
        1.25,
        0.2,
      );
    }
    this.magicSparkles(pos, glowColor, 22);
    this.warpRingFlash(pos, glowColor, 0.6, 5.2);
  }

  waterPlume(pos: THREE.Vector3, intensity = 1.0): void {
    const foamMat = this.getMat(0xe0f2fe, 0.3, 0.0, 0.3);
    const aquaMat = this.getMat(0x22d3ee, 0.25, 0.05, 0.25);
    const count = Math.round(20 * intensity);
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (1.5 + Math.random() * 4.5) * intensity;
      this.spawn(
        this.sphereGeo,
        i % 2 === 0 ? foamMat : aquaMat,
        pos.clone().add(new THREE.Vector3(0, 0.2, 0)),
        new THREE.Vector3(Math.cos(ang) * spd, (5.5 + Math.random() * 7.5) * intensity, Math.sin(ang) * spd),
        0.85 + Math.random() * 0.5,
        16.0,
        0.85 * intensity,
        0.15,
      );
    }
    this.warpRingFlash(pos, 0x67e8f9, 0.7, 4.8 * intensity);
  }

  cannonExplosion(pos: THREE.Vector3, intensity = 1.0): void {
    const fireMat = this.getMat(0xf97316, 0.9, 0.0, 0.3);
    const yellowMat = this.getMat(0xfacc15, 0.95, 0.0, 0.2);
    const smokeMat = this.getMat(0x475569, 0.08, 0.0, 0.9);
    const count = Math.round(32 * intensity);
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (3.0 + Math.random() * 8.5) * intensity;
      const mat = i % 3 === 0 ? yellowMat : i % 3 === 1 ? fireMat : smokeMat;
      this.spawn(
        this.sphereGeo,
        mat,
        pos.clone().add(new THREE.Vector3(0, 0.5, 0)),
        new THREE.Vector3(Math.cos(ang) * spd, (4.5 + Math.random() * 8.5) * intensity, Math.sin(ang) * spd),
        0.9 + Math.random() * 0.7,
        9.5,
        1.4 * intensity,
        0.1,
      );
    }
    this.warpRingFlash(pos, 0xfb923c, 1.0, 8.0 * intensity);
  }


  /** Hilarious multi-layered 3D robot explosion: flying metal debris/gears, bright orange/cyan sparks, smoke puffs & shockwave! */
  robotExplosion(pos: THREE.Vector3): void {
    const sparkColors = [0xff6b00, 0xfacc15, 0x22d3ee, 0xff3b30, 0xffffff];
    for (let i = 0; i < 34; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 4.5 + Math.random() * 11.5;
      this.spawn(
        this.octaGeo,
        this.getMat(sparkColors[i % sparkColors.length], 1.15, 0.2, 0.2),
        pos.clone(),
        new THREE.Vector3(Math.cos(ang) * spd, 4.5 + Math.random() * 9.5, Math.sin(ang) * spd),
        0.55 + Math.random() * 0.45,
        15,
        1.1,
        0.05,
      );
    }
    const partColors = [0xef4444, 0xfacc15, 0x06b6d4, 0x94a3b8, 0x334155, 0xf97316];
    for (let i = 0; i < 18; i++) {
      const ang = (i / 18) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
      const spd = 3.2 + Math.random() * 8.2;
      const geo = i % 3 === 0 ? this.coinGeo : this.boxGeo;
      this.spawn(
        geo,
        this.getMat(partColors[i % partColors.length], i % 4 === 0 ? 0.45 : 0.08, 0.35, 0.65),
        pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.8, 0.3 + Math.random() * 0.8, (Math.random() - 0.5) * 0.8)),
        new THREE.Vector3(Math.cos(ang) * spd, 6.5 + Math.random() * 8.5, Math.sin(ang) * spd),
        1.15 + Math.random() * 0.65,
        18,
        1.85 + Math.random() * 0.9,
        0.35,
      );
    }
    const smokeColors = [0xe2e8f0, 0x94a3b8, 0xfef08a];
    for (let i = 0; i < 10; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 1.0 + Math.random() * 2.8;
      this.spawn(
        this.sphereGeo,
        this.getMat(smokeColors[i % smokeColors.length], 0.15, 0.95, 0.0),
        pos.clone().add(new THREE.Vector3(0, 0.4, 0)),
        new THREE.Vector3(Math.cos(ang) * spd, 3.2 + Math.random() * 3.8, Math.sin(ang) * spd),
        0.9 + Math.random() * 0.5,
        -1.2,
        1.4,
        3.2,
      );
    }
    this.warpRingFlash(pos, 0xff6b00, 0.8, 7.2);
    this.warpRingFlash(pos, 0x22d3ee, 1.2, 9.8);
  }

  heartBurst(pos: THREE.Vector3, count = 16): void {
    const colors = [0xf43f5e, 0xfb7185, 0xfde047, 0xf9a8d4];
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 1.2 + Math.random() * 3.4;
      this.spawn(
        this.octaGeo,
        this.getMat(colors[i % colors.length], 0.6, 0.1, 0.3),
        pos.clone().add(new THREE.Vector3(0, 1.2, 0)),
        new THREE.Vector3(Math.cos(ang) * spd, 4.5 + Math.random() * 4.5, Math.sin(ang) * spd),
        1.2 + Math.random() * 0.6,
        3.5,
        1.0,
        0.1,
      );
    }
  }

  warpRingFlash(pos: THREE.Vector3, color = 0x38bdf8, startScale = 1.0, endScale = 7.5): void {
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.ringGeo, mat);
    mesh.position.copy(pos);
    mesh.position.y += 0.25;
    mesh.rotation.x = -Math.PI / 2;
    mesh.scale.setScalar(startScale);
    this.group.add(mesh);
    this.rings.push({ mesh, life: 0, maxLife: 0.65, startScale, endScale });
  }

  update(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.group.remove(p.mesh);
        this.particles.splice(i, 1);
        continue;
      }
      p.vel.y -= p.gravity * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.x += p.spin.x * dt;
      p.mesh.rotation.y += p.spin.y * dt;
      p.mesh.rotation.z += p.spin.z * dt;
      const t = p.life / p.maxLife;
      const s = p.scaleStart + (p.scaleEnd - p.scaleStart) * t;
      p.mesh.scale.setScalar(Math.max(0.01, s));
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life += dt;
      if (r.life >= r.maxLife) {
        this.group.remove(r.mesh);
        (r.mesh.material as THREE.Material).dispose();
        this.rings.splice(i, 1);
        continue;
      }
      const t = r.life / r.maxLife;
      const s = r.startScale + (r.endScale - r.startScale) * (1 - (1 - t) * (1 - t));
      r.mesh.scale.setScalar(s);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = 0.88 * (1 - t);
    }
  }

  dispose(): void {
    for (const p of this.particles) this.group.remove(p.mesh);
    this.particles.length = 0;
    for (const r of this.rings) {
      this.group.remove(r.mesh);
      (r.mesh.material as THREE.Material).dispose();
    }
    this.rings.length = 0;
    this.boxGeo.dispose();
    this.coinGeo.dispose();
    this.sphereGeo.dispose();
    this.octaGeo.dispose();
    this.ringGeo.dispose();
    for (const m of this.matCache.values()) m.dispose();
    this.matCache.clear();
  }
}

export class FantasyTrail {
  readonly line: THREE.Line;
  private readonly positions: Float32Array;
  private readonly maxPoints: number;
  private count = 0;

  constructor(color: number, maxPoints = 120) {
    this.maxPoints = maxPoints;
    this.positions = new Float32Array(maxPoints * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this.positions, 3));
    geo.setDrawRange(0, 0);
    const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.9 });
    this.line = new THREE.Line(geo, mat);
    this.line.frustumCulled = false;
  }

  reset(start?: THREE.Vector3): void {
    this.count = 0;
    if (start) this.push(start);
    else this.line.geometry.setDrawRange(0, 0);
  }

  push(p: THREE.Vector3): void {
    if (this.count >= this.maxPoints) {
      this.positions.copyWithin(0, 3);
      this.count = this.maxPoints - 1;
    }
    const i = this.count * 3;
    this.positions[i] = p.x;
    this.positions[i + 1] = p.y;
    this.positions[i + 2] = p.z;
    this.count += 1;
    const attr = this.line.geometry.getAttribute("position") as THREE.BufferAttribute;
    attr.needsUpdate = true;
    this.line.geometry.setDrawRange(0, this.count);
  }

  dispose(): void {
    this.line.geometry.dispose();
    (this.line.material as THREE.Material).dispose();
  }
}
