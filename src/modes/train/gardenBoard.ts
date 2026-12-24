// Continuous lawn coordinates: one vertical unit represents 20 metres.
export const COLS = 5;
export const ROWS = 8;
/** Metres of carry per row: row 0 is the 20 m row, row 7 the 160 m row. */
export const ROW_M = 20;
/** Degrees of aim per lane. */
export const LANE_DEG = 6;
export const MAX_HEARTS = 5;

export type FoeKind = "walker" | "runner" | "brute" | "sneak" | "caller";
export type PickupKind = "bomb" | "frost";

export type Foe = {
  id: number;
  kind: FoeKind;
  col: number;
  row: number;
  hp: number;
  maxHp: number;
  /** Seconds spent walking. */
  age: number;
  hidden: boolean;
  frozen: boolean;
};

export type Pickup = { id: number; kind: PickupKind; col: number; row: number };
export type Arrival = { kind: FoeKind; col: number };
export type Cell = { col: number; row: number };

export type ShotResult = {
  /** Where the ball came down; null when it never reached the board (too short). */
  landed: Cell | null;
  /** The square that took the hit (the landing square, or the neighbour the bounce went to). */
  struck: Cell | null;
  damaged: { id: number; hp: number }[];
  killed: Foe[];
  pickup: PickupKind | null;
  /** Squares swept by a bomb. */
  blast: Cell[];
  points: number;
  /** "hidden": the ball came down on one that was hiding. */
  miss: "short" | "empty" | "hidden" | null;
};

export type StepResult = {
  /** Those that walked into the patch (each ate a carrot). */
  breached: Foe[];
  spawned: Foe[];
  newPickup: Pickup | null;
  levelCleared: boolean;
};

const HP: Record<FoeKind, number> = { walker: 1, runner: 1, brute: 3, sneak: 1, caller: 2 };
const POINTS: Record<FoeKind, number> = { walker: 10, runner: 20, brute: 30, sneak: 25, caller: 40 };

const speed = { walker: .29, runner: .49, brute: .19, sneak: .33, caller: .21 };
function velocity(f: Foe) {
  return speed[f.kind] * (.92 + (f.id % 5) * .04);
}

export class GardenBoard {
  level = 1;
  private wave = 0;
  private spawnIn = 1.8;
  private freeze = 0;
  hearts = MAX_HEARTS;
  score = 0;
  kills = 0;
  shots = 0;
  foes: Foe[] = [];
  pickups: Pickup[] = [];
  /** Who comes onto the top row at the next wave. */
  incoming: Arrival[] = [];
  private queue: Arrival[][] = [];
  private nextId = 1;
  private seed: number;

  constructor(seed = 20261224) {
    this.seed = seed >>> 0 || 1;
    this.startLevel(1);
  }

  private rand(): number {
    // mulberry32
    let t = (this.seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  get over(): boolean {
    return this.hearts <= 0;
  }

  /** Turns of arrivals still to come this level (not counting the one already shown). */
  get arrivalsLeft(): number {
    return this.queue.length;
  }

  private startLevel(level: number): void {
    this.level = level;
    // Keep targets in play as soon as the garden opens.
    for (const [col, row] of [[0, 6], [1, 4], [2, 5], [3, 7], [4, 5]]) {
      this.foes.push({ id: this.nextId++, kind: "walker", col, row, hp: 1, maxHp: 1, age: 0, hidden: false, frozen: false });
    }
    this.queue = [];
    const turns = 8 + Math.min(6, level * 2);
    for (let t = 0; t < turns; t++) {
      // how many come on: one a turn at first, a second ever more often, now and then a pause
      const pace = Math.min(0.75, 0.12 + level * 0.11 + t * 0.02);
      let n = this.rand() < pace ? 2 : 1;
      if (level === 1 && t < 3) n = 1;
      if (t % 5 === 4 && level < 4) n = Math.max(0, n - 1);
      const row: Arrival[] = [];
      const cols = [0, 1, 2, 3, 4].sort(() => this.rand() - 0.5);
      for (let k = 0; k < n; k++) row.push({ kind: this.pickKind(level, t), col: cols[k] });
      this.queue.push(row);
    }
    this.incoming = this.queue.shift() ?? [];
  }

  private pickKind(level: number, t: number): FoeKind {
    // the kinds are met one at a time: runners from the 3rd turn, brutes on level 1's 6th turn, sneaks
    // from level 2, callers from level 3
    const pool: [FoeKind, number][] = [["walker", 10]];
    if (t >= 2 || level > 1) pool.push(["runner", 3 + level]);
    if (t >= 5 || level > 1) pool.push(["brute", 2 + level]);
    if (level >= 2) pool.push(["sneak", 2 + level]);
    if (level >= 3) pool.push(["caller", 1 + level * 0.5]);
    let total = 0;
    for (const [, w] of pool) total += w;
    let r = this.rand() * total;
    for (const [kind, w] of pool) {
      r -= w;
      if (r <= 0) return kind;
    }
    return "walker";
  }

  foeAt(col: number, row: number): Foe | undefined {
    return this.foes.find((f) => f.col === col && f.row === row);
  }

  pickupAt(col: number, row: number): Pickup | undefined {
    return this.pickups.find((p) => Math.abs(p.col - col) < .17 && Math.abs(p.row - row) < .5);
  }

  /** The square a shot comes down on: aim picks the lane, carry the row. Null: short of the board. */
  static cellOf(carryM: number, directionRad: number): Cell | null {
    if (!(carryM >= ROW_M * 0.5)) return null;
    const row = Math.min(ROWS, (carryM / ROW_M) - 1);
    const deg = (directionRad * 180) / Math.PI;
    const col = Math.max(0, Math.min(COLS - 1, (deg / LANE_DEG) + (COLS - 1) / 2));
    return { col, row };
  }

  /** The carry and aim that land in the middle of a square (what the board's rulers say). */
  static aimOf(cell: Cell): { carryM: number; directionDeg: number } {
    return { carryM: (cell.row + 1) * ROW_M, directionDeg: (cell.col - (COLS - 1) / 2) * LANE_DEG };
  }

  // Resolve the impact against moving centres, with extra reach for younger players.
  resolveShot(landed: Cell | null, reach = 1): ShotResult {
    this.shots += 1;
    const res: ShotResult = { landed, struck: null, damaged: [], killed: [], pickup: null, blast: [], points: 0, miss: null };
    if (!landed) {
      res.miss = "short";
      return res;
    }
    const pickup = this.pickupAt(landed.col, landed.row);
    if (pickup) {
      this.pickups = this.pickups.filter((p) => p !== pickup);
      res.pickup = pickup.kind;
      res.struck = landed;
      if (pickup.kind === "bomb") {
        for (const f of [...this.foes]) {
          if (Math.abs(f.col - pickup.col) <= 1.2 && Math.abs(f.row - pickup.row) <= 2.4) {
            res.blast.push({ col: f.col, row: f.row });
            this.damage(f, 2, res);
          }
        }
        res.blast.push(pickup);
      } else {
        this.freeze = 4;
        for (const f of this.foes) f.frozen = true;
      }
      res.points += 15;
      this.score += 15;
      return res;
    }
    let nearest = reach === 2 ? 3.2 : 1.72;
    let target: Foe | undefined;
    for (const f of this.foes) {
      if (f.hidden) continue;
      const distance = Math.hypot((f.col - landed.col) * 3.4, f.row - landed.row);
      if (distance <= nearest) {
        nearest = distance;
        target = f;
      }
    }
    if (!target) {
      res.miss = "empty";
      return res;
    }
    res.struck = { col: target.col, row: target.row };
    this.damage(target, 1, res);
    return res;
  }

  private damage(f: Foe, amount: number, res: ShotResult): void {
    f.hp -= amount;
    if (f.hp > 0) {
      res.damaged.push({ id: f.id, hp: f.hp });
      return;
    }
    this.foes = this.foes.filter((o) => o !== f);
    res.killed.push(f);
    const pts = POINTS[f.kind];
    res.points += pts;
    this.score += pts;
    this.kills += 1;
  }

  advance(dt: number): StepResult {
    const res: StepResult = { breached: [], spawned: [], newPickup: null, levelCleared: false };
    this.freeze = Math.max(0, this.freeze - dt);
    this.spawnIn -= dt;
    for (const f of [...this.foes].sort((a,b) => a.row - b.row)) {
      if (f.frozen && this.freeze > 0) continue;
      f.frozen = false;
      const age = f.age;
      f.age += dt;
      f.hidden = f.kind === "sneak" && f.age % 5 > 3.6;
      if (f.kind === "caller" && Math.floor(age / 9) < Math.floor(f.age / 9)) {
        this.incoming.push({ kind: "walker", col: Math.floor(this.rand() * COLS) });
      }
      const ahead = this.foes.find(o => o.col === f.col && o.row < f.row && f.row - o.row < 2.1);
      const pace = ahead ? Math.min(velocity(f), velocity(ahead)) : velocity(f);
      f.row -= dt * pace;
      if (f.row < -.12) {
        this.foes = this.foes.filter(o => o !== f);
        res.breached.push(f);
        this.hearts = Math.max(0, this.hearts - 1);
      }
    }
    if (this.spawnIn > 0 && this.foes.length) return res;
    this.spawnIn = Math.max(1.7, 3.2 - this.level * .16);
    this.wave++;
    // the arrivals shown last turn come onto the top row (one that finds its square taken waits a turn)
    const waiting: Arrival[] = [];
    for (const a of this.incoming) {
      if (this.foes.some(f => f.col === a.col && f.row > ROWS - 1.95)) {
        waiting.push(a);
        continue;
      }
      const f: Foe = { id: this.nextId++, kind: a.kind, col: a.col, row: ROWS + .2, hp: HP[a.kind], maxHp: HP[a.kind], age: 0, hidden: false, frozen: false };
      this.foes.push(f);
      res.spawned.push(f);
    }
    this.incoming = [...waiting, ...(this.queue.shift() ?? [])];
    // a square can be promised to one arrival only
    const taken = new Set<number>();
    this.incoming = this.incoming.filter((a) => (taken.has(a.col) ? false : (taken.add(a.col), true)));

    // now and then something useful turns up on a free square in the middle of the lawn
    if (this.pickups.length < 2 && this.wave % 3 === 0) {
      const free: Cell[] = [];
      for (let r = 2; r <= 5; r++) for (let c = 0; c < COLS; c++) if (!this.foes.some(f => f.col === c && Math.abs(f.row-r)<1.3) && !this.pickupAt(c, r)) free.push({ col: c, row: r });
      if (free.length) {
        const cell = free[Math.floor(this.rand() * free.length)];
        const p: Pickup = { id: this.nextId++, kind: this.rand() < 0.65 ? "bomb" : "frost", ...cell };
        this.pickups.push(p);
        res.newPickup = p;
      }
    }

    if (!this.over && this.foes.length === 0 && this.incoming.length === 0 && this.queue.length === 0) {
      res.levelCleared = true;
      this.score += 100 * this.level;
      this.hearts = Math.min(MAX_HEARTS, this.hearts + 1);
      this.startLevel(this.level + 1);
    }
    return res;
  }

  /**
   * The one to shoot first: whoever is in the patch soonest (a hidden one cannot be shot now, so it
   * does not count); when nobody is close, the caller — every second turn it lives is another walker.
   */
  mostUrgent(): Foe | null {
    let best: Foe | null = null;
    let bestKey = Infinity;
    let caller: Foe | null = null;
    for (const f of this.foes) {
      if (f.hidden) continue;
      if (f.kind === "caller" && (!caller || f.row < caller.row)) caller = f;
      // (of two as soon, the brute first: it takes more than this one shot)
      const key = f.row / velocity(f) + (f.kind === "brute" ? -0.4 : 0) + f.row * 0.001;
      if (key < bestKey) {
        bestKey = key;
        best = f;
      }
    }
    if (caller && bestKey > 3) return caller;
    return best;
  }
}
