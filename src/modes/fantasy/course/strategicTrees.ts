// Shared placement of the course's named strategic trees, for collision, every visual style and Unreal.
import type { CourseField } from "./courseTerrain";
import type { StrategicTreeSpec } from "./courseTypes";
import { CROWN_RATIO, type TreeKind } from "./treePlan";
import { teeSpot } from "./courseTees";
import type { GroundMetrics } from "./realistic/groundData";
import { placeSetPieces } from "./holeSetPieces";

export type StrategicPlacement = {
  x: number;
  y: number;
  z: number;
  height: number;
  kind: TreeKind;
  /** The kind as authored, which Unreal maps to its own species. */
  sentKind: string;
  slim: number;
  crownRadius: number;
  moved: boolean;
};

type P = [number, number];

function segmentDistance(x: number, z: number, a: P, b: P): number {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const l2 = dx * dx + dz * dz;
  const u = l2 > 0 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2)) : 0;
  return Math.hypot(x - a[0] - dx * u, z - a[1] - dz * u);
}

const rules = new WeakMap<CourseField, { tees: number; check: (x: number, z: number, crown: number) => boolean }>();

/** Distance from the tree to the playing lines: tee, each landing waypoint along the hole, green. */
export function strategicTreeFits(field: CourseField, x: number, z: number, crown: number): boolean {
  const cached = rules.get(field);
  const tees = field.forwardTees.length;
  if (cached && cached.tees === tees) return cached.check(x, z, crown);
  const { hole, bounds } = field;
  const tee: P = hole.teePos;
  const pin: P = field.pinPos;
  const route: P[] = [tee, ...hole.waypoints, pin];
  const segments: [P, P][] = [];
  for (let i = 0; i + 1 < route.length; i++) segments.push([route[i], route[i + 1]]);

  // Every other tee plays to the landing area ahead of it; the last stretch of a par 3 goes to the green.
  const starts: P[] = [tee];
  for (const id of ["white", "yellow", "blue", "red", "orange"] as const) {
    const s = teeSpot(field, id);
    starts.push([s.x, s.z]);
  }
  for (const s of starts.slice(1)) {
    let best = 0, bestD = Infinity;
    for (let i = 0; i + 1 < route.length; i++) {
      const d = segmentDistance(s[0], s[1], route[i], route[i + 1]);
      if (d < bestD) { bestD = d; best = i; }
    }
    const landing = route[best + 1] ?? pin;
    segments.push([s, landing]);
  }
  const pillars = placeSetPieces(field).pillars;
  const m: GroundMetrics = { fairwaySd: 0, greenNorm: 9, bunkerNorm: 9, teeSd: 9, waterNorm: 9 };
  const drawn: GroundMetrics = { ...m };
  const check = (x: number, z: number, r: number): boolean => {
    if (x < bounds.minX + 4 || x > bounds.maxX - 4 || z < bounds.minZ + 4 || z > bounds.maxZ - 4) return false;
    const need = 6 + r;
    field.surfaceMetrics(x, z, m);
    if (m.fairwaySd < need) return false;
    if ((m.greenNorm - 1) * hole.greenRadius < need) return false;
    if (m.teeSd < need) return false;
    if (m.bunkerNorm < 1.2 || m.waterNorm <= 1.08) return false;
    const surf = field.sampleSurface(x, z);
    if (surf !== "rough" && surf !== "cliff") return false;
    if (field.sampleHeight(x, z) <= field.waterLevel + 0.2) return false;
    if (Math.hypot(x - tee[0], z - tee[1]) < 40) return false;
    for (const s of starts) if (Math.hypot(x - s[0], z - s[1]) < need + 6) return false;

    // The playing line is clear of the whole crown, also where the first and second shots cross rough.
    const line = r + 6;
    if (field.closestOnCenterline(x, z).dist < line) return false;
    for (const [a, b] of segments) if (segmentDistance(x, z, a, b) < line) return false;
    // The first shot's sightline from the tee.
    const fx = Math.sin(field.teeHeading), fz = -Math.cos(field.teeHeading);
    const along = (x - tee[0]) * fx + (z - tee[1]) * fz;
    const lat = Math.abs((x - tee[0]) * -fz + (z - tee[1]) * fx);
    if (along > -3 && along < Math.min(140, hole.distanceM) && lat < line) return false;

    field.surfaceMetrics(x, z, drawn, true);
    if (drawn.fairwaySd < need) return false;
    for (const p of pillars) if (Math.hypot(x - p.x, z - p.z) < p.radius + 3) return false;
    return true;
  };
  rules.set(field, { tees, check });
  return check(x, z, crown);
}

function mappedKind(field: CourseField, st: StrategicTreeSpec): TreeKind {
  if (st.kind === "oak" || st.kind === "maple" || st.kind === "birch" || st.kind === "spruce" || st.kind === "palm") return st.kind;
  if (st.kind === "pine" || st.kind === "cypress" || st.kind === "juniper") return "spruce";
  if (field.theme === "pirate-island" || field.theme === "dino-safari") return "palm";
  return "oak";
}

const placements = new WeakMap<CourseField, { tees: number; list: (StrategicPlacement | null)[] }>();

/** One entry per authored strategic tree: kept, moved to the nearest clear rough, or null when dropped. */
export function placeStrategicTrees(field: CourseField): (StrategicPlacement | null)[] {
  const tees = field.forwardTees.length;
  const cached = placements.get(field);
  if (cached && cached.tees === tees) return cached.list;
  const list: (StrategicPlacement | null)[] = [];
  for (const st of field.hole.strategicTrees ?? []) {
    const [tx, tz] = field.hole.teePos;
    const kind = mappedKind(field, st);
    const height = Math.max(9, Math.min(28, st.height));
    const slim = kind === "spruce" ? 0.92 : 1.08;
    const crownRadius = CROWN_RATIO[kind] * height * slim;
    if (Math.hypot(st.x - tx, st.z - tz) < 40 || field.sampleHeight(st.x, st.z) <= field.waterLevel + 0.2) {
      list.push(null);
      continue;
    }
    const fits = (x: number, z: number): boolean => {
      if (!strategicTreeFits(field, x, z, crownRadius * slim)) return false;
      return list.every((o) => !o || Math.hypot(o.x - x, o.z - z) >= (o.crownRadius + crownRadius) * 0.5);
    };
    let found: P | null = null;
    if (fits(st.x, st.z)) found = [st.x, st.z];
    else {
      let best = Infinity;
      for (let d = 1; d <= 120 && d <= best + 2; d += 1) {
        const n = Math.max(16, Math.ceil((2 * Math.PI * d) / 2));
        for (let k = 0; k < n; k++) {
          const a = (k / n) * Math.PI * 2;
          const x = st.x + Math.cos(a) * d, z = st.z + Math.sin(a) * d;
          if (fits(x, z)) {
            // Walk back toward the original spot in small steps to stand as near the rough edge as allowed.
            let lo = 0, hi = 1;
            for (let it = 0; it < 5; it++) {
              const mid = (lo + hi) / 2;
              const mx = st.x + (x - st.x) * mid, mz = st.z + (z - st.z) * mid;
              if (fits(mx, mz)) hi = mid; else lo = mid;
            }
            const fx = st.x + (x - st.x) * hi, fz = st.z + (z - st.z) * hi;
            const fd = Math.hypot(fx - st.x, fz - st.z);
            if (fd < best) { best = fd; found = [fx, fz]; }
          }
        }
      }
    }
    list.push(found ? {
      x: found[0], y: field.sampleHeight(found[0], found[1]), z: found[1],
      height, kind, sentKind: st.kind ?? "oak", slim, crownRadius,
      moved: found[0] !== st.x || found[1] !== st.z,
    } : null);
  }
  placements.set(field, { tees, list });
  return list;
}
