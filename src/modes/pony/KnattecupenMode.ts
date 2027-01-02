import { fenceRide } from "./fenceRide";
import * as THREE from "three";
import { L } from "../../i18n/index";
import { AaaFxSystem } from "../shared/aaaVisuals";
import { buildCosyRibbon, buildCosyWornPatch, buildCosyMeadowDressing, buildCosyLandscape, applyCosyAtmosphere, buildCosyFraming, buildCosyGround, buildCosyStand, buildCosyWoodland, cosyRender, rectOutside, scatterCosyDetails, COSY, cosyStd } from "./forest/cosyKit";
import { buildFlowerBox, buildFlowerPlanterBox, buildPennantGarland, buildWildflowerMeadow, createArenaSandMaterial } from "./ponyScenery";
import type { HorseAssets } from "../../core/assets";
import type { GameAudio } from "../../core/audio";
import type { BallReadyEvent, ShotEvent } from "../../core/events";
import { clamp, damp } from "../../core/events";
import { createBallState, stepBall, type BallState } from "../../physics/golfBall";
import { launchFromShot } from "../../physics/launch";
import { planToRest, type RollToRest } from "../../physics/clickShot";
import { groundUnderPointer, type ClickSpot } from "../shared/clickPoint";
import { BallTrail, createGolfBall, createGolfTee, createReadyRing, disposeObject3D } from "../shared/golfBallMesh";
import type { GameMode, ModeContext } from "../types";
import { HorseActor } from "./HorseActor";
import { kidsResult, kidsScreenOf } from "../../ui/kidsResult";
import { kidsTarget } from "../../ui/kidsResult";

type Phase = "ready" | "jump" | "land" | "victory";

/** Fences in the first round; every round after it has one more, up to as many as stand on the sand. */
const FIRST_ROUND_FENCES = 5;
const MOST_FENCES = 6;
/** Seconds the lap of honour is ridden before the next round begins. */
const VICTORY_S = 4;

type Obstacle = {
  group: THREE.Group;
  flagMat: THREE.MeshStandardMaterial;
  z: number;
  x: number;
  height: number;
  cleared: boolean;
};

export class KnattecupenMode implements GameMode {
  readonly id = "knattecupen" as const;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(52, 1, 0.1, 650);
  private readonly fx = new AaaFxSystem(90);

  private readonly assets: HorseAssets;
  private readonly audio: GameAudio;
  private readonly ctx: ModeContext;
  private readonly ball = createGolfBall(0.095);
  private readonly tee = createGolfTee(0.11);
  private readonly readyRing = createReadyRing(0xffe46b, 0.3);
  private readonly trail = new BallTrail(0xfff0a8, 70);
  private horse: HorseActor | null = null;
  private obstacles: Obstacle[] = [];
  private confetti: THREE.Points | null = null;
  private confettiVel: Float32Array = new Float32Array(0);

  phase: Phase = "ready";
  /** The round being ridden, from 1. */
  round = 1;
  totalObstacles = FIRST_ROUND_FENCES;
  clearedCount = 0;
  currentIndex = 0;
  score = 0;

  private ballState: BallState | null = null;
  private roll: RollToRest | null = null;
  private lastPace = 0;
  private rhythm = 0;
  private jumpPower = 0;
  private jumpLine = 0;
  private jumpTimer = 0;
  private jumpDuration = 1.4;
  private jumpStart = new THREE.Vector3();
  private jumpEnd = new THREE.Vector3();
  private jumpHeight = 1.3;
  private jumpQuality: "small" | "good" | "great" = "good";
  private victoryAngle = 0;
  private victoryTimer = 0;
  private readonly camPos = new THREE.Vector3(0, 2.3, 12.2);
  private readonly camLook = new THREE.Vector3(0, 1.0, 0);

  constructor(assets: HorseAssets, audio: GameAudio, ctx: ModeContext) {
    this.assets = assets;
    this.audio = audio;
    this.ctx = ctx;
    this.buildArena();
    // Shared cosy horse look from Horse Forest Walk: woodland frame, bushes, flower clumps and animals.
    {
      const wood = buildCosyWoodland({
        seed: 163,
        minX: -150,
        maxX: 150,
        minZ: -220,
        maxZ: 60,
        spacing: 6.4,
        keepOut: (x, z) => (x > -19 && x < 19 && z > -100 && z < 24),
        animals: [{ kind: "rabbit", x: -21, z: -6, faceYaw: 1.2 }, { kind: "deer", x: 26, z: -40, faceYaw: -1.8 }],
      });
      this.scene.add(wood.group);
      this.scene.add(
        scatterCosyDetails({
          seed: 213,
          count: 120,
          area: { minX: -60, maxX: 60, minZ: -130, maxZ: 30 },
          keepOut: (x, z) => (x > -19 && x < 19 && z > -100 && z < 24),
        }),
      );
      applyCosyAtmosphere(this.scene, { fogNear: 120, fogFar: 420 });
    this.scene.add(buildCosyFraming({ seed: 301, camX: 0, camZ: 12.2, side: 10.5, fenceReturns: true, hay: true }));
    // Structural cosy landscape shared with Hopptavling: side banks, wooded hillside, foreground trees and canopy.
    this.scene.add(buildCosyLandscape({ seed: 511, camZ: 11.3, sideX: 25, farHeight: 9.5 }).group);
    // Sandy path winding around the outside of the jumps, from the left foreground to the right.
    this.scene.add(buildCosyRibbon({
      halfWidth: 0.95,
      feather: 0.55,
      points: [{ x: -7.4, z: 13 }, { x: -8.2, z: 7 }, { x: -7.6, z: 1 }, { x: -9.2, z: -6 }, { x: -12.5, z: -14 }, { x: -13.5, z: -24 }, { x: -11, z: -34 }, { x: -4, z: -41 }, { x: 5, z: -41 }, { x: 11.5, z: -34 }, { x: 13.5, z: -24 }, { x: 12.5, z: -14 }, { x: 9.2, z: -6 }, { x: 7.8, z: 1 }, { x: 8.4, z: 7 }, { x: 7.2, z: 13 }],
    }));
    for (const [px, pz, rx, rz] of [[-5.6, 5.5, 1.5, 1.0], [5.8, 4.5, 1.6, 1.1], [-6.2, -1, 1.4, 1.0], [6.0, -3, 1.5, 1.0]] as const) {
      this.scene.add(buildCosyWornPatch(px, pz, rx, rz));
    }
    this.scene.add(buildCosyMeadowDressing({
      seed: 612,
      bushes: [[-10.4, 2.2, 1.5], [10.6, 1.6, 1.5], [-10.8, -4.5, 1.4], [10.8, -5.5, 1.4]],
      hay: [[-5.8, 6.4], [5.6, 7.2]],
      troughs: [[6.4, -8.5, 0.3]],
      clover: [[-5.2, 9.2], [5.0, 9.6], [-6.4, 0.2], [6.8, -1.5]],
      flowerAreas: [
        { minX: -7.2, maxX: -4.6, minZ: -6, maxZ: 10, count: 7 },
        { minX: 4.6, maxX: 7.2, minZ: -6, maxZ: 10, count: 7 },
      ],
    }));
    }
  }

  private buildArena(): void {
    this.scene.background = new THREE.Color(0x88c9f8);

    this.scene.add(new THREE.HemisphereLight(0xf6fbff, 0x4b873b, 1.15));
    const sun = new THREE.DirectionalLight(0xfff2d6, 1.5);
    sun.position.set(18, 28, 14);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0005;
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 90;
    const d = 32;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    this.scene.add(sun);
    this.scene.add(this.fx.group);

    const ground = buildCosyGround({ size: 420, centerZ: -30, y: -0.004, segments: 170, hills: { flat: rectOutside(-60, 60, -170, 40), amplitude: 4.6 }, patches: [{ kind: "circle", x: 0, z: -24, r: 27, feather: 2.2, color: 0xefc27e }, { kind: "circle", x: 0, z: -24, r: 21, feather: 1.6, color: 0x7ed957 },
      { kind: "path", halfWidth: 1.1, feather: 0.7, points: [{ x: -6, z: 22 }, { x: -9.5, z: 15 }, { x: -8, z: 9 }, { x: -10.5, z: 3 }, { x: -12, z: -4 }] },
      { kind: "path", halfWidth: 0.75, feather: 0.6, points: [{ x: 8, z: 22 }, { x: 10, z: 15 }, { x: 8.5, z: 8 }, { x: 11, z: 2 }, { x: 12.5, z: -5 }] },
      { kind: "circle", x: -13, z: 13, r: 2.0, feather: 1.0 },
      { kind: "circle", x: 14, z: 12, r: 1.8, feather: 0.9 },
      { kind: "circle", x: -4, z: 14, r: 1.3, feather: 0.7 }] });
    ground.position.set(0, 0, -35);
    ground.receiveShadow = true;
    this.scene.add(ground);

    const lane = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 110),
      createArenaSandMaterial(2.5, 20, 0xfaf2e2),
    );
    lane.rotation.x = -Math.PI / 2;
    lane.position.set(0, 0.01, -36);
    lane.receiveShadow = true;
    lane.visible = false; // sand is painted softly into the cosy ground instead
    this.scene.add(lane);

    const railMat = cosyStd(COSY.fenceRail, 0.82);
    for (const side of [-1, 1]) {
      for (let z = 12; z >= -90; z -= 6) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.15, 0.16), railMat);
        post.position.set(side * 10.5, 0.58, z);
        post.castShadow = true;
        this.scene.add(post);
      }
      const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, 102), railMat);
      topRail.position.set(side * 10.5, 1.0, -39);
      this.scene.add(topRail);
      const midRail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 102), railMat);
      midRail.position.set(side * 10.5, 0.55, -39);
      this.scene.add(midRail);
    }

    // Cartoon blob trees replaced by the realistic golf forest in swedishCountryside
    this.scene.add(
      buildWildflowerMeadow({
        count: 140,
        minX: -28,
        maxX: 28,
        minZ: -75,
        maxZ: 12,
        excludeRect: { minX: -10.5, maxX: 10.5, minZ: -80, maxZ: 14 },
        seed: 71,
        dropAboveZ: -1,
      }),
    );

    // Festive equestrian bunting garlands + colorful flower boxes + cheering spectator stands
    for (let z = 4; z >= -50; z -= 14) {
      this.scene.add(buildPennantGarland(-9.8, z, -9.8, z - 14, 2.45, 0.4));
      this.scene.add(buildPennantGarland(9.8, z, 9.8, z - 14, 2.45, 0.4));
    }
    for (let z = 2; z >= -54; z -= 9) {
      for (const side of [-1, 1]) {
        const box = buildFlowerPlanterBox(Math.abs(z) + (side > 0 ? 3 : 1));
        box.position.set(side * 8.6, 0, z);
        box.rotation.y = Math.PI / 2;
        this.scene.add(box);
      }
    }
    const leftStand = buildCosyStandFromOpts({ length: 12, seed: 11, facing: 1 });
    leftStand.position.set(-14.6, 0, -14);
    const rightStand = buildCosyStandFromOpts({ length: 12, seed: 23, facing: -1 });
    rightStand.position.set(14.6, 0, -14);
    this.scene.add(leftStand, rightStand);
    this.scene.add(this.readyRing, this.tee, this.ball, this.trail.line);
  }

  private buildObstacles(count: number): void {
    for (const obs of this.obstacles) {
      this.scene.remove(obs.group);
      disposeObject3D(obs.group);
    }
    this.obstacles = [];

    const postMat = new THREE.MeshStandardMaterial({ color: 0xff7ac3, roughness: 0.5 }); // low colourful kids posts
    const redMat = new THREE.MeshStandardMaterial({ color: 0xe03d34, roughness: 0.45 });
    const blueMat = new THREE.MeshStandardMaterial({ color: 0x2f79d8, roughness: 0.45 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xf4c542, roughness: 0.4 });

    for (let i = 0; i < count; i++) {
      const group = new THREE.Group();
      const z = -2 - i * 14;
      // (every round winds its own way)
      const x = Math.sin((i + (this.round - 1) * 2) * 1.15) * 1.8;
      const height = 0.85 + Math.min(0.45, i * 0.08 + (this.round - 1) * 0.04);
      group.position.set(x, 0, z);

      for (const s of [-1, 1]) {
        const std = new THREE.Mesh(new THREE.BoxGeometry(0.22, height + 0.55, 0.22), postMat);
        std.position.set(s * 2.4, (height + 0.55) / 2, 0);
        std.castShadow = true;
        group.add(std);
        const fb = buildFlowerBox(0.95, i * 3 + (s > 0 ? 1 : 0));
        fb.position.set(s * 2.55, 0, 0.28);
        group.add(fb);
      }

      const barColor = i % 3 === 0 ? redMat : i % 3 === 1 ? blueMat : goldMat;
      for (let b = 0; b < 2; b++) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 4.7, 10), b === 0 ? barColor : postMat);
        pole.rotation.z = Math.PI / 2;
        pole.position.y = height - b * 0.34;
        pole.castShadow = true;
        group.add(pole);
      }

      const flagPole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.1, 6), postMat);
      flagPole.position.set(2.4, height + 0.9, 0);
      const flagMat = new THREE.MeshStandardMaterial({ color: 0xe6493a, roughness: 0.5, side: THREE.DoubleSide });
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.68, 0.42), flagMat);
      flag.position.set(2.74, height + 1.2, 0);
      group.add(flagPole, flag);

      this.scene.add(group);
      this.obstacles.push({ group, flagMat, z, x, height, cleared: false });
    }
  }

  private spawnHorse(): void {
    if (this.horse) this.scene.remove(this.horse.root);
    this.horse = new HorseActor(this.assets.sol, "sol");
    this.horse.position.set(-1.8, 0, 5.5);
    this.horse.play("Idle");
    this.scene.add(this.horse.root);
  }

  private spawnConfetti(center: THREE.Vector3): void {
    if (this.confetti) {
      this.scene.remove(this.confetti);
      this.confetti.geometry.dispose();
      (this.confetti.material as THREE.Material).dispose();
    }
    const count = 120;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    this.confettiVel = new Float32Array(count * 3);
    const palette = [0xffd23f, 0xff5964, 0x3bceac, 0x4ea8de, 0xffffff];
    const c = new THREE.Color();
    for (let i = 0; i < count; i++) {
      pos[i * 3] = center.x + (Math.random() - 0.5) * 6;
      pos[i * 3 + 1] = 2 + Math.random() * 4;
      pos[i * 3 + 2] = center.z + (Math.random() - 0.5) * 6;
      this.confettiVel[i * 3] = (Math.random() - 0.5) * 3;
      this.confettiVel[i * 3 + 1] = 2 + Math.random() * 3.5;
      this.confettiVel[i * 3 + 2] = (Math.random() - 0.5) * 3;
      c.setHex(palette[i % palette.length]);
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;
    }
    const geom = new THREE.BufferGeometry();
    geom.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geom.setAttribute("color", new THREE.BufferAttribute(col, 3));
    this.confetti = new THREE.Points(geom, new THREE.PointsMaterial({ size: 0.28, vertexColors: true }));
    this.scene.add(this.confetti);
  }

  start(): void {
    this.restart();
  }

  restart(): void {
    this.score = 0;
    this.spawnHorse();
    this.beginRound(1);
  }

  /** A round begins at once, with nothing to choose: after the lap of honour the next one, a fence longer. */
  private beginRound(round: number): void {
    this.round = round;
    this.totalObstacles = Math.min(MOST_FENCES, FIRST_ROUND_FENCES + round - 1);
    this.clearedCount = 0;
    this.lastPace = this.rhythm = 0;
    this.currentIndex = 0;
    this.ballState = null;
    this.trail.clear();
    if (this.confetti) this.confetti.visible = false;
    this.ctx.setChoice(null);
    this.ctx.showResults(false);
    this.ctx.showStats(null);
    this.buildObstacles(this.totalObstacles);
    this.positionForObstacle(0);
    this.phase = "ready";
    this.ctx.setHint(this.fenceHint());
  }

  private fenceHint(): string {
    return (
      (this.round > 1 ? L("Runda ", "Round ") + this.round + " · " : "") +
      L("Håll samma tempo mellan hindren", "Keep a steady pace between fences")
    );
  }

  private positionForObstacle(index: number): void {
    const obs = this.obstacles[index % this.obstacles.length];
    if (!obs) return;
    const teeZ = obs.z + 7.5;
    this.tee.position.set(obs.x, 0, teeZ);
    this.tee.visible = true;
    this.ball.position.set(obs.x, 0.14, teeZ);
    // A new fence has a new ball; the previous clicked ball must not move it.
    if (this.roll) {
      this.ballState = null;
      this.roll = null;
    }
    this.ball.visible = true;
    this.trail.clear();

    if (this.horse) {
      this.horse.position.set(obs.x - 2.3, 0, teeZ - 2.2); // fully visible above the bottom HUD
      this.horse.root.position.copy(this.horse.position);
      this.horse.root.rotation.y = Math.atan2(obs.x - this.horse.position.x, obs.z - this.horse.position.z);
      this.horse.play("Idle");
      this.horse.setLookTarget(new THREE.Vector3(obs.x, obs.height, obs.z));
    }

    this.camPos.set(obs.x, 2.35, teeZ + 5.8);
    this.camLook.set(obs.x, 1.15, obs.z - 2.0);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  gates(): { ready: boolean; shot: boolean } {
    const open = this.phase === "ready";
    return { ready: open, shot: open };
  }

  onBallReady(_event: BallReadyEvent): void {
    if (this.phase !== "ready") return;
    const obs = this.obstacles[this.currentIndex % this.obstacles.length];
    if (this.horse && obs) {
      this.horse.setLookTarget(new THREE.Vector3(obs.x, obs.height + 0.4, obs.z));
      this.horse.play("Idle");
      this.audio.nicker();
    }
  }

  onImpact(): void {
    if (this.phase === "ready") {
      this.audio.hit();
      this.horse?.play("Gallop");
    }
  }

  /** Shift + click: the ball is played to the spot under the mouse. */
  clickTarget(event: PointerEvent): ClickSpot | null {
    if (this.phase !== "ready") return null;
    return groundUnderPointer(event, this.camera, this.ball.position, { ground: 0, reach: 70, scene: this.scene });
  }

  onShot(event: ShotEvent): void {
    if (this.phase !== "ready") return;
    const obs = this.obstacles[this.currentIndex % this.obstacles.length];
    if (!obs) return;

    const click = event.landAt ? planToRest({ x: this.ball.position.x, y: 0.14, z: this.ball.position.z }, event.landAt) : null;
    this.roll = click?.roll ?? null;
    const launch = launchFromShot(event);
    this.ballState = click?.ball ?? createBallState(
      { x: this.ball.position.x, y: 0.14, z: this.ball.position.z },
      clamp(launch.ballSpeedMs * 0.45, 5, 32),
      clamp(launch.launchAngle, 0.04, 0.55),
      clamp(launch.direction * 0.5, -0.55, 0.55),
      launch.backspinRpm,
      launch.sidespinRpm,
    );
    this.tee.visible = false;

    const power = clamp(launch.ballSpeedMs / 38, 0.15, 1.2);
    const accuracy = 1 - clamp(Math.abs(launch.direction) / 0.65, 0, 0.7);
    if (event.speed < 0.22 || launch.ballSpeedMs < 11) {
      this.jumpQuality = "small";
      this.jumpHeight = obs.height + 0.35;
      this.score += 10;
      this.ctx.setHint(L("Kort språng · Håll rytmen", "Short jump · Keep the rhythm"));
    } else if (power > 0.65 && accuracy > 0.65) {
      this.jumpQuality = "great";
      this.jumpHeight = obs.height + 1.35;
      this.score += 30;
      this.ctx.setHint(L("Superhopp! Rakt över hindret!", "Super jump! Straight over the fence!"));
    } else {
      this.jumpQuality = "good";
      this.jumpHeight = obs.height + 0.85;
      this.score += 20;
      this.ctx.setHint(L("Snyggt språng!", "Lovely leap!"));
    }

    // A series rewards repeatable strides rather than maximum force.
    this.rhythm = Math.abs(power-this.lastPace) <= .13 && this.lastPace > 0 && accuracy>.64 ? this.rhythm+1 : 1;
    this.lastPace = power;
    if (this.rhythm > 1) {
      this.score += 5;
      this.ctx.setHint(L("Jämn galopp · ", "Steady canter · ") + this.rhythm + L(" i följd", " in a row"));
    }
    this.jumpPower = power;
    this.jumpLine = clamp(launch.direction * 3.2,-1.15,1.15);
    this.jumpHeight += clamp((launch.launchAngle-.22)*.9,-.13,.22);
    this.horse?.play("Gallop");
    this.jumpStart.copy(this.horse ? this.horse.position : this.ball.position);
    this.jumpEnd.set(obs.x, 0, obs.z - 5.2);
    this.jumpDuration = this.jumpQuality === "small" ? 1.55 : 1.3;
    this.jumpTimer = 0;
    this.phase = "jump";
    this.audio.jump();

    const estDist = event.totalDistance ?? Math.round(launch.ballSpeedMs * 2.1);
    this.ctx.showStats({
      shotLabel: L("Hinder ", "Fence ") + (this.currentIndex + 1) + " / " + this.totalObstacles,
      measured: event.totalDistance !== undefined,
      distanceM: estDist,
      ballSpeedMs: launch.ballSpeedMs,
      launchAngleDeg: (launch.launchAngle * 180) / Math.PI,
      scoreLabel: L("Poäng", "Score"),
      scoreValue: String(this.score),
    });
  }

  update(dt: number): void {
    this.fx.update(dt);
    this.horse?.update(dt);

    if (this.ballState) {
      const step = stepBall(this.ballState, dt, 0.095);
      this.roll?.follow(this.ballState, step, dt);
      this.ball.position.set(this.ballState.pos.x, this.ballState.pos.y, this.ballState.pos.z);
      this.trail.push(this.ball.position.x, this.ball.position.y, this.ball.position.z);
      if (step.stopped) this.ballState = null;
    }

    if (this.phase === "jump" && this.horse) {
      this.jumpTimer += dt;
      const t = clamp(this.jumpTimer / this.jumpDuration, 0, 1);
      const jumpY = fenceRide(this.horse,this.jumpStart,this.jumpEnd,t,this.jumpHeight,this.jumpPower,this.jumpLine);
      const obs = this.obstacles[this.currentIndex % this.obstacles.length];
      if (obs && !obs.cleared && t >= 0.55) {
        obs.cleared = true;
        obs.flagMat.color.setHex(0xffd23f);
        this.clearedCount += 1;
        kidsResult("hit", kidsScreenOf(this.horse ? this.horse.position : null, this.camera));
        this.audio.cheer();
      }

      const targetCam = new THREE.Vector3(this.horse.position.x + 2.6, 2.6 + jumpY * 0.4, this.horse.position.z + 6.4);
      this.camera.position.lerp(targetCam, 1 - Math.exp(-5 * dt));
      this.camLook.lerp(new THREE.Vector3(this.horse.position.x, 1.1 + jumpY * 0.5, this.horse.position.z - 1.5), 1 - Math.exp(-6 * dt));
      this.camera.lookAt(this.camLook);

      if (t >= 1) {
        this.horse.root.rotation.x = 0;
        this.horse.root.position.y = 0;
        this.phase = "land";
        this.jumpTimer = 0;
      }
    } else if (this.phase === "land") {
      this.jumpTimer += dt;
      // Let a clicked ball finish its roll, and show it at rest briefly, before the next fence puts down a new ball.
      if (this.ballState && this.roll && !this.roll.done && this.jumpTimer > 0.25) {
        this.jumpTimer = 0.25;
      }
      if (this.jumpTimer >= 0.55) {
        this.currentIndex += 1;
        if (this.currentIndex >= this.totalObstacles) {
          this.phase = "victory";
          this.victoryAngle = 0;
          this.victoryTimer = 0;
          this.audio.cheer();
          this.ctx.showStats(null);
          this.ctx.setHint(L("Ärevarv! ", "Victory lap! ") + this.clearedCount + L(" hinder klarade · ", " fences cleared · ") + this.score + L(" poäng", " points"));
          if (this.horse) {
            this.horse.play("Gallop");
            this.spawnConfetti(this.horse.position);
            this.horse.celebrate(1.5);
          }
        } else {
          this.positionForObstacle(this.currentIndex);
          this.phase = "ready";
          this.ctx.setHint(this.fenceHint());
        }
      }
    } else if (this.phase === "victory" && this.horse) {
      this.victoryTimer += dt;
      this.victoryAngle += dt * 1.45;
      const centerZ = this.obstacles[this.obstacles.length - 1]?.z ?? -50;
      const rx = Math.cos(this.victoryAngle) * 5.2;
      const rz = centerZ - 4 + Math.sin(this.victoryAngle) * 5.2;
      this.horse.position.set(rx, 0, rz);
      this.horse.root.position.copy(this.horse.position);
      this.horse.root.rotation.y = Math.atan2(-Math.sin(this.victoryAngle), Math.cos(this.victoryAngle));
      this.camera.position.set(0, 4.5, centerZ + 8);
      this.camera.lookAt(rx, 1.1, rz);

      if (this.confetti) {
        const attr = this.confetti.geometry.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < attr.count; i++) {
          this.confettiVel[i * 3 + 1] -= 4.5 * dt;
          attr.setXYZ(
            i,
            attr.getX(i) + this.confettiVel[i * 3] * dt,
            Math.max(0.1, attr.getY(i) + this.confettiVel[i * 3 + 1] * dt),
            attr.getZ(i) + this.confettiVel[i * 3 + 2] * dt,
          );
        }
        attr.needsUpdate = true;
      }

      if (this.victoryTimer >= VICTORY_S) this.beginRound(this.round + 1);
    } else {
      this.camera.position.y = damp(this.camera.position.y, this.camPos.y, 4, dt);
      this.camera.lookAt(this.camLook);
    }
  }

  render(renderer: THREE.WebGLRenderer): void {
    cosyRender(renderer, this.scene);
    { const o = this.obstacles[this.currentIndex % Math.max(1, this.obstacles.length)]; if (o) kidsTarget(new THREE.Vector3(o.x, o.height + 0.4, o.z), this.camera, undefined, renderer.domElement); }
    renderer.render(this.scene, this.camera);
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(height, 1);
    this.camera.updateProjectionMatrix();
  }

  dispose(): void {
    this.fx.dispose();
    this.trail.dispose();
    disposeObject3D(this.scene);
  }
}

/** Cosy wooden stand using the old spectator-stand call shape. */
function buildCosyStandFromOpts(opts: { length?: number; seed?: number; facing?: 1 | -1 } = {}): THREE.Group {
  return buildCosyStand(Math.min(opts.length ?? 9, 9), opts.facing ?? -1);
}
