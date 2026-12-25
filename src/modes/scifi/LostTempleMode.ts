import * as THREE from "three";
import { L, onLocaleChange } from "../../i18n/index";
import type { GameAudio } from "../../core/audio";
import type { BallReadyEvent, ShotEvent, ShotImpactEvent } from "../../core/events";
import { GSPRO_FOLLOW_PRESETS, GsproFollowTracker } from "../../core/gsproFollow";
import { getProfileForgiveness } from "../../core/playerProfile";
import { BALL_RADIUS, createBallState, stepBall, type BallState } from "../../physics/golfBall";
import { launchFromShot } from "../../physics/launch";
import { AaaFxSystem, CameraShake, createAaaSceneHandle, type AaaSceneHandle } from "../shared/aaaVisuals";
import { createAtmosphere, type AtmosphereHandle } from "../../core/atmosphere";
import type { GameMode, ModeContext } from "../types";
import { BUILD_COSTS, ConquestSim, type BuildOptionId, type EnemyStructure, type EnemyUnit, type ImpactOutcome } from "./lostTemple/conquestSim";
import { LostTempleHud } from "./lostTemple/hud";
import {
  clampToPlayableMap,
  getLostTempleMapHeight,
  isPlayableGround,
  LOST_TEMPLE_BASES,
  RANGE_TEE_POS,
  type BaseId,
} from "./lostTemple/mapLayout";
import { buildLostTempleWorld, type LostTempleWorldHandle } from "./lostTemple/mapVisuals";

export type LostTemplePlayMode = "conquest" | "range";
type Phase = "ready" | "flying" | "impact" | "victory";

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

type ShockwaveFx = {
  ring: THREE.Mesh;
  flash: THREE.Mesh;
  nukeCloud?: THREE.Group;
  age: number;
  duration: number;
  maxScale: number;
};

const MAX_BLOOD_DROPS = 260;
const MAX_BLOOD_POOLS = 200;

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/** A target the tank lines up on by itself: a pack of units (followed by one of them) or a building. */
type TrackedTarget = { x: number; z: number; score: number; unit?: EnemyUnit; structure?: EnemyStructure };

type DistanceTag = { sprite: THREE.Sprite; set: (text: string) => void };

const RANGE_RING_RADII = [50, 100, 150, 200];

/** A small always-readable "132 m" tag that floats over a target, the same size on screen at any range. */
function createDistanceTag(color: string, scaleX: number): DistanceTag | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 96;
  const ctx = canvas.getContext?.("2d");
  if (!ctx) return null;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, sizeAttenuation: false }),
  );
  sprite.scale.set(scaleX, scaleX * (96 / 256), 1);
  sprite.renderOrder = 50;
  let shown = "";
  return {
    sprite,
    set: (text: string) => {
      if (text === shown) return;
      shown = text;
      ctx.clearRect(0, 0, 256, 96);
      ctx.fillStyle = "rgba(6, 10, 22, 0.78)";
      ctx.beginPath();
      ctx.roundRect?.(6, 10, 244, 76, 22);
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.fillStyle = color;
      let px = 52;
      ctx.font = "900 " + px + "px system-ui, sans-serif";
      while (px > 26 && ctx.measureText(text).width > 224) {
        px -= 2;
        ctx.font = "900 " + px + "px system-ui, sans-serif";
      }
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text, 128, 50);
      tex.needsUpdate = true;
    },
  };
}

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
    g.addColorStop(0.55, "rgba(165, 14, 24, 0.86)");
    g.addColorStop(1, "rgba(95, 6, 12, 0)");
    ctx.fillStyle = g;
  } else {
    ctx.fillStyle = "rgba(145, 12, 20, 0.9)";
  }
  ctx.beginPath();
  ctx.arc(cx, cy, 42, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(150, 10, 18, 0.88)";
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + (i % 3) * 0.21;
    const d = 28 + (i % 4) * 7.2;
    const r = 3.2 + (i % 3) * 3.0;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export class LostTempleMode implements GameMode {
  readonly id = "lost-temple" as const;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(56, 16 / 9, 0.2, 650);

  private readonly audio: GameAudio;
  private readonly ctx: ModeContext;
  private readonly aaa: AaaSceneHandle;
  private readonly atmosphere: AtmosphereHandle;
  private readonly fx: AaaFxSystem;
  private readonly shake = new CameraShake();
  private readonly follow = new GsproFollowTracker(GSPRO_FOLLOW_PRESETS.longRange);
  private readonly world: LostTempleWorldHandle;
  private readonly sim = new ConquestSim();
  private readonly hud: LostTempleHud;

  // Game mode & state
  private playMode: LostTemplePlayMode = "conquest";
  private phase: Phase = "ready";
  private elapsed = 0;
  private impactTimer = 0;
  private passiveIncomeTimer = 0;
  private hudThrottle = 0;

  // Player Tank position & smooth advance
  private playerX = RANGE_TEE_POS.x;
  private playerZ = RANGE_TEE_POS.z;
  private targetPlayerX = RANGE_TEE_POS.x;
  private targetPlayerZ = RANGE_TEE_POS.z;
  private aimX = 0;
  private aimZ = 50;
  private tankRecoil = 0;

  // Economy & progression (Conquest)
  private minerals = 100;
  private gas = 25;
  private nukeArmed = false;
  private templeOwner: "terran" | "zerg" | "neutral" = "zerg";
  private controlledBases: BaseId[] = ["south"];
  private totalKills = 0;
  private totalShots = 0;
  private streak = 0;
  private lastShotDistM: number | null = null;

  // Ball / Siege Tank shell physics
  private ballState: BallState = createBallState({ x: 0, y: 5, z: 102 }, 0, 0, 0, 0, 0);
  private readonly shellMesh: THREE.Mesh;
  private readonly shellLight: THREE.PointLight;
  private shotStartPos = new THREE.Vector3();
  private shotAimDirX = 0;
  private shotAimDirZ = -1;
  private shotIsNuke = false;
  private shotFlightTime = 0;

  // Aim reticle + Nuke targeting laser
  private readonly reticleGroup = new THREE.Group();
  /** Distance tags (Conquest): one over the aim point, one over every Zerg base still standing. */
  private readonly aimTag = createDistanceTag("#facc15", 0.105);
  private readonly baseTags: DistanceTag[] = [];
  private readonly rangeRings = new THREE.Group();
  private readonly ringTags: DistanceTag[] = [];
  /** True while the aim point is one the player picked; false when the tank lined itself up. */
  private manualAim = false;
  /** What the tank has lined itself up on (Conquest), followed while it moves. */
  private tracked: TrackedTarget | null = null;
  private retargetIn = 0;
  private readonly reticleRingMat: THREE.MeshBasicMaterial;
  private readonly nukeLaserMesh: THREE.Mesh;

  // Shockwaves & Blood Gore system
  private readonly shockwaves: ShockwaveFx[] = [];
  private readonly bloodDrops: BloodDrop[] = [];
  private readonly bloodDropInstanced: THREE.InstancedMesh;
  private readonly bloodPools: THREE.Mesh[] = [];
  private bloodPoolCursor = 0;
  private readonly bloodPoolTex: THREE.CanvasTexture | null;
  private readonly dummyObj = new THREE.Object3D();

  // Camera smoothing
  private readonly camPos = new THREE.Vector3(0, 22, 124);
  private readonly camLook = new THREE.Vector3(0, 3, 50);

  // Input listeners
  private readonly raycaster = new THREE.Raycaster();
  private onKeyDownBound: ((ev: KeyboardEvent) => void) | null = null;
  private unsubLocale: (() => void) | null = null;

  constructor(audio: GameAudio, ctx: ModeContext) {
    this.audio = audio;
    this.ctx = ctx;

    this.scene.background = new THREE.Color(0x16242b);
    this.scene.fog = new THREE.FogExp2(0x1c2d33, 0.0022);

    this.aaa = createAaaSceneHandle(this.scene, "cyber-field");
    this.atmosphere = createAtmosphere(this.scene, "alien-temple", { centerZ: -30 });

    // Warm StarCraft jungle sunlight + crisp specular rim fill so riveted Terran steel & wet Zerg chitin pop
    const hemi = new THREE.HemisphereLight(0xa5d8ff, 0x203524, 0.88);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xffecc2, 2.65);
    sun.position.set(88, 108, 62);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.55);
    rimLight.position.set(-90, 55, -85);
    this.scene.add(rimLight);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 360;
    sun.shadow.camera.left = -155;
    sun.shadow.camera.right = 155;
    sun.shadow.camera.top = 155;
    sun.shadow.camera.bottom = -155;
    sun.shadow.bias = -0.0005;
    this.scene.add(sun);

    this.fx = new AaaFxSystem();
    this.scene.add(this.fx.group);

    this.world = buildLostTempleWorld(this.scene);
    this.scene.add(this.sim.group);

    // Artillery Shell / Golf Ball visual
    this.shellMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.45, 12, 10),
      new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        emissive: 0xf59e0b,
        emissiveIntensity: 1.4,
        roughness: 0.2,
      }),
    );
    this.shellMesh.visible = false;
    this.scene.add(this.shellMesh);

    this.shellLight = new THREE.PointLight(0xfbbf24, 0, 28);
    this.scene.add(this.shellLight);

    // Aim Reticle & Nuke Laser
    this.reticleRingMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
    });
    const outerRing = new THREE.Mesh(new THREE.RingGeometry(2.6, 3.3, 32), this.reticleRingMat);
    outerRing.rotation.x = -Math.PI / 2;
    this.reticleGroup.add(outerRing);

    const innerDot = new THREE.Mesh(
      new THREE.CircleGeometry(0.8, 16),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, side: THREE.DoubleSide }),
    );
    innerDot.rotation.x = -Math.PI / 2;
    this.reticleGroup.add(innerDot);

    this.nukeLaserMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.28, 70, 8),
      new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.72 }),
    );
    this.nukeLaserMesh.position.y = 35;
    this.nukeLaserMesh.visible = false;
    this.reticleGroup.add(this.nukeLaserMesh);
    this.scene.add(this.reticleGroup);
    if (this.aimTag) this.scene.add(this.aimTag.sprite);
    for (let i = 0; i < 9; i++) {
      const tag = createDistanceTag("#f0abfc", 0.082);
      if (!tag) break;
      tag.sprite.visible = false;
      this.baseTags.push(tag);
      this.scene.add(tag.sprite);
    }
    // Range rings around the tank every 50 m, each with its distance written on it: how far anything
    // on the map is can be read straight off the ground.
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthTest: false });
    for (const r of RANGE_RING_RADII) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(r - 0.45, r + 0.45, 96), ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.renderOrder = 40;
      this.rangeRings.add(ring);
      const tag = createDistanceTag("#7dd3fc", 0.06);
      if (tag) {
        tag.set(r + " m");
        this.ringTags.push(tag);
        this.scene.add(tag.sprite);
      }
    }
    this.rangeRings.visible = false;
    this.scene.add(this.rangeRings);

    // Crimson Blood Gore Drops (InstancedMesh)
    const dropGeo = new THREE.SphereGeometry(0.18, 5, 4);
    const dropMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.35, metalness: 0.1 });
    this.bloodDropInstanced = new THREE.InstancedMesh(dropGeo, dropMat, MAX_BLOOD_DROPS);
    this.bloodDropInstanced.count = 0;
    this.bloodDropInstanced.frustumCulled = false;
    this.scene.add(this.bloodDropInstanced);

    this.bloodPoolTex = createBloodSplatterTexture();

    this.hud = new LostTempleHud({
      onSwitchMode: (m) => this.setPlayMode(m),
      onBuild: (opt) => this.buildOption(opt),
      onMinimapAim: (wx, wz) => {
        this.aimAtWorldPoint(wx, wz);
        this.audio.ui();
      },
      onRepositionBase: (baseId) => this.repositionToBase(baseId),
      onRestart: () => this.restart(),
    });
  }

  start(): void {
    this.hud.mount();
    this.bindInputs();
    this.unsubLocale = onLocaleChange(() => this.syncHud());
    this.resetModeState();
  }

  render(renderer: THREE.WebGLRenderer): void {
    this.aaa.ensure(renderer);
    renderer.render(this.scene, this.camera);
  }

  resize(width: number, height: number): void {
    if (height <= 0) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  gates(): { ready: boolean; shot: boolean } {
    return { ready: this.phase === "ready", shot: this.phase === "ready" };
  }

  getPlayMode(): LostTemplePlayMode {
    return this.playMode;
  }

  setPlayMode(mode: LostTemplePlayMode): void {
    if (this.playMode === mode) return;
    this.playMode = mode;
    this.audio.ui();
    this.resetModeState();
  }

  restart(): void {
    this.audio.retry();
    this.resetModeState();
  }

  private resetModeState(): void {
    this.phase = "ready";
    this.impactTimer = 0;
    this.passiveIncomeTimer = 0;
    this.totalKills = 0;
    this.totalShots = 0;
    this.streak = 0;
    this.lastShotDistM = null;
    this.nukeArmed = false;
    this.tankRecoil = 0;
    this.shellMesh.visible = false;
    this.shellLight.intensity = 0;
    this.clearBlood();
    this.clearShockwaves();

    this.playerX = RANGE_TEE_POS.x;
    this.playerZ = RANGE_TEE_POS.z;
    this.targetPlayerX = RANGE_TEE_POS.x;
    this.targetPlayerZ = RANGE_TEE_POS.z;

    if (this.playMode === "conquest") {
      this.minerals = 100;
      this.gas = 25;
      this.templeOwner = "zerg";
      this.controlledBases = ["south"];
      this.sim.resetConquest();
      this.world.setRangeOverlayVisible(false);
      this.world.setTempleOwner("zerg");
      this.world.setBaseOwner("south", "terran");
      this.world.setBaseOwner("west", "zerg");
      this.world.setBaseOwner("east", "zerg");
      this.world.setBaseOwner("north", "zerg");
      this.aimAtWorldPoint(0, 50, false);
      this.autoLineUp(false);
      this.ctx.setHint("");
    } else {
      this.sim.resetRange();
      this.world.setRangeOverlayVisible(true);
      this.world.setTempleOwner("neutral");
      this.aimAtWorldPoint(0, RANGE_TEE_POS.z - 100);
      this.ctx.setHint("");
    }

    this.snapCameraBehindTank();
    this.syncHud();
  }

  private snapCameraBehindTank(): void {
    const dx = this.aimX - this.playerX;
    const dz = this.aimZ - this.playerZ;
    const len = Math.max(0.01, Math.hypot(dx, dz));
    const dirX = dx / len;
    const dirZ = dz / len;
    const py = getLostTempleMapHeight(this.playerX, this.playerZ);
    const camHeight = this.playMode === "range" ? 13.5 : 15.0;
    const camBack = this.playMode === "range" ? 16.5 : 18.5;
    this.camPos.set(this.playerX - dirX * camBack, py + camHeight, this.playerZ - dirZ * camBack);
    this.camLook.set(this.playerX + dirX * 42, py + 1.5, this.playerZ + dirZ * 42);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  /**
   * Conquest auto line-up: turns the tank to the best next target so the player only has to hit the
   * distance shown. Nearest pack of Zerg first (a bigger or attacking pack wins a tie), then defences
   * and bases. Returns false when nothing is in reach.
   */
  autoLineUp(announce: boolean): boolean {
    if (this.playMode !== "conquest") return false;
    const best = this.bestTarget();
    this.tracked = best;
    if (!best) return false;
    const aimed = this.aimAtWorldPoint(best.x, best.z, false);
    if (announce) {
      this.hud.showToast(L("Uppställd mot nästa mål · ", "Lined up on the next target · ") + Math.round(aimed.distanceM) + " m", 2.0);
    }
    return true;
  }

  /** How much a pack of units round `u` is worth shooting at from where the tank stands, and where its middle is. */
  private packTarget(u: EnemyUnit): TrackedTarget | null {
    if (!u.alive) return null;
    const d = Math.hypot(u.x - this.playerX, u.z - this.playerZ);
    if (d < 20 || d > 235) return null;
    let n = 0;
    let cx = 0;
    let cz = 0;
    for (const o of this.sim.enemies) {
      if (!o.alive || Math.hypot(o.x - u.x, o.z - u.z) > 9) continue;
      n += 1;
      cx += o.x;
      cz += o.z;
    }
    return { x: cx / n, z: cz / n, score: Math.min(n, 4) * 6 + (u.aggro ? 15 : 0) - d * 0.5, unit: u };
  }

  private structureTarget(st: EnemyStructure): TrackedTarget | null {
    if (!st.alive) return null;
    const d = Math.hypot(st.x - this.playerX, st.z - this.playerZ);
    if (d < 20 || d > 235) return null;
    return { x: st.x, z: st.z, score: (st.kind === "sunken" ? 6 : 10) - d * 0.5, structure: st };
  }

  /** The best thing to shoot at from here: the nearest pack first (a bigger or attacking one wins a tie), then defences and bases. */
  private bestTarget(): TrackedTarget | null {
    let best: TrackedTarget | null = null;
    for (const u of this.sim.enemies) {
      const t = this.packTarget(u);
      if (t && (!best || t.score > best.score)) best = t;
    }
    for (const st of this.sim.structures) {
      const t = this.structureTarget(st);
      if (t && (!best || t.score > best.score)) best = t;
    }
    return best;
  }

  /**
   * Conquest, between shots: the tank (and with it the camera) stays turned to what is most worth
   * shooting from where it stands. It follows a pack that moves, and turns to another target when
   * that one has clearly become the better one. A spot the player picked is left alone.
   */
  private followTarget(dt: number): void {
    if (this.playMode !== "conquest" || this.phase !== "ready" || this.manualAim) return;
    let cur = this.tracked?.unit ? this.packTarget(this.tracked.unit) : this.tracked?.structure ? this.structureTarget(this.tracked.structure) : null;
    this.retargetIn -= dt;
    if (this.retargetIn <= 0 || !cur) {
      this.retargetIn = 0.4;
      const best = this.bestTarget();
      // (a new target has to be clearly better, or the aim would flit between two packs as they mill about)
      if (best && (!cur || best.score > cur.score + 8)) cur = best;
    }
    this.tracked = cur;
    if (!cur) return;
    const k = Math.min(1, dt * 5);
    const nx = this.aimX + (cur.x - this.aimX) * k;
    const nz = this.aimZ + (cur.z - this.aimZ) * k;
    if (Math.hypot(nx - this.aimX, nz - this.aimZ) > 0.005) this.moveAim(nx, nz);
  }

  /** How far the nearest living enemy unit is from the tank (null when there is none). */
  nearestEnemyDistance(): number | null {
    let best = Infinity;
    for (const u of this.sim.enemies) {
      if (!u.alive) continue;
      const d = Math.hypot(u.x - this.playerX, u.z - this.playerZ);
      if (d < best) best = d;
    }
    return Number.isFinite(best) ? best : null;
  }

  private updateDistanceTags(): void {
    const conquest = this.playMode === "conquest" && this.phase !== "victory";
    if (this.aimTag) {
      this.aimTag.sprite.visible = conquest;
      if (conquest) {
        const d = Math.hypot(this.aimX - this.playerX, this.aimZ - this.playerZ);
        this.aimTag.set(Math.round(d) + " m");
        this.aimTag.sprite.position.set(this.aimX, getLostTempleMapHeight(this.aimX, this.aimZ) + 7.5, this.aimZ);
      }
    }
    // Rings and their labels follow the tank; the labels sit just off the aim line so they never cover the target.
    this.rangeRings.visible = conquest;
    const py = getLostTempleMapHeight(this.playerX, this.playerZ);
    this.rangeRings.position.set(this.playerX, py + 0.35, this.playerZ);
    const aimAng = Math.atan2(this.aimX - this.playerX, this.aimZ - this.playerZ) + 0.3;
    this.ringTags.forEach((tag, k) => {
      const r = RANGE_RING_RADII[k];
      const x = this.playerX + Math.sin(aimAng) * r;
      const z = this.playerZ + Math.cos(aimAng) * r;
      tag.sprite.visible = conquest;
      tag.sprite.position.set(x, getLostTempleMapHeight(x, z) + 2.2, z);
    });

    // Named tags: every base and defence still standing, the temple, and the nearest packs of Zerg.
    type Mark = { x: number; z: number; up: number; label: string; rank: number };
    const marks: Mark[] = [];
    if (conquest) {
      const sv = L("sv", "en") === "sv";
      for (const st of this.sim.structures) {
        if (!st.alive) continue;
        const base = st.kind === "hatchery" || st.kind === "hive";
        marks.push({ x: st.x, z: st.z, up: base ? 15 : 8, label: base ? (sv ? "Bas" : "Base") : sv ? "Försvar" : "Defence", rank: base ? 0 : 2 });
      }
      if (this.templeOwner !== "terran") marks.push({ x: 0, z: 0, up: 16, label: sv ? "Tempel" : "Temple", rank: 1 });
      // packs: one mark per group of units, nearest first
      const seen: { x: number; z: number }[] = [];
      const units = this.sim.enemies.filter((u) => u.alive).sort((a, b) => Math.hypot(a.x - this.playerX, a.z - this.playerZ) - Math.hypot(b.x - this.playerX, b.z - this.playerZ));
      for (const u of units) {
        if (seen.length >= 4) break;
        if (seen.some((p) => Math.hypot(p.x - u.x, p.z - u.z) < 22)) continue;
        seen.push({ x: u.x, z: u.z });
        marks.push({ x: u.x, z: u.z, up: 6, label: "Zerg", rank: 3 });
      }
    }
    marks.sort((a, b) => a.rank - b.rank);
    let i = 0;
    const placed: Mark[] = [];
    for (const m of marks) {
      if (i >= this.baseTags.length) break;
      // The aim tag already says it for the thing aimed at; two tags on one spot would only overlap.
      if (Math.hypot(m.x - this.aimX, m.z - this.aimZ) < 14) continue;
      if (placed.some((o) => Math.hypot(o.x - m.x, o.z - m.z) < 14)) continue;
      placed.push(m);
      const tag = this.baseTags[i++];
      tag.set(m.label + " " + Math.round(Math.hypot(m.x - this.playerX, m.z - this.playerZ)) + " m");
      tag.sprite.position.set(m.x, getLostTempleMapHeight(m.x, m.z) + m.up, m.z);
      tag.sprite.visible = true;
    }
    for (; i < this.baseTags.length; i++) this.baseTags[i].sprite.visible = false;
  }

  aimAtWorldPoint(wx: number, wz: number, manual = true): { x: number; z: number; distanceM: number } {
    this.manualAim = manual;
    if (manual) this.tracked = null;
    const dist = this.moveAim(wx, wz);
    this.syncHud();
    return { x: this.aimX, z: this.aimZ, distanceM: dist };
  }

  /** Puts the aim point (reticle, tank turret) somewhere; returns how far it is. */
  private moveAim(wx: number, wz: number): number {
    const clamped = clampToPlayableMap(wx, wz);
    this.aimX = clamped.x;
    this.aimZ = clamped.z;
    const ay = getLostTempleMapHeight(this.aimX, this.aimZ);
    this.reticleGroup.position.set(this.aimX, ay + 0.22, this.aimZ);
    const dx = this.aimX - this.playerX;
    const dz = this.aimZ - this.playerZ;
    this.world.setPlayerTankPose(this.playerX, this.playerZ, Math.atan2(-dx, -dz), this.tankRecoil);
    return Math.hypot(dx, dz);
  }

  repositionToBase(baseId: BaseId): boolean {
    if (this.playMode !== "conquest" || !this.controlledBases.includes(baseId)) return false;
    const site = LOST_TEMPLE_BASES[baseId];
    this.targetPlayerX = site.x;
    this.targetPlayerZ = site.z;
    this.playerX = site.x;
    this.playerZ = site.z;
    const nextTarget = this.findNearestZergBase(site.x, site.z);
    if (!this.autoLineUp(false)) {
      if (nextTarget) this.aimAtWorldPoint(nextTarget.x, nextTarget.z, false);
      else this.aimAtWorldPoint(0, 0, false);
    }
    this.audio.choose();
    this.hud.showToast(L("Förflyttad till " + site.nameSv, "Repositioned to " + site.nameEn), 2.0);
    this.syncHud();
    return true;
  }

  private findNearestZergBase(fromX: number, fromZ: number): { x: number; z: number } | null {
    let best: { x: number; z: number } | null = null;
    let bestDist = Infinity;
    for (const s of this.sim.structures) {
      if (!s.alive || (s.kind !== "hatchery" && s.kind !== "hive")) continue;
      const d = Math.hypot(s.x - fromX, s.z - fromZ);
      if (d < bestDist) {
        bestDist = d;
        best = { x: s.x, z: s.z };
      }
    }
    return best;
  }

  buildOption(option: BuildOptionId): boolean {
    if (this.playMode !== "conquest" || this.phase === "victory") return false;
    if (option === "nuke" && this.nukeArmed) return false;
    const cost = BUILD_COSTS[option];
    if (this.minerals < cost.minerals || this.gas < cost.gas) {
      this.hud.showToast(L("För lite resurser!", "Not enough Minerals / Gas!"), 1.6);
      return false;
    }

    this.minerals -= cost.minerals;
    this.gas -= cost.gas;

    if (option === "marines") {
      this.sim.spawnMarineSquad(this.playerX, this.playerZ);
      this.audio.choose();
      this.hud.showToast(L("4 Terran Marines utskickade!", "4 Terran Marines deployed!"), 2.2);
    } else if (option === "bunker") {
      this.sim.spawnBunker(this.playerX, this.playerZ);
      this.audio.blockHit();
      this.hud.showToast(L("Terran Bunker byggd!", "Terran Bunker constructed!"), 2.2);
    } else if (option === "tank") {
      this.sim.spawnAlliedTank(this.playerX, this.playerZ);
      this.audio.choose();
      this.hud.showToast(L("Allierad Siege Tank redo för salva!", "Allied Siege Tank deployed!"), 2.4);
    } else if (option === "nuke") {
      this.nukeArmed = true;
      this.audio.zap();
      this.hud.showToast(L("☢ NUCLEAR LAUNCH DETECTED — Nästa slag är en Nuke!", "☢ NUCLEAR LAUNCH DETECTED — Next shot is a Nuke!"), 3.2);
    }

    this.syncHud();
    return true;
  }

  onBallReady(_ev: BallReadyEvent): void {
    // Ready indicator handled by HUD
  }

  onImpact(_ev: ShotImpactEvent): void {
    // Launch handled by onShot
  }

  onShot(ev: ShotEvent): void {
    if (this.phase !== "ready") return;
    const launch = launchFromShot(ev);
    const forgiveness = getProfileForgiveness();
    this.fireShellWithLaunch(
      launch.ballSpeedMs,
      launch.launchAngle,
      launch.direction * forgiveness.directionScale,
      launch.backspinRpm,
      launch.sidespinRpm * forgiveness.sidespinScale,
    );
  }

  /**
   * Fires a calibrated golf/artillery shot aimed at the current aim target for a given carry distance (used by Shift+Click & tests).
   */
  fireDebugShotToDistance(distanceM: number): void {
    if (this.phase !== "ready") return;
    const d = clamp(distanceM, 18, 235);
    const vlaDeg = d < 65 ? 28 : d < 130 ? 22 : 16;
    const launchAngleRad = (vlaDeg * Math.PI) / 180;
    const dx = this.aimX - this.playerX;
    const dz = this.aimZ - this.playerZ;
    const len = Math.max(0.01, Math.hypot(dx, dz));
    const baseDir = Math.atan2(dx / len, -(dz / len));
    const startY = getLostTempleMapHeight(this.playerX, this.playerZ) + 2.2;
    let lo = 12;
    let hi = 92;
    for (let iter = 0; iter < 10; iter++) {
      const mid = (lo + hi) * 0.5;
      const probe = createBallState({ x: this.playerX, y: startY, z: this.playerZ }, mid, launchAngleRad, baseDir, 2200, 0);
      let t = 0;
      while (t < 8.5) {
        const gy = getLostTempleMapHeight(probe.pos.x, probe.pos.z);
        stepBall(probe, 1 / 30, gy);
        t += 1 / 30;
        if (probe.pos.y <= getLostTempleMapHeight(probe.pos.x, probe.pos.z) + BALL_RADIUS + 0.15) break;
      }
      const landedDist = Math.hypot(probe.pos.x - this.playerX, probe.pos.z - this.playerZ);
      if (landedDist < d) lo = mid;
      else hi = mid;
    }
    this.fireShellWithLaunch((lo + hi) * 0.5, launchAngleRad, 0, 2200, 0);
  }

  private fireShellWithLaunch(
    ballSpeedMs: number,
    launchAngleRad: number,
    directionOffsetRad: number,
    backspinRpm: number,
    sidespinRpm: number,
  ): void {
    const dx = this.aimX - this.playerX;
    const dz = this.aimZ - this.playerZ;
    const len = Math.max(0.01, Math.hypot(dx, dz));
    this.shotAimDirX = dx / len;
    this.shotAimDirZ = dz / len;

    const py = getLostTempleMapHeight(this.playerX, this.playerZ);
    this.shotStartPos.set(this.playerX, py + 2.2, this.playerZ);

    // golfBall.ts launchVelocity uses sin(dir) for +X and -cos(dir) for -Z
    const baseDir = Math.atan2(this.shotAimDirX, -this.shotAimDirZ);
    const totalDir = baseDir + directionOffsetRad;
    const safeLaunchAngle = clamp(launchAngleRad, 0.14, 0.85);

    this.ballState = createBallState(
      { x: this.shotStartPos.x, y: this.shotStartPos.y, z: this.shotStartPos.z },
      ballSpeedMs,
      safeLaunchAngle,
      totalDir,
      backspinRpm,
      sidespinRpm,
    );

    this.shotIsNuke = this.playMode === "conquest" && this.nukeArmed;
    if (this.shotIsNuke) this.nukeArmed = false;

    this.phase = "flying";
    this.shotFlightTime = 0;
    this.totalShots++;
    this.tankRecoil = 1.0;
    this.world.triggerTankMuzzleFlash();

    this.shellMesh.visible = true;
    this.shellMesh.position.copy(this.shotStartPos);
    this.shellLight.intensity = this.shotIsNuke ? 4.5 : 2.2;
    this.shellLight.color.setHex(this.shotIsNuke ? 0xef4444 : 0xfbbf24);

    // Reset GSPro tee-hold camera tracker!
    this.follow.reset();

    this.audio.hit(clamp(ballSpeedMs / 60, 0.45, 1.0));
    this.audio.tnt();
    this.shake.kick(this.shotIsNuke ? 0.55 : 0.25);
    this.syncHud();
  }

  private resolveImpact(impactPos: THREE.Vector3): void {
    this.phase = "impact";
    this.impactTimer = 1.15;
    this.shellMesh.visible = false;
    this.shellLight.intensity = 0;

    const shotDist = Math.hypot(impactPos.x - this.playerX, impactPos.z - this.playerZ);
    this.lastShotDistM = shotDist;

    const forgiveness = getProfileForgiveness();
    const baseRadius = 11.5 * forgiveness.hitRadiusScale;
    const outcome = this.sim.applyArtilleryImpact(impactPos.x, impactPos.z, baseRadius, 1.0, this.shotIsNuke);

    // Allied Siege Tanks fire synchronized extra artillery volley!
    let volley: ImpactOutcome | null = null;
    if (this.playMode === "conquest") {
      volley = this.sim.fireAlliedTankVolley(impactPos.x, impactPos.z);
    }

    const totalKillsHere = outcome.kills + (volley?.kills ?? 0);
    const totalMin = outcome.mineralsEarned + (volley?.mineralsEarned ?? 0);
    const totalGas = outcome.gasEarned + (volley?.gasEarned ?? 0);
    const capturedBases = [...outcome.basesCaptured, ...(volley?.basesCaptured ?? [])];
    const killedPositions = [...outcome.killedPositions, ...(volley?.killedPositions ?? [])];
    const structPositions = [...outcome.destroyedStructurePositions, ...(volley?.destroyedStructurePositions ?? [])];

    this.totalKills += totalKillsHere;
    if (totalKillsHere > 0 || outcome.structuresDestroyed > 0) {
      this.streak++;
    } else {
      this.streak = 0;
    }

    // Visual & Audio Blast FX
    this.spawnShockwave(impactPos, this.shotIsNuke ? 36 : 14, this.shotIsNuke ? 0xef4444 : 0xf97316, this.shotIsNuke);
    this.fx.burstSparks(impactPos, this.shotIsNuke ? 0xef4444 : 0xf97316, this.shotIsNuke ? 46 : 24);
    this.audio.explode();
    if (this.shotIsNuke) {
      this.audio.tnt();
      this.shake.kick(1.1);
    } else {
      this.shake.kick(totalKillsHere >= 3 ? 0.65 : 0.38);
    }

    // Crimson blood splatter bursts + ground pools for every Zerg killed!
    for (const kp of killedPositions) {
      this.spawnBloodSplatter(kp.x, kp.z);
    }
    for (const sp of structPositions) {
      this.spawnShockwave(sp, 20, 0xe879f9);
      this.audio.collapse();
    }

    if (this.playMode === "conquest") {
      this.minerals += totalMin;
      this.gas += totalGas;

      // Update captured Zerg bases
      for (const bId of capturedBases) {
        if (!this.controlledBases.includes(bId)) {
          this.controlledBases.push(bId);
          this.world.setBaseOwner(bId, "terran");
          this.audio.cheer();
          this.hud.showToast(
            L("★ " + LOST_TEMPLE_BASES[bId].nameSv + " ERÖVRAD! (+120 💎 +60 🟢)", "★ " + LOST_TEMPLE_BASES[bId].nameEn + " CAPTURED!"),
            3.2,
          );
        }
      }

      // Check Central Temple capture!
      if (this.templeOwner !== "terran" && this.sim.isAreaCleared(0, 0, 24)) {
        this.templeOwner = "terran";
        this.world.setTempleOwner("terran");
        if (!this.controlledBases.includes("center")) {
          this.controlledBases.push("center");
        }
        this.minerals += 75;
        this.gas += 40;
        this.audio.gold();
        this.hud.showToast(
          L("★ MITTEMPLET ERÖVRAT! (+75 💎 +40 🟢)", "★ CENTRAL TEMPLE CAPTURED! (+75 💎 +40 🟢)"),
          3.2,
        );
      }

      // Advance Player Command Tank along cleared front line (golf-course progression across Lost Temple!)
      const dest = clampToPlayableMap(impactPos.x, impactPos.z);
      if (shotDist >= 16 && isPlayableGround(dest.x, dest.z) && this.sim.isAreaCleared(dest.x, dest.z, 17)) {
        const stepDist = Math.min(shotDist, 62);
        const nx = this.playerX + ((dest.x - this.playerX) / Math.max(1, shotDist)) * stepDist;
        const nz = this.playerZ + ((dest.z - this.playerZ) / Math.max(1, shotDist)) * stepDist;
        if (isPlayableGround(nx, nz)) {
          this.targetPlayerX = nx;
          this.targetPlayerZ = nz;
        }
      }

      // Check Victory!
      if (this.sim.remainingEnemyBases() === 0) {
        this.phase = "victory";
        this.audio.cheer();
        this.audio.goal();
        this.hud.showToast(L("★ SEGER! Alla 3 Zerg-baser krossade!", "★ VICTORY! All 3 Zerg bases destroyed!"), 5.0);
      }
    } else if (totalKillsHere >= 4) {
      this.audio.cheer();
    }

    this.syncHud();
  }

  private spawnShockwave(pos: THREE.Vector3, maxScale: number, colorHex: number, isNuke = false): void {
    const baseY = getLostTempleMapHeight(pos.x, pos.z);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.6, 1.25, 32),
      new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.92, side: THREE.DoubleSide }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(pos.x, baseY + 0.28, pos.z);
    this.scene.add(ring);

    const flash = new THREE.Mesh(
      new THREE.SphereGeometry(isNuke ? 2.6 : 1.4, 12, 10),
      new THREE.MeshBasicMaterial({ color: isNuke ? 0xffffff : 0xfef08a, transparent: true, opacity: 0.96 }),
    );
    flash.position.set(pos.x, pos.y + 0.9, pos.z);
    this.scene.add(flash);

    let nukeCloud: THREE.Group | undefined;
    if (isNuke) {
      nukeCloud = new THREE.Group();
      nukeCloud.position.set(pos.x, baseY, pos.z);
      const stem = new THREE.Mesh(
        new THREE.CylinderGeometry(2.2, 4.2, 16, 12),
        new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.85 }),
      );
      stem.position.y = 8;
      nukeCloud.add(stem);

      const cap = new THREE.Mesh(
        new THREE.SphereGeometry(8.5, 14, 10),
        new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.9 }),
      );
      cap.scale.set(1.35, 0.72, 1.35);
      cap.position.y = 17.5;
      nukeCloud.add(cap);

      const crown = new THREE.Mesh(
        new THREE.TorusGeometry(6.8, 1.6, 8, 18),
        new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.78 }),
      );
      crown.rotation.x = Math.PI / 2;
      crown.position.y = 14.5;
      nukeCloud.add(crown);
      this.scene.add(nukeCloud);
    }

    this.shockwaves.push({ ring, flash, nukeCloud, age: 0, duration: isNuke ? 1.85 : 0.75, maxScale });
  }

  private spawnBloodSplatter(x: number, z: number): void {
    const y = getLostTempleMapHeight(x, z) + 0.1;
    for (let i = 0; i < 8; i++) {
      if (this.bloodDrops.length >= MAX_BLOOD_DROPS) this.bloodDrops.shift();
      const a = Math.random() * Math.PI * 2;
      const spd = 2.2 + Math.random() * 5.2;
      this.bloodDrops.push({
        x,
        y: y + 0.35,
        z,
        vx: Math.cos(a) * spd,
        vy: 3.0 + Math.random() * 4.5,
        vz: Math.sin(a) * spd,
        scale: 0.55 + Math.random() * 0.95,
        life: 0,
        maxLife: 0.65 + Math.random() * 0.45,
      });
    }

    let pool: THREE.Mesh;
    if (this.bloodPools.length < MAX_BLOOD_POOLS) {
      pool = new THREE.Mesh(
        new THREE.PlaneGeometry(2.6, 2.6),
        new THREE.MeshBasicMaterial({
          ...(this.bloodPoolTex ? { map: this.bloodPoolTex, color: 0xffffff } : { color: 0x991b1b }),
          transparent: true,
          opacity: 0.88,
          depthWrite: false,
        }),
      );
      pool.rotation.x = -Math.PI / 2;
      this.scene.add(pool);
      this.bloodPools.push(pool);
    } else {
      pool = this.bloodPools[this.bloodPoolCursor % MAX_BLOOD_POOLS];
      this.bloodPoolCursor++;
    }
    const s = 0.85 + Math.random() * 1.1;
    pool.scale.set(s, s, 1);
    pool.rotation.z = Math.random() * Math.PI * 2;
    pool.position.set(x, y + 0.03 + (this.bloodPoolCursor % 5) * 0.003, z);
    pool.visible = true;
  }

  private clearBlood(): void {
    this.bloodDrops.length = 0;
    this.bloodDropInstanced.count = 0;
    for (const p of this.bloodPools) p.visible = false;
  }

  private clearShockwaves(): void {
    for (const sw of this.shockwaves) {
      this.scene.remove(sw.ring);
      this.scene.remove(sw.flash);
    }
    this.shockwaves.length = 0;
  }

  update(dt: number): void {
    const safeDt = Math.min(dt, 0.05);
    this.elapsed += safeDt;
    this.tankRecoil = Math.max(0, this.tankRecoil - safeDt * 3.5);
    this.hud.tickToast(safeDt);

    // Smoothly advance Player Command Tank toward front-line target
    this.playerX += (this.targetPlayerX - this.playerX) * Math.min(1, safeDt * 3.2);
    this.playerZ += (this.targetPlayerZ - this.playerZ) * Math.min(1, safeDt * 3.2);
    this.followTarget(safeDt);
    const aimYaw = Math.atan2(-(this.aimX - this.playerX), -(this.aimZ - this.playerZ));
    this.world.setPlayerTankPose(this.playerX, this.playerZ, aimYaw, this.tankRecoil);
    this.world.update(safeDt, this.elapsed);

    // Animate reticle & nuke laser
    const pulse = 1 + Math.sin(this.elapsed * 5.0) * 0.08;
    this.reticleGroup.scale.set(pulse, 1, pulse);
    const showNuke = this.playMode === "conquest" && this.nukeArmed;
    this.reticleRingMat.color.setHex(showNuke ? 0xef4444 : 0xfacc15);
    this.updateDistanceTags();
    this.nukeLaserMesh.visible = showNuke;

    // Step live RTS simulation (enemy Zerg + friendly Marines/Bunkers/Tanks)
    const simRes = this.sim.update(safeDt, this.elapsed, this.playerX, this.playerZ);
    if (simRes.autoKills > 0) {
      this.totalKills += simRes.autoKills;
      if (this.playMode === "conquest") {
        this.minerals += simRes.minerals;
        this.gas += simRes.gas;
      }
    }

    // Passive income from controlled Terran bases in Conquest
    if (this.playMode === "conquest" && this.phase !== "victory") {
      this.passiveIncomeTimer += safeDt;
      if (this.passiveIncomeTimer >= 3.0) {
        this.passiveIncomeTimer = 0;
        const baseCount = this.controlledBases.length;
        const templeBonus = this.templeOwner === "terran" ? 8 : 0;
        this.minerals += baseCount * 6 + templeBonus;
        this.gas += baseCount * 3 + (this.templeOwner === "terran" ? 5 : 0);
      }
    }

    // Step projectile flight
    if (this.phase === "flying") {
      this.shotFlightTime += safeDt;
      const groundY = getLostTempleMapHeight(this.ballState.pos.x, this.ballState.pos.z);
      stepBall(this.ballState, safeDt, groundY);
      this.shellMesh.position.set(this.ballState.pos.x, this.ballState.pos.y, this.ballState.pos.z);
      this.shellLight.position.set(this.ballState.pos.x, this.ballState.pos.y, this.ballState.pos.z);

      const postGroundY = getLostTempleMapHeight(this.ballState.pos.x, this.ballState.pos.z);
      if (this.ballState.pos.y <= postGroundY + BALL_RADIUS + 0.15 || this.shotFlightTime > 8.5) {
        const hitPos = new THREE.Vector3(this.ballState.pos.x, postGroundY, this.ballState.pos.z);
        this.resolveImpact(hitPos);
      }
    } else if (this.phase === "impact") {
      this.impactTimer -= safeDt;
      if (this.impactTimer <= 0) {
        this.phase = this.playMode === "conquest" && this.sim.remainingEnemyBases() === 0 ? "victory" : "ready";
        if (this.playMode === "conquest" && this.phase === "ready") {
          // Auto line-up for the next ball. A spot the player picked is kept for as long as there is
          // still something to hit there; otherwise the tank turns to the best next target.
          const distToAim = Math.hypot(this.aimX - this.playerX, this.aimZ - this.playerZ);
          const keepManual = this.manualAim && distToAim >= 20 && !this.sim.isAreaCleared(this.aimX, this.aimZ, 16);
          if (!keepManual && !this.autoLineUp(true) && distToAim < 20) {
            const nextBase = this.findNearestZergBase(this.playerX, this.playerZ);
            if (nextBase) this.aimAtWorldPoint(nextBase.x, nextBase.z, false);
          }
        }
        this.syncHud();
      }
    }

    // Update camera (GSPro tee-hold during flight -> smooth follow -> back to Command Tank)
    this.updateCamera(safeDt);

    // Update shockwaves, blood drops, FX
    this.updateShockwaves(safeDt);
    this.updateBloodDrops(safeDt);
    this.fx.update(safeDt);
    this.atmosphere.update(safeDt);
    this.shake.update(safeDt);

    // Refresh HUD & Minimap smoothly (~10 Hz)
    this.hudThrottle += safeDt;
    if (this.hudThrottle >= 0.1) {
      this.hudThrottle = 0;
      this.syncHud();
    }
  }

  private updateCamera(dt: number): void {
    const dx = this.aimX - this.playerX;
    const dz = this.aimZ - this.playerZ;
    const len = Math.max(0.01, Math.hypot(dx, dz));
    const dirX = dx / len;
    const dirZ = dz / len;
    const py = getLostTempleMapHeight(this.playerX, this.playerZ);

    const camHeight = this.playMode === "range" ? 13.5 : 15.0;
    const camBack = this.playMode === "range" ? 16.5 : 18.5;
    const teeCam = new THREE.Vector3(this.playerX - dirX * camBack, py + camHeight, this.playerZ - dirZ * camBack);
    const teeLook = new THREE.Vector3(this.playerX + dirX * 42, py + 1.5, this.playerZ + dirZ * 42);

    if (this.phase === "flying") {
      const distFromTee = Math.hypot(
        this.ballState.pos.x - this.shotStartPos.x,
        this.ballState.pos.z - this.shotStartPos.z,
      );
      const blend = this.follow.step(dt, distFromTee);
      const ballVec = new THREE.Vector3(this.ballState.pos.x, this.ballState.pos.y, this.ballState.pos.z);
      const followCam = new THREE.Vector3(
        this.ballState.pos.x - this.shotAimDirX * 22,
        Math.max(this.ballState.pos.y + 10, getLostTempleMapHeight(this.ballState.pos.x, this.ballState.pos.z) + 12),
        this.ballState.pos.z - this.shotAimDirZ * 22,
      );
      const desiredPos = teeCam.clone().lerp(followCam, blend);
      const desiredLook = teeLook.clone().lerp(ballVec, 0.35 + blend * 0.65);
      this.camPos.lerp(desiredPos, Math.min(1, dt * 6));
      this.camLook.lerp(desiredLook, Math.min(1, dt * 8));
    } else {
      this.camPos.lerp(teeCam, Math.min(1, dt * 3.8));
      this.camLook.lerp(teeLook, Math.min(1, dt * 4.5));
    }

    this.camera.position.copy(this.camPos);
    if (this.shake.offset.lengthSq() > 0) {
      this.camera.position.add(this.shake.offset);
    }
    this.camera.lookAt(this.camLook);
  }

  private updateShockwaves(dt: number): void {
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.age += dt;
      const p = clamp(sw.age / sw.duration, 0, 1);
      const s = 1 + p * sw.maxScale;
      sw.ring.scale.set(s, s, 1);
      (sw.ring.material as THREE.MeshBasicMaterial).opacity = (1 - p) * 0.85;
      const fs = 1 + p * (sw.maxScale * 0.28);
      sw.flash.scale.setScalar(fs);
      (sw.flash.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - p * 1.45);
      if (sw.nukeCloud) {
        const rise = 0.35 + p * 1.15;
        sw.nukeCloud.scale.set(0.45 + p * 1.15, rise, 0.45 + p * 1.15);
        sw.nukeCloud.traverse((obj) => {
          if (obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshBasicMaterial) {
            obj.material.opacity = Math.max(0, (1 - p * 0.95) * 0.88);
          }
        });
      }
      if (sw.age >= sw.duration) {
        this.scene.remove(sw.ring);
        this.scene.remove(sw.flash);
        if (sw.nukeCloud) this.scene.remove(sw.nukeCloud);
        this.shockwaves.splice(i, 1);
      }
    }
  }

  private updateBloodDrops(dt: number): void {
    let alive = 0;
    for (let i = this.bloodDrops.length - 1; i >= 0; i--) {
      const d = this.bloodDrops[i];
      d.life += dt;
      if (d.life >= d.maxLife) {
        this.bloodDrops.splice(i, 1);
        continue;
      }
      d.vy -= 18 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      const floorY = getLostTempleMapHeight(d.x, d.z) + 0.08;
      if (d.y < floorY) {
        d.y = floorY;
        d.vx *= 0.35;
        d.vz *= 0.35;
        d.vy = 0;
      }
      this.dummyObj.position.set(d.x, d.y, d.z);
      this.dummyObj.scale.setScalar(d.scale * (1 - (d.life / d.maxLife) * 0.4));
      this.dummyObj.updateMatrix();
      this.bloodDropInstanced.setMatrixAt(alive++, this.dummyObj.matrix);
    }
    this.bloodDropInstanced.count = alive;
    if (alive > 0) this.bloodDropInstanced.instanceMatrix.needsUpdate = true;
  }

  onCanvasPointer(ev: PointerEvent): boolean {
    const dom = this.ctx.renderer?.domElement as HTMLElement | null;
    const rect = dom?.getBoundingClientRect?.() ?? { left: 0, top: 0, width: window.innerWidth || 1920, height: window.innerHeight || 1080 };
    if (rect.width <= 0 || rect.height <= 0) return true;
    const ndc = new THREE.Vector2(
      ((ev.clientX - rect.left) / rect.width) * 2 - 1,
      -((ev.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const hits = this.raycaster.intersectObject(this.world.terrainMesh, false);
    if (hits.length > 0) {
      const p = hits[0].point;
      const aimed = this.aimAtWorldPoint(p.x, p.z);
      this.audio.ui();
      if (ev.shiftKey && this.phase === "ready") {
        this.fireDebugShotToDistance(aimed.distanceM);
      }
    }
    return true;
  }

  private bindInputs(): void {

    if (typeof window !== "undefined") {
      this.onKeyDownBound = (ev: KeyboardEvent) => {
        if (this.playMode !== "conquest") return;
        if (ev.key === "1") this.buildOption("marines");
        else if (ev.key === "2") this.buildOption("bunker");
        else if (ev.key === "3") this.buildOption("tank");
        else if (ev.key === "4") this.buildOption("nuke");
      };
      window.addEventListener("keydown", this.onKeyDownBound);
    }
  }

  private syncHud(): void {
    const aimDistM = Math.hypot(this.aimX - this.playerX, this.aimZ - this.playerZ);
    this.hud.render(
      {
        playMode: this.playMode,
        minerals: this.minerals,
        gas: this.gas,
        kills: this.totalKills,
        streak: this.streak,
        lastShotDistM: this.lastShotDistM,
        aimDistM,
        nearestEnemyM: this.nearestEnemyDistance(),
        zergBasesLeft: this.sim.remainingEnemyBases(),
        zergBasesTotal: 3,
        templeOwner: this.templeOwner,
        controlledBases: this.controlledBases,
        nukeArmed: this.nukeArmed,
        victory: this.phase === "victory",
        totalShots: this.totalShots,
        rangeWave: this.sim.getRangeWave(),
        playerX: this.playerX,
        playerZ: this.playerZ,
        aimX: this.aimX,
        aimZ: this.aimZ,
        alliedTanks: this.sim.aliveFriendlyCount("tank"),
        marinesAlive: this.sim.aliveFriendlyCount("marine"),
      },
      this.sim,
    );
  }

  getStateSnapshot() {
    return {
      playMode: this.playMode,
      phase: this.phase,
      minerals: this.minerals,
      gas: this.gas,
      totalKills: this.totalKills,
      totalShots: this.totalShots,
      streak: this.streak,
      lastShotDistM: this.lastShotDistM,
      aimX: this.aimX,
      aimZ: this.aimZ,
      aimDistM: Math.hypot(this.aimX - this.playerX, this.aimZ - this.playerZ),
      nearestEnemyM: this.nearestEnemyDistance(),
      manualAim: this.manualAim,
      zergBasesLeft: this.sim.remainingEnemyBases(),
      zergAlive: this.sim.aliveEnemyCount(),
      marinesAlive: this.sim.aliveFriendlyCount("marine"),
      bunkersAlive: this.sim.aliveFriendlyCount("bunker"),
      alliedTanksAlive: this.sim.aliveFriendlyCount("tank"),
      nukeArmed: this.nukeArmed,
      templeOwner: this.templeOwner,
      controlledBases: [...this.controlledBases],
      playerX: this.playerX,
      playerZ: this.playerZ,
      targetPlayerX: this.targetPlayerX,
      targetPlayerZ: this.targetPlayerZ,
      bloodPoolCount: this.bloodPools.filter((p) => p.visible).length,
      rangeWave: this.sim.getRangeWave(),
      rangeOverlayVisible: this.world.rangeOverlayGroup.visible,
    };
  }

  dispose(): void {
    this.atmosphere.dispose();
    this.hud.dispose();
    if (this.unsubLocale) {
      this.unsubLocale();
      this.unsubLocale = null;
    }
    if (typeof window !== "undefined" && this.onKeyDownBound) {
      window.removeEventListener("keydown", this.onKeyDownBound);
      this.onKeyDownBound = null;
    }
    this.clearBlood();
    this.clearShockwaves();
    this.fx.dispose();
    this.aaa.dispose();
  }
}

