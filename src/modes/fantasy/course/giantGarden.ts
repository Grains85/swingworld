// Jätteträdgården: a golf course in a back garden, played by someone the size of an ant.
//
// Everything a garden holds stands over the course at fifty times its size: blades of grass and
// flowers where another course has trees, a flowerpot or a watering can or a pair of wellies where
// another has a castle, ladybirds and snails and a lawn sprinkler out on the fairway, butterflies
// and bees overhead. This file builds all of it; courseFoliage.ts, courseLandmarks.ts and
// courseLivingWorld.ts call in here for the theme "giant-garden".
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { CourseField } from "./courseTerrain";
import type { CourseFeatureKind, SignatureLandmarkKind } from "./courseTypes";

type Disposables = { dispose(): void }[];
type Updaters = ((t: number) => void)[];
export type GardenPlace = { x: number; y: number; z: number; scale: number; rotY: number; lean: number; tint: number };

const mat = (d: Disposables, color: number, roughness = 0.72, extra: THREE.MeshStandardMaterialParameters = {}) => {
  const m = new THREE.MeshStandardMaterial({ color, roughness, metalness: 0, ...extra });
  d.push(m);
  return m;
};

/** A texture painted on a canvas, or nothing where there is no canvas (the headless tests). */
function painted(d: Disposables, w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): THREE.Texture | null {
  try {
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const c = canvas.getContext("2d");
    if (!c) return null;
    draw(c);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    d.push(tex);
    return tex;
  } catch {
    return null;
  }
}

/** Gives every vertex of a geometry one colour (so parts of different colours can be merged into one mesh). */
function tinted<T extends THREE.BufferGeometry>(geo: T, color: number, tip?: number): T {
  const pos = geo.attributes.position;
  const a = new THREE.Color(color);
  const b = tip === undefined ? a : new THREE.Color(tip);
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    lo = Math.min(lo, pos.getY(i));
    hi = Math.max(hi, pos.getY(i));
  }
  const arr = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    c.copy(a).lerp(b, hi > lo ? (pos.getY(i) - lo) / (hi - lo) : 0);
    arr.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute("color", new THREE.BufferAttribute(arr, 3));
  return geo;
}

/** Merges parts into one geometry (all made non-indexed, with the same attributes). */
function merged(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const flat = parts.map((p) => {
    const g = p.index ? p.toNonIndexed() : p;
    for (const name of Object.keys(g.attributes)) if (name !== "position" && name !== "normal" && name !== "color") g.deleteAttribute(name);
    return g;
  });
  const out = mergeGeometries(flat, false) ?? flat[0];
  for (const p of parts) p.dispose();
  return out;
}

/** One blade: a tapering strip that leans over as it rises. */
function bladeGeometry(height: number, width: number, bend: number, yaw: number, base = 0x2f8a2c, tip = 0x9bd94a): THREE.BufferGeometry {
  const seg = 7;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    const half = width * 0.5 * Math.pow(1 - t, 0.75) + 0.02;
    const y = height * (t - 0.12 * t * t);
    const z = bend * t * t;
    pos.push(-half, y, z, half, y, z);
    if (i < seg) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.rotateY(yaw);
  g.computeVertexNormals();
  return tinted(g, base, tip);
}

function place(mesh: THREE.InstancedMesh, i: number, x: number, y: number, z: number, rotY: number, sx: number, sy = sx, sz = sx, tiltX = 0, tiltZ = 0): void {
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(tiltX, rotY, tiltZ, "YXZ")),
    new THREE.Vector3(sx, sy, sz),
  );
  mesh.setMatrixAt(i, m);
}

function instanced(parent: THREE.Group, d: Disposables, geo: THREE.BufferGeometry, material: THREE.Material, count: number): THREE.InstancedMesh {
  d.push(geo);
  const mesh = new THREE.InstancedMesh(geo, material, Math.max(1, count));
  mesh.count = count;
  mesh.castShadow = true;
  mesh.frustumCulled = false;
  parent.add(mesh);
  return mesh;
}

// ---------------------------------------------------------------------------------------------
// The flora: what stands where another course has its trees
// ---------------------------------------------------------------------------------------------

export function buildGiantGardenFlora(parent: THREE.Group, places: GardenPlace[], d: Disposables): void {
  const grass = places.filter((p) => p.tint < 0.46);
  const daisies = places.filter((p) => p.tint >= 0.46 && p.tint < 0.62);
  const clocks = places.filter((p) => p.tint >= 0.62 && p.tint < 0.74);
  const tulips = places.filter((p) => p.tint >= 0.74 && p.tint < 0.88);
  const toadstools = places.filter((p) => p.tint >= 0.88);

  const leaf = mat(d, 0xffffff, 0.62, { vertexColors: true, side: THREE.DoubleSide });
  const solid = mat(d, 0xffffff, 0.6, { vertexColors: true });
  const tintOf = new THREE.Color();

  // grass: a clump of blades, each its own height and lean
  {
    const clump = merged([
      bladeGeometry(11, 1.5, 3.2, 0.2),
      bladeGeometry(13, 1.7, 2.2, 1.5),
      bladeGeometry(9, 1.3, 4.0, 2.7),
      bladeGeometry(12, 1.6, 2.8, 3.9),
      bladeGeometry(7.5, 1.2, 3.4, 5.1),
      bladeGeometry(10, 1.4, 1.6, 0.9),
    ]);
    const mesh = instanced(parent, d, clump, leaf, grass.length);
    grass.forEach((p, i) => {
      place(mesh, i, p.x, p.y - 0.2, p.z, p.rotY, p.scale * 1.05, p.scale * (0.9 + p.tint), p.scale * 1.05);
      mesh.setColorAt(i, tintOf.setHSL(0.27 + p.tint * 0.12, 0.55, 0.5 + p.lean));
    });
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  const stemGeo = () => {
    const g = new THREE.CylinderGeometry(0.16, 0.24, 1, 7);
    g.translate(0, 0.5, 0);
    return tinted(g, 0x2f7d2a, 0x6cb83c);
  };
  const stemTops: { p: GardenPlace; h: number }[] = [];
  const stemmed = [...daisies, ...clocks, ...tulips];
  {
    const stems = instanced(parent, d, stemGeo(), solid, stemmed.length);
    stemmed.forEach((p, i) => {
      const h = (daisies.includes(p) ? 10.5 : clocks.includes(p) ? 11.5 : 8) * p.scale;
      stemTops.push({ p, h });
      place(stems, i, p.x, p.y - 0.2, p.z, p.rotY, 1.5 * p.scale, h, 1.5 * p.scale, p.lean * 0.6, p.lean * 0.4);
    });
    // two long leaves at the foot of every stem
    const leaves = instanced(parent, d, merged([bladeGeometry(5.5, 2.4, 2.6, 0.4, 0x2a7a28, 0x62b53a), bladeGeometry(4.6, 2.2, 2.9, 3.4, 0x2a7a28, 0x62b53a)]), leaf, stemmed.length);
    stemmed.forEach((p, i) => place(leaves, i, p.x, p.y - 0.2, p.z, p.rotY + 1, p.scale));
  }
  const topOf = (p: GardenPlace): THREE.Vector3 => {
    const s = stemTops.find((x) => x.p === p);
    const h = s ? s.h : 8;
    // the stem leans, so its top is a little off the foot
    return new THREE.Vector3(p.x + Math.sin(p.lean * 0.4) * -h * 0.9, p.y - 0.2 + h * Math.cos(p.lean * 0.7), p.z + Math.sin(p.lean * 0.6) * h * 0.9);
  };

  // daisies: a yellow boss in a ring of white petals, turned a little to the sun
  if (daisies.length) {
    const parts: THREE.BufferGeometry[] = [];
    const boss = new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2);
    boss.scale(1, 0.55, 1);
    parts.push(tinted(boss, 0xf2b705, 0xffd83a));
    for (let k = 0; k < 16; k++) {
      const petal = new THREE.SphereGeometry(1, 8, 6);
      petal.scale(1.45, 0.1, 0.46);
      petal.translate(2.2, 0.05, 0);
      petal.rotateZ(-0.12);
      petal.rotateY((k / 16) * Math.PI * 2);
      parts.push(tinted(petal, 0xffffff));
    }
    const heads = instanced(parent, d, merged(parts), solid, daisies.length);
    daisies.forEach((p, i) => {
      const top = topOf(p);
      place(heads, i, top.x, top.y, top.z, p.rotY, 1.25 * p.scale, 1.25 * p.scale, 1.25 * p.scale, 0.5 + p.lean, p.lean);
    });
  }

  // dandelion clocks: a ball of down round a pale heart
  if (clocks.length) {
    const down = mat(d, 0xffffff, 0.9, { transparent: true, opacity: 0.46, depthWrite: false });
    const fluff = instanced(parent, d, new THREE.IcosahedronGeometry(1, 2), down, clocks.length);
    fluff.castShadow = false;
    const parts: THREE.BufferGeometry[] = [tinted(new THREE.SphereGeometry(0.34, 10, 8), 0xe9e2c4)];
    for (let k = 0; k < 46; k++) {
      // seeds: thin spokes out from the heart, each ending in a tuft
      const dir = new THREE.Vector3().setFromSphericalCoords(1, Math.acos(1 - (2 * (k + 0.5)) / 46), k * 2.399963);
      const spoke = new THREE.CylinderGeometry(0.012, 0.012, 0.92, 3);
      spoke.translate(0, 0.46, 0);
      spoke.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir));
      parts.push(tinted(spoke, 0xf4f1e6));
      const tuft = new THREE.OctahedronGeometry(0.11, 0);
      tuft.translate(dir.x * 0.94, dir.y * 0.94, dir.z * 0.94);
      parts.push(tinted(tuft, 0xffffff));
    }
    const hearts = instanced(parent, d, merged(parts), solid, clocks.length);
    clocks.forEach((p, i) => {
      const top = topOf(p);
      const s = 2.6 * p.scale;
      place(fluff, i, top.x, top.y + s * 0.5, top.z, p.rotY, s);
      place(hearts, i, top.x, top.y + s * 0.5, top.z, p.rotY, s);
    });
  }

  // tulips: a cup of six petals, each bed its own colour
  if (tulips.length) {
    const parts: THREE.BufferGeometry[] = [];
    for (let k = 0; k < 6; k++) {
      const petal = new THREE.SphereGeometry(1, 10, 8);
      petal.scale(0.78, 1.5, 0.3);
      petal.translate(0, 1.35, 0.62);
      petal.rotateX(-0.16);
      petal.rotateY((k / 6) * Math.PI * 2 + (k % 2) * 0.2);
      parts.push(tinted(petal, 0xd9d9d9, 0xffffff));
    }
    const cups = instanced(parent, d, merged(parts), solid, tulips.length);
    const colours = [0xe5263a, 0xff7ab8, 0xffc928, 0x9b4de0, 0xff7a1a, 0xffffff];
    tulips.forEach((p, i) => {
      const top = topOf(p);
      place(cups, i, top.x, top.y - 0.4, top.z, p.rotY, 1.5 * p.scale, 1.5 * p.scale, 1.5 * p.scale, p.lean * 0.6, p.lean * 0.4);
      cups.setColorAt(i, tintOf.setHex(colours[Math.floor(p.tint * 97) % colours.length]));
    });
    if (cups.instanceColor) cups.instanceColor.needsUpdate = true;
  }

  // toadstools: a red cap with white spots on a fat pale stalk
  if (toadstools.length) {
    const stalk = new THREE.LatheGeometry(
      [new THREE.Vector2(0, 0), new THREE.Vector2(1.05, 0), new THREE.Vector2(0.8, 1.2), new THREE.Vector2(0.66, 3.4), new THREE.Vector2(0.86, 4.3), new THREE.Vector2(0, 4.4)],
      16,
    );
    const cap = new THREE.SphereGeometry(3.1, 22, 12, 0, Math.PI * 2, 0, Math.PI / 2);
    cap.scale(1, 0.62, 1);
    cap.translate(0, 4.0, 0);
    const gills = new THREE.CircleGeometry(3.05, 22);
    gills.rotateX(Math.PI / 2);
    gills.translate(0, 4.02, 0);
    const parts: THREE.BufferGeometry[] = [tinted(stalk, 0xe9dcc0, 0xfaf3e2), tinted(cap, 0xb81a1a, 0xe8322a), tinted(gills, 0xf1e3c6)];
    for (let k = 0; k < 11; k++) {
      const a = k * 2.399963;
      const r = 0.5 + (k % 4) * 0.62;
      const spot = new THREE.SphereGeometry(0.3 + (k % 3) * 0.1, 8, 6);
      spot.scale(1, 0.32, 1);
      const y = 4.0 + Math.sqrt(Math.max(0, 1 - (r / 3.1) ** 2)) * 3.1 * 0.62;
      spot.translate(Math.cos(a) * r, y, Math.sin(a) * r);
      parts.push(tinted(spot, 0xfffaf0));
    }
    const mesh = instanced(parent, d, merged(parts), solid, toadstools.length);
    toadstools.forEach((p, i) => place(mesh, i, p.x, p.y - 0.3, p.z, p.rotY, 1.25 * p.scale, 1.25 * p.scale, 1.25 * p.scale, p.lean * 0.3, p.lean * 0.3));
  }
}

// ---------------------------------------------------------------------------------------------
// The landmarks: one garden thing, house-high, beside every green
// ---------------------------------------------------------------------------------------------

type Scale = number | [number, number, number];

function part(g: THREE.Object3D, d: Disposables, geo: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s: Scale = 1): THREE.Mesh {
  d.push(geo);
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, ry, rz);
  if (typeof s === "number") mesh.scale.setScalar(s);
  else mesh.scale.set(s[0], s[1], s[2]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  g.add(mesh);
  return mesh;
}

const lathe = (pts: [number, number][], seg = 28) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);

export function isGiantGardenLandmark(kind: SignatureLandmarkKind): boolean {
  return kind.startsWith("garden-");
}

export function buildGiantGardenLandmark(parent: THREE.Group, field: CourseField, kind: SignatureLandmarkKind, d: Disposables, updaters: Updaters): void {
  const gx = field.hole.greenPos[0];
  const gz = field.hole.greenPos[1];
  const side = field.hole.holeNumber % 2 === 0 ? 1 : -1;
  const far = kind === "garden-shed" ? 66 : 50;
  const lx = gx + side * (kind === "garden-shed" ? 44 : 34);
  const lz = gz - far;
  const ly = Math.max(field.sampleHeight(lx, lz), field.waterLevel + 0.4);
  const g = new THREE.Group();
  g.position.set(lx, ly - 0.5, lz);
  g.rotation.y = -side * 0.32;
  parent.add(g);

  if (kind === "garden-flowerpot") {
    const clay = mat(d, 0xc2643c, 0.86);
    const pot = part(g, d, lathe([[0, 0], [5.4, 0], [7.4, 12.2], [8.3, 12.4], [8.3, 14.2], [7.2, 14.2], [6.8, 13.2], [0, 13.2]]), clay);
    (pot.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    part(g, d, new THREE.CircleGeometry(6.9, 28), mat(d, 0x3b2a1e, 0.95), 0, 13.3, 0, -Math.PI / 2);
    // a geranium: stems, round leaves, heads of red flowers
    const stem = mat(d, 0x3d8a2e, 0.7);
    const leafM = mat(d, 0x4aa032, 0.66);
    const red = mat(d, 0xe0263c, 0.5);
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * Math.PI * 2 + 0.3;
      const out = k === 0 ? 0 : 3.4 + (k % 3) * 0.9;
      const h = 9 + (k % 4) * 2.2;
      const tilt = k === 0 ? 0 : 0.34 + (k % 2) * 0.12;
      const s = new THREE.Group();
      s.position.set(Math.cos(a) * out * 0.4, 13.2, Math.sin(a) * out * 0.4);
      s.rotation.set(0, -a, 0);
      s.rotateZ(-tilt);
      g.add(s);
      part(s, d, new THREE.CylinderGeometry(0.22, 0.32, h, 7), stem, 0, h / 2, 0);
      part(s, d, new THREE.IcosahedronGeometry(2.3, 1), red, 0, h + 1.2, 0, 0, 0, 0, [1, 0.8, 1]);
      for (let j = 0; j < 3; j++) part(s, d, new THREE.SphereGeometry(2.1, 12, 8), leafM, Math.cos(j * 2.1) * 2.2, h * (0.3 + j * 0.2), Math.sin(j * 2.1) * 2.2, 0.5, j, 0.3, [1, 0.1, 1]);
    }
  } else if (kind === "garden-watering-can") {
    const green = mat(d, 0x2f8f5b, 0.36, { metalness: 0.55 });
    const steel = mat(d, 0xb9c2c9, 0.3, { metalness: 0.8 });
    part(g, d, new THREE.CylinderGeometry(6.2, 6.6, 12, 30), green, 0, 6, 0);
    part(g, d, new THREE.TorusGeometry(6.2, 0.36, 8, 30), steel, 0, 12, 0, Math.PI / 2);
    part(g, d, new THREE.TorusGeometry(6.55, 0.36, 8, 30), steel, 0, 0.4, 0, Math.PI / 2);
    // spout, with its rose
    const spout = new THREE.Group();
    spout.position.set(5.4, 4.2, 0);
    spout.rotation.z = -0.82;
    g.add(spout);
    part(spout, d, new THREE.CylinderGeometry(0.85, 1.7, 15, 14), green, 0, 7.5, 0);
    part(spout, d, new THREE.CylinderGeometry(2.6, 1.1, 1.8, 18), steel, 0, 15.6, 0);
    // handles: one over the top, one down the back
    part(g, d, new THREE.TorusGeometry(5.0, 0.5, 8, 22, Math.PI), green, 0, 12, 0);
    part(g, d, new THREE.TorusGeometry(4.6, 0.5, 8, 22, Math.PI), green, -6.3, 6.4, 0, 0, 0, Math.PI / 2);
    // it drips
    const water = mat(d, 0x8fd6ff, 0.1, { transparent: true, opacity: 0.8, emissive: 0x2a7fb0, emissiveIntensity: 0.3 });
    const tip = new THREE.Vector3(5.4 + Math.sin(0.82) * 16.6, 4.2 + Math.cos(0.82) * 16.6, 0);
    const drops: THREE.Mesh[] = [];
    for (let k = 0; k < 16; k++) {
      const drop = part(g, d, new THREE.SphereGeometry(0.34, 8, 6), water, tip.x, tip.y, tip.z, 0, 0, 0, [1, 1.5, 1]);
      drop.castShadow = false;
      drops.push(drop);
    }
    updaters.push((t) => {
      drops.forEach((drop, k) => {
        const u = (t * 0.55 + k / drops.length) % 1;
        const a = k * 2.4;
        drop.position.set(tip.x + 1.2 + u * 5 + Math.cos(a) * 1.4, tip.y - u * u * tip.y, tip.z + Math.sin(a) * 1.6);
      });
    });
  } else if (kind === "garden-gnome") {
    const coat = mat(d, 0x2f6fd0, 0.7);
    const skin = mat(d, 0xf0b890, 0.75);
    const white = mat(d, 0xf6f4ee, 0.85);
    const red = mat(d, 0xd8262b, 0.62);
    const dark = mat(d, 0x2a2018, 0.8);
    for (const sx of [-1.7, 1.7]) part(g, d, new THREE.SphereGeometry(1.9, 14, 10), dark, sx, 1.0, 1.2, 0, 0, 0, [1, 0.6, 1.5]);
    part(g, d, lathe([[0, 0.8], [3.5, 0.8], [3.9, 3.4], [3.2, 6.6], [2.2, 8.2], [0, 8.4]]), coat);
    part(g, d, new THREE.TorusGeometry(3.75, 0.42, 8, 26), dark, 0, 3.6, 0, Math.PI / 2);
    part(g, d, new THREE.BoxGeometry(1.3, 1.1, 0.5), mat(d, 0xf2c230, 0.35, { metalness: 0.7 }), 0, 3.6, 3.8);
    for (const sx of [-1, 1]) {
      part(g, d, new THREE.CapsuleGeometry(0.9, 3.2, 6, 10), coat, sx * 3.5, 5.6, 0.5, 0.3, 0, sx * 0.42);
      part(g, d, new THREE.SphereGeometry(0.95, 12, 8), skin, sx * 4.3, 3.7, 1.3);
    }
    part(g, d, new THREE.SphereGeometry(2.5, 20, 14), skin, 0, 9.9, 0.2);
    part(g, d, new THREE.SphereGeometry(0.68, 12, 8), mat(d, 0xe89878, 0.7), 0, 9.7, 2.6);
    for (const sx of [-0.9, 0.9]) part(g, d, new THREE.SphereGeometry(0.24, 8, 6), dark, sx, 10.5, 2.3);
    part(g, d, new THREE.ConeGeometry(2.5, 4.8, 18), white, 0, 7.0, 1.6, Math.PI - 0.22);
    part(g, d, new THREE.SphereGeometry(2.55, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), white, 0, 9.4, 0.3, Math.PI, 0, 0, [1.02, 0.6, 1.02]);
    part(g, d, new THREE.ConeGeometry(2.7, 7.6, 20), red, 0, 14.6, -0.4, -0.12);
  } else if (kind === "garden-wellies") {
    const rubber = mat(d, 0xf2c417, 0.42);
    const sole = mat(d, 0x2b2a26, 0.9);
    const inside = mat(d, 0x4a3f12, 0.95);
    const boot = (x: number, z: number, ry: number, fallen: boolean) => {
      const b = new THREE.Group();
      b.position.set(x, fallen ? 3.2 : 0, z);
      b.rotation.set(0, ry, fallen ? 1.46 : 0);
      g.add(b);
      const shaft = part(b, d, lathe([[3.0, 3.6], [3.05, 9], [3.4, 13.4], [3.6, 13.6], [3.6, 14.2], [3.3, 14.2]]), rubber);
      (shaft.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
      part(b, d, new THREE.CircleGeometry(3.2, 22), inside, 0, 13.2, 0, -Math.PI / 2);
      part(b, d, new THREE.SphereGeometry(3.1, 18, 12), rubber, 0, 2.5, 2.4, 0, 0, 0, [1, 0.8, 1.9]);
      part(b, d, new THREE.SphereGeometry(3.05, 16, 10), rubber, 0, 3.4, 0, 0, 0, 0, [1, 0.9, 1]);
      part(b, d, new THREE.BoxGeometry(6.0, 0.9, 10.6), sole, 0, 0.45, 2.3);
      part(b, d, new THREE.BoxGeometry(5.6, 1.5, 3.4), sole, 0, 0.75, -1.4);
    };
    boot(-4, 0, 0.25, false);
    boot(6.5, 4, -0.9, true);
  } else if (kind === "garden-picnic-table") {
    const planks = painted(d, 256, 256, (c) => {
      c.fillStyle = "#b98a56";
      c.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 8; i++) {
        c.fillStyle = i % 2 ? "rgba(90,58,28,0.16)" : "rgba(255,230,190,0.1)";
        c.fillRect(0, i * 32, 256, 31);
        c.fillStyle = "rgba(60,38,18,0.6)";
        c.fillRect(0, i * 32 + 31, 256, 1);
      }
    });
    const wood = mat(d, planks ? 0xffffff : 0xb98a56, 0.8, planks ? { map: planks } : {});
    const gingham = painted(d, 128, 128, (c) => {
      c.fillStyle = "#ffffff";
      c.fillRect(0, 0, 128, 128);
      c.fillStyle = "rgba(214,40,48,0.55)";
      for (let i = 0; i < 4; i++) {
        c.fillRect(i * 32, 0, 16, 128);
        c.fillRect(0, i * 32, 128, 16);
      }
    });
    if (gingham) gingham.repeat.set(4, 3);
    const cloth = mat(d, gingham ? 0xffffff : 0xe66a70, 0.9, gingham ? { map: gingham } : {});
    part(g, d, new THREE.BoxGeometry(24, 1.0, 12), wood, 0, 10, 0);
    for (const sz of [-9, 9]) part(g, d, new THREE.BoxGeometry(24, 0.9, 3.6), wood, 0, 5.4, sz);
    for (const sx of [-9, 9]) {
      for (const sz of [-1, 1]) part(g, d, new THREE.BoxGeometry(1.2, 12.5, 1.4), wood, sx, 5.2, sz * 5.4, sz * 0.5);
      part(g, d, new THREE.BoxGeometry(1.2, 1.0, 22), wood, sx, 4.9, 0);
    }
    part(g, d, new THREE.BoxGeometry(16, 0.25, 12.5), cloth, -2, 10.65, 0);
    // what was left on it
    part(g, d, new THREE.SphereGeometry(2.1, 18, 14), mat(d, 0xd0262e, 0.35), -6, 12.8, 1.5, 0, 0, 0, [1, 0.92, 1]);
    part(g, d, new THREE.CylinderGeometry(0.12, 0.12, 1.2, 6), mat(d, 0x5a3b1e, 0.8), -6, 15.0, 1.5, 0, 0, 0.2);
    part(g, d, new THREE.CylinderGeometry(3.6, 2.6, 0.5, 26), mat(d, 0xf6f6f2, 0.3), 1.5, 11.0, -1);
    const cup = part(g, d, lathe([[1.3, 0], [1.9, 3.4], [1.7, 3.4], [1.15, 0.3], [0, 0.3]]), mat(d, 0x4a8fe0, 0.35), 7, 10.8, 2.5);
    (cup.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
  } else if (kind === "garden-shed") {
    const boards = painted(d, 256, 256, (c) => {
      c.fillStyle = "#8a5a36";
      c.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 8; i++) {
        c.fillStyle = i % 2 ? "rgba(40,22,10,0.2)" : "rgba(255,220,170,0.08)";
        c.fillRect(i * 32, 0, 31, 256);
        c.fillStyle = "rgba(30,16,8,0.7)";
        c.fillRect(i * 32 + 31, 0, 1, 256);
      }
    });
    if (boards) boards.repeat.set(3, 1);
    const wall = mat(d, boards ? 0xffffff : 0x8a5a36, 0.85, boards ? { map: boards } : {});
    const roof = mat(d, 0x3a4a44, 0.8);
    const trim = mat(d, 0xf1ead8, 0.7);
    part(g, d, new THREE.BoxGeometry(30, 22, 22), wall, 0, 11, 0);
    for (const sz of [-1, 1]) part(g, d, new THREE.BoxGeometry(33, 1.2, 15.5), roof, 0, 26.2, sz * 6.2, sz * 0.62);
    const gable = new THREE.BufferGeometry();
    gable.setAttribute("position", new THREE.Float32BufferAttribute([-11, 0, 0, 11, 0, 0, 0, 8.2, 0], 3));
    gable.setIndex([0, 1, 2, 2, 1, 0]);
    gable.computeVertexNormals();
    for (const sx of [-15, 15]) part(g, d, gable.clone(), wall, sx, 22, 0, 0, Math.PI / 2);
    gable.dispose();
    part(g, d, new THREE.BoxGeometry(7, 14, 0.5), mat(d, 0x5a3a22, 0.8), -6, 7, 11.1);
    part(g, d, new THREE.SphereGeometry(0.5, 10, 8), mat(d, 0xd9b24a, 0.3, { metalness: 0.8 }), -3.6, 7, 11.5);
    part(g, d, new THREE.BoxGeometry(8, 6.4, 0.4), mat(d, 0xfff2b0, 0.3, { emissive: 0xffd76a, emissiveIntensity: 0.55 }), 6.5, 12, 11.1);
    part(g, d, new THREE.BoxGeometry(8.8, 0.6, 0.7), trim, 6.5, 15.4, 11.2);
    part(g, d, new THREE.BoxGeometry(8.8, 0.6, 0.7), trim, 6.5, 8.6, 11.2);
    part(g, d, new THREE.BoxGeometry(0.5, 6.4, 0.7), trim, 6.5, 12, 11.2);
    // a rake and a spade against the wall
    part(g, d, new THREE.CylinderGeometry(0.3, 0.3, 19, 7), mat(d, 0xc79a5e, 0.8), 13, 9.5, 12.4, -0.12, 0, 0.1);
    part(g, d, new THREE.BoxGeometry(3.2, 4.4, 0.3), mat(d, 0x9aa3aa, 0.35, { metalness: 0.8 }), 13.9, 2.4, 13.5, -0.12, 0, 0.1);
  } else if (kind === "garden-birdbath") {
    const stone = mat(d, 0xbdb7a8, 0.92);
    const bowl = part(g, d, lathe([[0, 0], [4.8, 0], [4.6, 1.2], [2.0, 2.2], [1.5, 9.4], [2.4, 10.6], [7.0, 12.6], [7.2, 13.0], [6.6, 13.0], [2.2, 11.4], [0, 11.3]]), stone);
    (bowl.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    part(g, d, new THREE.CircleGeometry(6.2, 28), mat(d, 0x5fb8e6, 0.08, { transparent: true, opacity: 0.82, metalness: 0.2 }), 0, 12.5, 0, -Math.PI / 2).castShadow = false;
    // a robin on the rim
    const bird = new THREE.Group();
    bird.position.set(5.6, 13.9, 2.2);
    bird.rotation.y = -1.9;
    g.add(bird);
    const brown = mat(d, 0x7a5a3c, 0.8);
    part(bird, d, new THREE.SphereGeometry(1.5, 16, 12), brown, 0, 0.9, 0, 0, 0, 0, [1, 0.95, 1.25]);
    part(bird, d, new THREE.SphereGeometry(1.25, 14, 10), mat(d, 0xe8622a, 0.7), 0, 0.85, 0.72, 0, 0, 0, [0.9, 0.9, 0.9]);
    const head = part(bird, d, new THREE.SphereGeometry(0.95, 14, 10), brown, 0, 2.3, 0.75);
    part(head, d, new THREE.ConeGeometry(0.22, 0.8, 8), mat(d, 0x2a2018, 0.6), 0, 0, 1.15, Math.PI / 2);
    for (const sx of [-0.45, 0.45]) part(head, d, new THREE.SphereGeometry(0.14, 8, 6), mat(d, 0x111111, 0.3), sx, 0.25, 0.75);
    part(bird, d, new THREE.BoxGeometry(0.9, 0.18, 2.2), brown, 0, 1.2, -1.9, 0.5);
    updaters.push((t) => {
      // it dips to drink, and looks about
      const dip = Math.max(0, Math.sin(t * 0.9)) ** 6;
      bird.rotation.x = dip * 0.9;
      head.rotation.y = Math.sin(t * 2.3) * 0.5 * (1 - dip);
    });
  }
}

// ---------------------------------------------------------------------------------------------
// Out on the fairway: a ladybird to bounce off, a snail's shell to spring from, a sprinkler's jet
// ---------------------------------------------------------------------------------------------

export function isGiantGardenFeature(kind: CourseFeatureKind): boolean {
  return kind === "garden-ladybug" || kind === "garden-snail" || kind === "garden-sprinkler";
}

/** Builds the feature into `g` (which stands on the ground at the feature's spot) and returns what moves it. */
export function buildGiantGardenFeature(kind: CourseFeatureKind, g: THREE.Group, radius: number, d: Disposables): (t: number) => void {
  const r = radius;
  if (kind === "garden-ladybug") {
    const bug = new THREE.Group();
    g.add(bug);
    const red = mat(d, 0xe0201c, 0.22);
    const black = mat(d, 0x141414, 0.35);
    const shell = new THREE.SphereGeometry(1, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2);
    part(bug, d, shell, red, 0, 0.5, 0, 0, 0, 0, [r * 0.86, r * 0.66, r * 1.05]);
    part(bug, d, new THREE.TorusGeometry(r * 0.99, 0.05, 6, 22, Math.PI), black, 0, 0.5, 0, 0, Math.PI / 2, 0, [1.06, 0.67, 1]);
    for (const [sx, sz] of [[0.45, 0.45], [-0.45, 0.45], [0.55, -0.2], [-0.55, -0.2], [0.3, -0.72], [-0.3, -0.72]] as const) {
      const x = sx * r * 0.86;
      const z = sz * r * 1.05;
      const y = 0.5 + Math.sqrt(Math.max(0, 1 - sx * sx - sz * sz)) * r * 0.66;
      part(bug, d, new THREE.SphereGeometry(r * 0.17, 10, 8), black, x, y, z, 0, 0, 0, [1, 0.35, 1]);
    }
    const head = part(bug, d, new THREE.SphereGeometry(r * 0.42, 16, 12), black, 0, 0.75, r * 1.02);
    for (const sx of [-1, 1]) {
      part(head, d, new THREE.SphereGeometry(r * 0.09, 8, 6), mat(d, 0xa8a49a, 0.8), sx * r * 0.24, r * 0.12, r * 0.3);
      part(head, d, new THREE.CylinderGeometry(0.035, 0.035, r * 0.6, 5), black, sx * r * 0.16, r * 0.5, r * 0.22, 0.5, 0, -sx * 0.4);
    }
    const legs: THREE.Mesh[] = [];
    for (let k = 0; k < 6; k++) {
      const sx = k % 2 ? 1 : -1;
      legs.push(part(bug, d, new THREE.CylinderGeometry(0.06, 0.05, r * 0.75, 5), black, sx * r * 0.8, 0.3, (Math.floor(k / 2) - 1) * r * 0.55, 0, 0, sx * 1.05));
    }
    const phase = (g.position.x * 7 + g.position.z * 3) % 6.28;
    return (t) => {
      // it potters round in a small circle
      const a = t * 0.45 + phase;
      bug.position.set(Math.cos(a) * 0.9, 0, Math.sin(a) * 0.9);
      bug.rotation.y = -a;
      bug.position.y = Math.abs(Math.sin(t * 6 + phase)) * 0.05;
      legs.forEach((leg, k) => (leg.rotation.x = Math.sin(t * 6 + k * 1.1) * 0.5));
    };
  }
  if (kind === "garden-snail") {
    const snail = new THREE.Group();
    g.add(snail);
    const flesh = mat(d, 0xd9cf9e, 0.55);
    const shellM = mat(d, 0xc98a3a, 0.4);
    const band = mat(d, 0x6e431c, 0.5);
    const body = part(snail, d, new THREE.CapsuleGeometry(r * 0.28, r * 1.7, 8, 14), flesh, 0, r * 0.26, r * 0.1, Math.PI / 2);
    part(snail, d, new THREE.SphereGeometry(r * 0.8, 24, 16), shellM, 0, r * 0.95, -r * 0.25, 0, 0, 0, [0.6, 1, 1]);
    for (const sx of [-1, 1]) {
      // the whorl: rings lying on the shell's side, each where the shell is that wide
      for (const [k, rr] of [0.62, 0.4, 0.19].entries()) {
        part(snail, d, new THREE.TorusGeometry(r * rr, r * 0.035, 6, 26), band, sx * r * 0.6 * Math.sqrt(0.64 - rr * rr), r * (0.95 + k * 0.04), -r * (0.25 - k * 0.06), 0, Math.PI / 2);
      }
    }
    const head = part(snail, d, new THREE.SphereGeometry(r * 0.32, 14, 10), flesh, 0, r * 0.52, r * 1.05);
    const stalks: THREE.Mesh[] = [];
    for (const sx of [-1, 1]) {
      const stalk = part(head, d, new THREE.CylinderGeometry(0.04, 0.06, r * 0.6, 6), flesh, sx * r * 0.13, r * 0.42, r * 0.08, 0.25, 0, -sx * 0.3);
      part(stalk, d, new THREE.SphereGeometry(r * 0.075, 8, 6), mat(d, 0x18181a, 0.3), 0, r * 0.32, 0);
      stalks.push(stalk);
    }
    const phase = (g.position.x * 5 + g.position.z) % 6.28;
    return (t) => {
      body.scale.y = 1 + Math.sin(t * 1.1 + phase) * 0.06;
      head.position.z = r * (1.05 + Math.sin(t * 1.1 + phase) * 0.08);
      stalks.forEach((s, k) => (s.rotation.x = 0.25 + Math.sin(t * 1.7 + k * 2 + phase) * 0.22));
    };
  }
  // the sprinkler: a head that turns, throwing three jets
  const s = r / 2.4;
  const brass = mat(d, 0xd0a23c, 0.3, { metalness: 0.8 });
  const dark = mat(d, 0x2c3a2c, 0.6);
  part(g, d, new THREE.CylinderGeometry(1.2 * s, 1.5 * s, 0.4 * s, 18), dark, 0, 0.2 * s, 0);
  part(g, d, new THREE.CylinderGeometry(0.22 * s, 0.3 * s, 2.6 * s, 10), brass, 0, 1.6 * s, 0);
  const headG = new THREE.Group();
  headG.position.y = 3.0 * s;
  g.add(headG);
  part(headG, d, new THREE.SphereGeometry(0.42 * s, 12, 10), brass);
  const water = mat(d, 0xbfe9ff, 0.1, { transparent: true, opacity: 0.85, emissive: 0x3a9bd0, emissiveIntensity: 0.35 });
  const drops: { mesh: THREE.Mesh; arm: number; u: number }[] = [];
  for (let arm = 0; arm < 3; arm++) {
    const a = (arm / 3) * Math.PI * 2;
    part(headG, d, new THREE.CylinderGeometry(0.1 * s, 0.14 * s, 1.5 * s, 8), brass, Math.cos(a) * 0.7 * s, 0.1 * s, Math.sin(a) * 0.7 * s, 0, -a, -Math.PI / 2 + 0.3);
    for (let k = 0; k < 9; k++) {
      const mesh = part(headG, d, new THREE.SphereGeometry(0.16 * s, 7, 5), water);
      mesh.castShadow = false;
      drops.push({ mesh, arm, u: k / 9 });
    }
  }
  return (t) => {
    headG.rotation.y = t * 1.6;
    for (const drop of drops) {
      const u = (drop.u + t * 0.9) % 1;
      const a = (drop.arm / 3) * Math.PI * 2;
      const out = (1.4 + u * 6.2) * s;
      drop.mesh.position.set(Math.cos(a) * out, (0.3 + u * 4.2 - u * u * 5.6) * s, Math.sin(a) * out);
      drop.mesh.scale.setScalar(1 - u * 0.5);
    }
  };
}

// ---------------------------------------------------------------------------------------------
// What lives here: butterflies and bees over the fairway, ants in file through the rough,
// and the garden fence standing over it all at the far end
// ---------------------------------------------------------------------------------------------

export function buildGiantGardenLife(parent: THREE.Group, field: CourseField, rng: () => number, d: Disposables, updaters: Updaters, creatures = true): void {
  const { hole, bounds } = field;
  const [teeX, teeZ] = hole.teePos;
  const [gx, gz] = hole.greenPos;
  const hdg = field.teeHeading;
  const rightX = Math.cos(hdg);
  const rightZ = Math.sin(hdg);
  const fwdX = Math.sin(hdg);
  const fwdZ = -Math.cos(hdg);
  const length = Math.hypot(gx - teeX, gz - teeZ);
  const at = (forward: number, lateral: number): [number, number] => [teeX + fwdX * forward + rightX * lateral, teeZ + fwdZ * forward + rightZ * lateral];

  // the fence: white pickets, tree-high, across the far end of the garden
  {
    const paint = mat(d, 0xf4f1e8, 0.8);
    const picket = new THREE.CylinderGeometry(0.02, 3.2, 7, 4, 1);
    picket.rotateY(Math.PI / 4);
    picket.translate(0, 46.5, 0);
    const board = new THREE.BoxGeometry(4.5, 43, 0.8);
    board.translate(0, 21.5, 0);
    const geo = merged([board, picket]);
    const z = bounds.minZ - 46;
    const x0 = bounds.minX - 80;
    const x1 = bounds.maxX + 80;
    const n = Math.floor((x1 - x0) / 6);
    const fence = instanced(parent, d, geo, paint, n);
    fence.castShadow = false;
    const y = Math.min(field.sampleHeight(gx, bounds.minZ + 2), field.sampleHeight(gx, gz)) - 6;
    for (let i = 0; i < n; i++) place(fence, i, x0 + i * 6, y, z, 0, 1, 0.92 + ((i * 37) % 10) * 0.012, 1);
    for (const ry of [14, 34]) {
      const rail = part(parent, d, new THREE.BoxGeometry(x1 - x0, 3.2, 1.2), paint, (x0 + x1) / 2, y + ry, z - 0.9);
      rail.castShadow = false;
    }
  }
  if (!creatures) return;

  // butterflies
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, 0);
  wingShape.bezierCurveTo(0.4, 1.3, 1.9, 1.7, 2.1, 0.7);
  wingShape.bezierCurveTo(2.2, 0.1, 1.5, -0.1, 1.2, -0.2);
  wingShape.bezierCurveTo(1.7, -0.5, 1.5, -1.3, 0.8, -1.2);
  wingShape.bezierCurveTo(0.3, -1.1, 0.1, -0.5, 0, 0);
  const wingGeo = new THREE.ShapeGeometry(wingShape, 8);
  wingGeo.rotateX(-Math.PI / 2);
  d.push(wingGeo);
  const bodyM = mat(d, 0x2a2018, 0.7);
  const wingColours = [0xff8a1a, 0x3aa0ff, 0xffd428, 0xff5fa2, 0xffffff, 0x9b6bff];
  const count = 9;
  for (let k = 0; k < count; k++) {
    const wingM = mat(d, wingColours[k % wingColours.length], 0.6, { side: THREE.DoubleSide });
    const fly = new THREE.Group();
    part(fly, d, new THREE.CapsuleGeometry(0.14, 1.3, 4, 8), bodyM, 0, 0, 0, Math.PI / 2).castShadow = false;
    const wings: THREE.Object3D[] = [];
    for (const sx of [-1, 1]) {
      const hinge = new THREE.Group();
      const wing = new THREE.Mesh(wingGeo, wingM);
      wing.scale.set(sx, 1, 1);
      hinge.add(wing);
      fly.add(hinge);
      wings.push(hinge);
    }
    const [cx, cz] = at(length * (0.08 + (k / count) * 0.84), (k % 2 ? 1 : -1) * (9 + rng() * 16));
    const base = field.sampleHeight(cx, cz) + 4 + rng() * 6;
    const span = 7 + rng() * 9;
    const speed = 0.25 + rng() * 0.25;
    const phase = rng() * 6.28;
    fly.scale.setScalar(0.9 + rng() * 0.7);
    parent.add(fly);
    updaters.push((t) => {
      const a = t * speed + phase;
      const x = cx + Math.cos(a) * span;
      const z = cz + Math.sin(a * 1.7) * span * 0.6;
      fly.position.set(x, base + Math.sin(a * 2.3) * 1.6 + Math.sin(t * 9 + phase) * 0.25, z);
      fly.rotation.y = Math.atan2(-Math.sin(a) * span, Math.cos(a * 1.7) * 1.7 * span * 0.6);
      const flap = Math.sin(t * 11 + phase) * 0.75 + 0.35;
      wings[0].rotation.z = flap;
      wings[1].rotation.z = -flap;
    });
  }

  // bees: a few, busy round the flowers
  const yellow = mat(d, 0xf6c21c, 0.5);
  const stripe = mat(d, 0x1c1a16, 0.5);
  const gauze = mat(d, 0xe8f4ff, 0.2, { transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false });
  for (let k = 0; k < 5; k++) {
    const bee = new THREE.Group();
    part(bee, d, new THREE.SphereGeometry(0.6, 12, 10), yellow, 0, 0, 0, 0, 0, 0, [1, 1, 1.5]).castShadow = false;
    for (const sz of [-0.35, 0.15, 0.6]) part(bee, d, new THREE.TorusGeometry(0.56 * (1 - Math.abs(sz) * 0.35), 0.09, 6, 14), stripe, 0, 0, sz).castShadow = false;
    const wings = [-1, 1].map((sx) => {
      const w = part(bee, d, new THREE.CircleGeometry(0.6, 10), gauze, sx * 0.45, 0.5, 0, -Math.PI / 2, 0, 0, [1.4, 0.7, 1]);
      w.castShadow = false;
      return w;
    });
    const [cx, cz] = at(length * (0.15 + rng() * 0.7), (rng() < 0.5 ? -1 : 1) * (7 + rng() * 12));
    const base = field.sampleHeight(cx, cz) + 6 + rng() * 5;
    const phase = rng() * 6.28;
    parent.add(bee);
    updaters.push((t) => {
      const a = t * 1.3 + phase;
      bee.position.set(cx + Math.cos(a) * 3 + Math.sin(a * 3.1) * 1.2, base + Math.sin(a * 2.2) * 1.1, cz + Math.sin(a * 1.4) * 3);
      bee.rotation.y = -a;
      wings.forEach((w, i) => (w.rotation.y = (i ? -1 : 1) * Math.sin(t * 60) * 0.5));
    });
  }

  // ants, in file across the rough short of the green
  const antM = mat(d, 0x2a1a12, 0.45);
  const antGeo = merged([
    (() => { const b = new THREE.SphereGeometry(0.42, 10, 8); b.scale(1, 0.85, 1.35); b.translate(0, 0.62, -0.75); return b; })(),
    (() => { const b = new THREE.SphereGeometry(0.28, 8, 6); b.translate(0, 0.6, 0); return b; })(),
    (() => { const b = new THREE.SphereGeometry(0.34, 10, 8); b.translate(0, 0.68, 0.62); return b; })(),
    ...[-1, 1].flatMap((sx) => [-0.3, 0, 0.3].map((sz) => { const l = new THREE.CylinderGeometry(0.035, 0.035, 0.95, 4); l.rotateZ(sx * 0.9); l.translate(sx * 0.42, 0.34, sz); return l; })),
  ]);
  const ants = instanced(parent, d, antGeo, antM, 12);
  const [ax, az] = at(length * 0.62, -22);
  const [bx, bz] = at(length * 0.72, 22);
  updaters.push((t) => {
    for (let i = 0; i < 12; i++) {
      const u = (t * 0.035 + i / 12) % 1;
      const x = ax + (bx - ax) * u + Math.sin(u * 30 + i) * 0.5;
      const z = az + (bz - az) * u;
      place(ants, i, x, field.sampleHeight(x, z) + Math.abs(Math.sin(t * 9 + i)) * 0.04, z, Math.atan2(bx - ax, bz - az), 1.5);
    }
    ants.instanceMatrix.needsUpdate = true;
  });
}
