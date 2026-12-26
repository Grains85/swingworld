import * as THREE from "three";

// ============================================================================
// Per-hole ground data shared by the terrain splat shader, the 3D grass and the
// water: a height map plus continuous surface fields (signed distances rather
// than masks, so edges stay razor sharp at any distance).
// ============================================================================

export type GroundMetrics = {
  /** Signed distance (m) to the mown fairway edge. Negative inside. */
  fairwaySd: number;
  /** Normalised distance to the green (<= 1 is on the putting surface). */
  greenNorm: number;
  /** Smallest normalised bunker distance (<= 1 is sand). */
  bunkerNorm: number;
  /** Signed distance (m) to the tee box rectangle. Negative inside. */
  teeSd: number;
  /** Smallest normalised water hazard distance (<= 1 is water). */
  waterNorm: number;
};

export type RealisticGroundData = {
  /** minX, minZ, 1/width, 1/depth */
  rect: THREE.Vector4;
  /** uv = world.xz * xy + zw gives height map uv aligned with the terrain vertices */
  heightUv: THREE.Vector4;
  heightTex: THREE.DataTexture;
  heightBase: number;
  splatA: THREE.DataTexture;
  splatB: THREE.DataTexture;
  waterLevel: number;
  hasWater: boolean;
  fringeNorm: number;
  /** 1 = autumn (leaf litter, yellowed blades), 0 = summer */
  autumn: number;
  stripeDir: THREE.Vector2;
  /** CPU height lookup: the very triangles the mesh is drawn with. */
  heightAt(x: number, z: number): number;
  metricsAt(x: number, z: number, out: GroundMetrics): GroundMetrics;
  /** Rasterise tree canopies into the forest-cover channel (leaf litter under trees). */
  setForestCover(trees: ReadonlyArray<{ x: number; z: number; radius: number }>): void;
  /**
   * Points on the land that carries on past the edge of the playable ground (the apron), once it is
   * built: where the woods beyond the hole can stand. `out` is how far outside the edge a point is.
   */
  outerLand?: (count: number, rnd: () => number) => { x: number; y: number; z: number; out: number }[];
  dispose(): void;
};

export type GroundDataOptions = {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** Row-major heights, gridW x gridH, covering the rect edge to edge. */
  heights: Float32Array;
  gridW: number;
  gridH: number;
  metrics: (x: number, z: number, out: GroundMetrics) => GroundMetrics;
  waterLevel: number;
  hasWater: boolean;
  fringeNorm: number;
  stripeHeading: number;
  heightBase: number;
  autumn?: boolean;
  splatRes?: number;
  /** The smallest radius (m) of any bunker or water on the hole. Given, the open ground far from everything is measured coarsely. */
  smallestHazard?: number;
};

const toHalf = THREE.DataUtils.toHalfFloat;

export function buildGroundData(o: GroundDataOptions): RealisticGroundData {
  const width = o.maxX - o.minX;
  const depth = o.maxZ - o.minZ;
  const { gridW, gridH } = o;

  const hData = new Uint16Array(gridW * gridH);
  for (let i = 0; i < hData.length; i++) hData[i] = toHalf(o.heights[i] - o.heightBase);
  const heightTex = new THREE.DataTexture(hData, gridW, gridH, THREE.RedFormat, THREE.HalfFloatType);
  heightTex.minFilter = THREE.LinearFilter;
  heightTex.magFilter = THREE.LinearFilter;
  heightTex.wrapS = THREE.ClampToEdgeWrapping;
  heightTex.wrapT = THREE.ClampToEdgeWrapping;
  heightTex.needsUpdate = true;

  const res = o.splatRes ?? 1024;
  const a = new Uint16Array(res * res * 4);
  const b = new Uint16Array(res * res * 4);
  const m: GroundMetrics = { fairwaySd: 0, greenNorm: 9, bunkerNorm: 9, teeSd: 9, waterNorm: 9 };
  const one = toHalf(1);
  const put = (k: number, fairwaySd: number, greenNorm: number, bunkerNorm: number, teeSd: number, waterNorm: number): void => {
    a[k] = toHalf(Math.max(-60, Math.min(60, fairwaySd)));
    a[k + 1] = toHalf(Math.min(8, greenNorm));
    a[k + 2] = toHalf(Math.min(8, bunkerNorm));
    a[k + 3] = toHalf(Math.max(-20, Math.min(20, teeSd)));
    b[k + 1] = toHalf(Math.min(8, waterNorm));
    b[k + 3] = one;
  };
  // Most of a hole's ground is nowhere near anything: deep rough well outside the first cut, or the
  // middle of the fairway, with no green, sand, water or tee within reach. Out there the fields are
  // plain distances that nothing in the picture reads closely, so they are measured at every fourth
  // texel and filled in between; wherever any corner of such a block is near something, every texel
  // of it is measured as before. (A million measurements a hole was most of the wait between holes.)
  const STEP = 4;
  const cellM = (STEP * Math.SQRT2 * Math.max(width, depth)) / res;
  // a hazard smaller than a block could sit between its corners: "near" reaches far enough to see it
  const nearHazard = o.smallestHazard === undefined ? Infinity : 3 + cellM / (0.78 * Math.max(0.5, o.smallestHazard));
  if (res % STEP === 0 && nearHazard < 8 && cellM < 6) {
    const cres = res / STEP + 1;
    const field = new Float32Array(cres * cres * 5);
    const open = new Uint8Array(cres * cres);
    for (let cj = 0; cj < cres; cj++) {
      const z = o.minZ + ((cj * STEP + 0.5) / res) * depth;
      for (let ci = 0; ci < cres; ci++) {
        const x = o.minX + ((ci * STEP + 0.5) / res) * width;
        o.metrics(x, z, m);
        const n = cj * cres + ci;
        field[n * 5] = m.fairwaySd;
        field[n * 5 + 1] = m.greenNorm;
        field[n * 5 + 2] = m.bunkerNorm;
        field[n * 5 + 3] = m.teeSd;
        field[n * 5 + 4] = m.waterNorm;
        // 1: open rough, 2: open fairway (a block is filled in only if its corners are all the one or all the other)
        const clear = m.greenNorm > 3 && m.bunkerNorm > nearHazard && m.waterNorm > nearHazard && m.teeSd > 8;
        open[n] = !clear ? 0 : m.fairwaySd > 34 ? 1 : m.fairwaySd < -12 ? 2 : 0;
      }
    }
    for (let cj = 0; cj < cres - 1; cj++) {
      for (let ci = 0; ci < cres - 1; ci++) {
        const n00 = cj * cres + ci;
        const n10 = n00 + 1;
        const n01 = n00 + cres;
        const n11 = n01 + 1;
        const filled = open[n00] !== 0 && open[n00] === open[n10] && open[n00] === open[n01] && open[n00] === open[n11];
        for (let dj = 0; dj < STEP; dj++) {
          const j = cj * STEP + dj;
          const fy = dj / STEP;
          for (let di = 0; di < STEP; di++) {
            const i = ci * STEP + di;
            const k = (j * res + i) * 4;
            if (filled) {
              const fx = di / STEP;
              const w00 = (1 - fx) * (1 - fy);
              const w10 = fx * (1 - fy);
              const w01 = (1 - fx) * fy;
              const w11 = fx * fy;
              put(
                k,
                field[n00 * 5] * w00 + field[n10 * 5] * w10 + field[n01 * 5] * w01 + field[n11 * 5] * w11,
                field[n00 * 5 + 1] * w00 + field[n10 * 5 + 1] * w10 + field[n01 * 5 + 1] * w01 + field[n11 * 5 + 1] * w11,
                field[n00 * 5 + 2] * w00 + field[n10 * 5 + 2] * w10 + field[n01 * 5 + 2] * w01 + field[n11 * 5 + 2] * w11,
                field[n00 * 5 + 3] * w00 + field[n10 * 5 + 3] * w10 + field[n01 * 5 + 3] * w01 + field[n11 * 5 + 3] * w11,
                field[n00 * 5 + 4] * w00 + field[n10 * 5 + 4] * w10 + field[n01 * 5 + 4] * w01 + field[n11 * 5 + 4] * w11,
              );
            } else if (di === 0 && dj === 0) {
              put(k, field[n00 * 5], field[n00 * 5 + 1], field[n00 * 5 + 2], field[n00 * 5 + 3], field[n00 * 5 + 4]);
            } else {
              o.metrics(o.minX + ((i + 0.5) / res) * width, o.minZ + ((j + 0.5) / res) * depth, m);
              put(k, m.fairwaySd, m.greenNorm, m.bunkerNorm, m.teeSd, m.waterNorm);
            }
          }
        }
      }
    }
  } else {
    for (let j = 0; j < res; j++) {
      const z = o.minZ + ((j + 0.5) / res) * depth;
      for (let i = 0; i < res; i++) {
        const x = o.minX + ((i + 0.5) / res) * width;
        o.metrics(x, z, m);
        put((j * res + i) * 4, m.fairwaySd, m.greenNorm, m.bunkerNorm, m.teeSd, m.waterNorm);
      }
    }
  }
  const mk = (data: Uint16Array): THREE.DataTexture => {
    const t = new THREE.DataTexture(data, res, res, THREE.RGBAFormat, THREE.HalfFloatType);
    t.minFilter = THREE.LinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.wrapS = THREE.ClampToEdgeWrapping;
    t.wrapT = THREE.ClampToEdgeWrapping;
    t.needsUpdate = true;
    return t;
  };
  const splatA = mk(a);
  const splatB = mk(b);

  const heightAt = (x: number, z: number): number => {
    const fx = Math.max(0, Math.min(gridW - 1.001, ((x - o.minX) / width) * (gridW - 1)));
    const fz = Math.max(0, Math.min(gridH - 1.001, ((z - o.minZ) / depth) * (gridH - 1)));
    const ix = Math.floor(fx);
    const iz = Math.floor(fz);
    const tx = fx - ix;
    const tz = fz - iz;
    const h00 = o.heights[iz * gridW + ix];
    const h10 = o.heights[iz * gridW + ix + 1];
    const h01 = o.heights[(iz + 1) * gridW + ix];
    const h11 = o.heights[(iz + 1) * gridW + ix + 1];
    // (a cell of the mesh is two triangles, not a curved patch: across a bunker's rim the two differ by
    //  some centimetres, enough for the ground to show through what is laid on it)
    return tx + tz <= 1 ? h00 + (h10 - h00) * tx + (h01 - h00) * tz : h11 + (h01 - h11) * (1 - tx) + (h10 - h11) * (1 - tz);
  };

  return {
    rect: new THREE.Vector4(o.minX, o.minZ, 1 / width, 1 / depth),
    heightUv: new THREE.Vector4(
      (gridW - 1) / gridW / width,
      (gridH - 1) / gridH / depth,
      0.5 / gridW - (o.minX * (gridW - 1)) / gridW / width,
      0.5 / gridH - (o.minZ * (gridH - 1)) / gridH / depth,
    ),
    heightTex,
    heightBase: o.heightBase,
    splatA,
    splatB,
    waterLevel: o.waterLevel,
    hasWater: o.hasWater,
    fringeNorm: o.fringeNorm,
    autumn: o.autumn === false ? 0 : 1,
    // mowing bands run along the line of play: the pattern varies across the fairway
    stripeDir: new THREE.Vector2(Math.cos(o.stripeHeading), Math.sin(o.stripeHeading)),
    heightAt,
    metricsAt: o.metrics,
    setForestCover(trees) {
      const g = 256;
      const grid = new Float32Array(g * g);
      for (const t of trees) {
        const cx = ((t.x - o.minX) / width) * g;
        const cz = ((t.z - o.minZ) / depth) * g;
        const rx = Math.max(1.2, (t.radius / width) * g);
        const rz = Math.max(1.2, (t.radius / depth) * g);
        const x0 = Math.max(0, Math.floor(cx - rx * 1.6));
        const x1 = Math.min(g - 1, Math.ceil(cx + rx * 1.6));
        const z0 = Math.max(0, Math.floor(cz - rz * 1.6));
        const z1 = Math.min(g - 1, Math.ceil(cz + rz * 1.6));
        for (let z = z0; z <= z1; z++) {
          for (let x = x0; x <= x1; x++) {
            const d = Math.hypot((x + 0.5 - cx) / rx, (z + 0.5 - cz) / rz);
            const v = Math.max(0, 1 - d / 1.6);
            const i = z * g + x;
            grid[i] = Math.min(1.5, grid[i] + v * v * 0.9);
          }
        }
      }
      for (let j = 0; j < res; j++) {
        const gz = Math.min(g - 1.001, Math.max(0, ((j + 0.5) / res) * g - 0.5));
        const iz = Math.floor(gz);
        const tz = gz - iz;
        for (let i = 0; i < res; i++) {
          const gx = Math.min(g - 1.001, Math.max(0, ((i + 0.5) / res) * g - 0.5));
          const ix = Math.floor(gx);
          const tx = gx - ix;
          const v =
            (grid[iz * g + ix] * (1 - tx) + grid[iz * g + ix + 1] * tx) * (1 - tz) +
            (grid[(iz + 1) * g + ix] * (1 - tx) + grid[(iz + 1) * g + ix + 1] * tx) * tz;
          b[(j * res + i) * 4] = toHalf(Math.min(1, v));
        }
      }
      // Soft contact shade around every trunk (blue channel): trees sit in the ground instead of on it.
      const trunk = new Float32Array(res * res);
      for (const t of trees) {
        if (t.radius < 1.1) continue;
        const rM = Math.min(1.7, 0.55 + t.radius * 0.25);
        const cx = ((t.x - o.minX) / width) * res;
        const cz = ((t.z - o.minZ) / depth) * res;
        const rx = Math.max(1.5, (rM / width) * res);
        const rz = Math.max(1.5, (rM / depth) * res);
        const x0 = Math.max(0, Math.floor(cx - rx));
        const x1 = Math.min(res - 1, Math.ceil(cx + rx));
        const z0 = Math.max(0, Math.floor(cz - rz));
        const z1 = Math.min(res - 1, Math.ceil(cz + rz));
        for (let z = z0; z <= z1; z++) {
          for (let x = x0; x <= x1; x++) {
            const d = Math.hypot((x + 0.5 - cx) / rx, (z + 0.5 - cz) / rz);
            if (d >= 1) continue;
            const v = (1 - d * d) * (1 - d * d);
            const i = z * res + x;
            if (v > trunk[i]) trunk[i] = v;
          }
        }
      }
      for (let i = 0; i < trunk.length; i++) b[i * 4 + 2] = toHalf(trunk[i]);
      splatB.needsUpdate = true;
    },
    dispose() {
      heightTex.dispose();
      splatA.dispose();
      splatB.dispose();
    },
  };
}
