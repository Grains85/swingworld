import { L } from "../../../i18n/index";
import { BUILD_COSTS, type BuildOptionId, type ConquestSim } from "./conquestSim";
import {
  CORNER_ISLANDS,
  LOST_TEMPLE_BASES,
  MAP_HALF_SIZE,
  type BaseId,
} from "./mapLayout";

export type HudPlayMode = "conquest" | "range";

export type LostTempleHudState = {
  playMode: HudPlayMode;
  minerals: number;
  gas: number;
  kills: number;
  streak: number;
  lastShotDistM: number | null;
  aimDistM: number;
  zergBasesLeft: number;
  zergBasesTotal: number;
  templeOwner: "terran" | "zerg" | "neutral";
  controlledBases: BaseId[];
  nukeArmed: boolean;
  victory: boolean;
  totalShots: number;
  rangeWave: number;
  playerX: number;
  playerZ: number;
  aimX: number;
  aimZ: number;
  alliedTanks: number;
  marinesAlive: number;
};

export type LostTempleHudCallbacks = {
  onSwitchMode: (mode: HudPlayMode) => void;
  onBuild: (option: BuildOptionId) => void;
  onMinimapAim: (wx: number, wz: number) => void;
  onRepositionBase: (baseId: BaseId) => void;
  onRestart: () => void;
};

// Crisp StarCraft Terran inline SVG icons
const SVG_MINERAL =
  '<svg width="13" height="13" viewBox="0 0 16 16" style="vertical-align:-2px;flex-shrink:0"><polygon points="8,1 13,5 11,15 5,15 3,5" fill="#38bdf8" stroke="#bae6fd" stroke-width="1"/></svg>';
const SVG_GAS =
  '<svg width="13" height="13" viewBox="0 0 16 16" style="vertical-align:-2px;flex-shrink:0"><circle cx="8" cy="9" r="5.5" fill="#22c55e" stroke="#bbf7d0" stroke-width="1"/><path d="M6 4 L10 4 L9 2 L7 2 Z" fill="#86efac"/></svg>';
const SVG_SUPPLY =
  '<svg width="13" height="13" viewBox="0 0 16 16" style="vertical-align:-2px;flex-shrink:0"><path d="M2 12 L4 6 L12 6 L14 12 Z" fill="#94a3b8" stroke="#e2e8f0" stroke-width="1"/><path d="M5 6 Q8 2 11 6" fill="#38bdf8"/></svg>';

const BUILD_ICONS: Record<BuildOptionId, string> = {
  marines:
    '<svg width="24" height="24" viewBox="0 0 24 24"><path d="M5 17 C5 9 7 5 12 5 C17 5 19 9 19 17 L16 19 L8 19 Z" fill="#2563eb" stroke="#93c5fd" stroke-width="1.4"/><rect x="8" y="10" width="8" height="3.5" rx="1.2" fill="#38bdf8"/><path d="M3 16 L6 13 L6 19 Z M21 16 L18 13 L18 19 Z" fill="#64748b"/></svg>',
  bunker:
    '<svg width="24" height="24" viewBox="0 0 24 24"><polygon points="4,18 6,9 18,9 20,18" fill="#64748b" stroke="#cbd5e1" stroke-width="1.3"/><polygon points="7,9 9,5 15,5 17,9" fill="#2563eb" stroke="#93c5fd" stroke-width="1.1"/><rect x="7.5" y="12" width="9" height="2.4" rx="1" fill="#38bdf8"/></svg>',
  tank:
    '<svg width="24" height="24" viewBox="0 0 24 24"><rect x="3" y="13" width="18" height="6" rx="1.5" fill="#475569" stroke="#94a3b8" stroke-width="1.2"/><rect x="7" y="8" width="10" height="6" rx="1" fill="#2563eb" stroke="#93c5fd" stroke-width="1.2"/><rect x="11" y="2" width="2.4" height="7" fill="#cbd5e1"/><rect x="1" y="15" width="3" height="3" fill="#38bdf8"/><rect x="20" y="15" width="3" height="3" fill="#38bdf8"/></svg>',
  nuke:
    '<svg width="24" height="24" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.5" fill="#450a0a" stroke="#ef4444" stroke-width="1.4"/><circle cx="12" cy="12" r="2.2" fill="#facc15"/><path d="M12 9 L9 4 A8 8 0 0 1 15 4 Z" fill="#facc15"/><path d="M14.5 13.5 L19.5 13.5 A8 8 0 0 1 16.5 18.8 Z" fill="#facc15"/><path d="M9.5 13.5 L7.5 18.8 A8 8 0 0 1 4.5 13.5 Z" fill="#facc15"/></svg>',
};

export class LostTempleHud {
  private root: HTMLDivElement | null = null;
  private topStatsEl: HTMLDivElement | null = null;
  private btnConquest: HTMLButtonElement | null = null;
  private btnRange: HTMLButtonElement | null = null;
  private minimapWrap: HTMLDivElement | null = null;
  private minimapCanvas: HTMLCanvasElement | null = null;
  private baseJumpRow: HTMLDivElement | null = null;
  private buildBarEl: HTMLDivElement | null = null;
  private buildBtns: Partial<Record<BuildOptionId, HTMLButtonElement>> = {};
  private victoryBanner: HTMLDivElement | null = null;
  private toastEl: HTMLDivElement | null = null;
  private toastTimer = 0;

  private readonly callbacks: LostTempleHudCallbacks;

  constructor(callbacks: LostTempleHudCallbacks) {
    this.callbacks = callbacks;
  }

  mount(): void {
    if (typeof document === "undefined" || this.root) return;
    const root = document.createElement("div");
    root.id = "lost-temple-hud";
    root.style.cssText =
      "position:fixed;inset:0;pointer-events:none;z-index:25;font-family:system-ui,-apple-system,sans-serif;color:#f8fafc;";

    // ── Top Terran Steel Console Bar ──
    const topBar = document.createElement("div");
    topBar.style.cssText =
      "position:absolute;top:14px;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:12px;" +
      "background:linear-gradient(180deg,rgba(18,28,44,0.92),rgba(8,14,26,0.94));" +
      "border:1px solid rgba(56,189,248,0.48);box-shadow:inset 0 1px 0 rgba(148,163,184,0.28),0 8px 28px rgba(0,0,0,0.55);" +
      "border-radius:10px;padding:7px 14px;backdrop-filter:blur(8px);pointer-events:auto;max-width:94vw;";

    // Mode Toggle Pill (FÄLTTÅG | RANGE)
    const toggleWrap = document.createElement("div");
    toggleWrap.style.cssText =
      "display:flex;background:rgba(10,16,28,0.95);border:1px solid rgba(100,116,139,0.45);border-radius:7px;padding:2px;gap:2px;";

    const btnConquest = document.createElement("button");
    btnConquest.type = "button";
    btnConquest.onclick = () => this.callbacks.onSwitchMode("conquest");

    const btnRange = document.createElement("button");
    btnRange.type = "button";
    btnRange.onclick = () => this.callbacks.onSwitchMode("range");

    toggleWrap.append(btnConquest, btnRange);

    const statsEl = document.createElement("div");
    statsEl.style.cssText = "display:flex;align-items:center;gap:13px;font-size:13px;font-weight:700;white-space:nowrap;";

    topBar.append(toggleWrap, statsEl);
    root.appendChild(topBar);

    // ── Authentic Brood War Tactical Minimap Console (Bottom-Left, Conquest only) ──
    const minimapWrap = document.createElement("div");
    minimapWrap.style.cssText =
      "position:absolute;bottom:124px;left:16px;display:flex;flex-direction:column;gap:6px;" +
      "background:linear-gradient(180deg,rgba(24,35,52,0.94),rgba(9,15,27,0.96));" +
      "border:2px solid #475569;outline:1px solid rgba(56,189,248,0.48);border-radius:8px;padding:8px;" +
      "box-shadow:inset 0 1px 0 rgba(226,232,240,0.22),0 10px 30px rgba(0,0,0,0.65);pointer-events:auto;";

    const mapTitle = document.createElement("div");
    mapTitle.style.cssText =
      "font-size:10px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:#38bdf8;" +
      "display:flex;justify-content:space-between;align-items:center;gap:10px;padding:0 2px;";
    mapTitle.innerHTML =
      '<span>LOST TEMPLE</span><span style="color:#94a3b8;font-weight:600;letter-spacing:0.03em">' +
      L("Klicka = Sikta", "Click = Aim") +
      "</span>";

    const canvas = document.createElement("canvas");
    canvas.width = 188;
    canvas.height = 188;
    canvas.style.cssText =
      "width:188px;height:188px;border-radius:4px;cursor:crosshair;border:1px solid rgba(56,189,248,0.45);display:block;background:#081621;";
    canvas.onclick = (ev) => {
      const rect = canvas.getBoundingClientRect();
      const nx = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      const nz = ((ev.clientY - rect.top) / rect.height) * 2 - 1;
      this.callbacks.onMinimapAim(nx * MAP_HALF_SIZE, nz * MAP_HALF_SIZE);
    };

    const baseJumpRow = document.createElement("div");
    baseJumpRow.style.cssText = "display:flex;flex-wrap:wrap;gap:4px;max-width:188px;";

    minimapWrap.append(mapTitle, canvas, baseJumpRow);
    root.appendChild(minimapWrap);

    // ── Terran Steel-and-Cyan Command Card / Build Bar (Bottom-Center, Conquest only) ──
    const buildBarEl = document.createElement("div");
    buildBarEl.style.cssText =
      "position:absolute;bottom:16px;left:50%;transform:translateX(-50%);display:flex;gap:8px;" +
      "background:linear-gradient(180deg,rgba(24,35,52,0.95),rgba(8,14,26,0.96));" +
      "border:2px solid #475569;outline:1px solid rgba(56,189,248,0.45);border-radius:10px;padding:8px 10px;" +
      "box-shadow:inset 0 1px 0 rgba(226,232,240,0.2),0 10px 30px rgba(0,0,0,0.65);pointer-events:auto;";

    const options: { id: BuildOptionId; key: string; sv: string; en: string; descSv: string; descEn: string }[] = [
      { id: "marines", key: "1", sv: "Marines ×4", en: "Marines ×4", descSv: "Anfaller Zerg", descEn: "Assault Zerg" },
      { id: "bunker", key: "2", sv: "Bunker", en: "Bunker", descSv: "Försvarar linjen", descEn: "Holds front" },
      { id: "tank", key: "3", sv: "Siege Tank", en: "Siege Tank", descSv: "Extra salva/slag", descEn: "Extra volley" },
      { id: "nuke", key: "4", sv: "Taktisk Nuke", en: "Tactical Nuke", descSv: "2,6× jätteblast", descEn: "2.6× mega blast" },
    ];

    for (const opt of options) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.dataset.buildId = opt.id;
      btn.style.cssText =
        "position:relative;display:flex;align-items:center;gap:8px;min-width:152px;padding:7px 10px;border-radius:7px;" +
        "border:1px solid rgba(56,189,248,0.4);background:linear-gradient(180deg,rgba(15,28,46,0.95),rgba(9,16,30,0.98));" +
        "color:#f8fafc;cursor:pointer;text-align:left;transition:transform 0.12s,border-color 0.15s,opacity 0.15s;";
      btn.onclick = () => this.callbacks.onBuild(opt.id);
      const cost = BUILD_COSTS[opt.id];
      const costHtml =
        '<span style="color:#38bdf8;display:inline-flex;align-items:center;gap:2px">' +
        SVG_MINERAL +
        cost.minerals +
        "</span>" +
        (cost.gas > 0
          ? ' <span style="color:#4ade80;display:inline-flex;align-items:center;gap:2px">' + SVG_GAS + cost.gas + "</span>"
          : "");
      btn.innerHTML =
        '<div style="position:relative;width:30px;height:30px;border-radius:6px;background:rgba(2,6,23,0.8);border:1px solid rgba(56,189,248,0.35);display:flex;align-items:center;justify-content:center;flex-shrink:0">' +
        BUILD_ICONS[opt.id] +
        '<span style="position:absolute;top:-5px;left:-5px;background:#0ea5e9;color:#020617;font-size:9px;font-weight:900;padding:0 4px;border-radius:3px;line-height:13px">' +
        opt.key +
        "</span></div>" +
        '<div style="display:flex;flex-direction:column;gap:2px;flex:1;min-width:0">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;font-size:12px;font-weight:800">' +
        "<span>" +
        L(opt.sv, opt.en) +
        "</span>" +
        "</div>" +
        '<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;font-size:10px">' +
        '<span style="color:#94a3b8">' +
        L(opt.descSv, opt.descEn) +
        "</span>" +
        '<span style="display:inline-flex;align-items:center;gap:4px;font-weight:800">' +
        costHtml +
        "</span></div></div>";
      buildBarEl.appendChild(btn);
      this.buildBtns[opt.id] = btn;
    }
    root.appendChild(buildBarEl);

    // ── Toast Banner ──
    const toastEl = document.createElement("div");
    toastEl.style.cssText =
      "position:absolute;top:76px;left:50%;transform:translateX(-50%);padding:8px 18px;border-radius:8px;" +
      "background:rgba(8,15,28,0.94);border:1px solid rgba(56,189,248,0.65);color:#f8fafc;font-size:14px;font-weight:800;" +
      "letter-spacing:0.02em;box-shadow:0 8px 24px rgba(0,0,0,0.55);opacity:0;transition:opacity 0.2s;pointer-events:none;";
    root.appendChild(toastEl);

    // ── Victory Banner ──
    const victoryBanner = document.createElement("div");
    victoryBanner.style.cssText =
      "position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);display:none;flex-direction:column;align-items:center;gap:12px;" +
      "background:linear-gradient(180deg,rgba(15,28,46,0.96),rgba(6,12,24,0.98));border:2px solid #38bdf8;border-radius:14px;" +
      "padding:26px 38px;text-align:center;box-shadow:0 20px 60px rgba(0,0,0,0.75);pointer-events:auto;";
    root.appendChild(victoryBanner);

    document.body.appendChild(root);
    this.root = root;
    this.topStatsEl = statsEl;
    this.btnConquest = btnConquest;
    this.btnRange = btnRange;
    this.minimapWrap = minimapWrap;
    this.minimapCanvas = canvas;
    this.baseJumpRow = baseJumpRow;
    this.buildBarEl = buildBarEl;
    this.victoryBanner = victoryBanner;
    this.toastEl = toastEl;
  }

  showToast(message: string, durationSec = 2.4): void {
    if (!this.toastEl) return;
    this.toastEl.textContent = message;
    this.toastEl.style.opacity = "1";
    this.toastTimer = durationSec;
  }

  tickToast(dt: number): void {
    if (this.toastTimer > 0) {
      this.toastTimer = Math.max(0, this.toastTimer - dt);
      if (this.toastTimer <= 0 && this.toastEl) {
        this.toastEl.style.opacity = "0";
      }
    }
  }

  render(state: LostTempleHudState, sim: ConquestSim): void {
    if (!this.root || !this.topStatsEl || !this.btnConquest || !this.btnRange) return;

    const isConquest = state.playMode === "conquest";

    const pillBase =
      "border:none;border-radius:5px;padding:5px 12px;font-size:12px;font-weight:800;cursor:pointer;letter-spacing:0.04em;transition:background 0.15s,color 0.15s;";
    this.btnConquest.textContent = L("FÄLTTÅG", "CONQUEST");
    this.btnConquest.style.cssText =
      pillBase +
      (isConquest ? "background:#0284c7;color:#ffffff;" : "background:transparent;color:#94a3b8;");
    this.btnRange.textContent = "RANGE";
    this.btnRange.style.cssText =
      pillBase +
      (!isConquest ? "background:#0284c7;color:#ffffff;" : "background:transparent;color:#94a3b8;");

    if (isConquest) {
      const supplyUsed = 5 + state.marinesAlive + state.alliedTanks * 2;
      const supplyCap = 18 + state.controlledBases.length * 10;
      const templeBadge =
        state.templeOwner === "terran"
          ? '<span style="color:#38bdf8">◆ ' + L("TEMPEL: TERRAN", "TEMPLE: TERRAN") + "</span>"
          : '<span style="color:#e879f9">◆ ' + L("TEMPEL", "TEMPLE") + "</span>";
      const nukeBadge = state.nukeArmed
        ? '<span style="color:#ef4444;background:rgba(239,68,68,0.18);padding:2px 8px;border-radius:5px;border:1px solid #ef4444">☢ NUKE</span>'
        : "";
      this.topStatsEl.innerHTML =
        '<span style="color:#38bdf8;display:inline-flex;align-items:center;gap:4px">' +
        SVG_MINERAL +
        Math.floor(state.minerals) +
        "</span>" +
        '<span style="color:#4ade80;display:inline-flex;align-items:center;gap:4px">' +
        SVG_GAS +
        Math.floor(state.gas) +
        "</span>" +
        '<span style="color:#cbd5e1;display:inline-flex;align-items:center;gap:4px">' +
        SVG_SUPPLY +
        supplyUsed +
        "/" +
        supplyCap +
        "</span>" +
        '<span style="color:#f8fafc">' +
        L("ZERGBASER", "ZERG BASES") +
        ': <span style="color:#f472b6">' +
        state.zergBasesLeft +
        "/" +
        state.zergBasesTotal +
        "</span></span>" +
        templeBadge +
        '<span style="color:#cbd5e1">' +
        L("MÅL", "AIM") +
        ': <span style="color:#facc15">' +
        Math.round(state.aimDistM) +
        " m</span></span>" +
        '<span style="color:#cbd5e1">KILLS: <span style="color:#38bdf8">' +
        state.kills +
        "</span></span>" +
        nukeBadge;
    } else {
      const lastStr = state.lastShotDistM != null ? Math.round(state.lastShotDistM) + " m" : "—";
      this.topStatsEl.innerHTML =
        '<span style="color:#cbd5e1">' +
        L("VÅG", "WAVE") +
        ': <span style="color:#38bdf8">' +
        state.rangeWave +
        "</span></span>" +
        '<span style="color:#cbd5e1">KILLS: <span style="color:#4ade80">' +
        state.kills +
        "</span></span>" +
        '<span style="color:#cbd5e1">STREAK: <span style="color:#facc15">' +
        state.streak +
        "</span></span>" +
        '<span style="color:#cbd5e1">' +
        L("SENASTE", "LAST") +
        ': <span style="color:#f8fafc">' +
        lastStr +
        "</span></span>" +
        '<span style="color:#cbd5e1">' +
        L("MÅL", "AIM") +
        ': <span style="color:#facc15">' +
        Math.round(state.aimDistM) +
        " m</span></span>";
    }

    if (this.minimapWrap) this.minimapWrap.style.display = isConquest ? "flex" : "none";
    if (this.buildBarEl) this.buildBarEl.style.display = isConquest ? "flex" : "none";

    if (isConquest) {
      (Object.keys(BUILD_COSTS) as BuildOptionId[]).forEach((id) => {
        const btn = this.buildBtns[id];
        if (!btn) return;
        const cost = BUILD_COSTS[id];
        const canAfford = state.minerals >= cost.minerals && state.gas >= cost.gas && !(id === "nuke" && state.nukeArmed);
        btn.style.opacity = canAfford ? "1" : "0.48";
        btn.style.borderColor =
          id === "nuke" && state.nukeArmed
            ? "#ef4444"
            : canAfford
              ? "rgba(56,189,248,0.75)"
              : "rgba(100,116,139,0.28)";
      });

      if (this.baseJumpRow) {
        const baseLabels: Record<BaseId, string> = {
          south: L("Syd (6)", "South (6)"),
          center: L("Tempel", "Temple"),
          west: L("Väst (9)", "West (9)"),
          east: L("Öst (3)", "East (3)"),
          north: L("Nord (12)", "North (12)"),
        };
        const key = state.controlledBases.join(",");
        if (this.baseJumpRow.dataset.bases !== key) {
          this.baseJumpRow.dataset.bases = key;
          this.baseJumpRow.innerHTML = "";
          for (const bId of state.controlledBases) {
            const bBtn = document.createElement("button");
            bBtn.type = "button";
            bBtn.textContent = "▸ " + baseLabels[bId];
            bBtn.style.cssText =
              "font-size:10px;font-weight:700;padding:3px 6px;border-radius:4px;border:1px solid rgba(56,189,248,0.45);" +
              "background:rgba(15,28,46,0.92);color:#e2e8f0;cursor:pointer;";
            bBtn.onclick = () => this.callbacks.onRepositionBase(bId);
            this.baseJumpRow.appendChild(bBtn);
          }
        }
      }

      this.drawMinimap(state, sim);
    }

    if (this.victoryBanner) {
      if (state.victory && isConquest) {
        this.victoryBanner.style.display = "flex";
        this.victoryBanner.innerHTML =
          '<div style="font-size:13px;font-weight:800;letter-spacing:0.12em;color:#38bdf8;text-transform:uppercase">LOST TEMPLE · TERRAN VICTORY</div>' +
          '<div style="font-size:30px;font-weight:900;color:#ffffff">' +
          L("ALLA ZERGBASER KROSSADE!", "ALL ZERG BASES DESTROYED!") +
          "</div>" +
          '<div style="font-size:14px;color:#cbd5e1">' +
          L("Slag", "Shots") +
          ": <b>" +
          state.totalShots +
          "</b> · Kills: <b>" +
          state.kills +
          "</b></div>";
        const restartBtn = document.createElement("button");
        restartBtn.type = "button";
        restartBtn.textContent = L("Spela igen", "Play Again");
        restartBtn.style.cssText =
          "margin-top:6px;padding:10px 22px;border-radius:8px;border:none;background:#0284c7;color:#fff;font-size:14px;font-weight:800;cursor:pointer;";
        restartBtn.onclick = () => this.callbacks.onRestart();
        this.victoryBanner.appendChild(restartBtn);
      } else {
        this.victoryBanner.style.display = "none";
      }
    }
  }

  private drawMinimap(state: LostTempleHudState, sim: ConquestSim): void {
    const canvas = this.minimapCanvas;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    const toX = (wx: number) => ((wx + MAP_HALF_SIZE) / (MAP_HALF_SIZE * 2)) * W;
    const toY = (wz: number) => ((wz + MAP_HALF_SIZE) / (MAP_HALF_SIZE * 2)) * H;

    // 1. Low-ground Brood War ochre/olive jungle floor
    ctx.fillStyle = "#2b3b24";
    ctx.fillRect(0, 0, W, H);

    // 2. Deep dark-blue ocean water in the 4 corner island chasms
    ctx.fillStyle = "#0a3352";
    const cSz = W * 0.27;
    ctx.fillRect(0, 0, cSz, cSz);
    ctx.fillRect(W - cSz, 0, cSz, cSz);
    ctx.fillRect(0, H - cSz, cSz, cSz);
    ctx.fillRect(W - cSz, H - cSz, cSz, cSz);

    // 3. Corner mineral-only islands (high ground green + glowing cyan minerals!)
    for (const isl of CORNER_ISLANDS) {
      const ix = toX(isl.x);
      const iy = toY(isl.z);
      ctx.fillStyle = "#3f5b32";
      ctx.beginPath();
      ctx.arc(ix, iy, 12.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#7dd3fc";
      ctx.lineWidth = 1;
      ctx.stroke();

      // Cyan mineral dots on island
      ctx.fillStyle = "#38bdf8";
      ctx.fillRect(ix - 4, iy - 2, 3, 3);
      ctx.fillRect(ix + 1, iy - 3, 3, 3);
    }

    // 4. 4 Main Elevated Plateaus + Central Temple + Zerg Creep
    (Object.keys(LOST_TEMPLE_BASES) as BaseId[]).forEach((id) => {
      const b = LOST_TEMPLE_BASES[id];
      const bx = toX(b.x);
      const by = toY(b.z);
      const owned = state.controlledBases.includes(id);

      // High-ground dark-green plateau square/circle
      ctx.fillStyle = id === "center" ? "#5c533c" : owned ? "#2d4c3e" : "#44204c";
      ctx.beginPath();
      ctx.arc(bx, by, id === "center" ? 16 : 19, 0, Math.PI * 2);
      ctx.fill();

      // Warm tan dirt ramp choke indicator
      ctx.fillStyle = "#8d6e4c";
      ctx.fillRect(toX(b.rampX) - 4, toY(b.rampZ) - 4, 8, 8);
    });

    // 5. Glowing cyan mineral field dots & green Vespene Geyser dots
    ctx.fillStyle = "#38bdf8";
    const mineralSpots: [number, number][] = [
      [-22, 91], [0, -116], [-116, 0], [116, 0], [-18, 52], [18, -52],
    ];
    for (const [mx, mz] of mineralSpots) {
      ctx.fillRect(toX(mx) - 2, toY(mz) - 2, 4, 4);
    }
    ctx.fillStyle = "#22c55e";
    const geyserSpots: [number, number][] = [
      [-22, 81], [16, -110], [-110, -16], [110, 16], [16, 52], [-16, -52],
    ];
    for (const [gx, gz] of geyserSpots) {
      ctx.beginPath();
      ctx.arc(toX(gx), toY(gz), 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // 6. Enemy Zerg units (crimson dots) & structures (bright magenta squares)
    ctx.fillStyle = "#ef4444";
    for (const u of sim.enemies) {
      if (!u.alive) continue;
      ctx.fillRect(toX(u.x) - 1.5, toY(u.z) - 1.5, 3, 3);
    }
    ctx.fillStyle = "#d946ef";
    for (const s of sim.structures) {
      if (!s.alive) continue;
      const sx = toX(s.x);
      const sy = toY(s.z);
      const sz = s.kind === "sunken" ? 4.5 : 8.5;
      ctx.fillRect(sx - sz * 0.5, sy - sz * 0.5, sz, sz);
    }

    // 7. Terran Main Base buildings at 6 o'clock (bright blue squares)
    ctx.fillStyle = "#3b82f6";
    ctx.fillRect(toX(-18.5) - 4, toY(91.5) - 4, 8, 8); // Command Center
    ctx.fillRect(toX(18.5) - 3.5, toY(90.5) - 3.5, 7, 7); // Barracks

    // Friendly Terran units
    ctx.fillStyle = "#38bdf8";
    for (const f of sim.friendlies) {
      if (!f.alive) continue;
      const sz = f.kind === "marine" ? 3 : 5;
      ctx.fillRect(toX(f.x) - sz * 0.5, toY(f.z) - sz * 0.5, sz, sz);
    }

    // 8. Classic white StarCraft Brood War camera-view trapezoid!
    const px = toX(state.playerX);
    const py = toY(state.playerZ);
    const ax = toX(state.aimX);
    const ay = toY(state.aimZ);
    const dirX = ax - px;
    const dirY = ay - py;
    const dirLen = Math.hypot(dirX, dirY) || 1;
    const ux = dirX / dirLen;
    const uy = dirY / dirLen;
    const perpX = -uy;
    const perpY = ux;
    const nearCx = px + ux * 6;
    const nearCy = py + uy * 6;
    const farCx = px + ux * 46;
    const farCy = py + uy * 46;

    ctx.strokeStyle = "rgba(255,255,255,0.82)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(nearCx - perpX * 14, nearCy - perpY * 14);
    ctx.lineTo(nearCx + perpX * 14, nearCy + perpY * 14);
    ctx.lineTo(farCx + perpX * 26, farCy + perpY * 26);
    ctx.lineTo(farCx - perpX * 26, farCy - perpY * 26);
    ctx.closePath();
    ctx.stroke();

    // 9. Dashed aim trajectory line & target crosshair
    ctx.strokeStyle = state.nukeArmed ? "#ef4444" : "#facc15";
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(ax, ay);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.strokeStyle = state.nukeArmed ? "#ef4444" : "#facc15";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(ax, ay, 5.2, 0, Math.PI * 2);
    ctx.stroke();

    // Player Command Siege Tank marker
    ctx.fillStyle = "#22c55e";
    ctx.beginPath();
    ctx.arc(px, py, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }

  dispose(): void {
    if (this.root && this.root.parentNode) {
      this.root.parentNode.removeChild(this.root);
    }
    this.root = null;
    this.topStatsEl = null;
    this.btnConquest = null;
    this.btnRange = null;
    this.minimapWrap = null;
    this.minimapCanvas = null;
    this.baseJumpRow = null;
    this.buildBarEl = null;
    this.victoryBanner = null;
    this.toastEl = null;
    this.buildBtns = {};
  }
}
