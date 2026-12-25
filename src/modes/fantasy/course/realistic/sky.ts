import * as THREE from "three";
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js";
import { REALISTIC_ASSET_BASE, REALISTIC_SKIES, REALISTIC_SKY, type RealisticSkyId } from "./assetManifest";

// ============================================================================
// Photographic HDRI skies (Poly Haven, CC0) for the Realistic renderer, one per time of day.
//  - 4k HDR equirect drawn on a camera-centred dome (physically scaled radiance)
//  - sun-removed 1k HDR baked through PMREMGenerator for image based lighting
//  - sun direction / irradiance measured from the HDRI drive the shadow casting sun
// ============================================================================

export type RealisticSkyState = {
  ready: boolean;
  envMap: THREE.Texture | null;
  background: THREE.Texture | null;
};

const skyCache = new WeakMap<THREE.WebGLRenderer, Map<RealisticSkyId, RealisticSkyState>>();

/** The sky of one time of day (loaded the first time it is asked for). */
export function getRealisticSky(renderer: THREE.WebGLRenderer, id: RealisticSkyId = "afternoon"): RealisticSkyState {
  let perRenderer = skyCache.get(renderer);
  if (!perRenderer) {
    perRenderer = new Map();
    skyCache.set(renderer, perRenderer);
  }
  const cached = perRenderer.get(id);
  if (cached) return cached;
  const state: RealisticSkyState = { ready: false, envMap: null, background: null };
  perRenderer.set(id, state);
  if (typeof document === "undefined") return state;
  const asset = REALISTIC_SKIES[id];
  const loader = new HDRLoader();
  loader.load(REALISTIC_ASSET_BASE + asset.ibl, (tex) => {
    tex.mapping = THREE.EquirectangularReflectionMapping;
    const pmrem = new THREE.PMREMGenerator(renderer);
    const rt = pmrem.fromEquirectangular(tex);
    state.envMap = rt.texture;
    state.envMap.userData.shared = true;
    pmrem.dispose();
    tex.dispose();
    state.ready = state.background !== null;
  });
  loader.load(REALISTIC_ASSET_BASE + asset.background, (tex) => {
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex.wrapS = THREE.RepeatWrapping;
    tex.userData.shared = true;
    tex.needsUpdate = true;
    state.background = tex;
    state.ready = state.envMap !== null;
  });
  return state;
}

/** Elevation of the shadow-casting sun above the horizon (radians) under the afternoon sky. */
export const REALISTIC_SUN_ELEVATION = (REALISTIC_SKY.lightElevationDeg * Math.PI) / 180;
/** Sky brightness (dome, image based light, haze) relative to the measured sun, afternoon sky. */
export const REALISTIC_SKY_GAIN = REALISTIC_SKY.fillGain;

/** Sky brightness (dome, image based light) relative to the measured sun for a sky. */
export function realisticSkyGain(id: RealisticSkyId): number {
  return REALISTIC_SKIES[id].fillGain;
}
/** Camera exposure of a sky relative to the afternoon's. */
export function realisticSkyExposure(id: RealisticSkyId): number {
  return REALISTIC_SKIES[id].exposure;
}
/** Irradiance of a sky's sun on a surface facing it (scene-linear). */
export function realisticSunColor(id: RealisticSkyId, out = new THREE.Color()): THREE.Color {
  const a = REALISTIC_SKIES[id].sunIrradiance;
  return out.setRGB(a[0], a[1], a[2]);
}
/** Irradiance of a sky on level ground, its gain included (scene-linear). */
export function realisticSkyLight(id: RealisticSkyId, out = new THREE.Vector3()): THREE.Vector3 {
  const a = REALISTIC_SKIES[id];
  return out.set(a.skyIrradiance[0], a.skyIrradiance[1], a.skyIrradiance[2]).multiplyScalar(a.fillGain);
}

/**
 * Y rotation (radians) that turns a sky's HDRI so that its sun sits at the given
 * world azimuth, where azimuth = atan2(z, x) of the direction towards the sun.
 */
export function skyRotationForSunAzimuth(azimuth: number, id: RealisticSkyId = "afternoon"): number {
  const d = REALISTIC_SKIES[id].sunDir;
  return Math.atan2(d[2], d[0]) - azimuth;
}

/**
 * World-space direction towards the sun for a given sky rotation: the HDRI sun's bearing, at the
 * elevation the sky's light is given (`lightElevationDeg`).
 */
export function sunDirectionForRotation(rotationY: number, out = new THREE.Vector3(), id: RealisticSkyId = "afternoon"): THREE.Vector3 {
  const a = REALISTIC_SKIES[id];
  const h = Math.hypot(a.sunDir[0], a.sunDir[2]);
  const el = (a.lightElevationDeg * Math.PI) / 180;
  const lx = (a.sunDir[0] / h) * Math.cos(el);
  const ly = Math.sin(el);
  const lz = (a.sunDir[2] / h) * Math.cos(el);
  const c = Math.cos(rotationY);
  const s = Math.sin(rotationY);
  return out.set(c * lx + s * lz, ly, -s * lx + c * lz).normalize();
}

export const REALISTIC_SUN_COLOR = new THREE.Color(
  REALISTIC_SKY.sunIrradiance[0],
  REALISTIC_SKY.sunIrradiance[1],
  REALISTIC_SKY.sunIrradiance[2],
);
export const REALISTIC_HORIZON_COLOR = new THREE.Color(
  REALISTIC_SKY.horizonColor[0],
  REALISTIC_SKY.horizonColor[1],
  REALISTIC_SKY.horizonColor[2],
).multiplyScalar(REALISTIC_SKY.fillGain);

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 mv = viewMatrix * vec4(position, 0.0);
  mv.w = 1.0;
  vec4 p = projectionMatrix * mv;
  gl_Position = p.xyww;
}
`;

const SKY_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tSky;
uniform float uRotation;
uniform float uIntensity;
uniform float uHasSky;
uniform vec3 uFallback;
uniform vec3 uTint;
uniform float uSpaceMode;
uniform float uGainScale;
varying vec3 vDir;

float sHash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

float sNoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(sHash(i + vec3(0,0,0)), sHash(i + vec3(1,0,0)), f.x),
        mix(sHash(i + vec3(0,1,0)), sHash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(sHash(i + vec3(0,0,1)), sHash(i + vec3(1,0,1)), f.x),
        mix(sHash(i + vec3(0,1,1)), sHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}

// Octaves on axes turned from one another. (Value noise read straight shows the grid it is made
// on: the nebula stood in the sky as rounded squares.)
float sFbm(vec3 p) {
  float sum = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 4; i++) {
    sum += amp * sNoise(p);
    p = mat3(0.0, 0.8, 0.6, -0.8, 0.36, -0.48, -0.6, -0.48, 0.64) * p * 2.07 + 11.3;
    amp *= 0.5;
  }
  return sum / 0.9375;
}

void main() {
  vec3 d = normalize(vDir);
  if (uSpaceMode > 0.5) {
    // Deep starry space & glowing Milky Way nebula sky for Space Hop
    float elev = clamp(d.y, 0.0, 1.0);
    vec3 col = mix(vec3(0.04, 0.035, 0.12), vec3(0.006, 0.007, 0.024), pow(elev, 0.55));
    // Nebula band tilted diagonally across the sky
    float band = exp(-pow((d.y * 0.72 + d.x * 0.45 - d.z * 0.25) * 3.1, 2.0));
    // (the cloud is read through a warp, so it drifts and curls instead of lying along the axes)
    vec3 warp = vec3(sNoise(d * 2.3 + 4.0), sNoise(d * 2.3 + 19.0), sNoise(d * 2.3 + 31.0)) - 0.5;
    vec3 q = d * 3.1 + warp * 1.6;
    float n1 = sFbm(q);
    float n2 = sFbm(q * 1.9 + 7.7);
    float neb = band * smoothstep(0.38, 0.72, n1);
    col += vec3(0.28, 0.10, 0.46) * neb * 0.85;
    col += vec3(0.06, 0.32, 0.48) * band * smoothstep(0.5, 0.76, n2) * 0.65;
    // Multi-scale starfield. A star is a round point of light at the middle of its cell, fading to
    // its rim (lighting the whole cell drew every star as a square shard of the grid).
    vec3 cellA = floor(d * 190.0);
    float starA = smoothstep(0.985, 0.9995, sHash(cellA)) * (1.0 - smoothstep(0.05, 0.42, length(fract(d * 190.0) - 0.5)));
    vec3 cellB = floor(d * 95.0);
    float starB = smoothstep(0.989, 0.9998, sHash(cellB + 17.3)) * (1.0 - smoothstep(0.04, 0.34, length(fract(d * 95.0) - 0.5)));
    vec3 starCol = mix(vec3(0.85, 0.92, 1.25), vec3(1.25, 1.05, 0.82), sHash(cellA + 5.1));
    col += starCol * (starA * 2.2 + starB * 3.5) * smoothstep(-0.02, 0.12, d.y);
    // Soft cyan-violet lunar horizon glow
    col += vec3(0.06, 0.09, 0.22) * exp(-abs(d.y) * 9.0);
    gl_FragColor = vec4(col, 1.0);
    return;
  }
  float c = cos(uRotation);
  float s = sin(uRotation);
  // inverse of the world rotation applied to the HDRI
  vec3 q = vec3(c * d.x - s * d.z, d.y, s * d.x + c * d.z);
  vec2 uv = vec2(atan(q.z, q.x) * 0.15915494309 + 0.5, asin(clamp(q.y, -1.0, 1.0)) * 0.31830988618 + 0.5);
  // avoid the derivative seam at the +/-PI wrap
  vec3 col = uHasSky > 0.5 ? textureGrad(tSky, uv, vec2(0.0003, 0.0), vec2(0.0, 0.0003)).rgb : uFallback;
  gl_FragColor = vec4(col * uIntensity * uTint * uGainScale, 1.0);
}
`;

export type RealisticSkyDome = {
  mesh: THREE.Mesh;
  setBiome(tint: [number, number, number], spaceMode: boolean): void;
  /** Scale on the sky's own brightness (1 = as captured). Used to open up the summer sky. */
  setGainScale(scale: number): void;
  /** Call every frame: keeps the dome centred on the camera and hooks up the HDRI when loaded. */
  update(renderer: THREE.WebGLRenderer, camera: THREE.Camera, rotationY: number, id?: RealisticSkyId): void;
  dispose(): void;
};

export function createRealisticHdriDome(): RealisticSkyDome {
  const geo = new THREE.IcosahedronGeometry(1, 3);
  const mat = new THREE.ShaderMaterial({
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    glslVersion: THREE.GLSL3,
    uniforms: {
      tSky: { value: null },
      uRotation: { value: 0 },
      uIntensity: { value: REALISTIC_SKY.fillGain },
      uHasSky: { value: 0 },
      uFallback: { value: REALISTIC_HORIZON_COLOR.clone() },
      uTint: { value: new THREE.Vector3(1, 1, 1) },
      uSpaceMode: { value: 0 },
      uGainScale: { value: 1 },
    },
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: true,
    fog: false,
    toneMapped: false,
  });
  // GLSL3 path: three converts gl_FragColor / texture2D for us only in GLSL1 style shaders,
  // so keep the classic style and let three handle the conversion instead.
  mat.glslVersion = null;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;
  mesh.userData.realisticSkyDome = true;
  return {
    mesh,
    setBiome(tint, spaceMode) {
      (mat.uniforms.uTint.value as THREE.Vector3).set(tint[0], tint[1], tint[2]);
      mat.uniforms.uSpaceMode.value = spaceMode ? 1 : 0;
    },
    setGainScale(scale) {
      mat.uniforms.uGainScale.value = scale;
    },
    update(renderer, camera, rotationY, id = "afternoon") {
      const sky = getRealisticSky(renderer, id);
      // (until a sky has loaded the one already on the dome stays up)
      if (sky.background && mat.uniforms.tSky.value !== sky.background) {
        mat.uniforms.tSky.value = sky.background;
        mat.uniforms.uHasSky.value = 1;
      }
      if (sky.background) mat.uniforms.uIntensity.value = realisticSkyGain(id);
      mat.uniforms.uRotation.value = rotationY;
      mesh.position.setFromMatrixPosition(camera.matrixWorld);
    },
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}
