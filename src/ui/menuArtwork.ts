import { isKidsMode, type PlayerProfile } from "../core/playerProfile";

export type MenuThemeMeta = {
  id: string;
  accent: string;
};

const ASSET_BASE = "/assets/menu";
const BACKDROP_BASE = "/assets/backdrops";
/** One set of menu pictures for everyone, all in the same light (made by scripts/grade-menu-art.py). */
const SHARED = "shared";

export type BackdropCategoryId = "world" | "fantasy-golf" | "sports" | "robot-zombie" | "pony-world";

const BACKDROP_CATEGORY_MAP: Record<string, BackdropCategoryId> = {
  world: "world",
  "fantasy-golf": "fantasy-golf",
  "magic-golf": "fantasy-golf",
  "dino-safari": "fantasy-golf",
  "pirate-island": "fantasy-golf",
  "space-hop": "fantasy-golf",
  "candy-land": "fantasy-golf",
  "minecraft-golf": "fantasy-golf",
  "pvz-golf": "fantasy-golf",
  "giant-garden": "fantasy-golf",
  "horse-golf": "fantasy-golf",
  "robot-golf": "fantasy-golf",
  "autumn-ridge": "fantasy-golf",
  "pebble-beach": "fantasy-golf",
  "st-andrews": "fantasy-golf",
  "galekin-minecraft": "fantasy-golf",
  "driving-range": "fantasy-golf",
  sports: "sports",
  "goal-shots": "sports",
  football: "sports",
  bandy: "sports",
  hockey: "sports",
  bowling: "sports",
  blocks: "sports",
  "duck-hunt": "sports",
  "bubble-shooter": "sports",
  "mini-golf": "sports",
  dart: "sports",
  bullseye: "sports",
  "robot-zombie": "robot-zombie",
  train: "robot-zombie",
  robotfaltet: "robot-zombie",
  "hyper-rail": "robot-zombie",
  zombietaget: "robot-zombie",
  "garden-3d": "robot-zombie",
  "garden-board": "robot-zombie",
  tradgardskriget: "robot-zombie",
  "lost-temple": "robot-zombie",
  "dust2-awp": "robot-zombie",
  "boss-battle": "robot-zombie",
  "pony-world": "pony-world",
  pony: "pony-world",
  "runt-hagen": "pony-world",
  knattecupen: "pony-world",
  hopptavling: "pony-world",
  galopplopp: "pony-world",
  guldapplejakt: "pony-world",
  ponnyspa: "pony-world",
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
  "goal-shots",
  "football",
  "bandy",
  "hockey",
  "bowling",
  "blocks",
  "train",
  "robotfaltet",
  "hyper-rail",
  "zombietaget",
  "garden-3d",
  "tradgardskriget",
  "lost-temple",
  "dust2-awp",
  "duck-hunt",
  "bubble-shooter",
  "mini-golf",
  "dart",
  "bullseye",
  "fantasy-golf",
  "magic-golf",
  "dino-safari",
  "pirate-island",
  "space-hop",
  "candy-land",
  "minecraft-golf",
  "pvz-golf",
  "giant-garden",
  "horse-golf",
  "robot-golf",
  "autumn-ridge",
  "pebble-beach",
  "st-andrews",
  "galekin-minecraft",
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
  sports: { id: "sports", accent: "#22c55e" },
  "goal-shots": { id: "goal-shots", accent: "#22c55e" },
  football: { id: "football", accent: "#22c55e" },
  bandy: { id: "bandy", accent: "#ef4444" },
  hockey: { id: "hockey", accent: "#38bdf8" },
  bowling: { id: "bowling", accent: "#f59e0b" },
  blocks: { id: "blocks", accent: "#f59e0b" },
  "robot-zombie": { id: "robot-zombie", accent: "#38bdf8" },
  train: { id: "train", accent: "#38bdf8" },
  robotfaltet: { id: "robotfaltet", accent: "#f97316" },
  "hyper-rail": { id: "hyper-rail", accent: "#ff7518" },
  zombietaget: { id: "zombietaget", accent: "#22c55e" },
  "garden-3d": { id: "garden-3d", accent: "#86efac" },
  tradgardskriget: { id: "tradgardskriget", accent: "#84cc16" },
  "lost-temple": { id: "lost-temple", accent: "#38bdf8" },
  "dust2-awp": { id: "dust2-awp", accent: "#eab308" },
  "fantasy-golf": { id: "fantasy-golf", accent: "#facc15" },
  "magic-golf": { id: "magic-golf", accent: "#facc15" },
  "dino-safari": { id: "dino-safari", accent: "#4ade80" },
  "pirate-island": { id: "pirate-island", accent: "#38bdf8" },
  "space-hop": { id: "space-hop", accent: "#c084fc" },
  "candy-land": { id: "candy-land", accent: "#f472b6" },
  "minecraft-golf": { id: "minecraft-golf", accent: "#4ade80" },
  "pvz-golf": { id: "pvz-golf", accent: "#a3e635" },
  "giant-garden": { id: "giant-garden", accent: "#f97316" },
  "horse-golf": { id: "horse-golf", accent: "#fbbf24" },
  "autumn-ridge": { id: "autumn-ridge", accent: "#d97706" },
  "pebble-beach": { id: "pebble-beach", accent: "#0ea5e9" },
  "st-andrews": { id: "st-andrews", accent: "#10b981" },
  "galekin-minecraft": { id: "galekin-minecraft", accent: "#10b981" },
  "robot-golf": { id: "robot-golf", accent: "#06b6d4" },
  "driving-range": { id: "driving-range", accent: "#38bdf8" },
  "boss-battle": { id: "boss-battle", accent: "#f97316" },
  "duck-hunt": { id: "duck-hunt", accent: "#ffc447" },
  "bubble-shooter": { id: "bubble-shooter", accent: "#35e0c2" },
  "mini-golf": { id: "mini-golf", accent: "#4ade80" },
  dart: { id: "dart", accent: "#d6a64f" },
  bullseye: { id: "bullseye", accent: "#e53935" },
};

function resolveAssetId(id: string): string {
  return ART_IDS.has(id) ? id : "world";
}

function resolveProfile(profile?: PlayerProfile): PlayerProfile {
  return profile ?? (isKidsMode() ? "kids" : "adult");
}

/** The golf courses keep two previews each, one for kids and one for adults. */
function isCourse(id: string): boolean {
  return id !== "fantasy-golf" && BACKDROP_CATEGORY_MAP[id] === "fantasy-golf";
}

export function getThemeMeta(id: string): MenuThemeMeta {
  return THEMES[id] ?? THEMES.world;
}

export function getFallbackArtUrl(id: string): string {
  return `${ASSET_BASE}/${resolveAssetId(id)}.webp`;
}

export function getCardArtUrl(id: string, profile?: PlayerProfile): string {
  return `${ASSET_BASE}/${isCourse(id) ? resolveProfile(profile) : SHARED}/${resolveAssetId(id)}.webp`;
}

/** Golf courses (and the driving range) with their own full-HD 1920x1080 loading picture in /assets/loading. */
const LOADING_ART_IDS = new Set([
  "autumn-ridge", "pebble-beach", "st-andrews", "driving-range",
  "magic-golf", "dino-safari", "pirate-island", "space-hop", "candy-land", "minecraft-golf",
  "pvz-golf", "giant-garden", "galekin-minecraft", "robot-golf", "horse-golf",
]);

/** The loading page's picture: the crisp full-HD course view when there is one, else the menu preview. */
export function getLoadingArtUrl(id: string): string {
  return LOADING_ART_IDS.has(id) ? `/assets/loading/${id}.webp` : getCardArtUrl(id);
}

export function resolveBackdropCategory(id: string): BackdropCategoryId {
  return BACKDROP_CATEGORY_MAP[id] ?? "world";
}

export function getBackdropUrl(id: string): string {
  return `${BACKDROP_BASE}/${SHARED}/${resolveBackdropCategory(id)}.webp`;
}

export const getMenuArtwork = getCardArtUrl;
export const getCourseArtwork = getCardArtUrl;
