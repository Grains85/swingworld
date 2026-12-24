// ============================================================================
// Saved players: what Swingworld remembers about each child (and grown-up) from
// one day to the next - how hard they usually swing, their coins, their
// stickers, what they have found in each world and how much they have played.
//
// Who a player is: the name typed for their seat in Round Settings ("Alva" keeps
// her coins whichever seat she sits in); a seat without a name is its own player
// ("seat-2"). Nothing here needs a keyboard: a nameless seat still saves.
//
// The reference speed is learnt, not typed: the first three measured swings set
// it ("slå tre bollar"), and it follows the player's latest full swings after
// that. With the Barn profile on, a calibrated player's swing is played as the
// same share of the party's target speed as it was of their own reference - so a
// five-year-old whose swing carries 15 m and a grown-up who hits 200 m play the
// same adventure (see personalBallSpeedMs; the idea is Sim Clash's Kid Assist,
// MIT, https://github.com/robertjackson-engage/sim-clash, lib/kid-assist.js).
//
// Pure state with persistence: no DOM, no three.js (tested under Node).
// ============================================================================
import { clamp } from "./events";
import { getRoundSetup } from "../modes/fantasy/course/roundSetup";
import { SPECIAL_BALL_ORDER, specialBall } from "./specialBalls";
import { collectionStep, collectionWorld, worldOfGame, type CollectionStep } from "./collection";

const STORAGE_KEY = "swingworld.players";
const STORE_VERSION = 1;
/** Most players kept; the one who has not played for longest goes first. */
const PLAYER_CAP = 24;

/** Full swings remembered per player (newest last). */
const SAMPLE_CAP = 12;
/** Measured full swings it takes before a reference is set. */
export const SWINGS_TO_CALIBRATE = 3;
/** Slower than this off the mat is a tap or a stray ball, never a swing (m/s). */
const MIN_SWING_MS = 4;
/** Below this share of the player's own reference a swing is a soft shot on purpose: not learnt from. */
const FULL_SWING_SHARE = 0.4;
/** ... unless it keeps happening: this many soft swings in a row are the player's real swing (the reference was someone else's). */
const SOFT_RUN_TO_RELEARN = 6;
/** The reference is this percentile of the remembered full swings: a good swing of theirs, not their best one. */
const REFERENCE_PERCENTILE = 0.7;

/** What a calibrated player's own swing is played as when nobody at the screen swings harder (m/s; about a 150 m shot). */
export const DEFAULT_TARGET_MS = 50;
/** The target never follows a big hitter past this (m/s). */
export const MAX_TARGET_MS = 72;
/** No helped ball leaves faster than this (m/s). */
export const MAX_PLAYED_MS = 80;
/** The most a swing is multiplied by, however gently the ball was struck. */
export const MAX_SCALE = 6;

export type PlayerRecord = {
  id: string;
  /** The name as it was last typed ("" for a seat without one). */
  name: string;
  /** Ball speeds of the latest full swings, m/s, newest last. */
  swings: number[];
  /** Soft swings since the last full one (see SOFT_RUN_TO_RELEARN). */
  softRun: number[];
  /** A good full swing of this player's, m/s; null until SWINGS_TO_CALIBRATE swings have been measured. */
  referenceBallSpeedMs: number | null;
  coins: number;
  totalShots: number;
  /** Hits in a row (shots on which the game's score rose). */
  streak: number;
  bestStreak: number;
  bestSpeedMs: number;
  /** Swings played per game (mode id). */
  games: Record<string, number>;
  stickers: string[];
  /** Special balls won and not yet played (core/specialBalls.ts), the next one to be played first. */
  balls: string[];
  /** How many special balls this player has won in all (which ball comes next). */
  ballsWon: number;
  /** Hits per world (core/collection.ts): what the player has found there follows from these. */
  finds: Record<string, number>;
  lastPlayedAt: number;
};

type Store = { version: number; players: Record<string, PlayerRecord> };

export type Sticker = { id: string; icon: string; sv: string; en: string };

/** Every sticker there is, in the order the sticker book shows them. */
export const STICKERS: readonly Sticker[] = [
  { id: "first-swing", icon: "⛳", sv: "Första slaget", en: "First swing" },
  { id: "calibrated", icon: "📏", sv: "Svingen inställd", en: "Swing measured" },
  { id: "swings-10", icon: "🔟", sv: "10 slag", en: "10 swings" },
  { id: "swings-100", icon: "💯", sv: "100 slag", en: "100 swings" },
  { id: "swings-500", icon: "🏅", sv: "500 slag", en: "500 swings" },
  { id: "swings-1000", icon: "🏆", sv: "1000 slag", en: "1000 swings" },
  { id: "streak-3", icon: "🔥", sv: "Tre träffar i rad", en: "Three hits in a row" },
  { id: "streak-5", icon: "⚡", sv: "Fem träffar i rad", en: "Five hits in a row" },
  { id: "rocket", icon: "🚀", sv: "Raketslag", en: "Rocket swing" },
  { id: "explorer-3", icon: "🧭", sv: "Provat 3 spel", en: "Tried 3 games" },
  { id: "explorer-10", icon: "🗺️", sv: "Provat 10 spel", en: "Tried 10 games" },
  { id: "explorer-20", icon: "🌍", sv: "Provat 20 spel", en: "Tried 20 games" },
  { id: "coins-100", icon: "✨", sv: "100 mynt", en: "100 coins" },
  { id: "coins-500", icon: "💰", sv: "500 mynt", en: "500 coins" },
];

export type Level = { level: number; coins: number; sv: string; en: string };

/** Ranks by coins earned. */
export const LEVELS: readonly Level[] = [
  { level: 1, coins: 0, sv: "Nybörjare", en: "Rookie" },
  { level: 2, coins: 25, sv: "Bollkompis", en: "Ball Buddy" },
  { level: 3, coins: 75, sv: "Ponnyskötare", en: "Pony Groom" },
  { level: 4, coins: 150, sv: "Robotmekaniker", en: "Robot Mechanic" },
  { level: 5, coins: 300, sv: "Blockbyggare", en: "Block Builder" },
  { level: 6, coins: 500, sv: "Skattjägare", en: "Treasure Hunter" },
  { level: 7, coins: 800, sv: "Rymdpilot", en: "Space Pilot" },
  { level: 8, coins: 1200, sv: "Golfmästare", en: "Golf Champion" },
  { level: 9, coins: 2000, sv: "Swingworld-legend", en: "Swingworld Legend" },
];

/** Special balls a player can hold; one won beyond that is not kept. */
export const BALL_CAP = 5;

/** Coins a swing earns, whatever it hits: the point is to want to hit one more ball. */
export const COINS_PER_SWING = 1;
/** ... and on top of that when the game's score rose on the shot. */
export const COINS_PER_HIT = 2;
export const COINS_PER_STICKER = 5;

export function levelFor(coins: number): Level {
  let found = LEVELS[0];
  for (const l of LEVELS) if (coins >= l.coins) found = l;
  return found;
}

/** The next rank and how many coins are left to it (null at the top). */
export function nextLevel(coins: number): { level: Level; coinsLeft: number } | null {
  const next = LEVELS.find((l) => l.coins > coins);
  return next ? { level: next, coinsLeft: next.coins - coins } : null;
}

// ---------------------------------------------------------------------------
// The store
// ---------------------------------------------------------------------------

function blank(id: string, name: string): PlayerRecord {
  return { id, name, swings: [], softRun: [], referenceBallSpeedMs: null, coins: 0, totalShots: 0, streak: 0, bestStreak: 0, bestSpeedMs: 0, games: {}, stickers: [], balls: [], ballsWon: 0, finds: {}, lastPlayedAt: 0 };
}

const num = (v: unknown, min: number, max: number, fallback: number): number => (typeof v === "number" && Number.isFinite(v) ? clamp(v, min, max) : fallback);
const speeds = (v: unknown, cap: number): number[] => (Array.isArray(v) ? v.filter((x): x is number => typeof x === "number" && Number.isFinite(x) && x > 0 && x < 120).slice(-cap) : []);

function sanitize(raw: unknown): Store {
  const store: Store = { version: STORE_VERSION, players: {} };
  if (typeof raw !== "object" || raw === null) return store;
  const players = (raw as { players?: unknown }).players;
  if (typeof players !== "object" || players === null) return store;
  for (const [id, value] of Object.entries(players as Record<string, unknown>)) {
    if (typeof value !== "object" || value === null || !id || id.length > 40) continue;
    const r = value as Partial<PlayerRecord>;
    const p = blank(id, typeof r.name === "string" ? r.name.slice(0, 16) : "");
    p.swings = speeds(r.swings, SAMPLE_CAP);
    p.softRun = speeds(r.softRun, SOFT_RUN_TO_RELEARN);
    p.referenceBallSpeedMs = p.swings.length >= SWINGS_TO_CALIBRATE ? referenceOf(p.swings) : null;
    p.coins = Math.round(num(r.coins, 0, 1e9, 0));
    p.totalShots = Math.round(num(r.totalShots, 0, 1e9, 0));
    p.streak = Math.round(num(r.streak, 0, 1e6, 0));
    p.bestStreak = Math.round(num(r.bestStreak, 0, 1e6, 0));
    p.bestSpeedMs = num(r.bestSpeedMs, 0, 120, 0);
    if (typeof r.games === "object" && r.games !== null) {
      for (const [g, n] of Object.entries(r.games)) if (g.length <= 40) p.games[g] = Math.round(num(n, 0, 1e9, 0));
    }
    if (Array.isArray(r.stickers)) p.stickers = r.stickers.filter((s): s is string => typeof s === "string" && STICKERS.some((k) => k.id === s));
    if (Array.isArray(r.balls)) p.balls = r.balls.filter((b): b is string => typeof b === "string" && specialBall(b) !== null).slice(0, BALL_CAP);
    p.ballsWon = Math.round(num(r.ballsWon, 0, 1e9, p.balls.length));
    if (typeof r.finds === "object" && r.finds !== null) {
      for (const [w, n] of Object.entries(r.finds)) if (collectionWorld(w)) p.finds[w] = Math.round(num(n, 0, 1e9, 0));
    }
    p.lastPlayedAt = num(r.lastPlayedAt, 0, Number.MAX_SAFE_INTEGER, 0);
    store.players[id] = p;
  }
  return store;
}

function load(): Store {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) return sanitize(JSON.parse(raw));
    }
  } catch {
    // ignore storage restrictions and broken JSON: start empty
  }
  return { version: STORE_VERSION, players: {} };
}

let store: Store = load();
const listeners = new Set<() => void>();
/** The game each seat last swung in: a hit is counted in that game's world (not saved). */
const lastGameAtSeat = new Map<number, string>();

function persist(): void {
  try {
    if (typeof window !== "undefined" && window.localStorage) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // ignore storage restrictions
  }
  listeners.forEach((fn) => fn());
}

export function onPlayersChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** The id a name is saved under: the name without regard to case or spaces round it; a nameless seat is "seat-N". */
export function playerIdFor(name: string | null | undefined, seat: number): string {
  const key = (name ?? "").trim().toLocaleLowerCase("sv").replace(/\s+/g, " ").slice(0, 16);
  return key ? "name:" + key : "seat-" + (Math.max(0, Math.min(3, Math.round(seat))) + 1);
}

function seatName(seat: number): string {
  return getRoundSetup().players[seat]?.name.trim() ?? "";
}

/** The saved player sitting in a seat (0..3), made on the spot the first time they are asked for. */
export function playerAtSeat(seat: number): PlayerRecord {
  const name = seatName(seat);
  const id = playerIdFor(name, seat);
  let p = store.players[id];
  if (!p) {
    p = blank(id, name);
    store.players[id] = p;
    const all = Object.values(store.players);
    if (all.length > PLAYER_CAP) {
      const oldest = all.filter((x) => x.id !== id).sort((a, b) => a.lastPlayedAt - b.lastPlayedAt)[0];
      if (oldest) delete store.players[oldest.id];
    }
  }
  if (name && p.name !== name) p.name = name;
  return p;
}

/** Everyone saved, latest player first. */
export function listPlayers(): PlayerRecord[] {
  return Object.values(store.players).sort((a, b) => b.lastPlayedAt - a.lastPlayedAt);
}

/** Forget how a player swings: the next three swings measure it again. Coins and stickers stay. */
export function resetCalibration(seat: number): void {
  const p = playerAtSeat(seat);
  p.swings = [];
  p.softRun = [];
  p.referenceBallSpeedMs = null;
  persist();
}

/** Tests only: start from nothing. */
export function resetPlayersForTest(): void {
  store = { version: STORE_VERSION, players: {} };
  lastGameAtSeat.clear();
}

// ---------------------------------------------------------------------------
// The reference speed and what a swing is played as
// ---------------------------------------------------------------------------

function referenceOf(swings: readonly number[]): number {
  const sorted = [...swings].sort((a, b) => a - b);
  return sorted[Math.floor(REFERENCE_PERCENTILE * (sorted.length - 1))];
}

/**
 * The ball speed a calibrated player's swing is played with.
 *
 *   - a swing at the player's own reference is played at the target;
 *   - softer swings scale with it, and the help fades out for the softest ones (below a quarter of
 *     the player's own swing nothing is added: a tap is the tap that was hit, a putt stays a putt);
 *   - a swing harder than the reference still goes farther, but by less and less (a child's one
 *     great swing is rewarded, not thrown 300 m);
 *   - never slower than what was measured, and it never falls as the measured speed rises.
 *
 * A player whose reference is at or above the target is played exactly as measured.
 */
export function personalBallSpeedMs(rawMs: number, referenceMs: number | null, targetMs: number): number {
  if (!(rawMs > 0) || referenceMs === null || !(referenceMs > 0) || !(targetMs > referenceMs)) return rawMs;
  const scale = Math.min(MAX_SCALE, targetMs / referenceMs);
  const share = rawMs / referenceMs;
  let played: number;
  if (share <= 1) {
    const t = clamp((share - 0.25) / 0.35, 0, 1);
    played = rawMs * (1 + (scale - 1) * t * t * (3 - 2 * t));
  } else {
    played = referenceMs * scale * Math.min(1.25, Math.sqrt(share));
  }
  return Math.max(rawMs, Math.min(played, Math.max(rawMs, MAX_PLAYED_MS)));
}

/**
 * The speed a calibrated player's own swing is played as: the reference of the hardest hitter among
 * the `seats` playing (so everyone's good swing goes as far as theirs), and DEFAULT_TARGET_MS at least.
 */
export function targetSpeedMs(seats: number): number {
  let target = DEFAULT_TARGET_MS;
  for (let i = 0; i < Math.max(1, Math.min(4, Math.round(seats))); i++) {
    const ref = store.players[playerIdFor(seatName(i), i)]?.referenceBallSpeedMs;
    if (ref && ref > target) target = ref;
  }
  return Math.min(MAX_TARGET_MS, target);
}

/** What the Barn profile needs to play the swing of whoever sits in `seat` (null: not measured yet). */
export function personalScaleFor(seat: number, seats: number): { referenceMs: number; targetMs: number } | null {
  const ref = store.players[playerIdFor(seatName(seat), seat)]?.referenceBallSpeedMs;
  return ref ? { referenceMs: ref, targetMs: targetSpeedMs(seats) } : null;
}

// ---------------------------------------------------------------------------
// Playing: a swing, a hit, coins, stickers
// ---------------------------------------------------------------------------

export type SwingOutcome = {
  player: PlayerRecord;
  coins: number;
  /** This swing was the one that set the reference. */
  calibrated: boolean;
  /** Swings still to measure before there is a reference (0 once calibrated). */
  swingsToCalibrate: number;
  stickers: Sticker[];
  /** The rank reached with this swing's coins, when it is a new one. */
  levelUp: Level | null;
  /** Special balls won with it (ids, see core/specialBalls.ts): one for every new sticker and rank. */
  balls: string[];
};

function grant(p: PlayerRecord, id: string, out: Sticker[]): void {
  if (p.stickers.includes(id)) return;
  const sticker = STICKERS.find((s) => s.id === id);
  if (!sticker) return;
  p.stickers.push(id);
  p.coins += COINS_PER_STICKER;
  out.push(sticker);
}

function checkStickers(p: PlayerRecord, out: Sticker[]): void {
  if (p.totalShots >= 1) grant(p, "first-swing", out);
  if (p.totalShots >= 10) grant(p, "swings-10", out);
  if (p.totalShots >= 100) grant(p, "swings-100", out);
  if (p.totalShots >= 500) grant(p, "swings-500", out);
  if (p.totalShots >= 1000) grant(p, "swings-1000", out);
  if (p.referenceBallSpeedMs !== null) grant(p, "calibrated", out);
  if (p.bestStreak >= 3) grant(p, "streak-3", out);
  if (p.bestStreak >= 5) grant(p, "streak-5", out);
  const tried = Object.keys(p.games).length;
  if (tried >= 3) grant(p, "explorer-3", out);
  if (tried >= 10) grant(p, "explorer-10", out);
  if (tried >= 20) grant(p, "explorer-20", out);
  if (p.coins >= 100) grant(p, "coins-100", out);
  if (p.coins >= 500) grant(p, "coins-500", out);
}

function learn(p: PlayerRecord, speedMs: number): boolean {
  if (!(speedMs >= MIN_SWING_MS)) return false;
  const before = p.referenceBallSpeedMs;
  if (before !== null && speedMs < before * FULL_SWING_SHARE) {
    p.softRun.push(speedMs);
    if (p.softRun.length < SOFT_RUN_TO_RELEARN) return false;
    // soft swing after soft swing: this is how the player swings; the reference was not theirs
    p.swings = p.softRun.slice(-SAMPLE_CAP);
    p.softRun = [];
  } else {
    p.softRun = [];
    p.swings.push(speedMs);
    if (p.swings.length > SAMPLE_CAP) p.swings = p.swings.slice(-SAMPLE_CAP);
  }
  p.referenceBallSpeedMs = p.swings.length >= SWINGS_TO_CALIBRATE ? referenceOf(p.swings) : null;
  return before === null && p.referenceBallSpeedMs !== null;
}

/**
 * A swing has been played in a game by whoever sits in `seat`.
 * @param measuredMs the ball speed the launch monitor measured (m/s); undefined for a test or keyboard
 *   shot, which earns its coin but teaches nothing about how the player swings
 */
export function noteSwing(seat: number, gameId: string, measuredMs: number | undefined, now = Date.now()): SwingOutcome {
  const p = playerAtSeat(seat);
  const coinsBefore = p.coins;
  const levelBefore = levelFor(p.coins).level;
  const stickers: Sticker[] = [];
  p.totalShots += 1;
  p.games[gameId] = (p.games[gameId] ?? 0) + 1;
  lastGameAtSeat.set(seat, gameId);
  p.lastPlayedAt = now;
  p.coins += COINS_PER_SWING;
  let calibrated = false;
  if (measuredMs !== undefined && Number.isFinite(measuredMs)) {
    // a rocket: clearly harder than this player's own good swing (judged before this swing is learnt from)
    if (p.referenceBallSpeedMs !== null && measuredMs >= p.referenceBallSpeedMs * 1.3) grant(p, "rocket", stickers);
    if (measuredMs > p.bestSpeedMs) p.bestSpeedMs = measuredMs;
    calibrated = learn(p, measuredMs);
  }
  checkStickers(p, stickers);
  const level = levelFor(p.coins);
  const balls = winBalls(p, stickers.length + (level.level > levelBefore ? 1 : 0));
  persist();
  return {
    player: p,
    balls,
    coins: p.coins - coinsBefore,
    calibrated,
    swingsToCalibrate: p.referenceBallSpeedMs === null ? Math.max(0, SWINGS_TO_CALIBRATE - p.swings.length) : 0,
    stickers,
    levelUp: level.level > levelBefore ? level : null,
  };
}

export type HitOutcome = {
  player: PlayerRecord;
  coins: number;
  streak: number;
  stickers: Sticker[];
  levelUp: Level | null;
  balls: string[];
  /** What the hit brought in the world of the game it was made in (null: a miss, coins only, or a game outside the worlds). */
  collection: CollectionStep | null;
};

/** A special ball for every new sticker and every new rank: the next ones in SPECIAL_BALL_ORDER. */
function winBalls(p: PlayerRecord, count: number): string[] {
  const won: string[] = [];
  for (let i = 0; i < count; i++) {
    const id = SPECIAL_BALL_ORDER[p.ballsWon % SPECIAL_BALL_ORDER.length];
    p.ballsWon += 1;
    if (p.balls.length >= BALL_CAP) continue;
    p.balls.push(id);
    won.push(id);
  }
  return won;
}

/** The special ball whoever sits in `seat` plays next, taken out of their bag (null: none). */
export function takeBall(seat: number): string | null {
  const p = store.players[playerIdFor(seatName(seat), seat)];
  const id = p?.balls.shift() ?? null;
  if (id !== null) persist();
  return id;
}

/** The special balls whoever sits in `seat` holds, next one first. */
export function ballsOf(seat: number): readonly string[] {
  return store.players[playerIdFor(seatName(seat), seat)]?.balls ?? [];
}

/** Hits whoever sits in `seat` has made in a world (core/collection.ts); nought for a seat nobody has played from. */
export function worldHits(seat: number, worldId: string): number {
  return store.players[playerIdFor(seatName(seat), seat)]?.finds[worldId] ?? 0;
}

/**
 * The game's score rose on the last swing of whoever sits in `seat` (a hit); `hit` false ends their streak.
 * A hit is also a step towards the next find in the world of the game that seat last swung in.
 */
export function noteHit(seat: number, hit: boolean): HitOutcome {
  const p = playerAtSeat(seat);
  const coinsBefore = p.coins;
  const levelBefore = levelFor(p.coins).level;
  const stickers: Sticker[] = [];
  let collection: CollectionStep | null = null;
  if (hit) {
    p.streak += 1;
    if (p.streak > p.bestStreak) p.bestStreak = p.streak;
    p.coins += COINS_PER_HIT;
    const world = worldOfGame(lastGameAtSeat.get(seat));
    if (world) {
      const before = p.finds[world.id] ?? 0;
      p.finds[world.id] = before + 1;
      collection = collectionStep(world, before, before + 1);
    }
  } else {
    p.streak = 0;
  }
  checkStickers(p, stickers);
  const level = levelFor(p.coins);
  const balls = winBalls(p, stickers.length + (level.level > levelBefore ? 1 : 0));
  persist();
  return { player: p, coins: p.coins - coinsBefore, streak: p.streak, stickers, levelUp: level.level > levelBefore ? level : null, balls, collection };
}

/** Coins a game hands out itself (a hole finished, a boss beaten): whole coins, never negative. */
export function awardCoins(seat: number, coins: number): HitOutcome {
  const p = playerAtSeat(seat);
  const coinsBefore = p.coins;
  const levelBefore = levelFor(p.coins).level;
  const stickers: Sticker[] = [];
  p.coins += Math.max(0, Math.round(Number.isFinite(coins) ? coins : 0));
  checkStickers(p, stickers);
  const level = levelFor(p.coins);
  const balls = winBalls(p, stickers.length + (level.level > levelBefore ? 1 : 0));
  persist();
  return { player: p, coins: p.coins - coinsBefore, streak: p.streak, stickers, levelUp: level.level > levelBefore ? level : null, balls, collection: null };
}
