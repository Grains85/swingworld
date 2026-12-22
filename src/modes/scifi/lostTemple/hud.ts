import { L } from "../../../i18n/index";
import { BUILD_COSTS, type BuildOptionId, type ConquestSim } from "./conquestSim";
import { CORNER_ISLANDS, LOST_TEMPLE_BASES, MAP_HALF_SIZE, type BaseId } from "./mapLayout";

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

    // ── Top Bar ──
    const topBar = document.createElement("div");
    topBar.style.cssText =
      "position:absolute;top:16px;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:12px;" +
      "background:rgba(8,15,28,0.86);border:1px solid rgba(56,189,248,0.35);border-radius:14px;padding:8px 14px;" +
      "backdrop-filter:blur(8px);box-shadow:0 8px 28px rgba(0,0,0,0.45);pointer-events:auto;max-width:94vw;";

    // Mode Toggle Pill (FÄLTTÅG | RANGE)
    const toggleWrap = document.createElement("div");
    toggleWrap.style.cssText =
      "display:flex;background:rgba(15,23,42,0.9);border:1px solid rgba(148,163,184,0.28);border-radius:10px;padding:2px;gap:2px;";

    const btnConquest = document.createElement("button");
    btnConquest.type = "button";
    btnConquest.onclick = () => this.callbacks.onSwitchMode("conquest");

    const btnRange = document.createElement("button");
    btnRange.type = "button";
    btnRange.onclick = () => this.callbacks.onSwitchMode("range");

    toggleWrap.append(btnConquest, btnRange);

    const statsEl = document.createElement("div");
    statsEl.style.cssText = "display:flex;align-items:center;gap:14px;font-size:13px;font-weight:700;white-space:nowrap;";

    topBar.append(toggleWrap, statsEl);
    root.appendChild(topBar);

    // ── Tactical Minimap (Bottom-Left, Conquest only) ──
    const minimapWrap = document.createElement("div");
    minimapWrap.style.cssText =
      "position:absolute;bottom:136px;left:16px;display:flex;flex-direction:column;gap:6px;" +
      "background:rgba(8,15,28,0.9);border:1px solid rgba(56,189,248,0.42);border-radius:12px;padding:8px;" +
      "box-shadow:0 10px 30px rgba(0,0,0,0.55);pointer-events:auto;";

    const mapTitle = document.createElement("div");
    mapTitle.style.cssText =
      "font-size:11px;font-weight:800;letter-spacing:0.08em;color:#38bdf8;display:flex;justify-content:space-between;align-items:center;";
    mapTitle.innerHTML =
      "<span>LOST TEMPLE</span><span style='color:#94a3b8;font-weight:600;'>" + L("Klicka = Sikta", "Click = Aim") + "</span>";

    const canvas = document.createElement("canvas");
    canvas.width = 176;
    canvas.height = 176;
    canvas.style.cssText =
      "width:176px;height:176px;border-radius:8px;cursor:crosshair;border:1px solid rgba(148,163,184,0.28);display:block;";
    canvas.addEventListener("click", (ev) => {
      const rect = canvas.getBoundingClientRect();
      const nx = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      const nz = ((ev.clientY - rect.top) / rect.height) * 2 - 1;
      const wx = nx * MAP_HALF_SIZE;
      const wz = nz * MAP_HALF_SIZE;
      this.callbacks.onMinimapAim(wx, wz);
    });

    const baseJumpRow = document.createElement("div");
    baseJumpRow.style.cssText = "display:flex;flex-wrap:wrap;gap:4px;max-width:176px;";

    minimapWrap.append(mapTitle, canvas, baseJumpRow);
    root.appendChild(minimapWrap);

    // ── Terran Build Bar (Bottom-Center, Conquest only) ──
    const buildBar = document.createElement("div");
    buildBar.style.cssText =
      "position:absolute;bottom:16px;left:50%;transform:translateX(-50%);display:flex;gap:8px;" +
      "background:rgba(8,15,28,0.9);border:1px solid rgba(56,189,248,0.4);border-radius:14px;padding:8px 10px;" +
      "box-shadow:0 10px 30px rgba(0,0,0,0.55);pointer-events:auto;";

    const options: { id: BuildOptionId; key: string }[] = [
      { id: "marines", key: "1" },
      { id: "bunker", key: "2" },
      { id: "tank", key: "3" },
      { id: "nuke", key: "4" },
    ];
    for (const opt of options) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.style.cssText =
        "display:flex;flex-direction:column;align-items:flex-start;gap:2px;min-width:128px;padding:7px 10px;" +
        "border-radius:10px;border:1px solid rgba(56,189,248,0.35);background:rgba(15,23,42,0.92);" +
        "color:#f8fafc;cursor:pointer;text-align:left;transition:transform 0.1s,border-color 0.15s;";
      btn.onclick = () => this.callbacks.onBuild(opt.id);
      buildBar.appendChild(btn);
      this.buildBtns[opt.id] = btn;
    }
    root.appendChild(buildBar);

    // ── Toast Banner ──
    const toast = document.createElement("div");
    toast.style.cssText =
      "position:absolute;top:72px;left:50%;transform:translateX(-50%);padding:8px 18px;border-radius:10px;" +
      "background:rgba(15,23,42,0.92);border:1px solid rgba(250,204,21,0.55);color:#fef08a;" +
      "font-size:14px;font-weight:800;letter-spacing:0.04em;opacity:0;transition:opacity 0.2s;pointer-events:none;";
    root.appendChild(toast);

    // ── Victory Overlay ──
    const victoryBanner = document.createElement("div");
    victoryBanner.style.cssText =
      "position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);display:none;flex-direction:column;" +
      "align-items:center;gap:12px;padding:26px 36px;border-radius:18px;background:rgba(8,15,28,0.95);" +
      "border:2px solid #38bdf8;box-shadow:0 20px 60px rgba(0,0,0,0.75);pointer-events:auto;text-align:center;";
    root.appendChild(victoryBanner);

    document.body.appendChild(root);
    this.root = root;
    this.topStatsEl = statsEl;
    this.btnConquest = btnConquest;
    this.btnRange = btnRange;
    this.minimapWrap = minimapWrap;
    this.minimapCanvas = canvas;
    this.baseJumpRow = baseJumpRow;
    this.buildBarEl = buildBar;
    this.victoryBanner = victoryBanner;
    this.toastEl = toast;
  }

  showToast(message: string, durationS = 2.8): void {
    if (!this.toastEl) return;
    this.toastEl.textContent = message;
    this.toastEl.style.opacity = "1";
    this.toastTimer = durationS;
  }

  tickToast(dt: number): void {
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0 && this.toastEl) {
        this.toastEl.style.opacity = "0";
      }
    }
  }

  render(state: LostTempleHudState, sim: ConquestSim): void {
    if (!this.root || !this.topStatsEl || !this.btnConquest || !this.btnRange) return;

    const isConquest = state.playMode === "conquest";

    // Mode toggle styling
    const activeStyle =
      "padding:5px 12px;border-radius:8px;border:none;font-size:12px;font-weight:900;letter-spacing:0.06em;cursor:pointer;" +
      "background:#0284c7;color:#ffffff;";
    const idleStyle =
      "padding:5px 12px;border-radius:8px;border:none;font-size:12px;font-weight:800;letter-spacing:0.06em;cursor:pointer;" +
      "background:transparent;color:#94a3b8;";

    this.btnConquest.textContent = L("FÄLTTÅG", "CONQUEST");
    this.btnConquest.style.cssText = isConquest ? activeStyle : idleStyle;

    this.btnRange.textContent = "RANGE";
    this.btnRange.style.cssText = !isConquest ? activeStyle : idleStyle;

    if (isConquest) {
      const templeBadge =
        state.templeOwner === "terran"
          ? "<span style='color:#38bdf8;'>★ " + L("TEMPEL", "TEMPLE") + "</span>"
          : "<span style='color:#c084fc;'>◆ " + L("TEMPEL", "TEMPLE") + "</span>";
      const nukeBadge = state.nukeArmed
        ? "<span style='background:#dc2626;color:#fff;padding:2px 8px;border-radius:6px;font-weight:900;'>☢ " +
          L("NUKE REDO", "NUKE ARMED") +
          "</span>"
        : "";
      this.topStatsEl.innerHTML =
        "<span style='color:#38bdf8;'>💎 " + Math.floor(state.minerals) + "</span>" +
        "<span style='color:#4ade80;'>🟢 " + Math.floor(state.gas) + "</span>" +
        "<span><span style='color:#94a3b8;'>" + L("ZERGBASER", "ZERG BASES") + ":</span> <span style='color:#f472b6;'>" +
        state.zergBasesLeft + "/" + state.zergBasesTotal + "</span></span>" +
        templeBadge +
        "<span><span style='color:#94a3b8;'>" + L("MÅL", "TARGET") + ":</span> <span style='color:#facc15;'>" +
        Math.round(state.aimDistM) + " m</span></span>" +
        "<span><span style='color:#94a3b8;'>KILLS:</span> <span style='color:#4ade80;'>" + state.kills + "</span></span>" +
        nukeBadge;
    } else {
      const lastStr = state.lastShotDistM !== null ? Math.round(state.lastShotDistM) + " m" : "—";
      this.topStatsEl.innerHTML =
        "<span><span style='color:#94a3b8;'>" + L("VÅG", "WAVE") + ":</span> <span style='color:#38bdf8;'>" +
        state.rangeWave + "</span></span>" +
        "<span><span style='color:#94a3b8;'>KILLS:</span> <span style='color:#4ade80;'>" + state.kills + "</span></span>" +
        "<span><span style='color:#94a3b8;'>STREAK:</span> <span style='color:#fb923c;'>" + state.streak + "</span></span>" +
        "<span><span style='color:#94a3b8;'>" + L("SENASTE", "LAST") + ":</span> <span style='color:#e2e8f0;'>" +
        lastStr + "</span></span>" +
        "<span><span style='color:#94a3b8;'>" + L("MÅL", "TARGET") + ":</span> <span style='color:#facc15;'>" +
        Math.round(state.aimDistM) + " m</span></span>";
    }

    // Show/hide Conquest-only panels (Minimap & Build Bar)
    if (this.minimapWrap) this.minimapWrap.style.display = isConquest ? "flex" : "none";
    if (this.buildBarEl) this.buildBarEl.style.display = isConquest ? "flex" : "none";

    if (isConquest) {
      this.renderBuildBar(state);
      this.renderBaseJumpButtons(state);
      this.renderMinimap(state, sim);
    }

    // Victory Banner
    if (this.victoryBanner) {
      if (isConquest && state.victory) {
        this.victoryBanner.style.display = "flex";
        this.victoryBanner.innerHTML =
          "<div style='font-size:28px;font-weight:900;color:#38bdf8;letter-spacing:0.06em;'>★ " +
          L("SEGER PÅ LOST TEMPLE!", "VICTORY ON LOST TEMPLE!") + " ★</div>" +
          "<div style='font-size:15px;color:#cbd5e1;'>" +
          L("Alla 3 Zerg-baser krossade!", "All 3 Zerg bases destroyed!") +
          " · " + state.kills + " kills · " + state.totalShots + " " + L("slag", "shots") + "</div>" +
          "<button id='lt-victory-restart' style='margin-top:6px;padding:10px 24px;border-radius:10px;border:none;" +
          "background:#0284c7;color:#fff;font-size:15px;font-weight:800;cursor:pointer;'>" +
          L("Spela igen", "Play Again") + "</button>";
        const btn = this.victoryBanner.querySelector("#lt-victory-restart") as HTMLButtonElement | null;
        if (btn) btn.onclick = () => this.callbacks.onRestart();
      } else {
        this.victoryBanner.style.display = "none";
      }
    }
  }

  private renderBuildBar(state: LostTempleHudState): void {
    const meta: Record<BuildOptionId, { key: string; nameSv: string; nameEn: string; subSv: string; subEn: string }> = {
      marines: { key: "1", nameSv: "Marines ×4", nameEn: "Marines ×4", subSv: "Anfaller Zerg", subEn: "Push Zerg" },
      bunker: { key: "2", nameSv: "Bunker", nameEn: "Bunker", subSv: "Försvarar linjen", subEn: "Defends line" },
      tank: { key: "3", nameSv: "Siege Tank", nameEn: "Siege Tank", subSv: "Extra salva/slag", subEn: "Extra shell/shot" },
      nuke: { key: "4", nameSv: "Taktisk Nuke", nameEn: "Tactical Nuke", subSv: "2.6× jätteblast", subEn: "2.6× mega blast" },
    };

    (Object.keys(meta) as BuildOptionId[]).forEach((id) => {
      const btn = this.buildBtns[id];
      if (!btn) return;
      const cost = BUILD_COSTS[id];
      const m = meta[id];
      const canAfford = state.minerals >= cost.minerals && state.gas >= cost.gas && !(id === "nuke" && state.nukeArmed);
      const costStr =
        "<span style='color:#38bdf8;'>💎" + cost.minerals + "</span>" +
        (cost.gas > 0 ? " <span style='color:#4ade80;'>🟢" + cost.gas + "</span>" : "");
      btn.style.opacity = canAfford ? "1" : "0.48";
      btn.style.borderColor =
        id === "nuke" && state.nukeArmed
          ? "#ef4444"
          : canAfford
            ? "rgba(56,189,248,0.65)"
            : "rgba(148,163,184,0.2)";
      btn.innerHTML =
        "<div style='display:flex;justify-content:space-between;width:100%;font-size:12px;font-weight:800;'>" +
        "<span>[" + m.key + "] " + L(m.nameSv, m.nameEn) + "</span>" +
        "<span>" + costStr + "</span>" +
        "</div>" +
        "<div style='font-size:11px;color:#94a3b8;'>" +
        (id === "nuke" && state.nukeArmed ? L("REDO PÅ NÄSTA SLAG!", "ARMED FOR NEXT SHOT!") : L(m.subSv, m.subEn)) +
        "</div>";
    });
  }

  private renderBaseJumpButtons(state: LostTempleHudState): void {
    if (!this.baseJumpRow) return;
    const labels: Record<BaseId, { sv: string; en: string }> = {
      south: { sv: "Syd (6)", en: "South (6)" },
      center: { sv: "Tempel", en: "Temple" },
      west: { sv: "Väst (9)", en: "West (9)" },
      east: { sv: "Öst (3)", en: "East (3)" },
      north: { sv: "Nord (12)", en: "North (12)" },
    };
    const key = state.controlledBases.join(",");
    if (this.baseJumpRow.dataset.key === key) return;
    this.baseJumpRow.dataset.key = key;
    this.baseJumpRow.innerHTML = "";

    for (const id of state.controlledBases) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = "▸ " + L(labels[id].sv, labels[id].en);
      btn.style.cssText =
        "padding:3px 7px;border-radius:6px;border:1px solid rgba(56,189,248,0.4);background:rgba(15,23,42,0.9);" +
        "color:#bae6fd;font-size:10px;font-weight:700;cursor:pointer;";
      btn.onclick = () => this.callbacks.onRepositionBase(id);
      this.baseJumpRow.appendChild(btn);
    }
  }

  private renderMinimap(state: LostTempleHudState, sim: ConquestSim): void {
    const canvas = this.minimapCanvas;
    if (!canvas) return;
    const ctx = canvas.getContext?.("2d");
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    const toX = (wx: number) => ((wx + MAP_HALF_SIZE) / (MAP_HALF_SIZE * 2)) * W;
    const toY = (wz: number) => ((wz + MAP_HALF_SIZE) / (MAP_HALF_SIZE * 2)) * H;

    // Jungle basin background
    ctx.fillStyle = "#122118";
    ctx.fillRect(0, 0, W, H);

    // 4 Corner mineral islands
    ctx.fillStyle = "#29352f";
    for (const isl of CORNER_ISLANDS) {
      ctx.beginPath();
      ctx.arc(toX(isl.x), toY(isl.z), 13, 0, Math.PI * 2);
      ctx.fill();
    }

    // 4 Elevated Main Base plateaus
    const bases: BaseId[] = ["south", "north", "west", "east"];
    for (const id of bases) {
      const b = LOST_TEMPLE_BASES[id];
      const ownedTerran = state.controlledBases.includes(id);
      ctx.fillStyle = ownedTerran ? "#1e3a5f" : "#3b1745";
      ctx.fillRect(toX(b.x) - 16, toY(b.z) - 16, 32, 32);
    }

    // Central Lost Temple plateau
    ctx.fillStyle = state.templeOwner === "terran" ? "#1e40af" : "#4a4636";
    ctx.beginPath();
    ctx.arc(toX(0), toY(0), 15, 0, Math.PI * 2);
    ctx.fill();

    // Enemy Zerg units
    ctx.fillStyle = "#f43f5e";
    for (const u of sim.enemies) {
      if (!u.alive) continue;
      ctx.fillRect(toX(u.x) - 1.5, toY(u.z) - 1.5, 3, 3);
    }

    // Enemy Zerg Structures (pulsing magenta diamonds)
    ctx.fillStyle = "#e879f9";
    for (const s of sim.structures) {
      if (!s.alive) continue;
      const sx = toX(s.x);
      const sy = toY(s.z);
      const r = s.kind === "sunken" ? 3.5 : 6.0;
      ctx.beginPath();
      ctx.moveTo(sx, sy - r);
      ctx.lineTo(sx + r, sy);
      ctx.lineTo(sx, sy + r);
      ctx.lineTo(sx - r, sy);
      ctx.closePath();
      ctx.fill();
    }

    // Friendly Terran units
    ctx.fillStyle = "#38bdf8";
    for (const f of sim.friendlies) {
      if (!f.alive) continue;
      const sz = f.kind === "marine" ? 3 : 5;
      ctx.fillRect(toX(f.x) - sz * 0.5, toY(f.z) - sz * 0.5, sz, sz);
    }

    // Dashed aim trajectory line from Player Tank -> Aim Target
    const px = toX(state.playerX);
    const py = toY(state.playerZ);
    const ax = toX(state.aimX);
    const ay = toY(state.aimZ);
    ctx.strokeStyle = state.nukeArmed ? "#ef4444" : "#facc15";
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(ax, ay);
    ctx.stroke();
    ctx.setLineDash([]);

    // Aim Target Crosshair
    ctx.strokeStyle = state.nukeArmed ? "#ef4444" : "#facc15";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(ax, ay, 5.5, 0, Math.PI * 2);
    ctx.stroke();

    // Player Command Siege Tank (bright gold/white marker)
    ctx.fillStyle = "#facc15";
    ctx.beginPath();
    ctx.arc(px, py, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.5;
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

