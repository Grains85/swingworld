import { HQ_PLANTS, HQ_PLANT_FLOATS, HQ_VERSION, type HqHoleHead } from "../fantasy/course/hq/hqHole";

export type MiniGameHqId =
  | "driving-range"
  | "goal-shots"
  | "bowling"
  | "dart"
  | "bullseye"
  | "mini-golf"
  | "boss-battle";

export type MiniGameHqOptions = {
  autumn?: boolean;
  /** Center of the target / pin for default overview framing. */
  pin?: [number, number, number];
  /** Tee position in game metres (x right, y up, z back). */
  tee?: [number, number, number];
  /** Tee heading in radians (0 = -Z). */
  teeHeading?: number;
  /** Surface resolution (default 256). */
  surfaceRes?: number;
};

type ArenaBounds = {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  tee: [number, number, number];
  pin: [number, number, number];
  fairwayHalfW: number;
  hillHeight: number;
  treeCount: number;
  treeClearX: number;
  treeClearZMin: number;
  treeClearZMax: number;
};

const ARENA_PRESETS: Record<MiniGameHqId, ArenaBounds> = {
  "driving-range": {
    minX: -95,
    maxX: 95,
    minZ: -310,
    maxZ: 35,
    tee: [0, 0, 0],
    pin: [-9, 0, -150],
    fairwayHalfW: 52,
    hillHeight: 28,
    treeCount: 1600,
    treeClearX: 60,
    treeClearZMin: -295,
    treeClearZMax: 24,
  },
  "goal-shots": {
    minX: -48,
    maxX: 48,
    minZ: -44,
    maxZ: 28,
    tee: [0, 0, 0],
    pin: [0, 0, -14],
    fairwayHalfW: 34,
    hillHeight: 16,
    treeCount: 900,
    treeClearX: 42,
    treeClearZMin: -38,
    treeClearZMax: 22,
  },
  bowling: {
    minX: -36,
    maxX: 36,
    minZ: -36,
    maxZ: 24,
    tee: [0, 0, 6.0],
    pin: [0, 0, -17.4],
    fairwayHalfW: 16,
    hillHeight: 14,
    treeCount: 850,
    treeClearX: 11,
    treeClearZMin: -28,
    treeClearZMax: 18,
  },
  dart: {
    minX: -36,
    maxX: 36,
    minZ: -26,
    maxZ: 26,
    tee: [0, 0, 10.6],
    pin: [0, 0, 0],
    fairwayHalfW: 18,
    hillHeight: 15,
    treeCount: 900,
    treeClearX: 11,
    treeClearZMin: -16,
    treeClearZMax: 20,
  },
  bullseye: {
    minX: -85,
    maxX: 85,
    minZ: -230,
    maxZ: 30,
    tee: [0, 0, 0],
    pin: [0, 0, -150],
    fairwayHalfW: 44,
    hillHeight: 24,
    treeCount: 1400,
    treeClearX: 52,
    treeClearZMin: -215,
    treeClearZMax: 22,
  },
  "mini-golf": {
    minX: -40,
    maxX: 40,
    minZ: -44,
    maxZ: 24,
    tee: [0, 0, 4],
    pin: [0, 0, -18],
    fairwayHalfW: 20,
    hillHeight: 14,
    treeCount: 950,
    treeClearX: 11,
    treeClearZMin: -30,
    treeClearZMax: 18,
  },
  "boss-battle": {
    minX: -95,
    maxX: 95,
    minZ: -175,
    maxZ: 35,
    tee: [0, 0, 0],
    pin: [0, 0, -94],
    fairwayHalfW: 40,
    hillHeight: 36,
    treeCount: 1100,
    treeClearX: 56,
    treeClearZMin: -155,
    treeClearZMax: 26,
  },
};

const RANGE_GREENS: readonly { x: number; z: number; r: number }[] = [
  { x: -10, z: -50, r: 6.2 },
  { x: 12, z: -80, r: 6.8 },
  { x: -14, z: -100, r: 7.4 },
  { x: 11, z: -125, r: 8.0 },
  { x: -9, z: -150, r: 8.6 },
  { x: 14, z: -180, r: 9.2 },
  { x: -11, z: -220, r: 9.8 },
  { x: 6, z: -260, r: 10.6 },
];

const APRON_RINGS = [0, 10, 26, 56, 105, 180, 300, 480, 740, 1100];

const SUMMER_TINTS: readonly [number, number, number][] = [
  [0.04, 0.086, 0.018],
  [0.052, 0.098, 0.02],
  [0.034, 0.074, 0.02],
  [0.06, 0.104, 0.02],
];
const SPRUCE_TINTS: readonly [number, number, number][] = [
  [0.026, 0.058, 0.018],
  [0.034, 0.068, 0.02],
  [0.022, 0.05, 0.018],
];

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Builds a valid "SWHQ" binary scene packet for an Unreal HQ mini-game arena.
 * Keeps terrain crisp and playable while giving Unreal HQ full striped championship turf,
 * rolling surrounding hills, and dense Megaplant parkland framing.
 */
export function buildMiniGameHqHole(
  course: MiniGameHqId,
  key: string,
  opts: MiniGameHqOptions = {},
): ArrayBuffer {
  const preset = ARENA_PRESETS[course];
  const minX = preset.minX;
  const maxX = preset.maxX;
  const minZ = preset.minZ;
  const maxZ = preset.maxZ;
  const width = maxX - minX;
  const depth = maxZ - minZ;

  const nx = 65;
  const nz = 65;
  const heights = new Float32Array(nx * nz);
  for (let iz = 0; iz < nz; iz++) {
    const z = minZ + (iz / (nz - 1)) * depth;
    for (let ix = 0; ix < nx; ix++) {
      const x = minX + (ix / (nx - 1)) * width;
      // Flat playable corridor, rising gently into parkland berms outside treeClearX
      const edgeX = Math.max(0, (Math.abs(x) - (preset.fairwayHalfW + 4)) / 24);
      const edgeBack = Math.max(0, (preset.minZ + 18 - z) / 22);
      const berm = (edgeX * edgeX * 3.8 + edgeBack * edgeBack * 4.5) * (0.75 + 0.25 * Math.sin(x * 0.06 + z * 0.05));
      heights[iz * nx + ix] = Math.min(18, berm);
    }
  }

  const res = opts.surfaceRes ?? 256;
  const surfaceA = new Uint8Array(res * res * 4);
  const surfaceB = new Uint8Array(res * res * 4);

  const byte = (v: number): number => Math.max(0, Math.min(255, Math.round(v)));
  for (let iz = 0; iz < res; iz++) {
    const z = minZ + ((iz + 0.5) / res) * depth;
    for (let ix = 0; ix < res; ix++) {
      const x = minX + ((ix + 0.5) / res) * width;
      const idx = (iz * res + ix) * 4;

      const absX = Math.abs(x);
      // Signed distance to fairway edge (negative = inside lush striped fairway!)
      const fairwaySd = absX - preset.fairwayHalfW;
      let greenNorm = 2.5;
      let bunkerNorm = 2.5;
      const teeSd = Math.hypot(x - preset.tee[0], z - preset.tee[2]) - 4.2;
      const forest = absX > preset.fairwayHalfW + 6 ? Math.min(1.2, (absX - preset.fairwayHalfW - 6) / 18) : 0;
      const waterNorm = 2.5;

      if (course === "driving-range") {
        for (const g of RANGE_GREENS) {
          const d = Math.hypot(x - g.x, z - g.z);
          greenNorm = Math.min(greenNorm, d / g.r);
          // Crisp crescent bunker tucked on the right flank of each target green
          const bd = Math.hypot((x - (g.x + g.r * 0.95)) / (g.r * 0.45), (z - (g.z + g.r * 0.25)) / (g.r * 0.72));
          bunkerNorm = Math.min(bunkerNorm, bd);
        }
      } else if (course === "bullseye") {
        const d = Math.hypot(x, z + 150);
        greenNorm = Math.min(greenNorm, d / 22);
      } else if (course === "mini-golf") {
        if (absX < 4.5 && z < 6.5 && z > -20.5) greenNorm = 0.25;
      }

      surfaceA[idx + 0] = byte(128 + fairwaySd * 10);
      surfaceA[idx + 1] = byte(greenNorm * 100);
      surfaceA[idx + 2] = byte(bunkerNorm * 100);
      surfaceA[idx + 3] = byte(128 + teeSd * 10);

      surfaceB[idx + 0] = byte(forest * 170);
      surfaceB[idx + 1] = byte(waterNorm * 100);
      surfaceB[idx + 2] = 0;
      surfaceB[idx + 3] = 255;
    }
  }

  // Rolling parkland / alpine horizon apron (zero flat void!)
  const around = 64;
  const rings = APRON_RINGS.length;
  const apron = new Float32Array(rings * around * 3);
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const rx = width * 0.5;
  const rz = depth * 0.5;
  for (let r = 0; r < rings; r++) {
    const dist = APRON_RINGS[r];
    for (let a = 0; a < around; a++) {
      const ang = (a / around) * Math.PI * 2;
      const ux = Math.cos(ang);
      const uz = Math.sin(ang);
      // Point on rectangle perimeter + radial ring distance
      const sx = Math.abs(ux) > 1e-4 ? rx / Math.abs(ux) : 1e9;
      const sz = Math.abs(uz) > 1e-4 ? rz / Math.abs(uz) : 1e9;
      const t = Math.min(sx, sz);
      const px = cx + ux * (t + dist);
      const pz = cz + uz * (t + dist);
      const hillFrac = Math.min(1, dist / 220);
      const wave =
        0.55 +
        0.30 * Math.sin(ang * 3 + 0.6) +
        0.22 * Math.cos(ang * 5 - 0.8) +
        0.14 * Math.sin(ang * 9 + r * 0.4);
      const py = r === 0 ? 0.5 : Math.max(0.5, hillFrac * preset.hillHeight * wave * (1 + dist / 450));
      const o = (r * around + a) * 3;
      apron[o + 0] = px;
      apron[o + 1] = py;
      apron[o + 2] = pz;
    }
  }

  // Dense Megaplant parkland forest around the arena perimeter (never blocking sightlines!)
  const rnd = mulberry32(course.split("").reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 1337));
  const plants: number[] = [];
  const addPlant = (
    kindIdx: number,
    x: number,
    y: number,
    z: number,
    h: number,
    slim: number,
    rotY: number,
    tint: readonly [number, number, number],
    amount: number,
  ) => {
    plants.push(kindIdx, x, y, z, h, slim, rotY, 0, tint[0], tint[1], tint[2], amount);
  };

  for (let i = 0; i < preset.treeCount; i++) {
    const ring = 1 + Math.floor(rnd() * rnd() * (rings - 3));
    const at = Math.floor(rnd() * around);
    const u = rnd();
    const v = rnd();
    const p = (ri: number, ai: number, c: number) => apron[(ri * around + (ai % around)) * 3 + c];
    const x = (p(ring, at, 0) * (1 - u) + p(ring, at + 1, 0) * u) * (1 - v) + (p(ring + 1, at, 0) * (1 - u) + p(ring + 1, at + 1, 0) * u) * v;
    const y = (p(ring, at, 1) * (1 - u) + p(ring, at + 1, 1) * u) * (1 - v) + (p(ring + 1, at, 1) * (1 - u) + p(ring + 1, at + 1, 1) * u) * v;
    const z = (p(ring, at, 2) * (1 - u) + p(ring, at + 1, 2) * u) * (1 - v) + (p(ring + 1, at, 2) * (1 - u) + p(ring + 1, at + 1, 2) * u) * v;
    if (Math.abs(x) < preset.treeClearX && z > preset.treeClearZMin && z < preset.treeClearZMax) continue;
    const dice = rnd();
    const kindIdx = dice < 0.38 ? 0 : dice < 0.65 ? 3 : dice < 0.84 ? 2 : 1; // oak, spruce, birch, maple
    const tint = kindIdx === 3
      ? SPRUCE_TINTS[Math.floor(rnd() * SPRUCE_TINTS.length)]
      : SUMMER_TINTS[Math.floor(rnd() * SUMMER_TINTS.length)];
    const h = 14 + rnd() * 18 + ring * 2.2;
    addPlant(kindIdx, x, y - 0.5, z, h, 0.92 + rnd() * 0.22, rnd() * Math.PI * 2, tint, 0.45);
  }

  const parts: { name: keyof HqHoleHead["blobs"]; data: Float32Array | Uint8Array }[] = [
    { name: "heights", data: heights },
    { name: "surfaceA", data: surfaceA },
    { name: "surfaceB", data: surfaceB },
    { name: "apron", data: apron },
    { name: "plants", data: new Float32Array(plants) },
  ];
  const blobs = {} as HqHoleHead["blobs"];
  let blobSize = 0;
  for (const p of parts) {
    blobs[p.name] = { at: blobSize, count: p.data.length, type: p.data instanceof Uint8Array ? "u8" : "f32" };
    blobSize += Math.ceil(p.data.byteLength / 4) * 4;
  }

  const head: HqHoleHead = {
    v: HQ_VERSION,
    key,
    course,
    hole: 1,
    par: 3,
    autumn: !!opts.autumn,
    block: false,
    arch: {
      archetype: "parkland",
      openness: 0.6,
      windExposure: 0.2,
      features: [],
      landmarks: [],
    } as unknown as HqHoleHead["arch"],
    timeOfDay: "day",
    sun: [0.45, 0.72, 0.42],
    rect: { minX, minZ, width, depth },
    grid: { nx, nz },
    surface: { res, fringeNorm: 1.08 },
    apron: { around, rings },
    waterLevel: -20,
    tee: opts.tee ?? preset.tee,
    teeHeading: opts.teeHeading ?? 0,
    pin: opts.pin ?? preset.pin,
    plants: HQ_PLANTS,
    plantFloats: HQ_PLANT_FLOATS,
    blobs,
  };

  const jsonBytes = new TextEncoder().encode(JSON.stringify(head));
  const jsonPadded = Math.ceil(jsonBytes.length / 4) * 4;
  const total = 8 + jsonPadded + blobSize;
  const buf = new ArrayBuffer(total);
  const view = new DataView(buf);
  const out = new Uint8Array(buf);
  out[0] = 0x53; // S
  out[1] = 0x57; // W
  out[2] = 0x48; // H
  out[3] = 0x51; // Q
  view.setUint32(4, jsonPadded, true);
  out.set(jsonBytes, 8);
  for (let i = jsonBytes.length; i < jsonPadded; i++) out[8 + i] = 0x20;
  let off = 8 + jsonPadded;
  for (const p of parts) {
    out.set(new Uint8Array(p.data.buffer, p.data.byteOffset, p.data.byteLength), off);
    off += Math.ceil(p.data.byteLength / 4) * 4;
  }
  return buf;
}
