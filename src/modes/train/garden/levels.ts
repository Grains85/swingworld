// Trädgårdsförsvar 3D: the 99 levels. A level is a long stretch of play (some fifteen swings) that ends with
// a boss; the next one simply carries on. What changes is what the player sees: the garden's weather, the
// zombies' clothes and which boss comes. Nothing here stops the game or asks for anything.
// Pure data and arithmetic, so that the whole plan can be tested without a picture (server/gardenLevelsTest.mjs).

export const LAST_LEVEL = 99;
/** Zombies to send flying before the level's boss comes out. */
export const ZOMBIES_PER_LEVEL = 40;

export type HatKind = "cap" | "sunhat" | "straw" | "witch" | "beanie" | "flowers" | "rainhat" | "space" | "horns" | "party";
export type BossKind = "golfer" | "mower" | "mushroom" | "pumpkin" | "snowman" | "bee" | "snail" | "gnome" | "caterpillar" | "king" | "emperor";
export type WeatherKind = "none" | "glitter" | "leaves" | "fireflies" | "snow" | "petals" | "rain" | "stardust" | "embers" | "confetti";

/** How the garden looks: everything is blended from one look to the next while the game goes on. */
export type GardenLook = {
  sv: string;
  en: string;
  sun: number;
  sunPower: number;
  sky: number;
  ground: number;
  skyPower: number;
  /** How much of the picture-light (reflections, fill) is left: 1 = a sunny day. */
  ambient: number;
  /** The painted street and houses, multiplied by this. */
  street: number;
  /** A veil over the painted sky: its colour high up and low down, how thick it is and how many stars shine through. */
  veilTop: number;
  veilLow: number;
  veil: number;
  stars: number;
  /** What lies on the lawn: its colour and how much of it. */
  cover: number;
  coverAmount: number;
  /** The season's colour in the leaves of the trees, and how far it has taken over from the green. */
  leaves: readonly [color: number, amount: number];
  weather: WeatherKind;
  hat: HatKind;
  /** The zombies' jackets. */
  jackets: readonly [number, number];
};

export const LOOKS: readonly GardenLook[] = [
  {
    sv: "Sommar", en: "Summer",
    sun: 0xfff1cc, sunPower: 1.72, sky: 0xdff5ff, ground: 0x458e34, skyPower: 1.15, ambient: 1, street: 0xffffff,
    veilTop: 0x4aa8f0, veilLow: 0xcfeaff, veil: 0, stars: 0,
    cover: 0xffffff, coverAmount: 0, leaves: [0x5a8f3a, 0], weather: "none", hat: "cap", jackets: [0x3f7fd0, 0xe0604a],
  },
  {
    sv: "Solnedgång", en: "Sunset",
    sun: 0xffa64d, sunPower: 1.9, sky: 0xffc89a, ground: 0x6b6a2c, skyPower: 0.95, ambient: 0.72, street: 0xffb27a,
    veilTop: 0x7a4bb0, veilLow: 0xff9a4a, veil: 0.72, stars: 0.12,
    cover: 0xffb84a, coverAmount: 0.12, leaves: [0x9a8a2c, 0.55], weather: "glitter", hat: "sunhat", jackets: [0xe0567a, 0x2f8f9d],
  },
  {
    sv: "Höst", en: "Autumn",
    sun: 0xffd39a, sunPower: 1.55, sky: 0xf2e4cf, ground: 0x7a5a2c, skyPower: 1.05, ambient: 0.9, street: 0xffdcb0,
    veilTop: 0x6fa6c8, veilLow: 0xf6dcae, veil: 0.35, stars: 0,
    cover: 0xd9691e, coverAmount: 0.62, leaves: [0xd8641c, 0.88], weather: "leaves", hat: "straw", jackets: [0x9a5a22, 0xa33b2a],
  },
  {
    sv: "Spöknatt", en: "Spooky night",
    sun: 0xb79cff, sunPower: 1.15, sky: 0x8a78e0, ground: 0x2c3a52, skyPower: 0.95, ambient: 0.42, street: 0x5a4f96,
    veilTop: 0x140a38, veilLow: 0x5a2f8c, veil: 0.94, stars: 0.8,
    cover: 0x6a3fc0, coverAmount: 0.22, leaves: [0x5a3f9a, 0.65], weather: "fireflies", hat: "witch", jackets: [0x3a2560, 0xc25a12],
  },
  {
    sv: "Vinter", en: "Winter",
    sun: 0xeaf4ff, sunPower: 1.5, sky: 0xe6f2ff, ground: 0x9fb8cc, skyPower: 1.15, ambient: 0.95, street: 0xd6e6fa,
    veilTop: 0x8fb4d8, veilLow: 0xeaf4fc, veil: 0.55, stars: 0,
    cover: 0xf4faff, coverAmount: 0.95, leaves: [0xeef6ff, 0.92], weather: "snow", hat: "beanie", jackets: [0x2a68b8, 0xb8323f],
  },
  {
    sv: "Körsbärsblom", en: "Cherry blossom",
    sun: 0xffe6ee, sunPower: 1.6, sky: 0xffe2f0, ground: 0x6fa04c, skyPower: 1.12, ambient: 1, street: 0xffe4ee,
    veilTop: 0x8ec5f5, veilLow: 0xffd3e4, veil: 0.42, stars: 0,
    cover: 0xff9cc4, coverAmount: 0.42, leaves: [0xff9cc8, 0.92], weather: "petals", hat: "flowers", jackets: [0x7dbb4a, 0xb65ac8],
  },
  {
    sv: "Sommarregn", en: "Summer rain",
    sun: 0xc8dcea, sunPower: 1.05, sky: 0xb8d2e6, ground: 0x3c6a48, skyPower: 1.1, ambient: 0.75, street: 0x9db8cc,
    veilTop: 0x4f6d88, veilLow: 0xa9c2d4, veil: 0.8, stars: 0,
    cover: 0x4f93c4, coverAmount: 0.24, leaves: [0x3f8a4a, 0.4], weather: "rain", hat: "rainhat", jackets: [0xe8b51c, 0x2f77b8],
  },
  {
    sv: "Rymdnatt", en: "Space night",
    sun: 0x9fd8ff, sunPower: 1.25, sky: 0x6fb4ff, ground: 0x1f5a6a, skyPower: 0.95, ambient: 0.45, street: 0x3f6aa8,
    veilTop: 0x040a2a, veilLow: 0x14588c, veil: 0.96, stars: 1,
    cover: 0x22c8c0, coverAmount: 0.24, leaves: [0x2aa8b0, 0.65], weather: "stardust", hat: "space", jackets: [0xd8dde8, 0x8d9bb8],
  },
  {
    sv: "Glödnatt", en: "Ember night",
    sun: 0xff7a3c, sunPower: 1.5, sky: 0xff9a6a, ground: 0x5a2418, skyPower: 0.85, ambient: 0.45, street: 0xa04a34,
    veilTop: 0x2a0c1c, veilLow: 0xc8582c, veil: 0.88, stars: 0.25,
    cover: 0x3a1a16, coverAmount: 0.6, leaves: [0xb8381c, 0.8], weather: "embers", hat: "horns", jackets: [0x7a2018, 0x4a4a52],
  },
  {
    sv: "Fest", en: "Party",
    sun: 0xffe9a8, sunPower: 1.8, sky: 0xffe6ff, ground: 0x4aa04a, skyPower: 1.2, ambient: 1.05, street: 0xfff0e4,
    veilTop: 0x5a6cf0, veilLow: 0xffc0e6, veil: 0.5, stars: 0.2,
    cover: 0xffd23f, coverAmount: 0.3, leaves: [0xf0b22e, 0.75], weather: "confetti", hat: "party", jackets: [0xe23f8f, 0x2fa8e0],
  },
];

/** The sky the last fireworks go up in. */
export const FINALE_LOOK: GardenLook = {
  sv: "Finalen", en: "The finale",
  sun: 0x9ab4ff, sunPower: 0.95, sky: 0x7a8cff, ground: 0x24483c, skyPower: 0.85, ambient: 0.4, street: 0x35457c,
  veilTop: 0x03061c, veilLow: 0x1b2f6e, veil: 0.97, stars: 1,
  cover: 0xffd23f, coverAmount: 0.12, leaves: [0x3a6a8a, 0.45], weather: "none", hat: "party", jackets: [0xe23f8f, 0x2fa8e0],
};

/** In the first ten levels every look has the boss that goes with it. After that they are shifted, so no two levels are alike. */
const BOSS_OF_LOOK: readonly BossKind[] = ["golfer", "mower", "mushroom", "pumpkin", "snowman", "bee", "snail", "gnome", "caterpillar", "king"];

export const BOSS_NAMES: Record<BossKind, { sv: string; en: string }> = {
  golfer: { sv: "Golfjätten", en: "The Golf Giant" },
  mower: { sv: "Gräsklippar-Gunnar", en: "Mower Morris" },
  mushroom: { sv: "Flugsvampen", en: "The Toadstool" },
  pumpkin: { sv: "Jättepumpan", en: "The Giant Pumpkin" },
  snowman: { sv: "Snögubben", en: "The Snowman" },
  bee: { sv: "Monsterhumlan", en: "The Monster Bumblebee" },
  snail: { sv: "Supersnigeln", en: "The Super Snail" },
  gnome: { sv: "Robottomten", en: "The Robot Gnome" },
  caterpillar: { sv: "Jättelarven", en: "The Giant Caterpillar" },
  king: { sv: "Zombiekungen", en: "The Zombie King" },
  emperor: { sv: "Zombiekejsaren", en: "The Zombie Emperor" },
};

export type LevelPlan = {
  level: number;
  look: GardenLook;
  /** The bosses at the level's end: one, three in every tenth level, the emperor in the last. */
  bosses: readonly BossKind[];
  /** Hits each of them takes. */
  hearts: number;
  bossScale: number;
  zombieSpeed: number;
};

export function levelPlan(level: number): LevelPlan {
  const n = Math.max(1, Math.min(LAST_LEVEL, Math.round(level)));
  const step = (n - 1) % 10;
  const lap = Math.floor((n - 1) / 10);
  const boss = (i: number) => BOSS_OF_LOOK[(step + lap * 3 + i) % 10];
  const last = n === LAST_LEVEL;
  const gang = !last && n % 10 === 0;
  return {
    level: n,
    look: LOOKS[step],
    bosses: last ? ["emperor"] : gang ? [boss(0), boss(4), boss(7)] : [boss(0)],
    hearts: last ? 5 : gang ? 1 : 3,
    bossScale: last ? 2 : gang ? 1.1 : 1.4 + lap * 0.03,
    zombieSpeed: 1 + (n - 1) * 0.004,
  };
}

// ---- how far the family has come (kept between evenings: 99 levels are more than one sitting)

export type GardenProgress = { level: number; shots: number; zombies: number; bosses: number };
const SAVE_KEY = "swingworld.garden3d";

export function freshProgress(): GardenProgress {
  return { level: 1, shots: 0, zombies: 0, bosses: 0 };
}

const whole = (v: unknown, least: number, most: number): number =>
  typeof v === "number" && Number.isFinite(v) ? Math.max(least, Math.min(most, Math.round(v))) : least;

export function loadProgress(): GardenProgress {
  const fresh = freshProgress();
  try {
    if (typeof window === "undefined") return fresh;
    const saved = JSON.parse(window.localStorage?.getItem(SAVE_KEY) ?? "null") as Partial<GardenProgress> | null;
    if (saved) {
      fresh.level = whole(saved.level, 1, LAST_LEVEL);
      fresh.shots = whole(saved.shots, 0, 1e7);
      fresh.zombies = whole(saved.zombies, 0, 1e7);
      fresh.bosses = whole(saved.bosses, 0, 1e7);
    }
    // ?level=99: straight to a level, to look at it (nothing is saved until that level is done)
    const asked = Number(new URLSearchParams(window.location?.search ?? "").get("level"));
    if (asked >= 1) fresh.level = whole(asked, 1, LAST_LEVEL);
  } catch {
    // no storage here: the game starts at level 1 every time
  }
  return fresh;
}

export function saveProgress(p: GardenProgress): void {
  try {
    if (typeof window !== "undefined") window.localStorage?.setItem(SAVE_KEY, JSON.stringify(p));
  } catch {
    // storage refused: play goes on, only the level is forgotten
  }
}
