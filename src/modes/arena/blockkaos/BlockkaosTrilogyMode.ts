// ============================================================================
// Blockkaos Trilogy Mode — Story (15 stages), Bomb (20 levels), Range (5 modes)
// Implements BOTH GameMode (Three.js InstancedMesh Web fallback) AND HqSource
// (Unreal HQ Open-Source Instanced PBR Voxel Engine via BKVX binary packets).
// ============================================================================

import * as THREE from "three";
import type { GameAudio } from "../../../core/audio";
import type { BallReadyEvent, ShotEvent, ShotImpactEvent } from "../../../core/events";
import { clamp } from "../../../core/events";
import { getBallOffsetCm } from "../../../core/ballOffset";
import { isKidsMode, onPlayerProfileChange, setPlayerProfile } from "../../../core/playerProfile";
import { L, getLocale } from "../../../i18n/index";
import {
  createGolfBall,
  createGolfTee,
  createReadyRing,
  disposeObject3D,
} from "../../shared/golfBallMesh";
import type { HqFrame, HqSource } from "../../fantasy/course/hq/hqHole";
import type { GameMode, ModeContext, ModeId, ShotStatsView } from "../../types";
import {
  VOXEL_FLAG_DESTRUCTIBLE,
  VOXEL_FLAG_TNT,
  VOXEL_PALETTE, VoxelMat,
  type TrilogyModeId,
  type VoxelExplosionEvent,
  type VoxelMob,
  type VoxelSceneSpec,
} from "./palette";
import { encodeVoxelPacket } from "./voxelPacket";
import { buildThreeChunkMeshes } from "./voxelChunkMesher";
import { STORY_STAGES, buildStoryStage } from "./storyStages";
import { BOMB_LEVELS, buildBombLevel } from "./bombLevels";
import { applyBombTargetScale, assistKidsBombBall, bombTargetScale } from "./bombTargetScale";
import { RANGE_MODES, buildRangeMode } from "./rangeModes";
import { spotUnderClick, solveClickLaunch, type ClickLaunch, type ClickTrace } from "../../shared/clickAim";

type Phase = "ready" | "flight" | "charging" | "detonating" | "stageClear";

type DebrisParticle = {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  vrx: number;
  vry: number;
  size: number;
  life: number;
  maxLife: number;
  color: number;
};

type QueuedTnt = {
  voxelIdx: number;
  delay: number;
};

const MAX_DEBRIS = 420;
const DUMMY = new THREE.Object3D();

export class BlockkaosTrilogyMode implements GameMode, HqSource {
  readonly id: ModeId;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.2, 650);

  trilogyMode: TrilogyModeId;
  stageIndex = 0;
  spec!: VoxelSceneSpec;
  phase: Phase = "ready";

  // Gameplay counters
  shotsTaken = 0;
  score = 0;
  combo = 0;
  destroyedCount = 0;
  totalDestructible = 1;
  mobsBlasted = 0;
  zombieWave = 1;
  missStreak = 0;
  starsEarned = 0;
  lastCarryM = 0;
  lastTotalM = 0;
  lastBallSpeedMs = 0;
  lastLaunchDeg = 0;
  lastPeakM = 0;
  lastShotSummary = "";
  calloutText = "";
  calloutTimer = 0;

  // Ball & aim state
  private ballState = { x: 0, y: 0.25, z: 0, vx: 0, vy: 0, vz: 0, flying: false };
  private aimYaw = 0;
  private flightTime = 0;
  private chargeTimer = 0;
  private chargePos: [number, number, number] = [0, 0.5, -76];
  private detonationTimer = 0;
  private epicCamBlend = 0;
  private epicCamActive = false;
  private shakeTime = 0;
  private shakeMag = 0;
  private lastShotHitSomething = false;
  /** Seconds left before a cleared Story/Bomb stage advances by itself; < 0 = no advance pending. */
  private autoAdvanceTimer = -1;

  // Queued TNT chain reactions
  private tntQueue: QueuedTnt[] = [];
  private tntQueuedSet = new Set<number>();

  // HQ delta queues (flushed each hqFrame())
  private rebuildSerial = 1;
  private hqRemovedQueue: number[] = [];
  private hqExplosionQueue: VoxelExplosionEvent[] = [];
  private hqMobSyncAccum = 0;

  // Three.js Web fallback objects
  private readonly worldGroup = new THREE.Group();
  private readonly mobGroup = new THREE.Group();
  private readonly fxGroup = new THREE.Group();
  private skyDome: THREE.Mesh | null = null;
  private sunLight: THREE.DirectionalLight | null = null;
  private voxelTex: THREE.CanvasTexture | null = null;
  private instancedByMat = new Map<number, { mesh: THREE.InstancedMesh; voxelToInst: Map<number, number> }>();
  private mobBodyMesh: THREE.InstancedMesh | null = null;
  private mobHeadMesh: THREE.InstancedMesh | null = null;
  private debrisMesh: THREE.InstancedMesh | null = null;
  private debris: DebrisParticle[] = [];
  private chargeRing: THREE.Mesh | null = null;
  private ballMesh: THREE.Object3D;
  private teeMesh: THREE.Object3D;
  private readyRing: THREE.Object3D;

  // Compact HUD bar
  private unsubscribeProfile: (() => void) | null = null;
  private hudEl: HTMLDivElement | null = null;
  private hudDirty = true;

  // Camera tracking
  private camPos = new THREE.Vector3(0, 5.2, 11.5);
  private camLook = new THREE.Vector3(0, 5.5, -60);
  private elapsed = 0;

  private readonly audio: GameAudio;
  private readonly ctx: ModeContext;

  constructor(audio: GameAudio, ctx: ModeContext, initialMode: TrilogyModeId = "story", modeId?: ModeId) {
    this.audio = audio;
    this.ctx = ctx;
    this.trilogyMode = initialMode;
    this.id = modeId ?? (("blockkaos-" + initialMode) as ModeId);

    // Bright golden midday sun + cool sky fill + crisp directional shadows for Web fallback
    this.camera.far = 900;
    this.camera.updateProjectionMatrix();
    this.scene.background = new THREE.Color(0x52b4ff);
    this.scene.fog = new THREE.Fog(0xaadcf8, 155, 520);

    const rdr = this.ctx.renderer as { shadowMap?: { enabled: boolean; type: THREE.ShadowMapType } } | undefined;
    if (rdr?.shadowMap) {
      rdr.shadowMap.enabled = true;
      rdr.shadowMap.type = THREE.PCFSoftShadowMap;
      (rdr.shadowMap as { autoUpdate?: boolean; needsUpdate?: boolean }).autoUpdate = false;
    }

    const hemi = new THREE.HemisphereLight(0x7cc8ff, 0x568c4a, 1.32);
    this.scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xffe6ad, 2.55);
    sun.position.set(-82, 62, 74);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 260;
    sun.shadow.camera.left = -72;
    sun.shadow.camera.right = 72;
    sun.shadow.camera.top = 72;
    sun.shadow.camera.bottom = -72;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.04;
    const glShadow = this.ctx.renderer as THREE.WebGLRenderer | undefined;
    if (glShadow && glShadow.shadowMap) {
      glShadow.shadowMap.enabled = true;
      glShadow.shadowMap.type = THREE.PCFSoftShadowMap;
    }
    sun.target.position.set(0, 6, -56);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 15;
    sun.shadow.camera.far = 260;
    sun.shadow.camera.left = -78;
    sun.shadow.camera.right = 78;
    sun.shadow.camera.top = 68;
    sun.shadow.camera.bottom = -58;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.06;
    this.sunLight = sun;
    this.scene.add(sun);
    this.scene.add(sun.target);
    const fill = new THREE.DirectionalLight(0x88ccff, 0.48);
    fill.position.set(72, 48, 56);
    this.scene.add(fill);
    const bounce = new THREE.DirectionalLight(0x9be068, 0.16);
    bounce.position.set(0, -45, 25);
    this.scene.add(bounce);
    const glRdr = this.ctx.renderer as { toneMappingExposure?: number } | undefined;
    if (glRdr && typeof glRdr.toneMappingExposure === "number") glRdr.toneMappingExposure = 1.00;

    this.scene.add(this.worldGroup, this.mobGroup, this.fxGroup);

    this.ballMesh = createGolfBall();
    this.teeMesh = createGolfTee();
    this.readyRing = createReadyRing();
    this.scene.add(this.ballMesh, this.teeMesh, this.readyRing);

    // Pooled debris InstancedMesh for Web fallback
    const dGeo = new THREE.BoxGeometry(1, 1, 1);
    const dMat = new THREE.MeshStandardMaterial({ roughness: 0.65, metalness: 0.08 });
    this.debrisMesh = new THREE.InstancedMesh(dGeo, dMat, MAX_DEBRIS);
    this.debrisMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.debrisMesh.count = 0;
    this.fxGroup.add(this.debrisMesh);

    const ringGeo = new THREE.RingGeometry(0.8, 1.6, 36);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xffd028, side: THREE.DoubleSide, transparent: true, opacity: 0.85 });
    this.chargeRing = new THREE.Mesh(ringGeo, ringMat);
    this.chargeRing.visible = false;
    this.fxGroup.add(this.chargeRing);

    this.loadStage(0);
  }

  // --------------------------------------------------------------------------
  // Public API (for menu, HUD, and automated tests)
  // --------------------------------------------------------------------------

  setTrilogyMode(next: TrilogyModeId, stageIdx = 0): void {
    this.trilogyMode = next;
    this.loadStage(stageIdx);
  }

  loadStage(index: number): void {
    if (this.trilogyMode === "story") {
      this.spec = buildStoryStage(index);
    } else if (this.trilogyMode === "bomb") {
      this.spec = applyBombTargetScale(buildBombLevel(index), bombTargetScale());
    } else {
      this.spec = buildRangeMode(index);
    }
    this.stageIndex = this.spec.stageIndex;
    this.autoAdvanceTimer = -1; // any (manual) level load cancels a pending auto-advance
    this.rebuildSerial++;
    this.phase = "ready";
    this.shotsTaken = 0;
    this.combo = 0;
    this.destroyedCount = 0;
    this.mobsBlasted = 0;
    this.zombieWave = 1;
    this.missStreak = 0;
    this.starsEarned = 0;
    this.epicCamActive = false;
    this.epicCamBlend = 0;
    this.tntQueue = [];
    this.tntQueuedSet.clear();
    this.hqRemovedQueue = [];
    this.hqExplosionQueue = [];
    this.debris = [];
    if (this.debrisMesh) this.debrisMesh.count = 0;
    if (this.chargeRing) this.chargeRing.visible = false;

    this.totalDestructible = Math.max(
      1,
      this.spec.voxels.reduce((acc, v) => acc + ((v.flags & VOXEL_FLAG_DESTRUCTIBLE) ? 1 : 0), 0),
    );

    // Apply vivid gradient sky & atmospheric depth fog for this stage (zero terrestrial fog in Space, rich blue depth in Sky Islands)
    const isSpaceStage = this.spec.stageId === "bomb-18-500-tnt-globe";
    const isSkyStage = this.spec.stageId === "bomb-09-sky-islands";
    this.scene.background = new THREE.Color(this.spec.skyTopHex).lerp(new THREE.Color(this.spec.skyHorizonHex), isSpaceStage ? 0.15 : 0.35);
    this.scene.fog = isSpaceStage
      ? new THREE.Fog(0x030619, 420, 1150)
      : isSkyStage
        ? new THREE.Fog(0x2878c8, 195, 620)
        : new THREE.Fog(this.spec.fogHex, this.spec.stageId === "bomb-01-cabin" ? 105 : this.spec.worldBuilt ? 185 : 165, this.spec.stageId === "bomb-01-cabin" ? 360 : this.spec.worldBuilt ? 560 : 480);
    this.updateSkyDome(this.spec.skyTopHex, this.spec.skyHorizonHex);

    this.rebuildWebMeshes();
    const sm = (this.ctx.renderer as { shadowMap?: { needsUpdate?: boolean } } | undefined)?.shadowMap;
    if (sm) sm.needsUpdate = true;
    this.resetBallToTee();
    this.aimAtTarget();
    this.ctx.setHint(L(this.spec.objectiveSv, this.spec.objectiveEn));
    this.hudDirty = true;
    this.renderHud();
  }

  rebuild(): void {
    this.loadStage(this.stageIndex);
  }

  nextStage(): void {
    this.loadStage(this.stageIndex + 1);
  }

  prevStage(): void {
    this.loadStage(this.stageIndex - 1);
  }

  get destructionPct(): number {
    if (this.spec.mechanic === "mobs-blast-500") {
      return Math.min(100, Math.round((this.mobsBlasted / Math.max(1, this.spec.mobs.length)) * 100));
    }
    return Math.min(100, Math.round((this.destroyedCount / Math.max(1, this.totalDestructible)) * 100));
  }

  aimAtWorldPoint(x: number, z: number): void {
    const dx = x - this.spec.teePos[0];
    const dz = z - this.spec.teePos[2];
    this.aimYaw = Math.atan2(dx, -dz);
  }

  private aimAtTarget(): void {
    this.aimAtWorldPoint(this.spec.targetPos[0], this.spec.targetPos[2]);
  }

  // --------------------------------------------------------------------------
  // GameMode lifecycle
  // --------------------------------------------------------------------------

  start(): void {
    this.unsubscribeProfile?.();
    this.unsubscribeProfile = onPlayerProfileChange(() => {
      // BARN/VUXEN switched: rebuild the Bomb level at the new target size.
      if (this.trilogyMode === "bomb") this.loadStage(this.stageIndex);
      else this.hudDirty = true;
    });
    this.mountHud();
    this.loadStage(this.stageIndex);
    this.ctx.showStats(null);
  }

  stop(): void {
    this.unsubscribeProfile?.();
    this.unsubscribeProfile = null;
    this.autoAdvanceTimer = -1;
    this.unmountHud();
    this.ctx.showStats(null);
  }


  // ---- Shift + click: the ball goes to the clicked spot (shared clickAim) ----
  clickTarget(event: PointerEvent): { x: number; y: number; z: number } | null {
    if (this.phase !== "ready") return null;
    const spot = spotUnderClick(event, this.camera, {
      surfaces: [this.worldGroup, this.mobGroup],
      ground: 0,
      ball: { x: this.spec.teePos[0], z: this.spec.teePos[2] },
      reach: 290,
    });
    return { x: spot.x, y: spot.y, z: spot.z };
  }

  /** Runs this mode's own flight step (same integration, bounces and block hits as stepFlight) without touching the game. */
  private simulateClick(v: ClickLaunch, target: { x: number; y: number; z: number }): ClickTrace {
    const b = { x: this.spec.teePos[0], y: this.spec.teePos[1] + 0.1, z: this.spec.teePos[2], vx: v.vx, vy: v.vy, vz: v.vz };
    const ballR = this.spec.mechanic === "wrecking-ball" ? 2.1 : 1.05;
    const wreck = this.spec.mechanic === "wrecking-ball";
    const dt = 1 / 60;
    const subDt = dt / 3;
    const drag = Math.exp(-0.14 * subDt);
    let flightTime = 0;
    let impact: { x: number; y: number; z: number } | null = null;
    let closest = { x: b.x, y: b.y, z: b.z };
    let closestDist = Infinity;
    const broken = new Set<number>();
    // the same voxel test as before, but only the voxels in the 4 m cell around the ball are looked at
    const CELL = 4;
    const grid = new Map<number, number[]>();
    const key = (cx: number, cz: number) => (cx + 4096) * 8192 + (cz + 4096);
    for (let i = 0; i < this.spec.voxels.length; i++) {
      const vx = this.spec.voxels[i];
      if (!vx.alive || !(vx.flags & VOXEL_FLAG_DESTRUCTIBLE)) continue;
      const ex = vx.sx * 0.5 + ballR, ez = vx.sz * 0.5 + ballR;
      for (let cx = Math.floor((vx.x - ex) / CELL); cx <= Math.floor((vx.x + ex) / CELL); cx++)
        for (let cz = Math.floor((vx.z - ez) / CELL); cz <= Math.floor((vx.z + ez) / CELL); cz++) {
          const k = key(cx, cz);
          let list = grid.get(k);
          if (!list) grid.set(k, (list = []));
          list.push(i);
        }
    }
    for (let frame = 0; frame < 60 * 10; frame++) {
      flightTime += dt;
      for (let s = 0; s < 3; s++) {
        b.vy -= 9.81 * subDt;
        b.vx *= drag;
        b.vz *= drag;
        b.x += b.vx * subDt;
        b.y += b.vy * subDt;
        b.z += b.vz * subDt;
        const near = grid.get(key(Math.floor(b.x / CELL), Math.floor(b.z / CELL)));
        for (let q = 0; near && q < near.length; q++) {
          const i = near[q]!;
          const vx = this.spec.voxels[i];
          if (broken.has(i)) continue;
          if (Math.abs(b.x - vx.x) <= vx.sx * 0.5 + ballR && Math.abs(b.y - vx.y) <= vx.sy * 0.5 + ballR && Math.abs(b.z - vx.z) <= vx.sz * 0.5 + ballR) {
            if (!impact) impact = { x: b.x, y: b.y, z: b.z };
            broken.add(i);
            if (wreck) {
              b.vx *= 0.94;
              b.vz *= 0.94;
              b.vy *= 0.95;
            } else if (this.spec.mechanic !== "range-aerial") {
              b.vx *= 0.55;
              b.vz *= 0.55;
              b.vy = Math.max(2, Math.abs(b.vy) * 0.4);
            }
            break;
          }
        }
        if (!impact && b.y <= 0.22 && b.vy <= 0) impact = { x: b.x, y: b.y, z: b.z };
        if (b.y <= 0.22 && b.vy <= 0) {
          b.y = 0.22;
          b.vy = -b.vy * 0.42;
          b.vx *= 0.72;
          b.vz *= 0.72;
        }
        if (!impact) {
          const d = Math.hypot(b.x - target.x, b.y - target.y, b.z - target.z);
          if (d < closestDist) {
            closestDist = d;
            closest = { x: b.x, y: b.y, z: b.z };
          }
        }
      }
      const horiz = Math.hypot(b.vx, b.vz);
      if ((horiz < 1.2 && b.y <= 0.45 && flightTime > 0.5) || Math.abs(b.x) > 150 || b.z < -310 || b.z > 40 || flightTime > 9.5) break;
      if (impact && flightTime > 0.2 && horiz < 1.2) break;
    }
    if (!impact) impact = { x: b.x, y: b.y, z: b.z };
    return { impact, closest, closestDist };
  }

  private clickFlight = false;
  private clickAccum = 0;

  /** Click shots advance in fixed 1/60 s steps (the step the solver predicts with), whatever the frame rate. */
  private stepClickFlight(dt: number): void {
    this.clickAccum += dt;
    while (this.clickAccum >= 1 / 60 && this.phase === "flight") {
      this.clickAccum -= 1 / 60;
      this.stepFlight(1 / 60);
    }
  }

  private clickVelocity(target: { x: number; y: number; z: number }): ClickLaunch {
    const from = { x: this.spec.teePos[0], y: this.spec.teePos[1] + 0.1, z: this.spec.teePos[2] };
    const through = target.y > 1.6;
    const r = solveClickLaunch(from, target, (v, t) => this.simulateClick(v, t), { through, minSpeed: 3, maxSpeed: 80, maxLoft: 1.2 });
    return r.launch;
  }

  onBallReady(_event: BallReadyEvent): void {
    if (this.phase === "stageClear") {
      this.advanceFromClear();
    } else if (this.phase !== "ready" && this.phase !== "charging" && this.phase !== "detonating") {
      this.resetBallToTee();
    }
  }

  onKeyDown(key: string): void {
    if (key === "ArrowLeft" || key === "a" || key === "A") this.aimYaw -= 0.06;
    else if (key === "ArrowRight" || key === "d" || key === "D") this.aimYaw += 0.06;
    else if (key === "r" || key === "R") this.rebuild();
    else if (key === "n" || key === "N" || key === "Enter") {
      if (this.phase === "stageClear") this.advanceFromClear();
    } else if (key === "1" || key === "2" || key === "3" || key === "4" || key === "5") {
      if (this.trilogyMode === "range") {
        this.loadStage(Number(key) - 1);
      }
    }
  }

  onShot(event: ShotEvent): void {
    if (this.phase === "stageClear") {
      // The shot only skips ahead; it is not played on the next level.
      this.advanceFromClear();
      return;
    }
    if (this.phase !== "ready") return;

    this.shotsTaken++;
    this.lastShotHitSomething = false;
    this.flightTime = 0;

    // Launch golf ball physics (calibrated for 50-250 m simulator swings)
    const speedScale = this.spec.mechanic === "wrecking-ball" ? 1.22 : 1.0;
    const spd = clamp((event.speed ?? 0.65) * 68 * speedScale, 18, 78);

    // Apply aimYaw (plus forgiving Kids-mode nudge on 2+ miss streak!)
    let yaw = this.aimYaw + (event.direction ?? 0) * 0.45;
    if (isKidsMode() && this.missStreak >= 2) {
      const targetYaw = Math.atan2(this.spec.targetPos[0] - this.spec.teePos[0], -(this.spec.targetPos[2] - this.spec.teePos[2]));
      yaw = yaw * 0.25 + targetYaw * 0.75;
    }

    const loftRad = clamp((event.loft ?? 0.24) * 1.15 + 0.12, 0.14, 0.72);
    const horiz = spd * Math.cos(loftRad);
    const vy = Math.max(6.5, spd * Math.sin(loftRad));

    this.ballState = { x: 0, y: 0.25, z: 0, vx: 0, vy: 0, vz: 0, flying: false };
    this.ballState.x = this.spec.teePos[0];
    this.ballState.y = this.spec.teePos[1] + 0.1;
    this.ballState.z = this.spec.teePos[2];
    this.ballState.vx = Math.sin(yaw) * horiz;
    this.ballState.vy = vy;
    this.ballState.vz = -Math.cos(yaw) * horiz;
    this.clickFlight = Boolean(event.landAt);
    this.clickAccum = 0;
    if (event.landAt) {
      const cv = this.clickVelocity(event.landAt);
      this.ballState.vx = cv.vx;
      this.ballState.vy = cv.vy;
      this.ballState.vz = cv.vz;
    }
    this.ballState.flying = true;

    this.lastBallSpeedMs = spd;
    this.lastLaunchDeg = (loftRad * 180) / Math.PI;
    this.lastPeakM = 0;
    this.lastCarryM = 0;
    this.lastTotalM = 0;

    this.phase = "flight";
    this.readyRing.visible = false;
    this.audio.hit?.(clamp(event.speed ?? 0.7, 0.2, 1));
    this.audio.whoosh?.();
    this.hudDirty = true;
  }

  resize(width: number, height: number): void {
    this.camera.aspect = Math.max(0.5, width / Math.max(1, height));
    this.camera.updateProjectionMatrix();
  }

  render(renderer: THREE.WebGLRenderer): void {
    renderer.render(this.scene, this.camera);
  }

  onImpact(_event: ShotImpactEvent): void {
    this.audio.hit?.(0.8);
  }

  restart(): void {
    this.rebuild();
  }

  dispose(): void {
    this.stop();
    disposeObject3D(this.worldGroup);
    disposeObject3D(this.mobGroup);
    disposeObject3D(this.fxGroup);
  }

  gates(): { ready: boolean; shot: boolean } {
    return { ready: this.phase !== 'flight', shot: this.phase === 'ready' || this.phase === 'stageClear' };
  }

  // --------------------------------------------------------------------------
  // Frame Update Loop
  // --------------------------------------------------------------------------

  update(dtRaw: number): void {
    const dt = Math.min(dtRaw, 0.05);
    this.elapsed += dt;

    if (this.calloutTimer > 0) {
      this.calloutTimer = Math.max(0, this.calloutTimer - dt);
      if (this.calloutTimer === 0) this.calloutText = "";
    }
    if (this.shakeTime > 0) this.shakeTime = Math.max(0, this.shakeTime - dt);

    // 1. Update ball flight & collisions
    if (this.phase === "flight") {
      if (this.clickFlight) this.stepClickFlight(dt);
      else this.stepFlight(dt);
    } else if (this.phase === "charging") {
      this.stepCharging(dt);
    } else if (this.phase === "detonating") {
      this.stepDetonating(dt);
    }

    // 2. Process queued TNT chain-reaction waves
    this.stepTntQueue(dt);

    // 3. Update roaming / blasted voxel mobs
    this.stepMobs(dt);

    // 4. Update Web fallback debris particles
    this.stepDebris(dt);

    // 4b. Cleared Story/Bomb stage: advance by itself once the celebration has been shown.
    if (this.phase === "stageClear" && this.autoAdvanceTimer >= 0) {
      this.autoAdvanceTimer -= dt;
      if (this.autoAdvanceTimer <= 0) this.advanceFromClear();
    }

    // 5. Update camera (including dramatic zoom-out for 500-TNT Globe & 500-Mobs Blast!)
    this.updateCamera(dt);

    // 6. Sync Three.js ball visuals
    this.ballMesh.position.set(this.ballState.x, Math.max(0.18, this.ballState.y), this.ballState.z);

    if (this.hudDirty) {
      this.hudDirty = false;
      this.renderHud();
    }
  }

  private stepFlight(dt: number): void {
    this.flightTime += dt;
    const subSteps = 3;
    const subDt = dt / subSteps;

    for (let s = 0; s < subSteps; s++) {
      this.ballState.vy -= 9.81 * subDt;
      const drag = Math.exp(-0.14 * subDt);
      this.ballState.vx *= drag;
      this.ballState.vz *= drag;
      if (this.spec.mode === "bomb" && isKidsMode() && !this.lastShotHitSomething) assistKidsBombBall(this.spec, this.ballState, this.flightTime, subDt);
      this.ballState.x += this.ballState.vx * subDt;
      this.ballState.y += this.ballState.vy * subDt;
      this.ballState.z += this.ballState.vz * subDt;
      if (this.ballState.y > this.lastPeakM) this.lastPeakM = this.ballState.y;

      // Check voxel collisions
      this.checkVoxelImpacts();

      // Check mob collisions
      this.checkMobImpacts();

      // Ground bounce / landing
      if (this.ballState.y <= 0.22 && this.ballState.vy <= 0) {
        if (this.lastCarryM === 0) {
          this.lastCarryM = Math.hypot(this.ballState.x - this.spec.teePos[0], this.ballState.z - this.spec.teePos[2]);
        }
        // Signature Level 17: 500 Mobs Blast Arena — ball lands, stops, charges up & EXPLODES!
        if (this.spec.mechanic === "mobs-blast-500" && this.flightTime > 0.35) {
          const distArena = Math.hypot(this.ballState.x - this.spec.targetPos[0], this.ballState.z - this.spec.targetPos[2]);
          if (distArena < 44 * (this.spec.mechanic === "mobs-blast-500" && isKidsMode() ? 1.25 : 1)) {
            this.beginMobsCharge(this.ballState.x, 0.4, this.ballState.z);
            return;
          }
        }
        this.ballState.y = 0.22;
        this.ballState.vy = -this.ballState.vy * 0.42;
        this.ballState.vx *= 0.72;
        this.ballState.vz *= 0.72;
      }
    }

    const horizSpd = Math.hypot(this.ballState.vx, this.ballState.vz);
    const outOfBounds = Math.abs(this.ballState.x) > 150 || this.ballState.z < -310 || this.ballState.z > 40;
    if ((horizSpd < 1.2 && this.ballState.y <= 0.45 && this.flightTime > 0.5) || outOfBounds || this.flightTime > 9.5) {
      this.finishShot();
    }
  }

  private checkVoxelImpacts(): void {
    const bx = this.ballState.x;
    const by = this.ballState.y;
    const bz = this.ballState.z;
    const ballR = this.spec.mechanic === "wrecking-ball" ? 2.1 : 1.05;

    for (let i = 0; i < this.spec.voxels.length; i++) {
      const v = this.spec.voxels[i];
      if (!v.alive || !(v.flags & VOXEL_FLAG_DESTRUCTIBLE)) continue;
      // L01 barrel is drawn at 65 %: keep its hit volume at least the old size (kids: at least the old radius).
      const tntPad = this.spec.stageId === "bomb-01-cabin" && (v.tag === "lodge-tnt" || v.tag === "lodge-tnt-pad") ? (isKidsMode() ? 1.35 : 0.9) : 0;
      if (
        Math.abs(bx - v.x) <= v.sx * 0.5 + ballR + tntPad &&
        Math.abs(by - v.y) <= v.sy * 0.5 + ballR + tntPad &&
        Math.abs(bz - v.z) <= v.sz * 0.5 + ballR + tntPad
      ) {
        this.lastShotHitSomething = true;
        if (this.spec.mechanic === "tnt-globe-500") {
          this.triggerTntGlobeApocalypse(v.x, v.y, v.z);
          return;
        }
        if (this.spec.mode === "bomb" && this.spec.mechanic === "mobs-blast-500" && v.tag?.startsWith("kids-")) {
          this.beginMobsCharge(this.spec.targetPos[0], 0.4, this.spec.targetPos[2]);
          return;
        }
        if (this.spec.mechanic === "wrecking-ball") {
          // Wrecking-ball rips straight through layers keeping 94% momentum!
          this.detonateAt(v.x, v.y, v.z, (isKidsMode() ? 9.5 : 8.2) * (this.spec.targetScale ?? 1), 24, "wreck");
          this.ballState.vx *= 0.94;
          this.ballState.vz *= 0.94;
          this.ballState.vy *= 0.95;
          return;
        }
        // Standard impact or TNT hit
        const isTnt = (v.flags & VOXEL_FLAG_TNT) !== 0;
        const kidsBoost = isKidsMode() ? (this.missStreak >= 1 ? 3.1 : 2.75) : 1.0;
        const adultBombScale = !isKidsMode() && this.spec.mode === "bomb" ? 2.15 : 1.0;
        const radius = (isTnt ? 8.6 : this.spec.mechanic === "range-aerial" ? 4.4 : 5.2) * kidsBoost * adultBombScale * (this.spec.targetScale ?? 1);
        this.detonateAt(v.x, v.y, v.z, radius, isTnt ? 28 : 16, isTnt ? "tnt" : this.spec.mechanic === "range-aerial" ? "shatter" : "bomb");
        if (this.spec.mechanic === "range-aerial") {
          this.combo++;
          this.score += 150 * this.combo;
          this.showCallout(this.combo > 1 ? L("KOMBO " + this.combo + "×!", "COMBO " + this.combo + "×!") : L("KROSSAD!", "SHATTERED!"), 1.6);
        } else {
          // Deflect ball slightly on non-wrecking hits
          this.ballState.vx *= 0.55;
          this.ballState.vz *= 0.55;
          this.ballState.vy = Math.max(2, Math.abs(this.ballState.vy) * 0.4);
        }
        return;
      }
    }
  }

  private checkMobImpacts(): void {
    const bx = this.ballState.x;
    const by = this.ballState.y;
    const bz = this.ballState.z;
    const hitR = (this.spec.mechanic === "range-zombie" ? 2.4 : 2.0) * (this.spec.mode === "bomb" ? this.spec.targetScale ?? 1 : 1);

    for (const m of this.spec.mobs) {
      if (!m.alive || m.blasted) continue;
      const dx = bx - m.x;
      const dz = bz - m.z;
      const dy = by - (m.y + 1.1 * m.scale);
      if (dx * dx + dz * dz <= hitR * hitR && Math.abs(dy) <= 1.8 * m.scale) {
        this.lastShotHitSomething = true;
        const isHeadshot = by > m.y + 1.45 * m.scale;
        this.blastMob(m, bx, by, bz, isHeadshot ? 30 : 22);
        const pts = isHeadshot ? 300 : 150;
        this.score += pts;
        this.mobsBlasted++;
        this.audio.explode?.();
        this.hqExplosionQueue.push({ x: m.x, y: m.y + 1.2, z: m.z, radius: 3.5, power: 18, kind: "shatter", colorHex: 0x58b847 });
        this.showCallout(isHeadshot ? L("HEADSHOT! +" + pts, "HEADSHOT! +" + pts) : L("ZOMBIE TRÄFF! +" + pts, "ZOMBIE HIT! +" + pts), 1.4);
        this.hudDirty = true;
      }
    }
  }

  private beginMobsCharge(x: number, y: number, z: number): void {
    this.phase = "charging";
    this.chargeTimer = 0;
    this.chargePos = [x, y, z];
    this.ballState.x = x;
    this.ballState.y = y;
    this.ballState.z = z;
    this.ballState.vx = 0;
    this.ballState.vy = 0;
    this.ballState.vz = 0;
    this.ballState.flying = false;
    this.lastShotHitSomething = true;
    if (this.chargeRing) {
      this.chargeRing.position.set(x, 0.35, z);
      this.chargeRing.scale.setScalar(1);
      this.chargeRing.visible = true;
    }
    this.showCallout(L("LADDAR SUPERBOMB…", "CHARGING MEGA BLAST…"), 1.2);
    this.audio.sparkle?.();
    this.hudDirty = true;
  }

  private stepCharging(dt: number): void {
    this.chargeTimer += dt;
    const t = clamp(this.chargeTimer / 1.05, 0, 1);
    if (this.chargeRing) {
      this.chargeRing.scale.setScalar(1 + t * 14);
    }
    if (this.chargeTimer >= 1.05) {
      if (this.chargeRing) this.chargeRing.visible = false;
      this.trigger500MobsBlast(this.chargePos[0], this.chargePos[1], this.chargePos[2]);
    }
  }

  private trigger500MobsBlast(cx: number, cy: number, cz: number): void {
    this.phase = "detonating";
    this.detonationTimer = 0;
    this.epicCamActive = true;
    this.shakeTime = 0.85;
    this.shakeMag = 1.6;
    this.audio.explode?.();
    this.audio.cheer?.();

    let count = 0;
    for (const m of this.spec.mobs) {
      if (!m.blasted) {
        this.blastMob(m, cx, cy, cz, 36);
        count++;
      }
    }
    this.mobsBlasted += count;
    this.score += count * 25;
    this.hqExplosionQueue.unshift({ x: cx, y: cy + 1.0, z: cz, radius: 42, power: 40, kind: "mob", colorHex: 0xffc828 });
    this.spawnWebDebris(cx, cy + 2, cz, 120, 0xffc828, 28);
    this.showCallout(L("BOOM! " + count + " MOBS I LUFTEN!", "BOOM! " + count + " MOBS LAUNCHED!"), 3.2);
    this.hudDirty = true;
  }

  private triggerTntGlobeApocalypse(cx: number, cy: number, cz: number): void {
    this.phase = "detonating";
    this.detonationTimer = 0;
    this.epicCamActive = true;
    this.ballState.vx *= 0.15;
    this.ballState.vy *= 0.15;
    this.ballState.vz *= 0.15;
    this.shakeTime = 1.4;
    this.shakeMag = 1.8;
    this.audio.explode?.();
    this.showCallout(L("500 TNT APOKALYPS!", "500 TNT APOCALYPSE!"), 3.5);

    // Queue rolling spherical waves across all 500+ TNT blocks on the globe!
    for (let i = 0; i < this.spec.voxels.length; i++) {
      const v = this.spec.voxels[i];
      if (!v.alive || !(v.flags & VOXEL_FLAG_TNT)) continue;
      if (this.tntQueuedSet.has(i)) continue;
      const dist = Math.hypot(v.x - cx, v.y - cy, v.z - cz);
      this.tntQueuedSet.add(i);
      this.tntQueue.push({ voxelIdx: i, delay: clamp(dist * 0.085, 0.02, 2.5) });
    }
    this.detonateAt(cx, cy, cz, 7.5, 34, "tnt");
    this.hudDirty = true;
  }

  private stepDetonating(dt: number): void {
    this.detonationTimer += dt;
    const holdS = this.spec.mechanic === "tnt-globe-500" ? 3.4 : 3.0;
    if (this.detonationTimer >= holdS && this.tntQueue.length === 0) {
      this.finishShot();
    }
  }

  private detonateAt(cx: number, cy: number, cz: number, radius: number, power: number, kind: VoxelExplosionEvent["kind"]): void {
    const r2 = radius * radius;
    let newlyDestroyed = 0;
    let sampleColor = 0xff9e2c;

    for (let i = 0; i < this.spec.voxels.length; i++) {
      const v = this.spec.voxels[i];
      if (!v.alive || !(v.flags & VOXEL_FLAG_DESTRUCTIBLE)) continue;
      const dx = v.x - cx;
      const dy = v.y - cy;
      const dz = v.z - cz;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 <= r2) {
        if ((v.flags & VOXEL_FLAG_TNT) && !this.tntQueuedSet.has(i) && d2 > 2.2) {
          this.tntQueuedSet.add(i);
          this.tntQueue.push({ voxelIdx: i, delay: 0.08 + Math.sqrt(d2) * 0.022 });
          continue;
        }
        v.alive = false;
        newlyDestroyed++;
        this.destroyedCount++;
        this.hqRemovedQueue.push(i);
        this.hideWebVoxel(i, v.mat);
        sampleColor = VOXEL_PALETTE[v.mat]?.hex ?? sampleColor;
      }
    }

    // Blast nearby mobs too
    for (const m of this.spec.mobs) {
      if (!m.alive || m.blasted) continue;
      const d = Math.hypot(m.x - cx, m.z - cz);
      if (d <= radius * 1.35) {
        this.blastMob(m, cx, cy, cz, power);
        this.mobsBlasted++;
      }
    }

    if (newlyDestroyed > 0 || kind === "tnt") {
      this.score += newlyDestroyed * 20 + (kind === "tnt" ? 120 : 0);
      this.shakeTime = Math.max(this.shakeTime, kind === "tnt" ? 0.35 : 0.18);
      this.shakeMag = Math.max(this.shakeMag, kind === "tnt" ? 0.85 : 0.35);
      this.audio.explode?.();
      this.hqExplosionQueue.push({ x: cx, y: cy, z: cz, radius, power, kind, colorHex: sampleColor });
      this.spawnWebDebris(cx, cy, cz, Math.min(48, 12 + newlyDestroyed * 2), sampleColor, power * 0.7);
      this.hudDirty = true;
    }
  }

  private stepTntQueue(dt: number): void {
    if (this.tntQueue.length === 0) return;
    let burstsThisFrame = 0;
    for (let i = this.tntQueue.length - 1; i >= 0; i--) {
      this.tntQueue[i].delay -= dt;
      if (this.tntQueue[i].delay <= 0 && burstsThisFrame < 14) {
        const item = this.tntQueue.splice(i, 1)[0];
        const v = this.spec.voxels[item.voxelIdx];
        if (v && v.alive) {
          v.alive = false;
          this.destroyedCount++;
          this.hqRemovedQueue.push(item.voxelIdx);
          this.hideWebVoxel(item.voxelIdx, v.mat);
          // Every few TNT blocks emit a full explosion burst so 500 TNT stays buttery 60 FPS!
          if (burstsThisFrame % 2 === 0) {
            this.detonateAt(v.x, v.y, v.z, 6.2 * (this.spec.targetScale ?? 1), 26, "tnt");
          } else {
            this.score += 45;
          }
          burstsThisFrame++;
        }
      }
    }
  }

  private blastMob(m: VoxelMob, cx: number, cy: number, cz: number, power: number): void {
    m.blasted = true;
    const dx = m.x - cx + (Math.random() - 0.5) * 2.5;
    const dz = m.z - cz + (Math.random() - 0.5) * 2.5;
    const len = Math.max(0.5, Math.hypot(dx, dz));
    const spread = power * (0.45 + Math.random() * 0.65);
    m.vx = (dx / len) * spread;
    m.vz = (dz / len) * spread;
    m.vy = power * (0.55 + Math.random() * 0.65) + Math.max(0, m.y - cy) * 0.2;
  }

  private stepMobs(dt: number): void {
    let anyActive = false;
    let aliveZombies = 0;

    for (const m of this.spec.mobs) {
      if (!m.alive) continue;
      anyActive = true;
      if (m.blasted) {
        m.vy -= 22 * dt;
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        m.z += m.vz * dt;
        m.yaw += 6.5 * dt;
        if (m.y < 0) {
          m.y = 0;
          m.vy = -m.vy * 0.45;
          m.vx *= 0.78;
          m.vz *= 0.78;
          if (Math.abs(m.vy) < 1.2 && Math.hypot(m.vx, m.vz) < 1.2) {
            m.alive = false;
          }
        }
      } else if (this.spec.mechanic === "range-zombie") {
        // Walking-Dead style advancing zombies!
        aliveZombies++;
        m.z += m.speed * dt;
        m.x += Math.sin(this.elapsed * 2.2 + m.phase) * 0.8 * dt;
        if (m.z > -24) {
          // Wrap zombie back to far wave line so range stays endlessly playable
          m.z = -185 - Math.random() * 25;
        }
      } else {
        // Gentle patrol around home spot
        m.phase += dt * 1.4;
        m.x = m.homeX + Math.sin(m.phase) * m.patrolR * 0.35;
        m.z = m.homeZ + Math.cos(m.phase * 0.8) * m.patrolR * 0.35;
        m.yaw = Math.atan2(Math.cos(m.phase), -Math.sin(m.phase * 0.8));
      }
    }

    // Respawn next zombie wave when cleared!
    if (this.spec.mechanic === "range-zombie" && aliveZombies === 0 && this.spec.mobs.length > 0) {
      this.zombieWave++;
      for (let i = 0; i < this.spec.mobs.length; i++) {
        const m = this.spec.mobs[i];
        m.alive = true;
        m.blasted = false;
        m.x = m.homeX;
        m.y = 0;
        m.z = -55 - (i / this.spec.mobs.length) * 145;
        m.speed = Math.min(3.8, m.speed + 0.35);
      }
      this.showCallout(L("ZOMBIE-VÅG " + this.zombieWave + "!", "ZOMBIE WAVE " + this.zombieWave + "!"), 2.4);
      this.hudDirty = true;
    }

    if (anyActive) this.syncWebMobs();
  }

  private finishShot(): void {
    this.ballState.flying = false;
    this.lastTotalM = Math.hypot(this.ballState.x - this.spec.teePos[0], this.ballState.z - this.spec.teePos[2]);
    if (this.lastCarryM === 0) this.lastCarryM = this.lastTotalM;

    if (!this.lastShotHitSomething) this.missStreak++;
    else this.missStreak = 0;

    // Score Scattered Greens / Classic Range proximity-to-pin!
    let rangeScoreLabel: string | undefined;
    let rangeScoreValue: string | undefined;
    if (this.spec.greens && this.spec.greens.length > 0) {
      let best = this.spec.greens[0];
      let bestD = Infinity;
      for (const g of this.spec.greens) {
        const d = Math.hypot(this.ballState.x - g.x, this.ballState.z - g.z);
        if (d < bestD) {
          bestD = d;
          best = g;
        }
      }
      if (bestD <= best.radius * 1.4) {
        const pts = Math.max(50, Math.round(500 - bestD * 30));
        this.score += pts;
        rangeScoreLabel = best.name;
        rangeScoreValue = bestD.toFixed(1) + " m · +" + pts;
        this.showCallout(L("PÅ GREEN! " + bestD.toFixed(1) + " m från flaggan!", "ON GREEN! " + bestD.toFixed(1) + " m to pin!"), 2.2);
        this.audio.cheer?.();
      }
    }

    // Unified ball-data panel (same exact panel location as golf courses!)
    const stats: ShotStatsView = {
      shotLabel: L(this.spec.titleSv, this.spec.titleEn),
      measured: true,
      distanceM: Math.round(this.lastCarryM),
      totalM: Math.round(this.lastTotalM),
      ballSpeedMs: this.lastBallSpeedMs,
      launchAngleDeg: this.lastLaunchDeg,
      scoreLabel: rangeScoreLabel ?? L("Poäng", "Score"),
      scoreValue: rangeScoreValue ?? String(this.score),
    };
    this.lastShotSummary = Math.round(this.lastCarryM) + " m · " + this.lastBallSpeedMs.toFixed(1) + " m/s";
    this.ctx.showStats(stats);

    // Check stage clear for Story & Bomb
    const targetPct = this.spec.targetDestructionPct ?? 101;
    if (this.trilogyMode !== "range" && this.destructionPct >= targetPct) {
      this.phase = "stageClear";
      this.starsEarned = this.shotsTaken <= this.spec.parShots ? 3 : this.shotsTaken <= this.spec.parShots + 2 ? 2 : 1;
      this.audio.cheer?.();
      const finale = this.stageIndex >= this.spec.stageCount - 1;
      const nextTitle = this.nextStageTitle();
      const stars = "★".repeat(this.starsEarned);
      const msg = finale
        ? L("ALLA NIVÅER KLARA! " + stars + " · Börjar om: " + nextTitle.sv, "ALL LEVELS CLEARED! " + stars + " · Starting over: " + nextTitle.en)
        : L("NIVÅ KLAR! " + stars + " · Nästa: " + nextTitle.sv, "LEVEL CLEARED! " + stars + " · Next: " + nextTitle.en);
      this.autoAdvanceTimer = finale ? 5.5 : 4.0;
      this.showCallout(msg, this.autoAdvanceTimer + 0.5);
      this.ctx.setHint(msg);
    } else {
      this.resetBallToTee();
    }

    // Auto-respawn Aerial Range banners if >85% shattered
    if (this.spec.mechanic === "range-aerial" && this.destructionPct >= 85) {
      this.loadStage(this.stageIndex);
      this.showCallout(L("NYA MÅL! KOMBO FORTSÄTTER!", "TARGETS RESPAWNED!"), 2.0);
    }

    this.hudDirty = true;
  }

  /** Advance exactly once from a cleared stage (timer, ball-ready, key or shot); later triggers are ignored. */
  private advanceFromClear(): void {
    if (this.phase !== "stageClear") return;
    this.autoAdvanceTimer = -1;
    this.nextStage();
  }

  private nextStageTitle(): { sv: string; en: string } {
    if (this.trilogyMode === "bomb") {
      const m = BOMB_LEVELS[(this.stageIndex + 1) % BOMB_LEVELS.length];
      return { sv: m.titleSv, en: m.titleEn };
    }
    const m = STORY_STAGES[(this.stageIndex + 1) % STORY_STAGES.length];
    return { sv: m.titleSv, en: m.titleEn };
  }

  private resetBallToTee(): void {
    this.phase = "ready";
    this.epicCamActive = false;
    this.ballState = { x: 0, y: 0.25, z: 0, vx: 0, vy: 0, vz: 0, flying: false };
    this.ballState.x = this.spec.teePos[0];
    this.ballState.y = this.spec.teePos[1];
    this.ballState.z = this.spec.teePos[2];
    this.teeMesh.position.set(this.spec.teePos[0], 0.08, this.spec.teePos[2]);
    this.readyRing.position.set(this.spec.teePos[0], 0.12, this.spec.teePos[2]);
    this.readyRing.visible = true;
    this.ballMesh.position.set(this.ballState.x, this.ballState.y, this.ballState.z);
  }

  private updateCamera(dt: number): void {
    const targetPos = new THREE.Vector3();
    const targetLook = new THREE.Vector3();

    if (this.epicCamActive && this.spec.epicCamPos && this.spec.epicCamLook) {
      this.epicCamBlend = Math.min(1, this.epicCamBlend + dt * 1.4);
      targetPos.set(this.spec.epicCamPos[0], this.spec.epicCamPos[1], this.spec.epicCamPos[2]);
      targetLook.set(this.spec.epicCamLook[0], this.spec.epicCamLook[1], this.spec.epicCamLook[2]);
    } else if (this.phase === "charging") {
      targetPos.set(this.chargePos[0] + 10, 14, this.chargePos[2] + 24);
      targetLook.set(this.chargePos[0], 3, this.chargePos[2]);
    } else if (this.phase === "flight") {
      const chaseDist = this.spec.mechanic === "wrecking-ball" ? 13 : 16;
      const chaseHeight = this.spec.mechanic === "wrecking-ball" ? 5.5 : 7.0;
      targetPos.set(this.ballState.x * 0.65, Math.max(4.5, this.ballState.y + chaseHeight), this.ballState.z + chaseDist);
      targetLook.set(this.ballState.x, Math.max(2.0, this.ballState.y * 0.7), this.ballState.z - 28);
    } else {
      // Crisp elevated tee camera framing the voxel stage
      const isMobsView = this.spec.mechanic === "mobs-blast-500";
      const isPyrView = this.spec.stageId === "bomb-05-tnt-pyramid";
      const lookX = Math.sin(this.aimYaw) * 60;
      const lookZ = -Math.cos(this.aimYaw) * 60;
      const teeCamY = this.spec.mechanic === "tnt-globe-500" ? 10.5 : isMobsView ? 14.5 : isPyrView ? 7.6 : this.spec.stageId === "bomb-01-cabin" ? 6.1 : 6.2;
      const teeCamZ = this.spec.mechanic === "tnt-globe-500" ? 16.5 : isMobsView ? 16.0 : isPyrView ? 16.5 : this.spec.stageId === "bomb-01-cabin" ? 15.8 : 12.5;
      const heroCamX = this.spec.stageId === "bomb-01-cabin" ? -7.8 : 0;
      const heroCamZOff = this.spec.stageId === "bomb-01-cabin" ? -5.8 : 0;
      if (this.spec.stageId === "bomb-01-cabin") {
        // Closer hero framing: lodge ~50-55 % of frame width, less sky and foreground lawn.
        targetPos.set(-2.6 - Math.sin(this.aimYaw) * 4.5, 3.9, -30.6);
      } else {
        targetPos.set(this.spec.teePos[0] + heroCamX - Math.sin(this.aimYaw) * 4.5, teeCamY, this.spec.teePos[2] + teeCamZ + heroCamZOff);
      }
      targetLook.set(lookX + (this.spec.stageId === "bomb-01-cabin" ? 0.8 : 0), this.spec.mechanic === "tnt-globe-500" ? 20 : isPyrView ? 11.0 : isMobsView ? 4.8 : this.spec.stageId === "bomb-01-cabin" ? 8.6 : 6.5, lookZ);
    }

    const lerpRate = Math.min(1, dt * (this.epicCamActive ? 2.5 : 5.5));
    this.camPos.lerp(targetPos, lerpRate);
    this.camLook.lerp(targetLook, lerpRate);

    let sx = 0;
    let sy = 0;
    if (this.shakeTime > 0) {
      sx = (Math.random() - 0.5) * this.shakeMag;
      sy = (Math.random() - 0.5) * this.shakeMag;
    }

    this.camera.position.set(this.camPos.x + sx, this.camPos.y + sy, this.camPos.z);
    this.camera.lookAt(this.camLook);
  }

  private showCallout(text: string, seconds = 2.0): void {
    this.calloutText = text;
    this.calloutTimer = seconds;
  }

  // --------------------------------------------------------------------------
  // Unreal HQ Integration (HqSource)
  // --------------------------------------------------------------------------

  hqKey(): string | null {
    return "blockkaos/" + this.trilogyMode + "/" + this.spec.stageId + "/v" + this.rebuildSerial;
  }

  hqHole(): ArrayBuffer {
    return encodeVoxelPacket(this.hqKey()!, this.spec);
  }

  hqFrame(): HqFrame {
    const removed = this.hqRemovedQueue.length > 0 ? this.hqRemovedQueue.splice(0, 600) : undefined;
    const explosions =
      this.hqExplosionQueue.length > 0
        ? this.hqExplosionQueue.splice(0, 24).map((e) => ({
            x: +e.x.toFixed(2),
            y: +e.y.toFixed(2),
            z: +e.z.toFixed(2),
            r: +e.radius.toFixed(2),
            p: +e.power.toFixed(2),
            kind: e.kind,
            color: e.colorHex,
          }))
        : undefined;

    // Sync roaming mobs at ~12 Hz (skip 500-mob arena when blasted since C++ simulates all 500 natively!)
    let mobs: number[] | undefined;
    this.hqMobSyncAccum += 1 / 60;
    if (this.spec.mobs.length > 0 && this.spec.mobs.length <= 64 && this.hqMobSyncAccum >= 0.08) {
      this.hqMobSyncAccum = 0;
      mobs = [];
      for (const m of this.spec.mobs) {
        mobs.push(m.id, +m.x.toFixed(2), +m.y.toFixed(2), +m.z.toFixed(2), +m.yaw.toFixed(2), m.alive ? 1 : 0);
      }
    }

    const distToTarget = Math.round(
      Math.hypot(this.spec.targetPos[0] - this.spec.teePos[0], this.spec.targetPos[2] - this.spec.teePos[2]),
    );

    return {
      t: performance.now() / 1000,
      ball: [this.ballState.x, Math.max(0.18, this.ballState.y), this.ballState.z],
      ballR: this.spec.mechanic === "wrecking-ball" ? 0.28 : 0.14,
      flying: this.phase === "flight",
      cam: [this.camera.position.x, this.camera.position.y, this.camera.position.z],
      look: [this.camLook.x, this.camLook.y, this.camLook.z],
      fov: this.epicCamActive ? 58 : 50,
      ballOffsetCm: getBallOffsetCm(),
      wind: [0, 0],
      title: L(this.spec.titleSv, this.spec.titleEn),
      info: L(this.spec.subtitleSv, this.spec.subtitleEn) + " · " + this.destructionPct + "%",
      toPin: distToTarget,
      shot: this.lastShotSummary,
      callout: this.calloutText,
      over: false,
      lang: getLocale(),
      course: "BLOCKKAOS " + this.trilogyMode.toUpperCase(),
      holeNum: this.stageIndex + 1,
      par: this.spec.parShots,
      stroke: Math.max(1, this.shotsTaken),
      tel:
        this.lastCarryM > 0
          ? {
              carry: +this.lastCarryM.toFixed(1),
              total: +this.lastTotalM.toFixed(1),
              ballSpd: +this.lastBallSpeedMs.toFixed(1),
              launch: +this.lastLaunchDeg.toFixed(1),
              spin: 2800,
              peak: +this.lastPeakM.toFixed(1),
              offline: +this.ballState.x.toFixed(1),
            }
          : undefined,
      voxel:
        removed || explosions || mobs || this.phase === "charging"
          ? {
              removed,
              explosions,
              kids: isKidsMode(),
              mobs,
              charge:
                this.phase === "charging"
                  ? { x: this.chargePos[0], y: this.chargePos[1], z: this.chargePos[2], t: clamp(this.chargeTimer / 1.05, 0, 1) }
                  : null,
            }
          : undefined,
    };
  }

  // --------------------------------------------------------------------------
  // Three.js Web Fallback Instanced Voxel Renderer
  // --------------------------------------------------------------------------

  private matTexCache = new Map<string, THREE.CanvasTexture>();

  private getMaterialVoxelTexture(matId: number): THREE.CanvasTexture | null {
    let kind = "bevel";
    if (matId === VoxelMat.TNT || matId === VoxelMat.TNT_CORE) kind = "tnt";
    else if (matId === VoxelMat.SHINGLE_RED || matId === VoxelMat.SHINGLE_DARK || matId === VoxelMat.BRICK_RED) kind = "shingle";
    else if (matId === VoxelMat.WOOD || matId === VoxelMat.PLANKS || matId === VoxelMat.TIMBER_WARM || matId === VoxelMat.TIMBER_DARK) kind = "wood";
    else if (matId === VoxelMat.STONE || matId === VoxelMat.STONE_DARK || matId === VoxelMat.COBBLE || matId === VoxelMat.GRANITE_LIGHT || matId === VoxelMat.GRASS_MOSS) kind = "stone";
    else if (matId === VoxelMat.WINDOW_GLOW) kind = "window";
    else if (matId === VoxelMat.SANDSTONE_WARM || matId === VoxelMat.SANDSTONE) kind = "plaster";

    const cached = this.matTexCache.get(kind);
    if (cached) return cached;
    if (typeof document === "undefined") return this.getVoxelBevelTexture();

    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 64;
    const g = c.getContext("2d");
    if (!g) return this.getVoxelBevelTexture();

    g.fillStyle = "#ffffff";
    g.fillRect(0, 0, 64, 64);

    if (kind === "stone") {
      // Dressed ashlar masonry stone blocks with recessed mortar joints & mineral grain!
      g.fillStyle = "#f2f2f2";
      g.fillRect(0, 0, 64, 64);
      g.fillStyle = "rgba(30,36,44,0.22)";
      for (const y of [0, 21, 42, 62]) g.fillRect(0, y, 64, 2);
      g.fillRect(30, 0, 2, 21);
      g.fillRect(14, 21, 2, 21);
      g.fillRect(46, 21, 2, 21);
      g.fillRect(28, 42, 2, 22);
      g.fillStyle = "rgba(255,255,255,0.24)";
      for (const y of [2, 23, 44]) g.fillRect(0, y, 64, 2);
      for (let i = 0; i < 90; i++) {
        const px = (i * 37) % 64, py = (i * 53) % 64;
        g.fillStyle = i % 2 === 0 ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.10)";
        g.fillRect(px, py, 2, 2);
      }
    } else if (kind === "wood") {
      // Warm horizontal plank seams & subtle longitudinal timber grain!
      g.fillStyle = "#f6f3ee";
      g.fillRect(0, 0, 64, 64);
      for (let y = 0; y < 64; y += 2) {
        g.fillStyle = (y % 4 === 0) ? "rgba(40,22,8,0.07)" : "rgba(255,248,235,0.07)";
        g.fillRect(0, y, 64, 2);
      }
      g.fillStyle = "rgba(25,12,4,0.24)";
      for (const y of [0, 16, 32, 48]) g.fillRect(0, y, 64, 2);
      g.fillStyle = "rgba(255,255,255,0.16)";
      for (const y of [2, 18, 34, 50]) g.fillRect(0, y, 64, 1);
    } else if (kind === "shingle") {
      // Layered clay roof-tile courses with crisp overlap shadow lips!
      g.fillStyle = "#f8f4f0";
      g.fillRect(0, 0, 64, 64);
      for (let row = 0; row < 4; row++) {
        const ry = row * 16;
        const off = (row % 2) * 8;
        g.fillStyle = row % 2 === 0 ? "rgba(255,255,255,0.10)" : "rgba(0,0,0,0.06)";
        g.fillRect(0, ry, 64, 14);
        g.fillStyle = "rgba(20,8,6,0.30)";
        g.fillRect(0, ry + 13, 64, 3);
        for (let x = off; x < 64; x += 16) {
          g.fillStyle = "rgba(20,8,6,0.20)";
          g.fillRect(x, ry, 2, 14);
        }
      }
    } else if (kind === "tnt") {
      // Iconic crimson-stave powder keg with forged iron bands & bold high-contrast TNT label!
      g.fillStyle = "#f4ece4";
      g.fillRect(0, 0, 64, 64);
      for (let x = 0; x < 64; x += 8) {
        g.fillStyle = "rgba(0,0,0,0.18)";
        g.fillRect(x, 0, 2, 64);
      }
      // Dark forged-iron barrel hoops
      g.fillStyle = "#2b2f38";
      g.fillRect(0, 6, 64, 6);
      g.fillRect(0, 52, 64, 6);
      // High-contrast cream warning band + bold TNT letters!
      g.fillStyle = "#fff8e0";
      g.fillRect(0, 20, 64, 24);
      g.fillStyle = "#18181c";
      g.font = "900 20px sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText("TNT", 32, 33);
    } else if (kind === "window") {
      // Warm glowing leaded cottage window with golden interior gradient & dark iron mullions!
      const grd = g.createRadialGradient(32, 32, 4, 32, 32, 36);
      grd.addColorStop(0, "#ffffff");
      grd.addColorStop(0.6, "#ffea98");
      grd.addColorStop(1, "#e8a842");
      g.fillStyle = grd;
      g.fillRect(0, 0, 64, 64);
      g.strokeStyle = "#3a281c";
      g.lineWidth = 4;
      g.strokeRect(2, 2, 60, 60);
      g.fillStyle = "#3a281c";
      g.fillRect(30, 0, 4, 64);
      g.fillRect(0, 30, 64, 4);
    } else if (kind === "plaster") {
      // Hand-troweled warm cottage plaster with crisp timber-frame border!
      g.fillStyle = "#fbf7ef";
      g.fillRect(0, 0, 64, 64);
      for (let i = 0; i < 80; i++) {
        g.fillStyle = i % 2 === 0 ? "rgba(120,90,50,0.06)" : "rgba(255,255,255,0.12)";
        g.fillRect((i * 29) % 64, (i * 43) % 64, 3, 2);
      }
      g.strokeStyle = "rgba(80,55,30,0.16)";
      g.lineWidth = 3;
      g.strokeRect(1.5, 1.5, 61, 61);
    } else {
      return this.getVoxelBevelTexture();
    }

    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.needsUpdate = true;
    this.matTexCache.set(kind, t);
    return t;
  }

  private getVoxelBevelTexture(): THREE.CanvasTexture | null {
    if (this.voxelTex) return this.voxelTex;
    if (typeof document === "undefined") return null;
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 64;
    const g = c.getContext("2d");
    if (!g || typeof g.strokeRect !== "function") return null;
    g.fillStyle = "#f4f4f4";
    g.fillRect(0, 0, 64, 64);
    for (let y = 0; y < 64; y += 4) {
      for (let x = 0; x < 64; x += 4) {
        const n = ((Math.sin(x * 12.7 + y * 31.3) * 43758.5) % 1 + 1) % 1;
        const v = Math.round(234 + n * 18);
        g.fillStyle = "rgb(" + v + "," + v + "," + v + ")";
        g.fillRect(x, y, 4, 4);
      }
    }
    g.strokeStyle = "rgba(255,252,240,0.14)";
    g.lineWidth = 2;
    g.strokeRect(1.5, 1.5, 61, 61);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.voxelTex = tex;
    return tex;
  }

  private updateSkyDome(topHex: number, horizonHex: number): void {
    if (typeof document === "undefined") return;
    if (this.skyDome) {
      this.scene.remove(this.skyDome);
      this.skyDome.geometry.dispose();
      const m = this.skyDome.material as THREE.MeshBasicMaterial;
      m.map?.dispose();
      m.dispose();
      this.skyDome = null;
    }
    const c = document.createElement("canvas");
    c.width = 16;
    c.height = 256;
    const g = c.getContext("2d");
    if (!g) return;
    const top = new THREE.Color(topHex);
    const hor = new THREE.Color(horizonHex);
    const mid = top.clone().lerp(hor, 0.45);
    const abyss = hor.clone().lerp(top, 0.55);
    const grad = typeof g.createLinearGradient === "function" ? g.createLinearGradient(0, 0, 0, 256) : null;
    if (!grad || typeof grad.addColorStop !== "function") return;
    grad.addColorStop(0.0, "#" + top.getHexString());
    grad.addColorStop(0.34, "#" + mid.getHexString());
    grad.addColorStop(0.50, "#" + hor.getHexString());
    grad.addColorStop(0.68, "#" + abyss.getHexString());
    grad.addColorStop(1.0, "#" + top.getHexString());
    g.fillStyle = grad;
    g.fillRect(0, 0, 16, 256);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const geo = new THREE.SphereGeometry(720, 24, 16);
    const mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false, depthWrite: false });
    this.skyDome = new THREE.Mesh(geo, mat);
    this.skyDome.position.set(0, 0, -60);
    this.scene.add(this.skyDome);
  }

  private rebuildWebMeshes(): void {
    disposeObject3D(this.worldGroup);
    this.worldGroup.clear();
    disposeObject3D(this.mobGroup);
    this.mobGroup.clear();
    this.instancedByMat.clear();
    this.mobBodyMesh = null;
    this.mobHeadMesh = null;

    if (this.spec.stageId === "bomb-01-cabin") {
      const heroAccentLight = new THREE.PointLight(0xffb84d, 22, 24, 1.5);
      heroAccentLight.position.set(0, 5.2, -45.5);
      this.worldGroup.add(heroAccentLight);
    }
    if (this.spec.terrainChunks && this.spec.terrainChunks.length > 0) {
      const { group } = buildThreeChunkMeshes(this.spec.terrainChunks);
      this.worldGroup.add(group);
    }

    // Group voxels by material ID for minimal draw calls
    const byMat = new Map<number, number[]>();
    for (let i = 0; i < this.spec.voxels.length; i++) {
      const m = this.spec.voxels[i].mat;
      let list = byMat.get(m);
      if (!list) {
        list = [];
        byMat.set(m, list);
      }
      list.push(i);
    }

    // material-specific PBR textures loaded per bucket
    const cubeGeo = new THREE.BoxGeometry(1, 1, 1);
    const tmpCol = new THREE.Color();
    for (const [matId, indices] of byMat) {
      const p = VOXEL_PALETTE[matId] ?? VOXEL_PALETTE[0];
      const mat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: this.getMaterialVoxelTexture(matId),
        roughness: p.rough,
        metalness: p.metal,
        emissive: p.emissive > 0 ? p.hex : 0x000000,
        emissiveIntensity: p.emissive * 0.65,
      });
      const mesh = new THREE.InstancedMesh(cubeGeo, mat, indices.length);
      const map = new Map<number, number>();
      const baseCol = new THREE.Color(p.hex);
      const useJitter = !!this.spec.worldBuilt && p.emissive < 0.4;
      for (let k = 0; k < indices.length; k++) {
        const vIdx = indices[k];
        const v = this.spec.voxels[vIdx];
        DUMMY.position.set(v.x, v.y, v.z);
        DUMMY.rotation.set(0, 0, 0);
        DUMMY.scale.set(v.sx, v.sy, v.sz);
        DUMMY.updateMatrix();
        mesh.setMatrixAt(k, DUMMY.matrix);
        if (useJitter) {
          const h = Math.sin(v.x * 12.9898 + v.y * 78.233 + v.z * 37.719) * 43758.5453;
          const j = (h - Math.floor(h) - 0.5) * 0.10;
          tmpCol.copy(baseCol).offsetHSL(j * 0.08, j * 0.15, j * 0.55);
          mesh.setColorAt(k, tmpCol);
        } else {
          mesh.setColorAt(k, baseCol);
        }
        map.set(vIdx, k);
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      const isCloudOrGlow = p.emissive >= 0.4 || matId === 75 || matId === 76 || matId === 77;
      mesh.castShadow = !!this.spec.worldBuilt && !isCloudOrGlow;
      mesh.receiveShadow = !!this.spec.worldBuilt && !isCloudOrGlow;
      mesh.castShadow = true; mesh.receiveShadow = true; this.worldGroup.add(mesh);
      this.instancedByMat.set(matId, { mesh, voxelToInst: map });
    }
    const rdrShadow = (this.ctx.renderer as { shadowMap?: { needsUpdate?: boolean } } | undefined)?.shadowMap;
    if (rdrShadow) rdrShadow.needsUpdate = true;
    if (this.sunLight) this.sunLight.shadow.needsUpdate = true;

    // Build instanced voxel mobs (500 mobs in just 2 draw calls!)
    if (this.spec.mobs.length > 0) {
      const bodyGeo = new THREE.BoxGeometry(0.9, 1.35, 0.55);
      const bodyMat = new THREE.MeshStandardMaterial({ color: 0x2b8ea8, roughness: 0.78 });
      const headGeo = new THREE.BoxGeometry(0.75, 0.75, 0.75);
      const headMat = new THREE.MeshStandardMaterial({ color: 0x58b847, roughness: 0.72 });
      this.mobBodyMesh = new THREE.InstancedMesh(bodyGeo, bodyMat, this.spec.mobs.length);
      this.mobHeadMesh = new THREE.InstancedMesh(headGeo, headMat, this.spec.mobs.length);
      this.mobBodyMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.mobHeadMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.mobGroup.add(this.mobBodyMesh, this.mobHeadMesh);
      this.syncWebMobs();
    }
  }

  private hideWebVoxel(voxelIdx: number, matId: number): void {
    const bucket = this.instancedByMat.get(matId);
    if (!bucket) return;
    const instIdx = bucket.voxelToInst.get(voxelIdx);
    if (instIdx === undefined) return;
    DUMMY.position.set(0, -1000, 0);
    DUMMY.scale.set(0, 0, 0);
    DUMMY.updateMatrix();
    bucket.mesh.setMatrixAt(instIdx, DUMMY.matrix);
    bucket.mesh.instanceMatrix.needsUpdate = true;
  }

  private syncWebMobs(): void {
    if (!this.mobBodyMesh || !this.mobHeadMesh) return;
    for (let i = 0; i < this.spec.mobs.length; i++) {
      const m = this.spec.mobs[i];
      if (!m.alive) {
        DUMMY.position.set(0, -1000, 0);
        DUMMY.scale.set(0, 0, 0);
        DUMMY.updateMatrix();
        this.mobBodyMesh.setMatrixAt(i, DUMMY.matrix);
        this.mobHeadMesh.setMatrixAt(i, DUMMY.matrix);
        continue;
      }
      DUMMY.position.set(m.x, m.y + 0.75 * m.scale, m.z);
      DUMMY.rotation.set(m.blasted ? m.yaw * 0.7 : 0, m.yaw, m.blasted ? m.yaw * 0.5 : 0);
      DUMMY.scale.setScalar(m.scale);
      DUMMY.updateMatrix();
      this.mobBodyMesh.setMatrixAt(i, DUMMY.matrix);

      DUMMY.position.set(m.x, m.y + 1.82 * m.scale, m.z);
      DUMMY.updateMatrix();
      this.mobHeadMesh.setMatrixAt(i, DUMMY.matrix);
    }
    this.mobBodyMesh.instanceMatrix.needsUpdate = true;
    this.mobHeadMesh.instanceMatrix.needsUpdate = true;
  }

  private spawnWebDebris(x: number, y: number, z: number, count: number, color: number, speed: number): void {
    for (let i = 0; i < count; i++) {
      if (this.debris.length >= MAX_DEBRIS) this.debris.shift();
      const a = Math.random() * Math.PI * 2;
      const spd = speed * (0.35 + Math.random() * 0.85);
      this.debris.push({
        x: x + (Math.random() - 0.5) * 2.5,
        y: y + Math.random() * 2.0,
        z: z + (Math.random() - 0.5) * 2.5,
        vx: Math.cos(a) * spd,
        vy: speed * (0.45 + Math.random() * 0.75),
        vz: Math.sin(a) * spd,
        rx: Math.random() * 6,
        ry: Math.random() * 6,
        vrx: (Math.random() - 0.5) * 12,
        vry: (Math.random() - 0.5) * 12,
        size: 0.45 + Math.random() * 0.85,
        life: 0,
        maxLife: 1.4 + Math.random() * 1.4,
        color,
      });
    }
  }

  private stepDebris(dt: number): void {
    if (!this.debrisMesh) return;
    const col = new THREE.Color();
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const p = this.debris[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.debris.splice(i, 1);
        continue;
      }
      p.vy -= 24 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.rx += p.vrx * dt;
      p.ry += p.vry * dt;
      if (p.y < p.size * 0.5) {
        p.y = p.size * 0.5;
        p.vy = -p.vy * 0.42;
        p.vx *= 0.75;
        p.vz *= 0.75;
      }
    }
    this.debrisMesh.count = this.debris.length;
    for (let i = 0; i < this.debris.length; i++) {
      const p = this.debris[i];
      const fade = 1 - Math.max(0, (p.life - p.maxLife * 0.65) / (p.maxLife * 0.35));
      DUMMY.position.set(p.x, p.y, p.z);
      DUMMY.rotation.set(p.rx, p.ry, 0);
      DUMMY.scale.setScalar(p.size * fade);
      DUMMY.updateMatrix();
      this.debrisMesh.setMatrixAt(i, DUMMY.matrix);
      col.setHex(p.color);
      this.debrisMesh.setColorAt(i, col);
    }
    this.debrisMesh.instanceMatrix.needsUpdate = true;
    if (this.debrisMesh.instanceColor) this.debrisMesh.instanceColor.needsUpdate = true;
  }

  // --------------------------------------------------------------------------
  // Clean Compact Trilogy HUD (consistent with golf courses; single ball-data panel)
  // --------------------------------------------------------------------------

  private mountHud(): void {
    if (typeof document === "undefined" || this.hudEl) return;
    const el = document.createElement("div"); if (!el || !el.style || typeof document.body?.append !== "function") return;
    el.className = "bk-trilogy-hud";
    el.style.cssText =
      "position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:22;display:flex;flex-direction:column;align-items:center;gap:6px;pointer-events:none;font-family:'Segoe UI','Inter',system-ui,-apple-system,sans-serif;font-variant-numeric:tabular-nums;";
    document.body.append(el);
    this.hudEl = el;
    this.renderHud();
    this.dockHint();
  }

  /**
   * The shared hint banner (the mission objective) sits at top: 20px, centred, exactly where this HUD's
   * STORY/BOMB/RANGE bar and level picker are, so it was hidden behind them. Put it in this HUD's own column,
   * under the picker, so the three stack and never overlap at any window size.
   */
  private hintHome: { parent: Node; next: Node | null } | null = null;
  private hintNode: HTMLElement | null = null;

  private dockHint(): void {
    const hint = this.hintNode ?? document.querySelector<HTMLElement>("[data-hint]");
    if (hint) this.hintNode = hint;
    if (!hint || !this.hudEl || hint.parentNode === this.hudEl) return;
    if (!this.hintHome && hint.parentNode) this.hintHome = { parent: hint.parentNode, next: hint.nextSibling };
    hint.classList.add("bk-docked-hint");
    this.hudEl.append(hint);
  }

  private undockHint(): void {
    const hint = this.hintNode;
    if (!hint || !this.hintHome) return;
    if (hint.parentNode !== this.hudEl && hint.parentNode !== null) { this.hintHome = null; hint.classList.remove("bk-docked-hint"); return; }
    hint.classList.remove("bk-docked-hint");
    this.hintHome.parent.insertBefore(hint, this.hintHome.next && this.hintHome.next.parentNode === this.hintHome.parent ? this.hintHome.next : null);
    this.hintHome = null;
  }

  private unmountHud(): void {
    this.undockHint();
    this.hudEl?.remove();
    this.hudEl = null;
  }

  private menuOpen = false;

  private renderHud(): void {
    if (!this.hudEl || !this.spec) return;
    const isDebug = typeof location !== "undefined" && new URLSearchParams(location.search).get("debug") === "1";
    const kids = isKidsMode();
    const modePills: Array<{ id: TrilogyModeId; label: string }> = [
      { id: "story", label: "STORY (15)" },
      { id: "bomb", label: "BOMB (20)" },
      { id: "range", label: "RANGE (5)" },
    ];

    const targetPct = Math.max(1, this.spec.targetDestructionPct ?? 40);
    const starsEarned = this.destructionPct >= targetPct ? 3 : this.destructionPct >= targetPct * 0.55 ? 2 : this.destructionPct >= targetPct * 0.2 ? 1 : 0;
    const starsHtml = [0, 1, 2].map((i) => "<span style='font-size:32px;line-height:1;filter:" + (i < starsEarned ? "drop-shadow(0 0 6px #ffd84d)" : "grayscale(1) opacity(0.38)") + ";'>⭐</span>").join("");

    const clearBanner =
      this.phase === "stageClear" && this.calloutText
        ? "<div data-bk-clear style='padding:10px 22px;border-radius:14px;background:rgba(16,24,40,0.92);border:2px solid #ffd84d;color:#ffe066;font-weight:900;font-size:24px;text-shadow:0 2px 4px rgba(0,0,0,0.8);'>" + this.calloutText + "</div>"
        : "";

    const menuBtn = "<button data-bk-menu style='padding:5px 9px;border-radius:999px;border:1px solid rgba(255,255,255,0.24);background:rgba(255,255,255,0.08);color:#fff;font-weight:800;font-size:13px;cursor:pointer;'>" + (this.menuOpen ? "✕" : "⚙") + "</button>";

    // Compact primary bar: Kids = one picture goal + stars (NO percentages, NO adult toolbar); Adult = sleek level pill + 1 menu button!
    let topStrip = "";
    if (kids) {
      const shortGoal = this.trilogyMode === "bomb"
        ? "💥 " + L("Träffa " + this.spec.titleSv + "!", "Hit " + this.spec.titleEn + "!")
        : "🎯 " + L(this.spec.titleSv, this.spec.titleEn);
      topStrip =
        "<div style='display:flex;align-items:center;gap:12px;pointer-events:auto;background:rgba(14,26,46,0.86);padding:10px 22px;border-radius:999px;border:3px solid #ffd84d;box-shadow:0 4px 18px rgba(0,0,0,0.38);'>" +
        "<span style='color:#fff;font-weight:900;font-size:24px;letter-spacing:0.01em;text-shadow:0 2px 4px rgba(0,0,0,0.6);'>" + shortGoal + "</span>" +
        "<span style='display:inline-flex;gap:3px;'>" + starsHtml + "</span>" +
        menuBtn +
        "</div>";
    } else {
      topStrip =
        "<div style='display:flex;align-items:center;gap:8px;pointer-events:auto;background:rgba(14,24,38,0.84);padding:5px 10px;border-radius:999px;border:1px solid rgba(255,255,255,0.2);box-shadow:0 4px 16px rgba(0,0,0,0.34);'>" +
        "<button data-bk-prev style='padding:4px 9px;border-radius:999px;border:1px solid rgba(255,255,255,0.22);background:rgba(255,255,255,0.08);color:#fff;font-weight:700;cursor:pointer;'>◀</button>" +
        "<span style='color:#fff;font-weight:800;font-size:13px;padding:0 4px;'>" + (this.stageIndex + 1) + "/" + this.spec.stageCount + " · " + L(this.spec.titleSv, this.spec.titleEn) + "</span>" +
        "<button data-bk-next style='padding:4px 9px;border-radius:999px;border:1px solid rgba(255,255,255,0.22);background:rgba(255,255,255,0.08);color:#fff;font-weight:700;cursor:pointer;'>▶</button>" +
        "<span style='color:#ffd84d;font-weight:800;font-size:12px;padding:0 4px;'>" + this.destructionPct + "%</span>" +
        menuBtn +
        "</div>";
    }

    // Drawer hidden behind the single menu button during play; dev/test shortcuts ONLY when ?debug=1!
    let drawerHtml = "";
    if (this.menuOpen || isDebug) {
      const modeBar = modePills
        .map(
          (m) =>
            "<button data-bk-mode='" + m.id + "' style='padding:5px 11px;border-radius:999px;border:1px solid rgba(255,255,255,0.28);cursor:pointer;font-weight:800;font-size:12px;" +
            (m.id === this.trilogyMode ? "background:#38bdf8;color:#081222;" : "background:rgba(10,18,32,0.82);color:#dbeafe;") +
            "'>" + m.label + "</button>",
        )
        .join("");
      const devBtns = isDebug && this.trilogyMode === "bomb"
        ? "<button data-bk-stage='1' style='padding:4px 9px;border-radius:7px;border:1px solid rgba(255,255,255,0.25);background:rgba(30,50,82,0.86);color:#ffd84d;font-weight:700;font-size:12px;cursor:pointer;'>Wrecking</button>" +
          "<button data-bk-stage='18' style='padding:4px 9px;border-radius:7px;border:1px solid rgba(255,255,255,0.25);background:rgba(30,50,82,0.86);color:#6dff8b;font-weight:700;font-size:12px;cursor:pointer;'>500 Mobs</button>" +
          "<button data-bk-stage='19' style='padding:4px 9px;border-radius:7px;border:1px solid rgba(255,255,255,0.25);background:rgba(140,24,24,0.92);color:#fff;font-weight:800;font-size:12px;cursor:pointer;'>500 TNT Globe</button>"
        : "";
      const kidsNav = kids
        ? "<button data-bk-prev style='padding:4px 10px;border-radius:7px;border:1px solid rgba(255,255,255,0.28);background:rgba(12,22,38,0.82);color:#fff;font-weight:700;cursor:pointer;'>◀</button>" +
          "<span style='color:#fff;font-weight:700;font-size:12px;'>" + (this.stageIndex + 1) + "/" + this.spec.stageCount + "</span>" +
          "<button data-bk-next style='padding:4px 10px;border-radius:7px;border:1px solid rgba(255,255,255,0.28);background:rgba(12,22,38,0.82);color:#fff;font-weight:700;cursor:pointer;'>▶</button>"
        : "";
      drawerHtml =
        "<div style='display:flex;align-items:center;gap:6px;pointer-events:auto;flex-wrap:wrap;justify-content:center;background:rgba(14,24,38,0.92);padding:6px 10px;border-radius:10px;border:1px solid rgba(255,255,255,0.18);'>" +
        modeBar +
        (this.trilogyMode === "bomb" ? this.profileToggleHtml() : "") +
        kidsNav +
        "<button data-bk-rebuild style='padding:4px 10px;border-radius:7px;border:1px solid rgba(255,255,255,0.2);background:rgba(255,255,255,0.1);color:#fff;font-weight:700;font-size:12px;cursor:pointer;'>↻ " + L("Börja om", "Restart") + "</button>" +
        devBtns +
        "</div>";
    }

    this.hudEl.innerHTML = topStrip + drawerHtml + clearBanner;

    const menuToggle = this.hudEl.querySelector<HTMLButtonElement>("[data-bk-menu]");
    if (menuToggle) menuToggle.onclick = () => { this.menuOpen = !this.menuOpen; this.renderHud(); };
    this.hudEl.querySelectorAll<HTMLButtonElement>("[data-bk-mode]").forEach((btn) => {
      btn.onclick = () => this.setTrilogyMode(btn.dataset.bkMode as TrilogyModeId, 0);
    });
    this.hudEl.querySelectorAll<HTMLButtonElement>("[data-bk-stage]").forEach((btn) => {
      btn.onclick = () => this.loadStage(Number(btn.dataset.bkStage));
    });
    // Hide bulky docked text banner in Kids mode so the one-picture goal pill stands alone!
    if (this.hudEl.isConnected && !kids) this.dockHint();
    const prev = this.hudEl.querySelector<HTMLButtonElement>("[data-bk-prev]");
    if (prev) prev.onclick = () => this.prevStage();
    const next = this.hudEl.querySelector<HTMLButtonElement>("[data-bk-next]");
    if (next) next.onclick = () => this.nextStage();
    const reb = this.hudEl.querySelector<HTMLButtonElement>("[data-bk-rebuild]");
    if (reb) reb.onclick = () => this.rebuild();
    this.hudEl.querySelectorAll<HTMLButtonElement>("[data-bk-profile]").forEach((btn) => {
      btn.onclick = () => setPlayerProfile(btn.dataset.bkProfile === "kids" ? "kids" : "adult");
    });
  }

  /** BARN / VUXEN choice (the shared player profile); kids get much bigger targets. */
  private profileToggleHtml(): string {
    const kids = isKidsMode();
    const base = "padding:4px 10px;border-radius:999px;border:1px solid rgba(255,255,255,0.3);cursor:pointer;font-weight:800;font-size:12px;";
    return (
      "<span data-bk-profile-group style='display:inline-flex;gap:3px;margin-left:6px;'>" +
      "<button data-bk-profile='kids' title='" + L("Barn: stora mål", "Kids: big targets") + "' style='" + base + (kids ? "background:#ffcf24;color:#111827;" : "background:rgba(12,22,38,0.82);color:#eef6ff;") + "'>" + L("BARN", "KIDS") + "</button>" +
      "<button data-bk-profile='adult' title='" + L("Vuxen", "Adult") + "' style='" + base + (!kids ? "background:#38bdf8;color:#081222;" : "background:rgba(12,22,38,0.82);color:#eef6ff;") + "'>" + L("VUXEN", "ADULT") + "</button>" +
      "</span>"
    );
  }
}

export { STORY_STAGES, BOMB_LEVELS, RANGE_MODES };

