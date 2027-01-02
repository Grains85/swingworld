// ============================================================================
// Collections: what a player gathers in each world by hitting things there.
//
// The games already are the worlds (seven pony games, the robot games, the
// block games, the sports, the animal courses, the garden); what they lacked is
// something that stays when the round is over. A hit in a world's game is a
// step towards that world's next find: a horse for the stable, a rescued robot
// for the workshop, a building for the village, a trophy for the cabinet, an
// animal for the safari book, a plant for the garden patch. The first hit finds
// the first one, and each next find takes one hit more than the last.
//
// Saved with the player (core/players.ts, `finds`: hits per world). The finds
// themselves are not stored: they follow from the hits, so a find can be
// renamed, redrawn or reordered here without touching anybody's save.
//
// Pure: no DOM, no three.js (tested under Node). How a find is drawn is the
// page's business (ui/collectionArt.ts); here it is only described.
// ============================================================================

export type CollectionWorldId = "stable" | "workshop" | "village" | "trophies" | "safari" | "garden";

/** How a find looks, for whoever draws it. */
export type FindLook =
  | { kind: "horse"; coat: string; mane: string; mark: "none" | "blaze" | "star" | "patches" | "spots"; spot?: string }
  | { kind: "robot"; body: string; eye: string; head: "square" | "round" | "wide"; antennae: 1 | 2 }
  | { kind: "building"; shape: "house" | "barn" | "tower" | "castle"; wall: string; roof: string }
  | { kind: "trophy"; metal: string; emblem: string }
  | { kind: "emoji"; emoji: string };

export type Find = { id: string; sv: string; en: string; look: FindLook };

export type CollectionWorld = {
  id: CollectionWorldId;
  icon: string;
  /** The place the finds are kept. */
  sv: string;
  en: string;
  /** What is said when one is found. */
  svFound: string;
  enFound: string;
  /** "... to the next <this>". */
  svOne: string;
  enOne: string;
  /** The games (mode ids) whose hits count here. */
  games: readonly string[];
  finds: readonly Find[];
};

/** Hits in a world it takes to have found one, two, three ... of its finds. */
export const FIND_AT: readonly number[] = [1, 3, 6, 10, 15, 21, 28, 36];

export const COLLECTION_WORLDS: readonly CollectionWorld[] = [
  {
    id: "stable",
    icon: "🐴",
    sv: "Stallet",
    en: "The stable",
    svFound: "Ny häst i stallet",
    enFound: "New horse in the stable",
    svOne: "häst",
    enOne: "horse",
    games: ["pony", "runt-hagen", "knattecupen", "hopptavling", "galopplopp", "guldapplejakt", "ponnyspa", "horse-day", "horse-walk", "horse-golf"],
    // the same horses, by the same ids, as the ones that walk into Ponnyhagen (modes/pony/herd.ts)
    finds: [
      { id: "karamell", sv: "Karamell", en: "Caramel", look: { kind: "horse", coat: "#5c3823", mane: "#f0d9a0", mark: "blaze" } },
      { id: "pussel", sv: "Pussel", en: "Puzzle", look: { kind: "horse", coat: "#b5652d", mane: "#fff1d9", mark: "patches" } },
      { id: "blixten", sv: "Blixten", en: "Lightning", look: { kind: "horse", coat: "#3d3d47", mane: "#f2f2f2", mark: "blaze" } },
      { id: "hallon", sv: "Hallon", en: "Raspberry", look: { kind: "horse", coat: "#d9828a", mane: "#fff0f0", mark: "spots", spot: "#fff3ea" } },
      { id: "dimma", sv: "Dimma", en: "Misty", look: { kind: "horse", coat: "#6f88ad", mane: "#e2ebf7", mark: "spots", spot: "#e9f1fb" } },
      { id: "honung", sv: "Honung", en: "Honey", look: { kind: "horse", coat: "#e2a233", mane: "#6b3d1a", mark: "star" } },
      { id: "hassel", sv: "Hassel", en: "Hazel", look: { kind: "horse", coat: "#cfa67a", mane: "#4f3027", mark: "spots", spot: "#4a3028" } },
      { id: "tindra", sv: "Tindra", en: "Twinkle", look: { kind: "horse", coat: "#3b3470", mane: "#cfd6ec", mark: "spots", spot: "#fff7e9" } },
    ],
  },
  {
    id: "workshop",
    icon: "🤖",
    sv: "Verkstaden",
    en: "The workshop",
    svFound: "Robot räddad",
    enFound: "Robot rescued",
    svOne: "robot",
    enOne: "robot",
    games: ["train", "robotfaltet", "robot-golf", "boss-battle", "space-hop"],
    finds: [
      { id: "bulten", sv: "Bulten", en: "Bolt", look: { kind: "robot", body: "#f2b233", eye: "#2b2f3a", head: "square", antennae: 1 } },
      { id: "kuggis", sv: "Kuggis", en: "Coggy", look: { kind: "robot", body: "#58b56b", eye: "#fff7c9", head: "round", antennae: 2 } },
      { id: "pip", sv: "Pip", en: "Beep", look: { kind: "robot", body: "#e86a5a", eye: "#ffffff", head: "wide", antennae: 1 } },
      { id: "gnistan", sv: "Gnistan", en: "Sparky", look: { kind: "robot", body: "#8f6fd6", eye: "#ffe45c", head: "round", antennae: 1 } },
      { id: "rostis", sv: "Rostis", en: "Rusty", look: { kind: "robot", body: "#a8623a", eye: "#9df3a8", head: "square", antennae: 2 } },
      { id: "skruvis", sv: "Skruvis", en: "Screwy", look: { kind: "robot", body: "#3fa7a3", eye: "#ffd9d2", head: "wide", antennae: 2 } },
      { id: "lampan", sv: "Lampan", en: "Lampy", look: { kind: "robot", body: "#d9577f", eye: "#fff3a0", head: "round", antennae: 1 } },
      { id: "turbo", sv: "Turbo", en: "Turbo", look: { kind: "robot", body: "#4a4f5e", eye: "#ff8a3c", head: "square", antennae: 2 } },
    ],
  },
  {
    id: "village",
    icon: "🏡",
    sv: "Byn",
    en: "The village",
    svFound: "Nytt hus i byn",
    enFound: "New building in the village",
    svOne: "hus",
    enOne: "building",
    games: ["blockkaos-story", "blockkaos-bomb", "blockkaos-range", "block-valley", "block-kingdom"],
    finds: [
      { id: "koja", sv: "Koja", en: "Hut", look: { kind: "building", shape: "house", wall: "#b98a55", roof: "#6f4a2a" } },
      { id: "stuga", sv: "Stuga", en: "Cottage", look: { kind: "building", shape: "house", wall: "#b23a2e", roof: "#3a3a40" } },
      { id: "bageri", sv: "Bageri", en: "Bakery", look: { kind: "building", shape: "house", wall: "#f0cf6a", roof: "#c8643a" } },
      { id: "lada", sv: "Lada", en: "Barn", look: { kind: "building", shape: "barn", wall: "#9c2f27", roof: "#4b4b52" } },
      { id: "smedja", sv: "Smedja", en: "Forge", look: { kind: "building", shape: "barn", wall: "#8b9099", roof: "#2e3038" } },
      { id: "vakttorn", sv: "Vakttorn", en: "Tower", look: { kind: "building", shape: "tower", wall: "#a9a39a", roof: "#5a7a3c" } },
      { id: "fyr", sv: "Fyr", en: "Lighthouse", look: { kind: "building", shape: "tower", wall: "#f4f1ea", roof: "#c8322c" } },
      { id: "slott", sv: "Slott", en: "Castle", look: { kind: "building", shape: "castle", wall: "#c9c3b6", roof: "#4d5fae" } },
    ],
  },
  {
    id: "trophies",
    icon: "🏆",
    sv: "Pokalskåpet",
    en: "The trophy cabinet",
    svFound: "Ny pokal i skåpet",
    enFound: "New trophy in the cabinet",
    svOne: "pokal",
    enOne: "trophy",
    games: ["goal-shots", "football", "bandy", "hockey", "bowling", "dart", "bullseye", "bubble-shooter", "mini-golf"],
    finds: [
      { id: "brons", sv: "Brons", en: "Bronze", look: { kind: "trophy", metal: "#c07a3e", emblem: "3" } },
      { id: "silver", sv: "Silver", en: "Silver", look: { kind: "trophy", metal: "#c3cad3", emblem: "2" } },
      { id: "guld", sv: "Guld", en: "Gold", look: { kind: "trophy", metal: "#f2c230", emblem: "1" } },
      { id: "krysset", sv: "Krysset", en: "Top Corner", look: { kind: "trophy", metal: "#58b56b", emblem: "⚽" } },
      { id: "isstjarnan", sv: "Isstjärnan", en: "Ice Star", look: { kind: "trophy", metal: "#7fc4ea", emblem: "❄" } },
      { id: "strike", sv: "Striken", en: "Strike", look: { kind: "trophy", metal: "#e86a5a", emblem: "🎳" } },
      { id: "prickskytten", sv: "Fullträff", en: "Bullseye", look: { kind: "trophy", metal: "#8f6fd6", emblem: "🎯" } },
      { id: "mastarpokalen", sv: "Mästaren", en: "Champion", look: { kind: "trophy", metal: "#ffd94a", emblem: "★" } },
    ],
  },
  {
    id: "safari",
    icon: "🧭",
    sv: "Safariboken",
    en: "The safari book",
    svFound: "Nytt djur i safariboken",
    enFound: "New animal in the safari book",
    svOne: "djur",
    enOne: "animal",
    games: ["dino-safari", "duck-pond", "giant-garden", "magic-golf", "pirate-island"],
    finds: [
      { id: "anden", sv: "And", en: "Duck", look: { kind: "emoji", emoji: "🦆" } },
      { id: "fjaril", sv: "Fjäril", en: "Butterfly", look: { kind: "emoji", emoji: "🦋" } },
      { id: "snigeln", sv: "Snigel", en: "Snail", look: { kind: "emoji", emoji: "🐌" } },
      { id: "papegojan", sv: "Papegoja", en: "Parrot", look: { kind: "emoji", emoji: "🦜" } },
      { id: "langhalsen", sv: "Långhals", en: "Longneck", look: { kind: "emoji", emoji: "🦕" } },
      { id: "blackfisken", sv: "Bläckfisk", en: "Octopus", look: { kind: "emoji", emoji: "🐙" } },
      { id: "enhorningen", sv: "Enhörning", en: "Unicorn", look: { kind: "emoji", emoji: "🦄" } },
      { id: "trex", sv: "T-Rex", en: "T-Rex", look: { kind: "emoji", emoji: "🦖" } },
    ],
  },
  {
    id: "garden",
    icon: "🌻",
    sv: "Trädgårdslandet",
    en: "The garden patch",
    svFound: "Ny planta i landet",
    enFound: "New plant in the garden",
    svOne: "planta",
    enOne: "plant",
    games: ["zombietaget", "garden-3d", "garden-adventure", "tradgardskriget", "zombie-garden"],
    finds: [
      { id: "solros", sv: "Solros", en: "Sunflower", look: { kind: "emoji", emoji: "🌻" } },
      { id: "morot", sv: "Morot", en: "Carrot", look: { kind: "emoji", emoji: "🥕" } },
      { id: "tomat", sv: "Tomat", en: "Tomato", look: { kind: "emoji", emoji: "🍅" } },
      { id: "tulpan", sv: "Tulpan", en: "Tulip", look: { kind: "emoji", emoji: "🌷" } },
      { id: "pumpa", sv: "Pumpa", en: "Pumpkin", look: { kind: "emoji", emoji: "🎃" } },
      { id: "svamp", sv: "Svamp", en: "Mushroom", look: { kind: "emoji", emoji: "🍄" } },
      { id: "kaktus", sv: "Kaktus", en: "Cactus", look: { kind: "emoji", emoji: "🌵" } },
      { id: "appeltrad", sv: "Äppelträd", en: "Apple tree", look: { kind: "emoji", emoji: "🌳" } },
    ],
  },
];

const WORLD_OF_GAME = new Map<string, CollectionWorld>();
for (const world of COLLECTION_WORLDS) for (const game of world.games) WORLD_OF_GAME.set(game, world);

export function collectionWorld(id: string): CollectionWorld | null {
  return COLLECTION_WORLDS.find((w) => w.id === id) ?? null;
}

/** The world a game's hits count in (null: a game that belongs to none). */
export function worldOfGame(gameId: string | null | undefined): CollectionWorld | null {
  return gameId ? (WORLD_OF_GAME.get(gameId) ?? null) : null;
}

/** How many of a world's finds that many hits have found. */
export function foundCount(world: CollectionWorld, hits: number): number {
  let n = 0;
  while (n < world.finds.length && n < FIND_AT.length && hits >= FIND_AT[n]) n++;
  return n;
}

/** Hits left to the world's next find (null: everything is found). */
export function hitsToNext(world: CollectionWorld, hits: number): number | null {
  const n = foundCount(world, hits);
  return n < world.finds.length && n < FIND_AT.length ? FIND_AT[n] - hits : null;
}

export type CollectionStep = {
  world: CollectionWorld;
  /** Found with this hit (one at most, as the hits come one at a time). */
  found: Find[];
  /** How many of the world's finds the player now has. */
  have: number;
  /** Hits left to the next one (null: the world is complete). */
  left: number | null;
  /** This hit found the last one. */
  complete: boolean;
};

/** What a hit that took a world from `before` hits to `after` brought. */
export function collectionStep(world: CollectionWorld, before: number, after: number): CollectionStep {
  const had = foundCount(world, before);
  const have = foundCount(world, after);
  return { world, found: world.finds.slice(had, have), have, left: hitsToNext(world, after), complete: have > had && have === world.finds.length };
}
