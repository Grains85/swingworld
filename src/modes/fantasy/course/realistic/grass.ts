import * as THREE from "three";
import type { RealisticGroundData } from "./groundData";
import { getGroundNoiseTexture, GROUND_NOISE_TEX_GLSL } from "./groundNoise";
import { GROUND_NOISE_GLSL } from "./terrainMaterial";
import { REALISTIC_SKY } from "./assetManifest";
import { realisticView } from "./viewState";

// ============================================================================
// Camera-centred instanced 3D grass for the Realistic renderer.
// Three wrap-around rings of tufts (110 000 instances, every blade real geometry)
// follow the camera so any lie on the course is surrounded by grass:
//   near ring : fine blades, 7.5 cm lattice, out to ~10 m ahead
//   mid ring  : coarser tufts, 20 cm lattice, out to ~35 m ahead
//   far ring  : tussocks on un-mown ground only, 1.25 m lattice, from ~21 m out to ~170 m ahead
// The rings are pushed forward along the view direction so the instances are spent where
// the camera is looking instead of behind it.
// Blade height / colour / density are read in the vertex shader from the same
// ground fields as the terrain shader, so the mown fairway edge, first cut,
// rough, fescue, bunker lips and the lake shore all line up exactly.
// ============================================================================

type RingSpec = {
  patch: number;
  spacing: number;
  blades: number;
  segments: number;
  bladeWidth: number;
  tuftRadius: number;
  heightMul: number;
  /** fade the mown-turf micro blades out at this distance */
  mownFar: number;
  innerFade: number;
  /** Tussock ring: nothing stands within this distance of the eye, nor on the first cut (0 = an ordinary ring). */
  tussockFrom?: number;
};

const NEAR: RingSpec = { patch: 12.0, spacing: 0.075, blades: 5, segments: 3, bladeWidth: 0.0062, tuftRadius: 0.045, heightMul: 1.0, mownFar: 7.0, innerFade: 0.0 };
// (five blades a tuft at 8.5 mm, where there were three at 12 mm: the same cover of finer grass. Long
//  fescue a few metres from the eye stood as reeds two centimetres broad.)
const MID: RingSpec = { patch: 44.0, spacing: 0.2, blades: 5, segments: 2, bladeWidth: 0.0085, tuftRadius: 0.12, heightMul: 1.12, mownFar: 0.0, innerFade: 4.5 };
// Beyond the mid ring un-mown ground was a flat picture: seen low across a slope a pixel is ten times
// deeper than it is wide, the scanned grain averages away and the rough lay as a smear of streaks.
// What the eye sees there in the field is not the ground but what stands on it. So tussocks stand on
// it: a few broad blades each, on rough and fescue only, out to where the haze takes over.
// (one triangle a blade: a tussock is never nearer than 21 m and is full grown at 38, where its
//  blades need no bend; nearer, a blade of one triangle stood as a thorn)
// (a tussock every 85 cm, where there was one every 1.25 m: beyond the mid ring the rough thinned at
//  once to tufts standing apart on bare ground, and the edge of the ring showed as a line across a slope)
const FAR: RingSpec = { patch: 240.0, spacing: 0.85, blades: 4, segments: 1, bladeWidth: 0.045, tuftRadius: 0.5, heightMul: 1.8, mownFar: 0.0, innerFade: 0.0, tussockFrom: 38.0 };

function buildTuftGeometry(spec: RingSpec, seed: number): THREE.InstancedBufferGeometry {
  let s = seed;
  const rnd = (): number => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  const shape: number[] = [];
  const blade: number[] = [];
  const index: number[] = [];
  const position: number[] = [];
  for (let b = 0; b < spec.blades; b++) {
    const ang = rnd() * Math.PI * 2;
    const rad = Math.sqrt(rnd());
    const ox = Math.cos(ang) * rad;
    const oz = Math.sin(ang) * rad;
    const yaw = rnd() * Math.PI * 2;
    const hMul = 0.62 + rnd() * 0.6;
    const base = shape.length / 2;
    for (let i = 0; i <= spec.segments; i++) {
      const t = i / spec.segments;
      if (i === spec.segments) {
        shape.push(0, 1);
        blade.push(ox, oz, yaw, hMul);
        position.push(0, 0, 0);
      } else {
        shape.push(-1, t, 1, t);
        blade.push(ox, oz, yaw, hMul, ox, oz, yaw, hMul);
        position.push(0, 0, 0, 0, 0, 0);
      }
    }
    for (let i = 0; i < spec.segments - 1; i++) {
      const a = base + i * 2;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const last = base + (spec.segments - 1) * 2;
    index.push(last, last + 1, last + 2);
  }
  const n = Math.round(spec.patch / spec.spacing);
  const cells = new Float32Array(n * n * 2);
  let k = 0;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      cells[k++] = (i + 0.5) * spec.spacing;
      cells[k++] = (j + 0.5) * spec.spacing;
    }
  }
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  // (never read: the vertex shader makes each blade's normal. But a geometry without normals is drawn
  //  flat shaded by three, which lit every blade by its own face instead of by that normal.)
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(new Float32Array(position.length), 3));
  geo.setAttribute("aShape", new THREE.Float32BufferAttribute(shape, 2));
  geo.setAttribute("aBlade", new THREE.Float32BufferAttribute(blade, 4));
  geo.setAttribute("aCell", new THREE.InstancedBufferAttribute(cells, 2));
  geo.setIndex(index);
  geo.instanceCount = n * n;
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
  return geo;
}

const VERT_PARS = /* glsl */ `
attribute vec2 aShape;
attribute vec4 aBlade;
attribute vec2 aCell;
uniform vec3 uGrassCam;
uniform vec3 uTrueCam;
uniform float uPatch;
uniform float uSpacing;
uniform float uBladeWidth;
uniform float uTuftRadius;
uniform float uHeightMul;
uniform float uMownFar;
uniform float uInnerFade;
uniform float uTussockFrom;
uniform float uFescueBoost;
uniform sampler2D tHeight;
uniform sampler2D tSlope;
uniform vec4 uHeightUv;
uniform float uHeightBase;
uniform sampler2D tSplatA;
uniform sampler2D tSplatB;
uniform vec4 uGroundRect;
uniform float uWaterLevel;
uniform float uHasWater;
uniform float uFringeNorm;
uniform float uAutumn;
uniform float uTime;
uniform vec3 uWind;
uniform vec2 uStripeDir;
uniform vec3 uGrassTint;
uniform vec3 uDryGrassColor;
uniform vec4 uRoughTarget;
varying vec3 vBladeCol;
varying float vBladeT;
${GROUND_NOISE_GLSL}
${GROUND_NOISE_TEX_GLSL}
`;

const VERT_MAIN = /* glsl */ `
vec3 grassPos;
vec3 objectNormal;
{
  vec2 rel = mod(aCell - uGrassCam.xz + uPatch * 0.5, uPatch) - uPatch * 0.5;
  vec2 cellW = uGrassCam.xz + rel;
  vec2 cellId = floor(cellW / uSpacing + 0.5);
  float r1 = gHash(cellId);
  float r2 = gHash(cellId + 17.13);
  float r3 = gHash(cellId + 39.71);
  float r4 = gHash(cellId + 71.37);
  vec2 tuftC = cellW + (vec2(r1, r2) - 0.5) * uSpacing * 0.96;
  vec2 root = tuftC + aBlade.xy * uTuftRadius;
  float h = texture2D(tHeight, root * uHeightUv.xy + uHeightUv.zw).r + uHeightBase;
  vec2 suv = (tuftC - uGroundRect.xy) * uGroundRect.zw;
  vec4 sa = texture2D(tSplatA, suv);
  vec4 sb = texture2D(tSplatB, suv);
  // the blades thin out over the last 3 m before the edge of the height field instead of ending in a wall
  vec2 edgeM = min(suv, 1.0 - suv) / (uGroundRect.zw * 3.0);
  float inside = clamp(min(edgeM.x, edgeM.y), 0.0, 1.0);

  float nLow = gTex(tuftC * 0.17).r;
  float nMid = gTex(tuftC * 1.1 + 31.7).g;
  float nMacro = gTex(tuftC * 0.031 + 11.0).b;
  float fwSd = sa.r + (nLow - 0.5) * 1.1 + (nMid - 0.5) * 0.14; // (the terrain shader's own line)
  float wFair = 1.0 - smoothstep(-0.02, 0.06, fwSd);
  float semiSd = fwSd - 8.0 - (nLow - 0.5) * 1.2; // the first cut is 8 m wide (courseFairway.ts SEMI_WIDTH)
  float wSemi = 1.0 - smoothstep(-0.05, 0.12, semiSd);
  float gN = sa.g;
  float wGreen = 1.0 - smoothstep(0.99, 1.01, gN);
  float wFringe = 1.0 - smoothstep(1.0 + uFringeNorm - 0.01, 1.0 + uFringeNorm + 0.01, gN);
  float wTee = 1.0 - smoothstep(-0.05, 0.08, sa.a);
  float bN = sa.b + (nMid - 0.5) * 0.07;
  float mown = max(max(wFair, wFringe), wTee);
  float hWater = h - uWaterLevel;
  float hasW = uHasWater * (1.0 - smoothstep(1.32, 1.5, sb.g));
  float shore = hasW * (1.0 - smoothstep(0.5, 1.5, hWater)) * step(0.1, hWater);
  float forest = sb.r;
  // (the terrain's own measure of where the long fescue stands, its biome's share of it included:
  //  on a links, where fescue is most of the ground, the blades used to stand rough-green on straw)
  float wFes = clamp(smoothstep(12.0, 22.0, fwSd + (nLow - 0.5) * 9.0) * smoothstep(0.5 - uFescueBoost * 0.35, 0.68 - uFescueBoost * 0.2, gTex(tuftC * 0.09 + 77.0).a) * (0.6 + uFescueBoost * 0.38), 0.0, 0.92);

  float ringD = length(rel);
  float camD = length(tuftC - uTrueCam.xz);
  // --- blade height by surface ---
  float roughH = mix(0.085, 0.19, r3) * mix(0.75, 1.25, nMid);
  roughH = mix(roughH, mix(0.3, 0.56, r4), wFes);
  roughH = mix(roughH, 0.068 + r3 * 0.03, wSemi);
  float lip = (1.0 - smoothstep(1.0, 1.16, bN)) * step(0.995, bN);
  // taller, ragged tufts along bunker lips, where the first cut meets the rough, and at the water's edge
  // (at a bunker only a little taller: long single blades stood along the lip as stray hairs)
  roughH = mix(roughH, 0.1 + r4 * 0.08, lip);
  roughH *= 1.0 + 0.4 * (1.0 - wSemi) * exp(-semiSd * semiSd / 0.6);
  roughH = mix(roughH, mix(0.32, 0.78, r4), shore * step(0.2, r1));
  roughH *= mix(1.0, 0.7, smoothstep(0.3, 0.8, forest));
  float mownH = (0.026 + r3 * 0.014) * (1.0 - smoothstep(uMownFar * 0.45, uMownFar, camD)) * step(0.5, uMownFar);
  float bladeH = mix(roughH, mownH, mown);
  // remove blades on greens, sand, water and thin them on the forest floor
  bladeH *= 1.0 - wGreen;
  bladeH *= smoothstep(0.985, 1.02, bN);
  bladeH *= mix(1.0, smoothstep(0.02, 0.22, hWater), hasW);
  bladeH *= step(r2, 1.0 - 0.6 * smoothstep(0.3, 0.75, forest));
  bladeH *= inside;
  // ring fades
  float edge = 1.0 - smoothstep(0.72, 0.97, ringD / (uPatch * 0.5));
  float innerF = uInnerFade > 0.0 ? smoothstep(uInnerFade * 0.35, uInnerFade, camD) * 0.75 + 0.25 : 1.0;
  bladeH *= edge * uHeightMul * aBlade.w * mix(1.0, innerF, 1.0 - mown);
  // The first cut is mown to a few centimetres: beyond the fine near ring its tufts, a hand apart,
  // stood as rows of dots on the ground. There it is left to the ground's own texture, as mown turf is.
  if (uSpacing > 0.1) bladeH *= 1.0 - wSemi * (1.0 - mown);
  if (uTussockFrom > 0.0) {
    // tussocks: none near the eye (the finer rings stand there), none on the first cut, and three
    // lattice points in ten left bare so they stand in no order
    bladeH *= smoothstep(uTussockFrom * 0.55, uTussockFrom, camD) * (1.0 - wSemi) * step(0.3, fract(r4 * 7.31 + r1 * 3.17));
  }

  // mown blades are laid over by the mower, alternately along and against its line of travel
  vec2 mowDir = vec2(-uStripeDir.y, uStripeDir.x);
  // (as on the ground under them: no bands on the fringe or in the pass round the fairway's edge)
  float greenM = (gN - 1.0) * 2.3 / uFringeNorm;
  float mowLay = smoothstep(-0.16, 0.16, sin(dot(tuftC, uStripeDir) * 1.122)) * 2.0 - 1.0;
  mowLay *= mix(smoothstep(1.94, 2.06, min(-fwSd, greenM - 2.3)) * mix(0.6, 1.0, smoothstep(3.0, 13.0, greenM)), 1.0, wTee);
  // --- blade geometry ---
  float t = aShape.y;
  float yaw = aBlade.z + r1 * 6.2831;
  vec3 side = vec3(cos(yaw), 0.0, sin(yaw));
  vec3 fwd = vec3(-side.z, 0.0, side.x);
  float curve = (0.25 + r4 * 0.55) * mix(1.0, 0.45, mown);
  // Distant blades are kept at least ~1.4 px wide with blunter tips and stand still:
  // sub-pixel blades that wave in the wind are what makes far grass sparkle and flicker.
  float farBlade = smoothstep(4.0, 16.0, camD);
  float taper = mix(1.0 - pow(t, 1.6), 1.0 - 0.62 * t, farBlade);
  float w = max(uBladeWidth * mix(1.0, 1.25, wFes), camD * 0.0012) * taper * step(0.0005, bladeH);
  float phase = root.x * 0.9 + root.y * 1.3;
  float gust = gNoise(root * 0.05 - vec2(uTime * 0.2, uTime * 0.11));
  float windFade = 1.0 - smoothstep(5.0, 17.0, camD) * 0.92;
  float sway = (sin(uTime * 1.3 + phase) * 0.28 + (gust - 0.4) * 0.9) * uWind.z * windFade;
  vec3 bendDir = fwd * curve + vec3(uWind.x, 0.0, uWind.y) * sway * 0.55 + vec3(mowDir.x, 0.0, mowDir.y) * (mowLay * 0.55 * mown);
  vec3 p = vec3(root.x, h - 0.004, root.y);
  p += side * (aShape.x * w);
  p += bendDir * (t * t * bladeH);
  p.y += bladeH * t * (1.0 - 0.22 * curve * t);
  grassPos = p;
  // Soft normal of the turf below (the slope of the ground, measured over a couple of metres) with
  // a hint of the blade face. On a bank the ground does not face straight up: grass lit as if it
  // did stood dark on a slope turned to the sun and pale on one turned away from it.
  // (read from a map of the ground's slope made once for the hole: one sample a vertex)
  vec2 slope = (texture2D(tSlope, tuftC * uHeightUv.xy + uHeightUv.zw).rg - 0.5) * 2.54;
  vec3 groundN = normalize(vec3(-slope.x, 1.0, -slope.y));
  objectNormal = normalize(groundN + fwd * 0.32 * (1.0 - t * 0.4) + side * aShape.x * 0.12);

  // --- colour (same targets as the terrain splat) ---
  vec2 toCamXZ = uTrueCam.xz - tuftC;
  float mowAway = -mowLay * dot(toCamXZ / max(length(toCamXZ), 1e-3), mowDir);
  // (as on the ground under them: the two lays of a cut differ most seen low along it)
  float mowLook = smoothstep(0.14, 0.55, (uTrueCam.y - h) / max(length(uTrueCam - vec3(tuftC.x, h, tuftC.y)), 1.0));
  vec3 mownCol = vec3(0.064, 0.103, 0.023) * (1.0 + mix(0.19, 0.07, mowLook) * mowAway);
  mownCol = mix(mownCol, vec3(0.067, 0.112, 0.028), wTee);
  vec3 roughCol = mix(vec3(0.044, 0.064, 0.021), vec3(0.058, 0.093, 0.023), wSemi);
  // Where a biome's rough is not green (a sandy shore, red earth, candy) the ground is retinted to
  // that colour, and the grass that grows on it is that grass: blades left green stood on pale sand
  // as dark thorns. (Divided by the tint, which multiplies every blade at the end.)
  roughCol = mix(roughCol, uRoughTarget.rgb / max(uGrassTint, vec3(0.05)), uRoughTarget.a * (1.0 - 0.72 * wSemi));
  roughCol *= vec3(1.0 + (nMacro - 0.5) * 0.5, 1.0 + (nMacro - 0.5) * 0.24, 1.0);
  vec3 dryCol = uDryGrassColor;
  // Long fescue is not one straw colour from the ground to the seed head: its foot is still green,
  // it ripens upwards, and one tuft has dried further than the next. As one khaki from root to tip
  // a stand of it was a field of paper strips. (Far off, where a tuft is a few pixels, it is the
  // one even colour it was: a foot and a head of two colours show there as dots.)
  vec3 fesFoot = mix(roughCol, dryCol, 0.5) * vec3(0.8, 1.1, 0.7);
  vec3 fesHead = dryCol * mix(vec3(0.88, 0.95, 0.82), vec3(1.1, 1.02, 0.92), r2);
  float ripe = mix(smoothstep(0.0, 0.65, t) * mix(0.55, 1.0, r1), 0.8, farBlade);
  roughCol = mix(roughCol, mix(fesFoot, fesHead, ripe), wFes * 0.85);
  roughCol = mix(roughCol, mix(vec3(0.11, 0.13, 0.04), dryCol, r3), shore * 0.7);
  // a few yellowed autumn blades
  roughCol = mix(roughCol, vec3(0.24, 0.2, 0.07), step(0.86, r4) * (1.0 - mown) * 0.7 * uAutumn);
  vec3 col = mix(roughCol, mownCol, mown);
  col *= 0.88 + r2 * 0.3;
  col *= 1.0 - 0.5 * sb.b;
  // root occlusion -> sunlit tips
  float tipLight = mix(0.62, 1.18, pow(t, 0.8));
  // (a dozen metres off a tuft is a few pixels: dark at the root and sun-yellow at the tip, each one
  //  stood out as a dot and the lattice they stand on showed as rows; there they are one even green)
  tipLight = mix(tipLight, 1.0, farBlade * 0.88);
  // (on mown turf too a blade is darker at its foot than at its tip: with next to no difference the
  //  blades of a tee melted into one soft felt a few metres from the eye)
  // (the first cut is mown turf too, only longer: lit like the rough its blades stood as a dark round
  //  patch about the ball, the size of the ring they stand in)
  float cut = max(mown, 0.85 * wSemi);
  col *= mix(tipLight, 0.76 + 0.4 * t, cut);
  // Mown turf seen from above shows the lit sides of its blades (terrainMaterial.ts lights it for
  // that, the more the steeper the eye looks down). The fine blades standing on it are those same
  // blades: lit only as level ground they stood on the turf as dark specks.
  float lookDownBlade = smoothstep(0.14, 0.55, (uTrueCam.y - h) / max(length(uTrueCam - vec3(tuftC.x, h, tuftC.y)), 1.0));
  col *= 1.0 + cut * (0.25 + 0.42 * lookDownBlade);
  // (and in summer the same deep green as the mown ground: terrainMaterial.ts)
  col *= mix(vec3(1.0), vec3(0.74, 0.93, 0.66), cut * (1.0 - uAutumn));
  col = mix(col, col * vec3(1.18, 1.1, 0.72), t * (1.0 - mown) * 0.45 * (1.0 - 0.55 * farBlade));
  col *= uGrassTint;
  vBladeCol = col;
  vBladeT = t;
}
`;

/**
 * The slope of the ground (rise per metre along x and z, +-1.27 in 8 bits each) on the grid of the
 * height map, for the blades' shading normal.
 */
function buildSlopeTexture(ground: RealisticGroundData): THREE.DataTexture {
  const img = ground.heightTex.image as { data: Uint16Array; width: number; height: number };
  const w = img.width;
  const h = img.height;
  const stepX = 1 / ground.rect.z / (w - 1);
  const stepZ = 1 / ground.rect.w / (h - 1);
  const at = (x: number, z: number): number => THREE.DataUtils.fromHalfFloat(img.data[Math.min(h - 1, Math.max(0, z)) * w + Math.min(w - 1, Math.max(0, x))]);
  const enc = (v: number): number => Math.max(0, Math.min(255, Math.round((v / 2.54 + 0.5) * 255)));
  const data = new Uint8Array(w * h * 4);
  for (let z = 0; z < h; z++) {
    for (let x = 0; x < w; x++) {
      const o = (z * w + x) * 4;
      data[o] = enc((at(x + 1, z) - at(x - 1, z)) / (stepX * (x === 0 || x === w - 1 ? 1 : 2)));
      data[o + 1] = enc((at(x, z + 1) - at(x, z - 1)) / (stepZ * (z === 0 || z === h - 1 ? 1 : 2)));
      data[o + 2] = 0;
      data[o + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

type GrassShared = { uTime: { value: number }; uWind: { value: THREE.Vector3 }; uTrueCam: { value: THREE.Vector3 }; uGrassAmbient: { value: THREE.Vector3 } };

function makeGrassMaterial(
  spec: RingSpec,
  ground: RealisticGroundData,
  shared: GrassShared,
  center: { value: THREE.Vector3 },
  grassTint: [number, number, number],
  dryGrassColor: [number, number, number],
  fescueBoost: number,
  slopeTex: THREE.DataTexture,
  roughTarget: THREE.Vector4,
): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uGrassCam: center,
      uTrueCam: shared.uTrueCam,
      uGrassAmbient: shared.uGrassAmbient,
      uTime: shared.uTime,
      uWind: shared.uWind,
      uPatch: { value: spec.patch },
      uSpacing: { value: spec.spacing },
      uBladeWidth: { value: spec.bladeWidth },
      uTuftRadius: { value: spec.tuftRadius },
      uHeightMul: { value: spec.heightMul },
      uMownFar: { value: spec.mownFar },
      uInnerFade: { value: spec.innerFade },
      uTussockFrom: { value: spec.tussockFrom ?? 0 },
      uFescueBoost: { value: fescueBoost },
      uRoughTarget: { value: roughTarget },
      tHeight: { value: ground.heightTex },
      tSlope: { value: slopeTex },
      uHeightUv: { value: ground.heightUv },
      uHeightBase: { value: ground.heightBase },
      tSplatA: { value: ground.splatA },
      tSplatB: { value: ground.splatB },
      tGroundNoise: { value: getGroundNoiseTexture() },
      uGroundRect: { value: ground.rect },
      uWaterLevel: { value: ground.waterLevel },
      uHasWater: { value: ground.hasWater ? 1 : 0 },
      uFringeNorm: { value: ground.fringeNorm },
      uAutumn: { value: ground.autumn },
      uStripeDir: { value: ground.stripeDir },
      uGrassTint: { value: new THREE.Vector3(grassTint[0], grassTint[1], grassTint[2]) },
      uDryGrassColor: { value: new THREE.Vector3(dryGrassColor[0], dryGrassColor[1], dryGrassColor[2]) },
    });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\n" + VERT_PARS)
      .replace("#include <beginnormal_vertex>", VERT_MAIN)
      .replace("#include <begin_vertex>", "vec3 transformed = grassPos;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 uGrassAmbient;\nvarying vec3 vBladeCol;\nvarying float vBladeT;")
      // (the far side of a blade is a shade darker: light comes through it, a little is lost on the way)
      .replace("#include <map_fragment>", "diffuseColor.rgb = vBladeCol * (gl_FrontFacing ? 1.0 : 0.86);")
      // alpha marks grass for the post pipeline: screen-space AO on thin moving blades only adds noise
      .replace("#include <opaque_fragment>", "#include <opaque_fragment>\ngl_FragColor.a = 0.25;")
      // A blade is lit as the sward it stands in, from either side: its normal is the soft, mostly
      // upward one the vertex shader gives it, and it is not turned over for the back of the blade.
      // (Blades used to be lit by their own flat faces, and a face seen from behind was turned away
      // from the sun: every such blade stood black among the lit ones, and long grass was a field
      // of dark and pale stripes.)
      .replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\nnormal = normalize(vNormal);")
      .replace(
        "#include <lights_fragment_end>",
        /* glsl */ `
        #include <lights_fragment_end>
        // sky light (Lambert materials do not sample the HDRI): darker towards the roots
        reflectedLight.indirectDiffuse += vBladeCol * uGrassAmbient * (RECIPROCAL_PI * mix(0.45, 1.0, vBladeT));
        #if NUM_DIR_LIGHTS > 0
        {
          // thin blades glow when the sun is behind them
          float toward = saturate(dot(-normalize(vViewPosition), directionalLights[0].direction));
          // Looking towards the sun the ground under the blades is lit as a sward the light comes
          // through (terrainMaterial.ts): the blades standing on it get the same, or they stand as
          // dark strokes on a bright bank.
          reflectedLight.directDiffuse *= 1.0 + toward * toward * vec3(1.5, 1.3, 0.45);
          reflectedLight.directDiffuse += vBladeCol * vec3(1.2, 1.1, 0.6) * directionalLights[0].color * (pow(toward, 2.5) * 0.24 * vBladeT * RECIPROCAL_PI);
        }
        #endif
        `,
      );
  };
  mat.customProgramCacheKey = () => "realistic-grass-v26-" + spec.segments;
  return mat;
}

export type RealisticGrassHandle = {
  group: THREE.Group;
  /** number of instanced tufts across both rings */
  instanceCount: number;
  update(t: number): void;
  dispose(): void;
};

export function buildRealisticGrass(
  ground: RealisticGroundData,
  grassTint: [number, number, number] = [1, 1, 1],
  dryGrassColor: [number, number, number] = [0.21, 0.16, 0.075],
  /** The biome's share of long fescue (as given to the terrain material). */
  fescueBoost = 0,
  /** The colour the terrain material retints the rough to, and how strongly (the biome's retintStrength). */
  rough?: { color: [number, number, number]; retintStrength: number },
): RealisticGrassHandle {
  const group = new THREE.Group();
  group.name = "realistic-grass";
  const shared: GrassShared = {
    uTime: { value: 0 },
    uWind: { value: new THREE.Vector3(0.8, 0.6, 0.5) },
    uTrueCam: { value: new THREE.Vector3() },
    uGrassAmbient: { value: new THREE.Vector3(REALISTIC_SKY.skyIrradiance[0], REALISTIC_SKY.skyIrradiance[1], REALISTIC_SKY.skyIrradiance[2]).multiplyScalar(0.7 * REALISTIC_SKY.fillGain) },
  };
  const centers: { spec: RingSpec; value: THREE.Vector3 }[] = [];
  const disposables: { dispose(): void }[] = [];
  const slopeTex = buildSlopeTexture(ground);
  // (parkland, 0.44, is the green the blades already are; from there the blades follow the ground)
  const roughTarget = new THREE.Vector4(rough?.color[0] ?? 0, rough?.color[1] ?? 0, rough?.color[2] ?? 0, rough ? Math.min(0.82, Math.max(0, (rough.retintStrength - 0.44) * 2.3)) : 0);
  disposables.push(slopeTex);
  let instanceCount = 0;
  for (const spec of [NEAR, MID, FAR]) {
    const geo = buildTuftGeometry(spec, spec === NEAR ? 1234567 : spec === MID ? 7654321 : 2468013);
    const center = { spec, value: new THREE.Vector3() };
    centers.push(center);
    const mat = makeGrassMaterial(spec, ground, shared, center, grassTint, dryGrassColor, fescueBoost, slopeTex, roughTarget);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    mesh.userData.realisticGrass = true;
    group.add(mesh);
    disposables.push(geo, mat);
    instanceCount += geo.instanceCount;
  }
  return {
    group,
    instanceCount,
    update(t: number) {
      shared.uTime.value = t;
      shared.uWind.value.set(realisticView.windDir.x, realisticView.windDir.y, realisticView.wind);
      shared.uTrueCam.value.copy(realisticView.position);
      // (the light of whichever sky is up)
      shared.uGrassAmbient.value.copy(realisticView.skyLight).multiplyScalar(0.7);
      for (const c of centers) c.value.copy(realisticView.position).addScaledVector(realisticView.forward, c.spec.patch * 0.3);
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}
