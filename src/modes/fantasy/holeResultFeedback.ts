import { getPlayerToPar, type FantasySession } from "./fantasyMultiplayer";

/**
 * Hole-out feedback: the big score banner when a ball is holed, and the previous-hole
 * results card that stays on the next hole until its first shot. Pure state, no DOM, so the
 * lifecycle can be tested in node.
 */

export type ScoreTone = "gold" | "birdie" | "par" | "bogey" | "over";

export type ScoreTerm = {
  sv: string;
  en: string;
  /** Short badge text without the exclamation mark (for the results card). */
  badgeSv: string;
  badgeEn: string;
  diff: number;
  tone: ScoreTone;
};

/** Golf name of a hole score, in Swedish and English. */
export function golfScoreTerm(strokes: number, par: number): ScoreTerm {
  const s = Math.max(1, Math.round(strokes));
  const diff = s - par;
  const make = (sv: string, en: string, tone: ScoreTone, bang = true): ScoreTerm => ({
    sv: bang ? sv + "!" : sv,
    en: bang ? en + "!" : en,
    badgeSv: sv,
    badgeEn: en,
    diff,
    tone,
  });
  if (s === 1) return make("HOLE-IN-ONE", "HOLE IN ONE", "gold");
  if (diff <= -3) return make("ALBATROSS", "ALBATROSS", "gold");
  if (diff === -2) return make("EAGLE", "EAGLE", "gold");
  if (diff === -1) return make("BIRDIE", "BIRDIE", "birdie");
  if (diff === 0) return make("PAR", "PAR", "par", false);
  if (diff === 1) return make("BOGEY", "BOGEY", "bogey", false);
  if (diff === 2) return make("DUBBELBOGEY", "DOUBLE BOGEY", "over", false);
  if (diff === 3) return make("TRIPPELBOGEY", "TRIPLE BOGEY", "over", false);
  return make("+" + diff, "+" + diff, "over", false);
}

/** "E", "-2", "+3" */
export function formatToPar(toPar: number): string {
  if (!Number.isFinite(toPar) || toPar === 0) return "E";
  return toPar > 0 ? "+" + toPar : String(toPar);
}

export type HoleOutKind = "holed" | "gimme" | "autoputt" | "pickedup";

export type HoleOutBannerModel = {
  playerName: string;
  color: string;
  strokes: number;
  par: number;
  holeNumber: number;
  toPar: number;
  kind: HoleOutKind;
  autoPutt: number;
  multiplayer: boolean;
  term: ScoreTerm;
};

export type PrevHoleRow = {
  name: string;
  color: string;
  strokes: number;
  toPar: number;
  term: ScoreTerm;
};

export type PrevHoleResults = {
  /** 0-based index of the hole that was played. */
  holeIndex: number;
  holeNumber: number;
  par: number;
  rows: PrevHoleRow[];
};

export function buildHoleOutBanner(
  session: FantasySession,
  pars: number[],
  strokes: number,
  par: number,
  holeNumber: number,
  kind: HoleOutKind,
  autoPutt = 0,
): HoleOutBannerModel {
  const player = session.players[session.activePlayerIndex] ?? session.players[0];
  const s = Math.max(1, Math.round(strokes));
  return {
    playerName: player?.name ?? "",
    color: player?.color ?? "#ffffff",
    strokes: s,
    par,
    holeNumber,
    toPar: player ? getPlayerToPar(player, pars) : 0,
    kind,
    autoPutt,
    multiplayer: session.players.length > 1,
    term: golfScoreTerm(s, par),
  };
}

export function buildPrevHoleResults(
  session: FantasySession,
  pars: number[],
  holeIndex: number,
  holeNumber: number,
  par: number,
  strokesByPlayer: number[],
): PrevHoleResults {
  return {
    holeIndex,
    holeNumber,
    par,
    rows: session.players.map((p, i) => {
      const strokes = Math.max(0, Math.round(strokesByPlayer[i] ?? p.strokesByHole[holeIndex] ?? 0));
      return {
        name: p.name,
        color: p.color,
        strokes,
        toPar: getPlayerToPar(p, pars),
        term: golfScoreTerm(Math.max(1, strokes), par),
      };
    }),
  };
}

/**
 * Lifecycle of the previous-hole results card:
 * - remembered when every ball of a hole is in,
 * - shown when the round then moves on to exactly the next hole,
 * - hidden by the first shot of that hole, a manual dismiss, a jump/replay, a new round or leaving.
 */
export class PreviousHoleResultsState {
  private pending: PrevHoleResults | null = null;
  private shown: PrevHoleResults | null = null;

  /** Every player has finished the hole: keep its results for the next hole. */
  remember(results: PrevHoleResults): void {
    this.pending = results.rows.some((r) => r.strokes > 0) ? results : null;
  }

  /**
   * A hole was loaded. `natural` is true only when the round advanced by itself after the hole
   * was played out. Returns the card to show, or null.
   */
  holeLoaded(holeIndex: number, natural: boolean): PrevHoleResults | null {
    const pending = this.pending;
    this.pending = null;
    this.shown = null;
    if (natural && pending && pending.holeIndex + 1 === holeIndex && holeIndex > 0) {
      this.shown = pending;
    }
    return this.shown;
  }

  /** The first shot of the new hole was struck. */
  firstShot(): void {
    this.shown = null;
  }

  dismiss(): void {
    this.shown = null;
  }

  reset(): void {
    this.pending = null;
    this.shown = null;
  }

  visible(): PrevHoleResults | null {
    return this.shown;
  }
}
