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
  hole?: { skyIslands?: boolean };
  pinPos?: readonly [number, number];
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
  const safe = (x: number,z: number) => {
    if (!(playable(x,z) && playable(x+1,z) && playable(x-1,z) &&
          playable(x,z+1) && playable(x,z-1))) return false;
    // Leave room for the next junior swing and the marker on an uneven rim.
    if (field.hole?.skyIslands) {
      for (let i=0; i<12; i++) {
        const a = i*Math.PI/6;
        if (field.sampleHeight(x+4*Math.cos(a), z+4*Math.sin(a)) < 48) return false;
      }
    }
    return true;
  };
  // A short swing from an island rim can leave the nearest dry lie on
  // that same rim indefinitely. Only help forward swings that would gain
  // less than five metres. Keep the usual recovery for putts and bad angles.
  const advanceIfStuck = (nearest: Point): Point => {
    if (!field.hole?.skyIslands || !field.pinPos) return nearest;
    const [px, pz] = field.pinPos;
    const distance = Math.hypot(px-start.x, pz-start.z);
    if (distance < 45 || distance - Math.hypot(px-nearest.x, pz-nearest.z) >= 5) return nearest;
    const dx = (px-start.x)/distance, dz = (pz-start.z)/distance;
    const forward = (hit.x-start.x)*dx + (hit.z-start.z)*dz;
    const lateral = (hit.x-start.x)*dz - (hit.z-start.z)*dx;
    if (forward < 8 || Math.abs(lateral) > forward*.5 || forward >= distance) return nearest;

    // Sweep a narrow corridor from the miss toward the pin. Stop at
    // the first safe shelf, never on the putting surface or past the cup.
    const limit = Math.min(distance - 15, forward + 125);
    for (let d=forward; d<=limit; d+=2) {
      const offset = lateral * (distance-d)/(distance-forward);
      for (const step of [0, -3, 3, -6, 6]) {
        const x = start.x + d*dx + (offset+step)*dz;
        const z = start.z + d*dz - (offset+step)*dx;
        if (safe(x,z)) return {x,z};
      }
    }
    return nearest;
  };
  const c = field.closestOnCenterline(hit.x,hit.z);
  const fallback = safe(c.alongX,c.alongZ) ? {x:c.alongX,z:c.alongZ} : start;
  const limit = Math.min(field.hole?.skyIslands ? 125 : 96,Math.hypot(fallback.x-hit.x,fallback.z-hit.z));
  for (let r=2; r<limit; r+=3) {
    // At long range a narrow island can fit between adjacent search rays.
    const rays = field.hole?.skyIslands && r>32 ? 48 : 16;
    for (let i=0; i<rays; i++) {
      const a=i*Math.PI*2/rays;
      const x=hit.x+r*Math.cos(a), z=hit.z+r*Math.sin(a);
      if (safe(x,z)) return advanceIfStuck({x,z});
    }
  }
  return advanceIfStuck(fallback);
}

type Lie = Point & { y: number };
const ease = (t: number) => t * t * (3 - 2 * t);

// Begin with a vertical lift so even a miss touching a cliff can clear it.
// End above the dry lie before descending onto the target.
const departure = .22, crossing = .64;
function shelfTravel(t: number): number {
  return ease(Math.max(0, Math.min(1, (t - departure) / crossing)));
}

export function sampleShelfRescue(out: Lie, from: Lie, to: Lie, lift: number, t: number): void {
  const k = shelfTravel(t);
  out.x = from.x + (to.x - from.x) * k;
  out.z = from.z + (to.z - from.z) * k;
  out.y = from.y + (to.y - from.y) * ease(t) + 4*t*(1-t)*lift;
}

// Solve the minimum parabolic lift along the actual horizontal path. A
// neighbouring island can be much higher than either endpoint. Sample once
// per rescue, never per frame, and keep the original landing coordinates.
export function shelfLift(field: Pick<JuniorField, "sampleHeight">, from: Lie, to: Lie): number {
  const dx = to.x - from.x, dz = to.z - from.z;
  const distance = Math.hypot(dx, dz);
  const steps = Math.max(32, Math.ceil(distance * 4));
  let lift = Math.min(15, 2 + distance * .2);
  for (let i = 0; i <= steps; i++) {
    const t = departure + crossing * i / steps;
    const k = shelfTravel(t);
    const floor = field.sampleHeight(from.x + dx*k, from.z + dz*k);
    const baseline = from.y + (to.y - from.y) * ease(t);
    lift = Math.max(lift, (floor + 1 - baseline) / (4*t*(1-t)));
  }
  return lift;
}
