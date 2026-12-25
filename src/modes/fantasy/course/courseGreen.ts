// The green a hole is played to, and the room round it.
//
// The holes are drawn from real courses, and a green came over at 0.85 of the real one's radius and
// never under 9.5 m: 19 to 23 m across on thirteen of the fourteen courses, some 285 to 440 m² where
// a tour course's greens average about 550. The corridor a hole is played in was then made three
// times as wide as the real fairway (courseFairway.ts) and the green left as it was: a very small
// target at the end of a hundred metres of mown width. A green is now played at 1.45 times the
// radius it was drawn with, a little over twice the area: 28 m across where it was 19, 48 on the
// Old Course's double greens. The courses keep their order (Pebble Beach's are still the smallest).
//
// Sand and water stood where the real course has them, round a green that was smaller than the
// real one and a kidney where the real one is its own shape: bunkers lay half on putting surfaces
// with their bowls sunk in them, and a pond that really laps a green lay over it. What would lie
// on the played green, or under its fringe, is moved straight out from it until it stands beside
// it: a greenside bunker is still greenside, the water is still at the green's edge. Two bunkers
// that come to rest in one another that way are parted: one goes on round the green to a place of
// its own. Nothing else moves, and nothing moves towards a green.
import type { GolfHoleSpec } from "./courseTypes";

/** How many times the radius it was drawn with a green is played at. */
const GREEN_GROWTH = 1.45;
/** No green is played larger than this (m of radius; its outline reaches 1.2 times that). */
const GREEN_MAX = 24;
/** The collar of fringe round a putting surface (m; courseTerrain.ts: sampleSurface). */
const FRINGE = 2.3;

type Oval = { x: number; z: number; rx: number; rz: number; rot?: number };

/** The radius a green drawn with this radius is played at (m). */
export function playGreenRadius(drawn: number): number {
  return Math.round(Math.min(GREEN_MAX, drawn * GREEN_GROWTH) * 10) / 10;
}

/** How far a green reaches from its middle in the direction ang, in radii: its kidney outline. */
export function greenReach(ang: number, seed: number): number {
  return 1 + 0.13 * Math.sin(ang * 2 + seed) + 0.07 * Math.cos(ang * 3 - seed * 0.7);
}

/** How far a bunker reaches in the direction ang of its own frame, in radii: its hand-cut outline. */
export function bunkerReach(ang: number, b: { x: number; z: number }): number {
  return 1 + 0.14 * Math.sin(ang * 2 + b.x * 0.3) + 0.08 * Math.cos(ang * 3 - b.z * 0.2);
}

/** How far a pond reaches in the direction ang of its own frame, in radii: its shoreline. */
export function waterReach(ang: number, w: { x: number; z: number }): number {
  return 1 + 0.12 * Math.sin(ang * 2 + w.z * 0.17) + 0.07 * Math.sin(ang * 3 - w.x * 0.13);
}

// What of a hazard has to stand how far outside the putting surface: [its outline taken this many
// times as large, m]. The ground is cut that far beyond the sand and the water themselves
// (courseTerrain.ts: sampleHeight): a bunker's raised lip runs out to 1.45 of its outline and may
// lie in the fringe but not on the green; a pond's bank is cut out to 1.38 of its shoreline.
const SAND: [number, number][] = [[1, FRINGE + 0.3], [1.45, 0.5]];
const WATER: [number, number][] = [[1.38, FRINGE + 0.3]];

/**
 * How far (m) and which way a hazard has to move for its rings to stand clear of the green; null
 * when they do.
 */
function intrusion(hole: GolfHoleSpec, seed: number, o: Oval, reach: (ang: number, o: Oval) => number, rings: [number, number][]): { by: number; dx: number; dz: number } | null {
  const gx = hole.greenPos[0];
  const gz = hole.greenPos[1];
  const R = hole.greenRadius;
  const c = Math.cos(-(o.rot ?? 0));
  const s = Math.sin(-(o.rot ?? 0));
  const most = rings[rings.length - 1][0];
  // a point of the outline every metre and a half or so
  const n = Math.max(32, Math.min(240, Math.ceil((4.5 * most * Math.hypot(o.rx, o.rz)) / 1.5)));
  const outline = (k: number, scale: number): [number, number] => {
    const a = (k / n) * Math.PI * 2;
    const t = (scale * reach(a, o)) / Math.hypot(Math.cos(a) / o.rx, Math.sin(a) / o.rz);
    const lx = Math.cos(a) * t;
    const lz = Math.sin(a) * t;
    return [o.x + lx * c + lz * s - gx, o.z - lx * s + lz * c - gz];
  };
  // The hazard lies over the middle of the green: it goes the shortest way off it, which is across
  // its own narrow way (a long pond that lay along the hole comes to lie beside the green, not in
  // the fairway in front of it).
  const mx = gx - o.x;
  const mz = gz - o.z;
  const ml = mx * c - mz * s;
  const mn = mx * s + mz * c;
  if (Math.hypot(ml / o.rx, mn / o.rz) / (reach(Math.atan2(mn, ml), o) * most) < 1) {
    let near = Infinity;
    let ux = 0;
    let uz = 0;
    for (let k = 0; k < n; k++) {
      const [px, pz] = outline(k, most);
      const d = Math.hypot(px, pz);
      if (d < near && d > 0.01) {
        near = d;
        ux = px / d;
        uz = pz / d;
      }
    }
    return { by: Math.min(3, near + 0.5), dx: -ux, dz: -uz };
  }
  let by = 0;
  let dx = 0;
  let dz = 0;
  for (const [scale, gap] of rings) {
    for (let k = 0; k < n; k++) {
      const [px, pz] = outline(k, scale);
      const r = Math.hypot(px, pz);
      // (the fringe is as much wider as the green reaches further, so the room is too)
      const out = greenReach(Math.atan2(pz, px), seed);
      const need = gap * out - (r - R * out);
      if (need > by && r > 0.01) {
        by = need;
        dx = px / r;
        dz = pz / r;
      }
    }
  }
  return by > 0 ? { by: by + 0.05, dx, dz } : null;
}

function clear<T extends Oval>(hole: GolfHoleSpec, seed: number, o: T, reach: (ang: number, o: Oval) => number, rings: [number, number][]): T {
  let at = o;
  for (let i = 0; i < 80; i++) {
    const hit = intrusion(hole, seed, at, reach, rings);
    if (!hit) break;
    at = { ...at, x: Math.round((at.x + hit.dx * hit.by) * 10) / 10, z: Math.round((at.z + hit.dz * hit.by) * 10) / 10 };
  }
  return at;
}

/** How far inside a bunker (x, z) is: 1 on its outline. */
function inSand(b: Oval, x: number, z: number): number {
  const c = Math.cos(-(b.rot ?? 0));
  const s = Math.sin(-(b.rot ?? 0));
  const lx = (x - b.x) * c - (z - b.z) * s;
  const lz = (x - b.x) * s + (z - b.z) * c;
  const w = bunkerReach(Math.atan2(lz, lx), b);
  return Math.hypot(lx / (b.rx * w), lz / (b.rz * w));
}

/** Whether two bunkers lie in one another, or with less than a strip of grass between them. */
function touching(a: Oval, b: Oval): boolean {
  const near = 1.15;
  if (Math.hypot(a.x - b.x, a.z - b.z) > (Math.max(a.rx, a.rz) + Math.max(b.rx, b.rz)) * 1.3 * near) return false;
  for (const [o, p] of [[a, b], [b, a]]) {
    const c = Math.cos(-(o.rot ?? 0));
    const s = Math.sin(-(o.rot ?? 0));
    for (let k = 0; k < 32; k++) {
      const ang = (k / 32) * Math.PI * 2;
      const t = (near * bunkerReach(ang, o)) / Math.hypot(Math.cos(ang) / o.rx, Math.sin(ang) / o.rz);
      const lx = Math.cos(ang) * t;
      const lz = Math.sin(ang) * t;
      if (inSand(p, o.x + lx * c + lz * s, o.z - lx * s + lz * c) < near) return true;
    }
  }
  return false;
}

/**
 * The bunkers that were moved out of the green, each with a place of its own: where one has come
 * to rest in another, the one that came further (it lay deepest in the green) goes on round the
 * green, as near its edge as it stood and turned the same way to it, until it is clear of every
 * other bunker. A bunker that stands where it was drawn is not moved.
 */
function apart<T extends Oval>(hole: GolfHoleSpec, seed: number, drawn: T[], placed: T[]): T[] {
  const out = placed.slice();
  const gx = hole.greenPos[0];
  const gz = hole.greenPos[1];
  const R = hole.greenRadius;
  const came = (i: number): number => Math.hypot(out[i].x - drawn[i].x, out[i].z - drawn[i].z);
  for (let i = 0; i < out.length; i++) {
    if (out[i] === drawn[i]) continue;
    for (let j = 0; j < out.length; j++) {
      if (j === i || !touching(out[i], out[j])) continue;
      const k = out[j] !== drawn[j] && came(j) > came(i) ? j : i;
      const other = k === i ? j : i;
      const from = Math.atan2(out[k].z - gz, out[k].x - gx);
      const turn = Math.sin(from - Math.atan2(out[other].z - gz, out[other].x - gx)) >= 0 ? 1 : -1;
      const gap = Math.hypot(out[k].x - gx, out[k].z - gz) - R * greenReach(from, seed);
      for (let n = 1; n <= 40; n++) {
        const ang = from + turn * n * 0.05;
        const r = R * greenReach(ang, seed) + gap;
        const moved = { ...out[k], x: Math.round((gx + Math.cos(ang) * r) * 10) / 10, z: Math.round((gz + Math.sin(ang) * r) * 10) / 10, rot: Math.round(((out[k].rot ?? 0) + turn * n * 0.05) * 100) / 100 };
        const at = clear(hole, seed, moved, bunkerReach, SAND);
        if (!out.some((o, m) => m !== k && touching(at, o))) {
          out[k] = at;
          break;
        }
      }
    }
  }
  return out;
}

/** The hole with the green it is played to. */
export function growGreen(hole: GolfHoleSpec): GolfHoleSpec {
  return { ...hole, greenRadius: playGreenRadius(hole.greenRadius) };
}

/** The hole with its sand and water clear of its green: what lay on it or under its fringe stands beside it. */
export function clearGreen(hole: GolfHoleSpec, seed: number): GolfHoleSpec {
  return {
    ...hole,
    bunkers: apart(hole, seed, hole.bunkers, hole.bunkers.map((b) => clear(hole, seed, b, bunkerReach, SAND))),
    waterHazards: hole.waterHazards.map((w) => clear(hole, seed, w, waterReach, WATER)),
  };
}
