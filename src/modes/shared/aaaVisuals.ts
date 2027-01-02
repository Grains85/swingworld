import * as THREE from "three";
import type { AaaPostConfig } from "../../core/postPipeline";
import {
  buildFaluBarn,
  buildNordicSpruce,
  buildOrganicDeciduousTree,
  buildPennantGarland,
  buildSunlitHills,
  buildWildflowerMeadow,
  buildWoodFenceRun,
  createEquestrianHorizon,
  type EquestrianHorizonVariant,
} from "../pony/ponyScenery";
import {
  getSoftGlowTexture,
} from "./proceduralTextures";

export type AaaPreset =
  | "stadium-day"
  | "stadium-twilight"
  | "indoor-arena"
  | "bowling-neon"
  | "countryside-golden"
  | "night-train"
  | "cyber-field"
  | "blocks-fantasy"
  | "desert-sun"
  | "dart-lounge";

type PresetConfig = {
  exposure: number;
  envIntensity: number;
  skyUrl: string;
  applyBackground: boolean;
  bgBlurriness: number;
  bgIntensity: number;
  zenith: number;
  horizon: number;
  ground: number;
  post: AaaPostConfig;
  panels: { pos: [number, number, number]; scale: [number, number, number]; color: number; intensity: number }[];
};

const PRESETS: Record<AaaPreset, PresetConfig> = {
  "stadium-day": {
    exposure: 1.10,
    envIntensity: 0.95,
    skyUrl: "/assets/skies/sky-stadium-day.webp",
    applyBackground: true,
    bgBlurriness: 0.015,
    bgIntensity: 1.02,
    zenith: 0x2682e8,
    horizon: 0xb8e2ff,
    ground: 0x2c6e32,
    post: {
      bloomStrength: 0.22,
      bloomRadius: 0.42,
      bloomThreshold: 1.18,
      vignetteStrength: 0.14,
      contrast: 1.09,
      saturation: 1.19,
      warmHighlights: 0.28,
      coolShadows: 0.16,
    },
    panels: [
      { pos: [14, 18, 12], scale: [6, 6, 1], color: 0xfff5dd, intensity: 4.5 },
      { pos: [-16, 14, -12], scale: [10, 4, 1], color: 0xdff2ff, intensity: 2.2 },
      { pos: [16, 14, -14], scale: [10, 4, 1], color: 0xfff2dc, intensity: 2.4 },
    ],
  },
  "stadium-twilight": {
    exposure: 1.06,
    envIntensity: 1.05,
    skyUrl: "/assets/skies/sky-winter-arena.webp",
    applyBackground: true,
    bgBlurriness: 0.018,
    bgIntensity: 1.0,
    zenith: 0x162f60,
    horizon: 0x89b7e8,
    ground: 0x7da4c4,
    post: {
      bloomStrength: 0.3,
      bloomRadius: 0.46,
      bloomThreshold: 1.14,
      vignetteStrength: 0.17,
      contrast: 1.10,
      saturation: 1.18,
      warmHighlights: 0.24,
      coolShadows: 0.3,
    },
    panels: [
      { pos: [-16, 14, -10], scale: [7, 4, 1], color: 0xfff6e0, intensity: 5.5 },
      { pos: [16, 14, -10], scale: [7, 4, 1], color: 0xfff6e0, intensity: 5.5 },
      { pos: [0, 18, 14], scale: [12, 5, 1], color: 0xaad8ff, intensity: 2.4 },
      { pos: [0, 6, -20], scale: [18, 4, 1], color: 0xffb888, intensity: 1.8 },
    ],
  },
  "indoor-arena": {
    exposure: 1.06,
    envIntensity: 1.15,
    skyUrl: "/assets/skies/sky-winter-arena.webp",
    applyBackground: false,
    bgBlurriness: 0.04,
    bgIntensity: 0.85,
    zenith: 0x16233b,
    horizon: 0x3b5882,
    ground: 0x9ec8e8,
    post: {
      bloomStrength: 0.3,
      bloomRadius: 0.44,
      bloomThreshold: 1.12,
      vignetteStrength: 0.18,
      contrast: 1.10,
      saturation: 1.18,
      warmHighlights: 0.18,
      coolShadows: 0.26,
    },
    panels: [
      { pos: [0, 14, -6], scale: [14, 3, 2], color: 0xedf8ff, intensity: 5.2 },
      { pos: [0, 14, 8], scale: [14, 3, 2], color: 0xe6f4ff, intensity: 4.4 },
      { pos: [-14, 9, -6], scale: [3, 4, 14], color: 0x7cc8ff, intensity: 2.2 },
      { pos: [14, 9, -6], scale: [3, 4, 14], color: 0x7cc8ff, intensity: 2.2 },
    ],
  },
  "dart-lounge": {
    exposure: 1.18,
    envIntensity: 1.18,
    skyUrl: "/assets/skies/sky-bowling-lounge.webp",
    applyBackground: false,
    bgBlurriness: 0.08,
    bgIntensity: 0.72,
    zenith: 0x281910,
    horizon: 0x4d311e,
    ground: 0x2b1b11,
    post: {
      bloomStrength: 0.14,
      bloomRadius: 0.36,
      bloomThreshold: 1.48,
      vignetteStrength: 0.22,
      contrast: 1.11,
      saturation: 1.20,
      warmHighlights: 0.22,
      coolShadows: 0.12,
    },
    panels: [
      { pos: [0, 10, 4], scale: [8, 2, 5], color: 0xfff0d6, intensity: 1.8 },
      { pos: [-10, 6, 2], scale: [3, 4, 10], color: 0xffc67a, intensity: 1.4 },
      { pos: [10, 6, 2], scale: [3, 4, 10], color: 0xffc67a, intensity: 1.4 },
      { pos: [0, 4, -8], scale: [10, 4, 2], color: 0xffe4b8, intensity: 0.9 },
    ],
  },
  "bowling-neon": {
    exposure: 1.15,
    envIntensity: 1.38,
    skyUrl: "/assets/skies/sky-bowling-lounge.webp",
    applyBackground: false,
    bgBlurriness: 0.05,
    bgIntensity: 0.75,
    zenith: 0x120d2a,
    horizon: 0x2c1b54,
    ground: 0x3a2518,
    post: {
      bloomStrength: 0.38,
      bloomRadius: 0.48,
      bloomThreshold: 1.08,
      vignetteStrength: 0.22,
      contrast: 1.11,
      saturation: 1.22,
      warmHighlights: 0.3,
      coolShadows: 0.24,
    },
    panels: [
      { pos: [-10, 8, -8], scale: [2, 3, 18], color: 0x35e8ff, intensity: 4.8 },
      { pos: [10, 8, -8], scale: [2, 3, 18], color: 0xff49c8, intensity: 4.8 },
      { pos: [0, 12, -10], scale: [10, 2, 14], color: 0xfff0d4, intensity: 3.4 },
      { pos: [0, 6, -18], scale: [12, 4, 2], color: 0xffd166, intensity: 3.0 },
    ],
  },
  "countryside-golden": {
    exposure: 1.11,
    envIntensity: 0.92,
    skyUrl: "/assets/skies/sky-countryside-golden.webp",
    applyBackground: true,
    bgBlurriness: 0.015,
    bgIntensity: 1.0,
    zenith: 0x3b8ce2,
    horizon: 0xffdfa8,
    ground: 0x55843a,
    post: {
      bloomStrength: 0.24,
      bloomRadius: 0.44,
      bloomThreshold: 1.16,
      vignetteStrength: 0.14,
      contrast: 1.09,
      saturation: 1.20,
      warmHighlights: 0.34,
      coolShadows: 0.15,
    },
    panels: [
      { pos: [-18, 12, -16], scale: [7, 7, 1], color: 0xffe4ad, intensity: 4.6 },
      { pos: [16, 15, 10], scale: [12, 5, 1], color: 0xd9ecff, intensity: 2.0 },
    ],
  },
  "blocks-fantasy": {
    exposure: 1.05,
    envIntensity: 1.02,
    skyUrl: "/assets/skies/sky-blocks-fantasy.webp",
    applyBackground: true,
    bgBlurriness: 0.015,
    bgIntensity: 1.02,
    zenith: 0x2674d8,
    horizon: 0xd4eaff,
    ground: 0x456b38,
    post: {
      bloomStrength: 0.28,
      bloomRadius: 0.45,
      bloomThreshold: 1.14,
      vignetteStrength: 0.15,
      contrast: 1.10,
      saturation: 1.20,
      warmHighlights: 0.3,
      coolShadows: 0.18,
    },
    panels: [
      { pos: [-18, 16, -14], scale: [8, 8, 1], color: 0xffe8b5, intensity: 4.8 },
      { pos: [16, 14, 12], scale: [12, 5, 1], color: 0xd8eeff, intensity: 2.2 },
    ],
  },
  "desert-sun": {
    exposure: 1.03,
    envIntensity: 0.95,
    skyUrl: "/assets/skies/sky-desert-sun.webp",
    applyBackground: true,
    bgBlurriness: 0.015,
    bgIntensity: 1.0,
    zenith: 0x3b86d6,
    horizon: 0xf4dca8,
    ground: 0xc29e65,
    post: {
      bloomStrength: 0.22,
      bloomRadius: 0.4,
      bloomThreshold: 0.93,
      vignetteStrength: 0.14,
      contrast: 1.10,
      saturation: 1.18,
      warmHighlights: 0.34,
      coolShadows: 0.16,
    },
    panels: [
      { pos: [16, 18, -10], scale: [7, 7, 1], color: 0xfff0cc, intensity: 4.8 },
      { pos: [-16, 12, 12], scale: [12, 4, 1], color: 0xffe6ba, intensity: 2.2 },
    ],
  },
  "night-train": {
    exposure: 1.1,
    envIntensity: 1.0,
    skyUrl: "/assets/skies/sky-scifi-twilight.webp",
    applyBackground: true,
    bgBlurriness: 0.015,
    bgIntensity: 0.95,
    zenith: 0x0b1734,
    horizon: 0x2a5485,
    ground: 0x162438,
    post: {
      bloomStrength: 0.36,
      bloomRadius: 0.48,
      bloomThreshold: 1.08,
      vignetteStrength: 0.22,
      contrast: 1.11,
      saturation: 1.20,
      warmHighlights: 0.26,
      coolShadows: 0.32,
    },
    panels: [
      { pos: [-14, 16, 10], scale: [6, 6, 1], color: 0xcce8ff, intensity: 4.6 },
      { pos: [16, 10, -14], scale: [8, 4, 1], color: 0xffc688, intensity: 2.8 },
      { pos: [0, 6, 16], scale: [10, 3, 1], color: 0x4ef2ff, intensity: 2.2 },
    ],
  },
  "cyber-field": {
    exposure: 1.1,
    envIntensity: 1.08,
    skyUrl: "/assets/skies/sky-scifi-twilight.webp",
    applyBackground: true,
    bgBlurriness: 0.015,
    bgIntensity: 0.95,
    zenith: 0x0d1433,
    horizon: 0x243f78,
    ground: 0x182542,
    post: {
      bloomStrength: 0.38,
      bloomRadius: 0.5,
      bloomThreshold: 1.08,
      vignetteStrength: 0.22,
      contrast: 1.11,
      saturation: 1.22,
      warmHighlights: 0.24,
      coolShadows: 0.32,
    },
    panels: [
      { pos: [0, 14, -14], scale: [12, 5, 2], color: 0x3ef0ff, intensity: 4.6 },
      { pos: [-16, 12, 6], scale: [6, 5, 8], color: 0xff55cc, intensity: 3.0 },
      { pos: [16, 12, 6], scale: [6, 5, 8], color: 0x80b8ff, intensity: 3.0 },
    ],
  },
};

type LoadedSkyEnv = {
  skyTex: THREE.Texture;
  envTex: THREE.Texture;
};

const envCache = new WeakMap<THREE.WebGLRenderer, Map<AaaPreset, THREE.Texture>>();
const skyEnvCache = new WeakMap<THREE.WebGLRenderer, Map<string, LoadedSkyEnv | "loading" | "failed">>();

function buildProceduralEnv(renderer: THREE.WebGLRenderer, preset: AaaPreset): THREE.Texture | null {
  try {
    if (typeof renderer.getContext !== "function") return null;
    const gl = renderer.getContext();
    if (!gl) return null;
  } catch {
    return null;
  }
  let map = envCache.get(renderer);
  if (!map) {
    map = new Map();
    envCache.set(renderer, map);
  }
  const cached = map.get(preset);
  if (cached) return cached;

  const cfg = PRESETS[preset];
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(cfg.horizon);

  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: {
      uTop: { value: new THREE.Color(cfg.zenith) },
      uHor: { value: new THREE.Color(cfg.horizon) },
      uBot: { value: new THREE.Color(cfg.ground) },
    },
    vertexShader: "varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
    fragmentShader: "uniform vec3 uTop,uHor,uBot; varying vec3 vP; void main(){ float h = vP.y; vec3 c = mix(uHor,uTop,smoothstep(0.0,0.65,h)); c = mix(uBot,c,smoothstep(-0.35,0.05,h)); gl_FragColor = vec4(c,1.0); }",
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(30, 16, 12), domeMat);
  envScene.add(dome);

  const panelGeo = new THREE.BoxGeometry(1, 1, 1);
  const mats: THREE.Material[] = [domeMat];
  for (const p of cfg.panels) {
    const m = new THREE.MeshBasicMaterial({
      color: new THREE.Color(p.color).multiplyScalar(p.intensity),
    });
    mats.push(m);
    const mesh = new THREE.Mesh(panelGeo, m);
    mesh.position.set(p.pos[0], p.pos[1], p.pos[2]);
    mesh.scale.set(p.scale[0], p.scale[1], p.scale[2]);
    mesh.lookAt(0, 0, 0);
    envScene.add(mesh);
  }

  const rt = pmrem.fromScene(envScene, 0.04);
  const envTex = rt.texture;
  envTex.userData.shared = true;
  map.set(preset, envTex);

  dome.geometry.dispose();
  panelGeo.dispose();
  for (const m of mats) m.dispose();
  pmrem.dispose();
  return envTex;
}

function getOrLoadSkyEnv(renderer: THREE.WebGLRenderer, skyUrl: string): LoadedSkyEnv | null {
  if (typeof window === "undefined" || typeof Image === "undefined") return null;
  try {
    if (typeof renderer.getContext !== "function" || !renderer.getContext()) return null;
  } catch {
    return null;
  }
  let map = skyEnvCache.get(renderer);
  if (!map) {
    map = new Map();
    skyEnvCache.set(renderer, map);
  }
  const existing = map.get(skyUrl);
  if (existing && existing !== "loading" && existing !== "failed") return existing;
  if (existing === "loading" || existing === "failed") return null;

  map.set(skyUrl, "loading");
  const loader = new THREE.TextureLoader();
  loader.load(
    skyUrl,
    (tex) => {
      try {
        tex.mapping = THREE.EquirectangularReflectionMapping;
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.userData.shared = true;
        const pmrem = new THREE.PMREMGenerator(renderer);
        pmrem.compileEquirectangularShader();
        const rt = pmrem.fromEquirectangular(tex);
        const envTex = rt.texture;
        envTex.userData.shared = true;
        pmrem.dispose();
        map!.set(skyUrl, { skyTex: tex, envTex });
      } catch {
        map!.set(skyUrl, "failed");
      }
    },
    undefined,
    () => {
      map!.set(skyUrl, "failed");
    },
  );
  return null;
}

function applyLoadedSkyToScene(scene: THREE.Scene, preset: AaaPreset, loaded: LoadedSkyEnv): void {
  const cfg = PRESETS[preset];
  scene.environment = loaded.envTex;
  if ("environmentIntensity" in scene) {
    (scene as THREE.Scene & { environmentIntensity: number }).environmentIntensity = cfg.envIntensity;
  }
  if (cfg.applyBackground) {
    scene.background = loaded.skyTex;
    if ("backgroundBlurriness" in scene) {
      (scene as THREE.Scene & { backgroundBlurriness: number }).backgroundBlurriness = cfg.bgBlurriness;
    }
    if ("backgroundIntensity" in scene) {
      (scene as THREE.Scene & { backgroundIntensity: number }).backgroundIntensity = cfg.bgIntensity;
    }
    for (const child of scene.children) {
      if (child.userData?.proceduralSkyDome) {
        child.visible = false;
      }
    }
  }
  scene.userData.__aaaSkyApplied = preset;
}

/** Apply the shared grade without loading a second sky for scenes
 * which provide their own day/night lighting and background. */
export function configureAaaGrade(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  preset: AaaPreset,
): void {
  const cfg = PRESETS[preset];
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = cfg.exposure;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  if (renderer.shadowMap) {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap; // (three r188 has no soft PCF: asking for it only logs a warning and gives this)
  }
  scene.userData.__aaaPost = cfg.post;
}

export function configureAaaScene(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  preset: AaaPreset,
): void {
  configureAaaGrade(renderer, scene, preset);
  const cfg = PRESETS[preset];
  const loaded = getOrLoadSkyEnv(renderer, cfg.skyUrl);
  if (loaded) {
    applyLoadedSkyToScene(scene, preset, loaded);
    return;
  }

  const env = buildProceduralEnv(renderer, preset);
  if (env) {
    scene.environment = env;
    if ("environmentIntensity" in scene) {
      (scene as THREE.Scene & { environmentIntensity: number }).environmentIntensity = cfg.envIntensity;
    }
  }
}

/** Filmic, natural photographic color grading for Realistic golf mode (zero neon / zero over-bloom). */
export const REALISTIC_GOLF_POST_CONFIG: AaaPostConfig = {
  bloomStrength: 0.08,
  bloomRadius: 0.32,
  bloomThreshold: 1.28,
  vignetteStrength: 0.12,
  contrast: 1.08,
  saturation: 1.03,
  warmHighlights: 0.15,
  coolShadows: 0.24,
};

export type AaaSceneHandle = {
  ensure: (renderer: THREE.WebGLRenderer | null | undefined) => void;
  dispose: () => void;
};

export function createAaaSceneHandle(scene: THREE.Scene, preset: AaaPreset): AaaSceneHandle {
  let configuredRenderer: THREE.WebGLRenderer | null = null;
  return {
    ensure(renderer) {
      if (!renderer) return;
      if (configuredRenderer === renderer && scene.environment) {
        const cfg = PRESETS[preset];
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = cfg.exposure;
        scene.userData.__aaaPost = cfg.post;
        if (scene.userData.__aaaSkyApplied !== preset) {
          const loaded = getOrLoadSkyEnv(renderer, cfg.skyUrl);
          if (loaded) applyLoadedSkyToScene(scene, preset, loaded);
        }
        return;
      }
      configuredRenderer = renderer;
      configureAaaScene(renderer, scene, preset);
    },
    dispose() {
      scene.environment = null;
      configuredRenderer = null;
    },
  };
}

/** Camera micro-shake helper for crisp impact feel. */
export class CameraShake {
  private trauma = 0;
  private clock = 0;
  readonly offset = new THREE.Vector3();

  kick(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  update(dt: number): THREE.Vector3 {
    this.clock += dt * 36;
    if (this.trauma <= 0.001) {
      this.trauma = 0;
      this.offset.set(0, 0, 0);
      return this.offset;
    }
    const amp = this.trauma * this.trauma * 0.22;
    this.offset.set(
      Math.sin(this.clock * 1.13) * amp,
      Math.cos(this.clock * 1.71) * amp * 0.75,
      Math.sin(this.clock * 0.87) * amp * 0.4,
    );
    this.trauma = Math.max(0, this.trauma - dt * 2.4);
    return this.offset;
  }
}

/** True 3D goal net rig (back + top + sides) with realistic ripple physics on impact. */
export class GoalNetRig {
  readonly group = new THREE.Group();
  private readonly backGeo: THREE.PlaneGeometry;
  private readonly baseZ: Float32Array;
  private ripple = 0;
  private impactX = 0;
  private impactY = 0;
  private clock = 0;

  constructor(width: number, height: number, depth: number, color = 0xf4f8ff) {
    const mat = new THREE.MeshStandardMaterial({
      color,
      emissive: 0x384860,
      emissiveIntensity: 0.22,
      roughness: 0.6,
      wireframe: true,
      transparent: true,
      opacity: 0.78,
    });
    const segX = Math.max(12, Math.round(width * 3));
    const segY = Math.max(6, Math.round(height * 3.5));
    const segD = Math.max(4, Math.round(depth * 3));

    this.backGeo = new THREE.PlaneGeometry(width, height, segX, segY);
    const pos = this.backGeo.attributes.position as THREE.BufferAttribute;
    this.baseZ = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      // Natural sag curve toward back
      const ny = (pos.getY(i) + height * 0.5) / height;
      const zOff = -Math.sin(ny * Math.PI) * 0.14;
      pos.setZ(i, zOff);
      this.baseZ[i] = zOff;
    }
    const back = new THREE.Mesh(this.backGeo, mat);
    back.position.set(0, height * 0.5, -depth);
    this.group.add(back);

    const top = new THREE.Mesh(new THREE.PlaneGeometry(width, depth, segX, segD), mat);
    top.rotation.x = -Math.PI / 2;
    top.position.set(0, height, -depth * 0.5);
    this.group.add(top);

    for (const s of [-1, 1]) {
      const side = new THREE.Mesh(new THREE.PlaneGeometry(depth, height, segD, segY), mat);
      side.rotation.y = s * (Math.PI / 2);
      side.position.set(s * width * 0.5, height * 0.5, -depth * 0.5);
      this.group.add(side);
    }

    // Stanchion support rods at back corners
    const rodMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.65, roughness: 0.3 });
    for (const s of [-1, 1]) {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, height * 1.02, 8), rodMat);
      rod.position.set(s * width * 0.5, height * 0.5, -depth);
      this.group.add(rod);
    }
  }

  triggerImpact(localX = 0, localY = 0, strength = 1): void {
    this.ripple = Math.max(this.ripple, strength);
    this.impactX = localX;
    this.impactY = localY;
  }

  update(dt: number): void {
    if (this.ripple <= 0.002) return;
    this.clock += dt;
    this.ripple = Math.max(0, this.ripple - dt * 1.25);
    const pos = this.backGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const dist = Math.hypot(x - this.impactX, y - this.impactY);
      const wave = Math.sin(dist * 3.8 - this.clock * 18) * Math.exp(-dist * 0.45);
      const billow = -Math.exp(-dist * 0.35) * 0.55;
      pos.setZ(i, this.baseZ[i] + (billow + wave * 0.28) * this.ripple);
    }
    pos.needsUpdate = true;
  }
}

type PooledParticle = {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  vel: THREE.Vector3;
  gravity: number;
  drag: number;
  life: number;
  maxLife: number;
  scaleStart: number;
  scaleEnd: number;
};

type Shockwave = {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
  maxRadius: number;
};

/** Pooled AAA impact & celebration particle system (turf divots, ice spray, sparks, confetti, steam, shockwaves). */
export class AaaFxSystem {
  readonly group = new THREE.Group();
  private readonly particles: PooledParticle[] = [];
  private readonly shockwaves: Shockwave[] = [];
  private readonly unitGeo = new THREE.IcosahedronGeometry(0.08, 0);
  private readonly ringGeo = new THREE.RingGeometry(0.75, 1.0, 28);
  private cursor = 0;

  constructor(maxParticles = 140) {
    for (let i = 0; i < maxParticles; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 1 });
      const mesh = new THREE.Mesh(this.unitGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.particles.push({
        mesh,
        mat,
        vel: new THREE.Vector3(),
        gravity: -9.8,
        drag: 0.96,
        life: 0,
        maxLife: 1,
        scaleStart: 1,
        scaleEnd: 0.1,
      });
    }
  }

  private alloc(): PooledParticle {
    const p = this.particles[this.cursor];
    this.cursor = (this.cursor + 1) % this.particles.length;
    return p;
  }

  burstTurfDivots(pos: THREE.Vector3, count = 16): void {
    const palette = [0x3ca844, 0x2a7a30, 0x5d432c, 0x6ec956];
    for (let i = 0; i < count; i++) {
      const p = this.alloc();
      p.mesh.position.copy(pos).add(new THREE.Vector3((Math.random() - 0.5) * 0.25, 0.05, (Math.random() - 0.5) * 0.25));
      const a = Math.random() * Math.PI * 2;
      const spd = 1.4 + Math.random() * 3.8;
      p.vel.set(Math.cos(a) * spd, 2.2 + Math.random() * 3.2, Math.sin(a) * spd);
      p.gravity = -11.5;
      p.drag = 0.96;
      p.maxLife = 0.45 + Math.random() * 0.35;
      p.life = p.maxLife;
      p.scaleStart = 0.65 + Math.random() * 0.7;
      p.scaleEnd = 0.15;
      p.mat.color.setHex(palette[i % palette.length]);
      p.mat.opacity = 1;
      p.mesh.visible = true;
    }
  }

  burstIceSpray(pos: THREE.Vector3, dirX = 0, dirZ = -1, count = 18): void {
    const palette = [0xffffff, 0xd8f4ff, 0xa8e2ff, 0xeefaff];
    for (let i = 0; i < count; i++) {
      const p = this.alloc();
      p.mesh.position.copy(pos).add(new THREE.Vector3((Math.random() - 0.5) * 0.2, 0.08, (Math.random() - 0.5) * 0.2));
      p.vel.set(
        dirX * (1 + Math.random() * 2.5) + (Math.random() - 0.5) * 3.6,
        1.4 + Math.random() * 2.8,
        dirZ * (1 + Math.random() * 2.5) + (Math.random() - 0.5) * 3.2,
      );
      p.gravity = -8.5;
      p.drag = 0.95;
      p.maxLife = 0.35 + Math.random() * 0.35;
      p.life = p.maxLife;
      p.scaleStart = 0.6 + Math.random() * 0.65;
      p.scaleEnd = 0.08;
      p.mat.color.setHex(palette[i % palette.length]);
      p.mat.opacity = 0.92;
      p.mesh.visible = true;
    }
  }

  burstSparks(pos: THREE.Vector3, color = 0xffe066, count = 20): void {
    const c = new THREE.Color(color);
    for (let i = 0; i < count; i++) {
      const p = this.alloc();
      p.mesh.position.copy(pos);
      const a = Math.random() * Math.PI * 2;
      const spd = 2.4 + Math.random() * 5.6;
      p.vel.set(Math.cos(a) * spd, 1.8 + Math.random() * 4.4, Math.sin(a) * spd);
      p.gravity = -9.8;
      p.drag = 0.94;
      p.maxLife = 0.32 + Math.random() * 0.34;
      p.life = p.maxLife;
      p.scaleStart = 0.55 + Math.random() * 0.6;
      p.scaleEnd = 0.06;
      p.mat.color.copy(c).lerp(new THREE.Color(0xffffff), Math.random() * 0.45);
      p.mat.opacity = 1;
      p.mesh.visible = true;
    }
  }

  burstConfetti(pos: THREE.Vector3, count = 36): void {
    const palette = [0xffe04a, 0xff4f9a, 0x38e8ff, 0x52ff7a, 0xff7a2f, 0xffffff];
    for (let i = 0; i < count; i++) {
      const p = this.alloc();
      p.mesh.position.copy(pos).add(new THREE.Vector3((Math.random() - 0.5) * 1.4, Math.random() * 0.8, (Math.random() - 0.5) * 0.8));
      const a = Math.random() * Math.PI * 2;
      const spd = 1.8 + Math.random() * 4.8;
      p.vel.set(Math.cos(a) * spd, 3.6 + Math.random() * 4.5, Math.sin(a) * spd);
      p.gravity = -5.2;
      p.drag = 0.97;
      p.maxLife = 1.1 + Math.random() * 0.85;
      p.life = p.maxLife;
      p.scaleStart = 0.85 + Math.random() * 0.55;
      p.scaleEnd = 0.3;
      p.mat.color.setHex(palette[i % palette.length]);
      p.mat.opacity = 1;
      p.mesh.visible = true;
    }
  }

  hoofDust(x: number, z: number, side: number): void {
    // Reuse the particle pool. Never allocate geometry during a stride.
    for (let i = 0; i < 4; i++) {
      const p = this.alloc();
      p.mesh.position.set(x + side * (.18 + .035 * i), .09, z + .59 + .09 * i);
      p.vel.set(side * (.55 + .22 * i), 1.65 + .23 * i, 1.45 + .6 * i);
      p.gravity = -4.4;
      p.drag = .965;
      p.life = p.maxLife = .29 + .045 * i;
      p.scaleStart = .44;
      p.scaleEnd = 2.7;
      p.mat.color.setHex(i % 2 ? 0xf6ce88 : 0xc98b47);
      p.mat.opacity = .7;
      p.mesh.visible = true;
    }
  }

  emitSteam(pos: THREE.Vector3, color = 0xe8f2ff, count = 3): void {
    for (let i = 0; i < count; i++) {
      const p = this.alloc();
      p.mesh.position.copy(pos).add(new THREE.Vector3((Math.random() - 0.5) * 0.3, 0, (Math.random() - 0.5) * 0.3));
      p.vel.set((Math.random() - 0.5) * 0.8, 1.5 + Math.random() * 1.4, (Math.random() - 0.5) * 0.8);
      p.gravity = 0.45;
      p.drag = 0.98;
      p.maxLife = 0.9 + Math.random() * 0.7;
      p.life = p.maxLife;
      p.scaleStart = 1.1;
      p.scaleEnd = 3.6;
      p.mat.color.setHex(color);
      p.mat.opacity = 0.55;
      p.mesh.visible = true;
    }
  }

  spawnShockwave(pos: THREE.Vector3, color = 0xffe066, maxRadius = 2.6, vertical = false): void {
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.ringGeo, mat);
    mesh.position.copy(pos);
    if (!vertical) mesh.rotation.x = -Math.PI / 2;
    mesh.scale.setScalar(0.15);
    this.group.add(mesh);
    this.shockwaves.push({ mesh, mat, life: 0.55, maxLife: 0.55, maxRadius });
  }

  update(dt: number): void {
    for (const p of this.particles) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.mesh.visible = false;
        continue;
      }
      p.vel.y += p.gravity * dt;
      p.vel.multiplyScalar(Math.pow(p.drag, dt * 60));
      p.mesh.position.addScaledVector(p.vel, dt);
      if (p.mesh.position.y < 0.04 && p.gravity < 0) {
        p.mesh.position.y = 0.04;
        p.vel.y *= -0.35;
        p.vel.x *= 0.7;
        p.vel.z *= 0.7;
      }
      p.mesh.rotation.x += dt * 5.2;
      p.mesh.rotation.y += dt * 4.1;
      const t = 1 - p.life / p.maxLife;
      const s = p.scaleStart + (p.scaleEnd - p.scaleStart) * t;
      p.mesh.scale.setScalar(s);
      p.mat.opacity = Math.max(0, (1 - t) * (p.gravity > 0 ? 0.55 : 0.95));
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.life -= dt;
      if (sw.life <= 0) {
        this.group.remove(sw.mesh);
        sw.mat.dispose();
        this.shockwaves.splice(i, 1);
        continue;
      }
      const t = 1 - sw.life / sw.maxLife;
      const ease = 1 - Math.pow(1 - t, 3);
      sw.mesh.scale.setScalar(0.15 + sw.maxRadius * ease);
      sw.mat.opacity = (1 - t) * 0.85;
    }
  }

  dispose(): void {
    this.unitGeo.dispose();
    this.ringGeo.dispose();
    for (const p of this.particles) p.mat.dispose();
    for (const sw of this.shockwaves) sw.mat.dispose();
  }
}

export type StadiumHandle = {
  group: THREE.Group;
  update: (dt: number, cheer?: number) => void;
};

/** Builds a photorealistic curved 3D stadium / arena surround (zero Lego crowd pegs, zero primitive slabs). */
export function buildStadiumEnclosure(opts: {
  variant: "football" | "bandy" | "hockey";
  halfWidth: number;
  backZ: number;
  frontZ: number;
  indoor?: boolean;
  crowdRows?: number;
}): StadiumHandle {
  const group = new THREE.Group();
  const { variant, halfWidth, backZ } = opts;
  const glowTex = getSoftGlowTexture();

  const backdropUrl = variant === "football"
    ? "/assets/arenas/stadium-football-backdrop.webp"
    : variant === "hockey"
      ? "/assets/arenas/arena-hockey-backdrop.webp"
      : "/assets/arenas/stadium-bandy-backdrop.webp";

  let backdropTex: THREE.Texture | null = null;
  if (typeof window !== "undefined" && typeof Image !== "undefined") {
    const loader = new THREE.TextureLoader();
    backdropTex = loader.load(backdropUrl);
    backdropTex.colorSpace = THREE.SRGBColorSpace;
    backdropTex.anisotropy = 16;
    backdropTex.wrapS = THREE.ClampToEdgeWrapping;
    backdropTex.wrapT = THREE.ClampToEdgeWrapping;
    backdropTex.repeat.set(-1, 1);
    backdropTex.offset.x = 1;
    backdropTex.userData.shared = true;
  }

  // Curved panoramic stadium/arena bowl carefully calibrated per sport so aspect ratio stays natural & crisp
  const radius = variant === "hockey" ? 36 : variant === "football" ? 54 : 56;
  const height = variant === "hockey" ? 18.5 : variant === "football" ? 26 : 29;
  const centerZ = variant === "hockey" ? 2 : variant === "football" ? 2 : 4;
  const bottomY = variant === "hockey" ? -0.4 : -0.6;
  const thetaLength = variant === "hockey" ? 1.62 : variant === "football" ? 1.28 : 1.44;
  const thetaStart = Math.PI - thetaLength / 2;

  const bowlGeo = new THREE.CylinderGeometry(radius, radius, height, 64, 1, true, thetaStart, thetaLength);
  const bowlMat = new THREE.MeshBasicMaterial({
    color: backdropTex ? 0xffffff : (variant === "hockey" ? 0x101c30 : 0x1f3554),
    ...(backdropTex ? { map: backdropTex } : {}),
    side: THREE.BackSide,
    fog: false,
    toneMapped: true,
  });
  const bowl = new THREE.Mesh(bowlGeo, bowlMat);
  bowl.position.set(0, bottomY + height / 2, centerZ);
  group.add(bowl);

  // Sleek real 3D pitch/rink perimeter architectural barrier (zero cartoon text boards!)
  if (variant === "football") {
    const wallW = Math.max(60, halfWidth * 3.6);
    const ledMat = new THREE.MeshStandardMaterial({ color: 0x0f223d, roughness: 0.32, metalness: 0.42 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.3, metalness: 0.6 });
    const glowLineMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.72 });
    const backRail = new THREE.Mesh(new THREE.BoxGeometry(wallW, 0.82, 0.32), ledMat);
    backRail.position.set(0, 0.41, backZ + 1.2);
    backRail.receiveShadow = true;
    const topCap = new THREE.Mesh(new THREE.BoxGeometry(wallW, 0.07, 0.36), trimMat);
    topCap.position.set(0, 0.84, backZ + 1.2);
    const accentMid = new THREE.Mesh(new THREE.BoxGeometry(wallW, 0.045, 0.34), glowLineMat);
    accentMid.position.set(0, 0.64, backZ + 1.2);
    const baseSkirt = new THREE.Mesh(new THREE.BoxGeometry(wallW, 0.14, 0.36), new THREE.MeshStandardMaterial({ color: 0x08101c, roughness: 0.7 }));
    baseSkirt.position.set(0, 0.07, backZ + 1.2);
    group.add(backRail, topCap, accentMid, baseSkirt);
    // Subtle vertical LED panel dividers
    for (let x = -24; x <= 24; x += 4) {
      const seam = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.84, 0.35), trimMat);
      seam.position.set(x, 0.42, backZ + 1.2);
      group.add(seam);
    }
  } else if (variant === "hockey") {
    // Crisp 3D back dasher boards + yellow kickplate + red top rail + reflective plexiglass + stanchions
    const boardW = halfWidth * 2 + 0.4;
    const bz = backZ + 1.0;
    const boardMat = new THREE.MeshStandardMaterial({ color: 0xf4f7fb, roughness: 0.38, metalness: 0.06 });
    const kickMat = new THREE.MeshStandardMaterial({ color: 0xf5c82e, roughness: 0.45 });
    const railMat = new THREE.MeshStandardMaterial({ color: 0xd62b2b, roughness: 0.36 });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xd6f0ff,
      roughness: 0.06,
      metalness: 0.1,
      transparent: true,
      opacity: 0.18,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
    });
    const stanchionMat = new THREE.MeshStandardMaterial({ color: 0x263244, roughness: 0.35, metalness: 0.7 });

    const backBoard = new THREE.Mesh(new THREE.BoxGeometry(boardW, 1.15, 0.32), boardMat);
    backBoard.position.set(0, 0.575, bz);
    backBoard.receiveShadow = true;
    const backKick = new THREE.Mesh(new THREE.BoxGeometry(boardW, 0.22, 0.35), kickMat);
    backKick.position.set(0, 0.11, bz);
    const backRail = new THREE.Mesh(new THREE.BoxGeometry(boardW + 0.1, 0.08, 0.38), railMat);
    backRail.position.set(0, 1.18, bz);
    const backGlass = new THREE.Mesh(new THREE.BoxGeometry(boardW, 1.85, 0.06), glassMat);
    backGlass.position.set(0, 2.14, bz);
    group.add(backBoard, backKick, backRail, backGlass);

    // Subtle vertical plexiglass seam posts
    const postCount = 6;
    for (let i = 0; i <= postCount; i++) {
      const px = -halfWidth + (i / postCount) * halfWidth * 2;
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.055, 1.88, 0.075), stanchionMat);
      post.position.set(px, 2.14, bz);
      group.add(post);
    }
  } else {
    // Bandy: crisp low white wooden rink curb + soft snowbank drift behind goal
    const boardW = halfWidth * 2 + 1.0;
    const bz = backZ + 1.0;
    const curbMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.48 });
    const topCapMat = new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.5 });
    const backCurb = new THREE.Mesh(new THREE.BoxGeometry(boardW, 0.48, 0.26), curbMat);
    backCurb.position.set(0, 0.24, bz);
    const topCap = new THREE.Mesh(new THREE.BoxGeometry(boardW, 0.06, 0.28), topCapMat);
    topCap.position.set(0, 0.50, bz);
    group.add(backCurb, topCap);
  }

  // Subtle atmospheric stadium floodlight glow halos that pulse gently on goals
  const glowSprites: THREE.Sprite[] = [];
  if (glowTex) {
    const glowColor = variant === "hockey" ? 0xdff4ff : 0xfff3d1;
    const lightPositions: [number, number, number][] = variant === "hockey"
      ? [[-14, 15.5, -24], [-5, 16.5, -28], [5, 16.5, -28], [14, 15.5, -24]]
      : variant === "football"
        ? [[-22, 19.5, -42], [-8, 19.0, -45], [8, 19.0, -45], [22, 19.5, -42]]
        : [[-16, 17.5, -42], [16, 17.5, -42]];
    for (const [lx, ly, lz] of lightPositions) {
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: glowTex,
          color: glowColor,
          transparent: true,
          opacity: 0.34,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      sp.position.set(lx, ly, lz);
      sp.scale.set(variant === "hockey" ? 7 : 10, variant === "hockey" ? 7 : 10, 1);
      group.add(sp);
      glowSprites.push(sp);
    }
  }

  let clock = 0;
  return {
    group,
    update(dt: number, cheer = 0) {
      clock += dt;
      const pulse = cheer > 0 ? 0.18 * Math.abs(Math.sin(clock * 11)) : 0;
      for (const sp of glowSprites) {
        (sp.material as THREE.SpriteMaterial).opacity = 0.32 + pulse;
      }
    },
  };
}

export type CountrysideHandle = {
  group: THREE.Group;
  update: (dt: number) => void;
};

/** Golden-hour Scandinavian countryside backdrop: layered atmospheric hills, organic oaks/birches/spruces, Falu-red barn, & golden pollen motes. */
export function buildCountrysideBackdrop(opts: {
  radius?: number;
  sunPos?: [number, number, number];
  includeBarn?: boolean;
  includeHills?: boolean;
  horizonVariant?: EquestrianHorizonVariant;
  horizonRadius?: number;
  horizonHeight?: number;
  horizonBottomY?: number;
  horizonCenterZ?: number;
  horizonRotationY?: number;
  /** Set false to skip the stylised blob trees (the horse games plant the realistic golf forest instead). */
  includeTrees?: boolean;
} = {}): CountrysideHandle {
  const group = new THREE.Group();
  const radius = opts.radius ?? 56;
  const glowTex = getSoftGlowTexture();

  if (opts.horizonVariant) {
    group.add(
      createEquestrianHorizon(opts.horizonVariant, {
        radius: opts.horizonRadius ?? 220,
        height: opts.horizonHeight ?? 172,
        bottomY: opts.horizonBottomY ?? -36,
        centerZ: opts.horizonCenterZ ?? -12,
        rotationY: opts.horizonRotationY,
      }),
    );
  } else if (opts.includeHills) {
    group.add(buildSunlitHills(radius));
  }

  // Organic multi-layered Nordic oaks, white-bark birches & 5-tiered spruces framing the sides
  for (let i = 0; opts.includeTrees !== false && i < 34; i++) {
    const ang = -Math.PI * 0.98 + (i / 33) * Math.PI * 0.96;
    const dist = radius * 0.78 + (i % 3) * 9.5;
    const tx = Math.cos(ang) * dist;
    const tz = Math.sin(ang) * dist - 14;
    // Keep center gameplay corridor & scenic vista clear (prevents trees on race/jump lanes!)
    if (Math.abs(tx) < 17) continue;
    const barnX = -radius * 0.52;
    const barnZ = -radius * 0.62;
    if (opts.includeBarn !== false && Math.hypot(tx - barnX, tz - barnZ) < 12.5) continue;
    let tree: THREE.Group;
    if (i % 4 === 0) {
      tree = buildOrganicDeciduousTree("birch", i * 7 + 3).group;
    } else if (i % 4 === 2) {
      tree = buildOrganicDeciduousTree("oak", i * 11 + 5).group;
    } else {
      tree = buildNordicSpruce(i * 13 + 2);
    }
    tree.position.set(tx, 0, tz);
    const sc = 0.9 + (i % 4) * 0.16;
    tree.scale.setScalar(sc);
    group.add(tree);
  }

  // Lush sunlit Swedish wildflower borders, crisp white paddock rails & festive bunting framing the countryside arena
  group.add(
    buildWildflowerMeadow({
      count: 140,
      minX: -46,
      maxX: 46,
      minZ: -44,
      maxZ: 12,
      excludeRect: { minX: -15, maxX: 15, minZ: -38, maxZ: 16 },
      seed: 41,
    }),
  );
  group.add(buildWoodFenceRun(-40, -28, -17.5, -28, "white", 3.8));
  group.add(buildWoodFenceRun(17.5, -28, 40, -28, "white", 3.8));
  group.add(buildPennantGarland(-32, -26, -18, -25, 4.4, 0.65));
  group.add(buildPennantGarland(18, -25, 32, -26, 4.4, 0.65));

  // Classic Swedish Falu-red barn with plank siding, white trims & warm glowing windows
  if (opts.includeBarn !== false) {
    const barn = buildFaluBarn({ warmGlow: true });
    barn.position.set(-radius * 0.52, 0, -radius * 0.62);
    barn.rotation.y = 0.46;
    group.add(barn);
  }

  // Floating golden-hour pollen motes
  const moteCount = 44;
  const motePos = new Float32Array(moteCount * 3);
  const motePhases = new Float32Array(moteCount);
  for (let i = 0; i < moteCount; i++) {
    motePos[i * 3] = (Math.random() - 0.5) * 34;
    motePos[i * 3 + 1] = 0.7 + Math.random() * 4.2;
    motePos[i * 3 + 2] = -26 + Math.random() * 34;
    motePhases[i] = Math.random() * Math.PI * 2;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute("position", new THREE.BufferAttribute(motePos, 3));
  const moteMat = new THREE.PointsMaterial({
    color: 0xfff0a8,
    size: 0.19,
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
    ...(glowTex ? { map: glowTex } : {}),
  });
  const motes = new THREE.Points(moteGeo, moteMat);
  group.add(motes);

  let clock = 0;
  return {
    group,
    update(dt: number) {
      clock += dt;
      const pos = moteGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < moteCount; i++) {
        const ph = motePhases[i];
        pos.setY(i, 0.8 + ((i * 0.17) % 3.5) + Math.sin(clock * 1.3 + ph) * 0.3);
        pos.setX(i, pos.getX(i) + Math.cos(clock * 0.65 + ph) * dt * 0.18);
      }
      pos.needsUpdate = true;
    },
  };
}
