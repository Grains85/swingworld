// Shared cosy horse look, taken from Horse Forest Walk (forest/world.ts): the same cream birches,
// brown oaks with rounded green crowns, vivid vertex-coloured grass, soft-edged sandy paths,
// honey-brown wooden fences, bunting gate, hay bales and woodland animals.
// Horse Forest Walk itself is left untouched; this kit reproduces its palette and shapes so the
// other horse games can share one look.
import * as THREE from "three";
import { spawnWoodlandAnimal, type WoodlandAnimal } from "./animals";
import type { AnimalKind } from "./story";

export const COSY = {
  skyTop: 0x1c7cf0,
  skyBottom: 0xa9dcff,
  fog: 0xbfeaff,
  sun: 0xfff6d2,
  sunIntensity: 2.1,
  hemiSky: 0xdff5ff,
  hemiGround: 0x3b8a34,
  hemiIntensity: 1.35,
  grass: 0x52c93c,
  grassDark: 0x2d8e2c,
  path: 0xdfa968,
  birchTrunk: 0xf2ede4,
  oakTrunk: 0x6e4726,
  leafA: 0x42bf4a,
  leafB: 0x6fd24a,
  fencePost: 0xa86c36,
  fenceRail: 0xc98a4e,
  wood: 0x8c5528,
  woodLight: 0xb87b44,
  hay: 0xf2c94c,
  rock: 0x747e88,
  flowers: [0xfef08a, 0xff6b9d, 0x60a5fa, 0xfb923c, 0xffffff],
  bunting: [0xff4d6d, 0xfacc15, 0x38bdf8, 0x4ade80, 0xc084fc],
} as const;

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function cosyStd(color: number, roughness = 0.78, emissive = 0x000000, emissiveIntensity = 0): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.04, emissive, emissiveIntensity });
}

/** The Forest Walk gradient sky dome (follows the camera so it never shows an edge or seam). */
export class CosySky extends THREE.Mesh {
  constructor(radius = 460) {
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        topColor: { value: new THREE.Color(COSY.skyTop) },
        bottomColor: { value: new THREE.Color(COSY.skyBottom) },
      },
      vertexShader: `
        varying vec3 vLocalPos;
        void main() {
          vLocalPos = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 bottomColor;
        varying vec3 vLocalPos;
        void main() {
          float h = clamp(normalize(vLocalPos).y * 1.45 + 0.12, 0.0, 1.0);
          gl_FragColor = vec4(mix(bottomColor, topColor, pow(h, 0.65)), 1.0);
        }
      `,
    });
    super(new THREE.SphereGeometry(radius, 24, 16), mat);
    this.name = "CosySky";
    this.frustumCulled = false;
    this.renderOrder = -10;
    this.onBeforeRender = (_r, _s, camera) => {
      this.position.copy(camera.position);
      this.updateMatrixWorld(true);
    };
  }
}

/**
 * Turns a horse-game scene into the Forest Walk midday look: removes the golden photo sky /
 * environment / post grade, the second sky dome and horizon hills, and applies the template's
 * sky, fog and light colours. Existing lights are recoloured (positions and shadows kept).
 */
export function applyCosyAtmosphere(scene: THREE.Scene, opts: { fogNear?: number; fogFar?: number; sky?: boolean } = {}): CosySky | null {
  scene.background = null;
  scene.environment = null;
  delete scene.userData.__aaaPost;
  delete scene.userData.__aaaSkyApplied;
  scene.fog = new THREE.Fog(COSY.fog, opts.fogNear ?? 70, opts.fogFar ?? 260);
  for (const child of [...scene.children]) {
    if (child.userData?.proceduralSkyDome || /^atmosphere-/.test(child.name)) child.visible = false;
  }
  let hasHemi = false;
  let hasSun = false;
  for (const child of scene.children) {
    const l = child as THREE.Light;
    if ((l as THREE.HemisphereLight).isHemisphereLight) {
      const h = l as THREE.HemisphereLight;
      h.color.setHex(COSY.hemiSky);
      h.groundColor.setHex(COSY.hemiGround);
      h.intensity = COSY.hemiIntensity;
      hasHemi = true;
    } else if ((l as THREE.DirectionalLight).isDirectionalLight && !hasSun) {
      const s = l as THREE.DirectionalLight;
      s.color.setHex(COSY.sun);
      s.intensity = COSY.sunIntensity;
      // High midday sun: short, soft shadows, never dark bands across the play area.
      const len = Math.hypot(s.position.x, s.position.z) || 1;
      const horiz = Math.min(len, s.position.y * 0.55);
      s.position.x *= horiz / len;
      s.position.z *= horiz / len;
      if (s.shadow) s.shadow.intensity = 0.55;
      hasSun = true;
    } else if ((l as THREE.DirectionalLight).isDirectionalLight) {
      // fill / rim lights: keep them gentle and neutral
      l.intensity = Math.min(l.intensity, 0.45);
    }
  }
  if (!hasHemi) scene.add(new THREE.HemisphereLight(COSY.hemiSky, COSY.hemiGround, COSY.hemiIntensity));
  if (!hasSun) {
    const s = new THREE.DirectionalLight(COSY.sun, COSY.sunIntensity);
    s.position.set(-10, 30, -8);
    scene.add(s);
  }
  if (opts.sky === false) return null;
  const sky = new CosySky();
  scene.add(sky);
  return sky;
}

/** Call from render(): undoes the photo-sky tone mapping if another mode left it, keeps default look. */
export function cosyRender(renderer: THREE.WebGLRenderer, scene: THREE.Scene): void {
  instanceCosyDecor(scene);
  if (scene.environment) scene.environment = null;
  if (scene.background && (scene.background as THREE.Texture).isTexture) scene.background = null;
  if (renderer.toneMappingExposure !== 1.12) renderer.toneMappingExposure = 1.12;
}

export type GroundPatch =
  | { kind: "rect"; minX: number; maxX: number; minZ: number; maxZ: number; color?: number; feather?: number }
  | { kind: "circle"; x: number; z: number; r: number; color?: number; feather?: number }
  | { kind: "path"; points: { x: number; z: number }[]; halfWidth: number; color?: number; feather?: number };

function distToSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const l2 = dx * dx + dz * dz;
  let t = l2 > 0 ? ((px - ax) * dx + (pz - az) * dz) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

/**
 * Forest Walk ground: vertex-coloured vivid grass with soft large-scale variation, plus optional
 * sandy areas / paths with soft edges (same blend as the template path).
 */
export function buildCosyGround(opts: {
  size?: number;
  centerX?: number;
  centerZ?: number;
  y?: number;
  patches?: GroundPatch[];
  grass?: number;
  grassDark?: number;
  segments?: number;
  /** Gentle rolling hills outside the flat play area (visual only). */
  hills?: { flat: (x: number, z: number) => number; amplitude?: number };
} = {}): THREE.Mesh {
  const size = opts.size ?? 520;
  const seg = opts.segments ?? 150;
  const cx = opts.centerX ?? 0;
  const cz = opts.centerZ ?? 0;
  const geo = new THREE.PlaneGeometry(size, size, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const cGrass = new THREE.Color(opts.grass ?? COSY.grass);
  const cDark = new THREE.Color(opts.grassDark ?? COSY.grassDark);
  const cTmp = new THREE.Color();
  const cPatch = new THREE.Color();
  const patches = opts.patches ?? [];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + cx;
    const z = pos.getZ(i) + cz;
    let hill = 0;
    if (opts.hills) {
      const d = opts.hills.flat(x, z);
      const k = Math.max(0, Math.min(1, d / 18));
      const amp = opts.hills.amplitude ?? 4.2;
      hill = k * k * (3 - 2 * k) * amp * (0.55 + 0.45 * Math.sin(x * 0.045 + 0.8) * Math.cos(z * 0.038) + 0.25 * Math.sin(x * 0.11 - z * 0.07));
      pos.setY(i, hill);
    }
    const noise = Math.sin(x * 0.23 + z * 0.17) * 0.5 + 0.5;
    const noise2 = Math.sin(x * 0.071 - z * 0.093 + 1.7) * 0.5 + 0.5;
    cTmp.copy(cGrass).lerp(cDark, noise * 0.3 + noise2 * 0.14);
    if (hill > 0.6) cTmp.lerp(cDark, Math.min(0.35, (hill - 0.6) * 0.12));
    for (const p of patches) {
      let inside: number; // 0 = fully patch colour, 1 = fully grass
      const feather = p.feather ?? 1.1;
      if (p.kind === "rect") {
        const dx = Math.max(p.minX - x, x - p.maxX);
        const dz = Math.max(p.minZ - z, z - p.maxZ);
        const d = Math.max(dx, dz); // negative inside
        inside = Math.max(0, Math.min(1, (d + feather) / feather));
      } else if (p.kind === "circle") {
        const d = Math.hypot(x - p.x, z - p.z) - p.r;
        inside = Math.max(0, Math.min(1, (d + feather) / feather));
      } else {
        let d = Infinity;
        for (let k = 0; k < p.points.length - 1; k++) {
          d = Math.min(d, distToSegment(x, z, p.points[k].x, p.points[k].z, p.points[k + 1].x, p.points[k + 1].z));
        }
        const edge0 = p.halfWidth - feather;
        inside = Math.max(0, Math.min(1, (d - edge0) / feather));
      }
      if (inside < 1) {
        cPatch.setHex(p.color ?? COSY.path);
        const e = inside * inside;
        cTmp.copy(cPatch).lerp(cTmp, e);
      }
    }
    colors[i * 3] = cTmp.r;
    colors[i * 3 + 1] = cTmp.g;
    colors[i * 3 + 2] = cTmp.b;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0.02 }));
  mesh.position.set(cx, opts.y ?? -0.01, cz);
  mesh.receiveShadow = true;
  mesh.name = "CosyGround";
  return mesh;
}

const birchTrunkGeo = new THREE.CylinderGeometry(0.18, 0.26, 5.2, 7);
const oakTrunkGeo = new THREE.CylinderGeometry(0.28, 0.42, 4.6, 8);
const canopyGeo = new THREE.DodecahedronGeometry(2.1, 1);
const rockGeo = new THREE.DodecahedronGeometry(0.85, 0);
const flowerGeo = new THREE.SphereGeometry(0.16, 6, 6);
void flowerGeo;

let flowerMerged: THREE.BufferGeometry | null = null;
let flowerVertexMat: THREE.MeshStandardMaterial | null = null;
const flowerMatCache = new Map<number, THREE.MeshStandardMaterial>();
/**
 * A small wildflower that reads as a flower, not a stray golf ball: thin green stem,
 * leafy base and a rounded petal head with a yellow centre. Built as ONE vertex-coloured
 * mesh so thousands of flowers cost one draw call each (no per-petal meshes).
 * Vertex colours are multiplied by the material colour (petal colour).
 */
function flowerGeometry(): THREE.BufferGeometry {
  if (flowerMerged) return flowerMerged;
  const geos: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, color: THREE.Color, pos: [number, number, number], scale: [number, number, number], rotY = 0) => {
    const ng = g.index ? g.toNonIndexed() : g.clone();
    ng.scale(scale[0], scale[1], scale[2]);
    ng.rotateY(rotY);
    ng.translate(pos[0], pos[1], pos[2]);
    const n = ng.attributes.position.count;
    const cols = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { cols[i * 3] = color.r; cols[i * 3 + 1] = color.g; cols[i * 3 + 2] = color.b; }
    ng.setAttribute("color", new THREE.BufferAttribute(cols, 3));
    ng.deleteAttribute("uv");
    geos.push(ng);
  };
  const petal = new THREE.SphereGeometry(0.11, 5, 3);
  const stem = new THREE.CylinderGeometry(0.018, 0.024, 0.34, 4);
  const green = new THREE.Color(0x3f9a32);
  const yellow = new THREE.Color(0xffd23f);
  const white = new THREE.Color(0xffffff);
  add(stem, green.clone().multiplyScalar(1.6), [0, 0.17, 0], [1, 1, 1]);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.4;
    add(petal, green.clone().multiplyScalar(1.6), [Math.cos(a) * 0.12, 0.07, Math.sin(a) * 0.12], [1.3, 0.35, 0.7], -a);
  }
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    add(petal, white, [Math.cos(a) * 0.09, 0.36, Math.sin(a) * 0.09], [0.85, 0.7, 0.85]);
  }
  add(petal, yellow, [0, 0.43, 0], [0.45, 0.4, 0.45]);
  flowerMerged = mergeFlowerGeometries(geos);
  return flowerMerged;
}

function mergeFlowerGeometries(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  // Reuse identical vertices: the merged flower is drawn thousands of times.
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const index: number[] = [];
  const lookup = new Map<string, number>();
  for (const g of geos) {
    const p = g.attributes.position;
    const n = g.attributes.normal;
    const c = g.attributes.color;
    for (let i = 0; i < p.count; i++) {
      const v = [p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i), c.getX(i), c.getY(i), c.getZ(i)];
      const key = v.map((x) => x.toFixed(5)).join(",");
      let id = lookup.get(key);
      if (id === undefined) {
        id = pos.length / 3;
        lookup.set(key, id);
        pos.push(v[0], v[1], v[2]);
        nor.push(v[3], v[4], v[5]);
        col.push(v[6], v[7], v[8]);
      }
      index.push(id);
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  out.setIndex(index);
  return out;
}

export function buildCosyFlower(mat: THREE.Material): THREE.Mesh {
  if (!flowerVertexMat) flowerVertexMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
  const key = (mat as THREE.MeshStandardMaterial).color.getHex();
  let m = flowerMatCache.get(key);
  if (!m) {
    m = flowerVertexMat.clone();
    m.color.copy((mat as THREE.MeshStandardMaterial).color);
    flowerMatCache.set(key, m);
  }
  const fl = new THREE.Mesh(flowerGeometry(), m);
  fl.name = "CosyFlower";
  return fl;
}


let sharedMats: null | {
  birch: THREE.MeshStandardMaterial;
  oak: THREE.MeshStandardMaterial;
  leafA: THREE.MeshStandardMaterial;
  leafB: THREE.MeshStandardMaterial;
  leafC: THREE.MeshStandardMaterial;
  rock: THREE.MeshStandardMaterial;
  flowers: THREE.MeshStandardMaterial[];
} = null;
function mats() {
  if (!sharedMats) {
    sharedMats = {
      birch: cosyStd(COSY.birchTrunk, 0.82),
      oak: cosyStd(COSY.oakTrunk, 0.92),
      leafA: cosyStd(COSY.leafA, 0.78),
      leafB: cosyStd(COSY.leafB, 0.78),
      leafC: cosyStd(0x55c93f, 0.78),
      rock: cosyStd(COSY.rock, 0.88),
      flowers: COSY.flowers.map((c) => cosyStd(c, 0.6)),
    };
  }
  return sharedMats;
}

/** Bright white Nordic birch, exactly as in the Forest Walk birch stretch. */
export function buildCosyBirch(leaf: "a" | "b" | "c" = "a"): THREE.Group {
  const m = mats();
  const tree = new THREE.Group();
  const tr = new THREE.Mesh(birchTrunkGeo, m.birch);
  tr.position.y = 2.6;
  tr.castShadow = true;
  tree.add(tr);
  const c1 = new THREE.Mesh(canopyGeo, leaf === "a" ? m.leafA : leaf === "b" ? m.leafB : m.leafC);
  c1.position.set(0, 5.4, 0);
  c1.scale.set(0.95, 1.15, 0.95);
  const c2 = new THREE.Mesh(canopyGeo, leaf === "b" ? m.leafC : m.leafB);
  c2.position.set(0.55, 4.5, 0.2);
  c2.scale.set(0.62, 0.7, 0.62);
  c1.castShadow = true;
  tree.add(c1, c2);
  const c3 = new THREE.Mesh(canopyGeo, leaf === "c" ? m.leafA : m.leafC);
  c3.position.set(-0.6, 4.7, -0.15);
  c3.scale.set(0.58, 0.66, 0.58);
  tree.add(c3);
  // small charcoal bark marks on the cream trunk
  const markMat = birchMarkMat();
  for (const [my, ma, mw] of [[1.3, 0.4, 0.2], [2.4, 2.3, 0.26], [3.3, 4.1, 0.18], [4.1, 1.2, 0.22]] as const) {
    const r = 0.25 - (my / 5.2) * 0.07;
    const mark = new THREE.Mesh(barkMarkGeometry(mw), markMat);
    mark.position.set(Math.sin(ma) * (r + 0.01), my, Math.cos(ma) * (r + 0.01));
    mark.rotation.y = ma;
    mark.name = "CosyBarkMark";
    // attach to the trunk so the mark always follows it (and hides with it on crown-only canopy lobes)
    mark.position.y = my - 2.6;
    tr.add(mark);
  }
  return tree;
}

const barkMarkGeos = new Map<number, THREE.BoxGeometry>();
function barkMarkGeometry(width: number): THREE.BoxGeometry {
  let g = barkMarkGeos.get(width);
  if (!g) { g = new THREE.BoxGeometry(width, 0.09, 0.05); barkMarkGeos.set(width, g); }
  return g;
}

let birchMark: THREE.MeshStandardMaterial | null = null;
function birchMarkMat() {
  if (!birchMark) birchMark = cosyStd(0x3a3a3a, 0.9);
  return birchMark;
}

/** Lush brown oak with a rounded green crown, as in Forest Walk. */
export function buildCosyOak(leaf: "a" | "b" | "c" = "b"): THREE.Group {
  const m = mats();
  const tree = new THREE.Group();
  const tr = new THREE.Mesh(oakTrunkGeo, m.oak);
  tr.position.y = 2.3;
  tr.castShadow = true;
  tree.add(tr);
  const c1 = new THREE.Mesh(canopyGeo, leaf === "a" ? m.leafA : leaf === "b" ? m.leafB : m.leafC);
  c1.position.set(0, 5.1, 0);
  c1.scale.set(1.25, 1.0, 1.2);
  c1.castShadow = true;
  tree.add(c1);
  const o2 = new THREE.Mesh(canopyGeo, leaf === "b" ? m.leafC : m.leafB);
  o2.position.set(1.15, 4.35, 0.35);
  o2.scale.set(0.78, 0.68, 0.76);
  const o3 = new THREE.Mesh(canopyGeo, leaf === "a" ? m.leafB : m.leafA);
  o3.position.set(-1.05, 4.5, -0.3);
  o3.scale.set(0.72, 0.64, 0.72);
  const o4 = new THREE.Mesh(canopyGeo, m.leafC);
  o4.position.set(0.2, 6.05, -0.2);
  o4.scale.set(0.7, 0.6, 0.7);
  tree.add(o2, o3, o4);
  return tree;
}

export function buildCosyTree(rand: () => number): THREE.Group {
  const leaf = (["a", "b", "c"] as const)[Math.floor(rand() * 3)];
  // About a third of the trees are birches, chosen so trunks stay visible: crown lifted a little.
  const birch = rand() < 0.36;
  const tree = birch ? buildCosyBirch(leaf) : buildCosyOak(leaf);
  varyCosyCrown(tree, rand, birch);
  return tree;
}

/** Vary crown shape and size by 15-30% and, for birches, lift the crown so the white trunk shows. */
function varyCosyCrown(tree: THREE.Group, rand: () => number, birch: boolean): void {
  const trunk = tree.children[0];
  for (const ch of tree.children) {
    if (ch === trunk) continue;
    const w = 0.85 + rand() * 0.3;
    const h = 0.85 + rand() * 0.3;
    ch.scale.x *= w;
    ch.scale.z *= 0.85 + rand() * 0.3;
    ch.scale.y *= h;
    ch.position.x *= 0.85 + rand() * 0.3;
    if (birch) ch.position.y += 0.55 + rand() * 0.35;
  }
  if (birch) {
    trunk.scale.y *= 1.12;
    trunk.scale.x *= 1.25;
    trunk.scale.z *= 1.25;
    trunk.position.y *= 1.12;
  }
}

/** Honey-brown round-post fence run (the Forest Walk start paddock style). */
export function buildCosyFence(x1: number, z1: number, x2: number, z2: number, spacing = 3.2): THREE.Group {
  const g = new THREE.Group();
  const postMat = cosyStd(COSY.fencePost, 0.85);
  const railMat = cosyStd(COSY.fenceRail, 0.82);
  const len = Math.hypot(x2 - x1, z2 - z1);
  const n = Math.max(1, Math.round(len / spacing));
  const yaw = Math.atan2(x2 - x1, z2 - z1);
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 1.35, 6), postMat);
    post.position.set(x1 + (x2 - x1) * t, 0.65, z1 + (z2 - z1) * t);
    post.castShadow = true;
    g.add(post);
    if (i < n) {
      for (const h of [1.0, 0.55]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, len / n + 0.04), railMat);
        rail.position.set(x1 + (x2 - x1) * (t + 0.5 / n), h, z1 + (z2 - z1) * (t + 0.5 / n));
        rail.rotation.y = yaw;
        g.add(rail);
      }
    }
  }
  g.name = "CosyFence";
  return g;
}

/** Recolours existing white/painted fence or rail meshes to honey-brown wood, keeping their geometry. */
export function tintToCosyWood(root: THREE.Object3D, opts: { whiteOnly?: boolean } = {}): void {
  const post = new THREE.Color(COSY.fencePost);
  const rail = new THREE.Color(COSY.fenceRail);
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of list) {
      const sm = m as THREE.MeshStandardMaterial;
      if (!sm || !sm.color) continue;
      const c = sm.color;
      const max = Math.max(c.r, c.g, c.b);
      const min = Math.min(c.r, c.g, c.b);
      const isWhite = max > 0.8 && max - min < 0.08;
      if (opts.whiteOnly !== false && !isWhite) continue;
      sm.color.copy(mesh.geometry?.type === "BoxGeometry" && (mesh.geometry as THREE.BoxGeometry).parameters?.height > 0.5 ? post : rail);
      if (sm.map) sm.map = null;
      sm.roughness = 0.84;
      sm.needsUpdate = true;
    }
  });
}

export function buildCosyHayBale(): THREE.Mesh {
  const hay = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 1.1, 12), cosyStd(COSY.hay, 0.9));
  hay.rotation.z = Math.PI / 2;
  hay.position.y = 0.85;
  hay.castShadow = true;
  return hay;
}

/** Wooden gate with colourful bunting and two hay bales, like the Forest Walk finale gate. */
export function buildCosyGate(width = 6.8, height = 5.2): THREE.Group {
  const gate = new THREE.Group();
  const wood = cosyStd(COSY.wood, 0.86);
  const woodLight = cosyStd(COSY.woodLight, 0.82);
  const half = width / 2;
  for (const s of [-half, half]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, height, 8), wood);
    post.position.set(s, height / 2, 0);
    post.castShadow = true;
    gate.add(post);
  }
  const topBeam = new THREE.Mesh(new THREE.BoxGeometry(width + 0.8, 0.42, 0.42), woodLight);
  topBeam.position.set(0, height - 0.1, 0);
  gate.add(topBeam);
  const n = Math.max(5, Math.round(width / 0.75));
  for (let b = 0; b < n; b++) {
    const t = b / (n - 1);
    const bx = -half + 0.6 + t * (width - 1.2);
    const dip = Math.sin(t * Math.PI) * 0.55;
    const flag = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.48, 3), cosyStd(COSY.bunting[b % COSY.bunting.length], 0.5));
    flag.rotation.x = Math.PI;
    flag.position.set(bx, height - 0.45 - dip, 0.24);
    gate.add(flag);
  }
  for (const s of [-half - 0.8, half + 0.8]) {
    const hay = buildCosyHayBale();
    hay.position.set(s, 0.85, 1.6);
    gate.add(hay);
  }
  gate.name = "CosyGate";
  return gate;
}

/** Bunting strung between two points (sagging line of little flags). */
export function buildCosyBunting(x1: number, y1: number, z1: number, x2: number, y2: number, z2: number, sag = 0.45): THREE.Group {
  const g = new THREE.Group();
  const len = Math.hypot(x2 - x1, z2 - z1);
  const n = Math.max(3, Math.round(len / 0.8));
  for (let b = 0; b < n; b++) {
    const t = (b + 0.5) / n;
    const flag = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.42, 3), cosyStd(COSY.bunting[b % COSY.bunting.length], 0.5));
    flag.rotation.x = Math.PI;
    flag.rotation.y = Math.atan2(x2 - x1, z2 - z1);
    flag.position.set(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t - Math.sin(t * Math.PI) * sag - 0.2, z1 + (z2 - z1) * t);
    g.add(flag);
  }
  return g;
}

/** Small wooden spectator stand with a honey-brown frame and a cheerful striped roof. */
export function buildCosyStand(length = 8, facing: 1 | -1 = -1): THREE.Group {
  const g = new THREE.Group();
  const wood = cosyStd(COSY.wood, 0.86);
  const woodLight = cosyStd(COSY.woodLight, 0.82);
  const bench = cosyStd(0xd9a35f, 0.8);
  const roofA = cosyStd(0xf25c54, 0.6);
  const roofB = cosyStd(0xfff6e0, 0.6);
  // tiered benches
  for (let r = 0; r < 3; r++) {
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.14, length), bench);
    seat.position.set(-facing * r * 0.85, 0.45 + r * 0.45, 0);
    seat.castShadow = true;
    g.add(seat);
    const riser = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.45 + r * 0.45, length), woodLight);
    riser.position.set(-facing * r * 0.85, (0.45 + r * 0.45) / 2 - 0.07, 0);
    g.add(riser);
  }
  for (const sz of [-length / 2 + 0.2, length / 2 - 0.2]) {
    for (const [px, h] of [[facing * 1.0, 3.0], [-facing * 2.6, 3.6]] as const) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, h, 7), wood);
      post.position.set(px, h / 2, sz);
      post.castShadow = true;
      g.add(post);
    }
  }
  const stripes = Math.max(4, Math.round(length / 1.1));
  for (let i = 0; i < stripes; i++) {
    const s = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.12, length / stripes + 0.01), i % 2 ? roofA : roofB);
    s.position.set(-facing * 0.8, 3.45, -length / 2 + (i + 0.5) * (length / stripes));
    s.rotation.z = facing * 0.16;
    s.castShadow = true;
    g.add(s);
  }
  // a few little spectators in bright colours
  const cols = [0xff6b9d, 0x4ea8de, 0xfacc15, 0x4ade80, 0xc084fc, 0xfb923c];
  const rnd = mulberry32(Math.round(length * 31 + facing * 7 + 11));
  for (let i = 0; i < Math.floor(length / 1.3); i++) {
    const r = i % 3;
    const z = -length / 2 + 0.7 + (i * 1.3) % (length - 1.2);
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.36, 3, 8), cosyStd(cols[Math.floor(rnd() * cols.length)], 0.7));
    body.position.set(-facing * r * 0.85, 0.45 + r * 0.45 + 0.38, z);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), cosyStd(0xffd9b8, 0.7));
    head.position.set(body.position.x, body.position.y + 0.42, z);
    g.add(body, head);
  }
  g.name = "CosyStand";
  return g;
}

export type KeepOut = (x: number, z: number) => boolean;

export type WoodlandOptions = {
  seed?: number;
  /** Area to fill with trees. */
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** Returns true where nothing may be planted (play area, paths, buildings). */
  keepOut?: KeepOut;
  spacing?: number;
  treeScale?: number;
  flowers?: boolean;
  rocks?: boolean;
  /** Ground height sampler. */
  groundY?: (x: number, z: number) => number;
  animals?: { kind: AnimalKind; x: number; z: number; faceYaw?: number }[];
};

export type CosyWoodland = { group: THREE.Group; animals: WoodlandAnimal[] };

/** Rounded leafy bush (a cluster of soft green blobs) in the Forest Walk style. */
export function buildCosyBush(rand: () => number = Math.random): THREE.Group {
  const g = new THREE.Group();
  const a = cosyStd(0x2fae3c, 0.76);
  const b = cosyStd(0x4ccb48, 0.74);
  const blobs: [number, number, number, number, THREE.Material][] = [
    [0, 0.62, 0, 0.82, a],
    [-0.55, 0.48, 0.28, 0.58, b],
    [0.52, 0.54, -0.22, 0.62, a],
    [0.1, 0.98, 0.16, 0.5, b],
  ];
  for (const [x, y, z, r, m] of blobs) {
    const blob = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), m);
    blob.position.set(x, y, z);
    blob.scale.setScalar(0.9 + rand() * 0.25);
    blob.castShadow = true;
    g.add(blob);
  }
  return g;
}

/** Scatters bushes, rocks and flower clumps. */
export function scatterCosyDetails(opts: {
  seed?: number;
  count: number;
  area: { minX: number; maxX: number; minZ: number; maxZ: number };
  keepOut?: KeepOut;
  groundY?: (x: number, z: number) => number;
  bushes?: number;
  rocks?: number;
}): THREE.Group {
  const rand = mulberry32(opts.seed ?? 99);
  const g = new THREE.Group();
  const m = mats();
  const gy = opts.groundY ?? (() => 0);
  const bushShare = opts.bushes ?? 0.18;
  const rockShare = opts.rocks ?? 0.14;
  for (let i = 0; i < opts.count; i++) {
    const cx = opts.area.minX + rand() * (opts.area.maxX - opts.area.minX);
    const cz = opts.area.minZ + rand() * (opts.area.maxZ - opts.area.minZ);
    if (opts.keepOut?.(cx, cz)) continue;
    const r = rand();
    if (r < bushShare) {
      const bush = buildCosyBush(rand);
      bush.position.set(cx, gy(cx, cz), cz);
      bush.scale.setScalar(0.8 + rand() * 0.6);
      bush.rotation.y = rand() * 6.28;
      g.add(bush);
    } else if (r < bushShare + rockShare) {
      const rock = new THREE.Mesh(rockGeo, m.rock);
      rock.position.set(cx, gy(cx, cz) + 0.2, cz);
      rock.scale.set(0.8 + rand() * 0.9, 0.5 + rand() * 0.5, 0.8 + rand() * 0.8);
      rock.rotation.y = rand() * 3.14;
      rock.castShadow = true;
      g.add(rock);
    } else {
      const n = 4 + Math.floor(rand() * 5);
      const mat = m.flowers[Math.floor(rand() * m.flowers.length)];
      for (let k = 0; k < n; k++) {
        const fx = cx + (rand() - 0.5) * 1.6;
        const fz = cz + (rand() - 0.5) * 1.6;
        if (opts.keepOut?.(fx, fz)) continue;
        const fl = buildCosyFlower(rand() < 0.7 ? mat : m.flowers[Math.floor(rand() * m.flowers.length)]);
        fl.position.set(fx, gy(fx, fz) + 0.16, fz);
        fl.scale.setScalar(1.1 + rand() * 0.7);
        g.add(fl);
      }
    }
  }
  g.name = "CosyDetails";
  return g;
}

/** Distance from a point outside a rectangle (0 inside). */
export function rectOutside(minX: number, maxX: number, minZ: number, maxZ: number) {
  return (x: number, z: number) => Math.hypot(Math.max(minX - x, 0, x - maxX), Math.max(minZ - z, 0, z - maxZ));
}

/** Scatters Forest Walk birches/oaks, grey rocks and little round flowers, plus optional animals. */
export function buildCosyWoodland(opts: WoodlandOptions): CosyWoodland {
  const rand = mulberry32(opts.seed ?? 20261227);
  const g = new THREE.Group();
  g.name = "CosyWoodland";
  const m = mats();
  const spacing = opts.spacing ?? 5.2;
  const gy = opts.groundY ?? (() => 0);
  const keepOut = opts.keepOut ?? (() => false);
  for (let z = opts.minZ; z <= opts.maxZ; z += spacing) {
    for (let x = opts.minX; x <= opts.maxX; x += spacing) {
      const tx = x + (rand() - 0.5) * spacing * 1.3;
      const tz = z + (rand() - 0.5) * spacing * 1.3;
      const r = rand();
      // clumpy density: some patches are open meadow, others dense groves
      const clump = Math.sin(tx * 0.037 + 1.3) * Math.cos(tz * 0.031 - 0.4) + 0.5 * Math.sin((tx + tz) * 0.071);
      if (keepOut(tx, tz)) continue;
      if (r < 0.5 + clump * 0.28) {
        const tree = buildCosyTree(rand);
        const s = (opts.treeScale ?? 0.75) + rand() * rand() * 1.05;
        tree.scale.setScalar(s);
        tree.rotation.y = rand() * Math.PI * 2;
        tree.position.set(tx, gy(tx, tz) - 0.15, tz);
        g.add(tree);
      }
      if (opts.rocks !== false && rand() < 0.22) {
        const rock = new THREE.Mesh(rockGeo, m.rock);
        rock.position.set(tx + 1.5, gy(tx + 1.5, tz + 1.2) + 0.18, tz + 1.2);
        rock.scale.set(0.7 + rand() * 0.7, 0.45 + rand() * 0.45, 0.7 + rand() * 0.7);
        rock.rotation.y = rand() * Math.PI;
        rock.castShadow = true;
        if (!keepOut(rock.position.x, rock.position.z)) g.add(rock);
      }
      if (opts.flowers !== false) {
        for (let f = 0; f < 2; f++) {
          if (rand() < 0.6) {
            const fx = tx + (rand() - 0.5) * spacing;
            const fz = tz + (rand() - 0.5) * spacing;
            if (keepOut(fx, fz)) continue;
            const fl = buildCosyFlower(m.flowers[Math.floor(rand() * m.flowers.length)]);
            fl.position.set(fx, gy(fx, fz) + 0.16, fz);
            g.add(fl);
          }
        }
      }
    }
  }
  const animals: WoodlandAnimal[] = [];
  (opts.animals ?? []).forEach((a, i) => {
    const an = spawnWoodlandAnimal(a.kind, i, new THREE.Vector3(a.x, gy(a.x, a.z), a.z), a.faceYaw ?? 0);
    g.add(an.group);
    animals.push(an);
  });
  return { group: g, animals };
}

/** Flowers scattered in a band (e.g. along fences). */
export function scatterCosyFlowers(count: number, area: { minX: number; maxX: number; minZ: number; maxZ: number }, keepOut?: KeepOut, seed = 7): THREE.Group {
  const rand = mulberry32(seed);
  const g = new THREE.Group();
  const m = mats();
  for (let i = 0; i < count; i++) {
    const x = area.minX + rand() * (area.maxX - area.minX);
    const z = area.minZ + rand() * (area.maxZ - area.minZ);
    if (keepOut?.(x, z)) continue;
    const fl = buildCosyFlower(m.flowers[Math.floor(rand() * m.flowers.length)]);
    fl.position.set(x, 0.16, z);
    g.add(fl);
  }
  return g;
}

/** Foreground framing for the horse games: near-camera birch/oak clusters, bushes, flowers, rocks,
 * hay bales and short honey fence returns on the left and right thirds, leaving the centre clear. */
export function buildCosyFraming(opts: {
  seed?: number;
  /** Camera position on the ground plane and the direction it looks (unit xz). */
  camX: number;
  camZ: number;
  dirX?: number;
  dirZ?: number;
  /** Lateral distance of the framing clusters from the view axis. */
  side?: number;
  groundY?: (x: number, z: number) => number;
  hay?: boolean;
  fenceReturns?: boolean;
  trees?: boolean;
}): THREE.Group {
  const rand = mulberry32(opts.seed ?? 4242);
  const g = new THREE.Group();
  g.name = "CosyFraming";
  const gy = opts.groundY ?? (() => 0);
  const dx = opts.dirX ?? 0;
  const dz = opts.dirZ ?? -1;
  const rx = -dz;
  const rz = dx; // right vector
  const side = opts.side ?? 9;
  const m = mats();
  for (const s of [-1, 1]) {
    const base = (ahead: number, lat: number) => {
      const x = opts.camX + dx * ahead + rx * s * lat;
      const z = opts.camZ + dz * ahead + rz * s * lat;
      return { x, z };
    };
    if (opts.trees !== false) {
      // cluster of 3 trees close to the camera, varied sizes, birch-heavy
      for (let i = 0; i < 3; i++) {
        const p = base(1.5 + i * 4.2 + rand() * 1.5, side + (i % 2) * 2.2 + rand() * 1.5);
        const t = i === 1 ? buildCosyOak(rand() < 0.5 ? "a" : "c") : buildCosyBirch(rand() < 0.5 ? "b" : "c");
        t.position.set(p.x, gy(p.x, p.z) - 0.15, p.z);
        t.scale.setScalar(1.0 + rand() * 0.55);
        t.rotation.y = rand() * 6.28;
        g.add(t);
      }
    }
    for (let i = 0; i < 3; i++) {
      const p = base(3 + i * 3.5 + rand() * 2, side - 2.6 + rand() * 1.6);
      const bush = buildCosyBush(rand);
      bush.position.set(p.x, gy(p.x, p.z), p.z);
      bush.scale.setScalar(1.0 + rand() * 0.7);
      bush.rotation.y = rand() * 6.28;
      g.add(bush);
    }
    for (let i = 0; i < 16; i++) {
      const p = base(2 + rand() * 14, side - 4.2 + rand() * 3.4);
      const fl = buildCosyFlower(m.flowers[Math.floor(rand() * m.flowers.length)]);
      fl.position.set(p.x, gy(p.x, p.z) + 0.16, p.z);
      fl.scale.setScalar(1.0 + rand() * 0.5);
      g.add(fl);
    }
    {
      const p = base(6 + rand() * 3, side - 3.2);
      const rock = new THREE.Mesh(rockGeo, m.rock);
      rock.position.set(p.x, gy(p.x, p.z) + 0.22, p.z);
      rock.scale.set(1.1 + rand() * 0.5, 0.6, 1.0 + rand() * 0.4);
      rock.rotation.y = rand() * 3;
      g.add(rock);
    }
    if (opts.hay !== false && s === 1) {
      const p = base(8.5, side - 2.2);
      const hay = buildCosyHayBale();
      hay.position.set(p.x, gy(p.x, p.z) + 0.85, p.z);
      hay.rotation.y = 0.5;
      g.add(hay);
    }
    if (opts.fenceReturns) {
      const a = base(2.5, side - 1.2);
      const b = base(12, side - 2.4);
      const f = buildCosyFence(a.x, a.z, b.x, b.z, 3.0);
      f.position.y = gy(a.x, a.z);
      g.add(f);
    }
  }
  return g;
}

export type ReliefHill = { x: number; z: number; r: number; h: number; sz?: number };

/** Height of rounded banks/hills (smooth cosine bumps), 0 on flat ground. */
export function reliefHeight(hills: ReliefHill[], x: number, z: number): number {
  let h = 0;
  for (const b of hills) {
    const dx = (x - b.x) / b.r;
    const dz = (z - b.z) / (b.r * (b.sz ?? 1));
    const d = Math.hypot(dx, dz);
    if (d >= 1) continue;
    const k = 0.5 + 0.5 * Math.cos(Math.PI * d);
    h = Math.max(h, b.h * k) + b.h * k * 0.25;
  }
  return h;
}


function propKind(mesh: THREE.Mesh): "rock" | "flower" | null {
  const col = (mesh.material as THREE.MeshStandardMaterial)?.color?.getHex?.();
  const t = mesh.geometry?.type;
  if (t === "DodecahedronGeometry" && (col === COSY.rock || col === 0x7d8791)) return "rock";
  if (t === "SphereGeometry") {
    const gp = mesh.geometry as THREE.SphereGeometry;
    if (gp.parameters?.radius && gp.parameters.radius < 0.2) return "flower";
  }
  return null;
}

function isShown(o: THREE.Object3D): boolean {
  let q: THREE.Object3D | null = o;
  while (q) { if (!q.visible) return false; q = q.parent; }
  return true;
}

/**
 * Settles rocks and flowers onto the terrain given by groundY: moves each so its base is
 * slightly sunk into the surface (rocks ~20 cm, flowers ~4 cm). Then runs the audit.
 */
export function settleCosyProps(root: THREE.Object3D, groundY: (x: number, z: number) => number): number {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const wp = new THREE.Vector3();
  let fixed = 0;
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const kind = propKind(mesh);
    if (!kind) return;
    box.setFromObject(mesh);
    mesh.getWorldPosition(wp);
    const g = groundY(wp.x, wp.z);
    const wantBase = g - (kind === "rock" ? 0.2 : 0.04);
    if (Math.abs(box.min.y - wantBase) > 0.02) {
      const parentScale = mesh.parent ? mesh.parent.getWorldScale(new THREE.Vector3()).y || 1 : 1;
      mesh.position.y += (wantBase - box.min.y) / parentScale;
      fixed++;
    }
  });
  auditCosyProps(root, groundY);
  return fixed;
}

/** Automatic check: warns about props whose base floats more than 6 cm above the terrain, and bark marks not attached to a trunk. */
export function auditCosyProps(root: THREE.Object3D, groundY: (x: number, z: number) => number): { floating: number; looseMarks: number } {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const wp = new THREE.Vector3();
  let floating = 0;
  let looseMarks = 0;
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (mesh.name === "CosyBarkMark" && mesh.parent?.type !== "Mesh") looseMarks++;
    const kind = propKind(mesh);
    if (!kind || !isShown(mesh)) return;
    box.setFromObject(mesh);
    mesh.getWorldPosition(wp);
    if (box.min.y - groundY(wp.x, wp.z) > 0.06) floating++;
  });
  if (floating || looseMarks) console.warn("[cosyKit] prop audit: " + floating + " floating props, " + looseMarks + " loose bark marks");
  return { floating, looseMarks };
}

/** Builds banks/hills and plants the woodland on top of them. Returns the height sampler. */
export function buildCosyRelief(opts: {
  hills: ReliefHill[];
  seed?: number;
  area: { minX: number; maxX: number; minZ: number; maxZ: number };
  keepOut?: KeepOut;
  treeSpacing?: number;
  treeScale?: number;
  segments?: number;
}): { group: THREE.Group; heightAt: (x: number, z: number) => number } {
  const heightAt = (x: number, z: number) => reliefHeight(opts.hills, x, z);
  const g = new THREE.Group();
  g.name = "CosyRelief";
  const w = opts.area.maxX - opts.area.minX;
  const l = opts.area.maxZ - opts.area.minZ;
  const seg = opts.segments ?? 160;
  const geo = new THREE.PlaneGeometry(w, l, seg, Math.round(seg * (l / w)));
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const ox = (opts.area.minX + opts.area.maxX) / 2;
  const oz = (opts.area.minZ + opts.area.maxZ) / 2;
  const colors = new Float32Array(pos.count * 3);
  const cGrass = new THREE.Color(COSY.grass);
  const cDark = new THREE.Color(COSY.grassDark);
  const cTmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + ox;
    const z = pos.getZ(i) + oz;
    const h = heightAt(x, z);
    pos.setY(i, h > 0.02 ? h : -0.05);
    const noise = Math.sin(x * 0.21 + z * 0.15) * 0.5 + 0.5;
    cTmp.copy(cGrass).lerp(cDark, noise * 0.3 + Math.min(0.45, h * 0.05));
    colors[i * 3] = cTmp.r;
    colors[i * 3 + 1] = cTmp.g;
    colors[i * 3 + 2] = cTmp.b;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0.02 }));
  mesh.position.set(ox, 0, oz);
  mesh.receiveShadow = true;
  g.add(mesh);
  const wood = buildCosyWoodland({
    seed: opts.seed ?? 77,
    minX: opts.area.minX + 4,
    maxX: opts.area.maxX - 4,
    minZ: opts.area.minZ + 4,
    maxZ: opts.area.maxZ - 4,
    spacing: opts.treeSpacing ?? 7.2,
    treeScale: opts.treeScale ?? 0.9,
    groundY: heightAt,
    keepOut: (x, z) => heightAt(x, z) < 0.35 || (opts.keepOut?.(x, z) ?? false),
  });
  g.add(wood.group);
  const det = scatterCosyDetails({
    seed: (opts.seed ?? 77) + 9,
    count: 160,
    area: opts.area,
    groundY: heightAt,
    keepOut: (x, z) => heightAt(x, z) < 0.15 || (opts.keepOut?.(x, z) ?? false),
  });
  g.add(det);
  const surface = (x: number, z: number) => Math.max(heightAt(x, z) > 0.02 ? heightAt(x, z) : -0.05, -0.004);
  settleCosyProps(g, surface);
  return { group: g, heightAt };
}

/** Big foreground tree for frame corners: tall trunk, crown high up. */
export function buildCosyHeroTree(kind: "birch" | "oak", scale = 2.2): THREE.Group {
  const t = kind === "birch" ? buildCosyBirch("b") : buildCosyOak("a");
  t.scale.setScalar(scale);
  return t;
}


export type CosyLandscapeOptions = {
  seed?: number;
  /** Camera ground position (the landscape is laid out relative to it). */
  camX?: number;
  camZ: number;
  /** Lateral centre of the side banks (distance from the play axis). */
  sideX?: number;
  /** How far behind the camera the side banks start, and how far ahead they run. */
  backZ?: number;
  length?: number;
  bankHeight?: number;
  /** Distance ahead of the camera where the wooded hillside closes the view. */
  farAhead?: number;
  farHeight?: number;
  treeSpacing?: number;
  treeScale?: number;
  heroes?: boolean;
  canopy?: boolean;
  heroScale?: number;
  keepOut?: KeepOut;
};

/**
 * Shared structural cosy landscape (from the Hopptavling proof): banks and wooded hills 3-10 m
 * high on both sides outside the play area, a softer wooded hillside closing the far end, big
 * foreground birch/oak trees at the frame edges and crown-only canopy lobes across the top corners.
 * Everything sits outside the play corridor; the play surface is untouched.
 */
export function buildCosyLandscape(opts: CosyLandscapeOptions): { group: THREE.Group; heightAt: (x: number, z: number) => number } {
  const camX = opts.camX ?? 0;
  const camZ = opts.camZ;
  const sideX = opts.sideX ?? 27;
  const back = opts.backZ ?? 17;
  const length = opts.length ?? 140;
  const bh = opts.bankHeight ?? 5.5;
  const farAhead = opts.farAhead ?? 133;
  const farH = opts.farHeight ?? 7.5;
  const hills: ReliefHill[] = [];
  for (let d = -back; d <= length; d += 13) {
    const z = camZ - d;
    const wob = Math.sin(z * 0.21) * 2.5;
    hills.push({ x: camX - sideX + wob, z, r: 15, h: bh + 2.2 * Math.sin(z * 0.13 + 1) ** 2, sz: 1.25 });
    hills.push({ x: camX + sideX + 1 - wob, z: z - 6, r: 15, h: bh + 2.2 * Math.cos(z * 0.11) ** 2, sz: 1.25 });
  }
  const farZ = camZ - farAhead;
  for (let x = -60; x <= 60; x += 14) {
    hills.push({ x: camX + x, z: farZ - Math.abs(x) * 0.08, r: 20, h: (Math.abs(x) < 10 ? farH * 0.43 : farH) + 2.5 * Math.sin(x * 0.17) ** 2, sz: 1.1 });
  }
  for (let x = -70; x <= 70; x += 16) {
    hills.push({ x: camX + x, z: farZ - 37, r: 26, h: farH * 1.7, sz: 1.0 });
  }
  const relief = buildCosyRelief({
    hills,
    seed: opts.seed ?? 501,
    area: { minX: camX - 170, maxX: camX + 170, minZ: farZ - 100, maxZ: camZ + 45 },
    treeSpacing: opts.treeSpacing ?? 5.4,
    treeScale: opts.treeScale ?? 1.0,
    keepOut: opts.keepOut,
  });
  const g = relief.group;
  const heroScale = opts.heroScale ?? 1;
  if (opts.heroes !== false) {
    const hero: [number, number, "birch" | "oak", number][] = [
      [-10.4, -1.6, "birch", 2.7],
      [10.8, -2.6, "birch", 2.7],
      [-12.5, -14.1, "oak", 2.4],
      [12.8, -16.1, "birch", 2.6],
      [-9.6, 7.4, "birch", 2.3],
      [10.0, 8.4, "birch", 2.4],
    ];
    for (const [hx, dz, kind, sc] of hero) {
      const x = camX + hx;
      const z = camZ + dz;
      if (opts.keepOut?.(x, z)) continue;
      const t = buildCosyHeroTree(kind, sc * heroScale);
      t.traverse((o) => { o.castShadow = false; });
      t.position.set(x, relief.heightAt(x, z) - 0.15, z);
      g.add(t);
    }
  }
  if (opts.canopy !== false) {
    // crown-only lobes hanging in front of the camera, across the top corners
    const overhang: [number, number, number, number][] = [
      [-7.4, 0.4, -9.1, 2.3],
      [7.6, 0.6, -9.6, 2.4],
      [-4.9, 1.6, -7.1, 2.0],
      [5.1, 1.8, -7.6, 2.1],
    ];
    for (const [ox, oy, dz, os] of overhang) {
      const lobe = buildCosyHeroTree("birch", os * 0.55 * heroScale);
      lobe.children[0].visible = false; // crown only: hides the trunk and its bark marks
      lobe.traverse((o) => { o.castShadow = false; });
      lobe.position.set(camX + ox, oy, camZ + dz);
      g.add(lobe);
    }
  }
  g.name = "CosyLandscape";
  return { group: g, heightAt: relief.heightAt };
}


/** Water trough: honey-brown timber box with blue water. */
export function buildCosyTrough(): THREE.Group {
  const g = new THREE.Group();
  g.name = "CosyTrough";
  const wood = cosyStd(COSY.fenceRail, 0.85);
  const box = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.7, 0.9), wood);
  box.position.y = 0.35;
  box.castShadow = true;
  const water = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.06, 0.72), new THREE.MeshStandardMaterial({ color: 0x3f9fe0, roughness: 0.15, metalness: 0.1 }));
  water.position.y = 0.66;
  for (const sx of [-0.9, 0.9]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.2, 0.9), cosyStd(COSY.fencePost, 0.85));
    leg.position.set(sx, 0.1, 0);
    g.add(leg);
  }
  g.add(box, water);
  return g;
}

/** Low clover patch: a few flattened green lobes. */
export function buildCosyClover(rand: () => number): THREE.Group {
  const g = new THREE.Group();
  const a = cosyStd(0x2f9e34, 0.85);
  const b = cosyStd(0x6fdc4a, 0.85);
  const n = 5 + Math.floor(rand() * 4);
  for (let i = 0; i < n; i++) {
    const lobe = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28 + rand() * 0.18, 0), rand() < 0.5 ? a : b);
    lobe.position.set((rand() - 0.5) * 1.6, 0.06, (rand() - 0.5) * 1.2);
    lobe.scale.set(1.2, 0.28, 1.0);
    g.add(lobe);
  }
  return g;
}

export type MeadowDressingOptions = {
  seed?: number;
  groundY?: (x: number, z: number) => number;
  /** Props are skipped where this returns true (play area, horses, targets). */
  keepOut?: KeepOut;
  bushes?: [number, number, number][];
  hay?: [number, number][];
  troughs?: [number, number, number][];
  clover?: [number, number][];
  flowerAreas?: { minX: number; maxX: number; minZ: number; maxZ: number; count: number }[];
};

/** Foreground/midground dressing for plain meadows: larger edge bushes, hay bales, troughs, clover and flower clusters. */
export function buildCosyMeadowDressing(opts: MeadowDressingOptions): THREE.Group {
  const rand = mulberry32(opts.seed ?? 808);
  const gy = opts.groundY ?? (() => 0);
  const keep = opts.keepOut ?? (() => false);
  const g = new THREE.Group();
  g.name = "CosyMeadowDressing";
  for (const [x, z, sc] of opts.bushes ?? []) {
    if (keep(x, z)) continue;
    const bush = buildCosyBush(rand);
    bush.position.set(x, gy(x, z) - 0.05, z);
    bush.scale.setScalar(sc);
    bush.rotation.y = rand() * 6.28;
    g.add(bush);
  }
  for (const [x, z] of opts.hay ?? []) {
    if (keep(x, z)) continue;
    const hay = buildCosyHayBale();
    hay.position.set(x, gy(x, z) + 0.8, z);
    hay.rotation.y = rand() * 1.2;
    g.add(hay);
  }
  for (const [x, z, ry] of opts.troughs ?? []) {
    if (keep(x, z)) continue;
    const t = buildCosyTrough();
    t.position.set(x, gy(x, z), z);
    t.rotation.y = ry;
    g.add(t);
  }
  for (const [x, z] of opts.clover ?? []) {
    if (keep(x, z)) continue;
    const c = buildCosyClover(rand);
    c.position.set(x, gy(x, z), z);
    g.add(c);
  }
  const m = mats();
  for (const area of opts.flowerAreas ?? []) {
    for (let i = 0; i < area.count; i++) {
      const cx = area.minX + rand() * (area.maxX - area.minX);
      const cz = area.minZ + rand() * (area.maxZ - area.minZ);
      if (keep(cx, cz)) continue;
      const mat = m.flowers[Math.floor(rand() * m.flowers.length)];
      const n = 4 + Math.floor(rand() * 4);
      for (let k = 0; k < n; k++) {
        const fx = cx + (rand() - 0.5) * 1.4;
        const fz = cz + (rand() - 0.5) * 1.2;
        if (keep(fx, fz)) continue;
        const fl = buildCosyFlower(rand() < 0.75 ? mat : m.flowers[Math.floor(rand() * m.flowers.length)]);
        fl.position.set(fx, gy(fx, fz) - 0.02, fz);
        fl.scale.setScalar(0.85 + rand() * 0.35);
        g.add(fl);
      }
    }
  }
  return g;
}

export type CosyRibbonOptions = {
  points: { x: number; z: number }[];
  halfWidth: number;
  /** Soft edge width outside the solid core (metres). */
  feather?: number;
  groundY?: (x: number, z: number) => number;
  y?: number;
  color?: number;
  /** Samples per metre along the path. */
  density?: number;
};

/**
 * Sandy path drawn as its own ribbon mesh that follows the ground height, with soft transparent
 * edges. Unlike vertex-coloured patches on the coarse ground grid, a narrow path stays visible.
 */
export function buildCosyRibbon(opts: CosyRibbonOptions): THREE.Mesh {
  const gy = opts.groundY ?? (() => 0);
  const lift = opts.y ?? 0.015;
  const feather = opts.feather ?? 0.55;
  const hw = opts.halfWidth;
  // Catmull-Rom through the control points
  const pts = opts.points.map((p) => new THREE.Vector3(p.x, 0, p.z));
  const curve = new THREE.CatmullRomCurve3(pts, false, "centripetal", 0.5);
  const len = curve.getLength();
  const n = Math.max(8, Math.ceil(len * (opts.density ?? 1.2)));
  const samples = curve.getSpacedPoints(n);
  const cols = [-hw - feather, -hw, hw, hw + feather];
  const alphas = [0, 1, 1, 0];
  const pos: number[] = [];
  const col: number[] = [];
  const c = new THREE.Color(opts.color ?? COSY.path);
  for (let i = 0; i <= n; i++) {
    const p = samples[i];
    const q = samples[Math.min(n, i + 1)];
    const r = samples[Math.max(0, i - 1)];
    let tx = q.x - r.x;
    let tz = q.z - r.z;
    const tl = Math.hypot(tx, tz) || 1;
    tx /= tl;
    tz /= tl;
    const nx = -tz;
    const nz = tx;
    // slightly narrower ends so the path fades out naturally
    const endK = i < 3 ? 0.75 + 0.25 * (i / 3) : i > n - 3 ? 0.75 + 0.25 * ((n - i) / 3) : 1;
    for (let k = 0; k < 4; k++) {
      const off = cols[k] * endK + Math.sin(i * 0.7 + k) * 0.08;
      const x = p.x + nx * off;
      const z = p.z + nz * off;
      pos.push(x, gy(x, z) + lift, z);
      col.push(c.r, c.g, c.b, alphas[k]);
    }
  }
  const idx: number[] = [];
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) {
      const a = i * 4 + k;
      const b = a + 1;
      const c2 = a + 4;
      const d = c2 + 1;
      idx.push(a, b, c2, b, d, c2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 4));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, depthWrite: false, roughness: 0.95, metalness: 0 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = "CosyRibbon";
  mesh.receiveShadow = true;
  mesh.renderOrder = 1;
  return mesh;
}

/** Worn sand/dirt patch: soft-edged ellipse lying on the ground. */
export function buildCosyWornPatch(x: number, z: number, rx: number, rz: number, groundY?: (x: number, z: number) => number, color = 0xd9b27a): THREE.Mesh {
  const gy = groundY ?? (() => 0);
  const seg = 28;
  const pos: number[] = [x, gy(x, z) + 0.012, z];
  const c = new THREE.Color(color);
  const col: number[] = [c.r, c.g, c.b, 0.85];
  const rings = [0.62, 1.0];
  const ringA = [0.7, 0];
  for (let ri = 0; ri < rings.length; ri++) {
    for (let s = 0; s < seg; s++) {
      const a = (s / seg) * Math.PI * 2;
      const wob = 1 + 0.12 * Math.sin(a * 3 + x) + 0.07 * Math.cos(a * 5 - z);
      const px = x + Math.cos(a) * rx * rings[ri] * wob;
      const pz = z + Math.sin(a) * rz * rings[ri] * wob;
      pos.push(px, gy(px, pz) + 0.012, pz);
      col.push(c.r, c.g, c.b, ringA[ri]);
    }
  }
  const idx: number[] = [];
  for (let s = 0; s < seg; s++) {
    const s2 = (s + 1) % seg;
    idx.push(0, 1 + s2, 1 + s);
    const a0 = 1 + s, a1 = 1 + s2, b0 = 1 + seg + s, b1 = 1 + seg + s2;
    idx.push(a0, a1, b0, a1, b1, b0);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 4));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, depthWrite: false, roughness: 0.95 }));
  mesh.name = "CosyWornPatch";
  mesh.receiveShadow = true;
  mesh.renderOrder = 1;
  return mesh;
}

const skipStaticMatrixUpdate = (): void => {};

function freezeTree(o: THREE.Object3D, freeze: (o: THREE.Object3D) => boolean): void {
  if (freeze(o)) return;
  for (const ch of o.children) freezeTree(ch, freeze);
}

const cosyInstanceState = new WeakMap<THREE.Scene, { children: number; seen: WeakSet<THREE.Object3D> }>();

/**
 * Batches static shared-kit trees, bark marks, rocks and flowers into instanced meshes.
 * The original objects stay in the scene (hidden) so ray casts and the placement audit still see them.
 * Spatial chunks keep frustum culling useful.
 */
export function instanceCosyDecor(scene: THREE.Scene): void {
  let state = cosyInstanceState.get(scene);
  if (state && state.children === scene.children.length) return;
  if (!state) {
    state = { children: 0, seen: new WeakSet<THREE.Object3D>() };
    cosyInstanceState.set(scene, state);
  }
  scene.updateMatrixWorld(true);
  const seen = state.seen;
  const inverse = new THREE.Matrix4().copy(scene.matrixWorld).invert();
  type Batch = { geometry: THREE.BufferGeometry; material: THREE.Material; castShadow: boolean; receiveShadow: boolean; layers: number; renderOrder: number; meshes: THREE.Mesh[] };
  const batches = new Map<string, Batch>();

  const visit = (o: THREE.Object3D): void => {
    if (!o.visible) return;
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh && !(mesh as THREE.InstancedMesh).isInstancedMesh && !seen.has(mesh) && !Array.isArray(mesh.material)) {
      const g = mesh.geometry;
      const eligible =
        g === birchTrunkGeo || g === oakTrunkGeo || g === canopyGeo || g === rockGeo ||
        (flowerMerged !== null && g === flowerMerged) ||
        (mesh.name === "CosyBarkMark" && g === barkMarkGeos.get((g as THREE.BoxGeometry).parameters?.width));
      if (eligible && mesh.matrixWorld.determinant() > 0) {
        const e = mesh.matrixWorld.elements;
        const cx = Math.floor(e[12] / 160);
        const cz = Math.floor(e[14] / 160);
        const key = [g.uuid, mesh.material.uuid, mesh.castShadow ? 1 : 0, mesh.receiveShadow ? 1 : 0, mesh.layers.mask, mesh.renderOrder, cx, cz].join("|");
        let b = batches.get(key);
        if (!b) {
          b = { geometry: g, material: mesh.material, castShadow: mesh.castShadow, receiveShadow: mesh.receiveShadow, layers: mesh.layers.mask, renderOrder: mesh.renderOrder, meshes: [] };
          batches.set(key, b);
        }
        b.meshes.push(mesh);
      }
    }
    for (const ch of o.children) visit(ch);
  };
  visit(scene);

  const group = new THREE.Group();
  group.name = "CosyInstancedDecor";
  const m = new THREE.Matrix4();
  for (const b of batches.values()) {
    if (b.meshes.length < 2) continue;
    const inst = new THREE.InstancedMesh(b.geometry, b.material, b.meshes.length);
    inst.name = "CosyInstanced";
    inst.castShadow = b.castShadow;
    inst.receiveShadow = b.receiveShadow;
    inst.layers.mask = b.layers;
    inst.renderOrder = b.renderOrder;
    // Clicks and ball interaction continue to use the original decorative objects.
    inst.raycast = () => {};
    b.meshes.forEach((mesh, i) => {
      m.multiplyMatrices(inverse, mesh.matrixWorld);
      inst.setMatrixAt(i, m);
      seen.add(mesh);
      mesh.visible = false;
    });
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    inst.computeBoundingBox();
    inst.matrixAutoUpdate = false;
    inst.updateMatrix();
    group.add(inst);
  }
  if (group.children.length) {
    group.matrixAutoUpdate = false;
    scene.add(group);
    scene.updateMatrixWorld(true);
    // The hidden originals are static decoration. Keep their matrices for ray casts, but stop
    // recomputing thousands of them on every frame.
    const freeze = (o: THREE.Object3D): boolean => {
      const childrenFrozen = o.children.map(freeze);
      const allChildren = childrenFrozen.every(Boolean);
      const selfStatic = seen.has(o) || (!o.visible && (o as THREE.Mesh).isMesh === true && ((o as THREE.Mesh).geometry === birchTrunkGeo || (o as THREE.Mesh).geometry === oakTrunkGeo));
      const treeGroup = o.type === "Group" && o.children.length > 0 && allChildren && o.children.some((c) => seen.has(c));
      if (allChildren && (selfStatic || treeGroup)) {
        o.updateMatrixWorld = skipStaticMatrixUpdate;
        return true;
      }
      return false;
    };
    for (const ch of scene.children) {
      if (ch !== group && ["CosyLandscape", "CosyRelief", "CosyWoodland", "CosyDetails", "CosyFraming", "CosyMeadowDressing"].includes(ch.name)) {
        for (const sub of ch.children) freezeTree(sub, freeze);
      }
    }
  }
  state.children = scene.children.length;
}
