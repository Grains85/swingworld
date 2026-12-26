// Trädgårdsäventyret: the whole journey, written down. Somebody has carried off the garden's big alarm clock, and
// the zombies (who are only walking in their sleep) cannot wake up. So off we go, from the garden's gate through
// eight lands to the Dream Castle, one swing at a time: every ball gets something done, and after every ball one
// runs on. Pure data and saving; how it looks is land.ts, how it plays GardenAdventureMode.ts.
import type { BossKind, HatKind, WeatherKind } from "../garden/levels";

/** What a stop is about. Whatever it is, one ball does it. */
export type DeedKind = "zombies" | "cage" | "wall" | "tower" | "cake" | "water" | "bridge" | "boss" | "bell";
/** How one gets on to the next stop. */
export type RideKind = "run" | "hop" | "sled" | "balloon" | "cart";
export type LandId = "garden" | "pumpkins" | "mill" | "mushrooms" | "snow" | "beach" | "mine" | "castle";

type Words = { sv: string; en: string };

export type Land = Words & {
  id: LandId;
  boss: BossKind;
  ride: RideKind;
  weather: WeatherKind;
  hats: readonly HatKind[];
  clothes: readonly [number, number];
  /** What is done here, in order, and with how many balls. */
  deeds: readonly (readonly [Exclude<DeedKind, "boss" | "bell">, number])[];
  /** What the hedgehog in the rucksack says on the way in, and when the boss turns up. */
  hello: Words;
  bossTalk: Words;
};

export const BOSS_HEARTS = 3;

export const LANDS: readonly Land[] = [
  {
    id: "garden", sv: "Trädgården", en: "The Garden", boss: "gnome", ride: "run", weather: "none", hats: ["cap", "straw"], clothes: [0x3f7fd0, 0xe0604a],
    deeds: [["zombies", 3], ["cage", 2], ["wall", 2], ["cake", 1]],
    hello: { sv: "Någon har tagit väckarklockan! Nu går alla zombier i sömnen.", en: "Somebody took the alarm clock! Now all the zombies walk in their sleep." },
    bossTalk: { sv: "Robottomten vaktar grinden. Tre bollar, sen är vi ute!", en: "The Robot Gnome guards the gate. Three balls and we are out!" },
  },
  {
    id: "pumpkins", sv: "Pumpafälten", en: "The Pumpkin Fields", boss: "pumpkin", ride: "run", weather: "leaves", hats: ["witch", "straw"], clothes: [0xe07a2a, 0x7a4fc0],
    deeds: [["zombies", 2], ["tower", 2], ["cage", 2], ["cake", 2]],
    hello: { sv: "Spåren går rakt genom pumporna. Kom!", en: "The tracks go straight through the pumpkins. Come on!" },
    bossTalk: { sv: "Oj. Den pumpan rörde på sig.", en: "Uh-oh. That pumpkin moved." },
  },
  {
    id: "mill", sv: "Kvarnbäcken", en: "Mill Stream", boss: "snail", ride: "run", weather: "petals", hats: ["flowers", "rainhat"], clothes: [0x2f9f8f, 0xe2b13a],
    deeds: [["bridge", 1], ["zombies", 2], ["water", 2], ["cage", 2], ["bridge", 1]],
    hello: { sv: "Bron är uppe. Skjut ner den!", en: "The bridge is up. Shoot it down!" },
    bossTalk: { sv: "Supersnigeln! Den hinner vi i alla fall ifatt.", en: "The Super Snail! That one we can catch, at least." },
  },
  {
    id: "mushrooms", sv: "Svampskogen", en: "The Mushroom Wood", boss: "mushroom", ride: "hop", weather: "fireflies", hats: ["beanie", "horns"], clothes: [0xc04a7a, 0x3f6fb8],
    deeds: [["zombies", 2], ["cage", 2], ["tower", 2], ["wall", 2]],
    hello: { sv: "Svamparna studsar! Håll i dig!", en: "The mushrooms are bouncy! Hold on!" },
    bossTalk: { sv: "Flugsvampen vill inte släppa förbi oss.", en: "The Toadstool will not let us through." },
  },
  {
    id: "snow", sv: "Snöberget", en: "Snow Mountain", boss: "snowman", ride: "sled", weather: "snow", hats: ["beanie", "horns"], clothes: [0x4a90d8, 0xd84a5a],
    deeds: [["wall", 2], ["zombies", 3], ["cake", 1], ["cage", 2]],
    hello: { sv: "Brr! Hoppa på kälken.", en: "Brr! Jump on the sledge." },
    bossTalk: { sv: "Snögubben! Sikta på morotsnäsan.", en: "The Snowman! Aim at the carrot." },
  },
  {
    id: "beach", sv: "Långa stranden", en: "Long Beach", boss: "golfer", ride: "balloon", weather: "glitter", hats: ["sunhat", "straw"], clothes: [0xff8a5a, 0x2fa8c8],
    deeds: [["zombies", 2], ["water", 2], ["tower", 2], ["cage", 1], ["bridge", 1]],
    hello: { sv: "En luftballong! Den lånar vi.", en: "A hot-air balloon! We will borrow that." },
    bossTalk: { sv: "Golfjätten tror att han slår längst. Visa honom!", en: "The Golf Giant thinks he hits furthest. Show him!" },
  },
  {
    id: "mine", sv: "Mullvadsgruvan", en: "The Mole Mine", boss: "mower", ride: "cart", weather: "embers", hats: ["space", "cap"], clothes: [0x7a5fc0, 0xd8902a],
    deeds: [["cake", 2], ["wall", 2], ["zombies", 2], ["tower", 2]],
    hello: { sv: "Fram med gruvvagnen! Här luktar det krut.", en: "Bring out the mine cart! It smells of gunpowder here." },
    bossTalk: { sv: "Gräsklippar-Gunnar har kört fel. Hjälp honom hem!", en: "Mower Morris took a wrong turn. Help him home!" },
  },
  {
    id: "castle", sv: "Drömslottet", en: "The Dream Castle", boss: "king", ride: "run", weather: "stardust", hats: ["party", "space"], clothes: [0x5a6ae0, 0xe05a9a],
    deeds: [["zombies", 2], ["cage", 2], ["wall", 2], ["cake", 1]],
    hello: { sv: "Där är slottet! Och klockan hänger högst upp.", en: "There is the castle! And the clock is right at the top." },
    bossTalk: { sv: "Zombiekungen snarkar så att marken skakar.", en: "The Zombie King snores so the ground shakes." },
  },
];

export const DEED_WORDS: Record<DeedKind, Words> = {
  zombies: { sv: "Skjutsa hem zombierna", en: "Send the zombies home" },
  cage: { sv: "Rädda vännerna", en: "Free the friends" },
  wall: { sv: "Spräng kuddmuren", en: "Blow up the pillow wall" },
  tower: { sv: "Välta vakttornet", en: "Topple the watchtower" },
  cake: { sv: "Tänd fyrverkerierna", en: "Light the fireworks" },
  water: { sv: "Spräng vattentornet", en: "Burst the water tower" },
  bridge: { sv: "Fäll ner bron", en: "Bring down the bridge" },
  boss: { sv: "Boss", en: "Boss" },
  bell: { sv: "Ring i väckarklockan!", en: "Ring the alarm clock!" },
};

/** What a wall is made of, and is called, where one is. */
export const WALL_WORDS: Partial<Record<LandId, Words>> = {
  garden: { sv: "Spräng krukmuren", en: "Blow up the wall of pots" },
  mushrooms: { sv: "Spräng timmerstapeln", en: "Blow up the pile of logs" },
  snow: { sv: "Spräng snöbollsmuren", en: "Blow up the snowball wall" },
  mine: { sv: "Spräng lådberget", en: "Blow up the heap of crates" },
};

/** A picture for each deed, for those who do not read yet. */
export const DEED_ICON: Record<DeedKind, string> = { zombies: "🧟", cage: "🗝️", wall: "💥", tower: "🗼", cake: "🎆", water: "💧", bridge: "🌉", boss: "👑", bell: "⏰" };

/** What the hedgehog says now and then: after a good one, after one that went astray, and when nothing happens for a while. */
export const CHATTER: Record<"good" | "astray" | "waiting", readonly Words[]> = {
  good: [
    { sv: "Pang! Där satt den.", en: "Bang! Right on it." },
    { sv: "Såg du hatten? Den flög högst.", en: "Did you see the hat? It flew the highest." },
    { sv: "Igen, igen!", en: "Again, again!" },
    { sv: "Jag blundade. Träffade vi?", en: "I had my eyes shut. Did we hit?" },
    { sv: "De landar mjukt. Jag har kollat.", en: "They land softly. I have checked." },
    { sv: "Nu blir det kvällsmat hemma hos zombierna.", en: "Now it is supper time at the zombies'." },
  ],
  astray: [
    { sv: "En löpeld! Det var väl meningen?", en: "A trail of sparks! You meant to do that, right?" },
    { sv: "Omvägar är också vägar.", en: "A detour is a way as well." },
    { sv: "Snyggt skruvad!", en: "Nicely curved!" },
  ],
  waiting: [
    { sv: "Ta din tid. De sover ju.", en: "Take your time. They are asleep, after all." },
    { sv: "Psst. Slå när du vill.", en: "Psst. Swing whenever you like." },
    { sv: "Jag har ett äpple i ryggsäcken, om det drar ut på tiden.", en: "I have an apple in the rucksack, if this takes a while." },
  ],
};

/** How the zombies have gathered this time. */
export type Gathering = "crowd" | "pins" | "tower" | "line" | "ring";
export const GATHERINGS: readonly Gathering[] = ["crowd", "pins", "line", "tower", "ring"];

export type Stop = {
  n: number;
  land: number;
  kind: DeedKind;
  /** Ball `i` of `of` for the deed at hand. */
  i: number;
  of: number;
};

/** Every stop from the garden gate to the clock. */
export const STOPS: readonly Stop[] = (() => {
  const stops: Stop[] = [];
  const put = (land: number, kind: DeedKind, of: number) => {
    for (let i = 0; i < of; i++) stops.push({ n: stops.length, land, kind, i, of });
  };
  LANDS.forEach((l, land) => {
    for (const [kind, of] of l.deeds) put(land, kind, of);
    put(land, "boss", BOSS_HEARTS);
  });
  put(LANDS.length - 1, "bell", 1);
  return stops;
})();

export const firstStopOf = (land: number): number => STOPS.findIndex((s) => s.land === land);

// ---- where one has got to is remembered after every ball

export type Journey = { stop: number; lap: number; shots: number; zombies: number; friends: number };
const SAVE_KEY = "swingworld.gardenAdventure";

export const freshJourney = (): Journey => ({ stop: 0, lap: 1, shots: 0, zombies: 0, friends: 0 });

const whole = (v: unknown, least: number, most: number): number => (typeof v === "number" && Number.isFinite(v) ? Math.max(least, Math.min(most, Math.round(v))) : least);

export function loadJourney(): Journey {
  const j = freshJourney();
  try {
    if (typeof window === "undefined") return j;
    const saved = JSON.parse(window.localStorage?.getItem(SAVE_KEY) ?? "null") as Partial<Journey> | null;
    if (saved) {
      j.stop = whole(saved.stop, 0, STOPS.length - 1);
      j.lap = whole(saved.lap, 1, 999);
      j.shots = whole(saved.shots, 0, 1e7);
      j.zombies = whole(saved.zombies, 0, 1e7);
      j.friends = whole(saved.friends, 0, 1e7);
    }
    // ?land=5: straight to a land, to look at it
    const asked = Number(new URLSearchParams(window.location?.search ?? "").get("land"));
    if (asked >= 1) j.stop = firstStopOf(whole(asked, 1, LANDS.length) - 1);
  } catch {
    // no storage here: the journey starts at the gate every time
  }
  return j;
}

export function saveJourney(j: Journey): void {
  try {
    if (typeof window !== "undefined") window.localStorage?.setItem(SAVE_KEY, JSON.stringify(j));
  } catch {
    // storage refused: the journey goes on, only the place is forgotten
  }
}
