// The shape of the land a hole is laid over.
//
// A hole's layout — where the tee, the fairway, the sand, the water and the green are — comes from
// a real course. What it lacked was land: tee and green stood at nearly the same height and the
// fairway ran between them like a ribbon across a field. The holes people remember are landscapes:
// a tee on a bluff with the hole laid out below it, a green on a knob with the ground falling away
// on every side, a fairway down in a valley between two ridges, or along the top of one, a carry
// over a ravine, a climb to a crown. This file gives every hole one of those shapes, chosen from
// the hole itself (its par, its length, where its water lies, whether it runs along the sea) and
// kept in the same direction as the real ground where the real ground had a direction.
import type { CourseThemeId, GolfHoleSpec } from "./courseTypes";

export type LandformKind =
  | "drop" // a tee high above its green
  | "knob" // a green on a knob across a hollow
  | "ravine" // a carry over a ravine
  | "downhill" // down in two steps from a high tee
  | "valley" // down into a valley and up to a green on the far side
  | "uphill" // a climb to a crown
  | "hogback" // along the top of a ridge, the ground falling away on both sides
  | "bowl" // along a valley floor between two high flanks
  | "saddle" // up over a crest, the green revealed beyond it
  | "clifftop" // high over the sea
  | "links"; // dune ridges and hollows

export type Landform = {
  kind: LandformKind;
  teeY: number;
  greenY: number;
  /** Height of the line of play at t (0 at the tee, 1 at the green). */
  profile(t: number): number;
  /** What the land does beside the hole: height added at `beyond` metres outside the fairway's edge (side −1 left, +1 right). */
  flank(beyond: number, side: number, t: number): number;
};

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

/** How much relief a course's land has (1 = full). */
function dramaOf(theme: CourseThemeId): number {
  switch (theme) {
    case "st-andrews":
      return 0.42; // links: low, but never flat
    case "pirate-island":
      return 0.6; // islands stand in the sea; a little height is a lot
    case "horse-golf":
      return 0.8;
    case "pebble-beach":
    case "autumn-ridge":
      return 0.9;
    default:
      return 1;
  }
}

/** Where along the line of play (0..1) each point lies, and how far off it. */
function alongLine(hole: GolfHoleSpec, x: number, z: number): { t: number; dist: number } {
  const w = hole.waypoints;
  let total = 0;
  const lens: number[] = [];
  for (let i = 0; i < w.length - 1; i++) {
    const l = Math.hypot(w[i + 1][0] - w[i][0], w[i + 1][1] - w[i][1]);
    lens.push(l);
    total += l;
  }
  let best = { t: 0, dist: Infinity };
  let run = 0;
  for (let i = 0; i < w.length - 1; i++) {
    const ax = w[i][0];
    const az = w[i][1];
    const bx = w[i + 1][0] - ax;
    const bz = w[i + 1][1] - az;
    const k = clamp(((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz || 1), 0, 1);
    const d = Math.hypot(x - (ax + bx * k), z - (az + bz * k));
    if (d < best.dist) best = { t: (run + lens[i] * k) / (total || 1), dist: d };
    run += lens[i];
  }
  return best;
}

type Knot = { t: number; y: number };

export function designLandform(hole: GolfHoleSpec, theme: CourseThemeId): Landform {
  const rand = rngOf(hole.holeNumber * 977 + theme.charCodeAt(0) * 131 + theme.length * 17);
  const drama = dramaOf(theme);
  const sea = (hole.waterLevel ?? -1.35) + 0;
  const floor = sea + 3.2; // the lowest dry ground
  const length = Math.max(90, hole.distanceM);
  const coastal = !!hole.coastal || String(hole.terrainLayout ?? "").startsWith("coastal") || theme === "pirate-island";
  const links = theme === "st-andrews";
  const real = hole.greenElevation - hole.teeElevation; // which way the real ground went, if any way

  // water on or beside the line of play: the land comes down to it
  const wet: number[] = [];
  for (const w of hole.waterHazards) {
    if (w.kind === "bay") continue;
    const a = alongLine(hole, w.x, w.z);
    if (a.dist < Math.max(w.rx, w.rz) + hole.fairwayWidth * 0.5 + 14 && a.t > 0.1 && a.t < 0.97) wet.push(a.t);
  }
  wet.sort((p, q) => p - q);
  const wetNearGreen = wet.some((t) => t > 0.8);

  // ---- which shape
  let kind: LandformKind;
  const pick = <T,>(list: T[]): T => list[Math.floor(rand() * list.length) % list.length];
  if (links) kind = "links";
  else if (coastal) kind = hole.par === 3 && rand() < 0.5 ? "drop" : "clifftop";
  else if (hole.par === 3) kind = real > 1.6 ? "knob" : real < -1.6 || wetNearGreen ? "drop" : pick<LandformKind>(["drop", "knob", "ravine", "drop"]);
  else if (wet.length && wet[0] > 0.25 && wet[0] < 0.8) kind = "valley";
  else if (real > 1.6) kind = pick<LandformKind>(["uphill", "valley", "saddle"]);
  else if (real < -1.6) kind = pick<LandformKind>(["downhill", "downhill", "bowl"]);
  else kind = pick<LandformKind>(["downhill", "valley", "uphill", "hogback", "bowl", "saddle", "ravine"]);

  // ---- the line of play, as heights at a few points
  const v = (lo: number, hi: number) => floor + (lo + rand() * (hi - lo)) * drama;
  let knots: Knot[];
  let flankUp = 0; // both sides rise by this (a valley) or fall (negative: a ridge)
  let tilt = 0; // one side up, the other down (a hillside)
  switch (kind) {
    case "drop": {
      const tee = v(17, 26);
      const green = wetNearGreen ? floor + 1.2 : v(2, 6);
      knots = [{ t: 0, y: tee }, { t: 0.16, y: tee - 0.6 }, { t: 0.62, y: green + (tee - green) * 0.16 }, { t: 1, y: green }];
      flankUp = 7 * drama;
      break;
    }
    case "knob": {
      const tee = v(8, 12);
      const green = v(13, 18);
      knots = [{ t: 0, y: tee }, { t: 0.14, y: tee }, { t: 0.5, y: Math.min(tee, green) - (6 + rand() * 4) * drama }, { t: 0.86, y: green - 1 }, { t: 1, y: green }];
      flankUp = -5 * drama;
      break;
    }
    case "ravine": {
      const tee = v(12, 17);
      const green = tee + (rand() - 0.5) * 6 * drama;
      const at = hole.par === 3 ? 0.5 : 0.56 + rand() * 0.12;
      const lip = hole.par === 3 ? 0.2 : 0.085;
      knots = [{ t: 0, y: tee }, { t: at - lip, y: tee - 1.5 * drama }, { t: at, y: Math.min(tee, green) - (9 + rand() * 4) * drama }, { t: at + lip, y: green - 1 * drama }, { t: 1, y: green }];
      flankUp = 4 * drama;
      tilt = (rand() < 0.5 ? -1 : 1) * 4 * drama;
      break;
    }
    case "downhill": {
      const tee = v(20, 28);
      const green = v(3, 7);
      const d = tee - green;
      knots = [{ t: 0, y: tee }, { t: 0.1, y: tee - 0.5 }, { t: 0.3, y: green + d * 0.58 }, { t: 0.5, y: green + d * 0.5 }, { t: 0.76, y: green + d * 0.12 }, { t: 1, y: green }];
      flankUp = 9 * drama;
      tilt = (rand() < 0.5 ? -1 : 1) * 5 * drama;
      break;
    }
    case "valley": {
      const tee = v(15, 21);
      const green = real < -1.6 ? v(7, 10) : v(11, 16);
      const low = wet.length ? clamp(wet[0], 0.3, 0.75) : 0.42 + rand() * 0.14;
      knots = [{ t: 0, y: tee }, { t: 0.1, y: tee - 0.5 }, { t: low - 0.06, y: floor + 1.5 * drama }, { t: low + 0.06, y: floor + 1.5 * drama }, { t: 0.9, y: green - 1 }, { t: 1, y: green }];
      flankUp = 8 * drama;
      break;
    }
    case "uphill": {
      const tee = v(3, 6);
      const green = v(17, 23);
      const d = green - tee;
      knots = [{ t: 0, y: tee }, { t: 0.3, y: tee + d * 0.22 }, { t: 0.55, y: tee + d * 0.5 }, { t: 0.78, y: tee + d * 0.62 }, { t: 0.93, y: green - 0.8 }, { t: 1, y: green }];
      flankUp = 6 * drama;
      tilt = (rand() < 0.5 ? -1 : 1) * 7 * drama;
      break;
    }
    case "hogback": {
      const tee = v(11, 14);
      const top = v(16, 20);
      const green = v(11, 15);
      knots = [{ t: 0, y: tee }, { t: 0.3, y: top }, { t: 0.7, y: top - 1.5 * drama }, { t: 1, y: green }];
      flankUp = -11 * drama;
      break;
    }
    case "bowl": {
      const tee = v(13, 18);
      const bed = v(2, 4);
      const green = v(6, 9);
      knots = [{ t: 0, y: tee }, { t: 0.09, y: tee - 0.5 }, { t: 0.3, y: bed + 1 }, { t: 0.78, y: bed }, { t: 1, y: green }];
      flankUp = 16 * drama;
      break;
    }
    case "saddle": {
      const tee = v(6, 9);
      const crest = v(16, 20);
      const green = v(5, 9);
      const at = 0.42 + rand() * 0.1;
      knots = [{ t: 0, y: tee }, { t: at, y: crest }, { t: at + 0.3, y: green + 2 * drama }, { t: 1, y: green }];
      flankUp = 5 * drama;
      tilt = (rand() < 0.5 ? -1 : 1) * 6 * drama;
      break;
    }
    case "clifftop": {
      const tee = v(13, 19);
      const green = v(11, 17);
      knots = [{ t: 0, y: tee }, { t: 0.45 + rand() * 0.15, y: Math.min(tee, green) - (3 + rand() * 4) * drama }, { t: 1, y: green }];
      flankUp = 5 * drama;
      break;
    }
    default: {
      // links: a string of dune ridges and hollows, each its own height
      const tee = v(8, 12);
      knots = [{ t: 0, y: tee }];
      const n = hole.par === 3 ? 1 : 2 + Math.floor(rand() * 2);
      for (let i = 0; i < n; i++) {
        const at = (i + 0.5 + (rand() - 0.5) * 0.3) / n;
        knots.push({ t: clamp(at - 0.5 / n / 2, 0.1, 0.9), y: v(1, 5) });
        knots.push({ t: clamp(at + 0.5 / n / 2, 0.14, 0.94), y: v(9, 15) });
      }
      knots.push({ t: 1, y: v(6, 12) });
      flankUp = 9 * drama;
    }
  }

  // water on the line: the land is down at the water there, whatever the shape
  for (const t of wet) {
    knots = knots.filter((k) => Math.abs(k.t - t) > 0.07 || k.t === 0 || k.t === 1);
    knots.push({ t, y: floor - 1.4 });
  }
  knots.sort((p, q) => p.t - q.t);

  // a fairway is walked and played: beyond the tee shot's carry it is never steeper than a hillside one can stand on
  const steepest = hole.par === 3 ? 0.3 : 0.1;
  const carry = hole.par === 3 ? 0 : 0.2;
  for (let pass = 0; pass < 3; pass++) {
    for (let i = knots.length - 2; i >= 0; i--) {
      const a = knots[i];
      const b = knots[i + 1];
      const run = (b.t - a.t) * length;
      const limit = (a.t < carry ? 0.3 : steepest) * run;
      if (Math.abs(a.y - b.y) > limit) {
        // the tee gives way first, then the middle of the hole; the green and the water stay where they are
        if (i === 0 || !wet.includes(a.t)) a.y = b.y + Math.sign(a.y - b.y) * limit;
        else b.y = a.y + Math.sign(b.y - a.y) * limit;
      }
    }
  }
  for (const k of knots) k.y = Math.max(k.y, floor - 1.4);

  const profile = (t: number): number => {
    if (t <= knots[0].t) return knots[0].y;
    for (let i = 0; i < knots.length - 1; i++) {
      const a = knots[i];
      const b = knots[i + 1];
      if (t <= b.t) return a.y + (b.y - a.y) * smooth(a.t, b.t, t);
    }
    return knots[knots.length - 1].y;
  };

  const teeY = knots[0].y;
  const greenY = knots[knots.length - 1].y;
  // beside the tee and the green the flanks keep off: the tee looks out over the hole, the green is seen whole
  const flank = (beyond: number, side: number, t: number): number => {
    const mid = smooth(0.02, 0.2, t) * (1 - smooth(0.86, 1, t) * 0.5);
    const rise = flankUp * smooth(4, 62, beyond) * (0.35 + 0.65 * mid);
    const lean = tilt * side * smooth(2, 70, beyond) * (0.3 + 0.7 * mid);
    return rise + lean;
  };

  return { kind, teeY, greenY, profile, flank };
}
