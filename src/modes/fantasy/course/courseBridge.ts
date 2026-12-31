// The footbridge (or, where the water is too wide to cross, the jetty) of a hole that has one.
//
// The hole says roughly where it stands; where its ends come to rest is read off the ground as it
// was built, because the water of a hole is shaped after the hole is laid out (a stream widens with
// the corridor it crosses, a pond takes the hollow it lies in). So the bridge is measured against
// the water that is there: it finds the banks, spans from one to the other, and stands on piles.
import * as THREE from "three";
import type { CoursePalette } from "./courseTypes";

/** What the bridge needs to know of the ground. */
export type BridgeGround = {
  hole: { hasBridge?: boolean; bridgePos?: [number, number] };
  waterLevel: number;
  teeHeading: number;
  sampleHeight(x: number, z: number): number;
};

export type BridgeSpan = {
  /** The end on the near bank, and the far end (the other bank; or, for a jetty, out over the water). */
  ax: number;
  az: number;
  bx: number;
  bz: number;
  /** The height of the deck at each end. */
  ay: number;
  by: number;
  /** A jetty stands out from one bank: the water was too wide to bridge. */
  jetty: boolean;
};

/** The longest stretch of water a footbridge crosses; wider water gets a jetty from the bank. */
export const MAX_BRIDGE_M = 60;
const JETTY_M = 18;
/** How far onto the bank the deck runs. */
const ONTO_BANK = 1.6;

/** Where the bridge of this hole stands, or null if the hole has none (or no water to cross). */
export function courseBridgeSpan(field: BridgeGround): BridgeSpan | null {
  const pos = field.hole.bridgePos;
  if (!field.hole.hasBridge || !pos) return null;
  const wl = field.waterLevel;
  const wet = (x: number, z: number): boolean => field.sampleHeight(x, z) < wl + 0.12;
  let cx = pos[0];
  let cz = pos[1];
  if (!wet(cx, cz)) {
    // the water moved when the hole was shaped: the nearest of it
    let found = false;
    for (let r = 2; r <= 100 && !found; r += 2) {
      for (let a = 0; a < 24; a++) {
        const x = pos[0] + Math.cos((a * Math.PI) / 12) * r;
        const z = pos[1] + Math.sin((a * Math.PI) / 12) * r;
        if (wet(x, z)) {
          cx = x;
          cz = z;
          found = true;
          break;
        }
      }
    }
    if (!found) return null;
  }
  // how far the water runs from there in a direction, as a deck a few metres wide meets it
  const reach = (dx: number, dz: number): number => {
    let far = 0;
    for (const off of [-1.5, 0, 1.5]) {
      const ox = cx - dz * off;
      const oz = cz + dx * off;
      let d = 0;
      while (d < 100 && wet(ox + dx * d, oz + dz * d)) d += 0.5;
      far = Math.max(far, d);
    }
    return far;
  };
  const play = Math.atan2(-Math.cos(field.teeHeading), Math.sin(field.teeHeading));
  type Crossing = { len: number; a: number; fwd: number; back: number };
  let best: Crossing = { len: Infinity, a: play, fwd: 0, back: 0 };
  let along: Crossing = best;
  for (let i = 0; i < 18; i++) {
    const a = play + (i * Math.PI) / 18;
    const fwd = reach(Math.cos(a), Math.sin(a));
    const back = reach(-Math.cos(a), -Math.sin(a));
    const c = { len: fwd + back, a, fwd, back };
    // A tangent to the bank can be the shortest crossing when only one
    // railing is over water. Require a predominantly wet deck centreline.
    const dx = Math.cos(a), dz = Math.sin(a);
    const start = -back - ONTO_BANK, end = fwd + ONTO_BANK;
    const at = (u: number) => wet(cx + u * dx, cz + u * dz);
    if (at(start) || at(end)) continue;
    let submerged = 0;
    for (let d = start + 0.125; d < end; d += 0.25) if (at(d)) submerged += 0.25;
    if (submerged < (end - start) * 0.6) continue;
    if (i === 0) along = c;
    if (c.len < best.len) best = c;
  }
  // players walk the line of play: the bridge crosses that way unless it is much the longer way over
  if (along.len <= MAX_BRIDGE_M && along.len <= best.len * 1.35) best = along;
  const endHeight = (x: number, z: number): number => Math.min(wl + 2.2, Math.max(wl + 0.55, field.sampleHeight(x, z) + 0.1));
  if (best.len <= MAX_BRIDGE_M) {
    const dx = Math.cos(best.a);
    const dz = Math.sin(best.a);
    const ax = cx - dx * (best.back + ONTO_BANK);
    const az = cz - dz * (best.back + ONTO_BANK);
    const bx = cx + dx * (best.fwd + ONTO_BANK);
    const bz = cz + dz * (best.fwd + ONTO_BANK);
    return { ax, az, bx, bz, ay: endHeight(ax, az), by: endHeight(bx, bz), jetty: false };
  }
  // too wide: a jetty from the nearest bank
  let near = Infinity;
  let na = 0;
  for (let i = 0; i < 36; i++) {
    const a = (i * Math.PI) / 18;
    const d = reach(Math.cos(a), Math.sin(a));
    if (d < near) {
      near = d;
      na = a;
    }
  }
  if (near >= 100) return null;
  const dx = Math.cos(na);
  const dz = Math.sin(na);
  const ax = cx + dx * (near + ONTO_BANK);
  const az = cz + dz * (near + ONTO_BANK);
  const ay = Math.max(endHeight(ax, az), wl + 0.95); // clear of the water, so it stands on its piles
  return { ax, az, bx: ax - dx * JETTY_M, bz: az - dz * JETTY_M, ay, by: ay, jetty: true };
}

const DECK_WIDTH = 4.2;

export function buildCourseBridge(
  style: CoursePalette["bridgeStyle"],
  span: BridgeSpan,
  field: BridgeGround,
  disposables: { dispose(): void }[],
): THREE.Group {
  const g = new THREE.Group();
  const ddx = span.bx - span.ax;
  const ddz = span.bz - span.az;
  const length = Math.max(4, Math.hypot(ddx, ddz));
  const ux = ddx / length;
  const uz = ddz / length;
  g.position.set((span.ax + span.bx) / 2, 0, (span.az + span.bz) / 2);
  g.rotation.y = Math.atan2(ddx, ddz); // local +z runs from the near end to the far end

  const deckColor =
    style === "stone" ? 0x94a3b8 :
    style === "wafer" ? 0xd99b52 :
    style === "energy" ? 0x38bdf8 :
    style === "voxel" ? 0xb88c52 :
    style === "picket" ? 0x9c6e46 :
    style === "steel" ? 0x64748b :
    0x8a5a34;
  const railColor =
    style === "stone" ? 0x64748b :
    style === "wafer" ? 0xf472b6 :
    style === "energy" ? 0xc084fc :
    style === "voxel" ? 0x7f848a :
    style === "picket" ? 0xf8fafc :
    style === "steel" ? 0xfacc15 :
    0x5c361c;
  const deckMat = new THREE.MeshStandardMaterial({
    color: deckColor,
    roughness: style === "energy" ? 0.2 : style === "steel" ? 0.32 : 0.78,
    metalness: style === "energy" ? 0.6 : style === "steel" ? 0.65 : 0.08,
    emissive: style === "energy" ? 0x1d4ed8 : 0x000000,
    emissiveIntensity: style === "energy" ? 0.45 : 0,
  });
  const railMat = new THREE.MeshStandardMaterial({
    color: railColor,
    roughness: 0.65,
    metalness: style === "energy" ? 0.5 : style === "steel" ? 0.45 : 0.1,
  });
  disposables.push(deckMat, railMat);

  // The deck rises in a low arch between its ends (a jetty lies level).
  const rise = span.jetty ? 0 : Math.min(1.7, Math.max(0.45, length * 0.07));
  const deckY = (u: number): number => span.ay + (span.by - span.ay) * (u + 0.5) + Math.cos(u * Math.PI) * rise;
  const pitchAt = (u: number): number => -Math.atan((span.by - span.ay - Math.PI * Math.sin(u * Math.PI) * rise) / length);
  const dummy = new THREE.Object3D();
  const solid = style === "stone" || style === "voxel"; // laid in one piece, with parapets for rails
  const tint = new THREE.Color();
  let seed = Math.round(span.ax * 31 + span.az * 17) | 0;
  const rnd = (): number => {
    seed = (Math.imul(seed, 1103515245) + 12345) | 0;
    return ((seed >>> 8) & 0xffff) / 0xffff;
  };

  // boards laid across, close enough that the deck reads as one floor
  const boards = Math.max(8, Math.round(length / (solid ? 1.2 : 0.46)));
  const boardLen = length / boards;
  const boardGeo = new THREE.BoxGeometry(DECK_WIDTH, solid ? 0.3 : 0.11, boardLen * (solid ? 1.03 : 0.93));
  const deck = new THREE.InstancedMesh(boardGeo, deckMat, boards);
  for (let i = 0; i < boards; i++) {
    const u = (i + 0.5) / boards - 0.5;
    dummy.position.set(0, deckY(u) - (solid ? 0.1 : 0), u * length);
    dummy.rotation.set(pitchAt(u), 0, 0);
    dummy.updateMatrix();
    deck.setMatrixAt(i, dummy.matrix);
    deck.setColorAt(i, tint.setScalar(solid ? 0.95 + rnd() * 0.08 : 0.86 + rnd() * 0.2));
  }
  deck.castShadow = true;
  deck.receiveShadow = true;
  g.add(deck);
  disposables.push(boardGeo, deck);

  // the beams the boards lie on, one under each edge and one down the middle
  const beams = Math.max(6, Math.round(length / 1.5));
  const beamLen = length / beams;
  const beamGeo = new THREE.BoxGeometry(0.24, 0.42, beamLen * 1.04);
  const beam = new THREE.InstancedMesh(beamGeo, railMat, beams * 3);
  let n = 0;
  for (let i = 0; i < beams; i++) {
    const u = (i + 0.5) / beams - 0.5;
    for (const sx of [-(DECK_WIDTH / 2 - 0.16), 0, DECK_WIDTH / 2 - 0.16]) {
      dummy.position.set(sx, deckY(u) - 0.27, u * length);
      dummy.rotation.set(pitchAt(u), 0, 0);
      dummy.updateMatrix();
      beam.setMatrixAt(n++, dummy.matrix);
    }
  }
  beam.castShadow = true;
  g.add(beam);
  disposables.push(beamGeo, beam);

  // rails: posts with a hand rail and a knee rail (stone and block bridges carry a parapet instead)
  const bays = Math.max(2, Math.round(length / 2.2));
  const railX = DECK_WIDTH / 2 - 0.12;
  if (solid) {
    const wallGeo = new THREE.BoxGeometry(0.34, 0.78, (length / bays) * 1.03);
    const wall = new THREE.InstancedMesh(wallGeo, railMat, bays * 2);
    n = 0;
    for (let i = 0; i < bays; i++) {
      const u = (i + 0.5) / bays - 0.5;
      for (const sx of [-railX, railX]) {
        dummy.position.set(sx, deckY(u) + 0.42, u * length);
        dummy.rotation.set(pitchAt(u), 0, 0);
        dummy.updateMatrix();
        wall.setMatrixAt(n++, dummy.matrix);
      }
    }
    wall.castShadow = true;
    g.add(wall);
    disposables.push(wallGeo, wall);
  } else {
    const postGeo = style === "picket" ? new THREE.BoxGeometry(0.12, 1.16, 0.12) : new THREE.CylinderGeometry(0.07, 0.085, 1.16, 8);
    const post = new THREE.InstancedMesh(postGeo, railMat, (bays + 1) * 2);
    const barGeo = new THREE.BoxGeometry(0.09, 0.09, 1);
    const bar = new THREE.InstancedMesh(barGeo, railMat, bays * 4);
    n = 0;
    let nb = 0;
    for (let i = 0; i <= bays; i++) {
      const u = i / bays - 0.5;
      for (const sx of [-railX, railX]) {
        dummy.position.set(sx, deckY(u) + 0.56, u * length);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        post.setMatrixAt(n++, dummy.matrix);
      }
      if (i === bays) break;
      const u2 = (i + 1) / bays - 0.5;
      const y1 = deckY(u);
      const y2 = deckY(u2);
      const run = length / bays;
      for (const sx of [-railX, railX]) {
        for (const up of [1.08, 0.56]) {
          dummy.position.set(sx, (y1 + y2) / 2 + up, ((u + u2) / 2) * length);
          dummy.rotation.set(-Math.atan((y2 - y1) / run), 0, 0);
          dummy.scale.set(1, 1, Math.hypot(run, y2 - y1) * 1.01);
          dummy.updateMatrix();
          bar.setMatrixAt(nb++, dummy.matrix);
        }
      }
    }
    dummy.scale.set(1, 1, 1);
    post.castShadow = true;
    bar.castShadow = true;
    g.add(post, bar);
    disposables.push(postGeo, post, barGeo, bar);
  }

  // piles down into the bed wherever the deck is over water, with a tie across each pair
  const pileGeo = new THREE.CylinderGeometry(0.15, 0.17, 1, 8);
  const tieGeo = new THREE.BoxGeometry(DECK_WIDTH - 0.2, 0.2, 0.22);
  disposables.push(pileGeo, tieGeo);
  const bents = Math.max(2, Math.round(length / 4.6));
  for (let i = 0; i <= bents; i++) {
    const u = i / bents - 0.5;
    const top = deckY(u) - 0.1;
    const wx = span.ax + ux * (u + 0.5) * length;
    const wz = span.az + uz * (u + 0.5) * length;
    const bed = field.sampleHeight(wx, wz);
    if (bed > top - 0.45) continue; // standing on the bank
    const foot = Math.min(bed, field.waterLevel) - 0.8;
    for (const sx of [-(DECK_WIDTH / 2 - 0.3), DECK_WIDTH / 2 - 0.3]) {
      const pile = new THREE.Mesh(pileGeo, railMat);
      // a jetty's last piles stand up past the deck, to tie a boat to
      const head = span.jetty && i === bents ? top + 1.0 : top;
      pile.scale.y = head - foot;
      pile.position.set(sx, (head + foot) / 2, u * length);
      pile.castShadow = true;
      g.add(pile);
    }
    const tie = new THREE.Mesh(tieGeo, railMat);
    tie.position.set(0, top - 0.42, u * length);
    g.add(tie);
  }
  return g;
}
