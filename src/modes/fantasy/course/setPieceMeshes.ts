import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { CourseField } from "./courseTerrain";
import type { Arch, Pillar, PillarLook, SetPieceLayout } from "./holeSetPieces";

// ============================================================================
// What a hole's set pieces look like (holeSetPieces.ts says where they stand
// and what they are to a ball). Every pillar of one kind is one instanced mesh:
// a unit shape, one high and one to a side, scaled to the pillar; what sits on
// top of some (a tree's crown, a sunflower's head) is a second mesh scaled
// evenly. The same meshes in every look.
// ============================================================================

type Disposables = { dispose(): void }[];

function paint<T extends THREE.BufferGeometry>(geo: T, hex: number, shade?: (x: number, y: number, z: number) => number): T {
  const g = geo.index ? (geo.toNonIndexed() as unknown as T) : geo;
  if (g !== geo) geo.dispose();
  const pos = g.getAttribute("position") as THREE.BufferAttribute;
  const c = new THREE.Color(hex);
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const k = shade ? shade(pos.getX(i), pos.getY(i), pos.getZ(i)) : 1;
    col[i * 3] = c.r * k;
    col[i * 3 + 1] = c.g * k;
    col[i * 3 + 2] = c.b * k;
  }
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.deleteAttribute("uv");
  return g;
}
function merged(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const geo = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  geo.computeVertexNormals();
  return geo;
}
/** Two colours, the second where `pick` says so. */
function paint2<T extends THREE.BufferGeometry>(geo: T, hexA: number, hexB: number, pick: (x: number, y: number, z: number) => boolean): T {
  const g = paint(geo, 0xffffff);
  const pos = g.getAttribute("position") as THREE.BufferAttribute;
  const col = g.getAttribute("color") as THREE.BufferAttribute;
  const a = new THREE.Color(hexA);
  const b = new THREE.Color(hexB);
  // (a face is one colour: by where its middle is)
  for (let i = 0; i < pos.count; i += 3) {
    const c = pick((pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3, (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3, (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3) ? b : a;
    for (let k = 0; k < 3; k++) col.setXYZ(i + k, c.r, c.g, c.b);
  }
  return g;
}
const pole = (top: number, foot: number, sides = 10, rows = 1): THREE.CylinderGeometry => {
  const g = new THREE.CylinderGeometry(top, foot, 1, sides, rows);
  g.translate(0, 0.5, 0);
  return g;
};
const slab = (w: number, d: number, rows = 1): THREE.BoxGeometry => {
  const g = new THREE.BoxGeometry(w, 1, d, 1, rows, 1);
  g.translate(0, 0.5, 0);
  return g;
};
/** Kinds whose pillars are each given one of a few colours (over a pale shape). */
const TINTS: Partial<Record<PillarLook, number[]>> = {
  gumdrop: [0xff5a7a, 0x5ac8ff, 0xffd24a, 0x7be06a, 0xc58bff],
  drum: [0x3b7bd6, 0xd64b3b, 0x3fa35a, 0xe08a2c],
  container: [0xc2452d, 0x2f6fb5, 0x3b8f5a, 0xd6a52c, 0x7a4fb0],
};
/** Kinds that stand square to the hole (their face across it). */
const SQUARE: ReadonlySet<PillarLook> = new Set<PillarLook>(["board", "wafer", "monolith", "container", "girder", "runestone", "quartz", "tnt", "mast"]);
/** Kinds drawn faceted. */
const FACETED: ReadonlySet<PillarLook> = new Set<PillarLook>(["anthill", "pencil", "termite", "crystal", "monolith", "runestone", "quartz", "tnt", "girder", "container", "wafer"]);

const stripes = (n: number, lo = 0.78, hi = 1.08) => (x: number, _y: number, z: number): number => {
  const a = Math.atan2(z, x);
  const s = Math.sin(a * n) * 0.5 + 0.5;
  return lo + (hi - lo) * s * s;
};

/** The unit shape of each kind of pillar: from y 0 to 1, about one to a side of its middle. */
function unitShape(look: PillarLook): THREE.BufferGeometry {
  switch (look) {
    case "giant-tree": {
      // a trunk like a tower: flared roots, bark in deep furrows
      const pts = [[2.1, 0], [1.5, 0.012], [1.18, 0.04], [1.02, 0.1], [0.96, 0.5], [0.9, 1]].map(([r, y]) => new THREE.Vector2(r, y));
      return paint(new THREE.LatheGeometry(pts, 22), 0x6b4a2f, stripes(11, 0.66, 1.08));
    }
    case "split-tree": {
      // half a trunk, its flat cloven face (pale heartwood) at x = -1 and turned to -x
      const bark = new THREE.CylinderGeometry(1.8, 2.3, 1, 16, 1, true, 0, Math.PI);
      bark.translate(-1, 0.5, 0);
      const face = new THREE.PlaneGeometry(4.6, 1, 6, 1);
      face.rotateY(-Math.PI / 2);
      face.translate(-1, 0.5, 0);
      const top = new THREE.CircleGeometry(1.8, 12, 0, Math.PI);
      top.rotateX(-Math.PI / 2);
      top.rotateY(-Math.PI / 2);
      top.translate(-1, 1, 0);
      return merged([paint(bark, 0x5f4229, stripes(9, 0.68, 1.08)), paint(face, 0xd8b27c, (_x, y, z) => 0.82 + 0.2 * Math.abs(Math.sin(z * 5.1 + y * 23))), paint(top, 0xc9a06a)]);
    }
    case "anthill": {
      // half an anthill, cut face at x = -1: earth and pine needles, darker galleries in the cut
      const hill = new THREE.ConeGeometry(2, 1, 22, 7, true, 0, Math.PI);
      const pos = hill.getAttribute("position") as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i) + 0.5;
        const bump = 1 + 0.07 * Math.sin(pos.getX(i) * 7.3 + y * 19) * Math.cos(pos.getZ(i) * 6.1 - y * 13);
        // (a dome more than a cone)
        const dome = 1 + 0.3 * Math.sin(Math.PI * Math.min(1, y * 1.1));
        pos.setXYZ(i, pos.getX(i) * bump * dome, y, pos.getZ(i) * bump * dome);
      }
      hill.translate(-1, 0, 0);
      const cut = new THREE.BufferGeometry();
      cut.setAttribute("position", new THREE.Float32BufferAttribute([-1, 0, -2.5, -1, 0, 2.5, -1, 1, 0], 3));
      cut.setAttribute("normal", new THREE.Float32BufferAttribute([-1, 0, 0, -1, 0, 0, -1, 0, 0], 3));
      return merged([paint(hill, 0x8a6a45, (x, y, z) => 0.8 + 0.3 * Math.abs(Math.sin(x * 31 + y * 57 + z * 43))), paint(cut, 0x5a4029)]);
    }
    case "hoop": {
      const leg = new THREE.CylinderGeometry(1, 1, 1, 10);
      leg.translate(0, 0.5, 0);
      return paint(leg, 0xf4f4f0);
    }
    case "board": {
      // a board of a picket fence: its face across the hole (z is the way the hole runs)
      const s = new THREE.Shape();
      s.moveTo(-1, 0);
      s.lineTo(1, 0);
      s.lineTo(1, 0.9);
      s.lineTo(0, 1);
      s.lineTo(-1, 0.9);
      s.closePath();
      const board = new THREE.ExtrudeGeometry(s, { depth: 0.5, bevelEnabled: false });
      board.translate(0, 0, -0.25);
      return paint(board, 0xf2efe6, (x, y) => 0.9 + 0.1 * Math.sin(x * 9 + y * 3));
    }
    case "sunflower": {
      const stem = new THREE.CylinderGeometry(0.55, 0.8, 0.97, 8);
      stem.translate(0, 0.485, 0);
      const leafA = new THREE.SphereGeometry(1, 8, 6);
      leafA.scale(3.6, 0.012, 1.6);
      leafA.translate(3.2, 0.42, 0);
      const leafB = leafA.clone();
      leafB.rotateY(2.4);
      leafB.translate(0, 0.2, 0);
      return merged([paint(stem, 0x4f8f2e, stripes(4, 0.85, 1.05)), paint(leafA, 0x5aa334), paint(leafB, 0x4c9230)]);
    }
    case "mushroom": {
      // the stem of a toadstool (its cap is its top)
      const pts = [[1.25, 0], [0.95, 0.05], [0.72, 0.4], [0.78, 0.8], [0.6, 1]].map(([r, y]) => new THREE.Vector2(r, y));
      return paint(new THREE.LatheGeometry(pts, 14), 0xf1ead8, stripes(7, 0.88, 1.04));
    }
    case "termite": {
      // a spire of red earth, buttressed, its top worn round
      const mound = new THREE.ConeGeometry(1, 1, 16, 8, true);
      const pos = mound.getAttribute("position") as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i) + 0.5;
        const a = Math.atan2(pos.getZ(i), pos.getX(i));
        const k = (1 + 0.22 * Math.sin(a * 5 + y * 4)) * (1 + 0.45 * Math.sin(Math.PI * Math.min(1, y * 1.15)));
        pos.setXYZ(i, pos.getX(i) * k, y, pos.getZ(i) * k);
      }
      return paint(mound, 0xa5633a, (x, y, z) => 0.8 + 0.28 * Math.abs(Math.sin(x * 29 + y * 41 + z * 37)));
    }
    case "mast":
      return paint(pole(0.7, 1, 10), 0x7a5632, stripes(5, 0.8, 1.05));
    case "barrel": {
      // staves and iron hoops
      const pts = [[0.86, 0], [1, 0.22], [1.06, 0.5], [1, 0.78], [0.86, 1], [0, 1]].map(([r, y]) => new THREE.Vector2(r, y));
      return paint2(new THREE.LatheGeometry(pts, 20, 0, Math.PI * 2), 0x8a5a30, 0x3a3a3e, (_x, y) => Math.abs(y - 0.16) < 0.035 || Math.abs(y - 0.84) < 0.035 || Math.abs(y - 0.5) < 0.03);
    }
    case "hull": {
      // half a wreck's hull: planking, its hollow side to the hole
      const shell = new THREE.CylinderGeometry(1.7, 2.25, 1, 16, 10, true, 0, Math.PI);
      shell.translate(-1, 0.5, 0);
      return paint(shell, 0x5c3f27, (_x, y) => 0.7 + 0.32 * Math.abs(Math.sin(y * 34)));
    }
    case "crystal": {
      const g = new THREE.ConeGeometry(1, 1, 6, 1);
      g.translate(0, 0.5, 0);
      return paint(g, 0x5fd8f4, (_x, y) => 0.6 + 0.7 * y);
    }
    case "pylon":
      return paint2(pole(0.5, 1, 8, 10), 0xd8dade, 0xd23a2e, (_x, y) => Math.floor(y * 10) % 2 === 1);
    case "portal":
      return paint(pole(1, 1, 10), 0xbdf6ff);
    case "monolith":
      return paint(slab(2, 0.5), 0x16181d, (_x, y) => 0.8 + 0.5 * y);
    case "candy-cane":
      return paint2(pole(1, 1, 12, 40), 0xfbfbf6, 0xd9263a, (x, y, z) => Math.sin(Math.atan2(z, x) + y * 42) > 0);
    case "gumdrop": {
      const g = new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);
      return paint(g, 0xffffff, (_x, y) => 0.72 + 0.34 * y);
    }
    case "wafer":
      return paint(slab(2, 0.5, 24), 0xe2b071, (x, y) => (Math.abs(Math.sin(x * 6.3)) < 0.18 || Math.abs(Math.sin(y * 60)) < 0.18 ? 0.72 : 1));
    case "horseshoe":
      return paint(pole(1, 1, 10), 0xb4bac4, stripes(2, 0.8, 1.1));
    case "hay":
      return paint(pole(1, 1, 20), 0xd9b24a, (x, y, z) => 0.82 + 0.2 * Math.abs(Math.sin(Math.atan2(z, x) * 9 + y * 30)));
    case "girder":
      return paint2(slab(1.4, 1.4, 28), 0xf2c21a, 0x202024, (_x, y) => Math.floor(y * 28) % 4 === 3);
    case "drum":
      return paint(pole(1, 1, 16, 9), 0xffffff, (_x, y) => (Math.abs(y - 0.33) < 0.03 || Math.abs(y - 0.66) < 0.03 ? 0.7 : 1));
    case "container":
      return paint(slab(2, 0.85), 0xffffff, (x, _y, z) => 0.82 + 0.18 * Math.sin(x * 26 + z * 26));
    case "runestone":
      return paint2(slab(2, 2, 24), 0x719e9c, 0xffc65a, (_x, y) => y < 0.045 || y > 0.94 || Math.abs(y - 0.83) < 0.023);
    case "quartz":
      return paint(slab(2, 2, 13), 0xf2efe9, (_x, y) => (Math.floor(y * 13) % 2 ? 0.92 : 1.04));
    case "tnt":
      return paint2(slab(2, 2, 6), 0xe8792a, 0x3a2c22, (_x, y) => y < 0.12 || y > 0.88);
    case "pencil": {
      const body = new THREE.CylinderGeometry(1, 1, 0.84, 6);
      body.translate(0, 0.42, 0);
      const wood = new THREE.CylinderGeometry(0.28, 1, 0.12, 6);
      wood.translate(0, 0.9, 0);
      const lead = new THREE.ConeGeometry(0.28, 0.04, 6);
      lead.translate(0, 0.98, 0);
      return merged([paint(body, 0xf5c211, stripes(3, 0.86, 1.04)), paint(wood, 0xe6c594), paint(lead, 0x2c2c30)]);
    }
  }
}

/** What sits on top of a pillar, in its own even scale (one unit = the pillar's radius), or nothing. */
function topShape(look: PillarLook): THREE.BufferGeometry | null {
  if (look === "giant-tree" || look === "split-tree") {
    // the crown, far overhead: a few great masses of leaves
    const blobs: [number, number, number, number][] = look === "giant-tree" ? [[0, 0, 0, 5.2], [3.4, -1.6, 1.2, 3.8], [-3.1, -0.8, -2.2, 4.1], [0.6, 1.8, -3.2, 3.6], [-1.2, 2.6, 2.6, 3.4]] : [[1.2, 0, 0, 3.2], [3.0, 1.2, 1.4, 2.4], [2.2, -1.0, -1.8, 2.6]];
    return merged(
      blobs.map(([x, y, z, r], i) => {
        const g = new THREE.IcosahedronGeometry(r, 1);
        g.translate(x, y, z);
        return paint(g, [0x3f8a2e, 0x4a9a34, 0x367a2a, 0x56a83c, 0x418f30][i % 5], (_x, yy) => 0.72 + 0.34 * Math.min(1, Math.max(0, (yy - y + r) / (2 * r))));
      }),
    );
  }
  if (look === "mushroom") {
    // the cap: red with pale warts, pale gills under it
    const cap = new THREE.SphereGeometry(4.6, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2);
    cap.scale(1, 0.62, 1);
    const under = new THREE.CircleGeometry(4.6, 18);
    under.rotateX(Math.PI / 2);
    const parts: THREE.BufferGeometry[] = [paint(cap, 0xd8362b, (_x, y) => 0.82 + 0.2 * Math.min(1, y / 2.6)), paint(under, 0xf0e2c4)];
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4;
      const r = 1.2 + (i % 3) * 1.25;
      const wart = new THREE.SphereGeometry(0.42 + (i % 2) * 0.18, 7, 5);
      wart.scale(1, 0.5, 1);
      wart.translate(Math.cos(a) * r, 0.62 * Math.sqrt(Math.max(0, 4.6 * 4.6 - r * r)), Math.sin(a) * r);
      parts.push(paint(wart, 0xfaf3e2));
    }
    return merged(parts);
  }
  if (look === "mast") {
    // a square sail on its yard, the crow's nest over it and a flag at the top
    const sail = new THREE.PlaneGeometry(13, 15, 6, 1);
    const sp = sail.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < sp.count; i++) sp.setZ(i, 1.8 * Math.cos((sp.getX(i) / 13) * Math.PI));
    sail.translate(0, -15, 0);
    const yard = new THREE.CylinderGeometry(0.35, 0.35, 14, 6);
    yard.rotateZ(Math.PI / 2);
    yard.translate(0, -7.4, 0.4);
    const nest = new THREE.CylinderGeometry(2.3, 1.7, 1.8, 10);
    nest.translate(0, -4.5, 0);
    const flag = new THREE.BufferGeometry();
    flag.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, 0, -3, 0, 5, -1.5, 0], 3));
    flag.setAttribute("normal", new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
    return merged([paint(sail, 0xefe6d0, (x) => 0.86 + 0.14 * Math.cos(x * 1.4)), paint(yard, 0x6a4a2c), paint(nest, 0x7a5632), paint(flag, 0x1c1c20)]);
  }
  if (look === "pylon") {
    const lamp = new THREE.SphereGeometry(1.7, 10, 8);
    return paint(lamp, 0xff4a3a);
  }
  if (look === "candy-cane") {
    // the crook
    const crook = new THREE.TorusGeometry(2.4, 1, 10, 18, Math.PI);
    crook.translate(2.4, 0, 0);
    return paint2(crook, 0xfbfbf6, 0xd9263a, (x, y) => Math.sin(Math.atan2(y, x - 2.4) * 5) > 0);
  }
  if (look === "sunflower") {
    // the head, turned to the hole: a dark disc in a ring of petals
    const disc = new THREE.CylinderGeometry(2.6, 2.6, 0.5, 18);
    disc.rotateX(Math.PI / 2);
    const parts: THREE.BufferGeometry[] = [paint(disc, 0x5a3a1c, (x, y) => 0.8 + 0.25 * Math.abs(Math.sin(x * 9) * Math.cos(y * 9)))];
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      const petal = new THREE.SphereGeometry(1, 6, 4);
      petal.scale(1.9, 0.62, 0.16);
      petal.translate(4.0, 0, 0);
      petal.rotateZ(a);
      parts.push(paint(petal, i % 2 ? 0xf7c81e : 0xf2b40e));
    }
    return merged(parts);
  }
  return null;
}

/**
 * `scannedCrowns`: the Realistic look gives the giant trees crowns of its own scanned leaves
 * (courseForest.ts), so the drawn masses of leaves are left out here.
 */
export function buildSetPieceMeshes(parent: THREE.Group, field: CourseField, layout: SetPieceLayout, d: Disposables, scannedCrowns = false): void {
  if (layout.pillars.length === 0 && !layout.teeLook) return;
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0, side: THREE.DoubleSide });
  const flat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0, flatShading: true });
  d.push(mat, flat);
  const dummy = new THREE.Object3D();
  const group = new THREE.Group();
  group.name = "hole-set-pieces";
  parent.add(group);

  const byLook = new Map<PillarLook, Pillar[]>();
  for (const p of layout.pillars) {
    const list = byLook.get(p.look);
    if (list) list.push(p);
    else byLook.set(p.look, [p]);
  }
  for (const [look, list] of byLook) {
    const geo = unitShape(look);
    d.push(geo);
    const inst = new THREE.InstancedMesh(geo, FACETED.has(look) ? flat : mat, list.length);
    const top = scannedCrowns && (look === "giant-tree" || look === "split-tree") ? null : topShape(look);
    const tints = TINTS[look];
    const tint = new THREE.Color();
    const tops = top ? new THREE.InstancedMesh(top, flat, list.length) : null;
    if (top) d.push(top);
    list.forEach((p, i) => {
      // across the hole to the right of its line, and the way from the line out to this pillar
      const rx = -Math.cos(p.facing);
      const rz = Math.sin(p.facing);
      const out = p.side || 1;
      let yaw = p.facing;
      let tilt = 0;
      if (look === "split-tree" || look === "anthill" || look === "hull") {
        // the cut face towards the line of play; a cloven trunk leans away from the cleft
        yaw = Math.atan2(-out * rz, out * rx);
        tilt = look === "split-tree" ? -0.13 : 0;
      } else if (!SQUARE.has(look)) {
        yaw = p.dice * Math.PI * 2;
        tilt = look === "pencil" ? (p.dice - 0.5) * 0.24 : look === "sunflower" ? (p.dice - 0.5) * 0.08 : 0;
      }
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, yaw, tilt);
      dummy.scale.set(p.radius, p.height, look === "board" ? p.radius * 0.5 : p.radius);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      if (tints) inst.setColorAt(i, tint.setHex(tints[Math.min(tints.length - 1, Math.floor(p.dice * tints.length))]));
      if (tops) {
        // where the pillar's top is, leaning as it leans
        const lean = Math.sin(-tilt) * p.height;
        const tx = p.x + Math.cos(yaw) * lean;
        const tz = p.z - Math.sin(yaw) * lean;
        if (look === "sunflower") {
          // the head faces the line of play (or, round a green, the green), a little bowed
          const toLine = p.side === 0 ? p.facing : Math.atan2(-out * rx, -out * rz);
          dummy.position.set(tx + Math.sin(toLine) * p.radius * 0.9, p.y + p.height * Math.cos(tilt), tz + Math.cos(toLine) * p.radius * 0.9);
          dummy.rotation.set(-0.22, toLine, 0, "YXZ");
        } else {
          const up = look === "giant-tree" ? 0.82 : look === "split-tree" ? 0.9 : look === "mushroom" ? 0.97 : 1;
          dummy.position.set(tx, p.y + p.height * Math.cos(tilt) * up, tz);
          dummy.rotation.set(0, yaw, 0);
        }
        dummy.scale.setScalar(p.radius);
        dummy.updateMatrix();
        tops.setMatrixAt(i, dummy.matrix);
      }
    });
    for (const m of tops ? [inst, tops] : [inst]) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      m.castShadow = true;
      m.receiveShadow = true;
      m.computeBoundingSphere();
      group.add(m);
    }
  }

  // from leg to leg: a croquet hoop's bow, a ring of light, a gantry's beam
  for (const a of layout.arches) buildArch(group, a, mat, flat, d);

  if (layout.teeLook) buildSkyTee(group, field, layout, mat, flat, d, scannedCrowns);
}

function buildArch(group: THREE.Group, a: Arch, mat: THREE.Material, flat: THREE.Material, d: Disposables): void {
  const span = Math.hypot(a.bx - a.ax, a.bz - a.az);
  const yaw = -Math.atan2(a.bz - a.az, a.bx - a.ax);
  const mid = new THREE.Vector3((a.ax + a.bx) / 2, a.y, (a.az + a.bz) / 2);
  const beam = a.look === "girder" || a.look === "runestone" || a.look === "quartz";
  let geo: THREE.BufferGeometry;
  if (beam) {
    // a straight beam across the tops (a gantry, the lintel of a portal)
    const box = new THREE.BoxGeometry(span + a.thickness * 2, a.thickness * 2, a.thickness * 2, 24, 1, 1);
    box.translate(0, a.thickness, 0);
    geo = a.look === "girder" ? paint2(box, 0xf2c21a, 0x202024, (x) => Math.floor((x + span) * 0.35) % 4 === 3) : a.look === "runestone" ? paint2(box, 0x719e9c, 0xffc65a, (x) => Math.abs(x) < span * 0.06 || Math.abs(x) > span * 0.45) : paint(box, 0xf2efe9);
  } else {
    const bow = new THREE.TorusGeometry(span / 2, a.thickness, 8, 32, Math.PI);
    geo = a.look === "candy-cane" ? paint2(bow, 0xfbfbf6, 0xd9263a, (x, y) => Math.sin(Math.atan2(y, x) * 14) > 0) : paint(bow, a.look === "portal" ? 0xbdf6ff : a.look === "horseshoe" ? 0xb4bac4 : 0xf4f4f0);
  }
  d.push(geo);
  const mesh = new THREE.Mesh(geo, beam ? flat : mat);
  mesh.position.copy(mid);
  // (in the plane through both legs)
  mesh.rotation.y = yaw;
  mesh.castShadow = true;
  group.add(mesh);
  if (a.look === "runestone" || a.look === "portal") {
    // what one plays through: the portal's own light, between the legs (a ball flies through it)
    const paneMat = new THREE.MeshBasicMaterial({ color: a.look === "runestone" ? 0xffd97a : 0x7fe9ff, transparent: true, opacity: a.look === "runestone" ? 0.42 : 0.16, side: THREE.DoubleSide, depthWrite: false });
    const height = a.look === "runestone" ? 30 : 20;
    let paneGeo: THREE.BufferGeometry;
    if (a.look === "runestone") {
      // Keep the portal edge visible while leaving the player's sightline clear.
      const glow = new THREE.PlaneGeometry(span - a.thickness * 2, height, 12, 6);
      const uv = glow.getAttribute("uv");
      const tint = new THREE.BufferAttribute(new Float32Array(uv.count * 4), 4);
      for (let i = 0; i < uv.count; i++) {
        const edge = Math.min(uv.getX(i), 1 - uv.getX(i), 1 - uv.getY(i));
        tint.setXYZW(i, 1, 1, 1, Math.exp(-edge * 22));
      }
      glow.setAttribute("color", tint);
      paneMat.vertexColors = true;
      paneMat.forceSinglePass = true;
      paneGeo = glow;
    } else {
      paneGeo = new THREE.CircleGeometry(span / 2 - a.thickness, 28, 0, Math.PI);
    }
    d.push(paneMat, paneGeo);
    const pane = new THREE.Mesh(paneGeo, paneMat);
    pane.position.set(mid.x, a.look === "runestone" ? a.y - height / 2 : a.y, mid.z);
    pane.rotation.y = yaw;
    group.add(pane);
  }
}

/** What a tall tee stands on: a trunk round the tee's pillar of ground, its sawn top the floor round the tee. */
function buildSkyTee(group: THREE.Group, field: CourseField, layout: SetPieceLayout, mat: THREE.Material, flat: THREE.Material, d: Disposables, scannedCrowns: boolean): void {
  const look = layout.teeLook;
  const [tx, tz] = field.hole.teePos;
  const top = field.hole.teeElevation + 0.2;
  let foot = Infinity;
  for (let a = 0; a < 12; a++) foot = Math.min(foot, field.sampleHeight(tx + Math.cos(a * 0.5236) * 19, tz + Math.sin(a * 0.5236) * 19));
  foot -= 3;
  const h = top - foot;
  const R = 15;
  const tree = look === "tree-top" || look === "stump";
  // a tree's foot flares; a tower, a crane's mast and a cake stand straight
  const pts = (tree ? [[R * 1.7, 0], [R * 1.3, 0.03], [R * 1.08, 0.1], [R, 0.3], [R * 0.99, 1]] : [[R * 1.04, 0], [R, 0.02], [R, 1]]).map(([r, y]) => new THREE.Vector2(r, y * h));
  const drum = new THREE.LatheGeometry(pts, 26);
  const trunk =
    look === "timber"
      ? // a tower of planks, iron-bound
        paint2(drum, 0x7a5632, 0x2e2e32, (_x, y) => Math.abs(y - h * 0.3) < 0.9 || Math.abs(y - h * 0.94) < 0.9)
      : look === "steel"
        ? // grey steel, a band of warning stripes under the floor
          paint2(drum, 0x8d949e, 0xf2c21a, (x, y, z) => y > h - 5 && Math.sin(Math.atan2(z, x) * 12) > 0)
        : look === "cake"
          ? // sponge, with icing run down from the top
            paint2(drum, 0xe9b874, 0xff8fb8, (x, y, z) => y > h - 5 - 3.5 * Math.abs(Math.sin(Math.atan2(z, x) * 7)))
          : paint(drum, 0x6b4a2f, stripes(13, 0.66, 1.08));
  // the sawn top: year rings
  const rings: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 9; i++) {
    const ring = new THREE.RingGeometry((R * 0.99 * i) / 9, (R * 0.99 * (i + 1)) / 9, 26, 1);
    ring.rotateX(-Math.PI / 2);
    ring.translate(0, h, 0);
    rings.push(paint(ring, look === "steel" ? (i % 2 ? 0x9aa1ab : 0x868d97) : look === "cake" ? (i % 2 ? 0xffa6c6 : 0xff8fb8) : i % 2 ? 0xd9b47e : 0xc59c63));
  }
  const parts: THREE.BufferGeometry[] = [trunk, ...rings];
  if (look === "tree-top" && !scannedCrowns) {
    // the tree's own leaves round and below the tee: one stands in its crown
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + 0.3;
      const r = 8 + (i % 3) * 2.2;
      const blob = new THREE.IcosahedronGeometry(r, 1);
      blob.translate(Math.cos(a) * (R + r * 0.75), h - 7 - (i % 4) * 4.5, Math.sin(a) * (R + r * 0.75));
      parts.push(paint(blob, [0x3f8a2e, 0x4a9a34, 0x367a2a, 0x56a83c][i % 4], (_x, y) => 0.7 + 0.35 * Math.min(1, Math.max(0, (y - (h - 26)) / 26))));
    }
  }
  const geo = merged(parts);
  d.push(geo);
  const mesh = new THREE.Mesh(geo, look === "tree-top" && !scannedCrowns ? flat : mat);
  mesh.position.set(tx, foot, tz);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
}
