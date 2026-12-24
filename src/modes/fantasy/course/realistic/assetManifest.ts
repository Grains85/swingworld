// Generated from the CC0 source assets by scripts/realistic-assets (Poly Haven, CC0 1.0).
// See public/assets/realistic/CREDITS.md for the full source list.

export const REALISTIC_ASSET_BASE = "/assets/realistic/";

export const REALISTIC_SKY = {
  background: "sky/sky_bg_4k.hdr",
  ibl: "sky/sky_ibl_1k.hdr",
  /** Direction towards the sun in the HDRI's own equirect frame. */
  sunDir: [0.72107, 0.474, 0.50535] as [number, number, number],
  /** Irradiance of the solar disc on a surface facing the sun (scene-linear, HDRI units). */
  sunIrradiance: [10.4012, 9.9981, 8.8377] as [number, number, number],
  skyIrradiance: [0.2596, 0.4063, 0.7882] as [number, number, number],
  horizonColor: [0.1929, 0.2611, 0.3603] as [number, number, number],
  zenithColor: [0.028, 0.0513, 0.1202] as [number, number, number],
  /**
   * Sky light relative to the measured sun. The capture is a very clear, deep blue sky; the gain
   * stands in for the light that real surroundings bounce back into the shade (ground, trees, haze).
   */
  fillGain: 2.8,
  /**
   * Elevation of the shadow-casting sun light (degrees). The HDRI sun sits at 28 deg; the light is
   * placed a little lower for the long shadows of a golden late afternoon.
   */
  lightElevationDeg: 23,
};

/** A sky of the Realistic renderer: one captured hour (see scripts/realistic-assets/sky.mjs for how the figures are measured). */
export type RealisticSkyAsset = {
  background: string;
  ibl: string;
  sunDir: [number, number, number];
  sunIrradiance: [number, number, number];
  skyIrradiance: [number, number, number];
  horizonColor: [number, number, number];
  zenithColor: [number, number, number];
  fillGain: number;
  lightElevationDeg: number;
  /** Camera exposure for this sky relative to the afternoon's. */
  exposure: number;
};
export type RealisticSkyId = "morning" | "afternoon" | "evening" | "clear";

/**
 * The sky of each time of day (Round Settings). Every capture is rescaled so that its sun delivers
 * 10 units of irradiance; `fillGain` then sets the sky against that sun.
 *   morning   - kloofendal_48d_partly_cloudy_puresky: fair-weather cumulus in a deep blue sky
 *   afternoon - sunflowers_puresky: a field of cumulus from overhead out to the horizon, the sun
 *               among them (the clear sky this hour had was a bare blue half of the picture)
 *   evening   - table_mountain_2_puresky: a low golden sun (7 deg) under lit cloud
 *   clear     - rustig_koppie_puresky: the cloudless sky the renderer was built on; no hour shows
 *               it now, but the light of a world without a sky (Space Hop) is still measured from it
 */
export const REALISTIC_SKIES: Record<RealisticSkyId, RealisticSkyAsset> = {
  morning: {
    background: "sky/sky_morning_bg_4k.hdr",
    ibl: "sky/sky_morning_ibl_1k.hdr",
    sunDir: [0.55427, 0.74182, 0.37746],
    sunIrradiance: [10.0161, 10.0765, 9.1951],
    skyIrradiance: [2.5625, 3.0197, 4.4933],
    horizonColor: [0.7155, 0.7466, 0.9185],
    zenithColor: [1.0209, 1.125, 1.479],
    // (this capture's sun is clipped, so the sky measures bright against it: the gain brings it back)
    fillGain: 0.6,
    lightElevationDeg: 24,
    exposure: 1,
  },
  afternoon: {
    background: "sky/sky_afternoon_bg_4k.hdr",
    ibl: "sky/sky_afternoon_ibl_1k.hdr",
    sunDir: [0.59049, 0.68205, 0.43144],
    // (the capture's sun stands in thin cloud and measures as orange as a setting one,
    //  [12.42, 9.74, 5.48]; at this height it is the warm white of the afternoon)
    sunIrradiance: [10.5, 10.0, 8.7],
    skyIrradiance: [3.0889, 3.3767, 3.386],
    horizonColor: [0.9159, 1.022, 0.9516],
    zenithColor: [0.3767, 0.4836, 0.5744],
    // (a sky full of lit cloud measures bright against its veiled sun: the gain brings it back)
    fillGain: 0.6,
    lightElevationDeg: 34,
    // (under so much bright cloud the land read dark at the clear sky's exposure)
    exposure: 1.16,
  },
  clear: { ...REALISTIC_SKY, exposure: 1 },
  evening: {
    background: "sky/sky_evening_bg_4k.hdr",
    ibl: "sky/sky_evening_ibl_1k.hdr",
    sunDir: [0.64021, 0.1265, 0.75772],
    sunIrradiance: [11.7789, 9.9757, 5.0023],
    skyIrradiance: [1.6481, 1.837, 2.2935],
    horizonColor: [1.0292, 1.3396, 1.3692],
    zenithColor: [0.2652, 0.3017, 0.412],
    // (a low sun lights level ground weakly: the camera opens up for it, and the sky is held back
    //  so the lit cloud does not burn out)
    fillGain: 0.72,
    lightElevationDeg: 11.5,
    exposure: 1.3,
  },
};

/** Order of the layers inside the terrain texture arrays. */
export const TERRAIN_LAYERS = ["fairway", "rough", "fescue", "forest", "sand", "pebbles", "mud"] as const;
export type TerrainLayerName = (typeof TERRAIN_LAYERS)[number];

/** Mean linear albedo of every source texture (used to re-tint without losing photo detail). */
export const TERRAIN_LAYER_MEAN: Record<TerrainLayerName, [number, number, number]> = {
  fairway: [0.0805, 0.0484, 0.008],
  rough: [0.3136, 0.2314, 0.1023],
  fescue: [0.4195, 0.2974, 0.1958],
  forest: [0.2806, 0.1678, 0.047],
  sand: [0.2954, 0.2199, 0.1276],
  pebbles: [0.228, 0.1913, 0.1518],
  mud: [0.038, 0.0193, 0.0068],
};
