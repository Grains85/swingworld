// Armored desert sentry automatons of Ökenskytten: dark-steel and brushed-brass tactical targets with
// glowing amber visors and crimson bullseye cores. They lean out from behind sandstone cover; hit, they
// burst apart in sparks and spinning armor plates.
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

// [armorPlate, accentTrim, coreGlow]
const COATS: readonly (readonly [number, number, number])[] = [
  [0x363d46, 0xc88a32, 0xff3b2f],
  [0x2d3a42, 0xd49b38, 0xff5a1f],
  [0x3f3632, 0xb87a2e, 0xff2e4c],
  [0x323b36, 0xd29c3a, 0xff4828],
];

type FoxMould = { body: THREE.Group; head: THREE.Group; key: THREE.Group };
const moulds: FoxMould[] = [];

function mould(n: number): FoxMould {
  if (moulds[n]) return moulds[n];
  const [armorHex, brassHex, coreHex] = COATS[n];
  const k = new Kit();
  const armor = k.mat(armorHex, 0.34, 0.68);
  const darkSteel = k.mat(0x1d2228, 0.42, 0.72);
  const brass = k.mat(brassHex, 0.28, 0.82);
  const coreGlow = k.mat(coreHex, 0.18, 0.1, 1.35);
  const ringGlow = k.mat(0xffaa28, 0.2, 0.2, 0.75);
  const visorGlow = k.mat(0xffb428, 0.12, 0.1, 1.25);

  // Armored tactical sentry torso & legs
  const body = new THREE.Group();
  k.box(body, 0.56, 0.68, 0.38, armor, [0, 0.74, 0]);
  k.box(body, 0.46, 0.52, 0.42, darkSteel, [0, 0.74, 0.02]);
  // Crimson reactive bullseye target core on chest
  k.add(body, new THREE.TorusGeometry(0.18, 0.026, 10, 24), brass, [0, 0.78, 0.23]);
  k.add(body, new THREE.TorusGeometry(0.115, 0.02, 8, 20), ringGlow, [0, 0.78, 0.24]);
  k.ball(body, 0.075, coreGlow, [0, 0.78, 0.24], [1, 1, 0.55]);
  // Armored waist belt & brass buckle
  k.box(body, 0.58, 0.12, 0.4, darkSteel, [0, 0.4, 0]);
  k.box(body, 0.16, 0.1, 0.42, brass, [0, 0.4, 0.02]);
  // Legs, armored greaves, shoulder pauldrons & forearms
  for (const s of [-1, 1]) {
    k.tube(body, 0.095, 0.11, 0.34, darkSteel, [s * 0.17, 0.22, 0], [0, 0, 0], 10);
    k.box(body, 0.18, 0.12, 0.28, armor, [s * 0.17, 0.06, 0.04]);
    // Angled shoulder pauldron
    k.box(body, 0.22, 0.18, 0.32, armor, [s * 0.38, 0.98, 0], [0, 0, -s * 0.22]);
    k.box(body, 0.23, 0.045, 0.33, brass, [s * 0.38, 0.9, 0], [0, 0, -s * 0.22]);
    // Armored arm
    k.tube(body, 0.07, 0.075, 0.38, darkSteel, [s * 0.4, 0.72, 0.08], [0.45, 0, s * 0.15], 10);
    k.box(body, 0.12, 0.12, 0.16, armor, [s * 0.43, 0.55, 0.2], [0.3, 0, 0]);
  }
  // Tactical backpack reactor housing
  k.box(body, 0.38, 0.44, 0.22, darkSteel, [0, 0.78, -0.26]);
  k.box(body, 0.3, 0.08, 0.24, brass, [0, 0.92, -0.26]);
  weld(body);

  // Armored tactical helmet with glowing amber optical visor (zero animal ears!)
  const head = new THREE.Group();
  k.ball(head, 0.28, armor, [0, 0.02, 0], [1.0, 1.04, 1.08]);
  // Helmet crest ridge & chin guard
  k.box(head, 0.09, 0.14, 0.42, brass, [0, 0.24, -0.02], [-0.1, 0, 0]);
  k.box(head, 0.32, 0.14, 0.26, darkSteel, [0, -0.12, 0.14]);
  // Sleek glowing amber visor slit
  k.box(head, 0.36, 0.11, 0.12, visorGlow, [0, 0.04, 0.23]);
  k.box(head, 0.4, 0.04, 0.14, darkSteel, [0, 0.11, 0.22]);
  // Side comm-earplates & short tactical antenna
  for (const s of [-1, 1]) {
    k.tube(head, 0.09, 0.09, 0.07, brass, [s * 0.27, 0.02, -0.02], [0, 0, Math.PI / 2], 12);
  }
  k.tube(head, 0.014, 0.018, 0.34, darkSteel, [0.27, 0.22, -0.04], [0, 0, -0.08], 6);
  k.ball(head, 0.032, coreGlow, [0.29, 0.39, -0.04]);
  weld(head);

  // Rotating rear gyro-sensor rotor (replaces wind-up toy key)
  const key = new THREE.Group();
  k.tube(key, 0.045, 0.045, 0.16, darkSteel, [0, 0, -0.12], [Math.PI / 2, 0, 0], 10);
  k.add(key, new THREE.TorusGeometry(0.14, 0.024, 8, 18), brass, [0, 0, -0.22]);
  k.box(key, 0.26, 0.035, 0.03, ringGlow, [0, 0, -0.22]);
  k.box(key, 0.035, 0.26, 0.03, ringGlow, [0, 0, -0.22]);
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
    this.key.position.set(0, 0.78, -0.28);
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

  /** Hit: blasts upward spinning, popping its sensor helm if hit directly on the head. */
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
