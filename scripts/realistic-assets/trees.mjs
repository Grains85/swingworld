import fs from 'node:fs';
import sharp from 'sharp';
import { MeshoptSimplifier } from 'meshoptimizer';
import { loadGltf, primData, islands } from './gltfio.mjs';
await MeshoptSimplifier.ready;
const RAW = (process.env.REALISTIC_RAW || process.env.HOME + '/raw') + '/models';
const OUT = process.argv[2];
const ONLY = process.argv[3];
fs.mkdirSync(OUT, { recursive: true });

function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
function eig3(m) { // symmetric 3x3 Jacobi -> eigenvectors (columns) sorted by descending eigenvalue
  let a = [[m[0], m[1], m[2]], [m[1], m[3], m[4]], [m[2], m[4], m[5]]]; let v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let it = 0; it < 12; it++) for (let p = 0; p < 2; p++) for (let q = p + 1; q < 3; q++) { if (Math.abs(a[p][q]) < 1e-14) continue; const th = 0.5 * Math.atan2(2 * a[p][q], a[q][q] - a[p][p]); const c = Math.cos(th), s = Math.sin(th);
    for (let k = 0; k < 3; k++) { const akp = a[k][p], akq = a[k][q]; a[k][p] = c * akp - s * akq; a[k][q] = s * akp + c * akq; }
    for (let k = 0; k < 3; k++) { const apk = a[p][k], aqk = a[q][k]; a[p][k] = c * apk - s * aqk; a[q][k] = s * apk + c * aqk; }
    for (let k = 0; k < 3; k++) { const vkp = v[k][p], vkq = v[k][q]; v[k][p] = c * vkp - s * vkq; v[k][q] = s * vkp + c * vkq; } }
  const ev = [0, 1, 2].map(i => ({ val: a[i][i], vec: [v[0][i], v[1][i], v[2][i]] })).sort((x, y) => y.val - x.val); return ev.map(e => e.vec);
}
class MeshOut { constructor() { this.pos = []; this.nor = []; this.uv = []; this.col = []; this.idx = []; }
  get nv() { return this.pos.length / 3; } }

function applyUvTransform(uv, mat) { const t = mat?.pbrMetallicRoughness?.baseColorTexture?.extensions?.KHR_texture_transform; if (!t) return uv; const out = new Float32Array(uv.length); const s = t.scale || [1, 1], o = t.offset || [0, 0]; for (let i = 0; i < uv.length; i += 2) { out[i] = uv[i] * s[0] + o[0]; out[i + 1] = uv[i + 1] * s[1] + o[1]; } return out; }

function simplifyInto(out, d, tris, targetTris, kind, aoFn) {
  // Some scans carry every triangle twice (two coincident shells). The simplifier treats such a mesh as
  // non-manifold everywhere and returns it untouched, so drop exact duplicates first.
  { const pk = new Map(); const pid = (v) => { const k = d.pos[v * 3] + ',' + d.pos[v * 3 + 1] + ',' + d.pos[v * 3 + 2]; let r = pk.get(k); if (r === undefined) { r = pk.size; pk.set(k, r); } return r; };
    const seen = new Set(); const uniq = []; for (const t of tris) { const a = pid(d.idx[t * 3]), b = pid(d.idx[t * 3 + 1]), c = pid(d.idx[t * 3 + 2]); const lo = Math.min(a, b, c), hi = Math.max(a, b, c); const k = lo + ',' + (a + b + c - lo - hi) + ',' + hi; if (seen.has(k)) continue; seen.add(k); uniq.push(t); }
    if (uniq.length < tris.length) { console.log('    dropped', tris.length - uniq.length, 'duplicate triangles'); tris = uniq; } }
  // gather sub-mesh
  const remap = new Map(); const pos = [], nor = [], uv = []; const idx = new Uint32Array(tris.length * 3);
  let n = 0; for (const t of tris) for (let k = 0; k < 3; k++) { const v = d.idx[t * 3 + k]; let r = remap.get(v); if (r === undefined) { r = pos.length / 3; remap.set(v, r); pos.push(d.pos[v * 3], d.pos[v * 3 + 1], d.pos[v * 3 + 2]); nor.push(d.nor[v * 3], d.nor[v * 3 + 1], d.nor[v * 3 + 2]); uv.push(d.uv[v * 2], d.uv[v * 2 + 1]); } idx[n++] = r; }
  let res = idx;
  if (tris.length > targetTris) { const [r1] = MeshoptSimplifier.simplify(idx, new Float32Array(pos), 3, Math.max(3, targetTris * 3), 0.05, []); res = r1;
    if (res.length / 3 > targetTris * 1.6) { const [r2] = MeshoptSimplifier.simplify(idx, new Float32Array(pos), 3, Math.max(3, targetTris * 3), 0.2, ['Sparse']); if (r2.length < res.length) res = r2; }
    // far LODs of a big limb system: the budget matters more than the error bound
    // (thin limbs keep the edge-collapse simplifier far above it, so fall back to vertex clustering)
    if (simplifyInto.loose && res.length / 3 > targetTris * 1.3) { const [r3] = MeshoptSimplifier.simplifySloppy(idx, new Float32Array(pos), 3, null, Math.max(3, Math.round(targetTris * 1.15) * 3), 1.0); if (r3.length >= 3 && r3.length < res.length) res = r3; } }
  const used = new Map(); const base = out.nv;
  for (let i = 0; i < res.length; i++) { const v = res[i]; let r = used.get(v); if (r === undefined) { r = used.size; used.set(v, r); const p = [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]]; out.pos.push(...p); out.nor.push(nor[v * 3], nor[v * 3 + 1], nor[v * 3 + 2]); out.uv.push(uv[v * 2], uv[v * 2 + 1]); out.col.push(Math.round(aoFn(p) * 255), 0, kind, 255); } out.idx.push(base + r); }
  return res.length / 3;
}

async function buildAlphaFromMap(texFile, alphaFile, size) {
  // The model ships a real opacity map: use it as it is. Only the colour is repaired - the matte around
  // every leaflet is black in the JPEG, so colour is re-grown outwards from a slightly eroded mask.
  const S = 2048; const rgb = await sharp(texFile).resize(S, S).removeAlpha().raw().toBuffer();
  const alpha = await sharp(alphaFile).resize(S, S).removeAlpha().greyscale().raw().toBuffer();
  let inner = Uint8Array.from(alpha, a => (a > 128 ? 1 : 0));
  for (let it = 0; it < 2; it++) { const src = inner; inner = Uint8Array.from(src); for (let y = 1; y < S - 1; y++) for (let x = 1; x < S - 1; x++) { const i = y * S + x; if (src[i] && !(src[i - 1] && src[i + 1] && src[i - S] && src[i + S])) inner[i] = 0; } }
  const rgba = Buffer.alloc(S * S * 4); for (let i = 0; i < S * S; i++) { rgba[i * 4] = rgb[i * 3]; rgba[i * 4 + 1] = rgb[i * 3 + 1]; rgba[i * 4 + 2] = rgb[i * 3 + 2]; rgba[i * 4 + 3] = inner[i] ? 255 : 0; }
  const st = dilateRgba(rgba, S, S, 10);
  for (let i = 0; i < S * S; i++) rgba[i * 4 + 3] = alpha[i];
  const png = await sharp(rgba, { raw: { width: S, height: S, channels: 4 } }).resize(size, size, { kernel: 'lanczos3' }).webp({ quality: 90, alphaQuality: 95, effort: 5 }).toBuffer();
  let cov = 0; for (let i = 0; i < S * S; i++) if (alpha[i] > 128) cov++;
  return { buf: png, rgba, S, mean: st.mean, coverage: cov / (S * S) };
}

async function buildAlpha(texFile, uvTriSets, size, useLuma) {
  // coverage raster of all card triangles in UV space (+ optional luminance key), then colour dilation
  const S = 2048; const cov = new Uint8Array(S * S);
  for (const { uv, idx } of uvTriSets) { for (let t = 0; t < idx.length; t += 3) {
      const ax = uv[idx[t] * 2], ay = uv[idx[t] * 2 + 1]; const fx = Math.floor(ax), fy = Math.floor(ay);
      const x0 = (ax - fx) * S, y0 = (ay - fy) * S, x1 = (uv[idx[t + 1] * 2] - fx) * S, y1 = (uv[idx[t + 1] * 2 + 1] - fy) * S, x2 = (uv[idx[t + 2] * 2] - fx) * S, y2 = (uv[idx[t + 2] * 2 + 1] - fy) * S;
      const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2))), maxX = Math.min(S - 1, Math.ceil(Math.max(x0, x1, x2))), minY = Math.max(0, Math.floor(Math.min(y0, y1, y2))), maxY = Math.min(S - 1, Math.ceil(Math.max(y0, y1, y2)));
      const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0); if (Math.abs(area) < 1e-9) continue; const ia = 1 / area;
      for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) { const px = x + 0.5, py = y + 0.5; const w0 = ((x1 - px) * (y2 - py) - (x2 - px) * (y1 - py)) * ia, w1 = ((x2 - px) * (y0 - py) - (x0 - px) * (y2 - py)) * ia, w2 = 1 - w0 - w1; if (w0 >= -0.02 && w1 >= -0.02 && w2 >= -0.02) cov[y * S + x] = 255; } } }
  const rgb = await sharp(texFile).resize(S, S).removeAlpha().raw().toBuffer();
  const alpha = new Uint8Array(S * S);
  for (let i = 0; i < S * S; i++) { let a = cov[i]; { const m = Math.max(rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]); a = Math.min(a, Math.max(0, Math.min(255, (m - (useLuma ? 14 : 20)) * 12))); } alpha[i] = a; }
  // erode the mask two texels so the dark matte / JPEG fringe around every leaf is dropped
  for (let it = 0; it < 3; it++) { const src = Uint8Array.from(alpha); for (let y = 1; y < S - 1; y++) for (let x = 1; x < S - 1; x++) { const i = y * S + x; let m = src[i]; if (src[i - 1] < m) m = src[i - 1]; if (src[i + 1] < m) m = src[i + 1]; if (src[i - S] < m) m = src[i - S]; if (src[i + S] < m) m = src[i + S]; alpha[i] = m; } }
  // colour dilation into transparent texels
  const col = Buffer.from(rgb); let known = new Uint8Array(S * S); for (let i = 0; i < S * S; i++) known[i] = alpha[i] > 128 ? 1 : 0;
  for (let pass = 0; pass < 24; pass++) { const nk = Uint8Array.from(known); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = y * S + x; if (known[i]) continue; let r = 0, g = 0, b = 0, n = 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= S || yy >= S) continue; const j = yy * S + xx; if (known[j]) { r += col[j * 3]; g += col[j * 3 + 1]; b += col[j * 3 + 2]; n++; } } if (n) { col[i * 3] = r / n; col[i * 3 + 1] = g / n; col[i * 3 + 2] = b / n; nk[i] = 1; } } known = nk; }
  // fill the rest with the mean colour
  let mr = 0, mg = 0, mb = 0, mn = 0; for (let i = 0; i < S * S; i++) if (alpha[i] > 128) { mr += col[i * 3]; mg += col[i * 3 + 1]; mb += col[i * 3 + 2]; mn++; }
  mr /= mn || 1; mg /= mn || 1; mb /= mn || 1; for (let i = 0; i < S * S; i++) if (!known[i]) { col[i * 3] = mr; col[i * 3 + 1] = mg; col[i * 3 + 2] = mb; }
  const rgba = Buffer.alloc(S * S * 4); for (let i = 0; i < S * S; i++) { rgba[i * 4] = col[i * 3]; rgba[i * 4 + 1] = col[i * 3 + 1]; rgba[i * 4 + 2] = col[i * 3 + 2]; rgba[i * 4 + 3] = alpha[i]; }
  const png = await sharp(rgba, { raw: { width: S, height: S, channels: 4 } }).resize(size, size, { kernel: 'lanczos3' }).webp({ quality: 90, alphaQuality: 95, effort: 5 }).toBuffer();
  return { buf: png, rgba, S, mean: [mr / 255, mg / 255, mb / 255], coverage: mn / (S * S) };
}

function cardFromTris(d, tris, crown, rand) {
    const vs = new Set(); for (const t of tris) { vs.add(d.idx[t * 3]); vs.add(d.idx[t * 3 + 1]); vs.add(d.idx[t * 3 + 2]); }
    const V = [...vs]; let c = [0, 0, 0]; for (const v of V) { c[0] += d.pos[v * 3]; c[1] += d.pos[v * 3 + 1]; c[2] += d.pos[v * 3 + 2]; } c = c.map(x => x / V.length);
    let m = [0, 0, 0, 0, 0, 0]; for (const v of V) { const x = d.pos[v * 3] - c[0], y = d.pos[v * 3 + 1] - c[1], z = d.pos[v * 3 + 2] - c[2]; m[0] += x * x; m[1] += x * y; m[2] += x * z; m[3] += y * y; m[4] += y * z; m[5] += z * z; }
    const [U, Vv, N] = eig3(m);
    let aMin = 1e9, aMax = -1e9, bMin = 1e9, bMax = -1e9; const A = [0, 0, 0, 0, 0, 0, 0, 0, 0]; const Bu = [0, 0, 0], Bv = [0, 0, 0]; let nAvg = [0, 0, 0]; const uvBox = [1e9, 1e9, -1e9, -1e9];
    for (const v of V) { const x = d.pos[v * 3] - c[0], y = d.pos[v * 3 + 1] - c[1], z = d.pos[v * 3 + 2] - c[2]; const a = x * U[0] + y * U[1] + z * U[2], b = x * Vv[0] + y * Vv[1] + z * Vv[2];
      if (a < aMin) aMin = a; if (a > aMax) aMax = a; if (b < bMin) bMin = b; if (b > bMax) bMax = b; const r = [a, b, 1];
      for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) A[i * 3 + j] += r[i] * r[j]; Bu[i] += r[i] * d.uv[v * 2]; Bv[i] += r[i] * d.uv[v * 2 + 1]; }
      nAvg[0] += d.nor[v * 3]; nAvg[1] += d.nor[v * 3 + 1]; nAvg[2] += d.nor[v * 3 + 2];
      const tu = d.uv[v * 2], tv = d.uv[v * 2 + 1]; if (tu < uvBox[0]) uvBox[0] = tu; if (tv < uvBox[1]) uvBox[1] = tv; if (tu > uvBox[2]) uvBox[2] = tu; if (tv > uvBox[3]) uvBox[3] = tv; }
    const det = A[0] * (A[4] * A[8] - A[5] * A[7]) - A[1] * (A[3] * A[8] - A[5] * A[6]) + A[2] * (A[3] * A[7] - A[4] * A[6]);
    if (Math.abs(det) < 1e-18 || aMax - aMin < 1e-5 || bMax - bMin < 1e-6) return null;
    const inv = [(A[4] * A[8] - A[5] * A[7]) / det, (A[2] * A[7] - A[1] * A[8]) / det, (A[1] * A[5] - A[2] * A[4]) / det, (A[5] * A[6] - A[3] * A[8]) / det, (A[0] * A[8] - A[2] * A[6]) / det, (A[2] * A[3] - A[0] * A[5]) / det, (A[3] * A[7] - A[4] * A[6]) / det, (A[1] * A[6] - A[0] * A[7]) / det, (A[0] * A[4] - A[1] * A[3]) / det];
    const Mu = [0, 1, 2].map(i => inv[i * 3] * Bu[0] + inv[i * 3 + 1] * Bu[1] + inv[i * 3 + 2] * Bu[2]);
    const Mv = [0, 1, 2].map(i => inv[i * 3] * Bv[0] + inv[i * 3 + 1] * Bv[1] + inv[i * 3 + 2] * Bv[2]);
    const out = [c[0] - crown.c[0], c[1] - crown.c[1], c[2] - crown.c[2]]; const rn = Math.hypot(out[0] / crown.r[0], out[1] / crown.r[1], out[2] / crown.r[2]);
    return { c, U, V: Vv, N, aMin, aMax, bMin, bMax, Mu, Mv, rn, out, nAvg, rnd: rand(), key: rand(), tris, big: false, uvBox };
}
function cardsFromIslands(d, isl, crown, rand) {
  const first = []; for (const tris of isl.list) { const k = cardFromTris(d, tris, crown, rand); if (k) first.push(k); }
  const lens = first.map(k => k.aMax - k.aMin).sort((a, b) => a - b); const med = lens[Math.floor(lens.length / 2)] || 0.05;
  const cards = []; let split = 0;
  for (const k of first) {
    const len = k.aMax - k.aMin;
    if (len > med * 2.8 && k.tris.length >= 12) {
      // long, bent structural piece (branch frond): cut it into short segments along its main axis
      const bins = Math.max(2, Math.ceil(len / (med * 1.6))); const groups = Array.from({ length: bins }, () => []);
      for (const t of k.tris) { let a = 0; for (let j = 0; j < 3; j++) { const v = d.idx[t * 3 + j]; a += (d.pos[v * 3] - k.c[0]) * k.U[0] + (d.pos[v * 3 + 1] - k.c[1]) * k.U[1] + (d.pos[v * 3 + 2] - k.c[2]) * k.U[2]; } a /= 3; groups[Math.min(bins - 1, Math.max(0, Math.floor((a - k.aMin) / len * bins)))].push(t); }
      for (const g of groups) { if (g.length < 1) continue; const sub = cardFromTris(d, g, crown, rand); if (sub) { sub.big = true; cards.push(sub); } }
      split++;
    } else cards.push(k);
  }
  if (split) console.log('    split', split, 'long islands; median card length', med.toFixed(3));
  return cards;
}

function emitCards(out, cards, keep, scale, crown, sphere) {
  // prefer outer-shell cards so the silhouette survives heavy decimation
  const sorted = cards.map(k => ({ k, w: (k.big ? 0.45 : 1) * k.key / (0.3 + Math.min(1.2, k.rn)) })).sort((a, b) => a.w - b.w).slice(0, Math.min(keep, cards.length)).map(x => x.k);
  for (const k of sorted) {
    const base = out.nv; const ol = Math.hypot(...k.out) || 1; const sph = [k.out[0] / ol, k.out[1] / ol * 0.85 + 0.25, k.out[2] / ol];
    let n = k.N; if (n[0] * sph[0] + n[1] * sph[1] + n[2] * sph[2] < 0) n = n.map(x => -x);
    let sn = [sph[0] * sphere + n[0] * (1 - sphere), sph[1] * sphere + n[1] * (1 - sphere), sph[2] * sphere + n[2] * (1 - sphere)]; const sl = Math.hypot(...sn) || 1; sn = sn.map(x => x / sl);
    const ao = Math.max(0.22, Math.min(1, 0.26 + 0.74 * Math.pow(Math.min(1, k.rn), 1.5) + 0.12 * sph[1]));
    const am = (k.aMin + k.aMax) / 2, bm = (k.bMin + k.bMax) / 2, ah = (k.aMax - k.aMin) / 2 * 1.04, bh = (k.bMax - k.bMin) / 2 * 1.04;
    for (const [sa, sb] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const a = am + sa * ah, b = bm + sb * bh; // uv from the unscaled card
      const u = k.Mu[0] * a + k.Mu[1] * b + k.Mu[2], v = k.Mv[0] * a + k.Mv[1] * b + k.Mv[2];
      const sc = k.big ? Math.min(scale, 2.2) : scale; const as = am + sa * ah * sc, bs = bm + sb * bh * sc;
      out.pos.push(k.c[0] + k.U[0] * as + k.V[0] * bs, k.c[1] + k.U[1] * as + k.V[1] * bs, k.c[2] + k.U[2] * as + k.V[2] * bs);
      out.nor.push(sn[0], sn[1], sn[2]); out.uv.push(u, v); out.col.push(Math.round(ao * 255), Math.round(k.rnd * 255), 255, 255);
    }
    out.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return sorted.length;
}

function writeGlb(file, meshes, materials, images) {
  // meshes: [{name, prims:[{mat, m:MeshOut}]}]
  const bins = []; let off = 0; const views = [], accs = [];
  const push = (typed, target) => { const b = Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength); const pad = (4 - (b.length % 4)) % 4; views.push({ buffer: 0, byteOffset: off, byteLength: b.length, ...(target ? { target } : {}) }); bins.push(b); if (pad) bins.push(Buffer.alloc(pad)); off += b.length + pad; return views.length - 1; };
  const gm = []; const nodes = [];
  for (const mesh of meshes) { const prims = [];
    for (const p of mesh.prims) { const m = p.m; if (!m.idx.length) continue; const pos = new Float32Array(m.pos); let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; for (let i = 0; i < pos.length; i += 3) for (let c = 0; c < 3; c++) { if (pos[i + c] < mn[c]) mn[c] = pos[i + c]; if (pos[i + c] > mx[c]) mx[c] = pos[i + c]; }
      const nrm = new Int8Array(m.nor.length + (4 - (m.nor.length % 4)) % 4); const nq = new Int8Array(m.nv * 4); for (let i = 0; i < m.nv; i++) { nq[i * 4] = Math.round(m.nor[i * 3] * 127); nq[i * 4 + 1] = Math.round(m.nor[i * 3 + 1] * 127); nq[i * 4 + 2] = Math.round(m.nor[i * 3 + 2] * 127); }
      const a = {}; accs.push({ bufferView: push(pos, 34962), componentType: 5126, count: m.nv, type: 'VEC3', min: mn, max: mx }); a.POSITION = accs.length - 1;
      const nv = push(nq, 34962); views[nv].byteStride = 4; accs.push({ bufferView: nv, componentType: 5120, normalized: true, count: m.nv, type: 'VEC3' }); a.NORMAL = accs.length - 1;
      accs.push({ bufferView: push(new Float32Array(m.uv), 34962), componentType: 5126, count: m.nv, type: 'VEC2' }); a.TEXCOORD_0 = accs.length - 1;
      accs.push({ bufferView: push(new Uint8Array(m.col), 34962), componentType: 5121, normalized: true, count: m.nv, type: 'VEC4' }); a.COLOR_0 = accs.length - 1;
      const idx = m.nv > 65535 ? new Uint32Array(m.idx) : new Uint16Array(m.idx); accs.push({ bufferView: push(idx, 34963), componentType: m.nv > 65535 ? 5125 : 5123, count: idx.length, type: 'SCALAR' });
      prims.push({ attributes: a, indices: accs.length - 1, material: p.mat }); }
    if (!prims.length) continue; gm.push({ name: mesh.name, primitives: prims }); nodes.push({ name: mesh.name, mesh: gm.length - 1 }); }
  const imgs = images.map((im) => ({ bufferView: push(im.buf), mimeType: 'image/webp' }));
  const json = { asset: { version: '2.0', generator: 'swingworld-realistic-assets', copyright: 'Source models: Poly Haven (CC0)' }, extensionsUsed: ['KHR_mesh_quantization', 'EXT_texture_webp'], extensionsRequired: ['KHR_mesh_quantization', 'EXT_texture_webp'], scene: 0, scenes: [{ nodes: nodes.map((_, i) => i) }], nodes, meshes: gm, materials, textures: imgs.map((_, i) => ({ extensions: { EXT_texture_webp: { source: i } }, sampler: 0 })), samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }], images: imgs, accessors: accs, bufferViews: views, buffers: [{ byteLength: off }] };
  let jb = Buffer.from(JSON.stringify(json)); if (jb.length % 4) jb = Buffer.concat([jb, Buffer.alloc(4 - (jb.length % 4), 0x20)]);
  const bin = Buffer.concat(bins); const head = Buffer.alloc(12); head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + jb.length + 8 + bin.length, 8);
  const jh = Buffer.alloc(8); jh.writeUInt32LE(jb.length, 0); jh.writeUInt32LE(0x4e4f534a, 4); const bh = Buffer.alloc(8); bh.writeUInt32LE(bin.length, 0); bh.writeUInt32LE(0x004e4942, 4);
  fs.writeFileSync(file, Buffer.concat([head, jh, jb, bh, bin]));
}

function dilateRgba(buf, W, H, passes) {
  let known = new Uint8Array(W * H); for (let i = 0; i < W * H; i++) known[i] = buf[i * 4 + 3] > 100 ? 1 : 0;
  for (let pass = 0; pass < passes; pass++) { const nk = Uint8Array.from(known); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (known[i]) continue; let r = 0, g = 0, b = 0, n = 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue; const j = yy * W + xx; if (known[j]) { r += buf[j * 4]; g += buf[j * 4 + 1]; b += buf[j * 4 + 2]; n++; } } if (n) { buf[i * 4] = r / n; buf[i * 4 + 1] = g / n; buf[i * 4 + 2] = b / n; nk[i] = 1; } } known = nk; }
  let mr = 0, mg = 0, mb = 0, mn = 0; for (let i = 0; i < W * H; i++) if (buf[i * 4 + 3] > 100) { mr += buf[i * 4]; mg += buf[i * 4 + 1]; mb += buf[i * 4 + 2]; mn++; }
  mr /= mn || 1; mg /= mn || 1; mb /= mn || 1; for (let i = 0; i < W * H; i++) if (!known[i]) { buf[i * 4] = mr; buf[i * 4 + 1] = mg; buf[i * 4 + 2] = mb; }
  return { mean: [mr / 255, mg / 255, mb / 255], coverage: mn / (W * H) };
}

/** Compose branch-tip clusters (many leaves / sprigs per tile) from the single-leaf atlas: 2x2 tiles. */
async function buildClusterAtlas(rgba, S, sprites, tileWorld, rand, K, T = 512, spriteScale = 1) {
  const A = T * 2; const out = Buffer.alloc(A * A * 4);
  for (let t = 0; t < 4; t++) {
    const comps = [];
    for (let k = 0; k < K; k++) {
      const sp = sprites[Math.floor(rand() * sprites.length)];
      const targetLong = Math.max(14, Math.min(T * 0.55, sp.len * spriteScale / tileWorld * T));
      const sc = targetLong / Math.max(sp.w, sp.h); const w = Math.max(2, Math.round(sp.w * sc)), h = Math.max(2, Math.round(sp.h * sc));
      const img = await sharp(rgba, { raw: { width: S, height: S, channels: 4 } }).extract({ left: sp.x, top: sp.y, width: sp.w, height: sp.h }).resize(w, h).png().toBuffer();
      const rot = await sharp(img).rotate(rand() * 360, { background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer({ resolveWithObject: true });
      const mw = rot.info.width, mh = rot.info.height; if (mw > T - 8 || mh > T - 8) continue;
      // a loose spray around the tile centre, a little denser in the middle (like a branch tip)
      const r = Math.pow(rand(), 0.6) * T * 0.41, a = rand() * Math.PI * 2;
      const left = Math.max(4, Math.min(T - mw - 4, Math.round(T / 2 + Math.cos(a) * r - mw / 2))); const top = Math.max(4, Math.min(T - mh - 4, Math.round(T / 2 + Math.sin(a) * r - mh / 2)));
      comps.push({ input: rot.data, left, top });
    }
    const tile = await sharp({ create: { width: T, height: T, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(comps).raw().toBuffer();
    const ox = (t % 2) * T, oy = Math.floor(t / 2) * T;
    for (let y = 0; y < T; y++) tile.copy(out, ((oy + y) * A + ox) * 4, y * T * 4, (y + 1) * T * 4);
  }
  const st = dilateRgba(out, A, A, 20);
  // linear-light mean of the opaque texels: goes into SPECIES.leafAvg / leafLum in forest.ts
  { const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; let r = 0, g = 0, b = 0, n = 0; for (let i = 0; i < A * A; i++) if (out[i * 4 + 3] > 100) { r += lin(out[i * 4]); g += lin(out[i * 4 + 1]); b += lin(out[i * 4 + 2]); n++; } n ||= 1; st.linear = [r / n, g / n, b / n]; }
  const buf = await sharp(out, { raw: { width: A, height: A, channels: 4 } }).webp({ quality: 90, alphaQuality: 95, effort: 5 }).toBuffer();
  return { buf, ...st };
}

function spritesFromCards(cards, S) {
  const out = []; for (const k of cards) { let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
    for (const [a, b] of [[k.aMin, k.bMin], [k.aMax, k.bMin], [k.aMax, k.bMax], [k.aMin, k.bMax]]) { const u = k.Mu[0] * a + k.Mu[1] * b + k.Mu[2], v = k.Mv[0] * a + k.Mv[1] * b + k.Mv[2]; if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v; }
    const fu = Math.floor(u0), fv = Math.floor(v0); u0 -= fu; u1 -= fu; v0 -= fv; v1 -= fv; if (u1 > 1 || v1 > 1) continue;
    const x = Math.max(0, Math.floor(u0 * S) - 2), y = Math.max(0, Math.floor(v0 * S) - 2); const w = Math.min(S - x, Math.ceil((u1 - u0) * S) + 4), h = Math.min(S - y, Math.ceil((v1 - v0) * S) + 4);
    if (w < 6 || h < 6 || w > S * 0.6 || h > S * 0.6) continue; out.push({ x, y, w, h, len: k.aMax - k.aMin }); }
  return out;
}

/**
 * Frond mode: the leaves are big, bent alpha cards (a whole compound leaf per island, ~40 triangles)
 * that all share a handful of atlas sprites. The plane fit of a bent card extrapolates outside the
 * 0..1 tile, so the sprite rectangles are taken from the real UV bounds and de-duplicated instead.
 */
function spritesFromFronds(cards, S) {
  const groups = new Map();
  for (const k of cards) { const b = k.uvBox; const fu = Math.floor(b[0] + 1e-4), fv = Math.floor(b[1] + 1e-4); const u0 = b[0] - fu, v0 = b[1] - fv, u1 = b[2] - fu, v1 = b[3] - fv; if (u1 > 1.001 || v1 > 1.001) continue;
    const key = [u0, v0, u1, v1].map(x => Math.round(x * 48)).join(','); let g = groups.get(key); if (!g) { g = { u0, v0, u1, v1, lens: [] }; groups.set(key, g); } g.lens.push(k.aMax - k.aMin); }
  const out = []; const total = cards.length;
  for (const g of groups.values()) { if (g.lens.length < Math.max(2, total * 0.01)) continue; g.lens.sort((a, b) => a - b);
    const x = Math.max(0, Math.floor(g.u0 * S) - 2), y = Math.max(0, Math.floor(g.v0 * S) - 2); const w = Math.min(S - x, Math.ceil((g.u1 - g.u0) * S) + 4), h = Math.min(S - y, Math.ceil((g.v1 - g.v0) * S) + 4);
    if (w < 6 || h < 6) continue; out.push({ x, y, w, h, len: g.lens[g.lens.length >> 1], n: g.lens.length }); }
  return out;
}

/**
 * Frond mode: gather the fronds of every branch tip into one card. Fronds are binned in a grid whose
 * cell size is searched so the number of occupied cells matches the card budget; the card sits at the
 * centroid of its fronds, takes the plane of one of them and grows a little with how many it replaces.
 * Every LOD therefore covers the whole crown evenly instead of keeping a random subset of leaves.
 */
/**
 * Leaf atlas mode: the crown is dressed with leaves from another scan (`leafAtlas` in the spec).
 * Every connected blob of the opacity map is one leaf; `leafLen` is the real length of a typical leaf.
 */
function spritesFromAlpha(rgba, S, leafLen, region = [0, 0, 1, 1]) {
  const lab = new Int32Array(S * S); const out = []; const stack = [];
  for (let i0 = 0; i0 < S * S; i0++) { if (lab[i0] || rgba[i0 * 4 + 3] < 128) continue; let x0 = S, y0 = S, x1 = 0, y1 = 0, n = 0; stack.push(i0); lab[i0] = 1;
    while (stack.length) { const i = stack.pop(); const x = i % S, y = (i - x) / S; n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (x > 0 && !lab[i - 1] && rgba[(i - 1) * 4 + 3] >= 128) { lab[i - 1] = 1; stack.push(i - 1); } if (x < S - 1 && !lab[i + 1] && rgba[(i + 1) * 4 + 3] >= 128) { lab[i + 1] = 1; stack.push(i + 1); }
      if (y > 0 && !lab[i - S] && rgba[(i - S) * 4 + 3] >= 128) { lab[i - S] = 1; stack.push(i - S); } if (y < S - 1 && !lab[i + S] && rgba[(i + S) * 4 + 3] >= 128) { lab[i + S] = 1; stack.push(i + S); } }
    const w = x1 - x0 + 1, h = y1 - y0 + 1; if (n < S * S * 0.002 || n < w * h * 0.12) continue; // specks and stems are not leaves
    if (x0 < region[0] * S || y0 < region[1] * S || x1 > region[2] * S || y1 > region[3] * S) continue; // outside the part of the atlas that holds the leaves
    out.push({ x: Math.max(0, x0 - 2), y: Math.max(0, y0 - 2), w: Math.min(S - Math.max(0, x0 - 2), w + 4), h: Math.min(S - Math.max(0, y0 - 2), h + 4), long: Math.max(w, h) }); }
  const longs = out.map(o => o.long).sort((a, b) => a - b); const med = longs[longs.length >> 1] || 1;
  return out.map(o => ({ ...o, len: leafLen * o.long / med }));
}

/**
 * Species leaves. Poly Haven has no CC0 scan of an oak, maple or birch leaf, so the outline is drawn
 * here (lobed oak, five-pointed maple, toothed birch) and filled with the surface of a scanned leaf
 * from `leafAtlas.diff`; veins are laid on top. 16 slightly different leaves per atlas.
 */
async function synthLeafAtlas(diffFile, alphaFile, kind, rand) {
  const S = 2048, C = 512, G = 4;
  const srcRgb = await sharp(diffFile).resize(S, S).removeAlpha().raw().toBuffer();
  const srcA = await sharp(alphaFile).resize(S, S).removeAlpha().greyscale().raw().toBuffer();
  const srcRgba = Buffer.alloc(S * S * 4); for (let i = 0; i < S * S; i++) { srcRgba[i * 4] = srcRgb[i * 3]; srcRgba[i * 4 + 1] = srcRgb[i * 3 + 1]; srcRgba[i * 4 + 2] = srcRgb[i * 3 + 2]; srcRgba[i * 4 + 3] = srcA[i]; }
  const scans = spritesFromAlpha(srcRgba, S, 0.1); if (!scans.length) throw new Error('synthLeafAtlas: no scanned leaves in ' + alphaFile);
  const f = (v) => v.toFixed(1);
  const outline = () => { // returns { pts: [[x, y]...], veins: [[x0, y0, x1, y1, width]...] } in a 512 cell, leaf base at the bottom
    const pts = [], veins = []; const bx = 256, by = 470;
    if (kind === 'maple') {
      const R = 330 * (0.93 + rand() * 0.1), B = [bx, by - 78]; const lobes = [[0, 1], [52, 0.88], [-52, 0.88], [108, 0.56], [-108, 0.56]].map(([a, l]) => [a + (rand() - 0.5) * 7, l * (0.94 + rand() * 0.12)]);
      const tri = (d, hw, p) => Math.pow(Math.max(0, 1 - Math.abs(d) / hw), p);
      for (let a = -180; a <= 180; a += 1.5) { let r = Math.abs(a) < 125 ? 0.44 : 0.44 - 0.26 * (Math.abs(a) - 125) / 55;
        for (const [la, ll] of lobes) { r = Math.max(r, ll * tri(a - la, 33, 0.85)); r = Math.max(r, ll * 0.74 * tri(a - la - 21, 13, 0.9), ll * 0.74 * tri(a - la + 21, 13, 0.9)); }
        const th = a * Math.PI / 180; pts.push([B[0] + Math.sin(th) * r * R, B[1] - Math.cos(th) * r * R]); }
      for (const [la, ll] of lobes) { const th = la * Math.PI / 180; veins.push([B[0], B[1], B[0] + Math.sin(th) * ll * R * 0.93, B[1] - Math.cos(th) * ll * R * 0.93, 4]); }
      veins.push([bx, by + 30, B[0], B[1], 5]);
    } else {
      const L = 430 * (0.95 + rand() * 0.07), oak = kind === 'oak'; const n = oak ? 4 + Math.floor(rand() * 2) + 0.5 : 0; const ph = [rand() * 0.25, rand() * 0.25]; const wide = (oak ? 0.31 : 0.37) * (0.92 + rand() * 0.16);
      const half = (t, side) => { t = Math.min(1, Math.max(0, t)); if (oak) { const env = Math.pow(Math.sin(Math.PI * Math.pow(t, 0.85)), 0.75) * (0.55 + 0.45 * t); return wide * L * env * (0.6 + 0.4 * Math.pow(Math.abs(Math.sin(Math.PI * (n * t + ph[side]))), 0.8)); }
        const env = t < 0.28 ? Math.pow(Math.sin(Math.PI / 2 * t / 0.28), 0.8) : Math.pow(1 - (t - 0.28) / 0.72, 0.9); const saw = (x) => x - Math.floor(x); return wide * L * env * (1 + 0.075 * saw(t * 17 + ph[side]) + 0.03 * saw(t * 51)); };
      const bend = (rand() - 0.5) * 26; const cx = (t) => bx + bend * Math.sin(Math.PI * t);
      for (let t = 0; t <= 1.0001; t += 0.004) pts.push([cx(t) + half(t, 0), by - t * L]);
      for (let t = 1; t >= -0.0001; t -= 0.004) pts.push([cx(t) - half(t, 1), by - t * L]);
      veins.push([bx, by + 34, cx(0.5), by - 0.5 * L, 5], [cx(0.5), by - 0.5 * L, cx(1), by - 0.97 * L, 3.5]);
      const pairs = oak ? Math.round(n) : 7; for (let k = 1; k <= pairs; k++) { const t0 = (k - 0.6) / (pairs + 0.6), t1 = Math.min(0.98, t0 + (oak ? 0.1 : 0.13)); for (const side of [0, 1]) veins.push([cx(t0), by - t0 * L, cx(t1) + (side ? -1 : 1) * half(t1, side) * 0.86, by - t1 * L, 2.4]); }
    }
    return { pts, veins, stem: [bx, by + 36, bx, by - 6] };
  };
  const diff = [], alpha = [];
  for (let k = 0; k < G * G; k++) { const o = outline(); const sc = scans[k % scans.length];
    // the middle of a scanned leaf is all leaf: stretch it over the cell, then cut the species outline out of it
    const cw = Math.max(8, Math.floor(sc.w * 0.32)), ch = Math.max(8, Math.floor(sc.h * 0.4)); const fill = await sharp(srcRgb, { raw: { width: S, height: S, channels: 3 } }).extract({ left: sc.x + Math.floor((sc.w - cw) / 2), top: sc.y + Math.floor((sc.h - ch) / 2), width: cw, height: ch }).resize(C, C, { fit: 'fill' }).blur(1.2).png().toBuffer();
    const veinSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${C}" height="${C}">` + o.veins.map(([x0, y0, x1, y1, w]) => `<line x1="${f(x0)}" y1="${f(y0)}" x2="${f(x1)}" y2="${f(y1)}" stroke="rgb(214,222,150)" stroke-opacity="0.34" stroke-width="${w}" stroke-linecap="round"/>`).join('') + `</svg>`;
    const maskSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${C}" height="${C}"><rect width="${C}" height="${C}" fill="black"/><polygon points="${o.pts.map(([x, y]) => f(x) + ',' + f(y)).join(' ')}" fill="white"/><line x1="${o.stem[0]}" y1="${o.stem[1]}" x2="${o.stem[2]}" y2="${o.stem[3]}" stroke="white" stroke-width="7" stroke-linecap="round"/></svg>`;
    const left = (k % G) * C, top = Math.floor(k / G) * C;
    diff.push({ input: await sharp(fill).composite([{ input: Buffer.from(veinSvg) }]).png().toBuffer(), left, top });
    alpha.push({ input: await sharp(Buffer.from(maskSvg)).png().toBuffer(), left, top }); }
  return { diff: await sharp({ create: { width: S, height: S, channels: 3, background: { r: 60, g: 80, b: 30 } } }).composite(diff).png().toBuffer(), alpha: await sharp({ create: { width: S, height: S, channels: 3, background: { r: 0, g: 0, b: 0 } } }).composite(alpha).png().toBuffer() };
}

function clumpFronds(cards, target, rand) {
  if (cards.length <= target) return cards.map(k => ({ ...k, size: 1 }));
  const bin = (g) => { const m = new Map(); for (const k of cards) { const key = Math.floor(k.c[0] / g) + ',' + Math.floor(k.c[1] / g) + ',' + Math.floor(k.c[2] / g); let a = m.get(key); if (!a) { a = []; m.set(key, a); } a.push(k); } return m; };
  let lo = 0.05, hi = 8, cells = null;
  for (let it = 0; it < 26; it++) { const g = Math.sqrt(lo * hi); cells = bin(g); if (cells.size > target) lo = g; else hi = g; if (Math.abs(cells.size - target) < target * 0.01) break; }
  const mean = cards.length / cells.size; const out = [];
  for (const a of cells.values()) { const c = [0, 0, 0]; for (const k of a) { c[0] += k.c[0]; c[1] += k.c[1]; c[2] += k.c[2]; } c[0] /= a.length; c[1] /= a.length; c[2] /= a.length;
    const pick = a[Math.floor(rand() * a.length) % a.length]; let rn = 0; for (const k of a) rn += k.rn; rn /= a.length;
    const d = [c[0] - pick.c[0], c[1] - pick.c[1], c[2] - pick.c[2]];
    out.push({ ...pick, c, out: [pick.out[0] + d[0], pick.out[1] + d[1], pick.out[2] + d[2]], rn, size: Math.max(0.62, Math.min(1.22, Math.sqrt(a.length / mean))), key: rand(), rnd: rand() }); }
  return out;
}

/**
 * Frond mode: how much sky each point of the crown sees, from the real leaf density. Fronds are
 * counted in a voxel grid and rays are marched from the card towards the zenith and six tilted
 * directions. This replaces the purely radial occlusion: clumps shade what hangs under them, gaps let
 * light in, so the crown gets its sunlit billows and dark hollows instead of an even gradient.
 */
function frondSkyVisibility(fronds, cell = 0.6, sigma = 0.008) {
  const grid = new Map(); const key = (x, y, z) => x + ',' + y + ',' + z;
  for (const k of fronds) { const q = key(Math.floor(k.c[0] / cell), Math.floor(k.c[1] / cell), Math.floor(k.c[2] / cell)); grid.set(q, (grid.get(q) || 0) + 1); }
  const dirs = [[0, 1, 0, 2]]; for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; dirs.push([Math.cos(a) * 0.74, 0.67, Math.sin(a) * 0.74, 1]); }
  const step = cell * 0.7, kd = sigma / (cell * cell * cell) * step;
  return (c) => { let vis = 0, wsum = 0; for (const [dx, dy, dz, w] of dirs) { let tau = 0; for (let t = step * 1.2; t < 14 && tau < 6; t += step) { const n = grid.get(key(Math.floor((c[0] + dx * t) / cell), Math.floor((c[1] + dy * t) / cell), Math.floor((c[2] + dz * t) / cell))); if (n) tau += n * kd; } vis += Math.exp(-tau) * w; wsum += w; } return vis / wsum; };
}

function emitClusterCards(out, cards, keep, scale, crown, sphere, tileWorld, rand, soft = null) {
  const sorted = cards.map(k => ({ k, w: k.key / (0.3 + Math.min(1.2, k.rn)) })).sort((a, b) => a.w - b.w).slice(0, Math.min(keep, cards.length)).map(x => x.k);
  for (const k of sorted) {
    const half = tileWorld * 0.5 * scale * (k.size ?? 1);
    const base = out.nv; const ol = Math.hypot(...k.out) || 1; const sph = [k.out[0] / ol, k.out[1] / ol * 0.85 + 0.25, k.out[2] / ol];
    let n = k.N; if (n[0] * sph[0] + n[1] * sph[1] + n[2] * sph[2] < 0) n = n.map(x => -x);
    let sn = [sph[0] * sphere + n[0] * (1 - sphere), sph[1] * sphere + n[1] * (1 - sphere), sph[2] * sphere + n[2] * (1 - sphere)]; const sl = Math.hypot(...sn) || 1; sn = sn.map(x => x / sl);
    let ao = Math.max(0.2, Math.min(1, 0.22 + 0.78 * Math.pow(Math.min(1, k.rn), 1.6) + 0.12 * sph[1]));
    if (soft) ao = Math.max(0.16, Math.min(1, 0.1 + 0.95 * Math.pow(soft.visibility(k.c), soft.aoGamma ?? 0.6)));
    const tile = Math.floor(rand() * 4) % 4; const tu = (tile % 2) * 0.5, tv = Math.floor(tile / 2) * 0.5; const e = 0.004; const flip = rand() < 0.5;
    // random in-plane rotation so neighbouring cards never line up
    const ang = rand() * Math.PI * 2, ca = Math.cos(ang), sa2 = Math.sin(ang);
    const U = [k.U[0] * ca + k.V[0] * sa2, k.U[1] * ca + k.V[1] * sa2, k.U[2] * ca + k.V[2] * sa2], V = [-k.U[0] * sa2 + k.V[0] * ca, -k.U[1] * sa2 + k.V[1] * ca, -k.U[2] * sa2 + k.V[2] * ca];
    for (const [sa, sb] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      out.pos.push(k.c[0] + U[0] * sa * half + V[0] * sb * half, k.c[1] + U[1] * sa * half + V[1] * sb * half, k.c[2] + U[2] * sa * half + V[2] * sb * half);
      const uu = (flip ? -sa : sa) * 0.5 + 0.5, vv = sb * 0.5 + 0.5;
      if (soft) { // large clump cards: dome the normals and let hue drift across the card so it never reads as a flat patch
        const d = soft.dome ?? 0.5; let cn = [sn[0] + (U[0] * sa + V[0] * sb) * d, sn[1] + (U[1] * sa + V[1] * sb) * d, sn[2] + (U[2] * sa + V[2] * sb) * d]; const cl = Math.hypot(...cn) || 1; out.nor.push(cn[0] / cl, cn[1] / cl, cn[2] / cl);
        const hue = Math.max(0, Math.min(1, 0.5 + (k.rnd - 0.5) * (soft.hue ?? 0.6) + (rand() - 0.5) * 0.35));
        out.uv.push(tu + e + uu * (0.5 - 2 * e), tv + e + vv * (0.5 - 2 * e)); out.col.push(Math.round(ao * 255), Math.round(hue * 255), 255, 255); continue; }
      out.nor.push(sn[0], sn[1], sn[2]);
      out.uv.push(tu + e + uu * (0.5 - 2 * e), tv + e + vv * (0.5 - 2 * e)); out.col.push(Math.round(ao * 255), Math.round(k.rnd * 255), 255, 255);
    }
    out.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return sorted.length;
}

/**
 * Optional "shape" of a spec: re-centres the model on its trunk and narrows the crown. Everything
 * within `core` metres of the trunk axis is left alone (so the trunk and main forks keep their girth);
 * beyond it the radial distance is compressed by `squeeze`. `height` scales the tree vertically.
 */
function applyShape(vd, shape) {
  let ax = 0, az = 0, n = 0, y0 = 1e9; for (const p of vd) if (p.part === 'trunk') for (let i = 1; i < p.d.pos.length; i += 3) if (p.d.pos[i] < y0) y0 = p.d.pos[i];
  for (const p of vd) if (p.part === 'trunk') for (let i = 0; i < p.d.pos.length; i += 3) if (p.d.pos[i + 1] < y0 + 0.5) { ax += p.d.pos[i]; az += p.d.pos[i + 2]; n++; }
  if (!n) return; ax /= n; az /= n; const core = shape.core ?? 1.5, sq = shape.squeeze ?? 1, hs = shape.height ?? 1; const mx = shape.mirror ? -1 : 1;
  // optional conifer shaping: `trunkCompress` shortens the bare lower trunk so the skirt hangs near the
  // ground, `cone` tapers the crown from a wide skirt to a narrow leader
  let yTop = -1e9; for (const p of vd) for (let i = 1; i < p.d.pos.length; i += 3) if (p.d.pos[i] > yTop) yTop = p.d.pos[i];
  // `targetHeight` grows every variant to the same full height here, so the game never has to stretch a
  // small scan (and its leaf cards) to double size
  const grow = shape.targetHeight ? shape.targetHeight / ((yTop - y0) - ((yTop - y0) * (shape.trunkCompress?.belowFrac ?? 0)) * (1 - (shape.trunkCompress?.factor ?? 1))) : 1;
  const tc = shape.trunkCompress, cone = shape.cone; const yBare = y0 + (yTop - y0) * (tc?.belowFrac ?? cone?.fromFrac ?? 0); const cut = tc ? (yBare - y0) * (1 - tc.factor) : 0;
  const coneY0 = yBare - cut, coneH = Math.max(1e-3, yTop - cut - coneY0);
  for (const p of vd) { const P = p.d.pos = Float32Array.from(p.d.pos);
    for (let i = 0; i < P.length; i += 3) { let x = P[i] - ax, z = P[i + 2] - az, y = P[i + 1]; const r = Math.hypot(x, z); const f = r > core ? (core + (r - core) * sq) / r : 1; x *= f; z *= f;
      if (tc) y = y < yBare ? y0 + (y - y0) * tc.factor : y - cut;
      if (cone) { const t = Math.min(1, Math.max(0, (y - coneY0) / coneH)); const cf = cone.wide + (cone.tip - cone.wide) * Math.pow(t, cone.power ?? 1); const blend = y < coneY0 ? Math.max(0, 1 - (coneY0 - y) / 1.5) : 1; const k = 1 + (cf - 1) * blend; x *= k; z *= k; }
      P[i] = x * mx * grow; P[i + 2] = z * grow; P[i + 1] = (y0 + (y - y0) * grow) * hs; }
    if (shape.mirror) { // a mirrored tree is a different tree to the eye: flip the winding and the normals with it
      const N = p.d.nor = Float32Array.from(p.d.nor); for (let i = 0; i < N.length; i += 3) N[i] = -N[i];
      const I = p.d.idx = Uint32Array.from(p.d.idx); for (let i = 0; i < I.length; i += 3) { const t = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = t; } } }
  console.log('  shape: trunk axis', ax.toFixed(2), az.toFixed(2), 'core', core, 'squeeze', sq, 'height', hs);
}

const SPECS = JSON.parse(fs.readFileSync(new URL('./treeSpecs.json', import.meta.url), 'utf8'));
const manifest = fs.existsSync(`${OUT}/models.json`) ? JSON.parse(fs.readFileSync(`${OUT}/models.json`, 'utf8')) : {};
for (const [name, spec] of Object.entries(SPECS)) {
  if (ONLY && ONLY !== name) continue;
  const t0 = Date.now(); const G = loadGltf(`${RAW}/${spec.src}/${spec.src}_2k.gltf`); const mats = G.g.materials; const rand = rng(spec.seed || 7);
  const partOf = (matName) => { for (const [k, v] of Object.entries(spec.parts)) if (matName === k) return v.split(':')[0]; return null; };
  const lumaOf = (matName) => (spec.parts[matName] || '').includes(':luma');
  const texOf = (matName, kind) => { const m = mats.find(x => x.name === matName); const ti = kind === 'n' ? m.normalTexture?.index : m.pbrMetallicRoughness?.baseColorTexture?.index; if (ti === undefined) return null; return `${G.dir}/${decodeURIComponent(G.g.images[G.g.textures[ti].source].uri)}`; };
  // materials & images
  const outMats = [], images = []; const matIndex = {}; const uvSets = {}; const leafMeans = {}; const leafLinear = {}; const clusterInfo = {};
  const variants = [];
  for (const node of G.g.nodes) { if (node.mesh === undefined) continue; if (spec.nodes && !spec.nodes.includes(node.name)) continue; variants.push(node); }
  // collect prim data once
  const vdata = variants.map(node => G.g.meshes[node.mesh].primitives.map(p => { const mat = mats[p.material]; const part = partOf(mat.name); if (!part) return null; const d = primData(G, p); d.uv = applyUvTransform(d.uv, mat); return { part, matName: mat.name, d }; }).filter(Boolean));
  const frond = spec.leafMode === 'frond'; simplifyInto.loose = !!spec.strictBranchBudget;
  if (spec.shape) for (const vd of vdata) applyShape(vd, spec.shape);
  for (const vd of vdata) for (const p of vd) if (p.part === 'leaf' && !frond) (uvSets[p.matName] ??= []).push({ uv: p.d.uv, idx: p.d.idx });
  for (const [matName, partRaw] of Object.entries(spec.parts)) {
    const part = partRaw.split(':')[0];
    if (matIndex[matName] !== undefined) continue;
    if (part === 'leaf') { const atlas = frond ? spec.leafAtlas : null; const synth = atlas?.synth ? await synthLeafAtlas(`${RAW}/${atlas.diff}`, `${RAW}/${atlas.alpha}`, atlas.synth, rand) : null; if (synth && process.env.LEAF_DEBUG) { fs.writeFileSync(`${process.env.LEAF_DEBUG}/${name}_leaf_diff.png`, synth.diff); fs.writeFileSync(`${process.env.LEAF_DEBUG}/${name}_leaf_alpha.png`, synth.alpha); }
      const a0 = synth ? await buildAlphaFromMap(synth.diff, synth.alpha, spec.leafTex || 1024) : atlas ? await buildAlphaFromMap(`${RAW}/${atlas.diff}`, `${RAW}/${atlas.alpha}`, spec.leafTex || 1024) : frond ? await buildAlphaFromMap(texOf(matName, 'c'), `${G.dir}/${spec.alphaTex}`, spec.leafTex || 1024) : await buildAlpha(texOf(matName, 'c'), uvSets[matName] || [], spec.leafTex || 1024, lumaOf(matName));
      // sample leaf / sprig sprites of this material and compose branch-tip cluster tiles
      const sample = []; const dummyCrown = { c: [0, 0, 0], r: [1, 1, 1] };
      for (const vd of vdata) for (const p of vd) if (p.matName === matName) { const isl = islands(p.d.pos, p.d.idx); const step = Math.max(1, Math.floor(isl.list.length / 500)); for (let i = 0; i < isl.list.length; i += step) { if (isl.list[i].length > 400) continue; const k = cardFromTris(p.d, isl.list[i], dummyCrown, rand); if (k) sample.push(k); } }
      const lens = sample.map(k => k.aMax - k.aMin).sort((x, y) => x - y); const med = lens[Math.floor(lens.length * 0.5)] || 0.05;
      const tileWorld = (spec.clusterTile ?? 4.2) * med; const sprites = atlas ? spritesFromAlpha(a0.rgba, a0.S, atlas.leafLen ?? 0.1, atlas.region) : frond ? spritesFromFronds(sample, a0.S) : spritesFromCards(sample.filter(k => (k.aMax - k.aMin) < med * 2.5), a0.S);
      if (!sprites.length) throw new Error(`${name}: no leaf sprites found for ${matName} - if the leaves are large bent alpha fronds set "leafMode": "frond" (and "alphaTex") in treeSpecs.json`);
      const a = await buildClusterAtlas(a0.rgba, a0.S, sprites, tileWorld, rand, spec.clusterK ?? 30, spec.clusterTilePx ?? 512, spec.spriteScale ?? 1); clusterInfo[matName] = { tileWorld }; leafLinear[matName] = a.linear;
      console.log('  cluster', matName, 'sprites', sprites.length, 'median', med.toFixed(3), 'tileWorld', tileWorld.toFixed(3));
      images.push({ buf: a.buf }); leafMeans[matName] = a.mean; console.log('  alpha', matName, 'coverage', a.coverage.toFixed(3), 'mean', a.mean.map(v => v.toFixed(2)).join(','));
      outMats.push({ name: 'leaf', doubleSided: true, alphaMode: 'MASK', alphaCutoff: 0.4, pbrMetallicRoughness: { baseColorTexture: { index: images.length - 1 }, metallicFactor: 0, roughnessFactor: 0.62 } }); }
    else { const size = part === 'trunk' ? (spec.barkTex || 1024) : 512; // optional "bark": { saturation, brightness, lightness } re-tones the bark (pale birch / aspen bark from a brown scan)
      let bark = sharp(texOf(matName, 'c')).resize(size, size); if (spec.bark) bark = bark.modulate({ saturation: spec.bark.saturation ?? 1, brightness: spec.bark.brightness ?? 1, lightness: spec.bark.lightness ?? 0 });
      const c = await bark.webp({ quality: 86 }).toBuffer(); images.push({ buf: c }); const ci = images.length - 1; const nf = texOf(matName, 'n'); let ni = -1; if (nf) { images.push({ buf: await sharp(nf).resize(size, size).webp({ quality: 90 }).toBuffer() }); ni = images.length - 1; }
      outMats.push({ name: part, doubleSided: false, pbrMetallicRoughness: { baseColorTexture: { index: ci }, metallicFactor: 0, roughnessFactor: 0.9 }, ...(ni >= 0 ? { normalTexture: { index: ni } } : {}) }); }
    matIndex[matName] = outMats.length - 1;
  }
  const meshes = []; const info = { file: `models/${name}.glb`, source: spec.src, variants: [] };
  variants.forEach((node, vi) => {
    const prims = vdata[vi]; let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; let lmn = [1e9, 1e9, 1e9], lmx = [-1e9, -1e9, -1e9];
    for (const p of prims) { const P = p.d.pos; for (let i = 0; i < P.length; i += 3) for (let c = 0; c < 3; c++) { const x = P[i + c]; if (x < mn[c]) mn[c] = x; if (x > mx[c]) mx[c] = x; if (p.part === 'leaf') { if (x < lmn[c]) lmn[c] = x; if (x > lmx[c]) lmx[c] = x; } } }
    if (lmn[0] > lmx[0]) { lmn = mn; lmx = mx; }
    const crown = { c: [(lmn[0] + lmx[0]) / 2, lmn[1] + (lmx[1] - lmn[1]) * (spec.crownCenterY ?? 0.45), (lmn[2] + lmx[2]) / 2], r: [(lmx[0] - lmn[0]) / 2 || 1, (lmx[1] - lmn[1]) * 0.6 || 1, (lmx[2] - lmn[2]) / 2 || 1] };
    let woodVis = null; const woodAo = (p) => { if (woodVis && p[1] >= lmn[1]) return Math.max(0.3, Math.min(1, 0.25 + 0.8 * Math.pow(woodVis(p), 0.6))); const o = [(p[0] - crown.c[0]) / crown.r[0], (p[1] - crown.c[1]) / crown.r[1], (p[2] - crown.c[2]) / crown.r[2]]; const rn = Math.hypot(...o); return p[1] < lmn[1] ? Math.min(1, 0.55 + 0.45 * (1 - (p[1] - mn[1]) / Math.max(1e-3, lmn[1] - mn[1])) ) : Math.max(0.3, Math.min(1, 0.3 + 0.7 * rn)); };
    const leafSets = prims.filter(p => p.part === 'leaf').map(p => ({ p, isl: islands(p.d.pos, p.d.idx) })).map(x => ({ p: x.p, cards: frond ? x.isl.list.map(tris => cardFromTris(x.p.d, tris, crown, rand)).filter(k => k && k.c[1] >= (spec.shape?.pruneLeavesBelow ?? -1e9)) : cardsFromIslands(x.p.d, x.isl, crown, rand) }));
    const branchSets = prims.filter(p => p.part === 'branch').map(p => { const isl = islands(p.d.pos, p.d.idx); const ext = isl.list.map(l => { let a = [1e9, 1e9, 1e9], b = [-1e9, -1e9, -1e9]; for (const t of l) for (let k = 0; k < 3; k++) { const v = p.d.idx[t * 3 + k]; for (let c = 0; c < 3; c++) { const x = p.d.pos[v * 3 + c]; if (x < a[c]) a[c] = x; if (x > b[c]) b[c] = x; } } return Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); }); return { p, isl, ext }; });
    // small sprigs block less light each than big fronds: scale the extinction with their area, or a crown
    // made of hundreds of thousands of needle sprigs comes out black inside
    const frondLens = frond ? leafSets.flatMap(x => x.cards).filter((_, i) => i % 37 === 0).map(k => k.aMax - k.aMin).sort((a, b) => a - b) : []; const frondMed = frondLens[frondLens.length >> 1] || 0.2;
    const soft = frond ? { visibility: woodVis = frondSkyVisibility(leafSets.flatMap(x => x.cards), 0.6, 0.008 * Math.min(1, Math.pow(frondMed / 0.16, 2))), ...(spec.soft || {}) } : null;
    const totalCards = leafSets.reduce((s, x) => s + x.cards.length, 0); const vinfo = { name: node.name, height: +(mx[1] - mn[1]).toFixed(3), radius: +Math.max(mx[0] - mn[0], mx[2] - mn[2]).toFixed(3) / 2, crownCenter: crown.c.map(v => +v.toFixed(3)), lods: [] };
    spec.lods.forEach((L, li) => {
      const byMat = new Map(); const get = (matName) => { let m = byMat.get(matName); if (!m) { m = new MeshOut(); byMat.set(matName, m); } return m; };
      let nl = 0, nb = 0, nt = 0;
      for (const ls of leafSets) { const keep = Math.round(L.leaves * ls.cards.length / Math.max(1, totalCards)); if (keep <= 0) continue; const cards = frond ? clumpFronds(ls.cards, keep, rand) : ls.cards; nl += emitClusterCards(get(ls.p.matName), cards, frond ? cards.length : keep, L.cardScale ?? 1, crown, spec.sphere ?? 0.7, clusterInfo[ls.p.matName].tileWorld, rand, soft); }
      for (const bs of branchSets) { if (!L.branchTris) continue; let minExt = L.branchMinExtent; const gather = () => { const tris = []; bs.isl.list.forEach((l, i) => { if (bs.ext[i] >= minExt) for (const t of l) tris.push(t); }); return tris; }; let tris = gather(); if (!tris.length) continue;
        if (spec.strictBranchBudget) { // thin twigs cannot be simplified below a few triangles each: raise the size cut until the limbs fit the budget
          for (let it = 0; it < 14; it++) { const probe = new MeshOut(); const n = simplifyInto(probe, bs.p.d, tris, L.branchTris, 0, woodAo); if (n <= L.branchTris * 1.25) break; minExt *= 1.3; const next = gather(); if (!next.length) break; tris = next; } }
        nb += simplifyInto(get(bs.p.matName), bs.p.d, tris, L.branchTris, 0, woodAo); }
      for (const p of prims.filter(p => p.part === 'trunk')) { const tris = Array.from({ length: p.d.idx.length / 3 }, (_, i) => i); nt += simplifyInto(get(p.matName), p.d, tris, L.trunkTris, 0, woodAo); }
      meshes.push({ name: `${name}_${vi}_LOD${li}`, prims: [...byMat.entries()].map(([matName, m]) => ({ mat: matIndex[matName], m })) });
      vinfo.lods.push({ leafCards: nl, branchTris: Math.round(nb), trunkTris: Math.round(nt), tris: nl * 2 + Math.round(nb) + Math.round(nt) });
    });
    info.variants.push(vinfo); console.log('  ', node.name, 'cards', totalCards, JSON.stringify(vinfo.lods));
  });
  info.leafMean = Object.values(leafMeans)[0] ?? null;
  { const lin = Object.values(leafLinear)[0]; if (lin) { info.leafLinear = lin.map(v => +v.toFixed(4)); info.leafLum = +(lin[0] * 0.3 + lin[1] * 0.59 + lin[2] * 0.11).toFixed(4); } }
  writeGlb(`${OUT}/${name}.glb`, meshes, outMats, images);
  manifest[name] = info; fs.writeFileSync(`${OUT}/models.json`, JSON.stringify(manifest, null, 1));
  console.log(name, 'done', ((Date.now() - t0) / 1000).toFixed(1) + 's', (fs.statSync(`${OUT}/${name}.glb`).size / 1e6).toFixed(2) + 'MB');
}
