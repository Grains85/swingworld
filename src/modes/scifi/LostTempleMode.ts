import * as THREE from "three";
import { L, onLocaleChange, t } from "../../i18n/index";
import type { GameAudio } from "../../core/audio";
import type { BallReadyEvent, ShotEvent, ShotImpactEvent } from "../../core/events";
import { getProfileForgiveness } from "../../core/playerProfile";
import { BALL_RADIUS, createBallState, stepBall, type BallState } from "../../physics/golfBall";
import { launchFromShot } from "../../physics/launch";
import { AaaFxSystem, CameraShake, createAaaSceneHandle, type AaaSceneHandle } from "../shared/aaaVisuals";
import type { GameMode, ModeContext } from "../types";
import { GSPRO_FOLLOW_PRESETS, GsproFollowTracker } from "../../core/gsproFollow";
import { BattlefieldSim } from "./battlefieldSim";
import {
  BASE_ELEVATION,
  buildLostTempleWorld,
  getLostTempleHeight,
  RANGE_PLATFORM_POS,
  type LostTempleWorldHandle,
} from "./lostTempleTerrain";
import { ZergSwarm } from "./zergSwarm";

export type LostTemplePlayMode = "survival" | "range";
type Phase = "ready" | "flying" | "impact" | "rush" | "gameover";

type BloodDrop = {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  scale: number;
  life: number;
  maxLife: number;
};

const MAX_BLOOD_DROPS = 260;
const MAX_BLOOD_POOLS = 220;

function createBloodSplatterTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext?.("2d");
  if (!ctx) return null;
  const cx = 64;
  const cy = 64;
  if (typeof ctx.createRadialGradient === "function") {
    const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, 46);
    g.addColorStop(0, "rgba(135, 8, 18, 0.96)");
    g.addColorStop(0.55, "rgba(165, 14, 24, 0.88)");
    g.addColorStop(1, "rgba(95, 6, 12, 0)");
    ctx.fillStyle = g;
  } else {
    ctx.fillStyle = "rgba(145, 12, 20, 0.9)";
  }
  ctx.beginPath();
  ctx.arc(cx, cy, 42, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(150, 10, 18, 0.88)";
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + (i % 3) * 0.21;
    const d = 28 + (i % 4) * 7.5;
    const r = 3.5 + (i % 3) * 3.2;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function tacticalRank(kills: number): string {
  if (kills >= 50) return "Brood War Legend";
  if (kills >= 30) return "Battlecruiser";
  if (kills >= 15) return "Siege Tank";
  if (kills >= 5) return "Firebat";
  return "Marine";
}

export class LostTempleMode implements GameMode {
  readonly id = "lost-temple" as const;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(46, 16 / 9, 0.25, 520);

  private readonly audio: GameAudio;
  private readonly ctx: ModeContext;
  private readonly aaa: AaaSceneHandle;
  private readonly world: LostTempleWorldHandle;
  private readonly swarm: ZergSwarm;
  private readonly sim: BattlefieldSim;
  private readonly fx: AaaFxSystem;
  private readonly shake = new CameraShake();

  // Shell + tracer + craters
  private readonly shellGroup = new THREE.Group();
  private readonly shellLight = new THREE.PointLight(0xff8c1a, 4.5, 22);
  private readonly trailPositions = new Float32Array(90 * 3);
  private trailCount = 0;
  private readonly trailGeo = new THREE.BufferGeometry();
  private readonly trailLine: THREE.Line;
  private readonly craters: THREE.Mesh[] = [];
  private craterCursor = 0;

  // Crimson Zergling blood & gore bursts + persistent battlefield blood splatter decals
  private readonly bloodDrops: BloodDrop[] = [];
  private readonly bloodDropMesh: THREE.InstancedMesh;
  private readonly bloodPoolMesh: THREE.InstancedMesh;
  private readonly bloodSplatTex: THREE.CanvasTexture | null;
  private readonly bloodDummy = new THREE.Object3D();
  private readonly bloodColor = new THREE.Color();
  private bloodPoolCount = 0;
  private bloodPoolCursor = 0;
  private readonly boomSphere: THREE.Mesh;
  private readonly boomMat: THREE.MeshBasicMaterial;
  private boomTimer = 0;

  // GSPro-style Siege Target Reticle + dotted aim line
  private readonly reticleGroup = new THREE.Group();
  private readonly reticleOuter: THREE.Mesh;
  private readonly reticleInner: THREE.Mesh;
  private readonly aimLineGeo = new THREE.BufferGeometry();
  private readonly aimLine: THREE.Line;

  // Raycasting helpers
  private readonly raycaster = new THREE.Raycaster();
  private readonly ndc = new THREE.Vector2();
  private readonly groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly planeHit = new THREE.Vector3();

  // Game state
  private playMode: LostTemplePlayMode = "survival";
  private phase: Phase = "ready";
  private elapsed = 0;
  private phaseTimer = 0;
  private flightTime = 0;
  private vespeneTimer = 0;

  private teePos = new THREE.Vector3(0, BASE_ELEVATION, 0);
  private readonly followTracker = new GsproFollowTracker(GSPRO_FOLLOW_PRESETS.longRange);
  private readonly shotTeeCamPos = new THREE.Vector3();
  private aimYaw = 0;
  private aimDistanceM: number | null = null;
  private ballState: BallState | null = null;
  private lastImpactPos = new THREE.Vector3(0, 0, -75);

  // Survival & tactical stats
  private wave = 1;
  private baseHp = 100;
  private totalKills = 0;
  private totalShots = 0;
  private accurateShots = 0;
  private streak = 0;
  private bestMultiKill = 0;
  private rangeKills = 0;
  private empReady = false;

  // Camera tracking
  private readonly lookTarget = new THREE.Vector3(0, 2, -75);

  // Tactical Sci-Fi HUD DOM
  private hudRoot: HTMLDivElement | null = null;
  private unsubLocale: (() => void) | null = null;
  private calloutEl: HTMLDivElement | null = null;
  private calloutTimer = 0;
  private gameOverEl: HTMLDivElement | null = null;
  private alarmOverlayEl: HTMLDivElement | null = null;
  private alarmTimer = 0;

  constructor(audio: GameAudio, ctx: ModeContext) {
    this.audio = audio;
    this.ctx = ctx;

    this.aaa = createAaaSceneHandle(this.scene, "cyber-field");
    this.world = buildLostTempleWorld(this.scene);
    this.swarm = new ZergSwarm(this.scene);
    this.sim = new BattlefieldSim(this.scene);
    this.fx = new AaaFxSystem(200);
    this.scene.add(this.fx.group);

    // Build blazing Arclite Siege Tank artillery shell
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0xfff7cc }),
    );
    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(0.62, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0xff7b00, transparent: true, opacity: 0.65 }),
    );
    this.shellGroup.add(core, halo, this.shellLight);
    this.shellGroup.visible = false;
    this.scene.add(this.shellGroup);

    // Glowing orange artillery tracer ribbon (pre-allocated buffer, zero GC)
    this.trailGeo.setAttribute("position", new THREE.BufferAttribute(this.trailPositions, 3));
    this.trailGeo.setDrawRange(0, 0);
    const trailMat = new THREE.LineBasicMaterial({
      color: 0xff9f1c,
      transparent: true,
      opacity: 0.88,
    });
    this.trailLine = new THREE.Line(this.trailGeo, trailMat);
    this.trailLine.frustumCulled = false;
    this.scene.add(this.trailLine);

    // Cinematic expanding fiery plasma explosion fireball
    this.boomMat = new THREE.MeshBasicMaterial({ color: 0xff9f1c, transparent: true, opacity: 0.9 });
    this.boomSphere = new THREE.Mesh(new THREE.SphereGeometry(1.0, 18, 14), this.boomMat);
    this.boomSphere.visible = false;
    this.scene.add(this.boomSphere);

    // Pool of 8 scorched impact craters
    const craterGeo = new THREE.CircleGeometry(4.4, 20);
    const craterMat = new THREE.MeshBasicMaterial({
      color: 0x161113,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    });
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(craterGeo, craterMat);
      m.rotation.x = -Math.PI / 2;
      m.visible = false;
      this.scene.add(m);
      this.craters.push(m);
    }

    // Instanced crimson blood droplets/gore chunks + persistent ground splatter pools
    const dropGeo = new THREE.SphereGeometry(0.16, 6, 5);
    const dropMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.25,
      metalness: 0.08,
      emissive: new THREE.Color(0x450408),
      emissiveIntensity: 0.35,
    });
    this.bloodDropMesh = new THREE.InstancedMesh(dropGeo, dropMat, MAX_BLOOD_DROPS);
    this.bloodDropMesh.count = 0;
    this.bloodDropMesh.frustumCulled = false;
    this.scene.add(this.bloodDropMesh);

    this.bloodSplatTex = createBloodSplatterTexture();
    const poolGeo = new THREE.PlaneGeometry(1, 1);
    poolGeo.rotateX(-Math.PI / 2);
    const poolMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      ...(this.bloodSplatTex ? { map: this.bloodSplatTex } : {}),
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    this.bloodPoolMesh = new THREE.InstancedMesh(poolGeo, poolMat, MAX_BLOOD_POOLS);
    this.bloodPoolMesh.count = 0;
    this.bloodPoolMesh.frustumCulled = false;
    this.scene.add(this.bloodPoolMesh);

    // Tactical glowing Siege Target Reticle
    const retMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    this.reticleOuter = new THREE.Mesh(new THREE.RingGeometry(4.6, 5.15, 32), retMat);
    this.reticleOuter.rotation.x = -Math.PI / 2;
    this.reticleInner = new THREE.Mesh(
      new THREE.RingGeometry(1.1, 1.55, 24),
      new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
      }),
    );
    this.reticleInner.rotation.x = -Math.PI / 2;
    this.reticleGroup.add(this.reticleOuter, this.reticleInner);

    // Crosshair ticks
    const tickMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide });
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      const tick = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 2.4), tickMat);
      tick.rotation.x = -Math.PI / 2;
      tick.rotation.z = a;
      tick.position.set(Math.sin(a) * 5.8, 0.04, Math.cos(a) * 5.8);
      this.reticleGroup.add(tick);
    }
    this.reticleGroup.visible = false;
    this.scene.add(this.reticleGroup);

    const aimMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.72,
    });
    this.aimLine = new THREE.Line(this.aimLineGeo, aimMat);
    this.aimLine.visible = false;
    this.aimLine.frustumCulled = false;
    this.scene.add(this.aimLine);

    this.mountHud();
  }

  // Public getters for tests & diagnostics
  getPlayMode(): LostTemplePlayMode {
    return this.playMode;
  }

  getStateSnapshot() {
    return {
      playMode: this.playMode,
      phase: this.phase,
      wave: this.wave,
      baseHp: this.baseHp,
      zergAlive: this.swarm.aliveCount(),
      simAlive: this.sim.aliveCount(),
      totalKills: this.totalKills,
      rangeKills: this.rangeKills,
      totalShots: this.totalShots,
      accurateShots: this.accurateShots,
      precisionPct: this.totalShots > 0 ? Math.round((this.accurateShots / this.totalShots) * 100) : 100,
      streak: this.streak,
      empReady: this.empReady,
      rank: tacticalRank(this.totalKills),
      aimYaw: this.aimYaw,
      aimDistanceM: this.aimDistanceM,
      bloodPoolCount: this.bloodPoolCount,
    };
  }

  setPlayMode(mode: LostTemplePlayMode): void {
    if (this.playMode === mode && this.phase !== "gameover") return;
    this.playMode = mode;
    this.audio.ui();
    this.restart();
  }

  start(): void {
    this.restart();
  }

  restart(): void {
    this.phase = "ready";
    this.phaseTimer = 0;
    this.flightTime = 0;
    this.ballState = null;
    this.shellGroup.visible = false;
    this.trailCount = 0;
    this.trailGeo.setDrawRange(0, 0);
    this.aimYaw = 0;
    this.aimDistanceM = null;
    this.reticleGroup.visible = false;
    this.aimLine.visible = false;

    for (const c of this.craters) c.visible = false;
    this.clearBlood();
    this.craterCursor = 0;

    this.wave = 1;
    this.baseHp = 100;
    this.totalKills = 0;
    this.totalShots = 0;
    this.accurateShots = 0;
    this.streak = 0;
    this.bestMultiKill = 0;
    this.empReady = false;
    this.rangeKills = 0;

    if (this.playMode === "survival") {
      this.teePos.set(0, BASE_ELEVATION, 0);
      this.world.setRangeOverlayVisible(false);
      this.sim.setVisible(false);
      this.swarm.setVisible(true);
      this.swarm.spawnWave(this.wave);
      this.ctx.setHint("");
    } else {
      this.teePos.copy(RANGE_PLATFORM_POS);
      this.world.setRangeOverlayVisible(true);
      this.swarm.setVisible(false);
      this.sim.setVisible(true);
      this.sim.seedInitialBattle();
      this.ctx.setHint("");
    }

    this.ctx.showResults(false);
    this.ctx.showStats(null);
    this.ctx.setChoice(null);
    this.hideGameOver();
    this.calloutTimer = 0;
    if (this.calloutEl) this.calloutEl.style.opacity = "0";
    this.boomTimer = 0;
    this.boomSphere.visible = false;

    const { camPos, lookAt } = this.computeReadyCamera();
    this.camera.position.copy(camPos);
    this.lookTarget.copy(lookAt);
    this.camera.lookAt(lookAt);
    this.syncHud();
    this.unsubLocale = onLocaleChange(() => this.syncHud());
  }

  gates(): { ready: boolean; shot: boolean } {
    return {
      ready: this.phase === "ready",
      shot: this.phase === "ready",
    };
  }

  onBallReady(_event: BallReadyEvent): void {
    // Ready state is already live while waiting for the golfer's shot
  }

  onImpact(_event: ShotImpactEvent): void {
    // Launch happens on full ShotEvent
  }

  /** GSPro-style click-to-aim: plain click aims Siege Reticle without firing; Shift+click fires calibrated physics test shot. */
  onCanvasPointer(event: PointerEvent): boolean {
    if (this.phase === "gameover") return true;
    if (this.phase !== "ready") return true;

    const el = event.currentTarget instanceof HTMLElement ? event.currentTarget : this.ctx.renderer?.domElement;
    const rect = el?.getBoundingClientRect?.() ?? {
      left: 0,
      top: 0,
      width: typeof window !== "undefined" ? window.innerWidth || 1280 : 1280,
      height: typeof window !== "undefined" ? window.innerHeight || 720 : 720,
    };
    if (rect.width <= 0 || rect.height <= 0) return true;

    this.ndc.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.ndc.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

    this.camera.updateMatrixWorld();
    this.raycaster.setFromCamera(this.ndc, this.camera);

    let hitX: number | null = null;
    let hitZ: number | null = null;

    const hits = this.raycaster.intersectObject(this.world.terrainMesh, false);
    if (hits.length > 0 && hits[0].distance > 6) {
      hitX = hits[0].point.x;
      hitZ = hits[0].point.z;
    } else {
      this.groundPlane.constant = -0.4;
      if (this.raycaster.ray.intersectPlane(this.groundPlane, this.planeHit)) {
        hitX = this.planeHit.x;
        hitZ = this.planeHit.z;
      }
    }

    if (hitX !== null && hitZ !== null) {
      const aimed = this.aimAtWorldPoint(hitX, hitZ);
      if (event.shiftKey) {
        this.fireDebugShotToDistance(aimed.distanceM);
      }
      return true;
    }

    if (event.shiftKey) {
      this.fireDebugShotToDistance(this.aimDistanceM ?? 88);
    }
    return true;
  }

  aimAtWorldPoint(x: number, z: number): { yaw: number; distanceM: number } {
    const dx = x - this.teePos.x;
    const dz = z - this.teePos.z;
    const dist = clamp(Math.hypot(dx, dz), 18, 195);
    const yaw = clamp(Math.atan2(dx, -dz), -0.78, 0.78);
    this.aimYaw = yaw;

    const tx = this.teePos.x + Math.sin(yaw) * dist;
    const tz = this.teePos.z - Math.cos(yaw) * dist;
    const ty = getLostTempleHeight(tx, tz);

    this.aimDistanceM = dist;

    this.reticleGroup.position.set(tx, ty + 0.18, tz);
    this.reticleGroup.visible = true;

    // Draw glowing ballistic preview arc from tee to reticle
    const pts: THREE.Vector3[] = [];
    const segs = 24;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const lx = this.teePos.x + (tx - this.teePos.x) * t;
      const lz = this.teePos.z + (tz - this.teePos.z) * t;
      const gy = getLostTempleHeight(lx, lz);
      const yLine = Math.max(gy + 0.35, this.teePos.y * (1 - t) + ty * t + Math.sin(t * Math.PI) * 1.6);
      pts.push(new THREE.Vector3(lx, yLine, lz));
    }
    this.aimLineGeo.setFromPoints(pts);
    this.aimLine.visible = true;

    this.audio.ui();
    this.ctx.setHint("");
    this.syncHud();
    return { yaw, distanceM: dist };
  }

  /** Solves exact ballSpeedMs via binary search on real stepBall physics so Shift+Click lands pinpoint on targetDistM. */
  fireDebugShotToDistance(targetDistM: number): void {
    if (this.phase !== "ready") return;
    const launchAngle = targetDistM < 55 ? 0.44 : targetDistM < 110 ? 0.34 : 0.27;
    const backspinRpm = targetDistM < 60 ? 5800 : targetDistM < 115 ? 4400 : 3000;
    const targetX = this.teePos.x + Math.sin(this.aimYaw) * targetDistM;
    const targetZ = this.teePos.z - Math.cos(this.aimYaw) * targetDistM;
    const targetGroundY = getLostTempleHeight(targetX, targetZ);

    let lo = 8;
    let hi = 84;
    let bestSpeed = 38;
    for (let iter = 0; iter < 11; iter++) {
      const mid = (lo + hi) * 0.5;
      const sim = createBallState(
        { x: this.teePos.x, y: this.teePos.y + BALL_RADIUS + 0.15, z: this.teePos.z },
        mid,
        launchAngle,
        this.aimYaw,
        backspinRpm,
        0,
      );
      let dist = 0;
      for (let t = 0; t < 420; t++) {
        const r = stepBall(sim, 1 / 60, targetGroundY);
        if ((r.bounced && t > 8) || r.stopped || sim.pos.y <= targetGroundY + 0.16) {
          dist = Math.hypot(sim.pos.x - this.teePos.x, sim.pos.z - this.teePos.z);
          break;
        }
      }
      bestSpeed = mid;
      if (dist < targetDistM) lo = mid;
      else hi = mid;
    }

    this.onShot({
      speed: clamp(bestSpeed / 65, 0.15, 1),
      direction: 0,
      loft: clamp(launchAngle / 0.48, 0.1, 1),
      ballSpeedMs: bestSpeed,
      launchAngle,
      backspinRpm,
      sidespinRpm: 0,
      source: "test",
      at: Date.now(),
    });
  }

  onShot(event: ShotEvent): void {
    if (this.phase !== "ready") return;

    const launch = launchFromShot(event);
    const totalDir = clamp(this.aimYaw + launch.direction, -1.15, 1.15);

    this.ballState = createBallState(
      { x: this.teePos.x, y: this.teePos.y + BALL_RADIUS + 0.15, z: this.teePos.z },
      launch.ballSpeedMs,
      launch.launchAngle,
      totalDir,
      launch.backspinRpm,
      launch.sidespinRpm,
    );

    this.followTracker.reset();
    this.shotTeeCamPos.copy(this.computeReadyCamera().camPos);
    this.phase = "flying";
    this.phaseTimer = 0;
    this.flightTime = 0;
    this.totalShots++;

    this.shellGroup.position.set(this.ballState.pos.x, this.ballState.pos.y, this.ballState.pos.z);
    this.shellGroup.visible = true;
    this.trailCount = 0;
    this.pushTrailPoint(this.shellGroup.position);

    // Fire Siege Tank recoil + muzzle blast + audio!
    this.world.triggerTankFire(this.playMode === "range");
    this.shake.kick(0.32);
    this.audio.hit(clamp(launch.ballSpeedMs / 60, 0.4, 1));
    this.audio.tnt();

    this.ctx.showStats({
      shotLabel: this.playMode === "range" ? L("Orbital Artilleri", "Orbital Artillery") : L("Siege Artilleri", "Siege Artillery"),
      measured: event.ballSpeedMs !== undefined,
      distanceM: Math.round(this.aimDistanceM ?? 0),
      ballSpeedMs: launch.ballSpeedMs,
      launchAngleDeg: (launch.launchAngle * 180) / Math.PI,
      scoreLabel: this.playMode === "range" ? L("Eliminerade", "Eliminated") : L("Våg", "Wave"),
      scoreValue: this.playMode === "range" ? String(this.rangeKills) : String(this.wave),
    });
    this.syncHud();
  }

  private pushTrailPoint(pt: THREE.Vector3): void {
    if (this.trailCount >= 90) {
      this.trailPositions.copyWithin(0, 3, 90 * 3);
      this.trailCount = 89;
    }
    const i = this.trailCount * 3;
    this.trailPositions[i] = pt.x;
    this.trailPositions[i + 1] = pt.y;
    this.trailPositions[i + 2] = pt.z;
    this.trailCount++;
    const attr = this.trailGeo.getAttribute("position") as THREE.BufferAttribute;
    attr.needsUpdate = true;
    this.trailGeo.setDrawRange(0, this.trailCount);
  }

  private detonateShell(impactPos: THREE.Vector3): void {
    this.shellGroup.visible = false;
    this.ballState = null;
    this.lastImpactPos.copy(impactPos);
    this.phase = "impact";
    this.phaseTimer = 0;

    // Trigger cinematic fiery plasma fireball
    this.boomSphere.position.copy(impactPos);
    this.boomSphere.scale.setScalar(1.2);
    this.boomMat.color.setHex(this.empReady && this.playMode === "survival" ? 0x38bdf8 : 0xff9f1c);
    this.boomMat.opacity = 0.92;
    this.boomSphere.visible = true;
    this.boomTimer = 0.55;

    // Place charred crater on the battlefield
    const crater = this.craters[this.craterCursor];
    this.craterCursor = (this.craterCursor + 1) % this.craters.length;
    crater.position.set(impactPos.x, getLostTempleHeight(impactPos.x, impactPos.z) + 0.1, impactPos.z);
    crater.visible = true;

    const carryDist = Math.round(Math.hypot(impactPos.x - this.teePos.x, impactPos.z - this.teePos.z));

    if (this.playMode === "range") {
      // Slagfälts-Range: orbital strike obliterates any faction units in blast zone!
      const blastR = 13.0 * getProfileForgiveness().hitRadiusScale;
      const res = this.sim.applyArtilleryStrike(impactPos.x, impactPos.z, blastR);
      this.rangeKills += res.kills;
      if (res.kills > 0) {
        this.accurateShots++;
        if (res.kills > this.bestMultiKill) this.bestMultiKill = res.kills;
      }

      this.fx.spawnShockwave(impactPos, 0xff9f1c, blastR * 1.15, false);
      this.fx.spawnShockwave(impactPos, 0x38bdf8, blastR * 0.72, false);
      this.fx.burstSparks(impactPos, 0xffae34, 42);
      if (res.killedPositions.length > 0) {
        this.spawnBloodSplatter(res.killedPositions);
      }
      for (const kp of res.killedPositions.slice(0, 6)) {
        this.fx.burstSparks(kp, 0xb91c1c, 10);
      }
      this.shake.kick(res.kills >= 4 ? 0.95 : 0.65);
      this.audio.explode();
      if (res.kills >= 3) this.audio.cheer();

      if (res.kills > 0) {
        const parts: string[] = [];
        if (res.byFaction.zerg > 0) parts.push(res.byFaction.zerg + " Zerg");
        if (res.byFaction.protoss > 0) parts.push(res.byFaction.protoss + " Protoss");
        if (res.byFaction.terran > 0) parts.push(res.byFaction.terran + " Terran");
        this.showCallout(
          L("ORBITAL TRÄFF! ×", "ORBITAL HIT! ×") + res.kills + " (" + carryDist + " m)",
          parts.join(" · "),
          "#fbbf24",
        );
      } else {
        this.showCallout(L("NEDSLAG ", "IMPACT ") + carryDist + " m", L("Ingen enhet i sprängradien — justera siktet!", "No units in blast radius — adjust your aim!"), "#94a3b8");
      }
      this.syncHud();
      return;
    }

    // Survival Mode: Precision Siege Artillery vs Zerg Swarm
    const isEmp = this.empReady;
    const blastRadius = (isEmp ? 13.8 : 9.8) * getProfileForgiveness().hitRadiusScale;
    const res = this.swarm.applyExplosion(impactPos.x, impactPos.z, blastRadius, isEmp);

    this.fx.spawnShockwave(impactPos, isEmp ? 0x38bdf8 : 0xff9f1c, blastRadius * 1.1, false);
    this.fx.burstSparks(impactPos, isEmp ? 0x38bdf8 : 0xffae34, 38);
    if (res.killedPositions.length > 0) {
      this.spawnBloodSplatter(res.killedPositions);
    }
    for (const kp of res.killedPositions.slice(0, 8)) {
      this.fx.burstSparks(kp, 0xb91c1c, 10);
    }

    this.shake.kick(res.kills >= 5 || res.ultralisksKilled > 0 ? 1.0 : 0.65);
    this.audio.explode();
    if (isEmp) this.audio.zap();

    if (res.kills > 0 || res.damaged > 0) {
      this.totalKills += res.kills;
      this.accurateShots++;
      this.streak++;
      if (res.kills > this.bestMultiKill) this.bestMultiKill = res.kills;

      // Consume EMP if used; recharge EMP when streak >= 2
      if (isEmp) {
        this.empReady = false;
      } else if (this.streak >= 2) {
        this.empReady = true;
      }

      if (res.ultralisksKilled > 0) {
        this.audio.cheer();
        this.showCallout(L("ULTRALISK ELIMINERAD! ×", "ULTRALISK ELIMINATED! ×") + res.kills, L("Direktträff på ", "Direct hit at ") + carryDist + " m!", "#facc15");
      } else if (res.kills >= 4) {
        this.audio.cheer();
        this.showCallout(
          (isEmp ? L("EMP-DIREKTTRÄFF! ×", "EMP DIRECT HIT! ×") : L("DIREKTTRÄFF! ×", "DIRECT HIT! ×")) + res.kills,
          carryDist + L(" m · Svärm utplånad!", " m · Swarm obliterated!"),
          isEmp ? "#38bdf8" : "#fbbf24",
        );
      } else if (res.kills > 0) {
        this.showCallout(
          L("TRÄFF! ×", "HIT! ×") + res.kills + " (" + carryDist + " m)",
          this.empReady ? L("EMP ÖVERLADDAD på nästa skott!", "EMP OVERCHARGED on next shot!") : L("Bra precision — håll svärmen borta!", "Great accuracy — hold back the swarm!"),
          "#4ade80",
        );
      } else {
        this.showCallout(L("SKADA PÅ MÅL (", "TARGET DAMAGED (") + carryDist + " m)", L("Ultralisk/Hydralisk sårad — följ upp!", "Ultralisk/Hydralisk wounded — follow up!"), "#fb923c");
      }
    } else {
      this.streak = 0;
      this.empReady = false;
      this.showCallout("MISS (" + carryDist + " m)", L("Zerg-svärmen avancerar uppför rampen!", "The Zerg swarm advances up the ramp!"), "#f87171");
    }

    this.syncHud();
  }

  private resolvePostImpact(): void {
    if (this.playMode === "range") {
      this.phase = "ready";
      this.phaseTimer = 0;
      this.syncHud();
      return;
    }

    // Check if wave is completely cleared!
    if (this.swarm.aliveCount() === 0) {
      this.wave++;
      this.baseHp = Math.min(100, this.baseHp + 10);
      const spawned = this.swarm.spawnWave(this.wave);
      this.audio.cheer();
      this.showCallout(
        L("VÅG ", "WAVE ") + (this.wave - 1) + L(" RENSAD! +10% BAS-HP", " CLEARED! +10% BASE HP"),
        spawned.hasUltralisk
          ? L("VARNING: ULTRALISK BOSS I VÅG ", "WARNING: ULTRALISK BOSS IN WAVE ") + this.wave + "!"
          : L("Våg ", "Wave ") + this.wave + L(" anfaller (", " incoming (") + spawned.total + " Zerg)!",
        spawned.hasUltralisk ? "#f87171" : "#38bdf8",
      );
      this.phase = "ready";
      this.phaseTimer = 0;
      this.syncHud();
      return;
    }

    // Surviving Zerg rush closer toward the ramp & Bunkers!
    const rush = this.swarm.triggerRushAdvance();
    this.phase = "rush";
    this.phaseTimer = 0;

    if (rush.baseDamage > 0) {
      this.baseHp = Math.max(0, this.baseHp - rush.baseDamage);
      this.world.triggerBunkerFire();
      this.audio.coreHit();
      this.shake.kick(0.75);
      this.alarmTimer = 1.2;
      this.showCallout(
        "VARNING: ZERG VID RAMPEN! -" + rush.baseDamage + "% BAS-HP",
        rush.attackersAtRamp + " enheter angriper bunkrarna!",
        "#ef4444",
      );
    }
    this.syncHud();
  }

  private computeReadyCamera(): { camPos: THREE.Vector3; lookAt: THREE.Vector3 } {
    if (this.playMode === "range") {
      const panX = Math.sin(this.aimYaw) * 14;
      return {
        camPos: new THREE.Vector3(this.teePos.x - Math.sin(this.aimYaw) * 6, this.teePos.y + 11.5, this.teePos.z + 14.5),
        lookAt: new THREE.Vector3(panX * 2.8, 1.5, -96),
      };
    }

    const fwdX = Math.sin(this.aimYaw);
    const fwdZ = -Math.cos(this.aimYaw);
    return {
      camPos: new THREE.Vector3(
        this.teePos.x - fwdX * 14.5,
        this.teePos.y + 8.6,
        this.teePos.z - fwdZ * 14.5,
      ),
      lookAt: new THREE.Vector3(
        this.teePos.x + fwdX * 76,
        2.6,
        this.teePos.z + fwdZ * 76,
      ),
    };
  }

  update(dt: number): void {
    const step = Math.min(dt, 0.05);
    this.elapsed += step;
    this.phaseTimer += step;

    // Continuous Vespene Geyser green gas puffs
    this.vespeneTimer += step;
    if (this.vespeneTimer >= 0.35) {
      this.vespeneTimer = 0;
      this.fx.emitSteam(this.world.vespenePos, 0x4ade80, 1);
    }

    // Rotate tactical Siege Target Reticle
    if (this.reticleGroup.visible) {
      this.reticleOuter.rotation.z += step * 1.4;
      this.reticleInner.rotation.z -= step * 2.2;
      const mat = this.reticleOuter.material as THREE.MeshBasicMaterial;
      mat.color.setHex(this.empReady && this.playMode === "survival" ? 0x22d3ee : 0xfacc15);
    }

    // Update world, Zerg swarm, live 3-faction battlefield sim, and FX
    this.world.update(step, this.elapsed, this.aimYaw, this.baseHp / 100);
    if (this.playMode === "survival") {
      this.swarm.update(step, this.elapsed);
    } else {
      this.sim.update(step, this.elapsed);
    }
    this.fx.update(step);
    this.updateBlood(step);

    // Phase state machine
    if (this.phase === "flying" && this.ballState) {
      this.flightTime += step;
      const subSteps = 3;
      const subDt = step / subSteps;
      let detonated = false;

      for (let i = 0; i < subSteps; i++) {
        const groundY = getLostTempleHeight(this.ballState.pos.x, this.ballState.pos.z);
        const res = stepBall(this.ballState, subDt, groundY);
        if (
          (res.bounced && this.flightTime > 0.16) ||
          res.stopped ||
          this.ballState.pos.y <= groundY + 0.16 ||
          this.flightTime > 8.5
        ) {
          const impact = new THREE.Vector3(this.ballState.pos.x, groundY + 0.25, this.ballState.pos.z);
          this.detonateShell(impact);
          detonated = true;
          break;
        }
      }

      if (!detonated && this.ballState) {
        this.shellGroup.position.set(this.ballState.pos.x, this.ballState.pos.y, this.ballState.pos.z);
        this.pushTrailPoint(this.shellGroup.position);
      }
    } else if (this.phase === "impact") {
      if (this.phaseTimer >= 1.15) {
        this.resolvePostImpact();
      }
    } else if (this.phase === "rush") {
      if (!this.swarm.isRushing() && this.phaseTimer >= 1.1) {
        if (this.baseHp <= 0) {
          this.phase = "gameover";
          this.audio.coreHit();
          this.showGameOver();
          this.syncHud();
        } else {
          this.phase = "ready";
          this.phaseTimer = 0;
          this.syncHud();
        }
      }
    }

    // Dynamic GSPro-style camera framing
    const shakeOff = this.shake.update(step);
    let desiredPos: THREE.Vector3;
    let desiredLook: THREE.Vector3;

    if (this.phase === "flying" && this.ballState) {
      const bp = this.ballState.pos;
      const distFromTee = Math.hypot(bp.x - this.teePos.x, bp.z - this.teePos.z);
      const followBlend = this.followTracker.step(step, distFromTee);
      const chasePos = new THREE.Vector3(
        bp.x * 0.55,
        Math.max(bp.y + 14, this.playMode === "range" ? 26 : 16),
        bp.z + 28,
      );
      desiredPos = new THREE.Vector3().lerpVectors(this.shotTeeCamPos, chasePos, followBlend);
      desiredPos.y += Math.sin(followBlend * Math.PI) * 2.0;
      const teeBallLook = new THREE.Vector3(bp.x, Math.max(1.0, bp.y), bp.z);
      const chaseLook = new THREE.Vector3(bp.x, Math.max(0.5, bp.y * 0.45), bp.z - 8);
      desiredLook = teeBallLook.lerp(chaseLook, followBlend);
    } else if (this.phase === "impact") {
      desiredPos = new THREE.Vector3(
        this.lastImpactPos.x * 0.65,
        Math.max(this.lastImpactPos.y + 18, 20),
        this.lastImpactPos.z + 30,
      );
      desiredLook = this.lastImpactPos;
    } else {
      const readyCam = this.computeReadyCamera();
      desiredPos = readyCam.camPos;
      desiredLook = readyCam.lookAt;
    }

    const lerpRate = Math.min(1, step * 5.2);
    this.camera.position.lerp(desiredPos, lerpRate);
    this.lookTarget.lerp(desiredLook, lerpRate);
    this.camera.position.add(shakeOff);
    this.camera.lookAt(this.lookTarget);

    // Animate fiery detonation fireball
    if (this.boomTimer > 0) {
      this.boomTimer = Math.max(0, this.boomTimer - step);
      const prog = 1 - this.boomTimer / 0.55;
      const radius = 1.4 + prog * 9.2;
      this.boomSphere.scale.set(radius, radius * 0.65, radius);
      this.boomMat.opacity = Math.max(0, (1 - prog) * 0.88);
      if (this.boomTimer === 0) this.boomSphere.visible = false;
    }

    // Fade callout & alarm flash
    if (this.calloutTimer > 0) {
      this.calloutTimer = Math.max(0, this.calloutTimer - step);
      if (this.calloutTimer === 0 && this.calloutEl) {
        this.calloutEl.style.opacity = "0";
      }
    }
    if (this.alarmTimer > 0) {
      this.alarmTimer = Math.max(0, this.alarmTimer - step);
      if (this.alarmOverlayEl) {
        this.alarmOverlayEl.style.opacity = String(clamp(this.alarmTimer * 0.55, 0, 0.55));
      }
    }
  }

  render(renderer: THREE.WebGLRenderer): void {
    this.aaa.ensure(renderer);
    renderer.render(this.scene, this.camera);
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  private mountHud(): void {
    if (typeof document === "undefined") return;

    const root = document.createElement("div");
    root.id = "lost-temple-hud";
    root.style.cssText =
      "position:fixed;inset:0;pointer-events:none;z-index:25;font-family:system-ui,-apple-system,sans-serif;color:#e2e8f0;";

    root.innerHTML =
      '<div id="lt-topbar" style="position:absolute;top:14px;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:14px;background:rgba(7,13,24,0.86);border:1px solid rgba(56,189,248,0.45);border-radius:14px;padding:9px 18px;box-shadow:0 8px 28px rgba(0,0,0,0.55);backdrop-filter:blur(8px);pointer-events:auto;">' +
      '  <div style="display:flex;background:rgba(15,23,42,0.9);border-radius:9px;padding:3px;border:1px solid rgba(148,163,184,0.28);">' +
      '    <button id="lt-mode-survival" style="border:none;border-radius:7px;padding:6px 13px;font-weight:800;font-size:13px;cursor:pointer;letter-spacing:0.4px;transition:all 0.15s;">' + L("Överlevnad", "Survival") + '</button>' +
      '    <button id="lt-mode-range" style="border:none;border-radius:7px;padding:6px 13px;font-weight:800;font-size:13px;cursor:pointer;letter-spacing:0.4px;transition:all 0.15s;">' + L("Slagfälts-Range", "Battlefield Range") + '</button>' +
      '  </div>' +
      '  <div id="lt-stats" style="display:flex;align-items:center;gap:16px;font-size:13px;font-weight:700;white-space:nowrap;"></div>' +
      '</div>' +
      '<div id="lt-callout" style="position:absolute;top:18%;left:50%;transform:translateX(-50%);text-align:center;opacity:0;transition:opacity 0.25s;text-shadow:0 4px 18px rgba(0,0,0,0.85);">' +
      '  <div id="lt-callout-title" style="font-size:38px;font-weight:900;letter-spacing:1.2px;"></div>' +
      '  <div id="lt-callout-sub" style="font-size:17px;font-weight:700;color:#e2e8f0;margin-top:4px;"></div>' +
      '</div>' +
      '<div id="lt-footer" style="position:absolute;bottom:50px;left:50%;transform:translateX(-50%);background:rgba(7,13,24,0.72);border:1px solid rgba(56,189,248,0.28);border-radius:999px;padding:6px 16px;font-size:12px;font-weight:600;color:#94a3b8;letter-spacing:0.3px;">' + L("Klicka: sikta · Shift+klick: testslag · Esc: Meny", "Click: aim · Shift+click: test shot · Esc: Menu") + '</div>' +
      '<div id="lt-alarm" style="position:fixed;inset:0;pointer-events:none;background:radial-gradient(circle,transparent 48%,rgba(239,68,68,0.65) 100%);opacity:0;transition:opacity 0.15s;"></div>' +
      '<div id="lt-gameover" style="display:none;position:fixed;inset:0;background:rgba(4,8,16,0.82);backdrop-filter:blur(6px);align-items:center;justify-content:center;pointer-events:auto;">' +
      '  <div style="background:linear-gradient(160deg,#0f172a,#1e1b2e);border:2px solid #ef4444;border-radius:20px;padding:32px 42px;text-align:center;max-width:480px;box-shadow:0 20px 60px rgba(0,0,0,0.75);">' +
      '    <div style="font-size:34px;font-weight:900;color:#f87171;letter-spacing:1.4px;">' + L("BASEN FALLER", "BASE FALLEN") + '</div>' +
      '    <div style="font-size:14px;color:#94a3b8;margin-top:4px;font-weight:700;">GAME OVER — LOST TEMPLE</div>' +
      '    <div id="lt-go-stats" style="margin:20px 0;display:grid;grid-template-columns:1fr 1fr;gap:10px;text-align:left;font-size:14px;"></div>' +
      '    <div style="display:flex;gap:12px;justify-content:center;margin-top:20px;">' +
      '      <button id="lt-btn-retry" style="background:#38bdf8;color:#081220;border:none;border-radius:10px;padding:11px 24px;font-weight:900;font-size:15px;cursor:pointer;">' + t("common.playAgain") + '</button>' +
      '      <button id="lt-btn-menu" style="background:rgba(148,163,184,0.2);color:#e2e8f0;border:1px solid rgba(148,163,184,0.4);border-radius:10px;padding:11px 24px;font-weight:800;font-size:15px;cursor:pointer;">' + t("common.menu") + '</button>' +
      '    </div>' +
      '  </div>' +
      '</div>';

    document.body.appendChild(root);
    this.hudRoot = root;
    this.calloutEl = root.querySelector("#lt-callout");
    this.gameOverEl = root.querySelector("#lt-gameover");
    this.alarmOverlayEl = root.querySelector("#lt-alarm");

    root.querySelector("#lt-mode-survival")?.addEventListener("click", (e) => {
      e.stopPropagation();
      this.setPlayMode("survival");
    });
    root.querySelector("#lt-mode-range")?.addEventListener("click", (e) => {
      e.stopPropagation();
      this.setPlayMode("range");
    });
    root.querySelector("#lt-btn-retry")?.addEventListener("click", (e) => {
      e.stopPropagation();
      this.restart();
    });
    root.querySelector("#lt-btn-menu")?.addEventListener("click", (e) => {
      e.stopPropagation();
      this.ctx.enterWorld();
    });

    this.syncHud();
  }

  private showCallout(title: string, sub: string, color: string): void {
    if (!this.calloutEl) return;
    const t = this.calloutEl.querySelector("#lt-callout-title") as HTMLElement | null;
    const s = this.calloutEl.querySelector("#lt-callout-sub") as HTMLElement | null;
    if (t) {
      t.textContent = title;
      t.style.color = color;
    }
    if (s) s.textContent = sub;
    this.calloutEl.style.opacity = "1";
    this.calloutTimer = 2.6;
  }

  private showGameOver(): void {
    if (!this.gameOverEl) return;
    const prec = this.totalShots > 0 ? Math.round((this.accurateShots / this.totalShots) * 100) : 0;
    const stats = this.gameOverEl.querySelector("#lt-go-stats");
    if (stats) {
      stats.innerHTML =
        '<div style="background:rgba(15,23,42,0.8);padding:10px 12px;border-radius:10px;"><div style="color:#94a3b8;font-size:11px;">' + L("VÅG NÅDD", "WAVE REACHED") + '</div><div style="font-size:20px;font-weight:900;color:#38bdf8;">' + this.wave + '</div></div>' +
        '<div style="background:rgba(15,23,42,0.8);padding:10px 12px;border-radius:10px;"><div style="color:#94a3b8;font-size:11px;">' + L("ZERG ELIMINERADE", "ZERG ELIMINATED") + '</div><div style="font-size:20px;font-weight:900;color:#fbbf24;">' + this.totalKills + '</div></div>' +
        '<div style="background:rgba(15,23,42,0.8);padding:10px 12px;border-radius:10px;"><div style="color:#94a3b8;font-size:11px;">' + L("PRECISION", "ACCURACY") + '</div><div style="font-size:20px;font-weight:900;color:#4ade80;">' + prec + '%</div></div>' +
        '<div style="background:rgba(15,23,42,0.8);padding:10px 12px;border-radius:10px;"><div style="color:#94a3b8;font-size:11px;">' + L("BÄSTA MULTI-KILL", "BEST MULTI-KILL") + '</div><div style="font-size:20px;font-weight:900;color:#f472b6;">×' + this.bestMultiKill + '</div></div>';
    }
    this.gameOverEl.style.display = "flex";
  }

  private hideGameOver(): void {
    if (this.gameOverEl) this.gameOverEl.style.display = "none";
  }

  private syncHud(): void {
    if (!this.hudRoot) return;
    const btnSurv = this.hudRoot.querySelector("#lt-mode-survival") as HTMLElement | null;
    const btnRange = this.hudRoot.querySelector("#lt-mode-range") as HTMLElement | null;
    if (btnSurv && btnRange) {
      const isSurv = this.playMode === "survival";
      btnSurv.textContent = L("Överlevnad", "Survival");
      btnRange.textContent = L("Slagfälts-Range", "Battlefield Range");
      const footerEl = this.hudRoot.querySelector("#lt-footer");
      if (footerEl) footerEl.textContent = L("Klicka: sikta · Shift+klick: testslag · Esc: Meny", "Click: aim · Shift+click: test shot · Esc: Menu");
      btnSurv.style.background = isSurv ? "#38bdf8" : "transparent";
      btnSurv.style.color = isSurv ? "#081220" : "#94a3b8";
      btnRange.style.background = !isSurv ? "#f59e0b" : "transparent";
      btnRange.style.color = !isSurv ? "#081220" : "#94a3b8";
    }

    const statsEl = this.hudRoot.querySelector("#lt-stats");
    if (!statsEl) return;

    const aimStr = this.aimDistanceM !== null ? Math.round(this.aimDistanceM) + " m" : "—";

    if (this.playMode === "range") {
      statsEl.innerHTML =
        '<span><span style="color:#94a3b8;">' + L("STRID:", "BATTLE:") + '</span> <span style="color:#fbbf24;">Terran vs Protoss vs Zerg</span></span>' +
        '<span><span style="color:#94a3b8;">' + L("ENHETER:", "UNITS:") + '</span> <span style="color:#38bdf8;">' + this.sim.aliveCount() + '</span></span>' +
        '<span><span style="color:#94a3b8;">' + L("MÅL:", "TARGET:") + '</span> <span style="color:#facc15;">' + aimStr + '</span></span>' +
        '<span><span style="color:#94a3b8;">' + L("ELIMINERADE:", "ELIMINATED:") + '</span> <span style="color:#4ade80;">' + this.rangeKills + '</span></span>';
      return;
    }

    const hpColor = this.baseHp > 55 ? "#22c55e" : this.baseHp > 28 ? "#f59e0b" : "#ef4444";
    const nearest = this.swarm.nearestDistanceM();
    const nearStr = nearest !== null ? Math.round(nearest) + " m" : "—";
    const prec = this.totalShots > 0 ? Math.round((this.accurateShots / this.totalShots) * 100) : 100;
    const empBadge = this.empReady
      ? '<span style="background:#0ea5e9;color:#081220;padding:2px 8px;border-radius:6px;font-weight:900;">' + L("EMP REDO", "EMP READY") + '</span>'
      : "";

    statsEl.innerHTML =
      '<span><span style="color:#94a3b8;">' + L("VÅG", "WAVE") + '</span> <span style="color:#38bdf8;font-size:15px;">' + this.wave + '</span></span>' +
      '<span style="display:flex;align-items:center;gap:6px;"><span style="color:#94a3b8;">' + L("BAS-HP", "BASE HP") + '</span>' +
      '  <span style="width:74px;height:10px;background:#1e293b;border-radius:5px;overflow:hidden;display:inline-block;">' +
      '    <span style="display:block;height:100%;width:' + this.baseHp + '%;background:' + hpColor + ';"></span>' +
      '  </span>' +
      '  <span style="color:' + hpColor + ';">' + this.baseHp + '%</span>' +
      '</span>' +
      '<span><span style="color:#94a3b8;">ZERG:</span> <span style="color:#f472b6;">' + this.swarm.aliveCount() + '</span></span>' +
      '<span><span style="color:#94a3b8;">' + L("NÄRMAST:", "NEAREST:") + '</span> <span style="color:#fb923c;">' + nearStr + '</span></span>' +
      '<span><span style="color:#94a3b8;">' + L("MÅL:", "TARGET:") + '</span> <span style="color:#facc15;">' + aimStr + '</span></span>' +
      '<span><span style="color:#94a3b8;">KILLS:</span> <span style="color:#4ade80;">' + this.totalKills + '</span></span>' +
      '<span><span style="color:#94a3b8;">PREC:</span> ' + prec + '%</span>' +
      '<span style="color:#c084fc;">' + tacticalRank(this.totalKills) + '</span>' +
      empBadge;
  }

  private clearBlood(): void {
    this.bloodDrops.length = 0;
    this.bloodDropMesh.count = 0;
    this.bloodPoolCount = 0;
    this.bloodPoolCursor = 0;
    this.bloodPoolMesh.count = 0;
  }

  private addBloodPool(x: number, z: number, radius: number): void {
    const idx = this.bloodPoolCursor;
    this.bloodPoolCursor = (this.bloodPoolCursor + 1) % MAX_BLOOD_POOLS;
    if (this.bloodPoolCount < MAX_BLOOD_POOLS) this.bloodPoolCount++;

    const y = getLostTempleHeight(x, z) + 0.08 + (idx % 5) * 0.004;
    this.bloodDummy.position.set(x, y, z);
    this.bloodDummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
    const sx = radius * (0.85 + Math.random() * 0.45);
    const sz = radius * (0.85 + Math.random() * 0.45);
    this.bloodDummy.scale.set(sx, 1, sz);
    this.bloodDummy.updateMatrix();
    this.bloodPoolMesh.setMatrixAt(idx, this.bloodDummy.matrix);

    const shade = 0.55 + Math.random() * 0.45;
    this.bloodColor.setRGB(0.68 * shade, 0.04 * shade, 0.07 * shade);
    this.bloodPoolMesh.setColorAt(idx, this.bloodColor);
    this.bloodPoolMesh.count = this.bloodPoolCount;
    this.bloodPoolMesh.instanceMatrix.needsUpdate = true;
    if (this.bloodPoolMesh.instanceColor) this.bloodPoolMesh.instanceColor.needsUpdate = true;
  }

  private spawnBloodSplatter(positions: THREE.Vector3[]): void {
    const sample = positions.slice(0, 30);
    for (const kp of sample) {
      this.addBloodPool(kp.x, kp.z, 1.35 + Math.random() * 1.15);
      this.addBloodPool(
        kp.x + (Math.random() - 0.5) * 1.8,
        kp.z + (Math.random() - 0.5) * 1.8,
        0.75 + Math.random() * 0.85,
      );

      const dropsPerKill = sample.length > 12 ? 7 : 11;
      for (let i = 0; i < dropsPerKill; i++) {
        if (this.bloodDrops.length >= MAX_BLOOD_DROPS) this.bloodDrops.shift();
        const a = Math.random() * Math.PI * 2;
        const spd = 2.4 + Math.random() * 7.8;
        const maxLife = 0.45 + Math.random() * 0.55;
        this.bloodDrops.push({
          x: kp.x + (Math.random() - 0.5) * 0.5,
          y: kp.y + 0.25 + Math.random() * 0.4,
          z: kp.z + (Math.random() - 0.5) * 0.5,
          vx: Math.cos(a) * spd,
          vy: 3.4 + Math.random() * 6.8,
          vz: Math.sin(a) * spd,
          scale: 0.65 + Math.random() * 1.15,
          life: maxLife,
          maxLife,
        });
      }
    }
  }

  private updateBlood(dt: number): void {
    if (this.bloodDrops.length === 0) {
      if (this.bloodDropMesh.count !== 0) this.bloodDropMesh.count = 0;
      return;
    }
    for (let i = this.bloodDrops.length - 1; i >= 0; i--) {
      const d = this.bloodDrops[i];
      d.vy -= 18.5 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      d.life -= dt;
      const floorY = getLostTempleHeight(d.x, d.z) + 0.08;
      if (d.y <= floorY) {
        this.addBloodPool(d.x, d.z, 0.55 + d.scale * 0.45);
        this.bloodDrops.splice(i, 1);
      } else if (d.life <= 0) {
        this.bloodDrops.splice(i, 1);
      }
    }
    this.bloodDropMesh.count = this.bloodDrops.length;
    for (let i = 0; i < this.bloodDrops.length; i++) {
      const d = this.bloodDrops[i];
      const t = Math.max(0.15, d.life / d.maxLife);
      this.bloodDummy.position.set(d.x, d.y, d.z);
      this.bloodDummy.rotation.set(0, 0, 0);
      this.bloodDummy.scale.set(d.scale * t, d.scale * t * 1.2, d.scale * t);
      this.bloodDummy.updateMatrix();
      this.bloodDropMesh.setMatrixAt(i, this.bloodDummy.matrix);
      this.bloodColor.setRGB(0.75 + (i % 3) * 0.08, 0.04, 0.06);
      this.bloodDropMesh.setColorAt(i, this.bloodColor);
    }
    if (this.bloodDrops.length > 0) {
      this.bloodDropMesh.instanceMatrix.needsUpdate = true;
      if (this.bloodDropMesh.instanceColor) this.bloodDropMesh.instanceColor.needsUpdate = true;
    }
  }

  dispose(): void {
    this.unsubLocale?.();
    this.unsubLocale = null;
    if (this.hudRoot) {
      this.hudRoot.remove();
      this.hudRoot = null;
    }
    this.trailGeo.dispose();
    this.aimLineGeo.dispose();
    this.swarm.dispose();
    this.sim.dispose();
    this.fx.dispose();
    this.bloodDropMesh.geometry.dispose();
    (this.bloodDropMesh.material as THREE.Material).dispose();
    this.bloodPoolMesh.geometry.dispose();
    (this.bloodPoolMesh.material as THREE.Material).dispose();
    this.bloodSplatTex?.dispose();
    this.world.dispose();
    this.aaa.dispose();
  }
}

