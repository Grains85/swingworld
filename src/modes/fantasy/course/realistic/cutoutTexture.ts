import * as THREE from "three";

// ============================================================================
// A cut-out texture from a drawn canvas that keeps its colour when it is small
// on screen.
//
// A canvas holds no colour where nothing is drawn (transparent black), and the
// smaller mips of a texture average a drawn pixel with those around it: a
// flower head or a leaf a few pixels across went grey-black, and every cut-out
// had a dark rim. Here each transparent pixel takes the colour of the nearest
// drawn one before the texture is made (its alpha stays as drawn), so a mip
// has the drawing's colour however little of it is covered.
// ============================================================================

/** The canvas as a texture (v up, as a CanvasTexture has it), its colour carried out into the transparent parts. */
export function cutoutTextureFromCanvas(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D): THREE.Texture {
  const width = canvas.width;
  const height = canvas.height;
  let src: Uint8ClampedArray | null = null;
  try {
    if (typeof ctx.getImageData === "function") src = ctx.getImageData(0, 0, width, height).data;
  } catch {
    src = null;
  }
  const n = width * height;
  if (!src || src.length !== n * 4) {
    const plain = new THREE.CanvasTexture(canvas);
    plain.colorSpace = THREE.SRGBColorSpace;
    plain.needsUpdate = true;
    return plain;
  }
  const out = new Uint8Array(n * 4);
  const known = new Uint8Array(n);
  const queue = new Int32Array(n);
  let tail = 0;
  // (rows turned over: the texture's v runs up, the canvas's y down)
  for (let y = 0; y < height; y++) {
    const sy = height - 1 - y;
    for (let x = 0; x < width; x++) {
      const s = (sy * width + x) * 4;
      const p = y * width + x;
      const d = p * 4;
      const a = src[s + 3];
      out[d] = src[s];
      out[d + 1] = src[s + 1];
      out[d + 2] = src[s + 2];
      out[d + 3] = a;
      // (a faint edge pixel's colour is not to be trusted: it takes its neighbour's)
      if (a >= 96) {
        known[p] = 1;
        queue[tail++] = p;
      }
    }
  }
  // outwards from the drawing, a pixel at a time: each takes the colour of the drawn pixel nearest it
  let head = 0;
  const spread = (from: number, to: number): void => {
    if (known[to]) return;
    known[to] = 1;
    const s = from * 4;
    const d = to * 4;
    out[d] = out[s];
    out[d + 1] = out[s + 1];
    out[d + 2] = out[s + 2];
    queue[tail++] = to;
  };
  while (head < tail) {
    const p = queue[head++];
    const x = p % width;
    const y = (p - x) / width;
    if (x > 0) spread(p, p - 1);
    if (x < width - 1) spread(p, p + 1);
    if (y > 0) spread(p, p - width);
    if (y < height - 1) spread(p, p + width);
  }
  const tex = new THREE.DataTexture(out, width, height, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}
