import * as THREE from "three";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";

// ============================================================================
// Realistic render pipeline (used only by Realistiskt golf rendering)
//   scene (HDR, MSAA, depth texture)
//     -> half-res ground-truth-style ambient occlusion from depth (contact shadows)
//     -> depth-aware blur
//     -> composite: AO + the shade of drifting clouds + distance / height haze (blue first, as air
//        scatters it) with sun in-scatter
//     -> subtle bloom
//     -> light sharpening + filmic tone mapping + neutral camera grade (white balance, contrast,
//        vignette, grain)
//     -> screen markers (the pin's distance board) over the finished picture
// ============================================================================

/**
 * Layer of the screen markers. The scene's camera does not see it: a marker is drawn after the
 * picture is finished (see realisticOverlays).
 */
export const REALISTIC_OVERLAY_LAYER = 3;

/**
 * Markers on the screen that are not things on the course (the pin's distance board). They are
 * drawn over the finished picture, at the screen's own resolution: in the scene a board 500 m off
 * stood behind 500 m of haze, under the clouds' shade and the camera's exposure, and could not be
 * read. A marker is on REALISTIC_OVERLAY_LAYER only, and is drawn while it is shown in the scene
 * being rendered.
 */
export const realisticOverlays = new Set<THREE.Object3D>();

function shownIn(object: THREE.Object3D, scene: THREE.Scene): boolean {
  let o: THREE.Object3D | null = object;
  while (o) {
    if (!o.visible) return false;
    if (o === scene) return true;
    o = o.parent;
  }
  return false;
}

export type RealisticFrameSettings = {
  sunDir: THREE.Vector3;
  /** Linear-space haze colour (should match the HDRI horizon). */
  fogColor: THREE.Color;
  /** Linear-space colour of the forward-scattered sun glow inside the haze. */
  fogSunColor: THREE.Color;
  fogDensity: number;
  fogHeightFalloff: number;
  fogBaseY: number;
  fogMax: number;
  /**
   * Scale on the low, pale veil laid over everything from about 170 m out (1 = as authored).
   * Realistic Summer turns it down so distant woods keep their own greens.
   */
  horizonVeil?: number;
  /**
   * How much sooner each colour (r, g, b) is scattered than the haze as a whole. Air scatters blue
   * light first: at a few hundred metres its veil is thin and blue and the trees behind it keep
   * their own greens and their shade, and only far off does it close to the haze colour. With one
   * even veil of that (pale) colour at every distance, (1, 1, 1), a wood two hundred metres away
   * stood milky and grey.
   */
  hazeSpectrum: THREE.Vector3;
  /** Depth of the shade under a drifting cloud on sunlit ground, 0..1 (0 = no cloud shade). */
  cloudShade: number;
  /** How much of the ground lies under cloud, 0..1 (about a third of it at 0.4). */
  cloudCover: number;
  /** The clouds' drift over the ground (m/s along x and z). */
  cloudWind: THREE.Vector2;
  exposure: number;
  aoIntensity: number;
  aoRadius: number;
  bloomStrength: number;
  /** Scene-linear radiance above which highlights bloom (only sun glints and the solar disc). */
  bloomThreshold: number;
  /** Film response: ACES filmic (punchy, for projector screens) or AgX (softer highlights). */
  toneMapping: "aces" | "agx";
  contrast: number;
  saturation: number;
  /** Fine detail lifted against its surroundings (an unsharp mask on luminance), 0 = none. */
  sharpen: number;
  vignette: number;
  grain: number;
  /** Multiplies the final colour for white balance (linear, applied before tone mapping). */
  whiteBalance: THREE.Color;
};

export const DEFAULT_REALISTIC_FRAME: RealisticFrameSettings = {
  sunDir: new THREE.Vector3(0.5, 0.6, 0.4).normalize(),
  fogColor: new THREE.Color(0.62, 0.72, 0.86),
  fogSunColor: new THREE.Color(1.0, 0.9, 0.74),
  fogDensity: 0.0005,
  fogHeightFalloff: 0.012,
  fogBaseY: 0,
  fogMax: 0.86,
  horizonVeil: 1,
  hazeSpectrum: new THREE.Vector3(0.5, 0.72, 1.1),
  cloudShade: 0.5,
  cloudCover: 0.34,
  cloudWind: new THREE.Vector2(7, 3),
  exposure: 0.62,
  aoIntensity: 0.75,
  aoRadius: 0.55,
  bloomStrength: 0.12,
  bloomThreshold: 4.5,
  toneMapping: "aces",
  contrast: 1.11,
  saturation: 1.10,
  sharpen: 0.5,
  vignette: 0.14,
  grain: 0.012,
  whiteBalance: new THREE.Color(1.0, 1.0, 1.0),
};

/** Pixel budget of the HDR scene target (a little above 1920x1080). */
const MAX_SCENE_PIXELS = 2_304_000;

const FS_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const AO_FRAG = /* glsl */ `
precision highp float;
uniform highp sampler2D tDepth;
uniform mat4 uProj;
uniform mat4 uProjInv;
uniform vec2 uTexel;
uniform float uRadius;
uniform float uIntensity;
uniform float uMaxDist;
varying vec2 vUv;

vec3 viewPos(vec2 uv) {
  float d = texture2D(tDepth, uv).x;
  vec4 c = vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
  vec4 v = uProjInv * c;
  return v.xyz / v.w;
}
float ign(vec2 p) {
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}
void main() {
  float d0 = texture2D(tDepth, vUv).x;
  if (d0 >= 0.999995) { gl_FragColor = vec4(1.0); return; }
  vec3 P = viewPos(vUv);
  float dist = -P.z;
  if (dist > uMaxDist) { gl_FragColor = vec4(1.0); return; }
  vec3 Pr = viewPos(vUv + vec2(uTexel.x, 0.0));
  vec3 Pl = viewPos(vUv - vec2(uTexel.x, 0.0));
  vec3 Pu = viewPos(vUv + vec2(0.0, uTexel.y));
  vec3 Pd = viewPos(vUv - vec2(0.0, uTexel.y));
  vec3 dx = abs(Pr.z - P.z) < abs(P.z - Pl.z) ? Pr - P : P - Pl;
  vec3 dy = abs(Pu.z - P.z) < abs(P.z - Pd.z) ? Pu - P : P - Pd;
  vec3 N = normalize(cross(dx, dy));

  float rUv = uRadius * uProj[1][1] * 0.5 / dist;
  rUv = clamp(rUv, 3.0 * uTexel.y, 0.09);
  float aspect = uTexel.x / uTexel.y;
  float ang = ign(gl_FragCoord.xy) * 6.2831853;
  float bias = 0.012 + dist * 0.0022;
  float sum = 0.0;
  const int SAMPLES = 11;
  for (int i = 0; i < SAMPLES; i++) {
    float t = (float(i) + 0.5) / float(SAMPLES);
    float a = ang + t * 15.079644; // 2.4 turns
    vec2 off = vec2(cos(a) * aspect, sin(a)) * rUv * sqrt(t);
    vec3 S = viewPos(vUv + off);
    vec3 v = S - P;
    float vv = dot(v, v);
    float vn = dot(v, N);
    float falloff = clamp(1.0 - vv / (uRadius * uRadius * 2.6), 0.0, 1.0);
    sum += max(0.0, vn - bias) / (vv + 0.004) * falloff;
  }
  float occ = sum / float(SAMPLES) * uRadius * uIntensity;
  float ao = clamp(1.0 - occ, 0.0, 1.0);
  ao = mix(ao, 1.0, smoothstep(uMaxDist * 0.6, uMaxDist, dist));
  gl_FragColor = vec4(ao, 0.0, 0.0, 1.0);
}
`;

const BLUR_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tAo;
uniform highp sampler2D tDepth;
uniform vec2 uDir;
uniform float uNear;
uniform float uFar;
varying vec2 vUv;
float lin(float d) {
  float z = d * 2.0 - 1.0;
  return 2.0 * uNear * uFar / (uFar + uNear - z * (uFar - uNear));
}
void main() {
  float c = lin(texture2D(tDepth, vUv).x);
  float sum = texture2D(tAo, vUv).r * 0.25;
  float wsum = 0.25;
  for (int i = 1; i <= 4; i++) {
    float w = 0.22 - float(i) * 0.04;
    for (int s = -1; s <= 1; s += 2) {
      vec2 uv = vUv + uDir * float(i * s);
      float dz = abs(lin(texture2D(tDepth, uv).x) - c);
      float ww = w * clamp(1.0 - dz / (0.04 * c + 0.05), 0.0, 1.0);
      sum += texture2D(tAo, uv).r * ww;
      wsum += ww;
    }
  }
  gl_FragColor = vec4(sum / wsum, 0.0, 0.0, 1.0);
}
`;

const COMPOSITE_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tColor;
uniform sampler2D tAo;
uniform highp sampler2D tDepth;
uniform mat4 uInvViewProj;
uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform vec3 uFogColor;
uniform vec3 uFogSunColor;
uniform float uFogDensity;
uniform float uFogHeightFalloff;
uniform float uFogBaseY;
uniform float uFogMax;
uniform float uHorizonVeil;
uniform vec3 uHazeSpectrum;
uniform float uCloudShade;
uniform float uCloudCover;
uniform vec2 uCloudOffset;
uniform float uAoStrength;
varying vec2 vUv;
float cHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float cNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(cHash(i), cHash(i + vec2(1.0, 0.0)), f.x), mix(cHash(i + vec2(0.0, 1.0)), cHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  vec3 col = texture2D(tColor, vUv).rgb;
  float d = texture2D(tDepth, vUv).x;
  if (d < 0.999995) {
    float ao = texture2D(tAo, vUv).r;
    // Ambient occlusion mostly removes sky light: keep strongly sunlit pixels a little brighter
    float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
    vec4 src = texture2D(tColor, vUv);
    // scene alpha < 1 marks thin animated geometry (3D grass) that should receive little AO
    float aoMix = uAoStrength * (1.0 - 0.35 * smoothstep(0.35, 1.6, lum)) * clamp(src.a, 0.0, 1.0);
    vec3 aoTint = mix(vec3(1.0), vec3(ao * 0.96, ao, ao * 1.03), aoMix);
    col *= aoTint;

    vec4 clip = vec4(vUv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
    vec4 wp = uInvViewProj * clip;
    vec3 world = wp.xyz / wp.w;
    vec3 rd = world - uCamPos;
    float dist = length(rd);
    rd /= max(dist, 1e-4);
    // The shade of clouds drifting over the land: patches a few hundred metres across, cast along
    // the sun from a deck 900 m up. Under one a sunlit surface loses the sun's share of its light
    // and keeps the blue of the sky; what already stands in shade has no sun to lose. (Which it is
    // is read from how bright the pixel is: the composite does not know what lit it.)
    if (uCloudShade > 0.001) {
      vec2 cp = (world.xz + uSunDir.xz * ((900.0 - world.y) / max(uSunDir.y, 0.15)) + uCloudOffset) / 380.0;
      float n = cNoise(cp) * 0.58 + cNoise(cp * 2.13 + 17.3) * 0.29 + cNoise(cp * 4.7 + 5.1) * 0.13;
      float under = smoothstep(0.87 - uCloudCover, 1.13 - uCloudCover, n);
      float sunlit = smoothstep(0.015, 0.2, dot(col, vec3(0.2126, 0.7152, 0.0722)));
      col *= mix(vec3(1.0), vec3(0.46, 0.52, 0.62), under * sunlit * uCloudShade);
    }
    float k = rd.y * uFogHeightFalloff;
    float integ = abs(k) > 1e-5 ? (1.0 - exp(-dist * k)) / k : dist;
    float amt = uFogDensity * exp(-(uCamPos.y - uFogBaseY) * uFogHeightFalloff) * integ;
    vec3 fog = clamp(1.0 - exp(-amt * uHazeSpectrum), 0.0, uFogMax);
    // haze glows towards the sun: a tight core around the disc plus a broad warm lobe, so the far
    // ridges melt into light instead of standing as a grey bank
    float sunCos = max(dot(rd, uSunDir), 0.0);
    float sunAmt = 0.55 * pow(sunCos, 7.0) + 0.32 * sunCos * sunCos;
    vec3 fogCol = mix(uFogColor, uFogSunColor, sunAmt);
    // Subtle low-altitude aerial depth layer that softens far 3D-to-vista transitions cleanly
    float farHorizonVeil = smoothstep(170.0, 560.0, dist) * exp(-max(world.y - uFogBaseY, 0.0) * 0.022) * 0.22 * uHorizonVeil;
    vec3 totalFog = clamp(fog + vec3(farHorizonVeil * 0.85, farHorizonVeil * 0.95, farHorizonVeil * 1.08), 0.0, uFogMax);
    col = mix(col, fogCol, totalFog);
  }
  gl_FragColor = vec4(col, 1.0);
}
`;

const FINAL_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tColor;
uniform float uExposure;
uniform float uContrast;
uniform float uSaturation;
uniform float uVignette;
uniform float uGrain;
uniform float uTime;
uniform vec3 uWhiteBalance;
uniform float uToneMap;
uniform vec2 uTexel;
uniform float uSharpen;
uniform sampler2D tMark;
varying vec2 vUv;
float lumOf(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

// ACES filmic (Stephen Hill's RRT + ODT fit, as in three.js)
vec3 acesRrtOdtFit(vec3 v) {
  vec3 a = v * (v + 0.0245786) - 0.000090537;
  vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
  return a / b;
}
vec3 acesFilmic(vec3 color) {
  const mat3 ACESInputMat = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
  const mat3 ACESOutputMat = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
  color = ACESInputMat * (color / 0.6);
  color = acesRrtOdtFit(color);
  return clamp(ACESOutputMat * color, 0.0, 1.0);
}

// AgX (Troy Sobotka) as used by three.js / Blender 4
vec3 agxDefaultContrastApprox(vec3 x) {
  vec3 x2 = x * x;
  vec3 x4 = x2 * x2;
  return + 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
}
vec3 agx(vec3 color) {
  const mat3 LINEAR_REC2020_TO_LINEAR_SRGB = mat3(
    vec3(1.6605, -0.1246, -0.0182), vec3(-0.5876, 1.1329, -0.1006), vec3(-0.0728, -0.0083, 1.1187));
  const mat3 LINEAR_SRGB_TO_LINEAR_REC2020 = mat3(
    vec3(0.6274, 0.0691, 0.0164), vec3(0.3293, 0.9195, 0.0880), vec3(0.0433, 0.0113, 0.8956));
  const mat3 AgXInsetMatrix = mat3(
    vec3(0.856627153315983, 0.137318972929847, 0.11189821299995),
    vec3(0.0951212405381588, 0.761241990602591, 0.0767994186031903),
    vec3(0.0482516061458583, 0.101439036467562, 0.811302368396859));
  const mat3 AgXOutsetMatrix = mat3(
    vec3(1.1271005818144368, -0.1413297634984383, -0.14132976349843826),
    vec3(-0.11060664309660323, 1.157823702216272, -0.11060664309660294),
    vec3(-0.016493938717834573, -0.016493938717834257, 1.2519364065950405));
  const float AgxMinEv = -12.47393;
  const float AgxMaxEv = 4.026069;
  color = LINEAR_SRGB_TO_LINEAR_REC2020 * color;
  color = AgXInsetMatrix * color;
  color = max(color, 1e-10);
  color = log2(color);
  color = (color - AgxMinEv) / (AgxMaxEv - AgxMinEv);
  color = clamp(color, 0.0, 1.0);
  color = agxDefaultContrastApprox(color);
  color = AgXOutsetMatrix * color;
  color = pow(max(vec3(0.0), color), vec3(2.2));
  color = LINEAR_REC2020_TO_LINEAR_SRGB * color;
  return clamp(color, 0.0, 1.0);
}
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
void main() {
  vec3 src = texture2D(tColor, vUv).rgb;
  // Fine detail (blades, leaves, the grain of sand) is lifted a little against what surrounds it,
  // as a lens and a camera's own sharpening do. Worked on the ratio of luminances before tone
  // mapping, so a glint beside deep shade gets no halo.
  if (uSharpen > 0.001) {
    // (Not the 3D grass. Thin blades are where a picture shimmers when the camera moves, and
    //  sharpened they shimmered a third more: measured as the change between two frames 5 mm apart.
    //  The scene's alpha marks them, as it does for the AO.)
    float keep = smoothstep(0.3, 0.8, texture2D(tMark, vUv).a);
    float l0 = lumOf(src);
    float ln = 0.25 * (lumOf(texture2D(tColor, vUv + vec2(uTexel.x, 0.0)).rgb) + lumOf(texture2D(tColor, vUv - vec2(uTexel.x, 0.0)).rgb)
      + lumOf(texture2D(tColor, vUv + vec2(0.0, uTexel.y)).rgb) + lumOf(texture2D(tColor, vUv - vec2(0.0, uTexel.y)).rgb));
    src *= clamp(1.0 + uSharpen * keep * (l0 - ln) / max(max(l0, ln), 1e-4), 0.7, 1.35);
  }
  vec3 col = src * uWhiteBalance * uExposure;
  col = uToneMap > 0.5 ? acesFilmic(col) : agx(col);
  // display-linear -> sRGB
  col = mix(col * 12.92, 1.055 * pow(col, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, col));
  // gentle camera response: contrast around mid grey + natural saturation
  col = clamp((col - 0.5) * uContrast + 0.5, 0.0, 1.0);
  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(l), col, uSaturation);
  vec2 q = (vUv - 0.5) * vec2(1.12, 1.0);
  col *= 1.0 - uVignette * smoothstep(0.38, 1.0, length(q) * 1.28);
  float g = hash12(gl_FragCoord.xy + fract(uTime) * 311.0) - 0.5;
  col += g * uGrain * (1.0 - 0.6 * l);
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

function makeMat(frag: string, uniforms: Record<string, THREE.IUniform>): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: FS_VERT,
    fragmentShader: frag,
    uniforms,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
}

export class RealisticRenderPipeline {
  private readonly renderer: THREE.WebGLRenderer;
  private sceneRT: THREE.WebGLRenderTarget;
  private aoRT: THREE.WebGLRenderTarget;
  private aoBlurRT: THREE.WebGLRenderTarget;
  private compRT: THREE.WebGLRenderTarget;
  private readonly aoMat: THREE.ShaderMaterial;
  private readonly blurMat: THREE.ShaderMaterial;
  private readonly compMat: THREE.ShaderMaterial;
  private readonly finalMat: THREE.ShaderMaterial;
  private readonly quad: FullScreenQuad;
  private readonly bloom: UnrealBloomPass;
  private width = 0;
  private height = 0;
  private readonly tmpSize = new THREE.Vector2();
  private readonly invViewProj = new THREE.Matrix4();
  /** How far the clouds have drifted (m). */
  private readonly cloudOffset = new THREE.Vector2();
  private time = 0;

  constructor(renderer: THREE.WebGLRenderer) {
    this.renderer = renderer;
    const depthTexture = new THREE.DepthTexture(4, 4);
    depthTexture.type = THREE.UnsignedIntType;
    this.sceneRT = new THREE.WebGLRenderTarget(4, 4, {
      type: THREE.HalfFloatType,
      samples: 4,
      depthTexture,
      depthBuffer: true,
    });
    this.aoRT = new THREE.WebGLRenderTarget(2, 2, { depthBuffer: false });
    this.aoBlurRT = new THREE.WebGLRenderTarget(2, 2, { depthBuffer: false });
    this.compRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });

    this.aoMat = makeMat(AO_FRAG, {
      tDepth: { value: null },
      uProj: { value: new THREE.Matrix4() },
      uProjInv: { value: new THREE.Matrix4() },
      uTexel: { value: new THREE.Vector2() },
      uRadius: { value: 0.55 },
      uIntensity: { value: 1.0 },
      uMaxDist: { value: 85 },
    });
    this.blurMat = makeMat(BLUR_FRAG, {
      tAo: { value: null },
      tDepth: { value: null },
      uDir: { value: new THREE.Vector2() },
      uNear: { value: 0.25 },
      uFar: { value: 780 },
    });
    this.compMat = makeMat(COMPOSITE_FRAG, {
      tColor: { value: null },
      tAo: { value: null },
      tDepth: { value: null },
      uInvViewProj: { value: this.invViewProj },
      uCamPos: { value: new THREE.Vector3() },
      uSunDir: { value: new THREE.Vector3() },
      uFogColor: { value: new THREE.Color() },
      uFogSunColor: { value: new THREE.Color() },
      uFogDensity: { value: 0.001 },
      uFogHeightFalloff: { value: 0.02 },
      uFogBaseY: { value: 0 },
      uFogMax: { value: 0.9 },
      uHorizonVeil: { value: 1 },
      uHazeSpectrum: { value: new THREE.Vector3(1, 1, 1) },
      uCloudShade: { value: 0 },
      uCloudCover: { value: 0.34 },
      uCloudOffset: { value: this.cloudOffset },
      uAoStrength: { value: 1 },
    });
    this.finalMat = makeMat(FINAL_FRAG, {
      tColor: { value: null },
      uExposure: { value: 1 },
      uContrast: { value: 1.07 },
      uSaturation: { value: 1.06 },
      uVignette: { value: 0.14 },
      uGrain: { value: 0.012 },
      uTime: { value: 0 },
      uWhiteBalance: { value: new THREE.Color(1, 1, 1) },
      uToneMap: { value: 1 },
      uTexel: { value: new THREE.Vector2() },
      uSharpen: { value: 0 },
      tMark: { value: null },
    });
    this.quad = new FullScreenQuad(this.aoMat);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.05, 0.4, 1.0);
  }

  private ensureSize(): void {
    this.renderer.getDrawingBufferSize(this.tmpSize);
    // The scene is rendered at full resolution up to roughly 1080p (the simulator projector);
    // denser displays (Retina / 4K) render at that pixel budget and are upscaled in the final pass,
    // so the frame rate does not collapse on a laptop screen.
    const fullW = Math.max(2, Math.floor(this.tmpSize.x));
    const fullH = Math.max(2, Math.floor(this.tmpSize.y));
    const scale = Math.min(1, Math.sqrt(MAX_SCENE_PIXELS / (fullW * fullH)));
    const w = Math.max(2, Math.round(fullW * scale));
    const h = Math.max(2, Math.round(fullH * scale));
    if (w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;
    this.sceneRT.setSize(w, h);
    this.compRT.setSize(w, h);
    const hw = Math.max(1, Math.floor(w / 2));
    const hh = Math.max(1, Math.floor(h / 2));
    this.aoRT.setSize(hw, hh);
    this.aoBlurRT.setSize(hw, hh);
    // (a quarter of the scene's size each way: the glow is only the soft halo of sun glints and the
    //  solar disc, and at half size its five blurred levels cost most of a millisecond)
    this.bloom.setSize(Math.max(1, Math.floor(w / 4)), Math.max(1, Math.floor(h / 4)));
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, s: RealisticFrameSettings, dt = 1 / 60): void {
    const renderer = this.renderer;
    this.ensureSize();
    this.time += dt;
    const prevTarget = renderer.getRenderTarget();
    const prevAutoClear = renderer.autoClear;
    renderer.autoClear = true;

    for (const pass of realisticPrePasses) pass(renderer, scene, camera);

    // 1. Scene -> HDR MSAA target (linear, no tone mapping)
    renderer.setRenderTarget(this.sceneRT);
    renderer.clear();
    renderer.render(scene, camera);

    const depth = this.sceneRT.depthTexture;
    camera.updateMatrixWorld();
    this.invViewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).invert();

    // 2. AO (half res)
    const ao = this.aoMat.uniforms;
    ao.tDepth.value = depth;
    (ao.uProj.value as THREE.Matrix4).copy(camera.projectionMatrix);
    (ao.uProjInv.value as THREE.Matrix4).copy(camera.projectionMatrixInverse);
    (ao.uTexel.value as THREE.Vector2).set(1 / this.width, 1 / this.height);
    ao.uRadius.value = s.aoRadius;
    ao.uIntensity.value = s.aoIntensity;
    this.quad.material = this.aoMat;
    renderer.setRenderTarget(this.aoRT);
    this.quad.render(renderer);

    // 3. Depth-aware separable blur
    const bl = this.blurMat.uniforms;
    bl.tDepth.value = depth;
    bl.uNear.value = camera.near;
    bl.uFar.value = camera.far;
    this.quad.material = this.blurMat;
    bl.tAo.value = this.aoRT.texture;
    (bl.uDir.value as THREE.Vector2).set(1 / this.aoRT.width, 0);
    renderer.setRenderTarget(this.aoBlurRT);
    this.quad.render(renderer);
    bl.tAo.value = this.aoBlurRT.texture;
    (bl.uDir.value as THREE.Vector2).set(0, 1 / this.aoRT.height);
    renderer.setRenderTarget(this.aoRT);
    this.quad.render(renderer);

    // 4. Composite AO + haze
    const cu = this.compMat.uniforms;
    cu.tColor.value = this.sceneRT.texture;
    cu.tAo.value = this.aoRT.texture;
    cu.tDepth.value = depth;
    (cu.uCamPos.value as THREE.Vector3).setFromMatrixPosition(camera.matrixWorld);
    (cu.uSunDir.value as THREE.Vector3).copy(s.sunDir).normalize();
    (cu.uFogColor.value as THREE.Color).copy(s.fogColor);
    (cu.uFogSunColor.value as THREE.Color).copy(s.fogSunColor);
    cu.uFogDensity.value = s.fogDensity;
    cu.uFogHeightFalloff.value = s.fogHeightFalloff;
    cu.uFogBaseY.value = s.fogBaseY;
    cu.uFogMax.value = s.fogMax;
    cu.uHorizonVeil.value = s.horizonVeil ?? 1;
    (cu.uHazeSpectrum.value as THREE.Vector3).copy(s.hazeSpectrum);
    this.cloudOffset.addScaledVector(s.cloudWind, dt);
    cu.uCloudShade.value = s.cloudShade;
    cu.uCloudCover.value = s.cloudCover;
    cu.uAoStrength.value = 1;
    this.quad.material = this.compMat;
    renderer.setRenderTarget(this.compRT);
    this.quad.render(renderer);

    // 5. Subtle highlight bloom (sun glints on water / dew only)
    if (s.bloomStrength > 0.001) {
      this.bloom.strength = s.bloomStrength;
      this.bloom.radius = 0.35;
      this.bloom.threshold = s.bloomThreshold;
      this.bloom.render(renderer, this.compRT, this.compRT, dt, false);
    }

    // 6. Tone map + grade to the screen
    const fu = this.finalMat.uniforms;
    fu.tColor.value = this.compRT.texture;
    fu.uExposure.value = s.exposure;
    fu.uContrast.value = s.contrast;
    fu.uToneMap.value = s.toneMapping === "aces" ? 1 : 0;
    fu.uSaturation.value = s.saturation;
    fu.uSharpen.value = s.sharpen;
    fu.tMark.value = this.sceneRT.texture;
    (fu.uTexel.value as THREE.Vector2).set(1 / this.width, 1 / this.height);
    fu.uVignette.value = s.vignette;
    fu.uGrain.value = s.grain;
    fu.uTime.value = this.time;
    (fu.uWhiteBalance.value as THREE.Color).copy(s.whiteBalance);
    this.quad.material = this.finalMat;
    renderer.setRenderTarget(prevTarget);
    this.quad.render(renderer);

    // 7. Screen markers, over the finished picture
    if (realisticOverlays.size > 0) {
      const mask = camera.layers.mask;
      camera.layers.set(REALISTIC_OVERLAY_LAYER);
      renderer.autoClear = false;
      for (const marker of realisticOverlays) if (shownIn(marker, scene)) renderer.render(marker, camera);
      camera.layers.mask = mask;
    }
    renderer.autoClear = prevAutoClear;
  }

  dispose(): void {
    this.sceneRT.depthTexture?.dispose();
    this.sceneRT.dispose();
    this.aoRT.dispose();
    this.aoBlurRT.dispose();
    this.compRT.dispose();
    this.aoMat.dispose();
    this.blurMat.dispose();
    this.compMat.dispose();
    this.finalMat.dispose();
    this.bloom.dispose();
    this.quad.dispose();
  }
}

const pipelines = new WeakMap<THREE.WebGLRenderer, RealisticRenderPipeline>();

/**
 * Passes that must run before the main scene render (planar water reflections).
 * Each pass decides for itself whether it belongs to the scene being rendered.
 */
export const realisticPrePasses = new Set<(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) => void>();


export function getRealisticPipeline(renderer: THREE.WebGLRenderer): RealisticRenderPipeline {
  let p = pipelines.get(renderer);
  if (!p) {
    p = new RealisticRenderPipeline(renderer);
    pipelines.set(renderer, p);
  }
  return p;
}
