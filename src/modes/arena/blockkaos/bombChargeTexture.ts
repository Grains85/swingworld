import * as THREE from "three";

// Painted steel corners and a yellow ignition flash, readable even on
// distant crates. One shared texture for every instanced powder charge.
const textures = new Map<boolean, THREE.DataTexture>();
export function bombChargeTexture(primary = false): THREE.DataTexture {
  const powder = textures.get(primary);
  if (powder) return powder;
  const size = 32;
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = Math.abs(x - 15.5), dy = Math.abs(y - 15.5);
      const edge = Math.max(dx, dy);
      let color = x % 6 === 0 ? 0xb41225 : 0xfa2a28;
      if (dy < 5) color = 0xfff0cf;
      if (edge > 14) color = 0x401527;
      else if (dx > 10 && dy > 10) color = 0xffbb55;
      if (dx + dy < 13) color = 0x2a1325;
      if (dx + dy < 10 && (dx < 2 || dy < 2 || Math.abs(dx - dy) < 1.5)) color = 0xffcf21;
      if (dx + dy < 4) color = 0xfff8d2;
      if (primary) {
        color = edge > 13 ? 0x210f29 : edge > 10 ? 0xffc113 : 0xb3082b;
        if (dx + dy < 10) color = 0xffab0a;
        if (dx + dy < 6) color = 0xfffadc;
      }
      pixels.set([color >> 16, (color >> 8) & 255, color & 255, 255], 4 * (y * size + x));
    }
  }
  const texture = new THREE.DataTexture(pixels, size, size);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.userData.shared = true;
  texture.needsUpdate = true;
  textures.set(primary, texture);
  return texture;
}
