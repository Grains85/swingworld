import { shelfSupports, routesFor } from "../skyIslands";
import { seasonDesign } from "./seasonDesign";
import { ridgeCanopy } from "../ridgeStudio";
import { scanFamily } from "../nativeStand";
import { placeSetPieces } from "../holeSetPieces";
import { courseBridgeSpan } from "../courseBridge";
import { sculptEnabledForTheme } from "./groundSculpt";
import { DataUtils } from "three";
import type { CourseField } from "../courseTerrain";
import type { GroundMetrics, RealisticGroundData } from "../realistic/groundData";
import { inferHoleArchitecture, type HoleArchitectureSpec } from "../courseArchitecture";
import type { TreeObstacleSpec } from "../treeObstacles";
import { planTrees, type TreeKind, CROWN_RATIO } from "../treePlan";
import { placeStrategicTrees } from "../strategicTrees";

// ============================================================================
// A hole as Swingworld HQ (the Unreal program) draws it: the ground the ball is
// played on, what grows where, and every tree a ball can meet, at the very same
// spots and sizes. Only numbers: no meshes, no three.js scene.
//
// The packet: "SWHQ", the length of the JSON (u32), the JSON padded to 4 bytes,
// then the arrays one after another. `blobs` in the JSON says where each starts
// (bytes from the end of the JSON) and how many numbers it holds. Little endian,
// metres, in the game's own axes (x right, y up, z back). unreal/README.md.
// ============================================================================

export const HQ_VERSION = 1;
/** What the plants are called in the packet, by their number. */
export const HQ_PLANTS = ["oak", "maple", "birch", "spruce", "palm", "shrub", "bush"] as const;
/** Numbers per plant: plant, x, y, z, height, slim, rotY, lean, tint r, g, b, how much of the tint. */
export const HQ_PLANT_FLOATS = 12;
/** The land past the edge of the hole: rings this far out (m). */
const APRON = [0, 6, 16, 34, 64, 110, 180, 290, 460, 720, 1100];
/** Shrubs and trees out there. */
const OUTER_PLANTS = 2600;

type Rgb = readonly [number, number, number];
const AUTUMN: Record<"oak" | "maple" | "birch", readonly Rgb[]> = {
  oak: [[0.28, 0.13, 0.018], [0.34, 0.19, 0.022], [0.24, 0.10, 0.015], [0.36, 0.22, 0.024], [0.30, 0.15, 0.020]],
  maple: [[0.44, 0.055, 0.008], [0.36, 0.018, 0.007], [0.45, 0.17, 0.012], [0.39, 0.032, 0.006], [0.42, 0.11, 0.010]],
  birch: [[0.45, 0.33, 0.024], [0.40, 0.26, 0.020], [0.34, 0.25, 0.026], [0.48, 0.36, 0.030]],
};
const SUMMER: readonly Rgb[] = [[0.04, 0.086, 0.018], [0.052, 0.098, 0.02], [0.034, 0.074, 0.02], [0.06, 0.104, 0.02]];
const SPRUCE: readonly Rgb[] = [[0.026, 0.058, 0.018], [0.034, 0.068, 0.02], [0.022, 0.05, 0.018]];
const CYPRESS: readonly Rgb[] = [[0.024, 0.064, 0.026], [0.032, 0.078, 0.03], [0.02, 0.052, 0.022]];
const GORSE: readonly Rgb[] = [[0.05, 0.1, 0.025], [0.07, 0.12, 0.03], [0.045, 0.085, 0.03], [0.4, 0.31, 0.02], [0.06, 0.1, 0.03]];
const SHRUB_AUTUMN: readonly Rgb[] = [[0.2, 0.14, 0.025], [0.19, 0.06, 0.018], [0.09, 0.1, 0.026], [0.15, 0.085, 0.022]];

const pick = <T>(list: readonly T[], r: number): T => list[Math.min(list.length - 1, Math.max(0, Math.floor(r * list.length)))];
const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export type HqTeeMarker = {
  id: string;
  x: number;
  y: number;
  z: number;
  heading: number;
  ahead: number;
};

export type HqHoleOptions = {
  studyRoutes?: boolean;
  autumn: boolean;
  block?: boolean;
  cartoon?: boolean;
  timeOfDay: string;
  /** Towards the sun. */
  sun: { x: number; y: number; z: number };
  /** The surface maps the game has already measured for this hole; without them they are measured here. */
  ground?: RealisticGroundData | null;
  /** Side of the surface maps when they are measured here. */
  surfaceRes?: number;
  /** Additional active player tee markers (e.g. Orange junior tee on fairway). */
  extraTees?: HqTeeMarker[];
  /** Active adult collision field, including the woodland beyond the terrain grid. */
  collisionTrees?: readonly TreeObstacleSpec[];
  summerStudy?: boolean;
};

export type HqHoleHead = {
  seasonDesign?: ReturnType<typeof seasonDesign>;
  v: number;
  skyWide?: readonly number[];
  skyHigh?: readonly number[];
  key: string;
  course: string;
  hole: number;
  par: number;
  autumn: boolean;
  block?: boolean;
  arch: HoleArchitectureSpec;
  timeOfDay: string;
  sun: [number, number, number];
  rect: { minX: number; minZ: number; width: number; depth: number };
  grid: { nx: number; nz: number };
  surface: { res: number; fringeNorm: number };
  apron: { around: number; rings: number; measured?: boolean };
  waterLevel: number;
  tee: [number, number, number];
  teeHeading: number;
  pin: [number, number, number];
  tees?: HqTeeMarker[];
  playerTees?: HqTeeMarker[];
  bridge?: { ax: number; az: number; ay: number; bx: number; bz: number; by: number; jetty: boolean };
  setPieces?: { x: number; z: number; r: number }[];
  strategicTrees?: { x: number; y: number; z: number; height: number; kind: string }[];
  plants: readonly string[];
  plantFloats: number;
  /** Metres, indexed by plant record. Zero marks decorative vegetation. */
  collisionRadii?: number[];
  summerStudy?: boolean;
  blobs: Record<"heights" | "surfaceA" | "surfaceB" | "apron" | "plants", { at: number; count: number; type: "f32" | "u8" }> & { woodland?: { at: number; count: number; type: "f32" | "u8" } };
};

const byte = (v: number): number => Math.max(0, Math.min(255, Math.round(v)));

/**
 * The surface maps, a byte a channel. A: fairway edge (m, 128 = the edge, ten steps a metre, below =
 * inside), green (1 = its edge, 100 steps), bunker (the same), tee (as the fairway). B: forest cover
 * (0..1.5), water (as the green), spare, 255.
 */
function surfaceMaps(field: CourseField, o: HqHoleOptions, study: boolean): { res: number; a: Uint8Array; b: Uint8Array; woodland?: Uint8Array } {
  const ground = o.ground ?? null;
  const res = ground ? ground.splatA.image.width : (o.surfaceRes ?? 1024);
  const a = new Uint8Array(res * res * 4);
  const b = new Uint8Array(res * res * 4);
  // In the byte map the green and bunker channels both saturate at 2.55.
  // Preserve the woodland exclusion test before that quantization.
  const woodland = study ? new Uint8Array(Math.ceil(res * res / 8)) : undefined;
  const put = (k: number, fairwaySd: number, green: number, bunker: number, teeSd: number, forest: number, water: number, path = 0): void => {
    if (woodland && green >= 4.5 && bunker >= 2.8 && fairwaySd >= 3.5 && teeSd >= 4) {
      woodland[k >>> 5] |= 1 << ((k >>> 2) & 7);
    }
    a[k] = byte(128 + fairwaySd * 10);
    a[k + 1] = byte(green * 100);
    a[k + 2] = byte(bunker * 100);
    a[k + 3] = byte(128 + teeSd * 10);
    b[k] = byte(forest * 170);
    b[k + 1] = byte(water * 100);
    b[k + 2] = byte(path * 255);
    b[k + 3] = 255;
  };
  if (ground) {
    const h = DataUtils.fromHalfFloat;
    const sa = ground.splatA.image.data as unknown as Uint16Array;
    const sb = ground.splatB.image.data as unknown as Uint16Array;
    for (let k = 0; k < sa.length; k += 4) put(k, h(sa[k]), h(sa[k + 1]), h(sa[k + 2]), h(sa[k + 3]), h(sb[k]), h(sb[k + 1]));
    // 3D cart path is built cleanly by HqCourseArch::BuildPath; never paint blurry terrain path patches.
    return { res, a, b, woodland };
  }
  const { minX, maxX, minZ, maxZ } = field.bounds;
  const cover = new Float32Array(res * res);
  const planForMap = planTrees(field);
  for (const t of planForMap.trees) {
    const r = Math.min(t.height * 0.3, 22) * 1.6;
    const i0 = Math.max(0, Math.floor(((t.x - r - minX) / (maxX - minX)) * res));
    const i1 = Math.min(res - 1, Math.ceil(((t.x + r - minX) / (maxX - minX)) * res));
    const j0 = Math.max(0, Math.floor(((t.z - r - minZ) / (maxZ - minZ)) * res));
    const j1 = Math.min(res - 1, Math.ceil(((t.z + r - minZ) / (maxZ - minZ)) * res));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const d = Math.hypot(minX + ((i + 0.5) / res) * (maxX - minX) - t.x, minZ + ((j + 0.5) / res) * (maxZ - minZ) - t.z) / r;
        if (d < 1) cover[j * res + i] = Math.min(1.5, cover[j * res + i] + (1 - d) * (1 - d) * 0.9);
      }
    }
  }
  const m: GroundMetrics = { fairwaySd: 0, greenNorm: 9, bunkerNorm: 9, teeSd: 9, waterNorm: 9 };
  for (let j = 0; j < res; j++) {
    for (let i = 0; i < res; i++) {
      field.surfaceMetrics(minX + ((i + 0.5) / res) * (maxX - minX), minZ + ((j + 0.5) / res) * (maxZ - minZ), m);
      put((j * res + i) * 4, m.fairwaySd, m.greenNorm, m.bunkerNorm, m.teeSd, cover[j * res + i], m.waterNorm);
    }
  }
  // Add warm fallen-leaf/earth bed beneath shrubs too on autumn-ridge
  if (field.theme === "autumn-ridge") {
    for (const sh of planForMap.shrubs) {
      const r = Math.max(2.2, sh.height * 1.45);
      const i0 = Math.max(0, Math.floor(((sh.x - r - minX) / (maxX - minX)) * res));
      const i1 = Math.min(res - 1, Math.ceil(((sh.x + r - minX) / (maxX - minX)) * res));
      const j0 = Math.max(0, Math.floor(((sh.z - r - minZ) / (maxZ - minZ)) * res));
      const j1 = Math.min(res - 1, Math.ceil(((sh.z + r - minZ) / (maxZ - minZ)) * res));
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const d = Math.hypot(minX + ((i + 0.5) / res) * (maxX - minX) - sh.x, minZ + ((j + 0.5) / res) * (maxZ - minZ) - sh.z) / r;
          if (d < 1) {
            const k = (j * res + i) * 4;
            const addF = byte((1 - d) * (1 - d) * 115);
            b[k] = Math.min(255, b[k] + addF);
          }
        }
      }
    }
  }
  // 3D cart path is built cleanly by HqCourseArch::BuildPath; never paint blurry terrain path patches.
  return { res, a, b, woodland };
}

/** The land that carries on past the edge: rings of points, each ring once round the hole. */
function apron(field: CourseField, heightAt: (x: number, z: number) => number, rings = APRON): { around: number; points: Float32Array } {
  const { minX, maxX, minZ, maxZ } = field.bounds;
  const STEP = 8;
  const edge: [number, number][] = [];
  const side = (ax: number, az: number, bx: number, bz: number): void => {
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / STEP));
    for (let i = 0; i < n; i++) edge.push([ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n]);
  };
  side(minX, minZ, maxX, minZ);
  side(maxX, minZ, maxX, maxZ);
  side(maxX, maxZ, minX, maxZ);
  side(minX, maxZ, minX, minZ);
  const [cx, cz] = [(minX + maxX) / 2, (minZ + maxZ) / 2];
  const [hw, hd] = [(maxX - minX) / 2, (maxZ - minZ) / 2];
  const points = new Float32Array(edge.length * rings.length * 3);
  let k = 0;
  for (const d of rings) {
    for (const [ex, ez] of edge) {
      const x = cx + ((ex - cx) * (hw + d)) / hw;
      const z = cz + ((ez - cz) * (hd + d)) / hd;
      const y0 = heightAt(ex, ez);
      // where the hole ends in open water the sea goes on; anywhere else the land rolls and climbs into ridges
      const isCoastal = field.theme === "cliff-coast" || field.theme === "pirate-island";
      const isHeath = field.theme === "old-heath";
      const isDino = field.theme === "dino-safari";
      const isMagic = field.theme === "magic-golf";
      const sea = y0 < field.waterLevel + (isCoastal ? 0.45 : 0.1);
      const isParkland = field.theme === "autumn-ridge";
      let far: number;
      if (sea) {
        far = field.waterLevel - 14;
      } else if (isCoastal) {
        // Coastal cliff headland: keep rocky bluff shoulder near the hole, then plunge steeply into open ocean!
        if (d >= 64) {
          far = field.waterLevel - 14;
        } else {
          const bluff = 1.6 * Math.sin(x * 0.025 + z * 0.019);
          far = Math.max(field.waterLevel + 1.2, y0 + bluff - d * 0.09);
        }
      } else if (isHeath) {
        // Körsbärsdalen (Sakura Valley): sweeping lush green spring-valley foothills & forested ridges rising smoothly behind the green & flanks
        const hSeed = field.hole.holeNumber * 1.91 + 0.8;
        const [tx, tz] = field.hole.teePos;
        const sinH = Math.sin(field.teeHeading);
        const cosH = Math.cos(field.teeHeading);
        const ahead = (x - tx) * sinH - (z - tz) * cosH;
        const side = (x - tx) * cosH + (z - tz) * sinH;
        const behindGreen = smooth(field.hole.distanceM * 0.35, field.hole.distanceM * 0.95 + 140, ahead);
        const flankBias = 0.58 + 0.42 * Math.sin(hSeed * 1.9 + side * 0.0036);
        const valleyWave =
          16.0 * Math.sin(x * 0.0058 + hSeed) * Math.cos(z * 0.0052 - hSeed * 0.6) +
          9.5 * Math.sin((x * 0.75 - z * 0.65) * 0.0105 + hSeed * 1.7) +
          4.2 * Math.cos((x + z) * 0.018 - hSeed);
        const crest = (22.0 + 40.0 * behindGreen) * flankBias + d * 0.11;
        far = Math.max(field.waterLevel + 2.0, y0 + crest + valleyWave);
      } else if (isDino || isMagic) {
        // Gentle rolling forested valley foothills (low & natural so real 3D LandscapePackOne / Snow_Mountain_Peak alpine horizon stays 100% unobstructed!)
        const hSeed = field.hole.holeNumber * (isDino ? 2.17 : 1.83) + 1.1;
        const gentleWave =
          5.5 * Math.sin(x * 0.0065 + hSeed) * Math.cos(z * 0.0058 - hSeed * 0.7) +
          2.8 * Math.sin((x * 0.8 - z * 0.6) * 0.012 + hSeed * 1.4);
        far = Math.max(field.waterLevel + 1.5, y0 + 4.0 + gentleWave + d * 0.025);
      } else if (isParkland) {
        const hSeed = field.hole.holeNumber * 1.73 + 0.6;
        const [tx, tz] = field.hole.teePos;
        const sinH = Math.sin(field.teeHeading);
        const cosH = Math.cos(field.teeHeading);
        const ahead = (x - tx) * sinH - (z - tz) * cosH;
        const side = (x - tx) * cosH + (z - tz) * sinH;
        // Sweeping Nordic mountain/parkland ridge rising 22-48m behind the green and rolling asymmetrically along flanks
        const behindGreen = smooth(field.hole.distanceM * 0.28, field.hole.distanceM * 0.92 + 120, ahead);
        const flankBias = 0.55 + 0.45 * Math.sin(hSeed * 2.1 + side * 0.0032);
        const ridgeWave =
          22.0 * Math.sin(x * 0.0052 + hSeed) * Math.cos(z * 0.0048 - hSeed * 0.7) +
          13.0 * Math.sin((x * 0.8 - z * 0.6) * 0.0095 + hSeed * 1.9) +
          5.5 * Math.cos((x + z) * 0.019 - hSeed);
        // Sweeping 65-125m Nordic forested ridge rising unmistakably behind the green & flanks (visible even on 550m par-5s!)
        const archOpen = field.hole.arch?.openness ?? 0.5;
        const ridgeScale = 1.15 - archOpen * 0.55;
        const crest = ((32.0 + 48.0 * behindGreen) * flankBias + d * 0.135) * ridgeScale;
        far = Math.max(field.waterLevel + 2.5, y0 + crest + ridgeWave);
      } else {
        const hills = 5 * Math.sin(x * 0.011 + 1.3) * Math.cos(z * 0.009) + 3 * Math.sin((x + z) * 0.021);
        far = Math.max(field.waterLevel + 1.5, y0 + hills + d * 0.035);
      }
      points[k++] = x;
      const blendDist = isCoastal ? (sea ? 18 : 130) : (isParkland || isHeath) ? 185 : 220;
      const ridge = d === 0 ? y0 : y0 + (far - y0) * smooth(0, blendDist, d);
      // The collision field extends up to 150 m past the grid. The distant
      // ridge must not rise through near woodland and bury collidable trees.
      if (rings === APRON) {
        points[k++] = ridge;
      } else {
        // Follow the measured collision ground to the last physical tree.
        // Roll the outer forest into the distant hills over several rings.
        // A single jump to the full ridge height exposes a steep bare wall.
        const near = heightAt(x, z);
        const fold = 4 * Math.sin(x * 0.027 + z * 0.023) + 3 * Math.cos(z * 0.057 - x * 0.011);
        const rise = Math.min(42, Math.max(8, (ridge - y0) * 0.52)) + fold;
        const shoulder = y0 + rise * smooth(60, 300, d);
        points[k++] = near + (shoulder - near) * smooth(152, 300, d);
      }
      points[k++] = z;
    }
  }
  return { around: edge.length, points };
}

/** Everything HQ needs to draw a hole. `key` names the hole and how it is dressed. */
export function buildHqHole(field: CourseField, key: string, o: HqHoleOptions): ArrayBuffer {
  const { hole, bounds, theme } = field;
  const arch = inferHoleArchitecture(hole, theme);
  const width = bounds.maxX - bounds.minX;
  const depth = bounds.maxZ - bounds.minZ;
  const nx = Math.ceil(width) + 1;
  const nz = Math.ceil(depth) + 1;
  const heights = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) {
    const z = bounds.minZ + (j / (nz - 1)) * depth;
    for (let i = 0; i < nx; i++) heights[j * nx + i] = field.sampleHeight(bounds.minX + (i / (nx - 1)) * width, z);
  }
  const beyond = (x: number, z: number) => Math.max(bounds.minX - x, x - bounds.maxX, bounds.minZ - z, z - bounds.maxZ);
  const pilot = theme === "autumn-ridge" && hole.holeNumber === 1 && !o.cartoon && !o.block;
  const summerStudy = pilot && !o.autumn && o.summerStudy === true;
  const { res, a, b, woodland } = surfaceMaps(field, o, summerStudy);
  const outerTrees = pilot && (o.autumn || summerStudy)
    ? o.collisionTrees?.filter(t => !t.trunkRadius && beyond(t.x, t.z) > 0) : undefined;
  const measured = !!outerTrees?.length;
  const rings = measured ? [...Array.from({ length: 24 }, (_, i) => i * 8), 202, 224, 252, 286, 330, 400, 490, 630, 820, 1100] : APRON;
  const land = apron(field, (x, z) => field.sampleHeight(x, z), rings);

  // ---- what grows ----
  const plan = planTrees(field);
  const radiiByPosition = new Map<string, number>();
  const fitted = new Map<string, TreeObstacleSpec>();
  if (pilot && field.ridgeStudy && (o.autumn || summerStudy)) {
    for (const tree of o.collisionTrees ?? []) if (!tree.trunkRadius) fitted.set(tree.x + "/" + tree.z, tree);
  }
  if (measured) {
    for (const tree of o.collisionTrees ?? []) {
      if (!tree.trunkRadius) radiiByPosition.set(tree.x + "/" + tree.z, tree.crownRadius);
    }
  }
  const collisionRadii: number[] = [];
  const plants: number[] = [];
  const add = (plant: (typeof HQ_PLANTS)[number], x: number, y: number, z: number, height: number, slim: number, rotY: number, lean: number, tint: Rgb, amount: number): void => {
    if (hole.skyIslands && !shelfSupports(x,z,hole.holeNumber)) return;
    const stem = fitted.get(x + "/" + z);
    if (stem) {
      plant = scanFamily(stem.crownRadius, stem.height, stem.conifer);
      height = stem.height;
      slim = stem.crownRadius / (height * CROWN_RATIO[plant]);
    }
    if (measured) collisionRadii.push(radiiByPosition.get(x + "/" + z) ?? 0);
    plants.push(HQ_PLANTS.indexOf(plant), x, y, z, height, slim, rotY, lean, tint[0], tint[1], tint[2], amount);
  };
  const coastal = plan.profile.flora === "coastal";
  const links = plan.profile.flora === "links";
  const leaves = (kind: "oak" | "maple" | "birch" | "spruce" | "palm", tint: number, dice: number): [Rgb, number] => {
    if (coastal) return [pick(CYPRESS, tint), 0.86];
    if (kind === "spruce") return [pick(SPRUCE, tint), 0.8];
    if (kind === "palm") return [pick(SUMMER, tint), 0.72];
    if (o.autumn && dice > 0.03) return [pick(AUTUMN[kind], tint), 0.86 + dice * 0.13];
    return [pick(SUMMER, tint), 0.85];
  };
  const shrubTint = (tint: number): Rgb => pick(links ? GORSE : coastal ? CYPRESS : o.autumn ? SHRUB_AUTUMN : SUMMER, tint);
  const scanned = (kind: TreeKind): kind is "oak" | "maple" | "birch" | "spruce" | "palm" => kind === "oak" || kind === "maple" || kind === "birch" || kind === "spruce" || kind === "palm";
  for (const t of plan.trees) {
    const hqKind = t.kind === "candy" ? "maple" : scanned(t.kind) ? t.kind : null;
    if (!hqKind) continue;
    const [tint, amount] = leaves(hqKind, t.tint, t.dice);
    add(hqKind, t.x, t.y, t.z, t.height, t.slim, t.rotY, coastal ? Math.abs(t.lean) + 0.08 : t.lean, tint, amount);
  }
  if (pilot && field.ridgeStudy && (o.autumn || summerStudy)) {
    for (const t of ridgeCanopy) {
      const kind = t.crownRadius > 3 ? "oak" : "birch";
      const [tint, amount] = leaves(kind, 0.48, 0.63);
      add(kind, t.x, field.sampleHeight(t.x, t.z), t.z, t.height, 1, (t.x * 2.39996 + t.z * 0.71) % (2 * Math.PI), 0, tint, amount);
    }
  }
  for (const s of plan.shrubs) add(s.kind, s.x, s.y, s.z, s.height, 1, s.rotY, 0, shrubTint(s.tint), s.kind === "bush" ? 0.55 : 0.8);

  // the woods (on a links: the gorse) beyond the edge, thinning outwards. They stand on the apron's own triangles.
  let seed = Math.max(1, (hole.holeNumber * 7919 + theme.length * 104729) % 2147483647);
  const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;

  // For autumn-ridge, tuck organic low bush/shrub clusters behind bunker lips, along tee rough banks, and in open rough drifts
  if (theme === "autumn-ridge") {
    const m: GroundMetrics = { fairwaySd: 0, greenNorm: 9, bunkerNorm: 9, teeSd: 9, waterNorm: 9 };
    const [tx, tz] = hole.teePos;
    const sinH = Math.sin(field.teeHeading);
    const cosH = Math.cos(field.teeHeading);
    const placeDecoCluster = (cx: number, cz: number, count: number, spread: number, minFw: number): void => {
      for (let c = 0; c < count; c++) {
        const ang = rnd() * Math.PI * 2;
        const r = c === 0 ? rnd() * 0.6 : 0.7 + rnd() * spread;
        const x = cx + Math.cos(ang) * r;
        const z = cz + Math.sin(ang) * r;
        if (x < bounds.minX + 2 || x > bounds.maxX - 2 || z < bounds.minZ + 2 || z > bounds.maxZ - 2) continue;
        field.surfaceMetrics(x, z, m);
        if (m.fairwaySd < minFw || m.greenNorm < 1.24 || m.bunkerNorm < 1.09 || m.waterNorm < 1.08 || m.teeSd < 2.2) continue;
        // Keep the direct tee-to-fairway launch window completely clear
        const ahead = (x - tx) * sinH - (z - tz) * cosH;
        const aside = Math.abs((x - tx) * cosH + (z - tz) * sinH);
        if (ahead > -2 && ahead < 52 && aside < 8.5) continue;
        const y = field.sampleHeight(x, z);
        if (y < field.waterLevel + 0.18) continue;
        const low = c > 0 || rnd() < 0.62;
        const h = low ? 0.95 + rnd() * 0.85 : 1.65 + rnd() * 1.25;
        // Mix rich sunlit olive-green bushes (Whispering Pines look!) with warm autumn shrubs
        const richGreen: Rgb = [0.048 + rnd() * 0.025, 0.098 + rnd() * 0.032, 0.022 + rnd() * 0.012];
        const col = rnd() < 0.62 ? richGreen : shrubTint(rnd());
        add(low ? "bush" : "shrub", x, y - 0.06, z, h, 0.85 + rnd() * 0.35, rnd() * 6.283, 0, col, low ? 0.68 : 0.78);
      }
    };
    // 1) Organic bush accents nestled around bunker backs & shoulders
    for (const b of hole.bunkers) {
      const clB = field.closestOnCenterline(b.x, b.z);
      const outX = b.x - clB.alongX;
      const outZ = b.z - clB.alongZ;
      const outLen = Math.hypot(outX, outZ) || 1;
      const bx = b.x + (outX / outLen) * (Math.max(b.rx, b.rz) * 1.24 + 1.4);
      const bz = b.z + (outZ / outLen) * (Math.max(b.rx, b.rz) * 1.24 + 1.4);
      placeDecoCluster(bx, bz, 2 + Math.floor(rnd() * 3), 2.8, 2.2);
    }
    // 2) Foreground rough bush clusters framing the tee-to-fairway view (like Whispering Pines!)
    for (let k = 0; k < 18; k++) {
      const fwd = 11 + rnd() * 68;
      const sideSign = k % 2 === 0 ? -1 : 1;
      const lat = sideSign * (9.5 + rnd() * 19);
      const x = tx + sinH * fwd + cosH * lat;
      const z = tz - cosH * fwd + sinH * lat;
      placeDecoCluster(x, z, 3 + Math.floor(rnd() * 3), 3.2, 2.2);
    }
    // 2b) Lakeside golden/crimson autumn bush clusters hugging water banks
    for (const wh of hole.waterHazards) {
      const bankClusters = arch.zone === "mirror-lake" ? 14 : 8;
      for (let k = 0; k < bankClusters; k++) {
        const ang = (k / bankClusters) * Math.PI * 2 + rnd() * 0.4;
        const rot = wh.rot ?? 0;
        const lx = Math.cos(ang) * (wh.rx * (1.12 + rnd() * 0.25));
        const lz = Math.sin(ang) * (wh.rz * (1.12 + rnd() * 0.25));
        const bx = wh.x + lx * Math.cos(rot) - lz * Math.sin(rot);
        const bz = wh.z + lx * Math.sin(rot) + lz * Math.cos(rot);
        placeDecoCluster(bx, bz, 2 + Math.floor(rnd() * 3), 2.6, 2.4);
      }
    }
    // 3) Midground rough bush clusters along the hole
    for (let k = 0; k < 26; k++) {
      const fwd = 70 + rnd() * Math.min(hole.distanceM * 0.78, 280);
      const sideSign = rnd() < 0.5 ? -1 : 1;
      const lat = sideSign * (12 + rnd() * 28);
      const x = tx + sinH * fwd + cosH * lat;
      const z = tz - cosH * fwd + sinH * lat;
      placeDecoCluster(x, z, 2 + Math.floor(rnd() * 3), 3.6, 3.0);
    }
  }

  // Giant Garden in Unreal HQ: towering ancient botanical trees (32-54m) & lush giant ferns framing the fairways so the golfer feels ant-sized!
  if (theme === "giant-garden") {
    const m: GroundMetrics = { fairwaySd: 0, greenNorm: 9, bunkerNorm: 9, teeSd: 9, waterNorm: 9 };
    const [tx, tz] = hole.teePos;
    const sinH = Math.sin(field.teeHeading);
    const cosH = Math.cos(field.teeHeading);
    const giantKinds: ("oak" | "maple" | "birch" | "spruce")[] = ["oak", "maple", "birch", "spruce"];
    for (let k = 0; k < 220; k++) {
      const x = bounds.minX + 6 + rnd() * (width - 12);
      const z = bounds.minZ + 6 + rnd() * (depth - 12);
      field.surfaceMetrics(x, z, m);
      if (m.fairwaySd < 9.5 || m.greenNorm < 1.35 || m.bunkerNorm < 1.2 || m.waterNorm < 1.12 || m.teeSd < 6.0) continue;
      const ahead = (x - tx) * sinH - (z - tz) * cosH;
      const aside = Math.abs((x - tx) * cosH + (z - tz) * sinH);
      if (ahead > -4 && ahead < 60 && aside < 13) continue;
      const y = field.sampleHeight(x, z);
      if (y < field.waterLevel + 0.35) continue;
      const kind = giantKinds[Math.floor(rnd() * giantKinds.length)];
      const [col, amt] = leaves(kind, rnd(), rnd());
      add(kind, x, y - 0.8, z, 32 + rnd() * 24, 1.05 + rnd() * 0.25, rnd() * 6.283, (rnd() - 0.5) * 0.06, col, amt);
      // Tuck 2 giant fern/bush clusters around the base of each towering tree
      for (let b = 0; b < 2; b++) {
        const ang = rnd() * 6.283;
        const bx = x + Math.cos(ang) * (3.5 + rnd() * 5.0);
        const bz = z + Math.sin(ang) * (3.5 + rnd() * 5.0);
        if (bx < bounds.minX + 3 || bx > bounds.maxX - 3 || bz < bounds.minZ + 3 || bz > bounds.maxZ - 3) continue;
        field.surfaceMetrics(bx, bz, m);
        if (m.fairwaySd < 4.5 || m.greenNorm < 1.25 || m.bunkerNorm < 1.1 || m.waterNorm < 1.05 || m.teeSd < 4.0) continue;
        const by = field.sampleHeight(bx, bz);
        if (by < field.waterLevel + 0.2) continue;
        add(b === 0 ? "shrub" : "bush", bx, by - 0.1, bz, 3.2 + rnd() * 2.8, 1.15, rnd() * 6.283, 0, shrubTint(rnd()), 0.78);
      }
    }
  }

  const baseMix = plan.profile.mix.filter((k) => scanned(k.kind));
  const mix =
    baseMix.length > 0 ? baseMix
    : theme === "candy-land" ? [{ kind: "maple" as const, share: 1, height: [20, 34] as [number, number] }]
    : theme === "giant-garden" ? [
        { kind: "oak" as const, share: 0.35, height: [36, 58] as [number, number] },
        { kind: "maple" as const, share: 0.25, height: [34, 54] as [number, number] },
        { kind: "birch" as const, share: 0.20, height: [30, 48] as [number, number] },
        { kind: "spruce" as const, share: 0.20, height: [40, 62] as [number, number] },
      ]
    : (theme === "block-kingdom" || theme === "block-valley") ? [
        { kind: "oak" as const, share: 0.45, height: [22, 34] as [number, number] },
        { kind: "spruce" as const, share: 0.35, height: [24, 38] as [number, number] },
        { kind: "birch" as const, share: 0.20, height: [20, 30] as [number, number] },
      ]
    : baseMix;
  const outerScale = Math.max(0.24, Math.min(1.05, 1.18 - arch.openness * 1.02));
  const outerCount =
    theme === "space-hop" ? 0
    : theme === "robot-golf" ? Math.round(1150 * outerScale)
    : theme === "giant-garden" ? Math.round(2400 * outerScale)
    : (theme === "block-kingdom" || theme === "block-valley") ? Math.round(1500 * outerScale)
    : theme === "autumn-ridge" ? Math.round(3800 * outerScale)
    : (theme === "old-heath" || theme === "dino-safari" || theme === "magic-golf") ? Math.round(3400 * outerScale)
    : theme === "candy-land" ? Math.round(2800 * outerScale)
    : (theme === "pirate-island" || theme === "horse-golf" || theme === "zombie-garden") ? Math.round(2200 * outerScale)
    : OUTER_PLANTS;
  // Place physical obstacles first. Keep distant decoration behind their band.
  for (const tree of outerTrees ?? []) {
    const kind = tree.conifer ? "spruce" : tree.crownRadius / tree.height < 0.3 ? "birch" : "oak";
    const [colour, amount] = leaves(kind, rnd(), rnd());
    add(kind, tree.x, field.sampleHeight(tree.x, tree.z), tree.z, tree.height,
      tree.crownRadius / (tree.height * CROWN_RATIO[kind]), rnd() * 6.283, 0, colour, amount);
  }
  if (measured) {
    // Woodland islands, with smaller trees on the exposed margins. Plant
    // directly on the same pair of triangles built by AHqWorld::BuildGround.
    // The first decorative ring starts beyond all collidable trees.
    const start = rings.findIndex(d => d > 150);
    const point = (r: number, index: number, c: number) => land.points[(r * land.around + index % land.around) * 3 + c];
    for (let group = 0; group < 174; group++) {
      const centre = rnd() * land.around;
      const row = start + 0.8 + rnd() ** 1.65 * 7;
      const kind = (["spruce", "maple", "oak", "birch"] as const)[Math.floor(rnd() * 4)];
      const size = 17 + 14 * rnd();
      const count = 5 + Math.floor(rnd() * 7);
      for (let j = 0; j < count; j++) {
        const a = j * 2.39996 + group, radius = Math.sqrt(j / count);
        const along = (centre + Math.cos(a) * radius * 2.9 + land.around) % land.around;
        const radial = row + Math.sin(a) * radius * 0.8;
        const i = Math.floor(along), r = Math.floor(radial);
        const u = along - i, v = radial - r;
        const sample = (c: number) => {
          const b = point(r, i + 1, c), d = point(r + 1, i, c);
          return u + v <= 1 ? point(r, i, c) * (1 - u - v) + b * u + d * v
            : point(r + 1, i + 1, c) * (u + v - 1) + b * (1 - v) + d * (1 - u);
        };
        const x = sample(0), y = sample(1), z = sample(2);
        if (y < field.waterLevel + 0.8) continue;
        const [colour, amount] = leaves(kind, rnd(), rnd());
        add(kind, x, y, z, size * (1.24 - 0.54 * radius) * (0.85 + rnd() * 0.38),
          0.89 + rnd() * 0.25, rnd() * Math.PI * 2, 0, colour, amount);
      }
    }
  }
  for (let i = 0; !measured && i < outerCount; i++) {
    const ring = Math.min(APRON.length - 4, 1 + Math.floor(rnd() * rnd() * (APRON.length - 3)));
    const at = Math.floor(rnd() * land.around);
    const [u, v] = [rnd(), rnd()];
    const p = (r: number, n: number, c: number): number => land.points[(r * land.around + (n % land.around)) * 3 + c];
    const spot = [0, 1, 2].map((c) => (p(ring, at, c) * (1 - u) + p(ring, at + 1, c) * u) * (1 - v) + (p(ring + 1, at, c) * (1 - u) + p(ring + 1, at + 1, c) * u) * v);
    const [x, y, z] = spot;
    if (y < field.waterLevel + 0.8) continue;
    const [tint, dice, r] = [rnd(), rnd(), rnd()];
    if (mix.length === 0) {
      add("shrub", x, y - 0.1, z, 1.4 + r * 1.8, 1, rnd() * 6.283, 0, shrubTint(tint), 0.8);
      continue;
    }
    let left = rnd() * mix.reduce((s, k) => s + k.share, 0);
    const spec = mix.find((k) => (left -= k.share) <= 0) ?? mix[0];
    const kind = spec.kind as "oak" | "maple" | "birch" | "spruce" | "palm";
    const [colour, amount] = leaves(kind, tint, dice);
    const farBoost = (theme === "autumn-ridge" || theme === "old-heath" || theme === "dino-safari" || theme === "magic-golf") && ring >= 3 ? 1.28 + ring * 0.08 : 1.0;
    add(kind, x, y - 0.5, z, (spec.height[0] + (spec.height[1] - spec.height[0]) * r) * farBoost, 0.92 + rnd() * 0.22, rnd() * 6.283, 0, colour, amount);
  }

  const parts: { name: keyof HqHoleHead["blobs"]; data: Float32Array | Uint8Array }[] = [
    { name: "heights", data: heights },
    { name: "surfaceA", data: a },
    { name: "surfaceB", data: b },
    { name: "apron", data: land.points },
    { name: "plants", data: new Float32Array(plants) },
  ];
  if (woodland) parts.push({ name: "woodland", data: woodland });
  const blobs = {} as HqHoleHead["blobs"];
  let size = 0;
  for (const p of parts) {
    blobs[p.name] = { at: size, count: p.data.length, type: p.data instanceof Uint8Array ? "u8" : "f32" };
    size += Math.ceil(p.data.byteLength / 4) * 4;
  }
  const [px, pz] = field.pinPos;
  const [tx, tz] = hole.teePos;
  const tees: HqTeeMarker[] = [];
  for (const ft of field.forwardTees) {
    tees.push({
      id: ft.id,
      x: ft.x,
      y: field.sampleHeight(ft.x, ft.z),
      z: ft.z,
      heading: Math.atan2(ft.tx, -ft.tz),
      ahead: 1,
    });
  }
  if (o.extraTees) {
    for (const et of o.extraTees) {
      if (Math.hypot(et.x - tx, et.z - tz) < 6) continue;
      if (tees.some((p) => Math.hypot(p.x - et.x, p.z - et.z) < 5)) continue;
      tees.push(et);
    }
  }
  const bridgeSpan = courseBridgeSpan(field);
  const strategicTrees = placeStrategicTrees(field)
    .filter((st) => st !== null)
    .map((st) => ({ x: st.x, y: st.y, z: st.z, height: st.height, kind: st.sentKind }));
  const setPieceSpots = placeSetPieces(field).pillars.map((p) => ({ x: Math.round(p.x * 10) / 10, z: Math.round(p.z * 10) / 10, r: Math.round(p.radius * 10) / 10 }));
  // Terrain benches use the tangent of the fairway. The initial shot can aim
  // elsewhere, even from the very same spot. Share one pair for coincident tees.
  const playerTees: HqTeeMarker[] = [];
  if (o.block || o.cartoon) {
    for (const start of o.extraTees ?? []) {
      if (playerTees.some(t => Math.hypot(t.x - start.x, t.z - start.z) < 0.1)) continue;
      playerTees.push({ ...start, ahead: 0.25 });
    }
  }
  const head: HqHoleHead = {
    v: HQ_VERSION,
    key,
    skyWide: o.studyRoutes && hole.skyIslands ? routesFor(hole.holeNumber)[0] : undefined,
    skyHigh: o.studyRoutes && hole.skyIslands ? routesFor(hole.holeNumber)[1] : undefined,
    course: theme,
    hole: hole.holeNumber,
    par: hole.par,
    autumn: o.autumn,
    ...(!o.block && !o.cartoon ? { seasonDesign: seasonDesign(theme, o.autumn) } : {}),
    ...(o.block ? { block: true } : {}),
    ...(o.cartoon ? { cartoon: true } : {}),
    arch,
    timeOfDay: o.timeOfDay,
    sun: [o.sun.x, o.sun.y, o.sun.z],
    rect: { minX: bounds.minX, minZ: bounds.minZ, width, depth },
    grid: { nx, nz },
    surface: { res, fringeNorm: 2.3 / hole.greenRadius },
    apron: { around: land.around, rings: rings.length, ...(measured ? { measured: true } : {}) },
    waterLevel: field.waterLevel,
    tee: [tx, field.sampleHeight(tx, tz), tz],
    teeHeading: field.teeHeading,
    pin: [px, field.sampleHeight(px, pz), pz],
    tees,
    ...(playerTees.length ? { playerTees } : {}),
    ...(bridgeSpan ? { bridge: bridgeSpan } : {}),
    ...(strategicTrees.length ? { strategicTrees } : {}),
    ...(setPieceSpots.length ? { setPieces: setPieceSpots } : {}),
    plants: HQ_PLANTS,
    // Heights (and plant/tee/pin y) already include the Unreal terrain sculpt; Unreal must not sculpt again.
    ...(sculptEnabledForTheme(theme) && !o.block ? { heightsSculpted: true } : {}),
    plantFloats: HQ_PLANT_FLOATS,
    ...(measured ? { collisionRadii } : {}),
    ...(summerStudy ? { summerStudy } : {}),
    blobs,
  };
  let text = JSON.stringify(head);
  while (new TextEncoder().encode(text).length % 4) text += " ";
  const json = new TextEncoder().encode(text);
  const out = new ArrayBuffer(8 + json.length + size);
  const bytes = new Uint8Array(out);
  bytes.set([0x53, 0x57, 0x48, 0x51]);
  new DataView(out).setUint32(4, json.length, true);
  bytes.set(json, 8);
  for (const p of parts) {
    const blob = blobs[p.name];
    if (!blob) throw new Error("Missing HQ blob " + p.name);
    bytes.set(new Uint8Array(p.data.buffer, p.data.byteOffset, p.data.byteLength), 8 + json.length + blob.at);
  }
  return out;
}

/** One picture of the round, as HQ is to draw it (metres, the game's axes). */
export type HqFrame = {
  /** seconds on the game's clock */
  t: number;
  ball: [number, number, number];
  ballR: number;
  flying: boolean;
  cam: [number, number, number];
  look: [number, number, number];
  /** the camera's opening from top to bottom (degrees) */
  fov: number;
  /** true while the hole flyover runs, so Unreal can hide trees that block the view */
  flyover?: boolean;
  blockMotion?: boolean;
  blockArrival?: boolean;
  blockBurst?: { id: number; kind: string; at: number[]; speed: number };
  /** the wind: where it blows (radians, 0 = away along -z) and how hard (m/s) */
  wind: [number, number];
  /** lines for the corner of the picture */
  title: string;
  info: string;
  toPin: number;
  /** the last shot */
  shot: string;
  /** a call-out in the middle of the picture, while it shows */
  callout: string;
  /** the round is over: the score is shown in the game's own window */
  over: boolean;
  /** UI language ("sv" | "en") */
  lang?: "sv" | "en";
  /** Course & round header details */
  course?: string;
  holeNum?: number;
  par?: number;
  stroke?: number;
  player?: string;
  toPar?: number;
  season?: string;
  /** Lie, club, plays-like & aim */
  lie?: string;
  club?: string;
  playsLike?: number;
  elevM?: number;
  aimHeading?: number;
  aimOffsetDeg?: number;
  /** Putting view & green grid */
  putting?: boolean;
  greenGrid?: boolean;
  puttAimOffsetM?: number;
  /** Shot telemetry (shown during flight & after landing) */
  tel?: {
    carry: number;
    total: number;
    ballSpd: number;
    launch: number;
    spin: number;
    peak: number;
    offline: number;
  };
  /** Active player's scorecard */
  card?: {
    pars: number[];
    scores: number[];
    holeIdx: number;
    totalStrokes: number;
    toPar: number;
  };
  fade?: number;
  /** World-locked markers Unreal HQ draws on its own rendered frame (game axes, metres). */
  markers?: {
    pin?: { x: number; y: number; z: number; baseY: number; distText: string; elevText: string; elevDir: number };
    aim?: { x: number; y: number; z: number; age: number; distText: string; elevText: string; elevDir: number; remainText?: string };
  };
  /** Optional live dynamic prop transforms for Unreal HQ mini-games (goalkeeper, pins, windmill, boss). */
  mgProps?: HqMgProp[];
  /** Optional real-time voxel deltas & explosions for Blockkaos Trilogy in Unreal HQ. */
  voxel?: {
    aim?: number[];
    collapse?: boolean;
    removed?: number[];
    kids?: boolean;
    /** Story chapter animation: [idx, x, y, z, rotZ, sx, sy, sz] per voxel; Unreal moves that voxel instance. */
    moved?: number[];
    explosions?: Array<{ x: number; y: number; z: number; r: number; p: number; kind: string; color?: number }>;
    mobs?: number[];
    charge?: { x: number; y: number; z: number; t: number } | null;
  };
};

export type HqMgProp = {
  id: string;
  x: number;
  y: number;
  z: number;
  rx?: number;
  ry?: number;
  rz?: number;
  sx?: number;
  sy?: number;
  sz?: number;
  visible?: boolean;
  state?: string;
};

/** What a game must offer to be drawn by HQ. */
export type HqSource = {
  /** Names the hole on show and its look, or null when this game (or this look) is not drawn by HQ. */
  hqKey(): string | null;
  /** A previously shown scene that can receive this stage's frame deltas in place. */
  hqResidentKey?(): string | null;
  hqHole(): ArrayBuffer;
  /** Non-consuming status for modes whose frames drain one-shot events. */
  hqOver?(): boolean;
  hqFrame(): HqFrame;
};
