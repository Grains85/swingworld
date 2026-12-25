// The mown shape of a hole.
//
// A hole used to be a line with a strip of fairway of one width along it: the same on both sides,
// from tee to green — a motorway. A real fairway is a shape. It begins a carry's length from the
// tee, with a rounded nose; it is wide where drives land and narrower where it runs on; its two
// edges wander independently, so no stretch is the same left and right; it bends round the
// bunkers and the ponds beside it, which keep a collar of longer grass; it necks into the green
// and runs on round it as an apron. And between fairway and rough there is the first cut
// (semiruff): a band of grass a little longer than the fairway's, from which the ball still
// comes out well.
//
// This file also makes the corridor a hole is played in a good three times as wide as the real
// course's fairway was (the land beside it, the trees, the cliffs and the sea all stand that much farther
// out), and moves what stood beside the old fairway (bunkers, ponds, hills, characters) out to
// stand beside the new one.
import { clearGreen, growGreen } from "./courseGreen";
import type { GolfHoleSpec } from "./courseTypes";

/** How wide the first cut is beyond the fairway's edge (m). */
export const SEMI_WIDTH = 8;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const smooth = (a: number, b: number, v: number) => {
  const k = clamp((v - a) / (b - a), 0, 1);
  return k * k * (3 - 2 * k);
};

function rngOf(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

/** The nearest point of the line of play to (x, z): how far along (0..1), how far off, and the way out from the line. */
function offLine(hole: GolfHoleSpec, x: number, z: number): { u: number; dist: number; nx: number; nz: number; side: number } {
  const w = hole.waypoints;
  const lens: number[] = [];
  let total = 0;
  for (let i = 0; i < w.length - 1; i++) {
    lens.push(Math.hypot(w[i + 1][0] - w[i][0], w[i + 1][1] - w[i][1]));
    total += lens[i];
  }
  let best = { u: 0, dist: Infinity, nx: 1, nz: 0, side: 1 };
  let run = 0;
  for (let i = 0; i < w.length - 1; i++) {
    const ax = w[i][0];
    const az = w[i][1];
    const bx = w[i + 1][0] - ax;
    const bz = w[i + 1][1] - az;
    const k = clamp(((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz || 1), 0, 1);
    const px = ax + bx * k;
    const pz = az + bz * k;
    const d = Math.hypot(x - px, z - pz);
    // (left of the line of play is −1, right +1: the same sides the terrain uses)
    const side = (x - px) * -bz + (z - pz) * bx < 0 ? -1 : 1;
    if (d < best.dist) best = { u: (run + lens[i] * k) / (total || 1), dist: d, nx: d > 0.01 ? (x - px) / d : -bz / (lens[i] || 1), nz: d > 0.01 ? (z - pz) / d : bx / (lens[i] || 1), side };
    run += lens[i];
  }
  return best;
}

/** The width of the corridor a hole of this fairway width is played in. */
export function corridorWidth(fairwayWidth: number): number {
  return clamp(fairwayWidth * 3.6, 78, 124);
}

/**
 * The hole with its corridor three times as wide. What stood at or beyond the old fairway's edge
 * stands as far from the new fairway's edge (a bunker that bit into the old fairway bites into the
 * new one); what lay in the middle of the fairway (a stream across it, a bunker in the line of
 * play) and what belongs to the green stays where it is. Nothing moves inward.
 */
export function widenHole(drawn: GolfHoleSpec, seed: number): { hole: GolfHoleSpec; shape: FairwayShape } {
  // (the green first: the fairway necks into the green that is played, and its apron runs round that one)
  const hole = growGreen(drawn);
  const old = hole.fairwayWidth;
  const wide = corridorWidth(old);
  const shape = new FairwayShape({ ...hole, fairwayWidth: wide }, seed);
  const out = (wide - old) / 2;
  const move = <T extends { x: number; z: number }>(o: T, whole = false): T => {
    const a = offLine(hole, o.x, o.z);
    let by: number;
    if (whole) by = out;
    else {
      const k = smooth(old * 0.22, old * 0.5, a.dist) * (1 - smooth(0.86, 0.96, a.u));
      by = Math.max(0, shape.half(a.u, a.side) - old / 2) * k;
    }
    if (by <= 0.05) return o;
    return { ...o, x: Math.round((o.x + a.nx * by) * 10) / 10, z: Math.round((o.z + a.nz * by) * 10) / 10 };
  };
  return {
    shape,
    // (and last, when everything stands where the wide corridor puts it: no sand or water on the green)
    hole: clearGreen({
      ...hole,
      fairwayWidth: wide,
      // (sand right beside the tee is another hole's bunker on the course this one was drawn from:
      //  nobody plays into it here, and it crowds the tee)
      bunkers: hole.bunkers.map((b) => move(b)).filter((b) => Math.hypot(b.x - hole.teePos[0], b.z - hole.teePos[1]) - Math.max(b.rx, b.rz) > 30),
      waterHazards: hole.waterHazards.map((w) => move(w, w.kind === "bay")),
      mounds: hole.mounds?.map((m) => move(m, true)),
      features: hole.features.map((f) => move(f)),
    }, seed),
  };
}

export class FairwayShape {
  /** Where along the hole (0..1) the fairway begins. */
  readonly start: number;
  /** Half the width of the mown walk from the tee to the fairway's nose (first cut). */
  readonly walkHalf: number;
  /** How far along the hole the walk runs: to the fairway's nose, or on a short hole a pitch from the tee (not a road to the green). */
  readonly walkEnd: number;
  private readonly half0: number;
  private readonly length: number;
  private readonly par3: boolean;
  private readonly greenHalf: number;
  /** Where drives (and on a long hole second shots) come down: the fairway is at its widest there. */
  private readonly landings: number[];
  /** Each edge's own waves: one edge of a hole runs plain, the other in big scallops. */
  private readonly wave: { f1: number; p1: number; a1: number; f2: number; p2: number; a2: number; f3: number; p3: number; a3: number; late: number }[];
  private readonly meander: { f: number; p: number; a: number };
  private readonly lean: number;
  /** Where the hole bends: [how far along, which way and how much (+ to the right, about −1..1)]. */
  private readonly bends: [number, number][] = [];

  constructor(hole: GolfHoleSpec, seed: number) {
    const rand = rngOf(Math.round(seed * 1000) + hole.holeNumber * 7919);
    this.length = Math.max(90, hole.distanceM);
    this.par3 = hole.par === 3;
    this.half0 = hole.fairwayWidth / 2;
    this.greenHalf = hole.greenRadius + 6;
    this.start = this.par3 ? 0.56 + rand() * 0.08 : clamp((40 + rand() * 18) / this.length, 0.07, 0.14);
    this.walkHalf = this.par3 ? 3 : 3.4; // a mown path a few metres wide, not a second fairway
    this.walkEnd = this.par3 ? 32 / this.length : this.start + 0.05;
    const drive = clamp((205 + rand() * 40) / this.length, 0.34, 0.72);
    this.landings = hole.par === 5 ? [drive, clamp(drive + (175 + rand() * 30) / this.length, 0.6, 0.86)] : [drive];
    const scalloped = rand() < 0.5 ? 0 : 1;
    this.wave = [0, 1].map((k) => ({
      f1: k === scalloped ? 1.6 + rand() * 1.2 : 0.7 + rand() * 0.5,
      p1: rand() * 6.283,
      a1: k === scalloped ? 0.15 + rand() * 0.06 : 0.05 + rand() * 0.03,
      f2: 3.2 + rand() * 2.4,
      p2: rand() * 6.283,
      a2: k === scalloped ? 0.06 : 0.035,
      // the mower's own line: bays and capes sixty to ninety metres apart, a few metres deep
      f3: this.length / (58 + rand() * 32),
      p3: rand() * 6.283,
      a3: k === scalloped ? 3 + rand() * 1.6 : 1.2 + rand() * 0.9,
      // and one side of the fairway opens out more slowly than the other: the nose is cut on a slant
      late: k === scalloped ? 26 + rand() * 34 : rand() * 10,
    }));
    this.meander = { f: 0.6 + rand() * 0.6, p: rand() * 6.283, a: 0.08 + rand() * 0.06 };
    // and the fairway lies more to one side of the line of play than the other
    this.lean = (rand() < 0.5 ? -1 : 1) * (0.05 + rand() * 0.06);
    // the corners of the line of play
    const w = hole.waypoints;
    const lens: number[] = [];
    let total = 0;
    for (let i = 0; i < w.length - 1; i++) {
      lens.push(Math.hypot(w[i + 1][0] - w[i][0], w[i + 1][1] - w[i][1]));
      total += lens[i];
    }
    let run = 0;
    for (let i = 1; i < w.length - 1; i++) {
      run += lens[i - 1];
      const ax = w[i][0] - w[i - 1][0];
      const az = w[i][1] - w[i - 1][1];
      const bx = w[i + 1][0] - w[i][0];
      const bz = w[i + 1][1] - w[i][1];
      const turn = Math.atan2(ax * bz - az * bx, ax * bx + az * bz); // + turns to the right
      if (Math.abs(turn) > 0.04) this.bends.push([run / (total || 1), clamp(turn / 0.55, -1.6, 1.6)]);
    }
  }

  /** Which way the hole is bending at u, and how hard (+ right, about −1..1). */
  private bend(u: number): number {
    let b = 0;
    for (const [at, turn] of this.bends) b += turn * Math.exp(-(((u - at) / 0.17) ** 2));
    return clamp(b, -1, 1);
  }

  /** Half the fairway's width on one side (−1 left, +1 right) at u along the hole; 0 where there is no fairway. */
  half(u: number, side: number): number {
    if (u < this.start) return 0;
    const w = this.wave[side < 0 ? 0 : 1];
    // (a long rounded nose: the fairway opens out over some fifty metres, it does not start square)
    // (a rounded nose; the slower side's runs out straighter, so the nose is cut on a slant)
    const x = clamp((u - this.start) / ((this.par3 ? 26 : 56 + w.late) / this.length), 0, 1);
    const nose = Math.pow(x * (2 - x), this.par3 ? 0.5 : 0.5 + w.late / 130);
    if (this.par3) {
      // a short hole has an approach in front of its green, not a fairway
      const body = this.greenHalf + 5 + 4 * Math.sin(u * 6.283 * w.f1 + w.p1);
      return body * nose;
    }
    // generous where the ball comes down, drawn in between
    let land = 0;
    for (const at of this.landings) land = Math.max(land, Math.exp(-(((u - at) / 0.15) ** 2)));
    let h = this.half0 * (0.7 + side * this.lean + 0.25 * land + w.a1 * Math.sin(u * 6.283 * w.f1 + w.p1) + w.a2 * Math.sin(u * 6.283 * w.f2 + w.p2));
    // the whole fairway wanders a little from side to side of the line of play
    h += side * this.half0 * this.meander.a * Math.sin(u * 6.283 * this.meander.f + this.meander.p);
    // a dogleg is generous on the outside of its corner, where a straight drive runs through, and
    // tight on the inside, where the corner is cut
    const b = this.bend(u) * side;
    h *= b < 0 ? 1 - 0.22 * b : 1 - 0.14 * b;
    // the corridor's floor holds the fairway and its first cut both: the fairway eases off as it nears
    // the floor's edge and stops short of it, so there is never a straight edge ruled along a cliff
    // (the mower's bays and capes are cut after that, so even a fairway that fills its floor has an
    // edge that wanders: never two straight lines parallel to the line of play)
    const most = this.half0 - SEMI_WIDTH - 1 - w.a3;
    const ease = most * 0.84;
    if (h > ease) h = ease + (most - ease) * (1 - Math.exp(-(h - ease) / (most - ease)));
    h += w.a3 * Math.sin(u * 6.283 * w.f3 + w.p3);
    h = Math.max(h, this.half0 * 0.36);
    // it necks into the green, and runs on round it as an apron
    // (late and gently: forty metres short of the green the approach is still most of a fairway wide)
    const toGreen = (1 - u) * this.length;
    const neck = 1 - smooth(this.greenHalf, this.greenHalf + 58, toGreen);
    h += (Math.min(h, this.greenHalf + 9) - h) * neck * neck;
    h *= nose;
    return h < 0.5 ? 0 : h;
  }
}
