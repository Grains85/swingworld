import { getLocale, L, onLocaleChange } from "../../i18n/index";
import { GolfScorecardModal } from "../../ui/golfScorecard";
import { computeWindRelativeAngle, getWindLabel, type GolfWindState } from "./course/courseWind";
import type { CourseSurface } from "./course/courseTypes";
import type { Season, VisualStyle } from "./course/golfLaunchOptions";
import {
  getActivePlayer,
  getBestStarsForHole,
  getFantasyPodium,
  getPlayerToPar,
  getPlayerTotalStrokes,
  type FantasySession,
} from "./fantasyMultiplayer";

export type FantasyWorldTheme = {
  worldClass: string;
  badgeEmoji: string;
  titleSv: string;
  titleEn: string;
  accent: string;
  accentSoft: string;
  bgTint: string;
};

export type FantasyHoleMeta = {
  nameSv: string;
  nameEn: string;
  tipSv: string;
  tipEn: string;
  distanceM: number;
  par?: 3 | 4 | 5;
};

export type CourseTelemetry = {
  par: number;
  stroke: number;
  distanceToPinM: number;
  lie: CourseSurface;
  playsLikeM?: number;
  lieCarryPct?: number;
};

export type FantasyHudCallbacks = {
  onSelectHole: (holeIndex: number) => void;
  onNextHole: () => void;
  onSetPlayerCount: (count: number) => void;
  onNextPlayer: () => void;
  onRestart: () => void;
  onExitMenu: () => void;
  onRangeMode?: () => void;
  onSetVisualStyle?: (style: VisualStyle) => void;
  onSetSeason?: (season: Season) => void;
};

const STYLE_ID = "fantasy-golf-hud-style";

const BASE_CSS = [
  "body.fantasy-active [data-hint]{display:none !important;}",
  // Global overlay topbar (Meny/Börja om/Helskärm/Barn-Vuxen) peeked out behind the fantasy top-left HUD; the fantasy HUD owns those controls.
  "body.fantasy-active [data-topbar]{display:none !important;}",
  "body.fantasy-active [data-game-back]{display:none !important;}",
  "@media (max-width:1100px){.fg-top-left{top:12px;left:12px;gap:6px;max-width:calc(100vw - 260px);} .fg-pill{padding:5px 9px;} .fg-btn{padding:6px 9px;font-size:13px;}}",
  ".fg-hud{position:fixed;inset:0;pointer-events:none;z-index:16;font-family:'SF Pro Display','Segoe UI',system-ui,-apple-system,sans-serif;color:#f8fafc;user-select:none;}",
  ".fg-top-left{position:fixed;top:18px;left:20px;display:flex;flex-direction:column;align-items:flex-start;gap:8px;pointer-events:auto;max-width:66vw;}",
  ".fg-menu-btn{appearance:none;width:52px;height:52px;border-radius:16px;border:1.5px solid var(--fg-accent-soft,rgba(255,255,255,0.28));background:rgba(10,16,28,0.78);backdrop-filter:blur(12px);box-shadow:0 10px 26px rgba(0,0,0,0.42);color:#f8fafc;font-size:26px;font-weight:900;cursor:pointer;display:flex;align-items:center;justify-content:center;transition:background 0.15s,transform 0.12s;}",
  ".fg-menu-btn:hover,.fg-menu-btn.active{background:rgba(20,32,56,0.95);transform:translateY(-1px);}",
  ".fg-menu-panel{display:none;flex-direction:column;align-items:stretch;gap:8px;padding:12px;border-radius:18px;background:rgba(8,14,30,0.94);border:1.5px solid var(--fg-accent-soft,rgba(255,255,255,0.28));backdrop-filter:blur(16px);box-shadow:0 18px 44px rgba(0,0,0,0.6);width:max-content;max-width:min(560px,92vw);}",
  ".fg-menu-panel.open{display:flex;}",
  ".fg-menu-panel .fg-pill{flex-wrap:wrap;box-shadow:none;background:rgba(255,255,255,0.04);}",
  ".fg-pill{display:flex;align-items:center;gap:6px;padding:6px 12px;border-radius:16px;background:rgba(10,16,28,0.82);border:1.5px solid var(--fg-accent-soft,rgba(255,255,255,0.28));backdrop-filter:blur(12px);box-shadow:0 10px 26px rgba(0,0,0,0.42);}",
  ".fg-title{font-weight:900;font-size:17px;letter-spacing:0.01em;display:flex;align-items:center;gap:7px;color:#fff;}",
  ".fg-btn{appearance:none;border:none;background:rgba(255,255,255,0.08);color:#f1f5f9;font-weight:800;font-size:14px;padding:7px 11px;border-radius:10px;cursor:pointer;transition:transform 0.12s,background 0.15s;}",
  ".fg-btn:hover{background:rgba(255,255,255,0.18);transform:translateY(-1px);}",
  ".fg-btn.active{background:var(--fg-accent,#38bdf8);color:#09101c;box-shadow:0 0 16px var(--fg-accent-soft,rgba(56,189,248,0.45));}",
  ".fg-hole-panel{position:fixed;top:78px;left:min(600px,40vw);display:none;flex-direction:column;gap:10px;padding:14px;border-radius:18px;background:rgba(10,16,28,0.95);border:1.5px solid var(--fg-accent-soft);backdrop-filter:blur(14px);box-shadow:0 18px 40px rgba(0,0,0,0.65);pointer-events:auto;z-index:25;width:min(520px,92vw);}",
  ".fg-hole-panel.open{display:flex;}",
  ".fg-hole-tabs{display:flex;gap:8px;}",
  ".fg-hole-grid{display:grid;grid-template-columns:repeat(3,minmax(130px,1fr));gap:8px;}",
  ".fg-hole-card{appearance:none;border:1px solid rgba(255,255,255,0.14);background:rgba(255,255,255,0.06);color:#f8fafc;border-radius:12px;padding:8px 10px;text-align:left;cursor:pointer;display:flex;flex-direction:column;gap:3px;}",
  ".fg-hole-card:hover{background:rgba(255,255,255,0.14);}",
  ".fg-hole-card.current{border-color:var(--fg-accent);background:var(--fg-accent-soft);}",
  ".fg-wind-pill{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:7px 13px;border-radius:14px;background:rgba(8,14,26,0.86);border:1.5px solid rgba(56,189,248,0.38);backdrop-filter:blur(12px);box-shadow:0 8px 22px rgba(0,0,0,0.42);font-variant-numeric:tabular-nums;}",
  ".fg-wind-left{display:flex;align-items:center;gap:8px;}",
  ".fg-wind-arrow{width:24px;height:24px;border-radius:50%;background:rgba(56,189,248,0.2);color:#38bdf8;display:inline-flex;align-items:center;justify-content:center;font-weight:900;font-size:14px;transition:transform 0.3s ease;}",
  ".fg-wind-spd{font-size:14px;font-weight:900;color:#f8fafc;}",
  ".fg-wind-mode{font-size:11px;font-weight:800;letter-spacing:0.06em;text-transform:uppercase;color:#94a3b8;}",
  ".fg-shot-bar{position:fixed;left:50%;bottom:88px;transform:translateX(-50%) translateY(10px);display:flex;flex-wrap:wrap;justify-content:center;max-width:calc(100vw - 640px);align-items:center;gap:6px 10px;padding:8px 16px;border-radius:16px;background:rgba(7,12,24,0.9);border:1.5px solid rgba(56,189,248,0.4);backdrop-filter:blur(14px);box-shadow:0 14px 34px rgba(0,0,0,0.55);opacity:0;pointer-events:none;transition:opacity 0.25s,transform 0.25s;z-index:20;font-variant-numeric:tabular-nums;}",
  ".fg-shot-bar.show{opacity:1;transform:translateX(-50%) translateY(0);}",
  ".fg-shot-item{display:flex;flex-direction:column;align-items:center;min-width:74px;padding:2px 6px;}",
  ".fg-shot-lbl{font-size:10px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:#94a3b8;}",
  ".fg-shot-val{font-size:18px;font-weight:900;color:#f8fafc;white-space:nowrap;}",
  ".fg-shot-item.accent .fg-shot-val{color:#38bdf8;}",
  ".fg-top-right{position:fixed;top:18px;right:20px;display:flex;flex-direction:column;gap:6px;pointer-events:none;min-width:230px;}",
  ".fg-player-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:7px 13px;border-radius:14px;background:rgba(10,16,28,0.82);border:1.5px solid rgba(255,255,255,0.16);backdrop-filter:blur(12px);box-shadow:0 8px 20px rgba(0,0,0,0.38);transition:transform 0.2s,border-color 0.2s;}",
  ".fg-player-row.active{transform:scale(1.04);border-color:var(--fg-accent);background:rgba(15,24,42,0.92);box-shadow:0 0 22px var(--fg-accent-soft);}",
  ".fg-p-left{display:flex;align-items:center;gap:8px;font-weight:800;font-size:15px;}",
  ".fg-p-dot{width:10px;height:10px;border-radius:999px;flex-shrink:0;}",
  ".fg-p-right{display:flex;align-items:center;gap:10px;font-weight:900;font-size:15px;}",
  ".fg-stars{color:#facc15;letter-spacing:1px;}",
  ".fg-turn-banner{position:fixed;top:82px;left:50%;transform:translateX(-50%) scale(0.92);opacity:0;padding:12px 28px;border-radius:999px;background:rgba(10,16,28,0.92);border:2.5px solid var(--fg-accent);box-shadow:0 16px 40px rgba(0,0,0,0.55),0 0 32px var(--fg-accent-soft);font-size:24px;font-weight:950;letter-spacing:0.02em;color:#fff;transition:opacity 0.25s,transform 0.25s;pointer-events:none;white-space:nowrap;}",
  ".fg-turn-banner.show{opacity:1;transform:translateX(-50%) scale(1);}",
  ".fg-callout{position:fixed;top:148px;left:50%;transform:translateX(-50%) translateY(8px);opacity:0;padding:10px 24px;border-radius:16px;background:linear-gradient(135deg,rgba(15,23,42,0.92),rgba(30,41,59,0.9));border:2px solid var(--fg-accent);box-shadow:0 14px 36px rgba(0,0,0,0.5);font-size:22px;font-weight:900;color:#fef08a;transition:opacity 0.22s,transform 0.22s;pointer-events:none;white-space:nowrap;}",
  ".fg-callout.show{opacity:1;transform:translateX(-50%) translateY(0);}",
  ".fg-bottom{position:fixed;bottom:14px;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:14px;padding:9px 18px;border-radius:20px;background:rgba(10,16,28,0.86);border:1.5px solid var(--fg-accent-soft);backdrop-filter:blur(12px);box-shadow:0 14px 34px rgba(0,0,0,0.48);pointer-events:auto;max-width:92vw;}",
  ".fg-telemetry{display:flex;align-items:center;gap:8px;padding:6px 12px;border-radius:12px;background:rgba(255,255,255,0.08);font-weight:900;font-size:14px;color:#fef08a;white-space:nowrap;}",
  ".fg-lie-badge{padding:3px 9px;border-radius:999px;background:var(--fg-accent,#38bdf8);color:#09101c;font-size:12px;font-weight:950;text-transform:uppercase;letter-spacing:0.04em;}",
  ".fg-hole-info{display:flex;flex-direction:column;gap:2px;}",
  ".fg-hole-name{font-weight:900;font-size:17px;color:#fff;}",
  ".fg-hole-tip{font-weight:600;font-size:13px;color:rgba(241,245,249,0.84);}",
  ".fg-next-btn{appearance:none;border:none;border-radius:14px;padding:10px 18px;font-size:15px;font-weight:900;cursor:pointer;background:var(--fg-accent,#38bdf8);color:#09101c;box-shadow:0 8px 24px var(--fg-accent-soft);transition:transform 0.14s;white-space:nowrap;}",
  ".fg-next-btn:hover{transform:scale(1.05);}",
  ".fg-podium-backdrop,.fg-scorecard-backdrop{position:fixed;inset:0;display:none;align-items:center;justify-content:center;background:rgba(6,10,20,0.80);backdrop-filter:blur(10px);pointer-events:auto;z-index:30;}",
  ".fg-podium-backdrop.open,.fg-scorecard-backdrop.open{display:flex;}",
  ".fg-podium-card,.fg-scorecard-card{width:min(860px,94vw);padding:24px 28px;border-radius:24px;background:linear-gradient(160deg,rgba(15,23,42,0.97),rgba(30,41,59,0.95));border:2px solid var(--fg-accent);box-shadow:0 28px 70px rgba(0,0,0,0.7),0 0 50px var(--fg-accent-soft);text-align:center;}",
  ".fg-podium-title{font-size:30px;font-weight:950;margin:0 0 6px;color:#fef08a;}",
  ".fg-podium-sub{font-size:15px;color:rgba(241,245,249,0.85);margin:0 0 18px;}",
  ".fg-podium-list{display:flex;flex-direction:column;gap:10px;margin-bottom:20px;}",
  ".fg-podium-row{display:flex;align-items:center;justify-content:space-between;padding:12px 16px;border-radius:16px;background:rgba(255,255,255,0.07);border:1.5px solid rgba(255,255,255,0.14);font-size:17px;font-weight:800;}",
  ".fg-podium-row.first{background:rgba(250,204,21,0.16);border-color:#facc15;}",
  ".fg-podium-actions{display:flex;justify-content:center;gap:12px;}",
  ".fg-sc-table{width:100%;border-collapse:collapse;margin:10px 0 16px;font-size:13px;font-weight:700;}",
  ".fg-sc-table th,.fg-sc-table td{padding:6px 5px;border:1px solid rgba(255,255,255,0.12);text-align:center;}",
  ".fg-sc-table th{background:rgba(255,255,255,0.08);color:#fef08a;font-weight:900;}",
  ".fg-sc-table td.name-col{text-align:left;padding-left:10px;font-weight:900;white-space:nowrap;}",
  // GSPro-style minimal in-game HUD
  ".fg-tl-row{display:flex;align-items:center;gap:10px;}",
  ".fg-gs-hole{display:flex;align-items:center;gap:14px;height:52px;padding:0 18px;border-radius:16px;background:rgba(8,12,22,0.72);border:1px solid rgba(255,255,255,0.14);backdrop-filter:blur(12px);box-shadow:0 8px 22px rgba(0,0,0,0.38);font-variant-numeric:tabular-nums;white-space:nowrap;}",
  ".fg-gs-holelbl{font-size:13px;font-weight:800;letter-spacing:0.08em;color:#cbd5e1;}",
  ".fg-gs-dist{font-size:26px;font-weight:900;color:#fff;line-height:1;}",
  ".fg-gs-pl{font-size:12px;font-weight:800;color:#93c5fd;}",
  ".fg-gs-hole .fg-wind-pill{padding:0;background:none;border:none;box-shadow:none;backdrop-filter:none;gap:6px;}",
  ".fg-gs-hole .fg-wind-arrow{width:20px;height:20px;font-size:12px;}",
  ".fg-gs-hole .fg-wind-spd{font-size:13px;}",
  ".fg-gs-hole .fg-wind-mode{display:none;}",
  ".fg-hud .fg-top-right{min-width:0;align-items:flex-end;}",
  ".fg-hud .fg-player-row{padding:6px 14px;border-radius:12px;background:rgba(8,12,22,0.72);border:1px solid rgba(255,255,255,0.12);box-shadow:0 6px 16px rgba(0,0,0,0.32);font-variant-numeric:tabular-nums;gap:14px;}",
  ".fg-hud .fg-player-row.active{transform:none;border-color:var(--fg-accent);}",
  ".fg-hud .fg-player-row:not(.active){opacity:0.72;padding:4px 12px;}",
  ".fg-p-topar{font-size:17px;font-weight:950;min-width:26px;text-align:right;}",
  ".fg-p-stroke{font-size:12px;font-weight:800;color:#94a3b8;letter-spacing:0.04em;}",
  ".fg-hud .fg-telemetry{position:fixed;left:18px;bottom:18px;gap:6px;padding:0;background:none;font-size:12px;pointer-events:none;}",
  ".fg-hud .fg-lie-badge{background:rgba(8,12,22,0.72);color:#e2e8f0;border:1px solid rgba(255,255,255,0.16);backdrop-filter:blur(10px);font-size:12px;padding:4px 11px;}",
  ".fg-lie-pen{padding:4px 9px;border-radius:999px;background:rgba(251,146,60,0.2);color:#fdba74;font-size:12px;font-weight:900;}",
  ".fg-hud .fg-bottom{padding:0;background:none;border:none;box-shadow:none;backdrop-filter:none;bottom:16px;}",
  ".fg-hud .fg-hole-info{display:none;}",
  ".fg-hud .fg-next-btn{padding:7px 14px;font-size:13px;border-radius:12px;background:rgba(8,12,22,0.72);color:#f8fafc;border:1px solid rgba(255,255,255,0.18);box-shadow:none;}",
  ".fg-hud .fg-shot-bar{left:18px;bottom:52px;transform:translateY(10px);max-width:none;flex-wrap:nowrap;gap:2px;padding:6px 8px;border-radius:12px;background:rgba(6,10,20,0.8);border:1px solid rgba(255,255,255,0.14);font-variant-numeric:tabular-nums;}",
  ".fg-hud .fg-shot-bar.show{transform:translateY(0);}",
  ".fg-hud .fg-shot-item{min-width:68px;padding:1px 6px;}",
  ".fg-hud .fg-shot-val{font-size:20px;}",
  ".fg-hud .fg-bottom{bottom:60px;}",
  "body.fantasy-active [data-controls]{opacity:0.14;transition:opacity 0.2s;}",
  "body.fantasy-active [data-controls]:hover{opacity:1;}",
  "body.fantasy-active .gmm-lie-badge,body.fantasy-active .gmm-plays-row,body.fantasy-active .gmm-hint{display:none !important;}",
].join("\n");

function lieLabel(lie: CourseSurface): string {
  switch (lie) {
    case "tee": return L("Tee", "Tee");
    case "fairway": return L("Fairway", "Fairway");
    case "fringe": return L("Foregreen", "Fringe");
    case "green": return L("Green", "Green");
    case "bunker": return L("Bunker", "Bunker");
    case "water": return L("Vatten", "Water");
    case "cliff": return L("Klippa", "Cliff");
    default: return L("Ruff", "Rough");
  }
}

export class FantasyHud {
  private readonly root: HTMLDivElement | null = null;
  private readonly holePanel: HTMLDivElement | null = null;
  private readonly holeGrid: HTMLDivElement | null = null;
  private readonly frontTabBtn: HTMLButtonElement | null = null;
  private readonly backTabBtn: HTMLButtonElement | null = null;
  private readonly scoreboard: HTMLDivElement | null = null;
  private readonly turnBanner: HTMLDivElement | null = null;
  private readonly calloutEl: HTMLDivElement | null = null;
  private readonly telemetryEl: HTMLDivElement | null = null;
  private gsHoleEl: HTMLDivElement | null = null;
  private readonly holeNameEl: HTMLDivElement | null = null;
  private readonly holeTipEl: HTMLDivElement | null = null;
  private readonly nextHoleBtn: HTMLButtonElement | null = null;
  private readonly holeLabelBtn: HTMLButtonElement | null = null;
  private readonly nextPlayerBtn: HTMLButtonElement | null = null;
  private readonly scorecardBtn: HTMLButtonElement | null = null;
  private cartoonBtn: HTMLButtonElement | null = null;
  private realisticBtn: HTMLButtonElement | null = null;
  private blockBtn: HTMLButtonElement | null = null;
  private summerBtn: HTMLButtonElement | null = null;
  private autumnBtn: HTMLButtonElement | null = null;
  private season: Season = "autumn";
  private visualStyle: VisualStyle = "cartoon";
  private readonly rangeModeBtn: HTMLButtonElement | null = null;
  private readonly playerBtns: HTMLButtonElement[] = [];
  private readonly podiumBackdrop: HTMLDivElement | null = null;
  private readonly podiumCard: HTMLDivElement | null = null;
  private readonly pgaScorecard: GolfScorecardModal | null = null;
  private readonly windPillEl: HTMLDivElement | null = null;
  private readonly shotBarEl: HTMLDivElement | null = null;
  private shotBarTimer = 0;
  private readonly unsubLocale: () => void;
  private readonly menuAbort = new AbortController();
  private setMenuOpen: (open: boolean) => void = () => {};

  private theme: FantasyWorldTheme;
  private holes: FantasyHoleMeta[];
  private callbacks: FantasyHudCallbacks;
  private lastSession: FantasySession | null = null;
  private lastTelemetry: CourseTelemetry | null = null;
  private pickerPage: 0 | 1 = 0; // 0 = Front 9, 1 = Back 9
  private turnTimer: number | null = null;
  private calloutTimer: number | null = null;

  constructor(
    theme: FantasyWorldTheme,
    holes: FantasyHoleMeta[],
    callbacks: FantasyHudCallbacks,
  ) {
    this.theme = theme;
    this.holes = holes;
    this.callbacks = callbacks;
    this.unsubLocale = onLocaleChange(() => {
      if (this.lastSession) this.sync(this.lastSession);
      if (this.lastTelemetry) this.setCourseTelemetry(this.lastTelemetry);
    });

    if (typeof document === "undefined" || typeof document.getElementById !== "function" || !document.body || !document.head) return;

    if (!document.getElementById(STYLE_ID)) {
      const style = document.createElement("style");
      style.id = STYLE_ID;
      style.textContent = BASE_CSS;
      document.head.appendChild(style);
    }
    document.body.classList.add("fantasy-active", theme.worldClass);

    const root = document.createElement("div");
    root.className = "fg-hud";
    root.style.setProperty("--fg-accent", theme.accent);
    root.style.setProperty("--fg-accent-soft", theme.accentSoft);
    this.root = root;

    // Top-left bar
    const topLeft = document.createElement("div");
    topLeft.className = "fg-top-left";
    const menuBtn = document.createElement("button");
    menuBtn.className = "fg-menu-btn";
    menuBtn.dataset.fgMenu = "1";
    menuBtn.textContent = "☰";
    menuBtn.title = L("Meny", "Menu");
    menuBtn.setAttribute("aria-label", L("Meny", "Menu"));
    menuBtn.setAttribute("aria-expanded", "false");
    const menuPanel = document.createElement("div");
    menuPanel.className = "fg-menu-panel";
    menuPanel.dataset.fgMenuPanel = "1";
    const setMenuOpen = (open: boolean) => {
      menuPanel.classList.toggle("open", open);
      menuBtn.classList.toggle("active", open);
      menuBtn.setAttribute("aria-expanded", open ? "true" : "false");
      if (!open) this.holePanel?.classList.remove("open");
    };
    this.setMenuOpen = setMenuOpen;
    menuBtn.onclick = (e) => { e.stopPropagation(); setMenuOpen(!menuPanel.classList.contains("open")); };
    for (const ev of ["pointerdown", "mousedown", "click", "touchstart"]) {
      topLeft.addEventListener(ev, (e) => e.stopPropagation());
    }
    const sig = this.menuAbort.signal;
    document.addEventListener("pointerdown", (e) => {
      const t = e.target as Node | null;
      if (!menuPanel.classList.contains("open") || !t) return;
      if (topLeft.contains(t) || this.holePanel?.contains(t)) return;
      setMenuOpen(false);
    }, { signal: sig, capture: true });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && menuPanel.classList.contains("open")) { setMenuOpen(false); e.stopPropagation(); }
    }, { signal: sig, capture: true });
    const tlRow = document.createElement("div");
    tlRow.className = "fg-tl-row";
    const gsHole = document.createElement("div");
    gsHole.className = "fg-gs-hole";
    gsHole.dataset.fgHolePill = "1";
    gsHole.style.display = "none";
    this.gsHoleEl = gsHole;
    tlRow.append(menuBtn, gsHole);
    topLeft.append(tlRow, menuPanel);

    const titlePill = document.createElement("div");
    titlePill.className = "fg-pill fg-title";
    const backBtn = document.createElement("button");
    backBtn.className = "fg-btn";
    backBtn.dataset.fgBack = "1";
    backBtn.textContent = L("← Meny", "← Menu");
    backBtn.title = L("Tillbaka till banor", "Back to courses");
    backBtn.onclick = () => this.callbacks.onExitMenu();
    const badgeSpan = document.createElement("span");
    badgeSpan.textContent = theme.badgeEmoji;
    const titleSpan = document.createElement("span");
    titleSpan.dataset.title = "";
    titlePill.append(backBtn, badgeSpan, titleSpan);
    menuPanel.appendChild(titlePill);

    // Hole nav pill
    const holePill = document.createElement("div");
    holePill.className = "fg-pill";
    const prevBtn = document.createElement("button");
    prevBtn.className = "fg-btn";
    prevBtn.textContent = "◀";
    prevBtn.onclick = () => {
      if (this.lastSession) {
        const prev = (this.lastSession.currentHole + this.holes.length - 1) % this.holes.length;
        this.callbacks.onSelectHole(prev);
      }
    };
    const holeLabelBtn = document.createElement("button");
    holeLabelBtn.className = "fg-btn active";
    holeLabelBtn.onclick = () => {
      if (this.lastSession) this.pickerPage = this.lastSession.currentHole >= 9 ? 1 : 0;
      this.holePanel?.classList.toggle("open");
      if (this.lastSession) this.renderHoleGrid(this.lastSession);
    };
    this.holeLabelBtn = holeLabelBtn;
    const nextBtn = document.createElement("button");
    nextBtn.className = "fg-btn";
    nextBtn.textContent = "▶";
    nextBtn.onclick = () => {
      if (this.lastSession) {
        const next = (this.lastSession.currentHole + 1) % this.holes.length;
        this.callbacks.onSelectHole(next);
      }
    };
    holePill.append(prevBtn, holeLabelBtn, nextBtn);
    menuPanel.appendChild(holePill);

    // Multiplayer & Scorecard pill
    const mpPill = document.createElement("div");
    mpPill.className = "fg-pill";
    for (let n = 1; n <= 4; n++) {
      const btn = document.createElement("button");
      btn.className = "fg-btn";
      btn.textContent = `${n}P`;
      btn.onclick = () => this.callbacks.onSetPlayerCount(n);
      this.playerBtns.push(btn);
      mpPill.appendChild(btn);
    }
    const nextPlayerBtn = document.createElement("button");
    nextPlayerBtn.className = "fg-btn";
    nextPlayerBtn.style.display = "none";
    nextPlayerBtn.onclick = () => this.callbacks.onNextPlayer();
    this.nextPlayerBtn = nextPlayerBtn;
    mpPill.appendChild(nextPlayerBtn);

    const scorecardBtn = document.createElement("button");
    scorecardBtn.className = "fg-btn";
    scorecardBtn.textContent = L("📋 Scorekort", "📋 Scorecard");
    scorecardBtn.onclick = () => this.toggleScorecard();
    this.scorecardBtn = scorecardBtn;
    mpPill.appendChild(scorecardBtn);

    const restartBtn = document.createElement("button");
    restartBtn.className = "fg-btn";
    restartBtn.textContent = L("↻ Börja om", "↻ Restart");
    restartBtn.onclick = () => this.callbacks.onRestart();
    mpPill.appendChild(restartBtn);
    if (this.callbacks.onRangeMode) {
      const rangeBtn = document.createElement("button");
      rangeBtn.className = "fg-btn active";
      rangeBtn.dataset.rangeMode = "1";
      rangeBtn.textContent = L("🤖 Range-läge", "🤖 Range Mode");
      rangeBtn.title = L("Öppna Robottåget (Range-läge)", "Open Robot Train (Range Mode)");
      rangeBtn.onclick = () => this.callbacks.onRangeMode?.();
      this.rangeModeBtn = rangeBtn;
      mpPill.appendChild(rangeBtn);
    }
    menuPanel.appendChild(mpPill);

    // Unified 4-way Course Style pill (Sommar / Höst / Tecknat / Block)
    if (this.callbacks.onSetVisualStyle) {
      const stylePill = document.createElement("div");
      stylePill.className = "fg-pill";
      const summerBtn = document.createElement("button");
      summerBtn.className = "fg-btn";
      summerBtn.dataset.season = "summer";
      summerBtn.dataset.courseLook = "summer";
      summerBtn.textContent = L("Sommar", "Summer");
      summerBtn.onclick = () => {
        this.callbacks.onSetSeason?.("summer");
        this.callbacks.onSetVisualStyle?.("realistic");
      };
      const autumnBtn = document.createElement("button");
      autumnBtn.className = "fg-btn";
      autumnBtn.dataset.season = "autumn";
      autumnBtn.dataset.courseLook = "autumn";
      autumnBtn.textContent = L("Höst", "Autumn");
      autumnBtn.onclick = () => {
        this.callbacks.onSetSeason?.("autumn");
        this.callbacks.onSetVisualStyle?.("realistic");
      };
      const cartoonBtn = document.createElement("button");
      cartoonBtn.className = "fg-btn";
      cartoonBtn.dataset.visualStyle = "cartoon";
      cartoonBtn.dataset.courseLook = "cartoon";
      cartoonBtn.textContent = L("Tecknat", "Cartoon");
      cartoonBtn.onclick = () => this.callbacks.onSetVisualStyle?.("cartoon");
      const blockBtn = document.createElement("button");
      blockBtn.className = "fg-btn";
      blockBtn.dataset.visualStyle = "block";
      blockBtn.dataset.courseLook = "block";
      blockBtn.textContent = L("Block", "Block");
      blockBtn.onclick = () => this.callbacks.onSetVisualStyle?.("block");
      this.summerBtn = summerBtn;
      this.autumnBtn = autumnBtn;
      this.cartoonBtn = cartoonBtn;
      this.blockBtn = blockBtn;
      this.realisticBtn = null;
      stylePill.append(summerBtn, autumnBtn, cartoonBtn, blockBtn);
      menuPanel.appendChild(stylePill);
    }

    root.appendChild(topLeft);

    // 18-hole Front 9 / Back 9 picker panel
    const holePanel = document.createElement("div");
    holePanel.className = "fg-hole-panel";
    const tabs = document.createElement("div");
    tabs.className = "fg-hole-tabs";
    const frontTabBtn = document.createElement("button");
    frontTabBtn.className = "fg-btn active";
    frontTabBtn.onclick = () => {
      this.pickerPage = 0;
      if (this.lastSession) this.renderHoleGrid(this.lastSession);
    };
    const backTabBtn = document.createElement("button");
    backTabBtn.className = "fg-btn";
    backTabBtn.onclick = () => {
      this.pickerPage = 1;
      if (this.lastSession) this.renderHoleGrid(this.lastSession);
    };
    this.frontTabBtn = frontTabBtn;
    this.backTabBtn = backTabBtn;
    tabs.append(frontTabBtn, backTabBtn);

    const holeGrid = document.createElement("div");
    holeGrid.className = "fg-hole-grid";
    holePanel.append(tabs, holeGrid);
    this.holePanel = holePanel;
    this.holeGrid = holeGrid;
    root.appendChild(holePanel);

    // Top-right player scoreboard
    const scoreboard = document.createElement("div");
    scoreboard.className = "fg-top-right";
    this.scoreboard = scoreboard;
    root.appendChild(scoreboard);
    const windPill = document.createElement("div");
    windPill.className = "fg-wind-pill";
    windPill.style.display = "none";
    this.windPillEl = windPill;
    this.gsHoleEl?.appendChild(windPill);
    const shotBar = document.createElement("div");
    shotBar.className = "fg-shot-bar";
    this.shotBarEl = shotBar;
    root.appendChild(shotBar);
    this.pgaScorecard = new GolfScorecardModal();

    // Center turn banner & callout
    const turnBanner = document.createElement("div");
    turnBanner.className = "fg-turn-banner";
    this.turnBanner = turnBanner;
    root.appendChild(turnBanner);

    const calloutEl = document.createElement("div");
    calloutEl.className = "fg-callout";
    this.calloutEl = calloutEl;
    root.appendChild(calloutEl);

    // Bottom championship bar
    const bottom = document.createElement("div");
    bottom.className = "fg-bottom";
    const telemetryEl = document.createElement("div");
    telemetryEl.className = "fg-telemetry";
    telemetryEl.style.display = "none";
    this.telemetryEl = telemetryEl;

    const info = document.createElement("div");
    info.className = "fg-hole-info";
    const holeNameEl = document.createElement("div");
    holeNameEl.className = "fg-hole-name";
    const holeTipEl = document.createElement("div");
    holeTipEl.className = "fg-hole-tip";
    info.append(holeNameEl, holeTipEl);
    this.holeNameEl = holeNameEl;
    this.holeTipEl = holeTipEl;

    const nextHoleBtn = document.createElement("button");
    nextHoleBtn.className = "fg-next-btn";
    nextHoleBtn.onclick = () => this.callbacks.onNextHole();
    this.nextHoleBtn = nextHoleBtn;
    bottom.append(info, nextHoleBtn);
    root.appendChild(telemetryEl);
    root.appendChild(bottom);

    // End-of-round Podium modal
    const podiumBackdrop = document.createElement("div");
    podiumBackdrop.className = "fg-podium-backdrop";
    const podiumCard = document.createElement("div");
    podiumCard.className = "fg-podium-card";
    podiumBackdrop.appendChild(podiumCard);
    this.podiumBackdrop = podiumBackdrop;
    this.podiumCard = podiumCard;
    root.appendChild(podiumBackdrop);

    // 18-hole Scorecard modal
    const scorecardBackdrop = document.createElement("div");
    scorecardBackdrop.className = "fg-scorecard-backdrop";
    scorecardBackdrop.onclick = (e) => {
      if (e.target === scorecardBackdrop) scorecardBackdrop.classList.remove("open");
    };
    const scorecardCard = document.createElement("div");
    scorecardCard.className = "fg-scorecard-card";
    scorecardBackdrop.appendChild(scorecardCard);
    root.appendChild(scorecardBackdrop);

    document.body.appendChild(root);
  }

  setCourseTelemetry(info: CourseTelemetry): void {
    this.lastTelemetry = info;
    if (!this.telemetryEl) return;
    this.telemetryEl.style.display = "flex";
    const pen = info.lieCarryPct !== undefined ? 100 - info.lieCarryPct : 0;
    this.telemetryEl.innerHTML =
      `<span class="fg-lie-badge">${lieLabel(info.lie)}</span>` + (pen > 0 ? `<span class="fg-lie-pen">−${pen}%</span>` : "");
    if (this.gsHoleEl) {
      const dist = Math.max(0, Math.round(info.distanceToPinM));
      const pl = info.playsLikeM !== undefined ? Math.round(info.playsLikeM) : dist;
      const holeNo = (this.lastSession?.currentHole ?? 0) + 1;
      let main = this.gsHoleEl.querySelector<HTMLSpanElement>("[data-gs-main]");
      if (!main) {
        main = document.createElement("span");
        main.dataset.gsMain = "1";
        main.style.cssText = "display:flex;align-items:center;gap:14px";
        this.gsHoleEl.insertBefore(main, this.gsHoleEl.firstChild);
      }
      main.innerHTML =
        `<span class="fg-gs-holelbl">${L("HÅL", "HOLE")} ${holeNo} · PAR ${info.par}</span>` +
        `<span class="fg-gs-dist">${dist} m</span>` +
        (Math.abs(pl - dist) >= 2 ? `<span class="fg-gs-pl">${L("Spelas", "Plays")} ${pl} m</span>` : "");
      this.gsHoleEl.style.display = "flex";
    }
    if (this.lastSession) this.renderScoreboard(this.lastSession);
  }

  sync(session: FantasySession): void {
    this.lastSession = session;
    if (!this.root) return;

    const titleSpan = this.root.querySelector("[data-title]");
    if (titleSpan) titleSpan.textContent = L(this.theme.titleSv, this.theme.titleEn);

    const hole = this.holes[session.currentHole] ?? this.holes[0];
    if (this.holeLabelBtn) {
      this.holeLabelBtn.textContent = L(
        `Hål ${session.currentHole + 1}/${this.holes.length}`,
        `Hole ${session.currentHole + 1}/${this.holes.length}`,
      );
    }

    this.playerBtns.forEach((btn, idx) => {
      btn.classList.toggle("active", session.players.length === idx + 1);
    });

    if (this.nextPlayerBtn) {
      this.nextPlayerBtn.style.display = session.players.length > 1 ? "inline-flex" : "none";
      this.nextPlayerBtn.textContent = L("Nästa spelare ↻", "Next player ↻");
    }

    if (this.cartoonBtn) this.cartoonBtn.textContent = L("Tecknat", "Cartoon");
    if (this.realisticBtn) this.realisticBtn.textContent = L("Realistiskt", "Realistic");
    if (this.summerBtn) this.summerBtn.textContent = L("Sommar", "Summer");
    if (this.autumnBtn) this.autumnBtn.textContent = L("Höst", "Autumn");
        if (this.rangeModeBtn) {
      this.rangeModeBtn.textContent = L("🤖 Range-läge", "🤖 Range Mode");
      this.rangeModeBtn.title = L("Öppna Robottåget (Range-läge)", "Open Robot Train (Range Mode)");
    }
    if (this.scorecardBtn) {
      this.scorecardBtn.title = L("18-håls scorekort", "18-hole scorecard");
    }

    if (this.holeNameEl && hole) {
      const parTxt = hole.par ? ` · Par ${hole.par}` : "";
      this.holeNameEl.textContent = L(
        `Hål ${session.currentHole + 1}: ${hole.nameSv}${parTxt} · ${hole.distanceM} m`,
        `Hole ${session.currentHole + 1}: ${hole.nameEn}${parTxt} · ${hole.distanceM} m`,
      );
    }
    if (this.holeTipEl && hole) {
      this.holeTipEl.textContent = L(hole.tipSv, hole.tipEn);
    }
    if (this.nextHoleBtn) {
      const isLast = session.currentHole + 1 >= this.holes.length;
      this.nextHoleBtn.textContent = isLast
        ? L("Prispall 🏆", "Podium 🏆")
        : L("Nästa hål →", "Next hole →");
    }

    this.renderScoreboard(session);

    if (this.holePanel?.classList.contains("open")) {
      this.renderHoleGrid(session);
    }
    if (this.pgaScorecard?.isOpen()) {
      this.pgaScorecard.render(L(this.theme.titleSv, this.theme.titleEn), this.holes, session);
    }
  }

  private renderScoreboard(session: FantasySession): void {
    if (!this.scoreboard) return;
    const pars = this.holes.map((h) => h.par ?? 4);
    this.scoreboard.innerHTML = "";
    session.players.forEach((p, idx) => {
      const active = idx === session.activePlayerIndex;
      const row = document.createElement("div");
      row.className = "fg-player-row" + (active ? " active" : "");
      const toPar = getPlayerTotalStrokes(p) > 0 ? getPlayerToPar(p, pars) : 0;
      const toParTxt = toPar === 0 ? "E" : toPar > 0 ? `+${toPar}` : `${toPar}`;
      const col = toPar < 0 ? "#f87171" : toPar > 0 ? "#93c5fd" : "#f8fafc";
      const stroke = active && this.lastTelemetry ? `<span class="fg-p-stroke">${L("Slag", "Stroke")} ${this.lastTelemetry.stroke}</span>` : "";
      row.innerHTML =
        `<div class="fg-p-left"><span class="fg-p-dot" style="background:${p.color}"></span><span>${p.name}</span></div>` +
        `<div class="fg-p-right">${stroke}<span class="fg-p-topar" style="color:${col}">${toParTxt}</span></div>`;
      this.scoreboard?.appendChild(row);
    });
  }

  private renderHoleGrid(session: FantasySession): void {
    if (!this.holeGrid) return;
    const hasBack9 = this.holes.length > 9;
    if (this.frontTabBtn) {
      this.frontTabBtn.textContent = L("Ut 1–9", "Front 9");
      this.frontTabBtn.classList.toggle("active", this.pickerPage === 0);
    }
    if (this.backTabBtn) {
      this.backTabBtn.style.display = hasBack9 ? "inline-flex" : "none";
      this.backTabBtn.textContent = L("In 10–18", "Back 9");
      this.backTabBtn.classList.toggle("active", this.pickerPage === 1);
    }

    const start = this.pickerPage === 1 && hasBack9 ? 9 : 0;
    const end = Math.min(this.holes.length, start + 9);

    this.holeGrid.innerHTML = "";
    for (let idx = start; idx < end; idx++) {
      const h = this.holes[idx];
      const card = document.createElement("button");
      card.className = "fg-hole-card" + (idx === session.currentHole ? " current" : "");
      const stars = getBestStarsForHole(session, idx);
      const starStr = "★".repeat(stars) + "☆".repeat(Math.max(0, 3 - stars));
      const parTxt = h.par ? `Par ${h.par} · ` : "";
      card.innerHTML = `
        <strong style="font-size:13px">${idx + 1}. ${L(h.nameSv, h.nameEn)}</strong>
        <span style="font-size:11px;opacity:0.82">${parTxt}${h.distanceM} m · <span style="color:#facc15">${starStr}</span></span>
      `;
      card.onclick = () => {
        this.holePanel?.classList.remove("open");
        this.callbacks.onSelectHole(idx);
      };
      this.holeGrid.appendChild(card);
    }
  }

  toggleScorecard(): void {
    if (!this.lastSession || !this.pgaScorecard) return;
    this.pgaScorecard.toggle(L(this.theme.titleSv, this.theme.titleEn), this.holes, this.lastSession);
  }

  openScorecard(): void {
    if (!this.lastSession || !this.pgaScorecard) return;
    this.pgaScorecard.open(L(this.theme.titleSv, this.theme.titleEn), this.holes, this.lastSession);
  }

  getVisualStyle(): VisualStyle { return this.visualStyle; }

  private syncLookButtons(): void {
    const isReal = this.visualStyle === "realistic";
    this.summerBtn?.classList.toggle("active", isReal && this.season === "summer");
    this.autumnBtn?.classList.toggle("active", isReal && this.season === "autumn");
    this.cartoonBtn?.classList.toggle("active", this.visualStyle === "cartoon");
    this.blockBtn?.classList.toggle("active", this.visualStyle === "block");
  }

  setVisualStyle(style: VisualStyle): void {
    this.visualStyle = style;
    this.syncLookButtons();
  }

  setSeason(season: Season): void {
    this.season = season;
    this.syncLookButtons();
  }

  getSeason(): Season { return this.season; }

    setWind(wind: GolfWindState, aimHeading: number): void {
    if (!this.windPillEl) return;
    this.windPillEl.style.display = "flex";
    const loc = getLocale();
    const relDeg = (computeWindRelativeAngle(wind.dirRad, aimHeading) * 180) / Math.PI;
    const arrowOp = wind.speedMs > 0.05 ? 1 : 0.38;
    this.windPillEl.innerHTML =
      '<div class="fg-wind-left"><span class="fg-wind-arrow" style="transform:rotate(' + relDeg.toFixed(1) + 'deg);opacity:' + arrowOp + '">↑</span><span class="fg-wind-spd">' + wind.speedMs.toFixed(1) + ' m/s</span></div>' +
      '<span class="fg-wind-mode">' + getWindLabel(wind.mode, loc) + '</span>';
  }

  showShotTelemetry(data: { carryM: number; totalM: number; ballSpeedMs: number; peakM: number; offlineM: number; shape?: string; toPinM?: number; launchDeg?: number }): void {
    if (!this.shotBarEl) return;
    const mph = data.ballSpeedMs * 2.236936;
    const sideDir = Math.abs(data.offlineM) < 0.2 ? "" : data.offlineM < 0 ? "L" : "R";
    this.shotBarEl.innerHTML = [
      '<div class="fg-shot-item accent"><span class="fg-shot-lbl">CARRY</span><span class="fg-shot-val">' + data.carryM.toFixed(0) + ' m</span></div>',
      '<div class="fg-shot-item"><span class="fg-shot-lbl">TOTAL</span><span class="fg-shot-val">' + data.totalM.toFixed(0) + ' m</span></div>',
      '<div class="fg-shot-item"><span class="fg-shot-lbl">' + L("BOLLHAST.", "BALL SPD") + '</span><span class="fg-shot-val">' + mph.toFixed(0) + ' mph</span></div>',
      data.launchDeg !== undefined ? '<div class="fg-shot-item"><span class="fg-shot-lbl">LAUNCH</span><span class="fg-shot-val">' + data.launchDeg.toFixed(1) + '°</span></div>' : '',
      '<div class="fg-shot-item"><span class="fg-shot-lbl">' + L("SIDLED", "OFFLINE") + '</span><span class="fg-shot-val">' + Math.abs(data.offlineM).toFixed(1) + sideDir + '</span></div>',
    ].join("");
    this.shotBarEl.classList.add("show");
    if (this.shotBarTimer) window.clearTimeout(this.shotBarTimer);
    this.shotBarTimer = window.setTimeout(() => this.shotBarEl?.classList.remove("show"), 7500);
  }

  hideShotTelemetry(): void {
    this.shotBarEl?.classList.remove("show");
  }
  showTurnBanner(session: FantasySession): void {
    if (!this.turnBanner) return;
    const p = getActivePlayer(session);
    this.turnBanner.textContent = L(
      `${p.avatar} ${p.name} — DIN TUR!`,
      `${p.avatar} ${p.name} — YOUR TURN!`,
    );
    this.turnBanner.style.borderColor = p.color;
    this.turnBanner.classList.add("show");
    if (this.turnTimer !== null) window.clearTimeout(this.turnTimer);
    this.turnTimer = window.setTimeout(() => {
      this.turnBanner?.classList.remove("show");
    }, 2400);
  }

  showCallout(textSv: string, textEnOrDuration?: string | number): void {
    if (!this.calloutEl) return;
    const isEn = typeof textEnOrDuration === "string";
    const duration = typeof textEnOrDuration === "number" ? textEnOrDuration : 2500;
    this.calloutEl.textContent = isEn ? L(textSv, textEnOrDuration) : textSv;
    this.calloutEl.classList.add("show");
    if (this.calloutTimer !== null) window.clearTimeout(this.calloutTimer);
    this.calloutTimer = window.setTimeout(() => {
      this.calloutEl?.classList.remove("show");
    }, duration);
  }

  openPodium(session: FantasySession): void {
    if (!this.podiumBackdrop || !this.podiumCard) return;
    const podium = getFantasyPodium(session);
    const pars = this.holes.map((h) => h.par ?? 4);
    const medals = ["🥇", "🥈", "🥉", "🌟"];
    const rows = podium
      .map((entry, idx) => {
        const total = getPlayerTotalStrokes(entry.player);
        const toPar = getPlayerToPar(entry.player, pars);
        const scoreStr = total > 0 ? `${total} (${toPar === 0 ? "E" : toPar > 0 ? `+${toPar}` : toPar})` : `${entry.player.score} p`;
        return `
          <div class="fg-podium-row ${idx === 0 ? "first" : ""}">
            <span>${medals[idx] ?? "⭐"} ${entry.player.avatar} ${entry.player.name}</span>
            <span style="font-size:14px;opacity:0.9">${L(entry.awardSv, entry.awardEn)}</span>
            <span><span style="color:#facc15">★${entry.player.totalStars}</span> · ${scoreStr}</span>
          </div>
        `;
      })
      .join("");

    this.podiumCard.innerHTML = `
      <h2 class="fg-podium-title">🏆 ${L("18 hål klara!", "18 Holes Complete!")}</h2>
      <p class="fg-podium-sub">${L(this.theme.titleSv, this.theme.titleEn)}</p>
      <div class="fg-podium-list">${rows}</div>
      <div class="fg-podium-actions">
        <button class="fg-next-btn" data-play-again>${L("Spela igen ↻", "Play again ↻")}</button>
        <button class="fg-btn" data-exit-menu style="padding:11px 18px;font-size:15px">${L("Till menyn", "Back to menu")}</button>
      </div>
    `;

    this.podiumCard.querySelector("[data-play-again]")?.addEventListener("click", () => {
      this.podiumBackdrop?.classList.remove("open");
      this.callbacks.onRestart();
    });
    this.podiumCard.querySelector("[data-exit-menu]")?.addEventListener("click", () => {
      this.podiumBackdrop?.classList.remove("open");
      this.callbacks.onExitMenu();
    });
    this.podiumBackdrop.classList.add("open");
  }

  dispose(): void {
    this.setMenuOpen(false);
    this.menuAbort.abort();
    this.unsubLocale();
    if (this.turnTimer !== null) window.clearTimeout(this.turnTimer);
    if (this.calloutTimer !== null) window.clearTimeout(this.calloutTimer);
    if (typeof document !== "undefined" && document.body) {
      document.body.classList.remove("fantasy-active", this.theme.worldClass);
    }
    this.pgaScorecard?.dispose();
    if (this.shotBarTimer) window.clearTimeout(this.shotBarTimer);
    this.root?.remove();
  }
}

