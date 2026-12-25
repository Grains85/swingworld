import * as THREE from "three";
import { cutoutTextureFromCanvas } from "./cutoutTexture";
import type { RealisticGroundData } from "./groundData";
import { realisticView } from "./viewState";

// ============================================================================
// Leaves coming down in autumn, for the Realistic look.
//
// Under and downwind of the trees a leaf lets go now and then: it comes down
// slowly, swinging from side to side and turning over, carried a little by
// the wind, and is gone when it reaches the ground. Yellow, orange, red and
// brown; a handful in the air at a time, not a fall of snow.
//
// One small card a leaf, placed in the vertex shader on a lattice that follows
// the camera (a leaf to a cell, each on its own clock), only where the ground
// data says there is canopy. The mesh keeps its own time: nothing has to drive it.
// ============================================================================

const PATCH = 128;
const SPACING = 2.0;

let atlas: THREE.Texture | null | undefined;

/** Three leaf shapes side by side, pale with darker veins (the colour is given per leaf). */
function getLeafAtlas(): THREE.Texture | null {
  if (atlas !== undefined) return atlas;
  if (typeof document === "undefined" || typeof document.createElement !== "function") return (atlas = null);
  const c = document.createElement("canvas");
  if (!c || typeof c.getContext !== "function") return (atlas = null);
  const S = 64;
  c.width = S * 3;
  c.height = S;
  const ctx = c.getContext("2d");
  if (!ctx) return (atlas = null);
  ctx.clearRect(0, 0, c.width, c.height);
  const outline = (ox: number, r: (a: number) => number): void => {
    ctx.fillStyle = "#e8e4dc";
    ctx.beginPath();
    for (let k = 0; k <= 72; k++) {
      const a = (k / 72) * Math.PI * 2;
      const rr = r(a) * 29;
      const x = ox + S / 2 + Math.sin(a) * rr;
      const y = S / 2 - Math.cos(a) * rr * 0.98 + 1;
      if (k === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(90,70,50,0.55)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(ox + S / 2, S - 3);
    ctx.lineTo(ox + S / 2, 8);
    for (const dy of [18, 28, 38]) {
      ctx.moveTo(ox + S / 2, dy + 8);
      ctx.lineTo(ox + S / 2 - 13, dy - 2);
      ctx.moveTo(ox + S / 2, dy + 8);
      ctx.lineTo(ox + S / 2 + 13, dy - 2);
    }
    ctx.stroke();
  };
  // maple: five pointed lobes
  outline(0, (a) => 0.55 + 0.45 * Math.pow(Math.abs(Math.cos(a * 2.5)), 1.6) * (0.75 + 0.25 * Math.cos(a)));
  // birch: an egg drawn to a point, a fine-toothed edge
  outline(S, (a) => (0.62 + 0.34 * Math.pow(Math.abs(Math.cos(a / 2)), 3)) * (0.78 + 0.03 * Math.cos(a * 18)) * (0.7 + 0.3 * Math.abs(Math.cos(a))));
  // oak: a long leaf with rounded lobes
  outline(S * 2, (a) => (0.5 + 0.5 * Math.abs(Math.cos(a))) * (0.66 + 0.16 * Math.cos(a * 7)));
  // (the colour carried out past the cut-out: a leaf a few pixels across keeps its colour)
  const tex = cutoutTextureFromCanvas(c, ctx);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return (atlas = tex);
}

export type RealisticFallingLeaves = { group: THREE.Group; dispose(): void };

/** Leaves falling over one hole (only where its ground data has canopy). Null where there is no canvas to draw a leaf on. */
export function buildRealisticFallingLeaves(ground: RealisticGroundData): RealisticFallingLeaves | null {
  const map = getLeafAtlas();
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
  geo.setAttribute("position", new THREE.Float32BufferAttribute([-0.5, 0, -0.5, 0.5, 0, -0.5, 0.5, 0, 0.5, -0.5, 0, 0.5], 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  geo.setIndex([0, 2, 1, 0, 3, 2]);
  geo.setAttribute("aCell", new THREE.InstancedBufferAttribute(cells, 2));
  geo.instanceCount = n * n;
  const uniforms = {
    uLeafCam: { value: new THREE.Vector3() },
    uLeafEye: { value: new THREE.Vector3() },
    uLeafTime: { value: 0 },
    uLeafWind: { value: new THREE.Vector3(0.8, 0.6, 0.5) },
    tHeight: { value: ground.heightTex },
    uHeightUv: { value: ground.heightUv },
    uHeightBase: { value: ground.heightBase },
    tSplatB: { value: ground.splatB },
    uGroundRect: { value: ground.rect },
  };
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, map, alphaTest: 0.25, side: THREE.DoubleSide });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        attribute vec2 aCell;
        uniform vec3 uLeafCam;
        uniform vec3 uLeafEye;
        uniform float uLeafTime;
        uniform vec3 uLeafWind;
        uniform sampler2D tHeight;
        uniform vec4 uHeightUv;
        uniform float uHeightBase;
        uniform sampler2D tSplatB;
        uniform vec4 uGroundRect;
        varying vec2 vLeafUv;
        varying vec3 vLeafTint;
        float lHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }`,
      )
      .replace(
        "#include <beginnormal_vertex>",
        `vec3 objectNormal;
        vec3 leafPos;
        {
          const float PATCH = ${PATCH.toFixed(1)};
          const float SPACING = ${SPACING.toFixed(2)};
          vec2 rel = mod(aCell - uLeafCam.xz + PATCH * 0.5, PATCH) - PATCH * 0.5;
          vec2 cellW = uLeafCam.xz + rel;
          vec2 cellId = floor(cellW / SPACING + 0.5);
          float r1 = lHash(cellId);
          float r2 = lHash(cellId + 17.13);
          float r3 = lHash(cellId + 39.71);
          float r4 = lHash(cellId + 71.37);
          vec2 at = cellW + (vec2(r1, r2) - 0.5) * SPACING * 0.9;
          // a leaf lets go under a crown, or is carried here from one upwind
          vec2 suv = (at - uGroundRect.xy) * uGroundRect.zw;
          vec2 suvUp = (at - uLeafWind.xy * 6.0 - uGroundRect.xy) * uGroundRect.zw;
          float canopy = max(texture2D(tSplatB, suv).r, texture2D(tSplatB, suvUp).r * 0.8);
          float inside = step(0.0, min(min(suv.x, suv.y), min(1.0 - suv.x, 1.0 - suv.y)));
          float there = step(r3, smoothstep(0.1, 0.45, canopy) * 0.9) * inside;
          // each on its own clock: down from the crown in eight to thirteen seconds, then the next one
          float period = mix(8.0, 13.0, r2);
          float clock = uLeafTime / period + r1 * 7.0;
          float fall = fract(clock);
          // (every fall of a cell is another leaf: another colour, another path)
          float turn = floor(clock);
          float q1 = lHash(cellId + turn * 3.7);
          float q2 = lHash(cellId + turn * 9.1 + 5.0);
          float top = mix(6.0, 13.0, r4);
          float ph = q1 * 6.28;
          float h = texture2D(tHeight, at * uHeightUv.xy + uHeightUv.zw).r + uHeightBase;
          vec2 swing = vec2(sin(uLeafTime * 1.9 + ph), cos(uLeafTime * 1.5 + ph * 1.7)) * (0.35 + 0.4 * q2);
          vec2 xz = at + uLeafWind.xy * (fall * (2.0 + 5.0 * uLeafWind.z)) + swing * smoothstep(0.0, 0.2, fall);
          float y = h + top * (1.0 - fall) + 0.05 + sin(uLeafTime * 3.8 + ph * 2.0) * 0.1 * (1.0 - fall);
          float camD = length(xz - uLeafEye.xz);
          // (larger than life, and the more so the further off: a leaf its true size is a pixel or two at the
          //  distance one is seen from, and from the tee the trees stand fifty metres and more away)
          float size = mix(0.16, 0.26, q2) * (1.0 + camD / 55.0) * there * smoothstep(0.0, 0.05, fall) * (1.0 - smoothstep(0.985, 1.0, fall)) * (1.0 - smoothstep(72.0, 88.0, camD));
          // turning over as it comes
          float a1 = uLeafTime * (2.2 + q1 * 2.0) + ph;
          float a2 = uLeafTime * (1.1 + q2 * 1.4) + ph * 2.3;
          vec3 px = vec3(cos(a2), 0.0, sin(a2));
          vec3 pz = vec3(-sin(a2) * cos(a1), sin(a1), cos(a2) * cos(a1));
          objectNormal = normalize(cross(pz, px));
          leafPos = vec3(xz.x, y, xz.y) + (px * position.x + pz * position.z) * size;
          float kind = floor(q1 * 3.0);
          vLeafUv = vec2((kind + uv.x) / 3.0, uv.y);
          // yellow, orange, red, brown
          vec3 tint = mix(vec3(0.62, 0.42, 0.04), vec3(0.56, 0.2, 0.025), smoothstep(0.25, 0.55, q2));
          tint = mix(tint, vec3(0.4, 0.055, 0.03), smoothstep(0.6, 0.8, q2));
          tint = mix(tint, vec3(0.2, 0.11, 0.04), step(0.9, q2));
          vLeafTint = tint;
        }`,
      )
      .replace("#include <begin_vertex>", "vec3 transformed = leafPos;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vLeafUv;\nvarying vec3 vLeafTint;")
      .replace("#include <map_fragment>", "vec4 sampledDiffuseColor = texture2D(map, vLeafUv);\ndiffuseColor *= vec4(vLeafTint, 1.0) * vec4(vec3(sampledDiffuseColor.g), sampledDiffuseColor.a);");
  };
  mat.customProgramCacheKey = () => "realistic-falling-leaves-v4";
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  const t0 = typeof performance !== "undefined" ? performance.now() : 0;
  mesh.onBeforeRender = () => {
    const eye = realisticView.position;
    uniforms.uLeafEye.value.copy(eye);
    uniforms.uLeafCam.value.set(eye.x + realisticView.forward.x * PATCH * 0.3, 0, eye.z + realisticView.forward.z * PATCH * 0.3);
    uniforms.uLeafTime.value = ((typeof performance !== "undefined" ? performance.now() : 0) - t0) / 1000;
    uniforms.uLeafWind.value.set(realisticView.windDir.x, realisticView.windDir.y, realisticView.wind);
  };
  const group = new THREE.Group();
  group.name = "realistic-falling-leaves";
  group.add(mesh);
  return {
    group,
    dispose(): void {
      geo.dispose();
      mat.dispose();
    },
  };
}
