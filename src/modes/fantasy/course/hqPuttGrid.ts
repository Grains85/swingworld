import * as THREE from "three";
import { surveyAt, surveyGreen, surveyToWorld, type GreenPoint, type GreenSource, type GreenSurvey } from "./puttingRead";

/**
 * Retina, anti-aliased putting green grid with animated downhill slope beads for Unreal HQ.
 *
 * While Unreal draws the 3D course (html.hq-overlay-active) the Three.js putting grid inside #view
 * is invisible, and Unreal's own HUD only drew static aliased lines. This canvas draws the same
 * one-metre grid as puttingGrid.ts (same survey) with one calm bead that rolls strictly downhill
 * along every grid segment, faster and warmer the steeper the fall. In Web 3D it stays idle.
 *
 * Every line piece is clipped in camera space against a near plane 0.35 m in front of the eye before
 * it is projected, so zooming the scout camera (+ / -) onto or past the green never throws lines
 * across the screen. The camera matrices are refreshed from the live pose and lens every frame, so
 * the grid follows the zoomed, panned view exactly.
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
/** Segments flatter than this (0.35 %) carry no bead. */
export const FLAT_GRADE = 0.0035;
/** Camera-space near plane (m along the view direction) that line pieces are clipped against. */
export const GRID_NEAR_M = 0.35;
/** Speed of a bead per unit of slope (m/s for a rise of 1 in 1): calm, unhurried rolling. */
const BEAD_SPEED = 9;
const BEAD_MIN_MS = 0.06;
const BEAD_MAX_MS = 0.85;
const BALL_CLEAR_M: readonly [number, number] = [0.16, 0.42];
/** Beads are fully visible up to this distance from the camera (m) ... */
export const BEAD_FADE_START_M = 12;
/** ... and have faded out completely by this distance (m). */
export const BEAD_FADE_END_M = 17;
const SUB = 2;

const smooth = (t: number): number => {
  const k = Math.max(0, Math.min(1, t));
  return k * k * (3 - 2 * k);
};

/**
 * Clip a line segment against the camera-space near plane zCam = near.
 * za / zb are the endpoints' depths along the view direction. Returns the parameter range [t0, t1]
 * of the part in front of the plane, or null when the whole segment is on or behind it.
 */
export function clipSegmentNear(za: number, zb: number, near = GRID_NEAR_M): [number, number] | null {
  const aIn = za > near;
  const bIn = zb > near;
  if (!aIn && !bIn) return null;
  if (aIn && bIn) return [0, 1];
  const t = (near - za) / (zb - za);
  const tc = Math.max(0, Math.min(1, t));
  return aIn ? [0, tc] : [tc, 1];
}

/** Beads drawn on one grid segment: none on dead-flat ground, otherwise exactly one. */
export function beadsPerSegment(grade: number): number {
  return Math.abs(grade) < FLAT_GRADE ? 0 : 1;
}

/** Smooth distance fade for beads: 1 up to BEAD_FADE_START_M, 0 from BEAD_FADE_END_M. */
export function beadDistanceFade(distM: number): number {
  if (distM <= BEAD_FADE_START_M) return 1;
  if (distM >= BEAD_FADE_END_M) return 0;
  return 1 - smooth((distM - BEAD_FADE_START_M) / (BEAD_FADE_END_M - BEAD_FADE_START_M));
}

/** Grid lines soften with distance from the camera, never below a readable floor. */
export function lineDistanceFade(distM: number): number {
  if (distM <= 8) return 1;
  return Math.max(0.38, 1 - (distM - 8) / 30);
}

/** Calm slope colours: soft pearl-white, warm butter-gold, rich amber, soft coral on the steepest ground. */
export function slopeColor(steep: number): [number, number, number] {
  const pct = steep * 100;
  const mix = (a: [number, number, number], b: [number, number, number], t: number): [number, number, number] => [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
  let c: [number, number, number] = mix([0.95, 0.94, 0.90], [0.97, 0.86, 0.56], smooth((pct - 0.8) / 1.6));
  c = mix(c, [0.93, 0.66, 0.30], smooth((pct - 2.6) / 2.0));
  c = mix(c, [0.90, 0.50, 0.42], smooth((pct - 5.0) / 2.6));
  return c;
}

const rgba = (c: [number, number, number], a: number): string =>
  `rgba(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)},${a.toFixed(3)})`;

interface CamPt {
  p: THREE.Vector3;
  z: number;
  fade: number;
}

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
  private readonly camPos = new THREE.Vector3();
  private readonly camFwd = new THREE.Vector3();
  private pool: THREE.Vector3[] = [];
  private poolUsed = 0;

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

  private tmp(): THREE.Vector3 {
    if (this.poolUsed >= this.pool.length) this.pool.push(new THREE.Vector3());
    return this.pool[this.poolUsed++];
  }

  /** World position of a survey point, lifted just above the turf, with its camera-space depth. */
  private camPoint(s: GreenSurvey, u: number, v: number, fade: number): CamPt {
    const [x, z] = surveyToWorld(s, u, v);
    const y = surveyAt(s, u, v, this.at).h + LIFT_M;
    const p = this.tmp().set(x, y, z);
    const depth = (x - this.camPos.x) * this.camFwd.x + (y - this.camPos.y) * this.camFwd.y + (z - this.camPos.z) * this.camFwd.z;
    return { p, z: depth, fade };
  }

  /** Screen position of a world point that is known to be in front of the near plane. */
  private projectWorld(p: THREE.Vector3, camera: THREE.Camera, vw: number, vh: number): { x: number; y: number } | null {
    this.v.copy(p).project(camera);
    if (!Number.isFinite(this.v.x) || !Number.isFinite(this.v.y)) return null;
    return { x: (this.v.x * 0.5 + 0.5) * vw, y: (-this.v.y * 0.5 + 0.5) * vh };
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

    // Exact live camera: refresh the world matrix and its inverse from the current zoomed pose, and
    // the projection from the current lens, so nothing stale is used while zooming or panning.
    camera.updateMatrixWorld(true);
    camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    camera.getWorldPosition(this.camPos);
    camera.getWorldDirection(this.camFwd);
    this.poolUsed = 0;

    const bx = ball.x, bz = ball.z;
    const clearAt = (x: number, z: number): number =>
      smooth((Math.hypot(x - bx, z - bz) - BALL_CLEAR_M[0]) / (BALL_CLEAR_M[1] - BALL_CLEAR_M[0]));
    const op = this.shown;

    // 1. Grid lines: ultra-thin, soft warm white, with a faint dark edge; softer further away.
    for (const line of this.lines) {
      let prev: CamPt | null = null;
      for (const q of line.pts) {
        const cur = this.camPoint(s, q.u, q.v, q.fade);
        if (prev) this.drawPiece(ctx, prev, cur, camera, vw, vh, clearAt, op);
        prev = cur;
      }
    }

    // 2. One calm slope bead per segment, rolling strictly downhill.
    const pxScale = vh * 0.5 * camera.projectionMatrix.elements[5];
    for (const seg of this.segs) {
      const grade = Math.abs(seg.dh) / seg.len;
      if (beadsPerSegment(grade) === 0 || seg.fade <= 0.01) continue;
      const speed = Math.max(BEAD_MIN_MS, Math.min(BEAD_MAX_MS, grade * BEAD_SPEED));
      const downhillForward = seg.dh < 0;
      const col = slopeColor(Math.max(seg.steep, grade));
      const t = (this.clock * speed / seg.len + seg.phase) % 1;
      // t = 0 at the high end, 1 at the low end
      const along = downhillForward ? t : 1 - t;
      const u = seg.u + seg.du * along * seg.len;
      const v = seg.v + seg.dv * along * seg.len;
      const cp = this.camPoint(s, u, v, seg.fade);
      if (cp.z <= GRID_NEAR_M) continue;
      const distFade = beadDistanceFade(cp.p.distanceTo(this.camPos));
      if (distFade <= 0.01) continue;
      const life = smooth(t / 0.18) * smooth((1 - t) / 0.18);
      const alpha = life * seg.fade * clearAt(cp.p.x, cp.p.z) * op * distFade;
      if (alpha < 0.01) continue;
      const pr = this.projectWorld(cp.p, camera, vw, vh);
      if (!pr) continue;
      if (pr.x < -20 || pr.y < -20 || pr.x > vw + 20 || pr.y > vh + 20) continue;
      const r = Math.max(2.0, Math.min(3.2, (pxScale / cp.z) * 0.05));
      // soft subtle dark halo for legibility on bright turf and the projector
      ctx.fillStyle = `rgba(10, 18, 16, ${(0.22 * alpha).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(pr.x, pr.y, r + 1.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(10, 18, 16, ${(0.30 * alpha).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(pr.x, pr.y, r + 0.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = rgba(col, 0.9 * alpha);
      ctx.beginPath();
      ctx.arc(pr.x, pr.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(255, 252, 244, ${(0.45 * alpha).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(pr.x - r * 0.2, pr.y - r * 0.2, r * 0.36, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /** Draw one line piece between two samples, clipped against the near plane in camera space. */
  private drawPiece(
    ctx: CanvasRenderingContext2D,
    a: CamPt,
    b: CamPt,
    camera: THREE.Camera,
    vw: number,
    vh: number,
    clearAt: (x: number, z: number) => number,
    op: number,
  ): void {
    const clip = clipSegmentNear(a.z, b.z);
    if (!clip) return;
    const [t0, t1] = clip;
    if (t1 - t0 < 1e-4) return;
    const pa = t0 === 0 ? a.p : this.tmp().lerpVectors(a.p, b.p, t0);
    const pb = t1 === 1 ? b.p : this.tmp().lerpVectors(a.p, b.p, t1);
    const fa = a.fade + (b.fade - a.fade) * t0;
    const fb = a.fade + (b.fade - a.fade) * t1;
    const ca = fa * clearAt(pa.x, pa.z);
    const cb = fb * clearAt(pb.x, pb.z);
    if (Math.max(ca, cb) <= 0.01) return;
    const sa = this.projectWorld(pa, camera, vw, vh);
    const sb = this.projectWorld(pb, camera, vw, vh);
    if (!sa || !sb) return;
    const mid = this.tmp().lerpVectors(pa, pb, 0.5);
    const df = lineDistanceFade(mid.distanceTo(this.camPos));
    const alpha = ((ca + cb) * 0.5) * op * df;
    // thinner in the distance
    const thin = 0.7 + 0.3 * df;
    ctx.strokeStyle = `rgba(8, 22, 18, ${(0.14 * alpha).toFixed(3)})`;
    ctx.lineWidth = 1.9 * thin;
    ctx.beginPath();
    ctx.moveTo(sa.x, sa.y);
    ctx.lineTo(sb.x, sb.y);
    ctx.stroke();
    ctx.strokeStyle = `rgba(244, 240, 228, ${(0.46 * alpha).toFixed(3)})`;
    ctx.lineWidth = 0.95 * thin;
    ctx.beginPath();
    ctx.moveTo(sa.x, sa.y);
    ctx.lineTo(sb.x, sb.y);
    ctx.stroke();
  }
}
