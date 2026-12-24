import * as THREE from "three";
import { REALISTIC_ASSET_BASE, TERRAIN_LAYERS, TERRAIN_LAYER_MEAN } from "./assetManifest";

// ============================================================================
// Photo-scanned CC0 ground materials packed into three texture arrays so the
// terrain splat shader only spends three samplers on seven PBR layers:
//   albedo (sRGB) | normal.xy + roughness | ambient occlusion + height
// ============================================================================

export type TerrainLayerTextures = {
  albedo: THREE.DataArrayTexture;
  nr: THREE.DataArrayTexture;
  aoh: THREE.DataArrayTexture;
};

let cached: TerrainLayerTextures | null = null;

function linToSrgb8(v: number): number {
  const c = v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
  return Math.max(0, Math.min(255, Math.round(c * 255)));
}

function makeArray(size: number, fill: (layer: number) => [number, number, number, number], srgb: boolean): THREE.DataArrayTexture {
  const layers = TERRAIN_LAYERS.length;
  const data = new Uint8Array(size * size * 4 * layers);
  for (let l = 0; l < layers; l++) {
    const [r, g, b, a] = fill(l);
    const start = l * size * size * 4;
    const end = start + size * size * 4;
    for (let i = start; i < end; i += 4) {
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = a;
    }
  }
  const tex = new THREE.DataArrayTexture(data, size, size, layers);
  tex.format = THREE.RGBAFormat;
  tex.type = THREE.UnsignedByteType;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 16; // the ground is seen at a glancing angle nearly always
  tex.userData.shared = true;
  tex.needsUpdate = true;
  return tex;
}

function loadLayer(tex: THREE.DataArrayTexture, layer: number, url: string, size: number): void {
  const img = new Image();
  img.decoding = "async";
  img.onload = () => {
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;
    ctx.drawImage(img, 0, 0, size, size);
    const px = ctx.getImageData(0, 0, size, size).data;
    (tex.image.data as Uint8Array).set(px, layer * size * size * 4);
    tex.addLayerUpdate(layer);
    tex.needsUpdate = true;
  };
  img.src = url;
}

export function getTerrainLayerTextures(): TerrainLayerTextures {
  if (cached) return cached;
  // 1024 px over a 1-2.5 m tile is ~1-2 mm per texel: plenty for a tee-height camera, and it keeps
  // the three arrays at ~65 MB instead of ~260 MB.
  const albedoSize = 1024;
  const nrSize = 1024;
  const aohSize = 512;
  const albedo = makeArray(
    albedoSize,
    (l) => {
      const m = TERRAIN_LAYER_MEAN[TERRAIN_LAYERS[l]];
      return [linToSrgb8(m[0]), linToSrgb8(m[1]), linToSrgb8(m[2]), 255];
    },
    true,
  );
  const nr = makeArray(nrSize, () => [128, 128, 215, 255], false);
  const aoh = makeArray(aohSize, () => [255, 128, 215, 255], false);
  cached = { albedo, nr, aoh };
  if (typeof document !== "undefined") {
    TERRAIN_LAYERS.forEach((name, l) => {
      loadLayer(albedo, l, `${REALISTIC_ASSET_BASE}tex/${name}_albedo.webp`, albedoSize);
      loadLayer(nr, l, `${REALISTIC_ASSET_BASE}tex/${name}_nr.webp`, nrSize);
      loadLayer(aoh, l, `${REALISTIC_ASSET_BASE}tex/${name}_aoh.webp`, aohSize);
    });
  }
  return cached;
}
