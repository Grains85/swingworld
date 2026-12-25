// The nine holes of the minigolf course: borders, slopes, what stands in the way and what moves.
// Only geometry and rules (see physics.ts for what each part means); how they look is in stage.ts.
import type { Bar, Hole, P } from "./physics";

const TAU = Math.PI * 2;
const rect = (x0: number, x1: number, z0: number, z1: number): P[] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
/** Part of a circle, angle 0 towards the player (+z), growing to the right (+x). */
const arc = (cx: number, cz: number, r: number, from: number, to: number, n: number): P[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = from + ((to - from) * i) / n;
    return [cx + Math.sin(a) * r, cz + Math.cos(a) * r] as P;
  });
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (v: number) => {
  const t = clamp01(v);
  return t * t * (3 - 2 * t);
};
/** A saucer that gathers the ball towards its middle. */
const dish = (x: number, z: number, cx: number, cz: number, r: number, h: number) => h * Math.min(1, ((x - cx) ** 2 + (z - cz) ** 2) / (r * r));

/** A bent pipe with its corners rounded off. */
function bend(path: [number, number, number][]): [number, number, number][] {
  let p = path;
  for (let k = 0; k < 3; k++) {
    const q: [number, number, number][] = [p[0]];
    for (let i = 0; i < p.length - 1; i++) {
      const [a, b] = [p[i], p[i + 1]];
      const mix = (u: number): [number, number, number] => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
      q.push(mix(0.25), mix(0.75));
    }
    q.push(p[p.length - 1]);
    p = q;
  }
  return p;
}

const plain = {
  islands: [] as P[][],
  water: [] as P[][],
  sand: [] as P[][],
  pads: [],
  bumpers: [],
  pipes: [],
  height: () => 0,
  movers: (): Bar[] => [],
  swept: () => false,
  rest: (x: number, z: number): P => [x, z],
};

/** The windmill: four sails turning in front of the archway. */
export const MILL = { z: -6.45, hub: 2.55, sail: 2.45, speed: 0.72 };
export const millAngle = (t: number) => t * MILL.speed;

const windmill: Hole = {
  ...plain,
  id: "windmill",
  name: ["Väderkvarnen", "The Windmill"],
  tip: ["Rulla genom porten när vingarna är ur vägen", "Roll through the arch while the sails are clear"],
  par: 2,
  cup: [0, -12.4],
  outlines: [[[-1.35, 1.2], [1.35, 1.2], [1.35, -9.6], [2.2, -10.8], [2.2, -13.4], [1.4, -14.4], [-1.4, -14.4], [-2.2, -13.4], [-2.2, -10.8], [-1.35, -9.6]]],
  islands: [rect(-1.35, -0.55, -6.7, -8.5), rect(0.55, 1.35, -6.7, -8.5)],
  reach: [0, MILL.z, 1.6],
  movers: (t) => {
    const out: Bar[] = [];
    for (let i = 0; i < 4; i++) {
      let a = (millAngle(t) + (i * TAU) / 4) % TAU;
      if (a > Math.PI) a -= TAU;
      // (0: this sail hangs straight down, across the way)
      const x = Math.abs(a) < 0.5 ? Math.tan(a) * (MILL.hub - 0.12) : 50 + i;
      out.push({ ax: x, az: MILL.z, bx: x, bz: MILL.z, r: 0.17 });
    }
    return out;
  },
  swept: (x, z) => Math.abs(z - MILL.z) < 0.34 && Math.abs(x) < 1.35,
  rest: (x, z) => (Math.abs(z - MILL.z) < 0.34 ? [x, MILL.z + 0.5] : [x, z]),
  route: [[0, 0], [0, -12.4]],
};

const hills: Hole = {
  ...plain,
  id: "hills",
  name: ["Dalahästens backar", "Dala Horse Hills"],
  tip: ["Över kullarna och studsa runt hörnet", "Over the humps and bounce round the corner"],
  par: 2,
  cup: [5.9, -9.75],
  outlines: [[[-1.35, 1.2], [1.35, 1.2], [1.35, -8.3], [7.6, -8.3], [7.6, -11.2], [1.4, -11.2], [-1.35, -8.45]]],
  height: (x, z) => {
    if (z < -2 && z > -7) return 0.11 * (1 - Math.cos(((-2 - z) / 2.5) * TAU));
    return dish(x, z, 5.9, -9.75, 1.5, 0.06) * smooth((x - 3) / 1.2);
  },
  route: [[0, 0], [0.15, -9.3], [5.9, -9.75]],
};

const loop: Hole = {
  ...plain,
  id: "loop",
  name: ["Loopen", "The Loop"],
  tip: ["Träffa pilarna, så går bollen runt loopen", "Hit the arrows and the ball goes round the loop"],
  par: 2,
  cup: [1.5, -13.9],
  outlines: [[[-1.35, 1.2], [1.35, 1.2], [1.35, -10], [2.9, -11.6], [2.9, -15], [1.9, -16.4], [-0.3, -16.4], [-1.35, -15]]],
  islands: [rect(-1.35, -0.42, -5.5, -6.3), rect(0.42, 0.5, -4.5, -6.3), rect(0.5, 1.35, -4.5, -4.62), rect(1.0, 1.35, -4.62, -6.3)],
  pads: [{ x0: -0.95, x1: 0.95, z0: -4.2, z1: -2.9, base: 8.3, keep: 0.12 }],
  loop: { x: 0, z: -6, half: 0.34, radius: 1.2, shift: 0.72, base: 2.3, keep: 0.5 },
  height: (x, z) => (z < -9 ? dish(x, z, 1.5, -13.9, 2.2, 0.09) * smooth((-9 - z) / 2) : 0),
  rest: (x, z) => (x > 0.42 && z > -6.6 && z < -4.5 ? [0.75, -6.8] : z > -4.2 && z < -2.9 && Math.abs(x) < 0.95 ? [x, -2.6] : [x, z]),
  route: [[0, 0], [0, -5.9], [0.72, -6.8], [1.5, -13.9]],
};

const pinball: Hole = {
  ...plain,
  id: "pinball",
  name: ["Flipperspelet", "Pinball"],
  tip: ["Studsa mellan bumprarna – allt kan hända", "Bounce through the bumpers – anything can happen"],
  par: 3,
  cup: [0, -14],
  outlines: [[[-1.35, 1.2], [1.35, 1.2], [1.35, -2.4], [3.3, -4.4], [3.3, -13.2], [1.5, -15.6], [-1.5, -15.6], [-3.3, -13.2], [-3.3, -4.4], [-1.35, -2.4]]],
  bumpers: [
    { x: 0, z: -5.9, r: 0.5, kick: 2.7 },
    { x: -1.75, z: -7.7, r: 0.5, kick: 2.7 },
    { x: 1.75, z: -7.7, r: 0.5, kick: 2.7 },
    { x: 0, z: -9.6, r: 0.5, kick: 2.7 },
    { x: -1.15, z: -12.4, r: 0.2, kick: 0 },
    { x: 1.15, z: -12.4, r: 0.2, kick: 0 },
  ],
  height: (x, z) => dish(x, z, 0, -14, 1.9, 0.07),
  route: [[0, 0], [1.05, -5.9], [0.7, -7.9], [0.95, -9.8], [0, -14]],
};

/** The drawbridge: 0 lies down, 1 stands up. */
export const BRIDGE = { from: -6.1, to: -8.4, half: 0.85, down: 5, move: 0.55, period: 7.4 };
export function bridgeUp(t: number): number {
  const u = ((t % BRIDGE.period) + BRIDGE.period) % BRIDGE.period;
  if (u < BRIDGE.down) return 0;
  if (u < BRIDGE.down + BRIDGE.move) return smooth((u - BRIDGE.down) / BRIDGE.move);
  if (u > BRIDGE.period - BRIDGE.move) return smooth((BRIDGE.period - u) / BRIDGE.move);
  return 1;
}

const castle: Hole = {
  ...plain,
  id: "castle",
  name: ["Riddarborgen", "The Castle"],
  tip: ["Vänta på grönt ljus, sedan över vindbryggan", "Wait for the green light, then over the drawbridge"],
  par: 3,
  cup: [1.5, -14.3],
  outlines: [[[-1.5, 1.2], [1.5, 1.2], [1.5, -10], [3.1, -10], [3.1, -16], [-3.1, -16], [-3.1, -10], [-1.5, -10]]],
  islands: [rect(-1.5, -0.85, -8.5, -10), rect(0.85, 1.5, -8.5, -10)],
  felt: [rect(-1.5, 1.5, 1.2, BRIDGE.from), [[-1.5, BRIDGE.to], [1.5, BRIDGE.to], [1.5, -10], [3.1, -10], [3.1, -16], [-3.1, -16], [-3.1, -10], [-1.5, -10]]],
  water: [rect(-1.5, 1.5, BRIDGE.from, BRIDGE.to)],
  bumpers: [{ x: 0, z: -12.4, r: 0.55, kick: 0 }],
  height: (x, z, t) => (z < BRIDGE.from && z > BRIDGE.to ? (Math.abs(x) < BRIDGE.half && bridgeUp(t) < 0.12 ? 0 : -0.5) : z < -12 ? dish(x, z, 1.5, -14.3, 1.5, 0.05) * smooth((-12 - z) / 0.6) : 0),
  reach: [0, BRIDGE.from, 1],
  movers: (t) => {
    const up = bridgeUp(t) >= 0.12;
    return [{ ax: up ? -BRIDGE.half : 60, az: BRIDGE.from + 0.02, bx: up ? BRIDGE.half : 61, bz: BRIDGE.from + 0.02, r: 0.07 }];
  },
  rest: (x, z) => (z < BRIDGE.from + 0.3 && z > BRIDGE.to - 0.1 ? [x, z > (BRIDGE.from + BRIDGE.to) / 2 ? BRIDGE.from + 0.45 : BRIDGE.to - 0.3] : [x, z]),
  swept: (_x, z) => z < BRIDGE.from && z > BRIDGE.to,
  route: [[0, 0], [0, -10.6], [1.5, -14.3]],
};

/** The buoy that swings in front of the middle pipe. */
export const buoyX = (t: number) => 0.75 * Math.sin(t * 1.5);

const lighthouse: Hole = {
  ...plain,
  id: "lighthouse",
  name: ["Fyren", "The Lighthouse"],
  tip: ["Tre rör under vattnet – det i mitten går rakt på hålet", "Three pipes across the water – the middle one leads straight to the cup"],
  par: 3,
  cup: [0, -16.4],
  outlines: [rect(-2.2, 2.2, 1.2, -7.2), [[-2.6, -11.6], [2.6, -11.6], [2.6, -16.8], [1.4, -18.2], [-1.4, -18.2], [-2.6, -16.8]]],
  bumpers: [
    { x: -0.95, z: -3.7, r: 0.34, kick: 0 },
    { x: 1.05, z: -4.5, r: 0.34, kick: 0 },
  ],
  sand: [arc(1.75, -14.4, 0.72, 0, TAU * 0.96, 23)],
  pipes: [
    { x: -1.45, z: -7.05, r: 0.4, dir: [0.1, -1], base: 1.5, keep: 0.28, path: bend([[-1.45, 0, -7.05], [-1.45, 0.02, -7.6], [-2.6, 0.5, -8.9], [-2.6, 0.5, -10.3], [-1.8, 0.02, -11.3], [-1.75, 0, -11.95]]) },
    { x: 0, z: -7.05, r: 0.4, dir: [0, -1], base: 2.35, keep: 0.12, path: bend([[0, 0, -7.05], [0, 0.02, -7.6], [0, 0.75, -8.8], [0, 0.75, -10.2], [0, 0.02, -11.3], [0, 0, -11.95]]) },
    { x: 1.45, z: -7.05, r: 0.4, dir: [0, -1], base: 1.6, keep: 0.28, path: bend([[1.45, 0, -7.05], [1.45, 0.02, -7.6], [2.6, 0.5, -8.9], [2.6, 0.5, -10.3], [1.8, 0.02, -11.3], [1.75, 0, -11.95]]) },
  ],
  height: (x, z) => (z < -12 ? dish(x, z, 0, -16.4, 2, 0.06) * smooth((-12 - z) / 1.2) : 0),
  reach: [0, -6.2, 1],
  movers: (t) => [{ ax: buoyX(t), az: -6.2, bx: buoyX(t), bz: -6.2, r: 0.2 }],
  swept: (x, z) => Math.abs(z + 6.2) < 0.34 && Math.abs(x) < 1.1,
  rest: (x, z) => (Math.abs(z + 6.2) < 0.34 && Math.abs(x) < 1.1 ? [x, -5.75] : [x, z]),
  route: [[0, 0], [0, -7.1], [0, -12], [0, -16.4]],
};

export const VOLCANO = { x: 0, z: -11.4, foot: 3.3, rim: 0.85, high: 0.85, crater: 0.26 };

const volcano: Hole = {
  ...plain,
  id: "volcano",
  name: ["Vulkanen", "The Volcano"],
  tip: ["Ta i! Bollen ska ända upp i kratern", "Give it some! The ball has to reach the crater"],
  par: 3,
  cup: [VOLCANO.x, VOLCANO.z],
  outlines: [[[-1.35, 1.2], [1.35, 1.2], ...arc(0, VOLCANO.z, 4.3, 0.32, TAU - 0.32, 28)]],
  height: (x, z) => {
    const d = Math.hypot(x - VOLCANO.x, z - VOLCANO.z);
    if (d >= VOLCANO.foot) return 0;
    if (d <= VOLCANO.rim) return VOLCANO.high - VOLCANO.crater * (1 - smooth(d / VOLCANO.rim));
    return VOLCANO.high * smooth(1 - (d - VOLCANO.rim) / (VOLCANO.foot - VOLCANO.rim));
  },
  route: [[0, 0], [VOLCANO.x, VOLCANO.z]],
};

export const CAROUSEL = { x: 0, z: -8.6, inner: 0.6, outer: 2.95, speed: 0.62, arms: 4 };
export const carouselAngle = (t: number) => t * CAROUSEL.speed;

const carousel: Hole = {
  ...plain,
  id: "carousel",
  name: ["Karusellen", "The Carousel"],
  tip: ["Hästarna knuffar bollen – välj rätt ögonblick", "The horses push the ball – pick your moment"],
  par: 3,
  cup: [0, -15.9],
  outlines: [[[-1.35, 1.2], [1.35, 1.2], ...arc(0, CAROUSEL.z, 3.9, 0.353, Math.PI - 0.353, 14), [1.35, -17.2], [-1.35, -17.2], ...arc(0, CAROUSEL.z, 3.9, Math.PI + 0.353, TAU - 0.353, 14)]],
  bumpers: [{ x: 0, z: CAROUSEL.z, r: 0.6, kick: 0 }],
  height: (x, z) => (z < -13 ? dish(x, z, 0, -15.9, 1.35, 0.05) * smooth((-13 - z) / 0.8) : 0),
  reach: [0, CAROUSEL.z, 3.1],
  movers: (t) =>
    Array.from({ length: CAROUSEL.arms }, (_, i) => {
      const a = carouselAngle(t) + (i * TAU) / CAROUSEL.arms;
      return { ax: Math.sin(a) * CAROUSEL.inner, az: CAROUSEL.z + Math.cos(a) * CAROUSEL.inner, bx: Math.sin(a) * CAROUSEL.outer, bz: CAROUSEL.z + Math.cos(a) * CAROUSEL.outer, r: 0.1 };
    }),
  swept: (x, z) => Math.hypot(x, z - CAROUSEL.z) < CAROUSEL.outer + 0.24,
  rest: (x, z) => {
    const d = Math.hypot(x, z - CAROUSEL.z);
    if (d >= CAROUSEL.outer + 0.24) return [x, z];
    const k = (CAROUSEL.outer + 0.4) / Math.max(0.01, d);
    return d < 0.01 ? [0, CAROUSEL.z + CAROUSEL.outer + 0.4] : [x * k, CAROUSEL.z + (z - CAROUSEL.z) * k];
  },
  route: [[0, 0], [0, -5.2], [1.6, -6.4], [1.75, -10.6], [0, -12.4], [0, -15.9]],
};

export const JUMP = { from: -3.9, lip: -5.9, land: -8.3, high: 0.6 };

const jump: Hole = {
  ...plain,
  id: "jump",
  name: ["Språnget", "The Big Leap"],
  tip: ["Full fart uppför rampen och flyg över ån", "Full speed up the ramp and fly across the river"],
  par: 3,
  cup: [0, -13.6],
  outlines: [[[-1.35, 1.2], [1.35, 1.2], [1.35, -8.3], [2.9, -9.6], [2.9, -15.2], [1.5, -16.8], [-1.5, -16.8], [-2.9, -15.2], [-2.9, -9.6], [-1.35, -8.3]]],
  felt: [rect(-1.35, 1.35, 1.2, JUMP.lip), [[-1.35, JUMP.land], [1.35, JUMP.land], [2.9, -9.6], [2.9, -15.2], [1.5, -16.8], [-1.5, -16.8], [-2.9, -15.2], [-2.9, -9.6]]],
  water: [rect(-1.35, 1.35, JUMP.lip, JUMP.land)],
  height: (x, z) => {
    if (z > JUMP.from) return 0;
    if (z >= JUMP.lip) return JUMP.high * ((JUMP.from - z) / (JUMP.from - JUMP.lip)) ** 1.6;
    if (z > JUMP.land) return -0.5;
    return dish(x, z, 0, -13.6, 3, 0.22) * smooth((JUMP.land - z) / 2.4);
  },
  rest: (x, z) => (z < JUMP.from && z > JUMP.lip - 0.1 ? [x, JUMP.from + 0.3] : [x, z]),
  route: [[0, 0], [0, -13.6]],
};

export const HOLES: readonly Hole[] = [windmill, hills, loop, pinball, castle, lighthouse, volcano, carousel, jump];
