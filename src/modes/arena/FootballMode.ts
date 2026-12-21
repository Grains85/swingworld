import * as THREE from "three";
import { createSkyDome } from "../../render/sky";
import { AaaFxSystem, buildStadiumEnclosure, CameraShake, createAaaSceneHandle, GoalNetRig, type StadiumHandle } from "../shared/aaaVisuals";
import { getStadiumTurfTextures } from "../shared/proceduralTextures";
import type { GameAudio } from "../../core/audio";
import type { BallReadyEvent, ShotEvent } from "../../core/events";
import { clamp } from "../../core/events";
import { createBallState, stepBall, type BallState } from "../../physics/golfBall";
import { launchFromShot } from "../../physics/launch";
import { BallTrail, createGolfBall, createGolfTee, createReadyRing, disposeObject3D } from "../shared/golfBallMesh";
import type { GameMode, ModeContext, ShotStatsView } from "../types";

type Phase = "ready" | "flight" | "resolve" | "results";
export type PenaltyOutcome = "goal" | "save" | "post" | "miss";

const CHECKIN_EVERY = 10; // endless: only a soft optional check-in every 10 kicks
const GOAL_Z = -14;
const GOAL_HALF_W = 3.75; // slightly forgiving width
const GOAL_H = 2.55;
// Tighter penalty framing so the 7.5 m goal fills a large part of a 4 m golf wall.
const CAMERA_FOV = 30;
const CAMERA_READY_Y = 1.22;
const CAMERA_READY_Z = 4.15;
const CAMERA_LOOK_Y = 0.42;

export class FootballMode implements GameMode {
  readonly id = "football" as const;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(CAMERA_FOV, 1, 0.1, 600);

  private readonly audio: GameAudio;
  private readonly ctx: ModeContext;
  private readonly ball = createGolfBall(0.14);
  private readonly tee = createGolfTee(0.12);
  private readonly readyRing = createReadyRing(0xffe875, 0.34);
  private readonly trail = new BallTrail(0xffffff, 80);
  private readonly keeper = new THREE.Group();
  private readonly aaa = createAaaSceneHandle(this.scene, "stadium-day");
  private readonly fx = new AaaFxSystem(130);
  private readonly shake = new CameraShake();
  private readonly netRig = new GoalNetRig(GOAL_HALF_W * 2, GOAL_H, 1.45, 0xf8fbff);
  private stadium: StadiumHandle | null = null;
  private readonly crowdMeshes: THREE.Mesh[] = [];
  private readonly hitMarker: THREE.Mesh;

  phase: Phase = "ready";
  kicks = 0;
  goals = 0;
  saves = 0;
  misses = 0;
  lastOutcome: PenaltyOutcome | null = null;

  private ballState: BallState | null = null;
  private shotResolved = false;
  /** Deterministic 50% luck for non-ideal shots (alternates: first one goes in). */
  private luckFlip = false;
  private lucky(): boolean {
    this.luckFlip = !this.luckFlip;
    return this.luckFlip;
  }
  private assist: "none" | "bounce" | "curve" | "dip" | "keeper-miss" = "none";
  private assistTargetX = 0;
  private assistHint: string | null = null;
  private bounceAssistCount = 0;
  private keeperX = 0;
  private keeperTargetX = 0;
  private keeperDiveDir = 0;
  private netRipple = 0;
  private crowdCheer = 0;
  private timer = 0;
  private lastStats: ShotStatsView | null = null;
  private clock = 0;

  constructor(audio: GameAudio, ctx: ModeContext) {
    this.audio = audio;
    this.ctx = ctx;
    this.netRig.group.position.set(0, 0, GOAL_Z);
    this.hitMarker = new THREE.Mesh(
      new THREE.RingGeometry(0.18, 0.34, 20),
      new THREE.MeshBasicMaterial({ color: 0xffeb3b, side: THREE.DoubleSide }),
    );
    this.hitMarker.visible = false;
    this.buildStadium();
  }

  private buildStadium(): void {
    this.scene.background = new THREE.Color(0x66b8f6);
    this.scene.fog = new THREE.Fog(0xb9dcf7, 68, 225);
    this.scene.add(createSkyDome(0x1874d8, 0x9cd6ff, 0x5ea84f));

    this.scene.add(new THREE.HemisphereLight(0xfffdf8, 0x34742e, 1.05));
    const sun = new THREE.DirectionalLight(0xfff2d2, 1.85);
    sun.position.set(16, 26, 18);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -18;
    sun.shadow.camera.right = 18;
    sun.shadow.camera.top = 18;
    sun.shadow.camera.bottom = -18;
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 70;
    sun.shadow.bias = -0.0005;
    sun.target.position.set(0, 1, GOAL_Z);
    this.scene.add(sun, sun.target);

    const turf = getStadiumTurfTextures();
    if (turf) {
      turf.map.repeat.set(10, 14);
      if (turf.bumpMap) turf.bumpMap.repeat.set(10, 14);
    }
    const pitch = new THREE.Mesh(
      new THREE.PlaneGeometry(120, 130),
      new THREE.MeshStandardMaterial({
        color: turf ? 0xffffff : 0x38963e,
        ...(turf ? { map: turf.map, bumpMap: turf.bumpMap, bumpScale: 0.045 } : {}),
        roughness: 0.86,
        metalness: 0.02,
      }),
    );
    pitch.rotation.x = -Math.PI / 2;
    pitch.position.set(0, 0, -20);
    pitch.receiveShadow = true;
    this.scene.add(pitch);

    const lineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const addLine = (w: number, h: number, x: number, z: number) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), lineMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, 0.018, z);
      this.scene.add(m);
    };
    addLine(36, 0.14, 0, GOAL_Z);
    addLine(11, 0.12, 0, GOAL_Z + 4.5);
    addLine(0.12, 4.5, -5.5, GOAL_Z + 2.25);
    addLine(0.12, 4.5, 5.5, GOAL_Z + 2.25);
    addLine(20, 0.12, 0, GOAL_Z + 12.5);
    addLine(0.12, 12.5, -10, GOAL_Z + 6.25);
    addLine(0.12, 12.5, 10, GOAL_Z + 6.25);
    const spot = new THREE.Mesh(new THREE.CircleGeometry(0.18, 16), lineMat);
    spot.rotation.x = -Math.PI / 2;
    spot.position.set(0, 0.02, 0);
    this.scene.add(spot);

    const postMat = new THREE.MeshPhysicalMaterial({ color: 0xf8fbff, roughness: 0.18, metalness: 0.22, clearcoat: 0.65, clearcoatRoughness: 0.15 });
    for (const s of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, GOAL_H, 14), postMat);
      post.position.set(s * GOAL_HALF_W, GOAL_H / 2, GOAL_Z);
      post.castShadow = true;
      this.scene.add(post);
      const sideBar = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.4, 8), postMat);
      sideBar.rotation.x = Math.PI / 2;
      sideBar.position.set(s * GOAL_HALF_W, GOAL_H - 0.05, GOAL_Z - 0.68);
      this.scene.add(sideBar);
      const backPost = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, GOAL_H, 8), postMat);
      backPost.position.set(s * GOAL_HALF_W, GOAL_H / 2, GOAL_Z - 1.35);
      this.scene.add(backPost);
    }
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, GOAL_HALF_W * 2 + 0.17, 14), postMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, GOAL_H, GOAL_Z);
    bar.castShadow = true;
    this.scene.add(bar);

    this.scene.add(this.netRig.group, this.fx.group);

    const jerseyMat = new THREE.MeshStandardMaterial({ color: 0xffd22b, roughness: 0.45 });
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0x1e5cb3, roughness: 0.5 });
    const shortMat = new THREE.MeshStandardMaterial({ color: 0x182640, roughness: 0.6 });
    const sockMat = new THREE.MeshStandardMaterial({ color: 0xffd22b, roughness: 0.55 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xf4c29f, roughness: 0.62 });
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x4b2e1a, roughness: 0.8 });
    const gloveMat = new THREE.MeshStandardMaterial({ color: 0x35e06d, roughness: 0.4 });

    const bootMat = new THREE.MeshStandardMaterial({ color: 0x161b26, roughness: 0.45, metalness: 0.15 });
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 0.44, 8, 14), jerseyMat);
    torso.scale.set(1.18, 1.0, 0.74);
    torso.position.y = 1.28;
    torso.castShadow = true;
    const chestBand = new THREE.Mesh(new THREE.CylinderGeometry(0.305, 0.305, 0.17, 16), stripeMat);
    chestBand.scale.set(1.04, 1.0, 0.68);
    chestBand.position.y = 1.34;
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.095, 0.14, 10), skinMat);
    neck.position.y = 1.72;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.21, 16, 14), skinMat);
    head.position.y = 1.92;
    head.castShadow = true;
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.54), hairMat);
    cap.position.y = 1.95;
    const shorts = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.28, 0.36, 14), shortMat);
    shorts.scale.set(1.1, 1.0, 0.76);
    shorts.position.y = 0.76;
    shorts.castShadow = true;
    for (const s of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.42, 6, 10), sockMat);
      leg.position.set(s * 0.15, 0.34, 0);
      leg.castShadow = true;
      const boot = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.12, 6, 8), bootMat);
      boot.rotation.x = Math.PI / 2;
      boot.position.set(s * 0.15, 0.07, 0.06);
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.44, 6, 10), jerseyMat);
      arm.rotation.z = s * (Math.PI * 0.42);
      arm.position.set(s * 0.52, 1.44, 0.04);
      arm.castShadow = true;
      const glove = new THREE.Mesh(new THREE.CapsuleGeometry(0.105, 0.1, 6, 10), gloveMat);
      glove.rotation.z = s * (Math.PI * 0.42);
      glove.position.set(s * 0.82, 1.38, 0.1);
      glove.castShadow = true;
      this.keeper.add(leg, boot, arm, glove);
    }
    this.keeper.add(torso, chestBand, neck, head, cap, shorts);
    this.keeper.position.set(0, 0, GOAL_Z + 0.55);
    this.scene.add(this.keeper);

    this.stadium = buildStadiumEnclosure({ variant: "football", halfWidth: 16, backZ: GOAL_Z - 7.5, frontZ: 8, crowdRows: 6 });
    this.scene.add(this.stadium.group);



    const flagColors = [0x1c69c7, 0xffd22b, 0xd83434, 0x2ca558, 0xffd22b];
    const poleMat = new THREE.MeshStandardMaterial({ color: 0xf0f4f8, roughness: 0.4 });
    [-10, -5, 0, 5, 10].forEach((fx, idx) => {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.1, 6), poleMat);
      pole.position.set(fx, 7.1, GOAL_Z - 6.8);
      const flag = new THREE.Mesh(
        new THREE.BoxGeometry(1.15, 0.65, 0.06),
        new THREE.MeshStandardMaterial({ color: flagColors[idx % flagColors.length], roughness: 0.55 }),
      );
      flag.position.set(fx + 0.6, 7.75, GOAL_Z - 6.8);
      this.scene.add(pole, flag);
    });


    const pineMat = new THREE.MeshStandardMaterial({ color: 0x2f7d36, roughness: 0.88 });
    for (const tx of [-22, -26, -19, 19, 22, 26]) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(2.6, 6.5, 9), pineMat);
      cone.position.set(tx, 3.2, GOAL_Z - 10 - Math.abs(tx) * 0.25);
      this.scene.add(cone);
    }

    const cornerMat = new THREE.MeshBasicMaterial({ color: 0xffe46b, transparent: true, opacity: 0.78, side: THREE.DoubleSide });
    for (const sx of [-1, 1]) {
      const target = new THREE.Mesh(new THREE.RingGeometry(0.36, 0.5, 24), cornerMat);
      target.position.set(sx * 2.55, 1.95, GOAL_Z - 1.22);
      this.scene.add(target);
    }
    const mastMat = new THREE.MeshStandardMaterial({ color: 0x48566a, roughness: 0.55 });
    const lampMat = new THREE.MeshBasicMaterial({ color: 0xfff8dc });
    for (const sx of [-1, 1]) {
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 11, 8), mastMat);
      mast.position.set(sx * 16, 5.5, GOAL_Z - 8.5);
      const head = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.95, 0.4), lampMat);
      head.position.set(sx * 15.6, 11.1, GOAL_Z - 8.3);
      this.scene.add(mast, head);
    }
    this.readyRing.position.set(0, 0.025, 0);
    this.scene.add(this.readyRing);
    this.scene.add(this.hitMarker, this.tee, this.ball, this.trail.line);
  }

  start(): void {
    this.restart();
  }

  restart(): void {
    this.kicks = 0;
    this.goals = 0;
    this.saves = 0;
    this.misses = 0;
    this.lastOutcome = null;
    this.luckFlip = false;
    this.resetKick();
    this.ctx.showResults(false);
    this.ctx.showStats(null);
    this.ctx.setChoice(null);
    this.ctx.setHint("Straffläggaren – Fotboll! Skjut hur många straffar du vill!");
  }

  private continueShooting(): void {
    this.ctx.setChoice(null);
    this.resetKick();
    this.ctx.setHint("Straff " + (this.kicks + 1) + " · Mål: " + this.goals + " · Kör på!");
  }

  private resetKick(): void {
    this.ballState = null;
    this.shotResolved = false;
    this.assist = "none";
    this.assistTargetX = 0;
    this.assistHint = null;
    this.bounceAssistCount = 0;
    this.hitMarker.visible = false;
    this.keeperX = 0;
    this.keeperTargetX = 0;
    this.keeperDiveDir = 0;
    this.keeper.position.set(0, 0, GOAL_Z + 0.55);
    this.keeper.rotation.z = 0;
    this.tee.position.set(0, 0, 0);
    this.tee.visible = true;
    this.ball.position.set(0, 0.2, 0);
    this.ball.visible = true;
    this.trail.clear();
    this.camera.fov = CAMERA_FOV;
    this.camera.position.set(0, CAMERA_READY_Y, CAMERA_READY_Z);
    this.camera.lookAt(0, CAMERA_LOOK_Y, GOAL_Z);
    this.camera.updateProjectionMatrix();
    this.phase = "ready";
  }

  gates(): { ready: boolean; shot: boolean } {
    const open = this.phase === "ready" || this.phase === "results";
    return { ready: open, shot: open };
  }

  onBallReady(_event: BallReadyEvent): void {
    if (this.phase === "ready") this.ctx.setHint("Straff " + (this.kicks + 1) + " · Mål: " + this.goals + " · Sikta mot krysset eller hörnen!");
  }

  onImpact(): void {
    if (this.phase === "ready") this.audio.hit();
  }

  onShot(event: ShotEvent): void {
    if (this.phase !== "ready") return;
    this.kicks += 1;
    this.shotResolved = false;
    this.lastOutcome = null;
    this.assist = "none";
    this.assistHint = null;
    this.bounceAssistCount = 0;
    this.tee.visible = false;
    this.trail.clear();

    const launch = launchFromShot(event);
    // Real struck ball flight: preserve speed (including soft/short shots), loft, direction, and spin
    const speed = clamp(launch.ballSpeedMs * 0.58, 3.8, 34);
    const loft = clamp(launch.launchAngle * 0.78, 0.005, 0.42);
    const dir = clamp(launch.direction * 0.42, -0.56, 0.56);
    this.ballState = createBallState(
      { x: 0, y: 0.2, z: 0 },
      speed,
      loft,
      dir,
      launch.backspinRpm,
      launch.sidespinRpm,
    );

    const dist = Math.abs(GOAL_Z);
    const horizSpeed = speed * Math.cos(loft);
    const predictedX = Math.tan(dir) * dist;
    const flightT = dist / Math.max(horizSpeed, 3.0);
    const predictedY = 0.2 + speed * Math.sin(loft) * flightT - 0.5 * 9.81 * flightT * flightT;

    // Classify whether the real struck shot is naturally short, wide, too high, or right at the keeper
    const isShort = horizSpeed < 9.2;
    const isWide = Math.abs(predictedX) > GOAL_HALF_W - 0.3;
    const isHigh = !isShort && predictedY > GOAL_H - 0.2;
    const isCenter = !isShort && !isWide && !isHigh && Math.abs(predictedX) <= 1.25;

    if (isShort) {
      if (this.lucky()) {
        this.assist = "bounce";
        this.assistTargetX = clamp(predictedX, -GOAL_HALF_W * 0.6, GOAL_HALF_W * 0.6);
        this.assistHint = "MÅÅÅL! Den studsade hela vägen in!";
      }
    } else if (isWide && Math.abs(predictedX) <= GOAL_HALF_W + 7.0) {
      if (this.lucky()) {
        this.assist = "curve";
        this.assistTargetX = Math.sign(dir || 1) * (GOAL_HALF_W * 0.52);
        this.assistHint = "MÅÅÅL! Vilken skruv in i mål!";
      }
    } else if (isHigh) {
      if (this.lucky()) {
        this.assist = "dip";
        this.assistTargetX = clamp(predictedX, -GOAL_HALF_W * 0.7, GOAL_HALF_W * 0.7);
        this.assistHint = "MÅÅÅL! Den dök rakt in under ribban!";
      }
    } else if (isCenter) {
      if (this.lucky()) {
        this.assist = "keeper-miss";
        this.assistHint = "MÅÅÅL! Målvakten slängde sig åt fel håll!";
      }
    }

    // Goalkeeper reaction:
    // - Good corner shots always beat the keeper
    // - Forgiven shots make the keeper visibly dive the wrong way
    // - Unforgiven center shots let the keeper track & make a real diving save
    if (this.assist === "keeper-miss" || this.assist === "bounce" || this.assist === "curve" || this.assist === "dip") {
      const ballSide = this.assist === "curve" ? Math.sign(this.assistTargetX) : Math.sign(predictedX || (this.kicks % 2 === 0 ? 1 : -1));
      this.keeperTargetX = clamp(-ballSide * 2.15, -2.2, 2.2);
    } else if (isCenter) {
      this.keeperTargetX = clamp(predictedX, -1.85, 1.85);
    } else {
      const guessBias = (this.kicks % 2 === 0 ? 1 : -1) * 1.15;
      this.keeperTargetX = clamp(predictedX * 0.25 + guessBias * 0.5, -1.75, 1.75);
    }
    this.keeperDiveDir = Math.sign(this.keeperTargetX - this.keeperX) || 1;

    this.phase = "flight";
    this.audio.whoosh();
    this.lastStats = {
      shotLabel: "Straff " + this.kicks,
      measured: event.totalDistance !== undefined,
      distanceM: event.totalDistance ?? Math.round(launch.ballSpeedMs * 1.8),
      ballSpeedMs: launch.ballSpeedMs,
      launchAngleDeg: (launch.launchAngle * 180) / Math.PI,
      scoreLabel: "Mål",
      scoreValue: this.goals + " / " + this.kicks,
    };
    this.ctx.showStats(this.lastStats);
  }

  private resolveAtGoalLine(x: number, y: number, reachedLine: boolean): void {
    if (this.shotResolved) return; // Guarantee each goal is counted EXACTLY ONCE
    this.shotResolved = true;
    this.hitMarker.position.set(clamp(x, -6, 6), clamp(y, 0.25, 4), GOAL_Z + 0.05);
    this.hitMarker.visible = true;

    const nearPost = reachedLine && Math.abs(Math.abs(x) - GOAL_HALF_W) < 0.16 && y <= GOAL_H + 0.12;
    const nearBar = reachedLine && Math.abs(y - GOAL_H) < 0.15 && Math.abs(x) <= GOAL_HALF_W + 0.12;
    const insideFrame = reachedLine && Math.abs(x) <= GOAL_HALF_W + 0.08 && y <= GOAL_H + 0.08 && y >= 0;
    const keeperReached = insideFrame && this.assist === "none" && Math.abs(x - this.keeperX) < 0.9 && y < 2.05;

    let outcome: PenaltyOutcome;
    if (insideFrame && !keeperReached && !nearPost && !nearBar) {
      outcome = "goal";
    } else if (keeperReached) {
      outcome = "save";
    } else if (nearPost || nearBar) {
      outcome = "post";
    } else {
      outcome = "miss";
    }

    if (outcome === "post") {
      this.lastOutcome = "post";
      this.misses += 1;
      (this.hitMarker.material as THREE.MeshBasicMaterial).color.setHex(0xff9800);
      this.audio.post();
      this.ctx.setHint("KLANG! Stolpträff! Så nära!");
      if (this.ballState) {
        this.ballState.vel.z = Math.abs(this.ballState.vel.z) * 0.55;
        this.ballState.vel.x *= -0.6;
      }
    } else if (outcome === "save") {
      this.lastOutcome = "save";
      this.saves += 1;
      (this.hitMarker.material as THREE.MeshBasicMaterial).color.setHex(0x42a5f5);
      this.audio.save();
      this.ctx.setHint("RÄDDNING! Målvakten slänger sig och tar den!");
      if (this.ballState) {
        this.ballState.vel.z = Math.abs(this.ballState.vel.z) * 0.4;
        this.ballState.vel.x += this.keeperDiveDir * 4;
      }
    } else if (outcome === "goal") {
      this.lastOutcome = "goal";
      this.goals += 1;
      this.netRipple = 1.0;
      this.netRig.triggerImpact(this.ball.position.x, this.ball.position.y - GOAL_H * 0.5, 1.35);
      this.fx.burstConfetti(new THREE.Vector3(this.ball.position.x, GOAL_H * 0.7, GOAL_Z), 42);
      this.fx.spawnShockwave(new THREE.Vector3(this.ball.position.x, 0.08, GOAL_Z), 0xffe066, 3.2);
      this.shake.kick(0.45);
      this.crowdCheer = 1.5;
      (this.hitMarker.material as THREE.MeshBasicMaterial).color.setHex(0x4caf50);
      this.audio.goal();
      this.ctx.setHint(this.assistHint ?? "MÅÅÅL! " + this.goals + " mål!");
      if (this.ballState) {
        this.ballState.vel.x *= 0.25;
        this.ballState.vel.z *= 0.2;
      }
    } else {
      this.lastOutcome = "miss";
      this.misses += 1;
      (this.hitMarker.material as THREE.MeshBasicMaterial).color.setHex(0xef5350);
      this.audio.retry();
      if (!reachedLine) this.ctx.setHint("Lite kort! Slå lite hårdare nästa gång!");
      else this.ctx.setHint(y > GOAL_H ? "Över ribban! Lite lägre nästa gång!" : "Utanför stolpen! Sikta närmare mål!");
    }

    if (this.lastStats) {
      this.lastStats = { ...this.lastStats, scoreValue: this.goals + " / " + this.kicks };
      this.ctx.showStats(this.lastStats);
    }
    this.phase = "resolve";
    this.timer = 0;
  }

  update(dt: number): void {
    this.clock += dt;
    this.crowdCheer = Math.max(0, this.crowdCheer - dt);

    // Animate crowd watching/cheering
    for (let i = 0; i < this.crowdMeshes.length; i++) {
      const m = this.crowdMeshes[i];
      const baseY = 2.2 + Math.floor(i / 25) * 1.6;
      const amp = this.crowdCheer > 0 ? 0.35 : 0.06;
      const freq = this.crowdCheer > 0 ? 12 : 3;
      m.position.y = baseY + Math.abs(Math.sin(this.clock * freq + i * 0.7)) * amp;
    }

    // Animate net ripple on goal
    if (this.netRipple > 0) {
      this.netRipple = Math.max(0, this.netRipple - dt * 1.2);
    }
    this.netRig.update(dt);
    this.fx.update(dt);
    this.stadium?.update(dt, this.crowdCheer);
    this.shake.update(dt);

    if (this.phase === "flight" && this.ballState) {
      const prevZ = this.ballState.pos.z;
      const prevX = this.ballState.pos.x;
      const prevY = this.ballState.pos.y;
      const progress = clamp((0 - prevZ) / Math.abs(GOAL_Z), 0, 1);

      // Physical forgiving flight (ball always launches along real struck trajectory first)
      if (this.assist === "curve" && progress > 0.2) {
        const vz = Math.max(-this.ballState.vel.z, 4.0);
        const tRem = Math.max(0.08, (prevZ - GOAL_Z) / vz);
        const projX = prevX + this.ballState.vel.x * tRem;
        const ax = clamp((2 * (this.assistTargetX - projX)) / (tRem * tRem), -65, 65);
        this.ballState.vel.x += ax * dt;
      } else if (this.assist === "dip" && progress > 0.3) {
        const vz = Math.max(-this.ballState.vel.z, 4.0);
        const tRem = Math.max(0.08, (prevZ - GOAL_Z) / vz);
        const projY = prevY + this.ballState.vel.y * tRem - 0.5 * 9.81 * tRem * tRem;
        const targetY = GOAL_H * 0.65;
        if (projY > targetY) {
          const ay = clamp((2 * (targetY - projY)) / (tRem * tRem), -45, 0);
          this.ballState.vel.y += ay * dt;
        }
      }

      const step = stepBall(this.ballState, dt, 0.14);
      const bp = this.ballState.pos;

      // Forgiven short shot: lively physical forward bounces along the grass until across the line
      if (this.assist === "bounce" && bp.z > GOAL_Z && (step.bounced || (!this.ballState.airborne && bp.y <= 0.15))) {
        const vz = -this.ballState.vel.z;
        if (vz < 7.8 || !this.ballState.airborne) {
          this.bounceAssistCount += 1;
          this.ballState.airborne = true;
          this.ballState.vel.y = clamp(3.1 - this.bounceAssistCount * 0.2, 2.2, 3.2);
          this.ballState.vel.z = -Math.max(vz + 1.8, 7.6);
          const tRem = Math.max(0.25, (bp.z - GOAL_Z) / (-this.ballState.vel.z));
          this.ballState.vel.x = clamp((this.assistTargetX - bp.x) / tRem, -3.5, 3.5);
        }
      }

      this.ball.position.set(bp.x, bp.y, bp.z);
      this.trail.push(bp.x, bp.y, bp.z);

      // Goalkeeper dives smoothly
      this.keeperX += (this.keeperTargetX - this.keeperX) * Math.min(1, dt * 6.5);
      this.keeper.position.x = this.keeperX;
      this.keeper.rotation.z = clamp(-this.keeperDiveDir * Math.abs(this.keeperX) * 0.35, -0.95, 0.95);

      this.camera.position.lerp(
        new THREE.Vector3(bp.x * 0.28, 1.55, Math.max(GOAL_Z + 8.5, bp.z + 4.0)),
        1 - Math.exp(-5 * dt),
      );
      this.camera.lookAt(bp.x * 0.45, CAMERA_LOOK_Y, GOAL_Z);

      if (!this.shotResolved && prevZ > GOAL_Z && bp.z <= GOAL_Z) {
        const t = clamp((GOAL_Z - prevZ) / Math.min(-1e-5, bp.z - prevZ), 0, 1);
        const crossX = prevX + (bp.x - prevX) * t;
        const crossY = Math.max(0.14, prevY + (bp.y - prevY) * t);
        this.resolveAtGoalLine(crossX, crossY, true);
      } else if (!this.shotResolved && step.stopped) {
        this.resolveAtGoalLine(bp.x, bp.y, false);
      }
    } else if (this.phase === "resolve") {
      if (this.ballState) {
        stepBall(this.ballState, dt, 0.14);
        this.ball.position.set(this.ballState.pos.x, this.ballState.pos.y, this.ballState.pos.z);
      }
      this.timer += dt;
      if (this.timer >= 1.1) {
        this.resetKick();
        if (this.kicks % CHECKIN_EVERY === 0) {
          // Soft optional check-in: primary choice keeps the penalties rolling
          this.phase = "results";
          this.audio.cheer();
          this.ctx.setChoice({
            left: "Fortsätt skjuta",
            right: "Meny",
            prompt: this.goals + " mål på " + this.kicks + " straffar! Vänster = fortsätt · Höger = meny",
            onLeft: () => this.continueShooting(),
            onRight: () => this.ctx.enterWorld(),
            onStraightDouble: () => this.ctx.enterWorld(),
          });
        } else {
          this.ctx.setHint("Straff " + (this.kicks + 1) + " · Mål: " + this.goals);
        }
      }
    }
  }

  render(renderer: THREE.WebGLRenderer): void {
    this.aaa.ensure(renderer);
    const off = this.shake.offset;
    this.camera.position.add(off);
    renderer.render(this.scene, this.camera);
    this.camera.position.sub(off);
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(height, 1);
    this.camera.updateProjectionMatrix();
  }

  dispose(): void {
    this.aaa.dispose();
    this.fx.dispose();
    this.trail.dispose();
    disposeObject3D(this.scene);
  }
}
