// Generated from the CC0 source assets by scripts/realistic-assets (Poly Haven, CC0 1.0).
// See public/assets/realistic/CREDITS.md for the full source list.

export const REALISTIC_ASSET_BASE = "/assets/realistic/";

export const REALISTIC_SKY = {
  background: "sky/sky_bg_4k.hdr",
  ibl: "sky/sky_ibl_1k.hdr",
  /** Direction towards the sun in the HDRI's own equirect frame. */
  sunDir: [0.63844, 0.61502, 0.46275] as [number, number, number],
  /** Irradiance of the solar disc on a surface facing the sun (scene-linear, HDRI units). */
  sunIrradiance: [10.5296, 9.9521, 8.9149] as [number, number, number],
  skyIrradiance: [4.2187, 4.6733, 5.4742] as [number, number, number],
  horizonColor: [1.0578, 1.1227, 1.1937] as [number, number, number],
  zenithColor: [0.3892, 0.5263, 0.7779] as [number, number, number],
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
