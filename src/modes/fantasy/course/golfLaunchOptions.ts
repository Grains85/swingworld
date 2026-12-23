import { isKidsMode } from "../../../core/playerProfile";
import type { WindMode } from "./courseWind";

/**
 * Shared launch options set by the GSPro-style Golf Course Selector
 * and consumed when any 18-hole FantasyCourseMode or DrivingRangeMode starts.
 */

export type GimmeDistanceM = 0 | 1.5 | 2.0 | 3.0;

export type GolfLaunchOptions = {
  playerCount: number; // 1..4
  startHole: number; // 1..18
  windMode: WindMode;
  gimmeDistanceM: GimmeDistanceM;
};

let windOverridden = false;
let gimmeOverridden = false;

let currentOptions: GolfLaunchOptions = {
  playerCount: 1,
  startHole: 1,
  windMode: "calm",
  gimmeDistanceM: 3.0,
};

export function getDefaultWindMode(): WindMode {
  return isKidsMode() ? "calm" : "breeze";
}

export function getDefaultGimmeDistance(): GimmeDistanceM {
  return isKidsMode() ? 3.0 : 2.0;
}

export function getGolfLaunchOptions(): GolfLaunchOptions {
  return {
    playerCount: currentOptions.playerCount,
    startHole: currentOptions.startHole,
    windMode: windOverridden ? currentOptions.windMode : getDefaultWindMode(),
    gimmeDistanceM: gimmeOverridden ? currentOptions.gimmeDistanceM : getDefaultGimmeDistance(),
  };
}

export function setGolfLaunchOptions(patch: Partial<GolfLaunchOptions>): GolfLaunchOptions {
  if (typeof patch.playerCount === "number" && Number.isFinite(patch.playerCount)) {
    currentOptions.playerCount = Math.max(1, Math.min(4, Math.round(patch.playerCount)));
  }
  if (typeof patch.startHole === "number" && Number.isFinite(patch.startHole)) {
    currentOptions.startHole = Math.max(1, Math.min(18, Math.round(patch.startHole)));
  }
  if (patch.windMode === "calm" || patch.windMode === "breeze" || patch.windMode === "windy") {
    currentOptions.windMode = patch.windMode;
    windOverridden = true;
  }
  if (
    patch.gimmeDistanceM === 0 ||
    patch.gimmeDistanceM === 1.5 ||
    patch.gimmeDistanceM === 2.0 ||
    patch.gimmeDistanceM === 3.0
  ) {
    currentOptions.gimmeDistanceM = patch.gimmeDistanceM;
    gimmeOverridden = true;
  }
  return getGolfLaunchOptions();
}

export function resetGolfLaunchDefaultsForProfile(): void {
  windOverridden = false;
  gimmeOverridden = false;
}
