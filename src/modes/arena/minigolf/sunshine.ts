// The second nine: Swingworld Sunshine Park (designed by gpt-6.3-astra). Geometry, rules and what the
// renderer needs to know about each hole's looks (sunshineStage.ts draws it). Pure: no three.js.
import { BALL_R, inside, insideAny } from "./physics";
import type { Bar, Bumper, Hole, Loop, P, Pad } from "./physics";

export type CourseId = "classic" | "sunshine";

export type Motion =
  | { kind: "gate"; period: number; closed: number }
  | { kind: "oscillate"; period: number; offset: P }
  | { kind: "rotate"; period: number; pivot: P }
  | { kind: "swing"; period: number; pivot: P; angle: number };

export type IslandStyle = "strawberry" | "footing" | "control" | "fin" | "claw" | "egg" | "shield";
export type BumperStyle = "cherry" | "blueberry" | "licorice";
export type MoverDesign = { style: "sails" | "ferry"; polygon: readonly P[]; motion: Motion };
export type LandmarkKind = "chef" | "dala" | "bee" | "jelly" | "puffin" | "baker" | "bunny" | "otter" | "dragon";

export type SunLook = {
  felt: number;
  wall: number;
  accent: number;
  other: number;
  landmark: { kind: LandmarkKind; at: P; radius: number; facing: number };
  /** in the order of hole.islands */
  islands: readonly IslandStyle[];
  /** in the order of hole.bumpers */
  bumpers: readonly BumperStyle[];
  movers: readonly MoverDesign[];
};

type Design = {
  id: string;
  name: readonly [string, string];
  tip: readonly [string, string];
  par: number;
  cup: P;
  outline: readonly P[];
  islands?: readonly (readonly [IslandStyle, readonly P[]])[];
  bumpers?: readonly (Bumper & { style: BumperStyle })[];
  movers?: readonly MoverDesign[];
  slopes?: readonly { type: "hump" | "ramp" | "dish"; height: number; polygon: readonly P[] }[];
  water?: readonly (readonly P[])[];
  sand?: readonly (readonly P[])[];
  pads?: readonly Pad[];
  pipes?: readonly { entry: P; radius: number; exit: P; dir: P; base: number; keep: number }[];
  loop?: Loop;
  route: readonly P[];
  colors: readonly [number, number, number, number];
  landmark: SunLook["landmark"];
};

const rect = (x0: number, x1: number, z0: number, z1: number): P[] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];

const DESIGN: readonly Design[] = [
  {
    id: "sun-strawberry-sail",
    name: ["Jordgubbsseglet", "Strawberry Sail"],
    tip: ["Rulla runt den stora jordgubben", "Steer round the giant strawberry"],
    par: 2,
    cup: [0, -9.3],
    outline: [[-1.6, 1.2], [1.6, 1.2], [3.5, -7], [2.5, -10], [-1, -11], [-3.5, -8]],
    islands: [["strawberry", [[-0.8, -4.3], [0.7, -4.3], [1.1, -5.2], [0.6, -6.1], [0, -6.6], [-0.8, -6.1], [-1.1, -5.2]]]],
    route: [[0, 0], [-1.8, -5.5], [-1.5, -7.5], [0, -9.3]],
    colors: [0x32c957, 0xe72d48, 0xffcc16, 0x853dd3],
    landmark: { kind: "chef", at: [3.5, -11.6], radius: 1.6, facing: -160 },
  },
  {
    id: "sun-dala-dunes",
    name: ["Dalahästbacken", "Dala Dunes"],
    tip: ["Följ spåret till vänster eller över kullen", "Follow the left trail or crest the hill"],
    par: 2,
    cup: [4.2, -10],
    outline: [[-2, 1.2], [2, 1.2], [2, -5], [5.4, -6.5], [6, -8], [6, -11], [4.5, -12], [1, -12], [-1, -10], [-2, -7]],
    slopes: [{ type: "hump", height: 0.3, polygon: rect(-0.2, 2.8, -5.8, -8.4) }],
    route: [[0, 0], [-1, -6.5], [-0.5, -9], [2, -10], [4.2, -10]],
    colors: [0x49c63d, 0x1758cd, 0xef3927, 0xffb414],
    landmark: { kind: "dala", at: [-4.2, -8.6], radius: 1.7, facing: 170 },
  },
  {
    id: "sun-honeycomb-harbour",
    name: ["Honungshamnen", "Honeycomb Harbour"],
    tip: ["Sikta lite höger i honungsrännan, eller gå vänster", "Aim just right up the honey channel, or go left"],
    par: 2,
    cup: [1.15, -11.6],
    outline: [[-1.65, 1.2], [1.65, 1.2], [1.65, -4.2], [5, -4.2], [5, -8.7], [2.65, -8.7], [2.65, -12.1], [1.75, -13], [-0.65, -13], [-1.55, -12.1], [-1.55, -8.7], [-5, -8.7], [-5, -4.2], [-1.65, -4.2]],
    sand: [
      [[-0.85, -5.3], [0.12, -5.3], [0.32, -7.5], [-0.85, -7.5], [-1.15, -6.4]],
      [[0.94, -5.3], [2.45, -5.3], [2.85, -6.4], [2.45, -7.5], [1.14, -7.5]],
    ],
    route: [[0, 0], [-0.35, -4.8], [-2.15, -6.4], [-2.4, -8.1], [-0.55, -8.1], [1.15, -11.6]],
    colors: [0x17b982, 0xf27516, 0xffce00, 0xdb8a19],
    landmark: { kind: "bee", at: [6.4, -12.2], radius: 1.5, facing: -160 },
  },
  {
    id: "sun-jelly-jackpot",
    name: ["Geléjackpotten", "Jelly Jackpot"],
    tip: ["Ta yttervägen eller sicksacka mellan trummorna", "Take the outside lane or slalom the drums"],
    par: 3,
    cup: [-3.6, -12.4],
    outline: [[-1.8, 1.2], [1.8, 1.2], [2.5, -4], [1, -7], [-1.5, -9], [-1, -12], [-2, -14], [-5.5, -14], [-6, -11], [-5, -7], [-2.5, -5], [-2.5, -2]],
    bumpers: [
      { style: "cherry", x: -0.15, z: -5.2, r: 0.48, kick: 2.4 },
      { style: "blueberry", x: -3.25, z: -8, r: 0.45, kick: 1.8 },
      { style: "licorice", x: -1.95, z: -10.6, r: 0.3, kick: 0 },
    ],
    route: [[0, 0], [-1.5, -4], [-2.4, -5.9], [-3.9, -7.1], [-4.4, -8.4], [-4.6, -10.1], [-3.6, -12.4]],
    colors: [0x14b9ae, 0x732ad6, 0xff337c, 0xffac12],
    landmark: { kind: "jelly", at: [3.4, -11.0], radius: 1.7, facing: -170 },
  },
  {
    id: "sun-puffin-post",
    name: ["Lunnefågelposten", "Puffin Post"],
    tip: ["Sikta höger in i poströret, eller följ kajen", "Aim right for the post tube, or follow the quay"],
    par: 3,
    cup: [1.8, -13.5],
    outline: [[-1.8, 1.2], [1.8, 1.2], [1.8, -2], [3.5, -2], [3.5, -4.8], [-2.8, -4.8], [-2.8, -11.2], [3.5, -11.2], [3.5, -15], [-5, -15], [-6, -14], [-6, -3.5], [-4.5, -2], [-1.8, -2]],
    water: [rect(-5.6, -4.75, -6.2, -9.8)],
    sand: [rect(-1.3, 0.3, -11.7, -12.5)],
    pipes: [{ entry: [1.65, -3.8], radius: 0.33, exit: [-2, -13.5], dir: [1, 0], base: 0.85, keep: 0.42 }],
    route: [[0, 0], [-1.2, -3], [-4.1, -3.6], [-3.8, -5.5], [-3.8, -10.3], [-4, -13.5], [-2.8, -14.25], [-1.2, -14.25], [1.8, -13.5]],
    colors: [0x3bcb50, 0xfa5136, 0xff9215, 0x008fe9],
    landmark: { kind: "puffin", at: [-7.6, -8.6], radius: 1.25, facing: 150 },
  },
  {
    id: "sun-cinnamon-mill",
    name: ["Kanelkvarnen", "Cinnamon Mill"],
    tip: ["Rulla in när kvarnen ler, eller gå höger om den", "Roll through while the mill smiles, or pass on the right"],
    par: 3,
    cup: [-0.7, -13.3],
    outline: [[-2.8, 1.2], [2.8, 1.2], [4, -3], [3, -5], [2.4, -6], [3.4, -9], [4, -12], [2, -15], [-2, -15], [-4, -12], [-3, -9], [-2.4, -6], [-4, -3]],
    islands: [
      ["footing", rect(-2.1, -0.65, -6.2, -7.8)],
      ["footing", rect(0.65, 1.2, -6.2, -7.8)],
    ],
    movers: [{ style: "sails", polygon: rect(-0.65, 0.65, -6.7, -6.95), motion: { kind: "gate", period: 7, closed: 2.5 } }],
    sand: [[[-2.8, -10], [-1.6, -9.5], [-1.5, -11.5], [-2.6, -12]]],
    route: [[0, 0], [1.7, -4.5], [1.9, -6.7], [2, -8.4], [1.2, -11], [-0.7, -13.3]],
    colors: [0x46c93b, 0xa94d18, 0xff352b, 0xf7ae23],
    landmark: { kind: "baker", at: [-5.6, -9.2], radius: 1.25, facing: 150 },
  },
  {
    id: "sun-rocket-ribbon",
    name: ["Raketslingan", "Rocket Ribbon"],
    tip: ["Träffa pilarna till loopen, eller åk runt till vänster", "Hit the pad into the loop, or orbit on the left"],
    par: 3,
    cup: [2.52, -15],
    outline: [[-1.8, 1.2], [2.2, 1.2], [3.4, -3.5], [4.4, -4.5], [4.4, -9.5], [3.8, -10.5], [3.8, -16.5], [0.8, -16.5], [0.8, -13.5], [-3.8, -13.5], [-6, -11.3], [-6, -5.8], [-4.5, -4.3], [-2.5, -4.3], [-2.5, -2]],
    islands: [
      ["control", [[-2.5, -5.4], [1.1, -5.4], [1.1, -10.9], [-1.8, -10.9], [-3.1, -9.6], [-3.1, -6.5]]],
      ["fin", rect(2.5, 3.9, -5.5, -6.2)],
    ],
    sand: [[[3.15, -8.5], [4, -8.5], [4, -9.3], [3.15, -10.1]]],
    pads: [{ x0: 1.46, x1: 2.14, z0: -5, z1: -4.1, base: 7.25, keep: 0.22 }],
    loop: { x: 1.8, z: -7.6, half: 0.32, radius: 1.2, shift: 0.72, base: 1.55, keep: 0.43 },
    route: [[0, 0], [-1.7, -3.5], [-1.9, -4.8], [-3.5, -5.1], [-4.5, -6.5], [-4.5, -10], [-3.2, -12.1], [0, -12.2], [2.3, -12.3], [2.52, -15]],
    colors: [0x19c6a0, 0x243cdb, 0xff7015, 0xf8c121],
    landmark: { kind: "bunny", at: [-7.6, -6.2], radius: 1.2, facing: 150 },
  },
  {
    id: "sun-otter-canal",
    name: ["Utterkanalen", "Otter Canal"],
    tip: ["Följ stigen till vänster, eller passera färjan", "Take the left towpath, or time the ferry"],
    par: 3,
    cup: [5.1, -15.5],
    outline: [[-1.8, 1.2], [1.8, 1.2], [1.8, -3.8], [4.9, -3.8], [4.9, -10.5], [6.9, -10.5], [6.9, -17], [3.2, -17], [3.2, -13.5], [0.3, -13.5], [0.3, -7], [-1.8, -7]],
    movers: [{ style: "ferry", polygon: rect(1.55, 2.85, -8.3, -8.6), motion: { kind: "oscillate", period: 8, offset: [1.4, 0] } }],
    water: [rect(2.95, 4.4, -5, -7.6), rect(2.95, 4.4, -9.3, -10.1)],
    sand: [rect(4.8, 5.9, -11.4, -12.5)],
    route: [[0, 0], [0.3, -4.8], [0.95, -6.3], [0.95, -9.7], [1.2, -11.7], [3.9, -12.5], [4.1, -14.2], [5.1, -15.5]],
    colors: [0x51ca35, 0xe83438, 0xff9514, 0x007fe6],
    landmark: { kind: "otter", at: [8.9, -6.4], radius: 1.35, facing: -150 },
  },
  {
    id: "sun-dragon-falls",
    name: ["Drakfallet", "Dragon Falls"],
    tip: ["Hoppa över fallet, eller följ de gyllene spåren", "Leap the falls, or follow the golden footprints"],
    par: 3,
    cup: [4.35, -16.5],
    outline: [[-1.6, 1.2], [1.6, 1.2], [1.6, -3.4], [3, -4.5], [3, -10.5], [2.5, -11.2], [2.5, -12.2], [5.1, -12.2], [6, -13.1], [6, -17.1], [5.1, -18], [2.1, -18], [1.2, -17.1], [1.2, -15.1], [-1.6, -15.1], [-1.6, -12.9], [-4.8, -12.9], [-6.5, -11.2], [-6.5, -4.7], [-4.8, -3.2], [-1.6, -3.2]],
    islands: [
      ["claw", [[-3.5, -5.1], [-1.7, -5.1], [-1.7, -7.5], [-2.9, -7.5], [-3.5, -6.6]]],
      ["egg", rect(-3.4, -1.8, -9.8, -10.8)],
      ["shield", [[2.75, -14.5], [3.35, -14.5], [3.65, -14.8], [3.65, -15.25], [3.35, -15.55], [2.75, -15.55], [2.45, -15.25], [2.45, -14.8]]],
    ],
    slopes: [{ type: "ramp", height: 0.65, polygon: rect(-1.1, 1.1, -5, -8) }],
    water: [rect(-3.8, 2.4, -8, -9.5)],
    sand: [[[1.1, -9.9], [2.3, -9.9], [1.7, -10.8], [1.1, -10.8]]],
    route: [[0, 0], [-0.9, -3.9], [-3.9, -4.3], [-5, -5.5], [-5, -9.5], [-4.5, -11.5], [-3.2, -11.9], [-0.6, -11.9], [0.4, -13.35], [4.65, -13.45], [4.35, -16.5]],
    colors: [0x26c852, 0x7633cc, 0xffb900, 0x009eeb],
    landmark: { kind: "dragon", at: [7.6, -14.2], radius: 2.1, facing: -155 },
  },
];

/** A mover's corners at a time; null while a gate stands open. */
function cornersAt(o: MoverDesign, t: number): P[] | null {
  const m = o.motion;
  const u = (((t % m.period) + m.period) % m.period) / m.period;
  const tri = 1 - Math.abs(2 * u - 1);
  const sm = tri * tri * (3 - 2 * tri);
  if (m.kind === "gate") return u * m.period < m.closed ? [...o.polygon] : null;
  if (m.kind === "oscillate") return o.polygon.map(([x, z]): P => [x + m.offset[0] * sm, z + m.offset[1] * sm]);
  const a = m.kind === "rotate" ? 2 * Math.PI * u : ((m.angle * Math.PI) / 180) * sm;
  const [cx, cz] = m.pivot;
  return o.polygon.map(([x, z]): P => [cx + (x - cx) * Math.cos(a) - (z - cz) * Math.sin(a), cz + (x - cx) * Math.sin(a) + (z - cz) * Math.cos(a)]);
}

/** Cinnamon Mill: one rotating wheel, in front of the arch and facing the tee. */
export const SUN_MILL = {
  hub: 1.75,
  z: -6.0,
  depth: 0.18,
  /** Sail outline: across the sail, and down from the hub. */
  profile: [[-0.24, 0.12], [0.24, 0.12], [0.44, 1.48], [0.27, 1.72], [-0.27, 1.72], [-0.44, 1.48]] as readonly P[],
};

function sailOutline(a: number): P[] {
  return SUN_MILL.profile.map(([x, r]): P => [x * Math.cos(a) + r * Math.sin(a), SUN_MILL.hub + x * Math.sin(a) - r * Math.cos(a)]);
}

/** Where a sail is low enough to meet the ball: its left and right ends, or null. */
function sailLow(a: number): [number, number] | null {
  const poly = sailOutline(a);
  const limit = 2 * BALL_R;
  const xs: number[] = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    if (p[1] <= limit) xs.push(p[0]);
    if ((p[1] <= limit) !== (q[1] <= limit)) {
      const k = (limit - p[1]) / (q[1] - p[1]);
      xs.push(p[0] + k * (q[0] - p[0]));
    }
  }
  return xs.length ? [Math.min(...xs), Math.max(...xs)] : null;
}

const SAIL_ENTRY = (() => {
  let lo = 0;
  let hi = Math.PI / 3;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (sailLow(mid)) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
})();

/** Angle of the first sail at time t; 0 is straight down across the opening.
 * The wheel turns continuously, crossing the opening for the designed closed time. */
export function sunshineMillAngle(m: { period: number; closed: number }, t: number): number {
  const quarter = Math.PI / 2;
  const cycle = Math.floor(t / m.period);
  const u = t - cycle * m.period;
  const e = SAIL_ENTRY;
  const open = m.period - m.closed;
  const d1 = 2 * e;
  const d2 = quarter - d1;
  const v = 0.8 * Math.min(d1 / m.closed, d2 / open);
  const first = u < m.closed;
  const dur = first ? m.closed : open;
  const from = first ? -e : e;
  const to = first ? e : quarter - e;
  const k = first ? u / dur : (u - m.closed) / dur;
  const k2 = k * k;
  const k3 = k2 * k;
  const a =
    (2 * k3 - 3 * k2 + 1) * from +
    (k3 - 2 * k2 + k) * v * dur +
    (-2 * k3 + 3 * k2) * to +
    (k3 - k2) * v * dur;
  return cycle * quarter + a;
}

export function sunshineSails(m: { period: number; closed: number }, t: number): Bar[] {
  const out: Bar[] = [];
  const a = sunshineMillAngle(m, t);
  for (let i = 0; i < 4; i++) {
    const low = sailLow(a + (i * Math.PI) / 2);
    if (!low) {
      out.push({ ax: 100 + i, az: 100, bx: 100 + i, bz: 100, r: 0.04 });
      continue;
    }
    const [l0, r0] = low;
    // The masonry beside the opening already stops the ball.
    const l = Math.max(-0.65, l0);
    const r = Math.min(0.65, r0);
    const half = SUN_MILL.depth / 2;
    const thick = Math.min(half, Math.max(0.01, (r - l) / 2));
    out.push({ ax: l + thick, az: SUN_MILL.z, bx: r - thick, bz: SUN_MILL.z, r: thick });
  }
  return out;
}

function build(d: Design): Hole {
  const outlines = [d.outline];
  const islands = (d.islands ?? []).map((i) => i[1]);
  const water = d.water ?? [];
  const movers = d.movers ?? [];
  const height = (x: number, z: number): number => {
    if (insideAny(water, x, z)) return -0.5;
    for (const s of d.slopes ?? []) {
      if (!inside(s.polygon, x, z)) continue;
      const xs = s.polygon.map((p) => p[0]);
      const zs = s.polygon.map((p) => p[1]);
      const x0 = Math.min(...xs);
      const zn = Math.max(...zs);
      const u = (x - x0) / (Math.max(...xs) - x0);
      const v = (zn - z) / (zn - Math.min(...zs));
      if (s.type === "ramp") return s.height * v * v * Math.cos(Math.PI * (u - 0.5)) ** 2;
      const k = Math.sin(Math.PI * u) ** 2 * Math.sin(Math.PI * v) ** 2;
      return (s.type === "dish" ? -s.height : s.height) * k;
    }
    return 0;
  };
  const swept = (x: number, z: number): boolean =>
    movers.some((o) => {
      if (o.style === "sails") return Math.abs(x) <= 0.65 && Math.abs(z - SUN_MILL.z) <= SUN_MILL.depth / 2 + BALL_R;
      for (let i = 0; i < 12; i++) {
        const c = cornersAt(o, (i * o.motion.period) / 12);
        if (c && inside(c, x, z)) return true;
      }
      return false;
    });
  const rest = (x: number, z: number): P => {
    if (!swept(x, z)) return [x, z];
    for (let r = 0.2; r < 3; r += 0.2) {
      for (const [dx, dz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
        const qx = x + dx * r;
        const qz = z + dz * r;
        if (insideAny(outlines, qx, qz) && !swept(qx, qz) && !insideAny(water, qx, qz) && !insideAny(islands, qx, qz)) return [qx, qz];
      }
    }
    return [x, z];
  };
  let reach: [number, number, number] | undefined;
  if (movers.length) {
    const all: P[] = [];
    for (const o of movers) for (let i = 0; i < 24; i++) all.push(...(cornersAt(o, (i * o.motion.period) / 24) ?? o.polygon));
    if (movers.some((o) => o.style === "sails")) all.push([-0.65, SUN_MILL.z + 0.2], [0.65, SUN_MILL.z + 0.2]);
    const xs = all.map((p) => p[0]);
    const zs = all.map((p) => p[1]);
    const [a, b, c, e] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    reach = [(a + b) / 2, (c + e) / 2, Math.hypot(b - a, e - c) / 2 + 0.6];
  }
  return {
    id: d.id,
    name: d.name,
    tip: d.tip,
    par: d.par,
    cup: d.cup,
    outlines,
    islands,
    water,
    sand: d.sand ?? [],
    pads: d.pads ?? [],
    bumpers: (d.bumpers ?? []).map(({ x, z, r, kick }) => ({ x, z, r, kick })),
    pipes: (d.pipes ?? []).map((p) => ({
      x: p.entry[0],
      z: p.entry[1],
      r: p.radius,
      dir: p.dir,
      base: p.base,
      keep: p.keep,
      path: [
        [p.entry[0], 0, p.entry[1]],
        [p.entry[0], 0.65, p.entry[1] - 0.5],
        [p.exit[0], 0.65, p.exit[1] + 0.5],
        [p.exit[0], 0, p.exit[1]],
      ] as [number, number, number][],
    })),
    loop: d.loop,
    height,
    movers: (t) => {
      const out: Bar[] = [];
      for (const o of movers) {
        if (o.style === "sails" && o.motion.kind === "gate") {
          out.push(...sunshineSails(o.motion, t));
          continue;
        }
        const c = cornersAt(o, t);
        for (let i = 0; i < o.polygon.length; i++) {
          // (an open gate's bars are parked far away: always as many of them)
          if (!c) out.push({ ax: 100 + i, az: 100, bx: 100 + i, bz: 100, r: 0.04 });
          else {
            const a = c[i];
            const b = c[(i + 1) % c.length];
            out.push({ ax: a[0], az: a[1], bx: b[0], bz: b[1], r: 0.04 });
          }
        }
      }
      return out;
    },
    reach,
    swept,
    rest,
    route: d.route,
  };
}

export const SUNSHINE_HOLES: readonly Hole[] = DESIGN.map(build);

export const SUNSHINE_LOOKS: Readonly<Record<string, SunLook>> = Object.fromEntries(
  DESIGN.map((d): [string, SunLook] => [
    d.id,
    {
      felt: d.colors[0],
      wall: d.colors[1],
      accent: d.colors[2],
      other: d.colors[3],
      landmark: d.landmark,
      islands: (d.islands ?? []).map((i) => i[0]),
      bumpers: (d.bumpers ?? []).map((b) => b.style),
      movers: d.movers ?? [],
    },
  ]),
);
