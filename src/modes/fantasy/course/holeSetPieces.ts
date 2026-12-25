// ============================================================================
// What a hole is remembered for.
//
// A course's holes are laid out after a real course and each has its own land,
// but a fantasy course is walked for what happens on it, and eighteen holes of
// the same thing with another shape are one hole played eighteen times. Here
// each hole of a fantasy course is given something of its own, built from a few
// kinds of thing a ball has to do with:
//
//   sky tee    the tee stands on top of something tall: the hole lies below it
//   gate       two colossal things the hole is played between (a split tree, an
//              anthill cut in two, a croquet hoop), sometimes with an arch over
//   wall       a row of things across the hole with one gap in it (a fence with
//              a board missing)
//   colonnade  a row of colossi along the hole's edge (the giant trees where
//              the garden ends)
//   slalom     single things standing in the fairway to be played round
//   ring       a circle of things round the green, open towards the fairway
//
// What they look like is the course's own (setPieceMeshes.ts); what they are to
// a ball is a pillar: solid from the ground up (treeObstacles.ts), the same in
// every look, flown through on the family rules like every tree.
//
// Pure: no three.js, no DOM (tested under Node, server/holeSetPiecesTest.mjs).
// ============================================================================

import type { CourseField } from "./courseTerrain";
import type { CourseThemeId } from "./courseTypes";
import type { TreeObstacleSpec } from "./treeObstacles";

/** What a pillar looks like (setPieceMeshes.ts draws each). */
export type PillarLook =
  | "giant-tree" // a tree as an ant sees it: a trunk like a tower, its crown far overhead
  | "split-tree" // half of a trunk cloven down the middle, leaning away from the cleft
  | "anthill" // half an anthill
  | "hoop" // a croquet hoop's leg
  | "board" // a board of a picket fence
  | "sunflower"
  | "pencil";

export type SkyTeeLook = "tree-top" | "stump";

type Common = { look: PillarLook; radius: number; height: number };
export type SetPiece =
  | { kind: "sky-tee"; rise: number; look: SkyTeeLook }
  | ({ kind: "gate"; t: number; gap: number; arch?: boolean } & Common)
  | ({ kind: "wall"; t: number; gap: number; every: number; reach: number } & Common)
  | ({ kind: "colonnade"; from: number; to: number; side: -1 | 1 | 0; every: number; beyond: number } & Common)
  | ({ kind: "slalom"; at: [number, number][] } & Common)
  | ({ kind: "ring"; count: number; beyond: number } & Common);

export type Pillar = {
  look: PillarLook;
  x: number;
  y: number;
  z: number;
  radius: number;
  height: number;
  /** which way its face is turned (towards the line of play), and to which side of that line it stands (−1, 0, 1) */
  facing: number;
  side: number;
  dice: number;
};
/** An arch from the top of one pillar to the top of another. */
export type Arch = { look: PillarLook; ax: number; az: number; bx: number; bz: number; y: number; thickness: number };

export type SetPieceLayout = {
  pieces: SetPiece[];
  teeRise: number;
  teeLook: SkyTeeLook | null;
  pillars: Pillar[];
  arches: Arch[];
  /** the pillars as a ball meets them */
  obstacles: TreeObstacleSpec[];
};

// ---- the shapes used on Jätteträdgården ----
const GIANT_TREE: Common = { look: "giant-tree", radius: 10, height: 150 };
const SPLIT_TREE: Common = { look: "split-tree", radius: 9, height: 72 };
const ANTHILL: Common = { look: "anthill", radius: 24, height: 32 };
const HOOP: Common = { look: "hoop", radius: 0.9, height: 24 };
const BOARD: Common = { look: "board", radius: 3.4, height: 36 };
const SUNFLOWER: Common = { look: "sunflower", radius: 1.5, height: 46 };
const PENCIL: Common = { look: "pencil", radius: 2.1, height: 38 };

/**
 * Each course's holes, by number. A hole not named here is played as its land and its layout make
 * it (the Block Worlds have landscapes of their own for this: blockField.ts).
 */
export const HOLE_SET_PIECES: Partial<Record<CourseThemeId, Record<number, SetPiece[]>>> = {
  // You are the size of an ant in a back garden. Out by the hedge the trees begin, and a tree is a
  // tower whose top is out of sight; a croquet set, a picket fence, the pencils somebody left on
  // the lawn and an anthill are landscape.
  "giant-garden": {
    1: [{ kind: "ring", count: 7, beyond: 16, ...SUNFLOWER }],
    2: [{ kind: "colonnade", from: 0.08, to: 0.97, side: 1, every: 62, beyond: 34, ...GIANT_TREE }],
    3: [{ kind: "sky-tee", rise: 38, look: "tree-top" }],
    4: [{ kind: "gate", t: 0.5, gap: 34, ...SPLIT_TREE }],
    5: [{ kind: "gate", t: 0.45, gap: 26, ...ANTHILL }],
    6: [{ kind: "colonnade", from: 0.05, to: 0.98, side: 0, every: 70, beyond: 30, ...GIANT_TREE }],
    7: [
      { kind: "gate", t: 0.3, gap: 30, arch: true, ...HOOP },
      { kind: "gate", t: 0.5, gap: 28, arch: true, ...HOOP },
      { kind: "gate", t: 0.7, gap: 26, arch: true, ...HOOP },
    ],
    8: [{ kind: "slalom", at: [[0.34, -0.3], [0.5, 0.28], [0.66, -0.22]], ...PENCIL }],
    9: [{ kind: "wall", t: 0.55, gap: 30, every: 8.4, reach: 150, ...BOARD }],
    10: [{ kind: "sky-tee", rise: 24, look: "stump" }, { kind: "ring", count: 9, beyond: 18, ...SUNFLOWER }],
    11: [{ kind: "colonnade", from: 0.05, to: 0.6, side: -1, every: 60, beyond: 32, ...GIANT_TREE }, { kind: "gate", t: 0.72, gap: 32, ...SPLIT_TREE }],
    12: [{ kind: "sky-tee", rise: 55, look: "tree-top" }],
    13: [{ kind: "slalom", at: [[0.25, 0.3], [0.38, -0.32], [0.5, 0.2], [0.62, -0.26], [0.74, 0.3]], ...SUNFLOWER }],
    14: [{ kind: "gate", t: 0.34, gap: 28, ...ANTHILL }, { kind: "gate", t: 0.66, gap: 24, ...ANTHILL }],
    15: [{ kind: "wall", t: 0.4, gap: 32, every: 8.4, reach: 150, ...BOARD }, { kind: "gate", t: 0.76, gap: 26, arch: true, ...HOOP }],
    16: [{ kind: "colonnade", from: 0.12, to: 0.92, side: 0, every: 26, beyond: 12, ...SUNFLOWER }],
    17: [{ kind: "sky-tee", rise: 32, look: "tree-top" }, { kind: "gate", t: 0.48, gap: 36, ...SPLIT_TREE }],
    18: [{ kind: "colonnade", from: 0.05, to: 0.98, side: 0, every: 74, beyond: 36, ...GIANT_TREE }, { kind: "gate", t: 0.8, gap: 28, arch: true, ...HOOP }, { kind: "slalom", at: [[0.4, 0.26], [0.56, -0.26]], ...PENCIL }],
  },
};

export function setPiecesOf(theme: CourseThemeId, holeNumber: number): SetPiece[] {
  return HOLE_SET_PIECES[theme]?.[holeNumber] ?? [];
}

/** How far the hole's tee stands above its ground on something tall (m; 0 on an ordinary tee). */
export function teeRiseOf(theme: CourseThemeId, holeNumber: number): number {
  for (const p of setPiecesOf(theme, holeNumber)) if (p.kind === "sky-tee") return p.rise;
  return 0;
}

/** How much of a pillar's drawn radius is solid to a ball (an anthill is a cone: narrower than its foot). */
function solidShare(look: PillarLook): number {
  return look === "anthill" ? 0.6 : 1;
}

function hash(a: number, b: number): number {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

const layouts = new WeakMap<CourseField, SetPieceLayout>();

/** Where the hole's set pieces stand (worked out once for a field and kept). */
export function placeSetPieces(field: CourseField): SetPieceLayout {
  let layout = layouts.get(field);
  if (!layout) {
    layout = makeLayout(field);
    layouts.set(field, layout);
  }
  return layout;
}

function makeLayout(field: CourseField): SetPieceLayout {
  const pieces = field.block ? [] : setPiecesOf(field.theme, field.hole.holeNumber);
  const layout: SetPieceLayout = { pieces, teeRise: 0, teeLook: null, pillars: [], arches: [], obstacles: [] };
  if (pieces.length === 0) return layout;
  const { hole, bounds, samples } = field;
  const [teeX, teeZ] = hole.teePos;
  const seed = hole.holeNumber * 7.13;

  /** The line of play at t (0 tee, 1 green): the point, and the unit vector across the hole to its right. */
  const lineAt = (t: number): { x: number; z: number; rx: number; rz: number; heading: number } => {
    const f = Math.min(samples.length - 1.001, Math.max(0, t * (samples.length - 1)));
    const i = Math.floor(f);
    const k = f - i;
    const a = samples[i];
    const b = samples[i + 1];
    const tx = a.tx + (b.tx - a.tx) * k;
    const tz = a.tz + (b.tz - a.tz) * k;
    const len = Math.hypot(tx, tz) || 1;
    return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, rx: -tz / len, rz: tx / len, heading: Math.atan2(tx, tz) };
  };
  /** A pillar may stand here: on the hole's ground, on dry land, off the green and well away from the tee. */
  const free = (x: number, z: number, radius: number): boolean => {
    if (x < bounds.minX + radius || x > bounds.maxX - radius || z < bounds.minZ + radius || z > bounds.maxZ - radius) return false;
    if (Math.hypot(x - teeX, z - teeZ) < radius + 30) return false;
    if ((field.greenNormDist(x, z) - 1) * hole.greenRadius < radius + 7) return false;
    const surf = field.sampleSurface(x, z);
    if (surf === "water" || surf === "bunker" || surf === "green" || surf === "tee") return false;
    return field.sampleHeight(x, z) > field.waterLevel + 0.4;
  };
  const stand = (c: Common, x: number, z: number, facing: number, side: number): Pillar | null => {
    if (!free(x, z, c.radius)) return null;
    // (no two of them in each other)
    if (layout.pillars.some((o) => Math.hypot(o.x - x, o.z - z) < (o.radius + c.radius) * 0.9)) return null;
    // its foot at the lowest ground under it
    let y = field.sampleHeight(x, z);
    for (let a = 0; a < 6; a++) y = Math.min(y, field.sampleHeight(x + Math.cos(a * 1.047) * c.radius * 0.8, z + Math.sin(a * 1.047) * c.radius * 0.8));
    const p: Pillar = { look: c.look, x, y: y - 0.4, z, radius: c.radius, height: c.height, facing, side, dice: hash(x * 0.37 + seed, z * 0.53) };
    layout.pillars.push(p);
    return p;
  };

  for (const piece of pieces) {
    if (piece.kind === "sky-tee") {
      layout.teeRise = piece.rise;
      layout.teeLook = piece.look;
    } else if (piece.kind === "gate") {
      // the two sides of the gate, the hole's line through the middle of it; where one side cannot
      // stand (water, sand) the gate is moved along the hole a little
      for (const shift of [0, 0.04, -0.04, 0.08, -0.08, 0.12, -0.12]) {
        const l = lineAt(piece.t + shift);
        const off = piece.gap / 2 + piece.radius;
        const ax = l.x - l.rx * off;
        const az = l.z - l.rz * off;
        const bx = l.x + l.rx * off;
        const bz = l.z + l.rz * off;
        if (!free(ax, az, piece.radius) || !free(bx, bz, piece.radius)) continue;
        const a = stand(piece, ax, az, l.heading, -1);
        const b = stand(piece, bx, bz, l.heading, 1);
        if (a && b && piece.arch) layout.arches.push({ look: piece.look, ax, az, bx, bz, y: Math.max(a.y, b.y) + piece.height, thickness: piece.radius });
        break;
      }
    } else if (piece.kind === "wall") {
      const l = lineAt(piece.t);
      for (let off = piece.gap / 2 + piece.radius; off < piece.reach; off += piece.every) {
        stand(piece, l.x - l.rx * off, l.z - l.rz * off, l.heading, -1);
        stand(piece, l.x + l.rx * off, l.z + l.rz * off, l.heading, 1);
      }
    } else if (piece.kind === "colonnade") {
      // along the hole's edge, each as near as the mown ground lets its trunk stand, in no straight line
      let length = 0;
      for (let i = 1; i < samples.length; i++) length += Math.hypot(samples[i].x - samples[i - 1].x, samples[i].z - samples[i - 1].z);
      const n = Math.max(1, Math.round(((piece.to - piece.from) * length) / piece.every));
      for (const side of piece.side === 0 ? [-1, 1] : [piece.side]) {
        for (let i = 0; i <= n; i++) {
          const t = piece.from + ((piece.to - piece.from) * (i + (side > 0 ? 0.5 : 0))) / (n + 0.5);
          const l = lineAt(t);
          const wander = (hash(i * 3.1 + seed, side * 7.7) - 0.5) * piece.every * 0.35;
          let off = hole.fairwayWidth * 0.5 + piece.beyond + piece.radius + Math.abs(wander);
          for (let k = 0; k < 6 && field.fairwaySd(l.x + l.rx * off * side, l.z + l.rz * off * side) < piece.radius + 8; k++) off += 10;
          stand(piece, l.x + l.rx * off * side, l.z + l.rz * off * side, l.heading, side);
        }
      }
    } else if (piece.kind === "slalom") {
      for (const [t, across] of piece.at) {
        const l = lineAt(t);
        // (beside the line of play, never on it: the hole can always be played straight)
        const off = Math.sign(across) * Math.max(piece.radius + 9, Math.abs(across) * hole.fairwayWidth * 0.5);
        stand(piece, l.x + l.rx * off, l.z + l.rz * off, l.heading, Math.sign(across));
      }
    } else if (piece.kind === "ring") {
      // round the green, open on the side the ball comes in from
      const last = lineAt(1);
      const back = last.heading;
      const r = hole.greenRadius * 1.3 + piece.beyond;
      for (let i = 0; i < piece.count; i++) {
        const ang = back + (((i + 0.5) / piece.count) * 2 - 1) * Math.PI * 0.72;
        const x = hole.greenPos[0] + Math.sin(ang) * r;
        const z = hole.greenPos[1] + Math.cos(ang) * r;
        stand(piece, x, z, ang + Math.PI, 0);
      }
    }
  }
  for (const p of layout.pillars) {
    const solid = p.radius * solidShare(p.look);
    layout.obstacles.push({ x: p.x, z: p.z, height: p.height * (p.look === "anthill" ? 0.62 : 1), crownRadius: solid, conifer: false, trunkRadius: solid });
  }
  return layout;
}
