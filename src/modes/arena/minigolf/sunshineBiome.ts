// The surroundings of each Sunshine Park hole: its own place, built from primitives outside the
// playing lane. Nothing here takes part in the rules; every piece stands on the lawn clear of the
// borders, and tall pieces keep the park's trees off themselves.
import * as THREE from "three";
import { awayFrom, canvasTexture, rng } from "./build";
import { GROUND_Y } from "./park";
import type { SunKit } from "./sunshineStage";

const TAU = Math.PI * 2;
type At = readonly [number, number, number];
const std = (color: number, roughness = 0.6, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...extra });

function add(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material | number, at: At = [0, 0, 0]): THREE.Mesh {
  const m = new THREE.Mesh(geo, typeof mat === "number" ? std(mat) : mat);
  m.position.set(...at);
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
}
const ball = (p: THREE.Object3D, r: number, c: number | THREE.Material, at: At, scale: At = [1, 1, 1]) => {
  const m = add(p, new THREE.SphereGeometry(r, 22, 14), c, at);
  m.scale.set(...scale);
  return m;
};
const box = (p: THREE.Object3D, size: At, c: number | THREE.Material, at: At) => add(p, new THREE.BoxGeometry(...size), c, at);
const tube = (p: THREE.Object3D, top: number, bottom: number, h: number, c: number | THREE.Material, at: At, n = 20) => add(p, new THREE.CylinderGeometry(top, bottom, h, n), c, at);
const cone = (p: THREE.Object3D, r: number, h: number, c: number, at: At, n = 16) => add(p, new THREE.ConeGeometry(r, h, n), c, at);
const ring = (p: THREE.Object3D, r: number, t: number, c: number, at: At, arc = TAU) => add(p, new THREE.TorusGeometry(r, t, 10, 32, arc), c, at);

function group(k: SunKit, x: number, z: number, rot = 0, keep = 0): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, GROUND_Y, z);
  g.rotation.y = rot;
  k.group.add(g);
  if (keep > 0) k.open.push([[x - keep, z - keep], [x + keep, z - keep], [x + keep, z + keep], [x - keep, z + keep]]);
  return g;
}

function eyes(p: THREE.Object3D, x: number, y: number, z: number, r: number): void {
  for (const s of [-1, 1]) {
    ball(p, r, 0xffffff, [s * x, y, z]);
    ball(p, r * 0.55, 0x151520, [s * x, y, z + r * 0.7]);
  }
}
/** A flat patch of coloured ground (sand, water, paving) laid on the lawn. */
function patch(k: SunKit, x: number, z: number, rx: number, rz: number, mat: THREE.Material | number, y = 0.012): THREE.Mesh {
  const m = add(k.group, new THREE.CircleGeometry(1, 40), mat, [x, GROUND_Y + y, z]);
  m.rotation.x = -Math.PI / 2;
  m.scale.set(rx, rz, 1);
  m.castShadow = false;
  m.receiveShadow = true;
  return m;
}

function waterMat(color: number, deep: number): THREE.MeshStandardMaterial {
  const tex = canvasTexture(256, 256, (c) => {
    c.fillStyle = "#" + color.toString(16).padStart(6, "0");
    c.fillRect(0, 0, 256, 256);
    c.strokeStyle = "rgba(235,252,255,0.7)";
    c.lineWidth = 4;
    const r = rng(3);
    for (let i = 0; i < 46; i++) {
      const x = r() * 220;
      const y = r() * 246;
      c.beginPath();
      c.moveTo(x, y);
      c.quadraticCurveTo(x + 14, y - 8, x + 30, y);
      c.stroke();
    }
    c.fillStyle = "#" + deep.toString(16).padStart(6, "0");
    c.globalAlpha = 0.18;
    for (let i = 0; i < 12; i++) c.fillRect(r() * 256, r() * 256, 30 + r() * 60, 6);
  });
  tex.repeat.set(0.35, 0.35);
  return std(0xffffff, 0.18, { map: tex });
}

/** A gable roof: triangular prism, ridge running front to back, base sitting at y. */
function gable(p: THREE.Object3D, w: number, h: number, d: number, c: number, at: At): THREE.Mesh {
  const shape = new THREE.Shape();
  shape.moveTo(-w / 2, 0);
  shape.lineTo(w / 2, 0);
  shape.lineTo(0, h);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false });
  geo.translate(0, 0, -d / 2);
  return add(p, geo, std(c, 0.7), at);
}

// ---- shared little props ---------------------------------------------------------------------

function bush(p: THREE.Object3D, x: number, z: number, s: number, c = 0x2f9a3a): void {
  ball(p, 0.55 * s, c, [x, 0.42 * s, z], [1.2, 0.85, 1.1]);
  ball(p, 0.4 * s, c, [x + 0.45 * s, 0.32 * s, z + 0.1], [1, 0.8, 1]);
  ball(p, 0.38 * s, c, [x - 0.42 * s, 0.3 * s, z - 0.05], [1, 0.8, 1]);
}

function rock(p: THREE.Object3D, x: number, z: number, s: number, c = 0x8d8f92, y = 0): void {
  const m = add(p, new THREE.DodecahedronGeometry(s, 0), std(c, 0.9), [x, y + s * 0.55, z]);
  m.scale.set(1.2, 0.8, 1);
  m.rotation.y = x * 1.7 + z;
}

function fence(p: THREE.Object3D, x0: number, x1: number, z: number, c = 0xf4efe2, h = 0.9): void {
  const n = Math.max(1, Math.round((x1 - x0) / 1.1));
  for (let i = 0; i <= n; i++) box(p, [0.12, h, 0.08], c, [x0 + ((x1 - x0) * i) / n, h / 2, z]);
  for (const y of [h * 0.35, h * 0.8]) box(p, [x1 - x0, 0.1, 0.05], c, [(x0 + x1) / 2, y, z + 0.05]);
}

function swedishFlag(p: THREE.Object3D, x: number, z: number, h = 4.2): void {
  tube(p, 0.05, 0.06, h, 0xf2f2f2, [x, h / 2, z], 10);
  ball(p, 0.09, 0xffd21a, [x, h + 0.05, z]);
  const tex = canvasTexture(160, 100, (c) => {
    c.fillStyle = "#0a5cc4";
    c.fillRect(0, 0, 160, 100);
    c.fillStyle = "#ffd21a";
    c.fillRect(46, 0, 18, 100);
    c.fillRect(0, 41, 160, 18);
  });
  const flag = add(p, new THREE.PlaneGeometry(1.6, 1), std(0xffffff, 0.8, { map: tex, side: THREE.DoubleSide }), [x + 0.82, h - 0.55, z]);
  flag.castShadow = false;
}

// ---- hole 1: strawberry field ----------------------------------------------------------------

function strawberryPlant(p: THREE.Object3D, x: number, z: number, s: number, blossom: boolean): void {
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    ball(p, 0.26 * s, i % 2 ? 0x2f9e34 : 0x3cb33c, [x + Math.sin(a) * 0.22 * s, 0.16 * s, z + Math.cos(a) * 0.22 * s], [1.3, 0.35, 0.8]).rotation.y = -a;
  }
  for (const [dx, dz] of [[0.18, 0.12], [-0.2, 0.05], [0.02, -0.22]]) {
    const b = ball(p, 0.13 * s, 0xe3122f, [x + dx * s, 0.12 * s, z + dz * s], [1, 1.25, 1]);
    b.rotation.x = 0.3;
  }
  if (blossom) for (const [dx, dz] of [[-0.1, 0.2], [0.25, -0.1]]) {
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU;
      ball(p, 0.05 * s, 0xffffff, [x + dx * s + Math.sin(a) * 0.05 * s, 0.34 * s, z + dz * s + Math.cos(a) * 0.05 * s], [1, 0.4, 1]);
    }
    ball(p, 0.03 * s, 0xffd21a, [x + dx * s, 0.36 * s, z + dz * s]);
  }
}

function giantBerry(p: THREE.Object3D, x: number, z: number, s: number): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  p.add(g);
  ball(g, 0.55 * s, 0xe3122f, [0, 0.62 * s, 0], [1, 1.15, 1]);
  const r = rng(Math.round(x * 10 + 50));
  for (let i = 0; i < 26; i++) {
    const a = r() * TAU;
    const y = 0.25 + r() * 0.8;
    const rr = Math.sqrt(Math.max(0, 1 - ((y - 0.62) / 0.66) ** 2)) * 0.55;
    ball(g, 0.035 * s, 0xffd93a, [Math.sin(a) * rr * s, y * s, Math.cos(a) * rr * s]);
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    ball(g, 0.2 * s, 0x1f9a32, [Math.sin(a) * 0.16 * s, 1.24 * s, Math.cos(a) * 0.16 * s], [0.55, 0.18, 1.1]).rotation.y = -a;
  }
  return g;
}

function crate(p: THREE.Object3D, x: number, z: number, rot: number): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rot;
  p.add(g);
  box(g, [0.9, 0.42, 0.62], 0xc98a4a, [0, 0.21, 0]);
  for (const y of [0.1, 0.32]) box(g, [0.92, 0.05, 0.64], 0xa86a30, [0, y, 0]);
  for (let i = 0; i < 7; i++) ball(g, 0.11, 0xe3122f, [-0.32 + (i % 4) * 0.21, 0.47, -0.14 + Math.floor(i / 4) * 0.26], [1, 1.15, 1]);
  return g;
}

function strawberryField(k: SunKit): void {
  const soil = std(0x6b4326, 0.95);
  const r = rng(11);
  // raised rows of strawberry plants on dark soil, both sides and behind the green
  const rows: [number, number, number, number][] = [
    [-8.6, -4.2, -2.5, -13.5],
    [6.2, 8.8, -1.5, -13.5],
  ];
  for (const [x0, x1, z0, z1] of rows) {
    for (let x = x0; x <= x1 + 0.01; x += 1.25) {
      if (x > 4.2 && x < 6.6) continue;
      const bed = box(k.group, [0.95, 0.12, z0 - z1], soil, [x, GROUND_Y + 0.06, (z0 + z1) / 2]);
      bed.receiveShadow = true;
      for (let z = z0 - 0.4; z > z1; z -= 0.95) {
        if (awayFrom(k.hole, x, z) < 1.0) continue;
        const g = group(k, x, z);
        strawberryPlant(g, 0, 0, 0.95 + r() * 0.25, r() > 0.45);
      }
    }
  }
  for (const [x, z, s] of [[-5.2, -14.6, 1.5], [-2.6, -15.4, 1.9], [0.4, -15.8, 1.6], [3.2, -15.2, 2.0], [6.4, -14.4, 1.5]] as const) {
    const g = group(k, x, z, 0, 1.2);
    giantBerry(g, 0, 0, s);
  }
  crate(k.group, -4.6, -2.2, 0.3).position.y = GROUND_Y;
  crate(k.group, 4.9, -1.6, -0.4).position.y = GROUND_Y;
  const sign = group(k, -4.9, -6.5, 0.5);
  for (const x of [-0.7, 0.7]) box(sign, [0.1, 1.5, 0.1], 0x8a5a2c, [x, 0.75, 0]);
  box(sign, [1.9, 0.8, 0.08], 0xe3122f, [0, 1.35, 0]);
  box(sign, [1.7, 0.62, 0.09], 0xfff4dc, [0, 1.35, 0.005]);
  ball(sign, 0.26, 0xe3122f, [0, 1.32, 0.07], [1, 1.15, 0.35]);
  for (let i = 0; i < 5; i++) ball(sign, 0.07, 0x1f9a32, [Math.sin(i * 1.26) * 0.1, 1.6, 0.07], [0.6, 0.25, 0.3]).rotation.z = i * 1.26;
}

// ---- hole 2: golden dunes --------------------------------------------------------------------

function dune(k: SunKit, x: number, z: number, rx: number, h: number, rz: number, c = 0xf0c35a): void {
  const m = ball(k.group, 1, c, [x, GROUND_Y - 0.05, z], [rx, h, rz]);
  m.material = std(c, 0.95);
  m.castShadow = true;
}

function grassTuft(p: THREE.Object3D, x: number, z: number, s: number): void {
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU;
    const b = cone(p, 0.035 * s, 0.55 * s, i % 2 ? 0xb9a24a : 0xcdbb62, [x + Math.sin(a) * 0.08 * s, 0.25 * s, z + Math.cos(a) * 0.08 * s], 5);
    b.rotation.z = Math.sin(a) * 0.35;
    b.rotation.x = Math.cos(a) * 0.35;
  }
}

function beachHut(p: THREE.Object3D, x: number, z: number, rot: number, a: number, b: number): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rot;
  p.add(g);
  box(g, [1.8, 1.7, 1.5], a, [0, 0.85, 0]);
  for (let i = 0; i < 6; i++) box(g, [0.3, 1.7, 0.02], b, [-0.75 + i * 0.3, 0.85, 0.76]);
  gable(g, 2.2, 0.9, 1.8, b, [0, 1.7, 0]);
  box(g, [0.55, 1.1, 0.05], 0x7a3c12, [0, 0.55, 0.78]);
  return g;
}

function dalaDunes(k: SunKit): void {
  const sand = std(0xf2c75e, 0.95);
  patch(k, -7.5, -8, 6.5, 9, sand, 0.006);
  patch(k, 8.5, -9, 5.5, 9, sand, 0.006);
  patch(k, 0, -17.5, 16, 5, sand, 0.006);
  dune(k, -8.5, -12.5, 3.2, 1.5, 2.4);
  dune(k, -6.2, -15.5, 2.6, 1.1, 2.0, 0xf6cf6e);
  dune(k, 8.8, -13.5, 3.4, 1.6, 2.6);
  dune(k, 6.4, -16.5, 2.4, 1.0, 1.8, 0xf6cf6e);
  dune(k, -1.5, -18.5, 4.5, 1.4, 2.2);
  dune(k, 3.8, -19.5, 3.6, 1.2, 2.0, 0xf6cf6e);
  const r = rng(21);
  for (let i = 0; i < 34; i++) {
    const left = i % 2 === 0;
    const x = left ? -11 + r() * 7.5 : 6.8 + r() * 6;
    const z = -1 - r() * 17;
    if (awayFrom(k.hole, x, z) < 0.9 || Math.hypot(x + 4.3, z + 7) < 3) continue;
    const g = group(k, x, z);
    if (i % 3 === 0) rock(g, 0, 0, 0.25 + r() * 0.25, 0xa39a88);
    else grassTuft(g, 0, 0, 0.8 + r() * 0.6);
  }
  beachHut(k.group, -8.6, -4.2, 0.6, 0xd8261c, 0xfff4dc).position.y = GROUND_Y;
  beachHut(k.group, 8.4, -5.2, -0.5, 0x0a5cc4, 0xffd21a).position.y = GROUND_Y;
  const f1 = group(k, -6.6, -10.5);
  swedishFlag(f1, 0, 0, 4.6);
  const f2 = group(k, 7.2, -9.5);
  swedishFlag(f2, 0, 0, 4.2);
  // blue and yellow bunting between poles behind the green
  const cols = [0x0a5cc4, 0xffd21a];
  for (const x of [-4.5, 5.5]) tube(k.group, 0.05, 0.06, 3.2, 0xf2f2f2, [x, GROUND_Y + 1.6, -15.2], 8);
  for (let i = 0; i < 14; i++) {
    const u = (i + 0.5) / 14;
    const x = -4.5 + 10 * u;
    const y = 3.0 - 0.7 * 4 * u * (1 - u);
    const tri = cone(k.group, 0.22, 0.5, cols[i % 2], [x, GROUND_Y + y - 0.25, -15.2], 3);
    tri.rotation.x = Math.PI;
  }
}

// ---- hole 3: honeycomb harbour ---------------------------------------------------------------

function hexPrism(p: THREE.Object3D, r: number, depth: number, c: number, at: At): THREE.Mesh {
  const m = add(p, new THREE.CylinderGeometry(r, r, depth, 6), std(c, 0.55), at);
  m.rotation.x = Math.PI / 2;
  m.rotation.y = Math.PI / 6;
  return m;
}

function honeycombWall(k: SunKit): void {
  const g = group(k, 0.6, -17.2, 0, 5);
  const R = 0.78;
  const dx = R * Math.sqrt(3);
  const dy = R * 1.5;
  const cols = [0xf2a20c, 0xffb81f, 0xe08a06, 0xffc83a];
  let n = 0;
  for (let row = 0; row < 5; row++) {
    for (let col = -5; col <= 5; col++) {
      const x = col * dx + (row % 2 ? dx / 2 : 0);
      const y = 0.8 + row * dy;
      if (Math.abs(x) > 7.2 - row * 0.5) continue;
      const c = cols[n++ % cols.length];
      hexPrism(g, R * 0.97, 0.7, 0x9a5a08, [x, y, -0.1]);
      hexPrism(g, R * 0.78, 0.74, c, [x, y, -0.08]);
      hexPrism(g, R * 0.5, 0.78, 0xffd766, [x, y, -0.06]);
      if ((row * 3 + col) % 4 === 0) ball(g, 0.2, 0xffe28a, [x, y - 0.45, 0.36], [1, 1.5, 0.6]);
    }
  }
  box(g, [15.5, 0.5, 1.4], 0x8a5a2c, [0, 0.25, 0]);
}

function piling(p: THREE.Object3D, x: number, z: number, h = 1.3): void {
  tube(p, 0.14, 0.16, h, 0x7a5230, [x, h / 2 - 0.2, z], 10);
  tube(p, 0.17, 0.17, 0.08, 0x5a3a20, [x, h - 0.2, z], 10);
  const rope = ring(p, 0.17, 0.035, 0xd8c08a, [x, h - 0.45, z]);
  rope.rotation.x = Math.PI / 2;
}

function honeycombHarbour(k: SunKit): void {
  honeycombWall(k);
  const water = waterMat(0x12b8c8, 0x087a9a);
  patch(k, -8.6, -8.5, 3.4, 8.5, water, 0.008);
  patch(k, 8.8, -9.5, 3.2, 8, water, 0.008);
  const deck = std(0xd9a04a, 0.8);
  for (const [x, z0, z1] of [[-6.3, -1.5, -14.5], [6.6, -2.5, -14.5]] as const) {
    box(k.group, [1.3, 0.14, z0 - z1], deck, [x, GROUND_Y + 0.1, (z0 + z1) / 2]);
    for (let z = z0; z > z1; z -= 0.45) box(k.group, [1.3, 0.01, 0.03], 0xa86a26, [x, GROUND_Y + 0.176, z]);
  }
  for (let z = -2; z > -15; z -= 2.2) {
    piling(k.group, -10.4, z);
    piling(k.group, 10.6, z - 1);
  }
  // honey pots and barrels on the deck
  for (const [x, z, s] of [[-6.3, -3.2, 1], [-6.3, -11.8, 0.8], [6.6, -4.2, 1], [6.6, -12.4, 0.9]] as const) {
    const g = group(k, x, z);
    g.position.y = GROUND_Y + 0.17;
    ball(g, 0.42 * s, 0xf2a20c, [0, 0.42 * s, 0], [1, 1.05, 1]);
    tube(g, 0.3 * s, 0.34 * s, 0.12 * s, 0x8a4a10, [0, 0.86 * s, 0]);
    box(g, [0.05 * s, 0.5 * s, 0.05 * s], 0xd8b070, [0.2 * s, 1.1 * s, 0]);
  }
  for (const [x, z] of [[-6.3, -7.4], [6.6, -8.2]] as const) {
    const g = group(k, x, z);
    g.position.y = GROUND_Y + 0.17;
    tube(g, 0.36, 0.36, 0.8, 0xb5762f, [0, 0.4, 0], 14);
    for (const y of [0.15, 0.65]) tube(g, 0.38, 0.38, 0.07, 0x4a4a4a, [0, y, 0], 14);
  }
  // a little sailboat on the harbour water
  const boat = group(k, -8.8, -6.5, 0.4);
  ball(boat, 0.9, 0xd8261c, [0, 0.1, 0], [1, 0.35, 0.45]);
  tube(boat, 0.04, 0.04, 2.2, 0x7a5230, [0, 1.2, 0], 8);
  const sail = add(boat, new THREE.CircleGeometry(1, 3), std(0xfff4dc, 0.8, { side: THREE.DoubleSide }), [0.5, 1.35, 0]);
  sail.rotation.z = Math.PI / 2;
  sail.scale.set(0.9, 0.8, 1);
}

// ---- hole 4: candy land ----------------------------------------------------------------------

function gumdrop(p: THREE.Object3D, x: number, z: number, s: number, c: number): void {
  ball(p, 0.42 * s, c, [x, 0.36 * s, z], [1, 0.95, 1]);
  tube(p, 0.42 * s, 0.46 * s, 0.36 * s, c, [x, 0.18 * s, z], 20);
  const r = rng(Math.round(x * 7 + z * 3 + 99));
  for (let i = 0; i < 14; i++) {
    const a = r() * TAU;
    const y = 0.12 + r() * 0.6;
    ball(p, 0.025 * s, 0xffffff, [x + Math.sin(a) * 0.43 * s, y * s, z + Math.cos(a) * 0.43 * s]);
  }
}

function candyPole(p: THREE.Object3D, x: number, z: number, h: number, c: number): void {
  tube(p, 0.16, 0.16, h, 0xffffff, [x, h / 2, z], 16);
  for (let y = 0.2; y < h; y += 0.5) {
    const s = ring(p, 0.165, 0.06, c, [x, y, z]);
    s.rotation.x = Math.PI / 2 + 0.5;
  }
  ball(p, 0.3, c, [x, h + 0.1, z]);
  ball(p, 0.12, 0xffffff, [x - 0.1, h + 0.2, z + 0.18]);
}

function lollipop(p: THREE.Object3D, x: number, z: number, h: number, c: number): void {
  tube(p, 0.05, 0.05, h, 0xfff4dc, [x, h / 2, z], 8);
  const tex = canvasTexture(128, 128, (g) => {
    g.fillStyle = "#ffffff";
    g.fillRect(0, 0, 128, 128);
    g.strokeStyle = "#" + c.toString(16).padStart(6, "0");
    g.lineWidth = 12;
    g.beginPath();
    for (let a = 0; a < 22; a += 0.2) {
      const rr = a * 2.7;
      const px = 64 + Math.cos(a) * rr;
      const py = 64 + Math.sin(a) * rr;
      if (a === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.stroke();
  });
  const disc = add(p, new THREE.CylinderGeometry(0.62, 0.62, 0.16, 32), std(0xffffff, 0.3, { map: tex }), [x, h + 0.5, z]);
  disc.rotation.x = Math.PI / 2;
}

function candyLand(k: SunKit): void {
  const pink = std(0xf58cc0, 0.9);
  patch(k, -8.5, -8, 5.5, 9, pink, 0.006);
  patch(k, 8, -8.5, 5.5, 9, std(0xc79af0, 0.9), 0.006);
  patch(k, -1, -18.5, 14, 4.5, pink, 0.006);
  const cols = [0xff3d7f, 0xffc414, 0x7a3df0, 0x2fd0c0, 0xff7a1a];
  const r = rng(41);
  let n = 0;
  for (let i = 0; i < 40; i++) {
    const left = i % 2 === 0;
    const x = left ? -12 + r() * 6.5 : 3.5 + r() * 8;
    const z = -1 - r() * 16;
    if (awayFrom(k.hole, x, z) < 1.0 || Math.hypot(x - 4.4, z + 5) < 2.6) continue;
    const g = group(k, x, z);
    gumdrop(g, 0, 0, 0.8 + r() * 0.9, cols[n++ % cols.length]);
  }
  for (const [x, z, h, c] of [[-7.2, -3.2, 3.2, 0xff3d7f], [6.8, -9.5, 3.6, 0x7a3df0], [-7.6, -12.5, 3.0, 0x2fd0c0], [2.5, -16.8, 3.4, 0xffc414]] as const) {
    candyPole(group(k, x, z, 0, 0.6), 0, 0, h, c);
  }
  for (const [x, z, c] of [[-5.6, -15.5, 0xff3d7f], [-1.5, -16.5, 0x7a3df0], [6.5, -14.5, 0xff7a1a], [8.5, -2.5, 0x2fd0c0]] as const) {
    lollipop(group(k, x, z, 0, 0.5), 0, 0, 2.4, c);
  }
  // candy canes arching at the back
  for (const x of [-4.2, 1.2]) {
    const g = group(k, x, -15.2);
    const cane = ring(g, 0.9, 0.16, 0xffffff, [0, 2.2, 0], Math.PI);
    tube(g, 0.16, 0.16, 2.2, 0xffffff, [-0.9, 1.1, 0], 12);
    tube(g, 0.16, 0.16, 2.2, 0xffffff, [0.9, 1.1, 0], 12);
    for (let i = 0; i < 7; i++) {
      const a = (i / 6) * Math.PI;
      const s = ring(g, 0.165, 0.07, 0xf0203a, [Math.cos(a) * 0.9, 2.2 + Math.sin(a) * 0.9, 0]);
      s.rotation.z = a;
    }
    void cane;
  }
}

// ---- hole 5: puffin coast --------------------------------------------------------------------

function puffin(p: THREE.Object3D, s: number): void {
  const g = new THREE.Group();
  g.scale.setScalar(s);
  p.add(g);
  // rock perch
  rock(g, 0, 0, 0.9, 0x7d8086);
  const body = new THREE.Group();
  body.position.y = 1.0;
  g.add(body);
  ball(body, 0.78, 0x1b1b24, [0, 0.85, 0], [0.9, 1.15, 0.85]);
  ball(body, 0.6, 0xf6f6f2, [0, 0.72, 0.36], [0.85, 1.05, 0.6]);
  for (const sd of [-1, 1]) ball(body, 0.5, 0x1b1b24, [sd * 0.66, 0.8, -0.05], [0.3, 1.05, 0.7]).rotation.z = sd * 0.15;
  ball(body, 0.52, 0x1b1b24, [0, 1.95, 0.08]);
  for (const sd of [-1, 1]) ball(body, 0.3, 0xf6f6f2, [sd * 0.3, 1.95, 0.3], [0.8, 1, 0.55]);
  eyes(body, 0.24, 2.02, 0.5, 0.1);
  // big orange wedge beak with a red tip and yellow band
  const beak = cone(body, 0.3, 0.72, 0xff7a12, [0, 1.82, 0.72], 4);
  beak.rotation.x = Math.PI / 2;
  beak.rotation.y = Math.PI / 4;
  beak.scale.set(1, 1, 0.8);
  const tip = cone(body, 0.14, 0.26, 0xe0241c, [0, 1.82, 1.0], 4);
  tip.rotation.x = Math.PI / 2;
  tip.rotation.y = Math.PI / 4;
  for (const sd of [-1, 1]) {
    const foot = ball(body, 0.2, 0xff7a12, [sd * 0.28, 0.02, 0.35], [1, 0.3, 1.5]);
    foot.rotation.y = sd * 0.2;
  }
}

function postbox(p: THREE.Object3D): void {
  tube(p, 0.42, 0.42, 1.7, 0xd8201a, [0, 0.85, 0], 24);
  ball(p, 0.42, 0xd8201a, [0, 1.7, 0], [1, 0.55, 1]);
  tube(p, 0.48, 0.48, 0.1, 0x2a2a2a, [0, 0.05, 0], 24);
  box(p, [0.46, 0.08, 0.06], 0x1a1a1a, [0, 1.42, 0.41]);
  box(p, [0.36, 0.26, 0.04], 0xf2d24a, [0, 1.1, 0.42]);
}

function parcel(p: THREE.Object3D, x: number, y: number, z: number, s: number, c: number, rot = 0): void {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rot;
  p.add(g);
  box(g, [s, s * 0.75, s * 0.8], c, [0, s * 0.375, 0]);
  box(g, [s * 0.16, s * 0.76, s * 0.81], 0xfff4dc, [0, s * 0.375, 0]);
  box(g, [s * 1.01, s * 0.76, s * 0.14], 0xfff4dc, [0, s * 0.375, 0]);
}

function puffinCoast(k: SunKit): void {
  const sea = waterMat(0x0a7fd6, 0x064a9a);
  patch(k, 0, -24, 40, 8, sea, 0.004);
  patch(k, -12, -14, 6, 9, sea, 0.004);
  patch(k, 12.5, -12, 5.5, 10, sea, 0.004);
  const sand = std(0xf0d79a, 0.95);
  patch(k, -9.5, -5, 3.2, 6, sand, 0.008);
  patch(k, 8.5, -3.5, 3.5, 5, sand, 0.008);
  // the big puffin on its rock, right of the far bend, turned to the tee
  const pf = group(k, 6.3, -8.6, -0.3, 1.8);
  puffin(pf, 1.75);
  // red postbox and parcels by the tee's left
  postbox(group(k, -6.9, -3.4, 0.4, 0.6));
  const pk = group(k, -7.4, -5.2, 0.2);
  parcel(pk, 0, 0, 0, 0.8, 0xc98a4a);
  parcel(pk, 0.1, 0.6, 0, 0.62, 0xe0a85a, 0.4);
  parcel(pk, 0.85, 0, 0.2, 0.55, 0xd8201a, -0.3);
  const pk2 = group(k, 6.2, -4.2, -0.3);
  parcel(pk2, 0, 0, 0, 0.9, 0xc98a4a);
  parcel(pk2, 0.9, 0, 0.1, 0.6, 0x2a78d8, 0.3);
  // coastal rocks
  const r = rng(51);
  for (let i = 0; i < 22; i++) {
    const left = i % 2 === 0;
    const x = left ? -12 + r() * 5 : 7.5 + r() * 5.5;
    const z = -2 - r() * 15;
    if (awayFrom(k.hole, x, z) < 0.8) continue;
    rock(group(k, x, z), 0, 0, 0.35 + r() * 0.6, i % 3 ? 0x8a8d92 : 0x6f7278);
  }
  // a red-and-white lighthouse far behind, and a little boat
  const lh = group(k, -8.5, -18.5, 0, 1.5);
  for (let i = 0; i < 6; i++) tube(lh, 0.62 - i * 0.05, 0.68 - i * 0.05, 0.8, i % 2 ? 0xf6f6f2 : 0xd8201a, [0, 0.4 + i * 0.8, 0], 20);
  tube(lh, 0.62, 0.62, 0.7, 0x2a3a5a, [0, 5.1, 0], 16);
  cone(lh, 0.8, 0.7, 0xd8201a, [0, 5.8, 0], 16);
  const boat = group(k, 10.5, -17.5, -0.6);
  ball(boat, 1.2, 0xf6f6f2, [0, 0.2, 0], [1, 0.35, 0.45]);
  box(boat, [0.8, 0.6, 0.6], 0xd8201a, [-0.2, 0.6, 0]);
  // reeds? no: gulls on posts
  for (const [x, z] of [[-8.2, -9.5], [9.2, -7.5]] as const) {
    const g = group(k, x, z);
    tube(g, 0.12, 0.14, 1.8, 0x7a5230, [0, 0.9, 0], 8);
    ball(g, 0.28, 0xf6f6f2, [0, 2.0, 0], [1, 0.9, 1.4]);
    ball(g, 0.17, 0xf6f6f2, [0, 2.25, 0.28]);
    cone(g, 0.05, 0.2, 0xffb414, [0, 2.22, 0.5], 6).rotation.x = Math.PI / 2;
  }
}

// ---- hole 6: bakery village ------------------------------------------------------------------

function bakeryHouse(p: THREE.Object3D, x: number, z: number, rot: number, w: number, wall: number, roof: number): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rot;
  p.add(g);
  const h = w * 0.8;
  box(g, [w, h, w * 0.8], wall, [0, h / 2, 0]);
  // gingerbread icing along the eaves
  for (let i = 0; i <= 8; i++) ball(g, w * 0.045, 0xfff4dc, [-w / 2 + (w * i) / 8, h - 0.05, w * 0.41]);
  gable(g, w * 1.2, w * 0.5, w * 0.95, roof, [0, h, 0]);
  box(g, [w * 0.26, h * 0.55, 0.05], 0x7a3c12, [0, h * 0.28, w * 0.41]);
  for (const sx of [-1, 1]) {
    box(g, [w * 0.22, w * 0.22, 0.04], 0x8fd8ff, [sx * w * 0.3, h * 0.62, w * 0.41]);
    box(g, [w * 0.26, 0.04, 0.05], 0xfff4dc, [sx * w * 0.3, h * 0.62, w * 0.42]);
  }
  box(g, [w * 0.14, w * 0.5, w * 0.14], 0xb5522a, [w * 0.28, h + w * 0.35, -w * 0.15]);
  return g;
}

function pastry(p: THREE.Object3D, x: number, z: number, s: number): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  p.add(g);
  tube(g, 0.5 * s, 0.42 * s, 0.22 * s, 0xe8a23a, [0, 0.11 * s, 0], 24);
  const spiral = new THREE.CatmullRomCurve3(Array.from({ length: 40 }, (_, i) => {
    const a = i * 0.45;
    const rr = 0.03 + i * 0.011;
    return new THREE.Vector3(Math.cos(a) * rr * s, 0.24 * s, Math.sin(a) * rr * s);
  }));
  add(g, new THREE.TubeGeometry(spiral, 60, 0.035 * s, 6), 0x7a3c12);
  return g;
}

function wheat(p: THREE.Object3D, x: number, z: number, s: number): void {
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    const sx = x + Math.sin(a) * 0.12 * s;
    const sz = z + Math.cos(a) * 0.12 * s;
    const st = tube(p, 0.015 * s, 0.02 * s, 1.1 * s, 0xd8b44a, [sx, 0.55 * s, sz], 5);
    st.rotation.z = Math.sin(a) * 0.15;
    for (let j = 0; j < 4; j++) ball(p, 0.05 * s, 0xf0cc5a, [sx + Math.sin(a) * 0.1 * s, (0.95 + j * 0.1) * s, sz + Math.cos(a) * 0.1 * s], [1, 1.6, 1]);
  }
}

function bakeryVillage(k: SunKit): void {
  bakeryHouse(k.group, -8.2, -6.2, 0.55, 3.2, 0xf3d39a, 0xb5522a).position.y = GROUND_Y;
  bakeryHouse(k.group, 8.0, -8.8, -0.55, 3.4, 0xf7e0b0, 0xc96520).position.y = GROUND_Y;
  bakeryHouse(k.group, -8.8, -13.5, 0.35, 2.8, 0xf3d39a, 0x9a4520).position.y = GROUND_Y;
  bakeryHouse(k.group, 7.6, -14.6, -0.35, 3.0, 0xf7e0b0, 0xb5522a).position.y = GROUND_Y;
  for (const [x, z] of [[-8.2, -6.2], [8.0, -8.8], [-8.8, -13.5], [7.6, -14.6]]) k.open.push([[x - 2.2, z - 2.2], [x + 2.2, z - 2.2], [x + 2.2, z + 2.2], [x - 2.2, z + 2.2]]);
  // cobbled square
  patch(k, 0, -18.5, 12, 3.5, std(0xc9b08a, 0.95), 0.006);
  // pastry table left of the lane
  const t = group(k, -6.2, -3.2, 0.3);
  box(t, [2.2, 0.12, 1.1], 0xc98a4a, [0, 0.8, 0]);
  for (const [x, z] of [[-0.9, -0.4], [0.9, -0.4], [-0.9, 0.4], [0.9, 0.4]]) box(t, [0.1, 0.8, 0.1], 0x8a5a2c, [x, 0.4, z]);
  pastry(t, -0.6, 0, 0.8).position.y = 0.86;
  pastry(t, 0.2, 0.1, 0.7).position.y = 0.86;
  for (let i = 0; i < 3; i++) tube(t, 0.22, 0.18, 0.3, 0xf0c060, [0.75, 0.86 + i * 0.3 + 0.15, -0.1], 16);
  // cinnamon stick bundles
  for (const [x, z] of [[6.2, -3.4], [-6.4, -10.2]] as const) {
    const g = group(k, x, z, 0.4);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU;
      const c = tube(g, 0.07, 0.07, 1.3, 0xa0552a, [Math.sin(a) * 0.14, 0.65, Math.cos(a) * 0.14], 8);
      c.rotation.z = Math.sin(a) * 0.08;
    }
    tube(g, 0.24, 0.24, 0.08, 0xd8201a, [0, 0.6, 0], 12);
  }
  for (const [x, z, s] of [[5.6, -5.2, 1.1], [6.6, -6, 1], [-5.4, -13.8, 1.2], [4.8, -16.8, 1.2], [-3.8, -17.2, 1.1], [0.5, -17.6, 1.3]] as const) {
    if (awayFrom(k.hole, x, z) < 0.8) continue;
    wheat(group(k, x, z), 0, 0, s);
  }
  for (const [x, z, s] of [[-6.8, -8.4, 0.9], [6.4, -11.8, 1]] as const) pastry(group(k, x, z), 0, 0, s * 1.4);
  const fenceG = group(k, 0, 0);
  fence(fenceG, -6.5, -4.6, -16.2, 0xfff4dc, 0.8);
  fence(fenceG, 3.2, 5.4, -16.6, 0xfff4dc, 0.8);
}

// ---- hole 7: space launch pad ----------------------------------------------------------------

function rocket(p: THREE.Object3D, s: number): void {
  const g = new THREE.Group();
  g.scale.setScalar(s);
  p.add(g);
  tube(g, 1.3, 1.5, 0.35, 0x5a6270, [0, 0.17, 0], 24);
  tube(g, 0.62, 0.7, 3.4, 0xf4f4f0, [0, 2.0, 0], 28);
  cone(g, 0.62, 1.5, 0xe8232b, [0, 4.45, 0], 28);
  tube(g, 0.66, 0.66, 0.3, 0xe8232b, [0, 0.55, 0], 28);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + Math.PI / 2;
    const fin = box(g, [0.12, 1.3, 0.9], 0xe8232b, [Math.sin(a) * 0.95, 1.0, Math.cos(a) * 0.95]);
    fin.rotation.y = a;
  }
  for (const y of [2.2, 3.0]) {
    ring(g, 0.27, 0.06, 0xe8232b, [0, y, 0.5]);
    ball(g, 0.22, 0x3fb8ff, [0, y, 0.5], [1, 1, 0.4]);
  }
  // a blue band and a porthole low down
  tube(g, 0.67, 0.68, 0.22, 0x2450d8, [0, 1.35, 0], 28);
  // exhaust clouds
  for (const [x, z, r] of [[-1.2, 0.6, 0.55], [1.1, 0.7, 0.6], [0, 1.1, 0.7], [-0.4, -0.9, 0.5], [0.6, -1, 0.45]] as const) ball(g, r, 0xf2f4f8, [x, r * 0.55, z], [1.2, 0.7, 1]);
}

function launchPad(k: SunKit): void {
  // concrete pad with hazard stripes behind the green
  const pad = patch(k, 2.4, -20.5, 5.2, 3.6, std(0x8d939c, 0.9), 0.006);
  void pad;
  const stripe = canvasTexture(128, 32, (c) => {
    c.fillStyle = "#ffc414";
    c.fillRect(0, 0, 128, 32);
    c.fillStyle = "#1c1c22";
    for (let i = -1; i < 6; i++) {
      c.beginPath();
      c.moveTo(i * 28, 32);
      c.lineTo(i * 28 + 14, 32);
      c.lineTo(i * 28 + 28, 0);
      c.lineTo(i * 28 + 14, 0);
      c.fill();
    }
  });
  stripe.repeat.set(4, 1);
  const band = add(k.group, new THREE.PlaneGeometry(9, 0.6), std(0xffffff, 0.8, { map: stripe }), [2.4, GROUND_Y + 0.012, -17.6]);
  band.rotation.x = -Math.PI / 2;
  band.castShadow = false;
  rocket(group(k, 0.2, -20.4, 0, 2.2), 1.45);
  // gantry tower
  const tw = group(k, 5.6, -20.8, 0, 1);
  const steel = 0xd8dde6;
  for (const [x, z] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) box(tw, [0.1, 7.2, 0.1], steel, [x, 3.6, z]);
  for (let y = 0.8; y < 7.2; y += 1.1) {
    box(tw, [1.1, 0.07, 0.07], 0xe8232b, [0, y, 0.5]);
    box(tw, [1.1, 0.07, 0.07], 0xe8232b, [0, y, -0.5]);
    box(tw, [0.07, 0.07, 1.1], 0xe8232b, [0.5, y, 0]);
    box(tw, [0.07, 0.07, 1.1], 0xe8232b, [-0.5, y, 0]);
  }
  box(tw, [1.8, 0.12, 0.5], steel, [-1.2, 5.2, 0]);
  // planets and stars on poles, mission-control dishes
  const planet = group(k, -8.6, -9.5, 0, 1);
  tube(planet, 0.06, 0.08, 2.6, 0xd8dde6, [0, 1.3, 0], 8);
  ball(planet, 0.9, 0xff8a2a, [0, 3.3, 0]);
  const pr = ring(planet, 1.35, 0.1, 0xffd27a, [0, 3.3, 0]);
  pr.rotation.x = Math.PI / 2 - 0.35;
  const planet2 = group(k, 8.6, -13.5, 0, 1);
  tube(planet2, 0.06, 0.08, 2.2, 0xd8dde6, [0, 1.1, 0], 8);
  ball(planet2, 0.75, 0x3f6bff, [0, 2.8, 0]);
  ball(planet2, 0.2, 0x7fe08a, [0.3, 3.0, 0.6]);
  const dish = group(k, -8.2, -15.5, 0.6, 1.2);
  tube(dish, 0.12, 0.16, 1.4, 0xd8dde6, [0, 0.7, 0], 10);
  const d = add(dish, new THREE.SphereGeometry(1.1, 24, 12, 0, TAU, 0, Math.PI / 2.6), std(0xf4f4f0, 0.4, { side: THREE.DoubleSide }), [0, 1.6, 0]);
  d.rotation.x = -1.0;
  // dark tarmac ground around
  patch(k, -9, -6, 4, 7, std(0x4a5060, 0.9), 0.004);
  patch(k, 9.5, -7, 4, 8, std(0x4a5060, 0.9), 0.004);
  // fuel tanks
  for (const [x, z] of [[-8.8, -3.2], [8.8, -3.6]] as const) {
    const g = group(k, x, z);
    tube(g, 0.55, 0.55, 1.8, 0xf4f4f0, [0, 0.9, 0], 18);
    ball(g, 0.55, 0xf4f4f0, [0, 1.8, 0], [1, 0.5, 1]);
    tube(g, 0.57, 0.57, 0.3, 0xe8232b, [0, 0.9, 0], 18);
  }
}

// ---- hole 8: otter canal ---------------------------------------------------------------------

function otter(p: THREE.Object3D, s: number): void {
  const g = new THREE.Group();
  g.scale.setScalar(s);
  p.add(g);
  const fur = 0x8a5528;
  const dark = 0x6b3f1c;
  rock(g, 0, 0, 0.8, 0x8d8f92);
  const b = new THREE.Group();
  b.position.y = 0.75;
  g.add(b);
  ball(b, 0.62, fur, [0, 0.75, 0], [0.9, 1.25, 0.85]);
  ball(b, 0.45, 0xd9b27a, [0, 0.65, 0.36], [0.8, 1.1, 0.5]);
  const tail = ball(b, 0.22, dark, [0.55, 0.18, -0.55], [0.8, 0.6, 2.4]);
  tail.rotation.y = -0.6;
  for (const sd of [-1, 1]) ball(b, 0.2, dark, [sd * 0.5, 0.12, 0.2], [1, 0.5, 1.5]);
  ball(b, 0.46, fur, [0, 1.85, 0.05]);
  for (const sd of [-1, 1]) ball(b, 0.13, dark, [sd * 0.36, 2.2, -0.02]);
  ball(b, 0.26, 0xe6c898, [0, 1.72, 0.38], [1.25, 0.8, 0.8]);
  ball(b, 0.09, 0x1a100c, [0, 1.8, 0.62]);
  eyes(b, 0.19, 1.98, 0.38, 0.09);
  for (const sd of [-1, 1]) {
    const arm = ball(b, 0.16, fur, [sd * 0.36, 1.05, 0.42], [0.8, 1.4, 0.8]);
    arm.rotation.x = -0.6;
  }
  // a silver fish held in its paws
  const fish = ball(b, 0.2, 0x9fc4d8, [0, 1.1, 0.62], [1.8, 0.7, 0.6]);
  fish.rotation.z = 0.2;
  cone(b, 0.14, 0.24, 0x7fa8c0, [0.42, 1.15, 0.62], 4).rotation.z = -Math.PI / 2;
}

function ferryLook(k: SunKit): void {
  // The ferry mover is drawn in sunshineStage; here the canal banks.
  void k;
}

function otterCanal(k: SunKit): void {
  ferryLook(k);
  const water = waterMat(0x0f8fd0, 0x075a9a);
  // canal continuing past the hole's own water, left and right banks
  patch(k, 3.7, -19.5, 1.6, 3.2, water, 0.006);
  patch(k, -4.6, -9.5, 1.5, 7.5, water, 0.006);
  patch(k, 9.6, -12, 1.6, 7, water, 0.006);
  const ot = group(k, -5.0, -12.6, 0.45, 1.6);
  otter(ot, 1.45);
  // timber piles and reeds along the banks
  for (let z = -3; z > -16; z -= 1.8) {
    if (awayFrom(k.hole, -2.9, z) > 0.3) piling(k.group, -2.9, z, 0.9);
    piling(k.group, -6.3, z + 0.6, 0.9);
  }
  const r = rng(81);
  for (let i = 0; i < 40; i++) {
    const x = i % 2 ? -6.6 + r() * 0.6 : -2.9 + r() * 0.5;
    const z = -2.5 - r() * 14;
    if (awayFrom(k.hole, x, z) < 0.35) continue;
    const g = group(k, x, z);
    for (let j = 0; j < 3; j++) {
      const reed = tube(g, 0.02, 0.03, 1.1 + r() * 0.5, 0x4f8a2a, [(r() - 0.5) * 0.2, 0.6, (r() - 0.5) * 0.2], 5);
      reed.rotation.z = (r() - 0.5) * 0.3;
      if (j === 0) tube(g, 0.05, 0.05, 0.3, 0x6b3f1c, [0, 1.35, 0], 6);
    }
  }
  // lock gates and a little canal bridge behind
  const br = group(k, 3.7, -18.2);
  box(br, [4.2, 0.18, 1.0], 0xb5762f, [0, 0.9, 0]);
  for (const x of [-1.9, 1.9]) box(br, [0.16, 0.9, 1.0], 0x8a5a2c, [x, 0.45, 0]);
  for (const z of [-0.5, 0.5]) box(br, [4.2, 0.08, 0.08], 0xf4efe2, [0, 1.35, z]);
  // lily pads and a rowing boat
  for (const [x, z] of [[-4.8, -6.5], [-4.2, -12.8], [9.4, -9]] as const) {
    const lp = add(k.group, new THREE.CircleGeometry(0.35, 18, 0.4, TAU - 0.8), std(0x2f9a3a, 0.7), [x, GROUND_Y + 0.02, z]);
    lp.rotation.x = -Math.PI / 2;
    lp.castShadow = false;
  }
  const boat = group(k, 9.6, -13.5, 0.1);
  ball(boat, 1.1, 0xd8261c, [0, 0.12, 0], [0.45, 0.3, 1]);
  box(boat, [0.7, 0.06, 0.25], 0xd9b27a, [0, 0.3, 0.2]);
  // willow-like round trees? keep bushes with blossom
  for (const [x, z] of [[-8.2, -4], [8.6, -5.5], [-8, -15]] as const) bush(group(k, x, z), 0, 0, 1.6, 0x3aa03c);
}

// ---- hole 9: dragon falls --------------------------------------------------------------------

function dragonFalls(k: SunKit): void {
  // rock escarpment behind the green
  const r = rng(91);
  for (let i = 0; i < 26; i++) {
    const x = -9 + i * 0.75 + (r() - 0.5) * 0.3;
    const z = -21.5 - r() * 1.5;
    const h = 3.2 + r() * 2.2 - Math.abs(x - 0.5) * 0.12;
    const m = add(k.group, new THREE.DodecahedronGeometry(1, 0), std(i % 3 ? 0x7d7468 : 0x6a6258, 0.95), [x, GROUND_Y + h * 0.45, z]);
    m.scale.set(0.9 + r() * 0.4, h * 0.6, 1.1);
    m.rotation.y = r() * 3;
  }
  for (let i = 0; i < 10; i++) {
    const x = -8 + i * 1.9;
    const m = add(k.group, new THREE.DodecahedronGeometry(1, 0), std(0x8a8074, 0.95), [x, GROUND_Y + 4.6 + r() * 0.6, -22.2]);
    m.scale.set(1.4, 1.0, 1.2);
  }
  // waterfall: layered cyan sheets and foam, into a pool
  const fall = std(0x3fd0ff, 0.2, { transparent: true, opacity: 0.92 });
  for (let i = 0; i < 4; i++) box(k.group, [2.6 - i * 0.15, 4.6, 0.08], i % 2 ? 0x7fe4ff : 0x3fd0ff, [-0.4 + (i - 1.5) * 0.12, GROUND_Y + 2.6, -20.6 + i * 0.06]).material = i % 2 ? std(0x9fecff, 0.2) : fall;
  for (let i = 0; i < 6; i++) box(k.group, [0.12, 4.2, 0.04], 0xf2fbff, [-1.5 + i * 0.45, GROUND_Y + 2.5, -20.45]);
  const pool = waterMat(0x12a8e0, 0x0868a8);
  patch(k, -0.4, -19.2, 3.2, 1.6, pool, 0.01);
  for (let i = 0; i < 16; i++) ball(k.group, 0.18 + r() * 0.14, 0xf2fbff, [-2.2 + i * 0.24, GROUND_Y + 0.12, -19.4 + (r() - 0.5) * 0.6], [1, 0.6, 1]);
  for (const x of [-2.4, 1.6]) rock(k.group, x, -19.8, 0.8, 0x6a6258);
  // treasure
  const tr = group(k, -6.8, -15.6, 0.5, 1.2);
  box(tr, [1.6, 0.8, 1.0], 0x8a4a1a, [0, 0.4, 0]);
  const lid = add(tr, new THREE.CylinderGeometry(0.5, 0.5, 1.6, 16, 1, false, 0, Math.PI), std(0x9a5520, 0.7), [0, 0.8, -0.1]);
  lid.rotation.z = Math.PI / 2;
  for (const x of [-0.55, 0.55]) box(tr, [0.12, 0.82, 1.02], 0xffc414, [x, 0.4, 0]);
  box(tr, [0.24, 0.3, 0.06], 0xffc414, [0, 0.62, 0.52]);
  for (let i = 0; i < 14; i++) tube(tr, 0.16, 0.16, 0.05, 0xffd21a, [-0.6 + r() * 1.2, 0.82 + r() * 0.1, -0.1 + r() * 0.4], 12);
  for (const [x, z, c] of [[-5.4, -16.2, 0xb040ff], [-5.8, -15.2, 0x3fd0ff], [8.6, -17.5, 0xb040ff], [9.2, -16.6, 0xff4fa0]] as const) {
    const cr = cone(group(k, x, z), 0.3, 1.3, c, [0, 0.6, 0], 6);
    cr.rotation.z = (x % 2) * 0.2;
    cone(group(k, x + 0.4, z + 0.2), 0.2, 0.8, c, [0, 0.4, 0], 6);
  }
  for (let i = 0; i < 10; i++) tube(k.group, 0.18, 0.18, 0.06, 0xffd21a, [-7.6 + r() * 1.6, GROUND_Y + 0.03, -14.4 + r() * 1.2], 12);
  // emerald foliage framing
  for (const [x, z] of [[-9.5, -9], [9.8, -8], [-9.8, -18]] as const) bush(group(k, x, z), 0, 0, 1.8, 0x1f8a3a);
}

export function buildBiome(k: SunKit, number: number): void {
  switch (number) {
    case 1: strawberryField(k); break;
    case 2: dalaDunes(k); break;
    case 3: honeycombHarbour(k); break;
    case 4: candyLand(k); break;
    case 5: puffinCoast(k); break;
    case 6: bakeryVillage(k); break;
    case 7: launchPad(k); break;
    case 8: otterCanal(k); break;
    case 9: dragonFalls(k); break;
  }
}
