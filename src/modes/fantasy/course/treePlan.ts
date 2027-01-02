import { shelfSupports } from "./skyIslands";
// ============================================================================
// The trees of a hole, planned once.
//
// A course's trees are part of what the course is: a forest course stands among
// tall trees that close over the rough on both sides, a course by the sea has a
// few low wind-bent ones, a links has gorse and no tree at all. Each course has
// a profile saying so (how tall, how much of the rough the crowns cover, which
// kinds, whether a few veterans stand over the rest), and from it and the hole
// one plan is made: every tree with its place, kind, height and crown.
//
// The plan belongs to the hole, not to a look or a season. The Realistic look,
// the drawn look and the Block look each draw the same trees in their own way,
// in summer as in autumn, and a ball meets the same trees in all of them.
//
// Pure: no three.js, no DOM (tested under Node, server/treePlanTest.mjs).
// ============================================================================

import type { CourseField } from "./courseTerrain";
import type { CourseThemeId } from "./courseTypes";
import type { GroundMetrics } from "./realistic/groundData";
import type { TreeObstacleSpec } from "./treeObstacles";
import { placeSetPieces } from "./holeSetPieces";
import { teeSpot } from "./courseTees";
import { placeStrategicTrees } from "./strategicTrees";

export type TreeKind = "oak" | "maple" | "birch" | "spruce" | "palm" | "spire" | "candy";
export type ShrubKind = "shrub" | "bush";

export type PlannedTree = {
  kind: TreeKind;
  x: number;
  y: number;
  z: number;
  /** to the top of the crown (m) */
  height: number;
  /** how far the crown reaches from the trunk (m) */
  crownRadius: number;
  /** breadth relative to the kind's ordinary build (the Realistic models are scaled by it sideways) */
  slim: number;
  rotY: number;
  lean: number;
  /** two dice of its own, 0..1: each look takes its colour and small differences from them */
  tint: number;
  dice: number;
  /** one of the few that stand over the rest */
  veteran: boolean;
};

export type PlannedShrub = { kind: ShrubKind; x: number; y: number; z: number; height: number; rotY: number; tint: number };

export type TreePlan = {
  profile: TreeProfile;
  trees: PlannedTree[];
  strategicTrees: PlannedTree[];
  shrubs: PlannedShrub[];
  /** the trees a ball can meet (treeObstacles.ts) */
  obstacles: TreeObstacleSpec[];
  /** rough inside the hole's bounds (m2), and how much of it the crowns cover (1 = as much crown as rough) */
  roughM2: number;
  cover: number;
};

type KindSpec = { kind: TreeKind; share: number; height: [number, number] };

export type TreeProfile = {
  /** What grows here. "own": the course plants itself (the Block Worlds, Jätteträdgården) and has no plan. */
  flora: "woodland" | "coastal" | "tropical" | "links" | "spires" | "candy" | "own";
  /** the kinds of the wood and how tall each grows (m) */
  mix: KindSpec[];
  /** where the conifers gather into stands of their own, the wood is this instead */
  stand?: KindSpec[];
  /** share of the trees that are young growth under the others, 40 to 60 % of full height */
  young: number;
  /** aim: the crowns' area as a share of the rough's (1.7 = a closed wood over nearly all of it) */
  cover: number;
  /** how near two trunks stand, in parts of the sum of their crown radii (0.5 = crowns well into each other) */
  spacing: number;
  /** a wood on both sides of every hole: the layouts' open side is a clearing with wood behind it */
  closed: boolean;
  /** the few that stand over the rest: at most one to a square of `cellM`, none within `spacingM` of another */
  veterans: { mix: KindSpec[]; cellM: number; spacingM: number; share: number } | null;
  /** low growth: shrubs to a tree, and how tall a shrub and a bush are (m) */
  shrubs: number;
  shrubHeight: [number, number];
  bushHeight: [number, number];
  /** breadth of every crown relative to its kind's (a sea wind flattens and broadens) and how far the trees lean */
  breadth: number;
  lean: number;
  /** a ball meets these (rock spires and lollipops are scenery) */
  collide: boolean;
};

/** Crown radius as a share of height, each kind's ordinary build (the Realistic models, forest.ts and palms.ts). */
export const CROWN_RATIO: Record<TreeKind, number> = {
  oak: (9.4 / 16.6) * 0.94,
  maple: (7.3 / 17.4) * 0.92,
  birch: (4.6 / 23.3) * 0.95,
  spruce: 3.53 / 17,
  palm: 3.9 / 12.3,
  spire: 0.15,
  candy: 0.46,
};

const NO_FLORA: TreeProfile = { flora: "own", mix: [], young: 0, cover: 0, spacing: 0.6, closed: false, veterans: null, shrubs: 0, shrubHeight: [2.2, 4.2], bushHeight: [0.9, 1.8], breadth: 1, lean: 1, collide: false };
const WOOD: Pick<TreeProfile, "shrubHeight" | "bushHeight" | "breadth" | "lean" | "collide" | "spacing"> = { shrubHeight: [2.2, 4.2], bushHeight: [0.9, 1.8], breadth: 1, lean: 1, collide: true, spacing: 0.45 };

// What each course is, in trees. Heights of full-grown trees in metres; a real spruce wood of the
// north stands 25 to 35 m, a cypress on a sea cliff 8 to 16, a coconut palm 15 to 25. The veterans
// are taller than any tree of their kind grows: they are there for what a hole feels like.
export const TREE_PROFILES: Record<CourseThemeId, TreeProfile> = {
  // Nordic autumn parkland: airy specimen pines, spreading oaks, golden birches & crimson maples with open glades
  "autumn-ridge": {
    ...WOOD,
    flora: "woodland",
    mix: [
      { kind: "oak", share: 0.23, height: [22, 31] },
      { kind: "maple", share: 0.26, height: [22, 34] },
      { kind: "birch", share: 0.25, height: [22, 32] },
      { kind: "spruce", share: 0.26, height: [26, 38] },
    ],
    stand: [
      { kind: "spruce", share: 0.80, height: [27, 40] },
      { kind: "birch", share: 0.20, height: [24, 32] },
    ],
    young: 0.24,
    cover: 0.95,
    closed: false,
    veterans: {
      mix: [
        { kind: "maple", share: 0.45, height: [46, 70] },
        { kind: "oak", share: 0.35, height: [40, 58] },
        { kind: "birch", share: 0.20, height: [42, 56] },
      ],
      cellM: 115,
      spacingM: 85,
      share: 0.82,
    },
    shrubs: 1.05,
  },
  // the enchanted wood: the tallest of them all
  "magic-golf": {
    ...WOOD,
    flora: "woodland",
    mix: [
      { kind: "oak", share: 0.32, height: [26, 36] },
      { kind: "maple", share: 0.32, height: [26, 40] },
      { kind: "birch", share: 0.16, height: [24, 34] },
      { kind: "spruce", share: 0.2, height: [28, 40] },
    ],
    stand: [
      { kind: "spruce", share: 0.8, height: [30, 42] },
      { kind: "maple", share: 0.2, height: [26, 38] },
    ],
    young: 0.24,
    cover: 1.7,
    closed: true,
    veterans: {
      mix: [
        { kind: "maple", share: 0.55, height: [60, 90] },
        { kind: "oak", share: 0.45, height: [52, 72] },
      ],
      cellM: 120,
      spacingM: 90,
      share: 0.85,
    },
    shrubs: 0.7,
  },
  // jungle: a high broadleaf canopy with palms under it and emergents over it
  "dino-safari": {
    ...WOOD,
    flora: "tropical",
    mix: [
      { kind: "palm", share: 0.34, height: [14, 22] },
      { kind: "oak", share: 0.33, height: [24, 34] },
      { kind: "maple", share: 0.33, height: [24, 36] },
    ],
    young: 0.2,
    cover: 1.35,
    closed: true,
    veterans: {
      mix: [
        { kind: "maple", share: 0.5, height: [45, 65] },
        { kind: "oak", share: 0.5, height: [45, 60] },
      ],
      cellM: 125,
      spacingM: 95,
      share: 0.8,
    },
    shrubs: 1.1,
  },
  // palm islands: open to the sea, low growth at the shore, now and then a palm over the others
  "pirate-island": {
    ...WOOD,
    flora: "tropical",
    mix: [
      { kind: "palm", share: 0.78, height: [12, 22] },
      { kind: "oak", share: 0.12, height: [10, 16] },
      { kind: "maple", share: 0.1, height: [10, 16] },
    ],
    young: 0.12,
    cover: 0.32,
    closed: false,
    veterans: { mix: [{ kind: "palm", share: 1, height: [25, 28] }], cellM: 150, spacingM: 110, share: 0.6 },
    shrubs: 0.7,
  },
  // pasture: broad oaks standing alone and in groves
  "horse-golf": {
    ...WOOD,
    flora: "woodland",
    mix: [
      { kind: "oak", share: 0.44, height: [18, 28] },
      { kind: "maple", share: 0.22, height: [18, 26] },
      { kind: "birch", share: 0.24, height: [18, 27] },
      { kind: "spruce", share: 0.1, height: [20, 29] },
    ],
    young: 0.12,
    cover: 0.52,
    closed: false,
    veterans: { mix: [{ kind: "oak", share: 1, height: [34, 44] }], cellM: 185, spacingM: 130, share: 0.78 },
    shrubs: 0.65,
  },
  // a garden: garden trees, one old one here and there
  "zombie-garden": {
    ...WOOD,
    flora: "woodland",
    mix: [
      { kind: "oak", share: 0.34, height: [17, 27] },
      { kind: "maple", share: 0.42, height: [17, 28] },
      { kind: "birch", share: 0.24, height: [16, 25] },
    ],
    young: 0.14,
    cover: 0.55,
    closed: false,
    veterans: {
      mix: [
        { kind: "maple", share: 0.6, height: [34, 44] },
        { kind: "oak", share: 0.4, height: [34, 44] },
      ],
      cellM: 190,
      spacingM: 135,
      share: 0.72,
    },
    shrubs: 0.85,
  },
  // an industrial yard: what has seeded itself along the fences
  "robot-golf": {
    ...WOOD,
    flora: "woodland",
    mix: [
      { kind: "maple", share: 0.42, height: [16, 24] },
      { kind: "birch", share: 0.28, height: [16, 24] },
      { kind: "spruce", share: 0.30, height: [17, 26] },
    ],
    young: 0.14,
    cover: 0.36,
    closed: false,
    veterans: {
      mix: [
        { kind: "maple", share: 0.5, height: [28, 36] },
        { kind: "spruce", share: 0.5, height: [30, 38] },
      ],
      cellM: 195,
      spacingM: 140,
      share: 0.7,
    },
    shrubs: 0.72,
  },
  // sea cliffs: low, broad, wind-bent cypress and a few pines; one landmark tree to a hole or two
  "cliff-coast": {
    ...WOOD,
    flora: "coastal",
    mix: [
      { kind: "oak", share: 0.68, height: [8, 14] },
      { kind: "spruce", share: 0.32, height: [11, 16] },
    ],
    young: 0.1,
    cover: 0.16,
    spacing: 0.7,
    closed: false,
    veterans: { mix: [{ kind: "oak", share: 1, height: [18, 22] }], cellM: 400, spacingM: 240, share: 0.75 },
    shrubs: 0.5,
    shrubHeight: [1.4, 2.8],
    breadth: 1.18,
    lean: 1.7,
  },
  // Körsbärsdalen (Sakura Valley): blooming Yoshino cherry avenues, Japanese cypress, giant bamboo & ginkgo
  "old-heath": {
    ...WOOD,
    flora: "woodland",
    mix: [
      { kind: "spruce", share: 0.40, height: [13, 21] },
      { kind: "maple", share: 0.28, height: [10, 16] },
      { kind: "oak", share: 0.18, height: [12, 18] },
      { kind: "birch", share: 0.14, height: [11, 17] },
    ],
    young: 0.14,
    cover: 0.24,
    spacing: 0.65,
    closed: false,
    veterans: {
      mix: [
        { kind: "spruce", share: 0.52, height: [19, 26] },
        { kind: "maple", share: 0.48, height: [16, 21] },
      ],
      cellM: 280,
      spacingM: 180,
      share: 0.72,
    },
    shrubs: 0.55,
    shrubHeight: [1.1, 2.2],
    bushHeight: [0.55, 1.25],
  },
  // the Moon: rock spires, and now and then a monolith
  "space-hop": {
    ...WOOD,
    flora: "spires",
    mix: [{ kind: "spire", share: 1, height: [5, 20] }],
    young: 0,
    cover: 0.02,
    spacing: 2,
    closed: false,
    veterans: { mix: [{ kind: "spire", share: 1, height: [30, 40] }], cellM: 220, spacingM: 150, share: 0.6 },
    shrubs: 0,
    collide: false,
  },
  // sweets: lollipops and blossom trees, and a giant lollipop here and there
  "candy-land": {
    ...WOOD,
    flora: "candy",
    mix: [{ kind: "candy", share: 1, height: [18, 28] }],
    young: 0.16,
    cover: 0.68,
    spacing: 0.48,
    closed: false,
    veterans: { mix: [{ kind: "candy", share: 1, height: [36, 48] }], cellM: 155, spacingM: 110, share: 0.78 },
    shrubs: 0.75,
    collide: false,
  },
  "giant-garden": NO_FLORA,
  "block-valley": NO_FLORA,
  "block-kingdom": NO_FLORA,
};

export function treeProfileOf(theme: CourseThemeId): TreeProfile {
  return TREE_PROFILES[theme] ?? NO_FLORA;
}

// ---------------------------------------------------------------------------

function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash2(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}
function vnoise(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}
/** Where the conifers gather (0..1): the same field the woods beyond the hole are grown from. */
export function standNoise(x: number, z: number): number {
  return vnoise(x * 0.013 + 3.1, z * 0.013 + 7.7) * 0.7 + vnoise(x * 0.041, z * 0.041) * 0.3;
}

function pickKind(mix: KindSpec[], r: number): KindSpec {
  let total = 0;
  for (const k of mix) total += k.share;
  let at = r * total;
  for (const k of mix) {
    at -= k.share;
    if (at <= 0) return k;
  }
  return mix[mix.length - 1];
}

/**
 * Where a wood may stand on this hole: each layout keeps its own open ground (a cliff side open to
 * the sea, a meadow, a yard), and the edge of the trees wanders, with bays and points, instead of
 * running parallel to the hole. On a course whose wood is closed, the open side of a hole is a
 * clearing with the wood standing at the back of it.
 */
function woodAllowed(x: number, z: number, field: CourseField, closed: boolean, cl = field.closestOnCenterline(x, z)): boolean {
  const layout = field.layout.foliage;
  const side = (x - cl.alongX) * -cl.tz + (z - cl.alongZ) * cl.tx; // <0 left, >0 right
  const seed = field.hole.holeNumber * 1.7 + field.theme.charCodeAt(0) * 0.3;
  const halfFw = field.hole.fairwayWidth * 0.5 + (0.5 + 0.5 * Math.sin(x * 0.057 + z * 0.041 + seed * 2.3) * Math.cos(x * 0.036 - z * 0.063 + seed)) * 15;
  const cluster = 0.5 + 0.5 * Math.sin(x * 0.043 + z * 0.029 + seed) * Math.cos(x * 0.027 - z * 0.049 - seed * 0.7);
  // (a closed wood has few glades in it)
  const glade = closed ? 0.2 : 0;
  switch (layout) {
    case "open-links":
      return field.fairwaySd(x, z, cl) > 13 && cluster > 0.44;
    case "coastal-cliff-right":
      if (side > -2 && cl.t < 0.92) return false;
      return cl.dist > halfFw + 8.5 && cluster > 0.44 - glade;
    case "coastal-cliff-left":
      if (side < 2 && cl.t < 0.92) return false;
      return cl.dist > halfFw + 8.5 && cluster > 0.44 - glade;
    case "asymmetric-left":
      if (side > 3 && cl.t < 0.88) return cl.dist > halfFw + (closed ? 26 : 44) && cluster > 0.42 - glade;
      return cl.dist > halfFw + 5.0 && cluster > 0.36 - glade;
    case "asymmetric-right":
      if (side < -3 && cl.t < 0.88) return cl.dist > halfFw + (closed ? 26 : 44) && cluster > 0.42 - glade;
      return cl.dist > halfFw + 5.0 && cluster > 0.36 - glade;
    case "island-archipelago":
      return cl.dist > halfFw + 5.5 && cl.dist < halfFw + 22 && cluster > 0.46 - glade;
    case "open-meadow":
      return cl.dist > halfFw + 15.0 && cluster > 0.54 - glade;
    case "industrial-yard":
      return cl.dist > halfFw + 21.0 && cluster > 0.52 - glade;
    case "orbital-void":
      return cl.dist > halfFw + 13.0 && cluster > 0.42 - glade;
    case "clustered-parkland":
    default:
      return cl.dist > halfFw + 5.2 && cluster > 0.38 - glade;
  }
}

const plans = new WeakMap<CourseField, TreePlan>();

/** The hole's trees (made once for a field and kept). */
export function planTrees(field: CourseField): TreePlan {
  let plan = plans.get(field);
  if (!plan) {
    plan = makePlan(field);
    plans.set(field, plan);
  }
  return plan;
}

function makePlan(field: CourseField): TreePlan {
  const profile = treeProfileOf(field.theme);
  const plan: TreePlan = { profile, trees: [], strategicTrees: [], shrubs: [], obstacles: [], roughM2: 0, cover: 0 };
  const [pinXAll, pinZAll] = field.pinPos;
  const allTeeRays = (["white", "yellow", "blue", "red", "orange"] as const).map((tid) => {
    const s = teeSpot(field, tid);
    const dx = pinXAll - s.x, dz = pinZAll - s.z;
    const L = Math.hypot(dx, dz) || 1;
    const ux = dx / L, uz = dz / L;
    return { x: s.x, z: s.z, ux, uz, cx: s.x - ux * 6.2, cz: s.z - uz * 6.2, L };
  });
  const clearOfAllTeeLines = (x: number, z: number, r: number): boolean => {
    for (const t of allTeeRays) {
      if (Math.hypot(x - t.cx, z - t.cz) < r + 8.5) return false;
      const along = (x - t.x) * t.ux + (z - t.z) * t.uz;
      const lat = (x - t.x) * (-t.uz) + (z - t.z) * t.ux;
      if (along > -3 && along < Math.min(140, t.L - 20) && Math.abs(lat) < r + 2.5) return false;
    }
    return true;
  };
  const appendStrategicTrees = () => {
    for (const [idx, st] of placeStrategicTrees(field).entries()) {
      if (!st || (field.hole.skyIslands && !shelfSupports(st.x,st.z,field.hole.holeNumber))) continue;
      const pt: PlannedTree = {
        x: st.x, y: st.y, z: st.z, kind: st.kind, height: st.height, crownRadius: st.crownRadius, slim: st.slim,
        rotY: (field.hole.holeNumber * 1.73 + idx * 2.17) % (Math.PI * 2), lean: 0.02, tint: 0.55, dice: 0.5, veteran: true,
      };
      plan.strategicTrees.push(pt);
      plan.obstacles.push({ x: pt.x, z: pt.z, height: pt.height, crownRadius: pt.crownRadius, conifer: pt.kind === "spruce" });
    }
  };
  if (profile.flora === "own" || field.block) return plan;

  const { hole, bounds } = field;
  const [teeX, teeZ] = hole.teePos;
  const [greenX, greenZ] = hole.greenPos;
  let seed = hole.holeNumber * 7919 + 17;
  for (let i = 0; i < field.theme.length; i++) seed = (seed * 31 + field.theme.charCodeAt(i)) | 0;
  const rnd = mulberry(seed);
  const m: GroundMetrics = { fairwaySd: 0, greenNorm: 9, bunkerNorm: 9, teeSd: 9, waterNorm: 9 };
  const links = profile.flora === "links";
  const pillars = placeSetPieces(field).pillars;

  // ---- the ground: how much rough there is, and the spots a hole is played along ----
  const played: [number, number][] = [[teeX, teeZ]];
  const STEP = 8;
  let roughCells = 0;
  for (let z = bounds.minZ + STEP / 2; z < bounds.maxZ; z += STEP) {
    for (let x = bounds.minX + STEP / 2; x < bounds.maxX; x += STEP) {
      const surf = field.sampleSurface(x, z);
      if ((surf === "rough" || surf === "cliff") && field.sampleHeight(x, z) > field.waterLevel + 0.22) roughCells++;
      else if (surf === "fairway" || surf === "green" || surf === "fringe" || surf === "tee") played.push([x, z]);
    }
  }
  plan.roughM2 = roughCells * STEP * STEP;

  // ---- what stands already: a grid of the trees, to keep trunks apart ----
  const CELL = 12;
  const grid = new Map<number, PlannedTree[]>();
  const gkey = (cx: number, cz: number): number => (cx + 4096) * 8192 + (cz + 4096);
  let maxR = 1;
  const tooNear = (x: number, z: number, r: number): boolean => {
    const reach = (r + maxR) * profile.spacing;
    const x0 = Math.floor((x - reach) / CELL);
    const x1 = Math.floor((x + reach) / CELL);
    const z0 = Math.floor((z - reach) / CELL);
    const z1 = Math.floor((z + reach) / CELL);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const list = grid.get(gkey(cx, cz));
        if (!list) continue;
        for (const o of list) {
          // (the wood grows in under a veteran: only its trunk is kept clear)
          const k = o.veteran ? 0.3 : profile.spacing;
          const min = Math.max(1.6, (r + o.crownRadius) * k);
          if (Math.hypot(o.x - x, o.z - z) < min) return true;
        }
      }
    }
    return false;
  };
  let crownM2 = 0;
  const stand = (t: PlannedTree): void => {
    if (!clearOfAllTeeLines(t.x, t.z, t.crownRadius * t.slim)) return;
    plan.trees.push(t);
    const key = gkey(Math.floor(t.x / CELL), Math.floor(t.z / CELL));
    const list = grid.get(key);
    if (list) list.push(t);
    else grid.set(key, [t]);
    if (t.crownRadius > maxR) maxR = t.crownRadius;
    crownM2 += Math.PI * t.crownRadius * t.crownRadius;
  };

  /**
   * Whether a tree may stand at (x, z) and how wide a crown has room there (m, 0 = no tree): the
   * crown is kept off the mown ground, the green, the sand and the tee, so a wood's edge is its
   * young trees and the tall ones stand behind them.
   */
  const roomAt = (x: number, z: number, minTeeDist: number, gate: boolean): number => {
    if (x < bounds.minX + 4 || x > bounds.maxX - 4 || z < bounds.minZ + 4 || z > bounds.maxZ - 4) return 0;
    const surf = field.sampleSurface(x, z);
    if (surf !== "rough" && surf !== "cliff") return 0;
    const teeDist = Math.hypot(x - teeX, z - teeZ);
    if (teeDist < minTeeDist) return 0;
    const cl = field.closestOnCenterline(x, z);
    // (never in the corridor of the hole, mown or not: a short hole is played over rough from tee to green)
    if (!links && cl.dist < hole.fairwayWidth * 0.5 + 2.4) return 0;
    if (gate && !woodAllowed(x, z, field, profile.closed, cl)) return 0;
    if (field.sampleHeight(x, z) < field.waterLevel + 0.22) return 0;
    // (nothing grows in a set piece: a trunk like a tower, a toadstool, a fence)
    for (const p of pillars) if (Math.hypot(p.x - x, p.z - z) < p.radius + 3) return 0;
    field.surfaceMetrics(x, z, m);
    if (m.greenNorm < 1.28 || m.bunkerNorm < 1.2) return 0;
    const green = (m.greenNorm - 1) * hole.greenRadius - 2.5;
    const fairway = links ? 99 : m.fairwaySd - 2.5;
    return Math.max(0, Math.min(fairway, green, teeDist - 11)) / 0.8;
  };

  const newTree = (spec: KindSpec, x: number, z: number, room: number, veteran: boolean, young: boolean): PlannedTree | null => {
    const [h0, h1] = spec.height;
    let height = h0 + (h1 - h0) * (veteran ? Math.pow(rnd(), 1.5) : rnd());
    if (young) height = h0 * (0.4 + 0.2 * rnd());
    const slim = profile.breadth * (0.9 + rnd() * 0.22);
    let crownRadius = CROWN_RATIO[spec.kind] * height * slim;
    // (round the tee the trees are low and rise with the distance: the tee looks out over the hole,
    //  it does not stand at the foot of a wall)
    const teeDist = Math.hypot(x - teeX, z - teeZ);
    if (!veteran && height > teeDist * 0.7) {
      crownRadius *= (teeDist * 0.7) / height;
      height = teeDist * 0.7;
      if (height < h0 * 0.33) return null;
    }
    if (crownRadius > room) {
      // (a smaller tree of the kind where there is not room for a full-grown one)
      if (veteran) return null;
      height *= room / crownRadius;
      crownRadius = room;
      if (height < h0 * 0.33) return null;
    }
    const upright = spec.kind === "spruce" || spec.kind === "spire" || spec.kind === "candy";
    return {
      kind: spec.kind,
      x,
      y: field.sampleHeight(x, z),
      z,
      height,
      crownRadius,
      slim,
      rotY: rnd() * Math.PI * 2,
      lean: (rnd() - 0.5) * (upright ? 0.04 : 0.14) * (veteran ? 0.35 : 1) * (upright ? 1 : profile.lean),
      tint: rnd(),
      dice: rnd(),
      veteran,
    };
  };

  // ---- the veterans first: the wood then grows round them ----
  if (profile.veterans) {
    const vet = profile.veterans;
    const cellRand = (cx: number, cz: number, k: number): number => hash2(cx * 1.37 + seed * 0.000731 + k * 17.3, cz * 2.11 - seed * 0.000413 + k * 5.9);
    /** How near (m) a straight line between two played spots, each within 320 m, passes (x, z); 0 when it lies between two of them. */
    const clearOfPlayLines = (x: number, z: number): number => {
      const near = played.filter((q) => Math.hypot(q[0] - x, q[1] - z) < 320);
      let clear = 0;
      for (let a = 0; a < 72; a++) {
        const ux = Math.cos((a / 72) * Math.PI * 2);
        const uz = Math.sin((a / 72) * Math.PI * 2);
        let lo = Infinity;
        for (const q of near) {
          lo = Math.min(lo, (q[0] - x) * ux + (q[1] - z) * uz);
          if (lo <= clear) break;
        }
        if (lo > clear) clear = lo;
      }
      return clear;
    };
    const cx0 = Math.floor(bounds.minX / vet.cellM);
    const cx1 = Math.floor(bounds.maxX / vet.cellM);
    const cz0 = Math.floor(bounds.minZ / vet.cellM);
    const cz1 = Math.floor(bounds.maxZ / vet.cellM);
    for (let cz = cz0; cz <= cz1; cz++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        if (cellRand(cx, cz, 0) > vet.share) continue;
        const ax = (cx + 0.18 + 0.64 * cellRand(cx, cz, 1)) * vet.cellM;
        const az = (cz + 0.18 + 0.64 * cellRand(cx, cz, 2)) * vet.cellM;
        const spec = pickKind(vet.mix, cellRand(cx, cz, 3));
        // the spot drawn for the square, then others round it, nearest first
        for (let tryNo = 0; tryNo < 40; tryNo++) {
          const d = tryNo === 0 ? 0 : Math.sqrt(tryNo / 40) * vet.cellM * 0.45;
          const ang = tryNo * 2.399963;
          const x = ax + Math.cos(ang) * d;
          const z = az + Math.sin(ang) * d;
          if (plan.trees.some((o) => Math.hypot(o.x - x, o.z - z) < vet.spacingM)) continue;
          const room = roomAt(x, z, 16, false);
          if (room <= 0) continue;
          const t = newTree(spec, x, z, 999, true, false);
          if (!t) continue;
          // its crown clear of the mown ground and of everything played from or over; the tee looks
          // out at the veterans, it does not stand under one; and none stands between two played
          // spots (a dogleg's corner is played over a wood of 20 m, not over a tree of 60)
          const margin = t.crownRadius * 0.75 + 5;
          if (room * 0.8 < margin - 2.5) continue;
          field.surfaceMetrics(x, z, m);
          if (m.bunkerNorm < 1.6 || m.waterNorm < 1.5 || field.sampleHeight(x, z) < field.waterLevel + 0.7) continue;
          if (Math.hypot(x - teeX, z - teeZ) < t.crownRadius + 45) continue;
          if (profile.collide && clearOfPlayLines(x, z) < margin) continue;
          stand(t);
          break;
        }
      }
    }
  }

  // ---- the wood ----
  const openFactor = hole.arch ? Math.max(0.55, Math.min(1.10, 1.36 - hole.arch.openness * 0.82)) : 1.0;
  const budgetM2 = profile.cover * openFactor * plan.roughM2;
  const cosH = Math.cos(field.teeHeading);
  const sinH = Math.sin(field.teeHeading);
  const tryStand = (x: number, z: number, minTeeDist: number, gate: boolean, young = false): boolean => {
    const room = roomAt(x, z, minTeeDist, gate);
    if (room <= 0) return false;
    const mix = profile.stand && standNoise(x, z) > 0.6 && field.sampleHeight(x, z) > field.waterLevel + 2.6 ? profile.stand : profile.mix;
    const t = newTree(pickKind(mix, rnd()), x, z, room, false, young);
    if (!t || tooNear(x, z, t.crownRadius)) return false;
    stand(t);
    return true;
  };
  if (profile.mix.length > 0 && budgetM2 > 0) {
    // Hero foreground & midground specimen trees on Höstparken: tall slender pines/birches framing the tee
    // (outside the shot window) so their airy branches cast dappled shadows across the tee and break up the hedge wall!
    if (field.theme === "autumn-ridge") {
      const heroSpecs: KindSpec[] = [
        { kind: "spruce", share: 0.65, height: [26, 34] },
        { kind: "birch", share: 0.35, height: [23, 30] },
      ];
      // 1) Tee-framing foreground specimens (left & right flanks, 12..34m ahead, well outside launch corridor)
      for (const sideSign of [-1, 1]) {
        for (let attempt = 0; attempt < 24; attempt++) {
          const fwd = 11 + rnd() * 24;
          const openWiden = hole.arch && hole.arch.openness >= 0.65 ? 11.0 : 0.0;
          const lat = sideSign * (hole.fairwayWidth * 0.5 + 5.5 + openWiden + rnd() * 14);
          const x = teeX + sinH * fwd + cosH * lat;
          const z = teeZ - cosH * fwd + sinH * lat;
          const room = roomAt(x, z, 11, false);
          if (room <= 0) continue;
          const t = newTree(pickKind(heroSpecs, rnd()), x, z, room, false, false);
          if (!t || tooNear(x, z, t.crownRadius)) continue;
          stand(t);
          break;
        }
      }
      // 2) Midground sentinel specimens framing dogleg corners & green shoulders
      for (let sIdx = 0; sIdx < 4; sIdx++) {
        const u = 0.32 + sIdx * 0.17 + (rnd() - 0.5) * 0.08;
        const samp = field.samples[Math.min(field.samples.length - 1, Math.max(0, Math.floor(u * (field.samples.length - 1))))];
        const sideSign = sIdx % 2 === 0 ? -1 : 1;
        for (let attempt = 0; attempt < 20; attempt++) {
          const lat = sideSign * (hole.fairwayWidth * 0.5 + 6.0 + rnd() * 14);
          const x = samp.x - samp.tz * lat;
          const z = samp.z + samp.tx * lat;
          const room = roomAt(x, z, 16, false);
          if (room <= 0) continue;
          const t = newTree(pickKind(heroSpecs, rnd()), x, z, room, false, false);
          if (!t || tooNear(x, z, t.crownRadius)) continue;
          stand(t);
          break;
        }
      }
    }
    // by the water: trees down to the bank and up the far side, the near shore left open
    for (const wh of hole.waterHazards) {
      const tries = Math.round(260 * Math.min(1.2, Math.max(0.2, profile.cover)));
      for (let i = 0; i < tries && crownM2 < budgetM2 * 0.3; i++) {
        const ang = (i / tries) * Math.PI * 2 + (rnd() - 0.5) * 0.12;
        const band = i % 3;
        const distMult = band === 0 ? 1.1 + rnd() * 0.13 : band === 1 ? 1.2 + rnd() * 0.3 : 1.42 + rnd() * 0.55;
        const rot = wh.rot ?? 0;
        const lx = Math.cos(ang) * wh.rx * distMult;
        const lz = Math.sin(ang) * wh.rz * distMult;
        const x = wh.x + lx * Math.cos(rot) - lz * Math.sin(rot);
        const z = wh.z + lx * Math.sin(rot) + lz * Math.cos(rot);
        const clBank = field.closestOnCenterline(x, z);
        const clLake = field.closestOnCenterline(wh.x, wh.z);
        if (clBank.dist < clLake.dist + 2.0) continue;
        tryStand(x, z, 13, false);
      }
    }
    // every mound and hillside wooded
    for (const mound of hole.mounds ?? []) {
      const tries = Math.round(190 * Math.min(1.2, Math.max(0.2, profile.cover)));
      for (let i = 0; i < tries && crownM2 < budgetM2 * 0.55; i++) {
        const ang = rnd() * Math.PI * 2;
        const r = Math.sqrt(rnd()) * mound.radius * 0.96;
        tryStand(mound.x + Math.cos(ang) * r, mound.z + Math.sin(ang) * r, 14, true);
      }
    }
    // behind the green and over the high ground
    const hillTries = Math.round(2600 * Math.min(1.2, Math.max(0.15, profile.cover)));
    for (let i = 0; i < hillTries && crownM2 < budgetM2 * 0.8; i++) {
      const forward = -12 + rnd() * (hole.distanceM + 95);
      const side = (rnd() - 0.5) * (bounds.maxX - bounds.minX - 10);
      const x = teeX + sinH * forward + cosH * side;
      const z = teeZ - cosH * forward + sinH * side;
      const pastGreen = (x - greenX) * sinH - (z - greenZ) * cosH;
      const high = field.sampleHeight(x, z) > Math.max(hole.teeElevation, hole.greenElevation) + 2.2;
      if (pastGreen < -18 && !high && rnd() < 0.72) continue;
      tryStand(x, z, 15, true);
    }
    // and the rest of the rough
    const tries = Math.round(16000 * Math.min(1.4, Math.max(0.4, profile.cover)));
    for (let i = 0; i < tries && crownM2 < budgetM2; i++) {
      tryStand(bounds.minX + 6 + rnd() * (bounds.maxX - bounds.minX - 12), bounds.minZ + 6 + rnd() * (bounds.maxZ - bounds.minZ - 12), 16, true);
    }
    // A hole whose layout leaves little ground for a wood (a yard, an island's narrow band) and so
    // falls far short of the course's cover: the rest of its rough is planted too. (Not beside the
    // sea: a cliff side is open because it is the sea's.)
    if (crownM2 < budgetM2 * 0.7 && !field.layout.foliage.startsWith("coastal")) {
      for (let i = 0; i < tries && crownM2 < budgetM2 * 0.85; i++) {
        tryStand(bounds.minX + 6 + rnd() * (bounds.maxX - bounds.minX - 12), bounds.minZ + 6 + rnd() * (bounds.maxZ - bounds.minZ - 12), 16, false);
      }
    }
    // young growth under and between them (after the full-grown: where a wood is full only a small
    // tree still finds room, and it would otherwise be a wood of small trees)
    const young = Math.round((profile.young / (1 - profile.young)) * plan.trees.length);
    let made = 0;
    for (let i = 0; i < young * 8 && made < young; i++) {
      if (tryStand(bounds.minX + 6 + rnd() * (bounds.maxX - bounds.minX - 12), bounds.minZ + 6 + rnd() * (bounds.maxZ - bounds.minZ - 12), 16, true, true)) made++;
    }
  }
  plan.cover = plan.roughM2 > 0 ? crownM2 / plan.roughM2 : 0;

  // ---- low growth ----
  const shrubOk = (x: number, z: number, fairwayM: number, teeM: number): boolean => {
    if (x < bounds.minX + 2 || x > bounds.maxX - 2 || z < bounds.minZ + 2 || z > bounds.maxZ - 2) return false;
    field.surfaceMetrics(x, z, m);
    if (m.fairwaySd < fairwayM || m.greenNorm < 1.32 || m.bunkerNorm < 1.2 || m.waterNorm < 1.15) return false;
    if (Math.hypot(x - teeX, z - teeZ) < teeM) return false;
    return field.sampleHeight(x, z) > field.waterLevel + 0.15;
  };
  const addShrub = (x: number, z: number, low: boolean, sizeT: number): void => {
    const [h0, h1] = low ? profile.bushHeight : profile.shrubHeight;
    plan.shrubs.push({ kind: low ? "bush" : "shrub", x, y: field.sampleHeight(x, z), z, height: h0 + (h1 - h0) * sizeT, rotY: rnd() * Math.PI * 2, tint: rnd() });
  };
  if (links) {
    // Gorse grows in banks, not as single bushes: a clump of a handful, low ones round taller ones.
    const clumps = Math.round((plan.roughM2 / 10000) * 62);
    let made = 0;
    for (let i = 0; i < clumps * 12 && made < clumps; i++) {
      const px = bounds.minX + 6 + rnd() * (bounds.maxX - bounds.minX - 12);
      const pz = bounds.minZ + 6 + rnd() * (bounds.maxZ - bounds.minZ - 12);
      const surf = field.sampleSurface(px, pz);
      if ((surf !== "rough" && surf !== "cliff") || !woodAllowed(px, pz, field, false)) continue;
      if (!shrubOk(px, pz, 11.5, 13)) continue;
      made++;
      const n = 3 + Math.floor(rnd() * 4);
      for (let k = 0; k < n; k++) {
        const ang = rnd() * Math.PI * 2;
        const d = k === 0 ? 0 : Math.sqrt(rnd()) * 7.5;
        const x = px + Math.cos(ang) * d;
        const z = pz + Math.sin(ang) * d;
        if (!shrubOk(x, z, 11.5, 13)) continue;
        const low = d > 4 || rnd() < 0.45;
        addShrub(x, z, low, low ? 0.5 + rnd() * 0.5 : rnd() * 0.6);
      }
    }
  } else if (profile.shrubs > 0) {
    for (const t of [...plan.trees]) {
      if (t.kind === "spire") continue;
      let n = profile.shrubs * (t.veteran ? 3 : 1);
      while (n > 0) {
        if (rnd() < Math.min(1, n)) {
          const ang = rnd() * Math.PI * 2;
          const d = 2.2 + rnd() * (5.5 + t.crownRadius * 0.5);
          const x = t.x + Math.cos(ang) * d;
          const z = t.z + Math.sin(ang) * d;
          // (no shrub in the fairway or the first cut, nor crowding its edge, nor at the water's very edge)
          if (shrubOk(x, z, 9, 9)) addShrub(x, z, rnd() < 0.4, rnd());
        }
        n -= 1;
      }
    }
  }

  if (field.theme === "autumn-ridge") {
    // Organic parkland bush clusters in open rough glades & behind bunkers (always >= 9m from fairway)
    for (let c = 0; c < 18; c++) {
      const fwd = 18 + rnd() * (hole.distanceM + 20);
      const sideSign = rnd() < 0.5 ? -1 : 1;
      const lat = sideSign * (hole.fairwayWidth * 0.5 + 10 + rnd() * 24);
      const px = teeX + sinH * fwd + cosH * lat;
      const pz = teeZ - cosH * fwd + sinH * lat;
      if (!shrubOk(px, pz, 9.2, 10)) continue;
      const n = 2 + Math.floor(rnd() * 3);
      for (let k = 0; k < n; k++) {
        const ang = rnd() * Math.PI * 2;
        const d = k === 0 ? 0 : 1.0 + rnd() * 3.2;
        const x = px + Math.cos(ang) * d;
        const z = pz + Math.sin(ang) * d;
        if (shrubOk(x, z, 9.2, 10)) addShrub(x, z, k > 0 || rnd() < 0.55, rnd());
      }
    }
  }

  if (field.hole.skyIslands) {
    // Give each small shelf a few distinct crowns. Scale before deriving
    // obstacles so the renderer and the shot simulation use the same tree.
    const grove: PlannedTree[] = [];
    for (const t of plan.trees) {
      if (!shelfSupports(t.x,t.z,field.hole.holeNumber)) continue;
      const scale = Math.min(1, (12 + 7*t.dice)/t.height, 5.5/t.crownRadius);
      const crownRadius = t.crownRadius*scale;
      if (grove.some(other => Math.hypot(t.x-other.x,t.z-other.z) < 3 + crownRadius + other.crownRadius)) continue;
      grove.push({ ...t, height:t.height*scale, crownRadius });
    }
    plan.trees = grove;
    plan.shrubs = plan.shrubs.filter(t => shelfSupports(t.x,t.z,field.hole.holeNumber));
  }
  appendStrategicTrees();
  if (profile.collide) {
    for (const t of plan.trees) plan.obstacles.push({ x: t.x, z: t.z, height: t.height, crownRadius: t.crownRadius, conifer: t.kind === "spruce" });
  }
  return plan;
}
