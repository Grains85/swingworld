import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { LeafClusterVariant } from "./photorealTextures";
import type { PlannedShrub, PlannedTree } from "./treePlan";

// ============================================================================
// The drawn looks' side of the tree plan (treePlan.ts).
//
// The plan says where each tree of a hole stands and how tall and broad it is;
// the drawn look and the Block look draw those trees in their own way. Here:
// how big each drawn model must be made to be the planned tree, and the drawn
// things the plan needs that the looks did not have: a conifer and low bushes
// for the drawn look, bushes of leaf blocks for the Block look.
// ============================================================================

/** A tree as the drawn builders take it; `wide` is its breadth where that differs from `scale` (its height). */
export type DrawnTreePlacement = { x: number; y: number; z: number; scale: number; rotY: number; lean: number; tint: number; wide?: number; leaf?: LeafClusterVariant };

/**
 * The leaves a broadleaf of an autumn course wears in the drawn look: a maple mostly red and
 * orange, an oak orange, gold and brown-green, a birch gold; one in ten still green (no leaf of its
 * own: the course's summer leaf), and a veteran always in the brightest of its kind.
 */
export function autumnLeafOf(t: PlannedTree): LeafClusterVariant | undefined {
  const r = t.dice;
  if (t.kind === "maple") return t.veteran ? (r < 0.6 ? "autumn-crimson" : "autumn-orange") : r < 0.42 ? "autumn-crimson" : r < 0.8 ? "autumn-orange" : r < 0.9 ? "autumn-gold" : undefined;
  if (t.kind === "oak") return t.veteran ? (r < 0.5 ? "autumn-orange" : "autumn-gold") : r < 0.38 ? "autumn-orange" : r < 0.72 ? "autumn-gold" : r < 0.9 ? "autumn-olive" : undefined;
  if (t.kind === "birch") return t.veteran || r < 0.8 ? "autumn-gold" : r < 0.9 ? "autumn-olive" : undefined;
  return undefined;
}

/** A tree of the Block look: its kind decides trunk and crown. */
export type BlockTreePlacement = { x: number; y: number; z: number; scale: number; rotY: number; tint: number; kind: "oak" | "birch" | "spruce" };

type DrawnModel = "canopy" | "palm" | "spire" | "lollipop";

/**
 * The planned trees as placements for one of the drawn models: each model's scale is what gives it
 * the planned height (the models' own heights at scale 1: a canopy tree 9.7 m and its crown 3.8 m
 * to a side, a palm 9.2 m, a rock spire 6.2 m, a lollipop 7.4 m).
 */
export function drawnPlacements(trees: readonly PlannedTree[], model: DrawnModel): DrawnTreePlacement[] {
  return trees.map((t) => {
    let scale: number;
    let wide: number | undefined;
    if (model === "canopy") {
      scale = t.height / (9.7 * (0.94 + t.tint * 0.22));
      wide = t.crownRadius / 3.8;
    } else if (model === "palm") scale = t.height / 9.2;
    else if (model === "spire") scale = t.height / (6.2 * (0.85 + t.tint * 0.9));
    else scale = t.height / 7.44;
    return { x: t.x, y: t.y, z: t.z, scale, rotY: t.rotY, lean: t.lean, tint: t.tint, wide };
  });
}

/** The planned trees for the Block look (an oak or birch of blocks stands 8.7 m at scale 1, a spruce 11 m). */
export function blockPlacements(trees: readonly PlannedTree[]): BlockTreePlacement[] {
  return trees.map((t) => {
    const kind = t.kind === "spruce" ? "spruce" : t.kind === "birch" || t.kind === "palm" ? "birch" : "oak";
    return { x: t.x, y: t.y, z: t.z, scale: t.height / (kind === "spruce" ? 11 : 8.7), rotY: t.rotY, tint: t.tint, kind };
  });
}

// ---------------------------------------------------------------------------
// A drawn conifer: a short trunk under four tiers of boughs, one mesh for all.
// ---------------------------------------------------------------------------
export function buildDrawnConifers(parent: THREE.Group, trees: readonly PlannedTree[], disposables: { dispose(): void }[], palette: number[] = [0x2f6b3c, 0x3a7a45, 0x2a5f3a, 0x418650]): void {
  if (trees.length === 0) return;
  const parts: THREE.BufferGeometry[] = [];
  const paint = (g: THREE.BufferGeometry, r: number, gr: number, b: number): THREE.BufferGeometry => {
    const n = g.getAttribute("position").count;
    const col = new Float32Array(n * 3);
    const pos = g.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < n; i++) {
      // (each tier darker at its skirt than at its tip)
      const k = 0.78 + 0.3 * Math.min(1, Math.max(0, pos.getY(i)));
      col[i * 3] = r * k;
      col[i * 3 + 1] = gr * k;
      col[i * 3 + 2] = b * k;
    }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    return g;
  };
  // unit tree: 1 high, boughs 0.21 to a side (the spruce's own build)
  const trunk = new THREE.CylinderGeometry(0.022, 0.034, 0.24, 6);
  trunk.translate(0, 0.12, 0);
  parts.push(paint(trunk.toNonIndexed(), 0.42, 0.3, 0.2));
  const tiers: [number, number, number][] = [
    [0.12, 0.21, 0.36],
    [0.33, 0.17, 0.34],
    [0.53, 0.125, 0.31],
    [0.72, 0.08, 0.28],
  ];
  for (const [y, r, h] of tiers) {
    const cone = new THREE.ConeGeometry(r, h, 9, 1, true);
    cone.translate(0, y + h / 2, 0);
    parts.push(paint(cone.toNonIndexed(), 1, 1, 1));
  }
  const geo = mergeGeometries(parts.map((g) => { g.deleteAttribute("uv"); return g; }));
  for (const g of parts) g.dispose();
  trunk.dispose();
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0, flatShading: true, side: THREE.DoubleSide });
  disposables.push(geo, mat);
  const inst = new THREE.InstancedMesh(geo, mat, trees.length);
  inst.castShadow = true;
  inst.receiveShadow = true;
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  for (let i = 0; i < trees.length; i++) {
    const t = trees[i];
    const wide = t.crownRadius / 0.21;
    dummy.position.set(t.x, t.y - 0.15, t.z);
    dummy.rotation.set(t.lean, t.rotY, t.lean * 0.5);
    dummy.scale.set(wide, t.height, wide);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
    color.setHex(palette[Math.min(palette.length - 1, Math.floor(t.tint * palette.length))]).multiplyScalar(0.9 + t.dice * 0.25);
    inst.setColorAt(i, color);
  }
  inst.instanceMatrix.needsUpdate = true;
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  inst.computeBoundingSphere();
  parent.add(inst);
}

// ---------------------------------------------------------------------------
// Drawn bushes: a few rounded lobes, one mesh for all.
// ---------------------------------------------------------------------------
export function buildDrawnBushes(parent: THREE.Group, shrubs: readonly PlannedShrub[], disposables: { dispose(): void }[], palette: number[]): void {
  if (shrubs.length === 0) return;
  const lobes: [number, number, number, number][] = [
    [0, 0.5, 0, 0.5],
    [0.34, 0.36, 0.1, 0.36],
    [-0.3, 0.33, 0.16, 0.33],
    [0.02, 0.34, -0.34, 0.34],
  ];
  const parts = lobes.map(([x, y, z, r]) => {
    const g = new THREE.IcosahedronGeometry(r, 1);
    g.translate(x, y, z);
    g.deleteAttribute("uv");
    return g;
  });
  const geo = mergeGeometries(parts);
  for (const g of parts) g.dispose();
  {
    // lit from above, dark at the foot
    const pos = geo.getAttribute("position") as THREE.BufferAttribute;
    const col = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const k = 0.62 + 0.5 * Math.min(1, Math.max(0, pos.getY(i)));
      col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = k;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  }
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0, flatShading: true });
  disposables.push(geo, mat);
  const inst = new THREE.InstancedMesh(geo, mat, shrubs.length);
  inst.castShadow = true;
  inst.receiveShadow = true;
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  for (let i = 0; i < shrubs.length; i++) {
    const b = shrubs[i];
    const broad = b.kind === "bush" ? 1.5 : 1.15;
    dummy.position.set(b.x, b.y - 0.06 * b.height, b.z);
    dummy.rotation.set(0, b.rotY, 0);
    dummy.scale.set(b.height * broad, b.height, b.height * broad);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
    color.setHex(palette[Math.min(palette.length - 1, Math.floor(b.tint * palette.length))]);
    inst.setColorAt(i, color);
  }
  inst.instanceMatrix.needsUpdate = true;
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  inst.computeBoundingSphere();
  parent.add(inst);
}

/** The drawn bushes' colours on each kind of course. */
export function drawnBushPalette(flora: string): number[] {
  if (flora === "autumn") return [0xd9822b, 0xe3a63a, 0xb85a2a, 0xc94a30, 0x8a8f3a, 0xe0b84a];
  if (flora === "links") return [0x3f6b34, 0x4c7a3a, 0x355f30, 0x567d3a, 0xd2ae2c, 0xc79f24];
  if (flora === "tropical") return [0x2f9a4c, 0x48b257, 0x268a45, 0x5cbf5e, 0x3aa35a];
  if (flora === "coastal") return [0x3e6b4a, 0x4b7a52, 0x35604a, 0x587f4c];
  return [0x4f8a3a, 0x5f9c44, 0x437a35, 0x6aa84c, 0x3d7436];
}

// ---------------------------------------------------------------------------
// Bushes of the Block look: one or two leaf blocks.
// ---------------------------------------------------------------------------
export function buildBlockBushes(parent: THREE.Group, shrubs: readonly PlannedShrub[], disposables: { dispose(): void }[], leafMap: THREE.Texture | null): void {
  if (shrubs.length === 0) return;
  const geo = new THREE.BoxGeometry(1, 1, 1);
  geo.translate(0, 0.5, 0);
  const mat = new THREE.MeshStandardMaterial({ map: leafMap ?? undefined, color: leafMap ? 0xffffff : 0x4f9a3a, roughness: 0.86 });
  disposables.push(geo, mat);
  const inst = new THREE.InstancedMesh(geo, mat, shrubs.length);
  inst.castShadow = true;
  inst.receiveShadow = true;
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const hexes = [0xd9f99d, 0xbef264, 0xa3e635, 0x86efac];
  for (let i = 0; i < shrubs.length; i++) {
    const b = shrubs[i];
    // (blocks: sizes in steps of half a metre, turned square to the world)
    const h = Math.max(1, Math.round(b.height * 2) / 2);
    const w = Math.max(1, Math.round(b.height * (b.kind === "bush" ? 1.6 : 1.1) * 2) / 2);
    dummy.position.set(b.x, b.y - 0.1, b.z);
    dummy.rotation.set(0, Math.round(b.rotY / (Math.PI / 2)) * (Math.PI / 2), 0);
    dummy.scale.set(w, h, w);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
    color.setHex(hexes[Math.min(hexes.length - 1, Math.floor(b.tint * hexes.length))]);
    inst.setColorAt(i, color);
  }
  inst.instanceMatrix.needsUpdate = true;
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  inst.computeBoundingSphere();
  parent.add(inst);
}
