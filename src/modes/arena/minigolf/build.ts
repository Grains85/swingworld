// Building blocks for the minigolf stage: felt laid over a hole's slopes, borders swept along its
// edges, rounded blocks, and the drawn textures they wear.
import * as THREE from "three";
import { inside, type Hole, type P } from "./physics";

export function canvasTexture(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, srgb = true): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const c = canvas.getContext("2d");
  if (c) draw(c);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Short woven fibres, light and dark. */
export function feltTexture(): THREE.CanvasTexture {
  return canvasTexture(512, 512, (c) => {
    const r = rng(7);
    c.fillStyle = "#d9d9d9";
    c.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 26000; i++) {
      const v = 176 + Math.floor(r() * 79);
      c.fillStyle = `rgba(${v},${v},${v},0.5)`;
      c.fillRect(r() * 512, r() * 512, 1 + r() * 1.4, 1 + r() * 2.6);
    }
  });
}

/** The part of a ring that lies inside a rectangle (the ring may bend; the rectangle does not). */
function clip(ring: readonly P[], x0: number, x1: number, z0: number, z1: number): P[] {
  let poly: P[] = [...ring];
  const cut = (axis: 0 | 1, at: number, keepMore: boolean) => {
    const out: P[] = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      const ia = keepMore ? a[axis] >= at : a[axis] <= at;
      const ib = keepMore ? b[axis] >= at : b[axis] <= at;
      if (ia) out.push(a);
      if (ia !== ib) {
        const k = (at - a[axis]) / (b[axis] - a[axis]);
        out.push(axis === 0 ? [at, a[1] + (b[1] - a[1]) * k] : [a[0] + (b[0] - a[0]) * k, at]);
      }
    }
    poly = out;
  };
  cut(0, x0, true);
  cut(0, x1, false);
  cut(1, z0, true);
  cut(1, z1, false);
  return poly;
}

/** The playing surface: every ring cut into small squares and laid over the slopes. */
export function feltGeometry(hole: Hole, rings: readonly (readonly P[])[], lift = 0, cell = 0.2): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const e = 0.02;
  const put = (p: P, mx: number, mz: number) => {
    const x = p[0];
    const z = p[1];
    // (measured a hair inside the square, so an edge takes the height of its own side)
    const qx = x + (mx - x) * 0.01;
    const qz = z + (mz - z) * 0.01;
    pos.push(x, hole.height(qx, qz, 0) + lift, z);
    const gx = (hole.height(qx + e, qz, 0) - hole.height(qx - e, qz, 0)) / (2 * e);
    const gz = (hole.height(qx, qz + e, 0) - hole.height(qx, qz - e, 0)) / (2 * e);
    if (Math.hypot(gx, gz) > 2.5) nor.push(0, 1, 0);
    else {
      const n = Math.sqrt(1 + gx * gx + gz * gz);
      nor.push(-gx / n, 1 / n, -gz / n);
    }
    uv.push(x, z);
  };
  for (const ring of rings) {
    const xs = ring.map((p) => p[0]);
    const zs = ring.map((p) => p[1]);
    const [xa, xb, za, zb] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    for (let x = Math.floor(xa / cell) * cell; x < xb; x += cell) {
      for (let z = Math.floor(za / cell) * cell; z < zb; z += cell) {
        const poly = clip(ring, x, x + cell, z, z + cell);
        if (poly.length < 3) continue;
        const pts = poly.map((p) => new THREE.Vector2(p[0], p[1]));
        for (const t of THREE.ShapeUtils.triangulateShape(pts, [])) {
          const [a, b, c] = [poly[t[0]], poly[t[1]], poly[t[2]]];
          const mx = (a[0] + b[0] + c[0]) / 3;
          const mz = (a[1] + b[1] + c[1]) / 3;
          // facing up
          const up = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) < 0;
          put(a, mx, mz);
          put(up ? b : c, mx, mz);
          put(up ? c : b, mx, mz);
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

/** Border profile: how far out from the felt, how high above it. */
const PROFILE: P[] = [[0, -0.1], [0, 0.2], [0.035, 0.25], [0.21, 0.25], [0.245, 0.2], [0.245, -0.6]];

/** A border along a closed ring, on its outside, following the slopes. */
export function borderGeometry(hole: Hole, ring: readonly P[], outward = 1, tall = 1): THREE.BufferGeometry {
  let area = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    area += a[0] * b[1] - b[0] * a[1];
  }
  const side = (area > 0 ? 1 : -1) * outward;
  const n = ring.length;
  const normal = (i: number): P => {
    const a = ring[(i + n) % n];
    const b = ring[(i + 1 + n) % n];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [((b[1] - a[1]) / d) * side, (-(b[0] - a[0]) / d) * side];
  };
  const mitre = ring.map((_, i): P => {
    const p = normal(i - 1);
    const q = normal(i);
    const k = 1 / Math.max(0.35, 1 + p[0] * q[0] + p[1] * q[1]);
    return [(p[0] + q[0]) * k, (p[1] + q[1]) * k];
  });
  const pos: number[] = [];
  const uv: number[] = [];
  let run = 0;
  for (let i = 0; i < n; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    const ma = mitre[i];
    const mb = mitre[(i + 1) % n];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const steps = Math.max(1, Math.ceil(len / 0.2));
    const at = (k: number, o: P): [number, number, number] => {
      const u = k / steps;
      const x = a[0] + (b[0] - a[0]) * u;
      const z = a[1] + (b[1] - a[1]) * u;
      const y = Math.max(0, hole.height(x, z, 0));
      return [x + (ma[0] + (mb[0] - ma[0]) * u) * o[0], o[1] < -0.3 ? o[1] : y + o[1] * tall, z + (ma[1] + (mb[1] - ma[1]) * u) * o[0]];
    };
    for (let k = 0; k < steps; k++) {
      let v = 0;
      for (let j = 0; j < PROFILE.length - 1; j++) {
        const p = PROFILE[j];
        const q = PROFILE[j + 1];
        const dv = Math.hypot(q[0] - p[0], q[1] - p[1]);
        const A = at(k, p);
        const B = at(k + 1, p);
        const C = at(k + 1, q);
        const D = at(k, q);
        const u0 = run + (len * k) / steps;
        const u1 = run + (len * (k + 1)) / steps;
        const quad = side < 0 ? [A, C, B, A, D, C] : [A, B, C, A, C, D];
        const quv = side < 0 ? [[u0, v], [u1, v + dv], [u1, v], [u0, v], [u0, v + dv], [u1, v + dv]] : [[u0, v], [u1, v], [u1, v + dv], [u0, v], [u1, v + dv], [u0, v + dv]];
        quad.forEach((c, m) => {
          pos.push(...c);
          uv.push(...quv[m]);
        });
        v += dv;
      }
    }
    run += len;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

export function shapeOf(ring: readonly P[]): THREE.Shape {
  // (a shape is drawn in x and y; turned to lie down, y becomes -z)
  return new THREE.Shape(ring.map((p) => new THREE.Vector2(p[0], -p[1])));
}

/** A block standing on a ring, its top edge rounded. */
export function blockGeometry(ring: readonly P[], y0: number, y1: number, bevel = 0.04): THREE.BufferGeometry {
  const g = new THREE.ExtrudeGeometry(shapeOf(ring), { depth: y1 - y0 - bevel, bevelEnabled: true, bevelSize: 0, bevelThickness: bevel, bevelSegments: 2, curveSegments: 12 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, y0, 0);
  return g;
}

export function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const flat = parts.map((p) => (p.index ? p.toNonIndexed() : p));
  const g = new THREE.BufferGeometry();
  for (const [name, size] of [["position", 3], ["normal", 3], ["uv", 2]] as const) {
    const out = new Float32Array(flat.reduce((a, p) => a + p.getAttribute("position").count * size, 0));
    let at = 0;
    for (const p of flat) {
      const attr = p.getAttribute(name);
      const count = p.getAttribute("position").count;
      if (attr) for (let i = 0; i < count; i++) for (let k = 0; k < size; k++) out[at + i * size + k] = attr.getComponent(i, k);
      at += count * size;
    }
    g.setAttribute(name, new THREE.BufferAttribute(out, size));
  }
  parts.forEach((p) => p.dispose());
  flat.forEach((p) => p.dispose());
  return g;
}

/** Bounds of all that a hole takes up. */
export function boundsOf(hole: Hole): { x0: number; x1: number; z0: number; z1: number } {
  const all = hole.outlines.flat();
  return { x0: Math.min(...all.map((p) => p[0])), x1: Math.max(...all.map((p) => p[0])), z0: Math.min(...all.map((p) => p[1])), z1: Math.max(...all.map((p) => p[1])) };
}

/** Distance from a point to a hole's nearest border (0 inside it). */
export function awayFrom(hole: Hole, x: number, z: number): number {
  let best = Infinity;
  for (const ring of hole.outlines) {
    if (inside(ring, x, z)) return 0;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % ring.length];
      const ex = b[0] - a[0];
      const ez = b[1] - a[1];
      const u = Math.max(0, Math.min(1, ((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez || 1)));
      best = Math.min(best, Math.hypot(x - a[0] - ex * u, z - a[1] - ez * u));
    }
  }
  return best;
}
