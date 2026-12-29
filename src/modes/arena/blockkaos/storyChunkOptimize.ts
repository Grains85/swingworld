// Story ch1 performance: the region-1 packet was 2.24 M unit quads (60 MB) and Unreal drew
// ~4.5 M triangles per frame (render thread and GPU 50-75 ms, 14-24 fps).
// This pass, story only:
//  - drops downward faces (undersides are not seen from the play camera),
//  - greedy-merges coplanar neighbouring quads of the same material flags whose colours are close,
//    across the original chunk borders, and regroups the result into ~160 m regions
//    (one mesh component per region instead of one per small chunk).
// Merged rectangles never cross the bridge-gap box or the king-surroundings box, so the
// existing overlap cuts (cutRegion1BridgeGap, clearRegion1KingSurroundings) remove the same area.
import { QUAD_STRIDE_BYTES, type VoxelChunkData } from "./voxelChunkMesher";

const N = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const B = [
  [0, 0, -1, 0, 1, 0],
  [0, 0, 1, 0, 1, 0],
  [1, 0, 0, 0, 0, -1],
  [1, 0, 0, 0, 0, 1],
  [1, 0, 0, 0, 1, 0],
  [-1, 0, 0, 0, 1, 0],
];
const GRIDS = [0.25, 0.5, 1, 2, 3, 4.48, 6];

// Boxes that gameplay cuts by quad overlap (slightly padded).
const NO_MERGE_BOXES = [
  { x0: -27, x1: -13, z0: -154, z1: -146 },
  { x0: 1, x1: 35, z0: -299, z1: -260 },
];

type Rect = {
  u0: number; v0: number; u1: number; v1: number;
  r: number; g: number; b: number;
  ao: number;
  grass: boolean;
  x: number; y: number; z: number;
};

function prefixOf(id: string): string {
  return id.replace(/_-?\d+_-?\d+$/, "");
}

export function optimizeStoryChunks(chunks: readonly VoxelChunkData[], region = 160): VoxelChunkData[] {
  const planes = new Map<string, Rect[]>();
  const passthrough: Array<{ src: Uint8Array; off: number; x: number; z: number; pre: string }> = [];
  let dropped = 0;
  for (const c of chunks) {
    const pre = prefixOf(c.id);
    const dv = new DataView(c.quads);
    const u8 = new Uint8Array(c.quads);
    for (let i = 0; i < c.quadCount; i++) {
      const o = i * QUAD_STRIDE_BYTES;
      const df = u8[o + 23];
      const dir = df & 7;
      if (dir === 3) { dropped++; continue; }
      const su = dv.getFloat32(o + 12, true);
      const sv = dv.getFloat32(o + 16, true);
      // Side faces of heightfield steps have su = cell size and sv = step height; grid from su.
      const s = dir === 2 || dir === 3 ? (Math.abs(su - sv) < 0.02 ? su : Math.min(su, sv)) : su;
      const grid = GRIDS.find((v) => Math.abs(v - s) < 0.03);
      const x = dv.getFloat32(o, true), y = dv.getFloat32(o + 4, true), z = dv.getFloat32(o + 8, true);
      if (!grid) { passthrough.push({ src: u8, off: o, x, z, pre }); continue; }
      const n = N[dir];
      const bb = B[dir];
      const plane = Math.round(((x * n[0] + y * n[1] + z * n[2]) / grid) * 4);
      const uc = (x * bb[0] + y * bb[1] + z * bb[2]) / grid;
      const vc = (x * bb[3] + y * bb[4] + z * bb[5]) / grid;
      const us = su / grid, vs = sv / grid;
      const r = u8[o + 20], g = u8[o + 21], b = u8[o + 22];
      // zone: rectangles may not cross a protected box, so tag quads inside it separately
      let zone = 0;
      for (let k = 0; k < NO_MERGE_BOXES.length; k++) {
        const bx = NO_MERGE_BOXES[k];
        if (x > bx.x0 && x < bx.x1 && z > bx.z0 && z < bx.z1) zone = k + 1;
      }
      const key = `${pre}|${dir}|${plane}|${grid}|${df & 0x38}|${zone}`;
      let arr = planes.get(key);
      if (!arr) { arr = []; planes.set(key, arr); }
      arr.push({
        u0: uc - us / 2, v0: vc - vs / 2, u1: uc + us / 2, v1: vc + vs / 2,
        r, g, b,
        ao: (u8[o + 24] + u8[o + 25] + u8[o + 26] + u8[o + 27]) >> 2,
        grass: g > r + 6 && g > b + 10,
        x, y, z,
      });
    }
  }

  type Out = { x: number; y: number; z: number; su: number; sv: number; r: number; g: number; b: number; df: number; ao: number; pre: string };
  const outs: Out[] = [];
  for (const [key, rects] of planes) {
    const [pre, dirS, planeS, gridS, flS] = key.split("|");
    const dir = Number(dirS), plane = Number(planeS), grid = Number(gridS), fl = Number(flS);
    let minu = Infinity, maxu = -Infinity, minv = Infinity, maxv = -Infinity;
    for (const q of rects) {
      minu = Math.min(minu, q.u0); maxu = Math.max(maxu, q.u1);
      minv = Math.min(minv, q.v0); maxv = Math.max(maxv, q.v1);
    }
    const W = Math.round(maxu - minu) + 1, H = Math.round(maxv - minv) + 1;
    if (W * H > 12e6) continue;
    const R = new Int16Array(W * H).fill(-1);
    const G = new Int16Array(W * H), Bc = new Int16Array(W * H), AO = new Uint8Array(W * H), GR = new Uint8Array(W * H);
    // remember a source position per cell to rebuild world coords
    for (const q of rects) {
      const ua = Math.round(q.u0 - minu), ub = Math.max(ua + 1, Math.round(q.u1 - minu));
      const va = Math.round(q.v0 - minv), vb = Math.max(va + 1, Math.round(q.v1 - minv));
      for (let v = va; v < vb && v < H; v++) for (let u = ua; u < ub && u < W; u++) {
        const k = v * W + u;
        R[k] = q.r; G[k] = q.g; Bc[k] = q.b; AO[k] = q.ao; GR[k] = q.grass ? 1 : 0;
      }
    }
    const used = new Uint8Array(W * H);
    const n = N[dir], bb = B[dir];
    const planeCoord = (plane / 4) * grid;
    const emit = (u: number, v: number, w: number, h: number) => {
      void 0;
      // average colour over the rectangle keeps the overall tone
      let sr = 0, sg = 0, sb = 0, sa = 0, cnt = 0;
      for (let dv = 0; dv < h; dv++) for (let du = 0; du < w; du++) {
        const k = (v + dv) * W + u + du;
        sr += R[k]; sg += G[k]; sb += Bc[k]; sa += AO[k]; cnt++;
      }
      const uc = minu + u + w / 2, vc = minv + v + h / 2;
      const x = n[0] * planeCoord + bb[0] * uc * grid + bb[3] * vc * grid;
      const y = n[1] * planeCoord + bb[1] * uc * grid + bb[4] * vc * grid;
      const z = n[2] * planeCoord + bb[2] * uc * grid + bb[5] * vc * grid;
      outs.push({ x, y, z, su: w * grid, sv: h * grid, r: Math.round(sr / cnt), g: Math.round(sg / cnt), b: Math.round(sb / cnt), df: dir | fl, ao: Math.round(sa / cnt), pre });
    };
    const same = (k: number, r: number, g: number, b: number, gr: number, ao: number) => {
      if (R[k] < 0 || used[k]) return false;
      const tol = gr && GR[k] ? 26 : 14;
      if (Math.abs(AO[k] - ao) > 14) return false;
      return Math.abs(R[k] - r) <= tol && Math.abs(G[k] - g) <= tol && Math.abs(Bc[k] - b) <= tol;
    };
    for (let v = 0; v < H; v++) for (let u = 0; u < W; u++) {
      const i = v * W + u;
      if (R[i] < 0 || used[i]) continue;
      const r = R[i], g = G[i], b = Bc[i], gr = GR[i], ao = AO[i];
      let w = 1;
      while (u + w < W && same(i + w, r, g, b, gr, ao)) w++;
      let h = 1;
      outer: while (v + h < H) {
        for (let k = 0; k < w; k++) if (!same((v + h) * W + u + k, r, g, b, gr, ao)) break outer;
        h++;
      }
      for (let dv = 0; dv < h; dv++) for (let du = 0; du < w; du++) used[(v + dv) * W + u + du] = 1;
      emit(u, v, w, h);
    }
  }

  const groups = new Map<string, Out[]>();
  const passGroups = new Map<string, typeof passthrough>();
  for (const q of outs) {
    const id = `${q.pre}_r${Math.floor(q.x / region)}_${Math.floor(q.z / region)}`;
    let a = groups.get(id); if (!a) { a = []; groups.set(id, a); }
    a.push(q);
  }
  for (const q of passthrough) {
    const id = `${q.pre}_r${Math.floor(q.x / region)}_${Math.floor(q.z / region)}`;
    let a = passGroups.get(id); if (!a) { a = []; passGroups.set(id, a); }
    a.push(q);
  }
  const ids = new Set([...groups.keys(), ...passGroups.keys()]);
  const result: VoxelChunkData[] = [];
  for (const id of ids) {
    const a = groups.get(id) ?? [];
    const p = passGroups.get(id) ?? [];
    const buf = new ArrayBuffer((a.length + p.length) * QUAD_STRIDE_BYTES);
    const dv = new DataView(buf);
    const u8 = new Uint8Array(buf);
    let o = 0;
    for (const q of a) {
      dv.setFloat32(o, q.x, true); dv.setFloat32(o + 4, q.y, true); dv.setFloat32(o + 8, q.z, true);
      dv.setFloat32(o + 12, q.su, true); dv.setFloat32(o + 16, q.sv, true);
      u8[o + 20] = q.r; u8[o + 21] = q.g; u8[o + 22] = q.b; u8[o + 23] = q.df;
      u8[o + 24] = q.ao; u8[o + 25] = q.ao; u8[o + 26] = q.ao; u8[o + 27] = q.ao;
      o += QUAD_STRIDE_BYTES;
    }
    for (const q of p) {
      u8.set(q.src.subarray(q.off, q.off + QUAD_STRIDE_BYTES), o);
      o += QUAD_STRIDE_BYTES;
    }
    result.push({ id, quadCount: a.length + p.length, quads: buf });
  }
  void dropped;
  return result;
}
