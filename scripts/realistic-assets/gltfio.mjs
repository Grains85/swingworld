import fs from 'node:fs';
import path from 'node:path';
const CT = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
export function loadGltf(file) {
  const g = JSON.parse(fs.readFileSync(file, 'utf8'));
  const dir = path.dirname(file);
  const bufs = g.buffers.map(b => { const d = fs.readFileSync(path.join(dir, decodeURIComponent(b.uri))); return d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength); });
  const acc = (i) => {
    const a = g.accessors[i]; const bv = g.bufferViews[a.bufferView]; const T = CT[a.componentType]; const n = NC[a.type];
    const off = (bv.byteOffset || 0) + (a.byteOffset || 0); const stride = bv.byteStride || 0; const esz = T.BYTES_PER_ELEMENT * n;
    if (!stride || stride === esz) return new T(bufs[bv.buffer], off, a.count * n);
    const out = new T(a.count * n); const dv = new DataView(bufs[bv.buffer]);
    for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) out[k * n + c] = T === Float32Array ? dv.getFloat32(off + k * stride + c * 4, true) : T === Uint16Array ? dv.getUint16(off + k * stride + c * 2, true) : dv.getUint8(off + k * stride + c);
    return out;
  };
  return { g, acc, dir };
}
export function primData(G, p) {
  const pos = G.acc(p.attributes.POSITION), nor = G.acc(p.attributes.NORMAL), uv = G.acc(p.attributes.TEXCOORD_0);
  let idx = p.indices !== undefined ? G.acc(p.indices) : null;
  if (!idx) { idx = new Uint32Array(pos.length / 3); for (let i = 0; i < idx.length; i++) idx[i] = i; }
  return { pos, nor, uv, idx: idx instanceof Uint32Array ? idx : Uint32Array.from(idx) };
}
/** Weld by position (quantised) and return island id per triangle + island list. */
export function islands(pos, idx) {
  const nv = pos.length / 3; const map = new Map(); const rep = new Uint32Array(nv);
  for (let i = 0; i < nv; i++) { const k = Math.round(pos[i * 3] * 20000) + ',' + Math.round(pos[i * 3 + 1] * 20000) + ',' + Math.round(pos[i * 3 + 2] * 20000); let r = map.get(k); if (r === undefined) { r = i; map.set(k, i); } rep[i] = r; }
  const parent = new Uint32Array(nv); for (let i = 0; i < nv; i++) parent[i] = i;
  const find = (x) => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
  const nt = idx.length / 3;
  for (let t = 0; t < nt; t++) { const a = find(rep[idx[t * 3]]), b = find(rep[idx[t * 3 + 1]]), c = find(rep[idx[t * 3 + 2]]); if (a !== b) parent[b] = a; const a2 = find(a), c2 = find(c); if (a2 !== c2) parent[c2] = a2; }
  const idOf = new Map(); const triIsland = new Uint32Array(nt); const list = [];
  for (let t = 0; t < nt; t++) { const r = find(rep[idx[t * 3]]); let id = idOf.get(r); if (id === undefined) { id = list.length; idOf.set(r, id); list.push([]); } triIsland[t] = id; list[id].push(t); }
  return { triIsland, list, rep };
}
