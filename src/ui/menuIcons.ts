import { isKidsMode, type PlayerProfile } from "../core/playerProfile";

type IconKey =
  | "world"
  | "golf"
  | "real-course"
  | "links"
  | "coastal"
  | "autumn"
  | "castle"
  | "magic"
  | "robot"
  | "voxel"
  | "garden"
  | "horse"
  | "dino"
  | "pirate"
  | "space"
  | "candy"
  | "range"
  | "pony-ride"
  | "pony-jump"
  | "pony-race"
  | "pony-apple"
  | "pony-spa"
  | "sports"
  | "football"
  | "bandy"
  | "hockey"
  | "bowling"
  | "dart"
  | "target"
  | "grid"
  | "duck"
  | "bubble"
  | "minigolf"
  | "blocks"
  | "boss"
  | "train"
  | "zombie"
  | "temple"
  | "sniper";

const ID_TO_ICON: Record<string, IconKey> = {
  world: "world",
  "fantasy-golf": "golf",
  "pony-world": "horse",
  sports: "sports",
  "robot-zombie": "robot",
  "autumn-ridge": "autumn",
  "cliff-coast": "coastal",
  "old-heath": "links",
  "block-kingdom": "castle",
  "magic-golf": "magic",
  "robot-golf": "robot",
  "block-valley": "voxel",
  "zombie-garden": "garden",
  "giant-garden": "garden",
  "horse-golf": "horse",
  "dino-safari": "dino",
  "pirate-island": "pirate",
  "space-hop": "space",
  "candy-land": "candy",
  "driving-range": "range",
  pony: "horse",
  "runt-hagen": "pony-ride",
  knattecupen: "pony-jump",
  hopptavling: "pony-jump",
  galopplopp: "pony-race",
  guldapplejakt: "pony-apple",
  ponnyspa: "pony-spa",
  "horse-day": "pony-ride",
  "horse-walk": "pony-ride",
  "goal-shots": "football",
  football: "football",
  bandy: "bandy",
  hockey: "hockey",
  bowling: "bowling",
  dart: "dart",
  bullseye: "target",
  "duck-pond": "duck",
  "bubble-shooter": "bubble",
  "mini-golf": "minigolf",
  blocks: "blocks",
  "boss-battle": "boss",
  train: "train",
  robotfaltet: "robot",
  zombietaget: "zombie",
  tradgardskriget: "garden",
  "garden-3d": "garden",
  "garden-adventure": "garden",
  "crystal-front": "temple",
  "desert-marksman": "sniper",
};

// Sleek 1.75px monochrome/accent line-art SVG inner paths (viewBox 0 0 24 24)
const ADULT_SVG: Record<IconKey, string> = {
  world: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  golf: '<path d="M12 18V4l6 3.5-6 3.5"/><ellipse cx="12" cy="19.5" rx="6" ry="2"/>',
  "real-course": '<circle cx="12" cy="10" r="3"/><path d="M12 2a8 8 0 0 1 8 8c0 5-8 12-8 12S4 15 4 10a8 8 0 0 1 8-8Z"/>',
  links: '<path d="M3 17c3-4 6-4 9 0s6 4 9 0"/><path d="M12 15V4l5 2.5-5 2.5"/><path d="M4 20h16"/>',
  coastal: '<path d="M3 16c2.5-2 5-2 7.5 0s5 2 7.5 0 2.5-1 3-1"/><path d="M3 20c2.5-2 5-2 7.5 0s5 2 7.5 0 2.5-1 3-1"/><path d="M14 12V4l5 2.5-5 2.5"/>',
  autumn: '<path d="M12 3c4 4 6 7 6 10a6 6 0 1 1-12 0c0-3 2-6 6-10Z"/><path d="M12 8v13M12 13l3-2M12 16l-3-2"/>',
  castle: '<path d="M4 20V8h3v3h3V6h4v5h3V8h3v12H4Z"/><path d="M10 20v-4a2 2 0 0 1 4 0v4"/>',
  magic: '<path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z"/><path d="M19 16v3M17.5 17.5h3"/>',
  robot: '<rect x="5" y="7" width="14" height="12" rx="2"/><path d="M12 7V4M9 12h.01M15 12h.01M9 16h6M3 12h2M19 12h2"/>',
  voxel: '<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z"/><path d="M12 12 4 7.5M12 12l8-4.5M12 12v9"/>',
  garden: '<path d="M12 21v-8"/><path d="M12 13c0-4 3-7 7-7 0 4-3 7-7 7Z"/><path d="M12 16c0-3.5-2.5-6-6-6 0 3.5 2.5 6 6 6Z"/>',
  horse: '<path d="M5 19c1-5 3-9 7-11l2-3 3 2-1 3 3 2-2 2h-3l-2 5H5Z"/><circle cx="14.5" cy="9.5" r=".7"/>',
  dino: '<path d="M5 19h14M7 19v-6l4-5h5l2 2-2 2h-3l-1 3 3 4"/>',
  pirate: '<path d="M4 17h16l-2 3H6l-2-3Z"/><path d="M12 17V5l6 4-6 3"/><path d="M12 7 7 11l5 2"/>',
  space: '<circle cx="12" cy="12" r="5"/><ellipse cx="12" cy="12" rx="10" ry="3.6" transform="rotate(-24 12 12)"/>',
  candy: '<circle cx="12" cy="9" r="5"/><path d="M12 14v7M9.5 7.5c1-1 3-1 4 0s1 3-1 3.5"/>',
  range: '<path d="M4 18c4-9 10-12 16-12"/><circle cx="19" cy="6" r="2"/><path d="M3 20h18"/>',
  "pony-ride": '<path d="M4 18c4-2 6-6 8-6s4 4 8 2"/><circle cx="6" cy="10" r="2"/><path d="M14 6h5v5"/>',
  "pony-jump": '<path d="M4 19V11M20 19V11M4 14h16M4 17h16"/><path d="M7 10c2-4 8-4 10 0"/>',
  "pony-race": '<path d="M4 16h12l4-4-4-4H4l3 4-3 4Z"/><path d="M10 12h6"/>',
  "pony-apple": '<path d="M12 7c3-2 6 0 6 4 0 5-3 9-6 9s-6-4-6-9c0-4 3-6 6-4Z"/><path d="M12 7c0-2 1.5-3.5 3-4"/>',
  "pony-spa": '<path d="M12 3s5 6 5 10a5 5 0 0 1-10 0c0-4 5-10 5-10Z"/><path d="M9.5 14.5a2.5 2.5 0 0 0 2.5 2"/>',
  sports: '<path d="M6 4h12v5a6 6 0 0 1-12 0V4Z"/><path d="M6 6H3v2a3 3 0 0 0 3 3M18 6h3v2a3 3 0 0 1-3 3M12 15v4M8 20h8"/>',
  football: '<circle cx="12" cy="12" r="9"/><path d="m12 7 4 3-1.5 4.5h-5L8 10l4-3Z"/>',
  bandy: '<path d="M5 17c4 2 9 2 13-3l2-9"/><circle cx="8" cy="12" r="2.2"/>',
  hockey: '<path d="M4 16h9l7-11"/><ellipse cx="9" cy="19" rx="4.5" ry="1.8"/>',
  bowling: '<circle cx="10" cy="13" r="6"/><circle cx="9" cy="11" r=".7"/><circle cx="11.5" cy="10.5" r=".7"/><circle cx="11" cy="13" r=".7"/><path d="M18 6v12"/>',
  dart: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/><path d="m15 9 5-5"/>',
  target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>',
  grid: '<path d="M9 4v16M15 4v16M4 9h16M4 15h16"/>',
  duck: '<path d="M4 15c2-4 5-5 8-3l4-4 4 1-2 3c0 4-3 7-8 7H6l-2-4Z"/>',
  bubble: '<circle cx="9" cy="9" r="4"/><circle cx="16.5" cy="10.5" r="3"/><circle cx="12" cy="16.5" r="3.5"/>',
  minigolf: '<path d="M7 20 8.5 11h7L17 20Z"/><path d="M12 8 7 3M12 8l5-5M12 8l-5 5M12 8l5 5"/><path d="M10.5 20v-2.5a1.5 1.5 0 0 1 3 0V20"/><path d="M4 20h16"/>',
  blocks: '<rect x="4" y="4" width="7" height="7" rx="1"/><rect x="13" y="4" width="7" height="7" rx="1"/><rect x="8.5" y="13" width="7" height="7" rx="1"/>',
  boss: '<path d="M4 10 8 4l4 4 4-4 4 6-3 9H7l-3-9Z"/><path d="M9 13h2M13 13h2M9 16h6"/>',
  train: '<rect x="5" y="4" width="14" height="13" rx="3"/><path d="M5 11h14M8 20l2-3M16 20l-2-3M9 14h.01M15 14h.01"/>',
  zombie: '<circle cx="12" cy="10" r="6"/><path d="M9 16v4h6v-4M9.5 10h.01M14.5 10h.01M10 13h4"/>',
  temple: '<path d="M4 20h16M6 20v-7M10 20v-7M14 20v-7M18 20v-7M3 13h18L12 5 3 13Z"/>',
  sniper: '<circle cx="12" cy="12" r="7"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/><circle cx="12" cy="12" r="1.5"/>',
};

// Vibrant, cheerful, rounded colorful SVG badges for Kids mode (viewBox 0 0 24 24)
const KIDS_SVG: Record<IconKey, string> = {
  world: '<circle cx="12" cy="12" r="9.5" fill="#38bdf8"/><path d="M7 9c2-2 5-1 6 1s4 1 5 3-2 6-5 6-5-3-6-5-1-3 0-5Z" fill="#4ade80"/><circle cx="16.5" cy="7.5" r="2" fill="#fde047"/>',
  golf: '<ellipse cx="12" cy="19" rx="7.5" ry="2.8" fill="#4ade80"/><rect x="11" y="4" width="2" height="15" rx="1" fill="#f8fafc"/><path d="M13 4.5 20 8l-7 3.5Z" fill="#ef4444"/><circle cx="8" cy="18.5" r="2.2" fill="#ffffff"/>',
  "real-course": '<circle cx="12" cy="12" r="9.5" fill="#22c55e"/><path d="M12 4.5c3.5 0 6 2.5 6 5.8 0 3.8-6 9.2-6 9.2s-6-5.4-6-9.2c0-3.3 2.5-5.8 6-5.8Z" fill="#facc15"/><circle cx="12" cy="10" r="2.4" fill="#ef4444"/>',
  links: '<path d="M2 17c4-4 8-4 12 0s6 3 8 0v4H2Z" fill="#4ade80"/><circle cx="7" cy="7" r="3" fill="#fde047"/><rect x="13" y="5" width="2" height="12" rx="1" fill="#fff"/><path d="M15 5.5 21 8.2 15 11Z" fill="#f97316"/>',
  coastal: '<path d="M2 15c3-2.5 6-2.5 9 0s6 2.5 11 0v6H2Z" fill="#38bdf8"/><circle cx="7.5" cy="7.5" r="3.2" fill="#fde047"/><path d="M14 14V5l6 2.8-6 2.8Z" fill="#f43f5e"/>',
  autumn: '<path d="M12 3c4.5 4 7 7.5 7 11a7 7 0 1 1-14 0c0-3.5 2.5-7 7-11Z" fill="#f97316"/><path d="M12 7c2.2 2.5 3.5 5 3.5 7a3.5 3.5 0 1 1-7 0c0-2 1.3-4.5 3.5-7Z" fill="#fde047"/><rect x="11.2" y="13" width="1.6" height="8" rx=".8" fill="#92400e"/>',
  castle: '<path d="M4 20V8h3.5v3H10V5.5h4V11h2.5V8H20v12H4Z" fill="#a78bfa"/><path d="M10 20v-4.5a2 2 0 0 1 4 0V20Z" fill="#fde047"/><path d="M12 2l3 3.5H9L12 2Z" fill="#f43f5e"/>',
  magic: '<path d="m12 2 2.6 6.4L21 11l-6.4 2.6L12 20l-2.6-6.4L3 11l6.4-2.6L12 2Z" fill="#fde047"/><circle cx="19" cy="5.5" r="2" fill="#f472b6"/><circle cx="5.5" cy="18" r="1.8" fill="#38bdf8"/>',
  robot: '<rect x="4.5" y="6.5" width="15" height="12.5" rx="4" fill="#38bdf8"/><circle cx="12" cy="4" r="2" fill="#facc15"/><circle cx="9.2" cy="12" r="2" fill="#ffffff"/><circle cx="14.8" cy="12" r="2" fill="#ffffff"/><rect x="8.5" y="15.5" width="7" height="2" rx="1" fill="#fde047"/>',
  voxel: '<path d="m12 2.5 8.5 4.8v9.4L12 21.5l-8.5-4.8V7.3L12 2.5Z" fill="#4ade80"/><path d="M12 12 3.5 7.3v9.4L12 21.5Z" fill="#22c55e"/><path d="M12 12l8.5-4.7v9.4L12 21.5Z" fill="#16a34a"/>',
  garden: '<circle cx="12" cy="10" r="6" fill="#fde047"/><circle cx="12" cy="10" r="3" fill="#f97316"/><rect x="11" y="15" width="2" height="6.5" rx="1" fill="#22c55e"/><ellipse cx="8" cy="18" rx="3" ry="1.6" fill="#4ade80"/><ellipse cx="16" cy="18" rx="3" ry="1.6" fill="#4ade80"/>',
  horse: '<path d="M5 19c1-5 3.5-9.5 7.5-11.5L14.5 4l3.5 2.5-1 3 3 2.5-2.5 2.5H14L12.5 19H5Z" fill="#f59e0b"/><circle cx="15" cy="9.5" r="1.2" fill="#1e293b"/><path d="M9 11c-2 1-3 3-3.5 5.5" stroke="#fde047" stroke-width="2" stroke-linecap="round"/>',
  dino: '<path d="M6 19v-6.5l4-5.5h6l3 2.5-2.5 2.5h-3L12.5 15l3.5 4H6Z" fill="#4ade80"/><circle cx="15" cy="9" r="1.2" fill="#1e293b"/><circle cx="9.5" cy="13.5" r="1.5" fill="#fde047"/>',
  pirate: '<path d="M3 16h18l-2.5 4.5h-13L3 16Z" fill="#b45309"/><path d="M12 16V4l7 5-7 3.5Z" fill="#f8fafc"/><path d="M12 6.5 6 11l6 2.5Z" fill="#f43f5e"/>',
  space: '<circle cx="12" cy="12" r="5.5" fill="#c084fc"/><ellipse cx="12" cy="12" rx="10" ry="3.4" fill="none" stroke="#fde047" stroke-width="2.2" transform="rotate(-24 12 12)"/><circle cx="18.5" cy="5.5" r="1.8" fill="#38bdf8"/>',
  candy: '<circle cx="12" cy="9.5" r="6" fill="#f472b6"/><path d="M9 8.5c1.5-2 4.5-2 6 0s-1.5 4.5-4 3" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round"/><rect x="11" y="15" width="2" height="6.5" rx="1" fill="#fde047"/>',
  range: '<path d="M3 19c4-9 10-13 17-13" fill="none" stroke="#fde047" stroke-width="2.6" stroke-linecap="round"/><circle cx="19" cy="6" r="2.8" fill="#ffffff"/><rect x="3" y="19" width="18" height="2.5" rx="1.2" fill="#4ade80"/>',
  "pony-ride": '<circle cx="12" cy="12" r="9.5" fill="#84cc16"/><path d="M5 16c3-3 5-5 7-5s4 3 7 1" fill="none" stroke="#fde047" stroke-width="2.6" stroke-linecap="round"/><circle cx="16.5" cy="7.5" r="2.5" fill="#f97316"/>',
  "pony-jump": '<rect x="4" y="12" width="16" height="3" rx="1.5" fill="#ef4444"/><rect x="4" y="16.5" width="16" height="3" rx="1.5" fill="#ffffff"/><path d="M7 10c2.5-4.5 7.5-4.5 10 0" fill="none" stroke="#fde047" stroke-width="2.6" stroke-linecap="round"/>',
  "pony-race": '<path d="M4 17h12l4.5-5L16 7H4l3.5 5L4 17Z" fill="#f97316"/><circle cx="11" cy="12" r="2.4" fill="#fde047"/>',
  "pony-apple": '<path d="M12 7c3.5-2.2 7 .2 7 4.5 0 5-3.2 9.5-7 9.5s-7-4.5-7-9.5C5 7.2 8.5 4.8 12 7Z" fill="#facc15"/><path d="M12 7c0-2.5 2-4 4-4.5" fill="none" stroke="#4ade80" stroke-width="2.4" stroke-linecap="round"/>',
  "pony-spa": '<path d="M12 2.5s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11Z" fill="#38bdf8"/><circle cx="10" cy="13.5" r="2" fill="#e0f2fe"/>',
  sports: '<path d="M6 3.5h12v5.5a6 6 0 0 1-12 0V3.5Z" fill="#facc15"/><rect x="10.5" y="14.5" width="3" height="4.5" fill="#f59e0b"/><rect x="7" y="18.5" width="10" height="2.5" rx="1.2" fill="#facc15"/>',
  football: '<circle cx="12" cy="12" r="9.5" fill="#ffffff"/><path d="m12 7 4.2 3-1.6 4.8H9.4L7.8 10 12 7Z" fill="#1e293b"/>',
  bandy: '<path d="M4.5 17c4 2.5 9.5 2 13.5-3.2L20 5" fill="none" stroke="#38bdf8" stroke-width="3" stroke-linecap="round"/><circle cx="8.5" cy="11.5" r="3" fill="#ef4444"/>',
  hockey: '<path d="M4 16.5h9l7-11" fill="none" stroke="#facc15" stroke-width="3" stroke-linecap="round"/><ellipse cx="9" cy="19.5" rx="5" ry="2.2" fill="#38bdf8"/>',
  bowling: '<circle cx="9.5" cy="13" r="6.5" fill="#38bdf8"/><circle cx="8.2" cy="11" r="1" fill="#ffffff"/><circle cx="11" cy="10.5" r="1" fill="#ffffff"/><circle cx="10.5" cy="13.2" r="1" fill="#ffffff"/><rect x="17" y="5" width="3.2" height="14" rx="1.6" fill="#fde047"/>',
  dart: '<circle cx="12" cy="12" r="9.5" fill="#ef4444"/><circle cx="12" cy="12" r="6" fill="#ffffff"/><circle cx="12" cy="12" r="2.8" fill="#22c55e"/><path d="m14.5 9.5 6-6" stroke="#fde047" stroke-width="2.5" stroke-linecap="round"/>',
  target: '<circle cx="12" cy="12" r="9.5" fill="#ef4444"/><circle cx="12" cy="12" r="5.5" fill="#fde047"/><circle cx="12" cy="12" r="2.4" fill="#ef4444"/>',
  grid: '<rect x="3.5" y="3.5" width="7.5" height="7.5" rx="2" fill="#38bdf8"/><rect x="13" y="3.5" width="7.5" height="7.5" rx="2" fill="#facc15"/><rect x="3.5" y="13" width="7.5" height="7.5" rx="2" fill="#f472b6"/><rect x="13" y="13" width="7.5" height="7.5" rx="2" fill="#4ade80"/>',
  duck: '<path d="M4 15c2-4.5 5.5-5.5 8.5-3l4-4 4 1.5-2 3c0 4.5-3 7.5-8.5 7.5H6L4 15Z" fill="#facc15"/><circle cx="15.5" cy="10.5" r="1.2" fill="#1e293b"/>',
  bubble: '<circle cx="9" cy="9" r="4.5" fill="#38bdf8"/><circle cx="16.5" cy="10.5" r="3.5" fill="#f472b6"/><circle cx="12" cy="16.5" r="4" fill="#fde047"/>',
  minigolf: '<path d="M7 20.5 8.6 9h6.8L17 20.5Z" fill="#ef4444"/><path d="M12 8 6.5 2.5M12 8l5.500-5.500M12 8l-5.500 5.500M12 8l5.500 5.500" stroke="#fde047" stroke-width="2.6" stroke-linecap="round"/><path d="M10 20.500v-3a2 2 0 0 1 4 0v3Z" fill="#1e293b"/><circle cx="5" cy="19" r="2" fill="#ffffff"/>',
  blocks: '<rect x="3.5" y="3.5" width="7.5" height="7.5" rx="2" fill="#ef4444"/><rect x="13" y="3.5" width="7.5" height="7.5" rx="2" fill="#38bdf8"/><rect x="8.2" y="13" width="7.5" height="7.5" rx="2" fill="#facc15"/>',
  boss: '<path d="M3.5 10 8 3.5 12 8l4-4.5L20.5 10 17.5 19.5h-11L3.5 10Z" fill="#f97316"/><circle cx="9.5" cy="13" r="1.5" fill="#fde047"/><circle cx="14.5" cy="13" r="1.5" fill="#fde047"/>',
  train: '<rect x="4.5" y="3.5" width="15" height="14" rx="4" fill="#ef4444"/><rect x="7" y="6.5" width="10" height="4.5" rx="1.5" fill="#bae6fd"/><circle cx="8.5" cy="14.2" r="1.4" fill="#fde047"/><circle cx="15.5" cy="14.2" r="1.4" fill="#fde047"/><path d="M7.5 20.5 10 17.5M16.5 20.5 14 17.5" stroke="#fde047" stroke-width="2.2" stroke-linecap="round"/>',
  zombie: '<circle cx="12" cy="10.5" r="6.8" fill="#84cc16"/><circle cx="9.5" cy="10" r="1.6" fill="#ffffff"/><circle cx="14.5" cy="10" r="1.6" fill="#ffffff"/><rect x="9" y="13.5" width="6" height="2" rx="1" fill="#1e293b"/>',
  temple: '<path d="M3 12.5 12 4.5l9 8H3Z" fill="#facc15"/><rect x="5" y="12.5" width="14" height="7.5" rx="1.5" fill="#38bdf8"/><rect x="10" y="15" width="4" height="5" rx="1" fill="#1e293b"/>',
  sniper: '<circle cx="12" cy="12" r="8" fill="none" stroke="#facc15" stroke-width="2.4"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5" stroke="#38bdf8" stroke-width="2.2" stroke-linecap="round"/><circle cx="12" cy="12" r="2.2" fill="#ef4444"/>',
};

export function renderMenuIcon(id: string, profile?: PlayerProfile, className = "sw-menu-ico"): string {
  const activeProfile: PlayerProfile = profile ?? (isKidsMode() ? "kids" : "adult");
  const key: IconKey = ID_TO_ICON[id] ?? "world";
  if (activeProfile === "kids") {
    return `<svg class="${className} sw-ico-kids" viewBox="0 0 24 24" aria-hidden="true">${KIDS_SVG[key]}</svg>`;
  }
  return `<svg class="${className} sw-ico-adult" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ADULT_SVG[key]}</svg>`;
}
