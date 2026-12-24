// ============================================================================
// The narrator's lines: every thing the voice can say, in Swedish and English,
// each with a few takes so the same sentence is not heard twice running.
//
// A take is one recorded clip: public/voice/<locale>/<id>-<n>.<ext> (n from 1),
// listed in public/voice/manifest.json. The clips are made from this file by
// scripts/voice/generate.mjs (npm run voice); server/voiceTest.mjs fails when
// the manifest and this catalogue disagree. A line with no clip is not said:
// the browser's own synthetic voice is never used (a good voice or none).
// ============================================================================

export type VoiceLocale = "sv" | "en";

export type VoiceLineId =
  | "welcome"
  | "nice"
  | "great"
  | "streak"
  | "rocket"
  | "try-again"
  | "next-player"
  | "sticker"
  | "level-up"
  | "calibrating"
  | "calibrated";

export const VOICE_LINES: Readonly<Record<VoiceLineId, Readonly<Record<VoiceLocale, readonly string[]>>>> = {
  welcome: {
    sv: ["Nu kör vi!", "Välkommen! Slå när du är redo.", "Då börjar vi!"],
    en: ["Here we go!", "Welcome! Swing when you are ready.", "Let's begin!"],
  },
  nice: {
    sv: ["Snyggt!", "Bra slag!", "Träff!", "Där satt den!", "Snyggt jobbat!"],
    en: ["Nice!", "Good shot!", "A hit!", "Got it!", "Nicely done!"],
  },
  great: {
    sv: ["Wow, vilket slag!", "Fantastiskt!", "Vilken träff!", "Helt otroligt!"],
    en: ["Wow, what a shot!", "Fantastic!", "What a hit!", "Unbelievable!"],
  },
  streak: {
    sv: ["Tre i rad!", "Du är i toppform!", "Det bara fortsätter!"],
    en: ["Three in a row!", "You are on fire!", "It just keeps going!"],
  },
  rocket: {
    sv: ["Vilken raket!", "Oj, den gick långt!"],
    en: ["What a rocket!", "Whoa, that went far!"],
  },
  "try-again": {
    sv: ["Försök igen!", "Nästan! En gång till.", "Bra försök!"],
    en: ["Try again!", "Almost! One more time.", "Good try!"],
  },
  "next-player": {
    sv: ["Nästa spelare!", "Nu är det nästa spelares tur.", "Byt spelare!"],
    en: ["Next player!", "It is the next player's turn.", "Swap players!"],
  },
  sticker: {
    sv: ["Du fick ett nytt klistermärke!", "Ett nytt klistermärke till samlingen!"],
    en: ["You got a new sticker!", "A new sticker for the collection!"],
  },
  "level-up": {
    sv: ["Ny nivå! Bra jobbat!", "Du har gått upp en nivå!"],
    en: ["New level! Well done!", "You have gone up a level!"],
  },
  calibrating: {
    sv: ["Slå några bollar, så lär jag mig hur du svingar."],
    en: ["Hit a few balls, and I will learn how you swing."],
  },
  calibrated: {
    sv: ["Nu vet jag hur du svingar. Lycka till!", "Tack! Nu är spelet inställt för dig."],
    en: ["Now I know how you swing. Good luck!", "Thanks! The game is now set up for you."],
  },
};

export const VOICE_LINE_IDS = Object.keys(VOICE_LINES) as VoiceLineId[];

/** public/voice/manifest.json: for each locale, each line's clips in take order (paths under public/voice/). */
export type VoiceManifest = Partial<Record<VoiceLocale, Record<string, string[]>>>;

/** The file name a take is recorded under, without its extension. */
export function clipStem(id: VoiceLineId, take: number): string {
  return id + "-" + (take + 1);
}

/** The recorded clip of a take (a path under public/voice/), or null when that take has none. */
export function clipFor(manifest: VoiceManifest | null, locale: VoiceLocale, id: VoiceLineId, take: number): string | null {
  const clip = manifest?.[locale]?.[id]?.[take];
  return typeof clip === "string" && clip ? clip : null;
}
