// ============================================================================
// Ways of playing a round other than counting every stroke. Chosen in Round
// Settings; a round with one player is always stroke play.
//
//   skins   Every hole is worth a skin. The player with the fewest strokes on a
//           hole, alone, takes the skins at stake; a tied hole carries its skin
//           over to the next. Most skins after the last hole wins.
//   match   Hole play: the fewest strokes on a hole, alone, wins the hole; a tied
//           hole is halved. Most holes won wins.
//
// Gross scores stay on the card. Only the result uses allocated HCP strokes.
// These formats are the ones Sim Clash plays its party rounds in (MIT,
// https://github.com/robertjackson-engage/sim-clash, docs/modes.md).
//
// Pure: no three.js, no DOM (tested under Node).
// ============================================================================

export type GolfFormat = "stroke" | "skins" | "match";
export const GOLF_FORMATS: readonly GolfFormat[] = ["stroke", "skins", "match"];

export type FormatState = {
  format: GolfFormat;
  /** Skins (or holes) won, per player. */
  won: number[];
  /** Skins carried over from tied holes, on top of the next hole's own. */
  carried: number;
  holes: number;
};

export function newFormatState(format: GolfFormat, players: number): FormatState {
  const n = Math.max(1, Math.min(4, Math.round(players)));
  return { format: n < 2 ? "stroke" : format, won: Array<number>(n).fill(0), carried: 0, holes: 0 };
}

/** Pause competition while a player is alone. Keep tied skins for the next contested hole. */
export function resizeFormatState(
  state: FormatState, format: GolfFormat, count: number, parkedWins: Map<number, number>,
): void {
  const next = newFormatState(format, count);
  state.won.forEach((wins, i) => { if (i >= next.won.length) parkedWins.set(i, wins); });
  state.won = next.won.map((_, i) => state.won[i] ?? parkedWins.get(i) ?? 0);
  state.format = next.format;
}

export type HoleResult = {
  /** Who took the hole (null: tied, or stroke play). */
  winner: number | null;
  /** What it was worth to them (skins: one plus what was carried; match: one). */
  worth: number;
  /** Skins now waiting for the next hole. */
  carried: number;
};

/** A hole has been played out: `strokes` per player (the same order as the round's players). */
export function scoreHole(state: FormatState, strokes: readonly number[], received: readonly number[] = []): HoleResult {
  state.holes += 1;
  if (state.format === "stroke") return { winner: null, worth: 0, carried: 0 };
  let best = Infinity;
  let winner: number | null = null;
  for (let i = 0; i < state.won.length; i++) {
    if (!(strokes[i] > 0)) continue;
    const s = strokes[i] - (received[i] ?? 0);
    if (s < best) {
      best = s;
      winner = i;
    } else if (s === best) {
      winner = null;
    }
  }
  if (winner === null) {
    if (state.format === "skins") state.carried += 1;
    return { winner: null, worth: 0, carried: state.carried };
  }
  const worth = state.format === "skins" ? 1 + state.carried : 1;
  state.won[winner] += worth;
  state.carried = 0;
  return { winner, worth, carried: 0 };
}

/** The players in front (more than one: level), and by how much the first is ahead of the next. */
export function leaders(state: FormatState): { seats: number[]; margin: number } {
  const top = Math.max(...state.won);
  const seats = state.won.map((w, i) => (w === top ? i : -1)).filter((i) => i >= 0);
  const rest = state.won.filter((w) => w !== top);
  return { seats, margin: seats.length === 1 && rest.length > 0 ? top - Math.max(...rest) : seats.length === 1 ? top : 0 };
}

/** What to say when a hole is over, in Swedish and English (empty in stroke play). */
export function holeLine(state: FormatState, result: HoleResult, names: readonly string[]): { sv: string; en: string } {
  if (state.format === "stroke") return { sv: "", en: "" };
  const skins = state.format === "skins";
  if (result.winner === null) {
    return skins
      ? { sv: `Delat hål! ${result.carried + 1} skins på nästa hål`, en: `Hole tied! ${result.carried + 1} skins on the next hole` }
      : { sv: "Delat hål!", en: "Hole halved!" };
  }
  const who = names[result.winner] ?? "";
  const lead = leaders(state);
  const tail =
    lead.seats.length > 1
      ? { sv: "Det står lika.", en: "All square." }
      : skins
        ? { sv: `${names[lead.seats[0]]} leder med ${state.won[lead.seats[0]]} skins.`, en: `${names[lead.seats[0]]} leads with ${state.won[lead.seats[0]]} skins.` }
        : { sv: `${names[lead.seats[0]]} leder med ${lead.margin}.`, en: `${names[lead.seats[0]]} is ${lead.margin} up.` };
  return skins
    ? { sv: `${who} tar ${result.worth} skin${result.worth > 1 ? "s" : ""}! ${tail.sv}`, en: `${who} takes ${result.worth} skin${result.worth > 1 ? "s" : ""}! ${tail.en}` }
    : { sv: `${who} vinner hålet! ${tail.sv}`, en: `${who} wins the hole! ${tail.en}` };
}

/** What to say when the round is over (empty in stroke play). */
export function roundLine(state: FormatState, names: readonly string[]): { sv: string; en: string; winners: number[] } {
  if (state.format === "stroke") return { sv: "", en: "", winners: [] };
  const lead = leaders(state);
  const unit = state.format === "skins" ? "skins" : state.format === "match" ? "hål" : "";
  const unitEn = state.format === "skins" ? "skins" : "holes";
  if (lead.seats.length > 1) {
    const all = lead.seats.map((i) => names[i]).join(" & ");
    return { sv: `Oavgjort mellan ${all}!`, en: `A tie between ${all}!`, winners: lead.seats };
  }
  const w = lead.seats[0];
  return { sv: `${names[w]} vinner med ${state.won[w]} ${unit}!`, en: `${names[w]} wins with ${state.won[w]} ${unitEn}!`, winners: [w] };
}
