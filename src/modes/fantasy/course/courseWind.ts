/**
 * Dynamic wind system for Driving Range & all 9 x 18-hole golf courses.
 * Wind direction (dirRad) follows Swingworld's heading convention:
 *   0 = blowing toward -Z (straight forward from default tee)
 *   +PI/2 = blowing toward +X (left-to-right crosswind)
 *   PI = blowing toward +Z (headwind)
 */

export type WindMode = "calm" | "breeze" | "windy";

export type GolfWindState = {
  mode: WindMode;
  /** Wind speed in meters per second. */
  speedMs: number;
  /** Direction the wind is blowing TOWARD in world radians (0 = -Z, +PI/2 = +X). */
  dirRad: number;
};

export function windVectorXZ(wind: GolfWindState): { wx: number; wz: number } {
  return {
    wx: Math.sin(wind.dirRad) * wind.speedMs,
    wz: -Math.cos(wind.dirRad) * wind.speedMs,
  };
}

/** Deterministic per-hole wind generator so each hole feels distinct and reproducible. */
export function generateHoleWind(mode: WindMode, seedIndex: number): GolfWindState {
  if (mode === "calm") {
    return { mode: "calm", speedMs: 0, dirRad: 0 };
  }
  // Simple deterministic hash
  const s1 = Math.abs(Math.sin((seedIndex + 1) * 12.9898 + (mode === "windy" ? 78.233 : 37.719)) * 43758.5453) % 1;
  const s2 = Math.abs(Math.sin((seedIndex + 3) * 93.989 + (mode === "windy" ? 19.13 : 51.77)) * 28461.23) % 1;

  const speedMs =
    mode === "breeze"
      ? Math.round((3.0 + s1 * 2.0) * 10) / 10 // 3.0 - 5.0 m/s
      : Math.round((7.0 + s1 * 3.0) * 10) / 10; // 7.0 - 10.0 m/s

  const dirRad = s2 * Math.PI * 2;
  return { mode, speedMs, dirRad };
}

/**
 * Relative wind angle for the HUD compass arrow:
 *   0 rad = tailwind (arrow points UP / straight away from golfer)
 *   +PI/2 = left-to-right crosswind (arrow points RIGHT)
 *   PI = headwind (arrow points DOWN toward golfer)
 */
export function computeWindRelativeAngle(windDirRad: number, aimHeading: number): number {
  return windDirRad - aimHeading;
}

/**
 * Aerodynamic wind acceleration (m/s^2) on an airborne golf ball.
 * Scales smoothly with wind speed; gentler in Barn-läge so kids stay in control.
 */
export function computeWindAccel(
  velX: number,
  velZ: number,
  wind: GolfWindState,
  isKids: boolean,
): { ax: number; az: number } {
  if (wind.speedMs <= 0.05) return { ax: 0, az: 0 };
  const { wx, wz } = windVectorXZ(wind);
  // Effective aerodynamic coupling factor (tuned for realistic ~1.5-2.5m drift per m/s on a 150m shot)
  const k = isKids ? 0.055 : 0.115;
  return {
    ax: (wx - velX * 0.025) * k * Math.max(0.8, Math.min(2.2, wind.speedMs * 0.22)),
    az: (wz - velZ * 0.025) * k * Math.max(0.8, Math.min(2.2, wind.speedMs * 0.22)),
  };
}

/**
 * Computes GSPro / TrackMan "Plays Like" distance in meters,
 * factoring in elevation change and headwind/tailwind component.
 */
export function computePlaysLikeDistance(
  flatDistM: number,
  elevDeltaM: number,
  wind: GolfWindState,
  aimHeading: number,
): number {
  // Elevation: uphill adds ~1.05m per m, downhill subtracts ~0.85m per m
  const elevAdj = elevDeltaM >= 0 ? elevDeltaM * 1.05 : elevDeltaM * 0.85;
  // Wind component along aim line: positive = tailwind, negative = headwind
  const rel = computeWindRelativeAngle(wind.dirRad, aimHeading);
  const tailwindMs = Math.cos(rel) * wind.speedMs;
  const windFactor = tailwindMs >= 0 ? -0.008 * tailwindMs : -0.0115 * tailwindMs;
  const windAdj = flatDistM * windFactor;
  return Math.max(1, Math.round(flatDistM + elevAdj + windAdj));
}

export function getWindLabel(mode: WindMode, locale: "sv" | "en"): string {
  if (mode === "calm") return locale === "en" ? "Calm" : "Lugnt";
  if (mode === "breeze") return locale === "en" ? "Breeze" : "Bris";
  return locale === "en" ? "Windy" : "Blåsigt";
}
