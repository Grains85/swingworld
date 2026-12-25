import type { CourseThemeId } from "../courseTypes";
import type { Season } from "../golfLaunchOptions";

// ============================================================================
// Per-course Realistic Biome Profiles
// Ensures every course retains its unmistakable visual identity (sky, fog,
// terrain palette, water color, tree species/density, 3D grass, horizon)
// in Realistic mode (Sommar / Höst) instead of flattening every course into
// the same generic Nordic parkland forest.
// ============================================================================

export type RealisticFoliageMode =
  | "parkland"
  | "links"
  | "coastal-cypress"
  | "tropical-palms"
  | "lunar-spires"
  | "candy-trees";

export type RealisticHorizonMode =
  | "forest-ridges"
  | "coastal-dunes"
  | "ocean-bay"
  | "red-canyon"
  | "lunar-craters"
  | "candy-peaks";

export type RealisticBiomeProfile = {
  defaultSeason: Season;
  terrain: {
    /** Linear RGB target for mown fairway turf. */
    fairway: [number, number, number];
    /** Linear RGB target for putting green turf. */
    green: [number, number, number];
    /** Linear RGB target for primary rough. */
    rough: [number, number, number];
    /** Multiplier on the fescue/wild-grass scan layer. */
    fescueTint: [number, number, number];
    /** Linear RGB target for bunker sand. */
    sand: [number, number, number];
    /** Strength of retint (0.42 = subtle photographic parkland, up to 0.90 = strong sci-fi/candy/links). */
    retintStrength: number;
    /** Extra fescue coverage boost (e.g. St Andrews links golden fescue). */
    fescueBoost: number;
  };
  water: {
    /** Linear RGB deep body color for buildRealisticWater. */
    bodyColor: [number, number, number];
  };
  sky: {
    mode: "hdri" | "space";
    /** Multiplier on the HDRI sky dome radiance. */
    tint: [number, number, number];
    /** Linear RGB aerial perspective fog color. */
    fogColor: [number, number, number];
    fogDensity: number;
    fogSunColor: [number, number, number];
    /**
     * How much sooner red, green and blue are scattered than the haze as a whole (see
     * RealisticFrameSettings.hazeSpectrum). Left out: clear air, which scatters blue first.
     * [1, 1, 1]: one even veil of the fog colour, for air that has a colour of its own.
     */
    hazeSpectrum?: [number, number, number];
    /** Multiplier on REALISTIC_SUN_COLOR. */
    sunTint: [number, number, number];
    sunIntensity: number;
    /** Warm/cool bounce hemisphere light (sky, ground). */
    bounceSky: [number, number, number];
    bounceGround: [number, number, number];
    bounceIntensity: number;
    envIntensity: number;
  };
  foliage: {
    mode: RealisticFoliageMode;
    /** Multiplier on base tree placement count (0.05 = nearly treeless links, 1.0 = dense parkland). */
    treeDensity: number;
    grassEnabled: boolean;
    /** Linear multiplier on 3D grass blade color. */
    grassTint: [number, number, number];
    /** Optional dry/fescue blade color override in linear RGB. */
    dryGrassColor: [number, number, number];
  };
  horizon: {
    mode: RealisticHorizonMode;
    heightScale: number;
    colorA: [number, number, number];
    colorB: [number, number, number];
    /** Optional distant ocean plane color (for ocean-bay horizons like Pebble Beach & Pirate Island). */
    oceanColor?: [number, number, number];
    /**
     * A third line of hills a mile off behind the wooded ridges, pale with the air in front of it. Only
     * where the course's painted far scenery does not rise above the ridges itself: in front of a painted
     * castle or house it stood as a grey band across its foot.
     */
    farHills?: boolean;
  };
};

const PARKLAND_BASE: RealisticBiomeProfile = {
  defaultSeason: "summer",
  terrain: {
    // calibrated against photographs of parkland courses in low sun: turf is a muted olive green,
    // not emerald, and the rough is clearly darker than the mown grass
    fairway: [0.064, 0.105, 0.024],
    green: [0.072, 0.125, 0.034],
    rough: [0.041, 0.06, 0.02],
    fescueTint: [0.5, 0.48, 0.4],
    sand: [0.5, 0.435, 0.315],
    retintStrength: 0.44,
    fescueBoost: 0.0,
  },
  water: {
    bodyColor: [0.015, 0.026, 0.02],
  },
  sky: {
    mode: "hdri",
    tint: [1.0, 1.0, 1.0],
    fogColor: [0.74, 0.72, 0.68],
    fogDensity: 0.00065,
    fogSunColor: [1.25, 1.05, 0.78],
    sunTint: [1.0, 1.0, 1.0],
    sunIntensity: 1.15,
    bounceSky: [0.9, 0.6, 0.25],
    bounceGround: [0.75, 0.62, 0.3],
    bounceIntensity: 1.0,
    envIntensity: 0.7,
  },
  foliage: {
    mode: "parkland",
    treeDensity: 0.85,
    grassEnabled: true,
    grassTint: [1.0, 1.0, 1.0],
    dryGrassColor: [0.21, 0.16, 0.075],
  },
  horizon: {
    mode: "forest-ridges",
    heightScale: 1.0,
    colorA: [0.05, 0.1, 0.028],
    colorB: [0.02, 0.042, 0.019],
  },
};

export const REALISTIC_BIOME_PROFILES: Record<CourseThemeId, RealisticBiomeProfile> = {
  "autumn-ridge": {
    ...PARKLAND_BASE,
    defaultSeason: "autumn",
    terrain: {
      ...PARKLAND_BASE.terrain,
      fairway: [0.052, 0.132, 0.032],
      green: [0.074, 0.164, 0.042],
      sand: [0.56, 0.48, 0.35],
      retintStrength: 0.62,
    },
    sky: {
      ...PARKLAND_BASE.sky,
      // Crisp golden sunlight against cool skylight shadows for rich 3D depth.
      sunTint: [1.04, 0.99, 0.9],
      bounceSky: [0.68, 0.82, 1.0],
      bounceGround: [0.62, 0.55, 0.34],
      bounceIntensity: 1.04,
      sunIntensity: 1.18,
    },
    foliage: {
      ...PARKLAND_BASE.foliage,
      treeDensity: 1.0,
    },
    horizon: {
      ...PARKLAND_BASE.horizon,
      farHills: true,
    },
  },

  "st-andrews": {
    defaultSeason: "summer",
    terrain: {
      // Authentic Scottish coastal links: crisp links green fairway + windswept golden-ochre fescue rough!
      fairway: [0.075, 0.125, 0.032],
      green: [0.088, 0.145, 0.042],
      rough: [0.165, 0.132, 0.045],
      fescueTint: [0.92, 0.76, 0.42],
      sand: [0.60, 0.51, 0.35],
      retintStrength: 0.72,
      fescueBoost: 0.65,
    },
    water: {
      bodyColor: [0.022, 0.058, 0.082],
    },
    sky: {
      mode: "hdri",
      // Cool, bright, windswept Scottish coastal sky
      tint: [0.93, 0.99, 1.1],
      fogColor: [0.66, 0.75, 0.83],
      fogDensity: 0.00068,
      fogSunColor: [1.12, 1.06, 0.94],
      sunTint: [0.98, 0.99, 1.02],
      sunIntensity: 1.16,
      bounceSky: [0.68, 0.76, 0.86],
      bounceGround: [0.72, 0.62, 0.38],
      bounceIntensity: 0.92,
      envIntensity: 0.78,
    },
    foliage: {
      // Classic treeless Scottish links: low golden gorse/heather shrubs, wide-open horizon
      mode: "links",
      treeDensity: 0.8,
      grassEnabled: true,
      grassTint: [1.35, 1.12, 0.68],
      dryGrassColor: [0.34, 0.25, 0.09],
    },
    horizon: {
      mode: "coastal-dunes",
      heightScale: 0.22,
      colorA: [0.22, 0.19, 0.09],
      colorB: [0.12, 0.14, 0.08],
    },
  },

  "pebble-beach": {
    defaultSeason: "summer",
    terrain: {
      // Sunlit California coastal links: lush emerald fairway, bright white coastal bunker sand
      fairway: [0.042, 0.135, 0.028],
      green: [0.056, 0.165, 0.044],
      rough: [0.072, 0.105, 0.03],
      fescueTint: [0.68, 0.62, 0.42],
      sand: [0.74, 0.68, 0.54],
      retintStrength: 0.62,
      fescueBoost: 0.25,
    },
    water: {
      // Deep sunlit Pacific Ocean sapphire-turquoise
      bodyColor: [0.016, 0.125, 0.24],
    },
    sky: {
      mode: "hdri",
      tint: [0.95, 1.04, 1.14],
      fogColor: [0.66, 0.79, 0.92],
      fogDensity: 0.00052,
      fogSunColor: [1.24, 1.13, 0.92],
      sunTint: [1.03, 1.01, 0.97],
      sunIntensity: 1.28,
      bounceSky: [0.74, 0.84, 0.96],
      bounceGround: [0.68, 0.64, 0.46],
      bounceIntensity: 0.95,
      envIntensity: 0.78,
    },
    foliage: {
      // Sparse gnarled Monterey cypress & coastal pines leaving the Pacific vista open
      mode: "coastal-cypress",
      treeDensity: 0.3,
      grassEnabled: true,
      grassTint: [0.95, 1.12, 0.85],
      dryGrassColor: [0.28, 0.22, 0.1],
    },
    horizon: {
      mode: "ocean-bay",
      heightScale: 0.36,
      colorA: [0.08, 0.11, 0.06],
      colorB: [0.18, 0.16, 0.12],
      oceanColor: [0.025, 0.17, 0.34],
    },
  },

  "pirate-island": {
    defaultSeason: "summer",
    terrain: {
      // Caribbean tropical island: bright sunlit turf, warm sandy beach rough, bright coral sand
      fairway: [0.075, 0.165, 0.028],
      green: [0.095, 0.195, 0.042],
      rough: [0.24, 0.21, 0.095],
      fescueTint: [0.95, 0.84, 0.56],
      sand: [0.82, 0.74, 0.52],
      retintStrength: 0.76,
      fescueBoost: 0.35,
    },
    water: {
      // Vibrant Caribbean turquoise lagoon
      bodyColor: [0.015, 0.26, 0.30],
    },
    sky: {
      mode: "hdri",
      tint: [0.94, 1.08, 1.18],
      fogColor: [0.62, 0.86, 0.94],
      fogDensity: 0.00046,
      fogSunColor: [1.3, 1.16, 0.88],
      sunTint: [1.06, 1.02, 0.92],
      sunIntensity: 1.28,
      bounceSky: [0.62, 0.88, 0.96],
      bounceGround: [0.88, 0.76, 0.48],
      bounceIntensity: 1.05,
      envIntensity: 0.82,
    },
    foliage: {
      // Tropical coconut palms + lush island broadleaf canopy
      mode: "tropical-palms",
      treeDensity: 0.55,
      grassEnabled: true,
      grassTint: [1.18, 1.24, 0.72],
      dryGrassColor: [0.38, 0.31, 0.14],
    },
    horizon: {
      mode: "ocean-bay",
      heightScale: 0.42,
      colorA: [0.07, 0.16, 0.05],
      colorB: [0.24, 0.19, 0.11],
      oceanColor: [0.02, 0.3, 0.36],
    },
  },

  "dino-safari": {
    defaultSeason: "summer",
    terrain: {
      // Prehistoric Jurassic red-canyon jungle: lush jungle fairway + warm terracotta/red-ochre canyon rough
      fairway: [0.068, 0.138, 0.022],
      green: [0.088, 0.168, 0.032],
      rough: [0.24, 0.11, 0.038],
      fescueTint: [0.95, 0.54, 0.28],
      sand: [0.64, 0.36, 0.18],
      retintStrength: 0.78,
      fescueBoost: 0.4,
    },
    water: {
      // Warm prehistoric emerald-teal jungle lagoon
      bodyColor: [0.02, 0.14, 0.13],
    },
    sky: {
      mode: "hdri",
      // Warm prehistoric golden-amber jungle sky
      tint: [1.16, 0.96, 0.78],
      fogColor: [0.86, 0.68, 0.48],
      fogDensity: 0.00062,
      fogSunColor: [1.4, 1.02, 0.62],
      hazeSpectrum: [1, 1, 1],
      sunTint: [1.12, 0.96, 0.78],
      sunIntensity: 1.26,
      bounceSky: [1.0, 0.72, 0.42],
      bounceGround: [0.82, 0.44, 0.22],
      bounceIntensity: 1.05,
      envIntensity: 0.74,
    },
    foliage: {
      // Prehistoric palms + jungle canopy
      mode: "tropical-palms",
      treeDensity: 0.52,
      grassEnabled: true,
      grassTint: [1.28, 0.96, 0.56],
      dryGrassColor: [0.38, 0.2, 0.08],
    },
    horizon: {
      mode: "red-canyon",
      heightScale: 1.18,
      colorA: [0.32, 0.12, 0.05],
      colorB: [0.16, 0.07, 0.035],
    },
  },

  "space-hop": {
    defaultSeason: "summer",
    terrain: {
      // Photorealistic lunar / sci-fi alien world: glowing teal-indigo fairway, deep slate-violet crater rough, pale silver-blue moon dust bunkers!
      fairway: [0.04, 0.135, 0.19],
      green: [0.05, 0.21, 0.26],
      rough: [0.065, 0.052, 0.125],
      fescueTint: [0.35, 0.3, 0.58],
      sand: [0.36, 0.4, 0.54],
      retintStrength: 0.92,
      fescueBoost: 0.15,
    },
    water: {
      // Cosmic glowing plasma cyan-indigo
      bodyColor: [0.02, 0.18, 0.34],
    },
    sky: {
      mode: "space",
      tint: [0.7, 0.8, 1.2],
      fogColor: [0.035, 0.03, 0.085],
      fogDensity: 0.00055,
      fogSunColor: [0.35, 0.52, 0.95],
      hazeSpectrum: [1, 1, 1],
      sunTint: [0.78, 0.88, 1.18],
      sunIntensity: 1.12,
      bounceSky: [0.32, 0.42, 0.85],
      bounceGround: [0.22, 0.18, 0.44],
      bounceIntensity: 0.85,
      envIntensity: 0.35,
    },
    foliage: {
      // Alien crystal spires & glowing lunar pylons — ZERO earthly trees or grass!
      mode: "lunar-spires",
      treeDensity: 0.48,
      grassEnabled: false,
      grassTint: [0.4, 0.8, 1.2],
      dryGrassColor: [0.2, 0.2, 0.4],
    },
    horizon: {
      mode: "lunar-craters",
      heightScale: 0.65,
      colorA: [0.055, 0.048, 0.115],
      colorB: [0.022, 0.02, 0.055],
    },
  },

  "candy-land": {
    defaultSeason: "summer",
    terrain: {
      // Pastel Candy Kingdom: mint-pistachio fairway, strawberry-pink frosted rough, sugar-white bunkers
      fairway: [0.09, 0.22, 0.13],
      green: [0.11, 0.26, 0.17],
      rough: [0.36, 0.14, 0.24],
      fescueTint: [1.1, 0.62, 0.84],
      sand: [0.88, 0.78, 0.84],
      retintStrength: 0.86,
      fescueBoost: 0.2,
    },
    water: {
      // Sparkling berry-blue soda water
      bodyColor: [0.06, 0.22, 0.36],
    },
    sky: {
      mode: "hdri",
      tint: [1.14, 0.96, 1.1],
      fogColor: [0.92, 0.78, 0.88],
      fogDensity: 0.00052,
      fogSunColor: [1.32, 1.05, 1.15],
      hazeSpectrum: [1, 1, 1],
      sunTint: [1.08, 0.96, 1.04],
      sunIntensity: 1.2,
      bounceSky: [0.98, 0.76, 0.92],
      bounceGround: [0.92, 0.68, 0.8],
      bounceIntensity: 1.05,
      envIntensity: 0.82,
    },
    foliage: {
      mode: "candy-trees",
      treeDensity: 0.55,
      grassEnabled: true,
      grassTint: [1.45, 0.92, 1.25],
      dryGrassColor: [0.46, 0.22, 0.34],
    },
    horizon: {
      mode: "candy-peaks",
      heightScale: 0.85,
      colorA: [0.58, 0.36, 0.48],
      colorB: [0.82, 0.74, 0.78],
    },
  },

  "galekin-minecraft": {
    ...PARKLAND_BASE,
    defaultSeason: "summer",
    terrain: {
      fairway: [0.055, 0.165, 0.028],
      green: [0.075, 0.205, 0.042],
      rough: [0.048, 0.105, 0.024],
      fescueTint: [0.55, 0.65, 0.36],
      sand: [0.68, 0.6, 0.4],
      retintStrength: 0.58,
      fescueBoost: 0.1,
    },
    water: {
      bodyColor: [0.02, 0.11, 0.26],
    },
    sky: {
      ...PARKLAND_BASE.sky,
      tint: [0.95, 1.04, 1.12],
      fogColor: [0.68, 0.8, 0.92],
      fogDensity: 0.0005,
    },
    foliage: {
      ...PARKLAND_BASE.foliage,
      treeDensity: 0.68,
      grassTint: [0.92, 1.2, 0.82],
    },
  },

  "minecraft-golf": {
    ...PARKLAND_BASE,
    defaultSeason: "summer",
    terrain: {
      fairway: [0.06, 0.175, 0.028],
      green: [0.08, 0.215, 0.042],
      rough: [0.045, 0.11, 0.024],
      fescueTint: [0.55, 0.68, 0.35],
      sand: [0.7, 0.62, 0.4],
      retintStrength: 0.6,
      fescueBoost: 0.1,
    },
    water: {
      bodyColor: [0.02, 0.12, 0.28],
    },
    foliage: {
      ...PARKLAND_BASE.foliage,
      treeDensity: 0.65,
      grassTint: [0.92, 1.22, 0.82],
    },
  },

  "magic-golf": {
    ...PARKLAND_BASE,
    defaultSeason: "summer",
    terrain: {
      fairway: [0.048, 0.145, 0.036],
      green: [0.068, 0.18, 0.055],
      rough: [0.048, 0.098, 0.045],
      fescueTint: [0.58, 0.56, 0.65],
      sand: [0.66, 0.6, 0.48],
      retintStrength: 0.56,
      fescueBoost: 0.12,
    },
    water: {
      bodyColor: [0.02, 0.13, 0.22],
    },
    sky: {
      ...PARKLAND_BASE.sky,
      tint: [1.02, 1.0, 1.12],
      fogColor: [0.72, 0.78, 0.92],
      fogDensity: 0.00054,
    },
    foliage: {
      ...PARKLAND_BASE.foliage,
      treeDensity: 0.72,
      grassTint: [0.95, 1.14, 1.04],
    },
  },

  "horse-golf": {
    ...PARKLAND_BASE,
    defaultSeason: "summer",
    terrain: {
      // Sunlit Swedish countryside pasture: warm meadow green + golden hay rough
      fairway: [0.068, 0.135, 0.024],
      green: [0.082, 0.16, 0.036],
      rough: [0.115, 0.115, 0.032],
      fescueTint: [0.8, 0.72, 0.42],
      sand: [0.64, 0.54, 0.36],
      retintStrength: 0.58,
      fescueBoost: 0.28,
    },
    sky: {
      ...PARKLAND_BASE.sky,
      tint: [1.05, 1.02, 0.94],
      fogColor: [0.82, 0.8, 0.72],
      fogDensity: 0.00052,
    },
    foliage: {
      ...PARKLAND_BASE.foliage,
      treeDensity: 0.55,
      grassTint: [1.14, 1.12, 0.78],
    },
  },

  "pvz-golf": {
    ...PARKLAND_BASE,
    defaultSeason: "summer",
    terrain: {
      // Crisp bright suburban lawn
      fairway: [0.062, 0.175, 0.024],
      green: [0.08, 0.21, 0.036],
      rough: [0.052, 0.115, 0.024],
      fescueTint: [0.58, 0.68, 0.35],
      sand: [0.62, 0.54, 0.38],
      retintStrength: 0.62,
      fescueBoost: 0.05,
    },
    foliage: {
      ...PARKLAND_BASE.foliage,
      treeDensity: 0.52,
      grassTint: [1.0, 1.24, 0.8],
    },
  },
  // (the course is only ever drawn in its own look; this is the garden profile it would fall back on)
  "giant-garden": {
    ...PARKLAND_BASE,
    defaultSeason: "summer",
    terrain: {
      // Crisp bright suburban lawn
      fairway: [0.062, 0.175, 0.024],
      green: [0.08, 0.21, 0.036],
      rough: [0.052, 0.115, 0.024],
      fescueTint: [0.58, 0.68, 0.35],
      sand: [0.62, 0.54, 0.38],
      retintStrength: 0.62,
      fescueBoost: 0.05,
    },
    foliage: {
      ...PARKLAND_BASE.foliage,
      treeDensity: 0.52,
      grassTint: [1.0, 1.24, 0.8],
    },
  },

  "robot-golf": {
    ...PARKLAND_BASE,
    defaultSeason: "summer",
    terrain: {
      // Industrial-futuristic steel-slate & electric-teal fairway accents
      fairway: [0.042, 0.115, 0.085],
      green: [0.052, 0.155, 0.12],
      rough: [0.078, 0.084, 0.095],
      fescueTint: [0.46, 0.5, 0.56],
      sand: [0.44, 0.46, 0.5],
      retintStrength: 0.7,
      fescueBoost: 0.1,
    },
    water: {
      bodyColor: [0.02, 0.14, 0.18],
    },
    sky: {
      ...PARKLAND_BASE.sky,
      tint: [0.9, 0.98, 1.08],
      fogColor: [0.56, 0.64, 0.72],
      fogDensity: 0.00058,
    },
    foliage: {
      ...PARKLAND_BASE.foliage,
      treeDensity: 0.42,
      grassTint: [0.82, 1.04, 1.02],
    },
  },
};

export function getRealisticBiomeProfile(theme: CourseThemeId): RealisticBiomeProfile {
  return REALISTIC_BIOME_PROFILES[theme] ?? PARKLAND_BASE;
}

