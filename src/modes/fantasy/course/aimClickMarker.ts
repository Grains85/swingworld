// Temporary click-to-aim confirmation: a crisp reticle + distance pill projected onto the exact
// spot on the course the player clicked. Drawn as an HTML overlay (pointer-events: none) so it shows
// both in UNREAL HQ (where Three.js does not render) and in the Web 3D view.
// Timing: pop-in ~0.12 s, hold crisp ~0.75 s, smooth fade-out ~0.45 s (about 1.3 s in all).

export const AIM_CLICK_POP_S = 0.12;
export const AIM_CLICK_HOLD_S = 0.75;
export const AIM_CLICK_FADE_S = 0.45;
export const AIM_CLICK_LIFE_S = AIM_CLICK_POP_S + AIM_CLICK_HOLD_S + AIM_CLICK_FADE_S;

const STYLE_ID = "swingworld-aim-click-style";

const CSS = [
  ".sw-aim-click{position:fixed;left:0;top:0;width:0;height:0;pointer-events:none;z-index:18;display:none;will-change:transform;}",
  ".sw-aim-click .sw-ac-ring{position:absolute;left:0;top:0;width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;border:3px solid #34f5a0;box-shadow:0 0 0 2px rgba(6,20,14,0.55),inset 0 0 0 2px rgba(6,20,14,0.45),0 0 14px rgba(52,245,160,0.75);}",
  ".sw-aim-click .sw-ac-ripple{position:absolute;left:0;top:0;width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;border:3px solid #ffd23f;box-shadow:0 0 10px rgba(255,210,63,0.7);}",
  ".sw-aim-click .sw-ac-cross{position:absolute;left:0;top:0;width:64px;height:64px;margin:-32px 0 0 -32px;}",
  ".sw-aim-click .sw-ac-cross i{position:absolute;background:#ffffff;box-shadow:0 0 0 1.5px rgba(6,20,14,0.6);border-radius:1px;}",
  ".sw-aim-click .sw-ac-cross i.h{top:30.5px;height:3px;width:11px;}",
  ".sw-aim-click .sw-ac-cross i.v{left:30.5px;width:3px;height:11px;}",
  ".sw-aim-click .sw-ac-dot{position:absolute;left:0;top:0;width:8px;height:8px;margin:-4px 0 0 -4px;border-radius:50%;background:#ffd23f;box-shadow:0 0 0 2px rgba(6,20,14,0.7);}",
  ".sw-aim-click .sw-ac-pill{position:absolute;left:0;top:0;transform:translate(-50%,calc(-100% - 32px));display:flex;flex-direction:column;align-items:center;padding:4px 12px 4px;border-radius:999px;background:rgba(8,22,16,0.92);border:2px solid #34f5a0;box-shadow:0 6px 18px rgba(0,0,0,0.5);font-family:'Segoe UI','Inter',system-ui,sans-serif;white-space:nowrap;}",
  ".sw-aim-click.below .sw-ac-pill{transform:translate(-50%,32px);}",
  ".sw-aim-click .sw-ac-dist{font-size:20px;font-weight:800;line-height:1.1;color:#ffffff;letter-spacing:-0.01em;font-variant-numeric:tabular-nums;text-shadow:0 1px 3px rgba(0,0,0,0.6);}",
  ".sw-aim-click .sw-ac-elev{font-size:12px;font-weight:700;line-height:1.15;color:#cbd5e1;font-variant-numeric:tabular-nums;}",
  ".sw-aim-click .sw-ac-elev.up{color:#ffb347;}",
  ".sw-aim-click .sw-ac-elev.down{color:#5eead4;}",
  ".sw-aim-click .sw-ac-stem{position:absolute;left:-1px;top:-32px;width:2px;height:8px;background:#34f5a0;}",
  ".sw-aim-click.below .sw-ac-stem{top:24px;}",
].join("\n");

function ensureStyle(): void {
  if (typeof document === "undefined" || document.getElementById(STYLE_ID)) return;
  const s = document.createElement("style");
  s.id = STYLE_ID;
  s.textContent = CSS;
  document.head.appendChild(s);
}

/** Distance text as the HUD writes it: one decimal under 40 m, whole metres otherwise. */
export function formatAimClickDistance(distM: number, commaDecimal: boolean): string {
  if (distM < 40) {
    const t = distM.toFixed(1);
    return (commaDecimal ? t.replace(".", ",") : t) + " m";
  }
  return Math.round(distM) + " m";
}

export function formatAimClickElevation(elevM: number, commaDecimal: boolean): { dir: -1 | 0 | 1; text: string } {
  const r = Math.round(elevM * 10) / 10;
  if (Math.abs(r) < 0.5) return { dir: 0, text: "" };
  const t = Math.abs(r) >= 10 ? String(Math.round(Math.abs(r))) : Math.abs(r).toFixed(1);
  return { dir: r > 0 ? 1 : -1, text: (r > 0 ? "\u25b2 " : "\u25bc ") + (commaDecimal ? t.replace(".", ",") : t) + " m" };
}

/** Opacity / scale of the reticle at age t (seconds). Returns null once it has faded away. */
export function aimClickPhase(t: number): { alpha: number; scale: number; ripple: number; rippleAlpha: number } | null {
  if (t < 0 || t >= AIM_CLICK_LIFE_S) return null;
  let alpha = 1;
  let scale = 1;
  if (t < AIM_CLICK_POP_S) {
    const k = t / AIM_CLICK_POP_S;
    const e = 1 - Math.pow(1 - k, 3);
    alpha = e;
    scale = 0.55 + 0.45 * e + 0.12 * Math.sin(k * Math.PI);
  }
  const fadeStart = AIM_CLICK_POP_S + AIM_CLICK_HOLD_S;
  if (t > fadeStart) {
    const k = (t - fadeStart) / AIM_CLICK_FADE_S;
    alpha = 1 - k * k * (3 - 2 * k);
    scale = 1 + 0.18 * k;
  }
  // ripple expands out of the ring during the pop and the first part of the hold
  const rk = Math.min(1, t / 0.6);
  const ripple = 0.6 + 1.3 * (1 - Math.pow(1 - rk, 2));
  const rippleAlpha = rk >= 1 ? 0 : (1 - rk) * 0.95;
  return { alpha, scale, ripple, rippleAlpha };
}

export class AimClickMarker {
  private root: HTMLDivElement | null = null;
  private ring: HTMLDivElement | null = null;
  private ripple: HTMLDivElement | null = null;
  private pill: HTMLDivElement | null = null;
  private distEl: HTMLDivElement | null = null;
  private elevEl: HTMLDivElement | null = null;
  private startedAt = -1;
  private world: { x: number; y: number; z: number } | null = null;

  get active(): boolean {
    return this.world !== null;
  }

  get point(): { x: number; y: number; z: number } | null {
    return this.world;
  }

  private ensure(): void {
    if (this.root || typeof document === "undefined") return;
    ensureStyle();
    const root = document.createElement("div");
    root.className = "sw-aim-click";
    root.dataset.swAimClick = "1";
    root.setAttribute("aria-hidden", "true");
    const ripple = document.createElement("div");
    ripple.className = "sw-ac-ripple";
    const ring = document.createElement("div");
    ring.className = "sw-ac-ring";
    const cross = document.createElement("div");
    cross.className = "sw-ac-cross";
    for (const [cls, side] of [["h", "left:-3px"], ["h", "right:-3px"], ["v", "top:-3px"], ["v", "bottom:-3px"]] as const) {
      const i = document.createElement("i");
      i.className = cls;
      const [prop, val] = side.split(":");
      (i.style as unknown as Record<string, string>)[prop] = val;
      cross.appendChild(i);
    }
    const dot = document.createElement("div");
    dot.className = "sw-ac-dot";
    const stem = document.createElement("div");
    stem.className = "sw-ac-stem";
    const pill = document.createElement("div");
    pill.className = "sw-ac-pill";
    const distEl = document.createElement("div");
    distEl.className = "sw-ac-dist";
    const elevEl = document.createElement("div");
    elevEl.className = "sw-ac-elev";
    pill.append(distEl, elevEl);
    root.append(ripple, ring, cross, dot, stem, pill);
    document.body.appendChild(root);
    this.root = root;
    this.ring = ring;
    this.ripple = ripple;
    this.pill = pill;
    this.distEl = distEl;
    this.elevEl = elevEl;
  }

  /** Show (or restart) the confirmation at a world point. */
  show(world: { x: number; y: number; z: number }, distM: number, elevM: number, commaDecimal: boolean, nowMs = performance.now()): void {
    this.ensure();
    if (!this.root) return;
    this.world = { ...world };
    this.startedAt = nowMs;
    if (this.distEl) this.distEl.textContent = formatAimClickDistance(distM, commaDecimal);
    if (this.elevEl) {
      const e = formatAimClickElevation(elevM, commaDecimal);
      this.elevEl.textContent = e.text;
      this.elevEl.style.display = e.dir === 0 ? "none" : "";
      this.elevEl.classList.toggle("up", e.dir > 0);
      this.elevEl.classList.toggle("down", e.dir < 0);
    }
    this.root.style.display = "block";
  }

  clear(): void {
    this.world = null;
    this.startedAt = -1;
    if (this.root && this.root.style.display !== "none") this.root.style.display = "none";
  }

  /**
   * Place the reticle on its projected screen point for this frame.
   * `project` returns CSS pixels, or null when the point is behind the camera.
   */
  update(
    project: (w: { x: number; y: number; z: number }) => { x: number; y: number } | null,
    nowMs = performance.now(),
  ): void {
    if (!this.world || !this.root) return;
    const phase = aimClickPhase((nowMs - this.startedAt) / 1000);
    if (!phase) {
      this.clear();
      return;
    }
    const p = project(this.world);
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    if (!p || p.x < -80 || p.x > vw + 80 || p.y < -80 || p.y > vh + 80) {
      this.root.style.visibility = "hidden";
      return;
    }
    this.root.style.visibility = "visible";
    this.root.style.transform = "translate(" + p.x.toFixed(1) + "px," + p.y.toFixed(1) + "px)";
    this.root.classList.toggle("below", p.y < 120);
    this.root.style.opacity = phase.alpha.toFixed(3);
    if (this.ring) this.ring.style.transform = "scale(" + phase.scale.toFixed(3) + ")";
    if (this.pill) this.pill.style.opacity = Math.min(1, phase.alpha * 1.15).toFixed(3);
    if (this.ripple) {
      this.ripple.style.transform = "scale(" + phase.ripple.toFixed(3) + ")";
      this.ripple.style.opacity = phase.rippleAlpha.toFixed(3);
    }
  }

  dispose(): void {
    this.clear();
    this.root?.remove();
    this.root = null;
  }
}

