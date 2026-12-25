import * as THREE from "three";
import type { RealisticBiomeProfile } from "./biomeProfiles";

// ============================================================================
// Soft forested ridges on the horizon for the Realistic renderer. Two rings of
// rolling hills wrap the playable terrain so there is never an empty gap between
// the real tree lines and the HDRI sky; the post pipeline's aerial haze pushes
// them back into the distance.
// ============================================================================

const RIDGE_FRAG_PARS = /* glsl */ `
varying vec3 vRidgeW;
uniform float uAutumn;
uniform float uBiomeMode;
uniform vec3 uColorA;
uniform vec3 uColorB;
float rHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec2 rHash2(vec2 p) {
  return vec2(rHash(p), rHash(p + 41.7));
}
// set by the crown pattern: from this fragment towards the centre of its crown (xz), 0 where crowns are too small to tell apart
vec3 ridgeBump = vec3(0.0);
float rNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(rHash(i), rHash(i + vec2(1.0, 0.0)), u.x), mix(rHash(i + vec2(0.0, 1.0)), rHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
`;

const RIDGE_FRAG = /* glsl */ `
{
  // tree crowns as a jittered cellular pattern (~6.5 m crowns), each with its own autumn colour
  vec2 p = vRidgeW.xz * 0.155 + vec2(vRidgeW.y * 0.07);
  vec2 cell = floor(p);
  vec2 f = fract(p);
  float md = 9.0;
  vec2 id = cell;
  vec2 toCentre = vec2(0.0);
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = rHash2(cell + g) * 0.8 + 0.1;
      float d = length(g + o - f);
      if (d < md) { md = d; id = cell + g; toCentre = g + o - f; }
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
  vec3 broad = mix(green, autumn, uAutumn * step(0.42, r2));
  // far hills are mostly dark conifer with stands of broadleaf: at this distance a hillside of pure
  // autumn crowns in low sun read as bare sand dunes
  vec3 crown = mix(broad, conifer, smoothstep(0.36, 0.5, stand + (r - 0.5) * 0.25));
  // (the shade between crowns is a soft seam: drawn dark and wide, with every crown a full dome, a
  //  far hillside was a wall of cobbles)
  float gap = 1.0 - smoothstep(0.3, 0.66, md) * 0.3;
  if (uBiomeMode > 0.5) {
    float band = rNoise(vRidgeW.xz * 0.018 + 2.3) * 0.6 + rNoise(vRidgeW.xz * 0.075) * 0.4;
    float elev = clamp((vRidgeW.y + 4.0) / 55.0, 0.0, 1.0);
    vec3 col = mix(uColorB, uColorA, clamp(band * 0.7 + elev * 0.45, 0.0, 1.0));
    diffuseColor.rgb = col * (0.82 + 0.28 * rNoise(vRidgeW.xz * 0.16));
  } else {
    // (kept as light and as green as the leaves themselves: the haze between lays its grey over a
    //  far hillside, and a canopy drawn as dark as it truly is came through it as bare stone)
    // (stands of lighter and darker wood a few crowns across break the even grain of the crowns)
    float standTone = 0.78 + 0.44 * rNoise(vRidgeW.xz * 0.045 + 9.0);
    diffuseColor.rgb = crown * vec3(0.92, 1.12, 0.86) * gap * standTone * (0.62 + 0.26 * rNoise(vRidgeW.xz * 0.4));
    // every crown is a dome with a sunlit and a shaded side (faded out where a crown is under two pixels)
    float crownPx = max(fwidth(p.x), fwidth(p.y));
    ridgeBump = vec3(-toCentre.x, 0.0, -toCentre.y) * (1.0 - smoothstep(0.22, 0.6, crownPx));
  }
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

export function buildRealisticHorizon(
  centerX: number,
  centerZ: number,
  baseY: number,
  innerRadius: number,
  seed: number,
  autumn: boolean,
  horizonCfg?: RealisticBiomeProfile["horizon"],
  /** Where the open sea lies, seen from the hole (direction in the xz plane, and how wide an arc): no ridges stand there. */
  sea?: { dir: number; span: number },
): RealisticHorizonHandle {
  // 0 on land, 1 out to sea (eased over a quarter of a radian at each end of the arc)
  const seaAt = (a: number): number => {
    if (!sea) return 0;
    let d = Math.abs(a - sea.dir) % (Math.PI * 2);
    if (d > Math.PI) d = Math.PI * 2 - d;
    const k = Math.min(1, Math.max(0, (sea.span * 0.5 + 0.12 - d) / 0.3));
    return k * k * (3 - 2 * k);
  };
  const group = new THREE.Group();
  group.name = "realistic-horizon";
  const mode = horizonCfg?.mode ?? "forest-ridges";
  const hScale = horizonCfg?.heightScale ?? 1.0;
  const isForest = mode === "forest-ridges";
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
  mat.envMapIntensity = mode === "lunar-craters" ? 0.35 : 0.9;
  const uAutumn = { value: autumn ? 1 : 0 };
  const uBiomeMode = { value: isForest ? 0 : 1 };
  const uColorA = { value: new THREE.Vector3(...(horizonCfg?.colorA ?? [0.05, 0.1, 0.028])) };
  const uColorB = { value: new THREE.Vector3(...(horizonCfg?.colorB ?? [0.02, 0.042, 0.019])) };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uAutumn = uAutumn;
    shader.uniforms.uBiomeMode = uBiomeMode;
    shader.uniforms.uColorA = uColorA;
    shader.uniforms.uColorB = uColorB;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vRidgeW;")
      .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvRidgeW = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\n" + RIDGE_FRAG_PARS)
      .replace("#include <map_fragment>", RIDGE_FRAG)
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
        {
          vec3 ridgeWn = inverseTransformDirection(normal, viewMatrix);
          // (a slight swell to each crown: lit full on by a morning sun, bolder domes stood in rows as scales)
          ridgeWn = normalize(ridgeWn + ridgeBump * 0.38);
          normal = normalize((viewMatrix * vec4(ridgeWn, 0.0)).xyz);
        }`,
      );
  };
  mat.customProgramCacheKey = () => "realistic-ridge-v7";
  const geos: THREE.BufferGeometry[] = [];

  const treeJitter = isForest ? 1.0 : 0.08;
  const layers: { r0: number; r1: number; hMin: number; hMax: number; freq: number; tree: number; far?: boolean }[] = [
    { r0: innerRadius * 0.96, r1: Math.min(560, innerRadius + 120), hMin: 9 * hScale, hMax: 30 * hScale, freq: 2.6, tree: 4.2 * treeJitter },
    { r0: Math.min(520, innerRadius + 70), r1: Math.min(690, innerRadius + 330), hMin: 34 * hScale, hMax: 86 * hScale, freq: 1.7, tree: 3.4 * treeJitter },
  ];
  // Behind the two wooded ridges stands a third line of hills a mile off, where a wood is no longer
  // green but the pale blue of the air in front of it. Skylines one behind the other, each paler
  // than the last, are what gives a landscape its depth: with two the land ended at the second
  // ridge. (Broad hills with a smooth skyline: no tree can be told at that distance.)
  // (Part of its colour is the air's own and does not come from the sun: lit by a golden evening
  //  sun alone the far hills stood pale beige, as dunes.)
  // (Only where the course asks for it: behind most courses stands painted far scenery of their own,
  //  and this line of hills drew a grey band across the foot of a painted castle. With no biome given, as before.)
  const farHills = horizonCfg ? horizonCfg.farHills === true : true;
  const farMat = isForest && farHills
    ? new THREE.MeshStandardMaterial({ color: new THREE.Color(0.03, 0.048, 0.072), emissive: new THREE.Color(0.04, 0.064, 0.096), roughness: 1, metalness: 0 })
    : null;
  if (farMat) layers.push({ r0: 900, r1: 1650, hMin: 90 * hScale, hMax: 210 * hScale, freq: 1.5, tree: 0, far: true });
  layers.forEach((L, li) => {
    const segs = 720;
    const rows = 12;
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
        // spurs and gullies run down the slope (none at its foot or on the skyline), so the sun models
        // a hillside instead of lighting a smooth wall
        const fold =
          (noise1(wrap * 17 * L.freq + seed * 2.1 + li * 5 + t * 1.6) - 0.5) * 1.3 + (noise1(wrap * 43 * L.freq + seed * 0.7 + li * 11 - t * 2.3) - 0.5) * 0.7;
        y += fold * blend * h * 0.2 * Math.sin(Math.PI * t);
        if (j === rows) {
          y += (noise1(wrap * 760 + li * 3) - 0.3) * L.tree + (noise1(wrap * 2300) - 0.5) * L.tree * 0.6;
          // the skyline of a wood is its tree tops: every vertex stands a tree's uneven height above the ridge
          // (every one of them, none much above its neighbours: a few tall ones alone stood as tents)
          if (isForest) y += (0.45 + 0.55 * hash1(i * 3.31 + li * 17.7 + seed)) * L.tree * 1.1;
        }
        // (toward the open sea the ridges go down under it: the sea runs out to the sky, it is not ringed by hills)
        const out = seaAt(a);
        if (out > 0) y = y + (baseY - 40 - y) * out;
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
    // The skyline row is a jagged strip standing on the ridge: its own normals point every way and
    // drew it as a dark line against the sky. It is lit as the slope just below it.
    const nrm = geo.attributes.normal as THREE.BufferAttribute;
    for (let i = 0; i <= segs; i++) {
      const below = (rows - 1) * (segs + 1) + i;
      nrm.setXYZ(rows * (segs + 1) + i, nrm.getX(below), nrm.getY(below), nrm.getZ(below));
    }
    geos.push(geo);
    const mesh = new THREE.Mesh(geo, L.far && farMat ? farMat : mat);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    group.add(mesh);
  });

  // outer horizon skirt placed strictly beyond the playable terrain so it never cuts across flat links
  const skirtGeo = new THREE.RingGeometry(innerRadius * 0.94, Math.min(700, innerRadius + 340), 96, 1);
  skirtGeo.rotateX(-Math.PI / 2);
  if (sea) {
    const sp = skirtGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < sp.count; i++) sp.setY(i, -40 * seaAt(Math.atan2(sp.getZ(i), sp.getX(i))));
    sp.needsUpdate = true;
  }
  geos.push(skirtGeo);
  const skirtMat = horizonCfg?.oceanColor
    ? new THREE.MeshStandardMaterial({
        color: new THREE.Color(horizonCfg.oceanColor[0], horizonCfg.oceanColor[1], horizonCfg.oceanColor[2]),
        roughness: 0.14,
        metalness: 0.12,
      })
    : mat;
  const skirt = new THREE.Mesh(skirtGeo, skirtMat);
  skirt.position.set(centerX, baseY - 4.2, centerZ);
  skirt.receiveShadow = false;
  group.add(skirt);

  return {
    group,
    dispose() {
      for (const g of geos) g.dispose();
      mat.dispose();
      farMat?.dispose();
      if (skirtMat !== mat) skirtMat.dispose();
    },
  };
}
