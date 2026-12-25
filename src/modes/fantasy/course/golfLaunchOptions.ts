import { isKidsMode } from "../../../core/playerProfile";
import { onlyLookOf, type CourseThemeId } from "./courseTypes";
import type { WindMode } from "./courseWind";

/**
 * Shared launch options set by the GSPro-style Golf Course Selector
 * and consumed when any 18-hole FantasyCourseMode or DrivingRangeMode starts.
 */

/** Gimme radius in metres; 0 = off; -1 = no putting: on the green the hole is finished by auto-putt. */
export type GimmeDistanceM = -1 | 0 | 1.5 | 2.0 | 3.0 | 5.0 | 8.0;
export type VisualStyle = "cartoon" | "realistic" | "block";
/** Season of the Realistic renderer (foliage colour, leaf litter, rough). */
export type Season = "summer" | "autumn";
/** Unified 4-way course visual preset shown in the Golf selector & HUD. */
export type CourseLookPreset = "summer" | "autumn" | "cartoon" | "block";

export type GolfLaunchOptions = {
  playerCount: number; // 1..4
  startHole: number; // 1..18
  windMode: WindMode;
  gimmeDistanceM: GimmeDistanceM;
  visualStyle: VisualStyle;
};

/** What a look is picked for: one of the eighteen-hole courses, or the Driving Range. */
export type LookCourseId = CourseThemeId | "driving-range";

/**
 * The look each course opens in. Every course has one: a look picked on one course is not taken
 * along to the next, and a course is back in its own look the next time it is opened.
 */
export const COURSE_DEFAULT_LOOK: Record<LookCourseId, CourseLookPreset> = {
  // the real courses and the range: photoreal, in the season that is theirs
  "pebble-beach": "summer",
  "st-andrews": "summer",
  "autumn-ridge": "autumn",
  "driving-range": "autumn",
  // the worlds are drawn (their set pieces and finds boards are drawn things)
  "magic-golf": "cartoon",
  "dino-safari": "cartoon",
  "pirate-island": "cartoon",
  "space-hop": "cartoon",
  "candy-land": "cartoon",
  "pvz-golf": "cartoon",
  "giant-garden": "cartoon",
  "horse-golf": "cartoon",
  "robot-golf": "cartoon",
  // the block worlds are made of blocks
  "minecraft-golf": "block",
  "galekin-minecraft": "block",
};

/** The look a course opens in, or null for something that is not a course. */
export function getCourseDefaultLook(courseId: string | null): CourseLookPreset | null {
  return courseId !== null && Object.prototype.hasOwnProperty.call(COURSE_DEFAULT_LOOK, courseId)
    ? COURSE_DEFAULT_LOOK[courseId as LookCourseId]
    : null;
}

/** The course the look is shown and picked for: the one highlighted in the list, then the one played. */
let lookCourse: string | null = null;
/** What the player picked for that course. Gone as soon as another course is taken up. */
let pickedStyle: VisualStyle | null = null;
let pickedSeason: Season | null = null;

const visualStyleListeners = new Set<(style: VisualStyle) => void>();
const seasonListeners = new Set<(season: Season) => void>();

// (the look used to be kept between sessions, one for every course; what was kept is thrown away)
try {
  if (typeof window !== "undefined" && window.localStorage) {
    window.localStorage.removeItem("swingworld.visualStyle");
    window.localStorage.removeItem("swingworld.season");
  }
} catch {
  // ignore storage restrictions
}

function defaultSeasonOf(courseId: string | null): Season | null {
  const look = getCourseDefaultLook(courseId);
  return look === "summer" || look === "autumn" ? look : null;
}

/** The season picked for the course in hand, else that course's own, else `fallback`. */
export function getSeason(fallback: Season = "autumn"): Season {
  return pickedSeason ?? defaultSeasonOf(lookCourse) ?? fallback;
}

export function setSeason(season: Season): Season {
  if (season !== "summer" && season !== "autumn") return getSeason();
  const prev = pickedSeason;
  pickedSeason = season;
  if (prev !== season) {
    seasonListeners.forEach((fn) => fn(season));
  }
  return season;
}

export function onSeasonChange(fn: (season: Season) => void): () => void {
  seasonListeners.add(fn);
  return () => seasonListeners.delete(fn);
}

/** Another course (or none) is in hand: what was picked for the last one is dropped. */
function takeUpCourse(courseId: string | null): void {
  if (lookCourse === courseId) return;
  const prevStyle = getVisualStyle();
  const prevSeason = getSeason("summer");
  lookCourse = courseId;
  pickedStyle = null;
  pickedSeason = null;
  const style = getVisualStyle();
  const season = getSeason("summer");
  if (style !== prevStyle) visualStyleListeners.forEach((fn) => fn(style));
  if (season !== prevSeason) seasonListeners.forEach((fn) => fn(season));
}

/**
 * A course is highlighted in the list or about to be played: the look is that course's own, until
 * the player picks another for it. Naming the course already in hand changes nothing.
 */
export function focusCourseLook(courseId: string): void {
  takeUpCourse(courseId);
}

/** The course has been left: the look picked for it is not kept for the next visit. */
export function releaseCourseLook(courseId: string): void {
  if (lookCourse === courseId) takeUpCourse(null);
}

let windOverridden = false;
let gimmeOverridden = false;

let currentOptions: GolfLaunchOptions = {
  playerCount: 1,
  startHole: 1,
  windMode: "calm",
  gimmeDistanceM: 3.0,
  visualStyle: "cartoon", // (not read: the look is the course's, see getVisualStyle)
};

export function getDefaultWindMode(): WindMode {
  // windstill until the players ask for a breeze or wind, in both profiles
  return "calm";
}

export function getDefaultGimmeDistance(): GimmeDistanceM {
  return isKidsMode() ? 3.0 : 2.0;
}

/** The look of something that is not a course with a look of its own. */
export function getDefaultVisualStyle(): VisualStyle {
  return isKidsMode() ? "cartoon" : "realistic";
}

function defaultStyleOf(courseId: string | null): VisualStyle {
  const look = getCourseDefaultLook(courseId);
  if (look === null) return getDefaultVisualStyle();
  return look === "summer" || look === "autumn" ? "realistic" : look;
}

/** The look of the course in hand: its only one, else the one picked for it, else the one it opens in. */
export function getVisualStyle(): VisualStyle {
  return (lookCourse !== null ? onlyLookOf(lookCourse) : null) ?? pickedStyle ?? defaultStyleOf(lookCourse);
}

/** Pick a look for the course in hand (a course with one look only keeps it). */
export function setVisualStyle(style: VisualStyle): VisualStyle {
  if (style !== "cartoon" && style !== "realistic" && style !== "block") return getVisualStyle();
  const prev = getVisualStyle();
  pickedStyle = style;
  const now = getVisualStyle();
  if (prev !== now) {
    visualStyleListeners.forEach((fn) => fn(now));
  }
  return now;
}

export function getCourseLookPreset(fallbackSeason: Season = "summer"): CourseLookPreset {
  const style = getVisualStyle();
  if (style === "block") return "block";
  if (style === "cartoon") return "cartoon";
  return getSeason(fallbackSeason);
}

export function setCourseLookPreset(preset: CourseLookPreset): CourseLookPreset {
  if (preset === "summer" || preset === "autumn") {
    setSeason(preset);
    setVisualStyle("realistic");
  } else if (preset === "block") {
    setVisualStyle("block");
  } else {
    setVisualStyle("cartoon");
  }
  return preset;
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
    patch.gimmeDistanceM === -1 ||
    patch.gimmeDistanceM === 0 ||
    patch.gimmeDistanceM === 1.5 ||
    patch.gimmeDistanceM === 2.0 ||
    patch.gimmeDistanceM === 3.0 ||
    patch.gimmeDistanceM === 5.0 ||
    patch.gimmeDistanceM === 8.0
  ) {
    currentOptions.gimmeDistanceM = patch.gimmeDistanceM;
    gimmeOverridden = true;
  }
  if (patch.visualStyle === "cartoon" || patch.visualStyle === "realistic" || patch.visualStyle === "block") {
    setVisualStyle(patch.visualStyle);
  }
  return getGolfLaunchOptions();
}

export function resetGolfLaunchDefaultsForProfile(): void {
  windOverridden = false;
  gimmeOverridden = false;
}
