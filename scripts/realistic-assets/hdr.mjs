import fs from 'node:fs';
export function readHdr(file) {
  const buf = fs.readFileSync(file); let pos = 0; let header = '';
  for (;;) { let line = ''; while (buf[pos] !== 10) line += String.fromCharCode(buf[pos++]); pos++; header += line + '\n'; if (line === '') break; }
  let line = ''; while (buf[pos] !== 10) line += String.fromCharCode(buf[pos++]); pos++;
  const m = /-Y (\d+) \+X (\d+)/.exec(line); const H = +m[1], W = +m[2];
  const out = new Float32Array(W * H * 3); const scan = new Uint8Array(W * 4);
  for (let y = 0; y < H; y++) {
    if (buf[pos] === 2 && buf[pos + 1] === 2 && ((buf[pos + 2] << 8) | buf[pos + 3]) === W) {
      pos += 4;
      for (let c = 0; c < 4; c++) { let x = 0; while (x < W) { let n = buf[pos++]; if (n > 128) { n -= 128; const v = buf[pos++]; for (let i = 0; i < n; i++) scan[(x++) * 4 + c] = v; } else { for (let i = 0; i < n; i++) scan[(x++) * 4 + c] = buf[pos++]; } } }
    } else { for (let i = 0; i < W * 4; i++) scan[i] = buf[pos++]; }
    for (let x = 0; x < W; x++) { const e = scan[x * 4 + 3]; const f = e ? Math.pow(2, e - 136) : 0; const o = (y * W + x) * 3; out[o] = scan[x * 4] * f; out[o + 1] = scan[x * 4 + 1] * f; out[o + 2] = scan[x * 4 + 2] * f; }
  }
  return { W, H, data: out };
}
export function writeHdr(file, W, H, data) {
  const head = Buffer.from(`#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${H} +X ${W}\n`, 'ascii');
  const chunks = [head]; const scan = new Uint8Array(W * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) { const o = (y * W + x) * 3; const r = data[o], g = data[o + 1], b = data[o + 2]; const mx = Math.max(r, g, b);
      if (mx < 1e-32) { scan[x * 4] = scan[x * 4 + 1] = scan[x * 4 + 2] = scan[x * 4 + 3] = 0; } else { let e = Math.ceil(Math.log2(mx)); if (mx / Math.pow(2, e) >= 255.5 / 256) e++; const f = 256 / Math.pow(2, e); scan[x * 4] = Math.min(255, Math.round(r * f - 0.5 + 0.5)); scan[x * 4 + 1] = Math.min(255, Math.round(g * f)); scan[x * 4 + 2] = Math.min(255, Math.round(b * f)); scan[x * 4 + 3] = e + 128; } }
    const line = [2, 2, W >> 8, W & 255];
    for (let c = 0; c < 4; c++) { let x = 0; while (x < W) {
        let run = 1; while (x + run < W && run < 127 && scan[(x + run) * 4 + c] === scan[x * 4 + c]) run++;
        if (run >= 3) { line.push(128 + run, scan[x * 4 + c]); x += run; }
        else { let n = 0; const start = x; while (x < W && n < 128) { let r2 = 1; while (x + r2 < W && r2 < 3 && scan[(x + r2) * 4 + c] === scan[x * 4 + c]) r2++; if (r2 >= 3) break; x++; n++; } line.push(n); for (let i = 0; i < n; i++) line.push(scan[(start + i) * 4 + c]); }
      } }
    chunks.push(Buffer.from(line));
  }
  fs.writeFileSync(file, Buffer.concat(chunks));
}
