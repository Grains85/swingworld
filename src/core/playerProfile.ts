import { clamp, sideFromShot, type ShotEvent } from "./events";
import { MAX_PLAYED_MS, personalBallSpeedMs } from "./players";

export type PlayerProfile = "kids" | "adult";

const STORAGE_KEY = "swingworld.playerProfile";

export type ProfileForgiveness = {
  readonly isKids: boolean;
  readonly hitRadiusScale: number;
  readonly directionScale: number;
  readonly sidespinScale: number;
};

const ADULT_FORGIVENESS: ProfileForgiveness = Object.freeze({
  isKids: false,
  hitRadiusScale: 1.0,
  directionScale: 1.0,
  sidespinScale: 1.0,
});

const KIDS_FORGIVENESS: ProfileForgiveness = Object.freeze({
  isKids: true,
  hitRadiusScale: 1.38,
  directionScale: 0.58,
  sidespinScale: 0.42,
});

function detectInitialProfile(): PlayerProfile {
  if (typeof window === "undefined") return "kids";
  try {
    const param = new URLSearchParams(window.location.search).get("profile");
    if (param === "kids" || param === "adult") return param;
  } catch {
    // ignore
  }
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === "kids" || saved === "adult") return saved;
  } catch {
    // ignore
  }
  return "kids";
}

let currentProfile: PlayerProfile = detectInitialProfile();
const listeners = new Set<(profile: PlayerProfile) => void>();

export function syncProfileDom(profile: PlayerProfile = currentProfile): void {
  // Menu and course controls stay in the same places for every seat.
  const kind = typeof document !== "undefined" ? document.body?.dataset?.modeKind : undefined;
  if (kind === "menu" || kind === "golf") profile = "adult";
  if (typeof document === "undefined") return;
  if (document.documentElement?.dataset) document.documentElement.dataset.profile = profile;
  if (document.body?.dataset) {
    document.body.dataset.profile = profile;
  } else if (typeof document.addEventListener === "function") {
    document.addEventListener("DOMContentLoaded", () => {
      if (document.body?.dataset) syncProfileDom();
    }, { once: true });
  }
}
syncProfileDom(currentProfile);

export function getPlayerProfile(): PlayerProfile {
  return currentProfile;
}

export function isKidsMode(): boolean {
  return currentProfile === "kids";
}

export function setPlayerProfile(next: PlayerProfile): void {
  if (next !== "kids" && next !== "adult") return;
  if (next === currentProfile) return;
  currentProfile = next;
  syncProfileDom(next);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore
    }
  }
  for (const fn of listeners) fn(next);
}

export function togglePlayerProfile(): PlayerProfile {
  const next: PlayerProfile = currentProfile === "kids" ? "adult" : "kids";
  setPlayerProfile(next);
  return next;
}

export function onPlayerProfileChange(fn: (profile: PlayerProfile) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function getProfileForgiveness(profile: PlayerProfile = currentProfile): ProfileForgiveness {
  return profile === "kids" ? KIDS_FORGIVENESS : ADULT_FORGIVENESS;
}

function scaleKidsBallSpeedMs(rawMs: number): number {
  const t = clamp((rawMs - 10) / 40, 0, 1);
  const smooth = t * t * (3 - 2 * t);
  const mult = 1.82 - (1.82 - 1.05) * smooth;
  const boosted = rawMs * mult;
  const withFloor = rawMs >= 3 ? Math.max(boosted, 16) : boosted;
  return clamp(withFloor, 0.4, 72);
}

/** How hard the player who swung usually swings, and what such a swing is played as (see core/players.ts). */
export type PersonalScale = { referenceMs: number; targetMs: number };

/**
 * @param personal the measured swing of the player whose shot this is, when there is one: with the
 *   Barn profile on, the shot is then played by that player's own yardstick (their usual swing goes
 *   as far as the hardest hitter's at the screen) and never shorter than the profile's general lift.
 *   The Vuxen profile plays every shot exactly as measured, calibrated or not.
 */
export function applyPlayerProfileToShot(
  event: ShotEvent,
  profile: PlayerProfile = currentProfile,
  personal: PersonalScale | null = null,
): ShotEvent {
  if (profile !== "kids") return event;

  const forgiveness = KIDS_FORGIVENESS;
  let speed = clamp(0.32 + event.speed * 0.92, 0.4, 0.98);
  let ballSpeedMs =
    event.ballSpeedMs !== undefined ? scaleKidsBallSpeedMs(event.ballSpeedMs) : undefined;
  let personalLift = false;
  if (personal && event.ballSpeedMs !== undefined && ballSpeedMs !== undefined) {
    const own = clamp(personalBallSpeedMs(event.ballSpeedMs, personal.referenceMs, personal.targetMs), 0.4, MAX_PLAYED_MS);
    if (own > ballSpeedMs) {
      personalLift = true;
      ballSpeedMs = own;
      // the 0..1 strength the simpler games read follows the ball speed (70 m/s is full strength)
      speed = Math.max(speed, clamp(own / 70, 0.4, 0.98));
    }
  }

  let totalDistance = event.totalDistance;
  if (totalDistance !== undefined) {
    const ratio =
      ballSpeedMs !== undefined && event.ballSpeedMs !== undefined && event.ballSpeedMs > 0.1
        ? ballSpeedMs / event.ballSpeedMs
        : speed / Math.max(event.speed, 0.12);
    // (A measured distance grows faster than the speed the ball left with: without drag by its
    // square, at a full swing's speed by less. A swing played by the player's own yardstick has its
    // measured distance scaled by the power 1.6, which takes a 15 m swing lifted to a grown-up's
    // speed to about 200 m, in step with how the ball then flies; the profile's general lift keeps
    // the plain ratio it always had.)
    totalDistance = Math.max(0, totalDistance * (personalLift ? Math.min(40, Math.pow(Math.max(1, ratio), 1.6)) : clamp(ratio, 1.0, 2.5)));
  }

  let launchAngle = event.launchAngle;
  if (launchAngle !== undefined && launchAngle < 0.14) {
    launchAngle = Math.max(launchAngle + (0.16 - launchAngle) * 0.55, 0.10);
  }
  const loft = Math.max(event.loft, 0.28);

  const direction = clamp(event.direction * forgiveness.directionScale, -1.1, 1.1);
  const sidespinRpm =
    event.sidespinRpm !== undefined
      ? clamp(event.sidespinRpm * forgiveness.sidespinScale, -8000, 8000)
      : undefined;
  const side = event.side === "unknown" ? "unknown" : sideFromShot(direction);

  return {
    ...event,
    speed,
    ballSpeedMs,
    totalDistance,
    launchAngle,
    loft,
    direction,
    sidespinRpm,
    side,
  };
}
