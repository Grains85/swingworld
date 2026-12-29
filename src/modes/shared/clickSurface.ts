import * as THREE from "three";

/** Objects the click ray passes through to the scenery behind them. */
const IGNORED_NAME = /sky|cloud|backdrop|horizon|atmosphere|shadow|particle|spark|confetti|smoke|dust|spray|trail|aim|marker|reticle|cursor|preview|guide|helper|hud|overlay|ready.?ring|target.?ring|golf.?ball|^ball$|ball.?trail|^tee$|grass|flower|foliage|leaves|leaf|weed|reed|petal|blade/i;
const TERRAIN_NAME = /ground|terrain|landscape|hill|mountain|fairway|lawn|pathway|^path|road|track|floor|water|pond|lake|stream|river|bridge|ribbon|wornpatch/i;

type AnyObj = THREE.Object3D & {
  isMesh?: boolean; isSkinnedMesh?: boolean; isInstancedMesh?: boolean; isSprite?: boolean;
  isPoints?: boolean; isLine?: boolean; isCamera?: boolean; isHelper?: boolean; isBatchedMesh?: boolean;
};

function nameIgnored(o: THREE.Object3D): boolean {
  const u = o.userData ?? {};
  if (u.sky || u.ignoreClick || u.noClick || u.passThrough || u.marker || u.hud) return true;
  const a = o as AnyObj;
  if (a.isSprite || a.isPoints || a.isLine || a.isCamera || a.isHelper) return true;
  if (/Helper/.test(o.type)) return true;
  return IGNORED_NAME.test(o.name || "");
}

/** Whether this mesh is drawn as a solid, steady surface now. */
export function solidSurface(o: THREE.Object3D): boolean {
  const mesh = o as THREE.Mesh;
  if (!mesh.isMesh || !mesh.material) return false;
  for (let p: THREE.Object3D | null = o; p; p = p.parent) {
    if (!p.visible || nameIgnored(p)) return false;
  }
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  return mats.some((m) => m && m.visible !== false && m.colorWrite !== false &&
    !(m as THREE.ShadowMaterial).isShadowMaterial &&
    m.depthTest !== false &&
    m.blending === THREE.NormalBlending &&
    m.opacity >= 0.95 &&
    !(m.transparent && (m.opacity < 1 || !m.depthWrite)) &&
    !(m.alphaTest > 0 && (m as THREE.MeshStandardMaterial).alphaMap) &&
    m.type !== "MeshDepthMaterial");
}

/** Water can be clicked like the ground under it, even when it is drawn slightly transparent. */
function waterSurface(m: THREE.Mesh): boolean {
  for (let p: THREE.Object3D | null = m; p; p = p.parent) if (/water|pond|lake|stream|river/i.test(p.name || "")) return true;
  return false;
}

const size = new THREE.Vector3();
function isTerrain(m: THREE.Mesh): boolean {
  const u = m.userData ?? {};
  if (u.ground || u.terrain || u.clickSurface) return true;
  const a = m as AnyObj;
  if (a.isSkinnedMesh) return false;
  for (let p: THREE.Object3D | null = m; p; p = p.parent) {
    if (/tree|woodland|bush|shrub|dressing|details|framing|fence|^Horse/i.test(p.name || "")) return false;
  }
  const g = m.geometry;
  if (!g?.attributes.position) return false;
  if (!g.boundingBox) g.computeBoundingBox();
  if (!g.boundingBox) return false;
  const box = g.boundingBox.clone().applyMatrix4(m.matrixWorld);
  box.getSize(size);
  const horizontal = Math.max(size.x, size.z);
  if (a.isInstancedMesh) return false;
  // enclosing domes and panorama cylinders
  if ((g.type === "SphereGeometry" || g.type === "CylinderGeometry") && horizontal > 100) return false;
  if (m.renderOrder < 0) return false;
  const named = TERRAIN_NAME.test(m.name || "");
  if (/DodecahedronGeometry|IcosahedronGeometry|OctahedronGeometry|ConeGeometry|SphereGeometry|CapsuleGeometry|TorusGeometry|RingGeometry/.test(g.type) && !named) return false;
  if (named && horizontal >= 2) return true;
  // broad, mostly flat ground, paths and tracks; tall or compact meshes are trees and props
  if (size.y <= 0.6 && horizontal >= 2.5) return true;
  if (size.x >= 20 && size.z >= 20 && (g.type === "PlaneGeometry" || g.type === "BufferGeometry")) {
    // merged scenery can also be broad: keep only meshes whose triangles mostly face upwards
    return mostlyUpward(g);
  }
  return false;
}

function mostlyUpward(g: THREE.BufferGeometry): boolean {
  const p = g.attributes.position;
  const idx = g.index;
  const n = Math.floor((idx ? idx.count : p.count) / 3);
  if (!n) return false;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  let up = 0, all = 0;
  const step = Math.max(1, Math.floor(n / 400));
  for (let t = 0; t < n; t += step) {
    a.fromBufferAttribute(p, idx ? idx.getX(t * 3) : t * 3);
    b.fromBufferAttribute(p, idx ? idx.getX(t * 3 + 1) : t * 3 + 1);
    c.fromBufferAttribute(p, idx ? idx.getX(t * 3 + 2) : t * 3 + 2);
    b.sub(a); c.sub(a); b.cross(c);
    const area = b.length();
    all += area;
    if (area > 0 && Math.abs(b.y) / area > 0.5) up += area;
  }
  return all > 0 && up / all > 0.65;
}

// ---- triangle acceleration, cached per geometry

type Node = { min: number[]; max: number[]; l: number; r: number; s: number; e: number };
type Tree = { nodes: Node[]; tris: Uint32Array; version: number; index: THREE.BufferAttribute | null; position?: THREE.BufferAttribute | THREE.InterleavedBufferAttribute; array?: unknown; indexVersion?: number };

const trees = new WeakMap<THREE.BufferGeometry, Tree>();

function triangleCount(g: THREE.BufferGeometry): number {
  const p = g.attributes.position;
  return p ? Math.floor((g.index ? g.index.count : p.count) / 3) : 0;
}

function vertex(g: THREE.BufferGeometry, i: number): number {
  return g.index ? g.index.getX(i) : i;
}

function buildTree(g: THREE.BufferGeometry): Tree {
  const p = g.attributes.position;
  const n = triangleCount(g);
  const tris = new Uint32Array(n);
  // six values per triangle: min xyz, max xyz
  const bounds = new Float32Array(n * 6);
  const direct = !(p as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute && !p.normalized && p.itemSize === 3;
  const arr = p.array as ArrayLike<number>;
  const index = g.index;
  for (let t = 0; t < n; t++) {
    tris[t] = t;
    const a = index ? index.getX(t * 3) : t * 3;
    const b = index ? index.getX(t * 3 + 1) : t * 3 + 1;
    const c = index ? index.getX(t * 3 + 2) : t * 3 + 2;
    let ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number;
    if (direct) {
      ax = arr[a * 3]; ay = arr[a * 3 + 1]; az = arr[a * 3 + 2];
      bx = arr[b * 3]; by = arr[b * 3 + 1]; bz = arr[b * 3 + 2];
      cx = arr[c * 3]; cy = arr[c * 3 + 1]; cz = arr[c * 3 + 2];
    } else {
      ax = p.getX(a); ay = p.getY(a); az = p.getZ(a);
      bx = p.getX(b); by = p.getY(b); bz = p.getZ(b);
      cx = p.getX(c); cy = p.getY(c); cz = p.getZ(c);
    }
    const o = t * 6;
    bounds[o] = Math.min(ax, bx, cx); bounds[o + 1] = Math.min(ay, by, cy); bounds[o + 2] = Math.min(az, bz, cz);
    bounds[o + 3] = Math.max(ax, bx, cx); bounds[o + 4] = Math.max(ay, by, cy); bounds[o + 5] = Math.max(az, bz, cz);
  }
  const nodes: Node[] = [];
  const build = (s: number, e: number): number => {
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let i = s; i < e; i++) {
      const o = tris[i] * 6;
      if (bounds[o] < x0) x0 = bounds[o];
      if (bounds[o + 1] < y0) y0 = bounds[o + 1];
      if (bounds[o + 2] < z0) z0 = bounds[o + 2];
      if (bounds[o + 3] > x1) x1 = bounds[o + 3];
      if (bounds[o + 4] > y1) y1 = bounds[o + 4];
      if (bounds[o + 5] > z1) z1 = bounds[o + 5];
    }
    const id = nodes.length;
    const node: Node = { min: [x0, y0, z0], max: [x1, y1, z1], l: -1, r: -1, s, e };
    nodes.push(node);
    if (e - s <= 32) return id;
    const ex = x1 - x0, ey = y1 - y0, ez = z1 - z0;
    const axis = ex >= ey && ex >= ez ? 0 : ey >= ez ? 1 : 2;
    const split = axis === 0 ? x0 + x1 : axis === 1 ? y0 + y1 : z0 + z1;
    let i = s, j = e - 1;
    while (i <= j) {
      const o = tris[i] * 6 + axis;
      if (bounds[o] + bounds[o + 3] < split) i++;
      else { const t = tris[i]; tris[i] = tris[j]; tris[j] = t; j--; }
    }
    let mid = i;
    if (mid - s < (e - s) * 0.05 || e - mid < (e - s) * 0.05) {
      // unbalanced split: partition by sampling a few centres
      let lo = Infinity, hi = -Infinity;
      const step = Math.max(1, Math.floor((e - s) / 32));
      for (let k = s; k < e; k += step) {
        const o = tris[k] * 6 + axis, c = bounds[o] + bounds[o + 3];
        if (c < lo) lo = c; if (c > hi) hi = c;
      }
      const alt = (lo + hi) / 2;
      i = s; j = e - 1;
      while (i <= j) {
        const o = tris[i] * 6 + axis;
        if (bounds[o] + bounds[o + 3] < alt) i++;
        else { const t = tris[i]; tris[i] = tris[j]; tris[j] = t; j--; }
      }
      mid = i;
      if (mid - s < (e - s) * 0.05 || e - mid < (e - s) * 0.05) mid = (s + e) >> 1;
    }
    node.l = build(s, mid);
    node.r = build(mid, e);
    return id;
  };
  if (n) build(0, n);
  const version = (p as THREE.BufferAttribute).version ?? 0;
  return { nodes, tris, version, index: g.index, position: p, array: p.array, indexVersion: g.index?.version ?? 0 };
}

function treeOf(g: THREE.BufferGeometry): Tree {
  let t = trees.get(g);
  const p = g.attributes.position as THREE.BufferAttribute;
  if (!t || t.index !== g.index || t.version !== (p.version ?? 0) || t.tris.length !== triangleCount(g) ||
      t.position !== p || t.array !== p.array || t.indexVersion !== (g.index?.version ?? 0)) {
    t = buildTree(g);
    trees.set(g, t);
  }
  return t;
}

function hitsBox(ray: THREE.Ray, min: number[], max: number[], limit: number): boolean {
  let near = 0, far = limit;
  for (let k = 0; k < 3; k++) {
    const o = k === 0 ? ray.origin.x : k === 1 ? ray.origin.y : ray.origin.z;
    const d = k === 0 ? ray.direction.x : k === 1 ? ray.direction.y : ray.direction.z;
    if (Math.abs(d) < 1e-12) {
      if (o < min[k] || o > max[k]) return false;
    } else {
      let t1 = (min[k] - o) / d, t2 = (max[k] - o) / d;
      if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
      if (t1 > near) near = t1;
      if (t2 < far) far = t2;
      if (near > far) return false;
    }
  }
  return true;
}

// Horses: one oriented volume per bone, following the current pose.
type BoneVolume = { bone: number; center: THREE.Vector3; radius: THREE.Vector3 };
type SkinCache = { volumes: BoneVolume[]; index: THREE.BufferAttribute | null };
const skinCaches = new WeakMap<THREE.SkinnedMesh, SkinCache>();
const skinGeometry = new WeakMap<object, { volumes: BoneVolume[]; bind: string }>();

function skinCache(mesh: THREE.SkinnedMesh): SkinCache {
  const g = mesh.geometry;
  const old = skinCaches.get(mesh);
  if (old && old.index === g.index) return old;
  const p = g.attributes.position;
  const key = p.array as object;
  const bind = mesh.bindMatrix.elements.map((v) => +v.toFixed(5)).join(",") + "|" + mesh.skeleton.boneInverses.length + "|" +
    (mesh.skeleton.boneInverses[0]?.elements.map((v) => +v.toFixed(4)).join(",") ?? "");
  const shared = skinGeometry.get(key);
  if (shared && shared.bind === bind) {
    const c = { volumes: shared.volumes, index: g.index };
    skinCaches.set(mesh, c);
    return c;
  }
  const si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
  const count = mesh.skeleton.bones.length;
  const boxes = new Float64Array(count * 6);
  for (let b = 0; b < count; b++) {
    boxes[b * 6] = boxes[b * 6 + 1] = boxes[b * 6 + 2] = Infinity;
    boxes[b * 6 + 3] = boxes[b * 6 + 4] = boxes[b * 6 + 5] = -Infinity;
  }
  const transforms = mesh.skeleton.boneInverses.map((inv) => new THREE.Matrix4().multiplyMatrices(inv, mesh.bindMatrix).elements);
  const step = Math.max(1, Math.floor(p.count / 12000));
  const siArr = si.array as ArrayLike<number>, swArr = sw.array as ArrayLike<number>;
  const direct = !(p as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute && !p.normalized && p.itemSize === 3;
  const skinDirect = !(si as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute &&
    !(sw as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute && si.itemSize === 4 && sw.itemSize === 4;
  const arr = p.array as ArrayLike<number>;
  for (let v = 0; v < p.count; v += step) {
    let bone = 0, best = -1;
    for (let k = 0; k < 4; k++) {
      const w = skinDirect ? swArr[v * 4 + k] : sw.getComponent(v, k);
      if (w > best) { best = w; bone = skinDirect ? siArr[v * 4 + k] : si.getComponent(v, k); }
    }
    const e = transforms[bone];
    if (!e) continue;
    const x = direct ? arr[v * 3] : p.getX(v), y = direct ? arr[v * 3 + 1] : p.getY(v), z = direct ? arr[v * 3 + 2] : p.getZ(v);
    const X = e[0] * x + e[4] * y + e[8] * z + e[12];
    const Y = e[1] * x + e[5] * y + e[9] * z + e[13];
    const Z = e[2] * x + e[6] * y + e[10] * z + e[14];
    const o = bone * 6;
    if (X < boxes[o]) boxes[o] = X; if (X > boxes[o + 3]) boxes[o + 3] = X;
    if (Y < boxes[o + 1]) boxes[o + 1] = Y; if (Y > boxes[o + 4]) boxes[o + 4] = Y;
    if (Z < boxes[o + 2]) boxes[o + 2] = Z; if (Z > boxes[o + 5]) boxes[o + 5] = Z;
  }
  const volumes: BoneVolume[] = [];
  for (let b = 0; b < count; b++) {
    const o = b * 6;
    if (!Number.isFinite(boxes[o])) continue;
    volumes.push({
      bone: b,
      center: new THREE.Vector3((boxes[o] + boxes[o + 3]) / 2, (boxes[o + 1] + boxes[o + 4]) / 2, (boxes[o + 2] + boxes[o + 5]) / 2),
      radius: new THREE.Vector3(Math.max(1e-6, (boxes[o + 3] - boxes[o]) * 0.55), Math.max(1e-6, (boxes[o + 4] - boxes[o + 1]) * 0.55), Math.max(1e-6, (boxes[o + 5] - boxes[o + 2]) * 0.55)),
    });
  }
  skinGeometry.set(key, { volumes, bind });
  const c = { volumes, index: g.index };
  skinCaches.set(mesh, c);
  return c;
}

const boneInv = new THREE.Matrix4();
const toWorld = new THREE.Matrix4();
function castSkinned(mesh: THREE.SkinnedMesh, rc: THREE.Raycaster, out: THREE.Intersection[]): void {
  const sc = skinCache(mesh);
  let best = Infinity;
  for (const v of sc.volumes) {
    const bone = mesh.skeleton.bones[v.bone];
    if (!bone) continue;
    toWorld.multiplyMatrices(mesh.matrixWorld, mesh.bindMatrixInverse).multiply(bone.matrixWorld);
    boneInv.copy(toWorld).invert();
    const o = rc.ray.origin.clone().applyMatrix4(boneInv).sub(v.center).divide(v.radius);
    const d = rc.ray.origin.clone().add(rc.ray.direction).applyMatrix4(boneInv).sub(v.center).divide(v.radius).sub(o);
    const aa = d.dot(d), bb = 2 * o.dot(d), cc = o.dot(o) - 1;
    if (aa < 1e-20) continue;
    const disc = bb * bb - 4 * aa * cc;
    if (disc < 0) continue;
    const root = Math.sqrt(disc);
    let t = (-bb - root) / (2 * aa);
    if (t < rc.near) t = (-bb + root) / (2 * aa);
    if (t >= rc.near && t <= rc.far && t < best) best = t;
  }
  if (best < Infinity) {
    out.push({
      distance: best, point: rc.ray.at(best, new THREE.Vector3()), object: mesh,
      face: { a: 0, b: 0, c: 0, normal: rc.ray.direction.clone().negate(), materialIndex: 0 },
    });
  }
}

const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
const HIT = new THREE.Vector3(), N1 = new THREE.Vector3(), N2 = new THREE.Vector3();

function faceMaterial(mesh: THREE.Mesh, t: number): THREE.Material | null {
  if (!Array.isArray(mesh.material)) return mesh.material;
  const i = t * 3;
  for (const gr of mesh.geometry.groups) {
    if (i >= gr.start && i < gr.start + gr.count) return mesh.material[gr.materialIndex ?? 0] ?? null;
  }
  return null;
}

// ---- instanced scenery: bounding boxes of the individual instances, in the mesh's own space

type InstanceCache = { tree: Tree; version: number; count: number; geometry: THREE.BufferGeometry; geometryVersion: number };
const instanceCaches = new WeakMap<THREE.InstancedMesh, InstanceCache>();
const instanceDummy = new THREE.Mesh();

function instanceTree(mesh: THREE.InstancedMesh): Tree {
  const g = mesh.geometry;
  const pos = g.attributes.position as THREE.BufferAttribute;
  const old = instanceCaches.get(mesh);
  if (old && old.version === mesh.instanceMatrix.version && old.count === mesh.count &&
      old.geometry === g && old.geometryVersion === (pos.version ?? 0)) return old.tree;
  if (!g.boundingBox) g.computeBoundingBox();
  const gb = g.boundingBox ?? new THREE.Box3();
  const n = mesh.count;
  const bounds = new Float32Array(n * 6);
  const tris = new Uint32Array(n);
  const matrix = new THREE.Matrix4();
  for (let i = 0; i < n; i++) {
    tris[i] = i;
    mesh.getMatrixAt(i, matrix);
    const e = matrix.elements;
    // zero-sized or hidden instances still get a harmless box
    for (let k = 0; k < 3; k++) {
      let lo = e[12 + k], hi = e[12 + k];
      for (let j = 0; j < 3; j++) {
        const a = e[j * 4 + k] * (j === 0 ? gb.min.x : j === 1 ? gb.min.y : gb.min.z);
        const b = e[j * 4 + k] * (j === 0 ? gb.max.x : j === 1 ? gb.max.y : gb.max.z);
        lo += Math.min(a, b); hi += Math.max(a, b);
      }
      bounds[i * 6 + k] = lo; bounds[i * 6 + k + 3] = hi;
    }
  }
  const nodes: Node[] = [];
  const build = (s: number, end: number): number => {
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let i = s; i < end; i++) {
      const o = tris[i] * 6;
      for (let k = 0; k < 3; k++) {
        if (bounds[o + k] < min[k]) min[k] = bounds[o + k];
        if (bounds[o + k + 3] > max[k]) max[k] = bounds[o + k + 3];
      }
    }
    const id = nodes.length;
    nodes.push({ min, max, l: -1, r: -1, s, e: end });
    if (end - s <= 8) return id;
    // split on the spread of centres
    let axis = 0, spread = -1;
    const cmin = [Infinity, Infinity, Infinity], cmax = [-Infinity, -Infinity, -Infinity];
    for (let i = s; i < end; i++) {
      const o = tris[i] * 6;
      for (let k = 0; k < 3; k++) {
        const c = bounds[o + k] + bounds[o + k + 3];
        if (c < cmin[k]) cmin[k] = c;
        if (c > cmax[k]) cmax[k] = c;
      }
    }
    for (let k = 0; k < 3; k++) if (cmax[k] - cmin[k] > spread) { spread = cmax[k] - cmin[k]; axis = k; }
    const split = (cmin[axis] + cmax[axis]) / 2;
    let i = s, j = end - 1;
    while (i <= j) {
      if (bounds[tris[i] * 6 + axis] + bounds[tris[i] * 6 + axis + 3] < split) i++;
      else { const t = tris[i]; tris[i] = tris[j]; tris[j] = t; j--; }
    }
    let mid = i;
    if (mid - s < (end - s) * 0.05 || end - mid < (end - s) * 0.05) {
      const part = tris.slice(s, end);
      part.sort((a, b) => (bounds[a * 6 + axis] + bounds[a * 6 + axis + 3]) - (bounds[b * 6 + axis] + bounds[b * 6 + axis + 3]));
      tris.set(part, s);
      mid = (s + end) >> 1;
    }
    const l = build(s, mid), r = build(mid, end);
    nodes[id].l = l; nodes[id].r = r;
    return id;
  };
  if (n) build(0, n);
  const tree: Tree = { nodes, tris, version: mesh.instanceMatrix.version, index: null };
  instanceCaches.set(mesh, { tree, version: mesh.instanceMatrix.version, count: n, geometry: g, geometryVersion: pos.version ?? 0 });
  return tree;
}

function castInstanced(mesh: THREE.InstancedMesh, rc: THREE.Raycaster, out: THREE.Intersection[]): void {
  const tree = instanceTree(mesh);
  if (!tree.nodes.length) return;
  const local = rc.ray.clone().applyMatrix4(new THREE.Matrix4().copy(mesh.matrixWorld).invert());
  const stack = [0];
  const mm = new THREE.Matrix4();
  while (stack.length) {
    const nd = tree.nodes[stack.pop()!];
    if (!hitsBox(local, nd.min, nd.max, Infinity)) continue;
    if (nd.l >= 0) { stack.push(nd.l, nd.r); continue; }
    for (let i = nd.s; i < nd.e; i++) {
      const id = tree.tris[i];
      mesh.getMatrixAt(id, mm);
      instanceDummy.matrixWorld.multiplyMatrices(mesh.matrixWorld, mm);
      instanceDummy.geometry = mesh.geometry;
      instanceDummy.material = mesh.material;
      const hits: THREE.Intersection[] = [];
      if (triangleCount(mesh.geometry) >= 200) castMesh(instanceDummy, rc, hits);
      else instanceDummy.raycast(rc, hits);
      for (const h of hits) { h.object = mesh; h.instanceId = id; out.push(h); }
    }
  }
}

/** Fast first intersection for large meshes; other objects use three.js raycasting. */
function castMesh(mesh: THREE.Mesh, rc: THREE.Raycaster, out: THREE.Intersection[]): void {
  const a = mesh as AnyObj;
  const g = mesh.geometry;
  if (!g?.attributes.position) return;
  if (a.isInstancedMesh && (mesh as THREE.InstancedMesh).count >= 32) {
    castInstanced(mesh as THREE.InstancedMesh, rc, out);
    return;
  }
  const threshold = mesh === instanceDummy ? 200 : 1500;
  if (a.isInstancedMesh || a.isBatchedMesh || triangleCount(g) < threshold) {
    mesh.raycast(rc, out);
    return;
  }
  if (a.isSkinnedMesh && g.attributes.skinIndex && g.attributes.skinWeight) {
    castSkinned(mesh as THREE.SkinnedMesh, rc, out);
    return;
  }
  const inv = new THREE.Matrix4().copy(mesh.matrixWorld).invert();
  const local = rc.ray.clone().applyMatrix4(inv);
  let best = Infinity;
  let bestPoint: THREE.Vector3 | null = null;
  let bestNormal: THREE.Vector3 | null = null;
  let bestFace = 0;
  const p = g.attributes.position;
  const get = (v: number, target: THREE.Vector3): void => { target.fromBufferAttribute(p, v); };
  const draw = g.drawRange;
  const test = (t: number): void => {
    if (t * 3 < draw.start || t * 3 >= draw.start + draw.count) return;
    const mat = faceMaterial(mesh, t);
    if (!mat) return;
    get(vertex(g, t * 3), A); get(vertex(g, t * 3 + 1), B); get(vertex(g, t * 3 + 2), C);
    const h = mat.side === THREE.BackSide ? local.intersectTriangle(C, B, A, true, HIT) : local.intersectTriangle(A, B, C, mat.side === THREE.FrontSide, HIT);
    if (!h) return;
    const world = h.clone().applyMatrix4(mesh.matrixWorld);
    const d = world.distanceTo(rc.ray.origin);
    if (d < rc.near || d > rc.far || d >= best) return;
    best = d; bestPoint = world; bestFace = t;
    bestNormal = N1.subVectors(C, B).cross(N2.subVectors(A, B)).normalize().clone();
  };

  {
    const tree = treeOf(g);
    if (tree.nodes.length) {
      const stack = [0];
      while (stack.length) {
        const nd = tree.nodes[stack.pop()!];
        const limit = bestPoint ? (bestPoint as THREE.Vector3).clone().applyMatrix4(inv).distanceTo(local.origin) + 1e-6 : Infinity;
        if (!hitsBox(local, nd.min, nd.max, limit)) continue;
        if (nd.l < 0) for (let i = nd.s; i < nd.e; i++) test(tree.tris[i]);
        else { stack.push(nd.l, nd.r); }
      }
    }
  }
  if (bestPoint && bestNormal) {
    out.push({
      distance: best, point: bestPoint, object: mesh, faceIndex: bestFace,
      face: { a: vertex(g, bestFace * 3), b: vertex(g, bestFace * 3 + 1), c: vertex(g, bestFace * 3 + 2), normal: bestNormal, materialIndex: 0 },
    });
  }
}

const proxies = new WeakMap<THREE.Mesh, THREE.Object3D>();
function proxyOf(m: THREE.Mesh): THREE.Object3D {
  let p = proxies.get(m);
  if (!p) {
    p = new THREE.Object3D();
    p.raycast = (rc, out) => {
      if (!solidSurface(m) && !(waterSurface(m) && visibleChain(m))) return;
      castMesh(m, rc, out);
    };
    proxies.set(m, p);
  }
  return p;
}

function visibleChain(o: THREE.Object3D): boolean {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible || nameIgnored(p)) return false;
  const m = o as THREE.Mesh;
  const mats = Array.isArray(m.material) ? m.material : [m.material];
  return mats.some((mm) => mm && mm.visible !== false && mm.colorWrite !== false && mm.opacity > 0.25);
}

type SceneCache = {
  terrain: THREE.Object3D[];
  terrainMeshes: THREE.Mesh[];
  animals: THREE.Object3D[];
  horseMeshes: THREE.Mesh[];
  scenery: Scenery;
  watched: THREE.Object3D[];
  dirty: boolean;
  changed: (event: { type: string; child?: THREE.Object3D }) => void;
  prepared: boolean;
};
const scenes = new WeakMap<THREE.Object3D, SceneCache>();

function prepare(c: SceneCache): void {
  for (const o of [...c.terrainMeshes, ...c.horseMeshes, ...c.scenery.meshes]) {
    // built lazily on the first ray; preparing here moves the work before the first click
    prepareMesh(o);
  }
  c.prepared = true;
}

function prepareMesh(m: THREE.Mesh): void {
  const a = m as AnyObj, g = m.geometry;
  if (!g?.attributes.position) return;
  if (a.isInstancedMesh) {
    const im = m as THREE.InstancedMesh;
    if (im.count >= 32) {
      instanceTree(im);
      if (triangleCount(g) >= 200) treeOf(g);
    }
    return;
  }
  if (a.isBatchedMesh || triangleCount(g) < 1500) return;
  if (a.isSkinnedMesh) {
    if (g.attributes.skinIndex && g.attributes.skinWeight) skinCache(m as THREE.SkinnedMesh);
  } else treeOf(g);
}

function sceneCache(scene: THREE.Object3D, ball: { x: number; z: number }): SceneCache {
  let c = scenes.get(scene);
  if (c && !c.dirty) return c;
  if (c) for (const o of c.watched) {
    o.removeEventListener("childadded", c.changed as never);
    o.removeEventListener("childremoved", c.changed as never);
  }
  scene.updateMatrixWorld(!c);
  const next: SceneCache = {
    terrain: [], terrainMeshes: [], animals: [], horseMeshes: [], scenery: { meshes: [], boxes: new Float32Array(0), groups: [] }, watched: [], dirty: false, prepared: false,
    changed: (event) => {
      const child = event.child;
      if (!child) { next.dirty = true; return; }
      // short-lived effects and decorative props do not change the list of ground or horses
      if (event.type === "childremoved") {
        const had = removedRelevant(child);
        if (had) next.dirty = true;
        return;
      }
      child.updateWorldMatrix(true, true);
      child.traverse((o) => {
        if (/^Horse/.test(o.name) || ((o as THREE.Mesh).isMesh && (isTerrain(o as THREE.Mesh) || solidSurface(o)))) next.dirty = true;
      });
    },
  };
  const relevant = new Set<THREE.Object3D>();
  const removedRelevant = (child: THREE.Object3D): boolean => relevant.has(child);
  const mark = (o: THREE.Object3D): void => {
    for (let p: THREE.Object3D | null = o; p && p !== scene; p = p.parent) {
      if (relevant.has(p)) break;
      relevant.add(p);
    }
  };
  const walk = (o: THREE.Object3D, horse: boolean, blocked: boolean): void => {
    next.watched.push(o);
    o.addEventListener("childadded", next.changed as never);
    o.addEventListener("childremoved", next.changed as never);
    const skip = blocked || nameIgnored(o) || o.position === (ball as unknown as THREE.Vector3);
    const h = horse || /^Horse/.test(o.name);
    if (!skip) {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        if (h) { next.animals.push(proxyOf(m)); next.horseMeshes.push(m); mark(m); }
        else if (isTerrain(m)) { next.terrain.push(proxyOf(m)); next.terrainMeshes.push(m); mark(m); }
        else if (m.geometry?.attributes.position) { next.scenery.meshes.push(m); mark(m); }
      }
    }
    for (const child of o.children) walk(child, h, skip);
  };
  walk(scene, false, false);
  buildScenery(next.scenery);
  scenes.set(scene, next);
  return next;
}

/** Build the cached picking lists and acceleration structures before the player clicks. */
export function prepareClickScene(scene: THREE.Object3D): void {
  const c = sceneCache(scene, { x: NaN, z: NaN });
  if (!c.prepared) prepare(c);
}

/** Visible horse surfaces for direct pointer picking. */
export function cachedAnimals(scene: THREE.Object3D, ball: { x: number; z: number }): THREE.Object3D[] {
  // Test the actual animated silhouette for the pointer. The coarser bone
  // volumes used in the repeated visibility search can span empty space
  // between legs or beside a moving ear and steal a click on the ground.
  return sceneCache(scene, ball).horseMeshes.filter(solidSurface);
}

type Scenery = {
  meshes: THREE.Mesh[];
  boxes: Float32Array; // per mesh: min xyz, max xyz
  groups: THREE.Box3[]; // 32 meshes per group
  matrices?: Float64Array;
  local?: THREE.Box3[];
};

function isClickTarget(o: THREE.Object3D): boolean {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p.userData?.clickTarget) return true;
  return false;
}

function meshBox(m: THREE.Mesh): THREE.Box3 {
  const im = m as THREE.InstancedMesh;
  if (im.isInstancedMesh) {
    if (!im.boundingBox) im.computeBoundingBox();
    return im.boundingBox ? im.boundingBox.clone().applyMatrix4(m.matrixWorld) : new THREE.Box3();
  }
  const sm = m as THREE.SkinnedMesh;
  if (sm.isSkinnedMesh) {
    if (!sm.geometry.boundingBox) sm.geometry.computeBoundingBox();
  }
  const g = m.geometry;
  if (!g.boundingBox) g.computeBoundingBox();
  return g.boundingBox ? g.boundingBox.clone().applyMatrix4(m.matrixWorld) : new THREE.Box3();
}

function buildScenery(s: Scenery): void {
  // keep only meshes that matter, but retain material-changing ones; runtime checks apply
  const keep: THREE.Mesh[] = [];
  const all: number[] = [];
  for (const m of s.meshes) {
    const b = meshBox(m);
    if (b.isEmpty() || !Number.isFinite(b.min.x + b.max.x + b.min.y + b.max.y + b.min.z + b.max.z)) continue;
    const sx = b.max.x - b.min.x, sy = b.max.y - b.min.y, sz = b.max.z - b.min.z;
    // panorama domes and background cylinders
    if (sx > 250 && sz > 250 && sy > 30) continue;
    if (m.renderOrder < 0) continue;
    keep.push(m);
    all.push(b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z);
  }
  // spatial ordering makes each group of boxes compact
  const order = keep.map((_, i) => i);
  const key = (i: number): number => {
    const x = Math.floor((all[i * 6] + all[i * 6 + 3]) / 16);
    const z = Math.floor((all[i * 6 + 2] + all[i * 6 + 5]) / 16);
    return x * 4096 + z;
  };
  const keys = new Map<number, number>();
  for (const i of order) keys.set(i, key(i));
  order.sort((a, b) => keys.get(a)! - keys.get(b)!);
  s.meshes = order.map((i) => keep[i]);
  s.boxes = new Float32Array(order.length * 6);
  order.forEach((i, j) => { for (let k = 0; k < 6; k++) s.boxes![j * 6 + k] = all[i * 6 + k]; });
  for (let j = 0; j < order.length; j += 32) {
    const g = new THREE.Box3();
    for (let i = j; i < Math.min(order.length, j + 32); i++) {
      g.expandByPoint(new THREE.Vector3(s.boxes[i * 6], s.boxes[i * 6 + 1], s.boxes[i * 6 + 2]));
      g.expandByPoint(new THREE.Vector3(s.boxes[i * 6 + 3], s.boxes[i * 6 + 4], s.boxes[i * 6 + 5]));
    }
    s.groups.push(g);
  }
}

/** Keep the cached bounds of moving worlds and animated props up to date. */
function refreshScenery(s: Scenery): void {
  if (!s.matrices) {
    s.matrices = new Float64Array(s.meshes.length * 16);
    s.local = [];
    s.meshes.forEach((m, i) => {
      s.matrices!.set(m.matrixWorld.elements, i * 16);
      const im = m as THREE.InstancedMesh;
      const b = im.isInstancedMesh ? im.boundingBox : m.geometry.boundingBox;
      s.local!.push(b ? b.clone() : new THREE.Box3());
      if (im.isInstancedMesh) instanceVersions.set(im, im.instanceMatrix.version);
    });
    return;
  }
  const changed = new Set<number>();
  for (let i = 0; i < s.meshes.length; i++) {
    const m = s.meshes[i], e = m.matrixWorld.elements;
    let moved = false;
    for (let k = 0; k < 16; k++) if (s.matrices[i * 16 + k] !== e[k]) { moved = true; break; }
    const im = m as THREE.InstancedMesh;
    const instancesChanged = !!im.isInstancedMesh && instanceVersions.get(im) !== im.instanceMatrix.version;
    if (!moved && !instancesChanged) continue;
    if (instancesChanged) {
      instanceVersions.set(im, im.instanceMatrix.version);
      im.computeBoundingBox();
      if (im.boundingBox) s.local![i].copy(im.boundingBox);
    }
    s.matrices.set(e, i * 16);
    const b = s.local![i].clone().applyMatrix4(m.matrixWorld);
    s.boxes[i * 6] = b.min.x; s.boxes[i * 6 + 1] = b.min.y; s.boxes[i * 6 + 2] = b.min.z;
    s.boxes[i * 6 + 3] = b.max.x; s.boxes[i * 6 + 4] = b.max.y; s.boxes[i * 6 + 5] = b.max.z;
    changed.add(Math.floor(i / 32));
  }
  for (const gi of changed) {
    const g = s.groups[gi];
    g.makeEmpty();
    for (let i = gi * 32; i < Math.min(s.meshes.length, (gi + 1) * 32); i++) {
      g.expandByPoint(new THREE.Vector3(s.boxes[i * 6], s.boxes[i * 6 + 1], s.boxes[i * 6 + 2]));
      g.expandByPoint(new THREE.Vector3(s.boxes[i * 6 + 3], s.boxes[i * 6 + 4], s.boxes[i * 6 + 5]));
    }
  }
}
const instanceVersions = new WeakMap<THREE.InstancedMesh, number>();

function sceneryHits(ray: THREE.Raycaster, s: Scenery, limit: number,
  accept?: (h: THREE.Intersection) => boolean): THREE.Intersection | undefined {
  let best: THREE.Intersection | undefined;
  let far = limit;
  const r = ray.ray, o = r.origin, d = r.direction;
  for (let gi = 0; gi < s.groups.length; gi++) {
    if (!r.intersectsBox(s.groups[gi])) continue;
    const end = Math.min(s.meshes.length, (gi + 1) * 32);
    for (let i = gi * 32; i < end; i++) {
      const m = s.meshes[i];
      // moving meshes are checked against their current bounds
      const b = i * 6;
      let nearT = 0, farT = far;
      let hit = true;
      for (let k = 0; k < 3; k++) {
        const ok = k === 0 ? o.x : k === 1 ? o.y : o.z;
        const dk = k === 0 ? d.x : k === 1 ? d.y : d.z;
        const lo = s.boxes[b + k], hi = s.boxes[b + k + 3];
        if (Math.abs(dk) < 1e-12) {
          if (ok < lo || ok > hi) { hit = false; break; }
        } else {
          let t1 = (lo - ok) / dk, t2 = (hi - ok) / dk;
          if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
          if (t1 > nearT) nearT = t1;
          if (t2 < farT) farT = t2;
          if (nearT > farT) { hit = false; break; }
        }
      }
      if (!hit || !solidSurface(m)) continue;
      const out: THREE.Intersection[] = [];
      castMesh(m, ray, out);
      for (const h of out) {
        if (h.distance >= ray.near && h.distance < far && (!accept || accept(h))) { best = h; far = h.distance; }
      }
    }
  }
  return best;
}

export type ClickSurface =
  | { kind: "ground"; hit: THREE.Intersection }
  | { kind: "scenery"; hit: THREE.Intersection }
  | { kind: "target"; hit: THREE.Intersection };

/** First solid visible surface: playable ground, or a scenic hill, wall, tree or prop the ball cannot rest on. */
export function firstClickSurface(
  ray: THREE.Raycaster, scene: THREE.Object3D, ball: { x: number; z: number },
  heightAt: (x: number, z: number) => number,
): ClickSurface | undefined {
  scene.updateMatrixWorld();
  const c = sceneCache(scene, ball);
  refreshScenery(c.scenery);
  const previous = ray.near;
  ray.near = 3;
  try {
    let result: ClickSurface | undefined;
    for (const h of ray.intersectObjects(c.terrain, false)) {
      const p = h.point;
      if (!Number.isFinite(p.x + p.y + p.z)) continue;
      const g = heightAt(p.x, p.z);
      const normal = h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld) : new THREE.Vector3(0, 1, 0);
      // Raised scenery may have a flat top (a rail, a wall top): it is still scenery.
      if (p.y > g + 0.35) { result = { kind: "scenery", hit: h }; break; }
      if (Math.abs(normal.y) < 0.25) { result = { kind: "scenery", hit: h }; break; }
      result = { kind: "ground", hit: h };
      break;
    }
    const limit = result ? result.hit.distance : Infinity;
    const sc = sceneryHits(ray, c.scenery, limit,
      (h) => isClickTarget(h.object) || h.point.y - heightAt(h.point.x, h.point.z) > 0.3);
    if (sc) result = { kind: isClickTarget(sc.object) ? "target" : "scenery", hit: sc };
    return result;
  } finally {
    ray.near = previous;
  }
}

/** Whether the camera can see a ball resting on this point of the playable ground. */
export function visibleRest(camera: THREE.Camera, scene: THREE.Object3D, ball: { x: number; z: number },
  point: THREE.Vector3, heightAt: (x: number, z: number) => number): boolean {
  const c = sceneCache(scene, ball);
  const origin = camera.getWorldPosition(new THREE.Vector3());
  const d = point.clone().sub(origin);
  const len = d.length();
  if (len < 1e-6) return true;
  const ray = new THREE.Raycaster(origin, d.divideScalar(len), 0.01, len);
  for (const h of ray.intersectObjects(c.terrain, false)) {
    if (h.distance < len - 0.15 && h.point.y > heightAt(h.point.x, h.point.z) + 0.2) return false;
  }
  // A scenic hill also covers the ground directly beneath it.
  const down = new THREE.Raycaster(new THREE.Vector3(point.x, point.y + 300, point.z), DOWN, 0, 300);
  for (const h of down.intersectObjects(c.terrain, false)) {
    if (h.point.y > point.y + 0.23 && h.point.y > heightAt(h.point.x, h.point.z) + 0.35) return false;
  }
  const sc = sceneryHits(ray, c.scenery, len - 0.15,
    (h) => !isClickTarget(h.object) && h.point.y - heightAt(h.point.x, h.point.z) > 0.3);
  if (sc) return false;
  // a horse standing between the camera and the resting point hides the ball too
  for (const h of ray.intersectObjects(c.animals, false)) {
    if (h.distance < len - 0.15 && h.point.y - heightAt(h.point.x, h.point.z) > 0.3) return false;
  }
  return true;
}
const DOWN = new THREE.Vector3(0, -1, 0);

/** First solid drawn ground under the ray. Trees and props the game does not collide with are passed through. */
export function visibleGround(ray: THREE.Raycaster, scene: THREE.Object3D, ball: { x: number; z: number }): THREE.Intersection | undefined {
  const c = sceneCache(scene, ball);
  for (const m of c.terrainMeshes) m.updateWorldMatrix(true, false);
  const previous = ray.near;
  ray.near = 3;
  try {
    const hits = ray.intersectObjects(c.terrain, false);
    for (const h of hits) {
      const p = h.point;
      if (!Number.isFinite(p.x + p.y + p.z)) continue;
      if (h.face) {
        const normal = h.face.normal.clone().transformDirection(h.object.matrixWorld);
        // steep sides of merged scenery are not ground
        if (Math.abs(normal.y) < 0.25) continue;
      }
      return h;
    }
    return undefined;
  } finally {
    ray.near = previous;
  }
}

/** Explicit game targets remain clickable; hide-through effects on them are still ignored. */
const targetProxies = new WeakMap<THREE.Mesh, THREE.Object3D>();
export function pickSolids(solids: THREE.Object3D[]): THREE.Object3D[] {
  const out: THREE.Object3D[] = [];
  for (const root of solids) {
    if (!root) continue;
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      let p = targetProxies.get(m);
      if (!p) {
        p = new THREE.Object3D();
        p.raycast = (rc, hits) => {
          for (let q: THREE.Object3D | null = m; q; q = q.parent) {
            if (!q.visible || q.userData?.ignoreClick || q.userData?.noClick) return;
          }
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          const shown = mats.some((mm) => mm && mm.visible !== false && mm.colorWrite !== false &&
            !(mm as THREE.ShadowMaterial).isShadowMaterial && !(mm.transparent && mm.opacity < 0.5) &&
            // a flat, see-through decal under a character is its shadow, not the character
            !(m.geometry?.type === "PlaneGeometry" && (mm as THREE.MeshBasicMaterial).isMeshBasicMaterial &&
              mm.transparent && !mm.depthWrite));
          if (shown) castMesh(m, rc, hits);
        };
        targetProxies.set(m, p);
      }
      out.push(p);
    });
  }
  return out;
}

/** The exact first intersection with a course's terrain mesh, using the shared cached triangle tree. */
export function terrainClickHits(mesh: THREE.Mesh, rc: THREE.Raycaster): THREE.Intersection[] {
  if (!mesh.layers.test(rc.layers)) return [];
  const out: THREE.Intersection[] = [];
  castMesh(mesh, rc, out);
  return out;
}

/** Build the terrain's triangle tree before the first click. */
export function prepareTerrainClicks(mesh: THREE.Mesh): void {
  prepareMesh(mesh);
}

/** Drop a terrain's triangle tree when its hole or look is removed. */
export function forgetTerrainClicks(mesh: THREE.Mesh): void {
  trees.delete(mesh.geometry);
}
