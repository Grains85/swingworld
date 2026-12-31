// Story ch1 performance: the region-1 packet was 2.24 M unit quads (60 MB) and Unreal drew
// ~4.5 M triangles per frame (render thread and GPU 50-75 ms, 14-24 fps).
// This pass, story only:
//  - drops downward faces (undersides are not seen from the play camera),
//  - greedy-merges coplanar neighbouring quads of the same material flags whose colours are close,
//    across the original chunk borders, and regroups the result into ~160 m regions.
// Rectangles are kept in exact world coordinates (0.5 cm units), so heightfield terraces whose
// tops are offset by a noise datum and side faces of arbitrary height keep their exact extent.
// Quads that touch the bridge-gap box or the king-surroundings box are never merged, so the
// overlap cuts (cutRegion1BridgeGap, clearRegion1KingSurroundings) remove exactly the same area.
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

// Boxes that gameplay cuts by quad overlap, padded so any quad touching them is kept unmerged.
const KEEP_BOXES = [
  { x0: -28.5, x1: -11.5, y0: 3.0, y1: 15.0, z0: -155.5, z1: -144.5 },
  { x0: 0.0, x1: 36.0, y0: 18.0, y1: 80.0, z0: -300.0, z1: -259.0 },
];

const U = 200; // units per metre (0.5 cm)
const q2 = (v: number) => Math.round(v * U);

type Rect = {
  u0: number; v0: number; u1: number; v1: number;
  r: number; g: number; b: number; ao: number;
  grass: boolean;
};
type Out = { x: number; y: number; z: number; su: number; sv: number; r: number; g: number; b: number; df: number; ao: number; pre: string };
type Raw = { src: Uint8Array; off: number; x: number; z: number; pre: string };

function prefixOf(id: string): string {
  return id.replace(/_-?\d+_-?\d+$/, "");
}

function extent(q: { x: number; y: number; z: number; su: number; sv: number; dir: number }) {
  const nAxis = q.dir >> 1;
  const axes = [0, 1, 2].filter((a) => a !== nAxis);
  const c = [q.x, q.y, q.z];
  const e = [0, 0, 0];
  e[axes[0]] = q.su * 0.5;
  e[axes[1]] = q.sv * 0.5;
  return { lo: c.map((v, i) => v - e[i]), hi: c.map((v, i) => v + e[i]) };
}

export function optimizeStoryChunks(chunks: readonly VoxelChunkData[], region = 160): VoxelChunkData[] {
  const planes = new Map<string, { dir: number; fl: number; p: number; rects: Rect[] }>();
  const kept: Raw[] = [];
  for (const c of chunks) {
    const pre = prefixOf(c.id);
    const dv = new DataView(c.quads);
    const u8 = new Uint8Array(c.quads);
    for (let i = 0; i < c.quadCount; i++) {
      const o = i * QUAD_STRIDE_BYTES;
      const df = u8[o + 23];
      const dir = df & 7;
      if (dir === 3) continue;
      const x = dv.getFloat32(o, true), y = dv.getFloat32(o + 4, true), z = dv.getFloat32(o + 8, true);
      const su = dv.getFloat32(o + 12, true), sv = dv.getFloat32(o + 16, true);
      const ex = extent({ x, y, z, su, sv, dir });
      let touch = false;
      for (const b of KEEP_BOXES) {
        if (ex.hi[0] > b.x0 && ex.lo[0] < b.x1 && ex.hi[1] > b.y0 && ex.lo[1] < b.y1 && ex.hi[2] > b.z0 && ex.lo[2] < b.z1) { touch = true; break; }
      }
      // Near-degenerate side slivers (under 3 cm tall) are kept exactly as authored.
      if (dir !== 2 && sv < 0.06) touch = true;
      if (touch) { kept.push({ src: u8, off: o, x, z, pre }); continue; }
      const n = N[dir], bb = B[dir];
      const p = x * n[0] + y * n[1] + z * n[2];
      const uc = x * bb[0] + y * bb[1] + z * bb[2];
      const vc = x * bb[3] + y * bb[4] + z * bb[5];
      const key = `${pre}|${dir}|${df & 0x38}|${q2(p)}`;
      let pl = planes.get(key);
      if (!pl) { pl = { dir, fl: df & 0x38, p, rects: [] }; planes.set(key, pl); }
      const r = u8[o + 20], g = u8[o + 21], b = u8[o + 22];
      pl.rects.push({
        u0: q2(uc - su / 2), u1: q2(uc + su / 2), v0: q2(vc - sv / 2), v1: q2(vc + sv / 2),
        r, g, b,
        ao: (u8[o + 24] + u8[o + 25] + u8[o + 26] + u8[o + 27]) >> 2,
        grass: g > r + 6 && g > b + 10,
      });
    }
  }

  const outs: Out[] = [];
  for (const [key, pl] of planes) {
    const pre = key.split("|")[0];
    const { dir, fl, p } = pl;
    const n = N[dir], bb = B[dir];
    const emit = (rc: Rect) => {
      const uc = (rc.u0 + rc.u1) / 2 / U, vc = (rc.v0 + rc.v1) / 2 / U;
      outs.push({
        x: n[0] * p + bb[0] * uc + bb[3] * vc,
        y: n[1] * p + bb[1] * uc + bb[4] * vc,
        z: n[2] * p + bb[2] * uc + bb[5] * vc,
        su: (rc.u1 - rc.u0) / U, sv: (rc.v1 - rc.v0) / U,
        r: rc.r, g: rc.g, b: rc.b, df: dir | fl, ao: rc.ao, pre,
      });
    };
    const similar = (a: Rect, b: Rect) => {
      const tol = a.grass && b.grass ? 26 : 14;
      return Math.abs(a.r - b.r) <= tol && Math.abs(a.g - b.g) <= tol && Math.abs(a.b - b.b) <= tol && Math.abs(a.ao - b.ao) <= 14;
    };
    // 1. merge along U for rectangles sharing the same V span
    const rows = new Map<string, Rect[]>();
    for (const rc of pl.rects) {
      const k = rc.v0 + ":" + rc.v1;
      let a = rows.get(k); if (!a) { a = []; rows.set(k, a); }
      a.push(rc);
    }
    const strips: Rect[] = [];
    for (const a of rows.values()) {
      a.sort((m1, m2) => m1.u0 - m2.u0);
      let cur: Rect | null = null;
      let sr = 0, sg = 0, sb = 0, sa = 0, cnt = 0;
      const flush = () => { if (cur) { strips.push({ ...cur, r: Math.round(sr / cnt), g: Math.round(sg / cnt), b: Math.round(sb / cnt), ao: Math.round(sa / cnt) }); } };
      for (const rc of a) {
        if (cur && rc.u0 === cur.u1 && similar(cur, rc)) {
          cur.u1 = rc.u1; sr += rc.r; sg += rc.g; sb += rc.b; sa += rc.ao; cnt++;
        } else {
          flush();
          cur = { ...rc }; sr = rc.r; sg = rc.g; sb = rc.b; sa = rc.ao; cnt = 1;
        }
      }
      flush();
    }
    // 2. merge along V for strips sharing the same U span
    const cols = new Map<string, Rect[]>();
    for (const rc of strips) {
      const k = rc.u0 + ":" + rc.u1;
      let a = cols.get(k); if (!a) { a = []; cols.set(k, a); }
      a.push(rc);
    }
    for (const a of cols.values()) {
      a.sort((m1, m2) => m1.v0 - m2.v0);
      let cur: Rect | null = null;
      for (const rc of a) {
        if (cur && rc.v0 === cur.v1 && similar(cur, rc)) {
          cur.v1 = rc.v1;
        } else {
          if (cur) emit(cur);
          cur = { ...rc };
        }
      }
      if (cur) emit(cur);
    }
  }

  const groups = new Map<string, Out[]>();
  const rawGroups = new Map<string, Raw[]>();
  for (const q of outs) {
    const id = `${q.pre}_r${Math.floor(q.x / region)}_${Math.floor(q.z / region)}`;
    let a = groups.get(id); if (!a) { a = []; groups.set(id, a); }
    a.push(q);
  }
  for (const q of kept) {
    const id = `${q.pre}_r${Math.floor(q.x / region)}_${Math.floor(q.z / region)}`;
    let a = rawGroups.get(id); if (!a) { a = []; rawGroups.set(id, a); }
    a.push(q);
  }
  const result: VoxelChunkData[] = [];
  for (const id of new Set([...groups.keys(), ...rawGroups.keys()])) {
    const a = groups.get(id) ?? [];
    const p = rawGroups.get(id) ?? [];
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
  return result;
}

/** Calm fine colour contrast in story chunks, keeping broad 4-8 m patches. Story only. */
export function calmStoryChunkColours(chunks: readonly VoxelChunkData[]): VoxelChunkData[] {
  const mix = (a: number, b: number, t: number) => Math.round(a + (b - a) * t);
  return chunks.map((c) => {
    const dv = new DataView(c.quads.slice(0));
    const u8 = new Uint8Array(dv.buffer);
    for (let i = 0; i < c.quadCount; i++) {
      const o = i * QUAD_STRIDE_BYTES;
      const x = dv.getFloat32(o, true), y = dv.getFloat32(o + 4, true), z = dv.getFloat32(o + 8, true);
      let r = u8[o + 20], g = u8[o + 21], b = u8[o + 22];
      const flags = u8[o + 23];
      const foliage = (flags & 32) !== 0;
      const grass = !foliage && g > r + 6 && g > b + 10;
      const roofRed = r > g + 35 && r > b + 35;
      const roofBlue = b > r + 18 && b > g + 8 && b > 90;
      const path = !grass && r > 105 && g > 85 && r >= g - 8 && r - b > 16;
      const snow = r > 210 && g > 215 && b > 215;
      const mountain = !snow && b > r + 8 && b > g - 4 && y > 40;
      let keep = 0.55; // village stone default: keep 55% of local deviation => about -45%
      let ar = r, ag = g, ab = b;
      if (snow) { keep = 1; }
      else if (foliage) { keep = 0.50; ar = 46; ag = 122; ab = 62; }
      else if (grass) { keep = 0.40; ar = 78; ag = 158; ab = 58; }
      else if (roofRed) { keep = 0.60; ar = 190; ag = 62; ab = 52; }
      else if (roofBlue) { keep = 0.60; ar = 48; ag = 96; ab = 176; }
      else if (path) { keep = 0.50; ar = 186; ag = 160; ab = 116; }
      else if (mountain) { keep = 0.30; ar = 132; ag = 146; ab = 162; }
      else if (r > 170 && g > 150 && b > 110 && r >= g && g >= b - 8) { keep = 0.50; ar = 214; ag = 190; ab = 150; } // castle limestone
      // Keep authored saturation. Calm comes from the story material's soft per-block noise, not from dulling colours.
      void keep; void ar; void ag; void ab; void mix;
      const patch = Math.sin(x * 0.14 + Math.sin(z * 0.11) * 1.3) * 0.6 + Math.sin(z * 0.17 - x * 0.09 + y * 0.05) * 0.4;
      const bright = 1 + patch * 0.04;
      u8[o + 20] = Math.max(0, Math.min(255, Math.round(r * bright)));
      u8[o + 21] = Math.max(0, Math.min(255, Math.round(g * bright)));
      u8[o + 22] = Math.max(0, Math.min(255, Math.round(b * bright)));
    }
    return { id: c.id, quadCount: c.quadCount, quads: dv.buffer };
  });
}
