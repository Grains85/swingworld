import { playerAssistLevel } from "./course/roundSetup";
import { L, onLocaleChange, getLocale, setLocale } from "../../i18n/index";
import {
  BALL_DATA_SETTINGS_CSS,
  ballDataSettingsHtml,
  formatSpeedMph,
  formatSpeedMs,
  getBallDataPrefs,
  onBallDataPrefsChange,
  refreshBallDataSettings,
  wireBallDataSettings,
} from "../../ui/ballDataPrefs";
import { isKidsMode, onPlayerProfileChange, setPlayerProfile, getPlayerProfile } from "../../core/playerProfile";
import { GOLF_HUD_POLISH_CSS } from "./golfHudPolish";
import { placePinMarker, flyoverMarkerFraction, type HudRect, type PinMarkerInput } from "./course/pinMarker";
import {
  formatToPar,
  type HoleOutBannerModel,
  type PrevHoleResults,
} from "./holeResultFeedback";
import { ASSIST_LEVELS, BOOST_STEPS, GRAVITY_PRESETS, type AssistLevel, type BallDynamics, type GravityPreset } from "./course/ballDynamics";
import { GolfScorecardModal } from "../../ui/golfScorecard";
import { computeWindRelativeAngle, type GolfWindState } from "./course/courseWind";
import type { CourseSurface } from "./course/courseTypes";
import type { CommentaryMode } from "./course/commentator";
import type { Season, VisualStyle } from "./course/golfLaunchOptions";
import {
  getActivePlayer,
  getFantasyPodium,
  getPlayerToPar,
  getPlayerTotalStrokes,
  netStrokes,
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
  /** The tee the player is about to play from ("Gul"); left out once the ball is off the tee. */
  tee?: string;
  /** How long the hole is from the player's tee (m). */
  teeLengthM?: number;
  stroke: number;
  distanceToPinM: number;
  lie: CourseSurface;
  playsLikeM?: number;
  elevDeltaM?: number;
  lieCarryPct?: number;
  lieSpinPct?: number;
  suggestedClub?: string;
  slopeUpDeg?: number;
  slopeRightDeg?: number;
};

/** The putt at hand, for the read-out of the putting view. */
export type PuttInfo = {
  distanceM: number;
  /** The cup's height above the ball (m). */
  elevM: number;
  /** The length the putt plays on level green (m). */
  playsLikeM: number;
  /** Where to aim: metres right of the cup (negative: left). Left out for a player who is given no read. */
  aimOffsetM?: number;
};

export type ShotTelemetryData = {
  juniorChange?: number;
  carryM: number;
  carryRawM?: number;
  totalM: number;
  ballSpeedMs: number;
  /** Ball speed as measured, before any boost or lie factor (for smash factor). */
  ballSpeedRawMs?: number;
  peakM: number;
  offlineM: number;
  shape?: string;
  toPinM?: number;
  launchDeg?: number;
  hlaDeg?: number;
  backspinRpm?: number;
  sideSpinRpm?: number;
  spinAxisDeg?: number;
  totalSpinRpm?: number;
  /** Raw (unadjusted) carry: the launch monitor's own carry when it reports one, else the carry before lie/boost. */
  rawCarryM?: number;
  /** Raw (unadjusted) total: the launch monitor's own total when it reports one, else the total before lie/boost. */
  rawTotalM?: number;
  /** Angle of attack from the launch monitor (deg, positive = hitting up). */
  attackAngleDeg?: number;
  /** Dynamic loft from the launch monitor (deg). */
  dynamicLoftDeg?: number;
  /** Landing (descent) angle at the first touchdown (deg). */
  descentDeg?: number;
  /** Club data from the launch monitor; left out when it was not measured. */
  clubSpeedMph?: number;
  clubPathDeg?: number;
  faceAngleDeg?: number;
  /** Set while the ball is on its way: which of the figures are still counting. */
  live?: { carry: boolean; peak: boolean; offline: boolean; total: boolean };
};

export type FantasyHudCallbacks = {
  onSelectHole: (holeIndex: number) => void;
  /** How long a hole is from the tee the player at hand plays (m). */
  holeLengthM?: (holeIndex: number) => number;
  onNextHole: () => void;
  onSetPlayerCount: (count: number) => void;
  onNextPlayer: () => void;
  onRestart: () => void;
  onExitMenu: () => void;
  onMulligan?: () => void;
  /** A choice in the Shot Options / Slagval card (after a shot, or when the ball found water / OB). */
  onShotOption?: (choice: ShotOptionChoice) => void;
  onRangeMode?: () => void;
  onSetVisualStyle?: (style: VisualStyle) => void;
  onSetSeason?: (season: Season) => void;
  onNudgeAim?: (dir: -1 | 1) => void;
  onAimToPin?: () => void;
  onCycleCamera?: () => void;
  /** Pick a camera view by name (see CAMERA_VIEWS). */
  onSetCameraView?: (view: CameraView) => void;
  /** Wind, gimme, sound and language of the round under way. */
  onSetRoundOption?: (patch: RoundOptionPatch) => void;
  /** Start / stop the hole flyover (also bound to the O key). */
  onFlyover?: () => void;
  /** Show / hide the grid on the green in the putting view (the G key). */
  onToggleGreenGrid?: () => void;
  onBallAction?: (action: BallAction) => void;
  onSetBallDynamics?: (patch: Partial<BallDynamics>) => void;
  /** The RH / LH tile bottom-left was clicked: switch that player's handedness. */
  onToggleHandedness?: (playerIndex: number) => void;
};

/** The camera views of the in-round menu: behind the ball, high above it, low down, and from the green back. */
export type { CommentaryMode };

export type CameraView = "tee" | "high" | "low" | "green" | "free";
export const CAMERA_VIEWS: readonly CameraView[] = ["tee", "high", "low", "green", "free"];
const CAMERA_NAMES: Record<CameraView, [string, string]> = {
  tee: ["Bakom bollen", "Behind the ball"],
  high: ["Högt", "High"],
  low: ["Lågt", "Low"],
  green: ["Från green", "From the green"],
  free: ["Fri", "Free"],
};

export type RoundOptions = { wind: "calm" | "breeze" | "windy"; gimmeM: -1 | 0 | 1.5 | 2.0 | 3.0 | 5.0 | 8.0; sound: boolean; locale: "sv" | "en"; commentary: CommentaryMode };
export type RoundOptionPatch = Partial<RoundOptions>;

/** What the "Boll" section of the menu can do with the ball in play. */
/** The choices of the GSPro-style Shot Options card. */
export type ShotOptionChoice = "mulligan" | "drop-free" | "drop-penalty" | "rehit-penalty" | "continue" | "replay-hole" | "next-hole";
export type ShotOptionHazard = "water" | "ob" | null;

export type BallAction = "mulligan" | "drop-side" | "drop-back" | "fairway" | "tee" | "pickup";

const ASSIST_NAMES: Record<AssistLevel, [string, string]> = {
  1: ["Pro / Original", "Pro / Original"],
  2: ["Klubbspelare", "Club player"],
  3: ["Familj / Barn", "Family / Kids"],
  4: ["Superhjälp", "Super assist"],
  5: ["Hole-in-One / Magnet", "Hole-in-One / Magnet"],
};
const ASSIST_BLURBS: Record<AssistLevel, [string, string]> = {
  1: ["100 % rå launch monitor-fysik, ingen hjälp", "100 % raw launch-monitor physics, no help"],
  2: ["Lätt riktningshjälp, mjukare slice och hook", "A little help with direction, softer slice and hook"],
  3: ["Generös sikthjälp, fria droppar, större kopp", "Generous aim help, free drops, a wider cup"],
  4: ["Stark riktningskorrigering och extra carry mot green", "Strong direction correction and extra carry towards the green"],
  5: ["Bollen dras magnetiskt mot flaggan", "The ball is drawn to the flag like a magnet"],
};
const GRAVITY_NAMES: Record<GravityPreset, [string, string]> = {
  normal: ["Normal 1.0g", "Normal 1.0g"],
  arcade: ["Arkad 0.75g", "Arcade 0.75g"],
  moon: ["Måne 0.45g", "Moon 0.45g"],
  heavy: ["Tung 1.2g", "Heavy 1.2g"],
};
const ICO_FLYOVER = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 17c3-6 6-9 9-9s6 3 9 9"/><path d="M12 8V4"/><path d="M9.5 5.5 12 3l2.5 2.5"/><circle cx="12" cy="17" r="1.6"/></svg>';
const ICO_BALL = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="10" r="6"/><path d="M10 19h4"/><path d="M12 16v3"/><circle cx="10.5" cy="8.5" r="0.6"/><circle cx="13.5" cy="9.5" r="0.6"/><circle cx="11.5" cy="11.5" r="0.6"/></svg>';

const STYLE_ID = "fantasy-golf-hud-style";

// crisp monochrome SVG icons
const ICO_GRID_MENU = '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><rect x="4" y="4" width="6.5" height="6.5" rx="1"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1"/></svg>';
const ICO_CLIPBOARD = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/><rect x="9" y="3" width="6" height="4" rx="1"/><line x1="9" y1="12" x2="15" y2="12"/><line x1="9" y1="16" x2="13" y2="16"/></svg>';
const ICO_TARGET_RINGS = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/></svg>';
const ICO_PIN_FLAG = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M10 19V4"/><path d="M10 4l8 3.2L10 10.4"/><ellipse cx="10" cy="19.5" rx="5.5" ry="1.8"/></svg>';
const ICO_CAMERA = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="7" width="13" height="10" rx="2"/><polygon points="16,10 21,7.5 21,16.5 16,14"/></svg>';
const ICO_UNDO = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10h10a5.5 5.5 0 1 1 0 11H9"/><polyline points="7 6 3 10 7 14"/></svg>';
const ICO_WIND_DART = '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2L19 20L12 15.8L5 20L12 2Z"/></svg>';
const ICO_PLAY = '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><polygon points="6,4 20,12 6,20"/></svg>';
const ICO_FLAG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 21V4"/><path d="M5 4h11l-2 4 2 4H5"/></svg>';
const ICO_USERS = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>';
const ICO_PALETTE = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><circle cx="8.5" cy="10" r="1.1" fill="currentColor"/><circle cx="12" cy="7.5" r="1.1" fill="currentColor"/><circle cx="15.5" cy="10" r="1.1" fill="currentColor"/><circle cx="15" cy="14" r="1.1" fill="currentColor"/></svg>';
const ICO_RESTART = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>';
const ICO_EXIT = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>';
const ICO_CHEV_L = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>';
const ICO_CHEV_R = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>';

const BASE_CSS = [
  "body.fantasy-active .ui-layer,body.fantasy-active .world-back{display:none !important;}",
  "body.fantasy-active .sim-status{left:114px !important;bottom:12px !important;right:auto !important;top:auto !important;font-size:13px !important;padding:6px 12px !important;border-radius:2px !important;background:rgba(22,34,46,0.80) !important;border:1px solid rgba(255,255,255,0.12) !important;opacity:0.94;z-index:19;}",
  ".fg-hud{position:fixed;inset:0;pointer-events:none;z-index:20;font-family:'Segoe UI','Inter',system-ui,-apple-system,sans-serif;color:#ffffff;user-select:none;font-variant-numeric:tabular-nums;}",
  ".fg-hud *{box-sizing:border-box;}",
  ".fg-pin-beacon{position:fixed;left:0;top:0;display:none;flex-direction:column;align-items:center;pointer-events:none;z-index:18;transform:translate(-50%,-100%);will-change:transform,left,top;}",
  ".fg-pin-beacon.under{transform:translate(-50%,0);}",
  ".fg-pin-beacon-card{min-width:80px;padding:7px 12px 6px;border-radius:9px;background:#0b0f14;border:3px solid #ffffff;box-shadow:0 3px 12px rgba(0,0,0,0.55),0 0 2px rgba(0,0,0,0.6);display:flex;flex-direction:column;align-items:center;gap:0;}",
  ".fg-pin-beacon-dist{font-size:21px;font-weight:800;line-height:1.08;letter-spacing:-0.01em;color:#ffffff;text-shadow:0 1px 4px rgba(0,0,0,0.6);white-space:nowrap;}",
  ".fg-pin-beacon-elev{align-self:stretch;margin-top:4px;padding-top:4px;border-top:1px solid rgba(255,255,255,0.20);font-size:13px;font-weight:700;line-height:1.15;display:inline-flex;align-items:center;justify-content:center;gap:3px;white-space:nowrap;color:#ffffff;}",
  ".fg-pin-beacon-elev.up .fg-pin-beacon-arrow{color:#ff7a45;}",
  ".fg-pin-beacon-elev.down .fg-pin-beacon-arrow{color:#22d36b;}",
  ".fg-pin-beacon-ptr{width:13px;height:30px;margin-top:-3px;background:#ffffff;clip-path:polygon(0 0,100% 0,50% 100%);filter:drop-shadow(0 2px 3px rgba(0,0,0,0.5));}",
  ".fg-pin-beacon.under .fg-pin-beacon-ptr{order:-1;margin-top:0;margin-bottom:-3px;clip-path:polygon(50% 0,100% 100%,0 100%);}",

  ".fg-pin-beacon.placed{display:block;transform:none;left:0;top:0;z-index:19;}",
  ".fg-pin-beacon.placed .fg-pin-beacon-card{position:absolute;width:100%;min-width:0;}",
  ".fg-pin-beacon.placed .fg-pin-beacon-ptr{position:absolute;left:50%;height:25px;margin:0;transform:translateX(-50%);}",
  ".fg-pin-beacon.placed .fg-pin-dir{display:none;position:absolute;width:18px;height:18px;margin:-9px 0 0 -9px;filter:drop-shadow(0 1px 2px rgba(0,0,0,.8));}",
  ".fg-pin-beacon.placed.arrow .fg-pin-dir{display:block;}",
  ".fg-pin-beacon.placed.arrow .fg-pin-beacon-ptr{display:none;}",

  // ── TOP-LEFT: Horizontal 6-Icon Toolbar ──
  ".fg-renderer-badge{position:static;align-self:center;margin:0 7px 0 2px;display:inline-flex;align-items:center;gap:6px;padding:4px 10px 4px 8px;border-radius:999px;font:800 10.5px/1 'Segoe UI',system-ui,sans-serif;letter-spacing:0.08em;pointer-events:none;white-space:nowrap;}",
  ".fg-renderer-badge .fg-renderer-dot{width:7px;height:7px;border-radius:50%;display:inline-block;}",
  ".fg-renderer-badge.unreal{background:#043d32;color:#eafff7;border:1.5px solid #1ef0b0;}",
  ".fg-renderer-badge.unreal .fg-renderer-dot{background:#1ef0b0;box-shadow:0 0 0 3px rgba(30,240,176,0.35);animation:fg-renderer-pulse 1.6s ease-in-out infinite;}",
  ".fg-renderer-badge.web{background:#3d3428;color:#fff4dc;border:1.5px solid #f0b429;}",
  ".fg-renderer-badge.web .fg-renderer-dot{background:#f0b429;}",
  "@keyframes fg-renderer-pulse{0%,100%{opacity:1}50%{opacity:0.45}}",
  ".fg-top-left{position:fixed;top:12px;left:12px;display:flex;align-items:stretch;height:44px;background:rgba(22,34,46,0.84);border:1px solid rgba(255,255,255,0.14);border-radius:2px;box-shadow:0 4px 16px rgba(0,0,0,0.35);pointer-events:auto;z-index:24;}",
  ".fg-tb-btn{all:unset;cursor:pointer;width:44px;height:42px;display:inline-flex;flex-direction:column;align-items:center;justify-content:center;color:#e2e8f0;border-right:1px solid rgba(255,255,255,0.09);transition:background 110ms ease,color 110ms ease;}",
  ".fg-tb-btn:last-child{border-right:none;}",
  ".fg-tb-btn:hover:not(:disabled){background:rgba(30,136,229,0.28);color:#ffffff;}",
  ".fg-tb-btn.active{background:rgba(30,136,229,0.42);color:#ffffff;}",
  ".fg-tb-btn:disabled{opacity:0.34;cursor:default;}",
  ".fg-tb-btn.wide{width:auto;min-width:78px;padding:0 13px;font-size:12px;font-weight:800;letter-spacing:0.06em;line-height:1;white-space:nowrap;text-align:center;text-transform:uppercase;}",

  // ── TOP-CENTER: Wind Widget ──
  ".fg-top-center{position:fixed;top:12px;left:50%;transform:translateX(-50%);display:flex;align-items:center;pointer-events:none;z-index:22;}",
  ".fg-wind-box{height:34px;min-width:74px;padding:0 12px;display:inline-flex;align-items:center;justify-content:center;background:rgba(22,34,46,0.84);border:1px solid rgba(255,255,255,0.14);font-size:13px;font-weight:700;letter-spacing:0.03em;color:#ffffff;box-shadow:0 4px 14px rgba(0,0,0,0.32);}",
  ".fg-wind-box.left{border-radius:2px 0 0 2px;border-right:none;padding-right:16px;}",
  ".fg-wind-box.right{border-radius:0 2px 2px 0;border-left:none;padding-left:16px;min-width:64px;}",
  ".fg-wind-circle{width:46px;height:46px;border-radius:50%;background:#1e88e5;border:2px solid rgba(255,255,255,0.22);display:inline-flex;align-items:center;justify-content:center;color:#ffffff;margin:0 -8px;z-index:2;box-shadow:0 4px 14px rgba(0,0,0,0.42);}",
  ".fg-wind-arrow{display:inline-flex;align-items:center;justify-content:center;transition:transform 260ms ease;}",

  // ── TOP-RIGHT: White Hole Square + Course/Par/Dist Card + 4-Dot Grid Menu ──
  ".fg-top-right{position:fixed;top:12px;right:12px;display:flex;flex-direction:column;align-items:flex-end;gap:4px;pointer-events:auto;z-index:25;}",
  ".fg-tr-row{display:flex;align-items:stretch;height:48px;gap:6px;}",
  ".fg-hole-card{display:flex;align-items:stretch;height:48px;border:1px solid rgba(255,255,255,0.16);border-radius:2px;overflow:hidden;box-shadow:0 4px 16px rgba(0,0,0,0.38);}",
  ".fg-hole-num{width:48px;height:100%;background:#ffffff;color:#16222e;display:flex;align-items:center;justify-content:center;font-size:24px;font-weight:800;line-height:1;}",
  ".fg-hole-meta{min-width:210px;max-width:320px;background:rgba(22,34,46,0.86);display:flex;flex-direction:column;justify-content:space-between;}",
  ".fg-hole-course{height:27px;padding:0 12px;display:flex;align-items:center;justify-content:center;font-size:15px;font-weight:700;color:#ffffff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;border-bottom:1px solid rgba(255,255,255,0.12);}",
  ".fg-hole-sub{height:24px;padding:0 12px;background:rgba(14,23,32,0.84);display:flex;align-items:center;justify-content:space-between;gap:14px;font-size:13px;font-weight:700;letter-spacing:0.04em;color:#cbd5e1;text-transform:uppercase;white-space:nowrap;}",
  ".fg-menu-btn{all:unset;box-sizing:border-box;cursor:pointer;width:48px;height:48px;border-radius:2px;display:inline-flex;align-items:center;justify-content:center;color:#ffffff;background:rgba(22,34,46,0.86);border:1px solid rgba(255,255,255,0.16);box-shadow:0 4px 16px rgba(0,0,0,0.38);transition:background 120ms ease,border-color 120ms ease;}",
  ".fg-menu-btn:hover,.fg-menu-btn.active{background:rgba(30,136,229,0.55);border-color:rgba(96,165,250,0.75);}",

  // GSPro-style player stack top-left, right under the compact ← / BYT STIL bar
  ".fg-player-strip{position:fixed;top:64px;left:12px;display:flex;flex-direction:column;gap:3px;align-items:stretch;pointer-events:auto;z-index:24;min-width:196px;}",
  ".fg-player-chip{all:unset;box-sizing:border-box;position:relative;display:grid;grid-template-columns:minmax(0,1fr) auto;column-gap:14px;align-items:center;padding:6px 11px 6px 13px;border-radius:2px;background:rgba(16,27,38,0.74);border:1px solid rgba(255,255,255,0.10);color:#cbd5e1;cursor:pointer;overflow:hidden;transition:background 110ms ease;}",
  ".fg-player-chip::before{content:'';position:absolute;left:0;top:0;bottom:0;width:4px;background:var(--fg-p-color,#94a3b8);opacity:0.45;}",
  ".fg-player-chip:hover{background:rgba(30,136,229,0.30);}",
  ".fg-player-chip.active{background:rgba(18,32,46,0.92);border-color:rgba(255,255,255,0.22);color:#ffffff;box-shadow:0 4px 14px rgba(0,0,0,0.35);}",
  ".fg-player-chip.active::before{opacity:1;background:var(--fg-accent,#1e88e5);box-shadow:0 0 8px var(--fg-accent,#1e88e5);}",
  ".fg-p-main{display:flex;flex-direction:column;gap:2px;min-width:0;}",
  ".fg-p-name{display:flex;align-items:center;gap:6px;font-size:13px;font-weight:800;line-height:1.1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}",
  ".fg-p-turn{font-size:8.5px;font-weight:800;letter-spacing:0.08em;padding:1px 5px;border-radius:2px;background:var(--fg-accent,#1e88e5);color:#ffffff;}",
  ".fg-p-sub{font-size:10.5px;font-weight:700;letter-spacing:0.03em;color:#a9b8c8;white-space:nowrap;}",
  ".fg-player-chip.active .fg-p-sub{color:#dbe7f3;}",
  ".fg-p-dist{font-size:19px;font-weight:800;line-height:1;color:#e2e8f0;white-space:nowrap;font-variant-numeric:tabular-nums;}",
  ".fg-p-dist small{font-size:12px;font-weight:700;margin-left:2px;opacity:0.8;}",
  ".fg-player-chip.active .fg-p-dist{color:#ffffff;}",
  ".fg-p-dot{width:7px;height:7px;border-radius:50%;flex:0 0 auto;}",

  // Quick tools grid inside the in-round menu (moved here from the top-left toolbar)
  ".fg-quick-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:5px;}",
  ".fg-quick-grid .fg-tb-btn{width:auto;height:auto;min-height:54px;padding:7px 4px 6px;gap:4px;border:1px solid rgba(255,255,255,0.10);border-radius:3px;background:rgba(255,255,255,0.06);}",
  ".fg-quick-grid .fg-tb-btn:last-child{border-right:1px solid rgba(255,255,255,0.10);}",
  ".fg-quick-grid .fg-tb-btn:hover:not(:disabled){background:rgba(30,136,229,0.30);border-color:rgba(30,136,229,0.55);}",
  ".fg-quick-cap{font-size:9.5px;font-weight:700;line-height:1.15;text-align:center;letter-spacing:0.02em;max-width:100%;overflow:hidden;text-overflow:ellipsis;}",
  ".fg-top-center.fg-wind-hidden{display:none !important;}",
  ".fg-bl-hand{all:unset;box-sizing:border-box;height:54px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;pointer-events:auto;cursor:pointer;transition:background 110ms ease;}",
  ".fg-bl-hand:hover{background:rgba(30,136,229,0.30);}",
  ".fg-bl-hand:focus-visible{outline:2px solid #60a5fa;outline-offset:-2px;}",
  ".fg-bl-hand.lh .fg-bl-val{color:#fcd34d;}",

  // ── UNIFIED SINGLE BALL-DATA DOCK (Top-Right, matching Mini-Games & Minimap 236px rail) ──
  ".fg-col{position:fixed;display:flex;flex-direction:column;background:rgba(22,34,46,0.86);border:1px solid rgba(255,255,255,0.16);border-radius:2px;box-shadow:0 6px 20px rgba(0,0,0,0.38);pointer-events:auto;z-index:20;overflow:hidden;}",
  ".fg-col-left{display:none!important;}",
  ".fg-col-right{top:64px;right:12px;width:236px;overflow:visible;}",
  ".fg-dock-bar{display:flex;align-items:stretch;width:100%;}",
  ".fg-dock-bar .fg-dock-head{flex:1 1 auto;width:auto;min-width:0;}",
  ".fg-dock-grid{max-height:calc(100vh - 64px - 32px - 372px);overflow-y:auto;overflow-x:hidden;scrollbar-width:thin;}",
  "@media(max-height:930px){.fg-dock-grid{max-height:calc(100vh - 64px - 32px - 300px);}}",
  ".fg-vtile.fg-vtile-odd:last-child{grid-column:1 / -1;border-right:none;}",
  ...BALL_DATA_SETTINGS_CSS.split("\n"),
  ".fg-dock-head{all:unset;box-sizing:border-box;width:100%;height:32px;padding:0 10px;display:flex;align-items:center;gap:8px;background:rgba(14,23,32,0.92);border-bottom:1px solid rgba(255,255,255,0.12);cursor:pointer;pointer-events:auto;transition:background 110ms ease;}",
  ".fg-dock-head:hover{background:rgba(30,136,229,0.28);}",
  ".fg-dock-head-lbl{font-size:10px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:#93c5fd;white-space:nowrap;}",
  ".fg-dock-head-sum{margin-left:auto;font-size:12.5px;font-weight:800;color:#ffffff;font-variant-numeric:tabular-nums;}",
  ".fg-dock-head-chev{font-size:11px;color:#cbd5e1;opacity:0.9;}",
  ".fg-col-right.collapsed .fg-dock-head{border-bottom:none;}",
  ".fg-col-right.collapsed .fg-dock-grid{display:none;}",
  ".fg-dock-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));}",
  ".fg-vtile{height:44px;padding:4px 6px 3px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;border-bottom:1px solid rgba(255,255,255,0.11);border-right:1px solid rgba(255,255,255,0.10);}",
  ".fg-vtile:nth-child(2n){border-right:none;}",
  ".fg-vtile:nth-last-child(-n+2){border-bottom:none;}",
  ".fg-vtile-lbl{font-size:8.5px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:rgba(226,232,240,0.84);line-height:1.1;text-align:center;white-space:nowrap;}",
  ".fg-vtile-val{font-size:16.5px;font-weight:700;color:#ffffff;line-height:1.08;letter-spacing:-0.01em;}",
  "@media(max-height:930px){.fg-col-right{width:236px}.fg-vtile{height:38px}.fg-col .fg-vtile-val{font-size:14.5px}body.fantasy-active .gmm-card{width:clamp(160px,calc((100vh - 350px) * .68),236px)}body.fantasy-active .gmm-canvas-wrap{height:auto;aspect-ratio:236/347}}",
  "@media(max-height:550px){.fg-col-right{width:210px;top:58px}.fg-vtile{height:30px;padding:2px}.fg-col .fg-vtile-val{font-size:13px}.fg-col .fg-vtile-lbl{font-size:7px}body.fantasy-active .gmm-header{height:24px}body.fantasy-active .gmm-slope-bar{height:22px}}",
  ".fg-vtile-val.muted{color:rgba(255,255,255,0.55);}",
  ".fg-vtile-val{font-variant-numeric:tabular-nums;}",
  // a figure that is still counting: amber, with a mark that it is live
  ".fg-vtile.live .fg-vtile-val{color:#fcd34d;}",
  ".fg-vtile.live .fg-vtile-lbl::after{content:'';display:inline-block;width:5px;height:5px;margin-left:4px;border-radius:50%;background:#fcd34d;vertical-align:middle;animation:fgLive 0.7s ease-in-out infinite alternate;}",
  "@keyframes fgLive{from{opacity:0.35;}to{opacity:1;}}",

  // ── BOTTOM-LEFT: Stacked DR/CLUB & RH/HAND Box ──
  ".fg-bottom-left{position:fixed;left:12px;bottom:12px;width:92px;display:flex;flex-direction:column;background:rgba(22,34,46,0.84);border:1px solid rgba(255,255,255,0.14);border-radius:2px;box-shadow:0 6px 20px rgba(0,0,0,0.38);pointer-events:none;z-index:20;overflow:hidden;}",
  ".fg-bl-tile{height:54px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;border-bottom:1px solid rgba(255,255,255,0.13);}",
  ".fg-bl-tile:last-child{border-bottom:none;}",
  ".fg-bl-val{font-size:18px;font-weight:800;color:#ffffff;line-height:1.05;letter-spacing:0.02em;}",
  ".fg-bl-lbl{font-size:13px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:rgba(241,245,249,0.92);}",

  // ── PUTTING READ-OUT: beside the club box while the ball is on the green ──
  ".fg-putt{position:fixed;left:114px;bottom:48px;display:none;align-items:stretch;background:rgba(22,34,46,0.84);border:1px solid rgba(255,255,255,0.14);border-radius:2px;box-shadow:0 6px 20px rgba(0,0,0,0.38);pointer-events:none;z-index:20;overflow:hidden;}",
  ".fg-putt.show{display:flex;}",
  ".fg-putt-head{display:flex;align-items:center;justify-content:center;padding:0 10px;background:var(--fg-accent,#1e88e5);color:#ffffff;font-size:13px;font-weight:800;letter-spacing:0.1em;writing-mode:vertical-rl;transform:rotate(180deg);}",
  ".fg-putt-tile{min-width:86px;height:54px;padding:4px 10px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;border-right:1px solid rgba(255,255,255,0.13);}",
  ".fg-putt-tile:last-child{border-right:none;}",
  ".fg-putt-val{font-size:18px;font-weight:800;color:#ffffff;line-height:1.05;white-space:nowrap;}",
  ".fg-putt-lbl{font-size:13px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:rgba(241,245,249,0.92);white-space:nowrap;}",
  ".fg-putt-tile.up .fg-putt-val{color:#fca5a5;}",
  ".fg-putt-tile.down .fg-putt-val{color:#93c5fd;}",
  ".fg-putt-tile.aim .fg-putt-val{color:#67e8f9;}",
  "@media(max-height:550px),(max-width:1180px){.fg-putt-tile{min-width:62px;height:44px;padding:2px 6px}.fg-putt-val{font-size:15px}.fg-putt-lbl{font-size:7.5px}.fg-putt-head{padding:0 6px}}",

  // ── BOTTOM-CENTER: Translucent Circular Aim Arrows (< >) ──
  ".fg-aim-arrows{position:fixed;left:50%;bottom:18px;transform:translateX(-50%);display:flex;align-items:center;gap:114px;pointer-events:none;z-index:21;}",
  ".fg-aim-btn{all:unset;pointer-events:auto;cursor:pointer;width:42px;height:42px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;color:#ffffff;background:rgba(22,34,46,0.62);border:1px solid rgba(255,255,255,0.20);box-shadow:0 4px 14px rgba(0,0,0,0.32);transition:background 120ms ease,transform 100ms ease;}",
  ".fg-aim-btn:hover{background:rgba(30,136,229,0.70);border-color:rgba(255,255,255,0.45);}",
  ".fg-aim-btn:active{transform:scale(0.94);}",

  // ── PAUSE MENU DROPDOWN (anchored under top-right 4-dot grid button) ──
  ".fg-menu-panel{display:none;position:fixed;top:66px;right:12px;width:292px;max-height:calc(100vh - 84px);overflow-y:auto;scrollbar-width:thin;scrollbar-color:rgba(56,189,248,0.45) transparent;padding:10px 11px 16px;border-radius:4px;background:rgba(16,27,38,0.96);border:1px solid rgba(255,255,255,0.18);box-shadow:0 18px 46px rgba(0,0,0,0.65);backdrop-filter:blur(14px);flex-direction:column;gap:5px;z-index:30;pointer-events:auto;}",
  ".fg-menu-panel.open{display:flex;}",
  ".fg-menu-header{padding:4px 6px 8px;border-bottom:1px solid rgba(255,255,255,0.12);margin-bottom:2px;}",
  ".fg-menu-course{font-size:14px;font-weight:800;color:#ffffff;}",
  ".fg-menu-sub{font-size:13px;font-weight:600;color:#cbd5e1;margin-top:2px;}",
  ".fg-menu-item{all:unset;cursor:pointer;display:flex;align-items:center;gap:10px;width:100%;padding:8px 10px;border-radius:2px;font-size:12.5px;font-weight:700;color:#e2e8f0;background:rgba(255,255,255,0.04);border:1px solid transparent;transition:background 110ms ease,border-color 110ms ease,color 110ms ease;}",
  ".fg-menu-item:hover{background:rgba(30,136,229,0.22);border-color:rgba(30,136,229,0.45);color:#ffffff;}",
  ".fg-menu-item.primary{background:rgba(30,136,229,0.30);border-color:rgba(30,136,229,0.62);color:#ffffff;}",
  ".fg-menu-item.primary:hover{background:rgba(30,136,229,0.46);}",
  ".fg-menu-item.warn{background:rgba(245,158,11,0.16);border-color:rgba(251,191,36,0.38);color:#fde68a;}",
  ".fg-menu-item.danger{color:#fca5a5;}",
  ".fg-menu-item.danger:hover{background:rgba(239,68,68,0.20);border-color:rgba(239,68,68,0.45);color:#fecaca;}",
  ".fg-menu-ico{display:inline-flex;align-items:center;justify-content:center;width:18px;opacity:0.92;flex:0 0 auto;}",
  ".fg-menu-div{height:1px;background:rgba(255,255,255,0.10);margin:3px 0;}",
  ".fg-menu-sec{display:flex;flex-direction:column;gap:5px;padding:3px 2px;}",
  ".fg-menu-seclbl{display:flex;align-items:center;gap:6px;font-size:12px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:#cbd5e1;padding:0 4px;}",
  ".fg-seg-row{display:flex;gap:4px;}",
  ".fg-btn{all:unset;cursor:pointer;flex:1;display:inline-flex;align-items:center;justify-content:center;gap:4px;padding:7px 8px;border-radius:3px;font-size:11.5px;font-weight:700;white-space:nowrap;color:#cbd5e1;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.10);transition:background 110ms ease,color 110ms ease,border-color 110ms ease;}",
  ".fg-btn:hover{background:rgba(255,255,255,0.13);color:#ffffff;}",
  ".fg-btn.active{background:#1e88e5;border-color:#60a5fa;color:#ffffff;}",
  ".fg-btn.icon-sq{flex:0 0 32px;padding:7px 0;}",

  // ── 18-HOLE PICKER PANEL ──
  // ── SHOT OPTIONS / SLAGVAL: pill beside the club box after a shot, and its card ──
  ".fg-shotopt-pill{position:fixed;left:114px;bottom:124px;display:none;align-items:center;gap:8px;height:36px;padding:0 13px 0 11px;border-radius:3px;background:rgba(22,34,46,0.90);border:1px solid rgba(245,197,66,0.80);box-shadow:0 6px 20px rgba(0,0,0,0.42);color:#ffffff;font-family:inherit;font-size:12px;font-weight:800;letter-spacing:0.09em;cursor:pointer;pointer-events:auto;z-index:27;transition:background 120ms ease,border-color 120ms ease;}",
  ".fg-shotopt-pill.show{display:flex;animation:fgShotOptIn 260ms ease-out;}",
  ".fg-shotopt-pill:hover{background:rgba(30,64,96,0.95);border-color:#f5c542;}",
  ".fg-shotopt-pill .fg-shotopt-ico{color:#f5c542;display:flex;}",
  ".fg-shotopt-pill kbd{font:inherit;font-size:12px;letter-spacing:0;opacity:0.8;border:1px solid rgba(255,255,255,0.30);border-radius:3px;padding:1px 5px;}",
  "@keyframes fgShotOptIn{from{opacity:0;transform:translateY(6px);}to{opacity:1;transform:translateY(0);}}",
  ".fg-shotopt{position:fixed;left:114px;bottom:168px;display:none;flex-direction:column;gap:6px;width:min(352px,calc(100vw - 140px));padding:12px;border-radius:4px;background:rgba(16,27,38,0.96);border:1px solid rgba(255,255,255,0.18);box-shadow:0 18px 46px rgba(0,0,0,0.65);backdrop-filter:blur(14px);pointer-events:auto;z-index:32;font-family:'Segoe UI','Inter',system-ui,sans-serif;color:#ffffff;}",
  ".fg-shotopt.open{display:flex;animation:fgShotOptIn 180ms ease-out;}",
  ".fg-shotopt-head{display:flex;align-items:center;justify-content:space-between;padding:0 2px 6px;border-bottom:1px solid rgba(255,255,255,0.12);margin-bottom:2px;}",
  ".fg-shotopt-title{font-size:13px;font-weight:800;letter-spacing:0.12em;color:#f5c542;}",
  ".fg-shotopt-x{all:unset;cursor:pointer;font-size:18px;line-height:1;padding:0 4px;color:rgba(226,232,240,0.8);}",
  ".fg-shotopt-x:hover{color:#ffffff;}",
  ".fg-shotopt-note{font-size:12px;font-weight:700;line-height:1.35;padding:6px 9px;border-radius:3px;background:rgba(30,136,229,0.20);border-left:3px solid #38bdf8;color:#e0f2fe;}",
  ".fg-shotopt-note.water{background:rgba(14,116,144,0.30);border-left-color:#22d3ee;}",
  ".fg-shotopt-note.ob{background:rgba(180,83,9,0.28);border-left-color:#fbbf24;}",
  ".fg-shotopt-btn{all:unset;cursor:pointer;display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 11px;border-radius:3px;background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.10);transition:background 110ms ease,border-color 110ms ease;}",
  ".fg-shotopt-btn:hover,.fg-shotopt-btn:focus-visible{background:rgba(30,136,229,0.32);border-color:rgba(56,189,248,0.65);}",
  ".fg-shotopt-txt{display:flex;flex-direction:column;gap:2px;min-width:0;}",
  ".fg-shotopt-lbl{font-size:13.5px;font-weight:800;color:#ffffff;}",
  ".fg-shotopt-sub{font-size:13px;font-weight:600;color:rgba(241,245,249,0.92);}",
  ".fg-shotopt-tag{flex:none;font-size:10.5px;font-weight:800;letter-spacing:0.06em;padding:3px 7px;border-radius:3px;white-space:nowrap;}",
  ".fg-shotopt-tag.free{background:rgba(34,197,94,0.22);color:#86efac;border:1px solid rgba(34,197,94,0.55);}",
  ".fg-shotopt-tag.pen{background:rgba(239,68,68,0.20);color:#fca5a5;border:1px solid rgba(239,68,68,0.55);}",
  ".fg-shotopt-btn.cont{justify-content:center;background:rgba(245,197,66,0.14);border-color:rgba(245,197,66,0.55);margin-top:2px;}",
  ".fg-shotopt-btn.cont .fg-shotopt-lbl{color:#fde68a;letter-spacing:0.04em;}",
  "@media(max-height:620px){.fg-shotopt{bottom:120px;left:114px;gap:4px;padding:9px;}.fg-shotopt-btn{padding:6px 9px;}}",
  ".fg-shotopt-hole{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:2px;padding-top:8px;border-top:1px solid rgba(255,255,255,0.12);}",
  ".fg-shotopt-hole.single{grid-template-columns:1fr;}",
  ".fg-shotopt-hbtn{all:unset;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:7px;padding:8px 8px;border-radius:3px;background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.14);font-size:12.5px;font-weight:800;letter-spacing:0.02em;color:#e2e8f0;text-align:center;transition:background 110ms ease,border-color 110ms ease,color 110ms ease;}",
  ".fg-shotopt-hbtn:hover,.fg-shotopt-hbtn:focus-visible{background:rgba(245,197,66,0.16);border-color:rgba(245,197,66,0.60);color:#fde68a;}",
  ".fg-shotopt-hico{display:flex;flex:none;color:#f5c542;}",
  ".fg-shotopt-hico svg{width:15px;height:15px;display:block;}",
  "@media(max-height:620px){.fg-shotopt-hole{padding-top:5px;}.fg-shotopt-hbtn{padding:5px 6px;}}",

  ".fg-hole-panel{position:fixed;top:64px;left:12px;display:none;flex-direction:column;gap:8px;padding:10px;width:min(350px,calc(100vw - 24px));border-radius:2px;background:rgba(16,27,38,0.96);border:1px solid rgba(255,255,255,0.18);box-shadow:0 18px 44px rgba(0,0,0,0.62);pointer-events:auto;z-index:31;}",
  ".fg-hole-panel.open{display:flex;}",
  ".fg-hole-tabs{display:flex;gap:5px;}",
  ".fg-hole-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;}",
  ".fg-hole-opt{all:unset;cursor:pointer;display:flex;flex-direction:column;gap:2px;padding:7px 8px;border-radius:2px;background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.10);color:#e2e8f0;transition:background 110ms ease;}",
  ".fg-hole-opt:hover{background:rgba(30,136,229,0.28);border-color:rgba(96,165,250,0.55);}",
  ".fg-hole-opt.current{background:#1e88e5;border-color:#93c5fd;color:#ffffff;}",

  // ── TURN BANNER & CALLOUT ──
  ".fg-turn-banner{position:fixed;left:50%;top:72px;transform:translate(-50%,-8px);opacity:0;padding:8px 20px;border-radius:2px;background:rgba(16,27,38,0.92);border:1px solid rgba(30,136,229,0.7);font-size:15px;font-weight:800;letter-spacing:0.04em;color:#ffffff;box-shadow:0 10px 28px rgba(0,0,0,0.48);transition:opacity 180ms ease,transform 180ms ease;pointer-events:none;z-index:26;}",
  ".fg-turn-banner.show{opacity:1;transform:translate(-50%,0);}",
  ".fg-callout{position:fixed;left:50%;top:68px;max-width:42vw;transform:translate(-50%,10px) scale(0.95);opacity:0;padding:6px 12px;border-radius:4px;background:rgba(16,27,38,0.78);border:1px solid rgba(255,255,255,0.24);font-size:clamp(12px,1vw,17px);font-weight:800;color:#ffffff;text-shadow:0 2px 10px rgba(0,0,0,0.6);box-shadow:0 14px 36px rgba(0,0,0,0.55);transition:opacity 180ms ease,transform 180ms ease;pointer-events:none;z-index:26;}",
  ".fg-turn-banner.show ~ .fg-callout{top:120px;}",
  ".fg-callout.show{opacity:1;transform:translate(-50%,0) scale(1);}",
  // the commentator's line: a caption low on the screen, clear of the call-outs
  ".fg-comment{position:fixed;left:50%;bottom:15%;transform:translate(-50%,8px);opacity:0;max-width:min(760px,calc(100vw - 420px));padding:8px 18px 8px 14px;border-radius:2px;background:rgba(16,27,38,0.86);border-left:3px solid #f5c542;font-size:clamp(15px,1.5vw,20px);font-weight:600;color:#f8fafc;text-shadow:0 1px 6px rgba(0,0,0,0.6);box-shadow:0 10px 28px rgba(0,0,0,0.45);transition:opacity 220ms ease,transform 220ms ease;pointer-events:none;z-index:25;}",
  ".fg-comment.show{opacity:1;transform:translate(-50%,0);}",
  // the look just switched to with QUICK STYLE: its name across the whole screen for a moment (readable from the tee, 4 m from the screen)
  ".fg-style-splash{position:fixed;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:0.6vw;opacity:0;pointer-events:none;z-index:60;text-align:center;text-transform:uppercase;font-family:'Segoe UI','Inter',system-ui,-apple-system,sans-serif;user-select:none;color:#ffffff;background:radial-gradient(ellipse at center,rgba(9,15,24,0.46) 0%,rgba(9,15,24,0.18) 48%,rgba(9,15,24,0) 72%);}",
  ".fg-style-splash-kicker{font-size:clamp(14px,2vw,38px);font-weight:800;letter-spacing:0.32em;margin-right:-0.32em;color:rgba(255,255,255,0.88);text-shadow:0 2px 10px rgba(0,0,0,0.8);}",
  ".fg-style-splash-name{font-size:clamp(56px,14vw,300px);line-height:0.95;font-weight:900;letter-spacing:0.04em;margin-right:-0.04em;white-space:nowrap;text-shadow:0 0.03em 0.02em rgba(0,0,0,0.55),0 0.06em 0.4em rgba(0,0,0,0.6);}",
  ".fg-style-splash.show{animation:fgStyleSplash 1500ms cubic-bezier(0.2,0.8,0.2,1) both;}",
  "@keyframes fgStyleSplash{0%{opacity:0;transform:scale(1.14);}14%{opacity:1;transform:scale(1);}68%{opacity:1;transform:scale(1);}100%{opacity:0;transform:scale(0.985);}}",
  "@media (prefers-reduced-motion:reduce){@keyframes fgStyleSplash{0%{opacity:0;}14%{opacity:1;}68%{opacity:1;}100%{opacity:0;}}}",

  // ── PODIUM MODAL ──
  ".fg-podium-backdrop{position:fixed;inset:0;display:none;align-items:center;justify-content:center;background:rgba(9,15,24,0.82);backdrop-filter:blur(10px);pointer-events:auto;z-index:40;}",
  ".fg-podium-backdrop.open{display:flex;}",
  ".fg-podium-card{width:min(540px,calc(100vw - 32px));padding:24px;border-radius:4px;background:rgba(16,27,38,0.97);border:1px solid rgba(255,255,255,0.20);box-shadow:0 24px 64px rgba(0,0,0,0.7);text-align:center;}",
  ".fg-podium-title{font-size:26px;font-weight:800;margin:0 0 6px;color:#ffffff;}",
  ".fg-podium-sub{font-size:13px;color:#94a3b8;margin:0 0 18px;}",
  ".fg-podium-list{display:flex;flex-direction:column;gap:8px;margin-bottom:20px;}",
  ".fg-podium-row{display:flex;align-items:center;justify-content:space-between;padding:11px 14px;border-radius:2px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.12);font-size:15px;font-weight:700;}",
  ".fg-podium-row.first{background:rgba(30,136,229,0.26);border-color:rgba(96,165,250,0.65);}",
  ".fg-podium-actions{display:flex;justify-content:center;gap:10px;}",
  ".fg-next-btn{all:unset;cursor:pointer;display:inline-flex;align-items:center;gap:8px;padding:10px 20px;border-radius:2px;font-size:13.5px;font-weight:800;color:#ffffff;background:#1e88e5;border:1px solid #60a5fa;}",
  ".fg-next-btn:hover{background:#1976d2;}",
  // ── HOLE-OUT SCORE BANNER: big, projector-legible, across the upper centre when a ball is holed ──
  ".fg-holeout{position:fixed;left:50%;top:19%;transform:translate(-50%,-18px) scale(0.9);opacity:0;display:flex;flex-direction:column;align-items:center;gap:6px;min-width:min(560px,64vw);max-width:min(1100px,86vw);padding:18px 56px 22px;border-radius:10px;background:linear-gradient(180deg,rgba(8,16,26,0.96) 0%,rgba(6,12,20,0.94) 100%);border:4px solid var(--fg-ho-accent,#ffd23f);box-shadow:0 0 0 2px rgba(0,0,0,0.55),0 26px 70px rgba(0,0,0,0.7),0 0 60px var(--fg-ho-glow,rgba(255,210,63,0.45));pointer-events:none;z-index:34;text-align:center;}",
  ".fg-holeout.show{opacity:1;transform:translate(-50%,0) scale(1);}",
  ".fg-holeout.tone-gold{--fg-ho-accent:#ffc928;--fg-ho-glow:rgba(255,201,40,0.55);--fg-ho-term:#ffd84a;}",
  ".fg-holeout.tone-birdie{--fg-ho-accent:#1fe08a;--fg-ho-glow:rgba(31,224,138,0.5);--fg-ho-term:#3dffa6;}",
  ".fg-holeout.tone-par{--fg-ho-accent:#2fd8e6;--fg-ho-glow:rgba(47,216,230,0.42);--fg-ho-term:#ffffff;}",
  ".fg-holeout.tone-bogey{--fg-ho-accent:#ff9f2e;--fg-ho-glow:rgba(255,159,46,0.45);--fg-ho-term:#ffb454;}",
  ".fg-holeout.tone-over{--fg-ho-accent:#ff6b57;--fg-ho-glow:rgba(255,107,87,0.42);--fg-ho-term:#ff8a78;}",
  ".fg-holeout-kind{font-size:clamp(16px,1.6vw,28px);font-weight:900;letter-spacing:0.16em;text-transform:uppercase;color:#ffffff;padding:3px 14px;border-radius:4px;background:rgba(255,255,255,0.14);}",
  ".fg-holeout-kind:empty{display:none;}",
  ".fg-holeout-term{font-size:clamp(60px,8.2vw,150px);font-weight:900;line-height:0.98;letter-spacing:0.02em;color:var(--fg-ho-term,#ffffff);text-transform:uppercase;white-space:nowrap;text-shadow:0 3px 0 rgba(0,0,0,0.65),0 6px 22px rgba(0,0,0,0.7);}",
  ".fg-holeout-player{display:flex;align-items:center;gap:12px;font-size:clamp(24px,2.6vw,46px);font-weight:900;color:#ffffff;line-height:1.1;text-shadow:0 2px 8px rgba(0,0,0,0.7);}",
  ".fg-holeout-dot{width:0.8em;height:0.8em;border-radius:50%;background:var(--fg-ho-player,#ffffff);border:3px solid #ffffff;box-shadow:0 0 14px var(--fg-ho-player,#ffffff);flex:0 0 auto;}",
  ".fg-holeout-detail{display:flex;align-items:center;gap:14px;font-size:clamp(20px,2vw,36px);font-weight:800;color:#ffffff;line-height:1.15;}",
  ".fg-holeout-total{padding:2px 14px;border-radius:6px;background:rgba(255,255,255,0.14);border:2px solid rgba(255,255,255,0.35);font-variant-numeric:tabular-nums;}",
  ".fg-holeout-total small{font-size:0.62em;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;margin-right:8px;color:#dbe7f3;}",
  // ── PREVIOUS-HOLE RESULTS: left, under the player stack, until the first shot of the new hole ──
  ".fg-prevres{position:fixed;left:12px;top:180px;width:min(400px,calc(100vw - 380px));min-width:320px;display:flex;flex-direction:column;border-radius:6px;background:rgba(8,16,26,0.94);border:2px solid rgba(255,210,63,0.85);box-shadow:0 16px 44px rgba(0,0,0,0.65);opacity:0;transform:translateX(-16px);pointer-events:none;z-index:27;overflow:hidden;}",
  ".fg-prevres.show{opacity:1;transform:translateX(0);pointer-events:auto;cursor:pointer;}",
  ".fg-prevres-head{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 12px 9px 14px;background:linear-gradient(90deg,#f5b700 0%,#ffd84a 100%);color:#101820;}",
  ".fg-prevres-title{font-size:clamp(17px,1.45vw,24px);font-weight:900;letter-spacing:0.03em;text-transform:uppercase;white-space:nowrap;}",
  ".fg-prevres-x{all:unset;cursor:pointer;width:28px;height:28px;display:flex;align-items:center;justify-content:center;border-radius:4px;font-size:20px;font-weight:900;color:#101820;background:rgba(16,24,32,0.14);}",
  ".fg-prevres-x:hover{background:rgba(16,24,32,0.28);}",
  ".fg-prevres-cols,.fg-prevres-row{display:grid;grid-template-columns:minmax(0,1fr) auto auto auto;column-gap:12px;align-items:center;padding:7px 14px;}",
  ".fg-prevres-cols{padding-top:8px;padding-bottom:2px;font-size:clamp(11px,0.85vw,14px);font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:#c9d6e4;}",
  ".fg-prevres-cols span:not(:first-child),.fg-prevres-row>span:not(:first-child){text-align:center;}",
  ".fg-prevres-row{border-top:1px solid rgba(255,255,255,0.12);}",
  ".fg-prevres-name{display:flex;align-items:center;gap:9px;font-size:clamp(17px,1.4vw,24px);font-weight:800;color:#ffffff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}",
  ".fg-prevres-dot{width:14px;height:14px;border-radius:50%;flex:0 0 auto;border:2px solid #ffffff;background:var(--fg-pr-color,#ffffff);}",
  ".fg-prevres-strokes{min-width:38px;font-size:clamp(22px,1.9vw,32px);font-weight:900;color:#ffffff;font-variant-numeric:tabular-nums;}",
  ".fg-prevres-badge{min-width:92px;padding:3px 10px;border-radius:4px;font-size:clamp(13px,1.05vw,18px);font-weight:900;letter-spacing:0.03em;text-transform:uppercase;color:#0b1220;background:#ffffff;white-space:nowrap;}",
  ".fg-prevres-badge.tone-gold{background:#ffc928;color:#1a1200;}",
  ".fg-prevres-badge.tone-birdie{background:#1fe08a;color:#03200f;}",
  ".fg-prevres-badge.tone-par{background:#e8f6f8;color:#0b2a30;}",
  ".fg-prevres-badge.tone-bogey{background:#ffb454;color:#241200;}",
  ".fg-prevres-badge.tone-over{background:#ff8a78;color:#2a0703;}",
  ".fg-prevres-total{min-width:46px;font-size:clamp(19px,1.6vw,28px);font-weight:900;color:#ffe27a;font-variant-numeric:tabular-nums;}",
  ".fg-prevres-foot{padding:5px 14px 7px;border-top:1px solid rgba(255,255,255,0.12);font-size:clamp(11px,0.85vw,14px);font-weight:700;color:#c9d6e4;text-align:center;}",
  "@media(max-height:700px){.fg-prevres{min-width:290px}.fg-prevres-row{padding:4px 12px}.fg-holeout{top:16%;padding:12px 36px 14px}}",
].join("\n");

function ensureStyle(): void {
  if (typeof document === "undefined") return;
  const existing = document.getElementById(STYLE_ID);
  if (existing) {
    existing.textContent = BASE_CSS + "\n" + GOLF_HUD_POLISH_CSS;
    return;
  }
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = BASE_CSS + "\n" + GOLF_HUD_POLISH_CSS;
  document.head.appendChild(style);
}

/** Distance left in a player card: whole metres, decimetres under 40 m (as on the green). */
function playerDistHtml(distanceToPinM: number): string {
  const d = Math.max(0, distanceToPinM);
  return d < 40 ? `${d.toFixed(1).replace(".", L(",", "."))}<small>m</small>` : `${Math.round(d)}<small>m</small>`;
}

/** A length in metres to the decimetre, with the decimal mark of the language. */
function metres(m: number): string {
  return L(m.toFixed(1).replace(".", ","), m.toFixed(1));
}

function compassDirection(rad: number): string {
  const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  const deg = (((rad * 180) / Math.PI) % 360 + 360) % 360;
  return dirs[Math.round(deg / 45) % 8] ?? "N";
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
  private playerStripEl: HTMLDivElement | null = null;
  private turnBanner: HTMLDivElement | null = null;
  private calloutEl: HTMLDivElement | null = null;
  private commentEl: HTMLDivElement | null = null;
  private pinBeaconEl: HTMLDivElement | null = null;
  private pinBeaconDistEl: HTMLDivElement | null = null;
  private pinBeaconElevEl: HTMLDivElement | null = null;
  private pinBeaconKey = "";
  private layoutAt = -Infinity;
  private layoutSaved = new Map<HTMLElement, Map<string, [string, string]>>();

  private layoutStyle(el: HTMLElement | null, prop: string, value: string): void {
    if (!el) return;
    let saved = this.layoutSaved.get(el);
    if (!saved) { saved = new Map(); this.layoutSaved.set(el, saved); }
    if (!saved.has(prop)) saved.set(prop, [el.style.getPropertyValue(prop), el.style.getPropertyPriority(prop)]);
    if (el.style.getPropertyValue(prop) !== value) el.style.setProperty(prop, value, "important");
  }

  /** Keep Ball Data between the hole header and the minimap, and the bottom bars clear of each other. */
  layoutGolfHud(force = false): void {
    if (typeof document === "undefined" || !this.root || !this.root.isConnected) return;
    const now = performance.now();
    if (!force && now - this.layoutAt < 150) return;
    this.layoutAt = now;
    const W = window.innerWidth, H = window.innerHeight;
    this.updateGolfPresentation();
    const visible = (el: HTMLElement | null): el is HTMLElement => {
      if (!el || !el.isConnected) return false;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) {
        // fixed elements can still be hidden by display:none; try children below
      }
      for (let e: HTMLElement | null = el; e; e = e.parentElement) {
        const st = getComputedStyle(e);
        if (st.display === "none" || st.visibility === "hidden") return false;
      }
      return r.width > 0 && r.height > 0;
    };
    const px = (n: number) => Math.round(n) + "px";
    const set = (el: HTMLElement | null, prop: string, value: string) => this.layoutStyle(el, prop, value);

    const dock = this.rightColEl;
    const map = document.querySelector<HTMLElement>(".gmm-card");
    const header = this.root.querySelector<HTMLElement>(".fg-top-right");
    if (dock) {
      set(dock, "display", "flex");
      set(dock, "visibility", "visible");
      if (!isKidsMode() && !this.ballDataExpanded) {
        this.ballDataExpanded = true;
        this.renderTelemetryColumns(this.lastShot);
      }
      let top = visible(header) ? Math.ceil(header.getBoundingClientRect().bottom + 6) : 64;
      if (isKidsMode()) {
        // Kids: Ball Data sits in the top bar just right of Meny (same place as the train games), collapsed or open.
        const menu = document.querySelector<HTMLElement>(".fg-menu-btn");
        const mr = menu && visible(menu) ? menu.getBoundingClientRect() : null;
        set(dock, "left", px(mr ? mr.right + 14 : 190));
        set(dock, "right", "auto");
        set(dock, "bottom", "auto");
        top = mr ? Math.round(this.ballDataExpanded ? mr.bottom + 12 : mr.top + (mr.height - (dock.getBoundingClientRect().height || 64)) / 2) : 18;
      } else {
        // back from Kids: drop the inline left placement so the adult panel sits at the right edge again
        set(dock, "left", "auto");
        set(dock, "right", "");
      }
      dock.classList.toggle("fg-bd-open", isKidsMode() && this.ballDataExpanded);
      set(dock, "top", px(top));

      if (this.dockGridEl && !isKidsMode()) {
        // Primary values span the whole grid. Secondary and putting rows
        // use different heights and spans. Measure the actual row bottoms.
        const grid = this.dockGridEl;
        const start = grid.getBoundingClientRect().top;
        const ends = [...grid.querySelectorAll<HTMLElement>(".fg-vtile")].map((tile) =>
          Math.ceil(tile.getBoundingClientRect().bottom - start + grid.scrollTop));
        const needed = Math.max(0, ...ends) + 2;
        const wrap = map?.querySelector<HTMLElement>(".gmm-canvas-wrap");
        if (wrap && visible(map) && wrap.offsetHeight > 0) {
          const chrome = map.offsetHeight - wrap.offsetHeight;
          const available = H - start - needed - chrome - 32;
          // Leave a useful map below the data even on short screens.
          const ideal = Math.min(H * 0.44, wrap.offsetWidth * 1.25);
          set(wrap, "max-height", px(Math.max(120, Math.min(ideal, available))));
        }
        const bottom = visible(map) ? map.getBoundingClientRect().top - 12 : H - 12;
        const available = Math.floor(bottom - start);
        const complete = ends.filter((end) => end + 2 <= available);
        const limit = needed <= available ? needed : Math.max(40, ...complete) + 2;
        set(grid, "max-height", px(limit));
        set(grid, "overflow-y", "auto");
      }
      if (this.dockSettingsEl) {
        const d = dock.getBoundingClientRect();
        // settings open beside Ball Data, to its left, so they never cover the minimap
        set(this.dockSettingsEl, "top", "0px");
        set(this.dockSettingsEl, "right", px(d.width + 8));
        set(this.dockSettingsEl, "width", px(Math.min(300, Math.max(160, d.left - 20))));
        set(this.dockSettingsEl, "max-height", px(Math.max(120, H - top - 12)));
      }
      dock.classList.toggle("collapsed", !this.ballDataExpanded);
      if (isKidsMode() && this.ballDataExpanded) {
        // Opened kids Ball Data: from under its button down to the aim arrows, never into them.
        const arrows = [...document.querySelectorAll<HTMLElement>(".fg-aim-btn")].filter((a) => visible(a));
        const arrowTop = arrows.length ? Math.min(...arrows.map((a) => a.getBoundingClientRect().top)) : H - 12;
        const dTop = dock.getBoundingClientRect().top;
        const room = Math.max(120, arrowTop - 12 - dTop);
        set(dock, "max-height", px(room));
        if (this.dockGridEl) {
          const head = dock.querySelector<HTMLElement>(".fg-dock-bar");
          set(this.dockGridEl, "max-height", px(Math.max(60, room - (head ? head.getBoundingClientRect().height : 44) - 4)));
          set(this.dockGridEl, "overflow-y", "auto");
        }
      } else {
        set(dock, "max-height", "");
      }
      // Reserved zones: the kids instruction banner and the call-out move right of an open Ball Data panel.
      const zoneRight = isKidsMode() && this.ballDataExpanded ? dock.getBoundingClientRect().right + 12 : 0;
      // Adult: the call-out stays between the player strip and the hole card.
      const callout = this.root.querySelector<HTMLElement>(".fg-callout");
      if (!isKidsMode() && callout) {
        set(callout, "left", "");
        const chip = this.root.querySelector<HTMLElement>(".fg-player-strip");
        const card = this.root.querySelector<HTMLElement>(".fg-hole-card");
        const lo = chip && visible(chip) ? chip.getBoundingClientRect().right + 10 : 12;
        const hi = card && visible(card) ? card.getBoundingClientRect().left - 10 : W - 12;
        const cw = callout.getBoundingClientRect().width;
        if (hi - lo >= cw) {
          const cx = Math.min(Math.max(W / 2, lo + cw / 2), hi - cw / 2);
          if (Math.abs(cx - W / 2) > 0.5) set(callout, "left", px(cx));
        }
      }
      for (const el of [this.kidsGuideEl, callout]) {
        if (!isKidsMode()) continue;
        if (!el) continue;
        if (zoneRight > 0) {
          set(el, "left", px(Math.max(W / 2, zoneRight + (el.getBoundingClientRect().width || 0) / 2)));
        } else {
          set(el, "left", "");
        }
      }
    }

    // Bottom: club/hand on the left, minimap on the right; global bars in between.
    const club = this.root.querySelector<HTMLElement>(".fg-bottom-left");
    const left = visible(club) ? Math.ceil(club.getBoundingClientRect().right + 10) : 12;
    const right = visible(map) ? Math.floor(map.getBoundingClientRect().left - 10) : W - 12;
    const avail = Math.max(120, right - left);
    const controls = document.querySelector<HTMLElement>("#ui .controls");
    const topbar = document.querySelector<HTMLElement>("#ui .topbar");
    const sim = document.querySelector<HTMLElement>(".sim-status");

    let bottom = 10;
    if (visible(controls)) {
      set(controls, "left", px(left));
      set(controls, "right", px(W - right));
      set(controls, "transform", "none");
      set(controls, "width", "auto");
      set(controls, "max-width", px(avail));
      set(controls, "flex-wrap", "wrap");
      set(controls, "justify-content", "center");
      set(controls, "box-sizing", "border-box");
      set(controls, "bottom", px(bottom));
      bottom += Math.ceil(controls.getBoundingClientRect().height) + 6;
    }
    const simOn = visible(sim);
    const barOn = visible(topbar);
    if (barOn) {
      set(topbar, "left", px(left));
      set(topbar, "right", "auto");
      set(topbar, "max-width", px(avail));
      set(topbar, "flex-wrap", "wrap");
      set(topbar, "box-sizing", "border-box");
      set(topbar, "bottom", px(bottom));
    }
    if (simOn) {
      set(sim, "right", "auto");
      set(sim, "top", "auto");
      set(sim, "max-width", px(avail));
      set(sim, "box-sizing", "border-box");
    }
    if (barOn && simOn) {
      const bw = topbar.getBoundingClientRect().width;
      const sw = sim.getBoundingClientRect().width;
      if (bw + sw + 8 <= avail) {
        set(sim, "left", px(Math.ceil(left + bw + 8)));
        set(sim, "bottom", px(bottom));
        bottom += Math.ceil(Math.max(topbar.getBoundingClientRect().height, sim.getBoundingClientRect().height)) + 6;
      } else {
        bottom += Math.ceil(topbar.getBoundingClientRect().height) + 6;
        set(sim, "left", px(left));
        set(sim, "bottom", px(bottom));
        bottom += Math.ceil(sim.getBoundingClientRect().height) + 6;
      }
    } else if (barOn) {
      bottom += Math.ceil(topbar.getBoundingClientRect().height) + 6;
    } else if (simOn) {
      set(sim, "left", px(left));
      set(sim, "bottom", px(bottom));
      bottom += Math.ceil(sim.getBoundingClientRect().height) + 6;
    }

    const putt = this.root.querySelector<HTMLElement>(".fg-putt");
    if (putt) {
      set(putt, "bottom", px(bottom));
      if (isKidsMode()) {
        set(putt, "left", px(W / 2));
        set(putt, "transform", "translateX(-50%)");
        set(putt, "bottom", px(140));
      } else set(putt, "left", px(left));
      set(putt, "max-width", px(avail));
      set(putt, "flex-wrap", "wrap");
    }
    const aim = this.root.querySelector<HTMLElement>(".fg-aim-arrows");
    if (aim) {
      const half = aim.offsetWidth / 2 + 8;
      const centre = right - left >= 2 * half ? Math.max(left + half, Math.min(W / 2, right - half)) : (left + right) / 2;
      set(aim, "left", px(centre));
      set(aim, "bottom", px(Math.max(18, bottom + 4)));
      // Keep the aiming arrows clear of the putting panel, which widens in Kids mode.
      if (visible(putt) && visible(aim)) {
        const a = aim.getBoundingClientRect(), p = putt.getBoundingClientRect();
        if (a.left < p.right + 8 && a.right > p.left - 8 && a.top < p.bottom + 8 && a.bottom > p.top - 8) {
          set(aim, "bottom", px(Math.ceil(H - p.top + 8)));
        }
      }
    }
    const pill = this.root.querySelector<HTMLElement>(".fg-shotopt-pill");
    if (pill) {
      // Sit above the club box and, on the green, above the putting panel.
      let pillBottom = bottom + 6;
      if (visible(putt)) pillBottom = Math.max(pillBottom, H - putt.getBoundingClientRect().top + 6);
      set(pill, "left", px(left));
      set(pill, "bottom", px(pillBottom));
    }
    const comment = this.root.querySelector<HTMLElement>(".fg-comment");
    if (comment) {
      const aimTop = visible(aim) ? H - aim.getBoundingClientRect().top : bottom;
      // Keep the message pill above the aim arrows (and their decorative chevrons).
      set(comment, "bottom", px(Math.ceil(Math.max(H * 0.15, aimTop + 44))));
    }
    const opts = this.root.querySelector<HTMLElement>(".fg-shotopt");
    if (opts) set(opts, "bottom", px(Math.max(168, bottom + 48)));

    this.panelCache = null;
  }

  /** Keep cinematic flyover and Kids styling limited to this golf course. */
  private updateGolfPresentation(): void {
    const root = this.root;
    if (!root) return;
    const kids = isKidsMode();
    const b = document.body.classList;
    if (!b.contains("fg-golf")) b.add("fg-golf");
    const debug = new URLSearchParams(location.search).get("debug") === "1";
    if (b.contains("fg-golf-debug") !== debug) b.toggle("fg-golf-debug", debug);
    if (b.contains("fg-golf-kids") !== kids) b.toggle("fg-golf-kids", kids);
    if (b.contains("fg-golf-fly") !== this.flyoverActive) b.toggle("fg-golf-fly", this.flyoverActive);
    const ending = this.flyoverActive && this.flyoverEnding;
    if (b.contains("fg-golf-fly-end") !== ending) b.toggle("fg-golf-fly-end", ending);
    if (this.hudKidsStyle !== kids) {
      this.hudKidsStyle = kids;
      this.pinBeaconKey = "";
    }
    if (!this.flySkipEl) {
      const skip = document.createElement("button");
      skip.type = "button";
      skip.className = "fg-fly-skip";
      for (const ev of ["pointerdown", "mousedown", "touchstart"]) skip.addEventListener(ev, (e) => e.stopPropagation());
      skip.addEventListener("click", (e) => {
        e.stopPropagation();
        skip.blur();
        if (this.flyoverActive) this.callbacks.onFlyover?.();
      });
      root.appendChild(skip);
      this.flySkipEl = skip;
    }
    const skipText = kids ? L("⛳ Till bollen igen", "⛳ Back to my ball") : L("Tillbaka till bollen (O / Esc)", "Back to ball (O / Esc)");
    if (this.flySkipEl.textContent !== skipText) this.flySkipEl.textContent = skipText;

    if (!this.kidsGuideEl) {
      const guide = document.createElement("div");
      guide.className = "fg-kids-guide";
      root.appendChild(guide);
      this.kidsGuideEl = guide;
    }
    if (kids) {
      let icon = "⛳", title = L("Sikta på flaggan!", "Aim for the flag!"), detail = L("Använd pilarna för att sikta.", "Use the arrows to aim.");
      const player = root.querySelector<HTMLElement>(".fg-player-chip.active");
      const holing = player?.querySelector(".fg-p-dist")?.textContent;
      if (this.flyoverActive) {
        icon = ending ? "⛳" : "🌳";
        title = ending ? L("Där är flaggan!", "There is the flag!") : L("Titta på hela hålet!", "Look at the whole hole!");
        detail = ending ? L("Snart är det din tur att slå.", "Soon it is your turn to play.") : L("Se var vattnet och bunkrarna finns.", "See where the water and bunkers are.");
      } else if (holing === L("I HÅL", "HOLED")) {
        icon = "⭐"; title = L("I hål! Bra jobbat!", "In the hole! Well done!");
        detail = L("Nu väntar nästa hål.", "The next hole is waiting.");
      } else if (this.lastPutt) {
        icon = "🎯"; title = L("Dags att putta!", "Time to putt!");
        detail = L("Rulla bollen försiktigt mot hålet.", "Roll the ball gently towards the hole.");
      }
      const html = '<span class="fg-kids-guide-icon" aria-hidden="true">' + icon + '</span><div><strong>' + title + '</strong><span>' + detail + '</span></div>';
      if (this.kidsGuideEl.innerHTML !== html) this.kidsGuideEl.innerHTML = html;
      // Kids goal pill: centred at the top, like the goal pill in the other kids games.
      this.kidsGuideEl.style.position = "fixed";
      this.kidsGuideEl.style.left = "50%";
      this.kidsGuideEl.style.right = "auto";
      this.kidsGuideEl.style.transform = "translateX(-50%)";
      if (this.kidsGuideEl.style.top !== "18px") this.kidsGuideEl.style.top = "18px";
    }
  }

  setFlyoverEnding(ending: boolean): void {
    if (this.flyoverEnding === ending) return;
    this.flyoverEnding = ending;
    this.layoutGolfHud(true);
  }

  private restoreGolfLayout(): void {
    for (const [el, props] of this.layoutSaved) {
      for (const [prop, [value, priority]] of props) {
        if (value) el.style.setProperty(prop, value, priority);
        else el.style.removeProperty(prop);
      }
    }
    this.layoutSaved.clear();
  }

  private pinCardW = 80;
  private fadeEl: HTMLDivElement | null = null;
  private pinCardH = 62;
  private panelCache: HudRect[] | null = null;
  private panelCacheAt = 0;
  private panelCacheW = 0;
  private panelCacheH = 0;
  private commentTimer: number | null = null;
  private styleSplashEl: HTMLDivElement | null = null;
  private rendererBadgeWatch: MutationObserver | null = null;
  private tbMulliganBtn: HTMLButtonElement | null = null;
  private tbFlyoverBtn: HTMLButtonElement | null = null;
  private extraMenuEl: HTMLDivElement | null = null;
  private dynamics: BallDynamics = { gravity: "normal", assist: 1, boostPct: 100 };
  private flyoverActive = false;
  private flyoverEnding = false;
  private flySkipEl: HTMLButtonElement | null = null;
  private kidsGuideEl: HTMLDivElement | null = null;
  private hudKidsStyle: boolean | null = null;
  private lastFlyoverKeyAt = -Infinity;
  private flyoverKeyHeld = false;
  private canMulligan = false;
  private mulliganCount = 0;
  private tbQuickStyleBtn: HTMLButtonElement | null = null;
  private menuMulliganBtn: HTMLButtonElement | null = null;
  private shotOptPill: HTMLButtonElement | null = null;
  private shotOptPillLbl: HTMLSpanElement | null = null;
  private shotOptCard: HTMLDivElement | null = null;
  private shotOptAvailable = false;
  private shotOptHazard: ShotOptionHazard = null;
  private menuShotOptBtn: HTMLButtonElement | null = null;
  private resumeBtn: HTMLButtonElement | null = null;
  private restartBtn: HTMLButtonElement | null = null;
  private backBtn: HTMLButtonElement | null = null;
  private menuCourseEl: HTMLDivElement | null = null;
  private menuSubEl: HTMLDivElement | null = null;
  private holeSecLbl: HTMLDivElement | null = null;
  private playerSecLbl: HTMLDivElement | null = null;
  private styleSecLbl: HTMLDivElement | null = null;
  private holeNumEl: HTMLDivElement | null = null;
  private holeCourseEl: HTMLDivElement | null = null;
  private holeParEl: HTMLSpanElement | null = null;
  private holeDistEl: HTMLSpanElement | null = null;
  private windSpeedEl: HTMLDivElement | null = null;
  private windArrowEl: HTMLSpanElement | null = null;
  private windDirEl: HTMLDivElement | null = null;
  private leftColEl: HTMLDivElement | null = null;
  private rightColEl: HTMLDivElement | null = null;
  private clubValEl: HTMLDivElement | null = null;
  private clubLblEl: HTMLDivElement | null = null;
  private handValEl: HTMLDivElement | null = null;
  private handTileEl: HTMLButtonElement | null = null;
  private handedness: "RH" | "LH" = "RH";
  private handCarryPct = 100;
  private activePlayerIndex = 0;
  private quickTools: [HTMLButtonElement, string, string][] = [];
  private quickToolsLbl: HTMLDivElement | null = null;
  private playerHud: { distanceToPinM: number; holeStroke: number; holed: boolean }[] = [];
  private rangeModeBtn: HTMLButtonElement | null = null;
  private scorecardBtn: HTMLButtonElement | null = null;
  private pgaScorecard: GolfScorecardModal | null = null;
  private cartoonBtn: HTMLButtonElement | null = null;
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
  /** A shot has landed on this hole: Ball Data stays full size and keeps the last values while aiming. */
  private shotSeen = false;
  private lastWind: { wind: GolfWindState; aimHeading: number } | null = null;
  private lastPutt: PuttInfo | null = null;
  private puttEl: HTMLDivElement | null = null;
  private pickerPage = 0;
  private turnTimer: number | null = null;
  private calloutTimer: number | null = null;
  private unsubLocale: () => void = () => {};
  private unsubProfile: () => void = () => {};
  private showShotDetails = false;
  private ballDataExpanded = !isKidsMode() || FantasyHud.savedKidsBallDataOpen();
  private dockHeadEl: HTMLButtonElement | null = null;
  private static savedKidsBallDataOpen(): boolean {
    try { return localStorage.getItem("swingworld.ballData.kidsOpen") === "1"; } catch { return false; }
  }
  private dockGridEl: HTMLElement | null = null;
  private dockGearEl: HTMLButtonElement | null = null;
  private dockSettingsEl: HTMLElement | null = null;
  private dockSettingsOpen = false;
  private unsubBallPrefs: () => void = () => {};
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
      this.renderTelemetryColumns(this.lastShot);
      this.setPutting(this.lastPutt);
      this.syncMenuLabels();
      if (this.holeOutEl?.classList.contains("show")) this.renderHoleOutBanner();
      if (this.prevResModel) this.renderPreviousHoleResults();
    });
    this.unsubProfile = onPlayerProfileChange((profile) => {
      this.ballDataExpanded = profile !== "kids" || FantasyHud.savedKidsBallDataOpen();
      this.setDockSettingsOpen(false);
      this.renderTelemetryColumns(this.lastShot);
      this.syncMenuPrefs();
    });
  }

  private cycleQuickStyle(): void {
    if (!this.callbacks.onSetVisualStyle) return;
    if (this.visualStyle === "realistic" && this.season === "summer") {
      this.callbacks.onSetSeason?.("autumn");
      this.callbacks.onSetVisualStyle("realistic");
    } else if (this.visualStyle === "realistic" && this.season === "autumn") {
      this.callbacks.onSetVisualStyle("cartoon");
    } else if (this.visualStyle === "cartoon") {
      this.callbacks.onSetVisualStyle("block");
    } else {
      this.callbacks.onSetSeason?.("summer");
      this.callbacks.onSetVisualStyle("realistic");
    }
    // (the look is read back after the switch: it names what is on screen now, not what was asked for)
    this.showStyleSplash();
  }

  /** The name of the look now on screen, as on its button in the menu. */
  private styleName(): string {
    if (this.visualStyle === "cartoon") return L("Tecknat", "Cartoon");
    if (this.visualStyle === "block") return "Block";
    return this.season === "autumn" ? L("Höst", "Autumn") : L("Sommar", "Summer");
  }

  /** QUICK STYLE steps blind through the looks: say which one it landed on, large, for a moment. */
  private showStyleSplash(): void {
    const el = this.styleSplashEl;
    if (!el) return;
    el.replaceChildren();
    const kicker = document.createElement("div");
    kicker.className = "fg-style-splash-kicker";
    kicker.textContent = L("Grafikstil", "Course Style");
    const name = document.createElement("div");
    name.className = "fg-style-splash-name";
    name.textContent = this.styleName();
    el.append(kicker, name);
    el.dataset.courseLook = this.visualStyle === "realistic" ? this.season : this.visualStyle;
    // a second press while the name is still up starts it over with the new name
    el.classList.remove("show");
    void el.offsetWidth;
    el.classList.add("show");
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

    // ── 1. TOP-LEFT: Horizontal 6-Icon Toolbar ──
    const topLeft = document.createElement("div");
    topLeft.className = "fg-top-left";
    topLeft.dataset.fgToolbar = "1";
    for (const ev of ["pointerdown", "mousedown", "click", "touchstart"]) {
      topLeft.addEventListener(ev, (e) => e.stopPropagation());
    }

    const mkTb = (ico: string, title: string, onClick: () => void, extraCls = ""): HTMLButtonElement => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "fg-tb-btn" + (extraCls ? " " + extraCls : "");
      b.innerHTML = ico;
      b.title = title;
      b.setAttribute("aria-label", title);
      b.onclick = (e) => {
        e.stopPropagation();
        b.blur();
        onClick();
      };
      return b;
    };

    const tbBack = mkTb(
      '<span style="font-size:17px;font-weight:800;line-height:1">←</span>',
      L("Tillbaka till meny", "Back to Menu"),
      () => this.callbacks.onExitMenu(),
    );
    tbBack.dataset.fgBack = "1";

    const tbScorecard = mkTb(ICO_CLIPBOARD, L("Scorekort", "Scorecard"), () => this.toggleScorecard());
    tbScorecard.dataset.fgScorecard = "1";

    const tbAimPin = mkTb(ICO_TARGET_RINGS, L("Sikta mot flagga", "Aim at Pin"), () => {
      this.callbacks.onAimToPin?.();
    });
    tbAimPin.dataset.fgAimPin = "1";

    const tbHolePick = mkTb(ICO_PIN_FLAG, L("Välj hål", "Hole Select"), () => {
      if (this.lastSession) this.pickerPage = this.lastSession.currentHole >= 9 ? 1 : 0;
      this.holePanel?.classList.toggle("open");
      if (this.lastSession) this.renderHoleGrid(this.lastSession);
    });
    tbHolePick.dataset.fgHolePicker = "1";

    const tbCamera = mkTb(ICO_CAMERA, L("Byt kamera", "Cycle Camera"), () => {
      this.callbacks.onCycleCamera?.();
    });
    tbCamera.dataset.fgCamera = "1";

    const tbFlyover = mkTb(ICO_FLYOVER, L("Överflygning (O)", "Flyover (O)"), () => {
      this.callbacks.onFlyover?.();
    });
    tbFlyover.dataset.fgFlyover = "1";
    this.tbFlyoverBtn = tbFlyover;

    const tbBall = mkTb(ICO_BALL, L("Boll: slå om, droppa, flytta, plocka upp", "Ball: mulligan, drop, move, pick up"), () => {
      this.setMenuOpen?.(true);
      this.extraMenuEl?.querySelector('[data-fg-sec="ball"]')?.scrollIntoView({ block: "nearest" });
    });
    tbBall.dataset.fgBall = "1";

    const tbMulligan = mkTb(ICO_UNDO, L("Mulligan (Slå om)", "Mulligan"), () => {
      this.callbacks.onMulligan?.();
    });
    tbMulligan.dataset.mulligan = "1";
    tbMulligan.disabled = true;
    this.tbMulliganBtn = tbMulligan;

    const tbStyle = mkTb(
      L("BYT<br>STIL", "QUICK<br>STYLE"),
      L("Byt grafikstil", "Cycle Course Style"),
      () => this.cycleQuickStyle(),
      "wide",
    );
    tbStyle.dataset.fgQuickStyle = "1";
    this.tbQuickStyleBtn = tbStyle;

    // Clean top-left bar: only ← (back) and BYT STIL stay out while debugging; every other
    // tool lives in the in-round menu under "Snabbverktyg" (see below).
    topLeft.append(tbBack);
    // (a course with one look only — the Block World — has no style to change)
    if (this.callbacks.onSetVisualStyle) topLeft.append(tbStyle);
    this.quickTools = [
      [tbScorecard, "Scorekort", "Scorecard"],
      [tbAimPin, "Sikta mot flagga", "Aim at pin"],
      [tbHolePick, "Välj hål", "Hole select"],
      [tbCamera, "Byt kamera", "Camera"],
    ];
    if (this.callbacks.onFlyover) this.quickTools.push([tbFlyover, "Överflygning", "Flyover"]);
    if (this.callbacks.onBallAction) this.quickTools.push([tbBall, "Boll", "Ball"]);
    this.quickTools.push([tbMulligan, "Mulligan", "Mulligan"]);
    if (this.callbacks.onToggleGreenGrid) {
      const tbGrid = mkTb(ICO_GRID_MENU, L("Greengrid (G)", "Green grid (G)"), () => this.callbacks.onToggleGreenGrid?.());
      tbGrid.dataset.fgGreenGrid = "1";
      this.quickTools.push([tbGrid, "Greengrid", "Green grid"]);
    }

    // Which renderer draws the course: Unreal HQ behind the HUD, or this page's Three.js.
    const badge = document.createElement("div");
    badge.className = "fg-renderer-badge";
    badge.dataset.fgRenderer = "1";
    badge.setAttribute("role", "status");
    const badgeDot = document.createElement("span");
    badgeDot.className = "fg-renderer-dot";
    const badgeText = document.createElement("span");
    badge.append(badgeDot, badgeText);
    const syncBadge = () => {
      const unreal = document.documentElement.classList.contains("hq-overlay-active");
      badge.classList.toggle("unreal", unreal);
      badge.classList.toggle("web", !unreal);
      badgeText.textContent = unreal ? "" : "WEB 3D";
      badge.style.display = unreal ? "none" : "";
      badge.title = unreal
        ? L("Banan ritas av Swingworld", "The course is drawn by Swingworld")
        : L("Banan ritas av webbens 3D", "The course is drawn by the web 3D");
    };
    syncBadge();
    this.rendererBadgeWatch?.disconnect();
    this.rendererBadgeWatch = new MutationObserver(syncBadge);
    this.rendererBadgeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    topLeft.appendChild(badge);
    root.appendChild(topLeft);
    // Floating pin distance & elevation beacon (shown in UNREAL HQ where #view is transparent)
    const pinBeacon = document.createElement("div");
    pinBeacon.className = "fg-pin-beacon";
    pinBeacon.dataset.fgPinBeacon = "1";
    const pinCard = document.createElement("div");
    pinCard.className = "fg-pin-beacon-card";
    const pinDist = document.createElement("div");
    pinDist.className = "fg-pin-beacon-dist";
    const pinElev = document.createElement("div");
    pinElev.className = "fg-pin-beacon-elev";
    const pinPtr = document.createElement("div");
    pinPtr.className = "fg-pin-beacon-ptr";
    pinCard.append(pinDist, pinElev);
    const pinDir = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    pinDir.setAttribute("class", "fg-pin-dir");
    pinDir.setAttribute("viewBox", "0 0 18 18");
    pinDir.setAttribute("aria-hidden", "true");
    pinDir.innerHTML = '<path d="M17 9 2 1.5 5.5 9 2 16.5Z" fill="#ffffff" stroke="#0b0f14" stroke-width="1.2" stroke-linejoin="round"/>';
    pinBeacon.append(pinCard, pinPtr, pinDir as unknown as Node);
    root.appendChild(pinBeacon);
    this.pinBeaconEl = pinBeacon;
    this.pinBeaconDistEl = pinDist;
    this.pinBeaconElevEl = pinElev;
    this.pinBeaconKey = "";

    // ── 2. TOP-CENTER: Wind Widget ──
    const topCenter = document.createElement("div");
    topCenter.className = "fg-top-center fg-wind-hidden";
    topCenter.dataset.fgWind = "1";

    const windSpeedEl = document.createElement("div");
    windSpeedEl.className = "fg-wind-box left";
    windSpeedEl.textContent = "0.0 m/s";

    const windCircle = document.createElement("div");
    windCircle.className = "fg-wind-circle";
    const windArrowEl = document.createElement("span");
    windArrowEl.className = "fg-wind-arrow";
    windArrowEl.innerHTML = ICO_WIND_DART;
    windCircle.appendChild(windArrowEl);

    const windDirEl = document.createElement("div");
    windDirEl.className = "fg-wind-box right";
    windDirEl.textContent = "—";

    topCenter.append(windSpeedEl, windCircle, windDirEl);
    this.windSpeedEl = windSpeedEl;
    this.windArrowEl = windArrowEl;
    this.windDirEl = windDirEl;
    root.appendChild(topCenter);

    // ── 3. TOP-RIGHT: White Hole Square + Course Card + 4-Dot Grid Menu ──
    const topRight = document.createElement("div");
    topRight.className = "fg-top-right";
    for (const ev of ["pointerdown", "mousedown", "click", "touchstart"]) {
      topRight.addEventListener(ev, (e) => e.stopPropagation());
    }

    const trRow = document.createElement("div");
    trRow.className = "fg-tr-row";

    const holeCard = document.createElement("div");
    holeCard.className = "fg-hole-card";
    holeCard.dataset.fgHolePill = "1";

    const holeNumEl = document.createElement("div");
    holeNumEl.className = "fg-hole-num";
    holeNumEl.textContent = "1";

    const holeMeta = document.createElement("div");
    holeMeta.className = "fg-hole-meta";

    const holeCourseEl = document.createElement("div");
    holeCourseEl.className = "fg-hole-course";
    holeCourseEl.textContent = L(this.theme.titleSv, this.theme.titleEn);

    const holeSub = document.createElement("div");
    holeSub.className = "fg-hole-sub";
    const holeParEl = document.createElement("span");
    holeParEl.textContent = "PAR 4";
    const holeDistEl = document.createElement("span");
    holeDistEl.textContent = "0 M";
    holeDistEl.className = "fg-hole-dist";
    holeSub.append(holeParEl, holeDistEl);

    holeMeta.append(holeCourseEl, holeSub);
    holeCard.append(holeNumEl, holeMeta);

    const menuBtn = document.createElement("button");
    menuBtn.type = "button";
    menuBtn.className = "fg-menu-btn";
    menuBtn.dataset.fgMenu = "1";
    menuBtn.innerHTML = ICO_GRID_MENU + '<span class="fg-menu-btn-lbl">' + L("Meny", "Menu") + "</span>";
    menuBtn.title = L("Meny", "Menu");
    menuBtn.setAttribute("aria-label", L("Meny", "Menu"));
    menuBtn.setAttribute("aria-expanded", "false");

    const menuPanel = document.createElement("div");
    menuPanel.className = "fg-menu-panel";
    menuPanel.dataset.fgMenuPanel = "1";
    for (const ev of ["pointerdown", "mousedown", "click", "touchstart"]) {
      menuPanel.addEventListener(ev, (e) => e.stopPropagation());
    }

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

    const sig = this.menuAbort.signal;
    document.addEventListener(
      "pointerdown",
      (e) => {
        const t = e.target as Node | null;
        if (!t) return;
        if (menuPanel.classList.contains("open") && !topRight.contains(t) && !menuPanel.contains(t) && !this.holePanel?.contains(t)) {
          setMenuOpen(false);
        }
        if (this.holePanel?.classList.contains("open") && !this.holePanel.contains(t) && !topLeft.contains(t) && !menuPanel.contains(t)) {
          this.holePanel.classList.remove("open");
        }
      },
      { signal: sig, capture: true },
    );
    document.addEventListener(
      "keydown",
      (e) => {
        if ((e.key === "o" || e.key === "O") && !e.metaKey && !e.ctrlKey && !e.altKey && this.callbacks.onFlyover) {
          const el = e.target as HTMLElement | null;
          if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)) return;
          e.stopPropagation();
          // A held O repeats keydown: each repeat toggled the flyover on and off again, so the view
          // jumped back and forth (it looked like blinking in Unreal HQ). One press, one toggle.
          if (e.repeat || this.flyoverKeyHeld) return;
          this.flyoverKeyHeld = true;
          const now = performance.now();
          if (now - this.lastFlyoverKeyAt < 180) return;
          this.lastFlyoverKeyAt = now;
          this.callbacks.onFlyover();
          return;
        }
        if ((e.key === "v" || e.key === "V") && !e.metaKey && !e.ctrlKey && !e.altKey && this.callbacks.onCycleCamera) {
          const el = e.target as HTMLElement | null;
          if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable)) return;
          e.stopPropagation();
          if (e.repeat) return;
          this.callbacks.onCycleCamera();
          return;
        }
        if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && !e.metaKey && !e.ctrlKey && !e.altKey && this.callbacks.onNudgeAim) {
          const el = e.target as HTMLElement | null;
          if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable)) return;
          e.preventDefault();
          e.stopPropagation();
          this.callbacks.onNudgeAim(e.key === "ArrowLeft" ? -1 : 1);
          return;
        }
        if ((e.key === "g" || e.key === "G") && !e.metaKey && !e.ctrlKey && !e.altKey && this.callbacks.onToggleGreenGrid) {
          const el = e.target as HTMLElement | null;
          if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable)) return;
          e.stopPropagation();
          if (e.repeat) return;
          this.callbacks.onToggleGreenGrid();
          return;
        }
        // For whoever is at the keyboard: M takes a mulligan; C, S or Tab shows the scorecard
        if ((e.key === "m" || e.key === "M" || e.key === "c" || e.key === "C" || e.key === "s" || e.key === "S" || e.key === "Tab") && !e.metaKey && !e.ctrlKey && !e.altKey) {
          const el = e.target as HTMLElement | null;
          if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable)) return;
          if (e.key === "Tab") e.preventDefault();
          e.stopPropagation();
          if (e.repeat) return;
          if (e.key === "m" || e.key === "M") this.callbacks.onMulligan?.();
          else this.toggleScorecard();
          return;
        }
        // U (or Backspace) opens / closes the Shot Options card once a shot has been played
        if ((e.key === "u" || e.key === "U" || e.key === "Backspace") && !e.metaKey && !e.ctrlKey && !e.altKey && this.callbacks.onShotOption) {
          const el = e.target as HTMLElement | null;
          if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable)) return;
          if (!this.shotOptAvailable && !this.isShotOptionsOpen()) return;
          e.preventDefault();
          // (Backspace otherwise restarts the round: see core/input.ts)
          e.stopPropagation();
          if (e.repeat) return;
          this.toggleShotOptions();
          return;
        }
        if (e.key === "Escape" && this.isShotOptionsOpen()) {
          e.stopPropagation();
          this.chooseShotOption("continue");
          return;
        }
        if (e.key === "Escape") {
          if (this.flyoverActive && this.callbacks.onFlyover) {
            this.callbacks.onFlyover();
            e.stopPropagation();
          } else if (this.pgaScorecard?.isOpen()) {
            this.pgaScorecard.close();
            e.stopPropagation();
          } else if (menuPanel.classList.contains("open") || this.holePanel?.classList.contains("open")) {
            setMenuOpen(false);
            this.holePanel?.classList.remove("open");
            e.stopPropagation();
          }
        }
      },
      { signal: sig, capture: true },
    );
    // (releasing O arms the next press of the flyover key)
    document.addEventListener(
      "keyup",
      (e) => {
        if (e.key === "o" || e.key === "O") this.flyoverKeyHeld = false;
      },
      { signal: sig, capture: true },
    );
    window.addEventListener("blur", () => { this.flyoverKeyHeld = false; }, { signal: sig });

    const playerStripEl = document.createElement("div");
    playerStripEl.className = "fg-player-strip";
    this.playerStripEl = playerStripEl;

    trRow.append(holeCard, menuBtn);
    topRight.append(trRow);
    this.holeNumEl = holeNumEl;
    this.holeCourseEl = holeCourseEl;
    this.holeParEl = holeParEl;
    this.holeDistEl = holeDistEl;
    root.append(topRight, menuPanel, playerStripEl);

    // ── Pause Menu Drawer Contents ──
    const menuHeader = document.createElement("div");
    menuHeader.className = "fg-menu-header";
    const menuCourse = document.createElement("div");
    menuCourse.className = "fg-menu-course";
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

    // Snabbverktyg: the tools that used to crowd the top-left toolbar
    const quickSec = document.createElement("div");
    quickSec.className = "fg-menu-sec";
    quickSec.dataset.fgSec = "quick";
    const quickLbl = document.createElement("div");
    quickLbl.className = "fg-menu-seclbl";
    this.quickToolsLbl = quickLbl;
    const quickGrid = document.createElement("div");
    quickGrid.className = "fg-quick-grid";
    for (const ev of ["pointerdown", "mousedown", "click", "touchstart"]) {
      quickGrid.addEventListener(ev, (e) => e.stopPropagation());
    }
    for (const [b, sv, en] of this.quickTools) {
      const cap = document.createElement("span");
      cap.className = "fg-quick-cap";
      cap.dataset.sv = sv;
      cap.dataset.en = en;
      cap.textContent = L(sv, en);
      b.appendChild(cap);
      quickGrid.appendChild(b);
    }
    quickLbl.innerHTML = ICO_GRID_MENU + "<span>" + L("Snabbverktyg", "Quick Tools") + "</span>";
    quickSec.append(quickLbl, quickGrid);
    menuPanel.appendChild(quickSec);

    const scorecardBtn = makeMenuBtn(ICO_CLIPBOARD, L("Scorekort", "Scorecard"), "", () => {
      setMenuOpen(false);
      this.toggleScorecard();
    });
    this.scorecardBtn = scorecardBtn;
    menuPanel.appendChild(scorecardBtn);

    const menuMulliganBtn = makeMenuBtn(ICO_UNDO, L("Mulligan (Slå om)", "Mulligan"), "warn", () => {
      setMenuOpen(false);
      this.callbacks.onMulligan?.();
    });
    menuMulliganBtn.style.display = "none";
    this.menuMulliganBtn = menuMulliganBtn;
    menuPanel.appendChild(menuMulliganBtn);

    const menuShotOptBtn = makeMenuBtn(ICO_UNDO, L("Slagval (U)", "Shot Options (U)"), "", () => {
      setMenuOpen(false);
      this.openShotOptions();
    });
    menuShotOptBtn.style.display = "none";
    menuShotOptBtn.dataset.fgShotOptionsMenu = "1";
    this.menuShotOptBtn = menuShotOptBtn;
    menuPanel.appendChild(menuShotOptBtn);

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

    // Course Style section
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
      styleRow.append(summerBtn, autumnBtn, cartoonBtn, blockBtn);
      styleSec.append(styleSecLbl, styleRow);
      menuPanel.appendChild(styleSec);
    }

    // Camera / Ball / Ball dynamics sections (rebuilt when the language or a setting changes)
    const extra = document.createElement("div");
    extra.style.cssText = "display:flex;flex-direction:column;gap:8px;";
    this.extraMenuEl = extra;
    menuPanel.appendChild(extra);
    this.renderExtraMenu();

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
      const rangeBtn = makeMenuBtn(ICO_TARGET_RINGS, L("Range-läge", "Driving Range"), "", () => {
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

    // Production golf view: the bottom bar (menu, restart, fullscreen, profile, language) lives here,
    // behind the one menu button. The bottom bar and the test-shot hints only show with ?debug=1.
    const prefs = document.createElement("div");
    this.menuPrefsEl = prefs;
    prefs.className = "fg-menu-prefs";
    const prefRow = (label: string, options: [string, boolean, () => void][]): void => {
      const row = document.createElement("div");
      row.className = "fg-seg-row fg-menu-prefrow";
      const lbl = document.createElement("span");
      lbl.className = "fg-menu-preflbl";
      lbl.dataset.prefLbl = label === L("Språk", "Language") ? "lang" : "prof";
      lbl.textContent = label;
      row.appendChild(lbl);
      for (const [text, active, fn] of options) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "fg-btn" + (active ? " active" : "");
        b.textContent = text;
        b.dataset.pref = text;
        b.onclick = (e) => { e.stopPropagation(); fn(); };
        row.appendChild(b);
      }
      prefs.appendChild(row);
    };
    const prof = getPlayerProfile();
    const loc = getLocale();
    prefRow(L("Spelare", "Player"), [
      [L("Barn", "Kids"), prof === "kids", () => setPlayerProfile("kids")],
      [L("Vuxen", "Adult"), prof === "adult", () => setPlayerProfile("adult")],
    ]);
    prefRow(L("Språk", "Language"), [
      ["SV", loc === "sv", () => setLocale("sv")],
      ["EN", loc === "en", () => setLocale("en")],
    ]);
    const full = document.createElement("button");
    full.type = "button";
    full.className = "fg-btn fg-menu-full";
    full.textContent = L("Helskärm", "Fullscreen");
    full.onclick = (e) => {
      e.stopPropagation();
      if (document.fullscreenElement) void document.exitFullscreen?.();
      else void document.documentElement.requestFullscreen?.();
    };
    prefs.appendChild(full);
    menuPanel.appendChild(prefs);

    // ── 4. 18-HOLE PICKER PANEL ──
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

    // ── 5. UNIFIED SINGLE BALL-DATA DOCK (Top-Right, collapsible — minimized by default in Kids mode) ──
    this.leftColEl = null;
    const rightCol = document.createElement("div");
    rightCol.className = "fg-col fg-col-right";
    rightCol.dataset.fgRightCol = "1";
    for (const ev of ["pointerdown", "mousedown", "click", "touchstart"]) {
      rightCol.addEventListener(ev, (e) => e.stopPropagation());
    }
    const dockBar = document.createElement("div");
    dockBar.className = "fg-dock-bar";
    const dockHead = document.createElement("button");
    dockHead.type = "button";
    dockHead.className = "fg-dock-head";
    dockHead.dataset.fgBallToggle = "1";
    dockHead.onclick = (e) => {
      e.stopPropagation();
      // The adult header toggles additional measurements, never the main panel.
      if (!isKidsMode()) {
        this.showShotDetails = !this.showShotDetails;
        this.renderTelemetryColumns(this.lastShot);
        return;
      }
      this.ballDataExpanded = !this.ballDataExpanded;
      if (!this.ballDataExpanded) this.setDockSettingsOpen(false);
      if (isKidsMode()) { try { localStorage.setItem("swingworld.ballData.kidsOpen", this.ballDataExpanded ? "1" : "0"); } catch { /* ignore */ } }
      this.renderTelemetryColumns(this.lastShot);
    };
    // Settings gear sits beside the chevron; it never toggles the collapse.
    const dockGear = document.createElement("button");
    dockGear.type = "button";
    dockGear.className = "bd-gear";
    dockGear.dataset.fgBallSettings = "1";
    dockGear.textContent = "⚙";
    dockGear.title = L("Inställningar för bolldata", "Ball Data settings");
    dockGear.setAttribute("aria-label", dockGear.title);
    dockGear.setAttribute("aria-haspopup", "true");
    for (const ev of ["pointerdown", "mousedown", "touchstart"]) dockGear.addEventListener(ev, (e) => e.stopPropagation());
    dockGear.onclick = (e) => {
      e.stopPropagation();
      e.preventDefault();
      this.setDockSettingsOpen(!this.dockSettingsOpen);
    };
    dockBar.append(dockHead, dockGear);
    const dockSettings = document.createElement("div");
    dockSettings.className = "bd-settings";
    dockSettings.dataset.fgBallSettingsPop = "1";
    dockSettings.hidden = true;
    wireBallDataSettings(dockSettings);
    const dockGrid = document.createElement("div");
    dockGrid.className = "fg-dock-grid";
    rightCol.append(dockBar, dockGrid, dockSettings);
    this.rightColEl = rightCol;
    this.dockHeadEl = dockHead;
    this.dockGridEl = dockGrid;
    this.dockGearEl = dockGear;
    this.dockSettingsEl = dockSettings;
    this.unsubBallPrefs = onBallDataPrefsChange(() => {
      if (this.dockSettingsEl) refreshBallDataSettings(this.dockSettingsEl);
      this.renderTelemetryColumns(this.lastShot);
    });
    document.addEventListener("pointerdown", (e) => {
      if (!this.dockSettingsOpen) return;
      const t = e.target as Node | null;
      if (t && (this.dockSettingsEl?.contains(t) || this.dockGearEl?.contains(t))) return;
      this.setDockSettingsOpen(false);
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && this.dockSettingsOpen) this.setDockSettingsOpen(false);
    });

    this.renderTelemetryColumns(null);
    root.append(rightCol);

    // ── 7. BOTTOM-LEFT: Stacked DR/CLUB & RH/HAND Box ──
    const bottomLeft = document.createElement("div");
    bottomLeft.className = "fg-bottom-left";
    bottomLeft.dataset.fgClubBox = "1";

    const clubTile = document.createElement("div");
    clubTile.className = "fg-bl-tile";
    const clubValEl = document.createElement("div");
    clubValEl.className = "fg-bl-val";
    clubValEl.textContent = "DR";
    const clubLblEl = document.createElement("div");
    clubLblEl.className = "fg-bl-lbl";
    clubLblEl.textContent = L("KLUBBA", "CLUB");
    clubTile.append(clubValEl, clubLblEl);

    const handTile = document.createElement("button");
    handTile.type = "button";
    handTile.className = "fg-bl-tile fg-bl-hand";
    handTile.dataset.fgHand = "1";
    for (const ev of ["pointerdown", "mousedown", "click", "touchstart"]) {
      handTile.addEventListener(ev, (e) => e.stopPropagation());
    }
    handTile.onclick = (e) => {
      e.stopPropagation();
      handTile.blur();
      this.callbacks.onToggleHandedness?.(this.activePlayerIndex);
    };
    this.handTileEl = handTile;
    const handValEl = document.createElement("div");
    handValEl.className = "fg-bl-val";
    handValEl.textContent = "RH";
    const handLblEl = document.createElement("div");
    handLblEl.className = "fg-bl-lbl";
    handLblEl.textContent = "HAND";
    handTile.append(handValEl, handLblEl);

    bottomLeft.append(clubTile, handTile);
    this.buildShotOptions(root);
    this.clubValEl = clubValEl;
    this.clubLblEl = clubLblEl;
    this.handValEl = handValEl;
    root.appendChild(bottomLeft);

    // ── 7b. The putting read-out, beside the club box (shown while the ball is on the green) ──
    const puttEl = document.createElement("div");
    puttEl.className = "fg-putt";
    puttEl.dataset.fgPutt = "1";
    this.puttEl = puttEl;
    root.appendChild(puttEl);

    // ── 8. BOTTOM-CENTER: Translucent Circular Aim Arrows (< >) ──
    const aimArrows = document.createElement("div");
    aimArrows.className = "fg-aim-arrows";
    aimArrows.dataset.fgAimArrows = "1";

    const aimLeftBtn = document.createElement("button");
    aimLeftBtn.type = "button";
    aimLeftBtn.className = "fg-aim-btn";
    aimLeftBtn.dataset.fgAimLeft = "1";
    aimLeftBtn.innerHTML = ICO_CHEV_L;
    aimLeftBtn.title = L("Sikta vänster", "Aim Left");
    aimLeftBtn.setAttribute("aria-label", L("Sikta vänster", "Aim Left"));
    aimLeftBtn.onclick = (e) => {
      e.stopPropagation();
      this.callbacks.onNudgeAim?.(-1);
    };

    const aimRightBtn = document.createElement("button");
    aimRightBtn.type = "button";
    aimRightBtn.className = "fg-aim-btn";
    aimRightBtn.dataset.fgAimRight = "1";
    aimRightBtn.innerHTML = ICO_CHEV_R;
    aimRightBtn.title = L("Sikta höger", "Aim Right");
    aimRightBtn.setAttribute("aria-label", L("Sikta höger", "Aim Right"));
    aimRightBtn.onclick = (e) => {
      e.stopPropagation();
      this.callbacks.onNudgeAim?.(1);
    };

    for (const btn of [aimLeftBtn, aimRightBtn]) {
      for (const ev of ["pointerdown", "mousedown", "touchstart"]) {
        btn.addEventListener(ev, (e) => e.stopPropagation());
      }
    }

    aimArrows.append(aimLeftBtn, aimRightBtn);
    root.appendChild(aimArrows);

    // ── Center Turn Banner & Callout ──
    const turnBanner = document.createElement("div");
    turnBanner.className = "fg-turn-banner";
    this.turnBanner = turnBanner;
    root.appendChild(turnBanner);

    const calloutEl = document.createElement("div");
    calloutEl.className = "fg-callout";
    this.calloutEl = calloutEl;
    root.appendChild(calloutEl);
    this.mountResultFeedback(root);
    const commentEl = document.createElement("div");
    commentEl.className = "fg-comment";
    commentEl.dataset.fgComment = "1";
    this.commentEl = commentEl;
    root.appendChild(commentEl);

    const styleSplashEl = document.createElement("div");
    styleSplashEl.className = "fg-style-splash";
    styleSplashEl.dataset.fgStyleSplash = "1";
    styleSplashEl.setAttribute("role", "status");
    styleSplashEl.setAttribute("aria-live", "polite");
    // (it leaves by its own animation, not by a timer: building a look for the first time holds the
    // picture still for most of a second, and a timer started at the press cut the name off half way)
    styleSplashEl.addEventListener("animationend", () => styleSplashEl.classList.remove("show"));
    this.styleSplashEl = styleSplashEl;
    // (on the page itself, over the map and the read-outs, which are not part of this HUD)
    document.body.appendChild(styleSplashEl);

    // ── End-of-round Podium Modal ──
    const podiumBackdrop = document.createElement("div");
    podiumBackdrop.className = "fg-podium-backdrop";
    const podiumCard = document.createElement("div");
    podiumCard.className = "fg-podium-card";
    podiumBackdrop.appendChild(podiumCard);
    this.podiumBackdrop = podiumBackdrop;
    this.podiumCard = podiumCard;
    root.appendChild(podiumBackdrop);

    this.pgaScorecard = new GolfScorecardModal();
    document.body.appendChild(root);
  }

  private setDockSettingsOpen(open: boolean): void {
    this.dockSettingsOpen = open;
    if (open && !this.ballDataExpanded) {
      // opening the settings from a collapsed dock shows the panel it configures
      this.ballDataExpanded = true;
    }
    if (this.dockSettingsEl) {
      if (open) {
        this.dockSettingsEl.innerHTML = ballDataSettingsHtml(getLocale() === "sv");
      }
      this.dockSettingsEl.hidden = !open;
    }
    this.dockGearEl?.classList.toggle("open", open);
    this.dockGearEl?.setAttribute("aria-expanded", String(open));
    if (open) this.renderTelemetryColumns(this.lastShot);
  }

  private renderTelemetryColumns(data: ShotTelemetryData | null): void {
    // The dock stays on screen and open on every golf course;
    // only Kids mode starts it collapsed, and only Kids mode can fold it with its toggle.
    if (!isKidsMode()) this.ballDataExpanded = true;
    if (this.rightColEl) {
      this.rightColEl.style.display = "";
      this.rightColEl.classList.toggle("collapsed", !this.ballDataExpanded);
    }
    type Tile = [label: string, val: string, muted: boolean, live: boolean];
    const vtile = (label: string, val: string, muted = false, live = false): Tile => [label, val, muted, live];
    const sv = getLocale() === "sv";
    const prefs = getBallDataPrefs();
    const live = data?.live;
    const DASH = "—";
    const side = (v: number, pos: string, neg: string, digits = 1, unit = "°") =>
      Math.abs(v) < 0.05 ? (0).toFixed(digits) + unit : Math.abs(v).toFixed(digits) + unit + " " + (v > 0 ? pos : neg);
    const R = sv ? "H" : "R";
    const Lf = sv ? "V" : "L";

    const carryGame = data ? data.carryM.toFixed(1) : DASH;
    const totalLen = data ? data.totalM.toFixed(1) : DASH;
    const rawCarry = data ? (data.rawCarryM ?? data.carryRawM ?? data.carryM) : undefined;
    const rawTotal = data ? (data.rawTotalM ?? data.totalM) : undefined;
    const ballMs = data ? (data.ballSpeedRawMs ?? data.ballSpeedMs) : undefined;
    const hasClub = !!data && data.clubSpeedMph !== undefined && data.clubSpeedMph > 0;
    const smash = hasClub ? (data!.ballSpeedRawMs ?? data!.ballSpeedMs) / (data!.clubSpeedMph! * 0.44704) : 0;
    const ftp = data && data.faceAngleDeg !== undefined && data.clubPathDeg !== undefined ? data.faceAngleDeg - data.clubPathDeg : undefined;

    if (this.dockHeadEl) {
      const junior = playerAssistLevel(this.activePlayerIndex) >= 3;
      const title = L("BOLLDATA", "BALL DATA");
      const summary = this.ballDataExpanded || !data ? "" : carryGame + " m";
      const open = isKidsMode() ? this.ballDataExpanded : this.showShotDetails;
      const chev = open ? "▴" : "▾";
      this.dockHeadEl.title = isKidsMode() ? title : open
        ? L("Visa huvudvärden", "Show main metrics") : L("Visa alla valda värden", "Show all selected metrics");
      const delta = data?.juniorChange;
      const pace = delta === undefined ? "" : " " + (delta > 0 ? "+" : "") + delta + "%";
      const assist = junior ? (pace ? L("Barn · fart", "Kids · speed") + pace : L("Barn · bolldata", "Kids · ball data")) : "";
      const want = '<span class="fg-dock-head-lbl">' + (assist || title) + '</span>' +
        '<span class="fg-dock-head-sum">' + summary + '</span>' +
        '<span class="fg-dock-head-chev">' + chev + '</span>';
      if (this.dockHeadEl.innerHTML !== want) this.dockHeadEl.innerHTML = want;
      this.dockHeadEl.setAttribute("aria-expanded", String(open));
    }
    if (this.dockGearEl) {
      const t = L("Inställningar för bolldata", "Ball Data settings");
      if (this.dockGearEl.title !== t) {
        this.dockGearEl.title = t;
        this.dockGearEl.setAttribute("aria-label", t);
      }
    }

    this.rightColEl?.classList.toggle("awaiting", !data);
    // Before the first shot the panel shows the chosen metric names with a dash, not a message.
    if (this.dockGridEl && this.ballDataExpanded) {
      if (this.dockGridEl.querySelector(".fg-ball-ready")) this.dockGridEl.replaceChildren();
      const all: [id: keyof typeof prefs.enabled, tile: Tile][] = [
        ["carry", vtile("CARRY", data ? carryGame + " m" : DASH, !data, live?.carry)],
        ["total", vtile("TOTAL", data ? totalLen + " m" : DASH, !data, live?.total)],
        ["rawCarry", vtile("RAW CARRY", rawCarry !== undefined ? rawCarry.toFixed(1) + " m" : DASH, rawCarry === undefined, live?.carry)],
        ["rawTotal", vtile("RAW TOTAL", rawTotal !== undefined ? rawTotal.toFixed(1) + " m" : DASH, rawTotal === undefined, live?.total)],
        ["ballSpeed", vtile(sv ? "BOLLFART" : "BALL SPEED", ballMs !== undefined ? formatSpeedMs(ballMs, prefs.speedUnit) : DASH, ballMs === undefined)],
        ["clubSpeed", vtile(sv ? "KLUBBFART" : "CLUB SPEED", hasClub ? formatSpeedMph(data!.clubSpeedMph!, prefs.speedUnit) : DASH, !hasClub)],
        ["smash", vtile("SMASH", hasClub ? smash.toFixed(2) : DASH, !hasClub)],
        ["launch", vtile("LAUNCH", data?.launchDeg !== undefined ? data.launchDeg.toFixed(1) + "°" : DASH, data?.launchDeg === undefined)],
        ["hla", vtile("HLA", data?.hlaDeg !== undefined ? side(data.hlaDeg, R, Lf) : DASH, data?.hlaDeg === undefined)],
        ["backspin", vtile("BACKSPIN", data ? Math.round(data.backspinRpm ?? 0) + " rpm" : DASH, !data)],
        ["sidespin", vtile(sv ? "SIDOSPINN" : "SIDESPIN", data ? side(data.sideSpinRpm ?? 0, R, Lf, 0, " rpm") : DASH, !data)],
        ["spinAxis", vtile(sv ? "SPINNAXEL" : "SPIN AXIS", data?.spinAxisDeg !== undefined ? side(data.spinAxisDeg, R, Lf) : DASH, data?.spinAxisDeg === undefined)],
        ["offline", vtile("OFFLINE", data ? side(data.offlineM, R, Lf, 1, " m") : DASH, !data, live?.offline)],
        ["peak", vtile("PEAK", data ? data.peakM.toFixed(1) + " m" : DASH, !data, live?.peak)],
        ["descent", vtile(sv ? "LANDNING" : "DESCENT", data?.descentDeg !== undefined ? data.descentDeg.toFixed(1) + "°" : DASH, data?.descentDeg === undefined)],
        ["path", vtile(sv ? "KLUBBANA" : "CLUB PATH", data?.clubPathDeg !== undefined ? side(data.clubPathDeg, sv ? "in-ut" : "in-out", sv ? "ut-in" : "out-in") : DASH, data?.clubPathDeg === undefined)],
        ["face", vtile(sv ? "KLUBBLAD" : "FACE", data?.faceAngleDeg !== undefined ? side(data.faceAngleDeg, sv ? "öppet" : "open", sv ? "stängt" : "closed") : DASH, data?.faceAngleDeg === undefined)],
        ["faceToPath", vtile("FACE-PATH", ftp !== undefined ? side(ftp, sv ? "öppet" : "open", sv ? "stängt" : "closed") : DASH, ftp === undefined)],
        ["attack", vtile(sv ? "ATTACKVINKEL" : "ATTACK", data?.attackAngleDeg !== undefined ? side(data.attackAngleDeg, sv ? "upp" : "up", sv ? "ner" : "down") : DASH, data?.attackAngleDeg === undefined)],
        ["dynamicLoft", vtile(sv ? "DYN. LOFT" : "DYN. LOFT", data?.dynamicLoftDeg !== undefined ? data.dynamicLoftDeg.toFixed(1) + "°" : DASH, data?.dynamicLoftDeg === undefined)],
      ];
      type Id = keyof typeof prefs.enabled;
      // Club metrics the monitor did not send (dash) are left out, unless the user switched them on himself.
      const clubOptional = new Set<string>(["path", "face", "faceToPath", "attack", "dynamicLoft"]);
      const valOf = new Map(all.map(([id, t]) => [id as string, t[1]]));
      const missing = (id: string) => { const v = valOf.get(id); return v === undefined || v === DASH || v === "–"; };
      const chosen = all.filter(([id]) => prefs.enabled[id] && !(clubOptional.has(id) && missing(id) && !prefs.chosen?.[id]));
      const putting = this.lastPutt !== null;
      // Three tiers: primary (large), second tier, and a quiet grouped grid (Ball / Club / Flight).
      const primary: Id[] = putting ? ["carry", "total", "offline"] : ["carry", "total", "ballSpeed"];
      const second: Id[] = putting
        ? ["ballSpeed", "launch", "backspin", "peak"]
        : ["clubSpeed", "smash", "launch", "offline", "peak", "backspin"];
      const groupOf = (id: Id): "ball" | "club" | "flight" =>
        (["path", "face", "faceToPath", "attack", "dynamicLoft", "clubSpeed", "smash"] as Id[]).includes(id) ? "club"
        : (["peak", "descent", "launch", "offline"] as Id[]).includes(id) ? "flight" : "ball";
      const tierOf = (id: Id): "p" | "s" | "q" => primary.includes(id) ? "p" : second.includes(id) ? "s" : "q";
      const order = { p: 0, s: 1, q: 2 } as const;
      const gOrder = { ball: 0, flight: 1, club: 2 } as const;
      const sorted = chosen.slice().sort((x, y) => {
        const tx = tierOf(x[0]), ty = tierOf(y[0]);
        if (tx !== ty) return order[tx] - order[ty];
        if (tx === "p") return primary.indexOf(x[0]) - primary.indexOf(y[0]);
        if (tx === "s") return second.indexOf(x[0]) - second.indexOf(y[0]);
        return gOrder[groupOf(x[0])] - gOrder[groupOf(y[0])];
      });
      type Item = { tile: Tile; tier: string; group?: string; head?: boolean };
      const items: Item[] = [];
      if (putting && this.lastPutt) {
        const pi = this.lastPutt;
        const cm = Math.round(pi.elevM * 100);
        items.push({ tile: vtile(sv ? "PUTT" : "PUTT", metres(pi.distanceM) + " m", false), tier: "putt" });
        items.push({ tile: vtile(sv ? "SPELAS SOM" : "PLAYS LIKE", metres(pi.playsLikeM) + " m", false), tier: "putt" });
        items.push({ tile: vtile(cm > 0 ? (sv ? "UPPFÖR" : "UPHILL") : cm < 0 ? (sv ? "NEDFÖR" : "DOWNHILL") : (sv ? "PLANT" : "LEVEL"), Math.abs(cm) + " cm", false), tier: "putt" });
      }
      // Preserve explicitly selected readings and always show a value if
      // the player enabled only secondary measurements.
      const summary = sorted.filter(([id]) => tierOf(id) === "p" || prefs.chosen?.[id]);
      const readings = isKidsMode() || this.showShotDetails || !summary.length ? sorted : summary;
      let lastGroup = "";
      for (const [id, t] of readings) {
        const tier = tierOf(id);
        const g = tier === "q" ? groupOf(id) : "";
        if (g && g !== lastGroup) {
          const name = g === "ball" ? (sv ? "BOLL" : "BALL") : g === "club" ? (sv ? "KLUBBA" : "CLUB") : (sv ? "FLYKT" : "FLIGHT");
          items.push({ tile: vtile(name, "", true), tier: "head", group: g, head: true });
          lastGroup = g;
        }
        items.push({ tile: t, tier, group: g || undefined });
      }
      const compact = !data && !this.shotSeen && !putting;
      if (compact) {
        // Keep Ball Data available without a row of empty numbers.
        if (!isKidsMode() && !this.showShotDetails) items.length = 0;
        else if (isKidsMode()) {
          for (let k = items.length - 1; k >= 0; k--) if (items[k].tier !== "p") items.splice(k, 1);
        }
        items.push({ tile: vtile(sv ? "Slå första slaget" : "Hit your first shot", "", true), tier: "note" });
      }
      if (!chosen.length) items.push({ tile: vtile(sv ? "INGA VÄRDEN VALDA" : "NO METRICS SELECTED", "⚙", true), tier: "s" });
      const grid = this.dockGridEl;
      this.rightColEl?.classList.toggle("fg-bd-compact", compact);
      const sig = items.map((it) => it.tier + (it.group ?? "")).join(",");
      if (grid.dataset.sig !== sig) {
        grid.dataset.sig = sig;
        grid.innerHTML = items.map((it) => '<div class="fg-vtile" data-tier="' + it.tier + '"' + (it.group ? ' data-group="' + it.group + '"' : "") + '><div class="fg-vtile-lbl"></div><div class="fg-vtile-val"></div></div>').join("");
      }
      items.forEach((it, k) => {
        const [label, val, muted, isLive] = it.tile;
        const tile = grid.children[k] as HTMLElement;
        const lbl = tile.children[0] as HTMLElement;
        const v = tile.children[1] as HTMLElement;
        if (lbl.textContent !== label) lbl.textContent = label;
        const shown = muted && val === DASH ? "–" : val;
        if (v.textContent !== shown) v.textContent = shown;
        tile.classList.toggle("live", isLive);
        v.classList.toggle("muted", muted);
      });
      grid.classList.toggle("fg-putting", putting);
    }
  }

  private toggleScorecard(): void {
    if (!this.pgaScorecard || !this.lastSession) return;
    if (this.pgaScorecard.isOpen()) {
      this.pgaScorecard.close();
      return;
    }
    this.pgaScorecard.open(L(this.theme.titleSv, this.theme.titleEn), this.holes, this.lastSession);
  }

  private menuPrefsEl: HTMLElement | null = null;

  /** Keep Barn/Vuxen and SV/EN in the golf menu in step with the current profile and language. */
  private syncMenuPrefs(): void {
    const prefs = this.menuPrefsEl;
    if (!prefs) return;
    const prof = getPlayerProfile();
    const loc = getLocale();
    for (const lbl of prefs.querySelectorAll<HTMLElement>("[data-pref-lbl]")) {
      lbl.textContent = lbl.dataset.prefLbl === "lang" ? L("Språk", "Language") : L("Spelare", "Player");
    }
    const btns = [...prefs.querySelectorAll<HTMLButtonElement>("button[data-pref]")];
    const profBtns = btns.filter((b) => b.dataset.pref !== "SV" && b.dataset.pref !== "EN");
    if (profBtns[0]) profBtns[0].textContent = L("Barn", "Kids");
    if (profBtns[1]) profBtns[1].textContent = L("Vuxen", "Adult");
    profBtns[0]?.classList.toggle("active", prof === "kids");
    profBtns[1]?.classList.toggle("active", prof === "adult");
    for (const b of btns) {
      if (b.dataset.pref === "SV") b.classList.toggle("active", loc === "sv");
      if (b.dataset.pref === "EN") b.classList.toggle("active", loc === "en");
    }
    const full = prefs.querySelector<HTMLElement>(".fg-menu-full");
    if (full) full.textContent = L("Helskärm", "Fullscreen");
  }

  private syncMenuLabels(): void {
    const setLbl = (btn: HTMLButtonElement | null, text: string) => {
      const span = btn?.querySelector("[data-lbl]");
      if (span) span.textContent = text;
    };
    setLbl(this.resumeBtn, L("Fortsätt", "Resume"));
    setLbl(this.scorecardBtn, L("Scorekort", "Scorecard"));
    setLbl(this.menuMulliganBtn, L("Mulligan (Slå om)", "Mulligan"));
    setLbl(this.menuShotOptBtn, L("Slagval (U)", "Shot Options (U)"));
    this.renderShotOptionsText();
    setLbl(this.restartBtn, L("Börja om runda", "Restart Round"));
    setLbl(this.rangeModeBtn, L("Range-läge", "Driving Range"));
    setLbl(this.backBtn, L("Avsluta till meny", "Exit to Menu"));
    const ml = this.root?.querySelector(".fg-menu-btn-lbl");
    if (ml) ml.textContent = L("Meny", "Menu");
    this.syncMenuPrefs();
    if (this.tbQuickStyleBtn) {
      this.tbQuickStyleBtn.innerHTML = L("BYT<br>STIL", "QUICK<br>STYLE");
    }
    if (this.clubLblEl) this.clubLblEl.textContent = L("KLUBBA", "CLUB");
    if (this.quickToolsLbl) this.quickToolsLbl.innerHTML = ICO_GRID_MENU + "<span>" + L("Snabbverktyg", "Quick Tools") + "</span>";
    this.root?.querySelectorAll<HTMLElement>(".fg-quick-cap").forEach((c) => {
      c.textContent = L(c.dataset.sv ?? "", c.dataset.en ?? "");
    });
    this.renderHand();
    if (this.holeSecLbl) this.holeSecLbl.innerHTML = ICO_FLAG + "<span>" + L("Byt hål", "Hole Select") + "</span>";
    if (this.playerSecLbl) this.playerSecLbl.innerHTML = ICO_USERS + "<span>" + L("Spelare", "Players") + "</span>";
    if (this.styleSecLbl) this.styleSecLbl.innerHTML = ICO_PALETTE + "<span>" + L("Grafikstil", "Course Style") + "</span>";
    this.renderExtraMenu();
  }

  /** Camera, Ball and Ball dynamics sections of the menu. */
  private renderExtraMenu(): void {
    const host = this.extraMenuEl;
    if (!host) return;
    host.textContent = "";
    const sec = (ico: string, label: string, id: string): HTMLDivElement => {
      const el = document.createElement("div");
      el.className = "fg-menu-sec";
      el.dataset.fgSec = id;
      const lbl = document.createElement("div");
      lbl.className = "fg-menu-seclbl";
      lbl.innerHTML = ico + "<span>" + label + "</span>";
      el.appendChild(lbl);
      host.appendChild(el);
      return el;
    };
    const row = (parent: HTMLElement): HTMLDivElement => {
      const r = document.createElement("div");
      r.className = "fg-seg-row";
      parent.appendChild(r);
      return r;
    };
    const note = (parent: HTMLElement, text: string): HTMLDivElement => {
      const n = document.createElement("div");
      n.style.cssText = "font-size:10.5px;line-height:1.3;color:#94a3b8;padding:0 4px;";
      n.textContent = text;
      parent.appendChild(n);
      return n;
    };
    const btn = (parent: HTMLElement, label: string, onClick: () => void, opts: { active?: boolean; disabled?: boolean; title?: string; data?: [string, string] } = {}): HTMLButtonElement => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "fg-btn" + (opts.active ? " active" : "");
      b.textContent = label;
      if (opts.title) b.title = opts.title;
      if (opts.data) b.dataset[opts.data[0]] = opts.data[1];
      if (opts.disabled) {
        b.disabled = true;
        b.style.opacity = "0.4";
        b.style.pointerEvents = "none";
      }
      b.onclick = (e) => {
        e.stopPropagation();
        onClick();
      };
      parent.appendChild(b);
      return b;
    };

    if (this.callbacks.onCycleCamera || this.callbacks.onFlyover) {
      const s = sec(ICO_CAMERA, L("Kamera", "Camera"), "camera");
      const setView = this.callbacks.onSetCameraView;
      if (setView) {
        // rows of two: the views by name
        let rv = row(s);
        CAMERA_VIEWS.forEach((v, i) => {
          if (i > 0 && i % 2 === 0) rv = row(s);
          btn(rv, L(CAMERA_NAMES[v][0], CAMERA_NAMES[v][1]), () => setView(v), { active: this.cameraView === v, data: ["fgCamera", v] });
        });
      }
      const r = row(s);
      if (this.callbacks.onCycleCamera && !setView) btn(r, L("Byt vy", "Next view"), () => this.callbacks.onCycleCamera?.());
      if (this.callbacks.onFlyover) {
        btn(
          r,
          this.flyoverActive ? L("Till tee-vyn (O)", "Back to tee view (O)") : L("Överflygning (O)", "Flyover (O)"),
          () => {
            this.setMenuOpen?.(false);
            this.callbacks.onFlyover?.();
          },
          { active: this.flyoverActive, data: ["fgFlyoverMenu", "1"] },
        );
      }
    }

    const act = this.callbacks.onBallAction;
    if (act) {
      const s = sec(ICO_BALL, L("Boll", "Ball"), "ball");
      const run = (a: BallAction) => () => {
        this.setMenuOpen?.(false);
        act(a);
      };
      const r1 = row(s);
      btn(r1, L("Slå om", "Mulligan") + (this.mulliganCount > 0 ? ` (${this.mulliganCount})` : ""), run("mulligan"), {
        disabled: !this.canMulligan,
        title: L("Slå om senaste slaget", "Replay the last shot"),
        data: ["fgBallAction", "mulligan"],
      });
      btn(r1, L("Till fairway", "To fairway"), run("fairway"), { title: L("Flytta bollen till fairway utan plikt", "Move the ball to the fairway, no penalty"), data: ["fgBallAction", "fairway"] });
      const r2 = row(s);
      btn(r2, L("Till tee", "To tee"), run("tee"), { title: L("Flytta bollen tillbaka till tee", "Move the ball back to the tee"), data: ["fgBallAction", "tee"] });
      btn(r2, L("Sidodropp +1", "Side drop +1"), run("drop-side"), { title: L("Två klubblängder åt sidan, inte närmare hål, +1 slag", "Two club lengths to the side, no nearer the hole, +1 stroke"), data: ["fgBallAction", "drop-side"] });
      const r3 = row(s);
      btn(r3, L("Dropp bakåt +1", "Drop back +1"), run("drop-back"), { title: L("Bakåt på flagglinjen, +1 slag", "Back on the flag line, +1 stroke"), data: ["fgBallAction", "drop-back"] });
      btn(r3, L("Plocka upp → nästa", "Pick up → next"), run("pickup"), { title: L("Plocka upp bollen: max-score på hålet och vidare", "Pick up: the hole scores the stroke cap and play moves on"), data: ["fgBallAction", "pickup"] });
    }

    const setOpt = this.callbacks.onSetRoundOption;
    if (setOpt && this.roundOptions) {
      const o = this.roundOptions;
      const s = sec(ICO_TARGET_RINGS, L("Rundan", "The round"), "round");
      note(s, L("Vind", "Wind"));
      const rw = row(s);
      for (const [v, sv, en] of [["calm", "Lugnt", "Calm"], ["breeze", "Bris", "Breeze"], ["windy", "Blåsigt", "Windy"]] as const) {
        btn(rw, L(sv, en), () => setOpt({ wind: v }), { active: o.wind === v, data: ["fgWind", v] });
      }
      note(s, L("Gimme (bollen räknas som i hål inom)", "Gimme (the ball counts as holed within)"));
      const rg2 = row(s);
      for (const g of [0, 1.5, 2.0, 3.0, 5.0, 8.0, -1] as const) {
        btn(rg2, g === -1 ? L("Ingen puttning", "No putting") : g === 0 ? L("Av", "Off") : String(g).replace(".", L(",", ".")) + " m", () => setOpt({ gimmeM: g }), { active: o.gimmeM === g, data: ["fgGimme", String(g)] });
      }
      note(s, L("Ljud och språk", "Sound and language"));
      const rs = row(s);
      btn(rs, L("Ljud på", "Sound on"), () => setOpt({ sound: true }), { active: o.sound, data: ["fgSound", "1"] });
      btn(rs, L("Ljud av", "Sound off"), () => setOpt({ sound: false }), { active: !o.sound, data: ["fgSound", "0"] });
      const rl = row(s);
      btn(rl, "Svenska", () => setOpt({ locale: "sv" }), { active: o.locale === "sv", data: ["fgLocale", "sv"] });
      btn(rl, "English", () => setOpt({ locale: "en" }), { active: o.locale === "en", data: ["fgLocale", "en"] });
      note(s, L("Kommentator (en rad om varje slag)", "Commentator (a line about every shot)"));
      const rc = row(s);
      for (const [v, sv, en] of [["off", "Av", "Off"], ["text", "Text", "Text"]] as const) {
        btn(rc, L(sv, en), () => setOpt({ commentary: v }), { active: o.commentary === v, data: ["fgCommentary", v] });
      }
    }

    const setDyn = this.callbacks.onSetBallDynamics;
    if (setDyn) {
      const d = this.dynamics;
      const s = sec(ICO_TARGET_RINGS, L("Bolldynamik", "Ball dynamics"), "dynamics");
      note(s, L("Gravitation", "Gravity"));
      // two rows of two: four presets with their g value do not fit the drawer side by side
      let rg = row(s);
      GRAVITY_PRESETS.forEach((g, i) => {
        if (i === 2) rg = row(s);
        btn(rg, L(GRAVITY_NAMES[g][0], GRAVITY_NAMES[g][1]).replace(" ", "\u00a0"), () => setDyn({ gravity: g }), { active: d.gravity === g, data: ["fgGravity", g] });
      });
      note(s, L("Förlåtelse & auto-hjälp", "Forgiveness & auto assist"));
      const ra = row(s);
      for (const lv of ASSIST_LEVELS) {
        btn(ra, String(lv), () => setDyn({ assist: lv }), { active: d.assist === lv, title: L(ASSIST_NAMES[lv][0], ASSIST_NAMES[lv][1]), data: ["fgAssist", String(lv)] });
      }
      const blurb = note(s, L(ASSIST_NAMES[d.assist][0], ASSIST_NAMES[d.assist][1]) + " — " + L(ASSIST_BLURBS[d.assist][0], ASSIST_BLURBS[d.assist][1]));
      blurb.style.color = "#e2e8f0";
      blurb.dataset.fgAssistBlurb = "1";
      note(s, L("Extra skjutkraft (% av bollfarten)", "Extra ball speed (% of measured speed)"));
      const rb = row(s);
      for (const pct of BOOST_STEPS) {
        btn(rb, String(pct), () => setDyn({ boostPct: pct }), { active: d.boostPct === pct, title: pct + " %", data: ["fgBoost", String(pct)] });
      }
    }
  }

  setBallDynamics(d: BallDynamics): void {
    this.dynamics = d;
    this.renderExtraMenu();
  }

  private cameraView: CameraView = "tee";
  private roundOptions: RoundOptions | null = null;

  setCameraView(view: CameraView): void {
    this.cameraView = view;
    this.renderExtraMenu();
  }

  setRoundOptions(o: RoundOptions): void {
    this.roundOptions = o;
    this.renderExtraMenu();
  }

  setFlyoverActive(active: boolean): void {
    this.flyoverActive = active;
    if (!active) this.flyoverEnding = false;
    this.renderTelemetryColumns(this.lastShot);
    this.layoutGolfHud(true);
    this.tbFlyoverBtn?.classList.toggle("active", active);
    this.renderExtraMenu();
  }

  setMulliganCount(count: number): void {
    this.mulliganCount = count;
    this.renderExtraMenu();
  }

  setVisualStyle(style: VisualStyle): void {
    this.visualStyle = style;
    this.syncStyleButtons();
  }

  setSeason(season: Season): void {
    this.season = season;
    this.syncStyleButtons();
  }

  private syncStyleButtons(): void {
    this.summerBtn?.classList.toggle("active", this.visualStyle === "realistic" && this.season === "summer");
    this.autumnBtn?.classList.toggle("active", this.visualStyle === "realistic" && this.season === "autumn");
    this.cartoonBtn?.classList.toggle("active", this.visualStyle === "cartoon");
    this.blockBtn?.classList.toggle("active", this.visualStyle === "block");
  }

  setCourseTelemetry(info: CourseTelemetry): void {
    this.lastTelemetry = info;
    const dist = Math.max(0, Math.round(info.distanceToPinM));
    if (this.holeParEl) this.holeParEl.textContent = info.tee ? `PAR ${info.par} · ${info.tee}` : `PAR ${info.par}`;
    if (this.holeDistEl) {
      const pl = info.playsLikeM !== undefined ? Math.round(info.playsLikeM) : dist;
      // (a putt is measured in decimetres; what it plays is in the putting read-out)
      if ((info.lie === "green" || info.lie === "fringe") && info.distanceToPinM < 40) this.holeDistEl.textContent = `${metres(info.distanceToPinM)} M`;
      else this.holeDistEl.textContent = pl !== dist ? `${dist} M (${pl}M)` : `${dist} M`;
    }
    if (this.clubValEl) {
      this.clubValEl.textContent = info.suggestedClub ?? "DR";
    }
    this.handCarryPct = info.lieCarryPct ?? 100;
    this.renderHand();
    if (this.lastSession) {
      this.renderPlayerStrip(this.lastSession);
    }
  }

  /**
   * The putting read-out: how long the putt is, how much it climbs or falls, the length it plays,
   * and (for a player who is given a read) where to aim. Null hides it.
   */
  setPutting(info: PuttInfo | null): void {
    const changed = (info === null) !== (this.lastPutt === null) || (info !== null && this.lastPutt !== null && info.distanceM !== this.lastPutt.distanceM);
    this.lastPutt = info;
    if (changed) this.renderTelemetryColumns(this.lastShot);
    const el = this.puttEl;
    if (!el) return;
    el.classList.toggle("show", info !== null);
    if (!info) return;
    el.replaceChildren();
    const head = document.createElement("div");
    head.className = "fg-putt-head";
    head.textContent = "PUTT";
    el.appendChild(head);
    const tile = (value: string, label: string, cls = ""): void => {
      const t = document.createElement("div");
      t.className = "fg-putt-tile" + (cls ? " " + cls : "");
      const v = document.createElement("div");
      v.className = "fg-putt-val";
      v.textContent = value;
      const l = document.createElement("div");
      l.className = "fg-putt-lbl";
      l.textContent = label;
      t.append(v, l);
      el.appendChild(t);
    };
    tile(`${metres(info.distanceM)} m`, L("Avstånd", "Distance"));
    const cm = Math.round(info.elevM * 100);
    if (cm > 0) tile(`▲ ${cm} cm`, L("Uppför", "Uphill"), "up");
    else if (cm < 0) tile(`▼ ${-cm} cm`, L("Nedför", "Downhill"), "down");
    else tile("0 cm", L("Plant", "Level"));
    tile(`${metres(info.playsLikeM)} m`, L("Spelas som", "Plays like"));
    if (info.aimOffsetM !== undefined) {
      const off = Math.abs(info.aimOffsetM);
      const size = off >= 1 ? `${metres(off)} m` : `${Math.round(off * 100)} cm`;
      if (off < 0.03) tile(L("Rakt", "Straight"), L("Sikta på hålet", "Aim at the cup"), "aim");
      else if (info.aimOffsetM < 0) tile(`◀ ${size}`, L("Sikta vänster", "Aim left"), "aim");
      else tile(`${size} ▶`, L("Sikta höger", "Aim right"), "aim");
    }
  }

  setWind(wind: GolfWindState, aimHeading: number): void {
    this.lastWind = { wind, aimHeading };
    const calm = wind.speedMs <= 0.15;
    // No wind: keep the sky clean and hide the wind widget entirely.
    this.root?.querySelector<HTMLElement>(".fg-top-center")?.classList.toggle("fg-wind-hidden", wind.speedMs < 0.05);
    if (this.windSpeedEl) {
      this.windSpeedEl.textContent = `${wind.speedMs.toFixed(1)} m/s`;
    }
    if (this.windArrowEl) {
      const relRad = computeWindRelativeAngle(wind.dirRad, aimHeading);
      const deg = (relRad * 180) / Math.PI;
      this.windArrowEl.style.transform = `rotate(${deg.toFixed(0)}deg)`;
      this.windArrowEl.style.opacity = calm ? "0.45" : "1";
    }
    if (this.windDirEl) {
      this.windDirEl.textContent = calm ? "—" : compassDirection(wind.dirRad);
    }
  }

  // ---------------------------------------------------------------------------
  // Shot Options / Slagval (GSPro-style): after any shot, and when the ball finds water or OB
  // ---------------------------------------------------------------------------

  private buildShotOptions(root: HTMLElement): void {
    const stop = (el: HTMLElement) => {
      for (const ev of ["pointerdown", "mousedown", "click", "touchstart"]) el.addEventListener(ev, (e) => e.stopPropagation());
    };
    const pill = document.createElement("button");
    pill.type = "button";
    pill.className = "fg-shotopt-pill";
    pill.dataset.fgShotOptions = "1";
    const ico = document.createElement("span");
    ico.className = "fg-shotopt-ico";
    ico.innerHTML = ICO_UNDO;
    const lbl = document.createElement("span");
    this.shotOptPillLbl = lbl;
    const key = document.createElement("kbd");
    key.textContent = "U";
    pill.append(ico, lbl, key);
    stop(pill);
    pill.onclick = (e) => {
      e.stopPropagation();
      pill.blur();
      this.toggleShotOptions();
    };
    this.shotOptPill = pill;
    root.appendChild(pill);

    const card = document.createElement("div");
    card.className = "fg-shotopt";
    card.dataset.fgShotOptionsCard = "1";
    card.setAttribute("role", "dialog");
    stop(card);
    this.shotOptCard = card;
    root.appendChild(card);
    this.renderShotOptionsText();
  }

  private renderShotOptionsText(): void {
    if (this.shotOptPillLbl) this.shotOptPillLbl.textContent = L("SLAGVAL", "SHOT OPTIONS");
    if (this.shotOptPill) this.shotOptPill.title = L("Slagval: slå om eller droppa (U)", "Shot options: re-hit or drop (U)");
    const card = this.shotOptCard;
    if (!card) return;
    card.setAttribute("aria-label", L("Slagval", "Shot Options"));
    card.replaceChildren();
    const head = document.createElement("div");
    head.className = "fg-shotopt-head";
    const title = document.createElement("div");
    title.className = "fg-shotopt-title";
    title.textContent = L("SLAGVAL", "SHOT OPTIONS");
    const x = document.createElement("button");
    x.type = "button";
    x.className = "fg-shotopt-x";
    x.textContent = "×";
    x.title = L("Stäng", "Close");
    x.onclick = (e) => {
      e.stopPropagation();
      this.chooseShotOption("continue");
    };
    head.append(title, x);
    card.appendChild(head);
    const hz = this.shotOptHazard;
    if (hz) {
      const note = document.createElement("div");
      note.className = "fg-shotopt-note " + hz;
      note.textContent =
        hz === "water"
          ? L("Bollen hamnade i vatten. Välj hur du vill fortsätta.", "The ball found water. Choose how to continue.")
          : L("Bollen hamnade utanför banan. Välj hur du vill fortsätta.", "The ball went out of bounds. Choose how to continue.");
      card.appendChild(note);
    }
    const opt = (choice: ShotOptionChoice, sv: string, en: string, subSv: string, subEn: string, pen: boolean | null, cls = "") => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "fg-shotopt-btn" + (cls ? " " + cls : "");
      b.dataset.fgShotOption = choice;
      const txt = document.createElement("span");
      txt.className = "fg-shotopt-txt";
      const l = document.createElement("span");
      l.className = "fg-shotopt-lbl";
      l.textContent = L(sv, en);
      txt.appendChild(l);
      if (subSv) {
        const sub = document.createElement("span");
        sub.className = "fg-shotopt-sub";
        sub.textContent = L(subSv, subEn);
        txt.appendChild(sub);
      }
      b.appendChild(txt);
      if (pen !== null) {
        const tag = document.createElement("span");
        tag.className = "fg-shotopt-tag " + (pen ? "pen" : "free");
        tag.textContent = pen ? L("+1 PLIKT", "+1 PENALTY") : L("0 PLIKT", "NO PENALTY");
        b.appendChild(tag);
      }
      b.onclick = (e) => {
        e.stopPropagation();
        b.blur();
        this.chooseShotOption(choice);
      };
      card.appendChild(b);
    };
    opt("mulligan", "Slå om — Mulligan", "Re-hit — Mulligan", "Bollen tillbaka där slaget slogs, slaget stryks", "Ball back where the shot was played, the stroke is taken away", false);
    opt("drop-free", "Droppa på fairway", "Drop on fairway", "Närmaste spelbara fairway i höjd med bollen", "Nearest playable fairway level with the ball", false);
    opt("drop-penalty", "Droppa på fairway", "Drop on fairway", "Närmaste spelbara fairway i höjd med bollen", "Nearest playable fairway level with the ball", true);
    opt("rehit-penalty", "Slå om", "Re-hit", "Slag och distans: spela igen där slaget slogs", "Stroke and distance: play again from where the shot was played", true);
    const contSv = hz ? "Fortsätt (vanligt dropp)" : "Fortsätt — spela bollen";
    const contEn = hz ? "Continue (standard drop)" : "Continue — play as it lies";
    opt("continue", contSv, contEn, "", "", null, "cont");
    // Hole actions: replay this hole from the tee, or move on to the next hole (hidden on the last hole)
    const sess = this.lastSession;
    const hasNext = !sess || sess.currentHole + 1 < sess.totalHoles;
    const row = document.createElement("div");
    row.className = "fg-shotopt-hole" + (hasNext ? "" : " single");
    row.dataset.fgShotOptionsHole = "1";
    const holeBtn = (choice: ShotOptionChoice, sv: string, en: string, icon: string, titleSv: string, titleEn: string) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "fg-shotopt-hbtn";
      b.dataset.fgShotOption = choice;
      const ic = document.createElement("span");
      ic.className = "fg-shotopt-hico";
      ic.innerHTML = icon;
      const t = document.createElement("span");
      t.textContent = L(sv, en);
      b.append(ic, t);
      b.title = L(titleSv, titleEn);
      b.onclick = (e) => {
        e.stopPropagation();
        b.blur();
        this.chooseShotOption(choice);
      };
      row.appendChild(b);
    };
    holeBtn(
      "replay-hole",
      "Spela om hålet",
      "Replay hole",
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/></svg>',
      "Börja om hålet från tee",
      "Start this hole again from the tee",
    );
    if (hasNext) {
      holeBtn(
        "next-hole",
        "Nästa hål",
        "Next hole",
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="M13 6l6 6-6 6"/></svg>',
        "Hoppa över till nästa hål",
        "Skip ahead to the next hole",
      );
    }
    card.appendChild(row);
  }

  private chooseShotOption(choice: ShotOptionChoice): void {
    this.closeShotOptions();
    this.callbacks.onShotOption?.(choice);
  }

  isShotOptionsOpen(): boolean {
    return Boolean(this.shotOptCard?.classList.contains("open"));
  }

  openShotOptions(hazard: ShotOptionHazard = this.shotOptHazard): void {
    if (!this.shotOptAvailable || !this.shotOptCard) return;
    if (hazard !== this.shotOptHazard) {
      this.shotOptHazard = hazard;
    }
    this.renderShotOptionsText();
    this.shotOptCard.classList.add("open");
  }

  closeShotOptions(): void {
    this.shotOptCard?.classList.remove("open");
  }

  private toggleShotOptions(): void {
    if (this.isShotOptionsOpen()) this.chooseShotOption("continue");
    else this.openShotOptions();
  }

  /** Shows / hides the SLAGVAL pill (and the menu entry) after a shot on the current hole. */
  setShotOptions(available: boolean, hazard: ShotOptionHazard = null): void {
    this.shotOptAvailable = available;
    if (!available) this.closeShotOptions();
    if (hazard !== this.shotOptHazard || !available) {
      this.shotOptHazard = available ? hazard : null;
      this.renderShotOptionsText();
    }
    this.shotOptPill?.classList.toggle("show", available);
    if (this.menuShotOptBtn) this.menuShotOptBtn.style.display = available ? "flex" : "none";
  }

  setCanMulligan(can: boolean): void {
    if (this.tbMulliganBtn) {
      this.tbMulliganBtn.disabled = !can;
      this.tbMulliganBtn.classList.toggle("active", can);
    }
    if (this.menuMulliganBtn) {
      this.menuMulliganBtn.style.display = can ? "flex" : "none";
    }
    if (can !== this.canMulligan) {
      this.canMulligan = can;
      this.renderExtraMenu();
    }
  }

  sync(session: FantasySession): void {
    this.lastSession = session;
    if (this.activePlayerIndex !== session.activePlayerIndex && this.lastShot?.juniorChange !== undefined) this.lastShot = null;
    this.activePlayerIndex = session.activePlayerIndex;
    this.renderTelemetryColumns(this.lastShot);
    const hole = this.holes[session.currentHole];
    const courseName = L(this.theme.titleSv, this.theme.titleEn);

    if (this.holeNumEl) this.holeNumEl.textContent = String(session.currentHole + 1);
    if (this.holeCourseEl) this.holeCourseEl.textContent = courseName;
    if (this.menuCourseEl) this.menuCourseEl.textContent = courseName;
    if (this.menuSubEl && hole) {
      // (the hole as long as it is from the tee the player at hand plays)
      const lengthM = this.lastTelemetry?.teeLengthM ?? hole.distanceM;
      this.menuSubEl.textContent = L(
        `Hål ${session.currentHole + 1}/${this.holes.length} · Par ${hole.par ?? 4} · ${lengthM} m`,
        `Hole ${session.currentHole + 1}/${this.holes.length} · Par ${hole.par ?? 4} · ${lengthM} m`,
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
    if (this.summerBtn) this.summerBtn.textContent = L("Sommar", "Summer");
    if (this.autumnBtn) this.autumnBtn.textContent = L("Höst", "Autumn");
    this.syncMenuLabels();
    this.renderPlayerStrip(session);

    if (this.holePanel?.classList.contains("open")) {
      this.renderHoleGrid(session);
    }
    if (this.pgaScorecard?.isOpen()) {
      this.pgaScorecard.render(courseName, this.holes, session);
    }
  }

  /**
   * While the active player's ball is flying or rolling: count the distance left to the pin down live
   * in that player's card (and the hole card). Only the text that changed is touched, and only when
   * the shown figure (whole metres, or decimetres under 40 m as at rest) actually changes.
   */
  setLiveDistanceToPin(distanceToPinM: number): void {
    const d = Math.max(0, distanceToPinM);
    const idx = this.activePlayerIndex;
    const row = this.playerHud[idx];
    if (row && !row.holed) row.distanceToPinM = d;
    if (!row?.holed && this.playerStripEl) {
      const distEl = this.playerStripEl.querySelector<HTMLElement>(`[data-fg-player="${idx}"] .fg-p-dist`);
      if (distEl) {
        const html = playerDistHtml(d);
        if (distEl.dataset.liveDist !== html) {
          distEl.dataset.liveDist = html;
          distEl.innerHTML = html;
        }
      }
    }
    if (this.holeDistEl && this.lastTelemetry) {
      const info = this.lastTelemetry;
      const text =
        (info.lie === "green" || info.lie === "fringe") && d < 40
          ? `${metres(d)} M`
          : `${Math.round(d)} M`;
      if (this.holeDistEl.textContent !== text) this.holeDistEl.textContent = text;
    }
  }

  /** Per-player live figures for the GSPro-style stack: distance left to the pin and the hole stroke. */
  setPlayerHud(rows: { distanceToPinM: number; holeStroke: number; holed: boolean }[]): void {
    this.playerHud = rows;
    if (this.lastSession) this.renderPlayerStrip(this.lastSession);
  }

  setHandedness(hand: "RH" | "LH"): void {
    this.handedness = hand;
    this.renderHand();
  }

  private renderHand(): void {
    const hand = this.handedness;
    if (this.handValEl) {
      this.handValEl.textContent = hand;
      let pct = this.handValEl.parentElement?.querySelector<HTMLElement>(".fg-bl-pct") ?? null;
      if (this.handCarryPct < 100) {
        if (!pct && this.handValEl.parentElement) {
          pct = document.createElement("div");
          pct.className = "fg-bl-pct";
          this.handValEl.parentElement.appendChild(pct);
        }
        if (pct) pct.textContent = this.handCarryPct + "%";
      } else pct?.remove();
    }
    if (this.handTileEl) {
      this.handTileEl.classList.toggle("lh", hand === "LH");
      const t = hand === "RH" ? L("Högerspelare – klicka för vänster", "Right-handed – click for left-handed") : L("Vänsterspelare – klicka för höger", "Left-handed – click for right-handed");
      this.handTileEl.title = t;
      this.handTileEl.setAttribute("aria-label", t);
    }
  }

  private renderPlayerStrip(session: FantasySession): void {
    if (!this.playerStripEl) return;
    const pars = this.holes.map((h) => h.par ?? 4);
    this.playerStripEl.innerHTML = "";
    const multi = session.players.length > 1;

    session.players.forEach((p, idx) => {
      const active = idx === session.activePlayerIndex;
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "fg-player-chip" + (active ? " active" : "");
      chip.style.setProperty("--fg-p-color", p.color);
      chip.dataset.fgPlayer = String(idx);
      const toPar = getPlayerTotalStrokes(p) > 0 ? getPlayerToPar(p, pars) : 0;
      const toParTxt = toPar === 0 ? "E" : toPar > 0 ? `+${toPar}` : `${toPar}`;
      const row = this.playerHud[idx];
      const stroke = row ? row.holeStroke : active && this.lastTelemetry ? this.lastTelemetry.stroke : 1;
      const main = document.createElement("span");
      main.className = "fg-p-main";
      const name = document.createElement("span");
      name.className = "fg-p-name";
      const dot = document.createElement("span");
      dot.className = "fg-p-dot";
      dot.style.background = p.color;
      const nm = document.createElement("span");
      nm.textContent = p.name;
      name.append(dot, nm);
      if (active && multi) {
        const turn = document.createElement("span");
        turn.className = "fg-p-turn";
        turn.textContent = L("TUR", "TURN");
        name.appendChild(turn);
      }
      const sub = document.createElement("span");
      sub.className = "fg-p-sub";
      sub.textContent = isKidsMode() ? L("Slag " + stroke, "Shot " + stroke) : (`${L("Slag", "Shot")} ${stroke} · ${toParTxt}`);
      main.append(name, sub);
      const distEl = document.createElement("span");
      distEl.className = "fg-p-dist";
      if (row) {
        if (row.holed) distEl.textContent = L("I HÅL", "HOLED");
        else distEl.innerHTML = playerDistHtml(row.distanceToPinM);
      }
      if (isKidsMode()) distEl.style.display = "none";
      chip.append(main, distEl);
      chip.onclick = (e) => {
        e.stopPropagation();
        this.toggleScorecard();
      };
      this.playerStripEl?.appendChild(chip);
    });
    this.placeLeftColumn();
  }

  /** The shot telemetry column on the left starts below the player stack so they never overlap. */
  private placeLeftColumn(): void {
    if (!this.leftColEl || !this.playerStripEl) return;
    const r = this.playerStripEl.getBoundingClientRect();
    this.leftColEl.style.top = r.height > 0 ? `${Math.round(r.bottom + 8)}px` : "";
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
      card.className = "fg-hole-opt" + (idx === session.currentHole ? " current" : "");
      const parTxt = h.par ? `Par ${h.par} · ` : "";
      card.innerHTML = `
        <strong style="font-size:12px">${idx + 1}. ${L(h.nameSv, h.nameEn)}</strong>
        <span style="font-size:10.5px;color:#cbd5e1">${parTxt}${this.callbacks.holeLengthM?.(idx) ?? h.distanceM} m</span>
      `;
      card.onclick = () => {
        this.holePanel?.classList.remove("open");
        this.setMenuOpen(false);
        this.callbacks.onSelectHole(idx);
      };
      this.holeGrid.appendChild(card);
    }
  }

  showShotTelemetry(data: ShotTelemetryData): void {
    this.lastShot = data;
    this.shotSeen = true;
    this.renderTelemetryColumns(data);
  }

  hideShotTelemetry(): void {
    this.lastShot = null;
    this.shotSeen = false;
    this.renderTelemetryColumns(null);
  }

  showTurnBanner(session: FantasySession): void {
    if (!this.turnBanner || session.players.length < 2) return;
    const p = getActivePlayer(session);
    this.turnBanner.textContent = L(`${p.name} — DIN TUR`, `${p.name} — YOUR TURN`);
    this.turnBanner.style.borderColor = p.color;
    this.turnBanner.classList.add("show");
    if (this.turnTimer !== null) window.clearTimeout(this.turnTimer);
    this.turnTimer = window.setTimeout(() => {
      this.turnBanner?.classList.remove("show");
    }, 2000);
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

  /** Visible panels the flag marker must keep clear of, including the minimap and the global control bars. */
  hudPanelRects(): HudRect[] {
    if (typeof document === "undefined" || !this.root) return [];
    const now = performance.now();
    const W = window.innerWidth, H = window.innerHeight;
    if (this.panelCache && now - this.panelCacheAt < 100 && this.panelCacheW === W && this.panelCacheH === H) return this.panelCache;
    const els: Element[] = [];
    for (const child of Array.from(this.root.children)) {
      if (child === this.pinBeaconEl || child.classList.contains("fg-pin-beacon")) continue;
      if (child.classList.contains("fg-aim-arrows")) els.push(...Array.from(child.children));
      else els.push(child);
    }
    els.push(...Array.from(document.querySelectorAll(".gmm-card, .sim-status, #ui .topbar, #ui .controls, #ui .hint, .sim-popover, .bd-settings")));
    const out: HudRect[] = [];
    for (const e of new Set(els)) {
      if (this.pinBeaconEl?.contains(e)) continue;
      const r = e.getBoundingClientRect();
      if (r.width < 2 || r.height < 2 || r.right <= 0 || r.bottom <= 0 || r.left >= W || r.top >= H) continue;
      if (r.width >= W * 0.95 && r.height >= H * 0.9) continue;
      const st = getComputedStyle(e);
      if (st.display === "none" || st.visibility === "hidden" || Number(st.opacity) < 0.05) continue;
      const parent = e.parentElement;
      if (parent && parent !== this.root && parent !== document.body) {
        const ps = getComputedStyle(parent);
        if (ps.display === "none" || ps.visibility === "hidden" || Number(ps.opacity) < 0.05) continue;
      }
      out.push({ l: Math.max(0, r.left), t: Math.max(0, r.top), r: Math.min(W, r.right), b: Math.min(H, r.bottom) });
    }
    this.panelCache = out;
    this.panelCacheAt = now;
    this.panelCacheW = W;
    this.panelCacheH = H;
    return out;
  }

  /** Soft black fade over the 3D picture, under the HUD. */
  setFlyoverFade(value: number): void {
    if (typeof document === "undefined") return;
    const a = Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
    if (!this.fadeEl) {
      if (a <= 0) return;
      const el = document.createElement("div");
      el.className = "fg-flyover-fade";
      el.setAttribute("aria-hidden", "true");
      el.style.cssText = "position:fixed;inset:0;background:#000;pointer-events:none;z-index:auto;display:none;opacity:0;";
      const view = document.getElementById("view");
      if (view && view.parentElement) view.parentElement.insertBefore(el, view.nextSibling);
      else document.body.prepend(el);
      this.fadeEl = el;
    }
    const el = this.fadeEl;
    el.style.opacity = a.toFixed(3);
    const display = a > 0 ? "block" : "none";
    if (el.style.display !== display) el.style.display = display;
  }

  /** Screen-space flag marker: over the flag, or at the screen edge with an arrow toward it. */
  setPinMarker(
    marker: (Omit<PinMarkerInput, "cardW" | "cardH" | "panels"> & {
      distText: string;
      elevDir: -1 | 0 | 1;
      elevText: string;
      flyCameraToPinM?: number;
    }) | null,
  ): void {
    const el = this.pinBeaconEl;
    if (!el) return;
    if (!marker) {
      if (el.style.display !== "none") el.style.display = "none";
      return;
    }
    const card = el.querySelector<HTMLElement>(".fg-pin-beacon-card")!;
    const ptr = el.querySelector<HTMLElement>(".fg-pin-beacon-ptr")!;
    const dir = el.querySelector<SVGElement>(".fg-pin-dir")!;
    // During the flyover the marker keeps the flag but drops the tee distance (no metres).
    const flyHole = this.flyoverActive ? "\u2691 " + ((this.lastSession?.currentHole ?? 0) + 1) : "";
    const key = marker.distText + "|" + marker.elevDir + "|" + marker.elevText + "|" + flyHole;
    let measure = this.pinBeaconKey !== key || !el.classList.contains("placed");
    if (this.pinBeaconKey !== key) {
      this.pinBeaconKey = key;
      if (this.pinBeaconDistEl) this.pinBeaconDistEl.textContent = flyHole || marker.distText;
      if (this.pinBeaconElevEl) this.pinBeaconElevEl.style.display = flyHole ? "none" : "";
      if (this.pinBeaconElevEl) {
        this.pinBeaconElevEl.replaceChildren();
        if (marker.elevDir !== 0) {
          const arrow = document.createElement("span");
          arrow.className = "fg-pin-beacon-arrow";
          arrow.textContent = marker.elevDir > 0 ? "▲" : "▼";
          this.pinBeaconElevEl.append(arrow, document.createTextNode(" " + marker.elevText));
        } else this.pinBeaconElevEl.textContent = marker.elevText;
        this.pinBeaconElevEl.classList.toggle("up", marker.elevDir > 0);
        this.pinBeaconElevEl.classList.toggle("down", marker.elevDir < 0);
      }
    }
    el.classList.add("placed");
    el.classList.remove("under");
    if (el.style.display !== "block") { el.style.display = "block"; measure = true; }
    if (measure) {
      // measure the natural size of the card, then give the whole marker a fixed box
      el.style.width = "max-content";
      card.style.width = "max-content";
      this.pinCardW = Math.ceil(card.offsetWidth) || 80;
      this.pinCardH = Math.ceil(card.offsetHeight) || 62;
      card.style.width = "";
    }
    let q: ReturnType<typeof placePinMarker>;
    let flightScale = 1;
    if (this.flyoverActive && marker.flyCameraToPinM !== undefined) {
      // Scale the whole element visually; keep the natural layout for placement.
      const naturalH = this.pinCardH + 22;
      const scale = marker.H * flyoverMarkerFraction(marker.flyCameraToPinM) / naturalH;
      const panels = this.hudPanelRects().map((p) => ({ l: p.l / scale, t: p.t / scale, r: p.r / scale, b: p.b / scale }));
      const small = placePinMarker({
        ...marker, W: marker.W / scale, H: marker.H / scale,
        x: marker.x / scale, y: marker.y / scale, baseX: marker.baseX / scale, baseY: marker.baseY / scale,
        cardW: this.pinCardW, cardH: this.pinCardH, panels, scale: 1,
      });
      q = {
        ...small, l: small.l * scale, t: small.t * scale, w: small.w * scale, h: small.h * scale,
        cardL: small.cardL * scale, cardT: small.cardT * scale,
        cardW: small.cardW * scale, cardH: small.cardH * scale,
        arrowX: small.arrowX * scale, arrowY: small.arrowY * scale,
      };
      el.style.transformOrigin = "0 0";
      el.style.opacity = "1";
      flightScale = scale;
    } else {
      el.style.opacity = "";
      el.style.removeProperty("--pin-scale");
      q = placePinMarker({ ...marker, cardW: this.pinCardW, cardH: this.pinCardH, panels: this.hudPanelRects() });
    }
    card.style.transform = flightScale !== 1 ? "none" : "";
    el.classList.toggle("arrow", q.mode === "arrow");
    el.dataset.mode = q.mode;
    el.style.transform = "translate(" + q.l.toFixed(1) + "px," + q.t.toFixed(1) + "px)" + (flightScale !== 1 ? " scale(" + flightScale.toFixed(4) + ")" : "");
    el.style.width = (q.w / flightScale).toFixed(1) + "px";
    el.style.height = (q.h / flightScale).toFixed(1) + "px";
    card.style.left = ((q.cardL - q.l) / flightScale).toFixed(1) + "px";
    card.style.top = ((q.cardT - q.t) / flightScale).toFixed(1) + "px";
    card.style.width = (q.cardW / flightScale).toFixed(1) + "px";
    if (q.mode === "below") {
      ptr.style.top = "0px";
      ptr.style.clipPath = "polygon(50% 0,100% 100%,0 100%)";
    } else {
      ptr.style.top = (q.cardH / flightScale - 3).toFixed(1) + "px";
      ptr.style.clipPath = "polygon(0 0,100% 0,50% 100%)";
    }
    if (q.mode === "arrow") {
      dir.style.left = ((q.arrowX - q.l) / flightScale).toFixed(1) + "px";
      dir.style.top = ((q.arrowY - q.t) / flightScale).toFixed(1) + "px";
      dir.style.transform = "rotate(" + q.angle.toFixed(4) + "rad)";
    }
  }

  /** The call-out on the screen now, or "" (Swingworld HQ shows it too). */
  calloutShown(): string {
    if (this.holeOutEl?.classList.contains("show") && this.holeOutModel) {
      const m = this.holeOutModel;
      return m.playerName + " · " + L(m.term.sv, m.term.en);
    }
    return this.calloutEl?.classList.contains("show") ? (this.calloutEl.textContent ?? "") : "";
  }

  /** The commentator's line about the shot just played (a caption low on the screen). */
  showCommentary(textSv: string, textEn: string, duration = 3600): void {
    if (!this.commentEl) return;
    this.commentEl.textContent = L(textSv, textEn);
    this.commentEl.classList.add("show");
    if (this.commentTimer !== null) window.clearTimeout(this.commentTimer);
    this.commentTimer = window.setTimeout(() => this.commentEl?.classList.remove("show"), duration);
  }

  hideCommentary(): void {
    if (this.commentTimer !== null) window.clearTimeout(this.commentTimer);
    this.commentTimer = null;
    this.commentEl?.classList.remove("show");
  }

  openPodium(session: FantasySession): void {
    if (!this.podiumBackdrop || !this.podiumCard) return;
    const podium = getFantasyPodium(session);
    const pars = this.holes.map((h) => h.par ?? 4);
    const medals = ["🥇", "🥈", "🥉", "🏅"];

    const rows = podium
      .map((entry) => {
        const total = getPlayerTotalStrokes(entry.player);
        const toPar = getPlayerToPar(entry.player, pars);
        const toParTxt = toPar === 0 ? "E" : toPar > 0 ? `+${toPar}` : `${toPar}`;
        const scoreStr = session.players.some(p=>p.hcp)
          ? L(`Brutto ${total} · Netto ${netStrokes(entry.player)}`, `Gross ${total} · Net ${netStrokes(entry.player)}`)
          : total > 0 ? `${total} (${toParTxt})` : `${entry.player.score} p`;
        return `
          <div class="fg-podium-row${entry.rank === 1 ? " first" : ""}">
            <span>${medals[entry.rank - 1] ?? ""} ${entry.player.name.replaceAll("&", "&amp;").replaceAll("<", "&lt;")}</span>
            <span style="font-size:13.5px;opacity:0.85">${L(entry.awardSv, entry.awardEn)}</span>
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


  // ── HOLE-OUT BANNER & PREVIOUS-HOLE RESULTS ──
  private holeOutEl: HTMLDivElement | null = null;
  private holeOutTimer: number | null = null;
  private holeOutModel: HoleOutBannerModel | null = null;
  private prevResEl: HTMLDivElement | null = null;
  private prevResModel: PrevHoleResults | null = null;
  private prevResPlaceTimer: number | null = null;

  private mountResultFeedback(root: HTMLElement): void {
    const holeOut = document.createElement("div");
    holeOut.className = "fg-holeout";
    holeOut.dataset.fgHoleout = "1";
    holeOut.setAttribute("role", "status");
    holeOut.setAttribute("aria-live", "polite");
    this.holeOutEl = holeOut;
    root.appendChild(holeOut);

    const prev = document.createElement("div");
    prev.className = "fg-prevres";
    prev.dataset.fgPrevres = "1";
    prev.setAttribute("role", "status");
    prev.title = L("Klicka för att dölja", "Click to hide");
    prev.addEventListener("click", (e) => {
      e.stopPropagation();
      this.hidePreviousHoleResults();
    });
    this.prevResEl = prev;
    root.appendChild(prev);
  }

  /** Big celebratory banner: what the player who just holed out scored. */
  showHoleOutBanner(model: HoleOutBannerModel, duration = 3600): void {
    const el = this.holeOutEl;
    if (!el) return;
    this.holeOutModel = model;
    this.renderHoleOutBanner();
    el.classList.remove("show");
    // restart the pop animation when one player holes out right after another
    void el.offsetWidth;
    el.classList.add("show");
    if (this.holeOutTimer !== null) window.clearTimeout(this.holeOutTimer);
    this.holeOutTimer = window.setTimeout(() => {
      this.holeOutTimer = null;
      this.holeOutEl?.classList.remove("show");
    }, duration);
  }

  hideHoleOutBanner(): void {
    if (this.holeOutTimer !== null) window.clearTimeout(this.holeOutTimer);
    this.holeOutTimer = null;
    this.holeOutEl?.classList.remove("show");
  }

  private renderHoleOutBanner(): void {
    const el = this.holeOutEl;
    const m = this.holeOutModel;
    if (!el || !m) return;
    el.classList.remove("tone-gold", "tone-birdie", "tone-par", "tone-bogey", "tone-over");
    el.classList.add("tone-" + m.term.tone);
    el.style.setProperty("--fg-ho-player", m.color);
    el.replaceChildren();
    const kindText =
      m.kind === "gimme"
        ? "GIMME ✓"
        : m.kind === "autoputt"
          ? L("AUTO-PUTT (+" + m.autoPutt + ") ✓", "AUTO-PUTT (+" + m.autoPutt + ") ✓")
          : m.kind === "pickedup"
            ? L("Bollen upplockad", "Picked up")
            : "";
    const kind = document.createElement("div");
    kind.className = "fg-holeout-kind";
    kind.textContent = kindText;
    const term = document.createElement("div");
    term.className = "fg-holeout-term";
    term.textContent = L(m.term.sv, m.term.en);
    const player = document.createElement("div");
    player.className = "fg-holeout-player";
    const dot = document.createElement("span");
    dot.className = "fg-holeout-dot";
    const name = document.createElement("span");
    name.textContent = m.playerName;
    player.append(dot, name);
    const detail = document.createElement("div");
    detail.className = "fg-holeout-detail";
    const strokes = document.createElement("span");
    strokes.textContent =
      m.strokes === 1
        ? L("1 slag (Par " + m.par + ")", "1 stroke (Par " + m.par + ")")
        : L(m.strokes + " slag (Par " + m.par + ")", m.strokes + " strokes (Par " + m.par + ")");
    const total = document.createElement("span");
    total.className = "fg-holeout-total";
    const totalLbl = document.createElement("small");
    totalLbl.textContent = L("Totalt", "Total");
    total.append(totalLbl, document.createTextNode(formatToPar(m.toPar)));
    detail.append(strokes, total);
    el.append(kind, term, player, detail);
  }

  /** Results of the hole just played, on the next hole until its first shot. */
  showPreviousHoleResults(model: PrevHoleResults): void {
    if (!this.prevResEl) return;
    this.prevResModel = model;
    this.renderPreviousHoleResults();
    this.prevResEl.classList.remove("show");
    void this.prevResEl.offsetWidth;
    this.prevResEl.classList.add("show");
    this.placePreviousHoleResults();
    // the player stack is laid out a frame later on a fresh hole
    if (this.prevResPlaceTimer !== null) window.clearTimeout(this.prevResPlaceTimer);
    this.prevResPlaceTimer = window.setTimeout(() => {
      this.prevResPlaceTimer = null;
      this.placePreviousHoleResults();
    }, 120);
  }

  hidePreviousHoleResults(): void {
    this.prevResModel = null;
    this.prevResEl?.classList.remove("show");
    if (this.prevResPlaceTimer !== null) window.clearTimeout(this.prevResPlaceTimer);
    this.prevResPlaceTimer = null;
  }

  previousHoleResultsShown(): boolean {
    return Boolean(this.prevResEl?.classList.contains("show"));
  }

  private placePreviousHoleResults(): void {
    const el = this.prevResEl;
    if (!el || !this.playerStripEl) return;
    const r = this.playerStripEl.getBoundingClientRect();
    if (r.height > 0) el.style.top = Math.round(r.bottom + 12) + "px";
  }

  private renderPreviousHoleResults(): void {
    const el = this.prevResEl;
    const m = this.prevResModel;
    if (!el || !m) return;
    el.replaceChildren();
    el.title = L("Klicka för att dölja", "Click to hide");
    const head = document.createElement("div");
    head.className = "fg-prevres-head";
    const title = document.createElement("div");
    title.className = "fg-prevres-title";
    title.textContent = L(
      "Resultat Hål " + m.holeNumber + " · Par " + m.par,
      "Hole " + m.holeNumber + " Results · Par " + m.par,
    );
    const x = document.createElement("button");
    x.type = "button";
    x.className = "fg-prevres-x";
    x.setAttribute("aria-label", L("Dölj", "Hide"));
    x.textContent = "×";
    head.append(title, x);
    const cols = document.createElement("div");
    cols.className = "fg-prevres-cols";
    for (const t of [L("Spelare", "Player"), L("Slag", "Strokes"), L("Resultat", "Score"), L("Totalt", "Total")]) {
      const s = document.createElement("span");
      s.textContent = t;
      cols.appendChild(s);
    }
    el.append(head, cols);
    for (const row of m.rows) {
      const r = document.createElement("div");
      r.className = "fg-prevres-row";
      const name = document.createElement("span");
      name.className = "fg-prevres-name";
      const dot = document.createElement("span");
      dot.className = "fg-prevres-dot";
      dot.style.setProperty("--fg-pr-color", row.color);
      const nm = document.createElement("span");
      nm.textContent = row.name;
      nm.style.overflow = "hidden";
      nm.style.textOverflow = "ellipsis";
      name.append(dot, nm);
      const strokes = document.createElement("span");
      strokes.className = "fg-prevres-strokes";
      strokes.textContent = row.strokes > 0 ? String(row.strokes) : "–";
      const badge = document.createElement("span");
      badge.className = "fg-prevres-badge tone-" + row.term.tone;
      badge.textContent = row.strokes > 0 ? L(row.term.badgeSv, row.term.badgeEn) : "–";
      const total = document.createElement("span");
      total.className = "fg-prevres-total";
      total.textContent = formatToPar(row.toPar);
      r.append(name, strokes, badge, total);
      el.appendChild(r);
    }
    const foot = document.createElement("div");
    foot.className = "fg-prevres-foot";
    foot.textContent = L("Visas tills första slaget · klicka för att dölja", "Shown until the first shot · click to hide");
    el.appendChild(foot);
  }

  dispose(): void {
    this.restoreGolfLayout();
    this.hideHoleOutBanner();
    this.hidePreviousHoleResults();
    this.setMenuOpen(false);
    this.menuAbort.abort();
    this.unsubLocale();
    this.unsubProfile();
    this.unsubBallPrefs();
    if (this.turnTimer !== null) window.clearTimeout(this.turnTimer);
    if (this.calloutTimer !== null) window.clearTimeout(this.calloutTimer);
    if (typeof document !== "undefined" && document.body) {
      document.body.classList.remove("fantasy-active", this.theme.worldClass, "fg-golf", "fg-golf-kids", "fg-golf-fly", "fg-golf-fly-end", "fg-golf-debug");
    }
    this.pgaScorecard?.dispose();
    this.rendererBadgeWatch?.disconnect();
    this.rendererBadgeWatch = null;
    this.fadeEl?.remove();
    this.fadeEl = null;
        this.styleSplashEl?.remove();
    this.root?.remove();
  }
}

