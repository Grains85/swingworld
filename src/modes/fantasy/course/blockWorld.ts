// The Block World: the picture side of the two block courses (the numbers come from
// blockField.ts). Everything here is made of boxes: the columns of the landscape, lava, trees,
// villages, cave roofs, islands in the sky, a beacon behind every green — and the mobs.
import * as THREE from "three";
import { BLOCK_CELL, BlockType, blockFbm, blockHash, type BlockField } from "./blockField";
import type { CourseField } from "./courseTerrain";

type RGB = readonly [number, number, number];

const C_DIRT: RGB = [0.45, 0.31, 0.19];
const C_DIRT_TOP: RGB = [0.4, 0.37, 0.2];
const C_STONE: RGB = [0.5, 0.5, 0.52];
const C_COBBLE: RGB = [0.42, 0.42, 0.44];
const C_PLANK: RGB = [0.72, 0.55, 0.32];
const C_LOG: RGB = [0.36, 0.25, 0.13];
const C_DARK_LOG: RGB = [0.24, 0.16, 0.09];
const C_LEAF: RGB = [0.25, 0.5, 0.17];
const C_SNOW: RGB = [0.95, 0.97, 1.0];
const C_GLOW: RGB = [1.0, 0.86, 0.45];
const TERRA_BANDS: RGB[] = [
  [0.74, 0.43, 0.2],
  [0.62, 0.27, 0.18],
  [0.84, 0.72, 0.64],
  [0.8, 0.6, 0.24],
  [0.47, 0.3, 0.22],
  [0.69, 0.36, 0.2],
  [0.58, 0.46, 0.42],
];

function terraBand(y: number): RGB {
  const band = Math.floor(y / 2);
  return TERRA_BANDS[Math.floor(blockHash(band, 7, 31) * TERRA_BANDS.length) % TERRA_BANDS.length];
}

function shade(c: RGB, k: number): RGB {
  return [c[0] * k, c[1] * k, c[2] * k];
}

/** A growing buffer of quads with a colour per face and block-sized texture coordinates. */
class Buf {
  pos: number[] = [];
  nor: number[] = [];
  col: number[] = [];
  uv: number[] = [];
  idx: number[] = [];

  get empty(): boolean {
    return this.idx.length === 0;
  }

  private quad(
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number,
    dx: number, dy: number, dz: number,
    nx: number, ny: number, nz: number,
    c: RGB,
    u0: number, v0: number, u1: number, v1: number, u2: number, v2: number, u3: number, v3: number,
  ): void {
    const i = this.pos.length / 3;
    this.pos.push(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz);
    this.nor.push(nx, ny, nz, nx, ny, nz, nx, ny, nz, nx, ny, nz);
    // colours in this file are written as they should look on screen; the renderer wants them linear
    const r = Math.pow(c[0], 2.2);
    const g = Math.pow(c[1], 2.2);
    const b = Math.pow(c[2], 2.2);
    this.col.push(r, g, b, r, g, b, r, g, b, r, g, b);
    this.uv.push(u0, v0, u1, v1, u2, v2, u3, v3);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }

  top(x0: number, z0: number, x1: number, z1: number, y: number, c: RGB): void {
    const s = 0.25;
    this.quad(x0, y, z0, x0, y, z1, x1, y, z1, x1, y, z0, 0, 1, 0, c, x0 * s, z0 * s, x0 * s, z1 * s, x1 * s, z1 * s, x1 * s, z0 * s);
  }

  bottom(x0: number, z0: number, x1: number, z1: number, y: number, c: RGB): void {
    const s = 0.25;
    this.quad(x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z1, 0, -1, 0, c, x0 * s, z0 * s, x1 * s, z0 * s, x1 * s, z1 * s, x0 * s, z1 * s);
  }

  /** Wall in the plane x = const, facing +x (dir 1) or -x (dir -1). */
  sideX(x: number, z0: number, z1: number, yb: number, yt: number, dir: number, c: RGB): void {
    const s = 0.25;
    if (dir > 0) this.quad(x, yb, z1, x, yb, z0, x, yt, z0, x, yt, z1, 1, 0, 0, c, z1 * s, yb * s, z0 * s, yb * s, z0 * s, yt * s, z1 * s, yt * s);
    else this.quad(x, yb, z0, x, yb, z1, x, yt, z1, x, yt, z0, -1, 0, 0, c, z0 * s, yb * s, z1 * s, yb * s, z1 * s, yt * s, z0 * s, yt * s);
  }

  /** Wall in the plane z = const, facing +z (dir 1) or -z (dir -1). */
  sideZ(z: number, x0: number, x1: number, yb: number, yt: number, dir: number, c: RGB): void {
    const s = 0.25;
    if (dir > 0) this.quad(x0, yb, z, x1, yb, z, x1, yt, z, x0, yt, z, 0, 0, 1, c, x0 * s, yb * s, x1 * s, yb * s, x1 * s, yt * s, x0 * s, yt * s);
    else this.quad(x1, yb, z, x0, yb, z, x0, yt, z, x1, yt, z, 0, 0, -1, c, x1 * s, yb * s, x0 * s, yb * s, x0 * s, yt * s, x1 * s, yt * s);
  }

  /** A box given by its centre on the ground plane, its base height and its size. */
  box(cx: number, y0: number, cz: number, w: number, h: number, d: number, c: RGB, topC: RGB = c, withBottom = false): void {
    const x0 = cx - w / 2;
    const x1 = cx + w / 2;
    const z0 = cz - d / 2;
    const z1 = cz + d / 2;
    const y1 = y0 + h;
    this.top(x0, z0, x1, z1, y1, topC);
    this.sideX(x1, z0, z1, y0, y1, 1, c);
    this.sideX(x0, z0, z1, y0, y1, -1, shade(c, 0.86));
    this.sideZ(z1, x0, x1, y0, y1, 1, shade(c, 0.93));
    this.sideZ(z0, x0, x1, y0, y1, -1, shade(c, 0.8));
    if (withBottom) this.bottom(x0, z0, x1, z1, y0, shade(c, 0.6));
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx);
    return g;
  }
}

function pixelTexture(paint: (ctx: CanvasRenderingContext2D, size: number) => void): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  paint(ctx, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Four by four blocks of 16 pixels: grain inside each block and a darker seam between blocks. */
function createBlockTexture(): THREE.CanvasTexture | null {
  return pixelTexture((ctx, size) => {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const bx = x >> 4;
        const by = y >> 4;
        let v = 0.86 + blockHash(bx, by, 5) * 0.08 + (blockHash(x >> 1, y >> 1, 9) - 0.5) * 0.14;
        if ((x & 15) === 0 || (y & 15) === 0) v *= 0.84;
        const k = Math.round(Math.min(1, v) * 255);
        ctx.fillStyle = `rgb(${k},${k},${k})`;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  });
}

function createLavaTexture(): THREE.CanvasTexture | null {
  return pixelTexture((ctx, size) => {
    for (let y = 0; y < size; y += 2) {
      for (let x = 0; x < size; x += 2) {
        const n = blockFbm(x / 11, y / 11, 3) + (blockHash(x, y, 4) - 0.5) * 0.2;
        const r = 255;
        const g = Math.round(70 + Math.min(1, Math.max(0, (n - 0.25) * 1.9)) * 165);
        const b = n > 0.68 ? 90 : 12;
        ctx.fillStyle = `rgb(${r},${g},${b})`;
        ctx.fillRect(x, y, 2, 2);
      }
    }
  });
}

function topColor(type: BlockType, y: number, r: number): RGB {
  const k = 0.92 + r * 0.16;
  switch (type) {
    case BlockType.Stone: return shade(C_STONE, k);
    case BlockType.Snow: return shade(C_SNOW, 0.96 + r * 0.04);
    case BlockType.Sand: return shade([0.86, 0.8, 0.56], k);
    case BlockType.Basalt: return shade([0.24, 0.23, 0.27], k);
    case BlockType.EmberRock: return shade([0.45, 0.17, 0.15], k);
    case BlockType.Terracotta: return shade(terraBand(y - 0.01), k);
    case BlockType.Farmland: return shade([0.33, 0.21, 0.12], k);
    case BlockType.Wheat: return shade([0.84, 0.7, 0.24], k);
    case BlockType.Path: return shade([0.63, 0.54, 0.34], k);
    case BlockType.RedSand: return shade([0.76, 0.44, 0.2], k);
    case BlockType.Jungle: return shade([0.24, 0.55, 0.16], k);
    default: return shade([0.36, 0.6, 0.2], k);
  }
}

/** Colours of a wall from yTop down to yBot, cut where the material changes. */
function wall(type: BlockType, yTop: number, yBot: number, emit: (y0: number, y1: number, c: RGB) => void): void {
  if (type === BlockType.Terracotta) {
    let y1 = yTop;
    while (y1 > yBot + 0.001) {
      const y0 = Math.max(yBot, Math.ceil(y1 / 2 - 1) * 2);
      emit(y0, y1, terraBand(y1 - 0.01));
      y1 = y0;
    }
    return;
  }
  if (type === BlockType.Basalt || type === BlockType.EmberRock) {
    emit(yBot, yTop, type === BlockType.Basalt ? [0.21, 0.2, 0.24] : [0.4, 0.15, 0.13]);
    return;
  }
  if (type === BlockType.Stone) {
    emit(yBot, yTop, C_STONE);
    return;
  }
  const cap: RGB =
    type === BlockType.Snow ? C_SNOW
    : type === BlockType.Sand ? [0.82, 0.76, 0.52]
    : type === BlockType.RedSand ? [0.7, 0.4, 0.18]
    : C_DIRT_TOP;
  const y1 = Math.max(yBot, yTop - 1);
  emit(y1, yTop, cap);
  if (y1 <= yBot) return;
  const y2 = Math.max(yBot, yTop - 4);
  emit(y2, y1, type === BlockType.Sand || type === BlockType.RedSand ? cap : type === BlockType.Snow ? C_STONE : C_DIRT);
  if (y2 > yBot) emit(yBot, y2, C_STONE);
}

type TreeKind = "oak" | "birch" | "spruce" | "snow-spruce" | "jungle" | "acacia" | "cactus" | "dead" | "mushroom";

function addTree(b: Buf, kind: TreeKind, x: number, y: number, z: number, r: number): void {
  const u = 1.5;
  if (kind === "cactus") {
    const hgt = (2 + Math.floor(r * 3)) * u;
    b.box(x, y, z, u * 0.8, hgt, u * 0.8, [0.2, 0.5, 0.18]);
    if (r > 0.5) b.box(x + u * 0.8, y + hgt * 0.45, z, u * 0.8, u * 1.2, u * 0.6, [0.2, 0.5, 0.18]);
    return;
  }
  if (kind === "dead") {
    const hgt = (3 + Math.floor(r * 3)) * u;
    b.box(x, y, z, u * 0.8, hgt, u * 0.8, [0.12, 0.1, 0.09]);
    b.box(x + u * 0.9, y + hgt * 0.6, z, u * 1.2, u * 0.5, u * 0.5, [0.12, 0.1, 0.09]);
    return;
  }
  if (kind === "mushroom") {
    const red = r > 0.45;
    const hgt = (4 + Math.floor(r * 4)) * u;
    b.box(x, y, z, u, hgt, u, [0.88, 0.86, 0.8]);
    const cap: RGB = red ? [0.78, 0.13, 0.12] : [0.56, 0.4, 0.28];
    b.box(x, y + hgt, z, u * 5, u * 1.6, u * 5, cap, cap, true);
    if (red) {
      for (const [ox, oz] of [[-1.4, -1.2], [1.3, 0.6], [-0.4, 1.5], [0.9, -1.5]]) {
        b.box(x + ox * u, y + hgt + u * 1.6, z + oz * u, u * 0.8, 0.08, u * 0.8, [0.96, 0.96, 0.92]);
      }
    }
    return;
  }
  if (kind === "spruce" || kind === "snow-spruce") {
    // a spruce of a forest: 17 to 28 m (it was 11 to 16: a wood of blocks is a tall wood too)
    const hgt = (10 + Math.floor(r * 8)) * u;
    const leaf: RGB = [0.12, 0.29, 0.16];
    const cap: RGB = kind === "snow-spruce" ? C_SNOW : leaf;
    b.box(x, y, z, u * 1.1, hgt, u * 1.1, C_DARK_LOG);
    b.box(x, y + hgt * 0.24, z, u * 6.4, u, u * 6.4, leaf, cap, true);
    b.box(x, y + hgt * 0.42, z, u * 5.2, u, u * 5.2, leaf, cap, true);
    b.box(x, y + hgt * 0.6, z, u * 4, u, u * 4, leaf, cap, true);
    b.box(x, y + hgt * 0.78, z, u * 2.8, u, u * 2.8, leaf, cap, true);
    b.box(x, y + hgt, z, u * 1.4, u * 1.4, u * 1.4, leaf, cap);
    return;
  }
  if (kind === "jungle") {
    // a jungle giant: 32 to 44 m (it was 20 to 31)
    const hgt = (19 + Math.floor(r * 9)) * u;
    const leaf: RGB = [0.16, 0.44, 0.12];
    b.box(x, y, z, u * 2.4, hgt, u * 2.4, [0.34, 0.26, 0.12]);
    b.box(x, y + hgt - u, z, u * 11, u * 2.4, u * 11, leaf, shade(leaf, 1.12), true);
    b.box(x, y + hgt + u * 1.4, z, u * 7, u * 1.6, u * 7, leaf, shade(leaf, 1.15));
    b.box(x + u * 3.4, y + hgt * 0.55, z - u, u * 4.4, u * 1.6, u * 4.4, leaf, shade(leaf, 1.1), true);
    return;
  }
  if (kind === "acacia") {
    const hgt = (4 + Math.floor(r * 2)) * u;
    b.box(x, y, z, u * 0.9, hgt, u * 0.9, [0.4, 0.36, 0.32]);
    b.box(x + u * 0.6, y + hgt, z, u * 6, u, u * 6, [0.42, 0.52, 0.16], [0.47, 0.56, 0.18], true);
    return;
  }
  const birch = kind === "birch";
  // an oak or a birch: 13 to 18 m (it was 10 to 13)
  const hgt = (6 + Math.floor(r * 4)) * u;
  const leaf: RGB = birch ? [0.42, 0.62, 0.26] : shade(C_LEAF, 1.06 + r * 0.22);
  b.box(x, y, z, u * 0.9, hgt, u * 0.9, birch ? [0.86, 0.86, 0.8] : [0.49, 0.36, 0.21]);
  b.box(x, y + hgt - u, z, u * 6, u * 2.4, u * 6, leaf, shade(leaf, 1.12), true);
  b.box(x, y + hgt + u * 1.4, z, u * 3.6, u * 1.6, u * 3.6, leaf, shade(leaf, 1.15));
  // Vary the crown silhouette without another draw call or a wider footprint.
  const side = r < 0.5 ? -1 : 1;
  b.box(x + side * u * 1.8, y + hgt - 1.7 * u, z + u, 2.4 * u, u, 2.8 * u, shade(leaf, 0.94));
  b.box(x - side * u, y + hgt + 2.85 * u, z - u * 0.5, 1.6 * u, u * (0.5 + r), 2.4 * u, shade(leaf, 1.14));
}

/** A village house in its own coordinates (door towards +z), 1 unit = 1 m. */
function addHouse(b: Buf, glow: Buf, w: number, d: number, r: number): void {
  const wallH = 3.4;
  const planks: RGB = r > 0.6 ? [0.62, 0.46, 0.27] : r > 0.3 ? C_PLANK : [0.8, 0.76, 0.66];
  b.box(0, -4, 0, w + 0.6, 4.4, d + 0.6, C_COBBLE);
  b.box(0, 0.4, 0, w, wallH, d, planks);
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    b.box(sx * (w / 2 - 0.1), 0.4, sz * (d / 2 - 0.1), 0.7, wallH + 0.2, 0.7, C_LOG);
  }
  const roof: RGB = r > 0.5 ? [0.5, 0.26, 0.18] : [0.33, 0.24, 0.16];
  const steps = Math.ceil(w / 2 / 0.9);
  for (let i = 0; i < steps; i++) {
    const ww = w + 1.4 - i * 1.8;
    if (ww <= 0.4) break;
    b.box(0, 0.4 + wallH + i * 0.8, 0, ww, 0.8, d + 1.2, roof, shade(roof, 1.1));
  }
  b.box(0, 0.4, d / 2 + 0.06, 1.1, 2.1, 0.14, C_DARK_LOG);
  for (const sx of [-1, 1]) {
    glow.box(sx * (w / 2 - 1.5), 1.6, d / 2 + 0.05, 0.95, 0.95, 0.12, C_GLOW);
    glow.box(sx * (w / 2 + 0.05), 1.6, 0, 0.12, 0.95, 0.95, C_GLOW);
  }
  // chimney
  b.box(w / 2 - 1.2, 0.4 + wallH, -d / 2 + 1.2, 0.9, 2.6, 0.9, C_COBBLE);
}

function addChurch(b: Buf, glow: Buf): void {
  b.box(0, -4, 0, 6, 4.4, 6, C_COBBLE);
  b.box(0, 0.4, 0, 5.4, 15, 5.4, C_COBBLE);
  b.box(0, 15.4, 0, 6.6, 0.8, 6.6, C_PLANK);
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.box(sx * 2.6, 16.2, sz * 2.6, 0.6, 2.6, 0.6, C_LOG);
  for (let i = 0; i < 4; i++) b.box(0, 18.8 + i * 0.9, 0, 6.8 - i * 1.7, 0.9, 6.8 - i * 1.7, [0.33, 0.24, 0.16]);
  glow.box(0, 16.6, 0, 1.2, 1.2, 1.2, [1, 0.8, 0.3]);
  b.box(0, 0.4, 2.76, 1.3, 2.4, 0.14, C_DARK_LOG);
  for (const y of [5, 9.5]) glow.box(0, y, 2.75, 1, 1.6, 0.12, C_GLOW);
}

function addWell(b: Buf, water: Buf): void {
  b.box(0, -3, 0, 3.4, 4, 3.4, C_COBBLE);
  water.box(0, 0.5, 0, 2.2, 0.56, 2.2, [0.25, 0.46, 0.9]);
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.box(sx * 1.4, 1, sz * 1.4, 0.35, 2.6, 0.35, C_LOG);
  b.box(0, 3.6, 0, 3.8, 0.5, 3.8, C_COBBLE);
}

function addLamp(b: Buf, glow: Buf, x: number, y: number, z: number): void {
  b.box(x, y, z, 0.35, 3.2, 0.35, C_DARK_LOG);
  glow.box(x, y + 3.2, z, 0.75, 0.75, 0.75, C_GLOW);
}

/** A stack of shrinking slabs that reads as an island hanging in the air. */
function addIsland(b: Buf, x: number, y: number, z: number, r: number, seed: number, mesa = false): void {
  const e = 0.75 + blockHash(seed, 1, 3) * 0.5;
  const grass: RGB = mesa ? [0.76, 0.44, 0.2] : [0.36, 0.6, 0.2];
  b.box(x, y - 2, z, r * 2, 2, r * 2 * e, mesa ? terraBand(y) : C_DIRT_TOP, grass, true);
  let rr = r * 0.82;
  let yy = y - 2;
  for (let k = 0; k < 5 && rr > 1; k++) {
    const th = 2 + blockHash(seed, k, 4) * 3.5;
    const ox = (blockHash(seed, k, 5) - 0.5) * r * 0.25;
    const oz = (blockHash(seed, k, 6) - 0.5) * r * 0.25;
    yy -= th;
    b.box(x + ox, yy, z + oz, rr * 2, th, rr * 2 * e, mesa ? terraBand(yy + 1) : k === 0 ? C_DIRT : C_STONE, C_STONE, true);
    rr *= 0.62 + blockHash(seed, k, 7) * 0.14;
  }
}

type MobKind = "pig" | "sheep" | "cow" | "chicken" | "sparkler" | "townsman" | "mule" | "golem";

type Mob = { group: THREE.Group; legs: THREE.Object3D[]; kind: MobKind; hx: number; hz: number; rad: number; speed: number; phase: number };

class MobFactory {
  private geos = new Map<string, THREE.BoxGeometry>();
  private mats = new Map<number, THREE.MeshLambertMaterial>();

  private part(parent: THREE.Object3D, w: number, h: number, d: number, color: number, x: number, y: number, z: number, hinge = false): THREE.Mesh {
    const key = `${w}|${h}|${d}|${hinge ? 1 : 0}`;
    let geo = this.geos.get(key);
    if (!geo) {
      geo = new THREE.BoxGeometry(w, h, d);
      if (hinge) geo.translate(0, -h / 2, 0);
      this.geos.set(key, geo);
    }
    let mat = this.mats.get(color);
    if (!mat) {
      mat = new THREE.MeshLambertMaterial({ color });
      this.mats.set(color, mat);
    }
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    parent.add(m);
    return m;
  }

  private quadruped(g: THREE.Group, legs: THREE.Object3D[], body: [number, number, number], legH: number, legW: number, color: number, legColor = color): void {
    const [bw, bh, bl] = body;
    this.part(g, bw, bh, bl, color, 0, legH + bh / 2, 0);
    for (const [sx, sz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
      legs.push(this.part(g, legW, legH, legW, legColor, sx * (bw / 2 - legW / 2), legH, sz * (bl / 2 - legW / 2), true));
    }
  }

  make(kind: MobKind, r: number): { group: THREE.Group; legs: THREE.Object3D[] } {
    const g = new THREE.Group();
    const legs: THREE.Object3D[] = [];
    const eye = 0x111827;
    if (kind === "pig") {
      this.quadruped(g, legs, [0.9, 0.9, 1.4], 0.4, 0.3, 0xf2a3b0);
      this.part(g, 0.8, 0.8, 0.8, 0xf2a3b0, 0, 1.0, 1.0);
      this.part(g, 0.4, 0.3, 0.12, 0xe58fa0, 0, 0.9, 1.45);
      this.part(g, 0.12, 0.12, 0.05, eye, -0.25, 1.1, 1.41);
      this.part(g, 0.12, 0.12, 0.05, eye, 0.25, 1.1, 1.41);
    } else if (kind === "sheep") {
      const wool = r > 0.8 ? 0x9ca3af : r > 0.65 ? 0x6b4a2b : 0xf4f4f0;
      this.quadruped(g, legs, [1.0, 1.0, 1.5], 0.55, 0.28, wool, 0xd9c7a8);
      this.part(g, 0.6, 0.6, 0.7, 0xd9c7a8, 0, 1.25, 1.0);
      this.part(g, 0.1, 0.1, 0.05, eye, -0.2, 1.35, 1.36);
      this.part(g, 0.1, 0.1, 0.05, eye, 0.2, 1.35, 1.36);
    } else if (kind === "cow") {
      this.quadruped(g, legs, [1.0, 1.1, 1.7], 0.6, 0.32, 0x4a3324);
      this.part(g, 0.7, 0.5, 0.06, 0xf4f4f0, 0.3, 1.3, 0.86);
      this.part(g, 1.02, 0.5, 0.6, 0xf4f4f0, 0, 1.25, -0.2);
      this.part(g, 0.8, 0.8, 0.7, 0x4a3324, 0, 1.35, 1.15);
      this.part(g, 0.5, 0.3, 0.1, 0xf4f4f0, 0, 1.15, 1.52);
      this.part(g, 0.12, 0.25, 0.12, 0xe5e5e5, -0.45, 1.8, 1.1);
      this.part(g, 0.12, 0.25, 0.12, 0xe5e5e5, 0.45, 1.8, 1.1);
      this.part(g, 0.1, 0.1, 0.05, eye, -0.25, 1.5, 1.51);
      this.part(g, 0.1, 0.1, 0.05, eye, 0.25, 1.5, 1.51);
    } else if (kind === "chicken") {
      this.part(g, 0.55, 0.5, 0.7, 0xf8f8f4, 0, 0.6, 0);
      this.part(g, 0.35, 0.5, 0.3, 0xf8f8f4, 0, 0.95, 0.4);
      this.part(g, 0.3, 0.12, 0.2, 0xf2b01e, 0, 0.92, 0.62);
      this.part(g, 0.14, 0.18, 0.1, 0xd92626, 0, 0.78, 0.58);
      legs.push(this.part(g, 0.1, 0.35, 0.1, 0xf2b01e, -0.15, 0.35, 0, true));
      legs.push(this.part(g, 0.1, 0.35, 0.1, 0xf2b01e, 0.15, 0.35, 0, true));
    } else if (kind === "sparkler") {
      // the sparkler: a squat blue fellow on two feet with one big eye and a lit fuse on his head
      this.part(g, 1.05, 0.95, 0.9, 0x2f7fc4, 0, 0.95, 0);
      this.part(g, 1.1, 0.22, 0.95, 0xf2a53a, 0, 0.62, 0);
      this.part(g, 0.5, 0.42, 0.08, 0xffffff, 0, 1.12, 0.47);
      this.part(g, 0.2, 0.24, 0.06, eye, 0.06, 1.1, 0.52);
      this.part(g, 0.36, 0.08, 0.06, eye, 0, 0.8, 0.47);
      this.part(g, 0.16, 0.42, 0.16, 0x7a5a3a, 0, 1.6, 0);
      this.part(g, 0.26, 0.26, 0.26, 0xffd34a, 0.04, 1.9, 0);
      this.part(g, 0.2, 0.5, 0.26, 0x2f7fc4, -0.62, 0.95, 0.05);
      this.part(g, 0.2, 0.5, 0.26, 0x2f7fc4, 0.62, 0.95, 0.05);
      legs.push(this.part(g, 0.34, 0.5, 0.42, 0x1f5c94, -0.27, 0.5, 0, true));
      legs.push(this.part(g, 0.34, 0.5, 0.42, 0x1f5c94, 0.27, 0.5, 0, true));
    } else if (kind === "townsman") {
      // block folk: every one in a bright shirt, a wide hat and with a smile
      const shirt = r > 0.75 ? 0xd9534a : r > 0.5 ? 0x3f8fd0 : r > 0.25 ? 0xe8b23a : 0x57a85a;
      const skin = [0xf1c7a0, 0xc68c5c, 0x8a5a38][Math.floor(r * 97) % 3];
      this.part(g, 0.72, 0.8, 0.46, shirt, 0, 1.1, 0);
      this.part(g, 0.58, 0.55, 0.55, skin, 0, 1.8, 0);
      this.part(g, 0.1, 0.12, 0.05, eye, -0.14, 1.86, 0.28);
      this.part(g, 0.1, 0.12, 0.05, eye, 0.14, 1.86, 0.28);
      this.part(g, 0.28, 0.07, 0.05, 0x8a3a30, 0, 1.66, 0.28);
      this.part(g, 1.0, 0.1, 1.0, 0xe3c06a, 0, 2.12, 0);
      this.part(g, 0.5, 0.28, 0.5, 0xe3c06a, 0, 2.3, 0);
      this.part(g, 0.2, 0.7, 0.24, shirt, -0.5, 1.12, 0);
      this.part(g, 0.2, 0.7, 0.24, shirt, 0.5, 1.12, 0);
      legs.push(this.part(g, 0.28, 0.7, 0.32, 0x3a4660, -0.18, 0.7, 0, true));
      legs.push(this.part(g, 0.28, 0.7, 0.32, 0x3a4660, 0.18, 0.7, 0, true));
    } else if (kind === "mule") {
      this.quadruped(g, legs, [0.95, 1.0, 1.8], 0.95, 0.28, 0x5b3d26, 0x4a301d);
      this.part(g, 0.45, 0.9, 0.5, 0x5b3d26, 0, 2.2, 0.85);
      this.part(g, 0.5, 0.55, 0.95, 0x5b3d26, 0, 2.55, 1.35);
      this.part(g, 0.4, 0.35, 0.3, 0x8c6a4c, 0, 2.45, 1.85);
      this.part(g, 0.12, 0.6, 0.14, 0x4a301d, -0.17, 3.05, 1.0);
      this.part(g, 0.12, 0.6, 0.14, 0x4a301d, 0.17, 3.05, 1.0);
      this.part(g, 0.1, 0.1, 0.05, eye, -0.26, 2.65, 1.5);
      this.part(g, 0.1, 0.1, 0.05, eye, 0.26, 2.65, 1.5);
      // two baskets of apples
      this.part(g, 0.32, 0.4, 0.8, 0xc99a4a, -0.63, 1.65, -0.3);
      this.part(g, 0.24, 0.16, 0.66, 0xd8382c, -0.63, 1.92, -0.3);
      this.part(g, 0.32, 0.4, 0.8, 0xc99a4a, 0.63, 1.65, -0.3);
      this.part(g, 0.24, 0.16, 0.66, 0xd8382c, 0.63, 1.92, -0.3);
      this.part(g, 0.12, 0.7, 0.14, 0x4a301d, 0, 1.6, -0.95);
    } else {
      // the stone giant: a round-shouldered boulder of a fellow with moss on his back and a crystal heart
      const rock = 0x6f7a80;
      this.part(g, 2.0, 1.7, 1.3, rock, 0, 2.1, 0);
      this.part(g, 2.1, 0.3, 1.4, 0x5a9a48, 0, 3.0, 0);
      this.part(g, 0.9, 0.7, 0.8, 0x7d888e, 0, 3.05, 0.55);
      this.part(g, 0.16, 0.16, 0.06, 0x6ff5ff, -0.22, 3.12, 0.96);
      this.part(g, 0.16, 0.16, 0.06, 0x6ff5ff, 0.22, 3.12, 0.96);
      this.part(g, 0.5, 0.5, 0.1, 0x6ff5ff, 0, 2.1, 0.66);
      this.part(g, 0.55, 1.1, 0.6, rock, -1.3, 2.1, 0.1);
      this.part(g, 0.55, 1.1, 0.6, rock, 1.3, 2.1, 0.1);
      this.part(g, 0.85, 0.75, 0.85, 0x5d676c, -1.35, 1.25, 0.15);
      this.part(g, 0.85, 0.75, 0.85, 0x5d676c, 1.35, 1.25, 0.15);
      legs.push(this.part(g, 0.7, 1.25, 0.75, 0x5d676c, -0.5, 1.25, 0, true));
      legs.push(this.part(g, 0.7, 1.25, 0.75, 0x5d676c, 0.5, 1.25, 0, true));
    }
    return { group: g, legs };
  }

  dispose(): void {
    for (const g of this.geos.values()) g.dispose();
    for (const m of this.mats.values()) m.dispose();
  }
}

export type BuiltBlockWorld = {
  group: THREE.Group;
  /** Triangles of everything built, for the performance read-out and the tests. */
  triangles: number;
  mobs: number;
  update(t: number): void;
  dispose(): void;
};

export function buildBlockWorld(field: CourseField): BuiltBlockWorld {
  const bf = field.block as BlockField;
  const hole = field.hole;
  const group = new THREE.Group();
  group.name = "block-world";
  const disposables: { dispose(): void }[] = [];
  const updaters: ((t: number) => void)[] = [];
  const C = BLOCK_CELL;
  const nx = bf.nx;
  const nz = bf.nz;
  const sea = bf.sea;
  const seed = bf.seed;
  const halfFw = hole.fairwayWidth * 0.5;
  const biome = bf.biome;

  // The landscape is cut into tiles of 64 m, each its own mesh, so that only what is in view (and
  // what the sun's shadow map covers) is drawn — as one mesh the whole world was drawn every frame.
  const TILE = 64;
  const tiles = new Map<string, Buf>();
  const tileAt = (x: number, z: number): Buf => {
    const key = `${Math.floor(x / TILE)}|${Math.floor(z / TILE)}`;
    let b = tiles.get(key);
    if (!b) {
      b = new Buf();
      tiles.set(key, b);
    }
    return b;
  };
  /** Features that are not tied to one spot (and small ones) share this buffer. */
  const solid = new Buf();
  const glow = new Buf();
  const lava = new Buf();
  const water = new Buf();
  /** Pieces that are built in their own coordinates and then turned to face the hole. */
  const placed: { solid: Buf; glow: Buf; water: Buf; x: number; y: number; z: number; rotY: number }[] = [];

  // -------------------------------------------------------------------------
  // 1. The landscape: one column per cell
  // -------------------------------------------------------------------------
  const H = new Float32Array(nx * nz);
  const T = new Uint8Array(nx * nz);
  const S = new Uint8Array(nx * nz);
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const c = bf.cell(ix, iz);
      const i = iz * nx + ix;
      H[i] = c.h;
      T[i] = c.type;
      S[i] = c.solid ? 1 : 0;
    }
  }
  const seaCut = sea - 0.6;
  const isAir = (type: number, h: number): boolean => type === BlockType.Void || h < seaCut;
  const treeSpots: { x: number; y: number; z: number; type: BlockType; r: number; rel: number }[] = [];

  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const i = iz * nx + ix;
      if (!S[i]) continue;
      const type = T[i] as BlockType;
      const y = H[i];
      if (isAir(type, y)) continue;
      const x0 = bf.ox + ix * C;
      const z0 = bf.oz + iz * C;
      const x1 = x0 + C;
      const z1 = z0 + C;
      const r = blockHash(ix, iz, seed + 60);
      const isLava = type === BlockType.Lava;
      const tile = tileAt(x0 + 1, z0 + 1);
      if (isLava) lava.top(x0, z0, x1, z1, y, [1, 1, 1]);
      else tile.top(x0, z0, x1, z1, y, topColor(type, y, r));

      for (let k = 0; k < 4; k++) {
        const dx = k === 0 ? 1 : k === 1 ? -1 : 0;
        const dz = k === 2 ? 1 : k === 3 ? -1 : 0;
        const jx = ix + dx;
        const jz = iz + dz;
        let yb: number;
        let lavaFall = false;
        if (jx < 0 || jz < 0 || jx >= nx || jz >= nz) {
          const c = bf.cell(jx, jz);
          yb = isAir(c.type, c.h) ? sea - 1 : c.h;
        } else {
          const j = jz * nx + jx;
          if (S[j]) {
            if (isAir(T[j], H[j])) {
              // the underside of an island in the sky is ragged and hangs free; a sea cliff goes to the bottom
              yb = biome === "sky-islands" ? y - 7 - blockHash(ix, iz, seed + 61) * 12 : sea - 1;
            } else {
              yb = H[j];
              lavaFall = isLava;
            }
          } else {
            yb = Math.min(y, field.sampleHeight(bf.ox + (jx + 0.5) * C, bf.oz + (jz + 0.5) * C) - 1.5);
          }
        }
        if (yb >= y - 0.001) continue;
        const emit = (ya: number, ybb: number, c: RGB): void => {
          const b = lavaFall ? lava : tile;
          const cc: RGB = lavaFall ? [1, 1, 1] : c;
          if (k === 0) b.sideX(x1, z0, z1, ya, ybb, 1, cc);
          else if (k === 1) b.sideX(x0, z0, z1, ya, ybb, -1, shade(cc, lavaFall ? 1 : 0.86));
          else if (k === 2) b.sideZ(z1, x0, x1, ya, ybb, 1, shade(cc, lavaFall ? 1 : 0.93));
          else b.sideZ(z0, x0, x1, ya, ybb, -1, shade(cc, lavaFall ? 1 : 0.8));
        };
        if (lavaFall) emit(yb, y, [1, 1, 1]);
        else wall(isLava ? BlockType.Basalt : type, y, yb, emit);
      }

      if (!isLava && type !== BlockType.Farmland && type !== BlockType.Wheat && type !== BlockType.Path) {
        const tr = blockHash(ix, iz, seed + 77);
        if (tr < 0.045) treeSpots.push({ x: x0 + C / 2, y, z: z0 + C / 2, type, r: tr / 0.045, rel: y - field.hole.greenElevation });
      }
    }
  }

  // -------------------------------------------------------------------------
  // 2. The far country beyond the hole's own ground: coarse columns out to the horizon
  // -------------------------------------------------------------------------
  if (biome !== "sky-islands") {
    const F = 8;
    const reach = 232;
    const b = field.bounds;
    const fx0 = Math.floor((b.minX - reach) / F);
    const fx1 = Math.ceil((b.maxX + reach) / F);
    const fz0 = Math.floor((b.minZ - reach) / F);
    const fz1 = Math.ceil((b.maxZ + reach) / F);
    const fnx = fx1 - fx0;
    const fnz = fz1 - fz0;
    const FH = new Float32Array(fnx * fnz).fill(sea - 2);
    const FT = new Uint8Array(fnx * fnz);
    for (let iz = 0; iz < fnz; iz++) {
      for (let ix = 0; ix < fnx; ix++) {
        const x = (fx0 + ix + 0.5) * F;
        const z = (fz0 + iz + 0.5) * F;
        const out = Math.max(b.minX - x, x - b.maxX, b.minZ - z, z - b.maxZ);
        if (out < 0) continue;
        const c = bf.at(x, z);
        if (c.type === BlockType.Void || c.type === BlockType.Lava) continue;
        const fade = 1 - (Math.min(1, Math.max(0, (out - 50) / (reach - 60))) ** 1.4);
        const isle = blockFbm(x / 130, z / 130, seed + 90);
        const keep = out < 30 ? 1 : Math.min(1, Math.max(0, (isle - 0.3 - out / 900) * 4));
        const h = sea - 2 + (c.h - sea + 2) * fade * keep;
        FH[iz * fnx + ix] = Math.round(h / 2) * 2;
        FT[iz * fnx + ix] = c.type;
      }
    }
    for (let iz = 0; iz < fnz; iz++) {
      for (let ix = 0; ix < fnx; ix++) {
        const i = iz * fnx + ix;
        const y = FH[i];
        if (y < seaCut) continue;
        const type = FT[i] as BlockType;
        const x0 = (fx0 + ix) * F;
        const z0 = (fz0 + iz) * F;
        const far = tileAt(x0 + 1, z0 + 1);
        far.top(x0, z0, x0 + F, z0 + F, y, topColor(type, y, blockHash(ix, iz, seed + 62)));
        for (let k = 0; k < 4; k++) {
          const jx = ix + (k === 0 ? 1 : k === 1 ? -1 : 0);
          const jz = iz + (k === 2 ? 1 : k === 3 ? -1 : 0);
          const yb = jx < 0 || jz < 0 || jx >= fnx || jz >= fnz ? sea - 1 : Math.max(sea - 1, FH[jz * fnx + jx]);
          if (yb >= y) continue;
          wall(type, y, yb, (ya, ybb, c) => {
            if (k === 0) far.sideX(x0 + F, z0, z0 + F, ya, ybb, 1, c);
            else if (k === 1) far.sideX(x0, z0, z0 + F, ya, ybb, -1, shade(c, 0.86));
            else if (k === 2) far.sideZ(z0 + F, x0, x0 + F, ya, ybb, 1, shade(c, 0.93));
            else far.sideZ(z0, x0, x0 + F, ya, ybb, -1, shade(c, 0.8));
          });
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // 3. Trees, cacti and giant mushrooms
  // -------------------------------------------------------------------------
  const treeChance: Record<string, number> = {
    "mountain-pass": 0.55, "sky-tee": 0.4, village: 0.16, volcano: 0.1, cave: 0.42, "sky-islands": 0.5, "ocean-cliff": 0.75, mesa: 0.22,
  };
  let treeCount = 0;
  for (const s of treeSpots) {
    if (treeCount > 620) break;
    if (blockHash(Math.round(s.x), Math.round(s.z), seed + 78) > treeChance[biome]) continue;
    let kind: TreeKind | null = null;
    switch (s.type) {
      case BlockType.Grass:
        kind = biome === "mountain-pass" ? (s.r < 0.7 ? "spruce" : "birch")
          : biome === "cave" ? (s.r < 0.2 ? "mushroom" : s.r < 0.6 ? "oak" : "birch")
          : biome === "volcano" ? "dead"
          : biome === "mesa" ? "acacia"
          : s.r < 0.62 ? "oak" : s.r < 0.9 ? "birch" : "spruce";
        break;
      case BlockType.Jungle: kind = s.r < 0.45 ? "jungle" : "oak"; break;
      case BlockType.Snow: kind = s.r < 0.35 ? "snow-spruce" : null; break;
      case BlockType.Stone: kind = s.r < 0.12 ? (biome === "cave" ? "mushroom" : "spruce") : null; break;
      case BlockType.RedSand: kind = s.r < 0.6 ? "cactus" : "dead"; break;
      case BlockType.Terracotta: kind = s.r < 0.25 ? "cactus" : null; break;
      case BlockType.Basalt: kind = s.r < 0.3 ? "dead" : null; break;
      default: kind = null;
    }
    if (!kind) continue;
    addTree(tileAt(s.x, s.z), kind, s.x, s.y, s.z, blockHash(Math.round(s.x), Math.round(s.z), seed + 79));
    treeCount++;
  }

  // -------------------------------------------------------------------------
  // 4. What makes each kind of hole its own place
  // -------------------------------------------------------------------------
  const along = (t: number): { x: number; z: number; tx: number; tz: number } => {
    const S2 = field.samples;
    return S2[Math.max(0, Math.min(S2.length - 1, Math.round(t * (S2.length - 1))))];
  };
  /** A point beside the hole: `lat` metres to the right (+) or left (-) of the line of play at t. */
  const beside = (t: number, lat: number): [number, number] => {
    const p = along(t);
    return [p.x + -p.tz * lat, p.z + p.tx * lat];
  };
  const groundAt = (x: number, z: number): number => field.sampleHeight(x, z);
  const newPiece = (x: number, y: number, z: number, rotY: number) => {
    const piece = { solid: new Buf(), glow: new Buf(), water: new Buf(), x, y, z, rotY };
    placed.push(piece);
    return piece;
  };
  /** Rotation that turns a piece's +z towards the line of play. */
  const facingHole = (x: number, z: number): number => {
    const cl = field.closestOnCenterline(x, z);
    return Math.atan2(cl.alongX - x, cl.alongZ - z);
  };

  // a beacon behind every green: you can see where you are going from anywhere on the hole
  {
    const end = along(1);
    // (well behind the green and a little to one side, so it never stands between a ball and the flag)
    const gx = hole.greenPos[0] + end.tx * (hole.greenRadius + 13) + -end.tz * 6;
    const gz = hole.greenPos[1] + end.tz * (hole.greenRadius + 13) + end.tx * 6;
    const gy = groundAt(gx, gz);
    for (let i = 0; i < 3; i++) solid.box(gx, gy + i * 0.8, gz, 3.6 - i * 1.1, 0.8, 3.6 - i * 1.1, [0.8, 0.8, 0.84]);
    glow.box(gx, gy + 2.4, gz, 1.1, 1.1, 1.1, [0.55, 0.95, 1.0]);
    const beamGeo = new THREE.BoxGeometry(0.9, 260, 0.9);
    const beamMat = new THREE.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.32, depthWrite: false, fog: false });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(gx, gy + 3.5 + 130, gz);
    beam.renderOrder = 3;
    group.add(beam);
    disposables.push(beamGeo, beamMat);
    updaters.push((t) => {
      beamMat.opacity = 0.26 + 0.08 * Math.sin(t * 2.2);
    });
  }

  // torches and banners on the tee platform
  {
    const p = along(0);
    for (const s of [-1, 1]) {
      const tx = hole.teePos[0] + -p.tz * s * 8.5 - p.tx * 6;
      const tz = hole.teePos[1] + p.tx * s * 8.5 - p.tz * 6;
      const ty = groundAt(tx, tz);
      solid.box(tx, ty, tz, 0.4, 5.5, 0.4, C_DARK_LOG);
      solid.box(tx + 0.9, ty + 3.2, tz, 1.5, 2.2, 0.12, s < 0 ? [0.8, 0.16, 0.16] : [0.18, 0.4, 0.85]);
      glow.box(tx, ty + 5.5, tz, 0.7, 0.7, 0.7, C_GLOW);
    }
    if (bf.tower >= 30) {
      // a waterfall tumbling down the tower beside the tee
      const R1 = 13 + bf.tower * 0.5;
      for (let r = 11; r < R1 + 6; r += C) {
        const wx = hole.teePos[0] + -p.tz * r * bf.sideSign + p.tx * 2;
        const wz = hole.teePos[1] + p.tx * r * bf.sideSign + p.tz * 2;
        const top = groundAt(wx, wz);
        const nxt = groundAt(wx + -p.tz * C * bf.sideSign, wz + p.tx * C * bf.sideSign);
        const low = Math.min(top, nxt);
        water.box(wx, low - 0.2, wz, C + 0.1, top - low + 0.5, C + 0.1, [0.3, 0.55, 0.95]);
      }
    }
  }

  if (biome === "village") {
    let houses = 0;
    let church = false;
    let well = false;
    const b = field.bounds;
    for (let pz = Math.floor(b.minZ / 12); pz < Math.ceil(b.maxZ / 12) && houses < 11; pz++) {
      for (let px = Math.floor(b.minX / 12); px < Math.ceil(b.maxX / 12) && houses < 11; px++) {
        const r = blockHash(px, pz, seed + 5);
        if (r < 0.2 || r > 0.52) continue;
        const x = px * 12 + 6;
        const z = pz * 12 + 6;
        const cl = field.closestOnCenterline(x, z);
        const d = cl.dist - halfFw;
        if (d < 15 || d > 40 || cl.t < 0.12 || cl.t > 0.92) continue;
        if (!bf.at(x, z).solid) continue;
        let y = -1e9;
        for (const [ox, oz] of [[0, 0], [-4, -4], [4, -4], [-4, 4], [4, 4]]) y = Math.max(y, groundAt(x + ox, z + oz));
        const piece = newPiece(x, y, z, facingHole(x, z));
        const rr = blockHash(px, pz, seed + 6);
        if (!church && cl.t > 0.4 && d > 20) {
          addChurch(piece.solid, piece.glow);
          church = true;
        } else if (!well && rr < 0.3) {
          addWell(piece.solid, piece.water);
          well = true;
        } else {
          addHouse(piece.solid, piece.glow, 6 + Math.floor(rr * 3), 6.5 + Math.floor(blockHash(px, pz, seed + 8) * 3), rr);
          addLamp(solid, glow, x + 5.4, groundAt(x + 5.4, z + 5.4), z + 5.4);
        }
        houses++;
      }
    }
    // hay bales by the fields
    for (let i = 0; i < 14; i++) {
      const [x, z] = beside(0.15 + blockHash(i, 1, seed + 9) * 0.75, (blockHash(i, 2, seed + 9) > 0.5 ? 1 : -1) * (halfFw + 9 + blockHash(i, 3, seed + 9) * 8));
      const c = bf.at(x, z);
      if (!c.solid || c.type === BlockType.Path) continue;
      solid.box(x, c.h, z, 1.6, 1.6, 1.6, [0.86, 0.72, 0.22], [0.9, 0.78, 0.3]);
    }
  }

  if (biome === "cave") {
    // the roof of the cavern the fairway runs through, hung with stalactites and lamp stones
    const reach = halfFw + 15;
    const S2 = field.samples;
    let lightBudget = 4;
    for (let si = 0; si < S2.length - 1; si++) {
      const a = S2[si];
      const bb = S2[si + 1];
      const segLen = Math.hypot(bb.x - a.x, bb.z - a.z);
      const steps = Math.max(1, Math.round(segLen / 4));
      for (let st = 0; st < steps; st++) {
        const f = st / steps;
        const t = a.t + (bb.t - a.t) * f;
        if (t < 0.3 || t > 0.6) continue;
        const px = a.x + (bb.x - a.x) * f;
        const pz = a.z + (bb.z - a.z) * f;
        const g0 = groundAt(px, pz);
        for (let lat = -reach; lat <= reach; lat += 4) {
          const x = px + -a.tz * lat;
          const z = pz + a.tx * lat;
          const q = Math.abs(lat) / reach;
          const edgeIn = Math.min(1, (t - 0.3) / 0.03, (0.6 - t) / 0.03);
          const under = g0 + 34 - 7 * q * q + (1 - edgeIn) * 4;
          const n = blockFbm(x / 10, z / 10, seed + 33);
          const th = 5 + n * 5;
          tileAt(x, z).box(x, under, z, 4.3, th, 4.3, shade(C_STONE, 0.78 + n * 0.3), n > 0.55 ? [0.36, 0.6, 0.2] : C_STONE, true);
          const hsh = blockHash(Math.round(x), Math.round(z), seed + 34);
          if (hsh < 0.16) {
            const len = 2 + blockHash(Math.round(x), Math.round(z), seed + 35) * 8;
            solid.box(x, under - len, z, 1.3, len, 1.3, shade(C_STONE, 0.7), C_STONE, true);
          } else if (hsh < 0.22) {
            glow.box(x, under - 1.3, z, 2.2, 1.3, 2.2, C_GLOW, C_GLOW, true);
            if (lightBudget > 0 && Math.abs(lat) < 8 && blockHash(si, st, seed + 36) < 0.35) {
              const light = new THREE.PointLight(0xffd37a, 260, 70, 1.8);
              light.position.set(x, under - 3, z);
              group.add(light);
              lightBudget--;
            }
          } else if (hsh < 0.27) {
            const len = 4 + blockHash(Math.round(x), Math.round(z), seed + 37) * 9;
            solid.box(x, under - len, z, 0.5, len, 0.5, [0.18, 0.42, 0.12], [0.18, 0.42, 0.12], true);
          }
        }
      }
    }
    // the grotto over the back of the green
    const end = along(1);
    const gr = hole.greenRadius;
    for (let back = gr * 0.55; back < gr * 2.7; back += 4) {
      for (let lat = -gr * 2.5; lat <= gr * 2.5; lat += 4) {
        const x = hole.greenPos[0] + end.tx * back + -end.tz * lat;
        const z = hole.greenPos[1] + end.tz * back + end.tx * lat;
        const n = blockFbm(x / 10, z / 10, seed + 38);
        const under = hole.greenElevation + 24 + (back / gr) * -2 + n * 2;
        solid.box(x, under, z, 4.3, 4 + n * 4, 4.3, shade(C_STONE, 0.78 + n * 0.3), C_STONE, true);
        const hsh = blockHash(Math.round(x), Math.round(z), seed + 39);
        if (hsh < 0.1) glow.box(x, under - 1.2, z, 2, 1.2, 2, C_GLOW, C_GLOW, true);
        else if (hsh < 0.24) solid.box(x, under - 3 - hsh * 20, z, 1.2, 3 + hsh * 20, 1.2, shade(C_STONE, 0.7), C_STONE, true);
      }
    }
  }

  if (biome === "sky-islands" || biome === "sky-tee" || biome === "mesa") {
    const count = biome === "sky-islands" ? 16 : 5;
    for (let i = 0; i < count; i++) {
      const t = blockHash(i, 1, seed + 44);
      const sgn = blockHash(i, 2, seed + 44) > 0.5 ? 1 : -1;
      const lat = sgn * (halfFw + 34 + blockHash(i, 3, seed + 44) * (biome === "sky-islands" ? 100 : 60));
      const [x, z] = beside(t, lat);
      const base = groundAt(along(t).x, along(t).z);
      const y = biome === "sky-islands" ? base - 26 + blockHash(i, 4, seed + 44) * 52 : base + 34 + blockHash(i, 4, seed + 44) * 30;
      const r = 5 + blockHash(i, 5, seed + 44) * 11;
      addIsland(solid, x, y, z, r, seed + i * 17, biome === "mesa");
      if (biome !== "mesa") {
        const kinds: TreeKind[] = ["oak", "birch", "spruce"];
        addTree(solid, kinds[i % 3], x + r * 0.3, y, z - r * 0.2, blockHash(i, 6, seed + 44));
        if (r > 9) addTree(solid, kinds[(i + 1) % 3], x - r * 0.45, y, z + r * 0.3, blockHash(i, 7, seed + 44));
      } else {
        addTree(solid, "cactus", x, y, z, blockHash(i, 6, seed + 44));
      }
      if (i % 3 === 0) water.box(x + r - 0.6, sea, z, 1.6, y - sea - 0.3, 1.2, [0.3, 0.55, 0.95]);
    }
  }

  if (biome === "ocean-cliff") {
    // a wreck on the rocks out in the bay
    const [x, z] = beside(0.5, bf.sideSign * (halfFw + 58));
    const piece = newPiece(x, sea - 1.2, z, facingHole(x, z) + 0.5);
    const hull: RGB = [0.3, 0.2, 0.12];
    piece.solid.box(0, 0, 0, 7, 4.2, 22, hull, [0.42, 0.3, 0.18]);
    piece.solid.box(0, 4.2, -8.5, 7, 3, 5, hull, [0.42, 0.3, 0.18]);
    piece.solid.box(0, 4.2, 9.8, 5, 1.6, 3, hull, [0.42, 0.3, 0.18]);
    for (const mz of [-3, 5]) {
      piece.solid.box(0, 4.2, mz, 0.7, 15, 0.7, C_DARK_LOG);
      piece.solid.box(0, 12, mz, 9, 0.5, 0.5, C_DARK_LOG);
      piece.solid.box(0, 7.4, mz + 0.4, 7.6, 4.4, 0.12, [0.86, 0.84, 0.78]);
    }
    piece.glow.box(0, 7.4, -11.1, 0.8, 0.8, 0.3, C_GLOW);
  }

  if (biome === "mountain-pass") {
    // a lookout tower above the pass
    const [x, z] = beside(0.55, -bf.sideSign * (halfFw + 22));
    const y = groundAt(x, z);
    solid.box(x, y - 4, z, 5.4, 22, 5.4, C_COBBLE);
    solid.box(x, y + 18, z, 8, 1, 8, C_DARK_LOG, C_PLANK, true);
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) solid.box(x + sx * 3.6, y + 19, z + sz * 3.6, 0.6, 3.4, 0.6, C_DARK_LOG);
    for (let i = 0; i < 4; i++) solid.box(x, y + 22.4 + i * 0.9, z, 9 - i * 2.2, 0.9, 9 - i * 2.2, [0.25, 0.18, 0.12], [0.3, 0.2, 0.13], i === 0);
    solid.box(x + 2.8, y + 9, z, 0.14, 5, 2.2, [0.85, 0.85, 0.82]);
    glow.box(x, y + 19.2, z, 1, 1, 1, [1, 0.6, 0.2]);
  }

  if (biome === "mesa") {
    // an old mine trestle across the canyon
    const p = along(0.46);
    const g0 = groundAt(p.x, p.z);
    const span = halfFw + 26;
    const piece = newPiece(p.x, g0, p.z, Math.atan2(-p.tz, p.tx));
    piece.solid.box(0, 17, 0, 3.4, 0.6, span * 2, C_PLANK, [0.78, 0.6, 0.36], true);
    for (let s = -span; s <= span; s += 8) {
      if (Math.abs(s) < halfFw + 3) continue;
      for (const sx of [-1.5, 1.5]) piece.solid.box(sx, -3, s, 0.6, 20, 0.6, C_LOG);
      piece.solid.box(0, 9, s, 3.6, 0.5, 0.5, C_LOG);
    }
    for (let s = -span; s <= span; s += 4) {
      for (const sx of [-1.6, 1.6]) piece.solid.box(sx, 17.6, s, 0.3, 1.2, 0.3, C_LOG);
    }
    for (const sx of [-0.6, 0.6]) piece.solid.box(sx, 17.6, 0, 0.16, 0.16, span * 2, [0.55, 0.55, 0.58]);
    for (const s of [-span * 0.6, span * 0.6]) addLamp(piece.solid, piece.glow, 1.7, 17.6, s);
  }

  if (bf.volcano) {
    // smoke and embers over the crater, and its glow
    const v = bf.volcano;
    const topY = v.base + v.h * Math.pow(1 - 12 / v.r, 0.82);
    const light = new THREE.PointLight(0xff6a1a, 900, 150, 1.6);
    light.position.set(v.x, topY + 6, v.z);
    group.add(light);
    const puffGeo = new THREE.BoxGeometry(1, 1, 1);
    const smokeMat = new THREE.MeshLambertMaterial({ color: 0x3b3b40, transparent: true, opacity: 0.82 });
    const emberMat = new THREE.MeshBasicMaterial({ color: 0xffa02a });
    disposables.push(puffGeo, smokeMat, emberMat);
    const puffs: { m: THREE.Mesh; ph: number; ember: boolean; ox: number; oz: number }[] = [];
    for (let i = 0; i < 26; i++) {
      const ember = i % 3 === 0;
      const m = new THREE.Mesh(puffGeo, ember ? emberMat : smokeMat);
      group.add(m);
      puffs.push({ m, ph: blockHash(i, 1, seed + 50), ember, ox: (blockHash(i, 2, seed + 50) - 0.5) * 12, oz: (blockHash(i, 3, seed + 50) - 0.5) * 12 });
    }
    updaters.push((t) => {
      for (const p of puffs) {
        const life = (t * (p.ember ? 0.22 : 0.07) + p.ph) % 1;
        const s = p.ember ? 0.7 : 3 + life * 9;
        p.m.scale.setScalar(s);
        p.m.position.set(
          v.x + p.ox * (1 + life * (p.ember ? 2.5 : 1.2)) + life * 14,
          topY + (p.ember ? life * (1 - life) * 90 : life * 62),
          v.z + p.oz * (1 + life * (p.ember ? 2.5 : 1.2)),
        );
      }
    });
  }

  // -------------------------------------------------------------------------
  // 5. The mobs: they belong to the place, so they are always here
  // -------------------------------------------------------------------------
  const factory = new MobFactory();
  disposables.push(factory);
  const cast: MobKind[] =
    biome === "village" ? ["townsman", "townsman", "golem", "pig", "chicken", "cow", "mule", "townsman", "sheep", "chicken", "mule", "townsman"]
    : biome === "mesa" ? ["mule", "mule", "sparkler", "chicken", "mule", "pig", "sparkler", "mule"]
    : biome === "volcano" ? ["sparkler", "sparkler", "pig", "mule", "sparkler", "chicken"]
    : biome === "cave" ? ["sparkler", "sheep", "sparkler", "mule", "cow", "sparkler", "pig", "chicken"]
    : ["sheep", "pig", "cow", "mule", "chicken", "sheep", "sparkler", "cow", "pig", "mule", "sheep", "chicken"];
  const mobs: Mob[] = [];
  for (let i = 0; i < cast.length; i++) {
    for (let attempt = 0; attempt < 6; attempt++) {
      const t = 0.1 + blockHash(i, attempt, seed + 81) * 0.82;
      const sgn = blockHash(i, attempt, seed + 82) > 0.5 ? 1 : -1;
      const [x, z] = beside(t, sgn * (halfFw + 7 + blockHash(i, attempt, seed + 83) * 12));
      if (field.sampleSurface(x, z) !== "rough") continue;
      const rad = 2.5 + blockHash(i, attempt, seed + 84) * 3.5;
      // a mob needs somewhere fairly level to wander
      const y0 = groundAt(x, z);
      let level = true;
      for (const [ox, oz] of [[rad, 0], [-rad, 0], [0, rad], [0, -rad]]) {
        if (Math.abs(groundAt(x + ox, z + oz) - y0) > 2.2 || field.sampleSurface(x + ox, z + oz) !== "rough") level = false;
      }
      if (!level) continue;
      const made = factory.make(cast[i], blockHash(i, 9, seed + 85));
      // twice life size: on a golf hole a one-metre pig is a speck
      made.group.scale.setScalar(cast[i] === "golem" ? 1.5 : cast[i] === "chicken" ? 2.4 : 2);
      group.add(made.group);
      mobs.push({ ...made, kind: cast[i], hx: x, hz: z, rad, speed: (0.18 + blockHash(i, 7, seed + 86) * 0.2) * (i % 2 === 0 ? 1 : -1), phase: blockHash(i, 8, seed + 86) * 6.28 });
      break;
    }
  }
  updaters.push((t) => {
    for (const m of mobs) {
      // walk a while, then stand and graze, then walk on
      const cycle = (t * 0.11 + m.phase) % 1;
      const moving = cycle < 0.72;
      const walked = Math.floor(t * 0.11 + m.phase) * 0.72 + Math.min(cycle, 0.72);
      const ang = walked * (m.speed / 0.11) * 2.2 + m.phase;
      const x = m.hx + Math.cos(ang) * m.rad;
      const z = m.hz + Math.sin(ang) * m.rad;
      m.group.position.set(x, field.sampleHeight(x, z), z);
      const dir = m.speed > 0 ? 1 : -1;
      m.group.rotation.y = Math.atan2(-Math.sin(ang) * dir, Math.cos(ang) * dir);
      const sw = moving ? Math.sin(t * 7 + m.phase) * 0.5 : 0;
      for (let i = 0; i < m.legs.length; i++) m.legs[i].rotation.x = i === 0 || i === 3 ? sw : -sw;
    }
  });

  // -------------------------------------------------------------------------
  // 6. Meshes
  // -------------------------------------------------------------------------
  const blockTex = createBlockTexture();
  const lavaTex = createLavaTexture();
  if (blockTex) disposables.push(blockTex);
  if (lavaTex) disposables.push(lavaTex);
  const solidMat = new THREE.MeshLambertMaterial({ vertexColors: true, map: blockTex ?? undefined });
  const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, map: blockTex ?? undefined });
  const lavaMat = new THREE.MeshBasicMaterial({ map: lavaTex ?? undefined, color: lavaTex ? 0xffffff : 0xff7a1a });
  const waterMat = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.78, emissive: 0x16306a, emissiveIntensity: 0.5 });
  disposables.push(solidMat, glowMat, lavaMat, waterMat);
  let triangles = 0;
  const addMesh = (buf: Buf, mat: THREE.Material, parent: THREE.Object3D, shadows: boolean): void => {
    if (buf.empty) return;
    const geo = buf.build();
    geo.computeBoundingSphere();
    disposables.push(geo);
    triangles += buf.idx.length / 3;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = shadows;
    mesh.receiveShadow = shadows;
    parent.add(mesh);
  };
  addMesh(solid, solidMat, group, true);
  for (const tile of tiles.values()) addMesh(tile, solidMat, group, true);
  addMesh(glow, glowMat, group, false);
  addMesh(lava, lavaMat, group, false);
  addMesh(water, waterMat, group, false);
  for (const p of placed) {
    const holder = new THREE.Group();
    holder.position.set(p.x, p.y, p.z);
    holder.rotation.y = p.rotY;
    addMesh(p.solid, solidMat, holder, true);
    addMesh(p.glow, glowMat, holder, false);
    addMesh(p.water, waterMat, holder, false);
    group.add(holder);
  }
  if (lavaTex) {
    updaters.push((t) => {
      lavaTex.offset.set((t * 0.012) % 1, (t * 0.02) % 1);
    });
  }

  // the sea that every Block World hole stands in
  {
    const seaGeo = new THREE.PlaneGeometry(2600, 2600, 1, 1);
    seaGeo.rotateX(-Math.PI / 2);
    const seaMat = new THREE.MeshLambertMaterial({ color: 0x2f62c8, emissive: 0x0d2a66, emissiveIntensity: 0.35 });
    const seaMesh = new THREE.Mesh(seaGeo, seaMat);
    seaMesh.position.set((field.bounds.minX + field.bounds.maxX) / 2, sea - 0.06, (field.bounds.minZ + field.bounds.maxZ) / 2);
    seaMesh.receiveShadow = true;
    group.add(seaMesh);
    disposables.push(seaGeo, seaMat);
  }

  return {
    group,
    triangles,
    mobs: mobs.length,
    update(t: number) {
      for (const fn of updaters) fn(t);
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}
