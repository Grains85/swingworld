import { L } from "../../../i18n/index";
import { WORLD_THEMES, type PlayMode, type WorldId } from "./worlds";

export type BlocksHudCallbacks = {
  onSelectMode: (mode: PlayMode) => void;
  onSelectWorld: (id: WorldId) => void;
};

export type CompassState = {
  visible: boolean;
  landmarkName: string;
  distanceM: number;
  demolished: number;
  total: number;
  blocksDestroyed: number;
  aimDistanceM: number | null;
  worldSizeM: number;
};

export class BlocksHud {
  private root: HTMLDivElement | null = null;
  private styleEl: HTMLStyleElement | null = null;
  private modeButtons = new Map<PlayMode, HTMLButtonElement>();
  private worldButtons = new Map<WorldId, HTMLButtonElement>();
  private compassEl: HTMLDivElement | null = null;
  private compassLabelEl: HTMLSpanElement | null = null;
  private compassProgEl: HTMLSpanElement | null = null;
  private aimBadgeEl: HTMLSpanElement | null = null;

  constructor(callbacks: BlocksHudCallbacks) {
    if (typeof document === "undefined" || !document.body) return;

    const style = document.createElement("style");
    style.textContent = `
      .blocks-hud-bar {
        position: fixed;
        bottom: 18px;
        left: 50%;
        transform: translateX(-50%);
        z-index: 45;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: center;
        gap: 8px;
        max-width: 96vw;
        pointer-events: none;
        font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      }
      .blocks-hud-group {
        display: flex;
        align-items: center;
        gap: 4px;
        padding: 4px 6px;
        border-radius: 999px;
        background: rgba(15, 23, 38, 0.74);
        border: 1px solid rgba(255, 255, 255, 0.2);
        backdrop-filter: blur(8px);
        box-shadow: 0 4px 16px rgba(0, 0, 0, 0.28);
        pointer-events: auto;
      }
      .blocks-hud-btn {
        border: 0;
        border-radius: 999px;
        padding: 5px 12px;
        font-size: 13px;
        font-weight: 700;
        color: rgba(255, 255, 255, 0.85);
        background: transparent;
        cursor: pointer;
        transition: background 0.14s ease, color 0.14s ease, transform 0.1s ease;
      }
      .blocks-hud-btn:hover {
        background: rgba(255, 255, 255, 0.14);
        color: #fff;
      }
      .blocks-hud-btn.active {
        background: linear-gradient(135deg, #ffd447, #ff9d2e);
        color: #1a1d24;
        box-shadow: 0 2px 8px rgba(255, 180, 48, 0.4);
      }
      .blocks-hud-compass {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 6px 14px;
        border-radius: 999px;
        background: rgba(15, 23, 38, 0.8);
        border: 1px solid rgba(255, 226, 108, 0.42);
        color: #fff;
        font-size: 13px;
        font-weight: 700;
        box-shadow: 0 4px 16px rgba(0, 0, 0, 0.28);
        pointer-events: none;
      }
      .blocks-hud-compass.hidden {
        display: none;
      }
      .blocks-hud-compass-dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: #ffd84d;
        box-shadow: 0 0 8px #ffd84d;
      }
      .blocks-hud-compass-prog {
        color: #a8e6ff;
        font-weight: 600;
      }
      .blocks-hud-aim {
        padding: 6px 12px;
        border-radius: 999px;
        background: rgba(15, 23, 38, 0.72);
        border: 1px solid rgba(110, 244, 255, 0.36);
        color: #d8f8ff;
        font-size: 12px;
        font-weight: 600;
        box-shadow: 0 4px 16px rgba(0, 0, 0, 0.22);
        pointer-events: none;
      }
    `;
    document.head.appendChild(style);
    this.styleEl = style;

    const root = document.createElement("div");
    root.className = "blocks-hud-bar";

    const modeGroup = document.createElement("div");
    modeGroup.className = "blocks-hud-group";
    const modes: { id: PlayMode; label: string }[] = [
      { id: "range", label: "Range" },
      { id: "open", label: L("Öppen värld", "Open world") },
    ];
    for (const m of modes) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "blocks-hud-btn";
      btn.textContent = m.label;
      btn.addEventListener("pointerdown", (e) => e.stopPropagation());
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        callbacks.onSelectMode(m.id);
      });
      modeGroup.appendChild(btn);
      this.modeButtons.set(m.id, btn);
    }

    const worldGroup = document.createElement("div");
    worldGroup.className = "blocks-hud-group";
    for (const w of WORLD_THEMES) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "blocks-hud-btn";
      btn.textContent = w.shortName;
      btn.addEventListener("pointerdown", (e) => e.stopPropagation());
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        callbacks.onSelectWorld(w.id);
      });
      worldGroup.appendChild(btn);
      this.worldButtons.set(w.id, btn);
    }

    const compass = document.createElement("div");
    compass.className = "blocks-hud-compass hidden";
    const dot = document.createElement("span");
    dot.className = "blocks-hud-compass-dot";
    const label = document.createElement("span");
    const prog = document.createElement("span");
    prog.className = "blocks-hud-compass-prog";
    compass.append(dot, label, prog);

    const aimBadge = document.createElement("span");
    aimBadge.className = "blocks-hud-aim";
    aimBadge.textContent = L("Klicka: sikta · Shift+klick: testslag", "Click: aim · Shift+click: test shot");

    root.append(modeGroup, worldGroup, compass, aimBadge);
    document.body.appendChild(root);

    this.root = root;
    this.compassEl = compass;
    this.compassLabelEl = label;
    this.compassProgEl = prog;
    this.aimBadgeEl = aimBadge;
  }

  sync(mode: PlayMode, worldId: WorldId, compass: CompassState): void {
    for (const [id, btn] of this.modeButtons) {
      btn.classList.toggle("active", id === mode);
      if (id === "open") btn.textContent = L("Öppen värld", "Open world");
    }
    if (this.aimBadgeEl) this.aimBadgeEl.textContent = L("Klicka: sikta · Shift+klick: testslag", "Click: aim · Shift+click: test shot");
    for (const [id, btn] of this.worldButtons) {
      btn.classList.toggle("active", id === worldId);
      const theme = WORLD_THEMES.find((w) => w.id === id);
      if (theme) btn.textContent = theme.shortName;
    }
    if (this.compassEl && this.compassLabelEl && this.compassProgEl) {
      this.compassEl.classList.toggle("hidden", !compass.visible);
      if (compass.visible) {
        this.compassLabelEl.textContent =
          compass.landmarkName + " · " + Math.round(compass.distanceM) + " m";
        this.compassProgEl.textContent =
          L("Raserade: ", "Demolished: ") +
          compass.demolished +
          L(" · Block: ", " · Blocks: ") +
          compass.blocksDestroyed;
      }
    }
    if (this.aimBadgeEl) {
      this.aimBadgeEl.textContent =
        compass.aimDistanceM !== null
          ? "Sikte: " + Math.round(compass.aimDistanceM) + " m · Klicka: sikta · Shift+klick: testslag"
          : "Klicka: sikta · Shift+klick: testslag";
    }
  }

  dispose(): void {
    this.root?.remove();
    this.styleEl?.remove();
    this.root = null;
    this.styleEl = null;
    this.modeButtons.clear();
    this.worldButtons.clear();
    this.compassEl = null;
    this.aimBadgeEl = null;
  }
}

