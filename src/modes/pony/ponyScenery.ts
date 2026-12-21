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
  tint = 0xffffff,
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
    ...(bumpMap ? { bumpMap, bumpScale: 0.045 } : {}),
    roughness: 0.9,
    metalness: 0.02,
    envMapIntensity: 0.55,
  });
}

/** Photorealistic groomed quartz/fiber riding-arena sand PBR material (16x anisotropy, headless-Node safe). */
export function createArenaSandMaterial(
  repeatX: number,
  repeatY: number,
  tint = 0xffffff,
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
    ...(bumpMap ? { bumpMap, bumpScale: 0.055 } : {}),
    roughness: 0.92,
    metalness: 0.01,
    envMapIntensity: 0.45,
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
  roofSlate: THREE.MeshStandardMaterial;
  darkTimber: THREE.MeshStandardMaterial;
  rusticWood: THREE.MeshStandardMaterial;
  windowGlow: THREE.MeshStandardMaterial;
  lanternGlow: THREE.MeshStandardMaterial;
  brassMat: THREE.MeshStandardMaterial;
  goldApple: THREE.MeshStandardMaterial;
  redApple: THREE.MeshStandardMaterial;
} | null = null;

function getMaterials() {
  if (sharedCache) return sharedCache;
  const woodTex = getRusticWoodTextures();
  const birchTex = getBirchBarkTextures();
  const faluTex = getFaluRedPlankTextures();

  const oakTrunk = new THREE.MeshStandardMaterial({
    color: woodTex ? 0x9e7d5c : 0x69482a,
    ...(woodTex ? { map: woodTex.map, ...(woodTex.bumpMap ? { bumpMap: woodTex.bumpMap, bumpScale: 0.06 } : {}) } : {}),
    roughness: 0.9,
  });

  const birchTrunk = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    ...(birchTex ? { map: birchTex.map } : { color: 0xebe6dc }),
    roughness: 0.78,
  });

  const pineTrunk = new THREE.MeshStandardMaterial({
    color: woodTex ? 0x7d5d42 : 0x543820,
    ...(woodTex ? { map: woodTex.map, ...(woodTex.bumpMap ? { bumpMap: woodTex.bumpMap, bumpScale: 0.07 } : {}) } : {}),
    roughness: 0.92,
  });

  const foliageMap = loadArenaTexture("/assets/arenas/pasture-grass-pro.webp", { repeatX: 2.5, repeatY: 2.5 });
  const grassBump = getMeadowGrassTextures()?.bumpMap;
  const leafTex = {
    ...(foliageMap ? { map: foliageMap } : {}),
    ...(grassBump ? { bumpMap: grassBump, bumpScale: 0.16 } : {}),
  };
  const oakLeaves = [
    new THREE.MeshStandardMaterial({ color: foliageMap ? 0x6e8c58 : 0x2c5c26, roughness: 0.92, envMapIntensity: 0.65, ...leafTex }),
    new THREE.MeshStandardMaterial({ color: foliageMap ? 0x86a666 : 0x3e7430, roughness: 0.9, envMapIntensity: 0.7, ...leafTex }),
    new THREE.MeshStandardMaterial({ color: foliageMap ? 0xa2bd74 : 0x548c38, roughness: 0.88, envMapIntensity: 0.75, ...leafTex }),
    new THREE.MeshStandardMaterial({ color: foliageMap ? 0xb8cc82 : 0x6a9d40, roughness: 0.86, envMapIntensity: 0.78, ...leafTex }),
  ];

  const birchLeaves = [
    new THREE.MeshStandardMaterial({ color: foliageMap ? 0x8ead6c : 0x468436, roughness: 0.9, envMapIntensity: 0.7, ...leafTex }),
    new THREE.MeshStandardMaterial({ color: foliageMap ? 0xa8c47a : 0x62a040, roughness: 0.88, envMapIntensity: 0.75, ...leafTex }),
    new THREE.MeshStandardMaterial({ color: foliageMap ? 0xc4d88c : 0x82b44c, roughness: 0.85, envMapIntensity: 0.8, ...leafTex }),
  ];

  const appleLeaves = [
    new THREE.MeshStandardMaterial({ color: foliageMap ? 0x6a8d54 : 0x2c6028, roughness: 0.9, envMapIntensity: 0.68, ...leafTex }),
    new THREE.MeshStandardMaterial({ color: foliageMap ? 0x86aa66 : 0x407e32, roughness: 0.88, envMapIntensity: 0.72, ...leafTex }),
    new THREE.MeshStandardMaterial({ color: foliageMap ? 0xa2c074 : 0x5a963c, roughness: 0.85, envMapIntensity: 0.76, ...leafTex }),
  ];

  const spruceMats = [
    new THREE.MeshStandardMaterial({ color: foliageMap ? 0x4a6b48 : 0x1b4224, roughness: 0.93, envMapIntensity: 0.55, ...leafTex }),
    new THREE.MeshStandardMaterial({ color: foliageMap ? 0x587a52 : 0x24502c, roughness: 0.91, envMapIntensity: 0.6, ...leafTex }),
    new THREE.MeshStandardMaterial({ color: foliageMap ? 0x688c5e : 0x2e6036, roughness: 0.89, envMapIntensity: 0.65, ...leafTex }),
  ];

  const faluPlank = new THREE.MeshStandardMaterial({
    color: faluTex ? 0xffffff : 0x9e2820,
    ...(faluTex ? { map: faluTex.map, ...(faluTex.bumpMap ? { bumpMap: faluTex.bumpMap, bumpScale: 0.06 } : {}) } : {}),
    roughness: 0.82,
    metalness: 0.03,
  });

  const whiteTrim = new THREE.MeshStandardMaterial({
    color: 0xf7f3ea,
    ...(woodTex?.bumpMap ? { bumpMap: woodTex.bumpMap, bumpScale: 0.025 } : {}),
    roughness: 0.68,
  });

  const roofSlate = new THREE.MeshStandardMaterial({
    color: 0x38322e,
    ...(woodTex?.bumpMap ? { bumpMap: woodTex.bumpMap, bumpScale: 0.04 } : {}),
    roughness: 0.82,
    metalness: 0.08,
  });

  const darkTimber = new THREE.MeshStandardMaterial({
    color: woodTex ? 0x8f6b4b : 0x5c3c20,
    ...(woodTex ? { map: woodTex.map, ...(woodTex.bumpMap ? { bumpMap: woodTex.bumpMap, bumpScale: 0.05 } : {}) } : {}),
    roughness: 0.82,
  });

  const rusticWood = new THREE.MeshStandardMaterial({
    color: woodTex ? 0xd2b490 : 0x8c5e34,
    ...(woodTex ? { map: woodTex.map, ...(woodTex.bumpMap ? { bumpMap: woodTex.bumpMap, bumpScale: 0.05 } : {}) } : {}),
    roughness: 0.8,
  });

  const windowGlow = new THREE.MeshStandardMaterial({
    color: 0xffe4a0,
    emissive: 0xffb84d,
    emissiveIntensity: 1.25,
    roughness: 0.25,
    metalness: 0.08,
  });

  const lanternGlow = new THREE.MeshStandardMaterial({
    color: 0xfff0be,
    emissive: 0xffc65c,
    emissiveIntensity: 1.75,
    roughness: 0.2,
  });

  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xb88b3a,
    roughness: 0.3,
    metalness: 0.85,
  });

  const goldApple = new THREE.MeshStandardMaterial({
    color: 0xffd242,
    emissive: 0xffa812,
    emissiveIntensity: 1.1,
    roughness: 0.2,
    metalness: 0.72,
  });

  const redApple = new THREE.MeshStandardMaterial({
    color: 0xd8322a,
    emissive: 0x450805,
    emissiveIntensity: 0.18,
    roughness: 0.28,
    metalness: 0.08,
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
    roofSlate,
    darkTimber,
    rusticWood,
    windowGlow,
    lanternGlow,
    brassMat,
    goldApple,
    redApple,
  };
  return sharedCache;
}

/** Multi-layered organic deciduous tree (oak, birch, or apple) — zero lollipop spheres! */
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

  const trunkH = isBirch ? 3.8 + rand() * 0.7 : isApple ? 2.5 + rand() * 0.4 : 3.2 + rand() * 0.6;
  const baseR = isBirch ? 0.2 : isApple ? 0.28 : 0.32;
  const topR = baseR * 0.56;

  // Tapered main trunk with subtle organic lean
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(topR, baseR, trunkH, 8), trunkMat);
  trunk.position.y = trunkH * 0.5;
  trunk.rotation.z = (rand() - 0.5) * 0.06;
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  g.add(trunk);

  // Subtle root flare
  const flare = new THREE.Mesh(new THREE.CylinderGeometry(baseR * 0.95, baseR * 1.45, 0.45, 8), trunkMat);
  flare.position.y = 0.22;
  g.add(flare);

  // 2-3 sculptural branches reaching into the canopy
  const branchCount = isApple ? 3 : 2;
  for (let b = 0; b < branchCount; b++) {
    const ang = (b / branchCount) * Math.PI * 2 + rand() * 0.8;
    const bLen = isBirch ? 1.2 : 1.35;
    const branch = new THREE.Mesh(
      new THREE.CylinderGeometry(topR * 0.45, topR * 0.75, bLen, 6),
      trunkMat,
    );
    branch.position.set(Math.cos(ang) * 0.35, trunkH * 0.86, Math.sin(ang) * 0.35);
    branch.rotation.z = -Math.cos(ang) * 0.52;
    branch.rotation.x = Math.sin(ang) * 0.52;
    g.add(branch);
  }

  // 7-9 asymmetric, layered foliage clusters (shaded underside, lush mid, sunlit golden crown)
  const canopyBaseY = trunkH * 0.95;
  const clusterSpecs: [number, number, number, number, number][] = isBirch
    ? [
        [0, 0.6, 0, 1.35, 1],
        [-0.85, 0.15, 0.35, 1.15, 0],
        [0.85, 0.25, -0.25, 1.1, 1],
        [0.2, 1.45, 0.15, 1.18, 2],
        [-0.55, 1.1, -0.5, 0.95, 2],
        [0.6, 1.05, 0.55, 0.92, 1],
        [0, -0.1, -0.65, 0.9, 0],
      ]
    : isApple
      ? [
          [0, 0.55, 0, 1.65, 1],
          [-1.15, 0.15, 0.4, 1.32, 0],
          [1.1, 0.2, 0.35, 1.3, 1],
          [0.1, 0.2, -1.05, 1.25, 0],
          [-0.75, 1.05, -0.45, 1.18, 2],
          [0.75, 1.1, -0.35, 1.15, 2],
          [0.05, 1.45, 0.25, 1.22, 2],
          [-0.35, 0.05, 0.95, 1.12, 1],
        ]
      : [
          [0, 0.65, 0, 1.85, 1],
          [-1.25, 0.15, 0.45, 1.42, 0],
          [1.2, 0.25, -0.35, 1.38, 1],
          [0.15, 0.1, -1.15, 1.35, 0],
          [-0.75, 1.25, -0.45, 1.32, 2],
          [0.8, 1.35, 0.45, 1.28, 3],
          [-0.1, 1.78, 0.1, 1.22, 3],
          [0.35, 0.15, 1.05, 1.25, 1],
        ];

  const rotY = rand() * Math.PI * 2;
  const canopyGroup = new THREE.Group();
  canopyGroup.position.y = canopyBaseY;
  canopyGroup.rotation.y = rotY;

  for (let i = 0; i < clusterSpecs.length; i++) {
    const [cx, cy, cz, cr, matIdx] = clusterSpecs[i];
    const puffGeo = new THREE.IcosahedronGeometry(cr, 2);
    const pAttr = puffGeo.attributes.position as THREE.BufferAttribute;
    for (let vi = 0; vi < pAttr.count; vi++) {
      const vx = pAttr.getX(vi), vy = pAttr.getY(vi), vz = pAttr.getZ(vi);
      const n = 0.86 + 0.28 * Math.abs(Math.sin(vx * 3.7 + vy * 2.9 + vz * 4.1 + i * 1.7));
      pAttr.setXYZ(vi, vx * n, vy * (0.85 + 0.2 * n), vz * n);
    }
    puffGeo.computeVertexNormals();
    const puff = new THREE.Mesh(
      puffGeo,
      leafPalette[matIdx % leafPalette.length],
    );
    puff.position.set(cx + (rand() - 0.5) * 0.22, cy + (rand() - 0.5) * 0.16, cz + (rand() - 0.5) * 0.22);
    puff.scale.set(1.06 + rand() * 0.16, 0.78 + rand() * 0.18, 1.04 + rand() * 0.16);
    puff.rotation.set(rand() * 2, rand() * 2, rand() * 2);
    puff.castShadow = i < 4;
    puff.receiveShadow = true;
    canopyGroup.add(puff);
  }

  // Hanging glossy ruby & HDR-glowing golden apples nestled on the outer canopy surface
  if (isApple) {
    for (let a = 0; a < 10; a++) {
      const ang = (a / 10) * Math.PI * 2 + rand() * 0.25;
      const dist = 1.92 + rand() * 0.36;
      const ay = -0.15 + (a % 3) * 0.52 + rand() * 0.2;
      const isGold = a % 2 === 0;
      const apple = new THREE.Mesh(
        new THREE.SphereGeometry(0.21, 10, 8),
        isGold ? m.goldApple : m.redApple,
      );
      apple.position.set(Math.cos(ang) * dist, ay, Math.sin(ang) * dist);
      canopyGroup.add(apple);
      apples.push(apple);
    }
    // 2 sparkling fallen apples resting in the grass beneath the tree
    for (let f = 0; f < 2; f++) {
      const fang = rand() * Math.PI * 2;
      const fdist = 0.9 + rand() * 0.75;
      const fallen = new THREE.Mesh(
        new THREE.SphereGeometry(0.16, 8, 6),
        f === 0 ? m.goldApple : m.redApple,
      );
      fallen.position.set(Math.cos(fang) * fdist, 0.14, Math.sin(fang) * fdist);
      g.add(fallen);
    }
  }

  g.add(canopyGroup);
  return { group: g, apples };
}

/** 5-tiered lush Scandinavian spruce/pine tree with rich organic silhouette. */
export function buildNordicSpruce(seed = 1): THREE.Group {
  const m = getMaterials();
  const rand = seeded(seed + 101);
  const g = new THREE.Group();

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.28, 2.2, 7), m.pineTrunk);
  trunk.position.y = 1.1;
  trunk.castShadow = true;
  g.add(trunk);

  const tiers = 5;
  for (let t = 0; t < tiers; t++) {
    const frac = t / (tiers - 1);
    const radius = 2.25 * (1 - frac * 0.66) + (rand() - 0.5) * 0.12;
    const height = 2.15 - frac * 0.55;
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(radius, height, 9),
      m.spruceMats[Math.min(m.spruceMats.length - 1, Math.floor(frac * 2.6))],
    );
    cone.position.y = 2.0 + t * 1.12;
    cone.rotation.y = rand() * Math.PI;
    cone.rotation.z = (rand() - 0.5) * 0.04;
    cone.castShadow = t < 3;
    cone.receiveShadow = true;
    g.add(cone);
  }
  return g;
}

/** Lush white wooden planter box filled with foliage & colorful blossoms. */
export function buildFlowerBox(width = 1.5, seed = 1): THREE.Group {
  const m = getMaterials();
  const rand = seeded(seed + 303);
  const g = new THREE.Group();

  const box = new THREE.Mesh(new THREE.BoxGeometry(width, 0.34, 0.42), m.whiteTrim);
  box.position.y = 0.17;
  box.castShadow = true;
  box.receiveShadow = true;
  g.add(box);

  const lip = new THREE.Mesh(new THREE.BoxGeometry(width + 0.08, 0.06, 0.48), m.whiteTrim);
  lip.position.y = 0.34;
  g.add(lip);

  const count = Math.max(4, Math.round(width * 4));
  const bloomColors = [0xff5c8a, 0xffd23f, 0xffffff, 0xc084fc, 0xff8a3d];
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count - 0.5;
    const fx = t * (width - 0.18);
    const bush = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.18 + rand() * 0.05, 0),
      m.oakLeaves[1 + (i % 2)],
    );
    bush.position.set(fx, 0.42, (rand() - 0.5) * 0.12);
    bush.scale.set(1.1, 0.78, 1.0);
    g.add(bush);

    const bloom = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.085, 0),
      new THREE.MeshStandardMaterial({
        color: bloomColors[(i + seed) % bloomColors.length],
        roughness: 0.45,
      }),
    );
    bloom.position.set(fx + (rand() - 0.5) * 0.08, 0.54 + rand() * 0.06, (rand() - 0.5) * 0.14);
    g.add(bloom);
  }
  return g;
}

/**
 * Authentic Swedish Falu-red wooden barn/stable with plank PBR siding,
 * crisp white corner trims (knutar), pitched gable roof with overhang,
 * warm HDR glowing mullioned windows, X-braced double doors, brass lanterns, & flower boxes.
 */
export function buildFaluBarn(
  opts: { isSpa?: boolean; warmGlow?: boolean; width?: number; height?: number; depth?: number } = {},
): THREE.Group {
  const m = getMaterials();
  const g = new THREE.Group();
  const W = opts.width ?? (opts.isSpa ? 13.5 : 10.2);
  const H = opts.height ?? (opts.isSpa ? 4.8 : 4.6);
  const D = opts.depth ?? (opts.isSpa ? 7.4 : 6.4);
  const roofH = H * 0.62;

  // Stone foundation plinth
  const plinth = new THREE.Mesh(
    new THREE.BoxGeometry(W + 0.25, 0.42, D + 0.25),
    new THREE.MeshStandardMaterial({ color: 0x7a7670, roughness: 0.92 }),
  );
  plinth.position.y = 0.21;
  plinth.receiveShadow = true;
  g.add(plinth);

  // Main Falu-red plank body
  const body = new THREE.Mesh(new THREE.BoxGeometry(W, H, D), m.faluPlank);
  body.position.y = H * 0.5 + 0.3;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  // Crisp white Swedish corner boards ("knutar")
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const corner = new THREE.Mesh(new THREE.BoxGeometry(0.26, H + 0.08, 0.26), m.whiteTrim);
      corner.position.set(sx * (W * 0.5 + 0.02), H * 0.5 + 0.3, sz * (D * 0.5 + 0.02));
      g.add(corner);
    }
  }

  // Pitched gable roof (2 sloped planes + gable triangles + overhangs + ridge cap)
  const halfD = D * 0.5 + 0.65;
  const slopeLen = Math.hypot(halfD, roofH);
  const slopeAng = Math.atan2(roofH, halfD);
  for (const side of [-1, 1]) {
    const slope = new THREE.Mesh(new THREE.BoxGeometry(W + 1.1, 0.22, slopeLen), m.roofSlate);
    slope.position.set(0, H + 0.3 + roofH * 0.5, side * halfD * 0.5);
    slope.rotation.x = side * slopeAng;
    slope.castShadow = true;
    slope.receiveShadow = true;
    g.add(slope);

    // Crisp white fascia trim along eaves
    const eave = new THREE.Mesh(new THREE.BoxGeometry(W + 1.15, 0.16, 0.12), m.whiteTrim);
    eave.position.set(0, H + 0.26, side * (D * 0.5 + 0.62));
    g.add(eave);
  }

  // Ridge beam
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(W + 1.2, 0.24, 0.26), m.whiteTrim);
  ridge.position.set(0, H + 0.3 + roofH + 0.05, 0);
  g.add(ridge);

  // Side gable end triangles (Extrude/prism via ConeGeometry rotated or custom BufferGeometry)
  const gableShape = new THREE.Shape();
  gableShape.moveTo(-D * 0.5, 0);
  gableShape.lineTo(D * 0.5, 0);
  gableShape.lineTo(0, roofH);
  gableShape.closePath();
  const gableGeo = new THREE.ShapeGeometry(gableShape);
  for (const sx of [-1, 1]) {
    const gable = new THREE.Mesh(gableGeo, m.faluPlank);
    gable.position.set(sx * (W * 0.5 + 0.01), H + 0.3, 0);
    gable.rotation.y = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
    g.add(gable);
  }

  // Double wooden barn doors with white frame & X-bracing on front (+Z)
  const frontZ = D * 0.5 + 0.04;
  const doorW = 2.6;
  const doorH = 3.1;
  const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(doorW + 0.34, doorH + 0.24, 0.14), m.whiteTrim);
  doorFrame.position.set(0, doorH * 0.5 + 0.32, frontZ);
  g.add(doorFrame);

  const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(doorW, doorH, 0.16), m.darkTimber);
  doorPanel.position.set(0, doorH * 0.5 + 0.3, frontZ + 0.02);
  g.add(doorPanel);

  // Center seam + X-braces
  const seam = new THREE.Mesh(new THREE.BoxGeometry(0.08, doorH, 0.19), m.whiteTrim);
  seam.position.set(0, doorH * 0.5 + 0.3, frontZ + 0.03);
  g.add(seam);
  for (const sx of [-0.65, 0.65]) {
    for (const rot of [0.58, -0.58]) {
      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.85, 0.08), m.whiteTrim);
      brace.position.set(sx, doorH * 0.5 + 0.3, frontZ + 0.11);
      brace.rotation.z = rot;
      g.add(brace);
    }
  }

  // Framed 4-pane windows with warm golden HDR glow + flower boxes underneath
  const winOffsets = opts.isSpa ? [-4.2, 4.2] : [-3.2, 3.2];
  const winMat = opts.warmGlow !== false ? m.windowGlow : new THREE.MeshStandardMaterial({ color: 0xfff3d4, roughness: 0.35 });
  for (let i = 0; i < winOffsets.length; i++) {
    const wx = winOffsets[i];
    const wy = H * 0.56 + 0.35;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.75, 1.45, 0.14), m.whiteTrim);
    frame.position.set(wx, wy, frontZ);
    const pane = new THREE.Mesh(new THREE.BoxGeometry(1.42, 1.12, 0.16), winMat);
    pane.position.set(wx, wy, frontZ + 0.02);
    const barV = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.2, 0.19), m.whiteTrim);
    barV.position.set(wx, wy, frontZ + 0.03);
    const barH = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.09, 0.19), m.whiteTrim);
    barH.position.set(wx, wy, frontZ + 0.03);
    g.add(frame, pane, barV, barH);

    // Flower box under each front window
    const fbox = buildFlowerBox(1.75, i * 11 + 5);
    fbox.position.set(wx, wy - 0.98, frontZ + 0.24);
    g.add(fbox);
  }

  // Warm brass lanterns flanking the barn door (catching UnrealBloomPass!)
  const glowTex = getSoftGlowTexture();
  for (const sx of [-1.85, 1.85]) {
    const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.36), m.brassMat);
    bracket.position.set(sx, 3.25, frontZ + 0.18);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.16, 6), m.brassMat);
    cap.position.set(sx, 3.16, frontZ + 0.32);
    const bulb = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.09, 0.26, 8), m.lanternGlow);
    bulb.position.set(sx, 2.98, frontZ + 0.32);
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
      halo.position.set(sx, 2.98, frontZ + 0.38);
      halo.scale.set(1.8, 1.8, 1);
      g.add(halo);
    }
  }

  // Optional cozy timber spa awning/porch + hanging sign for PonySpaMode
  if (opts.isSpa) {
    const awning = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.16, 1.7), m.roofSlate);
    awning.position.set(0, 3.92, frontZ + 0.8);
    awning.rotation.x = 0.22;
    awning.castShadow = true;
    g.add(awning);

    for (const sx of [-2.3, 2.3]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 3.65, 0.18), m.whiteTrim);
      post.position.set(sx, 1.82, frontZ + 1.48);
      post.castShadow = true;
      g.add(post);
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
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.07, 0.21), mat);
    cap.position.set(px, 1.26, pz);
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

/** Instanced Scandinavian wildflowers + clover tufts to ground meadows, fences, and trees. */
export function buildWildflowerMeadow(opts: {
  count?: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  excludeRect?: { minX: number; maxX: number; minZ: number; maxZ: number };
  seed?: number;
}): THREE.Group {
  const rand = seeded(opts.seed ?? 99);
  const g = new THREE.Group();
  const count = opts.count ?? 140;

  const palette = [
    new THREE.Color(0xfff9e6), // daisy
    new THREE.Color(0xffd642), // buttercup
    new THREE.Color(0xd29bff), // lavender bell
    new THREE.Color(0xff7d9b), // meadow rose
    new THREE.Color(0x9be264), // clover tuft
  ];

  const geo = new THREE.DodecahedronGeometry(0.062, 0);
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.72 });
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  const dummy = new THREE.Object3D();

  let placed = 0;
  let tries = 0;
  while (placed < count && tries < count * 8) {
    tries++;
    const x = opts.minX + rand() * (opts.maxX - opts.minX);
    const z = opts.minZ + rand() * (opts.maxZ - opts.minZ);
    const ex = opts.excludeRect;
    if (ex && x > ex.minX && x < ex.maxX && z > ex.minZ && z < ex.maxZ) continue;
    dummy.position.set(x, 0.05 + rand() * 0.04, z);
    dummy.scale.set(0.75 + rand() * 0.55, 0.45 + rand() * 0.4, 0.75 + rand() * 0.55);
    dummy.rotation.y = rand() * Math.PI * 2;
    dummy.updateMatrix();
    mesh.setMatrixAt(placed, dummy.matrix);
    mesh.setColorAt(placed, palette[placed % palette.length]);
    placed++;
  }
  mesh.count = placed;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  g.add(mesh);
  return g;
}

