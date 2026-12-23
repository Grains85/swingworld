import * as THREE from "three";
import type { CourseField } from "./courseTerrain";
import {
  getBarkBumpTexture,
  getBarkTexture,
  getBotanicalLeafClusterTexture,
  type LeafClusterVariant,
} from "./photorealTextures";

// ============================================================================
// Next-Gen Photorealistic Golf Renderer Pipeline
// - Physical HDRI Sky + PMREM IBL Environment
// - Atmospheric Rayleigh/Mie Cumulus Sky Dome Shader
// - Multi-Layer PBR Terrain Splat Shader (mowed stripes, FBM micro/macro turf,
//   view-dependent grass velvet sheen, glossy damp shoreline)
// - 30,000+ Instanced 3D Wind-Swaying Curved Grass Blades
// - Multi-Branching Botanical Trees (flared roots, diverging limbs, outward
//   normal-bent translucent leaf canopies, Nordic pine evergreens & undergrowth)
// ============================================================================

export interface RealisticEnvironmentBundle {
  envMap: THREE.Texture;
  dispose: () => void;
}

const envCache = new WeakMap<THREE.WebGLRenderer, RealisticEnvironmentBundle>();

function fract(x: number): number {
  return x - Math.floor(x);
}

function hash2(x: number, y: number): number {
  return fract(Math.sin(x * 127.1 + y * 311.7) * 43758.5453123);
}

function smoothNoise2(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm2(x: number, y: number, octaves = 4): number {
  let v = 0;
  let amp = 0.5;
  let freq = 1.0;
  for (let i = 0; i < octaves; i++) {
    v += amp * smoothNoise2(x * freq, y * freq);
    freq *= 2.04;
    amp *= 0.5;
  }
  return v;
}

/**
 * Generates a high-dynamic-range (FloatType) equirectangular sky environment texture
 * with Rayleigh blue zenith, Mie horizon haze, sunlit cumulus clouds, bright HDR sun lobe,
 * and earthy ground bounce, then bakes it through PMREMGenerator for physical IBL.
 */
export function getOrCreateRealisticEnvironment(
  renderer: THREE.WebGLRenderer,
  sunDir = new THREE.Vector3(0.58, 0.46, 0.44).normalize(),
): RealisticEnvironmentBundle {
  const cached = envCache.get(renderer);
  if (cached) return cached;

  const width = 512;
  const height = 256;
  const data = new Float32Array(width * height * 4);

  const sDir = sunDir.clone().normalize();

  for (let y = 0; y < height; y++) {
    // v = 0 at top (zenith), 1 at bottom (nadir)
    const v = (y + 0.5) / height;
    const phi = v * Math.PI; // 0..PI
    const sinPhi = Math.sin(phi);
    const dirY = Math.cos(phi);

    for (let x = 0; x < width; x++) {
      const u = (x + 0.5) / width;
      const theta = u * Math.PI * 2.0;
      const dirX = sinPhi * Math.cos(theta);
      const dirZ = sinPhi * Math.sin(theta);

      let r = 0;
      let g = 0;
      let b = 0;

      if (dirY >= 0) {
        // Sky hemisphere: rich Rayleigh zenith -> crisp powder blue -> warm atmospheric horizon
        const hPow = Math.pow(1.0 - dirY, 2.35);
        const midPow = Math.pow(1.0 - dirY, 0.85);
        // Linear HDR colors
        const zenR = 0.09, zenG = 0.24, zenB = 0.64;
        const midR = 0.28, midG = 0.48, midB = 0.82;
        const horR = 0.78, horG = 0.84, horB = 0.90;

        r = zenR + (midR - zenR) * midPow;
        g = zenG + (midG - zenG) * midPow;
        b = zenB + (midB - zenB) * midPow;

        r = r + (horR - r) * hPow;
        g = g + (horG - g) * hPow;
        b = b + (horB - b) * hPow;

        // Soft volumetric cumulus cloud deck projected onto sky dome
        if (dirY > 0.035) {
          const invY = 1.0 / (dirY + 0.14);
          const cx = dirX * invY * 1.15 + 3.2;
          const cz = dirZ * invY * 1.15 + 1.7;
          const n = fbm2(cx, cz, 4);
          const cloudMask = Math.max(0, Math.min(1, (n - 0.49) / 0.26)) * Math.min(1, (dirY - 0.035) / 0.18) * (1.0 - Math.max(0, dirY - 0.72) * 1.6);
          if (cloudMask > 0.001) {
            const sunDotCloud = Math.max(0, dirX * sDir.x + dirY * sDir.y + dirZ * sDir.z);
            const lit = 0.68 + 0.45 * Math.pow(sunDotCloud, 1.5);
            const clR = 1.18 * lit;
            const clG = 1.14 * lit;
            const clB = 1.08 * lit;
            r = r * (1 - cloudMask) + clR * cloudMask;
            g = g * (1 - cloudMask) + clG * cloudMask;
            b = b * (1 - cloudMask) + clB * cloudMask;
          }
        }

        // Mie forward scattering & bright HDR solar disc
        const sunDot = Math.max(0, dirX * sDir.x + dirY * sDir.y + dirZ * sDir.z);
        const halo = Math.pow(sunDot, 10.0) * 0.55;
        const corona = Math.pow(sunDot, 96.0) * 2.8;
        const disc = Math.pow(sunDot, 900.0) * 14.0;
        r += (halo * 1.0 + corona * 1.08 + disc * 1.15);
        g += (halo * 0.88 + corona * 0.98 + disc * 1.06);
        b += (halo * 0.72 + corona * 0.82 + disc * 0.92);
      } else {
        // Ground bounce hemisphere: natural earthy olive-brown parkland bounce
        const gT = Math.min(1, -dirY * 2.4);
        const horR = 0.46, horG = 0.50, horB = 0.44;
        const grdR = 0.14, grdG = 0.17, grdB = 0.09;
        r = horR + (grdR - horR) * gT;
        g = horG + (grdG - horG) * gT;
        b = horB + (grdB - horB) * gT;
      }

      const idx = (y * width + x) * 4;
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = 1.0;
    }
  }

  const hdrTex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.FloatType);
  hdrTex.mapping = THREE.EquirectangularReflectionMapping;
  hdrTex.colorSpace = THREE.LinearSRGBColorSpace;
  hdrTex.magFilter = THREE.LinearFilter;
  hdrTex.minFilter = THREE.LinearFilter;
  hdrTex.needsUpdate = true;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const rt = pmrem.fromEquirectangular(hdrTex);
  hdrTex.dispose();
  pmrem.dispose();

  const bundle: RealisticEnvironmentBundle = {
    envMap: rt.texture,
    dispose: () => {
      rt.dispose();
      envCache.delete(renderer);
    },
  };
  envCache.set(renderer, bundle);
  return bundle;
}

/**
 * Procedural atmospheric Rayleigh/Mie daylight sky dome with layered sunlit cumulus clouds,
 * warm solar corona, and seamless horizon aerial perspective (matching the HDRI IBL).
 */
export interface RealisticSkyDomeHandle {
  mesh: THREE.Mesh;
  update: (timeSec: number, sunDir?: THREE.Vector3) => void;
  dispose: () => void;
}

export function createRealisticSkyDome(radius = 520): RealisticSkyDomeHandle {
  const geo = new THREE.SphereGeometry(radius, 48, 28);
  const uniforms = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.58, 0.44, 0.44).normalize() },
    uZenithColor: { value: new THREE.Color(0x285ba6) },
    uMidSkyColor: { value: new THREE.Color(0x6499d4) },
    uHorizonColor: { value: new THREE.Color(0xcbdbe8) },
    uGroundColor: { value: new THREE.Color(0x3a492a) },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: [
      "varying vec3 vDir;",
      "void main() {",
      "  vDir = normalize(position);",
      "  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);",
      "}",
    ].join("\n"),
    fragmentShader: [
      "uniform float uTime;",
      "uniform vec3 uSunDir;",
      "uniform vec3 uZenithColor;",
      "uniform vec3 uMidSkyColor;",
      "uniform vec3 uHorizonColor;",
      "uniform vec3 uGroundColor;",
      "varying vec3 vDir;",
      "",
      "float hash(vec2 p) {",
      "  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);",
      "}",
      "float noise(vec2 p) {",
      "  vec2 i = floor(p);",
      "  vec2 f = fract(p);",
      "  vec2 u = f * f * (3.0 - 2.0 * f);",
      "  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);",
      "}",
      "float fbm(vec2 p) {",
      "  float v = 0.0;",
      "  float a = 0.5;",
      "  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);",
      "  for (int i = 0; i < 5; i++) {",
      "    v += a * noise(p);",
      "    p = rot * p * 2.04;",
      "    a *= 0.5;",
      "  }",
      "  return v;",
      "}",
      "void main() {",
      "  vec3 d = normalize(vDir);",
      "  float y = d.y;",
      "  float midT = pow(clamp(1.0 - max(y, 0.0), 0.0, 1.0), 0.92);",
      "  float horT = pow(clamp(1.0 - max(y, 0.0), 0.0, 1.0), 3.1);",
      "  vec3 sky = mix(uZenithColor, uMidSkyColor, midT);",
      "  sky = mix(sky, uHorizonColor, horT);",
      "",
      "  // Warm Mie forward scatter near the sun & subtle horizon warmth",
      "  float sunDot = max(dot(d, normalize(uSunDir)), 0.0);",
      "  float mie = pow(sunDot, 5.5) * 0.24 + pow(sunDot, 36.0) * 0.42;",
      "  float sunDisc = smoothstep(0.9985, 0.9996, sunDot) * 2.2;",
      "  sky += vec3(1.0, 0.92, 0.78) * (mie + sunDisc) * smoothstep(-0.04, 0.08, y);",
      "",
      "  // Layered sunlit cumulus cloud deck with soft shaded undersides",
      "  if (y > 0.015) {",
      "    vec2 cloudUv = d.xz / (y + 0.16) * 0.85;",
      "    vec2 drift = vec2(uTime * 0.0045, uTime * 0.0018);",
      "    float baseN = fbm(cloudUv * 1.15 + drift + vec2(2.4, 1.1));",
      "    float detailN = fbm(cloudUv * 2.85 - drift * 0.6 + vec2(5.1, 3.7));",
      "    float shape = baseN * 0.74 + detailN * 0.26;",
      "    float cloudCov = smoothstep(0.47, 0.73, shape);",
      "    // Fade clouds cleanly into distant horizon haze and gently near zenith",
      "    float horizFade = smoothstep(0.015, 0.17, y);",
      "    cloudCov *= horizFade * 0.88;",
      "    // Directional cloud self-shadowing toward sun",
      "    vec2 sunStep = normalize(uSunDir.xz + vec2(0.001)) * 0.11;",
      "    float towardSun = fbm((cloudUv + sunStep) * 1.15 + drift + vec2(2.4, 1.1));",
      "    float cloudLit = clamp(0.60 + (baseN - towardSun) * 2.2 + pow(sunDot, 3.0) * 0.32, 0.32, 1.15);",
      "    vec3 cloudDark = mix(vec3(0.56, 0.64, 0.74), uHorizonColor * 0.9, 0.35);",
      "    vec3 cloudBright = vec3(1.02, 0.99, 0.94) + vec3(0.18, 0.13, 0.07) * pow(sunDot, 6.0);",
      "    vec3 cloudCol = mix(cloudDark, cloudBright, clamp(cloudLit, 0.0, 1.0));",
      "    sky = mix(sky, cloudCol, cloudCov);",
      "  }",
      "",
      "  // Below horizon blend into parkland ground tone",
      "  if (y < 0.0) {",
      "    sky = mix(uHorizonColor * 0.88, uGroundColor, smoothstep(0.0, -0.22, y));",
      "  }",
      "  gl_FragColor = vec4(sky, 1.0);",
      "  #include <tonemapping_fragment>",
      "  #include <colorspace_fragment>",
      "}",
    ].join("\n"),
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;

  return {
    mesh,
    update: (timeSec, sunDir) => {
      uniforms.uTime.value = timeSec;
      if (sunDir) uniforms.uSunDir.value.copy(sunDir).normalize();
    },
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}

/**
 * Enhances a Realistic terrain MeshStandardMaterial via onBeforeCompile with:
 * - World-space crisp mowed fairway stripes (subtle directional sheen + albedo + roughness)
 * - Multi-octave organic macro & micro grass FBM variation
 * - View-dependent retro-reflective grass velvet sheen (fuzz)
 * - Glossy wet dark shoreline earth/stone band near waterLevel
 */
export interface RealisticTerrainShaderOptions {
  teeHeading: number;
  waterLevel: number;
  hasWater: boolean;
  stripeWidth?: number;
  stripeStrength?: number;
}

export function enhanceRealisticTerrainMaterial(
  mat: THREE.MeshStandardMaterial,
  opts: RealisticTerrainShaderOptions,
): void {
  const cosH = Math.cos(opts.teeHeading);
  const sinH = Math.sin(opts.teeHeading);
  const stripeW = opts.stripeWidth ?? 4.6;
  const stripeStr = opts.stripeStrength ?? 0.068;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTeeRight = { value: new THREE.Vector2(cosH, sinH) };
    shader.uniforms.uWaterLevel = { value: opts.hasWater ? opts.waterLevel : -999.0 };
    shader.uniforms.uStripeWidth = { value: stripeW };
    shader.uniforms.uStripeStrength = { value: stripeStr };

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        [
          "#include <common>",
          "varying vec3 vRealWorldPos;",
          "varying vec3 vRealWorldNormal;",
        ].join("\n"),
      )
      .replace(
        "#include <worldpos_vertex>",
        [
          "#include <worldpos_vertex>",
          "vec4 realWp = modelMatrix * vec4(transformed, 1.0);",
          "vRealWorldPos = realWp.xyz;",
          "vRealWorldNormal = normalize(mat3(modelMatrix) * objectNormal);",
        ].join("\n"),
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        [
          "#include <common>",
          "uniform vec2 uTeeRight;",
          "uniform float uWaterLevel;",
          "uniform float uStripeWidth;",
          "uniform float uStripeStrength;",
          "varying vec3 vRealWorldPos;",
          "varying vec3 vRealWorldNormal;",
          "float realHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }",
          "float realNoise(vec2 p) {",
          "  vec2 i = floor(p); vec2 f = fract(p);",
          "  vec2 u = f * f * (3.0 - 2.0 * f);",
          "  return mix(mix(realHash(i), realHash(i + vec2(1.0, 0.0)), u.x), mix(realHash(i + vec2(0.0, 1.0)), realHash(i + vec2(1.0, 1.0)), u.x), u.y);",
          "}",
          "float realFbm(vec2 p) {",
          "  float v = 0.0; float a = 0.5;",
          "  for (int i = 0; i < 3; i++) { v += a * realNoise(p); p *= 2.07; a *= 0.5; }",
          "  return v;",
          "}",
        ].join("\n"),
      )
      .replace(
        "#include <color_fragment>",
        [
          "#include <color_fragment>",
          "{",
          "  vec2 wp = vRealWorldPos.xz;",
          "  float macroN = realFbm(wp * 0.045);",
          "  float medN = realFbm(wp * 0.24 + vec2(7.3, 4.1));",
          "  float microN = realNoise(wp * 3.8);",
          "  // Detect grassy turf vs sand bunker/dark shore by green dominance",
          "  float greenDom = clamp((diffuseColor.g - max(diffuseColor.r * 0.88, diffuseColor.b)) * 6.5, 0.0, 1.0);",
          "  // Crisp per-pixel directional mower stripes along tee axis",
          "  float crossDist = dot(wp, uTeeRight);",
          "  float stripeWave = smoothstep(-0.22, 0.22, sin(crossDist * 3.14159265 / uStripeWidth));",
          "  float stripeMod = mix(1.0 - uStripeStrength, 1.0 + uStripeStrength, stripeWave);",
          "  diffuseColor.rgb *= mix(1.0, stripeMod, greenDom * 0.85);",
          "  // Organic macro soil moisture + sunlit turf tonal variation",
          "  vec3 patchTint = mix(vec3(0.90, 0.93, 0.87), vec3(1.10, 1.07, 0.96), macroN);",
          "  diffuseColor.rgb *= mix(vec3(1.0), patchTint, 0.65);",
          "  diffuseColor.rgb *= (0.94 + medN * 0.12) * (0.96 + microN * 0.08);",
          "  // View-dependent retro-reflective sunlit grass velvet sheen (fuzz)",
          "  vec3 Vdir = normalize(cameraPosition - vRealWorldPos);",
          "  float ndotv = clamp(dot(normalize(vRealWorldNormal), Vdir), 0.0, 1.0);",
          "  float velvet = pow(1.0 - ndotv, 3.0) * greenDom * smoothstep(0.55, 0.95, vRealWorldNormal.y);",
          "  diffuseColor.rgb += vec3(0.085, 0.105, 0.042) * velvet;",
          "  // Damp dark shoreline stone/earth band right next to lake water",
          "  float aboveWater = vRealWorldPos.y - uWaterLevel;",
          "  float wetMask = 1.0 - smoothstep(-0.1, 0.62, aboveWater);",
          "  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.46, 0.48, 0.50), wetMask * 0.78);",
          "}",
        ].join("\n"),
      )
      .replace(
        "#include <roughnessmap_fragment>",
        [
          "#include <roughnessmap_fragment>",
          "{",
          "  vec2 wpR = vRealWorldPos.xz;",
          "  float crossR = dot(wpR, uTeeRight);",
          "  float stripeR = smoothstep(-0.22, 0.22, sin(crossR * 3.14159265 / uStripeWidth));",
          "  float microR = realNoise(wpR * 2.9);",
          "  roughnessFactor = clamp(roughnessFactor + mix(-0.045, 0.045, stripeR) + (microR - 0.5) * 0.08, 0.35, 0.98);",
          "  float wetR = 1.0 - smoothstep(-0.05, 0.52, vRealWorldPos.y - uWaterLevel);",
          "  roughnessFactor = mix(roughnessFactor, 0.24, wetR * 0.85);",
          "}",
        ].join("\n"),
      );
  };
  mat.customProgramCacheKey = () => "realistic-terrain-splat-v3";
}

// ============================================================================
// 30,000+ Instanced 3D Wind-Swaying Curved Grass Blades
// ============================================================================

/**
 * Builds a cluster of 3 curved, tapered 3D grass blades (3 vertical segments each = 15 tris).
 * Vertex attribute aBladeY (0..1) drives root-to-tip AO, subsurface tip glow, and quadratic wind bend.
 */
function buildCurvedGrassTuftGeometry(bladeHeight = 0.28, bladeWidth = 0.036, spread = 0.11): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const bladeYs: number[] = [];
  const indices: number[] = [];

  const blades = 3;
  const segs = 3;
  let vOffset = 0;

  for (let b = 0; b < blades; b++) {
    const ang = (b / blades) * Math.PI * 2 + 0.4;
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);
    const tx = -sinA;
    const tz = cosA;
    const ox = cosA * spread * (0.45 + 0.35 * (b % 2));
    const oz = sinA * spread * (0.45 + 0.35 * (b % 2));
    const h = bladeHeight * (0.82 + 0.34 * ((b * 37) % 10) / 10);
    const bend = h * (0.28 + 0.14 * (b % 2));

    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const y = h * t;
      const curveOut = bend * t * t;
      const cx = ox + cosA * curveOut;
      const cz = oz + sinA * curveOut;
      const halfW = bladeWidth * 0.5 * (1.0 - t * 0.92);

      const nx = cosA * (0.25 + 0.35 * t);
      const ny = 0.92 - 0.18 * t;
      const nz = sinA * (0.25 + 0.35 * t);
      const nLen = Math.hypot(nx, ny, nz) || 1;

      if (s === segs) {
        positions.push(cx, y, cz);
        normals.push(nx / nLen, ny / nLen, nz / nLen);
        bladeYs.push(1.0);
      } else {
        positions.push(cx - tx * halfW, y, cz - tz * halfW);
        normals.push(nx / nLen, ny / nLen, nz / nLen);
        bladeYs.push(t);

        positions.push(cx + tx * halfW, y, cz + tz * halfW);
        normals.push(nx / nLen, ny / nLen, nz / nLen);
        bladeYs.push(t);
      }
    }

    for (let s = 0; s < segs - 1; s++) {
      const r0 = vOffset + s * 2;
      const r1 = vOffset + (s + 1) * 2;
      indices.push(r0, r0 + 1, r1, r0 + 1, r1 + 1, r1);
    }
    const lastRow = vOffset + (segs - 1) * 2;
    const tip = vOffset + segs * 2;
    indices.push(lastRow, lastRow + 1, tip);
    vOffset = tip + 1;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute("aBladeY", new THREE.Float32BufferAttribute(bladeYs, 1));
  geo.setIndex(indices);
  return geo;
}

function createGrassBladeMaterial(
  timeUniform: { value: number },
  windStrength: number,
  sunDir = new THREE.Vector3(0.58, 0.46, 0.44).normalize(),
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.78,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = timeUniform;
    shader.uniforms.uWindStrength = { value: windStrength };
    shader.uniforms.uSunDir = { value: sunDir.clone() };

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        [
          "#include <common>",
          "attribute float aBladeY;",
          "varying float vBladeY;",
          "varying vec3 vGrassWorldPos;",
          "uniform float uWindTime;",
          "uniform float uWindStrength;",
        ].join("\n"),
      )
      .replace(
        "#include <begin_vertex>",
        [
          "#include <begin_vertex>",
          "vBladeY = aBladeY;",
          "vec3 instPos = vec3(0.0);",
          "#ifdef USE_INSTANCING",
          "instPos = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);",
          "#endif",
          "float wave1 = sin(uWindTime * 1.65 + instPos.x * 0.24 + instPos.z * 0.18);",
          "float wave2 = cos(uWindTime * 2.75 + instPos.x * 0.51 - instPos.z * 0.37) * 0.38;",
          "float bend = (wave1 + wave2) * uWindStrength * aBladeY * aBladeY;",
          "transformed.x += bend;",
          "transformed.z += bend * 0.48;",
          "transformed.y -= abs(bend) * 0.22;",
        ].join("\n"),
      )
      .replace(
        "#include <worldpos_vertex>",
        [
          "#include <worldpos_vertex>",
          "vec4 gwPos = vec4(transformed, 1.0);",
          "#ifdef USE_INSTANCING",
          "gwPos = instanceMatrix * gwPos;",
          "#endif",
          "vGrassWorldPos = (modelMatrix * gwPos).xyz;",
        ].join("\n"),
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        [
          "#include <common>",
          "varying float vBladeY;",
          "varying vec3 vGrassWorldPos;",
          "uniform vec3 uSunDir;",
        ].join("\n"),
      )
      .replace(
        "#include <color_fragment>",
        [
          "#include <color_fragment>",
          "{",
          "  // Root-to-tip ambient occlusion & sunlit translucent golden-green tips",
          "  float ao = mix(0.38, 1.18, pow(clamp(vBladeY, 0.0, 1.0), 0.72));",
          "  diffuseColor.rgb *= ao;",
          "  vec3 Vg = normalize(cameraPosition - vGrassWorldPos);",
          "  float sss = pow(max(dot(-Vg, normalize(uSunDir)), 0.0), 2.5) * vBladeY * 0.26;",
          "  diffuseColor.rgb += diffuseColor.rgb * vec3(1.15, 1.05, 0.65) * sss;",
          "}",
        ].join("\n"),
      );
  };
  mat.customProgramCacheKey = () => "realistic-grass-3d-" + windStrength.toFixed(2);
  return mat;
}

export interface GrassPlacement {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  rotY: number;
  hex: number;
}

/**
 * Builds 30,000+ instanced 3D wind-swaying grass blades for a Realistic course hole:
 * - Layer 1: Dense foreground & tee-apron lush bentgrass/rough tufts (0..38m)
 * - Layer 2: Tall golden-olive rough, fairway edges & lush shoreline reeds (12..95m)
 */
export function buildCourseInstancedGrassField(
  parent: THREE.Group,
  field: CourseField,
  rng: () => number,
  disposables: { dispose(): void }[],
  updaters: ((t: number) => void)[],
): void {
  const { hole } = field;
  const [teeX, teeZ] = hole.teePos;
  const cosH = Math.cos(field.teeHeading);
  const sinH = Math.sin(field.teeHeading);
  const windTime = { value: 0 };
  updaters.push((t) => {
    windTime.value = t;
  });

  const fgTints = [0x446829, 0x507630, 0x3b5d24, 0x5d8035, 0x55702e, 0x6e8238];
  const roughTints = [0x7d6b38, 0x8e7941, 0x685c30, 0x9c864a, 0x58632c, 0x736c36];
  const reedTints = [0x4c5a29, 0x656831, 0x7f703a, 0x3e4e24, 0x8d7942];

  const fgTufts: GrassPlacement[] = [];
  const tallTufts: GrassPlacement[] = [];

  // 1. Dense foreground & tee-box border lush 3D grass (framing bottom/sides of the 4m x 3m screen!)
  for (let i = 0; i < 8200 && fgTufts.length < 5600; i++) {
    const forward = -5.5 + rng() * 44.0;
    const sideSpread = forward < 12 ? 19.0 : 34.0;
    const side = (rng() - 0.5) * 2.0 * sideSpread;
    const x = teeX + sinH * forward + cosH * side;
    const z = teeZ - cosH * forward + sinH * side;

    const distFromTee = Math.hypot(x - teeX, z - teeZ);
    if (distFromTee < 2.65) continue;
    const cl = field.closestOnCenterline(x, z);
    const surf = field.sampleSurface(x, z);
    if (surf === "water" || surf === "bunker" || surf === "green") continue;

    const y = field.sampleHeight(x, z);
    if (y < field.waterLevel + 0.08) continue;

    const onFairway = cl.dist < hole.fairwayWidth * 0.5 - 0.4;
    if (onFairway) {
      if (forward > 10.0 || Math.abs(side) < 2.6) continue;
      if (rng() > 0.35) continue;
    }

    const scaleH = onFairway ? 0.42 + rng() * 0.32 : 0.78 + rng() * 0.85;
    fgTufts.push({
      x,
      y: y - 0.03,
      z,
      sx: 0.75 + rng() * 0.65,
      sy: scaleH,
      rotY: rng() * Math.PI * 2,
      hex: fgTints[Math.floor(rng() * fgTints.length)],
    });
  }

  // 2. Fairway/rough border tall golden-olive fescue & meadow grass (12..105m)
  for (let i = 0; i < 9500 && tallTufts.length < 5200; i++) {
    const sideSign = rng() < 0.5 ? -1 : 1;
    const forward = 8.0 + rng() * Math.min(115, hole.distanceM * 0.88);
    const edgeOffset = hole.fairwayWidth * 0.5 + 0.4 + Math.pow(rng(), 1.45) * 28.0;
    const x = teeX + sinH * forward + cosH * sideSign * edgeOffset;
    const z = teeZ - cosH * forward + sinH * sideSign * edgeOffset;
    const surf = field.sampleSurface(x, z);
    if (surf !== "rough") continue;
    const cl = field.closestOnCenterline(x, z);
    if (cl.dist < hole.fairwayWidth * 0.5 + 0.25) continue;
    if (field.greenNormDist(x, z) < 1.18) continue;
    const y = field.sampleHeight(x, z);
    if (y < field.waterLevel + 0.14) continue;

    const drift = smoothNoise2(x * 0.11, z * 0.11);
    if (drift < 0.30 && rng() > 0.25) continue;

    tallTufts.push({
      x,
      y: y - 0.04,
      z,
      sx: 0.85 + rng() * 0.95,
      sy: 0.75 + rng() * 1.15,
      rotY: rng() * Math.PI * 2,
      hex: roughTints[Math.floor(rng() * roughTints.length)],
    });
  }

  // 3. Dense lakeside shoreline reeds & sedge grass on BOTH near and far lake banks!
  for (const wh of hole.waterHazards) {
    const rot = wh.rot ?? 0;
    const reedCount = 1200;
    for (let i = 0; i < reedCount; i++) {
      const ang = (i / reedCount) * Math.PI * 2 + (rng() - 0.5) * 0.08;
      const distMult = 0.98 + rng() * 0.24;
      const lx = Math.cos(ang) * wh.rx * distMult;
      const lz = Math.sin(ang) * wh.rz * distMult;
      const x = wh.x + lx * Math.cos(rot) - lz * Math.sin(rot);
      const z = wh.z + lx * Math.sin(rot) + lz * Math.cos(rot);
      const y = field.sampleHeight(x, z);
      if (y < field.waterLevel - 0.08 || y > field.waterLevel + 2.4) continue;
      if (Math.hypot(x - teeX, z - teeZ) < 5.5) continue;
      const cl = field.closestOnCenterline(x, z);
      if (cl.dist < hole.fairwayWidth * 0.5 + 0.2) continue;
      tallTufts.push({
        x,
        y: Math.max(field.waterLevel - 0.04, y - 0.04),
        z,
        sx: 0.95 + rng() * 0.85,
        sy: 1.05 + rng() * 1.35,
        rotY: rng() * Math.PI * 2,
        hex: reedTints[Math.floor(rng() * reedTints.length)],
      });
    }
  }

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  if (fgTufts.length > 0) {
    const fgGeo = buildCurvedGrassTuftGeometry(0.32, 0.042, 0.11);
    const fgMat = createGrassBladeMaterial(windTime, 0.065);
    disposables.push(fgGeo, fgMat);
    const inst = new THREE.InstancedMesh(fgGeo, fgMat, fgTufts.length);
    inst.receiveShadow = true;
    for (let i = 0; i < fgTufts.length; i++) {
      const t = fgTufts[i];
      dummy.position.set(t.x, t.y, t.z);
      dummy.rotation.set(0, t.rotY, 0);
      dummy.scale.set(t.sx, t.sy, t.sx);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      color.setHex(t.hex);
      inst.setColorAt(i, color);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    parent.add(inst);
  }

  if (tallTufts.length > 0) {
    const tallGeo = buildCurvedGrassTuftGeometry(0.58, 0.048, 0.18);
    const tallMat = createGrassBladeMaterial(windTime, 0.13);
    disposables.push(tallGeo, tallMat);
    const inst = new THREE.InstancedMesh(tallGeo, tallMat, tallTufts.length);
    inst.receiveShadow = true;
    for (let i = 0; i < tallTufts.length; i++) {
      const t = tallTufts[i];
      dummy.position.set(t.x, t.y, t.z);
      dummy.rotation.set(0, t.rotY, 0);
      dummy.scale.set(t.sx, t.sy, t.sx);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      color.setHex(t.hex);
      inst.setColorAt(i, color);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    parent.add(inst);
  }
}

/**
 * Builds dense 3D wind-swaying grass tufts around the Driving Range tee bay & flank rough.
 */
export function buildDrivingRangeInstancedGrass(
  parent: THREE.Group,
  sampleGroundY: (x: number, z: number) => number,
  rng: () => number,
  disposables: { dispose(): void }[],
): { update: (t: number) => void } {
  const windTime = { value: 0 };
  const fgTints = [0x3d5c25, 0x48692c, 0x355320, 0x557330];
  const tallTints = [0x7e6d3a, 0x8e7b44, 0x675b30, 0x5c672e];

  const fgTufts: GrassPlacement[] = [];
  const tallTufts: GrassPlacement[] = [];

  for (let i = 0; i < 4200; i++) {
    const z = 2.0 - rng() * 42.0;
    const sideSign = rng() < 0.5 ? -1 : 1;
    const edgeJitter = (smoothNoise2(z * 0.14, sideSign * 4.3) - 0.5) * 6.5;
    const minX = z > -8.0 ? 4.8 : 13.5;
    const x = sideSign * (minX + edgeJitter + Math.pow(rng(), 1.25) * 28.0);
    if (Math.abs(x) < 3.8) continue;
    fgTufts.push({
      x,
      y: sampleGroundY(x, z) - 0.03,
      z,
      sx: 0.8 + rng() * 0.7,
      sy: 0.55 + rng() * 0.95,
      rotY: rng() * Math.PI * 2,
      hex: fgTints[Math.floor(rng() * fgTints.length)],
    });
  }

  for (let i = 0; i < 3800; i++) {
    const sideSign = rng() < 0.5 ? -1 : 1;
    const z = -6.0 - rng() * 210.0;
    const x = sideSign * (26.0 + Math.pow(rng(), 1.2) * 30.0);
    tallTufts.push({
      x,
      y: sampleGroundY(x, z) - 0.04,
      z,
      sx: 0.9 + rng() * 0.95,
      sy: 0.85 + rng() * 1.25,
      rotY: rng() * Math.PI * 2,
      hex: tallTints[Math.floor(rng() * tallTints.length)],
    });
  }

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  const fgGeo = buildCurvedGrassTuftGeometry(0.24, 0.034, 0.10);
  const fgMat = createGrassBladeMaterial(windTime, 0.06);
  disposables.push(fgGeo, fgMat);
  const fgInst = new THREE.InstancedMesh(fgGeo, fgMat, fgTufts.length);
  fgInst.receiveShadow = true;
  for (let i = 0; i < fgTufts.length; i++) {
    const t = fgTufts[i];
    dummy.position.set(t.x, t.y, t.z);
    dummy.rotation.set(0, t.rotY, 0);
    dummy.scale.set(t.sx, t.sy, t.sx);
    dummy.updateMatrix();
    fgInst.setMatrixAt(i, dummy.matrix);
    color.setHex(t.hex);
    fgInst.setColorAt(i, color);
  }
  fgInst.instanceMatrix.needsUpdate = true;
  if (fgInst.instanceColor) fgInst.instanceColor.needsUpdate = true;
  parent.add(fgInst);

  const tallGeo = buildCurvedGrassTuftGeometry(0.56, 0.048, 0.18);
  const tallMat = createGrassBladeMaterial(windTime, 0.12);
  disposables.push(tallGeo, tallMat);
  const tallInst = new THREE.InstancedMesh(tallGeo, tallMat, tallTufts.length);
  tallInst.receiveShadow = true;
  for (let i = 0; i < tallTufts.length; i++) {
    const t = tallTufts[i];
    dummy.position.set(t.x, t.y, t.z);
    dummy.rotation.set(0, t.rotY, 0);
    dummy.scale.set(t.sx, t.sy, t.sx);
    dummy.updateMatrix();
    tallInst.setMatrixAt(i, dummy.matrix);
    color.setHex(t.hex);
    tallInst.setColorAt(i, color);
  }
  tallInst.instanceMatrix.needsUpdate = true;
  if (tallInst.instanceColor) tallInst.instanceColor.needsUpdate = true;
  parent.add(tallInst);

  return {
    update: (t: number) => {
      windTime.value = t;
    },
  };
}

// ============================================================================
// Next-Gen Multi-Branching Botanical Trees & Outward Normal-Bent Canopies
// ============================================================================

export interface BranchingTreePlacement {
  x: number;
  y: number;
  z: number;
  scale: number;
  rotY: number;
  lean: number;
  tint: number;
}

function buildGnarledTrunkGeometry(height = 5.4, baseRadius = 0.42, topRadius = 0.13): THREE.BufferGeometry {
  const radialSegs = 8;
  const heightSegs = 6;
  const geo = new THREE.CylinderGeometry(topRadius, baseRadius, height, radialSegs, heightSegs, false);
  geo.translate(0, height * 0.5, 0);

  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const t = Math.max(0, Math.min(1, vy / height));
    const ang = Math.atan2(vz, vx);

    const rootFlare = Math.pow(Math.max(0, 1.0 - t * 3.8), 2.0) * (0.28 + 0.24 * Math.cos(ang * 4.0 + 0.5));
    const bendX = Math.sin(t * Math.PI * 1.15) * 0.18;
    const bendZ = Math.cos(t * Math.PI * 0.85) * 0.10 - 0.10;
    const radMult = 1.0 + rootFlare;

    pos.setXYZ(i, vx * radMult + bendX, vy, vz * radMult + bendZ);
  }
  geo.computeVertexNormals();
  return geo;
}

function buildCurvedLimbGeometry(length = 3.4, baseR = 0.17, tipR = 0.045): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(tipR, baseR, length, 6, 4, false);
  geo.translate(0, length * 0.5, 0);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const t = Math.max(0, Math.min(1, vy / length));
    const bend = Math.sin(t * Math.PI * 0.75) * 0.28;
    pos.setXYZ(i, vx + bend, vy, vz);
  }
  geo.computeVertexNormals();
  return geo;
}

function buildNormalBentLeafClusterGeometry(size = 4.65): THREE.BufferGeometry {
  const half = size * 0.5;
  const planes: [number, number][] = [
    [0, 0.10],
    [Math.PI / 3, -0.14],
    [(Math.PI * 2) / 3, 0.12],
  ];

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  let vBase = 0;
  for (const [ry, rx] of planes) {
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, 0));
    const corners: [number, number, number, number, number][] = [
      [-half, -half, 0, 0, 0],
      [half, -half, 0, 1, 0],
      [half, half, 0, 1, 1],
      [-half, half, 0, 0, 1],
    ];
    const v = new THREE.Vector3();
    for (const [cx, cy, cz, u, tv] of corners) {
      v.set(cx, cy, cz).applyMatrix4(m);
      positions.push(v.x, v.y, v.z);
      const n = v.clone().add(new THREE.Vector3(0, half * 0.42, 0)).normalize();
      normals.push(n.x, n.y, n.z);
      uvs.push(u, tv);
    }
    indices.push(vBase, vBase + 1, vBase + 2, vBase, vBase + 2, vBase + 3);
    vBase += 4;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

function enhanceBotanicalLeafMaterial(
  mat: THREE.MeshStandardMaterial,
  timeUniform: { value: number },
  sunDir = new THREE.Vector3(0.58, 0.46, 0.44).normalize(),
): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uLeafTime = timeUniform;
    shader.uniforms.uSunDir = { value: sunDir.clone() };
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        [
          "#include <common>",
          "uniform float uLeafTime;",
          "varying vec3 vLeafWorldPos;",
        ].join("\n"),
      )
      .replace(
        "#include <begin_vertex>",
        [
          "#include <begin_vertex>",
          "float lPhase = position.x * 0.7 + position.y * 0.5;",
          "#ifdef USE_INSTANCING",
          "lPhase += instanceMatrix[3][0] * 0.21 + instanceMatrix[3][2] * 0.17;",
          "#endif",
          "float flutter = sin(uLeafTime * 1.45 + lPhase) * 0.065 * clamp(uv.y, 0.0, 1.0);",
          "transformed.x += flutter;",
          "transformed.z += flutter * 0.55;",
        ].join("\n"),
      )
      .replace(
        "#include <worldpos_vertex>",
        [
          "#include <worldpos_vertex>",
          "vec4 lwPos = vec4(transformed, 1.0);",
          "#ifdef USE_INSTANCING",
          "lwPos = instanceMatrix * lwPos;",
          "#endif",
          "vLeafWorldPos = (modelMatrix * lwPos).xyz;",
        ].join("\n"),
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        [
          "#include <common>",
          "uniform vec3 uSunDir;",
          "varying vec3 vLeafWorldPos;",
        ].join("\n"),
      )
      .replace(
        "#include <emissivemap_fragment>",
        [
          "#include <emissivemap_fragment>",
          "{",
          "  vec3 Vl = normalize(cameraPosition - vLeafWorldPos);",
          "  float backLit = pow(max(dot(-Vl, normalize(uSunDir)), 0.0), 2.8);",
          "  totalEmissiveRadiance += diffuseColor.rgb * vec3(1.15, 0.92, 0.55) * backLit * 0.22;",
          "}",
        ].join("\n"),
      );
  };
  mat.customProgramCacheKey = () => "realistic-botanical-leaf-v3";
}

/**
 * Builds a next-gen multi-branching parkland forest with:
 * - Gnarled flared-root curved trunks + 4 diverging dark-bark primary boughs
 * - Outward normal-bent volumetric leaf canopies with wind flutter & sun translucency
 * - ~16% Nordic dark-green spruce/pine evergreens for authentic parkland silhouette variety
 * - Low woody undergrowth shrubs tucked along the forest floor so tree lines look grounded
 */
export function buildBranchingBotanicalForest(
  parent: THREE.Group,
  trees: BranchingTreePlacement[],
  isAutumn: boolean,
  disposables: { dispose(): void }[],
  updaters: ((t: number) => void)[],
  addUndergrowth = true,
): void {
  if (trees.length === 0) return;

  const leafTime = { value: 0 };
  updaters.push((t) => {
    leafTime.value = t;
  });

  const deciduousTrees: BranchingTreePlacement[] = [];
  const pineTrees: BranchingTreePlacement[] = [];
  for (let i = 0; i < trees.length; i++) {
    const tr = trees[i];
    if (tr.tint > 0.84) pineTrees.push(tr);
    else deciduousTrees.push(tr);
  }

  const barkTex = getBarkTexture();
  const barkBump = getBarkBumpTexture();
  const trunkMat = new THREE.MeshStandardMaterial({
    color: 0x4f4033,
    map: barkTex ?? undefined,
    bumpMap: barkBump ?? undefined,
    bumpScale: 0.16,
    roughness: 0.94,
    metalness: 0.0,
  });
  disposables.push(trunkMat);

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  // --- 1. Deciduous Gnarled Trunks + 4 Diverging Boughs ---
  if (deciduousTrees.length > 0) {
    const trunkGeo = buildGnarledTrunkGeometry(5.4, 0.38, 0.12);
    const limbGeo = buildCurvedLimbGeometry(3.4, 0.16, 0.042);
    disposables.push(trunkGeo, limbGeo);

    const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, deciduousTrees.length);
    trunkInst.castShadow = true;
    trunkInst.receiveShadow = true;

    const limbsPerTree = 4;
    const limbInst = new THREE.InstancedMesh(limbGeo, trunkMat, deciduousTrees.length * limbsPerTree);
    limbInst.castShadow = true;

    let limbIdx = 0;
    for (let i = 0; i < deciduousTrees.length; i++) {
      const tr = deciduousTrees[i];
      const hScale = tr.scale * (0.94 + tr.tint * 0.24);
      dummy.position.set(tr.x, tr.y - 0.32, tr.z);
      dummy.rotation.set(tr.lean, tr.rotY, tr.lean * 0.5);
      dummy.scale.set(tr.scale, hScale, tr.scale);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(i, dummy.matrix);

      for (let l = 0; l < limbsPerTree; l++) {
        const lang = tr.rotY + (l / limbsPerTree) * Math.PI * 2 + (l % 2) * 0.35;
        const yOff = (2.85 + l * 0.48) * hScale;
        const pitch = 0.56 + (l % 2) * 0.18;
        dummy.position.set(tr.x, tr.y + yOff, tr.z);
        dummy.rotation.set(pitch, lang, (l % 2 === 0 ? 1 : -1) * 0.12);
        dummy.scale.setScalar(tr.scale * (0.78 + (l % 3) * 0.11));
        dummy.updateMatrix();
        limbInst.setMatrixAt(limbIdx++, dummy.matrix);
      }
    }
    trunkInst.instanceMatrix.needsUpdate = true;
    limbInst.instanceMatrix.needsUpdate = true;
    parent.add(trunkInst, limbInst);

    // --- 2. Outward Normal-Bent Volumetric Autumn/Deciduous Leaf Canopies ---
    const buckets: Record<string, BranchingTreePlacement[]> = {
      "autumn-olive": [],
      deciduous: [],
      "autumn-gold": [],
      "autumn-orange": [],
      "autumn-crimson": [],
    };
    for (const tr of deciduousTrees) {
      const nt = tr.tint / 0.84;
      if (isAutumn) {
        if (nt < 0.22) buckets["autumn-orange"].push(tr);
        else if (nt < 0.47) buckets["autumn-gold"].push(tr);
        else if (nt < 0.60) buckets["autumn-crimson"].push(tr);
        else if (nt < 0.84) buckets["autumn-olive"].push(tr);
        else buckets.deciduous.push(tr);
      } else {
        if (nt < 0.42) buckets["autumn-olive"].push(tr);
        else if (nt < 0.78) buckets.deciduous.push(tr);
        else if (nt < 0.90) buckets["autumn-gold"].push(tr);
        else buckets["autumn-orange"].push(tr);
      }
    }

    const clusterGeo = buildNormalBentLeafClusterGeometry(4.35);
    disposables.push(clusterGeo);

    const clusterOffsets: [number, number, number, number, number][] = [
      [0.0, 6.6, 0.0, 1.24, 0.0],
      [1.85, 5.5, 0.95, 1.05, 0.7],
      [-1.85, 5.6, 0.85, 1.04, 2.1],
      [0.90, 5.4, -1.80, 1.02, 3.4],
      [-1.15, 5.7, -1.55, 1.02, 4.8],
      [0.35, 8.1, -0.25, 0.94, 1.3],
      [-0.45, 4.1, 0.55, 0.88, 2.8],
    ];
    const clustersPerTree = clusterOffsets.length;

    const variantTints: Record<string, number[]> = {
      "autumn-olive": [0xdfe8c6, 0xd0dfb4, 0xebf0d2, 0xc4d4a6],
      deciduous: [0xd4e6c0, 0xc4dba9, 0xdfebc8, 0xb8d19c],
      "autumn-gold": [0xfff0c4, 0xf7e1a6, 0xfff5d6, 0xecd290],
      "autumn-orange": [0xffdfc2, 0xf5cba4, 0xffe8d1, 0xebb98e],
      "autumn-crimson": [0xf7d0c4, 0xebbab0, 0xffddd4, 0xdfa89c],
    };

    for (const variant of Object.keys(buckets) as LeafClusterVariant[]) {
      const list = buckets[variant];
      if (list.length === 0) continue;
      const leafTex = getBotanicalLeafClusterTexture(variant);
      const leafMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: leafTex ?? undefined,
        alphaTest: 0.36,
        side: THREE.DoubleSide,
        roughness: 0.84,
        metalness: 0.0,
      });
      enhanceBotanicalLeafMaterial(leafMat, leafTime);
      disposables.push(leafMat);

      const inst = new THREE.InstancedMesh(clusterGeo, leafMat, list.length * clustersPerTree);
      inst.castShadow = true;
      inst.receiveShadow = true;

      const tints = variantTints[variant] ?? [0xffffff];
      let idx = 0;
      for (const tr of list) {
        const cosR = Math.cos(tr.rotY);
        const sinR = Math.sin(tr.rotY);
        const hScale = tr.scale * (0.94 + tr.tint * 0.22);
        for (let c = 0; c < clustersPerTree; c++) {
          const [ox, oy, oz, cScale, ry] = clusterOffsets[c];
          const wx = tr.x + (ox * cosR - oz * sinR) * tr.scale;
          const wz = tr.z + (ox * sinR + oz * cosR) * tr.scale;
          const wy = tr.y + oy * hScale;
          dummy.position.set(wx, wy, wz);
          dummy.rotation.set(tr.lean * 0.3, tr.rotY + ry, 0);
          dummy.scale.setScalar(tr.scale * cScale);
          dummy.updateMatrix();
          inst.setMatrixAt(idx, dummy.matrix);

          const baseHex = tints[(Math.floor(tr.tint * 100) + c) % tints.length];
          color.setHex(baseHex);
          if (oy >= 7.5) color.multiplyScalar(1.10);
          else if (oy <= 4.5) color.multiplyScalar(0.76);
          inst.setColorAt(idx, color);
          idx++;
        }
      }
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      parent.add(inst);
    }
  }

  // --- 3. Nordic Pine / Spruce Evergreens (feathery layered normal-bent conifer boughs) ---
  if (pineTrees.length > 0) {
    const pineTrunkGeo = buildGnarledTrunkGeometry(8.2, 0.28, 0.06);
    const pineClusterGeo = buildNormalBentLeafClusterGeometry(3.6);
    const pineLeafTex = getBotanicalLeafClusterTexture("autumn-olive");
    const pineMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: pineLeafTex ?? undefined,
      alphaTest: 0.34,
      roughness: 0.88,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    enhanceBotanicalLeafMaterial(pineMat, leafTime);
    disposables.push(pineTrunkGeo, pineClusterGeo, pineMat);

    const pTrunkInst = new THREE.InstancedMesh(pineTrunkGeo, trunkMat, pineTrees.length);
    pTrunkInst.castShadow = true;
    const pineTierOffsets: [number, number, number, number, number][] = [
      [0.0, 3.2, 0.0, 1.32, 0.0],
      [0.2, 4.9, -0.15, 1.12, 1.1],
      [-0.18, 6.6, 0.16, 0.92, 2.3],
      [0.12, 8.2, 0.10, 0.72, 3.6],
      [-0.08, 9.6, -0.08, 0.52, 4.9],
      [0.0, 10.8, 0.0, 0.36, 0.7],
    ];
    const tiersPerPine = pineTierOffsets.length;
    const pTierInst = new THREE.InstancedMesh(pineClusterGeo, pineMat, pineTrees.length * tiersPerPine);
    pTierInst.castShadow = true;
    pTierInst.receiveShadow = true;

    const pineColors = [0x4c6e46, 0x3f5e3b, 0x56784e, 0x456640];
    let ti = 0;
    for (let i = 0; i < pineTrees.length; i++) {
      const tr = pineTrees[i];
      const hScale = tr.scale * 1.14;
      dummy.position.set(tr.x, tr.y - 0.3, tr.z);
      dummy.rotation.set(tr.lean * 0.4, tr.rotY, 0);
      dummy.scale.set(tr.scale, hScale, tr.scale);
      dummy.updateMatrix();
      pTrunkInst.setMatrixAt(i, dummy.matrix);

      for (let t = 0; t < tiersPerPine; t++) {
        const [ox, oy, oz, rScale, ry] = pineTierOffsets[t];
        dummy.position.set(tr.x + ox * tr.scale, tr.y + oy * hScale, tr.z + oz * tr.scale);
        dummy.rotation.set(tr.lean * 0.25, tr.rotY + ry, 0);
        dummy.scale.set(tr.scale * rScale, hScale * (0.72 - t * 0.04), tr.scale * rScale);
        dummy.updateMatrix();
        pTierInst.setMatrixAt(ti, dummy.matrix);
        color.setHex(pineColors[(i + t) % pineColors.length]);
        if (t >= tiersPerPine - 2) color.multiplyScalar(1.14);
        else if (t === 0) color.multiplyScalar(0.80);
        pTierInst.setColorAt(ti, color);
        ti++;
      }
    }
    pTrunkInst.instanceMatrix.needsUpdate = true;
    pTierInst.instanceMatrix.needsUpdate = true;
    if (pTierInst.instanceColor) pTierInst.instanceColor.needsUpdate = true;
    parent.add(pTrunkInst, pTierInst);
  }

  // --- 4. Grounded Low Woody Undergrowth / Forest-Floor Shrubs ---
  if (addUndergrowth && trees.length > 0) {
    const shrubGeo = buildNormalBentLeafClusterGeometry(2.65);
    const shrubTex = getBotanicalLeafClusterTexture("autumn-olive");
    const shrubMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: shrubTex ?? undefined,
      alphaTest: 0.34,
      side: THREE.DoubleSide,
      roughness: 0.90,
    });
    enhanceBotanicalLeafMaterial(shrubMat, leafTime);
    disposables.push(shrubGeo, shrubMat);

    const shrubTrees = trees.filter((_, idx) => idx % 2 === 0);
    const shrubInst = new THREE.InstancedMesh(shrubGeo, shrubMat, shrubTrees.length);
    shrubInst.receiveShadow = true;
    const shrubTints = [0x4c5d30, 0x5c6633, 0x6f6834, 0x3e4f28, 0x7c6334];
    for (let i = 0; i < shrubTrees.length; i++) {
      const tr = shrubTrees[i];
      const ang = tr.rotY + 1.1;
      const off = 1.1 * tr.scale;
      dummy.position.set(tr.x + Math.cos(ang) * off, tr.y + 0.85 * tr.scale, tr.z + Math.sin(ang) * off);
      dummy.rotation.set(0, tr.rotY + 0.6, 0);
      dummy.scale.set(tr.scale * 1.05, tr.scale * 0.62, tr.scale * 1.05);
      dummy.updateMatrix();
      shrubInst.setMatrixAt(i, dummy.matrix);
      color.setHex(shrubTints[i % shrubTints.length]);
      shrubInst.setColorAt(i, color);
    }
    shrubInst.instanceMatrix.needsUpdate = true;
    if (shrubInst.instanceColor) shrubInst.instanceColor.needsUpdate = true;
    parent.add(shrubInst);
  }
}
