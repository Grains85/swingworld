import { L, onLocaleChange } from "../../i18n/index";
import { GolfScorecardModal } from "../../ui/golfScorecard";
import { computeWindRelativeAngle, type GolfWindState } from "./course/courseWind";
import type { CourseSurface } from "./course/courseTypes";
import type { Season, VisualStyle } from "./course/golfLaunchOptions";
import {
  getActivePlayer,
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
  elevDeltaM?: number;
  lieCarryPct?: number;
  lieSpinPct?: number;
};

export type ShotTelemetryData = {
  carryM: number;
  totalM: number;
  ballSpeedMs: number;
  peakM: number;
  offlineM: number;
  shape?: string;
  toPinM?: number;
  launchDeg?: number;
  backspinRpm?: number;
};

export type FantasyHudCallbacks = {
  onSelectHole: (holeIndex: number) => void;
  onNextHole: () => void;
  onSetPlayerCount: (count: number) => void;
  onNextPlayer: () => void;
  onRestart: () => void;
  onExitMenu: () => void;
  onMulligan?: () => void;
  onRangeMode?: () => void;
  onSetVisualStyle?: (style: VisualStyle) => void;
  onSetSeason?: (season: Season) => void;
};

const STYLE_ID = "fantasy-golf-hud-style";

// Clean minimal GSPro-style SVG icons (16x16 / 18x18 stroke icons)
const ICO_MENU = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="4" y1="6" x2="20" y2="6"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="18" x2="20" y2="18"/></svg>';
const ICO_SCORECARD = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><line x1="3" y1="10" x2="21" y2="10"/><line x1="9" y1="4" x2="9" y2="20"/><line x1="15" y1="4" x2="15" y2="20"/></svg>';
const ICO_MULLIGAN = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14L4 9l5-5"/><path d="M20 20v-7a4 4 0 0 0-4-4H4"/></svg>';
const ICO_PLAY = '<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><polygon points="6,4 20,12 6,20"/></svg>';
const ICO_FLAG = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 22V4"/><path d="M4 4h12l-2 4 2 4H4"/></svg>';
const ICO_USERS = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>';
const ICO_PALETTE = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><circle cx="8.5" cy="10" r="1.1" fill="currentColor"/><circle cx="12" cy="7.5" r="1.1" fill="currentColor"/><circle cx="15.5" cy="10" r="1.1" fill="currentColor"/><circle cx="15" cy="14" r="1.1" fill="currentColor"/></svg>';
const ICO_RESTART = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>';
const ICO_TARGET = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/></svg>';
const ICO_EXIT = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>';
const ICO_CHEV_L = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>';
const ICO_CHEV_R = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>';
const ICO_WIND_ARROW = '<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2L5.5 19.5 12 16l6.5 3.5L12 2z"/></svg>';

const BASE_CSS = [
  "body.fantasy-active [data-hint]{display:none !important;}",
  "body.fantasy-active [data-topbar]{display:none !important;}",
  "body.fantasy-active [data-game-back]{display:none !important;}",
  "body.fantasy-active [data-controls]{opacity:0.12;transition:opacity 0.2s;}",
  "body.fantasy-active [data-controls]:hover{opacity:1;}",
  "body.fantasy-active .gmm-lie-badge,body.fantasy-active .gmm-plays-row,body.fantasy-active .gmm-hint{display:none !important;}",
  "body.fantasy-active .gmm-card{top:var(--fg-minimap-top,82px) !important;right:20px !important;bottom:auto !important;width:236px !important;padding:8px !important;border-radius:12px !important;background:rgba(11,16,26,0.84) !important;border:1px solid rgba(255,255,255,0.14) !important;backdrop-filter:blur(14px) !important;box-shadow:0 12px 32px rgba(0,0,0,0.48) !important;}",
  "body.fantasy-active .gmm-canvas-wrap{height:232px !important;border-radius:8px !important;border:1px solid rgba(255,255,255,0.10) !important;}",

  ".fg-hud{position:fixed;inset:0;pointer-events:none;z-index:16;font-family:'SF Pro Display','Inter','Segoe UI',system-ui,-apple-system,sans-serif;color:#f8fafc;user-select:none;font-variant-numeric:tabular-nums;}",

  // ── TOP-LEFT: GSPro Menu Button + Hole / Distance / Elevation / Plays Like / Wind Card ──
  ".fg-top-left{position:fixed;top:18px;left:20px;display:flex;flex-direction:column;align-items:flex-start;gap:8px;pointer-events:auto;z-index:22;}",
  ".fg-tl-row{display:flex;align-items:flex-start;gap:8px;}",
  ".fg-menu-btn{appearance:none;width:44px;height:44px;border-radius:10px;border:1px solid rgba(255,255,255,0.16);background:rgba(11,16,26,0.84);backdrop-filter:blur(14px);box-shadow:0 8px 24px rgba(0,0,0,0.44);color:#e2e8f0;cursor:pointer;display:flex;align-items:center;justify-content:center;transition:background 0.14s,border-color 0.14s,color 0.14s;flex-shrink:0;}",
  ".fg-menu-btn:hover,.fg-menu-btn.active{background:rgba(22,32,48,0.96);border-color:rgba(74,222,128,0.6);color:#ffffff;}",

  ".fg-gs-hole{display:flex;flex-direction:column;gap:4px;min-width:236px;padding:9px 14px 10px;border-radius:12px;background:rgba(11,16,26,0.84);border:1px solid rgba(255,255,255,0.14);backdrop-filter:blur(14px);box-shadow:0 10px 28px rgba(0,0,0,0.45);white-space:nowrap;}",
  ".fg-gs-row1{display:flex;align-items:center;justify-content:space-between;gap:12px;}",
  ".fg-gs-holelbl{font-size:11px;font-weight:800;letter-spacing:0.1em;text-transform:uppercase;color:#94a3b8;}",
  ".fg-gs-parbadge{font-size:11px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:#cbd5e1;padding:1px 7px;border-radius:5px;background:rgba(255,255,255,0.07);}",
  ".fg-gs-row2{display:flex;align-items:baseline;gap:10px;margin-top:1px;}",
  ".fg-gs-dist{font-size:30px;font-weight:900;color:#ffffff;line-height:1;letter-spacing:-0.02em;}",
  ".fg-gs-dist-u{font-size:14px;font-weight:700;color:#94a3b8;margin-left:2px;}",
  ".fg-gs-elev{display:inline-flex;align-items:center;gap:3px;font-size:12px;font-weight:800;padding:2px 7px;border-radius:6px;background:rgba(255,255,255,0.06);color:#94a3b8;line-height:1.2;}",
  ".fg-gs-elev.up{color:#fb923c;background:rgba(251,146,60,0.14);}",
  ".fg-gs-elev.down{color:#4ade80;background:rgba(74,222,128,0.14);}",
  ".fg-gs-row3{display:flex;align-items:center;justify-content:space-between;gap:14px;padding-top:5px;margin-top:2px;border-top:1px solid rgba(255,255,255,0.08);}",
  ".fg-gs-pl{font-size:12px;font-weight:800;color:#38bdf8;letter-spacing:0.02em;}",
  ".fg-gs-pl span{color:#94a3b8;font-weight:700;margin-right:4px;font-size:10.5px;text-transform:uppercase;letter-spacing:0.06em;}",
  ".fg-wind-pill{display:flex;align-items:center;gap:7px;}",
  ".fg-wind-compass{width:24px;height:24px;border-radius:50%;border:1.5px solid rgba(56,189,248,0.45);background:rgba(56,189,248,0.10);color:#38bdf8;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;}",
  ".fg-wind-arrow{display:inline-flex;align-items:center;justify-content:center;transition:transform 0.3s ease;}",
  ".fg-wind-spd{font-size:12px;font-weight:800;color:#e2e8f0;}",

  // ── GSPro Pause / Options Drawer (☰ panel) ──
  ".fg-menu-panel{display:none;flex-direction:column;align-items:stretch;gap:6px;padding:12px;border-radius:12px;background:rgba(11,16,26,0.96);border:1px solid rgba(255,255,255,0.16);backdrop-filter:blur(18px);box-shadow:0 20px 54px rgba(0,0,0,0.68);width:304px;max-width:92vw;}",
  ".fg-menu-panel.open{display:flex;}",
  ".fg-menu-header{padding:2px 4px 8px;border-bottom:1px solid rgba(255,255,255,0.10);margin-bottom:2px;}",
  ".fg-menu-course{font-size:15px;font-weight:800;color:#ffffff;letter-spacing:-0.01em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}",
  ".fg-menu-sub{font-size:11.5px;font-weight:600;color:#94a3b8;margin-top:2px;}",
  ".fg-menu-item{appearance:none;width:100%;display:flex;align-items:center;gap:10px;padding:9px 11px;border-radius:8px;border:1px solid transparent;background:rgba(255,255,255,0.03);color:#e2e8f0;font-size:13.5px;font-weight:700;cursor:pointer;text-align:left;transition:background 0.12s,border-color 0.12s,color 0.12s;}",
  ".fg-menu-item:hover{background:rgba(255,255,255,0.10);color:#ffffff;}",
  ".fg-menu-item.primary{background:rgba(34,197,94,0.16);border-color:rgba(74,222,128,0.38);color:#bbf7d0;}",
  ".fg-menu-item.primary:hover{background:rgba(34,197,94,0.26);color:#ffffff;}",
  ".fg-menu-item.warn{background:rgba(245,158,11,0.12);border-color:rgba(251,191,36,0.32);color:#fde68a;}",
  ".fg-menu-item.warn:hover{background:rgba(245,158,11,0.22);color:#ffffff;}",
  ".fg-menu-item.danger{color:#fca5a5;}",
  ".fg-menu-item.danger:hover{background:rgba(239,68,68,0.16);border-color:rgba(248,113,113,0.32);color:#fecaca;}",
  ".fg-menu-ico{display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;opacity:0.88;flex-shrink:0;}",
  ".fg-menu-div{height:1px;background:rgba(255,255,255,0.09);margin:3px 0;}",
  ".fg-menu-sec{display:flex;flex-direction:column;gap:5px;padding:3px 2px;}",
  ".fg-menu-seclbl{display:flex;align-items:center;gap:6px;font-size:10.5px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:#64748b;padding:0 2px;}",
  ".fg-seg-row{display:flex;gap:5px;align-items:center;}",
  ".fg-btn{appearance:none;border:1px solid rgba(255,255,255,0.10);background:rgba(255,255,255,0.05);color:#cbd5e1;font-weight:700;font-size:12.5px;padding:6px 10px;border-radius:7px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:5px;transition:background 0.12s,border-color 0.12s,color 0.12s;flex:1;}",
  ".fg-btn:hover{background:rgba(255,255,255,0.13);color:#ffffff;}",
  ".fg-btn.active{background:rgba(34,197,94,0.22);border-color:rgba(74,222,128,0.58);color:#ffffff;}",
  ".fg-btn.icon-sq{flex:0 0 34px;padding:6px 0;}",

  // ── 18-Hole Picker Panel (opens cleanly beside the menu drawer) ──
  ".fg-hole-panel{position:fixed;top:70px;left:336px;display:none;flex-direction:column;gap:10px;padding:14px;border-radius:12px;background:rgba(11,16,26,0.96);border:1px solid rgba(255,255,255,0.16);backdrop-filter:blur(16px);box-shadow:0 20px 50px rgba(0,0,0,0.68);pointer-events:auto;z-index:25;width:min(490px,calc(100vw - 360px));}",
  ".fg-hole-panel.open{display:flex;}",
  ".fg-hole-tabs{display:flex;gap:6px;}",
  ".fg-hole-grid{display:grid;grid-template-columns:repeat(3,minmax(120px,1fr));gap:7px;}",
  ".fg-hole-card{appearance:none;border:1px solid rgba(255,255,255,0.11);background:rgba(255,255,255,0.04);color:#f8fafc;border-radius:8px;padding:8px 10px;text-align:left;cursor:pointer;display:flex;flex-direction:column;gap:2px;transition:background 0.12s,border-color 0.12s;}",
  ".fg-hole-card:hover{background:rgba(255,255,255,0.12);}",
  ".fg-hole-card.current{border-color:#4ade80;background:rgba(34,197,94,0.18);}",

  // ── TOP-RIGHT: GSPro Player Strip + Scorecard Button ──
  ".fg-top-right{position:fixed;top:18px;right:20px;width:236px;display:flex;flex-direction:column;gap:5px;pointer-events:auto;z-index:21;}",
  ".fg-player-row{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 10px 7px 0;border-radius:10px;background:rgba(11,16,26,0.84);border:1px solid rgba(255,255,255,0.14);backdrop-filter:blur(14px);box-shadow:0 8px 22px rgba(0,0,0,0.4);overflow:hidden;position:relative;}",
  ".fg-player-row.active{border-color:rgba(255,255,255,0.26);background:rgba(15,23,38,0.92);}",
  ".fg-player-row:not(.active){opacity:0.72;padding:5px 10px 5px 0;}",
  ".fg-p-bar{width:4px;align-self:stretch;border-radius:0 3px 3px 0;flex-shrink:0;}",
  ".fg-p-info{display:flex;flex-direction:column;min-width:0;flex:1;padding-left:6px;}",
  ".fg-p-name{font-size:13.5px;font-weight:800;color:#ffffff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;line-height:1.2;}",
  ".fg-p-stroke{font-size:10.5px;font-weight:700;color:#94a3b8;letter-spacing:0.04em;text-transform:uppercase;margin-top:1px;}",
  ".fg-p-right{display:flex;align-items:center;gap:8px;flex-shrink:0;}",
  ".fg-p-topar{font-size:18px;font-weight:900;min-width:26px;text-align:right;letter-spacing:-0.01em;}",
  ".fg-sc-icon-btn{appearance:none;width:30px;height:30px;border-radius:7px;border:1px solid rgba(255,255,255,0.14);background:rgba(255,255,255,0.09);color:#f1f5f9;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;transition:background 0.12s,color 0.12s,border-color 0.12s;flex-shrink:0;}",
  ".fg-sc-icon-btn:hover{background:rgba(255,255,255,0.16);color:#ffffff;border-color:rgba(255,255,255,0.3);}",

  // ── BOTTOM-LEFT: GSPro Lie & Conditions Tile + Quick Mulligan ──
  ".fg-bottom-left{position:fixed;left:20px;bottom:18px;display:flex;align-items:stretch;gap:8px;pointer-events:auto;z-index:20;}",
  ".fg-telemetry{display:flex;flex-direction:column;justify-content:center;gap:2px;min-width:138px;padding:7px 13px 8px 12px;border-radius:10px;background:rgba(11,16,26,0.84);border:1px solid rgba(255,255,255,0.14);border-left:4px solid #22c55e;backdrop-filter:blur(14px);box-shadow:0 8px 24px rgba(0,0,0,0.44);}",
  ".fg-telemetry[data-lie='rough']{border-left-color:#eab308;}",
  ".fg-telemetry[data-lie='bunker']{border-left-color:#f59e0b;}",
  ".fg-telemetry[data-lie='water']{border-left-color:#38bdf8;}",
  ".fg-telemetry[data-lie='cliff']{border-left-color:#f87171;}",
  ".fg-lie-top{display:flex;align-items:center;gap:6px;}",
  ".fg-lie-dot{width:7px;height:7px;border-radius:50%;background:#22c55e;flex-shrink:0;}",
  ".fg-telemetry[data-lie='rough'] .fg-lie-dot{background:#eab308;}",
  ".fg-telemetry[data-lie='bunker'] .fg-lie-dot{background:#f59e0b;}",
  ".fg-telemetry[data-lie='water'] .fg-lie-dot{background:#38bdf8;}",
  ".fg-telemetry[data-lie='cliff'] .fg-lie-dot{background:#f87171;}",
  ".fg-lie-badge{font-size:12px;font-weight:900;letter-spacing:0.08em;text-transform:uppercase;color:#f8fafc;}",
  ".fg-lie-metrics{display:flex;align-items:center;gap:10px;font-size:11px;font-weight:800;color:#94a3b8;margin-top:1px;}",
  ".fg-lie-metrics b{color:#e2e8f0;font-weight:900;}",
  ".fg-lie-metrics b.pen{color:#fbbf24;}",
  ".fg-mulligan-btn{appearance:none;display:none;align-items:center;gap:6px;padding:0 13px;border-radius:10px;border:1px solid rgba(251,146,60,0.52);background:rgba(11,16,26,0.84);backdrop-filter:blur(14px);box-shadow:0 8px 24px rgba(0,0,0,0.44);color:#fed7aa;font-size:12px;font-weight:800;letter-spacing:0.03em;cursor:pointer;transition:background 0.14s,border-color 0.14s,color 0.14s;}",
  ".fg-mulligan-btn:hover{background:rgba(251,146,60,0.22);border-color:rgba(251,146,60,0.82);color:#ffffff;}",
  ".fg-mulligan-btn.visible{display:inline-flex;}",

  // ── BOTTOM-CENTER: Signature GSPro Horizontal Shot Data Tiles ──
  ".fg-shot-bar{position:fixed;left:50%;bottom:18px;transform:translateX(-50%);display:flex;align-items:stretch;gap:5px;pointer-events:none;z-index:20;opacity:0.86;transition:opacity 0.2s;}",
  ".fg-shot-bar.show{opacity:1;}",
  ".fg-shot-item{display:flex;flex-direction:column;align-items:center;justify-content:center;min-width:82px;padding:7px 10px 8px;border-radius:9px;background:rgba(11,16,26,0.84);border:1px solid rgba(255,255,255,0.13);backdrop-filter:blur(14px);box-shadow:0 8px 22px rgba(0,0,0,0.42);}",
  ".fg-shot-item.accent{border-color:rgba(74,222,128,0.42);background:rgba(12,24,22,0.88);}",
  ".fg-shot-lbl{font-size:9.5px;font-weight:800;letter-spacing:0.09em;text-transform:uppercase;color:#94a3b8;line-height:1.1;margin-bottom:3px;white-space:nowrap;}",
  ".fg-shot-val{font-size:18px;font-weight:900;color:#f8fafc;line-height:1.05;white-space:nowrap;}",
  ".fg-shot-val.empty{color:#475569;font-weight:700;}",
  ".fg-shot-unit{font-size:10.5px;font-weight:700;color:#94a3b8;margin-left:2px;}",
  ".fg-shot-item.accent .fg-shot-val:not(.empty){color:#4ade80;}",

  // ── BOTTOM-RIGHT: Compact Next Hole button ──
  ".fg-bottom{position:fixed;right:20px;bottom:64px;display:flex;align-items:center;pointer-events:auto;z-index:20;}",
  ".fg-hole-info{display:none;}",
  ".fg-next-btn{appearance:none;border:1px solid rgba(255,255,255,0.16);border-radius:10px;padding:10px 15px;font-size:12.5px;font-weight:800;letter-spacing:0.02em;cursor:pointer;background:rgba(11,16,26,0.84);backdrop-filter:blur(14px);color:#e2e8f0;box-shadow:0 8px 22px rgba(0,0,0,0.42);transition:background 0.14s,border-color 0.14s,color 0.14s;white-space:nowrap;}",
  ".fg-next-btn:hover{background:rgba(34,197,94,0.22);border-color:rgba(74,222,128,0.55);color:#ffffff;}",

  // ── Center Turn Banner & Callout ──
  ".fg-turn-banner{position:fixed;top:82px;left:50%;transform:translateX(-50%) scale(0.94);opacity:0;padding:10px 26px;border-radius:12px;background:rgba(11,16,26,0.92);border:1.5px solid rgba(74,222,128,0.6);box-shadow:0 14px 36px rgba(0,0,0,0.55);font-size:20px;font-weight:900;letter-spacing:0.02em;color:#ffffff;transition:opacity 0.22s,transform 0.22s;pointer-events:none;white-space:nowrap;}",
  ".fg-turn-banner.show{opacity:1;transform:translateX(-50%) scale(1);}",
  ".fg-callout{position:fixed;top:140px;left:50%;transform:translateX(-50%) translateY(8px);opacity:0;padding:10px 22px;border-radius:12px;background:rgba(11,16,26,0.92);border:1.5px solid rgba(250,204,21,0.55);box-shadow:0 14px 36px rgba(0,0,0,0.5);font-size:20px;font-weight:900;color:#fef08a;transition:opacity 0.22s,transform 0.22s;pointer-events:none;white-space:nowrap;}",
  ".fg-callout.show{opacity:1;transform:translateX(-50%) translateY(0);}",

  // ── Podium & Scorecard Backdrops ──
  ".fg-podium-backdrop,.fg-scorecard-backdrop{position:fixed;inset:0;display:none;align-items:center;justify-content:center;background:rgba(6,10,20,0.80);backdrop-filter:blur(10px);pointer-events:auto;z-index:30;}",
  ".fg-podium-backdrop.open,.fg-scorecard-backdrop.open{display:flex;}",
  ".fg-podium-card,.fg-scorecard-card{width:min(860px,94vw);padding:24px 28px;border-radius:18px;background:linear-gradient(160deg,rgba(15,23,42,0.97),rgba(24,35,54,0.96));border:1.5px solid rgba(74,222,128,0.45);box-shadow:0 28px 70px rgba(0,0,0,0.7);text-align:center;}",
  ".fg-podium-title{font-size:28px;font-weight:900;margin:0 0 6px;color:#fef08a;}",
  ".fg-podium-sub{font-size:15px;color:rgba(241,245,249,0.85);margin:0 0 18px;}",
  ".fg-podium-list{display:flex;flex-direction:column;gap:10px;margin-bottom:20px;}",
  ".fg-podium-row{display:flex;align-items:center;justify-content:space-between;padding:12px 16px;border-radius:12px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.12);font-size:16px;font-weight:800;}",
  ".fg-podium-row.first{background:rgba(250,204,21,0.14);border-color:#facc15;}",
  ".fg-podium-actions{display:flex;justify-content:center;gap:12px;}",

  // ── Responsive safeguard for narrower viewports ──
  "@media (max-width:1360px){.fg-shot-item{min-width:66px;padding:6px 7px;}.fg-shot-val{font-size:15px;}.fg-shot-lbl{font-size:8.5px;}}",
  "@media (max-width:1100px){.fg-shot-bar{gap:3px;}.fg-shot-item{min-width:54px;padding:5px 5px;}.fg-hole-panel{left:20px;top:380px;width:min(490px,92vw);}}",
].join("\n");

function lieLabel(lie: CourseSurface): string {
  switch (lie) {
    case "tee": return "TEE";
    case "fairway": return "FAIRWAY";
    case "fringe": return L("FOREGREEN", "FRINGE");
    case "green": return "GREEN";
    case "bunker": return "BUNKER";
    case "water": return L("VATTEN", "WATER");
    case "cliff": return L("KLIPPA", "CLIFF");
    default: return L("RUFF", "ROUGH");
  }
}

function defaultSpinPct(lie: CourseSurface): number {
  switch (lie) {
    case "tee":
    case "fairway":
    case "green":
      return 100;
    case "fringe":
      return 95;
    case "bunker":
      return 65;
    default:
      return 80;
  }
}

function ensureStyle(): void {
  if (typeof document === "undefined") return;
  const existing = document.getElementById(STYLE_ID);
  if (existing) {
    existing.textContent = BASE_CSS;
    return;
  }
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = BASE_CSS;
  document.head.appendChild(style);
}

export class FantasyHud {
  private root: HTMLDivElement | null = null;
  private holeLabelBtn: HTMLButtonElement | null = null;
  private holePanel: HTMLDivElement | null = null;
  private holeGrid: HTMLDivElement | null = null;
  private frontTabBtn: HTMLButtonElement | null = null;
  private backTabBtn: HTMLButtonElement | null = null;
  private playerBtns: HTMLButtonElement[] = [];
  private nextPlayerBtn: HTMLButtonElement | null = null;
  private scoreboard: HTMLDivElement | null = null;
  private turnBanner: HTMLDivElement | null = null;
  private calloutEl: HTMLDivElement | null = null;
  private telemetryEl: HTMLDivElement | null = null;
  private mulliganTileBtn: HTMLButtonElement | null = null;
  private menuMulliganBtn: HTMLButtonElement | null = null;
  private resumeBtn: HTMLButtonElement | null = null;
  private restartBtn: HTMLButtonElement | null = null;
  private backBtn: HTMLButtonElement | null = null;
  private menuCourseEl: HTMLDivElement | null = null;
  private menuSubEl: HTMLDivElement | null = null;
  private holeSecLbl: HTMLDivElement | null = null;
  private playerSecLbl: HTMLDivElement | null = null;
  private styleSecLbl: HTMLDivElement | null = null;
  private gsHoleEl: HTMLDivElement | null = null;
  private gsMainEl: HTMLDivElement | null = null;
  private gsPlaysLikeEl: HTMLSpanElement | null = null;
  private windPillEl: HTMLDivElement | null = null;
  private shotBarEl: HTMLDivElement | null = null;
  private holeNameEl: HTMLDivElement | null = null;
  private holeTipEl: HTMLDivElement | null = null;
  private nextHoleBtn: HTMLButtonElement | null = null;
  private rangeModeBtn: HTMLButtonElement | null = null;
  private scorecardBtn: HTMLButtonElement | null = null;
  private pgaScorecard: GolfScorecardModal | null = null;
  private cartoonBtn: HTMLButtonElement | null = null;
  private realisticBtn: HTMLButtonElement | null = null;
  private summerBtn: HTMLButtonElement | null = null;
  private autumnBtn: HTMLButtonElement | null = null;
  private blockBtn: HTMLButtonElement | null = null;
  private visualStyle: VisualStyle = "realistic";
  private season: Season = "summer";
  private podiumBackdrop: HTMLDivElement | null = null;
  private podiumCard: HTMLDivElement | null = null;

  private theme: FantasyWorldTheme;
  private holes: FantasyHoleMeta[];
  private callbacks: FantasyHudCallbacks;
  private lastSession: FantasySession | null = null;
  private lastTelemetry: CourseTelemetry | null = null;
  private lastShot: ShotTelemetryData | null = null;
  private lastWind: { wind: GolfWindState; aimHeading: number } | null = null;
  private pickerPage = 0;
  private turnTimer: number | null = null;
  private calloutTimer: number | null = null;
  private unsubLocale: () => void = () => {};
  private menuAbort = new AbortController();
  private setMenuOpen: (open: boolean) => void = () => {};

  constructor(
    theme: FantasyWorldTheme,
    holes: FantasyHoleMeta[],
    callbacks: FantasyHudCallbacks,
  ) {
    this.theme = theme;
    this.holes = holes;
    this.callbacks = callbacks;
    this.mount();
    this.unsubLocale = onLocaleChange(() => {
      if (this.lastSession) this.sync(this.lastSession);
      if (this.lastTelemetry) this.setCourseTelemetry(this.lastTelemetry);
      if (this.lastWind) this.setWind(this.lastWind.wind, this.lastWind.aimHeading);
      this.renderShotTiles(this.lastShot);
      this.syncMenuLabels();
    });
  }

  private mount(): void {
    if (typeof document === "undefined") return;
    ensureStyle();

    document.body.classList.add("fantasy-active", this.theme.worldClass);

    const root = document.createElement("div");
    root.className = "fg-hud";
    root.style.setProperty("--fg-accent", this.theme.accent);
    root.style.setProperty("--fg-accent-soft", this.theme.accentSoft);
    this.root = root;

    // ── TOP-LEFT: Menu Button + GSPro Hole Card + Pause Drawer ──
    const topLeft = document.createElement("div");
    topLeft.className = "fg-top-left";

    const menuBtn = document.createElement("button");
    menuBtn.type = "button";
    menuBtn.className = "fg-menu-btn";
    menuBtn.dataset.fgMenu = "1";
    menuBtn.innerHTML = ICO_MENU;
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

    menuBtn.onclick = (e) => {
      e.stopPropagation();
      setMenuOpen(!menuPanel.classList.contains("open"));
    };
    for (const ev of ["pointerdown", "mousedown", "click", "touchstart"]) {
      topLeft.addEventListener(ev, (e) => e.stopPropagation());
    }

    const sig = this.menuAbort.signal;
    document.addEventListener(
      "pointerdown",
      (e) => {
        const t = e.target as Node | null;
        if (!menuPanel.classList.contains("open") || !t) return;
        if (topLeft.contains(t) || this.holePanel?.contains(t)) return;
        setMenuOpen(false);
      },
      { signal: sig, capture: true },
    );
    document.addEventListener(
      "keydown",
      (e) => {
        if (e.key === "Escape" && menuPanel.classList.contains("open")) {
          setMenuOpen(false);
          e.stopPropagation();
        }
      },
      { signal: sig, capture: true },
    );

    const tlRow = document.createElement("div");
    tlRow.className = "fg-tl-row";

    // GSPro 3-row Hole Header Card
    const gsHole = document.createElement("div");
    gsHole.className = "fg-gs-hole";
    gsHole.dataset.fgHolePill = "1";
    gsHole.style.display = "none";

    const gsMain = document.createElement("div");
    gsMain.dataset.gsMain = "1";

    const gsRow3 = document.createElement("div");
    gsRow3.className = "fg-gs-row3";
    const gsPlaysLike = document.createElement("span");
    gsPlaysLike.className = "fg-gs-pl";
    const windPill = document.createElement("div");
    windPill.className = "fg-wind-pill";
    windPill.style.display = "none";

    gsRow3.append(gsPlaysLike, windPill);
    gsHole.append(gsMain, gsRow3);

    this.gsHoleEl = gsHole;
    this.gsMainEl = gsMain;
    this.gsPlaysLikeEl = gsPlaysLike;
    this.windPillEl = windPill;

    tlRow.append(menuBtn, gsHole);
    topLeft.append(tlRow, menuPanel);

    // ── GSPro Pause Menu Drawer Contents ──
    const menuHeader = document.createElement("div");
    menuHeader.className = "fg-menu-header";
    const menuCourse = document.createElement("div");
    menuCourse.className = "fg-menu-course";
    menuCourse.dataset.title = "";
    menuCourse.textContent = L(this.theme.titleSv, this.theme.titleEn);
    const menuSub = document.createElement("div");
    menuSub.className = "fg-menu-sub";
    menuHeader.append(menuCourse, menuSub);
    this.menuCourseEl = menuCourse;
    this.menuSubEl = menuSub;
    menuPanel.appendChild(menuHeader);

    const makeMenuBtn = (ico: string, label: string, cls = "", onClick?: () => void): HTMLButtonElement => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "fg-menu-item" + (cls ? " " + cls : "");
      b.innerHTML = '<span class="fg-menu-ico">' + ico + "</span><span data-lbl>" + label + "</span>";
      if (onClick) b.onclick = onClick;
      return b;
    };

    const resumeBtn = makeMenuBtn(ICO_PLAY, L("Fortsätt", "Resume"), "primary", () => setMenuOpen(false));
    this.resumeBtn = resumeBtn;
    menuPanel.appendChild(resumeBtn);

    const scorecardBtn = makeMenuBtn(ICO_SCORECARD, L("Scorekort", "Scorecard"), "", () => {
      setMenuOpen(false);
      this.toggleScorecard();
    });
    this.scorecardBtn = scorecardBtn;
    menuPanel.appendChild(scorecardBtn);

    const menuMulliganBtn = makeMenuBtn(ICO_MULLIGAN, L("Mulligan (Slå om)", "Mulligan"), "warn", () => {
      setMenuOpen(false);
      this.callbacks.onMulligan?.();
    });
    menuMulliganBtn.style.display = "none";
    this.menuMulliganBtn = menuMulliganBtn;
    menuPanel.appendChild(menuMulliganBtn);

    const div1 = document.createElement("div");
    div1.className = "fg-menu-div";
    menuPanel.appendChild(div1);

    // Hole Select section
    const holeSec = document.createElement("div");
    holeSec.className = "fg-menu-sec";
    const holeSecLbl = document.createElement("div");
    holeSecLbl.className = "fg-menu-seclbl";
    holeSecLbl.innerHTML = ICO_FLAG + "<span>" + L("Byt hål", "Hole Select") + "</span>";
    this.holeSecLbl = holeSecLbl;

    const holeRow = document.createElement("div");
    holeRow.className = "fg-seg-row";
    const prevBtn = document.createElement("button");
    prevBtn.type = "button";
    prevBtn.className = "fg-btn icon-sq";
    prevBtn.innerHTML = ICO_CHEV_L;
    prevBtn.title = L("Föregående hål", "Previous hole");
    prevBtn.onclick = () => {
      if (this.lastSession) {
        const prev = (this.lastSession.currentHole + this.holes.length - 1) % this.holes.length;
        this.callbacks.onSelectHole(prev);
      }
    };
    const holeLabelBtn = document.createElement("button");
    holeLabelBtn.type = "button";
    holeLabelBtn.className = "fg-btn active";
    holeLabelBtn.onclick = () => {
      if (this.lastSession) this.pickerPage = this.lastSession.currentHole >= 9 ? 1 : 0;
      this.holePanel?.classList.toggle("open");
      if (this.lastSession) this.renderHoleGrid(this.lastSession);
    };
    this.holeLabelBtn = holeLabelBtn;
    const nextBtn = document.createElement("button");
    nextBtn.type = "button";
    nextBtn.className = "fg-btn icon-sq";
    nextBtn.innerHTML = ICO_CHEV_R;
    nextBtn.title = L("Nästa hål", "Next hole");
    nextBtn.onclick = () => {
      if (this.lastSession) {
        const next = (this.lastSession.currentHole + 1) % this.holes.length;
        this.callbacks.onSelectHole(next);
      }
    };
    holeRow.append(prevBtn, holeLabelBtn, nextBtn);
    holeSec.append(holeSecLbl, holeRow);
    menuPanel.appendChild(holeSec);

    // Players section
    const playerSec = document.createElement("div");
    playerSec.className = "fg-menu-sec";
    const playerSecLbl = document.createElement("div");
    playerSecLbl.className = "fg-menu-seclbl";
    playerSecLbl.innerHTML = ICO_USERS + "<span>" + L("Spelare", "Players") + "</span>";
    this.playerSecLbl = playerSecLbl;

    const playerRow = document.createElement("div");
    playerRow.className = "fg-seg-row";
    for (let n = 1; n <= 4; n++) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "fg-btn";
      btn.textContent = `${n}P`;
      btn.onclick = () => this.callbacks.onSetPlayerCount(n);
      this.playerBtns.push(btn);
      playerRow.appendChild(btn);
    }
    const nextPlayerBtn = document.createElement("button");
    nextPlayerBtn.type = "button";
    nextPlayerBtn.className = "fg-btn";
    nextPlayerBtn.style.display = "none";
    nextPlayerBtn.style.marginTop = "4px";
    nextPlayerBtn.onclick = () => this.callbacks.onNextPlayer();
    this.nextPlayerBtn = nextPlayerBtn;
    playerSec.append(playerSecLbl, playerRow, nextPlayerBtn);
    menuPanel.appendChild(playerSec);

    // Course Style section (Sommar / Höst / Tecknat / Block)
    if (this.callbacks.onSetVisualStyle) {
      const styleSec = document.createElement("div");
      styleSec.className = "fg-menu-sec";
      const styleSecLbl = document.createElement("div");
      styleSecLbl.className = "fg-menu-seclbl";
      styleSecLbl.innerHTML = ICO_PALETTE + "<span>" + L("Grafikstil", "Course Style") + "</span>";
      this.styleSecLbl = styleSecLbl;

      const styleRow = document.createElement("div");
      styleRow.className = "fg-seg-row";

      const summerBtn = document.createElement("button");
      summerBtn.type = "button";
      summerBtn.className = "fg-btn";
      summerBtn.dataset.season = "summer";
      summerBtn.dataset.courseLook = "summer";
      summerBtn.textContent = L("Sommar", "Summer");
      summerBtn.onclick = () => {
        this.callbacks.onSetSeason?.("summer");
        this.callbacks.onSetVisualStyle?.("realistic");
      };

      const autumnBtn = document.createElement("button");
      autumnBtn.type = "button";
      autumnBtn.className = "fg-btn";
      autumnBtn.dataset.season = "autumn";
      autumnBtn.dataset.courseLook = "autumn";
      autumnBtn.textContent = L("Höst", "Autumn");
      autumnBtn.onclick = () => {
        this.callbacks.onSetSeason?.("autumn");
        this.callbacks.onSetVisualStyle?.("realistic");
      };

      const cartoonBtn = document.createElement("button");
      cartoonBtn.type = "button";
      cartoonBtn.className = "fg-btn";
      cartoonBtn.dataset.visualStyle = "cartoon";
      cartoonBtn.dataset.courseLook = "cartoon";
      cartoonBtn.textContent = L("Tecknat", "Cartoon");
      cartoonBtn.onclick = () => this.callbacks.onSetVisualStyle?.("cartoon");

      const blockBtn = document.createElement("button");
      blockBtn.type = "button";
      blockBtn.className = "fg-btn";
      blockBtn.dataset.visualStyle = "block";
      blockBtn.dataset.courseLook = "block";
      blockBtn.textContent = "Block";
      blockBtn.onclick = () => this.callbacks.onSetVisualStyle?.("block");

      this.summerBtn = summerBtn;
      this.autumnBtn = autumnBtn;
      this.cartoonBtn = cartoonBtn;
      this.blockBtn = blockBtn;
      this.realisticBtn = null;
      styleRow.append(summerBtn, autumnBtn, cartoonBtn, blockBtn);
      styleSec.append(styleSecLbl, styleRow);
      menuPanel.appendChild(styleSec);
    }

    const div2 = document.createElement("div");
    div2.className = "fg-menu-div";
    menuPanel.appendChild(div2);

    const restartBtn = makeMenuBtn(ICO_RESTART, L("Börja om runda", "Restart Round"), "", () => {
      setMenuOpen(false);
      this.callbacks.onRestart();
    });
    this.restartBtn = restartBtn;
    menuPanel.appendChild(restartBtn);

    if (this.callbacks.onRangeMode) {
      const rangeBtn = makeMenuBtn(ICO_TARGET, L("Range-läge", "Driving Range"), "", () => {
        setMenuOpen(false);
        this.callbacks.onRangeMode?.();
      });
      rangeBtn.dataset.rangeMode = "1";
      this.rangeModeBtn = rangeBtn;
      menuPanel.appendChild(rangeBtn);
    }

    const backBtn = makeMenuBtn(ICO_EXIT, L("Avsluta till meny", "Exit to Menu"), "danger", () => {
      setMenuOpen(false);
      this.callbacks.onExitMenu();
    });
    backBtn.dataset.fgBack = "1";
    this.backBtn = backBtn;
    menuPanel.appendChild(backBtn);

    root.appendChild(topLeft);

    // ── 18-hole Front 9 / Back 9 Picker Panel ──
    const holePanel = document.createElement("div");
    holePanel.className = "fg-hole-panel";
    for (const ev of ["pointerdown", "mousedown", "click", "touchstart"]) {
      holePanel.addEventListener(ev, (e) => e.stopPropagation());
    }
    const tabs = document.createElement("div");
    tabs.className = "fg-hole-tabs";
    const frontTabBtn = document.createElement("button");
    frontTabBtn.type = "button";
    frontTabBtn.className = "fg-btn active";
    frontTabBtn.onclick = () => {
      this.pickerPage = 0;
      if (this.lastSession) this.renderHoleGrid(this.lastSession);
    };
    const backTabBtn = document.createElement("button");
    backTabBtn.type = "button";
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

    // ── TOP-RIGHT: GSPro Player Strip ──
    const scoreboard = document.createElement("div");
    scoreboard.className = "fg-top-right";
    for (const ev of ["pointerdown", "mousedown", "click", "touchstart"]) {
      scoreboard.addEventListener(ev, (e) => e.stopPropagation());
    }
    this.scoreboard = scoreboard;
    root.appendChild(scoreboard);

    // ── BOTTOM-LEFT: GSPro Lie & Conditions Tile + Quick Mulligan ──
    const bottomLeft = document.createElement("div");
    bottomLeft.className = "fg-bottom-left";
    for (const ev of ["pointerdown", "mousedown", "click", "touchstart"]) {
      bottomLeft.addEventListener(ev, (e) => e.stopPropagation());
    }
    const telemetryEl = document.createElement("div");
    telemetryEl.className = "fg-telemetry";
    telemetryEl.dataset.fgLieTile = "1";
    telemetryEl.style.display = "none";
    this.telemetryEl = telemetryEl;

    const mulliganTileBtn = document.createElement("button");
    mulliganTileBtn.type = "button";
    mulliganTileBtn.className = "fg-mulligan-btn";
    mulliganTileBtn.dataset.mulligan = "1";
    mulliganTileBtn.innerHTML = ICO_MULLIGAN + "<span>" + L("Mulligan", "Mulligan") + "</span>";
    mulliganTileBtn.title = L("Slå om senaste slaget", "Replay last shot");
    mulliganTileBtn.onclick = () => this.callbacks.onMulligan?.();
    this.mulliganTileBtn = mulliganTileBtn;

    bottomLeft.append(telemetryEl, mulliganTileBtn);
    root.appendChild(bottomLeft);

    // ── BOTTOM-CENTER: GSPro 8-Tile Shot Data Strip ──
    const shotBar = document.createElement("div");
    shotBar.className = "fg-shot-bar";
    shotBar.dataset.fgShotTiles = "1";
    this.shotBarEl = shotBar;
    this.renderShotTiles(null);
    root.appendChild(shotBar);

    this.pgaScorecard = new GolfScorecardModal();

    // ── Center Turn Banner & Callout ──
    const turnBanner = document.createElement("div");
    turnBanner.className = "fg-turn-banner";
    this.turnBanner = turnBanner;
    root.appendChild(turnBanner);

    const calloutEl = document.createElement("div");
    calloutEl.className = "fg-callout";
    this.calloutEl = calloutEl;
    root.appendChild(calloutEl);

    // ── BOTTOM-RIGHT: Compact Next Hole button ──
    const bottom = document.createElement("div");
    bottom.className = "fg-bottom";
    for (const ev of ["pointerdown", "mousedown", "click", "touchstart"]) {
      bottom.addEventListener(ev, (e) => e.stopPropagation());
    }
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
    nextHoleBtn.type = "button";
    nextHoleBtn.className = "fg-next-btn";
    nextHoleBtn.onclick = () => this.callbacks.onNextHole();
    this.nextHoleBtn = nextHoleBtn;
    bottom.append(info, nextHoleBtn);
    root.appendChild(bottom);

    // ── End-of-round Podium Modal ──
    const podiumBackdrop = document.createElement("div");
    podiumBackdrop.className = "fg-podium-backdrop";
    const podiumCard = document.createElement("div");
    podiumCard.className = "fg-podium-card";
    podiumBackdrop.appendChild(podiumCard);
    this.podiumBackdrop = podiumBackdrop;
    this.podiumCard = podiumCard;
    root.appendChild(podiumBackdrop);

    // ── 18-hole Scorecard Modal Backdrop ──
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

  private syncMenuLabels(): void {
    const setLbl = (btn: HTMLButtonElement | null, text: string) => {
      const span = btn?.querySelector<HTMLSpanElement>("[data-lbl]");
      if (span) span.textContent = text;
    };
    setLbl(this.resumeBtn, L("Fortsätt", "Resume"));
    setLbl(this.scorecardBtn, L("Scorekort", "Scorecard"));
    setLbl(this.menuMulliganBtn, L("Mulligan (Slå om)", "Mulligan"));
    setLbl(this.restartBtn, L("Börja om runda", "Restart Round"));
    setLbl(this.rangeModeBtn, L("Range-läge", "Driving Range"));
    setLbl(this.backBtn, L("Avsluta till meny", "Exit to Menu"));
    if (this.holeSecLbl) {
      const s = this.holeSecLbl.querySelector("span");
      if (s) s.textContent = L("Byt hål", "Hole Select");
    }
    if (this.playerSecLbl) {
      const s = this.playerSecLbl.querySelector("span");
      if (s) s.textContent = L("Spelare", "Players");
    }
    if (this.styleSecLbl) {
      const s = this.styleSecLbl.querySelector("span");
      if (s) s.textContent = L("Grafikstil", "Course Style");
    }
    if (this.mulliganTileBtn) {
      const s = this.mulliganTileBtn.querySelector("span");
      if (s) s.textContent = L("Mulligan", "Mulligan");
    }
  }

  setCanMulligan(can: boolean): void {
    this.mulliganTileBtn?.classList.toggle("visible", can);
    if (this.menuMulliganBtn) {
      this.menuMulliganBtn.style.display = can ? "flex" : "none";
    }
  }

  setCourseTelemetry(info: CourseTelemetry): void {
    this.lastTelemetry = info;

    // Bottom-Left: GSPro Lie & Conditions Tile
    if (this.telemetryEl) {
      this.telemetryEl.style.display = "flex";
      this.telemetryEl.dataset.lie = info.lie;
      const distPct = info.lieCarryPct ?? 100;
      const spinPct = info.lieSpinPct ?? defaultSpinPct(info.lie);
      const distCls = distPct < 98 ? ' class="pen"' : "";
      const spinCls = spinPct < 98 ? ' class="pen"' : "";
      this.telemetryEl.innerHTML =
        '<div class="fg-lie-top"><span class="fg-lie-dot"></span><span class="fg-lie-badge">' +
        lieLabel(info.lie) +
        "</span></div>" +
        '<div class="fg-lie-metrics">' +
        "<span>" + L("DIST", "DIST") + " <b" + distCls + ">" + distPct + "%</b></span>" +
        "<span>" + L("SPINN", "SPIN") + " <b" + spinCls + ">" + spinPct + "%</b></span>" +
        "</div>";
    }

    // Top-Left: GSPro 3-Row Hole, Distance, Elevation, Plays Like & Wind Card
    if (this.gsHoleEl && this.gsMainEl && this.gsPlaysLikeEl) {
      const dist = Math.max(0, Math.round(info.distanceToPinM));
      const pl = info.playsLikeM !== undefined ? Math.round(info.playsLikeM) : dist;
      const elev = info.elevDeltaM ?? 0;
      const holeNo = (this.lastSession?.currentHole ?? 0) + 1;

      let elevCls = "";
      let elevText = "0 m";
      if (elev >= 0.5) {
        elevCls = " up";
        elevText = `▲ +${Math.round(elev)} m`;
      } else if (elev <= -0.5) {
        elevCls = " down";
        elevText = `▼ ${Math.round(elev)} m`;
      }

      this.gsMainEl.innerHTML =
        '<div class="fg-gs-row1">' +
        `<span class="fg-gs-holelbl">${L("HÅL", "HOLE")} ${holeNo}</span>` +
        `<span class="fg-gs-parbadge">PAR ${info.par}</span>` +
        "</div>" +
        '<div class="fg-gs-row2">' +
        `<span class="fg-gs-dist">${dist}<span class="fg-gs-dist-u">m</span></span>` +
        `<span class="fg-gs-elev${elevCls}">${elevText}</span>` +
        "</div>";

      this.gsPlaysLikeEl.innerHTML = `<span>${L("Spelas", "Plays Like")}</span>${pl} m`;
      this.gsHoleEl.style.display = "flex";
    }

    if (this.lastSession) this.renderScoreboard(this.lastSession);
  }

  sync(session: FantasySession): void {
    this.lastSession = session;
    if (!this.root) return;

    const courseName = L(this.theme.titleSv, this.theme.titleEn);
    if (this.menuCourseEl) this.menuCourseEl.textContent = courseName;

    const hole = this.holes[session.currentHole] ?? this.holes[0];
    if (this.menuSubEl && hole) {
      const parTxt = hole.par ? ` · Par ${hole.par}` : "";
      this.menuSubEl.textContent = L(
        `Hål ${session.currentHole + 1}/${this.holes.length}${parTxt} · ${hole.distanceM} m`,
        `Hole ${session.currentHole + 1}/${this.holes.length}${parTxt} · ${hole.distanceM} m`,
      );
    }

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
      this.nextPlayerBtn.textContent = L("Nästa spelare", "Next player");
    }

    if (this.cartoonBtn) this.cartoonBtn.textContent = L("Tecknat", "Cartoon");
    if (this.realisticBtn) this.realisticBtn.textContent = L("Realistiskt", "Realistic");
    if (this.summerBtn) this.summerBtn.textContent = L("Sommar", "Summer");
    if (this.autumnBtn) this.autumnBtn.textContent = L("Höst", "Autumn");
    this.syncMenuLabels();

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
        ? L("Resultat →", "Results →")
        : L("Nästa hål →", "Next Hole →");
    }

    this.renderScoreboard(session);

    if (this.holePanel?.classList.contains("open")) {
      this.renderHoleGrid(session);
    }
    if (this.pgaScorecard?.isOpen()) {
      this.pgaScorecard.render(courseName, this.holes, session);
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
      const strokeHtml =
        active && this.lastTelemetry
          ? `<span class="fg-p-stroke">${L("Slag", "Shot")} ${this.lastTelemetry.stroke}</span>`
          : "";

      row.innerHTML =
        `<span class="fg-p-bar" style="background:${p.color}"></span>` +
        `<div class="fg-p-info"><span class="fg-p-name">${p.name}</span>${strokeHtml}</div>` +
        `<div class="fg-p-right"><span class="fg-p-topar" style="color:${col}">${toParTxt}</span></div>`;

      // Attach compact GSPro Scorecard grid icon button on the first player row
      if (idx === 0) {
        const scBtn = document.createElement("button");
        scBtn.type = "button";
        scBtn.className = "fg-sc-icon-btn";
        scBtn.dataset.fgScorecard = "1";
        scBtn.innerHTML = ICO_SCORECARD;
        scBtn.title = L("Scorekort", "Scorecard");
        scBtn.setAttribute("aria-label", L("Scorekort", "Scorecard"));
        scBtn.onclick = (e) => {
          e.stopPropagation();
          this.toggleScorecard();
        };
        row.querySelector(".fg-p-right")?.appendChild(scBtn);
      }

      this.scoreboard?.appendChild(row);
    });

    // Keep the vertical right-edge minimap tucked cleanly below the player strip (1P–4P)
    if (typeof document !== "undefined" && document.body) {
      const stripHeight = session.players.length === 1 ? 52 : 52 + (session.players.length - 1) * 38;
      document.body.style.setProperty("--fg-minimap-top", `${18 + stripHeight + 10}px`);
    }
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
      card.type = "button";
      card.className = "fg-hole-card" + (idx === session.currentHole ? " current" : "");
      const parTxt = h.par ? `Par ${h.par} · ` : "";
      card.innerHTML = `
        <strong style="font-size:12.5px">${idx + 1}. ${L(h.nameSv, h.nameEn)}</strong>
        <span style="font-size:11px;color:#94a3b8">${parTxt}${h.distanceM} m</span>
      `;
      card.onclick = () => {
        this.holePanel?.classList.remove("open");
        this.setMenuOpen(false);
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

  getVisualStyle(): VisualStyle {
    return this.visualStyle;
  }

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

  getSeason(): Season {
    return this.season;
  }

  setWind(wind: GolfWindState, aimHeading: number): void {
    this.lastWind = { wind, aimHeading };
    if (!this.windPillEl) return;
    this.windPillEl.style.display = "flex";
    const relDeg = (computeWindRelativeAngle(wind.dirRad, aimHeading) * 180) / Math.PI;
    const arrowOp = wind.speedMs > 0.05 ? 1 : 0.38;
    this.windPillEl.innerHTML =
      `<span class="fg-wind-compass"><span class="fg-wind-arrow" style="transform:rotate(${relDeg.toFixed(1)}deg);opacity:${arrowOp}">${ICO_WIND_ARROW}</span></span>` +
      `<span class="fg-wind-spd">${wind.speedMs.toFixed(1)} m/s</span>`;
  }

  private renderShotTiles(data: ShotTelemetryData | null): void {
    if (!this.shotBarEl) return;
    const tile = (lbl: string, val: string | null, unit = "", accent = false): string => {
      const cls = "fg-shot-item" + (accent ? " accent" : "");
      if (val === null) {
        return `<div class="${cls}"><span class="fg-shot-lbl">${lbl}</span><span class="fg-shot-val empty">—</span></div>`;
      }
      const unitHtml = unit ? `<span class="fg-shot-unit">${unit}</span>` : "";
      return `<div class="${cls}"><span class="fg-shot-lbl">${lbl}</span><span class="fg-shot-val">${val}${unitHtml}</span></div>`;
    };

    if (!data) {
      this.shotBarEl.innerHTML = [
        tile("CARRY", null, "", true),
        tile("TOTAL", null),
        tile(L("BOLLHAST.", "BALL SPD"), null),
        tile(L("VLA", "VLA"), null),
        tile(L("SIDLED", "OFFLINE"), null),
        tile(L("SPINN", "BACKSPIN"), null),
        tile(L("MAXHÖJD", "APEX"), null),
        tile(L("TILL FLAGG", "TO PIN"), null),
      ].join("");
      this.shotBarEl.classList.remove("show");
      return;
    }

    const mph = data.ballSpeedMs * 2.236936;
    const sideDir = Math.abs(data.offlineM) < 0.2 ? "" : data.offlineM < 0 ? " L" : " R";
    const spinStr = data.backspinRpm !== undefined && data.backspinRpm > 0 ? Math.round(data.backspinRpm).toString() : null;
    const toPinStr = data.toPinM !== undefined ? Math.max(0, data.toPinM).toFixed(data.toPinM < 10 ? 1 : 0) : null;

    this.shotBarEl.innerHTML = [
      tile("CARRY", data.carryM.toFixed(0), "m", true),
      tile("TOTAL", data.totalM.toFixed(0), "m"),
      tile(L("BOLLHAST.", "BALL SPD"), mph.toFixed(0), "mph"),
      tile(L("VLA", "VLA"), data.launchDeg !== undefined ? data.launchDeg.toFixed(1) : null, "°"),
      tile(L("SIDLED", "OFFLINE"), Math.abs(data.offlineM).toFixed(1), `m${sideDir}`),
      tile(L("SPINN", "BACKSPIN"), spinStr, "rpm"),
      tile(L("MAXHÖJD", "APEX"), data.peakM.toFixed(1), "m"),
      tile(L("TILL FLAGG", "TO PIN"), toPinStr, "m"),
    ].join("");
    this.shotBarEl.classList.add("show");
  }

  showShotTelemetry(data: ShotTelemetryData): void {
    this.lastShot = data;
    this.renderShotTiles(data);
  }

  hideShotTelemetry(): void {
    this.lastShot = null;
    this.renderShotTiles(null);
  }

  showTurnBanner(session: FantasySession): void {
    if (!this.turnBanner) return;
    const p = getActivePlayer(session);
    this.turnBanner.textContent = L(
      `${p.name} — DIN TUR`,
      `${p.name} — YOUR TURN`,
    );
    this.turnBanner.style.borderColor = p.color;
    this.turnBanner.classList.add("show");
    if (this.turnTimer !== null) window.clearTimeout(this.turnTimer);
    this.turnTimer = window.setTimeout(() => {
      this.turnBanner?.classList.remove("show");
    }, 2200);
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
    const pars = this.holes.map((h) => h.par ?? 4);
    const podium = getFantasyPodium(session);
    const medals = ["1.", "2.", "3.", "4."];
    const rows = podium
      .map((entry, idx) => {
        const toPar = getPlayerToPar(entry.player, pars);
        const toParTxt = toPar === 0 ? "E" : toPar > 0 ? `+${toPar}` : `${toPar}`;
        const total = getPlayerTotalStrokes(entry.player);
        const scoreStr = total > 0 ? `${total} (${toParTxt})` : `${entry.player.score} p`;
        return `
          <div class="fg-podium-row${idx === 0 ? " first" : ""}">
            <span>${medals[idx] ?? ""} ${entry.player.name}</span>
            <span style="font-size:14px;opacity:0.85">${L(entry.awardSv, entry.awardEn)}</span>
            <span>${scoreStr}</span>
          </div>
        `;
      })
      .join("");

    this.podiumCard.innerHTML = `
      <h2 class="fg-podium-title">${L("18 hål klara!", "18 Holes Complete!")}</h2>
      <p class="fg-podium-sub">${L(this.theme.titleSv, this.theme.titleEn)}</p>
      <div class="fg-podium-list">${rows}</div>
      <div class="fg-podium-actions">
        <button type="button" class="fg-next-btn" data-play-again>${L("Spela igen", "Play Again")}</button>
        <button type="button" class="fg-btn" data-exit-menu style="flex:0 0 auto;padding:10px 18px;font-size:13.5px">${L("Till menyn", "Exit to Menu")}</button>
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
      document.body.style.removeProperty("--fg-minimap-top");
    }
    this.pgaScorecard?.dispose();
    this.root?.remove();
  }
}
