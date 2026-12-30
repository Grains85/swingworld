// Orthographic bake of a square metre of clipped turf. Each blade has a
// swept centreline, longitudinal fold and tip height. Resolve overlapping
// leaves in height order, wrapping every sample at both texture seams.
// R,G = encoded horizontal normal. B = linear relative reflectance / 2.
export function bakeNap(size = 2048, count = 245000) {
  const pixels = Buffer.alloc(size * size * 3);
  const height = new Float32Array(size * size);
  let seed = 127817;
  function dice() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  for (let i = 0; i < size * size; ++i) {
    pixels[i * 3] = pixels[i * 3 + 1] = 128;
    pixels[i * 3 + 2] = 36;
  }
  const clamp = f => Math.min(255, Math.max(0, Math.round(f)));
  const wrap = x => (x % size + size) % size;
  for (let leaf = 0; leaf < count; ++leaf) {
    const x = dice() * size, y = dice() * size;
    const growth = dice(), hue = 0.72 + dice() * 0.53;
    const a = dice() * 2 * Math.PI + 0.36 * Math.sin(2 * Math.PI * x / size);
    const dx = Math.cos(a), dy = Math.sin(a) + 0.43;
    const bend = dice() - 0.5;
    const length = (0.004 + 0.012 * growth) * size;
    const radius = (0.00058 + 0.00118 * dice()) * size;
    const steps = Math.ceil(length * 1.65);
    for (let j = 0; j <= steps; ++j) {
      const t = j / steps, w = radius * (1 - 0.58 * t * t);
      const turn = bend * t * t * 0.61;
      const cx = x + length * (dx * t - dy * turn);
      const cy = y + length * (dy * t + dx * turn);
      const altitude = (0.52 + growth * 0.48) * (1.72 * t - 0.72 * t * t);
      for (let k = -Math.ceil(w); k <= Math.ceil(w); ++k) {
        const f = k / Math.ceil(w);
        const u = wrap(Math.floor(cx - dy * w * f));
        const v = wrap(Math.floor(cy + dx * w * f));
        const index = v * size + u;
        const z = altitude * (1 - 0.035 * Math.abs(f));
        if (height[index] >= z) continue;
        height[index] = z;
        const slope = 0.66 - t * 0.59;
        pixels[3 * index] = clamp(128 - 115 * (dx * slope + dy * f * 0.4));
        pixels[3 * index + 1] = clamp(128 - 115 * (dy * slope - dx * f * 0.4));
        pixels[3 * index + 2] = clamp(hue * (51 + 116 * z + 19 * t));
      }
    }
  }
  return pixels;
}

// Uncompressed 24-bit TGA, top-left origin. No image library needed at setup.
export function napTga() {
  const size = 2048;
  const header = Buffer.alloc(18);
  header[2] = 2;
  header.writeUInt16LE(size, 12);
  header.writeUInt16LE(size, 14);
  header[16] = 24;
  header[17] = 32;
  const pixels = bakeNap(size);
  for (let i = 0; i < pixels.length; i += 3) {
    const red = pixels[i];
    pixels[i] = pixels[i + 2];
    pixels[i + 2] = red;
  }
  return Buffer.concat([header, pixels]);
}

// A periodic 2 m plot. Rasterize clipped tufts 20–60 mm across into a
// coverage field. G contains slower changes in density around stolons.
// B stores the shadowed floor, for inspection independently of the turf.
export function swardTga(size = 1024) {
  const scale = size / 2;
  const cover = new Float32Array(size * size);
  const patches = new Float32Array(size * size);
  let seed = 92453;
  function roll() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  function tuft(field, radius, aspect) {
    const x = roll() * size, y = roll() * size;
    const a = roll() * 6.28318530718;
    const c = Math.cos(a) / radius, s = Math.sin(a) / radius;
    const strength = 0.3 + roll() * 0.7;
    for (let j = Math.floor(y - radius); j <= y + radius; ++j) {
      for (let i = Math.floor(x - radius); i <= x + radius; ++i) {
        const u = (i - x) * c - (j - y) * s;
        const v = ((i - x) * s + (j - y) * c) * aspect;
        const r2 = u * u + v * v;
        if (r2 >= 1) continue;
        const idx = ((j + size) % size) * size + (i + size) % size;
        field[idx] += (1 - r2) ** 2 * strength * (1 + 0.35 * v);
      }
    }
  }
  for (let i = 0; i < 18000; ++i) tuft(cover, (0.01 + 0.02 * roll()) * scale, 1 + roll() * 1.8);
  for (let i = 0; i < 330; ++i) tuft(patches, (0.055 + 0.17 * roll()) * scale, 1 + roll());
  const out = Buffer.alloc(18 + size * size * 3);
  out[2] = 2;
  out.writeUInt16LE(size, 12);
  out.writeUInt16LE(size, 14);
  out[16] = 24;
  out[17] = 32;
  function encode(field, offset) {
    const mean = field.reduce((a, b) => a + b, 0) / field.length;
    const sd = Math.sqrt(field.reduce((a, b) => a + (b - mean) ** 2, 0) / field.length);
    for (let i = 0; i < field.length; ++i) {
      out[18 + i * 3 + offset] = Math.round(128 + 116 * Math.tanh((field[i] - mean) / (sd * 2.5)));
    }
  }
  encode(cover, 2);
  encode(patches, 1);
  for (let i = 0; i < cover.length; ++i) out[18 + i * 3] = 255 * Math.exp(-cover[i]);
  return out;
}
