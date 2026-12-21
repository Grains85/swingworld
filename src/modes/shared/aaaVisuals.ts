import * as THREE from "three";
import type { AaaPostConfig } from "../../core/postPipeline";
import {
  buildFaluBarn,
  buildNordicSpruce,
  buildOrganicDeciduousTree,
  buildSunlitHills,
} from "../pony/ponyScenery";
import {
  getConcreteTextures,
  getSoftGlowTexture,
  getSponsorBoardTexture,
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
  | "desert-sun";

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
    exposure: 1.04,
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
      contrast: 1.04,
      saturation: 1.07,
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
      contrast: 1.05,
      saturation: 1.06,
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
      contrast: 1.05,
      saturation: 1.06,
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
  "bowling-neon": {
    exposure: 1.08,
    envIntensity: 1.25,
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
      contrast: 1.06,
      saturation: 1.09,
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
    exposure: 1.03,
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
      contrast: 1.04,
      saturation: 1.08,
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
      contrast: 1.05,
      saturation: 1.08,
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
      contrast: 1.05,
      saturation: 1.06,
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
      contrast: 1.06,
      saturation: 1.08,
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
      contrast: 1.06,
      saturation: 1.09,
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

export function configureAaaScene(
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
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  }
  scene.userData.__aaaPost = cfg.post;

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

/** Builds an AAA stadium / arena enclosure with tiered stands, animated instanced crowd, sponsor boards, floodlights & jumbotron. */
export function buildStadiumEnclosure(opts: {
  variant: "football" | "bandy" | "hockey";
  halfWidth: number;
  backZ: number;
  frontZ: number;
  indoor?: boolean;
  crowdRows?: number;
}): StadiumHandle {
  const group = new THREE.Group();
  const { variant, halfWidth, backZ, frontZ, indoor = false, crowdRows = 6 } = opts;
  const concrete = getConcreteTextures();
  const sponsorTex = getSponsorBoardTexture(variant);
  const glowTex = getSoftGlowTexture();

  const standMat = new THREE.MeshStandardMaterial({
    color: indoor ? 0x253348 : 0x62748a,
    roughness: 0.78,
    metalness: 0.08,
    ...(concrete ? { map: concrete.map } : {}),
  });
  const seatColors = variant === "football"
    ? [0x1c6dd0, 0xf2b705, 0x1e8e3e, 0xe63946]
    : variant === "bandy"
      ? [0xd92929, 0x1b4d89, 0xf8fafc, 0x38bdf8]
      : [0x1e40af, 0xe11d48, 0xfacc15, 0x0ea5e9];

  // Perimeter sponsor boards behind goal
  const boardW = halfWidth * 2 + 4;
  if (sponsorTex) sponsorTex.repeat.set(Math.max(2, Math.round(boardW / 14)), 1);
  const boardMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.36,
    metalness: 0.08,
    ...(sponsorTex ? { map: sponsorTex } : { color: 0x183862 }),
  });
  const backBoard = new THREE.Mesh(new THREE.BoxGeometry(boardW, 1.05, 0.25), boardMat);
  backBoard.position.set(0, 0.52, backZ + 2.5);
  group.add(backBoard);

  // Back tiered grandstands
  const standDepth = crowdRows * 1.45;
  for (let r = 0; r < crowdRows; r++) {
    const tier = new THREE.Mesh(new THREE.BoxGeometry(boardW + 10, 0.85, 1.42), standMat);
    tier.position.set(0, 0.9 + r * 0.88, backZ - 0.5 - r * 1.45);
    tier.receiveShadow = true;
    group.add(tier);
  }

  // Side grandstands
  const sideLen = Math.max(24, frontZ - backZ + 8);
  const midZ = (backZ + frontZ) * 0.5;
  for (const s of [-1, 1]) {
    for (let r = 0; r < Math.min(crowdRows, 5); r++) {
      const tier = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.82, sideLen), standMat);
      tier.position.set(s * (halfWidth + 2.4 + r * 1.45), 0.85 + r * 0.84, midZ);
      group.add(tier);
    }
  }

  // Animated instanced spectator crowd
  const fanSpecs: { x: number; y: number; z: number; phase: number; color: number }[] = [];
  const backCols = Math.min(34, Math.floor((boardW + 6) / 1.15));
  for (let r = 0; r < crowdRows; r++) {
    for (let c = 0; c < backCols; c++) {
      if ((r * 7 + c * 13) % 5 === 0) continue;
      const x = -((backCols - 1) * 0.5) * 1.15 + c * 1.15 + ((r % 2) * 0.35);
      const y = 1.65 + r * 0.88;
      const z = backZ - 0.45 - r * 1.45;
      fanSpecs.push({
        x,
        y,
        z,
        phase: (r * 1.7 + c * 0.9) % (Math.PI * 2),
        color: seatColors[(r + c * 3) % seatColors.length],
      });
    }
  }
  const sideCount = Math.min(18, Math.floor(sideLen / 2.2));
  for (const s of [-1, 1]) {
    for (let r = 0; r < Math.min(crowdRows, 4); r++) {
      for (let c = 0; c < sideCount; c++) {
        if ((r + c) % 3 === 0) continue;
        const z = backZ + 2 + c * (sideLen / sideCount);
        fanSpecs.push({
          x: s * (halfWidth + 2.4 + r * 1.45),
          y: 1.55 + r * 0.84,
          z,
          phase: (s + r * 2.1 + c * 1.3) % (Math.PI * 2),
          color: seatColors[(c + r * 2) % seatColors.length],
        });
      }
    }
  }

  const fanGeo = new THREE.CapsuleGeometry(0.18, 0.26, 6, 10);
  const fanMat = new THREE.MeshStandardMaterial({ roughness: 0.68, metalness: 0.05 });
  const fans = new THREE.InstancedMesh(fanGeo, fanMat, Math.max(1, fanSpecs.length));
  const headGeo = new THREE.SphereGeometry(0.155, 8, 6);
  const headMat = new THREE.MeshStandardMaterial({ roughness: 0.65, metalness: 0.02 });
  const heads = new THREE.InstancedMesh(headGeo, headMat, Math.max(1, fanSpecs.length));
  const skinTones = [0xf5cfa6, 0xe8b68c, 0xc98f63, 0xfadbc0, 0x8d5b3c];
  const dummy = new THREE.Object3D();
  const tmpCol = new THREE.Color();
  fanSpecs.forEach((f, i) => {
    dummy.position.set(f.x, f.y - 0.14, f.z);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    fans.setMatrixAt(i, dummy.matrix);
    tmpCol.setHex(f.color);
    fans.setColorAt(i, tmpCol);

    dummy.position.set(f.x, f.y + 0.24, f.z);
    dummy.updateMatrix();
    heads.setMatrixAt(i, dummy.matrix);
    tmpCol.setHex(skinTones[i % skinTones.length]);
    heads.setColorAt(i, tmpCol);
  });
  fans.instanceMatrix.needsUpdate = true;
  heads.instanceMatrix.needsUpdate = true;
  if (fans.instanceColor) fans.instanceColor.needsUpdate = true;
  if (heads.instanceColor) heads.instanceColor.needsUpdate = true;
  group.add(fans, heads);

  // Jumbotron / scoreboard behind stands
  const jumboY = indoor ? 6.9 : 1.8 + crowdRows * 0.92 + 2.6;
  const jumboZ = indoor ? backZ + 4.5 : backZ - standDepth - 0.6;
  const jumboFrame = new THREE.Mesh(
    new THREE.BoxGeometry(indoor ? 6.4 : 9.4, indoor ? 2.1 : 3.2, 0.65),
    new THREE.MeshStandardMaterial({ color: 0x111a2b, metalness: 0.6, roughness: 0.3 }),
  );
  jumboFrame.position.set(0, jumboY, jumboZ);
  let jumboTex: THREE.CanvasTexture | null = null;
  if (typeof document !== "undefined") {
    const jc = document.createElement("canvas");
    jc.width = 512;
    jc.height = 160;
    const jctx = jc.getContext("2d");
    if (jctx && typeof jctx.createLinearGradient === "function") {
      const grad = jctx.createLinearGradient(0, 0, 512, 160);
      if (grad && typeof grad.addColorStop === "function") {
      if (variant === "football") {
        grad.addColorStop(0, "#0b2e48");
        grad.addColorStop(1, "#0f5132");
      } else if (variant === "bandy") {
        grad.addColorStop(0, "#0b1f4d");
        grad.addColorStop(1, "#1e3a8a");
      } else {
        grad.addColorStop(0, "#0f172a");
        grad.addColorStop(1, "#1e293b");
      }
      jctx.fillStyle = grad;
      jctx.fillRect(0, 0, 512, 160);
      jctx.strokeStyle = variant === "hockey" ? "#38bdf8" : "#facc15";
      jctx.lineWidth = 5;
      jctx.strokeRect(6, 6, 500, 148);
      jctx.fillStyle = "#ffffff";
      jctx.font = "bold 36px system-ui, sans-serif";
      jctx.textAlign = "center";
      const title = variant === "football" ? "SWINGWORLD STADIUM" : variant === "bandy" ? "WINTER CUP ARENA" : "PRO HOCKEY ARENA";
      jctx.fillText(title, 256, 68);
      jctx.fillStyle = variant === "hockey" ? "#7dd3fc" : "#fde047";
      jctx.font = "bold 24px system-ui, sans-serif";
      jctx.fillText("LIVE MATCH  ·  HD BROADCAST", 256, 118);
        jumboTex = new THREE.CanvasTexture(jc);
        jumboTex.colorSpace = THREE.SRGBColorSpace;
      }
    }
  }
  const jumboScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(indoor ? 5.8 : 8.6, indoor ? 1.6 : 2.55),
    new THREE.MeshBasicMaterial(jumboTex ? { map: jumboTex } : { color: variant === "football" ? 0x164e63 : variant === "bandy" ? 0x1d4ed8 : 0x0f172a }),
  );
  jumboScreen.position.set(0, jumboY, jumboZ + 0.34);
  const jumboTrim = new THREE.Mesh(
    new THREE.BoxGeometry(indoor ? 6.6 : 9.7, 0.16, 0.72),
    new THREE.MeshBasicMaterial({ color: variant === "hockey" ? new THREE.Color(0.35, 1.45, 2.1) : new THREE.Color(2.0, 1.75, 0.7), toneMapped: false }),
  );
  jumboTrim.position.set(0, jumboY + (indoor ? 1.08 : 1.64), jumboZ);
  group.add(jumboFrame, jumboScreen, jumboTrim);

  if (indoor) {
    const upperWallMat = new THREE.MeshStandardMaterial({ color: 0x1b2940, roughness: 0.72, metalness: 0.18 });
    const backUpper = new THREE.Mesh(new THREE.BoxGeometry(boardW + 18, 10, 0.8), upperWallMat);
    backUpper.position.set(0, 6.2, backZ - standDepth - 1.2);
    group.add(backUpper);
    for (const sSide of [-1, 1]) {
      const sideUpper = new THREE.Mesh(new THREE.BoxGeometry(0.8, 10, sideLen + 10), upperWallMat);
      sideUpper.position.set(sSide * (halfWidth + 2.4 + Math.min(crowdRows, 5) * 1.45 + 1.2), 6.2, midZ);
      group.add(sideUpper);
    }
    const roofPanel = new THREE.Mesh(
      new THREE.PlaneGeometry(boardW + 22, sideLen + 14),
      new THREE.MeshStandardMaterial({ color: 0x162236, roughness: 0.85, metalness: 0.2 }),
    );
    roofPanel.rotation.x = Math.PI / 2;
    roofPanel.position.set(0, 10.6, midZ);
    group.add(roofPanel);
    const fascia = new THREE.Mesh(
      new THREE.BoxGeometry(boardW + 12, 0.32, 0.25),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 1.35, 2.0), toneMapped: false }),
    );
    fascia.position.set(0, 1.4 + crowdRows * 0.88, backZ - standDepth + 0.4);
    group.add(fascia);
  }
  if (!indoor) {
    // Towering floodlight masts with volumetric beams & lens halos
    const trussMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.65, roughness: 0.38 });
    const bankMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.5, roughness: 0.4 });
    const bulbMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.3, 1.95), toneMapped: false });
    const beamMat = new THREE.MeshBasicMaterial({
      color: variant === "bandy" ? 0xdff4ff : 0xfff6dd,
      transparent: true,
      opacity: variant === "bandy" ? 0.042 : 0.036,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const mastCoords: [number, number][] = [
      [-halfWidth - 6, backZ - 4],
      [halfWidth + 6, backZ - 4],
      [-halfWidth - 7, backZ + sideLen * 0.45],
      [halfWidth + 7, backZ + sideLen * 0.45],
    ];
    for (const [mx, mz] of mastCoords) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.38, 19, 8), trussMat);
      pole.position.set(mx, 9.5, mz);
      const bank = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.5, 0.6), bankMat);
      bank.position.set(mx, 19.2, mz);
      bank.lookAt(0, 1.5, backZ + 6);
      const bulbs = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 1.15), bulbMat);
      bulbs.position.set(0, 0, 0.32);
      bank.add(bulbs);

      // Volumetric cone pointing from floodlight bank toward field center
      const cone = new THREE.Mesh(new THREE.ConeGeometry(4.6, 22, 14, 1, true), beamMat);
      cone.visible = false;
      cone.position.set(0, 0, 11.2);
      cone.rotation.x = -Math.PI / 2;
      bank.add(cone);

      if (glowTex) {
        const haloMat = new THREE.SpriteMaterial({
          map: glowTex,
          color: 0xfff8dc,
          transparent: true,
          opacity: 0.72,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        const halo = new THREE.Sprite(haloMat);
        halo.position.set(mx, 19.2, mz);
        halo.scale.set(7.5, 7.5, 1);
        group.add(halo);
      }
      group.add(pole, bank);
    }
  }

  let clock = 0;
  return {
    group,
    update(dt: number, cheer = 0) {
      clock += dt;
      const amp = 0.05 + cheer * 0.24;
      const speed = 3.2 + cheer * 9.5;
      for (let i = 0; i < fanSpecs.length; i++) {
        const f = fanSpecs[i];
        const bounce = Math.abs(Math.sin(clock * speed + f.phase)) * amp;
        dummy.position.set(f.x, f.y - 0.14 + bounce, f.z);
        dummy.scale.set(1, 1 + bounce * 0.25, 1);
        dummy.updateMatrix();
        fans.setMatrixAt(i, dummy.matrix);
        dummy.position.set(f.x, f.y + 0.24 + bounce * 1.15, f.z);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        heads.setMatrixAt(i, dummy.matrix);
      }
      fans.instanceMatrix.needsUpdate = true;
      heads.instanceMatrix.needsUpdate = true;
    },
  };
}

export type CountrysideHandle = {
  group: THREE.Group;
  update: (dt: number) => void;
};

/** Golden-hour Scandinavian countryside backdrop: layered atmospheric hills, organic oaks/birches/spruces, Falu-red barn, & golden pollen motes. */
export function buildCountrysideBackdrop(opts: { radius?: number; sunPos?: [number, number, number]; includeBarn?: boolean } = {}): CountrysideHandle {
  const group = new THREE.Group();
  const radius = opts.radius ?? 56;
  const glowTex = getSoftGlowTexture();

  // Layered sunlit & distant atmospheric hills blending seamlessly into sky-countryside-golden.webp
  group.add(buildSunlitHills(radius));

  // Organic multi-layered Nordic oaks, white-bark birches & 5-tiered spruces around the perimeter
  for (let i = 0; i < 28; i++) {
    const ang = -Math.PI * 0.96 + (i / 27) * Math.PI * 0.92;
    const dist = radius * 0.64 + (i % 3) * 8.5;
    const tx = Math.cos(ang) * dist;
    const tz = Math.sin(ang) * dist - 8;
    const barnX = -radius * 0.52;
    const barnZ = -radius * 0.62;
    if (opts.includeBarn !== false && Math.hypot(tx - barnX, tz - barnZ) < 11.5) continue;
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
