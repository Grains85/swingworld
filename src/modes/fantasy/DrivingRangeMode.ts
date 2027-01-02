import * as THREE from "three";
import type { BallReadyEvent, ShotEvent, ShotImpactEvent } from "../../core/events";
import { getParty } from "../../core/party";
import { playerAssistLevel } from "./course/roundSetup";
import { getLocale, L, onLocaleChange } from "../../i18n/index";
import { BALL_RADIUS, createBallState, type BallState } from "../../physics/golfBall";
import { groundNormal, RANGE_GRAVITY, stepRangeBall } from "../../physics/rangeFlight";

const RANGE_FLAT = { x: 0, y: 1, z: 0 };
import { launchFromShot } from "../../physics/launch";
import { assistProfile, getBallDynamics, GRAVITY_PRESETS, GRAVITY_SCALE, onBallDynamicsChange, setBallDynamics, type GravityPreset } from "./course/ballDynamics";
import { createHorizonCylinder } from "../arena/proArenaAssets";
import { buildNordicSpruce, buildOrganicDeciduousTree } from "../pony/ponyScenery";
import { CameraShake, createAaaSceneHandle, type AaaSceneHandle } from "../shared/aaaVisuals";
import { createAtmosphere, type AtmosphereHandle } from "../../core/atmosphere";
import { createRealGolfBall, fitGolfBallToView } from "../shared/golfBallMesh";
import type { GameMode, ModeContext } from "../types";
import { spotUnderClick, solveClickLaunch } from "../shared/clickAim";
import { clampAlongShot } from "../shared/clickPoint";
import type { HqFrame, HqSource } from "./course/hq/hqHole";
import { buildMiniGameHqHole } from "../shared/hqMiniGame";
import {
  computeWindAccel,
  computeWindRelativeAngle,
  generateHoleWind,
  getWindLabel,
  type GolfWindState,
  type WindMode,
} from "./course/courseWind";
import { focusCourseLook, getGolfLaunchOptions, getSeason, releaseCourseLook, setGolfLaunchOptions, setSeason, setVisualStyle, type Season, type VisualStyle } from "./course/golfLaunchOptions";
import { buildBranchingBotanicalForest, buildDrivingRangeInstancedGrass, createRealisticSkyDome, type BranchingTreePlacement, type RealisticSkyDomeHandle } from "./course/realisticPipeline";
import { ShotTracer3D, TRACER_HEX_CSS, TRACER_PALETTE } from "./course/shotTracer";
import { populateRealisticForest } from "./course/realistic/courseForest";
import { buildGroundData, type RealisticGroundData } from "./course/realistic/groundData";
import { RealisticSceneController } from "./course/realistic/sceneController";
import { createRealisticTerrainMaterial } from "./course/realistic/terrainMaterial";
import { buildRealisticBunkerLips } from "./course/realistic/bunkerLips";
import { realisticView } from "./course/realistic/viewState";
import { FantasyFxSystem } from "./fantasyFx";
import type { AnalyticsShot } from "./golfAnalytics";
import { RangeAnalysisPanel } from "./rangeAnalysisPanel";
import { kidsResult, kidsScreenOf } from "../../ui/kidsResult";

type ClubId = "Driver" | "3W" | "5i" | "7i" | "9i" | "PW" | "SW";

type ClubSpec = {
  id: ClubId;
  labelSv: string;
  labelEn: string;
  refSpeedMs: number;
  refLaunchDeg: number;
  refBackspinRpm: number;
};

const CLUBS: ClubSpec[] = [
  { id: "Driver", labelSv: "Driver", labelEn: "Driver", refSpeedMs: 68, refLaunchDeg: 11.5, refBackspinRpm: 2450 },
  { id: "3W", labelSv: "3W", labelEn: "3W", refSpeedMs: 63, refLaunchDeg: 13.0, refBackspinRpm: 3200 },
  { id: "5i", labelSv: "5i", labelEn: "5i", refSpeedMs: 56, refLaunchDeg: 15.5, refBackspinRpm: 4800 },
  { id: "7i", labelSv: "7i", labelEn: "7i", refSpeedMs: 51, refLaunchDeg: 18.5, refBackspinRpm: 6200 },
  { id: "9i", labelSv: "9i", labelEn: "9i", refSpeedMs: 45, refLaunchDeg: 23.0, refBackspinRpm: 7600 },
  { id: "PW", labelSv: "PW", labelEn: "PW", refSpeedMs: 41, refLaunchDeg: 26.5, refBackspinRpm: 8600 },
  { id: "SW", labelSv: "SW", labelEn: "SW", refSpeedMs: 34, refLaunchDeg: 31.0, refBackspinRpm: 9400 },
];

type TargetGreen = {
  distanceM: number;
  x: number;
  z: number;
  radius: number;
  flagColor: number;
  label: string;
};

const TARGET_GREENS: TargetGreen[] = [
  { distanceM: 50, x: -10, z: -50, radius: 6.2, flagColor: 0xef4444, label: "50m" },
  { distanceM: 80, x: 12, z: -80, radius: 6.8, flagColor: 0xf97316, label: "80m" },
  { distanceM: 100, x: -14, z: -100, radius: 7.4, flagColor: 0xfacc15, label: "100m" },
  { distanceM: 125, x: 11, z: -125, radius: 8.0, flagColor: 0x22c55e, label: "125m" },
  { distanceM: 150, x: -9, z: -150, radius: 8.6, flagColor: 0x38bdf8, label: "150m" },
  { distanceM: 180, x: 14, z: -180, radius: 9.2, flagColor: 0xa855f7, label: "180m" },
  { distanceM: 220, x: -11, z: -220, radius: 9.8, flagColor: 0xf43f5e, label: "220m" },
  { distanceM: 260, x: 6, z: -260, radius: 10.6, flagColor: 0xf8fafc, label: "260m" },
];

export type RangeShotRecord = {
  owner: { name: string; color: string } | null;
  index: number;
  club: ClubId;
  colorCss: string;
  colorHex: number;
  carryM: number;
  totalM: number;
  offlineM: number;
  carryX: number;
  carryZ: number;
  finalX: number;
  finalZ: number;
  ballSpeedMs: number;
  ballSpeedMph: number;
  launchDeg: number;
  peakHeightM: number;
  backspinRpm: number;
  sidespinRpm: number;
  descentDeg: number;
  targetProximity?: { label: string; distM: number };
  /** Full launch-monitor data set for the analysis panel (club data, shape, practice score). */
  analytics?: AnalyticsShot;
};

type FlagAnimEntry = {
  pivot: THREE.Group;
  geo: THREE.PlaneGeometry;
  basePos: Float32Array;
  phase: number;
};

const MAX_TRACERS = 6;
const STYLE_ID = "swingworld-driving-range-style";

const RANGE_CSS = [
  "body.dr-active [data-hint], body.dr-active [data-topbar]{display:none !important;}",
  ".dr-hud{position:fixed;inset:0;pointer-events:none;z-index:18;font-family:'SF Pro Display','Segoe UI',system-ui,-apple-system,sans-serif;color:#f8fafc;user-select:none;}",
  ".dr-top-left{position:fixed;top:12px;left:12px;display:flex;align-items:center;gap:8px;pointer-events:auto;}",
  ".dr-pill{display:flex;align-items:center;gap:8px;padding:7px 13px;border-radius:14px;background:rgba(8,14,26,0.84);border:1.5px solid rgba(56,189,248,0.34);backdrop-filter:blur(14px);box-shadow:0 10px 28px rgba(0,0,0,0.45);}",
  ".dr-brand{font-weight:900;font-size:16px;letter-spacing:0.06em;display:flex;align-items:center;gap:7px;color:#fff;}",
  ".dr-brand-accent{color:#38bdf8;}",
  ".dr-btn{appearance:none;border:1px solid rgba(255,255,255,0.14);background:rgba(255,255,255,0.08);color:#f1f5f9;font-weight:800;font-size:13px;padding:7px 12px;border-radius:10px;cursor:pointer;transition:transform 0.12s,background 0.15s,border-color 0.15s;}",
  ".dr-btn:hover{background:rgba(255,255,255,0.18);transform:translateY(-1px);}",
  ".dr-menu-btn{height:42px;min-width:108px;padding:0 15px;display:inline-flex;align-items:center;justify-content:center;gap:8px;border-radius:8px;background:rgba(15,24,36,0.88);border:1px solid rgba(148,163,184,0.28);backdrop-filter:blur(12px);color:rgba(241,245,249,0.94);font-size:0.84rem;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;box-shadow:0 6px 20px rgba(0,0,0,0.42);}",
  ".dr-menu-btn:hover{background:rgba(28,46,68,0.95);border-color:rgba(56,189,248,0.58);color:#fff;transform:none;}",
  ".dr-wind-pill{display:flex;align-items:center;gap:8px;padding:6px 12px;border-radius:14px;background:rgba(8,14,26,0.84);border:1.5px solid rgba(56,189,248,0.32);backdrop-filter:blur(14px);cursor:pointer;}",
  ".dr-wind-arrow{width:22px;height:22px;display:inline-flex;align-items:center;justify-content:center;border-radius:50%;background:rgba(56,189,248,0.18);color:#38bdf8;font-size:13px;font-weight:900;transition:transform 0.35s ease;}",
  ".dr-wind-text{font-size:13px;font-weight:800;color:#e2e8f0;font-variant-numeric:tabular-nums;}",
  ".dr-right-panel{position:fixed;top:12px;right:12px;width:292px;display:flex;flex-direction:column;gap:10px;padding:12px;border-radius:18px;background:rgba(8,14,26,0.86);border:1.5px solid rgba(56,189,248,0.30);backdrop-filter:blur(16px);box-shadow:0 16px 40px rgba(0,0,0,0.52);pointer-events:auto;}",
  ".dr-panel-head{display:flex;align-items:center;justify-content:space-between;gap:8px;}",
  ".dr-panel-title{font-size:12px;font-weight:900;letter-spacing:0.1em;text-transform:uppercase;color:#94a3b8;}",
  ".dr-panel-count{font-size:12px;font-weight:800;color:#38bdf8;font-variant-numeric:tabular-nums;}",
  ".dr-chart-wrap{position:relative;width:100%;height:305px;border-radius:12px;overflow:hidden;border:1px solid rgba(255,255,255,0.1);background:#071120;}",
  ".dr-chart-canvas{width:100%;height:100%;display:block;}",
  ".dr-club-row{display:grid;grid-template-columns:repeat(7,1fr);gap:4px;}",
  ".dr-club-btn{appearance:none;border:1px solid rgba(255,255,255,0.16);background:rgba(255,255,255,0.08);color:#e2e8f0;font-weight:800;font-size:12.5px;padding:6px 2px;border-radius:8px;cursor:pointer;text-align:center;transition:all 0.12s;}",
  ".dr-club-btn:hover{background:rgba(255,255,255,0.16);color:#fff;}",
  ".dr-club-btn.active{background:#38bdf8;color:#05101d;border-color:#7dd3fc;box-shadow:0 0 12px rgba(56,189,248,0.45);}",
  ".dr-controls-row{display:grid;grid-template-columns:1fr auto;gap:6px;align-items:center;}",
  ".dr-wind-seg{display:grid;grid-template-columns:repeat(3,1fr);gap:3px;padding:3px;border-radius:10px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.1);}",
  ".dr-wind-opt{appearance:none;border:none;background:transparent;color:#cbd5e1;font-weight:800;font-size:12.5px;padding:5px 4px;border-radius:7px;cursor:pointer;transition:all 0.12s;}",
  ".dr-wind-opt.active{background:#0ea5e9;color:#04101f;}",
  ".dr-summary-row{display:flex;justify-content:space-between;font-size:12px;font-weight:700;color:#cbd5e1;padding:2px 2px 0;font-variant-numeric:tabular-nums;}",
  ".dr-owner{position:absolute;bottom:calc(100% + 5px);left:0;background:#091628ed;border-left:6px solid;border-radius:8px;color:white;font-size:17px;font-weight:800;padding:7px 14px;max-width:42vw;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}",
  ".dr-telemetry-bar{position:fixed;left:18px;right:18px;bottom:14px;display:grid;grid-template-columns:repeat(8,1fr) auto;gap:8px;padding:10px 14px;border-radius:18px;background:rgba(7,12,24,0.88);border:1.5px solid rgba(56,189,248,0.34);backdrop-filter:blur(16px);box-shadow:0 16px 40px rgba(0,0,0,0.58);pointer-events:auto;align-items:center;}",
  ".dr-metric{display:flex;flex-direction:column;gap:2px;padding:4px 8px;border-radius:10px;background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.06);}",
  ".dr-metric.primary{background:rgba(56,189,248,0.14);border-color:rgba(56,189,248,0.36);}",
  ".dr-metric-label{font-size:12px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:#cbd5e1;}",
  ".dr-metric-val{font-size:24px;font-weight:900;line-height:1.05;color:#f8fafc;font-variant-numeric:tabular-nums;}",
  ".dr-metric.primary .dr-metric-val{color:#38bdf8;}",
  // a figure that is still counting while the ball is on its way
  ".dr-metric-val.dr-live,.dr-metric.primary .dr-metric-val.dr-live{color:#fcd34d;}",
  ".dr-metric-sub{font-size:12.5px;font-weight:700;color:#cbd5e1;font-variant-numeric:tabular-nums;}",
  ".dr-prox-badge{display:flex;flex-direction:column;align-items:center;justify-content:center;min-width:128px;padding:7px 12px;border-radius:12px;background:rgba(34,197,94,0.16);border:1.5px solid rgba(74,222,128,0.45);text-align:center;}",
  ".dr-prox-badge.empty{background:rgba(255,255,255,0.04);border-color:rgba(255,255,255,0.1);}",
  ".dr-prox-label{font-size:12px;font-weight:900;letter-spacing:0.08em;text-transform:uppercase;color:#86efac;}",
  ".dr-prox-badge.empty .dr-prox-label{color:#64748b;}",
  ".dr-prox-val{font-size:17px;font-weight:900;color:#f8fafc;font-variant-numeric:tabular-nums;}",
  ".dr-callout{position:fixed;top:76px;left:50%;transform:translateX(-50%) scale(0.92);padding:10px 24px;border-radius:999px;background:rgba(8,14,26,0.92);border:2px solid #38bdf8;color:#fff;font-weight:900;font-size:20px;box-shadow:0 14px 36px rgba(0,0,0,0.55);opacity:0;transition:opacity 0.22s,transform 0.22s;pointer-events:none;}",
  ".dr-callout.show{opacity:1;transform:translateX(-50%) scale(1);}",
].join("\n");

function ensureRangeStyle(): void {
  if (typeof document === "undefined") return;
  if (document.getElementById(STYLE_ID)) return;
  const st = document.createElement("style");
  st.id = STYLE_ID;
  st.textContent = RANGE_CSS;
  document.head.appendChild(st);
}

function createRangeTurfTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const w = 1024;
  const h = 2048;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const pxPerMeterZ = h / 320;
  const pxPerMeterX = w / 140;

  for (let m = -20; m <= 300; m += 10) {
    const stripeIdx = Math.floor((m + 20) / 10);
    const yTop = h - (m + 30) * pxPerMeterZ;
    const stripeH = 10 * pxPerMeterZ + 1;
    ctx.fillStyle = stripeIdx % 2 === 0 ? "#2f7d32" : "#256a29";
    ctx.fillRect(0, yTop, w, stripeH);
  }

  const roughLeftW = (70 - 42) * pxPerMeterX;
  ctx.fillStyle = "rgba(18, 52, 22, 0.42)";
  ctx.fillRect(0, 0, roughLeftW, h);
  ctx.fillRect(w - roughLeftW, 0, roughLeftW, h);

  for (let i = 0; i < 16000; i++) {
    const gx = Math.random() * w;
    const gy = Math.random() * h;
    ctx.fillStyle = i % 2 === 0 ? "rgba(255,255,255,0.032)" : "rgba(0,0,0,0.045)";
    ctx.fillRect(gx, gy, 2, 3);
  }

  for (const dist of [50, 100, 150, 200, 250]) {
    const y = h - (dist + 20) * pxPerMeterZ;
    ctx.strokeStyle = "rgba(255,255,255,0.22)";
    ctx.lineWidth = 3;
    ctx.setLineDash([16, 14]);
    ctx.beginPath();
    ctx.moveTo(roughLeftW, y);
    ctx.lineTo(w - roughLeftW, y);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = "rgba(255,255,255,0.45)";
    ctx.font = "900 34px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(dist + "m", roughLeftW + 64, y - 10);
    ctx.fillText(dist + "m", w - roughLeftW - 64, y - 10);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createDistanceSignTexture(label: string, accentHex: number): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = "#0a1628";
  ctx.fillRect(0, 0, 256, 128);
  const accent = "#" + accentHex.toString(16).padStart(6, "0");
  ctx.strokeStyle = accent;
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, 240, 112);

  ctx.fillStyle = "#ffffff";
  ctx.font = "900 62px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, 128, 68);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createFlagPennantTexture(label: string, colorHex: number): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 144;
  const ctx = c.getContext("2d");
  if (!ctx) return null;

  const col = "#" + colorHex.toString(16).padStart(6, "0");
  ctx.fillStyle = col;
  ctx.fillRect(0, 0, 256, 144);
  ctx.fillStyle = "rgba(255,255,255,0.22)";
  ctx.fillRect(0, 0, 256, 20);
  ctx.fillRect(0, 124, 256, 20);

  ctx.fillStyle = colorHex === 0xf8fafc || colorHex === 0xfacc15 ? "#0f172a" : "#ffffff";
  ctx.font = "900 58px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, 128, 76);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRealisticDistanceBoardTexture(label: string): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = "#f2efe6";
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = "#2b3b28";
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 240, 112);

  ctx.fillStyle = "#1a2618";
  ctx.font = "900 58px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, 128, 66);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** The longest a shot on the range is followed (s). */
const RANGE_SHOT_MAX_S = 20;
/** The length of one step of a ball's flight and run on the range (s). */
const RANGE_STEP_S = 1 / 240;

export class DrivingRangeMode implements GameMode, HqSource {
  readonly id = "driving-range" as const;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;

  private readonly ctx: ModeContext;
  private readonly aaa: AaaSceneHandle;
  private readonly fx: FantasyFxSystem;
  private readonly shake = new CameraShake();

  private readonly ballMesh: THREE.Mesh;
  /** Where the drawn ball stands: on the tee, or on the ground under the ball in play. */
  private readonly ballFoot = new THREE.Vector3();
  private ballDrawRadius = 0.021335;
  /** Top of the tee in the bay now built (m). */
  private teeTopY = 0.0975;
  private readonly disposables: { dispose(): void }[] = [];
  private readonly envGroup = new THREE.Group();
  private envDisposables: { dispose(): void }[] = [];
  private visualStyle: VisualStyle;
  private readonly horizonMesh: THREE.Mesh;
  private readonly realisticSky: RealisticSkyDomeHandle;
  private readonly atmosphere: AtmosphereHandle;
  private envUpdaters: ((t: number) => void)[] = [];
  private realistic: RealisticSceneController | null = null;
  private realisticGround: RealisticGroundData | null = null;
  private rimLight: THREE.DirectionalLight | null = null;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly flags: FlagAnimEntry[] = [];
  private readonly tracers: ShotTracer3D[] = [];
  private readonly shots: RangeShotRecord[] = [];

  private activeTracer: ShotTracer3D | null = null;
  private activeTrailPts: THREE.Vector3[] = [];
  private ballState: BallState | null = null;
  private readonly flightAcc = { x: 0, y: 0, z: 0 };
  private readonly flightNormal = { x: 0, y: 1, z: 0 };
  /** Frame time not yet turned into steps of the flight. */
  private flightStepLeft = 0;
  private inFlight = false;
  private flightTime = 0;
  private settleTimer = 0;
  private liveBarTimer = 0;
  private resetTimer = 0;
  private elapsed = 0;
  private aimHeading = 0;
  private selectedClub: ClubId = "7i";
  private wind: GolfWindState;

  private shotBallSpeedMs = 0;
  private shotLaunchDeg = 0;
  private shotBackspinRpm = 0;
  private shotSidespinRpm = 0;
  private shotPeakY = 0;
  private shotCarryRecorded = false;
  private shotCarryX = 0;
  private shotCarryZ = 0;
  private shotDescentDeg = 0;
  private shotLaunchDirDeg = 0;
  private shotHangTimeS = 0;
  private shotClubData: { clubSpeedMph?: number; clubPathDeg?: number; faceAngleDeg?: number } = {};
  private analysis: RangeAnalysisPanel | null = null;
  private shotCounter = 0;

  private readonly teeCamPos = new THREE.Vector3(0.45, 2.55, 6.4);
  private readonly teeCamLook = new THREE.Vector3(0, 4.2, -95);
  private readonly camCurrentLook = new THREE.Vector3(0, 4.2, -95);

  private hudRoot: HTMLDivElement | null = null;
  private chartCanvas: HTMLCanvasElement | null = null;
  private calloutEl: HTMLDivElement | null = null;
  private calloutTimer = 0;
  private unsubLocale: (() => void) | null = null;
  private unsubDynamics: (() => void) | null = null;
  private keyHandler: ((e: KeyboardEvent) => void) | null = null;

  constructor(ctx: ModeContext) {
    this.ctx = ctx;
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0xc6e2f7, 210, 560);

    this.camera = new THREE.PerspectiveCamera(48, window.innerWidth / Math.max(1, window.innerHeight), 0.2, 760);
    this.camera.position.copy(this.teeCamPos);
    this.camera.lookAt(this.teeCamLook);

    this.aaa = createAaaSceneHandle(this.scene, "countryside-golden");
    this.fx = new FantasyFxSystem(this.scene);

    // the range opens in its own look, not in the one last played on a course
    focusCourseLook("driving-range");
    const opts = getGolfLaunchOptions();
    this.wind = generateHoleWind(opts.windMode, 7);
    this.visualStyle = opts.visualStyle;

    if (ctx.renderer?.shadowMap) {
      ctx.renderer.shadowMap.enabled = true;
      ctx.renderer.shadowMap.type = THREE.PCFShadowMap; // (three r188 has no soft PCF: asking for it only logs a warning and gives this)
    }

    const hemi = new THREE.HemisphereLight(0xcce8ff, 0x2d5a27, 0.88);
    this.hemiLight = hemi;
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff1d6, 1.95);
    this.sunLight = sun;
    sun.position.set(70, 86, 48);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 360;
    sun.shadow.camera.left = -95;
    sun.shadow.camera.right = 95;
    sun.shadow.camera.top = 180;
    sun.shadow.camera.bottom = -160;
    sun.shadow.bias = -0.00035;
    sun.shadow.normalBias = 0.04;
    sun.target.position.set(0, 0, -110);
    this.scene.add(sun);
    this.scene.add(sun.target);

    const rim = new THREE.DirectionalLight(0xcfe8ff, 0.55);
    rim.position.set(-65, 44, -140);
    this.scene.add(rim);
    this.rimLight = rim;
    this.realistic = new RealisticSceneController(this.scene, this.camera);

    const horizon = createHorizonCylinder({
      url: "/assets/arenas/train-alpine-horizon.webp",
      radius: 365,
      height: 155,
      bottomY: -34,
      repeatX: 2,
      fallbackColor: 0x9ec5e6,
      fog: false,
    });
    horizon.position.set(0, 0, -135);
    const hMat = horizon.material as THREE.MeshBasicMaterial;
    if (typeof document !== "undefined") {
      const ac = document.createElement("canvas");
      ac.width = 4;
      ac.height = 128;
      const actx = ac.getContext("2d");
      if (actx) {
        const g = actx.createLinearGradient(0, 0, 0, 128);
        g.addColorStop(0.0, "#000000");
        g.addColorStop(0.32, "#000000");
        g.addColorStop(0.62, "#ffffff");
        g.addColorStop(1.0, "#ffffff");
        actx.fillStyle = g;
        actx.fillRect(0, 0, 4, 128);
        const alphaTex = new THREE.CanvasTexture(ac);
        hMat.alphaMap = alphaTex;
        hMat.transparent = true;
        hMat.depthWrite = false;
        this.disposables.push(alphaTex);
      }
    }
    this.horizonMesh = horizon;
    this.scene.add(horizon);

    this.realisticSky = createRealisticSkyDome(540);
    this.realisticSky.mesh.position.set(0, 0, -135);
    this.scene.add(this.realisticSky.mesh);
    this.disposables.push(this.realisticSky);
    this.atmosphere = createAtmosphere(this.scene, "driving-range", {
      centerZ: -135,
      horizonY: -10,
      includeSkyDome: false,
    });
    this.disposables.push(this.atmosphere);
    this.scene.add(this.envGroup);

    this.rebuildEnvironment();

    // a real ball at its real size (sized for the camera each frame in render)
    this.ballMesh = createRealGolfBall();
    this.placeBall(0, this.teeTopY, 0);
    this.scene.add(this.ballMesh);

    this.buildHud();
    this.unsubLocale = onLocaleChange(() => this.refreshHudLabels());
    this.unsubDynamics = onBallDynamicsChange(() => this.syncDynamicsUi());
    this.keyHandler = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") {
        this.aimHeading = Math.max(-0.42, this.aimHeading - 0.04);
      } else if (e.key === "ArrowRight") {
        this.aimHeading = Math.min(0.42, this.aimHeading + 0.04);
      }
    };
    if (typeof window !== "undefined") {
      window.addEventListener("keydown", this.keyHandler);
    }
  }

  /**
   * The click solver asks for the ground millions of times. Inside the range the answer is kept on a
   * 0.125 m grid and read back bilinearly; the grid is fine enough that the solved shots are unchanged.
   */
  private static readonly GH_X0 = -80;
  private static readonly GH_Z0 = -320;
  private static readonly GH_W = 1281;
  private static readonly GH_H = 2721;
  private groundH: Float64Array | null = null;
  private groundKnown: Uint8Array | null = null;
  private groundNode(ix: number, iz: number): number {
    const k = ix * DrivingRangeMode.GH_H + iz;
    if (this.groundKnown![k]) return this.groundH![k]!;
    const y = this.groundExact(DrivingRangeMode.GH_X0 + ix * 0.125, DrivingRangeMode.GH_Z0 + iz * 0.125);
    this.groundH![k] = y;
    this.groundKnown![k] = 1;
    return y;
  }
  private sampleGroundY(x: number, z: number): number {
    if (!this.solvingClick || this.exactGround) return this.groundExact(x, z);
    const gx = (x - DrivingRangeMode.GH_X0) / 0.125, gz = (z - DrivingRangeMode.GH_Z0) / 0.125;
    const ix = Math.floor(gx), iz = Math.floor(gz);
    if (ix < 0 || iz < 0 || ix + 1 >= DrivingRangeMode.GH_W || iz + 1 >= DrivingRangeMode.GH_H) return this.groundExact(x, z);
    if (!this.groundH) {
      this.groundH = new Float64Array(DrivingRangeMode.GH_W * DrivingRangeMode.GH_H);
      this.groundKnown = new Uint8Array(DrivingRangeMode.GH_W * DrivingRangeMode.GH_H);
    }
    const fx = gx - ix, fz = gz - iz;
    const a = this.groundNode(ix, iz), b = this.groundNode(ix + 1, iz);
    const c = this.groundNode(ix, iz + 1), d = this.groundNode(ix + 1, iz + 1);
    return (a * (1 - fx) + b * fx) * (1 - fz) + (c * (1 - fx) + d * fx) * fz;
  }
  private solvingClick = false;
  private exactGround = false;
  private groundExact(x: number, z: number): number {
    let y = Math.sin(x * 0.032) * 0.25 + Math.cos(z * 0.024) * 0.22;
    if (z > -12) y *= Math.max(0, (-z) / 12);
    for (const tg of TARGET_GREENS) {
      const outer = tg.radius + 4.5;
      const dx = x - tg.x, dz = z - tg.z;
      if (Math.abs(dx) >= outer || Math.abs(dz) >= outer) continue;
      const d = Math.hypot(dx, dz);
      if (d < outer) {
        const t = Math.max(0, Math.min(1, (outer - d) / 4.5));
        const smooth = t * t * (3 - 2 * t);
        y += smooth * 0.85;
      }
    }
    return y;
  }

  public switchVisualStyle(style: VisualStyle): void {
    if (this.visualStyle === style) return;
    this.visualStyle = style;
    setVisualStyle(style);
    this.rebuildEnvironment();
    // (each look has its own bay, and its tee is not the same height)
    if (!this.inFlight) this.placeBall(0, this.teeTopY, 0);
    this.syncStyleUi();
  }

  private rebuildEnvironment(): void {
    while (this.envGroup.children.length > 0) {
      this.envGroup.remove(this.envGroup.children[0]);
    }
    for (const d of this.envDisposables) d.dispose();
    this.envDisposables = [];
    this.envUpdaters = [];
    this.flags.length = 0;

    const isReal = this.visualStyle === "realistic";
    this.horizonMesh.visible = !isReal;
    // Realistic: photographic HDRI dome + IBL + cascaded sun shadows from the realistic scene controller
    this.realisticSky.mesh.visible = false;
    this.realisticGround = null;
    this.scene.fog = new THREE.Fog(isReal ? 0xb9cde2 : 0xc6e2f7, isReal ? 135 : 210, isReal ? 395 : 560);
    this.hemiLight.color.setHex(isReal ? 0x9abbe0 : 0xcce8ff);
    this.hemiLight.groundColor.setHex(isReal ? 0x344023 : 0x2d5a27);
    this.hemiLight.intensity = isReal ? 0.84 : 0.88;
    this.sunLight.color.setHex(isReal ? 0xfff3dd : 0xfff1d6);
    this.sunLight.intensity = isReal ? 2.85 : 1.95;
    const desiredShadowSize = isReal ? 4096 : 2048;
    if (this.sunLight.shadow.mapSize.width !== desiredShadowSize) {
      this.sunLight.shadow.mapSize.set(desiredShadowSize, desiredShadowSize);
      if (this.sunLight.shadow.map) {
        this.sunLight.shadow.map.dispose();
        this.sunLight.shadow.map = null;
      }
    }
    if (isReal) {
      this.sunLight.position.set(82, 56, -40);
      this.sunLight.shadow.bias = -0.00028;
      this.sunLight.shadow.normalBias = 0.032;
      this.realisticSky.update(this.elapsed, new THREE.Vector3(82, 56, -40).normalize());
    }
    if (this.ctx.renderer) {
      this.ctx.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.ctx.renderer.toneMappingExposure = isReal ? 1.04 : 1.08;
    }

    if (this.realistic) {
      this.realistic.setEnabled(isReal, this.rimLight ? [this.hemiLight, this.sunLight, this.rimLight] : [this.hemiLight, this.sunLight]);
      if (isReal) this.realistic.setSunFromHeading(0, 1.25);
    }

    if (isReal) {
      this.buildRealisticRangeGround();
      this.buildRealisticTeeBay();
      this.buildRealisticTargetGreens();
      this.buildRealisticBotanicalTreeline();
    } else {
      this.buildRangeGround();
      this.buildTeeBay();
      this.buildTargetGreens();
      this.buildPerimeterTreeline();
    }
  }

  private buildRealisticRangeGround(): void {
    // Photo-PBR splat terrain: mown range fairway, target greens with collars and bunkers,
    // first cut, rough and autumn forest floor out to the tree lines.
    const minX = -130;
    const maxX = 130;
    const minZ = -372;
    const maxZ = 44;
    const segX = 260;
    const segZ = 416;
    const geo = new THREE.PlaneGeometry(maxX - minX, maxZ - minZ, segX, segZ);
    geo.rotateX(-Math.PI / 2);
    geo.translate((minX + maxX) * 0.5, 0, (minZ + maxZ) * 0.5);
    const pos = geo.attributes.position;
    const heights = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      const y = this.sampleGroundY(pos.getX(i), pos.getZ(i));
      pos.setY(i, y);
      heights[i] = y;
    }
    geo.computeVertexNormals();

    const ground = buildGroundData({
      minX,
      maxX,
      minZ,
      maxZ,
      heights,
      gridW: segX + 1,
      gridH: segZ + 1,
      metrics: (x, z, out) => {
        const wobble = Math.sin(z * 0.045) * 2.6 + Math.sin(z * 0.11 + 1.7) * 1.1;
        out.fairwaySd = Math.max(Math.abs(x) - 39 - wobble, z - 9, -z - 298);
        let gMin = 9;
        let bMin = 9;
        for (let idx = 0; idx < TARGET_GREENS.length; idx++) {
          const tg = TARGET_GREENS[idx];
          const dx = x - tg.x;
          const dz = z - tg.z;
          const ang = Math.atan2(dz, dx);
          const organic = 1 + 0.09 * Math.sin(ang * 2 + idx * 1.3) + 0.05 * Math.cos(ang * 3 - idx);
          gMin = Math.min(gMin, 1 + (Math.hypot(dx, dz) / (tg.radius * organic) - 1) * (tg.radius / 8));
          const bSide = idx % 2 === 0 ? 1 : -1;
          const bx = x - (tg.x + bSide * (tg.radius + 2.8));
          const bz = z - (tg.z + 2.2);
          const bang = Math.atan2(bz, bx);
          const bw = 1 + 0.12 * Math.sin(bang * 2 + idx) + 0.07 * Math.cos(bang * 3);
          bMin = Math.min(bMin, Math.hypot(bx / (tg.radius * 0.62 * bw), bz / (tg.radius * 0.38 * bw)));
        }
        out.greenNorm = gMin;
        out.bunkerNorm = bMin;
        out.teeSd = Math.max(Math.abs(x) - 3.4, Math.abs(z + 0.2) - 2.6);
        out.waterNorm = 9;
        return out;
      },
      waterLevel: -999,
      hasWater: false,
      fringeNorm: 1.9 / 8,
      stripeHeading: 0,
      heightBase: 0,
      autumn: getSeason("autumn") === "autumn",
    });
    this.realisticGround = ground;
    const terrain = createRealisticTerrainMaterial(ground, undefined, { rangeTurf: true, sculptedLips: true });
    const mesh = new THREE.Mesh(geo, terrain.material);
    mesh.receiveShadow = true;
    this.envGroup.add(mesh);
    this.envDisposables.push(geo, terrain, ground);
    // sod lips around the target-green bunkers (same centres and radii as the metrics above; visual only)
    const lipMaterial = createRealisticTerrainMaterial(ground, undefined, { rangeTurf: true, sculptedLips: true, lip: true });
    const lips = buildRealisticBunkerLips(
      TARGET_GREENS.map((tg, idx) => ({ x: tg.x + (idx % 2 === 0 ? 1 : -1) * (tg.radius + 2.8), z: tg.z + 2.2, rx: tg.radius * 0.62, rz: tg.radius * 0.38 })),
      ground,
      lipMaterial.material,
    );
    this.envGroup.add(lips.mesh);
    this.envDisposables.push(lipMaterial, lips);
  }

  private buildRealisticTeeBay(): void {
    const bay = new THREE.Group();
    // Flush low-profile dark rubber & natural turf simulator hitting mat (no wooden cartoon deck!)
    const matBaseGeo = new THREE.BoxGeometry(2.2, 0.03, 1.85);
    const matBaseMat = new THREE.MeshStandardMaterial({ color: 0x1c211e, roughness: 0.92 });
    const matBase = new THREE.Mesh(matBaseGeo, matBaseMat);
    matBase.position.set(0, 0.015, 0);
    matBase.receiveShadow = true;
    bay.add(matBase);

    const matTurfGeo = new THREE.BoxGeometry(2.04, 0.02, 1.68);
    const matTurfMat = new THREE.MeshStandardMaterial({ color: 0x365425, roughness: 0.88 });
    const matTurf = new THREE.Mesh(matTurfGeo, matTurfMat);
    matTurf.position.set(0, 0.035, 0);
    matTurf.receiveShadow = true;
    bay.add(matTurf);

    const teeGeo = new THREE.CylinderGeometry(0.014, 0.018, 0.055, 10);
    const teeMat = new THREE.MeshStandardMaterial({ color: 0xe8dfd0, roughness: 0.5 });
    const tee = new THREE.Mesh(teeGeo, teeMat);
    tee.position.set(0, 0.07, 0);
    bay.add(tee);
    this.teeTopY = 0.0975;

    // Subtle dark bronze tee boundary pegs flanking the hitting mat
    const pegGeo = new THREE.CylinderGeometry(0.048, 0.058, 0.24, 10);
    const pegMat = new THREE.MeshStandardMaterial({ color: 0x3b2f24, roughness: 0.65, metalness: 0.2 });
    for (const sx of [-2.4, 2.4]) {
      const peg = new THREE.Mesh(pegGeo, pegMat);
      peg.position.set(sx, 0.12, -0.4);
      peg.castShadow = true;
      bay.add(peg);
    }

    this.envGroup.add(bay);
    this.envDisposables.push(matBaseGeo, matBaseMat, matTurfGeo, matTurfMat, teeGeo, teeMat, pegGeo, pegMat);
  }

  private buildRealisticTargetGreens(): void {
    const collarMat = new THREE.MeshStandardMaterial({ color: 0x3b5826, roughness: 0.90 });
    const greenMat = new THREE.MeshStandardMaterial({ color: 0x4c7032, roughness: 0.80 });
    const bunkerMat = new THREE.MeshStandardMaterial({ color: 0xd6c8a8, roughness: 0.95 });
    const cupMat = new THREE.MeshBasicMaterial({ color: 0x0b1218 });
    const poleMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.3, metalness: 0.25 });
    const postMat = new THREE.MeshStandardMaterial({ color: 0x3a3228, roughness: 0.85 });
    this.envDisposables.push(collarMat, greenMat, bunkerMat, cupMat, poleMat, postMat);

    const realisticFlagColors = [0xb91c1c, 0x1d4ed8, 0xf5f5f0, 0xb45309];

    for (let idx = 0; idx < TARGET_GREENS.length; idx++) {
      const tg = TARGET_GREENS[idx];
      const gy = this.sampleGroundY(tg.x, tg.z);

      const splat = this.realisticGround !== null;
      const collarGeo = new THREE.CylinderGeometry(tg.radius + 1.8, tg.radius + 2.4, 0.18, 32);
      const collar = new THREE.Mesh(collarGeo, collarMat);
      collar.position.set(tg.x, gy - 0.02, tg.z);
      collar.receiveShadow = true;
      if (!splat) this.envGroup.add(collar);
      this.envDisposables.push(collarGeo);

      const gGeo = new THREE.CylinderGeometry(tg.radius, tg.radius + 0.4, 0.15, 32);
      const green = new THREE.Mesh(gGeo, greenMat);
      green.position.set(tg.x, gy + 0.03, tg.z);
      green.receiveShadow = true;
      if (!splat) this.envGroup.add(green);
      this.envDisposables.push(gGeo);

      const bSide = idx % 2 === 0 ? 1 : -1;
      const bGeo = new THREE.CylinderGeometry(tg.radius * 0.42, tg.radius * 0.52, 0.11, 18);
      bGeo.scale(1.35, 1, 0.78);
      const bunker = new THREE.Mesh(bGeo, bunkerMat);
      const bx = tg.x + bSide * (tg.radius + 2.8);
      const bz = tg.z + 2.2;
      bunker.position.set(bx, this.sampleGroundY(bx, bz) + 0.02, bz);
      bunker.receiveShadow = true;
      if (!splat) this.envGroup.add(bunker);
      this.envDisposables.push(bGeo);

      const cupGeo = new THREE.RingGeometry(0.11, 0.22, 18);
      cupGeo.rotateX(-Math.PI / 2);
      const cup = new THREE.Mesh(cupGeo, cupMat);
      cup.position.set(tg.x, gy + (splat ? 0.012 : 0.12), tg.z);
      this.envGroup.add(cup);
      this.envDisposables.push(cupGeo);

      const poleH = 4.6 + idx * 0.15;
      const poleGeo = new THREE.CylinderGeometry(0.04, 0.05, poleH, 10);
      const pole = new THREE.Mesh(poleGeo, poleMat);
      pole.position.set(tg.x, gy + poleH * 0.5 + 0.1, tg.z);
      pole.castShadow = true;
      this.envGroup.add(pole);
      this.envDisposables.push(poleGeo);

      const flagPivot = new THREE.Group();
      flagPivot.position.set(tg.x, gy + poleH - 0.5 + 0.1, tg.z);
      const fGeo = new THREE.PlaneGeometry(1.65, 0.96, 8, 3);
      fGeo.translate(0.82, 0, 0);
      const fTex = createFlagPennantTexture(tg.label, realisticFlagColors[idx % realisticFlagColors.length]);
      if (fTex) this.envDisposables.push(fTex);
      const fMat = new THREE.MeshStandardMaterial({
        map: fTex ?? undefined,
        color: 0xffffff,
        side: THREE.DoubleSide,
        roughness: 0.62,
      });
      const flagMesh = new THREE.Mesh(fGeo, fMat);
      flagMesh.castShadow = true;
      flagPivot.add(flagMesh);
      this.envGroup.add(flagPivot);
      this.envDisposables.push(fGeo, fMat);

      this.flags.push({
        pivot: flagPivot,
        geo: fGeo,
        basePos: new Float32Array(fGeo.attributes.position.array),
        phase: idx * 1.1,
      });

      // Subtle classic white-and-charcoal distance board (NO glowing neon sign!)
      const signTex = createRealisticDistanceBoardTexture(tg.label);
      if (signTex) this.envDisposables.push(signTex);
      const signGeo = new THREE.BoxGeometry(2.6, 1.25, 0.14);
      const signMat = new THREE.MeshStandardMaterial({
        map: signTex ?? undefined,
        color: 0xffffff,
        roughness: 0.65,
      });
      const sign = new THREE.Mesh(signGeo, signMat);
      const sx = tg.x - bSide * (tg.radius + 2.6);
      const sz = tg.z + 3.2;
      const sy = this.sampleGroundY(sx, sz);
      sign.position.set(sx, sy + 1.05, sz);
      sign.castShadow = true;
      this.envGroup.add(sign);

      const postGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.9, 8);
      const post = new THREE.Mesh(postGeo, postMat);
      post.position.set(sx, sy + 0.42, sz);
      this.envGroup.add(post);
      this.envDisposables.push(signGeo, signMat, postGeo);
    }
  }

  private buildRealisticBotanicalTreeline(): void {
    // Dense instanced botanical forest framing both flanks & back of the 300m range (ZERO low-poly cones!)
    let seed = 7331;
    const rng = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };

    type RangeTree = { x: number; y: number; z: number; sc: number; rot: number; tint: number };
    const trees: RangeTree[] = [];

    // Dense left & right woodland belts (3 rows deep)
    for (let z = 6; z >= -315; z -= 6.5) {
      for (const side of [-1, 1]) {
        for (let row = 0; row < 3; row++) {
          const x = side * (46 + row * 12 + (rng() - 0.5) * 9);
          const zz = z + (rng() - 0.5) * 6;
          trees.push({
            x,
            y: this.sampleGroundY(x, zz),
            z: zz,
            sc: 0.95 + rng() * 0.95,
            rot: rng() * Math.PI * 2,
            tint: rng(),
          });
        }
      }
    }
    // Dense forested backdrop behind the 300m line
    for (let x = -78; x <= 78; x += 6.2) {
      for (let row = 0; row < 3; row++) {
        const xx = x + (rng() - 0.5) * 5;
        const z = -296 - row * 11 + (rng() - 0.5) * 6;
        trees.push({
          x: xx,
          y: this.sampleGroundY(xx, z) + row * 1.4,
          z,
          sc: 1.15 + rng() * 1.0,
          rot: rng() * Math.PI * 2,
          tint: rng(),
        });
      }
    }

    const placements: BranchingTreePlacement[] = trees.map((t) => ({
      x: t.x,
      y: t.y,
      z: t.z,
      scale: t.sc,
      rotY: t.rot,
      lean: (rng() - 0.5) * 0.08,
      tint: t.tint,
    }));
    if (this.realisticGround) {
      // extra depth behind the first belts so the range sits inside real woodland
      for (let i = 0; i < 520; i++) {
        const side = rng() < 0.5 ? -1 : 1;
        const back = rng() < 0.3;
        const x = back ? (rng() - 0.5) * 240 : side * (76 + rng() * 50);
        const z = back ? -322 - rng() * 46 : 36 - rng() * 400;
        placements.push({ x, y: this.sampleGroundY(x, z), z, scale: 0.9 + rng() * 1.0, rotY: rng() * Math.PI * 2, lean: (rng() - 0.5) * 0.08, tint: rng() });
      }
      populateRealisticForest(this.envGroup, placements, this.realisticGround, { autumn: getSeason("autumn") === "autumn", seed: 7331, teePos: [0, 0] }, this.envDisposables, this.envUpdaters);
      return;
    }
    buildBranchingBotanicalForest(this.envGroup, placements, true, this.envDisposables, this.envUpdaters, true);
    const grassField = buildDrivingRangeInstancedGrass(
      this.envGroup,
      (x, z) => this.sampleGroundY(x, z),
      rng,
      this.envDisposables,
    );
    this.envUpdaters.push(grassField.update);
  }

  private buildRangeGround(): void {
    const geo = new THREE.PlaneGeometry(140, 320, 70, 140);
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, 0, -140);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      pos.setY(i, this.sampleGroundY(x, z));
    }
    geo.computeVertexNormals();

    const tex = createRangeTurfTexture();
    if (tex) this.envDisposables.push(tex);
    const mat = new THREE.MeshStandardMaterial({
      map: tex ?? undefined,
      color: tex ? 0xffffff : 0x2c7a31,
      roughness: 0.88,
      metalness: 0.02,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    this.envGroup.add(mesh);
    this.envDisposables.push(geo, mat);

    const outerGeo = new THREE.PlaneGeometry(680, 680);
    outerGeo.rotateX(-Math.PI / 2);
    const outerMat = new THREE.MeshStandardMaterial({ color: 0x1e4d24, roughness: 0.96 });
    const outerMesh = new THREE.Mesh(outerGeo, outerMat);
    outerMesh.position.set(0, -0.45, -140);
    outerMesh.receiveShadow = true;
    this.envGroup.add(outerMesh);
    this.envDisposables.push(outerGeo, outerMat);
  }

  private buildTeeBay(): void {
    const bay = new THREE.Group();

    const deckGeo = new THREE.BoxGeometry(6.8, 0.16, 4.4);
    const deckMat = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.82 });
    const deck = new THREE.Mesh(deckGeo, deckMat);
    deck.position.set(0, -0.02, 0.3);
    deck.receiveShadow = true;
    deck.castShadow = true;
    bay.add(deck);
    this.envDisposables.push(deckGeo, deckMat);

    const matBaseGeo = new THREE.BoxGeometry(2.1, 0.05, 1.75);
    const matBaseMat = new THREE.MeshStandardMaterial({ color: 0x161b22, roughness: 0.9 });
    const matBase = new THREE.Mesh(matBaseGeo, matBaseMat);
    matBase.position.set(0, 0.07, 0);
    matBase.receiveShadow = true;
    bay.add(matBase);

    const matTurfGeo = new THREE.BoxGeometry(1.96, 0.025, 1.6);
    const matTurfMat = new THREE.MeshStandardMaterial({ color: 0x1e6b35, roughness: 0.84 });
    const matTurf = new THREE.Mesh(matTurfGeo, matTurfMat);
    matTurf.position.set(0, 0.10, 0);
    matTurf.receiveShadow = true;
    bay.add(matTurf);
    this.envDisposables.push(matBaseGeo, matBaseMat, matTurfGeo, matTurfMat);

    const lineGeo = new THREE.PlaneGeometry(0.05, 1.4);
    lineGeo.rotateX(-Math.PI / 2);
    const lineMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.65 });
    const alignLine = new THREE.Mesh(lineGeo, lineMat);
    alignLine.position.set(0.32, 0.118, 0);
    bay.add(alignLine);
    this.envDisposables.push(lineGeo, lineMat);

    const teeGeo = new THREE.CylinderGeometry(0.016, 0.022, 0.06, 10);
    const teeMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 });
    const tee = new THREE.Mesh(teeGeo, teeMat);
    tee.position.set(0, 0.125, 0);
    bay.add(tee);
    this.teeTopY = 0.155;
    this.envDisposables.push(teeGeo, teeMat);

    const trayGeo = new THREE.BoxGeometry(0.68, 0.06, 0.48);
    const trayMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 });
    const tray = new THREE.Mesh(trayGeo, trayMat);
    tray.position.set(1.48, 0.09, 0.18);
    tray.castShadow = true;
    bay.add(tray);

    const pBallGeo = new THREE.SphereGeometry(0.042, 10, 8);
    const pBallMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25 });
    const layers = [
      { n: 3, y: 0.155 },
      { n: 2, y: 0.222 },
      { n: 1, y: 0.289 },
    ];
    for (const layer of layers) {
      for (let ix = 0; ix < layer.n; ix++) {
        for (let iz = 0; iz < layer.n; iz++) {
          const b = new THREE.Mesh(pBallGeo, pBallMat);
          const ox = (ix - (layer.n - 1) * 0.5) * 0.088;
          const oz = (iz - (layer.n - 1) * 0.5) * 0.088;
          b.position.set(1.48 + ox, layer.y, 0.18 + oz);
          b.castShadow = true;
          bay.add(b);
        }
      }
    }
    this.envDisposables.push(trayGeo, trayMat, pBallGeo, pBallMat);

    const rackPostGeo = new THREE.BoxGeometry(0.08, 1.05, 0.08);
    const rackBarGeo = new THREE.BoxGeometry(0.08, 0.08, 1.15);
    const rackMat = new THREE.MeshStandardMaterial({ color: 0x5c361a, roughness: 0.78 });
    const p1 = new THREE.Mesh(rackPostGeo, rackMat);
    p1.position.set(-2.35, 0.56, -0.35);
    const p2 = new THREE.Mesh(rackPostGeo, rackMat);
    p2.position.set(-2.35, 0.56, 0.75);
    const bar = new THREE.Mesh(rackBarGeo, rackMat);
    bar.position.set(-2.35, 0.92, 0.2);
    bay.add(p1, p2, bar);

    const shaftGeo = new THREE.CylinderGeometry(0.012, 0.012, 1.15, 8);
    const shaftMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.8, roughness: 0.22 });
    const headGeo = new THREE.BoxGeometry(0.11, 0.055, 0.06);
    const headMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.75, roughness: 0.25 });
    for (let i = 0; i < 4; i++) {
      const cz = -0.18 + i * 0.24;
      const shaft = new THREE.Mesh(shaftGeo, shaftMat);
      shaft.position.set(-2.22, 0.62, cz);
      shaft.rotation.z = -0.18;
      const head = new THREE.Mesh(headGeo, headMat);
      head.position.set(-2.12, 0.09, cz);
      bay.add(shaft, head);
    }
    this.envDisposables.push(rackPostGeo, rackBarGeo, rackMat, shaftGeo, shaftMat, headGeo, headMat);

    this.envGroup.add(bay);
  }

  private buildTargetGreens(): void {
    const collarMat = new THREE.MeshStandardMaterial({ color: 0x2d8a3c, roughness: 0.82 });
    const greenMat = new THREE.MeshStandardMaterial({ color: 0x45b854, roughness: 0.72 });
    const bunkerMat = new THREE.MeshStandardMaterial({ color: 0xe6d3a3, roughness: 0.95 });
    const cupMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35 });
    const poleMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25, metalness: 0.3 });
    const postMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6, metalness: 0.4 });
    this.envDisposables.push(collarMat, greenMat, bunkerMat, cupMat, poleMat, postMat);

    for (let idx = 0; idx < TARGET_GREENS.length; idx++) {
      const tg = TARGET_GREENS[idx];
      const gy = this.sampleGroundY(tg.x, tg.z);

      const collarGeo = new THREE.CylinderGeometry(tg.radius + 1.4, tg.radius + 2.2, 0.14, 28);
      const collar = new THREE.Mesh(collarGeo, collarMat);
      collar.position.set(tg.x, gy - 0.01, tg.z);
      collar.receiveShadow = true;
      this.envGroup.add(collar);
      this.envDisposables.push(collarGeo);

      const gGeo = new THREE.CylinderGeometry(tg.radius, tg.radius + 0.35, 0.16, 32);
      const green = new THREE.Mesh(gGeo, greenMat);
      green.position.set(tg.x, gy + 0.04, tg.z);
      green.receiveShadow = true;
      this.envGroup.add(green);
      this.envDisposables.push(gGeo);

      const bSide = idx % 2 === 0 ? 1 : -1;
      const bGeo = new THREE.CylinderGeometry(tg.radius * 0.42, tg.radius * 0.52, 0.12, 18);
      bGeo.scale(1.35, 1, 0.78);
      const bunker = new THREE.Mesh(bGeo, bunkerMat);
      const bx = tg.x + bSide * (tg.radius + 2.8);
      const bz = tg.z + 2.2;
      bunker.position.set(bx, this.sampleGroundY(bx, bz) + 0.03, bz);
      bunker.receiveShadow = true;
      this.envGroup.add(bunker);
      this.envDisposables.push(bGeo);

      const cupGeo = new THREE.RingGeometry(0.11, 0.22, 18);
      cupGeo.rotateX(-Math.PI / 2);
      const cup = new THREE.Mesh(cupGeo, cupMat);
      cup.position.set(tg.x, gy + 0.13, tg.z);
      this.envGroup.add(cup);
      this.envDisposables.push(cupGeo);

      const poleH = 4.8 + idx * 0.18;
      const poleGeo = new THREE.CylinderGeometry(0.045, 0.055, poleH, 10);
      const pole = new THREE.Mesh(poleGeo, poleMat);
      pole.position.set(tg.x, gy + poleH * 0.5 + 0.1, tg.z);
      pole.castShadow = true;
      this.envGroup.add(pole);
      this.envDisposables.push(poleGeo);

      const flagPivot = new THREE.Group();
      flagPivot.position.set(tg.x, gy + poleH - 0.52 + 0.1, tg.z);
      const fGeo = new THREE.PlaneGeometry(1.75, 1.05, 8, 3);
      fGeo.translate(0.88, 0, 0);
      const fTex = createFlagPennantTexture(tg.label, tg.flagColor);
      if (fTex) this.envDisposables.push(fTex);
      const fMat = new THREE.MeshStandardMaterial({
        map: fTex ?? undefined,
        color: 0xffffff,
        side: THREE.DoubleSide,
        roughness: 0.5,
      });
      const flagMesh = new THREE.Mesh(fGeo, fMat);
      flagMesh.castShadow = true;
      flagPivot.add(flagMesh);
      this.envGroup.add(flagPivot);
      this.envDisposables.push(fGeo, fMat);

      this.flags.push({
        pivot: flagPivot,
        geo: fGeo,
        basePos: new Float32Array(fGeo.attributes.position.array),
        phase: idx * 1.1,
      });

      const signTex = createDistanceSignTexture(tg.label, tg.flagColor);
      if (signTex) this.envDisposables.push(signTex);
      const signGeo = new THREE.BoxGeometry(3.4, 1.6, 0.18);
      const signMat = new THREE.MeshStandardMaterial({
        map: signTex ?? undefined,
        emissiveMap: signTex ?? undefined,
        emissive: 0xffffff,
        emissiveIntensity: 0.35,
        roughness: 0.4,
      });
      const sign = new THREE.Mesh(signGeo, signMat);
      const sx = tg.x - bSide * (tg.radius + 2.6);
      const sz = tg.z + 3.2;
      const sy = this.sampleGroundY(sx, sz);
      sign.position.set(sx, sy + 1.35, sz);
      sign.castShadow = true;
      this.envGroup.add(sign);

      const postGeo = new THREE.CylinderGeometry(0.08, 0.08, 1.1, 8);
      const post = new THREE.Mesh(postGeo, postMat);
      post.position.set(sx, sy + 0.5, sz);
      this.envGroup.add(post);
      this.envDisposables.push(signGeo, signMat, postGeo);
    }
  }

  private buildPerimeterTreeline(): void {
    for (let z = -12; z >= -295; z -= 14) {
      for (const side of [-1, 1]) {
        const jitterX = ((Math.abs(z * 17) % 13) - 6) * 0.9;
        const x = side * (46 + (Math.abs(z * 7) % 14)) + jitterX;
        const y = this.sampleGroundY(x, z);
        const useSpruce = (Math.abs(z) + (side > 0 ? 3 : 0)) % 3 !== 0;
        const tree = useSpruce
          ? buildNordicSpruce(1.0 + ((Math.abs(z * 13) % 10) * 0.055))
          : buildOrganicDeciduousTree(Math.abs(z) % 2 === 0 ? "oak" : "birch").group;
        tree.position.set(x, y - 0.25, z);
        this.envGroup.add(tree);
      }
    }
    for (let x = -52; x <= 52; x += 13) {
      const z = -296 - (Math.abs(x * 3) % 12);
      const tree = buildNordicSpruce(1.3 + ((Math.abs(x * 5) % 6) * 0.08));
      tree.position.set(x, this.sampleGroundY(x, z) - 0.3, z);
      this.envGroup.add(tree);
    }
  }

  private buildHud(): void {
    if (typeof document === "undefined") return;
    ensureRangeStyle();

    const root = document.createElement("div");
    root.className = "dr-hud";
    root.innerHTML = [
      '<div class="dr-top-left">',
      '  <button class="dr-btn dr-menu-btn" data-dr-menu type="button">← Meny</button>',
      '  <div class="dr-pill">',
      '    <div class="dr-brand"><span>🎯</span><span>DRIVING <span class="dr-brand-accent">RANGE</span></span></div>',
      '  </div>',
      '  <button class="dr-wind-pill" data-dr-wind-cycle type="button">',
      '    <span class="dr-wind-arrow" data-dr-wind-arrow>↑</span>',
      '    <span class="dr-wind-text" data-dr-wind-text>Lugnt 0.0 m/s</span>',
      '  </button>',
      '  <button class="dr-wind-pill" data-dr-gravity-cycle type="button">',
      '    <span data-dr-gravity-text>1.0g</span>',
      '  </button>',
      '  <div class="dr-pill" data-dr-style-seg>',
      '    <button class="dr-btn" data-dr-style="cartoon" type="button">Tecknat</button>',
      '    <button class="dr-btn" data-dr-style="block" type="button">Block</button>',
      '    <button class="dr-btn" data-dr-style="realistic" type="button">Realistiskt</button>',
      '  </div>',
      '  <div class="dr-pill" data-dr-season-seg>',
      '    <button class="dr-btn" data-dr-season="summer" type="button">Sommar</button>',
      '    <button class="dr-btn" data-dr-season="autumn" type="button">Höst</button>',
      '  </div>',
      '</div>',
      '<div class="dr-callout" data-dr-callout></div>',
      '<aside class="dr-right-panel">',
      '  <div class="dr-panel-head">',
      '    <span class="dr-panel-title" data-dr-chart-title>SPRIDNINGSKARTA</span>',
      '    <span class="dr-panel-count" data-dr-shot-count>0 SLAG</span>',
      '  </div>',
      '  <div class="dr-chart-wrap"><canvas class="dr-chart-canvas" data-dr-chart width="536" height="610"></canvas></div>',
      '  <div class="dr-summary-row" data-dr-summary><span>Snitt Carry: —</span><span>Spridning: —</span></div>',
      '  <div class="dr-club-row" data-dr-clubs></div>',
      '  <div class="dr-controls-row">',
      '    <div class="dr-wind-seg" data-dr-wind-seg>',
      '      <button class="dr-wind-opt" data-wind="calm" type="button">Lugnt</button>',
      '      <button class="dr-wind-opt" data-wind="breeze" type="button">Bris</button>',
      '      <button class="dr-wind-opt" data-wind="windy" type="button">Blåsigt</button>',
      '    </div>',
      '    <button class="dr-btn" data-dr-clear type="button">Rensa</button>',
      '  </div>',
      '</aside>',
      '<div class="dr-telemetry-bar" data-dr-telemetry>',
      '  <span class="dr-owner" hidden></span>',
      '  <div class="dr-metric primary"><span class="dr-metric-label" data-lbl="carry">CARRY</span><span class="dr-metric-val" data-val="carry">—</span><span class="dr-metric-sub">m</span></div>',
      '  <div class="dr-metric"><span class="dr-metric-label" data-lbl="total">TOTAL</span><span class="dr-metric-val" data-val="total">—</span><span class="dr-metric-sub">m</span></div>',
      '  <div class="dr-metric"><span class="dr-metric-label" data-lbl="speed">BOLLHASTIGHET</span><span class="dr-metric-val" data-val="speed">—</span><span class="dr-metric-sub" data-sub="speed">mph · m/s</span></div>',
      '  <div class="dr-metric"><span class="dr-metric-label" data-lbl="launch">LAUNCH</span><span class="dr-metric-val" data-val="launch">—</span><span class="dr-metric-sub">°</span></div>',
      '  <div class="dr-metric"><span class="dr-metric-label" data-lbl="offline">SIDLED</span><span class="dr-metric-val" data-val="offline">—</span><span class="dr-metric-sub">m</span></div>',
      '  <div class="dr-metric"><span class="dr-metric-label" data-lbl="peak">HÖJD</span><span class="dr-metric-val" data-val="peak">—</span><span class="dr-metric-sub">m</span></div>',
      '  <div class="dr-metric"><span class="dr-metric-label" data-lbl="spin">SPIN</span><span class="dr-metric-val" data-val="spin">—</span><span class="dr-metric-sub" data-sub="spin">rpm</span></div>',
      '  <div class="dr-metric"><span class="dr-metric-label" data-lbl="descent">NEDSLAG</span><span class="dr-metric-val" data-val="descent">—</span><span class="dr-metric-sub">°</span></div>',
      '  <div class="dr-prox-badge empty" data-dr-prox><span class="dr-prox-label" data-lbl="prox">MÅL-AVSTÅND</span><span class="dr-prox-val" data-val="prox">—</span></div>',
      '</div>',
    ].join("\n");

    document.body.appendChild(root);
    this.hudRoot = root;
    this.chartCanvas = root.querySelector<HTMLCanvasElement>("[data-dr-chart]");
    this.calloutEl = root.querySelector<HTMLDivElement>("[data-dr-callout]");

    const clubRow = root.querySelector<HTMLElement>("[data-dr-clubs]");
    if (clubRow) {
      for (const club of CLUBS) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "dr-club-btn" + (club.id === this.selectedClub ? " active" : "");
        b.dataset.club = club.id;
        b.textContent = club.id;
        b.addEventListener("click", () => {
          this.selectedClub = club.id;
          clubRow.querySelectorAll(".dr-club-btn").forEach((el) => {
            el.classList.toggle("active", (el as HTMLElement).dataset.club === club.id);
          });
        });
        clubRow.appendChild(b);
      }
    }

    for (const sel of [".dr-top-left", ".dr-right-panel", ".dr-telemetry-bar"]) {
      root.querySelector(sel)?.addEventListener("pointerdown", (e) => e.stopPropagation());
    }
    root.querySelector("[data-dr-menu]")?.addEventListener("click", () => this.ctx.enterWorld());
    root.querySelector("[data-dr-clear]")?.addEventListener("click", () => this.clearSession());
    root.querySelector("[data-dr-wind-cycle]")?.addEventListener("click", () => {
      const order: WindMode[] = ["calm", "breeze", "windy"];
      const next = order[(order.indexOf(this.wind.mode) + 1) % order.length];
      this.setWindMode(next);
    });
    root.querySelector("[data-dr-gravity-cycle]")?.addEventListener("click", () => {
      const cur = getBallDynamics().gravity;
      const next = GRAVITY_PRESETS[(GRAVITY_PRESETS.indexOf(cur) + 1) % GRAVITY_PRESETS.length];
      setBallDynamics({ gravity: next });
      this.syncDynamicsUi();
      this.ctx.audio.ui();
    });
    root.querySelectorAll<HTMLButtonElement>("[data-dr-wind-seg] .dr-wind-opt").forEach((btn) => {
      btn.addEventListener("click", () => {
        const m = btn.dataset.wind as WindMode;
        if (m === "calm" || m === "breeze" || m === "windy") this.setWindMode(m);
      });
    });

    root.querySelectorAll<HTMLButtonElement>("[data-dr-style]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const s = btn.dataset.drStyle as VisualStyle;
        if (s === "cartoon" || s === "realistic" || s === "block") this.switchVisualStyle(s);
      });
    });
    // Launch-monitor analysis panel: full shot data, shot list, club gapping and practice games
    this.analysis = new RangeAnalysisPanel(
      root,
      TARGET_GREENS.map((t) => ({ label: t.label, distanceM: t.distanceM, x: t.x, z: t.z })),
      CLUBS.map((c) => c.id),
      (sv, en) => L(sv, en),
      (index) => this.deleteShot(index),
    );
    root.querySelector(".dr-top-left")?.appendChild(this.analysis.toggleButton);

    root.querySelectorAll<HTMLButtonElement>("[data-dr-season]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const s = btn.dataset.drSeason as Season;
        if ((s === "summer" || s === "autumn") && getSeason("autumn") !== s) {
          setSeason(s);
          if (this.visualStyle === "realistic") this.rebuildEnvironment();
        }
        this.syncStyleUi();
      });
    });
    this.refreshHudLabels();
    this.syncWindUi();
    this.syncStyleUi();
    this.drawDispersionChart();
  }

  private setWindMode(mode: WindMode): void {
    setGolfLaunchOptions({ windMode: mode });
    this.wind = generateHoleWind(mode, 7 + this.shots.length);
    this.syncWindUi();
  }

  private syncStyleUi(): void {
    if (!this.hudRoot) return;
    this.hudRoot.querySelectorAll<HTMLButtonElement>("[data-dr-style]").forEach((btn) => {
      const s = btn.dataset.drStyle as VisualStyle;
      const active = s === this.visualStyle;
      btn.style.background = active ? "#38bdf8" : "";
      btn.style.color = active ? "#07111e" : "";
      btn.textContent = s === "block" ? L("Block", "Block") : s === "cartoon" ? L("Tecknat", "Cartoon") : L("Realistiskt", "Realistic");
    });
    const seasonSeg = this.hudRoot.querySelector<HTMLElement>("[data-dr-season-seg]");
    if (seasonSeg) seasonSeg.style.display = this.visualStyle === "realistic" ? "" : "none";
    this.hudRoot.querySelectorAll<HTMLButtonElement>("[data-dr-season]").forEach((btn) => {
      const s = btn.dataset.drSeason as Season;
      const active = s === getSeason("autumn");
      btn.style.background = active ? "#38bdf8" : "";
      btn.style.color = active ? "#07111e" : "";
      btn.textContent = s === "summer" ? L("Sommar", "Summer") : L("Höst", "Autumn");
    });
  }

  private syncWindUi(): void {
    if (!this.hudRoot) return;
    const loc = getLocale();
    const arrow = this.hudRoot.querySelector<HTMLElement>("[data-dr-wind-arrow]");
    const text = this.hudRoot.querySelector<HTMLElement>("[data-dr-wind-text]");
    if (arrow) {
      const relDeg = (computeWindRelativeAngle(this.wind.dirRad, this.aimHeading) * 180) / Math.PI;
      arrow.style.transform = "rotate(" + relDeg.toFixed(1) + "deg)";
      arrow.style.opacity = this.wind.speedMs > 0.05 ? "1" : "0.4";
    }
    if (text) {
      text.textContent = getWindLabel(this.wind.mode, loc) + " " + this.wind.speedMs.toFixed(1) + " m/s";
    }
    this.hudRoot.querySelectorAll<HTMLButtonElement>("[data-dr-wind-seg] .dr-wind-opt").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.wind === this.wind.mode);
    });
  }

  private refreshHudLabels(): void {
    this.analysis?.refresh();
    if (!this.hudRoot) return;
    const loc = getLocale();
    const menuBtn = this.hudRoot.querySelector<HTMLElement>("[data-dr-menu]");
    if (menuBtn) menuBtn.textContent = L("← Meny", "← Menu");
    const chartTitle = this.hudRoot.querySelector<HTMLElement>("[data-dr-chart-title]");
    if (chartTitle) chartTitle.textContent = L("SPRIDNINGSKARTA", "DISPERSION CHART");
    const clearBtn = this.hudRoot.querySelector<HTMLElement>("[data-dr-clear]");
    if (clearBtn) clearBtn.textContent = L("Rensa", "Clear");

    const windBtns = this.hudRoot.querySelectorAll<HTMLButtonElement>("[data-dr-wind-seg] .dr-wind-opt");
    windBtns.forEach((b) => {
      const m = b.dataset.wind as WindMode;
      b.textContent = getWindLabel(m, loc);
    });

    const lblMap: Record<string, [string, string]> = {
      carry: ["CARRY", "CARRY"],
      total: ["TOTAL", "TOTAL"],
      speed: ["BOLLHASTIGHET", "BALL SPEED"],
      launch: ["LAUNCH", "LAUNCH"],
      offline: ["SIDLED", "OFFLINE"],
      peak: ["HÖJD", "PEAK HEIGHT"],
      spin: ["SPIN", "BACKSPIN"],
      descent: ["NEDSLAG", "DESCENT"],
      prox: ["MÅL-AVSTÅND", "TARGET PROX"],
    };
    for (const [k, [sv, en]] of Object.entries(lblMap)) {
      const el = this.hudRoot.querySelector<HTMLElement>("[data-lbl=\"" + k + "\"]");
      if (el) el.textContent = L(sv, en);
    }
    this.syncWindUi();
    this.syncDynamicsUi();
    this.updateSessionSummary();
  }

  private syncDynamicsUi(): void {
    const el = this.hudRoot?.querySelector<HTMLElement>("[data-dr-gravity-text]");
    if (!el) return;
    const dyn = getBallDynamics();
    const labels: Record<GravityPreset, [string, string]> = {
      normal: ["Gravitation: 1.0g", "Gravity: 1.0g"],
      arcade: ["Arkad 0.75g", "Arcade 0.75g"],
      moon: ["Mån-läge 0.45g", "Moon 0.45g"],
      heavy: ["Tung 1.2g", "Heavy 1.2g"],
    };
    const [sv, en] = labels[dyn.gravity];
    el.textContent = L(sv, en) + (dyn.boostPct > 100 ? " · " + dyn.boostPct + "%" : "");
  }

  private syncAnalysis(): void {
    if (!this.analysis) return;
    const colors = new Map<number, string>();
    const list: AnalyticsShot[] = [];
    for (const s of this.shots) {
      if (!s.analytics) continue;
      list.push(s.analytics);
      colors.set(s.index, s.colorCss);
    }
    this.analysis.setShots(list, colors);
  }

  /** Remove one shot from the session (mis-hits should not skew the club averages). */
  private deleteShot(index: number): void {
    const i = this.shots.findIndex((s) => s.index === index);
    if (i < 0) return;
    this.shots.splice(i, 1);
    this.updateTelemetryBar(this.shots[this.shots.length - 1] ?? null);
    this.updateSessionSummary();
    this.drawDispersionChart();
    this.syncAnalysis();
  }

  private clearSession(): void {
    for (const tr of this.tracers) {
      this.scene.remove(tr.group);
      tr.dispose();
    }
    this.tracers.length = 0;
    this.shots.length = 0;
    this.shotCounter = 0;
    if (this.activeTracer) {
      this.scene.remove(this.activeTracer.group);
      this.activeTracer.dispose();
      this.activeTracer = null;
    }
    this.updateTelemetryBar(null);
    this.updateSessionSummary();
    this.drawDispersionChart();
    this.syncAnalysis();
  }

  private showCallout(sv: string, en: string): void {
    if (!this.calloutEl) return;
    this.calloutEl.textContent = L(sv, en);
    this.calloutEl.classList.add("show");
    this.calloutTimer = 2.6;
  }

  private updateTelemetryBar(rec: RangeShotRecord | null): void {
    this.showOwner(rec?.owner ?? null);
    if (!this.hudRoot) return;
    const setVal = (key: string, text: string) => {
      const el = this.hudRoot?.querySelector<HTMLElement>("[data-val=\"" + key + "\"]");
      if (el) {
        el.textContent = text;
        el.classList.remove("dr-live");
      }
    };
    const setSub = (key: string, text: string) => {
      const el = this.hudRoot?.querySelector<HTMLElement>("[data-sub=\"" + key + "\"]");
      if (el) el.textContent = text;
    };

    if (!rec) {
      for (const k of ["carry", "total", "speed", "launch", "offline", "peak", "spin", "descent", "prox"]) {
        setVal(k, "—");
      }
      const proxBox = this.hudRoot.querySelector<HTMLElement>("[data-dr-prox]");
      proxBox?.classList.add("empty");
      return;
    }

    setVal("carry", rec.carryM.toFixed(1));
    setVal("total", rec.totalM.toFixed(1));
    setVal("speed", rec.ballSpeedMph.toFixed(0));
    setSub("speed", "mph · " + rec.ballSpeedMs.toFixed(1) + " m/s");
    setVal("launch", rec.launchDeg.toFixed(1));
    const sideDir = Math.abs(rec.offlineM) < 0.2 ? "" : rec.offlineM < 0 ? "L" : "R";
    setVal("offline", Math.abs(rec.offlineM).toFixed(1) + sideDir);
    setVal("peak", rec.peakHeightM.toFixed(1));
    setVal("spin", String(Math.round(rec.backspinRpm)));
    setSub("spin", (rec.sidespinRpm >= 0 ? "+" : "") + Math.round(rec.sidespinRpm) + " side");
    setVal("descent", rec.descentDeg.toFixed(0));

    const proxBox = this.hudRoot.querySelector<HTMLElement>("[data-dr-prox]");
    if (rec.targetProximity) {
      proxBox?.classList.remove("empty");
      setVal("prox", rec.targetProximity.distM.toFixed(1) + "m (" + rec.targetProximity.label + ")");
    } else {
      proxBox?.classList.add("empty");
      setVal("prox", "—");
    }
  }

  private updateSessionSummary(): void {
    if (!this.hudRoot) return;
    const cnt = this.hudRoot.querySelector<HTMLElement>("[data-dr-shot-count]");
    if (cnt) {
      cnt.textContent = this.shots.length + " " + L("SLAG", "SHOTS");
    }
    const sum = this.hudRoot.querySelector<HTMLElement>("[data-dr-summary]");
    if (sum) {
      if (this.shots.length === 0) {
        sum.innerHTML = "<span>" + L("Snitt Carry", "Avg Carry") + ": —</span><span>" + L("Spridning", "Dispersion") + ": —</span>";
      } else {
        const avgCarry = this.shots.reduce((a, s) => a + s.carryM, 0) / this.shots.length;
        const avgOff = this.shots.reduce((a, s) => a + s.offlineM, 0) / this.shots.length;
        const stdOff = Math.sqrt(
          this.shots.reduce((a, s) => a + (s.offlineM - avgOff) ** 2, 0) / this.shots.length,
        );
        sum.innerHTML =
          "<span>" + L("Snitt Carry", "Avg Carry") + ": <b>" + avgCarry.toFixed(1) + "m</b></span>" +
          "<span>" + L("Spridning", "Disp.") + ": <b>±" + stdOff.toFixed(1) + "m</b></span>";
      }
    }
  }

  private drawDispersionChart(): void {
    const canvas = this.chartCanvas;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, "#071324");
    bg.addColorStop(1, "#0b1d35");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const maxRangeM = 285;
    const maxSideM = 46;
    const padBottom = 34;
    const padTop = 18;
    const toCanvasX = (xM: number) => w * 0.5 + (xM / maxSideM) * (w * 0.46);
    const toCanvasY = (distM: number) => h - padBottom - (distM / maxRangeM) * (h - padBottom - padTop);

    ctx.strokeStyle = "rgba(148, 163, 184, 0.16)";
    ctx.lineWidth = 1.5;
    for (const d of [50, 100, 150, 200, 250]) {
      const y = toCanvasY(d);
      ctx.beginPath();
      ctx.moveTo(14, y);
      ctx.lineTo(w - 14, y);
      ctx.stroke();

      ctx.fillStyle = "rgba(148, 163, 184, 0.65)";
      ctx.font = "700 18px system-ui, sans-serif";
      ctx.textAlign = "left";
      ctx.fillText(d + "m", 14, y - 5);
    }

    ctx.strokeStyle = "rgba(56, 189, 248, 0.25)";
    ctx.setLineDash([8, 8]);
    ctx.beginPath();
    ctx.moveTo(w * 0.5, h - padBottom);
    ctx.lineTo(w * 0.5, padTop);
    ctx.stroke();
    ctx.setLineDash([]);

    for (const tg of TARGET_GREENS) {
      const gx = toCanvasX(tg.x);
      const gy = toCanvasY(-tg.z);
      const gr = Math.max(8, (tg.radius / maxSideM) * (w * 0.46));
      ctx.fillStyle = "rgba(34, 197, 94, 0.22)";
      ctx.strokeStyle = "rgba(74, 222, 128, 0.6)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(gx, gy, gr, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#f8fafc";
      ctx.beginPath();
      ctx.arc(gx, gy, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    if (this.shots.length >= 2) {
      const avgX = this.shots.reduce((a, s) => a + s.carryX, 0) / this.shots.length;
      const avgDist = this.shots.reduce((a, s) => a + -s.carryZ, 0) / this.shots.length;
      const stdX = Math.max(
        3.5,
        Math.sqrt(this.shots.reduce((a, s) => a + (s.carryX - avgX) ** 2, 0) / this.shots.length) * 1.4,
      );
      const stdD = Math.max(
        4.5,
        Math.sqrt(this.shots.reduce((a, s) => a + (-s.carryZ - avgDist) ** 2, 0) / this.shots.length) * 1.4,
      );

      const cx = toCanvasX(avgX);
      const cy = toCanvasY(avgDist);
      const rx = (stdX / maxSideM) * (w * 0.46);
      const ry = (stdD / maxRangeM) * (h - padBottom - padTop);

      ctx.fillStyle = "rgba(56, 189, 248, 0.14)";
      ctx.strokeStyle = "rgba(56, 189, 248, 0.72)";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx - 8, cy);
      ctx.lineTo(cx + 8, cy);
      ctx.moveTo(cx, cy - 8);
      ctx.lineTo(cx, cy + 8);
      ctx.stroke();
    }

    for (let i = 0; i < this.shots.length; i++) {
      const s = this.shots[i];
      const sx = toCanvasX(s.carryX);
      const sy = toCanvasY(-s.carryZ);
      const isLatest = i === this.shots.length - 1;

      if (isLatest) {
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(sx, sy, 10, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = s.colorCss;
      ctx.beginPath();
      ctx.arc(sx, sy, isLatest ? 7 : 5.5, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = "#f8fafc";
    ctx.beginPath();
    ctx.arc(w * 0.5, h - padBottom, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  start(): void {
    this.ctx.showStats(null);
    this.ctx.showResults(false);
    if (typeof document !== "undefined") {
      document.body.classList.add("dr-active");
    }
    const opts = getGolfLaunchOptions();
    this.wind = generateHoleWind(opts.windMode, 7);
    this.syncWindUi();
    this.resetBallToTee();
  }

  restart(): void {
    this.clearSession();
    this.resetBallToTee();
  }

  private resetBallToTee(): void {
    this.inFlight = false;
    this.ballState = null;
    this.flightTime = 0;
    this.settleTimer = 0;
    this.resetTimer = 0;
    this.placeBall(0, this.teeTopY, 0);
  }

  /** Stand the drawn ball on a point (the simulation's own ball is not moved by this). */
  private placeBall(x: number, footY: number, z: number): void {
    this.ballFoot.set(x, footY, z);
    this.ballMesh.position.set(x, footY + this.ballDrawRadius, z);
  }

  onBallReady(_event: BallReadyEvent): void {
    if (!this.inFlight) this.resetBallToTee();
  }

  onImpact(_event: ShotImpactEvent): void {
    this.ctx.audio.ui();
  }

  private juniorFlight = false;
  private shotOwner: RangeShotRecord["owner"] = null;

  private showOwner(owner: RangeShotRecord["owner"]): void {
    const badge = this.hudRoot?.querySelector<HTMLElement>(".dr-owner");
    if (!badge) return;
    badge.hidden = !owner;
    if (!owner) return;
    badge.style.borderLeftColor = owner.color;
    badge.textContent = (this.inFlight ? L("Slag · ", "Shot · ") : L("Senaste slag · ", "Last shot · ")) + owner.name;
  }

  onShot(event: ShotEvent): void {
    this.launchShot(event, getParty().shooter);
  }

  private launchShot(event: ShotEvent, seat: number): void {
    if (this.inFlight) return;
    const level = playerAssistLevel(seat);
    const party = getParty(getLocale() === "sv");
    const player = party.players[seat];
    this.shotOwner = party.count > 1 && player ? { name: player.name, color: player.color } : null;
    this.juniorFlight = level >= 3;
    const launch = launchFromShot(event);

    const dyn = getBallDynamics();
    const ap = assistProfile(level);
    let ballSpeedMs = launch.ballSpeedMs;
    let launchAngle = launch.launchAngle;
    let backspinRpm = launch.backspinRpm;
    let sidespinRpm = launch.sidespinRpm;

    if (event.source !== "hardware" && event.ballSpeedMs === undefined) {
      const club = CLUBS.find((c) => c.id === this.selectedClub) ?? CLUBS[3];
      const powerFactor = 0.65 + event.speed * 0.42;
      ballSpeedMs = Math.min(82, club.refSpeedMs * powerFactor);
      launchAngle = (club.refLaunchDeg * Math.PI) / 180;
      backspinRpm = club.refBackspinRpm;
    }

    if (event.source !== "test" && event.source !== "hardware") {
      ballSpeedMs = Math.min(92, ballSpeedMs * (dyn.boostPct / 100));
      sidespinRpm *= ap.sidespinKeep;
    }
    // Game already softens simulated directions once. Hardware and the
    // click solver supply their exact direction.
    const totalDir = launch.direction + this.aimHeading;
    this.ballState = createBallState(
      { x: 0, y: 0.14, z: 0 },
      ballSpeedMs,
      launchAngle,
      totalDir,
      backspinRpm,
      sidespinRpm,
    );

    this.shotBallSpeedMs = ballSpeedMs;
    this.shotLaunchDeg = (launchAngle * 180) / Math.PI;
    this.shotBackspinRpm = backspinRpm;
    this.shotSidespinRpm = sidespinRpm;
    this.shotLaunchDirDeg = (launch.direction * 180) / Math.PI;
    this.shotHangTimeS = 0;
    this.shotClubData = { clubSpeedMph: event.clubSpeedMph, clubPathDeg: event.clubPathDeg, faceAngleDeg: event.faceAngleDeg };
    this.shotPeakY = 0.14;
    this.shotCarryRecorded = false;
    this.shotCarryX = 0;
    this.shotCarryZ = 0;
    this.shotDescentDeg = 42;

    const colorIdx = this.shots.length % TRACER_PALETTE.length;
    const tracer = new ShotTracer3D(TRACER_PALETTE[colorIdx]);
    this.scene.add(tracer.group);
    this.tracers.push(tracer);
    if (this.tracers.length > MAX_TRACERS) {
      const oldest = this.tracers.shift()!;
      this.scene.remove(oldest.group);
      oldest.dispose();
    }
    for (let i = 0; i < this.tracers.length; i++) {
      const age = this.tracers.length - 1 - i;
      this.tracers[i].setOpacity(Math.max(0.45, 1.0 - age * 0.1));
    }

    this.activeTracer = tracer;
    this.activeTrailPts = [new THREE.Vector3(0, 0.14, 0)];
    this.inFlight = true;
    this.flightTime = 0;
    this.flightStepLeft = 0;
    this.settleTimer = 0;
    this.resetTimer = 0;
    this.shake.kick(this.juniorFlight ? 0.12 : 0.18);
    this.showOwner(this.shotOwner);
    // what was measured at impact is on the bar at once; the rest counts up while the ball flies
    this.liveBarTimer = 0;
    this.updateTelemetryLive();
  }

  /** The shot's figures while the ball is on its way: the measured ones fixed, the others counting (marked live). */
  private updateTelemetryLive(): void {
    if (!this.hudRoot || !this.ballState) return;
    const set = (key: string, text: string, live: boolean): void => {
      const el = this.hudRoot?.querySelector<HTMLElement>("[data-val=\"" + key + "\"]");
      if (!el) return;
      if (el.textContent !== text) el.textContent = text;
      el.classList.toggle("dr-live", live);
    };
    const setSub = (key: string, text: string): void => {
      const el = this.hudRoot?.querySelector<HTMLElement>("[data-sub=\"" + key + "\"]");
      if (el && el.textContent !== text) el.textContent = text;
    };
    const landed = this.shotCarryRecorded;
    const x = this.ballState.pos.x;
    const z = this.ballState.pos.z;
    const cx = landed ? this.shotCarryX : x;
    const cz = landed ? this.shotCarryZ : z;
    set("carry", Math.hypot(cx, cz).toFixed(1), !landed);
    set("total", Math.hypot(x, z).toFixed(1), true);
    set("speed", (this.shotBallSpeedMs * 2.236936).toFixed(0), false);
    setSub("speed", "mph · " + this.shotBallSpeedMs.toFixed(1) + " m/s");
    set("launch", this.shotLaunchDeg.toFixed(1), false);
    set("offline", Math.abs(cx).toFixed(1) + (Math.abs(cx) < 0.2 ? "" : cx < 0 ? "L" : "R"), !landed);
    set("peak", Math.max(0, this.shotPeakY).toFixed(1), !landed);
    set("spin", String(Math.round(this.shotBackspinRpm)), false);
    setSub("spin", (this.shotSidespinRpm >= 0 ? "+" : "") + Math.round(this.shotSidespinRpm) + " side");
    set("descent", landed ? this.shotDescentDeg.toFixed(0) : "—", false);
  }

  onCanvasPointer(event: PointerEvent): boolean {
    if (this.inFlight) return true;
    const nx = (event.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
    this.aimHeading = Math.max(-0.42, Math.min(0.42, nx * 0.35));
    this.syncWindUi();
    if (event.shiftKey) {
      // shift + click plays a shot: the ball comes to rest where the mouse clicked on the range
      const spot = this.rangeSpotUnder(event);
      const shot = spot ? this.shotToReach(spot.x, spot.z) : null;
      if (shot) {
        this.aimHeading = shot.heading;
        this.syncWindUi();
        this.launchShot({
          speed: Math.min(1, shot.ballSpeedMs / 70),
          direction: 0,
          loft: Math.min(1, shot.launchAngle / 0.45),
          source: "test",
          at: performance.now(),
          ballSpeedMs: shot.ballSpeedMs,
          launchAngle: shot.launchAngle,
        }, getParty().active);
      } else {
        this.launchShot({
          speed: 0.76,
          direction: 0,
          loft: 0.38,
          source: "test",
          at: performance.now(),
        }, getParty().active);
      }
    }
    return true;
  }

  /** The spot on the range under the pointer (shared clickAim; sky shoots far in the clicked direction). */
  private rangeSpotUnder(event: PointerEvent): { x: number; z: number } | null {
    const spot = spotUnderClick(event, this.camera, {
      ground: (x, z) => this.sampleGroundY(x, z),
      ball: { x: 0, z: 0 },
      reach: 280,
    });
    if (spot.z > -1.5) return null;
    const { x, z } = clampAlongShot({ x: spot.x, z: spot.z }, { x: 0, z: 0 }, { minX: -64, maxX: 64, minZ: -296 });
    return { x, z };
  }

  /**
   * The shot from the tee that comes to rest at a spot on the range: the club for the distance, and
   * the ball speed and line found by trying shots out over this ground and in this wind.
   */
  private shotToReach(tx: number, tz: number): { ballSpeedMs: number; launchAngle: number; heading: number } | null {
    this.solvingClick = true;
    try {
      return this.solveShotToReach(tx, tz);
    } finally {
      this.solvingClick = false;
    }
  }

  private solveShotToReach(tx: number, tz: number): { ballSpeedMs: number; launchAngle: number; heading: number } | null {
    const dist = Math.hypot(tx, tz);
    if (dist < 1) return null;
    const launchAngle = dist < 70 ? 0.5 : dist < 230 ? 0.5 - ((dist - 70) / 160) * 0.29 : 0.21;
    const kids = playerAssistLevel(getParty().active) >= 3;
    const gravity = RANGE_GRAVITY * GRAVITY_SCALE[getBallDynamics().gravity];
    // Upper bound from groundExact: two waves plus at most one rise per green.
    // Even overlapping greens cannot exceed this. In clear flight the step only
    // needs to know that the ball is aloft, so skip the four grid lookups.
    const ceiling = 0.25 + 0.22 + 0.85 * TARGET_GREENS.length + BALL_RADIUS + 0.05;
    const fly = (spd: number, loft: number, hd: number) => {
      const spin = launchFromShot({ speed: 0, direction: 0, loft: 0, ballSpeedMs: spd, launchAngle: loft }).backspinRpm;
      const ball = createBallState({ x: 0, y: 0.14, z: 0 }, spd, loft, hd, spin, 0);
      const dt = RANGE_STEP_S;
      let settle = 0;
      for (let t = dt; ; t += dt) {
        if (ball.airborne && this.wind.speedMs > 0.05) {
          const wa = computeWindAccel(ball.vel.x, ball.vel.z, this.wind, kids);
          ball.vel.x += wa.ax * dt;
          ball.vel.z += wa.az * dt;
        }
        const lowY = ball.pos.y + Math.min(0, ball.vel.y) * dt;
        const groundY = ball.airborne && lowY > ceiling + 0.25
          ? ceiling
          : this.sampleGroundY(ball.pos.x, ball.pos.z) + BALL_RADIUS + 0.05;
        const res = stepRangeBall(
          ball,
          dt,
          groundY,
          gravity,
          this.flightAcc,
          // high above the ground the slope plays no part (touchesGround only looks at it within HUG), so it is not computed there
          lowY - groundY > 0.1
            ? RANGE_FLAT
            : groundNormal((x, z) => this.sampleGroundY(x, z), ball.pos.x, ball.pos.z, this.flightNormal),
        );
        if (res.stopped || Math.abs(ball.pos.x) > 66 || ball.pos.z < -298 || t > RANGE_SHOT_MAX_S) break;
        if (!ball.airborne && Math.hypot(ball.vel.x, ball.vel.z) < 0.45) {
          settle += dt;
          if (settle > 0.45) break;
        }
      }
      return { x: ball.pos.x, y: ball.pos.y, z: ball.pos.z };
    };
    type Cand = { speed: number; loft: number; heading: number; miss: number; x: number; z: number };
    const real = (speed: number, loft: number, heading: number): Cand => {
      this.exactGround = true;
      try {
        const p = fly(speed, loft, heading);
        return { speed, loft, heading, miss: Math.hypot(p.x - tx, p.z - tz), x: p.x, z: p.z };
      } finally {
        this.exactGround = false;
      }
    };
    // Solve the downrange error at a plausible loft first. Always check
    // the full resting position on live terrain before skipping the grid.
    const ux = tx / dist, uz = tz / dist;
    let best: Cand | null = null;
    for (const offset of [0, 0.06, -0.06]) {
      const loft = Math.max(0.14, Math.min(0.65, launchAngle + offset));
      let lo = 1, hi = 90, short = -dist, long = Infinity;
      let heading = Math.atan2(tx, -tz);
      let speed = Math.min(hi, Math.max(lo, Math.sqrt(gravity * dist / Math.sin(2 * loft))));
      for (let i = 0; i < 10; i++) {
        const hit = real(speed, loft, heading);
        if (hit.miss <= 0.2) return { ballSpeedMs: speed, launchAngle: loft, heading };
        const along = (hit.x - tx) * ux + (hit.z - tz) * uz;
        const side = (hit.z - tz) * ux - (hit.x - tx) * uz;
        heading -= Math.max(-0.06, Math.min(0.06, side / dist));
        if (along < 0) { lo = speed; short = along; }
        else { hi = speed; long = along; }
        if (hi - lo < 0.001) break;
        speed = Number.isFinite(long)
          ? lo + (hi - lo) * Math.max(0.1, Math.min(0.9, -short / (long - short)))
          : Math.min(hi, speed * 1.3);
      }
    }
    // Slopes and bounces may make range non-monotonic. Keep the full
    // search for targets that could not be verified above.
    const ty = this.sampleGroundY(tx, tz);
    const tried: { speed: number; loft: number; heading: number; miss: number }[] = [];
    solveClickLaunch(
      { x: 0, y: 0.14, z: 0 },
      { x: tx, y: ty, z: tz },
      (v) => {
        const spd = Math.hypot(v.vx, v.vy, v.vz);
        const loft = Math.asin(Math.max(-1, Math.min(1, v.vy / Math.max(1e-6, spd))));
        const hd = Math.atan2(v.vx, -v.vz);
        const p = fly(spd, loft, hd);
        tried.push({ speed: spd, loft, heading: hd, miss: Math.hypot(p.x - tx, p.z - tz) + 0.5 * Math.abs(p.y - ty) });
        return { impact: p };
      },
      { minSpeed: 1, maxSpeed: 90, minLoft: Math.max(0.14, launchAngle - 0.12), maxLoft: Math.min(0.65, launchAngle + 0.12), tolerance: 0.25 },
    );
    // The coarse search only proposes; the choice is made with the live step, so the prediction is the flight.
    tried.sort((a, b) => a.miss - b.miss);
    // spread the picks out: near-identical neighbours land the same way, a different speed or loft may not
    const picks: typeof tried = [];
    for (const [ds, dl] of [[0, 0], [1.5, 0.03], [3, 0.06], [6, 0.1]]) {
      for (const c of tried) {
        if (picks.some((q) => Math.abs(q.speed - c.speed) < Math.max(ds, 1e-6) && Math.abs(q.loft - c.loft) < Math.max(dl, 1e-6))) continue;
        picks.push(c);
        if (picks.length >= (ds === 0 ? 3 : ds === 1.5 ? 5 : ds === 3 ? 7 : 8)) break;
      }
    }
    for (const c of picks) {
      const r = real(c.speed, c.loft, c.heading);
      if (!best || r.miss < best.miss) best = r;
    }
    for (let k = 0; k < 2 && best && best.miss > 0.3; k++) {
      const b = best;
      const along = (tx - b.x) * ux + (tz - b.z) * uz;
      const side = (tx - b.x) * -uz + (tz - b.z) * ux;
      const ds = b.speed * 0.015;
      const s2 = real(b.speed + ds, b.loft, b.heading);
      const moveS = (s2.x - b.x) * ux + (s2.z - b.z) * uz;
      let speed = b.speed;
      if (Math.abs(moveS) > 1e-3) speed = Math.max(1, Math.min(90, b.speed + ds * Math.max(-3, Math.min(3, along / moveS))));
      const dh = 0.004;
      const h2 = real(b.speed, b.loft, b.heading + dh);
      const moveH = (h2.x - b.x) * -uz + (h2.z - b.z) * ux;
      let heading = b.heading;
      if (Math.abs(moveH) > 1e-4) heading = b.heading + dh * Math.max(-3, Math.min(3, side / moveH));
      for (const r of [s2, h2, real(speed, b.loft, heading), real(speed, b.loft, b.heading)]) if (r.miss < best.miss) best = r;
    }
    const out = best!;
    return { ballSpeedMs: out.speed, launchAngle: out.loft, heading: out.heading };
  }

  gates(): { ready: boolean; shot: boolean } {
    return { ready: !this.inFlight, shot: !this.inFlight };
  }

  update(dt: number): void {
    const clampedDt = Math.min(dt, 0.05);
    this.elapsed += clampedDt;
    for (const update of this.envUpdaters) update(this.elapsed);

    this.fx.update(clampedDt);
    this.animateFlags();

    if (this.calloutTimer > 0) {
      this.calloutTimer -= clampedDt;
      if (this.calloutTimer <= 0 && this.calloutEl) {
        this.calloutEl.classList.remove("show");
      }
    }

    if (this.resetTimer > 0) {
      this.resetTimer -= clampedDt;
      if (this.resetTimer <= 0) {
        this.resetBallToTee();
      }
    }

    if (this.inFlight && this.ballState) {
      this.stepFlight(clampedDt);
    }

    const targetLook = this.inFlight
      ? new THREE.Vector3(
          THREE.MathUtils.clamp(this.ballMesh.position.x * 0.65, -28, 28),
          Math.max(2.6, this.ballMesh.position.y * 0.55 + 2.2),
          Math.min(-35, this.ballMesh.position.z * 0.75 - 24),
        )
      : new THREE.Vector3(Math.sin(this.aimHeading) * 95, 4.2, -Math.cos(this.aimHeading) * 95);

    this.camCurrentLook.lerp(targetLook, 1 - Math.exp(-4.5 * clampedDt));
    const camPos = this.teeCamPos.clone();
    if (this.inFlight) {
      camPos.x += THREE.MathUtils.clamp(this.ballMesh.position.x * 0.08, -2.5, 2.5);
      camPos.y += Math.min(1.6, this.ballMesh.position.y * 0.04);
    }
    this.camera.position.lerp(camPos, 1 - Math.exp(-4.0 * clampedDt));

    this.shake.update(clampedDt);
    this.camera.position.add(this.shake.offset);
    this.camera.lookAt(this.camCurrentLook);
    this.camera.position.sub(this.shake.offset);
  }

  private animateFlags(): void {
    const t = this.elapsed;
    const windStrength = Math.max(0.28, Math.min(1.8, this.wind.speedMs * 0.22 + 0.35));
    const flagYaw = Math.atan2(-Math.cos(this.wind.dirRad), Math.sin(this.wind.dirRad));
    for (const f of this.flags) {
      f.pivot.rotation.y = this.wind.speedMs > 0.05 ? -flagYaw : 0.25;
      const pos = f.geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const fx = f.basePos[i * 3];
        const fy = f.basePos[i * 3 + 1];
        const wave = Math.sin(t * (4.2 + windStrength * 2.5) - fx * 3.4 + fy * 1.2 + f.phase) * 0.16 * windStrength * (fx / 1.75);
        pos.setZ(i, wave);
      }
      pos.needsUpdate = true;
    }
  }

  private stepFlight(dt: number): void {
    if (!this.ballState) return;
    this.flightTime += dt;

    // The ball is moved in steps of one length whatever the frame rate: a shot flies and runs the
    // same on any screen, and one tried out beforehand (shotToReach) rests where the played one does.
    this.flightStepLeft += dt;
    let prevVy = this.ballState.vel.y;
    let prevHoriz = Math.hypot(this.ballState.vel.x, this.ballState.vel.z);
    let groundY = this.sampleGroundY(this.ballState.pos.x, this.ballState.pos.z) + BALL_RADIUS + 0.05;
    const stepRes = { bounced: false, stopped: false };
    for (let i = 0; i < 16 && this.flightStepLeft >= RANGE_STEP_S && !stepRes.stopped; i++) {
      this.flightStepLeft -= RANGE_STEP_S;
      if (this.ballState.airborne && this.wind.speedMs > 0.05) {
        const wa = computeWindAccel(this.ballState.vel.x, this.ballState.vel.z, this.wind, this.juniorFlight);
        this.ballState.vel.x += wa.ax * RANGE_STEP_S;
        this.ballState.vel.z += wa.az * RANGE_STEP_S;
      }
      if (!stepRes.bounced) {
        // (how the ball was moving before the step in which it came down)
        prevVy = this.ballState.vel.y;
        prevHoriz = Math.hypot(this.ballState.vel.x, this.ballState.vel.z);
      }
      groundY = this.sampleGroundY(this.ballState.pos.x, this.ballState.pos.z) + BALL_RADIUS + 0.05;
      const res = stepRangeBall(
        this.ballState,
        RANGE_STEP_S,
        groundY,
        RANGE_GRAVITY * GRAVITY_SCALE[getBallDynamics().gravity],
        this.flightAcc,
        groundNormal((x, z) => this.sampleGroundY(x, z), this.ballState.pos.x, this.ballState.pos.z, this.flightNormal),
      );
      stepRes.bounced = stepRes.bounced || res.bounced;
      stepRes.stopped = res.stopped;
    }

    if (this.ballState.pos.y > this.shotPeakY) {
      this.shotPeakY = this.ballState.pos.y;
    }
    this.liveBarTimer -= dt;
    if (this.liveBarTimer <= 0) {
      this.liveBarTimer = 0.066;
      this.updateTelemetryLive();
    }

    if (stepRes.bounced && !this.shotCarryRecorded) {
      this.shotCarryRecorded = true;
      this.shotCarryX = this.ballState.pos.x;
      this.shotCarryZ = this.ballState.pos.z;
      this.shotDescentDeg = (Math.atan2(Math.abs(prevVy), Math.max(0.5, prevHoriz)) * 180) / Math.PI;
      this.shotHangTimeS = this.flightTime;
      this.activeTracer?.setLandingMarker(this.shotCarryX, groundY, this.shotCarryZ, 1.35);
      kidsResult("hit", kidsScreenOf(new THREE.Vector3(this.shotCarryX, groundY, this.shotCarryZ), this.camera), "BRA SLAG!");
      this.fx.confettiBurst(new THREE.Vector3(this.shotCarryX, groundY + 0.4, this.shotCarryZ), 14, 0.55);
    }

    // (the simulation rests the ball 5 cm clear of the ground: the drawn one stands on it)
    this.placeBall(this.ballState.pos.x, this.ballState.pos.y - BALL_RADIUS - 0.05, this.ballState.pos.z);

    if (this.activeTracer && this.activeTrailPts.length < 160) {
      const last = this.activeTrailPts[this.activeTrailPts.length - 1];
      const cur = new THREE.Vector3(this.ballState.pos.x, this.ballState.pos.y + 0.06, this.ballState.pos.z);
      if (cur.distanceToSquared(last) > 0.35) {
        this.activeTrailPts.push(cur);
        this.activeTracer.updatePoints(this.activeTrailPts, 0.09, 0.25);
      }
    }

    // (a drive flies seven seconds and runs five more: the clock only stops a ball that never would)
    const outOfRange = Math.abs(this.ballState.pos.x) > 66 || this.ballState.pos.z < -298 || this.flightTime > RANGE_SHOT_MAX_S;
    if (stepRes.stopped || outOfRange) {
      this.finishShot();
    } else if (!this.ballState.airborne) {
      const spd = Math.hypot(this.ballState.vel.x, this.ballState.vel.z);
      if (spd < 0.45) {
        this.settleTimer += dt;
        if (this.settleTimer > 0.45) this.finishShot();
      }
    }
  }

  private finishShot(): void {
    if (!this.ballState) return;
    this.inFlight = false;

    const finalX = this.ballState.pos.x;
    const finalZ = this.ballState.pos.z;
    if (!this.shotCarryRecorded) {
      this.shotCarryX = finalX;
      this.shotCarryZ = finalZ;
      this.activeTracer?.setLandingMarker(finalX, this.sampleGroundY(finalX, finalZ), finalZ, 1.35);
    }

    const carryM = Math.hypot(this.shotCarryX, this.shotCarryZ);
    const totalM = Math.hypot(finalX, finalZ);
    const colorIdx = this.shots.length % TRACER_PALETTE.length;

    let bestProx: { label: string; distM: number } | undefined;
    for (const tg of TARGET_GREENS) {
      const d = Math.hypot(this.shotCarryX - tg.x, this.shotCarryZ - tg.z);
      if (d <= tg.radius + 9 && (!bestProx || d < bestProx.distM)) {
        bestProx = { label: tg.label, distM: d };
      }
    }

    const rec: RangeShotRecord = {
      owner: this.shotOwner,
      index: ++this.shotCounter,
      club: this.selectedClub,
      colorCss: TRACER_HEX_CSS[colorIdx],
      colorHex: TRACER_PALETTE[colorIdx],
      carryM,
      totalM,
      offlineM: this.shotCarryX,
      carryX: this.shotCarryX,
      carryZ: this.shotCarryZ,
      finalX,
      finalZ,
      ballSpeedMs: this.shotBallSpeedMs,
      ballSpeedMph: this.shotBallSpeedMs * 2.236936,
      launchDeg: this.shotLaunchDeg,
      peakHeightM: Math.max(0.1, this.shotPeakY),
      backspinRpm: this.shotBackspinRpm,
      sidespinRpm: this.shotSidespinRpm,
      descentDeg: this.shotDescentDeg,
      targetProximity: bestProx,
    };

    const analytics: AnalyticsShot = {
      index: rec.index,
      club: rec.club,
      carryM: rec.carryM,
      totalM: rec.totalM,
      offlineM: rec.offlineM,
      ballSpeedMs: rec.ballSpeedMs,
      launchDeg: rec.launchDeg,
      launchDirDeg: this.shotLaunchDirDeg,
      peakHeightM: rec.peakHeightM,
      backspinRpm: rec.backspinRpm,
      sidespinRpm: rec.sidespinRpm,
      descentDeg: rec.descentDeg,
      hangTimeS: this.shotHangTimeS > 0 ? this.shotHangTimeS : this.flightTime,
      ...this.shotClubData,
    };
    rec.analytics = analytics;
    const practiceCallout = this.analysis?.scoreShot(analytics, { x: this.shotCarryX, z: this.shotCarryZ }) ?? null;

    this.shots.push(rec);
    this.syncAnalysis();
    if (practiceCallout && !(bestProx && bestProx.distM <= 5.0)) this.showCallout(practiceCallout.sv, practiceCallout.en);
    this.updateTelemetryBar(rec);
    this.updateSessionSummary();
    this.drawDispersionChart();

    if (bestProx && bestProx.distM <= 5.0) {
      this.ctx.audio.treasureOpen();
      this.showCallout(
        "BULLSEYE! " + bestProx.distM.toFixed(1) + "m från " + bestProx.label + "-flaggan! 🎯",
        "PIN SEEKER! " + bestProx.distM.toFixed(1) + "m from " + bestProx.label + " pin! 🎯",
      );
    }

    this.resetTimer = 0.85;
  }

  render(renderer: THREE.WebGLRenderer): void {
    this.ballDrawRadius = fitGolfBallToView(this.ballMesh, this.camera, this.ballFoot, renderer.domElement?.height || undefined);
    this.ballMesh.position.y = this.ballFoot.y + this.ballDrawRadius;
    if (this.visualStyle === "realistic" && this.realistic) {
      realisticView.wind = Math.max(0.25, Math.min(1.1, 0.3 + this.wind.speedMs * 0.09));
      realisticView.windDir.set(Math.sin(this.wind.dirRad), -Math.cos(this.wind.dirRad));
      this.realistic.setBall(this.ballMesh.position, this.ballDrawRadius, !this.inFlight);
      this.realistic.render(renderer);
      return;
    }
    this.aaa.ensure(renderer);
    renderer.toneMappingExposure = 1.10;
    renderer.render(this.scene, this.camera);
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  dispose(): void {
    releaseCourseLook("driving-range");
    if (typeof document !== "undefined") {
      document.body.classList.remove("dr-active");
    }
    this.unsubLocale?.();
    this.unsubDynamics?.();
    if (this.keyHandler && typeof window !== "undefined") {
      window.removeEventListener("keydown", this.keyHandler);
    }
    this.hudRoot?.remove();
    this.hudRoot = null;
    for (const tr of this.tracers) {
      this.scene.remove(tr.group);
      tr.dispose();
    }
    this.tracers.length = 0;
    for (const d of this.envDisposables) d.dispose();
    for (const d of this.disposables) d.dispose();
    this.realistic?.dispose();
    this.aaa.dispose();
  }

  // Unreal HQ Integration (HqSource)
  hqKey(): string | null {
    return "driving-range/1/" + getSeason() + "/day/";
  }

  hqHole(): ArrayBuffer {
    return buildMiniGameHqHole("driving-range", this.hqKey()!, { autumn: getSeason() === "autumn" });
  }

  hqFrame(): HqFrame {
    const bp = this.ballFoot;
    const cp = this.camera.position;
    const lp = this.camCurrentLook;
    return {
      t: performance.now() * 0.001,
      ball: [bp.x, bp.y + this.ballDrawRadius, bp.z],
      ballR: this.ballDrawRadius,
      flying: this.inFlight,
      cam: [cp.x, cp.y, cp.z],
      look: [lp.x, lp.y, lp.z],
      fov: this.camera.fov,
      wind: [this.wind.dirRad, this.wind.speedMs],
      title: "Driving Range",
      info: this.selectedClub,
      toPin: 150,
      shot: "",
      callout: "",
      over: false,
      course: "driving-range",
      season: getSeason(),
    };
  }
}
