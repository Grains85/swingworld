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
export const BULLSEYE_MAX_M = 230;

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
