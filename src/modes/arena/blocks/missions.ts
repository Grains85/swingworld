/**
 * Block Chaos missions: one building at a time. The arrow stands over it, its life bar empties as
 * blocks are knocked out of it, and when the bar is empty the whole building comes down and the
 * player is given one to three stars for how few balls it took. No mission can be failed: the last
 * star is never lost.
 *
 * The rules only (no three.js, no DOM): server/blocksMissionTest.mjs plays them through.
 */

/** A building falls when this share of its blocks is left (worldBuilder marks it demolished there). */
export const DEMOLISH_AT = 0.48;

export type LandmarkKind =
  | "arch"
  | "castle"
  | "pyramid"
  | "village"
  | "windmill"
  | "tower"
  | "temple"
  | "obelisks"
  | "bridge"
  | "boss";

/** How many balls a mission may take for three stars and for two. */
export type StarPlan = { three: number; two: number };

/** How far a swing is counted on to carry the ball towards a building, in metres. */
const REACH_KIDS_M = 45;
const REACH_ADULT_M = 90;

/**
 * The stars a building is worth from where the ball lies when it becomes the mission. Balls that
 * are needed just to get there are not counted against the player. From within reach a child has
 * three balls for three stars: two hits bring any building down (see guaranteedDamage), so one
 * ball may miss. A grown-up has two: dynamite, or two shots that each do more than the least a
 * hit does.
 */
export function starPlan(distanceM: number, kids: boolean, boss = false): StarPlan {
  const reach = kids ? REACH_KIDS_M : REACH_ADULT_M;
  const approach = Math.max(0, Math.ceil(Math.max(0, distanceM) / reach) - 1);
  const three = approach + (kids ? 3 : 2) + (boss ? 1 : 0);
  return { three, two: three + 2 };
}

/** The stars a mission finished with this many balls is worth. */
export function starsFor(shots: number, plan: StarPlan): 1 | 2 | 3 {
  if (shots <= plan.three) return 3;
  if (shots <= plan.two) return 2;
  return 1;
}

/** The stars still to be had after this many balls (the mission not yet finished). */
export function starsInReach(shots: number, plan: StarPlan): 1 | 2 | 3 {
  return starsFor(shots + 1, plan);
}

/** Balls that can still be played before the next star falls; 0 when only the last star is left. */
export function ballsBeforeStarFalls(shots: number, plan: StarPlan): number {
  if (shots < plan.three) return plan.three - shots;
  if (shots < plan.two) return plan.two - shots;
  return 0;
}

/** The life bar: 1 untouched, 0 when the building falls. */
export function lifeFraction(initialBlocks: number, remainingBlocks: number): number {
  if (initialBlocks <= 0) return 0;
  const share = remainingBlocks / initialBlocks;
  return Math.min(1, Math.max(0, (share - DEMOLISH_AT) / (1 - DEMOLISH_AT)));
}

/** Blocks still to knock out before the building falls. */
export function blocksToFall(initialBlocks: number, remainingBlocks: number): number {
  return Math.max(0, remainingBlocks - Math.floor(initialBlocks * DEMOLISH_AT));
}

/**
 * The least a ball that touches the mission's building takes out of it: half its life for a child,
 * a third for a grown-up. A ball leaves a hole its own size, and a castle is five hundred blocks:
 * without this a building could take twenty good shots, and a child's slow ball that only bounces
 * off the wall would do nothing at all. What the ball does not knock out itself crumbles round the
 * place it struck. (No more hits than these, either: what is left of a building after many is a
 * low heap that a ball flies over.)
 */
export function guaranteedDamage(initialBlocks: number, kids: boolean, boss = false, power = false): number {
  const toFall = initialBlocks - Math.floor(initialBlocks * DEMOLISH_AT);
  // a boss takes one hit more than a building; a power ball does the work of two ordinary ones
  const hits = (kids ? 2 : 3) + (boss ? 1 : 0);
  return Math.min(toFall, Math.ceil((toFall / hits) * (power ? 2 : 1)));
}

/** Buildings brought down in a world before its boss rises out of the ground. */
export const BOSS_AFTER = 3;

/**
 * Power balls: the gold (or crystal) knocked out of the buildings is gathered, and enough of it
 * makes the next ball a power ball. It plays itself, and it is kept until it hits: a miss does not
 * lose it. They come in turn, so every player meets them all.
 */
export type PowerBallId = "bomb" | "giant" | "cluster";
export const POWER_ORDER: readonly PowerBallId[] = ["bomb", "giant", "cluster"];
export const GOLD_FOR_POWER = 18;

/** The most one ball may take out of a boss: half its life, whatever it sets off. A boss is beaten in two balls at the soonest. */
export function bossGuard(initialBlocks: number, remainingBlocks: number): number {
  const toFall = initialBlocks - Math.floor(initialBlocks * DEMOLISH_AT);
  return remainingBlocks - Math.ceil(toFall / 2);
}

/**
 * Where the ball is set down when it came to rest right by the mission's building or beyond it:
 * `out` metres from its walls, on the side it was struck from; `near` is how close to the walls it
 * may lie and still be played from where it is. A child's ball flies a short way and then rolls,
 * so a child stands nearer.
 */
export function standOff(kids: boolean): { near: number; out: number } {
  return kids ? { near: 7, out: 12 } : { near: 9, out: 17 };
}

/**
 * How much farther off than it is a building counts when the next mission is chosen. A bridge is
 * low and thin and stands over water or lava: a poor thing to be sent to while a tower is in reach.
 */
export function missionDistanceWeight(kind: LandmarkKind | undefined): number {
  return kind === "bridge" ? 3 : 1;
}

export type StorageLike = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

const STAR_KEY = "swingworld.blocks.stars.v1";

/**
 * The stars the players have earned, best per building and world. A world is built the same every
 * time, so a building keeps its stars when the world is played again, and can be played for more.
 */
export class StarBook {
  private readonly worlds: Record<string, Record<string, number>> = {};
  private readonly storage: StorageLike | null;

  constructor(storage: StorageLike | null = defaultStorage()) {
    this.storage = storage;
    try {
      const raw = storage?.getItem(STAR_KEY);
      const parsed: unknown = raw ? JSON.parse(raw) : null;
      if (parsed && typeof parsed === "object") {
        for (const [world, buildings] of Object.entries(parsed as Record<string, unknown>)) {
          if (!buildings || typeof buildings !== "object") continue;
          const kept: Record<string, number> = {};
          for (const [id, stars] of Object.entries(buildings as Record<string, unknown>)) {
            if (stars === 1 || stars === 2 || stars === 3) kept[id] = stars;
          }
          this.worlds[world] = kept;
        }
      }
    } catch {
      // a broken or unreadable book is an empty one
    }
  }

  best(worldId: string, landmarkId: string): number {
    return this.worlds[worldId]?.[landmarkId] ?? 0;
  }

  /** Writes the stars down if they are more than the building had. True when they were. */
  record(worldId: string, landmarkId: string, stars: number): boolean {
    const world = (this.worlds[worldId] ??= {});
    if ((world[landmarkId] ?? 0) >= stars) return false;
    world[landmarkId] = stars;
    try {
      this.storage?.setItem(STAR_KEY, JSON.stringify(this.worlds));
    } catch {
      // the stars are kept for this sitting
    }
    return true;
  }

  /** All the stars earned in a world. */
  total(worldId: string): number {
    let sum = 0;
    for (const stars of Object.values(this.worlds[worldId] ?? {})) sum += stars;
    return sum;
  }

  /** Buildings brought down in a world, ever. */
  buildings(worldId: string): number {
    return Object.keys(this.worlds[worldId] ?? {}).length;
  }
}

function defaultStorage(): StorageLike | null {
  try {
    if (typeof localStorage !== "undefined") return localStorage;
  } catch {
    // no storage here
  }
  return null;
}
