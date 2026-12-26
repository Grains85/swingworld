import * as THREE from "three";
import { surveyAt, surveyGreen, surveyToWorld, type GreenPoint, type GreenSource, type GreenSurvey } from "./puttingRead";

/**
 * Retina, anti-aliased putting green grid with animated downhill slope beads for Unreal HQ.
 *
 * While Unreal draws the 3D course (html.hq-overlay-active) the Three.js putting grid inside #view
 * is invisible, and Unreal's own HUD only drew static aliased lines. This canvas draws the same
 * one-metre grid as puttingGrid.ts (same survey, same slope colours) with beads that roll strictly
 * downhill along every grid segment, faster and warmer the steeper the fall. In Web 3D it stays idle.
 */

type Field = GreenSource;

interface Seg {
  /** Survey-frame start of the segment and its unit direction. */
  u: number;
  v: number;
  du: number;
  dv: number;
  len: number;
  /** Signed height change along the direction (m). */
  dh: number;
  /** Overall steepness of the ground at the middle (rise per metre). */
  steep: number;
  /** Edge fade (1 on the green, 0 beyond the fringe). */
  fade: number;
  phase: number;
}

interface Line {
  pts: { u: number; v: number; fade: number }[];
}

const LIFT_M = 0.03;
const FLAT_GRADE = 0.004;
/** Speed of a bead per unit of slope (m/s for a rise of 1 in 1), as in puttingGrid.ts. */
const BEAD_SPEED = 15;
const BEAD_MIN_MS = 0.10;
const BEAD_MAX_MS = 1.5;
const BALL_CLEAR_M: readonly [number, number] = [0.16, 0.42];
const SUB = 2;

const smooth = (t: number): number => {
  const k = Math.max(0, Math.min(1, t));
  return k * k * (3 - 2 * k);
};

/** Slope colour ramp of puttingGrid.ts: pale cyan on level ground, yellow, orange, red where steep. */
function slopeColor(steep: number): [number, number, number] {
  const pct = steep * 100;
  const mix = (a: [number, number, number], b: [number, number, number], t: number): [number, number, number] => [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
  let c: [number, number, number] = mix([0.80, 0.93, 1.0], [1.0, 0.86, 0.22], smooth((pct - 1.2) / 1.8));
  c = mix(c, [1.0, 0.42, 0.08], smooth((pct - 3.2) / 2.2));
  c = mix(c, [1.0, 0.10, 0.07], smooth((pct - 5.8) / 2.7));
  return c;
}

const rgba = (c: [number, number, number], a: number): string =>
  `rgba(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)},${a.toFixed(3)})`;

export class HqPuttGrid {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private drew = false;
  private survey: GreenSurvey | null = null;
  private ownSurvey: GreenSurvey | null = null;
  private ownField: Field | null = null;
  private segs: Seg[] = [];
  private lines: Line[] = [];
  private shown = 0;
  private clock = 0;
  private readonly at: GreenPoint = { h: 0, gu: 0, gv: 0, edge: 0, inside: false };
  private readonly v = new THREE.Vector3();

  private ensure(): CanvasRenderingContext2D | null {
    if (this.ctx) return this.ctx;
    if (typeof document === "undefined") return null;
    const c = document.createElement("canvas");
    c.className = "hq-putt-grid";
    c.setAttribute("aria-hidden", "true");
    c.style.cssText = "position:fixed; inset:0; width:100%; height:100%; pointer-events:none; z-index:11;";
    document.body.appendChild(c);
    this.canvas = c;
    this.ctx = c.getContext("2d");
    return this.ctx;
  }

  dispose(): void {
    this.canvas?.remove();
    this.canvas = null;
    this.ctx = null;
    this.segs = [];
    this.lines = [];
    this.survey = null;
    this.ownSurvey = null;
    this.ownField = null;
  }

  private clearCanvas(): void {
    if (!this.drew || !this.ctx || !this.canvas) return;
    this.ctx.save();
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.ctx.restore();
    this.drew = false;
  }

  /** Beads drawn on the last frame (for tests). */
  get segmentCount(): number {
    return this.segs.length;
  }

  /**
   * @param visible the ball is being putted and the green grid is switched on (G)
   * @param survey the hole's green survey, when the engine already has one
   */
  update(
    dt: number,
    _elapsed: number,
    visible: boolean,
    field: Field | null,
    ball: THREE.Vector3,
    camera: THREE.PerspectiveCamera,
    survey: GreenSurvey | null = null,
  ): void {
    const active = typeof document !== "undefined" && document.documentElement.classList.contains("hq-overlay-active");
    const want = active && visible && !!field;
    // fade in and out over a third of a second, like the Web 3D grid
    const to = want ? 1 : 0;
    if (this.shown !== to) {
      const step = Math.max(0, dt) / 0.3;
      this.shown = to > this.shown ? Math.min(1, this.shown + step) : Math.max(0, this.shown - step);
    }
    if (!active || !field || this.shown <= 0.003) {
      this.clearCanvas();
      if (!active) this.shown = 0;
      return;
    }
    let s = survey;
    if (!s) {
      if (this.ownField !== field || !this.ownSurvey) {
        this.ownField = field;
        this.ownSurvey = surveyGreen(field);
      }
      s = this.ownSurvey;
    }
    if (s !== this.survey) this.build(s);
    this.clock += Math.max(0, Math.min(0.1, dt));
    this.draw(s, ball, camera);
  }

  /** One-metre grid lines in the survey frame, with one segment between each pair of crossings. */
  private build(s: GreenSurvey): void {
    this.survey = s;
    this.segs = [];
    this.lines = [];
    const iMin = Math.ceil(s.u0);
    const iMax = Math.floor(s.u0 + (s.n - 1) * s.cell);
    const jMin = Math.ceil(s.v0);
    const jMax = Math.floor(s.v0 + (s.n - 1) * s.cell);
    const p = this.at;
    let seed = 7;
    const fadeAt = (u: number, v: number): number => {
      surveyAt(s, u, v, p);
      if (!p.inside) return 0;
      return p.edge < 0 ? 1 : Math.max(0, 1 - p.edge / 0.45);
    };
    // axis 0: lines of constant v running along u; axis 1: lines of constant u running along v
    for (const axis of [0, 1] as const) {
      const aMin = axis === 0 ? jMin : iMin;
      const aMax = axis === 0 ? jMax : iMax;
      const bMin = axis === 0 ? iMin : jMin;
      const bMax = axis === 0 ? iMax : jMax;
      for (let a = aMin; a <= aMax; a++) {
        const line: Line = { pts: [] };
        for (let k = bMin * SUB; k <= bMax * SUB; k++) {
          const b = k / SUB;
          const u = axis === 0 ? b : a;
          const v = axis === 0 ? a : b;
          line.pts.push({ u, v, fade: fadeAt(u, v) });
        }
        this.lines.push(line);
        for (let b = bMin; b < bMax; b++) {
          const u0 = axis === 0 ? b : a;
          const v0 = axis === 0 ? a : b;
          const um = axis === 0 ? b + 0.5 : a;
          const vm = axis === 0 ? a : b + 0.5;
          const u1 = axis === 0 ? b + 1 : a;
          const v1 = axis === 0 ? a : b + 1;
          const fade = Math.min(fadeAt(u0, v0), fadeAt(um, vm), fadeAt(u1, v1));
          surveyAt(s, u0, v0, p);
          const h0 = p.h;
          surveyAt(s, u1, v1, p);
          const h1 = p.h;
          surveyAt(s, um, vm, p);
          const steep = Math.hypot(p.gu, p.gv);
          seed = (seed * 16807 + 12345) % 2147483647;
          this.segs.push({
            u: u0,
            v: v0,
            du: axis === 0 ? 1 : 0,
            dv: axis === 0 ? 0 : 1,
            len: 1,
            dh: h1 - h0,
            steep,
            fade,
            phase: seed / 2147483647,
          });
        }
      }
    }
  }

  private project(s: GreenSurvey, u: number, v: number, camera: THREE.Camera, vw: number, vh: number): { x: number; y: number; w: number } | null {
    const [x, z] = surveyToWorld(s, u, v);
    const y = surveyAt(s, u, v, this.at).h + LIFT_M;
    this.v.set(x, y, z).applyMatrix4(camera.matrixWorldInverse);
    const w = -this.v.z;
    if (w < 0.2) return null;
    this.v.set(x, y, z).project(camera);
    if (!Number.isFinite(this.v.x) || !Number.isFinite(this.v.y)) return null;
    return { x: (this.v.x * 0.5 + 0.5) * vw, y: (-this.v.y * 0.5 + 0.5) * vh, w };
  }

  private draw(s: GreenSurvey, ball: THREE.Vector3, camera: THREE.PerspectiveCamera): void {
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
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    const bx = ball.x, bz = ball.z;
    const clearAt = (u: number, v: number): number => {
      const [x, z] = surveyToWorld(s, u, v);
      return smooth((Math.hypot(x - bx, z - bz) - BALL_CLEAR_M[0]) / (BALL_CLEAR_M[1] - BALL_CLEAR_M[0]));
    };
    const op = this.shown;

    // 1. Grid lines: thin, soft white-cyan, with a faint dark edge so they read on bright turf.
    for (const line of this.lines) {
      let prev: { x: number; y: number } | null = null;
      let prevA = 0;
      for (const q of line.pts) {
        const pr = this.project(s, q.u, q.v, camera, vw, vh);
        const a = q.fade * clearAt(q.u, q.v);
        if (pr && prev && Math.max(a, prevA) > 0.01) {
          const alpha = ((a + prevA) * 0.5) * op;
          ctx.strokeStyle = `rgba(8, 30, 22, ${(0.20 * alpha).toFixed(3)})`;
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.moveTo(prev.x, prev.y);
          ctx.lineTo(pr.x, pr.y);
          ctx.stroke();
          ctx.strokeStyle = `rgba(226, 246, 255, ${(0.62 * alpha).toFixed(3)})`;
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          ctx.moveTo(prev.x, prev.y);
          ctx.lineTo(pr.x, pr.y);
          ctx.stroke();
        }
        prev = pr;
        prevA = a;
      }
    }

    // 2. Slope beads rolling strictly downhill along each segment.
    const pxScale = vh * 0.5 * camera.projectionMatrix.elements[5];
    for (const seg of this.segs) {
      const grade = Math.abs(seg.dh) / seg.len;
      if (grade <= FLAT_GRADE || seg.fade <= 0.01) continue;
      const speed = Math.max(BEAD_MIN_MS, Math.min(BEAD_MAX_MS, grade * BEAD_SPEED));
      const count = grade > 0.03 ? 2 : 1;
      // +1: the far end (b+1) is lower, so beads travel from the start toward it
      const downhillForward = seg.dh < 0;
      const col = slopeColor(Math.max(seg.steep, grade));
      for (let n = 0; n < count; n++) {
        const t = (this.clock * speed / seg.len + seg.phase + n / count) % 1;
        // t = 0 at the high end, 1 at the low end
        const along = downhillForward ? t : 1 - t;
        const u = seg.u + seg.du * along * seg.len;
        const v = seg.v + seg.dv * along * seg.len;
        const life = smooth(t / 0.14) * smooth((1 - t) / 0.14);
        const alpha = life * seg.fade * clearAt(u, v) * op;
        if (alpha < 0.01) continue;
        const pr = this.project(s, u, v, camera, vw, vh);
        if (!pr) continue;
        if (pr.x < -20 || pr.y < -20 || pr.x > vw + 20 || pr.y > vh + 20) continue;
        const r = Math.max(2.2, Math.min(5.0, (pxScale / pr.w) * 0.07));
        // dark rim so every moving bead pops on the projector
        ctx.fillStyle = `rgba(6, 22, 16, ${(0.55 * alpha).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(pr.x, pr.y, r + 1.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = rgba(col, 0.95 * alpha);
        ctx.beginPath();
        ctx.arc(pr.x, pr.y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = `rgba(255, 255, 255, ${(0.75 * alpha).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(pr.x - r * 0.18, pr.y - r * 0.18, r * 0.42, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}
