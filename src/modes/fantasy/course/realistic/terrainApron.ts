import * as THREE from "three";

// ============================================================================
// Terrain apron for the Realistic renderer. The playable height field is a
// rectangle; seen from inside it, a hill that runs up to the edge used to end
// in a sheer drop (most visibly the bank behind a tee, looking back towards the
// sun). The apron carries the ground on past every edge: it leaves the edge at
// the height and slope the terrain has there, lets the slope die out and then
// eases down under the horizon ridges. Purely visual: no collider, and the
// playable terrain itself is untouched.
// ============================================================================

export type TerrainApronOptions = {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  heightAt(x: number, z: number): number;
  waterLevel: number;
  hasWater: boolean;
  /** The water of this hole is the open sea: low ground at the edge sinks back under it instead of forming a rim of land. */
  openSea?: boolean;
};

export type TerrainApronHandle = {
  mesh: THREE.Mesh;
  /** Random points on the apron (on its surface), from a few metres outside the edge to its far rim. */
  scatter(count: number, rnd: () => number): { x: number; y: number; z: number; out: number }[];
  dispose(): void;
};

/** Distance of each row of the apron from the terrain edge (m). */
const ROWS = [0, 3, 8, 16, 28, 46, 72, 105, 145];
const STEP_M = 3.2;
const CORNER_STEPS = 6;

function hash1(n: number): number {
  const s = Math.sin(n * 127.1 + 31.7) * 43758.5453;
  return s - Math.floor(s);
}
function noise1(x: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  return hash1(i) * (1 - u) + hash1(i + 1) * u;
}
function smooth(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

export function buildRealisticTerrainApron(o: TerrainApronOptions, material: THREE.Material): TerrainApronHandle {
  // ---- walk the perimeter: edge points with their outward direction, corners fanned ----
  const ring: { x: number; z: number; nx: number; nz: number }[] = [];
  const corners: [number, number][] = [
    [o.minX, o.minZ],
    [o.maxX, o.minZ],
    [o.maxX, o.maxZ],
    [o.minX, o.maxZ],
  ];
  // outward normal of the edge that starts at corner i (running to corner i + 1)
  const normals: [number, number][] = [
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0],
  ];
  for (let c = 0; c < 4; c++) {
    const [ax, az] = corners[c];
    const [bx, bz] = corners[(c + 1) % 4];
    const [nx, nz] = normals[c];
    const [px, pz] = normals[(c + 3) % 4];
    // fan around the corner from the previous edge's normal to this one
    for (let k = 1; k < CORNER_STEPS; k++) {
      const t = k / CORNER_STEPS;
      const fx = px * (1 - t) + nx * t;
      const fz = pz * (1 - t) + nz * t;
      const l = Math.hypot(fx, fz);
      ring.push({ x: ax, z: az, nx: fx / l, nz: fz / l });
    }
    const len = Math.hypot(bx - ax, bz - az);
    const n = Math.max(2, Math.round(len / STEP_M));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      ring.push({ x: ax + (bx - ax) * t, z: az + (bz - az) * t, nx, nz });
    }
  }

  // heights are read a hair inside the rectangle (the height lookup clamps outside it)
  const inset = (p: { x: number; z: number }, d: number, q: { nx: number; nz: number }): number =>
    o.heightAt(Math.min(o.maxX - 0.05, Math.max(o.minX + 0.05, p.x - q.nx * d)), Math.min(o.maxZ - 0.05, Math.max(o.minZ + 0.05, p.z - q.nz * d)));
  // (the mean of the land at the edge: the sea bed at a coastal hole's edge is not part of it, or
  // the land beyond would settle at the water's own level and lie awash)
  let edgeMean = 0;
  let dry = 0;
  for (const p of ring) {
    const h = inset(p, 0, p);
    if (o.hasWater && h < o.waterLevel + 0.5) continue;
    edgeMean += h;
    dry++;
  }
  edgeMean = dry > 0 ? edgeMean / dry : o.waterLevel;
  // where the apron ends up: below the horizon skirt, but never dipping under a lake's water plane
  let settle = edgeMean - 6.5;
  if (o.hasWater) settle = Math.max(settle, o.waterLevel + 2.4);

  const count = ring.length;
  const rows = ROWS.length;
  // Every stretch of the edge gets its own resting level: dry land settles under the horizon, a sea
  // or low coastal edge sinks below the water. Blurred along the edge so the two meet in a shore.
  const lowCoast: boolean[] = [];
  const rest = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const hEdge = inset(ring[i], 0, ring[i]);
    lowCoast[i] = o.hasWater && hEdge < o.waterLevel + (o.openSea ? 2.5 : 0.25);
    rest[i] = lowCoast[i] ? o.waterLevel - 4 : settle;
  }
  const restSmooth = new Float32Array(count);
  const BLUR = 9;
  for (let i = 0; i < count; i++) {
    let sum = 0;
    for (let k = -BLUR; k <= BLUR; k++) sum += rest[(i + k + count) % count];
    restSmooth[i] = sum / (BLUR * 2 + 1);
  }
  // Land or sea, not a mud flat: where the blurred level comes out at or under the water it goes
  // properly under (ground resting a hand's depth below the surface showed through the water as a
  // grey plain where the sea should run on), and the step that leaves is eased into a shore.
  if (o.hasWater) {
    const decided = new Float32Array(count);
    for (let i = 0; i < count; i++) decided[i] = restSmooth[i] < o.waterLevel + 0.6 ? Math.min(restSmooth[i], o.waterLevel - 3.6) : restSmooth[i];
    for (let i = 0; i < count; i++) {
      let sum = 0;
      for (let k = -3; k <= 3; k++) sum += decided[(i + k + count) % count];
      restSmooth[i] = sum / 7;
    }
  }
  const pos = new Float32Array(count * rows * 3);
  for (let i = 0; i < count; i++) {
    const p = ring[i];
    const hEdge = inset(p, 0, p);
    // outward slope of the terrain at the edge, kept within what a grassed bank holds
    const slope = Math.max(-0.45, Math.min(0.45, (hEdge - inset(p, 4, p)) / 4));
    const sea = o.hasWater && hEdge < o.waterLevel + 0.25;
    const wrap = i / count;
    for (let r = 0; r < rows; r++) {
      const d = ROWS[r];
      // the slope carries on and dies out over ~14 m ...
      let h = hEdge + slope * 14 * (1 - Math.exp(-d / 14));
      // ... then the ground eases down to its resting level (quickly where that is under the sea)
      h += (restSmooth[i] - h) * (lowCoast[i] ? smooth(1, 40, d) : smooth(12, 130, d));
      // gentle swells so the rim is not a ruled surface (none at the seam itself)
      const swell = (noise1(wrap * 37 + r * 0.6) - 0.5) * 2.6 + (noise1(wrap * 113 + r * 1.7) - 0.5) * 1.1;
      h += swell * smooth(2, 40, d) * (1 - 0.6 * smooth(90, 145, d));
      // sea bed stays sea bed
      if (sea) h = Math.min(h, hEdge - d * 0.06);
      const k = (r * count + i) * 3;
      pos[k] = p.x + p.nx * d;
      pos[k + 1] = h;
      pos[k + 2] = p.z + p.nz * d;
    }
  }
  const index: number[] = [];
  for (let r = 0; r < rows - 1; r++) {
    for (let i = 0; i < count; i++) {
      const a = r * count + i;
      const b = r * count + ((i + 1) % count);
      const c = a + count;
      const d = b + count;
      // counter-clockwise seen from above, so the face normals point up
      index.push(a, b, c, b, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  // the first row shares the terrain's own edge: keep the lighting continuous across the seam
  const nrm = geo.getAttribute("normal") as THREE.BufferAttribute;
  for (let i = 0; i < count; i++) {
    const p = ring[i];
    const dx = inset(p, 0, { nx: 1, nz: 0 }) - inset({ x: p.x - 1.5, z: p.z }, 0, p);
    const dz = inset(p, 0, { nx: 0, nz: 1 }) - inset({ x: p.x, z: p.z - 1.5 }, 0, p);
    const n = new THREE.Vector3(-dx / 1.5, 1, -dz / 1.5).normalize();
    const cur = new THREE.Vector3(nrm.getX(i), nrm.getY(i), nrm.getZ(i));
    cur.lerp(n, 0.7).normalize();
    nrm.setXYZ(i, cur.x, cur.y, cur.z);
  }
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = "realistic-terrain-apron";
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  return {
    mesh,
    scatter(n, rnd) {
      const out: { x: number; y: number; z: number; out: number }[] = [];
      const far = ROWS[rows - 1];
      for (let k = 0; k < n; k++) {
        const f = rnd() * count;
        const i = Math.floor(f) % count;
        const j = (i + 1) % count;
        const t = f - Math.floor(f);
        const d = 5 + rnd() * (far - 8);
        let r = 0;
        while (r < rows - 2 && ROWS[r + 1] < d) r++;
        const v = (d - ROWS[r]) / (ROWS[r + 1] - ROWS[r]);
        const at = (row: number, col: number, c: number): number => pos[(row * count + col) * 3 + c];
        const mix = (c: number): number => (at(r, i, c) * (1 - t) + at(r, j, c) * t) * (1 - v) + (at(r + 1, i, c) * (1 - t) + at(r + 1, j, c) * t) * v;
        out.push({ x: mix(0), y: mix(1), z: mix(2), out: d });
      }
      return out;
    },
    dispose() {
      geo.dispose();
    },
  };
}
