// How the Sunshine course looks: every piece of its collision geometry drawn where it is (islands,
// water, pipes, loop, bumpers, movers), then each hole's landmark and scenery. Simple primitives only.
import * as THREE from "three";
import { loopPoint, type Hole, type P } from "./physics";
import { awayFrom, blockGeometry, canvasTexture, rng, shapeOf } from "./build";
import { GROUND_Y } from "./park";
import { SUN_MILL, sunshineMillAngle, sunshineSails } from "./sunshine";
import type { IslandStyle, LandmarkKind, SunLook } from "./sunshine";
import { buildBiome } from "./sunshineBiome";

const TAU = Math.PI * 2;

export type SunKit = {
  hole: Hole;
  look: SunLook;
  group: THREE.Group;
  ticks: ((clock: number, t: number, dt: number) => void)[];
  screens: { group: THREE.Object3D; box: THREE.Box3 }[];
  open: P[][];
  lamps: { mat: THREE.MeshStandardMaterial; hot: number }[];
  dalaHorse(size: number, coat: string): THREE.Mesh;
};

type At = readonly [number, number, number];
const std = (color: number, roughness = 0.5, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...extra });

function add(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material | number, at: At = [0, 0, 0]): THREE.Mesh {
  const m = new THREE.Mesh(geo, typeof mat === "number" ? std(mat) : mat);
  m.position.set(...at);
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
}
const ball = (p: THREE.Object3D, r: number, c: number, at: At, scale: At = [1, 1, 1]) => {
  const m = add(p, new THREE.SphereGeometry(r, 24, 16), c, at);
  m.scale.set(...scale);
  return m;
};
const box = (p: THREE.Object3D, size: At, c: number, at: At) => add(p, new THREE.BoxGeometry(...size), c, at);
const tube = (p: THREE.Object3D, top: number, bottom: number, h: number, c: number, at: At, n = 24) => add(p, new THREE.CylinderGeometry(top, bottom, h, n), c, at);
const cone = (p: THREE.Object3D, r: number, h: number, c: number, at: At, n = 20) => add(p, new THREE.ConeGeometry(r, h, n), c, at);
const ring = (p: THREE.Object3D, r: number, t: number, c: number, at: At, arc = TAU) => add(p, new THREE.TorusGeometry(r, t, 10, 36, arc), c, at);

function eyes(p: THREE.Object3D, x: number, y: number, z: number, r: number): void {
  for (const s of [-1, 1]) {
    ball(p, r, 0xffffff, [s * x, y, z]);
    ball(p, r * 0.55, 0x151520, [s * x, y, z + r * 0.7]);
  }
}
function smile(p: THREE.Object3D, y: number, z: number, r: number, c = 0x3a1020): void {
  ring(p, r, r * 0.17, c, [0, y, z], Math.PI).rotation.z = Math.PI;
}

const centre = (poly: readonly P[]): P => [poly.reduce((a, p) => a + p[0], 0) / poly.length, poly.reduce((a, p) => a + p[1], 0) / poly.length];

/** Exactly what a ring of round-ended bars takes up: the block and a rounded rim of the bars' radius. */
function barBlock(parent: THREE.Object3D, poly: readonly P[], h: number, mat: THREE.Material, r = 0.04): void {
  add(parent, blockGeometry(poly, 0.02, h), mat);
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const side = add(parent, new THREE.CylinderGeometry(r, r, len, 10), mat, [(a[0] + b[0]) / 2, h / 2, (a[1] + b[1]) / 2]);
    // (upright walls of the rim: a thin box along the edge, round posts at the corners)
    side.geometry.dispose();
    side.geometry = new THREE.BoxGeometry(2 * r, h - 0.02, len);
    side.rotation.y = Math.atan2(b[0] - a[0], b[1] - a[1]);
    add(parent, new THREE.CylinderGeometry(r, r, h - 0.02, 12), mat, [a[0], h / 2, a[1]]);
  }
}

// ---- gameplay geometry ----------------------------------------------------------------------

function decorateIsland(g: THREE.Object3D, style: IslandStyle, poly: readonly P[], look: SunLook): void {
  const [x, z] = centre(poly);
  switch (style) {
    case "strawberry": {
      add(g, blockGeometry(poly, 0, 0.34), std(0xe8142f, 0.4));
      const r = rng(5);
      for (let i = 0; i < 24; i++) ball(g, 0.035, 0xffd93a, [x + (r() - 0.5) * 1.3, 0.345, z + (r() - 0.5) * 1.5], [1, 0.5, 1.4]);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU;
        ball(g, 0.2, 0x159a32, [x + Math.sin(a) * 0.25, 0.37, z + 0.6 + Math.cos(a) * 0.2], [0.5, 0.2, 1.2]).rotation.y = a;
      }
      break;
    }
    case "control":
      add(g, blockGeometry(poly, 0, 0.3), std(look.wall, 0.45));
      tube(g, 0.7, 0.8, 0.25, 0xe8eefc, [x, 0.43, z]);
      ball(g, 0.5, look.accent, [x, 0.55, z], [1, 0.55, 1]);
      tube(g, 0.03, 0.03, 0.55, 0xdddddd, [x, 0.95, z]);
      ball(g, 0.08, 0xff3040, [x, 1.25, z]);
      break;
    case "fin":
      add(g, blockGeometry(poly, 0, 0.45), std(look.accent, 0.4));
      break;
    case "claw":
      add(g, blockGeometry(poly, 0, 0.32), std(0x16964a, 0.5));
      for (let i = 0; i < 4; i++) cone(g, 0.17, 0.42, look.accent, [x - 0.1, 0.53, z - 0.75 + i * 0.5], 8);
      break;
    case "egg":
      add(g, blockGeometry(poly, 0, 0.28), std(0x8a44d8, 0.5));
      for (const dx of [-0.45, 0, 0.45]) ball(g, 0.19, 0xffc51a, [x + dx, 0.52, z], [1, 1.35, 1]);
      break;
    case "shield":
      add(g, blockGeometry(poly, 0, 0.36), std(0xffc11a, 0.28, { metalness: 0.45 }));
      ball(g, 0.25, 0xd4145a, [x, 0.36, z], [1, 0.45, 1]);
      break;
    default:
      add(g, blockGeometry(poly, 0, 0.4), std(look.wall, 0.6));
  }
}

function drawWater(k: SunKit): void {
  if (!k.hole.water.length) return;
  const tex = canvasTexture(256, 256, (c) => {
    c.fillStyle = "#" + (k.hole.id === "sun-otter-canal" ? 0x0a5fc0 : k.look.other).toString(16).padStart(6, "0");
    c.fillRect(0, 0, 256, 256);
    c.strokeStyle = "rgba(220,250,255,0.55)";
    c.lineWidth = 5;
    const r = rng(9);
    for (let i = 0; i < 40; i++) {
      const x = r() * 220;
      const y = r() * 240;
      c.beginPath();
      c.moveTo(x, y);
      c.quadraticCurveTo(x + 16, y - 9, x + 32, y);
      c.stroke();
    }
  });
  tex.repeat.set(0.6, 0.6);
  const mat = std(0xffffff, 0.15, { map: tex });
  for (const poly of k.hole.water) {
    const g = new THREE.ShapeGeometry(shapeOf(poly));
    g.rotateX(-Math.PI / 2);
    add(k.group, g, mat, [0, -0.05, 0]).castShadow = false;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const m = box(k.group, [0.05, 0.07, len], 0xf2fbff, [(a[0] + b[0]) / 2, -0.028, (a[1] + b[1]) / 2]);
      m.rotation.y = Math.atan2(b[0] - a[0], b[1] - a[1]);
    }
  }
  k.ticks.push((_c, t) => tex.offset.set(t * 0.035, Math.sin(t * 0.7) * 0.05));
}

function drawBumpers(k: SunKit): void {
  k.hole.bumpers.forEach((b, i) => {
    const style = k.look.bumpers[i];
    const col = style === "cherry" ? 0xff1746 : style === "blueberry" ? 0x2754e8 : 0x241630;
    const g = new THREE.Group();
    g.position.set(b.x, k.hole.height(b.x, b.z, 0), b.z);
    k.group.add(g);
    tube(g, b.r, b.r, 0.32, col, [0, 0.16, 0], 40);
    const mat = std(col, 0.25, { emissive: col, emissiveIntensity: 0.55 });
    const cap = add(g, new THREE.SphereGeometry(b.r, 32, 16, 0, TAU, 0, Math.PI / 2), mat, [0, 0.32, 0]);
    cap.scale.y = style === "licorice" ? 1.1 : 0.55;
    ring(g, b.r - 0.035, 0.035, style === "licorice" ? 0xff5fa0 : 0xffd21a, [0, 0.31, 0]).rotation.x = Math.PI / 2;
    k.lamps[i] = { mat, hot: 0 };
  });
}

function drawPipes(k: SunKit): void {
  for (const p of k.hole.pipes) {
    const pts = p.path.map((q) => new THREE.Vector3(q[0], q[1] + 0.17, q[2]));
    const curve = new THREE.CurvePath<THREE.Vector3>();
    for (let i = 1; i < pts.length; i++) curve.add(new THREE.LineCurve3(pts[i - 1], pts[i]));
    const glass = std(k.look.accent, 0.25, { transparent: true, opacity: 0.72, depthWrite: false, side: THREE.DoubleSide, emissive: k.look.accent, emissiveIntensity: 0.12 });
    add(k.group, new THREE.TubeGeometry(curve, 160, 0.23, 20), glass).castShadow = false;
    // saturated rings and opaque collars so the tube reads as a tube
    const len = curve.getLength();
    for (let d = 0.6; d < len - 0.4; d += 0.9) {
      const pt = curve.getPointAt(d / len);
      const tan = curve.getTangentAt(d / len);
      const hoop = ring(k.group, 0.25, 0.045, 0xfff1d6, [pt.x, pt.y, pt.z]);
      hoop.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), tan);
    }
    for (const q of pts) ball(k.group, 0.07, k.look.accent, [q.x, q.y + 0.22, q.z]);
    for (const q of [p.path[0], p.path[p.path.length - 1]]) {
      // flat ring: the mouth's catch circle; upright ring: the pipe's end
      ring(k.group, p.r, 0.035, k.look.accent, [q[0], 0.025, q[2]]).rotation.x = Math.PI / 2;
      ring(k.group, 0.24, 0.06, 0xfff1d6, [q[0], 0.19, q[2]]);
      const collar = tube(k.group, 0.28, 0.28, 0.12, k.look.accent, [q[0], 0.19, q[2]]);
      collar.rotation.x = Math.PI / 2;
    }
  }
}

function drawLoop(k: SunKit): void {
  const l = k.hole.loop;
  if (!l) return;
  const g = new THREE.Group();
  k.group.add(g);
  const N = 96;
  const pos: number[] = [];
  const idx: number[] = [];
  const rails: THREE.Vector3[][] = [[], []];
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * TAU;
    const [x, y, z] = loopPoint(l, a);
    [-1, 1].forEach((s, j) => {
      pos.push(x + s * l.half, y + 0.012, z);
      rails[j].push(new THREE.Vector3(x + s * (l.half + 0.03), y + Math.cos(a) * 0.07, z + Math.sin(a) * 0.07));
    });
    if (i < N) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  add(g, geo, std(k.look.accent, 0.35, { side: THREE.DoubleSide }));
  const steel = std(0xf4f6ff, 0.25, { metalness: 0.6 });
  for (const r of rails) add(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(r), 120, 0.035, 8), steel);
  k.screens.push({ group: g, box: new THREE.Box3(new THREE.Vector3(l.x - 0.5, 0, l.z - 1.5), new THREE.Vector3(l.x + l.shift + 0.5, 2.6, l.z + 1.3)) });
}

/** A bakery mill facing the tee. The four turning sails themselves block the opening. */
function drawMill(k: SunKit, gate: SunLook["movers"][number]): void {
  const mill = new THREE.Group();
  k.group.add(mill);
  const cinnamon = std(0xc96520, 0.75);
  for (const poly of k.hole.islands) add(mill, blockGeometry(poly, 0, 1.25), cinnamon);
  box(mill, [3.42, 0.3, 1.66], 0x8b3a0f, [-0.45, 1.4, -7]);
  box(mill, [3.5, 0.1, 1.74], 0xffefcc, [-0.45, 1.59, -7]);
  // Recess the tapered tower so its wide skirt clears the blades.
  // Keep the opening and the shot collision plane where they are.
  const towerZ = -7.32;
  tube(mill, 0.6, 1.12, 1.45, 0xffd783, [0, 2.33, towerZ], 8);
  cone(mill, 0.83, 0.65, k.look.accent, [0, 3.36, towerZ], 8);
  box(mill, [0.42, 0.48, 0.08], 0x7a3c12, [0.42, 2.0, towerZ + .91]);

  // Cinnamon icing along the front of the two footings.
  for (const x of [-2.02, -0.73, 0.73, 1.12]) box(mill, [0.09, 1.22, 0.05], 0xffefcc, [x, 0.62, -6.18]);

  const sails = new THREE.Group();
  sails.name = "sunshine-mill-sails";
  sails.position.set(0, SUN_MILL.hub, SUN_MILL.z);
  mill.add(sails);
  const axle = tube(mill, 0.1, 0.1, SUN_MILL.z - towerZ, 0x6b3515, [0, SUN_MILL.hub, (SUN_MILL.z + towerZ) / 2]);
  axle.name = "mill-axle";
  axle.rotation.x = Math.PI / 2;
  const shape = new THREE.Shape();
  SUN_MILL.profile.forEach(([x, r], i) => (i ? shape.lineTo(x, -r) : shape.moveTo(x, -r)));
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: SUN_MILL.depth, bevelEnabled: false });
  geo.translate(0, 0, -SUN_MILL.depth / 2);
  const red = std(0xe8261f, 0.65);
  for (let i = 0; i < 4; i++) {
    const s = new THREE.Group();
    s.rotation.z = (i * TAU) / 4;
    sails.add(s);
    add(s, geo, red);
    const front = SUN_MILL.depth / 2 + 0.012;
    // Cream lattice cloth between the red edges.
    const cloth = new THREE.Shape();
    const inner: P[] = [[-0.16, 0.34], [0.16, 0.34], [0.35, 1.46], [0.21, 1.63], [-0.21, 1.63], [-0.35, 1.46]];
    inner.forEach(([x, r], j) => (j ? cloth.lineTo(x, -r) : cloth.moveTo(x, -r)));
    cloth.closePath();
    add(s, new THREE.ShapeGeometry(cloth), std(0xfff1cf, 0.8, { side: THREE.DoubleSide }), [0, 0, front]);
    box(s, [0.07, 1.62, 0.04], 0x7a3c12, [0, -0.88, front + 0.015]);
    for (const r of [0.55, 0.8, 1.05, 1.3, 1.52]) {
      const w = r <= 1.48 ? 0.16 + ((r - 0.34) / 1.12) * 0.19 : 0.3;
      box(s, [2 * w, 0.055, 0.035], 0x8b3a0f, [0, -r, front + 0.015]);
    }
  }
  tube(sails, 0.24, 0.24, 0.3, 0xffc21a, [0, 0, 0.07]).rotation.x = Math.PI / 2;
  ball(sails, 0.12, 0x8b3a0f, [0, 0, 0.2]);

  const face = std(0x25e05a, 0.4, { emissive: 0x25e05a, emissiveIntensity: 0.35 });
  add(mill, new THREE.CircleGeometry(0.3, 32), face, [-1.38, 0.78, -6.17]);
  for (const x of [-1.48, -1.28]) ball(mill, 0.04, 0x102010, [x, 0.87, -6.15]);
  const mouth = ring(mill, 0.14, 0.025, 0x102010, [-1.38, 0.75, -6.15], Math.PI);
  k.screens.push({ group: mill, box: new THREE.Box3(new THREE.Vector3(-2.15, 0, -7.8), new THREE.Vector3(1.75, 3.7, -5.9)) });

  const m = gate.motion;
  if (m.kind !== "gate") return;
  k.ticks.push((c) => {
    sails.rotation.z = sunshineMillAngle(m, c);
    const closed = sunshineSails(m, c).some((b) => b.ax < 90);
    face.color.setHex(closed ? 0xff3028 : 0x25e05a);
    face.emissive.copy(face.color);
    mouth.rotation.z = closed ? 0 : Math.PI;
    mouth.position.y = closed ? 0.63 : 0.75;
  });
}

function drawMovers(k: SunKit): void {
  let first = 0;
  for (const o of k.look.movers) {
    const index = first;
    first += o.polygon.length;
    if (o.style === "sails") {
      drawMill(k, o);
      continue;
    }
    const g = new THREE.Group();
    k.group.add(g);
    const inner = new THREE.Group();
    g.add(inner);
    const [a, b] = [o.polygon[0], o.polygon[1]];
    inner.position.set(-a[0], 0, -a[1]);
    barBlock(inner, o.polygon, 0.3, std(k.look.accent, 0.45));
    const [x, z] = centre(o.polygon);
    for (const dx of [-0.42, 0, 0.42]) box(inner, [0.18, 0.012, 0.3], 0xffffff, [x + dx, 0.308, z]);
    for (const dx of [-0.55, 0.55]) ball(inner, 0.09, 0xff2838, [x + dx, 0.38, z]);
    if (o.style === "ferry") {
      // a little ferry built on the moving deck: hull stripe, cabin, funnel, lifebuoy
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      // hull: dark blue sides with a white rubbing strake and a red boot stripe, bow and stern caps
      box(inner, [len + 0.1, 0.2, 0.46], 0x123f9e, [x, 0.12, z]);
      box(inner, [len + 0.12, 0.04, 0.48], 0xf6f6f2, [x, 0.2, z]);
      box(inner, [len + 0.12, 0.04, 0.48], 0xd8201a, [x, 0.04, z]);
      for (const sd of [-1, 1]) {
        const bow = cone(inner, 0.23, 0.36, 0x123f9e, [x + sd * (len / 2 + 0.2), 0.12, z], 4);
        bow.rotation.z = -sd * Math.PI / 2;
        bow.rotation.y = Math.PI / 4;
      }
      box(inner, [0.62, 0.42, 0.3], 0xfff6e0, [x - 0.2, 0.52, z]);
      box(inner, [0.7, 0.07, 0.38], 0xe8232b, [x - 0.2, 0.77, z]);
      // wheelhouse on top of the cabin, with windows
      box(inner, [0.34, 0.26, 0.28], 0xfff6e0, [x - 0.26, 0.93, z]);
      box(inner, [0.28, 0.12, 0.3], 0x2a8fe0, [x - 0.26, 0.95, z]);
      box(inner, [0.4, 0.04, 0.34], 0x1c3f8a, [x - 0.26, 1.08, z]);
      // railings along the deck edges
      for (const sd of [-1, 1]) {
        box(inner, [len, 0.025, 0.025], 0xf6f6f2, [x, 0.5, z + sd * 0.2]);
        for (let i = 0; i <= 4; i++) box(inner, [0.025, 0.2, 0.025], 0xf6f6f2, [x - len / 2 + (len * i) / 4, 0.4, z + sd * 0.2]);
      }
      for (const dx of [-0.38, -0.2, -0.02]) box(inner, [0.1, 0.14, 0.32], 0x3fb8ff, [x + dx, 0.56, z]);
      tube(inner, 0.07, 0.08, 0.36, 0xe8232b, [x + 0.36, 0.5, z], 12);
      tube(inner, 0.075, 0.075, 0.08, 0x1c1c22, [x + 0.36, 0.7, z], 12);
      const buoy = ring(inner, 0.1, 0.035, 0xff7a12, [x + len / 2 - 0.02, 0.42, z + 0.2]);
      buoy.rotation.y = Math.PI / 2;
    }
    const base = Math.atan2(b[1] - a[1], b[0] - a[0]);
    k.ticks.push((c) => {
      const bar = k.hole.movers(c)[index];
      g.visible = bar.ax < 90;
      g.position.set(bar.ax, 0, bar.az);
      g.rotation.y = base - Math.atan2(bar.bz - bar.az, bar.bx - bar.ax);
    });
  }
}

// ---- landmarks: built facing +z, about one unit in radius ------------------------------------

function landmark(kind: LandmarkKind, k: SunKit): THREE.Group {
  const g = new THREE.Group();
  const bob = (o: THREE.Object3D, amount = 0.06, speed = 2) => {
    const y = o.position.y;
    k.ticks.push((_c, t) => (o.position.y = y + Math.sin(t * speed) * amount));
  };
  const wave = (o: THREE.Object3D, base: number) => k.ticks.push((_c, t) => (o.rotation.z = base + Math.sin(t * 2.6) * 0.25));
  switch (kind) {
    case "chef": {
      ball(g, 0.6, 0xf0182f, [0, 0.8, 0], [1, 1.15, 0.9]);
      for (let i = 0; i < 14; i++) ball(g, 0.03, 0xffd93a, [Math.sin(i * 2.4) * 0.45, 0.4 + (i % 5) * 0.18, 0.46]);
      for (let i = 0; i < 6; i++) ball(g, 0.22, 0x159a32, [Math.sin(i) * 0.28, 1.46, Math.cos(i) * 0.28], [1, 0.25, 0.6]);
      tube(g, 0.27, 0.27, 0.32, 0xffffff, [0, 1.66, 0]);
      ball(g, 0.36, 0xffffff, [0, 1.92, 0], [1, 0.65, 1]);
      eyes(g, 0.19, 1.0, 0.5, 0.1);
      smile(g, 0.74, 0.55, 0.17);
      const arm = new THREE.Group();
      arm.position.set(-0.55, 0.85, 0.1);
      g.add(arm);
      tube(arm, 0.045, 0.045, 0.8, 0xc98a42, [0, 0.4, 0]);
      ball(arm, 0.16, 0xc98a42, [0, 0.85, 0], [1, 1.3, 0.4]);
      wave(arm, 0.4);
      for (let i = 0; i < 4; i++) {
        box(g, [0.65, 0.11, 0.65], 0xf0a52c, [0.9, 0.08 + i * 0.15, 0.15]).rotation.y = i * 0.25;
      }
      ball(g, 0.12, 0xf0182f, [0.9, 0.69, 0.15]);
      break;
    }
    case "dala": {
      tube(g, 1.05, 1.15, 0.2, 0x1758cd, [0, 0.1, 0]);
      const horse = k.dalaHorse(1.85, "#e0261c");
      horse.position.set(0, 0.2, 0);
      g.add(horse);
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * TAU;
        ball(g, 0.11, i % 2 ? 0xffc21a : 0xffe45a, [0.62 + Math.cos(a) * 0.26, 2.1 + Math.sin(a) * 0.05, Math.sin(a) * 0.2]);
      }
      break;
    }
    case "bee": {
      const boat = new THREE.Group();
      g.add(boat);
      ball(boat, 0.95, 0xffc400, [0, 0.55, 0], [1.2, 0.6, 0.8]);
      ring(boat, 0.82, 0.09, 0xf27516, [0, 0.9, 0]).rotation.x = Math.PI / 2;
      tube(boat, 0.14, 0.14, 0.55, 0xf27516, [-0.6, 1.25, -0.1]);
      ball(boat, 0.4, 0xffd21a, [0.1, 1.25, 0]);
      for (const y of [1.14, 1.34]) ring(boat, 0.38, 0.055, 0x1c1610, [0.1, y, 0]).rotation.x = Math.PI / 2;
      ball(boat, 0.32, 0xffd21a, [0.1, 1.82, 0.05]);
      eyes(boat, 0.11, 1.87, 0.34, 0.075);
      smile(boat, 1.73, 0.36, 0.1);
      for (const s of [-1, 1]) ball(boat, 0.34, 0xc8f2ff, [0.1 + s * 0.52, 1.45, -0.2], [1, 0.65, 0.15]).rotation.z = s * 0.5;
      for (let i = 0; i < 5; i++) cone(boat, 0.05, 0.2, 0xff9d00, [-0.06 + i * 0.08, 2.19, 0.05], 8);
      ball(boat, 0.22, 0x7ad9ff, [-0.55, 0.9, 0.62], [1, 1, 0.3]);
      bob(boat);
      break;
    }
    case "jelly": {
      const body = new THREE.Group();
      g.add(body);
      add(body, new THREE.SphereGeometry(0.85, 32, 18, 0, TAU, 0, Math.PI / 2), std(0x8a2be2, 0.15)).scale.y = 1.8;
      eyes(body, 0.25, 1.0, 0.66, 0.16);
      smile(body, 0.66, 0.82, 0.25);
      const bell = new THREE.Group();
      bell.position.set(0.95, 0.9, 0.2);
      body.add(bell);
      tube(bell, 0.16, 0.38, 0.5, 0xffc414, [0, 0.2, 0]);
      ball(bell, 0.18, 0xffc414, [0, 0.45, 0]);
      ball(bell, 0.1, 0xff337c, [0, -0.1, 0]);
      wave(bell, 0);
      k.ticks.push((_c, t) => body.scale.set(1 + 0.025 * Math.sin(t * 3), 1 - 0.035 * Math.sin(t * 3), 1));
      break;
    }
    case "puffin": {
      for (let i = 0; i < 4; i++) tube(g, 0.58 - i * 0.06, 0.64 - i * 0.06, 0.36, i % 2 ? 0xffffff : 0xee2a24, [0, 0.18 + i * 0.36, 0]);
      tube(g, 0.62, 0.55, 0.1, 0x14285c, [0, 1.49, 0]);
      ball(g, 0.35, 0x15151f, [0, 1.93, 0], [1, 1.2, 0.9]);
      ball(g, 0.27, 0xffffff, [0, 1.87, 0.17], [1, 1.2, 0.7]);
      ball(g, 0.26, 0x15151f, [0, 2.4, 0]);
      eyes(g, 0.11, 2.46, 0.22, 0.065);
      cone(g, 0.13, 0.38, 0xff7a12, [0, 2.33, 0.4]).rotation.x = Math.PI / 2;
      tube(g, 0.2, 0.22, 0.17, 0x1758cd, [0, 2.66, 0]);
      const arm = new THREE.Group();
      arm.position.set(0.33, 2.0, 0);
      g.add(arm);
      ball(arm, 0.14, 0x15151f, [0.18, 0.12, 0], [1.8, 0.6, 0.5]);
      wave(arm, 0.5);
      for (const [x, y, c] of [[0.85, 0.2, 0xff9215], [-0.85, 0.18, 0x008fe9], [0.82, 0.55, 0xffd21a]]) {
        box(g, [0.38, 0.32, 0.38], c, [x, y, 0.2]);
        box(g, [0.4, 0.33, 0.07], 0xffffff, [x, y, 0.2]);
      }
      break;
    }
    case "baker": {
      tube(g, 0.28, 0.55, 1.1, 0xff352b, [0, 0.55, 0]);
      box(g, [0.5, 0.75, 0.08], 0xffffff, [0, 0.55, 0.43]);
      ball(g, 0.38, 0xf5b47c, [0, 1.42, 0]);
      eyes(g, 0.13, 1.5, 0.33, 0.07);
      smile(g, 1.34, 0.38, 0.13);
      tube(g, 0.27, 0.27, 0.34, 0xffffff, [0, 1.87, 0]);
      ball(g, 0.36, 0xffffff, [0, 2.1, 0], [1, 0.65, 1]);
      tube(g, 0.42, 0.42, 0.05, 0xd8d8e0, [0.82, 1.12, 0.15]);
      tube(g, 0.05, 0.05, 0.55, 0xf5b47c, [0.5, 1.0, 0.12]).rotation.z = -1.2;
      for (let i = 0; i < 4; i++) {
        ring(g, 0.2 - i * 0.035, 0.09, 0xc9701c, [0.82, 1.22 + i * 0.17, 0.15]).rotation.x = Math.PI / 2;
        ball(g, 0.07, 0xfff0d0, [0.82, 1.29 + i * 0.17, 0.15]);
      }
      break;
    }
    case "bunny": {
      tube(g, 0.55, 0.62, 1.3, 0xff7015, [0, 0.95, 0]);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * TAU + Math.PI;
        const fin = box(g, [0.14, 0.75, 0.55], 0xe8232b, [Math.sin(a) * 0.68, 0.4, Math.cos(a) * 0.68]);
        fin.rotation.y = a;
      }
      ring(g, 0.34, 0.07, 0xffffff, [0, 1.05, 0.58]);
      ball(g, 0.31, 0x8be4ff, [0, 1.05, 0.48], [1, 1, 0.45]);
      tube(g, 0.45, 0.55, 0.14, 0xffffff, [0, 1.66, 0]);
      ball(g, 0.36, 0x2f6bff, [0, 2.02, 0]);
      for (const s of [-1, 1]) {
        ball(g, 0.11, 0x2f6bff, [s * 0.17, 2.52, 0], [1, 3, 0.7]).rotation.z = -s * 0.18;
        ball(g, 0.06, 0xff8ac0, [s * 0.17, 2.52, 0.07], [1, 3.5, 0.5]).rotation.z = -s * 0.18;
      }
      eyes(g, 0.13, 2.08, 0.31, 0.075);
      smile(g, 1.93, 0.35, 0.1);
      const flame = cone(g, 0.36, 0.55, 0xffd21a, [0, 0.12, 0]);
      flame.rotation.x = Math.PI;
      k.ticks.push((_c, t) => flame.scale.setScalar(0.9 + 0.12 * Math.sin(t * 11)));
      break;
    }
    case "otter": {
      // a big otter sitting up on a grey rock, holding a fish: brown fur, cream muzzle and belly, thick tail
      const fur = 0x8a5528;
      const dark = 0x5e3717;
      ball(g, 0.62, 0x8d8f92, [0, 0.3, 0], [1.5, 0.7, 1.2]);

      const b = new THREE.Group();
      b.position.y = 0.5;
      g.add(b);
      ball(b, 0.6, fur, [0, 0.7, 0], [0.95, 1.25, 0.85]);
      ball(b, 0.42, 0xd9b27a, [0, 0.6, 0.36], [0.85, 1.1, 0.5]);
      const tail = ball(b, 0.2, dark, [0.62, 0.12, -0.5], [0.9, 0.55, 2.6]);
      tail.rotation.y = -0.7;
      for (const sd of [-1, 1]) ball(b, 0.2, dark, [sd * 0.48, 0.08, 0.25], [1, 0.45, 1.6]);
      ball(b, 0.46, fur, [0, 1.78, 0.06], [1.1, 0.95, 1]);
      for (const sd of [-1, 1]) ball(b, 0.13, dark, [sd * 0.38, 2.12, -0.02]);
      ball(b, 0.27, 0xe6c898, [0, 1.64, 0.4], [1.3, 0.8, 0.8]);
      ball(b, 0.09, 0x1a100c, [0, 1.73, 0.64]);
      eyes(b, 0.19, 1.9, 0.4, 0.09);
      for (const sd of [-1, 1]) {
        for (let w = -1; w <= 1; w++) {
          const whisk = box(b, [0.34, 0.015, 0.015], 0xf4efe2, [sd * 0.36, 1.64 + w * 0.05, 0.52]);
          whisk.rotation.z = sd * w * 0.25;
        }
        const arm = ball(b, 0.16, fur, [sd * 0.34, 1.0, 0.44], [0.8, 1.4, 0.8]);
        arm.rotation.x = -0.6;
      }
      const fish = ball(b, 0.2, 0x9fc4d8, [0, 1.06, 0.64], [1.9, 0.7, 0.6]);
      fish.rotation.z = 0.2;
      cone(b, 0.14, 0.24, 0x7fa8c0, [0.44, 1.12, 0.64], 4).rotation.z = -Math.PI / 2;
      break;
    }
    case "dragon": {
      for (let i = 0; i < 7; i++) {
        const a = i * 0.62;
        const at: At = [-0.95 + i * 0.22, 0.3 + Math.max(0, i - 3) * 0.28, Math.sin(a) * 0.35];
        ball(g, 0.2 + i * 0.035, 0x26c852, at);
        cone(g, 0.08, 0.22, 0xffb900, [at[0], at[1] + 0.26 + i * 0.03, at[2]], 8);
      }
      const head = new THREE.Group();
      head.position.set(0.55, 1.65, 0.15);
      g.add(head);
      ball(head, 0.45, 0x26c852, [0, 0, 0]);
      ball(head, 0.28, 0x6fe07a, [0, -0.13, 0.36], [1.25, 0.8, 1]);
      eyes(head, 0.18, 0.14, 0.38, 0.11);
      smile(head, -0.14, 0.66, 0.14);
      for (const s of [-1, 1]) cone(head, 0.1, 0.38, 0xffb900, [s * 0.24, 0.5, -0.05], 10).rotation.z = -s * 0.3;
      bob(head, 0.08, 1.6);
      for (const s of [-1, 1]) {
        const wing = new THREE.Group();
        wing.position.set(0.25, 1.15, s * 0.2);
        g.add(wing);
        cone(wing, 0.45, 0.9, 0x7633cc, [-0.25, 0.35, s * 0.2], 3).scale.z = 0.2;
        k.ticks.push((_c, t) => (wing.rotation.x = s * (0.25 + 0.2 * Math.sin(t * 2.4))));
      }
      for (const [x, z] of [[-0.7, 0.75], [0.2, 0.85], [1.05, 0.6]]) ball(g, 0.17, 0xffc51a, [x, 0.22, z], [1, 1.3, 1]);
      break;
    }
  }
  return g;
}

// ---- scenery ----------------------------------------------------------------------------------

function scenery(k: SunKit, number: number): void {
  const r = rng(number * 31 + 4);
  const { at, radius } = k.look.landmark;
  const xs = k.hole.outlines.flat().map((p) => p[0]);
  const zs = k.hole.outlines.flat().map((p) => p[1]);
  const [x0, x1, z0, z1] = [Math.min(...xs) - 3, Math.max(...xs) + 3, Math.min(...zs) - 3, Math.max(...zs)];
  const cols = [k.look.accent, k.look.other, k.look.wall, 0xffffff];
  let n = 0;
  for (let tries = 0; tries < 600 && n < 5; tries++) {
    const x = x0 + r() * (x1 - x0);
    const z = z0 + r() * (z1 - z0);
    const d = awayFrom(k.hole, x, z);
    if (d < 0.8 || d > 3 || (z > -0.5 && Math.abs(x) < 3) || Math.hypot(x - at[0], z - at[1]) < radius * 1.5) continue;
    const c = cols[n % cols.length];
    const g = new THREE.Group();
    g.position.set(x, GROUND_Y, z);
    k.group.add(g);
    if (n % 3 === 0) {
      tube(g, 0.03, 0.03, 0.8, 0xffffff, [0, 0.4, 0], 8);
      ball(g, 0.25, c, [0, 0.95, 0], [1, 1, 0.35]);
      ring(g, 0.13, 0.035, 0xffffff, [0, 0.95, 0.09]);
    } else if (n % 3 === 1) {
      tube(g, 0.08, 0.11, 0.3, 0xfff2d8, [0, 0.15, 0], 12);
      ball(g, 0.27, c, [0, 0.32, 0], [1, 0.6, 1]);
    } else {
      ball(g, 0.22, c, [0, 0.21, 0]);
      ring(g, 0.215, 0.035, 0xffd21a, [0, 0.21, 0]).rotation.x = Math.PI / 2;
    }
    n++;
  }
}

/** The end of the ramp at the falls, and foam below it. */
function falls(k: SunKit): void {
  const shape = new THREE.Shape();
  shape.moveTo(-1.1, -0.12);
  for (let i = 0; i <= 20; i++) {
    const u = i / 20;
    shape.lineTo(-1.1 + 2.2 * u, 0.65 * Math.cos(Math.PI * (u - 0.5)) ** 2 - 0.01);
  }
  shape.lineTo(1.1, -0.12);
  add(k.group, new THREE.ExtrudeGeometry(shape, { depth: 0.04, bevelEnabled: false }), k.look.wall, [0, 0, -8.02]);
  const foam: THREE.Mesh[] = [];
  for (let i = 0; i < 14; i++) foam.push(ball(k.group, 0.09, 0xf2fbff, [-1.05 + i * 0.16, -0.05, -8.12], [1, 0.5, 1]));
  k.ticks.push((_c, t) => foam.forEach((m, i) => m.scale.setScalar(0.75 + 0.35 * Math.sin(t * 5 + i * 1.7))));
}

export function buildSunshine(k: SunKit, number: number): void {
  const milled = k.look.movers.some((m) => m.style === "sails");
  k.hole.islands.forEach((poly, i) => {
    const style = k.look.islands[i];
    if (!(milled && style === "footing")) decorateIsland(k.group, style, poly, k.look);
  });
  drawWater(k);
  drawBumpers(k);
  drawPipes(k);
  drawLoop(k);
  drawMovers(k);
  if (k.hole.id === "sun-dragon-falls") falls(k);

  const { kind, at, radius, facing } = k.look.landmark;
  const mark = landmark(kind, k);
  mark.position.set(at[0], GROUND_Y, at[1]);
  mark.scale.setScalar(radius);
  // (facing is a heading as the ball's: 0 is away from the tee)
  mark.rotation.y = Math.PI - (facing * Math.PI) / 180;
  k.group.add(mark);
  const s = radius * 1.25;
  k.open.push([[at[0] - s, at[1] - s], [at[0] + s, at[1] - s], [at[0] + s, at[1] + s], [at[0] - s, at[1] + s]]);
  scenery(k, number);
  buildBiome(k, number);
}
