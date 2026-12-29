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
  /** The same land seen broadly: what the ground away from the line of play follows (its steps and lips smoothed out). */
  broad(t: number): number;
  /** The mean height of the hole: what the land far from it stands at. */
  mean: number;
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
    case "space-hop":
      return 1.48; // colossal lunar crater drops & deep chasm carries
    case "candy-land":
      return 1.38; // towering whipped-cream peaks & plunging frosted valleys
    case "robot-golf":
      return 1.35; // elevated industrial sky-decks & dramatic tiered factory bowls
    case "giant-garden":
      return 1.32; // ant-scale towering backyard ridges & sunken garden beds
    case "zombie-garden":
      return 1.30; // dramatic terraced hillside lawn & ravine carries
    case "horse-golf":
      return 1.28; // sweeping Swedish highland pastures & dramatic ridge drops
    case "dino-safari":
    case "magic-golf":
    case "cliff-coast":
      return 1.22; // exaggerated Top-200 cliffs, drops & amphitheater drama
    case "autumn-ridge":
      return 1.18;
    case "old-heath":
    case "pirate-island":
      return 1.12;
    default:
      return 1.25;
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

/** The point of the line of play at t (0..1). */
function pointOnLine(hole: GolfHoleSpec, t: number): [number, number] {
  const w = hole.waypoints;
  const lens: number[] = [];
  let total = 0;
  for (let i = 0; i < w.length - 1; i++) {
    lens.push(Math.hypot(w[i + 1][0] - w[i][0], w[i + 1][1] - w[i][1]));
    total += lens[i];
  }
  let run = clamp(t, 0, 1) * total;
  for (let i = 0; i < lens.length; i++) {
    if (run <= lens[i] || i === lens.length - 1) {
      const k = lens[i] ? run / lens[i] : 0;
      return [w[i][0] + (w[i + 1][0] - w[i][0]) * k, w[i][1] + (w[i + 1][1] - w[i][1]) * k];
    }
    run -= lens[i];
  }
  return [w[0][0], w[0][1]];
}

/** How steeply the land may rise from a water's edge (the terrain holds every bank to this). */
export const BANK_SLOPE = 0.35;

/** How high the land can stand at a point, given the water near it: `BANK_SLOPE` up from each shore. */
export function bankCeiling(hole: GolfHoleSpec, x: number, z: number): number {
  const sea = hole.waterLevel ?? -1.35;
  let cap = Infinity;
  for (const w of hole.waterHazards) {
    if (w.kind === "bay") continue;
    const c = Math.cos(-(w.rot ?? 0));
    const sn = Math.sin(-(w.rot ?? 0));
    const lx = (x - w.x) * c - (z - w.z) * sn;
    const lz = (x - w.x) * sn + (z - w.z) * c;
    const out = (Math.hypot(lx / w.rx, lz / w.rz) - 1) * Math.min(w.rx, w.rz);
    cap = Math.min(cap, sea + 1.3 + Math.max(0, out) * BANK_SLOPE);
  }
  return cap;
}

type Knot = { t: number; y: number };

export function designLandform(hole: GolfHoleSpec, theme: CourseThemeId): Landform {
  const rand = rngOf(hole.holeNumber * 977 + theme.charCodeAt(0) * 131 + theme.length * 17);
  const drama = dramaOf(theme);
  const sea = (hole.waterLevel ?? -1.35) + 0;
  const floor = sea + 3.2; // the lowest dry ground
  const length = Math.max(90, hole.distanceM);
  const coastal = !!hole.coastal || String(hole.terrainLayout ?? "").startsWith("coastal") || theme === "pirate-island";
  const links = theme === "old-heath";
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
  const story = hole.arch?.elevationStory;
  if (story === "amphitheater-climb" || real >= 7.5) {
    kind = hole.par === 3 ? "knob" : "uphill";
  } else if (story === "ridge-drop" || real <= -8.5) {
    kind = hole.par === 3 ? "drop" : "downhill";
  } else if (story === "valley-bowl" || (wet.length && wet[0] > 0.2 && wet[0] < 0.82 && Math.abs(real) < 7.5)) {
    kind = "valley";
  } else if (hole.arch?.signatureFeatures.includes("rocky-creek-ravine") && Math.abs(real) < 7) {
    kind = "ravine";
  } else if (links) {
    kind = real > 3.5 ? "uphill" : real < -3.5 ? "downhill" : "links";
  } else if (coastal) {
    kind = hole.par === 3 ? (real > 2 ? "knob" : "drop") : pick<LandformKind>(["clifftop", "downhill", "uphill", "valley"]);
  } else if (hole.par === 3) {
    kind = real > 1.6 ? "knob" : real < -1.6 || wetNearGreen ? "drop" : pick<LandformKind>(["drop", "knob", "ravine", "drop"]);
  } else if (real > 1.6) {
    kind = pick<LandformKind>(["uphill", "valley", "uphill"]);
  } else if (real < -1.6) {
    kind = pick<LandformKind>(["downhill", "downhill", "bowl"]);
  } else {
    kind = pick<LandformKind>(["downhill", "valley", "uphill", "hogback", "bowl", "downhill", "ravine"]);
  }

  // ---- the line of play, as heights at a few points
  // A high tee stands on the lip of its bluff: the ground falls away a few steps in front of it, steeply
  // at first, so the whole hole is seen laid out below.
  const lip = clamp(13 / length, 0.02, 0.09);
  const v = (lo: number, hi: number) => floor + (lo + rand() * (hi - lo)) * drama;
  let knots: Knot[];
  let flankUp = 0; // both sides rise by this (a valley) or fall (negative: a ridge)
  let tilt = 0; // one side up, the other down (a hillside)
  switch (kind) {
    case "drop": {
      const tee = v(26, 38);
      const green = wetNearGreen ? floor + 1.2 : v(2, 7);
      knots = [{ t: 0, y: tee }, { t: lip, y: tee - 0.3 }, { t: 0.3, y: green + (tee - green) * 0.3 }, { t: 0.7, y: green + (tee - green) * 0.07 }, { t: 1, y: green }];
      flankUp = 10 * drama;
      break;
    }
    case "knob": {
      const tee = v(12, 16);
      const green = v(20, 27);
      knots = [{ t: 0, y: tee }, { t: lip, y: tee - 0.3 }, { t: 0.5, y: Math.min(tee, green) - (8 + rand() * 4) * drama }, { t: 0.86, y: green - 1 }, { t: 1, y: green }];
      flankUp = -7 * drama;
      break;
    }
    case "ravine": {
      const tee = v(18, 25);
      const green = tee + (rand() - 0.5) * 8 * drama;
      const at = hole.par === 3 ? 0.5 : 0.56 + rand() * 0.12;
      const lip = hole.par === 3 ? 0.2 : 0.085;
      knots = [{ t: 0, y: tee }, { t: at - lip, y: tee - 1.5 * drama }, { t: at, y: Math.min(tee, green) - (13 + rand() * 5) * drama }, { t: at + lip, y: green - 1 * drama }, { t: 1, y: green }];
      flankUp = 4 * drama;
      tilt = (rand() < 0.5 ? -1 : 1) * 4 * drama;
      break;
    }
    case "downhill": {
      const tee = v(31, 42);
      const green = v(3, 8);
      const d = tee - green;
      knots = [{ t: 0, y: tee }, { t: lip, y: tee - 0.3 }, { t: 0.17, y: green + d * 0.46 }, { t: 0.5, y: green + d * 0.34 }, { t: 0.76, y: green + d * 0.1 }, { t: 1, y: green }];
      flankUp = 13 * drama;
      tilt = (rand() < 0.5 ? -1 : 1) * 6 * drama;
      break;
    }
    case "valley": {
      const tee = v(24, 32);
      const green = real < -1.6 ? v(9, 13) : v(15, 22);
      const low = wet.length ? clamp(wet[0], 0.3, 0.75) : 0.42 + rand() * 0.14;
      knots = [{ t: 0, y: tee }, { t: lip, y: tee - 0.3 }, { t: 0.16, y: floor + 1.5 * drama + (tee - floor) * 0.36 }, { t: low - 0.06, y: floor + 1.5 * drama }, { t: low + 0.06, y: floor + 1.5 * drama }, { t: 0.9, y: green - 1 }, { t: 1, y: green }];
      flankUp = 12 * drama;
      break;
    }
    case "uphill": {
      const tee = v(3, 6);
      const green = v(24, 33);
      const d = green - tee;
      knots = [{ t: 0, y: tee }, { t: 0.3, y: tee + d * 0.22 }, { t: 0.55, y: tee + d * 0.5 }, { t: 0.78, y: tee + d * 0.62 }, { t: 0.93, y: green - 0.8 }, { t: 1, y: green }];
      flankUp = 9 * drama;
      tilt = (rand() < 0.5 ? -1 : 1) * 9 * drama;
      break;
    }
    case "hogback": {
      const tee = v(17, 21);
      const top = v(24, 29);
      const green = v(17, 22);
      knots = [{ t: 0, y: tee }, { t: 0.3, y: top }, { t: 0.7, y: top - 1.5 * drama }, { t: 1, y: green }];
      flankUp = -17 * drama;
      break;
    }
    case "bowl": {
      const tee = v(20, 27);
      const bed = v(2, 4);
      const green = v(7, 11);
      knots = [{ t: 0, y: tee }, { t: lip, y: tee - 0.3 }, { t: 0.15, y: bed + (tee - bed) * 0.4 }, { t: 0.32, y: bed + 1 }, { t: 0.78, y: bed }, { t: 1, y: green }];
      flankUp = 22 * drama;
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
      const tee = v(19, 28);
      const green = v(15, 24);
      knots = [{ t: 0, y: tee }, { t: 0.45 + rand() * 0.15, y: Math.min(tee, green) - (5 + rand() * 5) * drama }, { t: 1, y: green }];
      flankUp = 8 * drama;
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
  // and beside water the land is no higher than its banks can carry it: a tee by a lake stands by
  // the lake, and a fairway that passes a pond comes down to pass it
  const rough = (t: number): number => {
    for (let i = 0; i < knots.length - 1; i++) if (t <= knots[i + 1].t) return knots[i].y + (knots[i + 1].y - knots[i].y) * smooth(knots[i].t, knots[i + 1].t, t);
    return knots[knots.length - 1].y;
  };
  for (let i = 1; i < 24; i++) {
    const t = i / 24;
    if (knots.some((k) => Math.abs(k.t - t) < 0.03)) continue;
    const [x, z] = pointOnLine(hole, t);
    const cap = bankCeiling(hole, x, z) * 0.8;
    if (cap < rough(t)) {
      knots.push({ t, y: cap });
      knots.sort((p, q) => p.t - q.t);
    }
  }
  for (const k of knots) {
    const [x, z] = pointOnLine(hole, k.t);
    k.y = Math.min(k.y, bankCeiling(hole, x, z) * 0.8);
  }
  // A green is one level from edge to edge, and stands no higher than the bank under its lowest
  // edge can carry it: a green by a pond lies by the pond (held to what its middle could stand at,
  // it stood on a shelf with a wall down to the water).
  const green = knots[knots.length - 1];
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    green.y = Math.min(green.y, bankCeiling(hole, hole.greenPos[0] + Math.cos(a) * hole.greenRadius, hole.greenPos[1] + Math.sin(a) * hole.greenRadius) * 0.8);
  }
  // And it begins at its front edge: the land has come to the green's level where the green starts,
  // not at its middle (set level at the height its middle had, a green stood on a shelf above its
  // own approach, the higher the larger it was: two to three metres at 14 m of radius).
  const greenFrom = 1 - Math.min(0.3, (hole.greenRadius * 1.2 + 4) / length);
  knots = knots.filter((k) => k === green || k.t < greenFrom - 0.03);
  green.t = greenFrom;

  // a fairway is walked and played: beyond the tee shot's carry it is never steeper than a hillside one can stand on
  const steepest = hole.par === 3 ? 0.38 : 0.135;
  const carry = hole.par === 3 ? 0 : 0.24;
  // (a stretch that begins within the carry and ends beyond it was held to the tee shot's allowance
  // along its whole length: where that leaves it too steep it is cut at the carry, and the part one
  // walks is held to the fairway's own limit)
  const over = knots.findIndex((k, i) => i + 1 < knots.length && k.t < carry && knots[i + 1].t > carry);
  if (over >= 0) {
    const a = knots[over];
    const b = knots[over + 1];
    if (Math.abs(b.y - a.y) > steepest * (b.t - a.t) * length) {
      const [x, z] = pointOnLine(hole, carry);
      knots.splice(over + 1, 0, { t: carry, y: Math.min(rough(carry), bankCeiling(hole, x, z) * 0.8) });
    }
  }
  // (where two points are too far apart in height the higher one comes down: water and banks are
  // low points and stay, and nothing is ever pushed up past what its banks can carry)
  const most = (a: Knot, b: Knot) => (a.t < carry ? 0.42 : steepest) * (b.t - a.t) * length;
  for (let pass = 0; pass < 8; pass++) {
    for (let i = 0; i < knots.length - 1; i++) {
      const a = knots[i];
      const b = knots[i + 1];
      if (a.y - b.y > most(a, b)) a.y = b.y + most(a, b);
      else if (b.y - a.y > most(a, b)) b.y = a.y + most(a, b);
    }
    for (let i = knots.length - 2; i >= 0; i--) {
      const a = knots[i];
      const b = knots[i + 1];
      if (a.y - b.y > most(a, b)) a.y = b.y + most(a, b);
      else if (b.y - a.y > most(a, b)) b.y = a.y + most(a, b);
    }
  }
  for (const k of knots) k.y = Math.max(k.y, floor - 1.4);
  knots.push({ t: 1, y: green.y });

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
    // (the hillside's lean is for the length of the hole only: behind the tee and beyond the green its two sides meet)
    const lean = tilt * side * smooth(2, 70, beyond) * smooth(0.02, 0.2, t) * (1 - smooth(0.78, 0.98, t));
    return rise + lean;
  };

  const broad = (t: number): number => {
    let sum = 0;
    for (let i = -3; i <= 3; i++) sum += profile(clamp(t + i * 0.05, 0, 1));
    return sum / 7;
  };

  let mean = 0;
  for (let i = 0; i <= 20; i++) mean += profile(i / 20) / 21;

  return { kind, teeY, greenY, profile, broad, mean, flank };
}

/** The hole's land in a line, for the player standing on the tee. */
export function describeLandform(land: Landform): { sv: string; en: string } {
  const fall = Math.round(land.teeY - land.greenY);
  const m = Math.abs(fall);
  // (water and banks can hold a hole lower than its shape meant: say what the land is, not what was meant)
  const meantUp = land.kind === "knob" || land.kind === "uphill";
  const meantDown = land.kind === "drop" || land.kind === "downhill";
  if (meantUp && fall >= 6) return { sv: `Utslag från en höjd — ${m} m ner till green`, en: `A tee high above its green — ${m} m down` };
  if ((meantUp && fall > -4) || (meantDown && fall < 6)) return { sv: "Låg mark vid vattnet — böljande hela vägen", en: "Low ground by the water — rolling all the way" };
  switch (land.kind) {
    case "drop":
      return { sv: `Utslag från en höjd — ${m} m ner till green`, en: `A tee high above its green — ${m} m down` };
    case "knob":
      return { sv: "Green på en kulle på andra sidan sänkan", en: "A green on a knob across the hollow" };
    case "ravine":
      return { sv: "Slå över ravinen", en: "A carry over the ravine" };
    case "downhill":
      return { sv: `Nedför från höjden — ${m} m ner till green`, en: `Down from the bluff — ${m} m to the green` };
    case "valley":
      return { sv: "Ner i dalen och upp på andra sidan", en: "Down into the valley and up the far side" };
    case "uphill":
      return { sv: `Uppför — green ligger ${m} m över tee`, en: `Uphill — the green stands ${m} m above the tee` };
    case "hogback":
      return { sv: "Fairway längs åsens krön — det faller åt båda sidor", en: "Along the top of the ridge — it falls away on both sides" };
    case "bowl":
      return { sv: "Ner i dalgången mellan två höga sidor", en: "Down a valley between two high flanks" };
    case "saddle":
      return { sv: "Över krönet — green ligger på andra sidan", en: "Over the crest — the green lies beyond it" };
    case "clifftop":
      return { sv: "Högt över havet", en: "High above the sea" };
    default:
      return { sv: "Dyner och sänkor — läs marken", en: "Dunes and hollows — read the ground" };
  }
}
