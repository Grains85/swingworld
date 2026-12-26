// What the player holds in Ökenskytten: a brass spyglass on a walnut stock that shoots the golf ball. One sees
// the back of it at the bottom right of the picture; the ball leaves a golden streak to where it landed.
import * as THREE from "three";
import { Kit, weld } from "../shared/figureKit";

type Fading = { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; life: number; full: number };

export class SpyglassRig {
  readonly viewGroup = new THREE.Group();
  readonly worldFxGroup = new THREE.Group();
  private readonly pivot = new THREE.Group();
  private readonly draw = new THREE.Group();
  private readonly muzzle = new THREE.Object3D();
  private readonly puff: THREE.Mesh;
  private readonly fading: Fading[] = [];
  private kick = 0;
  private clock = 0;
  private walking = 0;

  constructor() {
    const k = new Kit();
    const brass = k.mat(0xe6b04a, 0.22, 0.85, 0.06);
    const wood = k.mat(0x7a4426, 0.45, 0.05);
    const teal = k.mat(0x1f8f92, 0.4, 0.2);
    const along: [number, number, number] = [Math.PI / 2, 0, 0];
    const body = new THREE.Group();
    // the stock: one curved piece of walnut under the tube
    k.ball(body, 0.075, wood, [0, -0.1, 0.24], [0.62, 1.05, 2.4], [0.24, 0, 0]);
    k.ball(body, 0.055, wood, [0, -0.06, -0.06], [0.75, 0.8, 5.2]);
    k.ball(body, 0.03, brass, [0, -0.1, 0.02], [0.5, 0.9, 1]);
    // three brass tubes, one inside the other, with a turned ring at every joint
    k.tube(body, 0.052, 0.052, 0.42, teal, [0, 0, 0.02], along, 26);
    for (const z of [0.23, 0.02, -0.19]) k.add(body, new THREE.TorusGeometry(0.054, 0.01, 10, 30), brass, [0, 0, z]);
    k.tube(body, 0.034, 0.055, 0.09, brass, [0, 0, 0.28], along, 26);
    k.tube(body, 0.03, 0.03, 0.012, k.mat(0x2a4a66, 0.05, 0.2), [0, 0, 0.327], along, 22);
    weld(body);
    k.tube(this.draw, 0.042, 0.042, 0.36, brass, [0, 0, -0.34], along, 26);
    k.add(this.draw, new THREE.TorusGeometry(0.044, 0.009, 10, 30), brass, [0, 0, -0.5]);
    k.tube(this.draw, 0.033, 0.033, 0.3, brass, [0, 0, -0.64], along, 24);
    k.tube(this.draw, 0.05, 0.034, 0.1, brass, [0, 0, -0.82], [-Math.PI / 2, 0, 0], 26);
    weld(this.draw);
    this.muzzle.position.set(0, 0, -0.9);
    this.puff = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 10), new THREE.MeshBasicMaterial({ color: 0xfff0b8, transparent: true, opacity: 0, depthWrite: false }));
    this.puff.position.copy(this.muzzle.position);
    this.draw.add(this.muzzle, this.puff);
    this.pivot.add(body, this.draw);
    this.viewGroup.position.set(0.33, -0.27, -0.6);
    this.viewGroup.add(this.pivot);
  }

  setWalking(amount: number): void {
    this.walking = amount;
  }

  fire(target: THREE.Vector3, hit: boolean): void {
    this.kick = 1;
    this.viewGroup.updateWorldMatrix(true, true);
    const from = this.muzzle.getWorldPosition(new THREE.Vector3());
    const way = target.clone().sub(from);
    const streak = new THREE.CylinderGeometry(0.02, 0.05, Math.max(0.5, way.length()), 8);
    streak.rotateX(Math.PI / 2);
    this.fade(streak, hit ? 0xffd04a : 0xfff2cf, 0.45, from.clone().addScaledVector(way, 0.5), target);
    // a ball that hit nobody leaves a dent the size of itself
    if (!hit) this.fade(new THREE.CircleGeometry(0.09, 16), 0x7a5230, 6, target.clone().addScaledVector(way.normalize(), -0.05), from);
  }

  private fade(geo: THREE.BufferGeometry, color: number, life: number, at: THREE.Vector3, look: THREE.Vector3): void {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(at);
    mesh.lookAt(look);
    this.worldFxGroup.add(mesh);
    this.fading.push({ mesh, mat, life, full: life });
  }

  update(dt: number, aimX: number, aimY: number): void {
    this.clock += dt;
    this.kick = Math.max(0, this.kick - dt * 2.6);
    const back = this.kick * this.kick;
    const step = this.clock * 7.5;
    this.pivot.position.set(Math.sin(this.clock * 1.4) * 0.004 + Math.sin(step) * 0.02 * this.walking + aimX * 0.04, Math.cos(this.clock * 2.1) * 0.005 - Math.abs(Math.cos(step)) * 0.025 * this.walking + aimY * 0.03, back * 0.12);
    this.pivot.rotation.set(back * 0.2 + aimY * 0.06, -aimX * 0.08 - 0.06, 0);
    // the tubes slide into each other at the shot and out again
    this.draw.position.z = back * 0.2;
    const p = 1 - this.kick;
    this.puff.scale.setScalar(0.5 + p * 4);
    (this.puff.material as THREE.MeshBasicMaterial).opacity = this.kick > 0 ? Math.max(0, 0.9 - p * 2.6) : 0;
    for (let i = this.fading.length - 1; i >= 0; i--) {
      const f = this.fading[i];
      f.life -= dt;
      f.mat.opacity = 0.9 * Math.max(0, Math.min(1, (f.life / f.full) * 2));
      if (f.life > 0) continue;
      this.worldFxGroup.remove(f.mesh);
      f.mesh.geometry.dispose();
      f.mat.dispose();
      this.fading.splice(i, 1);
    }
  }

  dispose(): void {
    for (const f of this.fading) {
      f.mesh.geometry.dispose();
      f.mat.dispose();
    }
    this.viewGroup.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    });
  }
}
