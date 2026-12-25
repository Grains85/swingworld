import * as THREE from "three";
import { buildRealisticForest, speciesNativeHeight, speciesNativeRadius, speciesVariantCount, type ForestInstance, type SpeciesId } from "./forest";
import type { TreeObstacleSpec } from "../treeObstacles";
import { buildRealisticGrass } from "./grass";
import type { GroundMetrics, RealisticGroundData } from "./groundData";
import { buildRealisticHorizon } from "./horizon";
import { buildRealisticPalms, type PalmPlacement } from "./palms";
import type { RealisticBiomeProfile } from "./biomeProfiles";
import { REALISTIC_NO_REFLECT_LAYER } from "./water";
import { buildRealisticWildflowers } from "./wildflowers";

// ============================================================================
// Turns tree placements into a mixed Nordic autumn forest: oak, maple, birch
// and spruce stands with shrub understory right down to the shoreline, plus the
// camera-centred 3D grass.
// ============================================================================

export type TreePlacementLike = { x: number; y: number; z: number; scale: number; rotY: number; lean: number; tint: number };

function hash2(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}
function vnoise(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

const C = (r: number, g: number, b: number): THREE.Color => new THREE.Color(r, g, b);

// linear-space leaf colour targets measured against photos of Scandinavian parkland in October
const AUTUMN: Record<"oak" | "maple" | "birch", THREE.Color[]> = {
  oak: [C(0.19, 0.085, 0.02), C(0.25, 0.14, 0.026), C(0.1, 0.105, 0.026), C(0.16, 0.085, 0.024), C(0.27, 0.17, 0.03), C(0.22, 0.12, 0.024)],
  maple: [C(0.38, 0.052, 0.009), C(0.30, 0.014, 0.008), C(0.38, 0.16, 0.014), C(0.32, 0.027, 0.006), C(0.35, 0.083, 0.009), C(0.22, 0.10, 0.012)],
  birch: [C(0.38, 0.28, 0.03), C(0.33, 0.21, 0.026), C(0.2, 0.2, 0.033), C(0.4, 0.3, 0.04)],
};
const SUMMER_GREEN = [C(0.04, 0.086, 0.018), C(0.052, 0.098, 0.02), C(0.034, 0.074, 0.02), C(0.06, 0.104, 0.02)];
const SPRUCE_GREEN = [C(0.026, 0.058, 0.018), C(0.034, 0.068, 0.02), C(0.022, 0.05, 0.018)];
const SHRUB_AUTUMN = [C(0.2, 0.14, 0.025), C(0.19, 0.06, 0.018), C(0.09, 0.1, 0.026), C(0.15, 0.085, 0.022), C(0.24, 0.18, 0.03)];
const LINKS_GORSE = [C(0.05, 0.1, 0.025), C(0.07, 0.12, 0.03), C(0.045, 0.085, 0.03), C(0.06, 0.1, 0.03), C(0.4, 0.31, 0.02), C(0.34, 0.28, 0.03), C(0.42, 0.33, 0.025), C(0.2, 0.1, 0.13)];
const CYPRESS_GREEN = [C(0.024, 0.064, 0.026), C(0.032, 0.078, 0.03), C(0.02, 0.052, 0.022)];
// the broadleaf of a tropical shore: a full, rather yellow green the year round
const TROPIC_GREEN = [C(0.046, 0.115, 0.02), C(0.06, 0.13, 0.024), C(0.036, 0.096, 0.022), C(0.07, 0.135, 0.02), C(0.04, 0.105, 0.03)];

const SIZE: Record<SpeciesId, [number, number]> = {
  // oak: a low, broad dome; birch: the tallest and slimmest of the three
  oak: [12.5, 17.5],
  maple: [12.5, 17],
  birch: [15, 21.5],
  spruce: [16, 25],
  shrub: [2.6, 4.6],
  bush: [1.0, 1.9],
};

// ---------------------------------------------------------------------------
// The veterans of an autumn parkland. A wood in October is carried by a few old
// trees: a maple or an oak three to five times the height of the wood round it,
// its crown one cloud of colour over the others. Here and there one of the
// placements grows into such a tree, in the brightest colours of its kind. They
// stand well apart, back in the wood and on the land beyond the hole: a crown
// of thirty metres is kept clear of fairway, green, sand, water and tee, so the
// hole is played as it was. In summer the wood is the even green wood it has
// always been: the veterans are what the season looks like from the tee.
// ---------------------------------------------------------------------------
type VeteranSpecies = "oak" | "maple" | "birch";
type Veteran = { x: number; z: number; species: VeteranSpecies; height: number; crownRadius: number; tint: THREE.Color };
/** Height of a veteran (m); the trees round it are 12 to 22 m. The oak is as broad as it is tall and is kept lower. */
const VETERAN_HEIGHT: Record<VeteranSpecies, [number, number]> = { maple: [48, 76], oak: [42, 60], birch: [44, 58] };
/** The brightest of each kind's autumn colours (indices into AUTUMN). */
const VETERAN_TINT: Record<VeteranSpecies, number[]> = { maple: [0, 2, 4, 1, 3], oak: [1, 4, 5], birch: [0, 3] };
/** At most one veteran to a square of land this size, and no two nearer each other than the spacing. */
const VETERAN_CELL_M = 125;
const VETERAN_SPACING_M = 95;
const VETERAN_SHARE = 0.8;

/**
 * Which of `points` grow into veterans (by index). Each square of land draws a spot, a kind and a
 * height from a hash of itself; the point nearest the spot that `fits` such a tree becomes it. None
 * of the forest's own dice are thrown, so every other tree stands exactly as it stood.
 */
function chooseVeterans<T extends { x: number; z: number }>(points: readonly T[], seed: number, standing: Veteran[], fits: (p: T, v: Veteran) => boolean): Map<number, Veteran> {
  const cellRand = (cx: number, cz: number, k: number): number => hash2(cx * 1.37 + seed * 0.731 + k * 17.3, cz * 2.11 - seed * 0.413 + k * 5.9);
  const best = new Map<string, { index: number; d: number; v: Veteran }>();
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const cx = Math.floor(p.x / VETERAN_CELL_M);
    const cz = Math.floor(p.z / VETERAN_CELL_M);
    if (cellRand(cx, cz, 0) > VETERAN_SHARE) continue;
    const d = Math.hypot(p.x - (cx + 0.18 + 0.64 * cellRand(cx, cz, 1)) * VETERAN_CELL_M, p.z - (cz + 0.18 + 0.64 * cellRand(cx, cz, 2)) * VETERAN_CELL_M);
    const key = cx + ":" + cz;
    const had = best.get(key);
    if (d > VETERAN_CELL_M * 0.45 || (had && had.d <= d)) continue;
    const r = cellRand(cx, cz, 3);
    const species: VeteranSpecies = r < 0.54 ? "maple" : r < 0.88 ? "oak" : "birch";
    const [h0, h1] = VETERAN_HEIGHT[species];
    const height = h0 + (h1 - h0) * Math.pow(cellRand(cx, cz, 4), 1.5);
    const tints = VETERAN_TINT[species];
    const tint = AUTUMN[species][tints[Math.min(tints.length - 1, Math.floor(cellRand(cx, cz, 5) * tints.length))]];
    const v: Veteran = { x: p.x, z: p.z, species, height, crownRadius: speciesNativeRadius(species, 0) * (height / speciesNativeHeight(species, 0)), tint };
    if (fits(p, v)) best.set(key, { index: i, d, v });
  }
  const chosen = new Map<number, Veteran>();
  for (const { index, v } of best.values()) {
    if (standing.some((o) => Math.hypot(o.x - v.x, o.z - v.z) < VETERAN_SPACING_M)) continue;
    standing.push(v);
    chosen.set(index, v);
  }
  return chosen;
}

export type RealisticCourseForestOptions = {
  autumn: boolean;
  seed: number;
  /** keep shrubs out of this radius around the tee */
  teePos: [number, number];
  biome?: RealisticBiomeProfile;
  /** Where the open sea lies seen from the hole (direction in the xz plane and width of the arc), if it has one. */
  sea?: { dir: number; span: number };
};

export function populateRealisticForest(
  parent: THREE.Group,
  placements: TreePlacementLike[],
  ground: RealisticGroundData,
  opts: RealisticCourseForestOptions,
  disposables: { dispose(): void }[],
  updaters: ((t: number) => void)[],
): TreeObstacleSpec[] {
  // the full-grown trees, as a ball meets them (treeObstacles.ts): the same height and crown the model is drawn with
  const obstacles: TreeObstacleSpec[] = [];
  let s = Math.max(1, Math.floor(opts.seed * 7919) % 2147483647);
  const rnd = (): number => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  const pick = <T>(arr: T[], r: number): T => arr[Math.min(arr.length - 1, Math.floor(r * arr.length))];
  const instances: ForestInstance[] = [];
  const cover: { x: number; z: number; radius: number }[] = [];
  const m: GroundMetrics = { fairwaySd: 0, greenNorm: 9, bunkerNorm: 9, teeSd: 9, waterNorm: 9 };

  // the veterans standing so far (see chooseVeterans)
  const veterans: Veteran[] = [];
  const addTree = (species: SpeciesId, x: number, y: number, z: number, sizeT: number, rotY: number, lean: number, tint: THREE.Color, tintAmount: number, reach?: number, veteran?: Veteran): void => {
    const variant = Math.floor(rnd() * speciesVariantCount(species));
    const [h0, h1] = SIZE[species];
    const height = veteran ? veteran.height : h0 + (h1 - h0) * sizeT;
    const scale = height / speciesNativeHeight(species, variant);
    // the broadleaf trees are full-grown scans whose crown is already narrowed in the asset pipeline
    const slim = species === "oak" ? 0.94 : species === "maple" ? 0.92 : species === "birch" ? 0.95 : 1;
    const slimmed = slim * (0.9 + rnd() * 0.22);
    let foot = y - 0.05 * scale;
    if (veteran) {
      // A trunk some metres through, on a slope: its foot is set at the lowest ground under it (on
      // the land beyond the hole, whose heights are not kept, simply deeper), and it stands straighter.
      const r = 0.55 * scale * slimmed;
      const u = (x - ground.rect.x) * ground.rect.z;
      const v = (z - ground.rect.y) * ground.rect.w;
      if (u > 0.02 && u < 0.98 && v > 0.02 && v < 0.98) foot = Math.min(y, ground.heightAt(x - r, z), ground.heightAt(x + r, z), ground.heightAt(x, z - r), ground.heightAt(x, z + r)) - 0.1 * scale;
      else foot = y - 0.3 * scale;
      lean *= 0.35;
    } else if (veterans.some((o) => Math.hypot(o.x - x, o.z - z) < 1.2 + 0.035 * o.height)) {
      // (nothing grows out of a veteran's trunk)
      return;
    }
    instances.push({ species, variant, x, y: foot, z, scale, slim: slimmed, rotY, lean, tint, tintAmount, reach });
    if (species !== "shrub" && species !== "bush") {
      cover.push({ x, z, radius: height * 0.3 });
      obstacles.push({ x, z, height, crownRadius: speciesNativeRadius(species, variant) * scale * slimmed, conifer: species === "spruce" });
    }
  };

  const foliageMode = opts.biome?.foliage.mode ?? "parkland";
  const tropical = foliageMode === "tropical-palms";
  const useScannedForest = foliageMode === "parkland" || foliageMode === "links" || foliageMode === "coastal-cypress" || tropical;
  const palms: PalmPlacement[] = [];
  // low growth of a tropical shore round the foot of a tree: broad-leaved bushes, none in the way of play
  const tropicalUnderstory = (px: number, pz: number, n: number): void => {
    for (let i = 0; i < n; i++) {
      const ang = rnd() * Math.PI * 2;
      const d = 1.6 + rnd() * 5;
      const x = px + Math.cos(ang) * d;
      const z = pz + Math.sin(ang) * d;
      ground.metricsAt(x, z, m);
      if (m.fairwaySd < 12.5 || m.greenNorm < 1.32 || m.bunkerNorm < 1.2 || m.waterNorm < 1.2) continue;
      if (Math.hypot(x - opts.teePos[0], z - opts.teePos[1]) < 9) continue;
      const y = ground.heightAt(x, z);
      if (ground.hasWater && y < ground.waterLevel + 0.12) continue;
      const low = rnd() < 0.5;
      addTree(low ? "bush" : "shrub", x, y, z, rnd(), rnd() * Math.PI * 2, 0, pick(TROPIC_GREEN, rnd()), low ? 0.7 : 0.85);
    }
  };

  const veteranLand = opts.autumn && foliageMode === "parkland";
  // (the tee looks out at the veterans; it does not stand under one)
  const farFromTee = (p: { x: number; z: number }, v: Veteran): boolean => Math.hypot(p.x - opts.teePos[0], p.z - opts.teePos[1]) > v.crownRadius + 45;
  // The ground a hole is played along (tee, fairway, green), as spots 10 m apart: no veteran stands
  // between two of them. A wood of 15 m in the corner of a dogleg is played over; a tree of 60 m
  // there would close the corner, and the hole would be another hole in autumn than in summer.
  const played: [number, number][] = [];
  if (veteranLand) {
    const x1 = ground.rect.x + 1 / ground.rect.z;
    const z1 = ground.rect.y + 1 / ground.rect.w;
    for (let z = ground.rect.y + 5; z < z1; z += 10) {
      for (let x = ground.rect.x + 5; x < x1; x += 10) {
        ground.metricsAt(x, z, m);
        if (m.fairwaySd < 0 || m.greenNorm < 1 || m.teeSd < 0) played.push([x, z]);
      }
    }
    played.push(opts.teePos);
  }
  /** How near (m) a straight line between two played spots, each within 320 m, passes (x, z); 0 when (x, z) lies between two of them. */
  const clearOfPlayLines = (x: number, z: number): number => {
    const near = played.filter((q) => Math.hypot(q[0] - x, q[1] - z) < 320);
    // (the distance to the hull of those spots: the farthest any line through the tree has them all on one side)
    let clear = 0;
    for (let a = 0; a < 72; a++) {
      const ux = Math.cos((a / 72) * Math.PI * 2);
      const uz = Math.sin((a / 72) * Math.PI * 2);
      let lo = Infinity;
      for (const q of near) {
        lo = Math.min(lo, (q[0] - x) * ux + (q[1] - z) * uz);
        if (lo <= clear) break;
      }
      if (lo > clear) clear = lo;
    }
    return clear;
  };
  const grown = veteranLand
    ? chooseVeterans(placements, opts.seed, veterans, (p, v) => {
        ground.metricsAt(p.x, p.z, m);
        // (its crown clear of the mown ground and of everything played from or over)
        const margin = v.crownRadius * 0.75 + 5;
        if (m.fairwaySd < margin || m.greenNorm < 2.2 + v.crownRadius / 10 || m.bunkerNorm < 1.6 || m.waterNorm < 1.5) return false;
        return farFromTee(p, v) && !(ground.hasWater && p.y < ground.waterLevel + 0.7) && clearOfPlayLines(p.x, p.z) >= margin;
      })
    : null;

  if (useScannedForest) for (let pi = 0; pi < placements.length; pi++) {
    const p = placements[pi];
    if (tropical) {
      // A tropical shore (Pirate Island, Dino Safari): coconut palms, three in four, and between them
      // broad-crowned evergreen trees with bushes round their feet.
      if (pi % 4 !== 0) {
        palms.push(p);
        if (rnd() < 0.3) tropicalUnderstory(p.x, p.z, 1 + Math.floor(rnd() * 2));
        continue;
      }
      const sizeT = Math.min(1, Math.max(0, (p.scale - 0.8) / 1.1)) * 0.6 + rnd() * 0.3;
      addTree(rnd() < 0.6 ? "oak" : "maple", p.x, p.y, p.z, sizeT, p.rotY, p.lean * 1.3 + (rnd() - 0.5) * 0.08, pick(TROPIC_GREEN, rnd()), 0.88);
      tropicalUnderstory(p.x, p.z, 1 + Math.floor(rnd() * 3));
      continue;
    }
    if (foliageMode === "links") {
      // Scottish coastal links (St Andrews): open windswept dunes with low golden gorse & heather shrubs, virtually no tall parkland trees!
      // Gorse grows in banks, not as single bushes: each stand is a clump of a handful, low ones
      // round taller ones, most of it dark green and some in yellow flower.
      const n = 3 + Math.floor(rnd() * 4);
      for (let k = 0; k < n; k++) {
        const ang = rnd() * Math.PI * 2;
        const d = k === 0 ? 0 : Math.sqrt(rnd()) * 7.5;
        const x = p.x + Math.cos(ang) * d;
        const z = p.z + Math.sin(ang) * d;
        ground.metricsAt(x, z, m);
        if (m.fairwaySd < 11.5 || m.greenNorm < 1.3 || m.bunkerNorm < 1.25 || m.waterNorm < 1.12) continue;
        if (Math.hypot(x - opts.teePos[0], z - opts.teePos[1]) < 13) continue;
        const y = ground.heightAt(x, z);
        if (ground.hasWater && y < ground.waterLevel + 0.2) continue;
        const isLow = d > 4 || rnd() < 0.45;
        addTree(isLow ? "bush" : "shrub", x, y, z, isLow ? 0.5 + rnd() * 0.5 : rnd() * 0.5, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.12, pick(LINKS_GORSE, rnd()), 0.85, isLow ? 4 : 2.6);
      }
      continue;
    }
    if (foliageMode === "coastal-cypress") {
      // California coastal links (Pebble Beach): sparse gnarled Monterey cypress & coastal pines
      const species: SpeciesId = rnd() < 0.62 ? "spruce" : "oak";
      const sizeT = Math.min(1, Math.max(0, (p.scale - 0.8) / 1.1)) * 0.65 + rnd() * 0.25;
      const tint = pick(CYPRESS_GREEN, rnd());
      addTree(species, p.x, p.y, p.z, sizeT, p.rotY, p.lean * 1.6 + 0.08, tint, 0.86);
      continue;
    }
    const stand = vnoise(p.x * 0.013 + 3.1, p.z * 0.013 + 7.7) * 0.7 + vnoise(p.x * 0.041, p.z * 0.041) * 0.3;
    const nearWater = ground.hasWater && p.y < ground.waterLevel + 2.6;
    const r = rnd();
    let species: SpeciesId;
    if (stand > 0.6 && !nearWater) species = r < 0.82 ? "spruce" : "birch";
    else if (nearWater) species = r < 0.5 ? "birch" : r < 0.75 ? "maple" : r < 0.9 ? "oak" : "spruce";
    else species = r < 0.36 ? "oak" : r < 0.66 ? "maple" : r < 0.9 ? "birch" : "spruce";
    const sizeT = Math.min(1, Math.max(0, (p.scale - 0.8) / 1.1)) * 0.75 + rnd() * 0.25;
    let tint: THREE.Color;
    let amount: number;
    if (species === "spruce") {
      tint = pick(SPRUCE_GREEN, rnd());
      amount = 0.8;
    } else if (opts.autumn && rnd() > 0.1) {
      tint = pick(AUTUMN[species as "oak" | "maple" | "birch"], p.tint);
      amount = 0.82 + rnd() * 0.16;
    } else {
      tint = pick(SUMMER_GREEN, rnd());
      amount = 0.85;
    }
    const lean = species === "spruce" ? p.lean * 0.3 : p.lean * 1.3 + (rnd() - 0.5) * 0.08;
    const veteran = grown?.get(pi);
    if (veteran) addTree(veteran.species, p.x, p.y, p.z, sizeT, p.rotY, lean, veteran.tint, 0.94, undefined, veteran);
    else addTree(species, p.x, p.y, p.z, sizeT, p.rotY, lean, tint, amount);

    // understory: shrubs and low bushes around the trunks, densest at the forest edge
    const shrubs = rnd() < 0.55 ? 1 + Math.floor(rnd() * 2) : 0;
    for (let i = 0; i < shrubs; i++) {
      const ang = rnd() * Math.PI * 2;
      const d = 2.2 + rnd() * 5.5;
      const x = p.x + Math.cos(ang) * d;
      const z = p.z + Math.sin(ang) * d;
      ground.metricsAt(x, z, m);
      // (no tree in the fairway or the first cut, nor crowding its edge)
      // (and none at the water's very edge: from across the hole such a tree seems to stand in the pond)
      if (m.fairwaySd < 12.5 || m.greenNorm < 1.32 || m.bunkerNorm < 1.2 || m.waterNorm < 1.2) continue;
      if (Math.hypot(x - opts.teePos[0], z - opts.teePos[1]) < 9) continue;
      const y = ground.heightAt(x, z);
      if (ground.hasWater && y < ground.waterLevel + 0.12) continue;
      const low = rnd() < 0.4;
      const tintS = opts.autumn ? pick(SHRUB_AUTUMN, rnd()) : pick(SUMMER_GREEN, rnd());
      addTree(low ? "bush" : "shrub", x, y, z, rnd(), rnd() * Math.PI * 2, 0, tintS, low ? 0.55 : 0.8);
    }
  }

  // The land carries on past the edge of the playable ground, and so do the woods: seen from above
  // (the flyover, a high tee) a hole's trees used to stand as an island on a bare plain. Stands and
  // clearings out there, thinning toward the far rim; on a links, banks of gorse.
  if (useScannedForest && ground.outerLand) {
    const linksLand = foliageMode === "links";
    const density = opts.biome?.foliage.treeDensity ?? 1;
    const tries = Math.round((linksLand ? 330 : foliageMode === "coastal-cypress" ? 700 : tropical ? 1300 : 2600) * (linksLand ? 1 : Math.max(0.35, density)));
    const outer = ground.outerLand(tries, rnd);
    const standAt = (x: number, z: number): number => vnoise(x * 0.013 + 3.1, z * 0.013 + 7.7) * 0.7 + vnoise(x * 0.041, z * 0.041) * 0.3;
    // (out here nothing is played: a veteran needs only to stand in a wood, on dry land)
    const grownOuter = veteranLand ? chooseVeterans(outer, opts.seed, veterans, (p, v) => farFromTee(p, v) && !(ground.hasWater && p.y < ground.waterLevel + 0.7) && standAt(p.x, p.z) >= 0.34 + 0.2 * (p.out / 140)) : null;
    for (let oi = 0; oi < outer.length; oi++) {
      const p = outer[oi];
      if (ground.hasWater && p.y < ground.waterLevel + 0.7) continue;
      const stand = standAt(p.x, p.z);
      // (woods close to the hole, opening out into clearings farther off)
      if (stand < 0.34 + 0.2 * (p.out / 140)) continue;
      const r = rnd();
      if (tropical) {
        if (r < 0.7) palms.push({ x: p.x, y: p.y, z: p.z, scale: 0.85 + rnd() * 1.0, rotY: rnd() * Math.PI * 2, lean: (rnd() - 0.5) * 0.12, tint: rnd() });
        else addTree(rnd() < 0.6 ? "oak" : "maple", p.x, p.y, p.z, 0.2 + rnd() * 0.7, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.1, pick(TROPIC_GREEN, rnd()), 0.88);
        continue;
      }
      if (linksLand) {
        const n = 3 + Math.floor(rnd() * 5);
        for (let k = 0; k < n; k++) {
          const ang = rnd() * Math.PI * 2;
          const d = k === 0 ? 0 : Math.sqrt(rnd()) * 7;
          const low = d > 4 || rnd() < 0.45;
          addTree(low ? "bush" : "shrub", p.x + Math.cos(ang) * d, p.y, p.z + Math.sin(ang) * d, rnd() * (low ? 1 : 0.45), rnd() * Math.PI * 2, 0, pick(LINKS_GORSE, rnd()), 0.85, low ? 5 : 3);
        }
        continue;
      }
      let species: SpeciesId;
      let tint: THREE.Color;
      let amount = 0.85;
      if (foliageMode === "coastal-cypress") {
        species = r < 0.62 ? "spruce" : "oak";
        tint = pick(CYPRESS_GREEN, rnd());
      } else {
        species = stand > 0.62 ? (r < 0.8 ? "spruce" : "birch") : r < 0.36 ? "oak" : r < 0.66 ? "maple" : r < 0.9 ? "birch" : "spruce";
        if (species === "spruce") {
          tint = pick(SPRUCE_GREEN, rnd());
          amount = 0.8;
        } else if (opts.autumn && rnd() > 0.1) {
          tint = pick(AUTUMN[species as "oak" | "maple" | "birch"], rnd());
          amount = 0.82 + rnd() * 0.16;
        } else {
          tint = pick(SUMMER_GREEN, rnd());
        }
      }
      const veteran = grownOuter?.get(oi);
      if (veteran) addTree(veteran.species, p.x, p.y, p.z, 0.3 + rnd() * 0.7, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.1, veteran.tint, 0.94, undefined, veteran);
      else addTree(species, p.x, p.y, p.z, 0.3 + rnd() * 0.7, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.1, tint, amount);
    }
  }

  if (palms.length > 0) {
    const stand = buildRealisticPalms(palms);
    parent.add(stand.group);
    disposables.push(stand);
    updaters.push((t) => stand.update(t));
    for (const q of stand.sizes) {
      // (a palm shades little ground: fallen fronds and husks round its foot)
      cover.push({ x: q.x, z: q.z, radius: 1.6 });
      obstacles.push({ x: q.x, z: q.z, height: q.height, crownRadius: q.crownRadius, conifer: false });
    }
  }

  ground.setForestCover(cover);

  if (instances.length > 0) {
    const forest = buildRealisticForest(instances);
    parent.add(forest.group);
    disposables.push(forest);
    updaters.push((t) => forest.update(t));
  }

  // rolling forested ridges beyond the terrain so the horizon never shows a gap
  const w = 1 / ground.rect.z;
  const d = 1 / ground.rect.w;
  const cx = ground.rect.x + w * 0.5;
  const cz = ground.rect.y + d * 0.5;
  let edgeY = 0;
  for (const [ex, ez] of [[0.02, 0.02], [0.98, 0.02], [0.02, 0.98], [0.98, 0.98], [0.5, 0.02], [0.5, 0.98], [0.02, 0.5], [0.98, 0.5]]) {
    edgeY += ground.heightAt(ground.rect.x + w * ex, ground.rect.y + d * ez) / 8;
  }
  const horizon = buildRealisticHorizon(cx, cz, edgeY - 1.5, Math.hypot(w, d) * 0.5, opts.seed, opts.autumn, opts.biome?.horizon, opts.sea);
  parent.add(horizon.group);
  disposables.push(horizon);

  if (opts.biome?.foliage.grassEnabled ?? true) {
    const grass = buildRealisticGrass(ground, opts.biome?.foliage.grassTint, opts.biome?.foliage.dryGrassColor, opts.biome?.terrain.fescueBoost ?? 0, opts.biome ? { color: opts.biome.terrain.rough, retintStrength: opts.biome.terrain.retintStrength } : undefined);
    grass.group.traverse((o) => o.layers.set(REALISTIC_NO_REFLECT_LAYER));
    parent.add(grass.group);
    disposables.push(grass);
    updaters.push((t) => grass.update(t));
    // Flowers in the unmown rough of a course with a meadow's ground under it: a summer's worth, a
    // few stragglers in autumn; on a links the clover and yarrow of dry ground, no daisies or buttercups.
    if (foliageMode === "parkland" || foliageMode === "links" || foliageMode === "coastal-cypress") {
      const flowers = buildRealisticWildflowers(ground, opts.autumn ? 0.3 : 1, foliageMode === "links" ? 12 : 15);
      if (flowers) {
        flowers.group.traverse((o) => o.layers.set(REALISTIC_NO_REFLECT_LAYER));
        parent.add(flowers.group);
        disposables.push(flowers);
        updaters.push((t) => flowers.update(t));
      }
    }
  }
  return obstacles;
}
