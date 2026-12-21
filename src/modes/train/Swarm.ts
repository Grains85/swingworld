import { batch, Impacts, type Impact } from "./Impacts";
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

function robotGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  function box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: number,
    light = 1,
  ) {
    const part = new THREE.BoxGeometry(w, h, d).translate(x, y, z);
    const tint = new THREE.Color(color).multiplyScalar(light);
    const colors = new THREE.BufferAttribute(
      new Float32Array(part.attributes.position.count * 3),
      3,
    );
    for (let i = 0; i < colors.count; i++)
      colors.setXYZ(i, tint.r, tint.g, tint.b);
    parts.push(part.setAttribute("color", colors));
  }
  box(0, 0.35, 0, 1.04, 0.68, 0.72, 0xc0dbf9);
  box(0, 0.34, 0.36, 0.95, 0.4, 0.08, 0x101931);
  box(0, -0.22, 0, 0.76, 0.53, 0.54, 0x50709d);
  box(0, -0.21, 0.28, 0.26, 0.23, 0.06, 0xff842a, 3);
  for (const s of [-1, 1]) {
    box(s * 0.22, 0.36, 0.42, 0.23, 0.12, 0.04, 0xff3420, 5);
    box(s * 0.53, -0.18, 0, 0.23, 0.54, 0.42, 0xff9a32);
    box(s * 0.24, -0.63, 0.03, 0.33, 0.31, 0.52, 0x243650);
  }
  return mergeGeometries(parts);
}

export class Swarm {
  readonly bots = batch(
    robotGeometry(),
    new THREE.MeshStandardMaterial({ vertexColors: true }),
    7600,
  );
  readonly effects = new Impacts();
  private impact: Impact = "ice";
  private readonly actors = Array.from({ length: 7600 }, () => ({
    pos: new THREE.Vector3(),
    vel: new THREE.Vector3(),
    life: 0,
    spin: 0,
  }));
  private size = 0;
  private readonly dummy = new THREE.Object3D();
  private readonly nearest = new THREE.Vector3();
  private readonly line = new THREE.Line3();

  reset(z: number, impact: Impact) {
    this.size = 0;
    this.impact = impact;
    this.effects.reset(impact);
    // Arc-shaped ranks give straight and angled shots comparable density.
    for (let row = 0; row < 81; row++) {
      const depth = 4 + row * 1.2;
      const spacing = 1.42 / depth;
      const offset = (row * 0.618034) % 1;
      const width = Math.ceil(1.17 / spacing);
      for (let i = -width; i <= width; i++) {
        const angle = (i + offset) * spacing;
        const a = this.actors[this.size++];
        a.pos.set(Math.sin(angle) * depth, 0.82, z - Math.cos(angle) * depth);
        a.life = 0;
        a.spin = -angle;
      }
    }
    this.update(0);
  }

  sweep(from: THREE.Vector3, to: THREE.Vector3, lift: number) {
    // Only the narrow lane around the ball counts. Flying ranks rise to
    // intercept lofted shots, so a hit takes place at ball height.
    const radius = 1.86;
    this.line.set(from, to);
    let hits = 0;
    for (let i = 0; i < this.size; i++) {
      const a = this.actors[i];
      if (a.life !== 0) continue;
      const dx = a.pos.x - to.x,
        dz = a.pos.z - to.z;
      const gapSq = dx * dx + dz * dz;
      if (gapSq > 144) {
        a.pos.y = 0.82;
        continue;
      }
      const reach = 1 - THREE.MathUtils.smoothstep(Math.sqrt(gapSq), 2, 12);
      a.pos.y = 0.82 + Math.max(0, to.y - 0.82) * reach;
      this.line.closestPointToPoint(a.pos, true, this.nearest);
      const distance = this.nearest.distanceTo(a.pos);
      if (distance > radius) continue;
      hits++;
      if (this.impact === "ice") {
        a.life = 0.18 + Math.random() * 0.09;
        a.vel.subVectors(to, from).normalize().multiplyScalar(5);
        a.vel.x += Math.sign(dx) * 3;
        a.vel.y = 2;
        continue;
      }
      this.effects.burst(a.pos);
      if (this.impact === "spikes") {
        a.life = -1;
        continue;
      }
      a.life =
        this.impact === "fire"
          ? 0.19 + Math.random() * 0.12
          : 0.52 + Math.random() * 0.18;
      a.spin = (Math.random() > 0.5 ? 1 : -1) * (6 + Math.random() * 9);
      a.vel
        .subVectors(a.pos, this.nearest)
        .normalize()
        .multiplyScalar(7 + Math.random() * 11);
      a.vel.y = lift * (1.3 - (0.6 * distance) / radius) + Math.random() * 6;
      a.vel.x += this.line.end.x - this.line.start.x;
      a.vel.z -= 3;
      if (this.impact === "water") a.vel.multiplyScalar(0.62);
    }
    return hits;
  }

  update(dt: number) {
    const d = this.dummy;
    let n = 0;
    this.effects.shells.count = 0;
    d.scale.setScalar(1);
    for (let i = 0; i < this.size; i++) {
      const a = this.actors[i];
      if (a.life < 0) continue;
      if (a.life === 0 && a.pos.y > 0.82)
        a.pos.y = Math.max(0.82, a.pos.y - dt * 4);
      if (a.life > 0) {
        a.pos.addScaledVector(a.vel, dt);
        if (this.impact !== "ice") a.vel.y -= 24 * dt;
        a.life -= dt;
        if (a.life <= 0 || a.pos.y < 0.3) {
          if (this.impact === "ice") this.effects.burst(a.pos);
          a.life = -1;
          continue;
        }
        if (this.impact === "ice") {
          this.effects.freeze(a.pos, a.life);
          d.rotation.set(0, a.spin, 0);
        } else d.rotation.set(a.life * a.spin, a.spin, a.life * 8);
      } else d.rotation.set(0, a.spin, 0);
      d.position.copy(a.pos);
      d.updateMatrix();
      this.bots.setMatrixAt(n++, d.matrix);
    }
    this.bots.count = n;
    this.bots.instanceMatrix.needsUpdate = true;
    this.effects.update(dt);
  }
}
