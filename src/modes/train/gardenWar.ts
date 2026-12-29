// Trädgårdskriget, the rules: three paths up to the garden wall, and zombies that take one step for every ball.
// The world waits for the player: nobody moves until somebody has swung. Left, straight or right is all there is to
// aim for, every ball hits somebody, and nothing can be lost.

export const LANES = 3;
/** Rows of flagstones on each path; row 0 is right under the wall. */
export const ROWS = 7;
/** How far off straight a ball has to start to go down one of the side paths, in degrees. */
export const SIDE_DEG = 3.5;
/** Carry of a ball that comes down in the middle of row 0, and how much further each row is. */
const NEAR_M = 14;
const ROW_M = 20;
/** Swings before a wall crystal that has fired is ready to fire again. */
const RECHARGE = 2;

export type WarKind = "walker" | "runner" | "brute";
export type WarGift = "bomb" | "frost";
export type Foe = { id: number; kind: WarKind; lane: number; row: number; hp: number; maxHp: number };
export type Gift = { id: number; kind: WarGift; lane: number; row: number };
export type Boss = { hearts: number; full: number; lane: number; row: number };

export type ShotNews = {
  lane: number;
  /** Where the ball goes off: it is drawn to the nearest zombie when it would have come down on bare stone. */
  row: number;
  hurt: Foe[];
  gone: Foe[];
  /** Those a spark jumped over to, on another path. */
  sparked: Foe[];
  gift: Gift | null;
  bossHit: boolean;
  bossDown: boolean;
};
export type StepNews = { zapped: Foe[]; came: Foe[]; gift: Gift | null; bossCame: boolean; level: number | null; frozen: boolean };

/** Zombies to clear before the boss comes: about ten swings' worth. */
export const quotaOf = (level: number): number => Math.min(48, 24 + level * 2);
const crowdOf = (level: number): number => Math.min(13, 8 + (level >> 1));

export function laneOf(directionRad: number): number {
  const deg = (directionRad * 180) / Math.PI;
  return deg < -SIDE_DEG ? 0 : deg > SIDE_DEG ? 2 : 1;
}
export function rowOf(carryM: number): number {
  return Math.max(0, Math.min(ROWS - 1, (carryM - NEAR_M) / ROW_M));
}

export class GardenWar {
  level = 1;
  /** Cleared so far on this level. */
  done = 0;
  shots = 0;
  foes: Foe[] = [];
  gifts: Gift[] = [];
  boss: Boss | null = null;
  /** For each path: swings until its wall crystal is ready (0: it is). */
  readonly crystals = [0, 0, 0];
  /** Swings during which nobody walks. */
  frost = 0;
  private nextId = 1;
  private seed: number;
  private turn = 0;

  constructor(level = 1, seed = 20261226) {
    this.level = Math.max(1, Math.round(level));
    this.seed = (seed + level * 7919) >>> 0;
    for (const [lane, row] of [[1, 2], [0, 3], [2, 3], [1, 4], [0, 5], [2, 5], [1, 6], [2, 6]]) this.come(lane, row, "walker");
  }

  private rand(): number {
    let t = (this.seed = (this.seed + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  private come(lane: number, row: number, kind: WarKind): Foe {
    const hp = kind === "brute" ? 2 : 1;
    const f: Foe = { id: this.nextId++, kind, lane, row, hp, maxHp: hp };
    this.foes.push(f);
    return f;
  }

  /** The path most worth a ball: a gift counts for a lot, and those nearest the wall for a little more. */
  bestLane(): number {
    const worth = [0, 0, 0];
    for (const f of this.foes) worth[f.lane] += 1 + (ROWS - f.row) * 0.12;
    for (const g of this.gifts) worth[g.lane] += 3;
    if (this.boss) worth[this.boss.lane] += 6;
    return worth.indexOf(Math.max(...worth));
  }

  shoot(lane: number, row: number): ShotNews {
    this.shots++;
    const news: ShotNews = { lane, row, hurt: [], gone: [], sparked: [], gift: null, bossHit: false, bossDown: false };
    // bare stone where it would come down? Then on to the nearest one: on this path if there is one, else on another
    const near = (list: { lane: number; row: number }[]) => list.reduce<{ lane: number; row: number } | null>((a, b) => (a && Math.abs(a.row - row) <= Math.abs(b.row - row) ? a : b), null);
    const marks: { lane: number; row: number }[] = [...this.foes, ...this.gifts];
    if (this.boss) marks.push(this.boss);
    if (!marks.some((m) => m.lane === lane && Math.abs(m.row - row) <= 0.8)) {
      const to = near(marks.filter((m) => m.lane === lane)) ?? near(marks);
      if (to) {
        news.lane = to.lane;
        news.row = to.row;
      }
    }
    const hit = (f: Foe, much: number, to: Foe[]) => {
      f.hp -= much;
      if (f.hp > 0) news.hurt.push(f);
      else to.push(f);
    };
    const gift = this.gifts.find((g) => g.lane === news.lane && Math.abs(g.row - news.row) <= 1.6) ?? null;
    if (gift) {
      news.gift = gift;
      this.gifts = this.gifts.filter((g) => g !== gift);
      if (gift.kind === "frost") this.frost = 4;
    }
    for (const f of this.foes) {
      if (gift?.kind === "bomb") {
        // the whole path, and whoever stands beside it
        if (f.lane === news.lane || Math.abs(f.row - gift.row) <= 1.2) hit(f, 2, news.gone);
      } else if (f.lane === news.lane && Math.abs(f.row - news.row) <= 1.2) hit(f, 1, news.gone);
    }
    // a spark jumps to the nearest on each of the other paths
    for (let l = 0; l < LANES; l++) {
      if (l === news.lane || gift?.kind === "bomb") continue;
      const f = this.foes.filter((o) => o.lane === l && o.hp === o.maxHp && Math.abs(o.row - news.row) <= 2.2).sort((a, b) => Math.abs(a.row - news.row) - Math.abs(b.row - news.row))[0];
      if (f && (l + this.shots) % 2 === 0) hit(f, 1, news.sparked);
    }
    if (!news.gone.length && !news.hurt.length && !news.sparked.length && !this.boss) {
      // (it came down on a gift with nobody about: then the spark goes looking for somebody)
      const f = [...this.foes].sort((a, b) => Math.hypot(a.lane - news.lane, a.row - news.row) - Math.hypot(b.lane - news.lane, b.row - news.row))[0];
      if (f) hit(f, 2, news.sparked);
    }
    if (this.boss) {
      // (a boss is as wide as the garden: every ball gets him)
      news.bossHit = true;
      this.boss.hearts -= 1;
      if (this.boss.hearts <= 0) {
        news.bossDown = true;
        this.boss = null;
        for (const f of this.foes) if (f.hp > 0) news.sparked.push(f);
      }
    }
    const out = new Set([...news.gone, ...news.sparked]);
    this.foes = this.foes.filter((f) => !out.has(f));
    this.done += out.size;
    return news;
  }

  /**
   * A ball played with the mouse comes down exactly where it was clicked, so it only counts for what it lands on:
   * a foe or gift within radiusM of the landing spot, or the boss within radiusM + 3 (x, z in metres;
   * lanes are 9.2 m apart, rows 5.4 m). Nothing is drawn to the nearest zombie.
   */
  shootAt(x: number, z: number, radiusM: number): ShotNews {
    this.shots++;
    const laneOfX = (lx: number) => (lx - (LANES - 1) / 2) * 9.2;
    const rowOfZ = (rz: number) => -3.2 - rz * 5.4;
    const lane = Math.max(0, Math.min(LANES - 1, Math.round(x / 9.2 + (LANES - 1) / 2)));
    const row = Math.max(0, Math.min(ROWS - 1, (-3.2 - z) / 5.4));
    const news: ShotNews = { lane, row, hurt: [], gone: [], sparked: [], gift: null, bossHit: false, bossDown: false };
    const dist = (m: { lane: number; row: number }, boss = false) => Math.hypot((boss ? 0 : laneOfX(m.lane)) - x, rowOfZ(m.row) - z);
    const hit = (f: Foe, much: number, to: Foe[]) => {
      f.hp -= much;
      if (f.hp > 0) news.hurt.push(f);
      else to.push(f);
    };
    const gift = this.gifts.filter((g) => dist(g) <= radiusM).sort((a, b) => dist(a) - dist(b))[0] ?? null;
    if (gift) {
      news.gift = gift;
      this.gifts = this.gifts.filter((g) => g !== gift);
      if (gift.kind === "frost") this.frost = 4;
    }
    for (const f of this.foes) {
      if (gift?.kind === "bomb") {
        if (f.lane === gift.lane || Math.abs(f.row - gift.row) <= 1.2) hit(f, 2, news.gone);
      } else if (dist(f) <= radiusM) hit(f, 1, news.gone);
    }
    // a spark jumps on only from a foe the ball really hit
    if (news.gone.length || news.hurt.length) {
      for (let l = 0; l < LANES; l++) {
        if (l === news.lane || gift?.kind === "bomb") continue;
        const f = this.foes.filter((o) => o.lane === l && o.hp === o.maxHp && Math.abs(o.row - news.row) <= 2.2).sort((a, b) => Math.abs(a.row - news.row) - Math.abs(b.row - news.row))[0];
        if (f && (l + this.shots) % 2 === 0) hit(f, 1, news.sparked);
      }
    }
    if (this.boss && dist(this.boss, true) <= radiusM + 3) {
      news.bossHit = true;
      this.boss.hearts -= 1;
      if (this.boss.hearts <= 0) {
        news.bossDown = true;
        this.boss = null;
        for (const f of this.foes) if (f.hp > 0) news.sparked.push(f);
      }
    }
    const out = new Set([...news.gone, ...news.sparked]);
    this.foes = this.foes.filter((f) => !out.has(f));
    this.done += out.size;
    return news;
  }

  /** What happens after a ball: everybody takes a step, new ones come, and now and then something to hit. */
  step(bossFell: boolean): StepNews {
    const news: StepNews = { zapped: [], came: [], gift: null, bossCame: false, level: null, frozen: this.frost > 0 };
    this.turn++;
    if (bossFell) {
      this.level++;
      this.done = 0;
      news.level = this.level;
    }
    for (let i = 0; i < LANES; i++) this.crystals[i] = Math.max(0, this.crystals[i] - 1);
    if (this.frost > 0) this.frost--;
    else {
      for (const f of this.foes) f.row = Math.max(0, f.row - (f.kind === "runner" ? 1.6 : f.kind === "brute" ? 0.6 : 1));
      if (this.boss) this.boss.row = Math.max(2.4, this.boss.row - 0.8);
    }
    // whoever stands under the wall gets the light of its crystal; until it is ready again they can only knock on the stone
    for (let l = 0; l < LANES; l++) {
      if (this.crystals[l] > 0) continue;
      const there = this.foes.filter((f) => f.lane === l && f.row < 0.3);
      if (!there.length) continue;
      this.crystals[l] = RECHARGE + 1;
      news.zapped.push(...there);
      this.foes = this.foes.filter((f) => !there.includes(f));
    }
    if (!this.boss && !bossFell && this.done >= quotaOf(this.level)) {
      const full = 3 + (this.level >= 6 ? 1 : 0);
      this.boss = { hearts: full, full, lane: 1, row: ROWS - 1.4 };
      news.bossCame = true;
    }
    // new ones at the far end, on the paths that have fewest
    const crowd = this.boss ? 4 : crowdOf(this.level);
    for (let i = 0; i < 4 && this.foes.length < crowd; i++) {
      const count = [0, 1, 2].map((l) => this.foes.filter((f) => f.lane === l).length + (this.boss?.lane === l ? 3 : 0) + this.rand() * 1.6);
      const lane = count.indexOf(Math.min(...count));
      const r = this.rand();
      const kind: WarKind = this.level > 1 && r < 0.16 ? "brute" : (this.level > 1 || this.turn > 5) && r < 0.36 ? "runner" : "walker";
      news.came.push(this.come(lane, ROWS - 1 - (i % 2) * 0.55, kind));
    }
    if (this.turn % 4 === 0 && this.gifts.length === 0 && !this.boss) {
      const g: Gift = { id: this.nextId++, kind: this.turn % 12 === 8 ? "frost" : "bomb", lane: Math.floor(this.rand() * LANES), row: 2 + Math.floor(this.rand() * 3) };
      this.gifts.push(g);
      news.gift = g;
    }
    return news;
  }
}
