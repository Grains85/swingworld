import { buildGiantGardenLandmark, isGiantGardenLandmark } from "./giantGarden";
import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import type { CourseField } from "./courseTerrain";
import type { CourseFeatureSpec, SignatureLandmarkKind } from "./courseTypes";
import {
  getBrushedMetalTexture,
  getCandyGingerbreadTexture,
  getHazardStripeTexture,
  getRobotPanelTexture,
  getContactShadowTexture,
  getSoftPuffTexture,
  getStudioEnvTexture,
  getPirateSailTexture,
  getSaturnRingTexture,
  getSaturnSurfaceTexture,
  getStoneMasonryTexture,
  getSuburbanBrickTexture,
  getVolcanicBasaltTexture,
  getVoxelBlockTexture,
} from "./photorealTextures";

export type VoxelTreePlacement = {
  x: number;
  y: number;
  z: number;
  scale: number;
  rotY: number;
  tint: number;
  /** a planned tree's kind (treePlan.ts); without it the kinds are dealt out in turn */
  kind?: "oak" | "birch" | "spruce";
};

/**
 * Draws a landmark built of many small parts as a few meshes: one for each material (and set of
 * vertex attributes). A rail's posts and a sail's bars are a hundred meshes otherwise, each drawn
 * again in every shadow cascade and in the water's mirror.
 */
function mergeLandmarkParts(root: THREE.Object3D, disposables: { dispose(): void }[]): void {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map<string, { mat: THREE.Material; geos: THREE.BufferGeometry[] }>();
  const meshes: THREE.Mesh[] = [];
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && !Array.isArray(m.material)) meshes.push(m);
  });
  for (const m of meshes) {
    const geo = m.geometry.clone();
    geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
    const mat = m.material as THREE.Material;
    const key = mat.uuid + "|" + Object.keys(geo.attributes).sort().join(",") + "|" + (geo.index ? "i" : "n");
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { mat, geos: [] };
      buckets.set(key, bucket);
    }
    bucket.geos.push(geo);
    m.removeFromParent();
  }
  for (const b of buckets.values()) {
    const merged = mergeGeometries(b.geos, false);
    for (const geo of b.geos) geo.dispose();
    if (!merged) continue;
    disposables.push(merged);
    const mesh = new THREE.Mesh(merged, b.mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
  }
}


/**
 * The clubhouse behind a links green as it stands there: a two-storey block of weathered buff
 * sandstone on a plinth, with a string course and cornice of dressed stone, sash windows in stone
 * surrounds, a gabled entrance bay with a clock, a hipped slate roof and its chimney stacks.
 * Built into `g` (front towards +z), for the Realistic look.
 */
function buildRealisticClubhouse(g: THREE.Group, disposables: { dispose(): void }[]): void {
  const hash = (x: number, y: number, z: number): number => {
    const v = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
    return v - Math.floor(v);
  };
  const noise = (x: number, y: number, z: number): number => {
    const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
    const fx = x - ix, fy = y - iy, fz = z - iz;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy), uz = fz * fz * (3 - 2 * fz);
    const l = (a: number, b: number, t: number): number => a + (b - a) * t;
    return l(
      l(l(hash(ix, iy, iz), hash(ix + 1, iy, iz), ux), l(hash(ix, iy + 1, iz), hash(ix + 1, iy + 1, iz), ux), uy),
      l(l(hash(ix, iy, iz + 1), hash(ix + 1, iy, iz + 1), ux), l(hash(ix, iy + 1, iz + 1), hash(ix + 1, iy + 1, iz + 1), ux), uy),
      uz,
    );
  };
  /** A block of ashlar: its faces stained by the weather (damp at the foot, streaked under the eaves, blotched by lichen). */
  const stoneBlock = (w: number, h: number, d: number): THREE.BufferGeometry => {
    const geo = new THREE.BoxGeometry(w, h, d, Math.max(2, Math.round(w)), Math.max(2, Math.round(h)), Math.max(2, Math.round(d)));
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const col = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const up = y / h + 0.5;
      const blotch = noise(x * 0.35 + 3, y * 0.5, z * 0.35 + 7) - 0.5;
      const streak = hash(Math.round(x * 2.1), 0, Math.round(z * 2.1)) - 0.5;
      const v = 0.215 + blotch * 0.07 - Math.pow(1 - up, 4) * 0.07 - Math.pow(up, 5) * 0.045 + streak * 0.04 * up;
      col[i * 3] = v * 1.06;
      col[i * 3 + 1] = v * 0.99;
      col[i * 3 + 2] = v * 0.84;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    return geo;
  };
  /** A hipped roof over a w x d plan: ridge along x, rising `rise` at 45 degrees on the ends. */
  const hippedRoof = (w: number, d: number, rise: number): THREE.BufferGeometry => {
    const hw = w / 2, hd = d / 2, r = Math.max(0.5, hw - hd);
    const A = [-hw, 0, hd], B = [hw, 0, hd], C = [hw, 0, -hd], D = [-hw, 0, -hd], E = [-r, rise, 0], F = [r, rise, 0];
    const tris = [A, B, F, A, F, E, C, D, E, C, E, F, B, C, F, D, A, E];
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(tris.flat(), 3));
    geo.computeVertexNormals();
    return geo;
  };
  /** A gable end: a triangle w wide and `rise` high, d deep (ridge along z). */
  const gable = (w: number, rise: number, d: number): THREE.BufferGeometry => {
    const hw = w / 2, hd = d / 2;
    const a = [-hw, 0, hd], b = [hw, 0, hd], c = [0, rise, hd], a2 = [-hw, 0, -hd], b2 = [hw, 0, -hd], c2 = [0, rise, -hd];
    const tris = [a, b, c, b2, a2, c2, a, c, c2, a, c2, a2, b, b2, c2, b, c2, c];
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(tris.flat(), 3));
    geo.computeVertexNormals();
    return geo;
  };
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.95 });
  const dressedMat = new THREE.MeshStandardMaterial({ color: 0x8a8170, roughness: 0.9 });
  const slateMat = new THREE.MeshStandardMaterial({ color: 0x33383d, roughness: 0.82, side: THREE.DoubleSide });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x161c22, roughness: 0.14 });
  const sashMat = new THREE.MeshStandardMaterial({ color: 0xbdb9ae, roughness: 0.7 });
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x1c2620, roughness: 0.6 });
  const potMat = new THREE.MeshStandardMaterial({ color: 0x6d4937, roughness: 0.9 });
  const clockMat = new THREE.MeshStandardMaterial({ color: 0xcfc9b8, roughness: 0.6 });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x232527, roughness: 0.6, metalness: 0.3 });
  const mainGeo = stoneBlock(34, 11, 14);
  const bayGeo = stoneBlock(11, 11.6, 3);
  const stackGeo = stoneBlock(1.7, 3.2, 1.2);
  const plinthGeo = new THREE.BoxGeometry(34.6, 0.9, 14.6);
  const bayPlinthGeo = new THREE.BoxGeometry(11.6, 0.9, 3.4);
  const courseGeo = new THREE.BoxGeometry(34.3, 0.26, 14.3);
  const bayCourseGeo = new THREE.BoxGeometry(11.3, 0.26, 3.3);
  const corniceGeo = new THREE.BoxGeometry(35, 0.5, 15);
  const roofGeo = hippedRoof(35.6, 15.6, 5.2);
  const gableGeo = gable(11.6, 3.8, 3.4);
  const surroundGeo = new THREE.BoxGeometry(1.95, 3.5, 0.3);
  const paneGeo = new THREE.BoxGeometry(1.4, 2.95, 0.14);
  const barVGeo = new THREE.BoxGeometry(0.07, 2.95, 0.2);
  const barHGeo = new THREE.BoxGeometry(1.4, 0.09, 0.2);
  const sillGeo = new THREE.BoxGeometry(2.2, 0.18, 0.5);
  const doorCaseGeo = new THREE.BoxGeometry(2.6, 4.1, 0.4);
  const doorGeo = new THREE.BoxGeometry(1.8, 3.4, 0.2);
  const stepGeo = new THREE.BoxGeometry(4.2, 0.22, 0.6);
  const potGeo = new THREE.CylinderGeometry(0.17, 0.22, 0.7, 8);
  const clockGeo = new THREE.CylinderGeometry(0.95, 0.95, 0.12, 24);
  clockGeo.rotateX(Math.PI / 2);
  const handGeo = new THREE.BoxGeometry(0.07, 0.7, 0.05);
  const poleGeo = new THREE.CylinderGeometry(0.06, 0.08, 6.5, 6);
  disposables.push(
    stoneMat, dressedMat, slateMat, glassMat, sashMat, doorMat, potMat, clockMat, ironMat,
    mainGeo, bayGeo, stackGeo, plinthGeo, bayPlinthGeo, courseGeo, bayCourseGeo, corniceGeo, roofGeo, gableGeo, surroundGeo, paneGeo, barVGeo, barHGeo, sillGeo,
    doorCaseGeo, doorGeo, stepGeo, potGeo, clockGeo, handGeo, poleGeo,
  );
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, ry = 0): THREE.Mesh => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.y = ry;
    g.add(mesh);
    return mesh;
  };
  add(plinthGeo, dressedMat, 0, 0.45, 0);
  add(mainGeo, stoneMat, 0, 6.4, 0);
  add(courseGeo, dressedMat, 0, 6.5, 0);
  add(corniceGeo, dressedMat, 0, 12.1, 0);
  add(roofGeo, slateMat, 0, 12.3, 0);
  // entrance bay under its own gable
  add(bayPlinthGeo, dressedMat, 0, 0.45, 8.3);
  add(bayGeo, stoneMat, 0, 6.7, 8.3);
  add(bayCourseGeo, dressedMat, 0, 6.5, 8.3);
  add(gableGeo, dressedMat, 0, 12.5, 8.3);
  add(clockGeo, clockMat, 0, 13.9, 10.02);
  add(handGeo, ironMat, 0, 14.2, 10.1);
  add(handGeo, ironMat, 0.22, 13.9, 10.1).rotation.z = Math.PI / 2;
  add(poleGeo, ironMat, 0, 19.2, 8.3);
  // a sash window in its stone surround, on a wall whose outer face is at (x, z) turned by ry
  const sash = (x: number, y: number, z: number, ry: number): void => {
    const ox = Math.sin(ry), oz = Math.cos(ry);
    add(surroundGeo, dressedMat, x + ox * 0.02, y, z + oz * 0.02, ry);
    add(paneGeo, glassMat, x + ox * 0.1, y, z + oz * 0.1, ry);
    add(barVGeo, sashMat, x + ox * 0.1, y, z + oz * 0.1, ry);
    add(barHGeo, sashMat, x + ox * 0.1, y, z + oz * 0.1, ry);
    add(sillGeo, dressedMat, x + ox * 0.12, y - 1.82, z + oz * 0.12, ry);
  };
  for (const y of [3.9, 9.3]) {
    for (const x of [-14.6, -11.2, -7.8, 7.8, 11.2, 14.6]) {
      sash(x, y, 7, 0);
      sash(x, y, -7, Math.PI);
    }
    for (const z of [-3.6, 3.6]) {
      sash(17, y, z, Math.PI / 2);
      sash(-17, y, z, -Math.PI / 2);
    }
  }
  for (const x of [-3.5, 3.5]) sash(x, 3.9, 9.8, 0);
  for (const x of [-3.5, 0, 3.5]) sash(x, 9.3, 9.8, 0);
  add(doorCaseGeo, dressedMat, 0, 2.95, 9.82);
  add(doorGeo, doorMat, 0, 2.6, 9.98);
  for (let k = 0; k < 3; k++) add(stepGeo, dressedMat, 0, 0.75 - k * 0.22, 10.3 + k * 0.5);
  // chimney stacks on the ridge, a pair of pots on each
  for (const x of [-9, -3, 3, 9]) {
    add(stackGeo, stoneMat, x, 18.2, 0);
    add(potGeo, potMat, x - 0.4, 20.1, 0);
    add(potGeo, potMat, x + 0.4, 20.1, 0);
  }
  mergeLandmarkParts(g, disposables);
}

/** A drawn surface for a landmark of the Realistic look (none without a canvas, as under Node). */
function landmarkCanvasTexture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D, rnd: () => number) => void, seed: number): THREE.CanvasTexture | null {
  if (typeof document === "undefined" || typeof document.createElement !== "function") return null;
  const c = document.createElement("canvas");
  if (!c || typeof c.getContext !== "function") return null;
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  let a = seed >>> 0;
  const rnd = (): number => {
    a = (a * 1664525 + 1013904223) >>> 0;
    return a / 4294967296;
  };
  draw(ctx, rnd);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/** A wall panel w x h facing +z with its lower edge at y = 0 (and a gable `gableRise` high on top), mapped tileW x tileH metres a tile; darker with damp at the foot. */
function landmarkWallPanel(w: number, h: number, gableRise: number, tileW: number, tileH: number): THREE.BufferGeometry {
  const nx = Math.max(2, Math.round(w / 1.5));
  const ny = 4;
  const rows = ny + (gableRise > 0 ? 1 : 0);
  const pos: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= nx; i++) {
      const x = j > ny ? 0 : (i / nx - 0.5) * w;
      const y = j > ny ? h + gableRise : (j / ny) * h;
      pos.push(x, y, 0);
      uv.push(x / tileW, y / tileH);
      const v = 1 - 0.22 * Math.pow(1 - Math.min(1, y / h), 3);
      col.push(v, v * 0.985, v * 0.96);
    }
  }
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < nx; i++) {
      const q = j * (nx + 1) + i;
      idx.push(q, q + 1, q + nx + 1, q + 1, q + nx + 2, q + nx + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** A box whose faces are mapped in metres (tile metres a tile), so brick or stone keeps its size on every face. */
function landmarkBlock(w: number, h: number, d: number, tile: number): THREE.BoxGeometry {
  const geo = new THREE.BoxGeometry(w, h, d);
  const nor = geo.attributes.normal as THREE.BufferAttribute;
  const uvA = geo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uvA.count; i++) {
    const across = Math.abs(nor.getX(i)) > 0.5 ? d : w;
    const up = Math.abs(nor.getY(i)) > 0.5 ? d : h;
    uvA.setXY(i, (uvA.getX(i) * across) / tile, (uvA.getY(i) * up) / tile);
  }
  return geo;
}

// surfaces shared by the timber houses of the Realistic look: lap siding, asphalt shingles, brick
const sidingTexMake = (): THREE.CanvasTexture | null =>
  landmarkCanvasTexture(256, 256, (ctx, rnd) => {
    const n = 10;
    const bh = 256 / n;
    for (let i = 0; i < n; i++) {
      const v = 214 + rnd() * 16;
      const gr = ctx.createLinearGradient(0, i * bh, 0, (i + 1) * bh);
      gr.addColorStop(0, `rgb(${v},${v - 2},${v - 8})`);
      gr.addColorStop(0.82, `rgb(${v - 16},${v - 18},${v - 24})`);
      gr.addColorStop(0.9, "rgb(96,94,88)");
      gr.addColorStop(1, "rgb(120,118,112)");
      ctx.fillStyle = gr;
      ctx.fillRect(0, i * bh, 256, bh);
      if (rnd() < 0.5) {
        ctx.fillStyle = "rgba(90,88,82,0.5)";
        ctx.fillRect(rnd() * 250, i * bh, 1.2, bh * 0.86);
      }
    }
    for (let k = 0; k < 40; k++) {
      ctx.fillStyle = "rgba(120,116,104,0.07)";
      ctx.fillRect(rnd() * 256, rnd() * 256, 2 + rnd() * 4, 30 + rnd() * 90);
    }
  }, 1907);

const shingleTexMake = (): THREE.CanvasTexture | null =>
  landmarkCanvasTexture(256, 256, (ctx, rnd) => {
    const rows = 8;
    const rh = 256 / rows;
    for (let r = 0; r < rows; r++) {
      const cols = 8;
      const cw = 256 / cols;
      const off = (r % 2) * cw * 0.5;
      for (let c = -1; c < cols; c++) {
        const v = 0.78 + rnd() * 0.36;
        ctx.fillStyle = `rgb(${Math.round(128 * v)},${Math.round(46 * v)},${Math.round(40 * v)})`;
        for (const wrap of [0, 256]) ctx.fillRect(c * cw + off + wrap - (c < 0 ? 0 : 0), r * rh, cw - 1, rh);
      }
      for (let k = 0; k < 500; k++) {
        ctx.fillStyle = rnd() < 0.5 ? "rgba(20,10,10,0.25)" : "rgba(210,150,140,0.2)";
        ctx.fillRect(rnd() * 256, r * rh + rnd() * rh, 1.4, 1.4);
      }
      const lap = ctx.createLinearGradient(0, r * rh, 0, (r + 1) * rh);
      lap.addColorStop(0, "rgba(0,0,0,0.5)");
      lap.addColorStop(0.22, "rgba(0,0,0,0.05)");
      lap.addColorStop(1, "rgba(255,255,255,0.05)");
      ctx.fillStyle = lap;
      ctx.fillRect(0, r * rh, 256, rh);
    }
  }, 3301);

const brickTexMake = (): THREE.CanvasTexture | null =>
  landmarkCanvasTexture(256, 256, (ctx, rnd) => {
    ctx.fillStyle = "#b9b2a6";
    ctx.fillRect(0, 0, 256, 256);
    const rows = 8;
    const rh = 256 / rows;
    const bw = 64;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * bw * 0.5;
      for (let c = -1; c < 5; c++) {
        const v = 0.78 + rnd() * 0.4;
        ctx.fillStyle = `rgb(${Math.round(142 * v)},${Math.round(70 * v)},${Math.round(54 * v)})`;
        for (const wrap of [0, 256]) ctx.fillRect(c * bw + off + wrap - 256 * (wrap ? 1 : 0) + 2, r * rh + 2, bw - 4, rh - 4);
      }
    }
  }, 5521);

/**
 * The house behind the green as it stands in a suburb: two storeys of white lap siding on a brick
 * footing, a shingled gable roof, sash windows with green shutters, a front porch on posts under its
 * own roof with steps up to the door, a brick chimney up the gable, and the old turquoise van on the
 * drive. Built into `g` (front towards +z; `side` is which side of the house the drive is), for the
 * Realistic look.
 */
function buildRealisticHouse(g: THREE.Group, disposables: { dispose(): void }[], side: number, groundAt: (x: number, z: number) => number): void {
  const W = 13;
  const D = 9.5;
  const FOOT = 1.0;
  const DEEP = 4;
  const WALL = 6.2;
  const RISE = 3.7;
  const eave = FOOT + WALL;
  // lap siding: each board laps the one below and shades it; the paint a little chalked and streaked
  const sidingTex = sidingTexMake();
  // asphalt shingles: courses of tabs, each a shade of its own, a shadow under every course
  const shingleTex = shingleTexMake();
  // brick in stretcher bond, the mortar pale
  const brickTex = brickTexMake();
  const sidingMat = new THREE.MeshStandardMaterial({ color: sidingTex ? 0xe8e6de : 0xc9c6bc, map: sidingTex ?? undefined, vertexColors: true, roughness: 0.82 });
  const shingleMat = new THREE.MeshStandardMaterial({ color: shingleTex ? 0xd8d2cc : 0x6b2a25, map: shingleTex ?? undefined, roughness: 0.92 });
  const brickMat = new THREE.MeshStandardMaterial({ color: brickTex ? 0xc8c2bc : 0x7d4636, map: brickTex ?? undefined, roughness: 0.92 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xcfccc2, roughness: 0.7 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x141a20, roughness: 0.12 });
  const shutterMat = new THREE.MeshStandardMaterial({ color: 0x27493a, roughness: 0.7 });
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x6e2019, roughness: 0.55 });
  const deckMat = new THREE.MeshStandardMaterial({ color: 0x8b877c, roughness: 0.9 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xb08a3a, roughness: 0.35, metalness: 0.8 });
  const vanMat = new THREE.MeshStandardMaterial({ color: 0x1c9c8e, roughness: 0.38, metalness: 0.2 });
  const vanWhiteMat = new THREE.MeshStandardMaterial({ color: 0xcfcdc4, roughness: 0.4, metalness: 0.1 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x141416, roughness: 0.95 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xb9bcc0, roughness: 0.25, metalness: 0.9 });
  disposables.push(sidingMat, shingleMat, brickMat, whiteMat, glassMat, shutterMat, doorMat, deckMat, brassMat, vanMat, vanWhiteMat, tireMat, chromeMat);
  for (const t of [sidingTex, shingleTex, brickTex]) if (t) disposables.push(t);
  const own = <T extends THREE.BufferGeometry>(geo: T): T => {
    disposables.push(geo);
    return geo;
  };
  const box = (w: number, h: number, d: number): THREE.BoxGeometry => own(new THREE.BoxGeometry(w, h, d));
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, ry = 0, parent: THREE.Object3D = g): THREE.Mesh => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.y = ry;
    parent.add(mesh);
    return mesh;
  };
  /** A roof slope w wide and len down the slope, shingled, lying level; turn it by its pitch about x. */
  const slope = (w: number, len: number): THREE.BoxGeometry => {
    const geo = box(w, 0.14, len);
    const uvA = geo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uvA.count; i++) uvA.setXY(i, uvA.getX(i) * (w / 2.4), uvA.getY(i) * (len / 1.6));
    return geo;
  };

  // footing and walls
  add(own(landmarkBlock(W + 0.2, FOOT + DEEP, D + 0.2, 0.62)), brickMat, 0, (FOOT - DEEP) / 2, 0);
  const frontWall = own(landmarkWallPanel(W, WALL, 0, 3, 1.5));
  const gableWall = own(landmarkWallPanel(D, WALL, RISE, 3, 1.5));
  add(frontWall, sidingMat, 0, FOOT, D / 2, 0);
  add(frontWall, sidingMat, 0, FOOT, -D / 2, Math.PI);
  add(gableWall, sidingMat, W / 2, FOOT, 0, Math.PI / 2);
  add(gableWall, sidingMat, -W / 2, FOOT, 0, -Math.PI / 2);
  const cornerGeo = box(0.22, WALL, 0.22);
  for (const [cx, cz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) add(cornerGeo, whiteMat, (cx * W) / 2, FOOT + WALL / 2, (cz * D) / 2);

  // roof
  const pitch = Math.atan2(RISE, D / 2);
  const slopeLen = Math.hypot(D / 2, RISE) + 0.65;
  const roofLen = W + 1.2;
  const slopeGeo = slope(roofLen, slopeLen);
  const bargeGeo = box(0.09, 0.26, slopeLen + 0.06);
  const fasciaGeo = box(roofLen, 0.22, 0.08);
  const ridgeY = eave + RISE;
  for (const turn of [0, Math.PI]) {
    const pivot = new THREE.Group();
    pivot.rotation.y = turn;
    g.add(pivot);
    const cy = ridgeY + 0.12 - Math.sin(pitch) * (slopeLen / 2);
    const cz = Math.cos(pitch) * (slopeLen / 2);
    add(slopeGeo, shingleMat, 0, cy, cz, 0, pivot).rotation.x = pitch;
    for (const sgn of [-1, 1]) add(bargeGeo, whiteMat, sgn * (roofLen / 2 - 0.02), cy - 0.08, cz, 0, pivot).rotation.x = pitch;
    add(fasciaGeo, whiteMat, 0, ridgeY + 0.02 - Math.sin(pitch) * slopeLen, Math.cos(pitch) * slopeLen, 0, pivot);
  }
  add(box(roofLen, 0.1, 0.3), shingleMat, 0, ridgeY + 0.16, 0);
  // an attic vent in each gable
  for (const sgn of [-1, 1]) add(box(0.9, 0.9, 0.08), whiteMat, sgn * (W / 2 + 0.03), eave + 1.5, 0, (sgn * Math.PI) / 2);

  // a sash window: white casing, two panes one over the other, a sill, green shutters either side
  const caseGeo = box(1.36, 1.86, 0.1);
  const paneGeo = box(1.1, 1.6, 0.05);
  const railGeo = box(1.1, 0.07, 0.09);
  const sillGeo = box(1.56, 0.09, 0.24);
  const shutterGeo = box(0.5, 1.8, 0.06);
  const windowAt = (x: number, y: number, z: number, ry: number, shutters = true): void => {
    const ox = Math.sin(ry);
    const oz = Math.cos(ry);
    const rx = Math.cos(ry);
    const rz = -Math.sin(ry);
    add(caseGeo, whiteMat, x + ox * 0.03, y, z + oz * 0.03, ry);
    add(paneGeo, glassMat, x + ox * 0.07, y, z + oz * 0.07, ry);
    add(railGeo, whiteMat, x + ox * 0.07, y, z + oz * 0.07, ry);
    add(sillGeo, whiteMat, x + ox * 0.1, y - 0.96, z + oz * 0.1, ry);
    if (shutters) for (const sgn of [-1, 1]) add(shutterGeo, shutterMat, x + ox * 0.04 + rx * sgn * 0.95, y, z + oz * 0.04 + rz * sgn * 0.95, ry);
  };
  const y1 = FOOT + 1.75;
  const y2 = FOOT + 4.75;
  for (const x of [-4.2, 0, 4.2]) windowAt(x, y2, D / 2, 0);
  for (const x of [-4.2, 4.2]) windowAt(x, y1, D / 2, 0);
  for (const x of [-4.2, 0, 4.2]) windowAt(x, y2, -D / 2, Math.PI);
  for (const x of [-4.2, 4.2]) windowAt(x, y1, -D / 2, Math.PI);
  for (const sgn of [-1, 1]) {
    for (const y of [y1, y2]) {
      windowAt((sgn * W) / 2, y, 2.5, (sgn * Math.PI) / 2, false);
      // (the chimney stands where the other window would be on the drive's side)
      if (sgn !== side) windowAt((sgn * W) / 2, y, -2.5, (sgn * Math.PI) / 2, false);
    }
  }
  // front door in its casing, a fanlight over it
  add(box(1.5, 2.6, 0.1), whiteMat, 0, FOOT + 1.3, D / 2 + 0.03);
  add(box(1.06, 2.15, 0.08), doorMat, 0, FOOT + 1.1, D / 2 + 0.08);
  add(box(1.06, 0.3, 0.06), glassMat, 0, FOOT + 2.38, D / 2 + 0.08);
  add(own(new THREE.SphereGeometry(0.05, 8, 6)), brassMat, 0.38, FOOT + 1.05, D / 2 + 0.15);

  // porch: a deck on brick piers, posts and a rail, its own shingled roof, steps down to the path
  const PW = 9.4;
  const PD = 2.5;
  const pz = D / 2 + PD / 2;
  add(box(PW, 0.16, PD), deckMat, 0, FOOT - 0.08, pz);
  add(own(landmarkBlock(PW - 0.2, FOOT + DEEP - 0.2, PD - 0.3, 0.62)), brickMat, 0, (FOOT - 0.2 - DEEP) / 2, pz);
  const postGeo = box(0.18, 2.75, 0.18);
  const railTop = box(2.0, 0.08, 0.08);
  const balGeo = box(0.05, 0.8, 0.05);
  for (const x of [-PW / 2 + 0.2, -1.3, 1.3, PW / 2 - 0.2]) add(postGeo, whiteMat, x, FOOT + 1.37, D / 2 + PD - 0.2);
  for (const sgn of [-1, 1]) {
    const cx = sgn * (PW / 2 + 1.3) * 0.5 - sgn * 0.1;
    const rail = add(railTop, whiteMat, cx, FOOT + 0.9, D / 2 + PD - 0.2);
    rail.scale.x = (PW / 2 - 1.5) / 2.0;
    for (let k = 0; k < 9; k++) add(balGeo, whiteMat, sgn * (1.5 + ((k + 0.5) / 9) * (PW / 2 - 1.7)), FOOT + 0.45, D / 2 + PD - 0.2);
  }
  add(box(PW + 0.3, 0.2, 0.14), whiteMat, 0, FOOT + 2.8, D / 2 + PD - 0.2);
  const pPitch = 0.3;
  const pLen = (PD + 0.5) / Math.cos(pPitch);
  add(slope(PW + 0.6, pLen), shingleMat, 0, FOOT + 3.0 + Math.sin(pPitch) * (pLen / 2) - 0.05, D / 2 + Math.cos(pPitch) * (pLen / 2) - 0.05).rotation.x = pPitch;
  for (let k = 0; k < 4; k++) add(box(2.4, 0.2, 0.34), deckMat, 0, FOOT - 0.3 - k * 0.24, D / 2 + PD + 0.17 + k * 0.34);
  add(own(landmarkBlock(2.6, DEEP, 1.5, 0.62)), brickMat, 0, FOOT - 1.25 - DEEP / 2, D / 2 + PD + 0.75);

  // chimney up the gable on the drive's side, a pot on it
  const chimH = ridgeY + 1.5 + DEEP;
  add(own(landmarkBlock(0.95, chimH, 1.5, 0.62)), brickMat, side * (W / 2 + 0.47), chimH / 2 - DEEP, -2.5);
  add(box(1.15, 0.14, 1.7), whiteMat, side * (W / 2 + 0.47), ridgeY + 1.55, -2.5);
  add(own(new THREE.CylinderGeometry(0.16, 0.2, 0.55, 8)), brickMat, side * (W / 2 + 0.47), ridgeY + 1.9, -2.5);

  // the van on the drive: turquoise below the windows, white above, chrome bumpers
  const van = new THREE.Group();
  van.position.set(-side * 10.5, groundAt(-side * 10.5, 6.5), 6.5);
  van.rotation.y = 0.25;
  g.add(van);
  add(box(5.4, 1.15, 2.1), vanMat, 0, 1.05, 0, 0, van);
  add(box(5.2, 0.95, 2.0), vanWhiteMat, -0.05, 2.1, 0, 0, van);
  add(box(5.0, 0.1, 1.9), vanWhiteMat, -0.05, 2.62, 0, 0, van);
  add(box(4.2, 0.6, 2.04), glassMat, -0.4, 2.1, 0, 0, van);
  add(box(0.06, 0.66, 1.7), glassMat, 2.56, 2.1, 0, 0, van);
  for (const sx of [-1, 1]) {
    add(box(0.14, 0.22, 2.2), chromeMat, sx * 2.76, 0.72, 0, 0, van);
    for (const sz of [-1, 1]) {
      const wheel = own(new THREE.CylinderGeometry(0.42, 0.42, 0.3, 16));
      wheel.rotateX(Math.PI / 2);
      add(wheel, tireMat, sx * 1.75, 0.42, sz * 0.95, 0, van);
      const hub = own(new THREE.CylinderGeometry(0.22, 0.22, 0.32, 12));
      hub.rotateX(Math.PI / 2);
      add(hub, chromeMat, sx * 1.75, 0.42, sz * 0.96, 0, van);
    }
  }
  for (const sz of [-1, 1]) add(own(new THREE.SphereGeometry(0.13, 10, 8)), chromeMat, 2.7, 1.25, sz * 0.7, 0, van);
  mergeLandmarkParts(g, disposables);
}

/**
 * The castle behind the green as one stands on its rock: curtain walls of weathered limestone on a
 * battered footing, round towers at the corners under conical slate roofs, a keep with a great
 * tower rising out of it, battlements on corbels round every wall head, a gatehouse with a pointed
 * arch, an iron-bound gate and a causeway up to it, lancet windows and arrow slits.
 * Built into `g` (front towards +z), for the Realistic look; returns the pennants, which move.
 */
function buildRealisticCastle(g: THREE.Group, disposables: { dispose(): void }[]): THREE.Mesh[] {
  // coursed limestone: blocks of uneven length, each its own grey or buff, joints dark, rain streaks down the face
  const stoneTex = landmarkCanvasTexture(512, 512, (ctx, rnd) => {
    ctx.fillStyle = "#6e695f";
    ctx.fillRect(0, 0, 512, 512);
    const rows = 8;
    const rh = 512 / rows;
    for (let r = 0; r < rows; r++) {
      let x = -rnd() * 60;
      while (x < 512) {
        const w = 60 + rnd() * 90;
        // (near one another in tone: a wall of blocks each light or dark reads as a chequerboard)
        const v = 140 + rnd() * 18 + (rnd() < 0.12 ? -14 : 0);
        const buff = rnd() * 12;
        ctx.fillStyle = `rgb(${Math.round(v + buff * 0.6)},${Math.round(v)},${Math.round(v - buff)})`;
        for (const off of [0, -512]) ctx.fillRect(x + off + 2, r * rh + 2, w - 4, rh - 4);
        // the face of a block is not flat: pits and a darker lower edge
        for (let k = 0; k < w * 0.5; k++) {
          const sx = x + 3 + rnd() * (w - 6);
          const sy = r * rh + 3 + rnd() * (rh - 6);
          ctx.fillStyle = rnd() < 0.6 ? "rgba(40,36,30,0.28)" : "rgba(226,220,206,0.22)";
          for (const off of [0, -512]) ctx.fillRect(sx + off, sy, 2 + rnd() * 2, 2 + rnd() * 2);
        }
        ctx.fillStyle = "rgba(30,26,22,0.22)";
        for (const off of [0, -512]) ctx.fillRect(x + off + 2, (r + 1) * rh - 9, w - 4, 7);
        x += w;
      }
    }
    for (let k = 0; k < 60; k++) {
      const sx = rnd() * 512;
      const g2 = ctx.createLinearGradient(0, 0, 0, 512);
      g2.addColorStop(0, "rgba(40,38,32,0.16)");
      g2.addColorStop(1, "rgba(40,38,32,0)");
      ctx.fillStyle = g2;
      ctx.fillRect(sx, 0, 3 + rnd() * 10, 512);
    }
  }, 6007);
  // slates in courses, blue-grey, no two alike
  const slateTex = landmarkCanvasTexture(256, 256, (ctx, rnd) => {
    const rows = 10;
    const rh = 256 / rows;
    for (let r = 0; r < rows; r++) {
      const cols = 10;
      const cw = 256 / cols;
      const off = (r % 2) * cw * 0.5;
      for (let c = -1; c < cols; c++) {
        const v = 0.78 + rnd() * 0.4;
        ctx.fillStyle = `rgb(${Math.round(66 * v)},${Math.round(80 * v)},${Math.round(102 * v)})`;
        for (const wrap of [0, 256]) ctx.fillRect(c * cw + off + wrap - (wrap ? 256 : 0) + 256 * (wrap ? 1 : 0), r * rh, cw - 1, rh);
      }
      const lap = ctx.createLinearGradient(0, r * rh, 0, (r + 1) * rh);
      lap.addColorStop(0, "rgba(0,0,0,0.5)");
      lap.addColorStop(0.25, "rgba(0,0,0,0.04)");
      lap.addColorStop(1, "rgba(255,255,255,0.06)");
      ctx.fillStyle = lap;
      ctx.fillRect(0, r * rh, 256, rh);
    }
  }, 7103);
  const stoneMat = new THREE.MeshStandardMaterial({ color: stoneTex ? 0xb6b1a6 : 0x8d887d, map: stoneTex ?? undefined, roughness: 0.94 });
  const dressedMat = new THREE.MeshStandardMaterial({ color: 0x8f8a7e, roughness: 0.9 });
  const slateMat = new THREE.MeshStandardMaterial({ color: slateTex ? 0xe6e6ea : 0x3b4a60, map: slateTex ?? undefined, roughness: 0.6, metalness: 0.05 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x0e0f11, roughness: 0.6 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x3b2a1b, roughness: 0.88 });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x232527, roughness: 0.6, metalness: 0.4 });
  const leadMat = new THREE.MeshStandardMaterial({ color: 0x6f7680, roughness: 0.5, metalness: 0.5 });
  const pathMat = new THREE.MeshStandardMaterial({ color: 0x4f493e, roughness: 1 });
  const bannerMat = new THREE.MeshStandardMaterial({ color: 0x74141a, roughness: 0.7, side: THREE.DoubleSide });
  disposables.push(stoneMat, dressedMat, slateMat, darkMat, woodMat, ironMat, leadMat, pathMat, bannerMat);
  for (const t of [stoneTex, slateTex]) if (t) disposables.push(t);
  const own = <T extends THREE.BufferGeometry>(geo: T): T => {
    disposables.push(geo);
    return geo;
  };
  const TILE = 3.2; // metres a tile of eight courses covers
  const block = (w: number, h: number, d: number): THREE.BoxGeometry => own(landmarkBlock(w, h, d, TILE));
  const box = (w: number, h: number, d: number): THREE.BoxGeometry => own(new THREE.BoxGeometry(w, h, d));
  /** A round of masonry: the courses run level round it, a whole number of tiles to the turn. */
  const drum = (rTop: number, rBot: number, h: number): THREE.CylinderGeometry => {
    const geo = own(new THREE.CylinderGeometry(rTop, rBot, h, 22, 1));
    const uvA = geo.attributes.uv as THREE.BufferAttribute;
    const turns = Math.max(1, Math.round((2 * Math.PI * rBot) / TILE));
    for (let i = 0; i < uvA.count; i++) uvA.setXY(i, uvA.getX(i) * turns, (uvA.getY(i) * h) / TILE);
    return geo;
  };
  /** A conical roof of slate. */
  const cone = (r: number, h: number): THREE.ConeGeometry => {
    const geo = own(new THREE.ConeGeometry(r, h, 22, 1));
    const uvA = geo.attributes.uv as THREE.BufferAttribute;
    const turns = Math.max(2, Math.round((2 * Math.PI * r) / 2.2));
    for (let i = 0; i < uvA.count; i++) uvA.setXY(i, uvA.getX(i) * turns, (uvA.getY(i) * Math.hypot(r, h)) / 1.8);
    return geo;
  };
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, ry = 0): THREE.Mesh => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.y = ry;
    g.add(mesh);
    return mesh;
  };
  const merlonGeo = block(1.25, 1.35, 0.7);
  const corbelGeo = box(0.42, 0.5, 0.5);
  /** Battlements round the head of a rectangular wall w x d whose top is at y: a band on corbels, then merlons. */
  const battlements = (cx: number, cz: number, w: number, d: number, y: number): void => {
    add(box(w + 0.7, 0.34, d + 0.7), dressedMat, cx, y - 0.17, cz);
    for (const [len, fixed, alongX] of [[w, d / 2, true], [d, w / 2, false]] as const) {
      const n = Math.max(2, Math.round(len / 2.5));
      for (let i = 0; i < n; i++) {
        const t = ((i + 0.5) / n - 0.5) * len;
        for (const sgn of [-1, 1]) {
          const x = alongX ? cx + t : cx + sgn * (fixed + 0.02);
          const z = alongX ? cz + sgn * (fixed + 0.02) : cz + t;
          add(merlonGeo, stoneMat, x, y + 0.675, z, alongX ? 0 : Math.PI / 2);
          add(corbelGeo, dressedMat, alongX ? x : cx + sgn * (fixed + 0.22), y - 0.55, alongX ? cz + sgn * (fixed + 0.22) : z);
          add(corbelGeo, dressedMat, alongX ? x + len / n / 2 : cx + sgn * (fixed + 0.22), y - 0.55, alongX ? cz + sgn * (fixed + 0.22) : z + len / n / 2);
        }
      }
    }
  };

  // the battered footing the walls stand on, carried well down into the hill
  {
    const tw = 22.5, td = 16.5, bw = 28, bd = 22, yT = 4.0, yB = -7;
    const P = (x: number, y: number, z: number): number[] => [x, y, z];
    const quads: number[][][] = [
      [P(-bw / 2, yB, bd / 2), P(bw / 2, yB, bd / 2), P(tw / 2, yT, td / 2), P(-tw / 2, yT, td / 2)],
      [P(bw / 2, yB, -bd / 2), P(-bw / 2, yB, -bd / 2), P(-tw / 2, yT, -td / 2), P(tw / 2, yT, -td / 2)],
      [P(bw / 2, yB, bd / 2), P(bw / 2, yB, -bd / 2), P(tw / 2, yT, -td / 2), P(tw / 2, yT, td / 2)],
      [P(-bw / 2, yB, -bd / 2), P(-bw / 2, yB, bd / 2), P(-tw / 2, yT, td / 2), P(-tw / 2, yT, -td / 2)],
      [P(-tw / 2, yT, td / 2), P(tw / 2, yT, td / 2), P(tw / 2, yT, -td / 2), P(-tw / 2, yT, -td / 2)],
    ];
    const pos: number[] = [];
    const uv: number[] = [];
    for (const q of quads) {
      const wLen = Math.hypot(q[1][0] - q[0][0], q[1][2] - q[0][2]) / TILE;
      const hLen = Math.hypot(q[3][0] - q[0][0], q[3][1] - q[0][1], q[3][2] - q[0][2]) / TILE;
      const uvs = [[0, 0], [wLen, 0], [wLen, hLen], [0, hLen]];
      for (const k of [0, 1, 2, 0, 2, 3]) {
        pos.push(...q[k]);
        uv.push(...uvs[k]);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    geo.computeVertexNormals();
    add(own(geo), stoneMat, 0, 0, 0);
  }

  // curtain walls and the keep inside them
  add(block(20, 8.5, 14), stoneMat, 0, 8.25, 0);
  battlements(0, 0, 20, 14, 12.5);
  add(block(12, 7.4, 9.5), stoneMat, 0, 16.2, -1);
  battlements(0, -1, 12, 9.5, 19.9);
  add(box(20.3, 0.3, 14.3), dressedMat, 0, 4.3, 0);

  // gatehouse: stands out from the front wall, the gate in a pointed arch, a slit either side and over it
  add(block(6.6, 10.4, 2.6), stoneMat, 0, 9.2, 8.2);
  battlements(0, 8.2, 6.6, 2.6, 14.4);
  const arch = (w: number, spring: number, h: number): THREE.ShapeGeometry => {
    const sh = new THREE.Shape();
    sh.moveTo(-w / 2, 0);
    sh.lineTo(w / 2, 0);
    sh.lineTo(w / 2, spring);
    sh.quadraticCurveTo(w / 2, h * 0.94, 0, h);
    sh.quadraticCurveTo(-w / 2, h * 0.94, -w / 2, spring);
    sh.closePath();
    return own(new THREE.ShapeGeometry(sh, 10));
  };
  add(arch(4.3, 3.3, 6.1), dressedMat, 0, 4.0, 9.52);
  add(arch(3.5, 3.0, 5.5), woodMat, 0, 4.0, 9.56);
  for (const y of [5.0, 6.6, 8.0]) add(box(3.4, 0.16, 0.06), ironMat, 0, y, 9.6);
  add(box(0.08, 4.6, 0.07), ironMat, 0, 6.3, 9.6);
  const slitGeo = box(0.22, 1.5, 0.12);
  const lancetGeo = box(0.7, 2.2, 0.14);
  const lancetCase = box(1.0, 2.6, 0.1);
  for (const x of [-2.4, 2.4]) add(slitGeo, darkMat, x, 8.4, 9.5);
  add(slitGeo, darkMat, 0, 12.0, 9.5);
  for (const x of [-7.6, -4.6, 4.6, 7.6]) add(slitGeo, darkMat, x, 8.6, 7.02);
  for (const z of [-3.5, 0, 3.5]) for (const sgn of [-1, 1]) add(slitGeo, darkMat, sgn * 10.02, 8.6, z, Math.PI / 2);
  // lancet windows of the keep
  for (const x of [-3.6, 0, 3.6]) {
    add(lancetCase, dressedMat, x, 16.6, 3.77);
    add(lancetGeo, darkMat, x, 16.6, 3.8);
  }
  for (const z of [-3, 1]) for (const sgn of [-1, 1]) {
    add(lancetCase, dressedMat, sgn * 6.02, 16.6, z, Math.PI / 2);
    add(lancetGeo, darkMat, sgn * 6.05, 16.6, z, Math.PI / 2);
  }
  // causeway up to the gate: a ramp between low walls of the same stone, gravel underfoot
  {
    const hw = 1.9, top = 4.02, run = 15, fall = 6.2, bottom = -7, lip = 0.45;
    const sidePos: number[] = [];
    const sideUv: number[] = [];
    const quad = (pts: number[][], uAxis: 0 | 2): void => {
      for (const k of [0, 1, 2, 0, 2, 3]) {
        sidePos.push(...pts[k]);
        sideUv.push(pts[k][uAxis] / TILE, pts[k][1] / TILE);
      }
    };
    for (const sgn of [-1, 1]) {
      const x0 = sgn * hw;
      const x1 = sgn * (hw + 0.5);
      // outer and inner face and the top of the low wall
      const o = [[x1, bottom, 0], [x1, bottom, run], [x1, top - fall + lip, run], [x1, top + lip, 0]];
      const inn = [[x0, bottom, run], [x0, bottom, 0], [x0, top + lip, 0], [x0, top - fall + lip, run]];
      const cap = [[x0, top + lip, 0], [x1, top + lip, 0], [x1, top - fall + lip, run], [x0, top - fall + lip, run]];
      quad(sgn > 0 ? o : [o[1], o[0], o[3], o[2]], 2);
      quad(sgn > 0 ? inn : [inn[1], inn[0], inn[3], inn[2]], 2);
      quad(sgn > 0 ? [cap[0], cap[3], cap[2], cap[1]] : cap, 2);
    }
    quad([[-hw - 0.5, bottom, run], [hw + 0.5, bottom, run], [hw + 0.5, top - fall + lip, run], [-hw - 0.5, top - fall + lip, run]], 0);
    const sides = new THREE.BufferGeometry();
    sides.setAttribute("position", new THREE.Float32BufferAttribute(sidePos, 3));
    sides.setAttribute("uv", new THREE.Float32BufferAttribute(sideUv, 2));
    sides.computeVertexNormals();
    add(own(sides), stoneMat, 0, 0, 9.5);
    const deck = new THREE.BufferGeometry();
    const a = [-hw, top, 0], b = [hw, top, 0], c = [hw, top - fall, run], e = [-hw, top - fall, run];
    deck.setAttribute("position", new THREE.Float32BufferAttribute([a, e, c, a, c, b].flat(), 3));
    deck.computeVertexNormals();
    add(own(deck), pathMat, 0, 0, 9.5);
  }

  // towers: four at the corners and the great tower out of the keep, each under a slate cone with a lead finial
  const tips: [number, number, number][] = [];
  const tower = (x: number, z: number, r: number, base: number, top: number, roofH: number): void => {
    const h = top - base;
    add(drum(r, r * 1.06, h), stoneMat, x, base + h / 2, z);
    // the head of the tower stands out on a ring of corbels under the eaves
    add(own(new THREE.CylinderGeometry(r + 0.38, r + 0.05, 0.7, 22)), dressedMat, x, top - 0.1, z);
    add(drum(r + 0.36, r + 0.36, 1.5), stoneMat, x, top + 1.0, z);
    add(cone(r + 0.95, roofH), slateMat, x, top + 1.75 + roofH / 2, z);
    add(own(new THREE.CylinderGeometry(0.05, 0.12, 1.6, 6)), leadMat, x, top + 1.75 + roofH + 0.7, z);
    add(own(new THREE.SphereGeometry(0.2, 10, 8)), leadMat, x, top + 1.75 + roofH + 0.1, z);
    tips.push([x, top + 1.75 + roofH + 1.1, z]);
    // slits up the tower, each lighting a turn of the stair
    for (let k = 0; k < 3; k++) {
      const ang = Math.atan2(x, z) + (k - 1) * 0.9;
      const yy = base + h * (0.38 + k * 0.2);
      const m = add(slitGeo, darkMat, x + Math.sin(ang) * (r * 1.03 + 0.01), yy, z + Math.cos(ang) * (r * 1.03 + 0.01), ang);
      m.scale.y = 0.9;
    }
    for (let k = 0; k < 4; k++) {
      const ang = Math.atan2(x, z) + (k - 1.5) * 0.8;
      add(slitGeo, darkMat, x + Math.sin(ang) * (r + 0.37), top + 1.0, z + Math.cos(ang) * (r + 0.37), ang).scale.set(1.6, 0.5, 1);
    }
  };
  for (const [tx, tz] of [[-10, -7], [10, -7], [-10, 7], [10, 7]]) tower(tx, tz, 2.45, -3, 17.6, 7.2);
  tower(0, -2.2, 3.0, 12.5, 26.5, 9.4);
  mergeLandmarkParts(g, disposables);

  const pennantGeo = own(new THREE.PlaneGeometry(2.6, 0.8));
  pennantGeo.translate(1.3, 0, 0);
  const pennants: THREE.Mesh[] = [];
  for (const [x, y, z] of tips) {
    const pen = new THREE.Mesh(pennantGeo, bannerMat);
    pen.position.set(x, y, z);
    g.add(pen);
    pennants.push(pen);
  }
  return pennants;
}

/**
 * The volcano beyond the green as one stands over a plain: a cone that steepens towards its
 * summit, furrowed by gullies, dark basalt below and grey ash and rust-red cinder above, its rim
 * breached on the near side where lava spills out and runs down the gullies, glowing in the middle
 * and crusting over at the edges and lower down; a smaller cone on its flank; a plume of ash and
 * steam from the crater, lit from below where it leaves it. With `withFall` a stream comes down the
 * near flank instead of one of the flows. Built into `g` (the tee lies towards +z), for the
 * Realistic look; returns what moves it.
 */
function buildRealisticVolcano(g: THREE.Group, disposables: { dispose(): void }[], side: number, withFall: boolean): (t: number) => void {
  const own = <T extends THREE.BufferGeometry>(geo: T): T => {
    disposables.push(geo);
    return geo;
  };
  const rockTex = landmarkCanvasTexture(256, 256, (ctx, rnd) => {
    ctx.fillStyle = "#8c8c8c";
    ctx.fillRect(0, 0, 256, 256);
    for (let k = 0; k < 90; k++) {
      const x = rnd() * 256, y = rnd() * 256, r = 8 + rnd() * 30;
      const gr = ctx.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, rnd() < 0.5 ? "rgba(60,60,60,0.3)" : "rgba(190,190,190,0.25)");
      gr.addColorStop(1, "rgba(128,128,128,0)");
      ctx.fillStyle = gr;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    for (let k = 0; k < 2600; k++) {
      ctx.fillStyle = rnd() < 0.55 ? "rgba(30,30,30,0.4)" : "rgba(220,220,220,0.32)";
      const sz = 1 + rnd() * 2.4;
      ctx.fillRect(rnd() * 256, rnd() * 256, sz, sz);
    }
    for (let k = 0; k < 50; k++) {
      let x = rnd() * 256, y = rnd() * 256;
      ctx.strokeStyle = "rgba(20,20,20,0.4)";
      ctx.lineWidth = 0.7 + rnd();
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let q = 0; q < 5; q++) {
        x += (rnd() - 0.5) * 9;
        y += 4 + rnd() * 9;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }, 9203);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: rockTex ?? undefined, bumpMap: rockTex ?? undefined, bumpScale: 2.5, vertexColors: true, roughness: 0.96 });
  // lava and the glow in the crater shine of themselves: brighter than anything the sun lights
  const lavaMat = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, side: THREE.DoubleSide });
  const waterMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.25, side: THREE.DoubleSide });
  disposables.push(rockMat, lavaMat, waterMat);
  if (rockTex) disposables.push(rockTex);

  type Cone = { R: number; H: number; rim: number; craterDepth: number; seed: number; breach: number };
  const wave = (a: number, c: Cone, k: number, i: number): number => Math.sin(k * a + c.seed * (1.3 + i * 2.1) + i * 1.7);
  /** Where the cone's surface is at angle a, a share rho of the way out from its axis (rim at c.rim). */
  const surface = (c: Cone, a: number, rho: number, out: THREE.Vector3): THREE.Vector3 => {
    const t = Math.max(0, (rho - c.rim) / (1 - c.rim));
    // gullies cut deeper the farther down the slope; ridges between them
    const gully = 0.55 * Math.abs(wave(a, c, 3, 0)) + 0.3 * Math.abs(wave(a, c, 5.5, 1)) + 0.15 * Math.abs(wave(a, c, 9.5, 2)) - 0.45;
    const lobes = 0.5 * wave(a, c, 1, 3) + 0.3 * wave(a, c, 2, 4);
    const r = rho * c.R * (1 + t * (0.3 * gully + 0.12 * lobes) + (0.03 * wave(a, c, 17, 5) + 0.014 * wave(a + rho * 2, c, 29, 8)) * Math.min(1, t * 3));
    let y: number;
    if (rho >= c.rim) {
      y = c.H * Math.pow(1 - t, 1.6) + 1.6 * t * (1 - t) * wave(a + rho * 4, c, 6, 6);
      // the rim stands uneven, and low where it is breached towards the tee
      const dA = Math.atan2(Math.sin(a - c.breach), Math.cos(a - c.breach));
      const rimNear = Math.exp(-t * 14);
      y += rimNear * (1.5 * wave(a, c, 2.5, 7) - 4.2 * Math.exp(-dA * dA * 2.2));
      // the foot runs on down into the ground the hill stands in
      if (rho > 1) y = -(rho - 1) * c.R * 0.9;
    } else {
      const inner = rho / c.rim;
      const rimY = surface(c, a, c.rim, out).y;
      y = rimY - c.craterDepth * (1 - inner * inner);
    }
    return out.set(Math.cos(a) * r, y, Math.sin(a) * r);
  };
  const cone = (c: Cone, radial: number, rings: number): THREE.BufferGeometry => {
    const pos: number[] = [];
    const uv: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    const v = new THREE.Vector3();
    const total = rings + 6;
    for (let j = 0; j <= total; j++) {
      // rings: crater floor to rim (6), rim to foot (rings - 2), two more below the ground
      const rho = j <= 6 ? (j / 6) * c.rim : j <= total - 2 ? c.rim + ((j - 6) / (total - 8)) * (1 - c.rim) : 1 + (j - (total - 2)) * 0.12;
      for (let i = 0; i <= radial; i++) {
        const a = (i / radial) * Math.PI * 2;
        surface(c, a, Math.max(0.001, rho), v);
        pos.push(v.x, v.y, v.z);
        uv.push((i / radial) * Math.max(4, Math.round(c.R / 2.2)), (rho * c.R) / 9);
        const t = Math.max(0, (rho - c.rim) / (1 - c.rim));
        const up = v.y / c.H;
        const n = 0.5 + 0.5 * Math.sin(a * 7 + rho * 23 + c.seed) * Math.sin(a * 3 - rho * 11);
        // basalt, nearly black; ash greys the upper slopes; cinder rusts the rim and the crater; scrub greens the foot
        let cr = 0.05 + 0.03 * n, cg = 0.046 + 0.027 * n, cb = 0.042 + 0.024 * n;
        const ash = Math.min(1, Math.max(0, (up - 0.45) * 2.2)) * (0.55 + 0.45 * n);
        cr += ash * 0.075; cg += ash * 0.07; cb += ash * 0.066;
        const cinder = Math.exp(-t * 9) * (0.5 + 0.5 * n) + (rho < c.rim ? 0.5 : 0);
        cr += cinder * 0.07; cg += cinder * 0.005; cb -= cinder * 0.012;
        const scrub = Math.min(1, Math.max(0, (t - 0.72) * 3.2)) * (0.35 + 0.65 * (1 - n));
        cr += scrub * (0.03 - cr * 0.4); cg += scrub * (0.055 - cg * 0.2); cb += scrub * (0.014 - cb * 0.5);
        col.push(cr, cg, Math.max(0.01, cb));
      }
    }
    for (let j = 0; j < total; j++) {
      for (let i = 0; i < radial; i++) {
        const q = j * (radial + 1) + i;
        idx.push(q, q + 1, q + radial + 1, q + 1, q + radial + 2, q + radial + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    // (the first and the last column are the same line on the cone: one normal for both, or a seam shows)
    const nor = geo.attributes.normal as THREE.BufferAttribute;
    for (let j = 0; j <= total; j++) {
      const q0 = j * (radial + 1);
      const q1 = q0 + radial;
      v.set(nor.getX(q0) + nor.getX(q1), nor.getY(q0) + nor.getY(q1), nor.getZ(q0) + nor.getZ(q1)).normalize();
      nor.setXYZ(q0, v.x, v.y, v.z);
      nor.setXYZ(q1, v.x, v.y, v.z);
    }
    return own(geo);
  };
  /** A ribbon lying on the cone from rho0 to rho1 down the angle a0 (it wanders a little), `colour` giving middle and edge at each step. */
  const ribbon = (c: Cone, a0: number, rho0: number, rho1: number, width: number, phase: number, colour: (s: number, edge: boolean, out: number[]) => void): THREE.BufferGeometry => {
    const N = 90;
    const pos: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    const p = new THREE.Vector3(), pa = new THREE.Vector3(), pr = new THREE.Vector3(), tanA = new THREE.Vector3(), tanR = new THREE.Vector3(), nrm = new THREE.Vector3();
    const tmp: number[] = [0, 0, 0];
    for (let k = 0; k <= N; k++) {
      const sK = k / N;
      const rho = rho0 + (rho1 - rho0) * sK;
      const a = a0 + 0.2 * Math.sin(sK * 7 + phase) * sK + 0.07 * Math.sin(sK * 19 + phase * 2);
      surface(c, a, rho, p);
      surface(c, a + 0.01, rho, pa);
      surface(c, a, rho + 0.01, pr);
      tanA.subVectors(pa, p).normalize();
      tanR.subVectors(pr, p).normalize();
      nrm.crossVectors(tanR, tanA).normalize();
      if (nrm.y < 0) nrm.negate();
      // widest where it has spread out on the gentler lower slope, a thread where it tails off
      const w = width * (0.6 + 0.55 * sK) * Math.min(1, (1 - sK) * 5 + 0.12) * (1 + 0.35 * Math.sin(sK * 13 + phase) + 0.2 * Math.sin(sK * 37 + phase * 3));
      for (const e of [-1, 0, 1]) {
        pos.push(p.x + tanA.x * w * e + nrm.x * 0.45, p.y + tanA.y * w * e + nrm.y * 0.45 - Math.abs(e) * 0.3, p.z + tanA.z * w * e + nrm.z * 0.45);
        colour(sK, e !== 0, tmp);
        col.push(tmp[0], tmp[1], tmp[2]);
      }
    }
    for (let k = 0; k < N; k++) {
      const q = k * 3;
      idx.push(q, q + 3, q + 1, q + 1, q + 3, q + 4, q + 1, q + 4, q + 2, q + 2, q + 4, q + 5);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return own(geo);
  };

  const FRONT = Math.PI / 2;
  const main: Cone = { R: 47, H: 49, rim: 0.165, craterDepth: 7, seed: 3.7, breach: FRONT - side * 0.25 };
  const peak = new THREE.Mesh(cone(main, 168, 48), rockMat);
  peak.castShadow = true;
  peak.receiveShadow = true;
  g.add(peak);
  const flank: Cone = { R: 19, H: 21, rim: 0.2, craterDepth: 3, seed: 8.1, breach: FRONT + 1.2 };
  const small = new THREE.Mesh(cone(flank, 64, 26), rockMat);
  small.position.set(-side * 30, -1, 14);
  small.castShadow = true;
  small.receiveShadow = true;
  g.add(small);

  // lava: white-yellow where it leaves the crater, orange in the stream, a dark red crust at its edges and where it has cooled
  const lava = (hot: number) => (sK: number, edge: boolean, out: number[]): void => {
    // (the skin of a flow cools and darkens in patches, the more the farther it has run; the stream shows between them)
    const skin = Math.max(0, Math.sin(sK * 53 + hot * 9) * Math.sin(sK * 17 + 1.3) - 0.25 + 0.5 * sK);
    const heat = hot * (1 - 0.6 * sK) * Math.max(0.06, 1 - 1.6 * skin);
    if (edge) {
      out[0] = 0.5 * heat + 0.035;
      out[1] = 0.04 * heat + 0.02;
      out[2] = 0.018;
    } else {
      out[0] = 7.5 * heat;
      out[1] = (2.6 - 1.7 * sK) * heat;
      out[2] = 0.3 * heat * (1 - sK);
    }
  };
  const flows: [number, number, number, number][] = [
    [main.breach, 0.9, 0.85, 1],
    [main.breach + 0.62, 0.62, 0.6, 0.8],
    [main.breach - 0.7, 0.72, 0.65, 0.85],
    [main.breach + 1.5, 0.5, 0.5, 0.7],
    [main.breach + 0.2, 0.55, 0.4, 0.75],
  ];
  flows.forEach(([a, end, w, hot], i) => {
    if (withFall && i === 2) return;
    g.add(new THREE.Mesh(ribbon(main, a, i === 4 ? 0.3 : main.rim * 0.9, end, w, i * 2.3 + 1, lava(hot)), lavaMat));
  });
  // the lake of lava in the crater, seen through the breach and from above
  const lakeGeo = own(new THREE.CircleGeometry(main.R * main.rim * 0.78, 28));
  lakeGeo.rotateX(-Math.PI / 2);
  const lakeCol = new Float32Array(lakeGeo.attributes.position.count * 3);
  for (let i = 0; i < lakeCol.length / 3; i++) {
    const hot = i === 0 ? 1 : 0.45 + 0.4 * Math.abs(Math.sin(i * 2.7));
    lakeCol[i * 3] = 7 * hot;
    lakeCol[i * 3 + 1] = 2.0 * hot * hot;
    lakeCol[i * 3 + 2] = 0.2 * hot * hot;
  }
  lakeGeo.setAttribute("color", new THREE.BufferAttribute(lakeCol, 3));
  const lake = new THREE.Mesh(lakeGeo, lavaMat);
  lake.position.y = main.H - main.craterDepth + 1.6;
  g.add(lake);
  if (withFall) {
    // a stream off the upper slopes, white where it falls and breaks
    const water = (sK: number, edge: boolean, out: number[]): void => {
      const foam = 0.55 + 0.45 * Math.abs(Math.sin(sK * 40));
      out[0] = (edge ? 0.5 : 0.8) * foam;
      out[1] = (edge ? 0.58 : 0.86) * foam;
      out[2] = (edge ? 0.62 : 0.9) * foam;
    };
    const fall = new THREE.Mesh(ribbon(main, main.breach - 0.7, 0.42, 0.98, 1.5, 4.4, water), waterMat);
    fall.receiveShadow = true;
    g.add(fall);
  }

  // the plume: ash and steam boiling out of the crater, rising, spreading and thinning as the wind takes it
  const puffTex = getSoftPuffTexture();
  const PUFFS = 22;
  const puffs: { sprite: THREE.Sprite; mat: THREE.SpriteMaterial; seed: number }[] = [];
  for (let i = 0; i < PUFFS; i++) {
    const mat = new THREE.SpriteMaterial({ map: puffTex ?? undefined, color: 0xffffff, transparent: true, depthWrite: false, opacity: 0, rotation: i * 2.1 });
    const sprite = new THREE.Sprite(mat);
    sprite.renderOrder = 3;
    g.add(sprite);
    disposables.push(mat);
    puffs.push({ sprite, mat, seed: i * 0.6180339 });
  }
  const vent = new THREE.Vector3(0, main.H - 3, 0);
  return (t: number): void => {
    for (let i = 0; i < PUFFS; i++) {
      const pf = puffs[i];
      const life = (t * 0.035 + pf.seed) % 1;
      const rise = Math.pow(life, 0.8);
      const sway = Math.sin(pf.seed * 40 + t * 0.2) * (2 + 9 * life);
      pf.sprite.position.set(vent.x + sway + side * 26 * life * life, vent.y + rise * 62, vent.z + Math.cos(pf.seed * 31) * (2 + 8 * life) - 10 * life * life);
      const size = 13 + 46 * rise + 5 * Math.sin(pf.seed * 17);
      pf.sprite.scale.set(size, size * 0.9, 1);
      pf.mat.opacity = Math.min(1, life * 9) * Math.pow(1 - life, 1.3) * 0.62;
      // dark with ash and lit orange from below as it leaves the crater, paling to steam in the sun above
      const young = Math.max(0, 1 - life * 4.5);
      const grey = 0.55 + 1.5 * Math.min(1, life * 2.2);
      pf.mat.color.setRGB(grey * (0.9 + 0.1 * (1 - young)) + young * 1.6, grey * 0.88 + young * 0.35, grey * 0.84);
    }
  };
}

/**
 * The galleon lying off the shore as such a ship was built: a full-bellied oak hull drawn in above
 * the waterline, the stem raking forward under a beakhead, the decks stepping up to a forecastle
 * and aft to quarterdeck and poop, black wales and an ochre band along the upper works, gunports
 * with their lids open, a windowed stern under three lanterns; three masts with tops, yards and
 * weathered square sails drawing, a lateen on the mizzen, the bowsprit and its spritsail yard,
 * shrouds and stays, a black flag at the main. Built into `g` at the waterline (bow towards -z),
 * for the Realistic look; returns the flag, which moves.
 */
function buildRealisticGalleon(g: THREE.Group, disposables: { dispose(): void }[]): THREE.Mesh {
  const own = <T extends THREE.BufferGeometry>(geo: T): T => {
    disposables.push(geo);
    return geo;
  };
  const L = 38;
  const B = 9.6;
  const KEEL = -3.4;
  // planking: strakes a hand and a half wide, butts here and there, tar and weather
  const plankTex = landmarkCanvasTexture(256, 256, (ctx, rnd) => {
    const n = 8;
    const ph = 256 / n;
    for (let i = 0; i < n; i++) {
      // (pale: the colour is the paint's and the tar's, given with the hull; this is only the grain of the wood)
      const v = 208 + rnd() * 44;
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(0, i * ph, 256, ph);
      for (let k = 0; k < 30; k++) {
        ctx.fillStyle = rnd() < 0.5 ? "rgba(40,40,40,0.18)" : "rgba(235,235,235,0.14)";
        ctx.fillRect(rnd() * 256, i * ph + rnd() * ph, 20 + rnd() * 70, 1 + rnd() * 1.5);
      }
      ctx.fillStyle = "rgba(15,15,15,0.7)";
      ctx.fillRect(0, i * ph, 256, 2);
      ctx.fillStyle = "rgba(15,15,15,0.6)";
      ctx.fillRect(rnd() * 250, i * ph, 2, ph);
    }
  }, 1543);
  // sailcloth: cloths sewn side by side, the seams darker, stained by rain and smoke
  const sailTex = landmarkCanvasTexture(256, 256, (ctx, rnd) => {
    ctx.fillStyle = "#b9ad93";
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 8; i++) {
      const v = rnd() * 18 - 9;
      ctx.fillStyle = `rgba(${v > 0 ? 255 : 0},${v > 0 ? 250 : 0},${v > 0 ? 235 : 0},${Math.abs(v) / 90})`;
      ctx.fillRect(i * 32, 0, 32, 256);
      ctx.fillStyle = "rgba(70,60,44,0.45)";
      ctx.fillRect(i * 32, 0, 1.6, 256);
    }
    for (let k = 0; k < 26; k++) {
      const x = rnd() * 256, y = rnd() * 256, r = 14 + rnd() * 40;
      const gr = ctx.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, "rgba(84,72,54,0.2)");
      gr.addColorStop(1, "rgba(84,72,54,0)");
      ctx.fillStyle = gr;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // reef bands across
    for (const y of [70, 110]) {
      ctx.fillStyle = "rgba(90,78,58,0.35)";
      ctx.fillRect(0, y, 256, 3);
    }
  }, 2749);
  const hullMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: plankTex ?? undefined, vertexColors: true, roughness: 0.86, side: THREE.DoubleSide });
  const deckMat = new THREE.MeshStandardMaterial({ color: 0x5f4c36, map: plankTex ?? undefined, roughness: 0.9 });
  const sparMat = new THREE.MeshStandardMaterial({ color: 0x4a3626, roughness: 0.8 });
  const sailMat = new THREE.MeshStandardMaterial({ color: sailTex ? 0xf2efe6 : 0xa89c84, map: sailTex ?? undefined, roughness: 0.92, side: THREE.DoubleSide });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x0c0c0d, roughness: 0.7 });
  const lidMat = new THREE.MeshStandardMaterial({ color: 0x5a1512, roughness: 0.8 });
  const ochreMat = new THREE.MeshStandardMaterial({ color: 0x8a6a22, roughness: 0.75 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x1a2026, roughness: 0.15 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xb08a3a, roughness: 0.35, metalness: 0.8, emissive: 0x3a2606, emissiveIntensity: 0.6 });
  const flagMat = new THREE.MeshStandardMaterial({ color: 0x0b0b0c, roughness: 0.85, side: THREE.DoubleSide });
  const ropeMat = new THREE.LineBasicMaterial({ color: 0x1c1712 });
  disposables.push(hullMat, deckMat, sparMat, sailMat, darkMat, lidMat, ochreMat, glassMat, brassMat, flagMat, ropeMat);
  for (const t of [plankTex, sailTex]) if (t) disposables.push(t);

  const sm = (a: number, b: number, x: number): number => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  /** Height of the rail above the water at s (0 bow .. 1 stern): the sheer, and the steps of the castles. */
  const rail = (s: number): number => 4.3 + 1.6 * Math.pow(Math.max(0, 1 - s / 0.3), 2) + 1.0 * Math.pow(Math.max(0, (s - 0.5) / 0.5), 2) + 1.9 * (1 - sm(0.17, 0.2, s)) + 2.1 * sm(0.6, 0.63, s) + 1.9 * sm(0.81, 0.84, s);
  /** Half breadth of the hull at s: full forward, widest before the middle, drawn in to the transom. */
  const half = (s: number): number => (B / 2) * Math.pow(Math.min(1, s / 0.24), 0.55) * (1 - 0.34 * Math.pow(Math.max(0, (s - 0.62) / 0.38), 1.6));
  /** How far out the side is at a share u of the way up from keel to rail: round at the bilge, widest near the water, drawn in above (tumblehome). */
  const flare = (u: number): number => Math.pow(Math.sin((Math.min(1, u * 1.75) * Math.PI) / 2), 0.62) * (1 - 0.2 * Math.pow(Math.max(0, (u - 0.5) / 0.5), 1.4));
  const zAt = (s: number, u: number): number => -L / 2 + s * L - 3.2 * u * Math.pow(Math.max(0, 1 - s / 0.16), 1.5);
  const side = (s: number, u: number, sgn: number, out: THREE.Vector3): THREE.Vector3 => {
    const top = rail(s);
    return out.set(sgn * half(s) * flare(u), KEEL + (top - KEEL) * u, zAt(s, u));
  };

  // the hull: stations bow to stern, each a section from one rail down round the keel to the other
  const NS = 64;
  const NU = 12;
  {
    const pos: number[] = [];
    const uv: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    const v = new THREE.Vector3();
    const per = NU * 2 + 1;
    for (let i = 0; i <= NS; i++) {
      const s = i / NS;
      const top = rail(s);
      for (let j = 0; j < per; j++) {
        const sgn = j < NU ? -1 : 1;
        const u = Math.abs(j - NU) / NU;
        side(s, u, sgn, v);
        pos.push(v.x, v.y, v.z);
        uv.push(v.z / 5.2, v.y / 2.6);
        // below the water pale with tallow and weed at the waterline; tarred oak above; black wales;
        // an ochre band along the upper works under a dark rail
        const y = v.y;
        let r = 0.12, gC = 0.075, b = 0.045;
        if (y < 0.25) { r = 0.16; gC = 0.16; b = 0.12; }
        if (y > -0.2 && y < 0.35) { r = 0.07; gC = 0.085; b = 0.05; }
        if ((y > 1.25 && y < 1.75) || (y > 2.95 && y < 3.3)) { r = 0.016; gC = 0.014; b = 0.012; }
        if (y > top - 1.75 && y < top - 0.3) { r = 0.3; gC = 0.19; b = 0.05; }
        if (y >= top - 0.3) { r = 0.03; gC = 0.02; b = 0.015; }
        const w = 0.85 + 0.3 * Math.abs(Math.sin(s * 91 + y * 3.1));
        col.push(r * w, gC * w, b * w);
      }
    }
    for (let i = 0; i < NS; i++) {
      for (let j = 0; j < per - 1; j++) {
        const q = i * per + j;
        idx.push(q, q + per, q + 1, q + 1, q + per, q + per + 1);
      }
    }
    // the transom closes the stern
    // (planked across, level by level, between the two sides; flat, with its own corners so it is lit as a flat)
    const t0 = pos.length / 3;
    for (let k = 0; k <= NU; k++) {
      for (const sgn of [-1, 1]) {
        side(1, k / NU, sgn, v);
        pos.push(v.x, v.y, L / 2);
        uv.push(v.x / 5.2, v.y / 2.6);
        const upper = v.y > rail(1) - 6;
        col.push(upper ? 0.17 : 0.1, upper ? 0.105 : 0.062, upper ? 0.032 : 0.038);
      }
    }
    for (let k = 0; k < NU; k++) {
      const q = t0 + k * 2;
      idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const hull = new THREE.Mesh(own(geo), hullMat);
    hull.castShadow = true;
    hull.receiveShadow = true;
    g.add(hull);
  }
  // decks: planked from side to side a bulwark's height under the rail
  const deckY = (s: number): number => rail(s) - 1.15;
  {
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    const v = new THREE.Vector3();
    for (let i = 0; i <= NS; i++) {
      const s = Math.max(0.03, i / NS);
      const u = (deckY(s) - KEEL) / (rail(s) - KEEL);
      for (const sgn of [-1, 1]) {
        side(s, u, sgn, v);
        pos.push(v.x * 0.985, v.y, v.z);
        uv.push(v.x / 2.6, v.z / 5.2);
      }
    }
    for (let i = 0; i < NS; i++) {
      const q = i * 2;
      idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const deck = new THREE.Mesh(own(geo), deckMat);
    deck.receiveShadow = true;
    g.add(deck);
  }
  const parts = new THREE.Group();
  g.add(parts);
  const box = (w: number, h: number, d: number): THREE.BoxGeometry => own(new THREE.BoxGeometry(w, h, d));
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number): THREE.Mesh => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    parts.add(mesh);
    return mesh;
  };
  // gunports along the lower deck, their lids triced up
  const portGeo = box(0.1, 0.72, 0.8);
  const lidGeo = box(0.08, 0.7, 0.78);
  const v3 = new THREE.Vector3();
  for (let k = 0; k < 8; k++) {
    const s = 0.27 + k * 0.073;
    const u = (2.25 - KEEL) / (rail(s) - KEEL);
    for (const sgn of [-1, 1]) {
      side(s, u, sgn, v3);
      const yaw = Math.atan2(half(s + 0.01) - half(s - 0.01), 0.02 * L) * -sgn;
      const port = add(portGeo, darkMat, v3.x + sgn * 0.02, v3.y, v3.z);
      port.rotation.y = yaw;
      const lid = add(lidGeo, lidMat, v3.x + sgn * 0.42, v3.y + 0.62, v3.z);
      lid.rotation.set(0, yaw, sgn * 1.25);
    }
  }
  // the stern: a gallery of windows across the transom, carved ochre round them, three lanterns on the taffrail
  const sternW = half(1) * 2;
  const tz = L / 2 + 0.06;
  const topS = rail(1);
  add(box(sternW * 0.86, 0.22, 0.14), ochreMat, 0, topS - 1.9, tz);
  add(box(sternW * 0.86, 0.22, 0.14), ochreMat, 0, topS - 3.35, tz);
  for (let k = 0; k < 5; k++) {
    const x = (k - 2) * (sternW * 0.86) / 5;
    add(box(sternW * 0.13, 1.2, 0.1), glassMat, x, topS - 2.62, tz);
    add(box(0.07, 1.3, 0.16), ochreMat, x + sternW * 0.086, topS - 2.62, tz);
    add(box(0.07, 1.3, 0.16), ochreMat, x - sternW * 0.086, topS - 2.62, tz);
  }
  for (let k = 0; k < 3; k++) add(box(sternW * 0.14, 0.9, 0.1), glassMat, (k - 1) * sternW * 0.24, topS - 4.5, tz);
  add(box(sternW * 0.8, 0.2, 0.14), ochreMat, 0, topS - 5.2, tz);
  const lanternGeo = own(new THREE.CylinderGeometry(0.2, 0.26, 0.6, 6));
  for (const x of [-sternW * 0.3, 0, sternW * 0.3]) {
    add(box(0.07, 0.9, 0.07), sparMat, x, topS + 0.4, L / 2 - 0.1);
    add(lanternGeo, brassMat, x, topS + 1.1, L / 2 - 0.1);
  }
  // rudder
  add(box(0.24, 4.0, 0.9), sparMat, 0, KEEL + 2.0, L / 2 + 0.45);

  // spars: lower masts with their tops, topmasts, yards; the bowsprit
  const ropes: number[] = [];
  const rope = (a: number[], b: number[]): void => {
    ropes.push(a[0], a[1], a[2], b[0], b[1], b[2]);
  };
  const spar = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r0: number, r1: number): void => {
    const a = new THREE.Vector3(x0, y0, z0);
    const b = new THREE.Vector3(x1, y1, z1);
    const len = a.distanceTo(b);
    const geo = own(new THREE.CylinderGeometry(r1, r0, len, 8));
    const mesh = add(geo, sparMat, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.sub(a).normalize());
    mesh.castShadow = true;
  };
  /** A square sail w x h hung from its yard at (0, yardY, z), bellying forward with the wind astern. */
  const squareSail = (w: number, h: number, yardY: number, z: number, belly: number): void => {
    const geo = own(new THREE.PlaneGeometry(w, h, 12, 8));
    const sp = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < sp.count; i++) {
      const fx = sp.getX(i) / w;
      const fy = sp.getY(i) / h + 0.5;
      // held along the yard and at the two lower corners; fullest in the lower middle
      const hold = Math.cos(fx * Math.PI) * Math.sin(Math.min(1, (1 - fy) * 1.25) * Math.PI * 0.62);
      sp.setZ(i, -belly * hold);
      sp.setX(i, sp.getX(i) * (1 - 0.06 * (1 - fy) * hold));
    }
    geo.computeVertexNormals();
    const sail = add(geo, sailMat, 0, yardY - h / 2 - 0.15, z - 0.25);
    sail.castShadow = true;
    sail.receiveShadow = true;
    spar(-w / 2 - 0.5, yardY, z - 0.2, w / 2 + 0.5, yardY, z - 0.2, 0.14, 0.14);
  };
  const masts: [number, number, number, number][] = [
    // z, s (for the deck), height of the lower mast above the deck, height of the topmast
    [-9.2, 0.26, 16, 10],
    [1.2, 0.53, 19, 12],
    [11.2, 0.79, 13, 7],
  ];
  const mastTop: number[][] = [];
  masts.forEach(([z, s, low, topLen], mi) => {
    const d = deckY(s);
    const rake = mi === 2 ? 0.9 : mi === 0 ? -0.3 : 0.3;
    const yTop = d + low;
    const zTop = z + rake;
    spar(0, d - 0.3, z, 0, yTop, zTop, mi === 2 ? 0.28 : 0.4, mi === 2 ? 0.2 : 0.28);
    add(own(new THREE.CylinderGeometry(1.25, 0.95, 0.5, 12)), sparMat, 0, yTop - 0.9, zTop);
    const yHead = yTop + topLen;
    spar(0, yTop - 1.6, zTop + 0.25, 0, yHead, zTop + rake * 0.5, 0.2, 0.1);
    mastTop.push([0, yHead, zTop + rake * 0.5]);
    // shrouds from under the top down to the channels on each side, and the topmast shrouds above
    const hb = half(s) * flare((d + 1.15 - 0.4 - KEEL) / (rail(s) - KEEL));
    for (const sgn of [-1, 1]) {
      for (let k = 0; k < 5; k++) rope([0, yTop - 1.1, zTop], [sgn * (hb + 0.15), d + 0.9, z + 0.6 + k * 0.7]);
      for (let k = 0; k < 3; k++) rope([0, yHead - 0.6, zTop + rake * 0.5], [sgn * 1.15, yTop - 0.7, zTop + 0.1 + k * 0.35]);
    }
    if (mi < 2) {
      const cw = mi === 0 ? 12.5 : 15;
      const ch = mi === 0 ? 8.6 : 10.2;
      squareSail(cw, ch, yTop - 2.2, zTop, mi === 0 ? 2.0 : 2.4);
      squareSail(cw * 0.72, topLen * 0.72, yHead - 1.3, zTop + rake * 0.5, 1.5);
    } else {
      // the lateen: a long yard slung aslant the mizzen, its three-cornered sail abaft the mast
      const a = [0, d + 3.2, z - 5.2];
      const b = [0, yTop + 4.6, z + 4.6];
      spar(a[0], a[1], a[2], b[0], b[1], b[2], 0.14, 0.09);
      const tri = new THREE.BufferGeometry();
      const c = [0, d + 2.6, z + 6.2];
      const pts: number[] = [];
      const uvs: number[] = [];
      const N = 8;
      for (let i = 0; i <= N; i++) {
        for (let j = 0; j <= N - i; j++) {
          const wa = i / N, wb = j / N, wc = 1 - wa - wb;
          const bel = 0.9 * Math.sin(Math.PI * Math.min(1, wa * 3)) * Math.sin(Math.PI * Math.min(1, wb * 3)) * Math.sin(Math.PI * Math.min(1, wc * 3));
          pts.push(a[0] * wa + b[0] * wb + c[0] * wc - bel, a[1] * wa + b[1] * wb + c[1] * wc, a[2] * wa + b[2] * wb + c[2] * wc);
          uvs.push(wb + wc * 0.5, wb);
        }
      }
      const ix: number[] = [];
      let row = 0;
      for (let i = 0; i < N; i++) {
        const len = N - i + 1;
        for (let j = 0; j < len - 1; j++) {
          ix.push(row + j, row + j + 1, row + len + j);
          if (j < len - 2) ix.push(row + j + 1, row + len + j + 1, row + len + j);
        }
        row += len;
      }
      tri.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
      tri.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
      tri.setIndex(ix);
      tri.computeVertexNormals();
      const lateen = add(own(tri), sailMat, 0, 0, 0);
      lateen.castShadow = true;
    }
  });
  // bowsprit and its spritsail yard; stays from each masthead forward, backstay aft
  const stemY = rail(0.02) - 0.4;
  const sprit0 = [0, stemY - 0.3, -L / 2 + 2.2];
  const sprit1 = [0, stemY + 5.4, -L / 2 - 8.6];
  spar(sprit0[0], sprit0[1], sprit0[2], sprit1[0], sprit1[1], sprit1[2], 0.32, 0.16);
  spar(-4.2, stemY + 3.1, -L / 2 - 4.6, 4.2, stemY + 3.1, -L / 2 - 4.6, 0.11, 0.11);
  // the beakhead under it
  spar(0, stemY - 1.4, -L / 2 + 0.6, 0, stemY + 0.3, -L / 2 - 4.4, 0.34, 0.12);
  rope(mastTop[0], sprit1);
  rope([0, deckY(0.26) + 15, -9.4], [0, stemY + 2.2, -L / 2 - 3.2]);
  rope(mastTop[1], mastTop[0]);
  rope(mastTop[1], [0, deckY(0.26) + 15.2, -9.3]);
  rope(mastTop[2], mastTop[1]);
  rope(mastTop[2], [0, rail(1) + 0.2, L / 2 - 0.3]);
  for (const sgn of [-1, 1]) {
    rope(mastTop[1], [sgn * half(0.7) * 0.9, rail(0.7), 8]);
    rope(mastTop[0], [sgn * half(0.4) * 0.9, rail(0.4), -3.5]);
  }
  mergeLandmarkParts(parts, disposables);
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute("position", new THREE.Float32BufferAttribute(ropes, 3));
  g.add(new THREE.LineSegments(own(lineGeo), ropeMat));

  // the flag at the main
  const flagGeo = own(new THREE.PlaneGeometry(3.4, 2.0, 6, 2));
  flagGeo.translate(1.7, -1.0, 0);
  const flag = new THREE.Mesh(flagGeo, flagMat);
  flag.position.set(mastTop[1][0], mastTop[1][1] + 0.1, mastTop[1][2]);
  g.add(flag);
  return flag;
}

/**
 * The mansion on the hill behind the green: an old house three storeys tall under steep slate
 * roofs, its boards weathered grey, a gabled bay over the door, an eight-sided tower at either
 * front corner under a spire, tall narrow windows (a few lit violet from within), two brick stacks,
 * and the dish on its mast on the ridge. Built into `g` (front towards +z), for the Realistic look;
 * returns the dish, which turns.
 */
function buildRealisticMansion(g: THREE.Group, disposables: { dispose(): void }[]): THREE.Object3D {
  const W = 15;
  const D = 10.5;
  const FOOT = 1.2;
  const DEEP = 4;
  const WALL = 9.6;
  const RISE = 6.4;
  const eave = FOOT + WALL;
  const sidingTex = sidingTexMake();
  const shingleTex = shingleTexMake();
  const brickTex = brickTexMake();
  const sidingMat = new THREE.MeshStandardMaterial({ color: sidingTex ? 0x5c5766 : 0x45404c, map: sidingTex ?? undefined, vertexColors: true, roughness: 0.9 });
  const slateMat = new THREE.MeshStandardMaterial({ color: shingleTex ? 0x4a5468 : 0x2c2f38, map: shingleTex ?? undefined, roughness: 0.8 });
  const brickMat = new THREE.MeshStandardMaterial({ color: brickTex ? 0x8f8884 : 0x55413a, map: brickTex ?? undefined, roughness: 0.94 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x3a3542, roughness: 0.75 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x0f1218, roughness: 0.12 });
  const glowMat = new THREE.MeshStandardMaterial({ color: 0x1c0f26, emissive: 0x7a35d8, emissiveIntensity: 1.3, roughness: 0.3 });
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x1d1412, roughness: 0.7 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x8b9199, roughness: 0.35, metalness: 0.85, side: THREE.DoubleSide });
  disposables.push(sidingMat, slateMat, brickMat, trimMat, glassMat, glowMat, doorMat, steelMat);
  for (const t of [sidingTex, shingleTex, brickTex]) if (t) disposables.push(t);
  const own = <T extends THREE.BufferGeometry>(geo: T): T => {
    disposables.push(geo);
    return geo;
  };
  const box = (w: number, h: number, d: number): THREE.BoxGeometry => own(new THREE.BoxGeometry(w, h, d));
  const parts = new THREE.Group();
  g.add(parts);
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, ry = 0, parent: THREE.Object3D = parts): THREE.Mesh => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.y = ry;
    parent.add(mesh);
    return mesh;
  };
  const slope = (w: number, len: number): THREE.BoxGeometry => {
    const geo = box(w, 0.14, len);
    const uvA = geo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uvA.count; i++) uvA.setXY(i, uvA.getX(i) * (w / 2.4), uvA.getY(i) * (len / 1.6));
    return geo;
  };
  /** A gable roof over a w x d plan (ridge along x) whose eaves are at y, rising `rise`; turned by ry about the point (cx, cz). */
  const gableRoof = (cx: number, cz: number, y: number, w: number, d: number, rise: number, ry: number): void => {
    const pitch = Math.atan2(rise, d / 2);
    const len = Math.hypot(d / 2, rise) + 0.6;
    const geo = slope(w + 1.0, len);
    const holder = new THREE.Group();
    holder.position.set(cx, 0, cz);
    holder.rotation.y = ry;
    parts.add(holder);
    for (const turn of [0, Math.PI]) {
      const pivot = new THREE.Group();
      pivot.rotation.y = turn;
      holder.add(pivot);
      add(geo, slateMat, 0, y + rise + 0.1 - Math.sin(pitch) * (len / 2), Math.cos(pitch) * (len / 2), 0, pivot).rotation.x = pitch;
    }
    add(box(w + 1.0, 0.12, 0.34), trimMat, 0, y + rise + 0.16, 0, 0, holder);
  };

  add(own(landmarkBlock(W + 0.3, FOOT + DEEP, D + 0.3, 0.62)), brickMat, 0, (FOOT - DEEP) / 2, 0);
  const frontWall = own(landmarkWallPanel(W, WALL, 0, 3, 1.5));
  const gableWall = own(landmarkWallPanel(D, WALL, RISE, 3, 1.5));
  add(frontWall, sidingMat, 0, FOOT, D / 2, 0);
  add(frontWall, sidingMat, 0, FOOT, -D / 2, Math.PI);
  add(gableWall, sidingMat, W / 2, FOOT, 0, Math.PI / 2);
  add(gableWall, sidingMat, -W / 2, FOOT, 0, -Math.PI / 2);
  gableRoof(0, 0, eave, W, D, RISE, 0);
  // the bay over the door, under its own gable facing front
  const BW = 5.2;
  const BD = 1.6;
  const bayFront = own(landmarkWallPanel(BW, WALL + 1.2, 3.4, 3, 1.5));
  const baySide = own(landmarkWallPanel(BD, WALL + 1.2, 0, 3, 1.5));
  add(bayFront, sidingMat, 0, FOOT, D / 2 + BD, 0);
  add(baySide, sidingMat, BW / 2, FOOT, D / 2 + BD / 2, Math.PI / 2);
  add(baySide, sidingMat, -BW / 2, FOOT, D / 2 + BD / 2, -Math.PI / 2);
  gableRoof(0, D / 2 + BD / 2 - 1.6, eave + 1.2, BD + 3.4, BW, 3.4, Math.PI / 2);

  // windows: tall and narrow, a dark frame, glass; here and there a light within
  const frameGeo = box(1.16, 2.7, 0.1);
  const paneGeo = box(0.86, 2.4, 0.06);
  const barGeo = box(0.86, 0.06, 0.1);
  let lit = 0;
  const windowAt = (x: number, y: number, z: number, ry: number): void => {
    const ox = Math.sin(ry);
    const oz = Math.cos(ry);
    const glow = lit++ % 5 === 2;
    add(frameGeo, trimMat, x + ox * 0.03, y, z + oz * 0.03, ry);
    add(paneGeo, glow ? glowMat : glassMat, x + ox * 0.07, y, z + oz * 0.07, ry);
    for (const dy of [-0.4, 0.4]) add(barGeo, trimMat, x + ox * 0.08, y + dy, z + oz * 0.08, ry);
  };
  for (const y of [FOOT + 2.1, FOOT + 5.2, FOOT + 8.1]) {
    for (const x of [-5.4, 5.4]) {
      windowAt(x, y, D / 2, 0);
      windowAt(x, y, -D / 2, Math.PI);
    }
    windowAt(0, y, -D / 2, Math.PI);
    if (y > FOOT + 3) windowAt(0, y, D / 2 + BD, 0);
    for (const sgn of [-1, 1]) for (const z of [-2.6, 2.4]) windowAt((sgn * W) / 2, y, z, (sgn * Math.PI) / 2);
  }
  windowAt(0, eave + 2.6, D / 2 + BD, 0);
  // the door, tall and double, up a flight of steps
  add(box(2.3, 3.3, 0.12), trimMat, 0, FOOT + 1.65, D / 2 + BD + 0.03);
  add(box(1.8, 2.9, 0.1), doorMat, 0, FOOT + 1.45, D / 2 + BD + 0.08);
  for (let k = 0; k < 5; k++) add(own(landmarkBlock(3.4, 0.24 + (k === 4 ? DEEP : 0), 0.4, 0.62)), brickMat, 0, FOOT - 0.12 - k * 0.24 - (k === 4 ? DEEP / 2 : 0), D / 2 + BD + 0.2 + k * 0.4);

  // towers at the front corners: eight-sided, boarded, a band under the eaves, a spire and its spike
  for (const sgn of [-1, 1]) {
    const tx = sgn * (W / 2 + 0.4);
    const tz = D / 2 - 0.6;
    const th = eave + 4.2 + DEEP;
    const drum = own(new THREE.CylinderGeometry(2.25, 2.25, th, 8, 1));
    const uvA = drum.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uvA.count; i++) uvA.setXY(i, uvA.getX(i) * 5, (uvA.getY(i) * th) / 1.5);
    const dc = new Float32Array(drum.attributes.position.count * 3).fill(1);
    drum.setAttribute("color", new THREE.BufferAttribute(dc, 3));
    add(drum, sidingMat, tx, th / 2 - DEEP, tz, Math.PI / 8);
    add(own(new THREE.CylinderGeometry(2.55, 2.3, 0.5, 8)), trimMat, tx, eave + 4.1, tz, Math.PI / 8);
    const spire = own(new THREE.ConeGeometry(2.9, 8.2, 8, 1));
    const su = spire.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < su.count; i++) su.setXY(i, su.getX(i) * 8, su.getY(i) * 5.2);
    add(spire, slateMat, tx, eave + 4.3 + 4.1, tz, Math.PI / 8);
    add(own(new THREE.CylinderGeometry(0.03, 0.09, 2.2, 6)), trimMat, tx, eave + 4.3 + 8.2 + 0.9, tz);
    for (const y of [FOOT + 2.4, FOOT + 5.6, FOOT + 8.8, eave + 2.2]) windowAt(tx + sgn * 0.87, y, tz + 2.08, sgn * (Math.PI / 8) * 1);
  }
  // brick stacks on the ridge ends
  for (const sgn of [-1, 1]) {
    add(own(landmarkBlock(1.1, 4.6, 1.1, 0.62)), brickMat, sgn * (W / 2 - 1.6), eave + RISE + 0.9, 0);
    add(box(1.3, 0.16, 1.3), trimMat, sgn * (W / 2 - 1.6), eave + RISE + 3.25, 0);
  }
  mergeLandmarkParts(parts, disposables);

  // the dish on its mast
  add(own(new THREE.CylinderGeometry(0.08, 0.12, 3.4, 8)), steelMat, 0, eave + RISE + 1.7, 0, 0, g);
  const dish = new THREE.Group();
  dish.position.set(0, eave + RISE + 3.6, 0);
  g.add(dish);
  const bowl = own(new THREE.SphereGeometry(2.6, 20, 8, 0, Math.PI * 2, 0, 0.62));
  bowl.rotateX(Math.PI);
  bowl.translate(0, 2.6, 0);
  const bowlMesh = new THREE.Mesh(bowl, steelMat);
  bowlMesh.rotation.x = 0.9;
  bowlMesh.castShadow = true;
  dish.add(bowlMesh);
  const feed = new THREE.Mesh(own(new THREE.CylinderGeometry(0.03, 0.03, 1.9, 6)), steelMat);
  feed.rotation.x = 0.9;
  feed.position.set(0, 0.75, 0.95);
  dish.add(feed);
  return dish;
}

/**
 * The works behind the green as a factory stands: a long hall on a concrete apron, brick to the
 * sill and ribbed steel sheet above, a saw-tooth roof with its north lights, bands of steel-framed
 * glazing, a roller door under a striped lintel, two brick stacks trailing steam, a spherical tank
 * on legs piped to the hall, the works' gear turning on the front, a mast with a warning light, and
 * the giant robot out front, of painted plate, waving. Built into `g` (front towards +z), for the
 * Realistic look; returns what moves it.
 */
function buildRealisticFactory(g: THREE.Group, disposables: { dispose(): void }[]): (t: number) => void {
  const FOOT = 1.3;
  const DEEP = 5;
  const HW = 28;
  const HD = 14;
  const SILL = 2.6;
  const WALL = 10.4;
  const eave = FOOT + WALL;
  // ribbed sheet: ribs upright, each sheet a shade of its own, rust weeping from the fixings
  const sheetTex = landmarkCanvasTexture(256, 256, (ctx, rnd) => {
    const ribs = 16;
    const rw = 256 / ribs;
    for (let i = 0; i < ribs; i++) {
      const gr = ctx.createLinearGradient(i * rw, 0, (i + 1) * rw, 0);
      gr.addColorStop(0, "rgb(120,128,134)");
      gr.addColorStop(0.35, "rgb(196,203,208)");
      gr.addColorStop(0.7, "rgb(160,168,174)");
      gr.addColorStop(1, "rgb(104,112,118)");
      ctx.fillStyle = gr;
      ctx.fillRect(i * rw, 0, rw, 256);
    }
    for (let k = 0; k < 4; k++) {
      ctx.fillStyle = `rgba(${rnd() < 0.5 ? 0 : 255},${rnd() < 0.5 ? 0 : 255},255,0.05)`;
      ctx.fillRect(k * 64, 0, 64, 256);
      ctx.fillStyle = "rgba(40,44,48,0.5)";
      ctx.fillRect(k * 64, 0, 1.5, 256);
    }
    for (let k = 0; k < 46; k++) {
      const x = rnd() * 256, y = rnd() * 200, l = 20 + rnd() * 80;
      const gr = ctx.createLinearGradient(0, y, 0, y + l);
      gr.addColorStop(0, "rgba(120,62,30,0.4)");
      gr.addColorStop(1, "rgba(120,62,30,0)");
      ctx.fillStyle = gr;
      ctx.fillRect(x, y, 1.5 + rnd() * 3, l);
    }
  }, 8117);
  // works glazing: small panes in steel bars, some clean, some dulled, one or two out
  const glazeTex = landmarkCanvasTexture(256, 256, (ctx, rnd) => {
    ctx.fillStyle = "#59636b";
    ctx.fillRect(0, 0, 256, 256);
    const n = 8;
    const pw = 256 / n;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const r = rnd();
        ctx.fillStyle = r < 0.06 ? "#0b0d0f" : r < 0.3 ? "#5e7381" : r < 0.6 ? "#33424d" : "#24303a";
        ctx.fillRect(i * pw + 2.5, j * pw + 2.5, pw - 5, pw - 5);
      }
    }
  }, 8803);
  const stripeTex = landmarkCanvasTexture(128, 64, (ctx) => {
    ctx.fillStyle = "#c79a14";
    ctx.fillRect(0, 0, 128, 64);
    ctx.fillStyle = "#16171a";
    for (let k = -2; k < 6; k++) {
      ctx.beginPath();
      ctx.moveTo(k * 32, 64);
      ctx.lineTo(k * 32 + 16, 64);
      ctx.lineTo(k * 32 + 48, 0);
      ctx.lineTo(k * 32 + 32, 0);
      ctx.closePath();
      ctx.fill();
    }
  }, 1);
  const brickTex = brickTexMake();
  const sheetMat = new THREE.MeshStandardMaterial({ color: sheetTex ? 0xc4c8cc : 0x8d949a, map: sheetTex ?? undefined, vertexColors: true, roughness: 0.55, metalness: 0.35 });
  const roofMat = new THREE.MeshStandardMaterial({ color: sheetTex ? 0x8f9498 : 0x6c7278, map: sheetTex ?? undefined, roughness: 0.6, metalness: 0.3, side: THREE.DoubleSide });
  const glazeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: glazeTex ?? undefined, roughness: 0.2, metalness: 0.1, side: THREE.DoubleSide });
  const brickMat = new THREE.MeshStandardMaterial({ color: brickTex ? 0xb0aaa4 : 0x7d4636, map: brickTex ?? undefined, roughness: 0.94 });
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x77766f, roughness: 0.97 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: stripeTex ?? undefined, roughness: 0.7 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x2a2e33, roughness: 0.6, metalness: 0.4 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x9aa1a8, roughness: 0.42, metalness: 0.75 });
  const paintMat = new THREE.MeshStandardMaterial({ color: 0x8f2a22, roughness: 0.5, metalness: 0.25 });
  const tankMat = new THREE.MeshStandardMaterial({ color: 0xc9cdd0, roughness: 0.4, metalness: 0.55 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x0a2a30, emissive: 0x19c2d8, emissiveIntensity: 1.6, roughness: 0.2 });
  const beaconMat = new THREE.MeshStandardMaterial({ color: 0x3a0806, emissive: 0xff2a18, emissiveIntensity: 2.4 });
  disposables.push(sheetMat, roofMat, glazeMat, brickMat, concreteMat, stripeMat, darkMat, steelMat, paintMat, tankMat, eyeMat, beaconMat);
  for (const t of [sheetTex, glazeTex, stripeTex, brickTex]) if (t) disposables.push(t);
  const own = <T extends THREE.BufferGeometry>(geo: T): T => {
    disposables.push(geo);
    return geo;
  };
  const box = (w: number, h: number, d: number): THREE.BoxGeometry => own(new THREE.BoxGeometry(w, h, d));
  const parts = new THREE.Group();
  g.add(parts);
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, ry = 0, parent: THREE.Object3D = parts): THREE.Mesh => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.y = ry;
    parent.add(mesh);
    return mesh;
  };
  /** A flat panel through four corners (a, b along the bottom; d, c above them), mapped in metres. */
  const panel = (a: number[], b: number[], c: number[], d: number[], tileU: number, tileV: number): THREE.BufferGeometry => {
    const wLen = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const hLen = Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute([a, b, c, a, c, d].flat(), 3));
    const u = wLen / tileU, v = hLen / tileV;
    geo.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, u, 0, u, v, 0, 0, u, v, 0, v], 2));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(new Array(18).fill(1), 3));
    geo.computeVertexNormals();
    return own(geo);
  };

  // apron and hall
  add(box(64, FOOT + DEEP, 26), concreteMat, 2, (FOOT - DEEP) / 2, 1.5);
  add(own(landmarkBlock(HW + 0.3, SILL, HD + 0.3, 0.62)), brickMat, 0, FOOT + SILL / 2, 0);
  const longWall = own(landmarkWallPanel(HW, WALL - SILL, 0, 2.4, 4));
  const endWall = own(landmarkWallPanel(HD, WALL - SILL, 0, 2.4, 4));
  add(longWall, sheetMat, 0, FOOT + SILL, HD / 2, 0);
  add(longWall, sheetMat, 0, FOOT + SILL, -HD / 2, Math.PI);
  add(endWall, sheetMat, HW / 2, FOOT + SILL, 0, Math.PI / 2);
  add(endWall, sheetMat, -HW / 2, FOOT + SILL, 0, -Math.PI / 2);
  // saw-tooth roof: each bay a sheeted slope up to a wall of glass facing the same way
  const BAYS = 4;
  const bw = HW / BAYS;
  const rise = 3.1;
  for (let k = 0; k < BAYS; k++) {
    const x0 = -HW / 2 + k * bw;
    const x1 = x0 + bw;
    const zf = HD / 2 + 0.25, zb = -HD / 2 - 0.25;
    add(panel([x0, eave, zf], [x0, eave, zb], [x1, eave + rise, zb], [x1, eave + rise, zf], 2.4, 4), roofMat, 0, 0, 0);
    add(panel([x1, eave, zb], [x1, eave, zf], [x1, eave + rise, zf], [x1, eave + rise, zb], 3.2, 3.2), glazeMat, 0, 0, 0);
    for (const z of [HD / 2, -HD / 2]) {
      const tri = new THREE.BufferGeometry();
      tri.setAttribute("position", new THREE.Float32BufferAttribute([x0, eave, z, x1, eave, z, x1, eave + rise, z], 3));
      tri.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, bw / 2.4, 0, bw / 2.4, rise / 4], 2));
      tri.setAttribute("color", new THREE.Float32BufferAttribute(new Array(9).fill(1), 3));
      tri.computeVertexNormals();
      add(own(tri), roofMat, 0, 0, 0);
    }
  }
  add(box(HW + 0.5, 0.25, 0.3), darkMat, 0, eave, HD / 2 + 0.1);
  // glazing bands along the front and the ends, the roller door and its lintel, a personnel door
  const bandGeo = box(5.2, 3.2, 0.12);
  {
    const uvA = bandGeo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uvA.count; i++) uvA.setXY(i, uvA.getX(i) * 1.6, uvA.getY(i));
  }
  for (const x of [-10.6, -4.2, 10.6]) add(bandGeo, glazeMat, x, FOOT + 7.2, HD / 2 + 0.05);
  for (const sgn of [-1, 1]) for (const z of [-3.4, 3.4]) add(bandGeo, glazeMat, sgn * (HW / 2 + 0.05), FOOT + 7.2, z, Math.PI / 2);
  add(box(5.6, 5.4, 0.16), darkMat, 4.0, FOOT + 2.7, HD / 2 + 0.06);
  for (let k = 0; k < 13; k++) add(box(5.4, 0.05, 0.2), steelMat, 4.0, FOOT + 0.3 + k * 0.4, HD / 2 + 0.08);
  const lintel = box(6.4, 0.7, 0.3);
  {
    const uvA = lintel.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uvA.count; i++) uvA.setXY(i, uvA.getX(i) * 4, uvA.getY(i));
  }
  add(lintel, stripeMat, 4.0, FOOT + 5.75, HD / 2 + 0.12);
  for (const x of [0.6, 7.4]) add(own(new THREE.CylinderGeometry(0.16, 0.16, 1.1, 8)), stripeMat, x, FOOT + 0.55, HD / 2 + 1.6);
  add(box(1.1, 2.2, 0.12), paintMat, -7.4, FOOT + 1.1, HD / 2 + 0.2);
  // stacks behind the hall: brick, banded with iron, a dark lip
  const stackH = 30;
  for (const x of [-9.5, 9.5]) {
    const st = own(new THREE.CylinderGeometry(1.05, 1.6, stackH + DEEP, 18, 1));
    const uvA = st.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uvA.count; i++) uvA.setXY(i, uvA.getX(i) * 12, (uvA.getY(i) * (stackH + DEEP)) / 0.62);
    add(st, brickMat, x, (stackH - DEEP) / 2, -HD / 2 - 3.2);
    for (const y of [9, 17, 24]) add(own(new THREE.CylinderGeometry(1.62 - y * 0.0165, 1.62 - y * 0.0165, 0.18, 18)), darkMat, x, y, -HD / 2 - 3.2);
    add(own(new THREE.CylinderGeometry(1.22, 1.12, 0.7, 18)), darkMat, x, stackH - 0.3, -HD / 2 - 3.2);
  }
  // the tank: a sphere on six legs, a walkway round its middle, piped to the hall
  const tx = -21.5;
  const tz = 0.5;
  const tr = 4.4;
  const ty = FOOT + 2.2 + tr;
  add(own(new THREE.SphereGeometry(tr, 28, 18)), tankMat, tx, ty, tz).castShadow = true;
  add(own(new THREE.TorusGeometry(tr + 0.35, 0.09, 6, 32)), darkMat, tx, ty, tz).rotation.x = Math.PI / 2;
  add(own(new THREE.TorusGeometry(tr + 0.02, 0.05, 6, 32)), darkMat, tx, ty, tz).rotation.x = Math.PI / 2;
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    add(own(new THREE.CylinderGeometry(0.16, 0.16, ty - FOOT + 0.6, 8)), steelMat, tx + Math.cos(a) * tr * 0.82, (ty + FOOT - 0.6) / 2, tz + Math.sin(a) * tr * 0.82);
  }
  const pipeGeo = own(new THREE.CylinderGeometry(0.22, 0.22, 1, 10));
  const pipe = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): void => {
    const a = new THREE.Vector3(x0, y0, z0), b = new THREE.Vector3(x1, y1, z1);
    const m = add(pipeGeo, steelMat, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    m.scale.y = a.distanceTo(b);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.sub(a).normalize());
  };
  pipe(tx, ty + tr, tz, tx, ty + tr + 1.2, tz);
  pipe(tx, ty + tr + 1.2, tz, -HW / 2 - 1.0, ty + tr + 1.2, tz);
  pipe(-HW / 2 - 1.0, ty + tr + 1.2, tz, -HW / 2 - 1.0, FOOT + 8.6, tz);
  pipe(-HW / 2 - 1.0, FOOT + 8.6, tz, -HW / 2, FOOT + 8.6, tz);
  // mast and warning light on the roof
  add(own(new THREE.CylinderGeometry(0.07, 0.14, 7, 8)), darkMat, HW / 2 - 2, eave + rise + 3.5, -2);
  for (let k = 0; k < 3; k++) add(box(1.4 - k * 0.35, 0.05, 0.05), darkMat, HW / 2 - 2, eave + rise + 3.4 + k * 1.1, -2);

  // the robot out front: plate steel painted, bolted at the joints
  const bot = new THREE.Group();
  bot.position.set(22.5, FOOT, 4.5);
  bot.rotation.y = -0.35;
  parts.add(bot);
  const pb = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = bot): THREE.Mesh => add(box(w, h, d), mat, x, y, z, 0, parent);
  pb(5.2, 0.5, 4.4, concreteMat, 0, 0.25, 0);
  for (const lx of [-1.6, 1.6]) {
    pb(1.8, 5.6, 1.9, steelMat, lx, 3.3, 0);
    pb(2.3, 0.9, 2.9, darkMat, lx, 0.95, 0.35);
    pb(2.0, 0.5, 2.1, darkMat, lx, 3.3, 0);
  }
  pb(6.2, 6.6, 4.0, paintMat, 0, 9.4, 0);
  pb(6.4, 0.5, 4.2, darkMat, 0, 6.2, 0);
  pb(4.0, 2.0, 0.2, stripeMat, 0, 9.6, 2.05);
  pb(1.6, 0.9, 1.6, darkMat, 0, 13.1, 0);
  pb(4.4, 3.6, 3.8, steelMat, 0, 15.2, 0);
  for (const ex of [-1, 1]) add(own(new THREE.SphereGeometry(0.62, 14, 10)), eyeMat, ex, 15.6, 1.75, 0, bot);
  pb(2.2, 0.3, 0.2, darkMat, 0, 14.2, 1.92);
  add(own(new THREE.CylinderGeometry(0.06, 0.06, 1.6, 6)), darkMat, 1.2, 17.8, 0, 0, bot);
  pb(1.5, 5.6, 1.6, steelMat, -4.1, 9.3, 0);
  pb(1.9, 1.2, 2.0, darkMat, -4.1, 12.1, 0);
  mergeLandmarkParts(parts, disposables);

  // what moves: the waving arm, the works' gear, the warning light, the steam
  const armPivot = new THREE.Group();
  const botWorld = new THREE.Group();
  botWorld.position.copy(bot.position);
  botWorld.rotation.copy(bot.rotation);
  g.add(botWorld);
  armPivot.position.set(4.1, 12.1, 0);
  botWorld.add(armPivot);
  const armGeo = box(1.5, 5.6, 1.6);
  armGeo.translate(0, 2.6, 0);
  const arm = new THREE.Mesh(armGeo, steelMat);
  arm.castShadow = true;
  armPivot.add(arm);
  const hand = new THREE.Mesh(box(1.9, 1.3, 2.0), darkMat);
  hand.position.y = 5.7;
  armPivot.add(hand);
  const gear = new THREE.Group();
  gear.position.set(-8.4, FOOT + 3.6, HD / 2 + 0.5);
  g.add(gear);
  {
    const rim = new THREE.Mesh(own(new THREE.TorusGeometry(2.0, 0.42, 8, 28)), steelMat);
    const hub = new THREE.Mesh(own(new THREE.CylinderGeometry(0.6, 0.6, 0.5, 14)), darkMat);
    hub.rotation.x = Math.PI / 2;
    gear.add(rim, hub);
    const toothGeo = box(0.7, 0.75, 0.7);
    const spokeGeo = box(0.3, 3.4, 0.3);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const tooth = new THREE.Mesh(toothGeo, steelMat);
      tooth.position.set(Math.cos(a) * 2.6, Math.sin(a) * 2.6, 0);
      tooth.rotation.z = a + Math.PI / 2;
      gear.add(tooth);
    }
    for (let i = 0; i < 3; i++) {
      const spoke = new THREE.Mesh(spokeGeo, steelMat);
      spoke.rotation.z = (i / 3) * Math.PI;
      gear.add(spoke);
    }
    gear.traverse((o) => {
      o.castShadow = true;
    });
  }
  const beacon = new THREE.Mesh(own(new THREE.SphereGeometry(0.28, 10, 8)), beaconMat);
  beacon.position.set(HW / 2 - 2, eave + rise + 7.1, -2);
  g.add(beacon);
  const puffTex = getSoftPuffTexture();
  const puffs: { sprite: THREE.Sprite; mat: THREE.SpriteMaterial; x: number; seed: number }[] = [];
  for (const x of [-9.5, 9.5]) {
    for (let k = 0; k < 9; k++) {
      const mat = new THREE.SpriteMaterial({ map: puffTex ?? undefined, color: 0xffffff, transparent: true, depthWrite: false, opacity: 0, rotation: k * 1.9 });
      disposables.push(mat);
      const sprite = new THREE.Sprite(mat);
      sprite.renderOrder = 3;
      g.add(sprite);
      puffs.push({ sprite, mat, x, seed: k / 9 + (x > 0 ? 0.05 : 0) });
    }
  }
  return (t: number): void => {
    armPivot.rotation.z = -0.5 + Math.sin(t * 2.2) * 0.35;
    gear.rotation.z = t * 0.35;
    beaconMat.emissiveIntensity = Math.sin(t * 3.2) > 0.2 ? 3.2 : 0.15;
    for (const pf of puffs) {
      const life = (t * 0.07 + pf.seed) % 1;
      pf.sprite.position.set(pf.x + 7 * life * life + Math.sin(pf.seed * 30 + t * 0.3) * (0.4 + 2 * life), stackH + 0.5 + Math.pow(life, 0.8) * 22, -HD / 2 - 3.2 - 3 * life * life);
      const size = 3.4 + 15 * life;
      pf.sprite.scale.set(size, size * 0.92, 1);
      pf.mat.opacity = Math.min(1, life * 8) * Math.pow(1 - life, 1.4) * 0.6;
      const lum = 1.3 + 0.8 * life;
      pf.mat.color.setRGB(lum, lum * 0.985, lum * 0.97);
    }
  };
}

/**
 * The gingerbread chateau behind the green as a confectioner would build one: walls of baked
 * gingerbread piped with royal icing, a roof laid thick with icing and tiled with sugar wafers,
 * icing dripping from the eaves, towers under wafer cones topped with cream and a cherry, windows
 * of boiled sugar, a chocolate door between candy canes, gumdrops along the foot, and the big
 * swirled lollipops in front. Built into `g` (front towards +z), for the Realistic look.
 */
function buildRealisticGingerbread(g: THREE.Group, disposables: { dispose(): void }[]): void {
  const FOOT = 1.2;
  const DEEP = 4;
  const W = 15;
  const D = 11;
  const WALL = 9.2;
  const RISE = 5.6;
  const eave = FOOT + WALL;
  // gingerbread: baked brown, darker where it caught the oven, pitted, dusted
  const breadTex = landmarkCanvasTexture(256, 256, (ctx, rnd) => {
    ctx.fillStyle = "#9a5a2c";
    ctx.fillRect(0, 0, 256, 256);
    for (let k = 0; k < 120; k++) {
      const x = rnd() * 256, y = rnd() * 256, r = 10 + rnd() * 36;
      const gr = ctx.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, rnd() < 0.5 ? "rgba(70,34,12,0.28)" : "rgba(190,130,70,0.22)");
      gr.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = gr;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    for (let k = 0; k < 1800; k++) {
      ctx.fillStyle = rnd() < 0.6 ? "rgba(50,24,8,0.4)" : "rgba(230,190,140,0.3)";
      ctx.fillRect(rnd() * 256, rnd() * 256, 1 + rnd() * 1.6, 1 + rnd() * 1.6);
    }
  }, 6661);
  // a wafer cone: the pressed lattice
  const waferTex = landmarkCanvasTexture(128, 128, (ctx) => {
    ctx.fillStyle = "#c79a5a";
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = "rgba(96,60,24,0.75)";
    ctx.lineWidth = 3;
    for (let k = -8; k < 16; k++) {
      ctx.beginPath();
      ctx.moveTo(k * 16, 0);
      ctx.lineTo(k * 16 + 128, 128);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(k * 16 + 128, 0);
      ctx.lineTo(k * 16, 128);
      ctx.stroke();
    }
  }, 1);
  // a lollipop's swirl, and a candy cane's stripes
  const swirlTex = (a: string, b: string): THREE.CanvasTexture | null =>
    landmarkCanvasTexture(256, 256, (ctx) => {
      ctx.fillStyle = a;
      ctx.fillRect(0, 0, 256, 256);
      ctx.strokeStyle = b;
      ctx.lineWidth = 15;
      for (let arm = 0; arm < 4; arm++) {
        ctx.beginPath();
        for (let q = 0; q <= 120; q++) {
          const ang = (arm / 4) * Math.PI * 2 + q * 0.085;
          const r = q * 1.15;
          const x = 128 + Math.cos(ang) * r, y = 128 + Math.sin(ang) * r;
          if (q === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    }, 1);
  const caneTex = landmarkCanvasTexture(64, 64, (ctx) => {
    ctx.fillStyle = "#e6e2e2";
    ctx.fillRect(0, 0, 64, 64);
    ctx.fillStyle = "#b3161c";
    for (let k = -2; k < 4; k++) {
      ctx.beginPath();
      ctx.moveTo(k * 32, 64);
      ctx.lineTo(k * 32 + 14, 64);
      ctx.lineTo(k * 32 + 46, 0);
      ctx.lineTo(k * 32 + 32, 0);
      ctx.closePath();
      ctx.fill();
    }
  }, 1);
  const breadMat = new THREE.MeshStandardMaterial({ color: breadTex ? 0xd9d2cc : 0x8a5228, map: breadTex ?? undefined, bumpMap: breadTex ?? undefined, bumpScale: 1.2, roughness: 0.9 });
  const icingMat = new THREE.MeshStandardMaterial({ color: 0xcfc9cc, roughness: 0.42 });
  const waferMat = new THREE.MeshStandardMaterial({ color: waferTex ? 0xe2dcd4 : 0xb88a4c, map: waferTex ?? undefined, roughness: 0.85 });
  const sugarMat = new THREE.MeshStandardMaterial({ color: 0xa8660c, emissive: 0x5a2c04, emissiveIntensity: 0.5, roughness: 0.08, metalness: 0.1 });
  const chocMat = new THREE.MeshStandardMaterial({ color: 0x2e1a10, roughness: 0.35 });
  const cherryMat = new THREE.MeshStandardMaterial({ color: 0x8c0e16, roughness: 0.12 });
  const caneMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: caneTex ?? undefined, roughness: 0.2 });
  disposables.push(breadMat, icingMat, waferMat, sugarMat, chocMat, cherryMat, caneMat);
  for (const t of [breadTex, waferTex, caneTex]) if (t) disposables.push(t);
  const pastel = [0xb86a8a, 0x6a9cc0, 0xb8a44e, 0x79b08e, 0x9a7cc0, 0xc88660].map((c) => {
    const m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.55 });
    disposables.push(m);
    return m;
  });
  const gum = [0xa8141c, 0x1d8a3a, 0xc88a0a, 0x6a2ea8, 0xc24a12].map((c) => {
    const m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.18 });
    disposables.push(m);
    return m;
  });
  const own = <T extends THREE.BufferGeometry>(geo: T): T => {
    disposables.push(geo);
    return geo;
  };
  const box = (w: number, h: number, d: number): THREE.BoxGeometry => own(new THREE.BoxGeometry(w, h, d));
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, ry = 0, parent: THREE.Object3D = g): THREE.Mesh => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.y = ry;
    parent.add(mesh);
    return mesh;
  };
  const pearlGeo = own(new THREE.SphereGeometry(0.2, 8, 6));
  /** A line of piped icing pearls from a to b. */
  const piping = (a: number[], b: number[], step = 0.42, parent: THREE.Object3D = g): void => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const n = Math.max(2, Math.round(len / step));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      add(pearlGeo, icingMat, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, 0, parent);
    }
  };

  // a bed of icing the house stands in, then the gingerbread walls
  {
    // (round, with a soft shoulder: a drift of icing, not a slab)
    const bed = own(new THREE.CylinderGeometry(0.93, 1.0, FOOT + DEEP, 44, 1));
    bed.scale((W + 10) / 2, 1, (D + 11) / 2);
    add(bed, icingMat, 0, (FOOT - DEEP) / 2 - 0.25, 2.5);
    const top = own(new THREE.SphereGeometry(1, 44, 8, 0, Math.PI * 2, 0, Math.PI / 2));
    top.scale(((W + 10) / 2) * 0.93, 0.5, ((D + 11) / 2) * 0.93);
    add(top, icingMat, 0, FOOT - 0.27, 2.5);
  }
  add(own(landmarkBlock(W, WALL, D, 4)), breadMat, 0, FOOT + WALL / 2, 0);
  for (const sgn of [-1, 1]) {
    const gab = own(landmarkWallPanel(D, 0.01, RISE, 4, 4));
    gab.deleteAttribute("color");
    add(gab, breadMat, (sgn * W) / 2, eave, 0, (sgn * Math.PI) / 2);
    // piping up the gable and down the corners
    piping([(sgn * W) / 2 + sgn * 0.05, eave, D / 2], [(sgn * W) / 2 + sgn * 0.05, eave + RISE, 0]);
    piping([(sgn * W) / 2 + sgn * 0.05, eave, -D / 2], [(sgn * W) / 2 + sgn * 0.05, eave + RISE, 0]);
    for (const zs of [-1, 1]) piping([(sgn * W) / 2, FOOT, (zs * D) / 2], [(sgn * W) / 2, eave, (zs * D) / 2], 0.5);
  }
  // roof: icing laid thick, sugar wafers lapped over it in courses, drips hanging from the eaves
  const pitch = Math.atan2(RISE, D / 2);
  const slopeLen = Math.hypot(D / 2, RISE) + 0.9;
  const slabGeo = box(W + 1.6, 0.5, slopeLen);
  const waferGeo = own(new THREE.CylinderGeometry(0.62, 0.62, 0.14, 14));
  const dripGeo = own(new THREE.ConeGeometry(0.26, 1, 8));
  for (const turn of [0, Math.PI]) {
    const pivot = new THREE.Group();
    pivot.rotation.y = turn;
    g.add(pivot);
    const tilt = new THREE.Group();
    tilt.position.set(0, eave + RISE + 0.3, 0);
    tilt.rotation.x = pitch;
    pivot.add(tilt);
    add(slabGeo, icingMat, 0, 0, slopeLen / 2, 0, tilt);
    const rows = Math.floor((slopeLen - 0.5) / 0.95);
    for (let r = 0; r < rows; r++) {
      const cols = 13;
      for (let c = 0; c < cols; c++) {
        const x = (c - (cols - 1) / 2) * 1.2 + (r % 2) * 0.6 - 0.3;
        add(waferGeo, pastel[(c * 5 + r * 3 + (turn ? 2 : 0)) % pastel.length], x, 0.3 + 0.03 * ((c + r) % 3), 0.75 + r * 0.95, 0, tilt).rotation.x = -0.12;
      }
    }
    for (let k = 0; k < 26; k++) {
      const x = (k / 25 - 0.5) * (W + 1.2);
      const len = 0.5 + 0.9 * Math.abs(Math.sin(k * 2.7 + turn));
      const drip = add(dripGeo, icingMat, x, eave + RISE + 0.3 - Math.sin(pitch) * slopeLen - len / 2 + 0.05, Math.cos(pitch) * slopeLen - 0.15, 0, pivot);
      drip.rotation.x = Math.PI;
      drip.scale.y = len;
    }
  }
  add(own(new THREE.CylinderGeometry(0.42, 0.42, W + 1.6, 12)), icingMat, 0, eave + RISE + 0.5, 0).rotation.z = Math.PI / 2;

  // windows of boiled sugar in piped frames; the chocolate door between candy canes
  const paneGeo = box(1.6, 2.3, 0.12);
  const windowAt = (x: number, y: number): void => {
    add(paneGeo, sugarMat, x, y, D / 2 + 0.03);
    for (const sx of [-0.85, 0.85]) piping([x + sx, y - 1.2, D / 2 + 0.12], [x + sx, y + 1.2, D / 2 + 0.12], 0.4);
    for (const sy of [-1.2, 1.2]) piping([x - 0.85, y + sy, D / 2 + 0.12], [x + 0.85, y + sy, D / 2 + 0.12], 0.4);
    add(box(0.12, 2.3, 0.16), icingMat, x, y, D / 2 + 0.06);
    add(box(1.6, 0.12, 0.16), icingMat, x, y, D / 2 + 0.06);
  };
  for (const x of [-4.6, 4.6]) {
    windowAt(x, FOOT + 3.0);
    windowAt(x, FOOT + 6.6);
  }
  windowAt(0, FOOT + 6.6);
  add(box(2.5, 3.9, 0.2), chocMat, 0, FOOT + 1.95, D / 2 + 0.06);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 2; c++) add(box(1.0, 0.78, 0.14), chocMat, (c - 0.5) * 1.15, FOOT + 0.55 + r * 0.92, D / 2 + 0.2);
  piping([-1.45, FOOT, D / 2 + 0.14], [-1.45, FOOT + 4.0, D / 2 + 0.14], 0.4);
  piping([1.45, FOOT, D / 2 + 0.14], [1.45, FOOT + 4.0, D / 2 + 0.14], 0.4);
  piping([-1.45, FOOT + 4.0, D / 2 + 0.14], [1.45, FOOT + 4.0, D / 2 + 0.14], 0.4);
  for (const sgn of [-1, 1]) {
    const pts: THREE.Vector3[] = [];
    for (let q = 0; q <= 10; q++) pts.push(new THREE.Vector3(sgn * 2.4, FOOT + q * 0.42, D / 2 + 1.3));
    for (let q = 1; q <= 10; q++) {
      const a = (q / 10) * Math.PI;
      pts.push(new THREE.Vector3(sgn * (2.4 - 0.75 + 0.75 * Math.cos(a)), FOOT + 4.2 + 0.75 * Math.sin(a), D / 2 + 1.3));
    }
    const tube = own(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.24, 10, false));
    const uvA = tube.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uvA.count; i++) uvA.setXY(i, uvA.getX(i) * 9, uvA.getY(i));
    add(tube, caneMat, 0, 0, 0);
  }
  // gumdrops along the foot of the front and the ends
  const dropGeo = own(new THREE.SphereGeometry(0.62, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2));
  let gi = 0;
  for (let x = -W / 2 + 0.7; x <= W / 2 - 0.6; x += 1.45) if (Math.abs(x) > 2.9) add(dropGeo, gum[gi++ % gum.length], x, FOOT, D / 2 + 0.75).scale.y = 1.25;
  for (const sgn of [-1, 1]) for (let z = -D / 2 + 0.8; z < D / 2; z += 1.5) add(dropGeo, gum[gi++ % gum.length], sgn * (W / 2 + 0.75), FOOT, z).scale.y = 1.25;

  // towers: gingerbread drums banded with piping, wafer cones, a swirl of cream and a cherry
  for (const sgn of [-1, 1]) {
    const tx = sgn * 8.9;
    const tz = 3.2;
    const th = 13.2;
    const drum = own(new THREE.CylinderGeometry(2.4, 2.55, th + DEEP, 22, 1));
    const uvA = drum.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uvA.count; i++) uvA.setXY(i, uvA.getX(i) * 4, (uvA.getY(i) * (th + DEEP)) / 4);
    add(drum, breadMat, tx, (th - DEEP) / 2 + FOOT * 0.2, tz);
    for (const y of [FOOT + 4.2, FOOT + 8.4, th - 0.2]) {
      for (let q = 0; q < 36; q++) {
        const a = (q / 36) * Math.PI * 2;
        add(pearlGeo, icingMat, tx + Math.cos(a) * 2.5, y, tz + Math.sin(a) * 2.5);
      }
    }
    add(own(new THREE.CylinderGeometry(3.25, 2.6, 0.7, 22)), icingMat, tx, th + 0.5, tz);
    const coneGeo = own(new THREE.ConeGeometry(3.1, 6.8, 22, 1));
    const cu = coneGeo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < cu.count; i++) cu.setXY(i, cu.getX(i) * 8, cu.getY(i) * 3);
    add(coneGeo, waferMat, tx, th + 0.85 + 3.4, tz);
    for (let q = 0; q < 3; q++) add(own(new THREE.SphereGeometry(0.85 - q * 0.22, 12, 8)), icingMat, tx, th + 0.85 + 6.6 + q * 0.55, tz).scale.y = 0.7;
    add(own(new THREE.SphereGeometry(0.34, 12, 10)), cherryMat, tx, th + 0.85 + 8.25, tz);
    add(paneGeo, sugarMat, tx, FOOT + 6.2, tz + 2.45).scale.set(0.6, 0.8, 1);
  }
  mergeLandmarkParts(g, disposables);

  // lollipops in front: a swirled disc on a paper stick
  const stickMat = new THREE.MeshStandardMaterial({ color: 0xcfcac4, roughness: 0.8 });
  disposables.push(stickMat);
  const stickGeo = own(new THREE.CylinderGeometry(0.2, 0.2, 9, 8));
  const popGeo = own(new THREE.CylinderGeometry(2.6, 2.6, 0.7, 28));
  popGeo.rotateX(Math.PI / 2);
  const rimGeo = own(new THREE.TorusGeometry(2.6, 0.35, 8, 28));
  const pops: [string, string, number][] = [["#b3161c", "#e6dede", 0xb3161c], ["#1f6fa8", "#dfe6ea", 0x1f6fa8], ["#6a2ea8", "#e6dfea", 0x6a2ea8], ["#c88a0a", "#ece6d8", 0xc88a0a]];
  pops.forEach(([a, b, rimCol], i) => {
    const px = (i - 1.5) * 9.5;
    const pz = 9.5 + (i % 2) * 3;
    const tex = swirlTex(a, b);
    const faceMat = new THREE.MeshStandardMaterial({ color: tex ? 0xffffff : rimCol, map: tex ?? undefined, roughness: 0.16 });
    const rimMat = new THREE.MeshStandardMaterial({ color: rimCol, roughness: 0.16 });
    disposables.push(faceMat, rimMat);
    if (tex) disposables.push(tex);
    add(stickGeo, stickMat, px, FOOT + 3.6, pz).castShadow = true;
    add(popGeo, faceMat, px, FOOT + 8.8, pz).castShadow = true;
    add(rimGeo, rimMat, px, FOOT + 8.8, pz);
  });
}

/**
 * The base beside the green as one would be built on a moon: a geodesic dome of glass in a frame
 * of struts on a ring wall of cast regolith, a garden under lamps inside it, an airlock tunnel
 * with its hatch and lights, solar arrays of cells on trussed masts turned to the sun, a dish on a
 * mast, and marker lights round the pad. Built into `g` (the hatch towards +z), for the Realistic
 * look.
 */
function buildRealisticMoonBase(g: THREE.Group, disposables: { dispose(): void }[]): void {
  const R = 9.6;
  const WALL = 2.4;
  const DEEP = 4;
  const own = <T extends THREE.BufferGeometry>(geo: T): T => {
    disposables.push(geo);
    return geo;
  };
  // cast panels: seams, a number of shades, dust in the corners
  const panelTex = landmarkCanvasTexture(256, 256, (ctx, rnd) => {
    for (let j = 0; j < 2; j++) {
      for (let i = 0; i < 4; i++) {
        const v = 150 + rnd() * 40;
        ctx.fillStyle = `rgb(${v},${v},${v + 4})`;
        ctx.fillRect(i * 64, j * 128, 64, 128);
        ctx.strokeStyle = "rgba(30,32,36,0.8)";
        ctx.lineWidth = 2.5;
        ctx.strokeRect(i * 64 + 1.5, j * 128 + 1.5, 61, 125);
        for (const [bx, by] of [[8, 8], [56, 8], [8, 120], [56, 120]]) {
          ctx.fillStyle = "rgba(40,42,46,0.8)";
          ctx.beginPath();
          ctx.arc(i * 64 + bx, j * 128 + by, 2.2, 0, 6.3);
          ctx.fill();
        }
      }
    }
    for (let k = 0; k < 500; k++) {
      ctx.fillStyle = "rgba(40,40,44,0.18)";
      ctx.fillRect(rnd() * 256, rnd() * 256, 1 + rnd() * 2, 1 + rnd() * 2);
    }
  }, 4051);
  // solar cells: dark blue squares between silver bus bars
  const cellTex = landmarkCanvasTexture(256, 128, (ctx, rnd) => {
    ctx.fillStyle = "#a9afb6";
    ctx.fillRect(0, 0, 256, 128);
    for (let j = 0; j < 4; j++) {
      for (let i = 0; i < 8; i++) {
        const v = rnd() * 14;
        ctx.fillStyle = `rgb(${10 + v},${22 + v},${62 + v * 2})`;
        ctx.fillRect(i * 32 + 1.5, j * 32 + 1.5, 29, 29);
        ctx.fillStyle = "rgba(150,170,210,0.35)";
        ctx.fillRect(i * 32 + 10, j * 32 + 1.5, 0.8, 29);
        ctx.fillRect(i * 32 + 21, j * 32 + 1.5, 0.8, 29);
      }
    }
  }, 4057);
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xb9bcc2, map: panelTex ?? undefined, roughness: 0.7, metalness: 0.25 });
  const hullMat = new THREE.MeshStandardMaterial({ color: 0xc8ccd2, roughness: 0.45, metalness: 0.6 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x24282e, roughness: 0.5, metalness: 0.6 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x9fc4d8, emissive: 0x16303c, emissiveIntensity: 0.5, roughness: 0.05, metalness: 0.3, transparent: true, opacity: 0.26, depthWrite: false, side: THREE.DoubleSide });
  const strutMat = new THREE.LineBasicMaterial({ color: 0xc9d2da });
  const soilMat = new THREE.MeshStandardMaterial({ color: 0x3a3028, roughness: 1 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x245a22, emissive: 0x0e2c0c, emissiveIntensity: 0.5, roughness: 0.8 });
  const lampMat = new THREE.MeshStandardMaterial({ color: 0x3a2038, emissive: 0xff9ae0, emissiveIntensity: 3 });
  const amberMat = new THREE.MeshStandardMaterial({ color: 0x3a2a08, emissive: 0xffb020, emissiveIntensity: 3 });
  const cellMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: cellTex ?? undefined, roughness: 0.2, metalness: 0.5, emissive: 0x0a1630, emissiveIntensity: 0.6 });
  disposables.push(wallMat, hullMat, darkMat, glassMat, strutMat, soilMat, leafMat, lampMat, amberMat, cellMat);
  for (const t of [panelTex, cellTex]) if (t) disposables.push(t);
  const parts = new THREE.Group();
  g.add(parts);
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = parts): THREE.Mesh => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };
  const box = (w: number, h: number, d: number): THREE.BoxGeometry => own(new THREE.BoxGeometry(w, h, d));
  const beam = (a: number[], b: number[], r: number, mat: THREE.Material): void => {
    const va = new THREE.Vector3(a[0], a[1], a[2]), vb = new THREE.Vector3(b[0], b[1], b[2]);
    const m = add(own(new THREE.CylinderGeometry(r, r, va.distanceTo(vb), 6)), mat, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), vb.sub(va).normalize());
  };

  // ring wall, carried into the ground, a walkway lip round its head
  const ring = own(new THREE.CylinderGeometry(R + 0.9, R + 1.5, WALL + DEEP, 40, 1, true));
  {
    const uvA = ring.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uvA.count; i++) uvA.setXY(i, uvA.getX(i) * 6, uvA.getY(i) * 1.6);
  }
  add(ring, wallMat, 0, (WALL - DEEP) / 2, 0);
  const lip = add(own(new THREE.RingGeometry(R - 0.1, R + 1.0, 40)), hullMat, 0, WALL, 0);
  lip.rotation.x = -Math.PI / 2;
  const floor = add(own(new THREE.CircleGeometry(R, 40)), soilMat, 0, WALL - 0.5, 0);
  floor.rotation.x = -Math.PI / 2;
  // the garden: beds of plants, a few small trees, lamps on stalks over them
  for (let k = 0; k < 22; k++) {
    const a = k * 2.39996;
    const r = 1.2 + (k / 22) * (R - 2.6);
    const sz = 0.8 + ((k * 7) % 5) * 0.22;
    const bush = add(own(new THREE.IcosahedronGeometry(sz, 1)), leafMat, Math.cos(a) * r, WALL - 0.5 + sz * 0.6, Math.sin(a) * r);
    bush.scale.y = k % 4 === 0 ? 2.2 : 0.8;
  }
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2 + 0.4;
    add(own(new THREE.CylinderGeometry(0.04, 0.04, 4.6, 6)), darkMat, Math.cos(a) * 4.4, WALL + 1.8, Math.sin(a) * 4.4);
    add(box(1.4, 0.1, 0.5), lampMat, Math.cos(a) * 4.4, WALL + 4.1, Math.sin(a) * 4.4).rotation.y = -a;
  }
  // airlock: a tunnel out of the ring wall towards the tee, a hatch, a light over it, steps down
  const tunnel = own(new THREE.CylinderGeometry(1.9, 1.9, 6.5, 20, 1, false, 0, Math.PI));
  tunnel.rotateZ(Math.PI / 2);
  tunnel.rotateY(Math.PI / 2);
  add(tunnel, hullMat, 0, 0.2, R + 3.2);
  add(box(3.8, DEEP + 0.4, 6.5), wallMat, 0, 0.2 - (DEEP + 0.4) / 2, R + 3.2);
  for (const z of [R + 1.2, R + 3.2, R + 5.2]) {
    const hoop = add(own(new THREE.TorusGeometry(1.95, 0.12, 6, 20, Math.PI)), darkMat, 0, 0.2, z);
    hoop.rotation.y = 0;
  }
  const hatch = add(own(new THREE.CircleGeometry(1.25, 20)), darkMat, 0, 1.15, R + 6.47);
  hatch.scale.y = 0.9;
  const hatchRim = add(own(new THREE.TorusGeometry(1.3, 0.1, 6, 24)), hullMat, 0, 1.15, R + 6.47);
  hatchRim.scale.y = 0.9;
  add(box(0.5, 0.18, 0.12), amberMat, 0, 2.5, R + 6.5);
  for (let k = 0; k < 3; k++) add(box(3.0, 0.2, 0.5), hullMat, 0, 0.1 - k * 0.2, R + 6.75 + k * 0.5);
  // solar arrays: three panels a side on a trussed mast, tilted up to the sun
  for (const sgn of [-1, 1]) {
    const mx = sgn * (R + 7.5);
    beam([mx, -DEEP, 0], [mx, 7.2, 0], 0.16, hullMat);
    beam([mx - 1.2, 0, 0], [mx, 3.5, 0], 0.06, darkMat);
    beam([mx + 1.2, 0, 0], [mx, 3.5, 0], 0.06, darkMat);
    beam([mx, 0, -1.2], [mx, 3.5, 0], 0.06, darkMat);
    beam([mx, 0, 1.2], [mx, 3.5, 0], 0.06, darkMat);
    const wing = new THREE.Group();
    wing.position.set(mx, 7.2, 0);
    wing.rotation.set(-0.5, sgn * 0.25, 0);
    parts.add(wing);
    add(box(0.14, 0.14, 12.4), darkMat, 0, -0.12, 0, wing);
    for (let k = -1; k <= 1; k++) {
      const pan = box(5.6, 0.08, 3.9);
      const uvA = pan.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < uvA.count; i++) uvA.setXY(i, uvA.getX(i) * 2, uvA.getY(i) * 2);
      add(pan, cellMat, 0, 0, k * 4.1, wing);
    }
  }
  // a dish on its mast behind the dome; marker lights round the pad
  beam([-4, -DEEP, -R - 4.5], [-4, 8.5, -R - 4.5], 0.14, hullMat);
  const dish = own(new THREE.SphereGeometry(2.4, 20, 8, 0, Math.PI * 2, 0, 0.7));
  dish.rotateX(Math.PI);
  dish.translate(0, 2.4, 0);
  const dishMesh = add(dish, hullMat, -4, 8.4, -R - 4.5);
  dishMesh.rotation.set(0.9, 0.6, 0);
  (dishMesh.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2 + 0.31;
    add(own(new THREE.CylinderGeometry(0.05, 0.05, 1.1, 6)), darkMat, Math.cos(a) * (R + 3.6), 0.4, Math.sin(a) * (R + 3.6));
    add(own(new THREE.SphereGeometry(0.16, 8, 6)), amberMat, Math.cos(a) * (R + 3.6), 1.0, Math.sin(a) * (R + 3.6));
  }
  mergeLandmarkParts(parts, disposables);

  // the dome: glass, and the frame of struts that holds it (the edges of a geodesic sphere, its upper half)
  const glass = new THREE.Mesh(own(new THREE.SphereGeometry(R, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2)), glassMat);
  glass.position.y = WALL;
  glass.renderOrder = 2;
  g.add(glass);
  const ico = new THREE.IcosahedronGeometry(R + 0.03, 3);
  const edges = new THREE.EdgesGeometry(ico, 0.01);
  ico.dispose();
  const ep = edges.attributes.position as THREE.BufferAttribute;
  const kept: number[] = [];
  for (let i = 0; i < ep.count; i += 2) {
    if (ep.getY(i) < -0.05 || ep.getY(i + 1) < -0.05) continue;
    kept.push(ep.getX(i), ep.getY(i), ep.getZ(i), ep.getX(i + 1), ep.getY(i + 1), ep.getZ(i + 1));
  }
  edges.dispose();
  const frameGeo = new THREE.BufferGeometry();
  frameGeo.setAttribute("position", new THREE.Float32BufferAttribute(kept, 3));
  const frame = new THREE.LineSegments(own(frameGeo), strutMat);
  frame.position.y = WALL;
  g.add(frame);
}

/**
 * The stable behind the green as one stands on a Swedish farm: a long timber building on a granite
 * footing, its upright boards painted Falu red and weathered, white corner boards, bargeboards and
 * window frames with glazing bars, double doors with white bracing, a loft hatch in the gable under
 * its hoist beam, a roof of red clay tiles with a ventilation lantern and weather vane on the ridge,
 * and a flagpole with the long blue and yellow pennant beside it.
 * Built into `g` (front towards +z), for the Realistic look; returns the pennant, which moves.
 */
function buildRealisticStable(g: THREE.Group, disposables: { dispose(): void }[]): THREE.Object3D {
  const L = 24; // along x
  const D = 11; // along z
  const FOOT = 1.4; // top of the stone footing (0.8 of it is in the ground)
  const WALL = 4.6;
  const RISE = 4.9;
  const eave = FOOT + WALL;
  // upright boards: each a little different in its red, a dark seam between, the paint thin and
  // greyed where rain runs down it
  const boardTex = landmarkCanvasTexture(256, 256, (ctx, rnd) => {
    const n = 8;
    for (let i = 0; i < n; i++) {
      const v = 0.86 + rnd() * 0.26;
      ctx.fillStyle = `rgb(${Math.round(132 * v)},${Math.round(40 * v)},${Math.round(32 * v)})`;
      ctx.fillRect((i * 256) / n, 0, 256 / n, 256);
      for (let k = 0; k < 26; k++) {
        const x = (i * 256) / n + 2 + rnd() * (256 / n - 4);
        const y = rnd() * 256;
        ctx.strokeStyle = rnd() < 0.5 ? "rgba(40,10,8,0.22)" : "rgba(196,120,104,0.16)";
        ctx.lineWidth = 0.6 + rnd();
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + (rnd() - 0.5) * 1.5, y + 20 + rnd() * 70);
        ctx.stroke();
      }
      ctx.fillStyle = "rgba(20,6,5,0.75)";
      ctx.fillRect((i * 256) / n - 1, 0, 2.2, 256);
      ctx.fillStyle = "rgba(190,110,96,0.25)";
      ctx.fillRect((i * 256) / n + 1.4, 0, 1.2, 256);
    }
  }, 811);
  // clay pantiles: courses lapped one over the next (shaded under the lap, lit along the lower
  // edge), each tile a roll and a trough, no two burnt quite the same
  const tileTex = landmarkCanvasTexture(256, 256, (ctx, rnd) => {
    const rows = 8;
    const cols = 10;
    const rh = 256 / rows;
    const cw = 256 / cols;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const v = 0.8 + rnd() * 0.32;
        const moss = rnd() < 0.07;
        ctx.fillStyle = moss ? `rgb(${Math.round(104 * v)},${Math.round(84 * v)},${Math.round(60 * v)})` : `rgb(${Math.round(150 * v)},${Math.round(76 * v)},${Math.round(52 * v)})`;
        ctx.fillRect(c * cw, r * rh, cw, rh);
        const roll = ctx.createLinearGradient(c * cw, 0, (c + 1) * cw, 0);
        roll.addColorStop(0, "rgba(0,0,0,0.34)");
        roll.addColorStop(0.3, "rgba(255,220,200,0.14)");
        roll.addColorStop(0.62, "rgba(0,0,0,0.0)");
        roll.addColorStop(1, "rgba(0,0,0,0.3)");
        ctx.fillStyle = roll;
        ctx.fillRect(c * cw, r * rh, cw, rh);
      }
      const lap = ctx.createLinearGradient(0, r * rh, 0, (r + 1) * rh);
      lap.addColorStop(0, "rgba(0,0,0,0.5)");
      lap.addColorStop(0.3, "rgba(0,0,0,0.08)");
      lap.addColorStop(0.86, "rgba(255,230,210,0.12)");
      lap.addColorStop(1, "rgba(0,0,0,0.55)");
      ctx.fillStyle = lap;
      ctx.fillRect(0, r * rh, 256, rh);
    }
  }, 4409);
  // the footing: granite blocks laid in courses, grey and a little red, the joints dark
  const footTex = landmarkCanvasTexture(256, 256, (ctx, rnd) => {
    ctx.fillStyle = "#3a3632";
    ctx.fillRect(0, 0, 256, 256);
    const rows = 4;
    const rh = 256 / rows;
    for (let r = 0; r < rows; r++) {
      let x = -rnd() * 40;
      while (x < 256) {
        const w = 44 + rnd() * 62;
        const v = 104 + rnd() * 52;
        const pink = rnd() < 0.3 ? 10 : 0;
        ctx.fillStyle = `rgb(${Math.round(v + pink)},${Math.round(v * 0.98)},${Math.round(v * 0.95)})`;
        // (drawn again a tile to the left, so a block cut by the right edge carries on at the left one)
        for (const off of [0, -256]) ctx.fillRect(x + off + 2, r * rh + 2, w - 4, rh - 4);
        for (let k = 0; k < w * 0.9; k++) {
          const sx = x + 3 + rnd() * (w - 6);
          const sy = r * rh + 3 + rnd() * (rh - 6);
          ctx.fillStyle = rnd() < 0.5 ? "rgba(30,28,26,0.35)" : "rgba(230,226,218,0.3)";
          for (const off of [0, -256]) ctx.fillRect(sx + off, sy, 1.6, 1.6);
        }
        x += w;
      }
    }
  }, 2203);
  const boardMat = new THREE.MeshStandardMaterial({ color: boardTex ? 0xffffff : 0x84281f, map: boardTex ?? undefined, vertexColors: true, roughness: 0.9 });
  const tileMat = new THREE.MeshStandardMaterial({ color: tileTex ? 0xf2ece6 : 0x8b4a34, map: tileTex ?? undefined, roughness: 0.86 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xd2cfc5, roughness: 0.72 });
  const stoneMat = new THREE.MeshStandardMaterial({ color: footTex ? 0xb4b0a8 : 0x5d5a55, map: footTex ?? undefined, roughness: 0.95 });
  const gravelMat = new THREE.MeshStandardMaterial({ color: 0x5c5448, roughness: 1 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x141a20, roughness: 0.14 });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x232527, roughness: 0.6, metalness: 0.3 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1b1512, roughness: 0.95 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xb08a3a, roughness: 0.35, metalness: 0.8 });
  const flagMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.8, side: THREE.DoubleSide });
  disposables.push(boardMat, tileMat, whiteMat, stoneMat, gravelMat, glassMat, ironMat, darkMat, brassMat, flagMat);
  if (boardTex) disposables.push(boardTex);
  if (tileTex) disposables.push(tileTex);
  if (footTex) disposables.push(footTex);
  const own = <T extends THREE.BufferGeometry>(geo: T): T => {
    disposables.push(geo);
    return geo;
  };
  const BOARD_W = 1.2; // a tile of eight boards
  const BOARD_H = 2.4;
  /** A boarded wall panel w x h facing +z, lower edge at y = 0: boards upright, darker with damp at the foot and bleached under the eaves. */
  const boarded = (w: number, h: number, gableRise = 0): THREE.BufferGeometry => {
    const nx = Math.max(2, Math.round(w / 1.5));
    const ny = 4;
    const pos: number[] = [];
    const uv: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    for (let j = 0; j <= ny + (gableRise > 0 ? 1 : 0); j++) {
      for (let i = 0; i <= nx; i++) {
        const fx = i / nx - 0.5;
        let x = fx * w;
        let y = (Math.min(j, ny) / ny) * h;
        if (j > ny) {
          // the gable: the top row is drawn in to the ridge
          x = 0;
          y = h + gableRise;
        }
        pos.push(x, y, 0);
        uv.push(x / BOARD_W, y / BOARD_H);
        const up = Math.min(1, y / h);
        const v = 1 - 0.3 * Math.pow(1 - up, 3) + (j > ny ? 0.06 : 0) - 0.08 * Math.pow(up, 6);
        col.push(v, v * 0.97, v * 0.95);
      }
    }
    const rowsN = ny + (gableRise > 0 ? 1 : 0);
    for (let j = 0; j < rowsN; j++) {
      for (let i = 0; i < nx; i++) {
        const q = j * (nx + 1) + i;
        idx.push(q, q + 1, q + nx + 1, q + 1, q + nx + 2, q + nx + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return own(geo);
  };
  /** A wall of granite blocks: the courses run level round it, a block a good metre long. */
  const granite = (w: number, h: number, d: number): THREE.BufferGeometry => {
    const geo = new THREE.BoxGeometry(w, h, d);
    const nor = geo.attributes.normal as THREE.BufferAttribute;
    const uvA = geo.attributes.uv as THREE.BufferAttribute;
    const T = 1.9; // metres a tile of four courses covers
    for (let i = 0; i < uvA.count; i++) {
      const across = Math.abs(nor.getX(i)) > 0.5 ? d : w;
      const up = Math.abs(nor.getY(i)) > 0.5 ? d : h;
      uvA.setXY(i, (uvA.getX(i) * across) / T, (uvA.getY(i) * up) / T);
    }
    return own(geo);
  };
  /** A ramp of rammed gravel up to a door: w wide, level with the sill at the wall and falling away from it. */
  const ramp = (w: number, top: number, run: number, fall: number, bottom: number): THREE.BufferGeometry => {
    const hw = w / 2;
    const a = [-hw, top, 0], b = [hw, top, 0], c = [hw + 0.8, top - fall, run], e = [-hw - 0.8, top - fall, run];
    const a0 = [-hw, bottom, 0], b0 = [hw, bottom, 0], c0 = [hw + 0.8, bottom, run], e0 = [-hw - 0.8, bottom, run];
    const tris = [a, e, c, a, c, b, e, e0, c0, e, c0, c, b, c, c0, b, c0, b0, a, a0, e0, a, e0, e];
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(tris.flat(), 3));
    geo.computeVertexNormals();
    return own(geo);
  };
  const box = (w: number, h: number, d: number): THREE.BoxGeometry => own(new THREE.BoxGeometry(w, h, d));
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, ry = 0, parent: THREE.Object3D = g): THREE.Mesh => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.y = ry;
    parent.add(mesh);
    return mesh;
  };

  // footing: carried well down, so that on falling ground the low side stands on a wall of stone, not on air
  const DEEP = 4;
  add(granite(L + 0.3, FOOT + DEEP, D + 0.3), stoneMat, 0, (FOOT - DEEP) / 2, 0);
  // walls
  const longWall = boarded(L, WALL);
  const gableWall = boarded(D, WALL, RISE);
  add(longWall, boardMat, 0, FOOT, D / 2, 0);
  add(longWall, boardMat, 0, FOOT, -D / 2, Math.PI);
  add(gableWall, boardMat, L / 2, FOOT, 0, Math.PI / 2);
  add(gableWall, boardMat, -L / 2, FOOT, 0, -Math.PI / 2);
  // white corner boards and the board along the foot of the wall
  const cornerGeo = box(0.3, WALL, 0.3);
  for (const [cx, cz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) add(cornerGeo, whiteMat, (cx * L) / 2, FOOT + WALL / 2, (cz * D) / 2);
  const skirtLong = box(L + 0.2, 0.2, 0.08);
  const skirtShort = box(D + 0.2, 0.2, 0.08);
  for (const sgn of [-1, 1]) {
    add(skirtLong, whiteMat, 0, FOOT + 0.1, sgn * (D / 2 + 0.04));
    add(skirtShort, whiteMat, sgn * (L / 2 + 0.04), FOOT + 0.1, 0, Math.PI / 2);
  }

  // roof: two slopes with an overhang, a ridge of half-round tiles, white bargeboards on the gables
  const pitch = Math.atan2(RISE, D / 2);
  const over = 0.75;
  const slopeLen = Math.hypot(D / 2, RISE) + over;
  const roofLen = L + 1.5;
  const slopeGeo = box(roofLen, 0.16, slopeLen);
  {
    const uvA = slopeGeo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uvA.count; i++) uvA.setXY(i, uvA.getX(i) * (roofLen / 2.6), uvA.getY(i) * (slopeLen / 2.9));
  }
  const bargeGeo = box(0.1, 0.34, slopeLen + 0.1);
  const ridgeY = eave + RISE;
  for (const turn of [0, Math.PI]) {
    const pivot = new THREE.Group();
    pivot.rotation.y = turn;
    g.add(pivot);
    const cy = ridgeY + 0.14 - Math.sin(pitch) * (slopeLen / 2);
    const cz = Math.cos(pitch) * (slopeLen / 2);
    add(slopeGeo, tileMat, 0, cy, cz, 0, pivot).rotation.x = pitch;
    for (const sgn of [-1, 1]) add(bargeGeo, whiteMat, sgn * (roofLen / 2 - 0.02), cy - 0.1, cz, 0, pivot).rotation.x = pitch;
  }
  const ridgeGeo = own(new THREE.CylinderGeometry(0.2, 0.2, roofLen, 8, 1, false, 0, Math.PI));
  ridgeGeo.rotateZ(Math.PI / 2);
  add(ridgeGeo, tileMat, 0, ridgeY + 0.1, 0);

  // a window: white frame and sill, dark glass behind glazing bars; on a wall whose face is at (x, z) turned by ry
  const frameGeo = box(1.36, 1.56, 0.12);
  const paneGeo = box(1.08, 1.28, 0.06);
  const barVGeo = box(0.06, 1.28, 0.1);
  const barHGeo = box(1.08, 0.05, 0.1);
  const sillGeo = box(1.56, 0.08, 0.26);
  const windowAt = (x: number, y: number, z: number, ry: number): void => {
    const ox = Math.sin(ry);
    const oz = Math.cos(ry);
    add(frameGeo, whiteMat, x + ox * 0.03, y, z + oz * 0.03, ry);
    add(paneGeo, glassMat, x + ox * 0.08, y, z + oz * 0.08, ry);
    add(barVGeo, whiteMat, x + ox * 0.08, y, z + oz * 0.08, ry);
    for (const dy of [-0.22, 0.22]) add(barHGeo, whiteMat, x + ox * 0.08, y + dy, z + oz * 0.08, ry);
    add(sillGeo, whiteMat, x + ox * 0.1, y - 0.8, z + oz * 0.1, ry);
  };
  const winY = FOOT + 2.7;
  for (const x of [-10.2, -1.6, 1.6, 10.2]) windowAt(x, winY, D / 2, 0);
  for (const x of [-9.6, -5.8, -1.9, 1.9, 5.8, 9.6]) windowAt(x, winY + 0.3, -D / 2, Math.PI);
  for (const sgn of [-1, 1]) windowAt((sgn * L) / 2, winY, 2.6 * sgn, (sgn * Math.PI) / 2);

  // double doors: two boarded leaves in a white frame, each braced with a white Z
  const leafGeo = boarded(1.5, 3.3);
  const doorFrameV = box(0.2, 3.5, 0.14);
  const doorFrameH = box(3.6, 0.2, 0.14);
  const braceH = box(1.34, 0.14, 0.05);
  const braceD = box(3.0, 0.14, 0.05);
  const hingeGeo = box(0.5, 0.07, 0.04);
  const latchGeo = box(0.08, 0.5, 0.06);
  const rampGeo = ramp(3.9, FOOT - 0.03, 7, 2.4, -DEEP);
  for (const dx of [-5.9, 5.9]) {
    const z = D / 2;
    for (const sgn of [-1, 1]) {
      const lx = dx + sgn * 0.76;
      add(leafGeo, boardMat, lx, FOOT + 0.05, z + 0.06);
      add(braceH, whiteMat, lx, FOOT + 0.5, z + 0.1);
      add(braceH, whiteMat, lx, FOOT + 2.95, z + 0.1);
      add(braceD, whiteMat, lx, FOOT + 1.72, z + 0.1).rotation.z = sgn * 1.07;
      for (const hy of [0.5, 2.95]) add(hingeGeo, ironMat, lx + sgn * 0.5, FOOT + hy, z + 0.13);
      add(doorFrameV, whiteMat, dx + sgn * 1.7, FOOT + 1.75, z + 0.05);
    }
    add(doorFrameH, whiteMat, dx, FOOT + 3.5, z + 0.05);
    add(latchGeo, ironMat, dx, FOOT + 1.6, z + 0.14);
    add(rampGeo, gravelMat, dx, 0, z + 0.15);
  }
  // loft hatch in each gable, the hoist beam over the one towards the yard
  const hatchGeo = boarded(1.5, 1.7);
  const hatchFrameV = box(0.14, 1.9, 0.1);
  const hatchFrameH = box(1.78, 0.14, 0.1);
  const beamGeo = box(0.2, 0.22, 1.9);
  for (const sgn of [-1, 1]) {
    const x = (sgn * L) / 2;
    const ry = (sgn * Math.PI) / 2;
    add(hatchGeo, boardMat, x + sgn * 0.05, eave + 0.5, 0, ry);
    for (const s2 of [-1, 1]) add(hatchFrameV, whiteMat, x + sgn * 0.07, eave + 1.4, s2 * 0.82, ry);
    add(hatchFrameH, whiteMat, x + sgn * 0.07, eave + 2.3, 0, ry);
    add(hatchFrameH, whiteMat, x + sgn * 0.07, eave + 0.5, 0, ry);
  }
  add(beamGeo, darkMat, L / 2 + 0.9, eave + 2.75, 0, Math.PI / 2);

  // ventilation lantern on the ridge: boarded, with slats, under its own little tiled roof and a weather vane
  const lanternGeo = boarded(1.7, 1.5);
  const lanternY = ridgeY - 0.35;
  for (let k = 0; k < 4; k++) {
    const ry = (k * Math.PI) / 2;
    add(lanternGeo, boardMat, Math.sin(ry) * 0.85, lanternY, Math.cos(ry) * 0.85, ry);
    add(box(1.0, 0.7, 0.05), darkMat, Math.sin(ry) * 0.87, lanternY + 0.85, Math.cos(ry) * 0.87, ry);
  }
  const lanternCorner = box(0.16, 1.5, 0.16);
  for (const [cx, cz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) add(lanternCorner, whiteMat, cx * 0.85, lanternY + 0.75, cz * 0.85);
  const capGeo = own(new THREE.ConeGeometry(1.75, 1.3, 4));
  capGeo.rotateY(Math.PI / 4);
  add(capGeo, tileMat, 0, lanternY + 2.15, 0);
  add(own(new THREE.CylinderGeometry(0.035, 0.035, 1.5, 6)), ironMat, 0, lanternY + 3.5, 0);
  add(box(1.1, 0.05, 0.03), ironMat, 0, lanternY + 3.9, 0);
  add(box(0.3, 0.26, 0.03), ironMat, -0.5, lanternY + 3.9, 0);
  add(own(new THREE.SphereGeometry(0.09, 8, 6)), brassMat, 0, lanternY + 4.3, 0);

  // flagpole beside the yard, white with a brass knob
  const poleX = L / 2 + 4.5;
  const poleZ = D / 2 + 3.5;
  add(own(new THREE.CylinderGeometry(0.06, 0.1, 11.5, 8)), whiteMat, poleX, FOOT - 0.6 + 5.75, poleZ);
  add(own(new THREE.SphereGeometry(0.14, 10, 8)), brassMat, poleX, FOOT + 10.8, poleZ);
  mergeLandmarkParts(g, disposables);

  // the pennant: long and pointed, blue with a yellow band along it; it hangs out on a light wind
  const pen = new THREE.BufferGeometry();
  const P = 4.6;
  const ys = [0.3, 0.1, -0.1, -0.3];
  const blue = [0.0, 0.13, 0.4];
  const yellow = [0.9, 0.62, 0.02];
  const pp: number[] = [];
  const pc: number[] = [];
  const SEGS = 6;
  for (let b = 0; b < 3; b++) {
    const c = b === 1 ? yellow : blue;
    for (let k = 0; k < SEGS; k++) {
      const t0 = k / SEGS;
      const t1 = (k + 1) / SEGS;
      const sag = (t: number): number => -t * t * 1.1;
      const a0 = [t0 * P, ys[b] * (1 - t0) + sag(t0), 0];
      const b0 = [t0 * P, ys[b + 1] * (1 - t0) + sag(t0), 0];
      const a1 = [t1 * P, ys[b] * (1 - t1) + sag(t1), 0];
      const b1 = [t1 * P, ys[b + 1] * (1 - t1) + sag(t1), 0];
      pp.push(...a0, ...b0, ...a1, ...b0, ...b1, ...a1);
      for (let q = 0; q < 6; q++) pc.push(c[0], c[1], c[2]);
    }
  }
  pen.setAttribute("position", new THREE.Float32BufferAttribute(pp, 3));
  pen.setAttribute("color", new THREE.Float32BufferAttribute(pc, 3));
  pen.computeVertexNormals();
  own(pen);
  const pennant = new THREE.Mesh(pen, flagMat);
  pennant.position.set(poleX, FOOT + 10.2, poleZ);
  pennant.castShadow = true;
  g.add(pennant);
  return pennant;
}

// ---------------------------------------------------------------------------
// 1. Handcrafted Multi-Part AAA Signature Landmarks (All 7 Courses!)
// ---------------------------------------------------------------------------

export function buildAaaSignatureLandmark(
  parent: THREE.Group,
  field: CourseField,
  kind: SignatureLandmarkKind,
  disposables: { dispose(): void }[],
  updaters: ((t: number) => void)[],
  /** Built for the Realistic look: a landmark that has a true-to-life build is given it. */
  realisticLook = false,
): void {
  const gx = field.hole.greenPos[0];
  const gz = field.hole.greenPos[1];
  const side = field.hole.holeNumber % 2 === 0 ? 1 : -1;

  if (isGiantGardenLandmark(kind)) {
    buildGiantGardenLandmark(parent, field, kind, disposables, updaters);
    return;
  }
  if (kind === "castle") {
    // AAA Multi-Tower Medieval Stone Castle with stone masonry, battlements, gatehouse, lit windows & pennants
    const g = new THREE.Group();
    const lx = gx + side * 32;
    const lz = gz - 52;
    const ly = Math.max(field.sampleHeight(lx, lz), field.hole.greenElevation + 3.5);
    g.position.set(lx, ly - 1.2, lz);
    g.rotation.y = -side * 0.28;
    if (realisticLook) {
      const flags = buildRealisticCastle(g, disposables);
      parent.add(g);
      updaters.push((t) => {
        for (let i = 0; i < flags.length; i++) flags[i].rotation.y = 0.4 + Math.sin(t * 2.1 + i * 1.7) * 0.3 + Math.sin(t * 5.3 + i) * 0.08;
      });
      return;
    }

    const stoneTex = getStoneMasonryTexture();
    if (stoneTex) {
      stoneTex.repeat.set(3, 3);
    }
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0xe6ecf5,
      map: stoneTex ?? undefined,
      roughness: 0.78,
      metalness: 0.04,
    });
    const darkStoneMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      map: stoneTex ?? undefined,
      roughness: 0.85,
    });
    const roofMat = new THREE.MeshStandardMaterial({
      color: 0x1d4ed8,
      roughness: 0.36,
      metalness: 0.28,
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      metalness: 0.82,
      roughness: 0.18,
    });
    const windowMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.4,
      roughness: 0.2,
    });
    const bannerMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      roughness: 0.5,
      side: THREE.DoubleSide,
    });
    const gateMat = new THREE.MeshStandardMaterial({ color: 0x27201c, roughness: 0.9 });
    disposables.push(wallMat, darkStoneMat, roofMat, goldMat, windowMat, bannerMat, gateMat);

    // Stone foundation plinth so castle is always solidly grounded on hillside
    const plinthGeo = new THREE.BoxGeometry(24, 6, 18);
    const plinth = new THREE.Mesh(plinthGeo, darkStoneMat);
    plinth.position.y = 1.0;
    plinth.receiveShadow = true;
    g.add(plinth);
    disposables.push(plinthGeo);

    // Central great keep
    const keepGeo = new THREE.BoxGeometry(13, 14, 11);
    const keep = new THREE.Mesh(keepGeo, wallMat);
    keep.position.y = 10;
    keep.castShadow = true;
    g.add(keep);
    disposables.push(keepGeo);

    // Curtain walls with crenellated battlements
    const curtainGeo = new THREE.BoxGeometry(19, 8.5, 13);
    const curtain = new THREE.Mesh(curtainGeo, wallMat);
    curtain.position.y = 7.2;
    curtain.castShadow = true;
    g.add(curtain);
    disposables.push(curtainGeo);

    const merlonGeo = new THREE.BoxGeometry(1.4, 1.5, 1.4);
    disposables.push(merlonGeo);
    for (let mx = -8.4; mx <= 8.4; mx += 2.8) {
      const mFront = new THREE.Mesh(merlonGeo, darkStoneMat);
      mFront.position.set(mx, 12.1, 6.1);
      const mBack = new THREE.Mesh(merlonGeo, darkStoneMat);
      mBack.position.set(mx, 12.1, -6.1);
      g.add(mFront, mBack);
    }

    // Arched Gatehouse on front wall
    const gateGeo = new THREE.BoxGeometry(4.2, 5.4, 1.2);
    const gate = new THREE.Mesh(gateGeo, gateMat);
    gate.position.set(0, 6.2, 6.3);
    g.add(gate);
    disposables.push(gateGeo);

    // Warm lit arched windows on keep
    const winGeo = new THREE.BoxGeometry(1.3, 2.4, 0.4);
    disposables.push(winGeo);
    for (const wx of [-3.4, 0, 3.4]) {
      const win = new THREE.Mesh(winGeo, windowMat);
      win.position.set(wx, 14.2, 5.6);
      g.add(win);
    }

    // 5 Towers (4 corner + 1 towering central spire) with golden finials & waving pennants
    const towerGeo = new THREE.CylinderGeometry(2.3, 2.6, 17, 14);
    const spireGeo = new THREE.ConeGeometry(3.0, 8.5, 14);
    const finialGeo = new THREE.SphereGeometry(0.48, 10, 8);
    const pennantGeo = new THREE.PlaneGeometry(3.2, 1.0);
    disposables.push(towerGeo, spireGeo, finialGeo, pennantGeo);

    const pennants: THREE.Mesh[] = [];
    const towers: [number, number, number][] = [
      [-9.2, -6.2, 1.0],
      [9.2, -6.2, 1.0],
      [-9.2, 6.2, 0.96],
      [9.2, 6.2, 0.96],
      [0, -1.0, 1.42],
    ];
    for (const [tx, tz, sc] of towers) {
      const tMesh = new THREE.Mesh(towerGeo, wallMat);
      tMesh.position.set(tx, 3.5 + 8.5 * sc, tz);
      tMesh.scale.set(sc * 0.88, sc, sc * 0.88);
      tMesh.castShadow = true;

      const sMesh = new THREE.Mesh(spireGeo, roofMat);
      sMesh.position.set(tx, 3.5 + 17 * sc + 3.8 * sc, tz);
      sMesh.scale.setScalar(sc * 0.95);
      sMesh.castShadow = true;

      const fin = new THREE.Mesh(finialGeo, goldMat);
      fin.position.set(tx, 3.5 + 17 * sc + 8.2 * sc, tz);

      const pen = new THREE.Mesh(pennantGeo, bannerMat);
      pen.position.set(tx + 1.6, 3.5 + 17 * sc + 7.5 * sc, tz);
      pennants.push(pen);

      g.add(tMesh, sMesh, fin, pen);
    }
    parent.add(g);
    updaters.push((t) => {
      for (let i = 0; i < pennants.length; i++) {
        pennants[i].rotation.y = Math.sin(t * 3.2 + i) * 0.25;
      }
    });
    return;
  }

  if (kind === "windmill" && realisticLook) {
    // A tower mill as it stands in the field: whitewashed render, weathered and stained towards the
    // ground, on a fieldstone plinth; a tarred boat cap; a timber stage with a rail; and four
    // lattice sails without their cloth. (In the Realistic look the toy mill of the drawn looks,
    // with its brick lines, glowing window and plank sails, stood out of the picture.)
    const g = new THREE.Group();
    const lx = gx + side * 28;
    const lz = gz - 36;
    const ly = field.sampleHeight(lx, lz);
    g.position.set(lx, ly - 0.8, lz);
    g.rotation.y = -side * 0.42;

    const hash = (n: number): number => {
      const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
      return v - Math.floor(v);
    };
    // tower: a tapered drum with a slight batter, vertex-coloured (rain streaks, damp at the foot)
    const bodyGeo = new THREE.CylinderGeometry(2.35, 3.9, 13.2, 28, 14, true);
    {
      const pos = bodyGeo.attributes.position as THREE.BufferAttribute;
      const col = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i) / 13.2 + 0.5; // 0 at the foot, 1 under the cap
        const ang = Math.atan2(pos.getZ(i), pos.getX(i));
        const streak = hash(Math.round(ang * 9)) * 0.5 + hash(Math.round(ang * 23) + 7) * 0.5;
        const damp = Math.pow(1 - y, 3) * 0.3;
        const underCap = Math.pow(y, 6) * 0.12;
        const v = 0.6 - damp * 0.8 - underCap - streak * 0.08 * (0.4 + 0.6 * (1 - y));
        col[i * 3] = v;
        col[i * 3 + 1] = v * 0.985;
        col[i * 3 + 2] = v * (0.95 - damp * 0.25);
      }
      bodyGeo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    }
    const renderMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.93 });
    const plinthMat = new THREE.MeshStandardMaterial({ color: 0x77736a, roughness: 0.96 });
    const timberMat = new THREE.MeshStandardMaterial({ color: 0x4d3f31, roughness: 0.88 });
    const tarMat = new THREE.MeshStandardMaterial({ color: 0x2c2a27, roughness: 0.84 });
    const sailMat = new THREE.MeshStandardMaterial({ color: 0x6f6252, roughness: 0.86 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x1a2129, roughness: 0.18, metalness: 0.0 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xd9d6cd, roughness: 0.8 });
    const plinthGeo = new THREE.CylinderGeometry(4.0, 4.25, 1.5, 28);
    const deckGeo = new THREE.CylinderGeometry(5.1, 5.1, 0.22, 28);
    const postGeo = new THREE.BoxGeometry(0.1, 1.05, 0.1);
    const railGeo = new THREE.TorusGeometry(5.0, 0.05, 6, 40);
    const strutGeo = new THREE.BoxGeometry(0.14, 2.4, 0.14);
    // boat cap: a dome drawn out fore and aft, tarred
    const capGeo = new THREE.SphereGeometry(2.75, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.5);
    capGeo.scale(1, 0.95, 1.22);
    const capRimGeo = new THREE.CylinderGeometry(2.8, 2.6, 0.35, 24);
    const shaftGeo = new THREE.CylinderGeometry(0.22, 0.22, 1.6, 10);
    shaftGeo.rotateX(Math.PI / 2);
    const whipGeo = new THREE.BoxGeometry(0.2, 8.4, 0.16);
    const sailRailGeo = new THREE.BoxGeometry(0.07, 6.6, 0.07);
    const sailBarGeo = new THREE.BoxGeometry(1.75, 0.06, 0.06);
    const doorGeo = new THREE.BoxGeometry(1.25, 2.3, 0.16);
    const winGeo = new THREE.BoxGeometry(0.62, 0.86, 0.1);
    const winTrimGeo = new THREE.BoxGeometry(0.78, 1.02, 0.07);
    disposables.push(
      renderMat, plinthMat, timberMat, tarMat, sailMat, glassMat, trimMat,
      bodyGeo, plinthGeo, deckGeo, postGeo, railGeo, strutGeo, capGeo, capRimGeo, shaftGeo, whipGeo, sailRailGeo, sailBarGeo, doorGeo, winGeo, winTrimGeo,
    );
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, into: THREE.Object3D = g): THREE.Mesh => {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      into.add(mesh);
      return mesh;
    };
    add(plinthGeo, plinthMat, 0, 0.75, 0);
    add(bodyGeo, renderMat, 0, 8.1, 0);
    // stage with its rail, carried on raking struts
    const stageY = 4.6;
    add(deckGeo, timberMat, 0, stageY, 0);
    const rail = add(railGeo, timberMat, 0, stageY + 1.05, 0);
    rail.rotation.x = Math.PI / 2;
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      add(postGeo, timberMat, Math.cos(a) * 5.0, stageY + 0.55, Math.sin(a) * 5.0);
      if (i % 2 === 0) {
        const strut = add(strutGeo, timberMat, Math.cos(a) * 4.35, stageY - 1.0, Math.sin(a) * 4.35);
        strut.rotation.y = -a;
        strut.rotation.z = -0.62;
      }
    }
    // the tower's radius at a height above the group's origin
    const radiusAt = (y: number): number => 3.9 + (2.35 - 3.9) * Math.min(1, Math.max(0, (y - 1.5) / 13.2));
    const onWall = (geo: THREE.BufferGeometry, mat: THREE.Material, a: number, y: number, out: number): void => {
      const r = radiusAt(y) + out;
      const mesh = add(geo, mat, Math.sin(a) * r, y, Math.cos(a) * r);
      mesh.rotation.order = "YXZ";
      mesh.rotation.y = a;
      mesh.rotation.x = -0.117; // the wall's batter
    };
    onWall(doorGeo, timberMat, 1.25, 2.6, -0.02);
    for (const [a, y] of [[0.5, 7.4], [-2.1, 7.0], [2.4, 10.6], [-0.7, 11.0]] as const) {
      onWall(winTrimGeo, trimMat, a, y, -0.01);
      onWall(winGeo, glassMat, a, y, 0.02);
    }
    add(capRimGeo, tarMat, 0, 14.75, 0);
    add(capGeo, tarMat, 0, 14.9, 0);

    const rotor = new THREE.Group();
    rotor.position.set(0, 15.5, 3.0);
    add(shaftGeo, timberMat, 0, 0, -0.6, rotor);
    for (let i = 0; i < 4; i++) {
      const arm = new THREE.Group();
      arm.rotation.z = (i * Math.PI) / 2;
      add(whipGeo, timberMat, 0, 4.2, 0, arm);
      // the sail frame trails the whip: two rails and its bars
      add(sailRailGeo, sailMat, 0.9, 4.9, 0.02, arm);
      add(sailRailGeo, sailMat, 1.75, 4.9, 0.02, arm);
      for (let k = 0; k < 11; k++) add(sailBarGeo, sailMat, 0.88, 1.75 + k * 0.63, 0.02, arm);
      rotor.add(arm);
    }
    mergeLandmarkParts(rotor, disposables);
    mergeLandmarkParts(g, disposables);
    g.add(rotor);
    parent.add(g);
    updaters.push((t) => {
      rotor.rotation.z = t * 0.34;
    });
    return;
  }

  if (kind === "windmill") {
    const g = new THREE.Group();
    const lx = gx + side * 28;
    const lz = gz - 36;
    const ly = field.sampleHeight(lx, lz);
    g.position.set(lx, ly - 0.8, lz);
    g.rotation.y = -side * 0.42;

    const stoneTex = getStoneMasonryTexture();
    const stoneMat = new THREE.MeshStandardMaterial({
      color: 0xe7e5e4,
      map: stoneTex ?? undefined,
      roughness: 0.82,
    });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x7c4a26, roughness: 0.76 });
    const sailMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.6, side: THREE.DoubleSide });
    const winMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 1.2 });
    const bodyGeo = new THREE.CylinderGeometry(2.4, 4.0, 14, 14);
    const deckGeo = new THREE.CylinderGeometry(4.4, 4.4, 0.5, 14);
    const capGeo = new THREE.ConeGeometry(3.2, 3.8, 14);
    const sparGeo = new THREE.BoxGeometry(0.28, 8.2, 0.28);
    const bladeGeo = new THREE.BoxGeometry(1.4, 6.8, 0.12);
    const winGeo = new THREE.BoxGeometry(1.1, 1.5, 0.3);
    disposables.push(stoneMat, woodMat, sailMat, winMat, bodyGeo, deckGeo, capGeo, sparGeo, bladeGeo, winGeo);

    const body = new THREE.Mesh(bodyGeo, stoneMat);
    body.position.y = 7;
    body.castShadow = true;
    const deck = new THREE.Mesh(deckGeo, woodMat);
    deck.position.y = 4.5;
    const cap = new THREE.Mesh(capGeo, woodMat);
    cap.position.y = 15.8;
    const win = new THREE.Mesh(winGeo, winMat);
    win.position.set(0, 7.6, 3.2);

    const rotor = new THREE.Group();
    rotor.position.set(0, 12.2, 2.8);
    for (let i = 0; i < 4; i++) {
      const ang = (i * Math.PI) / 2;
      const arm = new THREE.Group();
      arm.rotation.z = ang;
      const spar = new THREE.Mesh(sparGeo, woodMat);
      spar.position.y = 4.1;
      const sail = new THREE.Mesh(bladeGeo, sailMat);
      sail.position.set(0.75, 4.6, 0.08);
      arm.add(spar, sail);
      rotor.add(arm);
    }
    g.add(body, deck, cap, win, rotor);
    parent.add(g);
    updaters.push((t) => {
      rotor.rotation.z = t * 0.55;
    });
    return;
  }

  if (kind === "volcano" || kind === "waterfall") {
    // Dramatic Craggy Dark-Basalt Volcanic Caldera with Glowing Magma Veins & Volumetric Smoke Plumes
    const g = new THREE.Group();
    const lx = gx + side * 40;
    const lz = gz - 74;
    g.position.set(lx, field.hole.greenElevation - 3.5, lz);
    if (realisticLook) {
      // (it stands on the ground it rises from, not at the level of the green)
      g.position.y = Math.min(g.position.y, field.sampleHeight(lx, lz + 30) - 1);
      const move = buildRealisticVolcano(g, disposables, side, kind === "waterfall");
      parent.add(g);
      updaters.push(move);
      return;
    }

    const basaltTex = getVolcanicBasaltTexture();
    if (basaltTex) basaltTex.repeat.set(3, 2);
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: basaltTex ?? undefined,
      roughness: 0.92,
    });
    const lavaMat = new THREE.MeshStandardMaterial({
      color: 0xff6a00,
      emissive: 0xff4500,
      emissiveIntensity: 2.2,
      roughness: 0.3,
    });
    const peakGeo = new THREE.CylinderGeometry(9.2, 42, 48, 22, 6);
    const vp = peakGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < vp.count; i++) {
      const vx = vp.getX(i);
      const vy = vp.getY(i);
      const vz = vp.getZ(i);
      const ang = Math.atan2(vz, vx);
      const ridge = 1 + 0.16 * Math.sin(ang * 5) + 0.09 * Math.cos(ang * 9 + vy * 0.18);
      vp.setXYZ(i, vx * ridge, vy, vz * ridge);
    }
    peakGeo.computeVertexNormals();
    const calderaGeo = new THREE.CircleGeometry(8.8, 18);
    calderaGeo.rotateX(-Math.PI / 2);
    const puffGeo = new THREE.IcosahedronGeometry(4.6, 1);
    const puffMat = new THREE.MeshStandardMaterial({
      color: 0xdbe4ee,
      transparent: true,
      opacity: 0.44,
      roughness: 1.0,
    });
    disposables.push(rockMat, lavaMat, peakGeo, calderaGeo, puffGeo, puffMat);

    const peak = new THREE.Mesh(peakGeo, rockMat);
    peak.position.y = 23;
    const caldera = new THREE.Mesh(calderaGeo, lavaMat);
    caldera.position.y = 46.5;
    g.add(peak, caldera);

    // Secondary jagged basalt crag beside volcano
    const cragGeo = new THREE.ConeGeometry(16, 26, 7);
    const crag = new THREE.Mesh(cragGeo, rockMat);
    crag.position.set(-side * 24, 12, 10);
    g.add(crag);
    disposables.push(cragGeo);

    // Rising animated volcanic smoke plumes
    const puffs: THREE.Mesh[] = [];
    for (let i = 0; i < 6; i++) {
      const pf = new THREE.Mesh(puffGeo, puffMat);
      pf.position.set((i - 2.5) * 1.4, 48 + i * 5.2, (i % 2) * 1.6);
      pf.scale.setScalar(0.75 + i * 0.24);
      g.add(pf);
      puffs.push(pf);
    }

    // Optional sparkling waterfall cascade on the flank for "waterfall" holes
    if (kind === "waterfall") {
      const wfGeo = new THREE.PlaneGeometry(7.5, 28);
      const wfMat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0ea5e9,
        emissiveIntensity: 0.45,
        transparent: true,
        opacity: 0.85,
        roughness: 0.15,
        side: THREE.DoubleSide,
      });
      const wf = new THREE.Mesh(wfGeo, wfMat);
      wf.position.set(-side * 12, 14, 24);
      wf.rotation.x = -0.32;
      g.add(wf);
      disposables.push(wfGeo, wfMat);
    }

    parent.add(g);
    updaters.push((t) => {
      for (let i = 0; i < puffs.length; i++) {
        const phase = (t * 0.26 + i * 0.18) % 1;
        puffs[i].position.y = 48 + phase * 26;
        puffs[i].position.x = Math.sin(t * 0.6 + i) * 3.2 + phase * 6;
        puffs[i].scale.setScalar(0.65 + phase * 1.35);
      }
    });
    return;
  }

  if (kind === "galleon") {
    // Detailed Multi-Deck Wooden Pirate Galleon with Captain's Cabin, Lanterns, 3 Masts & Striped Sails
    const g = new THREE.Group();
    const lz = gz - 34;
    // She lies at anchor off the shore, in water deep enough to float her (the place given above
    // is dry land on every hole of the course: only the tops of her sails stood out of a hill).
    // In both looks: the ground is the same under them.
    let off = 42;
    while (off < 260 && field.sampleHeight(gx + side * off, lz) > field.waterLevel - 4.2) off += 6;
    const ax = gx + side * (off + 22);
    g.position.set(ax, field.waterLevel + 0.1, lz);
    g.rotation.y = side > 0 ? -0.78 : 0.78;
    if (realisticLook) {
      g.position.set(ax, field.waterLevel, lz);
      const flag = buildRealisticGalleon(g, disposables);
      parent.add(g);
      updaters.push((t) => {
        g.rotation.z = Math.sin(t * 0.55) * 0.022;
        g.rotation.x = Math.sin(t * 0.4 + 1) * 0.012;
        g.position.y = field.waterLevel + Math.sin(t * 0.7) * 0.12;
        flag.rotation.y = -1.3 + Math.sin(t * 2.4) * 0.25;
      });
      return;
    }

    const hullMat = new THREE.MeshStandardMaterial({ color: 0x5c361c, roughness: 0.8 });
    const deckMat = new THREE.MeshStandardMaterial({ color: 0x8f5b34, roughness: 0.76 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.75, roughness: 0.24 });
    const lanternMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.8,
    });
    const sailTex = getPirateSailTexture();
    const sailMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: sailTex ?? undefined,
      roughness: 0.65,
      side: THREE.DoubleSide,
    });
    const hullGeo = new THREE.BoxGeometry(7.2, 4.4, 21);
    const sternGeo = new THREE.BoxGeometry(6.8, 4.8, 6.2);
    const bowGeo = new THREE.ConeGeometry(3.5, 6.5, 4);
    bowGeo.rotateX(-Math.PI / 2);
    const bowspritGeo = new THREE.CylinderGeometry(0.18, 0.34, 9.5, 8);
    bowspritGeo.rotateX(Math.PI * 0.38);
    const mastGeo = new THREE.CylinderGeometry(0.28, 0.42, 20, 10);
    const yardGeo = new THREE.CylinderGeometry(0.14, 0.14, 9.6, 8);
    yardGeo.rotateZ(Math.PI / 2);
    const sailGeo = new THREE.PlaneGeometry(8.2, 6.2, 8, 6);
    const sp = sailGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < sp.count; i++) {
      const sy = sp.getY(i);
      const sx = sp.getX(i);
      sp.setZ(i, Math.cos((sy / 6.2) * Math.PI) * Math.cos((sx / 8.2) * Math.PI) * 1.45);
    }
    sailGeo.computeVertexNormals();
    const winGeo = new THREE.BoxGeometry(1.1, 1.4, 0.3);
    disposables.push(hullMat, deckMat, trimMat, lanternMat, sailMat, hullGeo, sternGeo, bowGeo, bowspritGeo, mastGeo, yardGeo, sailGeo, winGeo);

    const hull = new THREE.Mesh(hullGeo, hullMat);
    hull.position.y = 1.9;
    hull.castShadow = true;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.4, 19.6), deckMat);
    deck.position.y = 4.2;
    const stern = new THREE.Mesh(sternGeo, hullMat);
    stern.position.set(0, 5.8, 7.2);
    const bow = new THREE.Mesh(bowGeo, hullMat);
    bow.position.set(0, 2.2, -12.6);
    const bowsprit = new THREE.Mesh(bowspritGeo, hullMat);
    bowsprit.position.set(0, 5.4, -14.2);
    const trim = new THREE.Mesh(new THREE.BoxGeometry(7.5, 0.5, 21.3), trimMat);
    trim.position.y = 4.1;
    disposables.push(deck.geometry, trim.geometry);
    g.add(hull, deck, stern, bow, bowsprit, trim);

    // Glowing stern captain's cabin windows
    for (const wx of [-1.8, 0, 1.8]) {
      const w = new THREE.Mesh(winGeo, lanternMat);
      w.position.set(wx, 6.2, 10.4);
      g.add(w);
    }

    for (const mz of [-5.2, 1.2, 6.6]) {
      const mast = new THREE.Mesh(mastGeo, hullMat);
      mast.position.set(0, 11.8, mz);
      const yard1 = new THREE.Mesh(yardGeo, hullMat);
      yard1.position.set(0, 14.5, mz - 0.3);
      const sail = new THREE.Mesh(sailGeo, sailMat);
      sail.position.set(0, 11.5, mz - 0.5);
      const sailTop = new THREE.Mesh(sailGeo, sailMat);
      sailTop.scale.setScalar(0.68);
      sailTop.position.set(0, 17.0, mz - 0.4);
      g.add(mast, yard1, sail, sailTop);
    }
    parent.add(g);
    updaters.push((t) => {
      g.rotation.z = Math.sin(t * 0.9) * 0.04;
      g.position.y = field.waterLevel + 0.1 + Math.sin(t * 1.2) * 0.22;
    });
    return;
  }

  // (in the Realistic look the island's light is the headland light built further down, on its rock)
  if (kind === "lighthouse" && !realisticLook) {
    const g = new THREE.Group();
    const lx = gx + side * 36;
    const lz = gz - 44;
    const ly = Math.max(field.sampleHeight(lx, lz), field.waterLevel + 1.5);
    g.position.set(lx, ly - 0.8, lz);

    const stoneTex = getStoneMasonryTexture();
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, map: stoneTex ?? undefined, roughness: 0.65 });
    const redMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.5 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.6 });
    const lanternMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xfacc15,
      emissiveIntensity: 2.5,
    });
    const baseGeo = new THREE.CylinderGeometry(2.2, 3.6, 18, 16);
    const band1Geo = new THREE.CylinderGeometry(2.65, 2.95, 3.6, 16);
    const band2Geo = new THREE.CylinderGeometry(3.05, 3.35, 3.6, 16);
    const galleryGeo = new THREE.CylinderGeometry(3.1, 2.6, 0.8, 16);
    const lanternGeo = new THREE.CylinderGeometry(1.7, 1.7, 3.0, 14);
    const capGeo = new THREE.ConeGeometry(2.5, 2.8, 14);
    const beamGeo = new THREE.ConeGeometry(3.2, 24, 14, 1, true);
    beamGeo.rotateZ(Math.PI / 2);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.18,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    disposables.push(whiteMat, redMat, darkMat, lanternMat, baseGeo, band1Geo, band2Geo, galleryGeo, lanternGeo, capGeo, beamGeo, beamMat);

    const base = new THREE.Mesh(baseGeo, whiteMat);
    base.position.y = 9;
    base.castShadow = true;
    const band1 = new THREE.Mesh(band1Geo, redMat);
    band1.position.y = 12.2;
    const band2 = new THREE.Mesh(band2Geo, redMat);
    band2.position.y = 5.4;
    const gallery = new THREE.Mesh(galleryGeo, darkMat);
    gallery.position.y = 18.2;
    const lantern = new THREE.Mesh(lanternGeo, lanternMat);
    lantern.position.y = 20.1;
    const cap = new THREE.Mesh(capGeo, redMat);
    cap.position.y = 22.8;
    const beamPivot = new THREE.Group();
    beamPivot.position.y = 20.1;
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.x = 12;
    beamPivot.add(beam);

    g.add(base, band1, band2, gallery, lantern, cap, beamPivot);
    parent.add(g);
    updaters.push((t) => {
      beamPivot.rotation.y = t * 0.65;
    });
    return;
  }

  if (kind === "saturn-dome") {
    // High-Detail Banded Saturn with Translucent Multi-Ring System + Ribbed Sci-Fi Lunar Geodesic Dome
    const planetG = new THREE.Group();
    planetG.position.set(gx + side * 62, 56, gz - 135);
    planetG.rotation.z = 0.36;

    const satTex = getSaturnSurfaceTexture();
    const ringTex = getSaturnRingTexture();
    const pGeo = new THREE.SphereGeometry(24, 32, 24);
    const pMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: satTex ?? undefined,
      emissive: 0x3b2614,
      emissiveIntensity: 0.35,
      roughness: 0.68,
    });
    const rGeo = new THREE.RingGeometry(29, 52, 64);
    // Remap ring UVs radially so getSaturnRingTexture creates concentric bands + Cassini division!
    const rPos = rGeo.attributes.position as THREE.BufferAttribute;
    const rUv = rGeo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < rPos.count; i++) {
      const rx = rPos.getX(i);
      const ry = rPos.getY(i);
      const dist = Math.hypot(rx, ry);
      const u = (dist - 29) / (52 - 29);
      rUv.setXY(i, u, 0.5);
    }
    rGeo.rotateX(Math.PI * 0.43);
    const rMat = new THREE.MeshBasicMaterial({
      color: 0xfff3d8,
      map: ringTex ?? undefined,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    disposables.push(pGeo, pMat, rGeo, rMat);
    const planet = new THREE.Mesh(pGeo, pMat);
    const rings = new THREE.Mesh(rGeo, rMat);
    planetG.add(planet, rings);
    parent.add(planetG);

    // Sci-Fi Geodesic Lunar Bio-Dome with metallic ribs & twin solar wings
    const domeG = new THREE.Group();
    const dx = gx - side * 30;
    const dz = gz - 36;
    const dy = field.sampleHeight(dx, dz);
    domeG.position.set(dx, dy - 0.5, dz);
    if (realisticLook) {
      buildRealisticMoonBase(domeG, disposables);
      parent.add(domeG);
      updaters.push((t) => {
        planet.rotation.y = t * 0.04;
      });
      return;
    }

    const baseGeo = new THREE.CylinderGeometry(10.5, 11.5, 2.2, 16);
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.72, roughness: 0.32 });
    const glassGeo = new THREE.SphereGeometry(9.6, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.5);
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.42,
      roughness: 0.14,
      metalness: 0.35,
      transparent: true,
      opacity: 0.72,
    });
    const ribGeo = new THREE.TorusGeometry(9.7, 0.28, 8, 28, Math.PI);
    const ribMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.85, roughness: 0.25 });
    const solarGeo = new THREE.BoxGeometry(10.5, 0.25, 3.6);
    const solarMat = new THREE.MeshStandardMaterial({
      color: 0x1e3a8a,
      emissive: 0x1d4ed8,
      emissiveIntensity: 0.35,
      metalness: 0.7,
      roughness: 0.2,
    });
    disposables.push(baseGeo, baseMat, glassGeo, glassMat, ribGeo, ribMat, solarGeo, solarMat);

    const baseM = new THREE.Mesh(baseGeo, baseMat);
    baseM.position.y = 1.1;
    const glassM = new THREE.Mesh(glassGeo, glassMat);
    glassM.position.y = 2.0;
    domeG.add(baseM, glassM);
    for (let i = 0; i < 4; i++) {
      const rib = new THREE.Mesh(ribGeo, ribMat);
      rib.position.y = 2.0;
      rib.rotation.y = (i * Math.PI) / 4;
      domeG.add(rib);
    }
    for (const sSide of [-1, 1]) {
      const wing = new THREE.Mesh(solarGeo, solarMat);
      wing.position.set(sSide * 15.5, 4.2, 0);
      wing.rotation.z = sSide * 0.18;
      domeG.add(wing);
    }
    parent.add(domeG);
    updaters.push((t) => {
      planet.rotation.y = t * 0.04;
    });
    return;
  }

  if (kind === "cream-peaks") {
    // Fairytale Gingerbread & Frosted Sugar Chateau + Shaded Alpine Cream Peaks & Giant Lollipops
    const g = new THREE.Group();
    const lx = gx + side * 30;
    const lz = gz - 50;
    const ly = Math.max(field.sampleHeight(lx, lz), field.hole.greenElevation + 2.5);
    g.position.set(lx, ly - 1.0, lz);
    g.rotation.y = -side * 0.24;
    if (realisticLook) {
      buildRealisticGingerbread(g, disposables);
      parent.add(g);
      return;
    }

    const gbTex = getCandyGingerbreadTexture();
    if (gbTex) gbTex.repeat.set(3, 2);
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: gbTex ?? undefined,
      roughness: 0.68,
    });
    const frostMat = new THREE.MeshStandardMaterial({ color: 0xfff5fa, roughness: 0.35 });
    const pinkRoofMat = new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.38 });
    const mintMat = new THREE.MeshStandardMaterial({ color: 0x34d399, roughness: 0.35 });
    const winMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfbbf24, emissiveIntensity: 1.3 });
    disposables.push(wallMat, frostMat, pinkRoofMat, mintMat, winMat);

    // Gingerbread chateau main hall
    const hallGeo = new THREE.BoxGeometry(15, 10, 11);
    const hall = new THREE.Mesh(hallGeo, wallMat);
    hall.position.y = 5.5;
    hall.castShadow = true;
    const roofGeo = new THREE.ConeGeometry(11.5, 6.8, 4);
    roofGeo.rotateY(Math.PI / 4);
    const roof = new THREE.Mesh(roofGeo, pinkRoofMat);
    roof.position.y = 13.8;
    const frostTrimGeo = new THREE.BoxGeometry(15.8, 1.1, 11.8);
    const frostTrim = new THREE.Mesh(frostTrimGeo, frostMat);
    frostTrim.position.y = 10.6;
    disposables.push(hallGeo, roofGeo, frostTrimGeo);
    g.add(hall, roof, frostTrim);

    // Twin sugar towers with mint frosted spires
    const tGeo = new THREE.CylinderGeometry(2.4, 2.7, 13, 12);
    const sGeo = new THREE.ConeGeometry(3.2, 6.5, 12);
    disposables.push(tGeo, sGeo);
    for (const tx of [-8.8, 8.8]) {
      const tw = new THREE.Mesh(tGeo, wallMat);
      tw.position.set(tx, 6.5, 3.2);
      const sp = new THREE.Mesh(sGeo, mintMat);
      sp.position.set(tx, 16.0, 3.2);
      g.add(tw, sp);
    }

    // Glowing candy windows
    const wGeo = new THREE.BoxGeometry(1.6, 2.2, 0.3);
    disposables.push(wGeo);
    for (const wx of [-4, 0, 4]) {
      const w = new THREE.Mesh(wGeo, winMat);
      w.position.set(wx, 6.2, 5.6);
      g.add(w);
    }

    // Giant colorful swirled lollipops framing the chateau
    const stickGeo = new THREE.CylinderGeometry(0.24, 0.24, 9, 8);
    const popGeo = new THREE.CylinderGeometry(2.6, 2.6, 0.65, 20);
    popGeo.rotateX(Math.PI / 2);
    disposables.push(stickGeo, popGeo);
    const popColors = [0xf43f5e, 0x38bdf8, 0xa855f7, 0xfacc15];
    for (let i = 0; i < 4; i++) {
      const px = (i - 1.5) * 9.5;
      const pz = 9.5 + (i % 2) * 3;
      const stick = new THREE.Mesh(stickGeo, frostMat);
      stick.position.set(px, 4.5, pz);
      const pMat = new THREE.MeshStandardMaterial({ color: popColors[i], roughness: 0.25 });
      disposables.push(pMat);
      const pop = new THREE.Mesh(popGeo, pMat);
      pop.position.set(px, 9.6, pz);
      g.add(stick, pop);
    }
    parent.add(g);
    return;
  }

  if (kind === "voxel-village") {
    // Authentic Handcrafted Minecraft Village House + Stone Watchtower with Pixel-Crisp Block Textures!
    const g = new THREE.Group();
    const lx = gx + side * 28;
    const lz = gz - 42;
    const ly = Math.max(field.sampleHeight(lx, lz), field.hole.greenElevation + 1.5);
    g.position.set(lx, ly - 0.5, lz);
    g.rotation.y = -side * 0.35;

    const cobbleMat = new THREE.MeshStandardMaterial({ map: getVoxelBlockTexture("cobblestone") ?? undefined, roughness: 0.9 });
    const plankMat = new THREE.MeshStandardMaterial({ map: getVoxelBlockTexture("oak-planks") ?? undefined, roughness: 0.82 });
    const logMat = new THREE.MeshStandardMaterial({ map: getVoxelBlockTexture("oak-log") ?? undefined, roughness: 0.86 });
    const brickMat = new THREE.MeshStandardMaterial({ map: getVoxelBlockTexture("stone-bricks") ?? undefined, roughness: 0.85 });
    const glowMat = new THREE.MeshStandardMaterial({
      map: getVoxelBlockTexture("glowstone") ?? undefined,
      emissive: 0xfacc15,
      emissiveIntensity: 1.35,
      roughness: 0.3,
    });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x6b4423, map: getVoxelBlockTexture("oak-planks") ?? undefined, roughness: 0.84 });
    disposables.push(cobbleMat, plankMat, logMat, brickMat, glowMat, roofMat);

    // Village House (Cobblestone base + Oak plank walls + Corner oak logs + Stepped voxel roof)
    const baseGeo = new THREE.BoxGeometry(11, 2.5, 9);
    const wallsGeo = new THREE.BoxGeometry(10.6, 5.5, 8.6);
    const pillarGeo = new THREE.BoxGeometry(1.3, 8.2, 1.3);
    const winGeo = new THREE.BoxGeometry(2.0, 2.0, 0.3);
    disposables.push(baseGeo, wallsGeo, pillarGeo, winGeo);

    const base = new THREE.Mesh(baseGeo, cobbleMat);
    base.position.y = 1.25;
    base.castShadow = true;
    const walls = new THREE.Mesh(wallsGeo, plankMat);
    walls.position.y = 5.25;
    walls.castShadow = true;
    g.add(base, walls);

    for (const [px, pz] of [[-5.1, -4.1], [5.1, -4.1], [-5.1, 4.1], [5.1, 4.1]]) {
      const p = new THREE.Mesh(pillarGeo, logMat);
      p.position.set(px, 4.1, pz);
      g.add(p);
    }
    // Stepped Minecraft pitched roof
    for (let step = 0; step < 4; step++) {
      const rGeo = new THREE.BoxGeometry(12.2 - step * 2.2, 1.2, 10.2 - step * 0.4);
      disposables.push(rGeo);
      const rMesh = new THREE.Mesh(rGeo, roofMat);
      rMesh.position.y = 8.4 + step * 1.15;
      rMesh.castShadow = true;
      g.add(rMesh);
    }
    // Glowing torchlight windows
    for (const wx of [-2.4, 2.4]) {
      const w = new THREE.Mesh(winGeo, glowMat);
      w.position.set(wx, 5.4, 4.35);
      g.add(w);
    }

    // Companion Stone-Brick Watchtower with Battlements & Glowstone Beacon
    const twGeo = new THREE.BoxGeometry(5.6, 15, 5.6);
    const twTopGeo = new THREE.BoxGeometry(6.8, 1.8, 6.8);
    const lanternGeo = new THREE.BoxGeometry(1.6, 1.6, 1.6);
    disposables.push(twGeo, twTopGeo, lanternGeo);
    const tw = new THREE.Mesh(twGeo, brickMat);
    tw.position.set(-side * 10.5, 7.5, -3.5);
    tw.castShadow = true;
    const twTop = new THREE.Mesh(twTopGeo, cobbleMat);
    twTop.position.set(-side * 10.5, 15.6, -3.5);
    const twLantern = new THREE.Mesh(lanternGeo, glowMat);
    twLantern.position.set(-side * 10.5, 17.5, -3.5);
    g.add(tw, twTop, twLantern);

    parent.add(g);
    return;
  }

  if (kind === "nether-portal") {
    // Iconic Giant Glowing Obsidian Nether Portal with Swirling Magenta Vortex + Glowstone Pillars
    const g = new THREE.Group();
    const lx = gx + side * 26;
    const lz = gz - 38;
    const ly = Math.max(field.sampleHeight(lx, lz), field.hole.greenElevation + 1.0);
    g.position.set(lx, ly - 0.5, lz);
    g.rotation.y = -side * 0.35;

    const obsMat = new THREE.MeshStandardMaterial({
      map: getVoxelBlockTexture("obsidian") ?? undefined,
      roughness: 0.45,
      metalness: 0.25,
    });
    const glowMat = new THREE.MeshStandardMaterial({
      map: getVoxelBlockTexture("glowstone") ?? undefined,
      emissive: 0xfacc15,
      emissiveIntensity: 1.6,
    });
    const portalMat = new THREE.MeshStandardMaterial({
      color: 0xc026d3,
      emissive: 0xa855f7,
      emissiveIntensity: 2.1,
      transparent: true,
      opacity: 0.86,
      side: THREE.DoubleSide,
    });
    const blockGeo = new THREE.BoxGeometry(2.2, 2.2, 2.2);
    const vortexGeo = new THREE.PlaneGeometry(6.8, 11.2);
    disposables.push(obsMat, glowMat, portalMat, blockGeo, vortexGeo);

    // Build authentic 5x7 obsidian block frame
    for (let x = -2; x <= 2; x++) {
      for (let y = 0; y <= 6; y++) {
        if (x === -2 || x === 2 || y === 0 || y === 6) {
          const b = new THREE.Mesh(blockGeo, obsMat);
          b.position.set(x * 2.2, 1.1 + y * 2.2, 0);
          b.castShadow = true;
          g.add(b);
        }
      }
    }
    const vortex = new THREE.Mesh(vortexGeo, portalMat);
    vortex.position.set(0, 7.7, 0);
    g.add(vortex);

    // Flanking glowstone torches
    for (const sx of [-7.5, 7.5]) {
      const post = new THREE.Mesh(blockGeo, obsMat);
      post.position.set(sx, 1.1, 2.0);
      const lamp = new THREE.Mesh(blockGeo, glowMat);
      lamp.position.set(sx, 3.3, 2.0);
      g.add(post, lamp);
    }

    parent.add(g);
    updaters.push((t) => {
      portalMat.emissiveIntensity = 1.7 + Math.sin(t * 3.8) * 0.55;
    });
    return;
  }

  if (kind === "crazy-dave-house") {
    // Crazy Dave's Sunny Suburban House with Front Porch, White Picket Fence & Turquoise Van!
    const g = new THREE.Group();
    const lx = gx + side * 30;
    const lz = gz - 44;
    const ly = Math.max(field.sampleHeight(lx, lz), field.hole.greenElevation + 1.0);
    g.position.set(lx, ly - 0.5, lz);
    g.rotation.y = -side * 0.34;
    if (realisticLook) {
      // (the van stands on the ground where it is parked, which is not the level of the house)
      const cosR = Math.cos(g.rotation.y);
      const sinR = Math.sin(g.rotation.y);
      buildRealisticHouse(g, disposables, side, (x, z) => field.sampleHeight(lx + x * cosR + z * sinR, lz - x * sinR + z * cosR) - g.position.y);
      parent.add(g);
      return;
    }

    const sidingMat = new THREE.MeshStandardMaterial({ color: 0xfefce8, roughness: 0.72 });
    const brickMat = new THREE.MeshStandardMaterial({ map: getSuburbanBrickTexture() ?? undefined, roughness: 0.85 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.65 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 });
    const winMat = new THREE.MeshStandardMaterial({ color: 0xbae6fd, emissive: 0x38bdf8, emissiveIntensity: 0.45, roughness: 0.18 });
    const vanMat = new THREE.MeshStandardMaterial({ color: 0x14b8a6, roughness: 0.35, metalness: 0.28 });
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.9 });
    disposables.push(sidingMat, brickMat, roofMat, trimMat, winMat, vanMat, tireMat);

    // Main suburban house
    const houseGeo = new THREE.BoxGeometry(15, 9.5, 11);
    const house = new THREE.Mesh(houseGeo, sidingMat);
    house.position.y = 5.2;
    house.castShadow = true;
    const roofGeo = new THREE.ConeGeometry(12.2, 6.2, 4);
    roofGeo.rotateY(Math.PI / 4);
    const roof = new THREE.Mesh(roofGeo, roofMat);
    roof.position.y = 13.0;
    const chimneyGeo = new THREE.BoxGeometry(2.2, 5.5, 2.2);
    const chimney = new THREE.Mesh(chimneyGeo, brickMat);
    chimney.position.set(4.5, 13.2, -2.0);
    const porchGeo = new THREE.BoxGeometry(11, 0.7, 3.6);
    const porch = new THREE.Mesh(porchGeo, trimMat);
    porch.position.set(0, 0.7, 7.0);
    const wGeo = new THREE.BoxGeometry(2.4, 2.4, 0.3);
    disposables.push(houseGeo, roofGeo, chimneyGeo, porchGeo, wGeo);
    g.add(house, roof, chimney, porch);

    for (const wx of [-4.2, 0, 4.2]) {
      const w = new THREE.Mesh(wGeo, winMat);
      w.position.set(wx, 6.0, 5.6);
      g.add(w);
    }

    // Crazy Dave's Turquoise RV / Van parked out front!
    const vanBodyGeo = new THREE.BoxGeometry(6.8, 3.4, 3.2);
    const vanRoofGeo = new THREE.BoxGeometry(5.8, 0.6, 2.9);
    const wheelGeo = new THREE.CylinderGeometry(0.68, 0.68, 0.5, 12);
    wheelGeo.rotateX(Math.PI / 2);
    disposables.push(vanBodyGeo, vanRoofGeo, wheelGeo);
    const vanG = new THREE.Group();
    vanG.position.set(-side * 10.5, 0, 6.5);
    vanG.rotation.y = 0.25;
    const vanBody = new THREE.Mesh(vanBodyGeo, vanMat);
    vanBody.position.y = 2.3;
    vanBody.castShadow = true;
    const vanRoof = new THREE.Mesh(vanRoofGeo, trimMat);
    vanRoof.position.y = 4.2;
    vanG.add(vanBody, vanRoof);
    for (const [wx, wz] of [[-2.1, 1.5], [2.1, 1.5], [-2.1, -1.5], [2.1, -1.5]]) {
      const wh = new THREE.Mesh(wheelGeo, tireMat);
      wh.position.set(wx, 0.68, wz);
      vanG.add(wh);
    }
    g.add(vanG);
    parent.add(g);
    return;
  }


  if (kind === "swedish-stable") {
    // Classic Swedish Faluröd Timber Stable with White Corner Trim, Cupola, Paddock & Fluttering Pennants!
    const g = new THREE.Group();
    const lx = gx + side * 30;
    const lz = gz - 46;
    const ly = Math.max(field.sampleHeight(lx, lz), field.hole.greenElevation + 1.0);
    g.position.set(lx, ly - 0.8, lz);
    g.rotation.y = -side * 0.3;
    if (realisticLook) {
      const pennant = buildRealisticStable(g, disposables);
      parent.add(g);
      updaters.push((t) => {
        pennant.rotation.y = 0.5 + Math.sin(t * 0.9) * 0.22 + Math.sin(t * 2.3) * 0.07;
      });
      return;
    }

    const faluMat = new THREE.MeshStandardMaterial({ color: 0x9b2226, roughness: 0.78 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.55 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.65 });
    const doorMat = new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.85 });
    const winMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfbbf24, emissiveIntensity: 1.1 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.8, roughness: 0.2 });
    const blueMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.5, side: THREE.DoubleSide });
    disposables.push(faluMat, trimMat, roofMat, doorMat, winMat, goldMat, blueMat);

    // Main red barn hall
    const barnGeo = new THREE.BoxGeometry(20, 8.8, 12);
    const barn = new THREE.Mesh(barnGeo, faluMat);
    barn.position.y = 4.6;
    barn.castShadow = true;
    // Pitched dark slate roof
    const roofGeo = new THREE.ConeGeometry(15.2, 6.2, 4);
    roofGeo.rotateY(Math.PI / 4);
    roofGeo.scale(1.15, 1, 0.82);
    const roof = new THREE.Mesh(roofGeo, roofMat);
    roof.position.y = 11.8;
    // White corner boards
    const cornerGeo = new THREE.BoxGeometry(0.65, 9.2, 0.65);
    disposables.push(barnGeo, roofGeo, cornerGeo);
    g.add(barn, roof);
    for (const [cx, cz] of [[-10, -6], [10, -6], [-10, 6], [10, 6]]) {
      const c = new THREE.Mesh(cornerGeo, trimMat);
      c.position.set(cx, 4.6, cz);
      g.add(c);
    }
    // Classic white-framed barn doors & warm lit windows
    const doorGeo = new THREE.BoxGeometry(4.4, 5.2, 0.4);
    const door = new THREE.Mesh(doorGeo, doorMat);
    door.position.set(0, 2.8, 6.05);
    const frameGeo = new THREE.BoxGeometry(5.0, 5.6, 0.25);
    const frame = new THREE.Mesh(frameGeo, trimMat);
    frame.position.set(0, 2.8, 5.95);
    const wGeo = new THREE.BoxGeometry(2.0, 2.0, 0.3);
    disposables.push(doorGeo, frameGeo, wGeo);
    g.add(frame, door);
    for (const wx of [-6.0, 6.0]) {
      const w = new THREE.Mesh(wGeo, winMat);
      w.position.set(wx, 5.2, 6.05);
      g.add(w);
    }
    // Roof cupola + fluttering Swedish pennant
    const cupGeo = new THREE.BoxGeometry(2.8, 2.6, 2.8);
    const cup = new THREE.Mesh(cupGeo, trimMat);
    cup.position.y = 15.2;
    const cupRoofGeo = new THREE.ConeGeometry(2.3, 2.0, 4);
    cupRoofGeo.rotateY(Math.PI / 4);
    const cupRoof = new THREE.Mesh(cupRoofGeo, roofMat);
    cupRoof.position.y = 17.4;
    const poleGeo = new THREE.CylinderGeometry(0.1, 0.1, 4.0, 8);
    const pole = new THREE.Mesh(poleGeo, goldMat);
    pole.position.y = 19.4;
    const penGeo = new THREE.PlaneGeometry(3.4, 1.1);
    const pen = new THREE.Mesh(penGeo, blueMat);
    pen.position.set(1.7, 20.6, 0);
    disposables.push(cupGeo, cupRoofGeo, poleGeo, penGeo);
    g.add(cup, cupRoof, pole, pen);

    parent.add(g);
    updaters.push((t) => {
      pen.rotation.y = Math.sin(t * 3.4) * 0.28;
    });
    return;
  }

  if (kind === "zomboss-mansion") {
    // Dr. Zomboss's Spooky Purple-Lit Hilltop Mansion with Gothic Towers & Glowing Purple Windows!
    const g = new THREE.Group();
    const lx = gx + side * 32;
    const lz = gz - 50;
    const ly = Math.max(field.sampleHeight(lx, lz), field.hole.greenElevation + 3.0);
    g.position.set(lx, ly - 1.0, lz);
    g.rotation.y = -side * 0.28;
    if (realisticLook) {
      const turning = buildRealisticMansion(g, disposables);
      parent.add(g);
      updaters.push((t) => {
        turning.rotation.y = t * 0.5;
      });
      return;
    }

    const wallMat = new THREE.MeshStandardMaterial({ color: 0x3b2f4d, roughness: 0.8 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x1e162b, roughness: 0.55 });
    const purpleGlowMat = new THREE.MeshStandardMaterial({
      color: 0xe879f9,
      emissive: 0xa855f7,
      emissiveIntensity: 2.0,
    });
    const dishMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.78, roughness: 0.25 });
    disposables.push(wallMat, roofMat, purpleGlowMat, dishMat);

    const bodyGeo = new THREE.BoxGeometry(16, 12, 11);
    const body = new THREE.Mesh(bodyGeo, wallMat);
    body.position.y = 6.5;
    body.castShadow = true;
    const roofGeo = new THREE.ConeGeometry(12.8, 7.2, 4);
    roofGeo.rotateY(Math.PI / 4);
    const roof = new THREE.Mesh(roofGeo, roofMat);
    roof.position.y = 16.0;
    const tGeo = new THREE.CylinderGeometry(2.2, 2.5, 16, 10);
    const sGeo = new THREE.ConeGeometry(3.0, 7.5, 10);
    const wGeo = new THREE.BoxGeometry(1.6, 2.8, 0.3);
    disposables.push(bodyGeo, roofGeo, tGeo, sGeo, wGeo);
    g.add(body, roof);

    for (const tx of [-9.2, 9.2]) {
      const tw = new THREE.Mesh(tGeo, wallMat);
      tw.position.set(tx, 8.5, 3.0);
      const sp = new THREE.Mesh(sGeo, roofMat);
      sp.position.set(tx, 20.0, 3.0);
      g.add(tw, sp);
    }
    for (const wx of [-4.5, 0, 4.5]) {
      const w = new THREE.Mesh(wGeo, purpleGlowMat);
      w.position.set(wx, 7.5, 5.6);
      g.add(w);
    }

    // Zomboss rotating radar dish on top
    const dishGeo = new THREE.ConeGeometry(3.2, 1.4, 14, 1, true);
    const dish = new THREE.Mesh(dishGeo, dishMat);
    dish.position.set(0, 20.5, 0);
    dish.rotation.x = 0.7;
    g.add(dish);
    disposables.push(dishGeo);

    parent.add(g);
    updaters.push((t) => {
      dish.rotation.y = t * 0.8;
    });
  } else if (kind === "robot-factory") {
    // Giant Retro-Futuristic Robot Factory Complex + Spinning Gears + Glowing Reactor + Waving Mega-Robot Statue!
    const g = new THREE.Group();
    const bx = gx + side * 30;
    const bz = gz - 54;
    const by = Math.max(field.sampleHeight(bx, bz), field.hole.greenElevation + 3.0);
    g.position.set(bx, by - 1.2, bz);
    g.rotation.y = Math.atan2(field.hole.teePos[0] - bx, field.hole.teePos[1] - bz);
    if (realisticLook) {
      const move = buildRealisticFactory(g, disposables);
      parent.add(g);
      updaters.push(move);
      return;
    }

    const metalTex = getBrushedMetalTexture();
    const hazardTex = getHazardStripeTexture();
    if (metalTex) metalTex.repeat.set(3, 2);
    if (hazardTex) hazardTex.repeat.set(6, 1);

    const studioEnv = getStudioEnvTexture();
    const steelMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, map: metalTex ?? undefined, roughness: 0.26, metalness: 0.78, envMap: studioEnv ?? undefined, envMapIntensity: 1.15 });
    const darkSteelMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.3, metalness: 0.82, envMap: studioEnv ?? undefined, envMapIntensity: 1.0 });
    const hazardMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: hazardTex ?? undefined, roughness: 0.46, metalness: 0.22 });
    const cyanGlowMat = new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x06b6d4, emissiveIntensity: 1.05, roughness: 0.18 });
    const amberGlowMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xf59e0b, emissiveIntensity: 0.95, roughness: 0.22 });
    const gearGoldMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.2, metalness: 0.92, envMap: studioEnv ?? undefined, envMapIntensity: 1.3 });
    const redBotMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.24, metalness: 0.5, envMap: studioEnv ?? undefined, envMapIntensity: 0.9 });
    const domeMat = new THREE.MeshPhysicalMaterial({ color: 0x67e8f9, emissive: 0x0891b2, emissiveIntensity: 0.55, roughness: 0.08, metalness: 0.55, clearcoat: 1.0, clearcoatRoughness: 0.06, envMap: studioEnv ?? undefined, envMapIntensity: 1.6 });
    const gearCyanMat = new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x0e7490, emissiveIntensity: 0.55, roughness: 0.18, metalness: 0.85, envMap: studioEnv ?? undefined, envMapIntensity: 1.3 });
    const puffTex = getSoftPuffTexture();
    disposables.push(steelMat, darkSteelMat, hazardMat, cyanGlowMat, amberGlowMat, gearGoldMat, redBotMat, domeMat, gearCyanMat);

    // Main factory hall + hazard-striped base plinth
    const hallGeo = new THREE.BoxGeometry(28, 13, 14);
    const trimGeo = new THREE.BoxGeometry(29.2, 2.2, 15.2);
    const domeGeo = new THREE.SphereGeometry(5.6, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.55);
    const stackGeo = new THREE.CylinderGeometry(1.5, 2.1, 16, 12);
    const winGeo = new THREE.BoxGeometry(3.2, 2.8, 0.35);
    const toothGeo = new THREE.BoxGeometry(1.0, 1.3, 0.9);
    const gearRimGeo = new THREE.CylinderGeometry(3.4, 3.4, 0.85, 16);
    const gearHubGeo = new THREE.CylinderGeometry(1.3, 1.3, 1.05, 12);
    const steamGeo = new THREE.SphereGeometry(1.8, 10, 8);
    disposables.push(hallGeo, trimGeo, domeGeo, stackGeo, winGeo, toothGeo, gearRimGeo, gearHubGeo, steamGeo);

    const hall = new THREE.Mesh(hallGeo, steelMat);
    hall.position.y = 7.5;
    const trim = new THREE.Mesh(trimGeo, hazardMat);
    trim.position.y = 1.4;
    const roofTrim = new THREE.Mesh(trimGeo, hazardMat);
    roofTrim.position.y = 14.3;
    roofTrim.scale.set(1.0, 0.65, 1.0);
    const dome = new THREE.Mesh(domeGeo, domeMat);
    dome.position.set(0, 14.6, 0);
    g.add(hall, trim, roofTrim, dome);

    // Glowing factory windows
    for (const wx of [-9.5, -3.5, 3.5, 9.5]) {
      const win = new THREE.Mesh(winGeo, wx === -3.5 || wx === 3.5 ? cyanGlowMat : amberGlowMat);
      win.position.set(wx, 8.2, 7.1);
      g.add(win);
    }

    // Two giant spinning industrial gears on the facade!
    const makeGear = (gx0: number, gy0: number, sc: number, mat: THREE.Material) => {
      const gear = new THREE.Group();
      gear.position.set(gx0, gy0, 7.45);
      gear.scale.setScalar(sc);
      const rim = new THREE.Mesh(gearRimGeo, mat);
      rim.rotation.x = Math.PI / 2;
      const hub = new THREE.Mesh(gearHubGeo, darkSteelMat);
      hub.rotation.x = Math.PI / 2;
      gear.add(rim, hub);
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        const tooth = new THREE.Mesh(toothGeo, mat);
        tooth.position.set(Math.cos(a) * 3.7, Math.sin(a) * 3.7, 0);
        tooth.rotation.z = a;
        gear.add(tooth);
      }
      g.add(gear);
      return gear;
    };
    const gearL = makeGear(-10.5, 11.2, 1.05, gearGoldMat);
    const gearR = makeGear(10.5, 11.2, 0.85, gearCyanMat);

    // Twin smokestacks with rising harmless steam puffs
    const puffs: { mesh: THREE.Sprite; mat: THREE.SpriteMaterial; sx: number; phase: number }[] = [];
    for (const sx of [-9.5, 9.5]) {
      const stack = new THREE.Mesh(stackGeo, darkSteelMat);
      stack.position.set(sx, 20.5, -3.5);
      g.add(stack);
      for (let p = 0; p < 7; p++) {
        const mat = new THREE.SpriteMaterial({ map: puffTex ?? undefined, color: 0xf8fafc, transparent: true, depthWrite: false, opacity: 0.5, rotation: p * 1.3 });
        disposables.push(mat);
        const puff = new THREE.Sprite(mat);
        g.add(puff);
        puffs.push({ mesh: puff, mat, sx, phase: p / 7 + (sx > 0 ? 0.09 : 0) });
      }
    }

    // Blinking radio antenna tower on top of reactor dome
    const mastGeo = new THREE.CylinderGeometry(0.28, 0.55, 8.5, 8);
    const beaconGeo = new THREE.SphereGeometry(0.95, 12, 10);
    disposables.push(mastGeo, beaconGeo);
    const mast = new THREE.Mesh(mastGeo, darkSteelMat);
    mast.position.set(0, 23.2, 0);
    const beacon = new THREE.Mesh(beaconGeo, amberGlowMat);
    beacon.position.set(0, 27.6, 0);
    g.add(mast, beacon);

    // Giant Friendly Waving Mega-Robot Statue beside the factory!
    const mega = new THREE.Group();
    mega.position.set(20.5, 0, 3.5);
    mega.rotation.y = -0.35;
    const mLegGeo = new THREE.BoxGeometry(2.1, 6.2, 2.2);
    const mTorsoGeo = new THREE.BoxGeometry(6.8, 7.2, 4.4);
    const mHeadGeo = new THREE.BoxGeometry(4.8, 4.0, 4.2);
    const mEyeGeo = new THREE.SphereGeometry(0.75, 10, 8);
    const mArmGeo = new THREE.BoxGeometry(1.7, 6.0, 1.8);
    disposables.push(mLegGeo, mTorsoGeo, mHeadGeo, mEyeGeo, mArmGeo);
    for (const lx of [-1.8, 1.8]) {
      const leg = new THREE.Mesh(mLegGeo, darkSteelMat);
      leg.position.set(lx, 3.1, 0);
      mega.add(leg);
    }
    const mTorso = new THREE.Mesh(mTorsoGeo, redBotMat);
    mTorso.position.y = 9.8;
    const mChest = new THREE.Mesh(new THREE.BoxGeometry(4.4, 2.2, 0.4), hazardMat);
    mChest.position.set(0, 9.8, 2.3);
    const mHead = new THREE.Mesh(mHeadGeo, steelMat);
    mHead.position.y = 15.6;
    const mEyeL = new THREE.Mesh(mEyeGeo, cyanGlowMat);
    mEyeL.position.set(-1.1, 15.9, 2.15);
    const mEyeR = new THREE.Mesh(mEyeGeo, cyanGlowMat);
    mEyeR.position.set(1.1, 15.9, 2.15);
    const mArmL = new THREE.Mesh(mArmGeo, steelMat);
    mArmL.position.set(-4.5, 9.5, 0);
    const wavePivot = new THREE.Group();
    wavePivot.position.set(4.5, 12.2, 0);
    const mArmR = new THREE.Mesh(mArmGeo, steelMat);
    mArmR.position.set(0, 2.6, 0);
    wavePivot.add(mArmR);
    disposables.push(mChest.geometry);
    mega.add(mTorso, mChest, mHead, mEyeL, mEyeR, mArmL, wavePivot);
    g.add(mega);
    {
      const shTex = getContactShadowTexture();
      const shMat = new THREE.MeshBasicMaterial({ map: shTex ?? undefined, transparent: true, depthWrite: false, opacity: 0.55, polygonOffset: true, polygonOffsetFactor: -2 });
      const shGeo = new THREE.PlaneGeometry(1, 1);
      disposables.push(shMat, shGeo);
      const megaSh = new THREE.Mesh(shGeo, shMat);
      megaSh.rotation.x = -Math.PI / 2;
      megaSh.scale.set(11, 9, 1);
      megaSh.position.set(20.5, 1.28, 3.5);
      const hallSh = new THREE.Mesh(shGeo, shMat);
      hallSh.rotation.x = -Math.PI / 2;
      hallSh.scale.set(34, 22, 1);
      hallSh.position.set(0, 1.26, 0.5);
      g.add(megaSh, hallSh);
    }

    parent.add(g);
    updaters.push((t) => {
      gearL.rotation.z = t * 0.85;
      gearR.rotation.z = -t * 1.15;
      beacon.scale.setScalar(0.85 + Math.sin(t * 5.0) * 0.25);
      wavePivot.rotation.z = -0.35 + Math.sin(t * 3.4) * 0.42;
      for (const p of puffs) {
        const u = (t * 0.22 + p.phase) % 1;
        p.mesh.position.set(p.sx + Math.sin(u * 4 + p.phase * 6) * 1.6 + u * 3.0, 27.5 + u * 13.5, -3.5);
        const sc = 4.2 * (0.7 + u * 1.9);
        p.mesh.scale.set(sc, sc, 1);
        p.mat.opacity = Math.min(1, u * 6) * (1 - u) * 0.72;
        p.mat.rotation = p.phase * 6 + t * 0.15;
      }
    });
  } else if (kind === "galekin-keep") {
    // Iconic Minecraft Kingdom of Galekin Royal Citadel: Stone-Brick Keep, Twin Gate Towers,
    // Crenellated Curtain Walls, Warm Lantern Windows & Emerald-Gold Royal Banners!
    const g = new THREE.Group();
    const lx = gx + side * 34;
    const lz = gz - 56;
    const ly = Math.max(field.sampleHeight(lx, lz), field.hole.greenElevation + 2.5);
    g.position.set(lx, ly - 1.2, lz);
    g.rotation.y = Math.atan2(field.hole.teePos[0] - lx, field.hole.teePos[1] - lz);
    const brickMat = new THREE.MeshStandardMaterial({ map: getVoxelBlockTexture("stone-bricks") ?? undefined, roughness: 0.84 });
    const cobbleMat = new THREE.MeshStandardMaterial({ map: getVoxelBlockTexture("cobblestone") ?? undefined, roughness: 0.9 });
    const oakMat = new THREE.MeshStandardMaterial({ map: getVoxelBlockTexture("oak-planks") ?? undefined, roughness: 0.82 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.55, metalness: 0.12 });
    const glowMat = new THREE.MeshStandardMaterial({ map: getVoxelBlockTexture("glowstone") ?? undefined, emissive: 0xfbbf24, emissiveIntensity: 1.5, roughness: 0.28 });
    const bannerMat = new THREE.MeshStandardMaterial({ color: 0x10b981, roughness: 0.52, side: THREE.DoubleSide });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.78, roughness: 0.22 });
    const gateMat = new THREE.MeshStandardMaterial({ color: 0x1f1914, roughness: 0.92 });
    disposables.push(brickMat, cobbleMat, oakMat, roofMat, glowMat, bannerMat, goldMat, gateMat);
    const plinthGeo = new THREE.BoxGeometry(30, 5.5, 20);
    const wallGeo = new THREE.BoxGeometry(26, 11, 15);
    const keepGeo = new THREE.BoxGeometry(12, 22, 12);
    const towerGeo = new THREE.BoxGeometry(6.4, 18.5, 6.4);
    const battGeo = new THREE.BoxGeometry(2.0, 2.0, 2.0);
    const gateGeo = new THREE.BoxGeometry(5.6, 7.2, 1.2);
    const winGeo = new THREE.BoxGeometry(1.8, 2.4, 0.4);
    const bannerGeo = new THREE.PlaneGeometry(2.2, 6.0);
    const finialGeo = new THREE.BoxGeometry(1.4, 3.2, 1.4);
    disposables.push(plinthGeo, wallGeo, keepGeo, towerGeo, battGeo, gateGeo, winGeo, bannerGeo, finialGeo);
    const plinth = new THREE.Mesh(plinthGeo, cobbleMat);
    plinth.position.y = 2.2; plinth.receiveShadow = true;
    const wall = new THREE.Mesh(wallGeo, brickMat);
    wall.position.y = 9.5; wall.castShadow = true;
    const keep = new THREE.Mesh(keepGeo, brickMat);
    keep.position.set(0, 16.5, -1.5); keep.castShadow = true;
    const gate = new THREE.Mesh(gateGeo, gateMat);
    gate.position.set(0, 7.6, 7.6);
    g.add(plinth, wall, keep, gate);
    for (let s = 0; s < 5; s++) {
      const rGeo = new THREE.BoxGeometry(13.6 - s * 2.4, 1.5, 13.6 - s * 2.4);
      disposables.push(rGeo);
      const rMesh = new THREE.Mesh(rGeo, roofMat);
      rMesh.position.set(0, 28.0 + s * 1.45, -1.5); rMesh.castShadow = true;
      g.add(rMesh);
    }
    const finial = new THREE.Mesh(finialGeo, goldMat);
    finial.position.set(0, 35.8, -1.5);
    g.add(finial);
    const banners: THREE.Mesh[] = [];
    for (const [tx, tz] of [[-12.5, 6.5], [12.5, 6.5], [-12.5, -6.5], [12.5, -6.5]]) {
      const tw = new THREE.Mesh(towerGeo, brickMat);
      tw.position.set(tx, 13.5, tz); tw.castShadow = true;
      g.add(tw);
      for (let s = 0; s < 3; s++) {
        const srGeo = new THREE.BoxGeometry(7.6 - s * 2.0, 1.4, 7.6 - s * 2.0);
        disposables.push(srGeo);
        const sr = new THREE.Mesh(srGeo, roofMat);
        sr.position.set(tx, 23.2 + s * 1.35, tz);
        g.add(sr);
      }
      const w = new THREE.Mesh(winGeo, glowMat);
      w.position.set(tx, 16.5, tz + (tz > 0 ? 3.3 : -3.3));
      g.add(w);
      if (tz > 0) {
        const bn = new THREE.Mesh(bannerGeo, bannerMat);
        bn.position.set(tx, 11.2, tz + 3.45);
        g.add(bn);
        banners.push(bn);
      }
    }
    for (const wx of [-3.2, 0, 3.2]) {
      const kw = new THREE.Mesh(winGeo, glowMat);
      kw.position.set(wx, 21.5, 4.65);
      g.add(kw);
    }
    for (let bx = -10; bx <= 10; bx += 4) {
      const b = new THREE.Mesh(battGeo, cobbleMat);
      b.position.set(bx, 16.0, 7.0);
      g.add(b);
    }
    parent.add(g);
    updaters.push((t) => {
      for (let i = 0; i < banners.length; i++) {
        banners[i].rotation.x = Math.sin(t * 2.4 + i) * 0.08;
      }
    });
  } else if (kind === "galekin-bridge") {
    // Grand Minecraft Stone-Brick Arch Bridge with Cobblestone Piers, Battlements & Torch Lanterns!
    const g = new THREE.Group();
    const lx = gx + side * 26;
    const lz = gz - 36;
    const ly = Math.max(field.sampleHeight(lx, lz), field.waterLevel + 1.2);
    g.position.set(lx, ly - 1.0, lz);
    g.rotation.y = side * 0.25;
    const brickMat = new THREE.MeshStandardMaterial({ map: getVoxelBlockTexture("stone-bricks") ?? undefined, roughness: 0.85 });
    const cobbleMat = new THREE.MeshStandardMaterial({ map: getVoxelBlockTexture("cobblestone") ?? undefined, roughness: 0.9 });
    const oakMat = new THREE.MeshStandardMaterial({ map: getVoxelBlockTexture("oak-planks") ?? undefined, roughness: 0.82 });
    const glowMat = new THREE.MeshStandardMaterial({ map: getVoxelBlockTexture("glowstone") ?? undefined, emissive: 0xfbbf24, emissiveIntensity: 1.55, roughness: 0.25 });
    disposables.push(brickMat, cobbleMat, oakMat, glowMat);
    const deckGeo = new THREE.BoxGeometry(36, 2.2, 7.6);
    const pierGeo = new THREE.BoxGeometry(4.0, 12, 8.2);
    const paraGeo = new THREE.BoxGeometry(36, 1.8, 1.0);
    const gateHouseGeo = new THREE.BoxGeometry(6.8, 11, 8.4);
    const lampGeo = new THREE.BoxGeometry(1.3, 1.3, 1.3);
    disposables.push(deckGeo, pierGeo, paraGeo, gateHouseGeo, lampGeo);
    const deck = new THREE.Mesh(deckGeo, oakMat); deck.position.y = 7.2; deck.castShadow = true;
    const paraF = new THREE.Mesh(paraGeo, brickMat); paraF.position.set(0, 9.0, 3.3);
    const paraB = new THREE.Mesh(paraGeo, brickMat); paraB.position.set(0, 9.0, -3.3);
    g.add(deck, paraF, paraB);
    for (const px of [-14, -5, 5, 14]) {
      const pier = new THREE.Mesh(pierGeo, cobbleMat); pier.position.set(px, 2.2, 0); pier.castShadow = true;
      const post = new THREE.Mesh(lampGeo, glowMat); post.position.set(px, 10.6, 3.3);
      g.add(pier, post);
    }
    for (const gx0 of [-16, 16]) {
      const gh = new THREE.Mesh(gateHouseGeo, brickMat); gh.position.set(gx0, 11.5, 0); gh.castShadow = true;
      g.add(gh);
    }
    parent.add(g);
  } else if (kind === "desert-pyramid") {
    // Classic Minecraft Sandstone Desert Temple with Stepped Pyramid, Twin Towers & Glowing Beacon!
    const g = new THREE.Group();
    const lx = gx + side * 32;
    const lz = gz - 52;
    const ly = Math.max(field.sampleHeight(lx, lz), field.hole.greenElevation + 1.8);
    g.position.set(lx, ly - 1.0, lz);
    g.rotation.y = Math.atan2(field.hole.teePos[0] - lx, field.hole.teePos[1] - lz);
    const sandMat = new THREE.MeshStandardMaterial({ color: 0xe6cf9a, roughness: 0.88 });
    const cutSandMat = new THREE.MeshStandardMaterial({ color: 0xd6ba7c, roughness: 0.84 });
    const orangeClayMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.78 });
    const blueClayMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.72 });
    const beaconMat = new THREE.MeshStandardMaterial({ color: 0x67e8f9, emissive: 0x22d3ee, emissiveIntensity: 1.9, transparent: true, opacity: 0.65 });
    const doorMat = new THREE.MeshStandardMaterial({ color: 0x241c13, roughness: 0.95 });
    disposables.push(sandMat, cutSandMat, orangeClayMat, blueClayMat, beaconMat, doorMat);
    for (let tier = 0; tier < 7; tier++) {
      const w = 24 - tier * 3.0;
      const tGeo = new THREE.BoxGeometry(w, 2.2, w);
      disposables.push(tGeo);
      const tMesh = new THREE.Mesh(tGeo, tier % 2 === 0 ? sandMat : cutSandMat);
      tMesh.position.y = 1.1 + tier * 2.15; tMesh.castShadow = true;
      g.add(tMesh);
    }
    const twGeo = new THREE.BoxGeometry(6.4, 15.5, 6.4);
    const bandGeo = new THREE.BoxGeometry(6.6, 1.5, 6.6);
    const crossVGeo = new THREE.BoxGeometry(1.5, 5.5, 0.35);
    const crossHGeo = new THREE.BoxGeometry(4.2, 1.5, 0.35);
    const doorGeo = new THREE.BoxGeometry(4.2, 6.2, 1.0);
    const emblemGeo = new THREE.BoxGeometry(2.4, 2.4, 0.4);
    const beamGeo = new THREE.CylinderGeometry(0.9, 0.9, 36, 8);
    disposables.push(twGeo, bandGeo, crossVGeo, crossHGeo, doorGeo, emblemGeo, beamGeo);
    for (const tx of [-9.5, 9.5]) {
      const tw = new THREE.Mesh(twGeo, sandMat); tw.position.set(tx, 7.75, 11.2); tw.castShadow = true;
      const band = new THREE.Mesh(bandGeo, orangeClayMat); band.position.set(tx, 13.8, 11.2);
      const cv = new THREE.Mesh(crossVGeo, orangeClayMat); cv.position.set(tx, 8.2, 14.45);
      const ch = new THREE.Mesh(crossHGeo, orangeClayMat); ch.position.set(tx, 8.6, 14.45);
      g.add(tw, band, cv, ch);
    }
    const door = new THREE.Mesh(doorGeo, doorMat); door.position.set(0, 3.6, 12.1);
    const emblem = new THREE.Mesh(emblemGeo, blueClayMat); emblem.position.set(0, 8.5, 12.1);
    const beam = new THREE.Mesh(beamGeo, beaconMat); beam.position.set(0, 34, 0);
    g.add(door, emblem, beam);
    parent.add(g);
    updaters.push((t) => {
      beaconMat.emissiveIntensity = 1.6 + Math.sin(t * 3.0) * 0.45;
    });
  } else if (kind === "dragon-crag") {
    // Dramatic Obsidian Dragon Crag Spire with Levitating Rotating End-Crystal Beacon!
    const g = new THREE.Group();
    const lx = gx + side * 30;
    const lz = gz - 50;
    const ly = Math.max(field.sampleHeight(lx, lz), field.hole.greenElevation + 2.0);
    g.position.set(lx, ly - 1.5, lz);
    const obsMat = new THREE.MeshStandardMaterial({ map: getVoxelBlockTexture("obsidian") ?? undefined, roughness: 0.42, metalness: 0.28 });
    const basaltMat = new THREE.MeshStandardMaterial({ map: getVolcanicBasaltTexture() ?? undefined, color: 0x3b3348, roughness: 0.85 });
    const crystalMat = new THREE.MeshStandardMaterial({ color: 0xf0abfc, emissive: 0xc026d3, emissiveIntensity: 2.0, roughness: 0.12, metalness: 0.35 });
    const cageMat = new THREE.MeshStandardMaterial({ color: 0xe9d5ff, emissive: 0xa855f7, emissiveIntensity: 0.8, wireframe: true });
    disposables.push(obsMat, basaltMat, crystalMat, cageMat);
    const baseGeo = new THREE.BoxGeometry(16, 6, 16);
    const pillarGeo = new THREE.BoxGeometry(7.2, 26, 7.2);
    const sidePillarGeo = new THREE.BoxGeometry(4.6, 15, 4.6);
    const crystalGeo = new THREE.OctahedronGeometry(2.6, 0);
    const cageGeo = new THREE.BoxGeometry(4.4, 4.4, 4.4);
    disposables.push(baseGeo, pillarGeo, sidePillarGeo, crystalGeo, cageGeo);
    const base = new THREE.Mesh(baseGeo, basaltMat); base.position.y = 3;
    const pillar = new THREE.Mesh(pillarGeo, obsMat); pillar.position.y = 15; pillar.castShadow = true;
    const spL = new THREE.Mesh(sidePillarGeo, obsMat); spL.position.set(-7.5, 9.5, 2.5);
    const spR = new THREE.Mesh(sidePillarGeo, obsMat); spR.position.set(7.5, 8.5, -2.0);
    const crystal = new THREE.Mesh(crystalGeo, crystalMat); crystal.position.y = 32.5;
    const cage = new THREE.Mesh(cageGeo, cageMat); cage.position.y = 32.5;
    g.add(base, pillar, spL, spR, crystal, cage);
    parent.add(g);
    updaters.push((t) => {
      const bob = Math.sin(t * 2.5) * 1.1;
      crystal.position.y = 32.5 + bob; crystal.rotation.y = t * 1.4; crystal.rotation.x = t * 0.7;
      cage.position.y = 32.5 + bob; cage.rotation.y = -t * 1.1; cage.rotation.z = t * 0.5;
    });
  } else if (kind === "st-andrews-clubhouse") {
    // Classic Scottish Links: grey-stone R&A Clubhouse + iconic low stone dyke wall along the links
    const hdg = field.teeHeading;
    const fwdX = Math.sin(hdg);
    const fwdZ = -Math.cos(hdg);
    const rightX = Math.cos(hdg);
    const rightZ = Math.sin(hdg);
    const stoneTex = getStoneMasonryTexture();
    const stoneMat = new THREE.MeshStandardMaterial({
      color: 0xbec4c9,
      map: stoneTex ?? undefined,
      roughness: 0.88,
      metalness: 0.02,
    });
    const darkSlateMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.72, metalness: 0.08 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.65 });
    const winMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.18, metalness: 0.45 });
    const dykeMat = new THREE.MeshStandardMaterial({ color: 0x878b8e, map: stoneTex ?? undefined, roughness: 0.94 });
    disposables.push(stoneMat, darkSlateMat, trimMat, winMat, dykeMat);

    const g = new THREE.Group();
    const lx = gx + fwdX * 52 + rightX * (side * 22);
    const lz = gz + fwdZ * 52 + rightZ * (side * 22);
    const ly = Math.max(field.sampleHeight(lx, lz), field.hole.greenElevation);
    g.position.set(lx, ly - 0.8, lz);
    g.rotation.y = -hdg;

    // (in the Realistic look the clubhouse has its true-to-life build; the block below is the drawn looks' one)
    if (realisticLook) buildRealisticClubhouse(g, disposables);
    const mainGeo = new THREE.BoxGeometry(34, 11.5, 14);
    const main = new THREE.Mesh(mainGeo, stoneMat);
    main.position.y = 5.75;
    main.castShadow = true;
    main.receiveShadow = true;
    const roofGeo = new THREE.ConeGeometry(24, 5.5, 4);
    roofGeo.rotateY(Math.PI / 4);
    roofGeo.scale(1.15, 1, 0.55);
    const roof = new THREE.Mesh(roofGeo, darkSlateMat);
    roof.position.y = 14.2;
    const porticoGeo = new THREE.BoxGeometry(12, 8.5, 3.2);
    const portico = new THREE.Mesh(porticoGeo, trimMat);
    portico.position.set(0, 4.25, 8.0);
    const pedimentGeo = new THREE.ConeGeometry(8.5, 3.4, 3);
    pedimentGeo.rotateX(Math.PI / 2);
    const pediment = new THREE.Mesh(pedimentGeo, trimMat);
    pediment.position.set(0, 10.2, 8.2);
    const colGeo = new THREE.CylinderGeometry(0.45, 0.52, 7.6, 10);
    const winGeo = new THREE.BoxGeometry(2.1, 3.2, 0.4);
    disposables.push(mainGeo, roofGeo, porticoGeo, pedimentGeo, colGeo, winGeo);
    if (!realisticLook) {
      g.add(main, roof, portico, pediment);
      for (const cx of [-4.6, -1.6, 1.6, 4.6]) {
        const col = new THREE.Mesh(colGeo, trimMat);
        col.position.set(cx, 4.1, 9.6);
        g.add(col);
      }
      for (const wx of [-12.5, -8.5, 8.5, 12.5]) {
        for (const wy of [3.6, 8.0]) {
          const win = new THREE.Mesh(winGeo, winMat);
          win.position.set(wx, wy, 7.1);
          g.add(win);
        }
      }
    }
    // A low drystone dyke beside the hole, a pitch out from the tee: built in short lengths that each
    // sit on the ground and lean with it (one long box laid over rumpled links land floated here and
    // was buried there, and from a height read as a dark plank), standing just beyond the first cut.
    const pieces = 16;
    const pieceLen = 2.4;
    const wallGeo = new THREE.BoxGeometry(0.75, 1.05, pieceLen + 0.12);
    disposables.push(wallGeo);
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xb7b3a8, map: stoneTex ?? undefined, roughness: 0.95 });
    disposables.push(wallMat);
    const lineX = field.hole.teePos[0] + fwdX * 62;
    const lineZ = field.hole.teePos[1] + fwdZ * 62;
    let off = 8;
    while (off < field.hole.fairwayWidth * 0.5 + 9.5 && field.fairwaySd(lineX + rightX * side * off, lineZ + rightZ * side * off) < 14) off += 2;
    const wall = new THREE.Group();
    for (let k = 0; k < pieces; k++) {
      const along = (k - (pieces - 1) / 2) * pieceLen;
      const ax = lineX + rightX * side * off + fwdX * (along - pieceLen / 2);
      const az = lineZ + rightZ * side * off + fwdZ * (along - pieceLen / 2);
      const bx = ax + fwdX * pieceLen;
      const bz = az + fwdZ * pieceLen;
      const ya = field.sampleHeight(ax, az);
      const yb = field.sampleHeight(bx, bz);
      const piece = new THREE.Mesh(wallGeo, wallMat);
      piece.position.set((ax + bx) / 2, (ya + yb) / 2 + 0.36, (az + bz) / 2);
      piece.rotation.order = "YXZ";
      piece.rotation.y = -hdg;
      // (the box's long side runs back toward the tee: tip it so each end meets the ground)
      piece.rotation.x = Math.atan2(yb - ya, pieceLen);
      piece.castShadow = true;
      piece.receiveShadow = true;
      wall.add(piece);
    }
    parent.add(g, wall);
  } else if ((kind === "pebble-lighthouse" || kind === "lighthouse") && realisticLook) {
    // The headland light as it stands on the coast: a craggy outcrop of weathered rock, a rendered
    // tower stained by the weather with one day-mark band, a black gallery and lantern with its
    // glazing bars and dome, and the keeper's house under a hipped shingle roof. (The toy light of
    // the drawn looks - plain cylinders on a smooth grey lump - stood out of the Realistic picture.)
    const hdg = field.teeHeading;
    const fwdX = Math.sin(hdg);
    const fwdZ = -Math.cos(hdg);
    const rightX = Math.cos(hdg);
    const rightZ = Math.sin(hdg);
    const g = new THREE.Group();
    const lx = gx + fwdX * 48 + rightX * (side * 30);
    const lz = gz + fwdZ * 48 + rightZ * (side * 30);
    // (an island's light stands on whatever is there, a skerry in the sea if it comes to that: not held up at the level of the green)
    const ly = kind === "lighthouse" ? Math.max(field.sampleHeight(lx, lz), field.waterLevel + 0.4) : Math.max(field.sampleHeight(lx, lz), field.hole.greenElevation);
    g.position.set(lx, ly - 1.4, lz);

    const h3 = (x: number, y: number, z: number): number => {
      const v = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
      return v - Math.floor(v);
    };
    const n3 = (x: number, y: number, z: number): number => {
      const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
      const fx = x - ix, fy = y - iy, fz = z - iz;
      const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy), uz = fz * fz * (3 - 2 * fz);
      const l = (a: number, b: number, t: number): number => a + (b - a) * t;
      return l(
        l(l(h3(ix, iy, iz), h3(ix + 1, iy, iz), ux), l(h3(ix, iy + 1, iz), h3(ix + 1, iy + 1, iz), ux), uy),
        l(l(h3(ix, iy, iz + 1), h3(ix + 1, iy, iz + 1), ux), l(h3(ix, iy + 1, iz + 1), h3(ix + 1, iy + 1, iz + 1), ux), uy),
        uz,
      );
    };
    // outcrop: a lump broken into ledges and clefts, darker in the clefts, paler and lichened on top
    // (welded, so the rock is shaded as one surface and not facet by facet)
    const rockRaw = new THREE.IcosahedronGeometry(13.5, 16);
    rockRaw.deleteAttribute("normal");
    rockRaw.deleteAttribute("uv");
    const rockGeo = mergeVertices(rockRaw);
    rockRaw.dispose();
    {
      const pos = rockGeo.attributes.position as THREE.BufferAttribute;
      const col = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        const big = n3(x * 0.16 + 3, y * 0.16, z * 0.16 + 9);
        const mid = n3(x * 0.42, y * 0.9 + 5, z * 0.42);
        const fine = n3(x * 1.3 + 7, y * 2.2, z * 1.3);
        const ridge = 1 - Math.abs(mid * 2 - 1);
        const k = 1 + (big - 0.5) * 0.42 + (ridge - 0.5) * 0.16 + (fine - 0.5) * 0.05;
        // (the crown is left broad and level enough to build on)
        const top = Math.max(0, y / 13.5);
        const kk = 1 + (k - 1) * (1 - 0.75 * top * top);
        pos.setXYZ(i, x * kk * 1.35, y * kk * 0.52, z * kk * 1.15);
        const shade = 0.085 + ridge * 0.06 + (fine - 0.5) * 0.04 + top * 0.035;
        col[i * 3] = shade * 1.04;
        col[i * 3 + 1] = shade * 0.98;
        col[i * 3 + 2] = shade * 0.88;
      }
      rockGeo.setAttribute("color", new THREE.BufferAttribute(col, 3));
      rockGeo.computeVertexNormals();
    }
    const towerGeo = new THREE.CylinderGeometry(2.15, 3.5, 21, 28, 16, true);
    {
      const pos = towerGeo.attributes.position as THREE.BufferAttribute;
      const col = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i) / 21 + 0.5;
        const ang = Math.atan2(pos.getZ(i), pos.getX(i));
        const streak = h3(Math.round(ang * 9), 1, 0) * 0.5 + h3(Math.round(ang * 23), 2, 0) * 0.5;
        const v = 0.6 - Math.pow(1 - y, 3) * 0.2 - Math.pow(y, 7) * 0.1 - streak * 0.08 * (0.4 + 0.6 * (1 - y));
        col[i * 3] = v;
        col[i * 3 + 1] = v * 0.985;
        col[i * 3 + 2] = v * 0.94;
      }
      towerGeo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    }
    const rockMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.96 });
    const renderMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.9 });
    const bandMat = new THREE.MeshStandardMaterial({ color: 0x8f2f26, roughness: 0.82 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x1c1d1f, roughness: 0.55, metalness: 0.35 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x27323b, roughness: 0.08, metalness: 0.0, emissive: 0xffd58a, emissiveIntensity: 0.22 });
    const houseMat = new THREE.MeshStandardMaterial({ color: 0xc9c4b8, roughness: 0.88 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x5c3a31, roughness: 0.9 });
    const paneMat = new THREE.MeshStandardMaterial({ color: 0x1a2129, roughness: 0.18 });
    const doorMat = new THREE.MeshStandardMaterial({ color: 0x3f4a44, roughness: 0.8 });
    const bandGeo = new THREE.CylinderGeometry(2.62, 2.9, 4.2, 28, 1, true);
    const galleryGeo = new THREE.CylinderGeometry(3.0, 2.5, 0.4, 24);
    const railGeo = new THREE.TorusGeometry(2.9, 0.045, 6, 32);
    const postGeo = new THREE.BoxGeometry(0.07, 1.0, 0.07);
    const lanternGeo = new THREE.CylinderGeometry(1.75, 1.75, 2.6, 16, 1, true);
    const barGeo = new THREE.BoxGeometry(0.09, 2.6, 0.09);
    const domeGeo = new THREE.SphereGeometry(1.95, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.5);
    domeGeo.scale(1, 0.72, 1);
    const eaveGeo = new THREE.CylinderGeometry(2.0, 2.0, 0.22, 18);
    const ventGeo = new THREE.SphereGeometry(0.34, 10, 8);
    const rodGeo = new THREE.CylinderGeometry(0.03, 0.03, 1.5, 5);
    const lodgeGeo = new THREE.BoxGeometry(11, 5.2, 7.5);
    const lRoofGeo = new THREE.ConeGeometry(8.4, 3.0, 4);
    lRoofGeo.rotateY(Math.PI / 4);
    lRoofGeo.scale(1, 1, 0.72);
    const chimneyGeo = new THREE.BoxGeometry(0.9, 2.4, 0.9);
    const paneGeo = new THREE.BoxGeometry(1.0, 1.4, 0.12);
    const doorGeo = new THREE.BoxGeometry(1.2, 2.3, 0.12);
    disposables.push(
      rockMat, renderMat, bandMat, ironMat, glassMat, houseMat, roofMat, paneMat, doorMat,
      rockGeo, towerGeo, bandGeo, galleryGeo, railGeo, postGeo, lanternGeo, barGeo, domeGeo, eaveGeo, ventGeo, rodGeo, lodgeGeo, lRoofGeo, chimneyGeo, paneGeo, doorGeo,
    );
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number): THREE.Mesh => {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      g.add(mesh);
      return mesh;
    };
    add(rockGeo, rockMat, 0, 3.2, 0);
    add(towerGeo, renderMat, 0, 16.0, 0);
    add(bandGeo, bandMat, 0, 18.0, 0);
    add(galleryGeo, ironMat, 0, 26.6, 0);
    const rail = add(railGeo, ironMat, 0, 27.8, 0);
    rail.rotation.x = Math.PI / 2;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      add(postGeo, ironMat, Math.cos(a) * 2.9, 27.3, Math.sin(a) * 2.9);
    }
    add(lanternGeo, glassMat, 0, 28.1, 0);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      add(barGeo, ironMat, Math.cos(a) * 1.76, 28.1, Math.sin(a) * 1.76);
    }
    add(eaveGeo, ironMat, 0, 29.5, 0);
    add(domeGeo, ironMat, 0, 29.6, 0);
    add(ventGeo, ironMat, 0, 31.1, 0);
    add(rodGeo, ironMat, 0, 32.0, 0);
    // keeper's house beside the tower
    // (it stands on the crown of the rock, which rises to about 9.5 m here)
    add(lodgeGeo, houseMat, 8.2, 11.6, 1.5);
    add(lRoofGeo, roofMat, 8.2, 15.7, 1.5);
    add(chimneyGeo, houseMat, 11.2, 16.2, 1.5);
    for (const wx of [-3.4, 3.4]) add(paneGeo, paneMat, 8.2 + wx, 12.3, 1.5 + 3.76);
    add(doorGeo, doorMat, 8.2, 10.6, 1.5 + 3.76);
    for (const wz of [-1.9, 1.9]) {
      const pane = add(paneGeo, paneMat, 8.2 + 5.51, 12.3, 1.5 + wz);
      pane.rotation.y = Math.PI / 2;
    }
    mergeLandmarkParts(g, disposables);
    parent.add(g);
  } else if (kind === "pebble-lighthouse") {
    // California Pacific Coastal Headland: dramatic cliff rock + white coastal lighthouse + Monterey cypress
    const hdg = field.teeHeading;
    const fwdX = Math.sin(hdg);
    const fwdZ = -Math.cos(hdg);
    const rightX = Math.cos(hdg);
    const rightZ = Math.sin(hdg);
    const g = new THREE.Group();
    const lx = gx + fwdX * 48 + rightX * (side * 30);
    const lz = gz + fwdZ * 48 + rightZ * (side * 30);
    const ly = Math.max(field.sampleHeight(lx, lz), field.hole.greenElevation);
    g.position.set(lx, ly - 1.4, lz);

    const rockMat = new THREE.MeshStandardMaterial({ color: 0x6b675e, roughness: 0.94 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 });
    const redMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.42 });
    const beaconMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfbbf24, emissiveIntensity: 2.2, roughness: 0.15 });
    const cottageMat = new THREE.MeshStandardMaterial({ color: 0xe7dfd1, roughness: 0.72 });
    disposables.push(rockMat, whiteMat, redMat, beaconMat, cottageMat);

    const rockGeo = new THREE.DodecahedronGeometry(13.5, 1);
    rockGeo.scale(1.35, 0.52, 1.15);
    const rock = new THREE.Mesh(rockGeo, rockMat);
    rock.position.y = 3.2;
    const towerGeo = new THREE.CylinderGeometry(2.2, 3.6, 21, 14);
    const tower = new THREE.Mesh(towerGeo, whiteMat);
    tower.position.y = 16.0;
    tower.castShadow = true;
    const bandGeo = new THREE.CylinderGeometry(2.65, 2.95, 4.2, 14);
    const band = new THREE.Mesh(bandGeo, redMat);
    band.position.y = 18.0;
    const lanternGeo = new THREE.CylinderGeometry(1.9, 1.9, 3.2, 12);
    const lantern = new THREE.Mesh(lanternGeo, beaconMat);
    lantern.position.y = 28.0;
    const capGeo = new THREE.ConeGeometry(2.5, 3.0, 12);
    const cap = new THREE.Mesh(capGeo, redMat);
    cap.position.y = 31.1;
    const lodgeGeo = new THREE.BoxGeometry(11, 5.5, 7.5);
    const lodge = new THREE.Mesh(lodgeGeo, cottageMat);
    lodge.position.set(8.2, 8.2, 1.5);
    const lRoofGeo = new THREE.ConeGeometry(8.2, 3.2, 4);
    lRoofGeo.rotateY(Math.PI / 4);
    const lRoof = new THREE.Mesh(lRoofGeo, redMat);
    lRoof.position.set(8.2, 12.5, 1.5);
    disposables.push(rockGeo, towerGeo, bandGeo, lanternGeo, capGeo, lodgeGeo, lRoofGeo);
    g.add(rock, tower, band, lantern, cap, lodge, lRoof);
    parent.add(g);
  }
}

// ---------------------------------------------------------------------------
// 2. Minecraft Voxel Oak/Birch Trees + Drifting Blocky Sky Clouds
// ---------------------------------------------------------------------------

export function buildVoxelTreesAndClouds(
  parent: THREE.Group,
  trees: VoxelTreePlacement[],
  field: CourseField,
  disposables: { dispose(): void }[],
  updaters: ((t: number) => void)[],
): void {
  const logMat = new THREE.MeshStandardMaterial({
    map: getVoxelBlockTexture("oak-log") ?? undefined,
    roughness: 0.88,
  });
  const birchMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    map: getVoxelBlockTexture("oak-log") ?? undefined,
    roughness: 0.82,
  });
  const spruceLogMat = new THREE.MeshStandardMaterial({
    color: 0x6b4c35,
    map: getVoxelBlockTexture("oak-log") ?? undefined,
    roughness: 0.9,
  });
  const leafMat = new THREE.MeshStandardMaterial({
    map: getVoxelBlockTexture("oak-leaves") ?? undefined,
    roughness: 0.86,
  });
  const stoneMat = new THREE.MeshStandardMaterial({
    map: getVoxelBlockTexture("cobblestone") ?? undefined,
    roughness: 0.92,
  });
  const trunkGeo = new THREE.BoxGeometry(1.15, 5.2, 1.15);
  trunkGeo.translate(0, 2.6, 0);
  const crownLowGeo = new THREE.BoxGeometry(4.4, 2.4, 4.4);
  crownLowGeo.translate(0, 5.4, 0);
  const crownTopGeo = new THREE.BoxGeometry(2.8, 1.8, 2.8);
  crownTopGeo.translate(0, 7.4, 0);
  const spruceTipGeo = new THREE.BoxGeometry(1.5, 1.6, 1.5);
  spruceTipGeo.translate(0, 9.0, 0);
  const boulderGeo = new THREE.BoxGeometry(1.6, 1.2, 1.6);
  boulderGeo.translate(0, 0.55, 0);
  disposables.push(logMat, birchMat, spruceLogMat, leafMat, stoneMat, trunkGeo, crownLowGeo, crownTopGeo, spruceTipGeo, boulderGeo);

  const oakTrees = trees.filter((t, i) => (t.kind ? t.kind === "oak" : i % 3 === 0));
  const birchTrees = trees.filter((t, i) => (t.kind ? t.kind === "birch" : i % 3 === 1));
  const spruceTrees = trees.filter((t, i) => (t.kind ? t.kind === "spruce" : i % 3 === 2));

  const buildVoxelBatch = (
    list: VoxelTreePlacement[],
    tMat: THREE.Material,
    leafHexes: [number, number, number],
    withSpruceTip: boolean,
  ) => {
    if (list.length === 0) return;
    const trunkInst = new THREE.InstancedMesh(trunkGeo, tMat, list.length);
    const lowInst = new THREE.InstancedMesh(crownLowGeo, leafMat, list.length);
    const topInst = new THREE.InstancedMesh(crownTopGeo, leafMat, list.length);
    const tipInst = withSpruceTip ? new THREE.InstancedMesh(spruceTipGeo, leafMat, list.length) : null;
    trunkInst.castShadow = true;
    lowInst.castShadow = true;
    topInst.castShadow = true;
    lowInst.receiveShadow = true;
    if (tipInst) tipInst.castShadow = true;

    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    for (let i = 0; i < list.length; i++) {
      const tr = list[i];
      dummy.position.set(tr.x, tr.y - 0.35, tr.z);
      dummy.rotation.set(0, Math.round(tr.rotY / (Math.PI / 2)) * (Math.PI / 2), 0);
      dummy.scale.setScalar(tr.scale * (withSpruceTip ? 1.12 : 1.05));
      dummy.updateMatrix();
      trunkInst.setMatrixAt(i, dummy.matrix);
      lowInst.setMatrixAt(i, dummy.matrix);
      topInst.setMatrixAt(i, dummy.matrix);
      if (tipInst) tipInst.setMatrixAt(i, dummy.matrix);

      col.setHex(tr.tint > 0.65 ? leafHexes[0] : tr.tint > 0.32 ? leafHexes[1] : leafHexes[2]);
      lowInst.setColorAt(i, col);
      topInst.setColorAt(i, col);
      if (tipInst) tipInst.setColorAt(i, col);
    }
    trunkInst.instanceMatrix.needsUpdate = true;
    lowInst.instanceMatrix.needsUpdate = true;
    topInst.instanceMatrix.needsUpdate = true;
    if (lowInst.instanceColor) lowInst.instanceColor.needsUpdate = true;
    if (topInst.instanceColor) topInst.instanceColor.needsUpdate = true;
    parent.add(trunkInst, lowInst, topInst);
    if (tipInst) {
      tipInst.instanceMatrix.needsUpdate = true;
      if (tipInst.instanceColor) tipInst.instanceColor.needsUpdate = true;
      parent.add(tipInst);
    }
  };

  buildVoxelBatch(oakTrees, logMat, [0xd9f99d, 0xffffff, 0xbef264], false);
  buildVoxelBatch(birchTrees, birchMat, [0xecfccb, 0xd9f99d, 0xa3e635], false);
  buildVoxelBatch(spruceTrees, spruceLogMat, [0x4ade80, 0x34d399, 0x22c55e], true);

  // Blocky cobblestone/stone voxel boulders flanking the rough
  const boulderSources = trees.filter((_, i) => i % 5 === 0);
  if (boulderSources.length > 0) {
    const boulderInst = new THREE.InstancedMesh(boulderGeo, stoneMat, boulderSources.length);
    boulderInst.castShadow = true;
    boulderInst.receiveShadow = true;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < boulderSources.length; i++) {
      const tr = boulderSources[i];
      const offX = (i % 2 === 0 ? 1 : -1) * 2.4;
      const offZ = (i % 3 === 0 ? 1 : -1) * 2.1;
      const bx = tr.x + offX;
      const bz = tr.z + offZ;
      dummy.position.set(bx, field.sampleHeight(bx, bz) - 0.15, bz);
      dummy.rotation.set(0, (i % 4) * (Math.PI / 2), 0);
      dummy.scale.set(0.75 + (i % 3) * 0.35, 0.65 + (i % 2) * 0.45, 0.75 + ((i + 1) % 3) * 0.35);
      dummy.updateMatrix();
      boulderInst.setMatrixAt(i, dummy.matrix);
    }
    boulderInst.instanceMatrix.needsUpdate = true;
    parent.add(boulderInst);
  }

  // Iconic Flat White Blocky Minecraft Sky Clouds!
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xe2e8f0,
    emissiveIntensity: 0.12,
    roughness: 0.95,
  });
  const cloudGeo = new THREE.BoxGeometry(18, 2.8, 10);
  disposables.push(cloudMat, cloudGeo);
  const cloudGroup = new THREE.Group();
  const { bounds } = field;
  const cxMid = (bounds.minX + bounds.maxX) * 0.5;
  const czMid = (bounds.minZ + bounds.maxZ) * 0.5;
  // The clouds drift well above the hole, wherever the hole lies. (They hung at one height for every
  // hole: over a hole laid high up, with its tee on a tower, they stood at eye level - white slabs
  // across the view from the tee and the fairway.)
  let top = field.sampleHeight(field.hole.teePos[0], field.hole.teePos[1]);
  for (const sm of field.samples) top = Math.max(top, field.sampleHeight(sm.x, sm.z));
  const cloudBase = Math.max(56, top + 34);
  for (let i = 0; i < 14; i++) {
    const cm = new THREE.Mesh(cloudGeo, cloudMat);
    const ang = (i / 14) * Math.PI * 2;
    const rad = 45 + (i % 3) * 48;
    cm.position.set(cxMid + Math.cos(ang) * rad, cloudBase + (i % 3) * 8, czMid + Math.sin(ang) * rad);
    cm.scale.set(0.8 + (i % 4) * 0.45, 1, 0.7 + ((i + 1) % 3) * 0.4);
    cloudGroup.add(cm);
  }
  parent.add(cloudGroup);
  updaters.push((t) => {
    cloudGroup.position.x = Math.sin(t * 0.04) * 18;
  });
}

// ---------------------------------------------------------------------------
// 3. PvZ Suburban White Picket Fences & Colorful Flowerbeds
// ---------------------------------------------------------------------------

export function buildPvzGardenProps(
  parent: THREE.Group,
  field: CourseField,
  disposables: { dispose(): void }[],
): void {
  const { hole } = field;
  const picketMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.55 });
  const postGeo = new THREE.BoxGeometry(0.22, 1.35, 0.14);
  const railGeo = new THREE.BoxGeometry(4.2, 0.16, 0.1);
  disposables.push(picketMat, postGeo, railGeo);

  // Place crisp white garden picket fence segments flanking the tee box & green apron
  const teeX = hole.teePos[0];
  const teeZ = hole.teePos[1];
  const hdg = field.teeHeading;
  const rightX = Math.cos(hdg);
  const rightZ = Math.sin(hdg);
  const fwdX = Math.sin(hdg);
  const fwdZ = -Math.cos(hdg);

  for (const side of [-1, 1]) {
    for (let seg = 0; seg < 4; seg++) {
      const fx = teeX + rightX * (side * (hole.fairwayWidth * 0.5 + 3.2)) + fwdX * (8 + seg * 16);
      const fz = teeZ + rightZ * (side * (hole.fairwayWidth * 0.5 + 3.2)) + fwdZ * (8 + seg * 16);
      const fy = field.sampleHeight(fx, fz);
      const fg = new THREE.Group();
      fg.position.set(fx, fy, fz);
      fg.rotation.y = -hdg + Math.PI * 0.5;
      for (let p = -2; p <= 2; p++) {
        const post = new THREE.Mesh(postGeo, picketMat);
        post.position.set(p * 0.85, 0.68, 0);
        post.castShadow = true;
        fg.add(post);
      }
      const railTop = new THREE.Mesh(railGeo, picketMat);
      railTop.position.set(0, 1.0, 0.05);
      const railBot = new THREE.Mesh(railGeo, picketMat);
      railBot.position.set(0, 0.42, 0.05);
      fg.add(railTop, railBot);
      parent.add(fg);
    }
  }

  // The lawn's defenders line the whole hole, lane by lane as on the lawn in the game: sunflowers,
  // peashooters and wall-nuts in two rows down both sides of the fairway, all facing the line of play.
  type Spot = { x: number; y: number; z: number; rot: number; kind: 0 | 1 | 2; s: number };
  const spots: Spot[] = [];
  const S = field.samples;
  const halfFw = hole.fairwayWidth * 0.5;
  let walked = 0;
  let nextAt = 14;
  let n = 0;
  for (let i = 1; i < S.length; i++) {
    const a = S[i - 1];
    const b = S[i];
    const seg = Math.hypot(b.x - a.x, b.z - a.z);
    while (walked + seg >= nextAt) {
      const f = (nextAt - walked) / seg;
      const px = a.x + (b.x - a.x) * f;
      const pz = a.z + (b.z - a.z) * f;
      for (const side of [-1, 1]) {
        for (let row = 0; row < 2; row++) {
          const lat = side * (halfFw + 4 + row * 2.6);
          const x = px + -a.tz * lat;
          const z = pz + a.tx * lat;
          if (field.sampleSurface(x, z) !== "rough" || field.greenNormDist(x, z) < 1.5) continue;
          const y = field.sampleHeight(x, z);
          if (y < field.waterLevel + 0.4) continue;
          const kind = ((n + row + (side > 0 ? 1 : 0)) % 4 === 3 ? 2 : (n + row) % 2 === 0 ? 0 : 1) as 0 | 1 | 2;
          spots.push({ x, y, z, rot: Math.atan2(-a.tz * -side, a.tx * -side), kind, s: 1.5 + ((n * 7 + row * 3) % 5) * 0.08 });
        }
      }
      n++;
      nextAt += 11;
    }
    walked += seg;
  }
  if (spots.length === 0) return;

  const mat = (color: number, emissive = 0): THREE.MeshStandardMaterial => {
    const m = new THREE.MeshStandardMaterial({ color, roughness: 0.7, emissive, emissiveIntensity: emissive ? 0.25 : 0 });
    disposables.push(m);
    return m;
  };
  const geo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };
  const stemGeo = geo(new THREE.CylinderGeometry(0.07, 0.1, 1.3, 7));
  stemGeo.translate(0, 0.65, 0);
  const leafGeo = geo(new THREE.SphereGeometry(0.3, 8, 6));
  leafGeo.scale(1.5, 0.25, 0.7);
  leafGeo.translate(0, 0.45, 0);
  const petalGeo = geo(new THREE.CylinderGeometry(0.62, 0.62, 0.1, 14));
  petalGeo.rotateX(Math.PI / 2);
  petalGeo.translate(0, 1.5, 0.05);
  const faceGeo = geo(new THREE.CylinderGeometry(0.36, 0.36, 0.16, 14));
  faceGeo.rotateX(Math.PI / 2);
  faceGeo.translate(0, 1.5, 0.1);
  const headGeo = geo(new THREE.SphereGeometry(0.42, 12, 10));
  headGeo.translate(0, 1.45, 0);
  const snoutGeo = geo(new THREE.CylinderGeometry(0.24, 0.19, 0.42, 10));
  snoutGeo.rotateX(Math.PI / 2);
  snoutGeo.translate(0, 1.45, 0.5);
  const nutGeo = geo(new THREE.SphereGeometry(0.62, 12, 10));
  nutGeo.scale(1, 1.22, 0.9);
  nutGeo.translate(0, 0.74, 0);
  const eyeGeo = geo(new THREE.SphereGeometry(0.09, 6, 5));
  const eyesGeo = (y: number, zf: number, dx: number): THREE.BufferGeometry => {
    const l = eyeGeo.clone();
    l.translate(-dx, y, zf);
    const r = eyeGeo.clone();
    r.translate(dx, y, zf);
    // two tiny spheres as one geometry
    const merged = new THREE.BufferGeometry();
    const lp = l.getAttribute("position");
    const rp = r.getAttribute("position");
    const pos = new Float32Array((lp.count + rp.count) * 3);
    pos.set(lp.array as Float32Array, 0);
    pos.set(rp.array as Float32Array, lp.count * 3);
    merged.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const li = l.getIndex()!;
    const ri = r.getIndex()!;
    const idx = new Uint16Array(li.count + ri.count);
    idx.set(li.array as Uint16Array, 0);
    for (let k = 0; k < ri.count; k++) idx[li.count + k] = ri.array[k] + lp.count;
    merged.setIndex(new THREE.BufferAttribute(idx, 1));
    merged.computeVertexNormals();
    l.dispose();
    r.dispose();
    return geo(merged);
  };
  const green = mat(0x3fae3a);
  const dark = mat(0x111827);
  const parts: [THREE.BufferGeometry, THREE.Material, (k: number) => boolean][] = [
    [stemGeo, green, (k) => k !== 2],
    [leafGeo, green, (k) => k !== 2],
    [petalGeo, mat(0xfbbf24, 0xfbbf24), (k) => k === 0],
    [faceGeo, mat(0x8a5a2b), (k) => k === 0],
    [eyesGeo(1.55, 0.2, 0.13), dark, (k) => k === 0],
    [headGeo, mat(0x5fd35a), (k) => k === 1],
    [snoutGeo, mat(0x4fbf4a), (k) => k === 1],
    [eyesGeo(1.62, 0.36, 0.17), dark, (k) => k === 1],
    [nutGeo, mat(0xb07a3f), (k) => k === 2],
    [eyesGeo(0.95, 0.52, 0.2), dark, (k) => k === 2],
  ];
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const v = new THREE.Vector3();
  const sc = new THREE.Vector3();
  for (const [g, m, use] of parts) {
    const list = spots.filter((sp) => use(sp.kind));
    if (list.length === 0) continue;
    const inst = new THREE.InstancedMesh(g, m, list.length);
    inst.castShadow = true;
    list.forEach((sp, i) => {
      q.setFromAxisAngle(up, sp.rot);
      m4.compose(v.set(sp.x, sp.y, sp.z), q, sc.setScalar(sp.s));
      inst.setMatrixAt(i, m4);
    });
    inst.instanceMatrix.needsUpdate = true;
    parent.add(inst);
  }
}

// ---------------------------------------------------------------------------
// 4. Extended Interactive Features for Minecraft Golf & PvZ Golf
// ---------------------------------------------------------------------------

export function buildExtendedCourseFeature(
  spec: CourseFeatureSpec,
  g: THREE.Group,
  radius: number,
  disposables: { dispose(): void }[],
  field?: CourseField,
): ((t: number) => void) | null {
  if (spec.kind === "slime-pad") {
    // Glowing Translucent Emerald Voxel Slime Bounce Pad!
    const outerGeo = new THREE.BoxGeometry(radius * 1.45, 1.35, radius * 1.45);
    const innerGeo = new THREE.BoxGeometry(radius * 0.9, 0.82, radius * 0.9);
    const outerMat = new THREE.MeshStandardMaterial({
      color: 0x4ade80,
      map: getVoxelBlockTexture("slime") ?? undefined,
      emissive: 0x16a34a,
      emissiveIntensity: 0.3,
      transparent: true,
      opacity: 0.82,
      roughness: 0.22,
    });
    const innerMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.4 });
    disposables.push(outerGeo, innerGeo, outerMat, innerMat);
    const outer = new THREE.Mesh(outerGeo, outerMat);
    outer.position.y = 0.68;
    outer.castShadow = true;
    const inner = new THREE.Mesh(innerGeo, innerMat);
    inner.position.y = 0.68;
    g.add(outer, inner);
    return (t) => {
      outer.scale.y = 1 + Math.sin(t * 4.5 + spec.x) * 0.08;
    };
  }

  if (spec.kind === "tnt-block") {
    // Crisp Pixel-Art Minecraft TNT Block!
    const geo = new THREE.BoxGeometry(2.2, 2.2, 2.2);
    const mat = new THREE.MeshStandardMaterial({
      map: getVoxelBlockTexture("tnt") ?? undefined,
      emissive: 0x7f1d1d,
      emissiveIntensity: 0.16,
      roughness: 0.65,
    });
    disposables.push(geo, mat);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = 1.1;
    mesh.castShadow = true;
    g.add(mesh);
    return (t) => {
      mesh.rotation.y = Math.sin(t * 1.8 + spec.z) * 0.12;
    };
  }

  if (spec.kind === "redstone-boost") {
    // Glowing Redstone Booster Track Pad!
    const padGeo = new THREE.BoxGeometry(spec.width ?? 4.8, 0.42, spec.length ?? 6.4);
    const padMat = new THREE.MeshStandardMaterial({
      map: getVoxelBlockTexture("redstone") ?? undefined,
      emissive: 0xef4444,
      emissiveIntensity: 0.72,
      roughness: 0.3,
    });
    const railGeo = new THREE.BoxGeometry(0.45, 0.56, spec.length ?? 6.4);
    const railMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.8, roughness: 0.25 });
    disposables.push(padGeo, padMat, railGeo, railMat);
    const pad = new THREE.Mesh(padGeo, padMat);
    pad.position.y = 0.22;
    const rL = new THREE.Mesh(railGeo, railMat);
    rL.position.set(-(spec.width ?? 4.8) * 0.38, 0.3, 0);
    const rR = new THREE.Mesh(railGeo, railMat);
    rR.position.set((spec.width ?? 4.8) * 0.38, 0.3, 0);
    g.add(pad, rL, rR);
    return (t) => {
      padMat.emissiveIntensity = 0.55 + Math.sin(t * 5.0) * 0.25;
    };
  }

  if (spec.kind === "voxel-mob") {
    // Cute Blocky Minecraft Creeper or Sheep along the fairway!
    const isCreeper = spec.color !== "#ffffff";
    const bodyCol = isCreeper ? 0x4ade80 : 0xf8fafc;
    const mat = new THREE.MeshStandardMaterial({ color: bodyCol, roughness: 0.75 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.8 });
    const bodyGeo = new THREE.BoxGeometry(1.1, 1.7, 0.8);
    const headGeo = new THREE.BoxGeometry(1.15, 1.15, 1.15);
    const legGeo = new THREE.BoxGeometry(0.45, 0.8, 0.45);
    const eyeGeo = new THREE.BoxGeometry(0.24, 0.24, 0.1);
    disposables.push(mat, darkMat, bodyGeo, headGeo, legGeo, eyeGeo);

    const body = new THREE.Mesh(bodyGeo, mat);
    body.position.y = 1.65;
    body.castShadow = true;
    const head = new THREE.Mesh(headGeo, mat);
    head.position.y = 3.05;
    head.castShadow = true;
    for (const [lx, lz] of [[-0.32, 0.3], [0.32, 0.3], [-0.32, -0.3], [0.32, -0.3]]) {
      const leg = new THREE.Mesh(legGeo, mat);
      leg.position.set(lx, 0.4, lz);
      g.add(leg);
    }
    const eyeL = new THREE.Mesh(eyeGeo, darkMat);
    eyeL.position.set(-0.26, 3.18, 0.56);
    const eyeR = new THREE.Mesh(eyeGeo, darkMat);
    eyeR.position.set(0.26, 3.18, 0.56);
    g.add(body, head, eyeL, eyeR);
    return (t) => {
      head.rotation.y = Math.sin(t * 2.2 + spec.x) * 0.35;
      g.position.y += Math.sin(t * 3.0 + spec.z) * 0.002;
    };
  }

  if (spec.kind === "sunflower") {
    // Cheerful Smiling PvZ Sunflower with Golden Petals!
    const stemMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.65 });
    const faceMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.72 });
    const petalMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xeab308,
      emissiveIntensity: 0.35,
      roughness: 0.4,
    });
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.3 });
    const stemGeo = new THREE.CylinderGeometry(0.18, 0.24, 2.2, 8);
    const faceGeo = new THREE.CylinderGeometry(0.88, 0.88, 0.36, 16);
    faceGeo.rotateX(Math.PI / 2);
    const petalGeo = new THREE.SphereGeometry(0.38, 8, 8);
    const eyeGeo = new THREE.SphereGeometry(0.11, 8, 8);
    disposables.push(stemMat, faceMat, petalMat, eyeMat, stemGeo, faceGeo, petalGeo, eyeGeo);

    const stem = new THREE.Mesh(stemGeo, stemMat);
    stem.position.y = 1.1;
    const head = new THREE.Group();
    head.position.set(0, 2.55, 0);
    const face = new THREE.Mesh(faceGeo, faceMat);
    head.add(face);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const p = new THREE.Mesh(petalGeo, petalMat);
      p.position.set(Math.cos(a) * 1.08, Math.sin(a) * 1.08, -0.05);
      p.scale.set(1.1, 0.68, 0.45);
      p.rotation.z = a;
      head.add(p);
    }
    const eL = new THREE.Mesh(eyeGeo, eyeMat);
    eL.position.set(-0.28, 0.18, 0.2);
    const eR = new THREE.Mesh(eyeGeo, eyeMat);
    eR.position.set(0.28, 0.18, 0.2);
    head.add(eL, eR);
    g.add(stem, head);
    return (t) => {
      head.rotation.z = Math.sin(t * 2.6 + spec.x) * 0.18;
    };
  }

  if (spec.kind === "peashooter") {
    // Classic Bright Green PvZ Peashooter cheering along the fairway!
    const greenMat = new THREE.MeshStandardMaterial({ color: 0x4ade80, roughness: 0.45 });
    const darkGreenMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.55 });
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.25 });
    const stemGeo = new THREE.CylinderGeometry(0.18, 0.24, 1.9, 8);
    const headGeo = new THREE.SphereGeometry(0.85, 14, 12);
    const snoutGeo = new THREE.CylinderGeometry(0.42, 0.28, 0.95, 12);
    snoutGeo.rotateX(Math.PI / 2);
    const eyeGeo = new THREE.SphereGeometry(0.14, 8, 8);
    disposables.push(greenMat, darkGreenMat, eyeMat, stemGeo, headGeo, snoutGeo, eyeGeo);

    const stem = new THREE.Mesh(stemGeo, darkGreenMat);
    stem.position.y = 0.95;
    const head = new THREE.Group();
    head.position.set(0, 2.2, 0);
    const skull = new THREE.Mesh(headGeo, greenMat);
    skull.castShadow = true;
    const snout = new THREE.Mesh(snoutGeo, greenMat);
    snout.position.set(0, -0.05, 0.92);
    const eL = new THREE.Mesh(eyeGeo, eyeMat);
    eL.position.set(-0.32, 0.28, 0.72);
    const eR = new THREE.Mesh(eyeGeo, eyeMat);
    eR.position.set(0.32, 0.28, 0.72);
    head.add(skull, snout, eL, eR);
    g.add(stem, head);
    return (t) => {
      head.rotation.x = Math.sin(t * 3.4 + spec.z) * 0.14;
    };
  }

  if (spec.kind === "wallnut") {
    // Friendly Bouncy Armored PvZ Wall-nut Bumper!
    const nutMat = new THREE.MeshStandardMaterial({ color: 0xb47438, roughness: 0.72 });
    const eyeWhiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 });
    const pupilMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.2 });
    const nutGeo = new THREE.SphereGeometry(1.35, 16, 14);
    const eyeGeo = new THREE.SphereGeometry(0.24, 10, 8);
    const pupilGeo = new THREE.SphereGeometry(0.11, 8, 8);
    disposables.push(nutMat, eyeWhiteMat, pupilMat, nutGeo, eyeGeo, pupilGeo);

    const nut = new THREE.Mesh(nutGeo, nutMat);
    nut.scale.set(0.92, 1.24, 0.85);
    nut.position.y = 1.55;
    nut.castShadow = true;
    const eL = new THREE.Mesh(eyeGeo, eyeWhiteMat);
    eL.position.set(-0.42, 1.85, 1.02);
    const eR = new THREE.Mesh(eyeGeo, eyeWhiteMat);
    eR.position.set(0.42, 1.85, 1.02);
    const pL = new THREE.Mesh(pupilGeo, pupilMat);
    pL.position.set(-0.42, 1.85, 1.22);
    const pR = new THREE.Mesh(pupilGeo, pupilMat);
    pR.position.set(0.42, 1.85, 1.22);
    g.add(nut, eL, eR, pL, pR);
    return (t) => {
      nut.rotation.z = Math.sin(t * 2.2 + spec.x) * 0.06;
    };
  }

  if (spec.kind === "pvz-zombie") {
    // Goofy PvZ Zombie (Conehead or Buckethead) wobbling on fairway shortcuts!
    const skinMat = new THREE.MeshStandardMaterial({ color: 0x84a97c, roughness: 0.78 });
    const coatMat = new THREE.MeshStandardMaterial({ color: 0x5c4738, roughness: 0.84 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.85 });
    const tieMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.5 });
    const isBucket = spec.color === "#94a3b8";
    const hatMat = new THREE.MeshStandardMaterial({
      color: isBucket ? 0x94a3b8 : 0xf97316,
      metalness: isBucket ? 0.75 : 0.1,
      roughness: isBucket ? 0.3 : 0.55,
    });
    const torsoGeo = new THREE.BoxGeometry(0.95, 1.25, 0.55);
    const headGeo = new THREE.SphereGeometry(0.48, 12, 10);
    const armGeo = new THREE.BoxGeometry(0.28, 0.28, 1.15);
    const legGeo = new THREE.BoxGeometry(0.32, 1.1, 0.32);
    const hatGeo = isBucket ? new THREE.CylinderGeometry(0.46, 0.42, 0.72, 12) : new THREE.ConeGeometry(0.48, 1.05, 12);
    disposables.push(skinMat, coatMat, pantsMat, tieMat, hatMat, torsoGeo, headGeo, armGeo, legGeo, hatGeo);

    const body = new THREE.Group();
    const torso = new THREE.Mesh(torsoGeo, coatMat);
    torso.position.y = 1.75;
    torso.castShadow = true;
    const tie = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.7, 0.08), tieMat);
    tie.position.set(0, 1.72, 0.3);
    disposables.push(tie.geometry);
    const head = new THREE.Mesh(headGeo, skinMat);
    head.position.y = 2.75;
    head.castShadow = true;
    const hat = new THREE.Mesh(hatGeo, hatMat);
    hat.position.set(0, 3.35, 0);
    hat.rotation.z = 0.14;
    const armL = new THREE.Mesh(armGeo, coatMat);
    armL.position.set(-0.62, 2.05, 0.55);
    const armR = new THREE.Mesh(armGeo, coatMat);
    armR.position.set(0.62, 2.05, 0.55);
    const legL = new THREE.Mesh(legGeo, pantsMat);
    legL.position.set(-0.26, 0.55, 0);
    const legR = new THREE.Mesh(legGeo, pantsMat);
    legR.position.set(0.26, 0.55, 0);
    body.add(torso, tie, head, hat, armL, armR, legL, legR);
    g.add(body);
    return (t) => {
      body.rotation.z = Math.sin(t * 2.8 + spec.x) * 0.12;
      armL.rotation.x = Math.sin(t * 3.1) * 0.18;
      armR.rotation.x = -Math.sin(t * 3.1) * 0.18;
    };
  }


  if (spec.kind === "horse-jump") {
    // Classic Red & White Striped Equestrian Show-Jumping Hurdle!
    const w = spec.width ?? 5.6;
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 });
    const redMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45 });
    const wingGeo = new THREE.BoxGeometry(0.45, 2.4, 0.9);
    const poleGeo = new THREE.CylinderGeometry(0.12, 0.12, w, 10);
    poleGeo.rotateZ(Math.PI / 2);
    const stripeGeo = new THREE.CylinderGeometry(0.13, 0.13, w * 0.22, 10);
    stripeGeo.rotateZ(Math.PI / 2);
    disposables.push(whiteMat, redMat, wingGeo, poleGeo, stripeGeo);

    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(wingGeo, whiteMat);
      wing.position.set(side * (w * 0.5 + 0.2), 1.2, 0);
      wing.castShadow = true;
      g.add(wing);
    }
    for (const py of [0.8, 1.55]) {
      const pole = new THREE.Mesh(poleGeo, whiteMat);
      pole.position.y = py;
      pole.castShadow = true;
      g.add(pole);
      for (const sx of [-w * 0.28, w * 0.28]) {
        const st = new THREE.Mesh(stripeGeo, redMat);
        st.position.set(sx, py, 0);
        g.add(st);
      }
    }
    return () => {};
  }

  if (spec.kind === "golden-apple") {
    // Sparkling Golden Apple Basket for Bonus Stars!
    const basketMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.85 });
    const appleMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xeab308,
      emissiveIntensity: 0.65,
      metalness: 0.65,
      roughness: 0.2,
    });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.5 });
    const basketGeo = new THREE.CylinderGeometry(1.1, 0.85, 0.95, 12);
    const appleGeo = new THREE.SphereGeometry(0.62, 12, 10);
    const leafGeo = new THREE.BoxGeometry(0.35, 0.14, 0.22);
    disposables.push(basketMat, appleMat, leafMat, basketGeo, appleGeo, leafGeo);

    const basket = new THREE.Mesh(basketGeo, basketMat);
    basket.position.y = 0.48;
    basket.castShadow = true;
    const apple = new THREE.Mesh(appleGeo, appleMat);
    apple.position.y = 1.45;
    const leaf = new THREE.Mesh(leafGeo, leafMat);
    leaf.position.set(0.18, 2.08, 0);
    leaf.rotation.z = 0.4;
    g.add(basket, apple, leaf);
    return (t) => {
      apple.rotation.y = t * 1.8;
      apple.position.y = 1.45 + Math.sin(t * 3.0 + spec.x) * 0.18;
    };
  }

  if (spec.kind === "horse-friend") {
    // Friendly Grazing Pony cheering beside the fairway!
    const coatMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.68 });
    const maneMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.78 });
    const bodyGeo = new THREE.BoxGeometry(0.9, 0.82, 1.85);
    const neckGeo = new THREE.BoxGeometry(0.42, 0.88, 0.48);
    const headGeo = new THREE.BoxGeometry(0.4, 0.4, 0.78);
    const legGeo = new THREE.BoxGeometry(0.2, 1.0, 0.22);
    disposables.push(coatMat, maneMat, bodyGeo, neckGeo, headGeo, legGeo);

    const torso = new THREE.Mesh(bodyGeo, coatMat);
    torso.position.y = 1.4;
    torso.castShadow = true;
    const neckPivot = new THREE.Group();
    neckPivot.position.set(0, 1.65, 0.75);
    const neck = new THREE.Mesh(neckGeo, coatMat);
    neck.position.set(0, 0.35, 0.15);
    neck.rotation.x = 0.45;
    const head = new THREE.Mesh(headGeo, coatMat);
    head.position.set(0, 0.72, 0.48);
    neckPivot.add(neck, head);
    for (const [lx, lz] of [[-0.28, 0.68], [0.28, 0.68], [-0.28, -0.68], [0.28, -0.68]]) {
      const leg = new THREE.Mesh(legGeo, coatMat);
      leg.position.set(lx, 0.5, lz);
      leg.castShadow = true;
      g.add(leg);
    }
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.75, 0.16), maneMat);
    tail.position.set(0, 1.25, -1.0);
    disposables.push(tail.geometry);
    g.add(torso, neckPivot, tail);
    return (t) => {
      neckPivot.rotation.x = Math.sin(t * 2.1 + spec.z) * 0.22;
      tail.rotation.z = Math.sin(t * 4.0) * 0.22;
    };
  }

  if (spec.kind === "robot-booster") {
    // Industrial Conveyor Turbo Pad with hazard-striped rails & animated glowing cyan chevrons!
    const hazardTex = getHazardStripeTexture();
    const railMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: hazardTex ?? undefined, roughness: 0.42, metalness: 0.25 });
    const beltMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.62, metalness: 0.45 });
    const chevMat = new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x06b6d4, emissiveIntensity: 1.0, roughness: 0.18 });
    const w = spec.width ?? 4.6;
    const len = spec.length ?? 9.2;
    const beltGeo = new THREE.BoxGeometry(w, 0.22, len);
    const railGeo = new THREE.BoxGeometry(0.45, 0.46, len);
    const chevGeo = new THREE.BoxGeometry(w * 0.68, 0.08, 0.42);
    disposables.push(railMat, beltMat, chevMat, beltGeo, railGeo, chevGeo);

    const belt = new THREE.Mesh(beltGeo, beltMat);
    belt.position.y = 0.11;
    belt.receiveShadow = true;
    const railL = new THREE.Mesh(railGeo, railMat);
    railL.position.set(-w * 0.5 - 0.18, 0.24, 0);
    const railR = new THREE.Mesh(railGeo, railMat);
    railR.position.set(w * 0.5 + 0.18, 0.24, 0);
    g.add(belt, railL, railR);

    const bars: THREE.Mesh[] = [];
    for (let i = 0; i < 4; i++) {
      const bar = new THREE.Mesh(chevGeo, chevMat);
      bar.position.set(0, 0.25, -len * 0.36 + i * (len * 0.24));
      g.add(bar);
      bars.push(bar);
    }
    if (spec.rot) g.rotation.y = spec.rot;
    return (t) => {
      for (let i = 0; i < bars.length; i++) {
        const u = ((t * 1.4 + i / bars.length) % 1);
        bars[i].position.z = len * 0.42 - u * (len * 0.84);
      }
    };
  }

  if (spec.kind === "robot-battery") {
    // Glowing Spinning Energy Battery Pickup (+100 bonus stars!)
    const capMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.35, metalness: 0.72 });
    const cellMat = new THREE.MeshStandardMaterial({ color: 0x4ade80, emissive: 0x22c55e, emissiveIntensity: 0.88, roughness: 0.2 });
    const ringMat = new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x06b6d4, emissiveIntensity: 0.9, roughness: 0.2 });
    const cellGeo = new THREE.CylinderGeometry(0.68, 0.68, 1.55, 14);
    const capGeo = new THREE.CylinderGeometry(0.74, 0.74, 0.26, 14);
    const nubGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.22, 10);
    const ringGeo = new THREE.TorusGeometry(1.15, 0.08, 8, 20);
    disposables.push(capMat, cellMat, ringMat, cellGeo, capGeo, nubGeo, ringGeo);

    const holder = new THREE.Group();
    holder.position.y = 1.55;
    const cell = new THREE.Mesh(cellGeo, cellMat);
    const topCap = new THREE.Mesh(capGeo, capMat);
    topCap.position.y = 0.82;
    const botCap = new THREE.Mesh(capGeo, capMat);
    botCap.position.y = -0.82;
    const nub = new THREE.Mesh(nubGeo, ringMat);
    nub.position.y = 1.02;
    const halo = new THREE.Mesh(ringGeo, ringMat);
    halo.rotation.x = Math.PI / 2;
    holder.add(cell, topCap, botCap, nub, halo);
    g.add(holder);
    return (t) => {
      holder.rotation.y = t * 2.1;
      holder.position.y = 1.55 + Math.sin(t * 3.4 + spec.x) * 0.24;
      halo.rotation.z = -t * 2.6;
    };
  }

  if (spec.kind === "wacky-robot") {
    // 3 Hilarious Goofy Articulated Running Robot Archetypes that EXPLODE when hit by the golf ball!
    const seed = Math.abs(Math.round(spec.x * 13 + spec.z * 7));
    const archetype = seed % 3; // 0 = Boxy Retro Panic-Bot, 1 = Unicycle Gyro-Bot, 2 = Clanky Tall Walker-Bot
    const palette = [0xef4444, 0xfacc15, 0x06b6d4, 0xf97316, 0x84cc16, 0xa855f7];
    const bodyHex = spec.color ? Number.parseInt(spec.color.replace('#', ''), 16) : palette[seed % palette.length];

    const panelTex = getRobotPanelTexture();
    const robotEnv = getStudioEnvTexture();
    const bodyMat = new THREE.MeshStandardMaterial({ color: bodyHex, map: panelTex ?? undefined, bumpMap: panelTex ?? undefined, bumpScale: 0.9, roughness: 0.28, metalness: 0.38, envMap: robotEnv ?? undefined, envMapIntensity: 1.0 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0xd4dbe4, map: getBrushedMetalTexture() ?? undefined, roughness: 0.22, metalness: 0.85, envMap: robotEnv ?? undefined, envMapIntensity: 1.25 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.36, metalness: 0.7, envMap: robotEnv ?? undefined, envMapIntensity: 0.9 });
    const eyeGlowMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfacc15, emissiveIntensity: 1.15, roughness: 0.16 });
    const cyanGlowMat = new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x06b6d4, emissiveIntensity: 1.1, roughness: 0.16 });
    const hazardTex = getHazardStripeTexture();
    const hazardMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: hazardTex ?? undefined, roughness: 0.42, metalness: 0.22 });
    disposables.push(bodyMat, steelMat, darkMat, eyeGlowMat, cyanGlowMat, hazardMat);

    const bot = new THREE.Group();
    let armL: THREE.Object3D;
    let armR: THREE.Object3D;
    let legL: THREE.Object3D | null = null;
    let legR: THREE.Object3D | null = null;
    let wheel: THREE.Object3D | null = null;
    let antenna: THREE.Object3D;
    let headGroup: THREE.Object3D;

    // ---- AAA detail kit: chrome joints, pressure gauges, blinking LEDs, spring antennas, bolted boots ----
    const jointGeo = new THREE.SphereGeometry(0.21, 16, 12);
    const rivetGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.05, 8);
    const gaugeGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.05, 24);
    const gaugeRimGeo = new THREE.TorusGeometry(0.205, 0.04, 8, 24);
    const needleGeo = new THREE.BoxGeometry(0.03, 0.17, 0.02);
    const ledGeo = new THREE.SphereGeometry(0.065, 12, 8);
    const coilGeo = new THREE.TorusGeometry(0.08, 0.024, 6, 16);
    const tipGeo = new THREE.SphereGeometry(0.15, 16, 12);
    const bootGeo = new THREE.BoxGeometry(0.5, 0.28, 0.68);
    const bootToeGeo = new THREE.SphereGeometry(0.25, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2);
    const pupilGeo2 = new THREE.SphereGeometry(0.1, 12, 10);
    const treadGeo = new THREE.BoxGeometry(0.5, 0.1, 0.16);
    const hubcapGeo = new THREE.CylinderGeometry(0.36, 0.3, 0.08, 20);
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.1, metalness: 1.0, envMap: robotEnv ?? undefined, envMapIntensity: 1.6 });
    const gaugeFaceMat = new THREE.MeshStandardMaterial({ color: 0xfefce8, emissive: 0xfef9c3, emissiveIntensity: 0.35, roughness: 0.35 });
    const needleMat = new THREE.MeshBasicMaterial({ color: 0xdc2626 });
    const rubberMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.88, metalness: 0.05 });
    const pupilMat = new THREE.MeshBasicMaterial({ color: 0x0b1220 });
    const ledMats = [0xef4444, 0x22c55e, 0x38bdf8].map((c) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 1.5, roughness: 0.2 }));
    const tipMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfde047, emissiveIntensity: 1.6, roughness: 0.15 });
    disposables.push(jointGeo, rivetGeo, gaugeGeo, gaugeRimGeo, needleGeo, ledGeo, coilGeo, tipGeo, bootGeo, bootToeGeo, pupilGeo2, treadGeo, hubcapGeo, chromeMat, gaugeFaceMat, needleMat, rubberMat, pupilMat, tipMat, ...ledMats);
    const needles: THREE.Object3D[] = [];
    const tips: THREE.Object3D[] = [];
    const addJoint = (pivot: THREE.Object3D, s = 1): void => {
      const j = new THREE.Mesh(jointGeo, chromeMat);
      j.scale.setScalar(s);
      j.castShadow = true;
      pivot.add(j);
    };
    const addChestKit = (parent: THREE.Object3D, x: number, y: number, z: number, ledX: number, ledY: number): void => {
      const gauge = new THREE.Group();
      gauge.position.set(x, y, z);
      const face = new THREE.Mesh(gaugeGeo, gaugeFaceMat);
      face.rotation.x = Math.PI / 2;
      const rim = new THREE.Mesh(gaugeRimGeo, chromeMat);
      const needlePivot = new THREE.Group();
      needlePivot.position.z = 0.04;
      const needle = new THREE.Mesh(needleGeo, needleMat);
      needle.position.y = 0.07;
      needlePivot.add(needle);
      needles.push(needlePivot);
      gauge.add(face, rim, needlePivot);
      parent.add(gauge);
      for (let k = 0; k < 3; k++) {
        const led = new THREE.Mesh(ledGeo, ledMats[k]);
        led.position.set(ledX + (k - 1) * 0.17, ledY, z);
        parent.add(led);
      }
    };
    const addRivets = (parent: THREE.Object3D, cx: number, cy: number, z: number, hw: number, hh: number): void => {
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const r = new THREE.Mesh(rivetGeo, chromeMat);
        r.rotation.x = Math.PI / 2;
        r.position.set(cx + sx * hw, cy + sy * hh, z);
        parent.add(r);
      }
    };
    const addCoil = (parent: THREE.Object3D, y0: number, turns: number): THREE.Object3D => {
      for (let k = 0; k < turns; k++) {
        const c = new THREE.Mesh(coilGeo, chromeMat);
        c.rotation.x = Math.PI / 2 + (k % 2 ? 0.12 : -0.12);
        c.position.y = y0 + k * 0.065;
        parent.add(c);
      }
      const tip = new THREE.Mesh(tipGeo, tipMat);
      tip.position.y = y0 + turns * 0.065 + 0.1;
      parent.add(tip);
      tips.push(tip);
      return tip;
    };
    const addBoot = (legPivot: THREE.Object3D, y: number): void => {
      const boot = new THREE.Mesh(bootGeo, darkMat);
      boot.position.set(0, y, 0.1);
      boot.castShadow = true;
      const toe = new THREE.Mesh(bootToeGeo, darkMat);
      toe.scale.set(1, 0.55, 0.9);
      toe.position.set(0, y - 0.14, 0.42);
      const sole = new THREE.Mesh(bootGeo, rubberMat);
      sole.scale.set(1.06, 0.28, 1.08);
      sole.position.set(0, y - 0.16, 0.12);
      legPivot.add(boot, toe, sole);
      for (const bx of [-0.16, 0.16]) {
        const bolt = new THREE.Mesh(rivetGeo, chromeMat);
        bolt.rotation.x = Math.PI / 2;
        bolt.position.set(bx, y + 0.02, 0.45);
        legPivot.add(bolt);
      }
    };

    if (archetype === 0) {
      // Archetype 0: Boxy Retro Panic-Bot with spinning spring antenna & big googly glowing eyes!
      const torsoGeo = new THREE.BoxGeometry(1.35, 1.32, 0.96);
      const headGeo = new THREE.BoxGeometry(1.12, 0.92, 0.92);
      const eyeGeo = new THREE.SphereGeometry(0.24, 10, 8);
      const pupilGeo = new THREE.SphereGeometry(0.11, 8, 8);
      const limbGeo = new THREE.BoxGeometry(0.28, 0.98, 0.28);
      const antGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.72, 6);
      const bobGeo = new THREE.SphereGeometry(0.18, 10, 8);
      disposables.push(torsoGeo, headGeo, eyeGeo, pupilGeo, limbGeo, antGeo, bobGeo);

      const torso = new THREE.Mesh(torsoGeo, bodyMat);
      torso.position.y = 1.65;
      torso.castShadow = true;
      const chestStripe = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.34, 0.08), hazardMat);
      chestStripe.position.set(0, 1.62, 0.49);
      disposables.push(chestStripe.geometry);

      headGroup = new THREE.Group();
      headGroup.position.set(0, 2.75, 0);
      const head = new THREE.Mesh(headGeo, steelMat);
      head.castShadow = true;
      const eyeL = new THREE.Mesh(eyeGeo, eyeGlowMat);
      eyeL.position.set(-0.27, 0.08, 0.45);
      const eyeR = new THREE.Mesh(eyeGeo, eyeGlowMat);
      eyeR.position.set(0.27, 0.14, 0.45); // slightly crooked goofy eyes!
      const pupL = new THREE.Mesh(pupilGeo, darkMat);
      pupL.position.set(-0.27, 0.08, 0.64);
      const pupR = new THREE.Mesh(pupilGeo, darkMat);
      pupR.position.set(0.27, 0.14, 0.64);
      antenna = new THREE.Group();
      antenna.position.set(0, 0.52, 0);
      const stalk = new THREE.Mesh(antGeo, steelMat);
      stalk.position.y = 0.34;
      const bob = new THREE.Mesh(bobGeo, cyanGlowMat);
      bob.position.y = 0.74;
      antenna.add(stalk, bob);
      headGroup.add(head, eyeL, eyeR, pupL, pupR, antenna);

      const armLPivot = new THREE.Group(); armLPivot.position.set(-0.84, 2.1, 0);
      const armLM = new THREE.Mesh(limbGeo, steelMat); armLM.position.y = -0.42; armLPivot.add(armLM);
      const armRPivot = new THREE.Group(); armRPivot.position.set(0.84, 2.1, 0);
      const armRM = new THREE.Mesh(limbGeo, steelMat); armRM.position.y = -0.42; armRPivot.add(armRM);
      const legLPivot = new THREE.Group(); legLPivot.position.set(-0.38, 1.0, 0);
      const legLM = new THREE.Mesh(limbGeo, darkMat); legLM.position.y = -0.48; legLPivot.add(legLM);
      const legRPivot = new THREE.Group(); legRPivot.position.set(0.38, 1.0, 0);
      const legRM = new THREE.Mesh(limbGeo, darkMat); legRM.position.y = -0.48; legRPivot.add(legRM);
      armL = armLPivot; armR = armRPivot; legL = legLPivot; legR = legRPivot;
      stalk.visible = false;
      addCoil(antenna, 0.02, 9);
      bob.visible = false;
      addJoint(armLPivot); addJoint(armRPivot); addJoint(legLPivot, 0.95); addJoint(legRPivot, 0.95);
      addBoot(legLPivot, -0.9); addBoot(legRPivot, -0.9);
      addChestKit(bot, -0.3, 2.04, 0.5, 0.3, 2.04);
      addRivets(bot, 0, 1.65, 0.49, 0.58, 0.56);
      bot.add(torso, chestStripe, headGroup, armL, armR, legL, legR);
    } else if (archetype === 1) {
      // Archetype 1: One-Wheeled Unicycle Panic-Bot waving arms wildly!
      const wheelGeo = new THREE.TorusGeometry(0.56, 0.22, 10, 18);
      const hubGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.34, 12);
      const bodyGeo = new THREE.CylinderGeometry(0.72, 0.52, 1.45, 14);
      const visorGeo = new THREE.BoxGeometry(1.12, 0.38, 0.42);
      const armGeo = new THREE.BoxGeometry(0.24, 1.05, 0.24);
      const antGeo = new THREE.ConeGeometry(0.22, 0.62, 8);
      disposables.push(wheelGeo, hubGeo, bodyGeo, visorGeo, armGeo, antGeo);

      const wheelGrp = new THREE.Group();
      wheelGrp.position.y = 0.72;
      const tire = new THREE.Mesh(wheelGeo, darkMat);
      tire.rotation.y = Math.PI / 2;
      const hub = new THREE.Mesh(hubGeo, hazardMat);
      hub.rotation.z = Math.PI / 2;
      wheelGrp.add(tire, hub);
      wheel = wheelGrp;

      const body = new THREE.Mesh(bodyGeo, bodyMat);
      body.position.y = 1.95;
      body.castShadow = true;
      headGroup = new THREE.Group();
      headGroup.position.set(0, 2.38, 0);
      const visor = new THREE.Mesh(visorGeo, cyanGlowMat);
      visor.position.set(0, 0.05, 0.56);
      antenna = new THREE.Mesh(antGeo, eyeGlowMat);
      antenna.position.set(0, 0.68, 0);
      headGroup.add(visor, antenna);

      const armLPivot = new THREE.Group(); armLPivot.position.set(-0.82, 2.25, 0);
      const armLM = new THREE.Mesh(armGeo, steelMat); armLM.position.y = 0.38; armLPivot.add(armLM);
      const armRPivot = new THREE.Group(); armRPivot.position.set(0.82, 2.25, 0);
      const armRM = new THREE.Mesh(armGeo, steelMat); armRM.position.y = 0.38; armRPivot.add(armRM);
      armL = armLPivot; armR = armRPivot;
      antenna.position.y = 0.95;
      addCoil(headGroup, 0.3, 5);
      for (const px of [-0.26, 0.26]) {
        const pup = new THREE.Mesh(pupilGeo2, pupilMat);
        pup.scale.set(1, 1, 0.45);
        pup.position.set(px, 0.05, 0.78);
        headGroup.add(pup);
      }
      for (const hx of [-0.2, 0.2]) {
        const cap = new THREE.Mesh(hubcapGeo, chromeMat);
        cap.rotation.z = Math.PI / 2;
        cap.position.x = hx;
        wheelGrp.add(cap);
      }
      for (let k = 0; k < 14; k++) {
        const a = (k / 14) * Math.PI * 2;
        const tread = new THREE.Mesh(treadGeo, rubberMat);
        tread.position.set(0, Math.sin(a) * 0.76, Math.cos(a) * 0.76);
        tread.rotation.x = -a;
        wheelGrp.add(tread);
      }
      addJoint(armLPivot); addJoint(armRPivot);
      addChestKit(bot, 0, 2.25, 0.67, 0, 1.86);
      bot.add(wheelGrp, body, headGroup, armL, armR);
    } else {
      // Archetype 2: Clanky Tall Walker-Bot with hazard-striped chest & oversized scissor-legs!
      const legGeo = new THREE.BoxGeometry(0.28, 1.48, 0.32);
      const torsoGeo = new THREE.BoxGeometry(1.18, 1.55, 0.92);
      const headGeo = new THREE.CylinderGeometry(0.55, 0.58, 0.85, 12);
      const eyeGeo = new THREE.BoxGeometry(0.85, 0.28, 0.22);
      const armGeo = new THREE.BoxGeometry(0.26, 1.12, 0.26);
      const antGeo = new THREE.CylinderGeometry(0.04, 0.04, 0.68, 6);
      disposables.push(legGeo, torsoGeo, headGeo, eyeGeo, armGeo, antGeo);

      const torso = new THREE.Mesh(torsoGeo, hazardMat);
      torso.position.y = 2.15;
      torso.castShadow = true;
      headGroup = new THREE.Group();
      headGroup.position.set(0, 3.35, 0);
      const head = new THREE.Mesh(headGeo, bodyMat);
      head.castShadow = true;
      const visor = new THREE.Mesh(eyeGeo, eyeGlowMat);
      visor.position.set(0, 0.06, 0.48);
      antenna = new THREE.Group();
      antenna.position.y = 0.45;
      const aL = new THREE.Mesh(antGeo, steelMat); aL.position.set(-0.24, 0.3, 0); aL.rotation.z = 0.22;
      const aR = new THREE.Mesh(antGeo, steelMat); aR.position.set(0.24, 0.3, 0); aR.rotation.z = -0.22;
      antenna.add(aL, aR);
      headGroup.add(head, visor, antenna);

      const armLPivot = new THREE.Group(); armLPivot.position.set(-0.76, 2.65, 0);
      const armLM = new THREE.Mesh(armGeo, steelMat); armLM.position.y = -0.45; armLPivot.add(armLM);
      const armRPivot = new THREE.Group(); armRPivot.position.set(0.76, 2.65, 0);
      const armRM = new THREE.Mesh(armGeo, steelMat); armRM.position.y = -0.45; armRPivot.add(armRM);
      const legLPivot = new THREE.Group(); legLPivot.position.set(-0.36, 1.42, 0);
      const legLM = new THREE.Mesh(legGeo, darkMat); legLM.position.y = -0.7; legLPivot.add(legLM);
      const legRPivot = new THREE.Group(); legRPivot.position.set(0.36, 1.42, 0);
      const legRM = new THREE.Mesh(legGeo, darkMat); legRM.position.y = -0.7; legRPivot.add(legRM);
      armL = armLPivot; armR = armRPivot; legL = legLPivot; legR = legRPivot;
      for (const a of [aL, aR]) {
        const tip = new THREE.Mesh(tipGeo, tipMat);
        tip.position.y = 0.4;
        a.add(tip);
        tips.push(tip);
      }
      for (const px of [-0.2, 0.2]) {
        const pup = new THREE.Mesh(pupilGeo2, pupilMat);
        pup.scale.set(1, 1, 0.45);
        pup.position.set(px, 0.06, 0.6);
        headGroup.add(pup);
      }
      addJoint(armLPivot, 1.05); addJoint(armRPivot, 1.05); addJoint(legLPivot, 1.1); addJoint(legRPivot, 1.1);
      addBoot(legLPivot, -1.34); addBoot(legRPivot, -1.34);
      addChestKit(bot, -0.28, 2.58, 0.47, 0.22, 2.58);
      addRivets(bot, 0, 2.15, 0.47, 0.52, 0.7);
      bot.add(torso, headGroup, armL, armR, legL, legR);
    }

    // Scale slightly larger so goofy robots read super clearly right from the tee box!
    bot.scale.setScalar(1.22);
    g.add(bot);

    // Soft grounded contact shadow that follows the robot and reacts to its bounce
    const cShTex = getContactShadowTexture();
    const cShMat = new THREE.MeshBasicMaterial({ map: cShTex ?? undefined, transparent: true, depthWrite: false, opacity: 0.7, polygonOffset: true, polygonOffsetFactor: -2 });
    const cShGeo = new THREE.PlaneGeometry(3.3, 3.3);
    disposables.push(cShMat, cShGeo);
    const contactShadow = new THREE.Mesh(cShGeo, cShMat);
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.y = 0.06;
    contactShadow.renderOrder = 1;
    g.add(contactShadow);

    // Live figure-8 / zig-zag running patrol across & beside the fairway!
    const baseX = spec.x;
    const baseZ = spec.z;
    const patrolAmpX = spec.width ?? (5.5 + (seed % 5) * 1.1);
    const patrolAmpZ = spec.length ?? (3.2 + (seed % 4) * 0.9);
    const speed = 0.72 + (seed % 5) * 0.14;
    const phase = (seed % 11) * 0.58;
    let prevX = baseX;
    let prevZ = baseZ;

    return (t) => {
      const ang = t * speed + phase;
      const rx = baseX + Math.sin(ang) * patrolAmpX;
      const rz = baseZ + Math.sin(ang * 2.0) * patrolAmpZ * 0.55;
      const ry = field ? field.sampleHeight(rx, rz) : g.position.y;
      g.position.set(rx, ry, rz);

      const dx = rx - prevX;
      const dz = rz - prevZ;
      if (dx * dx + dz * dz > 1e-6) {
        g.rotation.y = Math.atan2(dx, dz);
      }
      prevX = rx;
      prevZ = rz;

      const stride = t * (8.5 + (seed % 3) * 1.5) + phase;
      bot.position.y = Math.abs(Math.sin(stride)) * (archetype === 1 ? 0.18 : 0.34);
      bot.rotation.z = Math.sin(stride) * (archetype === 1 ? 0.22 : 0.12);
      headGroup.rotation.y = Math.sin(t * 4.2 + phase) * 0.35;
      const lift = bot.position.y;
      contactShadow.scale.setScalar(1 - lift * 0.55);
      cShMat.opacity = 0.72 - lift * 0.9;
      for (let k = 0; k < ledMats.length; k++) ledMats[k].emissiveIntensity = Math.sin(t * 7.0 + k * 2.1 + phase) > 0.1 ? 2.2 : 0.25;
      for (let k = 0; k < needles.length; k++) needles[k].rotation.z = Math.sin(t * 2.6 + phase + k) * 1.1 + Math.sin(t * 17 + phase) * 0.08;
      for (let k = 0; k < tips.length; k++) tips[k].scale.setScalar(0.9 + Math.sin(t * 6 + k + phase) * 0.18);
      antenna.rotation.z = Math.sin(t * 11.0 + phase) * 0.35;
      if (legL && legR) {
        legL.rotation.x = Math.sin(stride) * 0.85;
        legR.rotation.x = -Math.sin(stride) * 0.85;
        armL.rotation.x = -Math.sin(stride) * 0.95 - 0.35;
        armR.rotation.x = Math.sin(stride) * 0.95 - 0.35;
      } else if (wheel) {
        wheel.rotation.x = t * 10.5;
        armL.rotation.z = 0.55 + Math.sin(stride * 1.3) * 0.55;
        armR.rotation.z = -0.55 - Math.sin(stride * 1.3) * 0.55;
      }
    };
  }

  return null;
}
