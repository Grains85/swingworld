/**
 * Shared launch options set by the GSPro-style Golf Course Selector
 * and consumed when any 18-hole FantasyCourseMode starts.
 */

export type GolfLaunchOptions = {
  playerCount: number; // 1..4
  startHole: number; // 1..18
};

let currentOptions: GolfLaunchOptions = {
  playerCount: 1,
  startHole: 1,
};

export function getGolfLaunchOptions(): GolfLaunchOptions {
  return { ...currentOptions };
}

export function setGolfLaunchOptions(patch: Partial<GolfLaunchOptions>): GolfLaunchOptions {
  if (typeof patch.playerCount === "number" && Number.isFinite(patch.playerCount)) {
    currentOptions.playerCount = Math.max(1, Math.min(4, Math.round(patch.playerCount)));
  }
  if (typeof patch.startHole === "number" && Number.isFinite(patch.startHole)) {
    currentOptions.startHole = Math.max(1, Math.min(18, Math.round(patch.startHole)));
  }
  return getGolfLaunchOptions();
}
