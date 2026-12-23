import * as THREE from "three";

// ============================================================================
// Soft forested ridges on the horizon for the Realistic renderer. Two rings of
// rolling hills wrap the playable terrain so there is never an empty gap between
// the real tree lines and the HDRI sky; the post pipeline's aerial haze pushes
// them back into the distance.
// ============================================================================

const RIDGE_FRAG_PARS = /* glsl */ `
varying vec3 vRidgeW;
uniform float uAutumn;
float rHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec2 rHash2(vec2 p) {
  return vec2(rHash(p), rHash(p + 41.7));
}
float rNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(rHash(i), rHash(i + vec2(1.0, 0.0)), u.x), mix(rHash(i + vec2(0.0, 1.0)), rHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
`;

const RIDGE_FRAG = /* glsl */ `
{
  // tree crowns as a jittered cellular pattern (~9 m crowns), each with its own autumn colour
  vec2 p = vRidgeW.xz * 0.115 + vec2(vRidgeW.y * 0.05);
  vec2 cell = floor(p);
  vec2 f = fract(p);
  float md = 9.0;
  vec2 id = cell;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = rHash2(cell + g) * 0.8 + 0.1;
      float d = length(g + o - f);
      if (d < md) { md = d; id = cell + g; }
    }
  }
  float r = rHash(id + 3.3);
  float r2 = rHash(id + 9.1);
  float stand = rNoise(vRidgeW.xz * 0.011 + 5.0) * 0.7 + rNoise(vRidgeW.xz * 0.03) * 0.3;
  vec3 conifer = mix(vec3(0.02, 0.042, 0.019), vec3(0.03, 0.058, 0.024), r2);
  vec3 green = mix(vec3(0.05, 0.1, 0.028), vec3(0.085, 0.13, 0.03), r2);
  vec3 a1 = vec3(0.3, 0.125, 0.02);
  vec3 a2 = vec3(0.37, 0.26, 0.034);
  vec3 a3 = vec3(0.2, 0.085, 0.022);
  vec3 a4 = vec3(0.11, 0.118, 0.03);
  vec3 autumn = r < 0.28 ? a1 : r < 0.58 ? a2 : r < 0.8 ? a3 : a4;
  vec3 broad = mix(green, autumn, uAutumn * step(0.12, r2));
  vec3 crown = mix(broad, conifer, smoothstep(0.52, 0.62, stand + (r - 0.5) * 0.25));
  float gap = 1.0 - smoothstep(0.22, 0.62, md) * 0.6;
  diffuseColor.rgb = crown * gap * (0.78 + 0.3 * rNoise(vRidgeW.xz * 0.4));
}
`;

export type RealisticHorizonHandle = { group: THREE.Group; dispose(): void };

function hash1(n: number): number {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return s - Math.floor(s);
}
function noise1(x: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  return hash1(i) * (1 - u) + hash1(i + 1) * u;
}

export function buildRealisticHorizon(centerX: number, centerZ: number, baseY: number, innerRadius: number, seed: number, autumn: boolean): RealisticHorizonHandle {
  const group = new THREE.Group();
  group.name = "realistic-horizon";
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
  mat.envMapIntensity = 0.9;
  const uAutumn = { value: autumn ? 1 : 0 };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uAutumn = uAutumn;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vRidgeW;")
      .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvRidgeW = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\n" + RIDGE_FRAG_PARS)
      .replace("#include <map_fragment>", RIDGE_FRAG);
  };
  mat.customProgramCacheKey = () => "realistic-ridge-v1";
  const geos: THREE.BufferGeometry[] = [];

  const layers = [
    { r0: innerRadius * 0.62, r1: Math.min(560, innerRadius + 120), hMin: 9, hMax: 30, freq: 2.6, tree: 3.2 },
    { r0: Math.min(520, innerRadius + 70), r1: Math.min(690, innerRadius + 330), hMin: 34, hMax: 86, freq: 1.7, tree: 2.2 },
  ];
  layers.forEach((L, li) => {
    const segs = 720;
    const rows = 6;
    const pos: number[] = [];
    const idx: number[] = [];
    for (let j = 0; j <= rows; j++) {
      const t = j / rows;
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const wrap = (i % segs) / segs;
        const n =
          noise1(wrap * 11 * L.freq + seed * 3.7 + li * 19) * 0.55 +
          noise1(wrap * 29 * L.freq + seed * 1.3 + li * 7) * 0.3 +
          noise1(wrap * 67 * L.freq + seed + li) * 0.15;
        // close the loop smoothly
        const blend = Math.min(1, Math.min(wrap, 1 - wrap) * 14);
        const h = L.hMin + (L.hMax - L.hMin) * (n * blend + 0.45 * (1 - blend));
        const r = L.r0 + (L.r1 - L.r0) * t;
        let y = baseY + h * Math.pow(Math.sin(t * Math.PI * 0.5), 0.85);
        if (j === rows) y += (noise1(wrap * 760 + li * 3) - 0.3) * L.tree + (noise1(wrap * 2300) - 0.5) * L.tree * 0.6;
        pos.push(centerX + Math.cos(a) * r, y - (j === 0 ? 4 : 0), centerZ + Math.sin(a) * r);
      }
    }
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < segs; i++) {
        const a = j * (segs + 1) + i;
        const b = a + segs + 1;
        idx.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    geos.push(geo);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    group.add(mesh);
  });

  // forest-floor skirt so nothing but woodland shows beyond the playable terrain
  const skirtGeo = new THREE.RingGeometry(innerRadius * 0.5, Math.min(700, innerRadius + 340), 96, 1);
  skirtGeo.rotateX(-Math.PI / 2);
  geos.push(skirtGeo);
  const skirt = new THREE.Mesh(skirtGeo, mat);
  skirt.position.set(centerX, baseY - 3.5, centerZ);
  skirt.receiveShadow = false;
  group.add(skirt);

  return {
    group,
    dispose() {
      for (const g of geos) g.dispose();
      mat.dispose();
    },
  };
}
