import * as THREE from "three";
import { cutoutTextureFromCanvas } from "./cutoutTexture";
import type { GroundMetrics, RealisticGroundData } from "./groundData";
import { realisticView } from "./viewState";

// ============================================================================
// Reed beds at the water's edge, for the Realistic look.
//
// A pond's bank was the same all the way round. Now reed stands in the shallows
// along parts of it: beds some metres long with open bank between, two or three
// clumps deep, tallest in the middle of a bed; common reed with its plumes in
// most, bulrush with its brown heads in some. Green in summer, straw in autumn.
// Only on the side away from the mown fairway (the water stays open to the
// player), clear of greens, sand and tees, and never deeper than a reed stands.
//
// One clump is three crossed cards; all the clumps of a hole are one instanced
// mesh, lit as the ground they stand on, bending in the wind. No colliders.
// ============================================================================

export type ReedOptions = {
  water: readonly { x: number; z: number; rx: number; rz: number; kind?: string }[];
  seed: number;
};

export type RealisticReeds = { group: THREE.Group; count: number; dispose(): void };

const atlases: (THREE.Texture | null | undefined)[] = [undefined, undefined];

/** Two clumps side by side: common reed (stems, blades, plumes) and bulrush (strap leaves, brown heads). */
function getReedAtlas(autumn: boolean): THREE.Texture | null {
  const slot = autumn ? 1 : 0;
  if (atlases[slot] !== undefined) return atlases[slot] ?? null;
  if (typeof document === "undefined" || typeof document.createElement !== "function") return (atlases[slot] = null);
  const c = document.createElement("canvas");
  if (!c || typeof c.getContext !== "function") return (atlases[slot] = null);
  const CW = 256;
  const CH = 512;
  c.width = CW * 2;
  c.height = CH;
  const ctx = c.getContext("2d");
  if (!ctx) return (atlases[slot] = null);
  ctx.clearRect(0, 0, c.width, c.height);
  let seed = autumn ? 77123 : 40951;
  const rnd = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const pick = (list: string[]): string => list[Math.floor(rnd() * list.length) % list.length];
  const stems = autumn ? ["#a8915a", "#9c8650", "#b39d66", "#8f7a48"] : ["#55702f", "#4a6529", "#607a36", "#516b2c"];
  const blades = autumn ? ["#ab975c", "#9a8449", "#b8a36a", "#857240"] : ["#4b6a28", "#577530", "#638038", "#436124"];
  const straw = ["#a89660", "#978450", "#b5a36e"];
  const plumes = autumn ? ["#a58a66", "#b79c78", "#927654"] : ["#6e5248", "#7d6052", "#8a6e5a"];
  ctx.lineCap = "round";
  /** A stem from the foot to (tx, ty), leaning; returns points along it. */
  const stem = (fx: number, tx: number, ty: number, w: number): [number, number][] => {
    const pts: [number, number][] = [];
    const mx = fx + (tx - fx) * 0.25;
    ctx.strokeStyle = pick(stems);
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(fx, CH);
    ctx.quadraticCurveTo(mx, (CH + ty) / 2, tx, ty);
    ctx.stroke();
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const a = (1 - t) * (1 - t);
      const b = 2 * (1 - t) * t;
      const d = t * t;
      pts.push([a * fx + b * mx + d * tx, a * CH + b * ((CH + ty) / 2) + d * ty]);
    }
    return pts;
  };
  /** A long narrow blade from (x, y), `len` long, leaving at `ang` (0 = up) and drooping. */
  const blade = (x: number, y: number, len: number, ang: number, w: number, dry = false): void => {
    const dx = Math.sin(ang);
    const dy = -Math.cos(ang);
    const ex = x + dx * len;
    const ey = y + dy * len + len * 0.22 * Math.abs(dx);
    const cx = x + dx * len * 0.55;
    const cy = y + dy * len * 0.75;
    ctx.fillStyle = dry ? pick(straw) : pick(blades);
    ctx.beginPath();
    ctx.moveTo(x - dy * w * 0.5, y + dx * w * 0.5);
    ctx.quadraticCurveTo(cx - dy * w * 0.5, cy + dx * w * 0.5, ex, ey);
    ctx.quadraticCurveTo(cx + dy * w * 0.5, cy - dx * w * 0.5, x + dy * w * 0.5, y - dx * w * 0.5);
    ctx.closePath();
    ctx.fill();
  };
  // ---- common reed ----
  for (let i = 0; i < 11; i++) {
    const fx = CW * (0.16 + 0.68 * ((i + rnd() * 0.8) / 11));
    const lean = (fx - CW / 2) * 0.42 + (rnd() - 0.5) * 34;
    const ty = 46 + rnd() * 120;
    const tx = Math.max(16, Math.min(CW - 16, fx + lean));
    const pts = stem(fx, tx, ty, 3.4);
    const n = 5 + Math.floor(rnd() * 3);
    for (let k = 0; k < n; k++) {
      const [px, py] = pts[2 + Math.floor(((k + rnd() * 0.6) / n) * 7)];
      const side = k % 2 === 0 ? 1 : -1;
      blade(px, py, 70 + rnd() * 60, side * (0.45 + rnd() * 0.5), 9 + rnd() * 4, rnd() < 0.1);
    }
    // the plume: a loose feathery head, hanging to one side
    const hang = lean >= 0 ? 1 : -1;
    for (let k = 0; k < 26; k++) {
      const t = rnd();
      ctx.strokeStyle = pick(plumes);
      ctx.lineWidth = 2.2 + rnd() * 2.2;
      ctx.beginPath();
      const bx = tx + hang * t * 8;
      const by = ty + 26 - t * 62;
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + hang * (5 + rnd() * 13) + (rnd() - 0.5) * 7, by - 5 - rnd() * 13);
      ctx.stroke();
    }
  }
  // ---- bulrush ----
  for (let i = 0; i < 8; i++) {
    const fx = CW + CW * (0.2 + 0.6 * ((i + rnd() * 0.8) / 8));
    const lean = (fx - CW * 1.5) * 0.3 + (rnd() - 0.5) * 22;
    // strap leaves, taller than the heads
    for (let k = 0; k < 4; k++) blade(fx + (rnd() - 0.5) * 14, CH, 190 + rnd() * rnd() * 290, (lean / 300) * 1.4 + (rnd() - 0.5) * 0.5, 10 + rnd() * 4, rnd() < 0.14);
    const ty = 120 + rnd() * 110;
    const tx = Math.max(CW + 14, Math.min(CW * 2 - 14, fx + lean));
    stem(fx, tx, ty, 3.2);
    // the head: a brown cylinder on the stem, a bare spike above it
    const ang = Math.atan2(tx - fx, CH - ty) * 0.5;
    ctx.save();
    ctx.translate(tx, ty);
    ctx.rotate(ang);
    ctx.fillStyle = autumn ? "#4d3423" : "#4a2f1d";
    ctx.beginPath();
    if (typeof ctx.roundRect === "function") ctx.roundRect(-6.5, 0, 13, 62, 6.5);
    else ctx.rect(-6.5, 0, 13, 62);
    ctx.fill();
    ctx.fillStyle = autumn ? "#6a4a32" : "#62412a";
    ctx.fillRect(-6.5 + 2, 6, 3.4, 50);
    ctx.strokeStyle = pick(stems);
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -26);
    ctx.stroke();
    ctx.restore();
  }
  // darker at the foot, where the stems stand close and the light does not reach
  ctx.globalCompositeOperation = "source-atop";
  const g = ctx.createLinearGradient(0, CH, 0, CH * 0.42);
  g.addColorStop(0, "rgba(14,18,8,0.5)");
  g.addColorStop(1, "rgba(14,18,8,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, c.width, CH);
  ctx.globalCompositeOperation = "source-over";
  const tex = cutoutTextureFromCanvas(c, ctx);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return (atlases[slot] = tex);
}

/** Reed beds round the ponds and streams of one hole, or null when there is nowhere for them to stand. */
export function buildRealisticReeds(ground: RealisticGroundData, opts: ReedOptions): RealisticReeds | null {
  if (!ground.hasWater) return null;
  const autumn = ground.autumn > 0.5;
  let s = Math.max(1, Math.floor(opts.seed * 7919) % 2147483647);
  const rnd = (): number => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  const hash1 = (n: number): number => {
    const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return v - Math.floor(v);
  };
  const noise1 = (x: number): number => {
    const i = Math.floor(x);
    const f = x - i;
    const u = f * f * (3 - 2 * f);
    return hash1(i) * (1 - u) + hash1(i + 1) * u;
  };
  const smooth = (a: number, b: number, x: number): number => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const m: GroundMetrics = { fairwaySd: 0, greenNorm: 9, bunkerNorm: 9, teeSd: 9, waterNorm: 9 };
  const level = ground.waterLevel;
  // x, y, z, yaw, width, height, cell, phase, tint
  const clumps: number[] = [];
  const MAX = 2600;
  for (const w of opts.water) {
    if (w.kind === "chasm" || w.kind === "lava" || w.kind === "bay") continue;
    const reach = Math.max(w.rx, w.rz);
    const perimeter = 2 * Math.PI * Math.sqrt((w.rx * w.rx + w.rz * w.rz) / 2);
    const steps = Math.max(24, Math.min(900, Math.round(perimeter / 0.5)));
    const bedSeed = rnd() * 100;
    // (a hazard with no water standing in it has no reed)
    if (ground.heightAt(w.x, w.z) >= level) continue;
    for (let k = 0; k < steps && clumps.length < MAX * 9; k++) {
      const a = ((k + rnd() * 0.8) / steps) * Math.PI * 2;
      const along = (a / (Math.PI * 2)) * perimeter;
      // beds: some metres of reed, then open bank
      const bed = noise1(along * 0.085 + bedSeed) * 0.7 + noise1(along * 0.31 + bedSeed * 1.7) * 0.3;
      const strength = smooth(0.5, 0.68, bed);
      if (strength < 0.03) continue;
      const dx = Math.cos(a);
      const dz = Math.sin(a);
      // the waterline along this ray: where the ground comes up through the water
      let line = -1;
      for (let r = 0.4; r <= reach * 1.9 + 6; r += 0.2) {
        if (ground.heightAt(w.x + dx * r, w.z + dz * r) >= level) {
          line = r;
          break;
        }
      }
      if (line < 0) continue;
      const bulrush = noise1(along * 0.05 + bedSeed * 3.1) > 0.7;
      const rows = 1 + Math.floor(strength * 2.3 + rnd() * 0.9);
      for (let row = 0; row < rows; row++) {
        // out into the shallows from the waterline, a hand's breadth onto the bank at most
        const d = 0.15 - rnd() * (0.5 + 0.95 * strength);
        const side = (rnd() - 0.5) * 0.5;
        const x = w.x + dx * (line + d) - dz * side;
        const z = w.z + dz * (line + d) + dx * side;
        const y = ground.heightAt(x, z);
        if (y < level - 0.5 || y > level + 0.3) continue;
        ground.metricsAt(x, z, m);
        if (m.greenNorm < 1.5 || m.bunkerNorm < 1.25 || m.teeSd < 6 || m.fairwaySd < 8) continue;
        // (taller in the middle of a bed and at the bank, lower at its ends and out in the water)
        const tall = (1.05 + rnd() * 1.35) * (0.55 + 0.45 * strength) * (1 + Math.min(0, d) * 0.22) * (bulrush ? 0.86 : 1.22);
        clumps.push(x, Math.max(y, level - 0.12) - 0.04, z, rnd() * Math.PI, (0.95 + rnd() * 0.5) * (0.75 + 0.25 * strength), tall, bulrush ? 1 : 0, rnd(), rnd());
      }
    }
  }
  const count = Math.min(MAX, Math.floor(clumps.length / 9));
  if (count === 0) return null;
  const map = getReedAtlas(autumn);
  if (!map) return null;

  // three cards crossed at 60 degrees: x across (-0.5..0.5), y up (0..1)
  const pos: number[] = [];
  const nor: number[] = [];
  const uvs: number[] = [];
  const idx: number[] = [];
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI;
    const cx = Math.cos(a) * 0.5;
    const cz = Math.sin(a) * 0.5;
    const base = pos.length / 3;
    pos.push(-cx, 0, -cz, cx, 0, cz, cx, 1, cz, -cx, 1, -cz);
    nor.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
    uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  const reedAttr = new Float32Array(count * 3);
  geo.setAttribute("aReed", new THREE.InstancedBufferAttribute(reedAttr, 3));

  const uniforms = {
    uReedTime: { value: 0 },
    uReedWind: { value: new THREE.Vector3(0.8, 0.6, 0.5) },
  };
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, map, alphaTest: 0.4, alphaToCoverage: true, side: THREE.DoubleSide });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        attribute vec3 aReed;
        uniform float uReedTime;
        uniform vec3 uReedWind;
        varying vec2 vReedUv;`,
      )
      .replace(
        "#include <begin_vertex>",
        `vec3 transformed = vec3(position);
        vReedUv = vec2((aReed.x + uv.x) * 0.5, uv.y);
        {
          // bends with the wind from the foot up, a gust passing along the bed
          vec2 foot = vec2(0.0);
          #ifdef USE_INSTANCING
            foot = instanceMatrix[3].xz;
          #endif
          float ph = aReed.y * 6.28 + foot.x * 0.21 + foot.y * 0.17;
          float gust = sin(uReedTime * 1.3 + ph) * 0.6 + sin(uReedTime * 2.9 + ph * 1.7) * 0.4;
          float bend = (0.03 + 0.1 * uReedWind.z) * (0.5 + 0.5 * gust) * position.y * position.y;
          // (the wind's direction in the clump's own turned frame)
          float cy = cos(aReed.z);
          float sy = sin(aReed.z);
          vec2 localWind = vec2(uReedWind.x * cy - uReedWind.y * sy, uReedWind.x * sy + uReedWind.y * cy);
          transformed.xz += localWind * bend;
        }`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vReedUv;")
      .replace("#include <map_fragment>", "vec4 sampledDiffuseColor = texture2D(map, vReedUv);\ndiffuseColor *= sampledDiffuseColor;")
      // (lit as the ground it stands on from either side: the back of a card is not in the dark)
      .replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\nnormal = normalize(vNormal);");
  };
  mat.customProgramCacheKey = () => "realistic-reeds-v1";

  const mesh = new THREE.InstancedMesh(geo, mat, count);
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const o = i * 9;
    dummy.position.set(clumps[o], clumps[o + 1], clumps[o + 2]);
    dummy.rotation.set(0, clumps[o + 3], 0);
    dummy.scale.set(clumps[o + 4], clumps[o + 5], clumps[o + 4]);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    reedAttr[i * 3] = clumps[o + 6];
    reedAttr[i * 3 + 1] = clumps[o + 7];
    reedAttr[i * 3 + 2] = clumps[o + 3];
    const t = clumps[o + 8];
    const t2 = (t * 7.31) % 1;
    if (autumn) tint.setRGB(0.6 + t * 0.3, 0.58 + t * 0.27, 0.52 + t * 0.24 - t2 * 0.06);
    else tint.setRGB(0.52 + t * 0.26 + t2 * 0.1, 0.6 + t * 0.26, 0.5 + t * 0.2 - t2 * 0.06);
    mesh.setColorAt(i, tint);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  const t0 = typeof performance !== "undefined" ? performance.now() : 0;
  mesh.onBeforeRender = () => {
    uniforms.uReedTime.value = ((typeof performance !== "undefined" ? performance.now() : 0) - t0) / 1000;
    uniforms.uReedWind.value.set(realisticView.windDir.x, realisticView.windDir.y, realisticView.wind);
  };
  const group = new THREE.Group();
  group.name = "realistic-reeds";
  group.add(mesh);
  return {
    group,
    count,
    dispose(): void {
      geo.dispose();
      mat.dispose();
    },
  };
}
