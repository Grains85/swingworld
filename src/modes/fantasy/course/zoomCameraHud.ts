// The zoom camera's HUD pill: hidden at 1x, a dark-glass broadcast camera badge while zoomed in,
// with the zoom level, the distance to the target and - / + / x buttons.
import { L } from "../../../i18n/index";
import { formatZoom, MAX_ZOOM_STEP, ZOOM_STEPS } from "./zoomCamera";

const STYLE_ID = "sw-zoom-cam-style";
const CSS = `
.sw-zoom-cam{position:fixed;left:50%;bottom:84px;transform:translate(-50%,14px);z-index:26;display:flex;align-items:center;gap:10px;
  padding:8px 10px 8px 14px;border-radius:999px;background:rgba(10,16,24,0.86);border:1.5px solid rgba(255,255,255,0.28);
  box-shadow:0 10px 30px rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,255,255,0.12);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);
  color:#fff;font-family:inherit;pointer-events:auto;opacity:0;visibility:hidden;transition:opacity .22s ease,transform .22s ease,visibility 0s linear .22s;
  user-select:none;-webkit-user-select:none;}
.sw-zoom-cam.on{opacity:1;visibility:visible;transform:translate(-50%,0);transition:opacity .18s ease,transform .18s ease;}
.sw-zoom-cam .zc-badge{position:relative;width:30px;height:22px;flex:0 0 auto;}
.sw-zoom-cam .zc-badge i{position:absolute;width:9px;height:9px;border:2.5px solid #ffd166;}
.sw-zoom-cam .zc-badge i:nth-child(1){left:0;top:0;border-right:0;border-bottom:0;}
.sw-zoom-cam .zc-badge i:nth-child(2){right:0;top:0;border-left:0;border-bottom:0;}
.sw-zoom-cam .zc-badge i:nth-child(3){left:0;bottom:0;border-right:0;border-top:0;}
.sw-zoom-cam .zc-badge i:nth-child(4){right:0;bottom:0;border-left:0;border-top:0;}
.sw-zoom-cam .zc-badge b{position:absolute;left:50%;top:50%;width:7px;height:7px;margin:-3.5px 0 0 -3.5px;border-radius:50%;background:#ff5a3c;box-shadow:0 0 8px rgba(255,90,60,.9);}
.sw-zoom-cam .zc-title{font-size:13px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:rgba(255,255,255,.82);white-space:nowrap;}
.sw-zoom-cam .zc-level{font-size:26px;font-weight:800;line-height:1;min-width:64px;text-align:center;color:#fff;font-variant-numeric:tabular-nums;text-shadow:0 1px 2px rgba(0,0,0,.6);}
.sw-zoom-cam .zc-dist{font-size:15px;font-weight:700;color:#ffd166;white-space:nowrap;min-width:52px;}
.sw-zoom-cam .zc-steps{display:flex;gap:4px;align-items:center;margin:0 2px;}
.sw-zoom-cam .zc-steps i{width:7px;height:7px;border-radius:50%;background:rgba(255,255,255,.28);}
.sw-zoom-cam .zc-steps i.on{background:#ffd166;}
.sw-zoom-cam button{width:40px;height:40px;border-radius:50%;border:1.5px solid rgba(255,255,255,.32);background:rgba(255,255,255,.10);
  color:#fff;font-size:24px;font-weight:800;line-height:1;cursor:pointer;display:flex;align-items:center;justify-content:center;padding:0;font-family:inherit;}
.sw-zoom-cam button:hover{background:rgba(255,255,255,.22);}
.sw-zoom-cam button:disabled{opacity:.35;cursor:default;}
.sw-zoom-cam button.zc-close{font-size:20px;background:rgba(255,90,60,.22);border-color:rgba(255,120,90,.55);}
.sw-zoom-cam button.zc-close:hover{background:rgba(255,90,60,.42);}
body.kids-mode .sw-zoom-cam{border-color:rgba(255,209,102,.6);}
`;

export class ZoomCameraHud {
  readonly root: HTMLDivElement;
  private levelEl: HTMLSpanElement;
  private distEl: HTMLSpanElement;
  private titleEl: HTMLSpanElement;
  private inBtn: HTMLButtonElement;
  private outBtn: HTMLButtonElement;
  private closeBtn: HTMLButtonElement;
  private dots: HTMLElement[] = [];
  private shown = false;
  private lastLevel = "";
  private lastDist = "";

  constructor(handlers: { onIn: () => void; onOut: () => void; onClose: () => void }) {
    if (!document.getElementById(STYLE_ID)) {
      const style = document.createElement("style");
      style.id = STYLE_ID;
      style.textContent = CSS;
      document.head.append(style);
    }
    const root = document.createElement("div");
    root.className = "sw-zoom-cam";
    root.setAttribute("aria-hidden", "true");
    const badge = document.createElement("span");
    badge.className = "zc-badge";
    for (let i = 0; i < 4; i++) badge.append(document.createElement("i"));
    badge.append(document.createElement("b"));
    this.titleEl = document.createElement("span");
    this.titleEl.className = "zc-title";
    this.levelEl = document.createElement("span");
    this.levelEl.className = "zc-level";
    const steps = document.createElement("span");
    steps.className = "zc-steps";
    for (let i = 1; i <= MAX_ZOOM_STEP; i++) {
      const d = document.createElement("i");
      steps.append(d);
      this.dots.push(d);
    }
    this.distEl = document.createElement("span");
    this.distEl.className = "zc-dist";
    const mk = (cls: string, text: string, fn: () => void) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = cls;
      b.textContent = text;
      b.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        b.blur();
        fn();
      });
      return b;
    };
    this.outBtn = mk("zc-out", "\u2212", handlers.onOut);
    this.inBtn = mk("zc-in", "+", handlers.onIn);
    this.closeBtn = mk("zc-close", "\u00d7", handlers.onClose);
    root.append(badge, this.titleEl, this.levelEl, steps, this.distEl, this.outBtn, this.inBtn, this.closeBtn);
    // a press on the pill must never aim or play a shot
    for (const t of ["pointerdown", "mousedown", "pointerup", "mouseup", "dblclick", "touchstart", "wheel"] as const) {
      root.addEventListener(t, (e) => e.stopPropagation());
    }
    document.body.append(root);
    this.root = root;
    this.relabel();
  }

  relabel(): void {
    this.titleEl.textContent = L("Zoomkamera", "Zoom camera");
    const tip = L("Zoomkamera (+ / -)", "Zoom camera (+ / -)");
    this.root.title = tip;
    this.inBtn.title = L("Zooma in (+)", "Zoom in (+)");
    this.outBtn.title = L("Zooma ut (-)", "Zoom out (-)");
    this.closeBtn.title = L("Stäng zoomkameran (Esc)", "Close the zoom camera (Esc)");
    this.inBtn.setAttribute("aria-label", this.inBtn.title);
    this.outBtn.setAttribute("aria-label", this.outBtn.title);
    this.closeBtn.setAttribute("aria-label", this.closeBtn.title);
  }

  /** step: chosen step; level: the step's zoom factor shown as text; distM: distance to the target. */
  update(visible: boolean, step: number, distM: number | null): void {
    if (visible !== this.shown) {
      this.shown = visible;
      this.root.classList.toggle("on", visible);
      this.root.setAttribute("aria-hidden", visible ? "false" : "true");
    }
    if (!visible) return;
    const s = Math.max(1, Math.min(MAX_ZOOM_STEP, step));
    const level = formatZoom(ZOOM_STEPS[s]);
    if (level !== this.lastLevel) {
      this.lastLevel = level;
      this.levelEl.textContent = level;
      this.dots.forEach((d, i) => d.classList.toggle("on", i < s));
      this.inBtn.disabled = s >= MAX_ZOOM_STEP;
    }
    const dist = distM !== null && Number.isFinite(distM) ? Math.round(distM) + " m" : "";
    if (dist !== this.lastDist) {
      this.lastDist = dist;
      this.distEl.textContent = dist;
    }
  }

  dispose(): void {
    this.root.remove();
  }
}

