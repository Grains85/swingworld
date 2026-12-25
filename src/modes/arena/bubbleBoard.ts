// Bubble Shooter's rules, with nothing drawn: the hexagonal grid of bubbles hanging from the ceiling,
// the levels, the path a shot bubble takes (off the side walls, up to where it sticks), what pops
// and what falls. Everything is in board space: x across (0 in the middle), d down from the ceiling,
// one bubble across is 1.

/** Bubbles across an even row (odd rows hold one fewer, half a bubble in). */
export const COLS = 13;
/** Rows a bubble can stick in; a shot that would land lower fizzles. */
export const MAX_ROWS = 12;
export const ROW_H = Math.sqrt(3) / 2;
export const RADIUS = 0.5;
/** How far below the ceiling the launcher sits. */
export const LAUNCH_D = 11.8;
/** Steepest aim to either side, from straight up (radians). */
export const MAX_AIM = 1.2;
export const COLOR_COUNT = 6;
export const EMPTY = -1;
/** Two bubbles touch when their centres are this close (a little under 1: a shot can slip through a gap). */
const HIT_DIST = 0.9;

export type Cells = Int8Array;
export type CellRef = { r: number; c: number };
export type Point = { x: number; d: number };

export function rowLen(r: number): number {
  return COLS - (r & 1);
}

export function cellIndex(r: number, c: number): number {
  return r * COLS + c;
}

export function inGrid(r: number, c: number): boolean {
  return r >= 0 && r < MAX_ROWS && c >= 0 && c < rowLen(r);
}

export function cellX(r: number, c: number): number {
  return c + 0.5 + (r & 1) * 0.5 - COLS / 2;
}

export function cellD(r: number): number {
  return RADIUS + r * ROW_H;
}

export function emptyCells(): Cells {
  return new Int8Array(MAX_ROWS * COLS).fill(EMPTY);
}

const EVEN_NEIGHBOURS = [
  [0, -1],
  [0, 1],
  [-1, -1],
  [-1, 0],
  [1, -1],
  [1, 0],
] as const;
const ODD_NEIGHBOURS = [
  [0, -1],
  [0, 1],
  [-1, 0],
  [-1, 1],
  [1, 0],
  [1, 1],
] as const;

export function neighbours(r: number, c: number): CellRef[] {
  const out: CellRef[] = [];
  for (const [dr, dc] of r & 1 ? ODD_NEIGHBOURS : EVEN_NEIGHBOURS) {
    if (inGrid(r + dr, c + dc)) out.push({ r: r + dr, c: c + dc });
  }
  return out;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function countBubbles(cells: Cells): number {
  let n = 0;
  for (let i = 0; i < cells.length; i++) if (cells[i] !== EMPTY) n++;
  return n;
}

/** How many bubbles of each colour hang on the board. */
export function colourCounts(cells: Cells): number[] {
  const out = new Array<number>(COLOR_COUNT).fill(0);
  for (let i = 0; i < cells.length; i++) if (cells[i] !== EMPTY) out[cells[i]]++;
  return out;
}

// ---------------------------------------------------------------------------------------------
// Levels

export type LevelSpec = {
  level: number;
  cells: Cells;
  colours: number;
  /** Shots the level is played with (the Barn profile gets more). */
  shots: number;
  shape: string;
};

type Mask = (r: number, c: number, x: number, rows: number) => boolean;

// The silhouettes a level hangs in, in turn. All are the same on both sides of the middle.
const SHAPES: { name: string; mask: Mask }[] = [
  { name: "block", mask: () => true },
  // stalactites: three teeth hang two rows lower than the rest
  { name: "teeth", mask: (r, _c, x, rows) => r < rows - 2 || Math.abs(Math.abs(x) - 4.2) < 1.3 || Math.abs(x) < 1.3 },
  // a wedge: wide at the ceiling, a point at the bottom
  { name: "wedge", mask: (r, _c, x, rows) => Math.abs(x) <= 6.6 - (r * 5.4) / Math.max(1, rows - 1) },
  // two towers and a bridge between them
  { name: "towers", mask: (r, _c, x) => r < 2 || Math.abs(Math.abs(x) - 3.6) < 2.3 },
  // a chandelier: narrow at the ceiling, widest in the middle rows
  {
    name: "lantern",
    mask: (r, _c, x, rows) => {
      const mid = (rows - 1) * 0.55;
      return Math.abs(x) <= 2.2 + 4.4 * (1 - Math.abs(r - mid) / (rows * 0.62));
    },
  },
  // arches: the ceiling rows whole, pillars under them
  { name: "arches", mask: (r, _c, x) => r < 3 || Math.abs(x) > 4.6 || Math.abs(x) < 1.2 },
];

export function levelColours(level: number): number {
  return level <= 2 ? 4 : level <= 5 ? 5 : 6;
}

export function levelRows(level: number): number {
  return Math.min(7, 5 + Math.floor((level - 1) / 2));
}

/**
 * A level: bubbles in patches of one colour (a shot that reaches a patch pops all of it), the same
 * on the left as on the right, every bubble hanging from the ceiling.
 */
export function buildLevel(level: number, kids = false): LevelSpec {
  const rand = mulberry32(977 + level * 7919);
  const rows = levelRows(level);
  const colours = levelColours(level);
  const shape = SHAPES[(level - 1) % SHAPES.length];
  const cells = emptyCells();

  // patches: seeds on the left half (and the middle), each cell takes the colour of its nearest seed
  const seeds: { x: number; d: number; colour: number }[] = [];
  const seedCount = Math.round(rows * 2.1);
  for (let i = 0; i < seedCount * 6 && seeds.length < seedCount; i++) {
    const x = -rand() * (COLS / 2);
    const d = rand() * (rows - 0.3) * ROW_H + 0.3;
    if (seeds.some((s) => Math.hypot(s.x - x, s.d - d) < 1.9)) continue;
    // a patch never has the colour of the patch next to it
    const near = seeds.filter((s) => Math.hypot(s.x - x, s.d - d) < 4.2).map((s) => s.colour);
    let colour = Math.floor(rand() * colours);
    for (let k = 0; k < colours && near.includes(colour); k++) colour = (colour + 1) % colours;
    seeds.push({ x, d, colour });
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < rowLen(r); c++) {
      const x = cellX(r, c);
      if (!shape.mask(r, c, x, rows)) continue;
      const mx = -Math.abs(x);
      const d = cellD(r);
      let best = 0;
      let bestDist = Infinity;
      for (const s of seeds) {
        const dist = Math.hypot(s.x - mx, (s.d - d) * 1.15);
        if (dist < bestDist) {
          bestDist = dist;
          best = s.colour;
        }
      }
      cells[cellIndex(r, c)] = best;
    }
  }
  dropFloating(cells);
  // no bubble alone in its colour: it takes the colour of the bubble beside it (the same on both sides)
  for (let pass = 0; pass < 2; pass++) {
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c <= (rowLen(r) - 1) / 2; c++) {
        const idx = cellIndex(r, c);
        if (cells[idx] === EMPTY) continue;
        const around = neighbours(r, c).filter((n) => cells[cellIndex(n.r, n.c)] !== EMPTY);
        if (around.length === 0 || around.some((n) => cells[cellIndex(n.r, n.c)] === cells[idx])) continue;
        const pick = around[Math.floor(rand() * around.length)];
        cells[idx] = cells[cellIndex(pick.r, pick.c)];
        cells[cellIndex(r, rowLen(r) - 1 - c)] = cells[idx];
      }
    }
  }
  const bubbles = countBubbles(cells);
  const shots = Math.round(bubbles / (kids ? 3.1 : 4)) + (kids ? 5 : 4);
  return { level, cells, colours, shots, shape: shape.name };
}

// ---------------------------------------------------------------------------------------------
// The shot

export type Trace = {
  /** Where the bubble goes: the launcher, each wall it comes off, where it stops. */
  points: Point[];
  /** The cell it sticks in; null when it would stick below the last row (it fizzles). */
  cell: CellRef | null;
  bounces: number;
  length: number;
};

function touches(cells: Cells, x: number, d: number): boolean {
  const r0 = Math.round((d - RADIUS) / ROW_H);
  for (let r = r0 - 1; r <= r0 + 1; r++) {
    if (r < 0 || r >= MAX_ROWS) continue;
    const c0 = Math.round(x + COLS / 2 - 0.5 - (r & 1) * 0.5);
    for (let c = c0 - 1; c <= c0 + 1; c++) {
      if (c < 0 || c >= rowLen(r) || cells[cellIndex(r, c)] === EMPTY) continue;
      const dx = cellX(r, c) - x;
      const dd = cellD(r) - d;
      if (dx * dx + dd * dd < HIT_DIST * HIT_DIST) return true;
    }
  }
  return false;
}

/** The free cell nearest a point where a bubble stopped: on the ceiling row or next to a bubble. */
function stickCell(cells: Cells, x: number, d: number): CellRef | null {
  const r0 = Math.round((d - RADIUS) / ROW_H);
  let best: CellRef | null = null;
  let bestDist = Infinity;
  let lowest = false;
  // (one row below the last counts too: a bubble that would stick there has nowhere to go)
  for (let r = Math.max(0, r0 - 2); r <= Math.min(MAX_ROWS, r0 + 2); r++) {
    const c0 = Math.round(x + COLS / 2 - 0.5 - (r & 1) * 0.5);
    for (let c = c0 - 2; c <= c0 + 2; c++) {
      if (c < 0 || c >= rowLen(r)) continue;
      if (r < MAX_ROWS && cells[cellIndex(r, c)] !== EMPTY) continue;
      const dist = Math.hypot(cellX(r, c) - x, cellD(r) - d);
      if (dist >= bestDist) continue;
      if (r > 0 && !neighbours(r, c).some((n) => cells[cellIndex(n.r, n.c)] !== EMPTY)) continue;
      bestDist = dist;
      best = { r, c };
      lowest = r >= MAX_ROWS;
    }
  }
  return lowest ? null : best;
}

/** The way a bubble shot at `angle` (radians from straight up, positive to the right) goes. */
export function traceShot(cells: Cells, angle: number): Trace {
  const a = Math.max(-MAX_AIM, Math.min(MAX_AIM, angle));
  let x = 0;
  let d = LAUNCH_D;
  let vx = Math.sin(a);
  const vd = -Math.cos(a);
  const wall = COLS / 2 - RADIUS;
  const step = 0.04;
  const points: Point[] = [{ x, d }];
  let bounces = 0;
  for (let i = 0; i < 6000; i++) {
    x += vx * step;
    d += vd * step;
    if (x < -wall) {
      x = -2 * wall - x;
      vx = -vx;
      points.push({ x: -wall, d });
      bounces++;
    } else if (x > wall) {
      x = 2 * wall - x;
      vx = -vx;
      points.push({ x: wall, d });
      bounces++;
    }
    if (d <= RADIUS) {
      d = RADIUS;
      break;
    }
    if (touches(cells, x, d)) break;
  }
  const cell = stickCell(cells, x, d);
  // the path ends in the middle of the cell it sticks in
  points.push(cell ? { x: cellX(cell.r, cell.c), d: cellD(cell.r) } : { x, d });
  let length = 0;
  for (let i = 1; i < points.length; i++) length += Math.hypot(points[i].x - points[i - 1].x, points[i].d - points[i - 1].d);
  return { points, cell, bounces, length };
}

/** Where along a traced path the bubble is after travelling `s` (0 at the launcher). */
export function pointOnTrace(trace: Trace, s: number, out: Point = { x: 0, d: 0 }): Point {
  let left = Math.max(0, s);
  const p = trace.points;
  for (let i = 1; i < p.length; i++) {
    const seg = Math.hypot(p[i].x - p[i - 1].x, p[i].d - p[i - 1].d);
    if (left <= seg || i === p.length - 1) {
      const t = seg > 0 ? Math.min(1, left / seg) : 1;
      out.x = p[i - 1].x + (p[i].x - p[i - 1].x) * t;
      out.d = p[i - 1].d + (p[i].d - p[i - 1].d) * t;
      return out;
    }
    left -= seg;
  }
  out.x = p[p.length - 1].x;
  out.d = p[p.length - 1].d;
  return out;
}

// ---------------------------------------------------------------------------------------------
// What a landed bubble does

export type Popped = CellRef & { colour: number; /** steps from the bubble that landed (the order they burst in) */ step: number };

export type Landing = {
  cell: CellRef;
  /** The landed bubble and its patch, when that made three or more. */
  popped: Popped[];
  /** Bubbles left hanging from nothing once the patch burst. */
  dropped: Popped[];
  cleared: boolean;
};

function sameColourGroup(cells: Cells, start: CellRef): Popped[] {
  const colour = cells[cellIndex(start.r, start.c)];
  const seen = new Set<number>([cellIndex(start.r, start.c)]);
  const out: Popped[] = [{ ...start, colour, step: 0 }];
  for (let i = 0; i < out.length; i++) {
    for (const n of neighbours(out[i].r, out[i].c)) {
      const idx = cellIndex(n.r, n.c);
      if (seen.has(idx) || cells[idx] !== colour) continue;
      seen.add(idx);
      out.push({ ...n, colour, step: out[i].step + 1 });
    }
  }
  return out;
}

/** Takes every bubble that hangs from nothing off the board and returns them (lowest rows last). */
export function dropFloating(cells: Cells): Popped[] {
  const held = new Uint8Array(cells.length);
  const queue: CellRef[] = [];
  for (let c = 0; c < rowLen(0); c++) {
    if (cells[cellIndex(0, c)] !== EMPTY) {
      held[cellIndex(0, c)] = 1;
      queue.push({ r: 0, c });
    }
  }
  for (let i = 0; i < queue.length; i++) {
    for (const n of neighbours(queue[i].r, queue[i].c)) {
      const idx = cellIndex(n.r, n.c);
      if (held[idx] || cells[idx] === EMPTY) continue;
      held[idx] = 1;
      queue.push(n);
    }
  }
  const out: Popped[] = [];
  for (let r = 0; r < MAX_ROWS; r++) {
    for (let c = 0; c < rowLen(r); c++) {
      const idx = cellIndex(r, c);
      if (cells[idx] === EMPTY || held[idx]) continue;
      out.push({ r, c, colour: cells[idx], step: r });
      cells[idx] = EMPTY;
    }
  }
  return out;
}

/** Sticks a bubble in a cell and plays out what follows. Changes `cells`. */
export function landBubble(cells: Cells, cell: CellRef, colour: number): Landing {
  cells[cellIndex(cell.r, cell.c)] = colour;
  const group = sameColourGroup(cells, cell);
  let popped: Popped[] = [];
  let dropped: Popped[] = [];
  if (group.length >= 3) {
    popped = group;
    for (const p of group) cells[cellIndex(p.r, p.c)] = EMPTY;
    dropped = dropFloating(cells);
  }
  return { cell, popped, dropped, cleared: countBubbles(cells) === 0 };
}

/** The comet: how far from where it stops the bubbles burst (bubble widths, centre to centre). */
export const COMET_RADIUS = 2.15;
/** A run of this many popping shots, and each multiple of it, puts a comet in the launcher. */
export const COMET_EVERY = 3;

/**
 * The comet strikes: every bubble within `radius` of the point where it stopped bursts (nearest
 * first), then whatever hangs from nothing falls. Changes `cells`.
 */
export function blastBubbles(cells: Cells, at: Point, radius = COMET_RADIUS): Landing {
  const popped: Popped[] = [];
  let nearest: CellRef = { r: 0, c: 0 };
  let nearestDist = Infinity;
  for (let r = 0; r < MAX_ROWS; r++) {
    for (let c = 0; c < rowLen(r); c++) {
      const dist = Math.hypot(cellX(r, c) - at.x, cellD(r) - at.d);
      if (dist < nearestDist) {
        nearestDist = dist;
        nearest = { r, c };
      }
      const idx = cellIndex(r, c);
      if (cells[idx] === EMPTY || dist > radius) continue;
      popped.push({ r, c, colour: cells[idx], step: Math.round(dist * 2) });
      cells[idx] = EMPTY;
    }
  }
  popped.sort((a, b) => a.step - b.step);
  const dropped = popped.length > 0 ? dropFloating(cells) : [];
  return { cell: nearest, popped, dropped, cleared: countBubbles(cells) === 0 };
}

/** What a comet shot at this angle would take off the board. */
export function cometGain(cells: Cells, angle: number): number {
  const trace = traceShot(cells, angle);
  const res = blastBubbles(cells.slice(), trace.points[trace.points.length - 1]);
  return res.popped.length + res.dropped.length;
}

/** With this few bubbles left hanging, every ball is a comet: a level ends with a bang, not a search for the right colour. */
export const COMET_LAST = 3;

/** Whether the next ball is a comet: after a run of `streak` popping shots, or when only the last few bubbles hang. */
export function cometDue(streak: number, bubblesLeft = Infinity): boolean {
  return (streak > 0 && streak % COMET_EVERY === 0) || (bubblesLeft > 0 && bubblesLeft <= COMET_LAST);
}

/** What a shot at this angle with this colour would take off the board (0 when it only sticks). */
export function shotGain(cells: Cells, angle: number, colour: number): number {
  const trace = traceShot(cells, angle);
  if (!trace.cell) return 0;
  const copy = cells.slice();
  const res = landBubble(copy, trace.cell, colour);
  return res.popped.length + res.dropped.length;
}

/**
 * A helping hand with the aim. Looks at the angles within `spread` of where the shot was aimed:
 * `keen` false (grown-ups) moves a shot that pops nothing to the nearest angle that does;
 * `keen` true (Barn) takes the angle that pops the most, the nearest when several do.
 */
export function assistAim(cells: Cells, angle: number, colour: number, spread: number, keen: boolean): number {
  const base = shotGain(cells, angle, colour);
  if (!keen && base > 0) return angle;
  const step = 0.006;
  let best = angle;
  let bestScore = keen ? base : 0;
  for (let off = step; off <= spread + 1e-9; off += step) {
    for (const sign of [-1, 1]) {
      const a = angle + sign * off;
      if (Math.abs(a) > MAX_AIM) continue;
      const gain = shotGain(cells, a, colour);
      if (gain <= 0) continue;
      if (!keen) return a;
      // nearer is better: a far angle must pop clearly more to be taken
      const score = gain - (off / spread) * 1.5;
      if (score > bestScore) {
        bestScore = score;
        best = a;
      }
    }
  }
  return best;
}

/** How far below the ceiling the bubbles reach near column x (the underside of the lowest one). */
export function frontDepth(cells: Cells, x: number): number {
  let depth = 0;
  for (let r = MAX_ROWS - 1; r >= 0; r--) {
    for (let c = 0; c < rowLen(r); c++) {
      if (cells[cellIndex(r, c)] === EMPTY) continue;
      if (Math.abs(cellX(r, c) - x) <= 0.75) depth = Math.max(depth, cellD(r) + RADIUS);
    }
    if (depth > 0) break;
  }
  return depth;
}

/**
 * The angle that sends a bubble to where the player aimed across the board: straight at the
 * underside of the bubbles hanging there (or at the ceiling where nothing hangs). Aimed past a
 * wall, the bubble comes off that wall.
 */
export function angleForAim(cells: Cells, aimX: number): number {
  const wall = COLS / 2 - RADIUS;
  const depth = frontDepth(cells, Math.max(-wall, Math.min(wall, aimX)));
  return Math.max(-MAX_AIM, Math.min(MAX_AIM, Math.atan2(aimX, LAUNCH_D - Math.max(RADIUS, depth - RADIUS))));
}

/** Bubbles a shot of this colour would pop: patches of two or more of it with a free side. */
export function targetsFor(cells: Cells, colour: number): Uint8Array {
  const out = new Uint8Array(cells.length);
  const seen = new Uint8Array(cells.length);
  for (let r = 0; r < MAX_ROWS; r++) {
    for (let c = 0; c < rowLen(r); c++) {
      const idx = cellIndex(r, c);
      if (seen[idx] || cells[idx] !== colour) continue;
      const group = sameColourGroup(cells, { r, c });
      for (const g of group) seen[cellIndex(g.r, g.c)] = 1;
      if (group.length < 2) continue;
      const open = group.some((g) => g.r === MAX_ROWS - 1 || neighbours(g.r, g.c).some((n) => n.r > g.r - 1 && cells[cellIndex(n.r, n.c)] === EMPTY));
      if (open) for (const g of group) out[cellIndex(g.r, g.c)] = 1;
    }
  }
  return out;
}

/** How many bubbles of each colour can be reached from below: on the last row, or with a free cell under them. */
export function exposedCounts(cells: Cells): number[] {
  const out = new Array<number>(COLOR_COUNT).fill(0);
  for (let r = 0; r < MAX_ROWS; r++) {
    for (let c = 0; c < rowLen(r); c++) {
      const v = cells[cellIndex(r, c)];
      if (v === EMPTY) continue;
      const open = r === MAX_ROWS - 1 || neighbours(r, c).some((n) => n.r > r && cells[cellIndex(n.r, n.c)] === EMPTY);
      if (open) out[v]++;
    }
  }
  return out;
}

/**
 * The next bubble's colour: one the player can do something with. It is drawn from the colours
 * that can be reached from below (the more of a colour shows, the more often it comes), never a
 * colour that has left the board.
 */
export function nextColour(cells: Cells, rand: () => number, avoid = -1): number {
  const exposed = exposedCounts(cells);
  let present = exposed.map((n, i) => ({ n, i })).filter((e) => e.n > 0);
  if (present.length === 0) present = colourCounts(cells).map((n, i) => ({ n, i })).filter((e) => e.n > 0);
  if (present.length === 0) return 0;
  // (the colour that has just been played waits its turn when there are others)
  const pool = present.length > 1 ? present.filter((e) => e.i !== avoid) : present;
  let total = 0;
  for (const e of pool) total += 1 + Math.sqrt(e.n);
  let pick = rand() * total;
  for (const e of pool) {
    pick -= 1 + Math.sqrt(e.n);
    if (pick <= 0) return e.i;
  }
  return pool[pool.length - 1].i;
}

// ---------------------------------------------------------------------------------------------
// Points

export const POINTS_POP = 10;
export const POINTS_DROP = 20;
export const POINTS_CLEAR = 500;
export const POINTS_SHOT_LEFT = 100;

/** Points for one landing: each popped bubble, each dropped one worth double, times the run of shots that popped. */
export function landingPoints(landing: Landing, streak: number): number {
  if (landing.popped.length === 0) return 0;
  const mult = Math.max(1, Math.min(5, streak));
  return (landing.popped.length * POINTS_POP + landing.dropped.length * POINTS_DROP) * mult;
}

/** Stars for a level: three for clearing it with shots to spare, two for clearing it, one for most of it. */
export function levelStars(cleared: boolean, shotsLeft: number, shots: number, bubblesLeft: number, bubbles: number): number {
  if (cleared) return shotsLeft >= Math.max(2, Math.round(shots * 0.25)) ? 3 : 2;
  return bubblesLeft <= bubbles * 0.35 ? 1 : 0;
}
