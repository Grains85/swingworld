// ============================================================================
// Trees that stop a golf ball.
//
// Each tree is a trunk and a crown. The trunk is solid: a ball that meets it
// comes off the bark. The crown is porous: every metre a ball flies inside one
// it may meet a branch, which takes most of its pace and spin and drops it, so
// a ball hit into a tree usually falls out under it and now and then gets
// through. A broadleaf crown is an ellipsoid on top of the trunk; a conifer's
// is a cone that comes nearly down to the ground.
//
// The dice are thrown from a seed made of the shot itself, so the same shot
// always ends in the same place - a shot tried out beforehand (the engine's
// predictRest) and the shot then played meet the same branches.
//
// The model is the one Sim Clash describes for its courses (MIT,
// https://github.com/robertjackson-engage/sim-clash, lib/tree-obstacles.js);
// written afresh for Swingworld's trees and coordinates (y up).
//
// Pure: no three.js, no DOM (tested under Node).
// ============================================================================

/** A tree as the scenery built it: where it stands, how tall it is and how wide its crown. */
export type TreeObstacleSpec = {
  x: number;
  z: number;
  height: number;
  crownRadius: number;
  conifer: boolean;
  /** A pillar, not a tree: solid from the ground to its top and this far from its middle (m), with no crown (a hole's set pieces: holeSetPieces.ts). */
  trunkRadius?: number;
};

export type TreeHit = "trunk" | "branch";

type Tree = {
  x: number;
  z: number;
  /** ground under the tree */
  base: number;
  top: number;
  trunkRadius: number;
  trunkTop: number;
  crownRadius: number;
  /** broadleaf: centre and half height of the crown's ellipsoid; conifer: foot of the cone */
  crownY: number;
  crownHalf: number;
  conifer: boolean;
};

/** What one shot has met so far (make one per shot with newTreeShot). */
export type TreeShot = {
  rng: number;
  /** Trees whose branches this ball has already met: it is falling out of them. */
  through: Set<Tree>;
  hits: number;
};

const BALL_RADIUS = 0.021335;
const CELL_M = 8;
/** Trees shorter than this are bushes: a ball flies through (m). */
const MIN_HEIGHT_M = 4;
/** The share of its speed into the bark a ball keeps coming off it. */
const TRUNK_RESTITUTION = 0.45;
/** ... and the share of its speed along the bark, and of its spin. */
const TRUNK_SLIDE_KEEP = 0.7;
const TRUNK_SPIN_KEEP = 0.3;
/** Chance per metre flown inside a crown of meeting a branch. */
export const BRANCH_PER_M = 0.28;
/** A ball off a branch keeps this share of its speed across the ground, the other way ... */
const BRANCH_BACK = 0.08;
/** ... and falls at this plus a share of the speed it came in with (m/s). */
const BRANCH_DROP_MPS = 1.5;
const BRANCH_DROP_SHARE = 0.12;
const BRANCH_SPIN_KEEP = 0.15;
/** No shot meets more than this many trunks: after that a trunk takes all the pace (no endless rattling in a wood). */
const MAX_TRUNK_HITS = 6;

/** A seed for a shot's dice from the numbers that make the shot (where it starts, its velocity and spin). */
export function treeShotSeed(...parts: number[]): number {
  let h = 2166136261;
  for (const p of parts) {
    // to the millimetre: two shots that differ by less are the same shot
    let v = Math.round(p * 1000) | 0;
    for (let i = 0; i < 4; i++) {
      h ^= v & 0xff;
      h = Math.imul(h, 16777619);
      v >>= 8;
    }
  }
  return h >>> 0;
}

export function newTreeShot(seed: number): TreeShot {
  return { rng: seed >>> 0 || 1, through: new Set(), hits: 0 };
}

/** mulberry32: the next number in [0, 1) of a shot's dice. */
function roll(shot: TreeShot): number {
  shot.rng = (shot.rng + 0x6d2b79f5) >>> 0;
  let t = shot.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

type V3 = { x: number; y: number; z: number };

export class TreeField {
  private readonly cells = new Map<number, Tree[]>();
  readonly count: number;

  /**
   * @param specs the trees the scenery built
   * @param groundAt height of the ground at a spot (the trees stand on it)
   */
  constructor(specs: readonly TreeObstacleSpec[], groundAt: (x: number, z: number) => number) {
    let count = 0;
    for (const s of specs) {
      if (!(s.height >= MIN_HEIGHT_M) || !(s.crownRadius > 0) || !Number.isFinite(s.x) || !Number.isFinite(s.z)) continue;
      const base = groundAt(s.x, s.z);
      const tree: Tree = s.trunkRadius
        ? {
            // a pillar: all trunk (its "crown" is put above its own top, where no ball is tested)
            x: s.x, z: s.z, base, top: base + s.height,
            trunkRadius: s.trunkRadius,
            trunkTop: base + s.height,
            crownRadius: s.trunkRadius,
            crownY: base + s.height + 1,
            crownHalf: 0.01,
            conifer: false,
          }
        : s.conifer
        ? {
            x: s.x, z: s.z, base, top: base + s.height,
            trunkRadius: 0.1 + 0.01 * s.height,
            trunkTop: base + s.height * 0.8,
            crownRadius: s.crownRadius,
            crownY: base + s.height * 0.1,
            crownHalf: 0,
            conifer: true,
          }
        : {
            x: s.x, z: s.z, base, top: base + s.height,
            trunkRadius: 0.12 + 0.012 * s.height,
            trunkTop: base + s.height * 0.6,
            crownRadius: s.crownRadius,
            // the leaf mass: from three tenths of the way up to the top
            crownY: base + s.height * 0.65,
            crownHalf: s.height * 0.35,
            conifer: false,
          };
      const reach = tree.crownRadius + 1;
      const x0 = Math.floor((s.x - reach) / CELL_M);
      const x1 = Math.floor((s.x + reach) / CELL_M);
      const z0 = Math.floor((s.z - reach) / CELL_M);
      const z1 = Math.floor((s.z + reach) / CELL_M);
      for (let cx = x0; cx <= x1; cx++) {
        for (let cz = z0; cz <= z1; cz++) {
          const key = cellKey(cx, cz);
          const list = this.cells.get(key);
          if (list) list.push(tree);
          else this.cells.set(key, [tree]);
        }
      }
      count++;
    }
    this.count = count;
  }

  /** Ghost and junior swings still cross visible trees. Never change their trajectory. */
  visualContact(pos: V3): TreeHit | null {
    const trees = this.cells.get(cellKey(Math.floor(pos.x / CELL_M), Math.floor(pos.z / CELL_M)));
    if (!trees) return null;
    for (const tree of trees) {
      if (pos.y > tree.top || pos.y < tree.base - .5) continue;
      const dx = pos.x - tree.x, dz = pos.z - tree.z;
      if (pos.y <= tree.trunkTop && dx * dx + dz * dz <= (tree.trunkRadius + BALL_RADIUS) ** 2) return "trunk";
      if (insideCrown(tree, dx, pos.y, dz)) return "branch";
    }
    return null;
  }

  /**
   * One step of a shot: `pos` is where the ball is now, having moved `vel * h` to get there. A ball
   * that met a trunk or a branch on the way has its `pos`, `vel` and `spin` changed.
   */
  step(pos: V3, vel: V3, spin: V3, shot: TreeShot, h: number): TreeHit | null {
    const trees = this.cells.get(cellKey(Math.floor(pos.x / CELL_M), Math.floor(pos.z / CELL_M)));
    if (!trees) return null;
    for (const tree of trees) {
      if (pos.y > tree.top || pos.y < tree.base - 0.5) continue;
      const dx = pos.x - tree.x;
      const dz = pos.z - tree.z;
      const reach = tree.crownRadius + 1;
      if (dx * dx + dz * dz > reach * reach) continue;

      // The trunk: the path of this step against the trunk's circle (a fast ball covers more than a
      // trunk's width in one step, so where it is now is not enough).
      if (pos.y <= tree.trunkTop) {
        const r = tree.trunkRadius + BALL_RADIUS;
        const px = dx - vel.x * h;
        const pz = dz - vel.z * h;
        const sx = dx - px;
        const sz = dz - pz;
        // where along the step the ball first touches the bark (a ball already inside is pushed out the way it lies)
        const a = sx * sx + sz * sz;
        const b2 = px * sx + pz * sz;
        const c = px * px + pz * pz - r * r;
        let hx = px;
        let hz = pz;
        let touched = c <= 0;
        if (!touched && a > 1e-12) {
          const disc = b2 * b2 - a * c;
          if (disc >= 0) {
            const t = (-b2 - Math.sqrt(disc)) / a;
            if (t >= 0 && t <= 1) {
              touched = true;
              hx = px + sx * t;
              hz = pz + sz * t;
            }
          }
        }
        if (touched) {
          const d = Math.hypot(hx, hz);
          let nx = d > 1e-6 ? hx / d : 0;
          let nz = d > 1e-6 ? hz / d : 0;
          if (d <= 1e-6) {
            const sp = Math.hypot(vel.x, vel.z) || 1;
            nx = -vel.x / sp;
            nz = -vel.z / sp;
          }
          const vn = vel.x * nx + vel.z * nz;
          if (vn < 0) {
            shot.hits += 1;
            const dead = shot.hits > MAX_TRUNK_HITS;
            const tx = vel.x - vn * nx;
            const tz = vel.z - vn * nz;
            const back = dead ? 0 : -vn * TRUNK_RESTITUTION;
            const slide = dead ? 0 : TRUNK_SLIDE_KEEP;
            vel.x = tx * slide + nx * back;
            vel.z = tz * slide + nz * back;
            vel.y *= dead ? 0 : TRUNK_SLIDE_KEEP;
            spin.x *= TRUNK_SPIN_KEEP;
            spin.y *= TRUNK_SPIN_KEEP;
            spin.z *= TRUNK_SPIN_KEEP;
            pos.x = tree.x + nx * (r + 0.004);
            pos.z = tree.z + nz * (r + 0.004);
            return "trunk";
          }
        }
      }

      // The crown: a chance of a branch for the length flown inside it
      if (shot.through.has(tree) || !insideCrown(tree, dx, pos.y, dz)) continue;
      const speed = Math.hypot(vel.x, vel.y, vel.z);
      const chance = 1 - Math.exp(-BRANCH_PER_M * speed * h);
      if (roll(shot) >= chance) continue;
      shot.through.add(tree);
      shot.hits += 1;
      vel.x *= -BRANCH_BACK;
      vel.z *= -BRANCH_BACK;
      vel.y = -(BRANCH_DROP_MPS + BRANCH_DROP_SHARE * speed);
      spin.x *= BRANCH_SPIN_KEEP;
      spin.y *= BRANCH_SPIN_KEEP;
      spin.z *= BRANCH_SPIN_KEEP;
      return "branch";
    }
    return null;
  }
}

function cellKey(cx: number, cz: number): number {
  return (cx + 16384) * 32768 + (cz + 16384);
}

function insideCrown(tree: Tree, dx: number, y: number, dz: number): boolean {
  if (tree.conifer) {
    if (y < tree.crownY) return false;
    // a cone: its full width at the foot, nothing at the top
    const r = tree.crownRadius * (1 - (y - tree.crownY) / Math.max(0.1, tree.top - tree.crownY));
    return dx * dx + dz * dz <= r * r;
  }
  const u = dx / tree.crownRadius;
  const v = (y - tree.crownY) / tree.crownHalf;
  const w = dz / tree.crownRadius;
  return u * u + v * v + w * w <= 1;
}
