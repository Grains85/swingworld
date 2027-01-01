/** Course-only distance control. Never change the player's chosen heading. */
export function juniorPuttSpeed(measured: number, cupPace: number, distance: number, edge: number): number {
  // Retain a little of the error on either side of the ideal pace. Keep
  // room to miss the cup, and use the actual exit along this putt's line.
  const length = Math.max(.05, distance);
  const target = Math.min(Math.max(.02, edge - .2),
    Math.max(length * .88, Math.min(length + 2, length * (measured / Math.max(.1, cupPace)) ** 2)));
  return Math.max(.1, cupPace * Math.sqrt(target / length));
}

export function greenExit(x: number, z: number, dx: number, dz: number,
  green: (x: number, z: number) => boolean): number {
  const size = Math.hypot(dx, dz) || 1;
  for (let i = 1; i <= 320; i++) {
    const d = i * .2;
    if (!green(x + dx * d / size, z + dz * d / size)) return d;
  }
  return 64;
}

/** Preserve a well struck approach. Limit the existing boost on short
 * swings to three times the measured total and taper it near the pin.
 * The callback models flight AND rollout, rather than assuming speed².
 */
export function juniorApproachSpeed(measured: number, boosted: number, total: number | undefined,
  pin: number, back: number, predict: (speed: number) => number): number {
  const raw = total !== undefined && total > 0 ? total : predict(measured);
  const ceiling = Math.max(.2, Math.min(pin + Math.max(0, back - .8), raw * 3));
  const target = Math.min(ceiling, Math.max(raw, pin - Math.min(3, pin * .1)));
  const far = predict(boosted);
  if (far <= target) return boosted;
  let lo = 0, hi = boosted;
  // Search for a safe pace from below. Do not select an out-of-bounds
  // prediction as a "short" shot when the course ends behind the green.
  for (let i = 0; i < 10; i++) {
    const mid = (lo + hi) / 2;
    if (predict(mid) <= target) lo = mid;
    else hi = mid;
  }
  return Math.max(.1, lo);
}

type Point = { x: number; z: number };
type JuniorField = {
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  waterLevel: number;
  sampleHeight(x: number,z: number): number;
  sampleSurface(x: number,z: number): string;
  closestOnCenterline(x: number,z: number): { alongX: number; alongZ: number };
};

// Only called after a junior shot would be lost. Prefer a nearby lie with
// a dry margin. Never reward a missed carry by dropping directly in the cup.
export function juniorRecovery(field: JuniorField, hit: Point, start: Point): Point {
  const b = field.bounds;
  const playable = (x: number,z: number) => {
    if (x < b.minX+5 || x > b.maxX-5 || z < b.minZ+5 || z > b.maxZ-5) return false;
    const s = field.sampleSurface(x,z);
    return (s === "tee" || s === "fairway" || s === "semi" || s === "fringe") &&
      field.sampleHeight(x,z) > field.waterLevel+.2;
  };
  const safe = (x: number,z: number) => playable(x,z) &&
    playable(x+1,z) && playable(x-1,z) && playable(x,z+1) && playable(x,z-1);
  const c = field.closestOnCenterline(hit.x,hit.z);
  const fallback = safe(c.alongX,c.alongZ) ? {x:c.alongX,z:c.alongZ} : start;
  const limit = Math.min(96,Math.hypot(fallback.x-hit.x,fallback.z-hit.z));
  for (let r=2; r<limit; r+=3) {
    for (let i=0; i<16; i++) {
      const a=i*Math.PI/8;
      const x=hit.x+r*Math.cos(a), z=hit.z+r*Math.sin(a);
      if (safe(x,z)) return {x,z};
    }
  }
  return fallback;
}
