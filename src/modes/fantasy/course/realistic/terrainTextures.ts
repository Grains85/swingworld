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

const terrainCache = new Map<boolean, TerrainLayerTextures>();
let software = false;

/** Set at renderer creation, before material construction. The hardware
 * and software paths must never inherit each other's texture resolution. */
export function setSoftwareTerrain(enabled: boolean): void {
  software = enabled;
}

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
  tex.anisotropy = software ? 1 : 16; // the ground is seen at a glancing angle nearly always
  tex.userData.shared = true;
  tex.needsUpdate = true;
  return tex;
}

/** Layers of each array still on their way in. */
const pending = new Map<THREE.DataArrayTexture, number>();

/** How many of the ground's scanned pictures have been asked for and are not in yet. */
export function terrainLayersPending(): number {
  let n = 0;
  for (const v of pending.values()) n += v;
  return n;
}

/** One layer is in (or never will be). An array goes to the graphics card once, when its last layer is: each upload builds the mipmaps of all seven anew. */
function layerDone(tex: THREE.DataArrayTexture): void {
  const left = (pending.get(tex) ?? 1) - 1;
  if (left > 0) {
    pending.set(tex, left);
    return;
  }
  pending.delete(tex);
  tex.needsUpdate = true;
}

function loadLayer(tex: THREE.DataArrayTexture, layer: number, url: string, size: number): void {
  pending.set(tex, (pending.get(tex) ?? 0) + 1);
  const img = new Image();
  img.onerror = () => layerDone(tex);
  img.decoding = "async";
  img.onload = () => {
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) {
      layerDone(tex);
      return;
    }
    ctx.drawImage(img, 0, 0, size, size);
    const px = ctx.getImageData(0, 0, size, size).data;
    (tex.image.data as Uint8Array).set(px, layer * size * size * 4);
    tex.addLayerUpdate(layer);
    layerDone(tex);
  };
  img.src = url;
}

export function getTerrainLayerTextures(): TerrainLayerTextures {
  const cached = terrainCache.get(software);
  if (cached) return cached;
  // 1024 px over a 1-2.5 m tile is ~1-2 mm per texel: plenty for a tee-height camera, and it keeps
  // the three arrays at ~65 MB instead of ~260 MB.
  // The software renderer works at 0.375 pixel ratio. Keep all layers,
  // but avoid generating the two finest mip levels for the whole course.
  const albedoSize = software ? 256 : 1024;
  const nrSize = software ? 256 : 1024;
  const aohSize = software ? 128 : 512;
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
  const textures = { albedo, nr, aoh };
  terrainCache.set(software, textures);
  if (typeof document !== "undefined") {
    TERRAIN_LAYERS.forEach((name, l) => {
      loadLayer(albedo, l, `${REALISTIC_ASSET_BASE}tex/${name}_albedo.webp`, albedoSize);
      loadLayer(nr, l, `${REALISTIC_ASSET_BASE}tex/${name}_nr.webp`, nrSize);
      loadLayer(aoh, l, `${REALISTIC_ASSET_BASE}tex/${name}_aoh.webp`, aohSize);
    });
  }
  return textures;
}
