// Pure geometry & formatting helpers for pointer targeting (aim / Shift+click) and the HUD pin beacon.
// Kept free of DOM/WebGL so both courseEngine.ts and unit tests can import them directly.

export type Vec3Like = { x: number; y: number; z: number };

/** Minimum Euclidean distance in 2D (pixels) from point (px, py) to segment (ax, ay)-(bx, by). */
export function distanceToSegment2D(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;
  if (lenSq <= 1e-9) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / lenSq));
  return Math.hypot(px - (ax + abx * t), py - (ay + aby * t));
}

/**
 * Fallback target when a pointer ray misses the terrain mesh (e.g. clicking near/above the horizon,
 * on trees, or sky) or hits an absurdly distant plane point. Guarantees a valid, playable target
 * along the clicked horizontal direction so Shift+click never silently drops or fires 1000 m.
 */
export function resolvePointerFallback(
  rayOrigin: Vec3Like,
  rayDir: Vec3Like,
  ballPos: Vec3Like,
  distToPinM: number,
  sampleHeight: (x: number, z: number) => number,
): Vec3Like | null {
  const maxDist = Math.max(distToPinM + 60, 320);
  // First try intersecting the horizontal plane through the ball if the ray slopes downward enough.
  if (rayDir.y < -1e-4) {
    const t = (ballPos.y - rayOrigin.y) / rayDir.y;
    if (t > 0) {
      const hx = rayOrigin.x + rayDir.x * t;
      const hz = rayOrigin.z + rayDir.z * t;
      const d = Math.hypot(hx - ballPos.x, hz - ballPos.z);
      if (d >= 4 && d <= maxDist) {
        return { x: hx, y: sampleHeight(hx, hz), z: hz };
      }
    }
  }
  // Horizontal or upward ray (horizon / trees / sky): project along its horizontal bearing at a natural distance.
  const hLen = Math.hypot(rayDir.x, rayDir.z);
  if (hLen < 1e-6) return null;
  const ux = rayDir.x / hLen;
  const uz = rayDir.z / hLen;
  const fallbackDist = Math.max(15, Math.min(distToPinM, 260));
  const fx = ballPos.x + ux * fallbackDist;
  const fz = ballPos.z + uz * fallbackDist;
  return { x: fx, y: sampleHeight(fx, fz), z: fz };
}

export const PIN_BEACON_FINE_M = 20;

export function formatPinBeacon(
  distanceM: number,
  elevDeltaM: number,
  useCommaDecimal: boolean,
): { distText: string; elevDir: -1 | 0 | 1; elevText: string } {
  const fine = distanceM < PIN_BEACON_FINE_M;
  const distText = fine
    ? `${useCommaDecimal ? distanceM.toFixed(1).replace(".", ",") : distanceM.toFixed(1)}m`
    : `${Math.max(1, Math.round(distanceM))}m`;
  const cm = Math.round(elevDeltaM * 100);
  const inCm = fine && Math.abs(cm) < 100;
  const elev = inCm ? cm : Math.round(elevDeltaM);
  const elevText = `${Math.abs(elev)}${inCm ? "cm" : "m"}`;
  return { distText, elevDir: Math.sign(elev) as -1 | 0 | 1, elevText };
}
