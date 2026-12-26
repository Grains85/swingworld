import * as THREE from "three";

export const Block = {
  AIR: 0,
  GRASS: 1,
  DIRT: 2,
  STONE: 3,
  SAND: 4,
  WATER: 5,
  WOOD: 6,
  LEAVES: 7,
  PLANKS: 8,
  COBBLE: 9,
  GOLD: 10,
  TNT: 11,
  SANDSTONE: 12,
  ICE: 13,
  SNOW: 14,
  OBSIDIAN: 15,
  LAVA: 16,
  CRYSTAL: 17,
  MAGMA: 18,
  // the bosses' own: teeth and eyes, fur, scales (they shine a little, to be seen against the sun)
  BONE: 19,
  FUR: 20,
  SCALES: 21,
} as const;

export type BlockId = (typeof Block)[keyof typeof Block];

export const OPAQUE_BLOCKS: readonly BlockId[] = [
  Block.GRASS,
  Block.DIRT,
  Block.STONE,
  Block.SAND,
  Block.WOOD,
  Block.LEAVES,
  Block.PLANKS,
  Block.COBBLE,
  Block.GOLD,
  Block.TNT,
  Block.SANDSTONE,
  Block.ICE,
  Block.SNOW,
  Block.OBSIDIAN,
  Block.CRYSTAL,
  Block.MAGMA,
  Block.BONE,
  Block.FUR,
  Block.SCALES,
];

export const FLUID_BLOCKS: readonly BlockId[] = [Block.WATER, Block.LAVA];

export const STRUCTURAL_BLOCKS = new Set<number>([
  Block.WOOD,
  Block.LEAVES,
  Block.PLANKS,
  Block.COBBLE,
  Block.GOLD,
  Block.TNT,
  Block.SANDSTONE,
  Block.ICE,
  Block.SNOW,
  Block.OBSIDIAN,
  Block.CRYSTAL,
  Block.BONE,
  Block.FUR,
  Block.SCALES,
]);

export const BLOCK_COLORS: Record<number, number> = {
  [Block.GRASS]: 0x5aaa3c,
  [Block.DIRT]: 0x7a5634,
  [Block.STONE]: 0x8a8a90,
  [Block.SAND]: 0xe2cc82,
  [Block.WATER]: 0x3a86d4,
  [Block.WOOD]: 0x7a5230,
  [Block.LEAVES]: 0x3d8a32,
  [Block.PLANKS]: 0xb88848,
  [Block.COBBLE]: 0x7e808a,
  [Block.GOLD]: 0xf7c948,
  [Block.TNT]: 0xe27a28,
  [Block.SANDSTONE]: 0xdcb46e,
  [Block.ICE]: 0x7ed4f7,
  [Block.SNOW]: 0xeaf6ff,
  [Block.OBSIDIAN]: 0x3a2f4d,
  [Block.LAVA]: 0xff5a1f,
  [Block.CRYSTAL]: 0x55f0ff,
  [Block.MAGMA]: 0xff7a24,
  [Block.BONE]: 0xfff6e0,
  [Block.FUR]: 0x9a6232,
  [Block.SCALES]: 0xc8322a,
};

import { L } from "../../../i18n/index";

export type WorldId = "gron-borg" | "oken-pyramider" | "isrike" | "lavaborg";
export type PlayMode = "range" | "open";

export type WorldTheme = {
  id: WorldId;
  name: string;
  shortName: string;
  tagline: string;
  skyTop: number;
  skyHorizon: number;
  skyBottom: number;
  bgColor: number;
  fogColor: number;
  fogNear: number;
  fogFar: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  sunColor: number;
  sunIntensity: number;
  sunPos: [number, number, number];
  trailColor: number;
  ringColor: number;
  teeMatColor: number;
  fluidBlock: BlockId;
  fluidWallColor: number;
  beaconColor: number;
  burstColor: number;
  /** The light the sky itself gives (the environment map), and where the glow of bright things begins. */
  envIntensity: number;
  bloomThreshold: number;
  bloomStrength: number;
  /**
   * The blocks' pictures are one set, painted for the green world; a world lays its own colour over
   * some of them (multiplied): its top, and its sides where they are to be told from it. The ground,
   * the steps in it and the buildings on it must be three colours, or it all runs together.
   */
  tints?: Partial<Record<BlockId, { top: number; side?: number }>>;
};

export const WORLD_THEMES: readonly WorldTheme[] = [
  {
    id: "gron-borg",
    get name() { return L("Grön Borg", "Green Castle"); },
    get shortName() { return L("Grön Borg", "Castle"); },
    get tagline() { return L("Solig nordisk äng med borgar, stenbroar och väderkvarnar", "Sunny Nordic meadow with castles, stone bridges, and windmills"); },
    skyTop: 0x1b74d6,
    skyHorizon: 0xa8dfff,
    skyBottom: 0x6cb85b,
    bgColor: 0x7bc6f7,
    fogColor: 0xa4daf9,
    fogNear: 85,
    fogFar: 250,
    hemiSky: 0xfff8e8,
    hemiGround: 0x3f6e34,
    hemiIntensity: 1.15,
    sunColor: 0xfff1cc,
    sunIntensity: 1.75,
    sunPos: [36, 56, 24],
    trailColor: 0xfff08a,
    ringColor: 0xffe46b,
    teeMatColor: 0x2f6b32,
    fluidBlock: Block.WATER,
    fluidWallColor: 0x4aa0ea,
    beaconColor: 0xffd84d,
    burstColor: 0xffb347,
    envIntensity: 1.02,
    bloomThreshold: 1.14,
    bloomStrength: 0.28,
  },
  {
    id: "oken-pyramider",
    get name() { return L("Öken & Pyramider", "Desert & Pyramids"); },
    get shortName() { return L("Öken", "Desert"); },
    get tagline() { return L("Gyllene sanddyner, trapppyramider, sfinx och oaser", "Golden sand dunes, step pyramids, sphinx, and oases"); },
    skyTop: 0x1c79c8,
    skyHorizon: 0xf7d89c,
    skyBottom: 0xd9a85b,
    bgColor: 0x5fa8e0,
    fogColor: 0xe3b877,
    fogNear: 85,
    fogFar: 250,
    hemiSky: 0xfff5db,
    hemiGround: 0x8a5a30,
    hemiIntensity: 0.75,
    sunColor: 0xffdf9a,
    sunIntensity: 1.55,
    sunPos: [44, 62, 20],
    trailColor: 0xfff7b8,
    ringColor: 0x52e0ff,
    teeMatColor: 0x3f7b40,
    fluidBlock: Block.WATER,
    fluidWallColor: 0x38b6d4,
    beaconColor: 0x4ce8ff,
    burstColor: 0xff9f38,
    envIntensity: 0.6,
    bloomThreshold: 1.2,
    bloomStrength: 0.16,
    tints: {
      [Block.SAND]: { top: 0xf6c684, side: 0xa8683c },
      [Block.SANDSTONE]: { top: 0xf0ac92 },
    },
  },
  {
    id: "isrike",
    get name() { return L("Isrike", "Ice Kingdom"); },
    get shortName() { return L("Isrike", "Ice"); },
    get tagline() { return L("Norrsken, kristallslott, frusna broar och snöborgar", "Northern lights, crystal castles, frozen bridges, and snow forts"); },
    skyTop: 0x123e7a,
    skyHorizon: 0x9de2f7,
    skyBottom: 0xcbe8f5,
    bgColor: 0x3f78b8,
    fogColor: 0x7fb0dc,
    fogNear: 85,
    fogFar: 250,
    hemiSky: 0xcfe4ff,
    hemiGround: 0x34577e,
    hemiIntensity: 0.75,
    sunColor: 0xeef7ff,
    sunIntensity: 1.35,
    sunPos: [-32, 54, 28],
    trailColor: 0xffe359,
    ringColor: 0xffd24c,
    teeMatColor: 0x265f7a,
    fluidBlock: Block.WATER,
    fluidWallColor: 0x5ec6f2,
    beaconColor: 0xffd94a,
    burstColor: 0x7ce6ff,
    envIntensity: 0.6,
    bloomThreshold: 1.2,
    bloomStrength: 0.2,
    tints: {
      [Block.SNOW]: { top: 0xd6e7f9, side: 0x9cc0e2 },
      [Block.ICE]: { top: 0x96d2f2 },
    },
  },
  {
    id: "lavaborg",
    get name() { return L("Lavaborg", "Lava Fortress"); },
    get shortName() { return L("Lavaborg", "Lava"); },
    get tagline() { return L("Vulkanskymning, obsidianborgar, lavafloder och eldkristaller", "Volcanic dusk, obsidian fortresses, lava rivers, and fire crystals"); },
    skyTop: 0x36173d,
    skyHorizon: 0xeb703d,
    skyBottom: 0x4f2218,
    bgColor: 0x7d3428,
    fogColor: 0x9c462e,
    fogNear: 82,
    fogFar: 240,
    hemiSky: 0xffdfc4,
    hemiGround: 0x4d2820,
    hemiIntensity: 1.25,
    sunColor: 0xffc680,
    sunIntensity: 1.85,
    sunPos: [30, 52, -26],
    trailColor: 0x9ef9ff,
    ringColor: 0x6ef4ff,
    teeMatColor: 0x3b3545,
    fluidBlock: Block.LAVA,
    fluidWallColor: 0xff621a,
    beaconColor: 0x6ef4ff,
    burstColor: 0xff6a24,
    envIntensity: 0.8,
    bloomThreshold: 0.95,
    bloomStrength: 0.34,
    tints: {
      [Block.STONE]: { top: 0x9c8786, side: 0x5e4b50 },
    },
  },
];

/** Lays a world's colours over the blocks' pictures (white where it has none). */
export function tintBlockMaterials(palette: BlockMaterialPalette, theme: WorldTheme): void {
  for (const [id, material] of palette.materials) {
    const tint = theme.tints?.[id];
    if (id === Block.LAVA) continue; // its colour is its glow
    const top = tint?.top ?? 0xffffff;
    const side = tint?.side ?? top;
    if (!Array.isArray(material)) {
      (material as THREE.MeshStandardMaterial).color.setHex(top);
      continue;
    }
    material.forEach((m, face) => (m as THREE.MeshStandardMaterial).color.setHex(face === 2 ? top : side));
  }
}

export function getWorldTheme(indexOrId: number | WorldId): WorldTheme {
  if (typeof indexOrId === "number") {
    const idx = ((indexOrId % WORLD_THEMES.length) + WORLD_THEMES.length) % WORLD_THEMES.length;
    return WORLD_THEMES[idx];
  }
  return WORLD_THEMES.find((w) => w.id === indexOrId) ?? WORLD_THEMES[0];
}

export function hash2(x: number, z: number): number {
  const n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

function pixelTexture(
  paint: (data: Uint8ClampedArray, size: number) => void,
): THREE.CanvasTexture | THREE.DataTexture {
  const size = 32;
  if (typeof document !== "undefined") {
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext?.("2d");
    if (ctx && typeof ctx.createImageData === "function" && typeof ctx.putImageData === "function") {
      const image = ctx.createImageData(size, size);
      if (image?.data) {
        paint(image.data, size);
        ctx.putImageData(image, 0, 0);
        const texture = new THREE.CanvasTexture(canvas);
        texture.magFilter = THREE.NearestFilter;
        texture.minFilter = THREE.NearestFilter;
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.needsUpdate = true;
        return texture;
      }
    }
  }
  const data = new Uint8ClampedArray(size * size * 4);
  paint(data, size);
  const texture = new THREE.DataTexture(data, size, size);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function bevelEdge(d: Uint8ClampedArray, s: number, factor = 0.88): void {
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      if (x === 0 || y === 0 || x === s - 1 || y === s - 1) {
        const i = (y * s + x) * 4;
        d[i] = Math.round(d[i] * factor);
        d[i + 1] = Math.round(d[i + 1] * factor);
        d[i + 2] = Math.round(d[i + 2] * factor);
      }
    }
  }
}

function fillNoise(
  data: Uint8ClampedArray,
  size: number,
  base: [number, number, number],
  variance: number,
  speck?: [number, number, number],
): void {
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = hash2(x + 3, y + 9);
      const i = (y * size + x) * 4;
      const tone = speck && n > 0.82 ? speck : base;
      const jitter = (n - 0.5) * variance;
      data[i] = Math.max(0, Math.min(255, tone[0] + jitter));
      data[i + 1] = Math.max(0, Math.min(255, tone[1] + jitter));
      data[i + 2] = Math.max(0, Math.min(255, tone[2] + jitter * 0.6));
      data[i + 3] = 255;
    }
  }
}

export type BlockMaterialPalette = {
  materials: Map<BlockId, THREE.Material | THREE.Material[]>;
  textures: THREE.Texture[];
  dispose: () => void;
};

export function createBlockMaterials(): BlockMaterialPalette {
  const textures: THREE.Texture[] = [];
  const track = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };
  const std = (map: THREE.Texture, extras?: THREE.MeshStandardMaterialParameters) =>
    new THREE.MeshStandardMaterial({ map, roughness: 0.86, metalness: 0.04, ...extras });

  const grassTopMap = track(pixelTexture((d, s) => { fillNoise(d, s, [84, 164, 58], 30, [118, 192, 72]); bevelEdge(d, s, 0.9); }));
  const grassSideMap = track(
    pixelTexture((d, s) => {
      fillNoise(d, s, [122, 86, 52], 22, [98, 68, 40]);
      for (let y = 0; y < 5; y++) {
        for (let x = 0; x < s; x++) {
          const i = (y * s + x) * 4;
          const n = hash2(x + 1, y + 4);
          d[i] = 78 + n * 30;
          d[i + 1] = 150 + n * 36;
          d[i + 2] = 52 + n * 18;
        }
      }
    }),
  );
  const dirtMap = track(pixelTexture((d, s) => fillNoise(d, s, [122, 86, 52], 24, [96, 66, 38])));
  const stoneMap = track(pixelTexture((d, s) => { fillNoise(d, s, [130, 132, 138], 26, [104, 106, 114]); bevelEdge(d, s, 0.84); }));
  const sandMap = track(pixelTexture((d, s) => fillNoise(d, s, [224, 204, 132], 18, [242, 224, 156])));
  const waterMap = track(pixelTexture((d, s) => fillNoise(d, s, [42, 118, 206], 22, [76, 168, 232])));
  const woodMap = track(
    pixelTexture((d, s) => {
      for (let y = 0; y < s; y++) {
        for (let x = 0; x < s; x++) {
          const i = (y * s + x) * 4;
          const ring = x === 0 || x === s - 1 || y === 0 || y === s - 1;
          const n = hash2(x, y + 2);
          d[i] = ring ? 78 : 114 + n * 24;
          d[i + 1] = ring ? 52 : 80 + n * 16;
          d[i + 2] = ring ? 28 : 44 + n * 10;
          d[i + 3] = 255;
        }
      }
    }),
  );
  const leavesMap = track(pixelTexture((d, s) => fillNoise(d, s, [46, 128, 44], 30, [72, 158, 54])));
  const planksMap = track(
    pixelTexture((d, s) => {
      for (let y = 0; y < s; y++) {
        for (let x = 0; x < s; x++) {
          const i = (y * s + x) * 4;
          const seam = y % 4 === 0 || x === 8;
          const n = hash2(x + 5, y);
          d[i] = seam ? 118 : 172 + n * 18;
          d[i + 1] = seam ? 82 : 126 + n * 12;
          d[i + 2] = seam ? 46 : 70 + n * 8;
          d[i + 3] = 255;
        }
      }
    }),
  );
  const cobbleMap = track(
    pixelTexture((d, s) => {
      fillNoise(d, s, [120, 122, 130], 20, [92, 94, 102]);
      for (let y = 0; y < s; y++) {
        for (let x = 0; x < s; x++) {
          if (x % 4 === 0 || y % 4 === 0) {
            const i = (y * s + x) * 4;
            d[i] = 82;
            d[i + 1] = 84;
            d[i + 2] = 90;
          }
        }
      }
    }),
  );
  const goldMap = track(
    pixelTexture((d, s) => {
      fillNoise(d, s, [242, 198, 56], 24, [255, 232, 120]);
      for (let y = 0; y < s; y++) {
        for (let x = 0; x < s; x++) {
          if (x === 0 || y === 0 || x === s - 1 || y === s - 1) {
            const i = (y * s + x) * 4;
            d[i] = 198;
            d[i + 1] = 148;
            d[i + 2] = 28;
          }
        }
      }
    }),
  );
  // a powder crate: orange boards in an iron frame with a flame painted on
  const tntMap = track(
    pixelTexture((d, s) => {
      const flame = ["...#....", "..##....", "..###.#.", ".####.##", ".#######", "##.##.##", "##....##", ".######."];
      for (let y = 0; y < s; y++) {
        for (let x = 0; x < s; x++) {
          const i = (y * s + x) * 4;
          const u = Math.floor((x / s) * 16);
          const v = Math.floor((y / s) * 16);
          const rim = u === 0 || v === 0 || u === 15 || v === 15;
          const lit = u >= 4 && u < 12 && v >= 4 && v < 12 && flame[v - 4][u - 4] === "#";
          const c = rim ? [70, 62, 78] : lit ? [255, 224, 96] : v % 4 === 0 ? [176, 84, 24] : [226, 122, 40];
          d[i] = c[0];
          d[i + 1] = c[1];
          d[i + 2] = c[2];
          d[i + 3] = 255;
        }
      }
    }),
  );
  const sandstoneMap = track(
    pixelTexture((d, s) => {
      fillNoise(d, s, [218, 178, 108], 18, [238, 202, 134]);
      for (let y = 0; y < s; y++) {
        for (let x = 0; x < s; x++) {
          if (y % 4 === 0 || (x + (Math.floor(y / 4) % 2) * 4) % 8 === 0) {
            const i = (y * s + x) * 4;
            d[i] = 178;
            d[i + 1] = 140;
            d[i + 2] = 78;
          }
        }
      }
    }),
  );
  const iceMap = track(
    pixelTexture((d, s) => {
      fillNoise(d, s, [132, 214, 248], 22, [202, 242, 255]);
      for (let y = 0; y < s; y++) {
        const i = (y * s + ((y + 3) % s)) * 4;
        d[i] = 225;
        d[i + 1] = 248;
        d[i + 2] = 255;
      }
    }),
  );
  const snowMap = track(pixelTexture((d, s) => fillNoise(d, s, [232, 244, 252], 14, [252, 254, 255])));
  const obsidianMap = track(
    pixelTexture((d, s) => {
      fillNoise(d, s, [56, 46, 74], 22, [96, 62, 128]);
      for (let y = 0; y < s; y++) {
        for (let x = 0; x < s; x++) {
          if (x % 8 === 0 || y % 4 === 0) {
            const i = (y * s + x) * 4;
            d[i] = 36;
            d[i + 1] = 28;
            d[i + 2] = 48;
          }
        }
      }
    }),
  );
  const lavaMap = track(pixelTexture((d, s) => fillNoise(d, s, [236, 120, 40], 60, [255, 226, 120])));
  const boneMap = track(pixelTexture((d, s) => { fillNoise(d, s, [250, 242, 222], 10, [255, 252, 240]); bevelEdge(d, s, 0.9); }));
  // hanging strands
  const furMap = track(
    pixelTexture((d, s) => {
      for (let y = 0; y < s; y++) {
        for (let x = 0; x < s; x++) {
          const i = (y * s + x) * 4;
          const strand = hash2(x + 7, Math.floor(y / 9 + hash2(x, 3) * 3));
          d[i] = 128 + strand * 52;
          d[i + 1] = 78 + strand * 38;
          d[i + 2] = 38 + strand * 24;
          d[i + 3] = 255;
        }
      }
    }),
  );
  // rows of round scales, each row half a scale along
  const scalesMap = track(
    pixelTexture((d, s) => {
      for (let y = 0; y < s; y++) {
        for (let x = 0; x < s; x++) {
          const i = (y * s + x) * 4;
          const row = Math.floor(y / 8);
          const cx = ((x + (row % 2) * 4) % 8) - 3.5;
          const cy = (y % 8) - 1;
          const edge = Math.hypot(cx, cy) > 5;
          const n = hash2(x, y) * 18;
          d[i] = (edge ? 118 : 206) + n;
          d[i + 1] = (edge ? 20 : 48) + n * 0.6;
          d[i + 2] = (edge ? 22 : 38) + n * 0.5;
          d[i + 3] = 255;
        }
      }
    }),
  );
  // black rock with the fire showing in its cracks
  const magmaMap = track(
    pixelTexture((d, s) => {
      fillNoise(d, s, [40, 22, 22], 14, [58, 30, 26]);
      for (let y = 0; y < s; y++) {
        for (let x = 0; x < s; x++) {
          // one crack down the block and one across it, each meeting itself at the block's edge
          const turn = (Math.PI * 2) / s;
          const a = Math.abs(x - 15 - Math.round(Math.sin(y * turn) * 6 + Math.sin(y * turn * 3) * 2));
          const b = Math.abs(y - 17 - Math.round(Math.sin(x * turn + 1) * 5 + Math.sin(x * turn * 2) * 3));
          const crack = Math.min(a, b);
          if (crack > 1) continue;
          const i = (y * s + x) * 4;
          d[i] = 255;
          d[i + 1] = crack === 0 ? 176 : 92;
          d[i + 2] = crack === 0 ? 48 : 14;
        }
      }
    }),
  );
  const crystalMap = track(
    pixelTexture((d, s) => {
      fillNoise(d, s, [72, 232, 248], 26, [208, 252, 255]);
    }),
  );

  const materials = new Map<BlockId, THREE.Material | THREE.Material[]>();
  materials.set(Block.GRASS, [
    std(grassSideMap, { roughness: 0.9 }),
    std(grassSideMap, { roughness: 0.9 }),
    std(grassTopMap, { roughness: 0.88 }),
    std(dirtMap, { roughness: 0.94 }),
    std(grassSideMap, { roughness: 0.9 }),
    std(grassSideMap, { roughness: 0.9 }),
  ]);
  materials.set(Block.DIRT, std(dirtMap, { roughness: 0.94 }));
  // (a side of their own, so that a world can paint the steps in its ground darker than the ground)
  const topAndSides = (map: THREE.Texture, extras: THREE.MeshStandardMaterialParameters): THREE.Material[] => {
    const top = std(map, extras);
    const side = std(map, extras);
    return [side, side, top, side, side, side];
  };
  materials.set(Block.STONE, topAndSides(stoneMap, { roughness: 0.82, metalness: 0.08, bumpMap: stoneMap, bumpScale: 0.045 }));
  const skin = (map: THREE.Texture, glow: number) => std(map, { roughness: 0.85, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: glow });
  materials.set(Block.BONE, skin(boneMap, 0.45));
  materials.set(Block.FUR, skin(furMap, 0.3));
  materials.set(Block.SCALES, skin(scalesMap, 0.38));
  materials.set(
    Block.MAGMA,
    std(magmaMap, { roughness: 0.7, metalness: 0.05, emissive: 0xffffff, emissiveMap: magmaMap, emissiveIntensity: 1.25 }),
  );
  materials.set(Block.SAND, topAndSides(sandMap, { roughness: 0.92 }));
  materials.set(Block.WOOD, std(woodMap, { roughness: 0.84, bumpMap: woodMap, bumpScale: 0.05 }));
  materials.set(Block.LEAVES, std(leavesMap, { roughness: 0.85 }));
  materials.set(Block.PLANKS, std(planksMap, { roughness: 0.78, bumpMap: planksMap, bumpScale: 0.045 }));
  materials.set(Block.COBBLE, std(cobbleMap, { roughness: 0.84, metalness: 0.08, bumpMap: cobbleMap, bumpScale: 0.06 }));
  materials.set(
    Block.GOLD,
    std(goldMap, { metalness: 0.9, roughness: 0.16, bumpMap: goldMap, bumpScale: 0.03, emissive: 0x6a4806, emissiveIntensity: 0.38 }),
  );
  materials.set(Block.TNT, std(tntMap, { roughness: 0.74, emissive: 0x3b1c08, emissiveIntensity: 0.28 }));
  materials.set(Block.SANDSTONE, std(sandstoneMap, { roughness: 0.86, bumpMap: sandstoneMap, bumpScale: 0.05 }));
  materials.set(
    Block.ICE,
    std(iceMap, { metalness: 0.16, roughness: 0.1, bumpMap: iceMap, bumpScale: 0.025, emissive: 0x1a5478, emissiveIntensity: 0.28 }),
  );
  materials.set(Block.SNOW, topAndSides(snowMap, { roughness: 0.78, metalness: 0.04 }));
  materials.set(
    Block.OBSIDIAN,
    std(obsidianMap, { metalness: 0.48, roughness: 0.2, bumpMap: obsidianMap, bumpScale: 0.04, emissive: 0x2d164c, emissiveIntensity: 0.42 }),
  );
  materials.set(
    Block.CRYSTAL,
    std(crystalMap, { metalness: 0.28, roughness: 0.12, emissive: 0x26b8d4, emissiveIntensity: 1.15 }),
  );
  materials.set(
    Block.WATER,
    std(waterMap, { metalness: 0.18, roughness: 0.12, transparent: true, opacity: 0.76, depthWrite: false }),
  );
  materials.set(
    Block.LAVA,
    // (it shines by itself and throws nothing back: a glossy lava took on the pale colour of the sky)
    std(lavaMap, { color: 0x401004, metalness: 0, roughness: 1, emissive: 0xff5a1a, emissiveMap: lavaMap, emissiveIntensity: 1.5, envMapIntensity: 0, transparent: true, opacity: 0.98 }),
  );

  return {
    materials,
    textures,
    dispose: () => {
      for (const mat of materials.values()) {
        const arr = Array.isArray(mat) ? mat : [mat];
        for (const m of arr) m.dispose();
      }
      for (const t of textures) t.dispose();
      materials.clear();
    },
  };
}

