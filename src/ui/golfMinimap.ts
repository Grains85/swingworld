import { L } from "../i18n/index";
import type { CourseField } from "../modes/fantasy/course/courseTerrain";
import type { CourseSurface } from "../modes/fantasy/course/courseTypes";

export type MinimapAimCallback = (worldX: number, worldZ: number) => void;

export type MinimapState = {
  ballX: number;
  ballZ: number;
  aimHeading: number;
  aimTarget?: { x: number; z: number } | null;
  distanceToPinM: number;
  playsLikeM: number;
  elevDeltaM: number;
  lie: CourseSurface;
  lieCarryPct: number;
  slopeUpDeg?: number;
  slopeRightDeg?: number;
};

const STYLE_ID = "swingworld-golf-minimap-style";
const ICO_FLAG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M5 21V4"/><path d="M5 4h11l-2.2 4L16 12H5"/></svg>';
const ICO_CHEV = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>';

const MINIMAP_CSS = [
  ".gmm-card{position:fixed;right:12px;bottom:12px;width:196px;display:flex;flex-direction:column;padding:0;border-radius:2px;background:rgba(22,34,46,0.88);border:1px solid rgba(255,255,255,0.14);box-shadow:0 8px 24px rgba(0,0,0,0.45);pointer-events:auto;z-index:19;font-family:'Segoe UI','Inter',system-ui,sans-serif;color:#ffffff;user-select:none;overflow:hidden;}",
  ".gmm-header{height:32px;display:flex;align-items:center;justify-content:space-between;padding:0 9px;background:rgba(16,27,38,0.95);border-bottom:1px solid rgba(255,255,255,0.12);}",
  ".gmm-header-ico{display:inline-flex;align-items:center;color:#e2e8f0;opacity:0.92;width:18px;}",
  ".gmm-header-lie{flex:1;text-align:center;font-size:13px;font-weight:700;letter-spacing:0.02em;color:#ffffff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}",
  ".gmm-header-lie.rough{color:#fde047;}",
  ".gmm-header-lie.bunker{color:#fcd34d;}",
  ".gmm-header-lie.green{color:#86efac;}",
  ".gmm-toggle{all:unset;cursor:pointer;width:22px;height:22px;display:inline-flex;align-items:center;justify-content:center;color:#1e88e5;transition:transform 140ms ease,color 120ms ease;}",
  ".gmm-toggle:hover{color:#60a5fa;}",
  ".gmm-card.collapsed .gmm-toggle{transform:rotate(180deg);}",
  ".gmm-canvas-wrap{position:relative;width:100%;height:288px;background:#0a1918;cursor:crosshair;overflow:hidden;}",
  ".gmm-card.collapsed .gmm-canvas-wrap{display:none;}",
  ".gmm-canvas{width:100%;height:100%;display:block;}",
  ".gmm-split{position:absolute;top:6px;left:6px;right:6px;display:flex;justify-content:space-between;gap:4px;font-size:10px;font-weight:800;color:#ffffff;padding:3px 6px;border-radius:2px;background:rgba(16,27,38,0.88);border:1px solid rgba(30,136,229,0.55);font-variant-numeric:tabular-nums;pointer-events:none;}",
  ".gmm-slope-bar{height:28px;display:grid;grid-template-columns:1fr 1fr;background:rgba(14,23,32,0.95);border-top:1px solid rgba(255,255,255,0.12);font-variant-numeric:tabular-nums;}",
  ".gmm-slope-cell{display:flex;align-items:center;justify-content:center;gap:4px;font-size:11px;font-weight:700;color:#f8fafc;letter-spacing:0.02em;}",
  ".gmm-slope-cell:first-child{border-right:1px solid rgba(255,255,255,0.12);}",
  ".gmm-slope-lbl{font-size:9px;font-weight:700;color:#94a3b8;letter-spacing:0.05em;}",
].join("\n");

function ensureMinimapStyle(): void {
  if (typeof document === "undefined") return;
  const existing = document.getElementById(STYLE_ID);
  if (existing) {
    existing.textContent = MINIMAP_CSS;
    return;
  }
  const s = document.createElement("style");
  s.id = STYLE_ID;
  s.textContent = MINIMAP_CSS;
  document.head.appendChild(s);
}

function lieLabel(surf: CourseSurface): string {
  switch (surf) {
    case "tee": return "Tee";
    case "fairway": return "Fairway";
    case "green": return "Green";
    case "fringe": return L("Kant", "Fringe");
    case "bunker": return "Bunker";
    case "rough": return "Rough";
    case "water": return L("Vatten", "Water");
    default: return "Rough";
  }
}

export class GolfMinimap {
  private readonly root: HTMLDivElement | null = null;
  private readonly canvas: HTMLCanvasElement | null = null;
  private readonly lieEl: HTMLSpanElement | null = null;
  private readonly splitEl: HTMLDivElement | null = null;
  private readonly slopeUpEl: HTMLDivElement | null = null;
  private readonly slopeRightEl: HTMLDivElement | null = null;
  private readonly onAim: MinimapAimCallback;

  private field: CourseField | null = null;
  private state: MinimapState | null = null;
  private mapTransform = { cx: 0, cz: 0, rot: 0, scale: 1, w: 392, h: 576 };

  constructor(onAim: MinimapAimCallback) {
    this.onAim = onAim;
    if (typeof document === "undefined") return;
    ensureMinimapStyle();

    const root = document.createElement("div");
    root.className = "gmm-card";
    root.dataset.fgMinimap = "1";
    root.innerHTML = [
      '<div class="gmm-header">',
      '  <span class="gmm-header-ico">' + ICO_FLAG + "</span>",
      '  <span class="gmm-header-lie tee" data-gmm-lie>Tee</span>',
      '  <button type="button" class="gmm-toggle" data-gmm-toggle aria-label="Toggle minimap">' + ICO_CHEV + "</button>",
      "</div>",
      '<div class="gmm-canvas-wrap">',
      '  <canvas class="gmm-canvas" data-gmm-canvas width="392" height="576"></canvas>',
      '  <div class="gmm-split" data-gmm-split style="display:none"></div>',
      "</div>",
      '<div class="gmm-slope-bar">',
      '  <div class="gmm-slope-cell" data-gmm-slope-up>0.0° <span class="gmm-slope-lbl">UP</span></div>',
      '  <div class="gmm-slope-cell" data-gmm-slope-right>0.0° <span class="gmm-slope-lbl">RIGHT</span></div>',
      "</div>",
    ].join("\n");
    document.body.appendChild(root);

    for (const ev of ["pointerdown", "mousedown", "click", "touchstart"]) {
      root.addEventListener(ev, (e) => e.stopPropagation());
    }

    this.root = root;
    this.canvas = root.querySelector<HTMLCanvasElement>("[data-gmm-canvas]");
    this.lieEl = root.querySelector<HTMLSpanElement>("[data-gmm-lie]");
    this.splitEl = root.querySelector<HTMLDivElement>("[data-gmm-split]");
    this.slopeUpEl = root.querySelector<HTMLDivElement>("[data-gmm-slope-up]");
    this.slopeRightEl = root.querySelector<HTMLDivElement>("[data-gmm-slope-right]");

    const toggleBtn = root.querySelector<HTMLButtonElement>("[data-gmm-toggle]");
    toggleBtn?.addEventListener("click", (e) => {
      e.stopPropagation();
      root.classList.toggle("collapsed");
    });

    this.canvas?.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || !this.canvas || !this.field) return;
      e.preventDefault();
      e.stopPropagation();
      const rect = this.canvas.getBoundingClientRect();
      const px = ((e.clientX - rect.left) / Math.max(1, rect.width)) * this.canvas.width;
      const py = ((e.clientY - rect.top) / Math.max(1, rect.height)) * this.canvas.height;
      const world = this.canvasToWorld(px, py);
      this.onAim(world.x, world.z);
    });
  }

  setHole(field: CourseField): void {
    this.field = field;
    this.computeTransform();
    this.render();
  }

  update(state: MinimapState): void {
    this.state = state;
    if (this.lieEl) {
      this.lieEl.className = "gmm-header-lie " + state.lie;
      const pctSuffix = state.lieCarryPct < 100 ? " · " + state.lieCarryPct + "%" : "";
      this.lieEl.textContent = lieLabel(state.lie) + pctSuffix;
    }
    if (this.slopeUpEl) {
      const up = state.slopeUpDeg ?? 0;
      const absUp = Math.abs(up) < 0.05 ? 0 : Math.abs(up);
      const dirUp = up < -0.05 ? L("NED", "DOWN") : L("UPP", "UP");
      this.slopeUpEl.innerHTML = absUp.toFixed(1) + '° <span class="gmm-slope-lbl">' + dirUp + "</span>";
    }
    if (this.slopeRightEl) {
      const rt = state.slopeRightDeg ?? 0;
      const absRt = Math.abs(rt) < 0.05 ? 0 : Math.abs(rt);
      const dirRt = rt < -0.05 ? L("VÄN", "LEFT") : L("HÖG", "RIGHT");
      this.slopeRightEl.innerHTML = absRt.toFixed(1) + '° <span class="gmm-slope-lbl">' + dirRt + "</span>";
    }
    if (this.splitEl && this.field) {
      if (state.aimTarget) {
        const d1 = Math.round(Math.hypot(state.aimTarget.x - state.ballX, state.aimTarget.z - state.ballZ));
        const [px, pz] = this.field.pinPos;
        const d2 = Math.round(Math.hypot(px - state.aimTarget.x, pz - state.aimTarget.z));
        this.splitEl.style.display = "flex";
        this.splitEl.innerHTML =
          "<span>" + d1 + "m " + L("mål", "aim") + "</span>" +
          "<span>" + d2 + "m " + L("kvar", "left") + "</span>";
      } else {
        this.splitEl.style.display = "none";
      }
    }
    this.render();
  }

  private computeTransform(): void {
    if (!this.field || !this.canvas) return;
    const hole = this.field.hole;
    const [tx, tz] = hole.teePos;
    const [gx, gz] = hole.greenPos;
    // Rotate hole so tee->green always points straight UP on the minimap
    const heading = Math.atan2(gx - tx, -(gz - tz));
    const rot = -heading;

    const cosR = Math.cos(rot);
    const sinR = Math.sin(rot);
    const project = (x: number, z: number) => ({
      u: x * cosR + z * sinR,
      v: -x * sinR + z * cosR,
    });

    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
    const include = (x: number, z: number, pad = 16) => {
      const p = project(x, z);
      if (p.u - pad < minU) minU = p.u - pad;
      if (p.u + pad > maxU) maxU = p.u + pad;
      if (p.v - pad < minV) minV = p.v - pad;
      if (p.v + pad > maxV) maxV = p.v + pad;
    };
    include(tx, tz, 18);
    include(gx, gz, hole.greenRadius + 16);
    for (const s of this.field.samples) include(s.x, s.z, hole.fairwayWidth * 0.6 + 12);
    for (const b of hole.bunkers) include(b.x, b.z, Math.max(b.rx, b.rz) + 8);
    for (const wh of hole.waterHazards) include(wh.x, wh.z, Math.max(wh.rx, wh.rz) + 8);

    const spanU = Math.max(40, maxU - minU);
    const spanV = Math.max(60, maxV - minV);
    const w = this.canvas.width;
    const h = this.canvas.height;
    const scale = Math.min((w - 36) / spanU, (h - 36) / spanV);
    const midU = (minU + maxU) * 0.5;
    const midV = (minV + maxV) * 0.5;
    const cx = midU * cosR - midV * sinR;
    const cz = midU * sinR + midV * cosR;
    this.mapTransform = { cx, cz, rot, scale, w, h };
  }

  private worldToCanvas(x: number, z: number): { px: number; py: number } {
    const { cx, cz, rot, scale, w, h } = this.mapTransform;
    const dx = x - cx;
    const dz = z - cz;
    const cosR = Math.cos(rot);
    const sinR = Math.sin(rot);
    const u = dx * cosR + dz * sinR;
    const v = -dx * sinR + dz * cosR;
    return { px: w * 0.5 + u * scale, py: h * 0.5 + v * scale };
  }

  private canvasToWorld(px: number, py: number): { x: number; z: number } {
    const { cx, cz, rot, scale, w, h } = this.mapTransform;
    const u = (px - w * 0.5) / scale;
    const v = (py - h * 0.5) / scale;
    const cosR = Math.cos(rot);
    const sinR = Math.sin(rot);
    return {
      x: cx + u * cosR - v * sinR,
      z: cz + u * sinR + v * cosR,
    };
  }

  private render(): void {
    if (!this.canvas || !this.field) return;
    const ctx = this.canvas.getContext("2d");
    if (!ctx) return;
    const w = this.canvas.width;
    const h = this.canvas.height;
    const hole = this.field.hole;
    const sc = this.mapTransform.scale;

    ctx.clearRect(0, 0, w, h);
    // Natural GSPro-style overhead terrain backdrop
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, "#1c2a1b");
    bg.addColorStop(1, "#182419");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Water hazards
    for (const wh of hole.waterHazards) {
      const p = this.worldToCanvas(wh.x, wh.z);
      ctx.save();
      ctx.translate(p.px, p.py);
      ctx.rotate((wh.rot ?? 0) - this.mapTransform.rot);
      ctx.fillStyle = wh.kind === "lava" ? "rgba(239,68,68,0.72)" : "rgba(30,115,175,0.72)";
      ctx.strokeStyle = "rgba(147,197,253,0.45)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 0, Math.max(6, wh.rx * sc), Math.max(6, wh.rz * sc), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Sculpted fairway ribbon along centerline samples
    if (this.field.samples.length >= 2) {
      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.strokeStyle = "#3a6b31";
      ctx.lineWidth = Math.max(14, hole.fairwayWidth * sc);
      ctx.beginPath();
      this.field.samples.forEach((s, idx) => {
        const p = this.worldToCanvas(s.x, s.z);
        if (idx === 0) ctx.moveTo(p.px, p.py);
        else ctx.lineTo(p.px, p.py);
      });
      ctx.stroke();
      ctx.restore();
    }

    // Bunkers
    for (const b of hole.bunkers) {
      const p = this.worldToCanvas(b.x, b.z);
      ctx.save();
      ctx.translate(p.px, p.py);
      ctx.rotate((b.rot ?? 0) - this.mapTransform.rot);
      ctx.fillStyle = "#dfd0a6";
      ctx.beginPath();
      ctx.ellipse(0, 0, Math.max(4, b.rx * sc), Math.max(4, b.rz * sc), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Putting green
    const gp = this.worldToCanvas(hole.greenPos[0], hole.greenPos[1]);
    ctx.fillStyle = "#52a347";
    ctx.strokeStyle = "rgba(220,252,231,0.55)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(gp.px, gp.py, Math.max(10, hole.greenRadius * sc), 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Tee box
    const tp = this.worldToCanvas(hole.teePos[0], hole.teePos[1]);
    ctx.fillStyle = "#94a3b8";
    ctx.fillRect(tp.px - 8, tp.py - 5, 16, 10);

    // Subtle GSPro distance dots along fairway (midpoint marker on Par 4 / Par 5)
    if (this.state && this.field.samples.length >= 4 && hole.distanceM >= 260) {
      const midSample = this.field.samples[Math.floor(this.field.samples.length * 0.52)];
      if (midSample) {
        const mp = this.worldToCanvas(midSample.x, midSample.z);
        const dMid = Math.round(Math.hypot(midSample.x - this.state.ballX, midSample.z - this.state.ballZ));
        if (dMid > 45 && dMid < this.state.distanceToPinM - 45) {
          ctx.fillStyle = "#ffffff";
          ctx.beginPath();
          ctx.arc(mp.px, mp.py, 4, 0, Math.PI * 2);
          ctx.fill();
          ctx.font = "700 18px 'Segoe UI', system-ui, sans-serif";
          ctx.fillStyle = "rgba(255,255,255,0.92)";
          ctx.textAlign = "left";
          ctx.fillText(String(dMid), mp.px + 8, mp.py + 6);
        }
      }
    }

    // Pin flag dot
    const [pinX, pinZ] = this.field.pinPos;
    const pinP = this.worldToCanvas(pinX, pinZ);
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "rgba(0,0,0,0.45)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(pinP.px, pinP.py, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (this.state) {
      const bp = this.worldToCanvas(this.state.ballX, this.state.ballZ);
      const aimTarget = this.state.aimTarget;

      // Aim line
      ctx.save();
      ctx.strokeStyle = "rgba(255,255,255,0.85)";
      ctx.lineWidth = 2.5;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(bp.px, bp.py);
      if (aimTarget) {
        const ap = this.worldToCanvas(aimTarget.x, aimTarget.z);
        ctx.lineTo(ap.px, ap.py);
        ctx.stroke();
        ctx.strokeStyle = "rgba(250,204,21,0.75)";
        ctx.beginPath();
        ctx.moveTo(ap.px, ap.py);
        ctx.lineTo(pinP.px, pinP.py);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.strokeStyle = "#38bdf8";
        ctx.fillStyle = "rgba(56,189,248,0.32)";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(ap.px, ap.py, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        const dirX = Math.sin(this.state.aimHeading);
        const dirZ = -Math.cos(this.state.aimHeading);
        const dist = Math.min(this.state.distanceToPinM, 140);
        const ep = this.worldToCanvas(this.state.ballX + dirX * dist, this.state.ballZ + dirZ * dist);
        ctx.lineTo(ep.px, ep.py);
        ctx.stroke();
      }
      ctx.restore();

      // Current golf ball dot (GSPro red marker dot on tee/fairway)
      ctx.fillStyle = "#ef4444";
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(bp.px, bp.py, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  dispose(): void {
    this.root?.remove();
  }
}

