import { BALL_RADIUS, createBallState, stepBall, type BallState, type Vec3 } from "../physics/golfBall";
import { launchFromShot, type LaunchSource } from "../physics/launch";

export type MenuFlightSide = "left" | "right" | "straight";

export type MenuShotInput = LaunchSource & {
  side?: MenuFlightSide | "unknown";
};

export type ProjectedPoint = {
  x: number;
  y: number;
  nx: number;
  ny: number;
  depth: number;
  radius: number;
  visible: boolean;
};

/** Behind-the-tee 3D pinhole camera calibrated to the menu background horizon & tee box. */
export const MENU_CAMERA = {
  x: 0,
  y: 0.995,
  z: 3.2,
  horizonY: 0.445,
  fy: 1.123,
  teeY: 0.055,
} as const;

/** Simulate real 3D golf ball trajectory to find horizontal screen landing coordinate nx in [0, 1]. */
export function projectShotLandingNx(shot: MenuShotInput, steps = 42): number {
  const cond = launchFromShot(shot);
  const state = createBallState(
    { x: 0, y: MENU_CAMERA.teeY, z: 0 },
    cond.ballSpeedMs,
    cond.launchAngle,
    cond.direction,
    cond.backspinRpm,
    cond.sidespinRpm,
  );
  let lastNx = 0.5;
  for (let i = 0; i < steps; i++) {
    const step = stepBall(state, 1 / 60, BALL_RADIUS);
    const p = projectMenuPoint(state.pos, 1920, 1080);
    if (p.visible) lastNx = p.nx;
    if (step.stopped || p.depth > 26) break;
  }
  return clamp(lastNx, 0, 1);
}

/** Map a real 3D golf shot onto N horizontal card zones across the bottom of the menu. */
export function pickChoiceIndexFromShot(shot: MenuShotInput, count: number): number {
  if (count <= 1) return 0;
  const nx = projectShotLandingNx(shot);
  // Typical simulator menu aim spans ~±18° -> nx roughly in [0.24, 0.76]
  const t = clamp((nx - 0.24) / 0.52, 0, 0.9999);
  return Math.min(count - 1, Math.max(0, Math.floor(t * count)));
}

export function projectMenuPoint(pos: Vec3, width: number, height: number): ProjectedPoint {
  const depth = MENU_CAMERA.z - pos.z;
  if (depth <= 0.15 || width <= 0 || height <= 0) {
    return { x: 0, y: 0, nx: 0.5, ny: 0.775, depth, radius: 0, visible: false };
  }
  const fx = MENU_CAMERA.fy * (height / width);
  const nx = 0.5 + fx * ((pos.x - MENU_CAMERA.x) / depth);
  const ny = MENU_CAMERA.horizonY - MENU_CAMERA.fy * ((pos.y - MENU_CAMERA.y) / depth);
  const radius = clamp(0.0245 * width * Math.pow(MENU_CAMERA.z / depth, 0.72), 3.2, 0.028 * width);
  return {
    x: nx * width,
    y: ny * height,
    nx,
    ny,
    depth,
    radius,
    visible: nx > -0.18 && nx < 1.18 && ny > -0.28 && ny < 1.18,
  };
}

type TrailPoint = {
  x: number;
  y: number;
  r: number;
};

type Spark = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
};

type Ring = {
  x: number;
  y: number;
  r0: number;
  r1: number;
  color: string;
  life: number;
  maxLife: number;
};

type ActiveFlight = {
  state: BallState;
  side: MenuFlightSide;
  elapsedMs: number;
  maxMs: number;
  spinPhase: number;
  bounces: number;
  hitSign: boolean;
  signEls: { left: HTMLElement | null; right: HTMLElement | null };
  targetCardIndex?: number;
  targetCardEl?: HTMLElement | null;
  trail: TrailPoint[];
};

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export class MenuBallFlight {
  private readonly canvas: HTMLCanvasElement;
  private readonly scene: HTMLElement;
  private readonly onSignHit?: (side: "left" | "right") => void;
  private readonly onCardHit?: (index: number) => void;
  private ctx: CanvasRenderingContext2D | null = null;
  private raf = 0;
  private lastNow = 0;
  private flight: ActiveFlight | null = null;
  private sparks: Spark[] = [];
  private rings: Ring[] = [];
  private width = 0;
  private height = 0;
  private dpr = 1;

  constructor(
    canvas: HTMLCanvasElement,
    scene: HTMLElement,
    onSignHit?: (side: "left" | "right") => void,
    onCardHit?: (index: number) => void,
  ) {
    this.canvas = canvas;
    this.scene = scene;
    this.onSignHit = onSignHit;
    this.onCardHit = onCardHit;
    if (typeof canvas.getContext === "function") {
      this.ctx = canvas.getContext("2d");
    }
  }

  /** Immediate neutral tee pop when club impact is detected before shot telemetry arrives. */
  playImpact(): void {
    if (!this.ctx || typeof requestAnimationFrame !== "function") return;
    this.syncSize();
    if (this.width <= 0 || this.height <= 0) return;

    const tee = projectMenuPoint({ x: 0, y: MENU_CAMERA.teeY, z: 0 }, this.width, this.height);
    const unit = this.width;

    this.rings.push({
      x: tee.x,
      y: tee.y,
      r0: unit * 0.015,
      r1: unit * 0.055,
      color: "rgba(255, 246, 200, 0.9)",
      life: 0,
      maxLife: 240,
    });

    for (let i = 0; i < 10; i++) {
      const angle = (Math.PI * 2 * i) / 10 + (i % 2) * 0.18;
      const spd = unit * (0.00018 + (i % 3) * 0.00007);
      this.sparks.push({
        x: tee.x,
        y: tee.y,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd - unit * 0.00009,
        size: unit * (0.003 + (i % 2) * 0.0018),
        color: i % 2 === 0 ? "#fffbe0" : "#ffe066",
        life: 0,
        maxLife: 220 + (i % 3) * 45,
      });
    }

    this.ensureLoop();
  }

  /** Launch the golf ball using the real Rules-of-Golf aerodynamic & bounce physics engine. */
  playShot(
    side: MenuFlightSide,
    signEls: { left: HTMLElement | null; right: HTMLElement | null },
    shot: MenuShotInput,
  ): void {
    if (!this.ctx || typeof requestAnimationFrame !== "function") return;
    this.syncSize();
    if (this.width <= 0 || this.height <= 0) return;

    const cond = launchFromShot(shot);
    const state = createBallState(
      { x: 0, y: MENU_CAMERA.teeY, z: 0 },
      cond.ballSpeedMs,
      cond.launchAngle,
      cond.direction,
      cond.backspinRpm,
      cond.sidespinRpm,
    );

    const tee = projectMenuPoint(state.pos, this.width, this.height);

    this.flight = {
      state,
      side,
      elapsedMs: 0,
      maxMs: 2800,
      spinPhase: 0,
      bounces: 0,
      hitSign: false,
      signEls,
      trail: [{ x: tee.x, y: tee.y, r: tee.radius }],
    };

    const unit = this.width;
    this.rings.push({
      x: tee.x,
      y: tee.y,
      r0: unit * 0.014,
      r1: unit * 0.06,
      color: "rgba(255, 240, 175, 0.85)",
      life: 0,
      maxLife: 240,
    });
    for (let i = 0; i < 8; i++) {
      const spread = -Math.PI * 0.85 + (Math.PI * 0.7 * i) / 7;
      const spd = unit * (0.00016 + (i % 3) * 0.00006);
      this.sparks.push({
        x: tee.x,
        y: tee.y + unit * 0.006,
        vx: Math.cos(spread) * spd,
        vy: Math.sin(spread) * spd,
        size: unit * 0.0032,
        color: i % 3 === 0 ? "#ffffff" : "#ffe680",
        life: 0,
        maxLife: 230,
      });
    }

    this.ensureLoop();
  }

  /** Launch real 3D golf ball toward a specific multi-card menu tile. */
  playShotToCard(
    cardIndex: number,
    cardEl: HTMLElement | null,
    shot: MenuShotInput,
    side: MenuFlightSide = "straight",
  ): void {
    this.playShot(side, { left: null, right: null }, shot);
    if (this.flight) {
      this.flight.targetCardIndex = cardIndex;
      this.flight.targetCardEl = cardEl;
    }
  }

  stop(): void {
    if (this.raf && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(this.raf);
    }
    this.raf = 0;
    this.flight = null;
    this.sparks.length = 0;
    this.rings.length = 0;
    this.clearCanvas();
  }

  dispose(): void {
    this.stop();
  }

  private syncSize(): void {
    const rect = this.scene.getBoundingClientRect?.();
    const w = Math.round(rect?.width || this.scene.clientWidth || 0);
    const h = Math.round(rect?.height || this.scene.clientHeight || 0);
    if (w <= 0 || h <= 0) return;
    const dpr = Math.min(typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1, 2);
    if (w !== this.width || h !== this.height || dpr !== this.dpr) {
      this.width = w;
      this.height = h;
      this.dpr = dpr;
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
    }
  }

  private clearCanvas(): void {
    if (!this.ctx) return;
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  private ensureLoop(): void {
    if (this.raf) return;
    this.lastNow = performance.now();
    this.raf = requestAnimationFrame(this.tick);
  }

  private tick = (now: number): void => {
    this.raf = 0;
    const dtMs = clamp(now - this.lastNow, 1, 50);
    this.lastNow = now;

    this.syncSize();
    const ctx = this.ctx;
    if (!ctx || this.width <= 0 || this.height <= 0) {
      this.stop();
      return;
    }

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);

    this.updateAndDrawRings(ctx, dtMs);
    this.updateAndDrawFlight(ctx, dtMs);
    this.updateAndDrawSparks(ctx, dtMs);

    if (this.flight || this.sparks.length > 0 || this.rings.length > 0) {
      this.raf = requestAnimationFrame(this.tick);
    } else {
      this.clearCanvas();
    }
  };

  private updateAndDrawFlight(ctx: CanvasRenderingContext2D, dtMs: number): void {
    const f = this.flight;
    if (!f) return;

    const dtSec = dtMs / 1000;
    f.elapsedMs += dtMs;
    const step = stepBall(f.state, dtSec, BALL_RADIUS);

    const spinRate = Math.hypot(f.state.spin.x, f.state.spin.y, f.state.spin.z);
    f.spinPhase += dtSec * clamp(spinRate / 35, 1.5, 18);

    const proj = projectMenuPoint(f.state.pos, this.width, this.height);
    const groundProj = projectMenuPoint(
      { x: f.state.pos.x, y: 0, z: f.state.pos.z },
      this.width,
      this.height,
    );

    if (!proj.visible || f.elapsedMs >= f.maxMs || (step.stopped && f.elapsedMs > 450)) {
      this.flight = null;
      return;
    }

    // Smooth sub-sampling for silky tracer curve even on fast drives
    const prev = f.trail[f.trail.length - 1];
    if (prev) {
      const dist = Math.hypot(proj.x - prev.x, proj.y - prev.y);
      const steps = Math.min(5, Math.floor(dist / Math.max(7, proj.radius * 0.5)));
      for (let s = 1; s < steps; s++) {
        const frac = s / steps;
        f.trail.push({
          x: lerp(prev.x, proj.x, frac),
          y: lerp(prev.y, proj.y, frac),
          r: lerp(prev.r, proj.radius, frac),
        });
      }
    }
    f.trail.push({ x: proj.x, y: proj.y, r: proj.radius });
    if (f.trail.length > 44) f.trail.splice(0, f.trail.length - 44);

    // Real turf bounce effect when the physics engine reports a ground impact
    if (step.bounced && f.bounces < 4) {
      f.bounces += 1;
      this.spawnBouncePuff(groundProj.x, groundProj.y, proj.radius);
    }

    // Real sign pass-over highlight if the physical trajectory crosses a signpost plaque
    if (!f.hitSign && proj.depth > 4.2) {
      this.checkSignPass(f, proj.x, proj.y);
    }

    // Subtle sparkle mote along the physical tracer while airborne
    if (f.state.airborne && f.elapsedMs > 40 && Math.random() < 0.35) {
      this.sparks.push({
        x: proj.x + (Math.random() - 0.5) * proj.radius * 0.6,
        y: proj.y + (Math.random() - 0.5) * proj.radius * 0.6,
        vx: (Math.random() - 0.5) * this.width * 0.00003,
        vy: this.width * 0.00002,
        size: Math.max(1.8, proj.radius * 0.15),
        color: Math.random() < 0.5 ? "#ffffff" : "#ffe880",
        life: 0,
        maxLife: 220,
      });
    }

    const fadeOut = f.elapsedMs > f.maxMs - 320 ? clamp((f.maxMs - f.elapsedMs) / 320, 0, 1) : 1;
    const heightAboveGround = Math.max(0, f.state.pos.y - BALL_RADIUS);

    if (groundProj.visible) {
      this.drawGroundShadow(ctx, groundProj.x, groundProj.y, proj.radius, heightAboveGround, fadeOut);
    }
    this.drawTracer(ctx, f.trail, f.side, fadeOut);
    this.drawGolfBall(ctx, proj.x, proj.y, proj.radius, f.spinPhase, fadeOut);
  }

  private checkSignPass(f: ActiveFlight, bx: number, by: number): void {
    const sRect = this.scene.getBoundingClientRect?.();
    if (!sRect || sRect.width < 10 || sRect.height < 10) return;
    if (typeof f.targetCardIndex === "number" && f.targetCardEl && typeof f.targetCardEl.getBoundingClientRect === "function") {
      const r = f.targetCardEl.getBoundingClientRect();
      const cx = r.left - sRect.left + r.width * 0.5;
      const cy = r.top - sRect.top + r.height * 0.45;
      const inCard = bx >= r.left - sRect.left - 24 && bx <= r.right - sRect.left + 24 && by >= r.top - sRect.top - 40 && by <= r.bottom - sRect.top + 20;
      if (inCard || f.elapsedMs >= 320) {
        f.hitSign = true;
        this.onCardHit?.(f.targetCardIndex);
        this.spawnSignSparkle(inCard ? bx : cx, inCard ? by : cy, f.side === "right" ? "right" : "left");
        return;
      }
      return;
    }
    const sides: Array<"left" | "right"> = ["left", "right"];
    for (const side of sides) {
      const el = f.signEls[side];
      if (!el || typeof el.getBoundingClientRect !== "function") continue;
      const r = el.getBoundingClientRect();
      const x0 = r.left - sRect.left;
      const y0 = r.top - sRect.top;
      const x1 = x0 + r.width;
      const y1 = y0 + r.height * 0.72;
      if (bx >= x0 && bx <= x1 && by >= y0 && by <= y1) {
        f.hitSign = true;
        this.onSignHit?.(side);
        this.spawnSignSparkle(bx, by, side);
        return;
      }
    }
  }

  private spawnSignSparkle(ix: number, iy: number, side: "left" | "right"): void {
    const unit = this.width;
    const accent = side === "right" ? "#7be4ff" : "#ffdf6b";
    const ringColor = side === "right" ? "rgba(150, 234, 255, 0.92)" : "rgba(255, 228, 120, 0.92)";
    this.rings.push({
      x: ix,
      y: iy,
      r0: unit * 0.008,
      r1: unit * 0.056,
      color: ringColor,
      life: 0,
      maxLife: 230,
    });
    for (let i = 0; i < 12; i++) {
      const angle = (Math.PI * 2 * i) / 12 + (i % 2) * 0.14;
      const spd = unit * (0.00018 + (i % 3) * 0.00008);
      this.sparks.push({
        x: ix,
        y: iy,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd - unit * 0.00005,
        size: unit * (0.0028 + (i % 2) * 0.0014),
        color: i % 3 === 0 ? "#ffffff" : i % 2 === 0 ? accent : "#ffe98a",
        life: 0,
        maxLife: 220 + (i % 3) * 45,
      });
    }
  }

  private spawnBouncePuff(x: number, y: number, r: number): void {
    const unit = this.width;
    this.rings.push({
      x,
      y,
      r0: Math.max(4, r * 0.6),
      r1: Math.max(16, r * 2.8),
      color: "rgba(235, 255, 200, 0.82)",
      life: 0,
      maxLife: 220,
    });
    for (let i = 0; i < 7; i++) {
      const angle = -Math.PI + (Math.PI * i) / 6;
      const spd = unit * (0.00008 + (i % 2) * 0.00005);
      this.sparks.push({
        x,
        y,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        size: Math.max(2, r * 0.22),
        color: i % 2 === 0 ? "#f4ffd6" : "#b8f078",
        life: 0,
        maxLife: 200,
      });
    }
  }

  private drawGroundShadow(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    ballR: number,
    heightM: number,
    alphaMul: number,
  ): void {
    const heightFactor = clamp(heightM / 6, 0, 1);
    const alpha = clamp(0.36 * (1 - heightFactor * 0.72), 0.06, 0.36) * alphaMul;
    const rx = ballR * (1.0 + heightFactor * 0.9);
    const ry = ballR * 0.32;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, ry / Math.max(1, rx));
    const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    grad.addColorStop(0, "rgba(10, 26, 8, " + alpha.toFixed(3) + ")");
    grad.addColorStop(1, "rgba(10, 26, 8, 0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawTracer(
    ctx: CanvasRenderingContext2D,
    trail: TrailPoint[],
    side: MenuFlightSide,
    alphaMul: number,
  ): void {
    if (trail.length < 2 || alphaMul <= 0.01) return;
    const outerRgb = side === "right" ? "118, 224, 255" : "255, 212, 68";
    const midRgb = side === "right" ? "214, 248, 255" : "255, 242, 162";

    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    for (let i = 1; i < trail.length; i++) {
      const a = trail[i - 1];
      const b = trail[i];
      const t = i / (trail.length - 1);
      const taper = Math.pow(t, 1.3);
      const alpha = taper * alphaMul;
      if (alpha < 0.015) continue;

      ctx.strokeStyle = "rgba(" + outerRgb + ", " + (alpha * 0.44).toFixed(3) + ")";
      ctx.lineWidth = Math.max(2, b.r * 2.1 * taper);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();

      ctx.strokeStyle = "rgba(" + midRgb + ", " + (alpha * 0.78).toFixed(3) + ")";
      ctx.lineWidth = Math.max(1.5, b.r * 1.12 * taper);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();

      ctx.strokeStyle = "rgba(255, 255, 255, " + (alpha * 0.96).toFixed(3) + ")";
      ctx.lineWidth = Math.max(1, b.r * 0.48 * taper);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawGolfBall(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    r: number,
    spinPhase: number,
    alpha: number,
  ): void {
    if (r < 1 || alpha <= 0.01) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);

    const halo = ctx.createRadialGradient(0, 0, r * 0.7, 0, 0, r * 1.75);
    halo.addColorStop(0, "rgba(255, 252, 230, 0.42)");
    halo.addColorStop(1, "rgba(255, 252, 230, 0)");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.75, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.save();
    ctx.clip();

    const sphere = ctx.createRadialGradient(-r * 0.34, -r * 0.34, r * 0.08, 0, 0, r * 1.08);
    sphere.addColorStop(0, "#ffffff");
    sphere.addColorStop(0.5, "#f4f7fb");
    sphere.addColorStop(0.82, "#ccd7e4");
    sphere.addColorStop(1, "#8799ae");
    ctx.fillStyle = sphere;
    ctx.fillRect(-r, -r, r * 2, r * 2);

    if (r >= 6.5) {
      const dimpleR = Math.max(1.1, r * 0.12);
      const rows = [-0.52, -0.18, 0.18, 0.52];
      const spinShift = ((spinPhase % 1) - 0.5) * 0.34;
      for (let ri = 0; ri < rows.length; ri++) {
        const ny = rows[ri];
        const cols = ri === 0 || ri === 3 ? [-0.34, 0, 0.34] : [-0.52, -0.17, 0.17, 0.52];
        for (const cx of cols) {
          const nx = cx + spinShift * (1 - Math.abs(ny) * 0.5);
          if (nx * nx + ny * ny > 0.78) continue;
          const dx = nx * r;
          const dy = ny * r;
          ctx.fillStyle = "rgba(104, 122, 146, 0.28)";
          ctx.beginPath();
          ctx.arc(dx, dy, dimpleR, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "rgba(255, 255, 255, 0.45)";
          ctx.beginPath();
          ctx.arc(dx - dimpleR * 0.28, dy - dimpleR * 0.28, dimpleR * 0.46, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    ctx.fillStyle = "rgba(255, 255, 255, 0.88)";
    ctx.beginPath();
    ctx.ellipse(-r * 0.34, -r * 0.35, r * 0.24, r * 0.15, -Math.PI / 4, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    ctx.strokeStyle = "rgba(255, 255, 255, 0.72)";
    ctx.lineWidth = Math.max(1, r * 0.06);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }

  private updateAndDrawRings(ctx: CanvasRenderingContext2D, dt: number): void {
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const ring = this.rings[i];
      ring.life += dt;
      if (ring.life >= ring.maxLife) {
        this.rings.splice(i, 1);
        continue;
      }
      const t = ring.life / ring.maxLife;
      const eased = 1 - Math.pow(1 - t, 2.2);
      const radius = lerp(ring.r0, ring.r1, eased);
      const alpha = (1 - t) * 0.9;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = ring.color;
      ctx.lineWidth = Math.max(1.5, (1 - t) * this.width * 0.0045);
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  private updateAndDrawSparks(ctx: CanvasRenderingContext2D, dt: number): void {
    const gravity = this.width * 0.00000065;
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.life += dt;
      if (s.life >= s.maxLife) {
        this.sparks.splice(i, 1);
        continue;
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vy += gravity * dt;
      const alpha = 1 - s.life / s.maxLife;
      const r = s.size * (0.45 + 0.55 * alpha);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
}
