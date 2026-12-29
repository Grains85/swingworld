// ============================================================================
// The rescued robots (core/collection.ts, the workshop) fly along with the
// train in Robotfältet: one for each the players at the screen have found,
// hovering in an arc on either side of the tee, turned to the player behind the
// ball. The swarm stands four metres and more from the ball, so the arc is in
// the clear between ball and swarm; they are seen from the roof as the train
// rolls in and from behind the ball while the player waits to swing. They bob,
// wave now and then, and one rescued during the game pops up in its place.
//
// Each is a handful of boxes and balls in the colours of its picture in the
// book (ui/collectionArt.ts draws the same robot flat). The shapes are shared
// between them; the train's world disposes of what is in its scene.
// ============================================================================
import * as THREE from "three";
import type { Find, FindLook } from "../../core/collection";
import { partyFound } from "../../core/collectionParty";
import { onPlayersChange } from "../../core/players";

type RobotLook = Extract<FindLook, { kind: "robot" }>;

/** Where the ball is teed, in the train's own frame (its nose is at -z): the arc is laid round this. */
const TEE = new THREE.Vector3(0, 0, -8);
/**
 * Places in the arc, in the order they are taken: degrees off the line of the shot (left is negative)
 * and metres from the ball. None is nearer the line than the lane a shot sweeps.
 */
const SEATS: readonly (readonly [number, number])[] = [
  [-42, 3.1],
  [42, 3.1],
  [-60, 2.8],
  [60, 2.8],
  [-77, 2.6],
  [77, 2.6],
  [-93, 2.5],
  [93, 2.5],
];
/** They hover this high (m): about the height of the ball on its tee. */
const HOVER_Y = 0.66;
/** A robot is about this tall (m), antennae and all. */
const SIZE = 0.9;
/** Where the player looks from, near enough, for a robot to turn to (the train's frame). */
const VIEWER = new THREE.Vector3(0, 0, -1.8);

const BOX = new THREE.BoxGeometry(1, 1, 1);
const BALL = new THREE.SphereGeometry(0.5, 14, 10);
const ROD = new THREE.CylinderGeometry(0.5, 0.5, 1, 6);

type Rider = { root: THREE.Group; arm: THREE.Object3D; antennae: THREE.Object3D[]; y: number; seed: number; age: number };

function part(geometry: THREE.BufferGeometry, material: THREE.Material, sx: number, sy: number, sz: number, x: number, y: number, z: number): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.scale.set(sx, sy, sz);
  mesh.position.set(x, y, z);
  return mesh;
}

/** A robot from its picture's description, one unit tall, standing on y = 0 and facing +z. */
export function buildRobot(look: RobotLook): { root: THREE.Group; arm: THREE.Object3D; antennae: THREE.Object3D[] } {
  const colour = new THREE.Color(look.body);
  // the train runs at dusk: a little of its own colour keeps a robot from going grey
  const body = new THREE.MeshStandardMaterial({ color: colour, emissive: colour.clone().multiplyScalar(0.22), roughness: 0.46, metalness: 0.25 });
  const plate = new THREE.MeshStandardMaterial({ color: colour.clone().lerp(new THREE.Color(0xffffff), 0.42), emissive: colour.clone().multiplyScalar(0.18), roughness: 0.5, metalness: 0.1 });
  const eye = new THREE.MeshStandardMaterial({ color: look.eye, emissive: new THREE.Color(look.eye), emissiveIntensity: 0.9, roughness: 0.3 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x20242e, roughness: 0.6, metalness: 0.3 });

  const root = new THREE.Group();
  root.add(part(BOX, body, 0.4, 0.26, 0.3, 0, 0.13, 0));
  root.add(part(BOX, plate, 0.16, 0.1, 0.02, 0, 0.14, 0.155));
  root.add(part(ROD, dark, 0.1, 0.06, 0.1, 0, 0.29, 0));

  const head = new THREE.Group();
  head.position.y = 0.32;
  const wide = look.head === "wide";
  const w = wide ? 0.74 : 0.56;
  const h = wide ? 0.38 : 0.46;
  const d = 0.4;
  if (look.head === "round") head.add(part(BALL, body, w, h + 0.04, d + 0.06, 0, h / 2, 0));
  else head.add(part(BOX, body, w, h, d, 0, h / 2, 0));
  const front = look.head === "round" ? d / 2 - 0.01 : d / 2;
  head.add(part(BOX, plate, w * 0.72, h * 0.56, 0.03, 0, h * 0.5, front));
  const spread = wide ? 0.18 : 0.12;
  for (const s of [-1, 1]) head.add(part(BALL, eye, 0.12, 0.12, 0.06, s * spread, h * 0.56, front + 0.02));
  head.add(part(BOX, dark, 0.14, 0.022, 0.02, 0, h * 0.3, front + 0.02));
  const antennae: THREE.Object3D[] = [];
  for (const s of look.antennae === 2 ? [-1, 1] : [0]) {
    const antenna = new THREE.Group();
    antenna.position.set(s * w * 0.26, h, 0);
    antenna.rotation.z = -s * 0.22;
    antenna.add(part(ROD, dark, 0.022, 0.16, 0.022, 0, 0.08, 0));
    antenna.add(part(BALL, eye, 0.075, 0.075, 0.075, 0, 0.18, 0));
    head.add(antenna);
    antennae.push(antenna);
  }
  root.add(head);

  // arms: one hangs, the other waves from the shoulder
  root.add(part(BOX, body, 0.08, 0.2, 0.1, -0.25, 0.14, 0));
  const arm = new THREE.Group();
  arm.position.set(0.25, 0.23, 0);
  arm.add(part(BOX, body, 0.08, 0.2, 0.1, 0, -0.09, 0));
  arm.add(part(BALL, plate, 0.1, 0.1, 0.1, 0, -0.2, 0));
  root.add(arm);
  return { root, arm, antennae };
}

export class RescuedCrew {
  readonly group = new THREE.Group();
  private readonly riders: Rider[] = [];
  private readonly shown: string[] = [];
  private readonly stop: () => void;
  private clock = 0;

  constructor() {
    this.sync(false);
    this.stop = onPlayersChange(() => this.sync(true));
  }

  /** Seats everyone found who is not on the roof yet; `arriving`: they pop up instead of being there. */
  private sync(arriving: boolean): void {
    for (const find of partyFound("workshop")) this.seat(find, arriving);
  }

  private seat(find: Find, arriving: boolean): void {
    if (this.shown.includes(find.id) || find.look.kind !== "robot" || this.riders.length >= SEATS.length) return;
    const [degrees, reach] = SEATS[this.riders.length];
    const angle = (degrees * Math.PI) / 180;
    const x = TEE.x + Math.sin(angle) * reach;
    const z = TEE.z - Math.cos(angle) * reach;
    const y = HOVER_Y;
    const robot = buildRobot(find.look);
    robot.root.scale.setScalar(SIZE);
    robot.root.position.set(x, y, z);
    // turned to the player behind the ball
    robot.root.rotation.y = Math.atan2(VIEWER.x - x, VIEWER.z - z);
    // what it hovers on: a small glow under it
    robot.root.add(part(BALL, new THREE.MeshBasicMaterial({ color: new THREE.Color(0.55, 1.5, 1.9) }), 0.3, 0.05, 0.3, 0, -0.08, 0));
    this.group.add(robot.root);
    this.shown.push(find.id);
    this.riders.push({ ...robot, y, seed: this.riders.length * 1.7 + 0.4, age: arriving ? 0 : 10 });
  }

  update(dt: number): void {
    this.clock += dt;
    for (const r of this.riders) {
      r.age += dt;
      // a newcomer pops up over its first half second, a little too far and back
      const grow = Math.min(1, r.age / 0.5);
      const pop = grow < 1 ? grow * (1 + 0.6 * Math.sin(grow * Math.PI)) : 1;
      r.root.scale.setScalar(((r.root.userData.kidsScale as number | undefined) ?? SIZE) * Math.max(0.001, pop));
      const t = this.clock * 2.1 + r.seed;
      r.root.position.y = (r.root.userData.kidsScale ? 0 : r.y) + 0.05 * Math.sin(t);
      for (const a of r.antennae) a.rotation.x = 0.16 * Math.sin(t * 1.3);
      // a wave every few seconds, each in its own time (a newcomer waves at once)
      const cycle = r.age < 3 ? 0 : (this.clock * 0.16 + r.seed * 0.37) % 1;
      const waving = cycle < 0.22;
      const up = waving ? 2.5 + 0.45 * Math.sin(this.clock * 11 + r.seed) : 0;
      r.arm.rotation.z += (up - r.arm.rotation.z) * Math.min(1, dt * 9);
    }
  }

  dispose(): void {
    this.stop();
  }
}
