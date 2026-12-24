// The commentator: a line about each shot once the ball has come to rest - where it finished and
// what is left - shown as a caption and, if the player wants, spoken by the browser's own voice.
// (Bonus hits, penalties and the score on a hole have their own call-outs; this is the plain golf.)
import type { CourseSurface } from "./courseTypes";

export type CommentaryMode = "off" | "text" | "voice";

const KEY = "swingworld.commentary";

export function getCommentaryMode(): CommentaryMode {
  try {
    const v = globalThis.localStorage?.getItem(KEY);
    if (v === "off" || v === "text" || v === "voice") return v;
  } catch {
    /* no storage: the default */
  }
  return "text";
}

export function setCommentaryMode(mode: CommentaryMode): void {
  try {
    globalThis.localStorage?.setItem(KEY, mode);
  } catch {
    /* no storage: the choice lasts the session */
  }
  if (mode !== "voice") stopSpeaking();
}

export type ShotForComment = {
  /** Which stroke on the hole this was (1 = the tee shot). */
  stroke: number;
  par: number;
  from: CourseSurface;
  to: CourseSurface;
  /** From where it was struck to where it lies (m). */
  totalM: number;
  toPinBeforeM: number;
  toPinM: number;
};

type Line = [sv: string, en: string];

/** Metres as they are said: one decimal under ten metres, whole metres beyond. */
function metres(v: number): [sv: string, en: string] {
  if (v < 9.95) {
    const s = (Math.round(v * 10) / 10).toFixed(1);
    return [s.replace(".", ","), s];
  }
  const s = String(Math.round(v));
  return [s, s];
}

/**
 * What the commentator says of a shot, or null when there is nothing to say (a tap of a metre).
 * `pick` chooses among the ways of saying the same thing: any whole number, the same line for the same number.
 */
export function commentOnShot(s: ShotForComment, pick: number): { sv: string; en: string } | null {
  if (s.totalM < 1.5) return null;
  const [dSv, dEn] = metres(s.toPinM);
  const [tSv, tEn] = metres(s.totalM);
  const onGreen = (x: CourseSurface): boolean => x === "green" || x === "fringe";
  let lines: Line[];
  if (onGreen(s.from) && onGreen(s.to)) {
    // a putt that stayed out
    if (s.toPinM <= 1.0) lines = [["Nära! {d} m kvar.", "So close! {d} m left."], ["Strök kanten – {d} m kvar.", "Burned the edge – {d} m left."]];
    else if (s.toPinM < s.toPinBeforeM * 0.35) lines = [["Bra tempo, {d} m kvar.", "Good pace, {d} m left."], ["Fin putt – {d} m till hålet.", "Nice roll – {d} m to the hole."]];
    else lines = [["Den tog inte – {d} m kvar.", "Didn't drop – {d} m left."], ["{d} m kvar, en putt till.", "{d} m left, one more putt."]];
  } else if (s.to === "green") {
    if (s.toPinM <= 2) lines = [["Vilket slag! {d} m från flaggan.", "What a shot! {d} m from the flag."], ["Dödar flaggan – {d} m kvar!", "Stone dead – {d} m left!"]];
    else if (s.from === "bunker") lines = [["Fint ur sanden – {d} m kvar.", "Nicely out of the sand – {d} m left."]];
    else if (s.stroke === 1 && s.par === 3) lines = [["Träffar green från tee – {d} m från flaggan.", "Finds the green from the tee – {d} m from the flag."], ["På green i ett slag, {d} m kvar.", "On in one, {d} m left."]];
    else if (s.toPinM <= 8) lines = [["På green, {d} m från flaggan.", "On the green, {d} m from the flag."], ["Fint inspel – {d} m kvar.", "Lovely approach – {d} m left."]];
    else lines = [["På green, men en lång putt väntar: {d} m.", "On the green, with a long putt to come: {d} m."], ["Green träffad – {d} m kvar.", "Green found – {d} m left."]];
  } else if (s.to === "fringe") {
    lines = [["Precis utanför green – {d} m till flaggan.", "Just off the green – {d} m to the flag."]];
  } else if (s.to === "bunker") {
    lines = [["I bunkern. {d} m kvar till flaggan.", "In the bunker. {d} m to the flag."], ["Sand! {d} m kvar.", "Sand! {d} m left."]];
  } else if (s.toPinM > s.toPinBeforeM + 5) {
    lines = [["Åt fel håll – {d} m kvar.", "The wrong way – {d} m left."]];
  } else if (s.stroke === 1 && s.par >= 4 && s.totalM >= 150) {
    // the drive (a tee shot that went a drive's length: a lay-up or a duff is just a shot)
    if (s.to === "fairway" && s.totalM >= 250) lines = [["Vilken smäll – {t} meter, mitt i fairway!", "What a hit – {t} metres, middle of the fairway!"], ["{t} meter och klippt gräs. Den satt!", "{t} metres and short grass. Flushed!"]];
    else if (s.to === "fairway") lines = [["Mitt i fairway, {t} meter.", "Middle of the fairway, {t} metres."], ["Fin drive – {t} meter och klippt gräs.", "Good drive – {t} metres and short grass."], ["Rakt och bra: {t} meter.", "Straight and true: {t} metres."]];
    else if (s.to === "semi") lines = [["I första klippningen, {t} meter ut.", "In the first cut, {t} metres out."]];
    else lines = [["Ut i ruffen efter {t} meter.", "Into the rough after {t} metres."], ["{t} meter – men i ruffen.", "{t} metres – but in the rough."]];
  } else if (s.to === "fairway") {
    lines = s.from === "fairway" || s.from === "tee"
      ? [["{d} m kvar till flaggan.", "{d} m to the flag."], ["Bra läge, {d} m kvar.", "Good spot, {d} m left."]]
      : [["Tillbaka på fairway – {d} m kvar.", "Back on the fairway – {d} m left."]];
  } else if (s.to === "semi") {
    lines = [["Första klippningen, {d} m kvar.", "The first cut, {d} m left."]];
  } else if (s.to === "rough") {
    lines = [["I ruffen, {d} m kvar.", "In the rough, {d} m left."], ["Ruff. {d} m till flaggan.", "Rough. {d} m to the flag."]];
  } else {
    lines = [["{d} m kvar till flaggan.", "{d} m to the flag."]];
  }
  const line = lines[Math.abs(Math.trunc(pick)) % lines.length];
  return {
    sv: line[0].replace("{d}", dSv).replace("{t}", tSv),
    en: line[1].replace("{d}", dEn).replace("{t}", tEn),
  };
}

/** Say a line aloud with the browser's own voice (nothing happens where there is none). */
export function speakComment(text: string, locale: "sv" | "en"): void {
  const synth = (globalThis as { speechSynthesis?: SpeechSynthesis }).speechSynthesis;
  if (!synth || typeof SpeechSynthesisUtterance === "undefined") return;
  // letters, digits, punctuation and spaces: the symbols of a call-out are for the eye
  const plain = text.replace(/[^\p{L}\p{N}\p{P}\p{Z}]/gu, "").replace(/\s+/g, " ").trim();
  if (!plain) return;
  const u = new SpeechSynthesisUtterance(plain.replace(/(\d) m\b/g, locale === "sv" ? "$1 meter" : "$1 metres"));
  u.lang = locale === "sv" ? "sv-SE" : "en-GB";
  // A voice of the language, and a plain one: left to itself a browser may read English with the
  // first English voice it has (on a Mac those are the novelty voices), or Swedish with an English
  // voice where there is no Swedish one. With no voice of the language the line stays a caption.
  const voices = synth.getVoices().filter((v) => v.lang.toLowerCase().startsWith(locale));
  if (synth.getVoices().length > 0 && voices.length === 0) return;
  const liked = locale === "sv" ? ["Alva", "Klara", "Oskar", "Google svenska", "Microsoft"] : ["Daniel", "Serena", "Kate", "Oliver", "Samantha", "Karen", "Moira", "Tessa", "Alex", "Google UK English", "Google US English", "Microsoft"];
  let voice: SpeechSynthesisVoice | undefined;
  for (const name of liked) {
    voice = voices.find((v) => v.name.startsWith(name));
    if (voice) break;
  }
  if (voice) {
    u.voice = voice;
    u.lang = voice.lang;
  }
  u.rate = 1.05;
  u.volume = 0.9;
  // Said after whatever is being said (the game's narrator may be using the same voice), never over
  // it; and with a line already waiting its turn this one stays a caption, so the voice does not
  // fall behind the play.
  if (synth.pending) return;
  synth.speak(u);
}

export function stopSpeaking(): void {
  (globalThis as { speechSynthesis?: SpeechSynthesis }).speechSynthesis?.cancel();
}
