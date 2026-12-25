import * as THREE from "three";
import type { GroundMetrics, RealisticGroundData } from "./groundData";

// ============================================================================
// The small things a greenkeeper leaves on a course, for the Realistic look:
// red stakes round the water (a penalty area is staked), a rake lying beside
// every bunker, and the distance posts at the fairway's edge 200, 150 and
// 100 m from the green (blue, white, red). Purely visual: nothing here has a
// collider. All of it is one mesh of painted parts.
// ============================================================================

export type CourseFurnitureOptions = {
  bunkers: readonly { x: number; z: number; rx: number; rz: number }[];
  water: readonly { x: number; z: number; rx: number; rz: number; kind?: string }[];
  /** The line of play from tee to green: points and unit tangents. */
  centreline: readonly { x: number; z: number; tx: number; tz: number }[];
  seed: number;
};

export type CourseFurnitureHandle = { group: THREE.Group; dispose(): void };

export function buildRealisticCourseFurniture(ground: RealisticGroundData, opts: CourseFurnitureOptions): CourseFurnitureHandle {
  const group = new THREE.Group();
  group.name = "realistic-course-furniture";
  let s = Math.max(1, Math.floor(opts.seed * 7919) % 2147483647);
  const rnd = (): number => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  const m: GroundMetrics = { fairwaySd: 0, greenNorm: 9, bunkerNorm: 9, teeSd: 9, waterNorm: 9 };
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const v = new THREE.Vector3();
  const n3 = new THREE.Matrix3();
  /** Adds a part: a geometry placed by `mat`, painted `c` (linear rgb). */
  const part = (geo: THREE.BufferGeometry, mat: THREE.Matrix4, c: readonly [number, number, number]): void => {
    const p = geo.getAttribute("position") as THREE.BufferAttribute;
    const nn = geo.getAttribute("normal") as THREE.BufferAttribute;
    const base = pos.length / 3;
    n3.getNormalMatrix(mat);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(mat);
      pos.push(v.x, v.y, v.z);
      v.fromBufferAttribute(nn, i).applyMatrix3(n3).normalize();
      nor.push(v.x, v.y, v.z);
      col.push(c[0], c[1], c[2]);
    }
    const ix = geo.getIndex();
    if (ix) for (let i = 0; i < ix.count; i++) idx.push(base + ix.getX(i));
    else for (let i = 0; i < p.count; i++) idx.push(base + i);
  };
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const unitCyl = new THREE.CylinderGeometry(1, 1, 1, 8);
  const mat4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const place = (x: number, y: number, z: number, rx: number, ry: number, rz: number, sx: number, sy: number, sz: number): THREE.Matrix4 => {
    e.set(rx, ry, rz, "YXZ");
    q.setFromEuler(e);
    return mat4.compose(v.set(x, y, z).clone(), q, new THREE.Vector3(sx, sy, sz));
  };
  /** From (cx, cz) outwards along `a`: the first point where `ok` holds, or null. */
  const march = (cx: number, cz: number, a: number, from: number, to: number, ok: () => boolean): [number, number] | null => {
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    for (let r = from; r <= to; r += 0.4) {
      ground.metricsAt(cx + dx * r, cz + dz * r, m);
      if (ok()) return [cx + dx * r, cz + dz * r];
    }
    return null;
  };

  // ---- red stakes round the water, a dozen metres apart ----
  const RED: [number, number, number] = [0.42, 0.028, 0.022];
  for (const w of opts.water) {
    if (w.kind === "chasm" || w.kind === "lava" || w.kind === "bay") continue;
    const reach = Math.max(w.rx, w.rz);
    const perimeter = 2 * Math.PI * Math.sqrt((w.rx * w.rx + w.rz * w.rz) / 2);
    const count = Math.max(4, Math.min(40, Math.round(perimeter / 13)));
    const a0 = rnd() * Math.PI * 2;
    for (let k = 0; k < count; k++) {
      const a = a0 + ((k + (rnd() - 0.5) * 0.3) / count) * Math.PI * 2;
      const at = march(w.x, w.z, a, 0, reach * 1.9 + 6, () => m.waterNorm >= 1.07);
      if (!at) continue;
      ground.metricsAt(at[0], at[1], m);
      if (m.greenNorm < 1.2 || m.bunkerNorm < 1.2 || m.teeSd < 3) continue;
      const y = ground.heightAt(at[0], at[1]);
      if (ground.hasWater && y < ground.waterLevel + 0.12) continue;
      const tall = 0.62 + rnd() * 0.12;
      part(unitBox, place(at[0], y + tall / 2 - 0.05, at[1], (rnd() - 0.5) * 0.12, rnd() * 3, (rnd() - 0.5) * 0.12, 0.045, tall, 0.045), [RED[0] * (0.85 + rnd() * 0.3), RED[1], RED[2]]);
    }
  }

  // ---- a rake beside every bunker, on the side away from play ----
  const HANDLE: [number, number, number] = [0.5, 0.36, 0.05];
  const HEAD: [number, number, number] = [0.02, 0.02, 0.022];
  for (const b of opts.bunkers) {
    let best: { x: number; z: number; a: number; score: number } | null = null;
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2 + rnd() * 0.2;
      const at = march(b.x, b.z, a, 0, Math.max(b.rx, b.rz) * 1.8 + 5, () => m.bunkerNorm >= 1.16);
      if (!at) continue;
      ground.metricsAt(at[0], at[1], m);
      if (m.greenNorm < 1.3 || m.waterNorm < 1.15 || m.teeSd < 3 || m.fairwaySd < 0.5) continue;
      const score = Math.min(14, m.fairwaySd) + rnd() * 3;
      if (!best || score > best.score) best = { x: at[0], z: at[1], a, score };
    }
    if (!best) continue;
    // laid along the edge of the sand, the head towards it, tines down
    const ry = -best.a + Math.PI / 2 + (rnd() - 0.5) * 0.7;
    const y = ground.heightAt(best.x, best.z) + 0.035;
    const cx = Math.cos(-ry);
    const sx = Math.sin(-ry);
    const along = (d: number): [number, number] => [best!.x + cx * d, best!.z + sx * d];
    const [hx, hz] = along(0);
    part(unitCyl, place(hx, y, hz, 0, ry, Math.PI / 2, 0.014, 1.7, 0.014), HANDLE);
    const [tx, tz] = along(0.85);
    part(unitBox, place(tx, y, tz, 0, ry, 0, 0.035, 0.03, 0.62), HEAD);
    for (let t = 0; t < 11; t++) {
      const off = (t / 10 - 0.5) * 0.58;
      part(unitBox, place(tx - sx * off, y - 0.02, tz + cx * off, 0, ry, 0, 0.012, 0.05, 0.012), HEAD);
    }
  }

  // ---- distance posts at the fairway's edge: 200 blue, 150 white, 100 red ----
  const line = opts.centreline;
  if (line.length > 4) {
    const fromGreen = new Float32Array(line.length);
    for (let i = line.length - 2; i >= 0; i--) fromGreen[i] = fromGreen[i + 1] + Math.hypot(line[i + 1].x - line[i].x, line[i + 1].z - line[i].z);
    const length = fromGreen[0];
    const posts: [number, [number, number, number]][] = [
      [200, [0.02, 0.07, 0.36]],
      [150, [0.62, 0.62, 0.58]],
      [100, [0.42, 0.028, 0.022]],
    ];
    for (const [d, c] of posts) {
      if (length < d + 45) continue;
      let i = 0;
      while (i < line.length - 1 && fromGreen[i + 1] > d) i++;
      const p = line[i];
      for (const side of [-1, 1]) {
        const a = Math.atan2(p.tx * side, -p.tz * side);
        const at = march(p.x, p.z, a, 2, 55, () => m.fairwaySd > 1.2);
        if (!at) continue;
        ground.metricsAt(at[0], at[1], m);
        if (m.bunkerNorm < 1.25 || m.waterNorm < 1.15 || m.greenNorm < 1.4) continue;
        const y = ground.heightAt(at[0], at[1]);
        part(unitCyl, place(at[0], y + 0.42, at[1], 0, 0, 0, 0.045, 0.95, 0.045), c);
        part(unitCyl, place(at[0], y + 0.9, at[1], 0, 0, 0, 0.05, 0.04, 0.05), [0.03, 0.03, 0.03]);
      }
    }
  }
  unitBox.dispose();
  unitCyl.dispose();

  const disposables: { dispose(): void }[] = [];
  if (pos.length > 0) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.62 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    disposables.push(geo, mat);
  }
  return {
    group,
    dispose(): void {
      for (const d of disposables) d.dispose();
    },
  };
}
