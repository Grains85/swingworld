import type { FantasyHoleMeta } from "../fantasyHud";
import type { VisualStyle } from "./golfLaunchOptions";

export type CourseSurface =
  | "tee"
  | "fairway"
  /** The first cut (semiruff): the band of slightly longer grass between fairway and rough. */
  | "semi"
  | "fringe"
  | "green"
  | "bunker"
  | "rough"
  | "water"
  | "cliff";

export type CourseThemeId =
  | "magic-golf"
  | "dino-safari"
  | "pirate-island"
  | "space-hop"
  | "candy-land"
  | "block-valley"
  | "zombie-garden"
  | "giant-garden"
  | "horse-golf"
  | "robot-golf"
  | "autumn-ridge"
  | "cliff-coast"
  | "old-heath"
  | "block-kingdom";

/**
 * Courses that have one look only: the Block Worlds are made of blocks, and Jätteträdgården is
 * drawn (its plants are flowers and grass blades the size of trees, which only that look has).
 */
export function onlyLookOf(theme: string): VisualStyle | null {
  if (theme === "block-valley" || theme === "block-kingdom") return "block";
  if (theme === "giant-garden") return "cartoon";
  return null;
}

export type BunkerSpec = {
  x: number;
  z: number;
  rx: number;
  rz: number;
  rot?: number;
  depth?: number;
};

export type WaterHazardSpec = {
  x: number;
  z: number;
  rx: number;
  rz: number;
  rot?: number;
  kind?: "pond" | "stream" | "bay" | "river" | "chasm" | "lava";
};

export type StrategicTreeSpec = {
  x: number;
  z: number;
  height: number;
  kind?: string;
  role?: "dogleg-elbow" | "split-fairway" | "green-guard" | "vista-frame";
};

export type ElevationFeature = {
  x: number;
  z: number;
  radius: number;
  height: number;
};

export type CourseFeatureKind =
  | "mushroom"
  | "rainbow"
  | "treasure"
  | "dino-grazer"
  | "dino-egg"
  | "dino-tall"
  | "barrel"
  | "warp-ring"
  | "asteroid"
  | "ufo"
  | "pinata"
  | "candy-ramp"
  | "gummy-bumper"
  | "slime-pad"
  | "tnt-block"
  | "crystal-boost"
  | "voxel-mob"
  | "sunflower"
  | "watering-can"
  | "hedgehog"
  | "sleepy-zombie"
  | "horse-jump"
  | "golden-apple"
  | "horse-friend"
  | "wacky-robot"
  | "robot-booster"
  | "robot-battery"
  | "garden-ladybug"
  | "garden-snail"
  | "garden-sprinkler";

export type CourseFeatureSpec = {
  kind: CourseFeatureKind;
  x: number;
  z: number;
  yOffset?: number;
  radius?: number;
  width?: number;
  length?: number;
  rot?: number;
  color?: string;
  label?: string;
};

export type SignatureLandmarkKind =
  | "castle"
  | "volcano"
  | "galleon"
  | "lighthouse"
  | "saturn-dome"
  | "cream-peaks"
  | "waterfall"
  | "windmill"
  | "voxel-village"
  | "star-gate"
  | "garden-house"
  | "haunted-mansion"
  | "swedish-stable"
  | "robot-factory"
  | "royal-castle"
  | "royal-bridge"
  | "desert-pyramid"
  | "dragon-crag"
  | "heath-clubhouse"
  | "cliff-lighthouse"
  | "garden-flowerpot"
  | "garden-watering-can"
  | "garden-gnome"
  | "garden-wellies"
  | "garden-picnic-table"
  | "garden-shed"
  | "garden-birdbath";

export type GolfHoleSpec = FantasyHoleMeta & {
  holeNumber: number; // 1..18
  par: 3 | 4 | 5;
  teePos: [number, number];
  greenPos: [number, number];
  pinOffset?: [number, number];
  greenRadius: number;
  fairwayWidth: number;
  /** Centerline waypoints from tee to green (supports straight, doglegs, S-curves). */
  waypoints: [number, number][];
  teeElevation: number;
  greenElevation: number;
  hillAmplitude: number;
  bunkers: BunkerSpec[];
  waterHazards: WaterHazardSpec[];
  mounds?: ElevationFeature[];
  strategicTrees?: StrategicTreeSpec[];
  features: CourseFeatureSpec[];
  hasBridge?: boolean;
  bridgePos?: [number, number];
  signatureLandmark?: SignatureLandmarkKind;
  /** Optional coastal/canyon mode where outer terrain drops into sea/chasm. */
  coastal?: boolean;
  /** Water surface elevation (defaults to -1.2). */
  waterLevel?: number;
  /** Optional architectural terrain silhouette overriding the course default. */
  terrainLayout?: TerrainLayoutMode;
  /** Optional vegetation distribution style overriding the course default. */
  foliageLayout?: FoliageLayoutMode;
  /** Data-driven hole architecture & uniqueness spec (100-course rulebook). */
  arch?: import("./courseArchitecture").HoleArchitectureSpec;
  /** Block World courses: what kind of block landscape surrounds the hole (see blockField.ts). */
  blockBiome?: import("./blockField").BlockBiome;
  /** Block World courses: how far the tee stands above the start of the fairway, on its own tower. */
  blockTower?: number;
};

export type TerrainLayoutMode =
  | "valley"
  | "open-links"
  | "open-meadow"
  | "coastal-left"
  | "coastal-right"
  | "ridge-drop"
  | "island-atoll"
  | "canyon-chasm"
  | "courtyard"
  | "asymmetric-left"
  | "asymmetric-right";

export type FoliageLayoutMode =
  | "clustered-parkland"
  | "open-links"
  | "open-meadow"
  | "coastal-cliff-left"
  | "coastal-cliff-right"
  | "asymmetric-left"
  | "asymmetric-right"
  | "island-archipelago"
  | "orbital-void"
  | "industrial-yard";

export type CourseLayoutProfile = {
  terrain: TerrainLayoutMode;
  foliage: FoliageLayoutMode;
};

/** Resolve the architectural terrain + foliage layout for a given course & hole. */
export function resolveCourseLayout(theme: CourseThemeId, hole: GolfHoleSpec): CourseLayoutProfile {
  let terrain: TerrainLayoutMode = "valley";
  let foliage: FoliageLayoutMode = "clustered-parkland";

  switch (theme) {
    case "old-heath":
      terrain = "valley";
      foliage = hole.holeNumber % 2 === 1 ? "asymmetric-right" : "clustered-parkland";
      break;
    case "cliff-coast": {
      if (hole.coastal) {
        const avgWaterX = hole.waterHazards.length > 0
          ? hole.waterHazards.reduce((s, w) => s + w.x, 0) / hole.waterHazards.length
          : 20;
        const leftSea = avgWaterX < 0;
        terrain = leftSea ? "coastal-left" : "coastal-right";
        foliage = leftSea ? "coastal-cliff-left" : "coastal-cliff-right";
      } else {
        terrain = hole.holeNumber % 2 === 1 ? "asymmetric-right" : "asymmetric-left";
        foliage = hole.holeNumber % 2 === 1 ? "asymmetric-right" : "asymmetric-left";
      }
      break;
    }
    case "autumn-ridge":
      terrain = "ridge-drop";
      foliage = hole.holeNumber % 2 === 1 ? "asymmetric-right" : "clustered-parkland";
      break;
    case "pirate-island":
      terrain = "island-atoll";
      foliage = "island-archipelago";
      break;
    case "space-hop":
      terrain = "canyon-chasm";
      foliage = "orbital-void";
      break;
    case "block-kingdom":
      terrain = hole.coastal ? "coastal-right" : (hole.holeNumber % 2 === 1 ? "asymmetric-left" : "asymmetric-right");
      foliage = hole.holeNumber % 2 === 1 ? "asymmetric-left" : "asymmetric-right";
      break;
    case "block-valley":
      terrain = "canyon-chasm";
      foliage = hole.holeNumber % 2 === 1 ? "asymmetric-right" : "asymmetric-left";
      break;
    case "dino-safari":
      terrain = "ridge-drop";
      foliage = hole.holeNumber % 2 === 1 ? "asymmetric-left" : "asymmetric-right";
      break;
    case "magic-golf":
      terrain = "valley";
      foliage = "clustered-parkland";
      break;
    case "candy-land":
      terrain = "island-atoll";
      foliage = "clustered-parkland";
      break;
    case "zombie-garden":
      terrain = "open-meadow";
      foliage = "open-meadow";
      break;
    case "giant-garden":
      // a lawn: gentle, open ground with the giant plants standing in beds and clumps beside it
      terrain = "open-meadow";
      foliage = hole.holeNumber % 2 === 1 ? "clustered-parkland" : "asymmetric-right";
      break;
    case "horse-golf":
      terrain = "open-meadow";
      foliage = "open-meadow";
      break;
    case "robot-golf":
      terrain = "courtyard";
      foliage = "industrial-yard";
      break;
  }

  return {
    terrain: hole.terrainLayout ?? terrain,
    foliage: hole.foliageLayout ?? foliage,
  };
}

export type CoursePalette = {
  fairwayLight: [number, number, number];
  fairwayDark: [number, number, number];
  greenLight: [number, number, number];
  greenDark: [number, number, number];
  fringe: [number, number, number];
  teeLight: [number, number, number];
  teeDark: [number, number, number];
  roughLight: [number, number, number];
  roughDark: [number, number, number];
  bunkerLight: [number, number, number];
  bunkerDark: [number, number, number];
  cliff: [number, number, number];
  shore: [number, number, number];
  waterColor: number;
  waterDeepColor: number;
  waterEmissive: number;
  waterEmissiveIntensity: number;
  waterOpacity: number;
  waterRoughness: number;
  fogColor: number;
  fogDensity: number;
  fogNear: number;
  fogFar: number;
  skyTop: number;
  skyHorizon: number;
  skyBottom: number;
  horizonUrl: string;
  sunColor: number;
  sunIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  flagColor: number;
  flagStripeColor?: number;
  teeMarkerColor: number;
  fairwayPattern?: "stripes" | "checker";
  bridgeStyle: "stone" | "timber" | "energy" | "wafer" | "voxel" | "picket" | "steel";
};

export const COURSE_PALETTES: Record<CourseThemeId, CoursePalette> = {
  "magic-golf": {
    fairwayLight: [0.28, 0.72, 0.24],
    fairwayDark: [0.19, 0.56, 0.18],
    greenLight: [0.35, 0.80, 0.29],
    greenDark: [0.27, 0.68, 0.24],
    fringe: [0.21, 0.59, 0.20],
    teeLight: [0.31, 0.74, 0.26],
    teeDark: [0.23, 0.62, 0.21],
    roughLight: [0.15, 0.44, 0.15],
    roughDark: [0.09, 0.31, 0.11],
    bunkerLight: [0.93, 0.86, 0.68],
    bunkerDark: [0.75, 0.65, 0.46],
    cliff: [0.43, 0.45, 0.50],
    shore: [0.80, 0.74, 0.56],
    waterColor: 0x1da8d4,
    waterDeepColor: 0x0b5d8a,
    waterEmissive: 0x083b5c,
    waterEmissiveIntensity: 0.12,
    waterOpacity: 0.88,
    waterRoughness: 0.1,
    fogColor: 0xbce3ff,
    fogDensity: 0.0016,
    fogNear: 155,
    fogFar: 380,
    skyTop: 0x1e6fd9,
    skyHorizon: 0xcbe9ff,
    skyBottom: 0x3b6e38,
    horizonUrl: "/assets/vistas/magic-golf.webp",
    sunColor: 0xfff3d4,
    sunIntensity: 3.15,
    hemiSky: 0xa6dcff,
    hemiGround: 0x356430,
    hemiIntensity: 0.92,
    flagColor: 0xf43f5e,
    teeMarkerColor: 0xfacc15,
    bridgeStyle: "stone",
  },
  "dino-safari": {
    fairwayLight: [0.32, 0.68, 0.20],
    fairwayDark: [0.21, 0.52, 0.15],
    greenLight: [0.39, 0.76, 0.25],
    greenDark: [0.30, 0.64, 0.20],
    fringe: [0.22, 0.54, 0.16],
    teeLight: [0.34, 0.69, 0.22],
    teeDark: [0.25, 0.56, 0.17],
    roughLight: [0.13, 0.39, 0.12],
    roughDark: [0.08, 0.26, 0.09],
    bunkerLight: [0.87, 0.77, 0.54],
    bunkerDark: [0.66, 0.55, 0.36],
    cliff: [0.30, 0.26, 0.24],
    shore: [0.70, 0.60, 0.42],
    waterColor: 0x17a59d,
    waterDeepColor: 0x0b5861,
    waterEmissive: 0x07363b,
    waterEmissiveIntensity: 0.12,
    waterOpacity: 0.89,
    waterRoughness: 0.12,
    fogColor: 0xc2e2cc,
    fogDensity: 0.0017,
    fogNear: 150,
    fogFar: 370,
    skyTop: 0x2578b8,
    skyHorizon: 0xd8edd4,
    skyBottom: 0x2e5026,
    horizonUrl: "/assets/vistas/dino-safari.webp",
    sunColor: 0xffe4b3,
    sunIntensity: 3.3,
    hemiSky: 0xbce6d2,
    hemiGround: 0x355422,
    hemiIntensity: 0.88,
    flagColor: 0xf97316,
    teeMarkerColor: 0xef4444,
    bridgeStyle: "timber",
  },
  "pirate-island": {
    fairwayLight: [0.33, 0.72, 0.23],
    fairwayDark: [0.23, 0.57, 0.18],
    greenLight: [0.40, 0.79, 0.28],
    greenDark: [0.32, 0.68, 0.23],
    fringe: [0.26, 0.60, 0.20],
    teeLight: [0.36, 0.74, 0.25],
    teeDark: [0.27, 0.61, 0.20],
    roughLight: [0.20, 0.48, 0.16],
    roughDark: [0.13, 0.35, 0.12],
    bunkerLight: [0.97, 0.91, 0.75],
    bunkerDark: [0.82, 0.73, 0.54],
    cliff: [0.46, 0.42, 0.36],
    shore: [0.95, 0.88, 0.68],
    waterColor: 0x10b9d4,
    waterDeepColor: 0x075687,
    waterEmissive: 0x073e5c,
    waterEmissiveIntensity: 0.15,
    waterOpacity: 0.89,
    waterRoughness: 0.09,
    fogColor: 0xb8e6fc,
    fogDensity: 0.0015,
    fogNear: 165,
    fogFar: 410,
    skyTop: 0x1374d4,
    skyHorizon: 0xc2ecff,
    skyBottom: 0x1a7f9c,
    horizonUrl: "/assets/vistas/pirate-island.webp",
    sunColor: 0xfff3d0,
    sunIntensity: 3.35,
    hemiSky: 0x8cdbff,
    hemiGround: 0x456e3b,
    hemiIntensity: 0.96,
    flagColor: 0x1e293b,
    flagStripeColor: 0xfacc15,
    teeMarkerColor: 0xf59e0b,
    bridgeStyle: "timber",
  },
  "space-hop": {
    fairwayLight: [0.18, 0.68, 0.56],
    fairwayDark: [0.12, 0.51, 0.45],
    greenLight: [0.24, 0.80, 0.66],
    greenDark: [0.18, 0.66, 0.55],
    fringe: [0.14, 0.55, 0.48],
    teeLight: [0.22, 0.72, 0.60],
    teeDark: [0.15, 0.56, 0.50],
    roughLight: [0.24, 0.27, 0.38],
    roughDark: [0.15, 0.18, 0.28],
    bunkerLight: [0.58, 0.63, 0.76],
    bunkerDark: [0.38, 0.42, 0.55],
    cliff: [0.20, 0.23, 0.35],
    shore: [0.26, 0.44, 0.64],
    waterColor: 0x3b82f6,
    waterDeepColor: 0x1d1b4b,
    waterEmissive: 0x38bdf8,
    waterEmissiveIntensity: 0.48,
    waterOpacity: 0.84,
    waterRoughness: 0.14,
    fogColor: 0x121936,
    fogDensity: 0.0014,
    fogNear: 170,
    fogFar: 420,
    skyTop: 0x060b1f,
    skyHorizon: 0x1d3266,
    skyBottom: 0x0d142c,
    horizonUrl: "/assets/vistas/space-hop.webp",
    sunColor: 0xdbeafe,
    sunIntensity: 2.9,
    hemiSky: 0x93c5fd,
    hemiGround: 0x1e293b,
    hemiIntensity: 0.88,
    flagColor: 0x38bdf8,
    flagStripeColor: 0xfef08a,
    teeMarkerColor: 0x22d3ee,
    bridgeStyle: "energy",
  },
  "candy-land": {
    fairwayLight: [0.34, 0.77, 0.46],
    fairwayDark: [0.24, 0.63, 0.38],
    greenLight: [0.42, 0.84, 0.54],
    greenDark: [0.33, 0.73, 0.45],
    fringe: [0.28, 0.66, 0.42],
    teeLight: [0.38, 0.80, 0.50],
    teeDark: [0.29, 0.68, 0.42],
    roughLight: [0.88, 0.56, 0.72],
    roughDark: [0.74, 0.42, 0.59],
    bunkerLight: [0.97, 0.86, 0.66],
    bunkerDark: [0.84, 0.67, 0.46],
    cliff: [0.84, 0.70, 0.66],
    shore: [0.93, 0.79, 0.60],
    waterColor: 0x5c2e14,
    waterDeepColor: 0x3b1a08,
    waterEmissive: 0x261005,
    waterEmissiveIntensity: 0.14,
    waterOpacity: 0.95,
    waterRoughness: 0.11,
    fogColor: 0xfcdbe8,
    fogDensity: 0.0015,
    fogNear: 160,
    fogFar: 390,
    skyTop: 0x62a8f5,
    skyHorizon: 0xffe4f0,
    skyBottom: 0xd98ab0,
    horizonUrl: "/assets/vistas/candy-land.webp",
    sunColor: 0xfff4e0,
    sunIntensity: 3.15,
    hemiSky: 0xffd6e8,
    hemiGround: 0x4b7a55,
    hemiIntensity: 0.96,
    flagColor: 0xef4444,
    flagStripeColor: 0xffffff,
    teeMarkerColor: 0xf472b6,
    bridgeStyle: "wafer",
  },
  "block-valley": {
    fairwayLight: [0.35, 0.73, 0.21],
    fairwayDark: [0.27, 0.60, 0.16],
    greenLight: [0.43, 0.82, 0.26],
    greenDark: [0.34, 0.70, 0.21],
    fringe: [0.28, 0.62, 0.17],
    teeLight: [0.38, 0.76, 0.23],
    teeDark: [0.30, 0.64, 0.18],
    roughLight: [0.21, 0.50, 0.14],
    roughDark: [0.14, 0.37, 0.10],
    bunkerLight: [0.92, 0.86, 0.64],
    bunkerDark: [0.78, 0.70, 0.48],
    cliff: [0.48, 0.50, 0.54],
    shore: [0.85, 0.79, 0.58],
    waterColor: 0x267be6,
    waterDeepColor: 0x164a9c,
    waterEmissive: 0x0f326e,
    waterEmissiveIntensity: 0.14,
    waterOpacity: 0.86,
    waterRoughness: 0.12,
    fogColor: 0xc8e7ff,
    fogDensity: 0.0015,
    fogNear: 155,
    fogFar: 380,
    skyTop: 0x2878e5,
    skyHorizon: 0xd4eeff,
    skyBottom: 0x4b7a38,
    horizonUrl: "/assets/arenas/blocks-fantasy-horizon.webp",
    sunColor: 0xfff6dc,
    sunIntensity: 3.3,
    hemiSky: 0xb3e2ff,
    hemiGround: 0x466d34,
    hemiIntensity: 0.94,
    flagColor: 0xef4444,
    flagStripeColor: 0xfef08a,
    teeMarkerColor: 0x22c55e,
    fairwayPattern: "checker",
    bridgeStyle: "voxel",
  },
  "zombie-garden": {
    fairwayLight: [0.34, 0.78, 0.22],
    fairwayDark: [0.21, 0.60, 0.16],
    greenLight: [0.41, 0.85, 0.28],
    greenDark: [0.30, 0.71, 0.21],
    fringe: [0.24, 0.63, 0.18],
    teeLight: [0.36, 0.79, 0.24],
    teeDark: [0.25, 0.65, 0.18],
    roughLight: [0.18, 0.49, 0.15],
    roughDark: [0.12, 0.36, 0.11],
    bunkerLight: [0.89, 0.80, 0.60],
    bunkerDark: [0.72, 0.62, 0.43],
    cliff: [0.44, 0.40, 0.38],
    shore: [0.76, 0.72, 0.56],
    waterColor: 0x22c1e6,
    waterDeepColor: 0x0e759c,
    waterEmissive: 0x0a4966,
    waterEmissiveIntensity: 0.12,
    waterOpacity: 0.88,
    waterRoughness: 0.1,
    fogColor: 0xcbeaff,
    fogDensity: 0.0015,
    fogNear: 155,
    fogFar: 380,
    skyTop: 0x1e80e6,
    skyHorizon: 0xd8f1ff,
    skyBottom: 0x457d36,
    horizonUrl: "/assets/arenas/garden-suburb-horizon.webp",
    sunColor: 0xfff3cc,
    sunIntensity: 3.3,
    hemiSky: 0xace0ff,
    hemiGround: 0x3b6e2f,
    hemiIntensity: 0.96,
    flagColor: 0xfacc15,
    flagStripeColor: 0x16a34a,
    teeMarkerColor: 0xf97316,
    fairwayPattern: "checker",
    bridgeStyle: "picket",
  },
  // Jätteträdgården: a watered summer lawn seen from ant height — juicy greens, mower stripes,
  // warm sandbox sand, paddling-pool blue, a soft bright sky.
  "giant-garden": {
    fairwayLight: [0.40, 0.82, 0.24],
    fairwayDark: [0.27, 0.66, 0.17],
    greenLight: [0.48, 0.88, 0.30],
    greenDark: [0.36, 0.75, 0.22],
    fringe: [0.29, 0.68, 0.19],
    teeLight: [0.42, 0.83, 0.26],
    teeDark: [0.30, 0.69, 0.19],
    roughLight: [0.21, 0.54, 0.15],
    roughDark: [0.13, 0.39, 0.10],
    bunkerLight: [0.96, 0.85, 0.58],
    bunkerDark: [0.82, 0.68, 0.40],
    cliff: [0.47, 0.36, 0.26],
    shore: [0.62, 0.50, 0.34],
    waterColor: 0x38c8f2,
    waterDeepColor: 0x1287c2,
    waterEmissive: 0x0b5a86,
    waterEmissiveIntensity: 0.14,
    waterOpacity: 0.86,
    waterRoughness: 0.08,
    fogColor: 0xd9f2c8,
    fogDensity: 0.0012,
    fogNear: 220,
    fogFar: 640,
    skyTop: 0x2f8fea,
    skyHorizon: 0xe4f6d8,
    skyBottom: 0x4f8a36,
    horizonUrl: "/assets/vistas/giant-garden.webp",
    sunColor: 0xfff4d0,
    sunIntensity: 3.4,
    hemiSky: 0xbfe6ff,
    hemiGround: 0x4b7d30,
    hemiIntensity: 1.0,
    flagColor: 0xef4444,
    flagStripeColor: 0xffffff,
    teeMarkerColor: 0xf97316,
    fairwayPattern: "stripes",
    bridgeStyle: "timber",
  },
  "horse-golf": {
    fairwayLight: [0.33, 0.76, 0.24],
    fairwayDark: [0.23, 0.61, 0.18],
    greenLight: [0.40, 0.82, 0.29],
    greenDark: [0.30, 0.70, 0.23],
    fringe: [0.24, 0.62, 0.19],
    teeLight: [0.35, 0.77, 0.25],
    teeDark: [0.26, 0.64, 0.20],
    roughLight: [0.19, 0.50, 0.16],
    roughDark: [0.12, 0.37, 0.12],
    bunkerLight: [0.93, 0.86, 0.68],
    bunkerDark: [0.76, 0.66, 0.48],
    cliff: [0.46, 0.44, 0.42],
    shore: [0.80, 0.74, 0.58],
    waterColor: 0x22a8d4,
    waterDeepColor: 0x0e628c,
    waterEmissive: 0x083e5c,
    waterEmissiveIntensity: 0.12,
    waterOpacity: 0.88,
    waterRoughness: 0.1,
    fogColor: 0xd4ecff,
    fogDensity: 0.0014,
    fogNear: 160,
    fogFar: 400,
    skyTop: 0x1e7be0,
    skyHorizon: 0xdcf2ff,
    skyBottom: 0x457a36,
    horizonUrl: "/assets/vistas/horse-golf.webp",
    sunColor: 0xfff3cc,
    sunIntensity: 3.3,
    hemiSky: 0xb2e2ff,
    hemiGround: 0x3f6e30,
    hemiIntensity: 0.96,
    flagColor: 0x2563eb,
    flagStripeColor: 0xfacc15,
    teeMarkerColor: 0xf59e0b,
    bridgeStyle: "picket",
  },
  "robot-golf": {
    fairwayLight: [0.26, 0.75, 0.34],
    fairwayDark: [0.18, 0.59, 0.25],
    greenLight: [0.33, 0.83, 0.40],
    greenDark: [0.25, 0.71, 0.31],
    fringe: [0.20, 0.62, 0.27],
    teeLight: [0.29, 0.77, 0.36],
    teeDark: [0.21, 0.64, 0.28],
    roughLight: [0.14, 0.46, 0.22],
    roughDark: [0.09, 0.33, 0.16],
    bunkerLight: [0.89, 0.84, 0.70],
    bunkerDark: [0.71, 0.65, 0.50],
    cliff: [0.36, 0.41, 0.48],
    shore: [0.74, 0.72, 0.60],
    waterColor: 0x06b6d4,
    waterDeepColor: 0x0e5e7a,
    waterEmissive: 0x083e54,
    waterEmissiveIntensity: 0.18,
    waterOpacity: 0.88,
    waterRoughness: 0.08,
    fogColor: 0xc4ebff,
    fogDensity: 0.0014,
    fogNear: 155,
    fogFar: 390,
    skyTop: 0x1674dc,
    skyHorizon: 0xcceeff,
    skyBottom: 0x326a3e,
    horizonUrl: "/assets/vistas/robot-golf.webp",
    sunColor: 0xfff5db,
    sunIntensity: 3.3,
    hemiSky: 0xa8e6ff,
    hemiGround: 0x315f38,
    hemiIntensity: 0.96,
    flagColor: 0xff5722,
    flagStripeColor: 0xfacc15,
    teeMarkerColor: 0x06b6d4,
    fairwayPattern: "stripes",
    bridgeStyle: "steel",
  },
  "autumn-ridge": {
    // Warm golden-hour stylized Fable-grade Cartoon look (distinct from Realistic!)
    fairwayLight: [0.26, 0.64, 0.25],
    fairwayDark: [0.19, 0.52, 0.19],
    greenLight: [0.33, 0.74, 0.30],
    greenDark: [0.24, 0.62, 0.24],
    fringe: [0.22, 0.56, 0.22],
    teeLight: [0.28, 0.66, 0.26],
    teeDark: [0.21, 0.54, 0.20],
    roughLight: [0.20, 0.48, 0.18],
    roughDark: [0.13, 0.36, 0.14],
    bunkerLight: [0.94, 0.87, 0.68],
    bunkerDark: [0.76, 0.67, 0.47],
    cliff: [0.46, 0.42, 0.38],
    shore: [0.72, 0.64, 0.48],
    waterColor: 0x1680b8,
    waterDeepColor: 0x0b4b78,
    waterEmissive: 0x093a58,
    waterEmissiveIntensity: 0.16,
    waterOpacity: 0.90,
    waterRoughness: 0.08,
    fogColor: 0xd2e8fb,
    fogDensity: 0.0014,
    fogNear: 145,
    fogFar: 390,
    skyTop: 0x1c78df,
    skyHorizon: 0xd8f0ff,
    skyBottom: 0x3b6e35,
    horizonUrl: "/assets/vistas/autumn-ridge.webp",
    sunColor: 0xffebb8,
    sunIntensity: 3.35,
    hemiSky: 0xace4ff,
    hemiGround: 0x3c6b32,
    hemiIntensity: 1.02,
    flagColor: 0xf97316,
    flagStripeColor: 0xfacc15,
    teeMarkerColor: 0x92400e,
    fairwayPattern: "stripes",
    bridgeStyle: "timber",
  },
  "cliff-coast": {
    fairwayLight: [0.24, 0.58, 0.23],
    fairwayDark: [0.18, 0.48, 0.18],
    greenLight: [0.30, 0.68, 0.27],
    greenDark: [0.23, 0.57, 0.22],
    fringe: [0.21, 0.52, 0.20],
    teeLight: [0.26, 0.60, 0.24],
    teeDark: [0.20, 0.50, 0.19],
    roughLight: [0.19, 0.44, 0.17],
    roughDark: [0.13, 0.34, 0.13],
    bunkerLight: [0.95, 0.90, 0.76],
    bunkerDark: [0.78, 0.71, 0.56],
    cliff: [0.49, 0.45, 0.39],
    shore: [0.78, 0.71, 0.56],
    waterColor: 0x0e6ea8,
    waterDeepColor: 0x073b66,
    waterEmissive: 0x062c4d,
    waterEmissiveIntensity: 0.12,
    waterOpacity: 0.93,
    waterRoughness: 0.08,
    fogColor: 0xcbe5f8,
    fogDensity: 0.0009,
    fogNear: 260,
    fogFar: 700,
    skyTop: 0x1a74d8,
    skyHorizon: 0xd4ecff,
    skyBottom: 0x2f5f7a,
    horizonUrl: "/assets/vistas/cliff-coast.webp",
    sunColor: 0xfff1cc,
    sunIntensity: 3.35,
    hemiSky: 0xaddfff,
    hemiGround: 0x355c38,
    hemiIntensity: 1.0,
    flagColor: 0xfacc15,
    flagStripeColor: 0x0f172a,
    teeMarkerColor: 0x0284c7,
    fairwayPattern: "stripes",
    bridgeStyle: "timber",
  },
  "old-heath": {
    fairwayLight: [0.30, 0.54, 0.22],
    fairwayDark: [0.24, 0.46, 0.18],
    greenLight: [0.34, 0.62, 0.25],
    greenDark: [0.27, 0.52, 0.21],
    fringe: [0.26, 0.49, 0.20],
    teeLight: [0.31, 0.55, 0.23],
    teeDark: [0.25, 0.47, 0.19],
    roughLight: [0.34, 0.44, 0.20],
    roughDark: [0.25, 0.34, 0.16],
    bunkerLight: [0.90, 0.84, 0.67],
    bunkerDark: [0.71, 0.64, 0.46],
    cliff: [0.44, 0.43, 0.40],
    shore: [0.68, 0.64, 0.52],
    waterColor: 0x1b5c7c,
    waterDeepColor: 0x0e344a,
    waterEmissive: 0x092434,
    waterEmissiveIntensity: 0.10,
    waterOpacity: 0.94,
    waterRoughness: 0.10,
    fogColor: 0xd6e6f2,
    fogDensity: 0.0009,
    fogNear: 260,
    fogFar: 700,
    skyTop: 0x3b7bc2,
    skyHorizon: 0xdcebf7,
    skyBottom: 0x456143,
    horizonUrl: "/assets/vistas/old-heath.webp",
    sunColor: 0xfff3d6,
    sunIntensity: 3.15,
    hemiSky: 0xb9dcfa,
    hemiGround: 0x445c36,
    hemiIntensity: 1.02,
    flagColor: 0xdc2626,
    flagStripeColor: 0xffffff,
    teeMarkerColor: 0x15803d,
    fairwayPattern: "stripes",
    bridgeStyle: "stone",
  },
  "block-kingdom": {
    fairwayLight: [0.32, 0.67, 0.22],
    fairwayDark: [0.25, 0.56, 0.17],
    greenLight: [0.39, 0.76, 0.27],
    greenDark: [0.31, 0.65, 0.22],
    fringe: [0.27, 0.59, 0.19],
    teeLight: [0.34, 0.70, 0.24],
    teeDark: [0.27, 0.59, 0.19],
    roughLight: [0.22, 0.48, 0.15],
    roughDark: [0.15, 0.36, 0.11],
    bunkerLight: [0.91, 0.85, 0.65],
    bunkerDark: [0.76, 0.68, 0.48],
    cliff: [0.46, 0.48, 0.52],
    shore: [0.80, 0.74, 0.55],
    waterColor: 0x2278d4,
    waterDeepColor: 0x124486,
    waterEmissive: 0x0b2c5c,
    waterEmissiveIntensity: 0.12,
    waterOpacity: 0.88,
    waterRoughness: 0.11,
    fogColor: 0xcbe4fa,
    fogDensity: 0.0011,
    fogNear: 220,
    fogFar: 640,
    skyTop: 0x2d74d6,
    skyHorizon: 0xd6ecff,
    skyBottom: 0x466e38,
    horizonUrl: "/assets/vistas/block-kingdom.webp",
    sunColor: 0xfff5db,
    sunIntensity: 3.3,
    hemiSky: 0xb6e1ff,
    hemiGround: 0x456934,
    hemiIntensity: 0.96,
    flagColor: 0x10b981,
    flagStripeColor: 0xfacc15,
    teeMarkerColor: 0x10b981,
    fairwayPattern: "stripes",
    bridgeStyle: "stone",
  },
};

export const REALISTIC_PARKLAND_PALETTE: CoursePalette = {
  fairwayLight: [0.27, 0.40, 0.17],
  fairwayDark: [0.21, 0.33, 0.14],
  greenLight: [0.31, 0.46, 0.20],
  greenDark: [0.25, 0.39, 0.16],
  fringe: [0.23, 0.36, 0.15],
  teeLight: [0.26, 0.39, 0.17],
  teeDark: [0.20, 0.32, 0.14],
  roughLight: [0.28, 0.31, 0.15],
  roughDark: [0.19, 0.23, 0.11],
  bunkerLight: [0.85, 0.79, 0.65],
  bunkerDark: [0.65, 0.58, 0.44],
  cliff: [0.32, 0.31, 0.29],
  shore: [0.19, 0.18, 0.15],
  waterColor: 0x0c1b26,
  waterDeepColor: 0x07121b,
  waterEmissive: 0x040a10,
  waterEmissiveIntensity: 0.02,
  waterOpacity: 0.97,
  waterRoughness: 0.04,
  fogColor: 0xbfd0e2,
  fogDensity: 0.0018,
  fogNear: 110,
  fogFar: 335,
  skyTop: 0x285ba6,
  skyHorizon: 0xcbdbe8,
  skyBottom: 0x354426,
  horizonUrl: "/assets/arenas/train-alpine-horizon.webp",
  sunColor: 0xfff3dc,
  sunIntensity: 3.45,
  hemiSky: 0x9bc4ee,
  hemiGround: 0x344224,
  hemiIntensity: 0.85,
  flagColor: 0xc82323,
  teeMarkerColor: 0x4f3d2b,
  bridgeStyle: "timber",
};

export const BLOCK_VOXEL_PALETTE: CoursePalette = {
  fairwayLight: [0.38, 0.78, 0.23],
  fairwayDark: [0.29, 0.64, 0.17],
  greenLight: [0.46, 0.86, 0.28],
  greenDark: [0.36, 0.74, 0.22],
  fringe: [0.30, 0.65, 0.18],
  teeLight: [0.40, 0.79, 0.24],
  teeDark: [0.31, 0.67, 0.19],
  roughLight: [0.21, 0.51, 0.15],
  roughDark: [0.14, 0.38, 0.11],
  bunkerLight: [0.95, 0.88, 0.64],
  bunkerDark: [0.80, 0.72, 0.48],
  cliff: [0.49, 0.51, 0.56],
  shore: [0.86, 0.80, 0.57],
  waterColor: 0x2284eb,
  waterDeepColor: 0x1552a8,
  waterEmissive: 0x0e3b82,
  waterEmissiveIntensity: 0.18,
  waterOpacity: 0.88,
  waterRoughness: 0.14,
  fogColor: 0xcbe9ff,
  fogDensity: 0.0014,
  fogNear: 250,
  fogFar: 770,
  skyTop: 0x2478eb,
  skyHorizon: 0xd6f0ff,
  skyBottom: 0x4b7d38,
  horizonUrl: "/assets/arenas/blocks-fantasy-horizon.webp",
  sunColor: 0xfff8e0,
  sunIntensity: 3.4,
  hemiSky: 0xb6e4ff,
  hemiGround: 0x467035,
  hemiIntensity: 0.98,
  flagColor: 0xef4444,
  flagStripeColor: 0xfef08a,
  teeMarkerColor: 0x22c55e,
  fairwayPattern: "checker",
  bridgeStyle: "voxel",
};

function boostCartoonRgb(rgb: [number, number, number], satBoost = 1.24, lumBoost = 1.07): [number, number, number] {
  const [r, g, b] = rgb;
  const avg = (r + g + b) / 3;
  const cl = (v: number) => Math.max(0.02, Math.min(0.99, v));
  return [
    cl((avg + (r - avg) * satBoost) * lumBoost),
    cl((avg + (g - avg) * satBoost) * lumBoost),
    cl((avg + (b - avg) * satBoost) * lumBoost),
  ];
}

export function getEffectivePalette(theme: CourseThemeId, visualStyle: VisualStyle): CoursePalette {
  const base = COURSE_PALETTES[theme];
  if (visualStyle === "block") return BLOCK_VOXEL_PALETTE;
  if (visualStyle === "cartoon") {
    return {
      ...base,
      fairwayLight: boostCartoonRgb(base.fairwayLight, 1.26, 1.09),
      fairwayDark: boostCartoonRgb(base.fairwayDark, 1.24, 1.06),
      greenLight: boostCartoonRgb(base.greenLight, 1.26, 1.09),
      greenDark: boostCartoonRgb(base.greenDark, 1.24, 1.06),
      fringe: boostCartoonRgb(base.fringe, 1.24, 1.07),
      teeLight: boostCartoonRgb(base.teeLight, 1.25, 1.08),
      teeDark: boostCartoonRgb(base.teeDark, 1.22, 1.05),
      roughLight: boostCartoonRgb(base.roughLight, 1.28, 1.07),
      roughDark: boostCartoonRgb(base.roughDark, 1.26, 1.05),
      bunkerLight: boostCartoonRgb(base.bunkerLight, 1.16, 1.04),
      bunkerDark: boostCartoonRgb(base.bunkerDark, 1.16, 1.03),
      skyTop: base.skyTop === 0x2878e5 ? 0x1680f8 : base.skyTop,
      sunIntensity: Math.max(base.sunIntensity, 3.65),
      hemiIntensity: Math.max(base.hemiIntensity, 1.06),
      fogDensity: Math.min(base.fogDensity, 0.0012),
      fogNear: Math.max(base.fogNear, 190),
      fogFar: Math.max(base.fogFar, 460),
      waterEmissiveIntensity: Math.max(base.waterEmissiveIntensity, 0.22),
    };
  }
  if (visualStyle !== "realistic") return base;
  // Photorealistic parkland override for any course switched to Realistic mode
  return {
    ...REALISTIC_PARKLAND_PALETTE,
    flagColor: base.flagColor === 0xec4899 ? 0xdc2626 : base.flagColor,
    bridgeStyle: base.bridgeStyle === "wafer" || base.bridgeStyle === "energy" ? "timber" : base.bridgeStyle,
  };
}
