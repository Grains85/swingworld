import type { CourseSurface, GolfHoleSpec } from "./courseTypes";
import type { GroundMetrics } from "./realistic/groundData";

// ============================================================================
// Tees. Every hole is drawn from its back tee; a course is played from one of
// five, as a real one is: White (the hole as drawn), Yellow, Blue and Red, each
// a tee box of its own on the way down the hole, and Orange, the junior tee out
// on the fairway. How much of a hole is left from each is the course's own: a
// 7 100 m course steps down further between its tees than a 6 400 m one, so
// that Yellow is about 6 000 m, Blue 5 500 and Red 5 000 wherever it is played.
// Pure: where the tees stand is worked out from the hole's ground alone, the
// same for the game, the scorecard and the tests.
// ============================================================================

export type TeeId = "white" | "yellow" | "blue" | "red" | "orange";
/** Back to front. */
export const TEE_IDS: readonly TeeId[] = ["white", "yellow", "blue", "red", "orange"];
/** "auto": by the player's level - the back tee, or for those on the family rules a junior tee that suits the level. */
export type TeeChoice = "auto" | TeeId;
export const TEE_CHOICES: readonly TeeChoice[] = ["auto", ...TEE_IDS];

export const TEE_INFO: Record<TeeId, { sv: string; en: string; css: string; hex: number }> = {
  white: { sv: "Vit", en: "White", css: "#f1f5f9", hex: 0xf1f4f7 },
  yellow: { sv: "Gul", en: "Yellow", css: "#facc15", hex: 0xf5c518 },
  blue: { sv: "Blå", en: "Blue", css: "#3b82f6", hex: 0x2e6fe0 },
  red: { sv: "Röd", en: "Red", css: "#ef4444", hex: 0xdc3535 },
  orange: { sv: "Orange", en: "Orange", css: "#fb923c", hex: 0xffb526 },
};

/** The tees between the back tee and the junior tee: the ones with a tee box of their own. */
export type MidTeeId = "yellow" | "blue" | "red";
export const MID_TEES: readonly MidTeeId[] = ["yellow", "blue", "red"];

/**
 * How much of each hole is left from Yellow, Blue and Red, course by course (1 = the back tee).
 * Set so that the eighteen holes come to about 6 000, 5 500 and 5 000 m (server/courseTeesTest.mjs
 * holds them to that); a hole takes its own share of it, by where its ground lets a tee stand.
 */
const COURSE_TEE_SHARES: Record<string, Record<MidTeeId, number>> = {
  "autumn-ridge": { yellow: 0.844, blue: 0.791, red: 0.712 },
  "pebble-beach": { yellow: 0.937, blue: 0.857, red: 0.794 },
  "st-andrews": { yellow: 0.95, blue: 0.861, red: 0.796 },
  "galekin-minecraft": { yellow: 0.821, blue: 0.741, red: 0.66 },
  "magic-golf": { yellow: 0.82, blue: 0.74, red: 0.66 },
  "dino-safari": { yellow: 0.941, blue: 0.821, red: 0.741 },
  "pirate-island": { yellow: 0.904, blue: 0.807, red: 0.711 },
  "minecraft-golf": { yellow: 0.95, blue: 0.84, red: 0.743 },
  "pvz-golf": { yellow: 0.95, blue: 0.88, red: 0.792 },
  "giant-garden": { yellow: 0.95, blue: 0.827, red: 0.707 },
  "horse-golf": { yellow: 0.95, blue: 0.88, red: 0.802 },
  "robot-golf": { yellow: 0.82, blue: 0.74, red: 0.66 },
  "space-hop": { yellow: 0.838, blue: 0.774, red: 0.664 },
  "candy-land": { yellow: 0.904, blue: 0.828, red: 0.709 },
};
const DEFAULT_SHARES: Record<MidTeeId, number> = { yellow: 0.92, blue: 0.85, red: 0.78 };

export function courseTeeShares(courseId: string): Record<MidTeeId, number> {
  return COURSE_TEE_SHARES[courseId] ?? DEFAULT_SHARES;
}

/** The junior tee (Orange): how much of a hole is left, by its par. A 400 m par 4 is played from 200 m. */
export function juniorTeeShare(par: number): number {
  return par <= 3 ? 0.7 : par === 4 ? 0.5 : 0.45;
}

/** A forward tee's box: a level bench of mown grass, this far to each side of its middle and along the hole. */
export const TEE_BOX_HALF_WIDTH = 3.4;
export const TEE_BOX_HALF_LENGTH = 4.0;
/** The bench is level to here from its middle (m) ... */
export const TEE_BENCH_FLAT = 5.2;
/** ... and has met the land as it was by here. */
export const TEE_BENCH_EDGE = 9.6;

/** No forward tee box stands nearer the back tee than this (its own pad and what stands round it end short of it). */
const FIRST_AHEAD = 21;
/** Two tee boxes are at least this far apart along the hole: each bench is whole. */
const BOX_GAP = 15;
/** No tee leaves less of a hole than this to play. */
const SHORTEST_HOLE = 60;
/** A tee box is cut and filled into a slope by no more than this at its edge (m): its banks can be walked. */
const DEEPEST_CUT = 2.6;
/** A Block World tee this high above its fairway is the hole: every tee but the junior one is on it. */
const TOWER_FOR_ALL = 20;

/** What the tees need to know of a hole's ground (CourseField is one). */
export type TeeGround = {
  readonly hole: GolfHoleSpec;
  readonly samples: readonly { x: number; z: number; tx: number; tz: number }[];
  readonly waterLevel: number;
  /** how far a tee on top of something tall stands above the land (0 on an ordinary tee) */
  readonly teeRise: number;
  /** a Block World's land, when the hole lies in one */
  readonly block: unknown;
  sampleSurface(x: number, z: number): CourseSurface;
  sampleHeight(x: number, z: number): number;
  surfaceMetrics(x: number, z: number, out: GroundMetrics): GroundMetrics;
};

/** A tee box ahead of the back tee. */
export type ForwardTee = {
  id: MidTeeId;
  x: number;
  z: number;
  /** the level of its bench (the land's own height at its middle) */
  y: number;
  /** unit direction of play there */
  tx: number;
  tz: number;
  /** metres of the hole left to play, as the scorecard gives them */
  lengthM: number;
  /** a bench is cut for it and its box is mown as a tee (not in a Block World, whose ground is level as it lies) */
  bench: boolean;
};

export type TeeSpot = {
  x: number;
  z: number;
  /** metres of the hole left to play, as the scorecard gives them */
  lengthM: number;
  /** false on the back tee itself */
  forward: boolean;
};

type Line = { cum: number[]; total: number };

function lineOf(ground: TeeGround): Line {
  const S = ground.samples;
  const cum = [0];
  for (let i = 1; i < S.length; i++) cum.push(cum[i - 1] + Math.hypot(S[i].x - S[i - 1].x, S[i].z - S[i - 1].z));
  return { cum, total: cum[cum.length - 1] || 1 };
}

/** The point of the line of play `ahead` metres from the back tee, and the direction of play there. */
function pointAt(ground: TeeGround, line: Line, ahead: number): { x: number; z: number; tx: number; tz: number } {
  const S = ground.samples;
  let i = 1;
  while (i < S.length - 1 && line.cum[i] < ahead) i++;
  const span = line.cum[i] - line.cum[i - 1];
  const u = span > 1e-6 ? Math.max(0, Math.min(1, (ahead - line.cum[i - 1]) / span)) : 0;
  const tx = S[i - 1].tx + (S[i].tx - S[i - 1].tx) * u;
  const tz = S[i - 1].tz + (S[i].tz - S[i - 1].tz) * u;
  const l = Math.hypot(tx, tz) || 1;
  return { x: S[i - 1].x + (S[i].x - S[i - 1].x) * u, z: S[i - 1].z + (S[i].z - S[i - 1].z) * u, tx: tx / l, tz: tz / l };
}

function cardLength(ground: TeeGround, line: Line, ahead: number): number {
  return Math.round((ground.hole.distanceM * (line.total - ahead)) / line.total);
}

/** Whether something of the hole's (a ramp, a hoop, a chest) stands too near for a tee and the view from behind it. */
function crowded(ground: TeeGround, x: number, z: number): boolean {
  return ground.hole.features.some((prop) => {
    const clearance = Math.max(11, (prop.width ?? 0) * 0.6 + 6, (prop.radius ?? 0) + 6);
    return Math.hypot(prop.x - x, prop.z - z) < clearance;
  });
}

const RING: readonly [number, number][] = Array.from({ length: 8 }, (_, k) => [Math.cos((k * Math.PI) / 4), Math.sin((k * Math.PI) / 4)] as [number, number]);

/**
 * How well a tee box can stand at a point of the line: null where it cannot (sand, water, a green,
 * the back tee's own ground, a bank too steep to bench), otherwise how much the bench is cut and
 * filled at its edge (m) - the less the better.
 */
function benchCost(ground: TeeGround, p: { x: number; z: number; tx: number; tz: number }): number | null {
  const ok = (x: number, z: number): boolean => {
    const s = ground.sampleSurface(x, z);
    return s === "semi" || s === "rough" || s === "fairway";
  };
  if (!ok(p.x, p.z)) return null;
  for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
    const al = a * TEE_BOX_HALF_LENGTH;
    const si = b * TEE_BOX_HALF_WIDTH;
    const x = p.x + p.tx * al - p.tz * si;
    const z = p.z + p.tz * al + p.tx * si;
    if (!ok(x, z)) return null;
    // (clear of the ground a bunker or a pond is benched and carved into: it would tilt the box)
    const m = ground.surfaceMetrics(x, z, { fairwaySd: 0, greenNorm: 9, bunkerNorm: 9, teeSd: 9, waterNorm: 9 });
    if (m.bunkerNorm < 2.1 || m.waterNorm < 1.38) return null;
  }
  const y = ground.sampleHeight(p.x, p.z);
  if (y < ground.waterLevel + 0.6) return null;
  let worst = 0;
  for (const [cx, cz] of RING) {
    const x = p.x + cx * TEE_BENCH_EDGE;
    const z = p.z + cz * TEE_BENCH_EDGE;
    const h = ground.sampleHeight(x, z);
    // (the foot of the bench is on land: not in a pond, nor on the lip of a bunker)
    if (h < ground.waterLevel + 0.35) return null;
    const s = ground.sampleSurface(x, z);
    if (s === "water" || s === "bunker" || s === "green" || s === "cliff") return null;
    worst = Math.max(worst, Math.abs(h - y));
  }
  return worst <= DEEPEST_CUT ? worst : null;
}

/** Whether a point of a Block World's line is dry, level grass: no step of a block within a box's reach. */
function levelBlocks(ground: TeeGround, p: { x: number; z: number }): boolean {
  const y = ground.sampleHeight(p.x, p.z);
  if (y <= ground.waterLevel + 0.3) return false;
  for (const [cx, cz] of [[0, 0], ...RING]) {
    const x = p.x + cx * 3.4;
    const z = p.z + cz * 3.4;
    const s = ground.sampleSurface(x, z);
    if ((s !== "fairway" && s !== "semi" && s !== "rough") || Math.abs(ground.sampleHeight(x, z) - y) > 0.6) return false;
  }
  return true;
}

/**
 * Where Yellow, Blue and Red stand on a hole: each as near its share of the hole as the ground
 * lets a tee box stand, at least a box ahead of the tee behind it. A tee with no place of its own
 * (a pond in front of the back tee, a tee in the top of a tree, a short hole) is played from the
 * tee behind it and is not in the list. Called once, by the hole's ground itself, before it has
 * any forward tee: the benches are cut into the land as it lay.
 */
export function placeForwardTees(ground: TeeGround, shares: Record<MidTeeId, number>): ForwardTee[] {
  const out: ForwardTee[] = [];
  const blockWorld = Boolean(ground.block);
  if (ground.teeRise > 0) return out;
  if (blockWorld && (ground.hole.blockTower ?? 0) >= TOWER_FOR_ALL) return out;
  const line = lineOf(ground);
  // (a tee may stand a little back from where its share puts it, and further forward: past a pond, down off a bank)
  const back = Math.max(12, line.total * 0.06);
  const fwd = Math.max(16, line.total * 0.1);
  let behind = 0;
  for (const id of MID_TEES) {
    const want = line.total - Math.max(SHORTEST_HOLE, line.total * shares[id]);
    // (a Block World's tee stands on a tower: the first tee on the ground is out on the fairway beyond its foot)
    const first = Math.max(blockWorld ? 34 : FIRST_AHEAD, behind > 0 ? behind + BOX_GAP : 0);
    const from = Math.max(first, want - back);
    const to = Math.min(line.total - SHORTEST_HOLE, Math.max(want, first) + fwd);
    let best: { ahead: number; cost: number } | null = null;
    for (let ahead = from; ahead <= to; ahead += 2) {
      const p = pointAt(ground, line, ahead);
      if (crowded(ground, p.x, p.z)) continue;
      let cut: number | null;
      if (blockWorld) {
        cut = levelBlocks(ground, p) ? 0 : null;
      } else {
        cut = benchCost(ground, p);
      }
      if (cut === null) continue;
      // a metre of cut weighs as four metres off the wanted length: a tee stands where the land is kind to it
      const cost = Math.abs(ahead - want) + cut * 4;
      if (!best || cost < best.cost) best = { ahead, cost };
    }
    if (!best) continue;
    const p = pointAt(ground, line, best.ahead);
    out.push({ id, x: p.x, z: p.z, y: ground.sampleHeight(p.x, p.z), tx: p.tx, tz: p.tz, lengthM: cardLength(ground, line, best.ahead), bench: !blockWorld });
    behind = best.ahead;
  }
  return out;
}

/** A hole's ground with its forward tees placed (CourseField is one). */
export type TeedGround = TeeGround & { readonly forwardTees: readonly ForwardTee[] };

function backTee(ground: TeeGround): TeeSpot {
  return { x: ground.hole.teePos[0], z: ground.hole.teePos[1], lengthM: Math.round(ground.hole.distanceM), forward: false };
}

/**
 * The tee that leaves `share` of the hole to play, out on the fairway: the junior tee, and the
 * tees of those on the family rules. Found by walking back from the green until that much of the
 * hole is left, then on to short grass clear of water and of what stands on the hole.
 */
export function fairwayTeeSpot(ground: TeeGround, share: number): TeeSpot {
  const S = ground.samples;
  const line = lineOf(ground);
  const want = Math.max(70, line.total * share);
  if (share >= 1 || want >= line.total - 25) return backTee(ground);
  for (let i = S.length - 1; i > 0; i--) {
    if (line.total - line.cum[i - 1] < want) continue;
    for (let j = i; j < S.length - 2; j++) {
      const surf = ground.sampleSurface(S[j].x, S[j].z);
      const y = ground.sampleHeight(S[j].x, S[j].z);
      if ((surf === "fairway" || surf === "fringe") && y > ground.waterLevel + 0.25) {
        // Leave room for the tee camera as well as the ball around jumps and ramps.
        if (crowded(ground, S[j].x, S[j].z)) continue;
        return { x: S[j].x, z: S[j].z, lengthM: cardLength(ground, line, line.cum[j]), forward: true };
      }
    }
    break;
  }
  return backTee(ground);
}

/** Where a tee stands on a hole, and how long the hole is from it. */
export function teeSpot(ground: TeedGround, id: TeeId): TeeSpot {
  if (id === "white") return backTee(ground);
  // Yellow, Blue, Red: its own box, or that of the nearest tee behind it that has one
  const upTo = id === "orange" ? MID_TEES.length - 1 : MID_TEES.indexOf(id);
  let mid: TeeSpot = backTee(ground);
  for (let k = upTo; k >= 0; k--) {
    const t = ground.forwardTees.find((f) => f.id === MID_TEES[k]);
    if (t) {
      mid = { x: t.x, z: t.z, lengthM: t.lengthM, forward: true };
      break;
    }
  }
  if (id !== "orange") return mid;
  // (the junior tee is never behind Red; and where the first short grass ahead is the apron of the
  //  green - a par 3 over rough or water - there is no junior tee, and juniors play from Red)
  const share = juniorTeeShare(ground.hole.par);
  const junior = fairwayTeeSpot(ground, share);
  const least = Math.max(70, ground.hole.distanceM * share) * 0.6;
  return junior.forward && junior.lengthM <= mid.lengthM && junior.lengthM >= least ? junior : mid;
}

/** Metres of every hole from every tee, and the course from each: what a scorecard prints. */
export function courseTeeLengths(grounds: readonly TeedGround[]): Record<TeeId, { holes: number[]; totalM: number }> {
  const out = {} as Record<TeeId, { holes: number[]; totalM: number }>;
  for (const id of TEE_IDS) {
    const holes = grounds.map((g) => teeSpot(g, id).lengthM);
    out[id] = { holes, totalM: holes.reduce((a, b) => a + b, 0) };
  }
  return out;
}
