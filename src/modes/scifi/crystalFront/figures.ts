// Kristallfronten's figures: the crystal crabs and their nests, and the expedition with its rovers. Everyone
// faces +z. Each is modelled once and copied, so a hundred crabs share their shapes and colours.
import * as THREE from "three";
import { castShadows, Kit, weld } from "../../shared/figureKit";

export type EnemyUnitKind = "skitter" | "spitter" | "brute";
export type EnemyStructureKind = "nest" | "queen-nest" | "thorn";
export type FriendlyUnitKind = "ranger" | "dome" | "rover";
export type FigureKind = EnemyUnitKind | EnemyStructureKind | FriendlyUnitKind;

const SHELL = 0x1f8f8a;
const SHELL_LIGHT = 0x5fd0b8;
const BELLY = 0xf2d2a0;
const CRYSTAL = [0xff7ad9, 0xffb13d, 0x8f7bff];
const ORANGE = 0xff8a2a;
const WHITE = 0xf4f6f8;
const DARK = 0x2b3440;

function crystals(k: Kit, to: THREE.Object3D, spots: readonly (readonly [number, number, number, number, number, number])[], color: number): void {
  for (const [x, y, z, size, tx, tz] of spots) {
    k.add(to, new THREE.CylinderGeometry(size * 0.2, size * 0.26, size, 6), k.mat(color, 0.12, 0.1, 0.55), [x, y, z], 1, [tx, 0, tz]);
    k.add(to, new THREE.ConeGeometry(size * 0.2, size * 0.45, 6), k.mat(color, 0.12, 0.1, 0.55), [x - Math.sin(tz) * size * 0.72, y + Math.cos(tz) * Math.cos(tx) * size * 0.72, z + Math.sin(tx) * size * 0.72], 1, [tx, 0, tz]);
  }
}

function crabEyes(k: Kit, to: THREE.Object3D, y: number, z: number, apart: number, r: number): void {
  for (const s of [-1, 1]) {
    k.tube(to, r * 0.35, r * 0.45, r * 2.2, k.mat(SHELL_LIGHT, 0.5), [s * apart, y - r, z], [0.2, 0, -s * 0.15], 8);
    k.ball(to, r, k.mat(0xffffff, 0.15), [s * apart * 1.05, y + r * 0.4, z + r * 0.2]);
    k.ball(to, r * 0.5, k.mat(0x1a1230, 0.1), [s * apart, y + r * 0.4, z + r * 1.05]);
  }
}

const BUILD: Record<FigureKind, (k: Kit, g: THREE.Group) => void> = {
  // a crab the size of a dog with a crystal growing on its back
  skitter(k, g) {
    k.ball(g, 0.5, k.mat(SHELL, 0.35), [0, 0.42, 0], [1.15, 0.6, 0.95]);
    k.ball(g, 0.46, k.mat(BELLY, 0.7), [0, 0.33, 0.06], [1.1, 0.45, 0.95]);
    crystals(k, g, [[0, 0.82, -0.12, 0.5, -0.15, 0], [0.2, 0.72, -0.05, 0.32, 0, -0.5], [-0.22, 0.7, -0.1, 0.3, 0, 0.55]], CRYSTAL[0]);
    crabEyes(k, g, 0.74, 0.36, 0.17, 0.11);
    for (const s of [-1, 1]) {
      for (let i = 0; i < 3; i++) k.tube(g, 0.05, 0.03, 0.42, k.mat(SHELL_LIGHT, 0.5), [s * 0.62, 0.2, -0.28 + i * 0.26], [0, 0, s * 0.75], 6);
      k.ball(g, 0.17, k.mat(0xff7a5a, 0.35), [s * 0.5, 0.36, 0.56], [0.9, 0.75, 1.3]);
      k.add(g, new THREE.ConeGeometry(0.08, 0.26, 6), k.mat(0xff7a5a, 0.35), [s * 0.43, 0.4, 0.82], 1, [Math.PI / 2, 0, 0]);
    }
  },
  // the one that spits: a tall sea snail in a spiral shell
  spitter(k, g) {
    k.ball(g, 0.62, k.mat(SHELL_LIGHT, 0.45), [0, 0.3, 0.1], [0.95, 0.5, 1.6]);
    k.tube(g, 0.3, 0.44, 1.3, k.mat(SHELL_LIGHT, 0.45), [0, 0.95, 0.42], [0.18, 0, 0], 14);
    k.ball(g, 0.38, k.mat(SHELL_LIGHT, 0.45), [0, 1.65, 0.55]);
    k.tube(g, 0.2, 0.13, 0.35, k.mat(0xff7a5a, 0.4), [0, 1.6, 0.95], [Math.PI / 2, 0, 0], 12);
    crabEyes(k, g, 2.1, 0.55, 0.22, 0.14);
    for (let i = 0; i < 6; i++) k.ball(g, 0.62 - i * 0.09, k.mat(i % 2 ? 0x8f6bd8 : 0x5a3fa8, 0.35), [0, 0.8 + i * 0.3, -0.35 - i * 0.07], [1, 0.7, 1]);
    crystals(k, g, [[0, 2.75, -0.8, 0.6, -0.2, 0]], CRYSTAL[1]);
  },
  // the big one: a boulder of a crab with one huge claw
  brute(k, g) {
    k.ball(g, 1.9, k.mat(SHELL, 0.4), [0, 1.75, -0.1], [1.15, 0.72, 1]);
    k.ball(g, 1.8, k.mat(BELLY, 0.7), [0, 1.4, 0.15], [1.1, 0.55, 1]);
    crystals(k, g, [[0, 3.3, -0.5, 1.7, -0.15, 0], [0.9, 2.95, -0.3, 1.2, 0, -0.45], [-0.95, 2.9, -0.4, 1.3, 0, 0.5], [0.4, 2.9, -1.2, 1, -0.6, -0.2]], CRYSTAL[2]);
    crabEyes(k, g, 2.7, 1.35, 0.5, 0.3);
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) k.tube(g, 0.22, 0.13, 1.7, k.mat(SHELL_LIGHT, 0.5), [s * 2.2, 0.75, -1 + i * 0.95], [0, 0, s * 0.6], 8);
    k.ball(g, 1.0, k.mat(0xff7a5a, 0.35), [1.9, 1.5, 2.1], [0.75, 0.8, 1.25]);
    for (const up of [-1, 1]) k.add(g, new THREE.ConeGeometry(0.38, 1.4, 10), k.mat(0xff7a5a, 0.35), [1.75, 1.5 + up * 0.32, 3.35], 1, [Math.PI / 2 - up * 0.18, 0, 0]);
    k.ball(g, 0.5, k.mat(0xff7a5a, 0.35), [-1.8, 1.3, 1.7], [0.8, 0.8, 1.3]);
  },
  // a nest: a split geode with light in it
  nest(k, g) {
    geode(k, g, 1);
  },
  "queen-nest"(k, g) {
    geode(k, g, 1.36);
    crystals(k, g, [[0, 8.2, -1, 6.5, -0.05, 0], [3.2, 6.2, -1.4, 4.4, 0, -0.35], [-3.4, 6, -1, 4.6, 0, 0.4]], CRYSTAL[1]);
    k.add(g, new THREE.TorusGeometry(2.1, 0.32, 8, 26), k.mat(0xffcf3a, 0.2, 0.8, 0.2), [0, 6.2, -1], 1, [Math.PI / 2, 0, 0]);
  },
  // a crystal thistle that keeps guard
  thorn(k, g) {
    k.ball(g, 2.0, k.mat(0x6b6076, 0.95), [0, 0.3, 0], [1.2, 0.45, 1.2]);
    k.ball(g, 1.15, k.mat(0x3f9f6a, 0.6), [0, 1.6, 0], [1, 1.15, 1]);
    for (let i = 0; i < 16; i++) {
      const up = 0.1 + ((i * 0.37) % 1) * 1.3;
      const a = i * 2.39996;
      const d = new THREE.Vector3(Math.cos(a) * Math.cos(up), Math.sin(up), Math.sin(a) * Math.cos(up));
      const spike = k.add(g, new THREE.ConeGeometry(0.17, 1.0, 6), k.mat(CRYSTAL[0], 0.12, 0.1, 0.5), [d.x * 1.5, 1.65 + d.y * 1.6, d.z * 1.5]);
      spike.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
    }
  },

  // an explorer: orange suit, round glass helmet, a hose of stardust in her hands
  ranger(k, g) {
    for (const s of [-1, 1]) {
      k.tube(g, 0.16, 0.18, 0.55, k.mat(ORANGE, 0.6), [s * 0.19, 0.4, 0], [0, 0, 0], 12);
      k.ball(g, 0.2, k.mat(WHITE, 0.5), [s * 0.19, 0.12, 0.07], [1, 0.7, 1.4]);
      k.tube(g, 0.12, 0.12, 0.55, k.mat(ORANGE, 0.6), [s * 0.42, 0.98, 0.2], [1.1, 0, s * 0.15], 10);
      k.ball(g, 0.12, k.mat(WHITE, 0.5), [s * 0.36, 0.86, 0.48]);
    }
    k.ball(g, 0.4, k.mat(ORANGE, 0.6), [0, 0.98, 0], [1, 1.05, 0.85]);
    k.box(g, 0.34, 0.22, 0.06, k.mat(WHITE, 0.4), [0, 1.06, 0.33]);
    for (const [x, c] of [[-0.08, 0x3fd08a], [0.08, 0xffd23f]]) k.ball(g, 0.04, k.mat(c, 0.3, 0, 0.8), [x, 1.06, 0.37]);
    k.box(g, 0.5, 0.6, 0.24, k.mat(WHITE, 0.45), [0, 1.05, -0.38]);
    k.add(g, new THREE.TorusGeometry(0.27, 0.06, 8, 20), k.mat(WHITE, 0.4), [0, 1.36, 0], 1, [Math.PI / 2, 0, 0]);
    k.ball(g, 0.24, k.mat(0xe0a878, 0.7), [0, 1.58, 0]);
    k.ball(g, 0.25, k.mat(0x5a3524, 0.9), [0, 1.64, -0.05], [1, 0.9, 1]);
    for (const s of [-1, 1]) k.ball(g, 0.035, k.mat(0x20161a, 0.2), [s * 0.09, 1.6, 0.23]);
    k.tube(g, 0.09, 0.09, 0.95, k.mat(DARK, 0.4, 0.4), [0.12, 0.92, 0.62], [Math.PI / 2, 0, 0], 12);
    k.tube(g, 0.16, 0.09, 0.2, k.mat(0x39c6e8, 0.3, 0, 0.5), [0.12, 0.92, 1.12], [Math.PI / 2, 0, 0], 14);
    const glass = new THREE.MeshPhysicalMaterial({ color: 0xcff2ff, transparent: true, opacity: 0.26, roughness: 0.04, clearcoat: 1, depthWrite: false });
    k.ball(g, 0.37, glass, [0, 1.6, 0.02]).renderOrder = 2;
  },
  // a shelter dome with a hose on each side
  dome(k, g) {
    k.tube(g, 3.3, 3.5, 0.5, k.mat(ORANGE, 0.5), [0, 0.25, 0], [0, 0, 0], 28);
    k.add(g, new THREE.IcosahedronGeometry(2.9, 1), k.mat(WHITE, 0.5), [0, 0.4, 0], [1, 0.85, 1]);
    k.box(g, 1.1, 1.5, 0.5, k.mat(0x39c6e8, 0.2, 0, 0.35), [0, 0.95, 2.6]);
    k.add(g, new THREE.TorusGeometry(0.75, 0.13, 8, 18, Math.PI), k.mat(ORANGE, 0.5), [0, 1.6, 2.75]);
    for (const s of [-1, 1]) {
      k.ball(g, 0.5, k.mat(DARK, 0.4, 0.3), [s * 1.9, 2.1, 0.7]);
      k.tube(g, 0.16, 0.2, 1.3, k.mat(DARK, 0.4, 0.3), [s * 1.95, 2.15, 1.4], [Math.PI / 2 - 0.15, 0, 0], 12);
    }
    k.tube(g, 0.05, 0.05, 1.3, k.mat(DARK, 0.5), [0, 3.4, 0], [0, 0, 0], 6);
    k.box(g, 0.9, 0.5, 0.04, k.mat(0x3fd08a, 0.7), [0.45, 3.8, 0]);
  },
  rover(k, g) {
    roverBody(k, g, 0.72);
    k.ball(g, 0.75, k.mat(ORANGE, 0.45), [0, 1.75, -0.1], [1, 0.6, 1.1]);
    k.tube(g, 0.22, 0.3, 2.6, k.mat(WHITE, 0.4), [0, 2.0, 1.4], [Math.PI / 2 - 0.2, 0, 0], 16);
    k.add(g, new THREE.TorusGeometry(0.3, 0.09, 8, 18), k.mat(0x39c6e8, 0.3, 0, 0.6), [0, 2.24, 2.65], 1, [-0.2, 0, 0]);
  },
};

function geode(k: Kit, g: THREE.Group, s: number): void {
  k.add(g, new THREE.DodecahedronGeometry(5.4 * s, 1), k.mat(0x6b6076, 0.95), [0, 1.2 * s, -0.8 * s], [1.15, 0.72, 0.95]);
  k.ball(g, 3.9 * s, k.mat(0x3a1c58, 0.7), [0, 2.0 * s, 1.5 * s], [1.05, 0.78, 0.85]);
  k.add(g, new THREE.TorusGeometry(3.7 * s, 0.75 * s, 7, 18), k.mat(0x857a90, 0.95), [0, 2.0 * s, 2.7 * s], [1.05, 0.8, 1], [0.15, 0, 0]);
  const inside: [number, number, number, number, number, number][] = [];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    inside.push([Math.cos(a) * 2.1 * s, (2.1 + Math.sin(a) * 1.4) * s, 3.6 * s, (1.2 + (i % 3) * 0.4) * s, 1.1, 0]);
  }
  crystals(k, g, inside, CRYSTAL[0]);
  crystals(k, g, [[0, 2.1 * s, 4.0 * s, 2.0 * s, 1.35, 0], [2.6 * s, 4.4 * s, -1 * s, 2.0 * s, 0, -0.5], [-2.8 * s, 4.2 * s, -0.6 * s, 2.2 * s, 0, 0.5]], CRYSTAL[2]);
  // somebody is looking out
  for (const e of [-1, 1]) {
    k.ball(g, 0.42 * s, k.mat(0xffffff, 0.2, 0, 0.2), [e * 0.65 * s, 1.3 * s, 4.75 * s]);
    k.ball(g, 0.2 * s, k.mat(0x1a1230, 0.1), [e * 0.6 * s, 1.3 * s, 5.15 * s]);
  }
}

/** The six-wheeled chassis every rover rolls on. */
function roverBody(k: Kit, g: THREE.Object3D, s: number): void {
  k.box(g, 3.0 * s, 0.9 * s, 5.0 * s, k.mat(WHITE, 0.45), [0, 1.35 * s, 0]);
  k.box(g, 3.1 * s, 0.3 * s, 5.1 * s, k.mat(ORANGE, 0.5), [0, 1.0 * s, 0]);
  k.box(g, 2.2 * s, 0.5 * s, 0.4 * s, k.mat(0x2a4a66, 0.15), [0, 1.6 * s, 2.4 * s], [-0.3, 0, 0]);
  for (const x of [-1, 1]) {
    k.ball(g, 0.26 * s, k.mat(0xfff3b8, 0.2, 0, 1.2), [x * 1.15 * s, 1.35 * s, 2.55 * s]);
    for (const z of [-1.8, 0, 1.8]) {
      k.tube(g, 0.82 * s, 0.82 * s, 0.75 * s, k.mat(DARK, 0.9), [x * 1.9 * s, 0.82 * s, z * s], [0, 0, Math.PI / 2], 20);
      k.tube(g, 0.4 * s, 0.4 * s, 0.8 * s, k.mat(ORANGE, 0.5), [x * 1.9 * s, 0.82 * s, z * s], [0, 0, Math.PI / 2], 14);
    }
  }
  k.box(g, 2.6 * s, 0.1 * s, 1.5 * s, k.mat(0x1f4f8f, 0.2, 0.3), [0, 1.86 * s, -1.6 * s], [0.12, 0, 0]);
}

const moulds = new Map<FigureKind, THREE.Group>();

export function makeFigure(kind: FigureKind): THREE.Group {
  let mould = moulds.get(kind);
  if (!mould) {
    mould = new THREE.Group();
    BUILD[kind](new Kit(), mould);
    weld(mould);
    castShadows(mould);
    // (the small crabs are many: their shadows would cost more than they show)
    if (kind === "skitter") mould.traverse((o) => (o.castShadow = false));
    moulds.set(kind, mould);
  }
  return mould.clone(true);
}

/** The player's own rover, with the space cannon on its back. The cannon points to -z and turns with `turret`. */
export function makeCommandRover(): { rover: THREE.Group; turret: THREE.Group; barrel: THREE.Group; flash: THREE.Group } {
  const k = new Kit();
  const rover = new THREE.Group();
  roverBody(k, rover, 1.12);
  weld(rover);
  const turret = new THREE.Group();
  turret.position.y = 2.1;
  k.tube(turret, 1.35, 1.6, 0.5, k.mat(ORANGE, 0.45), [0, 0.1, 0], [0, 0, 0], 26);
  k.ball(turret, 1.25, k.mat(WHITE, 0.4), [0, 0.6, 0.1], [1, 0.8, 1.15]);
  for (const s of [-1, 1]) k.tube(turret, 0.35, 0.35, 1.7, k.mat(0x39c6e8, 0.2, 0, 0.35), [s * 1.2, 0.75, 0.7], [Math.PI / 2, 0, 0], 16);
  k.ball(turret, 0.42, k.mat(0x2a4a66, 0.1, 0.2), [0.45, 1.45, -0.35]);
  weld(turret);
  const barrel = new THREE.Group();
  barrel.position.set(0, 0.95, -2.9);
  k.tube(barrel, 0.42, 0.6, 4.2, k.mat(WHITE, 0.35), [0, 0, 0], [-Math.PI / 2, 0, 0], 24);
  for (const z of [1.2, 0, -1.2]) k.add(barrel, new THREE.TorusGeometry(0.58, 0.1, 8, 22), k.mat(ORANGE, 0.45), [0, 0, z]);
  k.tube(barrel, 0.75, 0.44, 0.6, k.mat(0x39c6e8, 0.2, 0, 0.6), [0, 0, -2.3], [-Math.PI / 2, 0, 0], 24);
  weld(barrel);
  turret.add(barrel);
  const flash = new THREE.Group();
  flash.position.set(0, 0.95, -5.6);
  k.ball(flash, 1.05, new THREE.MeshBasicMaterial({ color: 0xfff6c0, transparent: true, opacity: 0.95 }), [0, 0, 0]);
  k.add(flash, new THREE.TorusGeometry(1.4, 0.3, 8, 20), new THREE.MeshBasicMaterial({ color: 0x7fe9ff, transparent: true, opacity: 0.75 }), [0, 0, 0]);
  flash.visible = false;
  turret.add(flash);
  rover.add(turret);
  castShadows(rover);
  return { rover, turret, barrel, flash };
}
