// ============================================================================
// Bullseye on a practice ground (the rules are in targetGames.ts): rings on the
// ground. A player's first ball sets how far out their target stands; the next
// five are played at it. The tee stands on a hill above the range, so that the
// rings are seen from above, and a sign over the flag says how far away and how
// far below the tee the target lies.
//
// What it looks like (the range, the paint on the turf, the light) is
// bullseyeRange.ts and the courses' photoreal renderer; this file is the game.
//
// Turns pass through the shared party (core/party.ts): the game asks it whose
// ball this was. Everything is said on the screen with the shared hint line and
// stats panel, so the game frame, the players' coins and the narrator work as
// in every other game.
// ============================================================================
import * as THREE from "three";
import { L } from "../../i18n/index";
import { isKidsMode } from "../../core/playerProfile";
import type { BallReadyEvent, ShotEvent } from "../../core/events";
import { clamp } from "../../core/events";
import { FOLLOW_PRESETS, FollowTracker } from "../../core/followCamera";
import { getParty } from "../../core/party";
import { createBallState, GRAVITY, stepBall, type BallState } from "../../physics/golfBall";
import { RANGE_GRAVITY, stepRangeBall } from "../../physics/rangeFlight";
import { launchFromShot } from "../../physics/launch";
import { planToRest, type RollToRest } from "../../physics/clickShot";
import { groundUnderPointer, type ClickSpot } from "../shared/clickPoint";
import { AaaFxSystem, CameraShake } from "../shared/aaaVisuals";
import { createGolfTee, createRealGolfBall, disposeObject3D, fitGolfBallToView } from "../shared/golfBallMesh";
import { buildFindBoard, type FindBoard } from "../shared/findBoard";
import type { GameMode, ModeContext } from "../types";
import type { HqFrame, HqSource } from "../fantasy/course/hq/hqHole";
import { buildMiniGameHqHole } from "../shared/hqMiniGame";
import { drawPinBeaconCanvas } from "../fantasy/course/photorealTextures";
import { REALISTIC_OVERLAY_LAYER, realisticOverlays } from "../fantasy/course/realistic/renderPipeline";
import { RealisticSceneController } from "../fantasy/course/realistic/sceneController";
import { realisticView } from "../fantasy/course/realistic/viewState";
import { ShotTracer3D } from "../fantasy/course/shotTracer";
import { BULLSEYE_THEME, buildBullseyeRange, bullseyeGround, bullseyeWater, type BullseyeRange } from "./bullseyeRange";
import { BULLSEYE_BALLS, bullseyeBall, bullseyeScale, newBullseyePlayer, type BullseyePlayer } from "./targetGames";
import { kidsResult, kidsScreenOf } from "../../ui/kidsResult";
import { kidsTarget, kidsTargetScreen, kidsClearTarget } from "../../ui/kidsResult";
import { KidsToyStage } from "../shared/kidsToyStage";

type Phase = "ready" | "flight" | "show";

/** What flies up where a ball lies in a ring, the bullseye first (the rings' own colours). */
const RING_HEX = [0xffd23f, 0xe5383b, 0x2a7de1, 0x6f86b8, 0xf4f6f8];
/** Where the camera goes under the loading page: x, height over the ground, z, and the spot it looks at (x, z). */
const TOUR: readonly (readonly [number, number, number, number, number])[] = [
  [0, 2.9, 5.6, 0, -150],
  [0, 14, -100, 0, -150],
  [0, 5, -140, 0, -150],
  [30, 6, -120, 90, -150],
  [-30, 6, -120, -100, -186],
  [0, 8, -240, 0, -330],
];
/** ... and how many frames it stays at each (the widest shadow map is drawn every fourth). */
const TOUR_FRAMES = 4;
/** How far behind the ball and over it the camera follows (m), as on the courses. */
const CHASE_BACK_M = 10.5;
const CHASE_UP_M = 4.4;
/** How far down the range the trophy board stands. */
const TROPHIES_Z = -38;
/** ... and how high its posts lift it, so that it is seen over the brow of the hill (m). */
const TROPHIES_UP_M = 1.6;
/** The camera's angle, and the narrowest it goes for a target far away. */
const FOV_WIDE = 46;
const FOV_FAR = 36;
/** The sign over the flag, as it is drawn (px). */
const SIGN_W = 512;
const SIGN_H = 640;
/** ... and how much of the screen's height it takes. */
const SIGN_SCREEN = 0.175;
/** How long the result of a ball is shown before the next player is up (s). */
const SHOW_S = 2.4;
/** A ball that has not stopped by now is taken where it is (s). */
const FLIGHT_MAX_S = 24;
/** The ball's middle over the ground it lies on (m). */
const BALL_R = 0.04;
/** The top of the tee peg (m). */
const TEE_TOP_M = 0.082;
/** The ball is drawn this many times the size the courses draw it: it is looked for from across a room. */
const BALL_DRAWN = 1.45;
/** How much of the hill's pull a rolling ball feels: the grass on it is long enough to hold a ball, so a short shot stays short. */
const HILL_ROLL = 0.2;
/** How high a ball's middle is when it lies on the ground. */
function ballOn(x: number, z: number): number {
  return bullseyeGround(x, z) + BALL_R;
}

export class TargetGameMode implements GameMode, HqSource {
  readonly id = "bullseye";
  kidsStage: KidsToyStage | null = null;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(FOV_WIDE, 1, 0.25, 780);

  private readonly ctx: ModeContext;
  private readonly fx = new AaaFxSystem(180);
  /** The trophies the players have found, on a board to the left of the target. */
  private trophies: FindBoard | null = null;
  private readonly shake = new CameraShake();
  private readonly range: BullseyeRange = buildBullseyeRange();
  /** The courses' photoreal renderer: its sky, sun, shadows, haze and camera (none where nothing is drawn: the tests). */
  private readonly realistic = typeof Image === "undefined" ? null : new RealisticSceneController(this.scene, this.camera);
  private readonly ball = createRealGolfBall();
  private readonly tee = createGolfTee(TEE_TOP_M - 0.012);
  private readonly tracer = new ShotTracer3D(0xffd23f);
  private readonly flown: THREE.Vector3[] = [];
  /** The camera's way with a shot, the same as on the courses: it stays and sees the ball struck, then goes after it. */
  private readonly follow = new FollowTracker(FOLLOW_PRESETS.course);
  private shotHeading = 0;
  /** What is shown under the loading page (see warmUp): frames drawn so far, and when the woods were in. */
  private tour: { frame: number; grownAt: number } | null = null;
  private touring = false;
  private toured = false;
  private phase: Phase = "ready";
  private state: BallState | null = null;
  private roll: RollToRest | null = null;
  private clock = 0;
  private flightT = 0;
  private showT = 0;
  private shooter = 0;
  private kidsMissStreak: number[] = [];
  private shotSpeedMs = 0;
  private shotAngleDeg = 0;
  /** Flat-ground carry of the launch, the same figure a launch monitor calls carry. */
  private shotCarryM = 0;
  private measured = false;
  /** Hardware shots fly on a flat fairway, then are drawn on the hill at the same distance. */
  private flatFlight = false;
  private readonly flightAcc = { x: 0, y: 0, z: 0 };
  private readonly flatNormal = { x: 0, y: 1, z: 0 };
  private readonly camPos = new THREE.Vector3(0, 2.9, 5.6);
  private readonly camLook = new THREE.Vector3(0, bullseyeGround(0, -150) - 3, -150);
  private readonly tmp = new THREE.Vector3();

  private readonly players: BullseyePlayer[] = [0, 1, 2, 3].map(() => (() => { const pl = newBullseyePlayer(); if (isKidsMode()) pl.targetM = 60; return pl; })());
  private ringsAtM = 0;
  /** Seconds left of the look at the target from above, before the camera comes down behind the ball. */
  private overviewT = 0;
  /** The sign over the flag: how far away the target is, and how far below the tee. */
  private sign: THREE.Sprite | null = null;
  private signCanvas: HTMLCanvasElement | null = null;

  constructor(ctx: ModeContext) {
    this.ctx = ctx;
    this.scene.add(this.range.group, this.ball, this.tee, this.tracer.group, this.fx.group);
    // a summer's day with the sun behind the player's shoulder: the rings are lit, and trees and banks have form
    const look = this.realistic;
    if (look) {
      look.setTheme(BULLSEYE_THEME);
      look.setTimeOfDay("day");
      look.setEnabled(true, []);
      look.setSunFromHeading(0, 2.2);
      // (the haze lies in the valleys, and this range is one: from up here the thin veil of a level hole was a fog)
      look.frame.fogDensity = 0.00016;
      look.frame.exposure *= 0.76;
    }
    this.tee.scale.set(0.62, 1, 0.62);
    this.buildSign();
    this.trophies = buildFindBoard("trophies", { width: 5 });
    if (this.trophies) {
      this.trophies.group.position.set(-14, bullseyeGround(-14, TROPHIES_Z) + TROPHIES_UP_M, TROPHIES_Z);
      const legMat = new THREE.MeshStandardMaterial({ color: 0x6b4526, roughness: 0.82 });
      for (const sx of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, TROPHIES_UP_M + 1.4, 10), legMat);
        leg.position.set(sx * 1.9, 0.5 - (TROPHIES_UP_M + 0.4) / 2, -0.06);
        this.trophies.group.add(leg);
      }
      this.trophies.group.rotation.y = 0.3;
      this.scene.add(this.trophies.group);
    }
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
    this.resetBall();
  }

  /** The sign over the flag; the same size on the screen however far away the target is. */
  private buildSign(): void {
    if (typeof document === "undefined") return;
    const canvas = document.createElement("canvas");
    canvas.width = SIGN_W;
    canvas.height = SIGN_H;
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    const sign = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false, sizeAttenuation: false }));
    sign.center.set(0.5, 0);
    // (drawn over the finished picture, as the courses' distance board is: behind no haze)
    sign.layers.set(REALISTIC_OVERLAY_LAYER);
    sign.frustumCulled = false;
    realisticOverlays.add(sign);
    sign.renderOrder = 20;
    sign.visible = false;
    this.signCanvas = canvas;
    this.sign = sign;
    this.scene.add(sign);
  }

  /** Writes the distance and the height difference on the sign: the board the courses have over their pins. */
  private writeSign(targetM: number): void {
    if (!this.sign || !this.signCanvas) return;
    const below = Math.round(-bullseyeGround(0, -targetM));
    drawPinBeaconCanvas(this.signCanvas, `${Math.round(targetM)}m`, -1, `${below}m`, "#ffd23f", false);
    const map = this.sign.material.map;
    if (map) map.needsUpdate = true;
  }

  /** The target is put where the player who is up has theirs (or put away until their first ball has set it). */
  private showTargetFor(seat: number): void {
    const p = this.players[seat];
    this.range.setTarget(p.targetM);
    if (p.targetM === null) {
      this.ringsAtM = 0;
      return;
    }
    this.writeSign(p.targetM);
    this.sign?.position.copy(this.range.flagTop);
    // a target that has just been put out (or is another player's) is first shown from above
    if (this.ringsAtM !== p.targetM) this.overviewT = 2.6;
    this.ringsAtM = p.targetM;
  }

  // -------------------------------------------------------------------------
  // Playing
  // -------------------------------------------------------------------------

  start(): void {
    this.restart();
  }

  restart(): void {
    for (let i = 0; i < 4; i++) this.players[i] = (() => { const pl = newBullseyePlayer(); if (isKidsMode()) pl.targetM = 60; return pl; })();
    this.ctx.showResults(false);
    this.ctx.showStats(null);
    this.ctx.setChoice(null);
    this.phase = "ready";
    this.resetBall();
    this.announce();
  }

  private resetBall(): void {
    this.state = null;
    this.flatFlight = false;
    this.ball.position.set(0, TEE_TOP_M, 0);
    this.tee.visible = true;
    this.tracer.clear();
    this.flown.length = 0;
    this.showTargetFor(getParty().active);
  }

  /** What the player who is up is to do, on the hint line. */
  private announce(): void {
    const party = getParty();
    const who = party.count > 1 ? (party.players[party.active]?.name ?? "") + ": " : "";
    const p = this.players[party.active];
    if (p.targetM === null) this.ctx.setHint(who + L("🎯 Slå ut tavlan!", "🎯 Hit the target!"));
    else this.ctx.setHint(isKidsMode() ? L("🎯 Träffa tavlan!", "🎯 Hit the target!") : who + L("Träffa tavlan " + Math.round(p.targetM) + " m bort · boll " + (p.balls + 1) + " av " + BULLSEYE_BALLS, "Hit the target " + Math.round(p.targetM) + " m out · ball " + (p.balls + 1) + " of " + BULLSEYE_BALLS));
  }

  gates(): { ready: boolean; shot: boolean } {
    return { ready: true, shot: this.phase === "ready" };
  }

  onBallReady(_event: BallReadyEvent): void {
    if (this.phase === "ready") this.announce();
  }

  onImpact(): void {
    if (this.phase === "ready") this.ctx.audio.whoosh();
  }

  /** Shift + click: the ball is played to the spot under the mouse. */
  clickTarget(event: PointerEvent): ClickSpot | null {
    if (this.phase !== "ready") return null;
    if (isKidsMode() && this.kidsStage) {
      const target = this.players[this.shooter]?.targetM ?? 60;
      if (this.kidsStage.contains(event)) return { x: 0, y: ballOn(0, -target), z: -target };
      const dx = (event.clientX / Math.max(1, window.innerWidth) - .5) * 2;
      return { x: dx * 28, y: ballOn(dx * 28, -target), z: -target };
    }
    // Pick the ground that is drawn, not a surface one ball radius above it.
    const spot = groundUnderPointer(event, this.camera, { x: 0, z: 0 }, { ground: bullseyeGround, reach: 280, scene: this.scene });
    return { x: spot.x, y: ballOn(spot.x, spot.z), z: spot.z };
  }

  onShot(event: ShotEvent): void {
    if (this.phase !== "ready") return;
    // (the shared party has already counted this swing: its shooter is whose ball this is)
    this.shooter = getParty().shooter;
    const click = event.landAt ? planToRest({ x: 0, y: TEE_TOP_M + BALL_R, z: 0 }, event.landAt, { groundAt: ballOn }) : null;
    this.roll = click?.roll ?? null;
    const launch = click?.launch ?? launchFromShot(event);
    this.measured = event.ballSpeedMs !== undefined;
    this.shotSpeedMs = launch.ballSpeedMs;
    this.shotAngleDeg = (launch.launchAngle * 180) / Math.PI;
    this.shotCarryM = 0;
    this.flatFlight = click === null;
    this.tee.visible = false;
    this.ctx.audio.hit(clamp(launch.ballSpeedMs / 60, 0.3, 1));
    this.fx.burstTurfDivots(this.tmp.set(0, 0.05, -0.1), 8);
    // A measured shot flies as on a flat range, so carry and total match the launch monitor.
    // A click is still played onto the hill, to the spot that was picked.
    this.state = click?.ball ?? createBallState({ x: 0, y: TEE_TOP_M + BALL_R, z: 0 }, launch.ballSpeedMs, launch.launchAngle, launch.direction, launch.backspinRpm, launch.sidespinRpm);
    this.flightT = 0;
    this.shotHeading = launch.direction;
    this.follow.reset();
    this.phase = "flight";
  }

  update(dt: number): void {
    const step = Math.min(dt, 0.05);
    this.clock += step;
    this.fx.update(step);
    this.shake.update(step);
    this.range.update(this.clock);
    if (this.phase === "flight" && this.state) {
      const res = this.flatFlight ? this.stepFlat(this.state, step) : this.stepOverHill(this.state, step);
      this.flightT += step;
      if (res.bounced && this.shotCarryM <= 0) this.shotCarryM = Math.hypot(this.state.pos.x, this.state.pos.z);
      this.moveBall();
      if (res.bounced) {
        this.ctx.audio.bounce(0.5);
        this.fx.burstTurfDivots(this.tmp.set(this.state.pos.x, this.ball.position.y, this.state.pos.z), 10);
      }
      const water = bullseyeWater(this.state.pos.x, this.state.pos.z);
      const inWater = water !== null && (this.flatFlight ? !this.state.airborne : this.state.pos.y < water);
      if (inWater && water !== null) {
        // into the pond: that is where the ball stays
        this.fx.burstIceSpray(this.tmp.set(this.state.pos.x, water, this.state.pos.z), 0, 0, 30);
        this.state.pos.y = water - 0.3;
        this.state.airborne = false;
        this.moveBall();
        this.resolveBullseye(-this.state.pos.z, this.state.pos.x);
      } else if (res.stopped || this.flightT > FLIGHT_MAX_S) this.resolveBullseye(-this.state.pos.z, this.state.pos.x);
    } else if (this.phase === "show") {
      this.showT -= step;
      if (this.showT <= 0) {
        this.phase = "ready";
        this.resetBall();
        this.announce();
      }
    }
    // (the loading page was taken away before the round was done)
    if (this.tour && !this.touring) this.endTour();
    this.touring = false;
    this.placeCamera(step);
  }

  /** Flat fairway flight, the same turf the golf courses use. */
  private stepFlat(state: BallState, dt: number): { bounced: boolean; stopped: boolean } {
    const steps = Math.max(1, Math.ceil(dt / (1 / 240)));
    const h = dt / steps;
    const groundY = TEE_TOP_M + BALL_R;
    let bounced = false;
    for (let i = 0; i < steps; i++) {
      const res = stepRangeBall(state, h, groundY, RANGE_GRAVITY, this.flightAcc, this.flatNormal);
      bounced = bounced || res.bounced;
      if (res.stopped) return { bounced, stopped: true };
    }
    return { bounced, stopped: false };
  }

  /** The ball's flight, bounce and roll over ground that falls away: in short steps, each over the ground right under it. */
  private stepOverHill(state: BallState, dt: number): { bounced: boolean; stopped: boolean } {
    const steps = Math.max(1, Math.ceil(dt / 0.008));
    const h = dt / steps;
    let bounced = false;
    for (let i = 0; i < steps; i++) {
      const res = stepBall(state, h, ballOn(state.pos.x, state.pos.z));
      this.roll?.follow(state, res, h);
      bounced = bounced || res.bounced;
      if (res.stopped) return { bounced, stopped: true };
      if (state.airborne) continue;
      const { x, z } = state.pos;
      // (a ball that rolls out over the brow of the bank is in the air until it comes down on it)
      if (state.pos.y - ballOn(x, z) > 0.12) state.airborne = true;
      else if (!this.roll) {
        const pull = (GRAVITY * HILL_ROLL * h) / 0.5;
        state.vel.x -= (bullseyeGround(x + 0.25, z) - bullseyeGround(x - 0.25, z)) * pull;
        state.vel.z -= (bullseyeGround(x, z + 0.25) - bullseyeGround(x, z - 0.25)) * pull;
      }
    }
    return { bounced, stopped: false };
  }

  private moveBall(): void {
    if (!this.state) return;
    const p = this.state.pos;
    // (the foot of the ball: render() sizes it for the camera and stands it on this)
    const footY = this.flatFlight ? bullseyeGround(p.x, p.z) + Math.max(0, p.y - (TEE_TOP_M + BALL_R)) : p.y - BALL_R;
    this.ball.position.set(p.x, footY, p.z);
    this.ball.rotation.x -= 0.3;
    // (its line is made anew each time it grows: by the metre, not in every frame)
    const last = this.flown[this.flown.length - 1];
    const step = this.flown.length < 24 ? 0.5 : 1.6;
    const y = footY + BALL_R;
    if (last && Math.hypot(p.x - last.x, y - last.y, p.z - last.z) < step) return;
    this.flown.push(new THREE.Vector3(p.x, y, p.z));
    if (this.flown.length > 2) this.tracer.updatePoints(this.flown);
  }

  private stats(totalM: number): void {
    const total = this.players.reduce((a, p) => a + p.points, 0);
    this.ctx.showStats({
      shotLabel: L("Träff", "Result"),
      measured: this.measured,
      distanceM: Math.round(this.shotCarryM > 0 ? this.shotCarryM : totalM),
      totalM: Math.round(totalM),
      ballSpeedMs: this.shotSpeedMs,
      launchAngleDeg: this.shotAngleDeg,
      scoreLabel: L("Poäng", "Points"),
      scoreValue: String(total),
    });
  }

  private resolveBullseye(forwardM: number, sideM: number): void {
    const p = this.players[this.shooter];
    let adjF = forwardM;
    let adjS = sideM;
    const prevStreak = this.kidsMissStreak[this.shooter] ?? 0;
    if (p.targetM !== null && isKidsMode() && prevStreak >= 2) {
      const dx = adjF - p.targetM;
      const dist = Math.hypot(dx, adjS);
      const maxRing = 14 * bullseyeScale(p.targetM);
      if (dist > maxRing) {
        const pull = (9.5 * bullseyeScale(p.targetM)) / Math.max(0.001, dist);
        adjF = p.targetM + dx * pull;
        adjS = adjS * pull;
      }
    }
    const res = bullseyeBall(p, adjF, adjS);
    if (res.kind === "set" || res.points > 0) this.kidsMissStreak[this.shooter] = 0;
    else this.kidsMissStreak[this.shooter] = prevStreak + 1;
    const at = this.tmp.set(sideM, bullseyeGround(sideM, -forwardM) + 0.15, -forwardM).clone();
    if (res.kind === "set") {
      this.showTargetFor(this.shooter);
      this.ctx.audio.choose();
      this.fx.spawnShockwave(at, 0xffd23f, 19 * bullseyeScale(res.targetM));
      this.ctx.setHint(L(`Din måltavla står ${Math.round(res.targetM)} m bort. Nu gäller det att göra om det!`, `Your target stands ${Math.round(res.targetM)} m out. Now do it again!`));
    } else if (res.points > 0) {
      this.fx.spawnShockwave(at, RING_HEX[res.ring], 4.5);
      this.fx.burstSparks(at, RING_HEX[res.ring], 26);
      if (res.ring === 0) {
        this.ctx.audio.treasureOpen();
        this.fx.burstConfetti(at.clone().setY(at.y + 1.5), 60);
        this.shake.kick(0.5);
      } else {
        this.ctx.audio.cheer();
      }
      const name = res.ring === 0 ? L("MITT I PRICK!", "BULLSEYE!") : L(`Ring ${res.ring + 1}!`, `Ring ${res.ring + 1}!`);
      this.ctx.setHint(`${name} +${res.points} ${L("poäng", "points")} · ${res.missM.toFixed(1)} m ${L("från mitten", "from the middle")}` + (res.roundOver ? L(" · Ny tavla nästa gång!", " · A new target next time!") : ""));
    } else {
      this.ctx.audio.retry();
      this.fx.spawnShockwave(at, 0xffffff, 2.2);
      this.ctx.setHint(L(`Utanför tavlan, ${res.missM.toFixed(1)} m från mitten.`, `Off the target, ${res.missM.toFixed(1)} m from the middle.`) + (res.roundOver ? L(" Ny tavla nästa gång!", " A new target next time!") : ""));
    }
    if (res.kind !== "set") kidsResult(res.points > 0 ? "hit" : "miss", kidsScreenOf(at, this.camera), undefined);
    this.stats(Math.hypot(forwardM, sideM));
    this.phase = "show";
    this.showT = SHOW_S;
  }

  // -------------------------------------------------------------------------
  // The camera
  // -------------------------------------------------------------------------

  /** The camera's angle on the tee: a far target is brought a little closer. */
  private teeFov(): number {
    return clamp(FOV_WIDE - ((this.ringsAtM > 0 ? this.ringsAtM : 150) - 60) * 0.085, FOV_FAR, FOV_WIDE);
  }

  private placeCamera(dt: number): void {
    const want = this.tmp;
    let fov = FOV_WIDE;
    if (this.phase !== "ready" && this.state) {
      // As on the courses: the camera stays behind the tee and sees the ball struck and climb, its eye
      // on it all the while, and then goes after it, behind it and above it.
      const { x, z } = this.state.pos;
      // Measured shots are simulated on flat ground but drawn on the falling range.
      // Follow the ball where it is drawn, not its flat simulation height.
      const y = this.flatFlight ? this.ball.position.y + BALL_R : this.state.pos.y;
      const out = Math.hypot(x, z);
      const blend = this.follow.step(dt, out);
      const dx = Math.sin(this.shotHeading);
      const dz = -Math.cos(this.shotHeading);
      // (once the ball lies still the camera rises, to show where among the rings it is)
      const landed = this.phase === "show";
      const back = landed ? CHASE_BACK_M + out * 0.07 : CHASE_BACK_M;
      const up = landed ? CHASE_UP_M + 1.6 + out * 0.085 : CHASE_UP_M;
      fov = this.teeFov() + (FOV_WIDE - this.teeFov()) * blend;
      want.set(x - dx * back, y + up, z - dz * back);
      want.x *= blend;
      want.y = 2.9 + (want.y - 2.9) * blend;
      want.z = 5.6 + (want.z - 5.6) * blend;
      if (landed && isKidsMode() && this.ringsAtM > 0) {
        // kids: once the ball lies still the camera goes back over the target from above and behind,
        // so the rings and the spot where the ball landed are both in view (never a close-up of grass)
        const at = this.ringsAtM;
        const k = bullseyeScale(at);
        const ground = bullseyeGround(0, -at);
        const far = Math.max(0, Math.hypot(x, z + at) - 14 * k);
        const camZ = -at + (40 + far * 0.9) * k;
        want.set(x * 0.3, Math.max(ground + (20 + far * 0.6) * k, bullseyeGround(x * 0.3, camZ) + 6), camZ);
        this.camPos.lerp(want, 1 - Math.exp(-2.4 * dt));
        want.set(x * 0.3, ground + 0.5, -at + (z + at) * 0.3);
        this.camLook.lerp(want, 1 - Math.exp(-3.2 * dt));
        fov = FOV_WIDE;
      } else {
        this.camPos.lerp(want, 1 - Math.exp(-(landed ? 2.6 : 5.5) * dt));
        this.camLook.lerp(want.set(x, y, z), 1 - Math.exp(-13 * dt));
      }
    } else {
      const at = this.ringsAtM > 0 ? this.ringsAtM : 150;
      const ground = bullseyeGround(0, -at);
      this.overviewT = Math.max(0, this.overviewT - dt);
      if (this.overviewT > 0 && this.ringsAtM > 0) {
        // from above and in front of the target: the rings and what they are worth, read at a glance
        const k = bullseyeScale(at);
        const camZ = -at + 46 * k;
        want.set(0, Math.max(ground + 16 * k, bullseyeGround(0, camZ) + 6 * k), camZ);
        this.camPos.lerp(want, 1 - Math.exp(-3.2 * dt));
        want.set(0, ground + 1.5, -at - 6 * k);
        this.camLook.lerp(want, 1 - Math.exp(-4 * dt));
      } else {
        // behind the ball on the hill, looking down on the target; a far one is brought a little closer
        fov = this.teeFov();
        // (and for one close by it stands higher, to see down over the brow of the bank)
        want.set(0, 2.9 + 2.6 * clamp((50 - at) / 35, 0, 1), 5.6);
        this.camPos.lerp(want, 1 - Math.exp(-2.6 * dt));
        // (a far target sits a little above the middle of the picture, with the ball in view below it; one close by a little under it)
        want.set(0, ground + 2.8 * clamp((50 - at) / 35, 0, 1) - Math.max(0, at - 50) * 0.042, -at);
        this.camLook.lerp(want, 1 - Math.exp(-3.4 * dt));
      }
    }
    // (on the way over the hill the camera never goes into it)
    this.camPos.y = Math.max(this.camPos.y, bullseyeGround(this.camPos.x, this.camPos.z) + 1.4);
    if (Math.abs(this.camera.fov - fov) > 0.01) {
      this.camera.fov += (fov - this.camera.fov) * (1 - Math.exp(-3 * dt));
      this.camera.updateProjectionMatrix();
    }
    if (this.sign) {
      // (put away when the camera follows a ball in to the target: it has said what it had to)
      this.sign.visible = this.ringsAtM > 0 && (this.phase === "ready" || this.camPos.distanceTo(this.sign.position) > 70);
      const h = SIGN_SCREEN * 2 * Math.tan((this.camera.fov * Math.PI) / 360);
      this.sign.scale.set((h * SIGN_W) / SIGN_H, h, 1);
    }
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
    if (this.tour) this.placeTourCamera(this.tour.frame);
  }

  // -------------------------------------------------------------------------
  // Under the loading page
  // -------------------------------------------------------------------------

  /**
   * Everything the game will show is drawn once before the page is taken away: the trees near at hand
   * and far off, the flag and the paint, the sign, the ball's line, and what flies up where it lands.
   * Whatever is drawn for the first time in the middle of play stops the picture while it is compiled.
   */
  warmUp(): boolean {
    // Kids draw the toy stage, so the realistic range tour must not hold the loading page.
    if (isKidsMode()) return false;
    if (!this.realistic || this.toured) return false;
    this.tour ??= { frame: 0, grownAt: 0 };
    this.touring = true;
    const tour = this.tour;
    if (this.range.growing()) return true;
    const now = performance.now();
    if (tour.grownAt === 0) tour.grownAt = now;
    // (the sun's shadows look for new materials twice a second, and those are then compiled again)
    if (now - tour.grownAt < 650) return true;
    if (tour.frame === 0) {
      this.range.setTarget(150);
      this.writeSign(150);
      this.sign?.position.copy(this.range.flagTop);
      this.tracer.updatePoints([0, 20, 40, 60].map((d) => new THREE.Vector3(0, 6, -d)));
      const at = new THREE.Vector3(0, bullseyeGround(0, -150) + 0.5, -150);
      this.fx.spawnShockwave(at, 0xffffff, 6);
      this.fx.burstSparks(at, 0xffffff, 6);
      this.fx.burstConfetti(at, 6);
      this.fx.burstTurfDivots(at, 4);
      this.fx.burstIceSpray(at, 0, 0, 4);
    }
    tour.frame += 1;
    if (tour.frame < TOUR.length * TOUR_FRAMES) return true;
    this.toured = true;
    this.endTour();
    return false;
  }

  /** All is put back as it was. */
  private endTour(): void {
    this.tour = null;
    this.fx.update(10);
    this.resetBall();
  }

  private placeTourCamera(frame: number): void {
    const [x, up, z, atX, atZ] = TOUR[Math.min(TOUR.length - 1, Math.floor(frame / TOUR_FRAMES))];
    this.camera.position.set(x, bullseyeGround(x, z) + up, z);
    this.camera.lookAt(atX, bullseyeGround(atX, atZ) + 1, atZ);
    if (this.sign) this.sign.visible = true;
  }

  render(renderer: THREE.WebGLRenderer): void {
    if (isKidsMode()) {
      if (!this.kidsStage) this.kidsStage = new KidsToyStage("bullseye");
      let flight: number | null = null;
      let miss = 0;
      if (this.phase === "flight" && this.state) {
        const target = this.players[this.shooter]?.targetM ?? 60;
        flight = THREE.MathUtils.clamp(this.flightT / 1.6, 0, 1);
        miss = THREE.MathUtils.clamp(this.state.pos.x / 30, -.4, .4);
        void target;
      }
      const ready = this.phase === "ready";
      this.kidsStage.render(renderer, this.camera.aspect, { ready, flight, miss, hero: true });
      if (ready) {
        const aim = this.kidsStage.target();
        kidsTargetScreen(aim, aim.r * 2.2);
      } else kidsClearTarget();
      return;
    }
    const off = this.shake.offset;
    this.camera.position.add(off);
    // the drawn ball: a real one, or the least the camera can show, with its foot where the ball stands
    const foot = this.ball.position.clone();
    const radius = fitGolfBallToView(this.ball, this.camera, foot, renderer.domElement?.height || undefined) * BALL_DRAWN;
    this.ball.scale.multiplyScalar(BALL_DRAWN);
    this.ball.position.y = foot.y + radius;
    realisticView.wind = 0.45;
    realisticView.windDir.set(0.9, -0.44);
    this.realistic?.setBall(this.ball.position, radius, this.phase !== "flight");
    this.realistic?.render(renderer);
    {
      const tp = this.players[this.shooter]?.targetM;
      if (tp !== null && tp !== undefined) kidsTarget(new THREE.Vector3(this.range.flagTop.x, this.range.flagTop.y - 3.1, this.range.flagTop.z), this.camera, undefined, renderer.domElement);
    }
    this.ball.position.copy(foot);
    this.camera.position.sub(off);
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(height, 1);
    // the trophy board stands out at the side of the picture, on a wide screen and a narrow one
    if (this.trophies) {
      const x = -clamp(this.camera.aspect * 9.8, 14, 18);
      this.trophies.group.position.set(x, bullseyeGround(x, TROPHIES_Z) + TROPHIES_UP_M, TROPHIES_Z);
    }
    this.camera.updateProjectionMatrix();
  }

  dispose(): void {
    this.kidsStage?.dispose();
    this.kidsStage = null;
    if (this.sign) realisticOverlays.delete(this.sign);
    this.realistic?.dispose();
    this.fx.dispose();
    this.tracer.dispose();
    this.range.dispose();
    this.trophies?.dispose();
    disposeObject3D(this.scene);
  }

  // Unreal HQ Integration (HqSource)
  hqKey(): string | null {
    // Bullseye keeps its original Three.js range inside the Unreal HQ window: the first shot sets the target
    // where the ball stops, and the next shots try to match it. Returning null means HQ does not draw over it
    // (the Unreal HqMiniGames scene showed fixed upright PTS targets and looked straight down into the grass).
    return null;
  }

  hqHole(): ArrayBuffer {
    return buildMiniGameHqHole("bullseye", this.hqKey()!);
  }

  hqFrame(): HqFrame {
    const bp = this.ball.position;
    const cp = this.camera.position;
    const lp = this.camLook;
    return {
      t: performance.now() * 0.001,
      ball: [bp.x, bp.y + 0.021335, bp.z],
      ballR: 0.021335,
      flying: this.phase === "flight",
      cam: [cp.x, cp.y, cp.z],
      look: [lp.x, lp.y, lp.z],
      fov: this.camera.fov,
      wind: [0, 0],
      title: "Bullseye",
      info: "",
      toPin: 150,
      shot: "",
      callout: "",
      over: false,
      course: "bullseye",
    };
  }
}
