import * as THREE from "three";

export type AtmospherePreset =
  | "driving-range"
  | "stadium-dusk"
  | "nordic-winter-stadium"
  | "indoor-hockey-arena"
  | "bowling-lounge"
  | "dart-pub-lounge"
  | "desert-town"
  | "crystal-crater"
  | "industrial-dusk"
  | "zombie-eclipse"
  | "boss-cathedral"
  | "boss-scrap"
  | "boss-robot"
  | "boss-dragon"
  | "boss-kraken"
  | "sunny-countryside"
  | "voxel-forest"
  | "voxel-desert"
  | "voxel-ice"
  | "voxel-lava";

export type AtmosphereOptions = {
  /** Override skydome radius (default varies per preset, usually 340-480). */
  radius?: number;
  /** Offset the center of the atmosphere group (e.g., to match arena centerZ). */
  centerZ?: number;
  /** Optional Y offset for horizon silhouettes. */
  horizonY?: number;
  /** Whether to attach the shader skydome (default true for outdoor/boss presets). */
  includeSkyDome?: boolean;
};

export type AtmosphereHandle = {
  readonly group: THREE.Group;
  update: (dt: number) => void;
  dispose: () => void;
};

type SkyPalette = {
  zenith: number;
  upper: number;
  horizon: number;
  ground: number;
  sunColor: number;
  sunDir: [number, number, number];
  sunSize: number;
  sunIntensity: number;
  cloudDensity: number;
  cloudTint: number;
  starIntensity: number;
  nebulaTint?: number;
  auroraIntensity?: number;
  emberTint?: number;
  radius: number;
};

const SKY_PALETTES: Partial<Record<AtmospherePreset, SkyPalette>> = {
  "driving-range": {
    zenith: 0x1d5ea8,
    upper: 0x5ca4dc,
    horizon: 0xf7dfbd,
    ground: 0x456b3a,
    sunColor: 0xfff0c8,
    sunDir: [0.48, 0.24, -0.84],
    sunSize: 0.045,
    sunIntensity: 1.25,
    cloudDensity: 0.48,
    cloudTint: 0xfff7ea,
    starIntensity: 0,
    radius: 520,
  },
  "stadium-dusk": {
    zenith: 0x0b1f4a,
    upper: 0x224c8a,
    horizon: 0xe69f68,
    ground: 0x1b3322,
    sunColor: 0xffc680,
    sunDir: [0.42, 0.14, -0.9],
    sunSize: 0.055,
    sunIntensity: 0.95,
    cloudDensity: 0.36,
    cloudTint: 0xffd5a6,
    starIntensity: 0.25,
    radius: 360,
  },
  "nordic-winter-stadium": {
    zenith: 0x07142e,
    upper: 0x163868,
    horizon: 0x6ea0cf,
    ground: 0x9cb8d1,
    sunColor: 0xd8ecff,
    sunDir: [-0.35, 0.16, -0.92],
    sunSize: 0.04,
    sunIntensity: 0.55,
    cloudDensity: 0.3,
    cloudTint: 0xc2def8,
    starIntensity: 0.55,
    auroraIntensity: 0.42,
    radius: 360,
  },
  "desert-town": {
    zenith: 0x1453a8,
    upper: 0x4e94d4,
    horizon: 0xf2d3a0,
    ground: 0xc9a56e,
    sunColor: 0xfff4d6,
    sunDir: [0.38, 0.36, -0.85],
    sunSize: 0.052,
    sunIntensity: 1.45,
    cloudDensity: 0.22,
    cloudTint: 0xfff0d4,
    starIntensity: 0,
    radius: 360,
  },
  "crystal-crater": {
    zenith: 0x0e2a44,
    upper: 0x1f5675,
    horizon: 0x4ca6a2,
    ground: 0x22443e,
    sunColor: 0x9ef7ff,
    sunDir: [-0.36, 0.34, -0.86],
    sunSize: 0.06,
    sunIntensity: 1.15,
    cloudDensity: 0.42,
    cloudTint: 0x62b8c4,
    starIntensity: 0.78,
    nebulaTint: 0x38bdf8,
    radius: 440,
  },
  "industrial-dusk": {
    zenith: 0x09162f,
    upper: 0x1b3a63,
    horizon: 0x5c7fa3,
    ground: 0x182334,
    sunColor: 0xffb370,
    sunDir: [-0.45, 0.12, -0.88],
    sunSize: 0.05,
    sunIntensity: 0.75,
    cloudDensity: 0.45,
    cloudTint: 0x8ea8c4,
    starIntensity: 0.38,
    radius: 360,
  },
  "zombie-eclipse": {
    zenith: 0x0c1b36,
    upper: 0x1c4560,
    horizon: 0x3b7e8c,
    ground: 0x19303d,
    sunColor: 0xb9f6ca,
    sunDir: [0.22, 0.34, -0.91],
    sunSize: 0.062,
    sunIntensity: 1.05,
    cloudDensity: 0.56,
    cloudTint: 0x3d6870,
    starIntensity: 0.65,
    nebulaTint: 0x22c55e,
    radius: 360,
  },
  "boss-cathedral": {
    zenith: 0x1e1842,
    upper: 0x4a3878,
    horizon: 0xc47e4c,
    ground: 0x30263f,
    sunColor: 0xffd28a,
    sunDir: [0.15, 0.24, -0.95],
    sunSize: 0.07,
    sunIntensity: 1.0,
    cloudDensity: 0.62,
    cloudTint: 0x70587a,
    starIntensity: 0.35,
    emberTint: 0xf59e0b,
    radius: 420,
  },
  "boss-scrap": {
    zenith: 0x071812,
    upper: 0x143828,
    horizon: 0x4c7c3e,
    ground: 0x101c14,
    sunColor: 0xa3e635,
    sunDir: [-0.24, 0.26, -0.93],
    sunSize: 0.065,
    sunIntensity: 1.05,
    cloudDensity: 0.6,
    cloudTint: 0x3d6a46,
    starIntensity: 0.4,
    nebulaTint: 0x84cc16,
    emberTint: 0x84cc16,
    radius: 420,
  },
  "boss-robot": {
    zenith: 0x081326,
    upper: 0x142c54,
    horizon: 0x2d6894,
    ground: 0x10192b,
    sunColor: 0x38bdf8,
    sunDir: [0.28, 0.22, -0.93],
    sunSize: 0.055,
    sunIntensity: 1.1,
    cloudDensity: 0.5,
    cloudTint: 0x4c78a8,
    starIntensity: 0.5,
    nebulaTint: 0x0ea5e9,
    emberTint: 0x38bdf8,
    radius: 420,
  },
  "boss-dragon": {
    zenith: 0x1a0808,
    upper: 0x4f1710,
    horizon: 0xd9561a,
    ground: 0x260d08,
    sunColor: 0xffb347,
    sunDir: [0.0, 0.18, -0.98],
    sunSize: 0.085,
    sunIntensity: 1.35,
    cloudDensity: 0.68,
    cloudTint: 0x8c2e16,
    starIntensity: 0.15,
    emberTint: 0xff6b1a,
    radius: 420,
  },
  "boss-kraken": {
    zenith: 0x061322,
    upper: 0x12324c,
    horizon: 0x3a6f82,
    ground: 0x0a1e2c,
    sunColor: 0x99e6ff,
    sunDir: [-0.3, 0.22, -0.92],
    sunSize: 0.06,
    sunIntensity: 0.9,
    cloudDensity: 0.66,
    cloudTint: 0x456b7d,
    starIntensity: 0.25,
    nebulaTint: 0x22d3ee,
    radius: 420,
  },
  "sunny-countryside": {
    zenith: 0x1668d6,
    upper: 0x4cb0f8,
    horizon: 0xd8f1ff,
    ground: 0x4ca236,
    sunColor: 0xfff5d6,
    sunDir: [0.45, 0.34, -0.82],
    sunSize: 0.045,
    sunIntensity: 1.15,
    cloudDensity: 0.44,
    cloudTint: 0xffffff,
    starIntensity: 0,
    radius: 480,
  },
  "voxel-forest": {
    zenith: 0x166de0,
    upper: 0x4eb0f8,
    horizon: 0xccecff,
    ground: 0x429e34,
    sunColor: 0xfff3b8,
    sunDir: [0.42, 0.38, -0.82],
    sunSize: 0.055,
    sunIntensity: 1.1,
    cloudDensity: 0.38,
    cloudTint: 0xffffff,
    starIntensity: 0,
    radius: 400,
  },
  "voxel-desert": {
    zenith: 0x1558b4,
    upper: 0x3f92dc,
    horizon: 0xf0c488,
    ground: 0xc48a48,
    sunColor: 0xffdc96,
    sunDir: [0.35, 0.44, -0.82],
    sunSize: 0.05,
    sunIntensity: 0.6,
    cloudDensity: 0.18,
    cloudTint: 0xfff6e0,
    starIntensity: 0,
    radius: 400,
  },
  "voxel-ice": {
    zenith: 0x0a1c44,
    upper: 0x1d4684,
    horizon: 0x5f9cd4,
    ground: 0x7fb0dc,
    sunColor: 0xdcf4ff,
    sunDir: [-0.36, 0.25, -0.89],
    sunSize: 0.036,
    sunIntensity: 0.45,
    cloudDensity: 0.32,
    cloudTint: 0xdcf0ff,
    starIntensity: 0.45,
    auroraIntensity: 0.55,
    radius: 400,
  },
  "voxel-lava": {
    zenith: 0x19080c,
    upper: 0x481414,
    horizon: 0xc94a18,
    ground: 0x260c08,
    sunColor: 0xffa040,
    sunDir: [0.1, 0.22, -0.97],
    sunSize: 0.075,
    sunIntensity: 1.25,
    cloudDensity: 0.62,
    cloudTint: 0x7c2a18,
    starIntensity: 0.2,
    emberTint: 0xff5a1f,
    radius: 400,
  },
};

const SKY_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SKY_FRAG = /* glsl */ `
  uniform vec3 uZenith;
  uniform vec3 uUpper;
  uniform vec3 uHorizon;
  uniform vec3 uGround;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform float uSunSize;
  uniform float uSunIntensity;
  uniform float uCloudDensity;
  uniform vec3 uCloudTint;
  uniform float uStarIntensity;
  uniform vec3 uNebulaTint;
  uniform float uHasNebula;
  uniform float uAurora;
  uniform vec3 uEmberTint;
  uniform float uHasEmber;
  uniform float uTime;
  varying vec3 vDir;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.52;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = p * 2.03 + vec2(17.1, 31.7);
      a *= 0.48;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vDir);
    float y = dir.y;

    // 4-stop vertical atmospheric gradient
    vec3 sky = mix(uHorizon, uUpper, smoothstep(0.0, 0.28, y));
    sky = mix(sky, uZenith, smoothstep(0.24, 0.82, y));
    sky = mix(uGround, sky, smoothstep(-0.18, 0.03, y));

    // Sun / moon disc + Mie horizon scatter
    vec3 sDir = normalize(uSunDir);
    float sunDot = max(dot(dir, sDir), 0.0);
    float mie = pow(sunDot, 5.0) * 0.34 + pow(sunDot, 28.0) * 0.52;
    float disc = smoothstep(1.0 - uSunSize * 0.14, 1.0 - uSunSize * 0.03, sunDot);
    sky += uSunColor * (mie * uSunIntensity + disc * uSunIntensity * 1.15) * smoothstep(-0.08, 0.06, y);

    // Subtle procedural stars in upper hemisphere
    if (uStarIntensity > 0.01 && y > 0.06) {
      vec2 sp = floor(dir.xz / (y + 0.35) * 140.0);
      float st = hash(sp);
      float twinkle = 0.72 + 0.28 * sin(uTime * 1.8 + st * 40.0);
      float starMask = step(0.994, st) * smoothstep(0.08, 0.42, y);
      sky += vec3(0.88, 0.94, 1.0) * starMask * uStarIntensity * twinkle;
    }

    // Optional alien/sci-fi nebula band
    if (uHasNebula > 0.5 && y > 0.0) {
      vec2 np = dir.xz / (y + 0.45) * 1.6 + vec2(uTime * 0.004, -uTime * 0.002);
      float neb = fbm(np) * fbm(np * 1.7 + 4.2);
      sky += uNebulaTint * smoothstep(0.18, 0.62, neb) * smoothstep(0.02, 0.38, y) * 0.42;
    }

    // Optional Nordic aurora shimmer
    if (uAurora > 0.01 && y > 0.05) {
      float wave = sin(dir.x * 5.2 + uTime * 0.25 + fbm(dir.xz * 2.8) * 3.0);
      float ribbon = exp(-abs(wave) * 3.2) * smoothstep(0.08, 0.34, y) * smoothstep(0.75, 0.35, y);
      vec3 aurCol = mix(vec3(0.18, 0.92, 0.65), vec3(0.28, 0.62, 1.0), smoothstep(-0.3, 0.4, dir.x));
      sky += aurCol * ribbon * uAurora * 0.55;
    }

    // Soft layered clouds
    if (uCloudDensity > 0.01 && y > 0.015) {
      vec2 cp = dir.xz / (y + 0.22) * 1.35 + vec2(uTime * 0.007, uTime * 0.003);
      float c = fbm(cp);
      float cloud = smoothstep(0.56 - uCloudDensity * 0.28, 0.86, c);
      float horizonFade = smoothstep(0.015, 0.16, y) * smoothstep(0.95, 0.32, y);
      vec3 cLit = mix(uCloudTint * 0.82, uCloudTint + uSunColor * 0.28, pow(sunDot, 3.0));
      sky = mix(sky, cLit, cloud * horizonFade * 0.56);
    }

    // Optional volcanic/boss horizon ember glow
    if (uHasEmber > 0.5 && y > -0.05 && y < 0.32) {
      float pulse = 0.82 + 0.18 * sin(uTime * 1.4 + dir.x * 3.0);
      float band = exp(-abs(y - 0.03) * 11.0) * pulse;
      sky += uEmberTint * band * 0.38;
    }

    gl_FragColor = vec4(sky, 1.0);
  }
`;

function makeGlowSpriteTexture(innerHex: string, outerHex: string): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d");
  if (!ctx || typeof ctx.createRadialGradient !== "function") return null;
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  if (!g || typeof g.addColorStop !== "function") return null;
  g.addColorStop(0, innerHex);
  g.addColorStop(0.32, outerHex);
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds a lightweight 360-degree distant terrain/ridge silhouette ring (single draw call).
 */
function buildHorizonRidgeRing(opts: {
  radius: number;
  baseY: number;
  minH: number;
  maxH: number;
  color: number;
  opacity?: number;
  jagged?: number;
  seed?: number;
}): THREE.Mesh {
  const segs = 96;
  const positions: number[] = [];
  const indices: number[] = [];
  const seed = opts.seed ?? 1.7;
  const jag = opts.jagged ?? 0.35;

  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const x = Math.cos(a) * opts.radius;
    const z = Math.sin(a) * opts.radius;
    const n1 = Math.sin(a * 3 + seed) * 0.42 + Math.cos(a * 7 - seed * 1.4) * 0.28;
    const n2 = Math.sin(a * 17 + seed * 2.3) * 0.18 + Math.cos(a * 29 - seed) * 0.12;
    const t = Math.max(0, Math.min(1, 0.5 + n1 * 0.5 + n2 * jag));
    const h = opts.minH + (opts.maxH - opts.minH) * t;
    positions.push(x, opts.baseY, z);
    positions.push(x, opts.baseY + h, z);
    if (i < segs) {
      const b = i * 2;
      indices.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mat = new THREE.MeshBasicMaterial({
    color: opts.color,
    side: THREE.DoubleSide,
    transparent: (opts.opacity ?? 1) < 0.99,
    opacity: opts.opacity ?? 1,
    fog: true,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = -2;
  return mesh;
}

/**
 * Adds stadium floodlight towers with warm additive glow halos beyond the stands.
 */
function addStadiumFloodlights(
  group: THREE.Group,
  disposables: Array<{ dispose: () => void }>,
  opts: { color: string; outer: string; radius: number; height: number; centerZ: number },
): void {
  const tex = makeGlowSpriteTexture(opts.color, opts.outer);
  if (!tex) return;
  disposables.push(tex);
  const spriteMat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  disposables.push(spriteMat);

  const mastGeo = new THREE.CylinderGeometry(0.28, 0.48, opts.height, 8);
  const mastMat = new THREE.MeshStandardMaterial({ color: 0x243044, roughness: 0.65, metalness: 0.5 });
  const bankGeo = new THREE.BoxGeometry(5.6, 2.2, 0.6);
  const bankMat = new THREE.MeshBasicMaterial({ color: 0xfff7e6, fog: false });
  disposables.push(mastGeo, mastMat, bankGeo, bankMat);

  const angles = [-0.62, -0.22, 0.22, 0.62];
  for (const ang of angles) {
    const x = Math.sin(ang) * opts.radius;
    const z = opts.centerZ - Math.cos(ang) * opts.radius;
    const mast = new THREE.Mesh(mastGeo, mastMat);
    mast.position.set(x, opts.height / 2, z);
    group.add(mast);

    const bank = new THREE.Mesh(bankGeo, bankMat);
    bank.position.set(x, opts.height + 0.6, z);
    bank.lookAt(0, 2, opts.centerZ + 12);
    group.add(bank);

    const halo = new THREE.Sprite(spriteMat);
    halo.position.set(x, opts.height + 0.6, z + 0.5);
    halo.scale.set(22, 22, 1);
    group.add(halo);
  }
}

/**
 * Indoor NHL/SHL Hockey Arena upper bowl, ceiling steel trusses, and broadcast light banks.
 */
function buildIndoorHockeySurround(
  group: THREE.Group,
  disposables: Array<{ dispose: () => void }>,
): void {
  // Architectural upper arena dome ceiling
  const domeGeo = new THREE.CylinderGeometry(64, 58, 34, 36, 1, true);
  const domeMat = new THREE.MeshStandardMaterial({
    color: 0x0d182b,
    roughness: 0.88,
    metalness: 0.15,
    side: THREE.BackSide,
  });
  const dome = new THREE.Mesh(domeGeo, domeMat);
  dome.position.set(0, 18, -10);
  group.add(dome);
  disposables.push(domeGeo, domeMat);

  // Subtle warm suite / upper-bowl ribbon light ring
  const ribbonGeo = new THREE.TorusGeometry(55, 0.35, 8, 64);
  const ribbonMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.42 });
  const ribbon = new THREE.Mesh(ribbonGeo, ribbonMat);
  ribbon.rotation.x = Math.PI / 2;
  ribbon.position.set(0, 13.5, -10);
  group.add(ribbon);
  disposables.push(ribbonGeo, ribbonMat);

  const ribbon2Geo = new THREE.TorusGeometry(56, 0.25, 8, 64);
  const ribbon2Mat = new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.28 });
  const ribbon2 = new THREE.Mesh(ribbon2Geo, ribbon2Mat);
  ribbon2.rotation.x = Math.PI / 2;
  ribbon2.position.set(0, 21, -10);
  group.add(ribbon2);
  disposables.push(ribbon2Geo, ribbon2Mat);

  // Overhead steel roof trusses + broadcast light panels
  const trussGeo = new THREE.BoxGeometry(74, 0.65, 0.7);
  const trussMat = new THREE.MeshStandardMaterial({ color: 0x162238, roughness: 0.7, metalness: 0.6 });
  const panelGeo = new THREE.PlaneGeometry(7.5, 1.8);
  const panelMat = new THREE.MeshBasicMaterial({ color: 0xf0f8ff, side: THREE.DoubleSide });
  disposables.push(trussGeo, trussMat, panelGeo, panelMat);

  const glowTex = makeGlowSpriteTexture("rgba(230,245,255,0.7)", "rgba(120,190,255,0.18)");
  const glowMat = glowTex
    ? new THREE.SpriteMaterial({
        map: glowTex,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    : null;
  if (glowTex) disposables.push(glowTex);
  if (glowMat) disposables.push(glowMat);

  for (const z of [-32, -20, -8, 4]) {
    const truss = new THREE.Mesh(trussGeo, trussMat);
    truss.position.set(0, 25.5, z);
    group.add(truss);

    for (const x of [-16, 0, 16]) {
      const panel = new THREE.Mesh(panelGeo, panelMat);
      panel.rotation.x = Math.PI / 2;
      panel.position.set(x, 24.8, z);
      group.add(panel);
      if (glowMat) {
        const sp = new THREE.Sprite(glowMat);
        sp.position.set(x, 24.3, z);
        sp.scale.set(14, 7, 1);
        group.add(sp);
      }
    }
  }
}

/**
 * Boutique luxury bowling lounge cove lighting & architectural ceiling strips.
 */
function buildBowlingLoungeSurround(
  group: THREE.Group,
  disposables: Array<{ dispose: () => void }>,
): void {
  const stripGeo = new THREE.BoxGeometry(0.16, 0.14, 32);
  const cyanMat = new THREE.MeshBasicMaterial({ color: 0x38d9ff, transparent: true, opacity: 0.58 });
  const amberMat = new THREE.MeshBasicMaterial({ color: 0xffb454, transparent: true, opacity: 0.58 });
  disposables.push(stripGeo, cyanMat, amberMat);

  const leftCove = new THREE.Mesh(stripGeo, cyanMat);
  leftCove.position.set(-10.8, 5.1, -6);
  const rightCove = new THREE.Mesh(stripGeo, amberMat);
  rightCove.position.set(10.8, 5.1, -6);
  group.add(leftCove, rightCove);

  // Subtle architectural rear lounge glow header above pin masking unit
  const headerGlowTex = makeGlowSpriteTexture("rgba(255,210,140,0.45)", "rgba(56,189,248,0.12)");
  if (headerGlowTex) {
    disposables.push(headerGlowTex);
    const spMat = new THREE.SpriteMaterial({
      map: headerGlowTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    disposables.push(spMat);
    for (const x of [-6, 0, 6]) {
      const sp = new THREE.Sprite(spMat);
      sp.position.set(x, 4.4, -21.8);
      sp.scale.set(9.5, 4.5, 1);
      group.add(sp);
    }
  }
}

/**
 * Warm British-Nordic championship dart lounge side pilasters, sconces & overhead canopy.
 */
function buildDartLoungeSurround(
  group: THREE.Group,
  disposables: Array<{ dispose: () => void }>,
): void {
  const pilasterGeo = new THREE.BoxGeometry(0.65, 12, 0.55);
  const pilasterMat = new THREE.MeshStandardMaterial({ color: 0x2a1c14, roughness: 0.55, metalness: 0.1 });
  const trimGeo = new THREE.BoxGeometry(0.12, 12, 0.58);
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xd6a64f, roughness: 0.32, metalness: 0.85 });
  disposables.push(pilasterGeo, pilasterMat, trimGeo, brassMat);

  const glowTex = makeGlowSpriteTexture("rgba(255,214,150,0.72)", "rgba(214,132,56,0.14)");
  const glowMat = glowTex
    ? new THREE.SpriteMaterial({
        map: glowTex,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    : null;
  if (glowTex) disposables.push(glowTex);
  if (glowMat) disposables.push(glowMat);

  for (const s of [-1, 1]) {
    const pil = new THREE.Mesh(pilasterGeo, pilasterMat);
    pil.position.set(s * 5.8, 3.2, -9.8);
    group.add(pil);

    const trim = new THREE.Mesh(trimGeo, brassMat);
    trim.position.set(s * 5.48, 3.2, -9.76);
    group.add(trim);

    if (glowMat) {
      const sconce = new THREE.Sprite(glowMat);
      sconce.position.set(s * 5.2, 3.6, -9.3);
      sconce.scale.set(3.8, 3.8, 1);
      group.add(sconce);
    }
  }

  // Warm overhead tournament canopy spotlight pool
  if (glowMat) {
    const canopy = new THREE.Sprite(glowMat);
    canopy.position.set(0, 5.9, -9.1);
    canopy.scale.set(7.5, 3.4, 1);
    group.add(canopy);
  }
}

/**
 * Floating stylized voxel clouds for BlocksMode.
 */
function buildVoxelClouds(
  group: THREE.Group,
  disposables: Array<{ dispose: () => void }>,
  color: number,
  opacity: number,
): THREE.Group {
  const cloudGroup = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color, transparent: opacity < 0.99, opacity, fog: true });
  const geo = new THREE.BoxGeometry(1, 1, 1);
  disposables.push(mat, geo);

  const specs: Array<[number, number, number, number, number, number]> = [
    [-75, 48, -110, 26, 5.5, 14],
    [-22, 56, -145, 34, 6.5, 16],
    [42, 50, -125, 28, 5.5, 14],
    [92, 44, -95, 22, 4.8, 12],
    [-110, 46, -40, 24, 5.0, 14],
    [108, 52, -30, 26, 5.2, 14],
    [0, 62, -195, 42, 7.0, 18],
  ];
  for (const [x, y, z, sx, sy, sz] of specs) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    cloudGroup.add(m);
  }
  group.add(cloudGroup);
  return cloudGroup;
}

export function createAtmosphere(
  scene: THREE.Scene,
  preset: AtmospherePreset,
  options: AtmosphereOptions = {},
): AtmosphereHandle {
  const group = new THREE.Group();
  group.name = `atmosphere-${preset}`;
  const disposables: Array<{ dispose: () => void }> = [];
  let skyUniforms: { uTime: { value: number } } | null = null;
  let animatedClouds: THREE.Group | null = null;
  const centerZ = options.centerZ ?? 0;

  const palette = SKY_PALETTES[preset];
  const includeSky = options.includeSkyDome ?? Boolean(palette);

  if (palette && includeSky) {
    const r = options.radius ?? palette.radius;
    const uniforms = {
      uZenith: { value: new THREE.Color(palette.zenith) },
      uUpper: { value: new THREE.Color(palette.upper) },
      uHorizon: { value: new THREE.Color(palette.horizon) },
      uGround: { value: new THREE.Color(palette.ground) },
      uSunDir: { value: new THREE.Vector3(...palette.sunDir).normalize() },
      uSunColor: { value: new THREE.Color(palette.sunColor) },
      uSunSize: { value: palette.sunSize },
      uSunIntensity: { value: palette.sunIntensity },
      uCloudDensity: { value: palette.cloudDensity },
      uCloudTint: { value: new THREE.Color(palette.cloudTint) },
      uStarIntensity: { value: palette.starIntensity },
      uNebulaTint: { value: new THREE.Color(palette.nebulaTint ?? 0x000000) },
      uHasNebula: { value: palette.nebulaTint ? 1.0 : 0.0 },
      uAurora: { value: palette.auroraIntensity ?? 0.0 },
      uEmberTint: { value: new THREE.Color(palette.emberTint ?? 0x000000) },
      uHasEmber: { value: palette.emberTint ? 1.0 : 0.0 },
      uTime: { value: 0 },
    };
    skyUniforms = uniforms;
    const skyGeo = new THREE.SphereGeometry(r, 32, 20);
    const skyMat = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    const skyMesh = new THREE.Mesh(skyGeo, skyMat);
    skyMesh.position.set(0, 0, centerZ);
    skyMesh.frustumCulled = false;
    skyMesh.renderOrder = -10;
    group.add(skyMesh);
    disposables.push(skyGeo, skyMat);
  }

  // Thematic distant horizon silhouettes & architectural surrounds
  const hy = options.horizonY ?? -8;
  switch (preset) {
    case "driving-range": {
      const far = buildHorizonRidgeRing({
        radius: 390,
        baseY: hy,
        minH: 22,
        maxH: 62,
        color: 0x6f8fa8,
        opacity: 0.55,
        jagged: 0.3,
        seed: 2.1,
      });
      far.position.z = centerZ;
      const near = buildHorizonRidgeRing({
        radius: 310,
        baseY: hy - 2,
        minH: 10,
        maxH: 28,
        color: 0x2b4d34,
        opacity: 0.72,
        jagged: 0.55,
        seed: 5.4,
      });
      near.position.z = centerZ;
      group.add(far, near);
      disposables.push(far.geometry, far.material as THREE.Material, near.geometry, near.material as THREE.Material);
      break;
    }
    case "stadium-dusk": {
      addStadiumFloodlights(group, disposables, {
        color: "rgba(255,248,225,0.85)",
        outer: "rgba(255,205,130,0.22)",
        radius: 76,
        height: 36,
        centerZ,
      });
      const skyline = buildHorizonRidgeRing({
        radius: 210,
        baseY: -6,
        minH: 8,
        maxH: 24,
        color: 0x16243b,
        opacity: 0.78,
        jagged: 0.6,
        seed: 3.3,
      });
      skyline.position.z = centerZ;
      group.add(skyline);
      disposables.push(skyline.geometry, skyline.material as THREE.Material);
      break;
    }
    case "nordic-winter-stadium": {
      addStadiumFloodlights(group, disposables, {
        color: "rgba(235,248,255,0.85)",
        outer: "rgba(130,200,255,0.22)",
        radius: 82,
        height: 34,
        centerZ,
      });
      const pines = buildHorizonRidgeRing({
        radius: 195,
        baseY: -5,
        minH: 10,
        maxH: 26,
        color: 0x1c3552,
        opacity: 0.82,
        jagged: 0.7,
        seed: 4.9,
      });
      pines.position.z = centerZ;
      group.add(pines);
      disposables.push(pines.geometry, pines.material as THREE.Material);
      break;
    }
    case "indoor-hockey-arena":
      buildIndoorHockeySurround(group, disposables);
      break;
    case "bowling-lounge":
      buildBowlingLoungeSurround(group, disposables);
      break;
    case "dart-pub-lounge":
      buildDartLoungeSurround(group, disposables);
      break;
    case "desert-town": {
      const mesas = buildHorizonRidgeRing({
        radius: 220,
        baseY: -6,
        minH: 12,
        maxH: 34,
        color: 0xc29b68,
        opacity: 0.68,
        jagged: 0.45,
        seed: 7.2,
      });
      mesas.position.z = centerZ;
      group.add(mesas);
      disposables.push(mesas.geometry, mesas.material as THREE.Material);
      break;
    }
    case "crystal-crater": {
      const crags = buildHorizonRidgeRing({
        radius: 290,
        baseY: -10,
        minH: 18,
        maxH: 58,
        color: 0x132b34,
        opacity: 0.82,
        jagged: 0.85,
        seed: 8.6,
      });
      crags.position.z = centerZ;
      group.add(crags);
      disposables.push(crags.geometry, crags.material as THREE.Material);
      break;
    }
    case "industrial-dusk":
    case "zombie-eclipse": {
      const ridge = buildHorizonRidgeRing({
        radius: 230,
        baseY: -6,
        minH: 12,
        maxH: 32,
        color: preset === "zombie-eclipse" ? 0x0d1f26 : 0x182a42,
        opacity: 0.8,
        jagged: 0.65,
        seed: preset === "zombie-eclipse" ? 11.1 : 6.4,
      });
      ridge.position.z = centerZ;
      ridge.name = "atmosphere-dark-ridge";
      group.add(ridge);
      disposables.push(ridge.geometry, ridge.material as THREE.Material);
      break;
    }
    case "boss-cathedral":
    case "boss-scrap":
    case "boss-robot":
    case "boss-dragon":
    case "boss-kraken": {
      const colorMap: Record<string, number> = {
        "boss-cathedral": 0x1f1930,
        "boss-scrap": 0x122618,
        "boss-robot": 0x112038,
        "boss-dragon": 0x38130b,
        "boss-kraken": 0x0b2230,
      };
      const crags = buildHorizonRidgeRing({
        radius: 290,
        baseY: -10,
        minH: 16,
        maxH: 54,
        color: colorMap[preset] ?? 0x1b2230,
        opacity: 0.82,
        jagged: 0.82,
        seed: 9.4,
      });
      crags.position.z = centerZ;
      group.add(crags);
      disposables.push(crags.geometry, crags.material as THREE.Material);
      break;
    }
    case "sunny-countryside": {
      const hills = buildHorizonRidgeRing({
        radius: 340,
        baseY: hy,
        minH: 14,
        maxH: 36,
        color: 0x6b9268,
        opacity: 0.45,
        jagged: 0.22,
        seed: 1.9,
      });
      hills.position.z = centerZ;
      group.add(hills);
      disposables.push(hills.geometry, hills.material as THREE.Material);
      break;
    }
    case "voxel-forest":
      animatedClouds = buildVoxelClouds(group, disposables, 0xffffff, 0.86);
      break;
    case "voxel-desert":
      animatedClouds = buildVoxelClouds(group, disposables, 0xfff5dc, 0.65);
      break;
    case "voxel-ice":
      animatedClouds = buildVoxelClouds(group, disposables, 0xd8f0ff, 0.72);
      break;
    case "voxel-lava":
      animatedClouds = buildVoxelClouds(group, disposables, 0x5c241c, 0.78);
      break;
  }

  scene.add(group);

  return {
    group,
    update(dt: number) {
      if (skyUniforms) skyUniforms.uTime.value += dt;
      if (animatedClouds) {
        animatedClouds.position.x = Math.sin((skyUniforms?.uTime.value ?? 0) * 0.04) * 14;
      }
    },
    dispose() {
      scene.remove(group);
      for (const d of disposables) d.dispose();
      disposables.length = 0;
    },
  };
}
