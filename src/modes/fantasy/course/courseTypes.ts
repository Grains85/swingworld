import type { FantasyHoleMeta } from "../fantasyHud";

export type CourseSurface =
  | "tee"
  | "fairway"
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
  | "candy-land";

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
  | "gummy-bumper";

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
  | "windmill";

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
  features: CourseFeatureSpec[];
  hasBridge?: boolean;
  bridgePos?: [number, number];
  signatureLandmark?: SignatureLandmarkKind;
  /** Optional coastal/canyon mode where outer terrain drops into sea/chasm. */
  coastal?: boolean;
  /** Water surface elevation (defaults to -1.2). */
  waterLevel?: number;
};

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
  sunColor: number;
  sunIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  flagColor: number;
  flagStripeColor?: number;
  teeMarkerColor: number;
  bridgeStyle: "stone" | "timber" | "energy" | "wafer";
};

export const COURSE_PALETTES: Record<CourseThemeId, CoursePalette> = {
  "magic-golf": {
    fairwayLight: [0.27, 0.67, 0.25],
    fairwayDark: [0.20, 0.56, 0.20],
    greenLight: [0.34, 0.77, 0.30],
    greenDark: [0.28, 0.68, 0.26],
    fringe: [0.22, 0.58, 0.22],
    teeLight: [0.30, 0.72, 0.27],
    teeDark: [0.24, 0.62, 0.23],
    roughLight: [0.16, 0.43, 0.16],
    roughDark: [0.11, 0.33, 0.13],
    bunkerLight: [0.91, 0.84, 0.66],
    bunkerDark: [0.75, 0.66, 0.48],
    cliff: [0.42, 0.43, 0.48],
    shore: [0.78, 0.73, 0.56],
    waterColor: 0x26b5d8,
    waterDeepColor: 0x0f6b99,
    waterEmissive: 0x0a3d5c,
    waterEmissiveIntensity: 0.12,
    waterOpacity: 0.86,
    waterRoughness: 0.12,
    fogColor: 0xc2e6ff,
    fogDensity: 0.0022,
    sunColor: 0xfff5dc,
    sunIntensity: 2.8,
    hemiSky: 0x9fd8ff,
    hemiGround: 0x3b6e35,
    hemiIntensity: 0.95,
    flagColor: 0xf43f5e,
    teeMarkerColor: 0xfacc15,
    bridgeStyle: "stone",
  },
  "dino-safari": {
    fairwayLight: [0.30, 0.63, 0.21],
    fairwayDark: [0.22, 0.51, 0.16],
    greenLight: [0.37, 0.72, 0.26],
    greenDark: [0.30, 0.62, 0.21],
    fringe: [0.23, 0.53, 0.17],
    teeLight: [0.33, 0.66, 0.23],
    teeDark: [0.25, 0.55, 0.18],
    roughLight: [0.14, 0.38, 0.13],
    roughDark: [0.09, 0.27, 0.10],
    bunkerLight: [0.85, 0.76, 0.54],
    bunkerDark: [0.66, 0.56, 0.38],
    cliff: [0.32, 0.28, 0.26],
    shore: [0.68, 0.60, 0.44],
    waterColor: 0x1ca39b,
    waterDeepColor: 0x0e5c63,
    waterEmissive: 0x08383d,
    waterEmissiveIntensity: 0.1,
    waterOpacity: 0.88,
    waterRoughness: 0.14,
    fogColor: 0xcbe8d4,
    fogDensity: 0.0024,
    sunColor: 0xffe8bd,
    sunIntensity: 3.0,
    hemiSky: 0xbadfce,
    hemiGround: 0x3b5928,
    hemiIntensity: 0.92,
    flagColor: 0xf97316,
    teeMarkerColor: 0xef4444,
    bridgeStyle: "timber",
  },
  "pirate-island": {
    fairwayLight: [0.32, 0.68, 0.24],
    fairwayDark: [0.24, 0.56, 0.19],
    greenLight: [0.39, 0.76, 0.29],
    greenDark: [0.32, 0.66, 0.24],
    fringe: [0.26, 0.58, 0.21],
    teeLight: [0.35, 0.71, 0.26],
    teeDark: [0.27, 0.60, 0.21],
    roughLight: [0.21, 0.47, 0.17],
    roughDark: [0.15, 0.36, 0.13],
    bunkerLight: [0.96, 0.90, 0.74],
    bunkerDark: [0.82, 0.74, 0.55],
    cliff: [0.46, 0.42, 0.37],
    shore: [0.94, 0.87, 0.68],
    waterColor: 0x16b8cf,
    waterDeepColor: 0x0a5d8c,
    waterEmissive: 0x08405e,
    waterEmissiveIntensity: 0.14,
    waterOpacity: 0.88,
    waterRoughness: 0.1,
    fogColor: 0xbfe8fb,
    fogDensity: 0.0019,
    sunColor: 0xfff3d4,
    sunIntensity: 3.1,
    hemiSky: 0x8fd8ff,
    hemiGround: 0x4d7340,
    hemiIntensity: 1.0,
    flagColor: 0x1e293b,
    flagStripeColor: 0xfacc15,
    teeMarkerColor: 0xf59e0b,
    bridgeStyle: "timber",
  },
  "space-hop": {
    fairwayLight: [0.18, 0.62, 0.52],
    fairwayDark: [0.13, 0.49, 0.43],
    greenLight: [0.24, 0.76, 0.62],
    greenDark: [0.18, 0.64, 0.53],
    fringe: [0.14, 0.52, 0.46],
    teeLight: [0.22, 0.68, 0.58],
    teeDark: [0.16, 0.54, 0.48],
    roughLight: [0.25, 0.27, 0.37],
    roughDark: [0.17, 0.19, 0.28],
    bunkerLight: [0.58, 0.62, 0.74],
    bunkerDark: [0.39, 0.42, 0.54],
    cliff: [0.22, 0.21, 0.31],
    shore: [0.36, 0.38, 0.50],
    waterColor: 0x4f46e5,
    waterDeepColor: 0x1e1b4b,
    waterEmissive: 0x4338ca,
    waterEmissiveIntensity: 0.42,
    waterOpacity: 0.85,
    waterRoughness: 0.16,
    fogColor: 0x111733,
    fogDensity: 0.0021,
    sunColor: 0xe6efff,
    sunIntensity: 2.75,
    hemiSky: 0x7c8cff,
    hemiGround: 0x1e2242,
    hemiIntensity: 0.95,
    flagColor: 0x38bdf8,
    teeMarkerColor: 0xc084fc,
    bridgeStyle: "energy",
  },
  "candy-land": {
    // Pixar Sugar Rush meets Augusta National: lush manicured pastel-mint golf fairways,
    // golden caramel-sugar bunkers, rich flowing chocolate rivers, real hills & shadows!
    fairwayLight: [0.34, 0.75, 0.48],
    fairwayDark: [0.26, 0.64, 0.40],
    greenLight: [0.42, 0.83, 0.56],
    greenDark: [0.35, 0.73, 0.49],
    fringe: [0.28, 0.66, 0.43],
    teeLight: [0.38, 0.79, 0.52],
    teeDark: [0.30, 0.68, 0.44],
    roughLight: [0.24, 0.55, 0.38],
    roughDark: [0.18, 0.44, 0.32],
    bunkerLight: [0.96, 0.84, 0.64],
    bunkerDark: [0.84, 0.68, 0.46],
    cliff: [0.82, 0.68, 0.64],
    shore: [0.92, 0.78, 0.60],
    waterColor: 0x5c2e14, // Rich glossy chocolate river!
    waterDeepColor: 0x3b1a08,
    waterEmissive: 0x261005,
    waterEmissiveIntensity: 0.14,
    waterOpacity: 0.95,
    waterRoughness: 0.11,
    fogColor: 0xfde2ec,
    fogDensity: 0.0020,
    sunColor: 0xfff4e0,
    sunIntensity: 2.85,
    hemiSky: 0xffd6e8,
    hemiGround: 0x4b7a55,
    hemiIntensity: 1.0,
    flagColor: 0xef4444,
    flagStripeColor: 0xffffff,
    teeMarkerColor: 0xf472b6,
    bridgeStyle: "wafer",
  },
};

