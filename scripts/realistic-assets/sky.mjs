import fs from 'node:fs';
import { readHdr, writeHdr } from './hdr.mjs';
const [src, outDir] = process.argv.slice(2);
fs.mkdirSync(outDir, { recursive: true });
const { W, H, data } = readHdr(src);
const lum = (o) => 0.2126 * data[o] + 0.7152 * data[o + 1] + 0.0722 * data[o + 2];
const dirOf = (px, py) => { const u = (px + 0.5) / W, v = 1 - (py + 0.5) / H; const el = (v - 0.5) * Math.PI, a = (u - 0.5) * 2 * Math.PI; return [Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)]; };
const dOmega = (py) => { const el = (0.5 - (py + 0.5) / H) * Math.PI; return (2 * Math.PI / W) * (Math.PI / H) * Math.cos(el); };
let mx = 0, mxi = 0; for (let i = 0; i < W * H; i++) { const l = lum(i * 3); if (l > mx) { mx = l; mxi = i; } }
// sun centroid
let sx = 0, sy = 0, sz = 0, sw = 0;
for (let py = 0; py < H / 2; py++) for (let px = 0; px < W; px++) { const l = lum((py * W + px) * 3); if (l > mx * 0.25) { const d = dirOf(px, py); const w = l * dOmega(py); sx += d[0] * w; sy += d[1] * w; sz += d[2] * w; sw += w; } }
const sl = Math.hypot(sx, sy, sz); const sun = [sx / sl, sy / sl, sz / sl];
// sky luminance percentile outside the sun region
const samples = [];
for (let py = 0; py < H / 2; py += 4) for (let px = 0; px < W; px += 4) { const d = dirOf(px, py); if (d[0] * sun[0] + d[1] * sun[1] + d[2] * sun[2] < Math.cos(12 * Math.PI / 180)) samples.push(lum((py * W + px) * 3)); }
samples.sort((a, b) => a - b); const p995 = samples[Math.floor(samples.length * 0.995)]; const med = samples[Math.floor(samples.length * 0.5)];
const clampL = p995 * 1.6;
// sun irradiance (energy above the clamp level within 6 degrees)
const E = [0, 0, 0]; const cos6 = Math.cos(6 * Math.PI / 180);
for (let py = 0; py < H / 2; py++) for (let px = 0; px < W; px++) { const o = (py * W + px) * 3; const l = lum(o); if (l <= clampL) continue; const d = dirOf(px, py); if (d[0] * sun[0] + d[1] * sun[1] + d[2] * sun[2] < cos6) continue; const k = (1 - clampL / l) * dOmega(py); E[0] += data[o] * k; E[1] += data[o + 1] * k; E[2] += data[o + 2] * k; }
const Elum = 0.2126 * E[0] + 0.7152 * E[1] + 0.0722 * E[2];
const scale = 10 / Elum;
console.log({ W, H, mx, sun, sunElDeg: Math.asin(sun[1]) * 180 / Math.PI, p995, med, clampL, E, Elum, scale });
for (let i = 0; i < data.length; i++) data[i] *= scale;
const sunIrr = E.map(v => v * scale); const clampS = clampL * scale;
// sky irradiance on a horizontal plane + horizon colour (scaled, sun clamped)
const Esky = [0, 0, 0]; const hor = [0, 0, 0]; let hn = 0; const zen = [0, 0, 0]; let zn = 0;
for (let py = 0; py < H / 2; py++) for (let px = 0; px < W; px++) { const o = (py * W + px) * 3; const l = 0.2126 * data[o] + 0.7152 * data[o + 1] + 0.0722 * data[o + 2]; const f = l > clampS ? clampS / l : 1; const d = dirOf(px, py); const k = d[1] * dOmega(py) * f; Esky[0] += data[o] * k; Esky[1] += data[o + 1] * k; Esky[2] += data[o + 2] * k;
  const elDeg = Math.asin(d[1]) * 180 / Math.PI; const cosSun = (d[0] * sun[0] + d[2] * sun[2]) / Math.hypot(sun[0], sun[2]);
  if (elDeg > 1 && elDeg < 5 && cosSun < 0.5) { hor[0] += data[o] * f; hor[1] += data[o + 1] * f; hor[2] += data[o + 2] * f; hn++; }
  if (elDeg > 60) { zen[0] += data[o] * f; zen[1] += data[o + 1] * f; zen[2] += data[o + 2] * f; zn++; } }
const horizon = hor.map(v => v / hn), zenith = zen.map(v => v / zn);
// ---- IBL map 1024x512: sun clamped out, ground hemisphere = grass bounce ----
const IW = 1024, IH = 512, ibl = new Float32Array(IW * IH * 3); const bx = W / IW, by = H / IH;
const Etot = [0, 1, 2].map(c => Esky[c] + sunIrr[c] * sun[1]);
const groundAlb = [0.042, 0.052, 0.026];
const ground = [0, 1, 2].map(c => groundAlb[c] * Etot[c] / Math.PI);
for (let y = 0; y < IH; y++) for (let x = 0; x < IW; x++) { let r = 0, g = 0, b = 0;
  for (let j = 0; j < by; j++) for (let i = 0; i < bx; i++) { const o = ((y * by + j) * W + x * bx + i) * 3; const l = 0.2126 * data[o] + 0.7152 * data[o + 1] + 0.0722 * data[o + 2]; const f = l > clampS ? clampS / l : 1; r += data[o] * f; g += data[o + 1] * f; b += data[o + 2] * f; }
  const n = bx * by; r /= n; g /= n; b /= n;
  const elDeg = (0.5 - (y + 0.5) / IH) * 180; const t = Math.min(1, Math.max(0, (1.5 - elDeg) / 5)); const s = t * t * (3 - 2 * t);
  const o = (y * IW + x) * 3; ibl[o] = r + (ground[0] - r) * s; ibl[o + 1] = g + (ground[1] - g) * s; ibl[o + 2] = b + (ground[2] - b) * s; }
writeHdr(`${outDir}/sky_ibl_1k.hdr`, IW, IH, ibl);
// ---- background 4k: clamp the solar disc so bloom / tone mapping stay photographic ----
const discMax = clampS * 14;
for (let i = 0; i < W * H; i++) { const o = i * 3; const l = 0.2126 * data[o] + 0.7152 * data[o + 1] + 0.0722 * data[o + 2]; if (l > discMax) { const f = discMax / l; data[o] *= f; data[o + 1] *= f; data[o + 2] *= f; } }
writeHdr(`${outDir}/sky_bg_4k.hdr`, W, H, data);
const info = { background: 'sky/sky_bg_4k.hdr', ibl: 'sky/sky_ibl_1k.hdr', sunDir: sun.map(v => +v.toFixed(5)), sunIrradiance: sunIrr.map(v => +v.toFixed(4)), skyIrradiance: Esky.map(v => +v.toFixed(4)), horizonColor: horizon.map(v => +v.toFixed(4)), zenithColor: zenith.map(v => +v.toFixed(4)), source: 'Poly Haven ' + src.split('/').pop().replace(/_\dk\.hdr$/, '') + ' (CC0)' };
fs.writeFileSync(`${outDir}/sky.json`, JSON.stringify(info, null, 2)); console.log(info, { clampS, discMax, ground });
