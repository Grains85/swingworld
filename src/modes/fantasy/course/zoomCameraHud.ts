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
.sw-zoom-cam .zc-badge{flex:0 0 auto;width:26px;height:26px;border-radius:50%;display:flex;align-items:center;justify-content:center;
  background:rgba(232,205,150,.14);border:1px solid rgba(232,205,150,.55);color:#e8cd96;}
.sw-zoom-cam .zc-badge svg{width:16px;height:16px;display:block;}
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
.sw-zoom-cam button.zc-close{font-size:20px;color:rgba(255,255,255,.85);}
.sw-zoom-cam button.zc-center{font-size:19px;color:#e8cd96;border-color:rgba(232,205,150,.6);display:none;}
.sw-zoom-cam.panned button.zc-center{display:flex;}
.sw-zoom-cam .zc-hint{font-size:11.5px;font-weight:600;letter-spacing:.06em;color:rgba(255,255,255,.62);white-space:nowrap;padding:0 2px;}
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
  private centerBtn: HTMLButtonElement;
  private hintEl: HTMLSpanElement;
  private panned = false;
  private dots: HTMLElement[] = [];
  private shown = false;
  private lastLevel = "";
  private lastDist = "";

  constructor(handlers: { onIn: () => void; onOut: () => void; onClose: () => void; onCenter?: () => void }) {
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
    // a clean, understated camera glyph (no corner brackets, no red dot)
    badge.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">' +
      '<path d="M3 8.5h3.2l1.6-2.3h8.4l1.6 2.3H21v10.5H3z"/><circle cx="12" cy="13.6" r="3.4"/></svg>';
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
    this.centerBtn = mk("zc-center", "\u25ce", () => handlers.onCenter?.());
    this.closeBtn = mk("zc-close", "\u00d7", handlers.onClose);
    this.hintEl = document.createElement("span");
    this.hintEl.className = "zc-hint";
    root.append(badge, this.titleEl, this.levelEl, steps, this.distEl, this.outBtn, this.inBtn, this.centerBtn, this.closeBtn, this.hintEl);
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
    this.centerBtn.title = L("Titta rakt fram igen (C)", "Look straight ahead again (C)");
    this.centerBtn.setAttribute("aria-label", this.centerBtn.title);
    this.hintEl.textContent = L("Dra \u00b7 \u2190 \u2192 \u2191 \u2193", "Drag \u00b7 \u2190 \u2192 \u2191 \u2193");
    this.inBtn.setAttribute("aria-label", this.inBtn.title);
    this.outBtn.setAttribute("aria-label", this.outBtn.title);
    this.closeBtn.setAttribute("aria-label", this.closeBtn.title);
  }

  /** step: chosen step; level: the step's zoom factor shown as text; distM: distance to the target. */
  update(visible: boolean, step: number, distM: number | null, panned = false): void {
    if (visible !== this.shown) {
      this.shown = visible;
      this.root.classList.toggle("on", visible);
      this.root.setAttribute("aria-hidden", visible ? "false" : "true");
    }
    if (!visible) panned = false;
    if (panned !== this.panned) {
      this.panned = panned;
      this.root.classList.toggle("panned", panned);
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

