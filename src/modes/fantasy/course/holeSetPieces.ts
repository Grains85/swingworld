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
import { teeSpot } from "./courseTees";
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
  | "pencil"
  | "mushroom" // a toadstool the height of a house
  | "termite" // a termite mound: a spire of red earth
  // a pirate island
  | "mast" // a ship's mast, sail set
  | "barrel" // a rum barrel the size of a house
  | "hull" // half the hull of a wreck
  // the Moon
  | "crystal"
  | "pylon" // a mast with a light on top
  | "portal" // a leg of a ring of light
  | "monolith"
  // sweets
  | "candy-cane"
  | "gumdrop"
  | "wafer"
  // the stables
  | "horseshoe" // a leg of a horseshoe stood on its ends
  | "hay" // a round bale
  // the factory
  | "girder" // a leg of a gantry
  | "drum" // an oil drum
  | "container"
  // a Block World
  | "runestone"
  | "quartz"
  | "tnt";

export type SkyTeeLook = "tree-top" | "stump" | "timber" | "steel" | "cake";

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
const MUSHROOM: Common = { look: "mushroom", radius: 3.2, height: 30 };
const TERMITE: Common = { look: "termite", radius: 8, height: 27 };
const MAST: Common = { look: "mast", radius: 1.3, height: 44 };
const BARREL: Common = { look: "barrel", radius: 6, height: 14 };
const HULL: Common = { look: "hull", radius: 9, height: 24 };
const CRYSTAL: Common = { look: "crystal", radius: 5, height: 34 };
const PYLON: Common = { look: "pylon", radius: 0.8, height: 40 };
const PORTAL: Common = { look: "portal", radius: 1, height: 20 };
const MONOLITH: Common = { look: "monolith", radius: 3.2, height: 30 };
const CANE: Common = { look: "candy-cane", radius: 1.4, height: 26 };
const GUMDROP: Common = { look: "gumdrop", radius: 7, height: 8 };
const WAFER: Common = { look: "wafer", radius: 3.4, height: 30 };
const SHOE: Common = { look: "horseshoe", radius: 1.6, height: 22 };
const HAY: Common = { look: "hay", radius: 6.5, height: 9 };
const GIRDER: Common = { look: "girder", radius: 1.8, height: 28 };
const DRUM: Common = { look: "drum", radius: 5, height: 12 };
const CONTAINER: Common = { look: "container", radius: 6, height: 9 };
const RUNESTONE: Common = { look: "runestone", radius: 2.2, height: 30 };
const QUARTZ: Common = { look: "quartz", radius: 1.6, height: 26 };
const TNT: Common = { look: "tnt", radius: 3, height: 9 };
const colonnade = (c: Common, side: -1 | 1 | 0, every: number, beyond: number, from = 0.06, to = 0.97): SetPiece => ({ kind: "colonnade", from, to, side, every, beyond, ...c });
const gate = (c: Common, t: number, gap: number, arch = false): SetPiece => ({ kind: "gate", t, gap, arch, ...c });
const ring = (c: Common, count: number, beyond: number): SetPiece => ({ kind: "ring", count, beyond, ...c });
const slalom = (c: Common, ...at: [number, number][]): SetPiece => ({ kind: "slalom", at, ...c });
const wall = (c: Common, t: number, gap: number): SetPiece => ({ kind: "wall", t, gap, every: c.radius * 2.47, reach: 150, ...c });
const skyTee = (rise: number, look: SkyTeeLook): SetPiece => ({ kind: "sky-tee", rise, look });
const ZIG3: [number, number][] = [[0.34, -0.3], [0.5, 0.28], [0.66, -0.22]];
const ZIG5: [number, number][] = [[0.25, 0.3], [0.38, -0.32], [0.5, 0.2], [0.62, -0.26], [0.74, 0.3]];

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

// The enchanted wood: trees whose tops are out of sight, a tree cloven by lightning to play through,
// tees in the crowns, and toadstools the height of a house, alone, in avenues and in fairy rings.
HOLE_SET_PIECES["magic-golf"] = {
  1: [colonnade(GIANT_TREE, 0, 80, 34)],
  2: [gate(SPLIT_TREE, 0.5, 34)],
  3: [skyTee(34, "tree-top")],
  4: [ring(MUSHROOM, 7, 16)],
  5: [slalom(MUSHROOM, ...ZIG3)],
  6: [colonnade(MUSHROOM, 1, 30, 14)],
  7: [gate(SPLIT_TREE, 0.35, 34), gate(SPLIT_TREE, 0.68, 30)],
  8: [skyTee(50, "tree-top")],
  9: [colonnade(GIANT_TREE, -1, 66, 32), ring(MUSHROOM, 5, 14)],
  10: [gate(MUSHROOM, 0.5, 30)],
  11: [slalom(MUSHROOM, ...ZIG5)],
  12: [colonnade(GIANT_TREE, 1, 70, 32), gate(SPLIT_TREE, 0.6, 32)],
  13: [skyTee(22, "stump"), slalom(MUSHROOM, [0.45, 0.3], [0.62, -0.28])],
  14: [colonnade(MUSHROOM, 0, 36, 12)],
  15: [ring(MUSHROOM, 12, 24)],
  16: [gate(SPLIT_TREE, 0.42, 34), gate(MUSHROOM, 0.75, 28)],
  17: [skyTee(42, "tree-top"), colonnade(GIANT_TREE, 0, 88, 36, 0.2)],
  18: [colonnade(GIANT_TREE, 0, 64, 34), gate(SPLIT_TREE, 0.8, 32), ring(MUSHROOM, 9, 18)],
};

// The jungle: forest giants, a tree cloven to play through, tees in the crowns, and termite mounds
// of red earth, cut in two across the hole or standing in it.
HOLE_SET_PIECES["dino-safari"] = {
  1: [gate(ANTHILL, 0.5, 28)],
  2: [colonnade(GIANT_TREE, -1, 66, 32)],
  3: [skyTee(30, "tree-top")],
  4: [gate(SPLIT_TREE, 0.5, 34)],
  5: [slalom(TERMITE, ...ZIG3)],
  6: [colonnade(GIANT_TREE, 0, 74, 34)],
  7: [gate(ANTHILL, 0.34, 28), gate(ANTHILL, 0.66, 24)],
  8: [skyTee(48, "tree-top")],
  9: [ring(TERMITE, 6, 20)],
  10: [gate(SPLIT_TREE, 0.36, 34), gate(SPLIT_TREE, 0.68, 30)],
  11: [colonnade(GIANT_TREE, 1, 70, 32), gate(ANTHILL, 0.6, 26)],
  12: [skyTee(20, "stump")],
  13: [slalom(TERMITE, ...ZIG5)],
  14: [colonnade(GIANT_TREE, 0, 90, 36), gate(SPLIT_TREE, 0.5, 34)],
  15: [gate(ANTHILL, 0.3, 28), ring(TERMITE, 5, 18)],
  16: [skyTee(38, "tree-top"), gate(SPLIT_TREE, 0.45, 36)],
  17: [colonnade(GIANT_TREE, -1, 60, 30), slalom(TERMITE, [0.45, 0.3], [0.62, -0.28])],
  18: [colonnade(GIANT_TREE, 0, 68, 34), gate(ANTHILL, 0.78, 26)],
};

// A garden with visitors: sunflowers (they are the garden's own) round the greens, in avenues and
// in the way, the picket fence with a board missing, croquet hoops, and the big trees at its edge.
HOLE_SET_PIECES["zombie-garden"] = {
  1: [ring(SUNFLOWER, 7, 16)],
  2: [wall(BOARD, 0.5, 34)],
  3: [slalom(SUNFLOWER, ...ZIG3)],
  4: [colonnade(SUNFLOWER, 0, 28, 12, 0.12, 0.92)],
  5: [gate(HOOP, 0.45, 30, true)],
  6: [skyTee(18, "stump")],
  7: [wall(BOARD, 0.35, 30), ring(SUNFLOWER, 5, 14)],
  8: [colonnade(GIANT_TREE, 1, 66, 32)],
  9: [gate(HOOP, 0.35, 30, true), gate(HOOP, 0.65, 26, true)],
  10: [slalom(SUNFLOWER, ...ZIG5)],
  11: [wall(BOARD, 0.62, 28)],
  12: [skyTee(26, "stump"), gate(HOOP, 0.6, 28, true)],
  13: [colonnade(SUNFLOWER, -1, 22, 12)],
  14: [ring(SUNFLOWER, 11, 22)],
  15: [gate(SPLIT_TREE, 0.5, 34)],
  16: [wall(BOARD, 0.3, 36), wall(BOARD, 0.7, 30)],
  17: [colonnade(GIANT_TREE, -1, 62, 32), slalom(SUNFLOWER, [0.45, 0.3], [0.62, -0.28])],
  18: [colonnade(SUNFLOWER, 0, 34, 12), gate(HOOP, 0.82, 28, true), ring(SUNFLOWER, 9, 18)],
};

// A pirate island: the wreck to sail a ball through, masts with their sails set, rum barrels the
// size of a house in the way, across the hole and round the greens, and a tee in the crow's nest.
HOLE_SET_PIECES["pirate-island"] = {
  1: [gate(HULL, 0.5, 32)],
  2: [slalom(BARREL, ...ZIG3)],
  3: [skyTee(26, "timber")],
  4: [colonnade(MAST, 1, 40, 8)],
  5: [ring(BARREL, 7, 16)],
  6: [wall(BARREL, 0.5, 30)],
  7: [gate(HULL, 0.35, 32), gate(HULL, 0.68, 28)],
  8: [skyTee(40, "timber")],
  9: [slalom(MAST, ...ZIG5)],
  10: [colonnade(MAST, 0, 46, 8)],
  11: [gate(HULL, 0.6, 30), ring(BARREL, 5, 14)],
  12: [wall(BARREL, 0.35, 34), slalom(MAST, [0.55, 0.3], [0.7, -0.28])],
  13: [skyTee(18, "timber"), gate(HULL, 0.5, 32)],
  14: [ring(MAST, 8, 14)],
  15: [slalom(BARREL, ...ZIG5)],
  16: [colonnade(MAST, -1, 36, 8), wall(BARREL, 0.65, 28)],
  17: [skyTee(32, "timber"), slalom(BARREL, [0.45, 0.3], [0.62, -0.28])],
  18: [colonnade(MAST, 0, 38, 8), gate(HULL, 0.8, 30), ring(BARREL, 9, 18)],
};

// The Moon: rings of light to play through, monoliths alone, in rows and in circles, crystals
// taller than the spires, masts with a light on top, and tees on towers in the low gravity.
HOLE_SET_PIECES["space-hop"] = {
  1: [gate(PORTAL, 0.5, 30, true)],
  2: [slalom(MONOLITH, ...ZIG3)],
  3: [skyTee(30, "steel")],
  4: [colonnade(CRYSTAL, 1, 44, 16)],
  5: [ring(MONOLITH, 7, 16)],
  6: [gate(PORTAL, 0.3, 30, true), gate(PORTAL, 0.5, 28, true), gate(PORTAL, 0.7, 26, true)],
  7: [wall(MONOLITH, 0.5, 32)],
  8: [skyTee(60, "steel")],
  9: [slalom(CRYSTAL, ...ZIG5)],
  10: [colonnade(PYLON, 0, 40, 14)],
  11: [gate(CRYSTAL, 0.5, 30)],
  12: [ring(CRYSTAL, 6, 20), gate(PORTAL, 0.6, 28, true)],
  13: [skyTee(22, "steel"), slalom(MONOLITH, [0.45, 0.3], [0.62, -0.28])],
  14: [colonnade(CRYSTAL, 0, 60, 18)],
  15: [wall(MONOLITH, 0.35, 36), wall(MONOLITH, 0.7, 28)],
  16: [ring(PYLON, 10, 22)],
  17: [skyTee(44, "steel"), gate(PORTAL, 0.5, 30, true)],
  18: [colonnade(PYLON, 0, 36, 14), gate(PORTAL, 0.82, 28, true), ring(MONOLITH, 9, 18)],
};

// Sweets: candy canes as arches, avenues and things in the way, gumdrops the size of a house,
// walls of wafer with a piece bitten out, and tees on top of cakes.
HOLE_SET_PIECES["candy-land"] = {
  1: [gate(CANE, 0.5, 28, true)],
  2: [slalom(GUMDROP, ...ZIG3)],
  3: [skyTee(24, "cake")],
  4: [colonnade(CANE, 0, 30, 12)],
  5: [ring(GUMDROP, 7, 16)],
  6: [wall(WAFER, 0.5, 32)],
  7: [gate(CANE, 0.3, 30, true), gate(CANE, 0.5, 28, true), gate(CANE, 0.7, 26, true)],
  8: [skyTee(42, "cake")],
  9: [slalom(CANE, ...ZIG5)],
  10: [ring(CANE, 9, 16)],
  11: [wall(WAFER, 0.35, 30), ring(GUMDROP, 5, 14)],
  12: [colonnade(GUMDROP, 1, 30, 12)],
  13: [skyTee(16, "cake"), gate(CANE, 0.55, 28, true)],
  14: [slalom(GUMDROP, ...ZIG5)],
  15: [wall(WAFER, 0.35, 36), wall(WAFER, 0.7, 28)],
  16: [colonnade(CANE, -1, 24, 12), slalom(GUMDROP, [0.45, 0.3], [0.62, -0.28])],
  17: [skyTee(34, "cake"), wall(WAFER, 0.5, 34)],
  18: [colonnade(CANE, 0, 36, 12), gate(CANE, 0.82, 28, true), ring(GUMDROP, 9, 18)],
};

// The stables: horseshoes stood on their ends to play through (a jumping course of them), the
// paddock's white fence with a board missing, round bales in the way and round the greens, the
// old oak cloven by lightning, and a tee up in the hayloft.
HOLE_SET_PIECES["horse-golf"] = {
  1: [gate(SHOE, 0.5, 30, true)],
  2: [wall(BOARD, 0.5, 34)],
  3: [gate(HAY, 0.55, 30)],
  4: [skyTee(18, "timber")],
  5: [ring(HAY, 7, 16)],
  6: [colonnade(GIANT_TREE, 1, 80, 34)],
  7: [gate(SHOE, 0.3, 30, true), gate(SHOE, 0.5, 28, true), gate(SHOE, 0.7, 26, true)],
  8: [wall(BOARD, 0.35, 30), wall(BOARD, 0.68, 28)],
  9: [slalom(HAY, ...ZIG5)],
  10: [skyTee(28, "timber"), gate(SHOE, 0.55, 28, true)],
  11: [wall(HAY, 0.5, 30)],
  12: [colonnade(HAY, 0, 30, 12)],
  13: [gate(SPLIT_TREE, 0.5, 34)],
  14: [ring(HAY, 10, 20)],
  15: [wall(BOARD, 0.6, 30), slalom(HAY, [0.3, 0.3], [0.42, -0.28])],
  16: [skyTee(22, "stump")],
  17: [gate(SHOE, 0.4, 30, true), wall(HAY, 0.72, 28)],
  18: [colonnade(HAY, 0, 40, 12), gate(SHOE, 0.82, 28, true), ring(HAY, 9, 18)],
};

// The factory: gantries to play under, walls of containers with one missing, oil drums in the
// way and round the greens, rows of pylons, and tees up in the crane's cab.
HOLE_SET_PIECES["robot-golf"] = {
  1: [gate(GIRDER, 0.5, 30, true)],
  2: [slalom(DRUM, ...ZIG3)],
  3: [skyTee(30, "steel")],
  4: [wall(CONTAINER, 0.5, 32)],
  5: [colonnade(PYLON, 0, 44, 14)],
  6: [ring(DRUM, 7, 16)],
  7: [gate(GIRDER, 0.3, 30, true), gate(GIRDER, 0.5, 28, true), gate(GIRDER, 0.7, 26, true)],
  8: [skyTee(46, "steel")],
  9: [slalom(DRUM, ...ZIG5)],
  10: [wall(CONTAINER, 0.35, 34), wall(CONTAINER, 0.7, 28)],
  11: [colonnade(GIRDER, 1, 30, 12)],
  12: [ring(GIRDER, 8, 16)],
  13: [skyTee(20, "steel"), gate(GIRDER, 0.55, 28, true)],
  14: [slalom(CONTAINER, ...ZIG3)],
  15: [gate(GIRDER, 0.4, 30, true), wall(CONTAINER, 0.72, 28)],
  16: [colonnade(DRUM, -1, 26, 12), slalom(DRUM, [0.45, 0.3], [0.62, -0.28])],
  17: [skyTee(36, "steel"), wall(CONTAINER, 0.5, 36)],
  18: [colonnade(PYLON, 0, 36, 14), gate(GIRDER, 0.82, 28, true), ring(DRUM, 9, 18)],
};

// The Block Worlds: gates of runestone to play through, pillars of quartz and runestone along
// the holes and round the greens, stacks of TNT in the way. (Their tees stand on towers of their
// own, and each hole has its own landscape: blockField.ts.)
const BLOCK_WORLD: Record<number, SetPiece[]> = {
  1: [gate(RUNESTONE, 0.5, 28, true)],
  2: [slalom(TNT, ...ZIG3)],
  3: [colonnade(QUARTZ, 0, 40, 12)],
  4: [ring(RUNESTONE, 6, 14)],
  5: [wall(TNT, 0.5, 30)],
  6: [gate(RUNESTONE, 0.35, 28, true), gate(RUNESTONE, 0.68, 26, true)],
  7: [slalom(QUARTZ, ...ZIG5)],
  8: [ring(TNT, 8, 14)],
  9: [colonnade(RUNESTONE, 1, 50, 14)],
  10: [gate(QUARTZ, 0.5, 28, true)],
  11: [wall(TNT, 0.35, 34), wall(TNT, 0.7, 28)],
  12: [slalom(RUNESTONE, ...ZIG3)],
  13: [ring(QUARTZ, 10, 18)],
  14: [gate(RUNESTONE, 0.4, 28, true), slalom(TNT, [0.55, 0.3], [0.7, -0.28])],
  15: [colonnade(QUARTZ, -1, 36, 12), gate(RUNESTONE, 0.7, 26, true)],
  16: [wall(TNT, 0.6, 34), ring(RUNESTONE, 5, 14)],
  17: [slalom(TNT, ...ZIG5)],
  18: [colonnade(RUNESTONE, 0, 44, 14), gate(RUNESTONE, 0.82, 26, true), ring(TNT, 9, 16)],
};
HOLE_SET_PIECES["block-valley"] = BLOCK_WORLD;
// (the other Block World has the same things on other holes: its first is this one's seventh)
HOLE_SET_PIECES["block-kingdom"] = Object.fromEntries(Object.entries(BLOCK_WORLD).map(([n, pieces]) => [((Number(n) + 11) % 18) + 1, pieces]));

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
  return look === "anthill" || look === "termite" ? 0.6 : 1;
}

function hash(a: number, b: number): number {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

const layouts = new WeakMap<CourseField, { teeCount: number; layout: SetPieceLayout }>();

/** Where the hole's set pieces stand (re-evaluated once forwardTees are placed so all 5 tees are protected). */
export function placeSetPieces(field: CourseField): SetPieceLayout {
  const teeCount = field.forwardTees.length;
  const cached = layouts.get(field);
  if (cached && cached.teeCount === teeCount) return cached.layout;
  // Wind Gate shares the Magic Golf theme but has its own islands and tees.
  // Mainland pillars can otherwise float in the gaps and intercept a shot.
  const pieces = field.hole.skyIslands ? [] : setPiecesOf(field.theme, field.hole.holeNumber);
  const layout: SetPieceLayout = { pieces, teeRise: 0, teeLook: null, pillars: [], arches: [], obstacles: [] };
  layouts.set(field, { teeCount, layout });
  if (pieces.length > 0) fillLayout(field, layout);
  return layout;
}

function fillLayout(field: CourseField, layout: SetPieceLayout): SetPieceLayout {
  const pieces = layout.pieces;
  const { hole, bounds, samples } = field;
  const [teeX, teeZ] = hole.teePos;
  const [pinX, pinZ] = field.pinPos;
  const seed = hole.holeNumber * 7.13;
  const allTeeRays = (["white", "yellow", "blue", "red", "orange"] as const).map((tid) => {
    const s = teeSpot(field, tid);
    const dx = pinX - s.x, dz = pinZ - s.z;
    const L = Math.hypot(dx, dz) || 1;
    const ux = dx / L, uz = dz / L;
    return { x: s.x, z: s.z, ux, uz, cx: s.x - ux * 6.2, cz: s.z - uz * 6.2, L };
  });
  const clearOfAllTeeLines = (x: number, z: number, r: number, h: number): boolean => {
    for (const t of allTeeRays) {
      if (Math.hypot(x - t.cx, z - t.cz) < r + 8.5) return false;
      if (Math.hypot(x - t.x, z - t.z) < r + 14) return false;
      const along = (x - t.x) * t.ux + (z - t.z) * t.uz;
      const lat = (x - t.x) * (-t.uz) + (z - t.z) * t.ux;
      // Only allow a low obstacle (<= 9m, easy to see and hit over from every tee) in the playing line;
      // anything taller must leave a clear fairway-width way round.
      if (h > 9 && along > -3 && along < Math.min(140, t.L - 20) && Math.abs(lat) < r + 2.5) return false;
    }
    return true;
  };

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
  const free = (x: number, z: number, radius: number, height = 30): boolean => {
    if (x < bounds.minX + radius || x > bounds.maxX - radius || z < bounds.minZ + radius || z > bounds.maxZ - radius) return false;
    if (Math.hypot(x - teeX, z - teeZ) < radius + 30) return false;
    if (!clearOfAllTeeLines(x, z, radius, height)) return false;
    if ((field.greenNormDist(x, z) - 1) * hole.greenRadius < radius + 7) return false;
    const surf = field.sampleSurface(x, z);
    if (surf === "water" || surf === "bunker" || surf === "green" || surf === "tee") return false;
    return field.sampleHeight(x, z) > field.waterLevel + 0.4;
  };
  const stand = (c: Common, x: number, z: number, facing: number, side: number): Pillar | null => {
    if (!free(x, z, c.radius, c.height)) return null;
    // (no two of them in each other)
    if (layout.pillars.some((o) => Math.hypot(o.x - x, o.z - z) < (o.radius + c.radius) * 0.9)) return null;
    // its foot at the lowest ground under it
    let y = field.sampleHeight(x, z);
    for (let a = 0; a < 6; a++) y = Math.min(y, field.sampleHeight(x + Math.cos(a * 1.047) * c.radius * 0.8, z + Math.sin(a * 1.047) * c.radius * 0.8));
    const p: Pillar = { look: c.look, x, y: y - 0.4, z, radius: c.radius, height: c.height, facing, side, dice: hash(x * 0.37 + seed, z * 0.53) };
    layout.pillars.push(p);
    return p;
  };

  const place = (piece: SetPiece): void => {
    if (piece.kind === "sky-tee") {
      layout.teeRise = piece.rise;
      layout.teeLook = piece.look;
    } else if (piece.kind === "gate") {
      // the two sides of the gate, the hole's line through the middle of it; where one side cannot
      // stand (water, sand) the gate is moved along the hole a little
      const shifts = [0, 0.04, -0.04, 0.08, -0.08, 0.12, -0.12, 0.17, -0.17, 0.22, -0.22];
      // Once a feasible gate crosses a tee, also try behind the forward tees
      // before advancing the arch into the landing sightline.
      let triedBack = false;
      for (let i = 0; i < shifts.length; i++) {
        const shift = shifts[i];
        const l = lineAt(piece.t + shift);
        const off = piece.gap / 2 + piece.radius;
        const ax = l.x - l.rx * off;
        const az = l.z - l.rz * off;
        const bx = l.x + l.rx * off;
        const bz = l.z + l.rz * off;
        if (!free(ax, az, piece.radius, piece.height) || !free(bx, bz, piece.radius, piece.height)) continue;
        // Both pillars can be clear while the span crosses a forward tee or its camera.
        if (piece.arch && field.forwardTees.some((tee) => {
          const dx = l.x - tee.x, dz = l.z - tee.z;
          const ahead = dx * tee.tx + dz * tee.tz;
          const across = Math.abs(dx * tee.tz - dz * tee.tx);
          return ahead >= -15 && ahead <= 8 && across <= Math.max(25, piece.gap / 2 + piece.radius);
        })) {
          if (!triedBack) {
            shifts.splice(i + 1, 0, -0.25);
            triedBack = true;
          }
          continue;
        }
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
  };
  for (const piece of pieces) place(piece);
  // A hole whose own pieces found nowhere to stand (water where the gate should be, a short hole
  // with no room) still has something: the same things round its green, or beside its line.
  const first = pieces.find((p) => p.kind !== "sky-tee");
  if (layout.pillars.length === 0 && layout.teeRise === 0 && first) {
    const c: Common = { look: first.look, radius: first.radius, height: first.height };
    place({ kind: "ring", count: 7, beyond: 14, ...c });
    for (const t of [0.5, 0.35, 0.65, 0.8]) {
      if (layout.pillars.length > 0) break;
      place({ kind: "slalom", at: [[t, 0.45], [t, -0.45]], ...c });
    }
  }
  for (const p of layout.pillars) {
    const solid = p.radius * solidShare(p.look);
    layout.obstacles.push({ x: p.x, z: p.z, height: p.height * (p.look === "anthill" || p.look === "termite" ? 0.62 : 1), crownRadius: solid, conifer: false, trunkRadius: solid });
  }
  return layout;
}
