// Skogspromenad med häst: the stretches, stops, horse behaviors, woodland animals, and saved progress.
// Built on the shared trail engine (modes/train/journey/trail.ts).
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

export type AnimalKind =
  | "rabbit"
  | "squirrel"
  | "fox"
  | "deer"
  | "owl"
  | "ducks"
  | "birds"
  | "butterflies";

export type ForestStretch = {
  id: string;
  sv: string;
  en: string;
  skyTop: number;
  skyBottom: number;
  fog: number;
  sun: number;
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
    id: "meadow",
    sv: "Stallhagen & Björkgläntan",
    en: "Stable Meadow & Birch Glade",
    skyTop: 0x2ea0ff,
    skyBottom: 0xd8f5ff,
    fog: 0xbde9ff,
    sun: 0xfff5d1,
    grass: 0x4ec43c,
    grassDark: 0x2c8a2a,
    pathColor: 0xd9a86c,
    leafA: 0x3eb848,
    leafB: 0x8be044,
    berryColor: 0xff3b6b,
    stations: [
      ["eat", 1],
      ["meadow", 1],
      ["eat", 1],
      ["drink", 1],
      ["apple", 1],
      ["bridge", 1],
    ],
  },
  {
    id: "berries",
    sv: "Bärbuskarnas stig",
    en: "Berry Bush Trail",
    skyTop: 0x2692f5,
    skyBottom: 0xcff2ff,
    fog: 0xb3e4fa,
    sun: 0xfff2c2,
    grass: 0x3cb840,
    grassDark: 0x1f762b,
    pathColor: 0xcf9b62,
    leafA: 0x2ea84a,
    leafB: 0x6cd94e,
    berryColor: 0xe11d48,
    stations: [
      ["eat", 1],
      ["eat", 1],
      ["meadow", 1],
      ["drink", 1],
      ["eat", 1],
      ["lantern", 1],
    ],
  },
  {
    id: "brook",
    sv: "Kluckande Skogsbäcken",
    en: "Babbling Forest Brook",
    skyTop: 0x1c94f2,
    skyBottom: 0xc9f8ff,
    fog: 0xaee8f8,
    sun: 0xfff8dc,
    grass: 0x36bf54,
    grassDark: 0x1d7c40,
    pathColor: 0xd6ae78,
    leafA: 0x2ca85c,
    leafB: 0x66db78,
    berryColor: 0x3b82f6,
    stations: [
      ["drink", 1],
      ["bridge", 1],
      ["eat", 1],
      ["drink", 1],
      ["meadow", 1],
      ["bridge", 1],
    ],
  },
  {
    id: "apple",
    sv: "Rådjursgläntan & Äppellunden",
    en: "Deer Glade & Apple Grove",
    skyTop: 0x34a2ff,
    skyBottom: 0xfff1c9,
    fog: 0xd8f0d0,
    sun: 0xffe8a8,
    grass: 0x58c436,
    grassDark: 0x358624,
    pathColor: 0xdca563,
    leafA: 0x55be38,
    leafB: 0xa8de3c,
    berryColor: 0xef4444,
    stations: [
      ["apple", 1],
      ["eat", 1],
      ["meadow", 1],
      ["apple", 1],
      ["drink", 1],
      ["apple", 1],
    ],
  },
  {
    id: "lanterns",
    sv: "Lyktstigen & Uggleeken",
    en: "Lantern Path & Owl Oak",
    skyTop: 0x2f6ed6,
    skyBottom: 0xffd59e,
    fog: 0xf4c998,
    sun: 0xffcf78,
    grass: 0x3da846,
    grassDark: 0x1f6830,
    pathColor: 0xc9925a,
    leafA: 0x2d9444,
    leafB: 0xf0a830,
    berryColor: 0xa855f7,
    stations: [
      ["lantern", 1],
      ["eat", 1],
      ["lantern", 1],
      ["drink", 1],
      ["bridge", 1],
      ["lantern", 1],
    ],
  },
  {
    id: "finale",
    sv: "Gyllene Skogsängen & Målhage",
    en: "Golden Forest Meadow & Stable Finale",
    skyTop: 0x2e9cff,
    skyBottom: 0xfff0be,
    fog: 0xe6f0c8,
    sun: 0xffe696,
    grass: 0x62cb38,
    grassDark: 0x389228,
    pathColor: 0xe2b470,
    leafA: 0x56c442,
    leafB: 0xffc83d,
    berryColor: 0xf59e0b,
    stations: [
      ["meadow", 1],
      ["eat", 1],
      ["drink", 1],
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
  eat: { sv: "Hästen äter på busken — slå för att gå vidare!", en: "The horse is munching the bush — hit to walk on!" },
  drink: { sv: "Hästen dricker ur skogsbäcken — slå för att gå vidare!", en: "The horse is drinking from the brook — hit to walk on!" },
  apple: { sv: "Skaka ner mogna äpplen åt hästen!", en: "Shake down ripe apples for your horse!" },
  bridge: { sv: "Promenera över den mossiga skogsbron!", en: "Stroll across the mossy forest footbridge!" },
  lantern: { sv: "Tänd skogens magiska lyktor!", en: "Light up the magical forest lanterns!" },
  meadow: { sv: "Galoppera genom blomsterängen!", en: "Canter across the wildflower meadow!" },
  finale: { sv: "Framme i Gyllene Målhagen — alla skogens djur firar!", en: "Welcome to the Golden Meadow — all forest friends celebrate!" },
};

export const ANIMAL_BY_STOP: readonly AnimalKind[] = WALK_STOPS.map((s, idx) => {
  if (s.kind === "finale") return "deer";
  if (s.kind === "bridge") return "ducks";
  if (s.kind === "drink") return idx % 2 === 0 ? "ducks" : "butterflies";
  if (s.kind === "lantern") return "owl";
  if (s.kind === "meadow") return idx % 2 === 0 ? "butterflies" : "birds";
  const landId = FOREST_STRETCHES[s.land]?.id;
  if (landId === "meadow") return idx % 2 === 0 ? "rabbit" : "birds";
  if (landId === "berries") return idx % 3 === 0 ? "fox" : idx % 3 === 1 ? "squirrel" : "rabbit";
  if (landId === "brook") return idx % 2 === 0 ? "ducks" : "rabbit";
  if (landId === "apple") return idx % 2 === 0 ? "deer" : "squirrel";
  if (landId === "lanterns") return idx % 2 === 0 ? "owl" : "fox";
  return idx % 2 === 0 ? "deer" : "butterflies";
});

export const ANIMAL_CALLOUT: Record<AnimalKind, { icon: string; sv: string; en: string }> = {
  rabbit: { icon: "🐇", sv: "En liten kanin skuttar glatt bredvid stigen!", en: "A little rabbit hops happily beside the trail!" },
  squirrel: { icon: "🐿️", sv: "En busig ekorre kikar fram vid stubben!", en: "A playful squirrel peeks out by the stump!" },
  fox: { icon: "🦊", sv: "Titta — en nyfiken räv kikar fram bakom stenen!", en: "Look — a curious red fox peeks from behind the rock!" },
  deer: { icon: "🦌", sv: "Ett snällt rådjur betar i den soliga gläntan!", en: "A gentle deer is grazing in the sunlit glade!" },
  owl: { icon: "🦉", sv: "En klok uggla blinkar från ekgrenen ovanför!", en: "A wise owl blinks down from the oak branch above!" },
  ducks: { icon: "🦆", sv: "Änderna plaskar glatt i den klara bäcken!", en: "Woodland ducks paddle happily in the sparkling brook!" },
  birds: { icon: "🐦", sv: "Skogsfåglar sjunger och fladdrar i solstrålarna!", en: "Woodland songbirds flutter and sing in the sunbeams!" },
  butterflies: { icon: "🦋", sv: "Färgglada fjärilar dansar över blommorna!", en: "Bright butterflies dance above the wildflowers!" },
};

export const STOP_REACTION: Record<WalkKind, { sv: string; en: string }> = {
  eat: { sv: "Mums! Saftiga bär — nu travar vi vidare!", en: "Yum! Juicy berries — let's trot onward!" },
  drink: { sv: "Friskt källvatten! Nu fortsätter skogspromenaden!", en: "Cool spring water! Onward down the forest trail!" },
  apple: { sv: "Plopp, plopp! Mogna äpplen regnar ner till hästen!", en: "Plop, plop! Ripe red apples tumble down for the horse!" },
  bridge: { sv: "Klapp-klapp över skogsbron! Kvack säger änderna!", en: "Clip-clop across the footbridge! Quack go the ducks!" },
  lantern: { sv: "Pling! Skogslyktorna lyser upp hela stigen!", en: "Chime! The forest lanterns glow warmly along the path!" },
  meadow: { sv: "Hopp & galopp genom blomsterängen!", en: "Hop and canter through the flower meadow!" },
  finale: { sv: "Hurra! Vilken magisk skogspromenad!", en: "Hooray! What a magical forest walk!" },
};

export type ForestWalkSave = {
  stop: number;
  lap: number;
  shots: number;
  coat: PonyChoice;
  animalsSeen: number;
};

const SAVE_KEY = "swingworld.horseForestWalk.v1";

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

