import * as THREE from "three";
import { buildRealisticForest, speciesNativeHeight, speciesNativeRadius, speciesVariantCount, type ForestInstance, type SpeciesId } from "./forest";
import type { TreeObstacleSpec } from "../treeObstacles";
import { standNoise, type TreePlan, type TreeProfile } from "../treePlan";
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
const C = (r: number, g: number, b: number): THREE.Color => new THREE.Color(r, g, b);

// linear-space leaf colour targets measured against photos of Scandinavian parkland in October
const AUTUMN: Record<"oak" | "maple" | "birch", THREE.Color[]> = {
  oak: [C(0.19, 0.085, 0.02), C(0.25, 0.14, 0.026), C(0.1, 0.105, 0.026), C(0.16, 0.085, 0.024), C(0.27, 0.17, 0.03), C(0.22, 0.12, 0.024)],
  maple: [C(0.38, 0.052, 0.009), C(0.30, 0.014, 0.008), C(0.38, 0.16, 0.014), C(0.32, 0.027, 0.006), C(0.35, 0.083, 0.009), C(0.22, 0.10, 0.012)],
  birch: [C(0.38, 0.28, 0.03), C(0.33, 0.21, 0.026), C(0.2, 0.2, 0.033), C(0.4, 0.3, 0.04)],
};
// Rich, saturated summer foliage: deeper emerald with less yellow, so sunlit crowns stay green
// instead of fading to pale lime under bright fill light.
const SUMMER_GREEN = [C(0.03, 0.092, 0.014), C(0.04, 0.106, 0.016), C(0.024, 0.076, 0.015), C(0.048, 0.112, 0.016)];
const SPRUCE_GREEN = [C(0.02, 0.06, 0.016), C(0.026, 0.07, 0.018), C(0.016, 0.05, 0.016)];
// Autumn keeps the greens it had: the spruces, and the few broadleaves that stay green among the
// autumn colours, are not part of the summer rework.
const AUTUMN_SUMMER_GREEN = [C(0.04, 0.086, 0.018), C(0.052, 0.098, 0.02), C(0.034, 0.074, 0.02), C(0.06, 0.104, 0.02)];
const AUTUMN_SPRUCE_GREEN = [C(0.026, 0.058, 0.018), C(0.034, 0.068, 0.02), C(0.022, 0.05, 0.018)];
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
// The veterans. A wood is carried by a few old trees: a maple or an oak several
// times the height of the wood round it, its crown one cloud of leaves over the
// others, in autumn in the brightest colours of its kind. Which trees these are
// on the hole itself is the tree plan's to say (treePlan.ts: the same trees in
// every look and season, clear of everything played). Here the same is done for
// the land beyond the hole, and for a ground that has no plan (the range).
// ---------------------------------------------------------------------------
type Broadleaf = "oak" | "maple" | "birch";
type Veteran = { x: number; z: number; species: Broadleaf; height: number; crownRadius: number; dice: number };
type VeteranRule = { mix: { kind: string; share: number; height: [number, number] }[]; cellM: number; spacingM: number; share: number };
const DEFAULT_VETERANS: VeteranRule = {
  mix: [
    { kind: "maple", share: 0.54, height: [48, 76] },
    { kind: "oak", share: 0.34, height: [42, 60] },
    { kind: "birch", share: 0.12, height: [44, 58] },
  ],
  cellM: 125,
  spacingM: 95,
  share: 0.8,
};
/** The brightest of each kind's autumn colours (indices into AUTUMN). */
const VETERAN_TINT: Record<Broadleaf, number[]> = { maple: [0, 2, 4, 1, 3], oak: [1, 4, 5], birch: [0, 3] };

/**
 * Which of `points` grow into veterans (by index). Each square of land draws a spot, a kind and a
 * height from a hash of itself; the point nearest the spot that `fits` such a tree becomes it, if
 * none of those `standing` already is too near. None of the forest's own dice are thrown.
 */
function chooseVeterans<T extends { x: number; z: number }>(points: readonly T[], seed: number, rule: VeteranRule, standing: { x: number; z: number }[], fits: (p: T, v: Veteran) => boolean): Map<number, Veteran> {
  const mix = rule.mix.filter((k) => k.kind === "oak" || k.kind === "maple" || k.kind === "birch");
  const chosen = new Map<number, Veteran>();
  if (mix.length === 0) return chosen;
  let total = 0;
  for (const k of mix) total += k.share;
  const cellRand = (cx: number, cz: number, k: number): number => hash2(cx * 1.37 + seed * 0.731 + k * 17.3, cz * 2.11 - seed * 0.413 + k * 5.9);
  const best = new Map<string, { index: number; d: number; v: Veteran }>();
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const cx = Math.floor(p.x / rule.cellM);
    const cz = Math.floor(p.z / rule.cellM);
    if (cellRand(cx, cz, 0) > rule.share) continue;
    const d = Math.hypot(p.x - (cx + 0.18 + 0.64 * cellRand(cx, cz, 1)) * rule.cellM, p.z - (cz + 0.18 + 0.64 * cellRand(cx, cz, 2)) * rule.cellM);
    const key = cx + ":" + cz;
    const had = best.get(key);
    if (d > rule.cellM * 0.45 || (had && had.d <= d)) continue;
    let at = cellRand(cx, cz, 3) * total;
    let spec = mix[mix.length - 1];
    for (const k of mix) {
      at -= k.share;
      if (at <= 0) {
        spec = k;
        break;
      }
    }
    const species = spec.kind as Broadleaf;
    const height = spec.height[0] + (spec.height[1] - spec.height[0]) * Math.pow(cellRand(cx, cz, 4), 1.5);
    const v: Veteran = { x: p.x, z: p.z, species, height, crownRadius: speciesNativeRadius(species, 0) * (height / speciesNativeHeight(species, 0)), dice: cellRand(cx, cz, 5) };
    if (fits(p, v)) best.set(key, { index: i, d, v });
  }
  for (const { index, v } of best.values()) {
    if (standing.some((o) => Math.hypot(o.x - v.x, o.z - v.z) < rule.spacingM)) continue;
    standing.push(v);
    chosen.set(index, v);
  }
  return chosen;
}

/** How tall a palm of the course's own stands (m). */
function palmHeight(profile: TreeProfile, r: number): number | undefined {
  const spec = profile.mix.find((k) => k.kind === "palm");
  return spec ? spec.height[0] + (spec.height[1] - spec.height[0]) * r : undefined;
}

export type RealisticCourseForestOptions = {
  autumn: boolean;
  seed: number;
  /** keep shrubs out of this radius around the tee */
  teePos: [number, number];
  biome?: RealisticBiomeProfile;
  /** Where the open sea lies seen from the hole (direction in the xz plane and width of the arc), if it has one. */
  sea?: { dir: number; span: number };
  /**
   * The hole's trees (treePlan.ts). With a plan the trees on the hole are the plan's, drawn here as
   * scanned trees and palms, and `placements` is not read; without one (the range) the placements
   * are grown into a wood as before.
   */
  plan?: TreePlan;
  /**
   * Crowns for a hole's giant trees (holeSetPieces.ts): where each trunk tops out and how tall a
   * crown it carries. Drawn as scanned trees whose own trunk is inside the giant's.
   */
  crowns?: { x: number; y: number; z: number; height: number; dice: number }[];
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
  const plan = opts.plan;
  const profile = plan?.profile;
  /** How tall a kind grows here (m): the course's own trees where it has a plan. */
  const sizeOf = (species: SpeciesId): [number, number] => {
    if (profile) {
      if (species === "shrub") return profile.shrubHeight;
      if (species === "bush") return profile.bushHeight;
      const spec = profile.mix.find((k) => k.kind === species) ?? profile.stand?.find((k) => k.kind === species);
      if (spec) return spec.height;
    }
    return SIZE[species];
  };

  // the veterans standing so far, the plan's and those chosen here
  const veterans: { x: number; z: number; height: number }[] = [];
  /** `fixed`: a tree whose size is already decided (the plan's, a veteran); `planned` ones are in the plan's own list of obstacles. */
  const addTree = (species: SpeciesId, x: number, y: number, z: number, sizeT: number, rotY: number, lean: number, tint: THREE.Color, tintAmount: number, reach?: number, fixed?: { height: number; slim?: number; veteran?: boolean; planned?: boolean; aloft?: boolean }): void => {
    const variant = Math.floor(rnd() * speciesVariantCount(species));
    const [h0, h1] = sizeOf(species);
    const height = fixed ? fixed.height : h0 + (h1 - h0) * sizeT;
    const scale = height / speciesNativeHeight(species, variant);
    // the broadleaf trees are full-grown scans whose crown is already narrowed in the asset pipeline
    const slim = species === "oak" ? 0.94 : species === "maple" ? 0.92 : species === "birch" ? 0.95 : 1;
    const slimmed = slim * (fixed?.slim ?? (0.9 + rnd() * 0.22) * (profile?.breadth ?? 1));
    let foot = y - 0.05 * scale;
    const tree = species !== "shrub" && species !== "bush";
    if (fixed?.aloft) {
      // (a crown set on top of a giant's trunk: where it is put, casting no litter and stopping no ball)
      instances.push({ species, variant, x, y, z, scale, slim: slimmed, rotY, lean, tint, tintAmount, reach });
      return;
    }
    if (!fixed?.veteran && veterans.some((o) => Math.hypot(o.x - x, o.z - z) < 1.2 + 0.035 * o.height)) {
      // (nothing grows out of a veteran's trunk)
      return;
    }
    if (tree && (fixed?.veteran || height > 20)) {
      // A trunk a metre and more through, on a slope: its foot is set at the lowest ground under it
      // (on the land beyond the hole, whose heights are not kept, simply deeper).
      const r = 0.55 * scale * slimmed;
      const u = (x - ground.rect.x) * ground.rect.z;
      const v = (z - ground.rect.y) * ground.rect.w;
      if (u > 0.02 && u < 0.98 && v > 0.02 && v < 0.98) foot = Math.min(y, ground.heightAt(x - r, z), ground.heightAt(x + r, z), ground.heightAt(x, z - r), ground.heightAt(x, z + r)) - 0.1 * scale;
      else foot = y - (fixed?.veteran ? 0.3 : 0.15) * scale;
      // (and a veteran stands straighter)
      if (fixed?.veteran && !fixed.planned) lean *= 0.35;
    }
    instances.push({ species, variant, x, y: foot, z, scale, slim: slimmed, rotY, lean, tint, tintAmount, reach });
    if (tree) {
      cover.push({ x, z, radius: Math.min(height * 0.3, 22) });
      if (!fixed?.planned) obstacles.push({ x, z, height, crownRadius: speciesNativeRadius(species, variant) * scale * slimmed, conifer: species === "spruce" });
    }
  };

  const foliageMode = opts.biome?.foliage.mode ?? "parkland";
  const tropical = foliageMode === "tropical-palms";
  const useScannedForest = foliageMode === "parkland" || foliageMode === "links" || foliageMode === "coastal-cypress" || tropical;
  const palms: PalmPlacement[] = [];
  /** The leaves of a broadleaf or conifer here, this season: colour and how much of the scan's own green it replaces. */
  const leafTint = (species: "oak" | "maple" | "birch" | "spruce", tint: number, dice: number, veteran: boolean): [THREE.Color, number] => {
    if (tropical) return [pick(TROPIC_GREEN, tint), 0.88];
    if (foliageMode === "coastal-cypress") return [pick(CYPRESS_GREEN, tint), 0.86];
    if (species === "spruce") return [pick(opts.autumn ? AUTUMN_SPRUCE_GREEN : SPRUCE_GREEN, tint), 0.8];
    if (opts.autumn && veteran) return [AUTUMN[species][pick(VETERAN_TINT[species], dice)], 0.94];
    if (opts.autumn && dice > 0.1) return [pick(AUTUMN[species], tint), 0.82 + dice * 0.16];
    return [pick(opts.autumn ? AUTUMN_SUMMER_GREEN : SUMMER_GREEN, tint), 0.85];
  };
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

  // (a ground without a plan: a veteran here and there among the placements, the year round)
  const veteranLand = !plan && foliageMode === "parkland";
  // (the tee looks out at the veterans; it does not stand under one)
  const farFromTee = (p: { x: number; z: number }, v: Veteran): boolean => Math.hypot(p.x - opts.teePos[0], p.z - opts.teePos[1]) > v.crownRadius + 45;
  // The ground a hole is played along (tee, fairway, green), as spots 10 m apart: no veteran stands
  // between two of them. A wood of 15 m in the corner of a dogleg is played over; a tree of 60 m
  // there would close the corner.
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
    ? chooseVeterans(placements, opts.seed, DEFAULT_VETERANS, veterans as { x: number; z: number }[], (p, v) => {
        ground.metricsAt(p.x, p.z, m);
        // (its crown clear of the mown ground and of everything played from or over)
        const margin = v.crownRadius * 0.75 + 5;
        if (m.fairwaySd < margin || m.greenNorm < 2.2 + v.crownRadius / 10 || m.bunkerNorm < 1.6 || m.waterNorm < 1.5) return false;
        return farFromTee(p, v) && !(ground.hasWater && p.y < ground.waterLevel + 0.7) && clearOfPlayLines(p.x, p.z) >= margin;
      })
    : null;

  if (plan) {
    // ---- the hole's own trees, as planned: the same in every look and season ----
    const coastal = foliageMode === "coastal-cypress";
    const linksLand = foliageMode === "links";
    for (const t of plan.trees) if (t.veteran) veterans.push(t);
    for (const t of plan.trees) {
      if (t.kind === "spire" || t.kind === "candy") continue;
      if (t.kind === "palm") {
        palms.push({ x: t.x, y: t.y, z: t.z, scale: 1, rotY: t.rotY, lean: t.lean, tint: t.tint, height: t.height });
        continue;
      }
      const [tint, amount] = leafTint(t.kind, t.tint, t.dice, t.veteran);
      // (a sea wind leans every tree the same way)
      addTree(t.kind, t.x, t.y, t.z, 0, t.rotY, coastal ? Math.abs(t.lean) + 0.08 : t.lean, tint, amount, undefined, { height: t.height, slim: t.slim, veteran: t.veteran, planned: true });
    }
    for (const b of plan.shrubs) {
      const low = b.kind === "bush";
      const tint = linksLand ? pick(LINKS_GORSE, b.tint) : tropical ? pick(TROPIC_GREEN, b.tint) : coastal ? pick(CYPRESS_GREEN, b.tint) : opts.autumn ? pick(SHRUB_AUTUMN, b.tint) : pick(SUMMER_GREEN, b.tint);
      // (gorse on a links is drawn far off: the low bushes are the whole landscape there)
      addTree(b.kind, b.x, b.y, b.z, 0, b.rotY, 0, tint, linksLand ? 0.85 : low ? 0.55 : 0.8, linksLand ? (low ? 4 : 2.6) : undefined, { height: b.height, planned: true });
    }
    for (const o of plan.obstacles) obstacles.push(o);
  } else if (useScannedForest) for (let pi = 0; pi < placements.length; pi++) {
    const p = placements[pi];
    if (tropical) {
      // A tropical shore: coconut palms, three in four, and between them broad-crowned evergreen
      // trees with bushes round their feet.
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
      const species: SpeciesId = rnd() < 0.62 ? "spruce" : "oak";
      const sizeT = Math.min(1, Math.max(0, (p.scale - 0.8) / 1.1)) * 0.65 + rnd() * 0.25;
      addTree(species, p.x, p.y, p.z, sizeT, p.rotY, p.lean * 1.6 + 0.08, pick(CYPRESS_GREEN, rnd()), 0.86);
      continue;
    }
    const stand = standNoise(p.x, p.z);
    const nearWater = ground.hasWater && p.y < ground.waterLevel + 2.6;
    const r = rnd();
    let species: "oak" | "maple" | "birch" | "spruce";
    if (stand > 0.6 && !nearWater) species = r < 0.82 ? "spruce" : "birch";
    else if (nearWater) species = r < 0.5 ? "birch" : r < 0.75 ? "maple" : r < 0.9 ? "oak" : "spruce";
    else species = r < 0.36 ? "oak" : r < 0.66 ? "maple" : r < 0.9 ? "birch" : "spruce";
    const sizeT = Math.min(1, Math.max(0, (p.scale - 0.8) / 1.1)) * 0.75 + rnd() * 0.25;
    const lean = species === "spruce" ? p.lean * 0.3 : p.lean * 1.3 + (rnd() - 0.5) * 0.08;
    const veteran = grown?.get(pi);
    if (veteran) {
      const [tint, amount] = leafTint(veteran.species, p.tint, veteran.dice, true);
      addTree(veteran.species, p.x, p.y, p.z, sizeT, p.rotY, lean, tint, amount, undefined, { height: veteran.height, veteran: true });
    } else {
      const [tint, amount] = leafTint(species, p.tint, rnd(), false);
      addTree(species, p.x, p.y, p.z, sizeT, p.rotY, lean, tint, amount);
    }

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
  // clearings out there, thinning toward the far rim; on a links, banks of gorse. The wood out
  // there is the course's wood: as tall as the hole's own, with its veterans.
  if (useScannedForest && ground.outerLand) {
    const linksLand = foliageMode === "links";
    const density = opts.biome?.foliage.treeDensity ?? 1;
    // (a taller wood has broader crowns: fewer trees fill the same land)
    const tall = profile && profile.mix.length > 0 ? profile.mix.reduce((sum, k) => sum + k.share * (k.height[0] + k.height[1]) * 0.5, 0) / profile.mix.reduce((sum, k) => sum + k.share, 0) : 17.5;
    const thin = Math.min(1, Math.pow(17.5 / Math.max(17.5, tall), 1.3));
    const tries = Math.round((linksLand ? 330 : foliageMode === "coastal-cypress" ? 700 : tropical ? 1300 : 2600) * (linksLand ? 1 : Math.max(0.35, density) * thin));
    const outer = ground.outerLand(tries, rnd);
    const wooded = (p: { x: number; z: number; out: number }): boolean => standNoise(p.x, p.z) >= 0.34 + 0.2 * (p.out / 140);
    const rule = profile ? profile.veterans : foliageMode === "parkland" ? DEFAULT_VETERANS : null;
    // (out here nothing is played: a veteran needs only to stand in a wood, on dry land)
    const grownOuter = rule && !linksLand ? chooseVeterans(outer, opts.seed, rule, veterans as { x: number; z: number }[], (p, v) => farFromTee(p, v) && !(ground.hasWater && p.y < ground.waterLevel + 0.7) && wooded(p)) : null;
    for (let oi = 0; oi < outer.length; oi++) {
      const p = outer[oi];
      if (ground.hasWater && p.y < ground.waterLevel + 0.7) continue;
      const stand = standNoise(p.x, p.z);
      // (woods close to the hole, opening out into clearings farther off)
      if (!wooded(p)) continue;
      const r = rnd();
      const veteran = grownOuter?.get(oi);
      if (veteran) {
        const [tint, amount] = leafTint(veteran.species, rnd(), veteran.dice, true);
        addTree(veteran.species, p.x, p.y, p.z, 0, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.1, tint, amount, undefined, { height: veteran.height, veteran: true });
        continue;
      }
      if (tropical) {
        if (r < 0.7) palms.push({ x: p.x, y: p.y, z: p.z, scale: 0.85 + rnd() * 1.0, rotY: rnd() * Math.PI * 2, lean: (rnd() - 0.5) * 0.12, tint: rnd(), height: profile ? palmHeight(profile, rnd()) : undefined });
        else {
          const [tint, amount] = leafTint("oak", rnd(), rnd(), false);
          addTree(rnd() < 0.6 ? "oak" : "maple", p.x, p.y, p.z, 0.2 + rnd() * 0.7, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.1, tint, amount);
        }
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
      let species: "oak" | "maple" | "birch" | "spruce";
      if (foliageMode === "coastal-cypress") species = r < 0.62 ? "spruce" : "oak";
      else if (profile && profile.mix.length > 0) {
        // the course's own wood: its kinds in its shares, conifers in their stands
        const mix = (profile.stand && stand > 0.62 ? profile.stand : profile.mix).filter((k) => k.kind !== "palm" && k.kind !== "spire" && k.kind !== "candy");
        let at = r * mix.reduce((sum, k) => sum + k.share, 0);
        species = "maple";
        for (const k of mix) {
          at -= k.share;
          if (at <= 0) {
            species = k.kind as typeof species;
            break;
          }
        }
      } else species = stand > 0.62 ? (r < 0.8 ? "spruce" : "birch") : r < 0.36 ? "oak" : r < 0.66 ? "maple" : r < 0.9 ? "birch" : "spruce";
      const [tint, amount] = leafTint(species, rnd(), rnd(), false);
      addTree(species, p.x, p.y, p.z, 0.3 + rnd() * 0.7, rnd() * Math.PI * 2, (rnd() - 0.5) * (foliageMode === "coastal-cypress" ? 0.3 : 0.1), tint, amount);
    }
  }

  // the crowns of a hole's giant trees: a scanned tree, its foot far up inside the giant's trunk
  for (const c of opts.crowns ?? []) {
    const species = c.dice < 0.5 ? "maple" : "oak";
    const [tint, amount] = leafTint(species, c.dice, 1 - c.dice, true);
    addTree(species, c.x, c.y - c.height * 0.52, c.z, 0, c.dice * 6.283, 0, tint, amount, undefined, { height: c.height, aloft: true });
  }

  if (palms.length > 0) {
    const inside = (x: number, z: number): boolean => {
      const u = (x - ground.rect.x) * ground.rect.z;
      const v = (z - ground.rect.y) * ground.rect.w;
      return u > 0 && u < 1 && v > 0 && v < 1;
    };
    const stand = buildRealisticPalms(palms);
    parent.add(stand.group);
    disposables.push(stand);
    updaters.push((t) => stand.update(t));
    for (const q of stand.sizes) {
      // (a palm shades little ground: fallen fronds and husks round its foot)
      cover.push({ x: q.x, z: q.z, radius: 1.6 });
      // (the plan's palms are in the plan's obstacles; these are the ones beyond the hole)
      if (!plan || !inside(q.x, q.z)) obstacles.push({ x: q.x, z: q.z, height: q.height, crownRadius: q.crownRadius, conifer: false });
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
