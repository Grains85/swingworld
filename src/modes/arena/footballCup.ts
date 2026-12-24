// ============================================================================
// The football cup: the penalty game played as a tournament. A cup is three
// matches (quarter-final, semi-final, final), each a shootout of five penalties
// against a team that takes its own five: after every penalty of the player's,
// the other team takes one. Most goals after five wins; level, and it goes on
// one penalty each until one team is ahead. A match is over as soon as it is
// decided. A win takes the player on, the final won makes them champions; a
// defeat ends the cup. Either way the next penalty starts a new cup.
//
// The other team's penalties are not played out: each goes in with a chance
// that rises round by round (and is kinder in the Barn profile). They come from
// a seeded sequence, so a cup can be played over in a test.
//
// Pure: no three.js, no DOM (tested under Node).
// ============================================================================

export type CupRound = { sv: string; en: string; chance: number };

/** The rounds of a cup and how often the other team scores in each. */
export const CUP_ROUNDS: readonly CupRound[] = [
  { sv: "Kvartsfinal", en: "Quarter-final", chance: 0.38 },
  { sv: "Semifinal", en: "Semi-final", chance: 0.52 },
  { sv: "Final", en: "Final", chance: 0.64 },
];

/** Teams to meet (made up). */
export const CUP_TEAMS: readonly { sv: string; en: string }[] = [
  { sv: "Rävarna", en: "The Foxes" },
  { sv: "Ugglorna", en: "The Owls" },
  { sv: "Blixtarna", en: "The Bolts" },
  { sv: "Björnarna", en: "The Bears" },
  { sv: "Kometerna", en: "The Comets" },
  { sv: "Vikingarna", en: "The Vikings" },
  { sv: "Hajarna", en: "The Sharks" },
  { sv: "Drakarna", en: "The Dragons" },
];

/** Penalties each in a shootout before it goes to one each. */
export const CUP_KICKS = 5;
/** In the Barn profile the other team scores this much less often. */
export const CUP_EASY = 0.62;

export type CupEvent = {
  /** "kick": the match goes on. Otherwise this penalty decided the match. */
  kind: "kick" | "match-won" | "match-lost" | "champion";
  /** The other team's penalty that followed went in. */
  theirGoal: boolean;
  /** The match's score after it. */
  you: number;
  them: number;
};

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class FootballCup {
  /** Which round is being played (index into CUP_ROUNDS). */
  round = 0;
  /** The match's penalties so far: true for a goal. */
  yours: boolean[] = [];
  theirs: boolean[] = [];
  /** How the last match ended, until the next penalty starts the next one (null while a match is played). */
  ended: CupEvent["kind"] | null = null;
  /** Cups won since the game was started. */
  titles = 0;
  private opponents: number[] = [];
  private random: () => number;

  constructor(seed = Date.now()) {
    this.random = mulberry32(seed);
    this.newCup();
  }

  /** A new cup from the quarter-final, against three teams drawn for it. */
  newCup(): void {
    const pool = CUP_TEAMS.map((_t, i) => i);
    this.opponents = CUP_ROUNDS.map(() => pool.splice(Math.floor(this.random() * pool.length), 1)[0]);
    this.round = 0;
    this.yours = [];
    this.theirs = [];
    this.ended = null;
  }

  get you(): number {
    return this.yours.filter(Boolean).length;
  }

  get them(): number {
    return this.theirs.filter(Boolean).length;
  }

  get opponent(): { sv: string; en: string } {
    return CUP_TEAMS[this.opponents[this.round]];
  }

  /** The number of the penalty about to be taken in this match (1..). */
  get kickNumber(): number {
    return (this.ended ? 0 : this.yours.length) + 1;
  }

  /** The shootout is past its five penalties each: one each until it is decided. */
  get suddenDeath(): boolean {
    return !this.ended && this.yours.length >= CUP_KICKS;
  }

  /**
   * The player has taken a penalty; the other team then takes theirs (unless the player's has
   * already decided the match).
   * @param easy the Barn profile: the other team scores less often
   */
  kick(goal: boolean, easy = false): CupEvent {
    if (this.ended) this.next();
    this.yours.push(goal);
    let theirGoal = false;
    if (!this.decided(true)) {
      const round = CUP_ROUNDS[this.round];
      theirGoal = this.random() < round.chance * (easy ? CUP_EASY : 1);
      this.theirs.push(theirGoal);
    }
    const you = this.you;
    const them = this.them;
    if (!this.decided(false)) return { kind: "kick", theirGoal, you, them };
    const won = you > them;
    const kind: CupEvent["kind"] = !won ? "match-lost" : this.round === CUP_ROUNDS.length - 1 ? "champion" : "match-won";
    if (kind === "champion") this.titles += 1;
    this.ended = kind;
    return { kind, theirGoal, you, them };
  }

  /** After a match: on to the next round, or a new cup after a final won or a match lost. */
  private next(): void {
    if (this.ended === "match-won") {
      this.round += 1;
      this.yours = [];
      this.theirs = [];
      this.ended = null;
    } else {
      this.newCup();
    }
  }

  /**
   * Whether the match is settled. `midRound`: the player has taken one penalty more than the other
   * team, whose reply is still to come.
   */
  private decided(midRound: boolean): boolean {
    const you = this.you;
    const them = this.them;
    const taken = this.yours.length;
    if (taken <= CUP_KICKS) {
      const yoursLeft = CUP_KICKS - taken;
      const theirsLeft = CUP_KICKS - this.theirs.length;
      // ahead by more than the other side can still make up
      if (you > them + theirsLeft || them > you + yoursLeft) return true;
      if (midRound || taken < CUP_KICKS) return false;
      return you !== them;
    }
    // one each: settled when both have taken theirs and one is ahead
    return !midRound && you !== them;
  }

  /** The match in a line, for the hint: round, opponent and which penalty is next (the score is on the scoreboard), or how it ended. */
  line(sv: boolean): string {
    const round = CUP_ROUNDS[this.ended === "match-won" ? this.round + 1 : this.ended ? 0 : this.round];
    if (this.ended === "match-won") {
      return sv ? `Seger ${this.you}–${this.them}! Vidare till ${round.sv.toLowerCase()}` : `You win ${this.you}–${this.them}! On to the ${round.en.toLowerCase()}`;
    }
    if (this.ended === "champion") return sv ? `CUPMÄSTARE! Finalen vanns ${this.you}–${this.them}. Ny cup väntar` : `CUP CHAMPIONS! The final was won ${this.you}–${this.them}. A new cup awaits`;
    if (this.ended === "match-lost") {
      return sv ? `${this.opponent.sv} vann ${this.them}–${this.you}. Bra kämpat! Ny cup väntar` : `${this.opponent.en} won ${this.them}–${this.you}. Well played! A new cup awaits`;
    }
    const kick = this.suddenDeath ? (sv ? "avgörande straff" : "deciding penalty") : (sv ? `straff ${this.kickNumber} av ${CUP_KICKS}` : `penalty ${this.kickNumber} of ${CUP_KICKS}`);
    return sv ? `${round.sv} mot ${this.opponent.sv} · ${kick}` : `${round.en} v ${this.opponent.en} · ${kick}`;
  }
}
