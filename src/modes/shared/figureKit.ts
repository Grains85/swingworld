// The box of parts the games' own figures are built from: rounded shapes in one material per colour, welded
// together afterwards so that a figure costs a handful of draws.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export type Vec = readonly [number, number, number];

/** Welds the meshes that lie directly in a group and share a material into one each: a figure is then a handful of draws. */
export function weld(group: THREE.Object3D): void {
  const byMat = new Map<THREE.Material, THREE.Mesh[]>();
  for (const child of [...group.children]) {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh || mesh.children.length || mesh.name || mesh.renderOrder) continue;
    const m = mesh.material as THREE.Material;
    const batch = byMat.get(m);
    if (batch) batch.push(mesh);
    else byMat.set(m, [mesh]);
  }
  for (const [mat, meshes] of byMat) {
    if (meshes.length < 2) continue;
    // Keep shared vertices on rounded figures. mergeGeometries requires
    // consistent indexing, so give unindexed parts their original draw order.
    const indexed = meshes.some(mesh => mesh.geometry.index !== null);
    const parts = meshes.map((mesh) => {
      mesh.updateMatrix();
      const g = mesh.geometry.clone();
      if (indexed && !g.index) {
        const count = g.getAttribute("position").count;
        const order = count > 65535 ? new Uint32Array(count) : new Uint16Array(count);
        for (let i = 0; i < count; ++i) order[i] = i;
        g.setIndex(new THREE.BufferAttribute(order, 1));
      }
      g.applyMatrix4(mesh.matrix);
      return g;
    });
    const all = mergeGeometries(parts, false);
    parts.forEach((g) => g.dispose());
    if (!all) continue;
    for (const mesh of meshes) {
      group.remove(mesh);
      mesh.geometry.dispose();
    }
    group.add(new THREE.Mesh(all, mat));
  }
}

export function castShadows(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh && !(mesh.material as THREE.Material).transparent) mesh.castShadow = true;
  });
}

/** Builds with shared materials: one of each colour and finish per figure. */
export class Kit {
  private readonly made = new Map<string, THREE.Material>();
  private readonly round: readonly [number, number];

  /** `coarse`: for what stands by the hundred, or far away. */
  constructor(coarse = false) {
    this.round = coarse ? [10, 7] : [20, 14];
  }

  mat(color: number, rough = 0.6, metal = 0, glow = 0): THREE.Material {
    const key = [color, rough, metal, glow].join();
    let m = this.made.get(key);
    if (!m) {
      m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...(glow ? { emissive: color, emissiveIntensity: glow } : {}) });
      this.made.set(key, m);
    }
    return m;
  }

  add(to: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, at: Vec = [0, 0, 0], scale: Vec | number = 1, turn: Vec = [0, 0, 0]): THREE.Mesh {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(...at);
    if (typeof scale === "number") mesh.scale.setScalar(scale);
    else mesh.scale.set(...scale);
    mesh.rotation.set(...turn);
    to.add(mesh);
    return mesh;
  }

  ball(to: THREE.Object3D, r: number, mat: THREE.Material, at: Vec, scale: Vec | number = 1, turn: Vec = [0, 0, 0]): THREE.Mesh {
    return this.add(to, new THREE.SphereGeometry(r, ...this.round), mat, at, scale, turn);
  }

  tube(to: THREE.Object3D, top: number, bottom: number, h: number, mat: THREE.Material, at: Vec, turn: Vec = [0, 0, 0], sides = 18): THREE.Mesh {
    return this.add(to, new THREE.CylinderGeometry(top, bottom, h, sides), mat, at, 1, turn);
  }

  box(to: THREE.Object3D, w: number, h: number, d: number, mat: THREE.Material, at: Vec, turn: Vec = [0, 0, 0]): THREE.Mesh {
    return this.add(to, new THREE.BoxGeometry(w, h, d), mat, at, 1, turn);
  }

  /** Goggling eyes, one bigger than the other, under angry brows. */
  eyes(to: THREE.Object3D, at: Vec, apart: number, r: number, brow = 0x2a3a1c, iris = 0x111111): void {
    for (const s of [-1, 1]) {
      const size = s < 0 ? r : r * 0.8;
      this.ball(to, size, this.mat(0xffffff, 0.2), [at[0] + s * apart, at[1], at[2]]);
      this.ball(to, size * 0.45, this.mat(iris, 0.3, 0, iris === 0x111111 ? 0 : 0.8), [at[0] + s * apart * 0.88, at[1] - size * 0.08, at[2] + size * 0.76]);
      this.box(to, size * 2.1, size * 0.42, size * 0.7, this.mat(brow, 0.8), [at[0] + s * apart, at[1] + size * 1.02, at[2] + size * 0.35], [0, 0, s * 0.34]);
    }
  }

  /** A wide grin with a few square teeth. */
  grin(to: THREE.Object3D, at: Vec, w: number, h: number): void {
    this.box(to, w, h, h * 0.5, this.mat(0x1a0d12, 0.8), at);
    for (const [k, up] of [[-0.34, 1], [0.02, -1], [0.32, 1]]) this.box(to, w * 0.15, h * 0.46, h * 0.5, this.mat(0xfffbe8, 0.4), [at[0] + k * w, at[1] + up * h * 0.26, at[2] + h * 0.14]);
  }
}

