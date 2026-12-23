import * as THREE from "three";
import type { BallReadyEvent, ShotEvent, ShotImpactEvent } from "../../core/events";
import { isKidsMode } from "../../core/playerProfile";
import { getLocale, L, onLocaleChange } from "../../i18n/index";
import { BALL_RADIUS, createBallState, stepBall, type BallState } from "../../physics/golfBall";
import { launchFromShot } from "../../physics/launch";
import { createHorizonCylinder } from "../arena/proArenaAssets";
import { buildNordicSpruce, buildOrganicDeciduousTree } from "../pony/ponyScenery";
import { CameraShake, createAaaSceneHandle, type AaaSceneHandle } from "../shared/aaaVisuals";
import { createGolfBall } from "../shared/golfBallMesh";
import type { GameMode, ModeContext } from "../types";
import {
  computeWindAccel,
  computeWindRelativeAngle,
  generateHoleWind,
  getWindLabel,
  type GolfWindState,
  type WindMode,
} from "./course/courseWind";
import { getGolfLaunchOptions, setGolfLaunchOptions } from "./course/golfLaunchOptions";
import { ShotTracer3D, TRACER_HEX_CSS, TRACER_PALETTE } from "./course/shotTracer";
import { FantasyFxSystem } from "./fantasyFx";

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
  ".dr-top-left{position:fixed;top:16px;left:18px;display:flex;align-items:center;gap:8px;pointer-events:auto;}",
  ".dr-pill{display:flex;align-items:center;gap:8px;padding:7px 13px;border-radius:14px;background:rgba(8,14,26,0.84);border:1.5px solid rgba(56,189,248,0.34);backdrop-filter:blur(14px);box-shadow:0 10px 28px rgba(0,0,0,0.45);}",
  ".dr-brand{font-weight:900;font-size:16px;letter-spacing:0.06em;display:flex;align-items:center;gap:7px;color:#fff;}",
  ".dr-brand-accent{color:#38bdf8;}",
  ".dr-btn{appearance:none;border:1px solid rgba(255,255,255,0.14);background:rgba(255,255,255,0.08);color:#f1f5f9;font-weight:800;font-size:13px;padding:7px 12px;border-radius:10px;cursor:pointer;transition:transform 0.12s,background 0.15s,border-color 0.15s;}",
  ".dr-btn:hover{background:rgba(255,255,255,0.18);transform:translateY(-1px);}",
  ".dr-wind-pill{display:flex;align-items:center;gap:8px;padding:6px 12px;border-radius:14px;background:rgba(8,14,26,0.84);border:1.5px solid rgba(56,189,248,0.32);backdrop-filter:blur(14px);cursor:pointer;}",
  ".dr-wind-arrow{width:22px;height:22px;display:inline-flex;align-items:center;justify-content:center;border-radius:50%;background:rgba(56,189,248,0.18);color:#38bdf8;font-size:13px;font-weight:900;transition:transform 0.35s ease;}",
  ".dr-wind-text{font-size:13px;font-weight:800;color:#e2e8f0;font-variant-numeric:tabular-nums;}",
  ".dr-right-panel{position:fixed;top:16px;right:18px;width:292px;display:flex;flex-direction:column;gap:10px;padding:12px;border-radius:18px;background:rgba(8,14,26,0.86);border:1.5px solid rgba(56,189,248,0.30);backdrop-filter:blur(16px);box-shadow:0 16px 40px rgba(0,0,0,0.52);pointer-events:auto;}",
  ".dr-panel-head{display:flex;align-items:center;justify-content:space-between;gap:8px;}",
  ".dr-panel-title{font-size:12px;font-weight:900;letter-spacing:0.1em;text-transform:uppercase;color:#94a3b8;}",
  ".dr-panel-count{font-size:12px;font-weight:800;color:#38bdf8;font-variant-numeric:tabular-nums;}",
  ".dr-chart-wrap{position:relative;width:100%;height:305px;border-radius:12px;overflow:hidden;border:1px solid rgba(255,255,255,0.1);background:#071120;}",
  ".dr-chart-canvas{width:100%;height:100%;display:block;}",
  ".dr-club-row{display:grid;grid-template-columns:repeat(7,1fr);gap:4px;}",
  ".dr-club-btn{appearance:none;border:1px solid rgba(255,255,255,0.12);background:rgba(255,255,255,0.06);color:#cbd5e1;font-weight:800;font-size:11px;padding:6px 2px;border-radius:8px;cursor:pointer;text-align:center;transition:all 0.12s;}",
  ".dr-club-btn:hover{background:rgba(255,255,255,0.16);color:#fff;}",
  ".dr-club-btn.active{background:#38bdf8;color:#05101d;border-color:#7dd3fc;box-shadow:0 0 12px rgba(56,189,248,0.45);}",
  ".dr-controls-row{display:grid;grid-template-columns:1fr auto;gap:6px;align-items:center;}",
  ".dr-wind-seg{display:grid;grid-template-columns:repeat(3,1fr);gap:3px;padding:3px;border-radius:10px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.1);}",
  ".dr-wind-opt{appearance:none;border:none;background:transparent;color:#94a3b8;font-weight:800;font-size:11px;padding:5px 4px;border-radius:7px;cursor:pointer;transition:all 0.12s;}",
  ".dr-wind-opt.active{background:#0ea5e9;color:#04101f;}",
  ".dr-summary-row{display:flex;justify-content:space-between;font-size:12px;font-weight:700;color:#cbd5e1;padding:2px 2px 0;font-variant-numeric:tabular-nums;}",
  ".dr-telemetry-bar{position:fixed;left:18px;right:18px;bottom:14px;display:grid;grid-template-columns:repeat(8,1fr) auto;gap:8px;padding:10px 14px;border-radius:18px;background:rgba(7,12,24,0.88);border:1.5px solid rgba(56,189,248,0.34);backdrop-filter:blur(16px);box-shadow:0 16px 40px rgba(0,0,0,0.58);pointer-events:auto;align-items:center;}",
  ".dr-metric{display:flex;flex-direction:column;gap:2px;padding:4px 8px;border-radius:10px;background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.06);}",
  ".dr-metric.primary{background:rgba(56,189,248,0.14);border-color:rgba(56,189,248,0.36);}",
  ".dr-metric-label{font-size:10px;font-weight:800;letter-spacing:0.09em;text-transform:uppercase;color:#94a3b8;}",
  ".dr-metric-val{font-size:24px;font-weight:900;line-height:1.05;color:#f8fafc;font-variant-numeric:tabular-nums;}",
  ".dr-metric.primary .dr-metric-val{color:#38bdf8;}",
  ".dr-metric-sub{font-size:11px;font-weight:700;color:#94a3b8;font-variant-numeric:tabular-nums;}",
  ".dr-prox-badge{display:flex;flex-direction:column;align-items:center;justify-content:center;min-width:128px;padding:7px 12px;border-radius:12px;background:rgba(34,197,94,0.16);border:1.5px solid rgba(74,222,128,0.45);text-align:center;}",
  ".dr-prox-badge.empty{background:rgba(255,255,255,0.04);border-color:rgba(255,255,255,0.1);}",
  ".dr-prox-label{font-size:10px;font-weight:900;letter-spacing:0.08em;text-transform:uppercase;color:#86efac;}",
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

export class DrivingRangeMode implements GameMode {
  readonly id = "driving-range" as const;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;

  private readonly ctx: ModeContext;
  private readonly aaa: AaaSceneHandle;
  private readonly fx: FantasyFxSystem;
  private readonly shake = new CameraShake();

  private readonly ballMesh: THREE.Mesh;
  private readonly disposables: { dispose(): void }[] = [];
  private readonly flags: FlagAnimEntry[] = [];
  private readonly tracers: ShotTracer3D[] = [];
  private readonly shots: RangeShotRecord[] = [];

  private activeTracer: ShotTracer3D | null = null;
  private activeTrailPts: THREE.Vector3[] = [];
  private ballState: BallState | null = null;
  private inFlight = false;
  private flightTime = 0;
  private settleTimer = 0;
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

  private readonly teeCamPos = new THREE.Vector3(0.45, 2.55, 6.4);
  private readonly teeCamLook = new THREE.Vector3(0, 4.2, -95);
  private readonly camCurrentLook = new THREE.Vector3(0, 4.2, -95);

  private hudRoot: HTMLDivElement | null = null;
  private chartCanvas: HTMLCanvasElement | null = null;
  private calloutEl: HTMLDivElement | null = null;
  private calloutTimer = 0;
  private unsubLocale: (() => void) | null = null;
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

    const opts = getGolfLaunchOptions();
    this.wind = generateHoleWind(opts.windMode, 7);

    if (ctx.renderer?.shadowMap) {
      ctx.renderer.shadowMap.enabled = true;
      ctx.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }

    const hemi = new THREE.HemisphereLight(0xcce8ff, 0x2d5a27, 0.88);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff1d6, 1.95);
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
    this.scene.add(horizon);

    this.buildRangeGround();
    this.buildTeeBay();
    this.buildTargetGreens();
    this.buildPerimeterTreeline();

    this.ballMesh = createGolfBall(0.11);
    this.ballMesh.castShadow = true;
    this.ballMesh.position.set(0, 0.14, 0);
    this.scene.add(this.ballMesh);

    this.buildHud();
    this.unsubLocale = onLocaleChange(() => this.refreshHudLabels());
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

  private sampleGroundY(x: number, z: number): number {
    let y = Math.sin(x * 0.032) * 0.25 + Math.cos(z * 0.024) * 0.22;
    if (z > -12) y *= Math.max(0, (-z) / 12);
    for (const tg of TARGET_GREENS) {
      const d = Math.hypot(x - tg.x, z - tg.z);
      const outer = tg.radius + 4.5;
      if (d < outer) {
        const t = Math.max(0, Math.min(1, (outer - d) / 4.5));
        const smooth = t * t * (3 - 2 * t);
        y += smooth * 0.85;
      }
    }
    return y;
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
    if (tex) this.disposables.push(tex);
    const mat = new THREE.MeshStandardMaterial({
      map: tex ?? undefined,
      color: tex ? 0xffffff : 0x2c7a31,
      roughness: 0.88,
      metalness: 0.02,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    this.scene.add(mesh);
    this.disposables.push(geo, mat);

    const outerGeo = new THREE.PlaneGeometry(680, 680);
    outerGeo.rotateX(-Math.PI / 2);
    const outerMat = new THREE.MeshStandardMaterial({ color: 0x1e4d24, roughness: 0.96 });
    const outerMesh = new THREE.Mesh(outerGeo, outerMat);
    outerMesh.position.set(0, -0.45, -140);
    outerMesh.receiveShadow = true;
    this.scene.add(outerMesh);
    this.disposables.push(outerGeo, outerMat);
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
    this.disposables.push(deckGeo, deckMat);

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
    this.disposables.push(matBaseGeo, matBaseMat, matTurfGeo, matTurfMat);

    const lineGeo = new THREE.PlaneGeometry(0.05, 1.4);
    lineGeo.rotateX(-Math.PI / 2);
    const lineMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.65 });
    const alignLine = new THREE.Mesh(lineGeo, lineMat);
    alignLine.position.set(0.32, 0.118, 0);
    bay.add(alignLine);
    this.disposables.push(lineGeo, lineMat);

    const teeGeo = new THREE.CylinderGeometry(0.016, 0.022, 0.06, 10);
    const teeMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 });
    const tee = new THREE.Mesh(teeGeo, teeMat);
    tee.position.set(0, 0.125, 0);
    bay.add(tee);
    this.disposables.push(teeGeo, teeMat);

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
    this.disposables.push(trayGeo, trayMat, pBallGeo, pBallMat);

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
    this.disposables.push(rackPostGeo, rackBarGeo, rackMat, shaftGeo, shaftMat, headGeo, headMat);

    this.scene.add(bay);
  }

  private buildTargetGreens(): void {
    const collarMat = new THREE.MeshStandardMaterial({ color: 0x2d8a3c, roughness: 0.82 });
    const greenMat = new THREE.MeshStandardMaterial({ color: 0x45b854, roughness: 0.72 });
    const bunkerMat = new THREE.MeshStandardMaterial({ color: 0xe6d3a3, roughness: 0.95 });
    const cupMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35 });
    const poleMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25, metalness: 0.3 });
    const postMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6, metalness: 0.4 });
    this.disposables.push(collarMat, greenMat, bunkerMat, cupMat, poleMat, postMat);

    for (let idx = 0; idx < TARGET_GREENS.length; idx++) {
      const tg = TARGET_GREENS[idx];
      const gy = this.sampleGroundY(tg.x, tg.z);

      const collarGeo = new THREE.CylinderGeometry(tg.radius + 1.4, tg.radius + 2.2, 0.14, 28);
      const collar = new THREE.Mesh(collarGeo, collarMat);
      collar.position.set(tg.x, gy - 0.01, tg.z);
      collar.receiveShadow = true;
      this.scene.add(collar);
      this.disposables.push(collarGeo);

      const gGeo = new THREE.CylinderGeometry(tg.radius, tg.radius + 0.35, 0.16, 32);
      const green = new THREE.Mesh(gGeo, greenMat);
      green.position.set(tg.x, gy + 0.04, tg.z);
      green.receiveShadow = true;
      this.scene.add(green);
      this.disposables.push(gGeo);

      const bSide = idx % 2 === 0 ? 1 : -1;
      const bGeo = new THREE.CylinderGeometry(tg.radius * 0.42, tg.radius * 0.52, 0.12, 18);
      bGeo.scale(1.35, 1, 0.78);
      const bunker = new THREE.Mesh(bGeo, bunkerMat);
      const bx = tg.x + bSide * (tg.radius + 2.8);
      const bz = tg.z + 2.2;
      bunker.position.set(bx, this.sampleGroundY(bx, bz) + 0.03, bz);
      bunker.receiveShadow = true;
      this.scene.add(bunker);
      this.disposables.push(bGeo);

      const cupGeo = new THREE.RingGeometry(0.11, 0.22, 18);
      cupGeo.rotateX(-Math.PI / 2);
      const cup = new THREE.Mesh(cupGeo, cupMat);
      cup.position.set(tg.x, gy + 0.13, tg.z);
      this.scene.add(cup);
      this.disposables.push(cupGeo);

      const poleH = 4.8 + idx * 0.18;
      const poleGeo = new THREE.CylinderGeometry(0.045, 0.055, poleH, 10);
      const pole = new THREE.Mesh(poleGeo, poleMat);
      pole.position.set(tg.x, gy + poleH * 0.5 + 0.1, tg.z);
      pole.castShadow = true;
      this.scene.add(pole);
      this.disposables.push(poleGeo);

      const flagPivot = new THREE.Group();
      flagPivot.position.set(tg.x, gy + poleH - 0.52 + 0.1, tg.z);
      const fGeo = new THREE.PlaneGeometry(1.75, 1.05, 8, 3);
      fGeo.translate(0.88, 0, 0);
      const fTex = createFlagPennantTexture(tg.label, tg.flagColor);
      if (fTex) this.disposables.push(fTex);
      const fMat = new THREE.MeshStandardMaterial({
        map: fTex ?? undefined,
        color: 0xffffff,
        side: THREE.DoubleSide,
        roughness: 0.5,
      });
      const flagMesh = new THREE.Mesh(fGeo, fMat);
      flagMesh.castShadow = true;
      flagPivot.add(flagMesh);
      this.scene.add(flagPivot);
      this.disposables.push(fGeo, fMat);

      this.flags.push({
        pivot: flagPivot,
        geo: fGeo,
        basePos: new Float32Array(fGeo.attributes.position.array),
        phase: idx * 1.1,
      });

      const signTex = createDistanceSignTexture(tg.label, tg.flagColor);
      if (signTex) this.disposables.push(signTex);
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
      this.scene.add(sign);

      const postGeo = new THREE.CylinderGeometry(0.08, 0.08, 1.1, 8);
      const post = new THREE.Mesh(postGeo, postMat);
      post.position.set(sx, sy + 0.5, sz);
      this.scene.add(post);
      this.disposables.push(signGeo, signMat, postGeo);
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
        this.scene.add(tree);
      }
    }
    for (let x = -52; x <= 52; x += 13) {
      const z = -296 - (Math.abs(x * 3) % 12);
      const tree = buildNordicSpruce(1.3 + ((Math.abs(x * 5) % 6) * 0.08));
      tree.position.set(x, this.sampleGroundY(x, z) - 0.3, z);
      this.scene.add(tree);
    }
  }

  private buildHud(): void {
    if (typeof document === "undefined") return;
    ensureRangeStyle();

    const root = document.createElement("div");
    root.className = "dr-hud";
    root.innerHTML = [
      '<div class="dr-top-left">',
      '  <div class="dr-pill">',
      '    <button class="dr-btn" data-dr-menu type="button">← Meny</button>',
      '    <div class="dr-brand"><span>🎯</span><span>DRIVING <span class="dr-brand-accent">RANGE</span></span></div>',
      '  </div>',
      '  <button class="dr-wind-pill" data-dr-wind-cycle type="button">',
      '    <span class="dr-wind-arrow" data-dr-wind-arrow>↑</span>',
      '    <span class="dr-wind-text" data-dr-wind-text>Lugnt 0.0 m/s</span>',
      '  </button>',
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

    root.querySelector("[data-dr-menu]")?.addEventListener("click", () => this.ctx.enterWorld());
    root.querySelector("[data-dr-clear]")?.addEventListener("click", () => this.clearSession());
    root.querySelector("[data-dr-wind-cycle]")?.addEventListener("click", () => {
      const order: WindMode[] = ["calm", "breeze", "windy"];
      const next = order[(order.indexOf(this.wind.mode) + 1) % order.length];
      this.setWindMode(next);
    });
    root.querySelectorAll<HTMLButtonElement>("[data-dr-wind-seg] .dr-wind-opt").forEach((btn) => {
      btn.addEventListener("click", () => {
        const m = btn.dataset.wind as WindMode;
        if (m === "calm" || m === "breeze" || m === "windy") this.setWindMode(m);
      });
    });

    this.refreshHudLabels();
    this.syncWindUi();
    this.drawDispersionChart();
  }

  private setWindMode(mode: WindMode): void {
    setGolfLaunchOptions({ windMode: mode });
    this.wind = generateHoleWind(mode, 7 + this.shots.length);
    this.syncWindUi();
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
    this.updateSessionSummary();
  }

  private clearSession(): void {
    for (const tr of this.tracers) {
      this.scene.remove(tr.group);
      tr.dispose();
    }
    this.tracers.length = 0;
    this.shots.length = 0;
    if (this.activeTracer) {
      this.scene.remove(this.activeTracer.group);
      this.activeTracer.dispose();
      this.activeTracer = null;
    }
    this.updateTelemetryBar(null);
    this.updateSessionSummary();
    this.drawDispersionChart();
  }

  private showCallout(sv: string, en: string): void {
    if (!this.calloutEl) return;
    this.calloutEl.textContent = L(sv, en);
    this.calloutEl.classList.add("show");
    this.calloutTimer = 2.6;
  }

  private updateTelemetryBar(rec: RangeShotRecord | null): void {
    if (!this.hudRoot) return;
    const setVal = (key: string, text: string) => {
      const el = this.hudRoot?.querySelector<HTMLElement>("[data-val=\"" + key + "\"]");
      if (el) el.textContent = text;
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
    this.ballMesh.position.set(0, 0.14, 0);
  }

  onBallReady(_event: BallReadyEvent): void {
    if (!this.inFlight) this.resetBallToTee();
  }

  onImpact(_event: ShotImpactEvent): void {
    this.ctx.audio.ui();
  }

  onShot(event: ShotEvent): void {
    if (this.inFlight) return;
    const kids = isKidsMode();
    const launch = launchFromShot(event);

    let ballSpeedMs = launch.ballSpeedMs;
    let launchAngle = launch.launchAngle;
    let backspinRpm = launch.backspinRpm;
    const sidespinRpm = launch.sidespinRpm;

    if (event.source !== "hardware" && event.ballSpeedMs === undefined) {
      const club = CLUBS.find((c) => c.id === this.selectedClub) ?? CLUBS[3];
      const powerFactor = 0.65 + event.speed * 0.42;
      ballSpeedMs = Math.min(82, club.refSpeedMs * powerFactor);
      launchAngle = (club.refLaunchDeg * Math.PI) / 180;
      backspinRpm = club.refBackspinRpm;
    }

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
    this.settleTimer = 0;
    this.resetTimer = 0;
    this.shake.kick(kids ? 0.12 : 0.18);
  }

  onCanvasPointer(event: PointerEvent): boolean {
    if (this.inFlight) return false;
    const nx = (event.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
    this.aimHeading = Math.max(-0.42, Math.min(0.42, nx * 0.35));
    this.syncWindUi();
    return true;
  }

  gates(): { ready: boolean; shot: boolean } {
    return { ready: !this.inFlight, shot: !this.inFlight };
  }

  update(dt: number): void {
    const clampedDt = Math.min(dt, 0.05);
    this.elapsed += clampedDt;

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

    if (this.ballState.airborne && this.wind.speedMs > 0.05) {
      const wa = computeWindAccel(this.ballState.vel.x, this.ballState.vel.z, this.wind, isKidsMode());
      this.ballState.vel.x += wa.ax * dt;
      this.ballState.vel.z += wa.az * dt;
    }

    const prevVy = this.ballState.vel.y;
    const prevHoriz = Math.hypot(this.ballState.vel.x, this.ballState.vel.z);
    const groundY = this.sampleGroundY(this.ballState.pos.x, this.ballState.pos.z) + BALL_RADIUS + 0.05;
    const stepRes = stepBall(this.ballState, dt, groundY);

    if (this.ballState.pos.y > this.shotPeakY) {
      this.shotPeakY = this.ballState.pos.y;
    }

    if (stepRes.bounced && !this.shotCarryRecorded) {
      this.shotCarryRecorded = true;
      this.shotCarryX = this.ballState.pos.x;
      this.shotCarryZ = this.ballState.pos.z;
      this.shotDescentDeg = (Math.atan2(Math.abs(prevVy), Math.max(0.5, prevHoriz)) * 180) / Math.PI;
      this.activeTracer?.setLandingMarker(this.shotCarryX, groundY, this.shotCarryZ, 1.35);
      this.fx.confettiBurst(new THREE.Vector3(this.shotCarryX, groundY + 0.4, this.shotCarryZ), 14, 0.55);
    }

    this.ballMesh.position.set(this.ballState.pos.x, this.ballState.pos.y + 0.05, this.ballState.pos.z);

    if (this.activeTracer && this.activeTrailPts.length < 160) {
      const last = this.activeTrailPts[this.activeTrailPts.length - 1];
      const cur = new THREE.Vector3(this.ballState.pos.x, this.ballState.pos.y + 0.06, this.ballState.pos.z);
      if (cur.distanceToSquared(last) > 0.35) {
        this.activeTrailPts.push(cur);
        this.activeTracer.updatePoints(this.activeTrailPts, 0.09, 0.25);
      }
    }

    const outOfRange = Math.abs(this.ballState.pos.x) > 66 || this.ballState.pos.z < -298 || this.flightTime > 11.5;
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
      index: this.shots.length + 1,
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

    this.shots.push(rec);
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
    this.aaa.ensure(renderer);
    renderer.render(this.scene, this.camera);
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  dispose(): void {
    if (typeof document !== "undefined") {
      document.body.classList.remove("dr-active");
    }
    this.unsubLocale?.();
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
    for (const d of this.disposables) d.dispose();
    this.aaa.dispose();
  }
}
