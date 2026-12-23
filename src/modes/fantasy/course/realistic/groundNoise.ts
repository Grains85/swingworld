import * as THREE from "three";

// ============================================================================
// One small tileable RGBA noise texture (four independent fBm fields) shared by
// the terrain splat shader and the 3D grass. Both stages look the noise up at
// the same world positions, so the broken fairway / rough edges drawn per pixel
// and the blades placed per vertex agree exactly - at a fraction of the cost of
// evaluating procedural noise in the shaders.
// ============================================================================

const SIZE = 256;
const CELLS = 16; // lattice cells across the texture -> one cell per 1.0 of the lookup coordinate

let noiseTex: THREE.DataTexture | null = null;

function lattice(seed: number, cells: number): Float32Array {
  const out = new Float32Array(cells * cells);
  let s = seed;
  for (let i = 0; i < out.length; i++) {
    s = (s * 16807) % 2147483647;
    out[i] = s / 2147483647;
  }
  return out;
}

function sample(lat: Float32Array, cells: number, x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const x0 = ((ix % cells) + cells) % cells;
  const y0 = ((iy % cells) + cells) % cells;
  const x1 = (x0 + 1) % cells;
  const y1 = (y0 + 1) % cells;
  const a = lat[y0 * cells + x0];
  const b = lat[y0 * cells + x1];
  const c = lat[y1 * cells + x0];
  const d = lat[y1 * cells + x1];
  return (a + (b - a) * ux) * (1 - uy) + (c + (d - c) * ux) * uy;
}

export function getGroundNoiseTexture(): THREE.DataTexture {
  if (noiseTex) return noiseTex;
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let ch = 0; ch < 4; ch++) {
    const l1 = lattice(1013 + ch * 7919, CELLS);
    const l2 = lattice(2027 + ch * 104729, CELLS * 2);
    const l3 = lattice(3041 + ch * 1299709, CELLS * 4);
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const u = (x / SIZE) * CELLS;
        const v = (y / SIZE) * CELLS;
        const n = sample(l1, CELLS, u, v) * 0.55 + sample(l2, CELLS * 2, u * 2, v * 2) * 0.3 + sample(l3, CELLS * 4, u * 4, v * 4) * 0.15;
        data[(y * SIZE + x) * 4 + ch] = Math.max(0, Math.min(255, Math.round(n * 255)));
      }
    }
  }
  noiseTex = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat, THREE.UnsignedByteType);
  noiseTex.wrapS = THREE.RepeatWrapping;
  noiseTex.wrapT = THREE.RepeatWrapping;
  noiseTex.minFilter = THREE.LinearFilter;
  noiseTex.magFilter = THREE.LinearFilter;
  noiseTex.generateMipmaps = false;
  noiseTex.userData.shared = true;
  noiseTex.needsUpdate = true;
  return noiseTex;
}

/** GLSL: `gTex(p)` returns four fBm fields in 0..1 with a lattice cell of 1.0 in `p`. */
export const GROUND_NOISE_TEX_GLSL = /* glsl */ `
uniform sampler2D tGroundNoise;
vec4 gTex(vec2 p) {
  return texture2D(tGroundNoise, p * 0.0625);
}
`;
