import * as THREE from "three";
import {
  buildRealisticForest,
  speciesNativeHeight,
  speciesVariantCount,
  type ForestInstance,
  type SpeciesId,
} from "../fantasy/course/realistic/forest";
import { realisticView } from "../fantasy/course/realistic/viewState";

/**
 * Cohesive, sunlit 3D Swedish summer countryside for every Häst & Ponny game.
 *
 * Replaces the old flat photo-panorama cylinder (giant photo houses, photo birch, photo lake)
 * with real 3D geometry that shares the perspective and sunlight of the horses and paddock:
 * rolling outer pasture that rises seamlessly out of the flat play meadow, layered
 * sunlit ridges, blue-green forested hills fading into the horizon haze, a calm lake
 * nestled in the valley, multi-cluster birches / oaks / spruces, and small farmyard props
 * (hay bales, an open timber shelter, dry-stone walls).
 *
 * Everything inside `flatRadius` (or `flatRect`) stays flat and untouched so gameplay,
 * fences and existing props are never covered.
 */

export type SwedishCountrysideOptions = {
  centerX?: number;
  centerZ?: number;
  /** Everything closer than this to the centre stays flat (ignored when flatRect is set). */
  flatRadius?: number;
  /** Axis-aligned flat play area (world coordinates). */
  flatRect?: { minX: number; maxX: number; minZ: number; maxZ: number };
  /** Half-size of the generated terrain square. */
  extent?: number;
  /** Lake in the valley, world coordinates. */
  lake?: { x: number; z: number; rx: number; rz: number; rot?: number } | null;
  /** Extra detailed 3D trees (birch / oak / spruce) framing the paddock edge. */
  frameTrees?: number;
  /** Small farmyard props (hay bales, shelter, stone walls). */
  props?: boolean;
  /** Optional Falu-red hay shelter position (world). */
  shelter?: { x: number; z: number; rot?: number } | null;
  seed?: number;
  /** Height scale of the distant hills. */
  hillScale?: number;
  /**
   * Extra realistic golf-forest trees planted on the flat farm ground itself (world x/z),
   * e.g. the old perimeter groves of Runt hagen, so the woodland frames the farm closely.
   */
  groveTrees?: readonly (readonly [number, number, number?])[];
};

function seeded(seed: number): () => number {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(ix: number, iz: number, seed: number): number {
  let h = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

function valueNoise(x: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = smooth(x - ix);
  const fz = smooth(z - iz);
  const a = hash2(ix, iz, seed);
  const b = hash2(ix + 1, iz, seed);
  const c = hash2(ix, iz + 1, seed);
  const d = hash2(ix + 1, iz + 1, seed);
  return (a + (b - a) * fx) * (1 - fz) + (c + (d - c) * fx) * fz;
}

function fbm(x: number, z: number, seed: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let fx = x;
  let fz = z;
  for (let o = 0; o < octaves; o++) {
    sum += valueNoise(fx, fz, seed + o * 7) * amp;
    norm += amp;
    amp *= 0.5;
    const nx = fx * 2.03 + 17.1;
    const nz = fz * 1.97 - 9.3;
    fx = nx;
    fz = nz;
  }
  return sum / norm;
}

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

type Layout = Required<Pick<SwedishCountrysideOptions, "centerX" | "centerZ" | "flatRadius" | "extent" | "seed" | "hillScale">> & {
  flatRect?: SwedishCountrysideOptions["flatRect"];
  lake: SwedishCountrysideOptions["lake"];
};

/** Distance outside the flat play area (0 inside). */
function outsideDistance(L: Layout, x: number, z: number): number {
  if (L.flatRect) {
    const r = L.flatRect;
    const ox = Math.max(r.minX - x, 0, x - r.maxX);
    const oz = Math.max(r.minZ - z, 0, z - r.maxZ);
    return Math.hypot(ox, oz);
  }
  return Math.max(0, Math.hypot(x - L.centerX, z - L.centerZ) - L.flatRadius);
}

function lakeDistance(L: Layout, x: number, z: number): number {
  const lake = L.lake;
  if (!lake) return Infinity;
  const rot = lake.rot ?? 0;
  const dx = x - lake.x;
  const dz = z - lake.z;
  const lx = dx * Math.cos(rot) + dz * Math.sin(rot);
  const lz = -dx * Math.sin(rot) + dz * Math.cos(rot);
  // Wobbly shoreline so the lake looks natural
  const ang = Math.atan2(lz / lake.rz, lx / lake.rx);
  const wobble = 1 + 0.08 * Math.sin(ang * 3 + 1.3) + 0.05 * Math.sin(ang * 5 - 0.4);
  return Math.hypot(lx / lake.rx, lz / lake.rz) / wobble;
}

const WATER_Y = 0.05;

function terrainHeight(L: Layout, x: number, z: number): number {
  const out = outsideDistance(L, x, z);
  if (out <= 0) return -0.06;
  const roll = fbm(x * 0.014, z * 0.014, L.seed, 4);
  const detail = fbm(x * 0.05, z * 0.05, L.seed + 3, 3);
  const ridge = 1 - Math.abs(fbm(x * 0.008 + 3.1, z * 0.008 - 2.2, L.seed + 11, 3) * 2 - 1);
  const ridge2 = 1 - Math.abs(fbm(x * 0.005 - 1.7, z * 0.005 + 4.4, L.seed + 17, 3) * 2 - 1);
  // Near rolling pasture just beyond the paddock
  const near = smoothstep(0, 22, out);
  // Middle sunlit ridges
  const mid = smoothstep(18, 95, out);
  // Far blue-green forested hills
  const far = smoothstep(80, 230, out);
  let h =
    near * (0.6 + roll * 2.6 + detail * 0.6) +
    mid * (3.0 + ridge * 9.0 + roll * 4.0) +
    far * L.hillScale * (8.0 + ridge2 * 26.0 + roll * 8.0);
  // Gentle hollow for the lake valley
  const ld = lakeDistance(L, x, z);
  if (ld < 1.7) {
    const bowl = 1 - smoothstep(1.0, 1.7, ld);
    h = h * (1 - bowl * 0.8);
  }
  if (ld < 1.0) {
    // Lake bed just under the water surface
    h = Math.min(h, WATER_Y - 0.12);
  }
  // Open a low valley between the paddock and the lake so the water is visible from the tee
  if (L.lake) {
    const lx = L.lake.x - L.centerX;
    const lz = L.lake.z - L.centerZ;
    const len = Math.hypot(lx, lz) || 1;
    const ux = lx / len;
    const uz = lz / len;
    const px = x - L.centerX;
    const pz = z - L.centerZ;
    const along = px * ux + pz * uz;
    const perp = Math.abs(px * uz - pz * ux);
    if (along > 0 && along < len + Math.max(L.lake.rx, L.lake.rz)) {
      const halfW = Math.max(L.lake.rx, L.lake.rz) * 0.95 + 10;
      const inWedge = 1 - smoothstep(halfW * 0.55, halfW, perp);
      const beforeLake = 1 - smoothstep(len - Math.max(L.lake.rx, L.lake.rz) * 0.9, len - Math.min(L.lake.rx, L.lake.rz) * 0.2, along);
      const k = inWedge * beforeLake;
      if (ld >= 1.0) h = h * (1 - k) + Math.min(h, -0.01) * k;
    }
  }
  // Far outer rim rises so the terrain edge never shows against the sky
  const edgeDist = Math.max(Math.abs(x - L.centerX), Math.abs(z - L.centerZ));
  h += smoothstep(L.extent * 0.8, L.extent, edgeDist) * 14;
  // Tuck the very first strip just under the flat meadow so there is no lip at the join
  const join = smoothstep(0, 3, out);
  return h * join - 0.04 * (1 - join) + 0.012 * join;
}

function terrainColor(L: Layout, x: number, z: number, h: number, slope: number, out: THREE.Color): void {
  const dist = Math.hypot(x - L.centerX, z - L.centerZ);
  const patch = fbm(x * 0.03, z * 0.03, L.seed + 21, 3);
  const meadow = new THREE.Color(0x66a83a);
  const sunlit = new THREE.Color(0x8cc24c);
  const deep = new THREE.Color(0x4f8a36);
  out.copy(meadow).lerp(sunlit, smoothstep(0.42, 0.7, patch)).lerp(deep, smoothstep(0.4, 0.2, patch) * 0.7);
  // Forest patches on the hills: darker blue-green
  const forest = fbm(x * 0.018 + 5.5, z * 0.018 + 1.7, L.seed + 31, 3);
  const forestAmt = smoothstep(0.5, 0.66, forest) * smoothstep(20, 70, outsideDistance(L, x, z));
  out.lerp(new THREE.Color(0x3d6b3a), forestAmt * 0.75);
  // Hill tops catch the sun
  out.lerp(new THREE.Color(0x9ccc58), smoothstep(6, 18, h) * 0.35);
  // Shore: sandy reed edge
  const ld = lakeDistance(L, x, z);
  if (ld < 1.22) out.lerp(new THREE.Color(0xb9b27a), (1 - smoothstep(1.02, 1.22, ld)) * 0.7);
  // Atmospheric perspective toward the horizon
  const haze = smoothstep(190, 380, dist);
  out.lerp(new THREE.Color(0x86a9a6), haze * 0.6);
  void slope;
}

function buildTerrain(L: Layout): THREE.Mesh {
  const size = L.extent * 2;
  const segs = Math.min(180, Math.round(size / 3.6));
  const geo = new THREE.PlaneGeometry(size, size, segs, segs);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + L.centerX;
    const z = pos.getZ(i) + L.centerZ;
    const h = terrainHeight(L, x, z);
    pos.setXYZ(i, x, h, z);
  }
  geo.computeVertexNormals();
  const nrm = geo.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    terrainColor(L, x, z, pos.getY(i), 1 - nrm.getY(i), c);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, metalness: 0 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = "swedish-countryside-terrain";
  return mesh;
}

function buildLake(L: Layout): THREE.Group | null {
  const lake = L.lake;
  if (!lake) return null;
  const g = new THREE.Group();
  g.name = "swedish-countryside-lake";
  const segs = 72;
  const positions: number[] = [lake.x, WATER_Y, lake.z];
  const colors: number[] = [];
  const deep = new THREE.Color(0x1d5f96);
  const shallow = new THREE.Color(0x4fa6cc);
  const sky = new THREE.Color(0x86c4e0);
  colors.push(deep.r, deep.g, deep.b);
  const idx: number[] = [];
  const rot = lake.rot ?? 0;
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const wobble = 1 + 0.08 * Math.sin(a * 3 + 1.3) + 0.05 * Math.sin(a * 5 - 0.4);
    const lx = Math.cos(a) * lake.rx * wobble * 1.01;
    const lz = Math.sin(a) * lake.rz * wobble * 1.01;
    const wx = lake.x + lx * Math.cos(rot) - lz * Math.sin(rot);
    const wz = lake.z + lx * Math.sin(rot) + lz * Math.cos(rot);
    positions.push(wx, WATER_Y, wz);
    const edge = shallow.clone().lerp(sky, 0.25 + 0.2 * Math.sin(a * 2));
    colors.push(edge.r, edge.g, edge.b);
    if (i < segs) idx.push(0, i + 1, i + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    color: 0xd6ecf6,
    side: THREE.DoubleSide,
    fog: true,
  });
  const water = new THREE.Mesh(geo, mat);
  water.renderOrder = 1;
  g.add(water);

  // Reeds & small shore stones
  const rand = seeded(L.seed + 77);
  const reedGeo = new THREE.ConeGeometry(0.06, 1.1, 4);
  reedGeo.translate(0, 0.55, 0);
  const reedMat = new THREE.MeshStandardMaterial({ color: 0x8a9a45, roughness: 0.9 });
  const reedCount = 90;
  const reeds = new THREE.InstancedMesh(reedGeo, reedMat, reedCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < reedCount; i++) {
    const a = rand() * Math.PI * 2;
    const rr = 1.0 + rand() * 0.1;
    const wobble = 1 + 0.08 * Math.sin(a * 3 + 1.3) + 0.05 * Math.sin(a * 5 - 0.4);
    const lx = Math.cos(a) * lake.rx * wobble * rr;
    const lz = Math.sin(a) * lake.rz * wobble * rr;
    const wx = lake.x + lx * Math.cos(rot) - lz * Math.sin(rot);
    const wz = lake.z + lx * Math.sin(rot) + lz * Math.cos(rot);
    dummy.position.set(wx, Math.max(0, terrainHeight(L, wx, wz)) - 0.05, wz);
    const s = 0.7 + rand() * 0.8;
    dummy.scale.set(s, s * (0.8 + rand() * 0.5), s);
    dummy.rotation.set((rand() - 0.5) * 0.2, rand() * Math.PI, (rand() - 0.5) * 0.2);
    dummy.updateMatrix();
    reeds.setMatrixAt(i, dummy.matrix);
  }
  g.add(reeds);
  return g;
}

function buildHayBale(rand: () => number): THREE.Mesh {
  const geo = new THREE.CylinderGeometry(0.62, 0.62, 1.25, 14);
  geo.rotateZ(Math.PI / 2);
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({ color: rand() < 0.5 ? 0xd9b45a : 0xcfa84e, roughness: 0.95 }),
  );
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function buildShelter(): THREE.Group {
  const g = new THREE.Group();
  const falu = new THREE.MeshStandardMaterial({ color: 0x9e2f25, roughness: 0.82 });
  const white = new THREE.MeshStandardMaterial({ color: 0xf7f3e8, roughness: 0.7 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x7a5636, roughness: 0.9 });
  const roof = new THREE.MeshStandardMaterial({ color: 0xb5532f, roughness: 0.78 });
  const W = 6.2;
  const D = 3.6;
  const H = 2.9;
  // Back wall + side walls (open front facing +z)
  const back = new THREE.Mesh(new THREE.BoxGeometry(W, H, 0.16), falu);
  back.position.set(0, H / 2, -D / 2);
  g.add(back);
  for (const sx of [-1, 1]) {
    const side = new THREE.Mesh(new THREE.BoxGeometry(0.16, H, D), falu);
    side.position.set(sx * W / 2, H / 2, 0);
    g.add(side);
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, H, 0.22), white);
    post.position.set(sx * W / 2, H / 2, D / 2);
    g.add(post);
    const corner = new THREE.Mesh(new THREE.BoxGeometry(0.2, H, 0.2), white);
    corner.position.set(sx * W / 2, H / 2, -D / 2);
    g.add(corner);
  }
  // Pent roof sloping down toward the back
  const roofMesh = new THREE.Mesh(new THREE.BoxGeometry(W + 0.8, 0.16, D + 0.9), roof);
  roofMesh.position.set(0, H + 0.45, 0);
  roofMesh.rotation.x = -0.2;
  roofMesh.castShadow = true;
  g.add(roofMesh);
  const fascia = new THREE.Mesh(new THREE.BoxGeometry(W + 0.86, 0.16, 0.1), white);
  fascia.position.set(0, H + 0.12, D / 2 + 0.42);
  g.add(fascia);
  // Hay stored inside
  const hay = new THREE.Mesh(new THREE.BoxGeometry(W - 1.2, 1.2, D - 1.2), new THREE.MeshStandardMaterial({ color: 0xd6b25a, roughness: 0.96 }));
  hay.position.set(0, 0.6, -0.3);
  g.add(hay);
  g.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
  });
  void wood;
  return g;
}

function buildStoneWall(length: number, seed: number): THREE.Group {
  const g = new THREE.Group();
  const rand = seeded(seed);
  const geo = new THREE.DodecahedronGeometry(0.34, 0);
  const mat = new THREE.MeshStandardMaterial({ color: 0x8d8a82, roughness: 0.95, flatShading: true });
  const count = Math.ceil(length / 0.42) * 2;
  const inst = new THREE.InstancedMesh(geo, mat, count);
  const dummy = new THREE.Object3D();
  let i = 0;
  for (let row = 0; row < 2 && i < count; row++) {
    for (let x = -length / 2 + row * 0.2; x < length / 2 && i < count; x += 0.42) {
      dummy.position.set(x + (rand() - 0.5) * 0.08, 0.2 + row * 0.34, (rand() - 0.5) * 0.1);
      dummy.rotation.set(rand() * 3, rand() * 3, rand() * 3);
      const s = 0.85 + rand() * 0.35;
      dummy.scale.set(s * 1.15, s * 0.8, s);
      dummy.updateMatrix();
      inst.setMatrixAt(i++, dummy.matrix);
      inst.setColorAt(i - 1, new THREE.Color().setHSL(0.1, 0.05 + rand() * 0.06, 0.45 + rand() * 0.18));
    }
  }
  inst.count = i;
  inst.castShadow = true;
  inst.receiveShadow = true;
  g.add(inst);
  return g;
}

function buildProps(L: Layout, shelter: SwedishCountrysideOptions["shelter"]): THREE.Group {
  const g = new THREE.Group();
  g.name = "swedish-countryside-props";
  const rand = seeded(L.seed + 41);
  if (shelter) {
    const s = buildShelter();
    s.position.set(shelter.x, Math.max(0, terrainHeight(L, shelter.x, shelter.z)), shelter.z);
    s.rotation.y = shelter.rot ?? 0;
    g.add(s);
    for (let i = 0; i < 4; i++) {
      const bale = buildHayBale(rand);
      const bx = shelter.x + 4.2 + (i % 2) * 1.4;
      const bz = shelter.z + 0.6 + Math.floor(i / 2) * 0.2;
      bale.position.set(bx, 0.62 + (i >= 2 ? 0 : 0), bz + (i >= 2 ? 1.3 : 0));
      if (i >= 2) bale.position.y = 0.62;
      bale.rotation.y = (rand() - 0.5) * 0.4;
      g.add(bale);
    }
  }
  // Dry-stone wall fragments in the outer pasture, following the paddock edge
  for (let k = 0; k < 5; k++) {
    const ang = -Math.PI * 0.92 + (k / 4) * Math.PI * 0.84 + (rand() - 0.5) * 0.1;
    let px: number;
    let pz: number;
    if (L.flatRect) {
      const r = L.flatRect;
      const cx = (r.minX + r.maxX) / 2;
      const cz = (r.minZ + r.maxZ) / 2;
      const rx = (r.maxX - r.minX) / 2 + 16 + rand() * 6;
      const rz = (r.maxZ - r.minZ) / 2 + 16 + rand() * 6;
      px = cx + Math.cos(ang) * rx;
      pz = cz + Math.sin(ang) * rz;
    } else {
      const rr = L.flatRadius + 14 + rand() * 8;
      px = L.centerX + Math.cos(ang) * rr;
      pz = L.centerZ + Math.sin(ang) * rr;
    }
    if (lakeDistance(L, px, pz) < 1.5) continue;
    const wall = buildStoneWall(7 + rand() * 5, L.seed + k * 3);
    wall.position.set(px, Math.max(0, terrainHeight(L, px, pz)) - 0.05, pz);
    wall.rotation.y = ang + Math.PI / 2 + (rand() - 0.5) * 0.3;
    g.add(wall);
  }
  return g;
}


// ---------------------------------------------------------------------------
// The realistic golf forest (src/modes/fantasy/course/realistic/forest.ts):
// photo-scanned oak, maple, birch and spruce with leaf cards, plus shrubs and
// bushes as understory, arranged as a dense sunlit Swedish woodland treeline.
// ---------------------------------------------------------------------------
// Sunlit summer leaf colours (linear). The golf courses' own summer palette (linear ~0.04, 0.086, 0.018)
// is a deep woodland green that reads as dark, muddy olive cut-outs against the bright yellow-green
// horse pasture and the pale lime hills, so the horse games lift it toward a warm, sunlit
// yellow-green that belongs to the same summer meadow.
const SUMMER_GREEN = [new THREE.Color(0.15, 0.238, 0.04), new THREE.Color(0.174, 0.264, 0.044), new THREE.Color(0.134, 0.22, 0.04), new THREE.Color(0.192, 0.282, 0.048)];
// Birch leaves are lighter and more yellow than oak in a Swedish summer.
const BIRCH_GREEN = [new THREE.Color(0.196, 0.286, 0.05), new THREE.Color(0.214, 0.304, 0.054), new THREE.Color(0.18, 0.268, 0.048)];
// Spruce stays the darker blue-green conifer, but lifted so it is not a near-black silhouette.
const SPRUCE_GREEN = [new THREE.Color(0.086, 0.16, 0.04), new THREE.Color(0.1, 0.178, 0.042), new THREE.Color(0.076, 0.146, 0.038)];
const TREE_HEIGHT: Record<string, [number, number]> = {
  oak: [12.5, 17.5],
  maple: [12.5, 17],
  birch: [15, 21.5],
  spruce: [16, 25],
  shrub: [2.6, 4.6],
  bush: [1.0, 1.9],
};

/**
 * Warm, sunlit atmospheric perspective for the golf forest in the horse games.
 * The horse scenes keep their fog far away (320-980 m) so the paddock stays crisp, which left the
 * treeline at 80-300 m fully saturated and dark, sitting like cut-outs on the bright hills.
 * Each forest material fades gently toward a warm summer haze with view distance, so the far
 * woods soften into the horizon like the golf courses' distant treelines.
 */
const HAZE_PARS = /* glsl */ `
uniform vec3 uHorseHazeColor;
`;
const HAZE_FRAG = /* glsl */ `
{
  float horseDist = length(vViewPosition);
  float horseHaze = smoothstep(110.0, 420.0, horseDist) * 0.26;
  gl_FragColor.rgb = mix(gl_FragColor.rgb, uHorseHazeColor, horseHaze);
}
`;
// Linear-space warm, pale summer haze
const HORSE_HAZE = new THREE.Color(0.56, 0.66, 0.42);
const hazedMaterials = new WeakSet<THREE.Material>();

function applyHorseHaze(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      const std = mat as THREE.MeshStandardMaterial;
      if (!std.isMeshStandardMaterial || hazedMaterials.has(std)) continue;
      hazedMaterials.add(std);
      const prev = std.onBeforeCompile;
      std.onBeforeCompile = (shader, renderer) => {
        prev.call(std, shader, renderer);
        shader.uniforms.uHorseHazeColor = { value: HORSE_HAZE };
        if (!shader.fragmentShader.includes("uHorseHazeColor")) {
          shader.fragmentShader = shader.fragmentShader
            .replace("#include <common>", "#include <common>\n" + HAZE_PARS)
            .replace("#include <fog_fragment>", "#include <fog_fragment>\n" + HAZE_FRAG);
        }
      };
      const prevKey = std.customProgramCacheKey.bind(std);
      std.customProgramCacheKey = () => prevKey() + "-horse-summer-haze";
      std.needsUpdate = true;
    }
  });
}

function buildGolfForest(
  L: Layout,
  frameTrees: number,
  groveTrees?: readonly (readonly [number, number, number?])[],
): THREE.Group {
  const rand = seeded(L.seed + 5);
  const instances: ForestInstance[] = [];
  // The forest LOD distances shrink with the tree scale (scale / 3.4): horse-game trees are
  // ~1x the scanned model, so without extra reach every tree beyond ~35-65 m turned into a flat
  // billboard and the background read as cone-like cut-outs. Keep the real leaf-card meshes out
  // to roughly 150 m (spruce) / 270 m (broadleaf), as on the golf courses.
  const add = (species: SpeciesId, x: number, z: number, sizeT: number, reach?: number) => {
    const variant = Math.floor(rand() * speciesVariantCount(species));
    const [h0, h1] = TREE_HEIGHT[species];
    const height = h0 + (h1 - h0) * sizeT;
    const scale = height / speciesNativeHeight(species, variant);
    const slim = species === "oak" ? 0.94 : species === "maple" ? 0.92 : species === "birch" ? 0.95 : 1;
    const spruce = species === "spruce";
    const palette = spruce ? SPRUCE_GREEN : species === "birch" ? BIRCH_GREEN : SUMMER_GREEN;
    const y = Math.max(-0.02, terrainHeight(L, x, z)) - 0.06 * scale;
    instances.push({
      species,
      variant,
      x,
      y,
      z,
      scale,
      slim: slim * (0.9 + rand() * 0.22),
      rotY: rand() * Math.PI * 2,
      lean: spruce ? (rand() - 0.5) * 0.03 : (rand() - 0.5) * 0.08,
      tint: palette[Math.floor(rand() * palette.length)].clone(),
      tintAmount: spruce ? 0.78 : 0.8,
      reach: reach ?? (spruce ? 4.4 : 4.2),
    });
  };

  const placed: { x: number; z: number }[] = [];
  const farEnough = (x: number, z: number, d: number) => placed.every((p) => Math.hypot(p.x - x, p.z - z) >= d);
  const target = 640 + frameTrees * 2;
  let tries = 0;
  while (placed.length < target && tries < target * 14) {
    tries++;
    const x = L.centerX + (rand() * 2 - 1) * L.extent * 0.95;
    const z = L.centerZ + (rand() * 2 - 1) * L.extent * 0.95;
    const out = outsideDistance(L, x, z);
    if (out < 9) continue;
    const ld = lakeDistance(L, x, z);
    if (ld < 1.22) continue;
    const stand = fbm(x * 0.016 + 5.5, z * 0.016 + 1.7, L.seed + 31, 3);
    // Dense woodland bands with open meadow clearings, thicker farther out
    const near = out < 60;
    const p = (near ? 0.34 : 0.2) + smoothstep(0.4, 0.64, stand) * 0.8;
    if (rand() > p) continue;
    if (!farEnough(x, z, near ? 7.5 : 6.5)) continue;
    if (terrainHeight(L, x, z) < -0.03) continue;
    const r = rand();
    let species: SpeciesId;
    const wooded = stand > 0.56;
    if (ld < 1.6) species = r < 0.5 ? "birch" : r < 0.75 ? "maple" : r < 0.9 ? "oak" : "spruce";
    else if (wooded) species = r < 0.62 ? "spruce" : r < 0.8 ? "birch" : r < 0.9 ? "oak" : "maple";
    else species = r < 0.32 ? "birch" : r < 0.58 ? "oak" : r < 0.8 ? "maple" : "spruce";
    add(species, x, z, rand());
    placed.push({ x, z });
    // understory around the trunk
    const shrubs = rand() < 0.6 ? 1 + Math.floor(rand() * 2) : 0;
    for (let i = 0; i < shrubs; i++) {
      const ang = rand() * Math.PI * 2;
      const d = 3 + rand() * 5;
      const sx = x + Math.cos(ang) * d;
      const sz = z + Math.sin(ang) * d;
      if (outsideDistance(L, sx, sz) < 6 || lakeDistance(L, sx, sz) < 1.15) continue;
      const low = rand() < 0.4;
      add(low ? "bush" : "shrub", sx, sz, rand(), low ? 3 : 2.2);
    }
  }
  // Close perimeter groves on the flat farm ground
  for (const [gx, gz, gs] of groveTrees ?? []) {
    if (lakeDistance(L, gx, gz) < 1.2) continue;
    const r = rand();
    const species: SpeciesId = r < 0.36 ? "spruce" : r < 0.62 ? "birch" : r < 0.82 ? "oak" : "maple";
    add(species, gx, gz, gs ?? rand());
    const shrubs = 1 + Math.floor(rand() * 2);
    for (let i = 0; i < shrubs; i++) {
      const ang = rand() * Math.PI * 2;
      const d = 3.5 + rand() * 4;
      add(rand() < 0.4 ? "bush" : "shrub", gx + Math.cos(ang) * d, gz + Math.sin(ang) * d, rand(), 3);
    }
  }
  const forest = buildRealisticForest(instances);
  const group = forest.group;
  group.name = "swedish-countryside-golf-forest";
  // Drive LOD / wind from the horse game's own camera and renderer (no golf scene controller here).
  // Groups are never rendered, so a tiny tick mesh drives the forest update every frame.
  const tick = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial());
  tick.geometry.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, 0.01, 0, 0, 0, 0.01, 0], 3));
  tick.frustumCulled = false;
  tick.name = "swedish-countryside-forest-tick";
  let glareTamed = false;
  tick.onBeforeRender = (renderer, scene, camera) => {
    realisticView.renderer = renderer;
    realisticView.position.setFromMatrixPosition(camera.matrixWorld);
    forest.update(performance.now() / 1000);
    // Species load asynchronously, so keep picking up new leaf / bark / billboard materials.
    applyHorseHaze(group);
    // Tame the low sun glare that washed out the right-hand hills and trees (horse games only).
    if (!glareTamed) {
      glareTamed = true;
      scene.traverse((o) => {
        if (!o.parent || !o.parent.name.startsWith("atmosphere-")) return;
        const mat = (o as THREE.Mesh).material as THREE.ShaderMaterial | undefined;
        if (mat && mat.uniforms && mat.uniforms.uSunIntensity) {
          mat.uniforms.uSunIntensity.value = Math.min(mat.uniforms.uSunIntensity.value, 0.42);
          mat.uniforms.uSunSize.value = Math.min(mat.uniforms.uSunSize.value, 0.034);
        }
      });
    }
  };
  group.add(tick);
  return group;
}

export function buildSwedishCountryside(opts: SwedishCountrysideOptions = {}): THREE.Group {
  const L: Layout = {
    centerX: opts.centerX ?? 0,
    centerZ: opts.centerZ ?? 0,
    flatRadius: opts.flatRadius ?? 40,
    extent: opts.extent ?? 330,
    seed: opts.seed ?? 7,
    hillScale: opts.hillScale ?? 1,
    flatRect: opts.flatRect,
    lake: opts.lake === undefined ? null : opts.lake,
  };
  const g = new THREE.Group();
  g.name = "swedish-countryside";
  g.add(buildTerrain(L));
  const lake = buildLake(L);
  if (lake) g.add(lake);
  g.add(buildGolfForest(L, opts.frameTrees ?? 0, opts.groveTrees));
  if (opts.props !== false) g.add(buildProps(L, opts.shelter ?? null));
  return g;
}

