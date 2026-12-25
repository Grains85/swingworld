import * as THREE from "three";
import { cutoutTextureFromCanvas } from "./cutoutTexture";
import type { RealisticGroundData } from "./groundData";
import { realisticView } from "./viewState";

// ============================================================================
// Wild flowers in the rough of the Realistic look.
//
// Unmown ground is not one green: daisies, buttercups, clover and the white
// heads of yarrow stand in it in drifts, a species to a drift, thick in one
// place and none in the next. They grow only where no mower goes (beyond the
// first cut, clear of greens, sand and water, not under the trees), a little
// taller than the grass they stand in, and nod in the wind.
//
// One small upright card a clump (three heads on their stalks), turned to the
// eye, placed in the vertex shader on a lattice that follows the camera, like
// the grass; a clump is lit and shaded as the ground it stands on.
// ============================================================================

const PATCH = 96; // side of the square of lattice that follows the camera (m)
const SPACING = 0.75;

let atlas: THREE.Texture | null | undefined;

/** Four clumps side by side: daisy, buttercup, red clover, yarrow. Alpha is the cut-out. */
function getFlowerAtlas(): THREE.Texture | null {
  if (atlas !== undefined) return atlas;
  if (typeof document === "undefined" || typeof document.createElement !== "function") return (atlas = null);
  const c = document.createElement("canvas");
  if (!c || typeof c.getContext !== "function") return (atlas = null);
  const CW = 96;
  const CH = 192;
  c.width = CW * 4;
  c.height = CH;
  const ctx = c.getContext("2d");
  if (!ctx) return (atlas = null);
  ctx.clearRect(0, 0, c.width, c.height);
  let seed = 90210;
  const rnd = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const stalk = (x0: number, x1: number, y1: number): void => {
    ctx.strokeStyle = "#4d6b2a";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(x0, CH);
    ctx.quadraticCurveTo(x0, (CH + y1) / 2, x1, y1);
    ctx.stroke();
  };
  const heads: [number, number, number][] = [
    // x, y of the head in its cell, size
    [30, 34, 1],
    [62, 70, 0.85],
    [44, 104, 0.7],
  ];
  for (let t = 0; t < 4; t++) {
    const ox = t * CW;
    for (const [hx, hy, hs] of heads) {
      const x = ox + hx + (rnd() - 0.5) * 6;
      const y = hy + (rnd() - 0.5) * 8;
      stalk(ox + CW / 2 + (hx - CW / 2) * 0.35, x, y);
      // a leaf or two on the stalk
      ctx.fillStyle = "#56782e";
      ctx.beginPath();
      ctx.ellipse(ox + CW / 2 + (hx - CW / 2) * 0.5 + 5, (CH + y) / 2 + 12, 7, 2.6, -0.6, 0, 6.3);
      ctx.fill();
      if (t === 0) {
        // daisy: white rays round a yellow eye
        ctx.fillStyle = "#ece9df";
        for (let k = 0; k < 13; k++) {
          const a = (k / 13) * Math.PI * 2;
          ctx.beginPath();
          ctx.ellipse(x + Math.cos(a) * 8.5 * hs, y + Math.sin(a) * 8.5 * hs, 7 * hs, 2.7 * hs, a, 0, 6.3);
          ctx.fill();
        }
        ctx.fillStyle = "#d9a520";
        ctx.beginPath();
        ctx.arc(x, y, 4.6 * hs, 0, 6.3);
        ctx.fill();
      } else if (t === 1) {
        // buttercup: five glossy yellow petals
        ctx.fillStyle = "#e3bf1a";
        for (let k = 0; k < 5; k++) {
          const a = (k / 5) * Math.PI * 2 + 0.3;
          ctx.beginPath();
          ctx.arc(x + Math.cos(a) * 5.5 * hs, y + Math.sin(a) * 5.5 * hs, 5.6 * hs, 0, 6.3);
          ctx.fill();
        }
        ctx.fillStyle = "#b98a10";
        ctx.beginPath();
        ctx.arc(x, y, 2.6 * hs, 0, 6.3);
        ctx.fill();
      } else if (t === 2) {
        // red clover: a globe of small pink florets
        for (let k = 0; k < 46; k++) {
          const a = rnd() * Math.PI * 2;
          const r = Math.sqrt(rnd()) * 10 * hs;
          const v = rnd();
          ctx.fillStyle = v < 0.5 ? "#c4628e" : v < 0.85 ? "#d98cae" : "#ecc3d4";
          ctx.beginPath();
          ctx.ellipse(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.9, 3.2 * hs, 1.9 * hs, a, 0, 6.3);
          ctx.fill();
        }
      } else {
        // yarrow: a flat head of many small white flowers
        for (let k = 0; k < 40; k++) {
          const a = rnd() * Math.PI * 2;
          const r = Math.sqrt(rnd()) * 13 * hs;
          ctx.fillStyle = rnd() < 0.8 ? "#e6e3d6" : "#cfc9a8";
          ctx.beginPath();
          ctx.arc(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.45, 2.3 * hs, 0, 6.3);
          ctx.fill();
        }
      }
    }
  }
  // (the colour carried out past the cut-out: a head a few pixels across keeps its colour)
  const tex = cutoutTextureFromCanvas(c, ctx);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return (atlas = tex);
}

export type RealisticWildflowers = {
  group: THREE.Group;
  update(t: number): void;
  dispose(): void;
};

/**
 * Flowers for the rough of one hole. `amount` is how much of the rough flowers at all (0..1: a
 * summer meadow near 1, late autumn a few stragglers); `species` picks which of the four may grow
 * (bits: 1 daisy, 2 buttercup, 4 clover, 8 yarrow).
 */
export function buildRealisticWildflowers(ground: RealisticGroundData, amount = 1, species = 15): RealisticWildflowers | null {
  const map = getFlowerAtlas();
  if (!map) return null;
  const n = Math.round(PATCH / SPACING);
  const cells = new Float32Array(n * n * 2);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      cells[(j * n + i) * 2] = i * SPACING;
      cells[(j * n + i) * 2 + 1] = j * SPACING;
    }
  }
  const geo = new THREE.InstancedBufferGeometry();
  // a card: corner.x across (-0.5..0.5), corner.y up (0..1)
  geo.setAttribute("position", new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  geo.setAttribute("aCell", new THREE.InstancedBufferAttribute(cells, 2));
  geo.instanceCount = n * n;
  const uniforms = {
    uFlowerCam: { value: new THREE.Vector3() },
    uFlowerEye: { value: new THREE.Vector3() },
    uFlowerTime: { value: 0 },
    uFlowerWind: { value: new THREE.Vector3(0.8, 0.6, 0.5) },
    uFlowerAmount: { value: amount },
    uFlowerSpecies: { value: species },
    tHeight: { value: ground.heightTex },
    uHeightUv: { value: ground.heightUv },
    uHeightBase: { value: ground.heightBase },
    tSplatA: { value: ground.splatA },
    tSplatB: { value: ground.splatB },
    uGroundRect: { value: ground.rect },
    uWaterLevel: { value: ground.waterLevel },
    uHasWater: { value: ground.hasWater ? 1 : 0 },
  };
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, map, alphaTest: 0.42, alphaToCoverage: true, side: THREE.DoubleSide });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        attribute vec2 aCell;
        uniform vec3 uFlowerCam;
        uniform vec3 uFlowerEye;
        uniform float uFlowerTime;
        uniform vec3 uFlowerWind;
        uniform float uFlowerAmount;
        uniform float uFlowerSpecies;
        uniform sampler2D tHeight;
        uniform vec4 uHeightUv;
        uniform float uHeightBase;
        uniform sampler2D tSplatA;
        uniform sampler2D tSplatB;
        uniform vec4 uGroundRect;
        uniform float uWaterLevel;
        uniform float uHasWater;
        varying vec2 vFlowerUv;
        float fHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
        float fNoise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(mix(fHash(i), fHash(i + vec2(1.0, 0.0)), u.x), mix(fHash(i + vec2(0.0, 1.0)), fHash(i + vec2(1.0, 1.0)), u.x), u.y);
        }`,
      )
      .replace(
        "#include <beginnormal_vertex>",
        `vec3 objectNormal = vec3(0.0, 1.0, 0.0);
        vec3 flowerPos;
        {
          const float PATCH = ${PATCH.toFixed(1)};
          const float SPACING = ${SPACING.toFixed(3)};
          vec2 rel = mod(aCell - uFlowerCam.xz + PATCH * 0.5, PATCH) - PATCH * 0.5;
          vec2 cellW = uFlowerCam.xz + rel;
          vec2 cellId = floor(cellW / SPACING + 0.5);
          float r1 = fHash(cellId);
          float r2 = fHash(cellId + 17.13);
          float r3 = fHash(cellId + 39.71);
          float r4 = fHash(cellId + 71.37);
          vec2 at = cellW + (vec2(r1, r2) - 0.5) * SPACING * 0.9;
          float h = texture2D(tHeight, at * uHeightUv.xy + uHeightUv.zw).r + uHeightBase;
          vec2 suv = (at - uGroundRect.xy) * uGroundRect.zw;
          vec4 sa = texture2D(tSplatA, suv);
          vec4 sb = texture2D(tSplatB, suv);
          vec2 edgeM = min(suv, 1.0 - suv) / (uGroundRect.zw * 3.0);
          float inside = step(1.0, min(edgeM.x, edgeM.y));
          // unmown ground only, clear of green, sand and water, and not under the trees
          float wild = smoothstep(15.0, 19.0, sa.r) * step(1.5, sa.g) * step(1.35, sa.b) * (1.0 - smoothstep(0.3, 0.6, sb.r));
          wild *= mix(1.0, smoothstep(1.2, 1.45, sb.g) * step(0.35, h - uWaterLevel), uHasWater);
          // drifts: thick in one place, none in the next; one species to a drift
          float drift = fNoise(at * 0.06) * 0.65 + fNoise(at * 0.19 + 7.0) * 0.35;
          float thick = smoothstep(0.46, 0.72, drift) * uFlowerAmount;
          vec2 plot = floor(at / 11.0);
          float kind = floor(fHash(plot + 3.3) * 4.0);
          // (a stray of another species here and there in the drift)
          kind = mix(kind, floor(r4 * 4.0), step(0.88, r1));
          float allowed = step(0.5, mod(floor(uFlowerSpecies / exp2(kind)), 2.0));
          float there = step(r3 * 0.999, thick * 0.92) * wild * inside * allowed;
          float camD = length(at - uFlowerEye.xz);
          float fade = 1.0 - smoothstep(PATCH * 0.36, PATCH * 0.47, camD);
          float size = mix(0.7, 1.25, r2) * there * fade;
          float tall = mix(0.28, 0.5, r4) * (kind > 2.5 ? 1.25 : 1.0) * size;
          float wide = tall * 0.5;
          // turned to the eye round its stalk
          vec2 toEye = uFlowerEye.xz - at;
          vec2 fwd = toEye / max(length(toEye), 1e-3);
          // (its front to the eye: the back of a card is lit as if its normal pointed down, and stood black in the sun)
          vec2 rightV = vec2(fwd.y, -fwd.x);
          float ph = r1 * 6.28 + at.x * 0.3;
          float nod = (sin(uFlowerTime * 1.7 + ph) * 0.6 + sin(uFlowerTime * 3.1 + ph * 1.7) * 0.4) * 0.05 * (0.4 + uFlowerWind.z) * position.y * position.y;
          vec2 xz = at + rightV * (position.x * wide) + uFlowerWind.xy * (nod * tall * 4.0);
          flowerPos = vec3(xz.x, h + position.y * tall - 0.01, xz.y);
          vFlowerUv = vec2((kind + uv.x) * 0.25, uv.y);
        }`,
      )
      .replace("#include <begin_vertex>", "vec3 transformed = flowerPos;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vFlowerUv;")
      .replace("#include <map_fragment>", "vec4 sampledDiffuseColor = texture2D(map, vFlowerUv);\ndiffuseColor *= sampledDiffuseColor;");
  };
  mat.customProgramCacheKey = () => "realistic-wildflowers-v3";
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  const group = new THREE.Group();
  group.name = "realistic-wildflowers";
  group.add(mesh);
  return {
    group,
    update(t: number): void {
      const eye = realisticView.position;
      uniforms.uFlowerEye.value.copy(eye);
      // (the lattice sits ahead of the eye: most of it is where the eye looks)
      uniforms.uFlowerCam.value.set(eye.x + realisticView.forward.x * PATCH * 0.28, 0, eye.z + realisticView.forward.z * PATCH * 0.28);
      uniforms.uFlowerTime.value = t;
      uniforms.uFlowerWind.value.set(realisticView.windDir.x, realisticView.windDir.y, realisticView.wind);
    },
    dispose(): void {
      geo.dispose();
      mat.dispose();
    },
  };
}
