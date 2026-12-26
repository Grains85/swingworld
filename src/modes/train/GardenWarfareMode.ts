import * as THREE from "three";
import { L, getLocale } from "../../i18n/index";
import type { GameAudio } from "../../core/audio";
import type { BallReadyEvent, ShotEvent } from "../../core/events";
import { clamp } from "../../core/events";
import { BALL_RADIUS, createBallState, stepBall, type BallState } from "../../physics/golfBall";
import { launchFromShot } from "../../physics/launch";
import { planToRest } from "../../physics/clickShot";
import { groundUnderPointer, type ClickSpot } from "../shared/clickPoint";
import { makeCanvasTexture } from "../../render/sky";
import { createAtmosphere, type AtmosphereHandle } from "../../core/atmosphere";
import { AaaFxSystem, CameraShake, createAaaSceneHandle } from "../shared/aaaVisuals";
import { buildFindBoard, type FindBoard } from "../shared/findBoard";
import { getBrushedMetalTextures, getMeadowGrassTextures, getRusticWoodTextures } from "../shared/proceduralTextures";
import { createContactShadow, createHorizonCylinder, loadArenaTexture } from "../arena/proArenaAssets";
import { buildOrganicDeciduousTree } from "../pony/ponyScenery";
import {
  BallTrail,
  createGolfTee,
  createReadyRing,
  createTeeMat,
  disposeObject3D,
} from "../shared/golfBallMesh";
import type { GameMode, ModeContext, ShotStatsView } from "../types";
import { GSPRO_FOLLOW_PRESETS, GsproFollowTracker } from "../../core/gsproFollow";
import { getParty } from "../../core/party";
import { buildBoss, buildHat, type BossModel } from "./garden/cast";
import { GardenHud } from "./garden/hud";
import {
  BOSS_NAMES, FINALE_LOOK, LAST_LEVEL, LOOKS, ZOMBIES_PER_LEVEL,
  freshProgress, levelPlan, loadProgress, saveProgress,
  type BossKind, type GardenLook, type GardenProgress, type LevelPlan,
} from "./garden/levels";
import { Fireworks, GardenSky } from "./garden/sky";

type Phase = "ready" | "shot" | "resolve" | "finale";
export type ZombieKind = "normal" | "hat" | "cone" | "bucket" | "boss";
type Gait = "walk" | "hop" | "dance";
export type PowerUpKind = "chili" | "ice" | "cherry";

type ZombieEntity = {
  kind: ZombieKind;
  group: THREE.Group;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  head: THREE.Object3D;
  hat: THREE.Object3D | null;
  iceBlock: THREE.Mesh;
  x: number;
  z: number;
  baseY: number;
  speed: number;
  wobblePhase: number;
  frozenTimer: number;
  knocked: boolean;
  flyTimer: number;
  vel: THREE.Vector3;
  angVel: THREE.Vector3;
  hatDetached: boolean;
  hatPos: THREE.Vector3;
  hatVel: THREE.Vector3;
  hatAngVel: THREE.Vector3;
  gait: Gait;
  /** Seconds left of climbing out of the lawn. */
  rise: number;
  boss: { kind: BossKind; model: BossModel; scale: number; hearts: number; full: number; hurt: number; hitBy: number } | null;
};

/** The restart ball of the finale, on its way up. */
type SkyShot = { time: number; side: number; burst: boolean };

type PowerUpEntity = {
  kind: PowerUpKind;
  group: THREE.Group;
  ring: THREE.Mesh;
  x: number;
  z: number;
  active: boolean;
  bobPhase: number;
};

type PlantDefender = {
  kind: "sunflower" | "peashooter";
  group: THREE.Group;
  head: THREE.Object3D;
  baseY: number;
  phase: number;
  cheerTimer: number;
};

type Particle = {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  angVel: THREE.Vector3;
  life: number;
  maxLife: number;
  gravity: number;
};

type BlastRing = {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
  maxScale: number;
};

/** The lawn is never emptied: when so few zombies are left on it, new ones climb out of the grass. */
const CROWD = { low: 5, full: 10 };
const CROWD_WITH_BOSS = { low: 2, full: 5 };
const RISE_SECONDS = 0.9;
/** The finale plays for this long before a ball starts the game again (so that nobody misses it). */
const FINALE_HOLD = 6;
const TEE_POS = new THREE.Vector3(0, 0.22, 0);
const FENCE_LIMIT_Z = -6.2;
const LAWN_HALF_W = 12.0;

export class GardenWarfareMode implements GameMode {
  readonly id = "garden-3d" as const;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(54, 16 / 9, 0.1, 360);

  private readonly audio: GameAudio;
  private readonly ctx: ModeContext;

  private readonly peaGroup = new THREE.Group();
  private readonly peaCore: THREE.Mesh;
  private readonly peaGlow: THREE.Mesh;
  private readonly tee = createGolfTee(0.18);
  private readonly teeMat = createTeeMat(0.56, 0x3ba832);
  private readonly readyRing = createReadyRing(0x9dff3b, 0.48);
  private readonly trail = new BallTrail(0x9dff3b, 110);

  private readonly zombies: ZombieEntity[] = [];
  private readonly powerUps: PowerUpEntity[] = [];
  private readonly plants: PlantDefender[] = [];
  private readonly clouds: THREE.Group[] = [];
  private readonly particles: Particle[] = [];
  private readonly blastRings: BlastRing[] = [];
  private readonly zombieContainer = new THREE.Group();
  private readonly powerUpContainer = new THREE.Group();
  private readonly fxContainer = new THREE.Group();
  private readonly aaa = createAaaSceneHandle(this.scene, "stadium-day");
  private atmosphere: AtmosphereHandle | null = null;
  private readonly fx = new AaaFxSystem(160);
  /** The plants the players have found for the garden patch, on a board by the fence. */
  private garden: FindBoard | null = null;
  private readonly camShake = new CameraShake();
  private sky!: GardenSky;
  private readonly hud = new GardenHud();
  private readonly fireworks = new Fireworks();
  /** One of each zombie and bomb is modelled; the ones on the lawn are copies that share its shapes and colours. */
  private readonly moulds = new Map<string, THREE.Group>();

  private readonly camPos = new THREE.Vector3(0, 3.6, 6.6);
  private readonly camLook = new THREE.Vector3(0, 1.5, -24);
  private readonly camTargetPos = new THREE.Vector3(0, 3.6, 6.6);
  private readonly camTargetLook = new THREE.Vector3(0, 1.5, -24);
  private readonly followTracker = new GsproFollowTracker(GSPRO_FOLLOW_PRESETS.midRange);
  private readonly teeCamPos = new THREE.Vector3(0, 3.6, 6.6);
  private readonly chaseCamTarget = new THREE.Vector3();
  private readonly teeLookTarget = new THREE.Vector3();
  private readonly chaseLookTarget = new THREE.Vector3();

  phase: Phase = "ready";
  shots = 0;
  progress: GardenProgress = freshProgress();
  plan: LevelPlan = levelPlan(1);
  /** Zombies sent flying in this level, and whether its boss has come out. */
  levelKnocked = 0;
  bossOut = false;
  private bossHit: BossKind | null = null;
  private spawned = 0;
  private hintTimer = 0;
  private finaleTime = 0;
  private nextRocket = 0;
  private curtain: BossKind[] = [];
  private skyShot: SkyShot | null = null;
  zombiesKnocked = 0;
  powerUpsTriggered = 0;
  bossesDefeated = 0;
  score = 0;
  lastShotKnocked = 0;
  lastPowerUp: PowerUpKind | null = null;

  private ballState: BallState | null = null;
  private shotTime = 0;
  private shotBounces = 0;
  private bonusHopDone = false;
  /** A shot played with the mouse: the spot the pea comes down on. */
  private landAt: ClickSpot | null = null;
  private shotPeakY = 0;
  private shotLaunchSpeedMs = 0;
  private shotLaunchAngleDeg = 0;
  private shotMeasured = false;
  private resolveTimer = 0;
  private clock = 0;
  private shieldFlashTimer = 0;
  private shieldLineMat: THREE.MeshBasicMaterial | null = null;

  constructor(audio: GameAudio, ctx: ModeContext) {
    this.audio = audio;
    this.ctx = ctx;

    this.peaCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.19, 18, 14),
      new THREE.MeshStandardMaterial({
        color: 0x7eff3b,
        emissive: 0x2d8a12,
        emissiveIntensity: 0.55,
        roughness: 0.25,
      }),
    );
    this.peaGlow = new THREE.Mesh(
      new THREE.SphereGeometry(0.3, 14, 12),
      new THREE.MeshBasicMaterial({
        color: 0xd8ff66,
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
      }),
    );
    this.peaGroup.add(this.peaCore, this.peaGlow);

    this.buildGardenWorld();
    this.buildFindBoard();
    this.buildDefendingPlants();
    this.scene.add(this.zombieContainer, this.powerUpContainer, this.fxContainer, this.fx.group, this.fireworks.points);
    this.fireworks.onLaunch = () => this.audio.spaceLaunch();
    this.fireworks.onBurst = (color, size) => {
      this.sky.glow(color, 0.28 * size);
      this.audio.barrelChainBoom(Math.floor(Math.random() * 4));
    };

    this.teeMat.position.set(0, 0.015, 0);
    this.tee.position.set(0, 0.01, 0);
    this.readyRing.position.set(0, 0.03, 0);
    this.peaGroup.position.copy(TEE_POS);
    this.scene.add(this.teeMat, this.tee, this.readyRing, this.peaGroup, this.trail.line);

    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  private buildGardenWorld(): void {
    this.scene.background = new THREE.Color(0x6ecbff);
    this.scene.fog = new THREE.Fog(0x9bdcff, 128, 325);
    this.atmosphere = createAtmosphere(this.scene, "sunny-countryside", { centerZ: -30, radius: 420 });

    // Warm golden afternoon sunlight with crisp 2048x2048 shadows
    const hemi = new THREE.HemisphereLight(0xdff5ff, 0x458e34, 1.15);
    this.scene.add(hemi);
    const sunLight = new THREE.DirectionalLight(0xfff1cc, 1.72);
    sunLight.position.set(28, 46, 20);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(2048, 2048);
    sunLight.shadow.camera.near = 6;
    sunLight.shadow.camera.far = 140;
    sunLight.shadow.camera.left = -28;
    sunLight.shadow.camera.right = 28;
    sunLight.shadow.camera.top = 18;
    sunLight.shadow.camera.bottom = -86;
    sunLight.shadow.bias = -0.0004;
    sunLight.shadow.normalBias = 0.03;
    this.scene.add(sunLight);

    // Photorealistic sunny Pixar / Garden-Warfare-2 suburban neighborhood panorama (zero seam!)
    const street = createHorizonCylinder({
      url: "/assets/arenas/garden-suburb-horizon.webp",
      radius: 175,
      height: 112,
      bottomY: -10,
      centerZ: -44,
      repeatX: 2,
      fallbackColor: 0x76c9ff,
      fog: false,
      rotationY: Math.PI * 0.5,
    });
    this.scene.add(street);

    const grassPbr = getMeadowGrassTextures();
    const woodPbr = getRusticWoodTextures();

    // Surrounding neighborhood lush lawn (16x anisotropy)
    const outerLawnTex = loadArenaTexture("/assets/arenas/garden-lawn-pro.webp", {
      repeatX: 26,
      repeatY: 26,
    });
    const outerGround = new THREE.Mesh(
      new THREE.PlaneGeometry(340, 340),
      new THREE.MeshStandardMaterial({
        color: outerLawnTex ? 0xc2dca8 : 0x4db840,
        ...(outerLawnTex ? { map: outerLawnTex } : {}),
        roughness: 0.92,
      }),
    );
    outerGround.rotation.x = -Math.PI / 2;
    outerGround.position.set(0, -0.05, -60);
    this.scene.add(outerGround);

    // Photorealistic manicured suburban lawn with iconic PvZ mowed checkered pattern
    const mainLawnTex = loadArenaTexture("/assets/arenas/garden-lawn-pro.webp", {
      repeatX: 4,
      repeatY: 11,
    });
    const lawnBump = grassPbr?.bumpMap ? grassPbr.bumpMap.clone() : undefined;
    const lawnRough = grassPbr?.roughnessMap ? grassPbr.roughnessMap.clone() : undefined;
    if (lawnBump) {
      lawnBump.repeat.set(6, 16);
      lawnBump.needsUpdate = true;
    }
    if (lawnRough) {
      lawnRough.repeat.set(6, 16);
      lawnRough.needsUpdate = true;
    }
    const lawn = new THREE.Mesh(
      new THREE.PlaneGeometry(29, 86),
      new THREE.MeshStandardMaterial({
        color: mainLawnTex ? 0xeefce2 : 0x56c746,
        ...(mainLawnTex ? { map: mainLawnTex } : {}),
        ...(lawnBump ? { bumpMap: lawnBump, bumpScale: 0.055 } : {}),
        ...(lawnRough ? { roughnessMap: lawnRough } : {}),
        roughness: 0.84,
      }),
    );
    lawn.rotation.x = -Math.PI / 2;
    lawn.position.set(0, 0.0, -39);
    lawn.receiveShadow = true;
    this.scene.add(lawn);

    // Subtle crisp alternating mowed-checker bands over the PBR grass
    const checkerOverlayTex = makeCanvasTexture(256, (ctx, size) => {
      const cells = 4;
      const step = size / cells;
      ctx.clearRect(0, 0, size, size);
      for (let y = 0; y < cells; y++) {
        for (let x = 0; x < cells; x++) {
          ctx.fillStyle = (x + y) % 2 === 0 ? "rgba(18, 65, 18, 0.16)" : "rgba(215, 255, 155, 0.11)";
          ctx.fillRect(x * step, y * step, step, step);
        }
      }
    });
    checkerOverlayTex.repeat.set(2, 6);
    const checkerPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(28.6, 85),
      new THREE.MeshBasicMaterial({
        map: checkerOverlayTex,
        transparent: true,
        depthWrite: false,
      }),
    );
    checkerPlane.rotation.x = -Math.PI / 2;
    checkerPlane.position.set(0, 0.005, -39);
    this.scene.add(checkerPlane);

    // Cozy stone patio under the tee
    const patioTex = makeCanvasTexture(256, (ctx, size) => {
      ctx.fillStyle = "#dfd0b2";
      ctx.fillRect(0, 0, size, size);
      ctx.strokeStyle = "#b39a74";
      ctx.lineWidth = 4;
      for (let y = 0; y < 4; y++) {
        for (let x = 0; x < 4; x++) {
          const offset = (y % 2) * 32;
          ctx.strokeRect(((x * 64 + offset) % size), y * 64, 64, 64);
        }
      }
    });
    patioTex.repeat.set(3, 2);
    const stoneTex = loadArenaTexture("/assets/arenas/rail-gravel-pro.webp", { repeatX: 5, repeatY: 3 });
    const patio = new THREE.Mesh(
      new THREE.PlaneGeometry(16.4, 10.2),
      new THREE.MeshStandardMaterial({
        color: stoneTex ? 0xe5d3b5 : 0xd9c6a3,
        map: stoneTex ?? patioTex,
        bumpMap: patioTex,
        bumpScale: 0.035,
        roughness: 0.82,
      }),
    );
    patio.rotation.x = -Math.PI / 2;
    patio.position.set(0, 0.01, 2.2);
    patio.receiveShadow = true;
    const patioCurb = new THREE.Mesh(
      new THREE.BoxGeometry(16.6, 0.12, 0.28),
      new THREE.MeshStandardMaterial({ color: 0xc2ae8e, roughness: 0.85 }),
    );
    patioCurb.position.set(0, 0.05, -2.9);
    patioCurb.receiveShadow = true;
    this.scene.add(patio, patioCurb);

    // Sunny garden shield line in front of plants
    this.shieldLineMat = new THREE.MeshBasicMaterial({
      color: 0xfff078,
      transparent: true,
      opacity: 0.42,
    });
    const shieldLine = new THREE.Mesh(new THREE.PlaneGeometry(27, 0.32), this.shieldLineMat);
    shieldLine.rotation.x = -Math.PI / 2;
    shieldLine.position.set(0, 0.025, FENCE_LIMIT_Z);
    this.scene.add(shieldLine);

    // White picket fences along both sides of the lawn
    const fenceMat = new THREE.MeshStandardMaterial({
      color: 0xfbfaf5,
      ...(woodPbr?.bumpMap ? { bumpMap: woodPbr.bumpMap, bumpScale: 0.03 } : {}),
      roughness: 0.62,
    });
    const picketGeo = new THREE.BoxGeometry(0.18, 1.55, 0.28);
    const tipGeo = new THREE.ConeGeometry(0.16, 0.32, 4);
    const railGeo = new THREE.BoxGeometry(0.12, 0.14, 78);

    for (const side of [-1, 1]) {
      const fx = side * 14.5;
      const topRail = new THREE.Mesh(railGeo, fenceMat);
      topRail.position.set(fx, 1.2, -35);
      const lowRail = new THREE.Mesh(railGeo, fenceMat);
      lowRail.position.set(fx, 0.45, -35);
      this.scene.add(topRail, lowRail);

      for (let z = 3; z >= -72; z -= 1.25) {
        const picket = new THREE.Mesh(picketGeo, fenceMat);
        picket.position.set(fx, 0.78, z);
        const tip = new THREE.Mesh(tipGeo, fenceMat);
        tip.position.set(fx, 1.71, z);
        tip.rotation.y = Math.PI / 4;
        this.scene.add(picket, tip);
      }
    }

    // Back garden wooden fence & colorful suburban street behind zombies
    const backFenceMat = new THREE.MeshStandardMaterial({
      color: woodPbr ? 0xd2b393 : 0x9b6639,
      ...(woodPbr ? { map: woodPbr.map, ...(woodPbr.bumpMap ? { bumpMap: woodPbr.bumpMap, bumpScale: 0.06 } : {}) } : {}),
      roughness: 0.82,
    });
    for (let x = -15; x <= 15; x += 2.2) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.8, 0.25), backFenceMat);
      post.position.set(x, 0.9, -74);
      this.scene.add(post);
    }

    // Colorful flower beds inside the picket fences
    const flowerColors = [0xff4fa3, 0xffe14d, 0xff7b38, 0x9d6bff, 0xff5252];
    const stemMat = new THREE.MeshStandardMaterial({ color: 0x2d8f34, roughness: 0.8 });
    const soilMat = new THREE.MeshStandardMaterial({ color: 0x6b4426, roughness: 0.95 });
    for (const side of [-1, 1]) {
      const bed = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.18, 66), soilMat);
      bed.position.set(side * 13.4, 0.08, -36);
      this.scene.add(bed);

      for (let i = 0; i < 24; i++) {
        const z = -6 - i * 2.6;
        const fx = side * (13.0 + (i % 2) * 0.6);
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.55, 6), stemMat);
        stem.position.set(fx, 0.42, z);
        const petalMat = new THREE.MeshStandardMaterial({
          color: flowerColors[(i + (side > 0 ? 2 : 0)) % flowerColors.length],
          roughness: 0.55,
        });
        const bloom = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), petalMat);
        bloom.scale.set(1.2, 0.65, 1.2);
        bloom.position.set(fx, 0.72, z);
        this.scene.add(stem, bloom);
      }
    }

    // Quirky Garden Gnomes guarding the lawn corners!
    this.addGardenGnome(-12.2, -7.2, 0.35);
    this.addGardenGnome(12.2, -7.2, -0.35);
    this.addGardenGnome(-12.4, -26, 0.4);
    this.addGardenGnome(12.4, -26, -0.4);

    // Photorealistic suburban houses are provided seamlessly by garden-suburb-horizon.webp!

    // Lush organic multi-canopy oak & apple trees framing the garden flanks
    const treeSpots: [number, number, "oak" | "apple", number][] = [
      [-18.5, -30, "oak", 1.15],
      [-21.5, -48, "apple", 1.2],
      [-20.0, -72, "oak", 1.3],
      [-34.0, -36, "oak", 1.35],
      [18.5, -32, "apple", 1.15],
      [21.5, -50, "oak", 1.25],
      [20.0, -74, "apple", 1.3],
      [34.0, -38, "oak", 1.35],
      [-15.5, -84, "oak", 1.25],
      [15.5, -86, "oak", 1.25],
    ];
    // (the leaves get materials of the garden's own: they turn with the season, and other games share the originals)
    const leaves = new Map<THREE.Material, THREE.MeshStandardMaterial>();
    treeSpots.forEach(([tx, tz, kind, sc], idx) => {
      const { group: tree, apples } = buildOrganicDeciduousTree(kind, 500 + idx);
      tree.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh || mesh.geometry.type === "CylinderGeometry" || apples.includes(mesh)) return;
        const shared = mesh.material as THREE.MeshStandardMaterial;
        if (!leaves.has(shared)) leaves.set(shared, shared.clone());
        mesh.material = leaves.get(shared)!;
      });
      tree.position.set(tx, 0, tz);
      tree.scale.setScalar(sc);
      tree.rotation.y = (idx * 1.37) % (Math.PI * 2);
      this.scene.add(tree);
    });

    this.sky = new GardenSky({ scene: this.scene, sun: sunLight, hemi, street, leaves: [...leaves.values()] }, LOOKS[0]);
  }

  private addGardenGnome(x: number, z: number, rotY: number): void {
    const gnome = new THREE.Group();
    const tunic = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.42, 0.72, 10),
      new THREE.MeshStandardMaterial({ color: 0x2a78e4, roughness: 0.7 }),
    );
    tunic.position.y = 0.36;
    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.26, 10, 10),
      new THREE.MeshStandardMaterial({ color: 0xffd5b0, roughness: 0.6 }),
    );
    head.position.y = 0.88;
    const beard = new THREE.Mesh(
      new THREE.ConeGeometry(0.22, 0.45, 8),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 }),
    );
    beard.rotation.x = Math.PI;
    beard.position.set(0, 0.66, 0.16);
    const hat = new THREE.Mesh(
      new THREE.ConeGeometry(0.28, 0.75, 10),
      new THREE.MeshStandardMaterial({ color: 0xe63535, roughness: 0.55 }),
    );
    hat.position.y = 1.4;
    gnome.add(tunic, head, beard, hat);
    gnome.position.set(x, 0, z);
    gnome.rotation.y = rotY;
    this.scene.add(gnome);
  }

  private buildFindBoard(): void {
    this.garden = buildFindBoard("garden", { width: 2.8 });
    if (!this.garden) return;
    this.garden.group.position.set(-8.9, 0, -6.4);
    this.garden.group.rotation.y = 0.45;
    this.scene.add(this.garden.group);
  }

  private buildDefendingPlants(): void {
    // 2 cheerful Sunflowers & 2 Peashooters flanking the tee!
    this.plants.push(this.createSunflower(-4.3, -3.7, 0));
    this.plants.push(this.createSunflower(4.3, -3.7, 1.8));
    this.plants.push(this.createPeashooter(-2.55, -4.5, 0.6));
    this.plants.push(this.createPeashooter(2.55, -4.5, 2.4));
    for (const p of this.plants) this.scene.add(p.group);
    for (const p of this.plants) {
      p.group.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) obj.castShadow = true;
      });
    }
  }

  private createSunflower(x: number, z: number, phase: number): PlantDefender {
    const group = new THREE.Group();
    group.add(createContactShadow(0.72, 0.45));

    const stemMat = new THREE.MeshPhysicalMaterial({
      color: 0x35ab30,
      roughness: 0.42,
      clearcoat: 0.45,
      clearcoatRoughness: 0.3,
    });
    const leafMat = new THREE.MeshPhysicalMaterial({
      color: 0x45c43a,
      roughness: 0.38,
      clearcoat: 0.5,
    });
    const potMat = new THREE.MeshStandardMaterial({ color: 0xc9622e, roughness: 0.78 });
    const soilMat = new THREE.MeshStandardMaterial({ color: 0x4a2f1a, roughness: 0.95 });

    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.38, 0.48, 14), potMat);
    pot.position.y = 0.24;
    const potRim = new THREE.Mesh(new THREE.TorusGeometry(0.53, 0.06, 8, 18), potMat);
    potRim.rotation.x = Math.PI / 2;
    potRim.position.y = 0.47;
    const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.49, 0.49, 0.06, 12), soilMat);
    soil.position.y = 0.46;

    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 1.24, 10), stemMat);
    stem.position.y = 0.98;

    for (const side of [-1, 1]) {
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), leafMat);
      leaf.scale.set(1.5, 0.24, 0.78);
      leaf.position.set(side * 0.4, 0.76, 0.04);
      leaf.rotation.z = side * 0.36;
      group.add(leaf);
    }

    const head = new THREE.Group();
    head.position.set(0, 1.68, 0);
    const face = new THREE.Mesh(
      new THREE.SphereGeometry(0.52, 16, 14),
      new THREE.MeshPhysicalMaterial({ color: 0x6b3a16, roughness: 0.58, clearcoat: 0.25 }),
    );
    face.scale.set(1, 1, 0.56);
    head.add(face);

    const outerPetalMat = new THREE.MeshPhysicalMaterial({
      color: 0xffd426,
      emissive: 0x804e00,
      emissiveIntensity: 0.22,
      roughness: 0.34,
      clearcoat: 0.5,
    });
    const innerPetalMat = new THREE.MeshPhysicalMaterial({
      color: 0xffe65c,
      emissive: 0x704800,
      emissiveIntensity: 0.18,
      roughness: 0.32,
      clearcoat: 0.55,
    });
    for (let i = 0; i < 14; i++) {
      const angle = (i / 14) * Math.PI * 2;
      const petal = new THREE.Mesh(new THREE.SphereGeometry(0.23, 10, 8), outerPetalMat);
      petal.scale.set(0.68, 1.55, 0.3);
      petal.position.set(Math.cos(angle) * 0.64, Math.sin(angle) * 0.64, -0.04);
      petal.rotation.z = angle - Math.PI / 2;
      head.add(petal);
    }
    for (let i = 0; i < 10; i++) {
      const angle = ((i + 0.5) / 10) * Math.PI * 2;
      const petal = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), innerPetalMat);
      petal.scale.set(0.65, 1.3, 0.28);
      petal.position.set(Math.cos(angle) * 0.52, Math.sin(angle) * 0.52, 0.04);
      petal.rotation.z = angle - Math.PI / 2;
      head.add(petal);
    }

    // Glossy expressive eyes & rosy cheeks
    const eyeMat = new THREE.MeshPhysicalMaterial({ color: 0x160f08, roughness: 0.12, clearcoat: 1.0 });
    const shineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const cheekMat = new THREE.MeshStandardMaterial({ color: 0xff8a75, roughness: 0.55 });
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), eyeMat);
      eye.position.set(s * 0.18, 0.1, 0.27);
      const shine = new THREE.Mesh(new THREE.SphereGeometry(0.032, 6, 6), shineMat);
      shine.position.set(s * 0.15, 0.13, 0.34);
      const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), cheekMat);
      cheek.scale.set(1.2, 0.7, 0.4);
      cheek.position.set(s * 0.26, -0.04, 0.26);
      head.add(eye, shine, cheek);
    }
    const sfSmile = new THREE.Mesh(
      new THREE.TorusGeometry(0.14, 0.024, 6, 14, Math.PI),
      new THREE.MeshBasicMaterial({ color: 0x261408 }),
    );
    sfSmile.rotation.z = Math.PI;
    sfSmile.position.set(0, -0.06, 0.28);
    head.add(sfSmile);

    group.add(pot, potRim, soil, stem, head);
    group.position.set(x, 0, z);
    group.rotation.y = x < 0 ? 0.35 : -0.35;
    return { kind: "sunflower", group, head, baseY: 0, phase, cheerTimer: 0 };
  }

  private createPeashooter(x: number, z: number, phase: number): PlantDefender {
    const group = new THREE.Group();
    group.add(createContactShadow(0.7, 0.45));

    const greenMat = new THREE.MeshPhysicalMaterial({
      color: 0x56db34,
      roughness: 0.34,
      clearcoat: 0.65,
      clearcoatRoughness: 0.22,
    });
    const darkGreenMat = new THREE.MeshPhysicalMaterial({
      color: 0x2d9622,
      roughness: 0.44,
      clearcoat: 0.4,
    });

    // Lush 6-leaf rosette base
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.36, 10, 8), darkGreenMat);
      leaf.scale.set(1.42, 0.24, 0.72);
      leaf.position.set(Math.cos(a) * 0.42, 0.16, Math.sin(a) * 0.42);
      leaf.rotation.y = -a;
      leaf.rotation.z = 0.16;
      group.add(leaf);
    }

    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 1.08, 10), darkGreenMat);
    stem.position.y = 0.66;

    const head = new THREE.Group();
    head.position.set(0, 1.38, 0);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.47, 16, 14), greenMat);
    // Sculpted flared pea-cannon snout pointing downrange (-Z)
    const snout = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.18, 0.68, 14), greenMat);
    snout.rotation.x = Math.PI / 2;
    snout.position.set(0, 0.02, -0.52);
    const snoutLip = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.06, 10, 18), greenMat);
    snoutLip.position.set(0, 0.02, -0.84);
    const mouthHole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.19, 0.19, 0.08, 12),
      new THREE.MeshBasicMaterial({ color: 0x0d2609 }),
    );
    mouthHole.rotation.x = Math.PI / 2;
    mouthHole.position.set(0, 0.02, -0.83);
    const backLeaf = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), darkGreenMat);
    backLeaf.scale.set(0.7, 0.35, 1.6);
    backLeaf.rotation.x = 0.65;
    backLeaf.position.set(0, 0.28, 0.46);

    const eyeMat = new THREE.MeshPhysicalMaterial({ color: 0x111111, roughness: 0.1, clearcoat: 1.0 });
    const shineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.088, 10, 8), eyeMat);
      eye.position.set(s * 0.26, 0.16, -0.27);
      const shine = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 6), shineMat);
      shine.position.set(s * 0.29, 0.19, -0.34);
      head.add(eye, shine);
    }
    head.add(skull, snout, snoutLip, mouthHole, backLeaf);
    group.add(stem, head);
    group.position.set(x, 0, z);
    return { kind: "peashooter", group, head, baseY: 0, phase, cheerTimer: 0 };
  }

  private zombieMould(kind: Exclude<ZombieKind, "boss">, variant: number, look: GardenLook): THREE.Group {
    // (a cone or a bucket is worn with the same clothes all year round)
    const key = kind === "cone" || kind === "bucket" ? [kind, variant].join() : [kind, variant, look.hat, look.weather].join();
    const made = this.moulds.get(key);
    if (made) return made;
    const group = new THREE.Group();
    const index = variant;

    // Grounded soft contact shadow
    group.add(createContactShadow(0.74, 0.52));

    const skinMat = new THREE.MeshStandardMaterial({
      color: 0x82d85c,
      roughness: 0.55,
    });
    const darkSkinMat = new THREE.MeshStandardMaterial({
      color: 0x67b548,
      roughness: 0.64,
    });
    const shirtColor = kind === "bucket" ? 0x355eb3 : kind === "cone" ? 0x7d4c2c : look.jackets[index % 2];
    const jacketMat = new THREE.MeshStandardMaterial({ color: shirtColor, roughness: 0.76 });
    const collarMat = new THREE.MeshStandardMaterial({ color: 0xeee8d8, roughness: 0.72 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: 0x2c426b, roughness: 0.84 });
    const shoeMat = new THREE.MeshStandardMaterial({ color: 0x261d1a, roughness: 0.72 });

    // Sculpted trouser legs & worn shoes
    for (const s of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.12, 0.78, 10), pantsMat);
      leg.position.set(s * 0.2, 0.42, 0);
      const shoe = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), shoeMat);
      shoe.scale.set(0.85, 0.58, 1.45);
      shoe.position.set(s * 0.2, 0.08, 0.07);
      group.add(leg, shoe);
    }

    // Sculpted suit jacket torso, dress shirt V-neck, lapels & crooked tie
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.39, 0.32, 0.94, 12), jacketMat);
    torso.scale.set(1.12, 1.0, 0.72);
    torso.position.set(0, 1.26, 0.02);
    torso.rotation.x = 0.08;

    const shirtV = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.38, 4), collarMat);
    shirtV.rotation.x = Math.PI;
    shirtV.position.set(0, 1.5, 0.24);

    const tie = new THREE.Mesh(
      new THREE.BoxGeometry(0.13, 0.54, 0.06),
      new THREE.MeshStandardMaterial({ color: 0xe03434, roughness: 0.46 }),
    );
    tie.position.set(0, 1.28, 0.28);
    tie.rotation.z = 0.09;

    for (const s of [-1, 1]) {
      const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), jacketMat);
      shoulder.position.set(s * 0.46, 1.58, 0.02);
      const lapel = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.36, 0.06), jacketMat);
      lapel.position.set(s * 0.14, 1.48, 0.26);
      lapel.rotation.z = -s * 0.25;
      group.add(shoulder, lapel);
    }
    group.add(torso, shirtV, tie);

    // Outstretched wobbling cylindrical sleeves & sculpted green hands
    const armGeo = new THREE.CylinderGeometry(0.11, 0.095, 0.82, 10).rotateX(Math.PI / 2);
    const leftArm = new THREE.Group();
    leftArm.position.set(-0.48, 1.56, 0.05);
    const leftArmMesh = new THREE.Mesh(armGeo, jacketMat);
    leftArmMesh.position.z = 0.4;
    const leftHand = new THREE.Mesh(new THREE.SphereGeometry(0.125, 10, 8), skinMat);
    leftHand.scale.set(0.95, 0.85, 1.25);
    leftHand.position.z = 0.82;
    leftArm.add(leftArmMesh, leftHand);

    const rightArm = new THREE.Group();
    rightArm.position.set(0.48, 1.56, 0.05);
    const rightArmMesh = new THREE.Mesh(armGeo, jacketMat);
    rightArmMesh.position.z = 0.4;
    const rightHand = new THREE.Mesh(new THREE.SphereGeometry(0.125, 10, 8), skinMat);
    rightHand.scale.set(0.95, 0.85, 1.25);
    rightHand.position.z = 0.82;
    rightArm.add(rightArmMesh, rightHand);
    group.add(leftArm, rightArm);

    // Rounded sculpted goofy Garden-Warfare head with underbite jaw, brow, ears & googly eyes!
    const head = new THREE.Group();
    head.position.set(0, 2.08, 0.06);
    const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.38, 14, 12), skinMat);
    cranium.scale.set(0.98, 1.06, 0.96);
    const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), darkSkinMat);
    jaw.scale.set(1.05, 0.65, 0.98);
    jaw.position.set(0, -0.24, 0.1);
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.1, 0.18), darkSkinMat);
    brow.position.set(0, 0.18, 0.28);
    brow.rotation.z = index % 2 === 0 ? 0.08 : -0.08;
    for (const s of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), darkSkinMat);
      ear.scale.set(0.55, 1.0, 0.8);
      ear.position.set(s * 0.37, 0.0, 0.0);
      head.add(ear);
    }
    head.add(cranium, jaw, brow);

    const whiteMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.18, clearcoat: 0.8 });
    const pupilMat = new THREE.MeshBasicMaterial({ color: 0x111111 });
    const leftEye = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), whiteMat);
    leftEye.position.set(-0.15, 0.06, 0.31);
    const rightEye = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), whiteMat);
    rightEye.position.set(0.16, 0.09, 0.31);
    const leftPupil = new THREE.Mesh(new THREE.SphereGeometry(0.052, 8, 8), pupilMat);
    leftPupil.position.set(-0.13, 0.05, 0.42);
    const rightPupil = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), pupilMat);
    rightPupil.position.set(0.18, 0.11, 0.39);
    const smile = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.11, 0.08), pupilMat);
    smile.position.set(0, -0.18, 0.33);
    const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.09, 0.09), whiteMat);
    tooth.position.set(-0.07, -0.15, 0.35);
    head.add(leftEye, rightEye, leftPupil, rightPupil, smile, tooth);

    // Hats! Sculpted Road Cone / Galvanized Metallic Bucket / Golden Boss Crown
    let hat: THREE.Object3D | null = null;
    if (kind === "cone") {
      const coneGroup = new THREE.Group();
      const coneMat = new THREE.MeshPhysicalMaterial({
        color: 0xff6214,
        roughness: 0.38,
        clearcoat: 0.55,
      });
      const stripeMat = new THREE.MeshStandardMaterial({
        color: 0xf6f8fa,
        emissive: 0x333840,
        emissiveIntensity: 0.25,
        roughness: 0.32,
      });
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.1, 0.72), coneMat);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.9, 16), coneMat);
      cone.position.y = 0.47;
      const stripe1 = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.2, 0.16, 16), stripeMat);
      stripe1.position.y = 0.36;
      const stripe2 = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 0.11, 16), stripeMat);
      stripe2.position.y = 0.6;
      coneGroup.add(base, cone, stripe1, stripe2);
      coneGroup.position.set(0.03, 0.34, 0);
      coneGroup.rotation.z = -0.14;
      head.add(coneGroup);
      hat = coneGroup;
    } else if (kind === "bucket") {
      const bucketGroup = new THREE.Group();
      const metalTex = getBrushedMetalTextures();
      const metalMat = new THREE.MeshPhysicalMaterial({
        color: 0xcce0f2,
        ...(metalTex ? { map: metalTex.map, bumpMap: metalTex.bumpMap, bumpScale: 0.035 } : {}),
        metalness: 0.92,
        roughness: 0.18,
        clearcoat: 0.65,
        clearcoatRoughness: 0.2,
      });
      const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 0.6, 18), metalMat);
      bucket.position.y = 0.28;
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.41, 0.042, 10, 20), metalMat);
      rim.rotation.x = Math.PI / 2;
      const topRib = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.025, 8, 18), metalMat);
      topRib.rotation.x = Math.PI / 2;
      topRib.position.y = 0.48;
      const handle = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.018, 6, 18, Math.PI), metalMat);
      handle.position.y = 0.18;
      handle.rotation.x = 0.55;
      bucketGroup.add(bucket, rim, topRib, handle);
      bucketGroup.position.set(-0.04, 0.3, 0);
      bucketGroup.rotation.z = 0.18;
      head.add(bucketGroup);
      hat = bucketGroup;
    } else if (kind === "hat") {
      hat = buildHat(look.hat);
      hat.position.set(0, 0.24, 0);
      head.add(hat);
    }

    group.add(head);

    // Translucent ice cube (visible only when frozen by Is-ärta)
    const iceBlock = new THREE.Mesh(
      new THREE.BoxGeometry(1.25, 2.55, 1.15),
      new THREE.MeshStandardMaterial({
        color: 0x8ef5ff,
        emissive: 0x1680b8,
        emissiveIntensity: 0.3,
        transparent: true,
        opacity: 0.62,
        metalness: 0.16,
        roughness: 0.08,
      }),
    );
    iceBlock.position.y = 1.3;
    iceBlock.visible = false;
    group.add(iceBlock);

    group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh && obj !== iceBlock) {
        obj.castShadow = true;
      }
    });
    leftArm.name = "leftArm";
    rightArm.name = "rightArm";
    head.name = "head";
    iceBlock.name = "ice";
    if (hat) hat.name = "hat";
    this.moulds.set(key, group);
    return group;
  }

  private createZombie(kind: Exclude<ZombieKind, "boss">, x: number, z: number, index: number, look = this.plan.look): ZombieEntity {
    const group = this.zombieMould(kind, index % 2, look).clone(true);
    // (a few hop and a few are small and quick, from the second level on: just for the look of it)
    const later = this.plan.level > 1;
    const small = later && index % 7 === 5;
    group.scale.setScalar(small ? 0.76 : 1);
    return this.enlist(kind, group, x, z, (0.72 + (index % 4) * 0.1) * (small ? 1.5 : 1) * this.plan.zombieSpeed, index, later && index % 5 === 3 ? "hop" : "walk", null);
  }

  private createBoss(kind: BossKind, x: number, z: number, scale: number, hearts: number): ZombieEntity {
    const model = buildBoss(kind);
    model.group.scale.setScalar(scale);
    return this.enlist("boss", model.group, x, z, 0.55, this.zombies.length, "walk", { kind, model, scale, hearts, full: hearts, hurt: 0, hitBy: -1 });
  }

  private enlist(kind: ZombieKind, group: THREE.Group, x: number, z: number, speed: number, index: number, gait: Gait, boss: ZombieEntity["boss"]): ZombieEntity {
    group.position.set(x, 0, z);
    this.zombieContainer.add(group);
    // (a boss has no such parts: it moves in its own way)
    const part = (name: string) => group.getObjectByName(name) ?? new THREE.Object3D();
    const entity: ZombieEntity = {
      kind,
      group,
      leftArm: part("leftArm"),
      rightArm: part("rightArm"),
      head: part("head"),
      hat: group.getObjectByName("hat") ?? null,
      iceBlock: part("ice") as THREE.Mesh,
      gait,
      rise: 0,
      boss,
      x,
      z,
      baseY: 0,
      speed,
      wobblePhase: index * 1.15,
      frozenTimer: 0,
      knocked: false,
      flyTimer: 0,
      vel: new THREE.Vector3(),
      angVel: new THREE.Vector3(),
      hatDetached: false,
      hatPos: new THREE.Vector3(),
      hatVel: new THREE.Vector3(),
      hatAngVel: new THREE.Vector3(),
    };
    this.zombies.push(entity);
    return entity;
  }

  /** Lets someone climb up out of the lawn instead of just standing there. */
  private climbOut(z: ZombieEntity, seconds = RISE_SECONDS): void {
    z.rise = seconds;
    z.group.position.y = -3;
    this.fx.burstTurfDivots(new THREE.Vector3(z.x, 0.1, z.z), z.boss ? 24 : 8);
  }

  private createPowerUp(kind: PowerUpKind, x: number, z: number, index: number): PowerUpEntity {
    const mould = this.moulds.get(kind) ?? this.powerUpMould(kind);
    const group = mould.clone(true);
    group.position.set(x, 0, z);
    this.powerUpContainer.add(group);
    return { kind, group, ring: group.children[0] as THREE.Mesh, x, z, active: true, bobPhase: index * 1.9 };
  }

  private powerUpMould(kind: PowerUpKind): THREE.Group {
    const group = new THREE.Group();
    const ringColor = kind === "chili" ? 0xff5226 : kind === "ice" ? 0x45f0ff : 0xff2e63;

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 1.35, 24),
      new THREE.MeshBasicMaterial({
        color: ringColor,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.78,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.04;
    group.add(ring);

    const icon = new THREE.Group();
    icon.position.y = 1.05;

    if (kind === "chili") {
      // Glowing fiery red chili pepper
      const chiliMat = new THREE.MeshStandardMaterial({
        color: 0xff2c1a,
        emissive: 0xcc2200,
        emissiveIntensity: 0.55,
        roughness: 0.3,
      });
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.78, 8, 12), chiliMat);
      body.rotation.z = 0.55;
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.5, 10), chiliMat);
      tip.position.set(0.45, -0.45, 0);
      tip.rotation.z = -2.25;
      const stem = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.08, 0.35, 6),
        new THREE.MeshStandardMaterial({ color: 0x3bd43b, roughness: 0.5 }),
      );
      stem.position.set(-0.36, 0.56, 0);
      stem.rotation.z = 0.45;
      icon.add(body, tip, stem);
    } else if (kind === "ice") {
      // Glowing cyan frost pea orb with crystal spikes
      const iceMat = new THREE.MeshStandardMaterial({
        color: 0x5ef2ff,
        emissive: 0x0ea5e9,
        emissiveIntensity: 0.6,
        roughness: 0.15,
      });
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.55, 16, 14), iceMat);
      icon.add(orb);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), iceMat);
        crystal.position.set(Math.cos(a) * 0.62, Math.sin(a * 2) * 0.18, Math.sin(a) * 0.62);
        icon.add(crystal);
      }
    } else {
      // Twin plump red Cherry Bomb
      const cherryMat = new THREE.MeshStandardMaterial({
        color: 0xe61c4b,
        emissive: 0x8f0d2b,
        emissiveIntensity: 0.45,
        roughness: 0.28,
      });
      const leftCherry = new THREE.Mesh(new THREE.SphereGeometry(0.44, 14, 12), cherryMat);
      leftCherry.position.set(-0.38, -0.1, 0);
      const rightCherry = new THREE.Mesh(new THREE.SphereGeometry(0.44, 14, 12), cherryMat);
      rightCherry.position.set(0.38, -0.05, 0.1);
      const stemMat = new THREE.MeshStandardMaterial({ color: 0x3ec936, roughness: 0.6 });
      const stemL = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.85, 6), stemMat);
      stemL.position.set(-0.18, 0.48, 0);
      stemL.rotation.z = -0.35;
      const stemR = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.85, 6), stemMat);
      stemR.position.set(0.18, 0.48, 0.05);
      stemR.rotation.z = 0.35;
      icon.add(leftCherry, rightCherry, stemL, stemR);
    }

    group.add(icon);
    this.moulds.set(kind, group);
    return group;
  }

  /** Takes a zombie off the lawn. (Only a boss is modelled for itself; the others' shapes belong to the mould.) */
  private discharge(z: ZombieEntity): void {
    if (z.hat && z.hatDetached) this.fxContainer.remove(z.hat);
    this.zombieContainer.remove(z.group);
    if (z.boss) disposeObject3D(z.group);
  }

  private clearLawn(): void {
    for (const z of this.zombies) this.discharge(z);
    this.zombies.length = 0;
    for (const p of this.powerUps) this.powerUpContainer.remove(p.group);
    this.powerUps.length = 0;
  }

  private alive(boss: boolean): ZombieEntity[] {
    return this.zombies.filter((z) => !z.knocked && (z.boss !== null) === boss);
  }

  private nextKind(i: number): Exclude<ZombieKind, "boss"> {
    if (i % 3 === 1) return "cone";
    if (i % 3 === 2) return "bucket";
    return i % 2 === 0 ? "hat" : "normal";
  }

  /** The first zombies of an evening stand on the lawn when the game opens. */
  private firstCrowd(): void {
    this.clearLawn();
    for (let i = 0; i < 9; i++) {
      const x = clamp(-8.2 + (i % 4) * 5.4 + Math.sin(3.1 + i * 2.3) * 1.3, -10.5, 10.5);
      this.createZombie(this.nextKind(i), x, -19 - Math.floor(i / 4) * 10.5 - (i % 2) * 3.2, i);
    }
    this.spawned = 9;
    this.layBombs();
  }

  /** Keeps the lawn full: new zombies climb out of the grass, and the bombs that have gone off are laid again. */
  private fillLawn(): void {
    const crowd = this.bossOut ? CROWD_WITH_BOSS : CROWD;
    const there = this.alive(false).length;
    if (there > crowd.low) return;
    for (let n = there; n < crowd.full; n++) {
      let x = 0;
      let z = 0;
      for (let tries = 0; tries < 12; tries++) {
        x = (Math.random() - 0.5) * 20;
        z = -20 - Math.random() * 28;
        if (this.zombies.every((o) => o.knocked || Math.hypot(o.x - x, o.z - z) > (o.boss ? 5 : 3.2))) break;
      }
      const i = this.spawned++;
      this.climbOut(this.createZombie(this.nextKind(i), x, z, i), RISE_SECONDS + (n - there) * 0.12);
    }
    this.layBombs();
  }

  private layBombs(): void {
    const layout: Array<[PowerUpKind, number, number]> = [
      ["chili", -6.2, -26],
      ["ice", 0.0, -23],
      ["cherry", 6.2, -28],
    ];
    layout.forEach(([kind, px, pz], i) => {
      const old = this.powerUps.findIndex((p) => p.kind === kind);
      if (old >= 0) {
        if (this.powerUps[old].active) return;
        this.powerUpContainer.remove(this.powerUps[old].group);
        this.powerUps.splice(old, 1);
      }
      const shift = (((this.spawned + i) % 3) - 1) * 1.2;
      this.powerUps.push(this.createPowerUp(kind, clamp(px + shift, -9.5, 9.5), pz - (this.spawned % 2) * 2.5, i));
    });
  }

  // ---- the levels: they carry on into each other while the ball is being played

  private showLevel(): void {
    const bosses = this.alive(true).map((z) => ({ kind: z.boss!.kind, hearts: z.boss!.hearts, full: z.boss!.full }));
    this.hud.level(this.plan.level, this.levelKnocked / ZOMBIES_PER_LEVEL, bosses);
  }

  private bossEnters(): void {
    this.bossOut = true;
    const { bosses, hearts, bossScale } = this.plan;
    bosses.forEach((kind, i) => {
      const boss = this.createBoss(kind, bosses.length > 1 ? (i - 1) * 7 : 0, -30 - (i % 2) * 5, bossScale, hearts);
      this.climbOut(boss, 1.5 + i * 0.4);
    });
    this.audio.trexRoar();
    this.camShake.kick(0.5);
    this.hud.call(bosses.length > 1 ? L("Bossvåg!", "Boss wave!") : L(BOSS_NAMES[bosses[0]].sv, BOSS_NAMES[bosses[0]].en) + "!", "", "boss");
  }

  private levelDone(): void {
    if (this.plan.level >= LAST_LEVEL) {
      this.startFinale();
      return;
    }
    this.enterLevel(this.plan.level + 1);
    saveProgress(this.progress);
    this.audio.podiumFanfare();
    this.audio.cheer();
    this.cheerPlants(2.4);
    for (let i = 0; i < 5; i++) this.fireworks.rocket((i - 2) * 9, -62 - (i % 2) * 10, 17 + (i % 2) * 6);
    this.hud.call(L("Nivå ", "Level ") + this.plan.level, L(this.plan.look.sv, this.plan.look.en));
  }

  private enterLevel(level: number, now = false): void {
    this.plan = levelPlan(level);
    this.progress.level = this.plan.level;
    this.levelKnocked = 0;
    this.bossOut = false;
    this.wear(this.plan.look, now);
  }

  private wear(look: GardenLook, now = false): void {
    this.sky.setLook(look, now);
    this.fireworks.setNight(look.veil > 0.85);
  }

  /** After a shot: whatever has come due happens while the next ball is already on the tee. */
  private carryOn(): void {
    if (this.bossOut) {
      if (this.alive(true).length === 0) this.levelDone();
    } else if (this.levelKnocked >= ZOMBIES_PER_LEVEL) this.bossEnters();
    if (this.phase === "finale") return;
    this.fillLawn();
    this.showLevel();
    this.phase = "ready";
    this.resetBallAtTee();
  }

  // ---- all 99 levels done: fireworks, the whole cast on the lawn, credits, and a ball that starts it all again

  private startFinale(): void {
    this.phase = "finale";
    this.finaleTime = 0;
    this.nextRocket = 0.4;
    this.skyShot = null;
    this.ctx.showStats(null);
    this.ctx.setHint("");
    this.wear(FINALE_LOOK);
    this.clearLawn();
    this.peaGroup.visible = false;
    this.readyRing.visible = false;
    this.trail.clear();
    // every kind of zombie comes out to dance, and behind them the ten bosses take their bow
    for (let i = 0; i < 12; i++) {
      const look = LOOKS[i % LOOKS.length];
      const row = i % 2;
      const z = this.createZombie(i === 10 ? "cone" : i === 11 ? "bucket" : "hat", -11 + i * 2, -14.5 - row * 3, i, look);
      z.gait = "dance";
      this.climbOut(z, 0.8 + i * 0.14);
    }
    this.curtain = LOOKS.map((_, i) => levelPlan(i + 1).bosses[0]);
    this.camTargetPos.set(0, 4.4, 8.2);
    this.camTargetLook.set(0, 9.2, -34);
    this.audio.podiumFanfare();
    this.audio.cheer();
    this.hud.call(L("Du klarade allt!", "You did it all!"), LAST_LEVEL + L(" nivåer", " levels"), "grand");
    const sv = getLocale() === "sv";
    this.hud.credits(this.progress, getParty(sv).players.map((p) => p.name));
  }

  private updateFinale(step: number): void {
    const before = this.finaleTime;
    this.finaleTime += step;
    const passed = (at: number) => before < at && this.finaleTime >= at;
    this.cheerPlants(0.6);

    // the bosses, one at a time (each is modelled as it comes, so that no frame has to make them all)
    if (this.curtain.length && this.finaleTime > 2.2 + (LOOKS.length - this.curtain.length) * 0.3) {
      const i = LOOKS.length - this.curtain.length;
      const boss = this.createBoss(this.curtain.shift()!, -12.6 + i * 2.8, -26 - (i % 2) * 2.6, 0.62, 1);
      boss.gait = "dance";
      this.climbOut(boss, 1.1);
    }

    this.nextRocket -= step;
    if (this.nextRocket <= 0 && !this.skyShot?.burst) {
      const wild = this.finaleTime < 14 || this.finaleTime % 20 > 15;
      this.nextRocket = wild ? 0.22 + Math.random() * 0.2 : 0.5 + Math.random() * 0.5;
      const side = Math.random() * 2 - 1;
      this.fireworks.rocket(side * 46, -62 - Math.random() * 34, 22 + Math.random() * 20, undefined, undefined, 1 + Math.random() * 0.4);
    }
    if (passed(1.4) || Math.floor(before / 21) !== Math.floor(this.finaleTime / 21)) this.fireworks.rocket(Math.floor(this.finaleTime / 21) % 2 ? 30 : -30, -72, 30, "99", 0xffd23f, 1.1);
    if (Math.floor(before / 9) !== Math.floor(this.finaleTime / 9)) {
      this.audio.cheer();
      this.audio.podiumFanfare();
      this.fx.burstConfetti(new THREE.Vector3(0, 5, -8), 60);
    }
    if (passed(FINALE_HOLD)) {
      this.peaGroup.visible = true;
      this.peaGroup.position.copy(TEE_POS);
      this.readyRing.visible = true;
      this.hud.again(true);
    }

    const s = this.skyShot;
    if (!s) return;
    s.time += step;
    if (!s.burst) {
      // the restart ball goes up like a rocket and bursts over the street
      const k = Math.min(1, s.time / 1.5);
      const p = this.peaGroup.position;
      p.set(s.side * 16 * k, TEE_POS.y + Math.sin((k * Math.PI) / 2) * 30, -66 * k);
      this.fireworks.trail(p.x, p.y, p.z, 0x9dff3b, 1.1);
      this.fireworks.trail(p.x, p.y, p.z, 0xffffff, 0.7);
      if (k < 1) return;
      s.burst = true;
      s.time = 0;
      this.peaGroup.visible = false;
      this.audio.explode();
      this.audio.cheer();
      this.camShake.kick(0.8);
      this.fireworks.burst(p.x, p.y, p.z, "ball", 0x9dff3b, 1.9);
      this.fireworks.burst(p.x, p.y, p.z, "ring", 0xffd23f, 1.8);
      for (const [dx, dy, c] of [[-22, 5, 0xff3b5c], [22, 5, 0x38c8ff], [-12, -9, 0xffd23f], [12, -9, 0xb46bff]]) this.fireworks.burst(p.x + dx, p.y + dy, p.z - 8, "ball", c, 1.2);
      this.hud.again(false);
    } else if (s.time > 1.6) this.beginAgain();
  }

  /** From the last firework straight into level 1. */
  private beginAgain(): void {
    this.skyShot = null;
    this.hud.endFinale();
    this.progress = freshProgress();
    saveProgress(this.progress);
    this.enterLevel(1);
    this.clearLawn();
    this.fillLawn();
    this.showLevel();
    this.phase = "ready";
    this.resetBallAtTee();
    this.hud.call(L("Nivå ", "Level ") + 1, L(this.plan.look.sv, this.plan.look.en));
  }

  private spawnBurst(pos: THREE.Vector3, colors: number[], count: number, speed = 8.5): void {
    const geo = new THREE.BoxGeometry(0.28, 0.28, 0.28);
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: colors[i % colors.length] });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(pos);
      const theta = (i / count) * Math.PI * 2 + Math.random() * 0.6;
      const spd = speed * (0.45 + Math.random() * 0.85);
      const vel = new THREE.Vector3(
        Math.cos(theta) * spd,
        3.5 + Math.random() * (speed * 0.9),
        Math.sin(theta) * spd,
      );
      const angVel = new THREE.Vector3(
        (Math.random() - 0.5) * 12,
        (Math.random() - 0.5) * 12,
        (Math.random() - 0.5) * 12,
      );
      this.fxContainer.add(mesh);
      this.particles.push({ mesh, vel, angVel, life: 0, maxLife: 0.75 + Math.random() * 0.55, gravity: 15 });
    }
  }

  private spawnBlastRing(pos: THREE.Vector3, color: number, maxScale: number): void {
    const mat = new THREE.MeshBasicMaterial({
      color,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.85, 28), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(pos.x, 0.08, pos.z);
    this.fxContainer.add(mesh);
    this.blastRings.push({ mesh, mat, life: 0, maxLife: 0.52, maxScale });
  }

  private cheerPlants(duration = 1.2): void {
    for (const p of this.plants) {
      p.cheerTimer = Math.max(p.cheerTimer, duration);
    }
  }

  private launchZombie(z: ZombieEntity, blastCenter: THREE.Vector3, strength = 1.0): void {
    if (z.knocked) return;
    if (z.boss) {
      // one swing takes one heart, however many bombs it sets off
      if (z.boss.hitBy === this.shots) return;
      z.boss.hitBy = this.shots;
      z.boss.hearts -= 1;
      this.bossHit = z.boss.kind;
      this.showLevel();
      if (z.boss.hearts > 0) {
        z.boss.hurt = 1;
        z.z = Math.max(z.z - 5, -44);
        this.audio.coreHit();
        this.camShake.kick(0.5);
        const at = new THREE.Vector3(z.x, z.boss.model.height * 0.6 * z.boss.scale, z.z + 5);
        this.spawnBurst(at, [0xffd740, 0xff5470, 0xffffff], 18, 9);
        this.fx.burstSparks(at, 0xffe066, 26);
        return;
      }
    }
    z.knocked = true;
    z.flyTimer = 0;
    z.frozenTimer = 0;
    z.iceBlock.visible = false;

    const dx = z.x - blastCenter.x;
    const dz = z.z - blastCenter.z;
    const dist = Math.hypot(dx, dz) || 1;
    const nx = dx / dist;
    const nz = dz / dist;

    const impulse = (7.5 + Math.random() * 4.5) * strength;
    z.vel.set(nx * impulse + (Math.random() - 0.5) * 3, 9.5 + Math.random() * 5.0 * strength, nz * impulse - 3.5);
    z.angVel.set((Math.random() - 0.5) * 11, (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 11);

    // Detach cone / bucket / crown so it spins wildly through the air!
    if (z.hat && !z.hatDetached) {
      const worldPos = new THREE.Vector3();
      z.hat.getWorldPosition(worldPos);
      z.head.remove(z.hat);
      z.hat.position.copy(worldPos);
      this.fxContainer.add(z.hat);
      z.hatDetached = true;
      z.hatPos.copy(worldPos);
      z.hatVel.set((Math.random() - 0.5) * 7, 11 + Math.random() * 4, -4 + (Math.random() - 0.5) * 5);
      z.hatAngVel.set(9 + Math.random() * 6, 7, 8 + Math.random() * 5);
    }

    this.zombiesKnocked += 1;
    this.lastShotKnocked += 1;
    this.progress.zombies += 1;
    if (z.boss) {
      this.bossesDefeated += 1;
      this.progress.bosses += 1;
      this.score += 500;
      this.audio.tnt();
      this.audio.collapse();
      const at = new THREE.Vector3(z.x, 2.4, z.z);
      this.spawnBurst(at, [0xffd740, 0x9b5de5, 0x7eff3b, 0xff6ad5], 46, 14);
      this.spawnBlastRing(at, 0xffd740, 18);
      this.fx.spawnShockwave(new THREE.Vector3(z.x, 0.3, z.z), 0xffd740, 14);
      this.fx.burstConfetti(at, 60);
      this.camShake.kick(0.9);
      z.vel.multiplyScalar(1.15);
      z.vel.y = 17;
    } else {
      if (!this.bossOut) this.levelKnocked += 1;
      this.score += z.kind === "bucket" ? 150 : z.kind === "cone" ? 120 : 100;
      this.spawnBurst(new THREE.Vector3(z.x, 1.4, z.z), [0x86e060, 0xffe45e, 0xff6b1a, 0x5ef2ff], 10, 7.5);
    }
  }

  private triggerPowerUp(p: PowerUpEntity): void {
    if (!p.active) return;
    p.active = false;
    p.group.visible = false;
    this.powerUpsTriggered += 1;
    this.lastPowerUp = p.kind;
    const center = new THREE.Vector3(p.x, 0.8, p.z);

    if (p.kind === "chili") {
      this.audio.tnt();
      this.spawnBlastRing(center, 0xff4d1a, 14);
      this.spawnBurst(center, [0xff2a00, 0xff8800, 0xffe45e], 34, 12.5);
      this.fx.spawnShockwave(center, 0xff4d1a, 11.0);
      this.fx.burstSparks(center, 0xff6a00, 30);
      this.camShake.kick(0.65);
      for (const z of this.zombies) {
        if (!z.knocked && Math.abs(z.x - p.x) <= 5.8 && Math.abs(z.z - p.z) <= 18) {
          this.launchZombie(z, center, 1.35);
        }
      }
    } else if (p.kind === "ice") {
      this.audio.robotImpact("ice");
      this.spawnBlastRing(center, 0x45f0ff, 15);
      this.spawnBurst(center, [0x45f0ff, 0xb8f8ff, 0xffffff], 30, 10.5);
      this.fx.spawnShockwave(center, 0x45f0ff, 12.0);
      this.fx.burstIceSpray(center, 0, -1, 32);
      this.camShake.kick(0.45);
      for (const z of this.zombies) {
        if (z.knocked) continue;
        const d = Math.hypot(z.x - p.x, z.z - p.z);
        if (d <= 7.5) {
          this.launchZombie(z, center, 1.1);
        } else if (d <= 16.0 && !z.boss) {
          z.frozenTimer = 6.5;
          z.iceBlock.visible = true;
        }
      }
    } else {
      // Cherry Bomb — huge radial boom!
      this.audio.explode();
      this.spawnBlastRing(center, 0xff2e63, 16);
      this.spawnBurst(center, [0xff2e63, 0xffe45e, 0xff8a2b, 0xffffff], 38, 13.0);
      this.fx.spawnShockwave(center, 0xff2e63, 13.0);
      this.fx.burstSparks(center, 0xff3d6b, 32);
      this.fx.burstConfetti(center, 22);
      this.camShake.kick(0.75);
      for (const z of this.zombies) {
        if (!z.knocked && Math.hypot(z.x - p.x, z.z - p.z) <= 14.0) {
          this.launchZombie(z, center, 1.4);
        }
      }
    }
  }

  private detonatePea(pos: THREE.Vector3): void {
    this.audio.explode();
    this.spawnBlastRing(pos, 0x9dff3b, 8.5);
    this.spawnBurst(pos, [0x9dff3b, 0xffe45e, 0xffffff, 0x46e042], 24, 9.5);
    this.fx.spawnShockwave(new THREE.Vector3(pos.x, 0.25, pos.z), 0x9dff3b, 6.2);
    this.fx.burstTurfDivots(new THREE.Vector3(pos.x, 0.1, pos.z), 16);
    this.fx.burstSparks(pos, 0xc8ff54, 18);
    this.camShake.kick(0.32);
    this.cheerPlants(1.4);

    // Trigger any nearby power-ups first for awesome chain reactions!
    for (const p of this.powerUps) {
      if (p.active && Math.hypot(p.x - pos.x, p.z - pos.z) <= 5.2) {
        this.triggerPowerUp(p);
      }
    }

    // Generous splash knockdown around the pea impact
    const splashRadius = 7.0;
    for (const z of this.zombies) {
      if (!z.knocked && Math.hypot(z.x - pos.x, z.z - pos.z) <= splashRadius + (z.boss ? z.boss.model.radius * z.boss.scale : 0)) {
        this.launchZombie(z, pos, 1.1);
      }
    }

    // Super-forgiving kid helper: if zero zombies were caught in splash, knock down the nearest zombie within 11 m!
    // (A boss is hit from anywhere on the lawn: no swing is ever for nothing.)
    if (this.lastShotKnocked === 0 && this.bossHit === null) {
      let nearest: ZombieEntity | null = null;
      let bestD = 11.5;
      for (const z of this.zombies) {
        if (z.knocked) continue;
        const d = z.boss ? Math.min(11.4, Math.hypot(z.x - pos.x, z.z - pos.z)) : Math.hypot(z.x - pos.x, z.z - pos.z);
        if (d < bestD) {
          bestD = d;
          nearest = z;
        }
      }
      if (nearest) {
        this.launchZombie(nearest, pos, 1.0);
      }
    }

    if (this.lastShotKnocked >= 3) {
      this.audio.cheer();
    } else if (this.lastShotKnocked > 0) {
      this.audio.zombieDance();
    }

    // Joyful kid-friendly combo callout
    let banner = "";
    if (this.bossHit) {
      const name = L(BOSS_NAMES[this.bossHit].sv, BOSS_NAMES[this.bossHit].en);
      const down = !this.alive(true).some((z) => z.boss!.kind === this.bossHit);
      banner = down ? name + L(" flög! 💥", " went flying! 💥") : L("Träff på ", "You hit ") + name + "! 💥";
    } else if (this.lastPowerUp === "chili") {
      banner = L("CHILIBOMB! 🔥 ", "CHILI BOMB! 🔥 ") + this.lastShotKnocked + L(" zombies flög i luften!", " zombies launched sky-high!");
    } else if (this.lastPowerUp === "ice") {
      banner = L("IS-ÄRTA! ❄️ ", "ICE PEA! ❄️ ") + this.lastShotKnocked + L(" nedslagna & resten frusna!", " knocked out & the rest frozen!");
    } else if (this.lastPowerUp === "cherry") {
      banner = L("KÖRSBÄRSBOMB! 🍒 ", "CHERRY BOMB! 🍒 ") + this.lastShotKnocked + L(" zombies flög!", " zombies sent flying!");
    } else if (this.lastShotKnocked >= 4) {
      banner = L("SUPER-ÄRTA! ", "SUPER PEA! ") + this.lastShotKnocked + L(" zombies flög! 🌟", " zombies sent flying! 🌟");
    } else if (this.lastShotKnocked > 0) {
      banner = L("TRÄFF! ", "HIT! ") + this.lastShotKnocked + (this.lastShotKnocked === 1 ? L(" zombie flög!", " zombie flew!") : L(" zombies flög!", " zombies flew!"));
    } else {
      banner = L("Snyggt försök! Sikta mot zombierna eller bomberna!", "Nice try! Aim at the zombies or the bombs!");
    }
    this.ctx.setHint(banner);
    this.hintTimer = 3;
    this.showLevel();

    const distM = Math.round(Math.max(4, Math.hypot(pos.x, pos.z)) * 10) / 10;
    const stats: ShotStatsView = {
      shotLabel: L("Nivå ", "Level ") + this.plan.level + L(" · Slag ", " · Shot ") + this.shots,
      measured: this.shotMeasured,
      distanceM: distM,
      ballSpeedMs: this.shotLaunchSpeedMs,
      launchAngleDeg: this.shotLaunchAngleDeg,
      scoreLabel: "Zombies",
      scoreValue: String(this.zombiesKnocked),
    };
    this.ctx.showStats(stats);

    // (the tally counts zombies in the air; a boss that is still standing was a hit all the same)
    if (this.bossHit && this.lastShotKnocked === 0) this.ctx.reward?.({ hit: true });

    this.peaGroup.visible = false;
    this.ballState = null;
    this.phase = "resolve";
    this.resolveTimer = 1.35;

    // Focus camera nicely on the splash & flying zombies
    this.camTargetPos.set(clamp(pos.x * 0.45, -6, 6), 5.0, clamp(pos.z + 13.5, -24, 5.5));
    this.camTargetLook.set(clamp(pos.x * 0.75, -9, 9), 1.6, clamp(pos.z - 5, -56, -12));
  }

  private resetBallAtTee(): void {
    this.peaGroup.visible = true;
    this.peaGroup.position.copy(TEE_POS);
    this.readyRing.visible = true;
    this.trail.clear();
    this.camTargetPos.set(0, 3.6, 6.6);
    this.camTargetLook.set(0, 1.5, -24);
  }

  start(): void {
    this.begin(loadProgress());
  }

  /** "Börja om" is from the very beginning: level 1. */
  restart(): void {
    const fresh = freshProgress();
    saveProgress(fresh);
    this.begin(fresh);
  }

  private begin(progress: GardenProgress): void {
    this.progress = progress;
    this.shots = 0;
    this.zombiesKnocked = 0;
    this.powerUpsTriggered = 0;
    this.bossesDefeated = 0;
    this.score = 0;
    this.lastShotKnocked = 0;
    this.lastPowerUp = null;
    this.bossHit = null;
    this.skyShot = null;
    this.phase = "ready";
    this.fireworks.clear();
    this.hud.endFinale();

    this.ctx.setChoice(null);
    this.ctx.showResults(false);
    this.ctx.showStats(null);
    this.ctx.setHint("");

    this.enterLevel(progress.level, true);
    this.firstCrowd();
    this.showLevel();
    this.resetBallAtTee();
    this.camPos.copy(this.camTargetPos);
    this.camLook.copy(this.camTargetLook);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  onBallReady(_event: BallReadyEvent): void {
    if (this.phase === "ready") {
      this.readyRing.visible = true;
    }
  }

  onImpact(): void {
    if (this.phase === "ready") {
      this.cheerPlants(0.7);
    }
  }

  /** Shift + click: the ball is played to the spot under the mouse. */
  clickTarget(event: PointerEvent): ClickSpot | null {
    if (this.phase !== "ready") return null;
    const spot = groundUnderPointer(event, this.camera, TEE_POS, {
      ground: BALL_RADIUS,
      reach: 57,
      solids: [...this.zombies.filter((z) => !z.knocked), ...this.powerUps.filter((p) => p.active)].map((x) => x.group),
    });
    spot.x = clamp(spot.x, -LAWN_HALF_W + 0.1, LAWN_HALF_W - 0.1);
    return spot;
  }

  onShot(event: ShotEvent): void {
    if (this.phase === "finale" && this.finaleOpen()) {
      this.skyShot = { time: 0, side: clamp(launchFromShot(event).direction * 1.6, -1, 1), burst: false };
      this.readyRing.visible = false;
      this.audio.hit(1);
      this.audio.whoosh(1);
      this.audio.spaceLaunch();
      return;
    }
    if (this.phase !== "ready") return;

    const launch = launchFromShot(event);
    this.shots += 1;
    this.progress.shots += 1;
    this.bossHit = null;
    this.lastShotKnocked = 0;
    this.lastPowerUp = null;
    this.shotMeasured = Boolean(event.ballSpeedMs && event.ballSpeedMs > 0);
    this.shotLaunchSpeedMs = launch.ballSpeedMs;
    this.shotLaunchAngleDeg = (launch.launchAngle * 180) / Math.PI;

    // Map real golf shot into joyful Garden Warfare lawn range
    // Gentle kid shots still fly happily into the front zombie ranks!
    const effectiveSpeed = clamp(Math.max(launch.ballSpeedMs * 0.65, 16.5), 16.5, 36.0);
    const effectiveAngle = clamp(Math.max(launch.launchAngle, 0.14), 0.12, 0.44);
    const effectiveDir = clamp(launch.direction * 0.62, -0.44, 0.44);

    this.landAt = event.landAt ?? null;
    this.ballState = (this.landAt && planToRest(TEE_POS, this.landAt, { carry: true }).ball) ?? createBallState(
      { x: TEE_POS.x, y: TEE_POS.y, z: TEE_POS.z },
      effectiveSpeed,
      effectiveAngle,
      effectiveDir,
      launch.backspinRpm * 0.55,
      launch.sidespinRpm * 0.55,
    );
    this.followTracker.reset();
    this.shotTime = 0;
    this.shotBounces = 0;
    this.bonusHopDone = false;
    this.shotPeakY = TEE_POS.y;

    this.phase = "shot";
    this.readyRing.visible = false;
    this.trail.clear();
    this.trail.push(TEE_POS.x, TEE_POS.y, TEE_POS.z);

    this.audio.hit(clamp(event.speed, 0.4, 1));
    this.audio.whoosh(clamp(event.speed, 0.4, 1));
    this.cheerPlants(0.8);
    this.ctx.setHint(L("SUPER-ÄRTA PÅ VÄG! 🟢", "SUPER PEA INCOMING! 🟢"));
    this.hintTimer = 0;
  }

  /** The finale has been seen for a while: the next ball starts the game again. */
  private finaleOpen(): boolean {
    return this.finaleTime >= FINALE_HOLD && this.skyShot === null;
  }

  update(dt: number): void {
    const step = Math.min(dt, 0.05);
    this.clock += step;

    // Drift fluffy clouds
    for (let i = 0; i < this.clouds.length; i++) {
      const c = this.clouds[i];
      c.position.x += step * (0.45 + (i % 3) * 0.18);
      if (c.position.x > 85) c.position.x = -85;
    }

    // Pulse ready ring
    if (this.readyRing.visible) {
      const pulse = 1 + Math.sin(this.clock * 4.5) * 0.08;
      this.readyRing.scale.set(pulse, pulse, 1);
    }

    // Shield line flash decay
    if (this.shieldFlashTimer > 0 && this.shieldLineMat) {
      this.shieldFlashTimer = Math.max(0, this.shieldFlashTimer - step);
      this.shieldLineMat.opacity = 0.42 + this.shieldFlashTimer * 0.55;
    }

    // Animate cheerful defending plants
    for (const p of this.plants) {
      const bob = Math.sin(this.clock * 3.2 + p.phase);
      if (p.cheerTimer > 0) {
        p.cheerTimer = Math.max(0, p.cheerTimer - step);
        const hop = Math.abs(Math.sin(this.clock * 14 + p.phase)) * 0.34;
        p.group.position.y = p.baseY + hop;
        p.head.rotation.z = Math.sin(this.clock * 16 + p.phase) * 0.24;
      } else {
        p.group.position.y = p.baseY;
        p.head.rotation.z = bob * 0.1;
        p.head.rotation.x = Math.cos(this.clock * 2.4 + p.phase) * 0.06;
      }
    }

    // Animate power-ups
    for (const p of this.powerUps) {
      if (!p.active) continue;
      p.group.children[1].position.y = 1.05 + Math.sin(this.clock * 3.6 + p.bobPhase) * 0.18;
      p.group.children[1].rotation.y += step * 1.8;
      const s = 1 + Math.sin(this.clock * 4.2 + p.bobPhase) * 0.09;
      p.ring.scale.set(s, s, 1);
    }

    // Those that have flown their way are taken off the lawn
    for (let i = this.zombies.length - 1; i >= 0; i--) {
      if (this.zombies[i].knocked && this.zombies[i].flyTimer > 1.5) this.discharge(this.zombies.splice(i, 1)[0]);
    }

    // Animate zombies (marching, frozen, or hilariously flying!)
    for (const z of this.zombies) {
      if (z.boss) {
        z.boss.hurt = Math.max(0, z.boss.hurt - step * 1.6);
        z.boss.model.animate(this.clock + z.wobblePhase, z.boss.hurt);
      }
      if (z.knocked) {
        z.flyTimer += step;
        z.vel.y -= 21 * step;
        z.group.position.x += z.vel.x * step;
        z.group.position.y += z.vel.y * step;
        z.group.position.z += z.vel.z * step;
        z.group.rotation.x += z.angVel.x * step;
        z.group.rotation.y += z.angVel.y * step;
        z.group.rotation.z += z.angVel.z * step;
        if (z.group.position.y < 0.25 && z.vel.y < 0) {
          z.group.position.y = 0.25;
          z.vel.y = -z.vel.y * 0.42;
          z.vel.x *= 0.72;
          z.vel.z *= 0.72;
        }
        if (z.flyTimer > 1.25 && z.group.visible) {
          z.group.visible = false;
          this.spawnBurst(z.group.position, [0xffe45e, 0x9dff3b, 0xff6ad5], 8, 5.5);
        }
        if (z.hat && z.hatDetached) {
          z.hatVel.y -= 20 * step;
          z.hatPos.addScaledVector(z.hatVel, step);
          if (z.hatPos.y < 0.2 && z.hatVel.y < 0) {
            z.hatPos.y = 0.2;
            z.hatVel.y = -z.hatVel.y * 0.45;
          }
          z.hat.position.copy(z.hatPos);
          z.hat.rotation.x += z.hatAngVel.x * step;
          z.hat.rotation.y += z.hatAngVel.y * step;
          z.hat.rotation.z += z.hatAngVel.z * step;
          if (z.flyTimer > 1.35) z.hat.visible = false;
        }
        continue;
      }

      if (z.frozenTimer > 0) {
        z.frozenTimer = Math.max(0, z.frozenTimer - step);
        z.group.position.x = z.x + Math.sin(this.clock * 28 + z.wobblePhase) * 0.04;
        if (z.frozenTimer === 0) z.iceBlock.visible = false;
        continue;
      }

      if (z.rise > 0) z.rise = Math.max(0, z.rise - step);

      // Cheerful silly march toward the garden fence (only while actively playing)
      if (this.phase === "ready" || this.phase === "shot") {
        z.z += z.speed * step;
        z.x = clamp(z.x + Math.sin(this.clock * 1.4 + z.wobblePhase) * 0.22 * step, -LAWN_HALF_W + 1, LAWN_HALF_W - 1);
      }

      // Zero-frustration Sunflower Shield Puff if a zombie reaches the garden fence!
      if (z.z >= FENCE_LIMIT_Z) {
        z.z = -24 - Math.random() * 8;
        this.shieldFlashTimer = 1.0;
        this.audio.sparkle();
        this.cheerPlants(1.0);
        this.spawnBlastRing(new THREE.Vector3(z.x, 0.2, FENCE_LIMIT_Z), 0xffe45e, 4.5);
        this.spawnBurst(new THREE.Vector3(z.x, 1.2, FENCE_LIMIT_Z), [0xffe45e, 0xffffff, 0x9dff3b], 12, 7);
        if (this.phase === "ready") {
          this.hintTimer = 3;
          this.ctx.setHint(L("Solrosorna knuffade tillbaka en zombie! 🌻 Slå ut bollen!", "The sunflowers pushed back a zombie! 🌻 Hit the ball!"));
        }
      }

      const w = this.clock * 5.2 + z.wobblePhase;
      // (still under the grass: up it comes, with a little hop at the end)
      const up = clamp(z.rise / RISE_SECONDS, 0, 1);
      const depth = (z.boss ? z.boss.model.height * z.boss.scale + 1 : 3) * up * up;
      if (z.boss) {
        // (a boss that is hit slides back rather than jumping there)
        const back = z.group.position.z;
        z.group.position.set(z.x, -depth + (z.gait === "dance" ? Math.abs(Math.sin(w)) * 0.7 : 0), back + (z.z - back) * (1 - Math.exp(-9 * step)));
        z.group.rotation.y = z.gait === "dance" ? Math.sin(w * 0.5) * 0.5 : 0;
        continue;
      }
      const hop = z.gait === "hop" ? 0.85 : z.gait === "dance" ? 0.6 : 0.14;
      z.group.position.set(z.x, Math.abs(Math.sin(w)) * hop - depth, z.z);
      z.group.rotation.z = Math.sin(w) * (z.gait === "dance" ? 0.24 : 0.11);
      z.group.rotation.y = z.gait === "dance" ? Math.sin(w * 0.5) * 0.7 : 0;
      const raise = z.gait === "dance" ? -1.3 : 0;
      z.leftArm.rotation.x = raise + Math.sin(w) * 0.28;
      z.rightArm.rotation.x = raise - Math.sin(w) * 0.28;
      z.head.rotation.z = Math.sin(w * 0.7) * 0.12;
    }

    // Update active pea-ball flight
    if (this.phase === "shot" && this.ballState) {
      this.shotTime += step;
      const res = stepBall(this.ballState, step, BALL_RADIUS);
      const pos = this.ballState.pos;
      this.shotPeakY = Math.max(this.shotPeakY, pos.y);

      // Keep ball inside the fenced garden
      if (Math.abs(pos.x) > LAWN_HALF_W) {
        pos.x = Math.sign(pos.x) * LAWN_HALF_W;
        this.ballState.vel.x = -this.ballState.vel.x * 0.65;
        this.audio.bounce(0.5);
      }

      // Playful pea-bounce boost on short kid shots so ball hops into the zombie ranks!
      if (res.bounced) {
        this.shotBounces += 1;
        this.audio.bounce(0.65);
        if (!this.landAt && !this.bonusHopDone && pos.z > -16) {
          this.bonusHopDone = true;
          this.ballState.vel.z = Math.min(this.ballState.vel.z, -14.5);
          this.ballState.vel.y = Math.max(this.ballState.vel.y, 4.2);
        }
      }

      const peaPos = new THREE.Vector3(pos.x, Math.max(pos.y, 0.2), pos.z);
      this.peaGroup.position.copy(peaPos);
      this.peaCore.rotation.x -= step * 14;
      this.trail.push(peaPos.x, peaPos.y, peaPos.z);

      // GSPro-style camera: stay planted at tee watching launch, then smoothly glide into chase
      const distFromTee = Math.hypot(peaPos.x - TEE_POS.x, peaPos.z - TEE_POS.z);
      const followBlend = this.followTracker.step(step, distFromTee);
      this.chaseCamTarget.set(
        clamp(peaPos.x * 0.5, -7, 7),
        clamp(3.6 + peaPos.y * 0.25, 3.4, 7.0),
        clamp(peaPos.z + 11.5, -36, 6.2),
      );
      this.camTargetPos.lerpVectors(this.teeCamPos, this.chaseCamTarget, followBlend);
      this.camTargetPos.y += Math.sin(followBlend * Math.PI) * 0.85;
      this.teeLookTarget.set(peaPos.x * 0.65, Math.max(1.2, peaPos.y * 0.85), Math.min(-12, peaPos.z - 4));
      this.chaseLookTarget.set(peaPos.x * 0.85, Math.max(1.1, peaPos.y * 0.5), peaPos.z - 8);
      this.camTargetLook.lerpVectors(this.teeLookTarget, this.chaseLookTarget, followBlend);

      // Check direct hit against power-ups or zombies!
      // (a pea sent to a clicked spot is let through to it)
      let directHit = false;
      const through = this.landAt !== null && Math.hypot(pos.x - this.landAt.x, pos.z - this.landAt.z) > 1;
      for (const p of through ? [] : this.powerUps) {
        if (p.active && Math.hypot(peaPos.x - p.x, peaPos.z - p.z) < 2.1 && peaPos.y < 3.2) {
          directHit = true;
          break;
        }
      }
      if (!directHit && !through) {
        for (const z of this.zombies) {
          if (z.knocked) continue;
          const hitR = z.boss ? Math.max(1.8, z.boss.model.radius * z.boss.scale) : 1.5;
          const hitH = z.boss ? z.boss.model.height * z.boss.scale : 2.9;
          if (Math.hypot(peaPos.x - z.x, peaPos.z - z.z) < hitR && peaPos.y < hitH) {
            directHit = true;
            break;
          }
        }
      }

      const landed =
        directHit ||
        (this.landAt !== null && res.bounced) ||
        (this.shotBounces >= 2 && peaPos.z <= -14) ||
        peaPos.z <= -58 ||
        res.stopped ||
        this.shotTime >= (this.landAt ? 8 : 3.2);

      if (landed) {
        this.detonatePea(peaPos);
      }
    }

    // A moment to see them fly, and the next ball is on the tee. Nothing ever stops to ask.
    if (this.phase === "resolve") {
      this.resolveTimer -= step;
      if (this.resolveTimer <= 0) this.carryOn();
    } else if (this.phase === "finale") this.updateFinale(step);
    if (this.hintTimer > 0) {
      this.hintTimer -= step;
      if (this.hintTimer <= 0) this.ctx.setHint("");
    }

    // Update particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += step;
      if (p.life >= p.maxLife) {
        this.fxContainer.remove(p.mesh);
        p.mesh.geometry.dispose();
        (p.mesh.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
        continue;
      }
      p.vel.y -= p.gravity * step;
      p.mesh.position.addScaledVector(p.vel, step);
      p.mesh.rotation.x += p.angVel.x * step;
      p.mesh.rotation.y += p.angVel.y * step;
      const scale = Math.max(0.01, 1 - p.life / p.maxLife);
      p.mesh.scale.setScalar(scale);
    }

    // Update expanding blast rings
    for (let i = this.blastRings.length - 1; i >= 0; i--) {
      const r = this.blastRings[i];
      r.life += step;
      if (r.life >= r.maxLife) {
        this.fxContainer.remove(r.mesh);
        r.mesh.geometry.dispose();
        r.mat.dispose();
        this.blastRings.splice(i, 1);
        continue;
      }
      const t = r.life / r.maxLife;
      const s = 1 + t * r.maxScale;
      r.mesh.scale.set(s, s, 1);
      r.mat.opacity = (1 - t) * 0.85;
    }

    this.fx.update(step);
    this.sky.update(step);
    this.fireworks.update(step);
    this.atmosphere?.update(step);
    const shakeOff = this.camShake.update(step);

    // Smooth camera glide + impact micro-shake
    const lerpAlpha = 1 - Math.exp(-5.5 * step);
    this.camPos.lerp(this.camTargetPos, lerpAlpha);
    this.camLook.lerp(this.camTargetLook, lerpAlpha);
    this.camera.position.copy(this.camPos).add(shakeOff);
    this.camera.lookAt(this.camLook);
  }

  render(renderer: THREE.WebGLRenderer): void {
    this.aaa.ensure(renderer);
    this.sky.beforeRender();
    renderer.render(this.scene, this.camera);
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(height, 1);
    this.camera.updateProjectionMatrix();
  }

  gates(): { ready: boolean; shot: boolean } {
    const open = this.phase === "ready" || (this.phase === "finale" && this.finaleOpen());
    return { ready: open, shot: open };
  }

  dispose(): void {
    this.atmosphere?.dispose();
    this.atmosphere = null;
    this.garden?.dispose();
    this.aaa.dispose();
    this.ctx.setChoice(null);
    this.ctx.showStats(null);
    this.hud.dispose();
    this.sky.dispose();
    this.fireworks.dispose();
    this.clearLawn();
    for (const mould of this.moulds.values()) disposeObject3D(mould);
    this.moulds.clear();
    for (const p of this.particles) {
      this.fxContainer.remove(p.mesh);
      p.mesh.geometry.dispose();
      (p.mesh.material as THREE.Material).dispose();
    }
    this.particles.length = 0;
    for (const r of this.blastRings) {
      this.fxContainer.remove(r.mesh);
      r.mesh.geometry.dispose();
      r.mat.dispose();
    }
    this.blastRings.length = 0;
    disposeObject3D(this.scene);
  }
}

