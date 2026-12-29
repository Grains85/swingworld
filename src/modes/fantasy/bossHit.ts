import type { Vec3 } from "../../physics/golfBall";

export type BossHitZone<T> = {
  zone: T;
  center: Vec3;
  previousCenter?: Vec3;
  /** Current outer radius of the displayed ring. */
  visibleRadius: number;
  active: boolean;
};

export type BossBody = {
  x: number;
  z: number;
  radius: number;
  maxY: number;
};

export type BossHit<T> =
  | { kind: "zone"; zone: T; point: Vec3 }
  | { kind: "body"; point: Vec3 };

type Interval = [number, number];

function lerp(a: Vec3, b: Vec3, t: number): Vec3 {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t,
  };
}

function clip(interval: Interval, a: number, b: number, lo: number, hi: number): void {
  const d = b - a;
  if (Math.abs(d) < 1e-12) {
    if (a < lo || a > hi) interval[0] = Infinity;
    return;
  }
  const t0 = (lo - a) / d;
  const t1 = (hi - a) / d;
  interval[0] = Math.max(interval[0], Math.min(t0, t1));
  interval[1] = Math.min(interval[1], Math.max(t0, t1));
}

/** First intersection of a swept segment with the boss cylinder or crossing slab. */
export function bossBodyEntry(a: Vec3, b: Vec3, body: BossBody): number | null {
  const cylinder: Interval = [0, 1];
  clip(cylinder, a.y, b.y, 0, body.maxY);
  const px = a.x - body.x;
  const pz = a.z - body.z;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const A = dx * dx + dz * dz;
  const B = 2 * (px * dx + pz * dz);
  const C = px * px + pz * pz - body.radius * body.radius;
  if (A < 1e-12) {
    if (C > 0) cylinder[0] = Infinity;
  } else {
    const disc = B * B - 4 * A * C;
    if (disc < 0) cylinder[0] = Infinity;
    else {
      const root = Math.sqrt(disc);
      cylinder[0] = Math.max(cylinder[0], (-B - root) / (2 * A));
      cylinder[1] = Math.min(cylinder[1], (-B + root) / (2 * A));
    }
  }

  const slab: Interval = [0, 1];
  clip(slab, a.x, b.x, body.x - body.radius, body.x + body.radius);
  clip(slab, a.y, b.y, 0, body.maxY);
  clip(slab, a.z, b.z, body.z - body.radius * 0.65, body.z + body.radius * 0.65);

  let first = Infinity;
  for (const interval of [cylinder, slab]) {
    if (interval[0] <= interval[1] && interval[0] <= 1 && interval[1] >= 0) {
      first = Math.min(first, Math.max(0, interval[0]));
    }
  }
  return Number.isFinite(first) ? first : null;
}

function firstZone<T>(
  start: Vec3,
  b: Vec3,
  zones: readonly BossHitZone<T>[],
  hitRadiusScale: number,
  moving = false,
): { zone: T; t: number; point: Vec3 } | null {
  let best: { zone: T; t: number; point: Vec3; active: boolean } | null = null;
  for (const z of zones) {
    // Express the start of the segment relative to the moving target plane.
    const prev = moving && z.previousCenter ? z.previousCenter : z.center;
    const a = {
      x: start.x + z.center.x - prev.x,
      y: start.y + z.center.y - prev.y,
      z: start.z + z.center.z - prev.z,
    };
    // The displayed rings lie in planes parallel to world XY.
    const da = a.z - z.center.z;
    let t: number;
    if (Math.abs(b.z - a.z) < 1e-12) {
      if (Math.abs(da) > 1e-9) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = dx * dx + dy * dy;
      t = len < 1e-12
        ? 0
        : Math.max(0, Math.min(1, ((z.center.x - a.x) * dx + (z.center.y - a.y) * dy) / len));
    } else {
      t = da / (a.z - b.z);
      if (t < 0 || t > 1) continue;
    }
    const point = lerp(a, b, t);
    if (Math.hypot(point.x - z.center.x, point.y - z.center.y) > z.visibleRadius * hitRadiusScale) continue;
    if (
      !best ||
      t < best.t - 1e-9 ||
      (Math.abs(t - best.t) <= 1e-9 && z.active && !best.active)
    ) {
      best = { zone: z.zone, t, point, active: z.active };
    }
  }
  return best;
}

/**
 * Resolve hit detection for one frame. The body volume begins in front of the displayed
 * targets, so a body contact is resolved by following the flight to those visible rings.
 * A zone outside the body (such as a dragon wing) is still detected on its own.
 */
export function resolveBossSweep<T>(
  a: Vec3,
  b: Vec3,
  zones: readonly BossHitZone<T>[],
  body: BossBody,
  hitRadiusScale: number,
  continuation: (backZ: number) => readonly Vec3[],
  legacyBodyContact = false,
): BossHit<T> | null {
  const zone = firstZone(a, b, zones, hitRadiusScale, true);
  if (zone) return { kind: "zone", zone: zone.zone, point: zone.point };

  const entry = bossBodyEntry(a, b, body);
  if (entry === null && !legacyBodyContact) return null;

  if (zones.length > 0) {
    const backZ = Math.min(...zones.map((z) => z.center.z));
    if (b.z > backZ) {
      const path = continuation(backZ);
      for (let i = 1; i < path.length; i++) {
        const next = firstZone(path[i - 1]!, path[i]!, zones, hitRadiusScale);
        if (next) return { kind: "zone", zone: next.zone, point: next.point };
        if (path[i]!.z <= backZ) break;
      }
    }
  }
  return { kind: "body", point: entry === null ? { ...b } : lerp(a, b, entry) };
}
