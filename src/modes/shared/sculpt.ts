// Figures modelled as clay: a shape is written down as a distance (negative inside), melted together out of simple
// ones, and turned into one smooth skin here. Colour, dirt and the shade in every fold are baked into the skin.
import * as THREE from "three";

export type Field = (x: number, y: number, z: number) => number;
/** Colour of one spot on the skin: r, g, b, and how much of the garment's own colour comes on top (0..1). */
export type Paint = (x: number, y: number, z: number, out: Float32Array, normal: readonly [number, number, number]) => void;

export const smin = (a: number, b: number, k: number): number => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
export const smax = (a: number, b: number, k: number): number => -smin(-a, -b, k);

export const ball = (x: number, y: number, z: number, r: number): number => Math.sqrt(x * x + y * y + z * z) - r;
export const egg = (x: number, y: number, z: number, rx: number, ry: number, rz: number): number => {
  const a = Math.sqrt((x / rx) ** 2 + (y / ry) ** 2 + (z / rz) ** 2);
  const b = Math.sqrt((x / (rx * rx)) ** 2 + (y / (ry * ry)) ** 2 + (z / (rz * rz)) ** 2);
  return b < 1e-6 ? -Math.min(rx, ry, rz) : (a * (a - 1)) / b;
};
/** A limb from a to b, as thick as r1 at one end and r2 at the other. */
export const limb = (x: number, y: number, z: number, a: readonly number[], b: readonly number[], r1: number, r2: number): number => {
  const bx = b[0] - a[0];
  const by = b[1] - a[1];
  const bz = b[2] - a[2];
  const px = x - a[0];
  const py = y - a[1];
  const pz = z - a[2];
  const t = Math.min(1, Math.max(0, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz)));
  return Math.sqrt((px - bx * t) ** 2 + (py - by * t) ** 2 + (pz - bz * t) ** 2) - (r1 + (r2 - r1) * t);
};

const hash = (x: number, y: number, z: number): number => {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 2147483647)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};
const ease = (t: number): number => t * t * (3 - 2 * t);
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const row = (x: number, y: number, z: number, u: number): number => mix(hash(x, y, z), hash(x + 1, y, z), u);
/** Soft noise, 0..1. */
export const noise = (x: number, y: number, z: number): number => {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const u = ease(x - ix);
  const v = ease(y - iy);
  const w = ease(z - iz);
  return mix(mix(row(ix, iy, iz, u), row(ix, iy + 1, iz, u), v), mix(row(ix, iy, iz + 1, u), row(ix, iy + 1, iz + 1, u), v), w);
};

export type Sculpture = { position: Float32Array; normal: Float32Array; index: Uint32Array; colour: Float32Array };

/** Lays a skin over the shape inside the box from `lo` to `hi`, in cells of `h` metres. */
export function sculpt(lo: readonly [number, number, number], hi: readonly [number, number, number], h: number, field: Field, paint: Paint): Sculpture {
  const n = [0, 1, 2].map((i) => Math.ceil((hi[i] - lo[i]) / h / 4) * 4 + 1);
  const [nx, ny, nz] = n;
  const v = new Float32Array(nx * ny * nz).fill(1);
  const at = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  // far from the skin one look in the middle of every block of cells is enough
  for (let k = 0; k < nz; k += 4) for (let j = 0; j < ny; j += 4) for (let i = 0; i < nx; i += 4) {
    const d = field(lo[0] + (i + 1.5) * h, lo[1] + (j + 1.5) * h, lo[2] + (k + 1.5) * h);
    const near = Math.abs(d) < h * 5;
    for (let c = k; c < Math.min(k + 4, nz); c++) for (let b = j; b < Math.min(j + 4, ny); b++) for (let a = i; a < Math.min(i + 4, nx); a++) {
      v[at(a, b, c)] = near ? field(lo[0] + a * h, lo[1] + b * h, lo[2] + c * h) : d;
    }
  }
  const pos: number[] = [];
  const cell = new Int32Array(nx * ny * nz).fill(-1);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let sx = 0, sy = 0, sz = 0, hits = 0;
    let inside = 0;
    for (let c = 0; c < 8; c++) if (v[at(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))] < 0) inside++;
    if (inside === 0 || inside === 8) continue;
    for (let c = 0; c < 8; c++) for (let axis = 0; axis < 3; axis++) {
      if (c & (1 << axis)) continue;
      const p = [c & 1, (c >> 1) & 1, c >> 2];
      const a = v[at(i + p[0], j + p[1], k + p[2])];
      const q = [...p];
      q[axis] = 1;
      const b = v[at(i + q[0], j + q[1], k + q[2])];
      if (a < 0 === b < 0) continue;
      const t = a / (a - b);
      p[axis] = t;
      sx += p[0];
      sy += p[1];
      sz += p[2];
      hits++;
    }
    cell[at(i, j, k)] = pos.length / 3;
    pos.push(lo[0] + (i + sx / hits) * h, lo[1] + (j + sy / hits) * h, lo[2] + (k + sz / hits) * h);
  }
  const index: number[] = [];
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) index.push(a, c, b, a, d, c);
    else index.push(a, b, c, a, c, d);
  };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const here = v[at(i, j, k)] < 0;
    if (here !== v[at(i + 1, j, k)] < 0) quad(cell[at(i, j - 1, k - 1)], cell[at(i, j, k - 1)], cell[at(i, j, k)], cell[at(i, j - 1, k)], !here);
    if (here !== v[at(i, j + 1, k)] < 0) quad(cell[at(i - 1, j, k - 1)], cell[at(i - 1, j, k)], cell[at(i, j, k)], cell[at(i, j, k - 1)], !here);
    if (here !== v[at(i, j, k + 1)] < 0) quad(cell[at(i - 1, j - 1, k)], cell[at(i, j - 1, k)], cell[at(i, j, k)], cell[at(i - 1, j, k)], !here);
  }
  const count = pos.length / 3;
  const position = new Float32Array(pos);
  const normal = new Float32Array(count * 3);
  const colour = new Float32Array(count * 4);
  const spot = new Float32Array(4);
  const e = h * 0.7;
  for (let i = 0; i < count; i++) {
    let x = position[i * 3];
    let y = position[i * 3 + 1];
    let z = position[i * 3 + 2];
    let gx = field(x + e, y, z) - field(x - e, y, z);
    let gy = field(x, y + e, z) - field(x, y - e, z);
    let gz = field(x, y, z + e) - field(x, y, z - e);
    const l = Math.hypot(gx, gy, gz) || 1;
    gx /= l;
    gy /= l;
    gz /= l;
    // on to the skin itself (but never further than to the next cell)
    const d = Math.max(-h * 0.5, Math.min(h * 0.5, field(x, y, z)));
    x -= gx * d;
    y -= gy * d;
    z -= gz * d;
    position.set([x, y, z], i * 3);
    normal.set([gx, gy, gz], i * 3);
    // the shade where things lie close: how far out is it free, a little way off and a longer way?
    const free = (r: number) => Math.min(1, Math.max(0, field(x + gx * r, y + gy * r, z + gz * r) / r));
    const shade = 0.3 + 0.7 * (free(0.045) * 0.4 + free(0.14) * 0.6);
    paint(x, y, z, spot, [gx, gy, gz]);
    colour.set([spot[0] * shade, spot[1] * shade, spot[2] * shade, spot[3] * shade], i * 4);
  }
  return { position, normal, index: new Uint32Array(index), colour };
}

let clay: THREE.MeshStandardMaterial | null = null;
/** One matt skin for all sculptures, with a breath of light along the edges. */
function clayMaterial(): THREE.MeshStandardMaterial {
  if (clay) return clay;
  clay = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78 });
  clay.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <emissivemap_fragment>",
      "#include <emissivemap_fragment>\n  float edge = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 3.0);\n  totalEmissiveRadiance += edge * (diffuseColor.rgb + vec3(0.02, 0.03, 0.03)) * 0.4;",
    );
  };
  return clay;
}

/** A copy of the sculpture in a garment of this colour. */
export function castSculpture(s: Sculpture, garment: number): THREE.Mesh {
  const c = new THREE.Color(garment);
  const n = s.position.length / 3;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const m = s.colour[i * 4 + 3];
    col[i * 3] = s.colour[i * 4] + m * c.r;
    col[i * 3 + 1] = s.colour[i * 4 + 1] + m * c.g;
    col[i * 3 + 2] = s.colour[i * 4 + 2] + m * c.b;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(s.position.slice(), 3));
  g.setAttribute("normal", new THREE.BufferAttribute(s.normal.slice(), 3));
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.setIndex(new THREE.BufferAttribute(s.index.slice(), 1));
  const mesh = new THREE.Mesh(g, clayMaterial());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}
