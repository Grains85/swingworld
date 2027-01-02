import { getCourseDefaultLook, type CourseLookPreset } from "../modes/fantasy/course/golfLaunchOptions";
export type MenuThemeMeta = {
  id: string;
  accent: string;
};

const ASSET_BASE = "/assets/menu";
type PlayerProfile = "adult" | "kids";

export type BackdropCategoryId = "world" | "fantasy-golf" | "sports" | "robot-zombie" | "pony-world";

const BACKDROP_CATEGORY_MAP: Record<string, BackdropCategoryId> = {
  world: "world",
  "fantasy-golf": "fantasy-golf",
  "wind-gate": "fantasy-golf",
  "magic-golf": "fantasy-golf",
  "dino-safari": "fantasy-golf",
  "pirate-island": "fantasy-golf",
  "space-hop": "fantasy-golf",
  "candy-land": "fantasy-golf",
  "block-valley": "fantasy-golf",
  "zombie-garden": "fantasy-golf",
  "giant-garden": "fantasy-golf",
  "horse-golf": "fantasy-golf",
  "robot-golf": "fantasy-golf",
  "autumn-ridge": "fantasy-golf",
  "cliff-coast": "fantasy-golf",
  "old-heath": "fantasy-golf",
  "block-kingdom": "fantasy-golf",
  "driving-range": "fantasy-golf",
  sports: "sports",
  "goal-shots": "sports",
  football: "sports",
  bandy: "sports",
  hockey: "sports",
  bowling: "sports",
  blocks: "sports",
  "blockkaos-story": "sports",
  "blockkaos-bomb": "sports",
  "blockkaos-range": "sports",
  "duck-pond": "sports",
  "bubble-shooter": "sports",
  "mini-golf": "sports",
  dart: "sports",
  bullseye: "sports",
  "robot-zombie": "robot-zombie",
  train: "robot-zombie",
  robotfaltet: "robot-zombie",
  zombietaget: "robot-zombie",
  "garden-3d": "robot-zombie",
  "garden-adventure": "robot-zombie",
  "garden-board": "robot-zombie",
  tradgardskriget: "robot-zombie",
  "crystal-front": "robot-zombie",
  "desert-marksman": "robot-zombie",
  "boss-battle": "robot-zombie",
  "pony-world": "pony-world",
  pony: "pony-world",
  "runt-hagen": "pony-world",
  knattecupen: "pony-world",
  hopptavling: "pony-world",
  galopplopp: "pony-world",
  guldapplejakt: "pony-world",
  ponnyspa: "pony-world",
  "horse-day": "pony-world",
  "horse-walk": "pony-world",
};

const ART_IDS = new Set([
  "world",
  "pony-world",
  "sports",
  "robot-zombie",
  "pony",
  "runt-hagen",
  "knattecupen",
  "hopptavling",
  "galopplopp",
  "guldapplejakt",
  "ponnyspa",
  "horse-walk",
  "goal-shots",
  "football",
  "bandy",
  "hockey",
  "bowling",
  "blocks",
  "blockkaos-story",
  "blockkaos-bomb",
  "blockkaos-range",
  "train",
  "robotfaltet",
  "zombietaget",
  "garden-3d",
  "garden-adventure",
  "tradgardskriget",
  "crystal-front",
  "desert-marksman",
  "duck-pond",
  "bubble-shooter",
  "mini-golf",
  "dart",
  "bullseye",
  "fantasy-golf",
  "wind-gate",
  "magic-golf",
  "dino-safari",
  "pirate-island",
  "space-hop",
  "candy-land",
  "block-valley",
  "zombie-garden",
  "giant-garden",
  "horse-golf",
  "robot-golf",
  "autumn-ridge",
  "cliff-coast",
  "old-heath",
  "block-kingdom",
  "driving-range",
  "boss-battle",
]);

const THEMES: Record<string, MenuThemeMeta> = {
  world: { id: "world", accent: "#1d8cf8" },
  "pony-world": { id: "pony-world", accent: "#e5a93c" },
  pony: { id: "pony", accent: "#e5a93c" },
  "runt-hagen": { id: "runt-hagen", accent: "#84cc16" },
  knattecupen: { id: "knattecupen", accent: "#ef4444" },
  hopptavling: { id: "hopptavling", accent: "#38bdf8" },
  galopplopp: { id: "galopplopp", accent: "#f97316" },
  guldapplejakt: { id: "guldapplejakt", accent: "#eab308" },
  ponnyspa: { id: "ponnyspa", accent: "#38bdf8" },
  "horse-day": { id: "pony-world", accent: "#e5a93c" },
  "horse-walk": { id: "horse-walk", accent: "#22c55e" },
  sports: { id: "sports", accent: "#22c55e" },
  "goal-shots": { id: "goal-shots", accent: "#22c55e" },
  football: { id: "football", accent: "#22c55e" },
  bandy: { id: "bandy", accent: "#ef4444" },
  hockey: { id: "hockey", accent: "#38bdf8" },
  bowling: { id: "bowling", accent: "#f59e0b" },
  blocks: { id: "blocks", accent: "#f59e0b" },
  "blockkaos-story": { id: "blockkaos-story", accent: "#22c55e" },
  "blockkaos-bomb": { id: "blockkaos-bomb", accent: "#ef4444" },
  "blockkaos-range": { id: "blockkaos-range", accent: "#38bdf8" },
  "robot-zombie": { id: "robot-zombie", accent: "#38bdf8" },
  train: { id: "train", accent: "#38bdf8" },
  robotfaltet: { id: "robotfaltet", accent: "#f97316" },
  zombietaget: { id: "zombietaget", accent: "#22c55e" },
  "garden-3d": { id: "garden-3d", accent: "#86efac" },
  "garden-adventure": { id: "garden-adventure", accent: "#fbbf24" },
  tradgardskriget: { id: "tradgardskriget", accent: "#84cc16" },
  "crystal-front": { id: "crystal-front", accent: "#38bdf8" },
  "desert-marksman": { id: "desert-marksman", accent: "#eab308" },
  "fantasy-golf": { id: "fantasy-golf", accent: "#facc15" },
  "wind-gate": { id: "wind-gate", accent: "#67e8f9" },
  "magic-golf": { id: "magic-golf", accent: "#facc15" },
  "dino-safari": { id: "dino-safari", accent: "#4ade80" },
  "pirate-island": { id: "pirate-island", accent: "#38bdf8" },
  "space-hop": { id: "space-hop", accent: "#c084fc" },
  "candy-land": { id: "candy-land", accent: "#f472b6" },
  "block-valley": { id: "block-valley", accent: "#4ade80" },
  "zombie-garden": { id: "zombie-garden", accent: "#a3e635" },
  "giant-garden": { id: "giant-garden", accent: "#f97316" },
  "horse-golf": { id: "horse-golf", accent: "#fbbf24" },
  "autumn-ridge": { id: "autumn-ridge", accent: "#d97706" },
  "cliff-coast": { id: "cliff-coast", accent: "#0ea5e9" },
  "old-heath": { id: "old-heath", accent: "#f472b6" },
  "block-kingdom": { id: "block-kingdom", accent: "#10b981" },
  "robot-golf": { id: "robot-golf", accent: "#06b6d4" },
  "driving-range": { id: "driving-range", accent: "#38bdf8" },
  "boss-battle": { id: "boss-battle", accent: "#f97316" },
  "duck-pond": { id: "duck-pond", accent: "#ffc447" },
  "bubble-shooter": { id: "bubble-shooter", accent: "#35e0c2" },
  "mini-golf": { id: "mini-golf", accent: "#4ade80" },
  dart: { id: "dart", accent: "#d6a64f" },
  bullseye: { id: "bullseye", accent: "#e53935" },
};

function resolveAssetId(id: string): string {
  if (id === "horse-day") return "pony-world";
  return ART_IDS.has(id) ? id : "world";
}

export function getThemeMeta(id: string): MenuThemeMeta {
  return THEMES[id] ?? THEMES.world;
}

export function getFallbackArtUrl(id: string): string {
  if (id === "wind-gate") return "/assets/menu/wind-gate.svg";
  return `${ASSET_BASE}/${resolveAssetId(id)}.webp`;
}

// Loading screens use gameplay. Menu backdrops share the focused card artwork.
const covers = new Map([
  ["world", "cliff-coast"], ["fantasy-golf", "autumn-ridge"], ["sports", "bowling"],
  ["pony-world", "pony"], ["robot-zombie", "robotfaltet"], ["blocks", "blockkaos-story"],
  ["football", "goal-shots"],
]);

function frame(id: string, look?: CourseLookPreset): string {
  if (id === "horse-day") return "runt-hagen";
  const game = covers.get(resolveAssetId(id)) ?? id;
  const preset = getCourseDefaultLook(game);
  return preset && game !== "driving-range" ? game + "-" + (look ?? preset) : game;
}

export function getCardArtUrl(id: string, _profile?: PlayerProfile): string {
  if (id === "wind-gate") return "/assets/covers/wind-gate.webp";
  const key = resolveAssetId(id);
  const cover = key === "football" ? "goal-shots" : key === "world" ? "fantasy-golf" : key;
  return `/assets/covers/${cover}.webp`;
}

export function getLoadingArtUrl(id: string, look?: CourseLookPreset, hole = 1): string {
  const name = frame(id, look);
  // Only Block and Cartoon have a full set of tee captures beyond hole one.
  if ((look === "cartoon" || look === "block") && name === id + "-" + look &&
      Number.isInteger(hole) && hole >= 2 && hole <= 18) {
    return `/assets/play/holes/${name}-h${hole}.webp`;
  }
  return `/assets/play/${name}.webp`;
}

export function resolveBackdropCategory(id: string): BackdropCategoryId {
  return BACKDROP_CATEGORY_MAP[id] ?? "world";
}

export function getBackdropUrl(id: string, _profile?: PlayerProfile): string {
  return getCardArtUrl(id);
}

export const getMenuArtwork = getCardArtUrl;
export const getCourseArtwork = getCardArtUrl;
