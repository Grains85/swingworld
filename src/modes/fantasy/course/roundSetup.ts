import { ASSIST_LEVELS, getBallDynamics, type AssistLevel } from "./ballDynamics";
import { GOLF_FORMATS, type GolfFormat } from "./golfFormats";

// ============================================================================
// Round setup: what the Round Settings screen (shown before every round) lets
// the players decide beyond the launch options and ball dynamics that already
// exist - who is playing (name, colour, forgiveness level per player, so a
// grown-up on Pro and a child on Magnet can share a round), mulligans, the
// stroke cap, the time of day and whether the course characters are out.
// Pure state with persistence; the course engine reads it when a round starts.
// ============================================================================

export type TimeOfDay = "morning" | "afternoon" | "evening";
export const TIMES_OF_DAY: readonly TimeOfDay[] = ["morning", "afternoon", "evening"];

/** Strokes over par at which a hole is conceded; "auto" = par + 4 with the family rules, par + 5 without. */
export type StrokeCap = "auto" | 3 | 4 | 5 | 6;
export const STROKE_CAPS: readonly StrokeCap[] = ["auto", 3, 4, 5, 6];

export const PLAYER_COLORS: readonly string[] = ["#f472b6", "#4ade80", "#38bdf8", "#facc15", "#fb923c", "#a78bfa", "#f87171", "#e2e8f0"];

export type RoundPlayer = {
  /** empty = "Spelare N" */
  name: string;
  color: string;
  /** null = the level picked for everyone (ball dynamics) */
  assist: AssistLevel | null;
};

export type RoundSetup = {
  players: RoundPlayer[];
  mulligans: boolean;
  strokeCap: StrokeCap;
  timeOfDay: TimeOfDay;
  /** true once the player has chosen the time of day themselves */
  timeOfDayPicked?: boolean;
  /** course characters and props in play: robots, zombies, mushrooms, boost pads ... */
  characters: boolean;
  /** players on the family rules tee off from a forward tee, as juniors do on a real course */
  familyTees: boolean;
  /** stroke play, skins or hole play (golfFormats.ts); with one player a round is always stroke play */
  format: GolfFormat;
};

const STORAGE_KEY = "swingworld.roundSetup";

function defaults(): RoundSetup {
  return {
    players: [0, 1, 2, 3].map((i) => ({ name: "", color: PLAYER_COLORS[i], assist: null })),
    mulligans: true,
    strokeCap: "auto",
    // golden hour: long shadows over the fairway are what make it look alive
    timeOfDay: "evening",
    characters: true,
    familyTees: true,
    format: "stroke",
  };
}

function sanitize(raw: unknown): RoundSetup {
  const d = defaults();
  if (typeof raw !== "object" || raw === null) return d;
  const r = raw as Partial<RoundSetup>;
  if (Array.isArray(r.players)) {
    for (let i = 0; i < 4; i++) {
      const p = r.players[i] as Partial<RoundPlayer> | undefined;
      if (!p) continue;
      if (typeof p.name === "string") d.players[i].name = p.name.slice(0, 16);
      if (typeof p.color === "string" && /^#[0-9a-fA-F]{6}$/.test(p.color)) d.players[i].color = p.color;
      if (p.assist === null || ASSIST_LEVELS.includes(p.assist as AssistLevel)) d.players[i].assist = (p.assist as AssistLevel | null) ?? null;
    }
  }
  if (typeof r.mulligans === "boolean") d.mulligans = r.mulligans;
  if (STROKE_CAPS.includes(r.strokeCap as StrokeCap)) d.strokeCap = r.strokeCap as StrokeCap;
  // (a stored time of day counts only once the player has picked one since the golden-hour default
  // came in; before that every stored value was just the old default)
  if (r.timeOfDayPicked === true && TIMES_OF_DAY.includes(r.timeOfDay as TimeOfDay)) {
    d.timeOfDay = r.timeOfDay as TimeOfDay;
    d.timeOfDayPicked = true;
  }
  if (typeof r.characters === "boolean") d.characters = r.characters;
  if (typeof r.familyTees === "boolean") d.familyTees = r.familyTees;
  if (GOLF_FORMATS.includes(r.format as GolfFormat)) d.format = r.format as GolfFormat;
  return d;
}

function load(): RoundSetup {
  try {
    if (typeof window === "undefined" || !window.localStorage) return defaults();
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? sanitize(JSON.parse(raw)) : defaults();
  } catch {
    return defaults();
  }
}

let current = load();
const listeners = new Set<(s: RoundSetup) => void>();

export function getRoundSetup(): RoundSetup {
  return current;
}

export function setRoundSetup(patch: Partial<Omit<RoundSetup, "players">>): RoundSetup {
  current = sanitize({ ...current, ...patch });
  save();
  return current;
}

export function setRoundPlayer(index: number, patch: Partial<RoundPlayer>): RoundSetup {
  if (index < 0 || index > 3) return current;
  const players = current.players.map((p, i) => (i === index ? { ...p, ...patch } : p));
  current = sanitize({ ...current, players });
  save();
  return current;
}

function save(): void {
  try {
    if (typeof window !== "undefined" && window.localStorage) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
  } catch {
    // ignore storage restrictions
  }
  listeners.forEach((fn) => fn(current));
}

export function onRoundSetupChange(fn: (s: RoundSetup) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Forgiveness level of player `index`: their own if one was picked, otherwise the level set for everyone. */
export function playerAssistLevel(index: number): AssistLevel {
  return current.players[index]?.assist ?? getBallDynamics().assist;
}

/**
 * How far from the green a player on the family rules tees off, as a share of the hole (1 = the
 * tee itself). A full-size par 4 is 400 m: eight shots for a seven-year-old from the back tee,
 * three or four from the forward tee — the same idea as the red and junior tees of a real course.
 */
export function familyTeeShare(par: number, level: AssistLevel): number {
  if (level < 3) return 1;
  const base = par <= 3 ? 0.7 : par === 4 ? 0.5 : 0.45;
  return base * (level === 3 ? 1 : level === 4 ? 0.85 : 0.7);
}

/** Name of player `index` as entered, or null to keep the default "Spelare N". */
export function playerName(index: number): string | null {
  const n = current.players[index]?.name.trim();
  return n ? n : null;
}

/** Strokes over par at which a hole is conceded. */
export function strokeCapOverPar(familyRules: boolean): number {
  return current.strokeCap === "auto" ? (familyRules ? 4 : 5) : current.strokeCap;
}
