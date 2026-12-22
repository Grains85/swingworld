export interface GsproFollowConfig {
  /** Minimum time (seconds) the camera stays planted at tee after impact. */
  holdSeconds: number;
  /** Duration (seconds) of the smoothstep ramp from tee hold (0) to full chase (1). */
  rampSeconds: number;
  /** Distance from tee (meters/world units) before the camera starts leaving tee. */
  minDistance: number;
  /** Distance from tee (meters/world units) where full chase framing is reached. */
  fullFollowDistance: number;
}

export const GSPRO_FOLLOW_PRESETS = {
  /** Long-range outdoor golf modes (Blockkaos, Lost Temple). */
  longRange: {
    holdSeconds: 0.95,
    rampSeconds: 1.15,
    minDistance: 16,
    fullFollowDistance: 52,
  },
  /** Farm / course outdoor golf mode (Runt hagen). */
  course: {
    holdSeconds: 0.9,
    rampSeconds: 1.05,
    minDistance: 14,
    fullFollowDistance: 46,
  },
  /** Medium-range outdoor lawn mode (Garden Warfare). */
  midRange: {
    holdSeconds: 0.75,
    rampSeconds: 0.9,
    minDistance: 10,
    fullFollowDistance: 32,
  },
  /** Pony paddock fetch mode (Ponnyhage). */
  paddock: {
    holdSeconds: 0.75,
    rampSeconds: 0.95,
    minDistance: 9,
    fullFollowDistance: 28,
  },
  /** Bowling lane (~19m). */
  bowling: {
    holdSeconds: 0.55,
    rampSeconds: 0.85,
    minDistance: 5.5,
    fullFollowDistance: 15.5,
  },
  /** Football penalty (~14m). */
  football: {
    holdSeconds: 0.48,
    rampSeconds: 0.7,
    minDistance: 4.5,
    fullFollowDistance: 12,
  },
  /** Hockey slot shot (~11.5m). */
  hockey: {
    holdSeconds: 0.46,
    rampSeconds: 0.65,
    minDistance: 4,
    fullFollowDistance: 10.5,
  },
  /** Bandy shot (~18m). */
  bandy: {
    holdSeconds: 0.55,
    rampSeconds: 0.75,
    minDistance: 5,
    fullFollowDistance: 14,
  },
} as const satisfies Record<string, GsproFollowConfig>;

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const span = Math.max(1e-5, edge1 - edge0);
  const t = Math.max(0, Math.min(1, (x - edge0) / span));
  return t * t * (3 - 2 * t);
}

/**
 * Computes a GSPro-style camera chase blend in [0, 1]:
 * - Returns 0 while elapsed <= holdSeconds OR distanceFromTee <= minDistance,
 *   keeping the camera calmly planted at the tee while its gaze tracks the ball.
 * - Smoothly ramps to 1 via C1-continuous cubic smoothstep as both time and
 *   distance exceed their thresholds, so short chips/putts stay calm at the tee.
 */
export function computeGsproFollowBlend(
  elapsedSeconds: number,
  distanceFromTee: number,
  config: GsproFollowConfig,
): number {
  const elapsed = Math.max(0, elapsedSeconds);
  const dist = Math.max(0, distanceFromTee);
  if (elapsed <= config.holdSeconds || dist <= config.minDistance) {
    return 0;
  }
  const timeFactor = smoothstep(
    config.holdSeconds,
    config.holdSeconds + Math.max(1e-4, config.rampSeconds),
    elapsed,
  );
  const distFactor = smoothstep(
    config.minDistance,
    Math.max(config.minDistance + 1e-4, config.fullFollowDistance),
    dist,
  );
  return timeFactor * distFactor;
}

/**
 * Stateful per-shot tracker that maintains elapsed flight time and peak distance
 * from tee so rebounds off walls/crossbars never yank the camera backwards.
 */
export class GsproFollowTracker {
  private readonly config: GsproFollowConfig;
  private elapsed = 0;
  private peakDistance = 0;
  private currentBlend = 0;

  constructor(config: GsproFollowConfig) {
    this.config = config;
  }

  reset(): void {
    this.elapsed = 0;
    this.peakDistance = 0;
    this.currentBlend = 0;
  }

  step(dt: number, distanceFromTee: number): number {
    this.elapsed += Math.max(0, dt);
    if (distanceFromTee > this.peakDistance) {
      this.peakDistance = distanceFromTee;
    }
    const next = computeGsproFollowBlend(this.elapsed, this.peakDistance, this.config);
    if (next > this.currentBlend) {
      this.currentBlend = next;
    }
    return this.currentBlend;
  }

  get blend(): number {
    return this.currentBlend;
  }

  get flightTime(): number {
    return this.elapsed;
  }
}
