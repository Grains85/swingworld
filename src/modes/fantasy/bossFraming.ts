import * as THREE from "three";
import { ballOffsetNdcX } from "../../core/ballOffset";

type Area = { l: number; t: number; r: number; b: number };
type Zone = {
  worldPos: THREE.Vector3;
  outerRing: THREE.Mesh;
  badgeSprite: THREE.Sprite;
};

/** Fits the live boss and its targets into the part of the screen not covered by the HUD. */
export class BossFraming {
  private points: THREE.Vector3[] = [];
  private count = 0;
  private readonly v = new THREE.Vector3();
  private yaw = 0;
  private pitch = 0;
  private tan = Math.tan(THREE.MathUtils.degToRad(23));
  private ox = 0;
  private oy = 0;
  private snapped = false;
  private lateral = 0;

  /** Keep custom framing when the game re-applies the player's lateral ball offset. */
  install(camera: THREE.PerspectiveCamera): void {
    const base = camera.updateProjectionMatrix.bind(camera);
    camera.updateProjectionMatrix = (): void => {
      base();
      this.apply(camera);
    };
  }

  private apply(camera: THREE.PerspectiveCamera): void {
    if (!this.snapped) return;
    const e = camera.projectionMatrix.elements;
    // NDC = scale * (view / depth) - matrix offset.
    e[8] = -this.ox;
    e[9] = -this.oy;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  }

  reset(): void {
    this.snapped = false;
  }

  private add(x: number, y: number, z: number): void {
    if (this.count === this.points.length) this.points.push(new THREE.Vector3());
    this.points[this.count++]!.set(x, y, z);
  }

  update(
    camera: THREE.PerspectiveCamera,
    root: THREE.Object3D,
    zones: readonly Zone[],
    excluded: readonly (THREE.Object3D | null)[],
    hud: HTMLElement | null,
    dt: number,
    hold: boolean,
  ): void {
    const snap = !this.snapped;
    if (!(hold && this.snapped)) {
      this.count = 0;
      root.updateMatrixWorld(true);
      const walk = (o: THREE.Object3D): void => {
        if (!o.visible || excluded.includes(o)) return;
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh && !(o as THREE.Sprite).isSprite && mesh.geometry) {
          const g = mesh.geometry;
          if (!g.boundingBox) g.computeBoundingBox();
          const b = g.boundingBox;
          if (b && !b.isEmpty()) {
            for (let c = 0; c < 8; c++) {
              this.v
                .set(c & 1 ? b.max.x : b.min.x, c & 2 ? b.max.y : b.min.y, c & 4 ? b.max.z : b.min.z)
                .applyMatrix4(o.matrixWorld);
              this.add(this.v.x, this.v.y, this.v.z);
            }
          }
        }
        for (const child of o.children) walk(child);
      };
      walk(root);

      for (const z of zones) {
        const g = z.outerRing.geometry;
        if (!g.boundingBox) g.computeBoundingBox();
        const r = (g.boundingBox?.max.x ?? 0) * z.outerRing.scale.x;
        const p = z.worldPos;
        this.add(p.x - r, p.y, p.z);
        this.add(p.x + r, p.y, p.z);
        this.add(p.x, p.y - r, p.z);
        this.add(p.x, p.y + r, p.z);
        if (z.badgeSprite.visible) {
          z.badgeSprite.getWorldPosition(this.v);
          const a = this.v.clone();
          const hw = z.badgeSprite.scale.x / 2;
          const hh = z.badgeSprite.scale.y / 2;
          this.add(a.x - hw, a.y - hh, a.z);
          this.add(a.x + hw, a.y - hh, a.z);
          this.add(a.x - hw, a.y + hh, a.z);
          this.add(a.x + hw, a.y + hh, a.z);
        }
      }

      if (this.count > 0) {
        const c = camera.position;
        let y0 = Infinity, y1 = -Infinity, p0 = Infinity, p1 = -Infinity;
        for (let i = 0; i < this.count; i++) {
          const p = this.points[i]!;
          const dx = p.x - c.x, dz = c.z - p.z;
          const yaw = Math.atan2(dx, Math.max(0.01, dz));
          const pitch = Math.atan2(p.y - c.y, Math.hypot(dx, dz));
          y0 = Math.min(y0, yaw); y1 = Math.max(y1, yaw);
          p0 = Math.min(p0, pitch); p1 = Math.max(p1, pitch);
        }
        const wantYaw = (y0 + y1) / 2;
        const wantPitch = (p0 + p1) / 2;
        const k = snap ? 1 : 1 - Math.exp(-7 * dt);
        this.yaw += (wantYaw - this.yaw) * k;
        this.pitch += (wantPitch - this.pitch) * k;
        camera.rotation.set(this.pitch, -this.yaw, 0, "YXZ");
        camera.updateMatrixWorld(true);

        let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
        for (let i = 0; i < this.count; i++) {
          this.v.copy(this.points[i]!).applyMatrix4(camera.matrixWorldInverse);
          const depth = Math.max(camera.near, -this.v.z);
          const u = this.v.x / depth, v = this.v.y / depth;
          u0 = Math.min(u0, u); u1 = Math.max(u1, u);
          v0 = Math.min(v0, v); v1 = Math.max(v1, v);
        }

        const W = typeof window !== "undefined" ? Math.max(1, window.innerWidth) : 1280;
        const H = typeof window !== "undefined" ? Math.max(1, window.innerHeight) : 720;
        const rect = (selector: string): Area | null => {
          const el = hud?.querySelector(selector);
          if (!el) return null;
          const r = el.getBoundingClientRect();
          if (r.width <= 0 || r.height <= 0) return null;
          return { l: r.left / W, t: r.top / H, r: r.right / W, b: r.bottom / H };
        };
        const bar = rect("[data-bb-boss-bar]");
        const left = rect(".bb-top-left");
        const right = rect(".bb-zone-card");
        const tele = rect(".bb-telemetry");
        const gx = 8 / W, gy = 10 / H;
        const top = (bar?.b ?? 0.2) + gy;
        const bottom = Math.max(top + 0.3, Math.min(0.96, (tele?.t ?? 0.9) - gy));
        const full: Area = { l: 0.02, t: top, r: 0.98, b: bottom };
        const aspect = camera.aspect;
        const required = (a: Area): number =>
          Math.max(
            (v1 - v0) / Math.max(0.1, 2 * (a.b - a.t)),
            (u1 - u0) / (aspect * Math.max(0.1, 2 * (a.r - a.l))),
            Math.tan(THREE.MathUtils.degToRad(20)),
          );

        const panels = [left, right].filter((a): a is Area => a !== null);
        const overlaps = (a: Area): boolean =>
          panels.some((p) => a.l < p.r + gx && a.r > p.l - gx && a.t < p.b + gy && a.b > p.t - gy);

        this.lateral = ballOffsetNdcX() / 2;
        let area = full;
        // Prefer the full area when the fitted boss naturally clears the side panels.
        const tFull = required(full);
        const w = (u1 - u0) / (tFull * aspect) / 2;
        const h = (v1 - v0) / tFull / 2;
        const centered: Area = {
          l: 0.5 + this.lateral - w / 2, r: 0.5 + this.lateral + w / 2,
          t: (top + bottom) / 2 - h / 2, b: (top + bottom) / 2 + h / 2,
        };
        if (overlaps(centered)) {
          const candidates: Area[] = [];
          const leftBottom = Math.max(top, (left?.b ?? 0) + gy);
          const rightBottom = Math.max(top, (right?.b ?? 0) + gy);
          const leftEdge = left ? left.r + gx : 0.02;
          const rightEdge = right ? right.l - gx : 0.98;
          candidates.push({ l: 0.02, t: Math.max(leftBottom, rightBottom), r: 0.98, b: bottom });
          candidates.push({ l: leftEdge, t: top, r: rightEdge, b: bottom });
          candidates.push({ l: 0.02, t: leftBottom, r: rightEdge, b: bottom });
          candidates.push({ l: leftEdge, t: rightBottom, r: 0.98, b: bottom });
          let best = Infinity;
          for (const a of candidates) {
            if (a.r - a.l < 0.2 || a.b - a.t < 0.2) continue;
            const t = required(a);
            if (t < best) {
              best = t;
              area = a;
            }
          }
        }

        const need = required(area);
        // Widen immediately when needed; zoom back in gently to keep aiming steady.
        const relax = snap ? 1 : 1 - Math.exp(-2.2 * dt);
        this.tan = snap || need >= this.tan ? need : this.tan + (need - this.tan) * relax;

        const sx = 1 / (this.tan * aspect);
        const sy = 1 / this.tan;
        const xl = area.l * 2 - 1, xr = area.r * 2 - 1;
        const yt = 1 - area.t * 2, yb = 1 - area.b * 2;
        const wantX = (xl + xr) / 2 + this.lateral * 2 - ((u0 + u1) / 2) * sx;
        const wantY = (yt + yb) / 2 - ((v0 + v1) / 2) * sy;
        const move = snap ? 1 : 1 - Math.exp(-6 * dt);
        this.ox += (wantX - this.ox) * move;
        this.oy += (wantY - this.oy) * move;
        const clamp = (x: number, lo: number, hi: number): number =>
          lo <= hi ? Math.max(lo, Math.min(hi, x)) : (lo + hi) / 2;
        this.ox = clamp(this.ox, xl - u0 * sx, xr - u1 * sx);
        this.oy = clamp(this.oy, yb - v0 * sy, yt - v1 * sy);
        this.snapped = true;
      }
    }

    camera.rotation.set(this.pitch, -this.yaw, 0, "YXZ");
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(this.tan));
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
  }
}
