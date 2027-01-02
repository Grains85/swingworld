import * as THREE from "three";
import { L } from "../../i18n/index";
import type { HorseAssets } from "../../core/assets";
import type { GameAudio } from "../../core/audio";
import type { BallReadyEvent, ShotEvent } from "../../core/events";
import { clamp } from "../../core/events";
import { createBallState, stepBall, type BallState } from "../../physics/golfBall";
import { launchFromShot } from "../../physics/launch";
import { planToRest, type RollToRest } from "../../physics/clickShot";
import { groundUnderPointer, type ClickSpot } from "../shared/clickPoint";
import { AaaFxSystem } from "../shared/aaaVisuals";
import { cosyRender } from "./forest/cosyKit";
import {
  BallTrail,
  createGolfBall,
  createGolfTee,
  createReadyRing,
  disposeObject3D,
} from "../shared/golfBallMesh";
import type { GameMode, ModeContext } from "../types";
import { FOLLOW_PRESETS, FollowTracker } from "../../core/followCamera";
import { makePaddockApple } from "./PaddockWorld";
import { HorseActor } from "./HorseActor";
import {
  buildFarmWorld,
  type FarmWorldHandles,
} from "./runtHagen/farmWorld";
import {
  CHECKPOINTS,
  groundHeightAt,
  headingToward,
  isInWater,
  isOutOfBounds,
  nearestDryTrailPoint,
  remainingStageDistance,
  segmentPassedCheckpoint,
  STAGES,
  START_POS,
  type RouteCheckpoint,
} from "./runtHagen/route";
import { kidsRoundStarted, kidsResult, kidsScreenOf } from "../../ui/kidsResult";
import { kidsClearTarget, kidsTarget } from "../../ui/kidsResult";

type Phase = "ready" | "flight" | "follow" | "feed" | "walk" | "milestone";

export class RuntHagenMode implements GameMode {
  readonly id = "runt-hagen" as const;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(52, 1, 0.1, 750);

  private readonly assets: HorseAssets;
  private readonly audio: GameAudio;
  private readonly ctx: ModeContext;
  private readonly ball = createGolfBall(0.095);
  private readonly tee = createGolfTee(0.08);
  private readonly readyRing = createReadyRing(0xffe46b, 0.34);
  private readonly trail = new BallTrail(0xfff4b8, 110);
  private readonly world: FarmWorldHandles;
  private readonly fx = new AaaFxSystem(140);

  private horse: HorseActor | null = null;
  private straightEntries = 0;

  phase: Phase = "ready";
  shots = 0;
  lapShots = 0;
  lap = 1;
  apples = 0;
  saddled = false;
  totalDistanceM = 0;
  waypointIndex = 0;

  readonly ballPos = new THREE.Vector3(START_POS.x, START_POS.y, START_POS.z);
  private shotStartPos = new THREE.Vector3(START_POS.x, START_POS.y, START_POS.z);
  private prevBallPos = new THREE.Vector3(START_POS.x, START_POS.y, START_POS.z);
  private aimHeading = 0;
  private ballState: BallState | null = null;
  private roll: RollToRest | null = null;
  private followTimer = 0;
  private elapsed = 0;
  private pendingBanner: string | null = null;
  private horseDesiredPos = new THREE.Vector3();
  private camDesiredPos = new THREE.Vector3();
  private camLookTarget = new THREE.Vector3();
  private readonly followTracker = new FollowTracker(FOLLOW_PRESETS.course);
  private readonly shotTeeCamPos = new THREE.Vector3();
  private readonly chaseCamPos = new THREE.Vector3();
  private readonly desiredLook = new THREE.Vector3();

  private readonly treat = makePaddockApple();
  private readonly muzzle = new THREE.Vector3();
  private readonly walkGoal = new THREE.Vector3();
  get dayComplete() { return this.dayRound && this.shots >= 3 && this.phase === "ready"; }

  private readonly dayRound: boolean;

  constructor(assets: HorseAssets, audio: GameAudio, ctx: ModeContext, dayRound = false) {
    this.dayRound = dayRound;
    this.assets = assets;
    this.audio = audio;
    this.ctx = ctx;
    this.world = buildFarmWorld(this.scene);
    this.treat.visible = false;
    this.scene.add(this.treat, this.readyRing, this.tee, this.ball, this.trail.line, this.fx.group);
  }

  start(): void {
    this.restart();
  }

  restart(): void {
    this.treat.visible = false;
    this.shots = 0;
    this.lapShots = 0;
    this.lap = 1;
    this.apples = 0;
    this.saddled = false;
    this.totalDistanceM = 0;
    this.startLap(true);
  }

  private startLap(resetSaddle: boolean): void {
    kidsRoundStarted();
    this.lapShots = 0;
    this.straightEntries = 0;
    this.waypointIndex = 0;
    this.pendingBanner = null;
    this.ballPos.set(START_POS.x, START_POS.y, START_POS.z);
    this.shotStartPos.copy(this.ballPos);
    this.prevBallPos.copy(this.ballPos);
    this.ballState = null;
    this.trail.clear();
    this.world.resetApples();
    this.ctx.showResults(false);
    this.ctx.showStats(null);
    this.ctx.setChoice(null);

    if (resetSaddle) {
      this.saddled = false;
      this.world.prepGateGlow.visible = true;
    }

    // Horse Day keeps one unsaddled Sol until the wash and tack stations.
    // Free play still starts a fresh lap with its own saddle progression.
    if (!this.dayRound || !this.horse) {
      this.horse?.dispose();
      this.horse = new HorseActor(this.assets.sol, "sol");
      this.horse.onHoof = () => this.audio.gallop();
      this.scene.add(this.horse.root);
    }
    this.horse.stopMoving();
    this.horse.play("Idle", 0);
    if (this.saddled) this.attachSaddle();

    this.phase = "ready";
    this.world.beaconGroup.visible = true;
    this.horse.position.copy(this.computeAimAndTargets().horseSide);
    this.snapCameraBehindBall();
    const firstCp = this.activeCheckpoint();
    const stageMeta = STAGES[firstCp.stage];
    const lapPrefix = this.lap > 1 ? `${L("Varv", "Lap")} ${this.lap} · ` : "";
    this.ctx.setHint(this.dayRound ? L("Kast 1/3 · Slå längs stigen", "Throw 1/3 · Hit along the trail") : lapPrefix + stageMeta.introHint);
  }

  private attachSaddle(): void {
    this.horse?.saddleUp();
  }

  private activeCheckpoint(): RouteCheckpoint {
    return CHECKPOINTS[Math.min(this.waypointIndex, CHECKPOINTS.length - 1)];
  }

  private formatHudHint(): string {
    if (this.pendingBanner) {
      const msg = this.pendingBanner;
      this.pendingBanner = null;
      return msg;
    }
    const cp = this.activeCheckpoint();
    const stage = STAGES[cp.stage];
    const dist = Math.max(1, Math.round(remainingStageDistance(this.ballPos.x, this.ballPos.z, this.waypointIndex)));
    const lapTag = this.lap > 1 ? `${L("Varv", "Lap")} ${this.lap} · ` : "";
    return `${lapTag}${L("Etapp", "Stage")} ${stage.id}/5: ${stage.shortName} · ${dist} ${L("m kvar", "m left")} · ${L("Slag", "Shot")} ${this.shots} · ${L("Äpplen", "Apples")}: ${this.apples}`;
  }

  private computeAimAndTargets(): { cp: RouteCheckpoint; horseSide: THREE.Vector3; camPos: THREE.Vector3; lookAt: THREE.Vector3 } {
    const cp = this.activeCheckpoint();
    this.aimHeading = headingToward(this.ballPos.x, this.ballPos.z, cp.x, cp.z);

    const groundY = groundHeightAt(this.ballPos.x, this.ballPos.z);
    const backX = -Math.sin(this.aimHeading) * 6.0;
    const backZ = Math.cos(this.aimHeading) * 6.0;
    const camPos = new THREE.Vector3(this.ballPos.x + backX, groundY + 2.35, this.ballPos.z + backZ);
    const lookAt = new THREE.Vector3(cp.x, groundHeightAt(cp.x, cp.z) + 1.1, cp.z);

    // Place horse comfortably to the left-rear of the ball relative to aim direction
    // Left of the ball and a little ahead of it, so the whole horse stays visible above the bottom HUD.
    const leftX = -Math.cos(this.aimHeading) * 3.2;
    const leftZ = -Math.sin(this.aimHeading) * 3.2;
    const horseSide = new THREE.Vector3(
      this.ballPos.x + leftX + Math.sin(this.aimHeading) * 4.6,
      0,
      this.ballPos.z + leftZ - Math.cos(this.aimHeading) * 4.6,
    );

    horseSide.y = groundHeightAt(horseSide.x, horseSide.z);
    return { cp, horseSide, camPos, lookAt };
  }

  private snapCameraBehindBall(): void {
    const { cp, camPos, lookAt } = this.computeAimAndTargets();
    const groundY = groundHeightAt(this.ballPos.x, this.ballPos.z);
    this.ballPos.y = groundY + 0.095;
    this.ball.position.copy(this.ballPos);
    this.tee.position.set(this.ballPos.x, groundY, this.ballPos.z);
    this.readyRing.position.set(this.ballPos.x, groundY + 0.03, this.ballPos.z);
    this.tee.visible = this.lapShots === 0;
    this.readyRing.visible = true;

    this.world.moveBeaconTo(cp.x, groundHeightAt(cp.x, cp.z), cp.z);
    this.camera.position.copy(camPos);
    this.camLookTarget.copy(lookAt);
    this.camera.lookAt(lookAt);
    this.horse?.setLookTarget(lookAt);
    this.horse?.faceToward(lookAt, 1, 20);
  }

  gates(): { ready: boolean; shot: boolean } {
    const open = this.phase === "ready";
    return { ready: open, shot: open };
  }

  onBallReady(_event: BallReadyEvent): void {
    if (this.phase !== "ready") return;
    this.audio.nicker();
  }

  onImpact(): void {
    if (this.phase === "ready") this.audio.hit();
  }

  /** Shift + click: the ball is played to the spot under the mouse. */
  clickTarget(event: PointerEvent): ClickSpot | null {
    if (this.phase !== "ready") return null;
    const ground = (x: number, z: number): number => groundHeightAt(x, z);
    const spot = groundUnderPointer(event, this.camera, this.ballPos, { ground, scene: this.scene });
    // a click beyond the farm's edge means the last of the farm that way
    for (let i = 0; i < 60 && isOutOfBounds(spot.x, spot.z); i++) {
      spot.x += (this.ballPos.x - spot.x) * 0.06;
      spot.z += (this.ballPos.z - spot.z) * 0.06;
    }
    spot.y = ground(spot.x, spot.z);
    return spot;
  }

  onShot(event: ShotEvent): void {
    if (this.phase !== "ready") return;
    const launch = launchFromShot(event);
    this.shotStartPos.copy(this.ballPos);
    this.prevBallPos.copy(this.ballPos);
    this.shots += 1;
    this.lapShots += 1;
    this.tee.visible = false;
    this.readyRing.visible = false;
    this.trail.clear();

    const worldDir = this.aimHeading + clamp(launch.direction * 0.68, -0.72, 0.72);
    const scaledSpeed = clamp(launch.ballSpeedMs * 0.44, 4.0, 29);
    const groundY = groundHeightAt(this.ballPos.x, this.ballPos.z);
    const click = event.landAt
      ? planToRest({ x: this.ballPos.x, y: groundY + 0.095, z: this.ballPos.z }, event.landAt, { groundAt: (x, z) => groundHeightAt(x, z) + 0.095 })
      : null;
    this.roll = click?.roll ?? null;
    this.ballState = click?.ball ?? createBallState(
      { x: this.ballPos.x, y: groundY + 0.095, z: this.ballPos.z },
      scaledSpeed,
      clamp(launch.launchAngle, 0.03, 0.48),
      worldDir,
      launch.backspinRpm,
      launch.sidespinRpm,
    );
    this.followTracker.reset();
    this.shotTeeCamPos.copy(this.camera.position);
    this.phase = "flight";
    this.fx.burstTurfDivots(this.ballPos, 14);
    this.audio.whoosh();
    this.horse?.setLookTarget(null);
    this.horse?.play("Gallop");
    this.ctx.setHint(event.speed < 0.25 ? L("Fint rull längs stigen!", "Nice roll along the trail!") : L("Bollen flyger framåt runt gården!", "The ball flies ahead around the farm!"));
  }

  private applyForgivingAssist(dt: number): void {
    if (!this.ballState) return;
    const cp = this.activeCheckpoint();
    const toX = cp.x - this.ballState.pos.x;
    const toZ = cp.z - this.ballState.pos.z;
    const dist = Math.hypot(toX, toZ);
    if (dist < 1.5 || dist > 38) return;

    const speedH = Math.hypot(this.ballState.vel.x, this.ballState.vel.z);
    if (speedH < 0.4) return;

    // Gentle curve assist toward gates/bridge when shot is reasonably aimed
    const vx = this.ballState.vel.x / speedH;
    const vz = this.ballState.vel.z / speedH;
    const tx = toX / dist;
    const tz = toZ / dist;
    const alignment = vx * tx + vz * tz;

    if (alignment > 0.62) {
      const pull = (cp.isBridge || cp.isGate ? 2.4 : 1.5) * dt;
      this.ballState.vel.x += (tx * speedH - this.ballState.vel.x) * Math.min(0.25, pull);
      this.ballState.vel.z += (tz * speedH - this.ballState.vel.z) * Math.min(0.25, pull);
    }

    // Playful gentle forward roll assist if ball is slowing down right in front of a checkpoint
    if (!this.ballState.airborne && dist < cp.captureRadius + 3.5 && speedH < 1.8 && alignment > 0.5) {
      this.ballState.vel.x += tx * 2.2 * dt;
      this.ballState.vel.z += tz * 2.2 * dt;
    }
  }

  private advanceCheckpoints(fromX: number, fromZ: number, toX: number, toZ: number): boolean {
    let completedLap = false;
    while (this.waypointIndex < CHECKPOINTS.length) {
      const cp = CHECKPOINTS[this.waypointIndex];
      const passed = segmentPassedCheckpoint(fromX, fromZ, toX, toZ, cp);
      if (!passed) break;

      const prev = CHECKPOINTS[this.waypointIndex-1] ?? START_POS;
      const line = Math.atan2(cp.x-prev.x, cp.z-prev.z);
      const approach = Math.atan2(toX-fromX,toZ-fromZ);
      if (Math.cos(line-approach) > Math.cos(.20)) {
        this.straightEntries++;
        this.pendingBanner = L("Rak linje genom porten", "Straight through the gate");
      }
      const prevStage = cp.stage;
      this.waypointIndex += 1;

      if (cp.index === 0 && !this.saddled) {
        if (!this.dayRound) {
          this.saddled = true;
          this.attachSaddle();
        }
        this.world.prepGateGlow.visible = false;
        this.audio.nicker();
        this.audio.gate();
        this.world.particles.burst(
          new THREE.Vector3(cp.x, 1.5, cp.z),
          26,
          [0xffd24a, 0xfff3a1, 0x56d8ff, 0xff7eb3],
          3.5,
          8.5,
          5.0,
        );
        this.fx.spawnShockwave(new THREE.Vector3(cp.x, 0.25, cp.z), 0xffd24a, 5.5);
        this.fx.burstSparks(new THREE.Vector3(cp.x, 1.6, cp.z), 0xffe46b, 22);
        if (!this.dayRound) this.pendingBanner = L("Ponnyn är sadlad och redo! Ut mot Rodeon!", "The pony is saddled and ready! Off to the Rodeo!");
      } else if (cp.isFinish) {
        completedLap = true;
        break;
      } else {
        this.audio.gate();
        this.world.particles.burst(
          new THREE.Vector3(cp.x, 1.2, cp.z),
          18,
          [0xffe46b, 0x8ac926, 0x3ea8eb],
          2.8,
          6.8,
          4.2,
        );
        this.fx.spawnShockwave(new THREE.Vector3(cp.x, 0.2, cp.z), 0xffe46b, 4.2);
        this.fx.burstSparks(new THREE.Vector3(cp.x, 1.2, cp.z), 0xffe46b, 16);
        const nextCp = CHECKPOINTS[Math.min(this.waypointIndex, CHECKPOINTS.length - 1)];
        if (nextCp.stage !== prevStage) {
          this.pendingBanner = STAGES[nextCp.stage].introHint;
        }
      }
    }
    return completedLap;
  }

  private handleLapComplete(): void {
    this.audio.cheer();
    this.audio.goal();
    const finishCp = CHECKPOINTS[CHECKPOINTS.length - 1];
    this.world.particles.burst(
      new THREE.Vector3(finishCp.x, 2.2, finishCp.z),
      44,
      [0xff595e, 0xffca3a, 0x8ac926, 0x1982c4, 0xff7eb3],
      4.5,
      11.5,
      7.5,
    );
    this.fx.spawnShockwave(new THREE.Vector3(finishCp.x, 0.25, finishCp.z), 0xffca3a, 7.5);
    this.fx.burstConfetti(new THREE.Vector3(finishCp.x, 2.6, finishCp.z), 48);
    this.phase = "milestone";
    const summary = `${L("Varv", "Lap")} ${this.lap} ${L("klart på", "finished in")} ${this.lapShots} ${L("slag", "shots")} · ${this.apples} ${L("äpplen", "apples")}!`;
    this.ctx.showResults(true, summary);
    this.ctx.setHint(`${L("Fantastisk runda!", "Fantastic round!")} ${summary}`);
    this.nextLapIn = 2.5;
  }

  private nextLapIn = 0;

  update(dt: number): void {
    if (this.phase === "milestone" && (this.nextLapIn -= dt) <= 0) {
      this.lap++;
      this.startLap(false);
    }
    const safeDt = Math.min(dt, 0.05);
    this.elapsed += safeDt;
    this.world.update(safeDt, this.elapsed);
    this.fx.update(safeDt);
    this.horse?.update(safeDt);

    if (this.phase === "feed" || this.phase === "walk") {
      this.updateReward(safeDt);
      return;
    }
    if (this.phase === "flight" && this.ballState) {
      this.prevBallPos.copy(this.ballPos);
      if (!this.roll) this.applyForgivingAssist(safeDt);

      const groundY = groundHeightAt(this.ballState.pos.x, this.ballState.pos.z);
      const step = stepBall(this.ballState, safeDt, groundY + 0.095);
      this.roll?.follow(this.ballState, step, safeDt);
      this.ballPos.set(this.ballState.pos.x, this.ballState.pos.y, this.ballState.pos.z);
      this.ball.position.copy(this.ballPos);
      this.trail.push(this.ballPos.x, this.ballPos.y, this.ballPos.z);

      // flight camera: hold calmly at tee watching launch, then smoothly glide into chase
      const distFromTee = Math.hypot(
        this.ballPos.x - this.shotStartPos.x,
        this.ballPos.z - this.shotStartPos.z,
      );
      const followBlend = this.followTracker.step(safeDt, distFromTee);
      const backX = -Math.sin(this.aimHeading) * 6.4;
      const backZ = Math.cos(this.aimHeading) * 6.4;
      this.chaseCamPos.set(
        this.ballPos.x + backX,
        Math.max(groundY + 2.3, this.ballPos.y + 1.9),
        this.ballPos.z + backZ,
      );
      this.camDesiredPos.lerpVectors(this.shotTeeCamPos, this.chaseCamPos, followBlend);
      this.camDesiredPos.y += Math.sin(followBlend * Math.PI) * 1.1;
      this.camera.position.lerp(this.camDesiredPos, 1 - Math.exp(-5.0 * safeDt));
      this.desiredLook.set(this.ballPos.x, Math.max(groundY + 0.5, this.ballPos.y), this.ballPos.z);
      this.camLookTarget.lerp(this.desiredLook, 1 - Math.exp(-7.5 * safeDt));
      this.camera.lookAt(this.camLookTarget);

      // Pony starts galloping along behind the ball
      if (this.horse) {
        const leftX = -Math.cos(this.aimHeading) * 2.5;
        const leftZ = -Math.sin(this.aimHeading) * 2.5;
        this.horseDesiredPos.set(this.ballPos.x + leftX, groundY, this.ballPos.z + leftZ);
        this.horse.moveToward(this.horseDesiredPos, 9.5, safeDt);
        this.horse.position.y = groundHeightAt(this.horse.position.x, this.horse.position.z);
      }

      if (step.stopped) {
        this.ballState = null;
        this.fx.burstTurfDivots(this.ballPos, 10);

        // Forgiving water / out-of-bounds rescue: gently nudge back to nearest dry trail spot
        if (isInWater(this.ballPos.x, this.ballPos.z) || isOutOfBounds(this.ballPos.x, this.ballPos.z)) {
          this.world.particles.burst(
            this.ballPos.clone(),
            16,
            [0x3ea8eb, 0x99dcff, 0xffffff],
            2.5,
            6.5,
            4.5,
          );
          const dry = nearestDryTrailPoint(this.ballPos.x, this.ballPos.z);
          this.ballPos.copy(dry);
          this.ball.position.copy(this.ballPos);
          this.pendingBanner = L("Plums! Ponnyn hjälper bollen upp på stigen!", "Splash! The pony helps the ball back onto the trail!");
        }

        const shotDist = Math.hypot(
          this.ballPos.x - this.shotStartPos.x,
          this.ballPos.z - this.shotStartPos.z,
        );
        this.totalDistanceM += shotDist;

        // Shake golden apples from nearby orchard trees!
        const dropped = this.world.shakeNearbyApples(this.ballPos.x, this.ballPos.z);
        if (dropped.length > 0 && !this.pendingBanner) {
          this.pendingBanner = L("Guldäpple föll ner! Ponnyn springer dit och smaskar!", "A golden apple fell! The pony trots over to snack!");
        }

        const kphBefore = this.waypointIndex;
        const lapFinished = this.advanceCheckpoints(
          this.shotStartPos.x,
          this.shotStartPos.z,
          this.ballPos.x,
          this.ballPos.z,
        );
        kidsResult(this.waypointIndex > kphBefore || lapFinished ? "hit" : "miss", kidsScreenOf(this.horse ? this.horse.position : null, this.camera));

        const cp = this.activeCheckpoint();
        const stage = STAGES[cp.stage];
        this.ctx.showStats({
          shotLabel: `${L("Slag", "Shot")} ${this.shots}`,
          measured: false,
          distanceM: Math.round(shotDist * 10) / 10,
          ballSpeedMs: Math.max(4, shotDist * 0.9),
          launchAngleDeg: 14,
          scoreLabel: this.dayRound ? "Sol" : `${L("Etapp", "Stage")} ${stage.id}/5`,
          scoreValue: `${this.apples} ${L("äpplen", "apples")} · ${this.straightEntries} ${L("raka passager", "straight entries")}`,
        });

        if (lapFinished && !this.dayRound) {
          this.handleLapComplete();
          return;
        }

        this.phase = "follow";
        this.followTimer = 0;
        if (this.dayRound) {
          this.trail.clear();
          this.world.beaconGroup.visible = false;
          this.world.prepGateGlow.visible = false;
          this.ctx.setHint(L("Sol följer bollen", "Sol follows the ball"));
        } else this.world.moveBeaconTo(cp.x, groundHeightAt(cp.x, cp.z), cp.z);
      }
    } else if (this.phase === "follow") {
      this.followTimer += safeDt;
      const { horseSide, camPos, lookAt } = this.computeAimAndTargets();
      let horseArrived = true;
      if (this.horse) {
        const rem = this.horse.moveToward(horseSide, 11.0, safeDt);
        this.horse.position.y = groundHeightAt(this.horse.position.x, this.horse.position.z);
        horseArrived = rem < 0.35;
      }

      if (this.dayRound && this.shots >= 3 && this.horse) {
        // Follow the actual pony into the wash transition. No teleport to
        // another tee when a long drive leaves Sol behind the ball.
        const sol = this.horse.position;
        const sin = Math.sin(this.aimHeading), cos = Math.cos(this.aimHeading);
        camPos.set(sol.x - 5*sin + 4*cos, sol.y + 2.2, sol.z + 5*cos + 4*sin);
        lookAt.copy(sol);
        lookAt.y += 1.05;
      }
      if (this.dayRound) this.camLookTarget.lerp(lookAt, 1 - Math.exp(-6 * safeDt));
      else this.camLookTarget.copy(lookAt);
      this.camera.position.lerp(camPos, 1 - Math.exp(-6.5 * safeDt));
      this.camera.lookAt(this.camLookTarget);

      // Munch any dropped golden apples near the ball/horse!
      for (const apple of this.world.droppedApples) {
        if (apple.eaten) continue;
        const d = Math.hypot(apple.pos.x - this.ballPos.x, apple.pos.z - this.ballPos.z);
        if (d < 6.5 && this.followTimer > 0.25) {
          apple.eaten = true;
          apple.mesh.visible = false;
          this.apples += 1;
          this.audio.eat();
          this.horse?.play("Eating");
          this.world.particles.burst(apple.pos.clone(), 12, [0xffcf33, 0xfff3a1, 0xffffff], 2, 5, 3.5);
          this.fx.burstSparks(apple.pos.clone(), 0xffd54a, 18);
        }
      }

      if ((horseArrived && this.followTimer >= 0.4) || this.followTimer >= 1.35) {
        this.horse?.stopMoving();
        if (this.shots % 3 === 0 && this.horse) {
          this.phase = "feed";
          this.followTimer = 0;
          this.treat.visible = true;
          this.horse.play("Eating");
          this.ctx.showStats(null);
          this.ctx.setHint(L("Ett äpple till Sol", "An apple for Sol"));
          this.updateReward(0);
        } else {
          this.resumePlay();
        }
      }
    }
  }

  private resumePlay(): void {
    this.phase = "ready";
    if (this.horse) {
      this.horse.position.copy(this.computeAimAndTargets().horseSide);
      this.horse.play("Idle");
    }
    this.world.beaconGroup.visible = true;
    this.snapCameraBehindBall();
    this.ctx.setHint(this.dayRound
      ? L(`Kast ${this.shots + 1}/3 · Slå längs stigen`, `Throw ${this.shots + 1}/3 · Hit along the trail`)
      : this.formatHudHint());
  }

  private updateReward(dt: number): void {
    const horse = this.horse!;
    const sol = horse.position;
    const sin = Math.sin(this.aimHeading), cos = Math.cos(this.aimHeading);
    this.followTimer += dt;
    if (this.phase === "feed") {
      horse.mouthWorld(this.muzzle);
      const approach = clamp(1 - this.followTimer / 1.05, 0, 1);
      this.treat.position.copy(this.muzzle).lerp(this.camera.position, .36 * approach);
      this.treat.position.y -= .35 * approach;
      this.treat.scale.setScalar(1.45 * clamp((1.35 - this.followTimer) / .3, 0, 1));
      if (this.followTimer >= 1.05 && this.treat.visible) {
        this.audio.eat();
        this.apples++;
        this.fx.burstSparks(this.muzzle.clone(), 0xffcb43, 8);
        this.treat.visible = false;
      }
      if (this.followTimer >= 1.85) {
        if (!this.dayRound) return this.resumePlay();
        this.phase = "walk";
        this.followTimer = 0;
        this.walkGoal.set(sol.x + 5*sin, sol.y, sol.z - 5*cos);
        this.ctx.setHint(L("Till spolspiltan", "To the wash stall"));
      }
    } else {
      horse.moveToward(this.walkGoal, 1.65, dt);
      sol.y = groundHeightAt(sol.x, sol.z);
      if (this.followTimer >= 2.4) {
        horse.stopMoving();
        horse.play("Idle");
        this.phase = "ready";
      }
    }
    const feeding = this.phase === "feed";
    this.camDesiredPos.set(sol.x + 3.2*cos + sin, sol.y + 1.6, sol.z + 3.2*sin - cos);
    if (!feeding) this.camDesiredPos.set(sol.x + 4*cos - 3*sin, sol.y + 2, sol.z + 4*sin + 3*cos);
    this.camera.position.lerp(this.camDesiredPos, 1 - Math.exp(-4 * dt));
    this.horseDesiredPos.copy(sol);
    this.horseDesiredPos.y += 1;
    if (feeding) this.horseDesiredPos.lerp(this.muzzle, .65);
    this.camLookTarget.lerp(this.horseDesiredPos, 1 - Math.exp(-5 * dt));
    this.camera.lookAt(this.camLookTarget);
  }

  render(renderer: THREE.WebGLRenderer): void {
    cosyRender(renderer, this.scene);
    if (this.phase === "feed" || this.phase === "walk" || (this.dayRound && this.phase !== "ready")) kidsClearTarget();
    else { const cp = this.activeCheckpoint(); kidsTarget(new THREE.Vector3(cp.x, groundHeightAt(cp.x, cp.z) + 1.4, cp.z), this.camera, undefined, renderer.domElement); }
    renderer.render(this.scene, this.camera);
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(height, 1);
    this.camera.updateProjectionMatrix();
  }

  dispose(): void {
    if (this.horse) {
      this.horse.dispose();
      this.horse = null;
    }
    this.world.dispose();
    this.trail.dispose();
    disposeObject3D(this.scene);
  }
}

