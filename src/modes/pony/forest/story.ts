// Skogspromenad med häst: 7-biome grand woodland expedition built on the shared trail engine (trail.ts).
// Biomes: Sunlit Birch Forest -> Forest Brook & Apple Grove -> Enchanted Dark Forest -> Misty Boardwalk Swamp
// -> Steep Mountain Climb -> Snowy Alpine Pass -> Golden Valley & Grand Stable Finale.
import type { PonyChoice } from "../herd";
import {
  entersStretch,
  firstStationOf,
  layTrail,
  readSaved,
  trailProgress,
  whole,
  writeSaved,
  type Station,
  type StretchPlan,
} from "../../train/journey/trail";

export type WalkKind = "eat" | "drink" | "apple" | "bridge" | "lantern" | "meadow" | "finale";

export type BiomeId = "birch" | "brook" | "dark" | "swamp" | "mountain" | "snow" | "valley";

export type AnimalKind =
  | "rabbit"
  | "squirrel"
  | "fox"
  | "deer"
  | "owl"
  | "ducks"
  | "birds"
  | "butterflies"
  | "frog"
  | "eagle"
  | "hare";

export type ForestStretch = {
  id: BiomeId;
  icon: string;
  sv: string;
  en: string;
  skyTop: number;
  skyBottom: number;
  fog: number;
  sun: number;
  sunIntensity: number;
  hemiSky: number;
  hemiGround: number;
  grass: number;
  grassDark: number;
  pathColor: number;
  leafA: number;
  leafB: number;
  berryColor: number;
  stations: StretchPlan<WalkKind>;
};

export const WALK_COATS: readonly PonyChoice[] = ["sol", "sno", "kanel", "fjord", "domino", "prick"];

export const FOREST_STRETCHES: readonly ForestStretch[] = [
  {
    id: "birch",
    icon: "🌿",
    sv: "Ljus Björkskog",
    en: "Sunlit Birch Forest",
    skyTop: 0x269eff,
    skyBottom: 0xd8f6ff,
    fog: 0xbfeaff,
    sun: 0xfff6d2,
    sunIntensity: 2.1,
    hemiSky: 0xdff6ff,
    hemiGround: 0x3b8a34,
    grass: 0x52c93c,
    grassDark: 0x2d8e2c,
    pathColor: 0xdfa968,
    leafA: 0x42bf4a,
    leafB: 0x92e644,
    berryColor: 0xff3b6b,
    stations: [
      ["eat", 1],
      ["meadow", 1],
      ["eat", 1],
      ["drink", 1],
      ["apple", 1],
      ["eat", 1],
      ["meadow", 1],
      ["bridge", 1],
      ["eat", 1],
      ["drink", 1],
    ],
  },
  {
    id: "brook",
    icon: "💧",
    sv: "Skogsbäcken & Äppellunden",
    en: "Forest Brook & Apple Grove",
    skyTop: 0x1e94f5,
    skyBottom: 0xd4f8ff,
    fog: 0xb6ecfa,
    sun: 0xfff2c2,
    sunIntensity: 2.05,
    hemiSky: 0xd8f4ff,
    hemiGround: 0x2f8544,
    grass: 0x3ec24c,
    grassDark: 0x1f7e38,
    pathColor: 0xd8a86e,
    leafA: 0x30b254,
    leafB: 0x86dc52,
    berryColor: 0xef4444,
    stations: [
      ["drink", 1],
      ["apple", 1],
      ["bridge", 1],
      ["eat", 1],
      ["apple", 1],
      ["drink", 1],
      ["bridge", 1],
      ["meadow", 1],
      ["apple", 1],
      ["eat", 1],
    ],
  },
  {
    id: "dark",
    icon: "🌙",
    sv: "Mörka Sagoskogen",
    en: "Enchanted Dark Forest",
    skyTop: 0x0e1f44,
    skyBottom: 0x2a5870,
    fog: 0x1d4056,
    sun: 0xffc66e,
    sunIntensity: 1.35,
    hemiSky: 0x4f84a8,
    hemiGround: 0x133828,
    grass: 0x1e603c,
    grassDark: 0x0f3b26,
    pathColor: 0x7a5c44,
    leafA: 0x175234,
    leafB: 0x277346,
    berryColor: 0xc084fc,
    stations: [
      ["lantern", 1],
      ["eat", 1],
      ["lantern", 1],
      ["drink", 1],
      ["meadow", 1],
      ["lantern", 1],
      ["eat", 1],
      ["bridge", 1],
      ["lantern", 1],
      ["drink", 1],
      ["lantern", 1],
    ],
  },
  {
    id: "swamp",
    icon: "🐸",
    sv: "Dimträsket & Träspången",
    en: "Misty Boardwalk Swamp",
    skyTop: 0x257482,
    skyBottom: 0xb2e6d0,
    fog: 0x8cc9b6,
    sun: 0xfff0b8,
    sunIntensity: 1.75,
    hemiSky: 0xb8ead6,
    hemiGround: 0x235232,
    grass: 0x3b8440,
    grassDark: 0x204d2a,
    pathColor: 0x8c6036,
    leafA: 0x2d7d4a,
    leafB: 0x5ca848,
    berryColor: 0xf43f5e,
    stations: [
      ["bridge", 1],
      ["eat", 1],
      ["drink", 1],
      ["meadow", 1],
      ["eat", 1],
      ["bridge", 1],
      ["drink", 1],
      ["lantern", 1],
      ["eat", 1],
      ["bridge", 1],
      ["drink", 1],
    ],
  },
  {
    id: "mountain",
    icon: "⛰️",
    sv: "Branta Bergsstigen",
    en: "Steep Mountain Climb",
    skyTop: 0x1c7ae8,
    skyBottom: 0xcceaff,
    fog: 0xaed4f5,
    sun: 0xfff7dc,
    sunIntensity: 2.15,
    hemiSky: 0xcce8ff,
    hemiGround: 0x4c585c,
    grass: 0x628c46,
    grassDark: 0x5c666e,
    pathColor: 0xb49c7e,
    leafA: 0x246e42,
    leafB: 0x9c5ad8,
    berryColor: 0x3b82f6,
    stations: [
      ["meadow", 1],
      ["eat", 1],
      ["drink", 1],
      ["meadow", 1],
      ["bridge", 1],
      ["eat", 1],
      ["drink", 1],
      ["meadow", 1],
      ["lantern", 1],
      ["eat", 1],
      ["drink", 1],
    ],
  },
  {
    id: "snow",
    icon: "❄️",
    sv: "Snöklädda Alppasset",
    en: "Snowy Alpine Pass",
    skyTop: 0x1874e6,
    skyBottom: 0xe6f7ff,
    fog: 0xccebff,
    sun: 0xffffff,
    sunIntensity: 2.25,
    hemiSky: 0xe0f4ff,
    hemiGround: 0x8fb8d8,
    grass: 0xf2f8ff,
    grassDark: 0xc8e2fa,
    pathColor: 0xd6ecff,
    leafA: 0x1e6c4a,
    leafB: 0xf4fbff,
    berryColor: 0xf43f5e,
    stations: [
      ["meadow", 1],
      ["lantern", 1],
      ["drink", 1],
      ["eat", 1],
      ["meadow", 1],
      ["lantern", 1],
      ["drink", 1],
      ["bridge", 1],
      ["meadow", 1],
      ["lantern", 1],
      ["drink", 1],
    ],
  },
  {
    id: "valley",
    icon: "🌅",
    sv: "Gyllene Dalen & Målhagen",
    en: "Golden Valley & Grand Stable",
    skyTop: 0x2c94ff,
    skyBottom: 0xffe8ae,
    fog: 0xf0e4be,
    sun: 0xffe290,
    sunIntensity: 2.15,
    hemiSky: 0xfff0cc,
    hemiGround: 0x429434,
    grass: 0x62cc38,
    grassDark: 0x389428,
    pathColor: 0xe5b66e,
    leafA: 0x52c442,
    leafB: 0xffc83d,
    berryColor: 0xf59e0b,
    stations: [
      ["meadow", 1],
      ["eat", 1],
      ["apple", 1],
      ["drink", 1],
      ["meadow", 1],
      ["bridge", 1],
      ["eat", 1],
      ["apple", 1],
      ["lantern", 1],
      ["meadow", 1],
    ],
  },
];

export type WalkStop = Station<WalkKind>;

export const WALK_STOPS: readonly WalkStop[] = layTrail(FOREST_STRETCHES, undefined, "finale");

export const firstWalkStopOf = (land: number): number => firstStationOf(WALK_STOPS, land);
export const walkProgress = (n: number): number => trailProgress(n, WALK_STOPS);
export const entersForestStretch = (n: number): boolean => entersStretch(WALK_STOPS, n);

export const WALK_ICON: Record<WalkKind, string> = {
  eat: "🫐",
  drink: "💧",
  apple: "🍎",
  bridge: "🌉",
  lantern: "🏮",
  meadow: "🌸",
  finale: "🏆",
};

export const WALK_PROMPT: Record<WalkKind, { sv: string; en: string }> = {
  eat: { sv: "Hästen äter på busken — slå vidare!", en: "Munching the bush — hit to walk on!" },
  drink: { sv: "Hästen dricker vatten — slå vidare!", en: "Drinking water — hit to walk on!" },
  apple: { sv: "Skaka ner mogna äpplen åt hästen!", en: "Shake down ripe apples for your horse!" },
  bridge: { sv: "Promenera över den knarrande träbron!", en: "Stroll across the creaking wooden bridge!" },
  lantern: { sv: "Tänd skogens glödande lyktor!", en: "Light up the glowing trail lanterns!" },
  meadow: { sv: "Trava & galoppera fram längs stigen!", en: "Trot and canter onward along the trail!" },
  finale: { sv: "Framme i Gyllene Målhagen — alla djuren firar!", en: "Welcome to the Golden Stable — all animals celebrate!" },
};

export const ANIMAL_BY_STOP: readonly AnimalKind[] = WALK_STOPS.map((s, idx) => {
  if (s.kind === "finale") return "deer";
  const biome = FOREST_STRETCHES[s.land]?.id ?? "birch";
  if (biome === "birch") return idx % 3 === 0 ? "rabbit" : idx % 3 === 1 ? "butterflies" : "birds";
  if (biome === "brook") return s.kind === "bridge" || s.kind === "drink" ? "ducks" : idx % 2 === 0 ? "deer" : "squirrel";
  if (biome === "dark") return idx % 2 === 0 ? "owl" : "fox";
  if (biome === "swamp") return idx % 2 === 0 ? "frog" : "ducks";
  if (biome === "mountain") return idx % 2 === 0 ? "eagle" : "deer";
  if (biome === "snow") return idx % 2 === 0 ? "hare" : "owl";
  return idx % 3 === 0 ? "butterflies" : idx % 3 === 1 ? "deer" : "birds";
});

export const ANIMAL_CALLOUT: Record<AnimalKind, { icon: string; sv: string; en: string }> = {
  rabbit: { icon: "🐇", sv: "En liten kanin skuttar glatt bredvid stigen!", en: "A little rabbit hops happily beside the trail!" },
  squirrel: { icon: "🐿️", sv: "En busig ekorre kikar fram vid stubben!", en: "A playful squirrel peeks out by the stump!" },
  fox: { icon: "🦊", sv: "Titta — en nyfiken räv kikar fram i mörka skogen!", en: "Look — a curious red fox peeks out in the dark forest!" },
  deer: { icon: "🦌", sv: "Ett ståtligt rådjur betar bredvid stigen!", en: "A gentle deer is grazing beside the trail!" },
  owl: { icon: "🦉", sv: "En klok uggla blinkar från grenen ovanför!", en: "A wise owl blinks down from the branch above!" },
  ducks: { icon: "🦆", sv: "Änderna plaskar glatt i vattnet!", en: "Woodland ducks paddle happily in the water!" },
  birds: { icon: "🐦", sv: "Skogsfåglar sjunger och fladdrar i solstrålarna!", en: "Woodland songbirds flutter and sing in the sunbeams!" },
  butterflies: { icon: "🦋", sv: "Färgglada fjärilar dansar över blommorna!", en: "Bright butterflies dance above the wildflowers!" },
  frog: { icon: "🐸", sv: "Kvack! En grön träskgroda hoppar på näckrosbladet!", en: "Ribbit! A bright green swamp frog leaps on the lily pad!" },
  eagle: { icon: "🦅", sv: "En mäktig bergsörn svävar högt över klipporna!", en: "A mighty mountain eagle soars high above the cliffs!" },
  hare: { icon: "🐇", sv: "En vit fjällhare skuttar fram i gnistrande snö!", en: "A snowy alpine hare bounds across the sparkling snow!" },
};

export const STOP_REACTION: Record<WalkKind, { sv: string; en: string }> = {
  eat: { sv: "Mums! Saftiga bär — nu travar vi vidare!", en: "Yum! Juicy berries — let's trot onward!" },
  drink: { sv: "Friskt källvatten! Nu fortsätter vandringen!", en: "Cool spring water! Onward down the trail!" },
  apple: { sv: "Plopp, plopp! Mogna äpplen regnar ner till hästen!", en: "Plop, plop! Ripe red apples tumble down for the horse!" },
  bridge: { sv: "Klapp-klapp över plankorna!", en: "Clip-clop across the wooden planks!" },
  lantern: { sv: "Pling! Lyktorna lyser upp hela stigen!", en: "Chime! The trail lanterns glow warmly ahead!" },
  meadow: { sv: "Hopp & galopp framåt i äventyret!", en: "Hop and canter onward into the adventure!" },
  finale: { sv: "Hurra! Vilken magisk vandring genom alla sju landskap!", en: "Hooray! What a magical trek across all seven biomes!" },
};

export type ForestWalkSave = {
  stop: number;
  lap: number;
  shots: number;
  coat: PonyChoice;
  animalsSeen: number;
};

const SAVE_KEY = "swingworld.horseForestWalk.v2";

export const freshForestWalk = (lap = 1, coat: PonyChoice = "sol"): ForestWalkSave => ({
  stop: 0,
  lap,
  shots: 0,
  coat,
  animalsSeen: 0,
});

export function loadForestWalk(): ForestWalkSave {
  const raw = readSaved<ForestWalkSave>(SAVE_KEY);
  const coat = raw?.coat && WALK_COATS.includes(raw.coat) ? raw.coat : "sol";
  return {
    stop: whole(raw?.stop, 0, WALK_STOPS.length - 1),
    lap: whole(raw?.lap, 1, 999),
    shots: whole(raw?.shots, 0, 999999),
    coat,
    animalsSeen: whole(raw?.animalsSeen, 0, 999999),
  };
}

export const saveForestWalk = (state: ForestWalkSave): void => writeSaved(SAVE_KEY, state);

