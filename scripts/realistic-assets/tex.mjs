import fs from 'node:fs';
import sharp from 'sharp';
const [rawDir, outDir] = process.argv.slice(2);
fs.mkdirSync(outDir, { recursive: true });
// layer order used by the terrain splat shader
const LAYERS = [
  ['fairway', 'sparse_grass'], ['rough', 'leafy_grass'], ['fescue', 'withered_grass'], ['forest', 'forest_leaves_02'],
  ['sand', 'dense_sand'], ['pebbles', 'ganges_river_pebbles'], ['mud', 'mud_forest'],
];
const EXTRA = [['bark_oak', 'bark_brown_02'], ['bark_pine', 'pine_bark']];
const srgb2lin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const meta = {};
for (const [name, id] of [...LAYERS, ...EXTRA]) {
  const p = (k) => `${rawDir}/${id}/${id}_${k}_2k.jpg`;
  const size = EXTRA.some(e => e[0] === name) ? 1024 : 2048;
  await sharp(p('diff')).resize(size, size).webp({ quality: 88, effort: 5 }).toFile(`${outDir}/${name}_albedo.webp`);
  const st = await sharp(p('diff')).resize(64, 64).raw().toBuffer();
  let m = [0, 0, 0]; for (let i = 0; i < st.length; i += 3) for (let c = 0; c < 3; c++) m[c] += srgb2lin(st[i + c] / 255); m = m.map(v => +(v / (st.length / 3)).toFixed(4));
  const nor = await sharp(p('nor_gl')).resize(size, size).removeAlpha().raw().toBuffer();
  const arm = await sharp(p('arm')).resize(size, size).removeAlpha().raw().toBuffer();
  const nr = Buffer.alloc(size * size * 3);
  for (let i = 0; i < size * size; i++) { nr[i * 3] = nor[i * 3]; nr[i * 3 + 1] = nor[i * 3 + 1]; nr[i * 3 + 2] = arm[i * 3 + 1]; }
  await sharp(nr, { raw: { width: size, height: size, channels: 3 } }).webp({ nearLossless: true, quality: 55, effort: 5 }).toFile(`${outDir}/${name}_nr.webp`);
  const hs = 1024; const arm2 = await sharp(p('arm')).resize(hs, hs).removeAlpha().raw().toBuffer();
  let disp; try { disp = await sharp(p('disp')).resize(hs, hs).greyscale().normalise().raw().toBuffer(); } catch { disp = Buffer.alloc(hs * hs, 128); }
  const ah = Buffer.alloc(hs * hs * 3); let rsum = 0;
  for (let i = 0; i < hs * hs; i++) { ah[i * 3] = arm2[i * 3]; ah[i * 3 + 1] = disp[i]; ah[i * 3 + 2] = arm2[i * 3 + 1]; rsum += arm2[i * 3 + 1]; }
  await sharp(ah, { raw: { width: hs, height: hs, channels: 3 } }).webp({ quality: 86, effort: 5 }).toFile(`${outDir}/${name}_aoh.webp`);
  meta[name] = { source: id, meanAlbedo: m, meanRoughness: +(rsum / (hs * hs) / 255).toFixed(3) };
  console.log(name, id, meta[name], ['albedo', 'nr', 'aoh'].map(k => (fs.statSync(`${outDir}/${name}_${k}.webp`).size / 1e6).toFixed(2) + 'MB').join(' '));
}
fs.writeFileSync(`${outDir}/textures.json`, JSON.stringify({ layers: LAYERS.map(l => l[0]), meta }, null, 2));
