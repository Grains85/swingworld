import { clamp } from "../../core/events";

/**
 * How fast a struck ball (or puck) travels in the arena games.
 *
 * A soft touch keeps the gentle pace it always had, so a short ball still rolls short. A real swing
 * comes through at close to the speed it was hit with — a proper shot reaches the goal in a third of
 * a second instead of floating there. `slow` and `fast` are the share of the measured ball speed kept
 * at the two ends; `from`..`to` (m/s of measured ball speed) is where one blends into the other.
 */
export function arenaStrikeSpeed(
  launchMs: number,
  slow: number,
  fast: number,
  from: number,
  to: number,
  min: number,
  max: number,
): number {
  return clamp(launchMs * (slow + (fast - slow) * strikeBlend(launchMs, from, to)), min, max);
}

/** 0 for a soft touch, 1 for a full swing (smooth in between). */
export function strikeBlend(launchMs: number, from: number, to: number): number {
  const t = clamp((launchMs - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
}
