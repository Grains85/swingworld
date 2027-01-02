// Who is playing, in every game that is not a golf round (golf keeps its own card): one to four
// players taking turns shot by shot, with the names and colours set in the golf Round Settings.
// The games themselves know nothing of this: the overlay counts each swing for the player whose
// turn it is and credits them with whatever the game's score rose by.
import { PLAYER_COLORS, getRoundSetup, playerAssistLevel } from "../modes/fantasy/course/roundSetup";
import type { AssistLevel } from "../modes/fantasy/course/ballDynamics";

export type PartyPlayer = { name: string; color: string; assist: AssistLevel | null; shots: number; points: number };
export type PartyState = { count: number; active: number; shooter: number; players: PartyPlayer[]; scored: boolean };

const STORAGE_KEY = "swingworld.partyCount";

function readCount(): number {
  try {
    if (typeof window === "undefined" || !window.localStorage) return 1;
    const n = Number(window.localStorage.getItem(STORAGE_KEY));
    return Number.isFinite(n) && n >= 1 && n <= 4 ? Math.round(n) : 1;
  } catch {
    return 1;
  }
}

let count = readCount();
let active = 0;
let shooter = 0;
let prevShooter = 0;
let dispatching = false;
let lastScore = 0;
let scored = false;
let tallies: { shots: number; points: number }[] = [0, 1, 2, 3].map(() => ({ shots: 0, points: 0 }));
const pointListeners = new Set<(seat: number, points: number) => void>();

/** Hear when a game's score rises: whose swing it was (seat 0..3) and by how much. */
export function onPartyPoints(fn: (seat: number, points: number) => void): () => void {
  pointListeners.add(fn);
  return () => pointListeners.delete(fn);
}

function nameOf(i: number, sv: boolean): string {
  const n = getRoundSetup().players[i]?.name.trim();
  return n ? n : (sv ? "Spelare " : "Player ") + (i + 1);
}

/** Turn lookup for the render loop, without rebuilding the roster. */
export function activePartySeat(): number { return active; }

// partyShot advances the turn before the game receives a swing. Resolve
// assistance for its owner, while aiming previews use the next active seat.
export function partyAssistance(who: "shooter" | "active"): boolean {
  return playerAssistLevel(who === "shooter" ? shooter : active) >= 3;
}

export function getParty(sv = true): PartyState {
  const setup = getRoundSetup();
  return {
    count,
    active,
    // Consumers index the visible players array. Internally the original
    // seat still owns any points arriving after the roster shrinks.
    shooter: shooter < count ? shooter : 0,
    scored,
    players: tallies.slice(0, count).map((t, i) => ({ name: nameOf(i, sv), color: setup.players[i]?.color ?? PLAYER_COLORS[i], assist: setup.players[i]?.assist ?? null, shots: t.shots, points: t.points })),
  };
}

/** A new game starts: everyone at nought, first player up. */
export function resetParty(): void {
  active = 0;
  shooter = 0;
  prevShooter = 0;
  dispatching = false;
  lastScore = 0;
  scored = false;
  tallies = [0, 1, 2, 3].map(() => ({ shots: 0, points: 0 }));
}

export function setPartyCount(n: number): void {
  count = Math.max(1, Math.min(4, Math.round(n)));
  if (active >= count) active = 0;
  try {
    if (typeof window !== "undefined" && window.localStorage) window.localStorage.setItem(STORAGE_KEY, String(count));
  } catch {
    // ignore storage restrictions
  }
}

/** The player whose turn it is has swung: the shot is theirs, and the turn passes on. Returns who is up next. */
export function partyShot(): number {
  prevShooter = tallies[shooter].shots > 0 ? shooter : active;
  dispatching = true;
  shooter = active;
  tallies[shooter].shots += 1;
  active = (active + 1) % count;
  return active;
}

/** The game has been handed the swing: what it shows from now on is the result of this shot. */
export function partyShotDelivered(): void {
  dispatching = false;
}

/**
 * The game shows its running score (any text: "120", "45 %", "3 / 10"). Whatever it rose by since it
 * was last shown belongs to the player who took the last shot. A score that falls is a new game.
 */
export function partyScore(text: string | undefined): void {
  if (text === undefined) return;
  const m = /-?\d+(?:[.,]\d+)?/.exec(text);
  if (!m) return;
  const v = Number(m[0].replace(",", "."));
  if (!Number.isFinite(v)) return;
  if (v > lastScore) {
    // A score shown in the very moment a swing is handed over is still the score before that
    // swing (many games show the running total with the shot's own data): the rise since last
    // time was the previous player's doing.
    const seat = dispatching ? prevShooter : shooter;
    tallies[seat].points += v - lastScore;
    scored = true;
    const rise = v - lastScore;
    pointListeners.forEach((fn) => fn(seat, rise));
  } else if (v === 0 && lastScore > 0) {
    // The game's score is back at nothing: a new game has begun (many games start over by
    // themselves from their own result screen). The tally starts over with it; the shot that
    // has just been taken is the new game's first.
    for (const t of tallies) {
      t.shots = 0;
      t.points = 0;
    }
    if (dispatching) tallies[shooter].shots = 1;
    scored = false;
  }
  lastScore = v;
}
