import { isKidsMode } from "../../core/playerProfile";
import { KidsToyStage } from "../shared/kidsToyStage";
import * as THREE from "three";
import { L, onLocaleChange } from "../../i18n/index";
import type { GameAudio } from "../../core/audio";
import type { BallReadyEvent, ShotEvent, ShotImpactEvent } from "../../core/events";
import { FOLLOW_PRESETS, FollowTracker } from "../../core/followCamera";
import { getProfileForgiveness } from "../../core/playerProfile";
import { BALL_RADIUS, createBallState, stepBall, type BallState } from "../../physics/golfBall";
import { launchFromShot } from "../../physics/launch";
import { groundUnderPointer } from "../shared/clickPoint";
import { AaaFxSystem, CameraShake, createAaaSceneHandle, type AaaSceneHandle } from "../shared/aaaVisuals";
import { createAtmosphere, type AtmosphereHandle } from "../../core/atmosphere";
import type { GameMode, ModeContext } from "../types";
import { BUILD_COSTS, ConquestSim, type BuildOptionId, type EnemyStructure, type EnemyUnit, type ImpactOutcome } from "./crystalFront/conquestSim";
import { CrystalFrontHud } from "./crystalFront/hud";
import { addOutcome, Siege, waveSize, type SiegeNews } from "./crystalFront/siege";
import {
  clampToPlayableMap,
  getCrystalFrontMapHeight,
  isPlayableGround,
  CRYSTAL_FRONT_BASES,
  RANGE_TEE_POS,
  type BaseId,
  type Owner,
} from "./crystalFront/mapLayout";
import { buildCrystalFrontWorld, type CrystalFrontWorldHandle } from "./crystalFront/mapVisuals";
import { kidsRoundStarted, kidsResult, kidsScreenOf } from "../../ui/kidsResult";
import { kidsClearTarget, kidsTarget, kidsTargetScreen } from "../../ui/kidsResult";

type NearClick = {
  x: number;
  z: number;
  point: THREE.Vector3;
  direct: boolean;
  enemy?: EnemyUnit;
  duration?: number;
};

export type CrystalFrontPlayMode = "conquest" | "survival";
type Phase = "ready" | "flying" | "impact" | "victory";

type CrystalShard = {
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
  starBurst?: THREE.Group;
  age: number;
  duration: number;
  maxScale: number;
};

/** Which of the two ways to play was chosen last, and how far survival has got on this machine. */
const KEEP = "swingworld.crystal-front";
type Kept = { play?: CrystalFrontPlayMode; best?: number };
function kept(): Kept {
  try {
    return (JSON.parse(window.localStorage.getItem(KEEP) ?? "{}") as Kept | null) ?? {};
  } catch {
    return {};
  }
}
function keep(what: Kept): void {
  try {
    window.localStorage.setItem(KEEP, JSON.stringify({ ...kept(), ...what }));
  } catch {
    // (no storage here: then it is not kept)
  }
}

const GIFT_WORDS: Record<NonNullable<SiegeNews["gift"]>, [string, string]> = {
  rangers: ["Två utforskare till på muren!", "Two more explorers on the wall!"],
  rover: ["En rover till – den skjuter med vid varje slag!", "One more rover – it fires along with every shot!"],
  star: ["Nästa slag blir ett stjärnfall!", "Your next shot is a shooting star!"],
  dome: ["En skyddskupol har landat!", "A shelter dome has landed!"],
};

/** Survival goes on round the clock: the light of the crater, one after the other. How much of the sky's light, haze, sun, how much sun, how much sky-light on the ground. */
const HOURS: readonly (readonly [number, number, number, number, number])[] = [
  [1, 0xb8e0e6, 0xfff0d2, 2.5, 1.25],
  [0.92, 0xf0c4a0, 0xffb46a, 2.6, 1.05],
  [0.55, 0x7a6aa4, 0xff9ac0, 1.7, 0.95],
  [0.3, 0x2c4070, 0xa8c8ff, 1.5, 0.9],
  [0.8, 0xe0c0cc, 0xffd0b0, 2.1, 1.15],
];
/** So many waves to each. */
const HOUR_WAVES = 2;

const MAX_SHARDS = 260;
const MAX_DUST = 200;

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/** A target the rover lines up on by itself: a pack of units (followed by one of them) or a building. */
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

/** Where a crab was hit it leaves a glittering ring of crystal dust. */
function createDustTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext?.("2d");
  if (!ctx) return null;
  for (let i = 0; i < 46; i++) {
    const a = i * 2.39996;
    const d = 10 + Math.sqrt(i / 46) * 46;
    const r = 1.6 + (i % 4) * 1.5;
    ctx.fillStyle = ["#ffc4f0", "#ffffff", "#c9b8ff", "#ffe0a0"][i % 4];
    ctx.globalAlpha = 0.9 - d / 90;
    ctx.beginPath();
    ctx.moveTo(64 + Math.cos(a) * d, 64 + Math.sin(a) * d - r * 1.6);
    ctx.lineTo(64 + Math.cos(a) * d + r, 64 + Math.sin(a) * d);
    ctx.lineTo(64 + Math.cos(a) * d, 64 + Math.sin(a) * d + r * 1.6);
    ctx.lineTo(64 + Math.cos(a) * d - r, 64 + Math.sin(a) * d);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class CrystalFrontMode implements GameMode {
  readonly id = "crystal-front" as const;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(56, 16 / 9, 0.2, 650);

  private readonly audio: GameAudio;
  private readonly ctx: ModeContext;
  private readonly aaa: AaaSceneHandle;
  private readonly atmosphere: AtmosphereHandle;
  private readonly fx: AaaFxSystem;
  private readonly shake = new CameraShake();
  private readonly follow = new FollowTracker(FOLLOW_PRESETS.longRange);
  private readonly world: CrystalFrontWorldHandle;
  private readonly hemi: THREE.HemisphereLight;
  private readonly sun: THREE.DirectionalLight;
  private readonly sim = new ConquestSim();
  /** Survival: who comes, and what holds them. */
  private readonly siege = new Siege(this.sim);
  private bestWave = 1;
  private dusk = 0;
  private readonly hud: CrystalFrontHud;

  // Game mode & state
  private playMode: CrystalFrontPlayMode = "conquest";
  private phase: Phase = "ready";
  private elapsed = 0;
  private impactTimer = 0;
  private passiveIncomeTimer = 0;
  private hudThrottle = 0;

  // Where the rover stands, and where it is rolling to
  private playerX = RANGE_TEE_POS.x;
  private playerZ = RANGE_TEE_POS.z;
  private targetPlayerX = RANGE_TEE_POS.x;
  private targetPlayerZ = RANGE_TEE_POS.z;
  private aimX = 0;
  private aimZ = 50;
  private recoil = 0;

  // Economy & progression (Conquest)
  private shards = 100;
  private glow = 25;
  private starArmed = false;
  private heartOwner: Owner = "wild";
  private controlledBases: BaseId[] = ["south"];
  private totalKills = 0;
  private totalShots = 0;
  private streak = 0;
  private lastShotDistM: number | null = null;

  // The ball's flight
  private ballState: BallState = createBallState({ x: 0, y: 5, z: 102 }, 0, 0, 0, 0, 0);
  private readonly shellMesh: THREE.Mesh;
  private readonly shellLight: THREE.PointLight;
  private shotStartPos = new THREE.Vector3();
  private shotAimDirX = 0;
  private shotAimDirZ = -1;
  private shotIsStar = false;
  private shotFlightTime = 0;

  // The aim on the ground, and the beam over it when a shooting star is ready
  private readonly reticleGroup = new THREE.Group();
  /** Distance tags (Conquest): one over the aim point, one over every nest still standing. */
  private readonly aimTag = createDistanceTag("#ffd23f", 0.105);
  private readonly baseTags: DistanceTag[] = [];
  private readonly rangeRings = new THREE.Group();
  private readonly ringTags: DistanceTag[] = [];
  private markX = 0;
  private markZ = 0;
  /** True while the aim point is one the player picked; false when the rover lined itself up. */
  private manualAim = false;
  /** Short shots chosen with a click. Measured swing shots keep their own flight. */
  private nearClick: NearClick | null = null;
  private nearClickFlight: NearClick | null = null;
  /** What the rover has lined itself up on (Conquest), followed while it moves. */
  private tracked: TrackedTarget | null = null;
  private retargetIn = 0;
  private readonly reticleRingMat: THREE.MeshBasicMaterial;
  private readonly starBeam: THREE.Mesh;

  // Rings of light, flying shards and the dust they leave
  private readonly shockwaves: ShockwaveFx[] = [];
  private readonly flying: CrystalShard[] = [];
  private readonly shardMesh: THREE.InstancedMesh;
  private readonly dust: THREE.Mesh[] = [];
  private dustCursor = 0;
  private readonly dustTex: THREE.CanvasTexture | null;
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

    this.scene.background = new THREE.Color(0x9fd8e8);
    this.scene.fog = new THREE.FogExp2(0xb8e0e6, 0.0018);

    this.aaa = createAaaSceneHandle(this.scene, "cyber-field");
    this.atmosphere = createAtmosphere(this.scene, "crystal-crater", { centerZ: -30 });

    // A bright morning in the crater
    const hemi = (this.hemi = new THREE.HemisphereLight(0xdff4ff, 0x7a9a5a, 1.25));
    this.scene.add(hemi);

    const sun = (this.sun = new THREE.DirectionalLight(0xfff0d2, 2.5));
    sun.position.set(88, 108, 62);

    const rimLight = new THREE.DirectionalLight(0x52d4ff, 0.98);
    rimLight.position.set(-90, 55, -85);
    this.scene.add(rimLight);
    const warmFill = new THREE.DirectionalLight(0xffe8b8, 0.52);
    warmFill.position.set(70, 65, 85);
    this.scene.add(warmFill);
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

    this.world = buildCrystalFrontWorld(this.scene);
    this.scene.add(this.sim.group);

    // The ball, wrapped in stardust
    this.shellMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.45, 12, 10),
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0x5fdcec,
        emissiveIntensity: 1.4,
        roughness: 0.2,
      }),
    );
    this.shellMesh.visible = false;
    this.scene.add(this.shellMesh);

    this.shellLight = new THREE.PointLight(0x9ff0ff, 0, 28);
    this.scene.add(this.shellLight);

    // The aim
    this.reticleRingMat = new THREE.MeshBasicMaterial({
      color: 0xffd23f,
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

    this.starBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.28, 70, 8),
      new THREE.MeshBasicMaterial({ color: 0xffa51f, transparent: true, opacity: 0.72 }),
    );
    this.starBeam.position.y = 35;
    this.starBeam.visible = false;
    this.reticleGroup.add(this.starBeam);
    this.scene.add(this.reticleGroup);
    if (this.aimTag) this.scene.add(this.aimTag.sprite);
    for (let i = 0; i < 9; i++) {
      const tag = createDistanceTag("#ffc4f0", 0.082);
      if (!tag) break;
      tag.sprite.visible = false;
      this.baseTags.push(tag);
      this.scene.add(tag.sprite);
    }
    // Range rings around the rover every 50 m, each with its distance written on it: how far anything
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

    // Shards that fly from the crabs
    const dropGeo = new THREE.OctahedronGeometry(0.24, 0);
    const dropMat = new THREE.MeshStandardMaterial({ color: 0xff8ae0, emissive: 0xd43fa4, emissiveIntensity: 0.6, roughness: 0.15 });
    this.shardMesh = new THREE.InstancedMesh(dropGeo, dropMat, MAX_SHARDS);
    this.shardMesh.count = 0;
    this.shardMesh.frustumCulled = false;
    this.scene.add(this.shardMesh);

    this.dustTex = createDustTexture();

    this.ctx.setHint("💎 Träffa kristallen!");
    this.hud = new CrystalFrontHud({
      onSwitchMode: (m) => this.setPlayMode(m),
      onBuild: (opt) => this.buildOption(opt),
      onMinimapAim: (wx, wz) => {
        this.aimAtWorldPoint(wx, wz);
        this.audio.ui();
      },
      onRepositionBase: (baseId) => this.repositionToBase(baseId),
    });
  }

  start(): void {
    this.hud.mount();
    this.bindInputs();
    this.unsubLocale = onLocaleChange(() => this.syncHud());
    const last = kept();
    this.bestWave = Math.max(1, Number(last.best) || 1);
    if (last.play === "survival") this.playMode = "survival";
    this.resetModeState();
  }

  /** Kids: no distance/name labels, no greenhouse "round map" clutter, enemies and crystals about twice as big. */
  private applyKidsLook(): void {
    this.scene.traverse((o) => {
      if ((o as THREE.Sprite).isSprite) o.visible = false;
    });
    const site = this.scene.getObjectByName("cf-landing-site");
    if (site) {
      for (const c of site.children) {
        const m = c as THREE.Mesh;
        const col = (m.material as THREE.MeshStandardMaterial | undefined)?.color?.getHex();
        const near = Math.hypot(c.position.x - 17, c.position.z + 2) < 5.5;
        if (near || col === 0xd6f6ff || col === 0xff6a5a || col === 0x4fb45a) c.visible = false;
      }
    }
    for (const e of this.sim.enemies) {
      if (e.mesh.userData.kidsBig) continue;
      e.mesh.userData.kidsBig = true;
      e.mesh.scale.multiplyScalar(2);
    }
    if (!this.kidsCrystalsBig) {
      this.kidsCrystalsBig = true;
      this.scene.traverse((o) => {
        if (o.name === "cf-great-crystal") o.scale.multiplyScalar(1.8);
      });
    }
  }
  private kidsCrystalsBig = false;
  private kidsStage: KidsToyStage | null = null;

  render(renderer: THREE.WebGLRenderer): void {
    if (isKidsMode()) {
      this.applyKidsLook();
      if (!this.kidsStage) this.kidsStage = new KidsToyStage("crystal");
      const c = this.scene.getObjectByName("cf-great-crystal");
      let flight: number | null = null;
      let miss = 0;
      if (this.phase === "flying") {
        const total = Math.hypot(this.aimX - this.shotStartPos.x, this.aimZ - this.shotStartPos.z);
        const gone = Math.hypot(this.ballState.pos.x - this.shotStartPos.x, this.ballState.pos.z - this.shotStartPos.z);
        flight = THREE.MathUtils.clamp(gone / Math.max(1, total), 0, 1);
      }
      if (c) {
        const dx = this.ballState.pos.x - c.position.x;
        const aimDx = this.aimX - c.position.x;
        if (Math.abs(aimDx) > 12) miss = THREE.MathUtils.clamp(aimDx / 80, -.4, .4);
        else if (Math.abs(dx) > 12 && flight !== null) {
          // manual shots can deviate from the aim point; show that deviation near the end
          miss = THREE.MathUtils.clamp(dx / 100, -.4, .4) * flight;
        }
      }
      if (miss !== 0 && Math.abs(miss) <= .08) miss = Math.sign(miss) * .10;
      const ready = this.phase === "ready";
      this.kidsStage.render(renderer, this.camera.aspect, { ready, flight, miss, hero: true });
      if (ready && c) {
        const t = this.kidsStage.target();
        kidsTargetScreen(t, t.r * 2);
      } else kidsClearTarget();
      return;
    }
    this.aaa.ensure(renderer);
    if (isKidsMode()) this.applyKidsLook();
    if (isKidsMode()) {
      // kids: the ring marks the great crystal the children defend
      const c = this.scene.getObjectByName("cf-great-crystal");
      if (c) kidsTarget(c.getWorldPosition(new THREE.Vector3()).setY(c.position.y + 6), this.camera, undefined, renderer.domElement);
    } else {
      let best = null; let bd = Infinity; for (const e of this.sim.enemies) { if (e.alive === false) continue; const d = Math.hypot(e.x - this.playerX, e.z - this.playerZ); if (d < bd) { bd = d; best = e; } } if (best) kidsTarget(new THREE.Vector3(best.x, 1.2, best.z), this.camera, undefined, renderer.domElement);
    }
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

  getPlayMode(): CrystalFrontPlayMode {
    return this.playMode;
  }

  setPlayMode(mode: CrystalFrontPlayMode): void {
    if (this.playMode === mode) return;
    this.playMode = mode;
    keep({ play: mode });
    this.audio.ui();
    this.resetModeState();
  }

  restart(): void {
    this.kidsStage?.reset();
    this.audio.retry();
    this.resetModeState();
  }

  private resetModeState(): void {
    kidsRoundStarted();
    this.nearClick = null;
    this.nearClickFlight = null;
    this.phase = "ready";
    this.impactTimer = 0;
    this.passiveIncomeTimer = 0;
    this.totalKills = 0;
    this.totalShots = 0;
    this.streak = 0;
    this.lastShotDistM = null;
    this.starArmed = false;
    this.recoil = 0;
    this.shellMesh.visible = false;
    this.shellLight.intensity = 0;
    this.clearDust();
    this.clearShockwaves();

    this.playerX = RANGE_TEE_POS.x;
    this.playerZ = RANGE_TEE_POS.z;
    this.targetPlayerX = RANGE_TEE_POS.x;
    this.targetPlayerZ = RANGE_TEE_POS.z;

    if (this.playMode === "conquest") {
      this.shards = 100;
      this.glow = 25;
      this.heartOwner = "wild";
      this.controlledBases = ["south"];
      this.sim.resetConquest();
      this.world.setRangeOverlayVisible(false);
      this.world.setHeartOwner("wild");
      this.world.setBaseOwner("south", "ours");
      this.world.setBaseOwner("west", "wild");
      this.world.setBaseOwner("east", "wild");
      this.world.setBaseOwner("north", "wild");
      this.aimAtWorldPoint(0, 50, false);
      this.autoLineUp(false);
      this.ctx.setHint("");
    } else {
      this.siege.reset();
      this.world.setRangeOverlayVisible(true);
      this.world.setHeartOwner("neutral");
      this.lookAhead();
      this.ctx.setHint("");
      this.hud.showToast(L("Krabborna kommer! Slå så skingras de.", "The crabs are coming! Swing to scatter them."), 4);
    }

    this.dusk = 0;
    this.setHour(0);
    this.snapCameraBehindRover();
    this.syncHud();
  }

  /** Survival: straight down the lane, where a ball without a side to it goes. */
  private lookAhead(): void {
    this.aimAtWorldPoint(RANGE_TEE_POS.x, RANGE_TEE_POS.z - 100, false);
  }

  /** The light of the day, 0 = morning; the whole numbers are the HOURS. */
  private setHour(t: number): void {
    const i = Math.floor(t) % HOURS.length;
    const [a, b] = [HOURS[i], HOURS[(i + 1) % HOURS.length]];
    const p = t - Math.floor(t);
    const mix = (n: 1 | 2) => new THREE.Color(a[n]).lerp(new THREE.Color(b[n]), p);
    this.scene.backgroundIntensity = a[0] + (b[0] - a[0]) * p;
    this.scene.fog?.color.copy(mix(1));
    this.sun.color.copy(mix(2));
    this.sun.intensity = a[3] + (b[3] - a[3]) * p;
    // (survival is about seeing them come: more light on the ground, whatever the hour)
    this.hemi.intensity = a[4] + (b[4] - a[4]) * p + (this.playMode === "survival" ? 1.1 : 0);
  }

  /** What has happened along the bunkers since last time. */
  private tell(news: SiegeNews): void {
    for (const [at, color] of [[news.bunkerDown, 0xffb13d], [news.bunkerUp, 0x39c6e8]] as const) {
      if (!at) continue;
      this.spawnShockwave(at, 6, color);
      this.fx.burstSparks(at, color, 18);
      if (color === 0xffb13d) this.audio.collapse();
      else this.audio.sparkle();
    }
    if (news.breach) {
      // somebody got all the way here: the rover sends out a ring of stardust, and off they fly
      this.spawnShockwave(new THREE.Vector3(this.playerX, getCrystalFrontMapHeight(this.playerX, this.playerZ), this.playerZ), 34, 0xffe08a);
      this.shake.kick(0.5);
      this.audio.warpRingChime(3);
      this.hud.showToast(L("Stjärnringen kastade tillbaka dem!", "The ring of stars threw them back!"), 2.6);
    }
    if (news.boss) {
      this.audio.trexRoar();
      this.shake.kick(0.8);
      this.hud.showToast(L("Krabbdrottningen kommer!", "The Crab Queen is coming!"), 4);
    }
    if (news.wave) {
      if (news.gift === "star") this.starArmed = true;
      if (news.wave > this.bestWave) keep({ best: (this.bestWave = news.wave) });
      this.audio.cheer();
      this.audio.gold();
      this.hud.showToast(L("Våg ", "Wave ") + news.wave + " · " + L(...GIFT_WORDS[news.gift!]), 4.5);
      for (const b of this.siege.bunkers) this.fx.burstSparks(b.mesh.position.clone().setY(b.mesh.position.y + 4), 0xffe08a, 14);
    }
  }

  private snapCameraBehindRover(): void {
    const dx = this.aimX - this.playerX;
    const dz = this.aimZ - this.playerZ;
    const len = Math.max(0.01, Math.hypot(dx, dz));
    const dirX = dx / len;
    const dirZ = dz / len;
    const py = getCrystalFrontMapHeight(this.playerX, this.playerZ);
    const kidsCam = isKidsMode();
    const camHeight = kidsCam ? 8.5 : this.playMode === "survival" ? 17 : 15.0;
    const camBack = kidsCam ? 11 : this.playMode === "survival" ? 17.5 : 18.5;
    this.camPos.set(this.playerX - dirX * camBack, py + camHeight, this.playerZ - dirZ * camBack);
    this.camLook.set(this.playerX + dirX * 42, py + 1.5, this.playerZ + dirZ * 42);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  /**
   * Conquest auto line-up: turns the rover to the best next target so the player only has to hit the
   * distance shown. Nearest pack of crabs first (a bigger or attacking pack wins a tie), then thistles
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

  /** How much a pack of units round `u` is worth shooting at from where the rover stands, and where its middle is. */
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
    return { x: st.x, z: st.z, score: (st.kind === "thorn" ? 6 : 10) - d * 0.5, structure: st };
  }

  /** The best thing to shoot at from here: the nearest pack first (a bigger or attacking one wins a tie), then thistles and bases. */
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
   * Conquest, between shots: the rover (and with it the camera) stays turned to what is most worth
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

  /** How far the nearest living enemy unit is from the rover (null when there is none). */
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
    if (this.playMode === "survival" && this.aimTag) {
      // the thickest band ahead, and how far it is
      const best = this.phase === "ready" ? this.siege.best() : null;
      this.aimTag.sprite.visible = best !== null;
      if (best) {
        this.markX += (best.x - this.markX) * (Math.hypot(best.x - this.markX, best.z - this.markZ) > 14 ? 1 : 0.12);
        this.markZ += (best.z - this.markZ) * (Math.abs(best.z - this.markZ) > 14 ? 1 : 0.12);
        this.aimTag.set(Math.round(Math.hypot(this.markX - this.playerX, this.markZ - this.playerZ)) + " m");
        this.aimTag.sprite.position.set(this.markX, getCrystalFrontMapHeight(this.markX, this.markZ) + (this.siege.boss ? 15 : 5.5), this.markZ);
      }
    } else if (this.aimTag) {
      this.aimTag.sprite.visible = conquest;
      if (conquest) {
        const d = Math.hypot(this.aimX - this.playerX, this.aimZ - this.playerZ);
        this.aimTag.set(Math.round(d) + " m");
        this.aimTag.sprite.position.set(this.aimX, getCrystalFrontMapHeight(this.aimX, this.aimZ) + 7.5, this.aimZ);
      }
    }
    // Rings and their labels follow the rover; the labels sit just off the aim line so they never cover the target.
    this.rangeRings.visible = conquest;
    const py = getCrystalFrontMapHeight(this.playerX, this.playerZ);
    this.rangeRings.position.set(this.playerX, py + 0.35, this.playerZ);
    const aimAng = Math.atan2(this.aimX - this.playerX, this.aimZ - this.playerZ) + 0.3;
    this.ringTags.forEach((tag, k) => {
      const r = RANGE_RING_RADII[k];
      const x = this.playerX + Math.sin(aimAng) * r;
      const z = this.playerZ + Math.cos(aimAng) * r;
      tag.sprite.visible = conquest;
      tag.sprite.position.set(x, getCrystalFrontMapHeight(x, z) + 2.2, z);
    });

    // Named tags: every base and thistle still standing, the crystal, and the nearest packs of crabs.
    type Mark = { x: number; z: number; up: number; label: string; rank: number };
    const marks: Mark[] = [];
    if (conquest) {
      const sv = L("sv", "en") === "sv";
      for (const st of this.sim.structures) {
        if (!st.alive) continue;
        const base = st.kind === "nest" || st.kind === "queen-nest";
        marks.push({ x: st.x, z: st.z, up: base ? 15 : 8, label: base ? (sv ? "Bo" : "Nest") : sv ? "Tistel" : "Thistle", rank: base ? 0 : 2 });
      }
      if (this.heartOwner !== "ours") marks.push({ x: 0, z: 0, up: 16, label: sv ? "Kristallen" : "The crystal", rank: 1 });
      // packs: one mark per group of units, nearest first
      const seen: { x: number; z: number }[] = [];
      const units = this.sim.enemies.filter((u) => u.alive).sort((a, b) => Math.hypot(a.x - this.playerX, a.z - this.playerZ) - Math.hypot(b.x - this.playerX, b.z - this.playerZ));
      for (const u of units) {
        if (seen.length >= 4) break;
        if (seen.some((p) => Math.hypot(p.x - u.x, p.z - u.z) < 22)) continue;
        seen.push({ x: u.x, z: u.z });
        marks.push({ x: u.x, z: u.z, up: 6, label: sv ? "Krabbor" : "Crabs", rank: 3 });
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
      tag.sprite.position.set(m.x, getCrystalFrontMapHeight(m.x, m.z) + m.up, m.z);
      tag.sprite.visible = true;
    }
    for (; i < this.baseTags.length; i++) this.baseTags[i].sprite.visible = false;
  }

  aimAtWorldPoint(wx: number, wz: number, manual = true): { x: number; z: number; distanceM: number } {
    this.manualAim = manual;
    this.nearClick = null;
    if (manual) this.tracked = null;
    const dist = this.moveAim(wx, wz);
    this.syncHud();
    return { x: this.aimX, z: this.aimZ, distanceM: dist };
  }

  /** Puts the aim point (reticle, rover turret) somewhere; returns how far it is. */
  private moveAim(wx: number, wz: number): number {
    const clamped = clampToPlayableMap(wx, wz);
    this.aimX = clamped.x;
    this.aimZ = clamped.z;
    const ay = getCrystalFrontMapHeight(this.aimX, this.aimZ);
    this.reticleGroup.position.set(this.aimX, ay + 0.22, this.aimZ);
    const dx = this.aimX - this.playerX;
    const dz = this.aimZ - this.playerZ;
    this.world.setPlayerRoverPose(this.playerX, this.playerZ, Math.atan2(-dx, -dz), this.recoil);
    return Math.hypot(dx, dz);
  }

  repositionToBase(baseId: BaseId): boolean {
    if (this.playMode !== "conquest" || !this.controlledBases.includes(baseId)) return false;
    const site = CRYSTAL_FRONT_BASES[baseId];
    this.targetPlayerX = site.x;
    this.targetPlayerZ = site.z;
    this.playerX = site.x;
    this.playerZ = site.z;
    const nextTarget = this.findNearestNest(site.x, site.z);
    if (!this.autoLineUp(false)) {
      if (nextTarget) this.aimAtWorldPoint(nextTarget.x, nextTarget.z, false);
      else this.aimAtWorldPoint(0, 0, false);
    }
    this.audio.choose();
    this.hud.showToast(L("Förflyttad till " + site.nameSv, "Repositioned to " + site.nameEn), 2.0);
    this.syncHud();
    return true;
  }

  private findNearestNest(fromX: number, fromZ: number): { x: number; z: number } | null {
    let best: { x: number; z: number } | null = null;
    let bestDist = Infinity;
    for (const s of this.sim.structures) {
      if (!s.alive || (s.kind !== "nest" && s.kind !== "queen-nest")) continue;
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
    if (option === "star" && this.starArmed) return false;
    const cost = BUILD_COSTS[option];
    if (this.shards < cost.shards || this.glow < cost.glow) {
      this.hud.showToast(L("Samla lite mer först!", "Gather a little more first!"), 1.6);
      return false;
    }

    this.shards -= cost.shards;
    this.glow -= cost.glow;

    if (option === "rangers") {
      this.sim.spawnRangers(this.playerX, this.playerZ);
      this.audio.choose();
      this.hud.showToast(L("Fyra utforskare på väg!", "Four explorers on their way!"), 2.2);
    } else if (option === "dome") {
      this.sim.spawnDome(this.playerX, this.playerZ);
      this.audio.blockHit();
      this.hud.showToast(L("Kupolen står!", "The dome is up!"), 2.2);
    } else if (option === "rover") {
      this.sim.spawnAlliedRover(this.playerX, this.playerZ);
      this.audio.choose();
      this.hud.showToast(L("En rover till – den skjuter med vid varje slag!", "One more rover – it fires along with every shot!"), 2.4);
    } else if (option === "star") {
      this.starArmed = true;
      this.audio.zap();
      this.hud.showToast(L("Nästa slag blir ett stjärnfall!", "Your next shot is a shooting star!"), 3.2);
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
  /** A nearby enemy, enemy structure or great crystal drawn under the pointer. */
  private nearClickTarget(ev: PointerEvent): NearClick | null {
    const dom = this.ctx.renderer?.domElement as HTMLElement | null;
    const rect = dom?.getBoundingClientRect?.() ?? { left: 0, top: 0, width: window.innerWidth || 1920, height: window.innerHeight || 1080 };
    const ndc = new THREE.Vector2(
      ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1,
      -((ev.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1,
    );
    this.camera.updateMatrixWorld();
    this.scene.updateMatrixWorld(true);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.camera);
    let result = null as NearClick | null;
    let bestDistance = Infinity;
    const consider = (root: THREE.Object3D, x: number, z: number, enemy?: EnemyUnit): void => {
      if (Math.hypot(x - this.playerX, z - this.playerZ) >= 18) return;
      for (const hit of ray.intersectObject(root, true)) {
        const mesh = hit.object as THREE.Mesh;
        if (!mesh.isMesh) continue;
        const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
        if (mat && (!mat.visible || mat.opacity < 0.5)) continue;
        let visible = true;
        for (let o: THREE.Object3D | null = mesh; o; o = o.parent) if (!o.visible) visible = false;
        if (!visible) continue;
        if (hit.distance < bestDistance) {
          bestDistance = hit.distance;
          result = { x, z, point: hit.point.clone(), direct: true, enemy };
        }
        break;
      }
    };
    for (const u of this.sim.enemies) if (u.alive) consider(u.mesh, u.x, u.z, u);
    for (const st of this.sim.structures) if (st.alive) consider(st.mesh, st.x, st.z);
    this.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || mesh.geometry?.type !== "LatheGeometry") return;
      const at = o.getWorldPosition(new THREE.Vector3());
      if (Math.abs(at.x) < 0.01 && Math.abs(at.z) < 0.01) consider(o, at.x, at.z);
    });
    if (!result) return null;
    const terrain = ray.intersectObject(this.world.terrain, false)[0];
    if (terrain && terrain.distance + 0.3 < bestDistance) return null;
    return result;
  }

  fireDebugShotToDistance(distanceM: number): void {
    if (this.phase !== "ready") return;
    if (this.nearClick) {
      const near = this.nearClick;
      const d = Math.hypot(near.x - this.playerX, near.z - this.playerZ);
      const duration = Math.max(0.45, d / 16);
      this.fireShellWithLaunch(Math.max(2, Math.min(12, d / duration)), 0.45, 0, 2200, 0);
      this.nearClickFlight = { ...near, point: near.point.clone(), duration };
      return;
    }
    const d = clamp(distanceM, 18, 235);
    const vlaDeg = d < 65 ? 28 : d < 130 ? 22 : 16;
    const launchAngleRad = (vlaDeg * Math.PI) / 180;
    const dx = this.aimX - this.playerX;
    const dz = this.aimZ - this.playerZ;
    const len = Math.max(0.01, Math.hypot(dx, dz));
    const baseDir = Math.atan2(dx / len, -(dz / len));
    const startY = getCrystalFrontMapHeight(this.playerX, this.playerZ) + 2.2;
    let lo = 4;
    let best = 12, bestMiss = Infinity;
    let hi = 92;
    for (let iter = 0; iter < 16; iter++) {
      const mid = (lo + hi) * 0.5;
      const probe = createBallState({ x: this.playerX, y: startY, z: this.playerZ }, mid, launchAngleRad, baseDir, 2200, 0);
      let t = 0;
      while (t < 8.5) {
        const gy = getCrystalFrontMapHeight(probe.pos.x, probe.pos.z);
        stepBall(probe, 1 / 60, gy);
        t += 1 / 60;
        if (probe.pos.y <= getCrystalFrontMapHeight(probe.pos.x, probe.pos.z) + BALL_RADIUS + 0.15) break;
      }
      const landedDist = Math.hypot(probe.pos.x - this.playerX, probe.pos.z - this.playerZ);
      if (Math.abs(landedDist - d) < bestMiss) { bestMiss = Math.abs(landedDist - d); best = mid; }
      if (landedDist < d) lo = mid;
      else hi = mid;
    }
    this.fireShellWithLaunch(best, launchAngleRad, 0, 2200, 0);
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

    const py = getCrystalFrontMapHeight(this.playerX, this.playerZ);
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

    this.shotIsStar = this.starArmed;
    if (this.shotIsStar) this.starArmed = false;

    if (isKidsMode()) this.kidsStage?.reset();
    this.nearClickFlight = null;
    this.phase = "flying";
    this.shotFlightTime = 0;
    this.totalShots++;
    this.recoil = 1.0;
    this.world.triggerRoverMuzzleFlash();

    this.shellMesh.visible = true;
    this.shellMesh.position.copy(this.shotStartPos);
    this.shellLight.intensity = this.shotIsStar ? 4.5 : 2.2;
    this.shellLight.color.setHex(this.shotIsStar ? 0xffa51f : 0x9ff0ff);

    // Reset tee-hold camera tracker!
    this.follow.reset();

    this.audio.hit(clamp(ballSpeedMs / 60, 0.45, 1.0));
    this.audio.tnt();
    this.shake.kick(this.shotIsStar ? 0.55 : 0.25);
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
    const survival = this.playMode === "survival";
    const baseRadius = (survival ? 13.5 : 11.5) * forgiveness.hitRadiusScale;
    const outcome = this.sim.applyArtilleryImpact(impactPos.x, impactPos.z, baseRadius, 1.0, this.shotIsStar);

    // The allied rovers fire along
    let volley: ImpactOutcome | null = null;
    if (this.playMode === "conquest") {
      volley = this.sim.fireAlliedRoverVolley(impactPos.x, impactPos.z);
    } else {
      // the ball bursts into sparks, and each finds a band of crabs of its own: no ball is ever wasted
      const rovers = this.sim.aliveFriendlyCount("rover");
      for (const u of this.siege.sparksFrom(impactPos.x, impactPos.z, 70, 3 + rovers)) {
        this.sim.spark(impactPos.x, impactPos.z, u.x, u.z, 0xffe08a);
        const at = new THREE.Vector3(u.x, getCrystalFrontMapHeight(u.x, u.z), u.z);
        addOutcome(outcome, this.sim.applyArtilleryImpact(u.x, u.z, 5.5, 0.6));
        this.spawnShockwave(at, 6, 0xffe08a);
      }
    }

    const totalKillsHere = outcome.kills + (volley?.kills ?? 0);
    const totalMin = outcome.shardsEarned + (volley?.shardsEarned ?? 0);
    const totalGas = outcome.glowEarned + (volley?.glowEarned ?? 0);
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
    this.spawnShockwave(impactPos, this.shotIsStar ? 36 : 14, this.shotIsStar ? 0xffa51f : 0x4fd8e6, this.shotIsStar);
    this.fx.burstSparks(impactPos, this.shotIsStar ? 0xffa51f : 0x4fd8e6, this.shotIsStar ? 46 : 24);
    this.audio.explode();
    if (this.shotIsStar) {
      this.audio.tnt();
      this.shake.kick(1.1);
    } else {
      this.shake.kick(totalKillsHere >= 3 ? 0.65 : 0.38);
    }

    // Every crab that was hit scatters in glittering shards
    for (const kp of killedPositions) {
      this.scatterShards(kp.x, kp.z);
    }
    for (const sp of structPositions) {
      this.spawnShockwave(sp, 20, 0xe879f9);
      this.audio.collapse();
    }

    if (this.playMode === "conquest") {
      this.shards += totalMin;
      this.glow += totalGas;

      // Nests that are now ours
      for (const bId of capturedBases) {
        if (!this.controlledBases.includes(bId)) {
          this.controlledBases.push(bId);
          this.world.setBaseOwner(bId, "ours");
          this.audio.cheer();
          this.hud.showToast(
            L(CRYSTAL_FRONT_BASES[bId].nameSv + " är er!", CRYSTAL_FRONT_BASES[bId].nameEn + " is yours!"),
            3.2,
          );
        }
      }

      // Is the hill of the great crystal clear?
      if (this.heartOwner !== "ours" && this.sim.isAreaCleared(0, 0, 24)) {
        this.heartOwner = "ours";
        this.world.setHeartOwner("ours");
        if (!this.controlledBases.includes("center")) {
          this.controlledBases.push("center");
        }
        this.shards += 75;
        this.glow += 40;
        this.audio.gold();
        this.hud.showToast(
          L("Stora kristallen lyser för er!", "The great crystal shines for you!"),
          3.2,
        );
      }

      // The rover rolls on over ground that is clear, as one walks on along a golf course
      const dest = clampToPlayableMap(impactPos.x, impactPos.z);
      // kids: the rover stays at the first tee for the whole round, the crystal is always the target
      if (!isKidsMode() && shotDist >= 16 && isPlayableGround(dest.x, dest.z) && this.sim.isAreaCleared(dest.x, dest.z, 17)) {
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
        this.hud.showToast(L("Alla bon är tomma!", "All the nests are empty!"), 5.0);
      }
    } else {
      const news: SiegeNews = {};
      const queen = this.siege.boss;
      this.siege.score(totalKillsHere, news);
      if (queen && !queen.alive) this.queenFalls(queen.x, queen.z);
      else if (totalKillsHere >= 10) this.audio.cheer();
      if (totalKillsHere >= 6 && !news.wave && !news.boss) this.hud.showToast(totalKillsHere + L(" på ett slag!", " with one shot!"), 1.8);
      this.tell(news);
    }

    // kids: a ball that lands on the great crystal counts as a hit with the reward
    const crystalHit = isKidsMode() && (() => { const c = this.scene.getObjectByName("cf-great-crystal"); return !!c && Math.hypot(impactPos.x - c.position.x, impactPos.z - c.position.z) <= 12; })();
    if (crystalHit) this.kidsCrystalStruck();
    kidsResult(totalKillsHere > 0 || outcome.structuresDestroyed > 0 || crystalHit ? "hit" : "miss", kidsScreenOf(impactPos, this.camera));
    this.syncHud();
  }

  /** The queen bursts into crystals, and everybody cheers. */
  private queenFalls(x: number, z: number): void {
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4;
      this.scatterShards(x + Math.cos(a) * i * 0.8, z + Math.sin(a) * i * 0.8);
      if (i % 3 === 0) this.fx.burstSparks(new THREE.Vector3(x, getCrystalFrontMapHeight(x, z) + 4 + i, z), [0xff7ad9, 0xffcf3a, 0x8f7bff][i / 3], 30);
    }
    this.spawnShockwave(new THREE.Vector3(x, getCrystalFrontMapHeight(x, z), z), 40, 0xff7ad9, true);
    this.audio.podiumFanfare();
    this.shake.kick(1.1);
    this.hud.showToast(L("Krabbdrottningen sprack i tusen kristaller!", "The Crab Queen burst into a thousand crystals!"), 5);
  }

  private spawnShockwave(pos: THREE.Vector3, maxScale: number, colorHex: number, isStar = false): void {
    const baseY = getCrystalFrontMapHeight(pos.x, pos.z);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.6, 1.25, 32),
      new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.92, side: THREE.DoubleSide }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(pos.x, baseY + 0.28, pos.z);
    this.scene.add(ring);

    const flash = new THREE.Mesh(
      new THREE.SphereGeometry(isStar ? 2.6 : 1.4, 12, 10),
      new THREE.MeshBasicMaterial({ color: isStar ? 0xffffff : 0xfef08a, transparent: true, opacity: 0.96 }),
    );
    flash.position.set(pos.x, pos.y + 0.9, pos.z);
    this.scene.add(flash);

    let starBurst: THREE.Group | undefined;
    if (isStar) {
      starBurst = new THREE.Group();
      starBurst.position.set(pos.x, baseY, pos.z);
      const stem = new THREE.Mesh(
        new THREE.CylinderGeometry(2.2, 4.2, 16, 12),
        new THREE.MeshBasicMaterial({ color: 0x4fd8e6, transparent: true, opacity: 0.85 }),
      );
      stem.position.y = 8;
      starBurst.add(stem);

      const cap = new THREE.Mesh(
        new THREE.SphereGeometry(8.5, 14, 10),
        new THREE.MeshBasicMaterial({ color: 0xffa51f, transparent: true, opacity: 0.9 }),
      );
      cap.scale.set(1.35, 0.72, 1.35);
      cap.position.y = 17.5;
      starBurst.add(cap);

      const crown = new THREE.Mesh(
        new THREE.TorusGeometry(6.8, 1.6, 8, 18),
        new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.78 }),
      );
      crown.rotation.x = Math.PI / 2;
      crown.position.y = 14.5;
      starBurst.add(crown);
      this.scene.add(starBurst);
    }

    this.shockwaves.push({ ring, flash, starBurst, age: 0, duration: isStar ? 1.85 : 0.75, maxScale });
  }

  private scatterShards(x: number, z: number): void {
    const y = getCrystalFrontMapHeight(x, z) + 0.1;
    for (let i = 0; i < 8; i++) {
      if (this.flying.length >= MAX_SHARDS) this.flying.shift();
      const a = Math.random() * Math.PI * 2;
      const spd = 2.2 + Math.random() * 5.2;
      this.flying.push({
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
    if (this.dust.length < MAX_DUST) {
      pool = new THREE.Mesh(
        new THREE.PlaneGeometry(2.6, 2.6),
        new THREE.MeshBasicMaterial({
          ...(this.dustTex ? { map: this.dustTex, color: 0xffffff } : { color: 0xffc4f0 }),
          transparent: true,
          opacity: 0.88,
          depthWrite: false,
        }),
      );
      pool.rotation.x = -Math.PI / 2;
      this.scene.add(pool);
      this.dust.push(pool);
    } else {
      pool = this.dust[this.dustCursor % MAX_DUST];
      this.dustCursor++;
    }
    const s = 0.85 + Math.random() * 1.1;
    pool.scale.set(s, s, 1);
    pool.rotation.z = Math.random() * Math.PI * 2;
    pool.position.set(x, y + 0.03 + (this.dustCursor % 5) * 0.003, z);
    pool.visible = true;
  }

  private clearDust(): void {
    this.flying.length = 0;
    this.shardMesh.count = 0;
    for (const p of this.dust) p.visible = false;
  }

  private dropShockwave(sw: ShockwaveFx): void {
    for (const o of [sw.ring, sw.flash, sw.starBurst]) {
      if (!o) continue;
      this.scene.remove(o);
      o.traverse((m) => {
        if (!(m instanceof THREE.Mesh)) return;
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      });
    }
  }

  private clearShockwaves(): void {
    for (const sw of this.shockwaves) {
      this.dropShockwave(sw);
    }
    this.shockwaves.length = 0;
  }

  private victoryTime = 0;
  update(dt: number): void {
    this.victoryTime = this.phase === "victory" ? this.victoryTime + dt : 0;
    if (this.victoryTime >= 3) { this.restart(); return; }
    const safeDt = Math.min(dt, 0.05);
    this.elapsed += safeDt;
    this.recoil = Math.max(0, this.recoil - safeDt * 3.5);
    this.hud.tickToast(safeDt);

    // Roll towards where the last ball opened the way
    this.playerX += (this.targetPlayerX - this.playerX) * Math.min(1, safeDt * 3.2);
    this.playerZ += (this.targetPlayerZ - this.playerZ) * Math.min(1, safeDt * 3.2);
    this.followTarget(safeDt);
    const aimYaw = Math.atan2(-(this.aimX - this.playerX), -(this.aimZ - this.playerZ));
    this.world.setPlayerRoverPose(this.playerX, this.playerZ, aimYaw, this.recoil);
    this.world.update(safeDt, this.elapsed);

    // The aim breathes
    const pulse = 1 + Math.sin(this.elapsed * 5.0) * 0.08;
    this.reticleGroup.scale.set(pulse, 1, pulse);
    const showStar = this.starArmed;
    this.reticleGroup.visible = this.playMode === "conquest" || this.manualAim || showStar;
    this.reticleRingMat.color.setHex(showStar ? 0xffa51f : 0xffd23f);
    this.updateDistanceTags();
    this.starBeam.visible = showStar;

    if (this.playMode === "survival") {
      this.tell(this.siege.update(safeDt, this.elapsed));
      const hour = Math.floor((this.siege.wave - 1) / HOUR_WAVES);
      if (this.dusk < hour) this.setHour((this.dusk = Math.min(hour, this.dusk + safeDt / 14)));
    }

    // Crabs and expedition
    const simRes = this.sim.update(safeDt, this.elapsed, this.playerX, this.playerZ);
    if (simRes.autoKills > 0) {
      this.totalKills += simRes.autoKills;
      if (this.playMode === "conquest") {
        this.shards += simRes.shards;
        this.glow += simRes.glow;
      }
    }

    // What the places we hold bring in
    if (this.playMode === "conquest" && this.phase !== "victory") {
      this.passiveIncomeTimer += safeDt;
      if (this.passiveIncomeTimer >= 3.0) {
        this.passiveIncomeTimer = 0;
        const baseCount = this.controlledBases.length;
        const heartBonus = this.heartOwner === "ours" ? 8 : 0;
        this.shards += baseCount * 6 + heartBonus;
        this.glow += baseCount * 3 + (this.heartOwner === "ours" ? 5 : 0);
      }
    }

    // Step projectile flight
    if (this.phase === "flying" && this.nearClickFlight) {
      this.shotFlightTime += safeDt;
      const f = this.nearClickFlight;
      const t = Math.min(1, this.shotFlightTime / (f.duration ?? 1));
      if (f.enemy?.alive) {
        f.point.x += f.enemy.x - f.x;
        f.point.z += f.enemy.z - f.z;
        f.x = f.enemy.x;
        f.z = f.enemy.z;
        f.point.y = Math.max(f.point.y, getCrystalFrontMapHeight(f.x, f.z) + BALL_RADIUS);
      }
      const pos = this.shotStartPos.clone().lerp(f.point, t);
      pos.y += 4 * t * (1 - t) * 2.2;
      this.ballState.pos.x = pos.x;
      this.ballState.pos.y = pos.y;
      this.ballState.pos.z = pos.z;
      this.shellMesh.position.copy(pos);
      this.shellLight.position.copy(pos);
      if (t >= 1) {
        this.nearClickFlight = null;
        this.nearClick = null;
        this.resolveImpact(new THREE.Vector3(f.x, getCrystalFrontMapHeight(f.x, f.z), f.z));
      }
    } else if (this.phase === "flying") {
      this.shotFlightTime += safeDt;
      const groundY = getCrystalFrontMapHeight(this.ballState.pos.x, this.ballState.pos.z);
      stepBall(this.ballState, safeDt, groundY);
      this.shellMesh.position.set(this.ballState.pos.x, this.ballState.pos.y, this.ballState.pos.z);
      this.shellLight.position.set(this.ballState.pos.x, this.ballState.pos.y, this.ballState.pos.z);

      const postGroundY = getCrystalFrontMapHeight(this.ballState.pos.x, this.ballState.pos.z);
      if (this.ballState.pos.y <= postGroundY + BALL_RADIUS + 0.15 || this.shotFlightTime > 8.5) {
        const hitPos = new THREE.Vector3(this.ballState.pos.x, postGroundY, this.ballState.pos.z);
        this.resolveImpact(hitPos);
      }
    } else if (this.phase === "impact") {
      this.impactTimer -= safeDt;
      if (this.impactTimer <= 0) {
        this.phase = this.playMode === "conquest" && this.sim.remainingEnemyBases() === 0 ? "victory" : "ready";
        if (isKidsMode() && this.phase === "ready") {
          // kids: the crystal stays the target, so the camera stays on it between shots
          const c = this.scene.getObjectByName("cf-great-crystal");
          if (c) this.aimAtWorldPoint(c.position.x, c.position.z, true);
        } else if (this.playMode === "conquest" && this.phase === "ready") {
          // Auto line-up for the next ball. A spot the player picked is kept for as long as there is
          // still something to hit there; otherwise the rover turns to the best next target.
          const distToAim = Math.hypot(this.aimX - this.playerX, this.aimZ - this.playerZ);
          const keepManual = this.manualAim && distToAim >= 20 && !this.sim.isAreaCleared(this.aimX, this.aimZ, 16);
          if (!keepManual && !this.autoLineUp(true) && distToAim < 20) {
            const nextBase = this.findNearestNest(this.playerX, this.playerZ);
            if (nextBase) this.aimAtWorldPoint(nextBase.x, nextBase.z, false);
          }
        }
        if (this.playMode === "survival") this.lookAhead();
        this.syncHud();
      }
    }

    // Update camera (tee-hold during flight -> smooth follow -> back to rover)
    this.updateCamera(safeDt);

    // Light, shards and sparks
    this.updateShockwaves(safeDt);
    this.updateShardsFlight(safeDt);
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
    const py = getCrystalFrontMapHeight(this.playerX, this.playerZ);

    const kidsCam = isKidsMode();
    const camHeight = kidsCam ? 8.5 : this.playMode === "survival" ? 17 : 15.0;
    const camBack = kidsCam ? 11 : this.playMode === "survival" ? 17.5 : 18.5;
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
        Math.max(this.ballState.pos.y + 10, getCrystalFrontMapHeight(this.ballState.pos.x, this.ballState.pos.z) + 12),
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
      if (sw.starBurst) {
        const rise = 0.35 + p * 1.15;
        sw.starBurst.scale.set(0.45 + p * 1.15, rise, 0.45 + p * 1.15);
        sw.starBurst.traverse((obj) => {
          if (obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshBasicMaterial) {
            obj.material.opacity = Math.max(0, (1 - p * 0.95) * 0.88);
          }
        });
      }
      if (sw.age >= sw.duration) {
        this.dropShockwave(sw);
        this.shockwaves.splice(i, 1);
      }
    }
  }

  private updateShardsFlight(dt: number): void {
    let alive = 0;
    for (let i = this.flying.length - 1; i >= 0; i--) {
      const d = this.flying[i];
      d.life += dt;
      if (d.life >= d.maxLife) {
        this.flying.splice(i, 1);
        continue;
      }
      d.vy -= 18 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      const floorY = getCrystalFrontMapHeight(d.x, d.z) + 0.08;
      if (d.y < floorY) {
        d.y = floorY;
        d.vx *= 0.35;
        d.vz *= 0.35;
        d.vy = 0;
      }
      this.dummyObj.position.set(d.x, d.y, d.z);
      this.dummyObj.scale.setScalar(d.scale * (1 - (d.life / d.maxLife) * 0.4));
      this.dummyObj.updateMatrix();
      this.shardMesh.setMatrixAt(alive++, this.dummyObj.matrix);
    }
    this.shardMesh.count = alive;
    if (alive > 0) this.shardMesh.instanceMatrix.needsUpdate = true;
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
    const crystal = isKidsMode() ? this.kidsCrystalUnderPointer(ev) : null;
    const hits = crystal ? [] : this.raycaster.intersectObject(this.world.terrain, false);
    if (crystal || hits.length > 0) {
      // Same rule as the other games: the first visible surface, or the playable ground in front of scenery.
      const from = { x: this.playerX, z: this.playerZ };
      const canvasLike = { getBoundingClientRect: () => rect };
      const p = crystal?.clone() ?? groundUnderPointer(
        { clientX: ev.clientX, clientY: ev.clientY, currentTarget: canvasLike } as unknown as PointerEvent,
        this.camera, from, { ground: getCrystalFrontMapHeight, reach: 235, scene: this.scene },
      );
      if (Math.hypot(p.x, p.z) > 126) {
        // Walk back along the shot to the edge of the circular map.
        const dx = p.x - from.x, dz = p.z - from.z;
        let lo = 0, hi = 1;
        for (let i = 0; i < 24; i++) {
          const mid = (lo + hi) / 2;
          if (Math.hypot(from.x + dx * mid, from.z + dz * mid) > 126) hi = mid; else lo = mid;
        }
        p.x = from.x + dx * lo;
        p.z = from.z + dz * lo;
      }
      const direct = crystal ? null : this.nearClickTarget(ev);
      if (direct) {
        p.x = direct.x;
        p.z = direct.z;
      }
      const range = Math.hypot(p.x - from.x, p.z - from.z);
      // Clicked shots can land as close as 5 m.
      if (!direct && range > 1e-3 && range < 5) {
        p.x = from.x + (p.x - from.x) * 5 / range;
        p.z = from.z + (p.z - from.z) * 5 / range;
      }
      const aimed = this.aimAtWorldPoint(p.x, p.z);
      if (direct || aimed.distanceM < 18) {
        this.nearClick = direct ?? {
          x: aimed.x,
          z: aimed.z,
          point: new THREE.Vector3(aimed.x, getCrystalFrontMapHeight(aimed.x, aimed.z) + BALL_RADIUS, aimed.z),
          direct: false,
        };
        this.ctx.setHint(L(
          "Kulan går till den gula ringen, " + Math.round(aimed.distanceM) + " m bort.",
          "The ball goes to the yellow ring, " + Math.round(aimed.distanceM) + " m away.",
        ));
      }
      this.audio.ui();
      if (ev.shiftKey && this.phase === "ready") {
        this.fireDebugShotToDistance(aimed.distanceM);
      }
    }
    return true;
  }

  /**
   * Kids: a click on the ringed great crystal (its body or the target ring) aims at the crystal itself.
   * Kept in one small function so it can move to the shared click handling.
   */
  private kidsCrystalUnderPointer(ev: PointerEvent): THREE.Vector3 | null {
    const c = this.scene.getObjectByName("cf-great-crystal");
    if (!c) return null;
    const at = c.getWorldPosition(new THREE.Vector3());
    if (this.kidsStage) {
      if (this.kidsStage.contains(ev)) return new THREE.Vector3(at.x, at.y, at.z);
      const dx = (ev.clientX / Math.max(1, window.innerWidth) - .5) * 2;
      return new THREE.Vector3(at.x + dx * 65, at.y, at.z);
    }
    const onBody = this.raycaster.intersectObject(c, true).some((h) => {
      for (let o: THREE.Object3D | null = h.object; o; o = o.parent) if (!o.visible) return false;
      return true;
    });
    const centre = kidsScreenOf(at.clone().setY(c.position.y + 6), this.camera);
    const k = Math.min(1.25, Math.max(0.7, (window.innerHeight || 1080) / 1080));
    const inRing = !!centre && Math.hypot(ev.clientX - centre.x, ev.clientY - centre.y) <= 130 * k;
    return onBody || inRing ? new THREE.Vector3(at.x, at.y, at.z) : null;
  }

  private kidsCrystalHits = 0;
  /** Kids: each hit on the great crystal breaks off one of its orbiting shards and makes it glow brighter; the fifth finishes it. */
  private kidsCrystalStruck(): void {
    this.kidsCrystalHits++;
    const c = this.scene.getObjectByName("cf-great-crystal");
    if (!c) return;
    const shards: THREE.Mesh[] = [];
    c.traverse((o) => { const mm = o as THREE.Mesh; if (mm.isMesh && mm.geometry?.type === "OctahedronGeometry") shards.push(mm); });
    const gone = shards[this.kidsCrystalHits - 1];
    if (gone) gone.visible = false;
    for (const mm of shards) {
      const mat = mm.material as THREE.MeshStandardMaterial;
      if (mat && "emissiveIntensity" in mat) mat.emissiveIntensity = 0.65 + 0.45 * this.kidsCrystalHits;
    }
    c.traverse((o) => { const mm = o as THREE.Mesh; if (mm.isMesh && mm.geometry?.type === "LatheGeometry") { const mat = mm.material as THREE.MeshStandardMaterial; mat.emissiveIntensity = 0.65 + 0.45 * this.kidsCrystalHits; } });
    if (this.kidsCrystalHits >= 5) {
      this.audio.cheer();
      this.spawnShockwave(c.getWorldPosition(new THREE.Vector3()).setY(c.position.y + 6), 36, 0xffa51f, true);
    }
  }

  private bindInputs(): void {

    if (typeof window !== "undefined") {
      this.onKeyDownBound = (ev: KeyboardEvent) => {
        if (this.playMode !== "conquest") return;
        if (ev.key === "1") this.buildOption("rangers");
        else if (ev.key === "2") this.buildOption("dome");
        else if (ev.key === "3") this.buildOption("rover");
        else if (ev.key === "4") this.buildOption("star");
      };
      window.addEventListener("keydown", this.onKeyDownBound);
    }
  }

  private syncHud(): void {
    const aimDistM = Math.hypot(this.aimX - this.playerX, this.aimZ - this.playerZ);
    this.hud.render(
      {
        playMode: this.playMode,
        shards: this.shards,
        glow: this.glow,
        kills: this.totalKills,
        streak: this.streak,
        lastShotDistM: this.lastShotDistM,
        aimDistM,
        nearestEnemyM: this.nearestEnemyDistance(),
        nestsLeft: this.sim.remainingEnemyBases(),
        nestsTotal: 3,
        heartOwner: this.heartOwner,
        controlledBases: this.controlledBases,
        starArmed: this.starArmed,
        victory: this.phase === "victory",
        totalShots: this.totalShots,
        wave: this.siege.wave,
        waveDone: Math.min(1, this.siege.scattered / waveSize(this.siege.wave)),
        bestWave: this.bestWave,
        queen: this.siege.boss ? Math.max(0, this.siege.boss.hp / this.siege.boss.maxHp) : null,
        playerX: this.playerX,
        playerZ: this.playerZ,
        aimX: this.aimX,
        aimZ: this.aimZ,
      },
      this.sim,
    );
  }

  getStateSnapshot() {
    return {
      playMode: this.playMode,
      phase: this.phase,
      shards: this.shards,
      glow: this.glow,
      totalKills: this.totalKills,
      totalShots: this.totalShots,
      streak: this.streak,
      lastShotDistM: this.lastShotDistM,
      aimX: this.aimX,
      aimZ: this.aimZ,
      aimDistM: Math.hypot(this.aimX - this.playerX, this.aimZ - this.playerZ),
      nearestEnemyM: this.nearestEnemyDistance(),
      manualAim: this.manualAim,
      nestsLeft: this.sim.remainingEnemyBases(),
      crabsAlive: this.sim.aliveEnemyCount(),
      rangersAlive: this.sim.aliveFriendlyCount("ranger"),
      domesAlive: this.sim.aliveFriendlyCount("dome"),
      alliedRoversAlive: this.sim.aliveFriendlyCount("rover"),
      starArmed: this.starArmed,
      heartOwner: this.heartOwner,
      controlledBases: [...this.controlledBases],
      playerX: this.playerX,
      playerZ: this.playerZ,
      targetPlayerX: this.targetPlayerX,
      targetPlayerZ: this.targetPlayerZ,
      dustCount: this.dust.filter((p) => p.visible).length,
      wave: this.siege.wave,
      scattered: this.siege.scattered,
      bunkers: this.siege.bunkers.filter((b) => b.alive).length,
      queen: this.siege.boss !== null,
      rangeOverlayVisible: this.world.isRangeOverlayVisible(),
    };
  }

  dispose(): void {
    this.kidsStage?.dispose();
    this.kidsStage = null;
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
    this.clearDust();
    this.clearShockwaves();
    this.fx.dispose();
    this.aaa.dispose();
  }
}

