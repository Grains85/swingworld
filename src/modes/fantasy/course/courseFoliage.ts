import { BlockTreePieces } from "./blockTreePieces";
import { buildBranchingBotanicalForest, buildCourseInstancedGrassField } from "./realisticPipeline";
import { getRealisticBiomeProfile } from "./realistic/biomeProfiles";
import { populateRealisticForest } from "./realistic/courseForest";
import { getRoundSetup } from "./roundSetup";
import * as THREE from "three";
import { getRealisticGroundData, type CourseField } from "./courseTerrain";
import type { CourseFeatureSpec, CourseThemeId, SignatureLandmarkKind } from "./courseTypes";
import type { VisualStyle } from "./golfLaunchOptions";
import { getSeason } from "./golfLaunchOptions";
import { buildCourseLivingWorld } from "./courseLivingWorld";
import { buildGiantGardenFeature, buildGiantGardenFlora, buildGiantGardenLife, isGiantGardenFeature } from "./giantGarden";

/** Props a course falls back on when a hole has none of its own (same kinds its sister course uses, never another theme's props). */
// Optional character mode uses local wildlife and mushrooms on parkland holes.
const WILDLIFE: CourseFeatureSpec[] = [
  { kind: "hedgehog", x: 0, z: 0, radius: 1.2 },
  { kind: "mushroom", x: 0, z: 0, radius: 1.1, color: "#b06a43" },
  { kind: "garden-ladybug", x: 0, z: 0, radius: 1.0 },
  { kind: "garden-snail", x: 0, z: 0, radius: 1.1 },
];
const FALLBACK_CAST: Partial<Record<CourseThemeId, CourseFeatureSpec[]>> = {
  "autumn-ridge": WILDLIFE,
  "cliff-coast": WILDLIFE,
  "old-heath": WILDLIFE,
  "block-kingdom": [
    { kind: "voxel-mob", x: 0, z: 0, radius: 2.2, color: "#4ade80" },
    { kind: "slime-pad", x: 0, z: 0, radius: 2.5 },
    { kind: "tnt-block", x: 0, z: 0, radius: 2.3 },
    { kind: "voxel-mob", x: 0, z: 0, radius: 2.2, color: "#f472b6" },
  ],
};

/**
 * The characters and props of a hole when characters are on. Every hole of every course has some:
 * a hole with fewer than three of its own gets the course's cast set out along it — beside the
 * fairway at a third, a half and three quarters of the way, on alternating sides, clear of water
 * and sand.
 */
export function holeCharacters(field: CourseField): CourseFeatureSpec[] {
  const own = field.hole.features;
  const cast = FALLBACK_CAST[field.theme] ?? (own.length ? own.map((f) => ({ ...f })) : undefined);
  if (!cast || cast.length === 0) return own;
  const out = [...own];
  const free = (x: number, z: number): boolean => {
    if (onForwardTee(field.forwardTees, x, z)) return false;
    const surf = field.sampleSurface(x, z);
    return surf !== "water" && surf !== "bunker" && surf !== "green" && surf !== "cliff" && surf !== "tee";
  };
  /** How far out from the line of play the fairway's edge is at a sample, on one side. */
  const edgeAt = (s: { x: number; z: number; tx: number; tz: number }, side: number): number => {
    let d = 0;
    while (d < 90 && field.fairwaySd(s.x - s.tz * side * d, s.z + s.tx * side * d) <= 0) d += 2;
    return d;
  };
  if (own.length < 3) {
    const fractions = [0.34, 0.52, 0.72, 0.86];
    for (let k = 0; out.length < 3 + (field.hole.par - 3) && k < fractions.length; k++) {
      const s = field.samples[Math.min(field.samples.length - 1, Math.floor(field.samples.length * fractions[k]))];
      const side = (k + field.hole.holeNumber) % 2 === 0 ? 1 : -1;
      // (at the fairway's own edge, in the first cut or just beyond it: where one sees them, not out at the corridor's edge)
      const edge = edgeAt(s, side);
      const other = edgeAt(s, -side);
      const hw = field.hole.fairwayWidth * 0.5;
      for (const off of [edge + 5, edge + 11, edge * 0.6, -(other + 5), -(other + 11), -other * 0.6, hw + 3.5, -(hw + 3.5), hw + 9, -(hw + 9), 0]) {
        const x = s.x + -s.tz * side * off;
        const z = s.z + s.tx * side * off;
        if (!free(x, z)) continue;
        out.push({ ...cast[(k + field.hole.holeNumber) % cast.length], x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10 });
        break;
      }
    }
  }
  // One of the cast stands by the walk from the tee, a pitch ahead and to the side: the course's
  // theme is in the picture from the tee of every hole, not a drive's length away.
  const [teeX, teeZ] = field.hole.teePos;
  if (!out.some((f) => Math.hypot(f.x - teeX, f.z - teeZ) < 85)) {
    const s = field.samples.find((p) => Math.hypot(p.x - teeX, p.z - teeZ) >= 42) ?? field.samples[2];
    const side = field.hole.holeNumber % 2 === 0 ? 1 : -1;
    for (const off of [13, -14, 19, -20]) {
      const x = s.x + -s.tz * side * off;
      const z = s.z + s.tx * side * off;
      if (!free(x, z)) continue;
      out.push({ ...cast[(field.hole.holeNumber * 3 + 1) % cast.length], x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10 });
      break;
    }
  }
  return out;
}
import {
  buildAaaSignatureLandmark,
  buildExtendedCourseFeature,
  buildGardenProps,
  buildVoxelTreesAndClouds,
} from "./courseLandmarks";
import {
  getBarkBumpTexture,
  getBarkTexture,
  getBotanicalLeafClusterTexture,
  getPalmFrondTexture,
  getRoughGrassTuftTexture,
  type LeafClusterVariant,
} from "./photorealTextures";

import type { TreeObstacleSpec } from "./treeObstacles";
import { planTrees } from "./treePlan";
import { placeSetPieces } from "./holeSetPieces";
import { onForwardTee } from "./courseTees";
import { buildSetPieceMeshes } from "./setPieceMeshes";
import { autumnLeafOf, blockPlacements, buildBlockBushes, buildDrawnBushes, buildDrawnConifers, drawnBushPalette, drawnPlacements } from "./plannedFlora";

export type BuiltCourseFeature = {
  spec: CourseFeatureSpec;
  group: THREE.Group;
  worldPos: THREE.Vector3;
  radius: number;
  triggered: boolean;
  hitCooldown: number;
  update(t: number): void;
};

export type BuiltCourseFoliage = {
  pieces?: BlockTreePieces;
  group: THREE.Group;
  features: BuiltCourseFeature[];
  /** Where the trees stand (for the hole map). */
  trees: { x: number; z: number }[];
  /** The trees a ball can meet, with their size (treeObstacles.ts); looks whose trees are not measured yet leave it out. */
  obstacles?: TreeObstacleSpec[];
  update(t: number): void;
  dispose(): void;
};

/** Deterministic fast PRNG. */
function makeRng(seed: number): () => number {
  let s = Math.max(1, Math.floor(seed * 9973) % 2147483647);
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

type TreePlacement = {
  x: number;
  y: number;
  z: number;
  scale: number;
  rotY: number;
  lean: number;
  tint: number;
  /** breadth, where a planned tree's differs from `scale` (its height): see plannedFlora.ts */
  wide?: number;
  /** the leaf this tree wears where it is not the course's own (an autumn course's reds and golds) */
  leaf?: LeafClusterVariant;
};

/**
 * Builds photorealistic instanced branching trees with alpha-cutout botanical
 * leaf-cluster cards, feathered coconut palms, dense 3D rough grass tufts & shoreline
 * reeds, distant landmarks, and sculpted interactive fantasy course features.
 */
/**
 * Architectural vegetation layout gate so courses never collapse into
 * identical symmetric tree-lined corridors.
 */
function allowsTreeAt(
  x: number,
  z: number,
  field: CourseField,
  isRealistic: boolean,
): boolean {
  const layout = field.layout.foliage;
  const cl = field.closestOnCenterline(x, z);
  const side = (x - cl.alongX) * (-cl.tz) + (z - cl.alongZ) * cl.tx; // <0 left, >0 right
  const seed = field.hole.holeNumber * 1.7 + field.theme.charCodeAt(0) * 0.3;
  // (the edge of the trees stands back from the corridor by an amount that wanders: a wood's edge
  // has bays and points, it is not planted along a line parallel to the hole)
  const halfFw = field.hole.fairwayWidth * 0.5 + (0.5 + 0.5 * Math.sin(x * 0.057 + z * 0.041 + seed * 2.3) * Math.cos(x * 0.036 - z * 0.063 + seed)) * 15;
  const cluster =
    0.5 +
    0.5 *
      Math.sin(x * 0.043 + z * 0.029 + seed) *
      Math.cos(x * 0.027 - z * 0.049 - seed * 0.7);

  switch (layout) {
    case "open-links":
      // Treeless Scottish links in cartoon mode; only sparse far-out gorse in realistic mode
      // (gorse stands in clumps from just beyond the first cut: it is what a links hole is framed with)
      if (!isRealistic) return false;
      return field.fairwaySd(x, z, cl) > 13 && cluster > 0.44;
    case "coastal-cliff-right":
      if (side > -2 && cl.t < 0.92) return false; // keep right ocean cliff 100% open
      return cl.dist > halfFw + 8.5 && cluster > 0.44;
    case "coastal-cliff-left":
      if (side < 2 && cl.t < 0.92) return false; // keep left ocean cliff 100% open
      return cl.dist > halfFw + 8.5 && cluster > 0.44;
    case "asymmetric-left":
      // open right vista — in the realistic look a clearing, with the woods standing at the back of it
      // (a whole bare hillside beside a full-size hole read as an unfinished course)
      if (side > 3 && cl.t < 0.88) return isRealistic && cl.dist > halfFw + 44 && cluster > 0.42;
      return cl.dist > halfFw + 5.0 && cluster > 0.36;
    case "asymmetric-right":
      if (side < -3 && cl.t < 0.88) return isRealistic && cl.dist > halfFw + 44 && cluster > 0.42; // open left vista (lake/ravine)
      return cl.dist > halfFw + 5.0 && cluster > 0.36;
    case "island-archipelago":
      return cl.dist > halfFw + 5.5 && cl.dist < halfFw + 22 && cluster > 0.46;
    case "open-meadow":
      return cl.dist > halfFw + 15.0 && cluster > 0.54;
    case "industrial-yard":
      return cl.dist > halfFw + 21.0 && cluster > 0.52;
    case "orbital-void":
      return cl.dist > halfFw + 13.0 && cluster > 0.42;
    case "clustered-parkland":
    default:
      return cl.dist > halfFw + 5.2 && cluster > 0.38;
  }
}

function targetCartoonTreeCount(field: CourseField): number {
  // the counts below were set for holes of about 150 m; a full-size hole has two or three times the
  // ground to plant, so the trees grow in number with the hole instead of thinning out
  const sizeK = Math.min(3, Math.max(1, (field.hole.distanceM + 120) / 270));
  return Math.round(baseCartoonTreeCount(field) * sizeK);
}

function baseCartoonTreeCount(field: CourseField): number {
  switch (field.layout.foliage) {
    case "open-links":
      return 0;
    case "industrial-yard":
      return 34;
    case "open-meadow":
      return 72;
    case "orbital-void":
      return 46;
    case "island-archipelago":
      return 62;
    case "coastal-cliff-left":
    case "coastal-cliff-right":
      return 68;
    case "asymmetric-left":
    case "asymmetric-right":
      return 96;
    case "clustered-parkland":
    default:
      return 118;
  }
}

export function buildCourseFoliage(
  field: CourseField,
  visualStyle: VisualStyle = "cartoon",
): BuiltCourseFoliage {
  const { hole, theme, bounds } = field;
  const group = new THREE.Group();
  const disposables: { dispose(): void }[] = [];
  const updaters: ((t: number) => void)[] = [];
  const features: BuiltCourseFeature[] = [];
  const rng = makeRng(hole.holeNumber * 31 + theme.charCodeAt(0) * 7);

  if (visualStyle === "realistic") {
    const realistic = buildRealisticCourseFoliage(group, field, rng, disposables, updaters);
    const realisticTrees = realistic.trees;
    // what the hole is remembered for (holeSetPieces.ts): the same things, and the same to a ball, in every look
    const setPieces = placeSetPieces(field);
    buildSetPieceMeshes(group, field, setPieces, disposables, true);
    // Keep EVERY course's signature landmark, atmosphere, living world & interactive features in Realistic mode!
    const landmark =
      theme === "block-kingdom"
        ? (hole.signatureLandmark ?? "royal-castle")
        : (hole.signatureLandmark ?? defaultLandmarkForTheme(theme, hole.holeNumber));
    buildAaaSignatureLandmark(group, field, landmark, disposables, updaters, true);
    if (theme === "magic-golf" || theme === "space-hop" || theme === "candy-land") {
      buildAmbientParticles(group, field, theme, rng, disposables, updaters);
    }
    // Round Settings "Karaktärer": the course's creatures and interactive props can be left out
    const withCharacters = getRoundSetup().characters;
    if (withCharacters) buildCourseLivingWorld(group, field, rng, disposables, updaters);
    for (const spec of withCharacters ? holeCharacters(field) : []) {
      const built = buildCourseFeature(spec, field, disposables);
      group.add(built.group);
      features.push(built);
    }
    return {
      group,
      features,
      trees: realisticTrees,
      obstacles: setPieces.obstacles.length ? [...realistic.obstacles, ...setPieces.obstacles] : realistic.obstacles,
      update(t: number) {
        for (const fn of updaters) fn(t);
        for (const f of features) f.update(t);
      },
      dispose() {
        for (const d of disposables) d.dispose();
      },
    };
  }

  // -------------------------------------------------------------------------
  // 1. Instanced Photorealistic Trees & Environment Framing
  // -------------------------------------------------------------------------
  // The hole's trees are planned once, for every look and season (treePlan.ts): the drawn look and
  // the Block look draw the trees the Realistic look draws, each in its own way, and a ball meets
  // the same trees in all of them. (The Block Worlds and Jätteträdgården plant themselves: they
  // have no plan, and their trees are placed here as before.)
  const plan = planTrees(field);
  const planned = plan.profile.flora !== "own" && !field.block;
  const treePositions: TreePlacement[] = [];
  const targetTrees = planned ? 0 : targetCartoonTreeCount(field);
  const teeX = hole.teePos[0];
  const teeZ = hole.teePos[1];

  for (let attempt = 0; attempt < targetTrees * 14 && treePositions.length < targetTrees; attempt++) {
    const x = bounds.minX + 10 + rng() * (bounds.maxX - bounds.minX - 20);
    const z = bounds.minZ + 12 + rng() * (bounds.maxZ - bounds.minZ - 24);
    const surf = field.sampleSurface(x, z);
    if (surf !== "rough") continue;

    // Keep clear sightline immediately around tee box
    const distFromTee = Math.hypot(x - teeX, z - teeZ);
    if (distFromTee < 17) continue;

    // Respect per-course architectural foliage layout (no uniform side walls!)
    if (!allowsTreeAt(x, z, field, false)) continue;
    if (field.greenNormDist(x, z) < 1.38) continue;

    const y = field.sampleHeight(x, z);
    if (y < field.waterLevel + 0.55) continue;

    treePositions.push({
      x,
      y,
      z,
      scale: 0.82 + rng() * 0.82,
      rotY: rng() * Math.PI * 2,
      lean: (rng() - 0.5) * 0.14,
      tint: rng(),
    });
  }

  // what the hole is remembered for (holeSetPieces.ts): the same things, and the same to a ball, in every look
  const setPieces = placeSetPieces(field);
  buildSetPieceMeshes(group, field, setPieces, disposables);

  const allPlannedTrees = plan.strategicTrees.length ? [...plan.trees, ...plan.strategicTrees] : plan.trees;
  const isBlockStyle = visualStyle === "block";
  if (planned && isBlockStyle) {
    buildVoxelTreesAndClouds(group, blockPlacements(allPlannedTrees), field, disposables, updaters);
    buildBlockBushes(group, plan.shrubs, disposables, null);
  } else if (planned && theme === "space-hop") {
    buildInstancedLunarPylonsAndSpires(group, drawnPlacements(allPlannedTrees, "spire"), field, disposables);
  } else if (planned) {
    // palms, broadleaf and conifers each as the drawn look draws them, and the low growth as bushes
    buildInstancedTropicalPalms(group, drawnPlacements(allPlannedTrees.filter((t) => t.kind === "palm"), "palm"), theme, disposables);
    const broadleaf = allPlannedTrees.filter((t) => t.kind !== "palm" && t.kind !== "spruce");
    const canopies: TreePlacement[] = drawnPlacements(broadleaf, "canopy");
    // Höstparken is an autumn course in the drawn look too (the look has no season of its own: it
    // was a green summer wood there): its broadleaf trees in red, orange and gold among the green
    // of the spruces, and its low growth turned as well.
    const autumnCourse = theme === "autumn-ridge";
    if (autumnCourse) canopies.forEach((c, i) => (c.leaf = autumnLeafOf(broadleaf[i])));
    buildInstancedOrganicCanopyTrees(group, canopies, theme, disposables);
    buildDrawnConifers(group, allPlannedTrees.filter((t) => t.kind === "spruce"), disposables);
    buildDrawnBushes(group, plan.shrubs, disposables, drawnBushPalette(autumnCourse ? "autumn" : plan.profile.flora));
    if (theme === "zombie-garden") buildGardenProps(group, field, disposables);
  } else if (isBlockStyle || theme === "block-valley" || theme === "block-kingdom") {
    // a Block World hole grows its own trees (blockWorld.ts); only the clouds come from here
    buildVoxelTreesAndClouds(group, field.block ? [] : treePositions, field, disposables, updaters);
  } else if (theme === "dino-safari" || theme === "pirate-island") {
    // Rich tropical mix: ~62% feathered coconut palms + ~38% lush rainforest broadleaf trees
    const palms = treePositions.filter((_, i) => i % 5 !== 0 && i % 5 !== 3);
    const broadleaf = treePositions.filter((_, i) => i % 5 === 0 || i % 5 === 3);
    buildInstancedTropicalPalms(group, palms, theme, disposables);
    buildInstancedOrganicCanopyTrees(group, broadleaf, theme, disposables);
  } else if (theme === "space-hop") {
    buildInstancedLunarPylonsAndSpires(group, treePositions, field, disposables);
  } else if (theme === "giant-garden") {
    // a garden seen from the ground: grass blades and flowers stand where another course has trees
    buildGiantGardenFlora(group, treePositions, disposables);
  } else {
    buildInstancedOrganicCanopyTrees(group, treePositions, theme, disposables);
    if (theme === "zombie-garden") {
      buildGardenProps(group, field, disposables);
    }
  }

  // -------------------------------------------------------------------------
  // 2. Dense Rough Grass Tufts, Shoreline Reeds, Leafy Shrubs & Boulders
  // -------------------------------------------------------------------------
  if (!isBlockStyle) {
    buildInstancedGroundDetails(group, field, rng, disposables);
  }

  // -------------------------------------------------------------------------
  // 3. Signature Distant Landmark (Castle, Volcano, Galleon, Lighthouse, Saturn, Alpine Peaks)
  // -------------------------------------------------------------------------
  const landmark =
    theme === "block-kingdom"
      ? (hole.signatureLandmark ?? "royal-castle")
      : isBlockStyle
        ? (hole.holeNumber % 3 === 0 ? "star-gate" : "voxel-village")
        : (hole.signatureLandmark ?? defaultLandmarkForTheme(theme, hole.holeNumber));
  buildAaaSignatureLandmark(group, field, landmark, disposables, updaters);

  // -------------------------------------------------------------------------
  // 4. Floating Atmosphere (Fireflies in Magic, Starfield in Space, Petals in Candy)
  // -------------------------------------------------------------------------
  if (theme === "magic-golf" || theme === "space-hop" || theme === "candy-land") {
    buildAmbientParticles(group, field, theme, rng, disposables, updaters);
  }

  // -------------------------------------------------------------------------
  // 4b. Living Animated World Actors on EVERY Course (Horses, Zombies, Voxel Mobs, Dragons, Pterodactyls, Seagulls, UFOs, Gummy Bears!)
  const withCharacters = getRoundSetup().characters;
  if (withCharacters) buildCourseLivingWorld(group, field, rng, disposables, updaters);
  // (the garden's fence is always there; its butterflies, bees and ants only with characters on)
  if (theme === "giant-garden") buildGiantGardenLife(group, field, rng, disposables, updaters, withCharacters);

  // 5. World-Specific Interactive Course Features
  // -------------------------------------------------------------------------
  for (const spec of withCharacters ? holeCharacters(field) : []) {
    const built = buildCourseFeature(spec, field, disposables);
    group.add(built.group);
    features.push(built);
  }

  const pieces = isBlockStyle ? new BlockTreePieces() : undefined;
  if (pieces) {
    for (const mesh of group.children) if (mesh instanceof THREE.InstancedMesh && mesh.userData.breakableTree) pieces.add(mesh);
    disposables.push(pieces);
  }
  return {
    pieces,
    group,
    features,
    trees: (planned ? plan.trees : treePositions).map((t) => ({ x: t.x, z: t.z })),
    obstacles: planned ? (setPieces.obstacles.length ? [...plan.obstacles, ...setPieces.obstacles] : plan.obstacles) : setPieces.obstacles.length ? setPieces.obstacles : undefined,
    update(t: number) {
      for (const fn of updaters) fn(t);
      for (const f of features) f.update(t);
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}

function defaultLandmarkForTheme(theme: CourseThemeId, holeNumber: number): SignatureLandmarkKind {
  if (theme === "magic-golf") return holeNumber % 3 === 0 ? "windmill" : "castle";
  if (theme === "dino-safari") return holeNumber % 4 === 0 ? "waterfall" : "volcano";
  if (theme === "pirate-island") return holeNumber % 2 === 0 ? "lighthouse" : "galleon";
  if (theme === "space-hop") return "saturn-dome";
  if (theme === "block-valley") return holeNumber % 3 === 0 ? "star-gate" : "voxel-village";
  if (theme === "block-kingdom") return "royal-castle";
  if (theme === "zombie-garden") return holeNumber % 3 === 0 ? "haunted-mansion" : "garden-house";
  if (theme === "giant-garden") return (["garden-flowerpot", "garden-watering-can", "garden-gnome", "garden-wellies", "garden-birdbath"] as const)[holeNumber % 5];
  if (theme === "horse-golf") return holeNumber % 4 === 0 ? "windmill" : "swedish-stable";
  if (theme === "robot-golf") return "robot-factory";
  if (theme === "old-heath") return "heath-clubhouse";
  if (theme === "cliff-coast") return "cliff-lighthouse";
  if (theme === "autumn-ridge") return "windmill";
  return "cream-peaks";
}

// ---------------------------------------------------------------------------
// Photorealistic Branching Trees with Alpha-Cutout Botanical Leaf-Cluster Cards
// (Zero low-poly blobs — real bark trunks, angled limbs & layered leaf clusters!)
// ---------------------------------------------------------------------------

function leafVariantForTheme(theme: CourseThemeId): LeafClusterVariant {
  if (theme === "dino-safari" || theme === "pirate-island") return "tropical";
  if (theme === "candy-land") return "candy";
  return "deciduous";
}

function buildInstancedOrganicCanopyTrees(
  parent: THREE.Group,
  trees: TreePlacement[],
  theme: CourseThemeId,
  disposables: { dispose(): void }[],
): void {
  if (trees.length === 0) return;

  const barkTex = getBarkTexture();
  const barkBump = getBarkBumpTexture();
  const trunkMat = new THREE.MeshStandardMaterial({
    color: theme === "candy-land" ? 0x7b5c48 : 0x6b5340,
    map: barkTex ?? undefined,
    bumpMap: barkBump ?? undefined,
    bumpScale: 0.14,
    roughness: 0.94,
    metalness: 0.0,
  });

  // Tapered main trunk with natural root flare
  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.44, 5.2, 8);
  trunkGeo.translate(0, 2.6, 0);

  // Angled primary branch limb
  const limbGeo = new THREE.CylinderGeometry(0.08, 0.21, 3.2, 6);
  limbGeo.translate(0, 1.6, 0);

  disposables.push(trunkGeo, limbGeo, trunkMat);

  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, trees.length);
  trunkInst.castShadow = true;
  trunkInst.receiveShadow = true;

  const limbsPerTree = 3;
  const limbInst = new THREE.InstancedMesh(limbGeo, trunkMat, trees.length * limbsPerTree);
  limbInst.castShadow = true;

  // Primary lush deciduous/tropical botanical leaf-cluster cards
  const primaryVariant = leafVariantForTheme(theme);
  const leafTex = getBotanicalLeafClusterTexture(primaryVariant);
  const leafCardGeo = new THREE.PlaneGeometry(3.95, 3.95);
  const leafMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: leafTex ?? undefined,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    roughness: 0.84,
    metalness: 0.0,
  });
  disposables.push(leafCardGeo, leafMat);

  // Optional secondary blossom accent cards (~18% of Magic/Candy trees have soft fairy-tale blossoms)
  const useBlossomAccent = theme === "magic-golf" || theme === "candy-land";
  const blossomCutoff = theme === "candy-land" ? 0.42 : 0.82;
  const blossomTrees = useBlossomAccent ? trees.filter((t) => t.tint > blossomCutoff) : [];
  const greenTrees = useBlossomAccent ? trees.filter((t) => t.tint <= blossomCutoff) : trees;

  const cardsPerTree = 18;
  const cardOffsets: [number, number, number, number, number, number][] = [
    // [ox, oy, oz, scale, rotX, rotY] — full-bodied lush forest crown
    [0.0, 6.8, 0.0, 1.22, 0.12, 0.0],
    [0.0, 6.7, 0.0, 1.18, -0.10, Math.PI * 0.52],
    [-1.4, 5.8, 0.55, 1.08, 0.24, 0.45],
    [-1.3, 5.6, 0.65, 1.02, -0.18, 2.02],
    [1.45, 5.7, -0.45, 1.10, 0.22, 1.18],
    [1.35, 5.5, -0.55, 1.00, -0.20, 2.74],
    [0.35, 5.5, 1.45, 1.06, 0.28, 0.82],
    [-0.45, 5.4, -1.42, 1.08, -0.26, 2.38],
    [-1.8, 4.5, -0.75, 0.98, 0.34, 0.25],
    [1.75, 4.6, 0.85, 0.96, -0.32, 1.85],
    [0.88, 4.4, -1.58, 0.94, 0.26, 2.95],
    [-0.92, 4.5, 1.58, 0.92, -0.28, 1.35],
    [0.15, 7.9, -0.15, 0.92, 0.18, 0.65],
    [-0.15, 7.8, 0.20, 0.90, -0.16, 2.22],
    // Extra lower-mid skirt leaves so trunks blend organically into dense foliage
    [-1.15, 3.8, 1.1, 0.94, 0.22, 0.78],
    [1.15, 3.9, -1.1, 0.94, -0.22, 2.35],
    [1.1, 3.7, 1.05, 0.90, 0.18, 1.55],
    [-1.1, 3.8, -1.05, 0.90, -0.18, 3.05],
  ];

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  // Populate trunks & limbs for all trees
  let limbIdx = 0;
  for (let i = 0; i < trees.length; i++) {
    const tr = trees[i];
    dummy.position.set(tr.x, tr.y - 0.22, tr.z);
    dummy.rotation.set(tr.lean, tr.rotY, tr.lean * 0.6);
    // (a planned tree has a breadth of its own: its trunk is as stout as the mean of the two)
    const stout = ((tr.wide ?? tr.scale) + tr.scale) / 2;
    dummy.scale.set(stout, tr.scale * (0.94 + tr.tint * 0.24), stout);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);

    const cosR = Math.cos(tr.rotY);
    const sinR = Math.sin(tr.rotY);
    for (let l = 0; l < limbsPerTree; l++) {
      const lang = tr.rotY + (l / limbsPerTree) * Math.PI * 2 + 0.4;
      const ly = tr.y + (3.2 + l * 0.48) * tr.scale;
      dummy.position.set(tr.x, ly, tr.z);
      dummy.rotation.set(0.55 + (l % 2) * 0.12, lang, 0.18);
      dummy.scale.set(tr.scale * 0.85, tr.scale * (0.78 + l * 0.08), tr.scale * 0.85);
      dummy.updateMatrix();
      limbInst.setMatrixAt(limbIdx++, dummy.matrix);
    }
    void cosR;
    void sinR;
  }
  trunkInst.instanceMatrix.needsUpdate = true;
  limbInst.instanceMatrix.needsUpdate = true;
  parent.add(trunkInst, limbInst);

  const populateLeafInst = (
    list: TreePlacement[],
    mat: THREE.MeshStandardMaterial,
    tints: number[],
    gain = 1,
  ) => {
    if (list.length === 0) return;
    const inst = new THREE.InstancedMesh(leafCardGeo, mat, list.length * cardsPerTree);
    inst.castShadow = true;
    inst.receiveShadow = true;
    let idx = 0;
    for (const tr of list) {
      const cosR = Math.cos(tr.rotY);
      const sinR = Math.sin(tr.rotY);
      const hScale = tr.scale * (0.94 + tr.tint * 0.22);
      for (let c = 0; c < cardsPerTree; c++) {
        const [ox, oy, oz, cScale, rx, ry] = cardOffsets[c];
        const wide = tr.wide ?? tr.scale;
        const wx = tr.x + (ox * cosR - oz * sinR) * wide;
        const wz = tr.z + (ox * sinR + oz * cosR) * wide;
        const wy = tr.y + oy * hScale;
        dummy.position.set(wx, wy, wz);
        dummy.rotation.set(rx + tr.lean * 0.4, tr.rotY + ry, (c % 2 === 0 ? 1 : -1) * 0.14);
        // (on a tall narrow tree the cards still meet each other up the crown)
        dummy.scale.setScalar(Math.max(wide, tr.scale * 0.8) * cScale);
        dummy.updateMatrix();
        inst.setMatrixAt(idx, dummy.matrix);

        // Natural sunlit top / deeper interior canopy tint
        const baseHex = tints[(Math.floor(tr.tint * 100) + c) % tints.length];
        color.setHex(baseHex).multiplyScalar(gain);
        if (oy >= 6.8) color.multiplyScalar(1.09); // sunlit crown highlight
        else if (oy <= 4.9) color.multiplyScalar(0.84); // deeper lower canopy shade
        inst.setColorAt(idx, color);
        idx++;
      }
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    parent.add(inst);
  };

  // Subtle natural multiplier tints over our rich botanical leaf texture
  const greenTints =
    theme === "dino-safari" || theme === "pirate-island"
      ? [0xdfebd8, 0xcde3c2, 0xe8f2d8, 0xc0d9b4, 0xd8ead0]
      : [0xe6f0dc, 0xd4e6c8, 0xf0f4da, 0xc5ddb8, 0xdcebd0];
  populateLeafInst(greenTrees.filter((t) => !t.leaf), leafMat, greenTints);

  // Trees that wear a leaf of their own (an autumn course's reds, oranges and golds): one batch a leaf.
  // The autumn leaves are painted in the muted colours of a photograph; the drawn look is a bright
  // one, so they are lit up (a multiplier over the picture) until a maple is red and a birch gold.
  const worn = new Map<LeafClusterVariant, TreePlacement[]>();
  for (const t of greenTrees) {
    if (!t.leaf) continue;
    const list = worn.get(t.leaf);
    if (list) list.push(t);
    else worn.set(t.leaf, [t]);
  }
  const wornTints: Partial<Record<LeafClusterVariant, [number[], number]>> = {
    "autumn-crimson": [[0xff9a86, 0xff8470, 0xffa890, 0xf47a6a], 2.3],
    "autumn-orange": [[0xffc28a, 0xffb070, 0xffcf96, 0xf8a868], 2.0],
    "autumn-gold": [[0xfff0a0, 0xffe488, 0xfff4b4, 0xf6dc80], 1.75],
    "autumn-olive": [[0xf0f0c0, 0xe4e8b0, 0xf4f0c8], 1.5],
  };
  for (const [variant, list] of worn) {
    const wornMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: getBotanicalLeafClusterTexture(variant) ?? undefined,
      alphaTest: 0.42,
      side: THREE.DoubleSide,
      roughness: 0.84,
      metalness: 0.0,
    });
    disposables.push(wornMat);
    const [tints, gain] = wornTints[variant] ?? [greenTints, 1];
    populateLeafInst(list, wornMat, tints, gain);
  }

  if (blossomTrees.length > 0) {
    const blossomTex = getBotanicalLeafClusterTexture("blossom");
    const blossomMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: blossomTex ?? undefined,
      alphaTest: 0.42,
      side: THREE.DoubleSide,
      roughness: 0.80,
      metalness: 0.0,
    });
    disposables.push(blossomMat);
    populateLeafInst(blossomTrees, blossomMat, [0xffffff, 0xffeef6, 0xf5f9ee]);
  }
}

// ---------------------------------------------------------------------------
// Photorealistic Multi-Leaflet Tropical Palms (Dino-Safari & Pirate Island)
// ---------------------------------------------------------------------------

function buildInstancedTropicalPalms(
  parent: THREE.Group,
  trees: TreePlacement[],
  theme: CourseThemeId,
  disposables: { dispose(): void }[],
): void {
  if (trees.length === 0) return;

  // Curved ringed palm trunk (7 stacked tapered segments forming a graceful tropical arch)
  const barkTex = getBarkTexture();
  const segGeo = new THREE.CylinderGeometry(0.21, 0.26, 1.48, 10);
  segGeo.translate(0, 0.66, 0);
  const trunkMat = new THREE.MeshStandardMaterial({
    color: theme === "pirate-island" ? 0x8f7454 : 0x7b6346,
    map: barkTex ?? undefined,
    roughness: 0.92,
  });

  // Feathered alpha-cutout coconut palm frond card (arched along its length!)
  const frondTex = getPalmFrondTexture();
  const frondGeo = new THREE.PlaneGeometry(2.95, 4.7, 2, 6);
  const fPos = frondGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < fPos.count; i++) {
    const y = Math.max(0, fPos.getY(i) + 2.35); // 0 at stem base .. 4.7 at tip
    const t = Math.min(1, y / 4.7);
    // Graceful downward tropical arch + slight V-fold across width
    const droop = -Math.pow(t, 1.85) * 1.45;
    const vFold = -Math.abs(fPos.getX(i)) * 0.16;
    fPos.setY(i, y * 0.24 + droop);
    fPos.setZ(i, y * 0.94);
    fPos.setY(i, fPos.getY(i) + vFold);
  }
  frondGeo.computeVertexNormals();

  const frondMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: frondTex ?? undefined,
    alphaTest: 0.36,
    side: THREE.DoubleSide,
    roughness: 0.72,
    metalness: 0.0,
  });

  // Coconut cluster at crown
  const nutGeo = new THREE.SphereGeometry(0.22, 7, 6);
  const nutMat = new THREE.MeshStandardMaterial({ color: 0x5c3a1e, roughness: 0.88 });

  disposables.push(segGeo, trunkMat, frondGeo, frondMat, nutGeo, nutMat);

  const segsPerTree = 7;
  const frondsPerTree = 10;
  const nutsPerTree = 3;

  const segInst = new THREE.InstancedMesh(segGeo, trunkMat, trees.length * segsPerTree);
  segInst.castShadow = true;
  segInst.receiveShadow = true;

  const frondInst = new THREE.InstancedMesh(frondGeo, frondMat, trees.length * frondsPerTree);
  frondInst.castShadow = true;

  const nutInst = new THREE.InstancedMesh(nutGeo, nutMat, trees.length * nutsPerTree);

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const frondTints = [0xe8f5dc, 0xd4ebb8, 0xf2f8d8, 0xc8e4b0];

  let segIdx = 0;
  let frondIdx = 0;
  let nutIdx = 0;

  for (const tr of trees) {
    const curveDir = tr.rotY;
    const curveAmt = 0.065 + tr.tint * 0.075;
    let cx = tr.x;
    let cy = tr.y - 0.25;
    let cz = tr.z;

    for (let s = 0; s < segsPerTree; s++) {
      const t = s / segsPerTree;
      const tilt = t * curveAmt * 4.2;
      const rad = (1.14 - t * 0.44) * tr.scale;
      const segH = 1.12 * tr.scale;

      dummy.position.set(cx, cy, cz);
      dummy.rotation.set(Math.sin(curveDir) * tilt, curveDir, -Math.cos(curveDir) * tilt);
      dummy.scale.set(rad, tr.scale, rad);
      dummy.updateMatrix();
      segInst.setMatrixAt(segIdx++, dummy.matrix);

      cx += Math.cos(curveDir) * Math.sin(tilt) * segH;
      cz += Math.sin(curveDir) * Math.sin(tilt) * segH;
      cy += Math.cos(tilt) * segH;
    }

    // Crown coconuts
    for (let n = 0; n < nutsPerTree; n++) {
      const na = curveDir + (n / nutsPerTree) * Math.PI * 2;
      dummy.position.set(cx + Math.cos(na) * 0.28 * tr.scale, cy - 0.25 * tr.scale, cz + Math.sin(na) * 0.28 * tr.scale);
      dummy.rotation.set(0, na, 0);
      dummy.scale.setScalar(tr.scale);
      dummy.updateMatrix();
      nutInst.setMatrixAt(nutIdx++, dummy.matrix);
    }

    // 10 arching feathered palm fronds in two natural tiers
    for (let f = 0; f < frondsPerTree; f++) {
      const tier = f < 5 ? 0 : 1;
      const ang = tr.rotY + (f / frondsPerTree) * Math.PI * 2 + tier * 0.31;
      const pitch = tier === 0 ? -0.34 : 0.14;
      dummy.position.set(cx, cy - 0.08 * tr.scale, cz);
      dummy.rotation.set(pitch, ang, 0);
      dummy.scale.setScalar(tr.scale * (tier === 0 ? 0.94 : 1.08));
      dummy.updateMatrix();
      frondInst.setMatrixAt(frondIdx, dummy.matrix);
      color.setHex(frondTints[(f + Math.floor(tr.tint * 10)) % frondTints.length]);
      if (tier === 0) color.multiplyScalar(1.08);
      frondInst.setColorAt(frondIdx, color);
      frondIdx++;
    }
  }

  segInst.instanceMatrix.needsUpdate = true;
  frondInst.instanceMatrix.needsUpdate = true;
  if (frondInst.instanceColor) frondInst.instanceColor.needsUpdate = true;
  nutInst.instanceMatrix.needsUpdate = true;
  parent.add(segInst, frondInst, nutInst);
}

// ---------------------------------------------------------------------------
// Instanced Sci-Fi Lunar Crystal Spires & Solar Beacons (Space Hop)
// ---------------------------------------------------------------------------

function buildInstancedLunarPylonsAndSpires(
  parent: THREE.Group,
  trees: TreePlacement[],
  _field: CourseField,
  disposables: { dispose(): void }[],
): void {
  if (trees.length === 0) return;

  const spireGeo = new THREE.ConeGeometry(0.92, 6.2, 6);
  spireGeo.translate(0, 3.1, 0);
  const spireMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.48,
    roughness: 0.2,
    metalness: 0.52,
  });

  const rockGeo = new THREE.DodecahedronGeometry(1.5, 1);
  const rockMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.92,
  });
  disposables.push(spireGeo, spireMat, rockGeo, rockMat);

  const spireInst = new THREE.InstancedMesh(spireGeo, spireMat, trees.length);
  const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, trees.length);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const crystalColors = [0x38bdf8, 0x818cf8, 0xc084fc, 0x22d3ee];

  for (let i = 0; i < trees.length; i++) {
    const tr = trees[i];
    dummy.position.set(tr.x, tr.y - 0.35, tr.z);
    dummy.rotation.set(tr.lean * 2, tr.rotY, tr.lean);
    dummy.scale.set(tr.scale * 0.9, tr.scale * (0.85 + tr.tint * 0.9), tr.scale * 0.9);
    dummy.updateMatrix();
    spireInst.setMatrixAt(i, dummy.matrix);
    color.setHex(crystalColors[i % crystalColors.length]);
    spireInst.setColorAt(i, color);

    dummy.position.set(tr.x + Math.cos(tr.rotY) * 1.1, tr.y - 0.4, tr.z + Math.sin(tr.rotY) * 1.1);
    dummy.rotation.set(tr.tint, tr.rotY, 0);
    dummy.scale.set(tr.scale * 1.1, tr.scale * 0.55, tr.scale * 0.95);
    dummy.updateMatrix();
    rockInst.setMatrixAt(i, dummy.matrix);
  }
  spireInst.instanceMatrix.needsUpdate = true;
  if (spireInst.instanceColor) spireInst.instanceColor.needsUpdate = true;
  rockInst.instanceMatrix.needsUpdate = true;
  parent.add(spireInst, rockInst);
}

// ---------------------------------------------------------------------------
// Dense Rough Grass Tufts, Shoreline Reeds, Leafy Shrubs & Boulders
// ---------------------------------------------------------------------------

function buildCrossedCardGeometry(width: number, height: number): THREE.BufferGeometry {
  // Two intersecting vertical planes (60° cross) merged into a single instanced tuft
  const p1 = new THREE.PlaneGeometry(width, height);
  p1.translate(0, height * 0.5, 0);
  const p2 = new THREE.PlaneGeometry(width, height);
  p2.translate(0, height * 0.5, 0);
  p2.rotateY(Math.PI * 0.5);

  const pos1 = p1.attributes.position as THREE.BufferAttribute;
  const pos2 = p2.attributes.position as THREE.BufferAttribute;
  const uv1 = p1.attributes.uv as THREE.BufferAttribute;
  const uv2 = p2.attributes.uv as THREE.BufferAttribute;
  const idx1 = p1.index!;
  const idx2 = p2.index!;

  const positions = new Float32Array((pos1.count + pos2.count) * 3);
  positions.set(pos1.array as Float32Array, 0);
  positions.set(pos2.array as Float32Array, pos1.count * 3);

  const uvs = new Float32Array((uv1.count + uv2.count) * 2);
  uvs.set(uv1.array as Float32Array, 0);
  uvs.set(uv2.array as Float32Array, uv1.count * 2);

  const indices = new Uint16Array(idx1.count + idx2.count);
  indices.set(idx1.array as Uint16Array, 0);
  for (let i = 0; i < idx2.count; i++) {
    indices[idx1.count + i] = idx2.getX(i) + pos1.count;
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  merged.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  merged.setIndex(new THREE.BufferAttribute(indices, 1));
  merged.computeVertexNormals();

  p1.dispose();
  p2.dispose();
  return merged;
}

function buildInstancedGroundDetails(
  parent: THREE.Group,
  field: CourseField,
  rng: () => number,
  disposables: { dispose(): void }[],
): void {
  const { hole, theme, bounds } = field;
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  // 1. Natural weathered boulders along rough slopes & shorelines
  const boulderGeo = new THREE.DodecahedronGeometry(0.95, 1);
  const boulderMat = new THREE.MeshStandardMaterial({
    color: theme === "space-hop" ? 0x475569 : theme === "candy-land" ? 0xcbd5e1 : 0x7c7a72,
    roughness: 0.92,
  });
  disposables.push(boulderGeo, boulderMat);

  const boulders: [number, number, number, number, number][] = [];
  for (let i = 0; i < 240 && boulders.length < 52; i++) {
    const x = bounds.minX + 12 + rng() * (bounds.maxX - bounds.minX - 24);
    const z = bounds.minZ + 12 + rng() * (bounds.maxZ - bounds.minZ - 24);
    if (field.sampleSurface(x, z) !== "rough") continue;
    const cl = field.closestOnCenterline(x, z);
    if (cl.dist < hole.fairwayWidth * 0.5 + 3.2) continue;
    const y = field.sampleHeight(x, z);
    if (y < field.waterLevel - 0.1) continue;
    boulders.push([x, y, z, 0.55 + rng() * 1.15, rng() * Math.PI * 2]);
  }
  if (boulders.length > 0) {
    const bInst = new THREE.InstancedMesh(boulderGeo, boulderMat, boulders.length);
    bInst.castShadow = true;
    bInst.receiveShadow = true;
    for (let i = 0; i < boulders.length; i++) {
      const [x, y, z, sc, rot] = boulders[i];
      dummy.position.set(x, y - 0.25 * sc, z);
      dummy.rotation.set(rot * 0.3, rot, rot * 0.2);
      dummy.scale.set(sc * 1.25, sc * 0.72, sc);
      dummy.updateMatrix();
      bInst.setMatrixAt(i, dummy.matrix);
    }
    bInst.instanceMatrix.needsUpdate = true;
    parent.add(bInst);
  }

  // 2. Dense 3D Alpha-Cutout Rough Grass Tufts (1,600+ framing tee box, rough edges & hillsides!)
  const tuftVariant =
    theme === "space-hop" ? "lunar" : theme === "candy-land" ? "pastel" : "grass";
  const tuftTex = getRoughGrassTuftTexture(tuftVariant);
  const tuftGeo = buildCrossedCardGeometry(0.95, 0.72);
  const tuftMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tuftTex ?? undefined,
    alphaTest: 0.38,
    side: THREE.DoubleSide,
    roughness: 0.90,
  });
  disposables.push(tuftGeo, tuftMat);

  const tufts: [number, number, number, number, number][] = [];
  const [teeX, teeZ] = hole.teePos;

  // Extra dense foreground rough grass right around the tee box edges
  for (let i = 0; i < 620 && tufts.length < 240; i++) {
    const side = rng() < 0.5 ? -1 : 1;
    const localForward = -4 + rng() * 24;
    const localSide = side * (3.6 + rng() * 14.5);
    const cosH = Math.cos(field.teeHeading);
    const sinH = Math.sin(field.teeHeading);
    const x = teeX + sinH * localForward + cosH * localSide;
    const z = teeZ - cosH * localForward + sinH * localSide;
    const surf = field.sampleSurface(x, z);
    if (surf !== "rough") continue;
    const y = field.sampleHeight(x, z);
    if (y < field.waterLevel + 0.25) continue;
    tufts.push([x, y, z, 0.68 + rng() * 0.68, rng()]);
  }

  // Rough grass framing the entire hole along fairway edges & hillsides
  for (let i = 0; i < 3600 && tufts.length < 1550; i++) {
    const s = field.samples[Math.floor(rng() * field.samples.length)];
    const side = rng() < 0.5 ? -1 : 1;
    const offset = hole.fairwayWidth * 0.5 + 0.8 + Math.pow(rng(), 1.35) * 26;
    const x = s.x + -s.tz * offset * side + (rng() - 0.5) * 5;
    const z = s.z + s.tx * offset * side + (rng() - 0.5) * 5;
    if (field.sampleSurface(x, z) !== "rough") continue;
    const y = field.sampleHeight(x, z);
    if (y < field.waterLevel + 0.25) continue;
    tufts.push([x, y, z, 0.72 + rng() * 0.95, rng()]);
  }

  if (hole.skyIslands) {
    // The rendered plateau ends at the last complete grid triangle.
    // Keep crossed grass cards inside it without changing later RNG draws.
    let kept = 0;
    for (const tuft of tufts) {
      const [x,,z] = tuft;
      let supported = true;
      for (let i=0; i<8; i++) {
        const a = i*Math.PI/4;
        if (field.sampleHeight(x+3.5*Math.cos(a), z+3.5*Math.sin(a)) < 48) {
          supported = false;
          break;
        }
      }
      if (supported) tufts[kept++] = tuft;
    }
    tufts.length = kept;
  }

  if (tufts.length > 0) {
    const tuftInst = new THREE.InstancedMesh(tuftGeo, tuftMat, tufts.length);
    const tuftTints =
      theme === "space-hop"
        ? [0xb8f0ff, 0x93d8ff, 0xd8c8ff]
        : [0xe6f2d8, 0xd2e6be, 0xf2f0cf, 0xc4dca8];
    for (let i = 0; i < tufts.length; i++) {
      const [x, y, z, sc, tint] = tufts[i];
      dummy.position.set(x, y - 0.06, z);
      dummy.rotation.set(0, tint * Math.PI * 2, 0);
      dummy.scale.set(sc * 1.15, sc, sc * 1.15);
      dummy.updateMatrix();
      tuftInst.setMatrixAt(i, dummy.matrix);
      color.setHex(tuftTints[Math.floor(tint * tuftTints.length) % tuftTints.length]);
      tuftInst.setColorAt(i, color);
    }
    tuftInst.instanceMatrix.needsUpdate = true;
    if (tuftInst.instanceColor) tuftInst.instanceColor.needsUpdate = true;
    parent.add(tuftInst);
  }

  // 3. Tall Shoreline Reeds & Leafy Bank Bushes around Water Hazards
  if (theme !== "space-hop" && (hole.waterHazards.length > 0 || hole.coastal)) {
    const reedTex = getRoughGrassTuftTexture("reeds");
    const reedGeo = buildCrossedCardGeometry(1.35, 1.45);
    const reedMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: reedTex ?? undefined,
      alphaTest: 0.36,
      side: THREE.DoubleSide,
      roughness: 0.88,
    });
    disposables.push(reedGeo, reedMat);

    const reeds: [number, number, number, number, number][] = [];
    // Sample densely around each pond/stream/bay shoreline
    for (const wh of hole.waterHazards) {
      const perHazard = 95;
      for (let i = 0; i < perHazard; i++) {
        const ang = (i / perHazard) * Math.PI * 2 + (rng() - 0.5) * 0.14;
        const radScale = 0.96 + rng() * 0.24;
        const rx = wh.rx * radScale;
        const rz = wh.rz * radScale;
        const rot = wh.rot ?? 0;
        const lx = Math.cos(ang) * rx;
        const lz = Math.sin(ang) * rz;
        const x = wh.x + lx * Math.cos(rot) - lz * Math.sin(rot);
        const z = wh.z + lx * Math.sin(rot) + lz * Math.cos(rot);
        const y = field.sampleHeight(x, z);
        if (y < field.waterLevel - 0.35 || y > field.waterLevel + 1.35) continue;
        // Don't block tee box or green
        if (Math.hypot(x - teeX, z - teeZ) < 5.5) continue;
        if (field.greenNormDist(x, z) < 1.1) continue;
        reeds.push([x, Math.max(y, field.waterLevel - 0.12), z, 0.78 + rng() * 0.72, rng()]);
      }
    }

    if (reeds.length > 0) {
      const reedInst = new THREE.InstancedMesh(reedGeo, reedMat, reeds.length);
      for (let i = 0; i < reeds.length; i++) {
        const [x, y, z, sc, tint] = reeds[i];
        dummy.position.set(x, y - 0.08, z);
        dummy.rotation.set(0, tint * Math.PI * 2, 0);
        dummy.scale.set(sc * 1.1, sc, sc * 1.1);
        dummy.updateMatrix();
        reedInst.setMatrixAt(i, dummy.matrix);
        color.setHex(tint > 0.5 ? 0xe4eed2 : 0xcce0b8);
        reedInst.setColorAt(i, color);
      }
      reedInst.instanceMatrix.needsUpdate = true;
      if (reedInst.instanceColor) reedInst.instanceColor.needsUpdate = true;
      parent.add(reedInst);
    }

    // Lush leafy botanical shoreline shrubs framing the far banks
    const shrubTex = getBotanicalLeafClusterTexture(leafVariantForTheme(theme));
    const shrubGeo = buildCrossedCardGeometry(2.6, 2.0);
    const shrubMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: shrubTex ?? undefined,
      alphaTest: 0.42,
      side: THREE.DoubleSide,
      roughness: 0.86,
    });
    disposables.push(shrubGeo, shrubMat);

    const shrubs: [number, number, number, number, number][] = [];
    for (const wh of hole.waterHazards) {
      for (let i = 0; i < 24; i++) {
        const ang = (i / 24) * Math.PI * 2 + rng() * 0.25;
        const radScale = 1.08 + rng() * 0.22;
        const rot = wh.rot ?? 0;
        const lx = Math.cos(ang) * wh.rx * radScale;
        const lz = Math.sin(ang) * wh.rz * radScale;
        const x = wh.x + lx * Math.cos(rot) - lz * Math.sin(rot);
        const z = wh.z + lx * Math.sin(rot) + lz * Math.cos(rot);
        if (field.sampleSurface(x, z) !== "rough") continue;
        const y = field.sampleHeight(x, z);
        if (y < field.waterLevel + 0.1 || y > field.waterLevel + 2.5) continue;
        if (Math.hypot(x - teeX, z - teeZ) < 9) continue;
        shrubs.push([x, y, z, 0.72 + rng() * 0.65, rng()]);
      }
    }
    if (shrubs.length > 0) {
      const shrubInst = new THREE.InstancedMesh(shrubGeo, shrubMat, shrubs.length);
      shrubInst.castShadow = true;
      shrubInst.receiveShadow = true;
      for (let i = 0; i < shrubs.length; i++) {
        const [x, y, z, sc, tint] = shrubs[i];
        dummy.position.set(x, y - 0.18, z);
        dummy.rotation.set(0, tint * Math.PI * 2, 0);
        dummy.scale.set(sc * 1.15, sc * 0.9, sc * 1.15);
        dummy.updateMatrix();
        shrubInst.setMatrixAt(i, dummy.matrix);
        color.setHex(tint > 0.5 ? 0xd8e8c8 : 0xc4dab4);
        shrubInst.setColorAt(i, color);
      }
      shrubInst.instanceMatrix.needsUpdate = true;
      if (shrubInst.instanceColor) shrubInst.instanceColor.needsUpdate = true;
      parent.add(shrubInst);
    }
  }
}

// ---------------------------------------------------------------------------
// Signature Distant Landmarks (Framing the Horizon like PGA Tour / Everybody's Golf)
// ---------------------------------------------------------------------------

export function _legacyBuildSignatureLandmark(
  parent: THREE.Group,
  field: CourseField,
  kind: SignatureLandmarkKind,
  disposables: { dispose(): void }[],
  updaters: ((t: number) => void)[],
): void {
  const gx = field.hole.greenPos[0];
  const gz = field.hole.greenPos[1];
  const side = field.hole.holeNumber % 2 === 0 ? 1 : -1;

  if (kind === "castle") {
    // Distant fairy-tale castle spires perched on the hill behind the green
    const g = new THREE.Group();
    const lx = gx + side * 34;
    const lz = gz - 56;
    const ly = Math.max(field.sampleHeight(lx, lz), field.hole.greenElevation + 4);
    g.position.set(lx, ly - 1, lz);

    const wallMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.72 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x3b82f6, roughness: 0.42, metalness: 0.25 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.75, roughness: 0.22 });
    disposables.push(wallMat, roofMat, goldMat);

    const keepGeo = new THREE.BoxGeometry(12, 11, 10);
    const keep = new THREE.Mesh(keepGeo, wallMat);
    keep.position.y = 5.5;
    keep.castShadow = true;
    g.add(keep);
    disposables.push(keepGeo);

    const towerGeo = new THREE.CylinderGeometry(2.1, 2.4, 16, 12);
    const spireGeo = new THREE.ConeGeometry(2.7, 7.5, 12);
    disposables.push(towerGeo, spireGeo);

    const towers: [number, number, number][] = [
      [-6, -4.5, 1.0],
      [6, -4.5, 1.0],
      [-6, 4.5, 0.92],
      [6, 4.5, 0.92],
      [0, 0, 1.38],
    ];
    for (const [tx, tz, sc] of towers) {
      const tMesh = new THREE.Mesh(towerGeo, wallMat);
      tMesh.position.set(tx, 8 * sc, tz);
      tMesh.scale.set(sc * 0.85, sc, sc * 0.85);
      tMesh.castShadow = true;
      const sMesh = new THREE.Mesh(spireGeo, roofMat);
      sMesh.position.set(tx, 16 * sc + 3.5 * sc, tz);
      sMesh.scale.setScalar(sc * 0.9);
      g.add(tMesh, sMesh);
    }
    parent.add(g);
  } else if (kind === "windmill") {
    const g = new THREE.Group();
    const lx = gx + side * 28;
    const lz = gz - 36;
    const ly = field.sampleHeight(lx, lz);
    g.position.set(lx, ly - 0.5, lz);
    g.rotation.y = -side * 0.45;

    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xd6d3d1, roughness: 0.85 });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x7c4a26, roughness: 0.78 });
    const sailMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.65, side: THREE.DoubleSide });
    const bodyGeo = new THREE.CylinderGeometry(2.2, 3.6, 13, 12);
    const capGeo = new THREE.ConeGeometry(2.8, 3.2, 12);
    const bladeGeo = new THREE.BoxGeometry(1.1, 7.2, 0.14);
    disposables.push(stoneMat, woodMat, sailMat, bodyGeo, capGeo, bladeGeo);

    const body = new THREE.Mesh(bodyGeo, stoneMat);
    body.position.y = 6.5;
    body.castShadow = true;
    const cap = new THREE.Mesh(capGeo, woodMat);
    cap.position.y = 14.5;
    const rotor = new THREE.Group();
    rotor.position.set(0, 11.2, 2.5);
    for (let i = 0; i < 4; i++) {
      const b = new THREE.Mesh(bladeGeo, sailMat);
      b.rotation.z = (i * Math.PI) / 2;
      b.position.set(Math.sin((i * Math.PI) / 2) * 3.6, Math.cos((i * Math.PI) / 2) * 3.6, 0);
      rotor.add(b);
    }
    g.add(body, cap, rotor);
    parent.add(g);
    updaters.push((t) => {
      rotor.rotation.z = t * 0.55;
    });
  } else if (kind === "volcano" || kind === "waterfall") {
    // Dramatic multi-layered smoking Jurassic volcano peak on the far horizon
    const g = new THREE.Group();
    const lx = gx + side * 42;
    const lz = gz - 78;
    g.position.set(lx, field.hole.greenElevation - 2, lz);

    const rockMat = new THREE.MeshStandardMaterial({ color: 0x3b3532, roughness: 0.94 });
    const lavaMat = new THREE.MeshStandardMaterial({
      color: 0xff5500,
      emissive: 0xff4500,
      emissiveIntensity: 1.8,
      roughness: 0.35,
    });
    const peakGeo = new THREE.CylinderGeometry(8.5, 38, 44, 18, 4);
    // Displace volcano flanks for organic craggy ridges
    const vp = peakGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < vp.count; i++) {
      const vx = vp.getX(i);
      const vy = vp.getY(i);
      const vz = vp.getZ(i);
      const ang = Math.atan2(vz, vx);
      const ridge = 1 + 0.12 * Math.sin(ang * 5) + 0.07 * Math.cos(ang * 9 + vy * 0.15);
      vp.setXYZ(i, vx * ridge, vy, vz * ridge);
    }
    peakGeo.computeVertexNormals();
    const calderaGeo = new THREE.CircleGeometry(8.0, 16);
    calderaGeo.rotateX(-Math.PI / 2);
    const puffGeo = new THREE.IcosahedronGeometry(4.2, 1);
    const puffMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      transparent: true,
      opacity: 0.42,
      roughness: 1.0,
    });
    disposables.push(rockMat, lavaMat, peakGeo, calderaGeo, puffGeo, puffMat);

    const peak = new THREE.Mesh(peakGeo, rockMat);
    peak.position.y = 21;
    const caldera = new THREE.Mesh(calderaGeo, lavaMat);
    caldera.position.y = 42.6;
    g.add(peak, caldera);

    const puffs: THREE.Mesh[] = [];
    for (let i = 0; i < 6; i++) {
      const p = new THREE.Mesh(puffGeo, puffMat);
      p.position.set((i - 2.5) * 1.6, 45 + i * 4.5, (i % 2) * 1.8);
      g.add(p);
      puffs.push(p);
    }
    parent.add(g);
    updaters.push((t) => {
      for (let i = 0; i < puffs.length; i++) {
        const phase = (t * 0.16 + i / puffs.length) % 1;
        puffs[i].position.y = 44 + phase * 24;
        puffs[i].position.x = Math.sin(t * 0.5 + i) * 3.5 + phase * 10;
        puffs[i].scale.setScalar(0.85 + phase * 1.9);
      }
    });
  } else if (kind === "galleon") {
    // Detailed multi-mast wooden Pirate Galleon moored in the turquoise coastal bay!
    const g = new THREE.Group();
    const lx = gx + side * 48;
    const lz = gz - 28;
    g.position.set(lx, field.waterLevel + 0.2, lz);
    g.rotation.y = side > 0 ? -0.65 : 0.65;

    const hullMat = new THREE.MeshStandardMaterial({ color: 0x5c361d, roughness: 0.84 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.5, metalness: 0.35 });
    const sailMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.65, side: THREE.DoubleSide });

    const hullGeo = new THREE.BoxGeometry(6.5, 4.2, 18.5);
    const sternGeo = new THREE.BoxGeometry(6.8, 3.4, 5.4);
    const mastGeo = new THREE.CylinderGeometry(0.22, 0.34, 17, 10);
    const sailGeo = new THREE.PlaneGeometry(7.2, 5.6, 6, 4);
    // Billow sails gently forward
    const sp = sailGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < sp.count; i++) {
      const sy = sp.getY(i);
      const sx = sp.getX(i);
      sp.setZ(i, Math.cos((sy / 5.6) * Math.PI) * Math.cos((sx / 7.2) * Math.PI) * 1.15);
    }
    sailGeo.computeVertexNormals();
    disposables.push(hullMat, trimMat, sailMat, hullGeo, sternGeo, mastGeo, sailGeo);

    const hull = new THREE.Mesh(hullGeo, hullMat);
    hull.position.y = 1.6;
    hull.castShadow = true;
    const stern = new THREE.Mesh(sternGeo, hullMat);
    stern.position.set(0, 4.6, 6.2);
    const trim = new THREE.Mesh(new THREE.BoxGeometry(6.7, 0.45, 18.7), trimMat);
    trim.position.y = 3.6;
    disposables.push(trim.geometry);
    g.add(hull, stern, trim);

    for (const mz of [-4.5, 1.5, 6.2]) {
      const mast = new THREE.Mesh(mastGeo, hullMat);
      mast.position.set(0, 10.5, mz);
      const sail = new THREE.Mesh(sailGeo, sailMat);
      sail.position.set(0, 11.2, mz - 0.5);
      const sailTop = new THREE.Mesh(sailGeo, sailMat);
      sailTop.scale.setScalar(0.68);
      sailTop.position.set(0, 16.2, mz - 0.4);
      g.add(mast, sail, sailTop);
    }
    parent.add(g);
    updaters.push((t) => {
      g.rotation.z = Math.sin(t * 0.9) * 0.04;
      g.position.y = field.waterLevel + 0.2 + Math.sin(t * 1.2) * 0.22;
    });
  } else if (kind === "lighthouse") {
    const g = new THREE.Group();
    const lx = gx + side * 38;
    const lz = gz - 46;
    const ly = Math.max(field.sampleHeight(lx, lz), field.waterLevel + 1.5);
    g.position.set(lx, ly - 0.5, lz);

    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.65 });
    const redMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.55 });
    const lanternMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xfacc15,
      emissiveIntensity: 2.2,
    });
    const baseGeo = new THREE.CylinderGeometry(2.0, 3.2, 16, 14);
    const bandGeo = new THREE.CylinderGeometry(2.45, 2.75, 3.8, 14);
    const lanternGeo = new THREE.CylinderGeometry(1.4, 1.4, 2.6, 12);
    const capGeo = new THREE.ConeGeometry(2.2, 2.4, 12);
    disposables.push(whiteMat, redMat, lanternMat, baseGeo, bandGeo, lanternGeo, capGeo);

    const base = new THREE.Mesh(baseGeo, whiteMat);
    base.position.y = 8;
    const band = new THREE.Mesh(bandGeo, redMat);
    band.position.y = 9;
    const lantern = new THREE.Mesh(lanternGeo, lanternMat);
    lantern.position.y = 17.2;
    const cap = new THREE.Mesh(capGeo, redMat);
    cap.position.y = 19.6;
    g.add(base, band, lantern, cap);
    parent.add(g);
  } else if (kind === "saturn-dome") {
    // Giant ringed Saturn rising above the lunar horizon + sleek sci-fi glass dome clubhouse
    const planetG = new THREE.Group();
    planetG.position.set(gx + side * 65, 58, gz - 140);
    planetG.rotation.z = 0.34;
    const pGeo = new THREE.SphereGeometry(22, 28, 22);
    const pMat = new THREE.MeshStandardMaterial({
      color: 0xe2b887,
      emissive: 0x432b17,
      emissiveIntensity: 0.35,
      roughness: 0.75,
    });
    const rGeo = new THREE.RingGeometry(27, 44, 48);
    rGeo.rotateX(Math.PI * 0.44);
    const rMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      emissive: 0x64748b,
      emissiveIntensity: 0.25,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.72,
    });
    disposables.push(pGeo, pMat, rGeo, rMat);
    planetG.add(new THREE.Mesh(pGeo, pMat), new THREE.Mesh(rGeo, rMat));
    parent.add(planetG);

    // Glass-dome lunar clubhouse near green
    const domeG = new THREE.Group();
    const dx = gx - side * 34;
    const dz = gz - 32;
    const dy = field.sampleHeight(dx, dz);
    domeG.position.set(dx, dy, dz);
    const dGeo = new THREE.SphereGeometry(7.5, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.5);
    const dMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.35,
      roughness: 0.15,
      metalness: 0.6,
      transparent: true,
      opacity: 0.78,
    });
    const ringGeo = new THREE.TorusGeometry(7.5, 0.45, 10, 28);
    ringGeo.rotateX(Math.PI / 2);
    const ringMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.8, roughness: 0.2 });
    disposables.push(dGeo, dMat, ringGeo, ringMat);
    domeG.add(new THREE.Mesh(dGeo, dMat), new THREE.Mesh(ringGeo, ringMat));
    parent.add(domeG);
  } else if (kind === "cream-peaks") {
    // Swirled whipped-cream & berry alpine mountain range framing the Candy Land horizon
    const range = new THREE.Group();
    const creamMat = new THREE.MeshStandardMaterial({ color: 0xe6d2dc, roughness: 0.94 });
    const berryMat = new THREE.MeshStandardMaterial({ color: 0xd975a6, roughness: 0.88 });
    const mtnGeo = new THREE.SphereGeometry(32, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.52);
    const mp = mtnGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < mp.count; i++) {
      const vx = mp.getX(i);
      const vy = mp.getY(i);
      const vz = mp.getZ(i);
      const ang = Math.atan2(vz, vx) + vy * 0.04; // soft alpine swirl!
      const r = Math.hypot(vx, vz) * (1 + 0.1 * Math.sin(ang * 5));
      mp.setXYZ(i, Math.cos(ang) * r, vy, Math.sin(ang) * r);
    }
    mtnGeo.computeVertexNormals();
    const capGeo = new THREE.SphereGeometry(14, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.45);
    disposables.push(creamMat, berryMat, mtnGeo, capGeo);

    const peaks: [number, number, number][] = [
      [gx - 58, gz - 88, 1.15],
      [gx - 12, gz - 102, 1.38],
      [gx + 46, gz - 92, 1.05],
    ];
    for (const [px, pz, sc] of peaks) {
      const m = new THREE.Mesh(mtnGeo, creamMat);
      m.position.set(px, field.hole.greenElevation - 4, pz);
      m.scale.set(sc * 1.15, sc * 1.35, sc * 1.15);
      
      const cap = new THREE.Mesh(capGeo, berryMat);
      cap.position.set(px, field.hole.greenElevation + 27 * sc, pz);
      cap.scale.setScalar(sc * 0.9);
      range.add(m, cap);
    }
    parent.add(range);
  }
}

// ---------------------------------------------------------------------------
// Ambient Floating Particles (Fireflies, Starfield, Soft Petals)
// ---------------------------------------------------------------------------

/**
 * Where the open sea lies seen from a hole, if it has one: off the side the layout puts the cliff
 * on, all round an island, or out past a bay. (The far ridges stand everywhere else.)
 */
function seaArc(field: CourseField): { dir: number; span: number } | undefined {
  const t = field.layout.terrain;
  const fwdX = Math.sin(field.teeHeading);
  const fwdZ = -Math.cos(field.teeHeading);
  // (the right of the line of play is (cos h, sin h))
  if (t === "coastal-right") return { dir: Math.atan2(Math.sin(field.teeHeading), Math.cos(field.teeHeading)), span: 2.2 };
  if (t === "coastal-left") return { dir: Math.atan2(-Math.sin(field.teeHeading), -Math.cos(field.teeHeading)), span: 2.2 };
  if (t === "island-atoll") return { dir: 0, span: Math.PI * 2 };
  const bays = field.hole.waterHazards.filter((w) => w.kind === "bay");
  if (bays.length === 0) return field.hole.coastal ? { dir: 0, span: Math.PI * 2 } : undefined;
  const mid = field.samples[Math.floor(field.samples.length / 2)];
  let bx = 0;
  let bz = 0;
  for (const w of bays) {
    bx += w.x - mid.x;
    bz += w.z - mid.z;
  }
  if (Math.hypot(bx, bz) < 1) return { dir: Math.atan2(fwdZ, fwdX), span: 1.6 };
  return { dir: Math.atan2(bz, bx), span: 1.8 };
}

let softDot: THREE.DataTexture | null = null;
/** A round dot that fades out toward its rim (for points of light). */
function softDotTexture(): THREE.DataTexture {
  if (softDot) return softDot;
  const n = 32;
  const data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const d = Math.hypot(x + 0.5 - n / 2, y + 0.5 - n / 2) / (n / 2);
      const a = Math.max(0, 1 - d);
      const i = (y * n + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 255;
      data[i + 3] = Math.round(255 * Math.min(1, a * a * 2.2));
    }
  }
  softDot = new THREE.DataTexture(data, n, n);
  softDot.magFilter = THREE.LinearFilter;
  softDot.minFilter = THREE.LinearFilter;
  softDot.needsUpdate = true;
  return softDot;
}

function buildAmbientParticles(
  parent: THREE.Group,
  field: CourseField,
  theme: CourseThemeId,
  rng: () => number,
  disposables: { dispose(): void }[],
  updaters: ((t: number) => void)[],
): void {
  const count = theme === "space-hop" ? 260 : 75;
  const positions = new Float32Array(count * 3);
  const { bounds } = field;
  for (let i = 0; i < count; i++) {
    if (theme === "space-hop") {
      const ang = rng() * Math.PI * 2;
      const elev = 0.12 + rng() * 1.25;
      const rad = 180 + rng() * 120;
      positions[i * 3] = Math.cos(ang) * Math.cos(elev) * rad;
      positions[i * 3 + 1] = Math.sin(elev) * rad;
      positions[i * 3 + 2] = field.hole.greenPos[1] * 0.5 + Math.sin(ang) * Math.cos(elev) * rad;
    } else {
      const x = bounds.minX + 20 + rng() * (bounds.maxX - bounds.minX - 40);
      const z = bounds.minZ + 20 + rng() * (bounds.maxZ - bounds.minZ - 35);
      positions[i * 3] = x;
      positions[i * 3 + 1] = field.sampleHeight(x, z) + 1.4 + rng() * 6.5;
      positions[i * 3 + 2] = z;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  // (a star or a firefly is a soft round point of light, not a square)
  const mat = new THREE.PointsMaterial({
    color: theme === "space-hop" ? 0xe0f2fe : theme === "candy-land" ? 0xf9a8d4 : 0xfef08a,
    size: theme === "space-hop" ? 2.0 : 0.6,
    map: softDotTexture(),
    transparent: true,
    depthWrite: false,
    opacity: theme === "space-hop" ? 0.95 : 0.85,
  });
  disposables.push(geo, mat);
  const pts = new THREE.Points(geo, mat);
  parent.add(pts);

  if (theme !== "space-hop") {
    updaters.push((t) => {
      pts.position.y = Math.sin(t * 1.1) * 0.45;
      pts.position.x = Math.cos(t * 0.65) * 0.55;
    });
  }
}

// ---------------------------------------------------------------------------
// Sculpted Interactive Fantasy Course Features (Organic, Detailed, Zero Primitives)
// ---------------------------------------------------------------------------

function buildCourseFeature(
  spec: CourseFeatureSpec,
  field: CourseField,
  disposables: { dispose(): void }[],
): BuiltCourseFeature {
  const groundY = field.sampleHeight(spec.x, spec.z);
  const wy = groundY + (spec.yOffset ?? 0);
  const g = new THREE.Group();
  g.position.set(spec.x, wy, spec.z);
  if (spec.rot) g.rotation.y = spec.rot;

  const radius = spec.radius ?? 2.6;
  let updateFn: (t: number) => void = () => {};

  if (isGiantGardenFeature(spec.kind)) {
    updateFn = buildGiantGardenFeature(spec.kind, g, radius, disposables);
  } else if (spec.kind === "mushroom") {
    // Organic LatheGeometry ribbed fairy mushroom with glowing gills
    const stalkPts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.72, 0.0),
      new THREE.Vector2(0.55, 0.7),
      new THREE.Vector2(0.46, 1.55),
      new THREE.Vector2(0.62, 2.0),
    ];
    const capPts = [
      new THREE.Vector2(0.0, 2.95),
      new THREE.Vector2(1.15, 2.82),
      new THREE.Vector2(2.05, 2.38),
      new THREE.Vector2(radius, 1.85),
      new THREE.Vector2(radius * 0.88, 1.72),
      new THREE.Vector2(0.55, 1.88),
    ];
    const stalkGeo = new THREE.LatheGeometry(stalkPts, 16);
    const capGeo = new THREE.LatheGeometry(capPts, 22);
    const stalkMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.7 });
    const capColor = spec.color ? new THREE.Color(spec.color) : new THREE.Color(0xef4444);
    const capMat = new THREE.MeshStandardMaterial({
      color: capColor,
      emissive: capColor,
      emissiveIntensity: 0.14,
      roughness: 0.38,
    });
    const spotGeo = new THREE.SphereGeometry(0.24, 10, 8);
    const spotMat = new THREE.MeshStandardMaterial({ color: 0xfffbeb, roughness: 0.5 });
    disposables.push(stalkGeo, capGeo, stalkMat, capMat, spotGeo, spotMat);

    const stalk = new THREE.Mesh(stalkGeo, stalkMat);
    stalk.castShadow = true;
    const cap = new THREE.Mesh(capGeo, capMat);
    cap.castShadow = true;
    cap.receiveShadow = true;
    g.add(stalk, cap);

    for (let i = 0; i < 7; i++) {
      const ang = (i / 7) * Math.PI * 2;
      const r = radius * (i % 2 === 0 ? 0.55 : 0.78);
      const spot = new THREE.Mesh(spotGeo, spotMat);
      spot.position.set(Math.cos(ang) * r, i % 2 === 0 ? 2.66 : 2.32, Math.sin(ang) * r);
      spot.scale.set(1.15, 0.42, 1.15);
      g.add(spot);
    }
    updateFn = (t) => {
      g.scale.y = 1 + Math.sin(t * 2.4 + spec.x) * 0.03;
    };
  } else if (spec.kind === "rainbow") {
    // Shimmering multi-band rainbow arch boost zone
    const bands = [0xef4444, 0xf97316, 0xfacc15, 0x22c55e, 0x38bdf8, 0xa855f7];
    const w = spec.width ?? 6.5;
    for (let i = 0; i < bands.length; i++) {
      const r = w * 0.55 + i * 0.24;
      const geo = new THREE.TorusGeometry(r, 0.14, 8, 28, Math.PI);
      const mat = new THREE.MeshStandardMaterial({
        color: bands[i],
        emissive: bands[i],
        emissiveIntensity: 0.48,
        roughness: 0.25,
        transparent: true,
        opacity: 0.88,
      });
      disposables.push(geo, mat);
      const arc = new THREE.Mesh(geo, mat);
      arc.position.y = 0.1;
      g.add(arc);
    }
  } else if (spec.kind === "treasure") {
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.72 });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xca8a04,
      emissiveIntensity: 0.3,
      metalness: 0.8,
      roughness: 0.22,
    });
    const baseGeo = new THREE.BoxGeometry(2.1, 1.15, 1.4);
    const lidGeo = new THREE.CylinderGeometry(0.7, 0.7, 2.1, 12, 1, false, 0, Math.PI);
    lidGeo.rotateZ(Math.PI / 2);
    const bandGeo = new THREE.BoxGeometry(2.18, 0.18, 1.48);
    disposables.push(woodMat, goldMat, baseGeo, lidGeo, bandGeo);
    const base = new THREE.Mesh(baseGeo, woodMat);
    base.position.y = 0.58;
    base.castShadow = true;
    const lid = new THREE.Mesh(lidGeo, woodMat);
    lid.position.y = 1.15;
    lid.castShadow = true;
    const band = new THREE.Mesh(bandGeo, goldMat);
    band.position.y = 1.12;
    g.add(base, lid, band);
  } else if (spec.kind === "dino-grazer" || spec.kind === "dino-tall") {
    // Sculpted organic multi-segment dinosaur (curved torso, tapered neck, sculpted head & tail — ZERO boxes!)
    const isTall = spec.kind === "dino-tall";
    const bodyColor = isTall ? 0x3b8254 : 0x5d8a42;
    const accentColor = isTall ? 0x86efac : 0xd97706;
    const skinMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.68 });
    const accentMat = new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.55 });
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.2 });

    const bodyGeo = new THREE.SphereGeometry(isTall ? 2.1 : 1.75, 16, 12);
    const legGeo = new THREE.CylinderGeometry(0.38, 0.48, isTall ? 3.2 : 1.7, 10);
    const neckCurve = new THREE.CatmullRomCurve3(
      isTall
        ? [
            new THREE.Vector3(0, 3.3, -1.2),
            new THREE.Vector3(0, 6.2, -2.1),
            new THREE.Vector3(0, 9.0, -2.6),
          ]
        : [
            new THREE.Vector3(0, 2.0, -1.4),
            new THREE.Vector3(0, 2.2, -2.3),
          ],
    );
    const neckGeo = new THREE.TubeGeometry(neckCurve, 12, isTall ? 0.55 : 0.65, 10, false);
    const tailCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, isTall ? 2.8 : 1.8, 1.5),
      new THREE.Vector3(0.2, isTall ? 2.1 : 1.4, 3.4),
      new THREE.Vector3(0.5, isTall ? 1.2 : 0.85, 5.2),
    ]);
    const tailGeo = new THREE.TubeGeometry(tailCurve, 10, 0.36, 8, false);
    const headGeo = new THREE.SphereGeometry(isTall ? 0.85 : 0.92, 14, 10);
    disposables.push(skinMat, accentMat, eyeMat, bodyGeo, legGeo, neckGeo, tailGeo, headGeo);

    const body = new THREE.Mesh(bodyGeo, skinMat);
    body.scale.set(0.88, 0.78, 1.38);
    body.position.y = isTall ? 3.2 : 1.95;
    body.castShadow = true;
    g.add(body);

    const legCoords: [number, number][] = [
      [-0.85, -1.0],
      [0.85, -1.0],
      [-0.85, 1.0],
      [0.85, 1.0],
    ];
    for (const [lx, lz] of legCoords) {
      const leg = new THREE.Mesh(legGeo, skinMat);
      leg.position.set(lx, isTall ? 1.6 : 0.85, lz);
      leg.castShadow = true;
      g.add(leg);
    }

    const neck = new THREE.Mesh(neckGeo, skinMat);
    neck.castShadow = true;
    const tail = new THREE.Mesh(tailGeo, skinMat);
    const head = new THREE.Mesh(headGeo, skinMat);
    head.scale.set(0.82, 0.75, 1.3);
    head.position.set(0, isTall ? 9.2 : 2.25, isTall ? -3.1 : -2.85);
    head.castShadow = true;
    g.add(neck, tail, head);

    if (!isTall) {
      // Sculpted Triceratops crest frill + twin curved horns
      const frillGeo = new THREE.CylinderGeometry(1.3, 1.15, 0.25, 14, 1, false, 0, Math.PI * 1.25);
      frillGeo.rotateX(Math.PI * 0.35);
      const hornGeo = new THREE.ConeGeometry(0.14, 0.95, 8);
      hornGeo.rotateX(-Math.PI * 0.42);
      disposables.push(frillGeo, hornGeo);
      const frill = new THREE.Mesh(frillGeo, accentMat);
      frill.position.set(0, 2.7, -2.25);
      g.add(frill);
      for (const hx of [-0.42, 0.42]) {
        const horn = new THREE.Mesh(hornGeo, new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.4 }));
        horn.position.set(hx, 2.65, -3.25);
        g.add(horn);
      }
    }

    updateFn = (t) => {
      head.rotation.x = Math.sin(t * 1.5 + spec.x) * 0.12;
      tail.rotation.y = Math.sin(t * 1.8 + spec.z) * 0.08;
    };
  } else if (spec.kind === "dino-egg") {
    // Mossy nest with 3 glowing speckled organic dino eggs
    const nestGeo = new THREE.TorusGeometry(1.45, 0.42, 8, 20);
    nestGeo.rotateX(Math.PI / 2);
    const nestMat = new THREE.MeshStandardMaterial({ color: 0x6b4f2c, roughness: 0.95 });
    const eggPts = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.55, 0.15),
      new THREE.Vector2(0.68, 0.65),
      new THREE.Vector2(0.52, 1.28),
      new THREE.Vector2(0.22, 1.65),
      new THREE.Vector2(0, 1.76),
    ];
    const eggGeo = new THREE.LatheGeometry(eggPts, 16);
    const eggMat = new THREE.MeshStandardMaterial({
      color: 0xfef9c3,
      emissive: 0x4ade80,
      emissiveIntensity: 0.32,
      roughness: 0.42,
    });
    disposables.push(nestGeo, nestMat, eggGeo, eggMat);
    const nest = new THREE.Mesh(nestGeo, nestMat);
    nest.position.y = 0.28;
    g.add(nest);
    for (const [ex, ez, rz] of [[-0.5, 0.2, 0.12], [0.52, 0.15, -0.14], [0, -0.45, 0.05]]) {
      const egg = new THREE.Mesh(eggGeo, eggMat);
      egg.position.set(ex, 0.12, ez);
      egg.rotation.z = rz;
      egg.castShadow = true;
      g.add(egg);
    }
    updateFn = (t) => {
      g.rotation.y = Math.sin(t * 2.2 + spec.x) * 0.06;
    };
  } else if (spec.kind === "barrel") {
    // Ribbed oak pirate rum barrel with iron hoops
    const barrelPts = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.76, 0),
      new THREE.Vector2(0.96, 0.65),
      new THREE.Vector2(0.98, 1.15),
      new THREE.Vector2(0.78, 1.85),
      new THREE.Vector2(0, 1.85),
    ];
    const bGeo = new THREE.LatheGeometry(barrelPts, 16);
    const bMat = new THREE.MeshStandardMaterial({ color: 0x7c3f1d, roughness: 0.82 });
    const hoopGeo = new THREE.TorusGeometry(0.93, 0.07, 8, 20);
    hoopGeo.rotateX(Math.PI / 2);
    const hoopMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, metalness: 0.8, roughness: 0.35 });
    const markMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0x991b1b, emissiveIntensity: 0.35 });
    disposables.push(bGeo, bMat, hoopGeo, hoopMat, markMat);

    const bMesh = new THREE.Mesh(bGeo, bMat);
    bMesh.castShadow = true;
    g.add(bMesh);
    for (const hy of [0.35, 1.5]) {
      const h = new THREE.Mesh(hoopGeo, hoopMat);
      h.position.y = hy;
      g.add(h);
    }
    const danger = new THREE.Mesh(hoopGeo, markMat);
    danger.position.y = 0.92;
    danger.scale.setScalar(1.06);
    g.add(danger);
  } else if (spec.kind === "warp-ring") {
    // Sleek holographic sci-fi warp arch over the fairway
    const r = radius;
    const outerGeo = new THREE.TorusGeometry(r, 0.28, 12, 36);
    const outerMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.85, roughness: 0.2 });
    const innerGeo = new THREE.TorusGeometry(r * 0.86, 0.14, 10, 36);
    const innerMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.6,
      roughness: 0.15,
    });
    disposables.push(outerGeo, outerMat, innerGeo, innerMat);
    const outer = new THREE.Mesh(outerGeo, outerMat);
    outer.position.y = r + 1.2;
    outer.castShadow = true;
    const inner = new THREE.Mesh(innerGeo, innerMat);
    inner.position.y = r + 1.2;
    g.add(outer, inner);
    updateFn = (t) => {
      inner.rotation.z = t * 1.4;
    };
  } else if (spec.kind === "asteroid") {
    const aGeo = new THREE.DodecahedronGeometry(radius * 0.82, 1);
    const aMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.9, metalness: 0.18 });
    disposables.push(aGeo, aMat);
    const ast = new THREE.Mesh(aGeo, aMat);
    ast.position.y = 2.6;
    ast.castShadow = true;
    g.add(ast);
    updateFn = (t) => {
      ast.rotation.y = t * 0.55;
      ast.rotation.x = t * 0.28;
      ast.position.y = 2.6 + Math.sin(t * 1.3 + spec.x) * 0.45;
    };
  } else if (spec.kind === "ufo") {
    const hullGeo = new THREE.CylinderGeometry(1.4, 3.6, 1.0, 22);
    const hullMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.85, roughness: 0.2 });
    const domeGeo = new THREE.SphereGeometry(1.6, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.5);
    const domeMat = new THREE.MeshStandardMaterial({
      color: 0x34d399,
      emissive: 0x10b981,
      emissiveIntensity: 0.95,
      transparent: true,
      opacity: 0.85,
    });
    const beamGeo = new THREE.ConeGeometry(2.6, 7.5, 16, 1, true);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
    });
    disposables.push(hullGeo, hullMat, domeGeo, domeMat, beamGeo, beamMat);
    const ufoBody = new THREE.Group();
    ufoBody.position.y = 8.5;
    const hull = new THREE.Mesh(hullGeo, hullMat);
    const dome = new THREE.Mesh(domeGeo, domeMat);
    dome.position.y = 0.45;
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.y = -4.0;
    ufoBody.add(hull, dome, beam);
    g.add(ufoBody);
    updateFn = (t) => {
      ufoBody.rotation.y = t * 1.2;
      ufoBody.position.y = 8.5 + Math.sin(t * 1.8) * 0.6;
    };
  } else if (spec.kind === "pinata") {
    // Festive star piñata suspended cleanly from a sculpted timber arch gantry over a shortcut!
    const postGeo = new THREE.CylinderGeometry(0.18, 0.22, 6.2, 10);
    const beamGeo = new THREE.BoxGeometry(6.4, 0.34, 0.34);
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x854d27, roughness: 0.78 });
    const bodyGeo = new THREE.OctahedronGeometry(1.35, 1);
    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0xf43f5e,
      emissive: 0x9f1239,
      emissiveIntensity: 0.2,
      roughness: 0.45,
    });
    const coneGeo = new THREE.ConeGeometry(0.45, 1.35, 8);
    const coneColors = [0xfacc15, 0x38bdf8, 0x4ade80, 0xc084fc, 0xf97316];
    disposables.push(postGeo, beamGeo, woodMat, bodyGeo, bodyMat, coneGeo);

    for (const px of [-3.0, 3.0]) {
      const p = new THREE.Mesh(postGeo, woodMat);
      p.position.set(px, 3.1, 0);
      p.castShadow = true;
      g.add(p);
    }
    const beam = new THREE.Mesh(beamGeo, woodMat);
    beam.position.y = 6.1;
    beam.castShadow = true;
    g.add(beam);

    const hanger = new THREE.Group();
    hanger.position.set(0, 6.0, 0);
    const star = new THREE.Mesh(bodyGeo, bodyMat);
    star.position.y = -2.6;
    star.castShadow = true;
    hanger.add(star);

    const dirs: [number, number, number][] = [
      [1, 0, 0],
      [-1, 0, 0],
      [0, 1, 0],
      [0, -1, 0],
      [0, 0, 1],
    ];
    for (let i = 0; i < dirs.length; i++) {
      const [dx, dy, dz] = dirs[i];
      const cMat = new THREE.MeshStandardMaterial({ color: coneColors[i % coneColors.length], roughness: 0.45 });
      disposables.push(cMat);
      const cone = new THREE.Mesh(coneGeo, cMat);
      cone.position.set(dx * 1.45, -2.6 + dy * 1.45, dz * 1.45);
      cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx, dy, dz));
      hanger.add(cone);
    }
    g.add(hanger);
    updateFn = (t) => {
      hanger.rotation.z = Math.sin(t * 2.1 + spec.x) * 0.14;
    };
  } else if (spec.kind === "candy-ramp") {
    // Sleek peppermint-striped launch ramp across chocolate river
    const rGeo = new THREE.BoxGeometry(spec.width ?? 5.4, 0.35, spec.length ?? 6.8);
    const rMat = new THREE.MeshStandardMaterial({
      color: 0xf43f5e,
      emissive: 0x881337,
      emissiveIntensity: 0.18,
      roughness: 0.32,
    });
    const stripeGeo = new THREE.BoxGeometry(spec.width ?? 5.45, 0.38, 0.75);
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25 });
    disposables.push(rGeo, rMat, stripeGeo, stripeMat);
    const ramp = new THREE.Group();
    ramp.position.y = 0.85;
    ramp.rotation.x = 0.24;
    ramp.add(new THREE.Mesh(rGeo, rMat));
    for (const sz of [-2.1, 0, 2.1]) {
      const st = new THREE.Mesh(stripeGeo, stripeMat);
      st.position.z = sz;
      ramp.add(st);
    }
    g.add(ramp);
  } else if (spec.kind === "gummy-bumper") {
    // Soft translucent glossy jewel cushion along dogleg margin
    const cGeo = new THREE.CylinderGeometry(radius * 0.62, radius * 0.78, 1.45, 18);
    const col = spec.color ? new THREE.Color(spec.color) : new THREE.Color(0xf472b6);
    const cMat = new THREE.MeshStandardMaterial({
      color: col,
      emissive: col,
      emissiveIntensity: 0.18,
      roughness: 0.16,
      metalness: 0.08,
      transparent: true,
      opacity: 0.86,
    });
    disposables.push(cGeo, cMat);
    const cushion = new THREE.Mesh(cGeo, cMat);
    cushion.position.y = 0.72;
    cushion.castShadow = true;
    g.add(cushion);
  } else {
    const extUpdate = buildExtendedCourseFeature(spec, g, radius, disposables, field);
    if (extUpdate) updateFn = extUpdate;
  }

  const worldPos = new THREE.Vector3(spec.x, wy, spec.z);
  return {
    spec,
    group: g,
    worldPos,
    radius,
    triggered: false,
    hitCooldown: 0,
    update: (t: number) => {
      updateFn(t);
      worldPos.copy(g.position);
    },
  };
}



// ---------------------------------------------------------------------------
// Photorealistic Forest, Golden Fescue Rough & Rocky Shoreline Builder
// ---------------------------------------------------------------------------

function buildRealisticCourseFoliage(
  parent: THREE.Group,
  field: CourseField,
  rng: () => number,
  disposables: { dispose(): void }[],
  updaters: ((t: number) => void)[],
): { trees: { x: number; z: number }[]; obstacles: TreeObstacleSpec[] } {
  const { hole, theme } = field;
  const [teeX, teeZ] = hole.teePos;
  const biome = getRealisticBiomeProfile(theme);
  const foliageMode = biome.foliage.mode;
  const isAutumn = theme === "autumn-ridge";

  // The hole's trees are planned once, for every look and season (treePlan.ts): where each stands,
  // its kind, its height and its crown. Here they are drawn as the Realistic look draws them.
  const plan = planTrees(field);
  const trees: TreePlacement[] = drawnPlacements(plan.trees, "canopy");

  // Biome-specific flora for non-parkland courses (palms, lunar spires, candy lollipops, garden props)
  const ground = getRealisticGroundData(field);
  if (foliageMode === "tropical-palms") {
    // (with the scanned ground the palms and the broadleaf between them are grown by populateRealisticForest)
    if (!ground) {
      const palms = trees.filter((_, i) => i % 4 !== 0);
      const broadleaf = trees.filter((_, i) => i % 4 === 0);
      buildInstancedTropicalPalms(parent, palms, theme, disposables);
      buildInstancedOrganicCanopyTrees(parent, broadleaf, theme, disposables);
    }
  } else if (foliageMode === "lunar-spires") {
    buildInstancedLunarPylonsAndSpires(parent, drawnPlacements(plan.trees, "spire"), field, disposables);
  } else if (foliageMode === "candy-trees") {
    // (the veterans are giant lollipops; of the rest every other one is a blossom tree)
    const lollipops = plan.trees.filter((t, i) => t.veteran || i % 2 === 0);
    const blossoms = plan.trees.filter((t, i) => !t.veteran && i % 2 === 1);
    buildInstancedCandyLollipops(parent, drawnPlacements(lollipops, "lollipop"), disposables);
    buildInstancedOrganicCanopyTrees(parent, drawnPlacements(blossoms, "canopy"), theme, disposables);
  } else if (theme === "zombie-garden") {
    buildGardenProps(parent, field, disposables);
  }

  if (ground) {
    // Photo-scanned CC0 trees (for parkland/links/coastal-cypress) + biome horizon + biome-tinted 3D grass
    const obstacles = populateRealisticForest(
      parent,
      [],
      ground,
      {
        autumn: getSeason(biome.defaultSeason) === "autumn",
        seed: hole.holeNumber * 17 + 3,
        teePos: [teeX, teeZ],
        biome,
        sea: seaArc(field),
        plan,
        // the giant trees of the hole's set pieces carry crowns of scanned leaves (a cloven tree's
        // top leans 0.13 rad out from the line of play: setPieceMeshes.ts)
        crowns: placeSetPieces(field).pillars.filter((p) => p.look === "giant-tree" || p.look === "split-tree").map((p) => {
          const lean = p.look === "split-tree" ? Math.sin(0.13) * p.height * (p.side || 1) : 0;
          return { x: p.x - Math.cos(p.facing) * lean, y: p.y + p.height * (p.look === "giant-tree" ? 0.86 : 0.95), z: p.z + Math.sin(p.facing) * lean, height: p.radius * (p.look === "giant-tree" ? 8.5 : 5.5), dice: p.dice };
        }),
      },
      disposables,
      updaters,
    );
    return { trees: trees.map((t) => ({ x: t.x, z: t.z })), obstacles };
  }
  buildBranchingBotanicalForest(parent, trees, isAutumn, disposables, updaters, true);
  buildCourseInstancedGrassField(parent, field, rng, disposables, updaters);
  buildRealisticGroundDetails(parent, field, rng, disposables, updaters);
  return { trees: trees.map((t) => ({ x: t.x, z: t.z })), obstacles: plan.obstacles };
}

function buildInstancedCandyLollipops(
  parent: THREE.Group,
  trees: TreePlacement[],
  disposables: { dispose(): void }[],
): void {
  if (trees.length === 0) return;
  const stickGeo = new THREE.CylinderGeometry(0.18, 0.22, 6.2, 8);
  stickGeo.translate(0, 3.1, 0);
  const stickMat = new THREE.MeshStandardMaterial({ color: 0xfff8f0, roughness: 0.45 });
  const headGeo = new THREE.CylinderGeometry(2.15, 2.15, 0.72, 20);
  headGeo.rotateX(Math.PI / 2);
  const headMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.26, metalness: 0.08 });
  const gumGeo = new THREE.SphereGeometry(1.15, 12, 10);
  gumGeo.scale(1, 0.85, 1);
  const gumMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.32 });
  disposables.push(stickGeo, stickMat, headGeo, headMat, gumGeo, gumMat);

  const stickInst = new THREE.InstancedMesh(stickGeo, stickMat, trees.length);
  const headInst = new THREE.InstancedMesh(headGeo, headMat, trees.length);
  const gumInst = new THREE.InstancedMesh(gumGeo, gumMat, trees.length);
  stickInst.castShadow = true;
  headInst.castShadow = true;
  gumInst.castShadow = true;
  const palette = [0xff5ca8, 0x38bdf8, 0xfacc15, 0xa855f7, 0x34d399, 0xfb7185];
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  for (let i = 0; i < trees.length; i++) {
    const tr = trees[i];
    const s = tr.scale * 1.1;
    dummy.position.set(tr.x, tr.y - 0.1, tr.z);
    dummy.rotation.set(tr.lean * 0.4, tr.rotY, 0);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    stickInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(tr.x, tr.y + 6.4 * s, tr.z);
    dummy.rotation.set(0, tr.rotY, 0);
    dummy.scale.setScalar(s);
    dummy.updateMatrix();
    headInst.setMatrixAt(i, dummy.matrix);
    col.setHex(palette[i % palette.length]);
    headInst.setColorAt(i, col);

    dummy.position.set(tr.x + Math.cos(tr.rotY) * 1.6, tr.y + 0.55 * s, tr.z + Math.sin(tr.rotY) * 1.6);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(s * 0.85);
    dummy.updateMatrix();
    gumInst.setMatrixAt(i, dummy.matrix);
    col.setHex(palette[(i + 2) % palette.length]);
    gumInst.setColorAt(i, col);
  }
  stickInst.instanceMatrix.needsUpdate = true;
  headInst.instanceMatrix.needsUpdate = true;
  gumInst.instanceMatrix.needsUpdate = true;
  if (headInst.instanceColor) headInst.instanceColor.needsUpdate = true;
  if (gumInst.instanceColor) gumInst.instanceColor.needsUpdate = true;
  parent.add(stickInst, headInst, gumInst);
}

export function _legacyBuildRealisticBotanicalForest(
  parent: THREE.Group,
  trees: TreePlacement[],
  isAutumn: boolean,
  disposables: { dispose(): void }[],
): void {
  if (trees.length === 0) return;

  const barkTex = getBarkTexture();
  const barkBump = getBarkBumpTexture();
  const trunkMat = new THREE.MeshStandardMaterial({
    color: 0x5c4a3b,
    map: barkTex ?? undefined,
    bumpMap: barkBump ?? undefined,
    bumpScale: 0.14,
    roughness: 0.95,
    metalness: 0.0,
  });

  const trunkGeo = new THREE.CylinderGeometry(0.14, 0.34, 5.2, 7);
  trunkGeo.translate(0, 2.7, 0);
  const limbGeo = new THREE.CylinderGeometry(0.08, 0.19, 3.1, 5);
  limbGeo.translate(0, 1.55, 0);
  disposables.push(trunkGeo, limbGeo, trunkMat);

  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, trees.length);
  trunkInst.castShadow = true;
  trunkInst.receiveShadow = true;

  const limbsPerTree = 2;
  const limbInst = new THREE.InstancedMesh(limbGeo, trunkMat, trees.length * limbsPerTree);

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  let limbIdx = 0;
  for (let i = 0; i < trees.length; i++) {
    const tr = trees[i];
    dummy.position.set(tr.x, tr.y - 0.3, tr.z);
    dummy.rotation.set(tr.lean, tr.rotY, tr.lean * 0.5);
    dummy.scale.set(tr.scale, tr.scale * (0.95 + tr.tint * 0.25), tr.scale);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);

    for (let l = 0; l < limbsPerTree; l++) {
      const lang = tr.rotY + l * Math.PI + 0.5;
      dummy.position.set(tr.x, tr.y + (3.2 + l * 0.6) * tr.scale, tr.z);
      dummy.rotation.set(0.58, lang, 0.18);
      dummy.scale.setScalar(tr.scale * 0.85);
      dummy.updateMatrix();
      limbInst.setMatrixAt(limbIdx++, dummy.matrix);
    }
  }
  trunkInst.instanceMatrix.needsUpdate = true;
  limbInst.instanceMatrix.needsUpdate = true;
  parent.add(trunkInst, limbInst);

  const buckets: Record<string, TreePlacement[]> = {
    "autumn-olive": [],
    deciduous: [],
    "autumn-gold": [],
    "autumn-orange": [],
    "autumn-crimson": [],
  };
  for (const tr of trees) {
    if (isAutumn) {
      if (tr.tint < 0.22) buckets["autumn-orange"].push(tr);
      else if (tr.tint < 0.48) buckets["autumn-gold"].push(tr);
      else if (tr.tint < 0.60) buckets["autumn-crimson"].push(tr);
      else if (tr.tint < 0.84) buckets["autumn-olive"].push(tr);
      else buckets.deciduous.push(tr);
    } else {
      if (tr.tint < 0.44) buckets["autumn-olive"].push(tr);
      else if (tr.tint < 0.78) buckets.deciduous.push(tr);
      else if (tr.tint < 0.90) buckets["autumn-gold"].push(tr);
      else buckets["autumn-orange"].push(tr);
    }
  }

  const leafCardGeo = new THREE.PlaneGeometry(4.45, 4.45);
  disposables.push(leafCardGeo);

  const cardOffsets: [number, number, number, number, number, number][] = [
    [0, 6.2, 0, 1.32, 0.08, 0.0],
    [0, 6.2, 0, 1.30, 0.08, Math.PI * 0.5],
    [1.65, 5.4, 0.9, 1.15, 0.26, 0.5],
    [-1.65, 5.5, 0.8, 1.15, -0.24, 1.9],
    [0.85, 5.3, -1.65, 1.14, 0.22, 3.1],
    [-1.15, 5.6, -1.45, 1.14, -0.22, 4.5],
    [0.45, 7.6, 0.35, 1.06, 0.14, 0.9],
    [-0.45, 7.7, -0.35, 1.04, -0.14, 2.5],
    [1.95, 4.3, -0.65, 1.02, 0.34, 1.2],
    [-1.85, 4.4, 0.65, 1.02, -0.32, 3.8],
    [1.25, 2.5, 0.75, 0.92, 0.22, 0.7],
    [-1.25, 2.4, -0.75, 0.92, -0.22, 2.9],
  ];
  const cardsPerTree = cardOffsets.length;

  const variantTints: Record<string, number[]> = {
    "autumn-olive": [0xdce6cf, 0xcad9bc, 0xe8eed4, 0xbecfa8],
    deciduous: [0xcde0bc, 0xbcd3aa, 0xd8e5c4, 0xb0c99e],
    "autumn-gold": [0xf6ecd0, 0xede0b8, 0xfaf2d8, 0xe2d0a0],
    "autumn-orange": [0xf6e6d4, 0xedd6be, 0xf9ecdc, 0xe2c2a4],
    "autumn-crimson": [0xf4ded8, 0xe8c8c0, 0xf8e5de, 0xdcb4aa],
  };

  for (const variant of Object.keys(buckets) as LeafClusterVariant[]) {
    const list = buckets[variant];
    if (list.length === 0) continue;
    const leafTex = getBotanicalLeafClusterTexture(variant);
    const leafMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: leafTex ?? undefined,
      alphaTest: 0.38,
      side: THREE.DoubleSide,
      roughness: 0.88,
      metalness: 0.0,
    });
    disposables.push(leafMat);

    const inst = new THREE.InstancedMesh(leafCardGeo, leafMat, list.length * cardsPerTree);
    inst.castShadow = true;
    inst.receiveShadow = true;

    const tints = variantTints[variant] ?? [0xffffff];
    let idx = 0;
    for (const tr of list) {
      const cosR = Math.cos(tr.rotY);
      const sinR = Math.sin(tr.rotY);
      const hScale = tr.scale * (0.94 + tr.tint * 0.22);
      for (let c = 0; c < cardsPerTree; c++) {
        const [ox, oy, oz, cScale, rx, ry] = cardOffsets[c];
        const wx = tr.x + (ox * cosR - oz * sinR) * tr.scale;
        const wz = tr.z + (ox * sinR + oz * cosR) * tr.scale;
        const wy = tr.y + oy * hScale;
        dummy.position.set(wx, wy, wz);
        dummy.rotation.set(rx + tr.lean * 0.4, tr.rotY + ry, (c % 2 === 0 ? 1 : -1) * 0.14);
        dummy.scale.setScalar(tr.scale * cScale);
        dummy.updateMatrix();
        inst.setMatrixAt(idx, dummy.matrix);

        const baseHex = tints[(Math.floor(tr.tint * 100) + c) % tints.length];
        color.setHex(baseHex);
        if (oy >= 7.0) color.multiplyScalar(1.08);
        else if (oy <= 4.6) color.multiplyScalar(0.80);
        inst.setColorAt(idx, color);
        idx++;
      }
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    parent.add(inst);
  }
}

function buildRealisticGroundDetails(
  parent: THREE.Group,
  field: CourseField,
  rng: () => number,
  disposables: { dispose(): void }[],
  updaters: ((t: number) => void)[],
): void {
  const { hole } = field;
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  // 1. Delicate Wispy Golden Fescue Rough with Gentle Wind Sway
  const fescueTex = getRoughGrassTuftTexture("fescue");
  const fescueGeo = buildCrossedCardGeometry(1.55, 0.92);
  const fescueTime = { value: 0 };
  const fescueMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: fescueTex ?? undefined,
    alphaTest: 0.24,
    side: THREE.DoubleSide,
    roughness: 0.92,
  });
  fescueMat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = fescueTime;
    shader.vertexShader = 'uniform float uWindTime;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      [
        '#include <begin_vertex>',
        'float swayMask = clamp(position.y, 0.0, 1.0);',
        'float instPhase = 0.0;',
        '#ifdef USE_INSTANCING',
        'instPhase = instanceMatrix[3][0] * 0.23 + instanceMatrix[3][2] * 0.19;',
        '#endif',
        'float breeze = sin(uWindTime * 1.85 + instPhase) * 0.11 + cos(uWindTime * 2.9 + instPhase * 1.7) * 0.04;',
        'transformed.x += breeze * swayMask * swayMask;',
        'transformed.z += breeze * 0.45 * swayMask * swayMask;',
      ].join('\n'),
    );
  };
  updaters.push((t) => {
    fescueTime.value = t;
  });
  disposables.push(fescueGeo, fescueMat);

  const tufts: [number, number, number, number, number][] = [];
  const [teeX, teeZ] = hole.teePos;
  const cosH = Math.cos(field.teeHeading);
  const sinH = Math.sin(field.teeHeading);

  for (let i = 0; i < 950 && tufts.length < 390; i++) {
    const side = rng() < 0.60 ? 1 : -1;
    const localForward = -5 + rng() * 34;
    const localSide = side * (3.6 + Math.pow(rng(), 0.85) * 16.5);
    const x = teeX + sinH * localForward + cosH * localSide;
    const z = teeZ - cosH * localForward + sinH * localSide;
    if (field.sampleSurface(x, z) !== "rough") continue;
    const y = field.sampleHeight(x, z);
    if (y < field.waterLevel + 0.18) continue;
    tufts.push([x, y, z, 0.64 + rng() * 0.62, rng()]);
  }

  for (let i = 0; i < 4200 && tufts.length < 1950; i++) {
    const s = field.samples[Math.floor(rng() * field.samples.length)];
    const side = rng() < 0.5 ? -1 : 1;
    const offset = hole.fairwayWidth * 0.5 + 0.7 + Math.pow(rng(), 1.25) * 28;
    const x = s.x + -s.tz * offset * side + (rng() - 0.5) * 5;
    const z = s.z + s.tx * offset * side + (rng() - 0.5) * 5;
    if (field.sampleSurface(x, z) !== "rough") continue;
    const y = field.sampleHeight(x, z);
    if (y < field.waterLevel + 0.18) continue;
    tufts.push([x, y, z, 0.68 + rng() * 0.72, rng()]);
  }

  if (tufts.length > 0) {
    const tuftInst = new THREE.InstancedMesh(fescueGeo, fescueMat, tufts.length);
    tuftInst.receiveShadow = true;
    const fescueTints = [0xebe0c4, 0xded0ad, 0xd4c39b, 0xe4d7b6, 0xcab990];
    for (let i = 0; i < tufts.length; i++) {
      const [x, y, z, sc, tint] = tufts[i];
      dummy.position.set(x, y - 0.08, z);
      dummy.rotation.set((tint - 0.5) * 0.16, tint * Math.PI * 2, ((tint * 7.3) % 1 - 0.5) * 0.16);
      dummy.scale.set(sc * 1.18, sc * (0.88 + (tint * 3.1 % 0.34)), sc * 1.18);
      dummy.updateMatrix();
      tuftInst.setMatrixAt(i, dummy.matrix);
      color.setHex(fescueTints[Math.floor(tint * fescueTints.length) % fescueTints.length]);
      tuftInst.setColorAt(i, color);
    }
    tuftInst.instanceMatrix.needsUpdate = true;
    if (tuftInst.instanceColor) tuftInst.instanceColor.needsUpdate = true;
    parent.add(tuftInst);
  }

  // 2. Dark Wet Pebble / Cobblestone Shoreline Bank around Water Hazards
  if (hole.waterHazards.length > 0) {
    const rockGeo = new THREE.DodecahedronGeometry(0.46, 1);
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.64,
      metalness: 0.06,
    });
    disposables.push(rockGeo, rockMat);

    const rocks: [number, number, number, number, number, number][] = [];
    for (const wh of hole.waterHazards) {
      const count = 230;
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2 + (rng() - 0.5) * 0.08;
        const radScale = 0.93 + rng() * 0.15;
        const rot = wh.rot ?? 0;
        const lx = Math.cos(ang) * wh.rx * radScale;
        const lz = Math.sin(ang) * wh.rz * radScale;
        const x = wh.x + lx * Math.cos(rot) - lz * Math.sin(rot);
        const z = wh.z + lx * Math.sin(rot) + lz * Math.cos(rot);
        const y = field.sampleHeight(x, z);
        if (y < field.waterLevel - 0.65 || y > field.waterLevel + 0.95) continue;
        rocks.push([x, Math.max(field.waterLevel - 0.05, y - 0.06), z, 0.45 + rng() * 1.18, rng(), rng()]);
      }
    }

    if (rocks.length > 0) {
      const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, rocks.length);
      rockInst.receiveShadow = true;
      const rockTints = [0x2a2825, 0x35322d, 0x413c35, 0x22211e, 0x4d463e];
      for (let i = 0; i < rocks.length; i++) {
        const [x, y, z, sc, r1, r2] = rocks[i];
        dummy.position.set(x, y, z);
        dummy.rotation.set(r1 * 2, r2 * Math.PI * 2, r1);
        dummy.scale.set(sc * 1.35, sc * 0.52, sc * 1.1);
        dummy.updateMatrix();
        rockInst.setMatrixAt(i, dummy.matrix);
        color.setHex(rockTints[Math.floor(r2 * rockTints.length) % rockTints.length]);
        rockInst.setColorAt(i, color);
      }
      rockInst.instanceMatrix.needsUpdate = true;
      if (rockInst.instanceColor) rockInst.instanceColor.needsUpdate = true;
      parent.add(rockInst);
    }
  }
}
