// Ökenskytten: an oasis town in five places. A well square, the caravan camp outside the wall, the roof
// terraces, the spice market and the palace garden. The tin foxes sit behind something in each of them.
import * as THREE from "three";
import { L } from "../../i18n/index";
import { loadArenaTexture } from "../arena/proArenaAssets";
import { castShadows, Kit, weld } from "../shared/figureKit";
import type { FoxSpec } from "./tinFox";

export type DesertPlace = {
  id: string;
  name(): string;
  note(): string;
  cameraPos: THREE.Vector3;
  lookTarget: THREE.Vector3;
  fov: number;
  /** The way here from the place before. */
  path: THREE.Vector3[];
  foxes: FoxSpec[];
  /** Hanging cloth a ball goes straight through. */
  cloths: THREE.Box3[];
  /** What a ball that hits nobody lands on. */
  colliders: THREE.Object3D[];
};

export type DesertMap = { group: THREE.Group; places: DesertPlace[]; dispose(): void };

const CLAY = 0xd28b4c;
const ROSE = 0xb56b3a;
const CHALK = 0xdec08d;
const TEAL = 0x245568;
const BLUE = 0x1e3854;
const GOLD = 0xe29d22;
const WOOD = 0x5c3c22;
const CLOTHS = [0xb83228, 0xd89424, 0x245668, 0x3b444e, 0xc46028];

/** Builds one place: all its furniture goes through here, in coordinates of the place itself. */
class Place {
  readonly solid = new THREE.Group();
  readonly soft = new THREE.Group();
  readonly k = new Kit();
  readonly foxes: FoxSpec[] = [];
  readonly cloths: THREE.Box3[] = [];
  readonly x: number;
  readonly y: number;
  constructor(x: number, y = 0) {
    this.x = x;
    this.y = y;
    this.solid.position.set(x, y, 0);
    this.soft.position.set(x, y, 0);
  }

  house(x: number, z: number, w: number, h: number, d: number, color: number, top: "dome" | "flat" | "steps" = "flat"): void {
    const { k, solid: g } = this;
    const wall = k.mat(color, 0.95);
    const trim = k.mat(CHALK, 0.9);
    k.box(g, w, h, d, wall, [x, h / 2, z]);
    k.box(g, w + 0.35, 0.35, d + 0.35, trim, [x, h, z]);
    k.box(g, w + 0.06, 0.5, d + 0.06, k.mat(TEAL, 0.7), [x, 0.5, z]);
    if (top === "dome") {
      const r = Math.min(w, d) * 0.42;
      k.tube(g, r * 1.02, r * 1.08, 0.7, trim, [x, h + 0.4, z], [0, 0, 0], 26);
      k.ball(g, r, k.mat(TEAL, 0.35), [x, h + 0.7, z], [1, 1.12, 1]);
      k.tube(g, 0.05, 0.09, 0.8, k.mat(GOLD, 0.25, 0.8), [x, h + 0.9 + r * 1.12, z], [0, 0, 0], 8);
      k.ball(g, 0.16, k.mat(GOLD, 0.25, 0.8), [x, h + 1.3 + r * 1.12, z]);
    } else if (top === "steps") {
      k.box(g, w * 0.6, 1.3, d * 0.6, wall, [x, h + 0.7, z]);
      k.box(g, w * 0.66, 0.25, d * 0.66, trim, [x, h + 1.4, z]);
    }
  }

  /** A pointed window or door on a wall facing +z (or, with `side`, facing the middle of the street). */
  opening(x: number, y: number, z: number, w: number, h: number, color = BLUE, side: -1 | 0 | 1 = 0): void {
    const { k, solid: g } = this;
    const turn: [number, number, number] = [0, side * (Math.PI / 2), 0];
    const at = (up: number, out: number): [number, number, number] => (side ? [x + side * out, y + up, z] : [x, y + up, z + out]);
    k.box(g, w + 0.3, h + 0.15, 0.12, k.mat(CHALK, 0.9), at(h / 2, 0.02), turn);
    k.ball(g, w / 2 + 0.15, k.mat(CHALK, 0.9), at(h, 0.02), [1, 1.25, 0.12 / (w / 2 + 0.15) / 2], turn);
    k.box(g, w, h, 0.12, k.mat(color, 0.6), at(h / 2, 0.08), turn);
    k.ball(g, w / 2, k.mat(color, 0.6), at(h, 0.08), [1, 1.25, 0.06 / (w / 2)], turn);
  }

  jar(x: number, z: number, s: number, color: number, y = 0): void {
    const { k, solid: g } = this;
    const m = k.mat(color, 0.55);
    k.ball(g, 0.5 * s, m, [x, y + 0.52 * s, z], [1, 1.1, 1]);
    k.tube(g, 0.24 * s, 0.32 * s, 0.4 * s, m, [x, y + 1.1 * s, z], [0, 0, 0], 16);
    k.add(g, new THREE.TorusGeometry(0.27 * s, 0.07 * s, 8, 18), m, [x, y + 1.3 * s, z], 1, [Math.PI / 2, 0, 0]);
    k.tube(g, 0.505 * s, 0.505 * s, 0.12 * s, k.mat(CHALK, 0.6), [x, y + 0.55 * s, z], [0, 0, 0], 18);
  }

  palm(x: number, z: number, h: number): void {
    const { k, soft: g } = this;
    let px = x;
    for (let i = 0; i < 6; i++) {
      k.tube(g, 0.2, 0.27, h / 6 + 0.1, k.mat(0x9a7146, 0.95), [px, (i + 0.5) * (h / 6), z], [0, 0, -0.06], 9);
      px += 0.06 * (h / 6);
    }
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      for (const [out, down] of [[1, 0.12], [2.2, 0.75]]) {
        k.ball(g, 1, k.mat(i % 2 ? 0x5aa84a : 0x3f8f45, 0.85), [px + Math.cos(a) * out, h - down + 0.35, z + Math.sin(a) * out], [0.9, 0.06, 0.34], [0, -a, 0]);
      }
    }
    for (let i = 0; i < 5; i++) k.ball(g, 0.2, k.mat(0xb8642c, 0.6), [px + Math.cos(i * 1.3) * 0.35, h - 0.35, z + Math.sin(i * 1.3) * 0.35]);
  }

  /** An awning of striped cloth on four poles, over a table of goods. */
  stall(x: number, z: number, color: number, goods: number): void {
    const { k, solid: g, soft } = this;
    k.box(g, 2.6, 0.95, 1.1, k.mat(WOOD, 0.85), [x, 0.475, z]);
    k.box(g, 2.8, 0.12, 1.3, k.mat(CHALK, 0.8), [x, 1.0, z]);
    for (const px of [-1.35, 1.35]) for (const pz of [-0.9, 0.9]) k.tube(soft, 0.06, 0.06, 3.1, k.mat(WOOD, 0.8), [x + px, 1.55, z + pz], [0, 0, 0], 8);
    for (let i = 0; i < 6; i++) k.box(soft, 0.5, 0.07, 2.3, k.mat(i % 2 ? CHALK : color, 0.85), [x - 1.25 + i * 0.5, 3.1, z + 0.05], [0.16, 0, 0]);
    for (let i = 0; i < 4; i++) {
      const c = [0xe8642c, 0xf2c632, 0xb03a3a, 0x7a9a3a][(i + goods) % 4];
      k.tube(g, 0.28, 0.22, 0.22, k.mat(WOOD, 0.8), [x - 0.95 + i * 0.63, 1.17, z], [0, 0, 0], 14);
      k.add(g, new THREE.ConeGeometry(0.27, 0.42, 18), k.mat(c, 0.95), [x - 0.95 + i * 0.63, 1.48, z]);
    }
  }

  /** A line of washing or carpets: a ball flies through, and whoever stands behind is hit. */
  cloth(x: number, z: number, w: number, color: number): void {
    const { k, soft } = this;
    for (const s of [-1, 1]) k.tube(soft, 0.06, 0.08, 2.7, k.mat(WOOD, 0.8), [x + s * (w / 2 + 0.12), 1.35, z], [0, 0, 0], 8);
    k.tube(soft, 0.03, 0.03, w + 0.3, k.mat(CHALK, 0.8), [x, 2.6, z], [0, 0, Math.PI / 2], 6);
    k.box(soft, w, 2.0, 0.05, k.mat(color, 0.9), [x, 1.56, z]);
    for (const y of [0.75, 2.3]) k.box(soft, w, 0.14, 0.07, k.mat(CHALK, 0.9), [x, y, z]);
    for (let i = -1; i <= 1; i++) k.box(soft, 0.34, 0.34, 0.07, k.mat(CHALK, 0.9), [x + i * w * 0.28, 1.5, z], [0, 0, Math.PI / 4]);
    this.cloths.push(new THREE.Box3(new THREE.Vector3(this.x + x - w / 2, this.y + 0.5, z - 0.1), new THREE.Vector3(this.x + x + w / 2, this.y + 2.6, z + 0.1)));
  }

  /** A tin fox that sits at (x, z) and leans out `out` metres to the side. */
  fox(name: string, x: number, z: number, out: number, y = 0, first = false): void {
    const n = this.foxes.length;
    this.foxes.push({
      name,
      cover: [this.x + x, this.y + y, z],
      peek: [this.x + x + out, this.y + y, z],
      yaw: -Math.sign(x) * 0.15,
      speed: 0.95 + (n % 3) * 0.12,
      phase: n * 1.15,
      startsOut: first,
    });
  }
}

function camel(p: Place, x: number, z: number, turn: number): void {
  const k = p.k;
  const g = new THREE.Group();
  const fur = k.mat(0xd9a866, 0.9);
  k.ball(g, 1, fur, [0, 0.8, 0], [0.75, 0.68, 1.35]);
  k.ball(g, 0.5, fur, [0, 1.5, -0.1], [0.85, 1, 0.9]);
  k.tube(g, 0.2, 0.3, 1.5, fur, [0, 1.35, 1.45], [0.5, 0, 0], 12);
  k.ball(g, 0.34, fur, [0, 2.0, 1.95], [0.8, 0.8, 1.4]);
  for (const s of [-1, 1]) {
    k.ball(g, 0.055, k.mat(0x20161a, 0.2), [s * 0.22, 2.1, 2.05]);
    k.ball(g, 0.1, fur, [s * 0.2, 2.3, 1.72], [0.6, 1, 0.5]);
    k.ball(g, 0.3, fur, [s * 0.6, 0.25, 0.75], [0.7, 0.6, 1.8]);
    k.ball(g, 0.3, fur, [s * 0.6, 0.25, -0.75], [0.7, 0.6, 1.8]);
  }
  k.box(g, 1.3, 0.12, 1.1, k.mat(0xd8433c, 0.9), [0, 1.35, 0.35], [0.1, 0, 0]);
  g.position.set(x, 0, z);
  g.rotation.y = turn;
  p.soft.add(g);
}

function tent(p: Place, x: number, z: number, s: number, color: number): void {
  const k = p.k;
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const g = new THREE.CylinderGeometry(3 * s, 3 * s, 1.7 * s, 4, 1, false, a, Math.PI / 5);
    k.add(p.solid, g, k.mat(i % 2 ? CHALK : color, 0.9), [x, 0.85 * s, z]);
    k.add(p.solid, new THREE.CylinderGeometry(0.05, 3.25 * s, 2 * s, 4, 1, false, a, Math.PI / 5), k.mat(i % 2 ? CHALK : color, 0.9), [x, 2.7 * s, z]);
  }
  k.ball(p.solid, 0.2 * s, k.mat(GOLD, 0.25, 0.8), [x, 3.85 * s, z]);
  k.ball(p.solid, 0.9 * s, k.mat(0x3a2230, 0.95), [x, 0.7 * s, z + 2.35 * s], [0.8, 1.3, 0.75]);
}

function dunes(p: Place, z: number): void {
  for (let i = 0; i < 7; i++) p.k.ball(p.soft, 9, p.k.mat(0xeac688, 0.98), [-26 + i * 9, -2.5, z - (i % 2) * 5], [1.3, 0.55 + (i % 3) * 0.12, 0.8]);
}

function wellSquare(): Place {
  const p = new Place(0);
  const { k, solid: g } = p;
  p.house(-9.5, -4, 5, 6.5, 12, CLAY, "steps");
  p.house(-9.8, 9, 5, 5.2, 9, CHALK);
  p.house(9.6, -7, 5, 5.6, 9, ROSE, "dome");
  p.house(9.8, 6, 5, 7.0, 12, CLAY);
  p.house(-1, -21, 11, 6.4, 5, CHALK, "dome");
  p.house(8.6, -20, 7, 5, 5, CLAY);
  p.house(-10, -20, 6, 5.4, 5, ROSE);
  for (const [z, y] of [[-7, 3.4], [-1, 3.4], [-4, 0]]) p.opening(-7, y, z, 1.1, y ? 1.3 : 2.1, y ? BLUE : WOOD, 1);
  for (const [z, y] of [[-9, 2.8], [-5, 0], [3, 3.8], [8, 3.8]]) p.opening(z < 0 ? 7.1 : 7.3, y, z, 1.1, y ? 1.3 : 2.1, y ? TEAL : BLUE, -1);
  p.opening(-1, 0, -18.5, 2, 2.6, TEAL);
  for (const x of [-4.4, 2.4]) p.opening(x, 2.8, -18.5, 1, 1.2);
  // the well, tiled in blue, with its little roof and bucket
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    k.box(g, 0.8, 1.15, 0.36, k.mat(i % 2 ? BLUE : CHALK, 0.4), [Math.cos(a) * 1.65, 0.57, -6 + Math.sin(a) * 1.65], [0, Math.PI / 2 - a, 0]);
  }
  k.tube(g, 1.6, 1.6, 1.0, k.mat(0x3fb8d8, 0.08), [0, 0.45, -6], [0, 0, 0], 26);
  for (const s of [-1, 1]) k.tube(g, 0.09, 0.09, 2.9, k.mat(WOOD, 0.8), [s * 1.7, 1.45, -6], [0, 0, 0], 8);
  k.add(g, new THREE.ConeGeometry(2.5, 1.1, 8), k.mat(TEAL, 0.5), [0, 3.4, -6]);
  p.jar(-4.6, -3.4, 1.35, 0xb8553a);
  p.jar(-5.4, -4.6, 1.05, 0x2f8f8f);
  p.jar(-3.9, -4.7, 1.25, 0xd99a4a);
  p.jar(5.9, 2.5, 1.2, 0xb8553a);
  p.cloth(3.9, -9.5, 2.6, CLOTHS[0]);
  p.palm(-6.2, -14, 7.5);
  p.palm(6, -15, 6.4);
  p.fox("Piff", 0, -8.6, 2.4, 0, true);
  p.fox("Puff", -4.6, -6.1, 1.75, 0, true);
  p.fox("Trulle", 3.9, -11.2, 1.0);
  return p;
}

function caravanCamp(): Place {
  const p = new Place(46);
  const { k, solid: g } = p;
  dunes(p, -34);
  tent(p, -8.5, -12, 1.25, CLOTHS[0]);
  tent(p, 8.5, -15, 1.4, CLOTHS[3]);
  tent(p, 10.5, 0, 1.05, CLOTHS[1]);
  camel(p, -8.8, 1.5, 0.9);
  camel(p, 5.6, 3.6, -0.7);
  camel(p, -1.5, -20, 0.4);
  // bales, rolled carpets and a cart
  const bale = (x: number, z: number, y: number, c: number) => {
    k.box(g, 1.5, 0.95, 1.1, k.mat(c, 0.95), [x, y + 0.48, z]);
    for (const s of [-0.4, 0.4]) k.box(g, 0.12, 0.99, 1.14, k.mat(WOOD, 0.8), [x + s, y + 0.48, z]);
  };
  bale(-3.6, -4, 0, 0xc89a5a);
  bale(-3.5, -4, 0.95, 0xb8763a);
  bale(-5.2, -4.2, 0, 0x7a9a5a);
  for (const [x, y, c] of [[3.0, 0.32, 0], [3.7, 0.32, 2], [3.35, 0.92, 3], [3.0, 1.5, 4], [3.7, 1.5, 1]]) {
    k.tube(g, 0.33, 0.33, 2.3, k.mat(CLOTHS[c], 0.9), [x, y, -7], [Math.PI / 2, 0, 0], 16);
    k.tube(g, 0.2, 0.2, 2.34, k.mat(CHALK, 0.9), [x, y, -7], [Math.PI / 2, 0, 0], 12);
  }
  k.box(g, 3.0, 0.9, 1.6, k.mat(WOOD, 0.85), [-0.6, 1.25, -12.5]);
  for (const s of [-1.05, 1.05]) {
    k.add(g, new THREE.TorusGeometry(0.72, 0.13, 10, 24), k.mat(0x5a3a22, 0.8), [-0.6 + s, 0.78, -11.6]);
    for (let i = 0; i < 3; i++) k.box(g, 1.3, 0.09, 0.08, k.mat(WOOD, 0.8), [-0.6 + s, 0.78, -11.6], [0, 0, (i * Math.PI) / 3]);
  }
  for (let i = 0; i < 7; i++) k.ball(g, 0.42, k.mat(i % 2 ? 0x6fae4a : 0x9fce5a, 0.6), [-1.7 + i * 0.37, 1.8 + (i % 2) * 0.18, -12.4], [1, 0.9, 1]);
  p.cloth(-0.4, -7.5, 2.2, CLOTHS[2]);
  p.palm(-12, -5, 8);
  p.palm(13, -8, 7);
  p.fox("Knasen", -3.6, -5.4, 1.75, 0, true);
  p.fox("Dadel", 3.35, -8.8, -1.6, 0, true);
  p.fox("Snurre", -0.6, -14, 2.3);
  return p;
}

function roofTerraces(): Place {
  const p = new Place(92, 2.2);
  const { k, solid: g } = p;
  k.box(g, 13, 2.2, 30, k.mat(CLAY, 0.95), [0, -1.1, -2]);
  k.box(g, 12.4, 0.06, 29.4, k.mat(0xc99e72, 0.95), [0, 0.02, -2]);
  for (let z = -15; z < 12; z += 3) for (const x of [-4.2, 0, 4.2]) k.box(g, 0.9, 0.05, 0.9, k.mat(((z + 15) / 3) % 2 ? TEAL : ROSE, 0.8), [x, 0.05, z], [0, Math.PI / 4, 0]);
  for (const s of [-1, 1]) for (let z = -15; z < 12; z += 1.6) k.ball(g, 0.42, k.mat(CHALK, 0.9), [s * 6.2, 0.55, z], [0.7, 1.35, 1.2]);
  // the town's roofs all round
  for (const [x, z, w, h, c, t] of [[-12, -9, 8, 2.6, ROSE, 1], [-13, 3, 9, 1.2, CHALK, 0], [12.5, -7, 8, 3.2, CLAY, 2], [13, 5, 9, 1.0, ROSE, 0], [-4, -23, 9, 3.4, CHALK, 1], [6, -22, 8, 2.4, CLAY, 1], [-14, -22, 8, 4, CLAY, 2], [16, -20, 8, 4.4, CHALK, 1]] as const) {
    p.house(x, z, w, h, 7, c, t === 1 ? "dome" : t === 2 ? "steps" : "flat");
    p.opening(x, 0.8, z + 3.5, 0.9, 1.0);
  }
  // a seat of cushions under a sun sail, and a pigeon house
  k.box(g, 3.2, 0.5, 1.4, k.mat(WOOD, 0.85), [-3.6, 0.25, -3.6]);
  for (let i = 0; i < 4; i++) k.ball(g, 0.42, k.mat(CLOTHS[i], 0.9), [-4.8 + i * 0.8, 0.85, -3.8], [1, 0.9, 0.55], [0.3, 0, 0]);
  k.box(g, 3.2, 1.1, 0.25, k.mat(WOOD, 0.85), [-3.6, 0.75, -4.3]);
  k.tube(g, 0.95, 1.05, 2.3, k.mat(CHALK, 0.9), [3.7, 1.15, -6], [0, 0, 0], 20);
  k.add(g, new THREE.ConeGeometry(1.35, 1.1, 20), k.mat(TEAL, 0.5), [3.7, 2.85, -6]);
  for (const [a, y] of [[-0.4, 1.7], [0.4, 1.7], [0, 1.1]]) k.ball(g, 0.2, k.mat(0x3a2230, 0.9), [3.7 + Math.sin(a) * 0.98, y, -6 + Math.cos(a) * 0.98]);
  p.jar(-1.1, -10.4, 1.3, 0xb8553a);
  p.jar(-2.2, -10.8, 1.1, BLUE);
  p.jar(-0.2, -10.9, 1.05, GOLD);
  p.cloth(1.2, -8.2, 2.2, CLOTHS[4]);
  p.fox("Kvast", -3.6, -5.3, 2.4, 0, true);
  p.fox("Mynta", 3.7, -7.8, -1.75, 0, true);
  p.fox("Tuffsan", -1.2, -12.2, 2.0);
  return p;
}

function spiceMarket(): Place {
  const p = new Place(138);
  const { k, solid: g, soft } = p;
  p.house(-10.5, -2, 5, 6, 26, ROSE);
  p.house(10.5, -2, 5, 6.6, 26, CHALK);
  p.house(-5, -20, 9, 6.6, 5, CLAY, "dome");
  p.house(5.5, -20.5, 9, 5.6, 5, CHALK, "dome");
  for (let z = -11; z < 10; z += 5) {
    p.opening(-8, 3.1, z, 1, 1.2, TEAL, 1);
    p.opening(8, 3.4, z + 2, 1, 1.2, BLUE, -1);
  }
  p.opening(-5, 0, -17.5, 1.9, 2.4, WOOD);
  p.stall(-5.6, -1, CLOTHS[0], 0);
  p.stall(-4.4, -6.8, CLOTHS[2], 1);
  p.stall(5.4, -2.4, CLOTHS[1], 2);
  p.stall(4.2, -8.6, CLOTHS[3], 3);
  p.stall(-0.6, -12.6, CLOTHS[4], 1);
  // lamps in every colour on a line across the street
  for (let i = 0; i < 9; i++) {
    const x = -7 + i * 1.75;
    const y = 4.9 - Math.sin((i / 8) * Math.PI) * 0.9;
    k.ball(soft, 0.3, k.mat(CLOTHS[i % 5], 0.3, 0, 0.7), [x, y, -4.5], [1, 1.3, 1]);
    k.tube(soft, 0.1, 0.16, 0.16, k.mat(GOLD, 0.3, 0.7), [x, y + 0.42, -4.5], [0, 0, 0], 10);
  }
  for (const [x, z, c] of [[6.4, 3, 0xb8553a], [7.0, 1.8, BLUE], [-7, 4, GOLD]]) p.jar(x, z, 1.2, c);
  k.box(g, 1.5, 1.4, 1.2, k.mat(WOOD, 0.85), [0.7, 0.7, -5.4]);
  for (let i = 0; i < 5; i++) k.ball(g, 0.27, k.mat(0xf28a2c, 0.7), [0.2 + (i % 3) * 0.48, 1.55 + (i > 2 ? 0.3 : 0), -5.4 + (i % 2) * 0.2]);
  p.fox("Kanel", 0.7, -7, -1.65, 0, true);
  p.fox("Pepprik", 4.2, -10.3, -2.35, 0, true);
  p.fox("Saffran", -4.4, -8.5, 2.35);
  p.fox("Ingefis", -0.6, -14.3, 2.4);
  return p;
}

function palaceGarden(): Place {
  const p = new Place(184);
  const { k, solid: g, soft } = p;
  // the palace: a middle dome and four towers
  p.house(0, -23, 14, 7.5, 6, CHALK, "dome");
  p.house(-11, -21, 7, 5.6, 6, ROSE);
  p.house(11, -21, 7, 5.6, 6, ROSE);
  for (const x of [-7.6, 7.6]) {
    k.tube(g, 1.2, 1.35, 11, k.mat(CHALK, 0.9), [x, 5.5, -19.6], [0, 0, 0], 20);
    k.tube(g, 1.5, 1.5, 0.5, k.mat(TEAL, 0.5), [x, 10.6, -19.6], [0, 0, 0], 20);
    k.ball(g, 1.35, k.mat(GOLD, 0.25, 0.6), [x, 12, -19.6], [1, 1.25, 1]);
    k.tube(g, 0.05, 0.1, 1.2, k.mat(GOLD, 0.25, 0.8), [x, 14, -19.6], [0, 0, 0], 8);
  }
  p.opening(0, 0, -20, 2.6, 3.4, BLUE);
  for (const x of [-4.2, 4.2]) p.opening(x, 1.4, -20, 1.5, 2.2, TEAL);
  for (const x of [-11, 11]) p.opening(x, 1.6, -18, 1.4, 1.8);
  // a long pool with water lilies
  k.box(g, 4.6, 0.45, 9.4, k.mat(CHALK, 0.7), [0, 0.22, 2]);
  k.box(g, 4.0, 0.1, 8.8, k.mat(0x3fb8d8, 0.06, 0.1), [0, 0.43, 2]);
  for (let i = 0; i < 9; i++) {
    const x = Math.sin(i * 2.3) * 1.4;
    const z = -1.6 + i * 0.85;
    k.tube(g, 0.32, 0.32, 0.04, k.mat(0x4fae5a, 0.7), [x, 0.5, z], [0, 0, 0], 12);
    if (i % 2) k.ball(g, 0.15, k.mat(0xff9ac8, 0.6), [x, 0.6, z], [1, 0.8, 1]);
  }
  // clipped hedges with roses, orange trees in pots, a fountain
  const hedge = (x: number, z: number, w: number) => {
    k.box(g, w, 1.35, 0.95, k.mat(0x3f8f45, 0.95), [x, 0.68, z]);
    for (let i = 0; i < w * 3; i++) k.ball(g, 0.13, k.mat(i % 3 ? 0xff6a8a : 0xffffff, 0.7), [x - w / 2 + 0.2 + i * 0.33, 0.5 + ((i * 7) % 5) * 0.2, z + 0.5]);
  };
  hedge(-4.6, -4.4, 2.6);
  hedge(4.6, -5.4, 2.6);
  hedge(-3.6, -11.5, 2.8);
  for (const [x, z] of [[-6.6, 2], [6.6, 2], [-6.8, -8.5], [6.8, -10]]) {
    k.tube(g, 0.55, 0.4, 0.8, k.mat(BLUE, 0.4), [x, 0.4, z], [0, 0, 0], 16);
    k.tube(g, 0.1, 0.13, 1.4, k.mat(WOOD, 0.9), [x, 1.4, z], [0, 0, 0], 8);
    k.ball(g, 0.95, k.mat(0x4fa04a, 0.95), [x, 2.6, z]);
    for (let i = 0; i < 9; i++) k.ball(g, 0.15, k.mat(0xff9a2c, 0.6), [x + Math.cos(i * 2.4) * 0.85, 2.3 + (i % 4) * 0.25, z + Math.sin(i * 2.4) * 0.85]);
  }
  k.tube(g, 1.5, 1.7, 0.7, k.mat(CHALK, 0.6), [0.6, 0.35, -8.2], [0, 0, 0], 24);
  k.tube(g, 0.25, 0.35, 1.4, k.mat(CHALK, 0.6), [0.6, 1.2, -8.2], [0, 0, 0], 14);
  k.tube(g, 0.95, 0.35, 0.3, k.mat(CHALK, 0.6), [0.6, 1.9, -8.2], [0, 0, 0], 20);
  k.ball(soft, 0.5, k.mat(0xbfeefc, 0.05, 0, 0.3), [0.6, 2.35, -8.2], [0.6, 1, 0.6]);
  p.cloth(3.4, -12.2, 2.4, CLOTHS[3]);
  p.palm(-9.6, -12, 8);
  p.palm(9.8, -13, 7.2);
  p.fox("Ros", -4.6, -5.8, 2.1, 0, true);
  p.fox("Apelsin", 4.6, -6.8, -2.1, 0, true);
  p.fox("Plask", 0.6, -10.6, -2.2);
  p.fox("Prins Plåt", 3.4, -13.8, 1.1);
  return p;
}

export function buildDesertMap(): DesertMap {
  const group = new THREE.Group();
  const sand = loadArenaTexture("/assets/arenas/desert-ground-pro.webp", { repeatX: 46, repeatY: 20 });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(320, 140), new THREE.MeshStandardMaterial({ map: sand, color: sand ? 0xffffff : 0xe8c894, roughness: 0.96 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(92, 0, -2);
  floor.receiveShadow = true;
  group.add(floor);

  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const place = (id: string, sv: string, en: string, noteSv: string, noteEn: string, p: Place, fov: number): DesertPlace => {
    for (const part of [p.solid, p.soft]) {
      weld(part);
      castShadows(part);
      group.add(part);
    }
    const eye = v(p.x, p.y + 2.3, 15.5);
    return {
      id, name: () => L(sv, en), note: () => L(noteSv, noteEn), cameraPos: eye, lookTarget: v(p.x, p.y + 1.5, -11), fov,
      path: p.x ? [v(p.x - 32, p.y + 2.8, 20), v(p.x - 14, p.y + 2.5, 21), eye] : [eye],
      foxes: p.foxes, cloths: p.cloths, colliders: [floor, ...p.solid.children],
    };
  };
  const places = [
    place("well", "Brunnstorget", "The Well Square", "Någon har tagit hinken", "Somebody took the bucket", wellSquare(), 39),
    place("camp", "Karavanlägret", "The Caravan Camp", "Kamelerna sover", "The camels are asleep", caravanCamp(), 40),
    place("roofs", "Takterrasserna", "The Roof Terraces", "Högt över staden", "High above the town", roofTerraces(), 40),
    place("market", "Kryddmarknaden", "The Spice Market", "Här luktar det kanel", "It smells of cinnamon", spiceMarket(), 42),
    place("garden", "Palatsträdgården", "The Palace Garden", "Räven i kungens rosor", "Foxes in the royal roses", palaceGarden(), 42),
  ];
  return {
    group,
    places,
    dispose() {
      group.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      });
    },
  };
}
