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

export function buildSetPieceMeshes(parent: THREE.Group, field: CourseField, layout: SetPieceLayout, d: Disposables): void {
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
    const inst = new THREE.InstancedMesh(geo, look === "anthill" || look === "pencil" || look === "termite" ? flat : mat, list.length);
    const top = topShape(look);
    const tops = top ? new THREE.InstancedMesh(top, flat, list.length) : null;
    if (top) d.push(top);
    list.forEach((p, i) => {
      // across the hole to the right of its line, and the way from the line out to this pillar
      const rx = -Math.cos(p.facing);
      const rz = Math.sin(p.facing);
      const out = p.side || 1;
      let yaw = p.facing;
      let tilt = 0;
      if (look === "split-tree" || look === "anthill") {
        // the cut face towards the line of play; a cloven trunk leans away from the cleft
        yaw = Math.atan2(-out * rz, out * rx);
        tilt = look === "split-tree" ? -0.13 : 0;
      } else if (look === "giant-tree" || look === "pencil" || look === "sunflower" || look === "mushroom" || look === "termite") {
        yaw = p.dice * Math.PI * 2;
        tilt = look === "pencil" ? (p.dice - 0.5) * 0.24 : look === "sunflower" ? (p.dice - 0.5) * 0.08 : 0;
      }
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, yaw, tilt);
      dummy.scale.set(p.radius, p.height, look === "board" ? p.radius * 0.5 : p.radius);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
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
          dummy.position.set(tx, p.y + p.height * Math.cos(tilt) * (look === "giant-tree" ? 0.82 : look === "mushroom" ? 0.97 : 0.9), tz);
          dummy.rotation.set(0, yaw, 0);
        }
        dummy.scale.setScalar(p.radius);
        dummy.updateMatrix();
        tops.setMatrixAt(i, dummy.matrix);
      }
    });
    for (const m of tops ? [inst, tops] : [inst]) {
      m.instanceMatrix.needsUpdate = true;
      m.castShadow = true;
      m.receiveShadow = true;
      m.computeBoundingSphere();
      group.add(m);
    }
  }

  // arches from leg to leg (a croquet hoop's bow)
  for (const a of layout.arches) buildArch(group, a, mat, d);

  if (layout.teeLook) buildSkyTee(group, field, layout, mat, flat, d);
}

function buildArch(group: THREE.Group, a: Arch, mat: THREE.Material, d: Disposables): void {
  const span = Math.hypot(a.bx - a.ax, a.bz - a.az);
  const bow = paint(new THREE.TorusGeometry(span / 2, a.thickness, 8, 28, Math.PI), 0xf4f4f0);
  d.push(bow);
  const mesh = new THREE.Mesh(bow, mat);
  mesh.position.set((a.ax + a.bx) / 2, a.y, (a.az + a.bz) / 2);
  // (the bow stands in the plane through both legs)
  mesh.rotation.y = -Math.atan2(a.bz - a.az, a.bx - a.ax);
  mesh.castShadow = true;
  group.add(mesh);
}

/** What a tall tee stands on: a trunk round the tee's pillar of ground, its sawn top the floor round the tee. */
function buildSkyTee(group: THREE.Group, field: CourseField, layout: SetPieceLayout, mat: THREE.Material, flat: THREE.Material, d: Disposables): void {
  const [tx, tz] = field.hole.teePos;
  const top = field.hole.teeElevation + 0.2;
  let foot = Infinity;
  for (let a = 0; a < 12; a++) foot = Math.min(foot, field.sampleHeight(tx + Math.cos(a * 0.5236) * 19, tz + Math.sin(a * 0.5236) * 19));
  foot -= 3;
  const h = top - foot;
  const R = 15;
  const pts = [[R * 1.7, 0], [R * 1.3, 0.03], [R * 1.08, 0.1], [R, 0.3], [R * 0.99, 1]].map(([r, y]) => new THREE.Vector2(r, y * h));
  const trunk = paint(new THREE.LatheGeometry(pts, 26), 0x6b4a2f, stripes(13, 0.66, 1.08));
  // the sawn top: year rings
  const rings: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 9; i++) {
    const ring = new THREE.RingGeometry((R * 0.99 * i) / 9, (R * 0.99 * (i + 1)) / 9, 26, 1);
    ring.rotateX(-Math.PI / 2);
    ring.translate(0, h, 0);
    rings.push(paint(ring, i % 2 ? 0xd9b47e : 0xc59c63));
  }
  const parts: THREE.BufferGeometry[] = [trunk, ...rings];
  if (layout.teeLook === "tree-top") {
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
  const mesh = new THREE.Mesh(geo, layout.teeLook === "tree-top" ? flat : mat);
  mesh.position.set(tx, foot, tz);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
}
