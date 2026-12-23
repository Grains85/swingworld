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
};

const STYLE_ID = "swingworld-golf-minimap-style";
const MINIMAP_CSS = [
  ".gmm-card{position:fixed;right:20px;top:var(--fg-minimap-top,82px);width:236px;display:flex;flex-direction:column;gap:8px;padding:8px;border-radius:12px;background:rgba(11,16,26,0.84);border:1px solid rgba(255,255,255,0.14);backdrop-filter:blur(14px);box-shadow:0 12px 32px rgba(0,0,0,0.48);pointer-events:auto;z-index:19;font-family:'SF Pro Display','Inter','Segoe UI',system-ui,sans-serif;color:#f8fafc;user-select:none;}",
  ".gmm-lie-badge{display:flex;align-items:center;justify-content:space-between;gap:6px;padding:6px 10px;border-radius:11px;font-size:12px;font-weight:900;letter-spacing:0.04em;border:1px solid rgba(255,255,255,0.14);background:rgba(255,255,255,0.06);font-variant-numeric:tabular-nums;}",
  ".gmm-lie-badge.tee,.gmm-lie-badge.fairway,.gmm-lie-badge.green,.gmm-lie-badge.fringe{background:rgba(34,197,94,0.16);border-color:rgba(74,222,128,0.42);color:#bbf7d0;}",
  ".gmm-lie-badge.rough{background:rgba(234,179,8,0.16);border-color:rgba(250,204,21,0.42);color:#fef08a;}",
  ".gmm-lie-badge.bunker{background:rgba(245,158,11,0.20);border-color:rgba(251,191,36,0.52);color:#fde68a;}",
  ".gmm-plays-row{display:flex;align-items:baseline;justify-content:space-between;padding:0 3px;font-size:12px;font-weight:800;color:#cbd5e1;font-variant-numeric:tabular-nums;}",
  ".gmm-plays-big{font-size:15px;font-weight:900;color:#38bdf8;}",
  ".gmm-canvas-wrap{position:relative;width:100%;height:238px;border-radius:12px;overflow:hidden;border:1px solid rgba(255,255,255,0.12);background:#071222;cursor:crosshair;}",
  ".gmm-canvas{width:100%;height:100%;display:block;}",
  ".gmm-hint{font-size:11px;font-weight:700;color:#94a3b8;text-align:center;line-height:1.25;}",
  ".gmm-split{display:flex;justify-content:space-between;gap:6px;font-size:11px;font-weight:800;color:#e2e8f0;padding:4px 8px;border-radius:8px;background:rgba(56,189,248,0.14);border:1px solid rgba(56,189,248,0.32);font-variant-numeric:tabular-nums;}",
].join("\n");

function ensureMinimapStyle(): void {
  if (typeof document === "undefined") return;
  if (document.getElementById(STYLE_ID)) return;
  const s = document.createElement("style");
  s.id = STYLE_ID;
  s.textContent = MINIMAP_CSS;
  document.head.appendChild(s);
}

function lieLabel(surf: CourseSurface): string {
  switch (surf) {
    case "tee": return "TEE";
    case "fairway": return "FAIRWAY";
    case "green": return "GREEN";
    case "fringe": return L("KANT", "FRINGE");
    case "bunker": return "BUNKER";
    case "rough": return "ROUGH";
    case "water": return L("VATTEN", "WATER");
    default: return "ROUGH";
  }
}

export class GolfMinimap {
  private readonly root: HTMLDivElement | null = null;
  private readonly canvas: HTMLCanvasElement | null = null;
  private readonly lieEl: HTMLDivElement | null = null;
  private readonly playsEl: HTMLDivElement | null = null;
  private readonly splitEl: HTMLDivElement | null = null;
  private readonly hintEl: HTMLDivElement | null = null;
  private readonly onAim: MinimapAimCallback;

  private field: CourseField | null = null;
  private state: MinimapState | null = null;
  private mapTransform = { cx: 0, cz: 0, rot: 0, scale: 1, w: 432, h: 476 };

  constructor(onAim: MinimapAimCallback) {
    this.onAim = onAim;
    if (typeof document === "undefined") return;
    ensureMinimapStyle();

    const root = document.createElement("div");
    root.className = "gmm-card";
    root.innerHTML = [
      '<div class="gmm-lie-badge tee" data-gmm-lie><span>TEE</span><span>100%</span></div>',
      '<div class="gmm-plays-row" data-gmm-plays><span>140m</span><span class="gmm-plays-big">Spelas 140m</span></div>',
      '<div class="gmm-canvas-wrap"><canvas class="gmm-canvas" data-gmm-canvas width="432" height="476"></canvas></div>',
      '<div class="gmm-split" data-gmm-split style="display:none"></div>',
      '<div class="gmm-hint" data-gmm-hint>Klicka på kartan för att sikta</div>',
    ].join("\n");
    document.body.appendChild(root);

    this.root = root;
    this.canvas = root.querySelector<HTMLCanvasElement>("[data-gmm-canvas]");
    this.lieEl = root.querySelector<HTMLDivElement>("[data-gmm-lie]");
    this.playsEl = root.querySelector<HTMLDivElement>("[data-gmm-plays]");
    this.splitEl = root.querySelector<HTMLDivElement>("[data-gmm-split]");
    this.hintEl = root.querySelector<HTMLDivElement>("[data-gmm-hint]");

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
      this.lieEl.className = "gmm-lie-badge " + state.lie;
      const carryTxt = state.lieCarryPct < 100 ? state.lieCarryPct + "% carry" : "100%";
      this.lieEl.innerHTML = "<span>" + lieLabel(state.lie) + "</span><span>" + carryTxt + "</span>";
    }
    if (this.playsEl) {
      const elevRounded = Math.round(state.elevDeltaM);
      const elevTxt = elevRounded === 0 ? "±0m" : elevRounded > 0 ? "▲" + elevRounded + "m" : "▼" + Math.abs(elevRounded) + "m";
      this.playsEl.innerHTML =
        "<span>" + Math.round(state.distanceToPinM) + "m · " + elevTxt + "</span>" +
        '<span class="gmm-plays-big">' + L("Spelas", "Plays") + " " + state.playsLikeM + "m</span>";
    }
    if (this.hintEl) {
      this.hintEl.textContent = L("Klicka på kartan för att sikta", "Click map to aim");
    }
    if (this.splitEl && this.field) {
      if (state.aimTarget) {
        const d1 = Math.round(Math.hypot(state.aimTarget.x - state.ballX, state.aimTarget.z - state.ballZ));
        const [px, pz] = this.field.pinPos;
        const d2 = Math.round(Math.hypot(px - state.aimTarget.x, pz - state.aimTarget.z));
        this.splitEl.style.display = "flex";
        this.splitEl.innerHTML =
          "<span>🎯 " + d1 + "m " + L("till mål", "to aim") + "</span>" +
          "<span>⛳ " + d2 + "m " + L("kvar", "left") + "</span>";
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
    // Invert midU/midV back to world center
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
    // Dark rough backdrop
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, "#0b1e1b");
    bg.addColorStop(1, "#091722");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Water hazards
    for (const wh of hole.waterHazards) {
      const p = this.worldToCanvas(wh.x, wh.z);
      ctx.save();
      ctx.translate(p.px, p.py);
      ctx.rotate((wh.rot ?? 0) - this.mapTransform.rot);
      ctx.fillStyle = wh.kind === "lava" ? "rgba(239,68,68,0.68)" : "rgba(14,165,233,0.58)";
      ctx.strokeStyle = "rgba(125,211,252,0.5)";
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
      ctx.strokeStyle = "#2f8540";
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
      ctx.fillStyle = "#e7d3a1";
      ctx.beginPath();
      ctx.ellipse(0, 0, Math.max(4, b.rx * sc), Math.max(4, b.rz * sc), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Putting green
    const gp = this.worldToCanvas(hole.greenPos[0], hole.greenPos[1]);
    ctx.fillStyle = "#4ade80";
    ctx.strokeStyle = "rgba(187,247,208,0.65)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(gp.px, gp.py, Math.max(10, hole.greenRadius * sc), 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Tee box
    const tp = this.worldToCanvas(hole.teePos[0], hole.teePos[1]);
    ctx.fillStyle = "#94a3b8";
    ctx.fillRect(tp.px - 8, tp.py - 5, 16, 10);

    // Pin flag
    const [pinX, pinZ] = this.field.pinPos;
    const pinP = this.worldToCanvas(pinX, pinZ);
    ctx.strokeStyle = "rgba(250,204,21,0.55)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(pinP.px, pinP.py, 11, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "#ef4444";
    ctx.beginPath();
    ctx.arc(pinP.px, pinP.py, 5, 0, Math.PI * 2);
    ctx.fill();

    if (this.state) {
      const bp = this.worldToCanvas(this.state.ballX, this.state.ballZ);
      const aimTarget = this.state.aimTarget;

      // Aim line
      ctx.save();
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 3;
      ctx.setLineDash([9, 7]);
      ctx.beginPath();
      ctx.moveTo(bp.px, bp.py);
      if (aimTarget) {
        const ap = this.worldToCanvas(aimTarget.x, aimTarget.z);
        ctx.lineTo(ap.px, ap.py);
        ctx.stroke();
        // Secondary line from aim point to pin
        ctx.strokeStyle = "rgba(250,204,21,0.75)";
        ctx.beginPath();
        ctx.moveTo(ap.px, ap.py);
        ctx.lineTo(pinP.px, pinP.py);
        ctx.stroke();
        ctx.setLineDash([]);
        // Aim target reticle
        ctx.strokeStyle = "#38bdf8";
        ctx.fillStyle = "rgba(56,189,248,0.28)";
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

      // Current golf ball dot
      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = "#0ea5e9";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(bp.px, bp.py, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  dispose(): void {
    this.root?.remove();
  }
}
