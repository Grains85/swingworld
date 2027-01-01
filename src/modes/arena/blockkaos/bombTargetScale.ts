
// ============================================================================
// Blockkaos Bomb — BARN / VUXEN target sizing.
// Each separate target structure (a tower, a wall, an island, a ship ...) is
// scaled uniformly around its own base centre, so structures grow in place:
// the visible object and its hit volume grow together in the Three.js fallback
// and in the voxel packet sent to Unreal, gaps between structures shrink rather
// than grow, and nothing drifts toward the tee. Ground, tee, mountains and
// non-destructible scenery stay as they are.
// ============================================================================

import { getProfileForgiveness, isKidsMode } from "../../../core/playerProfile";
import { VOXEL_FLAG_TNT, VOXEL_FLAG_DESTRUCTIBLE, VOXEL_FLAG_GLOW, VoxelMat, type VoxelBlock, type VoxelMatId, type VoxelSceneSpec } from "./palette";

/** Adult targets are modestly larger than the original layout; kids targets much larger. */
export const BOMB_TARGET_SCALE_ADULT = 1.2;
export const BOMB_TARGET_SCALE_KIDS = 1.5;

export function bombTargetScale(kids: boolean = isKidsMode()): number {
  return kids ? BOMB_TARGET_SCALE_KIDS : BOMB_TARGET_SCALE_ADULT;
}

type Cluster = { members: VoxelBlock[]; tag: string | undefined };

/** Group destructible blocks into connected structures (boxes closer than gap metres touch). */
function clusterVoxels(list: VoxelBlock[], gap: number): Cluster[] {
  const n = list.length;
  const parent = Array.from({ length: n }, (_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  };
  const near = (a: VoxelBlock, b: VoxelBlock) =>
    Math.abs(a.x - b.x) <= (a.sx + b.sx) * 0.5 + gap &&
    Math.abs(a.y - b.y) <= (a.sy + b.sy) * 0.5 + gap &&
    Math.abs(a.z - b.z) <= (a.sz + b.sz) * 0.5 + gap;
  // Spatial hash keeps this linear-ish for 800+ block levels.
  const cell = 6;
  const grid = new Map<string, number[]>();
  const key = (x: number, y: number, z: number) => x + "," + y + "," + z;
  for (let i = 0; i < n; i++) {
    const v = list[i];
    const k = key(Math.floor(v.x / cell), Math.floor(v.y / cell), Math.floor(v.z / cell));
    let arr = grid.get(k);
    if (!arr) grid.set(k, (arr = []));
    arr.push(i);
  }
  for (let i = 0; i < n; i++) {
    const v = list[i];
    const gx = Math.floor(v.x / cell), gy = Math.floor(v.y / cell), gz = Math.floor(v.z / cell);
    const span = 1 + Math.ceil((Math.max(v.sx, v.sy, v.sz) + gap) / cell);
    for (let dx = -span; dx <= span; dx++)
      for (let dy = -span; dy <= span; dy++)
        for (let dz = -span; dz <= span; dz++) {
          const arr = grid.get(key(gx + dx, gy + dy, gz + dz));
          if (!arr) continue;
          for (const j of arr) {
            if (j <= i) continue;
            if (near(v, list[j])) {
              const a = find(i), b = find(j);
              if (a !== b) parent[a] = b;
            }
          }
        }
  }
  const groups = new Map<number, Cluster>();
  for (let i = 0; i < n; i++) {
    const r = find(i);
    let g = groups.get(r);
    if (!g) groups.set(r, (g = { members: [], tag: list[i].tag }));
    g.members.push(list[i]);
  }
  return [...groups.values()];
}

function bounds(members: VoxelBlock[]) {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, baseY = Infinity;
  for (const v of members) {
    minX = Math.min(minX, v.x - v.sx * 0.5);
    maxX = Math.max(maxX, v.x + v.sx * 0.5);
    minZ = Math.min(minZ, v.z - v.sz * 0.5);
    maxZ = Math.max(maxZ, v.z + v.sz * 0.5);
    baseY = Math.min(baseY, v.y - v.sy * 0.5);
  }
  return { cx: (minX + maxX) * 0.5, cz: (minZ + maxZ) * 0.5, baseY, minX, maxX, minZ, maxZ };
}

function scaleClusters(spec: VoxelSceneSpec, s: number): void {
  
  const targets = spec.voxels.filter((v) => (v.flags & VOXEL_FLAG_DESTRUCTIBLE) !== 0);
  if (targets.length === 0 && spec.mobs.length === 0) return;

  let clusters = targets.length ? clusterVoxels(targets, 0.6) : [];
  // Small fragments (a lone island slab, a flag) join the nearest sizeable structure.
  const big = clusters.filter((c) => c.members.length >= 4);
  if (big.length > 0) {
    for (const c of clusters) {
      if (c.members.length >= 4) continue;
      const cb = bounds(c.members);
      let best = big[0], bestD = Infinity;
      for (const b of big) {
        const bb = bounds(b.members);
        const d = Math.hypot(bb.cx - cb.cx, bb.cz - cb.cz);
        if (d < bestD) { bestD = d; best = b; }
      }
      best.members.push(...c.members);
    }
    clusters = big;
  }

  type Anchor = { cx: number; cz: number; by: number };
  const anchors: Array<Anchor & { members: VoxelBlock[] }> = [];
  for (const c of clusters) {
    const b = bounds(c.members);
    // Structures standing on the ground grow from the ground; floating ones from their own base.
    const by = b.baseY > 1.5 ? b.baseY : Math.min(b.baseY, 0);
    anchors.push({ cx: b.cx, cz: b.cz, by, members: c.members });
    for (const v of c.members) {
      v.x = b.cx + (v.x - b.cx) * s;
      v.y = by + (v.y - by) * s;
      v.z = b.cz + (v.z - b.cz) * s;
      v.sx *= s;
      v.sy *= s;
      v.sz *= s;
    }
  }

  // Mobs grow in place (bigger bodies = bigger hit areas) without spreading the swarm.
  for (const m of spec.mobs) m.scale *= s;

  // Aim point follows the structure it belonged to.
  if (anchors.length > 0) {
    const t = spec.targetPos;
    let best = anchors[0], bestD = Infinity;
    for (const a of anchors) {
      const d = Math.hypot(a.cx - t[0], a.cz - t[2]);
      if (d < bestD) { bestD = d; best = a; }
    }
    spec.targetPos = [best.cx + (t[0] - best.cx) * s, best.by + (t[1] - best.by) * s, best.cz + (t[2] - best.cz) * s];
  }



}

function translate(spec: VoxelSceneSpec, dy: number, dz: number, start: number): void {
  for (let i = start; i < spec.voxels.length; i++) {
    const v = spec.voxels[i];
    if (v.flags & VOXEL_FLAG_DESTRUCTIBLE) v.y += dy;
    v.z += dz;
  }
  for (const m of spec.mobs) {
    m.z += dz;
    m.homeZ += dz;
  }
  spec.targetPos = [spec.targetPos[0], spec.targetPos[1] + dy, spec.targetPos[2] + dz];
}

function block(x: number, y: number, z: number, sx: number, sy: number, sz: number, mat: VoxelMatId, tag: string, extra = 0): VoxelBlock {
  return { x, y, z, sx, sy, sz, mat, flags: VOXEL_FLAG_DESTRUCTIBLE | extra, alive: true, tag, hp: 1 };
}

/** The TNT planet used to float so high and far away that most shots rolled underneath it. */
function lowerGlobe(spec: VoxelSceneSpec, kids: boolean, start: number): void {
  const globe = spec.voxels.filter((v) => v.tag === "tnt-globe");
  if (!globe.length) return;
  const bottom = Math.min(...globe.map((v) => v.y - v.sy * 0.5));
  const desired = kids ? 1.5 : 3.0;
  const dy = desired - bottom;
  const cz = spec.targetPos[2];
  const dz = (kids ? -62 : -68) - cz;
  for (const v of globe) {
    v.y += dy;
    v.z += dz;
  }
  // Remove the old side pillars and support the planet on a visible central pedestal.
  const keep = spec.voxels.filter((v, i) => i < start || (v.flags & VOXEL_FLAG_DESTRUCTIBLE) !== 0);
  spec.voxels.length = 0;
  spec.voxels.push(...keep);
  spec.targetPos = [spec.targetPos[0], spec.targetPos[1] + dy, spec.targetPos[2] + dz];
  const z = spec.targetPos[2];
  spec.voxels.push(block(0, desired * 0.5 + 0.3, z, kids ? 16 : 12, desired + 0.6, kids ? 12 : 9, VoxelMat.CRYSTAL_CYAN, "globe-pedestal", VOXEL_FLAG_GLOW));
  const half = (Math.max(...globe.map((v) => v.x + v.sx * 0.5)) - Math.min(...globe.map((v) => v.x - v.sx * 0.5))) * 0.5 * 0.72;
  // Low side batteries make the planet reachable from a modest angle without covering it.
  for (const side of [-1, 1]) {
    for (let k = 0; k < 3; k++) {
      const h = 7 - k * 1.5;
      spec.voxels.push(block(side * (half + 1.6 + k * 3), h * 0.5, z + 16, 3, h, 3, k === 1 ? VoxelMat.GOLD : VoxelMat.CRYSTAL_MAGENTA, "globe-wing"));
    }
  }
  if (spec.epicCamLook) spec.epicCamLook = [...spec.targetPos];
}

export function applyBombTargetScale(spec: VoxelSceneSpec, s: number, kids: boolean = isKidsMode()): VoxelSceneSpec {
  if (spec.mode !== "bomb" || !(s > 0)) return spec;
  const start = spec.bombContentStart ?? spec.voxels.findIndex((v) => (v.flags & VOXEL_FLAG_DESTRUCTIBLE) !== 0);
  const contentStart = Math.max(0, start);
  spec.targetScale = s;

  // Downtown and the glacier are already wide; adults get a smaller enlargement there.
  const adultCap = spec.stageId === "bomb-10-downtown" || spec.stageId === "bomb-11-glacier-citadel";
  const effective = !kids && adultCap ? 1.12 : s;
  spec.targetScale = effective;
  // Arena walls surround a large crowd: keep their footprint and raise them moderately,
  // while the mobs themselves grow fully.
  const arenaWalls = spec.mechanic === "mobs-blast-500"
    ? spec.voxels.filter((v) => (v.flags & VOXEL_FLAG_DESTRUCTIBLE) !== 0).map((v) => ({ v, orig: { ...v } }))
    : [];
  if (Math.abs(effective - 1) > 1e-6) scaleClusters(spec, effective);
  for (const { v, orig } of arenaWalls) {
    const vertical = kids ? 1.5 : 1.2;
    Object.assign(v, orig, { y: orig.y * vertical, sy: orig.sy * vertical });
  }

  if (spec.mechanic === "tnt-globe-500") {
    lowerGlobe(spec, kids, contentStart);
  } else if (kids) {
    const targets = spec.voxels.filter((v) => (v.flags & VOXEL_FLAG_DESTRUCTIBLE) !== 0);
    if (spec.mechanic === "mobs-blast-500") {
      // Bring the arena and its crowd nearer.
      translate(spec, 0, 10, contentStart);
    } else if (targets.length) {
      const front = Math.max(...targets.map((v) => v.z + v.sz * 0.5));
      // Never closer than 46 m to the tee; levels already nearer stay where they are.
      const dz = front < -50 ? Math.min(14, -50 - front) : 0;
      translate(spec, 0, dz, contentStart);
    }
  }
  // Cluster scaling can move a wall independently of the nominal camera target.
  // Anchor the shot to the actual front charge after translation for both profiles.
  const mill = spec.stageId === "bomb-19-windmill";
  if (spec.stageId === "bomb-03-domino-towers") {
    const charge = spec.voxels.find(v => v.tag === "domino-2" && (v.flags & VOXEL_FLAG_TNT));
    if (charge) spec.targetPos = [charge.x, charge.y, charge.z];
  } else if (mill || spec.stageId === "bomb-02-wrecking-walls") {
    const charges = spec.voxels.filter(v => v.tag === (mill ? "mill" : "wall-0") && (v.flags & VOXEL_FLAG_TNT));
    const front = charges.sort((a, b) => b.z - a.z)[0];
    if (front) {
      const x = mill ? front.x : charges.reduce((sum, v) => sum + v.x, 0) / charges.length;
      spec.targetPos = [x, front.y, front.z];
    }
  }
  // Several older levels aimed into empty space behind the facade. Mount a
  // charge on the first solid face in the central lane, after profile scaling.
  if (!spec.mechanic.includes("500") && !mill && spec.stageIndex > 2) {
    const [tx, , tz] = spec.teePos;
    const [gx, , gz] = spec.targetPos;
    const slope = (gx - tx) / Math.min(-1, gz - tz);
    const y = 2.8 * effective;
    let wall: VoxelBlock | undefined;
    let best = Infinity;
    for (const v of spec.voxels) {
      if (!(v.flags & VOXEL_FLAG_DESTRUCTIBLE) || v.y + v.sy / 2 < 1.5 || v.z >= tz - 6) continue;
      const front = v.z + v.sz / 2;
      const dx = Math.max(0, Math.abs(v.x - tx - slope * (front - tz)) - v.sx / 2);
      const dy = Math.max(0, Math.abs(v.y - y) - v.sy / 2);
      const cost = tz - front + 6 * dx + 4 * dy;
      if (cost < best) { best = cost; wall = v; }
    }
    if (wall) {
      const z = wall.z + wall.sz / 2 + .55 * effective;
      const x = wall.x + Math.max(-wall.sx / 2, Math.min(wall.sx / 2, tx + slope * (z - tz) - wall.x));
      const cy = Math.max(1.6 * effective, wall.y + Math.max(-wall.sy / 2, Math.min(wall.sy / 2, y - wall.y)));
      const size = 2.4 * effective;
      spec.voxels.push(block(x, cy, z, size, size, effective, VoxelMat.TNT_CORE, "primary-charge", VOXEL_FLAG_TNT | VOXEL_FLAG_GLOW));
      spec.targetPos = [x, cy, z];
    }
  }
  // Split long structural spans after scaling so a breach cannot remove
  // an entire floor or balcony. Keep the same exterior and charge positions.
  if (!spec.mechanic.includes("500")) {
    const count = spec.voxels.length;
    for (let i = 0; i < count; i++) {
      const v = spec.voxels[i];
      if (!(v.flags & VOXEL_FLAG_DESTRUCTIBLE) || (v.flags & VOXEL_FLAG_TNT) || v.tag === "tree") continue;
      const spans = (size: number) => size > 4 * effective ? Math.min(12, Math.ceil(size / (2 * effective))) : 1;
      const nx = spans(v.sx), nz = spans(v.sz);
      if (nx * nz === 1) continue;
      const sx = v.sx / nx, sz = v.sz / nz;
      for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) {
        const part = { ...v, sx, sz, x: v.x + (a - (nx - 1) / 2) * sx, z: v.z + (b - (nz - 1) / 2) * sz };
        if (a === 0 && b === 0) spec.voxels[i] = part;
        else spec.voxels.push(part);
      }
    }
  }
  return spec;
}

type AssistBall = { x: number; y: number; z: number; vx: number; vy: number; vz: number };
type AssistState = { target: [number, number, number] | null; chosen: boolean };
const assistStates = new WeakMap<AssistBall, AssistState>();

/**
 * Kids-only help for Bomb: after a short free flight, the ball curves gently toward the visible
 * target nearest to its current line. Collisions still use the visible blocks only.
 * Adults (including ProTee shots) never enter this path.
 */
export function assistKidsBombBall(spec: VoxelSceneSpec, ball: AssistBall, flightTime: number, dt: number, kids = getProfileForgiveness().isKids): void {
  if (spec.mode !== "bomb" || !kids) return;
  if (flightTime < 0.35) return;
  let st = assistStates.get(ball);
  if (!st) {
    st = { target: null, chosen: false };
    assistStates.set(ball, st);
  }
  if (!st.chosen) {
    st.chosen = true;
    const ballAngle = Math.atan2(ball.vx, -ball.vz);
    if (spec.mechanic === "mobs-blast-500") {
      // Land among the crowd, keeping the side the player aimed toward.
      const side = Math.max(-1, Math.min(1, (ballAngle - Math.atan2(spec.targetPos[0], -spec.targetPos[2])) / 0.225));
      st.target = [spec.targetPos[0] + side * 12, 0.2, spec.targetPos[2] + 4];
    } else {
      let best = Infinity;
      for (const v of spec.voxels) {
        if (!v.alive || !(v.flags & VOXEL_FLAG_DESTRUCTIBLE)) continue;
        if (v.z >= ball.z - 2) continue;
        const ang = Math.atan2(v.x - 0, -v.z);
        const dist = Math.hypot(v.x - ball.x, v.z - ball.z);
        // Prefer the nearest line to the player's aim and a reachable height.
        const heightPenalty = Math.max(0, v.y - 14) * 0.7 + (v.y < 1.5 ? 2 : 0);
        const score = Math.abs(ang - ballAngle) * 110 + dist * 0.16 + heightPenalty;
        if (score < best) {
          best = score;
          st.target = [v.x, v.y, v.z];
        }
      }
    }
  }
  if (!st.target) return;
  const [tx, ty, tz] = st.target;
  const dx = tx - ball.x, dy = ty - ball.y, dz = tz - ball.z;
  const d = Math.hypot(dx, dy, dz);
  if (d < 0.01) return;
  const speed = Math.max(32, Math.min(60, Math.hypot(ball.vx, ball.vy, ball.vz)));
  // Stronger correction as the ball gets closer, so the early flight still shows the player's aim.
  const strength = 2.2 + Math.max(0, 1 - d / 45) * 7;
  const k = 1 - Math.exp(-strength * dt);
  ball.vx += ((dx / d) * speed - ball.vx) * k;
  ball.vy += ((dy / d) * speed - ball.vy) * k;
  ball.vz += ((dz / d) * speed - ball.vz) * k;
}
