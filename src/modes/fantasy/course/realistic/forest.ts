import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { REALISTIC_ASSET_BASE } from "./assetManifest";
import { realisticView, usePcfShadowType } from "./viewState";

// ============================================================================
// Botanical forest for the Realistic renderer.
// Real photo-scanned CC0 trees (Poly Haven) decimated into three LODs per
// variant and drawn with InstancedMesh: branched trunks, thousands of leaf cards
// with alpha-to-coverage edges, baked canopy occlusion, back-lit translucency,
// trunk / branch / leaf wind and per-tree autumn colour.
// ============================================================================

export type SpeciesId = "oak" | "maple" | "birch" | "spruce" | "shrub" | "bush";

type SpeciesDef = {
  variants: number;
  /** native model height (m) of each variant */
  heights: number[];
  radius: number[];
  lodDist: [number, number];
  maxDist: number;
  /** linear luminance of the untinted leaf atlas */
  leafLum: number;
  roughness: number;
  /** mean linear colour of the scanned leaves (used to pre-mix the impostor tint) */
  leafAvg: [number, number, number];
  /** far trees are drawn as baked 8-view billboards beyond lodDist[1] */
  impostor: boolean;
  /** bake the billboards from this LOD (default 1) */
  impostorLod?: 0 | 1;
  /**
   * Opacity gained per mip level (default 0.3). Mip maps average the alpha of thin foliage away, so
   * needles and fine sprigs fall under the alpha test a few metres out and the tree goes bare;
   * this puts the lost coverage back.
   */
  alphaMip?: number;
};

const SPECIES: Record<SpeciesId, SpeciesDef> = {
  // Full-grown broadleaf: all three are the Poly Haven jacaranda_tree skeleton, dressed with the
  // leaf shapes of each species (outline drawn in the asset pipeline, filled with a scanned leaf
  // surface) and with the crown narrowed by a different amount (the maple is mirrored, the birch
  // also gets pale bark). lodDist is multiplied by
  // scale / 3.4 and these models are native size (scale ~ 1), hence the large numbers.
  oak: { variants: 1, heights: [19.47], radius: [7.97], lodDist: [85, 215], maxDist: 2000, leafLum: 0.127, roughness: 0.62, leafAvg: [0.125, 0.148, 0.021], impostor: true, impostorLod: 0 },
  maple: { variants: 1, heights: [18.3], radius: [6.8], lodDist: [85, 215], maxDist: 2000, leafLum: 0.122, roughness: 0.62, leafAvg: [0.119, 0.142, 0.019], impostor: true, impostorLod: 0 },
  birch: { variants: 1, heights: [19.47], radius: [5.54], lodDist: [85, 215], maxDist: 2000, leafLum: 0.122, roughness: 0.6, leafAvg: [0.119, 0.143, 0.019], impostor: true, impostorLod: 0 },
  spruce: { variants: 2, heights: [17, 17], radius: [3.44, 3.62], lodDist: [48, 118], maxDist: 2000, leafLum: 0.085, roughness: 0.7, leafAvg: [0.074, 0.102, 0.025], impostor: true, impostorLod: 0 },
  shrub: { variants: 3, heights: [2.34, 1.99, 1.68], radius: [0.98, 0.76, 0.75], lodDist: [20, 150], maxDist: 150, leafLum: 0.12, roughness: 0.65, leafAvg: [0.107, 0.124, 0.04], impostor: false },
  bush: { variants: 2, heights: [0.54, 0.54], radius: [0.42, 0.26], lodDist: [14, 80], maxDist: 80, leafLum: 0.09, roughness: 0.7, leafAvg: [0.108, 0.074, 0.014], impostor: false },
};

export type ForestInstance = {
  species: SpeciesId;
  variant: number;
  x: number;
  y: number;
  z: number;
  /** final scale applied to the native model (height) */
  scale: number;
  /** horizontal scale relative to `scale` (< 1 = slimmer, taller looking tree) */
  slim?: number;
  rotY: number;
  lean: number;
  /** linear leaf colour target */
  tint: THREE.Color;
  /** 0 = keep the scanned green, 1 = fully recoloured */
  tintAmount: number;
};

type LoadedPrim = { geometry: THREE.BufferGeometry; kind: "leaf" | "wood"; map: THREE.Texture | null; normalMap: THREE.Texture | null };
type LoadedSpecies = { lods: LoadedPrim[][][] }; // [variant][lod][prim]

const speciesCache = new Map<SpeciesId, Promise<LoadedSpecies>>();

function loadSpecies(id: SpeciesId): Promise<LoadedSpecies> {
  let p = speciesCache.get(id);
  if (p) return p;
  p = new Promise<LoadedSpecies>((resolve, reject) => {
    new GLTFLoader().load(
      `${REALISTIC_ASSET_BASE}models/${id}.glb`,
      (gltf) => {
        const def = SPECIES[id];
        const lods: LoadedPrim[][][] = [];
        for (let v = 0; v < def.variants; v++) {
          lods[v] = [];
          for (let l = 0; l < 3; l++) {
            const node = gltf.scene.getObjectByName(`${id}_${v}_LOD${l}`);
            const prims: LoadedPrim[] = [];
            node?.traverse((o) => {
              const mesh = o as THREE.Mesh;
              if (!mesh.isMesh) return;
              const mat = mesh.material as THREE.MeshStandardMaterial;
              const geometry = mesh.geometry;
              const bake = geometry.getAttribute("color");
              if (bake) {
                geometry.setAttribute("aBake", bake);
                geometry.deleteAttribute("color");
              }
              const map = mat.map ?? null;
              if (map) {
                map.anisotropy = 4;
                map.userData.shared = true;
              }
              if (mat.normalMap) mat.normalMap.userData.shared = true;
              prims.push({ geometry, kind: mat.name === "leaf" ? "leaf" : "wood", map, normalMap: mat.normalMap ?? null });
            });
            lods[v][l] = prims;
          }
        }
        resolve({ lods });
      },
      undefined,
      reject,
    );
  });
  speciesCache.set(id, p);
  return p;
}

const WIND_VERT_PARS = /* glsl */ `
attribute vec4 aBake;
uniform float uTime;
uniform vec3 uWind; // xz direction, strength
uniform vec2 uTreeSize; // height, radius (native units)
varying float vBakeAo;
varying float vLeafRand;
`;

const WIND_VERT = /* glsl */ `
#include <begin_vertex>
vBakeAo = aBake.r;
vLeafRand = aBake.g;
{
  #ifdef USE_INSTANCING
    vec3 ip = instanceMatrix[3].xyz;
    vec3 windLocal = normalize(vec3(uWind.x, 0.0, uWind.y) * mat3(instanceMatrix));
  #else
    vec3 ip = vec3(0.0);
    vec3 windLocal = vec3(uWind.x, 0.0, uWind.y);
  #endif
  float phase = ip.x * 0.13 + ip.z * 0.17;
  float hN = clamp(transformed.y / uTreeSize.x, 0.0, 1.2);
  float gust = sin(uTime * 0.8 + phase) * 0.6 + sin(uTime * 1.9 + phase * 1.7) * 0.28 + 0.35;
  float bend = hN * hN * 0.022 * uTreeSize.x * uWind.z;
  transformed.xz += windLocal.xz * gust * bend;
  float rad = length(transformed.xz) / uTreeSize.y;
  transformed.y += sin(uTime * 1.5 + phase + rad * 4.0 + transformed.y) * 0.007 * uTreeSize.x * rad * uWind.z;
  float fl = aBake.b;
  float fphase = aBake.g * 6.2831 + phase;
  transformed += objectNormal * (sin(uTime * 5.2 + fphase + transformed.y * 3.0) * 0.0045 * uTreeSize.x * fl * uWind.z);
  transformed.xz += windLocal.xz * (sin(uTime * 3.3 + fphase) * 0.004 * uTreeSize.x * fl * uWind.z);
}
`;

// A leaf card is one flat quad, but the leaves on it all face slightly different ways - that is what
// gives real foliage its sparkle of lit and dull leaves. Tilt the normal (and nudge the brightness)
// with leaf-sized noise across the card; it fades out before the cells shrink below a pixel.
const LEAF_FACET_PARS = /* glsl */ `
vec3 leafFacet = vec3(0.0);
float leafHash(vec2 p) {
  p = fract(p * vec2(0.3183099, 0.3678794));
  p += dot(p, p.yx + 19.19);
  return fract((p.x + p.y) * p.x * 7.0);
}
vec3 leafFacetAt() {
  #ifdef USE_MAP
    vec2 lp = vMapUv * 46.0;
    float cellsPerPixel = max(fwidth(lp.x), fwidth(lp.y));
    float fade = 1.0 - smoothstep(0.4, 1.2, cellsPerPixel);
    if (fade <= 0.0) return vec3(0.0);
    vec2 i = floor(lp);
    vec2 f = fract(lp);
    f = f * f * (3.0 - 2.0 * f);
    float a = mix(mix(leafHash(i), leafHash(i + vec2(1.0, 0.0)), f.x), mix(leafHash(i + vec2(0.0, 1.0)), leafHash(i + vec2(1.0, 1.0)), f.x), f.y);
    vec2 j = i + 37.0;
    float b = mix(mix(leafHash(j), leafHash(j + vec2(1.0, 0.0)), f.x), mix(leafHash(j + vec2(0.0, 1.0)), leafHash(j + vec2(1.0, 1.0)), f.x), f.y);
    return vec3((vec2(a, b) - 0.5) * 2.0 * fade, fade);
  #else
    return vec3(0.0);
  #endif
}
`;

type SharedUniforms = { uTime: { value: number }; uWind: { value: THREE.Vector3 } };

function makeLeafMaterial(def: SpeciesDef, map: THREE.Texture | null, shared: SharedUniforms, size: THREE.Vector2): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    map: map ?? undefined,
    alphaTest: 0.36,
    alphaToCoverage: true,
    side: THREE.DoubleSide,
    roughness: def.roughness,
    metalness: 0,
  });
  mat.envMapIntensity = 0.9;
  const leafLum = { value: def.leafLum };
  const alphaMip = { value: def.alphaMip ?? 0.3 };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uAlphaMip = alphaMip;
    shader.uniforms.uTime = shared.uTime;
    shader.uniforms.uWind = shared.uWind;
    shader.uniforms.uTreeSize = { value: size };
    shader.uniforms.uLeafLum = leafLum;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\n" + WIND_VERT_PARS + "varying float vTintAmount;\n#ifdef USE_INSTANCING\nattribute float aTintAmount;\n#endif")
      .replace("#include <begin_vertex>", WIND_VERT + "\n#ifdef USE_INSTANCING\nvTintAmount = aTintAmount;\n#else\nvTintAmount = 0.0;\n#endif");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nuniform float uLeafLum;\nuniform float uAlphaMip;\nvarying float vBakeAo;\nvarying float vLeafRand;\nvarying float vTintAmount;",
      )
      .replace("#include <uv_pars_fragment>", "#include <uv_pars_fragment>\n" + LEAF_FACET_PARS)
      .replace(
        "#include <color_fragment>",
        /* glsl */ `
        {
          float leafL = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
          leafFacet = leafFacetAt();
          #ifdef USE_COLOR
            vec3 tintTarget = vColor.rgb;
          #else
            vec3 tintTarget = vec3(0.1, 0.16, 0.04);
          #endif
          // each leaf drifts a little in hue so crowns are mottled, not painted
          vec3 hueJit = mix(vec3(0.82, 0.94, 0.8), vec3(1.2, 1.04, 0.86), vLeafRand);
          vec3 tinted = tintTarget * hueJit * clamp(leafL / uLeafLum, 0.25, 2.6);
          diffuseColor.rgb = mix(diffuseColor.rgb, tinted, vTintAmount);
          diffuseColor.rgb *= mix(0.5, 1.0, vBakeAo) * (1.0 + leafFacet.x * 0.28);
          // keep coverage of thin foliage in the distance (mip maps eat alpha)
          diffuseColor.a *= 1.0 + smoothstep(25.0, 240.0, length(vViewPosition)) * 1.4;
          #ifdef USE_MAP
          {
            vec2 mapPx = vec2(textureSize(map, 0));
            vec2 mdx = dFdx(vMapUv) * mapPx;
            vec2 mdy = dFdy(vMapUv) * mapPx;
            diffuseColor.a *= 1.0 + max(0.0, 0.5 * log2(max(dot(mdx, mdx), dot(mdy, mdy)))) * uAlphaMip;
          }
          #endif
        }
        `,
      )
      .replace(
        "#include <normal_fragment_begin>",
        "#include <normal_fragment_begin>\n#ifdef DOUBLE_SIDED\nnormal *= faceDirection;\n#endif\nnormal = normalize(normal + vec3(leafFacet.xy, 0.0) * 0.9);",
      )
      .replace(
        "#include <lights_fragment_end>",
        /* glsl */ `
        #include <lights_fragment_end>
        {
          float aoI = mix(0.22, 1.0, vBakeAo * vBakeAo);
          reflectedLight.indirectDiffuse *= aoI;
          reflectedLight.indirectSpecular *= aoI;
          #if NUM_DIR_LIGHTS > 0
            vec3 sunL = directionalLights[0].direction;
            float back = saturate(dot(-normal, sunL));
            float toward = saturate(dot(-normalize(vViewPosition), sunL));
            vec3 transCol = diffuseColor.rgb * vec3(1.25, 1.12, 0.55);
            reflectedLight.directDiffuse += transCol * directionalLights[0].color * (back * (0.22 + 0.5 * toward * toward) * vBakeAo * vBakeAo * RECIPROCAL_PI);
          #endif
        }
        `,
      );
  };
  mat.customProgramCacheKey = () => "realistic-leaf-v3";
  return mat;
}

function makeWoodMaterial(prim: LoadedPrim, shared: SharedUniforms, size: THREE.Vector2): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    map: prim.map ?? undefined,
    normalMap: prim.normalMap ?? undefined,
    roughness: 0.92,
    metalness: 0,
  });
  mat.envMapIntensity = 0.8;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = shared.uTime;
    shader.uniforms.uWind = shared.uWind;
    shader.uniforms.uTreeSize = { value: size };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\n" + WIND_VERT_PARS)
      .replace("#include <begin_vertex>", WIND_VERT);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vBakeAo;\nvarying float vLeafRand;")
      .replace("#include <color_fragment>", "diffuseColor.rgb *= mix(0.75, 1.0, vBakeAo) * 1.25;")
      .replace(
        "#include <lights_fragment_end>",
        "#include <lights_fragment_end>\nreflectedLight.indirectDiffuse *= mix(0.7, 1.0, vBakeAo);\nreflectedLight.indirectSpecular *= mix(0.4, 1.0, vBakeAo);",
      );
  };
  mat.customProgramCacheKey = () => "realistic-wood-v1" + (prim.normalMap ? "n" : "");
  return mat;
}

// ---------------------------------------------------------------------------
// Far trees: 8-view impostors baked once per species variant from the LOD1 mesh.
// One alpha-tested quad per tree instead of thousands of overlapping leaf cards
// (alpha-tested overdraw is what tile-based GPUs such as Apple Silicon pay most for).
// The quad faces whichever camera renders it, so the shadow cascades and the
// water mirror get a correct silhouette for free.
// ---------------------------------------------------------------------------
const IMPOSTOR_VIEWS = 8;
const IMPOSTOR_TILE = 384;

type ImpostorBake = { texture: THREE.Texture; normalTexture: THREE.Texture; halfWidth: number; height: number; yOffset: number; target: THREE.WebGLRenderTarget };
const impostorCache = new WeakMap<THREE.WebGLRenderer, Map<string, ImpostorBake>>();

function bakeImpostor(renderer: THREE.WebGLRenderer, id: SpeciesId, variant: number, prims: LoadedPrim[], def: SpeciesDef): ImpostorBake {
  let perRenderer = impostorCache.get(renderer);
  if (!perRenderer) {
    perRenderer = new Map();
    impostorCache.set(renderer, perRenderer);
  }
  const key = `${id}:${variant}`;
  const cached = perRenderer.get(key);
  if (cached) return cached;

  const box = new THREE.Box3();
  for (const p of prims) {
    p.geometry.computeBoundingBox();
    if (p.geometry.boundingBox) box.union(p.geometry.boundingBox);
  }
  const halfWidth = Math.max(Math.abs(box.min.x), Math.abs(box.max.x), Math.abs(box.min.z), Math.abs(box.max.z)) * 1.06;
  const yOffset = box.min.y - 0.02 * (box.max.y - box.min.y);
  const height = (box.max.y - box.min.y) * 1.05;

  const bakeScene = new THREE.Scene();
  const mats: THREE.ShaderMaterial[] = [];
  for (const p of prims) {
    const leaf = p.kind === "leaf";
    const mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: p.map }, uLeafLum: { value: def.leafLum } },
      vertexShader: /* glsl */ `
        attribute vec4 aBake;
        varying vec2 vUv2;
        varying float vAo;
        void main() {
          vUv2 = uv;
          vAo = aBake.r;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: leaf
        ? /* glsl */ `
        uniform sampler2D map;
        uniform float uLeafLum;
        varying vec2 vUv2;
        varying float vAo;
        void main() {
          // sharper mip: at one tree per tile the default mip has already averaged thin needles away
          vec4 t = texture2D(map, vUv2, -2.5);
          if (t.a < 0.3) discard;
          float l = dot(t.rgb, vec3(0.3, 0.59, 0.11)) / uLeafLum;
          gl_FragColor = vec4(clamp(l * 0.5, 0.0, 1.0), 0.0, vAo, 1.0);
        }`
        : /* glsl */ `
        uniform sampler2D map;
        varying vec2 vUv2;
        varying float vAo;
        void main() {
          vec3 c = texture2D(map, vUv2).rgb;
          gl_FragColor = vec4(0.0, clamp(dot(c, vec3(0.3, 0.59, 0.11)) * 2.5, 0.0, 1.0), vAo, 1.0);
        }`,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    mats.push(mat);
    bakeScene.add(new THREE.Mesh(p.geometry, mat));
  }
  const target = new THREE.WebGLRenderTarget(IMPOSTOR_TILE * IMPOSTOR_VIEWS, IMPOSTOR_TILE, { samples: 4, depthBuffer: true });
  target.texture.generateMipmaps = true;
  target.texture.minFilter = THREE.LinearMipmapLinearFilter;
  target.texture.magFilter = THREE.LinearFilter;
  target.texture.colorSpace = THREE.NoColorSpace;
  target.texture.userData.shared = true;
  const cam = new THREE.OrthographicCamera(-halfWidth, halfWidth, yOffset + height, yOffset, 0.1, halfWidth * 6);
  const prevTarget = renderer.getRenderTarget();
  const prevAutoClear = renderer.autoClear;
  const prevColor = new THREE.Color();
  renderer.getClearColor(prevColor);
  const prevAlpha = renderer.getClearAlpha();
  const prevShadowAuto = renderer.shadowMap.autoUpdate;
  usePcfShadowType(renderer);
  renderer.shadowMap.autoUpdate = false;
  renderer.setRenderTarget(target);
  renderer.setClearColor(0x000000, 0);
  renderer.autoClear = false;
  target.viewport.set(0, 0, IMPOSTOR_TILE * IMPOSTOR_VIEWS, IMPOSTOR_TILE);
  target.scissorTest = false;
  renderer.setRenderTarget(target);
  renderer.clear();
  for (let k = 0; k < IMPOSTOR_VIEWS; k++) {
    const a = (k / IMPOSTOR_VIEWS) * Math.PI * 2;
    cam.position.set(Math.sin(a) * halfWidth * 3, 0, Math.cos(a) * halfWidth * 3);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld();
    target.viewport.set(k * IMPOSTOR_TILE, 0, IMPOSTOR_TILE, IMPOSTOR_TILE);
    renderer.setRenderTarget(target);
    renderer.render(bakeScene, cam);
  }
  target.viewport.set(0, 0, IMPOSTOR_TILE * IMPOSTOR_VIEWS, IMPOSTOR_TILE);

  // Second atlas: the shape of the crown as normals (in each view's right / up / towards-camera
  // frame), taken from where every leaf sits around the trunk. The sun then models the tiers and
  // clumps of the far trees instead of lighting a flat card.
  const normalTarget = new THREE.WebGLRenderTarget(IMPOSTOR_TILE * IMPOSTOR_VIEWS, IMPOSTOR_TILE, { samples: 4, depthBuffer: true });
  normalTarget.texture.generateMipmaps = true;
  normalTarget.texture.minFilter = THREE.LinearMipmapLinearFilter;
  normalTarget.texture.magFilter = THREE.LinearFilter;
  normalTarget.texture.colorSpace = THREE.NoColorSpace;
  normalTarget.texture.userData.shared = true;
  const nShared = {
    uRight: { value: new THREE.Vector3() },
    uFwd: { value: new THREE.Vector3() },
    uYMid: { value: yOffset + height * 0.45 },
    uH: { value: height },
  };
  const nMats: THREE.ShaderMaterial[] = [];
  bakeScene.children.forEach((child, i) => {
    const p = prims[i];
    const mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: p.map }, uLeaf: { value: p.kind === "leaf" ? 1 : 0 }, ...nShared },
      vertexShader: /* glsl */ `
        varying vec2 vUv2;
        varying vec3 vP;
        varying vec3 vN;
        void main() {
          vUv2 = uv;
          vP = position;
          vN = normal;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D map;
        uniform float uLeaf;
        uniform vec3 uRight;
        uniform vec3 uFwd;
        uniform float uYMid;
        uniform float uH;
        varying vec2 vUv2;
        varying vec3 vP;
        varying vec3 vN;
        void main() {
          if (uLeaf > 0.5 && texture2D(map, vUv2, -2.5).a < 0.3) discard;
          // the overall crown shape, broken up by the facing of each leaf clump so the sun picks out
          // the billows of the crown instead of shading one smooth ball
          vec3 n = normalize(vec3(vP.x, 0.0, vP.z) / (uH * 0.3) + vec3(0.0, 0.35 + 1.4 * (vP.y - uYMid) / uH, 0.0));
          n = normalize(n + normalize(vN) * 0.85);
          gl_FragColor = vec4(vec3(dot(n, uRight), n.y, dot(n, uFwd)) * 0.5 + 0.5, 1.0);
        }`,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    nMats.push(mat);
    (child as THREE.Mesh).material = mat;
  });
  renderer.setRenderTarget(normalTarget);
  renderer.clear();
  for (let k = 0; k < IMPOSTOR_VIEWS; k++) {
    const a = (k / IMPOSTOR_VIEWS) * Math.PI * 2;
    cam.position.set(Math.sin(a) * halfWidth * 3, 0, Math.cos(a) * halfWidth * 3);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld();
    nShared.uRight.value.set(Math.cos(a), 0, -Math.sin(a));
    nShared.uFwd.value.set(Math.sin(a), 0, Math.cos(a));
    normalTarget.viewport.set(k * IMPOSTOR_TILE, 0, IMPOSTOR_TILE, IMPOSTOR_TILE);
    renderer.setRenderTarget(normalTarget);
    renderer.render(bakeScene, cam);
  }
  normalTarget.viewport.set(0, 0, IMPOSTOR_TILE * IMPOSTOR_VIEWS, IMPOSTOR_TILE);
  for (const m of nMats) m.dispose();
  renderer.setRenderTarget(prevTarget);
  renderer.setClearColor(prevColor, prevAlpha);
  renderer.autoClear = prevAutoClear;
  renderer.shadowMap.autoUpdate = prevShadowAuto;
  for (const m of mats) m.dispose();
  const bake: ImpostorBake = { texture: target.texture, normalTexture: normalTarget.texture, halfWidth, height, yOffset, target };
  perRenderer.set(key, bake);
  return bake;
}

const IMPOSTOR_VERT_PARS = /* glsl */ `
attribute float aYaw;
uniform vec3 uImp; // half width, height, y offset (native units)
varying vec3 vImpRight;
varying vec3 vImpToCam;
`;
const IMPOSTOR_PROJECT = /* glsl */ `
  vec3 impC = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  float impSx = length(instanceMatrix[0].xyz);
  float impSy = length(instanceMatrix[1].xyz);
  vec2 impTo = normalize(cameraPosition.xz - impC.xz + vec2(1e-5));
  vec3 impRight = vec3(impTo.y, 0.0, -impTo.x);
  vec3 impWorld = impC + impRight * (position.x * 2.0 * uImp.x * impSx) + vec3(0.0, 1.0, 0.0) * ((position.y * uImp.y + uImp.z) * impSy);
  vImpRight = impRight;
  vImpToCam = vec3(impTo.x, 0.0, impTo.y);
  float impA = atan(impTo.x, impTo.y) - aYaw;
  float impK = mod(floor(impA / 0.78539816 + 0.5), 8.0);
  #ifdef USE_MAP
    vMapUv = vec2((impK + position.x + 0.5) / 8.0, position.y);
  #endif
  vec4 mvPosition = viewMatrix * vec4(impWorld, 1.0);
  gl_Position = projectionMatrix * mvPosition;
`;

function makeImpostorMaterials(bake: ImpostorBake): { color: THREE.MeshStandardMaterial; depth: THREE.MeshDepthMaterial } {
  const uImp = { value: new THREE.Vector3(bake.halfWidth, bake.height, bake.yOffset) };
  const color = new THREE.MeshStandardMaterial({ map: bake.texture, alphaTest: 0.38, alphaToCoverage: true, roughness: 0.75, metalness: 0, side: THREE.DoubleSide });
  color.envMapIntensity = 0.9;
  color.onBeforeCompile = (shader) => {
    shader.uniforms.uImp = uImp;
    shader.uniforms.tImpNormal = { value: bake.normalTexture };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\n" + IMPOSTOR_VERT_PARS)
      .replace("#include <project_vertex>", IMPOSTOR_PROJECT)
      .replace("#include <worldpos_vertex>", "vec4 worldPosition = vec4(impWorld, 1.0);");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform sampler2D tImpNormal;\nvarying vec3 vImpRight;\nvarying vec3 vImpToCam;")
      .replace(
        "#include <map_fragment>",
        /* glsl */ `
        vec4 impTex = texture2D(map, vMapUv);
        diffuseColor.a = impTex.a * (1.0 + smoothstep(120.0, 420.0, length(vViewPosition)) * 0.8);
        #ifdef USE_COLOR
          vec3 impTint = vColor.rgb;
        #else
          vec3 impTint = vec3(0.1, 0.15, 0.04);
        #endif
        // un-premultiply the coverage-weighted bake
        vec3 impRaw = impTex.rgb / max(impTex.a, 0.05);
        vec3 impAlb = impTint * (impRaw.r * 2.0) + vec3(0.5, 0.43, 0.36) * (impRaw.g * 0.5);
        float impAo = impRaw.b;
        // the flat card cannot shadow itself like the real crown does: fold that into the albedo
        diffuseColor.rgb = impAlb * mix(0.28, 0.8, impAo * impAo);
        `,
      )
      .replace("#include <color_fragment>", "")
      .replace(
        "#include <normal_fragment_begin>",
        /* glsl */ `
        #include <normal_fragment_begin>
        {
          // crown shape baked per view (right / up / towards the camera)
          vec4 impN4 = texture2D(tImpNormal, vMapUv);
          vec3 impL = impN4.rgb / max(impN4.a, 0.05) * 2.0 - 1.0;
          vec3 nW = normalize(vImpRight * impL.x + vec3(0.0, 1.0, 0.0) * impL.y + vImpToCam * (impL.z + 0.3));
          normal = normalize((viewMatrix * vec4(nW, 0.0)).xyz);
        }
        `,
      )
      .replace(
        "#include <lights_fragment_end>",
        "#include <lights_fragment_end>\nreflectedLight.indirectDiffuse *= mix(0.25, 1.0, impAo * impAo);\nreflectedLight.indirectSpecular *= mix(0.25, 1.0, impAo * impAo);",
      );
  };
  color.customProgramCacheKey = () => "realistic-impostor-v2";
  const depth = new THREE.MeshDepthMaterial({ map: bake.texture, alphaTest: 0.38 });
  depth.onBeforeCompile = (shader) => {
    shader.uniforms.uImp = uImp;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\n" + IMPOSTOR_VERT_PARS)
      .replace("#include <project_vertex>", IMPOSTOR_PROJECT);
  };
  depth.customProgramCacheKey = () => "realistic-impostor-depth-v1";
  return { color, depth };
}

let impostorQuad: THREE.BufferGeometry | null = null;
function getImpostorQuad(): THREE.BufferGeometry {
  if (impostorQuad) return impostorQuad;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  impostorQuad = g;
  return g;
}

type LodMesh = { mesh: THREE.InstancedMesh; isLeaf: boolean; tintAmount: THREE.InstancedBufferAttribute | null; yaw: THREE.InstancedBufferAttribute | null };
type VariantGroup = {
  species: SpeciesId;
  instances: ForestInstance[];
  matrices: THREE.Matrix4[];
  lods: LodMesh[][]; // [lod][prim]; lods[2] holds the impostor billboard once baked
  impostorSource?: { prims: LoadedPrim[]; variant: number } | null;
};

export type RealisticForestHandle = {
  group: THREE.Group;
  update(t: number): void;
  dispose(): void;
};

export function buildRealisticForest(instances: ForestInstance[]): RealisticForestHandle {
  const group = new THREE.Group();
  group.name = "realistic-forest";
  const shared: SharedUniforms = { uTime: { value: 0 }, uWind: { value: new THREE.Vector3(0.8, 0.6, 0.5) } };
  const groups: VariantGroup[] = [];
  const ownedMaterials: THREE.Material[] = [];
  let disposed = false;
  let lastLodPos = new THREE.Vector3(1e9, 1e9, 1e9);
  let forceLod = true;
  let lastLodScale = realisticView.lodScale;

  const bySpecies = new Map<SpeciesId, ForestInstance[]>();
  for (const inst of instances) {
    let list = bySpecies.get(inst.species);
    if (!list) {
      list = [];
      bySpecies.set(inst.species, list);
    }
    list.push(inst);
  }

  const dummy = new THREE.Object3D();
  if (typeof document !== "undefined") {
    for (const [species, list] of bySpecies) {
      const def = SPECIES[species];
      void loadSpecies(species)
        .then((loaded) => {
          if (disposed) return;
          for (let v = 0; v < def.variants; v++) {
            const mine = list.filter((i) => i.variant % def.variants === v);
            if (!mine.length) continue;
            const size = new THREE.Vector2(def.heights[v], def.radius[v]);
            const matrices = mine.map((inst) => {
              dummy.position.set(inst.x, inst.y, inst.z);
              dummy.rotation.set(inst.lean * Math.cos(inst.rotY * 3.1), inst.rotY, inst.lean * Math.sin(inst.rotY * 2.3));
              const sxz = inst.scale * (inst.slim ?? 1);
              dummy.scale.set(sxz, inst.scale, sxz);
              dummy.updateMatrix();
              return dummy.matrix.clone();
            });
            const vg: VariantGroup = { species, instances: mine, matrices, lods: [] };
            for (let l = 0; l < 2; l++) {
              const prims = loaded.lods[v][l] ?? [];
              vg.lods[l] = prims.map((prim) => {
                const isLeaf = prim.kind === "leaf";
                const material = isLeaf ? makeLeafMaterial(def, prim.map, shared, size) : makeWoodMaterial(prim, shared, size);
                ownedMaterials.push(material);
                // every LOD mesh gets its own geometry wrapper so per-instance attributes don't collide
                const geometry = prim.geometry.clone();
                const mesh = new THREE.InstancedMesh(geometry, material, mine.length);
                mesh.name = `${species}_${v}_LOD${l}_${prim.kind}`;
                mesh.count = 0;
                mesh.frustumCulled = false;
                mesh.castShadow = true;
                mesh.receiveShadow = true;
                let tintAmount: THREE.InstancedBufferAttribute | null = null;
                if (isLeaf) {
                  tintAmount = new THREE.InstancedBufferAttribute(new Float32Array(mine.length), 1);
                  tintAmount.setUsage(THREE.DynamicDrawUsage);
                  geometry.setAttribute("aTintAmount", tintAmount);
                  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(mine.length * 3), 3);
                  mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
                }
                mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
                group.add(mesh);
                return { mesh, isLeaf, tintAmount, yaw: null };
              });
            }
            vg.lods[2] = [];
            vg.impostorSource = def.impostor ? { prims: loaded.lods[v][def.impostorLod ?? 1] ?? [], variant: v } : null;
            groups.push(vg);
          }
          forceLod = true;
        })
        .catch(() => undefined);
    }
  }

  const counts = [0, 0, 0];
  const ensureImpostor = (vg: VariantGroup): void => {
    const src = vg.impostorSource;
    const renderer = realisticView.renderer;
    if (!src || !renderer || vg.lods[2].length > 0 || !src.prims.length) return;
    const bake = bakeImpostor(renderer, vg.species, src.variant, src.prims, SPECIES[vg.species]);
    const mats = makeImpostorMaterials(bake);
    ownedMaterials.push(mats.color, mats.depth);
    const geometry = getImpostorQuad().clone();
    const mesh = new THREE.InstancedMesh(geometry, mats.color, vg.instances.length);
    mesh.name = `${vg.species}_${src.variant}_impostor`;
    mesh.customDepthMaterial = mats.depth;
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(vg.instances.length * 3), 3);
    const yaw = new THREE.InstancedBufferAttribute(new Float32Array(vg.instances.length), 1);
    geometry.setAttribute("aYaw", yaw);
    group.add(mesh);
    vg.lods[2] = [{ mesh, isLeaf: true, tintAmount: null, yaw }];
  };
  const assignLods = (cam: THREE.Vector3): void => {
    for (const vg of groups) {
      const def = SPECIES[vg.species];
      ensureImpostor(vg);
      counts[0] = counts[1] = counts[2] = 0;
      for (let i = 0; i < vg.instances.length; i++) {
        const inst = vg.instances[i];
        const d = Math.hypot(inst.x - cam.x, inst.z - cam.z, inst.y - cam.y);
        if (d > def.maxDist) continue;
        const sizeBias = (inst.scale / 3.4) * realisticView.lodScale;
        const lod = d < def.lodDist[0] * sizeBias ? 0 : d < def.lodDist[1] * sizeBias ? 1 : 2;
        const slot = counts[lod]++;
        for (const lm of vg.lods[lod]) {
          lm.mesh.setMatrixAt(slot, vg.matrices[i]);
          if (lm.yaw && lm.mesh.instanceColor) {
            const a = inst.tintAmount;
            lm.mesh.instanceColor.setXYZ(slot, def.leafAvg[0] * (1 - a) + inst.tint.r * a, def.leafAvg[1] * (1 - a) + inst.tint.g * a, def.leafAvg[2] * (1 - a) + inst.tint.b * a);
            lm.yaw.setX(slot, inst.rotY);
          } else if (lm.isLeaf && lm.mesh.instanceColor && lm.tintAmount) {
            lm.mesh.instanceColor.setXYZ(slot, inst.tint.r, inst.tint.g, inst.tint.b);
            lm.tintAmount.setX(slot, inst.tintAmount);
          }
        }
      }
      for (let l = 0; l < 3; l++) {
        for (const lm of vg.lods[l]) {
          lm.mesh.count = counts[l];
          lm.mesh.visible = counts[l] > 0;
          lm.mesh.instanceMatrix.needsUpdate = true;
          if (lm.mesh.instanceColor) lm.mesh.instanceColor.needsUpdate = true;
          if (lm.tintAmount) lm.tintAmount.needsUpdate = true;
          if (lm.yaw) lm.yaw.needsUpdate = true;
        }
      }
    }
  };

  return {
    group,
    update(t: number) {
      shared.uTime.value = t;
      shared.uWind.value.set(realisticView.windDir.x, realisticView.windDir.y, realisticView.wind);
      const cam = realisticView.position;
      if (forceLod || cam.distanceToSquared(lastLodPos) > 4 || lastLodScale !== realisticView.lodScale) {
        lastLodScale = realisticView.lodScale;
        lastLodPos.copy(cam);
        assignLods(cam);
        // keep retrying until the far-tree impostors could be baked (needs the renderer)
        forceLod = groups.some((vg) => vg.impostorSource && vg.lods[2].length === 0);
      }
    },
    dispose() {
      disposed = true;
      for (const vg of groups) for (const lod of vg.lods) for (const lm of lod) {
        lm.mesh.geometry.dispose();
        lm.mesh.dispose();
      }
      for (const m of ownedMaterials) m.dispose();
      lastLodPos = new THREE.Vector3(1e9, 1e9, 1e9);
    },
  };
}

export function speciesNativeHeight(species: SpeciesId, variant: number): number {
  const def = SPECIES[species];
  return def.heights[variant % def.variants];
}
export function speciesVariantCount(species: SpeciesId): number {
  return SPECIES[species].variants;
}
