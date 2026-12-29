import type { HqFrame, HqMgProp } from "../fantasy/course/hq/hqHole";
import * as THREE from "three";
import { getLocale, L, t } from "../../i18n/index";
import { createAtmosphere, type AtmosphereHandle } from "../../core/atmosphere";
import { AaaFxSystem, buildStadiumEnclosure, CameraShake, createAaaSceneHandle, GoalNetRig, type StadiumHandle } from "../shared/aaaVisuals";
import { getStadiumTurfTextures } from "../shared/proceduralTextures";
import { createContactShadow, createProSoccerBall, loadArenaTexture } from "./proArenaAssets";
import { createProGoalie, type ProGoalieHandle } from "./proGoalie";
import { buildSwedishCrowd, type SwedishCrowdHandle } from "./swedishCrowd";
import { CupScoreboard } from "./cupScoreboard";
import { FootballCup } from "./footballCup";
import { buildFindBoard, type FindBoard } from "../shared/findBoard";
import type { GameAudio } from "../../core/audio";
import type { BallReadyEvent, ShotEvent } from "../../core/events";
import { clamp } from "../../core/events";
import { isKidsMode } from "../../core/playerProfile";
import { createBallState, stepBall, type BallState } from "../../physics/golfBall";
import { launchFromShot } from "../../physics/launch";
import { planThrough, planToRest, type RollToRest } from "../../physics/clickShot";
import { goalOrGroundUnderPointer, type ClickSpot } from "../shared/clickPoint";
import { arenaStrikeSpeed, strikeBlend } from "./strikeSpeed";
import { BallTrail, createGolfTee, createReadyRing, disposeObject3D } from "../shared/golfBallMesh";
import type { GameMode, ModeContext, ShotStatsView } from "../types";
import { FOLLOW_PRESETS, FollowTracker } from "../../core/followCamera";
import { kidsResult, kidsScreenOf } from "../../ui/kidsResult";
import { kidsTarget } from "../../ui/kidsResult";

type Phase = "ready" | "flight" | "resolve" | "results";
export type PenaltyOutcome = "goal" | "save" | "post" | "miss";

const CHECKIN_EVERY = 10; // endless: only a soft optional check-in every 10 kicks
const GOAL_Z = -14;
const GOAL_HALF_W = 3.75; // slightly forgiving width
const GOAL_H = 2.55;
// Tighter penalty framing so the 7.5 m goal fills a large part of a 4 m golf wall.
const CAMERA_FOV = 32;
const CAMERA_READY_Y = 1.42;
const CAMERA_READY_Z = 4.72;
const CAMERA_LOOK_Y = 0.68;

export class FootballMode implements GameMode {
  readonly id = "football" as const;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(CAMERA_FOV, 1, 0.1, 600);

  private readonly audio: GameAudio;
  private readonly ctx: ModeContext;
  private readonly ball = createProSoccerBall(0.145);
  private readonly ballShadow = createContactShadow(0.24, 0.55);
  private readonly tee = createGolfTee(0.12);
  private readonly readyRing = createReadyRing(0xffffff, 0.25);
  private readonly trail = new BallTrail(0xffffff, 80);
  private readonly keeperRig: ProGoalieHandle = createProGoalie("football");
  private readonly keeper = this.keeperRig.group;
  private readonly aaa = createAaaSceneHandle(this.scene, "stadium-day");
  private atmosphere: AtmosphereHandle | null = null;
  private readonly fx = new AaaFxSystem(130);
  private readonly shake = new CameraShake();
  private readonly followTracker = new FollowTracker(FOLLOW_PRESETS.football);
  private readonly camLook = new THREE.Vector3(0, CAMERA_LOOK_Y, GOAL_Z);
  private readonly netRig = new GoalNetRig(GOAL_HALF_W * 2, GOAL_H, 1.45, 0xf8fbff);
  private stadium: StadiumHandle | null = null;
  /** The penalties are a cup: three matches of five penalties against a team that takes its own (footballCup.ts). */
  private readonly cup = new FootballCup();
  private readonly scoreboard = new CupScoreboard();
  /** The trophies the players have found, on a board beside the goal. */
  private trophies: FindBoard | null = null;
  private readonly crowdMeshes: THREE.Mesh[] = [];
  /** The Swedish supporters: blue & yellow stands, waving flags and SVERIGE banners behind the goal. */
  private crowd: SwedishCrowdHandle | null = null;
  private readonly hitMarker: THREE.Mesh;

  phase: Phase = "ready";
  kicks = 0;
  goals = 0;
  saves = 0;
  misses = 0;
  lastOutcome: PenaltyOutcome | null = null;

  private ballState: BallState | null = null;
  private roll: RollToRest | null = null;
  private shotResolved = false;
  /** Deterministic 50% luck for non-ideal shots (alternates: first one goes in). */
  private luckFlip = false;
  private kidsLuckCount = 0;
  private lucky(): boolean {
    if (isKidsMode()) {
      this.kidsLuckCount += 1;
      return this.kidsLuckCount % 4 !== 0;
    }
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
    this.scene.background = new THREE.Color(0x5289c4);
    this.scene.fog = new THREE.Fog(0xaecce6, 95, 260);
    this.atmosphere = createAtmosphere(this.scene, "stadium-dusk", { centerZ: -18 });

    // Golden late-afternoon Champions League stadium lighting
    this.scene.add(new THREE.HemisphereLight(0xfff5e4, 0x244f22, 0.95));
    const sun = new THREE.DirectionalLight(0xffe9c4, 2.25);
    sun.position.set(22, 24, 16);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -16;
    sun.shadow.camera.right = 16;
    sun.shadow.camera.top = 16;
    sun.shadow.camera.bottom = -16;
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 75;
    sun.shadow.bias = -0.0004;
    sun.target.position.set(0, 1, GOAL_Z);
    this.scene.add(sun, sun.target);

    const rim = new THREE.DirectionalLight(0x9cc8ff, 0.55);
    rim.position.set(-18, 12, -26);
    this.scene.add(rim);

    // Photorealistic manicured stadium grass pitch
    const proTurf = loadArenaTexture("/assets/arenas/turf-football-pro.webp", { repeatX: 5, repeatY: 6 });
    const procTurf = getStadiumTurfTextures();
    if (procTurf?.bumpMap) procTurf.bumpMap.repeat.set(12, 16);
    const pitch = new THREE.Mesh(
      new THREE.PlaneGeometry(110, 110),
      new THREE.MeshStandardMaterial({
        color: proTurf ? 0xf2f7f0 : (procTurf ? 0xffffff : 0x2f7d32),
        ...(proTurf ? { map: proTurf } : (procTurf ? { map: procTurf.map } : {})),
        ...(procTurf?.bumpMap ? { bumpMap: procTurf.bumpMap, bumpScale: 0.032 } : {}),
        roughness: 0.86,
        metalness: 0.02,
      }),
    );
    pitch.rotation.x = -Math.PI / 2;
    pitch.position.set(0, 0, -22);
    pitch.receiveShadow = true;
    this.scene.add(pitch);

    // Crisp painted white chalk pitch markings & penalty spot
    const lineMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.88, metalness: 0.0 });
    const addLine = (w: number, h: number, x: number, z: number) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), lineMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, 0.012, z);
      m.receiveShadow = true;
      this.scene.add(m);
    };
    addLine(44, 0.13, 0, GOAL_Z);
    addLine(11, 0.12, 0, GOAL_Z + 4.5);
    addLine(0.12, 4.5, -5.5, GOAL_Z + 2.25);
    addLine(0.12, 4.5, 5.5, GOAL_Z + 2.25);
    addLine(20, 0.12, 0, GOAL_Z + 12.5);
    addLine(0.12, 12.5, -10, GOAL_Z + 6.25);
    addLine(0.12, 12.5, 10, GOAL_Z + 6.25);

    // Authentic painted white penalty spot (no cartoon yellow ring!)
    const spot = new THREE.Mesh(new THREE.CircleGeometry(0.155, 24), lineMat);
    spot.rotation.x = -Math.PI / 2;
    spot.position.set(0, 0.013, 0);
    spot.receiveShadow = true;
    this.scene.add(spot);

    // Pro powder-coated aluminum goal frame with angled rear stanchions & ground base
    const postMat = new THREE.MeshPhysicalMaterial({
      color: 0xf8fafc,
      roughness: 0.2,
      metalness: 0.25,
      clearcoat: 0.72,
      clearcoatRoughness: 0.14,
    });
    const stanchionMat = new THREE.MeshStandardMaterial({ color: 0xdbe4ef, roughness: 0.35, metalness: 0.45 });
    for (const s of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.072, GOAL_H, 16), postMat);
      post.position.set(s * GOAL_HALF_W, GOAL_H / 2, GOAL_Z);
      post.castShadow = true;
      this.scene.add(post);

      const topSupport = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 1.45, 10), stanchionMat);
      topSupport.rotation.x = Math.PI / 2;
      topSupport.position.set(s * GOAL_HALF_W, GOAL_H - 0.04, GOAL_Z - 0.72);
      const backStanchion = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, GOAL_H + 0.1, 10), stanchionMat);
      backStanchion.position.set(s * GOAL_HALF_W, GOAL_H / 2, GOAL_Z - 1.42);
      backStanchion.rotation.x = -0.1;
      const groundSide = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 1.48, 10), stanchionMat);
      groundSide.rotation.x = Math.PI / 2;
      groundSide.position.set(s * GOAL_HALF_W, 0.036, GOAL_Z - 0.72);
      this.scene.add(topSupport, backStanchion, groundSide);
    }
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.072, GOAL_HALF_W * 2 + 0.15, 16), postMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, GOAL_H, GOAL_Z);
    bar.castShadow = true;
    const groundBack = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, GOAL_HALF_W * 2, 10), stanchionMat);
    groundBack.rotation.z = Math.PI / 2;
    groundBack.position.set(0, 0.036, GOAL_Z - 1.45);
    this.scene.add(bar, groundBack, this.netRig.group, this.fx.group);

    // Sculpted pro athletic goalkeeper in crouching ready stance
    this.keeper.scale.setScalar(1.08);
    this.keeper.position.set(0, 0, GOAL_Z + 0.55);
    this.scene.add(this.keeper);

    // Photorealistic Champions League curved stadium surround (zero Lego pegs!)
    this.stadium = buildStadiumEnclosure({ variant: "football", halfWidth: 16, backZ: GOAL_Z - 7.5, frontZ: 8 });
    this.scene.add(this.stadium.group);

    // Packed Swedish crowd (Sverige-hejarklack) on the stands behind the goal and along the sides
    this.crowd = buildSwedishCrowd({
      variant: "football",
      backFrontZ: GOAL_Z - 7.6,
      backHalfWidth: 24,
      sideInnerX: 15.5,
      sideFrontZ: 3,
      sideBackZ: GOAL_Z - 7.4,
    });
    this.scene.add(this.crowd.group);

    // Sleek, subtle translucent broadcast-style corner target rings (not flat yellow donuts)
    const cornerMat = new THREE.MeshBasicMaterial({
      color: 0xfef3c7,
      transparent: true,
      opacity: 0.36,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    for (const sx of [-1, 1]) {
      const outer = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.465, 36), cornerMat);
      outer.position.set(sx * 2.58, 1.92, GOAL_Z - 1.15);
      const inner = new THREE.Mesh(new THREE.RingGeometry(0.24, 0.265, 28), cornerMat);
      inner.position.set(sx * 2.58, 1.92, GOAL_Z - 1.15);
      this.scene.add(outer, inner);
    }

    // Hide golf tee & make readyRing ultra-subtle around the penalty spot
    this.tee.visible = false;
    (this.readyRing.material as THREE.MeshBasicMaterial).opacity = 0.28;
    this.readyRing.position.set(0, 0.016, 0);
    this.ballShadow.position.set(0, 0.015, 0);
    this.scene.add(this.readyRing, this.ballShadow, this.hitMarker, this.ball, this.trail.line);

    // The cup's scoreboard over the stand behind the goal, and the trophy cabinet beside the goal
    this.scoreboard.group.position.set(0, 4.5, GOAL_Z - 6.4);
    this.scoreboard.group.rotation.x = 0.06;
    this.scene.add(this.scoreboard.group);
    this.trophies = buildFindBoard("trophies", { width: 2.5 });
    if (this.trophies) {
      this.trophies.group.position.set(-4.9, 0, GOAL_Z + 0.4);
      this.trophies.group.rotation.y = 0.3;
      this.scene.add(this.trophies.group);
    }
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
    this.cup.newCup();
    this.scoreboard.show(this.cup);
    this.scoreboard.group.visible = !isKidsMode(); // kids: no adult tournament scoreboard
    this.resetKick();
    this.ctx.showResults(false);
    this.ctx.showStats(null);
    this.ctx.setChoice(null);
    this.ctx.setHint(isKidsMode() ? L(`⚽ Gör mål! ${this.cup.kickNumber}/5`, `⚽ Score! ${this.cup.kickNumber}/5`) : L("Fotbollscupen · ", "The Football Cup · ") + this.cup.line(getLocale() === "sv"));
  }

  private continueShooting(): void {
    this.ctx.setChoice(null);
    this.resetKick();
    this.ctx.setHint(isKidsMode() ? L(`⚽ Gör mål! ${this.cup.kickNumber}/5`, `⚽ Score! ${this.cup.kickNumber}/5`) : this.cup.line(getLocale() === "sv"));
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
    this.tee.visible = false;
    this.ball.position.set(0, 0.145, 0);
    this.ball.rotation.set(0.25, 0.4, 0);
    this.ballShadow.position.set(0, 0.015, 0);
    this.ballShadow.visible = true;
    this.ball.visible = true;
    this.trail.clear();
    this.camera.fov = CAMERA_FOV;
    this.camera.position.set(0, CAMERA_READY_Y, CAMERA_READY_Z);
    this.camLook.set(0, CAMERA_LOOK_Y, GOAL_Z);
    this.camera.lookAt(this.camLook);
    this.camera.updateProjectionMatrix();
    this.phase = "ready";
  }

  gates(): { ready: boolean; shot: boolean } {
    const open = this.phase === "ready" || this.phase === "results";
    return { ready: open, shot: open };
  }

  onBallReady(_event: BallReadyEvent): void {
    if (this.phase === "ready") this.ctx.setHint(this.cup.line(getLocale() === "sv") + (this.cup.ended ? "" : L(" · Sikta mot krysset!", " · Aim for the top corner!")));
  }

  onImpact(): void {
    if (this.phase === "ready") {
      this.audio.hit();
      this.ctx.setHint(L("Skott!", "Shot!"));
    }
  }

  /** Shift + click: the ball is played to the spot under the mouse. */
  clickTarget(event: PointerEvent): ClickSpot | null {
    if (this.phase !== "ready") return null;
    return goalOrGroundUnderPointer(event, this.camera, GOAL_Z, { halfW: 9, maxY: 6, restY: 0.14 });
  }

  onShot(event: ShotEvent): void {
    if (this.phase !== "ready") return;
    this.followTracker.reset();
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
    // A real swing arrives as a real shot (about 0.4 s to the goal); a soft touch keeps its gentle pace.
    // The faster ball drops less on the way, so a full swing keeps a little less of its loft.
    const full = strikeBlend(launch.ballSpeedMs, 16, 26);
    const speed = arenaStrikeSpeed(launch.ballSpeedMs, 0.58, 0.9, 16, 26, 3.8, 42);
    const loft = clamp(launch.launchAngle * (0.78 - 0.2 * full), 0.005, 0.42);
    const dir = clamp(launch.direction * 0.42, -0.56, 0.56);
    // played with the mouse: to rest on the grass, or through the point of the goal that was clicked
    const at = event.landAt ?? null;
    const toGoal = at !== null && at.z <= GOAL_Z + 0.01;
    const click = !at ? null : toGoal ? planThrough({ x: 0, y: 0.2, z: 0 }, at, 27, { groundY: 0.14 }) : planToRest({ x: 0, y: 0.2, z: 0 }, at);
    this.roll = click?.roll ?? null;
    this.ballState = click?.ball ?? createBallState(
      { x: 0, y: 0.2, z: 0 },
      speed,
      loft,
      dir,
      launch.backspinRpm,
      launch.sidespinRpm,
    );

    const dist = Math.abs(GOAL_Z);
    const horizSpeed = speed * Math.cos(loft);
    const predictedX = at ? at.x : Math.tan(dir) * dist;
    const flightT = dist / Math.max(horizSpeed, 3.0);
    const predictedY = at ? at.y : 0.2 + speed * Math.sin(loft) * flightT - 0.5 * 9.81 * flightT * flightT;

    // Classify whether the real struck shot is naturally short, wide, too high, or right at the keeper
    const isShort = at ? !toGoal : horizSpeed < 9.2;
    const isWide = Math.abs(predictedX) > GOAL_HALF_W - 0.3;
    const isHigh = !isShort && predictedY > GOAL_H - 0.2;
    const isCenter = !isShort && !isWide && !isHigh && Math.abs(predictedX) <= 1.25;

    if (at) {
      // it goes where the mouse was, with no help and no luck
    } else if (isShort) {
      if (this.lucky()) {
        this.assist = "bounce";
        this.assistTargetX = clamp(predictedX, -GOAL_HALF_W * 0.6, GOAL_HALF_W * 0.6);
        this.assistHint = L("MÅÅÅL! Den studsade hela vägen in!", "GOAAAL! It bounced all the way in!");
      }
    } else if (isWide && Math.abs(predictedX) <= GOAL_HALF_W + 7.0) {
      if (this.lucky()) {
        this.assist = "curve";
        this.assistTargetX = Math.sign(dir || 1) * (GOAL_HALF_W * 0.52);
        this.assistHint = L("MÅÅÅL! Vilken skruv in i mål!", "GOAAAL! What a curler into the net!");
      }
    } else if (isHigh) {
      if (this.lucky()) {
        this.assist = "dip";
        this.assistTargetX = clamp(predictedX, -GOAL_HALF_W * 0.7, GOAL_HALF_W * 0.7);
        this.assistHint = L("MÅÅÅL! Den dök rakt in under ribban!", "GOAAAL! Dipped right under the bar!");
      }
    } else if (isCenter) {
      if (this.lucky()) {
        this.assist = "keeper-miss";
        this.assistHint = L("MÅÅÅL! Målvakten slängde sig åt fel håll!", "GOAAAL! Sent the keeper the wrong way!");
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
      shotLabel: L("Straff ", "Penalty ") + this.kicks,
      measured: event.source === "hardware" || event.totalDistance !== undefined,
      distanceM: event.totalDistance ?? Math.round(launch.ballSpeedMs * 1.8),
      ballSpeedMs: launch.ballSpeedMs,
      launchAngleDeg: (launch.launchAngle * 180) / Math.PI,
      scoreLabel: L("Mål", "Goals"),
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
      this.ctx.setHint(L("KLANG! Stolpträff! Så nära!", "CLANG! Off the post! So close!"));
      if (this.ballState) {
        this.ballState.vel.z = Math.abs(this.ballState.vel.z) * 0.55;
        this.ballState.vel.x *= -0.6;
      }
    } else if (outcome === "save") {
      this.lastOutcome = "save";
      this.saves += 1;
      (this.hitMarker.material as THREE.MeshBasicMaterial).color.setHex(0x42a5f5);
      this.audio.save();
      this.ctx.setHint(L("RÄDDNING! Målvakten slänger sig och tar den!", "SAVE! The keeper dives and stops it!"));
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
      this.crowd?.triggerCheer();
      (this.hitMarker.material as THREE.MeshBasicMaterial).color.setHex(0x4caf50);
      this.audio.goal();
      this.ctx.setHint(this.assistHint ?? L("MÅÅÅL! ", "GOAAAL! ") + this.goals + L(" mål!", " goals!"));
      if (this.ballState) {
        this.ballState.vel.x *= 0.25;
        this.ballState.vel.z *= 0.2;
      }
    } else {
      this.lastOutcome = "miss";
      this.misses += 1;
      (this.hitMarker.material as THREE.MeshBasicMaterial).color.setHex(0xef5350);
      this.audio.retry();
      if (!reachedLine) this.ctx.setHint(L("Lite kort! Slå lite hårdare nästa gång!", "A bit short! Hit it harder next time!"));
      else this.ctx.setHint(y > GOAL_H ? L("Över ribban! Lite lägre nästa gång!", "Over the bar! Keep it lower next time!") : L("Utanför stolpen! Sikta närmare mål!", "Wide of the post! Aim closer to goal!"));
    }

    kidsResult(this.lastOutcome === "goal" ? "hit" : "miss", kidsScreenOf(this.ball.position, this.camera), this.lastOutcome === "goal" ? "MÅL!" : undefined);
    if (this.lastStats) {
      this.lastStats = { ...this.lastStats, scoreValue: this.goals + " / " + this.kicks };
      this.ctx.showStats(this.lastStats);
    }
    // The penalty counts in the cup, and the other team takes theirs; a match won pays coins, the cup more
    const cup = this.cup.kick(outcome === "goal", isKidsMode());
    this.scoreboard.show(this.cup);
    this.scoreboard.group.visible = !isKidsMode();
    if (cup.kind === "match-won") this.ctx.reward?.({ coins: 3 });
    else if (cup.kind === "champion") {
      this.ctx.reward?.({ coins: 10 });
      this.audio.cheer();
      this.crowdCheer = 2.4;
      this.crowd?.triggerCheer();
      this.fx.burstConfetti(new THREE.Vector3(0, GOAL_H, GOAL_Z), 90);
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
    this.crowd?.update(dt);
    this.atmosphere?.update(dt);
    const diveAmt = this.phase === "flight" || this.phase === "resolve" ? clamp(Math.abs(this.keeperX) / 1.8, 0, 1) : 0;
    this.keeperRig.update(dt, { clock: this.clock, diveDir: this.keeperDiveDir, diveAmount: diveAmt });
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
        const ax = clamp((2 * (this.assistTargetX - projX)) / (tRem * tRem), -160, 160);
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
      this.roll?.follow(this.ballState, step, dt);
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
      this.ballShadow.position.set(bp.x, 0.015, bp.z);
      const shadowScale = clamp(1.0 - bp.y * 0.12, 0.35, 1.0);
      this.ballShadow.scale.setScalar(shadowScale);
      this.trail.push(bp.x, bp.y, bp.z);

      // Goalkeeper dives smoothly
      this.keeperX += (this.keeperTargetX - this.keeperX) * Math.min(1, dt * 6.5);
      this.keeper.position.x = this.keeperX;
      // Dive rotation handled smoothly by keeperRig.update()

      const distFromTee = Math.hypot(bp.x, bp.z);
      const followBlend = this.followTracker.step(dt, distFromTee);
      const targetCam = new THREE.Vector3(0, CAMERA_READY_Y, CAMERA_READY_Z).lerp(
        new THREE.Vector3(bp.x * 0.28, 1.55, Math.max(GOAL_Z + 8.5, bp.z + 4.0)),
        followBlend,
      );
      this.camera.position.lerp(targetCam, 1 - Math.exp(-5 * dt));
      this.camLook.lerp(
        new THREE.Vector3(bp.x * 0.55, Math.max(CAMERA_LOOK_Y, bp.y * 0.65), Math.min(bp.z - 2, GOAL_Z)),
        1 - Math.exp(-7 * dt),
      );
      this.camera.lookAt(this.camLook);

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
            left: L("Fortsätt skjuta", "Keep shooting"),
            right: t("common.menu"),
            prompt: this.goals + L(" mål på ", " goals from ") + this.kicks + L(" straffar! Vänster = fortsätt · Höger = meny", " penalties! Left = continue · Right = menu"),
            onLeft: () => this.continueShooting(),
            onRight: () => this.ctx.enterWorld(),
            onStraightDouble: () => this.ctx.enterWorld(),
          });
        } else {
          this.ctx.setHint(isKidsMode() ? L(`⚽ Gör mål! ${this.cup.kickNumber}/5`, `⚽ Score! ${this.cup.kickNumber}/5`) : this.cup.line(getLocale() === "sv"));
        }
      }
    }
  }

  render(renderer: THREE.WebGLRenderer): void {
    this.aaa.ensure(renderer);
    const off = this.shake.offset;
    this.camera.position.add(off);
    kidsTarget(new THREE.Vector3(0, 1.25, GOAL_Z), this.camera, undefined, renderer.domElement);
    renderer.render(this.scene, this.camera);
    this.camera.position.sub(off);
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(height, 1);
    this.camera.updateProjectionMatrix();
  }

  getHqFrame(): HqFrame {
    const bp = this.ball.position;
    const cp = this.camera.position;
    const lp = this.camLook;
    const kp = this.keeper.position;
    const kr = this.keeper.rotation;
    const mgProps: HqMgProp[] = [
      { id: "keeper", x: kp.x, y: kp.y, z: kp.z, rx: kr.x, ry: kr.y, rz: kr.z, visible: true, state: this.phase },
      { id: "ring_0", x: -2.4, y: 1.95, z: GOAL_Z + 0.08, visible: true, state: "active" },
      { id: "ring_1", x: 0.0, y: 1.35, z: GOAL_Z + 0.08, visible: true, state: "active" },
      { id: "ring_2", x: 2.4, y: 1.95, z: GOAL_Z + 0.08, visible: true, state: "active" },
    ];
    return {
      t: performance.now() * 0.001,
      ball: [bp.x, bp.y, bp.z],
      ballR: 0.11,
      flying: this.phase === "flight",
      cam: [cp.x, cp.y, cp.z],
      look: [lp.x, lp.y, lp.z],
      fov: this.camera.fov,
      wind: [0, 0],
      title: "Målskott",
      info: "",
      toPin: Math.abs(GOAL_Z),
      shot: "",
      callout: "",
      over: false,
      course: "goal-shots",
      mgProps,
    };
  }

  dispose(): void {
    this.atmosphere?.dispose();
    this.atmosphere = null;
    this.aaa.dispose();
    this.fx.dispose();
    this.trail.dispose();
    this.scoreboard.dispose();
    this.trophies?.dispose();
    this.crowd?.dispose();
    this.crowd = null;
    disposeObject3D(this.scene);
  }
}
