// Trädgårdsäventyret: what the land is made of. The scanned ground, skies, trees and palms of the realistic golf
// courses (public/assets/realistic, all CC0), laid out along the road; and what is modelled here to go with them:
// grass, ferns, wild flowers, boulders, corn, pumpkins, mushrooms that give light, crystals.
import * as THREE from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js";
import { REALISTIC_ASSET_BASE, REALISTIC_SKIES, TERRAIN_LAYER_MEAN, TERRAIN_LAYERS, type TerrainLayerName } from "../../fantasy/course/realistic/assetManifest";
import { buildRealisticForest, speciesNativeHeight, type ForestInstance, type RealisticForestHandle, type SpeciesId } from "../../fantasy/course/realistic/forest";
import { buildRealisticPalms, type PalmPlacement, type RealisticPalms } from "../../fantasy/course/realistic/palms";
import { getTerrainLayerTextures } from "../../fantasy/course/realistic/terrainTextures";
import { realisticView } from "../../fantasy/course/realistic/viewState";
import { noise } from "../../shared/sculpt";
import { groundY, landAt, ROAD_END, ROAD_START, roadX, SEA_Y, shore, smooth, STREAMS } from "./road";
import { LANDS, type LandId } from "./story";

/** (the tests walk the whole journey without a browser: there no picture is fetched) */
const LIVE = typeof Image !== "undefined" && typeof document !== "undefined";

export type Rand = () => number;
export const dice = (seed: number): Rand => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

type Mix = readonly [grass: number, litter: number, sand: number, stone: number];
export type Nature = {
  /** What the ground is made of, its colour, the colour of what lies between, and of the road. */
  ground: Mix; tone: number; patch: number; road: number;
  /** Grass: its colour at the tip, how thick it stands (0-1), how tall. */
  blade: number; thick: number; tall: number;
};

export const NATURE: Record<LandId, Nature> = {
  garden: { ground: [1, 0.12, 0, 0], tone: 0x5a7034, patch: 0x7c7a3e, road: 0x8a7354, blade: 0x7f9a3c, thick: 1, tall: 1 },
  pumpkins: { ground: [0.7, 0.55, 0, 0], tone: 0x7d7036, patch: 0x8f6a34, road: 0x80644a, blade: 0xb39a4a, thick: 0.85, tall: 1.05 },
  mill: { ground: [1, 0.05, 0, 0], tone: 0x4d7236, patch: 0x6c8440, road: 0x8c7a5e, blade: 0x7da446, thick: 1, tall: 1.2 },
  mushrooms: { ground: [0.3, 0.9, 0, 0], tone: 0x4e7a3c, patch: 0x6a5a38, road: 0x7a6648, blade: 0x6faa4c, thick: 0.45, tall: 0.75 },
  snow: { ground: [0, 0, 1, 0.12], tone: 0xdfe6ee, patch: 0xc4d0de, road: 0xa9b4c2, blade: 0xb5a888, thick: 0.16, tall: 1.1 },
  beach: { ground: [0.08, 0, 1, 0], tone: 0xf0c46a, patch: 0xe0a850, road: 0xd8a85c, blade: 0xc8c04a, thick: 0.42, tall: 1.25 },
  mine: { ground: [0, 0.15, 0.2, 1], tone: 0x5e544c, patch: 0x4a4038, road: 0x4e443c, blade: 0x8a7a52, thick: 0.14, tall: 0.9 },
  castle: { ground: [0.7, 0.5, 0, 0.1], tone: 0x4e7048, patch: 0x5a5a44, road: 0x7a7480, blade: 0x6a9a5e, thick: 0.7, tall: 1.05 },
};
const natureAt = (i: number): Nature => NATURE[LANDS[Math.min(LANDS.length - 1, Math.max(0, i))].id];

// ---------------------------------------------------------------------------------------------- the ground

const OFFSETS = [0, 1.4, 2.8, 4.2, 6, 8, 10.5, 14, 18, 23, 30, 39, 51, 67, 88, 118, 165];
const COLUMNS = [...OFFSETS.slice(1).reverse().map((v) => -v), ...OFFSETS];
export const inStream = (z: number): boolean => STREAMS.some((s) => z < s + 4.6 && z > s - 3);
export const wetness = (x: number, z: number): number => STREAMS.reduce((w, s) => Math.max(w, 1 - smooth(3, 7, Math.abs(z - s + (x - roadX(s)) * 0.12))), 0);

/** The scanned pictures say what the ground is like, the land says which colour it has. */
const GROUND_STEP = 1.6;
export function buildGround(software = false): THREE.Mesh {
  const step = GROUND_STEP;
  const rows = Math.round((ROAD_START - ROAD_END) / step);
  const w = COLUMNS.length;
  const n = (rows + 1) * w;
  const pos = new Float32Array(n * 3);
  const tone = new Float32Array(n * 3);
  const road = new Float32Array(n * 3);
  const mix = new Float32Array(n * 4);
  const off = new Float32Array(n);
  const index: number[] = [];
  const c = new THREE.Color();
  const d = new THREE.Color();
  for (let r = 0; r <= rows; r++) {
    const z = ROAD_START - r * step;
    const l = landAt(z);
    const a = natureAt(Math.floor(l));
    const b = natureAt(Math.floor(l) + 1);
    const k = l - Math.floor(l);
    for (let i = 0; i < w; i++) {
      const at = r * w + i;
      const x = roadX(z) + COLUMNS[i];
      pos.set([x, groundY(x, z), z], at * 3);
      const patch = smooth(0.35, 0.75, noise(x * 0.07 + 40, 3, z * 0.07));
      c.set(a.tone).lerp(d.set(a.patch), patch);
      const other = new THREE.Color(b.tone).lerp(d.set(b.patch), patch);
      c.lerp(other, k);
      const wet = wetness(x, z);
      const slope = Math.min(1, Math.hypot(groundY(x + 0.8, z) - groundY(x - 0.8, z), groundY(x, z + 0.8) - groundY(x, z - 0.8)) / 1.6);
      const m = [0, 1, 2, 3].map((j) => a.ground[j] * (1 - k) + b.ground[j] * k);
      // stone shows where it is steep, and in the beds of the streams
      m[3] += smooth(0.55, 0.95, slope) * 1.2 + wet * 1.4;
      m[0] *= 1 - wet;
      const sea = shore(z) * (x > roadX(z) ? 1 : 0);
      if (sea > 0) c.multiplyScalar(1 - 0.35 * sea * smooth(SEA_Y + 0.7, SEA_Y - 0.3, groundY(x, z)));
      c.lerp(d.set(0x5e564a), wet * 0.7);
      tone.set([c.r, c.g, c.b], at * 3);
      c.set(a.road).lerp(d.set(b.road), k);
      road.set([c.r, c.g, c.b], at * 3);
      mix.set(m, at * 4);
      off[at] = inStream(z) ? 60 : COLUMNS[i];
      if (r < rows && i < w - 1) index.push(at, at + 1, at + w, at + 1, at + w + 1, at + w);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("aTone", new THREE.BufferAttribute(tone, 3));
  g.setAttribute("aRoad", new THREE.BufferAttribute(road, 3));
  g.setAttribute("aMix", new THREE.BufferAttribute(mix, 4));
  g.setAttribute("aOff", new THREE.BufferAttribute(off, 1));
  g.setIndex(index);
  g.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.95, color: 0xffffff });
  if (software) {
    // At software resolution the six ground layers cost dozens of texture
    // fetches per pixel. Bake the same local track and verge tints per vertex.
    for (let i = 0; i < n; i++) {
      const path = 1 - smooth(2.6, 4.5, Math.abs(off[i]));
      c.fromArray(tone, 3 * i).lerp(d.fromArray(road, 3 * i), path).toArray(tone, 3 * i);
    }
    mat.vertexColors = true;
    g.setAttribute("color", g.getAttribute("aTone"));
  } else if (LIVE) dressGround(mat);
  const mesh = new THREE.Mesh(g, mat);
  mesh.receiveShadow = true;
  return mesh;
}

// Indices are in road order. Leave a margin for the camera retreat and
// bridges, and skip the track behind us and past the fog horizon.
export function clipGround(mesh: THREE.Mesh, z: number, far: number): void {
  const row = (COLUMNS.length - 1) * 6;
  const start = Math.max(0, Math.floor((ROAD_START - z - 40) / GROUND_STEP)) * row;
  const end = Math.ceil((ROAD_START - z + far + 40) / GROUND_STEP) * row;
  mesh.geometry.setDrawRange(start, Math.max(0, Math.min(end, mesh.geometry.index!.count) - start));
}

/** Kids mode in Garden Adventure: 1 turns the ground into sunny grass and a bright lane (set per frame). */
export const kidsGardenUniform = { value: 0 };

const LAYER = (name: TerrainLayerName) => TERRAIN_LAYERS.indexOf(name).toFixed(1);
const MEAN = (name: TerrainLayerName) => `vec3(${TERRAIN_LAYER_MEAN[name].map((v) => v.toFixed(4)).join(", ")})`;

const NOISE_GLSL = /* glsl */ `
float jHash(vec2 p) { p = fract(p * vec2(0.1031, 0.11369)); p += dot(p, p.yx + 19.19); return fract((p.x + p.y) * p.x * 7.13); }
float jNoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(jHash(i), jHash(i + vec2(1.0, 0.0)), f.x), mix(jHash(i + vec2(0.0, 1.0)), jHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float jFbm(vec2 p) { return jNoise(p) * 0.55 + jNoise(p * 2.13 + 7.7) * 0.29 + jNoise(p * 4.37 + 3.1) * 0.16; }
`;

function dressGround(mat: THREE.MeshStandardMaterial): void {
  const tex = getTerrainLayerTextures();
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { tAlb: { value: tex.albedo }, tNr: { value: tex.nr }, tAoh: { value: tex.aoh } });
    shader.uniforms.uKidsGarden = kidsGardenUniform;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec3 aTone; attribute vec3 aRoad; attribute vec4 aMix; attribute float aOff;\nvarying vec3 vTone; varying vec3 vRoad; varying vec4 vMix; varying float vOff; varying vec3 vAt;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvTone = aTone; vRoad = aRoad; vMix = aMix; vOff = aOff; vAt = position;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
        precision highp sampler2DArray;
        uniform float uKidsGarden; uniform sampler2DArray tAlb; uniform sampler2DArray tNr; uniform sampler2DArray tAoh;
        varying vec3 vTone; varying vec3 vRoad; varying vec4 vMix; varying float vOff; varying vec3 vAt;
        ${NOISE_GLSL}
        vec4 gNr = vec4(0.5, 0.5, 0.9, 1.0);
        float gAo = 1.0;
        // a layer near by, and the same one four times as large and turned, further off: no tile is seen to repeat
        void layer(float l, vec3 avg, float scale, float w, float far, inout vec3 alb, inout vec4 nr, inout float ao) {
          if (w < 0.004) return;
          vec2 uv = vAt.xz * scale;
          vec2 uf = mat2(0.8, 0.6, -0.6, 0.8) * uv * 0.23 + 0.37;
          vec3 a = mix(texture(tAlb, vec3(uv, l)).rgb, texture(tAlb, vec3(uf, l)).rgb, 0.3 + 0.55 * far);
          alb += w * a / avg;
          nr += w * mix(texture(tNr, vec3(uv, l)), texture(tNr, vec3(uf, l)), 0.25 + 0.5 * far);
          ao += w * texture(tAoh, vec3(uv, l)).r;
        }`)
      .replace("#include <color_fragment>", `
        {
          float far = smoothstep(14.0, 70.0, length(vViewPosition));
          float wob = jFbm(vAt.xz * 0.55) - 0.5;
          float edge = abs(vOff) + wob * 2.6 + (jNoise(vAt.xz * 3.1) - 0.5) * 0.7;
          float path = 1.0 - smoothstep(2.7, 4.3, edge);
          // two ruts, and a ridge of grass that has held out between them here and there
          float ridge = (1.0 - smoothstep(0.1, 0.75, abs(vOff + wob * 0.8))) * smoothstep(0.42, 0.66, jFbm(vAt.xz * 0.21 + 31.0)) * min(1.0, vMix.x * 1.3);
          path *= 1.0 - ridge * 0.75;
          vec4 m = max(vMix, 0.0);
          m *= 0.55 + 0.9 * vec4(jFbm(vAt.xz * 0.31), jFbm(vAt.xz * 0.27 + 17.0), 0.5, jFbm(vAt.xz * 0.4 + 5.0));
          m /= max(0.001, m.x + m.y + m.z + m.w);
          m *= 1.0 - path;
          vec3 alb = vec3(0.0); vec4 nr = vec4(0.0); float ao = 0.0;
          layer(${LAYER("rough")}, ${MEAN("rough")}, 0.42, m.x, far, alb, nr, ao);
          layer(${LAYER("forest")}, ${MEAN("forest")}, 0.36, m.y, far, alb, nr, ao);
          layer(${LAYER("sand")}, ${MEAN("sand")}, 0.3, m.z, far, alb, nr, ao);
          layer(${LAYER("pebbles")}, ${MEAN("pebbles")}, 0.4, m.w, far, alb, nr, ao);
          float gravel = 0.35 + 0.4 * jFbm(vAt.xz * 0.9 + 9.0);
          layer(${LAYER("mud")}, ${MEAN("mud")}, 0.34, path * (1.0 - gravel), far, alb, nr, ao);
          layer(${LAYER("pebbles")}, ${MEAN("pebbles")}, 0.62, path * gravel, far, alb, nr, ao);
          alb = min(alb, vec3(2.6));
          // (their own colours are kept by half: too strongly tinted, a photograph of leaves is a drawing of leaves)
          alb = mix(vec3(dot(alb, vec3(0.3, 0.59, 0.11))), alb, 0.55);
          vec3 tone = mix(vTone, vRoad, path);
          tone *= 0.82 + 0.36 * jFbm(vAt.xz * 0.045 + 3.0);
          diffuseColor.rgb = tone * alb * mix(0.45, 1.0, ao);
          if (uKidsGarden > 0.5) {
            // kids: sunny green grass and a bright lane, whatever the land or the hour
            float lum = dot(alb, vec3(0.3, 0.59, 0.11));
            vec3 grass = vec3(0.078, 0.342, 0.018) * (0.8 + 0.25 * clamp(lum, 0.0, 1.0));
            vec3 lane = vec3(0.156, 0.479, 0.042) * (0.8 + 0.25 * clamp(lum, 0.0, 1.0));
            // R15: two calm wide mowing bands across the lawn, #79BE48 and #94D458
            float band = smoothstep(-0.06, 0.06, sin(vAt.z * 0.30 + 1.2));
            vec3 calm = mix(vec3(0.1912, 0.5149, 0.0648), vec3(0.2961, 0.6584, 0.0976), band);
            diffuseColor.rgb = calm;
          }
          gNr = nr; gAo = ao;
        }`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = clamp(0.45 + gNr.z * 0.55, 0.55, 1.0);")
      .replace("#include <normal_fragment_maps>", `
        {
          vec2 nb = (gNr.xy * 2.0 - 1.0) * 1.15 * (1.0 - 0.6 * smoothstep(20.0, 90.0, length(vViewPosition)));
          normal = normalize(normal + (viewMatrix * vec4(nb.x, 0.0, -nb.y, 0.0)).xyz);
        }`)
      .replace("#include <opaque_fragment>", "if (uKidsGarden > 0.5) {\n  float kBand = smoothstep(-0.10, 0.10, sin((vAt.z + 0.045 * vAt.x * vAt.x + 0.10 * vAt.x) * 0.30 + 2.4));\n  outgoingLight = mix(vec3(0.1050, 0.4300, 0.0350), vec3(0.4700, 0.8200, 0.1200), kBand) * vec3(1.0, 0.99, 0.91);\n  outgoingLight *= 0.94 + 0.06 * clamp((vAt.y + 2.0) / 6.0, 0.0, 1.0);\n}\n#include <opaque_fragment>")
      .replace("#include <lights_fragment_end>", "#include <lights_fragment_end>\nreflectedLight.indirectDiffuse *= mix(0.55, 1.0, gAo);\nreflectedLight.directSpecular *= 0.5;");
  };
  mat.customProgramCacheKey = () => "journey-ground-r15";
}

/**
 * Gives plain painted things (Kit's) the wear of what they are made of: stone and wood get grain, damp and a little
 * moss from below. What shines or is let through is left alone.
 */
const worn = new WeakSet<THREE.Material>();
export function weather(root: THREE.Object3D, moss = 0.35, courses = false): void {
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (!m || Array.isArray(m) || worn.has(m) || !m.isMeshStandardMaterial || m.vertexColors || m.transparent || m.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile) return;
    if ((m.emissiveIntensity > 0 && m.emissive.getHex() !== 0) || (m.metalness > 0.4 && m.roughness < 0.4)) return;
    worn.add(m);
    if (!LIVE) return;
    const tex = getTerrainLayerTextures();
    const { h, s } = m.color.getHSL({ h: 0, s: 0, l: 0 });
    const wood = s > 0.22 && h > 0.03 && h < 0.13 ? 1 : 0;
    m.roughness = Math.max(m.roughness, 0.72);
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { tAlb: { value: tex.albedo }, uWood: { value: wood }, uMoss: { value: moss }, uCourse: { value: courses && !wood ? 1 : 0 } });
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vOwn; varying vec3 vOwnN; varying vec3 vOwnL;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvOwn = position; vOwnL = normal; vOwnN = normalize(mat3(modelMatrix) * normal);");
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>
          precision highp sampler2DArray;
          uniform sampler2DArray tAlb; uniform float uWood; uniform float uMoss; uniform float uCourse; varying vec3 vOwn; varying vec3 vOwnN; varying vec3 vOwnL;
          ${NOISE_GLSL}
          float grit(vec2 uv) { return dot(texture(tAlb, vec3(uv, ${LAYER("pebbles")})).rgb, vec3(1.7, 3.3, 0.7)) ; }`)
        .replace("#include <color_fragment>", `#include <color_fragment>
          {
            vec3 n = abs(vOwnN); n /= n.x + n.y + n.z;
            float g = grit(vOwn.zy * 0.55) * n.x + grit(vOwn.xz * 0.55) * n.y + grit(vOwn.xy * 0.55) * n.z;
            vec2 along = n.y > 0.6 ? vOwn.xz : vec2(vOwn.x + vOwn.z, vOwn.y);
            float grain = jFbm(vec2(along.x * 13.0, along.y * 1.1)) * 0.75 + jNoise(along * vec2(42.0, 3.0)) * 0.25;
            float wear = mix(clamp(g, 0.35, 1.7), 0.45 + 1.0 * grain, uWood);
            float stain = jFbm(vec2(along.x * 0.7, along.y * 0.35) + 11.0);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))), 0.3) * 0.8;
            diffuseColor.rgb *= wear * (0.68 + 0.55 * stain);
            if (uCourse > 0.5 && abs(vOwnL.y) < 0.8) {
              // laid in courses, no two blocks quite the same
              vec2 q = vec2(abs(vOwnL.x) > abs(vOwnL.z) ? vOwn.z : vOwn.x, vOwn.y) / vec2(1.25, 0.62);
              float row = floor(q.y);
              q.x += mod(row, 2.0) * 0.5 + jHash(vec2(row, 3.0)) * 0.3;
              vec2 e = abs(fract(q) - 0.5) * vec2(1.25, 0.62);
              float soft = 0.03 + fwidth(vOwn.y);
              float joint = max(smoothstep(0.595 - soft, 0.625, e.x), smoothstep(0.28 - soft, 0.31, e.y)) * (1.0 - smoothstep(0.12, 0.4, fwidth(vOwn.y)));
              diffuseColor.rgb *= (0.78 + 0.44 * jHash(floor(q) + 11.0)) * (1.0 - 0.55 * joint);
            }
            float green = uMoss * smoothstep(0.45, 0.7, jFbm(along * 1.3 + 5.0) * 0.75 + vOwnN.y * 0.32);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.075, 0.105, 0.03) * (0.6 + 0.8 * g), green);
          }`);
    };
    m.customProgramCacheKey = () => "journey-worn-3";
    m.needsUpdate = true;
  });
}

// ---------------------------------------------------------------------------------------------- the sky

/** Two scanned skies, the day's and the evening's, that glide into each other; and a night with stars and northern lights. */
export class RealSky {
  readonly mesh: THREE.Mesh;
  readonly sun = new THREE.Vector3(0.78, 0.56, 0.12).normalize();
  /** What the clouds of the day throw back on everything below, once it is there. */
  env: THREE.Texture | null = null;
  private readonly mat: THREE.ShaderMaterial;
  private readonly own: THREE.Texture[] = [];
  private asked = false;
  private diffuseOnly = false;
  private readonly rests: THREE.WebGLRenderTarget[] = [];

  constructor() {
    const turn = (id: "morning" | "evening") => Math.atan2(REALISTIC_SKIES[id].sunDir[2], REALISTIC_SKIES[id].sunDir[0]) - Math.atan2(this.sun.z, this.sun.x);
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        tDay: { value: null }, tDusk: { value: null }, uHave: { value: new THREE.Vector2() }, uTurn: { value: new THREE.Vector2(turn("morning"), turn("evening")) },
        uGain: { value: new THREE.Vector2(0.62, 0.62) }, uDusk: { value: 0 }, uNight: { value: 0 }, uLights: { value: 0 },
        uTint: { value: new THREE.Color(1, 1, 1) }, uFog: { value: new THREE.Color() }, uTop: { value: new THREE.Color(0x3f78b8) }, uTime: { value: 0 },
      },
      vertexShader: "varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = p.xyww; }",
      fragmentShader: `
        varying vec3 vDir;
        uniform sampler2D tDay, tDusk; uniform vec2 uHave, uTurn, uGain; uniform float uDusk, uNight, uLights, uTime; uniform vec3 uTint, uFog, uTop;
        ${NOISE_GLSL}
        vec3 look(sampler2D t, vec3 d, float turn) {
          float c = cos(turn), s = sin(turn);
          vec3 q = vec3(c * d.x - s * d.z, d.y, s * d.x + c * d.z);
          vec2 uv = vec2(atan(q.z, q.x) * 0.15915494 + 0.5, asin(clamp(q.y, -1.0, 1.0)) * 0.31830989 + 0.5);
          return min(textureGrad(t, uv, vec2(0.0003, 0.0), vec2(0.0, 0.0003)).rgb, vec3(14.0));
        }
        void main(){
          vec3 d = normalize(vDir);
          vec3 up = normalize(vec3(d.x, max(d.y, 0.004), d.z));
          vec3 plain = mix(uFog, uTop, smoothstep(0.0, 0.45, d.y));
          vec3 day = uHave.x > 0.5 ? look(tDay, up, uTurn.x) * uGain.x : plain;
          vec3 dusk = uHave.y > 0.5 ? look(tDusk, up, uTurn.y) * uGain.y : plain;
          vec3 c = mix(day, dusk, uDusk) * uTint;
          if (uNight > 0.001) {
            vec3 n = mix(vec3(0.030, 0.052, 0.105), vec3(0.004, 0.008, 0.024), smoothstep(0.0, 0.6, up.y));
            n += dot(dusk, vec3(0.3, 0.59, 0.11)) * vec3(0.012, 0.018, 0.034);
            vec3 cell = up * 150.0; vec3 id = floor(cell);
            float h = jHash(id.xy + id.z * 7.31);
            float star = smoothstep(0.9895, 0.9995, h) * (1.0 - smoothstep(0.08, 0.42, length(fract(cell) - 0.5)));
            n += star * vec3(0.85, 0.92, 1.1) * 1.5 * smoothstep(0.03, 0.25, up.y) * (0.75 + 0.25 * sin(uTime * 2.0 + h * 900.0));
            // the northern lights: curtains that hang and sway
            float a = atan(up.x, -up.z);
            float fold = a * 2.6 + sin(a * 3.0 + uTime * 0.05) * 0.5 + jNoise(vec2(a * 4.0, uTime * 0.06)) * 0.9;
            float low = 0.19 + 0.08 * sin(fold) + 0.05 * sin(fold * 2.7 + uTime * 0.09);
            float rays = 0.45 + 0.55 * jNoise(vec2(a * 34.0 + sin(uTime * 0.12) * 2.0, uTime * 0.22));
            float veil = smoothstep(low - 0.02, low + 0.025, up.y) * exp(-(up.y - low) * 7.5) * rays * smoothstep(-0.7, 0.4, sin(fold * 0.8 + 1.0));
            n += uLights * veil * mix(vec3(0.10, 0.85, 0.42), vec3(0.32, 0.22, 0.75), smoothstep(0.02, 0.3, up.y - low)) * 0.62;
            c = mix(c, n, uNight);
          }
          // the haze of the land lies along the foot of it
          c = mix(uFog, c, smoothstep(-0.015, 0.13, d.y));
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      side: THREE.BackSide, depthWrite: false, fog: false,
    });
    this.mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 4), this.mat);
    this.mesh.renderOrder = -1000;
    this.mesh.frustumCulled = false;
  }

  /** Whether the pictures of the sky are here. */
  get ready(): boolean {
    const have = this.mat.uniforms.uHave.value as THREE.Vector2;
    return !LIVE || (have.x > 0 && have.y > 0 && (this.diffuseOnly || this.env !== null));
  }

  /** Sends for the pictures, the first time there is somebody to show them to. */
  fetch(renderer: THREE.WebGLRenderer, diffuseOnly = false): void {
    if (this.asked || !LIVE) return;
    this.asked = true;
    this.diffuseOnly = diffuseOnly;
    const loader = new HDRLoader();
    const sky = (file: string, slot: "tDay" | "tDusk") => loader.load(REALISTIC_ASSET_BASE + file, (t) => {
      t.mapping = THREE.UVMapping;
      t.minFilter = t.magFilter = THREE.LinearFilter;
      t.generateMipmaps = false;
      t.wrapS = THREE.RepeatWrapping;
      t.needsUpdate = true;
      this.own.push(t);
      this.mat.uniforms[slot].value = t;
      (this.mat.uniforms.uHave.value as THREE.Vector2)[slot === "tDay" ? "x" : "y"] = 1;
    });
    sky(REALISTIC_SKIES.morning.background, "tDay");
    sky(REALISTIC_SKIES.evening.background, "tDusk");
    if (diffuseOnly) return;
    loader.load(REALISTIC_ASSET_BASE + REALISTIC_SKIES.morning.ibl, (t) => {
      t.mapping = THREE.EquirectangularReflectionMapping;
      const pm = new THREE.PMREMGenerator(renderer);
      const rt = pm.fromEquirectangular(t);
      this.rests.push(rt);
      this.env = rt.texture;
      pm.dispose();
      t.dispose();
    });
  }

  set(o: { dusk: number; night: number; lights: number; tint: THREE.Color; fog: THREE.Color; time: number }): void {
    const u = this.mat.uniforms;
    u.uDusk.value = o.dusk;
    u.uNight.value = o.night;
    u.uLights.value = o.lights;
    (u.uTint.value as THREE.Color).copy(o.tint);
    (u.uFog.value as THREE.Color).copy(o.fog);
    u.uTime.value = o.time;
  }

  dispose(): void {
    for (const t of this.own) t.dispose();
    for (const r of this.rests) r.dispose();
    this.mesh.geometry.dispose();
    this.mat.dispose();
  }
}

// ---------------------------------------------------------------------------------------------- trees

type Stand = { kinds: readonly (readonly [SpeciesId, number])[]; tints: readonly number[]; much: number; size: readonly [number, number]; near: number; far: number; under: readonly (readonly [SpeciesId, number, number])[] };
/** Per land: which trees, in which colours (how strongly), how large, how thickly by the road and up the slopes, and what grows under them (kind, number, size). */
const STANDS: Record<LandId, Stand> = {
  garden: { kinds: [["oak", 4], ["birch", 3], ["maple", 2]], tints: [0x6f8f36, 0x7d9a3c, 0x5c8232], much: 0.6, size: [0.62, 0.98], near: 0.5, far: 0.62, under: [["shrub", 0.5, 1]] },
  pumpkins: { kinds: [["maple", 5], ["oak", 3], ["birch", 2]], tints: [0xc8702a, 0xb84a22, 0xd29a34, 0xa85a24, 0xc98a2c], much: 0.92, size: [0.6, 0.95], near: 0.34, far: 0.55, under: [["bush", 0.7, 1.4], ["shrub", 0.2, 0.9]] },
  mill: { kinds: [["birch", 6], ["oak", 2]], tints: [0x86a846, 0x739c3e, 0x98b04c], much: 0.62, size: [0.55, 0.9], near: 0.5, far: 0.5, under: [["shrub", 0.7, 1.1]] },
  mushrooms: { kinds: [["spruce", 8], ["oak", 1]], tints: [0x33513a, 0x3c5c3c, 0x2c4a3a], much: 0.5, size: [0.8, 1.45], near: 1, far: 1, under: [["shrub", 0.3, 0.8]] },
  snow: { kinds: [["spruce", 1]], tints: [0xc2cfda, 0x9db2ba, 0xd6dfe6], much: 0.72, size: [0.5, 1.15], near: 0.45, far: 0.62, under: [] },
  beach: { kinds: [["shrub", 1]], tints: [0x7f9448, 0x8c9a50], much: 0.6, size: [0.8, 1.4], near: 0.2, far: 0.3, under: [["bush", 0.4, 1.5]] },
  mine: { kinds: [["spruce", 3], ["bush", 2]], tints: [0x5a5038, 0x6e5a38, 0x4c4a34], much: 0.8, size: [0.35, 0.75], near: 0.12, far: 0.22, under: [["bush", 0.35, 1.3]] },
  castle: { kinds: [["spruce", 5], ["oak", 3]], tints: [0x3c5442, 0x486048, 0x34504a], much: 0.62, size: [0.7, 1.25], near: 0.55, far: 0.8, under: [["shrub", 0.3, 1]] },
};

/** Where nothing may stand: a round place each. */
export type Clearing = { x: number; z: number; r: number };

const streamsClear = (x: number, z: number, s: number) => STREAMS.every((q) => Math.abs(z - q + (x - roadX(q)) * 0.12) > 5 + s);

export function plantForest(clearings: readonly Clearing[], software = false): RealisticForestHandle {
  const all: ForestInstance[] = [];
  const r = dice(90210);
  const put = (id: LandId, species: SpeciesId, x: number, z: number, scale: number) => {
    const s = STANDS[id];
    const tint = new THREE.Color(s.tints[Math.floor(r() * s.tints.length)]).multiplyScalar(0.85 + r() * 0.35);
    all.push({ species, variant: Math.floor(r() * 6), x, y: groundY(x, z) - 0.15 * scale, z, scale, slim: 0.9 + r() * 0.2, rotY: r() * 6.28, lean: (r() - 0.5) * 0.08, tint, tintAmount: s.much });
  };
  const free = (x: number, z: number, q: number) => streamsClear(x, z, q * 0.4) && clearings.every((c) => Math.hypot(x - c.x, z - c.z) > c.r + q) && !(shore(z) > 0.4 && x > roadX(z) + 13);
  for (let z = ROAD_START - 18; z > ROAD_END + 6; z -= 4.4) {
    const l = landAt(z);
    const id = LANDS[Math.min(LANDS.length - 1, Math.round(l + (r() - 0.5) * 0.8))].id;
    const s = STANDS[id];
    const total = s.kinds.reduce((a, [, n]) => a + n, 0);
    const kind = (): SpeciesId => {
      let n = r() * total;
      for (const [k, w] of s.kinds) if ((n -= w) <= 0) return k;
      return s.kinds[0][0];
    };
    const size = () => s.size[0] + r() * (s.size[1] - s.size[0]);
    for (const side of [-1, 1]) {
      const x0 = roadX(z);
      if (r() < s.near * 0.6) {
        const x = x0 + side * (11.5 + r() * 9);
        if (free(x, z, 3)) put(id, kind(), x, z + r() * 3, size() * 0.85);
      }
      for (let i = 0; i < 4; i++) {
        const out = 21 + r() ** 1.25 * 104;
        const x = x0 + side * out;
        if (r() < s.far && free(x, z, 4)) put(id, kind(), x, z + r() * 4, size() * (1 + out * 0.0022));
      }
      for (const [k, n, q] of s.under) for (let i = 0; i < 2; i++) {
        const x = x0 + side * (6.6 + r() ** 1.4 * 24);
        if (r() < n && free(x, z, 0)) put(id, k, x, z + r() * 4, q * (0.7 + r() * 0.6));
      }
    }
  }
  return buildRealisticForest(all, software);
}

export function plantPalms(): RealisticPalms | null {
  if (!LIVE) return null;
  const spots: PalmPlacement[] = [];
  const r = dice(777);
  for (let z = ROAD_START; z > ROAD_END; z -= 6.2) {
    if (shore(z) < 0.55 || !streamsClear(0, z, 3)) continue;
    for (const side of [-1, 1]) {
      if (r() > (side < 0 ? 0.9 : 0.5)) continue;
      const x = roadX(z) + side * (side < 0 ? 9 + r() * 34 : 8.5 + r() * 6);
      const height = 7.5 + r() * 5.5;
      spots.push({ x, y: groundY(x, z) - 0.2, z: z + r() * 4, scale: 3.4, rotY: r() * 6.28, lean: 0.04 + r() * 0.1, tint: r(), height });
    }
  }
  return buildRealisticPalms(spots);
}

/** How tall a tree of a kind is that has grown to `scale` (for whoever wants to stand clear of it). */
export const treeHeight = (s: SpeciesId, scale: number): number => speciesNativeHeight(s, 0) * scale;

// ---------------------------------------------------------------------------------------------- what is modelled here

/** Everything that sways does it alike. */
const breeze = { value: 0 };
function sway(mat: THREE.MeshStandardMaterial, much: number, key: string, glow = 0): THREE.MeshStandardMaterial {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uBreeze = breeze;
    if (key === "grass") shader.uniforms.uKidsGarden = kidsGardenUniform;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uBreeze; varying float vHigh;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        vHigh = clamp(position.y, 0.0, 1.0);
        #ifdef USE_INSTANCING
        {
          vec3 at = instanceMatrix[3].xyz;
          float g = sin(uBreeze * 1.3 + at.x * 0.21 + at.z * 0.17) * 0.6 + sin(uBreeze * 3.1 + at.x * 0.9 + at.z * 0.7) * 0.25 + 0.3;
          vec3 to = normalize(vec3(0.8, 0.0, 0.6) * mat3(instanceMatrix));
          transformed.xz += to.xz * g * position.y * position.y * ${much.toFixed(3)};
        }
        #endif`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vHigh;" + (key === "grass" ? "\nuniform float uKidsGarden;" : ""))
      .replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\nnormal = normalize(mix(normal, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz, 0.65));")
      .replace("#include <color_fragment>", "#include <color_fragment>" + (key === "grass" ? "\n        if (uKidsGarden > 0.5) { float kl = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)); diffuseColor.rgb = vec3(0.078, 0.342, 0.018) * (0.7 + 0.7 * clamp(kl, 0.0, 1.0)); }" : ""))
      .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>
        #if NUM_DIR_LIGHTS > 0
          reflectedLight.directDiffuse += diffuseColor.rgb * directionalLights[0].color * (0.05 + 0.2 * pow(saturate(dot(-normalize(vViewPosition), directionalLights[0].direction)), 3.0)) * vHigh;
        #endif
        reflectedLight.indirectDiffuse *= 0.45 + 0.55 * vHigh;${glow ? `\ntotalEmissiveRadiance += diffuseColor.rgb * ${glow.toFixed(2)} * vHigh;` : ""}`);
  };
  mat.customProgramCacheKey = () => "journey-sway-" + key;
  return mat;
}

type Shape = { p: number[]; c: number[] };
const tri = (s: Shape, pts: readonly (readonly number[])[], cols: readonly number[]) => pts.forEach((q, i) => (s.p.push(...q), s.c.push(cols[i], cols[i], cols[i])));
const close = (s: Shape): THREE.BufferGeometry => {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(s.p, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(s.c, 3));
  g.computeVertexNormals();
  return g;
};

/** A tuft: blades that bend, dark at the foot. */
function tuft(blades: number, h: number, wide: number, spread: number, seed: number): THREE.BufferGeometry {
  const r = dice(seed);
  const s: Shape = { p: [], c: [] };
  for (let i = 0; i < blades; i++) {
    const a = r() * 6.28;
    const tall = h * (0.55 + r() * 0.65);
    const lean = tall * (0.15 + r() * 0.6);
    const [bx, bz] = [Math.cos(a * 3.7) * spread * r(), Math.sin(a * 3.7) * spread * r()];
    const [dx, dz] = [Math.cos(a), Math.sin(a)];
    const at = (t: number, side: number) => {
      const w = wide * (1 - t * t) * side;
      return [bx + dx * lean * t * t - dz * w, tall * (t - 0.18 * t * t), bz + dz * lean * t * t + dx * w];
    };
    const steps = [0, 0.4, 0.75, 1];
    const shade = 0.8 + r() * 0.4;
    for (let k = 0; k < 3; k++) {
      const [t, u] = [steps[k], steps[k + 1]];
      const [ct, cu] = [shade * (0.32 + 0.68 * t), shade * (0.32 + 0.68 * u)];
      tri(s, [at(t, -1), at(t, 1), at(u, 1)], [ct, ct, cu]);
      if (k < 2) tri(s, [at(t, -1), at(u, 1), at(u, -1)], [ct, cu, cu]);
    }
  }
  return close(s);
}

function fern(): THREE.BufferGeometry {
  const s: Shape = { p: [], c: [] };
  const r = dice(31);
  for (let f = 0; f < 9; f++) {
    const a = f * 0.698 + r() * 0.3;
    const long = 0.8 + r() * 0.4;
    const [dx, dz] = [Math.cos(a), Math.sin(a)];
    const at = (t: number, side: number) => [dx * long * t - dz * side, 0.08 + 0.72 * long * Math.sin(t * 2.2) * 0.75, dz * long * t + dx * side];
    const n = 11;
    for (let i = 1; i < n; i++) {
      const t = i / n;
      const w = 0.2 * long * Math.sin(Math.PI * Math.min(1, t * 0.86 + 0.14)) ** 0.8;
      const c = (0.45 + 0.55 * t) * (0.85 + r() * 0.3);
      for (const side of [-1, 1]) {
        const root = at(t, 0);
        const next = at(t + 0.062, 0);
        const tip = at(t + 0.09, side * w);
        tip[1] -= w * 0.25;
        tri(s, [root, next, tip], [c * 0.75, c * 0.75, c]);
      }
    }
  }
  return close(s);
}

function wildflower(kind: number): THREE.BufferGeometry {
  const s: Shape = { p: [], c: [] };
  const r = dice(50 + kind);
  for (let i = 0; i < 5; i++) {
    const [x, z] = [(r() - 0.5) * 0.42, (r() - 0.5) * 0.42];
    const h = 0.45 + r() * 0.4;
    tri(s, [[x - 0.008, 0, z], [x + 0.008, 0, z], [x * 1.2, h, z * 1.2]], [0.12, 0.12, 0.2]);
    const [hx, hz] = [x * 1.2, z * 1.2];
    if (kind === 0) {
      // a spike of bells
      for (let k = 0; k < 9; k++) {
        const y = h - 0.02 + k * 0.026;
        const q = 0.05 * (1 - k / 11);
        const a = k * 2.4;
        tri(s, [[hx, y + 0.03, hz], [hx + Math.cos(a) * q, y - 0.02, hz + Math.sin(a) * q], [hx + Math.cos(a + 1.6) * q, y - 0.02, hz + Math.sin(a + 1.6) * q]], [0.8, 1.15, 1.15]);
      }
    } else {
      // petals round an eye
      for (let k = 0; k < 7; k++) {
        const a = k * 0.898;
        const q = 0.062;
        tri(s, [[hx, h + 0.01, hz], [hx + Math.cos(a - 0.34) * q, h + 0.024, hz + Math.sin(a - 0.34) * q], [hx + Math.cos(a + 0.34) * q, h + 0.024, hz + Math.sin(a + 0.34) * q]], [0.55, 1.15, 1.15]);
      }
    }
  }
  return close(s);
}

/** Maize that has been left standing: a stalk, long leaves that have dried and hang. */
function maize(): THREE.BufferGeometry {
  const s: Shape = { p: [], c: [] };
  const r = dice(8);
  const tall = 2.3;
  for (let i = 0; i < 3; i++) {
    const [a, b] = [i * 2.094, i * 2.094 + 2.094];
    const w = 0.024;
    tri(s, [[Math.cos(a) * w, 0, Math.sin(a) * w], [Math.cos(b) * w, 0, Math.sin(b) * w], [0, tall, 0]], [0.5, 0.5, 0.9]);
  }
  for (let i = 0; i < 9; i++) {
    const y = 0.35 + i * 0.2;
    const a = i * 2.6 + r() * 0.5;
    const long = 0.75 + r() * 0.35;
    const [dx, dz] = [Math.cos(a), Math.sin(a)];
    const at = (t: number, side: number) => {
      const w = 0.05 * Math.sin(Math.PI * Math.min(1, 0.2 + t * 0.8)) * side;
      return [dx * long * t * 0.75 - dz * w, y + long * (0.75 * t - 1.35 * t * t), dz * long * t * 0.75 + dx * w];
    };
    const c = 0.75 + r() * 0.4;
    for (let k = 0; k < 4; k++) {
      const [t, u] = [k / 4, (k + 1) / 4];
      tri(s, [at(t, -1), at(t, 1), at(u, 1)], [c * 0.8, c * 0.8, c]);
      tri(s, [at(t, -1), at(u, 1), at(u, -1)], [c * 0.8, c, c]);
    }
  }
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05;
    tri(s, [[-0.01, tall - 0.05, 0], [0.01, tall - 0.05, 0], [Math.cos(a) * 0.16, tall + 0.24, Math.sin(a) * 0.16]], [1, 1, 1.2]);
  }
  return close(s);
}

/** Bulrushes and reed in the wet. */
function rushes(): THREE.BufferGeometry {
  const g = tuft(9, 1.7, 0.017, 0.35, 77);
  const pos = [...(g.getAttribute("position").array as Float32Array)];
  const col = [...(g.getAttribute("color").array as Float32Array)];
  const s: Shape = { p: pos, c: col };
  const r = dice(4);
  for (let i = 0; i < 3; i++) {
    const [x, z] = [(r() - 0.5) * 0.4, (r() - 0.5) * 0.4];
    const h = 1.35 + r() * 0.4;
    tri(s, [[x - 0.01, 0, z], [x + 0.01, 0, z], [x, h + 0.35, z]], [0.5, 0.5, 0.8]);
    for (let k = 0; k < 5; k++) {
      const [a, b] = [(k * 6.283) / 5, ((k + 1) * 6.283) / 5];
      const w = 0.035;
      const p = (t: number, y: number) => [x + Math.cos(t) * w, y, z + Math.sin(t) * w];
      tri(s, [p(a, h), p(b, h), p(b, h + 0.24)], [0.22, 0.22, 0.28]);
      tri(s, [p(a, h), p(b, h + 0.24), p(a, h + 0.24)], [0.22, 0.28, 0.28]);
    }
  }
  return close(s);
}

/** A boulder: a ball that has been knocked about for ten thousand years. */
function boulder(seed: number, detail = 3): THREE.BufferGeometry {
  const ball = new THREE.IcosahedronGeometry(1, detail);
  ball.deleteAttribute("uv");
  ball.deleteAttribute("normal");
  const g = mergeVertices(ball, 1e-4);
  ball.dispose();
  const p = g.getAttribute("position") as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  const r = dice(seed * 97 + 11);
  // (flat faces where pieces have broken off)
  const cuts = Array.from({ length: 11 }, () => ({ n: new THREE.Vector3(r() - 0.5, r() - 0.4, r() - 0.5).normalize(), d: 0.62 + r() * 0.26 }));
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    let k = 1;
    for (const c of cuts) {
      const t = v.dot(c.n);
      if (t > 0.05) k = Math.min(k, c.d / t);
    }
    k *= 0.9 + 0.16 * noise(v.x * 2.2 + seed * 9, v.y * 2.2, v.z * 2.2) + 0.09 * noise(v.x * 5.5, v.y * 7 + seed, v.z * 5.5) + 0.04 * noise(v.x * 13, v.y * 13, v.z * 13 + seed);
    p.setXYZ(i, v.x * k, v.y * k * 0.74, v.z * k);
  }
  g.computeVertexNormals();
  return g;
}

function stoneMaterial(top: number, much: number, vast = false): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.93, color: 0xffffff });
  if (!LIVE) return mat;
  const tex = getTerrainLayerTextures();
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { tAlb: { value: tex.albedo }, uTop: { value: new THREE.Color(top) }, uMuch: { value: much } });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vOwn; varying vec3 vOwnN;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        #ifdef USE_INSTANCING
        mat4 own = modelMatrix * instanceMatrix;
        #else
        mat4 own = modelMatrix;
        #endif
        vOwn = (own * vec4(position, 1.0)).xyz * ${vast ? "0.06" : "1.0"}; vOwnN = normalize(mat3(own) * normal);`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
        precision highp sampler2DArray;
        uniform sampler2DArray tAlb; uniform vec3 uTop; uniform float uMuch; varying vec3 vOwn; varying vec3 vOwnN;
        ${NOISE_GLSL}
        float rockH = 0.5;
        vec3 st(vec2 uv) { return texture(tAlb, vec3(uv, ${LAYER("sand")})).rgb / ${MEAN("sand")}; }`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        {
          vec3 n = abs(vOwnN); n = n * n; n /= n.x + n.y + n.z;
          vec3 s = st(vOwn.zy * 0.45) * n.x + st(vOwn.xz * 0.45) * n.y + st(vOwn.xy * 0.45) * n.z;
          float blotch = jFbm(vOwn.xy * 1.3 + vOwn.z * 0.9) * 0.6 + jFbm(vOwn.zy * 0.45 + 9.0) * 0.4;
          float crack = smoothstep(0.02, 0.09, abs(jFbm(vOwn.xy * 0.9 + vOwn.zz * 0.7) - 0.5));
          diffuseColor.rgb *= mix(vec3(1.0), s, 0.6) * (0.5 + 0.95 * blotch) * (0.72 + 0.28 * crack);
          // lichen, then what lies on top of it
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.36, 0.37, 0.3), 0.4 * smoothstep(0.62, 0.7, jFbm(vOwn.xz * 2.4 + vOwn.y * 2.0 + 3.0)));
          float cover = smoothstep(${vast ? "0.5, 0.62" : "0.42, 0.75"}, vOwnN.y + (jFbm(vOwn.xz * 1.9 + vOwn.y) - 0.5) * ${vast ? "0.75" : "0.9"}) * uMuch;
          diffuseColor.rgb = mix(diffuseColor.rgb, uTop * (0.65 + 0.7 * jFbm(vOwn.xz * 7.0)), cover);
          rockH = (jFbm(vOwn.xy * 2.1 + vOwn.z * 1.3) + jFbm(vOwn.zy * 2.7 - vOwn.x) + 0.5 * crack) * (1.0 - 0.7 * cover);
        }`)
      .replace("#include <normal_fragment_maps>", `
        {
          vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
          vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
          float det = dot(sx, r1);
          vec3 push = sign(det) * (dFdx(rockH) * r1 + dFdy(rockH) * r2);
          normal = normalize(abs(det) * normal - push * ${vast ? "2.4" : "0.16 * (1.0 - smoothstep(30.0, 90.0, length(vViewPosition)))"});
        }`);
    if (vast) shader.fragmentShader = shader.fragmentShader.replace("#include <fog_fragment>", "#ifdef USE_FOG\ngl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, 0.6 * smoothstep(fogNear, fogFar, vFogDepth));\n#endif");
  };
  mat.customProgramCacheKey = () => "journey-stone-2" + vast;
  return mat;
}

/** A pumpkin with ribs, on its side or not, with a stalk. */
function pumpkinShape(): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(0.5, 40, 22);
  const p = g.getAttribute("position") as THREE.BufferAttribute;
  const c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const a = Math.atan2(z, x);
    const rib = Math.abs(Math.sin(a * 5));
    const pole = Math.exp(-(x * x + z * z) * 30);
    const k = 0.86 + 0.14 * Math.sqrt(rib) + 0.05 * noise(x * 3 + 5, y * 3, z * 3);
    p.setXYZ(i, x * k, (y * 0.78 - Math.sign(y) * pole * 0.1) + 0.36, z * k);
    const shade = 0.5 + 0.5 * Math.sqrt(rib);
    const pale = 0.85 + 0.3 * noise(x * 8, y * 8 + 3, z * 8);
    c.set([0.62 * shade * pale, 0.2 * shade * pale, 0.026 * shade], i * 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(c, 3));
  g.computeVertexNormals();
  return g;
}

const lathe = (pts: readonly (readonly [number, number])[], n = 26) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), n);

/** A mushroom of the deep wood: a bell with gills that give a cold light, on a crooked foot. */
function lampshroom(): { cap: THREE.BufferGeometry; gills: THREE.BufferGeometry; foot: THREE.BufferGeometry } {
  const cap = lathe([[0.001, 1.34], [0.13, 1.32], [0.27, 1.22], [0.38, 1.07], [0.45, 0.92], [0.47, 0.86], [0.44, 0.86]]);
  const gills = lathe([[0.45, 0.865], [0.3, 0.95], [0.12, 1.0], [0.05, 0.98]], 40);
  const foot = lathe([[0.1, -0.05], [0.075, 0.12], [0.055, 0.45], [0.06, 0.8], [0.075, 1.0]], 14);
  const bend = (g: THREE.BufferGeometry, folds: number) => {
    const p = g.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      const a = Math.atan2(p.getZ(i), p.getX(i));
      const k = 1 + folds * (Math.sin(a * 3 + 1) * 0.05 + Math.sin(a * 7) * 0.025);
      p.setXYZ(i, p.getX(i) * k + 0.16 * y * y - 0.1 * y, y + folds * Math.sin(a * 5) * 0.016, p.getZ(i) * k + 0.05 * Math.sin(y * 3));
    }
    g.computeVertexNormals();
    return g;
  };
  return { cap: bend(cap, 1), gills: bend(gills, 1), foot: bend(foot, 0) };
}

/** Fungus skin: dark in the middle, streaked down to a pale rim, with flecks that have stuck to it. */
function skin(mat: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vOwn;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvOwn = position;");
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vOwn;\n${NOISE_GLSL}`).replace("#include <color_fragment>", `#include <color_fragment>
      {
        float a = atan(vOwn.z, vOwn.x);
        float streak = jNoise(vec2(a * 14.0, vOwn.y * 2.5)) * 0.6 + jNoise(vec2(a * 34.0, vOwn.y * 4.0)) * 0.4;
        float rim = smoothstep(1.3, 0.88, vOwn.y) * step(0.84, vOwn.y);
        diffuseColor.rgb *= 0.55 + 0.75 * streak + 0.75 * rim * streak;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.4, 0.33), 0.6 * smoothstep(0.66, 0.72, jFbm(vOwn.xz * 13.0 + vOwn.y * 5.0)) * step(0.9, vOwn.y));
      }`);
  };
  mat.customProgramCacheKey = () => "journey-skin-1";
  return mat;
}

/** A cluster of crystals that have grown out of the rock. */
function druse(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const r = dice(66);
  for (let i = 0; i < 9; i++) {
    const h = i === 0 ? 1.5 : 0.5 + r() * 0.8;
    const w = 0.12 + h * 0.09;
    const g = new THREE.CylinderGeometry(w * 0.92, w, h, 6, 1).toNonIndexed();
    const t = new THREE.ConeGeometry(w * 0.92, w * 1.5, 6, 1).toNonIndexed();
    g.translate(0, h / 2, 0);
    t.translate(0, h + w * 0.75, 0);
    const lean = i === 0 ? 0.08 : 0.35 + r() * 0.5;
    const a = i * 2.4;
    for (const q of [g, t]) {
      q.rotateX(lean);
      q.rotateY(a);
      q.translate(Math.sin(a) * 0.16 * i ** 0.5, -0.1, Math.cos(a) * 0.16 * i ** 0.5);
      parts.push(q);
    }
  }
  const pos: number[] = [];
  for (const g of parts) pos.push(...(g.getAttribute("position").array as Float32Array));
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  out.computeVertexNormals();
  return out;
}

// ---------------------------------------------------------------------------------------------- and laid out along the road

type Spot = { x: number; y: number; z: number; s: number; turn: number; tilt?: number; flat?: number; colour: THREE.Color };

function lay(geo: THREE.BufferGeometry, mat: THREE.Material, spots: readonly Spot[], shadow: boolean): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, spots.length));
  mesh.count = spots.length;
  const o = new THREE.Object3D();
  spots.forEach((s, i) => {
    o.position.set(s.x, s.y, s.z);
    o.rotation.set(s.tilt ?? 0, s.turn, 0);
    o.scale.set(s.s, s.s * (s.flat ?? 1), s.s);
    o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
    mesh.setColorAt(i, s.colour);
  });
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  return mesh;
}

/** Plants, stones and the rest of what is modelled here, a stretch of road at a time so that what is far off is not drawn. */
export class Undergrowth {
  readonly group = new THREE.Group();
  private readonly stretches: {
    mesh: THREE.InstancedMesh; z: number; reach: number; grass: boolean; limit: number; all: number;
    source?: { matrices: Float32Array; colours: Float32Array; order: Int32Array };
  }[] = [];
  private readonly mats: THREE.Material[] = [];
  private readonly geos: THREE.BufferGeometry[] = [];

  constructor(clearings: readonly Clearing[]) {
    const keep = <T extends THREE.Material>(m: T): T => (this.mats.push(m), m);
    const plant = (much: number, key: string, glow = 0) => keep(sway(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }), much, key, glow));
    const geo = (g: THREE.BufferGeometry) => (this.geos.push(g), g);
    const G = {
      grass: [1, 2, 3].map((i) => geo(tuft(10, 0.52, 0.0155, 0.19, i * 71))), fern: geo(fern()), bell: geo(wildflower(0)), daisy: geo(wildflower(1)), maize: geo(maize()), rush: geo(rushes()),
      rock: [1, 2, 3, 4].map((i) => geo(boulder(i, 5))), pebble: geo(boulder(5, 1)), pumpkin: geo(pumpkinShape()), stalk: geo(new THREE.CylinderGeometry(0.035, 0.07, 0.24, 7).translate(0, 0.74, 0)), druse: geo(druse()),
    };
    const shroom = lampshroom();
    Object.values(shroom).forEach(geo);
    const M = {
      grass: plant(0.32, "grass"), fern: plant(0.1, "fern"), flower: plant(0.25, "flower"), maize: plant(0.022, "maize"), rush: plant(0.05, "rush"),
      mossy: keep(stoneMaterial(0x4c5c24, 0.85)), bare: keep(stoneMaterial(0x6a6152, 0.25)), snowy: keep(stoneMaterial(0xe8eef4, 1)),
      pumpkin: keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 })), stalk: keep(new THREE.MeshStandardMaterial({ color: 0x4e5a2a, roughness: 0.9 })),
      cap: keep(skin(new THREE.MeshStandardMaterial({ color: 0x5a4c44, roughness: 0.5, side: THREE.DoubleSide, emissive: 0x06302e, emissiveIntensity: 0.4 }))),
      gills: keep(new THREE.MeshStandardMaterial({ color: 0x9fe8dc, roughness: 0.6, side: THREE.DoubleSide, emissive: 0x3fe0c8, emissiveIntensity: 1.5 })),
      foot: keep(skin(new THREE.MeshStandardMaterial({ color: 0x9a9484, roughness: 0.8, emissive: 0x14504a, emissiveIntensity: 0.3 }))),
      druse: keep(new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.12, metalness: 0.05, clearcoat: 0.8, emissive: 0x0c4a3c, emissiveIntensity: 0.4, flatShading: true })),
    };
    const LONG = 24;
    const white = new THREE.Color(1, 1, 1);
    for (let from = ROAD_START - 14; from > ROAD_END; from -= LONG) {
      const r = dice(Math.round(5000 - from * 3) + 7);
      const lists = new Map<string, Spot[]>();
      const add = (key: string, x: number, z: number, s: number, colour: THREE.Color, o: Partial<Spot> = {}) => {
        let l = lists.get(key);
        if (!l) lists.set(key, (l = []));
        l.push({ x, y: groundY(x, z) + (o.y ?? 0), z, s, turn: r() * 6.28, colour, ...{ tilt: o.tilt, flat: o.flat } });
      };
      const spot = (near: number, far: number, curve = 1.5): [number, number, number] => {
        const z = from - r() * LONG;
        const d = near + r() ** curve * (far - near);
        return [roadX(z) + (r() < 0.5 ? -1 : 1) * d, z, d];
      };
      const free = (x: number, z: number, q: number) => clearings.every((c) => Math.hypot(x - c.x, z - c.z) > c.r * 0.72 + q);
      const drowned = (x: number, z: number) => shore(z) > 0.3 && groundY(x, z) < SEA_Y + 0.35;
      const land = (z: number) => Math.min(LANDS.length - 1, Math.round(landAt(z) + (r() - 0.5) * 0.7));
      // grass: thick by the road, thinner the further off it is
      for (let i = 0; i < 4600; i++) {
        const [x, z, d] = spot(2.9, 30, 1.75);
        const nat = natureAt(land(z));
        const clump = noise(x * 0.35 + 9, 1, z * 0.35);
        if (r() > nat.thick * (0.35 + 0.95 * smooth(0.25, 0.6, clump)) || (d < 4.4 && r() > (d - 2.7) * 0.6) || wetness(x, z) > 0.5 || drowned(x, z)) continue;
        const c = new THREE.Color(nat.blade).lerp(new THREE.Color(nat.tone), r() * 0.55).multiplyScalar(0.75 + r() * 0.4);
        add("grass" + (i % 3), x, z, nat.tall * (0.55 + clump * 0.75 + r() * 0.35) * (d < 5 ? 0.62 : 1), c);
      }
      for (let i = 0; i < 90; i++) {
        const [x, z, d] = spot(4.6, 34);
        const id = LANDS[land(z)].id;
        if (!free(x, z, 0) || drowned(x, z)) continue;
        const wet = wetness(x, z);
        const drift = noise(x * 0.16 + 60, 7, z * 0.16);
        if (id === "mushrooms" || ((id === "castle" || id === "garden") && r() < 0.4 && d > 8)) add("fern", x, z, 0.7 + r() * 0.9, new THREE.Color(id === "garden" ? 0x6a8a34 : 0x3f6a34).multiplyScalar(0.8 + r() * 0.5));
        if (id === "mill" && wet < 0.8 && (r() < 0.25 || wet > 0.05)) add("rush", x, z, 0.8 + r() * 0.5, new THREE.Color(0x8a9a4c));
        if ((id === "garden" || id === "mill") && drift > 0.45) {
          const kind = drift > 0.62 ? "bell" : "daisy";
          const cols = id === "garden" ? [0x7a4fb0, 0x5a5fc0, 0xe8e4d8, 0xe0b62a] : [0xd890b0, 0xe8e4d8, 0x9a6ac0, 0xe0c83a];
          const c = new THREE.Color(cols[(kind === "bell" ? 0 : 2) + (r() < 0.5 ? 0 : 1)]);
          for (let j = 0; j < 5; j++) add(kind, x + (r() - 0.5) * 2.2, z + (r() - 0.5) * 2.2, 0.8 + r() * 0.5, c);
        }
        if (id === "pumpkins" && r() < 0.3 && d < 26) {
          const s = 0.55 + r() ** 2 * 1.15;
          const t = r() < 0.3 ? 1.1 : (r() - 0.5) * 0.3;
          add("pumpkin", x, z, s, new THREE.Color().setHSL(0.09 + r() * 0.03, r() * 0.4, 0.85), { tilt: t, y: -0.05 * s });
        }
      }
      // rows of maize on the pumpkin fields
      for (let i = 0; i < 260; i++) {
        const z = from - r() * LONG;
        const side = r() < 0.5 ? -1 : 1;
        const x = roadX(z) + side * (15 + Math.floor(r() * 9) * 1.5 + (r() - 0.5) * 0.3);
        if (LANDS[land(z)].id === "pumpkins" && noise(x * 0.05, 2, z * 0.05 + 7) > 0.42 && free(x, z, 1) && wetness(x, z) < 0.1) add("maize", x, z, 0.8 + r() * 0.35, new THREE.Color(0xb8954c).multiplyScalar(0.75 + r() * 0.45));
      }
      // stones, large and small
      for (let i = 0; i < 26; i++) {
        const [x, z, d] = spot(5.4, 58, 1.7);
        const id = LANDS[land(z)].id;
        const often = id === "mine" ? 1 : id === "snow" ? 0.6 : id === "castle" ? 0.4 : id === "beach" ? 0.35 : 0.22;
        if (r() > often || !free(x, z, 1)) continue;
        const s = (0.3 + r() ** 3 * 2.4) * (id === "mine" ? 1.35 : 1) * (d > 14 ? 1.5 : Math.min(1, (d - 4) / 5));
        add((id === "snow" ? "snowy" : id === "mine" || id === "beach" ? "bare" : "mossy") + (i % 4), x, z, s, new THREE.Color(id === "mine" ? 0x6a5a50 : id === "beach" ? 0x9a8c78 : 0x7c7a74).multiplyScalar(0.8 + r() * 0.4), { flat: 0.75 + r() * 0.5, y: s * 0.12, tilt: (r() - 0.5) * 0.4 });
      }
      for (let i = 0; i < 90; i++) {
        const [x, z] = spot(1.6, 9, 1);
        if (inStream(z) || r() > 0.7) continue;
        const id = LANDS[land(z)].id;
        if (id === "snow" && r() < 0.6) continue;
        add("pebble", x, z, 0.03 + r() ** 2 * 0.11, new THREE.Color(0x8a8278).multiplyScalar(0.6 + r() * 0.6), { flat: 0.7 });
      }
      for (const s of STREAMS) if (s < from + 4 && s > from - LONG) for (let i = 0; i < 60; i++) {
        const x = roadX(s) + (r() - 0.5) * 80;
        const z = s - (x - roadX(s)) * 0.12 + (r() < 0.5 ? -1 : 1) * (2.6 + r() * 3.2);
        if (Math.abs(x - roadX(z)) > 4) add("mossy" + (i % 4), x, z, 0.25 + r() ** 2 * 0.9, new THREE.Color(0x77756e), { y: 0.05 });
      }
      for (let i = 0; i < 16; i++) {
        const [x, z] = spot(5.4, 30, 1.3);
        const id = LANDS[land(z)].id;
        if (!free(x, z, 1)) continue;
        if (id === "mushrooms") {
          const s = 0.5 + r() ** 2.4 * 3.2;
          for (let j = 0; j < 3; j++) add("shroom", x + (r() - 0.5) * s * 1.6, z + (r() - 0.5) * s * 1.6, s * (j ? 0.35 + r() * 0.35 : 1), white);
        } else if (id === "mine" && r() < 0.6) add("druse", x, z, 0.4 + r() ** 2 * 1.5, new THREE.Color([0x1f8a5c, 0x1c6f8c, 0x8a5a16][i % 3]), { tilt: (r() - 0.5) * 0.5 });
      }
      const show = (key: string, g: THREE.BufferGeometry, m: THREE.Material, shadow: boolean, reach: number) => {
        const spots = lists.get(key);
        if (!spots) return;
        const mesh = lay(g, m, spots, shadow);
        this.group.add(mesh);
        this.stretches.push({ mesh, z: from - LONG / 2, reach, grass: key.startsWith("grass"), limit: spots.length, all: spots.length });
      };
      G.grass.forEach((g, i) => show("grass" + i, g, M.grass, false, 62));
      show("fern", G.fern, M.fern, true, 80);
      show("bell", G.bell, M.flower, false, 66);
      show("daisy", G.daisy, M.flower, false, 66);
      show("maize", G.maize, M.maize, true, 130);
      show("rush", G.rush, M.rush, true, 90);
      show("pumpkin", G.pumpkin, M.pumpkin, true, 150);
      const stalks = lists.get("pumpkin");
      if (stalks) {
        lists.set("stalk", stalks);
        show("stalk", G.stalk, M.stalk, false, 60);
      }
      for (const [k, m] of [["mossy", M.mossy], ["bare", M.bare], ["snowy", M.snowy]] as const) G.rock.forEach((g, i) => show(k + i, g, m, true, 230));
      show("pebble", G.pebble, M.bare, false, 34);
      const caps = lists.get("shroom");
      if (caps) for (const [k, m, shadow] of [["cap", M.cap, true], ["gills", M.gills, false], ["foot", M.foot, true]] as const) {
        lists.set(k, caps);
        show(k, shroom[k], m, shadow, 200);
      }
      show("druse", G.druse, M.druse, true, 230);
    }
  }

  // The shadowless renderer can discard individual off-screen plants.
  // Cache only visited stretches. Always select from the original seeded
  // order, even after turning the camera or changing the distance cutoff.
  private readonly view = new THREE.Frustum();
  private readonly projection = new THREE.Matrix4();
  private readonly matrix = new THREE.Matrix4();
  private readonly bound = new THREE.Sphere();

  cullForCamera(camera: THREE.Camera) {
    this.view.setFromProjectionMatrix(this.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const s of this.stretches) {
      const m = s.mesh;
      if (!m.visible || !m.instanceColor) continue;
      let src = s.source;
      if (!src) {
        src = {
          matrices: new Float32Array(m.instanceMatrix.array),
          colours: new Float32Array(m.instanceColor.array),
          order: Int32Array.from({ length: s.all }, (_, i) => i),
        };
        s.source = src;
      }
      const sphere = m.geometry.boundingSphere!;
      let count = 0, changed = false;
      for (let i=0; i<s.limit; i++) {
        this.matrix.fromArray(src.matrices, i*16);
        this.bound.copy(sphere);
        this.bound.radius += 1; // local wind excursion before instance scale
        this.bound.applyMatrix4(this.matrix);
        if (!this.view.intersectsSphere(this.bound)) continue;
        if (src.order[count] !== i) {
          this.matrix.toArray(m.instanceMatrix.array, count*16);
          m.instanceColor.setXYZ(count, src.colours[i*3], src.colours[i*3+1], src.colours[i*3+2]);
          src.order[count] = i;
          changed = true;
        }
        count++;
      }
      m.count = count;
      if (changed) m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true;
    }
  }

  update(time: number, z: number, software = false): void {
    breeze.value = time;
    for (const s of this.stretches) {
      s.mesh.visible = s.z < z + 32 && s.z > z - s.reach;
      // (what is small thins out with distance; further off nobody can tell)
      if (s.reach < 70) {
        // Grass spots are seeded in random order. A prefix keeps the same
        // coverage at software resolution without rebuilding any matrices.
        const density = software && s.grass ? 0.25 : 1;
        s.limit = Math.ceil(s.all * density * (1 - 0.6 * smooth(20, 52, z - s.z)));
      }
      s.mesh.count = s.limit;
      if (!software && s.source) {
        s.mesh.instanceMatrix.array.set(s.source.matrices);
        s.mesh.instanceColor!.array.set(s.source.colours);
        s.mesh.instanceMatrix.needsUpdate = s.mesh.instanceColor!.needsUpdate = true;
        s.source = undefined;
      }
    }
  }

  dispose(): void {
    this.group.traverse((o) => (o as THREE.InstancedMesh).isInstancedMesh && (o as THREE.InstancedMesh).dispose());
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) m.dispose();
  }
}

/** A single great boulder, for whoever builds with them. */
export const rock = (seed: number, detail = 9): THREE.BufferGeometry => boulder(seed, detail);
export function rockMaterial(color: number, top = 0x4c5c24, much = 0.6): THREE.MeshStandardMaterial {
  const m = stoneMaterial(top, much);
  m.color.set(color);
  return m;
}
/** The same for whole mountains: seen from far, with the snow where it can lie. */
export function mountainMaterial(): THREE.MeshStandardMaterial {
  const m = stoneMaterial(0xb4c0ce, 1, true);
  m.color.set(0x5c6470);
  return m;
}

/** The realistic things ask here where the eye is and where the sun stands. */
export function tellNature(renderer: THREE.WebGLRenderer, camera: THREE.Camera, sun: THREE.Vector3): void {
  realisticView.renderer = renderer;
  realisticView.position.setFromMatrixPosition(camera.matrixWorld);
  camera.getWorldDirection(realisticView.forward).setY(0).normalize();
  realisticView.sunDir.copy(sun);
  realisticView.wind = 0.5;
  realisticView.lodScale = 0.8;
}
