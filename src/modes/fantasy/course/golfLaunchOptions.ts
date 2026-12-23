import { isKidsMode } from "../../../core/playerProfile";
import type { WindMode } from "./courseWind";

/**
 * Shared launch options set by the GSPro-style Golf Course Selector
 * and consumed when any 18-hole FantasyCourseMode or DrivingRangeMode starts.
 */

export type GimmeDistanceM = 0 | 1.5 | 2.0 | 3.0;
export type VisualStyle = "cartoon" | "realistic";
/** Season of the Realistic renderer (foliage colour, leaf litter, rough). */
export type Season = "summer" | "autumn";

export type GolfLaunchOptions = {
  playerCount: number; // 1..4
  startHole: number; // 1..18
  windMode: WindMode;
  gimmeDistanceM: GimmeDistanceM;
  visualStyle: VisualStyle;
};

const VISUAL_STYLE_STORAGE_KEY = "swingworld.visualStyle";

function readStoredVisualStyle(): VisualStyle | null {
  try {
    if (typeof window === "undefined" || !window.localStorage) return null;
    const raw = window.localStorage.getItem(VISUAL_STYLE_STORAGE_KEY);
    if (raw === "cartoon" || raw === "realistic") return raw;
  } catch {
    // ignore storage restrictions
  }
  return null;
}

function writeStoredVisualStyle(style: VisualStyle): void {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.setItem(VISUAL_STYLE_STORAGE_KEY, style);
    }
  } catch {
    // ignore storage restrictions
  }
}

const SEASON_STORAGE_KEY = "swingworld.season";

function readStoredSeason(): Season | null {
  try {
    if (typeof window === "undefined" || !window.localStorage) return null;
    const raw = window.localStorage.getItem(SEASON_STORAGE_KEY);
    if (raw === "summer" || raw === "autumn") return raw;
  } catch {
    // ignore storage restrictions
  }
  return null;
}

let seasonOverride: Season | null = readStoredSeason();

/** The player's chosen season, or `fallback` (the course's natural season) when none was picked. */
export function getSeason(fallback: Season = "autumn"): Season {
  return seasonOverride ?? fallback;
}

export function setSeason(season: Season): Season {
  if (season !== "summer" && season !== "autumn") return getSeason();
  seasonOverride = season;
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.setItem(SEASON_STORAGE_KEY, season);
    }
  } catch {
    // ignore storage restrictions
  }
  return season;
}

let windOverridden = false;
let gimmeOverridden = false;
const storedStyle = readStoredVisualStyle();
let visualStyleOverridden = storedStyle !== null;

const visualStyleListeners = new Set<(style: VisualStyle) => void>();

let currentOptions: GolfLaunchOptions = {
  playerCount: 1,
  startHole: 1,
  windMode: "calm",
  gimmeDistanceM: 3.0,
  visualStyle: storedStyle ?? "cartoon",
};

export function getDefaultWindMode(): WindMode {
  return isKidsMode() ? "calm" : "breeze";
}

export function getDefaultGimmeDistance(): GimmeDistanceM {
  return isKidsMode() ? 3.0 : 2.0;
}

export function getDefaultVisualStyle(): VisualStyle {
  return isKidsMode() ? "cartoon" : "realistic";
}

export function hasExplicitVisualStyle(): boolean {
  return visualStyleOverridden;
}

export function getVisualStyle(): VisualStyle {
  return visualStyleOverridden ? currentOptions.visualStyle : getDefaultVisualStyle();
}

export function setVisualStyle(style: VisualStyle): VisualStyle {
  if (style !== "cartoon" && style !== "realistic") return getVisualStyle();
  const prev = getVisualStyle();
  currentOptions.visualStyle = style;
  visualStyleOverridden = true;
  writeStoredVisualStyle(style);
  if (prev !== style) {
    visualStyleListeners.forEach((fn) => fn(style));
  }
  return style;
}

export function onVisualStyleChange(fn: (style: VisualStyle) => void): () => void {
  visualStyleListeners.add(fn);
  return () => visualStyleListeners.delete(fn);
}

export function getGolfLaunchOptions(): GolfLaunchOptions {
  return {
    playerCount: currentOptions.playerCount,
    startHole: currentOptions.startHole,
    windMode: windOverridden ? currentOptions.windMode : getDefaultWindMode(),
    gimmeDistanceM: gimmeOverridden ? currentOptions.gimmeDistanceM : getDefaultGimmeDistance(),
    visualStyle: getVisualStyle(),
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
  if (patch.visualStyle === "cartoon" || patch.visualStyle === "realistic") {
    setVisualStyle(patch.visualStyle);
  }
  return getGolfLaunchOptions();
}

export function resetGolfLaunchDefaultsForProfile(): void {
  windOverridden = false;
  gimmeOverridden = false;
}
