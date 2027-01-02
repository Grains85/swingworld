import * as THREE from "three";
import type { ZombieEntity } from "../GardenDefenceMode";

// One draw for all live objectives. Separate from the models so the marker
// never tumbles away with a defeated zombie or participates in collisions.
export class GardenTargets {
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly matrix = new THREE.Matrix4();

  constructor(capacity: number) {
    const positions: number[] = [];
    const colors: number[] = [];
    const indices: number[] = [];
    for (const [scale, shade] of [[1, 0x102039], [0.64, 0xffffff]]) {
      const color = new THREE.Color(shade);
      const n = positions.length / 3;
      for (const [x, y] of [[-1, .7], [0, .25], [1, .7], [1, 0], [0, -.7], [-1, 0]]) {
        positions.push(scale * x, scale * y, 0);
        colors.push(color.r, color.g, color.b);
      }
      indices.push(n, n+5, n+4, n, n+4, n+1, n+1, n+4, n+3, n+1, n+3, n+2);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    geometry.setIndex(indices);
    const material = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, fog: false, depthWrite: false });
    this.mesh = new THREE.InstancedMesh(geometry, material, capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // With no depth writes, opaque scenery drawn later can paint over even
    // a nearer marker. Draw after the lawn, still testing foreground depth.
    this.mesh.renderOrder = 50;
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
  }

  update(zombies: ZombieEntity[], bosses: boolean, camera: THREE.Camera): ZombieEntity | null {
    const mesh = this.mesh;
    mesh.material.color.setHex(bosses ? 0xffcb43 : 0xc3ff61);
    mesh.count = 0;
    let nearest: ZombieEntity | null = null;
    let distance = Infinity;
    for (const z of zombies) {
      if (z.knocked || !!z.boss !== bosses || z.rise > 0) continue;
      const p = z.group.position;
      const d = p.distanceTo(camera.position);
      const size = d * (bosses ? .029 : .025);
      const top = (z.boss?.model.height ?? (z.kind === "hat" ? 2.5 : 3)) * z.group.scale.y;
      this.matrix.makeScale(size, size, 1).setPosition(p.x, p.y + top + size, p.z);
      mesh.setMatrixAt(mesh.count++, this.matrix);
      const range = z.x ** 2 + z.z ** 2;
      if (range < distance) {
        nearest = z;
        distance = range;
      }
    }
    if (mesh.count) mesh.instanceMatrix.needsUpdate = true;
    return nearest;
  }
}
