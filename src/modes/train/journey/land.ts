// Trädgårdsäventyret: the land one travels through, close to two kilometres of it. One long road winds from the
// garden's gate to the Dream Castle; the ground, the woods, the sky and the weather change with each land. The road is
// road.ts, what grows and lies there nature.ts; here are the light, the walls and towers, and all of it put together.
import * as THREE from "three";
import { castShadows, Kit, weld } from "../../shared/figureKit";
import { makeCanvasTexture } from "../../../render/sky";
import type { WeatherKind } from "../garden/levels";
import { buildGround, clipGround, dice, plantForest, mountainMaterial, plantPalms, RealSky, rock, rockMaterial, tellNature, Undergrowth, weather as wear, type Clearing } from "./nature";
import { BORDERS, deedZ, groundY, inBeach, landAt, ROAD_END, roadX, roadY, SEA_Y, STREAMS, stopZ } from "./road";
import { firstStopOf, LANDS, STOPS, type LandId } from "./story";

export { AHEAD, deedZ, groundY, landAt, LEG, ROAD_END, roadX, roadY, STREAMS, stopZ } from "./road";

/** The light of each land. `dusk`: how much of the evening's sky; `night`: how much of the night's; `lights`: northern lights. */
type Tone = { tint: number; fog: number; from: number; to: number; sun: number; sunPower: number; sky: number; under: number; skyPower: number; ambient: number; dusk: number; night: number; lights: number };

const TONES: Record<LandId, Tone> = {
  garden: { tint: 0xffffff, fog: 0xb4c6cf, from: 40, to: 330, sun: 0xffe6bd, sunPower: 4.4, sky: 0xcfe2f2, under: 0x5a5a34, skyPower: 0.75, ambient: 0.75, dusk: 0, night: 0, lights: 0 },
  pumpkins: { tint: 0xffe2bc, fog: 0xd2b48c, from: 24, to: 260, sun: 0xffc583, sunPower: 4.6, sky: 0xe8d4b8, under: 0x6a4a28, skyPower: 0.7, ambient: 0.65, dusk: 0.6, night: 0, lights: 0 },
  mill: { tint: 0xf4fbff, fog: 0xbccdd2, from: 30, to: 300, sun: 0xffefd0, sunPower: 4.2, sky: 0xd4e6f0, under: 0x4e5c34, skyPower: 0.8, ambient: 0.78, dusk: 0, night: 0, lights: 0 },
  mushrooms: { tint: 0xd8f0ea, fog: 0x6f9a98, from: 22, to: 240, sun: 0xffe8c8, sunPower: 3.6, sky: 0xb8e0dc, under: 0x4a6a44, skyPower: 1.05, ambient: 0.85, dusk: 0.18, night: 0.04, lights: 0 },
  snow: { tint: 0xf2f7ff, fog: 0xc0cedb, from: 18, to: 250, sun: 0xffe9d2, sunPower: 2.9, sky: 0xc4d8ee, under: 0x8c9cb0, skyPower: 0.6, ambient: 0.6, dusk: 0.15, night: 0, lights: 0 },
  beach: { tint: 0xffffff, fog: 0xbcd2d8, from: 60, to: 420, sun: 0xffe8c4, sunPower: 4.0, sky: 0xd0e6f0, under: 0x9a8660, skyPower: 0.7, ambient: 0.7, dusk: 0.2, night: 0, lights: 0 },
  mine: { tint: 0xc08a78, fog: 0x5e4440, from: 14, to: 190, sun: 0xff9a5c, sunPower: 3.0, sky: 0xb08a90, under: 0x3a2a26, skyPower: 0.65, ambient: 0.45, dusk: 1, night: 0.25, lights: 0 },
  castle: { tint: 0xdde4ff, fog: 0x7a8cc0, from: 40, to: 380, sun: 0xe8ecff, sunPower: 3.8, sky: 0xc4d4f8, under: 0x56667a, skyPower: 1.25, ambient: 0.95, dusk: 0.35, night: 0.22, lights: 1 },
};
const toneAt = (i: number): Tone => TONES[LANDS[Math.min(LANDS.length - 1, Math.max(0, i))].id];

/** What the second and the third journey do to the light: at sunset, and by moonlight. */
const HOURS: readonly (Pick<Tone, "tint" | "fog" | "sun" | "dusk" | "night" | "lights"> & { dim: number; much: number } | null)[] = [
  null,
  { tint: 0xffcaa0, fog: 0xb0806a, sun: 0xff9a56, dusk: 1, night: 0, lights: 0, dim: 0.85, much: 0.7 },
  { tint: 0x7f90c4, fog: 0x1c2a42, sun: 0xa8c0f0, dusk: 1, night: 0.95, lights: 0.8, dim: 0.5, much: 0.8 },
];

// ---------------------------------------------------------------------------------------------- walls and towers

const STONE = 0xa39c90;
const STONE_DARK = 0x7c766c;
const TIMBER = 0x7a5a3c;
const TIMBER_DARK = 0x4e3a28;
const SLATE = 0x4c5560;

/** An iron basket with fire in it, on a pole or a bracket. */
function torch(k: Kit, g: THREE.Object3D, x: number, y: number, z: number, s = 1, color = 0xffa040): void {
  const iron = k.mat(0x23262a, 0.6, 0.6);
  k.tube(g, 0.16 * s, 0.08 * s, 0.26 * s, iron, [x, y, z], [0, 0, 0], 8);
  k.add(g, new THREE.ConeGeometry(0.13 * s, 0.46 * s, 8), k.mat(color, 0.5, 0, 3.4), [x, y + 0.3 * s, z]);
  k.add(g, new THREE.ConeGeometry(0.075 * s, 0.32 * s, 8), k.mat(0xfff0c0, 0.5, 0, 4), [x + 0.02 * s, y + 0.24 * s, z]);
}

/** A round tower: courses of stone, a walk with battlements, arrow slits with light in them, a slate roof if it still has one. */
function tower(k: Kit, g: THREE.Object3D, x: number, z: number, r: number, h: number, roof: number, lit = true, broken = 0): void {
  const stone = k.mat(STONE, 0.95);
  const dark = k.mat(STONE_DARK, 0.95);
  k.tube(g, r, r * 1.1, h, stone, [x, h / 2, z], [0, 0, 0], 26);
  k.tube(g, r * 1.14, r * 1.22, h * 0.07, dark, [x, h * 0.035, z], [0, 0, 0], 26);
  k.tube(g, r * 1.2, r * 1.0, r * 0.35, dark, [x, h + r * 0.05, z], [0, 0, 0], 26);
  const n = Math.max(8, Math.round(r * 4.4));
  for (let i = 0; i < n; i++) {
    if (broken && Math.sin(i * 12.9 + x) > 1 - broken * 1.6) continue;
    const a = (i / n) * Math.PI * 2;
    k.box(g, (Math.PI * r * 1.25) / n, r * 0.34, r * 0.22, i % 3 ? stone : dark, [x + Math.sin(a) * r * 1.1, h + r * 0.38, z + Math.cos(a) * r * 1.1], [0, a, 0]);
  }
  for (let y = h * 0.28, i = 0; y < h * 0.95; y += Math.max(3.2, h * 0.2), i++) for (const a of [-0.55, 0.5]) {
    const t = a + i * 0.35;
    k.box(g, r * 0.12, r * 0.42, r * 0.16, lit ? k.mat(0xffb860, 0.6, 0, 1.5) : k.mat(0x14120f, 1), [x + Math.sin(t) * r * 1.03, y, z + Math.cos(t) * r * 1.03], [0, t, 0]);
  }
  if (roof) {
    k.add(g, new THREE.ConeGeometry(r * 1.26, roof, 26), k.mat(SLATE, 0.85), [x, h + r * 0.4 + roof / 2, z]);
    k.add(g, new THREE.ConeGeometry(r * 0.1, r * 0.9, 8), k.mat(0xb08a3c, 0.35, 0.8), [x, h + r * 0.4 + roof + r * 0.3, z]);
  }
}

function wall(k: Kit, g: THREE.Object3D, x0: number, z0: number, x1: number, z1: number, h: number, thick: number): void {
  const long = Math.hypot(x1 - x0, z1 - z0);
  const turn = Math.atan2(-(z1 - z0), x1 - x0);
  const [mx, mz] = [(x0 + x1) / 2, (z0 + z1) / 2];
  k.box(g, long, h, thick, k.mat(STONE, 0.95), [mx, h / 2, mz], [0, turn, 0]);
  k.box(g, long, h * 0.1, thick * 1.25, k.mat(STONE_DARK, 0.95), [mx, h * 0.05, mz], [0, turn, 0]);
  k.box(g, long, 0.35, thick * 1.2, k.mat(STONE_DARK, 0.95), [mx, h, mz], [0, turn, 0]);
  const n = Math.floor(long / 1.9);
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    k.box(g, 1.05, 1.1, thick * 0.4, k.mat(i % 3 ? STONE : STONE_DARK, 0.95), [x0 + (x1 - x0) * t + Math.sin(turn) * thick * 0.42, h + 0.65, z0 + (z1 - z0) * t + Math.cos(turn) * thick * 0.42], [0, turn, 0]);
  }
}

const GREY = () => rockMaterial(0x7c7a74);
const boulders = (software: boolean, g: THREE.Object3D, seed: number, n: number, place: (i: number, r: () => number) => [number, number, number, number], mat: THREE.Material): void => {
  const r = dice(seed);
  const shapes = [1, 2, 3].map((i) => rock(i + seed, software ? 2 : 9));
  for (let i = 0; i < n; i++) {
    const [x, y, z, s] = place(i, r);
    const m = new THREE.Mesh(shapes[i % 3], mat);
    m.position.set(x, y, z);
    m.scale.set(s * (0.8 + r() * 0.5), s * (0.8 + r() * 0.5), s * (0.8 + r() * 0.5));
    m.rotation.set(r() * 0.6, r() * 6.28, r() * 0.6);
    g.add(m);
  }
};

const roofed = (k: Kit, g: THREE.Object3D, w: number, h: number, d: number, walls: THREE.Material, roof: THREE.Material, pitch: number, x = 0, z = 0): void => {
  k.box(g, w, h, d, walls, [x, h / 2, z]);
  const half = w / 2;
  const up = half * pitch;
  const long = Math.hypot(half, up) + 0.9;
  for (const s of [-1, 1]) k.box(g, long, 0.34, d + 1.6, roof, [x + s * (half / 2 + 0.22), h + up / 2 - 0.05, z], [0, 0, -s * Math.atan(pitch)]);
  // (the gables)
  const gable = new THREE.BufferGeometry();
  gable.setAttribute("position", new THREE.Float32BufferAttribute([-half, 0, 0, half, 0, 0, 0, up, 0, half, 0, -d, -half, 0, -d, 0, up, -d], 3));
  gable.setAttribute("uv", new THREE.Float32BufferAttribute(new Array(12).fill(0), 2));
  gable.setIndex([0, 1, 2, 3, 4, 5]);
  gable.computeVertexNormals();
  k.add(g, gable, walls, [x, h, z + d / 2]);
};

/** The one big thing each land has beside the road. Returns what turns, if anything does. */
function landmark(software: boolean, id: LandId, k: Kit, g: THREE.Group, spin: THREE.Object3D[]): void {
  const stone = k.mat(STONE, 0.95);
  const dark = k.mat(STONE_DARK, 0.95);
  const timber = k.mat(TIMBER, 0.9);
  const beam = k.mat(TIMBER_DARK, 0.92);
  if (id === "garden") {
    // the gatehouse of an old estate: a tower that has lost its roof, and what is left of its wall
    tower(k, g, 0, -2, 4.4, 13.5, 0, false, 0.32);
    wall(k, g, -4, -1, -17, 2, 4.6, 1.5);
    wall(k, g, 4, -1, 12, 1.5, 3.1, 1.5);
    boulders(software, g, 5, 15, (i, r) => [-14 + i * 2.1, 0.2, 3 + r() * 3.4, 0.5 + r() * 0.9], GREY());
  } else if (id === "pumpkins") {
    // a barn of grey boards
    roofed(k, g, 12, 6.2, 15, timber, k.mat(0x5a4c44, 0.95), 0.95, 0, -4);
    k.box(g, 4.8, 4.9, 0.3, k.mat(0x1a1410, 1), [0, 2.45, 3.55]);
    for (const s of [-1, 1]) {
      k.box(g, 2.5, 4.9, 0.18, beam, [s * 3.7, 2.45, 4.0], [0, s * -0.5, 0]);
      k.box(g, 0.36, 6.4, 0.36, beam, [s * 5.95, 3.2, 3.55]);
    }
    k.box(g, 5.6, 0.42, 0.4, beam, [0, 5.1, 3.62]);
    k.box(g, 1.7, 1.7, 0.3, k.mat(0x1a1410, 1), [0, 8.2, 3.6]);
    for (let i = 0; i < 4; i++) k.tube(g, 1.05, 1.05, 1.5, k.mat(0xa88a4a, 1), [8.4 + (i % 2) * 2.3, 1.05 + (i > 1 ? 1.7 : 0), 1.5 - (i > 1 ? 0 : i) * 0.4], [Math.PI / 2, 0, 0.3], 22);
    torch(k, g, -2.9, 4.2, 3.9, 1);
    torch(k, g, 2.9, 4.2, 3.9, 1);
  } else if (id === "mill") {
    // the mill: stone below, boards above
    k.tube(g, 3.5, 4.6, 6.5, stone, [0, 3.25, 0], [0, 0, 0], 26);
    k.tube(g, 2.5, 3.4, 6.2, timber, [0, 9.4, 0], [0, 0, 0], 12);
    k.tube(g, 4.3, 4.3, 0.24, beam, [0, 6.5, 0], [0, 0, 0], 26);
    for (let i = 0; i < 18; i++) k.box(g, 0.1, 1, 0.1, beam, [Math.cos(i * 0.349) * 4.15, 7, Math.sin(i * 0.349) * 4.15]);
    k.add(g, new THREE.SphereGeometry(2.75, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), k.mat(SLATE, 0.85), [0, 12.4, 0], [1, 1.05, 1.1]);
    k.box(g, 1.7, 3.0, 0.5, beam, [0, 1.5, 4.25], [-0.14, 0, 0]);
    for (const y of [4.6, 9.2]) k.box(g, 0.8, 1.1, 0.4, k.mat(0xffb860, 0.6, 0, 1.1), [0, y, y > 6 ? 3.05 : 3.95], [-0.15, 0, 0]);
    const sails = new THREE.Group();
    sails.position.set(0, 12.2, 3.5);
    k.tube(sails, 0.42, 0.5, 0.9, beam, [0, 0, 0], [Math.PI / 2, 0, 0], 12);
    for (let i = 0; i < 4; i++) {
      const arm = new THREE.Group();
      arm.rotation.z = (i * Math.PI) / 2 + 0.3;
      k.box(arm, 0.26, 8.6, 0.2, beam, [0, 4.3, 0]);
      for (let j = 0; j < 9; j++) k.box(arm, 1.7, 0.07, 0.07, beam, [0.8, 1.7 + j * 0.8, 0.06]);
      k.box(arm, 0.08, 6.7, 0.07, beam, [1.62, 4.9, 0.06]);
      k.box(arm, 1.5, i === 2 ? 3.6 : 6.4, 0.03, k.mat(0xb8ac94, 1), [0.82, i === 2 ? 3.6 : 4.9, 0]);
      sails.add(arm);
    }
    g.add(sails);
    spin.push(sails);
  } else if (id === "mushrooms") {
    // a ring of standing stones with something written on them that gives light
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const h = 5 + Math.sin(i * 4.1) * 1.5;
      k.box(g, 1.7, h, 0.95, i % 2 ? stone : dark, [Math.sin(a) * 7, h / 2 - 0.3, Math.cos(a) * 7], [Math.sin(i * 7) * 0.06, a, Math.cos(i * 5) * 0.07]);
      for (let j = 0; j < 3; j++) k.box(g, 0.1 + (j % 2) * 0.32, 0.42, 0.08, k.mat(0x5ff0d0, 0.5, 0, 2.2), [Math.sin(a) * 7.52 , h * 0.42 + j * 0.62, Math.cos(a) * 7.52], [0, a, j * 0.6]);
      if (i % 3 === 0) k.box(g, 5.4, 0.9, 1.1, dark, [Math.sin(a + 0.35) * 6.6, 6.0, Math.cos(a + 0.35) * 6.6], [0, a + 0.35, 0.03]);
    }
    boulders(software, g, 9, 6, (i, r) => [Math.sin(i * 1.05) * 3, 0.1, Math.cos(i * 1.05) * 3, 0.5 + r() * 0.8], GREY());
  } else if (id === "snow") {
    // a hut in the lee, under the mountains
    roofed(k, g, 8, 3.2, 9, timber, k.mat(0xdfe8f0, 0.95), 0.85, 0, -4);
    k.box(g, 9, 1.2, 10, dark, [0, 0.1, -4]);
    k.box(g, 1.5, 2.5, 0.2, beam, [0, 1.65, 0.6]);
    for (const s of [-1, 1]) {
      k.box(g, 1.3, 1.1, 0.2, k.mat(0xffb860, 0.6, 0, 1.6), [s * 2.6, 2.0, 0.56]);
      k.box(g, 1.6, 1.4, 0.14, beam, [s * 2.6, 2.0, 0.54]);
      k.box(g, 0.4, 3.4, 0.4, beam, [s * 3.95, 1.7, 0.55]);
    }
    k.box(g, 1.1, 3.4, 1.1, stone, [2, 5.4, -6]);
    boulders(software, g, 17, 7, (i, r) => [(i - 3) * 3.4, 0, -11 + r() * 2, 1.2 + r() * 1.5], rockMaterial(0x7c8086, 0xe8eef4, 1));
  } else if (id === "beach") {
    // a lighthouse of stone, weathered by the sea
    k.tube(g, 2.0, 3.3, 17, k.mat(0xb8b0a0, 0.95), [0, 8.5, 0], [0, 0, 0], 28);
    for (const y of [5.2, 11.4]) k.tube(g, 3.3 - y * 0.0765 + 0.05, 3.3 - (y - 2.4) * 0.0765 + 0.05, 2.4, k.mat(0x7c3a30, 0.95), [0, y, 0], [0, 0, 0], 28);
    k.tube(g, 2.7, 2.3, 0.5, dark, [0, 17.2, 0], [0, 0, 0], 28);
    for (let i = 0; i < 16; i++) k.box(g, 0.07, 1.1, 0.07, k.mat(0x23262a, 0.6, 0.6), [Math.cos(i * 0.3927) * 2.55, 17.9, Math.sin(i * 0.3927) * 2.55]);
    k.tube(g, 1.35, 1.35, 2.2, k.mat(0xffe2a0, 0.3, 0, 2.4), [0, 18.5, 0], [0, 0, 0], 12);
    for (let i = 0; i < 6; i++) k.box(g, 0.12, 2.3, 0.12, k.mat(0x23262a, 0.6, 0.6), [Math.cos(i * 1.047) * 1.45, 18.5, Math.sin(i * 1.047) * 1.45]);
    k.add(g, new THREE.ConeGeometry(1.95, 1.7, 16), k.mat(SLATE, 0.85), [0, 20.4, 0]);
    k.box(g, 1.3, 2.5, 0.5, beam, [0, 1.25, 3.05], [-0.08, 0, 0]);
    boulders(software, g, 21, 16, (i, r) => [Math.sin(i * 0.42) * (4.6 + r() * 3), 0.2, Math.cos(i * 0.42) * (4.6 + r() * 3), 0.7 + r() * 1.4], GREY());
  } else if (id === "mine") {
    boulders(software, g, 31, 15, (i, r) => [(i - 7) * 2.6 + r() * 2, 1.5 + Math.max(0, 6 - Math.abs(i - 7)) * 1.0 + r() * 2, -7 - r() * 5, 5 + r() * 3.4], rockMaterial(0x6a5a50, 0x4a4032, 0.3));
    boulders(software, g, 33, 12, (i, r) => [(i < 6 ? -1 : 1) * (5.4 + (i % 6) * 1.6), 0.6, 1 - r() * 5 + (i % 3), 1.2 + r() * 1.7], rockMaterial(0x6a5a50, 0x4a4032, 0.3));
    k.box(g, 6.6, 6.2, 3, k.mat(0x0a0807, 1), [0, 3.1, -1.6]);
    for (const [z, q] of [[1.2, 1], [-0.4, 0.97]] as const) {
      for (const s of [-1, 1]) k.box(g, 0.75, 6.6 * q, 0.75, beam, [s * 3.35 * q, 3.3 * q, z], [0, 0, s * 0.05]);
      k.box(g, 8.4 * q, 0.85, 0.9, timber, [0, 6.65 * q, z]);
    }
    torch(k, g, -4.4, 4.3, 1.9, 1.3);
    torch(k, g, 4.4, 4.3, 1.9, 1.3);
    for (let i = 0; i < 9; i++) k.box(g, 2.3, 0.14, 0.36, beam, [0, 0.62, 2 + i * 1.1]);
    for (const s of [-0.75, 0.75]) k.box(g, 0.12, 0.16, 10, k.mat(0x6a5a50, 0.6, 0.6), [s, 0.78, 6]);
  }
}

/** The mountains one sees all the way from the snow: a skin of rock with the snow lying where it can. */
function mountains(at: readonly (readonly [number, number, number, number, number])[]): THREE.Group {
  const g = new THREE.Group();
  const mat = mountainMaterial();
  at.forEach(([x, y, z, r, h], n) => {
    const geo = new THREE.ConeGeometry(1, 1, 130, 60, true);
    const p = geo.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const a = Math.atan2(p.getZ(i), p.getX(i));
      const v = p.getY(i) + 0.5;
      const ridge = Math.abs(Math.sin(a * 2.5 + n * 2 + v * 1.2)) * 0.5 + Math.abs(Math.sin(a * 6 + n + v * 4)) * 0.24 + Math.abs(Math.sin(a * 13 + v * 9 + n)) * 0.12;
      const k = (1 - v) * (0.72 + ridge * 0.55) + 0.01;
      p.setXYZ(i, Math.cos(a) * k * r, (v ** 1.12 * (0.82 + ridge * 0.25 * (1 - v) + 0.18 * v)) * h, Math.sin(a) * k * r);
    }
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    g.add(m);
  });
  return g;
}

/** The Dream Castle: a keep between towers on a crag, with the clock on its front. */
export function buildCastle(software = false): { group: THREE.Group; clock: THREE.Group } {
  const k = new Kit(software);
  const g = new THREE.Group();
  const stone = k.mat(STONE, 0.95);
  const dark = k.mat(STONE_DARK, 0.95);
  const gold = k.mat(0xc89a3c, 0.32, 0.85);
  const window = k.mat(0xffb860, 0.6, 0, 1.7);
  // the keep, and a spire on it
  k.box(g, 17, 27, 14, stone, [0, 13.5, -7.2]);
  k.box(g, 18.4, 1.4, 15.4, dark, [0, 27, -7.2]);
  for (let i = 0; i < 9; i++) for (const z of [0.2, -14.6]) k.box(g, 1.15, 1.5, 0.7, i % 3 ? stone : dark, [-8.6 + i * 2.15, 28.3, z]);
  tower(k, g, 0, -8, 4.2, 40, 11);
  for (const s of [-1, 1]) {
    k.box(g, 1.6, 26, 1.6, dark, [s * 8.2, 13, 0.1]);
    for (const y of [8.6, 23.6]) {
      k.box(g, 0.95, 2.3, 0.3, window, [s * 6.5, y, -0.16]);
      k.box(g, 1.4, 2.8, 0.2, dark, [s * 6.5, y, -0.22]);
    }
    tower(k, g, s * 13.5, -4, 4.6, 24, 10);
    tower(k, g, s * 21, -17, 4.0, 33, 12);
    tower(k, g, s * 33, -7, 4.4, 16, 8);
    wall(k, g, s * 17, -3, s * 30, -6, 11.5, 2.4);
    wall(k, g, s * 36, -8, s * 58, -20, 9.5, 2.4);
    torch(k, g, s * 4.9, 5.6, 0.8, 1.9);
    // long banners
    k.box(g, 2.0, 8.5, 0.1, k.mat(0x1f6a4c, 0.95), [s * 13.5, 16.4, 1.05]);
    k.box(g, 0.5, 6, 0.12, gold, [s * 13.5, 16.8, 1.1]);
  }
  // the gate
  k.box(g, 6.6, 6.2, 1.2, k.mat(0x120f0c, 1), [0, 3.1, -0.15]);
  k.tube(g, 3.3, 3.3, 1.2, k.mat(0x120f0c, 1), [0, 6.2, -0.15], [Math.PI / 2, 0, 0], 30);
  k.add(g, new THREE.TorusGeometry(3.7, 0.55, 8, 28, Math.PI), dark, [0, 6.2, 0.3]);
  for (const s of [-1, 1]) k.box(g, 1.1, 6.2, 1.2, dark, [s * 3.7, 3.1, 0.3]);
  for (let i = -3; i <= 3; i++) k.box(g, 0.16, 8.4, 0.16, k.mat(0x2a2d32, 0.6, 0.7), [i * 0.9, 4.6, 0.45]);
  for (let i = 0; i < 6; i++) k.box(g, 6.4, 0.14, 0.14, k.mat(0x2a2d32, 0.6, 0.7), [0, 1.2 + i * 1.3, 0.5]);
  weld(g);
  wear(g, 0.3, true);
  boulders(software, g, 41, 34, (i, r) => {
    const s = i % 2 ? 1 : -1;
    const x = s * (9 + (i >> 1) * 3.1 + r() * 3);
    return [x, -1.5 + r() * 1.4, 2.5 - Math.abs(x) * 0.25 + r() * 4 - 2, 2.2 + r() * 3];
  }, GREY());
  // the clock of the tower: bronze and enamel, two bells and a hammer on its head
  const clock = new THREE.Group();
  clock.position.set(0, 16.4, 1.4);
  const bronze = k.mat(0x6e5230, 0.45, 0.75);
  const ink = k.mat(0x16181c, 0.5, 0.4);
  k.tube(clock, 5.1, 5.1, 2.2, bronze, [0, 0, 0], [Math.PI / 2, 0, 0], 60);
  k.add(clock, new THREE.TorusGeometry(4.75, 0.36, 12, 60), gold, [0, 0, 1.15]);
  k.tube(clock, 4.4, 4.4, 0.2, k.mat(0xf0e2bc, 0.6, 0, 0.5), [0, 0, 1.12], [Math.PI / 2, 0, 0], 60);
  k.add(clock, new THREE.TorusGeometry(2.5, 0.07, 6, 50), ink, [0, 0, 1.24]);
  for (let i = 0; i < 60; i++) k.box(clock, i % 5 ? 0.06 : 0.2, i % 5 ? 0.22 : 0.9, 0.08, ink, [Math.sin(i * 0.10472) * 3.8, Math.cos(i * 0.10472) * 3.8, 1.27], [0, 0, -i * 0.10472]);
  for (const [long, wide, turn] of [[3.4, 0.24, -0.42], [2.3, 0.34, 0.95]]) {
    const hand = new THREE.Group();
    k.box(hand, wide, long, 0.1, ink, [0, long * 0.42, 1.36]);
    k.add(hand, new THREE.ConeGeometry(wide * 1.7, wide * 3.4, 4), ink, [0, long * 0.92 + wide, 1.36], [1, 1, 0.25]);
    hand.rotation.z = turn;
    clock.add(hand);
  }
  k.ball(clock, 0.36, gold, [0, 0, 1.36], [1, 1, 0.5]);
  for (const s of [-1, 1]) {
    const bell = new THREE.LatheGeometry([[0.12, 1.5], [0.5, 1.42], [0.86, 1.05], [1.0, 0.4], [1.24, 0.05], [1.4, -0.1], [1.3, -0.1]].map(([x, y]) => new THREE.Vector2(x, y)), 26);
    k.add(clock, bell, gold, [s * 2.9, 5.5, 0], 1.2, [0, 0, -s * 0.28]);
    k.box(clock, 0.3, 1.4, 0.3, bronze, [s * 2.6, 4.9, 0], [0, 0, -s * 0.28]);
  }
  k.tube(clock, 0.13, 0.13, 1.7, bronze, [0, 5.9, 0], [0, 0, 0], 8);
  k.ball(clock, 0.5, gold, [0, 6.8, 0]);
  weld(clock);
  castShadows(g);
  castShadows(clock);
  g.traverse((o) => (o.receiveShadow = true));
  g.add(clock);
  return { group: g, clock };
}

// ---------------------------------------------------------------------------------------------- the world

const FLAKES = 420;
const AIR: Record<WeatherKind, { color: number[]; size: number; fall: number; drift: number; glow: number } | null> = {
  none: null,
  glitter: { color: [0xffffff, 0xfff2b0], size: 0.13, fall: 0.25, drift: 0.8, glow: 1 },
  leaves: { color: [0xe88a2a, 0xd8502a, 0xf2c03a], size: 0.32, fall: 1.7, drift: 1.8, glow: 0 },
  fireflies: { color: [0xf4ff8a, 0x9affc8], size: 0.24, fall: -0.12, drift: 1.1, glow: 1 },
  snow: { color: [0xffffff], size: 0.2, fall: 2.4, drift: 1.0, glow: 0 },
  petals: { color: [0xffb4d4, 0xffffff], size: 0.24, fall: 1.0, drift: 1.6, glow: 0 },
  rain: { color: [0xb8d8ff], size: 0.12, fall: 14, drift: 0.2, glow: 0 },
  stardust: { color: [0xffffff, 0xffe08a, 0xc4b4ff], size: 0.2, fall: 0.35, drift: 0.7, glow: 1 },
  embers: { color: [0xff8a3a, 0xffc45a], size: 0.17, fall: -0.8, drift: 0.9, glow: 1 },
  confetti: { color: [0xff5a8a, 0x4ad0ff, 0xffd23f, 0x7ae05a], size: 0.28, fall: 1.5, drift: 1.2, glow: 0 },
};

/** Where the big thing by the road stands in each land. */
function landmarkAt(land: number): { x: number; z: number; side: number } {
  const from = land === 0 ? 40 : BORDERS[land];
  const to = land === LANDS.length - 1 ? ROAD_END + 90 : BORDERS[land + 1];
  const z = land === 0 ? -16 : from - (from - to) * 0.42;
  const side = land % 2 ? 1 : -1;
  return { x: roadX(z) + side * (LANDS[land].id === "snow" ? 24 : 27), z, side };
}

export class JourneyWorld {
  readonly group = new THREE.Group();
  readonly castle: { group: THREE.Group; clock: THREE.Group };
  readonly sun = new THREE.DirectionalLight(0xffffff, 2);
  private readonly hemi = new THREE.HemisphereLight(0xffffff, 0x4a8a3a, 1);
  private readonly fog = new THREE.Fog(0xc6ebf6, 70, 400);
  private readonly sky = new RealSky();
  private readonly ground: THREE.Mesh;
  private readonly forest;
  private software?: boolean;
  private readonly stoneWalls = new Map<THREE.InstancedMesh, number>();
  private readonly palms;
  private readonly growth: Undergrowth;
  private readonly lands: THREE.Group[] = [];
  private readonly spin: THREE.Object3D[] = [];
  private readonly sea: THREE.Mesh;
  private readonly ripple: THREE.Texture;
  private readonly air: THREE.Points;
  private readonly airMat: THREE.PointsMaterial;
  private weather: WeatherKind = "none";
  private flash = 0;
  private clock = 0;
  private ambient = 0.5;
  /** 0: by day. 1: at sunset. 2: by moonlight. (Each journey at its own time of day.) */
  hour = 0;
  private readonly scene: THREE.Scene;

  constructor(scene: THREE.Scene, software = false) {
    this.scene = scene;
    const clearings: Clearing[] = LANDS.map((l, i) => ({ ...landmarkAt(i), r: l.id === "castle" ? 0 : l.id === "snow" ? 15 : 14 }));
    const end = deedZ(STOPS.length - 1) - 9;
    clearings.push({ x: roadX(end), z: end - 4, r: 48 });
    this.ground = buildGround(software);
    this.group.add(this.ground);
    this.forest = plantForest(clearings, software);
    this.palms = plantPalms();
    this.growth = new Undergrowth(clearings);
    this.group.add(this.forest.group, this.growth.group);
    if (this.palms) this.group.add(this.palms.group);

    // water: the streams, and the sea along the beach
    this.ripple = makeCanvasTexture(256, (ctx, size) => {
      ctx.fillStyle = "#808080";
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 240; i++) {
        const [x, y] = [(i * 97.3) % size, (i * 61.7) % size];
        const w = 14 + (i % 7) * 7;
        for (const [ox, oy] of [[0, 0], [size, 0], [-size, 0], [0, size], [0, -size]]) {
          ctx.fillStyle = i % 2 ? "rgba(255,255,255,0.10)" : "rgba(0,0,0,0.10)";
          ctx.beginPath();
          ctx.ellipse(x + ox, y + oy, w, 2.4 + (i % 4), Math.sin(i) * 0.35, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    });
    this.ripple.wrapS = this.ripple.wrapT = THREE.RepeatWrapping;
    const water = (color: number, clear: number, repeat: number) => {
      const bump = this.ripple.clone();
      bump.repeat.set(repeat, repeat);
      bump.needsUpdate = true;
      this.waves.push(bump);
      return new THREE.MeshStandardMaterial({ color, roughness: 0.16, metalness: 0, envMapIntensity: 0.55, bumpMap: bump, bumpScale: 5, transparent: true, opacity: clear });
    };
    const brook = water(0x2f4a48, 0.84, 14);
    for (const s of STREAMS) {
      const w = new THREE.Mesh(new THREE.PlaneGeometry(190, 9), brook);
      w.rotation.set(-Math.PI / 2, 0, 0.119);
      w.position.set(roadX(s), roadY(s) - 1.95, s);
      w.receiveShadow = true;
      this.group.add(w);
    }
    const beach = LANDS.findIndex((l) => l.id === "beach");
    const mid = (BORDERS[beach] + (BORDERS[beach + 1] ?? ROAD_END)) / 2;
    this.sea = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), water(0x12a8c4, 0.94, 60));
    this.sea.rotation.x = -Math.PI / 2;
    this.sea.position.set(roadX(mid) + 462, SEA_Y, mid);
    this.sea.receiveShadow = true;
    this.group.add(this.sea);

    LANDS.forEach((_, i) => {
      const g = this.raise(i, software);
      this.lands.push(g);
      this.group.add(g);
    });
    this.castle = buildCastle(software);
    this.castle.group.position.set(roadX(end), roadY(end), end);
    this.group.add(this.castle.group);

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(3072, 3072);
    Object.assign(this.sun.shadow.camera, { left: -46, right: 46, top: 46, bottom: -46, near: 5, far: 190 });
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.05;
    scene.fog = this.fog;

    const geo = new THREE.BufferGeometry();
    const p = new Float32Array(FLAKES * 3);
    for (let i = 0; i < FLAKES; i++) p.set([Math.random() * 50, Math.random() * 18, Math.random() * 50], i * 3);
    geo.setAttribute("position", new THREE.BufferAttribute(p, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(FLAKES * 3).fill(1), 3));
    const flake = makeCanvasTexture(32, (ctx, size) => {
      ctx.clearRect(0, 0, size, size);
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.ellipse(size / 2, size / 2, size * 0.46, size * 0.36, 0.6, 0, Math.PI * 2);
      ctx.fill();
    });
    this.airMat = new THREE.PointsMaterial({ size: 0.2, map: flake, vertexColors: true, transparent: true, depthWrite: false });
    this.air = new THREE.Points(geo, this.airMat);
    this.air.frustumCulled = false;
    this.air.visible = false;
    scene.add(this.group, this.sky.mesh, this.sun, this.sun.target, this.hemi, this.air);
  }

  private readonly waves: THREE.Texture[] = [];

  /** What has been built in a land: its landmark, the gate one comes in by, walls and lights along the road. */
  private raise(land: number, software: boolean): THREE.Group {
    const { id } = LANDS[land];
    const g = new THREE.Group();
    const k = new Kit(true);
    const r = dice(1234 + land * 77);
    const from = land === 0 ? 40 : BORDERS[land];
    const to = land === LANDS.length - 1 ? ROAD_END + 90 : BORDERS[land + 1];
    const m = landmarkAt(land);
    const dry = (z: number) => STREAMS.every((q) => Math.abs(z - q) > 8);
    const along = (z: number) => Math.atan2(roadX(z) - roadX(z - 2), 2);
    if (id === "garden" || id === "mill") {
      // what is left of a dry-stone wall on one side, a rail fence on the other
      const stones = new THREE.Group();
      const spots: THREE.Matrix4[] = [];
      const o = new THREE.Object3D();
      for (let z = from - 2; z > to + 6; z -= 0.62) {
        if (!dry(z) || Math.sin(z * 0.083 + land) < -0.72) continue;
        const x = roadX(z) - 5.9;
        for (let row = 0; row < 3; row++) {
          if (row === 2 && r() < 0.32) continue;
          const s = 0.42 - row * 0.05 + r() * 0.1;
          o.position.set(x + (r() - 0.5) * 0.2, groundY(x, z) + 0.12 + row * 0.33, z + (row % 2) * 0.3 + r() * 0.1);
          o.scale.set(s * 1.1, s * 0.72, s * 1.25);
          o.rotation.set((r() - 0.5) * 0.3, r() * 6.28, (r() - 0.5) * 0.3);
          o.updateMatrix();
          spots.push(o.matrix.clone());
        }
      }
      const course = new THREE.InstancedMesh(rock(3 + land, 3), GREY(), spots.length);
      const c = new THREE.Color();
      spots.forEach((q, i) => {
        course.setMatrixAt(i, q);
        course.setColorAt(i, c.set(0x8a867c).multiplyScalar(0.75 + r() * 0.45));
      });
      course.castShadow = course.receiveShadow = true;
      course.computeBoundingSphere();
      stones.add(course);
      this.stoneWalls.set(course, 3 + land);
      for (let z = from - 2; z > to + 6; z -= 3) {
        const x = roadX(z) + 5.9;
        if (!dry(z) || id === "mill") continue;
        const y = groundY(x, z);
        k.tube(g, 0.085, 0.12, 1.35, k.mat(TIMBER_DARK, 0.95), [x, y + 0.6, z], [(r() - 0.5) * 0.16, 0, (r() - 0.5) * 0.16], 7);
        if (r() < 0.08) continue; // (one that has come down)
        const nx = roadX(z - 3) + 5.9;
        const ny = groundY(nx, z - 3);
        for (const h of [0.5, 0.98]) {
          const rail = k.tube(g, 0.045, 0.06, Math.hypot(nx - x, ny - y, 3) + 0.25, k.mat(TIMBER, 0.95), [(x + nx) / 2, (y + ny) / 2 + h + (r() - 0.5) * 0.12, z - 1.5], [0, 0, 0], 6);
          rail.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(nx - x, ny - y + (r() - 0.5) * 0.12, -3).normalize());
        }
      }
      this.group.add(stones);
      this.lasting.push({ mesh: stones, land });
    }
    if (id === "mushrooms" || id === "castle" || id === "mine") {
      // lights by the road: fire, or something colder
      for (let z = from - 8, i = 0; z > to + 6; z -= 21, i++) {
        const s = i % 2 ? 1 : -1;
        const x = roadX(z) + s * 5.6;
        const y = groundY(x, z);
        k.tube(g, 0.1, 0.14, 2.8, k.mat(TIMBER_DARK, 0.95), [x, y + 1.35, z], [0, 0, s * 0.05], 8);
        torch(k, g, x, y + 2.85, z, 1.25, id === "mushrooms" ? 0x4ff0c8 : 0xffa040);
      }
    }
    if (land > 0) {
      // the gate where the land begins: two piers and a lintel that the ages have moved a little
      const az = stopZ(firstStopOf(land)) + 7;
      const ax = roadX(az);
      const ay = roadY(az);
      const gate = new THREE.Group();
      gate.position.set(ax, ay, az);
      gate.rotation.y = along(az);
      const stone = k.mat(STONE, 0.95);
      const dark = k.mat(STONE_DARK, 0.95);
      for (const s of [-1, 1]) {
        for (let i = 0; i < 6; i++) k.box(gate, 1.75 - (i % 2) * 0.14 - i * 0.03, 1.12, 1.6 - (i % 2) * 0.12, i % 3 ? stone : dark, [s * 5.5 + (r() - 0.5) * 0.14, 0.42 + i * 1.1, (r() - 0.5) * 0.14], [0, (r() - 0.5) * 0.12, 0]);
        k.box(gate, 2.15, 0.5, 2.0, dark, [s * 5.5, 6.85, 0]);
        torch(k, gate, s * 4.45, 3.9, 0.9, 1.2, id === "mushrooms" ? 0x4ff0c8 : 0xffa040);
      }
      k.box(gate, 13.6, 1.25, 1.5, stone, [0, 7.7, 0], [0, 0, 0.012]);
      k.box(gate, 10.4, 0.7, 1.3, dark, [0.2, 8.65, 0], [0, 0, -0.01]);
      k.add(gate, new THREE.TorusGeometry(0.62, 0.13, 8, 24), k.mat(0xc89a3c, 0.32, 0.85), [0, 7.7, 0.78]);
      weld(gate);
      wear(gate, 0.5);
      castShadows(gate);
      g.add(gate);
    }
    if (id === "mine") {
      // rails down the middle, and timber frames over them
      for (let z = from - 1; z > to + 2; z -= 1.2) {
        const x = roadX(z);
        const turn = Math.atan2(roadX(z) - roadX(z - 1.2), 1.2);
        k.box(g, 2.3, 0.12, 0.32, k.mat(TIMBER_DARK, 0.95), [x, roadY(z) + 0.06, z], [0, turn + Math.sin(z * 9) * 0.05, 0]);
        for (const s of [-0.75, 0.75]) k.box(g, 0.1, 0.14, 1.32, k.mat(0x7a6a60, 0.5, 0.75), [x + s, roadY(z) + 0.18, z - 0.6], [0, turn, 0]);
      }
    }
    if (id !== "castle") {
      const big = new THREE.Group();
      const kb = new Kit(software);
      landmark(software, id, kb, big, this.spin);
      for (const s of this.spin) weld(s);
      weld(big);
      wear(big, id === "snow" || id === "beach" ? 0.05 : 0.4, true);
      big.position.set(m.x, groundY(m.x, m.z) - 0.5, m.z);
      big.rotation.y = m.side * -0.75;
      g.add(big);
      if (id === "snow") {
        const y = groundY(m.x, m.z);
        // (on both sides of the road and never on it: it goes on for a long way after them)
        const x = roadX(m.z);
        const far = mountains([[x - 178, y - 12, m.z - 130, 126, 132], [x - 214, y - 12, m.z - 262, 140, 158], [x + 190, y - 12, m.z - 34, 136, 146], [x - 205, y - 10, m.z + 10, 120, 108]]);
        this.group.add(far);
        this.peaks = { mesh: far, from: m.z + 520, to: m.z - 330 };
      }
    }
    const loose = [...g.children].filter((o) => (o as THREE.Mesh).isMesh);
    if (loose.length) {
      const row = new THREE.Group();
      row.add(...loose);
      weld(row);
      wear(row, id === "castle" || id === "mushrooms" ? 0.4 : 0.2);
      g.add(row);
    }
    castShadows(g);
    g.traverse((o) => (o.receiveShadow = true));
    return g;
  }

  private peaks: { mesh: THREE.Object3D; from: number; to: number } | null = null;
  /** Whether the woods and the sky are in place (they are fetched the first time). */
  get ready(): boolean {
    return this.sky.ready && (typeof document === "undefined" || this.forest.group.children.length > 0);
  }

  private readonly lasting: { mesh: THREE.Object3D; land: number }[] = [];

  /** A light in the sky, when something goes off. */
  glow(power: number): void {
    this.flash = Math.min(1.2, this.flash + power);
  }

  setWeather(kind: WeatherKind): void {
    if (kind === this.weather) return;
    this.weather = kind;
    const a = AIR[kind];
    this.air.visible = a !== null;
    if (!a) return;
    this.airMat.size = a.size;
    this.airMat.blending = a.glow ? THREE.AdditiveBlending : THREE.NormalBlending;
    const c = new THREE.Color();
    const col = this.air.geometry.attributes.color as THREE.BufferAttribute;
    for (let i = 0; i < FLAKES; i++) {
      c.set(a.color[i % a.color.length]);
      col.setXYZ(i, c.r, c.g, c.b);
    }
    col.needsUpdate = true;
  }

  /** `at`: where the traveller is. Everything that belongs to the sky comes along. */
  update(dt: number, at: THREE.Vector3): void {
    this.clock += dt;
    this.flash *= Math.exp(-4.5 * dt);
    const l = landAt(at.z - 14);
    const i = Math.floor(l);
    const a = toneAt(i);
    const b = toneAt(i + 1);
    const k = l - i;
    const c = new THREE.Color();
    const mix = (into: THREE.Color, key: "tint" | "fog" | "sun" | "sky" | "under") => into.set(a[key]).lerp(c.set(b[key]), k);
    const num = (key: "sunPower" | "skyPower" | "ambient" | "from" | "to" | "dusk" | "night" | "lights") => a[key] + (b[key] - a[key]) * k;
    const tint = mix(new THREE.Color(), "tint");
    mix(this.fog.color, "fog");
    mix(this.sun.color, "sun");
    mix(this.hemi.color, "sky");
    mix(this.hemi.groundColor, "under");
    this.fog.near = num("from");
    this.fog.far = num("to");
    this.sun.intensity = num("sunPower");
    this.hemi.intensity = num("skyPower");
    this.ambient = num("ambient");
    let [dusk, night, lights] = [num("dusk"), num("night"), num("lights")];
    const late = HOURS[this.hour % HOURS.length];
    if (late) {
      const { much, dim } = late;
      tint.lerp(c.set(late.tint), much);
      this.fog.color.lerp(c.set(late.fog), much);
      this.sun.color.lerp(c.set(late.sun), much);
      this.sun.intensity *= dim;
      this.hemi.intensity *= 0.5 + dim * 0.5;
      this.ambient *= 0.4 + dim * 0.6;
      dusk = Math.max(dusk, late.dusk);
      night = Math.max(night, late.night);
      lights = Math.max(lights, late.lights);
    }
    // Approximate diffuse sky bounce without a PMREM convolution on CPU.
    if (this.software) this.hemi.intensity += this.ambient;
    this.hemi.intensity += this.flash;
    this.sky.set({ dusk, night, lights, tint, fog: this.fog.color, time: this.clock });
    this.sun.position.copy(at).addScaledVector(this.sky.sun, 90);
    this.sun.position.z -= 16;
    this.sun.target.position.set(at.x, at.y, at.z - 16);
    this.lands.forEach((g, n) => (g.visible = at.z < BORDERS[n] + 330 && (n + 1 >= LANDS.length || at.z > BORDERS[n + 1] - 34)));
    for (const s of this.lasting) s.mesh.visible = this.lands[s.land].visible;
    if (this.peaks) this.peaks.mesh.visible = at.z < this.peaks.from && at.z > this.peaks.to;
    this.castle.group.visible = at.z < this.castle.group.position.z + 420;
    this.sea.visible = inBeach(at.z);
    for (const s of this.spin) s.rotation.z += dt * 0.35;
    this.waves.forEach((w, n) => w.offset.set(this.clock * (n ? 0.05 : 0.09), this.clock * (n ? 0.03 : 0.012)));
    if (this.software) clipGround(this.ground, at.z, this.fog.far);
    this.growth.update(this.clock, at.z, this.software);
    if (!this.software) this.forest.update(this.clock);
    this.palms?.update(this.clock);

    const air = AIR[this.weather];
    if (!air) return;
    const p = this.air.geometry.attributes.position as THREE.BufferAttribute;
    const arr = p.array as Float32Array;
    const wrap = (v: number, mid: number, span: number) => v - Math.floor((v - mid) / span + 0.5) * span;
    for (let n = 0; n < FLAKES; n++) {
      const o = n * 3;
      arr[o] = wrap(arr[o] + Math.sin(this.clock * 0.9 + n) * air.drift * dt, at.x, 50);
      arr[o + 1] = wrap(arr[o + 1] - air.fall * (0.6 + (n % 5) * 0.2) * dt, at.y + 7, 18);
      arr[o + 2] = wrap(arr[o + 2] + Math.cos(this.clock * 0.7 + n * 1.7) * air.drift * dt, at.z - 14, 50);
    }
    p.needsUpdate = true;
  }

  /** (set just before the picture is drawn: the scene's preset puts its own value back when its files arrive) */
  beforeRender(renderer: THREE.WebGLRenderer, camera: THREE.Camera): void {
    if (this.software === undefined) {
      const gl = renderer.getContext();
      const info = gl.getExtension("WEBGL_debug_renderer_info");
      this.software = !!info && /SwiftShader|llvmpipe|softpipe/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL));
      if (this.software) {
        // Keep every stone in the wall, with 20 faces instead of 320.
        for (const [wall, seed] of this.stoneWalls) {
          wall.geometry.dispose();
          wall.geometry = rock(seed, 0);
          wall.computeBoundingSphere();
        }
      }
    }
    this.sky.fetch(renderer, this.software);
    tellNature(renderer, camera, this.sky.sun);
    // Cull with the current draw camera, once per draw rather than per simulation step.
    if (this.software) {
      this.forest.update(this.clock, true, camera);
      this.growth.cullForCamera(camera);
    }
    if (this.sky.env) this.scene.environment = this.sky.env;
    this.scene.environmentIntensity = this.ambient;
    this.scene.background = null;
    this.scene.backgroundIntensity = 1;
  }

  dispose(): void {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.geometry.dispose();
      for (const q of Array.isArray(m.material) ? m.material : [m.material]) q.dispose();
    });
    this.forest.dispose();
    this.palms?.dispose();
    this.growth.dispose();
    for (const w of this.waves) w.dispose();
    this.ripple.dispose();
    this.air.geometry.dispose();
    this.airMat.dispose();
    this.sky.dispose();
  }
}
