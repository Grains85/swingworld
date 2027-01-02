// Kristallfronten's figures: armored alien crystal crawlers, energy geodes, and sleek titanium-cobalt vanguard rovers.
// Everyone faces +z. Each is modelled once and copied, so a hundred crawlers share their shapes and colours.
import * as THREE from "three";
import { castShadows, Kit, weld } from "../../shared/figureKit";

export type EnemyUnitKind = "skitter" | "spitter" | "brute" | "queen";
export type EnemyStructureKind = "nest" | "queen-nest" | "thorn";
export type FriendlyUnitKind = "ranger" | "dome" | "rover" | "bunker";
export type FigureKind = EnemyUnitKind | EnemyStructureKind | FriendlyUnitKind;

const SHELL = 0x1a383c;
const SHELL_LIGHT = 0x2a5f64;
const BELLY = 0x1f2833;
const CRYSTAL = [0xd938ff, 0x00e5ff, 0x8b4dff];
const ACCENT = 0x00c8ff;
const HULL = 0x8b9bb0;
const DARK = 0x1a222e;
const VISOR_ENEMY = 0xe040ff;

function crystals(k: Kit, to: THREE.Object3D, spots: readonly (readonly [number, number, number, number, number, number])[], color: number): void {
  for (const [x, y, z, size, tx, tz] of spots) {
    k.add(to, new THREE.CylinderGeometry(size * 0.16, size * 0.28, size, 6), k.mat(color, 0.1, 0.18, 0.85), [x, y, z], 1, [tx, 0, tz]);
    k.add(to, new THREE.ConeGeometry(size * 0.16, size * 0.5, 6), k.mat(color, 0.1, 0.18, 0.95), [x - Math.sin(tz) * size * 0.72, y + Math.cos(tz) * Math.cos(tx) * size * 0.72, z + Math.sin(tx) * size * 0.72], 1, [tx, 0, tz]);
  }
}

function crawlerVisor(k: Kit, to: THREE.Object3D, y: number, z: number, apart: number, r: number): void {
  // Sleek glowing alien sensor slits instead of cartoon googly eyes
  k.box(to, apart * 2.4, r * 1.15, r * 1.1, k.mat(DARK, 0.3, 0.7), [0, y, z]);
  for (const s of [-1, 1]) {
    k.box(to, r * 1.7, r * 0.55, r * 0.45, k.mat(VISOR_ENEMY, 0.12, 0.1, 1.4), [s * apart * 0.85, y, z + r * 0.5], [0, s * 0.2, -s * 0.18]);
  }
}

const BUILD: Record<FigureKind, (k: Kit, g: THREE.Group) => void> = {
  // Armored obsidian-emerald alien crystal crawler
  skitter(k, g) {
    k.ball(g, 0.52, k.mat(SHELL, 0.28, 0.65), [0, 0.44, 0], [1.18, 0.58, 1.0]);
    k.ball(g, 0.46, k.mat(BELLY, 0.55, 0.4), [0, 0.32, 0.06], [1.1, 0.42, 0.95]);
    crystals(k, g, [[0, 0.84, -0.12, 0.56, -0.15, 0], [0.22, 0.74, -0.05, 0.36, 0, -0.5], [-0.22, 0.72, -0.1, 0.34, 0, 0.55]], CRYSTAL[0]);
    crawlerVisor(k, g, 0.54, 0.44, 0.16, 0.11);
    for (const s of [-1, 1]) {
      for (let i = 0; i < 3; i++) k.tube(g, 0.05, 0.025, 0.48, k.mat(SHELL_LIGHT, 0.3, 0.6), [s * 0.64, 0.2, -0.28 + i * 0.26], [0, 0, s * 0.78], 6);
      k.box(g, 0.18, 0.14, 0.34, k.mat(DARK, 0.3, 0.7), [s * 0.48, 0.36, 0.56]);
      k.add(g, new THREE.ConeGeometry(0.08, 0.32, 6), k.mat(CRYSTAL[0], 0.15, 0.2, 0.9), [s * 0.44, 0.38, 0.84], 1, [Math.PI / 2, 0, 0]);
    }
  },
  // Plasma-spitting crystal spire stalker
  spitter(k, g) {
    k.ball(g, 0.64, k.mat(SHELL, 0.3, 0.65), [0, 0.32, 0.08], [1.0, 0.52, 1.55]);
    k.tube(g, 0.28, 0.42, 1.32, k.mat(SHELL_LIGHT, 0.32, 0.6), [0, 0.95, 0.4], [0.18, 0, 0], 10);
    k.box(g, 0.52, 0.44, 0.56, k.mat(DARK, 0.3, 0.7), [0, 1.66, 0.54]);
    k.tube(g, 0.18, 0.12, 0.44, k.mat(CRYSTAL[1], 0.15, 0.2, 1.2), [0, 1.62, 0.98], [Math.PI / 2, 0, 0], 10);
    crawlerVisor(k, g, 1.88, 0.68, 0.2, 0.13);
    for (let i = 0; i < 6; i++) k.add(g, new THREE.OctahedronGeometry(0.62 - i * 0.08, 0), k.mat(i % 2 ? 0x5c2b9e : 0x2c1d54, 0.25, 0.65), [0, 0.82 + i * 0.3, -0.35 - i * 0.07], [1, 0.72, 1]);
    crystals(k, g, [[0, 2.75, -0.8, 0.72, -0.2, 0]], CRYSTAL[1]);
  },
  // Heavy armored crystal juggernaut
  brute(k, g) {
    k.ball(g, 1.92, k.mat(SHELL, 0.28, 0.68), [0, 1.78, -0.1], [1.18, 0.74, 1.04]);
    k.ball(g, 1.78, k.mat(BELLY, 0.5, 0.45), [0, 1.4, 0.15], [1.1, 0.55, 1]);
    crystals(k, g, [[0, 3.4, -0.5, 1.95, -0.15, 0], [0.95, 3.0, -0.3, 1.35, 0, -0.45], [-0.95, 2.95, -0.4, 1.4, 0, 0.5], [0.4, 2.95, -1.2, 1.15, -0.6, -0.2]], CRYSTAL[2]);
    crawlerVisor(k, g, 2.15, 1.65, 0.55, 0.32);
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) k.tube(g, 0.24, 0.12, 1.75, k.mat(SHELL_LIGHT, 0.3, 0.65), [s * 2.25, 0.75, -1 + i * 0.95], [0, 0, s * 0.62], 8);
    k.box(g, 1.4, 1.25, 2.0, k.mat(DARK, 0.3, 0.75), [1.9, 1.5, 2.1]);
    for (const up of [-1, 1]) k.add(g, new THREE.ConeGeometry(0.4, 1.55, 6), k.mat(CRYSTAL[0], 0.15, 0.2, 0.95), [1.75, 1.5 + up * 0.34, 3.4], 1, [Math.PI / 2 - up * 0.18, 0, 0]);
    k.box(g, 0.8, 0.85, 1.25, k.mat(DARK, 0.3, 0.75), [-1.8, 1.3, 1.7]);
  },
  // The queen herself, as tall as a house: obsidian plates, a mantle and a crown of crystal, two claws
  queen(k, g) {
    const plate = k.mat(SHELL, 0.26, 0.68);
    const dark = k.mat(DARK, 0.3, 0.72);
    const joint = k.mat(SHELL_LIGHT, 0.3, 0.6);
    k.ball(g, 4.6, plate, [0, 4.4, -0.3], [1.2, 0.74, 1.02]);
    k.ball(g, 4.4, k.mat(BELLY, 0.5, 0.45), [0, 3.6, 0.4], [1.1, 0.54, 1.0]);
    for (let i = 0; i < 9; i++) {
      const a = (i / 8 - 0.5) * 2.7;
      const size = 3.4 - Math.abs(i - 4) * 0.34;
      crystals(k, g, [[Math.sin(a) * 3.9, 7.0 - Math.abs(a) * 0.75, -1.7 - Math.cos(a) * 1.1, size, -0.42, -a * 0.42]], CRYSTAL[i % 3]);
    }
    // ridges of plate over the back, and the brow they end in
    for (let i = 0; i < 4; i++) k.add(g, new THREE.TorusGeometry(3.9 - i * 0.5, 0.26, 6, 22, Math.PI), dark, [0, 4.6 + i * 0.1, 2.2 - i * 1.5], [1.2, 0.86, 1]);
    k.box(g, 5.4, 0.85, 1.5, dark, [0, 6.75, 3.3], [0.35, 0, 0]);
    for (const s of [-1, 1]) {
      k.box(g, 1.75, 0.5, 0.4, k.mat(VISOR_ENEMY, 0.12, 0.1, 1.6), [s * 1.25, 6.25, 4.15], [0.1, s * 0.12, s * 0.3]);
      k.ball(g, 0.2, k.mat(0xffffff, 0.1, 0, 1.4), [s * 1.0, 6.2, 4.36]);
    }
    // a crown of shards
    for (let i = 0; i < 7; i++) {
      const a = (i / 6 - 0.5) * 2.2;
      k.add(g, new THREE.ConeGeometry(0.34, 2.1 - Math.abs(i - 3) * 0.28, 6), k.mat(0xd8a03a, 0.24, 0.85, 0.12), [Math.sin(a) * 2.2, 8.0 - Math.abs(a) * 0.35, 2.4], 1, [0.12, 0, -a * 0.42]);
    }
    // the mouth: a dark slit with a row of teeth of crystal
    k.ball(g, 1.6, k.mat(0x0a060e, 0.8), [0, 4.2, 4.0], [1.45, 0.52, 0.6]);
    for (let i = -4; i <= 4; i++) for (const up of [-1, 1]) k.add(g, new THREE.ConeGeometry(0.17, 0.72 - Math.abs(i) * 0.05, 5), k.mat(0xcfc4e8, 0.25, 0.1, 0.25), [i * 0.44, 4.2 + up * (0.55 - Math.abs(i) * 0.07), 4.85 - Math.abs(i) * 0.13], 1, [up > 0 ? Math.PI : 0, 0, 0]);
    for (const s of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        k.tube(g, 0.5, 0.36, 3.4, joint, [s * 5.6, 3.4, -2.6 + i * 1.75], [0, 0, s * 1.15], 8);
        k.tube(g, 0.42, 0.08, 4.1, plate, [s * 7.4, 1.8, -2.8 + i * 1.95], [0, 0, s * 0.22], 8);
        k.ball(g, 0.55, k.mat(CRYSTAL[0], 0.15, 0.2, 0.7), [s * 7.0, 3.9, -2.7 + i * 1.85]);
      }
      k.tube(g, 0.8, 0.62, 3.2, joint, [s * 4.6, 4.2, 4.0], [1.0, 0, -s * 0.35], 10);
      k.ball(g, 2.0, dark, [s * 4.3, 4.9, 6.2], [0.82, 0.85, 1.25]);
      for (const up of [-1, 1]) k.add(g, new THREE.ConeGeometry(0.8, 3.6, 6), k.mat(CRYSTAL[0], 0.15, 0.2, 0.8), [s * 3.9, 4.9 + up * 0.82, 8.9], 1, [Math.PI / 2 - up * 0.2, 0, 0]);
    }
  },
  // Volcanic basalt crystal geode
  nest(k, g) {
    geode(k, g, 1);
  },
  "queen-nest"(k, g) {
    geode(k, g, 1.36);
    crystals(k, g, [[0, 8.4, -1, 7.0, -0.05, 0], [3.3, 6.3, -1.4, 4.8, 0, -0.35], [-3.4, 6.1, -1, 5.0, 0, 0.4]], CRYSTAL[1]);
    k.add(g, new THREE.TorusGeometry(2.2, 0.32, 8, 26), k.mat(0x00e5ff, 0.15, 0.6, 0.95), [0, 6.2, -1], 1, [Math.PI / 2, 0, 0]);
  },
  // Basalt & magenta plasma-crystal thorn spire
  thorn(k, g) {
    k.ball(g, 2.0, k.mat(0x282436, 0.85, 0.25), [0, 0.3, 0], [1.2, 0.45, 1.2]);
    k.add(g, new THREE.IcosahedronGeometry(1.18, 0), k.mat(0x1b4248, 0.35, 0.6), [0, 1.6, 0], [1, 1.15, 1]);
    for (let i = 0; i < 16; i++) {
      const up = 0.1 + ((i * 0.37) % 1) * 1.3;
      const a = i * 2.39996;
      const d = new THREE.Vector3(Math.cos(a) * Math.cos(up), Math.sin(up), Math.sin(a) * Math.cos(up));
      const spike = k.add(g, new THREE.ConeGeometry(0.18, 1.15, 6), k.mat(CRYSTAL[0], 0.12, 0.15, 0.9), [d.x * 1.5, 1.65 + d.y * 1.6, d.z * 1.5]);
      spike.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
    }
  },

  // Sleek titanium & cobalt sci-fi vanguard trooper with glowing cyan visor & plasma rifle
  ranger(k, g) {
    for (const s of [-1, 1]) {
      k.tube(g, 0.15, 0.17, 0.56, k.mat(DARK, 0.4, 0.65), [s * 0.19, 0.4, 0], [0, 0, 0], 10);
      k.box(g, 0.24, 0.18, 0.34, k.mat(HULL, 0.35, 0.7), [s * 0.19, 0.12, 0.06]);
      k.tube(g, 0.11, 0.11, 0.55, k.mat(HULL, 0.35, 0.68), [s * 0.42, 0.98, 0.2], [1.1, 0, s * 0.15], 10);
      k.box(g, 0.18, 0.16, 0.24, k.mat(DARK, 0.35, 0.7), [s * 0.42, 1.2, 0.02]);
    }
    k.box(g, 0.66, 0.66, 0.44, k.mat(HULL, 0.32, 0.72), [0, 1.0, 0]);
    k.box(g, 0.36, 0.22, 0.08, k.mat(DARK, 0.35, 0.7), [0, 1.06, 0.23]);
    k.box(g, 0.22, 0.08, 0.05, k.mat(ACCENT, 0.15, 0.1, 1.3), [0, 1.06, 0.28]);
    k.box(g, 0.48, 0.58, 0.24, k.mat(DARK, 0.35, 0.7), [0, 1.05, -0.34]);
    // Armored tactical helmet with glowing cyan visor
    k.ball(g, 0.3, k.mat(HULL, 0.3, 0.72), [0, 1.58, 0], [0.95, 1.0, 1.05]);
    k.box(g, 0.36, 0.13, 0.16, k.mat(ACCENT, 0.12, 0.1, 1.35), [0, 1.6, 0.22]);
    // Plasma rifle
    k.tube(g, 0.085, 0.085, 1.02, k.mat(DARK, 0.32, 0.75), [0.12, 0.92, 0.65], [Math.PI / 2, 0, 0], 10);
    k.tube(g, 0.14, 0.09, 0.24, k.mat(ACCENT, 0.15, 0.1, 1.25), [0.12, 0.92, 1.18], [Math.PI / 2, 0, 0], 12);
  },
  // Armored sci-fi vanguard bastion dome with twin plasma cannons
  dome(k, g) {
    k.tube(g, 3.3, 3.55, 0.55, k.mat(DARK, 0.35, 0.75), [0, 0.27, 0], [0, 0, 0], 24);
    k.add(g, new THREE.IcosahedronGeometry(2.9, 1), k.mat(HULL, 0.32, 0.7), [0, 0.4, 0], [1, 0.85, 1]);
    k.box(g, 1.15, 1.5, 0.5, k.mat(ACCENT, 0.15, 0.1, 1.0), [0, 0.95, 2.6]);
    k.add(g, new THREE.TorusGeometry(0.8, 0.14, 8, 18, Math.PI), k.mat(DARK, 0.35, 0.75), [0, 1.6, 2.75]);
    for (const s of [-1, 1]) {
      k.ball(g, 0.52, k.mat(DARK, 0.32, 0.75), [s * 1.9, 2.1, 0.7]);
      k.tube(g, 0.16, 0.2, 1.45, k.mat(DARK, 0.32, 0.75), [s * 1.95, 2.15, 1.45], [Math.PI / 2 - 0.15, 0, 0], 12);
      k.add(g, new THREE.TorusGeometry(0.19, 0.04, 8, 14), k.mat(ACCENT, 0.15, 0.1, 1.2), [s * 1.95, 2.25, 2.1], 1, [-0.15, 0, 0]);
    }
    k.tube(g, 0.05, 0.05, 1.4, k.mat(DARK, 0.4, 0.7), [0, 3.4, 0], [0, 0, 0], 6);
    k.ball(g, 0.2, k.mat(ACCENT, 0.15, 0.1, 1.4), [0, 4.15, 0]);
  },
  // A bunker of armour plate: a lit slit, a plasma cannon, a barricade in front and a beacon on top
  bunker(k, g) {
    const hull = k.mat(HULL, 0.42, 0.6);
    const dark = k.mat(DARK, 0.35, 0.72);
    const glow = k.mat(ACCENT, 0.15, 0.1, 1.3);
    const turn: [number, number, number] = [0, Math.PI / 8, 0];
    k.tube(g, 3.1, 4.0, 1.4, hull, [0, 0.7, 0], turn, 8);
    k.tube(g, 4.05, 4.2, 0.35, dark, [0, 0.18, 0], turn, 8);
    k.tube(g, 2.7, 2.8, 0.9, dark, [0, 1.75, 0], turn, 8);
    k.tube(g, 2.86, 2.86, 0.14, glow, [0, 1.75, 0], turn, 8);
    k.tube(g, 2.2, 3.45, 0.85, hull, [0, 2.6, 0], turn, 8);
    k.tube(g, 3.5, 3.5, 0.14, dark, [0, 2.2, 0], turn, 8);
    k.tube(g, 1.25, 1.5, 0.4, dark, [0, 3.15, 0], [0, 0, 0], 12);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      k.box(g, 0.34, 1.6, 0.4, dark, [Math.sin(a) * 3.6, 0.75, Math.cos(a) * 3.6], [-0.57 * Math.cos(a), a, 0.57 * Math.sin(a) * 0]);
    }
    k.box(g, 1.1, 1.25, 0.3, dark, [0, 0.8, -3.4], [0.42, 0, 0]);
    k.box(g, 0.7, 0.12, 0.34, glow, [0, 1.2, -3.27], [0.42, 0, 0]);
    // the cannon
    k.ball(g, 0.8, dark, [0, 1.85, 2.3]);
    k.tube(g, 0.28, 0.38, 2.4, hull, [0, 1.95, 3.5], [Math.PI / 2 - 0.08, 0, 0], 12);
    for (const z of [3.1, 3.7]) k.tube(g, 0.42, 0.42, 0.16, glow, [0, 1.93 + (z - 3.1) * 0.08, z], [Math.PI / 2 - 0.08, 0, 0], 12);
    k.tube(g, 0.46, 0.34, 0.45, dark, [0, 2.05, 4.75], [Math.PI / 2 - 0.08, 0, 0], 12);
    // the barricade: slabs that lean towards whoever comes, with spikes
    for (let i = 0; i < 5; i++) {
      const a = (i - 2) * 0.36;
      k.box(g, 1.55, 1.15, 0.3, i % 2 ? hull : dark, [Math.sin(a) * 5.0, 0.5, Math.cos(a) * 5.0], [-0.4, a, 0]);
      k.add(g, new THREE.ConeGeometry(0.12, 0.85, 6), dark, [Math.sin(a) * 5.4, 0.95, Math.cos(a) * 5.4], 1, [0.95, a, 0]);
    }
    k.tube(g, 0.05, 0.05, 1.9, dark, [-0.7, 4.2, -0.4], [0, 0, 0], 6);
    k.ball(g, 0.17, glow, [-0.7, 5.2, -0.4]);
    k.ball(g, 0.42, k.mat(0x9fe8ff, 0.1, 0, 1.2), [0.3, 3.4, 0], [1, 0.7, 1]);
  },
  rover(k, g) {
    roverBody(k, g, 0.72);
    k.box(g, 1.35, 0.72, 1.55, k.mat(DARK, 0.32, 0.75), [0, 1.78, -0.1]);
    k.tube(g, 0.22, 0.3, 2.65, k.mat(HULL, 0.3, 0.72), [0, 2.0, 1.4], [Math.PI / 2 - 0.2, 0, 0], 16);
    k.add(g, new THREE.TorusGeometry(0.32, 0.09, 8, 18), k.mat(ACCENT, 0.15, 0.1, 1.25), [0, 2.25, 2.68], 1, [-0.2, 0, 0]);
  },
};

function geode(k: Kit, g: THREE.Group, s: number): void {
  k.add(g, new THREE.DodecahedronGeometry(5.4 * s, 1), k.mat(0x282438, 0.85, 0.25), [0, 1.2 * s, -0.8 * s], [1.15, 0.72, 0.95]);
  k.ball(g, 3.9 * s, k.mat(0x1f0e38, 0.65), [0, 2.0 * s, 1.5 * s], [1.05, 0.78, 0.85]);
  k.add(g, new THREE.TorusGeometry(3.7 * s, 0.75 * s, 7, 18), k.mat(0x3a344c, 0.85, 0.25), [0, 2.0 * s, 2.7 * s], [1.05, 0.8, 1], [0.15, 0, 0]);
  const inside: [number, number, number, number, number, number][] = [];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    inside.push([Math.cos(a) * 2.1 * s, (2.1 + Math.sin(a) * 1.4) * s, 3.6 * s, (1.2 + (i % 3) * 0.4) * s, 1.1, 0]);
  }
  crystals(k, g, inside, CRYSTAL[0]);
  crystals(k, g, [[0, 2.1 * s, 4.0 * s, 2.0 * s, 1.35, 0], [2.6 * s, 4.4 * s, -1 * s, 2.0 * s, 0, -0.5], [-2.8 * s, 4.2 * s, -0.6 * s, 2.2 * s, 0, 0.5]], CRYSTAL[2]);
  // Luminous alien energy core inside the geode (zero cartoon eyes!)
  k.add(g, new THREE.OctahedronGeometry(1.15 * s, 0), k.mat(CRYSTAL[1], 0.1, 0.1, 1.5), [0, 1.6 * s, 4.2 * s]);
}

/** The six-wheeled armored titanium chassis every vanguard rover rolls on. */
function roverBody(k: Kit, g: THREE.Object3D, s: number): void {
  k.box(g, 3.1 * s, 0.92 * s, 5.1 * s, k.mat(HULL, 0.32, 0.74), [0, 1.35 * s, 0]);
  k.box(g, 3.2 * s, 0.24 * s, 5.2 * s, k.mat(DARK, 0.35, 0.75), [0, 0.98 * s, 0]);
  k.box(g, 2.3 * s, 0.48 * s, 0.4 * s, k.mat(ACCENT, 0.12, 0.1, 1.1), [0, 1.62 * s, 2.42 * s], [-0.3, 0, 0]);
  for (const x of [-1, 1]) {
    k.ball(g, 0.26 * s, k.mat(0x88f4ff, 0.15, 0, 1.5), [x * 1.15 * s, 1.35 * s, 2.58 * s]);
    for (const z of [-1.8, 0, 1.8]) {
      k.tube(g, 0.84 * s, 0.84 * s, 0.78 * s, k.mat(0x161b22, 0.85, 0.3), [x * 1.92 * s, 0.84 * s, z * s], [0, 0, Math.PI / 2], 20);
      k.tube(g, 0.42 * s, 0.42 * s, 0.82 * s, k.mat(ACCENT, 0.2, 0.4, 0.75), [x * 1.92 * s, 0.84 * s, z * s], [0, 0, Math.PI / 2], 14);
    }
  }
}

const fullMoulds = new Map<FigureKind, THREE.Group>();
const coarseMoulds = new Map<FigureKind, THREE.Group>();

export function makeFigure(kind: FigureKind, coarse = false): THREE.Group {
  const moulds = coarse ? coarseMoulds : fullMoulds;
  let mould = moulds.get(kind);
  if (!mould) {
    mould = new THREE.Group();
    BUILD[kind](new Kit(coarse), mould);
    weld(mould);
    castShadows(mould);
    if (kind === "skitter") mould.traverse((o) => (o.castShadow = false));
    moulds.set(kind, mould);
  }
  return mould.clone(true);
}

/** The player's armored vanguard command rover with plasma cannon. Points to -z and turns with turret. */
export function makeCommandRover(): { rover: THREE.Group; turret: THREE.Group; barrel: THREE.Group; flash: THREE.Group } {
  const k = new Kit();
  const rover = new THREE.Group();
  roverBody(k, rover, 1.12);
  weld(rover);
  const turret = new THREE.Group();
  turret.position.y = 2.1;
  k.tube(turret, 1.38, 1.65, 0.52, k.mat(DARK, 0.32, 0.78), [0, 0.1, 0], [0, 0, 0], 24);
  k.box(turret, 2.2, 1.2, 2.5, k.mat(HULL, 0.3, 0.74), [0, 0.65, 0.1]);
  for (const s of [-1, 1]) k.tube(turret, 0.34, 0.34, 1.85, k.mat(ACCENT, 0.15, 0.1, 1.1), [s * 1.25, 0.75, 0.6], [Math.PI / 2, 0, 0], 16);
  k.ball(turret, 0.42, k.mat(0x00e5ff, 0.1, 0.2, 1.0), [0.45, 1.45, -0.35]);
  weld(turret);
  const barrel = new THREE.Group();
  barrel.position.set(0, 0.95, -2.9);
  k.tube(barrel, 0.44, 0.62, 4.3, k.mat(DARK, 0.3, 0.78), [0, 0, 0], [-Math.PI / 2, 0, 0], 24);
  for (const z of [1.2, 0, -1.2]) k.add(barrel, new THREE.TorusGeometry(0.6, 0.1, 8, 22), k.mat(ACCENT, 0.15, 0.2, 1.1), [0, 0, z]);
  k.tube(barrel, 0.78, 0.46, 0.65, k.mat(0x00f0ff, 0.15, 0.1, 1.35), [0, 0, -2.35], [-Math.PI / 2, 0, 0], 24);
  weld(barrel);
  turret.add(barrel);
  const flash = new THREE.Group();
  flash.position.set(0, 0.95, -5.6);
  k.ball(flash, 1.1, new THREE.MeshBasicMaterial({ color: 0xe6fbff, transparent: true, opacity: 0.95 }), [0, 0, 0]);
  k.add(flash, new THREE.TorusGeometry(1.45, 0.32, 8, 20), new THREE.MeshBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0.85 }), [0, 0, 0]);
  flash.visible = false;
  turret.add(flash);
  rover.add(turret);
  castShadows(rover);
  return { rover, turret, barrel, flash };
}
