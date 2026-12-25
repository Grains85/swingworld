// ============================================================================
// The rules of Bullseye, without anything to draw them with (tested under
// Node; TargetGameMode.ts puts them on the screen).
//
// Bullseye: darts with a golf ball, on rings on the ground. Each player first
// hits one ball as well as they can; where it stops is how far away their own
// target is set. Then five balls at it. A five-year-old's target stands 15 m
// out and a grown-up's 180 m, and both play the same game: do that again.
// The rings and what they are worth follow Sim Clash's Bullseye (MIT,
// https://github.com/robertjackson-engage/sim-clash, docs/modes.md).
// ============================================================================

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

// ---------------------------------------------------------------------------
// Bullseye
// ---------------------------------------------------------------------------

/** Ring radii at a target 60 m out (m), the bullseye first. */
export const BULLSEYE_RINGS: readonly number[] = [3, 7, 11, 15, 19];
/** What a ball at rest inside each ring is worth, the bullseye first. */
export const BULLSEYE_POINTS: readonly number[] = [50, 25, 15, 10, 5];
/** Balls at the target after the one that sets it. */
export const BULLSEYE_BALLS = 5;
/** The nearest and farthest a target is set (m). */
export const BULLSEYE_MIN_M = 12;
export const BULLSEYE_MAX_M = 260;

// The tee stands on the brow of a hill and the range runs down from it into a valley, so that rings
// on the ground are looked down on. A grass bank right in front of the tee lifts the ball clear of
// the targets close by; from its foot the hill is steepest and then flattens out. Wherever a target
// is set, 12 m out or 260, the line of sight comes in well above the slope it lies on.
/** Where the level tee ends and the bank begins, where the bank ends, and how high it is (m). */
export const BULLSEYE_BANK_EDGE_M = 1.2;
export const BULLSEYE_BANK_FOOT_M = 7;
const BANK_M = 5;
/** How far the hill falls from there to the valley floor, and how quickly (m). */
const HILL_M = 34;
const HILL_LENGTH_M = 90;

/** How far below the tee the ground lies `forwardM` out from it (m). */
export function bullseyeDrop(forwardM: number): number {
  const d = Math.max(0, forwardM - BULLSEYE_BANK_EDGE_M);
  const t = Math.min(1, d / (BULLSEYE_BANK_FOOT_M - BULLSEYE_BANK_EDGE_M));
  return BANK_M * t * t * (3 - 2 * t) + HILL_M * (1 - Math.exp(-d / HILL_LENGTH_M));
}

/** How steeply the range falls `forwardM` out (metres down per metre forward). */
export function bullseyeSlope(forwardM: number): number {
  return (bullseyeDrop(forwardM + 0.25) - bullseyeDrop(forwardM - 0.25)) / 0.5;
}

/** How much bigger or smaller than at 60 m the rings are drawn and counted: a target close by is small, a far one large. */
export function bullseyeScale(targetM: number): number {
  return clamp(targetM / 60, 0.5, 2.2);
}

/** The ring a ball `missM` from the middle of a target `targetM` out lies in (0 = the bullseye; -1 = outside), and its points. */
export function bullseyeRing(missM: number, targetM: number): { ring: number; points: number } {
  const k = bullseyeScale(targetM);
  for (let i = 0; i < BULLSEYE_RINGS.length; i++) {
    // (a ball on a ring's line is in)
    if (missM <= BULLSEYE_RINGS[i] * k + 1e-9) return { ring: i, points: BULLSEYE_POINTS[i] };
  }
  return { ring: -1, points: 0 };
}

export type BullseyePlayer = {
  /** How far out this player's target stands (m); null until their first ball has set it. */
  targetM: number | null;
  /** Balls played at the target this round. */
  balls: number;
  points: number;
  rounds: number;
};

export function newBullseyePlayer(): BullseyePlayer {
  return { targetM: null, balls: 0, points: 0, rounds: 0 };
}

export type BullseyeResult =
  | { kind: "set"; targetM: number }
  | { kind: "ball"; ring: number; points: number; missM: number; ball: number; roundOver: boolean };

/**
 * A ball has come to rest `forwardM` down the range and `sideM` to the side of the line.
 * The first ball of a round sets the player's target that far out (on the line); the next
 * BULLSEYE_BALLS are scored at it, after which the next round starts with a new first ball.
 */
export function bullseyeBall(p: BullseyePlayer, forwardM: number, sideM: number): BullseyeResult {
  if (p.targetM === null) {
    p.targetM = clamp(Number.isFinite(forwardM) ? forwardM : BULLSEYE_MIN_M, BULLSEYE_MIN_M, BULLSEYE_MAX_M);
    p.balls = 0;
    return { kind: "set", targetM: p.targetM };
  }
  const missM = Math.hypot(forwardM - p.targetM, sideM);
  const { ring, points } = bullseyeRing(missM, p.targetM);
  p.balls += 1;
  p.points += points;
  const ball = p.balls;
  const roundOver = p.balls >= BULLSEYE_BALLS;
  if (roundOver) {
    p.targetM = null;
    p.balls = 0;
    p.rounds += 1;
  }
  return { kind: "ball", ring, points, missM, ball, roundOver };
}
