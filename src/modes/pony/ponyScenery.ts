import * as THREE from "three";
import { createHorizonCylinder, loadArenaTexture } from "../arena/proArenaAssets";
import {
  getArenaSandTextures,
  getBirchBarkTextures,
  getFaluRedPlankTextures,
  getMeadowGrassTextures,
  getRusticWoodTextures,
  getSoftGlowTexture,
} from "../shared/proceduralTextures";

export type EquestrianHorizonVariant = "nordic-farm" | "equestrian-arena" | "gallop-meadow";

const HORIZON_URLS: Record<EquestrianHorizonVariant, string> = {
  "nordic-farm": "/assets/arenas/nordic-farm-horizon.webp",
  "equestrian-arena": "/assets/arenas/equestrian-arena-horizon.webp",
  "gallop-meadow": "/assets/arenas/gallop-meadow-horizon.webp",
};

/** Photorealistic 360° Nordic equestrian panorama mounted on a seamless mirrored cylinder. */
export function createEquestrianHorizon(
  variant: EquestrianHorizonVariant,
  opts: {
    radius?: number;
    height?: number;
    bottomY?: number;
    centerX?: number;
    centerZ?: number;
    rotationY?: number;
    repeatX?: number;
  } = {},
): THREE.Mesh {
  return createHorizonCylinder({
    url: HORIZON_URLS[variant],
    radius: opts.radius ?? 215,
    height: opts.height ?? 168,
    bottomY: opts.bottomY ?? -34,
    centerX: opts.centerX ?? 0,
    centerZ: opts.centerZ ?? 0,
    repeatX: opts.repeatX ?? 2,
    fallbackColor: 0x9bc7e8,
    fog: false,
    rotationY: opts.rotationY ?? Math.PI * 0.5,
  });
}

/** Photorealistic sunlit Scandinavian meadow grass PBR material (16x anisotropy, headless-Node safe). */
export function createPastureGroundMaterial(
  repeatX: number,
  repeatY: number,
  tint = 0xbff47a,
): THREE.MeshStandardMaterial {
  const map = loadArenaTexture("/assets/arenas/pasture-grass-pro.webp", { repeatX, repeatY });
  const proc = getMeadowGrassTextures();
  let bumpMap: THREE.CanvasTexture | undefined;
  if (proc?.bumpMap) {
    bumpMap = proc.bumpMap.clone();
    bumpMap.repeat.set(repeatX, repeatY);
    bumpMap.needsUpdate = true;
  }
  return new THREE.MeshStandardMaterial({
    color: map ? tint : 0x5aa643,
    ...(map ? { map } : {}),
    ...(bumpMap ? { bumpMap, bumpScale: 0.042 } : {}),
    roughness: 0.88,
    metalness: 0.02,
    envMapIntensity: 0.62,
  });
}

/** Photorealistic groomed quartz/fiber riding-arena sand PBR material (16x anisotropy, headless-Node safe). */
export function createArenaSandMaterial(
  repeatX: number,
  repeatY: number,
  tint = 0xffedd2,
): THREE.MeshStandardMaterial {
  const map = loadArenaTexture("/assets/arenas/arena-sand-pro.webp", { repeatX, repeatY });
  const proc = getArenaSandTextures();
  let bumpMap: THREE.CanvasTexture | undefined;
  if (proc?.bumpMap) {
    bumpMap = proc.bumpMap.clone();
    bumpMap.repeat.set(repeatX, repeatY);
    bumpMap.needsUpdate = true;
  }
  return new THREE.MeshStandardMaterial({
    color: map ? tint : 0xe4c792,
    ...(map ? { map } : {}),
    ...(bumpMap ? { bumpMap, bumpScale: 0.05 } : {}),
    roughness: 0.86,
    metalness: 0.01,
    envMapIntensity: 0.52,
  });
}

function seeded(seed: number): () => number {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Procedural Swedish terracotta clay roof-tile PBR texture (headless-Node safe). */
let cachedRoofTex: { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } | null | undefined;
function getTerracottaRoofTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } | null {
  if (cachedRoofTex !== undefined) return cachedRoofTex;
  if (typeof document === "undefined") {
    cachedRoofTex = null;
    return null;
  }
  const w = 256;
  const h = 256;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  const bc = document.createElement("canvas");
  bc.width = w;
  bc.height = h;
  const bctx = bc.getContext("2d");
  if (!ctx || !bctx || typeof ctx.createLinearGradient !== "function" || !ctx.createLinearGradient(0, 0, 1, 0)) {
    cachedRoofTex = null;
    return null;
  }

  ctx.fillStyle = "#b04824";
  ctx.fillRect(0, 0, w, h);
  bctx.fillStyle = "#808080";
  bctx.fillRect(0, 0, w, h);

  const cols = 12;
  const rows = 8;
  const cw = w / cols;
  const rh = h / rows;
  const rand = seeded(777);

  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      const x = col * cw;
      const y = r * rh;
      const shade = Math.round((rand() - 0.5) * 18);
      const red = Math.min(255, Math.max(0, 184 + shade));
      const grn = Math.min(255, Math.max(0, 78 + Math.round(shade * 0.6)));
      const blu = Math.min(255, Math.max(0, 38 + Math.round(shade * 0.4)));

      // Curved barrel-tile highlight across each tile column
      const grad = ctx.createLinearGradient(x, y, x + cw, y);
      grad.addColorStop(0, `rgb(${Math.max(0, red - 34)},${Math.max(0, grn - 20)},${Math.max(0, blu - 10)})`);
      grad.addColorStop(0.35, `rgb(${Math.min(255, red + 22)},${Math.min(255, grn + 14)},${Math.min(255, blu + 8)})`);
      grad.addColorStop(0.75, `rgb(${red},${grn},${blu})`);
      grad.addColorStop(1, `rgb(${Math.max(0, red - 42)},${Math.max(0, grn - 24)},${Math.max(0, blu - 14)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, cw, rh - 1.5);

      // Horizontal overlap shadow at bottom of each tile course
      ctx.fillStyle = "rgba(42, 16, 8, 0.48)";
      ctx.fillRect(x, y + rh - 2.5, cw, 2.5);

      // Matching bump ridge
      const bgrad = bctx.createLinearGradient(x, y, x + cw, y);
      bgrad.addColorStop(0, "#404040");
      bgrad.addColorStop(0.42, "#e8e8e8");
      bgrad.addColorStop(1, "#303030");
      bctx.fillStyle = bgrad;
      bctx.fillRect(x, y, cw, rh - 2);
      bctx.fillStyle = "#181818";
      bctx.fillRect(x, y + rh - 2.5, cw, 2.5);
    }
  }

  const map = new THREE.CanvasTexture(c);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(4.5, 2.2);
  map.colorSpace = THREE.SRGBColorSpace;
  map.userData = { shared: true };

  const bumpMap = new THREE.CanvasTexture(bc);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(4.5, 2.2);
  bumpMap.userData = { shared: true };

  cachedRoofTex = { map, bumpMap };
  return cachedRoofTex;
}

// Shared cached materials so instanced/repeated trees & barns stay lightweight on GPU memory
let sharedCache: {
  oakTrunk: THREE.MeshStandardMaterial;
  birchTrunk: THREE.MeshStandardMaterial;
  pineTrunk: THREE.MeshStandardMaterial;
  oakLeaves: THREE.MeshStandardMaterial[];
  birchLeaves: THREE.MeshStandardMaterial[];
  appleLeaves: THREE.MeshStandardMaterial[];
  spruceMats: THREE.MeshStandardMaterial[];
  faluPlank: THREE.MeshStandardMaterial;
  whiteTrim: THREE.MeshStandardMaterial;
  roofTile: THREE.MeshStandardMaterial;
  darkTimber: THREE.MeshStandardMaterial;
  rusticWood: THREE.MeshStandardMaterial;
  windowGlow: THREE.MeshStandardMaterial;
  lanternGlow: THREE.MeshStandardMaterial;
  brassMat: THREE.MeshStandardMaterial;
  goldApple: THREE.MeshStandardMaterial;
  redApple: THREE.MeshStandardMaterial;
  leafAccent: THREE.MeshStandardMaterial;
  hayGold: THREE.MeshStandardMaterial;
} | null = null;

function getMaterials() {
  if (sharedCache) return sharedCache;
  const woodTex = getRusticWoodTextures();
  const birchTex = getBirchBarkTextures();
  const faluTex = getFaluRedPlankTextures();
  const roofTex = getTerracottaRoofTextures();

  const oakTrunk = new THREE.MeshStandardMaterial({
    color: woodTex ? 0x9e7d5c : 0x69482a,
    ...(woodTex ? { map: woodTex.map, ...(woodTex.bumpMap ? { bumpMap: woodTex.bumpMap, bumpScale: 0.06 } : {}) } : {}),
    roughness: 0.9,
  });

  const birchTrunk = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    ...(birchTex ? { map: birchTex.map } : { color: 0xf0ece2 }),
    roughness: 0.76,
  });

  const pineTrunk = new THREE.MeshStandardMaterial({
    color: woodTex ? 0x7d5d42 : 0x543820,
    ...(woodTex ? { map: woodTex.map, ...(woodTex.bumpMap ? { bumpMap: woodTex.bumpMap, bumpScale: 0.07 } : {}) } : {}),
    roughness: 0.92,
  });

  const foliageMap = loadArenaTexture("/assets/arenas/pasture-grass-pro.webp", { repeatX: 2.8, repeatY: 2.8 });
  const grassBump = getMeadowGrassTextures()?.bumpMap;
  const leafTex = {
    ...(foliageMap ? { map: foliageMap } : {}),
    ...(grassBump ? { bumpMap: grassBump, bumpScale: 0.12 } : {}),
  };

  // Warmer golden-hour sunlit Scandinavian foliage palettes (deep emerald core -> golden sunlit tips)
  const oakLeaves = [
    new THREE.MeshStandardMaterial({ color: foliageMap ? 0x5f7f48 : 0x2a5824, roughness: 0.92, envMapIntensity: 0.65, ...leafTex }),
    new THREE.MeshStandardMaterial({ color: foliageMap ? 0x7ca158 : 0x3f7830, roughness: 0.9, envMapIntensity: 0.72, ...leafTex }),
    new THREE.MeshStandardMaterial({ color: foliageMap ? 0x9ec06c : 0x58943a, roughness: 0.87, envMapIntensity: 0.78, ...leafTex }),
    new THREE.MeshStandardMaterial({ color: foliageMap ? 0xc2d882 : 0x76ad44, roughness: 0.84, envMapIntensity: 0.82, ...leafTex }),
  ];

  const birchLeaves = [
    new THREE.MeshStandardMaterial({ color: foliageMap ? 0x86ab62 : 0x488836, roughness: 0.89, envMapIntensity: 0.72, ...leafTex }),
    new THREE.MeshStandardMaterial({ color: foliageMap ? 0xa9c976 : 0x67a642, roughness: 0.86, envMapIntensity: 0.78, ...leafTex }),
    new THREE.MeshStandardMaterial({ color: foliageMap ? 0xcce08e : 0x8bc050, roughness: 0.84, envMapIntensity: 0.84, ...leafTex }),
  ];

  const appleLeaves = [
    new THREE.MeshStandardMaterial({ color: foliageMap ? 0x62894a : 0x2c6028, roughness: 0.9, envMapIntensity: 0.7, ...leafTex }),
    new THREE.MeshStandardMaterial({ color: foliageMap ? 0x82ab5e : 0x428234, roughness: 0.88, envMapIntensity: 0.75, ...leafTex }),
    new THREE.MeshStandardMaterial({ color: foliageMap ? 0xa6c872 : 0x62a040, roughness: 0.85, envMapIntensity: 0.8, ...leafTex }),
  ];

  const spruceMats = [
    new THREE.MeshStandardMaterial({ color: foliageMap ? 0x40623e : 0x1a4022, roughness: 0.93, envMapIntensity: 0.56, ...leafTex }),
    new THREE.MeshStandardMaterial({ color: foliageMap ? 0x50764a : 0x24522c, roughness: 0.9, envMapIntensity: 0.62, ...leafTex }),
    new THREE.MeshStandardMaterial({ color: foliageMap ? 0x678e58 : 0x326638, roughness: 0.87, envMapIntensity: 0.68, ...leafTex }),
  ];

  const faluPlank = new THREE.MeshStandardMaterial({
    color: faluTex ? 0xffffff : 0xa52a22,
    ...(faluTex ? { map: faluTex.map, ...(faluTex.bumpMap ? { bumpMap: faluTex.bumpMap, bumpScale: 0.06 } : {}) } : {}),
    roughness: 0.8,
    metalness: 0.03,
  });

  const whiteTrim = new THREE.MeshStandardMaterial({
    color: 0xf9f5ec,
    ...(woodTex?.bumpMap ? { bumpMap: woodTex.bumpMap, bumpScale: 0.02 } : {}),
    roughness: 0.64,
  });

  const roofTile = new THREE.MeshStandardMaterial({
    color: roofTex ? 0xf6ece4 : 0xb54b26,
    ...(roofTex ? { map: roofTex.map, bumpMap: roofTex.bumpMap, bumpScale: 0.075 } : {}),
    roughness: 0.76,
    metalness: 0.06,
    envMapIntensity: 0.65,
  });

  const darkTimber = new THREE.MeshStandardMaterial({
    color: woodTex ? 0x8a6444 : 0x5c3c20,
    ...(woodTex ? { map: woodTex.map, ...(woodTex.bumpMap ? { bumpMap: woodTex.bumpMap, bumpScale: 0.05 } : {}) } : {}),
    roughness: 0.8,
  });

  const rusticWood = new THREE.MeshStandardMaterial({
    color: woodTex ? 0xd2b490 : 0x8c5e34,
    ...(woodTex ? { map: woodTex.map, ...(woodTex.bumpMap ? { bumpMap: woodTex.bumpMap, bumpScale: 0.05 } : {}) } : {}),
    roughness: 0.8,
  });

  const windowGlow = new THREE.MeshStandardMaterial({
    color: 0xffe6a8,
    emissive: 0xffba4e,
    emissiveIntensity: 1.25,
    roughness: 0.22,
    metalness: 0.08,
  });

  const lanternGlow = new THREE.MeshStandardMaterial({
    color: 0xfff2c4,
    emissive: 0xffc85c,
    emissiveIntensity: 1.75,
    roughness: 0.18,
  });

  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xc8993e,
    roughness: 0.28,
    metalness: 0.86,
  });

  const goldApple = new THREE.MeshStandardMaterial({
    color: 0xffd54a,
    emissive: 0xffa812,
    emissiveIntensity: 1.15,
    roughness: 0.18,
    metalness: 0.74,
  });

  const redApple = new THREE.MeshStandardMaterial({
    color: 0xdc2f27,
    emissive: 0x450805,
    emissiveIntensity: 0.2,
    roughness: 0.24,
    metalness: 0.08,
  });

  const leafAccent = new THREE.MeshStandardMaterial({
    color: 0x4fa438,
    roughness: 0.65,
  });

  const hayGold = new THREE.MeshStandardMaterial({
    color: 0xe6c15c,
    roughness: 0.92,
  });

  sharedCache = {
    oakTrunk,
    birchTrunk,
    pineTrunk,
    oakLeaves,
    birchLeaves,
    appleLeaves,
    spruceMats,
    faluPlank,
    whiteTrim,
    roofTile,
    darkTimber,
    rusticWood,
    windowGlow,
    lanternGlow,
    brassMat,
    goldApple,
    redApple,
    leafAccent,
    hayGold,
  };
  return sharedCache;
}

/** Smooth organic foliage puff geometry (no sharp faceted icosahedron look). */
function makeFoliagePuff(radius: number, seed: number): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(radius, 12, 9);
  const pAttr = geo.attributes.position as THREE.BufferAttribute;
  for (let vi = 0; vi < pAttr.count; vi++) {
    const vx = pAttr.getX(vi);
    const vy = pAttr.getY(vi);
    const vz = pAttr.getZ(vi);
    const wave =
      0.92 +
      0.11 * Math.sin(vx * 2.4 + vy * 1.9 + seed) +
      0.07 * Math.cos(vz * 2.7 - vy * 2.1 + seed * 1.3);
    pAttr.setXYZ(vi, vx * wave, vy * (0.86 + 0.14 * wave), vz * wave);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Multi-layered organic Scandinavian deciduous tree (oak, birch, or apple) with soft sunlit crown. */
export function buildOrganicDeciduousTree(
  variant: "oak" | "birch" | "apple" = "oak",
  seed = 1,
): { group: THREE.Group; apples: THREE.Mesh[] } {
  const m = getMaterials();
  const rand = seeded(seed + 17);
  const g = new THREE.Group();
  const apples: THREE.Mesh[] = [];

  const isBirch = variant === "birch";
  const isApple = variant === "apple";
  const trunkMat = isBirch ? m.birchTrunk : m.oakTrunk;
  const leafPalette = isBirch ? m.birchLeaves : isApple ? m.appleLeaves : m.oakLeaves;

  const trunkH = isBirch ? 4.0 + rand() * 0.7 : isApple ? 2.5 + rand() * 0.35 : 3.3 + rand() * 0.55;
  const baseR = isBirch ? 0.18 : isApple ? 0.27 : 0.32;
  const topR = baseR * 0.54;

  // Tapered main trunk with gentle organic lean
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(topR, baseR, trunkH, 9), trunkMat);
  trunk.position.y = trunkH * 0.5;
  trunk.rotation.z = (rand() - 0.5) * 0.06;
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  g.add(trunk);

  // Natural root flare grounding the trunk into the meadow
  const flare = new THREE.Mesh(new THREE.CylinderGeometry(baseR * 0.96, baseR * 1.5, 0.48, 9), trunkMat);
  flare.position.y = 0.22;
  g.add(flare);

  // 3-4 sculptural forked branches reaching into the canopy
  const branchCount = isBirch ? 3 : 4;
  for (let b = 0; b < branchCount; b++) {
    const ang = (b / branchCount) * Math.PI * 2 + rand() * 0.55;
    const bLen = isBirch ? 1.4 : 1.5;
    const branch = new THREE.Mesh(
      new THREE.CylinderGeometry(topR * 0.4, topR * 0.74, bLen, 7),
      trunkMat,
    );
    branch.position.set(Math.cos(ang) * 0.42, trunkH * 0.85, Math.sin(ang) * 0.42);
    branch.rotation.z = -Math.cos(ang) * 0.56;
    branch.rotation.x = Math.sin(ang) * 0.56;
    g.add(branch);
  }

  // 14-16 layered, overlapping foliage clusters (deep shade core -> lush mid -> golden sunlit crown)
  const canopyBaseY = trunkH * 0.92;
  const clusterSpecs: [number, number, number, number, number][] = isBirch
    ? [
        [0, 0.55, 0, 1.15, 0],
        [-0.95, 0.05, 0.35, 0.95, 0],
        [0.92, 0.15, -0.3, 0.92, 0],
        [0.1, -0.08, -0.82, 0.88, 0],
        [-0.25, 0.12, 0.88, 0.9, 1],
        [-0.78, 0.82, -0.45, 0.95, 1],
        [0.82, 0.85, 0.48, 0.92, 1],
        [-0.35, 1.25, 0.52, 0.88, 1],
        [0.42, 1.32, -0.42, 0.86, 2],
        [0.05, 1.78, 0.08, 0.96, 2],
        [-0.58, 1.72, -0.18, 0.76, 2],
        [0.52, 1.65, 0.25, 0.74, 2],
        [0.0, 2.32, -0.05, 0.68, 2],
        [-0.18, 0.45, 0.25, 0.82, 1],
      ]
    : isApple
      ? [
          [0, 0.5, 0, 1.35, 0],
          [-1.22, 0.08, 0.45, 1.05, 0],
          [1.18, 0.12, 0.38, 1.02, 0],
          [0.08, 0.05, -1.18, 1.0, 0],
          [-0.45, 0.02, 1.08, 0.98, 1],
          [0.65, 0.05, -0.95, 0.94, 0],
          [-0.92, 0.78, -0.58, 1.0, 1],
          [0.95, 0.82, -0.45, 0.98, 1],
          [-0.72, 0.92, 0.68, 0.94, 1],
          [0.72, 0.88, 0.72, 0.92, 1],
          [0.0, 1.35, 0.15, 1.06, 2],
          [-0.58, 1.48, -0.22, 0.84, 2],
          [0.56, 1.45, 0.28, 0.82, 2],
          [0.05, 1.82, -0.08, 0.78, 2],
        ]
      : [
          [0, 0.58, 0, 1.52, 0],
          [-1.35, 0.1, 0.48, 1.15, 0],
          [1.32, 0.16, -0.42, 1.12, 0],
          [0.12, 0.06, -1.28, 1.1, 0],
          [0.35, 0.08, 1.22, 1.08, 1],
          [-0.98, 0.25, -0.92, 1.02, 0],
          [1.02, 0.28, 0.88, 1.0, 1],
          [-0.92, 1.02, -0.48, 1.12, 1],
          [0.96, 1.08, 0.45, 1.08, 2],
          [-0.55, 1.12, 0.78, 1.02, 2],
          [0.58, 1.15, -0.74, 1.0, 2],
          [-0.12, 1.65, 0.12, 1.12, 3],
          [-0.72, 1.68, -0.18, 0.88, 2],
          [0.68, 1.72, 0.22, 0.86, 3],
          [0.02, 2.15, -0.04, 0.82, 3],
        ];

  const rotY = rand() * Math.PI * 2;
  const canopyGroup = new THREE.Group();
  canopyGroup.position.y = canopyBaseY;
  canopyGroup.rotation.y = rotY;

  for (let i = 0; i < clusterSpecs.length; i++) {
    const [cx, cy, cz, cr, matIdx] = clusterSpecs[i];
    const puffGeo = makeFoliagePuff(cr, seed + i * 2.1);
    const puff = new THREE.Mesh(
      puffGeo,
      leafPalette[matIdx % leafPalette.length],
    );
    puff.position.set(cx + (rand() - 0.5) * 0.18, cy + (rand() - 0.5) * 0.14, cz + (rand() - 0.5) * 0.18);
    puff.scale.set(1.08 + rand() * 0.14, 0.76 + rand() * 0.16, 1.06 + rand() * 0.14);
    puff.rotation.set(rand() * 2, rand() * 2, rand() * 2);
    puff.castShadow = i < 5;
    puff.receiveShadow = true;
    canopyGroup.add(puff);
  }

  // Glossy ruby & HDR-glowing golden apples with stems & tiny leaves on apple trees
  if (isApple) {
    for (let a = 0; a < 10; a++) {
      const ang = (a / 10) * Math.PI * 2 + rand() * 0.25;
      const dist = 1.92 + rand() * 0.34;
      const ay = -0.12 + (a % 3) * 0.52 + rand() * 0.18;
      const isGold = a % 2 === 0;
      const apple = new THREE.Mesh(
        new THREE.SphereGeometry(0.21, 12, 10),
        isGold ? m.goldApple : m.redApple,
      );
      apple.position.set(Math.cos(ang) * dist, ay, Math.sin(ang) * dist);
      // Tiny green leaf accent on each apple
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 5), m.leafAccent);
      leaf.scale.set(1.5, 0.35, 0.75);
      leaf.position.set(0.09, 0.2, 0);
      leaf.rotation.z = 0.45;
      apple.add(leaf);
      canopyGroup.add(apple);
      apples.push(apple);
    }
    // 2 sparkling fallen apples resting in the grass beneath the tree
    for (let f = 0; f < 2; f++) {
      const fang = rand() * Math.PI * 2;
      const fdist = 0.9 + rand() * 0.75;
      const fallen = new THREE.Mesh(
        new THREE.SphereGeometry(0.16, 10, 8),
        f === 0 ? m.goldApple : m.redApple,
      );
      fallen.position.set(Math.cos(fang) * fdist, 0.14, Math.sin(fang) * fdist);
      g.add(fallen);
    }
  }

  g.add(canopyGroup);
  return { group: g, apples };
}

/** Lush multi-bough Scandinavian spruce/pine tree with natural drooping branch silhouettes. */
export function buildNordicSpruce(seed = 1): THREE.Group {
  const m = getMaterials();
  const rand = seeded(seed + 101);
  const g = new THREE.Group();

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.28, 3.2, 8), m.pineTrunk);
  trunk.position.y = 1.6;
  trunk.castShadow = true;
  g.add(trunk);

  const tiers = 5;
  for (let t = 0; t < tiers; t++) {
    const frac = t / (tiers - 1);
    const tierY = 1.9 + t * 1.15;
    const radius = 2.15 * (1 - frac * 0.68) + (rand() - 0.5) * 0.1;
    const height = 1.85 - frac * 0.42;
    const mat = m.spruceMats[Math.min(m.spruceMats.length - 1, Math.floor(frac * 2.5))];

    // Soft central crown core
    const core = new THREE.Mesh(new THREE.ConeGeometry(radius * 0.78, height, 10), mat);
    core.position.y = tierY;
    core.rotation.y = rand() * Math.PI;
    core.castShadow = t < 3;
    core.receiveShadow = true;
    g.add(core);

    // Drooping radial bough clusters breaking up the rigid cone outline
    const boughs = t < 3 ? 6 : 5;
    const boughMat = m.spruceMats[Math.min(m.spruceMats.length - 1, Math.floor(frac * 2.4) + (t >= 3 ? 1 : 0))];
    for (let b = 0; b < boughs; b++) {
      const ang = (b / boughs) * Math.PI * 2 + t * 0.55 + rand() * 0.25;
      const boughR = radius * (0.44 + rand() * 0.08);
      const bough = new THREE.Mesh(new THREE.SphereGeometry(boughR, 8, 6), boughMat);
      bough.scale.set(1.15, 0.46, 0.92);
      const dist = radius * 0.52;
      bough.position.set(Math.cos(ang) * dist, tierY - height * 0.28 + (rand() - 0.5) * 0.12, Math.sin(ang) * dist);
      bough.rotation.y = -ang;
      bough.rotation.z = -0.26;
      bough.receiveShadow = true;
      g.add(bough);
    }
  }

  // Slender sunlit spruce spire tip
  const spire = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.35, 8), m.spruceMats[2]);
  spire.position.y = 1.9 + tiers * 1.12;
  g.add(spire);
  return g;
}

/** Lush white wooden planter box overflowing with layered foliage & bright summer blossoms. */
export function buildFlowerBox(width = 1.5, seed = 1): THREE.Group {
  const m = getMaterials();
  const rand = seeded(seed + 303);
  const g = new THREE.Group();

  const box = new THREE.Mesh(new THREE.BoxGeometry(width, 0.34, 0.44), m.whiteTrim);
  box.position.y = 0.17;
  box.castShadow = true;
  box.receiveShadow = true;
  g.add(box);

  // Decorative base plinth + top molded lip
  const base = new THREE.Mesh(new THREE.BoxGeometry(width + 0.06, 0.06, 0.48), m.whiteTrim);
  base.position.y = 0.03;
  const lip = new THREE.Mesh(new THREE.BoxGeometry(width + 0.1, 0.07, 0.52), m.whiteTrim);
  lip.position.y = 0.35;
  g.add(base, lip);

  const count = Math.max(5, Math.round(width * 5.2));
  const bloomColors = [0xff5c8a, 0xffd23f, 0xffffff, 0xc084fc, 0xff8a3d, 0x62c8ff];
  const centerMat = new THREE.MeshStandardMaterial({ color: 0xffd23f, roughness: 0.4 });
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count - 0.5;
    const fx = t * (width - 0.14);
    const bush = new THREE.Mesh(
      new THREE.SphereGeometry(0.19 + rand() * 0.05, 8, 6),
      m.oakLeaves[1 + (i % 2)],
    );
    bush.position.set(fx, 0.44, (rand() - 0.5) * 0.14);
    bush.scale.set(1.18, 0.72, 1.05);
    g.add(bush);

    const col = bloomColors[(i + seed) % bloomColors.length];
    const bloom = new THREE.Mesh(
      new THREE.SphereGeometry(0.095, 8, 6),
      new THREE.MeshStandardMaterial({ color: col, roughness: 0.42 }),
    );
    bloom.scale.set(1.15, 0.65, 1.15);
    bloom.position.set(fx + (rand() - 0.5) * 0.08, 0.56 + rand() * 0.08, (rand() - 0.5) * 0.16);
    g.add(bloom);

    if (col === 0xffffff || col === 0xff5c8a) {
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.036, 6, 5), centerMat);
      dot.position.set(bloom.position.x, bloom.position.y + 0.045, bloom.position.z);
      g.add(dot);
    }
  }
  return g;
}

/**
 * Authentic Swedish Falu-red wooden barn/stable with plank PBR siding,
 * crisp white corner trims (knutar), terracotta clay-tiled pitched gable roof with overhang,
 * white cupola & brass weathervane, hayloft gable window, warm glowing windows,
 * X-braced double doors, brass lanterns, & flower boxes.
 */
export function buildFaluBarn(
  opts: { isSpa?: boolean; warmGlow?: boolean; width?: number; height?: number; depth?: number } = {},
): THREE.Group {
  const m = getMaterials();
  const g = new THREE.Group();
  const W = opts.width ?? (opts.isSpa ? 13.5 : 10.2);
  const H = opts.height ?? (opts.isSpa ? 4.8 : 4.6);
  const D = opts.depth ?? (opts.isSpa ? 7.4 : 6.4);
  const roofH = H * 0.66;

  // Granite stone foundation plinth
  const plinth = new THREE.Mesh(
    new THREE.BoxGeometry(W + 0.28, 0.44, D + 0.28),
    new THREE.MeshStandardMaterial({ color: 0x7d7972, roughness: 0.92 }),
  );
  plinth.position.y = 0.22;
  plinth.receiveShadow = true;
  g.add(plinth);

  // Main Falu-red plank body
  const body = new THREE.Mesh(new THREE.BoxGeometry(W, H, D), m.faluPlank);
  body.position.y = H * 0.5 + 0.32;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  // Crisp white Swedish corner boards ("knutar")
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const corner = new THREE.Mesh(new THREE.BoxGeometry(0.28, H + 0.08, 0.28), m.whiteTrim);
      corner.position.set(sx * (W * 0.5 + 0.02), H * 0.5 + 0.32, sz * (D * 0.5 + 0.02));
      g.add(corner);
    }
  }

  // Terracotta clay-tiled pitched gable roof (2 sloped planes + overhangs + white bargeboards + ridge cap)
  const halfD = D * 0.5 + 0.72;
  const slopeLen = Math.hypot(halfD, roofH);
  const slopeAng = Math.atan2(roofH, halfD);
  for (const side of [-1, 1]) {
    const slope = new THREE.Mesh(new THREE.BoxGeometry(W + 1.2, 0.22, slopeLen), m.roofTile);
    slope.position.set(0, H + 0.32 + roofH * 0.5, side * halfD * 0.5);
    slope.rotation.x = side * slopeAng;
    slope.castShadow = true;
    slope.receiveShadow = true;
    g.add(slope);

    // Crisp white fascia trim along eaves
    const eave = new THREE.Mesh(new THREE.BoxGeometry(W + 1.28, 0.18, 0.14), m.whiteTrim);
    eave.position.set(0, H + 0.26, side * (D * 0.5 + 0.68));
    g.add(eave);

    // White gable bargeboards ("vindskivor") along left & right roof edges
    for (const sx of [-1, 1]) {
      const barge = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.26, slopeLen + 0.08), m.whiteTrim);
      barge.position.set(sx * (W * 0.5 + 0.58), H + 0.32 + roofH * 0.5, side * halfD * 0.5);
      barge.rotation.x = side * slopeAng;
      g.add(barge);
    }
  }

  // Terracotta-capped white ridge beam
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(W + 1.3, 0.26, 0.3), m.whiteTrim);
  ridge.position.set(0, H + 0.32 + roofH + 0.06, 0);
  g.add(ridge);

  // Side gable end triangles
  const gableShape = new THREE.Shape();
  gableShape.moveTo(-D * 0.5, 0);
  gableShape.lineTo(D * 0.5, 0);
  gableShape.lineTo(0, roofH);
  gableShape.closePath();
  const gableGeo = new THREE.ShapeGeometry(gableShape);
  for (const sx of [-1, 1]) {
    const gable = new THREE.Mesh(gableGeo, m.faluPlank);
    gable.position.set(sx * (W * 0.5 + 0.01), H + 0.32, 0);
    gable.rotation.y = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
    g.add(gable);
  }

  // Traditional Swedish white ridge cupola + brass spire finial
  const cupolaY = H + 0.32 + roofH;
  const cupolaBase = new THREE.Mesh(new THREE.BoxGeometry(1.55, 1.15, 1.55), m.whiteTrim);
  cupolaBase.position.set(0, cupolaY + 0.45, 0);
  cupolaBase.castShadow = true;
  const cupolaWin = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.52, 0.85), m.darkTimber);
  cupolaWin.position.set(0, cupolaY + 0.55, 0);
  const cupolaWin2 = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.52, 1.62), m.darkTimber);
  cupolaWin2.position.set(0, cupolaY + 0.55, 0);
  const cupolaRoof = new THREE.Mesh(new THREE.ConeGeometry(1.32, 1.05, 4), m.roofTile);
  cupolaRoof.position.set(0, cupolaY + 1.52, 0);
  cupolaRoof.rotation.y = Math.PI / 4;
  cupolaRoof.castShadow = true;
  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.04, 0.85, 6), m.brassMat);
  spire.position.set(0, cupolaY + 2.28, 0);
  const vane = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.14, 0.04), m.brassMat);
  vane.position.set(0.08, cupolaY + 2.52, 0);
  g.add(cupolaBase, cupolaWin, cupolaWin2, cupolaRoof, spire, vane);

  // Cute front roof hayloft dormer with golden hay peeking out
  const dormerY = H + 0.32 + roofH * 0.46;
  const dormerZ = halfD * 0.46;
  const dormerBox = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.35, 1.5), m.faluPlank);
  dormerBox.position.set(0, dormerY, dormerZ);
  dormerBox.castShadow = true;
  const dormerFrame = new THREE.Mesh(new THREE.BoxGeometry(1.42, 1.02, 0.14), m.whiteTrim);
  dormerFrame.position.set(0, dormerY - 0.02, dormerZ + 0.72);
  const dormerInner = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.78, 0.16), m.darkTimber);
  dormerInner.position.set(0, dormerY - 0.02, dormerZ + 0.74);
  const hayTuft = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.32, 0.24), m.hayGold);
  hayTuft.position.set(0, dormerY - 0.22, dormerZ + 0.8);
  const dormerRoof = new THREE.Mesh(new THREE.ConeGeometry(1.7, 0.88, 4), m.roofTile);
  dormerRoof.position.set(0, dormerY + 1.02, dormerZ + 0.08);
  dormerRoof.rotation.y = Math.PI / 4;
  dormerRoof.scale.set(1.15, 1, 0.95);
  g.add(dormerBox, dormerFrame, dormerInner, hayTuft, dormerRoof);

  // Double wooden barn doors with white frame, X-bracing & brass handles on front (+Z)
  const frontZ = D * 0.5 + 0.04;
  const doorW = 2.65;
  const doorH = 3.15;
  const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(doorW + 0.36, doorH + 0.24, 0.14), m.whiteTrim);
  doorFrame.position.set(0, doorH * 0.5 + 0.34, frontZ);
  g.add(doorFrame);

  const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(doorW, doorH, 0.16), m.darkTimber);
  doorPanel.position.set(0, doorH * 0.5 + 0.32, frontZ + 0.02);
  g.add(doorPanel);

  // Center seam + X-braces + brass handles
  const seam = new THREE.Mesh(new THREE.BoxGeometry(0.08, doorH, 0.19), m.whiteTrim);
  seam.position.set(0, doorH * 0.5 + 0.32, frontZ + 0.03);
  g.add(seam);
  for (const sx of [-0.66, 0.66]) {
    for (const rot of [0.58, -0.58]) {
      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.88, 0.08), m.whiteTrim);
      brace.position.set(sx, doorH * 0.5 + 0.32, frontZ + 0.11);
      brace.rotation.z = rot;
      g.add(brace);
    }
    const handle = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), m.brassMat);
    handle.position.set(sx * 0.25, 1.75, frontZ + 0.15);
    g.add(handle);
  }

  // Framed 4-pane windows with warm golden HDR glow + lush flower boxes underneath
  const winOffsets = opts.isSpa ? [-4.4, 4.4] : [-3.25, 3.25];
  const winMat = opts.warmGlow !== false ? m.windowGlow : new THREE.MeshStandardMaterial({ color: 0xfff3d4, roughness: 0.35 });
  for (let i = 0; i < winOffsets.length; i++) {
    const wx = winOffsets[i];
    const wy = H * 0.56 + 0.36;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.78, 1.48, 0.14), m.whiteTrim);
    frame.position.set(wx, wy, frontZ);
    const pane = new THREE.Mesh(new THREE.BoxGeometry(1.44, 1.14, 0.16), winMat);
    pane.position.set(wx, wy, frontZ + 0.02);
    const barV = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.22, 0.19), m.whiteTrim);
    barV.position.set(wx, wy, frontZ + 0.03);
    const barH = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.09, 0.19), m.whiteTrim);
    barH.position.set(wx, wy, frontZ + 0.03);
    g.add(frame, pane, barV, barH);

    const fbox = buildFlowerBox(1.8, i * 11 + 5);
    fbox.position.set(wx, wy - 1.0, frontZ + 0.24);
    g.add(fbox);
  }

  // Warm brass lanterns flanking the barn door (catching UnrealBloomPass!)
  const glowTex = getSoftGlowTexture();
  for (const sx of [-1.88, 1.88]) {
    const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.36), m.brassMat);
    bracket.position.set(sx, 3.28, frontZ + 0.18);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.16, 6), m.brassMat);
    cap.position.set(sx, 3.19, frontZ + 0.32);
    const bulb = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.09, 0.26, 8), m.lanternGlow);
    bulb.position.set(sx, 3.01, frontZ + 0.32);
    g.add(bracket, cap, bulb);

    if (glowTex) {
      const halo = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: glowTex,
          color: 0xffd27a,
          transparent: true,
          opacity: 0.48,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      halo.position.set(sx, 3.01, frontZ + 0.38);
      halo.scale.set(1.85, 1.85, 1);
      g.add(halo);
    }
  }

  // Cozy terracotta-roofed timber spa awning/porch + warm festoon string lights for PonySpaMode
  if (opts.isSpa) {
    const awning = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.18, 1.85), m.roofTile);
    awning.position.set(0, 3.96, frontZ + 0.88);
    awning.rotation.x = 0.24;
    awning.castShadow = true;
    const awningTrim = new THREE.Mesh(new THREE.BoxGeometry(5.72, 0.14, 0.12), m.whiteTrim);
    awningTrim.position.set(0, 3.74, frontZ + 1.76);
    g.add(awning, awningTrim);

    for (const sx of [-2.45, 2.45]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.2, 3.72, 0.2), m.whiteTrim);
      post.position.set(sx, 1.86, frontZ + 1.62);
      post.castShadow = true;
      g.add(post);
    }

    // Warm golden festoon string bulbs along the porch eaves
    for (let b = 0; b < 7; b++) {
      const bx = -2.1 + b * 0.7;
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 6), m.lanternGlow);
      bulb.position.set(bx, 3.58 - Math.sin((b / 6) * Math.PI) * 0.12, frontZ + 1.72);
      g.add(bulb);
    }
  }

  return g;
}

/**
 * Multi-ring atmospheric rolling Scandinavian hills so there is ZERO harsh horizon line
 * or floating floor edge; blends seamlessly into sky-countryside-golden.webp & golden fog.
 */
export function buildSunlitHills(radius = 56): THREE.Group {
  const g = new THREE.Group();
  const grassTex = getMeadowGrassTextures();

  // Ring 1: Near sunlit emerald meadow hills
  const nearPalette = [0x4f903c, 0x5c9d43, 0x458237, 0x64a348];
  for (let i = 0; i < 16; i++) {
    const ang = (i / 16) * Math.PI * 2;
    const dist = radius + 16 + (i % 3) * 8;
    const r = 19 + (i % 4) * 5;
    const mat = new THREE.MeshStandardMaterial({
      color: nearPalette[i % nearPalette.length],
      ...(grassTex?.bumpMap ? { bumpMap: grassTex.bumpMap, bumpScale: 0.03 } : {}),
      roughness: 0.92,
    });
    const hill = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 12), mat);
    hill.scale.set(1.8, 0.3 + (i % 3) * 0.08, 1.35);
    hill.position.set(Math.cos(ang) * dist, -r * 0.17, Math.sin(ang) * dist - 10);
    hill.receiveShadow = true;
    g.add(hill);
  }

  // Ring 2: Distant atmospheric blue-sage forest ridges fading into warm golden horizon fog
  const farPalette = [0x587f5a, 0x648a62, 0x4e7454];
  for (let i = 0; i < 12; i++) {
    const ang = ((i + 0.5) / 12) * Math.PI * 2;
    const dist = radius + 54 + (i % 2) * 16;
    const r = 32 + (i % 3) * 8;
    const hill = new THREE.Mesh(
      new THREE.SphereGeometry(r, 16, 10),
      new THREE.MeshStandardMaterial({
        color: farPalette[i % farPalette.length],
        roughness: 0.96,
      }),
    );
    hill.scale.set(2.1, 0.36 + (i % 3) * 0.07, 1.5);
    hill.position.set(Math.cos(ang) * dist, -r * 0.18, Math.sin(ang) * dist - 14);
    g.add(hill);
  }

  return g;
}

/** Crafted wooden paddock fence run with beveled post caps and mortised double rails. */
export function buildWoodFenceRun(
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  style: "white" | "rustic" = "white",
  postSpacing = 3.8,
): THREE.Group {
  const m = getMaterials();
  const mat = style === "white" ? m.whiteTrim : m.rusticWood;
  const g = new THREE.Group();
  const len = Math.hypot(x2 - x1, z2 - z1);
  const segments = Math.max(1, Math.round(len / postSpacing));
  const angle = Math.atan2(x2 - x1, z2 - z1);

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const px = x1 + (x2 - x1) * t;
    const pz = z1 + (z2 - z1) * t;
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.24, 0.16), mat);
    post.position.set(px, 0.62, pz);
    post.castShadow = true;
    post.receiveShadow = true;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.08, 0.22), mat);
    cap.position.set(px, 1.27, pz);
    g.add(post, cap);
  }

  for (const ry of [0.46, 0.96]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, len), mat);
    rail.position.set((x1 + x2) * 0.5, ry, (z1 + z2) * 0.5);
    rail.rotation.y = angle;
    rail.castShadow = true;
    rail.receiveShadow = true;
    g.add(rail);
  }
  return g;
}

/** Festive Swedish equestrian bunting garland strung between two posts. */
export function buildPennantGarland(
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  height = 2.6,
  sag = 0.55,
  palette: number[] = [0x006aa7, 0xfecc02, 0xff6b9d, 0xffffff, 0x52c4ff],
): THREE.Group {
  const g = new THREE.Group();
  const len = Math.hypot(x2 - x1, z2 - z1);
  const count = Math.max(5, Math.round(len / 1.05));
  const angle = Math.atan2(x2 - x1, z2 - z1);
  const flagGeo = new THREE.ConeGeometry(0.22, 0.44, 3);
  const mats = palette.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.5, side: THREE.DoubleSide }));

  for (let i = 1; i < count; i++) {
    const t = i / count;
    const px = x1 + (x2 - x1) * t;
    const pz = z1 + (z2 - z1) * t;
    const py = height - Math.sin(t * Math.PI) * sag;
    const flag = new THREE.Mesh(flagGeo, mats[i % mats.length]);
    flag.position.set(px, py - 0.18, pz);
    flag.rotation.x = Math.PI;
    flag.rotation.y = angle + Math.PI / 2;
    g.add(flag);
  }
  return g;
}

/** Delicate instanced Scandinavian wildflowers (daisies, buttercups, clover) clustered in natural meadow drifts. */
export function buildWildflowerMeadow(opts: {
  count?: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  excludeRect?: { minX: number; maxX: number; minZ: number; maxZ: number };
  seed?: number;
  /** Flat discs nearer than this z read as stray golf balls; skip them (near the camera). */
  dropAboveZ?: number;
}): THREE.Group {
  const rand = seeded(opts.seed ?? 99);
  const g = new THREE.Group();
  const count = Math.round((opts.count ?? 160) * 1.6);

  const palette = [
    new THREE.Color(0xfffdf2), // Swedish daisy
    new THREE.Color(0xfffdf2), // Swedish daisy
    new THREE.Color(0xffde4a), // golden buttercup
    new THREE.Color(0xffde4a), // golden buttercup
    new THREE.Color(0xd9b3ff), // soft meadow bellflower
    new THREE.Color(0xff94b4), // wild clover rose
  ];

  const bloomGeo = new THREE.CircleGeometry(0.068, 6);
  bloomGeo.rotateX(-Math.PI / 2);
  const bloomMat = new THREE.MeshStandardMaterial({ roughness: 0.6, side: THREE.DoubleSide });
  const bloomMesh = new THREE.InstancedMesh(bloomGeo, bloomMat, count);
  const dummy = new THREE.Object3D();

  const driftCount = Math.max(10, Math.round(count / 14));
  const drifts: { x: number; z: number }[] = [];
  for (let d = 0; d < driftCount; d++) {
    drifts.push({
      x: opts.minX + rand() * (opts.maxX - opts.minX),
      z: opts.minZ + rand() * (opts.maxZ - opts.minZ),
    });
  }

  let placed = 0;
  let tries = 0;
  while (placed < count && tries < count * 8) {
    tries++;
    const useDrift = rand() < 0.78;
    let x: number;
    let z: number;
    if (useDrift) {
      const dr = drifts[Math.floor(rand() * drifts.length)];
      x = dr.x + (rand() - 0.5) * 3.4;
      z = dr.z + (rand() - 0.5) * 3.4;
      if (x < opts.minX || x > opts.maxX || z < opts.minZ || z > opts.maxZ) continue;
    } else {
      x = opts.minX + rand() * (opts.maxX - opts.minX);
      z = opts.minZ + rand() * (opts.maxZ - opts.minZ);
    }
    const ex = opts.excludeRect;
    if (ex && x > ex.minX && x < ex.maxX && z > ex.minZ && z < ex.maxZ) continue;
    if (opts.dropAboveZ !== undefined && z > opts.dropAboveZ) continue;

    const scale = 0.7 + rand() * 0.75;
    dummy.position.set(x, 0.032 + rand() * 0.025, z);
    dummy.scale.set(scale, 1, scale * (0.85 + rand() * 0.3));
    dummy.rotation.set((rand() - 0.5) * 0.22, rand() * Math.PI * 2, (rand() - 0.5) * 0.22);
    dummy.updateMatrix();
    bloomMesh.setMatrixAt(placed, dummy.matrix);
    bloomMesh.setColorAt(placed, palette[placed % palette.length]);
    placed++;
  }
  bloomMesh.count = placed;
  bloomMesh.instanceMatrix.needsUpdate = true;
  if (bloomMesh.instanceColor) bloomMesh.instanceColor.needsUpdate = true;
  g.add(bloomMesh);
  return g;
}


/** Charming white wooden equestrian flower planter box overflowing with summer blooms. */
export function buildFlowerPlanterBox(seed = 1): THREE.Group {
  const rand = seeded(seed * 97 + 13);
  const g = new THREE.Group();
  const boxMat = new THREE.MeshStandardMaterial({ color: 0xfbf8f0, roughness: 0.62 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xd9cbb4, roughness: 0.72 });
  const soilMat = new THREE.MeshStandardMaterial({ color: 0x4b331e, roughness: 0.95 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x2d8a32, roughness: 0.75 });

  const box = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.44, 0.56), boxMat);
  box.position.y = 0.22;
  box.castShadow = true;
  box.receiveShadow = true;
  const rim = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.08, 0.64), trimMat);
  rim.position.y = 0.45;
  const soil = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.06, 0.46), soilMat);
  soil.position.y = 0.43;
  g.add(box, rim, soil);

  const bloomColors = [0xff5d8f, 0xffd23f, 0xff7b47, 0xb87dff, 0xfff5f8, 0x4cc9f0];
  for (let i = 0; i < 6; i++) {
    const lx = -0.55 + i * 0.22 + (rand() - 0.5) * 0.06;
    const lz = (rand() - 0.5) * 0.2;
    const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.18 + rand() * 0.06, 0), leafMat);
    bush.position.set(lx, 0.56 + rand() * 0.06, lz);
    bush.scale.set(1.05, 0.85, 1.0);
    g.add(bush);
  }
  for (let i = 0; i < 11; i++) {
    const col = bloomColors[Math.floor(rand() * bloomColors.length)];
    const fl = new THREE.Mesh(
      new THREE.SphereGeometry(0.075 + rand() * 0.03, 7, 6),
      new THREE.MeshStandardMaterial({ color: col, roughness: 0.42, emissive: col, emissiveIntensity: 0.08 }),
    );
    fl.position.set(-0.6 + rand() * 1.2, 0.66 + rand() * 0.14, (rand() - 0.5) * 0.34);
    g.add(fl);
  }
  return g;
}

/** Swedish Falu-red & white wooden equestrian grandstand with cheering spectators and fluttering flags. */
export function buildSpectatorStand(opts: { length?: number; seed?: number; facing?: 1 | -1 } = {}): THREE.Group {
  const len = opts.length ?? 11.5;
  const facing = opts.facing ?? -1; // -1 = faces -X (for stands on right side), +1 = faces +X (left side)
  const rand = seeded((opts.seed ?? 7) * 53);
  const g = new THREE.Group();

  const faluTex = getFaluRedPlankTextures();
  const faluMat = new THREE.MeshStandardMaterial({
    color: faluTex ? 0xffffff : 0xb22820,
    ...(faluTex ? { map: faluTex.map, ...(faluTex.bumpMap ? { bumpMap: faluTex.bumpMap, bumpScale: 0.05 } : {}) } : {}),
    roughness: 0.78,
  });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xfaf7ef, roughness: 0.58 });
  const benchMat = new THREE.MeshStandardMaterial({ color: 0xc9965b, roughness: 0.8 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x353b42, roughness: 0.8 });

  // Back wall
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.28, 3.3, len), faluMat);
  back.position.set(-facing * 1.85, 1.65, 0);
  back.castShadow = true;
  g.add(back);

  // Side walls
  for (const sz of [-len / 2 + 0.14, len / 2 - 0.14]) {
    const side = new THREE.Mesh(new THREE.BoxGeometry(3.5, 2.2, 0.22), faluMat);
    side.position.set(-facing * 0.15, 1.1, sz);
    g.add(side);
  }

  // 3 tiered wooden benches + colorful spectators
  const shirtColors = [0xe63946, 0x2a9d8f, 0xf4a261, 0x3b82f6, 0xfbbf24, 0xec4899, 0x22c55e, 0x8b5cf6];
  const skinColors = [0xf6cfa6, 0xebb98a, 0xd89f72, 0xf9dcc0];
  const hairColors = [0x3b2614, 0xd4a34a, 0x6b3a1e, 0x1f1b18, 0xb85228];

  for (let tier = 0; tier < 3; tier++) {
    const bx = facing * (0.95 - tier * 0.95);
    const bh = 0.44 + tier * 0.46;
    const bench = new THREE.Mesh(new THREE.BoxGeometry(0.84, bh, len - 0.4), benchMat);
    bench.position.set(bx, bh / 2, 0);
    bench.castShadow = true;
    bench.receiveShadow = true;
    g.add(bench);

    // Spectators along this tier
    const seats = Math.floor((len - 1.2) / 1.05);
    for (let s = 0; s < seats; s++) {
      if (rand() < 0.22) continue;
      const sz = -(len - 1.6) / 2 + s * 1.05 + (rand() - 0.5) * 0.22;
      const person = new THREE.Group();
      person.position.set(bx + facing * 0.08, bh, sz);
      const shirt = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.22, 0.52, 8),
        new THREE.MeshStandardMaterial({ color: shirtColors[Math.floor(rand() * shirtColors.length)], roughness: 0.72 }),
      );
      shirt.position.y = 0.28;
      const head = new THREE.Mesh(
        new THREE.SphereGeometry(0.14, 8, 8),
        new THREE.MeshStandardMaterial({ color: skinColors[Math.floor(rand() * skinColors.length)], roughness: 0.65 }),
      );
      head.position.y = 0.68;
      const cap = new THREE.Mesh(
        new THREE.SphereGeometry(0.148, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.55),
        new THREE.MeshStandardMaterial({ color: hairColors[Math.floor(rand() * hairColors.length)], roughness: 0.75 }),
      );
      cap.position.y = 0.70;
      person.add(shirt, head, cap);
      g.add(person);
    }
  }

  // White front pillars
  for (const pz of [-len / 2 + 0.3, -len / 6, len / 6, len / 2 - 0.3]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.18, 3.6, 0.18), whiteMat);
    pillar.position.set(facing * 1.7, 1.8, pz);
    pillar.castShadow = true;
    g.add(pillar);
  }

  // Pitched roof + white fascia + Swedish & club roof flags
  const roof = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.2, len + 0.9), roofMat);
  roof.position.set(-facing * 0.1, 3.68, 0);
  roof.rotation.z = -facing * 0.16;
  roof.castShadow = true;
  const fascia = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.26, len + 0.95), whiteMat);
  fascia.position.set(facing * 2.22, 3.3, 0);
  g.add(roof, fascia);

  const flagColors = [0x006aa7, 0xfecc00, 0xe63946, 0x006aa7];
  for (let i = 0; i < 4; i++) {
    const fz = -len * 0.4 + (i / 3) * len * 0.8;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.15, 6), whiteMat);
    pole.position.set(facing * 2.15, 4.0, fz);
    const flag = new THREE.Mesh(
      new THREE.BoxGeometry(0.04, 0.36, 0.62),
      new THREE.MeshStandardMaterial({ color: flagColors[i % flagColors.length], roughness: 0.45 }),
    );
    flag.position.set(facing * 2.15, 4.35, fz + 0.3);
    g.add(pole, flag);
  }
  return g;
}

/** Flowering timber garden pergola arch with climbing rose/lavender blossoms and warm glowing fairy lights. */
export function buildSpaPergolaArch(span = 11.4, height = 4.3): THREE.Group {
  const g = new THREE.Group();
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xfaf6ee, roughness: 0.58 });
  const vineMat = new THREE.MeshStandardMaterial({ color: 0x2f8f38, roughness: 0.78 });
  const glowMat = new THREE.MeshStandardMaterial({
    color: 0xfff3b0,
    emissive: 0xffc857,
    emissiveIntensity: 1.8,
    roughness: 0.2,
  });

  for (const sx of [-span / 2, span / 2]) {
    for (const sz of [-0.9, 0.9]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.24, height, 0.24), whiteMat);
      post.position.set(sx, height / 2, sz);
      post.castShadow = true;
      g.add(post);
    }
    const sideBeam = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.22, 2.3), whiteMat);
    sideBeam.position.set(sx, height, 0);
    g.add(sideBeam);
  }
  for (const sz of [-0.9, 0.9]) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(span + 1.1, 0.24, 0.2), whiteMat);
    beam.position.set(0, height + 0.14, sz);
    beam.castShadow = true;
    g.add(beam);
  }
  // Cross slats
  for (let i = -5; i <= 5; i++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 2.5), whiteMat);
    slat.position.set((i / 5) * (span * 0.48), height + 0.3, 0);
    g.add(slat);
  }
  // Climbing rose & lavender garlands + fairy lights
  const petalCols = [0xff6b9d, 0xffa6c9, 0xc77dff, 0xffe66d];
  for (let i = 0; i < 26; i++) {
    const t = i / 25;
    const x = -span / 2 + t * span;
    const leaf = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28, 0), vineMat);
    leaf.position.set(x, height + 0.22 + Math.sin(t * Math.PI) * 0.15, (i % 2 ? 0.88 : -0.88));
    g.add(leaf);
    const col = petalCols[i % petalCols.length];
    const bloom = new THREE.Mesh(
      new THREE.SphereGeometry(0.13, 7, 6),
      new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.12, roughness: 0.4 }),
    );
    bloom.position.set(x + 0.1, height + 0.16, (i % 2 ? 1.02 : -1.02));
    g.add(bloom);
  }
  for (let i = 0; i < 11; i++) {
    const t = i / 10;
    const x = -span * 0.45 + t * span * 0.9;
    const sag = Math.sin(t * Math.PI) * 0.36;
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), glowMat);
    bulb.position.set(x, height - 0.12 - sag, 0.92);
    g.add(bulb);
  }
  return g;
}

/** Rustic orchard apple crates overflowing with red & gold apples plus an oak cider barrel. */
export function buildOrchardCrateCluster(seed = 1): THREE.Group {
  const rand = seeded(seed * 73 + 5);
  const g = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0xb67d43, roughness: 0.84 });
  const hoopMat = new THREE.MeshStandardMaterial({ color: 0x3b3c42, roughness: 0.55, metalness: 0.5 });
  const redApple = new THREE.MeshStandardMaterial({ color: 0xe63946, roughness: 0.32 });
  const goldApple = new THREE.MeshStandardMaterial({ color: 0xffd12a, emissive: 0xffa600, emissiveIntensity: 0.25, roughness: 0.24, metalness: 0.2 });

  // Oak cider barrel
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.98, 12), woodMat);
  barrel.position.set(-0.55, 0.49, 0);
  barrel.castShadow = true;
  g.add(barrel);
  for (const hy of [0.22, 0.76]) {
    const hoop = new THREE.Mesh(new THREE.CylinderGeometry(0.435, 0.435, 0.06, 12), hoopMat);
    hoop.position.set(-0.55, hy, 0);
    g.add(hoop);
  }

  // Two stacked wooden apple crates
  for (let c = 0; c < 2; c++) {
    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.46, 0.62), woodMat);
    crate.position.set(0.32 + c * 0.12, 0.23 + c * 0.46, c * 0.1);
    crate.rotation.y = (c ? 0.28 : -0.14);
    crate.castShadow = true;
    g.add(crate);
    if (c === 1) {
      for (let a = 0; a < 9; a++) {
        const apple = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), a % 3 === 0 ? goldApple : redApple);
        apple.position.set(0.15 + rand() * 0.55, 0.95 + rand() * 0.08, -0.12 + rand() * 0.42);
        g.add(apple);
      }
    }
  }
  return g;
}
