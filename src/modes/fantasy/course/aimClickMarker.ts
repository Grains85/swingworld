// Temporary click-to-aim confirmation: a refined premium-golf landing point (warm-white dot, thin
// champagne ring, soft turf ripple) + frosted-glass distance badge projected onto the exact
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
  ".sw-aim-click .sw-ac-ring{position:absolute;left:0;top:0;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;border:1.4px solid rgba(230,211,163,0.95);box-shadow:0 0 0 0.75px rgba(10,14,12,0.42),inset 0 0 0 0.75px rgba(10,14,12,0.32);}",
  ".sw-aim-click .sw-ac-ripple{position:absolute;left:0;top:0;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;border:1px solid rgba(248,246,240,0.9);box-shadow:0 0 0 0.5px rgba(10,14,12,0.22);}",
  ".sw-aim-click .sw-ac-dot{position:absolute;left:0;top:0;width:5.5px;height:5.5px;margin:-2.75px 0 0 -2.75px;border-radius:50%;background:#FAF8F2;box-shadow:0 0 0 0.75px rgba(10,14,12,0.6),0 1px 2px rgba(0,0,0,0.35);}",
  ".sw-aim-click .sw-ac-pill{position:absolute;left:0;top:0;transform:translate(-50%,calc(-100% - 21px));display:flex;flex-direction:column;align-items:center;padding:3px 10px 3px;border-radius:7px;background:rgba(14,20,18,0.78);border:1px solid rgba(240,232,210,0.35);-webkit-backdrop-filter:blur(10px) saturate(1.1);backdrop-filter:blur(10px) saturate(1.1);box-shadow:0 3px 10px rgba(0,0,0,0.32),inset 0 1px 0 rgba(255,255,255,0.06);font-family:'Segoe UI','Inter',system-ui,sans-serif;white-space:nowrap;}",
  ".sw-aim-click.below .sw-ac-pill{transform:translate(-50%,21px);}",
  ".sw-aim-click .sw-ac-dist{font-size:13.5px;font-weight:600;line-height:1.2;color:#FAF8F2;letter-spacing:0.01em;font-variant-numeric:tabular-nums;}",
  ".sw-aim-click .sw-ac-elev{font-size:11px;font-weight:600;line-height:1.2;color:rgba(230,211,163,0.92);font-variant-numeric:tabular-nums;letter-spacing:0.01em;}",
  ".sw-aim-click .sw-ac-elev.up{color:rgba(236,220,180,0.95);}",
  ".sw-aim-click .sw-ac-elev.down{color:rgba(214,222,214,0.92);}",
  ".sw-aim-click .sw-ac-remain{font-size:11px;font-weight:600;line-height:1.25;color:rgba(236,220,180,0.9);font-variant-numeric:tabular-nums;letter-spacing:0.015em;margin-top:1px;}",
  ".sw-aim-click .sw-ac-stem{position:absolute;left:-0.5px;top:-21px;width:1px;height:9px;background:linear-gradient(to top,rgba(248,246,240,0.35),rgba(248,246,240,0.9));box-shadow:0 0 0 0.4px rgba(10,14,12,0.3);}",
  ".sw-aim-click.below .sw-ac-stem{top:12px;background:linear-gradient(to bottom,rgba(248,246,240,0.35),rgba(248,246,240,0.9));}",
].join("\n");

function ensureStyle(): void {
  if (typeof document === "undefined") return;
  let s = document.getElementById(STYLE_ID);
  if (!s) {
    s = document.createElement("style");
    s.id = STYLE_ID;
    document.head.appendChild(s);
  }
  // refresh in place so a hot reload / restart never keeps an older marker style
  if (s.textContent !== CSS) s.textContent = CSS;
}

/** Distance text as the HUD writes it: one decimal under 40 m, whole metres otherwise. */
export function formatAimClickDistance(distM: number, commaDecimal: boolean): string {
  if (distM < 40) {
    const t = distM.toFixed(1);
    return (commaDecimal ? t.replace(".", ",") : t) + " m";
  }
  return Math.round(distM) + " m";
}

/**
 * Remaining distance from the clicked point to the pin, as the badge's second line:
 * "118 m kvar" (sv) / "118 m to pin" (en). Empty when the click sits on the flagstick (< 0.5 m).
 * Plain Latin text so Unreal's HUD font draws it crisply.
 */
export function formatAimClickRemaining(toPinM: number, commaDecimal: boolean, swedish: boolean): string {
  if (!Number.isFinite(toPinM) || toPinM < 0.5) return "";
  return formatAimClickDistance(toPinM, commaDecimal) + (swedish ? " kvar" : " to pin");
}

export function formatAimClickElevation(elevM: number, commaDecimal: boolean): { dir: -1 | 0 | 1; text: string } {
  const r = Math.round(elevM * 10) / 10;
  if (Math.abs(r) < 0.5) return { dir: 0, text: "" };
  const t = Math.abs(r) >= 10 ? String(Math.round(Math.abs(r))) : Math.abs(r).toFixed(1);
  return { dir: r > 0 ? 1 : -1, text: (r > 0 ? "\u25b2 " : "\u25bc ") + (commaDecimal ? t.replace(".", ",") : t) + " m" };
}

/** Opacity / scale of the landing point at age t (seconds). Returns null once it has faded away. */
export function aimClickPhase(t: number): { alpha: number; scale: number; ripple: number; rippleAlpha: number } | null {
  if (t < 0 || t >= AIM_CLICK_LIFE_S) return null;
  let alpha = 1;
  let scale = 1;
  if (t < AIM_CLICK_POP_S) {
    // gentle ease-out settle, no arcade bounce
    const k = t / AIM_CLICK_POP_S;
    const e = 1 - Math.pow(1 - k, 3);
    alpha = e;
    scale = 0.8 + 0.2 * e;
  }
  const fadeStart = AIM_CLICK_POP_S + AIM_CLICK_HOLD_S;
  if (t > fadeStart) {
    const k = (t - fadeStart) / AIM_CLICK_FADE_S;
    alpha = 1 - k * k * (3 - 2 * k);
    scale = 1 + 0.05 * k;
  }
  // soft turf ripple: expands smoothly (easeOutCubic) from the ring and fades over ~1.1 s
  const rk = Math.min(1, t / 1.1);
  const re = 1 - Math.pow(1 - rk, 3);
  const ripple = 1 + 1.25 * re;
  const rippleAlpha = rk >= 1 ? 0 : 0.6 * (1 - re);
  return { alpha, scale, ripple, rippleAlpha };
}

export class AimClickMarker {
  private root: HTMLDivElement | null = null;
  private ring: HTMLDivElement | null = null;
  private ripple: HTMLDivElement | null = null;
  private pill: HTMLDivElement | null = null;
  private distEl: HTMLDivElement | null = null;
  private elevEl: HTMLDivElement | null = null;
  private remainEl: HTMLDivElement | null = null;
  private startedAt = -1;
  private world: { x: number; y: number; z: number } | null = null;
  private distText = "";
  private elevText = "";
  private elevDir: -1 | 0 | 1 = 0;
  private remainText = "";
  /** Swingworld HQ draws the landing point itself (on the exact Unreal frame): keep the HTML copy hidden. */
  private domHidden = false;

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
    const remainEl = document.createElement("div");
    remainEl.className = "sw-ac-remain";
    pill.append(distEl, elevEl, remainEl);
    root.append(ripple, ring, dot, stem, pill);
    document.body.appendChild(root);
    this.root = root;
    this.ring = ring;
    this.ripple = ripple;
    this.pill = pill;
    this.distEl = distEl;
    this.elevEl = elevEl;
    this.remainEl = remainEl;
  }

  /** Show (or restart) the confirmation at a world point. */
  show(
    world: { x: number; y: number; z: number },
    distM: number,
    elevM: number,
    commaDecimal: boolean,
    nowMs = performance.now(),
    toPinM = Number.NaN,
  ): void {
    this.ensure();
    if (!this.root) return;
    this.world = { ...world };
    this.startedAt = nowMs;
    this.distText = formatAimClickDistance(distM, commaDecimal);
    if (this.distEl) this.distEl.textContent = this.distText;
    {
      const e = formatAimClickElevation(elevM, commaDecimal);
      this.elevText = e.text;
      this.elevDir = e.dir;
      if (this.elevEl) this.elevEl.textContent = e.text;
      if (this.elevEl) this.elevEl.style.display = e.dir === 0 ? "none" : "";
      if (this.elevEl) this.elevEl.classList.toggle("up", e.dir > 0);
      if (this.elevEl) this.elevEl.classList.toggle("down", e.dir < 0);
    }
    // remaining distance from the clicked point to the flag (hidden when clicked on the flag)
    this.remainText = formatAimClickRemaining(toPinM, commaDecimal, commaDecimal);
    if (this.remainEl) {
      this.remainEl.textContent = this.remainText;
      this.remainEl.style.display = this.remainText ? "" : "none";
    }
    this.root.style.display = "block";
  }

  /** Hide (true) or show (false) the HTML landing point without ending its life. */
  setDomHidden(hidden: boolean): void {
    this.domHidden = hidden;
    if (hidden && this.root && this.root.style.display !== "none") this.root.style.display = "none";
    if (!hidden && this.root && this.world && this.root.style.display === "none") this.root.style.display = "block";
  }

  /**
   * The landing point as Swingworld HQ draws it natively: its 3D spot, its age (s) and its labels,
   * or null when nothing is showing. Ends it once it has faded, like update() does.
   */
  hqState(nowMs = performance.now()): {
    x: number; y: number; z: number; age: number; distText: string; elevText: string; elevDir: -1 | 0 | 1; remainText: string;
  } | null {
    if (!this.world) return null;
    const age = (nowMs - this.startedAt) / 1000;
    if (!aimClickPhase(age)) {
      this.clear();
      return null;
    }
    return {
      x: this.world.x, y: this.world.y, z: this.world.z, age,
      distText: this.distText, elevText: this.elevText, elevDir: this.elevDir, remainText: this.remainText,
    };
  }

  clear(): void {
    this.world = null;
    this.startedAt = -1;
    if (this.root && this.root.style.display !== "none") this.root.style.display = "none";
  }

  /**
   * Place the landing point on its projected screen point for this frame.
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
    if (this.domHidden) {
      if (this.root.style.display !== "none") this.root.style.display = "none";
      return;
    }
    if (this.root.style.display !== "block") this.root.style.display = "block";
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

