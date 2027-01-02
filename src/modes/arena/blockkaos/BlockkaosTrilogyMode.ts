import { crowdBody, crowdHead } from "./festivalCrowd";
import { MinePreload } from "./minePreload";
import { getParty } from "../../../core/party";
import { buildVictoryDebrisBurst } from "./voxelHeroKit";
// ============================================================================
// Blockkaos Trilogy Mode — Story (15 stages), Bomb (20 levels), Range (5 modes)
// Implements BOTH GameMode (Three.js InstancedMesh Web fallback) AND HqSource
// (Unreal HQ Open-Source Instanced PBR Voxel Engine via BKVX binary packets).
// ============================================================================

import * as THREE from "three";
import type { GameAudio } from "../../../core/audio";
import type { BallReadyEvent, ShotEvent, ShotImpactEvent } from "../../../core/events";
import { clamp } from "../../../core/events";
import { playerAssistLevel } from "../../fantasy/course/roundSetup";
import { L, getLocale } from "../../../i18n/index";
import {
  createGolfBall,
  createRealGolfBall,
  fitGolfBallToView,
  createGolfTee,
  createReadyRing,
  disposeObject3D,
} from "../../shared/golfBallMesh";
import type { HqFrame, HqSource } from "../../fantasy/course/hq/hqHole";
import type { GameMode, ModeContext, ModeId, ShotStatsView } from "../../types";
import {
  VOXEL_FLAG_DESTRUCTIBLE,
  VOXEL_FLAG_TNT,
  VOXEL_PALETTE,
  VoxelMat,
  MobKind,
  type TrilogyModeId,
  type VoxelExplosionEvent,
  type VoxelMob,
  type VoxelSceneSpec,
} from "./palette";
import { encodeVoxelPacket } from "./voxelPacket";
import { buildThreeChunkMeshes, getVoxelMicroTexture, type ChunkMeshStats, type ChunkSurface } from "./voxelChunkMesher";
import { STORY_STAGES, buildStoryStage } from "./storyStages";
import {
  REGION1_ID,
  REGION2_ID,
  REGION2_PLACES,
  REGION1_QUEST_TARGETS,
  REGION2_QUEST_TARGETS,
  applyRegion2QuestHit,
  isRegion2Stage,
  isRegion2StageDone,
  sampleRegion2CameraTravel,
  REGION1_PLACES,
  applyQuestHit,
  completeRegion1StageByDestruction,
  isRegion1Stage, isStageQuestDone,
  isRegion1StageComplete,
  freshStoryQuestProgress,
  loadStoryQuestProgress,
  resetStoryQuestProgress,
  resetRegion1StageObjectives,
  sampleRegion1CameraTravel,
  region1RingVisible,
  BELL_HOIST_LIFT,
  saveStoryQuestProgress,
  type StoryQuestProgress,
} from "./storyQuest";
import { StoryQuestHud } from "./storyQuestHud";
import { StoryChapterHud } from "./storyChapterHud";
import { region1GroundY, valleyQuestChunks, takeOpeningSurfaces } from "./storyRegion1World";
import { BombFlightTrail } from "./bombFlightTrail";
import { bombChargeTexture } from "./bombChargeTexture";
import { BombPreload } from "./bombPreload";
import { BOMB_LEVELS, buildBombScene } from "./bombLevels";
import { assistKidsBombBall } from "./bombTargetScale";
import { dressStage } from "./festival";
import { RANGE_MODES, buildRangeMode } from "./rangeModes";
import { spotUnderClick, solveClickLaunch, type ClickLaunch, type ClickTrace } from "../../shared/clickAim";

const STORY_BALL_RADIUS = .17;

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

// Sweep past the windmill, over the stalls and around the west rooftops.
// Both paths meet the original valley dive at rest.
const VILLAGE_TOUR = 10;
const villageEye = new THREE.CatmullRomCurve3([
  new THREE.Vector3(59,50,-96), new THREE.Vector3(31,43,-95),
  new THREE.Vector3(-6,40,-87), new THREE.Vector3(-39,39,-65),
  new THREE.Vector3(-51,42,-20), new THREE.Vector3(-26,38,12),
]);
const villageView = new THREE.CatmullRomCurve3([
  new THREE.Vector3(1,5,-55), new THREE.Vector3(2,6,-57),
  new THREE.Vector3(1,6,-52), new THREE.Vector3(2,6,-51),
  new THREE.Vector3(4,6,-54), new THREE.Vector3(6,5,-58),
]);

const MAX_DEBRIS = 420;
const DUMMY = new THREE.Object3D();

export class BlockkaosTrilogyMode implements GameMode, HqSource {
  readonly id: ModeId;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.2, 1800);

  trilogyMode: TrilogyModeId;
  stageIndex = 0;
  spec!: VoxelSceneSpec;
  phase: Phase = "ready";

  // Gameplay counters
  shotsTaken = 0;
  score = 0;
  combo = 0;
  private breached = false;
  private breachBonus = false;
  private readonly shotBanners = new Set<string>();
  destroyedCount = 0;
  totalDestructible = 1;
  mobsBlasted = 0;
  zombieWave = 1;
  private readonly missesBySeat = [0, 0, 0, 0];
  private shotSeat = 0;
  private shotKids = false;

  get missStreak(): number {
    return this.missesBySeat[this.shotSeat];
  }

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
  private collapsed = false;
  private marker: HTMLDivElement | null = null;

  // Queued TNT chain reactions
  private tntQueue: QueuedTnt[] = [];
  private tntQueuedSet = new Set<number>();

  // HQ delta queues (flushed each hqFrame())
  private rebuildSerial = 1;
  private openingReady = false;
  private resident: string | null = null;
  hqResidentKey(): string | null { return this.resident; }
  private hqRemovedQueue: number[] = [];
  private hqExplosionQueue: VoxelExplosionEvent[] = [];
  private hqMobSyncAccum = 0;

  // Three.js Web fallback objects
  private bombPreload?: BombPreload;
  private readonly minePreload = new MinePreload();
  private readonly worldGroup = new THREE.Group();
  private retiredBomb?: THREE.Group;
  private renderedBomb = false;
  private readonly mobGroup = new THREE.Group();
  private readonly fxGroup = new THREE.Group();
  private skyDome: THREE.Mesh | null = null;
  private sunLight: THREE.DirectionalLight | null = null;
  private instancedByMat = new Map<number, { mesh: THREE.InstancedMesh; voxelToInst: Map<number, number> }>();
  private mobBodyMesh: THREE.InstancedMesh | null = null;
  private mobHeadMesh: THREE.InstancedMesh | null = null;
  private debrisMesh: THREE.InstancedMesh | null = null;
  chunkStats: ChunkMeshStats | null = null;
  private bridgeGapCut = false;
  // Chapter hit reactions (real game reactions driven by quest progress changes)
  private rxPrev: { bell: boolean; crown: number; boss: boolean } | null = null;
  private bellSwingT = -1;
  /** 0 = bell hanging in the gate, 1 = hoisted into the belfry (after the bell celebration). */
  private bellHoist = 0;
  private bellHoistT = -1;
  private bellWebLifted = false;
  private hqBellWasLifted = false;
  private mkWebShown = new Map<number, boolean>();
  private kingHitT = -1;
  private kingBurstT = -1;
  private rxShock: THREE.Mesh | null = null;
  private rxCrown: THREE.Group | null = null;
  private rxStars: THREE.Group | null = null;
  private rxCubes: THREE.InstancedMesh | null = null;
  private rxCubeVel: number[][] = [];
  private rxBase = new Map<number, { x: number; y: number; z: number; sx: number; sy: number; sz: number }>();
  private bridgeRebuiltShown = false;
  private tureNpcs: THREE.Group[] = [];
  private questBeacons: THREE.Object3D[] = [];
  private worldChangesGroup: THREE.Group | null = null;
  private debris: DebrisParticle[] = [];
  private chargeShadow?: THREE.Mesh;
  private impactFlash?: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private innerWave?: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private chargeRing: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial> | null = null;
  private ballMesh: THREE.Mesh;
  private readonly bombTrail = new BombFlightTrail();
  private teeMesh: THREE.Object3D;
  private readyRing: THREE.Object3D;

  // Compact HUD bar
  private rangeAim: [number, number, number] | null = null;
  private readonly flightEye = new THREE.Vector3();
  private readonly flightFocus = new THREE.Vector3();
  private cloudVeil?: HTMLDivElement;
  private hudEl: HTMLDivElement | null = null;
  private hudDirty = true;
  // Story Quest state, HUD & smooth camera travel along the valley road
  storyQuestProgress: StoryQuestProgress = loadStoryQuestProgress();
  private storyQuestHud = new StoryQuestHud();
  private storyChapterHud = new StoryChapterHud();
  private gateTime = -1;
  private guideLift = 0;
  private guideTurn = 0;
  private guidePoint = 0;
  private guideParts: number[] = [];
  private gateParts: number[] = [];
  private doorLift = 0;

  // Stage the closing portcullis without mutating collision or save data.
  private setDoorLift(height:number) {
    if (this.doorLift === height) return;
    this.doorLift = height;
    for (const vi of this.gateParts) {
      const v = this.spec.voxels[vi];
      if (v.alive) this.rxSetVoxel(vi,v.x,v.y+height,v.z,v.sx,v.sy,v.sz);
    }
  }

  private stageRaid() {
    if (this.spec.stageId !== "act1-village-gate") return;
    const t = this.gateTime - VILLAGE_TOUR;
    const drop = THREE.MathUtils.clamp((t-4.1)/.58,0,1);
    this.setDoorLift(this.gateTime < 0 ? 0 : 5.2*(1-drop*drop));
    for (const m of this.spec.mobs) {
      if (m.kind !== MobKind.ZOMBIE || m.patrolR !== 0) continue;
      const side = m.homeX < 4 ? -1 : 1;
      const rear = !Number.isInteger(m.homeX);
      const run = THREE.MathUtils.smoothstep(t,rear ? 2.12 : 1.65,7.7);
      const scatter = THREE.MathUtils.smoothstep(t,4.4,7.8);
      m.x = 4+(m.homeX-4)*(1+.85*run)+side*19*scatter;
      m.z = m.homeZ + (rear ? -2 : 1) + 22*run;
      m.yaw = side*scatter*1.35+.14*Math.sin(t*7+m.id);
      m.y = t < .45 ? -300 : region1GroundY(m.x,m.z)+.32*Math.abs(Math.sin(t*9+m.id))
        - 4*(1-THREE.MathUtils.smoothstep(t,.45,1.35));
    }
  }

  private introduceGate(): void {
    if (this.spec.stageId !== "act1-village-gate" || this.storyQuestProgress.region1.bellRung ||
        this.shotsTaken || typeof document === "undefined" || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    this.gateTime = 0;
    this.prepareAssembly();
    this.poseAssembly(false);
    this.stageRaid();
    this.updateCamera(1);
    this.renderHud();
  }

  private finishTravel(): void {
    if (this.travelTimer >= this.travelDuration) return;
    this.travelTimer = this.travelDuration;
    this.poseAssembly(false);
    this.poseKeep(0,false);
    this.updateCamera(1);
    this.hudDirty = true;
  }

  private finishIntro(): void {
    if (this.gateTime < 0) return;
    this.gateTime = -1;
    this.poseAssembly(false);
    this.stageRaid();
    this.syncWebMobs();
    this.liftGuide(0);
    this.updateCamera(1);
    this.hudDirty = true;
  }

  // Keep the gesture visual only. Collision and the quest packet stay at rest.
  private guidePose(vi: number) {
    const v = this.spec.voxels[vi];
    const eye = v.tag === "trail-guide-eye";
    const paw = v.tag === "trail-guide-paw" ? this.guidePoint : 0;
    const dip = v.tag === "trail-guide-ear" ? this.guideTurn * .24 : 0;
    const mouth = v.tag === "trail-guide-mouth" ? this.guidePoint : 0;
    return {
      x: v.x - (eye ? .18 * this.guideTurn : 0) - .26 * paw,
      y: v.y + this.guideLift + .64 * paw - dip, z: v.z,
      sx: 1 + 1.15 * paw, sy: 1 + mouth, angle: -paw * .61,
    };
  }

  private liftGuide(height: number, turn = 0, point = 0): void {
    if (this.guideLift === height && this.guideTurn === turn && this.guidePoint === point) return;
    this.guideLift = height;
    this.guideTurn = turn;
    this.guidePoint = point;
    for (const vi of this.guideParts) {
      const v = this.spec.voxels[vi];
      if (!v.alive) continue;
      const p = this.guidePose(vi);
      this.rxSetVoxel(vi, p.x, p.y, p.z, v.sx * p.sx, v.sy * p.sy, v.sz, p.angle);
    }
  }
  private chapterHudTick = 0;
  private cheerClock = 0;
  private cartParts: number[] = [];
  private cartTravel = -1;

  private golemParts: number[] = [];
  private leftSlide = 0;
  private rightSlide = 0;
  private fallTime = 0;
  private lastCoreHits = -1;

  private updateGolem(dt: number, hq = false): void {
    if (!this.golemParts.length) return;
    const r = this.storyQuestProgress.region2;
    if (!hq) {
      // Do not upload entire material buffers for a stationary shield.
      if (!r.golemDefeated && this.leftSlide === Number(r.shoulderLeft) &&
          this.rightSlide === Number(r.shoulderRight) && this.lastCoreHits === r.golemCoreHits) return;
      this.lastCoreHits = r.golemCoreHits;
      this.leftSlide = r.shoulderLeft ? Math.min(1,this.leftSlide+dt*2.7) : 0;
      this.rightSlide = r.shoulderRight ? Math.min(1,this.rightSlide+dt*2.7) : 0;
      if (r.golemDefeated) this.fallTime = Math.min(1.45,this.fallTime+dt);
    }
    const t = this.fallTime;
    for (const vi of this.golemParts) {
      const v = this.spec.voxels[vi];
      if (!v.alive) continue;
      if (t >= 1.45 && !hq) {
        v.alive = false;
        this.hqRemovedQueue.push(vi);
        this.hideWebVoxel(vi,v.mat);
        continue;
      }
      const shield = v.tag === "golem-shield", crack = v.tag === "golem-crack";
      if (!t && !shield && !crack) continue;
      const slide = v.x < 0 ? this.leftSlide : this.rightSlide;
      const shift = shield ? Math.sign(v.x)*3.9*THREE.MathUtils.smoothstep(slide,0,1) : 0;
      const x = v.x+shift+v.x*t*.46;
      const y = v.y+(v.y-26)*.55*t-24*t*t;
      const z = v.z+(crack && r.golemCoreHits ? 1.36 : 0)+t*(vi%5);
      const angle = t*((vi%7)-3)*.65;
      if (hq) this.hqMove(vi,x,y,z,angle,1,1,1);
      else this.rxSetVoxel(vi,x,y,z,v.sx,v.sy,v.sz,angle);
    }
    if (!hq && t>=1.45) this.golemParts = [];
  }

  private vaultParts: number[] = [];
  private vaultPose = -1;

  private updateVault(hq: boolean): void {
    if (!this.vaultParts.length) return;
    const r = this.storyQuestProgress.region2;
    const elapsed = this.phase === "stageClear" ? 4-this.autoAdvanceTimer : 0;
    const open = this.stageIndex > 4 ? 1 : r.stage1Done ? THREE.MathUtils.smoothstep(elapsed,.85,3.35) : 0;
    const pose = +r.pillarCyan + 2*(+r.pillarMagenta) + 4*(+r.pillarGold) + 8*open;
    if (!hq && pose === this.vaultPose) return;
    if (!hq) this.vaultPose = pose;
    for (const vi of this.vaultParts) {
      const v = this.spec.voxels[vi];
      const lit = v.tag === "vault-r2-pillar-cyan" ? r.pillarCyan
        : v.tag === "vault-r2-pillar-magenta" ? r.pillarMagenta
        : v.tag === "vault-r2-pillar-gold" && r.pillarGold;
      const y = v.y-38*open, z = v.z+(lit ? 2.85 : 0);
      if (hq) this.hqMove(vi,v.x,y,z,0,1,1,1);
      else this.rxSetVoxel(vi,v.x,y,z,v.sx,v.sy,v.sz);
    }
  }

  private clearSpentControls(): void {
    // A glancing impact can trigger a switch without breaking every block.
    // Keep the rails clear even when restoring a partially completed save.
    const r = this.storyQuestProgress.region2;
    this.spec.voxels.forEach((v,i) => {
      if (!v.alive || !((r.switchLeft && v.tag === "r2-switch-left") ||
          (r.switchRight && v.tag === "r2-switch-right") ||
          (r.shoulderLeft && v.tag === "r2-shoulder-left") ||
          (r.shoulderRight && v.tag === "r2-shoulder-right") ||
          (r.pillarCyan && v.tag === "r2-pillar-cyan") ||
          (r.pillarMagenta && v.tag === "r2-pillar-magenta") ||
          (r.pillarGold && v.tag === "r2-pillar-gold"))) return;
      v.alive = false;
      this.hideWebVoxel(i,v.mat);
      this.hqRemovedQueue.push(i);
    });
  }

  private updateCart(hq: boolean): void {
    if (!this.cartParts.length) return;
    const complete = this.storyQuestProgress.region2.stage0Done;
    const u = !complete ? 0 : this.stageIndex === 3 && this.phase === "stageClear"
      ? THREE.MathUtils.smoothstep(4-this.autoAdvanceTimer,.35,3.55)
      : this.stageIndex === 3 ? 0 : 1;
    if (!hq && u === this.cartTravel) return;
    if (!hq) this.cartTravel = u;
    const hop = Math.abs(Math.sin(u*Math.PI*4))*.85;
    for (const vi of this.cartParts) {
      const v = this.spec.voxels[vi];
      const x = v.x+38*u, y = v.y+(v.tag==="ore-passenger" ? hop : 0);
      if (hq) this.hqMove(vi,x,y,v.z,0,1,1,1);
      else this.rxSetVoxel(vi,x,y,v.z,v.sx,v.sy,v.sz);
    }
  }

  // Visual transforms only. Physics and shot targeting use the authored positions.
  private assembly: {i:number; delay:number; spin:number}[] = [];
  private assemblyWebActive = false;
  private assemblyHqActive = false;

  private prepareAssembly(): void {
    this.assembly = [];
    this.assemblyWebActive = this.assemblyHqActive = false;
    if (!this.travelDuration && this.gateTime < 0) return;
    if (this.trilogyMode !== "story") {
      // Keep terrain and trees as a stable backdrop. On precision ranges the
      // flag and putting surface share a tag, but the supporting rock stays put.
      const greens = new Set(this.spec.greens?.map(g=>this.spec.stageId === "classic" ? "green-"+g.distM : g.name));
      let height = 1;
      this.spec.voxels.forEach((v,i) => {
        if (v.tag === "tree" || v.tag === "scenery" || !v.alive) return;
        if (!(v.flags & VOXEL_FLAG_DESTRUCTIBLE) && !(v.tag && greens.has(v.tag))) return;
        height = Math.max(height,v.y);
        this.assembly.push({i,delay:0,spin:Math.sin(i*17.53)});
      });
      for (const part of this.assembly) {
        const v = this.spec.voxels[part.i];
        // Sweep across the scene, with low blocks leading each column.
        const wave = .5+.5*Math.sin(.072*v.x+.046*v.z);
        part.delay = .025+.29*Math.max(0,v.y)/height+.13*wave+.02*part.spin;
      }
      return;
    }
    if (this.stageIndex < 6) {
      // Only animate the approaching landmark in the shared valley and mine.
      // Keep doors, cart, shield, bell and king on their own quest timelines.
      const tags = [
        ["p-tower","p-pillar","p1-prop"],
        ["p-tower","p-pillar","quest-tnt-left","quest-tnt-right"],
        ["p3-wall","p-pillar","quest-crystal-left","quest-crystal-right"],
        ["r2-switch-left","r2-switch-right"],
        ["r2-pillar-cyan","r2-pillar-magenta","r2-pillar-gold"],
        ["r2-golem-body","r2-golem-core","r2-shoulder-left","r2-shoulder-right"],
      ][this.stageIndex];
      const bounds = this.spec.stageVoxelBounds;
      let bottom = Infinity, top = -Infinity;
      this.spec.voxels.forEach((v,i) => {
        if (!v.alive || !v.tag || !tags.includes(v.tag)) return;
        if (bounds && (v.z < bounds.zMin || v.z > bounds.zMax)) return;
        bottom = Math.min(bottom,v.y);
        top = Math.max(top,v.y);
        this.assembly.push({i,delay:0,spin:Math.sin(i*17.53)});
      });
      for (const part of this.assembly) {
        const v = this.spec.voxels[part.i];
        const layer = (v.y-bottom)/Math.max(1,top-bottom);
        part.delay = .12+.24*layer+.095*(.5+.5*Math.sin(.11*v.x+.16*v.z));
      }
      return;
    }
    const tags = new Set(["bridge","twin","wall","fort","citadel","skybridge","oasis","obelisk",
      "pyramid","pillar","lava-tower","forge-lock","forge-frame","bastion","rampart","spire","keep-heart","keep-gem"]);
    this.spec.voxels.forEach((v,i) => {
      if (!v.tag || !tags.has(v.tag)) return;
      // Build low courses first, rippling out along the walls in both directions.
      const wave = .5+.5*Math.sin(v.x*.77+v.z*.45);
      const delay = .055 + Math.min(.32,Math.max(0,v.y)*.016) + .086*wave;
      this.assembly.push({i,delay,spin:Math.sin(i*17.53)});
    });
  }

  private dropHeight(t:number): number {
    if (t <= 0) return 38;
    if (t < .21) return 38*(1-(t/.21)**2);
    const bounce = (t-.21)/.055;
    return bounce < 1 ? 1.6*bounce*(1-bounce) : 0;
  }

  private poseAssembly(hq:boolean): void {
    if (!this.assembly.length) return;
    const u = this.gateTime >= 0 ? this.gateTime/VILLAGE_TOUR
      : this.travelDuration ? this.travelTimer/this.travelDuration : 1;
    const active = u < .74;
    if (!active && !(hq ? this.assemblyHqActive : this.assemblyWebActive)) return;
    if (hq) this.assemblyHqActive = active;
    else this.assemblyWebActive = active;
    for (const {i,delay,spin} of this.assembly) {
      const v = this.spec.voxels[i];
      if (!v.alive) continue;
      const h = this.dropHeight(u-delay);
      const tilt = spin*h*.017;
      const x = v.x+tilt*4;
      if (hq) this.hqMove(i,x,v.y+h,v.z,tilt,1,1,1);
      else this.rxSetVoxel(i,x,v.y+h,v.z,v.sx,v.sy,v.sz,tilt);
    }
  }

  private keep?: { lock: number; heart: number; bars: number[]; gem: number[]; opening: number; last: number };

  private poseKeep(dt: number, hq: boolean): void {
    const gate = this.keep;
    if (!gate) return;
    const locked = this.spec.voxels[gate.lock].alive;
    if (!locked && !hq) gate.opening = Math.min(1,gate.opening + dt*1.35);
    const entry = this.travelDuration ? this.travelTimer / this.travelDuration : 1;
    const opening = -16*THREE.MathUtils.smoothstep(gate.opening,0,1);
    // A small pulse links the newly exposed gem to the next objective.
    if (!locked && this.spec.voxels[gate.heart].alive) {
      const k = 1+.08*Math.sin(5*this.elapsed);
      for (const i of gate.gem) {
        const v = this.spec.voxels[i];
        if (!v.alive) continue;
        const y = 8.5+(v.y-8.5)*k;
        if (hq) this.hqMove(i,v.x*k,y,v.z,0,k,k,1);
        else this.rxSetVoxel(i,v.x*k,y,v.z,v.sx*k,v.sy*k,v.sz);
      }
    }
    const pose = entry < .75 ? entry : 1+opening;
    if (!hq && gate.last === pose) return;
    if (!hq) gate.last = pose;
    for (const i of gate.bars) {
      const v = this.spec.voxels[i];
      if (!v.alive) continue;
      const delay = i === gate.lock ? .47 : v.sx > 5 ? .415 : .29+.015*Math.abs(v.x);
      const lift = opening + this.dropHeight(entry-delay);
      if (hq) this.hqMove(i,v.x,v.y+lift,v.z,0,1,1,1);
      else this.rxSetVoxel(i,v.x,v.y+lift,v.z,v.sx,v.sy,v.sz);
    }
  }

  private forgeGates: { lock: number; flames: number[]; cooled: number; last: number }[] = [];

  private poseForge(dt: number, hq: boolean): void {
    for (const gate of this.forgeGates) {
      const active = this.spec.voxels[gate.lock].alive;
      if (!active && !hq) gate.cooled = Math.min(1,gate.cooled+dt);
      const entry = this.travelDuration ? this.travelTimer / this.travelDuration : 1;
      const heat = THREE.MathUtils.smoothstep(entry,.12,.55)*(1-THREE.MathUtils.smoothstep(gate.cooled,0,1));
      if (!hq && gate.last === heat) continue;
      if (!hq) gate.last = heat;
      for (const i of gate.flames) {
        const v = this.spec.voxels[i];
        // Fire spreads from each tower toward the middle and drains back.
        const scale = THREE.MathUtils.smoothstep(heat*1.35-(12-Math.abs(v.x))*.029,0,1);
        const y = scale === 0 ? -100 : v.y*scale;
        if (hq) this.hqMove(i,v.x,y,v.z,0,1,scale || .001,1);
        else this.rxSetVoxel(i,v.x,y,v.z,v.sx,v.sy*(scale || .001),v.sz);
      }
    }
  }

  private realmBossParts: number[] = [];
  private realmBossMoving = false;

  // Animate only during the camera pass and after victory. During play every visible block
  // occupies its real collision bounds. Surviving pieces fall at victory.
  private poseRealmBoss(hq: boolean): void {
    if (!this.realmBossParts.length) return;
    const u = this.travelDuration ? this.travelTimer / this.travelDuration : 1;
    const pharaoh = this.spec.stageId === "act4-pharaoh-colossus";
    const fall = this.phase === "stageClear" ? Math.max(0,(pharaoh ? 4 : 5.5)-this.autoAdvanceTimer) : 0;
    const rise = THREE.MathUtils.smoothstep(u,.08,.56);
    const salute = THREE.MathUtils.smoothstep(u,.33,.62)*(1-THREE.MathUtils.smoothstep(u,.68,.94));
    const moving = u < 1 || fall > 0;
    if (!hq && !moving && !this.realmBossMoving) return;
    if (!hq) this.realmBossMoving = moving;
    const flap = Math.sin(6*Math.PI*u)*.31*Math.sin(Math.PI*u);
    for (const vi of this.realmBossParts) {
      const v = this.spec.voxels[vi];
      if (!v.alive) continue;
      const side = Math.sign(v.x);
      if (pharaoh) {
        // Rise from the sand, lift the arms to expose the charge, then
        // return to the exact authored collision pose before accepting play.
        const arm = v.tag === "boss" && Math.abs(v.x)>5.5;
        const sink = THREE.MathUtils.smoothstep(fall,0,1.85);
        const angle = arm ? side*(1.9*salute + .85*Math.sin(Math.PI*sink)) : 0;
        const lever = arm ? v.sy*.43 : 0;
        const x = v.x + lever*Math.sin(angle);
        const y = v.y + lever*(1-Math.cos(angle)) - 23*(1-rise) - 25*sink;
        if (hq) this.hqMove(vi,x,y,v.z,angle,1,1,1);
        else this.rxSetVoxel(vi,x,y,v.z,v.sx,v.sy,v.sz,angle);
        continue;
      }
      const wing = v.tag === "dragon-wing";
      const t = Math.min(2,Math.max(0,fall-.025*Math.abs(v.x)));
      const angle = wing ? side*(flap-.55*t) : 0;
      const dx = v.x-side*5, dy = v.y-16;
      const x = side*5+dx*Math.cos(angle)-dy*Math.sin(angle);
      const y = 16+dx*Math.sin(angle)+dy*Math.cos(angle)-15*t*t;
      if (hq) this.hqMove(vi,x,y,v.z,angle,1,1,1);
      else this.rxSetVoxel(vi,x,y,v.z,v.sx,v.sy,v.sz,angle);
    }
  }
  private travelSkipHandler: ((ev: PointerEvent) => void) | null = null;
  private cheerStart = [-100, -100, -100];
  private shotSerial = 0;
  private crownedShots = new Set<number>();
  private bossImpactShot = -1;
  travelFromStage = -1;
  travelToStage = -1;
  travelTimer = 0;
  travelDuration = 0;
  region1BannerTimer = 0;
  camOverride: { pos: [number, number, number]; look: [number, number, number] } | null = null;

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
    const skyGeo = new THREE.SphereGeometry(1350, 28, 16);
    const skyPos = skyGeo.attributes.position;
    const skyCols = new Float32Array(skyPos.count * 3);
    const cZenith = new THREE.Color(0x1368de);
    const cMid = new THREE.Color(0x47b0ff);
    const cHoriz = new THREE.Color(0xc8ecff);
    const tmpC = new THREE.Color();
    for (let i = 0; i < skyPos.count; i++) {
      const ny = Math.max(0, skyPos.getY(i) / 1350);
      if (ny < 0.25) tmpC.copy(cHoriz).lerp(cMid, ny / 0.25);
      else tmpC.copy(cMid).lerp(cZenith, Math.pow((ny - 0.25) / 0.75, 0.8));
      skyCols[i * 3] = tmpC.r; skyCols[i * 3 + 1] = tmpC.g; skyCols[i * 3 + 2] = tmpC.b;
    }
    skyGeo.setAttribute("color", new THREE.BufferAttribute(skyCols, 3));
    const skyMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false });
    this.skyDome = new THREE.Mesh(skyGeo, skyMat);
    this.scene.add(this.skyDome);

    this.scene.add(this.worldGroup, this.mobGroup, this.fxGroup);

    this.ballMesh = initialMode === "bomb" ? createRealGolfBall() : createGolfBall(initialMode === "story" ? STORY_BALL_RADIUS : undefined);
    this.teeMesh = createGolfTee();
    this.readyRing = createReadyRing();
    // Keep the tee legible against pale sand without changing the ball.
    this.readyRing.add(new THREE.Mesh(
      new THREE.RingGeometry(0.28, 0.315, 32),
      new THREE.MeshBasicMaterial({ color: 0x182535, side: THREE.DoubleSide }),
    ));
    this.scene.add(this.ballMesh, this.teeMesh, this.readyRing);

    // Pooled debris InstancedMesh for Web fallback
    const dGeo = new THREE.BoxGeometry(1, 1, 1);
    const dMat = new THREE.MeshStandardMaterial({ roughness: 0.65, metalness: 0.08 });
    this.debrisMesh = new THREE.InstancedMesh(dGeo, dMat, MAX_DEBRIS);
    this.debrisMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // The first render has zero debris. Its empty bounding sphere stays
    // cached when the instance count grows, hiding later impacts.
    this.debrisMesh.frustumCulled = false;
    this.debrisMesh.count = 0;
    this.fxGroup.add(this.debrisMesh, this.bombTrail.mesh);

    const ringGeo = new THREE.RingGeometry(0.8, 1.6, 36);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xffd028, side: THREE.DoubleSide, transparent: true, opacity: 0.85 });
    this.chargeRing = new THREE.Mesh(ringGeo, ringMat);
    const inner = new THREE.RingGeometry(.32,.72,36).rotateX(-Math.PI/2);
    this.innerWave = new THREE.Mesh(inner, new THREE.MeshBasicMaterial({
      color: 0xfffce4, side: THREE.DoubleSide, toneMapped:false, transparent:true, depthWrite:false,
    }));
    this.chargeRing.add(this.innerWave);
    // One camera-facing fan, built once. Short gold rays alternate with long white spikes.
    const positions: number[] = [], colors: number[] = [];
    for (let i = 0; i < 32; i++) {
      const a = i * Math.PI / 16;
      const length = i % 2 ? .54 : i % 4 ? .8 : 1;
      const w = i % 2 ? .11 : .065;
      const x = Math.cos(a), y = Math.sin(a);
      positions.push(-y*w,x*w,0, y*w,-x*w,0, x*length,y*length,0);
      colors.push(1,1,.85, 1,1,.85, 1,i%2 ? .36 : .85,.04);
    }
    const fan = new THREE.BufferGeometry();
    fan.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    fan.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    this.impactFlash = new THREE.Mesh(fan, new THREE.MeshBasicMaterial({
      vertexColors:true, transparent:true, depthWrite:false, toneMapped:false, side:THREE.DoubleSide,
    }));
    this.impactFlash.visible = false;
    this.fxGroup.add(this.impactFlash);
    this.chargeShadow = new THREE.Mesh(new THREE.CircleGeometry(.65, 20).rotateX(-Math.PI/2),
      new THREE.MeshBasicMaterial({ color:0x151628, transparent:true, opacity:.84, depthWrite:false }));
    this.chargeShadow.visible = false;
    this.fxGroup.add(this.chargeShadow);
    this.chargeRing.visible = false;
    this.fxGroup.add(this.chargeRing);

    // Quest flags survive closing the game. Never put a returning player
    // in front of an already-open gate with no remaining objective.
    let openingStage = this.trilogyMode === "range" ? 1 : 0;
    if (this.trilogyMode === "story") {
      while (openingStage < 6 && (openingStage < 3
        ? isStageQuestDone(this.storyQuestProgress,openingStage)
        : isRegion2StageDone(this.storyQuestProgress,openingStage))) openingStage++;
    }
    if (openingStage === 6) {
      const checkpoint = STORY_STAGES.findIndex(stage => stage.id === this.storyQuestProgress.nextLandmarkId);
      if (checkpoint >= 6) openingStage = checkpoint;
    }
    this.loadStage(openingStage);
    this.openingReady = true;
  }

  // --------------------------------------------------------------------------
  // Public API (for menu, HUD, and automated tests)
  // --------------------------------------------------------------------------

  setTrilogyMode(next: TrilogyModeId, stageIdx = next === "range" ? 1 : 0): void {
    if ((next === "bomb") !== (this.trilogyMode === "bomb")) {
      this.scene.remove(this.ballMesh);
      disposeObject3D(this.ballMesh);
      this.ballMesh = next === "bomb" ? createRealGolfBall() : createGolfBall(next === "story" ? STORY_BALL_RADIUS : undefined);
      this.scene.add(this.ballMesh);
    }
    if (next !== "bomb") {
      this.bombPreload?.cancel();
      this.bombPreload = undefined;
    } else this.bombPreload ??= new BombPreload();
    this.trilogyMode = next;
    this.loadStage(stageIdx);
  }

  private requestStage(index: number, rebuild = false): void {
    if (!this.bombPreload || this.trilogyMode !== "bomb") return this.loadStage(index, rebuild);
    this.autoAdvanceTimer = -1;
    this.bombPreload.request(index, () => this.loadStage(index, rebuild));
  }

  loadStage(index: number, forceRebuild = false): void {
    this.finishIntro();
    // A fast skip may overlap the last explosion of the previous stage.
    this.shakeTime = this.shakeMag = 0;
    // A direct stage load supersedes an outstanding menu jump.
    if (this.bombPreload?.switching) this.bombPreload.cancel();
    // The shot panel includes the old stage name. Clear it on both
    // automatic progression and manual changes, without posting a score.
    if (this.spec) this.ctx.showStats(null);
    this.openingReady = false;
    let opening: ChunkSurface[] | undefined;
    let bombTerrain: ReturnType<typeof buildThreeChunkMeshes> | undefined;
    const prevRegion = this.spec?.regionId;
    const prevStage = this.stageIndex;
    const normalizedStoryIdx = this.trilogyMode === "story" ? ((index % STORY_STAGES.length) + STORY_STAGES.length) % STORY_STAGES.length : index;
    const seamlessRegion1 = !forceRebuild && this.trilogyMode === "story" && ((prevRegion === REGION1_ID && isRegion1Stage(normalizedStoryIdx) && isRegion1Stage(prevStage)) || (prevRegion === REGION2_ID && isRegion2Stage(normalizedStoryIdx) && isRegion2Stage(prevStage))) && prevStage !== normalizedStoryIdx;
    // Only forward travel can reuse a map. On backtracking the renderer may
    // have culled terrain behind the previous tee, so request a fresh packet.
    this.resident = seamlessRegion1 && normalizedStoryIdx === prevStage + 1
      ? this.resident ?? this.hqKey() : null;
    if (seamlessRegion1) {
      const place = isRegion2Stage(normalizedStoryIdx) ? REGION2_PLACES[normalizedStoryIdx - 3] : REGION1_PLACES[normalizedStoryIdx];
      this.spec.stageId = place.stageId;
      this.spec.stageIndex = normalizedStoryIdx;
      this.spec.titleSv = place.title.sv;
      this.spec.titleEn = place.title.en;
      this.spec.subtitleSv = place.subtitle.sv;
      this.spec.subtitleEn = place.subtitle.en;
      this.spec.objectiveSv = place.dialogue.start.sv;
      this.spec.objectiveEn = place.dialogue.start.en;
      this.spec.teePos = [...place.teePos];
      this.spec.targetPos = [...place.targetPos];
      this.spec.parShots = normalizedStoryIdx === 2 ? 4 : 3;
      this.spec.targetDestructionPct = normalizedStoryIdx === 0 ? 32 : normalizedStoryIdx === 1 ? 35 : 38;
      this.spec.stageVoxelBounds = { zMin: place.zMin, zMax: place.zMax };
      this.travelFromStage = prevStage;
      this.travelToStage = normalizedStoryIdx;
      this.travelTimer = 0;
      this.travelDuration = normalizedStoryIdx === prevStage + 1
        ? (isRegion2Stage(prevStage) ? 4.8 : prevStage === 0 ? 4.5 : 5.5) : 0;
    } else {
      this.travelFromStage = -1;
      this.travelToStage = -1;
      this.travelTimer = 0;
      const forward = !forceRebuild && this.spec?.mode === "story" && this.trilogyMode === "story" && normalizedStoryIdx === prevStage + 1;
      // Restoring a saved game has no outgoing scene. Start at the
      // landmark reveal, or follow the previous road inside a shared map.
      const resume = !this.spec && this.trilogyMode === "story" && normalizedStoryIdx > 0;
      this.travelDuration = this.trilogyMode !== "story" ? 2.4 : forward || resume ? 5.2 : 0;
      if (forward || resume) {
        this.travelFromStage = normalizedStoryIdx - 1;
        this.travelToStage = normalizedStoryIdx;
      }
      if (this.trilogyMode === "story") {
        this.spec = buildStoryStage(index, this.minePreload.realmChunks(normalizedStoryIdx));
      } else if (this.trilogyMode === "bomb") {
        const prepared = this.bombPreload?.take(index);
        this.spec = prepared?.spec ?? buildBombScene(index);
        bombTerrain = prepared?.built;
      } else {
        this.spec = buildRangeMode(index);
      }
      dressStage(this.spec);
      this.golemParts = [];
      this.fallTime = 0;
      this.lastCoreHits = -1;
      this.leftSlide = this.storyQuestProgress.region2.shoulderLeft ? 1 : 0;
      this.rightSlide = this.storyQuestProgress.region2.shoulderRight ? 1 : 0;
      this.vaultParts = [];
      this.vaultPose = -1;
      this.cartParts = [];
      this.cartTravel = -1;
      if (this.spec.regionId === REGION2_ID) this.spec.voxels.forEach((v,i) => {
        if (v.tag?.includes("golem-") || v.tag?.startsWith("r2-shoulder-")) this.golemParts.push(i);
        if (v.tag?.startsWith("vault-")) this.vaultParts.push(i);
        if (v.tag === "ore-cart" || v.tag === "ore-passenger") this.cartParts.push(i);
      });
      this.keep = undefined;
      if (this.spec.stageId === "act5-dragon-ramparts") {
        const lock = this.spec.voxels.findIndex(v => v.tag === "keep-lock");
        const heart = this.spec.voxels.findIndex(v => v.tag === "keep-heart");
        const bars = [lock];
        this.spec.voxels.forEach((v,i) => { if (v.tag === "portcullis") bars.push(i); });
        const gem = [heart];
        this.spec.voxels.forEach((v,i) => { if (v.tag === "keep-gem") gem.push(i); });
        this.keep = {lock,heart,bars,gem,opening:0,last:-1};
      }
      this.forgeGates = [];
      if (this.spec.stageId === "act5-lava-bridge") {
        this.spec.voxels.forEach((v,lock) => {
          if (v.tag !== "forge-lock") return;
          const flames: number[] = [];
          this.spec.voxels.forEach((f,i) => {
            if (f.tag === "forge-fire" && f.x*v.x>0) flames.push(i);
          });
          this.forgeGates.push({lock,flames,cooled:0,last:-1});
        });
      }
      this.realmBossParts = [];
      this.realmBossMoving = false;
      if (this.spec.stageId === "act5-voxel-dragon" || this.spec.stageId === "act4-pharaoh-colossus") this.spec.voxels.forEach((v,i) => {
        if (v.tag === "dragon-wing" || v.tag === "boss") this.realmBossParts.push(i);
      });
      this.guideParts = [];
      this.gateParts = [];
      if (this.spec.regionId === REGION1_ID) this.spec.voxels.forEach((v, i) => {
        if (v.tag === "p1-gate") this.gateParts.push(i);
        if (v.tag?.startsWith("trail-guide")) this.guideParts.push(i);
      });
      this.collisionGrid = null;
    }
    if (this.spec.regionId === REGION1_ID && this.spec.terrainChunks) {
      const { tntLeft, tntRight } = this.storyQuestProgress.region1;
      const repaired = tntLeft && tntRight;
      opening = takeOpeningSurfaces(this.spec.terrainChunks, repaired);
      this.spec.terrainChunks = valleyQuestChunks(this.spec.terrainChunks, repaired);
    }
    if (this.spec.regionId && this.spec.groundAt) {
      const tee = this.spec.teePos;
      tee[1] = this.spec.groundAt(tee[0], tee[2]) + .25;
    }
    this.stageIndex = this.spec.stageIndex;
    this.autoAdvanceTimer = -1; // any (manual) level load cancels a pending auto-advance
    this.rebuildSerial++;
    this.phase = "ready";
    this.shotsTaken = 0;
    this.combo = 0;
    this.breached = false;
    this.breachBonus = false;
    this.shotBanners.clear();
    this.destroyedCount = 0;
    this.collapsed = false;
    this.mobsBlasted = 0;
    this.zombieWave = 1;
    this.missesBySeat.fill(0);
    this.starsEarned = 0;
    this.epicCamActive = false;
    this.epicCamBlend = 0;
    this.tntQueue = [];
    this.tntQueuedSet.clear();
    this.hqRemovedQueue = [];
    this.hqMovedQueue = [];
    this.hqExplosionQueue = [];
    if (this.resident) this.applyCompletedQuestRemovals();
    this.debris = [];
    if (this.debrisMesh) this.debrisMesh.count = 0;
    if (this.chargeShadow) this.chargeShadow.visible = false;
    if (this.impactFlash) this.impactFlash.visible = false;
    if (this.innerWave) this.innerWave.material.opacity = 1;
    if (this.chargeRing) this.chargeRing.visible = false;

    const bounds = this.spec.stageVoxelBounds;
    this.totalDestructible = Math.max(
      1,
      this.spec.voxels.reduce((acc, v) => {
        if (!v.alive || v.tag === "tree" || !(v.flags & VOXEL_FLAG_DESTRUCTIBLE)) return acc;
        if (bounds && (v.z < bounds.zMin || v.z > bounds.zMax)) return acc;
        return acc + 1;
      }, 0),
    );

    // Apply vivid sky & fog for this stage (wider horizon for continuous Region 1 valley)
    this.scene.background = new THREE.Color(this.spec.skyTopHex).lerp(new THREE.Color(this.spec.skyHorizonHex), 0.45);
    if (this.sunLight) { const [tx, ty, tz] = this.spec.targetPos; this.sunLight.target.position.set(tx, ty, tz); this.sunLight.position.set(tx + 75, ty + 138, tz + 65); }
    this.scene.fog = (this.spec.regionId === REGION1_ID || this.spec.regionId === REGION2_ID) ? new THREE.FogExp2(this.spec.regionId === REGION2_ID ? 0xa4daff : 0x9cd6ff, 0.00052) : new THREE.Fog(this.spec.fogHex, 150, 440);

    if (this.trilogyMode === "story" && this.stageIndex >= 6) {
      this.scene.fog = new THREE.Fog(this.spec.fogHex, 65, 245);
    }
    this.prepareAssembly();
    if (!seamlessRegion1) this.rebuildWebMeshes(opening, bombTerrain);
    this.poseAssembly(false);
    this.poseKeep(0,false);
    if (this.cartParts.length) {
      this.clearSpentControls();
      this.updateCart(false);
      this.updateVault(false);
    }
    // Prepare the next map during play, including its mesh buffers.
    if (this.spec.regionId === REGION1_ID && this.stageIndex === 2) this.minePreload.start();
    else if (this.trilogyMode === "story" && this.stageIndex >= 5 && this.stageIndex + 1 < STORY_STAGES.length) this.minePreload.start(this.stageIndex + 1);
    else this.minePreload.cancel();
    if (this.trilogyMode === "story" && isRegion1Stage(this.stageIndex)) {
      this.storyQuestProgress.region1.activeStage = this.spec.stageId;
      saveStoryQuestProgress(this.storyQuestProgress);
    }
    this.resetBallToTee();
    this.aimAtTarget();
    if (!seamlessRegion1 || !this.travelDuration) this.updateCamera(1);
    this.showStageObjective();
    this.bombPreload?.start(this.stageIndex);
  }

  private showStageObjective(): void {
    this.ctx.setHint((this.spec.regionId === REGION1_ID || this.spec.regionId === REGION2_ID) ? "" : L(this.spec.objectiveSv, this.spec.objectiveEn));
    this.hudDirty = true;
    this.renderHud();
  }

  rebuild(): void {
    if (this.trilogyMode === "story" && isRegion1Stage(this.stageIndex)) {
      resetRegion1StageObjectives(this.storyQuestProgress, this.stageIndex);
    }
    if (this.spec.regionId === REGION2_ID) {
      const r = this.storyQuestProgress.region2;
      if (this.stageIndex === 3) r.switchLeft = r.switchRight = r.stage0Done = false;
      if (this.stageIndex === 4) r.pillarCyan = r.pillarMagenta = r.pillarGold = r.stage1Done = false;
      if (this.stageIndex === 5) {
        r.shoulderLeft = r.shoulderRight = r.golemDefeated = r.stage2Done = r.regionComplete = false;
        r.golemCoreHits = 0;
      }
    }
    this.requestStage(this.stageIndex, true);
  }

  nextStage(): void {
    if (this.bellBlocksTravel()) return;
    this.requestStage(this.stageIndex + 1);
  }

  prevStage(): void {
    this.requestStage(this.stageIndex - 1);
  }

  get destructionPct(): number {
    if (this.collapsed) return 100;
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
    this.rangeAim = null;
    if (this.spec.regionId === REGION1_ID) {
      const q = REGION1_QUEST_TARGETS;
      const r = this.storyQuestProgress.region1;
      const goal = this.stageIndex === 0 ? q.bell
        : this.stageIndex === 1 ? (r.tntLeft ? q.tntRight : q.tntLeft)
        : !r.crystalLeft ? q.crystalLeft : !r.crystalRight ? q.crystalRight : q.crown;
      this.spec.targetPos = [goal.x, goal.y, goal.z];
    }
    if (this.spec.regionId === REGION2_ID) {
      const q = REGION2_QUEST_TARGETS;
      const r = this.storyQuestProgress.region2;
      const goal = this.stageIndex === 3 ? (r.switchLeft ? q.switchRight : q.switchLeft)
        : this.stageIndex === 4 ? (!r.pillarMagenta ? q.pillarMagenta : !r.pillarCyan ? q.pillarCyan : q.pillarGold)
        : !r.shoulderLeft ? q.shoulderLeft : !r.shoulderRight ? q.shoulderRight : q.golemCore;
      this.spec.targetPos = [goal.x, goal.y, goal.z];
    }
    // Beyond the quarry, authored landmarks can sit between towers or
    // above a bridge. Lead with a real charge, then follow surviving blocks.
    if (this.spec.mode === "story" && !this.spec.regionId) {
      const [x,y,z] = this.spec.targetPos;
      const priority = this.keep
        ? (this.spec.voxels[this.keep.lock].alive ? this.keep.lock : this.keep.heart)
        : this.forgeGates.find(g => this.spec.voxels[g.lock].alive)?.lock;
      let best = Infinity;
      let charge = false;
      for (const v of this.spec.voxels) {
        if (!v.alive || !(v.flags & VOXEL_FLAG_DESTRUCTIBLE) || v.tag === "tree" || v.tag === "scenery") continue;
        if (priority !== undefined && v !== this.spec.voxels[priority]) continue;
        const tnt = !!(v.flags & VOXEL_FLAG_TNT);
        if (charge && !tnt) continue;
        const distance = (v.x-x)**2 + (v.y-y)**2 + (v.z-z)**2;
        if (charge !== tnt || distance < best) {
          this.spec.targetPos = [v.x, v.y, v.z];
          charge = tnt;
          best = distance;
        }
      }
    }
    this.aimAtWorldPoint(this.spec.targetPos[0], this.spec.targetPos[2]);
  }

  // --------------------------------------------------------------------------
  // GameMode lifecycle
  // --------------------------------------------------------------------------

  start(): void {
    const gl = this.ctx.renderer as unknown as THREE.WebGLRenderer | undefined;
    if (gl && gl.shadowMap) {
      gl.shadowMap.enabled = true;
      gl.shadowMap.type = THREE.PCFSoftShadowMap;
      gl.toneMapping = THREE.ACESFilmicToneMapping;
      gl.toneMappingExposure = 1.12;
    }
    this.mountHud();
    this.storyQuestHud.mount();
    this.storyChapterHud.mount();
    this.storyChapterHud.onSkip = () => this.finishIntro();
    if (typeof window !== "undefined" && this.trilogyMode === "story") {
      this.travelSkipHandler = (ev: PointerEvent) => {
        const t = ev.target as HTMLElement | null;
        if (t && t.closest && t.closest("button")) return;
        this.finishIntro();
        if (this.travelDuration > 0 && this.travelTimer < this.travelDuration && this.travelTimer > 0.25) {
          this.finishTravel();
        }
      };
      window.addEventListener("pointerdown", this.travelSkipHandler, true);
    }
    this.storyChapterHud.onRestart = () => {
      if (this.trilogyMode !== "story") return;
      this.storyQuestProgress = resetStoryQuestProgress();
      this.loadStage(0, true);
      this.introduceGate();
    };
    if (typeof window !== "undefined" && this.trilogyMode === "story") (window as unknown as Record<string, unknown>).__bkStory = this;
    // The constructor already built this stage for preview and HQ. Only
    // refresh the newly mounted HUD on first entry. Re-entry still resets.
    if (this.trilogyMode === "bomb") this.bombPreload ??= new BombPreload();
    if (this.openingReady) {
      this.bombPreload?.start(this.stageIndex);
      this.openingReady = false;
      this.showStageObjective();
    } else {
      this.loadStage(this.stageIndex);
    }
    this.introduceGate();
    this.ctx.showStats(null);
  }

  stop(): void {
    this.finishIntro();
    this.bombPreload?.cancel();
    this.bombPreload = undefined;
    this.minePreload.cancel();
    this.autoAdvanceTimer = -1;
    this.unmountHud();
    this.storyQuestHud.unmount();
    this.storyChapterHud.unmount();
    if (this.travelSkipHandler && typeof window !== "undefined") { window.removeEventListener("pointerdown", this.travelSkipHandler, true); this.travelSkipHandler = null; }
    if (typeof window !== "undefined" && (window as unknown as Record<string, unknown>).__bkStory === this) delete (window as unknown as Record<string, unknown>).__bkStory;
    this.ctx.showStats(null);
  }


  // Plain click turns the spectator camera and the actual launch axis together.
  onCanvasPointer(event: PointerEvent): boolean {
    if (this.trilogyMode !== "range" || event.shiftKey || event.button !== 0) return false;
    if (this.phase !== "ready") return true;
    if (this.travelTimer < this.travelDuration) {
      this.finishTravel();
      return true;
    }
    const spot = this.clickTarget(event);
    if (!spot) return true;
    const [, , tz] = this.spec.teePos;
    if (spot.z >= tz - 1 || !Number.isFinite(spot.x + spot.y + spot.z)) return true;
    this.rangeAim = [spot.x, spot.y, spot.z];
    this.aimAtWorldPoint(spot.x, spot.z);
    return true;
  }

  // ---- Shift + click: the ball goes to the clicked spot (shared clickAim) ----
  clickTarget(event: PointerEvent): { x: number; y: number; z: number } | null {
    if (this.phase !== "ready") return null;
    const spot = spotUnderClick(event, this.camera, {
      surfaces: [this.worldGroup, this.mobGroup],
      ground: this.spec.groundAt ?? 0,
      ball: { x: this.spec.teePos[0], z: this.spec.teePos[2] },
      reach: 290,
    });
    return { x: spot.x, y: spot.y, z: spot.z };
  }

  private contactPad(tag?: string): number {
    return this.spec.stageId === "bomb-01-cabin" && (tag === "lodge-tnt" || tag === "lodge-tnt-pad")
      ? 0.9 : 0;
  }

  // Static hit volumes share a grid between the solver and live substeps.
  // Destruction only changes alive, so preserve insertion order and filter on lookup.
  private collisionGrid: ReturnType<BlockkaosTrilogyMode["buildCollisionGrid"]> | null = null;

  private clickGrid() {
    return this.collisionGrid ??= this.buildCollisionGrid();
  }

  private buildCollisionGrid() {
    const ballR = this.spec.mechanic === "wrecking-ball" ? 2.1 : 1.05;
    const CELL = 4;
    const grid = new Map<number, number[]>();
    const key = (x: number, y: number, z: number) => (Math.floor(x / CELL) * 2048 + Math.floor(y / CELL)) * 2048 + Math.floor(z / CELL);
    for (let i = 0; i < this.spec.voxels.length; i++) {
      const vx = this.spec.voxels[i];
      if (!(vx.flags & VOXEL_FLAG_DESTRUCTIBLE) && vx.tag !== "tree" && vx.tag !== "scenery") continue;
      const radius = ballR + this.contactPad(vx.tag);
      const ex = vx.sx * 0.5 + radius, ey = vx.sy * 0.5 + radius, ez = vx.sz * 0.5 + radius;
      for (let cx = Math.floor((vx.x - ex) / CELL); cx <= Math.floor((vx.x + ex) / CELL); cx++)
        for (let cy = Math.floor((vx.y - ey) / CELL); cy <= Math.floor((vx.y + ey) / CELL); cy++)
          for (let cz = Math.floor((vx.z - ez) / CELL); cz <= Math.floor((vx.z + ez) / CELL); cz++) {
            const k = key(cx * CELL, cy * CELL, cz * CELL);
            let list = grid.get(k);
            if (!list) grid.set(k, (list = []));
            list.push(i);
          }
    }
    return { grid, key };
  }

  /** ClickTrace ends at first impact. Later bounces and broken blocks cannot change its result. */
  private simulateClick(v: ClickLaunch, target: { x: number; y: number; z: number }, index = this.clickGrid(), bestMiss = Infinity): ClickTrace {
    const { grid, key } = index;
    const b = { x: this.spec.teePos[0], y: this.spec.teePos[1] + 0.1, z: this.spec.teePos[2], vx: v.vx, vy: v.vy, vz: v.vz };
    const ballR = this.spec.mechanic === "wrecking-ball" ? 2.1 : 1.05;
    const dt = 1 / 60;
    const subDt = dt / 3;
    const drag = Math.exp(-0.14 * subDt);
    let flightTime = 0;
    let closest = { x: b.x, y: b.y, z: b.z };
    let closestDist = Infinity;
    for (let frame = 0; frame < 60 * 10; frame++) {
      flightTime += dt;
      for (let s = 0; s < 3; s++) {
        b.vy -= 9.81 * subDt;
        b.vx *= drag;
        b.vz *= drag;
        b.x += b.vx * subDt;
        b.y += b.vy * subDt;
        b.z += b.vz * subDt;
        // Drag never reverses horizontal travel. Once receding beyond the
        // best error, neither this impact nor a later one can win the search.
        // Preserve the closest earlier sample for targets above the ground.
        const dx = b.x - target.x, dz = b.z - target.z;
        if (dx * b.vx + dz * b.vz >= 0 && dx * dx + dz * dz > bestMiss * bestMiss) {
          return { impact: { x: b.x, y: b.y, z: b.z }, closest, closestDist };
        }
        const near = grid.get(key(b.x, b.y, b.z));
        for (let q = 0; near && q < near.length; q++) {
          const i = near[q]!;
          const vx = this.spec.voxels[i];
          if (!vx.alive) continue;
          const radius = ballR + this.contactPad(vx.tag);
          if (Math.abs(b.x - vx.x) <= vx.sx * 0.5 + radius && Math.abs(b.y - vx.y) <= vx.sy * 0.5 + radius && Math.abs(b.z - vx.z) <= vx.sz * 0.5 + radius) {
            return { impact: { x: b.x, y: b.y, z: b.z }, closest, closestDist };
          }
        }
        if (b.vy <= 0 && b.y <= (this.spec.groundAt?.(b.x, b.z) ?? 0) + 0.22) {
          return { impact: { x: b.x, y: b.y, z: b.z }, closest, closestDist };
        }
        const d = Math.hypot(b.x - target.x, b.y - target.y, b.z - target.z);
        if (d < closestDist) {
          closestDist = d;
          closest = { x: b.x, y: b.y, z: b.z };
        }
      }
      const horiz = Math.hypot(b.vx, b.vz);
      if ((horiz < 1.2 && b.y <= (this.spec.groundAt?.(b.x, b.z) ?? 0) + 0.45 && flightTime > 0.5) || Math.abs(b.x) > 150 || b.z < Math.min(-310, this.spec.teePos[2] - 180) || b.z > 40 || flightTime > 9.5) break;
    }
    const impact = { x: b.x, y: b.y, z: b.z };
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
    // The festival pad is a ground decal, not a wall to shoot through.
    // Preserve the selected lateral and depth offsets for the landing solver.
    if (this.spec.mechanic === "mobs-blast-500" && target.y <= this.spec.targetPos[1] &&
        this.spec.voxels.some(v => v.tag === "festival-pad" && v.alive &&
          Math.abs(target.x-v.x) <= v.sx/2 && Math.abs(target.z-v.z) <= v.sz/2)) {
      target = { ...target, y: this.spec.groundAt?.(target.x, target.z) ?? 0 };
    }
    const through = target.y > (this.spec.groundAt?.(target.x, target.z) ?? 0) + 1.6;
    const index = this.clickGrid();
    // Try a low, quick arc first. Invert the same 180 Hz drag and gravity steps as stepFlight,
    // then verify first contact before accepting it. Obstructions still need the search solver.
    const distance = Math.hypot(target.x - from.x, target.z - from.z);
    const step = 1 / 180;
    const drag = Math.exp(-0.14 * step);
    const ticks = Math.ceil(Math.max(0.6, distance / 49) / step);
    const time = ticks * step;
    const travel = step * drag * (1 - drag ** ticks) / (1 - drag);
    const direct = {
      vx: (target.x - from.x) / travel,
      vz: (target.z - from.z) / travel,
      vy: (target.y - from.y + (through ? 0 : 0.21)) / time + 9.81 * (time + step) / 2,
    };
    if (Math.hypot(direct.vx, direct.vy, direct.vz) <= 80 && direct.vy >= 0) {
      // A trunk can sit behind several leaf tiles. Preserve the clicked ray
      // and break through the front layer instead of lofting over the canopy.
      if (this.spec.voxels.some(v => v.alive && (v.tag === "tree" || v.tag === "scenery") &&
        Math.abs(target.x-v.x) <= v.sx/2+.02 && Math.abs(target.y-v.y) <= v.sy/2+.02 &&
        Math.abs(target.z-v.z) <= v.sz/2+.02)) return direct;
      const first = this.simulateClick(direct, target, index).impact;
      if (first && Math.hypot(first.x - target.x, first.y - target.y, first.z - target.z) <= (through ? 2.6 : 0.3)) return direct;
    }
    const r = solveClickLaunch(from, target, (v, t, bestMiss) => this.simulateClick(v, t, index, bestMiss), { through, minSpeed: 3, maxSpeed: 80, maxLoft: 1.2 });
    return r.launch;
  }

  private skipPendingShot = false;

  onBallReady(event: BallReadyEvent): void {
    // Keyboard and direct shots can synthesize readiness. Keep the shot
    // reserved for navigation even if the stage timer fires before impact.
    this.skipPendingShot = !!event?.forShot && (this.phase === "stageClear" || !!this.bombPreload?.switching);
    if (this.skipPendingShot || this.bombPreload?.switching) return;
    if (this.phase === "stageClear") {
      this.advanceFromClear();
    } else if (this.phase !== "ready" && this.phase !== "charging" && this.phase !== "detonating") {
      this.resetBallToTee();
    }
  }

  onKeyDown(key: string): void {
    if (this.gateTime >= 0 && key === "Enter") return this.finishIntro();
    const left = key === "ArrowLeft" || key === "a" || key === "A";
    if (left || key === "ArrowRight" || key === "d" || key === "D") {
      this.aimYaw += left ? -0.06 : 0.06;
      if (this.trilogyMode === "range") {
        const [tx, , tz] = this.spec.teePos;
        const [x, , z] = this.rangeAim ?? this.spec.targetPos;
        const distance = Math.hypot(x - tx, z - tz);
        const ax = tx + Math.sin(this.aimYaw) * distance;
        const az = tz - Math.cos(this.aimYaw) * distance;
        this.rangeAim = [ax, this.spec.groundAt?.(ax, az) ?? 0, az];
      }
    } else if (key === "r" || key === "R") this.rebuild();
    else if (key === "n" || key === "N" || key === "Enter") {
      if (this.phase === "stageClear") this.advanceFromClear();
    } else if (key === "1" || key === "2" || key === "3" || key === "4" || key === "5") {
      if (this.trilogyMode === "range") {
        this.loadStage(Number(key) - 1);
      }
    }
  }

  consumeTransitionShot(): boolean {
    if (this.bombPreload?.switching) {
      this.skipPendingShot = false;
      return true;
    }
    if (!this.skipPendingShot && this.phase !== "stageClear") return false;
    this.skipPendingShot = false;
    this.advanceFromClear();
    return true;
  }

  onShot(event: ShotEvent): void {
    this.finishIntro();
    this.openingReady = false;
    if (this.consumeTransitionShot() || this.phase !== "ready") return;

    // The party cursor already points at the following player.
    this.shotSeat = getParty().shooter;
    this.shotKids = playerAssistLevel(this.shotSeat) >= 3;
    this.shotsTaken++;
    this.shotSerial++;
    this.finishTravel();
    this.travelDuration = 0;
    this.lastShotHitSomething = false;
    this.shotBanners.clear();
    this.flightTime = 0;

    // Launch golf ball physics (calibrated for 50-250 m simulator swings)
    const speedScale = this.spec.mechanic === "wrecking-ball" ? 1.22 : 1.0;
    const spd = clamp((event.speed ?? 0.65) * 68 * speedScale, 18, 78);

    // Apply aimYaw (plus forgiving Kids-mode nudge on 2+ miss streak!)
    let yaw = this.aimYaw + (event.direction ?? 0) * 0.45;
    if (this.shotKids && !this.rangeAim && this.missStreak >= 2) {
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
    // Give juniors enough carry to reach the elevated final-act charges.
    // Keep the player's horizontal aim and a share of the measured loft.
    if (this.shotKids && !event.landAt && (this.keep || this.forgeGates.length || this.spec.stageId === "act5-voxel-dragon")) {
      const [x,y,z] = this.spec.targetPos;
      const distance = Math.hypot(x-this.ballState.x,z-this.ballState.z);
      const forward = Math.max(horiz,distance/1.95);
      const time = -Math.log1p(-.14*distance/forward)/.14;
      const required = (y-this.ballState.y)/time+4.905*time;
      this.ballState.vx = Math.sin(yaw)*forward;
      this.ballState.vz = -Math.cos(yaw)*forward;
      this.ballState.vy = required+clamp((vy-required)*.15,-1,1);
    }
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

    this.bombTrail.reset();
    this.phase = "flight";
    this.readyRing.visible = false;
    if (this.chargeRing) this.chargeRing.visible = false;
    this.audio.hit?.(clamp(event.speed ?? 0.7, 0.2, 1));
    this.audio.whoosh?.();
    this.hudDirty = true;
  }

  resize(width: number, height: number): void {
    this.camera.aspect = Math.max(0.5, width / Math.max(1, height));
    this.camera.updateProjectionMatrix();
  }

  render(renderer: THREE.WebGLRenderer): void {
    if (this.spec.mode === "bomb") this.bombTrail.warm();
    const proxy = this.bombPreload?.warm(this.scene) ?? this.minePreload.warm(this.scene);
    try {
      renderer.render(this.scene, this.camera);
      this.renderedBomb = this.spec.mode === "bomb";
    } finally {
      this.releaseRetiredBomb();
      proxy?.removeFromParent();
    }
  }

  onImpact(_event: ShotImpactEvent): void {
    this.audio.hit?.(0.8);
  }

  restart(): void {
    this.rebuild();
  }

  private releaseRetiredBomb(): void {
    if (!this.retiredBomb) return;
    disposeObject3D(this.retiredBomb);
    this.retiredBomb = undefined;
  }

  dispose(): void {
    this.stop();
    this.releaseRetiredBomb();
    disposeObject3D(this.worldGroup);
    disposeObject3D(this.mobGroup);
    disposeObject3D(this.fxGroup);
    disposeObject3D(this.readyRing);
  }

  gates(): { ready: boolean; shot: boolean } {
    if (this.storyChapterHud.confirming || this.bombPreload?.switching) return { ready: false, shot: false };
    return { ready: this.phase !== 'flight', shot: this.phase === 'ready' || this.phase === 'stageClear' };
  }

  // --------------------------------------------------------------------------
  // Frame Update Loop
  // --------------------------------------------------------------------------

  update(dtRaw: number): void {
    this.openingReady = false;
    const dt = Math.min(dtRaw, 0.05);
    this.elapsed += dt;
    const rolling = this.gateTime >= 0 || this.travelTimer < this.travelDuration;
    const visible = rolling && !this.ctx.overlay.courseLoadingShown && (typeof document === "undefined" || (!document.hidden &&
        document.querySelector<HTMLElement>("[data-hq-curtain]")?.style.display !== "block"));
    if (this.gateTime >= 0 && visible) {
      this.gateTime += dt;
      const t = this.gateTime - VILLAGE_TOUR - 4.65;
      const ease = THREE.MathUtils.smoothstep;
      const hop = THREE.MathUtils.clamp((t - 1.38) / .76, 0, 1);
      this.liftGuide(2.1 * hop * (1 - hop), ease(t, .55, 1.2) - ease(t, 1.62, 2.1),
        ease(t, 1.32, 1.67) - ease(t, 2.5, 2.9));
      if (this.gateTime >= VILLAGE_TOUR + 10) this.finishIntro();
    }
    const sk = this.worldChangesGroup?.getObjectByName('slimeGloss');
    if (sk && sk.visible) { const sq = 1 + Math.sin(this.elapsed * 2.6) * 0.035; sk.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq)); }

    if (this.calloutTimer > 0) {
      this.calloutTimer = Math.max(0, this.calloutTimer - dt);
      if (this.calloutTimer === 0) this.calloutText = "";
    }
    if (this.shakeTime > 0) this.shakeTime = Math.max(0, this.shakeTime - dt);
    if (this.region1BannerTimer > 0) {
      this.region1BannerTimer = Math.max(0, this.region1BannerTimer - dt);
      if (this.region1BannerTimer === 0) this.hudDirty = true;
    }
    if (this.trilogyMode === "story") { this.chapterHudTick += dt; if (this.chapterHudTick > 0.5) { this.chapterHudTick = 0; this.hudDirty = true; } }
    this.cheerClock += dt;
    this.updateChapterReactions(dt);
    if (this.worldChangesGroup) {
      ['villageCheer', 'bridgeCheer', 'castleCheer'].forEach((nm, ci) => {
        const cg = this.worldChangesGroup!.getObjectByName(nm);
        if (!cg || !cg.visible) return;
        const t = this.cheerClock - this.cheerStart[ci];
        cg.children.forEach((ch, vi) => {
          if (ch.userData.baseY === undefined) return;
          const jump = t < 3 ? Math.abs(Math.sin(t * 6 + vi * 0.9)) * 0.9 : 0;
          ch.position.y = (ch.userData.baseY as number) + jump;
        });
      });
    }
    if (visible && this.travelTimer < this.travelDuration) {
      this.travelTimer = Math.min(this.travelDuration, this.travelTimer + dt);
      if (this.travelTimer >= this.travelDuration) this.hudDirty = true;
    }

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

    this.updateCart(false);
    this.updateVault(false);
    this.updateGolem(dt);
    this.poseRealmBoss(false);
    this.poseForge(dt,false);
    this.poseAssembly(false);
    this.poseKeep(dt,false);
    // 5. Update camera (including dramatic zoom-out for 500-TNT Globe & 500-Mobs Blast!)
    const animT = performance.now() * 0.003;
    for (let i = 0; i < this.tureNpcs.length; i++) {
      const npc = this.tureNpcs[i];
      npc.scale.y = 1 + Math.sin(animT + i) * 0.025;
      const ex = npc.getObjectByName('questEx');
      const done = this.spec.regionId === REGION2_ID ? isRegion2StageDone(this.storyQuestProgress, i + 3) : isStageQuestDone(this.storyQuestProgress, i);
      const qm = npc.getObjectByName('questDone');
      if (ex) { ex.visible = !done; ex.position.y = 3.35 + Math.sin(animT * 1.6 + i) * 0.22; ex.rotation.y = animT * 0.8; }
      if (qm) { qm.visible = done; qm.position.y = 3.35 + Math.sin(animT * 1.8 + i) * 0.24; qm.rotation.y = animT * 1.1; }
    }
    for (let i = 0; i < this.questBeacons.length; i++) {
      const b = this.questBeacons[i]; const sc = 1 + Math.sin(animT * 1.8 + i) * 0.12; b.scale.set(sc, sc, 1);
      const ar = b.getObjectByName('targetArrow'); if (ar) ar.position.y = (b.userData.arrowBase ??= ar.position.y) + Math.abs(Math.sin(animT * 2.2 + i)) * 1.1;
    }
    if (this.worldChangesGroup && this.spec.regionId === REGION2_ID) {
      const r2 = this.storyQuestProgress.region2;
      const rv = this.worldChangesGroup.getObjectByName('r2Victory'); if (rv) rv.visible = r2.golemDefeated && this.fallTime >= 1.1;

    } else if (this.worldChangesGroup && this.spec.regionId === REGION1_ID) {
      const r1 = this.storyQuestProgress.region1;
      const br = this.worldChangesGroup.getObjectByName('rebuiltBridge');
      const bridgeDone = r1.tntLeft && r1.tntRight;
      if (br) br.visible = bridgeDone;
      const bb = this.worldChangesGroup.getObjectByName('brokenBridge');
      if (bb) bb.visible = !bridgeDone;
      if (bridgeDone && this.bridgeGapCut && !this.bridgeRebuiltShown) {
        this.bridgeRebuiltShown = true;
        // terrain was built with the gap: lay the stone deck back under the golden planks
        const stone = new THREE.Mesh(new THREE.BoxGeometry(10.8, 1.35, 5.2), new THREE.MeshStandardMaterial({ color: 0x9a8f7a, roughness: 0.85 }));
        stone.position.set(-20, 7.45, -150); br?.add(stone);
      }
      const dbn = this.worldChangesGroup.getObjectByName('darkBanners');
      if (dbn) dbn.visible = !r1.bossDefeated;
      const cheerDone = [r1.bellRung, r1.tntLeft && r1.tntRight, r1.bossDefeated];
      ['villageCheer', 'bridgeCheer', 'castleCheer'].forEach((nm, ci) => {
        const cg = this.worldChangesGroup!.getObjectByName(nm);
        if (!cg) return;
        if (cheerDone[ci] && !cg.visible) this.cheerStart[ci] = this.cheerClock;
        cg.visible = cheerDone[ci];
      });
      const hb = this.worldChangesGroup.getObjectByName('heroBanners');
      if (hb) hb.visible = r1.bossDefeated;
      const sg = this.worldChangesGroup.getObjectByName('slimeGloss');
      if (sg) sg.visible = !r1.bossDefeated;
      const cL = this.worldChangesGroup.getObjectByName('heroCrystalL');
      if (cL) cL.visible = !r1.crystalLeft;
      const cR = this.worldChangesGroup.getObjectByName('heroCrystalR');
      if (cR) cR.visible = !r1.crystalRight;
      const vd = this.worldChangesGroup.getObjectByName('victoryDebrisBurst');
      if (vd) vd.visible = r1.bossDefeated;
      if (this.questBeacons.length >= 6) {
        const ringIds = ["bell", "tntLeft", "tntRight", "crystalLeft", "crystalRight", "crown"] as const;
        for (let bi = 0; bi < ringIds.length; bi++) this.questBeacons[bi].visible = this.gateTime < 0 && region1RingVisible(r1, ringIds[bi]);
      }
      {
        // the rubble barricade is gone from the start: the broken bridge shows a clear gap instead
        for (let vi = 0; vi < this.spec.voxels.length; vi++) {
          const vx = this.spec.voxels[vi];
          if (vx.alive && vx.tag === "p2-barricade" && !bridgeDone) { this.hideWebVoxel(vi, vx.mat); continue; }
          if (vx.alive && ((bridgeDone && vx.tag === "p2-barricade") || (bridgeDone && (vx.tag === "quest-tnt-left" || vx.tag === "quest-tnt-right")))) { vx.alive = false; this.hideWebVoxel(vi, vx.mat); this.hqRemovedQueue.push(vi); }
        }
      }
      if (r1.bellRung) {
        for (let vi = 0; vi < this.spec.voxels.length; vi++) {
          const vx = this.spec.voxels[vi];
          if (vx.alive && vx.tag === 'p1-gate') { vx.alive = false; this.hideWebVoxel(vi, vx.mat); this.hqRemovedQueue.push(vi); }
        }
      }
      if (r1.bossDefeated) {
        for (let vi = 0; vi < this.spec.voxels.length; vi++) {
          const vx = this.spec.voxels[vi];
          if (vx.alive && (vx.tag === 'p3-boss' || vx.tag === 'quest-crown')) { vx.alive = false; this.hideWebVoxel(vi, vx.mat); this.hqRemovedQueue.push(vi); }
        }
      }
      if (r1.crystalLeft || r1.crystalRight) {
        for (let vi = 0; vi < this.spec.voxels.length; vi++) {
          const vx = this.spec.voxels[vi];
          if (vx.alive && ((r1.crystalLeft && vx.tag === 'quest-crystal-left') || (r1.crystalRight && vx.tag === 'quest-crystal-right'))) { vx.alive = false; this.hideWebVoxel(vi, vx.mat); this.hqRemovedQueue.push(vi); }
        }
      }
    }
    this.updateCamera(dt);
    this.placeMarker();

    // 6. Sync Three.js ball visuals
    this.ballMesh.visible = !this.bombConsumed();
    this.ballMesh.position.set(this.ballState.x, Math.max(0.18, this.ballState.y), this.ballState.z);
    if (this.spec.mode === "bomb") {
      const radius = fitGolfBallToView(this.ballMesh, this.camera, this.ballMesh.position);
      if (this.phase === "flight") this.bombTrail.draw(this.camera, radius);
      else this.bombTrail.reset();
    }

    if (this.hudDirty) {
      this.hudDirty = false;
      this.renderHud();
    }
  }

  private stepFlight(dt: number): void {
    this.flightTime += dt;
    const subSteps = Math.max(3, Math.ceil(dt * 180));
    const subDt = dt / subSteps;

    for (let s = 0; s < subSteps; s++) {
      this.ballState.vy -= 9.81 * subDt;
      const drag = Math.exp(-0.14 * subDt);
      this.ballState.vx *= drag;
      this.ballState.vz *= drag;
      if (this.spec.mode === "bomb" && this.shotKids && !this.clickFlight && !this.lastShotHitSomething) assistKidsBombBall(this.spec, this.ballState, this.flightTime, subDt, this.shotKids);
      this.ballState.x += this.ballState.vx * subDt;
      this.ballState.y += this.ballState.vy * subDt;
      this.ballState.z += this.ballState.vz * subDt;
      if (this.spec.mode === "bomb") this.bombTrail.sample(this.ballState.x, this.ballState.y, this.ballState.z);
      if (this.ballState.y > this.lastPeakM) this.lastPeakM = this.ballState.y;

      // Check voxel collisions
      this.checkVoxelImpacts();
      if (this.phase !== "flight") return;

      // Check mob collisions
      this.checkMobImpacts();

      // Ground bounce / landing (supports continuous elevated terrain)
      const gY = this.spec.groundAt ? this.spec.groundAt(this.ballState.x, this.ballState.z) : 0;
      if (this.ballState.y <= gY + 0.22 && this.ballState.vy <= 0) {
        if (this.lastCarryM === 0) {
          this.lastCarryM = Math.hypot(this.ballState.x - this.spec.teePos[0], this.ballState.z - this.spec.teePos[2]);
        }
        // Signature Level 17: 500 Mobs Blast Arena — ball lands, stops, charges up & EXPLODES!
        if (this.spec.mechanic === "mobs-blast-500" && this.flightTime > 0.35) {
          const distArena = Math.hypot(this.ballState.x - this.spec.targetPos[0], this.ballState.z - this.spec.targetPos[2]);
          if (distArena < 44) {
            this.beginMobsCharge(this.ballState.x, .85, this.ballState.z);
            return;
          }
        }
        this.ballState.y = gY + 0.22;
        // A raised practice green catches the shot at its visible surface.
        if (this.spec.greens?.length && gY > 0) {
          this.lastShotHitSomething = true;
          this.finishShot();
          return;
        }
        this.ballState.vy = -this.ballState.vy * 0.42;
        this.ballState.vx *= 0.72;
        this.ballState.vz *= 0.72;
      }
    }

    const horizSpd = Math.hypot(this.ballState.vx, this.ballState.vz);
    const settleGroundY = this.spec.groundAt ? this.spec.groundAt(this.ballState.x, this.ballState.z) : 0;
    const minZBound = Math.min(-310, this.spec.teePos[2] - 180);
    const outOfBounds = Math.abs(this.ballState.x) > 150 || this.ballState.z < minZBound || this.ballState.z > 40;
    if ((horizSpd < 1.2 && this.ballState.y <= settleGroundY + 0.45 && this.flightTime > 0.5) || outOfBounds || this.flightTime > 9.5) {
      this.finishShot();
    }
  }

  private checkVoxelImpacts(): void {
    const bx = this.ballState.x;
    const by = this.ballState.y;
    const bz = this.ballState.z;
    const ballR = this.spec.mechanic === "wrecking-ball" ? 2.1 : 1.05;

    const { grid, key } = this.clickGrid();
    const nearby = grid.get(key(bx, by, bz));
    if (!nearby) return;
    for (const i of nearby) {
      const v = this.spec.voxels[i];
      if (!v.alive) continue;
      // L01 barrel is drawn at 65 %: keep its hit volume at least the old size.
      const tntPad = this.contactPad(v.tag);
      if (this.bossImpactShot === this.shotSerial && (v.tag === "r2-golem-body" || v.tag === "r2-golem-core" || v.tag === "p3-boss" || v.tag === "quest-crown")) continue;
      if (
        Math.abs(bx - v.x) <= v.sx * 0.5 + ballR + tntPad &&
        Math.abs(by - v.y) <= v.sy * 0.5 + ballR + tntPad &&
        Math.abs(bz - v.z) <= v.sz * 0.5 + ballR + tntPad
      ) {
        if (v.tag === "tree" || v.tag === "scenery") {
          // A local hole through the canopy. No quest credit or building collapse.
          for (const [j, part] of this.spec.voxels.entries()) {
            if (!part.alive || part.tag !== v.tag || Math.hypot(part.x-v.x, part.y-v.y, part.z-v.z) > 2.45) continue;
            part.alive = false;
            this.hqRemovedQueue.push(j);
            this.hideWebVoxel(j, part.mat);
          }
          this.spawnWebDebris(v.x, v.y, v.z, 18, VOXEL_PALETTE[v.mat].hex, 8);
          this.audio.hit?.(.45);
          this.ballState.vx *= .94;
          this.ballState.vz *= .94;
          return;
        }
        this.lastShotHitSomething = true;
        if (this.spec.mechanic === "tnt-globe-500") {
          this.triggerTntGlobeApocalypse(v.x, v.y, v.z);
          return;
        }
        if (this.spec.mode === "bomb" && this.spec.mechanic === "mobs-blast-500" && v.tag?.startsWith("kids-")) {
          this.beginMobsCharge(this.spec.targetPos[0], .85, this.spec.targetPos[2]);
          return;
        }
        if (this.spec.mode === "bomb" && !this.spec.mechanic.includes("500")) {
          // A side hit cuts one opening at the point of contact. The shot ends
          // there, so subsequent substeps cannot tunnel into the main charge.
          const scale = this.spec.targetScale ?? 1;
          const [tx, ty, tz] = this.spec.targetPos;
          const charge = v.tag === "lodge-tnt" || v.tag === "primary-charge" ||
            (Math.hypot(bx - tx, by - ty) <= 2.65 * scale && Math.abs(bz - tz) < 6 * scale);
          const radius = charge ? 7.8 : this.spec.mechanic === "wrecking-ball" ? 4.1 : 3.2;
          const x = clamp(bx, v.x - v.sx / 2, v.x + v.sx / 2);
          const y = clamp(by, v.y - v.sy / 2, v.y + v.sy / 2);
          const z = clamp(bz, v.z - v.sz / 2, v.z + v.sz / 2);
          this.detonateAt(x, y, z, radius * scale, charge ? 28 : 17, charge ? "tnt" : "breach");
          if (charge && this.breached) {
            this.score += 500;
            this.breachBonus = true;
          } else if (!charge && !this.breached) {
            this.breached = true;
            this.showCallout(L("TRÄFFA TNT FÖR +500", "HIT TNT FOR +500"), 2);
          }
          this.collapsed = charge || this.destructionPct >= (this.spec.targetDestructionPct ?? 100);
          this.finishShot();
          return;
        }
        // Standard impact or TNT hit
        const isTnt = (v.flags & VOXEL_FLAG_TNT) !== 0;
        const storyHelp = this.trilogyMode === "story" && this.missStreak >= 3;
        const storyBoost = storyHelp ? 1.35 : 1;
        const radius = (isTnt ? 7.8 : this.spec.mechanic === "range-aerial" ? 4.4 : 4.8) * storyBoost * (this.spec.targetScale ?? 1);
        this.detonateAt(v.x, v.y, v.z, radius, isTnt ? 28 : 16, isTnt ? "tnt" : this.spec.mechanic === "range-aerial" ? "shatter" : "bomb");
        // A seal consumes the shot. A rebound through the rising smoke
        // used to destroy the keep before the second target was visible.
        if (v.tag === "keep-lock") {
          this.finishShot();
          return;
        }
        if (this.spec.mechanic === "range-aerial") {
          // One scoring contact per board per shot. A clean line through
          // two different boards earns a chain bonus, never two adjacent cubes.
          const board = v.tag?.replace(/-bull$/, "");
          if (board?.startsWith("banner-") && !this.shotBanners.has(board)) {
            this.shotBanners.add(board);
            if (this.shotBanners.size === 1) this.combo++;
            const bull = v.tag?.endsWith("-bull");
            const chain = this.shotBanners.size > 1;
            const points = (bull ? 300 : 150) * this.combo + (chain ? 500 : 0);
            this.score += points;
            const label = chain ? L("KEDJETRÄFF", "CHAIN HIT") : bull ? L("MITT I PRICK!", "BULLSEYE!") : L("TRÄFF", "HIT");
            this.showCallout(label + " ×" + this.combo + "  +" + points, 1.8);
          }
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
      if (this.chargeShadow) {
        this.chargeShadow.position.set(x, .71, z);
        this.chargeShadow.visible = true;
      }
      // The festival grass tops out at .5 m and the gold pad at .6 m.
      this.chargeRing.position.set(x, 0.69, z);
      this.chargeRing.material.opacity = .85;
      this.chargeRing.material.color.setHex(0xffd028);
      this.chargeRing.scale.setScalar(9);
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
      this.chargeRing.scale.setScalar(1 + 8 * (1-t));
      this.chargeRing.material.opacity = .65 * (.7 + .28*Math.sin(t*23));
      if (this.innerWave) this.innerWave.material.opacity = .6;
    }
    if (this.chargeTimer >= 1.05) {
      this.trigger500MobsBlast(this.chargePos[0], this.chargePos[1], this.chargePos[2]);
    }
  }

  private trigger500MobsBlast(cx: number, cy: number, cz: number): void {
    this.phase = "detonating";
    this.detonationTimer = 0;
    this.epicCamActive = true;
    if (this.impactFlash) {
      this.impactFlash.position.set(cx, cy + 2, cz);
      this.impactFlash.quaternion.copy(this.camera.quaternion);
      this.impactFlash.scale.setScalar(2);
      this.impactFlash.material.opacity = 1;
      this.impactFlash.visible = true;
    }
    if (this.chargeShadow) this.chargeShadow.visible = false;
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
    if (this.chargeRing?.visible) {
      const t = Math.min(1, this.detonationTimer / .78);
      this.chargeRing.scale.setScalar(1 + 28 * (1-(1-t)**2));
      this.chargeRing.material.color.setHex(t < .16 ? 0xfffada : 0xffb21e);
      this.chargeRing.material.opacity = .92 * (1-t);
      if (this.innerWave) {
        this.innerWave.material.opacity = 1-t;
      }
      this.chargeRing.visible = t < 1;
    }
    if (this.impactFlash?.visible) {
      const f = Math.min(1, this.detonationTimer / .46);
      this.impactFlash.quaternion.copy(this.camera.quaternion);
      this.impactFlash.scale.setScalar(2 + 19 * (1 - (1-f)**3));
      this.impactFlash.material.opacity = 1-f*f;
      this.impactFlash.visible = f < 1;
    }
    const holdS = this.spec.mechanic === "tnt-globe-500" ? 3.4 : 3.0;
    if (this.detonationTimer >= holdS && this.tntQueue.length === 0) {
      this.finishShot();
    }
  }

  private detonateAt(cx: number, cy: number, cz: number, radius: number, power: number, kind: VoxelExplosionEvent["kind"]): void {
    const heart = REGION2_QUEST_TARGETS.golemCore;
    const coreContact = this.spec.regionId === REGION2_ID && this.stageIndex === 5 &&
      Math.hypot(cx-heart.x,cy-heart.y,cz-heart.z) <= heart.radius;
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
      const local = kind === "breach";
      const inBlast = local ? Math.max(0, Math.abs(dx) - v.sx / 2) ** 2 +
        Math.max(0, Math.abs(dy) - v.sy / 2) ** 2 + Math.max(0, Math.abs(dz) - v.sz / 2) ** 2 <= r2 : d2 <= r2;
      if (inBlast) {
        if (local && (v.tag?.startsWith("lodge-tnt") || v.tag === "primary-charge")) continue;
        if (!local && (v.flags & VOXEL_FLAG_TNT) && !this.tntQueuedSet.has(i) && d2 > 2.2) {
          this.tntQueuedSet.add(i);
          this.tntQueue.push({ voxelIdx: i, delay: 0.08 + Math.sqrt(d2) * 0.022 });
          continue;
        }
        // The nine heart blocks form one reusable target. Count the blast centre only once.
        if (v.tag === "r2-golem-core" || (coreContact && v.tag === "r2-golem-body")) continue;
        // Boss rule: the Slime King's body and crown stay solid until he is defeated, so every
        // later shot still hits him (a fine 0.8 m shell would otherwise be tunnelled through by
        // the first blast and the next shots would fly through the hole). Hits still count below.
        const bossStaysSolid = this.trilogyMode === "story" && (v.tag === "p3-boss" || v.tag === "quest-crown") && !this.storyQuestProgress.region1.bossDefeated;
        if (bossStaysSolid) {
          // One boss impact per shot: the ball bounces off him instead of re-detonating every frame.
          if (this.bossImpactShot === this.shotSerial) continue;
          this.bossImpactShot = this.shotSerial;
          if (this.stageIndex === 2 && this.storyQuestProgress.region1.crystalLeft && this.storyQuestProgress.region1.crystalRight) {
            const qRes = applyQuestHit(this.storyQuestProgress, this.stageIndex, this.shotSerial, "p3-boss", [v.x, v.y, v.z], radius, this.crownedShots);
            if (qRes.callout) this.showCallout(L(qRes.callout.sv, qRes.callout.en), 2.4);
            if (qRes.changed) this.hudDirty = true;
          }
          this.ballState.vx *= 0.55;
          this.ballState.vz *= -0.35;
          this.ballState.vy = Math.max(2, Math.abs(this.ballState.vy) * 0.4);
          return;
        }
        v.alive = false;
        if (v.tag !== "tree") {
          newlyDestroyed++;
          this.destroyedCount++;

        }
        this.hqRemovedQueue.push(i);
        this.hideWebVoxel(i, v.mat);
        sampleColor = VOXEL_PALETTE[v.mat]?.hex ?? sampleColor;
        if (this.trilogyMode === "story" && isRegion2Stage(this.stageIndex) && v.tag?.startsWith("r2-") && v.tag !== "r2-golem-body") {
          const r2Res = applyRegion2QuestHit(this.storyQuestProgress, this.stageIndex, v.tag, { x: v.x, y: v.y, z: v.z });
          if (r2Res.eventTitle) this.showCallout(L(r2Res.eventTitle.sv, r2Res.eventTitle.en), 2.4);
          if (r2Res.xpGained > 0 || r2Res.stageCompleted) { saveStoryQuestProgress(this.storyQuestProgress); this.hudDirty = true; }
        } else if (this.trilogyMode === "story" && isRegion1Stage(this.stageIndex) && v.tag?.startsWith("quest-")) {
          const qRes = applyQuestHit(this.storyQuestProgress, this.stageIndex, this.shotSerial, v.tag, [v.x, v.y, v.z], radius, this.crownedShots);
          if (qRes.callout) this.showCallout(L(qRes.callout.sv, qRes.callout.en), 2.4);
          if (qRes.changed) this.hudDirty = true;
        }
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

    if (this.trilogyMode === "story" && isRegion2Stage(this.stageIndex)) {
      if (!coreContact || this.bossImpactShot !== this.shotSerial) {
        if (coreContact) this.bossImpactShot = this.shotSerial;
        const result = applyRegion2QuestHit(this.storyQuestProgress, this.stageIndex, undefined, { x: cx, y: cy, z: cz });
        if (result.eventTitle) this.showCallout(L(result.eventTitle.sv, result.eventTitle.en), 2.4);
        if (result.xpGained > 0 || result.stageCompleted) {
          saveStoryQuestProgress(this.storyQuestProgress);
          this.hudDirty = true;
        }
      }
      this.clearSpentControls();
    } else if (this.trilogyMode === "story" && isRegion1Stage(this.stageIndex)) {
      const qRes = applyQuestHit(this.storyQuestProgress, this.stageIndex, this.shotSerial, undefined, [cx, cy, cz], radius, this.crownedShots);
      if (qRes.callout) this.showCallout(L(qRes.callout.sv, qRes.callout.en), 2.4);
      if (qRes.changed) this.hudDirty = true;
    }
    if (newlyDestroyed > 0 || kind === "tnt" || this.bossImpactShot === this.shotSerial) {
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

    if (this.gateTime >= 0) this.stageRaid();
    if (anyActive) this.syncWebMobs();
  }

  private finishShot(): void {
    this.ballState.flying = false;
    this.lastTotalM = Math.hypot(this.ballState.x - this.spec.teePos[0], this.ballState.z - this.spec.teePos[2]);
    if (this.lastCarryM === 0) this.lastCarryM = this.lastTotalM;

    if (this.spec.mechanic === "range-aerial" && !this.shotBanners.size) this.combo = 0;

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

    // Range greens score by distance even when the ball hits no voxel.
    const hit = this.lastShotHitSomething || rangeScoreValue !== undefined;
    this.missesBySeat[this.shotSeat] = hit ? 0 : this.missStreak + 1;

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
    const questStageCleared = this.trilogyMode === "story" && (
      (isRegion1Stage(this.stageIndex) && isRegion1StageComplete(this.storyQuestProgress, this.stageIndex)) ||
      (isRegion2Stage(this.stageIndex) && isRegion2StageDone(this.storyQuestProgress, this.stageIndex))
    );
    // One switch accounts for almost half the quarry. Travel only after its quest is complete.
    const clearedByDamage = this.keep
      ? !this.spec.voxels[this.keep.lock].alive && !this.spec.voxels[this.keep.heart].alive
      : this.forgeGates.length
      ? this.forgeGates.every(g => !this.spec.voxels[g.lock].alive)
      : this.spec.regionId !== REGION2_ID && this.destructionPct >= targetPct &&
      !this.realmBossParts.some(i => this.spec.voxels[i].alive && (this.spec.voxels[i].flags & VOXEL_FLAG_TNT));
    if (this.trilogyMode !== "range" && (clearedByDamage || questStageCleared)) {
      if (this.trilogyMode === "story" && isRegion1Stage(this.stageIndex)) {
        completeRegion1StageByDestruction(this.storyQuestProgress, this.stageIndex);
        if (this.stageIndex === 2) this.region1BannerTimer = 8.0;
      }
      if (this.trilogyMode === "story" && this.stageIndex >= 6) {
        const next = STORY_STAGES[this.stageIndex + 1];
        const saved = STORY_STAGES.findIndex(stage => stage.id === this.storyQuestProgress.nextLandmarkId);
        if (next && this.stageIndex + 1 > saved) {
          this.storyQuestProgress.nextLandmarkId = next.id;
          saveStoryQuestProgress(this.storyQuestProgress);
        }
      }
      if (this.keep) {
        // The unsupported battlements break away with the central tower.
        this.detonateAt(0,15,-84,8,19,"breach");
        for (const mob of this.spec.mobs) {
          if (!mob.alive || mob.blasted) continue;
          this.blastMob(mob,0,0,-58,24);
          this.mobsBlasted++;
        }
      }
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
      this.showCallout((this.breachBonus ? L("GENOMBROTT +500 · ", "BREACH BONUS +500 · ") : "") + msg, this.autoAdvanceTimer + 0.5);
      this.ctx.setHint(msg);
    } else {
      this.resetBallToTee();
      if (this.spec.mode === "story") this.aimAtTarget();
      if (this.spec.stageId === "act5-voxel-dragon") {
        const heart = this.realmBossParts.some(i => this.spec.voxels[i].alive && (this.spec.voxels[i].flags & VOXEL_FLAG_TNT));
        this.ctx.setHint(heart ? L("Träffa drakens hjärta!", "Hit the dragon’s heart!") : L("Spräng tornen!", "Blast the towers!"));
      }
      if (this.keep && !this.spec.voxels[this.keep.lock].alive)
        this.ctx.setHint(L("Träffa tornets hjärta!", "Hit the tower heart!"));
      if (this.forgeGates.length && this.forgeGates.filter(g => this.spec.voxels[g.lock].alive).length === 1)
        this.ctx.setHint(L("Ett torn kvar!", "One tower left!"));
      if (this.spec.regionId) this.updateCamera(1);
      if (this.spec.mechanic === "range-aerial") {
        const next = this.spec.voxels.find(v => v.alive && v.tag?.endsWith("-bull"));
        if (next) this.spec.targetPos = [next.x, next.y, next.z];
      }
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
    if (this.phase !== "stageClear" || this.bombPreload?.switching) return;
    if (this.bellBlocksTravel()) { this.autoAdvanceTimer = 0.1; return; }
    this.autoAdvanceTimer = -1;
    if (this.trilogyMode === "story" && this.stageIndex === STORY_STAGES.length - 1) {
      // The victory message promises a new run. Keep earned rewards but
      // rebuild the gate and quarry with playable objectives.
      const fresh = freshStoryQuestProgress();
      fresh.region1.rewardsClaimed = this.storyQuestProgress.region1.rewardsClaimed;
      this.storyQuestProgress.region1 = fresh.region1;
      this.storyQuestProgress.region2 = fresh.region2;
      delete this.storyQuestProgress.nextLandmarkId;
      this.loadStage(0, true);
      this.introduceGate();
      return;
    }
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

  private bombConsumed(): boolean {
    return this.spec.mode === "bomb" && (this.phase === "stageClear" || this.phase === "detonating");
  }

  private resetBallToTee(): void {
    this.ballMesh.visible = true;
    this.bombTrail.reset();
    this.phase = "ready";
    this.epicCamActive = false;
    this.ballState = { x: 0, y: 0.25, z: 0, vx: 0, vy: 0, vz: 0, flying: false };
    this.ballState.x = this.spec.teePos[0];
    this.ballState.y = this.spec.teePos[1];
    this.ballState.z = this.spec.teePos[2];
    this.teeMesh.position.set(this.spec.teePos[0], Math.max(0.08, this.spec.teePos[1] - 0.17), this.spec.teePos[2]);
    this.readyRing.position.set(this.spec.teePos[0], Math.max(0.12, this.spec.teePos[1] - 0.13), this.spec.teePos[2]);
    // A wider ground marker for the high arena and planet cameras.
    this.readyRing.scale.setScalar(this.spec.mechanic === "mobs-blast-500" ? 2.4 :
      this.spec.mechanic === "tnt-globe-500" ? 1.8 : 1);
    if (this.chargeRing && this.spec.mechanic === "mobs-blast-500") {
      this.chargeRing.position.set(this.spec.targetPos[0],.72,this.spec.targetPos[2]);
      this.chargeRing.material.color.setHex(0xffba04);
      this.chargeRing.material.opacity = .85;
      this.chargeRing.scale.setScalar(4);
      this.chargeRing.visible = true;
    }
    this.readyRing.visible = this.spec.stageId !== "act1-village-gate";
    this.ballMesh.position.set(this.ballState.x, this.ballState.y, this.ballState.z);
  }

  private updateCamera(dt: number): void {
    const targetPos = new THREE.Vector3();
    const targetLook = new THREE.Vector3();
    // Use the same lens for mouse projection, the web view and HQ.
    const gate = this.spec.stageId === "act1-village-gate";
    const lens = this.epicCamActive ? 58 : this.camOverride || this.phase === "charging" ? 50
      : gate ? 43 + 10*(this.gateTime < 0 ? 0 : 1-THREE.MathUtils.smoothstep(this.gateTime-VILLAGE_TOUR,1,4)) : 50;
    if (this.camera.fov !== lens) {
      this.camera.fov = lens;
      this.camera.updateProjectionMatrix();
    }

    if (this.camOverride) {
      if (this.cloudVeil) this.cloudVeil.style.opacity = "0";
      this.camPos.set(this.camOverride.pos[0], this.camOverride.pos[1], this.camOverride.pos[2]);
      this.camLook.set(this.camOverride.look[0], this.camOverride.look[1], this.camOverride.look[2]);
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
      return;
    }
    if (this.epicCamActive && this.spec.epicCamPos && this.spec.epicCamLook) {
      this.epicCamBlend = Math.min(1, this.epicCamBlend + dt * 1.4);
      targetPos.set(this.spec.epicCamPos[0], this.spec.epicCamPos[1], this.spec.epicCamPos[2]);
      targetLook.set(this.spec.epicCamLook[0], this.spec.epicCamLook[1], this.spec.epicCamLook[2]);
    } else if (this.phase === "charging") {
      // Pull back before the blast so the player sees the full wave.
      const t = Math.min(1, this.chargeTimer / 1.05);
      targetPos.set(this.chargePos[0] * (1-t), 23 + 16*t, this.chargePos[2] + 40 + 24*t);
      targetLook.set(this.chargePos[0], 3, this.chargePos[2]);
    } else {
      // Keep the entire breakable target in frame, even when the ball punches through.
      const traveling = this.travelTimer < this.travelDuration;
      const travelSample =
        traveling && this.travelToStage !== 3 && (this.spec.regionId === REGION1_ID || this.spec.regionId === REGION2_ID)
          ? (this.spec.regionId === REGION2_ID ? sampleRegion2CameraTravel(this.travelFromStage, this.travelToStage, this.travelTimer / this.travelDuration) : sampleRegion1CameraTravel(this.travelFromStage, this.travelToStage, this.travelTimer / this.travelDuration))
          : null;
      if (travelSample) {
        targetPos.set(travelSample.pos[0], travelSample.pos[1], travelSample.pos[2]);
        targetLook.set(travelSample.look[0], travelSample.look[1], travelSample.look[2]);
        // Follow the falling courses, then return to the exact authored tee.
        const arc = Math.sin(Math.PI*this.travelTimer/this.travelDuration)**2;
        targetLook.y += 5*arc;
        targetPos.y += 3*arc;
      } else {
        // A single centreline through the resting ball at every yaw and every tee.
        const [x,y,z] = this.spec.teePos;
        const dx = Math.sin(this.aimYaw), dz = -Math.cos(this.aimYaw);
        const arena = this.spec.mechanic === "mobs-blast-500";
        const globe = this.spec.mechanic === "tnt-globe-500";
        const cabin = this.spec.stageId === "bomb-01-cabin";
        const back = arena ? 28 : globe ? 23 : cabin ? 11 : this.spec.stageId === "aerial" ? 12 : gate ? 13 : 16;
        const rise = arena ? 17 : globe ? 6 : cabin ? 2.8 : this.spec.stageId === "aerial" ? 2.9 : gate ? 3.55 : this.spec.regionId ? 5.7 : this.spec.stageId === "bomb-19-windmill" ? 4.2 : 5;
        const pitch = Math.atan(Math.tan(.335) * Math.tan(lens * Math.PI / 360) / Math.tan(25 * Math.PI / 180)) - Math.atan2(rise, back);
        targetPos.set(x - dx * back, y + rise, z - dz * back);
        targetLook.set(targetPos.x + dx * 60, targetPos.y + Math.tan(pitch) * 60, targetPos.z + dz * 60);
      }
    }

    // Establish the valley, follow the raid, cut to Ture's warning,
    // then follow the pointing paw to the bell and settle behind the ball.
    if (this.gateTime >= 0 && gate) {
      const t = this.gateTime - VILLAGE_TOUR, ease = THREE.MathUtils.smoothstep;
      if (t < 0) {
        const u = this.gateTime / VILLAGE_TOUR;
        const progress = u*(1+u-u*u);
        villageEye.getPoint(progress,targetPos);
        villageView.getPoint(progress,targetLook);
        targetLook.y += 7*Math.sin(Math.PI*u)**2;
      } else if (t < 5) {
        const dive = ease(t,0,4.65);
        targetPos.set(-26,38,12).lerp(new THREE.Vector3(2,7,-9),dive);
        targetLook.set(6,5,-58).lerp(new THREE.Vector3(4,7,-40),dive);
      } else {
        const back = ease(t,8,9.95);
        const turn = ease(t,6.45,7.72);
        const pos = new THREE.Vector3(4.1,5,1.4).lerp(new THREE.Vector3(2,7,-4),turn);
        const look = new THREE.Vector3(5,4.38,-6).lerp(new THREE.Vector3(4,9,-43),turn);
        targetPos.lerp(pos,1-back);
        targetLook.lerp(look,1-back);
      }
    }
    // Follow the freed passenger across the rails. End at the first
    // camera sample of the next flight so the cut is invisible.
    const escort = this.cartParts.length && this.stageIndex === 3 && this.phase === "stageClear";
    if (escort) {
      const t = 4-this.autoAdvanceTimer;
      const zoom = THREE.MathUtils.smoothstep(t,0,1.1);
      const rise = THREE.MathUtils.smoothstep(t,2.55,4);
      const x = -19+38*this.cartTravel;
      targetPos.lerp(this.flightEye.set(x*.68,15,-26),zoom);
      targetLook.lerp(this.flightFocus.set(x,10.6,-48),zoom);
      targetPos.lerp(this.flightEye.set(...REGION2_PLACES[0].teeCamPos),rise);
      targetLook.lerp(this.flightFocus.set(...REGION2_PLACES[0].teeCamLook),rise);
    }
    const reveal = this.vaultParts.length && this.stageIndex === 4 && this.phase === "stageClear";
    if (reveal) {
      const t = 4-this.autoAdvanceTimer;
      const zoom = THREE.MathUtils.smoothstep(t,0,1.8);
      const rise = THREE.MathUtils.smoothstep(t,2.4,4);
      targetPos.lerp(this.flightEye.set(0,20,-145),zoom);
      targetLook.lerp(this.flightFocus.set(0,24,-194),zoom);
      targetPos.lerp(this.flightEye.set(...REGION2_PLACES[1].teeCamPos),rise);
      targetLook.lerp(this.flightFocus.set(...REGION2_PLACES[1].teeCamLook),rise);
    }
    // Keep the existing continuous paths inside the valley and quarry.
    // For separate maps, climb during the victory beat and match both
    // sides of the world swap in cloud instead of crossing unrelated coordinates.
    const leaving = this.trilogyMode === "story" && this.phase === "stageClear" &&
      this.autoAdvanceTimer >= 0 && this.autoAdvanceTimer < 2.65 &&
      (this.stageIndex === 2 || this.stageIndex >= 5) && this.stageIndex+1 < this.spec.stageCount;
    const overview = this.trilogyMode !== "story" && this.travelTimer < this.travelDuration;
    if (overview) {
      const t = this.travelTimer / this.travelDuration;
      const ease = THREE.MathUtils.smoothstep;
      const blend = 1-ease(t,.04,1);
      const [x,y,z] = this.spec.targetPos;
      const range = this.trilogyMode === "range";
      const side = this.stageIndex % 2 ? -1 : 1;
      const arc = side*(36-52*ease(t,.02,.83));
      this.flightEye.set(x*.4+arc,range ? 49 : 39+y*.55,Math.max(-24,z+49));
      this.flightFocus.set(x*.55,range ? 10 : 14+y*.45,Math.min(-48,z));
      targetPos.lerp(this.flightEye,blend);
      targetLook.lerp(this.flightFocus,1-ease(t,.28,1));
    }
    const arriving = this.travelTimer < this.travelDuration &&
      (this.travelToStage === 3 || this.travelToStage >= 6);
    let mist = 0;
    if (leaving || arriving) {
      const [x,y,z] = this.spec.targetPos;
      const side = this.stageIndex % 2 ? -1 : 1;
      const ease = THREE.MathUtils.smoothstep;
      if (leaving) {
        const climb = 1-ease(this.autoAdvanceTimer,0,2.65);
        targetPos.lerp(this.flightEye.set(x+side*17,y+40,z+22),climb);
        targetLook.lerp(this.flightFocus.set(x,y+5,z-12),climb);
        mist = 1-ease(this.autoAdvanceTimer,.12,.87);
      } else {
        const u = this.travelTimer / this.travelDuration;
        const descend = 1-ease(u,0,1);
        // Pass the landmark at an angle and end on the exact playable view.
        const mine = this.stageIndex === 3;
        const radius = mine ? 26 : 22;
        this.flightEye.set(x+side*radius,y+(mine ? 52 : 34),z+(mine ? radius : 49));
        targetPos.lerp(this.flightEye,descend);
        const building = this.assembly.length > 0;
        targetPos.x += side*(building ? 14 : 8)*Math.sin(2*Math.PI*u)*descend;
        targetLook.lerp(this.flightFocus.set(building ? x*ease(u,.32,.78) : x,y+(mine ? 9 : building ? 10*descend : 0),z-(mine ? 52 : 0)),1-ease(u,.22,1));
        mist = 1-ease(u,.02,.18);
      }
    }
    if (this.cloudVeil) this.cloudVeil.style.opacity = String(mist);
    const lerpRate = this.gateTime >= 0 || overview || arriving || leaving || escort || reveal ? 1 : Math.min(1, dt * (this.epicCamActive ? 2.5 : 5.5));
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

  private markerTarget(): [number, number, number] | null {
    if (this.gateTime >= 0 || this.phase !== "ready" || (this.trilogyMode === "story" && this.travelTimer < this.travelDuration) || this.camOverride) return null;
    if (this.spec.mechanic === "mobs-blast-500") {
      const pad = this.spec.voxels.find(v => v.tag === "festival-pad");
      if (pad) return [pad.x,.72,pad.z];
    }
    if (this.spec.mode === "range" && this.rangeAim) return this.rangeAim;
    // The gate already has a world-space golden guide. Avoid drawing a
    // second screen-space sight on top of it in HQ.
    if (this.spec.stageId === "act1-village-gate") return null;
    if (this.spec.mechanic !== "range-zombie") return this.spec.targetPos;
    // Track the closest live attacker without steering the player's shot.
    const [tx, , tz] = this.spec.teePos;
    let best = Infinity;
    let target: [number, number, number] | null = null;
    for (const m of this.spec.mobs) {
      if (!m.alive || m.blasted) continue;
      const distance = (m.x - tx) ** 2 + (m.z - tz) ** 2;
      if (distance >= best) continue;
      best = distance;
      target = [m.x, m.y + 1.1 * m.scale, m.z];
    }
    return target;
  }

  private placeMarker(): void {
    if (!this.marker) return;
    const target = document.documentElement?.classList?.contains?.("hq-overlay-active") ? null : this.markerTarget();
    this.marker.hidden = !target;
    if (!target) return;
    this.camera.updateMatrixWorld();
    const pt = new THREE.Vector3(...target).project(this.camera);
    this.marker.hidden = pt.z < -1 || pt.z > 1 || Math.abs(pt.x) > 1 || Math.abs(pt.y) > 1;
    this.marker.style.left = (50 + pt.x * 50) + "%";
    this.marker.style.top = (50 - pt.y * 50) + "%";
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

  /** Mark voxels of completed quest steps dead before the Unreal packet is encoded (restart/resume safe). */
  private applyCompletedQuestRemovals(): void {
    const V = this.spec.voxels;
    if (this.spec.regionId === REGION1_ID) {
      const r1 = this.storyQuestProgress.region1;
      const bridgeDone = r1.tntLeft && r1.tntRight;
      for (const vx of V) {
        if (!vx.alive || !vx.tag) continue;
        if ((r1.bellRung && vx.tag === "p1-gate")
          || (bridgeDone && (vx.tag === "p2-barricade" || vx.tag === "quest-tnt-left" || vx.tag === "quest-tnt-right"))
          || (r1.bossDefeated && (vx.tag === "p3-boss" || vx.tag === "quest-crown"))
          || (r1.crystalLeft && vx.tag === "quest-crystal-left")
          || (r1.crystalRight && vx.tag === "quest-crystal-right")) vx.alive = false;
      }
    } else if (this.spec.regionId === REGION2_ID && this.storyQuestProgress.region2?.golemDefeated) {
      for (const vx of V) if (vx.alive && (vx.tag?.includes("golem-") || vx.tag?.startsWith("r2-shoulder-"))) vx.alive = false;
    }
  }

  hqHole(): ArrayBuffer {
    this.applyCompletedQuestRemovals();
    return encodeVoxelPacket(this.hqKey()!, this.spec);
  }

  private hqMovedQueue: number[] = [];
  private hqMovedLast = new Float64Array(0);
  private hqMovedKey: string | null = null;
  private hqHoleBuiltOnce = false;
  private hqKingWasSquashed = false;
  private hqCrownWasHidden = false;

  /** Queue a voxel transform for Unreal if it changed since the last send. */
  private hqMove(vi: number, x: number, y: number, z: number, rotZ: number, sx: number, sy: number, sz: number): void {
    // Compare the values actually sent. Stringifying seven fields per
    // block here used most of a frame during the king's 8k-block reaction.
    const last = this.hqMovedLast, i = vi * 7;
    x = Math.round(x * 100) / 100;
    y = Math.round(y * 100) / 100;
    z = Math.round(z * 100) / 100;
    rotZ = Math.round(rotZ * 1000) / 1000;
    sx = Math.round(sx * 1000) / 1000;
    sy = Math.round(sy * 1000) / 1000;
    sz = Math.round(sz * 1000) / 1000;
    if (last[i] === x && last[i+1] === y && last[i+2] === z && last[i+3] === rotZ &&
        last[i+4] === sx && last[i+5] === sy && last[i+6] === sz) return;
    last[i] = x; last[i+1] = y; last[i+2] = z; last[i+3] = rotZ;
    last[i+4] = sx; last[i+5] = sy; last[i+6] = sz;
    this.hqMovedQueue.push(vi, x, y, z, rotZ, sx, sy, sz);
  }

  private hqPark(vi: number): void {
    const v = this.spec.voxels[vi];
    this.hqMove(vi, v.x, -300, v.z, 0, 1, 1, 1);
  }

  /** Mirror the chapter's Three.js-only props and reactions into voxel transforms Unreal applies. */
  private syncCheerMobs(): void {
    if (this.spec.regionId !== REGION1_ID) return;
    const r1 = this.storyQuestProgress.region1;
    const done = [r1.bellRung, r1.tntLeft && r1.tntRight, r1.bossDefeated];
    const parked = this.spec.mobs.filter((m) => m.patrolR === 0 && m.kind === MobKind.VILLAGER);
    const groups = [parked.slice(0, 6), parked.slice(6, 11), parked.slice(11, 16)];
    groups.forEach((g, gi) => {
      const t = this.cheerClock - this.cheerStart[gi];
      g.forEach((m, vi) => {
        if (!done[gi]) { m.y = -300; return; }
        const jump = t >= 0 && t < 3 ? Math.abs(Math.sin(t * 6 + vi * 0.9)) * 0.9 : 0;
        m.y = region1GroundY(m.x, m.z) + jump;
      });
    });
  }

  private syncChapterHq(): void {
    if (this.spec.regionId !== REGION1_ID) return;
    const r1 = this.storyQuestProgress.region1;
    const bridgeDone = r1.tntLeft && r1.tntRight;
    const t = typeof performance !== "undefined" ? performance.now() / 1000 : 0;
    const lift = this.bellHoist * BELL_HOIST_LIFT;
    const squashed = this.kingHitT >= 0 && this.kingHitT < 1.6;
    const flying = this.kingHitT >= 0 && this.kingHitT < 2.2 && !r1.bossDefeated;
    const sq = squashed ? Math.sin((this.kingHitT / 1.6) * Math.PI) : 0;
    const fy = 1 - 0.32 * sq, fxz = 1 + 0.2 * sq;
    const V = this.spec.voxels;
    for (let vi = 0; vi < V.length; vi++) {
      const v = V[vi];
      const tag = v.tag;
      if (!tag) continue;
      if (tag === "p1-gate" && v.alive) this.hqMove(vi,v.x,v.y+this.doorLift,v.z,0,1,1,1);
      if (tag.startsWith("trail-guide") && v.alive) {
        const p = this.guidePose(vi);
        this.hqMove(vi, p.x, p.y, p.z, p.angle, p.sx, p.sy, 1);
      }
      if (tag.startsWith('mk-')) {
        const base = tag.replace('-arrow', '');
        const ringId = base === 'mk-bell' ? 'bell' : base === 'mk-tnt-left' ? 'tntLeft' : base === 'mk-tnt-right' ? 'tntRight' : 'crown';
        const done = this.gateTime >= 0 || !region1RingVisible(r1, ringId);
        if (done) { this.hqPark(vi); continue; }
        const pulse = 1 + Math.sin(t * 5.5) * 0.08;
        const cx = base === 'mk-bell' ? 4 : base === 'mk-tnt-left' ? -24 : base === 'mk-tnt-right' ? -16 : 18;
        const cy = base === 'mk-bell' ? 10.0 : base === 'mk-crown' ? 35.5 : 11.4;
        const bounce = tag.endsWith('-arrow') ? Math.abs(Math.sin(t * 6.5)) * 1.1 : 0;
        this.hqMove(vi, cx + (v.x - cx) * pulse, cy + (v.y - cy) * pulse + bounce, v.z, 0, 1, 1, 1);
      } else if (tag === 'fx-shock') {
        if (this.bellSwingT < 0 || this.bellSwingT > 1.4) { this.hqPark(vi); continue; }
        const k = 1 + Math.min(1, this.bellSwingT / 1.4) * 9;
        this.hqMove(vi, 4 + (v.x - 4) * k, 10 + (v.y + 300) * k, v.z, 0, 1, 1, 1);
      } else if (tag === 'quest-bell') {
        if (this.bellSwingT < 0) {
          if (lift > 0 || this.hqBellWasLifted) this.hqMove(vi, v.x, v.y + lift, v.z, 0, 1, 1, 1);
          continue;
        }
        const bt = this.bellSwingT;
        const ang = bt < 3.2 ? Math.sin(bt * 9) * 0.42 * Math.exp(-bt * 0.9) : 0;
        const dy = v.y - 12.6;
        this.hqMove(vi, v.x - dy * Math.sin(ang), 12.6 + dy * Math.cos(ang) + lift, v.z, ang, 1, 1, 1);
      } else if (tag === 'p3-boss') {
        if (r1.bossDefeated) continue;
        // At rest the king keeps his authored transform: never spend the moved budget on ~8000 idle body voxels.
        if (!squashed && !this.hqKingWasSquashed) continue;
        this.hqMove(vi, 18 + (v.x - 18) * fxz, 21.6 + (v.y - 21.6) * fy, -281 + (v.z + 281) * fxz, 0, fxz, fy, fxz);
      } else if (tag === 'quest-crown') {
        if (r1.bossDefeated) continue;
        if (!flying && !this.hqCrownWasHidden) continue;
        if (flying) this.hqMove(vi, v.x, v.y, v.z, 0, 0.001, 0.001, 0.001);
        else this.hqMove(vi, v.x, v.y, v.z, 0, 1, 1, 1);
      } else if (tag === 'fx-crown') {
        if (!flying) { this.hqPark(vi); continue; }
        const fly = Math.sin(Math.min(1, this.kingHitT / 2.2) * Math.PI);
        this.hqMove(vi, v.x + fly * 3.5, 38.5 + (v.y + 300) + fly * 7.5, v.z, fly * 0.9, 1, 1, 1);
      } else if (tag === 'fx-star') {
        if (this.kingHitT < 0 || this.kingHitT > 1.8) { this.hqPark(vi); continue; }
        const i = vi % 9;
        const a = (i / 9) * Math.PI * 2 + this.kingHitT * 3;
        const rr = 2 + this.kingHitT * 5;
        this.hqMove(vi, 18 + Math.cos(a) * rr, 37 + Math.sin(a) * rr * 0.6 + this.kingHitT * 2, -277, 0, 1, 1, 1);
      } else if (tag === 'rp-bridge') {
        if (!bridgeDone) { this.hqPark(vi); continue; }
        // parked layout: deck at y -300. Deck top sits flush with the stone deck (~8.2);
        // rails and posts rise from the deck; lanterns sit on the posts.
        const deck = v.sy <= 0.45 && v.sx >= 0.9;
        const rail = v.sy <= 0.35 && v.sx < 0.4;
        const post = v.sy > 1.2;
        const y = deck ? 8.05 : rail ? 9.7 : post ? 8.95 : 8.6;
        this.hqMove(vi, v.x, v.y + 300 + y, v.z, 0, 1, 1, 1);
      } else if (bridgeDone && (tag === 'quest-tnt-left' || tag === 'quest-tnt-right' || tag === 'p2-barricade')) {
        this.hqPark(vi);
      } else if (tag === 'bk-plank') {
        if (bridgeDone) this.hqPark(vi); else this.hqMove(vi, v.x, v.y, v.z, 0, 1, 1, 1);
      } else if (tag === 'rp-bunting') {
        if (!r1.bellRung) { this.hqPark(vi); continue; }
        this.hqMove(vi, v.x, 12.0 - Math.sin(((v.x + 1.5) / 10.8) * Math.PI) * 1.2, v.z, 0, 1, 1, 1);
      } else if (tag === 'bn-dark') {
        if (r1.bossDefeated) this.hqPark(vi); else this.hqMove(vi, v.x, v.y, v.z, 0, 1, 1, 1);
      } else if (tag === 'bn-bright') {
        if (!r1.bossDefeated) { this.hqPark(vi); continue; }
        const by = v.x === 18 ? 41 : v.z < -290 ? 34 : 29;
        this.hqMove(vi, v.x, by - 5 + (v.y + 300), v.z, 0, 1, 1, 1);
      }
    }
    // Every block needs the same previous-frame flags until all parts
    // have returned to rest. Clearing inside the loop restored only one.
    this.hqBellWasLifted = lift > 0 || this.bellSwingT >= 0;
    this.hqKingWasSquashed = squashed;
    this.hqCrownWasHidden = flying;
    // slime cubes burst
    if (this.rxCubeVel.length > 0) {
      let ci = 0;
      for (let vi = 0; vi < V.length && ci < this.rxCubeVel.length; vi++) {
        if (V[vi].tag !== 'fx-slime') continue;
        const c = this.rxCubeVel[ci++];
        if (this.kingBurstT < 0 || this.kingBurstT > 4.5) this.hqPark(vi);
        else this.hqMove(vi, c[3], c[4], c[5], 0, c[6], c[6], c[6]);
      }
    }
  }

  hqOver(): boolean { return false; }

  hqFrame(): HqFrame {
    // A new hole key makes Unreal rebuild every voxel instance, so re-send all chapter transforms.
    const hqKeyNow = this.hqKey();
    if (hqKeyNow !== this.hqMovedKey) {
      this.hqMovedKey = hqKeyNow;
      const size = this.spec.regionId === REGION1_ID || this.realmBossParts.length || this.cartParts.length || this.forgeGates.length || this.keep || this.assembly.length ? this.spec.voxels.length * 7 : 0;
      if (this.hqMovedLast.length !== size) this.hqMovedLast = new Float64Array(size);
      this.hqMovedLast.fill(NaN);
      // A new hole key rebuilds every voxel instance from the packet, which still holds voxels
      // destroyed or removed by completed quest steps (gate doors after the bell, bridge barricade,
      // TNT charges, crystals, king). Re-send those removals so finished steps stay finished.
      if (this.hqHoleBuiltOnce) {
        const V = this.spec.voxels;
        // Merge before taking the first batch. Otherwise those first 600
        // indices are absent from the queue and get sent a second time.
        const pending = new Set(this.hqRemovedQueue);
        for (let vi = 0; vi < V.length; vi++) if (!V[vi].alive) pending.add(vi);
        this.hqRemovedQueue = Array.from(pending);
      }
      this.hqHoleBuiltOnce = true;
    }
    const removed = this.hqRemovedQueue.length > 0 ? this.hqRemovedQueue.splice(0, 600) : undefined;
    this.updateCart(true);
    this.updateVault(true);
    this.updateGolem(0,true);
    this.poseRealmBoss(true);
    this.poseForge(0,true);
    this.poseAssembly(true);
    this.poseKeep(0,true);
    this.syncChapterHq();
    const moved = this.hqMovedQueue.length > 0 ? this.hqMovedQueue.splice(0, 8 * 12000) : undefined;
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
      this.syncCheerMobs();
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
      ballR: this.bombConsumed() ? 0 : this.spec.mode === "bomb" ? fitGolfBallToView(this.ballMesh, this.camera, this.ballMesh.position) : this.spec.mode === "story" ? STORY_BALL_RADIUS : 0.14,
      flying: this.phase === "flight",
      cam: [this.camera.position.x, this.camera.position.y, this.camera.position.z],
      look: [this.camLook.x, this.camLook.y, this.camLook.z],
      fov: this.camera.fov,
      wind: [0, 0],
      title: L(this.spec.titleSv, this.spec.titleEn),
      info: L(this.spec.subtitleSv, this.spec.subtitleEn) + " · " + this.destructionPct + "%",
      toPin: distToTarget,
      shot: this.lastShotSummary,
      callout: this.calloutText,
      over: this.hqOver(),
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
      voxel: {
        aim: this.markerTarget() ?? [],
        collapse: this.collapsed,
        removed,
        explosions,
        kids: false,
        moved,
        mobs,
        charge:
          this.phase === "charging"
            ? { x: this.chargePos[0], y: this.chargePos[1], z: this.chargePos[2], t: clamp(this.chargeTimer / 1.05, 0, 1) }
            : null,
      },
    };
  }

  // --------------------------------------------------------------------------
  // Three.js Web Fallback Instanced Voxel Renderer
  // --------------------------------------------------------------------------

  private spawnArticulatedTure(x: number, y: number, z: number, faceX: number, faceZ: number): THREE.Group {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = Math.atan2(faceX - x, faceZ - z);
    const addPart = (px: number, py: number, pz: number, sx: number, sy: number, sz: number, hex: number, emissive = false) => {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(sx, sy, sz),
        emissive ? new THREE.MeshBasicMaterial({ color: hex }) : new THREE.MeshStandardMaterial({ color: hex, roughness: 0.72, metalness: 0.05 })
      );
      m.position.set(px, py, pz); m.castShadow = !emissive; m.receiveShadow = !emissive; g.add(m); return m;
    };
    addPart(-0.32, 0.22, 0, 0.36, 0.44, 0.46, 0x3b2616);
    addPart(0.32, 0.22, 0, 0.36, 0.44, 0.46, 0x3b2616);
    addPart(-0.3, 0.68, 0, 0.38, 0.52, 0.42, 0x265cb8);
    addPart(0.3, 0.68, 0, 0.38, 0.52, 0.42, 0x265cb8);
    addPart(0, 1.32, 0, 1.18, 0.88, 0.68, 0xc83c28);
    addPart(0, 1.18, 0.36, 0.84, 0.76, 0.1, 0x6b4322);
    addPart(0, 1.0, 0.41, 0.3, 0.2, 0.08, 0xf2c63d);
    addPart(-0.74, 1.35, 0.12, 0.32, 0.76, 0.34, 0xc83c28);
    addPart(-0.74, 0.94, 0.22, 0.28, 0.26, 0.28, 0xf2c299);
    addPart(0.76, 1.48, 0.22, 0.32, 0.72, 0.34, 0xc83c28);
    addPart(0.78, 1.62, 0.44, 0.26, 0.26, 0.26, 0xf2c299);
    addPart(0.78, 2.05, 0.48, 0.14, 1.15, 0.14, 0x7c4e24);
    addPart(0.78, 2.55, 0.48, 0.56, 0.34, 0.32, 0x9aa4b2);
    addPart(0, 2.18, 0, 0.96, 0.9, 0.88, 0xf4c79c);
    addPart(0, 2.16, 0.48, 0.22, 0.18, 0.16, 0xe89878);
    addPart(-0.22, 2.28, 0.45, 0.14, 0.16, 0.06, 0x1b2230);
    addPart(0.22, 2.28, 0.45, 0.14, 0.16, 0.06, 0x1b2230);
    addPart(-0.25, 2.32, 0.47, 0.06, 0.06, 0.04, 0xffffff, true);
    addPart(0.19, 2.32, 0.47, 0.06, 0.06, 0.04, 0xffffff, true);
    addPart(-0.23, 2.42, 0.47, 0.26, 0.1, 0.08, 0xd86b18);
    addPart(0.23, 2.42, 0.47, 0.26, 0.1, 0.08, 0xd86b18);
    addPart(0, 1.78, 0.42, 0.92, 0.62, 0.34, 0xe6761c);
    addPart(0, 1.44, 0.44, 0.68, 0.36, 0.28, 0xd86814);
    addPart(0, 1.22, 0.42, 0.42, 0.22, 0.22, 0xc85c10);
    addPart(0, 2.72, 0, 1.08, 0.38, 1.02, 0xf2c230);
    addPart(0, 2.58, 0.08, 1.18, 0.12, 1.12, 0xe0ae22);
    addPart(0, 2.74, 0.54, 0.24, 0.22, 0.1, 0xfff0a0, true);
    const ex = new THREE.Group(); ex.name = 'questEx'; ex.position.set(0, 3.35, 0);
    const dot = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.22), new THREE.MeshBasicMaterial({ color: 0xffe44d }));
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.72, 0.24), new THREE.MeshBasicMaterial({ color: 0xffe44d }));
    bar.position.set(0, 0.58, 0); ex.add(dot, bar); g.add(ex);
    const qm = new THREE.Group(); qm.name = 'questDone'; qm.position.set(0, 3.35, 0); qm.visible = false;
    const qMat = new THREE.MeshBasicMaterial({ color: 0x4ade80 });
    const qDot = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.22), qMat);
    const qStem = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.34, 0.22), qMat); qStem.position.set(0, 0.38, 0);
    const qRight = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.34, 0.22), qMat); qRight.position.set(0.22, 0.62, 0);
    const qTop = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.20, 0.22), qMat); qTop.position.set(0.06, 0.84, 0);
    qm.add(qDot, qStem, qRight, qTop); g.add(qm);
    return g;
  }




  private rebuildWebMeshes(opening?: ChunkSurface[], bombTerrain?: ReturnType<typeof buildThreeChunkMeshes>): void {
    // Keep shader programs referenced until the incoming materials have
    // rendered once. Disposing both groups first can force a synchronous
    // relink on the very next draw. Never keep more than one retired stage.
    this.releaseRetiredBomb();
    if (this.renderedBomb && this.spec.mode === "bomb") {
      this.retiredBomb = new THREE.Group();
      this.retiredBomb.add(...this.worldGroup.children, ...this.mobGroup.children);
    } else {
      disposeObject3D(this.worldGroup);
      this.worldGroup.clear();
      disposeObject3D(this.mobGroup);
      this.mobGroup.clear();
    }
    this.renderedBomb = false;
    this.instancedByMat.clear();
    this.mobBodyMesh = null;
    this.mobHeadMesh = null;

    if (this.spec.mode === "bomb") {
      // Changing the light count recompiles every lit shader on the first
      // switch out of the cabin. Keep the same slot dark on other stages.
      const power = this.spec.stageId === "bomb-01-cabin" ? 22 : 0;
      const heroAccentLight = new THREE.PointLight(0xffb84d, power, 24, 1.5);
      heroAccentLight.position.set(0, 5.2, -45.5);
      this.worldGroup.add(heroAccentLight);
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

    this.tureNpcs = [];
    this.questBeacons = [];
    if (this.spec.regionId === REGION1_ID) {
      for (const pl of REGION1_PLACES) {
        const npc = this.spawnArticulatedTure(pl.turePos[0], pl.turePos[1], pl.turePos[2], pl.teePos[0], pl.teePos[2] + 9);
        this.worldGroup.add(npc); this.tureNpcs.push(npc);
      }
      for (const tgt of [
        { x: 4, y: 10.0, z: -43, r: 4.6 },
        { x: -24, y: 11.4, z: -146, r: 3.2 },
        { x: -16, y: 11.4, z: -153, r: 3.2 },
        { x: 8.5, y: 24.5, z: -269, r: 2.5 },
        { x: 27.5, y: 24.5, z: -269, r: 2.5 },
        { x: 18, y: 35.5, z: -280, r: 5.2 },
      ]) {
        // pulsing golden target ring + bouncing golden arrow, readable for a child who cannot read
        const g = new THREE.Group();
        const ring = new THREE.Mesh(new THREE.RingGeometry(tgt.r, tgt.r + 0.55, 44), new THREE.MeshBasicMaterial({ color: 0xffd21f, side: THREE.DoubleSide, transparent: true, opacity: 0.95, depthTest: false }));
        ring.renderOrder = 5;
        const halo = new THREE.Mesh(new THREE.RingGeometry(tgt.r + 0.55, tgt.r + 0.95, 44), new THREE.MeshBasicMaterial({ color: 0xfff4b0, side: THREE.DoubleSide, transparent: true, opacity: 0.7, depthTest: false }));
        halo.renderOrder = 5;
        g.add(ring, halo);
        const arrow = new THREE.Group(); arrow.name = 'targetArrow';
        const am = new THREE.MeshBasicMaterial({ color: 0xffc400, depthTest: false });
        const outline = new THREE.MeshBasicMaterial({ color: 0x5a3200, depthTest: false });
        const head = new THREE.Mesh(new THREE.ConeGeometry(1.25, 1.9, 4), am); head.rotation.y = Math.PI / 4; head.rotation.z = Math.PI; head.position.y = 0.95;
        const shaft = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.8, 0.5), am); shaft.position.y = 2.7;
        const headO = new THREE.Mesh(new THREE.ConeGeometry(1.5, 2.2, 4), outline); headO.rotation.y = Math.PI / 4; headO.rotation.z = Math.PI; headO.position.y = 0.95;
        const shaftO = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.9, 0.4), outline); shaftO.position.y = 2.7;
        for (const m of [headO, shaftO]) { m.renderOrder = 6; arrow.add(m); }
        for (const m of [head, shaft]) { m.renderOrder = 7; arrow.add(m); }
        arrow.position.set(0, tgt.r + 1.2, 0.3);
        g.add(arrow);
        g.position.set(tgt.x, tgt.y, tgt.z + 2.0); this.worldGroup.add(g); this.questBeacons.push(g);
      }
    }
    if (this.spec.regionId === REGION1_ID) {
      const wc = new THREE.Group();
      const brDeck = new THREE.Group(); brDeck.name = 'rebuiltBridge'; brDeck.visible = false;
      const goldWood = new THREE.MeshStandardMaterial({ color: 0xe8b04a, roughness: 0.6 });
      const goldWoodDark = new THREE.MeshStandardMaterial({ color: 0xc98a2e, roughness: 0.65 });
      // whole golden-wood deck across the bridge, with plank seams
      const deckMesh = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.4, 28.6), goldWood);
      deckMesh.position.set(-20, 8.3, -150); brDeck.add(deckMesh);
      for (let pz = -163.6; pz <= -136.4; pz += 1.2) {
        const seam = new THREE.Mesh(new THREE.BoxGeometry(8.82, 0.06, 0.12), goldWoodDark);
        seam.position.set(-20, 8.52, pz); brDeck.add(seam);
      }
      // railings with posts and lit lanterns
      for (const side of [-1, 1]) {
        const rx = -20 + side * 4.55;
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.3, 28.6), goldWoodDark);
        rail.position.set(rx, 10.0, -150); brDeck.add(rail);
        for (let pz = -164; pz <= -136; pz += 2.0) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.36, 1.7, 0.36), goldWoodDark);
          post.position.set(rx, 9.3, pz); brDeck.add(post);
        }
        for (const pz of [-162, -156, -150, -144, -138]) {
          const lp = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1.2, 0.3), new THREE.MeshStandardMaterial({ color: 0x3b2a1a }));
          lp.position.set(rx, 10.7, pz); brDeck.add(lp);
          const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.9, 0.8), new THREE.MeshBasicMaterial({ color: 0xffe27a }));
          lamp.position.set(rx, 11.6, pz); brDeck.add(lamp);
        }
      }
      // the cart crossing the repaired bridge
      const cart = new THREE.Group(); cart.name = 'bridgeCartAfter';
      const cartBody = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.1, 3.0), new THREE.MeshStandardMaterial({ color: 0xb5651d, roughness: 0.7 })); cartBody.position.y = 1.25; cart.add(cartBody);
      const hay = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.8, 2.6), new THREE.MeshStandardMaterial({ color: 0xf2cf4a, roughness: 0.8 })); hay.position.y = 2.15; cart.add(hay);
      for (const [wx, wz] of [[-1.2, -1.0], [1.2, -1.0], [-1.2, 1.0], [1.2, 1.0]]) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.22, 12), new THREE.MeshStandardMaterial({ color: 0x4a2e16 }));
        wheel.rotation.z = Math.PI / 2; wheel.position.set(wx, 0.62, wz); cart.add(wheel);
      }
      cart.position.set(-20, 8.5, -150); brDeck.add(cart);
      const flagM = new THREE.MeshBasicMaterial({ color: 0x4ade80 });
      for (const fz of [-160, -150, -140]) {
        for (const fx of [-24.6, -15.4]) {
          const f = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.4, 1.0), flagM);
          f.position.set(fx, 10.6, fz); brDeck.add(f);
        }
      }
      wc.add(brDeck);
      // before repair: broken planks hanging into the gap and a sad cart waiting at the near end
      const broken = new THREE.Group(); broken.name = 'brokenBridge'; broken.visible = true;
      const oldWood = new THREE.MeshStandardMaterial({ color: 0x8a6236, roughness: 0.85 });
      for (let i = 0; i < 7; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const pl = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.22, 2.6), oldWood);
        pl.position.set(-23.6 + i * 1.2, 7.6 - (i % 3) * 0.25, -150 + side * 2.9);
        pl.rotation.x = side * (0.55 + (i % 3) * 0.18); pl.rotation.z = (i % 3 - 1) * 0.15;
        broken.add(pl);
      }
      for (const side of [-1, 1]) {
        const beam = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 2.2), oldWood);
        beam.position.set(-20 + side * 3.6, 7.4, -150 + side * 3.0); beam.rotation.x = side * 0.7; broken.add(beam);
      }
      const sadCart = new THREE.Group();
      const scBody = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.1, 3.0), new THREE.MeshStandardMaterial({ color: 0x7a5230, roughness: 0.8 })); scBody.position.y = 1.25; sadCart.add(scBody);
      const scLoad = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.7, 2.4), new THREE.MeshStandardMaterial({ color: 0x9a8a5a, roughness: 0.9 })); scLoad.position.y = 2.1; sadCart.add(scLoad);
      for (const [wx, wz] of [[-1.2, -1.0], [1.2, -1.0], [-1.2, 1.0], [1.2, 1.0]]) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.22, 12), new THREE.MeshStandardMaterial({ color: 0x3e2a16 }));
        wheel.rotation.z = Math.PI / 2; wheel.position.set(wx, 0.62, wz); sadCart.add(wheel);
      }
      // drooping sign board: a sad face drawn from blocks
      const face = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.6, 0.15), new THREE.MeshBasicMaterial({ color: 0xffe08a })); face.position.set(0, 3.3, 1.55); sadCart.add(face);
      for (const ex of [-0.4, 0.4]) { const eye = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.3, 0.06), new THREE.MeshBasicMaterial({ color: 0x2a1c0a })); eye.position.set(ex, 3.5, 1.66); sadCart.add(eye); }
      const frown = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.14, 0.06), new THREE.MeshBasicMaterial({ color: 0x2a1c0a })); frown.position.set(0, 2.9, 1.66); sadCart.add(frown);
      sadCart.position.set(-20, region1GroundY(-20, -131), -131);
      broken.add(sadCart);
      wc.add(broken);
      // castle before: dark banners on the front towers; after victory the bright hero banners replace them
      const darkBanners = new THREE.Group(); darkBanners.name = 'darkBanners';
      const darkM = new THREE.MeshStandardMaterial({ color: 0x2b2633, roughness: 0.9 });
      for (const [bx, by, bz] of [[-1, 29, -264.0], [37, 29, -264.0], [-1, 34, -293.0], [37, 34, -293.0], [18, 41, -298.2]]) {
        const db = new THREE.Mesh(new THREE.BoxGeometry(3.4, 11.5, 0.55), darkM); db.position.set(bx, by, bz + 0.1); darkBanners.add(db);
      }
      wc.add(darkBanners);
      const heroBanners = new THREE.Group(); heroBanners.name = 'heroBanners'; heroBanners.visible = false;
      const emMat = new THREE.MeshBasicMaterial({ color: 0x22e58b });
      const gdMat = new THREE.MeshBasicMaterial({ color: 0xffd84d });
      for (const [bx, bz, by] of [[-1, -269, 30], [37, -269, 30], [-1, -298, 36], [37, -298, 36]]) {
        const b1 = new THREE.Mesh(new THREE.BoxGeometry(2.6, 8.5, 0.5), emMat); b1.position.set(bx, by, bz + 4.6);
        const b2 = new THREE.Mesh(new THREE.BoxGeometry(1.0, 8.5, 0.55), gdMat); b2.position.set(bx, by, bz + 4.65);
        heroBanners.add(b1, b2);
      }
      // Giant Emerald & Gold Hero Banners draped on all 4 front tower faces + Keep
      const megaEm = new THREE.MeshBasicMaterial({ color: 0x1ee682 });
      const megaGold = new THREE.MeshBasicMaterial({ color: 0xffe04d });
      for (const [bx, by, bz] of [[-1, 29, -264.0], [37, 29, -264.0], [-1, 34, -293.0], [37, 34, -293.0], [18, 41, -298.2]]) {
        const bMesh = new THREE.Mesh(new THREE.BoxGeometry(3.4, 11.5, 0.55), megaEm); bMesh.position.set(bx, by, bz); heroBanners.add(bMesh);
        const trim = new THREE.Mesh(new THREE.BoxGeometry(3.8, 1.1, 0.65), megaGold); trim.position.set(bx, by + 5.4, bz); heroBanners.add(trim);
        const star = new THREE.Mesh(new THREE.OctahedronGeometry(1.15), megaGold); star.position.set(bx, by + 0.8, bz + 0.45); heroBanners.add(star);
      }
      // Radiant Emerald Portal light pillar + golden halo ring
      const beamMat = new THREE.MeshBasicMaterial({ color: 0x5ef7c8, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false });
      const portalGlow = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 5.6, 36, 18, 1, true), beamMat);
      portalGlow.position.set(18, 36, -293); heroBanners.add(portalGlow);
      const haloRing = new THREE.Mesh(new THREE.TorusGeometry(6.2, 0.45, 10, 28), new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.92, side: THREE.DoubleSide }));
      haloRing.position.set(18, 27.0, -290); heroBanners.add(haloRing);
      // Vibrant aerial fireworks bursts + celebration confetti in the sky above the freed castle
      for (const [fwx, fwy, fwz, fCol] of [[3, 46, -270, 0xffd238], [33, 47, -270, 0x3bf09c], [18, 52, -278, 0xff5c8a], [10, 42, -264, 0x4de8ff], [26, 43, -264, 0xffe066]]) {
        const core = new THREE.Mesh(new THREE.OctahedronGeometry(1.1), new THREE.MeshBasicMaterial({ color: 0xffffff })); core.position.set(fwx, fwy, fwz); heroBanners.add(core);
        for (let ray = 0; ray < 14; ray++) {
          const a = (ray / 14) * Math.PI * 2; const el = ((ray % 3) - 1) * 0.55; const r = 2.8 + (ray % 2) * 1.4;
          const spk = new THREE.Mesh(new THREE.OctahedronGeometry(0.65), new THREE.MeshBasicMaterial({ color: fCol }));
          spk.position.set(fwx + Math.cos(a) * r, fwy + Math.sin(el) * r, fwz + Math.sin(a) * r); heroBanners.add(spk);
        }
      }
      const confCols = [0xffe066, 0x3bf09c, 0xff6b9d, 0x66d9ff, 0xffffff];
      for (let sp = 0; sp < 40; sp++) {
        const ang = (sp / 40) * Math.PI * 2; const rad = 3 + (sp % 5) * 3.6;
        const sm = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.75, 0.25), new THREE.MeshBasicMaterial({ color: confCols[sp % confCols.length] }));
        sm.position.set(18 + Math.cos(ang) * rad, 24 + (sp % 7) * 3.2, -268 + Math.sin(ang) * 7);
        sm.rotation.set(sp * 0.5, sp * 0.7, sp * 0.3); heroBanners.add(sm);
      }
      // Cheering villagers with raised arms standing right on the sunlit plaza in front of the open portal!
      for (const [vx, vz, shirtCol] of [[9.5, -256, 0xe54848], [13.5, -254, 0x3b82f6], [17.8, -255, 0xffe048], [22.0, -254, 0xf59e0b], [26.0, -256, 0x10b981]]) {
        const vg = new THREE.Group();
        const body = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.5, 0.75), new THREE.MeshStandardMaterial({ color: shirtCol, roughness: 0.55 })); body.position.y = 1.2; vg.add(body);
        const head = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.05, 1.05), new THREE.MeshStandardMaterial({ color: 0xf4c7a1, roughness: 0.55 })); head.position.y = 2.45; vg.add(head);
        const armL = new THREE.Mesh(new THREE.BoxGeometry(0.36, 1.25, 0.36), new THREE.MeshStandardMaterial({ color: shirtCol, roughness: 0.55 })); armL.position.set(-0.82, 2.35, 0); armL.rotation.z = 0.52; vg.add(armL);
        const armR = new THREE.Mesh(new THREE.BoxGeometry(0.36, 1.25, 0.36), new THREE.MeshStandardMaterial({ color: shirtCol, roughness: 0.55 })); armR.position.set(0.82, 2.35, 0); armR.rotation.z = -0.52; vg.add(armR);
        vg.scale.setScalar(1.3); vg.position.set(vx, 19.6, vz); heroBanners.add(vg);
      }
      wc.add(heroBanners);
      // Chapter rewards in the world: villagers cheer (raised arms, jumping) at the opened gate, the repaired bridge and the freed castle.
      const cheerVillager = (vx: number, vy: number, vz: number, shirtCol: number, scale: number) => {
        const vg = new THREE.Group();
        const shirt = new THREE.MeshStandardMaterial({ color: shirtCol, roughness: 0.55 });
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.1, 0.55), shirt); body.position.y = 0.9; vg.add(body);
        const head = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.75, 0.75), new THREE.MeshStandardMaterial({ color: 0xf4c7a1, roughness: 0.55 })); head.position.y = 1.8; vg.add(head);
        const hat = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.25, 0.85), new THREE.MeshStandardMaterial({ color: 0x6b4422, roughness: 0.7 })); hat.position.y = 2.25; vg.add(hat);
        for (const side of [-1, 1]) {
          const arm = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.95, 0.26), shirt);
          arm.position.set(side * 0.6, 1.75, 0); arm.rotation.z = -side * 0.6; vg.add(arm);
        }
        for (const side of [-1, 1]) {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.4, 0.4), new THREE.MeshStandardMaterial({ color: 0x3b4a62, roughness: 0.7 }));
          leg.position.set(side * 0.2, 0.2, 0); vg.add(leg);
        }
        vg.scale.setScalar(scale * 1.7); vg.position.set(vx, vy + 1.15, vz);
        vg.userData.baseY = vy + 1.15;
        return vg;
      };
      const mkCheer = (name: string, spots: Array<[number, number, number]>) => {
        const g = new THREE.Group(); g.name = name; g.visible = false;
        for (const [vx, vz, col] of spots) g.add(cheerVillager(vx, region1GroundY(vx, vz), vz, col, 1.3));
        wc.add(g);
        return g;
      };
      const vCheer = mkCheer('villageCheer', [[-1.2, -24, 0xe54848], [-3.4, -28, 0x3b82f6], [9.2, -24, 0xffe048], [11.4, -28, 0x10b981], [1.0, -21, 0xf59e0b], [7.2, -21, 0xa855f7]]);
      for (let i = 0; i < 10; i++) {
        const f = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.9, 0.12), new THREE.MeshBasicMaterial({ color: [0xffd23a, 0xff5a7a, 0x4fc3ff, 0x7dff5a][i % 4] }));
        f.position.set(-1.5 + i * 1.2, 12.0 - Math.sin((i / 9) * Math.PI) * 1.2, -40.2); vCheer.add(f);
      }
      mkCheer('bridgeCheer', [[-23, -143, 0xe54848], [-17, -145, 0x3b82f6], [-22.5, -156, 0xffe048], [-17.5, -158, 0x10b981], [-20, -140, 0xa855f7]]);
      mkCheer('castleCheer', [[2, -236, 0xe54848], [7, -234, 0x3b82f6], [12, -236, 0xffe048], [-2, -238, 0x10b981], [16, -238, 0xa855f7]]);
      // Reusable 16m Rounded Translucent Slime King + Faceted Crystal Clusters + Victory Debris Burst (voxelHeroKit.ts)
      const slimeGloss = new THREE.Group(); // king is portable spec.voxels now
      slimeGloss.name = 'slimeGloss';
      const crysL = new THREE.Group(); crysL.name = 'heroCrystalL';
      const crysR = new THREE.Group(); crysR.name = 'heroCrystalR';
      const vDebris = buildVictoryDebrisBurst(18, 22.0, -282);
      vDebris.visible = false;
      wc.add(crysL, crysR, vDebris);
      wc.add(slimeGloss);
      this.worldGroup.add(wc);
      this.worldChangesGroup = wc;
    }
    if (this.spec.regionId === REGION2_ID) {
      for (let pi = 0; pi < REGION2_PLACES.length; pi++) {
        const pl = REGION2_PLACES[pi];
        const mg = new THREE.Group();
        const jacket = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.45, 0.8), new THREE.MeshStandardMaterial({ color: 0xe68a2e, roughness: 0.55 })); jacket.position.y = 1.1; mg.add(jacket);
        const head = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.05, 1.05), new THREE.MeshStandardMaterial({ color: 0xf6cba8, roughness: 0.55 })); head.position.y = 2.35; mg.add(head);
        const hair = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.85, 1.15), new THREE.MeshStandardMaterial({ color: 0xa855f7, roughness: 0.5 })); hair.position.set(0, 2.55, -0.15); mg.add(hair);
        const helm = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.52, 1.32), new THREE.MeshStandardMaterial({ color: 0xffd238, metalness: 0.3, roughness: 0.35 })); helm.position.y = 3.0; mg.add(helm);
        const gog = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.38, 0.25), new THREE.MeshBasicMaterial({ color: 0x38f2ff })); gog.position.set(0, 2.48, 0.52); mg.add(gog);
        const ex = new THREE.Mesh(new THREE.BoxGeometry(0.32, 1.15, 0.32), new THREE.MeshBasicMaterial({ color: 0xffe048 })); ex.name = 'questEx'; ex.position.y = 4.2; mg.add(ex);
        const qm = new THREE.Mesh(new THREE.OctahedronGeometry(0.55), new THREE.MeshBasicMaterial({ color: 0x34f5a8 })); qm.name = 'questDone'; qm.position.y = 4.2; qm.visible = false; mg.add(qm);
        mg.scale.setScalar(1.35); mg.position.set(pl.majaPos[0], pl.majaPos[1], pl.majaPos[2]);
        this.worldGroup.add(mg); this.tureNpcs.push(mg);
      }
      // Region 2 dynamic world changes: rolling golden ore cart (P1), resonance light beams (P2), Sky Elevator + Hero Banners + Fireworks + Cheering Miners (P3)!
      const wc2 = new THREE.Group(); wc2.name = 'region2WorldChanges';
      const r2Victory = new THREE.Group(); r2Victory.name = 'r2Victory'; r2Victory.visible = false;
      const elevBeam = new THREE.Mesh(new THREE.CylinderGeometry(5.0, 6.8, 65, 18, 1, true), new THREE.MeshBasicMaterial({ color: 0x38f2ff, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false }));
      elevBeam.position.set(0, 44, -296); r2Victory.add(elevBeam);
      const elevRing = new THREE.Mesh(new THREE.TorusGeometry(7.5, 0.55, 10, 28), new THREE.MeshBasicMaterial({ color: 0xffe066, side: THREE.DoubleSide }));
      elevRing.position.set(0, 26, -293); r2Victory.add(elevRing);
      for (const [fx, fy, fz, col] of [[-18, 46, -286, 0x22e8ff], [18, 48, -286, 0xd478ff], [0, 55, -292, 0xffe066], [-10, 42, -278, 0x3bf09c], [10, 43, -278, 0xff6b9d]]) {
        for (let r = 0; r < 12; r++) {
          const a = (r / 12) * Math.PI * 2;
          const sp = new THREE.Mesh(new THREE.OctahedronGeometry(0.8), new THREE.MeshBasicMaterial({ color: col }));
          sp.position.set(fx + Math.cos(a) * 3.8, fy + Math.sin(a) * 3.2, fz + Math.sin(a) * 2.5); r2Victory.add(sp);
        }
      }
      for (const [vx, vz, col] of [[-12, -262, 0x38bdf8], [-6, -260, 0xa855f7], [0, -261, 0xffd238], [6, -260, 0x34d399], [12, -262, 0xf97316]]) {
        const vg = new THREE.Group();
        const bd = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.5, 0.8), new THREE.MeshStandardMaterial({ color: col, roughness: 0.55 })); bd.position.y = 1.2; vg.add(bd);
        const hd = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.05, 1.05), new THREE.MeshStandardMaterial({ color: 0xf6cba8, roughness: 0.55 })); hd.position.y = 2.45; vg.add(hd);
        const hm = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.45, 1.25), new THREE.MeshStandardMaterial({ color: 0xffd238 })); hm.position.y = 3.05; vg.add(hm);
        const aL = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.2, 0.35), new THREE.MeshStandardMaterial({ color: col })); aL.position.set(-0.8, 2.3, 0); aL.rotation.z = 0.55; vg.add(aL);
        const aR = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.2, 0.35), new THREE.MeshStandardMaterial({ color: col })); aR.position.set(0.8, 2.3, 0); aR.rotation.z = -0.55; vg.add(aR);
        vg.scale.setScalar(1.35); vg.position.set(vx, 16.5, vz); r2Victory.add(vg);
      }
      wc2.add(r2Victory);
      this.worldGroup.add(wc2); this.worldChangesGroup = wc2;
    }
    if (this.spec.terrainChunks && this.spec.terrainChunks.length > 0) {
      const r1p = this.storyQuestProgress.region1;
      const bridgeBroken = this.spec.regionId === REGION1_ID && !(r1p.tntLeft && r1p.tntRight);
      // loadStage already applied the quest cuts for both renderers.
      const chunks = this.spec.terrainChunks;
      const prepared = this.trilogyMode === "story" && this.stageIndex >= 3 ? this.minePreload.take(chunks) : undefined;
      const built = prepared ?? bombTerrain ?? buildThreeChunkMeshes(chunks, opening);
      this.bridgeGapCut = bridgeBroken;
      this.worldGroup.add(built.group);
      this.chunkStats = built.stats;
    } else {
      this.chunkStats = null;
    }
    const voxelTex = getVoxelMicroTexture();
    const cubeGeo = new THREE.BoxGeometry(1, 1, 1);
    const tmpCol = new THREE.Color();
    for (const [matId, indices] of byMat) {
      const p = VOXEL_PALETTE[matId] ?? VOXEL_PALETTE[0];
      // Three multiplies the material by the instance tint. Applying the
      // palette twice crushed dark bunker walls and stonework to black.
      const bomb = this.spec.mode === "bomb";
      const powder = bomb && !this.spec.mechanic.includes("500") && matId === VoxelMat.TNT;
      const primary = matId === VoxelMat.TNT_CORE && bomb &&
        indices.every(i => this.spec.voxels[i].tag === "primary-charge");
      const chargeMap = primary || powder ? bombChargeTexture(primary) : null;
      const mat = new THREE.MeshStandardMaterial({
        map: chargeMap ?? (p.emissive < 0.35 && voxelTex ? voxelTex : null),
        color: bomb || this.spec.mode === "story" ? 0xffffff : p.hex,
        roughness: p.rough,
        metalness: p.metal,
        emissive: primary ? 0x441500 : p.emissive > 0 ? p.hex : 0x000000,
        emissiveIntensity: p.emissive * 0.65,
      });
      const mesh = new THREE.InstancedMesh(cubeGeo, mat, indices.length);
      const map = new Map<number, number>();
      const baseCol = new THREE.Color(chargeMap ? 0xffffff : p.hex);
      const useJitter = (!!this.spec.worldBuilt || this.spec.mode === "story") && p.emissive < 0.4;
      for (let k = 0; k < indices.length; k++) {
        const vIdx = indices[k];
        const v = this.spec.voxels[vIdx];
        DUMMY.position.set(v.x, v.y, v.z);
        DUMMY.rotation.set(0, 0, 0);
        // The browser has its own quest beacons. The portable gold blocks
        // are for HQ only and would otherwise show through the prologue.
        if (v.tag?.startsWith("mk-")) DUMMY.scale.setScalar(0);
        else DUMMY.scale.set(v.sx, v.sy, v.sz);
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
      mesh.castShadow = p.emissive < 0.35;
      mesh.receiveShadow = true;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      const isCloudOrGlow = p.emissive >= 0.4 || matId === 75 || matId === 76 || matId === 77;
      mesh.castShadow = !!this.spec.worldBuilt && !isCloudOrGlow;
      mesh.receiveShadow = !!this.spec.worldBuilt && !isCloudOrGlow;
      mesh.castShadow = true; mesh.receiveShadow = true; this.worldGroup.add(mesh);
      // Three caches the initial instance bounds. Include the far end of
      // the rail so single-material parts cannot disappear mid-crossing.
      if (this.cartParts.some(i => map.has(i))) {
        mesh.computeBoundingSphere();
        mesh.boundingSphere?.union(new THREE.Sphere(new THREE.Vector3(19,11,-48),5));
      }
      this.instancedByMat.set(matId, { mesh, voxelToInst: map });
    }
    // Browser tint: lighter lime body for the Slime King so he separates from green foliage.
    const bossMesh = this.instancedByMat.get(1);
    if (bossMesh) {
      // instance colour multiplies the grass palette colour (0x5ad442); compensate so the body renders as lime (180,235,70)
      const base = bossMesh.mesh.material instanceof THREE.MeshStandardMaterial ? bossMesh.mesh.material.color : new THREE.Color(0x5ad442);
      const want = new THREE.Color().setRGB(180 / 255, 235 / 255, 70 / 255, THREE.SRGBColorSpace);
      const lime = new THREE.Color((want.r / base.r) * 1.25, (want.g / base.g) * 1.22, (want.b / base.b) * 1.2);
      let tinted = false;
      for (const [vIdx, k] of bossMesh.voxelToInst) {
        if (this.spec.voxels[vIdx]?.tag === 'p3-boss') { bossMesh.mesh.setColorAt(k, lime); tinted = true; }
      }
      if (tinted && bossMesh.mesh.instanceColor) bossMesh.mesh.instanceColor.needsUpdate = true;
    }
    const rdrShadow = (this.ctx.renderer as { shadowMap?: { needsUpdate?: boolean } } | undefined)?.shadowMap;
    if (rdrShadow) rdrShadow.needsUpdate = true;
    if (this.sunLight) this.sunLight.shadow.needsUpdate = true;

    // Build instanced voxel mobs (500 mobs in just 2 draw calls!)
    if (this.spec.mobs.length > 0) {
      const detailed = this.spec.mechanic === "mobs-blast-500" || this.spec.regionId === REGION1_ID;
      const bodyGeo = detailed ? crowdBody() : new THREE.BoxGeometry(0.9, 1.35, 0.55);
      const bodyMat = new THREE.MeshStandardMaterial({ color: 0x2b8ea8, roughness: 0.78 });
      const headGeo = detailed ? crowdHead() : new THREE.BoxGeometry(0.75, 0.75, 0.75);
      const headMat = new THREE.MeshStandardMaterial({ color: 0x58b847, roughness: 0.72 });
      this.mobBodyMesh = new THREE.InstancedMesh(bodyGeo, bodyMat, this.spec.mobs.length);
      this.mobHeadMesh = new THREE.InstancedMesh(headGeo, headMat, this.spec.mobs.length);
      if (detailed) {
        // Keep both batches. Distinct uniforms stop the crowd blending into the pitch.
        bodyMat.vertexColors = headMat.vertexColors = true;
        bodyMat.color.setHex(0xffffff);
        headMat.color.setHex(0xffffff);
        const outfits = {
          [MobKind.ZOMBIE]: [0x2744bf, 0x9add52],
          [MobKind.CREEPER]: [0x742ecc, 0x48f3bf],
          [MobKind.SKELETON]: [0x28334f, 0xfff1de],
          [MobKind.SLIME]: [0x086cac, 0x42dbff],
          [MobKind.VILLAGER]: [0xb53048, 0xffbf55],
        };
        const tint = new THREE.Color();
        this.spec.mobs.forEach((mob, i) => {
          const [shirt, head] = outfits[mob.kind as keyof typeof outfits] ?? outfits[MobKind.ZOMBIE];
          this.mobBodyMesh!.setColorAt(i, tint.setHex(shirt));
          this.mobHeadMesh!.setColorAt(i, tint.setHex(head));
        });
      }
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
      const festival = this.spec.mechanic === "mobs-blast-500";
      // On the village road the visible voxel cap sits above the terrain sample.
      const floor = festival ? .5 : this.spec.regionId === REGION1_ID && m.kind === MobKind.ZOMBIE ? .54 : 0;
      DUMMY.position.set(m.x, floor + m.y + 0.75 * m.scale, m.z);
      DUMMY.rotation.set(m.blasted ? m.yaw * 0.7 : 0, festival && !m.blasted ? .4*Math.sin(m.yaw) : m.yaw, m.blasted ? m.yaw * 0.5 : 0);
      DUMMY.scale.setScalar(m.scale);
      DUMMY.updateMatrix();
      this.mobBodyMesh.setMatrixAt(i, DUMMY.matrix);

      DUMMY.position.set(m.x, floor + m.y + 1.82 * m.scale, m.z);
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

  private rxSetVoxel(vi: number, px: number, py: number, pz: number, sx: number, sy: number, sz: number, rotZ = 0): void {
    const v = this.spec.voxels[vi];
    const bucket = this.instancedByMat.get(v.mat);
    if (!bucket) return;
    const k = bucket.voxelToInst.get(vi);
    if (k === undefined) return;
    DUMMY.position.set(px, py, pz);
    DUMMY.rotation.set(0, 0, rotZ);
    DUMMY.scale.set(sx, sy, sz);
    DUMMY.updateMatrix();
    bucket.mesh.setMatrixAt(k, DUMMY.matrix);
    bucket.mesh.instanceMatrix.needsUpdate = true;
    DUMMY.rotation.set(0, 0, 0);
  }

  private rxBaseOf(vi: number) {
    let b = this.rxBase.get(vi);
    if (!b) { const v = this.spec.voxels[vi]; b = { x: v.x, y: v.y, z: v.z, sx: v.sx, sy: v.sy, sz: v.sz }; this.rxBase.set(vi, b); }
    return b;
  }

  /**
   * After the bell is rung and its celebration (swing + shockwave) ends, hoist it up into the
   * belfry above the gate roof over ~1 s so the road through the gate is free for the travel camera.
   * A reload with bellRung already true starts with the bell raised.
   */
  private updateBellHoist(dt: number, bellRung: boolean, prev: { bell: boolean } | null): void {
    if (!bellRung) { this.bellHoist = 0; this.bellHoistT = -1; this.bellWebLifted = false; return; }
    if (this.bellHoist < 1 && this.bellHoistT < 0) {
      if (prev === null) this.bellHoist = 1;
      else if (this.bellSwingT < 0) this.bellHoistT = 0;
    }
    if (this.bellHoistT >= 0 && this.bellHoist < 1) {
      this.bellHoistT += dt;
      const k = Math.min(1, this.bellHoistT / 1.0);
      this.bellHoist = k * k * (3 - 2 * k);
      if (k >= 1) { this.bellHoist = 1; this.bellHoistT = -1; }
    }
    if (this.bellSwingT < 0 && (this.bellHoist > 0 || this.bellWebLifted)) {
      this.bellWebLifted = this.bellHoist > 0;
      for (let vi = 0; vi < this.spec.voxels.length; vi++) {
        const v = this.spec.voxels[vi];
        if (v.tag !== 'quest-bell' || !v.alive) continue;
        const b = this.rxBaseOf(vi);
        this.rxSetVoxel(vi, b.x, b.y + this.bellHoist * BELL_HOIST_LIFT, b.z, b.sx, b.sy, b.sz, 0);
      }
    }
    const r1 = this.storyQuestProgress.region1;
    for (let vi = 0; vi < this.spec.voxels.length; vi++) {
      const v = this.spec.voxels[vi];
      const tag = v.tag;
      if (!tag || !tag.startsWith('mk-')) continue;
      const base = tag.replace('-arrow', '');
      const ringId = base === 'mk-bell' ? 'bell' : base === 'mk-tnt-left' ? 'tntLeft' : base === 'mk-tnt-right' ? 'tntRight' : 'crown';
      const show = !this.questBeacons.length && this.gateTime < 0 && region1RingVisible(r1, ringId);
      if (this.mkWebShown.get(vi) === show) continue;
      this.mkWebShown.set(vi, show);
      if (!show) this.hideWebVoxel(vi, v.mat);
      else { const b = this.rxBaseOf(vi); this.rxSetVoxel(vi, b.x, b.y, b.z, b.sx, b.sy, b.sz, 0); }
    }
  }

  /** Travel out of the village waits until the bell has been hoisted clear of the gate. */
  private bellBlocksTravel(): boolean {
    return this.spec.regionId === REGION1_ID && this.stageIndex === 0 && this.storyQuestProgress.region1.bellRung && this.bellHoist < 1;
  }

  private updateChapterReactions(dt: number): void {
    if (this.spec.regionId !== REGION1_ID) return;
    const r1 = this.storyQuestProgress.region1;
    const prev = this.rxPrev;
    if (prev) {
      if (r1.bellRung && !prev.bell) this.bellSwingT = 0;
      if (r1.crownHits > prev.crown && !r1.bossDefeated) this.kingHitT = 0;
      if (r1.bossDefeated && !prev.boss) { this.kingBurstT = 0; this.kingHitT = -1; this.spawnSlimeBurst(); }
    }
    this.rxPrev = { bell: r1.bellRung, crown: r1.crownHits, boss: r1.bossDefeated };
    this.updateBellHoist(dt, r1.bellRung, prev);
    // Bell swings around its beam and sends out a golden shockwave ring
    if (this.bellSwingT >= 0) {
      this.bellSwingT += dt;
      const t = this.bellSwingT;
      const ang = t < 3.2 ? Math.sin(t * 9) * 0.42 * Math.exp(-t * 0.9) : 0;
      const pivotY = 12.6;
      for (let vi = 0; vi < this.spec.voxels.length; vi++) {
        const v = this.spec.voxels[vi];
        if (v.tag !== 'quest-bell' || !v.alive) continue;
        const b = this.rxBaseOf(vi);
        const dy = b.y - pivotY;
        this.rxSetVoxel(vi, b.x - dy * Math.sin(ang) , pivotY + dy * Math.cos(ang) + this.bellHoist * BELL_HOIST_LIFT, b.z, b.sx, b.sy, b.sz, ang);
      }
      if (!this.rxShock) {
        this.rxShock = new THREE.Mesh(new THREE.TorusGeometry(1, 0.16, 8, 40), new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.95 }));
        this.worldGroup.add(this.rxShock);
      }
      const st = Math.min(1, t / 1.4);
      this.rxShock.visible = t < 1.4;
      this.rxShock.position.set(4, 10, -41);
      this.rxShock.scale.setScalar(1 + st * 9);
      (this.rxShock.material as THREE.MeshBasicMaterial).opacity = 0.95 * (1 - st);
      if (t > 3.2) { this.bellSwingT = -1; this.rxShock.visible = false; }
    }
    // King hit: squash, crown flies up and tumbles, stars
    if (this.kingHitT >= 0 && !r1.bossDefeated) {
      this.kingHitT += dt;
      const t = this.kingHitT;
      const sq = t < 1.6 ? Math.sin(Math.min(1, t / 1.6) * Math.PI) : 0;
      const baseY = 21.6;
      for (let vi = 0; vi < this.spec.voxels.length; vi++) {
        const v = this.spec.voxels[vi];
        if (!v.alive) continue;
        if (v.tag === 'p3-boss') {
          const b = this.rxBaseOf(vi);
          const fy = 1 - 0.32 * sq, fxz = 1 + 0.2 * sq;
          this.rxSetVoxel(vi, 18 + (b.x - 18) * fxz, baseY + (b.y - baseY) * fy, -281 + (b.z + 281) * fxz, b.sx * fxz, b.sy * fy, b.sz * fxz);
        }
      }
      if (!this.rxCrown) {
        this.rxCrown = new THREE.Group();
        const gold = new THREE.MeshStandardMaterial({ color: 0xffd23a, roughness: 0.35, metalness: 0.3, emissive: 0x6a4a00 });
        const band = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.4, 1.6, 12), gold); this.rxCrown.add(band);
        for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; const pr = new THREE.Mesh(new THREE.ConeGeometry(0.8, 2.4, 4), gold); pr.position.set(Math.sin(a) * 2.9, 1.8, Math.cos(a) * 2.9); this.rxCrown.add(pr); }
        this.worldGroup.add(this.rxCrown);
        this.rxStars = new THREE.Group();
        for (let i = 0; i < 9; i++) { const st = new THREE.Mesh(new THREE.OctahedronGeometry(0.55), new THREE.MeshBasicMaterial({ color: i % 2 ? 0xfff27a : 0xffffff })); this.rxStars.add(st); }
        this.worldGroup.add(this.rxStars);
      }
      const active = t < 2.2;
      // hide the real crown voxels while the flying crown is shown
      for (let vi = 0; vi < this.spec.voxels.length; vi++) {
        const v = this.spec.voxels[vi];
        if (v.tag !== 'quest-crown' || !v.alive) continue;
        const b = this.rxBaseOf(vi);
        if (active) this.rxSetVoxel(vi, b.x, b.y, b.z, 0.001, 0.001, 0.001);
        else this.rxSetVoxel(vi, b.x, b.y, b.z, b.sx, b.sy, b.sz);
      }
      this.rxCrown.visible = active;
      const fly = Math.sin(Math.min(1, t / 2.2) * Math.PI);
      this.rxCrown.position.set(18 + fly * 3.5, 38.5 + fly * 7.5, -280);
      this.rxCrown.rotation.set(fly * 1.2, t * 4, fly * 0.9);
      if (this.rxStars) {
        this.rxStars.visible = t < 1.8;
        this.rxStars.children.forEach((c, i) => {
          const a = (i / 9) * Math.PI * 2 + t * 3;
          const rr = 2 + t * 5;
          c.position.set(18 + Math.cos(a) * rr, 37 + Math.sin(a) * rr * 0.6 + t * 2, -277);
          c.rotation.z = t * 6;
        });
      }
      if (t > 2.2) this.kingHitT = -1;
    }
    // final defeat: slime cubes burst outward and fall
    if (this.kingBurstT >= 0 && this.rxCubes) {
      this.kingBurstT += dt;
      const t = this.kingBurstT;
      for (let i = 0; i < this.rxCubeVel.length; i++) {
        const c = this.rxCubeVel[i];
        c[1] -= 14 * dt;
        c[3] += c[0] * dt; c[4] += c[1] * dt; c[5] += c[2] * dt;
        if (c[4] < 21.9) { c[4] = 21.9; c[1] = Math.abs(c[1]) * 0.35; }
        DUMMY.position.set(c[3], c[4], c[5]);
        DUMMY.rotation.set(t * 3 + i, t * 2, 0);
        const sc = t < 3.5 ? 1 : Math.max(0.001, 1 - (t - 3.5));
        DUMMY.scale.setScalar(sc * c[6]);
        DUMMY.updateMatrix();
        this.rxCubes.setMatrixAt(i, DUMMY.matrix);
      }
      DUMMY.rotation.set(0, 0, 0);
      this.rxCubes.instanceMatrix.needsUpdate = true;
      this.rxCubes.visible = t < 4.5;
    }
  }

  private spawnSlimeBurst(): void {
    const n = 70;
    if (!this.rxCubes) {
      this.rxCubes = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0xb4eb46, roughness: 0.35 }), n);
      this.rxCubes.frustumCulled = false;
      this.worldGroup.add(this.rxCubes);
    }
    this.rxCubeVel = [];
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 5 + Math.random() * 9;
      this.rxCubeVel.push([Math.cos(a) * sp, 6 + Math.random() * 10, Math.sin(a) * sp * 0.7 + 2, 18 + (Math.random() - 0.5) * 6, 27 + Math.random() * 8, -281 + (Math.random() - 0.5) * 4, 1.0 + Math.random() * 0.9]);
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
    if (this.trilogyMode === "story") {
      this.cloudVeil = document.createElement("div");
      this.cloudVeil.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:17;opacity:0;background:radial-gradient(ellipse at 50% 70%,#fffdf0,#d6f1ff 60%,#9acef4)";
      document.body.append(this.cloudVeil);
    }
    const mark = document.createElement("div");
    mark.style.cssText = "position:fixed;transform:translate(-50%,-50%);z-index:18;pointer-events:none;width:clamp(42px,5vmin,82px);aspect-ratio:1;border:3px dashed #ffed71;border-radius:50%;filter:drop-shadow(0 2px 2px #15172d)";
    mark.innerHTML = '<svg viewBox="0 0 48 48" style="position:absolute;inset:0;overflow:visible"><path d="M12 -18 L24 -6 L36 -18" stroke="#15172d" stroke-width="10" fill="none"/><path d="M12 -18 L24 -6 L36 -18" stroke="#ffe247" stroke-width="6" fill="none"/><circle cx="24" cy="24" r="3" fill="white" stroke="#15172d"/></svg>';
    mark.hidden = true;
    document.body.append(mark);
    this.marker = mark;
    this.renderHud();
    this.dockHint(); if (this.hintNode) this.hintNode.style.display = (this.spec?.regionId === REGION1_ID || this.spec?.regionId === REGION2_ID) ? "none" : "";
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
    this.marker?.remove();
    this.marker = null;
    this.cloudVeil?.remove();
    this.cloudVeil = undefined;
    this.hudEl?.remove();
    this.hudEl = null;
  }

  private menuOpen = false;

  private renderHud(): void {
    if (!this.hudEl || !this.spec) return;
    if (this.marker) {
      const bomb = this.spec.mode === "bomb" && !this.spec.mechanic.includes("500");
      this.marker.style.border = bomb ? "2px dashed #fff8ac" : "3px dashed #ffed71";
      this.marker.querySelector?.("circle")?.setAttribute("visibility", bomb ? "hidden" : "visible");
      this.marker.style.width = this.spec.mechanic === "mobs-blast-500"
        ? "clamp(64px,8vmin,104px)" : bomb ? "clamp(54px,6.6vmin,96px)" : "clamp(42px,5vmin,82px)";
    }
    const isDebug = typeof location !== "undefined" && new URLSearchParams(location.search).get("debug") === "1";
    const isStory = this.trilogyMode === "story";
    // Hide Launch Monitor waiting badge in play when menu is closed
    if (typeof document !== "undefined") {
      document.querySelectorAll<HTMLElement>("button[data-state], .hw-badge, #hw-badge").forEach((el) => {
        if ((el.getAttribute("aria-label") || "").includes("Launch Monitor") || (el.textContent || "").includes("Launch Monitor")) {
          el.style.display = (this.menuOpen || isDebug) ? "" : "none";
        }
      });
    }
    const modePills: Array<{ id: TrilogyModeId; label: string }> = [
      { id: "story", label: "STORY (15)" },
      { id: "bomb", label: "BOMB (20)" },
      { id: "range", label: "RANGE (5)" },
    ];
    const traveling = this.trilogyMode === "story" && this.travelDuration > this.travelTimer && this.stageIndex >= 3;
    const journey = this.stageIndex === 4 ? L("Följ malmvagnen", "Follow the minecart")
      : this.stageIndex === 5 ? L("Följ kristallernas ljus", "Follow the crystal light")
      : L("Vidare till", "Onward to");
    const clearBanner = traveling
      ? "<div style='padding:10px 22px;border-radius:14px;background:#101828ed;color:#ffe066;font-weight:900;font-size:22px;'>" + journey + "  →  " + L(this.spec.titleSv, this.spec.titleEn) + "</div>"
      : this.phase === "stageClear" && this.calloutText
      ? "<div data-bk-clear style='padding:10px 22px;border-radius:14px;background:rgba(16,24,40,0.92);border:2px solid #ffd84d;color:#ffe066;font-weight:900;font-size:24px;text-shadow:0 2px 4px rgba(0,0,0,0.8);'>" + this.calloutText + "</div>"
      : "";
    const menuBtn = "<button data-bk-menu style='padding:6px 14px;border-radius:999px;border:1px solid rgba(255,255,255,0.28);background:rgba(12,22,38,0.86);color:#fff;font-weight:800;font-size:13px;cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,0.34);'>☰ " + (this.menuOpen ? L("Stäng", "Close") : L("Meny", "Menu")) + "</button>";
    const topStrip = isStory
      ? ""
      : "<div style='display:flex;align-items:center;gap:8px;pointer-events:auto;background:rgba(14,24,38,0.84);padding:5px 10px;border-radius:999px;border:1px solid rgba(255,255,255,0.2);'>" +
        "<button data-bk-prev style='padding:4px 9px;border-radius:999px;border:1px solid rgba(255,255,255,0.22);background:rgba(255,255,255,0.08);color:#fff;font-weight:700;cursor:pointer;'>◀</button>" +
        "<span style='color:#fff;font-weight:800;font-size:13px;padding:0 4px;'>" + (this.stageIndex + 1) + "/" + this.spec.stageCount + " · " + L(this.spec.titleSv, this.spec.titleEn) + "</span>" +
        "<button data-bk-next style='padding:4px 9px;border-radius:999px;border:1px solid rgba(255,255,255,0.22);background:rgba(255,255,255,0.08);color:#fff;font-weight:700;cursor:pointer;'>▶</button>" +
        menuBtn + "</div>";
    let drawerHtml = "";
    if (this.menuOpen || isDebug) {
      const modeBar = modePills.map((m) => "<button data-bk-mode='" + m.id + "' style='padding:5px 11px;border-radius:999px;border:1px solid rgba(255,255,255,0.28);cursor:pointer;font-weight:800;font-size:12px;" + (m.id === this.trilogyMode ? "background:#38bdf8;color:#081222;" : "background:rgba(10,18,32,0.82);color:#dbeafe;") + "'>" + m.label + "</button>").join("");
      const navHtml = "<button data-bk-prev style='padding:4px 10px;border-radius:7px;border:1px solid rgba(255,255,255,0.28);background:rgba(12,22,38,0.82);color:#fff;font-weight:700;cursor:pointer;'>◀</button>" +
        "<span style='color:#fff;font-weight:700;font-size:12px;'>" + (this.stageIndex + 1) + "/" + this.spec.stageCount + " · " + this.destructionPct + "%</span>" +
        "<button data-bk-next style='padding:4px 10px;border-radius:7px;border:1px solid rgba(255,255,255,0.28);background:rgba(12,22,38,0.82);color:#fff;font-weight:700;cursor:pointer;'>▶</button>";
      drawerHtml = "<div style='display:flex;align-items:center;gap:6px;pointer-events:auto;flex-wrap:wrap;justify-content:center;background:rgba(14,24,38,0.92);padding:6px 10px;border-radius:10px;border:1px solid rgba(255,255,255,0.18);'>" +
        modeBar + navHtml +
        "<button data-bk-rebuild style='padding:4px 10px;border-radius:7px;border:1px solid rgba(255,255,255,0.2);background:rgba(255,255,255,0.1);color:#fff;font-weight:700;font-size:12px;cursor:pointer;'>↻ " + L("Börja om", "Restart") + "</button></div>";
    }
    this.hudEl.innerHTML = topStrip + drawerHtml + clearBanner;
    const menuToggle = this.hudEl.querySelector<HTMLButtonElement>("[data-bk-menu]");
    if (menuToggle) menuToggle.onclick = () => { this.menuOpen = !this.menuOpen; this.renderHud(); };
    this.hudEl.querySelectorAll<HTMLButtonElement>("[data-bk-mode]").forEach((btn) => {
      btn.onclick = () => this.setTrilogyMode(btn.dataset.bkMode as TrilogyModeId);
    });
    this.hudEl.querySelectorAll<HTMLButtonElement>("[data-bk-stage]").forEach((btn) => {
      btn.onclick = () => this.requestStage(Number(btn.dataset.bkStage));
    });
    if (this.hudEl.isConnected) this.dockHint();
    // Both the top strip and the open menu have navigation arrows.
    this.hudEl.querySelectorAll<HTMLButtonElement>("[data-bk-prev]").forEach(btn => {
      btn.onclick = () => this.prevStage();
    });
    this.hudEl.querySelectorAll<HTMLButtonElement>("[data-bk-next]").forEach(btn => {
      btn.onclick = () => this.nextStage();
    });
    const reb = this.hudEl.querySelector<HTMLButtonElement>("[data-bk-rebuild]");
    if (reb) reb.onclick = () => this.rebuild();
    if (this.hudEl) this.hudEl.style.visibility = this.gateTime >= 0 ? "hidden" : "";
    if (this.hintNode) this.hintNode.style.display = this.spec.regionId || traveling || this.phase === "stageClear" ? "none" : "";
    this.storyQuestHud.update(
      this.storyQuestProgress,
      this.trilogyMode === "story" ? this.stageIndex : -1,
      this.shotsTaken,
      this.travelDuration > 0 && this.travelTimer < this.travelDuration,
      this.region1BannerTimer > 0,
    );
    this.storyChapterHud.update({
      introducing: this.gateTime >= 0,
      progress: this.storyQuestProgress,
      stageIndex: this.trilogyMode === "story" ? this.stageIndex : -1,
      shotsTaken: this.shotsTaken,
      isTraveling: this.travelDuration > 0 && this.travelTimer < this.travelDuration,
      missStreak: this.missesBySeat[getParty().active],
      kids: false,
      stageClear: this.phase === "stageClear",
    });
  }
}

export { STORY_STAGES, BOMB_LEVELS, RANGE_MODES };

