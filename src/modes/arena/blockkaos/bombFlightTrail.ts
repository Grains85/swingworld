import * as THREE from "three";

// About 100 ms of the real trajectory at the 180 Hz physics step. A dark
// edge and a bright centre keep the trail visible over both lava and rock.
export class BombFlightTrail {
  private readonly points = Array.from({ length: 19 }, () => new THREE.Vector3());
  private readonly side = new THREE.Vector3();
  private readonly eye = new THREE.Vector3();
  private readonly positions = new THREE.BufferAttribute(new Float32Array(19 * 4 * 3), 3)
    .setUsage(THREE.DynamicDrawUsage);
  private count = 0;
  private warmed = false;
  readonly mesh: THREE.Mesh;

  constructor() {
    const geometry = new THREE.BufferGeometry();
    const indices: number[] = [];
    const colors: number[] = [];
    for (let i = 0; i < this.points.length; i++) {
      for (const edge of [true, false, false, true]) {
        const color = new THREE.Color(edge ? 0x071934 : 0x65faff);
        colors.push(color.r, color.g, color.b, (1 - i / 18) * .95);
      }
      if (!i) continue;
      for (let k = 0; k < 3; k++) {
        const j = i * 4 + k;
        indices.push(j - 4, j - 3, j, j, j - 3, j + 1);
      }
    }
    geometry.setAttribute("position", this.positions);
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 4));
    geometry.setIndex(indices);
    const material = new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, side: THREE.DoubleSide,
      depthWrite: false, fog: false, toneMapped: false,
    });
    material.forceSinglePass = true;
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.userData.ignoreClick = true;
    this.reset();
  }

  // Submit one degenerate triangle during initial scene warm-up so the
  // first live shot does not compile a new shader on impact.
  warm() {
    if (this.warmed) return;
    this.warmed = true;
    if (this.count) return;
    this.mesh.geometry.setDrawRange(0, 3);
    this.mesh.visible = true;
  }

  reset() {
    this.count = 0;
    this.mesh.visible = false;
  }

  sample(x: number, y: number, z: number) {
    this.count = Math.min(this.points.length, this.count + 1);
    for (let i = this.count - 1; i > 0; i--) this.points[i].copy(this.points[i - 1]);
    this.points[0].set(x, y, z);
  }

  draw(camera: THREE.Camera, radius: number) {
    this.mesh.visible = this.count >= 2;
    if (!this.mesh.visible) return;
    for (let i = 0; i < this.count; i++) {
      const p = this.points[i];
      this.eye.subVectors(camera.position, p);
      this.side.subVectors(this.points[Math.max(0, i - 1)], this.points[Math.min(i + 1, this.count - 1)])
        .cross(this.eye).normalize().multiplyScalar(radius * (1 - i / 18));
      for (let k = 0; k < 4; k++) {
        const w = k === 0 ? -1 : k === 1 ? -.45 : k === 2 ? .45 : 1;
        this.positions.setXYZ(i * 4 + k, p.x + w * this.side.x, p.y + w * this.side.y, p.z + w * this.side.z);
      }
    }
    this.mesh.geometry.setDrawRange(0, (this.count - 1) * 18);
    this.positions.needsUpdate = true;
  }
}
