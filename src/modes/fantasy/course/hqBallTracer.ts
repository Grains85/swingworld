import * as THREE from "three";

/**
 * Retina, sub-pixel anti-aliased ball tracer for Unreal HQ.
 *
 * While Unreal draws the 3D course (html.hq-overlay-active) the web page is a transparent HUD on
 * top of it, so the flight line can be drawn here with the browser's anti-aliased 2D canvas instead
 * of Unreal's aliased FCanvas::DrawLine. In Web 3D, ShotTracer3D draws its own tube and this stays idle.
 */

interface P3 { x: number; y: number; z: number }
interface P2 { x: number; y: number }

const AIR_SPACING_M = 0.55;
const GROUND_SPACING_M = 1.1;
const NEAR_GROUND_M = 0.45;
const SLOW_ROLL_MS = 2.0;
const HOLD_S = 1.2;
const FADE_S = 0.9;
const BALL_CLEAR_PX = 15;
const MIN_STEP_PX = 4;
const MAX_POINTS = 1200;

const smooth = (t: number): number => {
  const k = Math.max(0, Math.min(1, t));
  return k * k * (3 - 2 * k);
};

export class HqBallTracer {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private pts: P3[] = [];
  private tip: P3 | null = null;
  private wasFlying = false;
  private settled = false;
  private settledFor = 0;
  private prev = new THREE.Vector3();
  private speed = 0;
  private drew = false;
  private readonly v = new THREE.Vector3();

  private ensure(): CanvasRenderingContext2D | null {
    if (this.ctx) return this.ctx;
    if (typeof document === "undefined") return null;
    const c = document.createElement("canvas");
    c.className = "hq-ball-tracer";
    c.setAttribute("aria-hidden", "true");
    c.style.cssText = "position:fixed; inset:0; width:100%; height:100%; pointer-events:none; z-index:12;";
    document.body.appendChild(c);
    this.canvas = c;
    this.ctx = c.getContext("2d");
    return this.ctx;
  }

  /** Forget the current line (hole load, mulligan, new shot, drop). */
  reset(): void {
    this.pts = [];
    this.tip = null;
    this.settled = false;
    this.settledFor = 0;
    this.wasFlying = false;
    this.speed = 0;
    this.clearCanvas();
  }

  dispose(): void {
    this.canvas?.remove();
    this.canvas = null;
    this.ctx = null;
    this.pts = [];
  }

  private clearCanvas(): void {
    if (!this.drew || !this.ctx || !this.canvas) return;
    this.ctx.save();
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.ctx.restore();
    this.drew = false;
  }

  private record(ball: THREE.Vector3, dt: number, groundY: number): void {
    if (dt > 1e-4) {
      const inst = this.prev.distanceTo(ball) / dt;
      this.speed = this.speed <= 0 ? inst : THREE.MathUtils.lerp(this.speed, inst, 0.35);
    }
    this.prev.copy(ball);
    const nearGround = ball.y - groundY < NEAR_GROUND_M;
    const slowRoll = nearGround && this.speed < SLOW_ROLL_MS && this.pts.length > 1;
    if (!slowRoll) {
      const spacing = nearGround ? GROUND_SPACING_M : AIR_SPACING_M;
      const last = this.pts[this.pts.length - 1];
      if ((!last || Math.hypot(ball.x - last.x, ball.y - last.y, ball.z - last.z) >= spacing) && this.pts.length < MAX_POINTS) {
        this.pts.push({ x: ball.x, y: ball.y, z: ball.z });
      }
    }
    // the tip follows the ball every frame so the line never steps forward in jumps
    this.tip = { x: ball.x, y: ball.y, z: ball.z };
  }

  update(
    dt: number,
    ball: THREE.Vector3,
    inFlight: boolean,
    camera: THREE.PerspectiveCamera,
    groundY: number,
    hidden = false,
  ): void {
    const active = typeof document !== "undefined" && document.documentElement.classList.contains("hq-overlay-active");

    if (inFlight && !this.wasFlying) {
      this.pts = [{ x: ball.x, y: ball.y, z: ball.z }];
      this.tip = null;
      this.settled = false;
      this.settledFor = 0;
      this.speed = 0;
      this.prev.copy(ball);
    }
    if (inFlight) {
      this.record(ball, dt, groundY);
    } else if (this.wasFlying) {
      this.settled = true;
      this.settledFor = 0;
      this.tip = { x: ball.x, y: ball.y, z: ball.z };
    }
    this.wasFlying = inFlight;

    let fade = 1;
    if (this.settled) {
      this.settledFor += dt;
      if (this.settledFor > HOLD_S) fade = 1 - smooth((this.settledFor - HOLD_S) / FADE_S);
      if (fade <= 0.003) {
        this.pts = [];
        this.tip = null;
        this.settled = false;
      }
    } else if (inFlight && this.pts.length > 1) {
      // dim a little while the ball slows down on the ground, so the ball itself stays the hero
      const nearGround = ball.y - groundY < NEAR_GROUND_M;
      if (nearGround && this.speed < 8) fade = THREE.MathUtils.lerp(0.62, 1, smooth(this.speed / 8));
    }

    if (!active || hidden || this.pts.length === 0 || fade <= 0.003) {
      this.clearCanvas();
      return;
    }
    this.draw(camera, ball, fade);
  }

  private project(p: P3, camera: THREE.Camera, vw: number, vh: number): P2 | null {
    this.v.set(p.x, p.y, p.z).applyMatrix4(camera.matrixWorldInverse);
    if (this.v.z > -0.2) return null; // behind or on the camera plane
    this.v.set(p.x, p.y, p.z).project(camera);
    if (!Number.isFinite(this.v.x) || !Number.isFinite(this.v.y)) return null;
    return { x: (this.v.x * 0.5 + 0.5) * vw, y: (-this.v.y * 0.5 + 0.5) * vh };
  }

  private draw(camera: THREE.PerspectiveCamera, ball: THREE.Vector3, fade: number): void {
    const ctx = this.ensure();
    const canvas = this.canvas;
    if (!ctx || !canvas) return;
    const vw = Math.max(1, window.innerWidth);
    const vh = Math.max(1, window.innerHeight);
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    const pw = Math.round(vw * dpr);
    const ph = Math.round(vh * dpr);
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, pw, ph);
    this.drew = true;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const path: P3[] = this.pts.slice();
    if (this.tip) {
      const last = path[path.length - 1];
      if (!last || Math.hypot(this.tip.x - last.x, this.tip.y - last.y, this.tip.z - last.z) > 0.01) path.push(this.tip);
    }

    // project, splitting into runs where the path goes behind the camera
    const runs: P2[][] = [];
    let run: P2[] | null = null;
    for (const p of path) {
      const s = this.project(p, camera, vw, vh);
      if (!s) { run = null; continue; }
      if (!run) { run = []; runs.push(run); }
      run.push(s);
    }
    const ballScreen = this.project({ x: ball.x, y: ball.y, z: ball.z }, camera, vw, vh);

    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    for (let r = 0; r < runs.length; r++) {
      let pts = runs[r];
      const isTipRun = r === runs.length - 1 && this.tip !== null;
      // ball clearance: cut the tip so the line ends ~15 px behind the ball
      if (isTipRun && ballScreen && pts.length > 0) {
        let cut = -1;
        for (let i = pts.length - 1; i >= 0; i--) {
          if (Math.hypot(pts[i].x - ballScreen.x, pts[i].y - ballScreen.y) >= BALL_CLEAR_PX) { cut = i; break; }
        }
        if (cut < 0) continue;
        const a = pts[cut];
        const b = pts[cut + 1];
        const out = pts.slice(0, cut + 1);
        if (b) {
          // interpolate along segment a->b to the clearance circle around the ball
          const dx = b.x - a.x, dy = b.y - a.y;
          const fx = a.x - ballScreen.x, fy = a.y - ballScreen.y;
          const A = dx * dx + dy * dy;
          const B = 2 * (fx * dx + fy * dy);
          const C = fx * fx + fy * fy - BALL_CLEAR_PX * BALL_CLEAR_PX;
          const disc = B * B - 4 * A * C;
          if (A > 1e-6 && disc >= 0) {
            const t = (-B + Math.sqrt(disc)) / (2 * A);
            if (t > 0 && t < 1) out.push({ x: a.x + dx * t, y: a.y + dy * t });
          }
        }
        pts = out;
      }
      // drop tiny screen steps
      const clean: P2[] = [];
      for (const p of pts) {
        if (clean.length === 0 || Math.hypot(p.x - clean[clean.length - 1].x, p.y - clean[clean.length - 1].y) >= MIN_STEP_PX) clean.push(p);
      }
      const end = pts[pts.length - 1];
      if (clean.length > 0 && end && Math.hypot(end.x - clean[clean.length - 1].x, end.y - clean[clean.length - 1].y) > 1.5) clean.push(end);
      if (clean.length < 2) continue;
      this.strokeTapered(ctx, clean, fade);
    }
  }

  /** Smooth quadratic midpoint curve, drawn as short anti-aliased pieces so width and alpha can taper. */
  private strokeTapered(ctx: CanvasRenderingContext2D, pts: P2[], fade: number): void {
    // dense samples along the quadratic midpoint Bézier
    const samples: P2[] = [{ x: pts[0].x, y: pts[0].y }];
    const mid = (a: P2, b: P2): P2 => ({ x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 });
    let start = pts[0];
    for (let i = 1; i < pts.length - 1; i++) {
      const ctrl = pts[i];
      const endP = mid(pts[i], pts[i + 1]);
      const len = Math.hypot(ctrl.x - start.x, ctrl.y - start.y) + Math.hypot(endP.x - ctrl.x, endP.y - ctrl.y);
      const n = Math.max(1, Math.min(12, Math.ceil(len / 6)));
      for (let k = 1; k <= n; k++) {
        const t = k / n, u = 1 - t;
        samples.push({
          x: u * u * start.x + 2 * u * t * ctrl.x + t * t * endP.x,
          y: u * u * start.y + 2 * u * t * ctrl.y + t * t * endP.y,
        });
      }
      start = endP;
    }
    const last = pts[pts.length - 1];
    const tailLen = Math.hypot(last.x - start.x, last.y - start.y);
    const nTail = Math.max(1, Math.min(12, Math.ceil(tailLen / 6)));
    for (let k = 1; k <= nTail; k++) {
      const t = k / nTail;
      samples.push({ x: start.x + (last.x - start.x) * t, y: start.y + (last.y - start.y) * t });
    }

    const along: number[] = [0];
    for (let i = 1; i < samples.length; i++) along.push(along[i - 1] + Math.hypot(samples[i].x - samples[i - 1].x, samples[i].y - samples[i - 1].y));
    const total = along[along.length - 1];
    if (total < 3) return;

    for (let pass = 0; pass < 2; pass++) {
      for (let i = 1; i < samples.length; i++) {
        const t = (along[i - 1] + along[i]) * 0.5 / total;
        const ease = smooth(t);
        // fade the alpha to nothing at the tee tail and right behind the ball
        const ends = smooth(t / 0.10) * smooth((1 - t) / 0.06);
        let width: number, alpha: number, color: string;
        if (pass === 0) {
          width = THREE.MathUtils.lerp(1.0, 3.8, ease);
          alpha = 0.18 * THREE.MathUtils.lerp(0.35, 1, ease) * ends * fade;
          color = `rgba(255, 190, 70, ${alpha.toFixed(3)})`;
        } else {
          width = THREE.MathUtils.lerp(0.6, 1.9, ease);
          alpha = 0.72 * THREE.MathUtils.lerp(0.25, 1, ease) * ends * fade;
          color = `rgba(255, 240, 175, ${alpha.toFixed(3)})`;
        }
        if (alpha < 0.004) continue;
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.moveTo(samples[i - 1].x, samples[i - 1].y);
        ctx.lineTo(samples[i].x, samples[i].y);
        ctx.stroke();
      }
    }
  }
}
