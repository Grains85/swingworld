// Trädgårdsäventyret: the land one travels through, close to two kilometres of it. One long road winds from the
// garden's gate to the Dream Castle; the ground, the plants, the sky and the weather change with each land.
import * as THREE from "three";
import { loadArenaTexture } from "../../arena/proArenaAssets";
import { castShadows, Kit, weld } from "../../shared/figureKit";
import { makeCanvasTexture } from "../../../render/sky";
import type { WeatherKind } from "../garden/levels";
import { firstStopOf, LANDS, STOPS, type LandId } from "./story";

/** Metres of road between two stops, and from a stop to what is played at there. */
export const LEG = 17;
export const AHEAD = 23;
export const ROAD_END = -(STOPS.length * LEG + 60);
const ROAD_START = 60;

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export const stopZ = (n: number): number => -n * LEG;
export const deedZ = (n: number): number => -n * LEG - AHEAD;

export function roadX(z: number): number {
  return 20 * Math.sin(z / 112) + 11 * Math.sin(z / 63 + 1.3) - 10.6;
}

/** Which land a place belongs to, as a number that glides over from one to the next. */
export function landAt(z: number): number {
  let l = 0;
  for (let i = 1; i < LANDS.length; i++) {
    const border = BORDERS[i];
    l += smooth(border + 9, border - 9, z);
  }
  return l;
}
const BORDERS = LANDS.map((_, i) => stopZ(firstStopOf(i)) - 8);

/** Streams that cross the road, one under every bridge. */
export const STREAMS: readonly number[] = STOPS.filter((s) => s.kind === "bridge").map((s) => deedZ(s.n));

/** The road's own height, over bridges and all. */
export function roadY(z: number): number {
  // (the climbs are measured along the road, so that they are as gentle as they are long)
  const ramp = (from: number, to: number) => smooth(-from * LAND_LENGTH, -to * LAND_LENGTH, z);
  const climb = 11 * ramp(3, 4.4) - 9 * ramp(4.6, 5.8) + 4 * ramp(6.2, 7.2);
  return 2.6 * Math.sin(z / 74) + 1.0 * Math.sin(z / 37 + 2) + climb;
}

const LAND_LENGTH = 11 * LEG;

export function groundY(x: number, z: number): number {
  const d = Math.abs(x - roadX(z));
  const bumps = Math.sin(x * 0.09 + z * 0.05) * Math.cos(z * 0.075 - x * 0.03);
  const hills = d > 15 ? ((d - 15) / 95) ** 1.35 * (26 + 12 * Math.sin(z / 58 + x / 90)) : 0;
  let y = roadY(z) + hills + bumps * 1.1 * smooth(7, 20, d);
  for (const s of STREAMS) y -= 3.4 * (1 - smooth(2.6, 5.4, Math.abs(z - s + (x - roadX(s)) * 0.12))) * (1 - smooth(60, 110, d));
  return y;
}

/** Tufts of grass (in the snow: little drifts; on the beach: dry straws) along both sides of the road. */
function buildTufts(): THREE.InstancedMesh {
  const blade = new THREE.BufferGeometry();
  const p: number[] = [];
  for (let i = 0; i < 6; i++) {
    const a = i * 1.047;
    const lean = 0.16 + (i % 3) * 0.07;
    const h = 0.34 + (i % 2) * 0.16;
    const [x, z] = [Math.cos(a) * 0.05, Math.sin(a) * 0.05];
    p.push(x - Math.sin(a) * 0.045, 0, z + Math.cos(a) * 0.045, x + Math.sin(a) * 0.045, 0, z - Math.cos(a) * 0.045, x + Math.cos(a) * lean, h, z + Math.sin(a) * lean);
  }
  // (each blade is there once for either side: lit alike from both)
  for (let i = 0, n = p.length; i < n; i += 9) p.push(...p.slice(i, i + 3), ...p.slice(i + 6, i + 9), ...p.slice(i + 3, i + 6));
  blade.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
  blade.setAttribute("normal", new THREE.Float32BufferAttribute(p.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  const places: [number, number, number][] = [];
  let seed = 4711;
  const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let z = 22; z > ROAD_END + 70; z -= 0.42) {
    const x = roadX(z) + (r() < 0.5 ? -1 : 1) * (4.0 + r() ** 1.6 * 10);
    if (STREAMS.every((s) => Math.abs(z - s) > 7)) places.push([x, z, 0.7 + r() * 0.9]);
  }
  const mesh = new THREE.InstancedMesh(blade, new THREE.MeshStandardMaterial({ roughness: 0.95 }), places.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const c = new THREE.Color();
  const other = new THREE.Color();
  places.forEach(([x, z, s], i) => {
    m.compose(new THREE.Vector3(x, groundY(x, z) - 0.02, z), q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), i * 2.4), new THREE.Vector3(s, s, s));
    mesh.setMatrixAt(i, m);
    blendTone(z, i % 2 ? "grass" : "dry", c, other);
    mesh.setColorAt(i, c.multiplyScalar(0.82 + (i % 5) * 0.08));
  });
  mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  return mesh;
}

type Tone = { grass: number; dry: number; road: number; top: number; low: number; fog: number; sun: number; sunPower: number; sky: number; under: number; skyPower: number; ambient: number; stars: number };

const TONES: Record<LandId, Tone> = {
  garden: { grass: 0x62b63e, dry: 0x8ed055, road: 0xe6cf9e, top: 0x2f8fe8, low: 0xbfe9ff, fog: 0xc6ebf6, sun: 0xfff0cc, sunPower: 2.1, sky: 0xdff5ff, under: 0x5a9a3a, skyPower: 1.15, ambient: 0.55, stars: 0 },
  pumpkins: { grass: 0xa8a53c, dry: 0xd8a83e, road: 0xd9ae74, top: 0x4a86cf, low: 0xffdba0, fog: 0xffdfae, sun: 0xffc878, sunPower: 2.3, sky: 0xffeccc, under: 0xa8742e, skyPower: 1.0, ambient: 0.5, stars: 0 },
  mill: { grass: 0x4fb458, dry: 0x8fd86a, road: 0xe2d2aa, top: 0x3f9fe6, low: 0xd8f2ff, fog: 0xd0eef2, sun: 0xfff6dc, sunPower: 2.1, sky: 0xe2f6ff, under: 0x4f9a4a, skyPower: 1.15, ambient: 0.55, stars: 0 },
  mushrooms: { grass: 0x2f7f62, dry: 0x4a9a78, road: 0xb79ac0, top: 0x1d3f6e, low: 0x5fb4a8, fog: 0x4f9a9a, sun: 0xc8fff0, sunPower: 1.3, sky: 0x9fe8e0, under: 0x3a3f7a, skyPower: 1.05, ambient: 0.42, stars: 0.35 },
  snow: { grass: 0xe6f1fa, dry: 0xffffff, road: 0xc8d8ea, top: 0x4f8fd8, low: 0xe8f4ff, fog: 0xdcebf8, sun: 0xfff4e4, sunPower: 1.7, sky: 0xd6eaff, under: 0x8fb0d8, skyPower: 0.95, ambient: 0.42, stars: 0 },
  beach: { grass: 0xecd29a, dry: 0xf7e4b4, road: 0xd8b678, top: 0x1f8fe0, low: 0xb8f0f4, fog: 0xc4eef2, sun: 0xfff2d0, sunPower: 2.0, sky: 0xd8f6ff, under: 0xd8b070, skyPower: 1.0, ambient: 0.48, stars: 0 },
  mine: { grass: 0x7a5a4c, dry: 0x94705a, road: 0xc09a78, top: 0x2b2350, low: 0xd8785a, fog: 0x8a5a68, sun: 0xffb080, sunPower: 1.5, sky: 0xd8a8c8, under: 0x5a3f58, skyPower: 1.05, ambient: 0.42, stars: 0.3 },
  castle: { grass: 0x4f62b0, dry: 0x7486d0, road: 0xd8d0f0, top: 0x0c1246, low: 0x5a5ac0, fog: 0x4a50a8, sun: 0xc0d0ff, sunPower: 1.35, sky: 0x9aa8ff, under: 0x4a3f90, skyPower: 1.25, ambient: 0.45, stars: 1 },
};
const toneAt = (i: number): Tone => TONES[LANDS[Math.min(LANDS.length - 1, Math.max(0, i))].id];

const OFFSETS = [0, 1.8, 3.6, 5.6, 8, 11, 15, 20, 27, 36, 48, 64, 88, 120, 165];
const COLUMNS = [...OFFSETS.slice(1).reverse().map((v) => -v), ...OFFSETS];

function strip(columns: readonly number[], step: number, paint: (z: number, off: number, x: number, c: THREE.Color) => number, lift: number, skip: (z: number) => boolean, alpha: boolean): THREE.BufferGeometry {
  const rows = Math.round((ROAD_START - ROAD_END) / step);
  const w = columns.length;
  const pos = new Float32Array((rows + 1) * w * 3);
  const uv = new Float32Array((rows + 1) * w * 2);
  const size = alpha ? 4 : 3;
  const col = new Float32Array((rows + 1) * w * size);
  const index: number[] = [];
  const c = new THREE.Color();
  for (let r = 0; r <= rows; r++) {
    const z = ROAD_START - r * step;
    for (let i = 0; i < w; i++) {
      const at = r * w + i;
      const x = roadX(z) + columns[i];
      pos.set([x, (lift ? roadY(z) : groundY(x, z)) + lift, z], at * 3);
      uv.set([x / 9, z / 9], at * 2);
      const a = paint(z, columns[i], x, c);
      col.set(alpha ? [c.r, c.g, c.b, a] : [c.r, c.g, c.b], at * size);
      if (r < rows && i < w - 1 && !skip(z)) index.push(at, at + 1, at + w, at + 1, at + w + 1, at + w);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  g.setAttribute("color", new THREE.BufferAttribute(col, size));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

function blendTone(z: number, key: "grass" | "dry" | "road", c: THREE.Color, other: THREE.Color): void {
  const l = landAt(z);
  const i = Math.floor(l);
  c.set(toneAt(i)[key]).lerp(other.set(toneAt(i + 1)[key]), l - i);
}

// ---------------------------------------------------------------------------------------------- what grows and stands there

type Rand = () => number;
type Prop = (k: Kit, g: THREE.Group, x: number, y: number, z: number, s: number, r: Rand) => void;

const tree = (crown: readonly number[], trunk = 0x8a6242): Prop => (k, g, x, y, z, s, r) => {
  k.tube(g, 0.26 * s, 0.42 * s, 3.4 * s, k.mat(trunk, 0.95), [x, y + 1.6 * s, z], [0, 0, 0], 8);
  const m = k.mat(crown[Math.floor(r() * crown.length)], 0.95);
  for (const [dx, dy, dz, q] of [[0, 4.4, 0, 1.9], [1.1, 3.6, 0.5, 1.3], [-1.1, 3.8, -0.3, 1.35], [0.2, 3.5, -1.1, 1.2]]) k.add(g, new THREE.IcosahedronGeometry(q * s, 1), m, [x + dx * s, y + dy * s, z + dz * s]);
};
const pine = (snow: boolean): Prop => (k, g, x, y, z, s) => {
  k.tube(g, 0.2 * s, 0.32 * s, 1.4 * s, k.mat(0x6a4a36, 0.95), [x, y + 0.6 * s, z], [0, 0, 0], 7);
  for (let i = 0; i < 3; i++) {
    k.add(g, new THREE.ConeGeometry((1.7 - i * 0.42) * s, 1.9 * s, 9), k.mat(snow ? 0x3f7f78 : 0x2f7f4a, 0.95), [x, y + (1.9 + i * 1.15) * s, z]);
    if (snow) k.add(g, new THREE.ConeGeometry((1.25 - i * 0.34) * s, 1.15 * s, 9), k.mat(0xffffff, 0.9), [x, y + (2.32 + i * 1.15) * s, z]);
  }
};
const flower: Prop = (k, g, x, y, z, s, r) => {
  const h = (1.6 + r() * 1.8) * s;
  k.tube(g, 0.07 * s, 0.09 * s, h, k.mat(0x3f9a3a, 0.85), [x, y + h / 2, z], [0, 0, 0], 6);
  const c = [0xff5a8a, 0xffd23f, 0xff8a3c, 0xa86bff, 0xffffff][Math.floor(r() * 5)];
  for (let i = 0; i < 7; i++) k.ball(g, 0.27 * s, k.mat(c, 0.7), [x + Math.cos(i * 0.9) * 0.34 * s, y + h + Math.sin(i * 0.9) * 0.34 * s, z], [1, 1, 0.45]);
  k.ball(g, 0.25 * s, k.mat(0x8a5a2a, 0.9), [x, y + h, z + 0.08 * s], [1, 1, 0.6]);
};
const bush = (c: number, berry: number): Prop => (k, g, x, y, z, s) => {
  for (const [dx, dz, q] of [[0, 0, 1], [0.9, 0.2, 0.75], [-0.85, 0.1, 0.8]]) k.add(g, new THREE.IcosahedronGeometry(q * s, 1), k.mat(c, 0.95), [x + dx * s, y + 0.5 * s, z + dz * s]);
  for (let i = 0; i < 6; i++) k.ball(g, 0.13 * s, k.mat(berry, 0.6), [x + Math.cos(i * 2.4) * 0.9 * s, y + (0.7 + (i % 3) * 0.25) * s, z + 0.8 * s]);
};
const pumpkin: Prop = (k, g, x, y, z, s) => {
  for (let i = 0; i < 6; i++) k.ball(g, 0.55 * s, k.mat(i % 2 ? 0xf08a24 : 0xe07818, 0.6), [x + Math.cos(i * 1.047) * 0.42 * s, y + 0.6 * s, z + Math.sin(i * 1.047) * 0.42 * s], [1, 1.1, 1]);
  k.tube(g, 0.09 * s, 0.14 * s, 0.45 * s, k.mat(0x5a7a2e, 0.9), [x, y + 1.3 * s, z], [0, 0, 0.25], 7);
};
const corn: Prop = (k, g, x, y, z, s) => {
  for (let i = 0; i < 4; i++) {
    const px = x + (i - 1.5) * 0.9 * s;
    k.tube(g, 0.06 * s, 0.09 * s, 2.8 * s, k.mat(0x8aa03a, 0.9), [px, y + 1.4 * s, z], [0, 0, 0], 6);
    k.ball(g, 0.16 * s, k.mat(0xffce3a, 0.6), [px, y + 1.9 * s, z + 0.12 * s], [1, 2.2, 1]);
    for (const e of [-1, 1]) k.ball(g, 0.5 * s, k.mat(0x9fb04a, 0.9), [px + e * 0.32 * s, y + 1.4 * s, z], [1, 0.14, 0.3], [0, 0, e * 0.8]);
  }
};
const hay: Prop = (k, g, x, y, z, s, r) => {
  k.tube(g, 1.1 * s, 1.1 * s, 1.5 * s, k.mat(0xe8c050, 1), [x, y + 1.05 * s, z], [Math.PI / 2, r() * 1.5, 0], 20);
};
const reeds: Prop = (k, g, x, y, z, s) => {
  for (let i = 0; i < 6; i++) {
    const a = i * 2.4;
    const h = (1.4 + (i % 3) * 0.4) * s;
    k.tube(g, 0.03 * s, 0.05 * s, h, k.mat(0x6fa84a, 0.9), [x + Math.cos(a) * 0.5 * s, y + h / 2, z + Math.sin(a) * 0.5 * s], [0, 0, 0], 5);
    k.ball(g, 0.1 * s, k.mat(0x7a4a2a, 0.9), [x + Math.cos(a) * 0.5 * s, y + h, z + Math.sin(a) * 0.5 * s], [1, 2.6, 1]);
  }
};
const toadstool: Prop = (k, g, x, y, z, s, r) => {
  const h = (2.2 + r() * 3.4) * s;
  const c = [0xe8505a, 0xff9a4a, 0x8f6bff, 0x3fc8d8][Math.floor(r() * 4)];
  k.tube(g, 0.34 * s, 0.55 * s, h, k.mat(0xfff0dc, 0.8), [x, y + h / 2, z], [0, 0, 0], 12);
  k.add(g, new THREE.SphereGeometry(1.75 * s, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), k.mat(c, 0.45, 0, 0.28), [x, y + h - 0.1, z], [1, 0.72, 1]);
  for (let i = 0; i < 6; i++) k.ball(g, 0.24 * s, k.mat(0xffffff, 0.7, 0, 0.3), [x + Math.cos(i * 1.05) * 1.18 * s, y + h + 0.72 * s, z + Math.sin(i * 1.05) * 1.18 * s], [1, 0.6, 1]);
};
const fern: Prop = (k, g, x, y, z, s) => {
  for (let i = 0; i < 7; i++) k.ball(g, 1.1 * s, k.mat(i % 2 ? 0x3fae7a : 0x5fd08a, 0.8), [x + Math.cos(i * 0.9) * 0.8 * s, y + 0.55 * s, z + Math.sin(i * 0.9) * 0.8 * s], [0.26, 0.1, 1], [-0.6, Math.PI / 2 - i * 0.9, 0]);
};
const drift: Prop = (k, g, x, y, z, s) => {
  k.ball(g, 1.6 * s, k.mat(0xffffff, 0.95), [x, y, z], [1.3, 0.6, 1]);
  k.ball(g, 1.1 * s, k.mat(0xf2f8ff, 0.95), [x + 1.4 * s, y, z + 0.4 * s], [1.2, 0.55, 1]);
};
const ice: Prop = (k, g, x, y, z, s) => {
  for (const [dx, h, t] of [[0, 3, 0.1], [0.8, 2, -0.3], [-0.8, 1.8, 0.35]]) k.add(g, new THREE.ConeGeometry(0.5 * s, h * s, 6), k.mat(0x9fe4ff, 0.08, 0.1, 0.22), [x + dx * s, y + h * 0.45 * s, z], 1, [0, 0, t]);
};
const palm: Prop = (k, g, x, y, z, s) => {
  for (let i = 0; i < 6; i++) k.tube(g, 0.17 * s, 0.22 * s, 0.95 * s, k.mat(0xa87a4a, 0.95), [x + i * i * 0.05 * s, y + (0.45 + i * 0.88) * s, z], [0, 0, -0.1 * i * 0.5], 8);
  const tx = x + 1.5 * s;
  const ty = y + 5.4 * s;
  for (let i = 0; i < 8; i++) for (const [out, down] of [[0.9, 0.05], [2.0, 0.6]]) k.ball(g, 0.95 * s, k.mat(i % 2 ? 0x4fb04a : 0x3a9a4a, 0.85), [tx + Math.cos(i * 0.785) * out * s, ty - down * s, z + Math.sin(i * 0.785) * out * s], [1, 0.07, 0.34], [0, -i * 0.785, 0]);
};
const parasol: Prop = (k, g, x, y, z, s, r) => {
  const c = [0xff5a5a, 0x2fa8c8, 0xffc83a][Math.floor(r() * 3)];
  k.tube(g, 0.06 * s, 0.06 * s, 2.7 * s, k.mat(0xffffff, 0.5), [x, y + 1.35 * s, z], [0, 0, 0], 8);
  for (let i = 0; i < 8; i++) k.add(g, new THREE.ConeGeometry(1.6 * s, 0.85 * s, 3, 1, false, (i * Math.PI) / 4, Math.PI / 4), k.mat(i % 2 ? 0xffffff : c, 0.7), [x, y + 2.8 * s, z]);
  k.box(g, 0.95 * s, 0.07, 2.1 * s, k.mat(c, 0.9), [x + 1.5 * s, y + 0.12, z]);
};
const sandcastle: Prop = (k, g, x, y, z, s) => {
  const m = k.mat(0xe0b870, 1);
  k.box(g, 2.2 * s, 1.0 * s, 2.2 * s, m, [x, y + 0.5 * s, z]);
  for (const a of [-1, 1]) for (const b of [-1, 1]) {
    k.tube(g, 0.38 * s, 0.45 * s, 1.7 * s, m, [x + a * 1.1 * s, y + 0.85 * s, z + b * 1.1 * s], [0, 0, 0], 12);
    k.add(g, new THREE.ConeGeometry(0.45 * s, 0.7 * s, 12), m, [x + a * 1.1 * s, y + 2.0 * s, z + b * 1.1 * s]);
  }
  k.box(g, 0.5 * s, 0.3 * s, 0.04, k.mat(0xff5a5a, 0.8), [x + 1.35 * s, y + 2.6 * s, z + 1.1 * s]);
};
const heap: Prop = (k, g, x, y, z, s, r) => {
  k.add(g, new THREE.ConeGeometry(1.7 * s, 1.5 * s, 11), k.mat(0x5f4334, 1), [x, y + 0.7 * s, z]);
  if (r() > 0.55) {
    // a mole looks up to see who is making all this noise
    k.ball(g, 0.5 * s, k.mat(0x6a5262, 0.9), [x, y + 1.6 * s, z], [1, 1.1, 1]);
    k.ball(g, 0.16 * s, k.mat(0xf09aa8, 0.6), [x, y + 1.65 * s, z + 0.5 * s]);
    for (const e of [-1, 1]) k.ball(g, 0.07 * s, k.mat(0x1a1218, 0.2), [x + e * 0.2 * s, y + 1.88 * s, z + 0.4 * s]);
    k.add(g, new THREE.SphereGeometry(0.5 * s, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), k.mat(0xffc23a, 0.4), [x, y + 1.9 * s, z], [1.05, 0.8, 1.05]);
  }
};
const crystal: Prop = (k, g, x, y, z, s, r) => {
  const c = [0xff7ad9, 0x6fe0ff, 0xffb84a, 0x9a86ff][Math.floor(r() * 4)];
  for (const [dx, h, t] of [[0, 2.8, 0.05], [0.7, 1.9, -0.4], [-0.7, 1.7, 0.4], [0.2, 1.4, 0.2]]) k.add(g, new THREE.CylinderGeometry(0.02, 0.45 * s, h * s, 6), k.mat(c, 0.12, 0.1, 0.45), [x + dx * s, y + h * 0.42 * s, z], 1, [0.1, 0, t]);
};
const lantern: Prop = (k, g, x, y, z, s) => {
  k.tube(g, 0.09 * s, 0.13 * s, 2.7 * s, k.mat(0x5a4436, 0.9), [x, y + 1.35 * s, z], [0, 0, 0], 7);
  k.box(g, 0.95 * s, 0.11 * s, 0.11 * s, k.mat(0x5a4436, 0.9), [x + 0.38 * s, y + 2.65 * s, z]);
  k.ball(g, 0.27 * s, k.mat(0xffd27a, 0.4, 0, 1.5), [x + 0.75 * s, y + 2.28 * s, z]);
};
const pillow: Prop = (k, g, x, y, z, s, r) => {
  for (let i = 0; i < 3; i++) k.ball(g, 1.1 * s, k.mat([0xffc4de, 0xc8d4ff, 0xfff2cc, 0xd0f4e4][Math.floor(r() * 4)], 0.95), [x + (r() - 0.5) * 0.7 * s, y + (0.42 + i * 0.72) * s, z], [1.25, 0.42, 0.95], [0, r() * 3, (r() - 0.5) * 0.2]);
};
const moonlamp: Prop = (k, g, x, y, z, s, r) => {
  k.tube(g, 0.08 * s, 0.12 * s, 3.4 * s, k.mat(0xe8e2ff, 0.5), [x, y + 1.7 * s, z], [0, 0, 0], 8);
  k.ball(g, 0.62 * s, k.mat(r() > 0.5 ? 0xffeeb0 : 0xffc4ea, 0.4, 0, 1.0), [x, y + 3.7 * s, z]);
};
const cloudbush: Prop = (k, g, x, y, z, s) => {
  for (const [dx, dy, q] of [[0, 0.7, 1.2], [1.2, 0.5, 0.85], [-1.2, 0.5, 0.9]]) k.ball(g, q * s, k.mat(0xe6e4ff, 0.95, 0, 0.1), [x + dx * s, y + dy * s, z]);
};

/** What each land is planted with: near the road, and up on the slopes. */
const PLANTS: Record<LandId, { near: readonly Prop[]; far: readonly Prop[] }> = {
  garden: { near: [flower, flower, bush(0x3f9a3a, 0xff5a6a), flower], far: [tree([0x4fa83e, 0x6fc04a, 0x3f9048]), tree([0x5fb045, 0x4a9a3e])] },
  pumpkins: { near: [pumpkin, pumpkin, corn, hay, pumpkin], far: [tree([0xe88a2a, 0xd8602a, 0xe8b03a], 0x6a4a36), corn, hay] },
  mill: { near: [reeds, flower, bush(0x4fae5a, 0xffffff), reeds], far: [tree([0x6fc86a, 0xffb4d0, 0x58b060]), tree([0xffc4dc, 0x6fc86a])] },
  mushrooms: { near: [toadstool, fern, fern, toadstool], far: [toadstool, toadstool, pine(false)] },
  snow: { near: [drift, ice, drift, pine(true)], far: [pine(true), pine(true), drift] },
  beach: { near: [parasol, sandcastle, palm, bush(0x8ac05a, 0xff8a5a)], far: [palm, palm, bush(0x7ab85a, 0xffd23f)] },
  mine: { near: [heap, crystal, lantern, heap], far: [heap, crystal, crystal] },
  castle: { near: [pillow, moonlamp, cloudbush, pillow], far: [cloudbush, moonlamp, cloudbush, pillow] },
};

/** The one big thing each land has beside the road. Returns what turns, if anything does. */
function landmark(id: LandId, k: Kit, g: THREE.Group, spin: THREE.Object3D[]): void {
  const white = k.mat(0xfff8ea, 0.85);
  if (id === "garden") {
    // the garden's own house, with a door the size of a giant's
    k.box(g, 13, 7, 9, white, [0, 3.5, 0]);
    for (const s of [-1, 1]) k.box(g, 8.6, 0.5, 11, k.mat(0xd8553f, 0.8), [s * 3.6, 8.9, 0], [0, 0, -s * 0.62]);
    k.add(g, new THREE.CylinderGeometry(4.75, 4.75, 9, 3, 1), white, [0, 7.8, 0], [1, 1, 0.55], [Math.PI / 2, Math.PI, 0]);
    k.box(g, 2.2, 3.8, 0.3, k.mat(0x2f8f9a, 0.6), [0, 1.9, 4.6]);
    for (const s of [-1, 1]) {
      k.box(g, 2.2, 2.0, 0.25, k.mat(0x9fdcff, 0.1), [s * 4, 4, 4.55]);
      k.box(g, 2.6, 0.5, 0.7, k.mat(0x8a5a34, 0.9), [s * 4, 2.6, 4.8]);
      for (let i = 0; i < 5; i++) k.ball(g, 0.3, k.mat([0xff5a8a, 0xffd23f, 0xffffff][i % 3], 0.7), [s * 4 - 1 + i * 0.5, 3.05, 4.95]);
    }
    k.box(g, 1.1, 3, 1.1, k.mat(0xb8654a, 0.9), [3.6, 10.4, -1.5]);
  } else if (id === "pumpkins") {
    k.box(g, 12, 6.5, 9, k.mat(0xc8402e, 0.85), [0, 3.25, 0]);
    for (const s of [-1, 1]) k.box(g, 7.6, 0.5, 10.4, k.mat(0x5a4a54, 0.8), [s * 3.3, 8.0, 0], [0, 0, -s * 0.55]);
    k.add(g, new THREE.CylinderGeometry(4.3, 4.3, 8.9, 3, 1), k.mat(0xc8402e, 0.85), [0, 7.1, 0], [1, 1, 0.55], [Math.PI / 2, Math.PI, 0]);
    k.box(g, 4.4, 4.6, 0.25, white, [0, 2.3, 4.5]);
    for (const s of [-1, 1]) k.box(g, 0.4, 6, 0.15, k.mat(0xc8402e, 0.85), [0, 2.3, 4.66], [0, 0, s * 0.76]);
  } else if (id === "mill") {
    k.tube(g, 2.6, 4.0, 11, white, [0, 5.5, 0], [0, 0, 0], 20);
    k.add(g, new THREE.SphereGeometry(2.75, 22, 10, 0, Math.PI * 2, 0, Math.PI / 2), k.mat(0x2f6fb0, 0.6), [0, 11, 0], [1, 0.95, 1]);
    k.box(g, 1.8, 3.2, 0.4, k.mat(0x8a5a34, 0.8), [0, 1.6, 3.8]);
    const sails = new THREE.Group();
    sails.position.set(0, 10.6, 3.2);
    k.ball(sails, 0.55, k.mat(0xffc23a, 0.5), [0, 0, 0]);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      k.box(sails, 0.24, 6.6, 0.18, k.mat(0x8a5a34, 0.8), [Math.sin(a) * 3.4, Math.cos(a) * 3.4, 0], [0, 0, -a]);
      k.box(sails, 1.5, 5, 0.08, k.mat(i % 2 ? 0xffffff : 0xff7a6a, 0.9), [Math.sin(a) * 4 + Math.cos(a) * 0.8, Math.cos(a) * 4 - Math.sin(a) * 0.8, 0], [0, 0, -a]);
    }
    g.add(sails);
    spin.push(sails);
  } else if (id === "mushrooms") {
    toadstool(k, g, 0, 0, 0, 3.4, () => 0.1);
    k.box(g, 1.6, 2.6, 0.5, k.mat(0x8a5a34, 0.8), [0, 1.3, 1.7]);
    for (const s of [-1, 1]) k.ball(g, 0.6, k.mat(0xffe08a, 0.3, 0, 1.1), [s * 0.95, 4.2, 1.45], [1, 1.2, 0.4]);
  } else if (id === "snow") {
    for (const [x, h, r] of [[0, 34, 20], [22, 25, 16], [-20, 28, 17]]) {
      k.add(g, new THREE.ConeGeometry(r, h, 9), k.mat(0x7a93b8, 0.95), [x, h / 2 - 3, -16]);
      k.add(g, new THREE.ConeGeometry(r * 0.52, h * 0.52, 9), k.mat(0xffffff, 0.9), [x, h * 0.74 - 2.6, -16]);
    }
  } else if (id === "beach") {
    // a lighthouse, and a boat drawn up beside it
    for (let i = 0; i < 6; i++) k.tube(g, 1.9 - i * 0.16, 2.06 - i * 0.16, 2.2, i % 2 ? white : k.mat(0xe84a3f, 0.7), [0, 1.1 + i * 2.2, 0], [0, 0, 0], 22);
    k.tube(g, 1.7, 1.7, 0.4, k.mat(0x35506a, 0.6), [0, 13.4, 0], [0, 0, 0], 22);
    k.tube(g, 0.95, 0.95, 1.6, k.mat(0xfff2a8, 0.2, 0, 1.2), [0, 14.4, 0], [0, 0, 0], 16);
    k.add(g, new THREE.ConeGeometry(1.4, 1.2, 20), k.mat(0xe84a3f, 0.7), [0, 15.8, 0]);
    k.ball(g, 2, k.mat(0x2fa8c8, 0.6), [7, 0.8, 2], [0.75, 0.45, 1.7]);
    k.box(g, 0.14, 4.6, 0.14, k.mat(0x8a5a34, 0.8), [7, 3, 2]);
    k.add(g, new THREE.ConeGeometry(1.7, 3.6, 3), white, [7.5, 3.6, 2], [1, 1, 0.08]);
  } else if (id === "mine") {
    k.add(g, new THREE.DodecahedronGeometry(9, 1), k.mat(0x6a4a44, 1), [0, 2, -4], [1.4, 0.95, 1]);
    k.ball(g, 3.6, k.mat(0x1c1220, 1), [0, 1.8, 3.6], [1, 1.15, 0.7]);
    for (const s of [-1, 1]) k.box(g, 0.7, 6.4, 0.7, k.mat(0x9a6a3c, 0.9), [s * 3.3, 3.2, 5.6]);
    k.box(g, 8.2, 0.8, 0.9, k.mat(0x9a6a3c, 0.9), [0, 6.5, 5.6]);
    for (const s of [-1, 1]) crystal(k, g, s * 5.6, 0, 5.5, 1.6, () => (s > 0 ? 0.1 : 0.6));
  }
}

/** The Dream Castle: a four-poster bed as big as a town, with the clock hung up between its posts. */
export function buildCastle(): { group: THREE.Group; clock: THREE.Group } {
  const k = new Kit();
  const g = new THREE.Group();
  const wood = k.mat(0xb07a4c, 0.7);
  const gold = k.mat(0xffc84a, 0.3, 0.7);
  k.box(g, 40, 7, 30, wood, [0, 3.5, -16]);
  k.ball(g, 1, k.mat(0xfff6ff, 0.95), [0, 7.6, -16], [19, 2.6, 14.5]);
  k.ball(g, 1, k.mat(0x7f8ff0, 0.9), [0, 7.9, -12], [19.6, 3.2, 11.5]);
  for (let i = 0; i < 9; i++) k.ball(g, 0.8, k.mat(0xffe08a, 0.6, 0, 0.35), [-15 + ((i * 7.3) % 30), 10.4, -6 + ((i * 3.7) % 5)], [1, 0.4, 1]);
  for (const s of [-1, 1]) k.ball(g, 1, k.mat(s > 0 ? 0xffc4de : 0xc8d4ff, 0.95), [s * 9, 12, -26], [8, 3.6, 3.2], [-0.35, 0, s * 0.08]);
  for (const x of [-20, 20]) for (const z of [-1.4, -30.6]) {
    k.tube(g, 1.7, 1.9, 27, wood, [x, 13.5, z], [0, 0, 0], 22);
    for (const y of [6, 13, 20]) k.add(g, new THREE.TorusGeometry(1.95, 0.4, 10, 26), gold, [x, y, z], 1, [Math.PI / 2, 0, 0]);
    k.add(g, new THREE.ConeGeometry(3, 6, 22), k.mat(0xd85a9a, 0.7), [x, 30, z]);
    k.ball(g, 0.9, gold, [x, 33.4, z]);
  }
  k.box(g, 44, 1.6, 33, k.mat(0x5a6ae0, 0.8), [0, 26.6, -16]);
  for (let i = 0; i < 15; i++) k.ball(g, 1.5, k.mat(i % 2 ? 0x7f8ff0 : 0xffffff, 0.9), [-20.5 + i * 2.93, 25.6, 0.5], [1, 0.95, 0.5]);
  k.box(g, 7, 6.4, 1, k.mat(0x3a2a5a, 0.9), [0, 3.2, -0.6]);
  k.ball(g, 3.5, k.mat(0x3a2a5a, 0.9), [0, 6.2, -0.5], [1, 0.55, 0.16]);
  weld(g);
  // the clock itself hangs from the canopy, two bells and a hammer on its head
  const clock = new THREE.Group();
  clock.position.set(0, 16.4, 1.4);
  k.tube(clock, 5.0, 5.0, 2.4, k.mat(0xe8483f, 0.35, 0.2), [0, 0, 0], [Math.PI / 2, 0, 0], 40);
  k.tube(clock, 4.3, 4.3, 0.2, k.mat(0xfffbea, 0.5, 0, 0.18), [0, 0, 1.25], [Math.PI / 2, 0, 0], 40);
  for (let i = 0; i < 12; i++) k.box(clock, 0.28, i % 3 ? 0.5 : 0.95, 0.12, k.mat(0x2a2440, 0.6), [Math.sin(i * 0.5236) * 3.6, Math.cos(i * 0.5236) * 3.6, 1.42], [0, 0, -i * 0.5236]);
  k.box(clock, 0.34, 2.9, 0.14, k.mat(0x2a2440, 0.6), [0.55, 1.2, 1.5], [0, 0, -0.42]);
  k.box(clock, 0.4, 2.0, 0.14, k.mat(0x2a2440, 0.6), [-0.7, 0.55, 1.5], [0, 0, 0.9]);
  for (const s of [-1, 1]) {
    k.add(clock, new THREE.SphereGeometry(1.75, 22, 12, 0, Math.PI * 2, 0, Math.PI / 2), gold, [s * 3.1, 5.0, 0], 1, [0, 0, -s * 0.5]);
    k.ball(clock, 0.36, gold, [s * 4.0, 6.7, 0]);
    k.tube(clock, 0.35, 0.5, 1.8, gold, [s * 2.8, -5.2, 0], [0, 0, s * 0.4], 12);
    k.ball(clock, 0.52, k.mat(0x2a2440, 0.3), [s * 1.4, 1.3, 1.45], [1, 1.2, 0.4]);
  }
  k.tube(clock, 0.16, 0.16, 1.7, gold, [0, 6, 0], [0, 0, 0], 8);
  k.ball(clock, 0.55, gold, [0, 6.8, 0]);
  weld(clock);
  castShadows(g);
  castShadows(clock);
  g.add(clock);
  return { group: g, clock };
}

/** What the second and the third journey do to the light. */
const HOURS = [
  null,
  { top: 0x6a4a9a, low: 0xffa86a, sun: 0xff9a5a, sky: 0xffd0c0, dim: 0.9, stars: 0.15 },
  { top: 0x0a1440, low: 0x3f5aa8, sun: 0xb8ccff, sky: 0xa8b8ff, dim: 0.72, stars: 1 },
];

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

export class JourneyWorld {
  readonly group = new THREE.Group();
  readonly castle: { group: THREE.Group; clock: THREE.Group };
  readonly sun = new THREE.DirectionalLight(0xffffff, 2);
  private readonly hemi = new THREE.HemisphereLight(0xffffff, 0x4a8a3a, 1);
  private readonly fog = new THREE.Fog(0xc6ebf6, 70, 400);
  private readonly sky: THREE.Mesh;
  private readonly skyMat: THREE.ShaderMaterial;
  private readonly clouds = new THREE.Group();
  private readonly lands: THREE.Group[] = [];
  private readonly spin: THREE.Object3D[] = [];
  private readonly water: THREE.Mesh[] = [];
  private readonly air: THREE.Points;
  private readonly airMat: THREE.PointsMaterial;
  private weather: WeatherKind = "none";
  private flash = 0;
  private clock = 0;
  private ambient = 0.5;
  /** 0: by day. 1: at sunset. 2: by moonlight. (Each journey at its own time of day.) */
  hour = 0;
  private readonly scene: THREE.Scene;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    const other = new THREE.Color();
    const dry = new THREE.Color();
    const lawn = loadArenaTexture("/assets/arenas/garden-lawn-pro.webp", { repeatX: 1, repeatY: 1 });
    const ground = new THREE.Mesh(
      strip(COLUMNS, 1.25, (z, _off, x, c) => {
        blendTone(z, "grass", c, other);
        blendTone(z, "dry", dry, other);
        c.lerp(dry, 0.5 + 0.5 * Math.sin(x * 0.13 + Math.sin(z * 0.08) * 2) * Math.cos(z * 0.11));
        const wet = STREAMS.reduce((w, s) => Math.max(w, 1 - smooth(3, 6, Math.abs(z - s + (x - roadX(s)) * 0.12))), 0);
        c.lerp(other.set(0xc8a878), wet * 0.8);
        return 1;
      }, 0, () => false, false),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, bumpMap: lawn, bumpScale: 1.4 }),
    );
    ground.receiveShadow = true;
    const inStream = (z: number) => STREAMS.some((s) => z < s + 4.6 && z > s - 3);
    const road = new THREE.Mesh(
      strip([-3.9, -3.2, -1.2, 1.2, 3.2, 3.9], 1.25, (z, off, _x, c) => {
        blendTone(z, "road", c, other);
        c.multiplyScalar(0.94 + 0.06 * Math.sin(z * 1.7 + off * 2.1));
        return Math.abs(off) > 3.5 ? 0 : 1;
      }, 0.09, inStream, true),
      new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, roughness: 0.96, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
    );
    road.receiveShadow = true;
    this.group.add(ground, road);

    const waterMat = new THREE.MeshPhysicalMaterial({ color: 0x3fb8e0, roughness: 0.06, clearcoat: 1, transparent: true, opacity: 0.85 });
    for (const s of STREAMS) {
      const w = new THREE.Mesh(new THREE.PlaneGeometry(190, 9), waterMat);
      w.rotation.set(-Math.PI / 2, 0, 0.119);
      w.position.set(roadX(s), roadY(s) - 1.7, s);
      this.group.add(w);
      this.water.push(w);
    }

    this.group.add(buildTufts());
    LANDS.forEach((_, i) => {
      const g = this.plant(i);
      this.lands.push(g);
      this.group.add(g);
    });
    this.castle = buildCastle();
    const end = deedZ(STOPS.length - 1) - 9;
    this.castle.group.position.set(roadX(end), roadY(end), end);
    this.group.add(this.castle.group);

    this.skyMat = new THREE.ShaderMaterial({
      uniforms: { uTop: { value: new THREE.Color() }, uLow: { value: new THREE.Color() }, uStars: { value: 0 }, uSun: { value: new THREE.Vector3(0.45, 0.42, -0.79).normalize() }, uTime: { value: 0 } },
      vertexShader: "varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: `
        varying vec3 vDir; uniform vec3 uTop, uLow, uSun; uniform float uStars, uTime;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        void main(){
          vec3 d = normalize(vDir);
          vec3 c = mix(uLow, uTop, smoothstep(0.0, 0.34, d.y));
          float s = max(0.0, dot(d, uSun));
          c += vec3(1.0, 0.93, 0.75) * (smoothstep(0.9965, 0.998, s) * 1.6 + pow(s, 26.0) * 0.28);
          vec2 cell = vec2(atan(d.x, -d.z) * 40.0, d.y * 52.0);
          vec2 id = floor(cell);
          float seed = hash(id);
          float star = step(0.7, seed) * smoothstep(0.13 * seed, 0.0, length(fract(cell) - 0.5 - (vec2(hash(id + 3.1), hash(id + 7.7)) - 0.5) * 0.7));
          c += star * uStars * smoothstep(0.06, 0.25, d.y) * (0.65 + 0.35 * sin(uTime * (1.0 + seed * 3.0) + seed * 40.0));
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
      side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(330, 32, 20), this.skyMat);
    this.sky.renderOrder = -10;
    this.sky.frustumCulled = false;
    const puff = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false, transparent: true, opacity: 0.92 });
    const lump = new THREE.IcosahedronGeometry(1, 2);
    for (let i = 0; i < 11; i++) {
      const c = new THREE.Group();
      for (const [x, y, r] of [[0, 0, 7], [7, -1.2, 5], [-7.5, -1, 5.4], [2, 3, 5]]) {
        const m = new THREE.Mesh(lump, puff);
        m.position.set(x, y, 0);
        m.scale.set(r, r * 0.62, r * 0.6);
        c.add(m);
      }
      const a = (i / 11) * Math.PI * 2;
      c.position.set(Math.cos(a) * 215, 62 + (i % 4) * 15, Math.sin(a) * 215);
      c.rotation.y = -a + Math.PI / 2;
      this.clouds.add(c);
    }
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    Object.assign(this.sun.shadow.camera, { left: -34, right: 34, top: 44, bottom: -34, near: 5, far: 150 });
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.04;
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
    scene.add(this.group, this.sky, this.clouds, this.sun, this.sun.target, this.hemi, this.air);
  }

  private plant(land: number): THREE.Group {
    const { id } = LANDS[land];
    const g = new THREE.Group();
    const k = new Kit(true);
    let seed = 1234 + land * 77;
    const r: Rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const from = land === 0 ? 40 : BORDERS[land];
    const to = land === LANDS.length - 1 ? ROAD_END + 90 : BORDERS[land + 1];
    // the big thing by the road stands a third of the way in, and nothing is planted in front of it
    const mz = land === 0 ? -14 : from - (from - to) * 0.42;
    const side = land % 2 ? 1 : -1;
    const mx = roadX(mz) + side * (id === "snow" ? 62 : 27);
    const clear = (x: number, z: number, s: number) => STREAMS.every((q) => Math.abs(z - q + (x - roadX(q)) * 0.12) > 6 + s) && (id === "castle" || Math.hypot(x - mx, z - mz) > (id === "snow" ? 26 : 15));
    const { near, far } = PLANTS[id];
    let n = 0;
    for (let z = from - 3; z > to + 3; z -= 3.1) {
      for (const s of [-1, 1]) {
        const x = roadX(z) + s * (7.6 + r() * 6.5);
        if (r() < 0.82 && clear(x, z, 1)) near[n++ % near.length](k, g, x, groundY(x, z), z, 0.75 + r() * 0.45, r);
        for (let i = 0; i < 2; i++) {
          const fx = roadX(z) + s * (19 + r() * 62);
          const fz = z + r() * 3;
          if (r() < 0.62 && clear(fx, fz, 3)) far[Math.floor(r() * far.length)](k, g, fx, groundY(fx, fz) - 0.2, fz, 1 + r() * 0.8, r);
        }
      }
    }
    if (id === "garden" || id === "mill") {
      // a white fence along the road
      for (let z = from - 2; z > to + 6; z -= 2) for (const s of [-1, 1]) {
        const x = roadX(z) + s * 5.7;
        if (!clear(x, z, -1) || (id === "mill" && s > 0)) continue;
        const y = groundY(x, z);
        k.box(g, 0.24, 1.25, 0.12, k.mat(0xffffff, 0.7), [x, y + 0.6, z]);
        k.add(g, new THREE.ConeGeometry(0.17, 0.3, 4), k.mat(0xffffff, 0.7), [x, y + 1.36, z], 1, [0, Math.PI / 4, 0]);
        k.box(g, 0.1, 0.13, 2.05, k.mat(0xffffff, 0.7), [x, y + 0.85, z - 1], [0, Math.atan2(roadX(z) - roadX(z - 2), 2), 0]);
      }
    }
    if (land > 0) {
      // an arch over the road where the land begins, hung with little flags
      const az = stopZ(firstStopOf(land)) + 7;
      const ax = roadX(az);
      const ay = roadY(az);
      const post = k.mat(id === "snow" ? 0xb8d8f0 : id === "castle" ? 0xffc4de : 0xb07a4c, 0.8);
      for (const s of [-1, 1]) {
        k.tube(g, 0.32, 0.42, 6.6, post, [ax + s * 4.7, ay + 3, az], [0, 0, 0], 14);
        k.ball(g, 0.6, k.mat(0xffc83a, 0.4), [ax + s * 4.7, ay + 6.6, az]);
      }
      for (let i = 0; i < 12; i++) {
        const a = (i / 11) * Math.PI;
        const px = ax - Math.cos(a) * 4.7;
        const py = ay + 6.2 + Math.sin(a) * 2.2;
        k.ball(g, 0.42, k.mat([0xff5a6a, 0xffd23f, 0x5ac86a, 0x4aa8f0][i % 4], 0.7), [px, py, az]);
        if (i > 0 && i < 11) k.add(g, new THREE.ConeGeometry(0.32, 0.75, 3), k.mat([0xffd23f, 0x5ac86a, 0x4aa8f0, 0xff5a6a][i % 4], 0.8), [px, py - 0.75, az], [1, 1, 0.25], [Math.PI, 0, 0]);
      }
    }
    if (id === "mine") {
      // rails down the middle, and timber frames over them
      for (let z = from - 1; z > to + 2; z -= 1.2) {
        const x = roadX(z);
        const turn = Math.atan2(roadX(z) - roadX(z - 1.2), 1.2);
        k.box(g, 2.3, 0.12, 0.32, k.mat(0x6a4a34, 0.95), [x, roadY(z) + 0.1, z], [0, turn, 0]);
        for (const s of [-0.75, 0.75]) k.box(g, 0.12, 0.14, 1.32, k.mat(0xaab4c0, 0.35, 0.7), [x + s, roadY(z) + 0.22, z - 0.6], [0, turn, 0]);
      }
    }
    weld(g);
    if (id !== "castle") {
      const m = new THREE.Group();
      landmark(id, new Kit(), m, this.spin);
      weld(m);
      m.position.set(mx, groundY(mx, mz) - 0.6, mz);
      m.rotation.y = side * -0.75;
      g.add(m);
    }
    castShadows(g);
    return g;
  }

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
    const mix = (into: THREE.Color, key: "top" | "low" | "fog" | "sun" | "sky" | "under") => into.set(a[key]).lerp(c.set(b[key]), k);
    const num = (key: "sunPower" | "skyPower" | "ambient" | "stars") => a[key] + (b[key] - a[key]) * k;
    mix(this.skyMat.uniforms.uTop.value as THREE.Color, "top");
    mix(this.skyMat.uniforms.uLow.value as THREE.Color, "low");
    mix(this.fog.color, "fog");
    mix(this.sun.color, "sun");
    mix(this.hemi.color, "sky");
    mix(this.hemi.groundColor, "under");
    this.sun.intensity = num("sunPower");
    this.hemi.intensity = num("skyPower") + this.flash;
    this.ambient = num("ambient");
    this.skyMat.uniforms.uStars.value = num("stars");
    this.skyMat.uniforms.uTime.value = this.clock;
    const late = HOURS[this.hour % HOURS.length];
    if (late) {
      const dim = late.dim;
      for (const [into, to, much] of [
        [this.skyMat.uniforms.uTop.value as THREE.Color, late.top, 0.75], [this.skyMat.uniforms.uLow.value as THREE.Color, late.low, 0.7], [this.fog.color, late.low, 0.55],
        [this.sun.color, late.sun, 0.6], [this.hemi.color, late.sky, 0.45],
      ] as const) into.lerp(c.set(to), much);
      this.sun.intensity *= dim;
      this.hemi.intensity *= 0.55 + dim * 0.45;
      this.skyMat.uniforms.uStars.value = Math.max(this.skyMat.uniforms.uStars.value, late.stars);
    }
    this.sky.position.copy(at);
    this.clouds.position.set(at.x, at.y * 0.5, at.z);
    this.clouds.rotation.y += dt * 0.006;
    this.clouds.children.forEach((o) => ((((o as THREE.Group).children[0] as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = 0.92 - num("stars") * 0.6));
    this.sun.position.set(at.x + 30, at.y + 46, at.z + 16);
    this.sun.target.position.set(at.x, at.y, at.z - 12);
    this.lands.forEach((g, n) => (g.visible = at.z < BORDERS[n] + 330 && (n + 1 >= LANDS.length || at.z > BORDERS[n + 1] - 34)));
    this.castle.group.visible = at.z < this.castle.group.position.z + 330;
    for (const s of this.spin) s.rotation.z += dt * 0.5;
    this.water.forEach((w) => (w.position.y += Math.sin(this.clock * 1.4) * 0.0016));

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
  beforeRender(): void {
    this.scene.environmentIntensity = this.ambient;
    this.scene.background = this.fog.color;
  }

  dispose(): void {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    });
    this.air.geometry.dispose();
    this.airMat.dispose();
    this.sky.geometry.dispose();
    this.skyMat.dispose();
  }
}
