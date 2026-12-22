import { clamp, sideFromShot, type ShotEvent } from "./events";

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
  if (typeof window === "undefined") return "adult";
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
  return "adult";
}

let currentProfile: PlayerProfile = detectInitialProfile();
const listeners = new Set<(profile: PlayerProfile) => void>();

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

export function applyPlayerProfileToShot(
  event: ShotEvent,
  profile: PlayerProfile = currentProfile,
): ShotEvent {
  if (profile !== "kids") return event;

  const forgiveness = KIDS_FORGIVENESS;
  const speed = clamp(0.32 + event.speed * 0.92, 0.4, 0.98);
  const ballSpeedMs =
    event.ballSpeedMs !== undefined ? scaleKidsBallSpeedMs(event.ballSpeedMs) : undefined;

  let totalDistance = event.totalDistance;
  if (totalDistance !== undefined) {
    const ratio =
      ballSpeedMs !== undefined && event.ballSpeedMs !== undefined && event.ballSpeedMs > 0.1
        ? ballSpeedMs / event.ballSpeedMs
        : speed / Math.max(event.speed, 0.12);
    totalDistance = Math.max(0, totalDistance * clamp(ratio, 1.0, 2.5));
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
