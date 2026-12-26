/**
 * GSPro-style lateral ball / hitting-position offset (in cm).
 *
 * When a launch monitor / hitting mat sits off-center relative to the physical
 * impact screen (e.g. ProTee VX mounted 20 cm to the right of screen center),
 * shifting the camera's horizontal view offset aligns the virtual center line
 * (fairway, bullseye, goal, pin) directly with the player's physical ball.
 *
 * Sign convention:
 *   +cm = ball / hitting position is to the RIGHT of screen center
 *   -cm = ball / hitting position is to the LEFT of screen center
 *    0  = centered
 */

export const BALL_OFFSET_STORAGE_KEY = "swingworld.ballOffsetCm";
export const BALL_OFFSET_MIN_CM = -60;
export const BALL_OFFSET_MAX_CM = 60;
/** Default physical impact screen width in meters (4.0 m × 3.0 m bay). */
export const DEFAULT_SCREEN_WIDTH_M = 4.0;

const VIRTUAL_VIEWPORT = 10_000;

export type CameraViewState = {
  enabled: boolean;
  fullWidth: number;
  fullHeight: number;
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
};

export type OffsettableCamera = {
  aspect?: number;
  view?: CameraViewState | null;
  setViewOffset?: (
    fullWidth: number,
    fullHeight: number,
    x: number,
    y: number,
    width: number,
    height: number,
  ) => void;
  clearViewOffset?: () => void;
};

export function clampBallOffsetCm(cm: number): number {
  if (!Number.isFinite(cm)) return 0;
  const rounded = Math.round(cm);
  const clamped = Math.min(BALL_OFFSET_MAX_CM, Math.max(BALL_OFFSET_MIN_CM, rounded));
  return clamped === 0 ? 0 : clamped;
}

function readInitialBallOffsetCm(): number {
  try {
    if (typeof window !== "undefined" && window.location && typeof window.location.search === "string") {
      const param = new URLSearchParams(window.location.search).get("ballOffsetCm");
      if (param !== null && param.trim() !== "") {
        const parsed = Number(param);
        if (Number.isFinite(parsed)) return clampBallOffsetCm(parsed);
      }
    }
  } catch {
    // ignore in headless/stubbed environments
  }
  try {
    const storage = typeof window !== "undefined" ? window.localStorage : globalThis.localStorage;
    if (storage) {
      const raw = storage.getItem(BALL_OFFSET_STORAGE_KEY);
      if (raw !== null && raw.trim() !== "") {
        const parsed = Number(raw);
        if (Number.isFinite(parsed)) return clampBallOffsetCm(parsed);
      }
    }
  } catch {
    // ignore storage errors
  }
  return 0;
}

let currentOffsetCm: number = readInitialBallOffsetCm();
const listeners = new Set<(cm: number) => void>();

export function getBallOffsetCm(): number {
  return currentOffsetCm;
}

export function setBallOffsetCm(nextCm: number): number {
  const clamped = clampBallOffsetCm(nextCm);
  const changed = clamped !== currentOffsetCm;
  currentOffsetCm = clamped;
  try {
    const storage = typeof window !== "undefined" ? window.localStorage : globalThis.localStorage;
    if (storage) {
      if (clamped === 0) storage.removeItem(BALL_OFFSET_STORAGE_KEY);
      else storage.setItem(BALL_OFFSET_STORAGE_KEY, String(clamped));
    }
  } catch {
    // ignore storage errors
  }
  if (changed) {
    for (const fn of [...listeners]) fn(clamped);
  }
  return clamped;
}

export function onBallOffsetChange(fn: (cm: number) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Lateral ball offset in meters (+ right, - left). */
export function ballOffsetMeters(offsetCm: number = currentOffsetCm): number {
  return clampBallOffsetCm(offsetCm) / 100;
}

/**
 * Horizontal NDC position (-1 left .. +1 right) of the physical hitting spot
 * on an impact screen of width `screenWidthM`.
 */
export function ballOffsetNdcX(
  offsetCm: number = currentOffsetCm,
  screenWidthM: number = DEFAULT_SCREEN_WIDTH_M,
): number {
  const safeWidth = Math.max(0.5, screenWidthM);
  return ballOffsetMeters(offsetCm) / (safeWidth * 0.5);
}

/**
 * Horizontal `setViewOffset` shift (in virtual viewport units) that projects
 * world x = 0 onto physical screen x = ballOffsetMeters(offsetCm).
 *
 * In Three.js PerspectiveCamera & OrthographicCamera, shifting the sub-window
 * left (negative offsetX) shifts the projected optical center right on screen:
 *   ndcX(world center) = -2 * (offsetX / fullWidth)
 * Setting ndcX = ballOffsetM / (screenWidthM / 2) gives:
 *   offsetX = -(ballOffsetM / screenWidthM) * fullWidth
 */
export function cameraViewOffsetX(
  fullWidth: number,
  offsetCm: number = currentOffsetCm,
  screenWidthM: number = DEFAULT_SCREEN_WIDTH_M,
): number {
  const safeWidth = Math.max(0.5, screenWidthM);
  const offsetM = ballOffsetMeters(offsetCm);
  if (offsetM === 0) return 0;
  return -(offsetM / safeWidth) * fullWidth;
}

/**
 * Applies the current lateral ball offset to any Three.js PerspectiveCamera or
 * OrthographicCamera via `setViewOffset` / `clearViewOffset`.
 * Idempotent: skips `updateProjectionMatrix` when the camera already matches.
 */
export function applyBallOffsetToCamera(
  camera: OffsettableCamera | null | undefined,
  offsetCm: number = currentOffsetCm,
  screenWidthM: number = DEFAULT_SCREEN_WIDTH_M,
): void {
  if (!camera || typeof camera.setViewOffset !== "function" || typeof camera.clearViewOffset !== "function") {
    return;
  }
  const clamped = clampBallOffsetCm(offsetCm);
  if (clamped === 0) {
    if (camera.view?.enabled) {
      camera.clearViewOffset();
    }
    return;
  }
  const aspect =
    typeof camera.aspect === "number" && Number.isFinite(camera.aspect) && camera.aspect > 0
      ? camera.aspect
      : 1;
  const fullHeight = VIRTUAL_VIEWPORT;
  const fullWidth = Math.max(1, Math.round(VIRTUAL_VIEWPORT * aspect));
  const targetOffsetX = cameraViewOffsetX(fullWidth, clamped, screenWidthM);
  const v = camera.view;
  if (
    v &&
    v.enabled &&
    v.fullWidth === fullWidth &&
    v.fullHeight === fullHeight &&
    v.width === fullWidth &&
    v.height === fullHeight &&
    v.offsetY === 0 &&
    Math.abs(v.offsetX - targetOffsetX) < 1e-6
  ) {
    return;
  }
  camera.setViewOffset(fullWidth, fullHeight, targetOffsetX, 0, fullWidth, fullHeight);
}
