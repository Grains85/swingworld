// The Block World: the analytic side of the two block courses.
//
// Outside the playing corridor (fairway, green, tee, bunkers, ponds) the ground of these courses is
// made of square columns of whole blocks. This file decides how high every column is and what it is
// made of — a mountain pass, a volcano, a village plain, a cave, an island in the sky... — and the
// same numbers feed the ball physics (CourseField.sampleHeight) and the picture (blockWorld.ts), so
// what you see is what the ball hits.
import type { CourseThemeId, GolfHoleSpec } from "./courseTypes";

export type BlockBiome =
  | "sky-tee"
  | "village"
  | "mountain-pass"
  | "volcano"
  | "cave"
  | "sky-islands"
  | "ocean-cliff"
  | "mesa";

const BIOME_ORDER: BlockBiome[] = ["sky-tee", "village", "mountain-pass", "volcano", "cave", "sky-islands", "ocean-cliff", "mesa"];

/** Side of one column, metres. */
export const BLOCK_CELL = 2;

export const BlockType = {
  Grass: 0,
  Stone: 1,
  Snow: 2,
  Sand: 3,
  Basalt: 4,
  Lava: 5,
  Terracotta: 6,
  Farmland: 7,
  Wheat: 8,
  Path: 9,
  Void: 10,
  RedSand: 11,
  EmberRock: 12,
  Jungle: 13,
} as const;
export type BlockType = (typeof BlockType)[keyof typeof BlockType];

export function isBlockTheme(theme: string): boolean {
  return theme === "block-valley" || theme === "block-kingdom";
}

/**
 * Turns a course's holes into Block World holes: every hole gets a biome, a tee raised on a tower
 * (a huge one on the sky-tee holes) and, for the islands in the sky, the whole hole lifted far above
 * the sea. Lengths, shapes, bunkers and greens are left exactly as they were.
 */
export function withBlockWorld(holes: GolfHoleSpec[], theme: CourseThemeId): GolfHoleSpec[] {
  const shift = theme === "block-kingdom" ? 3 : 0;
  return holes.map((h, i) => {
    const biome = BIOME_ORDER[(i + shift) % BIOME_ORDER.length];
    const tower =
      biome === "sky-tee" ? 36 + (i % 3) * 7
      : biome === "mountain-pass" ? 18
      : biome === "mesa" ? 16
      : biome === "volcano" ? 12
      : biome === "sky-islands" ? 10
      : 6 + (i % 3) * 2;
    const lift = biome === "sky-islands" ? 46 : biome === "ocean-cliff" ? 9 : 0;
    const start = Math.max(3, Math.round(h.teeElevation)) + lift;
    const green = Math.max(3, Math.round(h.greenElevation)) + lift;
    return {
      ...h,
      blockBiome: biome,
      blockTower: tower,
      teeElevation: start + tower,
      greenElevation: green,
      terrainLayout: "valley",
      coastal: false,
      mounds: [],
      // no sand at the foot of the tee tower (and none within a chip of any tee)
      bunkers: h.bunkers.filter((b) => Math.hypot(b.x - h.teePos[0], b.z - h.teePos[1]) > Math.max(60, 13 + tower * 0.5 + 16)),
      // the sea far below is the hazard on an island in the sky; a pond up there would have to float
      waterHazards: biome === "sky-islands" ? [] : h.waterHazards,
      // (and with its water gone the hole has nothing for a bridge to cross)
      hasBridge: biome === "sky-islands" ? false : h.hasBridge,
    };
  });
}

// ---------------------------------------------------------------------------
// Noise
// ---------------------------------------------------------------------------
export function blockHash(ix: number, iz: number, seed: number): number {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iz | 0, 668265263) ^ Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function vnoise(x: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = blockHash(ix, iz, seed);
  const b = blockHash(ix + 1, iz, seed);
  const c = blockHash(ix, iz + 1, seed);
  const d = blockHash(ix + 1, iz + 1, seed);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

/** 0..1, three octaves. */
export function blockFbm(x: number, z: number, seed: number): number {
  return vnoise(x, z, seed) * 0.57 + vnoise(x * 2.1, z * 2.1, seed + 1) * 0.29 + vnoise(x * 4.3, z * 4.3, seed + 2) * 0.14;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

export type BlockClosest = { dist: number; t: number; alongX: number; alongZ: number; tx: number; tz: number };

/** What the Block World needs to know about the hole it surrounds (CourseField provides it). */
export type BlockEnv = {
  hole: GolfHoleSpec;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  waterLevel: number;
  seed: number;
  closest(x: number, z: number): BlockClosest;
  /** The smooth ground of the corridor: base elevation plus the fairway's own roll. */
  ground0(x: number, z: number, cl: BlockClosest): number;
  greenNorm(x: number, z: number): number;
  bunkerNorm(x: number, z: number): number;
  waterNorm(x: number, z: number): number;
  pointAt(t: number): { x: number; z: number; tx: number; tz: number };
  /** What the hole itself cuts into and lays over its land (a river, the view from the tee, the valley's roll). */
  sculpt(x: number, z: number, h: number, cl: BlockClosest): number;
};

/**
 * One column. `h` is its top, with the hole's own shaping in it: what is drawn, and what the ball
 * hits wherever the column is drawn (`solid`). `land` is the top before that shaping: ground that
 * is not drawn as a column blends to it and is shaped at the very point asked for, so it stays smooth.
 */
export type BlockCell = { h: number; land: number; type: BlockType; solid: boolean };

export class BlockField {
  readonly biome: BlockBiome;
  readonly tower: number;
  readonly sea: number;
  readonly seed: number;
  /** +1: the "special" side of the hole (volcano, sea) is to the right of play, -1: to the left. */
  readonly sideSign: number;
  readonly ox: number;
  readonly oz: number;
  readonly nx: number;
  readonly nz: number;
  /** Volcano centre and size (volcano holes only). */
  readonly volcano: { x: number; z: number; r: number; h: number; base: number; toward: number } | null = null;
  private readonly H: Float32Array;
  private readonly L: Float32Array;
  private readonly T: Uint8Array;
  private readonly S: Uint8Array;
  private readonly env: BlockEnv;
  private readonly towerR1: number;
  private readonly scratch: BlockCell = { h: 0, land: 0, type: BlockType.Grass, solid: false };

  constructor(env: BlockEnv) {
    this.env = env;
    const hole = env.hole;
    this.biome = hole.blockBiome ?? "mountain-pass";
    this.tower = hole.blockTower ?? 0;
    this.sea = env.waterLevel;
    this.seed = Math.round(env.seed * 10) + 977;
    this.sideSign = hole.holeNumber % 2 === 1 ? 1 : -1;
    this.towerR1 = 13 + this.tower * 0.5;
    const C = BLOCK_CELL;
    this.ox = Math.floor(env.bounds.minX / C) * C;
    this.oz = Math.floor(env.bounds.minZ / C) * C;
    this.nx = Math.ceil((env.bounds.maxX - this.ox) / C);
    this.nz = Math.ceil((env.bounds.maxZ - this.oz) / C);
    this.H = new Float32Array(this.nx * this.nz).fill(Number.NaN);
    this.L = new Float32Array(this.nx * this.nz);
    this.T = new Uint8Array(this.nx * this.nz);
    this.S = new Uint8Array(this.nx * this.nz);
    if (this.biome === "volcano") {
      const p = env.pointAt(0.55);
      const off = hole.fairwayWidth * 0.5 + 62;
      const vx = p.x + -p.tz * this.sideSign * off;
      const vz = p.z + p.tx * this.sideSign * off;
      this.volcano = {
        x: vx,
        z: vz,
        r: 64,
        h: 74,
        base: env.ground0(p.x, p.z, env.closest(p.x, p.z)),
        toward: Math.atan2(p.z - vz, p.x - vx),
      };
    }
  }

  /** How much of the Block World applies at this exact point: 0 on the playing corridor, 1 in the scenery. */
  blend(x: number, z: number, cl: BlockClosest): number {
    const hole = this.env.hole;
    const halfFw = hole.fairwayWidth * 0.5;
    let k = smoothstep(halfFw + 4, halfFw + 7, cl.dist);
    if (this.tower > 0) {
      const teeD = Math.hypot(x - hole.teePos[0], z - hole.teePos[1]);
      k = Math.max(k, 1 - smoothstep(this.towerR1 + 2.5, this.towerR1 + 4.5, teeD));
    }
    if (k <= 0) return 0;
    k *= smoothstep(1.7, 2.0, this.env.greenNorm(x, z));
    if (k <= 0) return 0;
    k *= smoothstep(1.5, 1.75, this.env.bunkerNorm(x, z));
    if (k <= 0) return 0;
    k *= smoothstep(1.42, 1.65, this.env.waterNorm(x, z));
    return k;
  }

  /** The column that contains the point. The returned object is reused — read it, don't keep it. */
  at(x: number, z: number): BlockCell {
    const C = BLOCK_CELL;
    const ix = Math.floor((x - this.ox) / C);
    const iz = Math.floor((z - this.oz) / C);
    return this.cell(ix, iz);
  }

  cell(ix: number, iz: number): BlockCell {
    const out = this.scratch;
    if (ix < 0 || iz < 0 || ix >= this.nx || iz >= this.nz) {
      this.compute(ix, iz, out);
      out.solid = false;
      return out;
    }
    const i = iz * this.nx + ix;
    if (Number.isNaN(this.H[i])) {
      this.compute(ix, iz, out);
      this.H[i] = out.h;
      this.L[i] = out.land;
      this.T[i] = out.type;
      this.S[i] = out.solid ? 1 : 0;
      return out;
    }
    out.h = this.H[i];
    out.land = this.L[i];
    out.type = this.T[i] as BlockType;
    out.solid = this.S[i] === 1;
    return out;
  }

  /**
   * Where the smooth terrain mesh must sit so that it never pokes through the columns that replace
   * it: at or below the lowest column around the point.
   */
  hiddenMeshHeight(x: number, z: number, y: number): number {
    const C = BLOCK_CELL;
    const ix = Math.floor((x - this.ox) / C);
    const iz = Math.floor((z - this.oz) / C);
    if (!this.cell(ix, iz).solid) return y;
    let low = y;
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const c = this.cell(ix + dx, iz + dz);
        if (c.solid && c.h < low) low = c.h;
      }
    }
    return low - 0.3;
  }

  private compute(ix: number, iz: number, out: BlockCell): void {
    const env = this.env;
    const hole = env.hole;
    const C = BLOCK_CELL;
    const x = this.ox + (ix + 0.5) * C;
    const z = this.oz + (iz + 0.5) * C;
    const cl = env.closest(x, z);
    const halfFw = hole.fairwayWidth * 0.5;
    const d = cl.dist - halfFw;
    const side = (x - cl.alongX) * -cl.tz + (z - cl.alongZ) * cl.tx;
    const g0 = env.ground0(x, z, cl);
    const teeD = Math.hypot(x - hole.teePos[0], z - hole.teePos[1]);
    const sd = this.seed;
    const n = blockFbm(x / 64, z / 64, sd);
    const n2 = blockFbm(x / 21, z / 21, sd + 11);
    const n3 = blockFbm(x / 9, z / 9, sd + 23);
    const ap = smoothstep(8, 20, d);
    let h = g0;
    let type: BlockType = BlockType.Grass;

    switch (this.biome) {
      case "mountain-pass": {
        const rise = smoothstep(9, 64, d + (n2 - 0.5) * 10);
        h = g0 + rise * (26 + 52 * n) + ap * (n3 - 0.5) * 6;
        const rel = h - g0;
        type = rel > 44 ? BlockType.Snow : rel > 14 + n3 * 8 ? BlockType.Stone : BlockType.Grass;
        break;
      }
      case "sky-tee": {
        const rise = smoothstep(12, 70, d);
        h = g0 + ap * n3 * 3 + rise * (4 + 46 * n * n2);
        type = h - g0 > 18 ? BlockType.Stone : BlockType.Grass;
        break;
      }
      case "village": {
        const far = smoothstep(46, 90, d);
        h = g0 + far * (4 + 24 * n) + ap * Math.round(n2 * 2);
        if (d > 10 && d < 46) {
          const r = blockHash(Math.floor(x / 12), Math.floor(z / 12), sd + 5);
          if (r < 0.2) {
            h = g0;
            type = Math.floor(x / C) % 2 === 0 ? BlockType.Wheat : BlockType.Farmland;
          } else if (blockFbm(x / 30, z / 30, sd + 40) > 0.47 && blockFbm(x / 30, z / 30, sd + 40) < 0.53) {
            h = g0;
            type = BlockType.Path;
          }
        } else if (h - g0 > 16) {
          type = BlockType.Stone;
        }
        break;
      }
      case "volcano": {
        const v = this.volcano!;
        const r = Math.hypot(x - v.x, z - v.z);
        h = g0 + ap * (n3 - 0.3) * 4 + smoothstep(20, 80, d) * n * 16;
        type = d < 11 + n3 * 8 ? BlockType.Grass : n3 > 0.62 ? BlockType.EmberRock : BlockType.Basalt;
        if (d > 16 && n2 > 0.64 && r > v.r * 0.95) {
          h = g0 - 2;
          type = BlockType.Lava;
        }
        if (r < v.r + 9) {
          const ang = Math.atan2(z - v.z, x - v.x);
          let stream = false;
          for (let k = 0; k < 3; k++) {
            const a = v.toward + (k - 1) * 0.6 + 0.08 + Math.sin(r * 0.13 + k * 2.1) * 0.13;
            let da = ang - a;
            da -= Math.round(da / (Math.PI * 2)) * Math.PI * 2;
            if (Math.abs(da) * Math.max(8, r) < 4.2) stream = true;
          }
          if (r < v.r) {
            const rim = 12;
            let ch = v.base + v.h * Math.pow(1 - Math.max(rim, r) / v.r, 0.82) + (n3 - 0.5) * 3;
            let ct: BlockType = n3 > 0.66 ? BlockType.EmberRock : BlockType.Basalt;
            if (r < rim) {
              ch -= 5;
              ct = BlockType.Lava;
            } else if (stream) {
              ct = BlockType.Lava;
            }
            // the cone stands back from the fairway: its foot never spills onto the playing corridor
            ch = g0 + (ch - g0) * smoothstep(7, 18, d);
            if (ch > h) {
              h = ch;
              type = ct;
            }
          } else if (stream && d > 12) {
            // each stream ends in a pool at the foot of the cone
            h = g0 - 1;
            type = BlockType.Lava;
          }
        }
        break;
      }
      case "cave": {
        const m = smoothstep(0.24, 0.3, cl.t) * (1 - smoothstep(0.6, 0.66, cl.t));
        const wall = smoothstep(8, 13, d + (n3 - 0.5) * 3);
        const hills = smoothstep(12, 60, d) * (8 + 22 * n);
        let rel = Math.max(hills, m * wall * (30 + n2 * 10));
        const gr = hole.greenRadius;
        const gx = x - hole.greenPos[0];
        const gz = z - hole.greenPos[1];
        const gD = Math.hypot(gx, gz);
        if (gD < gr * 4.6) {
          const end = env.pointAt(1);
          const behind = gx * end.tx + gz * end.tz;
          const gm = smoothstep(gr * 1.9, gr * 1.9 + 7, gD) * smoothstep(-gr * 0.9, gr * 0.2, behind);
          rel = Math.max(rel, gm * (26 + n2 * 8) * (1 - smoothstep(gr * 3.4, gr * 4.6, gD) * 0.5));
        }
        h = g0 + rel;
        type = rel > 5 ? BlockType.Stone : BlockType.Grass;
        break;
      }
      case "sky-islands": {
        const edge = d + (n2 - 0.5) * 16 + (n3 - 0.5) * 5;
        if (edge > 15) {
          h = this.sea - 1.2;
          type = BlockType.Void;
        } else {
          h = g0 + ap * (n3 - 0.5) * 3;
        }
        break;
      }
      case "ocean-cliff": {
        if (this.sideSign * side > 0) {
          const edge = d + (n2 - 0.5) * 12;
          if (edge > 13) {
            if (blockFbm(x / 16, z / 16, sd + 31) > 0.73 && d > 26 && d < 84) {
              h = g0 - 2 - (1 - n3) * 5;
              type = BlockType.Stone;
            } else {
              h = this.sea - 1.2;
              type = BlockType.Void;
            }
          } else if (edge > 9) {
            type = BlockType.Stone;
          }
        } else {
          const rise = smoothstep(10, 66, d);
          h = g0 + rise * (10 + 32 * n) + ap * n3 * 3;
          type = h - g0 > 30 ? BlockType.Stone : BlockType.Jungle;
        }
        break;
      }
      case "mesa": {
        const m = blockFbm(x / 46, z / 46, sd + 7);
        const k = smoothstep(9, 34, d + (n2 - 0.5) * 8);
        const tier = Math.floor(k * (1.2 + m * 4.4));
        h = g0 + tier * 8 + (tier > 0 ? Math.round(n3 * 2) : ap * n3 * 2);
        type = tier > 0 ? BlockType.Terracotta : d > 9 ? BlockType.RedSand : BlockType.Grass;
        break;
      }
    }

    // beside a bunker, a pond or the green the scenery eases down to the ground the hazard lies in,
    // so no cliff ever stands with its foot in the sand
    if (type !== BlockType.Void && h > g0) {
      const ease = Math.min(
        smoothstep(1.75, 2.7, env.bunkerNorm(x, z)),
        smoothstep(1.65, 2.5, env.waterNorm(x, z)),
        this.biome === "cave" ? 1 : smoothstep(2.0, 2.9, env.greenNorm(x, z)),
      );
      if (ease < 1) h = g0 + (h - g0) * ease;
    }

    // the tee stands on a tower of its own
    let inTower = false;
    if (this.tower > 0) {
      const R1 = this.towerR1;
      const r = teeD + (blockFbm(x / 8, z / 8, sd + 3) - 0.5) * 5;
      if (teeD < 13) {
        h = hole.teeElevation;
        if (type !== BlockType.Terracotta) type = BlockType.Grass;
        inTower = true;
      } else if (r < R1) {
        const th = g0 + this.tower * (1 - smoothstep(13, R1, r));
        if (th > h) {
          h = th;
          if (this.biome === "volcano") type = BlockType.Basalt;
          else if (this.biome === "mesa") type = BlockType.Terracotta;
          else type = this.tower > 20 || hole.teeElevation - th > 3 ? BlockType.Stone : BlockType.Grass;
        }
        inTower = teeD < R1 + 1;
      }
    }

    out.land = Math.round(h);
    // (the void is no ground: there is nothing there to shape)
    out.h = type === BlockType.Void ? out.land : Math.round(env.sculpt(x, z, h, cl));
    out.type = type;
    // drawn as columns only where the whole column lies in the scenery (see blend)
    const inScenery = cl.dist >= halfFw + 8.5 || (inTower && teeD > 13.5);
    out.solid =
      inScenery &&
      env.greenNorm(x, z) > 2.25 &&
      env.bunkerNorm(x, z) > 2.0 &&
      env.waterNorm(x, z) > 1.9;
  }
}
