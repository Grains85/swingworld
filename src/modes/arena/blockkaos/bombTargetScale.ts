
// ============================================================================
// Blockkaos Bomb — BARN / VUXEN target sizing.
// Each separate target structure (a tower, a wall, an island, a ship ...) is
// scaled uniformly around its own base centre, so structures grow in place:
// the visible object and its hit volume grow together in the Three.js fallback
// and in the voxel packet sent to Unreal, gaps between structures shrink rather
// than grow, and nothing drifts toward the tee. Ground, tee, mountains and
// non-destructible scenery stay as they are.
// ============================================================================

import { isKidsMode } from "../../../core/playerProfile";
import { VOXEL_FLAG_DESTRUCTIBLE, type VoxelBlock, type VoxelSceneSpec } from "./palette";

/** Adult targets are modestly larger than the original layout; kids targets much larger. */
export const BOMB_TARGET_SCALE_ADULT = 1.2;
export const BOMB_TARGET_SCALE_KIDS = 1.6;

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

export function applyBombTargetScale(spec: VoxelSceneSpec, s: number): VoxelSceneSpec {
  if (spec.mode !== "bomb" || !(s > 0) || Math.abs(s - 1) < 1e-6) return spec;
  const targets = spec.voxels.filter((v) => (v.flags & VOXEL_FLAG_DESTRUCTIBLE) !== 0);
  if (targets.length === 0 && spec.mobs.length === 0) return spec;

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
  return spec;
}

