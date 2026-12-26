import * as THREE from "three";

export type Impact = "ice" | "fire" | "spikes" | "water";

export function batch<M extends THREE.Material>(
  geometry: THREE.BufferGeometry,
  material: M,
  size: number,
) {
  const mesh = new THREE.InstancedMesh(geometry, material, size);
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.count = 0;
  return mesh;
}

// One instanced cloud per shatter. The fine splinters share a single geometry.
function frostCloud() {
  const vertices = [];
  const p = new THREE.Vector3();
  for (let i = 0; i < 960; i++) {
    p.randomDirection().multiplyScalar(0.2 + Math.random() * 0.8);
    const r = 0.002 + Math.random() * 0.006;
    vertices.push(
      p.x - r,
      p.y,
      p.z,
      p.x + r,
      p.y,
      p.z,
      p.x,
      p.y + r * 3,
      p.z + r,
    );
  }
  return new THREE.BufferGeometry().setAttribute(
    "position",
    new THREE.Float32BufferAttribute(vertices, 3),
  );
}

const capacity = 4096;
const colors = {
  ice: [0xb2ffff, 0x68cfff, 0xf3ffff],
  fire: [0xff450b, 0xffba24, 0xfff49e],
  spikes: [0xf470ff, 0xd3eaff, 0x7488b1],
  water: [0x228aff, 0x61dfff, 0xb2d9f9],
};

export class Impacts extends THREE.Group {
  readonly shards = batch(
    new THREE.OctahedronGeometry(),
    new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.22 }),
    capacity,
  );
  readonly spheres = batch(
    new THREE.IcosahedronGeometry(1, 1),
    new THREE.MeshBasicMaterial(),
    capacity,
  );
  readonly metal = batch(
    new THREE.BoxGeometry(),
    new THREE.MeshStandardMaterial({ metalness: 0.4 }),
    capacity,
  );
  readonly rings = batch(
    new THREE.TorusGeometry(1, 0.019, 6, 30),
    new THREE.MeshBasicMaterial(),
    256,
  );
  readonly clouds = batch(
    frostCloud(),
    new THREE.MeshBasicMaterial({
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.66,
      depthWrite: false,
      color: 0xbbfaff,
    }),
    128,
  );
  readonly shells = batch(
    new THREE.IcosahedronGeometry(1, 1),
    new THREE.MeshStandardMaterial({
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      flatShading: true,
      color: 0x61ddff,
      emissive: 0x196fb1,
    }),
    128,
  );
  private readonly pool = Array.from({ length: capacity }, () => ({
    pos: new THREE.Vector3(),
    vel: new THREE.Vector3(),
    color: new THREE.Color(),
    remaining: 0,
    duration: 0,
    size: 0,
    kind: "shards" as
      "shards" | "spheres" | "metal" | "rings" | "clouds" | "flame",
  }));
  private cursor = 0;
  private impact: Impact = "ice";
  private readonly dummy = new THREE.Object3D();
  constructor() {
    super();
    this.add(
      this.shards,
      this.spheres,
      this.metal,
      this.rings,
      this.clouds,
      this.shells,
    );
  }
  reset(impact: Impact) {
    this.impact = impact;
    for (const f of this.pool) f.remaining = 0;
    this.cursor = 0;
    for (const mesh of this.children as THREE.InstancedMesh[]) mesh.count = 0;
  }
  private particle(
    at: THREE.Vector3,
    kind: (typeof this.pool)[number]["kind"],
    duration: number,
    size: number,
  ) {
    const f = this.pool[this.cursor++ % capacity];
    f.pos.copy(at);
    f.vel.set(0, 0, 0);
    f.kind = kind;
    f.size = size;
    f.remaining = f.duration = duration;
    f.color.setHex(colors[this.impact][Math.floor(Math.random() * 3)]);
    return f;
  }
  freeze(at: THREE.Vector3, life: number) {
    const d = this.dummy;
    d.position.copy(at);
    d.rotation.set(0, at.x, 0);
    d.scale.set(0.93, 1.22, 0.84).multiplyScalar(1.05 - life * 0.5);
    d.updateMatrix();
    if (this.shells.count < 128)
      this.shells.setMatrixAt(this.shells.count++, d.matrix);
  }
  burst(at: THREE.Vector3, finish = false) {
    const type = this.impact;
    if (type === "ice" && !finish) this.particle(at, "clouds", 0.32, 3.8);
    if (type === "water" && !finish) {
      for (let i = 0; i < 2; i++) {
        const f = this.particle(at, "rings", 0.46 + i * 0.1, 1.45 + i * 0.5);
        f.vel.y = 1 + i * 3;
        f.color.setHex(0x55b9f4);
      }
    }
    if (type === "fire" && !finish) {
      for (let i = 0; i < 7; i++) {
        const f = this.particle(
          at,
          "flame",
          0.24 + Math.random() * 0.24,
          0.38 + Math.random() * 0.42,
        );
        f.vel.randomDirection().multiplyScalar(3.2);
        f.vel.y += 3;
        f.vel.x += Math.sign(at.x) * 3;
      }
    }
    const count = finish
      ? 12
      : type === "ice"
        ? 40
        : type === "water"
          ? 30
          : 20;
    for (let i = 0; i < count; i++) {
      const plate = type === "spikes" && i < 8 && !finish;
      const kind = plate ? "metal" : type === "water" ? "spheres" : "shards";
      const f = this.particle(
        at,
        kind,
        0.32 + Math.random() * 0.38,
        0.043 + Math.random() * 0.092,
      );
      f.vel.randomDirection().multiplyScalar(3 + Math.random() * 9);
      f.vel.y += 4;
      if (type === "water") {
        f.vel.x *= 0.46;
        f.vel.z *= 0.46;
        f.vel.y = 4 + Math.random() * 11;
      } else if (type === "spikes") {
        f.vel.y *= 0.55;
        if (plate) f.size = 0.28 + Math.random() * 0.4;
        else f.color.setHex(0xe856ff).multiplyScalar(2);
      } else if (type === "fire") f.color.multiplyScalar(2);
      if (finish) f.vel.multiplyScalar(0.45);
    }
  }
  /** What a bomb throws up round it: rings running out along the ground, and scrap (its fire: shared/bombBlast.ts). */
  debris(at: THREE.Vector3) {
    const from = at.clone();
    from.y = Math.max(0.6, from.y);
    for (let i = 0; i < 3; i++) {
      const f = this.particle(from, "rings", 0.38 + i * 0.14, 7 + i * 3);
      f.color.setRGB(3, 1.7 - i * 0.3, 0.5);
    }
    for (let i = 0; i < 110; i++) {
      const metal = i % 3 === 0;
      const f = this.particle(from, metal ? "metal" : "shards", 0.6 + Math.random() * 0.8, metal ? 0.14 + Math.random() * 0.24 : 0.05 + Math.random() * 0.09);
      f.vel.randomDirection().multiplyScalar(7 + Math.random() * 16);
      f.vel.y = Math.abs(f.vel.y) + 6;
      if (metal) f.color.setHex(0x5f7da3);
      else f.color.setRGB(3, 1 + Math.random() * 1.2, 0.2);
    }
  }
  update(dt: number) {
    const d = this.dummy;
    for (const mesh of this.children as THREE.InstancedMesh[])
      if (mesh !== this.shells) mesh.count = 0;
    for (const f of this.pool) {
      if (f.remaining <= 0) continue;
      const age = 1 - f.remaining / f.duration;
      const fade = 1 - age * age;
      f.remaining -= dt;
      f.pos.addScaledVector(f.vel, dt);
      if (f.kind === "clouds") f.vel.y -= 15 * dt;
      else if (f.kind !== "rings" && f.kind !== "flame") f.vel.y -= 28 * dt;
      if (f.pos.y < 0) {
        f.remaining = 0;
        continue;
      }
      d.position.copy(f.pos);
      d.rotation.set(age * 9, f.vel.x, age * 14);
      const size = f.size * fade;
      switch (f.kind) {
        case "clouds":
          d.rotation.set(0, f.pos.x, 0);
          d.scale.setScalar(f.size * (0.12 + age));
          break;
        case "rings":
          d.rotation.set(Math.PI / 2, 0, 0);
          d.scale.setScalar(f.size * (0.24 + age) * Math.min(1, fade * 3));
          break;
        case "flame":
          d.scale.setScalar(
            f.size * Math.sin(Math.PI * (0.19 + 0.81 * age)) * (1 - age * 0.48),
          );
          if (age < 0.23) f.color.setRGB(3, 1.3, 0.16);
          else if (age < 0.82)
            f.color.setRGB(2.4, 1.25 * (0.84 - age) ** 2, 0.012);
          else {
            f.color.setRGB(0.12, 0.09, 0.1);
            d.scale.multiplyScalar(0.62);
          }
          break;
        case "metal":
          d.scale.set(size, size * 0.72, size * 0.4);
          break;
        case "spheres":
          d.scale.set(size * 0.8, size * 1.35, size * 0.8);
          break;
        case "shards":
          d.scale.set(
            size,
            size * 0.66,
            size * (this.impact === "spikes" ? 4 : 2.3),
          );
          break;
      }
      d.updateMatrix();
      const mesh = f.kind === "flame" ? this.spheres : this[f.kind];
      if (mesh.count >= mesh.instanceMatrix.count) continue;
      if (mesh !== this.clouds) mesh.setColorAt(mesh.count, f.color);
      mesh.setMatrixAt(mesh.count++, d.matrix);
    }
    for (const mesh of this.children as THREE.InstancedMesh[]) {
      if (!mesh.count) continue;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }
}
