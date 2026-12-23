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
  // gather sub-mesh
  const remap = new Map(); const pos = [], nor = [], uv = []; const idx = new Uint32Array(tris.length * 3);
  let n = 0; for (const t of tris) for (let k = 0; k < 3; k++) { const v = d.idx[t * 3 + k]; let r = remap.get(v); if (r === undefined) { r = pos.length / 3; remap.set(v, r); pos.push(d.pos[v * 3], d.pos[v * 3 + 1], d.pos[v * 3 + 2]); nor.push(d.nor[v * 3], d.nor[v * 3 + 1], d.nor[v * 3 + 2]); uv.push(d.uv[v * 2], d.uv[v * 2 + 1]); } idx[n++] = r; }
  let res = idx;
  if (tris.length > targetTris) { const [r1] = MeshoptSimplifier.simplify(idx, new Float32Array(pos), 3, Math.max(3, targetTris * 3), 0.05, []); res = r1;
    if (res.length / 3 > targetTris * 1.6) { const [r2] = MeshoptSimplifier.simplify(idx, new Float32Array(pos), 3, Math.max(3, targetTris * 3), 0.2, ['Sparse']); if (r2.length < res.length) res = r2; } }
  const used = new Map(); const base = out.nv;
  for (let i = 0; i < res.length; i++) { const v = res[i]; let r = used.get(v); if (r === undefined) { r = used.size; used.set(v, r); const p = [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]]; out.pos.push(...p); out.nor.push(nor[v * 3], nor[v * 3 + 1], nor[v * 3 + 2]); out.uv.push(uv[v * 2], uv[v * 2 + 1]); out.col.push(Math.round(aoFn(p) * 255), 0, kind, 255); } out.idx.push(base + r); }
  return res.length / 3;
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
    let aMin = 1e9, aMax = -1e9, bMin = 1e9, bMax = -1e9; const A = [0, 0, 0, 0, 0, 0, 0, 0, 0]; const Bu = [0, 0, 0], Bv = [0, 0, 0]; let nAvg = [0, 0, 0];
    for (const v of V) { const x = d.pos[v * 3] - c[0], y = d.pos[v * 3 + 1] - c[1], z = d.pos[v * 3 + 2] - c[2]; const a = x * U[0] + y * U[1] + z * U[2], b = x * Vv[0] + y * Vv[1] + z * Vv[2];
      if (a < aMin) aMin = a; if (a > aMax) aMax = a; if (b < bMin) bMin = b; if (b > bMax) bMax = b; const r = [a, b, 1];
      for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) A[i * 3 + j] += r[i] * r[j]; Bu[i] += r[i] * d.uv[v * 2]; Bv[i] += r[i] * d.uv[v * 2 + 1]; }
      nAvg[0] += d.nor[v * 3]; nAvg[1] += d.nor[v * 3 + 1]; nAvg[2] += d.nor[v * 3 + 2]; }
    const det = A[0] * (A[4] * A[8] - A[5] * A[7]) - A[1] * (A[3] * A[8] - A[5] * A[6]) + A[2] * (A[3] * A[7] - A[4] * A[6]);
    if (Math.abs(det) < 1e-18 || aMax - aMin < 1e-5 || bMax - bMin < 1e-6) return null;
    const inv = [(A[4] * A[8] - A[5] * A[7]) / det, (A[2] * A[7] - A[1] * A[8]) / det, (A[1] * A[5] - A[2] * A[4]) / det, (A[5] * A[6] - A[3] * A[8]) / det, (A[0] * A[8] - A[2] * A[6]) / det, (A[2] * A[3] - A[0] * A[5]) / det, (A[3] * A[7] - A[4] * A[6]) / det, (A[1] * A[6] - A[0] * A[7]) / det, (A[0] * A[4] - A[1] * A[3]) / det];
    const Mu = [0, 1, 2].map(i => inv[i * 3] * Bu[0] + inv[i * 3 + 1] * Bu[1] + inv[i * 3 + 2] * Bu[2]);
    const Mv = [0, 1, 2].map(i => inv[i * 3] * Bv[0] + inv[i * 3 + 1] * Bv[1] + inv[i * 3 + 2] * Bv[2]);
    const out = [c[0] - crown.c[0], c[1] - crown.c[1], c[2] - crown.c[2]]; const rn = Math.hypot(out[0] / crown.r[0], out[1] / crown.r[1], out[2] / crown.r[2]);
    return { c, U, V: Vv, N, aMin, aMax, bMin, bMax, Mu, Mv, rn, out, nAvg, rnd: rand(), key: rand(), tris, big: false };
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
async function buildClusterAtlas(rgba, S, sprites, tileWorld, rand, K) {
  const T = 512, A = 1024; const out = Buffer.alloc(A * A * 4);
  for (let t = 0; t < 4; t++) {
    const comps = [];
    for (let k = 0; k < K; k++) {
      const sp = sprites[Math.floor(rand() * sprites.length)];
      const targetLong = Math.max(14, Math.min(T * 0.55, sp.len / tileWorld * T));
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

function emitClusterCards(out, cards, keep, scale, crown, sphere, tileWorld, rand) {
  const sorted = cards.map(k => ({ k, w: k.key / (0.3 + Math.min(1.2, k.rn)) })).sort((a, b) => a.w - b.w).slice(0, Math.min(keep, cards.length)).map(x => x.k);
  const half = tileWorld * 0.5 * scale;
  for (const k of sorted) {
    const base = out.nv; const ol = Math.hypot(...k.out) || 1; const sph = [k.out[0] / ol, k.out[1] / ol * 0.85 + 0.25, k.out[2] / ol];
    let n = k.N; if (n[0] * sph[0] + n[1] * sph[1] + n[2] * sph[2] < 0) n = n.map(x => -x);
    let sn = [sph[0] * sphere + n[0] * (1 - sphere), sph[1] * sphere + n[1] * (1 - sphere), sph[2] * sphere + n[2] * (1 - sphere)]; const sl = Math.hypot(...sn) || 1; sn = sn.map(x => x / sl);
    const ao = Math.max(0.2, Math.min(1, 0.22 + 0.78 * Math.pow(Math.min(1, k.rn), 1.6) + 0.12 * sph[1]));
    const tile = Math.floor(rand() * 4) % 4; const tu = (tile % 2) * 0.5, tv = Math.floor(tile / 2) * 0.5; const e = 0.004; const flip = rand() < 0.5;
    // random in-plane rotation so neighbouring cards never line up
    const ang = rand() * Math.PI * 2, ca = Math.cos(ang), sa2 = Math.sin(ang);
    const U = [k.U[0] * ca + k.V[0] * sa2, k.U[1] * ca + k.V[1] * sa2, k.U[2] * ca + k.V[2] * sa2], V = [-k.U[0] * sa2 + k.V[0] * ca, -k.U[1] * sa2 + k.V[1] * ca, -k.U[2] * sa2 + k.V[2] * ca];
    for (const [sa, sb] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      out.pos.push(k.c[0] + U[0] * sa * half + V[0] * sb * half, k.c[1] + U[1] * sa * half + V[1] * sb * half, k.c[2] + U[2] * sa * half + V[2] * sb * half);
      out.nor.push(sn[0], sn[1], sn[2]);
      const uu = (flip ? -sa : sa) * 0.5 + 0.5, vv = sb * 0.5 + 0.5;
      out.uv.push(tu + e + uu * (0.5 - 2 * e), tv + e + vv * (0.5 - 2 * e)); out.col.push(Math.round(ao * 255), Math.round(k.rnd * 255), 255, 255);
    }
    out.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return sorted.length;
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
  const outMats = [], images = []; const matIndex = {}; const uvSets = {}; const leafMeans = {}; const clusterInfo = {};
  const variants = [];
  for (const node of G.g.nodes) { if (node.mesh === undefined) continue; if (spec.nodes && !spec.nodes.includes(node.name)) continue; variants.push(node); }
  // collect prim data once
  const vdata = variants.map(node => G.g.meshes[node.mesh].primitives.map(p => { const mat = mats[p.material]; const part = partOf(mat.name); if (!part) return null; const d = primData(G, p); d.uv = applyUvTransform(d.uv, mat); return { part, matName: mat.name, d }; }).filter(Boolean));
  for (const vd of vdata) for (const p of vd) if (p.part === 'leaf') (uvSets[p.matName] ??= []).push({ uv: p.d.uv, idx: p.d.idx });
  for (const [matName, partRaw] of Object.entries(spec.parts)) {
    const part = partRaw.split(':')[0];
    if (matIndex[matName] !== undefined) continue;
    if (part === 'leaf') { const a0 = await buildAlpha(texOf(matName, 'c'), uvSets[matName] || [], spec.leafTex || 1024, lumaOf(matName));
      // sample leaf / sprig sprites of this material and compose branch-tip cluster tiles
      const sample = []; const dummyCrown = { c: [0, 0, 0], r: [1, 1, 1] };
      for (const vd of vdata) for (const p of vd) if (p.matName === matName) { const isl = islands(p.d.pos, p.d.idx); const step = Math.max(1, Math.floor(isl.list.length / 500)); for (let i = 0; i < isl.list.length; i += step) { if (isl.list[i].length > 400) continue; const k = cardFromTris(p.d, isl.list[i], dummyCrown, rand); if (k) sample.push(k); } }
      const lens = sample.map(k => k.aMax - k.aMin).sort((x, y) => x - y); const med = lens[Math.floor(lens.length * 0.5)] || 0.05;
      const tileWorld = (spec.clusterTile ?? 4.2) * med; const sprites = spritesFromCards(sample.filter(k => (k.aMax - k.aMin) < med * 2.5), a0.S);
      const a = await buildClusterAtlas(a0.rgba, a0.S, sprites, tileWorld, rand, spec.clusterK ?? 30); clusterInfo[matName] = { tileWorld };
      console.log('  cluster', matName, 'sprites', sprites.length, 'median', med.toFixed(3), 'tileWorld', tileWorld.toFixed(3));
      images.push({ buf: a.buf }); leafMeans[matName] = a.mean; console.log('  alpha', matName, 'coverage', a.coverage.toFixed(3), 'mean', a.mean.map(v => v.toFixed(2)).join(','));
      outMats.push({ name: 'leaf', doubleSided: true, alphaMode: 'MASK', alphaCutoff: 0.4, pbrMetallicRoughness: { baseColorTexture: { index: images.length - 1 }, metallicFactor: 0, roughnessFactor: 0.62 } }); }
    else { const size = part === 'trunk' ? (spec.barkTex || 1024) : 512; const c = await sharp(texOf(matName, 'c')).resize(size, size).webp({ quality: 86 }).toBuffer(); images.push({ buf: c }); const ci = images.length - 1; const nf = texOf(matName, 'n'); let ni = -1; if (nf) { images.push({ buf: await sharp(nf).resize(size, size).webp({ quality: 90 }).toBuffer() }); ni = images.length - 1; }
      outMats.push({ name: part, doubleSided: false, pbrMetallicRoughness: { baseColorTexture: { index: ci }, metallicFactor: 0, roughnessFactor: 0.9 }, ...(ni >= 0 ? { normalTexture: { index: ni } } : {}) }); }
    matIndex[matName] = outMats.length - 1;
  }
  const meshes = []; const info = { file: `models/${name}.glb`, source: spec.src, variants: [] };
  variants.forEach((node, vi) => {
    const prims = vdata[vi]; let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; let lmn = [1e9, 1e9, 1e9], lmx = [-1e9, -1e9, -1e9];
    for (const p of prims) { const P = p.d.pos; for (let i = 0; i < P.length; i += 3) for (let c = 0; c < 3; c++) { const x = P[i + c]; if (x < mn[c]) mn[c] = x; if (x > mx[c]) mx[c] = x; if (p.part === 'leaf') { if (x < lmn[c]) lmn[c] = x; if (x > lmx[c]) lmx[c] = x; } } }
    if (lmn[0] > lmx[0]) { lmn = mn; lmx = mx; }
    const crown = { c: [(lmn[0] + lmx[0]) / 2, lmn[1] + (lmx[1] - lmn[1]) * (spec.crownCenterY ?? 0.45), (lmn[2] + lmx[2]) / 2], r: [(lmx[0] - lmn[0]) / 2 || 1, (lmx[1] - lmn[1]) * 0.6 || 1, (lmx[2] - lmn[2]) / 2 || 1] };
    const woodAo = (p) => { const o = [(p[0] - crown.c[0]) / crown.r[0], (p[1] - crown.c[1]) / crown.r[1], (p[2] - crown.c[2]) / crown.r[2]]; const rn = Math.hypot(...o); return p[1] < lmn[1] ? Math.min(1, 0.55 + 0.45 * (1 - (p[1] - mn[1]) / Math.max(1e-3, lmn[1] - mn[1])) ) : Math.max(0.3, Math.min(1, 0.3 + 0.7 * rn)); };
    const leafSets = prims.filter(p => p.part === 'leaf').map(p => ({ p, isl: islands(p.d.pos, p.d.idx) })).map(x => ({ p: x.p, cards: cardsFromIslands(x.p.d, x.isl, crown, rand) }));
    const branchSets = prims.filter(p => p.part === 'branch').map(p => { const isl = islands(p.d.pos, p.d.idx); const ext = isl.list.map(l => { let a = [1e9, 1e9, 1e9], b = [-1e9, -1e9, -1e9]; for (const t of l) for (let k = 0; k < 3; k++) { const v = p.d.idx[t * 3 + k]; for (let c = 0; c < 3; c++) { const x = p.d.pos[v * 3 + c]; if (x < a[c]) a[c] = x; if (x > b[c]) b[c] = x; } } return Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); }); return { p, isl, ext }; });
    const totalCards = leafSets.reduce((s, x) => s + x.cards.length, 0); const vinfo = { name: node.name, height: +(mx[1] - mn[1]).toFixed(3), radius: +Math.max(mx[0] - mn[0], mx[2] - mn[2]).toFixed(3) / 2, crownCenter: crown.c.map(v => +v.toFixed(3)), lods: [] };
    spec.lods.forEach((L, li) => {
      const byMat = new Map(); const get = (matName) => { let m = byMat.get(matName); if (!m) { m = new MeshOut(); byMat.set(matName, m); } return m; };
      let nl = 0, nb = 0, nt = 0;
      for (const ls of leafSets) { const keep = Math.round(L.leaves * ls.cards.length / Math.max(1, totalCards)); if (keep <= 0) continue; nl += emitClusterCards(get(ls.p.matName), ls.cards, keep, L.cardScale ?? 1, crown, spec.sphere ?? 0.7, clusterInfo[ls.p.matName].tileWorld, rand); }
      for (const bs of branchSets) { if (!L.branchTris) continue; const tris = []; bs.isl.list.forEach((l, i) => { if (bs.ext[i] >= L.branchMinExtent) for (const t of l) tris.push(t); }); if (tris.length) nb += simplifyInto(get(bs.p.matName), bs.p.d, tris, L.branchTris, 0, woodAo); }
      for (const p of prims.filter(p => p.part === 'trunk')) { const tris = Array.from({ length: p.d.idx.length / 3 }, (_, i) => i); nt += simplifyInto(get(p.matName), p.d, tris, L.trunkTris, 0, woodAo); }
      meshes.push({ name: `${name}_${vi}_LOD${li}`, prims: [...byMat.entries()].map(([matName, m]) => ({ mat: matIndex[matName], m })) });
      vinfo.lods.push({ leafCards: nl, branchTris: Math.round(nb), trunkTris: Math.round(nt), tris: nl * 2 + Math.round(nb) + Math.round(nt) });
    });
    info.variants.push(vinfo); console.log('  ', node.name, 'cards', totalCards, JSON.stringify(vinfo.lods));
  });
  info.leafMean = Object.values(leafMeans)[0] ?? null;
  writeGlb(`${OUT}/${name}.glb`, meshes, outMats, images);
  manifest[name] = info; fs.writeFileSync(`${OUT}/models.json`, JSON.stringify(manifest, null, 1));
  console.log(name, 'done', ((Date.now() - t0) / 1000).toFixed(1) + 's', (fs.statSync(`${OUT}/${name}.glb`).size / 1e6).toFixed(2) + 'MB');
}
