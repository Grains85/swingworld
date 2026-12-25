// A round of minigolf: who plays next, the strokes on every hole, and what the card adds up to. Pure.
export const MAX_STROKES = 7;

export type Seat = { x: number; z: number; strokes: number; done: boolean; holed: boolean };
export type Round = {
  /** card[player][hole]: strokes, 0 while the hole is unplayed */
  card: number[][];
  seats: Seat[];
  hole: number;
  active: number;
};

const fresh = (): Seat => ({ x: 0, z: 0, strokes: 0, done: false, holed: false });

export function newRound(players: number, holes: number): Round {
  const n = Math.max(1, Math.min(4, Math.round(players)));
  return { card: Array.from({ length: n }, () => new Array<number>(holes).fill(0)), seats: Array.from({ length: n }, fresh), hole: 0, active: 0 };
}

/** On to a hole: everyone on the tee, the honour going round. */
export function toHole(r: Round, hole: number): void {
  r.hole = hole;
  r.seats = r.card.map(fresh);
  for (const line of r.card) line[hole] = 0;
  r.active = hole % r.card.length;
}

export type Ended = "rest" | "hole" | "water";

/** The active player's shot has come to its end. `penalty`: the water costs a stroke. */
export function shotEnded(r: Round, how: Ended, x: number, z: number, penalty: boolean): void {
  const s = r.seats[r.active];
  s.strokes += 1;
  if (how === "hole") {
    s.done = s.holed = true;
  } else {
    // (from the water it is played again from where it was struck)
    if (how === "rest") {
      s.x = x;
      s.z = z;
    } else if (penalty) s.strokes += 1;
    if (s.strokes >= MAX_STROKES) {
      s.strokes = MAX_STROKES;
      s.done = true;
    }
  }
  if (s.done) r.card[r.active][r.hole] = s.strokes;
}

/** Whose turn it is after a shot: the next in line still playing the hole; -1 when everyone is done. */
export function nextUp(r: Round): number {
  const n = r.seats.length;
  for (let i = 1; i <= n; i++) {
    const k = (r.active + i) % n;
    if (!r.seats[k].done) return k;
  }
  return -1;
}

export const total = (line: readonly number[]): number => line.reduce((a, b) => a + b, 0);

/** Strokes over (+) or under (-) par on the holes played. */
export function toPar(line: readonly number[], pars: readonly number[]): number {
  return line.reduce((a, s, i) => (s > 0 ? a + s - pars[i] : a), 0);
}

export const parText = (n: number): string => (n === 0 ? "E" : n > 0 ? "+" + n : "\u2212" + -n);

export function scoreName(strokes: number, par: number, holed: boolean): readonly [string, string] {
  if (!holed) return ["Vidare till nästa!", "On to the next!"];
  if (strokes === 1) return ["HOLE IN ONE!", "HOLE IN ONE!"];
  const d = strokes - par;
  if (d <= -2) return ["EAGLE!", "EAGLE!"];
  if (d === -1) return ["BIRDIE!", "BIRDIE!"];
  if (d === 0) return ["PAR!", "PAR!"];
  if (d === 1) return ["BOGEY", "BOGEY"];
  return ["I HÅL!", "IN THE HOLE!"];
}

export const coinsFor = (strokes: number, par: number, holed: boolean): number => (!holed ? 0 : strokes === 1 ? 5 : strokes < par ? 3 : strokes === par ? 2 : 1);

/** The players with the fewest strokes. */
export function leaders(card: readonly (readonly number[])[]): number[] {
  const sums = card.map(total);
  const best = Math.min(...sums);
  return sums.flatMap((s, i) => (s === best ? [i] : []));
}
