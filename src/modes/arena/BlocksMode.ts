import * as THREE from "three";
import { L } from "../../i18n/index";
import { createSkyDome } from "../../render/sky";
import { createHorizonCylinder } from "./proArenaAssets";
import type { GameAudio } from "../../core/audio";
import type { BallReadyEvent, ShotEvent } from "../../core/events";
import { clamp } from "../../core/events";
import { createBallState, stepBall, type BallState } from "../../physics/golfBall";
import { launchFromShot } from "../../physics/launch";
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
import { GSPRO_FOLLOW_PRESETS, GsproFollowTracker } from "../../core/gsproFollow";
import { BlocksHud } from "./blocks/blocksHud";
import { buildRangeProps, disposeRangeProps } from "./blocks/rangeProps";
import { BlockWorld, type LandmarkInfo, type VoxelHit } from "./blocks/worldBuilder";
import { partyFound } from "../../core/collectionParty";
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

type Phase = "ready" | "flight" | "settle" | "milestone";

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
const MAX_DEBRIS = 180;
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

  // GSPro-style click-to-aim ground reticle & aim line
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

  private skyDome: THREE.Mesh | null = null;
  private rangeProps: THREE.Group | null = null;
  private horizonPanorama: THREE.Mesh | null = null;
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
  private readonly followTracker = new GsproFollowTracker(GSPRO_FOLLOW_PRESETS.longRange);
  private readonly shotTeeCamPos = new THREE.Vector3();
  private readonly chaseCamGoal = new THREE.Vector3();
  private readonly desiredLook = new THREE.Vector3();
  private readonly chaseLook = new THREE.Vector3();
  private readonly settleCamGoal = new THREE.Vector3();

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
  private clock = 0;

  private ballState: BallState | null = null;
  private settleTimer = 0;
  private flightTimer = 0;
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

    // GSPro-style aim marker (outer ring + inner dot + vertical target pin)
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
    });

    this.setupScene();
    this.applyThemeAtmosphere();
    this.syncRangeProps();
    this.syncBlockList();
    this.resetLieToSpawn(true);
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
    // Distant horizon skirt so range terrain edge blends seamlessly into panoramic sky
    const horizonSkirt = new THREE.Mesh(
      new THREE.RingGeometry(48, 210, 48),
      new THREE.MeshStandardMaterial({ color: 0x3f6e34, roughness: 0.96, metalness: 0.0 }),
    );
    horizonSkirt.rotation.x = -Math.PI / 2;
    horizonSkirt.position.set(0, -4.5, -65);
    horizonSkirt.visible = false;
    this.scene.add(horizonSkirt);

    this.scene.add(
      this.world.group,
      this.debrisMesh,
      this.burstMesh,
      this.wallMesh,
      this.fx.group,
      this.beaconGroup,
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

    if (this.skyDome) {
      this.scene.remove(this.skyDome);
      this.skyDome.geometry.dispose();
      const mat = this.skyDome.material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else mat.dispose();
    }
    this.skyDome = createSkyDome(theme.skyTop, theme.skyHorizon, theme.skyBottom);
    this.scene.add(this.skyDome);

    if (this.horizonPanorama) {
      this.scene.remove(this.horizonPanorama);
      this.horizonPanorama.geometry.dispose();
      const hmat = this.horizonPanorama.material;
      if (Array.isArray(hmat)) hmat.forEach((m) => m.dispose());
      else hmat.dispose();
    }
    const horizonUrl =
      theme.id === "oken-pyramider"
        ? "/assets/arenas/dust2-desert-horizon.webp"
        : theme.id === "lavaborg"
          ? "/assets/arenas/lost-temple-horizon.webp"
          : "/assets/arenas/blocks-fantasy-horizon.webp";
    const horizonRadius = this.playMode === "open" ? 245 : 365;
    const horizonHeight = this.playMode === "open" ? 132 : 255;
    this.horizonPanorama = createHorizonCylinder({
      url: horizonUrl,
      radius: horizonRadius,
      height: horizonHeight,
      bottomY: -34,
      repeatX: 2,
      fallbackColor: theme.fogColor,
      fog: false,
    });
    if (theme.id === "isrike") {
      (this.horizonPanorama.material as THREE.MeshBasicMaterial).color.setHex(0xbde4ff);
    } else if (theme.id === "lavaborg") {
      (this.horizonPanorama.material as THREE.MeshBasicMaterial).color.setHex(0xffb899);
    }
    this.scene.add(this.horizonPanorama);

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
    if (this.horizonPanorama) { this.horizonPanorama.position.x = cx; this.horizonPanorama.position.z = cz; }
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
    this.rebuild();
    this.ctx.setHint(theme.name + " – " + theme.tagline + "!");
  }

  nextWorld(): void {
    this.setWorld((this.worldIndex + 1) % WORLD_THEMES.length);
  }

  rebuild(): void {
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
    this.syncHud();
    this.ctx.setHint(
      this.playMode === "open"
        ? L("Öppen värld · ", "Open world · ") + theme.name + L(" (1,4×1,4 km) · Klicka för att sikta!", " (1.4×1.4 km) · Click to aim!")
        : "Range · " + theme.name + L(" uppbyggd! Klicka för att sikta på torn & TNT!", " built! Click to aim at towers & TNT!"),
    );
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
    this.syncHud();
    this.ctx.setHint(L("Blockkaos (", "Block Chaos (") + theme.name + L("): Klicka för att sikta · Shift+klick: testslag!", "): Click to aim · Shift+click: test shot!"));
  }

  /** GSPro-style click-to-aim: plain click aims without firing; Shift+click delegates to Game.ts for a debug shot. */
  onCanvasPointer(event: PointerEvent): boolean {
    if (this.phase !== "ready") return true;
    if (event.shiftKey) return false; // Allow Shift+Click debug shot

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
    const distBack = isOpen ? 13.8 : 10.6;
    const camHeight = isOpen ? 8.0 : 5.8;
    const lookDist = isOpen ? 44 : 68;
    const lookHeight = isOpen ? 4.2 : 5.4;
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
    const nearest = this.world.nearestIntactLandmark(this.liePos.x, this.liePos.z);
    if (!nearest || nearest.landmark.demolished) {
      this.beaconGroup.visible = false;
      return;
    }
    const lm = nearest.landmark;
    const gy = this.world.groundHeight(lm.x, lm.z);
    this.beaconGroup.position.set(lm.x, gy, lm.z);
    this.beaconGroup.visible = true;
  }

  private syncHud(): void {
    const nearest = this.world.nearestIntactLandmark(this.liePos.x, this.liePos.z);
    this.hud.sync(this.playMode, this.world.theme.id, {
      visible: this.playMode === "open" && nearest !== null,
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
    const open = this.phase === "ready" || this.phase === "milestone";
    return { ready: open, shot: open };
  }

  onBallReady(_event: BallReadyEvent): void {
    if (this.phase !== "ready") return;
    if (this.playMode === "open") {
      const nearest = this.world.nearestIntactLandmark(this.liePos.x, this.liePos.z);
      if (nearest) {
        this.ctx.setHint(
          "Sikta mot " +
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
    this.shotsOnStructure += 1;
    this.shotSolids = 0;
    this.shotFluid = 0;
    this.shotCollapsed = 0;
    this.shotTnt = 0;
    this.shotBonus = 0;
    this.shotBounces = 0;
    this.shotDemolishedNames = [];
    this.hitSoundCooldown = 0;

    this.tee.visible = false;
    this.teeMat.visible = false;
    this.readyRing.visible = false;
    this.aimMarkerGroup.visible = false;
    this.aimLine.visible = false;
    this.trail.clear();

    const launch = launchFromShot(event);
    this.blastPower = clamp(launch.ballSpeedMs / 58, 0.18, 1);
    this.fluidRadius = 1.5 + this.blastPower * 1.4;

    // Real golf shots always launch relative to the player's chosen aimYaw!
    const worldDir = this.aimYaw + clamp(launch.direction, -0.85, 0.85);
    this.flightYaw = worldDir;

    const ground = this.world.groundHeight(this.liePos.x, this.liePos.z);
    const startY = ground + BALL_RADIUS;
    this.ballState = createBallState(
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

  private celebrateLandmarks(demolished: LandmarkInfo[]): void {
    for (const lm of demolished) {
      this.shotDemolishedNames.push(lm.name);
      this.score += 120;
      this.audio.cheer();
      const lmY = this.world.groundHeight(lm.x, lm.z);
      this.fx.spawnShockwave(new THREE.Vector3(lm.x, lmY + 0.6, lm.z), 0xffe45e, 9.5);
      this.fx.burstConfetti(new THREE.Vector3(lm.x, lmY + 3.2, lm.z), 34);
      this.camShake.kick(0.75);
    }
  }

  private bounceOffVoxel(
    prevX: number,
    prevY: number,
    prevZ: number,
    voxelCenter: { x: number; y: number; z: number },
  ): void {
    if (!this.ballState) return;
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
    const hitRadius = 0.62 * vs;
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
            const isTerrainFloor = !STRUCTURAL_BLOCKS.has(id) && iy < terrainH;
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

        // 1. MASSIVE TNT EXPLOSION!
        if (liveId === Block.TNT) {
          const speedNow = Math.hypot(vel.x, vel.y, vel.z);
          if (speedNow >= 2.0) {
            const tntHits: VoxelHit[] = [];
            const tntRes = this.world.detonateTnt(cand.cx, cand.cy, cand.cz, tntHits, safePos);
            this.shotSolids += tntRes.solids;
            this.shotFluid += tntRes.fluid;
            this.shotCollapsed += tntRes.collapsed;
            this.shotBonus += tntRes.bonus;
            this.shotTnt += tntRes.tntPos.length;
            this.destroyedCount += tntRes.solids;
            this.score += tntRes.solids * 2 + tntRes.fluid + tntRes.bonus * 12 + tntRes.tntPos.length * 40;
            this.markDestroyed(tntRes.solids);

            for (const h of tntHits) this.hitScratch.push(h);
            this.spawnHits(cand.cx, cand.cz, true);
            this.celebrateLandmarks(tntRes.newlyDemolished);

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

            if (tntRes.fluid > 0) this.raiseFluidWall(cand.cx, cand.cz);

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
        if (horizSpeed >= mat.minSpeed) {
          const rem = this.world.removeSingleVoxel(cand.ix, cand.iy, cand.iz, this.hitScratch, demolished);
          if (rem.removed && !rem.fluid) {
            penetratedSolids += 1;
            if (rem.bonus) penetratedBonus += 1;
            if (cand.ix < penMinIx) penMinIx = cand.ix;
            if (cand.ix > penMaxIx) penMaxIx = cand.ix;
            if (cand.iz < penMinIz) penMinIz = cand.iz;
            if (cand.iz > penMaxIz) penMaxIz = cand.iz;
            if (cand.iy < penMinIy) penMinIy = cand.iy;

            // Realistic momentum loss per block broken
            vel.x *= mat.retention;
            vel.z *= mat.retention;
            vel.y *= Math.min(1, mat.retention + 0.06);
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
  }

  private markDestroyed(count: number): void {
    let left = count;
    for (let i = 0; i < this.blocks.length && left > 0; i++) {
      if (this.blocks[i].state !== "intact") continue;
      this.blocks[i].state = "gone";
      left -= 1;
    }
  }

  private spawnHits(x: number, z: number, isTntBlast = false): void {
    const cap = isTntBlast ? 28 : 10;
    const stride = Math.max(1, Math.floor(this.hitScratch.length / cap));
    for (let i = 0; i < this.hitScratch.length; i += stride) {
      if (this.debris.length >= MAX_DEBRIS) break;
      const hit = this.hitScratch[i];
      const color = new THREE.Color(BLOCK_COLORS[hit.id] ?? 0x88aa66);
      const isCollapse = Boolean(hit.collapsed);
      const blastMul = isTntBlast ? 1.85 : 1.0;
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
        life: (isTntBlast ? 1.6 : 1.1) + Math.random() * 0.9,
        color,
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
    this.clock += dt;
    this.explodeCooldown = Math.max(0, this.explodeCooldown - dt);
    this.hitSoundCooldown = Math.max(0, this.hitSoundCooldown - dt);
    this.updateFx(dt);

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
      const now = new THREE.Vector3(bp.x, bp.y, bp.z);
      this.carveAlong(this.lastBallPos, now);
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
      this.camera.position.lerp(this.camGoal, 1 - Math.exp(-3.8 * dt));
      this.lookTarget.lerp(this.desiredLook, 1 - Math.exp(-6.5 * dt));
      this.camera.lookAt(this.lookTarget);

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
      this.camera.position.lerp(this.camGoal, 1 - Math.exp(-2.4 * dt));
      this.desiredLook.set(
        this.lastBallPos.x + fwdX * 6 * settleBlend,
        baseY + 1.5,
        this.lastBallPos.z + fwdZ * 6 * settleBlend,
      );
      this.lookTarget.lerp(this.desiredLook, 1 - Math.exp(-4.5 * dt));
      this.camera.lookAt(this.lookTarget);

      if (this.settleTimer >= 1.2) {
        this.finishSettle();
      }
    } else if (this.phase === "ready") {
      if (this.playMode === "open") {
        this.world.streamAround(this.liePos.x, this.liePos.z, 2);
      }
      const { camPos, lookAt } = this.computeReadyCamera();
      this.readyCamGoal.copy(camPos);
      this.camera.position.lerp(this.readyCamGoal, 1 - Math.exp(-4.0 * dt));
      this.lookTarget.lerp(lookAt, 1 - Math.exp(-4.5 * dt));
      this.camera.lookAt(this.lookTarget);
    }

    this.fx.update(dt);
    const shakeOff = this.camShake.update(dt);
    if (shakeOff.lengthSq() > 0) {
      this.camera.position.add(shakeOff);
    }

    if (this.skyDome) {
      this.skyDome.position.copy(this.camera.position);
    }
  }

  private announceShotResult(): void {
    if (this.shotDemolishedNames.length > 0) {
      const done = this.world.demolishedCount();
      this.ctx.setHint(
        this.shotDemolishedNames.join(" & ") +
          " raserad! (" +
          done +
          " byggnader · " +
          this.shotSolids +
          " block)",
      );
    } else if (this.shotTnt > 0) {
      this.audio.collapse();
      this.ctx.setHint(
        "TNT-KEDJEREAKTION! " +
          this.shotSolids +
          L(" block sprängda", " blocks blasted") +
          (this.shotCollapsed > 6 ? " + " + this.shotCollapsed + L(" föll ihop!", " collapsed!") : "!"),
      );
    } else if (this.shotFluid > 30) {
      this.audio.cheer();
      const fluidName = this.world.theme.id === "lavaborg" ? "LAVAN" : "HAVET";
      this.ctx.setHint(fluidName + L(" DELAR SIG! ", " SPLITS! ") + this.shotSolids + L(" block sprängda!", " blocks blasted!"));
    } else if (this.shotCollapsed >= 10) {
      this.audio.collapse();
      this.ctx.setHint(L("RAS! ", "COLLAPSE! ") + this.shotSolids + L(" block krossade (", " blocks crushed (") + this.shotCollapsed + L(" rasade ned)!", " collapsed)!"));
    } else if (this.shotSolids > 0) {
      this.audio.blockHit();
      this.ctx.setHint(L("Snygg träff! ", "Nice hit! ") + this.shotSolids + L(" block i kratern.", " blocks in the crater."));
    } else {
      this.ctx.setHint(L("Klicka på en byggnad för att sikta – röd TNT ger kedjereaktion!", "Click a building to aim – red TNT triggers a chain reaction!"));
    }
  }

  private finishSettle(): void {
    this.clearAimMarker();

    if (this.playMode === "open") {
      const safe = this.world.findSafeLie(this.lastBallPos.x, this.lastBallPos.z);
      this.liePos.set(safe.x, safe.y, safe.z);
      this.world.streamAround(safe.x, safe.z, 12);
      const nearest = this.world.nearestIntactLandmark(safe.x, safe.z);
      if (nearest) {
        this.aimYaw = Math.atan2(nearest.landmark.x - safe.x, -(nearest.landmark.z - safe.z));
      }
      this.placeBallAtLie(false);

      const done = this.world.demolishedCount();
      if (this.shotsOnStructure > 0 && this.shotsOnStructure % 8 === 0) {
        this.phase = "milestone";
        this.audio.cheer();
        this.ctx.showResults(
          true,
          this.world.theme.name +
            " · Raserade byggnader: " +
            done +
            " · " +
            this.destroyedCount +
            " block · " +
            this.score +
            " p",
        );
        this.ctx.setChoice({
          left: L("Nästa värld", "Next world"),
          right: L("Fortsätt utforska", "Keep exploring"),
          prompt: L("Vänster = Nästa värld · Höger = Fortsätt · 2×rakt = Meny", "Left = Next world · Right = Continue · 2×straight = Menu"),
          onLeft: () => this.nextWorld(),
          onRight: () => {
            this.phase = "ready";
            this.ctx.setChoice(null);
            this.ctx.showResults(false);
            this.ctx.setHint(L("Fortsätt utforska världen! Klicka för att sikta.", "Keep exploring the world! Click to aim."));
          },
          onStraightDouble: () => this.ctx.enterWorld(),
        });
        return;
      }

      this.phase = "ready";
      const targetStr = nearest
        ? nearest.landmark.name + " · " + Math.round(nearest.distance) + " m"
        : "Utforska vidare!";
      this.ctx.setHint(
        (safe.nudged ? L("Bollen lades på fast mark! ", "Ball placed on solid ground! ") : L("Slå vidare härifrån! ", "Play on from here! ")) + targetStr,
      );
      return;
    }

    // Range mode
    const ratio = this.destroyedCount / this.intactTotal;
    if (ratio >= 0.24 || this.shotsOnStructure >= 4) {
      this.phase = "milestone";
      this.audio.cheer();
      this.ctx.showResults(
        true,
        this.world.theme.name +
          " riven: " +
          Math.round(ratio * 100) +
          "% · " +
          this.destroyedCount +
          " block · " +
          this.score +
          " p",
      );
      this.ctx.setChoice({
        left: L("Nästa värld", "Next world"),
        right: L("Öppen värld", "Open world"),
        prompt: L("Vänster = Nästa värld · Höger = Öppen värld · 2×rakt = Meny", "Left = Next world · Right = Open world · 2×straight = Menu"),
        onLeft: () => this.nextWorld(),
        onRight: () => this.setPlayMode("open"),
        onStraightDouble: () => this.ctx.enterWorld(),
      });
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
      if (d.y < 0.35) {
        d.y = 0.35;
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

  render(renderer: THREE.WebGLRenderer): void {
    this.aaaHandle.ensure(renderer);
    renderer.render(this.scene, this.camera);
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(height, 1);
    this.camera.updateProjectionMatrix();
  }

  dispose(): void {
    this.stopVillage();
    this.aaaHandle.dispose();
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

