// The clockwork foxes of Ökenskytten: tin toys with enormous ears and a key in the back that have run off with
// the town's figs. They lean out from behind things; hit, they come apart in springs and cogs and are gone.
import * as THREE from "three";
import { castShadows, Kit, weld } from "../shared/figureKit";

export type FoxSpec = {
  name: string;
  cover: [number, number, number];
  peek: [number, number, number];
  yaw: number;
  speed: number;
  phase: number;
  startsOut?: boolean;
};

const COATS: readonly (readonly [number, number])[] = [[0xf08a3c, 0xd8433c], [0x3fa8b8, 0xf2b632], [0xe86a8a, 0x7a4fc0], [0xf2c23c, 0x1f9a9a]];

type FoxMould = { body: THREE.Group; head: THREE.Group; key: THREE.Group };
const moulds: FoxMould[] = [];

function mould(n: number): FoxMould {
  if (moulds[n]) return moulds[n];
  const [coat, scarf] = COATS[n];
  const k = new Kit();
  const tin = k.mat(coat, 0.32, 0.35);
  const cream = k.mat(0xfff0d8, 0.4, 0.2);
  const brass = k.mat(0xe0ac3c, 0.25, 0.8);
  const dark = k.mat(0x2a2028, 0.35);
  const body = new THREE.Group();
  k.ball(body, 0.33, tin, [0, 0.62, 0], [1, 1.25, 0.92]);
  k.ball(body, 0.26, cream, [0, 0.58, 0.12], [0.9, 1.2, 0.85]);
  k.tube(body, 0.336, 0.336, 0.04, brass, [0, 0.62, 0], [0, 0, 0], 28);
  for (const s of [-1, 1]) {
    k.tube(body, 0.08, 0.1, 0.3, tin, [s * 0.16, 0.2, 0], [0, 0, 0], 12);
    k.ball(body, 0.12, dark, [s * 0.16, 0.07, 0.07], [0.9, 0.6, 1.4]);
    k.tube(body, 0.06, 0.07, 0.4, tin, [s * 0.36, 0.78, 0.1], [0.7, 0, s * 0.5], 10);
    k.ball(body, 0.09, dark, [s * 0.42, 0.64, 0.24]);
    k.ball(body, 0.035, brass, [s * 0.13, 0.86, 0.27]);
  }
  k.ball(body, 0.2, tin, [0.24, 0.5, -0.42], [0.7, 0.8, 1.6], [0.5, 0.5, 0]);
  k.ball(body, 0.15, cream, [0.4, 0.66, -0.7], [0.8, 0.9, 1.1]);
  k.add(body, new THREE.TorusGeometry(0.2, 0.075, 8, 20), k.mat(scarf, 0.9), [0, 1.0, 0], [1, 1, 1.2], [Math.PI / 2, 0, 0]);
  k.box(body, 0.13, 0.34, 0.05, k.mat(scarf, 0.9), [0.14, 0.85, 0.26], [0.15, 0, -0.2]);
  // the fig it has made off with
  k.ball(body, 0.13, k.mat(0x7a3f8f, 0.5), [-0.42, 0.7, 0.36], [1, 1.15, 1]);
  k.tube(body, 0.02, 0.03, 0.09, k.mat(0x5aa84a, 0.7), [-0.42, 0.88, 0.36], [0, 0, 0.2], 6);
  weld(body);
  const head = new THREE.Group();
  k.ball(head, 0.32, tin, [0, 0, 0], [1.08, 0.92, 0.95]);
  k.ball(head, 0.2, cream, [0, -0.09, 0.2], [1.05, 0.72, 1.2]);
  k.ball(head, 0.055, dark, [0, -0.03, 0.44]);
  for (const s of [-1, 1]) {
    k.ball(head, 0.085, k.mat(0xffffff, 0.12), [s * 0.14, 0.08, 0.25]);
    k.ball(head, 0.045, dark, [s * 0.13, 0.08, 0.32]);
    // ears like sails
    k.add(head, new THREE.ConeGeometry(0.24, 0.68, 18), tin, [s * 0.32, 0.42, -0.02], [1, 1, 0.42], [0, 0, -s * 0.5]);
    k.add(head, new THREE.ConeGeometry(0.16, 0.5, 16), k.mat(0xffb8a8, 0.6), [s * 0.31, 0.39, 0.05], [1, 1, 0.36], [0, 0, -s * 0.5]);
    k.ball(head, 0.03, brass, [s * 0.27, -0.06, 0.16]);
  }
  weld(head);
  const key = new THREE.Group();
  k.tube(key, 0.03, 0.03, 0.26, brass, [0, 0, -0.1], [Math.PI / 2, 0, 0], 8);
  for (const s of [-1, 1]) k.add(key, new THREE.TorusGeometry(0.09, 0.028, 8, 16), brass, [s * 0.1, 0, -0.25]);
  weld(key);
  for (const g of [body, head, key]) castShadows(g);
  moulds[n] = { body, head, key };
  return moulds[n];
}

export class TinFox {
  readonly name: string;
  readonly group = new THREE.Group();
  readonly headHitMesh: THREE.Mesh;
  readonly bodyHitMesh: THREE.Mesh;
  alive = true;
  private readonly spec: FoxSpec;
  private readonly tilt = new THREE.Group();
  private readonly head: THREE.Group;
  private readonly key: THREE.Group;
  private clock = 0;
  private speedMult = 1;
  private gone = 0;
  private spin = 1;

  constructor(spec: FoxSpec, index: number) {
    this.spec = spec;
    this.name = spec.name;
    const m = mould(index % COATS.length);
    this.head = m.head.clone(true);
    this.head.position.y = 1.28;
    this.key = m.key.clone(true);
    this.key.position.set(0, 0.7, -0.3);
    this.tilt.add(m.body.clone(true), this.head, this.key);
    this.group.add(this.tilt);
    const unseen = new THREE.MeshBasicMaterial({ visible: false });
    this.headHitMesh = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 10), unseen);
    this.headHitMesh.position.y = 1.34;
    this.bodyHitMesh = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.05, 0.7), unseen);
    this.bodyHitMesh.position.y = 0.5;
    this.tilt.add(this.headHitMesh, this.bodyHitMesh);
    this.reset(1);
  }

  reset(speedMult: number): void {
    this.speedMult = speedMult;
    this.clock = this.spec.startsOut ? Math.PI / 2 : this.spec.phase;
    this.alive = true;
    this.gone = 0;
    this.group.visible = true;
    this.group.scale.setScalar(1);
    this.tilt.rotation.set(0, 0, 0);
    this.tilt.position.set(0, 0, 0);
    this.head.position.y = 1.28;
    this.head.rotation.set(0, 0, 0);
    this.pose();
  }

  /** 0 hidden … 1 all the way out. */
  getPeekFactor(): number {
    return (THREE.MathUtils.clamp(Math.sin(this.clock) * 1.45, -1, 1) + 1) / 2;
  }

  getHeadWorldPos(out = new THREE.Vector3()): THREE.Vector3 {
    this.group.updateMatrixWorld(true);
    return this.headHitMesh.getWorldPosition(out);
  }

  getBodyWorldPos(out = new THREE.Vector3()): THREE.Vector3 {
    this.group.updateMatrixWorld(true);
    return this.bodyHitMesh.getWorldPosition(out);
  }

  /** Hit: up in the air it goes, spinning, and its head pops off on a spring if that was what the ball found. */
  knockOut(onTheHead: boolean): void {
    if (!this.alive) return;
    this.alive = false;
    this.gone = 0.0001;
    this.spin = Math.random() > 0.5 ? 1 : -1;
    if (onTheHead) this.head.position.y += 0.35;
  }

  update(dt: number): void {
    this.key.rotation.z += dt * (this.alive ? 3.5 : 22);
    if (this.alive) {
      this.clock += dt * this.spec.speed * this.speedMult;
      this.pose();
      return;
    }
    if (this.gone > 1.15) {
      this.group.visible = false;
      return;
    }
    this.gone += dt;
    this.tilt.position.y = Math.max(0, this.gone * 5.2 - this.gone * this.gone * 5.4);
    this.tilt.rotation.y += dt * 13 * this.spin;
    this.tilt.rotation.x = Math.sin(this.gone * 6) * 0.5;
    this.head.position.y = 1.5 + Math.abs(Math.sin(this.gone * 14)) * 0.5;
    this.group.scale.setScalar(Math.max(0.01, 1 - Math.max(0, this.gone - 0.75) * 2.5));
  }

  private pose(): void {
    const out = this.getPeekFactor();
    const { cover, peek, yaw } = this.spec;
    this.group.position.set(
      THREE.MathUtils.lerp(cover[0], peek[0], out),
      cover[1] + Math.abs(Math.sin(this.clock * 6)) * 0.05 * (1 - Math.abs(out * 2 - 1)),
      THREE.MathUtils.lerp(cover[2], peek[2], out),
    );
    this.group.rotation.y = yaw + Math.sin(this.clock * 0.7) * 0.12;
    this.tilt.rotation.z = (out - 0.5) * -0.12 * Math.sign(peek[0] - cover[0]);
    this.head.rotation.z = Math.sin(this.clock * 2.2) * 0.12;
    this.head.rotation.y = Math.sin(this.clock * 1.3) * 0.25;
  }

  dispose(): void {
    this.headHitMesh.geometry.dispose();
    this.bodyHitMesh.geometry.dispose();
    (this.headHitMesh.material as THREE.Material).dispose();
  }
}
