import type { HqFrame, HqMgProp, HqSource } from "../fantasy/course/hq/hqHole";
import { buildMiniGameHqHole } from "../shared/hqMiniGame";
// Minigolf: nine holes, each with a piece of its own to get past, played with the putter (or any club:
// a full swing is held to what the course can take). The ball rolls by the rules in minigolf/physics.ts;
// this file is the round on screen: whose turn it is, the camera, the ball, the effects, the calls.
//
// The swing's own direction and ball speed are used as measured. The Barn levels are helped in the
// open: the camera is set up along a good line, so that straight ahead is right, and the shot may be
// turned and paced a little towards the best one near it.
import * as THREE from "three";
import { L, getLocale, onLocaleChange } from "../../i18n/index";
import { getProfileForgiveness } from "../../core/playerProfile";
import { getParty } from "../../core/party";
import type { ShotEvent } from "../../core/events";
import { launchFromShot } from "../../physics/launch";
import type { GameMode, ModeContext } from "../types";
import { onRoundSetupChange, playerAssistLevel, setRoundPlayer } from "../fantasy/course/roundSetup";
import type { AssistLevel } from "../fantasy/course/ballDynamics";
import { createGolfBall, disposeObject3D } from "../shared/golfBallMesh";
import { HOLES } from "./minigolf/holes";
import { SUNSHINE_HOLES, type CourseId } from "./minigolf/sunshine";
import {
  BALL_R,
  CUP,
  KIDS_CUP,
  MAX_SPEED,
  STEP,
  feltSpeed,
  goodLine,
  headingTo,
  inside,
  helped,
  newBall,
  nextTarget,
  stepBall,
  strike,
  tryShot,
  type Ball,
  type BallEvent,
  type Help,
  type Hole,
} from "./minigolf/physics";
import { coinsFor, leaders, newRound, nextUp, scoreName, shotEnded, toHole, type Round } from "./minigolf/round";
import { boundsOf } from "./minigolf/build";
import { laneEdge, prepareClickPutts, solveClickPutt } from "./minigolf/clickPutt";
const preparedPutts = new WeakSet<Hole>();
import { GROUND_Y, buildPark, type Park } from "./minigolf/park";
/** Minimum distance (m) between the Mini-Golf camera and any obstacle. */
const CAM_CLEAR = 1.2;
import { buildHoleStage, type HoleStage } from "./minigolf/stage";
import { MiniGolfHud, type HudPlayer } from "./minigolf/hud";
import { kidsRoundStarted, kidsResult, kidsScreenOf } from "../../ui/kidsResult";
import { kidsTarget } from "../../ui/kidsResult";

type Phase = "intro" | "aim" | "roll" | "after" | "over";

/** What each level of help may do to a shot: 1 nothing at all .. 5 a great deal. */
const HELP: Record<AssistLevel, Help> = {
  1: { turn: 0, pace: 0 },
  2: { turn: 0.035, pace: 0.08 },
  3: { turn: 0.045, pace: 0.1 },
  4: { turn: 0.13, pace: 0.25 },
  5: { turn: 0.32, pace: 0.5 },
};
const INTRO_S = 2.2;
const DOTS = 90;
const TRAIL_N = 28;
const SPARKS = 900;

const damp = (a: number, b: number, k: number, dt: number) => a + (b - a) * (1 - Math.exp(-k * dt));
const turnTo = (a: number, b: number) => a + (((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI);

export class MiniGolfMode implements GameMode, HqSource {
  readonly id = "mini-golf";
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.15, 400);
  private readonly camWant = new THREE.Vector3();
  private readonly camClear = new THREE.Vector3();
  private camClearInit = false;
  private ctx: ModeContext;
  private park: Park;
  private stage: HoleStage | null = null;
  private holes: readonly Hole[] = HOLES;
  /** asked for in the address (?mghole=N); used once */
  private startHole = 0;
  private hole: Hole = HOLES[0];
  private round: Round = newRound(1, HOLES.length);
  private players = 1;
  private hud: MiniGolfHud;

  private phase: Phase = "intro";
  private phaseT = 0;
  private time = 0;
  /** the hole's own clock: everything that moves goes by it, in whole steps */
  private clock = 0;
  private spare = 0;
  private ball: Ball;
  private from: [number, number] = [0, 0];
  private events: BallEvent[] = [];
  private heading = 0;
  private lead = 0;
  private wait = 1;

  private balls: THREE.Mesh[] = [];
  private ballRing: THREE.Mesh;
  private sink = 0;
  private trail: THREE.InstancedMesh;
  private trailPts: { x: number; y: number; z: number }[] = [];
  private trailAcc = 0;
  private missStreak: number[] = [0, 0, 0, 0];
  private dots: THREE.InstancedMesh;
  private dotAlpha = 0;
  private line: { x: number; y: number; z: number }[] = [];
  private lineAt = -1;
  private hover: { heading: number; speed: number; at: number } | null = null;

  private sparkGeo = new THREE.BufferGeometry();
  private sp = new Float32Array(SPARKS * 3);
  private sv = new Float32Array(SPARKS * 3);
  private sc = new Float32Array(SPARKS * 3);
  private sl = new Float32Array(SPARKS);
  private sm = new Float32Array(SPARKS).fill(1);
  private ss = new Float32Array(SPARKS);
  private sparkAt = 0;
  private tint = new THREE.Color();
  private sparkMat: THREE.ShaderMaterial;

  private look = new THREE.Vector3(0, 0, -5);
  private snap = true;
  private rollSound = 0;
  private seen = new Map<THREE.Object3D, number>();
  private unsubs: (() => void)[] = [];
  private v = new THREE.Vector3();
  private w = new THREE.Vector3();
  private q = new THREE.Quaternion();
  private m = new THREE.Matrix4();
  private ray = new THREE.Raycaster();
  /** With Shift held the line shows the putt a click would play; without it a click only turns the aim. */
  private onMove = (e: PointerEvent) => {
    const p = e.shiftKey ? this.pointerShot(e) : null;
    this.hover = p ? { ...p, at: this.time } : null;
  };
  private onLeave = () => (this.hover = null);
  private onKey = (e: KeyboardEvent) => {
    if (this.phase !== "aim" || (e.key !== "ArrowLeft" && e.key !== "ArrowRight") || e.metaKey || e.ctrlKey || e.altKey) return;
    if ((e.target as HTMLElement | null)?.closest?.("input, textarea, select")) return;
    e.preventDefault();
    this.turnAim(this.heading + (e.key === "ArrowLeft" ? -1 : 1) * THREE.MathUtils.degToRad(e.shiftKey ? 0.5 : 2));
  };

  constructor(ctx: ModeContext) {
    this.ctx = ctx;
    this.scene.userData.__aaaPost = { bloomStrength: 0.3, bloomRadius: 0.5, bloomThreshold: 0.95, vignetteStrength: 0.2, contrast: 1.05, saturation: 1.1, warmHighlights: 0.3, coolShadows: 0.2 };
    this.park = buildPark(this.scene, ctx.renderer);
    const params = new URLSearchParams(typeof location === "undefined" ? "" : location.search);
    const course: CourseId = params.get("mgcourse") === "sunshine" ? "sunshine" : "classic";
    if (course === "sunshine") this.holes = SUNSHINE_HOLES;
    this.startHole = THREE.MathUtils.clamp(Math.floor(Number(params.get("mghole")) || 1), 1, this.holes.length) - 1;
    this.hole = this.holes[this.startHole];
    this.ball = newBall(this.hole, 0, 0);
    for (let i = 0; i < 4; i++) {
      const b = createGolfBall(BALL_R);
      b.geometry.dispose();
      b.geometry = new THREE.SphereGeometry(BALL_R, 40, 28);
      const mat = b.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = 0.12;
      if (mat.bumpMap) mat.bumpScale = 1.6;
      b.visible = false;
      this.scene.add(b);
      this.balls.push(b);
    }
    this.ballRing = new THREE.Mesh(new THREE.RingGeometry(BALL_R * 1.6, BALL_R * 2, 48), new THREE.MeshBasicMaterial({ color: 0xffd84f, transparent: true, depthWrite: false, opacity: 0.8 }));
    this.ballRing.rotation.x = -Math.PI / 2;
    this.scene.add(this.ballRing);
    this.dots = new THREE.InstancedMesh(new THREE.CircleGeometry(0.068, 16), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false }), DOTS);
    this.dots.frustumCulled = false;
    this.dots.count = 0;
    this.scene.add(this.dots);
    this.trail = new THREE.InstancedMesh(new THREE.SphereGeometry(BALL_R * 0.62, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.52, depthWrite: false }), TRAIL_N);
    this.trail.frustumCulled = false;
    this.trail.count = 0;
    this.scene.add(this.trail);
    this.sparkGeo.setAttribute("position", new THREE.BufferAttribute(this.sp, 3));
    this.sparkGeo.setAttribute("aCol", new THREE.BufferAttribute(this.sc, 3));
    this.sparkGeo.setAttribute("aSize", new THREE.BufferAttribute(new Float32Array(SPARKS), 1));
    this.sparkMat = new THREE.ShaderMaterial({
      uniforms: { uPx: { value: 1000 } },
      transparent: true,
      depthWrite: false,
      vertexShader: "attribute vec3 aCol; attribute float aSize; uniform float uPx; varying vec3 vC; void main() { vC = aCol; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = aSize * uPx / -mv.z; gl_Position = projectionMatrix * mv; }",
      fragmentShader: "varying vec3 vC; void main() { float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; gl_FragColor = vec4(vC, smoothstep(0.5, 0.38, d));\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n }",
    });
    const pts = new THREE.Points(this.sparkGeo, this.sparkMat);
    pts.frustumCulled = false;
    pts.renderOrder = 5;
    this.scene.add(pts);
    this.hud = new MiniGolfHud({
      onHole: (i) => this.goTo(i),
      onLevel: (seat) => setRoundPlayer(seat, { assist: ((playerAssistLevel(seat) % 5) + 1) as AssistLevel }),
      onCourse: (c) => this.chooseCourse(c),
      onAgain: () => this.restart(),
    });
    this.hud.course = course;
    this.hud.holes = this.holes;
  }

  // ------------------------------------------------------------------------------------------
  // The round

  start(): void {
    this.hud.mount();
    const canvas = this.ctx.renderer.domElement;
    canvas.addEventListener("pointermove", this.onMove);
    canvas.addEventListener("pointerleave", this.onLeave);
    window.addEventListener("keydown", this.onKey);
    this.unsubs.push(
      onLocaleChange(() => {
        this.draw();
        if (this.phase === "aim") this.hint();
      }),
      onRoundSetupChange(() => {
        this.draw();
        if (this.phase === "aim") this.setUp();
      }),
    );
    this.restart();
  }

  restart(): void {
    kidsRoundStarted();
    this.missStreak = [0, 0, 0, 0];
    this.trailPts = [];
    this.trail.count = 0;
    this.players = getParty().count;
    this.round = newRound(this.players, this.holes.length);
    this.ctx.setChoice(null);
    this.ctx.showResults(false);
    this.ctx.showStats(null);
    this.goTo(this.startHole);
    this.startHole = 0;
  }

  /** The other course, from its first hole. */
  private chooseCourse(c: CourseId): void {
    if (c === this.hud.course) return;
    this.hud.course = c;
    this.holes = this.hud.holes = c === "sunshine" ? SUNSHINE_HOLES : HOLES;
    this.startHole = 0;
    this.restart();
  }

  /** Straight to a hole (from the card); what has been played stands. */
  private goTo(i: number): void {
    this.hud.hideResult();
    toHole(this.round, i);
    this.hole = this.holes[i];
    if (this.stage) {
      this.scene.remove(this.stage.group);
      this.stage.dispose();
      disposeObject3D(this.stage.group);
    }
    this.seen.clear();
    this.stage = buildHoleStage(this.hole, i + 1);
    this.scene.add(this.stage.group);
    this.park.setHole(this.hole, this.stage.open);
    // (Sunshine Park: less bloom and a richer, deeper picture; the classic course keeps its own)
    const sunny = this.hole.id.startsWith("sun-");
    this.scene.userData.__aaaPost = sunny
      ? { bloomStrength: 0.1, bloomRadius: 0.4, bloomThreshold: 1.2, vignetteStrength: 0.12, contrast: 1.08, saturation: 1.32, warmHighlights: 0.05, coolShadows: 0.05 }
      : { bloomStrength: 0.3, bloomRadius: 0.5, bloomThreshold: 0.95, vignetteStrength: 0.2, contrast: 1.05, saturation: 1.1, warmHighlights: 0.3, coolShadows: 0.2 };
    this.clock = 0;
    this.spare = 0;
    this.sl.fill(0);
    this.setPhase("intro");
    this.setUp();
    this.snap = true;
    this.hud.call(L("Hål ", "Hole ") + (i + 1), "good", this.hole.name[getLocale() === "sv" ? 0 : 1]);
    this.ctx.audio.whoosh(0.5);
  }

  private level(seat = this.round.active): AssistLevel {
    return playerAssistLevel(seat);
  }
  private family(seat = this.round.active): boolean {
    return this.level(seat) >= 3;
  }

  private setPhase(p: Phase): void {
    this.phase = p;
    this.phaseT = 0;
    if (p === "aim" && typeof window !== "undefined" && typeof window.requestIdleCallback === "function" && !preparedPutts.has(this.hole)) {
      const hole = this.hole;
      preparedPutts.add(hole);
      window.requestIdleCallback(() => {
        if (this.hole === hole && this.phase === "aim") prepareClickPutts(hole, this.ball.x, this.ball.z, this.clock);
        else preparedPutts.delete(hole);
      }, { timeout: 1500 });
    }
  }

  /** The active player's ball is laid down and the camera turned to the way ahead. */
  private setUp(): void {
    const s = this.round.seats[this.round.active];
    this.ball = newBall(this.hole, s.x, s.z, this.clock);
    this.heading = headingTo(s.x, s.z, nextTarget(this.hole, s.x, s.z).to);
    // (a child is set up along a line that works, so that straight ahead is the shot to hit)
    if (this.family()) this.heading = goodLine(this.hole, s.x, s.z, this.clock, KIDS_CUP);
    this.lead = turnTo(this.lead, this.heading);
    this.sink = 0;
    this.lineAt = -1;
    this.hover = null;
    this.placeBalls();
    this.draw();
    this.hint();
  }

  private hint(): void {
    const name = this.players > 1 ? this.names()[this.round.active].name + " · " : "";
    this.ctx.setHint(name + (this.round.seats[this.round.active].strokes === 0 ? this.hole.tip[getLocale() === "sv" ? 0 : 1] : L("Slå längs linjen · klicka för att vrida siktet", "Hit along the line · click to turn the aim")));
  }

  private names(): HudPlayer[] {
    const sv = getLocale() === "sv";
    const LV = ["", "Pro", sv ? "Klubb" : "Club", sv ? "Barn" : "Family", "Super", "Magnet"];
    return getParty(sv).players.slice(0, this.players).map((p, i) => ({ name: p.name, color: p.color, level: LV[this.level(i)] }));
  }

  private draw(): void {
    const s = this.round.seats[this.round.active];
    const dist = s ? Math.hypot(this.hole.cup[0] - s.x, this.hole.cup[1] - s.z) : undefined;
    this.hud.render(this.round, this.names(), dist);
  }

  gates(): { ready: boolean; shot: boolean } {
    return { ready: true, shot: this.phase === "aim" || this.phase === "intro" || this.phase === "over" };
  }
  hasUnfinishedPlay(): boolean {
    return false;
  }
  activeSeat(): number {
    return this.round.active;
  }
  seatCount(): number {
    return this.players;
  }
  onBallReady(): void {}
  onImpact(): void {}

  onShot(event: ShotEvent): void {
    if (this.phase === "over") {
      this.restart();
      return;
    }
    if (this.phase !== "aim" && this.phase !== "intro") return;
    const seat = this.round.active;
    const family = this.family(seat);
    // (the Barn profile has already straightened the swing; here the direction is the player's own)
    // (nor has the space bar a direction of its own: it would be wherever the mouse was left after the last click)
    const direction = event.source === "keyboard" ? 0 : family ? event.direction / getProfileForgiveness("kids").directionScale : event.direction;
    const measured = event.source === "hardware";
    const raw = event.rawBallSpeedMs ?? event.ballSpeedMs;
    let speed = measured && raw !== undefined ? feltSpeed(raw * (family ? 1.2 : 1)) : 2 + 7.5 * event.speed;
    let heading = this.heading + THREE.MathUtils.clamp(direction, -1.1, 1.1);
    const baseHelp = HELP[this.level(seat)];
    if (baseHelp.turn > 0) {
      const s = this.round.seats[seat];
      // Barn-läge miss-streak assist: after 2 misses on a hole or in a row, widen assist so kids get a joyful cup
      const mercy = family && (s.strokes >= 2 || (this.missStreak[seat] ?? 0) >= 2);
      const help: Help = mercy ? { turn: Math.min(0.68, baseHelp.turn + 0.28), pace: Math.min(0.88, baseHelp.pace + 0.34) } : baseHelp;
      const cupR = family ? (mercy ? { radius: KIDS_CUP.radius * 1.28, speed: KIDS_CUP.speed * 1.22 } : KIDS_CUP) : CUP;
      const h = helped(this.hole, s.x, s.z, heading, speed, this.clock, cupR, help);
      heading = h.heading;
      speed = h.speed;
    }
    if (measured && raw !== undefined) {
      const launch = launchFromShot(event);
      this.ctx.showStats({ shotLabel: L("Slag ", "Shot ") + (this.round.seats[seat].strokes + 1), measured: true, distanceM: Math.round(event.totalDistance ?? (raw * raw) / 1.8), ballSpeedMs: raw, launchAngleDeg: (launch.launchAngle * 180) / Math.PI });
    }
    this.hit(heading, speed);
  }

  onCanvasPointer(event: PointerEvent): boolean {
    if (this.phase === "over") {
      this.restart();
      return true;
    }
    if (this.phase === "intro") {
      // (a click cuts the fly-over short)
      this.setPhase("aim");
      return true;
    }
    if (this.phase !== "aim") return true;
    // (as on the golf courses: a click aims, Shift + click plays the ball there)
    const p = this.pointerShot(event);
    if (p && event.shiftKey) this.hit(p.heading, p.speed);
    else if (p) {
      this.turnAim(p.heading);
      this.ctx.audio.ui();
    }
    return true;
  }

  /** Turns the player, and the camera behind the ball with him, to a new line. */
  private turnAim(heading: number): void {
    this.heading = turnTo(this.lead, heading);
    this.hover = null;
    this.lineAt = -1;
  }

  /** The shot that would roll to where the pointer is, were the ground flat and clear. */
  private pointerShot(e: PointerEvent): { heading: number; speed: number } | null {
    const r = this.ctx.renderer.domElement.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / Math.max(1, r.width)) * 2 - 1, 1 - ((e.clientY - r.top) / Math.max(1, r.height)) * 2), this.camera);
    const { origin, direction } = this.ray.ray;
    const flat = Math.hypot(direction.x, direction.z);
    if (flat < 1e-4) return null;
    // meet the drawn green, not the ball's centre height: on a raised or sunken green the centre plane is short of the pixel
    let t = direction.y < -0.01 ? Math.min(60, (this.ball.y - origin.y) / direction.y) : 60;
    if (direction.y < -0.01) {
      // march from the camera: the first place the ray goes under the drawn green (a raised green such as the volcano
      // is met on its near side; starting at the ball's height and refining can jump over it to the ground behind)
      const step = 0.05;
      let prev = 0;
      let found = -1;
      for (let s = step; s <= 60; s += step) {
        const y = origin.y + direction.y * s;
        if (y < this.hole.height(origin.x + direction.x * s, origin.z + direction.z * s, this.clock)) { found = s; break; }
        prev = s;
        if (y < -5) break;
      }
      if (found > 0) {
        let lo = prev, hi = found;
        for (let k = 0; k < 12; k++) {
          const mid = (lo + hi) / 2;
          if (origin.y + direction.y * mid < this.hole.height(origin.x + direction.x * mid, origin.z + direction.z * mid, this.clock)) hi = mid; else lo = mid;
        }
        t = hi;
      }
    }
    const dx = origin.x + direction.x * t - this.ball.x;
    const dz = origin.z + direction.z * t - this.ball.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.25) return null;
    // Shift + click: putt straight towards the clicked spot with the strength to stop there.
    // A click off the green goes along the same line to its edge.
    let tx = this.ball.x + dx, tz = this.ball.z + dz;
    const rings = this.hole.outlines;
    const onGreen = rings.some((ring) => inside(ring, tx, tz));
    if (!onGreen) {
      // Outside the lane: keep the clicked direction and stop at the lane's edge along that line.
      [tx, tz] = laneEdge(this.hole, this.ball.x, this.ball.z, tx, tz);
    }
    const cup = this.hole.cup;
    let wantsCup = Math.hypot(tx - cup[0], tz - cup[1]) < 0.35;
    if (!wantsCup) {
      // what the player sees of the hole is the flag: a click near the cup on screen, or on the pole or flag,
      // means the cup even where a rim hides the cup itself (the volcano)
      const cy = this.hole.height(cup[0], cup[1], this.clock);
      const toScreen = (y: number) => {
        const v = new THREE.Vector3(cup[0], y, cup[1]).project(this.camera);
        return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height, behind: v.z > 1 };
      };
      const base = toScreen(cy), top = toScreen(cy + 2.1);
      if (!base.behind) {
        const k = Math.max(0.6, r.height / 1080);
        const ex = top.x - base.x, ey = top.y - base.y;
        const len2 = ex * ex + ey * ey || 1;
        const u = Math.max(0, Math.min(1, ((e.clientX - base.x) * ex + (e.clientY - base.y) * ey) / len2));
        const dist = Math.hypot(e.clientX - (base.x + ex * u), e.clientY - (base.y + ey * u));
        // the cloth hangs to one side of the pole, so allow a wider band beside it.
        // Below the cup on screen the green runs away toward the player, and a few pixels there are metres,
        // so only a few pixels under the cup count.
        const below = e.clientY - base.y;
        if (dist <= (below > 6 * k ? 6 : 26) * k) wantsCup = true;
      }
    }
    if (wantsCup) { tx = cup[0]; tz = cup[1]; }
    if (tx === this.ball.x && tz === this.ball.z) return null;
    if (!e.shiftKey) {
      // A plain click only turns the aim; it needs no strength search.
      return { heading: Math.atan2(tx - this.ball.x, -(tz - this.ball.z)), speed: 0 };
    }
    return solveClickPutt(this.hole, this.ball.x, this.ball.z, tx, tz, this.clock, wantsCup, !onGreen && !wantsCup);
  }

  private hit(heading: number, speed: number): void {
    const s = this.round.seats[this.round.active];
    this.from = [s.x, s.z];
    this.trailPts = [];
    this.trailAcc = 0;
    this.trail.count = 0;
    (this.trail.material as THREE.MeshBasicMaterial).color.set(this.names()[this.round.active]?.color ?? "#ffffff");
    this.ball = newBall(this.hole, s.x, s.z, this.clock);
    strike(this.ball, heading, speed);
    this.lead = turnTo(this.lead, heading);
    this.setPhase("roll");
    this.ctx.setHint("");
    this.ctx.audio.hit(0.25 + 0.5 * (speed / MAX_SPEED));
    this.puff(s.x, this.ball.y + 0.05, s.z, 10, 0xffffff, 1.2, 0.05, 0.35);
  }

  private onBallEvent(e: BallEvent): void {
    const a = this.ctx.audio;
    const y = e.y + BALL_R;
    const hard = Math.min(1, e.v / 6);
    switch (e.kind) {
      case "wall":
        if (e.v > 0.5) a.boardBounce();
        if (e.v > 1.5) this.puff(e.x, y, e.z, 6, 0xfff2cf, 1.4 * hard + 0.4, 0.045, 0.35);
        break;
      case "bumper":
        if ((this.hole.bumpers[e.i ?? 0]?.kick ?? 0) > 0) a.bumper();
        else a.boardBounce();
        this.stage?.bump(e.i ?? 0);
        this.puff(e.x, y, e.z, 16, 0xffd84f, 2.6, 0.06, 0.5);
        break;
      case "mover":
        a.bounce(0.6);
        this.puff(e.x, y, e.z, 8, 0xffffff, 1.6, 0.05, 0.4);
        break;
      case "boost":
        a.rainbowBoost();
        this.puff(e.x, y, e.z, 30, 0xffb52e, 3, 0.07, 0.6);
        break;
      case "loop":
      case "pipe":
        a.whoosh(0.8);
        break;
      case "pipe-out":
        a.bubble();
        this.puff(e.x, y, e.z, 12, 0xbff0ff, 1.6, 0.06, 0.45);
        break;
      case "land":
        if (e.v > 1) a.bounce(Math.min(1, e.v / 4));
        break;
      case "water":
        a.waterSkip();
        this.puff(e.x, 0, e.z, 60, 0xdaf6ff, 3.2, 0.075, 0.9);
        break;
      case "hole":
        a.bubblePop(5);
        break;
      default:
        break;
    }
  }

  private shotOver(): void {
    const seat = this.round.active;
    const s = this.round.seats[seat];
    const before = nextTarget(this.hole, this.from[0], this.from[1]).left;
    const how = this.ball.state === "hole" ? "hole" : this.ball.state === "water" ? "water" : "rest";
    shotEnded(this.round, how, this.ball.x, this.ball.z, !this.family(seat));
    this.wait = 0.9;
    if (how === "hole") {
      this.missStreak[seat] = 0;
      const [sv, en] = scoreName(s.strokes, this.hole.par, true);
      const great = s.strokes <= this.hole.par;
      const slag = L("slag", s.strokes === 1 ? "stroke" : "strokes");
      this.hud.call(L(sv, en), great ? "great" : "good", s.strokes === 1 ? "" : `${s.strokes} ${slag}`);
      this.confetti(s.strokes === 1 ? 420 : great ? 220 : 80);
      if (s.strokes === 1) this.ctx.audio.podiumFanfare();
      else if (great) this.ctx.audio.cheer();
      else this.ctx.audio.sparkle();
      this.stage?.cheer();
      this.ctx.reward?.({ seat, hit: true, coins: coinsFor(s.strokes, this.hole.par, true) });
      this.wait = 2.6;
    } else {
      this.missStreak[seat] = (this.missStreak[seat] ?? 0) + 1;
      if (how === "water") this.hud.call(L("Plask!", "Splash!"), "miss", this.family(seat) ? L("Slå om från samma ställe", "Play it again") : L("Ett extra slag", "One extra stroke"));
      this.ctx.reward?.({ seat, hit: how === "rest" && nextTarget(this.hole, this.ball.x, this.ball.z).left < before * 0.6 });
      if (s.done) {
        const [sv, en] = scoreName(s.strokes, this.hole.par, false);
        this.hud.call(L(sv, en), "miss", `${s.strokes} ${L("slag", "strokes")}`);
      }
      this.wait = how === "water" || s.done ? 1.9 : 0.55;
    }
    kidsResult(how === "hole" ? "hit" : "miss", kidsScreenOf(this.balls[0]?.position ?? null, this.camera), how === "hole" ? "I HÅL!" : undefined);
    this.draw();
    this.setPhase("after");
  }

  private goOn(): void {
    const next = nextUp(this.round);
    if (next < 0) {
      if (this.round.hole + 1 < this.holes.length) this.goTo(this.round.hole + 1);
      else this.finish();
      return;
    }
    const other = next !== this.round.active;
    this.round.active = next;
    this.setPhase("aim");
    this.setUp();
    if (other) this.hud.call(this.names()[next].name, "good", L("Din tur!", "Your turn!"));
  }

  private finish(): void {
    this.setPhase("over");
    this.placeBalls();
    const who = this.names();
    const best = leaders(this.round.card);
    const title = this.players === 1 ? L("Banan är klar!", "Course complete!") : best.length === 1 ? who[best[0]].name + L(" vinner!", " wins!") : L("Delad seger!", "It is a tie!");
    const foot = L("Nästa omgång startar automatiskt", "Next round starts automatically");
    this.hud.showResult(title, this.round, who, foot);
    this.ctx.setHint(foot);
    this.ctx.audio.podiumFanfare();
    this.confetti(500);
  }

  // ------------------------------------------------------------------------------------------
  // Every frame

  update(rawDt: number): void {
    const dt = Math.min(0.05, Math.max(0, rawDt));
    this.time += dt;
    this.phaseT += dt;
    if (this.phase === "over" && this.phaseT >= 5) { this.restart(); return; }
    // (someone was added or left: a new round)
    if (getParty().count !== this.players) this.restart();

    this.spare += dt;
      const activeSeat = this.round.seats[this.round.active];
      const mercyCup = this.family() && (activeSeat.strokes >= 2 || (this.missStreak[this.round.active] ?? 0) >= 2);
      const cup = this.family() ? (mercyCup ? { radius: KIDS_CUP.radius * 1.28, speed: KIDS_CUP.speed * 1.22 } : KIDS_CUP) : CUP;
    while (this.spare >= STEP) {
      this.spare -= STEP;
      this.clock += STEP;
      if (this.phase !== "roll") continue;
      stepBall(this.hole, this.ball, this.clock, cup, this.events);
      if (this.events.length > 0) {
        this.events.forEach((e) => this.onBallEvent(e));
        this.events.length = 0;
      }
      if (this.ball.state === "rest" || this.ball.state === "water" || this.ball.state === "hole") {
        this.shotOver();
        break;
      }
    }
    if (this.phase === "intro" && this.phaseT > INTRO_S) this.setPhase("aim");
    if (this.phase === "after" && this.phaseT > this.wait) this.goOn();

    this.stage?.update(this.clock, this.time, dt);
    this.moveBall(dt);
    this.updateTrail(dt);
    this.updateLine(dt);
    this.updateSparks(dt);
    this.moveCamera(dt);
    this.park.update(this.time, this.camera);
    this.clearView(dt);
    // the flag is drawn when a ball comes near
    if (this.stage) {
      const near = Math.hypot(this.ball.x - this.hole.cup[0], this.ball.z - this.hole.cup[1]) < 2.4 && (this.phase === "roll" || this.phase === "after");
      this.stage.flag.position.y = damp(this.stage.flag.position.y, near ? 1.5 : 0, 5, dt);
    }
  }

  private placeBalls(): void {
    const who = this.names();
    this.balls.forEach((b, i) => {
      const s = this.round.seats[i];
      b.visible = Boolean(s) && !s.done && (i === this.round.active || s.strokes > 0);
      if (!s) return;
      const mat = b.material as THREE.MeshStandardMaterial;
      mat.color.set(0xffffff);
      if (this.players > 1) mat.color.lerp(new THREE.Color(who[i]?.color ?? "#ffffff"), 0.62);
      b.scale.setScalar(i === this.round.active ? 1 : 0.8);
      if (i !== this.round.active) b.position.set(s.x, this.hole.height(s.x, s.z, this.clock) + BALL_R * 0.8, s.z);
    });
  }

  private moveBall(dt: number): void {
    const mesh = this.balls[this.round.active];
    if (!mesh) return;
    const b = this.ball;
    const was = this.v.copy(mesh.position);
    if (b.state === "hole") {
      this.sink = Math.min(1, this.sink + dt * 4.5);
      const k = this.sink;
      mesh.position.set(damp(mesh.position.x, this.hole.cup[0], 14, dt), b.y + BALL_R - k * k * 0.3, damp(mesh.position.z, this.hole.cup[1], 14, dt));
      mesh.visible = k < 0.85;
    } else {
      mesh.position.set(b.x, b.y + BALL_R, b.z);
      mesh.visible = b.state !== "water" && this.phase !== "over";
      // it turns as it rolls: about the axis across its way, by the ground it covers
      const dx = b.x - was.x;
      const dz = b.z - was.z;
      const d = Math.hypot(dx, dz);
      if (d > 1e-5 && d < 1) mesh.quaternion.premultiply(this.q.setFromAxisAngle(this.w.set(dz / d, 0, -dx / d), d / BALL_R));
    }
    const v = Math.hypot(b.vx, b.vz);
    if (this.phase === "roll" && b.grounded && b.state === "roll" && v > 0.8 && this.time - this.rollSound > 0.45) {
      this.rollSound = this.time;
      this.ctx.audio.roll();
    }
    if (this.phase === "roll" && (b.state === "loop" || v > 5.5)) this.spark(b.x, b.y + BALL_R, b.z, 0, 0, 0, 0xffe7a8, 0.07, 0.25, 0);
    const ring = this.ballRing.material as THREE.MeshBasicMaterial;
    const aim = this.phase === "aim";
    ring.opacity = damp(ring.opacity, aim ? 0.55 + 0.3 * Math.sin(this.time * 4) : 0, 10, dt);
    this.ballRing.position.set(b.x, b.y + 0.012, b.z);
    this.ballRing.scale.setScalar(1 + 0.08 * Math.sin(this.time * 4));
  }

  private updateTrail(dt: number): void {
    if (this.phase === "roll" && this.ball.state !== "hole") {
      this.trailAcc += dt;
      if (this.trailAcc >= 0.028) {
        this.trailAcc = 0;
        const last = this.trailPts[this.trailPts.length - 1];
        if (!last || Math.hypot(this.ball.x - last.x, this.ball.y - last.y, this.ball.z - last.z) > 0.08) {
          this.trailPts.push({ x: this.ball.x, y: this.ball.y, z: this.ball.z });
          if (this.trailPts.length > TRAIL_N) this.trailPts.shift();
        }
      }
    } else if (this.trailPts.length > 0) {
      this.trailAcc += dt;
      if (this.trailAcc >= 0.03) {
        this.trailAcc = 0;
        this.trailPts.shift();
      }
    }
    const n = this.trailPts.length;
    for (let i = 0; i < n; i++) {
      const p = this.trailPts[i];
      const u = (i + 1) / n;
      const sc = 0.25 + u * 0.72;
      this.trail.setMatrixAt(i, this.m.compose(this.w.set(p.x, p.y + BALL_R * 0.55, p.z), this.q.identity(), this.v.set(sc, sc * 0.5, sc)));
    }
    this.trail.count = n;
    if (n > 0) this.trail.instanceMatrix.needsUpdate = true;
  }

  /** The line on the felt: straight ahead for everyone, and where a mouse aims while it does. */
  private updateLine(dt: number): void {
    const aim = this.phase === "aim";
    this.dotAlpha = damp(this.dotAlpha, aim ? 1 : 0, aim ? 5 : 16, dt);
    const mat = this.dots.material as THREE.MeshBasicMaterial;
    mat.opacity = this.dotAlpha * 0.9;
    if (!aim) {
      if (this.dotAlpha < 0.02) this.dots.count = 0;
      return;
    }
    const hover = this.hover && this.time - this.hover.at < 4 ? this.hover : null;
    if (this.time - this.lineAt > (hover ? 0.03 : 0.12)) {
      this.lineAt = this.time;
      const pts: { x: number; y: number; z: number }[] = [];
      const heading = hover?.heading ?? this.heading;
      // (without a pointer the line shows the direction only: how hard is the player's own affair)
      const reach = hover ? 60 : this.family() ? 9 : 4.2;
      let run = 0;
      let last = { x: this.ball.x, y: this.ball.y, z: this.ball.z };
      tryShot(this.hole, this.ball.x, this.ball.z, heading, hover?.speed ?? 6.5, this.clock, CUP, (b) => {
        const d = Math.hypot(b.x - last.x, b.y - last.y, b.z - last.z);
        run += d;
        if (run < reach && d > 0) {
          if (pts.length === 0 || Math.hypot(b.x - pts[pts.length - 1].x, b.y - pts[pts.length - 1].y, b.z - pts[pts.length - 1].z) > 0.3) pts.push({ x: b.x, y: b.y, z: b.z });
        }
        last = { x: b.x, y: b.y, z: b.z };
      });
      this.line = pts;
      mat.color.set(hover ? 0xffe27a : 0xffffff);
    }
    const n = Math.min(DOTS, this.line.length);
    for (let i = 0; i < n; i++) {
      const p = this.line[i];
      const wave = 0.75 + 0.45 * Math.max(0, Math.sin(this.time * 5 - i * 0.55));
      const e = 0.05;
      const gx = (this.hole.height(p.x + e, p.z, this.clock) - this.hole.height(p.x - e, p.z, this.clock)) / (2 * e);
      const gz = (this.hole.height(p.x, p.z + e, this.clock) - this.hole.height(p.x, p.z - e, this.clock)) / (2 * e);
      const steep = Math.hypot(gx, gz) > 2;
      this.q.setFromUnitVectors(this.w.set(0, 0, 1), this.v.set(steep ? 0 : -gx, 1, steep ? 0 : -gz).normalize());
      const s = wave * (i < 1 ? 0 : 1) * (1 - 0.45 * (i / Math.max(8, n)));
      this.dots.setMatrixAt(i, this.m.compose(this.w.set(p.x, p.y + 0.022, p.z), this.q, this.v.set(s, s, s)));
    }
    this.dots.count = n;
    this.dots.instanceMatrix.needsUpdate = true;
  }

  private moveCamera(dt: number): void {
    const b = this.ball;
    const h = this.hole;
    const at = this.v;
    const look = this.w;
    let k = 4.5;
    if (this.phase === "intro") {
      // in over the hole from beyond the cup, round and down to the tee
      const u = Math.min(1, this.phaseT / INTRO_S);
      const e = u * u * (3 - 2 * u);
      const bd = boundsOf(h);
      const side = h.cup[0] > 3 ? -1 : 1;
      const mid = (bd.z0 + bd.z1) / 2;
      const ex = -Math.sin(this.heading) * 3.7;
      const ez = Math.cos(this.heading) * 3.7;
      const swing = Math.sin(e * Math.PI);
      at.set((h.cup[0] + side * 4.4) * (1 - e) + ex * e + side * 3.6 * swing, 4.4 * (1 - e) + 2.05 * e + 2.2 * swing, (h.cup[1] + 4.2) * (1 - e) + ez * e);
      look.set(h.cup[0] * (1 - e) + Math.sin(this.heading) * 4.6 * e, 0.4 * (1 - e) + 0.2 * e, h.cup[1] * (1 - e) - Math.cos(this.heading) * 4.6 * e + (mid - h.cup[1]) * 0.2 * swing);
      k = 60;
    } else if (this.phase === "over") {
      const a = this.time * 0.16;
      at.set(h.cup[0] + Math.sin(a) * 7, 3.6, h.cup[1] + Math.cos(a) * 7);
      look.set(h.cup[0], 0.8, h.cup[1]);
      k = 1.6;
    } else if (this.phase === "after" && b.state === "hole") {
      const a = this.lead + Math.PI + this.phaseT * 0.22;
      at.set(h.cup[0] + Math.sin(a) * 3.1, b.y + 1.75, h.cup[1] - Math.cos(a) * 3.1);
      look.set(h.cup[0], b.y + 0.35, h.cup[1]);
      k = 2.4;
    } else {
      const v = Math.hypot(b.vx, b.vz);
      // (following, it turns gently after the ball; not for every rebound)
      if (this.phase === "roll" && b.state === "roll" && v > 0.7) this.lead = turnTo(this.lead, this.lead + (turnTo(this.lead, Math.atan2(b.vx, -b.vz)) - this.lead) * Math.min(1, dt * 0.9));
      if (this.phase === "aim") this.lead = damp(this.lead, turnTo(this.lead, this.heading), 5, dt);
      const roll = this.phase === "roll";
      const back = roll ? 4.5 : 4.35;
      const ground = b.state === "loop" ? 0 : b.y;
      const side = !roll && h.id === "sun-rocket-ribbon" ? -3.2 : 0;
      at.set(b.x - Math.sin(this.lead) * back + Math.cos(this.lead) * side, ground + (roll ? 2.7 : 2.42), b.z + Math.cos(this.lead) * back + Math.sin(this.lead) * side);
      look.set(b.x + Math.sin(this.lead) * (roll ? 2.7 : 3.45), ground + (roll ? 0.28 : 0.48), b.z - Math.cos(this.lead) * (roll ? 2.7 : 3.45));
      k = this.phaseT < 0.8 && this.phase === "aim" ? 3.4 : 5.5;
    }
    if (this.snap) {
      this.camera.position.copy(at);
      this.look.copy(look);
      this.snap = false;
    } else {
      const f = 1 - Math.exp(-k * dt);
      this.camera.position.lerp(at, f);
      this.look.lerp(look, f);
    }
    this.camera.position.y = Math.max(GROUND_Y + 0.7, this.camera.position.y);
    this.keepCameraClear(dt);
    this.camera.lookAt(this.look);
    this.camera.updateMatrixWorld();
  }

  /**
   * Keeps the follow camera out of obstacles (windmill, loop, walls, sunshine props): never inside one and
   * never closer than CAM_CLEAR m. It rises over the obstacle, or pulls back toward the ball when rising
   * would be a big jump, and blends the correction in smoothly. Camera only: ball physics are untouched.
   */
  private keepCameraClear(dt: number): void {
    if (!this.stage || this.phase === "intro" || this.phase === "over") {
      this.camClear.copy(this.camera.position);
      return;
    }
    const want = this.camWant.copy(this.camera.position);
    const M = CAM_CLEAR;
    for (let pass = 0; pass < 3; pass++) {
      let moved = false;
      for (const s of this.stage.screens) {
        const box = s.box;
        const px = Math.max(box.min.x, Math.min(box.max.x, want.x));
        const py = Math.max(box.min.y, Math.min(box.max.y, want.y));
        const pz = Math.max(box.min.z, Math.min(box.max.z, want.z));
        const dx = want.x - px, dy = want.y - py, dz = want.z - pz;
        const d = Math.hypot(dx, dy, dz);
        if (d >= M) continue;
        moved = true;
        const overY = box.max.y + M;
        const rise = overY - want.y;
        if (d < 1e-4) {
          // inside: leave through the nearest face, preferring up or back toward the ball
          const toBallX = this.ball.x - want.x, toBallZ = this.ball.z - want.z;
          const faces = [
            { c: rise, ax: "y" as const, sg: 1 },
            { c: Math.abs(want.x - box.min.x) + M, ax: "x" as const, sg: -1 },
            { c: Math.abs(box.max.x - want.x) + M, ax: "x" as const, sg: 1 },
            { c: Math.abs(want.z - box.min.z) + M, ax: "z" as const, sg: -1 },
            { c: Math.abs(box.max.z - want.z) + M, ax: "z" as const, sg: 1 },
          ].filter((f) => f.ax === "y" || (f.ax === "x" ? f.sg * Math.sign(toBallX || 1) >= 0 || Math.abs(toBallX) < 0.3 : f.sg * Math.sign(toBallZ || 1) >= 0 || Math.abs(toBallZ) < 0.3));
          faces.sort((a, b) => a.c - b.c);
          const f = faces[0] ?? { c: rise, ax: "y" as const, sg: 1 };
          if (f.ax === "y") want.y = overY;
          else if (f.ax === "x") want.x += f.sg * f.c;
          else want.z += f.sg * f.c;
        } else if (rise > 0 && rise < 3.2 && dy >= -0.01 && d < M * 0.8) {
          want.y = overY;
        } else {
          const k = M / d;
          want.x = px + dx * k;
          want.y = Math.max(GROUND_Y + 0.7, py + dy * k);
          want.z = pz + dz * k;
        }
      }
      if (!moved) break;
    }
    // smooth the correction so the camera never jumps
    if (!this.camClearInit) {
      this.camClear.copy(this.camera.position);
      this.camClearInit = true;
    }
    const f = 1 - Math.exp(-7 * dt);
    this.camClear.lerp(want, f);
    // never let the smoothed position sit inside an obstacle
    for (const s of this.stage.screens) {
      const box = s.box;
      if (this.camClear.x > box.min.x && this.camClear.x < box.max.x && this.camClear.y > box.min.y && this.camClear.y < box.max.y && this.camClear.z > box.min.z && this.camClear.z < box.max.z) {
        this.camClear.copy(want);
        break;
      }
    }
    this.camera.position.copy(this.camClear);
  }

  /** A building between the camera and the ball (or with the camera inside it) turns to glass. */
  private clearView(dt: number): void {
    if (!this.stage) return;
    const cam = this.camera.position;
    this.v.set(this.ball.x, this.ball.y + BALL_R, this.ball.z).sub(cam);
    const far = this.v.length();
    this.ray.ray.set(cam, this.v.normalize());
    for (const s of this.stage.screens) {
      const hit = this.ray.ray.intersectBox(s.box, this.w);
      // (from where the ball goes in under it; the loop only once it has been round)
      const past = this.ball.z < (this.hole.loop ? (s.box.min.z + s.box.max.z) / 2 : s.box.max.z + 0.1);
      const block = this.phase !== "intro" && this.phase !== "over" && this.ball.state !== "loop" && past && (s.box.containsPoint(cam) || (hit !== null && hit.distanceTo(cam) < far - 0.2));
      const was = this.seen.get(s.group) ?? 1;
      const now = Math.abs(was - (block ? 0.08 : 1)) < 0.01 ? (block ? 0.08 : 1) : damp(was, block ? 0.08 : 1, 13, dt);
      if (now === was) continue;
      this.seen.set(s.group, now);
      s.group.traverse((o) => {
        const mat = (o as THREE.Mesh).material as THREE.Material | undefined;
        if (!mat || Array.isArray(mat)) return;
        mat.transparent = now < 1;
        mat.opacity = now;
        mat.depthWrite = now > 0.9;
      });
    }
  }

  // ------------------------------------------------------------------------------------------
  // Specks: chips off a border, splashes, confetti

  private spark(x: number, y: number, z: number, vx: number, vy: number, vz: number, colour: number, size: number, life: number, fall: number): void {
    const i = this.sparkAt;
    this.sparkAt = (i + 1) % SPARKS;
    this.sp.set([x, y, z], i * 3);
    this.sv.set([vx, vy, vz], i * 3);
    this.tint.setHex(colour).toArray(this.sc, i * 3);
    this.ss[i] = size * (fall < 0 ? -1 : 1);
    this.sl[i] = this.sm[i] = life;
  }

  private puff(x: number, y: number, z: number, n: number, colour: number, speed: number, size: number, life: number): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.3 + Math.random() * 0.7);
      this.spark(x, y, z, Math.cos(a) * s * 0.7, s * (0.5 + Math.random()), Math.sin(a) * s * 0.7, colour, size * (0.6 + Math.random() * 0.8), life * (0.6 + Math.random() * 0.7), 1);
    }
  }

  private confetti(n: number): void {
    const cols = [0xff3b4e, 0xffc21a, 0x3ddc6a, 0x2f9bff, 0xc46bff, 0xffffff];
    const [x, z] = this.hole.cup;
    const y = this.hole.height(x, z, this.clock);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 0.4 + Math.random() * 2.2;
      // (size below nought: it flutters down instead of falling)
      this.spark(x, y + 0.1, z, Math.cos(a) * s, 3.5 + Math.random() * 4.5, Math.sin(a) * s, cols[i % cols.length], 0.05 + Math.random() * 0.045, 2 + Math.random() * 1.6, -1);
    }
  }

  private updateSparks(dt: number): void {
    const size = this.sparkGeo.getAttribute("aSize") as THREE.BufferAttribute;
    for (let i = 0; i < SPARKS; i++) {
      if (this.sl[i] <= 0) {
        size.setX(i, 0);
        continue;
      }
      this.sl[i] -= dt;
      const flutter = this.ss[i] < 0;
      const drag = Math.max(0, 1 - (flutter ? 1.5 : 0.8) * dt);
      const j = i * 3;
      this.sv[j] = this.sv[j] * drag + (flutter ? Math.sin(this.time * 6 + i) * 1.6 * dt : 0);
      this.sv[j + 1] = this.sv[j + 1] * drag - (flutter ? 4 : 8) * dt;
      this.sv[j + 2] *= drag;
      for (let c = 0; c < 3; c++) this.sp[j + c] += this.sv[j + c] * dt;
      if (this.sp[j + 1] < GROUND_Y + 0.03) {
        this.sp[j + 1] = GROUND_Y + 0.03;
        this.sv[j] = this.sv[j + 1] = this.sv[j + 2] = 0;
      }
      size.setX(i, Math.abs(this.ss[i]) * Math.min(1, (this.sl[i] / this.sm[i]) * 2.5));
    }
    for (const n of ["position", "aCol", "aSize"]) this.sparkGeo.getAttribute(n).needsUpdate = true;
  }

  resize(width: number, height: number): void {
    this.camera.aspect = Math.max(1, width) / Math.max(1, height);
    // (a narrow screen sees as much to the sides as a wide one)
    this.camera.fov = this.camera.aspect >= 1.5 ? 50 : Math.min(80, (2 * Math.atan((Math.tan((25 * Math.PI) / 180) * 1.5) / this.camera.aspect) * 180) / Math.PI);
    this.camera.updateProjectionMatrix();
    const buf = this.ctx.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.sparkMat.uniforms.uPx.value = buf.y / (2 * Math.tan((this.camera.fov * Math.PI) / 360));
  }

  render(renderer: THREE.WebGLRenderer): void {
    kidsTarget(new THREE.Vector3(this.hole.cup[0], 0.05, this.hole.cup[1]), this.camera, undefined, renderer.domElement);
    renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    const canvas = this.ctx.renderer.domElement;
    canvas.removeEventListener("pointermove", this.onMove);
    canvas.removeEventListener("pointerleave", this.onLeave);
    window.removeEventListener("keydown", this.onKey);
    this.unsubs.forEach((off) => off());
    this.unsubs.length = 0;
    this.hud.dispose();
    this.stage?.dispose();
    this.park.dispose();
    disposeObject3D(this.scene);
    this.ctx.showStats(null);
  }

  // Unreal HQ Integration (HqSource)
  hqKey(): string | null {
    // Mini-golf keeps its original Three.js holes inside the Unreal HQ window: nine different holes built
    // from the per-hole data in minigolf/holes.ts, with the windmill sails facing the player. Returning null means
    // HQ does not draw over it (the Unreal HqMiniGames scene was one fixed "HOLE 1" windmill for every hole).
    return null;
  }

  hqHole(): ArrayBuffer {
    return buildMiniGameHqHole("mini-golf", this.hqKey()!, { tee: [0, 0, 4], pin: [0, 0, -18] });
  }

  hqFrame(): HqFrame {
    const b = this.ball;
    const cp = this.camera.position;
    const lp = this.look;
    const mgProps: HqMgProp[] = [
      { id: "windmill_blades", x: 0, y: 2.85, z: -8.35, rz: this.time * 1.15, visible: true, state: "spin" },
    ];
    return {
      t: performance.now() * 0.001,
      ball: [b.x, b.y + 0.021335, b.z],
      ballR: 0.021335,
      flying: this.phase === "roll",
      cam: [cp.x, cp.y, cp.z],
      look: [lp.x, lp.y, lp.z],
      fov: this.camera.fov,
      wind: [0, 0],
      title: "Mini-Golf",
      info: "",
      toPin: Math.hypot(this.hole.cup[0] - b.x, this.hole.cup[1] - b.z),
      shot: "",
      callout: "",
      over: false,
      course: "mini-golf",
      mgProps,
    };
  }
}
