import { L } from "../i18n/index";
import type { CourseField } from "../modes/fantasy/course/courseTerrain";
import { BlockType } from "../modes/fantasy/course/blockField";
import type { CourseSurface } from "../modes/fantasy/course/courseTypes";

export type MinimapAimCallback = (worldX: number, worldZ: number) => void;

export type MinimapState = {
  /** The tee the active player plays this hole from (defaults to the back tee). */
  teeX?: number;
  teeZ?: number;
  teeCss?: string;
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
  ".gmm-card.gmm-recovering{visibility:hidden;}",
  ".gmm-card{position:fixed;right:12px;bottom:12px;width:236px;display:flex;flex-direction:column;padding:0;border-radius:2px;background:rgba(22,34,46,0.88);border:1px solid rgba(255,255,255,0.14);box-shadow:0 8px 24px rgba(0,0,0,0.45);pointer-events:auto;z-index:19;font-family:'Segoe UI','Inter',system-ui,sans-serif;color:#ffffff;user-select:none;overflow:hidden;}",
  ".gmm-header{height:32px;display:flex;align-items:center;justify-content:space-between;padding:0 9px;background:rgba(16,27,38,0.95);border-bottom:1px solid rgba(255,255,255,0.12);}",
  ".gmm-header-ico{display:inline-flex;align-items:center;color:#e2e8f0;opacity:0.92;width:18px;}",
  ".gmm-header-lie{flex:1;text-align:center;font-size:13px;font-weight:700;letter-spacing:0.02em;color:#ffffff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}",
  ".gmm-header-lie.rough{color:#fde047;}",
  ".gmm-header-lie.bunker{color:#fcd34d;}",
  ".gmm-header-lie.green{color:#86efac;}",
  ".gmm-toggle{all:unset;cursor:pointer;width:22px;height:22px;display:inline-flex;align-items:center;justify-content:center;color:#1e88e5;transition:transform 140ms ease,color 120ms ease;}",
  ".gmm-toggle:hover{color:#60a5fa;}",
  ".gmm-card.collapsed .gmm-toggle{transform:rotate(180deg);}",
  ".gmm-canvas-wrap{position:relative;width:100%;height:347px;background:#0a1918;cursor:crosshair;overflow:hidden;}",
  ".gmm-card.collapsed .gmm-canvas-wrap{display:none;}",
  ".gmm-canvas{width:100%;height:100%;display:block;}",
  ".gmm-split{position:absolute;top:6px;left:6px;right:6px;display:flex;justify-content:space-between;gap:4px;font-size:12px;font-weight:800;color:#ffffff;padding:4px 8px;border-radius:2px;background:rgba(16,27,38,0.88);border:1px solid rgba(30,136,229,0.55);font-variant-numeric:tabular-nums;pointer-events:none;}",
  ".gmm-slope-bar{height:28px;display:grid;grid-template-columns:1fr 1fr;background:rgba(14,23,32,0.95);border-top:1px solid rgba(255,255,255,0.12);font-variant-numeric:tabular-nums;}",
  ".gmm-slope-cell{display:flex;align-items:center;justify-content:center;gap:4px;font-size:13px;font-weight:800;color:#ffffff;letter-spacing:0.02em;}",
  ".gmm-slope-cell:first-child{border-right:1px solid rgba(255,255,255,0.12);}",
  ".gmm-slope-lbl{font-size:13px;font-weight:800;color:#cbd5e1;letter-spacing:0.05em;}",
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
    case "semi": return L("Semiruff", "First cut");
    case "bunker": return "Bunker";
    case "rough": return "Rough";
    case "water": return L("Vatten", "Water");
    default: return "Rough";
  }
}

/** What a Block World block is called on the map (grass is the rough it already is). */
const BLOCK_KINDS: Record<number, string> = {
  [BlockType.Stone]: "b-stone",
  [BlockType.Snow]: "b-snow",
  [BlockType.Sand]: "b-sand",
  [BlockType.Basalt]: "b-basalt",
  [BlockType.Lava]: "b-lava",
  [BlockType.Terracotta]: "b-terracotta",
  [BlockType.Farmland]: "b-farmland",
  [BlockType.Wheat]: "b-wheat",
  [BlockType.Path]: "b-path",
  [BlockType.Void]: "b-void",
  [BlockType.RedSand]: "b-redsand",
  [BlockType.EmberRock]: "b-ember-rock",
  [BlockType.Jungle]: "b-jungle",
};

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
  private mapTransform = { cx: 0, cz: 0, rot: 0, scale: 1, w: 472, h: 694 };
  /** The ground as it really is (surfaces, relief, water), painted once per hole and view. */
  private terrainLayer: HTMLCanvasElement | null = null;
  private trees: { x: number; z: number }[] = [];
  /** Ball position the current view was framed for; a ball outside it re-frames the map. */
  private framedForBall: { x: number; z: number } | null = null;

  setRecovering(active: boolean): void {
    this.root?.classList.toggle("gmm-recovering", active);
  }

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
      '  <canvas class="gmm-canvas" data-gmm-canvas width="472" height="694"></canvas>',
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
    this.trees = [];
    this.framedForBall = null;
    this.computeTransform();
    this.paintTerrain();
    this.render();
  }

  /** Where the trees of the hole stand; drawn on the map so the woods beside the fairway can be seen. */
  setTrees(trees: { x: number; z: number }[]): void {
    this.trees = trees;
    this.render();
  }

  /**
   * Paints the surroundings from the same ground the ball is played on: rough, fairway, fringe,
   * green, sand, water and cliffs, shaded by the lie of the land so hills and hollows show.
   * Done at a quarter of the canvas size (it is only a backdrop) and scaled up when drawn.
   */
  private paintTerrain(): void {
    if (!this.field || !this.canvas || typeof document === "undefined") return;
    const W = Math.round(this.canvas.width / 4);
    const H = Math.round(this.canvas.height / 4);
    const layer = this.terrainLayer ?? document.createElement("canvas");
    layer.width = W;
    layer.height = H;
    const ctx = layer.getContext("2d");
    if (!ctx) return;
    const img = ctx.createImageData(W, H);
    const field = this.field;
    const b = field.bounds;
    const base: Record<string, [number, number, number]> = {
      rough: [44, 78, 42],
      fairway: [74, 136, 62],
      semi: [62, 118, 54],
      fringe: [86, 150, 70],
      green: [104, 176, 84],
      tee: [96, 150, 96],
      bunker: [224, 208, 164],
      water: [38, 112, 172],
      cliff: [98, 92, 82],
      "b-stone": [122, 122, 126],
      "b-snow": [226, 232, 240],
      "b-sand": [212, 196, 148],
      "b-basalt": [60, 58, 66],
      "b-lava": [228, 96, 30],
      "b-terracotta": [176, 100, 66],
      "b-farmland": [112, 80, 50],
      "b-wheat": [204, 170, 72],
      "b-path": [152, 128, 90],
      "b-void": [16, 20, 32],
      "b-redsand": [190, 104, 52],
      "b-ember-rock": [112, 42, 40],
      "b-jungle": [44, 104, 48],
    };
    const heights = new Float32Array(W * H);
    const kinds: string[] = new Array(W * H);
    for (let j = 0; j < H; j++) {
      for (let i = 0; i < W; i++) {
        const w = this.canvasToWorld((i + 0.5) * 4, (j + 0.5) * 4);
        const inside = w.x > b.minX && w.x < b.maxX && w.z > b.minZ && w.z < b.maxZ;
        const x = Math.min(b.maxX - 0.5, Math.max(b.minX + 0.5, w.x));
        const z = Math.min(b.maxZ - 0.5, Math.max(b.minZ + 0.5, w.z));
        heights[j * W + i] = field.sampleHeight(x, z);
        let kind: string = inside ? field.sampleSurface(x, z) : heights[j * W + i] < field.waterLevel ? "water" : "rough";
        // The Block World beside the hole is made of many things: show what the blocks are
        // (lava is not water, and the drop between sky islands is neither).
        if (field.block && (kind === "rough" || kind === "water" || kind === "cliff")) {
          const blockKind = BLOCK_KINDS[field.block.at(w.x, w.z).type];
          if (blockKind && (kind !== "water" || blockKind === "b-lava" || blockKind === "b-void")) kind = blockKind;
        }
        kinds[j * W + i] = kind;
      }
    }
    const metresPerCell = 4 / this.mapTransform.scale;
    for (let j = 0; j < H; j++) {
      for (let i = 0; i < W; i++) {
        const k = j * W + i;
        const col = field.hole.waterHazards.some((wh) => wh.kind === "lava") && kinds[k] === "water" ? [200, 70, 40] : (base[kinds[k]] ?? base.rough);
        // light from the upper left: slopes facing it are lighter, those facing away darker
        const hl = heights[j * W + Math.max(0, i - 1)], hr = heights[j * W + Math.min(W - 1, i + 1)];
        const hu = heights[Math.max(0, j - 1) * W + i], hd = heights[Math.min(H - 1, j + 1) * W + i];
        const shade = kinds[k] === "water" || kinds[k] === "b-lava" || kinds[k] === "b-void" ? 1 : Math.max(0.62, Math.min(1.38, 1 + ((hr - hl) + (hd - hu)) / metresPerCell * -0.9));
        img.data[k * 4] = Math.min(255, col[0] * shade);
        img.data[k * 4 + 1] = Math.min(255, col[1] * shade);
        img.data[k * 4 + 2] = Math.min(255, col[2] * shade);
        img.data[k * 4 + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    this.terrainLayer = layer;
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
    // A wide margin all round: what lies beside the hole (woods, water, the next hill) is what the
    // map is for. A ball that has strayed outside it is taken into the frame as well.
    include(tx, tz, 45);
    include(gx, gz, hole.greenRadius + 55);
    for (const s of this.field.samples) include(s.x, s.z, hole.fairwayWidth * 0.5 + 58);
    for (const b of hole.bunkers) include(b.x, b.z, Math.max(b.rx, b.rz) + 14);
    for (const wh of hole.waterHazards) include(wh.x, wh.z, Math.min(60, Math.max(wh.rx, wh.rz)) + 10);
    if (this.framedForBall) include(this.framedForBall.x, this.framedForBall.z, 30);

    const spanU = Math.max(40, maxU - minU);
    const spanV = Math.max(60, maxV - minV);
    const w = this.canvas.width;
    const h = this.canvas.height;
    const scale = Math.min((w - 8) / spanU, (h - 8) / spanV);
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
    // A ball outside the frame (a wild slice, a shot through the green) re-frames the map around it.
    if (this.state) {
      const bp0 = this.worldToCanvas(this.state.ballX, this.state.ballZ);
      if (bp0.px < 14 || bp0.px > w - 14 || bp0.py < 14 || bp0.py > h - 14) {
        this.framedForBall = { x: this.state.ballX, z: this.state.ballZ };
        this.computeTransform();
        this.paintTerrain();
      }
    }
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, "#1c2a1b");
    bg.addColorStop(1, "#182419");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    if (this.terrainLayer) {
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(this.terrainLayer, 0, 0, w, h);
    }
    // Trees: the woods along the hole
    if (this.trees.length) {
      const r = Math.max(2.2, 3.4 * sc);
      ctx.fillStyle = "rgba(18,52,24,0.9)";
      for (const t of this.trees) {
        const p = this.worldToCanvas(t.x, t.z);
        if (p.px < -4 || p.px > w + 4 || p.py < -4 || p.py > h + 4) continue;
        ctx.beginPath();
        ctx.arc(p.px, p.py, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = "rgba(60,112,52,0.85)";
      for (const t of this.trees) {
        const p = this.worldToCanvas(t.x, t.z);
        if (p.px < -4 || p.px > w + 4 || p.py < -4 || p.py > h + 4) continue;
        ctx.beginPath();
        ctx.arc(p.px - r * 0.25, p.py - r * 0.25, r * 0.55, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Range arcs from the ball, every 50 m, toward the hole
    if (this.state) {
      const bp1 = this.worldToCanvas(this.state.ballX, this.state.ballZ);
      ctx.save();
      ctx.strokeStyle = "rgba(255,255,255,0.28)";
      ctx.fillStyle = "rgba(255,255,255,0.75)";
      ctx.lineWidth = 1.5;
      ctx.font = "700 15px 'Segoe UI', system-ui, sans-serif";
      ctx.textAlign = "left";
      for (let d = 50; d <= 300; d += 50) {
        if (d > this.state.distanceToPinM + 60) break;
        ctx.beginPath();
        ctx.arc(bp1.px, bp1.py, d * sc, 0, Math.PI * 2);
        ctx.stroke();
        const ly = bp1.py - d * sc;
        if (ly > 16 && ly < h - 6) ctx.fillText(String(d), Math.min(w - 34, bp1.px + 6), ly - 3);
      }
      ctx.restore();
    }

    // Water hazards
    for (const wh of hole.waterHazards) {
      const p = this.worldToCanvas(wh.x, wh.z);
      ctx.save();
      ctx.translate(p.px, p.py);
      ctx.rotate((wh.rot ?? 0) - this.mapTransform.rot);
      ctx.fillStyle = this.terrainLayer ? "rgba(0,0,0,0)" : wh.kind === "lava" ? "rgba(239,68,68,0.72)" : "rgba(30,115,175,0.72)";
      ctx.strokeStyle = this.terrainLayer ? "rgba(0,0,0,0)" : "rgba(147,197,253,0.45)";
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
      ctx.strokeStyle = this.terrainLayer ? "rgba(90,160,74,0.18)" : "#3a6b31";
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
    const tp = this.state?.teeX !== undefined && this.state?.teeZ !== undefined
      ? this.worldToCanvas(this.state.teeX, this.state.teeZ)
      : this.worldToCanvas(hole.teePos[0], hole.teePos[1]);
    ctx.fillStyle = this.state?.teeCss ?? "#94a3b8";
    ctx.fillRect(tp.px - 8, tp.py - 5, 16, 10);
    ctx.strokeStyle = "rgba(15,23,42,0.55)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(tp.px - 8, tp.py - 5, 16, 10);

    // Subtle distance dots along fairway (midpoint marker on Par 4 / Par 5)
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
        // click -> flag: subtle translucent champagne dashes complete the layup triangle
        ctx.strokeStyle = "rgba(230,211,163,0.62)";
        ctx.lineWidth = 1.8;
        ctx.setLineDash([5, 6]);
        ctx.beginPath();
        ctx.moveTo(ap.px, ap.py);
        ctx.lineTo(pinP.px, pinP.py);
        ctx.stroke();
        ctx.setLineDash([]);
        // Persistent clicked aim point: refined premium-golf landing point (thin champagne ring +
        // tiny warm-white centre dot) with the distance from the ball, kept until the next click
        // or the next shot (aimTarget is cleared when a shot is struck).
        ctx.setLineDash([]);
        ctx.save();
        // hairline dark halo so the thin ring reads on bright sand and dark trees alike
        ctx.strokeStyle = "rgba(8,12,10,0.45)";
        ctx.lineWidth = 3.4;
        ctx.beginPath();
        ctx.arc(ap.px, ap.py, 8.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = "rgba(14,20,18,0.28)";
        ctx.strokeStyle = "rgba(230,211,163,0.95)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(ap.px, ap.py, 8.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#FAF8F2";
        ctx.beginPath();
        ctx.arc(ap.px, ap.py, 2.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "rgba(8,12,10,0.55)";
        ctx.lineWidth = 0.8;
        ctx.stroke();
        ctx.restore();

        const dAim = Math.hypot(aimTarget.x - this.state.ballX, aimTarget.z - this.state.ballZ);
        const label = dAim < 40 ? dAim.toFixed(1).replace(".", L(",", ".")) + " m" : Math.round(dAim) + " m";
        // remaining distance from the clicked point to the flag (hidden when clicked on the flag)
        const dLeft = Math.hypot(pinX - aimTarget.x, pinZ - aimTarget.z);
        const remain = dLeft < 0.5 ? "" : (dLeft < 40 ? dLeft.toFixed(1).replace(".", L(",", ".")) : String(Math.round(dLeft))) + " m " + L("kvar", "to pin");
        ctx.save();
        ctx.font = "600 19px 'Segoe UI', system-ui, sans-serif";
        const tw = ctx.measureText(label).width;
        ctx.font = "600 14px 'Segoe UI', system-ui, sans-serif";
        const rw = remain ? ctx.measureText(remain).width : 0;
        ctx.font = "600 19px 'Segoe UI', system-ui, sans-serif";
        const bw = Math.max(tw, rw) + 18;
        const bh = remain ? 46 : 28;
        // beside the marker, on the side away from the map edge and from the flag
        let lx = ap.px + 24;
        if (lx + bw > w - 6 || (pinP.px > ap.px && pinP.px < lx + bw && Math.abs(pinP.py - ap.py) < (remain ? 36 : 26))) lx = ap.px - 24 - bw;
        lx = Math.max(6, Math.min(w - 6 - bw, lx));
        let ly = ap.py - bh * 0.5;
        ly = Math.max(40, Math.min(h - 6 - bh, ly));
        ctx.save();
        ctx.shadowColor = "rgba(0,0,0,0.32)";
        ctx.shadowBlur = 8;
        ctx.shadowOffsetY = 2;
        ctx.fillStyle = "rgba(14,20,18,0.80)";
        ctx.strokeStyle = "rgba(240,232,210,0.38)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        const rr = 7;
        ctx.moveTo(lx + rr, ly);
        ctx.arcTo(lx + bw, ly, lx + bw, ly + bh, rr);
        ctx.arcTo(lx + bw, ly + bh, lx, ly + bh, rr);
        ctx.arcTo(lx, ly + bh, lx, ly, rr);
        ctx.arcTo(lx, ly, lx + bw, ly, rr);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
        ctx.fillStyle = "#FAF8F2";
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        if (remain) {
          ctx.fillText(label, lx + 9, ly + 15);
          ctx.font = "600 14px 'Segoe UI', system-ui, sans-serif";
          ctx.fillStyle = "rgba(236,220,180,0.92)";
          ctx.fillText(remain, lx + 9, ly + 34);
        } else {
          ctx.fillText(label, lx + 9, ly + bh * 0.5 + 1);
        }
        ctx.restore();
      } else {
        const dirX = Math.sin(this.state.aimHeading);
        const dirZ = -Math.cos(this.state.aimHeading);
        const dist = Math.min(this.state.distanceToPinM, 140);
        const ep = this.worldToCanvas(this.state.ballX + dirX * dist, this.state.ballZ + dirZ * dist);
        ctx.lineTo(ep.px, ep.py);
        ctx.stroke();
      }
      ctx.restore();

      // Current golf ball dot (red marker dot on tee/fairway)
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

