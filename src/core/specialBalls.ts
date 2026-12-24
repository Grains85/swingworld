// ============================================================================
// Special balls: a ball that does something a golf ball does not. A player wins
// one with every new sticker and every new rank (core/players.ts), and it is
// played by itself on their next full swing in a golf round - nothing to choose,
// nothing to click.
//
// Each ball is a handful of numbers laid over the ordinary flight, as Sim
// Clash's power-up balls are (MIT, https://github.com/robertjackson-engage/sim-clash,
// docs/arcade.md); the numbers here are Swingworld's own.
//
// Pure: no three.js, no DOM (tested under Node).
// ============================================================================
import type { ShotEvent } from "./events";

export type SpecialBallId = "rocket" | "feather" | "laser" | "skipper" | "magnet" | "ghost" | "sticky" | "gold";

export type SpecialBall = {
  id: SpecialBallId;
  icon: string;
  sv: string;
  en: string;
  /** What it does, in a few words (shown when it is won). */
  svNote: string;
  enNote: string;
  /** The ball leaves this much faster than it was struck. */
  speedScale?: number;
  /** Gravity on this ball in flight, relative to the round's. */
  gravityScale?: number;
  /** The share of the swing's direction off the line, and of its side spin, that is kept. */
  curveKeep?: number;
  /** Skips off water up to this many times. */
  waterSkips?: number;
  /** Drawn to the flag with this strength (see ballDynamics steerTowardsPin), and the cup takes it from this far (m). */
  magnet?: number;
  cupRadiusM?: number;
  /** Flies through the trees. */
  ghost?: boolean;
  /** Stops where it lands. */
  sticky?: boolean;
  /** Extra coins for the swing. */
  coins?: number;
};

export const SPECIAL_BALLS: Readonly<Record<SpecialBallId, SpecialBall>> = {
  rocket: { id: "rocket", icon: "🚀", sv: "Raketboll", en: "Rocket ball", svNote: "flyger mycket längre", enNote: "flies much farther", speedScale: 1.4 },
  feather: { id: "feather", icon: "🪶", sv: "Fjäderboll", en: "Feather ball", svNote: "svävar länge i luften", enNote: "floats a long time", gravityScale: 0.55 },
  laser: { id: "laser", icon: "🎯", sv: "Laserboll", en: "Laser ball", svNote: "går spikrakt", enNote: "goes dead straight", curveKeep: 0.15 },
  skipper: { id: "skipper", icon: "🌊", sv: "Stenstudsboll", en: "Skipper ball", svNote: "studsar på vattnet", enNote: "skips across water", waterSkips: 5 },
  magnet: { id: "magnet", icon: "🧲", sv: "Magnetboll", en: "Magnet ball", svNote: "dras mot flaggan", enNote: "is drawn to the flag", magnet: 0.6, cupRadiusM: 1.4 },
  ghost: { id: "ghost", icon: "👻", sv: "Spökboll", en: "Ghost ball", svNote: "flyger rakt genom träden", enNote: "flies straight through trees", ghost: true },
  sticky: { id: "sticky", icon: "🍯", sv: "Klisterboll", en: "Sticky ball", svNote: "stannar där den landar", enNote: "stops where it lands", sticky: true },
  gold: { id: "gold", icon: "🥇", sv: "Guldboll", en: "Gold ball", svNote: "ger tio extra mynt", enNote: "pays ten extra coins", coins: 10 },
};

/** The order balls are won in, round and round: every player meets them all. */
export const SPECIAL_BALL_ORDER: readonly SpecialBallId[] = ["rocket", "feather", "laser", "skipper", "magnet", "ghost", "sticky", "gold"];

export function specialBall(id: string | null | undefined): SpecialBall | null {
  return id && Object.prototype.hasOwnProperty.call(SPECIAL_BALLS, id) ? SPECIAL_BALLS[id as SpecialBallId] : null;
}

/** No special ball leaves faster than this (m/s). */
export const SPECIAL_MAX_BALL_MS = 88;

/** The swing as a special ball plays it: what the ball changes at the moment it leaves the club. */
export function applySpecialBallToShot(event: ShotEvent, ball: SpecialBall): ShotEvent {
  const out: ShotEvent = { ...event };
  if (ball.speedScale !== undefined && ball.speedScale !== 1) {
    if (out.ballSpeedMs !== undefined) out.ballSpeedMs = Math.min(Math.max(out.ballSpeedMs, SPECIAL_MAX_BALL_MS), out.ballSpeedMs * ball.speedScale);
    out.speed = Math.min(1, out.speed * ball.speedScale);
    // (the launch monitor's own distance is no longer this ball's: the flight decides)
    out.totalDistance = undefined;
  }
  if (ball.curveKeep !== undefined) {
    out.direction = event.direction * ball.curveKeep;
    if (out.sidespinRpm !== undefined) out.sidespinRpm = out.sidespinRpm * ball.curveKeep;
    if (Math.abs(out.direction) < 0.061) out.side = "straight";
  }
  return out;
}
