import { L } from "../../../i18n/index";
import { WORLD_THEMES, type PlayMode, type WorldId } from "./worlds";

export type BlocksHudCallbacks = {
  onSelectMode: (mode: PlayMode) => void;
  onSelectWorld: (id: WorldId) => void;
  onOpenBook: () => void;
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
  private worldGroup: HTMLDivElement | null = null;
  private bookBtn: HTMLButtonElement | null = null;
  private compassEl: HTMLDivElement | null = null;
  private compassLabelEl: HTMLSpanElement | null = null;
  private compassProgEl: HTMLSpanElement | null = null;
  private aimBadgeEl: HTMLSpanElement | null = null;

  constructor(callbacks: BlocksHudCallbacks) {
    if (typeof document === "undefined" || !document.body) return;

    const style = document.createElement("style");
    // The golf HUD's language (square slate tiles, blue for the chosen one), stacked under the
    // menu button: clear of the shared controls along the bottom.
    style.textContent = `
      .blocks-hud-bar {
        position: fixed;
        top: 62px;
        left: 14px;
        z-index: 45;
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 4px;
        max-width: 46vw;
        pointer-events: none;
        font-family: inherit;
      }
      .blocks-hud-group {
        display: flex;
        align-items: center;
        gap: 3px;
        padding: 3px;
        border-radius: 2px;
        background: rgba(22, 34, 46, 0.86);
        border: 1px solid rgba(255, 255, 255, 0.16);
        box-shadow: 0 4px 16px rgba(0, 0, 0, 0.38);
        pointer-events: auto;
      }
      .blocks-hud-btn {
        border: 1px solid transparent;
        border-radius: 2px;
        padding: 5px 11px;
        font-family: inherit;
        font-size: 11.5px;
        font-weight: 700;
        letter-spacing: 0.05em;
        text-transform: uppercase;
        color: #cbd5e1;
        background: transparent;
        cursor: pointer;
        transition: background 0.14s ease, color 0.14s ease;
      }
      .blocks-hud-btn:hover {
        background: rgba(255, 255, 255, 0.1);
        color: #fff;
      }
      .blocks-hud-btn.active {
        background: #1e88e5;
        border-color: #60a5fa;
        color: #ffffff;
      }
      .blocks-hud-book {
        pointer-events: auto; cursor: pointer; font-family: inherit;
        font-size: clamp(12px, 1.05vw, 20px); font-weight: 800; letter-spacing: 0.03em;
        padding: 8px 14px; color: #1a2432; background: #ffd21f;
        border: 2px solid #7a4b00; border-radius: 3px; box-shadow: 0 4px 16px rgba(0, 0, 0, 0.38);
      }
      .blocks-hud-book:hover { background: #ffe066; }
      .blocks-hud-compass {
        display: flex;
        align-items: center;
        gap: 9px;
        padding: 7px 12px;
        border-radius: 2px;
        background: rgba(22, 34, 46, 0.86);
        border: 1px solid rgba(255, 255, 255, 0.16);
        color: #fff;
        font-size: 12.5px;
        font-weight: 700;
        box-shadow: 0 4px 16px rgba(0, 0, 0, 0.38);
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
        color: #93c5fd;
        font-weight: 600;
      }
      .blocks-hud-aim {
        padding: 5px 10px;
        border-radius: 2px;
        background: rgba(14, 23, 32, 0.72);
        border: 1px solid rgba(255, 255, 255, 0.12);
        color: #cbd5e1;
        font-size: 10.5px;
        font-weight: 700;
        letter-spacing: 0.05em;
        text-transform: uppercase;
        box-shadow: 0 4px 16px rgba(0, 0, 0, 0.3);
        pointer-events: none;
      }
      @media (max-width: 1000px) {
        .blocks-hud-bar { left: 8px; max-width: 44vw; }
        .blocks-hud-group { flex-wrap: wrap; }
        .blocks-hud-btn { font-size: 10px; padding: 5px 6px; }
        .blocks-hud-compass { flex-wrap: wrap; font-size: 11px; }
      }
      body:has(#ui[data-mode="blocks"]) .sw-card { bottom: 7%; }
      @media (max-width: 760px) {
        body:has(#ui[data-mode="blocks"]) .sw-card {
          bottom: 13%; zoom: .76;
        }
        body:has(#ui[data-mode="blocks"]) .sw-banner {
          top: auto; bottom: 19%; width: max-content; max-width: 85vw;
          padding: 6px 12px; gap: 8px; border-radius: 8px;
        }
        .sw-banner .sw-icon { font-size: 22px; }
        .sw-banner strong { font-size: 10px; }
        .sw-banner p { font-size: 13px; }
        #ui[data-mode="blocks"] .hint {
          top: auto; bottom: 54px; width: 92vw; font-size: 13px; padding: 6px;
        }
        #ui[data-mode="blocks"] .gf-frame { zoom: .73; }
        .blocks-hud-aim { display: none; }
      }
      @media (max-width: 470px) {
        #ui[data-mode="blocks"] .gf-frame { zoom: .62; }
        .blocks-hud-bar { zoom: .86; max-width: 49vw; }
      }
    `;
    document.head.appendChild(style);
    this.styleEl = style;

    const root = document.createElement("div");
    root.className = "blocks-hud-bar";

    const modeGroup = document.createElement("div");
    modeGroup.className = "blocks-hud-group";
    const modes: { id: PlayMode; label: string }[] = [
      { id: "open", label: L("Öppen värld", "Open world") },
      { id: "range", label: "Range" },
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

    // in the open world the book of challenges takes the place of the row of worlds: they are all in it
    const bookBtn = document.createElement("button");
    bookBtn.type = "button";
    bookBtn.className = "blocks-hud-book";
    bookBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
    bookBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      callbacks.onOpenBook();
      bookBtn.blur();
    });
    this.bookBtn = bookBtn;
    this.worldGroup = worldGroup;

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

    root.append(modeGroup, worldGroup, bookBtn, compass, aimBadge);
    document.body.appendChild(root);

    this.root = root;
    this.compassEl = compass;
    this.compassLabelEl = label;
    this.compassProgEl = prog;
    this.aimBadgeEl = aimBadge;
  }

  sync(mode: PlayMode, worldId: WorldId, compass: CompassState): void {
    if (this.worldGroup) this.worldGroup.style.display = mode === "range" ? "" : "none";
    if (this.bookBtn) {
      this.bookBtn.style.display = mode === "open" ? "" : "none";
      this.bookBtn.textContent = L("▦ Alla utmaningar", "▦ All challenges");
    }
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
          ? L("Sikte: ", "Aim: ") + Math.round(compass.aimDistanceM) + L(" m · Klicka: sikta · Shift+klick: testslag", " m · Click: aim · Shift+click: test shot")
          : L("Klicka: sikta · Shift+klick: testslag", "Click: aim · Shift+click: test shot");
    }
  }

  /** Sets an element of another's making (the mission card) into the column, above the line of help. */
  attach(node: HTMLElement | null): void {
    if (!node || !this.root) return;
    this.root.insertBefore(node, this.aimBadgeEl);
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

