import { getPlayerProfile } from "../../../core/playerProfile";

// ============================================================================
// Ball dynamics & forgiveness for the golf courses, set from the in-round menu:
//   gravity      Normal 1.0 g / Arcade 0.75 g / Moon 0.45 g / Heavy 1.2 g
//   assist       five levels from raw launch-monitor physics to a ball that is
//                drawn to the flag (extends the old Barn / Vuxen switch)
//   boost        100 - 160 % ball speed for young players with low ball speed
// Everything here is pure arithmetic on launch values and velocities, so the
// rules can be tested without a browser; FantasyCourseMode only calls it.
// ============================================================================

export type GravityPreset = "normal" | "arcade" | "moon" | "heavy";
export type AssistLevel = 1 | 2 | 3 | 4 | 5;

export const GRAVITY_PRESETS: readonly GravityPreset[] = ["normal", "arcade", "moon", "heavy"];
export const GRAVITY_SCALE: Record<GravityPreset, number> = { normal: 1.0, arcade: 0.75, moon: 0.45, heavy: 1.2 };
export const ASSIST_LEVELS: readonly AssistLevel[] = [1, 2, 3, 4, 5];
export const BOOST_STEPS: readonly number[] = [100, 115, 130, 145, 160];

export type AssistProfile = {
  level: AssistLevel;
  /** Share of the measured launch direction (and side spin) that is kept: 1 = raw, 0.1 = almost dead straight. */
  directionKeep: number;
  sidespinKeep: number;
  /** The family rules of the old Barn mode: free drops, a wider cup, the gentle speed lift, kinder lies. */
  kidsRules: boolean;
  /** Largest lift in ball speed given to a shot that would otherwise finish short of the flag (1 = none). */
  carryAssistMax: number;
  /** Strength of the pull towards the flag while the ball flies and rolls (0 = none). */
  magnet: number;
  /** Radius around the cup inside which a slow enough ball drops (m); 0 = use the game's own value. */
  captureRadiusM: number;
};

const PROFILES: Record<AssistLevel, AssistProfile> = {
  1: { level: 1, directionKeep: 1.0, sidespinKeep: 1.0, kidsRules: false, carryAssistMax: 1, magnet: 0, captureRadiusM: 0 },
  2: { level: 2, directionKeep: 0.8, sidespinKeep: 0.7, kidsRules: false, carryAssistMax: 1, magnet: 0, captureRadiusM: 0 },
  3: { level: 3, directionKeep: 0.58, sidespinKeep: 0.42, kidsRules: true, carryAssistMax: 1, magnet: 0, captureRadiusM: 0 },
  4: { level: 4, directionKeep: 0.3, sidespinKeep: 0.2, kidsRules: true, carryAssistMax: 1.3, magnet: 0, captureRadiusM: 1.3 },
  5: { level: 5, directionKeep: 0.1, sidespinKeep: 0.05, kidsRules: true, carryAssistMax: 1.45, magnet: 1, captureRadiusM: 2.4 },
};

export function assistProfile(level: AssistLevel): AssistProfile {
  return PROFILES[level] ?? PROFILES[1];
}

export type BallDynamics = { gravity: GravityPreset; assist: AssistLevel; boostPct: number };

const STORAGE_KEY = "swingworld.ballDynamics";
type Stored = { gravity?: GravityPreset; assist?: AssistLevel | null; boostPct?: number };

function readStored(): Stored {
  try {
    if (typeof window === "undefined" || !window.localStorage) return {};
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const v = JSON.parse(raw) as Stored;
    return typeof v === "object" && v !== null ? v : {};
  } catch {
    return {};
  }
}

const stored = readStored();
let gravity: GravityPreset = GRAVITY_PRESETS.includes(stored.gravity as GravityPreset) ? (stored.gravity as GravityPreset) : "normal";
/** null = follow the Barn / Vuxen switch (Barn -> level 3, Vuxen -> level 1) */
let assistOverride: AssistLevel | null = ASSIST_LEVELS.includes(stored.assist as AssistLevel) ? (stored.assist as AssistLevel) : null;
let boostPct = clampBoost(stored.boostPct ?? 100);
const listeners = new Set<(d: BallDynamics) => void>();

function clampBoost(v: number): number {
  return Number.isFinite(v) ? Math.max(100, Math.min(160, Math.round(v))) : 100;
}

function persist(): void {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ gravity, assist: assistOverride, boostPct }));
    }
  } catch {
    // ignore storage restrictions
  }
}

/** Assist level a player gets when none has been picked: the Barn / Vuxen switch decides. */
export function defaultAssistLevel(): AssistLevel {
  return getPlayerProfile() === "kids" ? 3 : 1;
}

export function getBallDynamics(): BallDynamics {
  return { gravity, assist: assistOverride ?? defaultAssistLevel(), boostPct };
}

export function setBallDynamics(patch: Partial<BallDynamics>): BallDynamics {
  if (patch.gravity && GRAVITY_PRESETS.includes(patch.gravity)) gravity = patch.gravity;
  if (patch.assist && ASSIST_LEVELS.includes(patch.assist)) assistOverride = patch.assist;
  if (typeof patch.boostPct === "number") boostPct = clampBoost(patch.boostPct);
  persist();
  const now = getBallDynamics();
  listeners.forEach((fn) => fn(now));
  return now;
}

export function onBallDynamicsChange(fn: (d: BallDynamics) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export type LaunchValues = { ballSpeedMs: number; launchAngle: number; direction: number; sidespinRpm: number };

/**
 * Apply an assist level and the boost to a launch.
 * @param alreadyKept share of the direction and side spin the shot has already been reduced to on
 *   its way here (the Barn profile straightens every shot to 58 % before any game sees it), so the
 *   levels mean the same thing whichever way the Barn / Vuxen switch stands
 * @param distToPinM distance from the ball to the flag (for the carry assist of levels 4 and 5)
 */
export function applyAssistToLaunch(
  launch: LaunchValues,
  profile: AssistProfile,
  boost: number,
  gravityScale: number,
  distToPinM: number,
  alreadyKept: { direction: number; sidespin: number } = { direction: 1, sidespin: 1 },
): LaunchValues {
  const keep = Math.min(1, profile.directionKeep / Math.max(0.05, alreadyKept.direction));
  const spinKeep = Math.min(1, profile.sidespinKeep / Math.max(0.05, alreadyKept.sidespin));
  let speed = launch.ballSpeedMs * (Math.max(100, Math.min(160, boost)) / 100);
  // full shots only: a putt or a chip is not helped along by a carry estimate
  if (profile.carryAssistMax > 1 && distToPinM > 30) {
    // would it get there? flat-ground carry of a drag-free shot, a touch conservative
    const g = 9.81 * Math.max(0.2, gravityScale);
    const elev = Math.max(0.24, launch.launchAngle);
    const reach = ((speed * speed * Math.sin(2 * elev)) / g) * 0.92;
    if (reach < distToPinM) speed *= Math.min(profile.carryAssistMax, Math.sqrt(distToPinM / Math.max(1, reach)));
  }
  return { ballSpeedMs: speed, launchAngle: launch.launchAngle, direction: launch.direction * keep, sidespinRpm: launch.sidespinRpm * spinKeep };
}

/**
 * Magnet mode: the ball is drawn to the flag. In the air its horizontal velocity is turned towards
 * the flag without adding energy, and reined in over the last metres so it comes down on the cup
 * instead of sailing past. On the ground the pull also keeps it rolling, at a pace that falls with
 * the distance left, until it drops. Mutates and returns `vel`.
 */
export function steerTowardsPin(
  vel: { x: number; y: number; z: number },
  toPinX: number,
  toPinZ: number,
  strength: number,
  h: number,
  grounded = false,
): { x: number; y: number; z: number } {
  if (strength <= 0) return vel;
  const dist = Math.hypot(toPinX, toPinZ);
  if (dist < 0.05) return vel;
  const dx = toPinX / dist;
  const dz = toPinZ / dist;
  let speed = Math.hypot(vel.x, vel.z);
  // pace that still stops at the cup: slow close in, brisk far out
  const cap = 2.2 + dist * 1.35;
  if (grounded) {
    const pull = Math.min(cap, 12);
    if (speed < pull) {
      // drawn along the ground: pick the pace up towards the flag
      const k = 1 - Math.exp(-3 * strength * h);
      vel.x += (dx * pull - vel.x) * k;
      vel.z += (dz * pull - vel.z) * k;
      return vel;
    }
  }
  if (speed < 0.05) return vel;
  // turn the heading towards the flag, harder the closer it is
  const close = 1 - Math.min(1, dist / 30);
  const k = 1 - Math.exp(-(1.8 + 7 * close * close) * strength * h);
  let nx = vel.x / speed + (dx - vel.x / speed) * k;
  let nz = vel.z / speed + (dz - vel.z / speed) * k;
  const nl = Math.hypot(nx, nz) || 1;
  nx /= nl;
  nz /= nl;
  if (speed > cap) speed += (cap - speed) * (1 - Math.exp(-(4 + 6 * close) * strength * h));
  vel.x = nx * speed;
  vel.z = nz * speed;
  return vel;
}
