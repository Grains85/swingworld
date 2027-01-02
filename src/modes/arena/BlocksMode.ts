import * as THREE from "three";
import { createAtmosphere, type AtmosphereHandle, type AtmospherePreset } from "../../core/atmosphere";
import { L } from "../../i18n/index";
import type { GameAudio } from "../../core/audio";
import type { BallReadyEvent, ShotEvent } from "../../core/events";
import { clamp } from "../../core/events";
import { createBallState, stepBall, type BallState } from "../../physics/golfBall";
import { launchFromShot } from "../../physics/launch";
import { planThrough, planToRest, type RollToRest } from "../../physics/clickShot";
import { clampAlongShot, firstSeen, groundUnderPointer, pointerRay, type ClickSpot } from "../shared/clickPoint";
import {
  AaaFxSystem,
  CameraShake,
  createAaaSceneHandle,
  type AaaPreset,
  type AaaSceneHandle,
} from "../shared/aaaVisuals";
import {
  BallTrail,
  createGolfBall,
  createGolfTee,
  createReadyRing,
  createTeeMat,
  disposeObject3D,
} from "../shared/golfBallMesh";
import type { GameMode, ModeContext, ShotStatsView } from "../types";
import { FOLLOW_PRESETS, FollowTracker } from "../../core/followCamera";
import { BlocksHud } from "./blocks/blocksHud";
import { MissionHud, powerName, type MissionView } from "./blocks/missionHud";
import { ChallengeBook } from "./blocks/challengeBook";
import {
  CHALLENGES,
  CHALLENGES_PER_WORLD,
  bossName,
  challengeAnchor,
  challengeName,
  targetDistance,
  targetName,
  targetPlan,
  targetTask,
  targetVerb,
  type Challenge,
  type IconKind,
} from "./blocks/challenges";
import { TargetSet } from "./blocks/targets";
import { MissionMarker } from "./blocks/missionMarker";
import {
  GOLD_FOR_POWER,
  POWER_ORDER,
  StarBook,
  bossGuard,
  ballsBeforeStarFalls,
  guaranteedDamage,
  lifeFraction,
  standOff,
  starPlan,
  starsFor,
  starsInReach,
  type PowerBallId,
  type StarPlan,
} from "./blocks/missions";
import { buildRangeProps, disposeRangeProps } from "./blocks/rangeProps";
import { BlockWorld, type BossSite, type LandmarkInfo, type LandmarkShape, type VoxelHit } from "./blocks/worldBuilder";
import { partyFound } from "../../core/collectionParty";

import { partyAssistance } from "../../core/party";
import { onPlayersChange } from "../../core/players";
import {
  BLOCK_COLORS,
  Block,
  STRUCTURAL_BLOCKS,
  WORLD_THEMES,
  getWorldTheme,
  type BlockId,
  type PlayMode,
  type WorldId,
} from "./blocks/worlds";

type MaterialPhysics = {
  /** Minimum horizontal ball speed (m/s) required to punch through this block. */
  minSpeed: number;
  /** Fraction of horizontal speed retained after punching through one block. */
  retention: number;
};

function getMaterialPhysics(id: BlockId): MaterialPhysics {
  switch (id) {
    case Block.TNT:
      return { minSpeed: 2.0, retention: 0.72 };
    case Block.LEAVES:
    case Block.SNOW:
      return { minSpeed: 3.5, retention: 0.95 };
    case Block.WOOD:
    case Block.PLANKS:
    case Block.ICE:
    case Block.CRYSTAL:
      return { minSpeed: 6.0, retention: 0.88 };
    case Block.GOLD:
    case Block.OBSIDIAN:
      return { minSpeed: 13.5, retention: 0.74 };
    default:
      // Stone, cobble, sandstone, dirt, grass, sand
      return { minSpeed: 10.5, retention: 0.80 };
  }
}

type Phase = "ready" | "flight" | "settle";

type Debris = {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  life: number;
  color: THREE.Color;
  /** The ground under it, looked up now and then as it flies. */
  floor: number;
  floorAge: number;
};

/** The building the player is asked to bring down (the open world; see blocks/missions.ts). */
type Mission = {
  lm: LandmarkInfo;
  boss: boolean;
  /** The things to hit when the challenge is no building (lm is then only their name and place), and the tee they are played from. */
  targets: TargetSet | null;
  tee: { x: number; y: number; z: number } | null;
  plan: StarPlan;
  /** Balls struck at it, the one in the air included. */
  shots: number;
  /** The ball in the air has been counted (one aimed elsewhere is counted only if it hits the building after all). */
  counted: boolean;
  /** Balls played out without bringing it down: what the card's stars and balls are counted from. */
  spent: number;
  /** The blocks it had when the ball in the air was struck. */
  blocksAtShot: number;
  /** Where the ball in the air first touched it. */
  touch: THREE.Vector3 | null;
  /** Seconds since the ball last touched it: the wall crumbles once the ball is through. */
  sinceTouch: number;
  crumbled: boolean;
  /** Set when it has come down: the stars it was worth, and whether they are the most it has had. */
  won: { stars: number; best: boolean } | null;
};

/** A building coming down, a layer at a time from the top. */
type Collapse = {
  lm: LandmarkInfo;
  x: number;
  z: number;
  baseY: number;
  wait: number;
  boomed: boolean;
};

type Burst = {
  x: number;
  y: number;
  z: number;
  life: number;
  maxLife: number;
  scale: number;
};

type FluidWall = {
  x: number;
  z: number;
  side: number;
  life: number;
  baseY: number;
};

const BALL_RADIUS = 0.16;
/** A child's ball that came less than this much nearer the mission's building is carried to it. */
const STUCK_GAIN_M = 6;
/** Seconds from the end of a world until the blocks cover the screen and the next world is built (they stay closed until it stands). */
const TRAVEL_COVER_S = 2;
/** And for a challenge picked in the book. */
const TRAVEL_JUMP_S = 1.2;
/** Times round the four worlds before their buildings are the first ones again. */
const WORLD_ROUNDS = 6;
/** How close over a hurt building a ball counts as a hit on it, in metres. */
const SWEEP_M = 5;
const MAX_DEBRIS = 360;
const MAX_BURSTS = 56;
const MAX_WALLS = 36;

export class BlocksMode implements GameMode {
  readonly id = "blocks" as const;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(58, 1, 0.1, 760);

  private readonly audio: GameAudio;
  private readonly ctx: ModeContext;
  private readonly ball = createGolfBall(BALL_RADIUS);
  private readonly tee = createGolfTee(0.14);
  private readonly teeMat = createTeeMat(0.55, 0x2f6b32);
  private readonly readyRing = createReadyRing(0xffe46b, 0.42);
  private trail = new BallTrail(0xfff08a, 120, 0.16);
  readonly world = new BlockWorld("gron-borg", "open");
  private readonly stopVillage: () => void;
  private readonly hud: BlocksHud;

  private readonly debrisMesh: THREE.InstancedMesh;
  private readonly burstMesh: THREE.InstancedMesh;
  private readonly wallMesh: THREE.InstancedMesh;
  private readonly burstMat: THREE.MeshBasicMaterial;
  private readonly wallMat: THREE.MeshStandardMaterial;
  private readonly fx = new AaaFxSystem(160);
  private readonly camShake = new CameraShake();
  private aaaHandle: AaaSceneHandle;
  private readonly beaconGroup = new THREE.Group();
  private readonly beaconMat: THREE.MeshBasicMaterial;

  // click-to-aim ground reticle & aim line
  private readonly aimMarkerGroup = new THREE.Group();
  private readonly aimRingMat: THREE.MeshBasicMaterial;
  private readonly aimLine: THREE.Line;
  private readonly aimLineGeo: THREE.BufferGeometry;
  private readonly raycaster = new THREE.Raycaster();
  private readonly ndc = new THREE.Vector2();
  private readonly aimPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly aimPlaneHit = new THREE.Vector3();
  aimTargetPos: THREE.Vector3 | null = null;
  aimDistanceM: number | null = null;

  private backdrop: THREE.Texture<HTMLImageElement> | null = null;
  private atmosphere: AtmosphereHandle | null = null;
  private readonly viewDirection = new THREE.Vector3();
  private rangeProps: THREE.Group | null = null;
  private readonly hemiLight = new THREE.HemisphereLight(0xfff8e8, 0x3f6e34, 1.15);
  private readonly sunLight = new THREE.DirectionalLight(0xfff1cc, 1.75);

  private readonly dummy = new THREE.Object3D();
  private readonly hitScratch: VoxelHit[] = [];
  private readonly debris: Debris[] = [];
  private readonly bursts: Burst[] = [];
  private readonly walls: FluidWall[] = [];
  private readonly lookTarget = new THREE.Vector3();
  private readonly camGoal = new THREE.Vector3();
  private readonly readyCamGoal = new THREE.Vector3();
  private readonly followTracker = new FollowTracker(FOLLOW_PRESETS.longRange);
  private readonly shotTeeCamPos = new THREE.Vector3();
  private readonly chaseCamGoal = new THREE.Vector3();
  private readonly desiredLook = new THREE.Vector3();
  private readonly chaseLook = new THREE.Vector3();
  private readonly settleCamGoal = new THREE.Vector3();

  private readonly missionHud = new MissionHud();
  private readonly marker = new MissionMarker();
  private readonly starBook = new StarBook();
  mission: Mission | null = null;
  /** Buildings brought down as missions since the game was begun, and the stars they gave. */
  missionsDone = 0;
  missionStars = 0;
  private missionShape: LandmarkShape | null = null;
  private missionBlocksShown = -1;
  private readonly collapses: Collapse[] = [];
  /** Which of the world's challenges is being played, from 0 (blocks/challenges.ts). */
  stage = 0;
  private readonly book: ChallengeBook;
  /** Where the blocks over the screen open: the next world, or the challenge picked in the book. */
  private travelTo: { world: WorldId; stage: number } | null = null;
  /** Seconds until the stars are shown for a challenge that is no building. */
  private targetWin: number | null = null;
  boss: BossSite | null = null;
  /** Seconds until the next world is built, while the blocks close over the screen; null when nobody is on the way. */
  private travel: number | null = null;
  /** Seconds to the boss's next layer while it comes up; null when none is coming. */
  private bossRise: number | null = null;
  /** Gold gathered towards the next power ball, the one the next shot is played with, and whose turn is next. */
  goldCount = 0;
  power: PowerBallId | null = null;
  private powerTurn = 0;
  private goldThisShot = 0;
  /** The power ball in the air, until it has gone off. */
  private shotPower: PowerBallId | null = null;
  private powerHit = false;
  private readonly bangs: { x: number; y: number; z: number; wait: number }[] = [];
  private readonly powerGroup = new THREE.Group();
  private readonly powerLooks = new Map<PowerBallId, THREE.Group>();
  /** Seconds of slow motion left, by the clock on the wall. */
  private slowMo = 0;
  /** Seconds the stars have left on the screen; the game waits for them. */
  private ceremonyTimer = 0;
  private ceremonyAge = 0;
  private ceremonyStars = 0;
  private ceremonyDings = 0;
  /** The camera's place while a building comes down: it is watched from where the shot was struck. */
  private collapseCam: { x: number; y: number; z: number; top: number; radius: number; yaw: number; age: number } | null = null;
  private readonly collapseCamGoal = new THREE.Vector3();
  private readonly collapseCamLook = new THREE.Vector3();
  private boomCalled = false;
  /** The aim is the mission's own (not one the player clicked): the shot is played at the mission's building. */
  private aimIsMission = false;
  private shotAtMission = false;

  readonly blocks: { state: "intact" | "gone" }[] = [];
  phase: Phase = "ready";
  playMode: PlayMode = "open";
  worldIndex = 0;
  shotsOnStructure = 0;
  destroyedCount = 0;
  waterSplit = 0;
  score = 0;
  structureIndex = 0;

  readonly liePos = new THREE.Vector3(0, 5, 3.2);
  aimYaw = 0;
  private flightYaw = 0;
  /** A shot played with the mouse: the run-out that ends where it was clicked (until something is in the way). */
  private roll: RollToRest | null = null;
  private clickedAt: ClickSpot | null = null;
  /** A clicked spot up on something: past it (`dist` from the tee) the ball is braked, so that it stays about there. */
  private brake: { dist: number; rate: number } | null = null;
  private clock = 0;

  private ballState: BallState | null = null;
  private settleTimer = 0;
  private flightTimer = 0;
  /** The ball in the air has touched the ground. */
  private hasLanded = false;
  private lastStats: ShotStatsView | null = null;
  private shake = 0;
  private shotSolids = 0;
  private shotFluid = 0;
  private shotCollapsed = 0;
  private shotTnt = 0;
  private shotBonus = 0;
  private shotBounces = 0;
  private shotDemolishedNames: string[] = [];
  private blastPower = 0.5;
  private fluidRadius = 2.2;
  private explodeCooldown = 0;
  private hitSoundCooldown = 0;
  private lastBallPos = new THREE.Vector3();
  private intactTotal = 1;

  constructor(audio: GameAudio, ctx: ModeContext) {
    this.audio = audio;
    this.ctx = ctx;
    // the buildings the players have found stand by the first fairway; one found during the game is built at once
    const village = () => this.world.setVillage(partyFound("village").length);
    village();
    this.stopVillage = onPlayersChange(village);

    this.aaaHandle = createAaaSceneHandle(this.scene, "blocks-fantasy");
    this.debrisMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.45, 0.45, 0.45),
      new THREE.MeshStandardMaterial({ roughness: 0.76, metalness: 0.08 }),
      MAX_DEBRIS,
    );
    this.burstMat = new THREE.MeshBasicMaterial({
      color: 0xffb347,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
    });
    this.burstMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), this.burstMat, MAX_BURSTS);
    this.wallMat = new THREE.MeshStandardMaterial({
      color: 0x4aa0ea,
      roughness: 0.14,
      metalness: 0.16,
      transparent: true,
      opacity: 0.82,
    });
    this.wallMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1.15, 1.15, 1.15),
      this.wallMat,
      MAX_WALLS * 8,
    );

    this.debrisMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.burstMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.wallMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.debrisMesh.frustumCulled = false;
    this.burstMesh.frustumCulled = false;
    this.wallMesh.frustumCulled = false;
    this.debrisMesh.count = 0;
    this.burstMesh.count = 0;
    this.wallMesh.count = 0;

    // Subtle glowing landmark beacon for Open-World mode
    this.beaconMat = new THREE.MeshBasicMaterial({
      color: 0xffd84d,
      transparent: true,
      opacity: 0.26,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 1.15, 28, 14, 1, true), this.beaconMat);
    beam.position.y = 14;
    const crown = new THREE.Mesh(
      new THREE.OctahedronGeometry(1.35, 0),
      new THREE.MeshBasicMaterial({ color: 0xfff08a }),
    );
    crown.position.y = 26;
    crown.name = "crown";
    this.beaconGroup.add(beam, crown);
    this.beaconGroup.visible = false;

    // aim marker (outer ring + inner dot + vertical target pin)
    this.aimRingMat = new THREE.MeshBasicMaterial({
      color: 0x4ef4ff,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthTest: false,
    });
    const outerRing = new THREE.Mesh(new THREE.RingGeometry(1.35, 1.85, 36), this.aimRingMat);
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.renderOrder = 10;
    const innerDisc = new THREE.Mesh(
      new THREE.CircleGeometry(0.45, 24),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthTest: false }),
    );
    innerDisc.rotation.x = -Math.PI / 2;
    innerDisc.renderOrder = 11;
    const pin = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.12, 7.5, 10),
      new THREE.MeshBasicMaterial({ color: 0x4ef4ff, transparent: true, opacity: 0.78, depthWrite: false }),
    );
    pin.position.y = 3.75;
    pin.name = "pin";
    const flag = new THREE.Mesh(
      new THREE.ConeGeometry(0.75, 1.5, 4),
      new THREE.MeshBasicMaterial({ color: 0xffe45e }),
    );
    flag.position.y = 7.9;
    flag.rotation.x = Math.PI;
    flag.name = "flag";
    this.aimMarkerGroup.add(outerRing, innerDisc, pin, flag);
    this.aimMarkerGroup.visible = false;

    this.aimLineGeo = new THREE.BufferGeometry().setFromPoints(Array.from({ length: 13 }, () => new THREE.Vector3()));
    this.aimLine = new THREE.Line(
      this.aimLineGeo,
      new THREE.LineBasicMaterial({ color: 0x6ef4ff, transparent: true, opacity: 0.72 }),
    );
    this.aimLine.frustumCulled = false;
    this.aimLine.visible = false;

    this.hud = new BlocksHud({
      onSelectMode: (mode) => this.setPlayMode(mode),
      onSelectWorld: (id) => this.setWorld(id),
      onOpenBook: () => this.openBook(),
    });
    this.book = new ChallengeBook((world, stage) => this.jumpTo(world, stage));
    this.hud.attach(this.missionHud.card);
    this.buildPowerLooks();

    this.setupScene();
    this.applyThemeAtmosphere();
    this.syncRangeProps();
    this.syncBlockList();
    this.resetLieToSpawn(true);
    this.startStage(true);
    this.syncHud();
  }

  private setupScene(): void {
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.left = -75;
    this.sunLight.shadow.camera.right = 75;
    this.sunLight.shadow.camera.top = 75;
    this.sunLight.shadow.camera.bottom = -75;
    this.sunLight.shadow.camera.near = 4;
    this.sunLight.shadow.camera.far = 210;
    this.sunLight.shadow.bias = -0.0004;
    const rimLight = new THREE.DirectionalLight(0xaad6ff, 0.45);
    rimLight.position.set(-45, 34, -40);
    this.scene.add(this.hemiLight, this.sunLight, this.sunLight.target, rimLight);
    this.scene.add(
      this.world.group,
      this.debrisMesh,
      this.burstMesh,
      this.wallMesh,
      this.fx.group,
      this.beaconGroup,
      this.marker.group,
      this.powerGroup,
      this.aimMarkerGroup,
      this.aimLine,
      this.readyRing,
      this.teeMat,
      this.tee,
      this.ball,
      this.trail.line,
    );
  }

  private presetForTheme(id: WorldId): AaaPreset {
    if (id === "oken-pyramider") return "desert-sun";
    if (id === "isrike") return "stadium-twilight";
    if (id === "lavaborg") return "night-train";
    return "blocks-fantasy";
  }

  private applyThemeAtmosphere(): void {
    const theme = this.world.theme;
    this.aaaHandle.dispose();
    delete this.scene.userData.__aaaSkyApplied;
    this.aaaHandle = createAaaSceneHandle(this.scene, this.presetForTheme(theme.id));
    this.scene.background = new THREE.Color(theme.bgColor);
    const fogNear = this.playMode === "open" ? 128 : 195;
    const fogFar = this.playMode === "open" ? 245 : 440;
    this.scene.fog = new THREE.Fog(theme.fogColor, fogNear, fogFar);

    this.backdrop?.dispose();
    this.backdrop = null;
    this.atmosphere?.dispose();
    const voxelAtmoMap: Record<string, AtmospherePreset> = {
      "gron-borg": "voxel-forest",
      "oken-pyramider": "voxel-desert",
      isrike: "voxel-ice",
      lavaborg: "voxel-lava",
    };
    this.atmosphere = createAtmosphere(this.scene, voxelAtmoMap[theme.id] ?? "voxel-forest", { centerZ: -40 });
    if (typeof Image !== "undefined") {
      const landscape = {
        "gron-borg": "forest",
        "oken-pyramider": "desert",
        isrike: "ice",
        lavaborg: "lava",
      }[theme.id];
      const texture = new THREE.TextureLoader().load(`/assets/arenas/blocks-${landscape}.webp`);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.wrapS = THREE.MirroredRepeatWrapping;
      this.backdrop = texture;
    }

    this.hemiLight.color.setHex(theme.hemiSky);
    this.hemiLight.groundColor.setHex(theme.hemiGround);
    this.hemiLight.intensity = theme.hemiIntensity;

    this.sunLight.color.setHex(theme.sunColor);
    this.sunLight.intensity = theme.sunIntensity;
    this.syncSunToLie();

    this.burstMat.color.setHex(theme.burstColor);
    this.wallMat.color.setHex(theme.fluidWallColor);
    this.beaconMat.color.setHex(theme.beaconColor);
    (this.readyRing.material as THREE.MeshBasicMaterial).color.setHex(theme.ringColor);
    (this.teeMat.material as THREE.MeshStandardMaterial).color.setHex(theme.teeMatColor);

    this.scene.remove(this.trail.line);
    this.trail.dispose();
    this.trail = new BallTrail(theme.trailColor, 120, 0.17);
    this.scene.add(this.trail.line);
  }

  private syncRangeProps(): void {
    if (this.rangeProps) {
      this.scene.remove(this.rangeProps);
      disposeRangeProps(this.rangeProps);
      this.rangeProps = null;
    }
    if (this.playMode === "range") {
      this.rangeProps = buildRangeProps(this.world, this.world.theme);
      this.scene.add(this.rangeProps);
    }
  }

  private syncSunToLie(): void {
    const theme = this.world.theme;
    const isOpen = this.playMode === "open";
    const cx = isOpen ? this.liePos.x : 0;
    const cz = isOpen ? this.liePos.z : -105;
    const shadowHalf = isOpen ? 75 : 135;
    if (this.sunLight.shadow.camera.right !== shadowHalf) {
      this.sunLight.shadow.camera.left = -shadowHalf;
      this.sunLight.shadow.camera.right = shadowHalf;
      this.sunLight.shadow.camera.top = shadowHalf;
      this.sunLight.shadow.camera.bottom = -shadowHalf;
      this.sunLight.shadow.camera.far = isOpen ? 210 : 340;
      this.sunLight.shadow.camera.updateProjectionMatrix();
    }
    this.sunLight.position.set(cx + theme.sunPos[0], theme.sunPos[1] * (isOpen ? 1 : 1.35), cz + theme.sunPos[2]);
    this.sunLight.target.position.set(cx, 4, cz);
    this.sunLight.target.updateMatrixWorld();
  }

  private syncBlockList(): void {
    this.blocks.length = 0;
    this.intactTotal = Math.max(1, this.world.solidCount);
    for (let i = 0; i < this.intactTotal; i++) this.blocks.push({ state: "intact" });
    this.destroyedCount = 0;
  }

  setPlayMode(mode: PlayMode): void {
    if (this.playMode === mode && this.phase === "ready") return;
    this.playMode = mode;
    this.rebuild();
    this.ctx.setHint(
      mode === "open"
        ? L("Öppen värld (", "Open world (") + this.world.theme.name + L(" · 1,4×1,4 km): Klicka för att sikta · Shift+klick: testslag!", " · 1.4×1.4 km): Click to aim · Shift+click: test shot!")
        : L("Range-läge (", "Range mode (") + this.world.theme.name + L("): Klicka för att sikta · Shift+klick: testslag!", "): Click to aim · Shift+click: test shot!"),
    );
  }

  setWorld(indexOrId: number | WorldId): void {
    const theme = getWorldTheme(indexOrId);
    const idx = WORLD_THEMES.findIndex((w) => w.id === theme.id);
    this.worldIndex = idx >= 0 ? idx : 0;
    this.structureIndex = this.worldIndex;
    this.stage = 0;
    this.rebuild();
    if (this.playMode === "range") this.ctx.setHint(theme.name + " – " + theme.tagline + "!");
  }

  nextWorld(): void {
    const next = (this.worldIndex + 1) % WORLD_THEMES.length;
    // round again: the worlds have other buildings in other places than the last time
    if (next === 0) this.world.round = (this.world.round + 1) % WORLD_ROUNDS;
    this.setWorld(next);
  }

  /**
   * This world is done: on to the next by itself, with nothing to choose. Blocks close over the
   * screen, the new world is built behind them, and they open on its first mission.
   */
  private travelOn(): void {
    if (this.travel !== null) return;
    this.travel = TRAVEL_COVER_S;
    this.mission = null;
    this.marker.hide();
    this.beaconGroup.visible = false;
    this.missionHud.setMission(null);
    this.ctx.showStats(null);
    const next = WORLD_THEMES[(this.worldIndex + 1) % WORLD_THEMES.length];
    this.ctx.setHint(L("Ny värld: ", "New world: ") + next.name + "!");
    this.missionHud.travel(next.id, next.name);
    this.audio.gate();
  }

  /** The book of all the challenges: open it, and the game waits. */
  openBook(): void {
    if (this.phase !== "ready" || this.travel !== null) return;
    this.missionHud.hideIntro();
    this.book.open(this.world.theme.id, this.stage, (world, stage) => this.starBook.best(world, "c" + stage));
  }

  /** Straight to a challenge, in this world or another; the world is built anew, so it can be played again. */
  jumpTo(world: WorldId, stage: number): void {
    if (this.travel !== null) return;
    this.book.close();
    const at = Math.min(CHALLENGES_PER_WORLD - 1, Math.max(0, Math.floor(stage)));
    this.travelTo = { world, stage: at };
    this.travel = TRAVEL_JUMP_S;
    this.phase = "settle";
    this.settleTimer = 0;
    this.lastBallPos.copy(this.ball.position);
    this.endTargets();
    this.mission = null;
    this.marker.hide();
    this.beaconGroup.visible = false;
    this.clearAimMarker();
    this.missionHud.setMission(null);
    this.ctx.showStats(null);
    this.missionHud.travel(world, challengeName(world, CHALLENGES[world][at]), L("UTMANING ", "CHALLENGE ") + (at + 1));
    this.audio.gate();
  }

  private updateTravel(realDt: number): void {
    if (this.travel === null) return;
    this.travel -= realDt;
    if (this.travel > 0) return;
    this.travel = null;
    const to = this.travelTo;
    this.travelTo = null;
    if (to) {
      this.worldIndex = Math.max(0, WORLD_THEMES.findIndex((w) => w.id === to.world));
      this.structureIndex = this.worldIndex;
      this.stage = to.stage;
      this.rebuild();
    } else {
      this.nextWorld();
    }
    this.missionHud.arrive();
  }

  rebuild(): void {
    this.lastStats = null;
    this.ctx.showStats(null);
    const theme = getWorldTheme(this.worldIndex);
    this.world.generate(theme.id, this.playMode);
    this.applyThemeAtmosphere();
    this.syncRangeProps();
    this.syncBlockList();
    this.clearFx();
    this.clearAimMarker();
    this.resetLieToSpawn(true);
    this.phase = "ready";
    this.shotsOnStructure = 0;
    this.waterSplit = 0;
    this.ctx.setChoice(null);
    this.ctx.showResults(false);
    this.ctx.setHint(
      this.playMode === "open"
        ? L("Öppen värld · ", "Open world · ") + theme.name + L(" (1,4×1,4 km) · Klicka för att sikta!", " (1.4×1.4 km) · Click to aim!")
        : "Range · " + theme.name + L(" uppbyggd! Klicka för att sikta på torn & krutlådor!", " built! Click to aim at towers & powder crates!"),
    );
    this.startStage(true);
    this.syncHud();
  }

  nextStructure(): void {
    this.nextWorld();
  }

  start(): void {
    this.restart();
  }

  restart(): void {
    this.score = 0;
    this.shotsOnStructure = 0;
    this.waterSplit = 0;
    this.stage = 0;
    this.missionsDone = 0;
    this.missionStars = 0;
    this.goldCount = 0;
    this.power = null;
    const theme = getWorldTheme(this.worldIndex);
    this.world.generate(theme.id, this.playMode);
    this.applyThemeAtmosphere();
    this.syncBlockList();
    this.clearFx();
    this.clearAimMarker();
    this.resetLieToSpawn(true);
    this.phase = "ready";
    this.ctx.showResults(false);
    this.ctx.showStats(null);
    this.ctx.setChoice(null);
    this.ctx.setHint(L("Blockkaos (", "Block Chaos (") + theme.name + L("): Klicka för att sikta · Shift+klick: testslag!", "): Click to aim · Shift+click: test shot!"));
    this.startStage(true);
    this.syncHud();
  }

  // === MISSIONS (the open world): one building at a time, see blocks/missions.ts ===

  /** The challenge being played, as the plan has it. */
  private challenge(): Challenge {
    return CHALLENGES[this.world.theme.id][Math.min(this.stage, CHALLENGES_PER_WORLD - 1)];
  }

  private arrivalAge = -1;
  private arrivingParts: {mesh: THREE.Mesh; y: number; delay: number}[] = [];

  private beginArrival(): void {
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    this.arrivalAge = 0;
    this.mission?.targets?.group.traverse(node => {
      if (!(node instanceof THREE.Mesh)) return;
      const i = this.arrivingParts.length;
      this.arrivingParts.push({mesh:node,y:node.position.y,delay:.1+.78*((i*17)%41)/41});
    });
    this.poseArrival(0);
  }

  private poseArrival(age: number): void {
    for (const {mesh,y,delay} of this.arrivingParts) {
      const t = clamp((age-delay)/.76,0,1);
      const bounce = clamp((age-delay-.76)/.19,0,1);
      mesh.position.y = y + 22*(1-t*t) + 1.4*bounce*(1-bounce);
    }
  }

  private finishArrival(): void {
    if (this.arrivalAge < 0) return;
    for (const part of this.arrivingParts) part.mesh.position.y = part.y;
    this.arrivingParts.length = 0;
    this.arrivalAge = -1;
    const {camPos,lookAt} = this.computeReadyCamera();
    this.camera.position.copy(camPos);
    this.lookTarget.copy(lookAt);
    this.camera.lookAt(lookAt);
  }

  /**
   * The world's challenge number `stage` is set up: its building found (or its things put out, or
   * its boss called up), the ball laid before it with a clear way, the arrow, the card and the aim
   * put on it. A challenge stands in the same place whether it is come to or jumped to.
   */
  private startStage(firstOfWorld: boolean): void {
    this.endTargets();
    this.mission = null;
    this.missionShape = null;
    this.missionBlocksShown = -1;
    if (this.playMode !== "open") {
      this.marker.hide();
      return;
    }
    const spec = this.challenge();
    const from = challengeAnchor(this.stage);
    if (this.stage > 0) this.world.streamAround(from.x, from.z, 64);
    if (spec.type === "target") {
      this.startTargets(spec, from);
    } else {
      if (spec.type === "boss" && !this.boss && this.callBoss(from)) return;
      const boss = this.boss && !this.boss.lm.demolished ? this.boss : null;
      const lm = boss?.lm ?? this.world.findBuilding(spec.type === "smash" ? spec.kind : "castle", from.x, from.z - (this.stage === 0 ? 48 : 0));
      if (!lm) {
        this.marker.hide();
        return;
      }
      this.mission = this.newMission(lm, boss !== null);
      this.refreshMissionShape();
      if (this.stage > 0) {
        const at = this.standOffLie(lm.x, lm.z, from.x, from.z, false, true);
        if (at) this.liePos.set(at.x, at.y, at.z);
        this.world.streamAround(this.liePos.x, this.liePos.z, 64);
      }
      const away = Math.hypot(lm.x - this.liePos.x, lm.z - this.liePos.z);
      this.mission.plan = starPlan(away, false, boss !== null);
    }
    const m = this.mission as Mission | null;
    if (!m) return;
    this.placeBallAtLie(firstOfWorld);
    this.refreshMissionShape();
    this.clearMissionLane();
    this.aimAtMission();
    this.beginArrival();
    // what is new to do is said in words and stays until the first swing; a building is known by its picture
    const task = m.targets ? targetTask(m.targets.kind) : null;
    this.missionHud.intro(this.missionIcon(m), this.world.theme.id, m.lm.name, firstOfWorld || task !== null, task);
  }

  private newMission(lm: LandmarkInfo, boss: boolean): Mission {
    return {
      lm,
      boss,
      targets: null,
      tee: null,
      plan: { three: 1, two: 3 },
      shots: 0,
      counted: false,
      spent: 0,
      blocksAtShot: lm.remainingBlocks,
      touch: null,
      sinceTouch: 0,
      crumbled: false,
      won: null,
    };
  }

  /** Balloons, rings, a bullseye ... are put out on open land, with a tee of their own. */
  private startTargets(spec: Challenge & { type: "target" }, from: { x: number; z: number }): void {
    const kids = false;
    const reach = targetDistance(spec.kind, kids) + (spec.kind === "rings" ? (spec.count - 1) * (kids ? 9 : 16) : 0) + 6;
    const field = this.world.findField(from.x, from.z, reach);
    this.liePos.set(field.x, field.y, field.z);
    this.world.streamAround(field.x, field.z, 64);
    const ground = (x: number, z: number) => this.world.terrainVoxelHeight(x, z) * this.world.voxelSize;
    const gone: VoxelHit[] = [];
    this.world.clearLane(field.x, field.z, field.x + Math.sin(field.yaw) * (reach + 12), field.z - Math.cos(field.yaw) * (reach + 12), 15, gone);
    const targets = new TargetSet(spec.kind, spec.count, field, kids, ground);
    this.scene.add(targets.group);
    const at = targets.next();
    const lm: LandmarkInfo = {
      id: "targets",
      name: targetName(spec.kind),
      x: at.x,
      z: at.z,
      radius: 4,
      initialBlocks: targets.total,
      remainingBlocks: targets.total,
      demolished: false,
    };
    this.mission = { ...this.newMission(lm, false), targets, tee: { x: field.x, y: field.y, z: field.z }, plan: targetPlan(spec.kind, spec.count, kids) };
  }

  /** What is out of a challenge that is no building is taken in. */
  private endTargets(): void {
    this.arrivingParts.length = 0;
    this.arrivalAge = -1;
    this.mission?.targets?.dispose();
    this.targetWin = null;
  }

  private missionIcon(m: Mission): IconKind | undefined {
    return m.targets ? m.targets.kind : m.boss ? "boss" : m.lm.kind;
  }

  private missionLife(m: Mission): number {
    return m.targets ? m.targets.remaining / m.targets.total : lifeFraction(m.lm.initialBlocks, m.lm.remainingBlocks);
  }

  /** The ball's way since the last frame, against the challenge's things. */
  private sweepTargets(from: THREE.Vector3, to: THREE.Vector3): void {
    const m = this.mission;
    if (!m?.targets || m.won) return;
    if (m.targets.sweep(from, to) > 0) this.targetWasHit(m);
  }

  private landOnTarget(x: number, z: number): void {
    const m = this.mission;
    if (!m?.targets || m.won) return;
    if (m.targets.land(x, z)) this.targetWasHit(m);
  }

  private targetWasHit(m: Mission): void {
    const targets = m.targets;
    if (!targets) return;
    if (!m.counted) {
      m.counted = true;
      m.shots += 1;
    }
    if (!m.touch) {
      m.touch = this.ball.position.clone();
      this.ctx.reward?.({ hit: true });
    }
    m.crumbled = true; // (nothing here crumbles)
    m.lm.remainingBlocks = targets.remaining;
    this.missionHud.callout("hit", targets.kind === "balloons" ? L("PANG!", "POP!") : targets.kind === "rings" ? L("GENOM!", "THROUGH!") : L("TRÄFF!", "HIT!"));
    this.score += 40;
    // what was hit is looked at, from the tee's side: the ball flies on without the camera
    if ((targets.remaining <= 0 || targets.kind === "domino") && m.tee) {
      const x = m.lm.x;
      const z = m.lm.z;
      const y = this.world.groundHeight(x, z);
      this.collapseCam = { x, y: y + 2.5, z, top: y + 5, radius: targets.kind === "domino" ? 5 : 2.5, yaw: Math.atan2(m.tee.z - z, m.tee.x - x) - 0.2, age: 0 };
    }
    if (targets.remaining <= 0) {
      this.winMission();
      this.targetWin = targets.kind === "domino" ? 1.9 : 0.9;
      this.slowMo = Math.max(this.slowMo, 0.8);
      return;
    }
    this.refreshMissionShape();
    this.missionHud.setMission(this.missionView());
  }

  private updateTargets(dt: number, realDt: number): void {
    const m = this.mission;
    if (!m?.targets) return;
    m.targets.update(dt);
    for (const e of m.targets.takeEvents()) {
      const at = new THREE.Vector3(e.x, e.y, e.z);
      if (e.kind === "topple") {
        this.fx.burstSparks(at, 0xffffff, 5);
        this.camShake.kick(0.18);
        this.audio.blockHit();
        continue;
      }
      this.fx.burstConfetti(at, e.kind === "pop" ? 16 : 26);
      this.fx.spawnShockwave(at, e.kind === "cart" ? 0xffd21f : 0xffffff, 6);
      this.camShake.kick(0.3);
      if (e.kind === "pop") this.audio.explode();
      else if (e.kind === "cart") this.audio.collapse();
      else this.audio.sparkle();
    }
    if (this.targetWin === null) return;
    this.targetWin -= realDt;
    if (this.targetWin > 0) return;
    this.targetWin = null;
    this.fx.burstConfetti(new THREE.Vector3(m.lm.x, this.world.groundHeight(m.lm.x, m.lm.z) + 3, m.lm.z), 40);
    this.audio.cheer();
    this.showStars(m);
  }

  /** The stars of the challenge just finished, one after another; the game waits for them. */
  private showStars(m: Mission): void {
    if (!m.won) return;
    const title = m.boss ? L("BOSSEN BESEGRAD!", "BOSS BEATEN!") : m.targets ? L("KLART!", "DONE!") : L("RASERAD!", "SMASHED!");
    this.missionHud.ceremony(m.won.stars, m.lm.name, m.won.best, title);
    this.ceremonyTimer = 3.3;
    this.ceremonyAge = 0;
    this.ceremonyStars = m.won.stars;
    this.ceremonyDings = 0;
  }

  /** Every tree between the ball and the mission's building goes: nothing hides it, nothing stops the ball. */
  private clearMissionLane(): void {
    const shape = this.missionShape;
    if (!this.mission || !shape || this.mission.targets) return; // (the targets' field is cleared as they are put out)
    const gone: VoxelHit[] = [];
    this.world.clearLane(this.liePos.x, this.liePos.z, shape.centerX, shape.centerZ, shape.radius, gone);
  }

  /** The way to the mission's building is hidden or barred from here, by a hill or by another building. */
  private laneIsBarred(x: number, z: number): boolean {
    const shape = this.missionShape;
    if (!this.mission || !shape) return false;
    const view = this.world.lookAlongLane(this.mission.lm, x, z, shape.centerX, shape.centerZ, shape.radius);
    return view.building || view.hill > 0.8;
  }

  /** The world's boss comes up out of the ground, near a place. False when there is no room for it there. */
  private callBoss(near: { x: number; z: number }): boolean {
    this.boss = this.world.prepareBoss(near.x, near.z, bossName(this.world.theme.id));
    if (!this.boss) return false;
    const b = this.boss;
    this.mission = null;
    // the ball is out of the way until the boss stands; then the challenge is taken up (finishSettle)
    this.phase = "settle";
    this.settleTimer = 0;
    this.liePos.set(b.x + b.faceX * 27, b.baseY, b.z + b.faceZ * 27);
    this.placeBallAtLie(false);
    this.lastBallPos.copy(this.ball.position);
    this.bossRise = 0.9;
    this.marker.hide();
    this.beaconGroup.visible = false;
    this.missionHud.setMission(null);
    this.missionHud.callout("boss", L("BOSSEN VAKNAR!", "THE BOSS WAKES!"));
    this.ctx.setHint(L("Bossen vaknar: ", "The boss wakes: ") + b.lm.name + "!");
    this.audio.collapse();
    this.collapseCam = { x: b.x, y: (b.baseY + b.topY) / 2, z: b.z, top: b.baseY + 6, radius: 9, yaw: Math.atan2(b.faceZ, b.faceX) - 0.25, age: 0 };
    return true;
  }

  /** The boss comes up, a layer at a time. */
  private updateBossRise(dt: number): void {
    if (this.bossRise === null || !this.boss) return;
    this.bossRise -= dt;
    if (this.bossRise > 0) return;
    const b = this.boss;
    const more = this.world.raiseBossLayer();
    this.camShake.kick(0.35);
    this.fx.burstSparks(new THREE.Vector3(b.x + b.faceX * 5, b.baseY + 0.5, b.z + b.faceZ * 5), 0xd9c9a0, 14);
    this.audio.blockHit();
    if (more) {
      this.bossRise = 0.17;
      return;
    }
    this.bossRise = null;
    this.fx.spawnShockwave(new THREE.Vector3(b.x, b.baseY + 0.6, b.z), 0xff5a4a, 14);
    this.camShake.kick(0.9);
    this.audio.collapse();
  }

  // --- power balls -------------------------------------------------------------------------------

  /** The power balls as they lie on the tee and fly: big enough to be seen from the camera. */
  private buildPowerLooks(): void {
    const ball = (r: number, colour: number, glow = 0): THREE.Mesh => {
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(r, 20, 14),
        new THREE.MeshStandardMaterial({ color: colour, roughness: 0.35, metalness: 0.1, emissive: glow, emissiveIntensity: 0.6 }),
      );
      mesh.castShadow = true;
      return mesh;
    };
    const bomb = new THREE.Group();
    const body = ball(0.6, 0x20232e);
    body.position.y = 0.6;
    const fuse = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.4, 8), new THREE.MeshStandardMaterial({ color: 0xc08f4c }));
    fuse.position.y = 1.32;
    const spark = new THREE.Mesh(new THREE.OctahedronGeometry(0.2, 0), new THREE.MeshBasicMaterial({ color: 0xffb02e }));
    spark.position.y = 1.6;
    spark.name = "spark";
    bomb.add(body, fuse, spark);
    const giant = new THREE.Group();
    const big = ball(1, 0xffffff, 0x223344);
    big.position.y = 1;
    giant.add(big);
    const cluster = new THREE.Group();
    [0xff4a4a, 0xffd21f, 0x3aa0ff].forEach((colour, i) => {
      const one = ball(0.36, colour, colour);
      const a = (i / 3) * Math.PI * 2;
      one.position.set(Math.cos(a) * 0.55, 0.36, Math.sin(a) * 0.55);
      cluster.add(one);
    });
    this.powerLooks.set("bomb", bomb).set("giant", giant).set("cluster", cluster);
    for (const look of this.powerLooks.values()) {
      look.visible = false;
      this.powerGroup.add(look);
    }
  }

  private syncPowerLook(): void {
    const now = this.phase === "flight" ? this.shotPower : this.phase === "ready" && !this.mission?.targets ? this.power : null;
    for (const [id, look] of this.powerLooks) look.visible = id === now;
    if (!now) return;
    this.powerGroup.position.set(this.ball.position.x, this.ball.position.y - BALL_RADIUS, this.ball.position.z);
    this.powerGroup.rotation.y = this.clock * (now === "cluster" ? 5 : 1.2);
    const spark = this.powerLooks.get("bomb")?.getObjectByName("spark");
    if (spark) spark.scale.setScalar(1 + Math.sin(this.clock * 23) * 0.4);
  }

  /** The gold the shot knocked out is gathered; enough of it makes the next ball a power ball. */
  private gatherGold(): boolean {
    const won = this.goldThisShot;
    this.goldThisShot = 0;
    if (won <= 0 || this.power) return false;
    this.goldCount += won;
    if (this.goldCount < GOLD_FOR_POWER) return false;
    this.goldCount = 0;
    this.power = POWER_ORDER[this.powerTurn % POWER_ORDER.length];
    this.powerTurn += 1;
    return true;
  }

  /** The power ball has struck the mission's building: it goes off, and is spent. */
  private firePower(x: number, y: number, z: number): void {
    const kind = this.shotPower;
    const shape = this.missionShape;
    if (!kind || this.powerHit) return;
    this.powerHit = true;
    this.power = null;
    if (kind === "giant") {
      this.camShake.kick(0.9);
      this.fx.spawnShockwave(new THREE.Vector3(x, y, z), 0xffffff, 9);
      return;
    }
    this.bangs.push({ x, y, z, wait: 0.05 });
    if (kind === "cluster" && shape) {
      // the other two go to either side of the building, one after the other
      const ax = Math.cos(this.flightYaw);
      const az = Math.sin(this.flightYaw);
      const out = Math.min(5, shape.radius * 0.6);
      this.bangs.push({ x: shape.centerX - ax * out, y: y + 1.5, z: shape.centerZ - az * out, wait: 0.3 });
      this.bangs.push({ x: shape.centerX + ax * out, y: y + 1.5, z: shape.centerZ + az * out, wait: 0.55 });
    }
  }

  private updateBangs(dt: number): void {
    for (let i = this.bangs.length - 1; i >= 0; i--) {
      const b = this.bangs[i];
      b.wait -= dt;
      if (b.wait > 0) continue;
      this.bangs.splice(i, 1);
      this.hitScratch.length = 0;
      this.explodeAt(b.x, b.y, b.z);
      this.world.rebuildIfDirty();
      this.syncMissionDamage();
    }
  }

  /** Where the mission's building stands now: the arrow, the life bar and the rings on its dynamite follow it down. */
  private refreshMissionShape(): void {
    const m = this.mission;
    if (!m || m.won) {
      this.marker.hide();
      return;
    }
    if (m.targets) {
      const at = m.targets.next();
      m.lm.x = at.x;
      m.lm.z = at.z;
      const r = 3;
      this.missionShape = {
        count: 1, minX: at.x - r, maxX: at.x + r, minZ: at.z - r, maxZ: at.z + r,
        minY: at.topY - 3, maxY: at.topY, centerX: at.x, centerZ: at.z, radius: r, tnt: [],
      };
      this.marker.place(at.x, at.topY, at.z, [], this.liePos.x, this.liePos.z);
      this.marker.setLife(this.missionLife(m));
      this.missionBlocksShown = m.lm.remainingBlocks;
      return;
    }
    const shape = this.world.landmarkShape(m.lm);
    this.missionShape = shape;
    if (shape) {
      this.marker.place(shape.centerX, shape.maxY, shape.centerZ, shape.tnt, this.liePos.x, this.liePos.z);
    } else {
      // too far off to be loaded: the arrow stands where the building was built
      this.marker.place(m.lm.x, this.world.groundHeight(m.lm.x, m.lm.z) + 9, m.lm.z, [], this.liePos.x, this.liePos.z);
    }
    this.marker.setLife(lifeFraction(m.lm.initialBlocks, m.lm.remainingBlocks));
    this.missionBlocksShown = m.lm.remainingBlocks;
  }

  /** The aim is turned to the mission's building: to its dynamite if it has any, else to its tallest part. */
  private aimAtMission(): void {
    const m = this.mission;
    if (!m) return;
    const at = this.world.landmarkAimPoint(m.lm, this.liePos.x, this.liePos.z, this.liePos.y) ?? { x: m.lm.x, z: m.lm.z };
    this.aimAtWorldPoint(at.x, at.z);
    // the arrow and the rings say where; the line on the ground says which way a straight shot goes
    this.aimMarkerGroup.visible = false;
    this.aimIsMission = true;
    this.ctx.setHint(this.missionHint());
  }

  private missionHint(): string {
    const m = this.mission;
    if (!m) return "";
    if (m.targets) return targetTask(m.targets.kind);
    const metres = Math.round(Math.hypot(m.lm.x - this.liePos.x, m.lm.z - this.liePos.z));
    return (m.boss ? L("Besegra ", "Beat ") : L("Slå bollen på ", "Hit ")) + m.lm.name + " (" + metres + L(" m) – följ pilen!", " m) – follow the arrow!");
  }

  private missionView(): MissionView | null {
    const m = this.mission;
    if (!m || this.playMode !== "open") return null;
    const worldId = this.world.theme.id;
    return {
      id: worldId + ":" + this.world.round + ":" + this.stage,
      kind: this.missionIcon(m),
      worldId,
      name: m.lm.name,
      distanceM: Math.hypot(m.lm.x - this.liePos.x, m.lm.z - this.liePos.z),
      life: this.missionLife(m),
      starsInReach: starsInReach(m.spent, m.plan),
      ballsBeforeStarFalls: ballsBeforeStarFalls(m.spent, m.plan),
      totalStars: this.starBook.total(worldId),
      boss: m.boss,
      verb: m.targets ? targetVerb(m.targets.kind) : m.boss ? L("Boss", "Boss") : L("Riv", "Smash"),
      number: this.stage + 1,
      of: CHALLENGES_PER_WORLD,
      usesPower: !m.targets,
      gold: this.goldCount / GOLD_FOR_POWER,
      nextPower: POWER_ORDER[this.powerTurn % POWER_ORDER.length],
      power: this.power,
    };
  }

  /** The mission as the tests and the dev tools read it. */
  missionInfo(): { name: string; shots: number; life: number; starsInReach: number; won: boolean } | null {
    const m = this.mission;
    if (!m) return null;
    return {
      name: m.lm.name,
      shots: m.shots,
      life: this.missionLife(m),
      starsInReach: starsInReach(m.spent, m.plan),
      won: m.won !== null,
    };
  }

  /** The ball touches the mission's building (through it or off it). */
  private noteMissionTouch(x: number, y: number, z: number): void {
    const m = this.mission;
    if (!m || m.won) return;
    if (!m.touch) {
      if (!m.counted) {
        m.counted = true;
        m.shots += 1;
      }
      m.touch = new THREE.Vector3(x, y, z);
      this.ctx.reward?.({ hit: true });
      if (!this.boomCalled) this.missionHud.callout("hit", L("TRÄFF!", "HIT!"));
      this.firePower(x, y, z);
    }
    m.sinceTouch = 0;
  }

  /**
   * A ball that comes to rest inside the mission's building without having touched a block of it
   * (a pyramid and a castle are hollow, and their doors face the tee) counts as a hit all the same.
   */
  private noteMissionBallInside(x: number, y: number, z: number): void {
    const m = this.mission;
    if (!m || m.won || m.touch) return;
    const shape = this.world.landmarkShape(m.lm);
    if (!shape) return;
    const pad = this.world.voxelSize * 0.5;
    if (x < shape.minX - pad || x > shape.maxX + pad || z < shape.minZ - pad || z > shape.maxZ + pad) return;
    if (y > shape.maxY) return;
    this.noteMissionTouch(x, Math.max(y, shape.minY + this.world.voxelSize * 0.5), z);
  }

  /**
   * A building that has been hurt is shaky: a ball that sweeps close over it hits it too. (A worn
   * pyramid is a low heap, and good shots at it flew over one after another.)
   */
  private noteMissionSweep(x: number, y: number, z: number): void {
    const m = this.mission;
    const shape = this.missionShape;
    if (!m || m.won || m.touch || !shape || m.blocksAtShot >= m.lm.initialBlocks) return;
    if (x < shape.minX || x > shape.maxX || z < shape.minZ || z > shape.maxZ) return;
    if (y < shape.minY || y > shape.maxY + SWEEP_M) return;
    this.noteMissionTouch(x, Math.min(y, shape.maxY), z);
  }

  /** The life bar and the card follow the blocks as they go. */
  private syncMissionDamage(): void {
    const m = this.mission;
    if (!m || m.targets || m.lm.remainingBlocks === this.missionBlocksShown) return;
    this.refreshMissionShape();
    this.missionHud.setMission(this.missionView());
  }

  /**
   * The wall crumbles round the place the ball struck, until the shot has cost the building what
   * a clean hit always costs it (guaranteedDamage). A shot that did more by itself adds nothing.
   */
  private crumbleMission(): void {
    const m = this.mission;
    if (!m || !m.touch || m.crumbled) return;
    m.crumbled = true;
    const lm = m.lm;
    if (lm.demolished) return;
    const owed = guaranteedDamage(lm.initialBlocks, partyAssistance("shooter"), m.boss, this.powerHit) - (m.blocksAtShot - lm.remainingBlocks);
    if (owed <= 0) return;
    this.hitScratch.length = 0;
    const demolished: LandmarkInfo[] = [];
    const res = this.world.crumbleLandmark(lm, m.touch.x, m.touch.y, m.touch.z, owed, this.hitScratch, demolished);
    if (res.removed === 0) return;
    this.shotSolids += res.removed;
    this.shotCollapsed += res.removed;
    this.shotBonus += res.bonus;
    this.goldThisShot += res.bonus;
    this.destroyedCount += res.removed;
    this.score += res.removed * 2 + res.bonus * 12;
    this.markDestroyed(res.removed);
    this.spawnHits(m.touch.x, m.touch.z, false, 26);
    this.camShake.kick(0.4);
    this.audio.collapse();
    this.celebrateLandmarks(demolished);
    this.world.rebuildIfDirty();
    this.syncMissionDamage();
  }

  /** The mission's building has come down: its stars are counted and written in the book. */
  private winMission(): void {
    const m = this.mission;
    if (!m || m.won) return;
    const stars = starsFor(Math.max(1, m.shots), m.plan);
    const best = this.starBook.record(this.world.theme.id, "c" + this.stage, stars);
    m.won = { stars, best };
    this.missionsDone += 1;
    this.missionStars += stars;
    this.score += stars * 50;
    this.ctx.reward?.({ coins: m.boss ? stars * 3 : stars, hit: true });
    this.marker.setLife(0);
    this.marker.hide();
    this.missionHud.setMission(this.missionView());
  }

  /** A building that has lost its hold starts to come down, and the game slows to watch it. */
  private beginCollapse(lm: LandmarkInfo): void {
    if (this.collapses.some((c) => c.lm === lm)) return;
    const shape = this.world.landmarkShape(lm);
    const x = shape?.centerX ?? lm.x;
    const z = shape?.centerZ ?? lm.z;
    const baseY = this.world.groundHeight(x, z);
    this.collapses.push({ lm, x, z, baseY, wait: 0.2, boomed: false });
    this.fx.spawnShockwave(new THREE.Vector3(x, baseY + 0.6, z), 0xffe45e, 9.5);
    this.camShake.kick(0.75);
    this.audio.collapse();
    this.slowMo = Math.max(this.slowMo, 1.6);
    if (!this.collapseCam && shape) {
      const top = shape.maxY;
      this.collapseCam = {
        x,
        y: (baseY + top) / 2,
        z,
        top,
        radius: shape.radius,
        // watched from the side the shot came from
        yaw: Math.atan2(this.shotTeeCamPos.z - z, this.shotTeeCamPos.x - x),
        age: 0,
      };
    }
  }

  /** The buildings that are coming down lose their top layer, one after another, until nothing stands. */
  private updateCollapses(dt: number): void {
    for (let i = this.collapses.length - 1; i >= 0; i--) {
      const c = this.collapses[i];
      c.wait -= dt;
      if (c.wait > 0) continue;
      c.wait = 0.085;
      this.hitScratch.length = 0;
      const fell = this.world.collapseLandmarkTop(c.lm, 1, this.hitScratch);
      if (fell === 0) {
        this.collapses.splice(i, 1);
        this.endCollapse(c);
        continue;
      }
      this.shotSolids += fell;
      this.shotCollapsed += fell;
      this.destroyedCount += fell;
      this.score += fell * 2;
      this.markDestroyed(fell);
      let layerY = c.baseY;
      for (const hit of this.hitScratch) {
        layerY = hit.y;
        if (hit.id === Block.GOLD || hit.id === Block.CRYSTAL) this.goldThisShot += 1;
        // dynamite in a falling building goes off as it falls (for show: the building is coming down anyway)
        if (hit.id === Block.TNT) {
          this.spawnBurst(hit.x, hit.y, hit.z, 4.2);
          this.fx.burstSparks(new THREE.Vector3(hit.x, hit.y + 0.6, hit.z), 0xff8822, 18);
          if (!c.boomed) {
            c.boomed = true;
            this.audio.explode();
            this.camShake.kick(0.6);
          }
        }
      }
      this.spawnHits(c.x, c.z, false, 16, true);
      this.fx.burstSparks(new THREE.Vector3(c.x, layerY, c.z), 0xe8e2d0, 8);
      this.camShake.kick(0.2);
      if (this.hitSoundCooldown <= 0) {
        this.audio.blockHit();
        this.hitSoundCooldown = 0.12;
      }
      this.world.rebuildIfDirty();
    }
  }

  /** Nothing of the building stands: confetti, and for the mission's building its stars. */
  private endCollapse(c: Collapse): void {
    this.fx.burstConfetti(new THREE.Vector3(c.x, c.baseY + 3.2, c.z), 40);
    this.fx.spawnShockwave(new THREE.Vector3(c.x, c.baseY + 0.4, c.z), 0xffffff, 12);
    this.audio.cheer();
    const m = this.mission;
    if (m && m.lm === c.lm && m.won) {
      this.showStars(m);
    }
  }

  /** The camera while a building comes down: on the building, from where the shot was struck, drifting round it. */
  private updateCollapseCam(realDt: number): void {
    const cam = this.collapseCam;
    if (!cam) return;
    cam.age += realDt;
    const busy = this.collapses.length > 0 || this.bossRise !== null || this.targetWin !== null;
    // (a beaten boss is looked at until the blocks close: there is no next shot here to turn to)
    const leaving = this.travel !== null || (this.mission?.boss === true && this.mission.won !== null);
    if (!busy && !leaving && cam.age > 1.2 && this.ceremonyTimer < 1.6) {
      this.collapseCam = null;
      return;
    }
    const yaw = cam.yaw + cam.age * 0.16;
    const back = cam.radius * 1.5 + 15;
    this.collapseCamGoal.set(cam.x + Math.cos(yaw) * back, Math.max(cam.top + 3, cam.y + 7), cam.z + Math.sin(yaw) * back);
    const ground = this.world.groundHeight(this.collapseCamGoal.x, this.collapseCamGoal.z);
    this.collapseCamGoal.y = Math.max(this.collapseCamGoal.y, ground + 4);
    this.collapseCamLook.set(cam.x, cam.y, cam.z);
    this.camera.position.lerp(this.collapseCamGoal, 1 - Math.exp(-2.6 * realDt));
    this.lookTarget.lerp(this.collapseCamLook, 1 - Math.exp(-5 * realDt));
    this.camera.lookAt(this.lookTarget);
  }

  /** True while a building is coming down or its stars are on the screen: the next shot waits. */
  private celebrating(): boolean {
    return this.collapses.length > 0 || this.ceremonyTimer > 0 || this.bossRise !== null || this.bangs.length > 0 || this.travel !== null || this.targetWin !== null;
  }

  /**
   * A ball that came to rest right by the mission's building, or that went past it, is set down a
   * little way out from it on the side it was struck from: there the whole building, its arrow and
   * its life bar are in view and the next swing has room to fly, and nobody has to play back the
   * way they came. A ball that fell short is played from where it lies.
   *
   * @param mayHavePassed false for a building that has only now become the mission (the ball was
   *   not struck at it, so it cannot have gone past it)
   */
  private standOffLie(x: number, z: number, fromX: number, fromZ: number, mayHavePassed: boolean, needsView: boolean): { x: number; y: number; z: number } | null {
    const m = this.mission;
    if (!m) return null;
    const cx = this.missionShape?.centerX ?? m.lm.x;
    const cz = this.missionShape?.centerZ ?? m.lm.z;
    const radius = this.missionShape?.radius ?? 6;
    const kids = partyAssistance("shooter");
    const rule = standOff(kids);
    let dx = fromX - cx;
    let dz = fromZ - cz;
    const cameFromSomewhere = Math.hypot(dx, dz) >= 1;
    const away = Math.hypot(x - cx, z - cz);
    const near = away < radius + rule.near;
    const passed = mayHavePassed && cameFromSomewhere && (x - cx) * dx + (z - cz) * dz < 0;
    // A child's ball that got no nearer the building (it rolled into a hillside, or off to one
    // side) is carried there: a child who cannot yet lift the ball is not left in a hollow.
    const stuck = kids && mayHavePassed && away > Math.hypot(dx, dz) - STUCK_GAIN_M && away > radius + rule.out;
    // and a ball that lies where the building cannot be seen or reached is carried to where it can
    // (a boss is met face to face)
    const b = m.boss ? this.boss : null;
    const besideFace = b !== null && away > 0.01 && ((x - cx) * b.faceX + (z - cz) * b.faceZ) / away < 0.8;
    const land = this.world.terrainVoxelHeight(x, z) * this.world.voxelSize;
    const inPit = this.world.groundHeight(x, z) < land - 0.1;
    const barred = needsView && (besideFace || inPit || this.laneIsBarred(x, z));
    if (!near && !passed && !stuck && !barred) return null;
    if (!cameFromSomewhere) {
      dx = x - cx;
      dz = z - cz;
    }
    let len = Math.hypot(dx, dz);
    if (len < 0.01) {
      dx = 0;
      dz = 1;
      len = 1;
    }
    // The side it was struck from first (a boss: before its face), then round the building both
    // ways, and farther out: the first place that is level with the building's foot (a ball struck
    // from above flies over a low building), with no hill and no other building between, beside or
    // close behind. Trees do not count: clearMissionLane takes them away.
    const baseY = this.missionShape?.minY ?? this.world.landmarkGroundY(m.lm);
    const yaw0 = m.boss && this.boss ? Math.atan2(this.boss.faceZ, this.boss.faceX) : Math.atan2(dz, dx);
    const turns = m.boss
      ? [0, 0.3, -0.3, 0.6, -0.6, 0.9, -0.9]
      : [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.6, -1.6, 2, -2, 2.4, -2.4, 2.8, -2.8];
    let best: { x: number; y: number; z: number } | null = null;
    let bestCost = Infinity;
    for (const farther of [0, 6, 13]) {
      const out = radius + rule.out + farther;
      for (const turn of turns) {
        const yaw = yaw0 + turn;
        const lie = this.world.findSafeLie(cx + Math.cos(yaw) * out, cz + Math.sin(yaw) * out);
        const off = Math.hypot(lie.x - cx, lie.z - cz);
        if (off < radius + rule.near * 0.8 || off > out + 10) continue;
        // on the land itself, not on a roof or the crown of a tree, nor down in a crater
        const land = this.world.terrainVoxelHeight(lie.x, lie.z) * this.world.voxelSize;
        if (Math.abs(lie.y - land) > 0.1) continue;
        const view = this.world.lookAlongLane(m.lm, lie.x, lie.z, cx, cz, radius);
        const above = lie.y - baseY;
        const step = above > 1.6 ? above - 1.6 : above < -3.1 ? -3.1 - above : 0;
        const cost = (view.building ? 40 : 0) + view.hill * 12 + step * 6 + Math.abs(turn) * 0.8 + farther * 0.12;
        if (cost < bestCost) {
          bestCost = cost;
          best = { x: lie.x, y: lie.y, z: lie.z };
        }
      }
      if (bestCost < 5) break;
    }
    return best;
  }

  /** click-to-aim: plain click aims without firing; Shift+click plays the ball to the spot (clickTarget). */
  onCanvasPointer(event: PointerEvent): boolean {
    if (this.phase !== "ready") return true;
    if (this.arrivalAge >= 0 && !event.shiftKey) { this.finishArrival(); return true; }
    if (event.shiftKey) return false; // Game.ts asks clickTarget and plays the shot

    const el = event.currentTarget instanceof HTMLElement ? event.currentTarget : this.ctx.renderer?.domElement;
    const rect = el?.getBoundingClientRect?.() ?? { left: 0, top: 0, width: window.innerWidth || 1280, height: window.innerHeight || 720 };
    if (rect.width <= 0 || rect.height <= 0) return true;

    this.ndc.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.ndc.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

    this.camera.updateMatrixWorld();
    this.raycaster.setFromCamera(this.ndc, this.camera);

    // 1. Try raycasting directly against loaded 3D voxel structures & terrain
    const hits = this.raycaster.intersectObjects(this.world.group.children, false);
    if (hits.length > 0 && hits[0].distance > 3.5) {
      const p = hits[0].point;
      this.aimAtWorldPoint(p.x, p.z);
      return true;
    }

    // 2. Fallback: intersect ground plane at current lie elevation
    this.aimPlane.constant = -this.liePos.y;
    const hitGround = this.raycaster.ray.intersectPlane(this.aimPlane, this.aimPlaneHit);
    if (hitGround && this.aimPlaneHit.distanceTo(this.liePos) > 3.5) {
      this.aimAtWorldPoint(this.aimPlaneHit.x, this.aimPlaneHit.z);
      return true;
    }

    // 3. Horizon click: project 110 m horizontally along the clicked ray
    const dir = this.raycaster.ray.direction;
    const horiz = Math.hypot(dir.x, dir.z);
    if (horiz > 1e-4) {
      const tx = this.liePos.x + (dir.x / horiz) * 110;
      const tz = this.liePos.z + (dir.z / horiz) * 110;
      this.aimAtWorldPoint(tx, tz);
    }
    return true;
  }

  /** Shift + click: the block, the thing to hit or the ground under the mouse is where the ball goes. */
  clickTarget(event: PointerEvent): ClickSpot | null {
    if (this.phase !== "ready") return null;
    const land = (x: number, z: number): number => this.landTop(x, z);
    const mission = this.mission;
    const wasMission = this.aimIsMission;
    const ray = pointerRay(event, this.camera);
    const things = mission?.targets ? firstSeen(ray, [mission.targets.group]) : undefined;
    const block = ray.intersectObjects(this.world.group.children, false).find((h) => h.distance > 3.5);
    const hit = things && (!block || things.distance < block.distance) ? things : block;
    let spot: ClickSpot;
    if (hit) {
      const p = hit.point;
      // the top of something is lain on; its side is struck
      const side = hit === things || (hit.face !== null && hit.face !== undefined && hit.face.normal.y < 0.5);
      const q = p.clone().addScaledVector(ray.ray.direction, 0.1);
      const v = this.world.worldToVoxel(q.x, q.y, q.z);
      const step = q.y < land(q.x, q.z) && this.world.landmarkAt(v.ix, v.iy, v.iz) === null;
      if (hit === block && side && step) spot = { x: q.x, y: land(q.x, q.z) + BALL_RADIUS, z: q.z }; // the side of a step in the land
      else if (side) spot = { x: p.x, y: p.y, z: p.z };
      else spot = { x: p.x, y: Math.max(0, this.world.surfaceBelow(p.x, p.y + 0.1, p.z)) + BALL_RADIUS, z: p.z };
    } else {
      spot = groundUnderPointer(event, this.camera, this.liePos, { ground: land, reach: 220 });
      spot.y += BALL_RADIUS;
    }
    // (never outside the world, nor farther than a ball can be sent)
    const dist = Math.hypot(spot.x - this.liePos.x, spot.z - this.liePos.z);
    const keep = dist > 220 ? 220 / dist : 1;
    const limited = clampAlongShot(
      { x: this.liePos.x + (spot.x - this.liePos.x) * keep, z: this.liePos.z + (spot.z - this.liePos.z) * keep },
      this.liePos,
      { minX: this.world.minX + 2, maxX: this.world.maxX - 2, minZ: this.world.minZ + 2, maxZ: this.world.maxZ - 2 },
    );
    const x = limited.x, z = limited.z;
    if (x !== spot.x || z !== spot.z) spot = { x, y: land(x, z) + BALL_RADIUS, z };
    this.aimAtWorldPoint(spot.x, spot.z);
    // a ball sent at the mission counts as one, wherever on it the mouse was; elsewhere it is a walk in the world
    if (mission && wasMission) {
      const away = Math.hypot(mission.lm.x - this.liePos.x, mission.lm.z - this.liePos.z);
      this.aimIsMission = Math.hypot(spot.x - mission.lm.x, spot.z - mission.lm.z) < Math.max(26, away * 0.35);
    }
    return spot;
  }

  aimAtWorldPoint(x: number, z: number): { yaw: number; distanceM: number } {
    const dx = x - this.liePos.x;
    const dz = z - this.liePos.z;
    const dist = clamp(Math.hypot(dx, dz), 6, 220);
    let yaw = Math.atan2(dx, -dz);
    if (this.playMode === "range") {
      yaw = clamp(yaw, -0.68, 0.68);
    }
    this.aimYaw = yaw;

    const tx = this.liePos.x + Math.sin(yaw) * dist;
    const tz = this.liePos.z - Math.cos(yaw) * dist;
    const ty = this.world.groundHeight(tx, tz);

    this.aimTargetPos = new THREE.Vector3(tx, ty, tz);
    this.aimDistanceM = dist;
    this.aimMarkerGroup.position.set(tx, ty + 0.14, tz);
    this.aimMarkerGroup.visible = true;
    this.aimIsMission = false;

    // Update subtle ground aim line from ball to clicked target
    const pts: THREE.Vector3[] = [];
    const segs = 12;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const lx = this.liePos.x + (tx - this.liePos.x) * t;
      const lz = this.liePos.z + (tz - this.liePos.z) * t;
      const ly = this.world.groundHeight(lx, lz) + 0.22;
      pts.push(new THREE.Vector3(lx, ly, lz));
    }
    this.aimLineGeo.setFromPoints(pts);
    this.aimLine.visible = true;

    // Check if aiming near a landmark for extra helpful feedback
    let nearName = "";
    for (const lm of this.world.landmarks) {
      if (!lm.demolished && Math.hypot(lm.x - tx, lm.z - tz) < 22) {
        nearName = " · " + lm.name;
        break;
      }
    }
    this.ctx.setHint(L("Sikte: ", "Aim: ") + Math.round(dist) + " m" + nearName + L(" · Slå eller Shift+klick för testslag", " · Swing or Shift+click for test shot"));
    this.syncHud();
    return { yaw, distanceM: dist };
  }

  private clearAimMarker(): void {
    this.aimTargetPos = null;
    this.aimDistanceM = null;
    this.aimMarkerGroup.visible = false;
    this.aimLine.visible = false;
  }

  private resetLieToSpawn(snapCamera: boolean): void {
    const gy = this.world.groundHeight(this.world.spawnX, this.world.spawnZ);
    this.liePos.set(this.world.spawnX, gy, this.world.spawnZ);
    this.aimYaw = 0;
    this.flightYaw = 0;
    this.placeBallAtLie(snapCamera);
  }

  private placeBallAtLie(snapCamera: boolean): void {
    this.ballState = null;
    const x = this.liePos.x;
    const z = this.liePos.z;
    const ground = Math.max(0, this.world.groundHeight(x, z));
    this.liePos.y = ground;

    this.tee.position.set(x, ground, z);
    this.teeMat.position.set(x, ground + 0.02, z);
    this.readyRing.position.set(x, ground + 0.03, z);
    this.tee.visible = true;
    this.teeMat.visible = this.playMode === "open";
    this.readyRing.visible = true;
    this.ball.position.set(x, ground + BALL_RADIUS, z);
    this.ball.visible = true;
    this.trail.clear();
    this.syncSunToLie();

    const { camPos, lookAt } = this.computeReadyCamera();
    if (snapCamera) {
      this.camera.position.copy(camPos);
      this.lookTarget.copy(lookAt);
      this.camera.lookAt(lookAt);
    }
    this.updateBeacon();
    this.syncHud();
  }

  private computeReadyCamera(): { camPos: THREE.Vector3; lookAt: THREE.Vector3 } {
    const fwdX = Math.sin(this.aimYaw);
    const fwdZ = -Math.cos(this.aimYaw);
    const isOpen = this.playMode === "open";
    const distBack = isOpen ? 17.5 : 14.5;
    const camHeight = isOpen ? 8.0 : 5.8;
    const lookDist = isOpen ? 44 : 68;
    let lookHeight = isOpen ? 2.8 : 4.4;
    // with the mission's building near, the eye is lifted to it: the building, its life bar and its arrow are all in view
    const shape = this.mission && !this.mission.won ? this.missionShape : null;
    if (shape) {
      const away = Math.hypot(shape.centerX - this.liePos.x, shape.centerZ - this.liePos.z);
      const nearness = clamp((90 - away) / 50, 0, 1);
      lookHeight += nearness * clamp((shape.maxY - this.liePos.y) * 0.55 - 1, 0, 7);
    }
    const baseY = Math.max(this.liePos.y, this.world.teeSurface * this.world.voxelSize);
    const camX = this.liePos.x - fwdX * distBack;
    const camZ = this.liePos.z - fwdZ * distBack;
    const camObstructionY = isOpen ? this.world.groundHeight(camX, camZ) + 3.0 : 0;
    const camPos = new THREE.Vector3(
      camX,
      Math.max(baseY + camHeight, camObstructionY),
      camZ,
    );
    const lookAt = new THREE.Vector3(
      this.liePos.x + fwdX * lookDist,
      baseY + lookHeight,
      this.liePos.z + fwdZ * lookDist,
    );
    return { camPos, lookAt };
  }

  private updateBeacon(): void {
    if (this.playMode !== "open") {
      this.beaconGroup.visible = false;
      return;
    }
    const lm = this.mission ? this.mission.lm : this.world.nearestIntactLandmark(this.liePos.x, this.liePos.z)?.landmark;
    // (the beam would stand right in the middle of a ring or a bullseye: there the arrow is enough)
    if (!lm || lm.demolished || this.mission?.targets) {
      this.beaconGroup.visible = false;
      return;
    }
    const bx = this.mission && this.missionShape ? this.missionShape.centerX : lm.x;
    const bz = this.mission && this.missionShape ? this.missionShape.centerZ : lm.z;
    const gy = this.world.groundHeight(bx, bz);
    this.beaconGroup.position.set(bx, gy, bz);
    this.beaconGroup.visible = true;
    // the mission's arrow stands where the beam's crown would
    const crown = this.beaconGroup.getObjectByName("crown");
    if (crown) crown.visible = !this.mission;
  }

  private syncHud(): void {
    const nearest = this.world.nearestIntactLandmark(this.liePos.x, this.liePos.z);
    this.missionHud.setMission(this.missionView());
    this.hud.sync(this.playMode, this.world.theme.id, {
      visible: this.playMode === "open" && nearest !== null && !this.mission,
      landmarkName: nearest?.landmark.name ?? "",
      distanceM: nearest?.distance ?? 0,
      demolished: this.world.demolishedCount(),
      total: this.world.discoveredLandmarkCount(),
      blocksDestroyed: this.destroyedCount,
      aimDistanceM: this.aimDistanceM,
      worldSizeM: this.world.totalWorldSizeM,
    });
  }

  private clearFx(): void {
    this.debris.length = 0;
    this.bursts.length = 0;
    this.walls.length = 0;
    this.debrisMesh.count = 0;
    this.burstMesh.count = 0;
    this.wallMesh.count = 0;
    this.shake = 0;
    this.collapses.length = 0;
    this.travel = null;
    this.bangs.length = 0;
    this.shotPower = null;
    this.targetWin = null;
    this.travelTo = null;
    this.boss = null;
    this.bossRise = null;
    this.collapseCam = null;
    this.slowMo = 0;
    this.ceremonyTimer = 0;
    this.missionHud.clear();
  }

  getBallPosition(): THREE.Vector3 {
    return this.ball.position.clone();
  }

  getLastShotMetrics(): { solids: number; collapsed: number; tnt: number; bounces: number } {
    return {
      solids: this.shotSolids,
      collapsed: this.shotCollapsed,
      tnt: this.shotTnt,
      bounces: this.shotBounces,
    };
  }

  gates(): { ready: boolean; shot: boolean } {
    const open = this.phase === "ready" && !this.book.isOpen;
    return { ready: open, shot: open };
  }

  onBallReady(_event: BallReadyEvent): void {
    if (this.phase !== "ready") return;
    if (this.mission) {
      this.ctx.setHint(this.missionHint());
      return;
    }
    if (this.playMode === "open") {
      const nearest = this.world.nearestIntactLandmark(this.liePos.x, this.liePos.z);
      if (nearest) {
        this.ctx.setHint(
          L("Sikta mot ", "Aim at ") +
            nearest.landmark.name +
            " (" +
            Math.round(nearest.distance) +
            L(" m) · Klicka för att rikta om!", " m) · Click to re-aim!"),
        );
        return;
      }
    }
    this.ctx.setHint(this.world.theme.name + L(": Klicka för att sikta · Shift+klick: testslag!", ": Click to aim · Shift+click: test shot!"));
  }

  onImpact(): void {
    if (this.phase === "ready") this.audio.hit();
  }

  onShot(event: ShotEvent): void {
    if (this.phase !== "ready") return;
    this.finishArrival();
    this.shotsOnStructure += 1;
    this.shotSolids = 0;
    this.shotFluid = 0;
    this.shotCollapsed = 0;
    this.shotTnt = 0;
    this.shotBonus = 0;
    this.shotBounces = 0;
    this.shotDemolishedNames = [];
    this.hitSoundCooldown = 0;
    this.boomCalled = false;
    this.missionHud.hideIntro();
    const m = this.mission;
    this.shotAtMission = m !== null && this.aimIsMission;
    this.shotPower = m && !m.targets ? this.power : null;
    this.powerHit = false;
    this.goldThisShot = 0;
    if (m) {
      m.counted = this.shotAtMission;
      m.targets?.begin();
      if (m.counted) m.shots += 1;
      m.blocksAtShot = m.lm.remainingBlocks;
      if (m.boss) m.lm.guard = bossGuard(m.lm.initialBlocks, m.lm.remainingBlocks);
      m.touch = null;
      m.sinceTouch = 0;
      m.crumbled = false;
    }

    this.tee.visible = false;
    this.teeMat.visible = false;
    this.readyRing.visible = false;
    this.aimMarkerGroup.visible = false;
    this.aimLine.visible = false;
    this.trail.clear();

    const ground = this.world.groundHeight(this.liePos.x, this.liePos.z);
    const startY = ground + BALL_RADIUS;
    const click = event.landAt ? this.planClick({ x: this.liePos.x, y: startY, z: this.liePos.z }, event.landAt) : null;
    this.roll = click?.roll ?? null;
    this.brake = null;
    this.clickedAt = event.landAt ?? null;
    if (click && !click.roll && event.landAt) {
      const { x, y, z } = event.landAt;
      const v = this.world.worldToVoxel(x + Math.sin(click.launch.direction) * 0.1, y, z - Math.cos(click.launch.direction) * 0.1);
      // (a building is to be gone into; a tree catches the ball)
      this.brake = { dist: Math.hypot(x - this.liePos.x, z - this.liePos.z), rate: this.world.landmarkAt(v.ix, v.iy, v.iz) ? 2.2 : 7 };
    }
    const launch = click?.launch ?? launchFromShot(event);
    this.blastPower = clamp(launch.ballSpeedMs / 58, 0.18, 1);
    this.fluidRadius = 1.5 + this.blastPower * 1.4;

    // Real golf shots always launch relative to the player's chosen aimYaw!
    const worldDir = click ? launch.direction : this.aimYaw + clamp(launch.direction, -0.85, 0.85);
    this.flightYaw = worldDir;

    this.ballState = click?.ball ?? createBallState(
      { x: this.liePos.x, y: startY, z: this.liePos.z },
      clamp(launch.ballSpeedMs, 7, 74),
      clamp(launch.launchAngle, 0.02, 0.62),
      worldDir,
      launch.backspinRpm,
      launch.sidespinRpm,
    );
    this.lastBallPos.set(this.liePos.x, startY, this.liePos.z);
    this.followTracker.reset();
    this.shotTeeCamPos.copy(this.computeReadyCamera().camPos);
    this.phase = "flight";
    this.flightTimer = 0;
    this.hasLanded = false;
    this.audio.whoosh();

    const modeTag = this.playMode === "open" ? L("Öppen värld", "Open world") : "Range";
    this.lastStats = {
      shotLabel: modeTag + " · " + this.world.theme.shortName + L(" · Slag ", " · Shot ") + this.shotsOnStructure,
      measured: event.totalDistance !== undefined,
      distanceM: event.totalDistance ?? Math.round(launch.ballSpeedMs * 2.1),
      ballSpeedMs: launch.ballSpeedMs,
      launchAngleDeg: (launch.launchAngle * 180) / Math.PI,
      scoreLabel: L("Poäng", "Score"),
      scoreValue: String(this.score),
    };
    this.ctx.showStats(this.lastStats);
  }

  /** The top of the land itself at a point, whatever is built or grows on it. */
  private landTop(x: number, z: number): number {
    // (the land is laid block by block: its height is that of the middle of the block)
    const v = this.world.worldToVoxel(x, 0, z);
    const c = this.world.voxelCenter(v.ix, v.iy, v.iz);
    return Math.max(0, this.world.terrainVoxelHeight(c.x, c.z) * this.world.voxelSize);
  }

  /** The strike for a clicked spot: through it if it is up on something, else to rest on it. */
  private planClick(from: ClickSpot, to: ClickSpot): ReturnType<typeof planToRest> {
    const lies = Math.max(0, this.world.surfaceBelow(to.x, to.y, to.z)) + BALL_RADIUS;
    const vs = this.world.voxelSize;
    const blocked = (p: ClickSpot): boolean => {
      if (Math.hypot(p.x - from.x, p.z - from.z) < 2.6 * vs) return false;
      const v = this.world.worldToVoxel(p.x, p.y, p.z);
      const id = this.world.get(v.ix, v.iy, v.iz);
      return id !== Block.AIR && !this.world.isFluid(id);
    };
    if (to.y > lies + 0.2) return planThrough(from, to, 42, { blocked });
    return planToRest(from, to, { groundAt: (x, z) => this.landTop(x, z) + BALL_RADIUS, blocked });
  }

  private celebrateLandmarks(demolished: LandmarkInfo[]): void {
    for (const lm of demolished) {
      this.shotDemolishedNames.push(lm.name);
      this.score += 120;
      if (this.mission?.lm === lm) this.winMission();
      // what is left of it comes down, and the cheer is kept until it has (endCollapse)
      this.beginCollapse(lm);
    }
  }

  private bounceOffVoxel(
    prevX: number,
    prevY: number,
    prevZ: number,
    voxelCenter: { x: number; y: number; z: number },
  ): void {
    if (!this.ballState) return;
    this.roll = null;
    const dx = prevX - voxelCenter.x;
    const dy = prevY - voxelCenter.y;
    const dz = prevZ - voxelCenter.z;
    const ax = Math.abs(dx);
    const ay = Math.abs(dy);
    const az = Math.abs(dz);
    const restitution = 0.48;
    const tangentKeep = 0.88;

    if (ax >= az && ax >= ay * 0.85) {
      this.ballState.vel.x = Math.sign(dx || -this.ballState.vel.x || 1) * Math.abs(this.ballState.vel.x) * restitution;
      this.ballState.vel.z *= tangentKeep;
    } else if (az >= ax && az >= ay * 0.85) {
      this.ballState.vel.z = Math.sign(dz || -this.ballState.vel.z || 1) * Math.abs(this.ballState.vel.z) * restitution;
      this.ballState.vel.x *= tangentKeep;
    } else {
      this.ballState.vel.y = Math.sign(dy || 1) * Math.abs(this.ballState.vel.y) * restitution;
      this.ballState.vel.x *= tangentKeep;
      this.ballState.vel.z *= tangentKeep;
    }

    this.ballState.pos.x = prevX;
    this.ballState.pos.y = prevY;
    this.ballState.pos.z = prevZ;
    this.shotBounces += 1;

    if (this.hitSoundCooldown <= 0) {
      this.audio.blockHit();
      this.hitSoundCooldown = 0.08;
    }
    this.fx.burstSparks(new THREE.Vector3(prevX, prevY, prevZ), 0xffe8a3, 5);
  }

  private carveAlong(from: THREE.Vector3, to: THREE.Vector3): void {
    if (!this.ballState) return;
    const dist = from.distanceTo(to);
    const vs = this.world.voxelSize;
    const stepSize = 0.35 * vs;
    const steps = Math.max(1, Math.ceil(dist / stepSize));
    const safePos = { x: this.liePos.x, z: this.liePos.z };
    // Tight, ball-sized horizontal collision radius (clean hole, no missile plowing!)
    const giant = this.shotPower === "giant";
    // (a giant ball sweeps a wide way through a building; it goes through stone as through leaves)
    const hitRadius = (giant ? 1.9 : 0.62) * vs;
    const hitR2 = hitRadius * hitRadius;
    const fluidR2 = this.fluidRadius * this.fluidRadius;

    let prevX = from.x;
    let prevY = from.y;
    let prevZ = from.z;

    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const x = from.x + (to.x - from.x) * t;
      const y = from.y + (to.y - from.y) * t;
      const z = from.z + (to.z - from.z) * t;

      const vel = this.ballState.vel;
      let horizSpeed = Math.hypot(vel.x, vel.z);
      const totalSpeed = Math.hypot(vel.x, vel.y, vel.z);
      if (totalSpeed < 0.2) break;

      const searchR = Math.max(hitRadius, horizSpeed > 6 ? this.fluidRadius : hitRadius);
      const minV = this.world.worldToVoxel(x - searchR, y - BALL_RADIUS, z - searchR);
      const maxV = this.world.worldToVoxel(x + searchR, y + 0.55 * vs, z + searchR);
      const ix0 = this.playMode === "open" ? minV.ix : Math.max(0, minV.ix);
      const ix1 = this.playMode === "open" ? maxV.ix : Math.min(this.world.width - 1, maxV.ix);
      const iy0 = Math.max(1, minV.iy);
      const iy1 = Math.min(this.world.height - 1, maxV.iy);
      const iz0 = this.playMode === "open" ? minV.iz : Math.max(0, minV.iz);
      const iz1 = this.playMode === "open" ? maxV.iz : Math.min(this.world.depth - 1, maxV.iz);

      type Candidate = {
        ix: number;
        iy: number;
        iz: number;
        id: BlockId;
        cx: number;
        cy: number;
        cz: number;
        d2: number;
        isTerrainFloor: boolean;
      };
      const candidates: Candidate[] = [];
      let stepFluid = 0;
      const demolished: LandmarkInfo[] = [];
      this.hitScratch.length = 0;

      for (let iy = iy0; iy <= iy1; iy++) {
        const voxelTop = (iy + 1) * vs;
        const voxelBottom = iy * vs;
        // Skip floor voxels strictly underneath the ball so it rolls/bounces cleanly on top!
        if (voxelTop <= y + 0.08) continue;
        if (voxelBottom >= y + 0.58 * vs) continue;

        for (let iz = iz0; iz <= iz1; iz++) {
          for (let ix = ix0; ix <= ix1; ix++) {
            const id = this.world.get(ix, iy, iz);
            if (id === Block.AIR) continue;
            const c = this.world.voxelCenter(ix, iy, iz);
            if (Math.hypot(c.x - safePos.x, c.z - safePos.z) < 2.6 * vs) continue;

            const dx = c.x - x;
            const dz = c.z - z;
            const horizD2 = dx * dx + dz * dz;

            if (this.world.isFluid(id)) {
              if (horizSpeed > 6 && horizD2 <= fluidR2) {
                const rem = this.world.removeSingleVoxel(ix, iy, iz, this.hitScratch, demolished);
                if (rem.removed) stepFluid += 1;
              }
              continue;
            }

            if (horizD2 > hitR2) continue;

            const terrainH = this.world.terrainVoxelHeight(c.x, c.z);
            // The land is the land whatever it is made of: the ice world's snow and the lava world's
            // obsidian are building stone too, and a rolling ball was stopped by every step in them
            // as by a wall. Only a block of a building that stands sunk in a slope is not the land.
            const isTerrainFloor =
              iy < terrainH && (!STRUCTURAL_BLOCKS.has(id) || this.world.landmarkAt(ix, iy, iz) === null);
            // If skimming just over natural terrain floor, never dig a trench!
            if (isTerrainFloor && y >= voxelTop - 0.35 * vs) continue;

            candidates.push({ ix, iy, iz, id, cx: c.x, cy: c.y, cz: c.z, d2: horizD2, isTerrainFloor });
          }
        }
      }

      if (stepFluid > 0) {
        this.shotFluid += stepFluid;
        this.score += stepFluid;
        this.raiseFluidWall(x, z);
      }

      if (candidates.length === 0) {
        prevX = x;
        prevY = y;
        prevZ = z;
        continue;
      }

      // Prioritize TNT if touched, otherwise closest horizontal block first
      candidates.sort((a, b) => {
        if (a.id === Block.TNT && b.id !== Block.TNT) return -1;
        if (b.id === Block.TNT && a.id !== Block.TNT) return 1;
        return a.d2 - b.d2;
      });

      let bounced = false;
      let penMinIx = Infinity;
      let penMaxIx = -Infinity;
      let penMinIz = Infinity;
      let penMaxIz = -Infinity;
      let penMinIy = this.world.height - 1;
      let penetratedSolids = 0;
      let penetratedBonus = 0;

      for (const cand of candidates) {
        // Re-check voxel in case an earlier TNT detonation already cleared it
        const liveId = this.world.get(cand.ix, cand.iy, cand.iz);
        if (liveId === Block.AIR) continue;
        if (this.mission && !this.mission.won && this.world.landmarkAt(cand.ix, cand.iy, cand.iz) === this.mission.lm) {
          this.noteMissionTouch(cand.cx, cand.cy, cand.cz);
        }

        // 1. MASSIVE TNT EXPLOSION!
        if (liveId === Block.TNT) {
          const speedNow = Math.hypot(vel.x, vel.y, vel.z);
          if (speedNow >= 2.0) {
            this.explodeAt(cand.cx, cand.cy, cand.cz);
            this.roll = null;

            // Blast impulse slows horizontal momentum slightly and pops ball upward
            vel.x *= 0.72;
            vel.z *= 0.72;
            vel.y = Math.max(vel.y, 3.5);
            this.ballState.airborne = true;
            horizSpeed = Math.hypot(vel.x, vel.z);
            continue;
          }
        }

        // 2. Natural terrain floor/hillside: NEVER plow through earth!
        // Gentle 1-voxel grass/sand slopes let the golf ball roll/skip up the hill;
        // only steep multi-voxel cliffs bounce the ball back.
        if (cand.isTerrainFloor) {
          const terrainTop = this.world.terrainVoxelHeight(cand.cx, cand.cz) * vs;
          if (terrainTop - y <= 1.15 * vs) {
            this.ballState.pos.y = Math.max(this.ballState.pos.y, terrainTop + BALL_RADIUS);
            vel.x *= 0.94;
            vel.z *= 0.94;
            if (this.ballState.airborne && vel.y < 1.8) {
              vel.y = Math.max(vel.y, Math.min(3.2, horizSpeed * 0.14));
            }
            continue;
          }
          this.bounceOffVoxel(prevX, prevY, prevZ, { x: cand.cx, y: cand.cy, z: cand.cz });
          bounced = true;
          break;
        }

        // 3. Upright/structure block: penetrate horizontally if fast enough, otherwise bounce!
        const mat = getMaterialPhysics(liveId);
        horizSpeed = Math.hypot(vel.x, vel.z);
        if (horizSpeed >= (giant ? 1.5 : mat.minSpeed)) {
          const rem = this.world.removeSingleVoxel(cand.ix, cand.iy, cand.iz, this.hitScratch, demolished);
          if (rem.removed && !rem.fluid) {
            penetratedSolids += 1;
            this.roll = null; // from here the blocks decide where it ends
            if (rem.bonus) penetratedBonus += 1;
            if (cand.ix < penMinIx) penMinIx = cand.ix;
            if (cand.ix > penMaxIx) penMaxIx = cand.ix;
            if (cand.iz < penMinIz) penMinIz = cand.iz;
            if (cand.iz > penMaxIz) penMaxIz = cand.iz;
            if (cand.iy < penMinIy) penMinIy = cand.iy;

            // Realistic momentum loss per block broken
            const keep = giant ? 0.985 : mat.retention;
            vel.x *= keep;
            vel.z *= keep;
            vel.y *= Math.min(1, keep + 0.06);
          }
        } else {
          this.bounceOffVoxel(prevX, prevY, prevZ, { x: cand.cx, y: cand.cy, z: cand.cz });
          bounced = true;
          break;
        }
      }

      if (penetratedSolids > 0) {
        const col = this.world.collapseUnsupportedAround(
          penMinIx,
          penMaxIx,
          penMinIy,
          penMinIz,
          penMaxIz,
          this.hitScratch,
          demolished,
        );
        const totalSolids = penetratedSolids + col.collapsed;
        const totalBonus = penetratedBonus + col.bonus;
        this.shotSolids += totalSolids;
        this.shotCollapsed += col.collapsed;
        this.shotBonus += totalBonus;
        this.goldThisShot += totalBonus;
        this.destroyedCount += totalSolids;
        this.score += totalSolids * 2 + totalBonus * 12;
        this.markDestroyed(totalSolids);
        this.spawnHits(x, z, false);
        this.celebrateLandmarks(demolished);
        this.fx.burstSparks(new THREE.Vector3(x, y, z), 0xffe484, 6);
        this.camShake.kick(0.12);
        if (this.hitSoundCooldown <= 0) {
          this.audio.blockHit();
          this.hitSoundCooldown = 0.09;
        }
      }

      if (bounced) break;
      prevX = x;
      prevY = y;
      prevZ = z;
    }

    this.world.rebuildIfDirty();
    this.syncMissionDamage();
  }

  /** A blast of dynamite, and of all the dynamite it sets off. */
  private explodeAt(x: number, y: number, z: number): void {
    const safePos = { x: this.liePos.x, z: this.liePos.z };
    const tntHits: VoxelHit[] = [];
    const tntRes = this.world.detonateTnt(x, y, z, tntHits, safePos);
    this.shotSolids += tntRes.solids;
    this.shotFluid += tntRes.fluid;
    this.shotCollapsed += tntRes.collapsed;
    this.shotBonus += tntRes.bonus;
    this.goldThisShot += tntRes.bonus;
    this.shotTnt += tntRes.tntPos.length;
    this.destroyedCount += tntRes.solids;
    this.score += tntRes.solids * 2 + tntRes.fluid + tntRes.bonus * 12 + tntRes.tntPos.length * 40;
    this.markDestroyed(tntRes.solids);

    for (const h of tntHits) this.hitScratch.push(h);
    this.spawnHits(x, z, true);
    this.celebrateLandmarks(tntRes.newlyDemolished);

    if (this.mission && !this.boomCalled) {
      this.boomCalled = true;
      this.missionHud.callout("boom", "KABOOM!");
    }
    for (const tnt of tntRes.tntPos) {
      // Dramatic multi-layered fiery TNT blast!
      this.spawnBurst(tnt.x, tnt.y, tnt.z, 4.6 + this.blastPower * 1.8);
      this.spawnBurst(tnt.x + (Math.random() - 0.5) * 2.2, tnt.y + 1.2, tnt.z + (Math.random() - 0.5) * 2.2, 3.4);
      this.fx.spawnShockwave(new THREE.Vector3(tnt.x, tnt.y + 0.4, tnt.z), 0xff4e11, 9.0 + this.blastPower * 3.5);
      this.fx.spawnShockwave(new THREE.Vector3(tnt.x, tnt.y + 0.8, tnt.z), 0xffd633, 6.2 + this.blastPower * 2.4);
      this.fx.burstSparks(new THREE.Vector3(tnt.x, tnt.y + 0.6, tnt.z), 0xff8822, 26);
      this.fx.burstSparks(new THREE.Vector3(tnt.x, tnt.y + 1.0, tnt.z), 0xffe455, 16);
      this.camShake.kick(0.95);
      this.shake = Math.min(0.45, this.shake + 0.22);
      this.audio.explode();
    }

    if (tntRes.fluid > 0) this.raiseFluidWall(x, z);
  }

  private markDestroyed(count: number): void {
    let left = count;
    for (let i = 0; i < this.blocks.length && left > 0; i++) {
      if (this.blocks[i].state !== "intact") continue;
      this.blocks[i].state = "gone";
      left -= 1;
    }
  }

  private spawnHits(x: number, z: number, isTntBlast = false, most = 0, falling = false): void {
    const cap = most > 0 ? most : isTntBlast ? 28 : 10;
    const stride = Math.max(1, Math.floor(this.hitScratch.length / cap));
    for (let i = 0; i < this.hitScratch.length; i += stride) {
      if (this.debris.length >= MAX_DEBRIS) break;
      const hit = this.hitScratch[i];
      const color = new THREE.Color(BLOCK_COLORS[hit.id] ?? 0x88aa66);
      // a building coming down throws its blocks outwards as it goes; a block that only lost its hold drops
      const isCollapse = Boolean(hit.collapsed) && !falling;
      const blastMul = isTntBlast ? 1.85 : falling ? 0.5 : 1.0;
      this.debris.push({
        x: hit.x,
        y: hit.y,
        z: hit.z,
        vx: isCollapse ? (Math.random() - 0.5) * 3.5 : ((hit.x - x) * 2.8 + (Math.random() - 0.5) * 5.0) * blastMul,
        vy: isCollapse ? 1.2 + Math.random() * 2.5 : (3.6 + Math.random() * 5.8 + this.blastPower * 3.0) * blastMul,
        vz: isCollapse ? (Math.random() - 0.5) * 3.5 : ((hit.z - z) * 2.8 + (Math.random() - 0.5) * 5.0) * blastMul,
        rx: (Math.random() - 0.5) * (isTntBlast ? 12 : 8),
        ry: (Math.random() - 0.5) * (isTntBlast ? 12 : 8),
        rz: (Math.random() - 0.5) * (isTntBlast ? 12 : 8),
        life: (isTntBlast ? 1.6 : falling ? 2.0 : 1.1) + Math.random() * 0.9,
        color,
        floor: this.world.groundHeight(hit.x, hit.z) + 0.3,
        floorAge: Math.random() * 0.2,
      });
    }
  }

  private spawnBurst(x: number, y: number, z: number, scale: number): void {
    if (this.bursts.length >= MAX_BURSTS) this.bursts.shift();
    this.bursts.push({ x, y: y + 0.4, z, life: 0.42, maxLife: 0.42, scale });
  }

  private raiseFluidWall(x: number, z: number): void {
    this.waterSplit += 1;
    const baseY = (this.world.seaLevel - 1) * this.world.voxelSize;
    const sideX = Math.cos(this.flightYaw);
    const sideZ = Math.sin(this.flightYaw);
    const offset = this.fluidRadius * 0.68;
    if (this.walls.length >= MAX_WALLS) this.walls.shift();
    this.walls.push({ x: x - sideX * offset, z: z - sideZ * offset, side: -1, life: 2.2, baseY });
    if (this.walls.length >= MAX_WALLS) this.walls.shift();
    this.walls.push({ x: x + sideX * offset, z: z + sideZ * offset, side: 1, life: 2.2, baseY });
  }

  update(dt: number): void {
    // a building coming down is watched in slow motion; the last half second the world picks up speed again
    const realDt = dt;
    if (this.slowMo > 0) {
      this.slowMo = Math.max(0, this.slowMo - realDt);
      dt *= this.slowMo > 0.5 ? 0.32 : 0.32 + 0.68 * (1 - this.slowMo / 0.5);
    }
    if (this.ceremonyTimer > 0) {
      this.ceremonyTimer = Math.max(0, this.ceremonyTimer - realDt);
      this.ceremonyAge += realDt;
      // a chime as each star lands (the card shows them 0.42 s apart)
      while (this.ceremonyDings < this.ceremonyStars && this.ceremonyAge >= 0.5 + this.ceremonyDings * 0.42) {
        this.ceremonyDings += 1;
        this.audio.sparkle();
      }
    }
    this.clock += dt;
    this.explodeCooldown = Math.max(0, this.explodeCooldown - dt);
    this.hitSoundCooldown = Math.max(0, this.hitSoundCooldown - dt);
    this.updateFx(dt);
    this.updateCollapses(dt);
    this.updateBangs(dt);
    this.updateBossRise(dt);
    this.updateTargets(dt, realDt);
    this.updateTravel(realDt);

    if (this.beaconGroup.visible) {
      const crown = this.beaconGroup.getObjectByName("crown");
      if (crown) {
        crown.rotation.y = this.clock * 1.8;
        crown.position.y = 25 + Math.sin(this.clock * 2.6) * 1.2;
      }
      this.beaconMat.opacity = 0.2 + Math.sin(this.clock * 2.6) * 0.08;
    }

    if (this.aimMarkerGroup.visible) {
      const pulse = 1 + Math.sin(this.clock * 4.2) * 0.1;
      this.aimMarkerGroup.scale.set(pulse, 1, pulse);
      const flag = this.aimMarkerGroup.getObjectByName("flag");
      if (flag) flag.rotation.y = this.clock * 2.2;
    }

    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 1.15);
      this.camera.position.x += (Math.random() - 0.5) * this.shake;
      this.camera.position.y += (Math.random() - 0.5) * this.shake * 0.6;
    }

    if (this.phase === "flight" && this.ballState) {
      const bp = this.ballState.pos;
      if (this.playMode === "open") {
        this.world.streamAround(bp.x, bp.z, 3);
      }
      const ground = Math.max(0, this.world.surfaceBelow(bp.x, bp.y, bp.z)) + BALL_RADIUS;
      this.flightTimer += dt;
      const step = stepBall(this.ballState, dt, Math.max(BALL_RADIUS, ground));
      if (!this.ballState.airborne) {
        const damp = Math.exp(-0.55 * dt);
        this.ballState.vel.x *= damp;
        this.ballState.vel.z *= damp;
      }
      this.roll?.follow(this.ballState, step, dt);
      if (this.brake && Math.hypot(bp.x - this.liePos.x, bp.z - this.liePos.z) >= this.brake.dist) {
        const slow = Math.exp(-this.brake.rate * dt);
        this.ballState.vel.x *= slow;
        this.ballState.vel.z *= slow;
      }
      const now = new THREE.Vector3(bp.x, bp.y, bp.z);
      const wasRolling = this.roll !== null;
      this.carveAlong(this.lastBallPos, now);
      if (wasRolling && !this.roll && this.clickedAt) {
        // something was in the way: it still loses its pace over the bit that was left
        const left = Math.hypot(this.clickedAt.x - bp.x, this.clickedAt.z - bp.z);
        this.brake = { dist: 0, rate: clamp(Math.hypot(this.ballState.vel.x, this.ballState.vel.z) / Math.max(left, 0.5), 1.5, 9) };
      }
      this.noteMissionSweep(bp.x, bp.y, bp.z);
      this.sweepTargets(this.lastBallPos, now);
      if (!this.ballState.airborne && !this.hasLanded) {
        this.hasLanded = true;
        this.landOnTarget(bp.x, bp.z);
      }
      const mission = this.mission;
      if (mission && mission.touch && !mission.crumbled) {
        mission.sinceTouch += dt;
        if (mission.sinceTouch > 0.22) this.crumbleMission();
      }
      // Re-sample supporting surface AFTER step & block collisions so the ball never sinks below the floor
      const postSurfaceY = Math.max(0, this.world.surfaceBelow(bp.x, bp.y, bp.z));
      const minBallY = postSurfaceY + BALL_RADIUS;
      if (!this.ballState.airborne) {
        bp.y = minBallY;
      } else if (bp.y < minBallY) {
        bp.y = minBallY;
        if (this.ballState.vel.y < 0) this.ballState.vel.y = 0;
      }
      now.y = bp.y;
      this.lastBallPos.copy(now);
      this.ball.position.set(bp.x, bp.y, bp.z);
      this.trail.push(bp.x, bp.y, bp.z);

      const fwdX = Math.sin(this.flightYaw);
      const fwdZ = -Math.cos(this.flightYaw);
      const distFromTee = Math.hypot(bp.x - this.liePos.x, bp.z - this.liePos.z);
      const followBlend = this.followTracker.step(dt, distFromTee);
      if (this.playMode === "open") {
        this.chaseCamGoal.set(
          bp.x - fwdX * 18.5,
          Math.max(ground + 9.2, bp.y + 8.0, this.world.teeSurface * this.world.voxelSize + 8.5),
          bp.z - fwdZ * 18.5,
        );
        this.chaseLook.set(bp.x + fwdX * 16, Math.max(ground + 1.2, bp.y - 1.2), bp.z + fwdZ * 16);
      } else {
        const teeGroundY = this.world.teeSurface * this.world.voxelSize;
        this.chaseCamGoal.set(
          bp.x * 0.55,
          Math.max(teeGroundY + 9.5, bp.y + 8.2, ground + 8.8),
          bp.z + 19.5,
        );
        this.chaseLook.set(bp.x * 0.35, Math.max(teeGroundY + 1.6, bp.y - 1.2), bp.z - 18);
      }
      this.camGoal.lerpVectors(this.shotTeeCamPos, this.chaseCamGoal, followBlend);
      this.camGoal.y += Math.sin(followBlend * Math.PI) * 1.6;
      this.desiredLook.set(bp.x, Math.max(ground + 0.8, bp.y), bp.z).lerp(this.chaseLook, followBlend);
      if (!this.collapseCam) {
        this.camera.position.lerp(this.camGoal, 1 - Math.exp(-3.8 * dt));
        this.lookTarget.lerp(this.desiredLook, 1 - Math.exp(-6.5 * dt));
        this.camera.lookAt(this.lookTarget);
      }

      const outOfWorld =
        bp.x < this.world.minX - 2 ||
        bp.x > this.world.maxX + 2 ||
        bp.z < this.world.minZ - 2 ||
        bp.z > this.world.maxZ + 2 ||
        bp.y < -4;

      const horizSpeed = Math.hypot(this.ballState.vel.x, this.ballState.vel.z);
      const slowRoll = !this.ballState.airborne && horizSpeed < 0.55;
      if (step.stopped || slowRoll || this.flightTimer > 14.0 || outOfWorld) {
        // Always snap the resting ball cleanly ON TOP of the final ground/crater surface
        const restX = clamp(bp.x, this.world.minX + 1.5, this.world.maxX - 1.5);
        const restZ = clamp(bp.z, this.world.minZ + 1.5, this.world.maxZ - 1.5);
        if (this.playMode === "open") {
          this.world.streamAround(restX, restZ, 6);
        }
        const restSurfaceY = Math.max(0, this.world.groundHeight(restX, restZ));
        const restY = restSurfaceY + BALL_RADIUS;
        this.lastBallPos.set(restX, restY, restZ);
        this.ball.position.set(restX, restY, restZ);

        // a ball that rolled in at the door and lies inside the building has hit it: from the inside
        this.noteMissionBallInside(restX, restY, restZ);
        this.landOnTarget(restX, restZ);
        // a ball that touched the building and stopped before the wall had crumbled: it crumbles now
        this.crumbleMission();
        this.ballState = null;
        this.phase = "settle";
        this.settleTimer = 0;
        if (this.lastStats) {
          this.lastStats.scoreValue = String(this.score);
          this.ctx.showStats(this.lastStats);
        }
        this.syncHud();
        this.announceShotResult();
      }
    } else if (this.phase === "settle") {
      this.settleTimer += dt;
      const restSurfaceY = Math.max(0, this.world.groundHeight(this.lastBallPos.x, this.lastBallPos.z));
      this.lastBallPos.y = restSurfaceY + BALL_RADIUS;
      this.ball.position.set(this.lastBallPos.x, this.lastBallPos.y, this.lastBallPos.z);
      const fwdX = Math.sin(this.flightYaw);
      const fwdZ = -Math.cos(this.flightYaw);
      const baseY = Math.max(
        restSurfaceY,
        this.world.teeSurface * this.world.voxelSize,
      );
      this.settleCamGoal.set(
        this.lastBallPos.x - fwdX * 18,
        baseY + 14.5,
        this.lastBallPos.z - fwdZ * 18,
      );
      const settleBlend = this.followTracker.blend;
      this.camGoal.lerpVectors(this.shotTeeCamPos, this.settleCamGoal, settleBlend);
      this.desiredLook.set(
        this.lastBallPos.x + fwdX * 6 * settleBlend,
        baseY + 1.5,
        this.lastBallPos.z + fwdZ * 6 * settleBlend,
      );
      if (!this.collapseCam) {
        this.camera.position.lerp(this.camGoal, 1 - Math.exp(-2.4 * dt));
        this.lookTarget.lerp(this.desiredLook, 1 - Math.exp(-4.5 * dt));
        this.camera.lookAt(this.lookTarget);
      }

      // the next shot waits for a building that is coming down, and for its stars
      if (this.settleTimer >= 1.2 && !this.celebrating()) {
        this.finishSettle();
      }
    } else if (this.phase === "ready") {
      if (this.playMode === "open") {
        this.world.streamAround(this.liePos.x, this.liePos.z, 2);
      }
      const { camPos, lookAt } = this.computeReadyCamera();
      this.readyCamGoal.copy(camPos);
      if (this.arrivalAge >= 0 && this.missionShape && !this.collapseCam) {
        this.arrivalAge += realDt;
        if (this.arrivalAge >= 2.8) this.finishArrival();
        else {
          this.poseArrival(this.arrivalAge);
          const u = this.arrivalAge/2.8;
          const weight = 1-THREE.MathUtils.smoothstep(u,.08,1);
          const shape = this.missionShape;
          const side = (this.stage%2 ? -1 : 1)*(17-23*u);
          const x = this.liePos.x*.72+shape.centerX*.28+Math.cos(this.aimYaw)*side;
          const z = this.liePos.z*.72+shape.centerZ*.28+Math.sin(this.aimYaw)*side;
          const high = Math.max(this.world.groundHeight(x,z)+12,shape.maxY+16,this.liePos.y+25);
          this.camera.position.set(x,high,z).lerp(camPos,1-weight);
          this.lookTarget.set(shape.centerX,shape.maxY+3,shape.centerZ).lerp(lookAt,1-weight);
          this.camera.lookAt(this.lookTarget);
        }
      } else if (!this.collapseCam) {
        this.camera.position.lerp(this.readyCamGoal, 1 - Math.exp(-4.0 * dt));
        this.lookTarget.lerp(lookAt, 1 - Math.exp(-4.5 * dt));
        this.camera.lookAt(this.lookTarget);
      }
    }

    this.syncPowerLook();
    this.updateCollapseCam(realDt);
    this.marker.update(realDt, this.clock, this.camera);
    this.fx.update(dt);
    this.atmosphere?.update(dt);
    // the sky stands over the player, not over the first tee: the last challenges lie beyond its edge
    this.atmosphere?.group.position.set(this.liePos.x, 0, this.liePos.z);
    const shakeOff = this.camShake.update(dt);
    if (shakeOff.lengthSq() > 0) {
      this.camera.position.add(shakeOff);
    }

  }

  private announceShotResult(): void {
    const m = this.mission;
    if (m && !m.won && !m.touch && this.shotTnt === 0 && this.shotAtMission) {
      // nothing of the building was touched: say so at once, and that nothing is lost but the ball
      this.missionHud.callout("miss", L("MISS – slå igen!", "MISS – try again!"));
      this.ctx.setHint(m.targets ? L("Miss! Försök igen: ", "Missed! Try again: ") + targetTask(m.targets.kind) : L("Miss! Slå igen på ", "Missed! Hit ") + m.lm.name + L(" – sikta på pilen.", " again – aim at the arrow."));
      return;
    }
    if (m?.targets) {
      this.ctx.setHint(m.won ? L("Klart!", "Done!") : L("Träff! Fortsätt: ", "Hit! Keep going: ") + targetTask(m.targets.kind));
      return;
    }
    if (m && !m.won && m.touch && this.shotDemolishedNames.length === 0) {
      this.audio.blockHit();
      this.ctx.setHint(L("Träff! ", "Hit! ") + m.lm.name + L(" vacklar – slå igen tills den rasar!", " is shaking – hit it again until it falls!"));
      return;
    }
    if (this.shotDemolishedNames.length > 0) {
      const done = this.world.demolishedCount();
      this.ctx.setHint(
        this.shotDemolishedNames.join(" & ") +
          L(" raserad! (", " smashed! (") +
          done +
          L(" byggnader · ", " buildings · ") +
          this.shotSolids +
          L(" block)", " blocks)"),
      );
    } else if (this.shotTnt > 0) {
      this.audio.collapse();
      this.ctx.setHint(
        L("KEDJEREAKTION! ", "CHAIN REACTION! ") +
          this.shotSolids +
          L(" block sprängda", " blocks blasted") +
          (this.shotCollapsed > 6 ? " + " + this.shotCollapsed + L(" föll ihop!", " collapsed!") : "!"),
      );
    } else if (this.shotFluid > 30) {
      this.audio.cheer();
      const fluidName = this.world.theme.id === "lavaborg" ? L("LAVAN", "THE LAVA") : L("HAVET", "THE SEA");
      this.ctx.setHint(fluidName + L(" DELAR SIG! ", " SPLITS! ") + this.shotSolids + L(" block sprängda!", " blocks blasted!"));
    } else if (this.shotCollapsed >= 10) {
      this.audio.collapse();
      this.ctx.setHint(L("RAS! ", "COLLAPSE! ") + this.shotSolids + L(" block krossade (", " blocks crushed (") + this.shotCollapsed + L(" rasade ned)!", " collapsed)!"));
    } else if (this.shotSolids > 0) {
      this.audio.blockHit();
      this.ctx.setHint(L("Snygg träff! ", "Nice hit! ") + this.shotSolids + L(" block i kratern.", " blocks in the crater."));
    } else {
      this.ctx.setHint(L("Klicka på en byggnad för att sikta – krutlådor ger kedjereaktion!", "Click a building to aim – powder crates trigger a chain reaction!"));
    }
  }

  private finishSettle(): void {
    this.clearAimMarker();

    if (this.playMode === "open") {
      const fromX = this.liePos.x;
      const fromZ = this.liePos.z;
      const safe = this.world.findSafeLie(this.lastBallPos.x, this.lastBallPos.z);
      this.liePos.set(safe.x, safe.y, safe.z);
      this.world.streamAround(safe.x, safe.z, 12);
      // the last challenge of the world is done: the next world
      if (this.mission?.won && this.stage >= CHALLENGES_PER_WORLD - 1) {
        this.gatherGold();
        this.travelOn();
        return;
      }

      // the challenge: done (the next one is set up), or a ball spent on it (a star may fall)
      const played = this.mission;
      const won = played?.won != null;
      const powerWon = this.gatherGold();
      if (won || !played) {
        // (no challenge: the boss has just come up, and is the one)
        if (won) this.stage += 1;
        this.phase = "ready";
        this.startStage(false);
        this.ctx.showStats(null);
        if (powerWon && this.power && !this.celebrating()) {
          this.missionHud.callout("power", powerName(this.power));
          this.audio.sparkle();
        }
        this.syncHud();
        return;
      }
      played.spent = played.shots;

      let stoodOff = false;
      if (played.targets && played.tee && this.shotAtMission) {
        // every ball at them is played from their own tee, and they are a little easier after each
        if (!played.touch) played.targets.help();
        this.liePos.set(played.tee.x, played.tee.y, played.tee.z);
        this.world.streamAround(this.liePos.x, this.liePos.z, 12);
      } else if (this.mission) {
        this.refreshMissionShape();
        // (a shot the player aimed somewhere else is a walk in the world: its ball is played where it lies)
        const out = this.standOffLie(safe.x, safe.z, fromX, fromZ, this.shotAtMission, this.shotAtMission);
        if (out) {
          stoodOff = true;
          this.liePos.set(out.x, out.y, out.z);
          this.world.streamAround(out.x, out.z, 12);
        }
      }
      const nearest = this.world.nearestIntactLandmark(this.liePos.x, this.liePos.z);
      if (!this.mission && nearest) {
        this.aimYaw = Math.atan2(nearest.landmark.x - this.liePos.x, -(nearest.landmark.z - this.liePos.z));
      }
      this.placeBallAtLie(false);
      if (this.mission) {
        this.refreshMissionShape();
        this.clearMissionLane();
        this.aimAtMission();
        // the numbers of the last shot make way for the building
        this.ctx.showStats(null);
        if (powerWon && this.power) {
          this.missionHud.callout("power", powerName(this.power));
          this.audio.sparkle();
        }
      }

      this.phase = "ready";
      if (this.mission) {
        if (stoodOff) {
          this.ctx.setHint(L("Bollen läggs en bit ut från ", "The ball is set down a little way from ") + this.mission.lm.name + L(" – slå igen!", " – swing again!"));
        }
        // (after a miss or a hit the line the shot left stays: it says what happened)
        return;
      }
      const targetStr = nearest
        ? nearest.landmark.name + " · " + Math.round(nearest.distance) + " m"
        : L("Utforska vidare!", "Explore on!");
      this.ctx.setHint(
        (safe.nudged ? L("Bollen lades på fast mark! ", "Ball placed on solid ground! ") : L("Slå vidare härifrån! ", "Play on from here! ")) + targetStr,
      );
      return;
    }

    // Range mode: enough torn down (or four balls played), and the next world's range stands there
    const ratio = this.destroyedCount / this.intactTotal;
    if (ratio >= 0.24 || this.shotsOnStructure >= 4) {
      this.audio.cheer();
      this.travelOn();
    } else {
      this.placeBallAtLie(false);
      this.phase = "ready";
      this.ctx.setHint(L("Kratern ligger kvar! Klicka för att sikta eller slå igen!", "The crater remains! Click to aim or swing again!"));
    }
  }

  private updateFx(dt: number): void {
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.vy -= 22 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      d.life -= dt;
      // it lands on the ground it is over, not on the sea floor far under the hills
      d.floorAge += dt;
      if (d.floorAge > 0.2) {
        d.floorAge = 0;
        d.floor = this.world.groundHeight(d.x, d.z) + 0.3;
      }
      if (d.y < d.floor) {
        d.y = d.floor;
        d.vy *= -0.28;
        d.vx *= 0.7;
        d.vz *= 0.7;
      }
      if (d.life <= 0) this.debris.splice(i, 1);
    }
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      this.bursts[i].life -= dt;
      if (this.bursts[i].life <= 0) this.bursts.splice(i, 1);
    }
    for (let i = this.walls.length - 1; i >= 0; i--) {
      this.walls[i].life -= dt;
      if (this.walls[i].life <= 0) this.walls.splice(i, 1);
    }

    this.debrisMesh.count = this.debris.length;
    for (let i = 0; i < this.debris.length; i++) {
      const d = this.debris[i];
      this.dummy.position.set(d.x, d.y, d.z);
      this.dummy.rotation.set(d.rx * d.life, d.ry * d.life, d.rz * d.life);
      this.dummy.scale.setScalar((0.7 + d.life * 0.3) * this.world.voxelSize * 0.85);
      this.dummy.updateMatrix();
      this.debrisMesh.setMatrixAt(i, this.dummy.matrix);
      this.debrisMesh.setColorAt(i, d.color);
    }
    if (this.debris.length > 0) {
      this.debrisMesh.instanceMatrix.needsUpdate = true;
      if (this.debrisMesh.instanceColor) this.debrisMesh.instanceColor.needsUpdate = true;
    }

    this.burstMesh.count = this.bursts.length;
    for (let i = 0; i < this.bursts.length; i++) {
      const b = this.bursts[i];
      const t = 1 - b.life / b.maxLife;
      this.dummy.position.set(b.x, b.y, b.z);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.setScalar(b.scale * (0.35 + t * 0.9));
      this.dummy.updateMatrix();
      this.burstMesh.setMatrixAt(i, this.dummy.matrix);
    }
    if (this.bursts.length > 0) this.burstMesh.instanceMatrix.needsUpdate = true;

    let wallCount = 0;
    for (const wall of this.walls) {
      const rise = Math.min(1, (2.2 - wall.life) * 2.6) * Math.min(1, wall.life * 1.2);
      const height = 3 + Math.round(rise * 7);
      for (let h = 0; h < height && wallCount < MAX_WALLS * 8; h++) {
        this.dummy.position.set(
          wall.x + wall.side * h * 0.12,
          wall.baseY + h * 1.05 * this.world.voxelSize,
          wall.z,
        );
        this.dummy.rotation.set(0, 0, wall.side * 0.12);
        this.dummy.scale.setScalar(this.world.voxelSize * 1.08);
        this.dummy.updateMatrix();
        this.wallMesh.setMatrixAt(wallCount++, this.dummy.matrix);
      }
    }
    this.wallMesh.count = wallCount;
    if (wallCount > 0) this.wallMesh.instanceMatrix.needsUpdate = true;
  }

  /** The sky's light and the glow are the world's own: snow and sand throw back far more light than grass. */
  private gradeForTheme(): void {
    const theme = this.world.theme;
    this.scene.environmentIntensity = theme.envIntensity;
    const post = this.scene.userData.__aaaPost as { bloomThreshold: number; bloomStrength: number } | undefined;
    if (post && post.bloomThreshold !== theme.bloomThreshold) {
      this.scene.userData.__aaaPost = { ...post, bloomThreshold: theme.bloomThreshold, bloomStrength: theme.bloomStrength };
    }
  }

  render(renderer: THREE.WebGLRenderer): void {
    this.aaaHandle.ensure(renderer);
    this.gradeForTheme();
    // Cover the viewport without stretching. Four mirrored panels meet at the yaw seam.
    const texture = this.backdrop;
    if (texture?.image?.width) {
      const aspect = texture.image.width / texture.image.height;
      const scale = this.camera.aspect / aspect;
      const direction = this.camera.getWorldDirection(this.viewDirection);
      const yaw = Math.atan2(direction.x, -direction.z);
      texture.repeat.set(Math.min(1, scale), Math.min(1, 1 / scale));
      texture.offset.set(
        (1 - texture.repeat.x) / 2 + 2 * yaw / Math.PI,
        (1 - texture.repeat.y) / 2,
      );
      this.scene.background = texture;
      this.scene.backgroundIntensity = 1;
    }
    renderer.render(this.scene, this.camera);
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(height, 1);
    this.camera.updateProjectionMatrix();
  }

  dispose(): void {
    this.atmosphere?.dispose();
    this.atmosphere = null;
    this.backdrop?.dispose();
    this.stopVillage();
    this.aaaHandle.dispose();
    this.endTargets();
    this.book.dispose();
    this.missionHud.dispose();
    this.marker.dispose();
    this.hud.dispose();
    this.trail.dispose();
    if (this.rangeProps) {
      this.scene.remove(this.rangeProps);
      disposeRangeProps(this.rangeProps);
      this.rangeProps = null;
    }
    this.world.dispose();
    this.aimLineGeo.dispose();
    disposeObject3D(this.scene);
  }
}

