import { ballOffsetMeters, getScreenWidthM } from "../../core/ballOffset";
import * as THREE from "three";
import { L, onLocaleChange } from "../../i18n/index";
import type { BallReadyEvent, ShotEvent, ShotImpactEvent } from "../../core/events";
import { clamp, damp } from "../../core/events";
import { getParty } from "../../core/party";
import { playerAssistLevel } from "../fantasy/course/roundSetup";
import { GRAVITY } from "../../physics/golfBall";
import { launchFromShot } from "../../physics/launch";
import { AaaFxSystem, CameraShake, createAaaSceneHandle, type AaaSceneHandle } from "../shared/aaaVisuals";
import { createAtmosphere, type AtmosphereHandle } from "../../core/atmosphere";
import { createGolfBall } from "../shared/golfBallMesh";
import type { GameMode, ModeContext } from "../types";
import type { HqFrame, HqSource } from "../fantasy/course/hq/hqHole";
import { buildMiniGameHqHole } from "../shared/hqMiniGame";
import {
  BOARD_CENTER_Y,
  BOARD_RADIUS,
  BOARD_Z,
  buildChampionshipDartboard,
  CATCH_RADIUS,
  type ChampionshipDartboard,
} from "./dartboard";
import {
  applyDartHit,
  createDartMatch,
  getCheckoutSuggestion,
  getMeanDispersionRatio,
  getThreeDartAverage,
  scoreDartHit,
  simulatePhysicalScreenImpact,
  type DartGameFormat,
  type DartHit,
  type DartMatchState,
} from "./dartScoring";
import { kidsResult, kidsScreenOf } from "../../ui/kidsResult";
import { kidsTarget } from "../../ui/kidsResult";

const TEE_Z = 10.6;
const TEE_Y = 0.06;
const VISUAL_FLIGHT_MIN_SEC = 0.16;
const VISUAL_FLIGHT_MAX_SEC = 0.38;
const MAX_TRAIL_POINTS = 64;

const HUD_STYLE = [
  "body.dart-active [data-hint]{display:none !important;}",
  ".dt-slot.next{border-color:rgba(246,214,135,0.48);background:rgba(214,166,79,0.08);color:rgba(246,214,135,0.72);}",
  ".dt-hud{position:fixed;inset:0;pointer-events:none;z-index:12;font-family:'SF Pro Display','Segoe UI',system-ui,-apple-system,sans-serif;color:#f5f1e8;user-select:none;}",
  ".dt-top-left{position:fixed;top:12px;left:132px;display:flex;flex-wrap:wrap;align-items:center;gap:10px;pointer-events:auto;}",
  ".dt-pill-group{display:flex;align-items:center;gap:4px;padding:5px;border-radius:14px;background:rgba(12,14,18,0.86);border:1px solid rgba(214,166,79,0.32);backdrop-filter:blur(14px);box-shadow:0 12px 30px rgba(0,0,0,0.52);}",
  ".dt-btn{appearance:none;border:none;background:transparent;color:rgba(245,241,232,0.78);font-weight:700;font-size:15px;line-height:1;padding:10px 16px;border-radius:10px;cursor:pointer;transition:all 0.16s ease;letter-spacing:0.02em;}",
  ".dt-btn:hover{color:#fff;background:rgba(255,255,255,0.09);}",
  ".dt-btn.active{color:#111318;background:linear-gradient(135deg,#f6d687,#d49c3d);box-shadow:0 2px 14px rgba(214,162,68,0.42);}",
  ".dt-btn-subtle{padding:11px 16px;border-radius:12px;background:rgba(12,14,18,0.86);border:1px solid rgba(255,255,255,0.16);color:#ece5d6;font-weight:600;font-size:14px;line-height:1;cursor:pointer;backdrop-filter:blur(14px);transition:all 0.16s ease;box-shadow:0 8px 22px rgba(0,0,0,0.42);}",
  ".dt-btn-subtle:hover{border-color:rgba(214,166,79,0.55);color:#fff;}",
  ".dt-btn-subtle.on{border-color:rgba(214,166,79,0.6);color:#f6d687;}",
  ".dt-aim-chip{padding:10px 15px;border-radius:12px;background:rgba(12,14,18,0.82);border:1px solid rgba(214,166,79,0.3);font-weight:600;font-size:14px;line-height:1;color:rgba(245,241,232,0.86);letter-spacing:0.03em;pointer-events:none;box-shadow:0 8px 22px rgba(0,0,0,0.38);}",
  ".dt-aim-chip b{color:#f6d687;font-weight:800;margin-left:4px;}",
  ".dt-board-card{position:fixed;top:12px;right:12px;width:344px;padding:22px 24px;border-radius:20px;background:linear-gradient(165deg,rgba(14,16,21,0.92),rgba(9,10,14,0.86));border:1px solid rgba(214,166,79,0.34);backdrop-filter:blur(16px);box-shadow:0 18px 46px rgba(0,0,0,0.58);}",
  ".dt-card-head{display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;}",
  ".dt-card-kicker{font-weight:800;font-size:12px;line-height:1;letter-spacing:0.15em;text-transform:uppercase;color:#dfae52;}",
  ".dt-card-round{font-weight:600;font-size:13px;line-height:1;color:rgba(245,241,232,0.68);}",
  ".dt-score-row{display:flex;align-items:baseline;justify-content:space-between;gap:12px;margin:4px 0 14px;}",
  ".dt-score-big{font-weight:800;font-size:70px;line-height:0.95;font-variant-numeric:tabular-nums;letter-spacing:-0.03em;color:#fdf9f0;text-shadow:0 4px 22px rgba(214,166,79,0.22);}",
  ".dt-score-sub{font-weight:700;font-size:13px;line-height:1.25;text-transform:uppercase;letter-spacing:0.1em;color:rgba(245,241,232,0.56);text-align:right;}",
  ".dt-checkout{display:none;align-items:center;justify-content:space-between;gap:10px;padding:11px 14px;margin-bottom:14px;border-radius:12px;background:linear-gradient(135deg,rgba(214,166,79,0.2),rgba(214,166,79,0.08));border:1px solid rgba(243,205,122,0.55);font-weight:800;font-size:13px;line-height:1;color:#f6d687;letter-spacing:0.08em;}",
  ".dt-checkout.show{display:flex;}",
  ".dt-checkout-route{font-weight:800;font-size:16px;letter-spacing:0.04em;font-variant-numeric:tabular-nums;color:#fff9ea;}",
  ".dt-visit-row{display:grid;grid-template-columns:repeat(3,1fr) auto;gap:8px;align-items:center;margin-bottom:16px;}",
  ".dt-slot{height:46px;border-radius:11px;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:16px;line-height:1;font-variant-numeric:tabular-nums;background:rgba(255,255,255,0.055);border:1px solid rgba(255,255,255,0.1);color:rgba(245,241,232,0.34);transition:all 0.16s ease;}",
  ".dt-slot.filled{background:rgba(255,255,255,0.12);border-color:rgba(255,255,255,0.24);color:#fff;}",
  ".dt-slot.triple{background:rgba(214,166,79,0.25);border-color:rgba(246,214,135,0.68);color:#fef0bd;}",
  ".dt-slot.double{background:rgba(56,189,248,0.2);border-color:rgba(56,189,248,0.58);color:#cfefff;}",
  ".dt-slot.bull{background:rgba(220,38,38,0.28);border-color:rgba(248,113,113,0.68);color:#ffd6d6;}",
  ".dt-slot.miss{background:rgba(255,255,255,0.04);border-color:rgba(255,255,255,0.1);color:rgba(245,241,232,0.46);}",
  ".dt-visit-sum{min-width:52px;text-align:right;font-weight:800;font-size:19px;line-height:1;font-variant-numeric:tabular-nums;color:#f6d687;}",
  ".dt-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;padding-top:14px;border-top:1px solid rgba(255,255,255,0.1);}",
  ".dt-stat{display:flex;flex-direction:column;gap:5px;}",
  ".dt-stat-label{font-weight:700;font-size:12.5px;line-height:1.1;text-transform:uppercase;letter-spacing:0.09em;color:rgba(245,241,232,0.82);}",
  ".dt-stat-val{font-weight:800;font-size:19px;line-height:1;font-variant-numeric:tabular-nums;color:#f8f4ea;}",
  ".dt-callout{position:fixed;top:24px;left:50%;transform:translateX(-50%) translateY(-10px);opacity:0;padding:12px 28px;border-radius:999px;background:rgba(12,14,18,0.92);border:1.5px solid rgba(214,166,79,0.62);font-weight:800;font-size:22px;line-height:1;letter-spacing:0.06em;color:#fff8e6;box-shadow:0 14px 36px rgba(0,0,0,0.58);backdrop-filter:blur(14px);transition:opacity 0.18s ease,transform 0.18s ease;white-space:nowrap;}",
  ".dt-callout.show{opacity:1;transform:translateX(-50%) translateY(0);}",
  ".dt-callout.gold{border-color:#f6d687;color:#fef0bd;background:rgba(26,20,10,0.94);}",
  ".dt-callout.bust{border-color:#f87171;color:#ffd6d6;background:rgba(38,12,14,0.94);}",
  ".dt-callout.checkout{border-color:#34d399;color:#b8f7dc;background:rgba(10,34,24,0.95);}",
  ".dt-footer-hint{position:fixed;bottom:60px;left:50%;transform:translateX(-50%);padding:8px 18px;border-radius:999px;background:rgba(10,12,16,0.72);border:1px solid rgba(255,255,255,0.1);font-weight:600;font-size:13px;line-height:1;color:rgba(245,241,232,0.68);letter-spacing:0.02em;backdrop-filter:blur(10px);white-space:nowrap;}",
  "@media (max-width: 1440px){.dt-footer-hint{bottom:44px;}}",
].join("\n");

function formatCallout(hit: DartHit): string {
  if (hit.ring === "inner-bull") return "BULLSEYE · 50";
  if (hit.ring === "outer-bull") return "YTTERBULL · 25";
  if (hit.ring === "triple") return L("TRIPPEL ", "TRIPLE ") + hit.segment + " · " + hit.points;
  if (hit.ring === "double") return L("DUBBEL ", "DOUBLE ") + hit.segment + " · " + hit.points;
  if (hit.ring === "single") return L("SINGEL ", "SINGLE ") + hit.segment + " · " + hit.points;
  return "MISS · 0";
}

export class DartMode implements GameMode, HqSource {
  private readonly misses = [0, 0, 0, 0];
  private flightSeat = 0;
  private flightAssisted = false;
  readonly id = "dart" as const;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;

  private readonly ctx: ModeContext;
  private readonly aaa: AaaSceneHandle;
  private readonly atmosphere: AtmosphereHandle;
  private readonly board: ChampionshipDartboard;
  private readonly fx: AaaFxSystem;
  private readonly shake = new CameraShake();

  private readonly ballMesh: THREE.Mesh;
  private readonly trailLine: THREE.Line;
  private readonly trailMat: THREE.LineBasicMaterial;
  private trailOpacity = 0;
  private readonly trailGeo: THREE.BufferGeometry;
  private readonly trailBuffer = new Float32Array(MAX_TRAIL_POINTS * 3);
  private readonly trailAttr: THREE.BufferAttribute;
  private trailCount = 0;

  private readonly raycaster = new THREE.Raycaster();
  private readonly hitPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -BOARD_Z);

  private readonly baseCamPos = new THREE.Vector3(0, 3.62, 10.75);
  private readonly baseCamLook = new THREE.Vector3(0, BOARD_CENTER_Y, BOARD_Z);

  match: DartMatchState = createDartMatch("501", true);
  phase: "ready" | "flying" = "ready";

  aimX = 0;
  aimY = 0;
  private targetAimX = 0;
  private targetAimY = 0;

  private flightElapsed = 0;
  private flightDuration = 0.24;
  private flightTargetLocalX = 0;
  private flightTargetLocalY = 0;
  private flightArcHeight = 0.22;
  private calloutTimer = 0;

  private styleEl: HTMLStyleElement | null = null;
  private unsubLocale: (() => void) | null = null;
  private resetBtnEl: HTMLButtonElement | null = null;
  private footerHintEl: HTMLElement | null = null;
  private hudRoot: HTMLDivElement | null = null;
  private calloutEl: HTMLDivElement | null = null;
  private scoreBigEl: HTMLDivElement | null = null;
  private scoreSubEl: HTMLDivElement | null = null;
  private kickerEl: HTMLDivElement | null = null;
  private roundEl: HTMLDivElement | null = null;
  private checkoutEl: HTMLDivElement | null = null;
  private checkoutRouteEl: HTMLSpanElement | null = null;
  private slotEls: HTMLDivElement[] = [];
  private visitSumEl: HTMLDivElement | null = null;
  private statValEls: HTMLDivElement[] = [];
  private statLabelEls: HTMLDivElement[] = [];
  private aimChipEl: HTMLDivElement | null = null;
  private formatBtns = new Map<DartGameFormat, HTMLButtonElement>();
  private doubleOutBtn: HTMLButtonElement | null = null;

  constructor(ctx: ModeContext) {
    this.ctx = ctx;
    this.camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.1, 80);
    this.camera.position.copy(this.baseCamPos);
    this.camera.lookAt(this.baseCamLook);

    this.scene.background = new THREE.Color(0x3a2417);
    this.scene.fog = new THREE.FogExp2(0x3a2417, 0.008);

    this.aaa = createAaaSceneHandle(this.scene, "dart-lounge");
    this.atmosphere = createAtmosphere(this.scene, "dart-pub-lounge");

    // Warm luxury English pub lounge lighting (projector-rich, zero sisal blowout!)
    const hemi = new THREE.HemisphereLight(0xfff0d4, 0x563924, 0.95);
    this.scene.add(hemi);
    // Warm brass lounge sconces framing the dart cabinet for cozy depth on projector
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xe0b254, roughness: 0.24, metalness: 0.84 });
    const shadeMat = new THREE.MeshStandardMaterial({ color: 0xffe9b8, emissive: 0xffc15e, emissiveIntensity: 1.45, roughness: 0.3 });
    for (const side of [-1, 1]) {
      const mount = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.32, 12), brassMat);
      mount.position.set(side * 2.55, BOARD_CENTER_Y + 0.55, BOARD_Z - 0.18);
      const shade = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.34, 14, 1, true), shadeMat);
      shade.position.set(side * 2.55, BOARD_CENTER_Y + 0.82, BOARD_Z - 0.10);
      const sconceLight = new THREE.PointLight(0xffd28a, 7.2, 15, 1.35);
      sconceLight.position.set(side * 2.55, BOARD_CENTER_Y + 0.72, BOARD_Z + 0.35);
      this.scene.add(mount, shade, sconceLight);
    }

    const boardSpot = new THREE.SpotLight(0xfff1d6, 22, 28, Math.PI / 3.2, 0.68, 1.65);
    boardSpot.position.set(0, 8.2, 6.0);
    boardSpot.target.position.set(0, BOARD_CENTER_Y, BOARD_Z);
    boardSpot.castShadow = true;
    boardSpot.shadow.mapSize.set(1024, 1024);
    boardSpot.shadow.bias = -0.0004;
    this.scene.add(boardSpot);
    this.scene.add(boardSpot.target);

    const frontFill = new THREE.DirectionalLight(0xfff6e5, 0.24);
    frontFill.position.set(1.6, 4.2, 9.5);
    this.scene.add(frontFill);

    for (const sx of [-6.8, 6.8]) {
      const sconce = new THREE.PointLight(0xffc374, 24, 18, 1.45);
      sconce.position.set(sx, 4.3, 2.5);
      this.scene.add(sconce);
    }

    this.board = buildChampionshipDartboard();
    this.scene.add(this.board.group);

    this.fx = new AaaFxSystem(140);
    this.scene.add(this.fx.group);

    this.ballMesh = createGolfBall(0.068);
    this.ballMesh.position.set(0, TEE_Y, TEE_Z);
    this.scene.add(this.ballMesh);

    this.trailGeo = new THREE.BufferGeometry();
    this.trailAttr = new THREE.BufferAttribute(this.trailBuffer, 3);
    this.trailGeo.setAttribute("position", this.trailAttr);
    this.trailGeo.setDrawRange(0, 0);
    this.trailMat = new THREE.LineBasicMaterial({
      color: 0xf6d27a,
      transparent: true,
      opacity: 0,
    });
    this.trailLine = new THREE.Line(this.trailGeo, this.trailMat);
    this.scene.add(this.trailLine);
  }

  start(): void {
    this.mountHud();
    this.resetMatch(this.match.format, this.match.doubleOut);
    this.ctx.setChoice(null);
    this.ctx.showResults(false);
    this.ctx.showStats(null);
    // Keep Swingworld's global hint banner hidden so our Championship Dart HUD owns the top cleanly
    this.ctx.setHint("");
  }

  restart(): void {
    this.resetMatch(this.match.format, this.match.doubleOut);
  }

  resetMatch(format: DartGameFormat = this.match.format, doubleOut = this.match.doubleOut): void {
    this.match = createDartMatch(format, doubleOut);
    this.misses.fill(0);
    this.phase = "ready";
    this.board.clearDartPins();
    this.resetBallVisual();
    this.refreshHud();
  }

  private resetBallVisual(): void {
    this.ballMesh.visible = true;
    this.ballMesh.position.set(0, TEE_Y, TEE_Z);
    this.trailCount = 0;
    this.trailGeo.setDrawRange(0, 0);
  }

  private pushTrailPoint(x: number, y: number, z: number): void {
    if (this.trailCount >= MAX_TRAIL_POINTS) {
      this.trailBuffer.copyWithin(0, 3, MAX_TRAIL_POINTS * 3);
      this.trailCount = MAX_TRAIL_POINTS - 1;
    }
    const i = this.trailCount * 3;
    this.trailBuffer[i] = x;
    this.trailBuffer[i + 1] = y;
    this.trailBuffer[i + 2] = z;
    this.trailCount += 1;
    this.trailAttr.needsUpdate = true;
    this.trailGeo.setDrawRange(0, this.trailCount);
  }

  gates(): { ready: boolean; shot: boolean } {
    return { ready: this.phase === "ready", shot: this.phase === "ready" };
  }

  onBallReady(_event: BallReadyEvent): void {
    if (this.phase === "ready") {
      this.resetBallVisual();
    }
  }

  onImpact(_event: ShotImpactEvent): void {
    this.ctx.audio.hit(0.75);
  }

  private projectScreenNdcToBoard(ndcX: number, ndcY: number): { localX: number; localY: number } {
    this.camera.updateMatrixWorld();
    this.camera.updateProjectionMatrix();
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    const pt = new THREE.Vector3();
    if (this.raycaster.ray.intersectPlane(this.hitPlane, pt)) {
      return { localX: pt.x, localY: pt.y - BOARD_CENTER_Y };
    }
    return { localX: ndcX * CATCH_RADIUS * 1.4, localY: ndcY * CATCH_RADIUS * 1.4 };
  }

  onShot(event: ShotEvent): void {
    if (this.phase !== "ready") return;
    if (this.match.visitComplete || this.match.checkedOut) {
      this.board.clearDartPins();
    }

    const launch = launchFromShot(event);
    // Exact 1:1 physical calibration: use the real picture width for both origin and angled shots.
    // Wherever the real golf ball strikes the physical screen is mapped directly to that exact
    // pixel on the projected 3D dartboard.
    const impact = simulatePhysicalScreenImpact(
      launch.ballSpeedMs,
      launch.launchAngle,
      launch.direction,
      launch.backspinRpm,
      launch.sidespinRpm,
      undefined,
      getScreenWidthM(),
      undefined,
      event.source === "hardware" && !event.landAt ? ballOffsetMeters() : 0,
    );
    const boardPt = this.projectScreenNdcToBoard(impact.ndcX, impact.ndcY);
    const duration = clamp(impact.flightTimeSec * 1.45, VISUAL_FLIGHT_MIN_SEC, VISUAL_FLIGHT_MAX_SEC);
    const arcHeight = clamp(0.08 + 0.14 * Math.sin(launch.launchAngle) + 0.004 * GRAVITY * impact.flightTimeSec, 0.08, 0.38);

    // The party advances before delivery. Keep assistance with the shooter
    // through impact, including edits to the roster while the ball flies.
    this.flightSeat = getParty().shooter;
    this.flightAssisted = playerAssistLevel(this.flightSeat) >= 3;
    const keep = this.flightAssisted ? .72 : 1;
    let localX = boardPt.localX * keep;
    let localY = boardPt.localY * keep;
    if (this.flightAssisted && this.misses[this.flightSeat] >= 2) {
      const r = Math.hypot(localX, localY);
      if (r > BOARD_RADIUS * 0.78) {
        const scale = (BOARD_RADIUS * 0.65) / Math.max(0.001, r);
        localX *= scale;
        localY *= scale;
      }
    }
    this.launchVisualFlight(localX, localY, duration, arcHeight, launch.ballSpeedMs);
  }

  fireDebugShotAt(localX: number, localY: number): void {
    if (this.phase !== "ready") return;
    if (this.match.visitComplete || this.match.checkedOut) {
      this.board.clearDartPins();
    }
    this.aimX = localX;
    this.aimY = localY;
    this.targetAimX = localX;
    this.targetAimY = localY;
    this.board.setAimPoint(localX, localY);

    // Shift-click is an exact placement and does not advance the party.
    this.flightSeat = getParty().active;
    this.flightAssisted = playerAssistLevel(this.flightSeat) >= 3;
    this.launchVisualFlight(localX, localY, 0.22, 0.18, 28);
  }

  private launchVisualFlight(
    targetLocalX: number,
    targetLocalY: number,
    durationSec: number,
    arcHeight: number,
    ballSpeedMs: number,
  ): void {
    this.phase = "flying";
    this.flightElapsed = 0;
    this.flightDuration = durationSec;
    this.flightTargetLocalX = targetLocalX;
    this.flightTargetLocalY = targetLocalY;
    this.flightArcHeight = arcHeight;
    this.ballMesh.visible = true;
    this.ballMesh.position.set(0, TEE_Y, TEE_Z);
    this.trailCount = 0;
    this.trailOpacity = 0.82;
    this.trailMat.opacity = 0.82;
    this.pushTrailPoint(0, TEE_Y, TEE_Z);
    this.ctx.audio.hit(clamp(ballSpeedMs / 40, 0.35, 1.1));
  }

  onCanvasPointer(event: PointerEvent): boolean {
    const target = event.target as HTMLElement | null;
    if (target && target.closest(".dt-hud")) return false;

    const canvas = this.ctx.renderer.domElement;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;

    const ndcX = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);

    const pt = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.hitPlane, pt)) return false;

    const localX = clamp(pt.x, -CATCH_RADIUS * 1.05, CATCH_RADIUS * 1.05);
    const localY = clamp(pt.y - BOARD_CENTER_Y, -CATCH_RADIUS * 1.05, CATCH_RADIUS * 1.05);

    this.targetAimX = localX;
    this.targetAimY = localY;

    if (event.shiftKey) {
      this.fireDebugShotAt(localX, localY);
    } else {
      this.refreshAimChip(localX, localY);
    }
    return true;
  }

  update(dt: number): void {
    const safeDt = Math.min(dt, 0.05);

    this.aimX = damp(this.aimX, this.targetAimX, 18, safeDt);
    this.aimY = damp(this.aimY, this.targetAimY, 18, safeDt);
    this.board.setAimPoint(this.aimX, this.aimY);

    if (this.phase === "flying") {
      this.flightElapsed += safeDt;
      const t = clamp(this.flightElapsed / Math.max(0.05, this.flightDuration), 0, 1);
      const targetWorldY = BOARD_CENTER_Y + this.flightTargetLocalY;
      const curX = this.flightTargetLocalX * t;
      const curY = TEE_Y + (targetWorldY - TEE_Y) * t + Math.sin(t * Math.PI) * this.flightArcHeight;
      const curZ = TEE_Z + (BOARD_Z - TEE_Z) * t;

      this.ballMesh.position.set(curX, curY, curZ);
      this.ballMesh.rotation.x -= safeDt * 18;
      this.pushTrailPoint(curX, curY, curZ);

      if (t >= 1) {
        this.resolveBoardImpact(this.flightTargetLocalX, this.flightTargetLocalY);
      }
    }

    if (this.phase !== "flying" && this.trailOpacity > 0) {
      this.trailOpacity = Math.max(0, this.trailOpacity - safeDt * 1.9);
      this.trailMat.opacity = this.trailOpacity;
      if (this.trailOpacity === 0) this.trailGeo.setDrawRange(0, 0);
    }

    if (this.calloutTimer > 0) {
      this.calloutTimer -= safeDt;
      if (this.calloutTimer <= 0 && this.calloutEl) {
        this.calloutEl.classList.remove("show");
      }
    }

    const shakeOff = this.shake.update(safeDt);
    this.camera.position.copy(this.baseCamPos).add(shakeOff);
    this.camera.lookAt(this.baseCamLook);

    this.board.update(safeDt);
    this.fx.update(safeDt);
  }

  private resolveBoardImpact(localX: number, localY: number): void {
    this.phase = "ready";
    this.ballMesh.visible = false;

    const hit = scoreDartHit(localX, localY, BOARD_RADIUS);
    if (this.flightAssisted && hit.ring === "miss") this.misses[this.flightSeat]++;
    else this.misses[this.flightSeat] = 0;
    const res = applyDartHit(this.match, hit);
    const slotIdx = Math.max(0, this.match.visitDarts.length - 1);

    const clampedX = clamp(localX, -CATCH_RADIUS * 1.15, CATCH_RADIUS * 1.15);
    const clampedY = clamp(localY, -CATCH_RADIUS * 1.15, CATCH_RADIUS * 1.15);
    if (Math.hypot(localX, localY) <= CATCH_RADIUS * 1.25) {
      this.board.placeDartPin(clampedX, clampedY, slotIdx);
    }

    this.board.flashHit(hit);
    const worldImpact = new THREE.Vector3(clampedX, BOARD_CENTER_Y + clampedY, BOARD_Z + 0.05);

    if (res.checkedOut) {
      this.ctx.audio.dartCheckout();
      this.shake.kick(0.32);
      this.fx.burstSparks(worldImpact, 0x34d399, 36);
      this.fx.spawnShockwave(worldImpact, 0xf3cd7a, 1.35, true);
      this.showCallout("CHECKOUT! " + hit.label + " (" + this.match.totalDarts + L(" pilar)", " darts)"), "checkout", 3.6);
    } else if (res.busted) {
      this.ctx.audio.dartBust();
      this.shake.kick(0.18);
      this.showCallout(L("BUST! Återgår till ", "BUST! Back to ") + this.match.remaining, "bust", 2.5);
    } else if (res.is180) {
      this.ctx.audio.dart180();
      this.shake.kick(0.34);
      this.fx.burstSparks(worldImpact, 0xf3cd7a, 42);
      this.fx.spawnShockwave(worldImpact, 0xf3cd7a, 1.5, true);
      this.showCallout(L("180! MAXPOÄNG!", "180! MAXIMUM!"), "gold", 3.4);
    } else {
      this.ctx.audio.dartHit(hit.ring);
      if (hit.ring === "inner-bull" || hit.ring === "triple") {
        this.shake.kick(0.14);
        this.fx.burstSparks(worldImpact, 0xf3cd7a, 18);
        this.fx.spawnShockwave(worldImpact, 0xf3cd7a, 0.72, false);
        this.showCallout(formatCallout(hit), "gold", 2.0);
      } else if (hit.ring === "double" || hit.ring === "outer-bull") {
        this.shake.kick(0.08);
        this.fx.burstSparks(worldImpact, 0x38bdf8, 12);
        this.showCallout(formatCallout(hit), "default", 1.8);
      } else {
        this.showCallout(formatCallout(hit), "default", 1.6);
      }
    }

    kidsResult(hit.ring === "miss" || res.busted ? "miss" : "hit", kidsScreenOf(worldImpact, this.camera, this.ctx.renderer.domElement));
    this.refreshHud();
  }

  render(renderer: THREE.WebGLRenderer): void {
    this.aaa.ensure(renderer);
    kidsTarget(new THREE.Vector3(0, BOARD_CENTER_Y, BOARD_Z), this.camera, undefined, renderer.domElement);
    renderer.render(this.scene, this.camera);
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  dispose(): void {
    this.atmosphere.dispose();
    this.unmountHud();
    this.board.dispose();
    this.trailGeo.dispose();
    this.aaa.dispose();
  }

  // -------------------------------------------------------------------------
  // Luxury Dark-Glass Championship HUD
  // -------------------------------------------------------------------------

  private mountHud(): void {
    if (typeof document === "undefined" || !document.head || !document.body || this.hudRoot) return;

    this.styleEl = document.createElement("style");
    this.styleEl.textContent = HUD_STYLE;
    document.head.appendChild(this.styleEl);

    const root = document.createElement("div");
    root.className = "dt-hud";

    const topLeft = document.createElement("div");
    topLeft.className = "dt-top-left";

    const pillGroup = document.createElement("div");
    pillGroup.className = "dt-pill-group";
    const formats: Array<{ id: DartGameFormat; label: string }> = [
      { id: "501", label: "501" },
      { id: "301", label: "301" },
      { id: "free", label: L("Fri träning", "Free Practice") },
    ];
    for (const f of formats) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "dt-btn";
      btn.textContent = f.label;
      btn.addEventListener("pointerdown", (e) => e.stopPropagation());
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        this.resetMatch(f.id, this.match.doubleOut);
      });
      pillGroup.appendChild(btn);
      this.formatBtns.set(f.id, btn);
    }
    topLeft.appendChild(pillGroup);

    const dblBtn = document.createElement("button");
    dblBtn.type = "button";
    dblBtn.className = "dt-btn-subtle";
    dblBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
    dblBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      this.resetMatch(this.match.format, !this.match.doubleOut);
    });
    topLeft.appendChild(dblBtn);
    this.doubleOutBtn = dblBtn;

    const resetBtn = document.createElement("button");
    resetBtn.type = "button";
    resetBtn.className = "dt-btn-subtle";
    resetBtn.textContent = L("Ny omgång", "New leg");
    this.resetBtnEl = resetBtn;
    resetBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
    resetBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      this.resetMatch(this.match.format, this.match.doubleOut);
    });
    topLeft.appendChild(resetBtn);

    const aimChip = document.createElement("div");
    aimChip.className = "dt-aim-chip";
    aimChip.innerHTML = L("Sikte: ", "Aim: ") + "<b>BULL</b>";
    topLeft.appendChild(aimChip);
    this.aimChipEl = aimChip;

    root.appendChild(topLeft);

    const callout = document.createElement("div");
    callout.className = "dt-callout";
    root.appendChild(callout);
    this.calloutEl = callout;

    const card = document.createElement("div");
    card.className = "dt-board-card";

    const head = document.createElement("div");
    head.className = "dt-card-head";
    const kicker = document.createElement("div");
    kicker.className = "dt-card-kicker";
    const round = document.createElement("div");
    round.className = "dt-card-round";
    head.append(kicker, round);
    this.kickerEl = kicker;
    this.roundEl = round;

    const scoreRow = document.createElement("div");
    scoreRow.className = "dt-score-row";
    const scoreBig = document.createElement("div");
    scoreBig.className = "dt-score-big";
    const scoreSub = document.createElement("div");
    scoreSub.className = "dt-score-sub";
    scoreRow.append(scoreBig, scoreSub);
    this.scoreBigEl = scoreBig;
    this.scoreSubEl = scoreSub;

    const checkout = document.createElement("div");
    checkout.className = "dt-checkout";
    const coLabel = document.createElement("span");
    coLabel.textContent = "CHECKOUT";
    const coRoute = document.createElement("span");
    coRoute.className = "dt-checkout-route";
    checkout.append(coLabel, coRoute);
    this.checkoutEl = checkout;
    this.checkoutRouteEl = coRoute;

    const visitRow = document.createElement("div");
    visitRow.className = "dt-visit-row";
    this.slotEls = [];
    for (let i = 0; i < 3; i++) {
      const slot = document.createElement("div");
      slot.className = "dt-slot";
      slot.textContent = "–";
      visitRow.appendChild(slot);
      this.slotEls.push(slot);
    }
    const visitSum = document.createElement("div");
    visitSum.className = "dt-visit-sum";
    visitSum.textContent = "=0";
    visitRow.appendChild(visitSum);
    this.visitSumEl = visitSum;

    const stats = document.createElement("div");
    stats.className = "dt-stats";
    this.statLabelEls = [];
    this.statValEls = [];
    for (let i = 0; i < 3; i++) {
      const box = document.createElement("div");
      box.className = "dt-stat";
      const lbl = document.createElement("div");
      lbl.className = "dt-stat-label";
      const val = document.createElement("div");
      val.className = "dt-stat-val";
      box.append(lbl, val);
      stats.appendChild(box);
      this.statLabelEls.push(lbl);
      this.statValEls.push(val);
    }

    card.append(head, scoreRow, checkout, visitRow, stats);
    root.appendChild(card);

    const footer = document.createElement("div");
    footer.className = "dt-footer-hint";
    footer.textContent = L("Klicka på tavlan för sikte · Shift+klick: testslag", "Click board to aim · Shift+click: test shot");
    this.footerHintEl = footer;
    root.appendChild(footer);

    document.body.classList.add("dart-active");
    document.body.appendChild(root);
    this.hudRoot = root;
    this.unsubLocale = onLocaleChange(() => this.refreshHud());
  }

  private unmountHud(): void {
    this.unsubLocale?.();
    this.unsubLocale = null;
    if (typeof document !== "undefined") document.body?.classList.remove("dart-active");
    this.hudRoot?.remove();
    this.hudRoot = null;
    this.styleEl?.remove();
    this.styleEl = null;
    this.formatBtns.clear();
  }

  private showCallout(text: string, variant: "default" | "gold" | "bust" | "checkout", duration = 1.8): void {
    if (!this.calloutEl) return;
    this.calloutEl.textContent = text;
    this.calloutEl.className = "dt-callout show" + (variant === "default" ? "" : " " + variant);
    this.calloutTimer = duration;
  }

  private refreshAimChip(localX: number, localY: number): void {
    if (!this.aimChipEl) return;
    const preview = scoreDartHit(localX, localY, BOARD_RADIUS);
    this.aimChipEl.innerHTML = L("Sikte: ", "Aim: ") + "<b>" + preview.label + "</b>";
  }

  private refreshHud(): void {
    if (!this.hudRoot) return;
    const m = this.match;

    for (const [id, btn] of this.formatBtns.entries()) {
      btn.classList.toggle("active", m.format === id);
      if (id === "free") btn.textContent = L("Fri träning", "Free Practice");
    }
    if (this.resetBtnEl) {
      this.resetBtnEl.textContent = L("Ny omgång", "New leg");
    }
    if (this.footerHintEl) {
      this.footerHintEl.textContent = L(
        "Klicka på tavlan för sikte · Shift+klick: testslag",
        "Click board to aim · Shift+click: test shot",
      );
    }

    if (this.doubleOutBtn) {
      this.doubleOutBtn.style.display = m.format === "free" ? "none" : "";
      this.doubleOutBtn.textContent = m.doubleOut
        ? L("Dubbel ut", "Double Out")
        : L("Rak utgång", "Straight Out");
      this.doubleOutBtn.classList.toggle("on", m.doubleOut);
    }

    if (this.kickerEl) {
      this.kickerEl.textContent =
        m.format === "free"
          ? L("FRI TRÄNING", "FREE PRACTICE")
          : m.format + " · " + (m.doubleOut ? L("DUBBEL UT", "DOUBLE OUT") : L("RAK UTGÅNG", "STRAIGHT OUT"));
    }
    if (this.roundEl) {
      this.roundEl.textContent = L("Runda ", "Round ") + m.visitNumber;
    }

    if (this.scoreBigEl) {
      this.scoreBigEl.textContent = String(m.format === "free" ? m.totalPoints : m.remaining);
    }
    if (this.scoreSubEl) {
      if (m.checkedOut) {
        this.scoreSubEl.textContent = "CHECKOUT · " + m.totalDarts + L(" pilar", " darts");
      } else if (m.format === "free") {
        this.scoreSubEl.textContent = L("Totalpoäng", "Total score");
      } else {
        this.scoreSubEl.textContent = L("Kvar", "Remaining");
      }
    }

    if (this.checkoutEl && this.checkoutRouteEl) {
      const dartsLeft = m.visitComplete ? 3 : Math.max(1, 3 - m.visitDarts.length);
      const route =
        m.format === "free" || m.checkedOut
          ? null
          : getCheckoutSuggestion(m.remaining, dartsLeft, m.doubleOut);
      if (route && route.length > 0) {
        this.checkoutEl.classList.add("show");
        this.checkoutRouteEl.textContent = route.join(" · ");
      } else {
        this.checkoutEl.classList.remove("show");
      }
    }

    for (let i = 0; i < 3; i++) {
      const slot = this.slotEls[i];
      if (!slot) continue;
      const d = m.visitDarts[i];
      if (!d) {
        const isNext = !m.visitComplete && !m.checkedOut && i === m.visitDarts.length;
        slot.className = isNext ? "dt-slot next" : "dt-slot";
        slot.textContent = isNext ? L("Pil ", "Dart ") + (i + 1) : "–";
      } else {
        let cls = "dt-slot filled";
        if (d.ring === "triple") cls = "dt-slot triple";
        else if (d.ring === "double") cls = "dt-slot double";
        else if (d.ring === "inner-bull" || d.ring === "outer-bull") cls = "dt-slot bull";
        else if (d.ring === "miss") cls = "dt-slot miss";
        slot.className = cls;
        slot.textContent = d.label;
      }
    }

    if (this.visitSumEl) {
      this.visitSumEl.textContent = m.busted ? "BUST" : "=" + m.visitScore;
    }

    const avg = getThreeDartAverage(m);
    if (m.format === "free") {
      const dispPct = m.totalDarts > 0 ? Math.round(getMeanDispersionRatio(m) * 100) + "%" : "–";
      this.setStat(0, L("Snitt / 3", "Avg / 3"), avg.toFixed(1));
      this.setStat(1, "Bull / Tri", m.bullCount + " / " + m.tripleCount);
      this.setStat(2, L("Spridning", "Spread"), dispPct);
    } else {
      this.setStat(0, L("Snitt / 3", "Avg / 3"), avg.toFixed(1));
      this.setStat(1, L("Bästa", "Best"), String(m.bestVisit));
      this.setStat(2, L("Pilar", "Darts"), String(m.totalDarts));
    }

    this.refreshAimChip(this.aimX, this.aimY);
  }

  private setStat(index: number, label: string, value: string): void {
    if (this.statLabelEls[index]) this.statLabelEls[index].textContent = label;
    if (this.statValEls[index]) this.statValEls[index].textContent = value;
  }

  // Unreal HQ Integration (HqSource)
  hqKey(): string | null {
    // Dart keeps its original Three.js scene (the big, clear, opaque dartboard) inside the Unreal HQ window: returning null means HQ does not draw over it. The Unreal
    // HqMiniGames version replaced it with a different scene Johan did not want.
    return null;
  }

  hqHole(): ArrayBuffer {
    return buildMiniGameHqHole("dart", this.hqKey()!, { tee: [0, 0, TEE_Z], pin: [0, BOARD_CENTER_Y, BOARD_Z] });
  }

  hqFrame(): HqFrame {
    const bp = this.ballMesh.position;
    const cp = this.camera.position;
    const lp = this.baseCamLook;
    return {
      t: performance.now() * 0.001,
      ball: [bp.x, bp.y, bp.z],
      ballR: 0.045,
      flying: this.ballMesh.position.z < TEE_Z - 0.2,
      cam: [cp.x, cp.y, cp.z],
      look: [lp.x, lp.y, lp.z],
      fov: this.camera.fov,
      wind: [0, 0],
      title: "Dart",
      info: "",
      toPin: 11,
      shot: "",
      callout: "",
      over: false,
      course: "dart",
    };
  }
}
