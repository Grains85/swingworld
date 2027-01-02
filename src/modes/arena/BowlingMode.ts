import { BowlingChallenge, BowlingRound, classicRack, lanes } from "./bowlingChallenge";
import type { HqFrame, HqMgProp, HqSource } from "../fantasy/course/hq/hqHole";
import { buildMiniGameHqHole } from "../shared/hqMiniGame";
import * as THREE from "three";
import { L, onLocaleChange } from "../../i18n/index";
import { AaaFxSystem, CameraShake, createAaaSceneHandle } from "../shared/aaaVisuals";
import { createAtmosphere, type AtmosphereHandle } from "../../core/atmosphere";
import { buildFindBoard, type FindBoard } from "../shared/findBoard";
import { getOiledMapleTextures } from "../shared/proceduralTextures";
import { createContactShadow, loadArenaTexture } from "./proArenaAssets";
import type { GameAudio } from "../../core/audio";
import type { BallReadyEvent, ShotEvent } from "../../core/events";
import { clamp } from "../../core/events";
import { getProfileForgiveness } from "../../core/playerProfile";
import { ShotAssistance } from "./shotAssistance";
import { getParty } from "../../core/party";
import { playerAssistLevel } from "../fantasy/course/roundSetup";
import { launchFromShot } from "../../physics/launch";
import { clampAlongShot, pointerRay, type ClickSpot } from "../shared/clickPoint";
import {
  BallTrail,
  createGolfTee,
  createReadyRing,
  createTeeMat,
  disposeObject3D,
} from "../shared/golfBallMesh";
import type { GameMode, ModeContext, ShotStatsView } from "../types";
import { FOLLOW_PRESETS, FollowTracker } from "../../core/followCamera";
import { kidsResult, kidsScreenOf } from "../../ui/kidsResult";
import { kidsTarget } from "../../ui/kidsResult";

type Phase = "ready" | "roll" | "resolve";
export type BowlingOutcome = "strike" | "pins";
/** 0 = no help at all (real gutters, no bumpers), 50 / 100 = share of off-line balls that get hooked into the pocket. */
export type StrikeRateMode = 0 | 50 | 100;

const STORAGE_KEY = "swingworld.bowling.strikeRate";
const CHEER_EVERY = 10;

const LANE_HALF_W = 2.65;
const BALL_RADIUS = 0.28;
const BUMPER_LIMIT_X = LANE_HALF_W - BALL_RADIUS - 0.08;
const TEE_Z = 1.8;
const READY_CAM_Y = 2.55;
const READY_CAM_Z = 8.6;
const PIN_HEAD_Z = -17.4;
const BACK_WALL_Z = -20.6;
const PIN_ROW_STEP = 0.66;
const PIN_COL_STEP = 0.82;
/** Half-width of the pocket: a ball that reaches the head pin inside it takes all ten. */
const POCKET_HALF_W = 0.62;
/** How far to the side of the ball's line a pin still goes down (ball, pin and the pins it throws). */
const PIN_REACH = 1.15;
/** Seconds before the pins at which a helped ball starts to hook into the pocket. */
const HOOK_LEAD_S = 1.15;
const GUTTER_X = LANE_HALF_W + 0.36;
/** Where the ball meets the head pin. */
const PIN_CONTACT_Z = PIN_HEAD_Z + 0.45;
const HALL_HALF_W = 19.4;
const HALL_CEIL_Y = 8.8;
const LANE_PITCH = (LANE_HALF_W + 0.94) * 2;

type PinState = {
  mesh: THREE.Group;
  home: THREE.Vector3;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  angVel: THREE.Vector3;
  knocked: boolean;
  delay: number;
  triggered: boolean;
};

type Particle = {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  angVel: THREE.Vector3;
  life: number;
  maxLife: number;
};

function createLaneTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 1024;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    // Warm honey maple planks
    const planks = 18;
    const pw = canvas.width / planks;
    const palette = ["#e2a85c", "#d99b4d", "#e8b36a", "#d29345", "#eab974"];
    for (let i = 0; i < planks; i++) {
      ctx.fillStyle = palette[i % palette.length];
      ctx.fillRect(i * pw, 0, pw + 1, canvas.height);
      ctx.fillStyle = "rgba(92, 48, 12, 0.22)";
      ctx.fillRect(i * pw, 0, 2, canvas.height);
    }

    // Subtle glossy lane sheen strips
    ctx.fillStyle = "rgba(255, 250, 232, 0.14)";
    ctx.fillRect(canvas.width * 0.22, 0, canvas.width * 0.12, canvas.height);
    ctx.fillRect(canvas.width * 0.64, 0, canvas.width * 0.1, canvas.height);

    // Foul line near approach
    const foulY = canvas.height * 0.82;
    ctx.fillStyle = "#1a1728";
    ctx.fillRect(0, foulY, canvas.width, 14);
    ctx.fillStyle = "#ff4d6d";
    ctx.fillRect(0, foulY + 4, canvas.width, 5);

    // Approach dots
    ctx.fillStyle = "#3a210f";
    for (let i = -3; i <= 3; i++) {
      const dx = canvas.width * 0.5 + i * 54;
      ctx.beginPath();
      ctx.arc(dx, foulY + 46, 7, 0, Math.PI * 2);
      ctx.fill();
    }

    // 7 classic lane guide arrows
    for (let i = -3; i <= 3; i++) {
      const ax = canvas.width * 0.5 + i * 52;
      const ay = canvas.height * 0.62 - Math.abs(i) * 18;
      ctx.fillStyle = i === 0 ? "#ff3b7f" : "#2d1a0d";
      ctx.beginPath();
      ctx.moveTo(ax, ay - 30);
      ctx.lineTo(ax - 12, ay + 14);
      ctx.lineTo(ax + 12, ay + 14);
      ctx.closePath();
      ctx.fill();
    }

    // Subtle pin deck highlight
    ctx.fillStyle = "rgba(255, 245, 210, 0.16)";
    ctx.fillRect(20, 20, canvas.width - 40, 175);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createBallTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    // Deep metallic-flake midnight cobalt & sapphire bowling ball pearl finish
    const bg = ctx.createLinearGradient?.(0, 0, 512, 256);
    if (bg && typeof bg.addColorStop === "function") {
      bg.addColorStop(0, "#0b1e4a");
      bg.addColorStop(0.35, "#153d8a");
      bg.addColorStop(0.7, "#0e2963");
      bg.addColorStop(1, "#1e56b5");
      ctx.fillStyle = bg;
    } else {
      ctx.fillStyle = "#123478";
    }
    ctx.fillRect(0, 0, 512, 256);

    // Pearlescent marbled swirl ribbons so spin is unmistakably visible
    for (let i = 0; i < 6; i++) {
      ctx.strokeStyle = i % 2 === 0 ? "rgba(72, 198, 255, 0.34)" : "rgba(186, 130, 255, 0.24)";
      ctx.lineWidth = 10 + (i % 3) * 5;
      ctx.beginPath();
      for (let x = 0; x <= 512; x += 16) {
        const y = 32 + i * 38 + Math.sin(x * 0.025 + i * 1.3) * 18;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    // Fine metallic pearl flake sparkle
    for (let i = 0; i < 900; i++) {
      const fx = (i * 173 + 29) % 512;
      const fy = (i * 97 + 13) % 256;
      ctx.fillStyle = i % 3 === 0 ? "rgba(200, 236, 255, 0.45)" : "rgba(120, 185, 255, 0.25)";
      ctx.fillRect(fx, fy, 2, 2);
    }

    // Classic 3 beveled finger holes
    for (const [hx, hy, r] of [
      [232, 108, 12],
      [266, 108, 12],
      [249, 150, 14],
    ] as const) {
      ctx.fillStyle = "#3a6bb8";
      ctx.beginPath();
      ctx.arc(hx, hy, r + 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#050914";
      ctx.beginPath();
      ctx.arc(hx, hy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/** Overhead score screen of a neighbouring lane: lane number and a frame row with a made-up game in progress. */
function createLaneScreenTexture(laneNo: number): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 120;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#0a1020";
    ctx.fillRect(0, 0, 512, 120);
    ctx.fillStyle = "#38e8ff";
    ctx.font = "900 34px system-ui, sans-serif";
    ctx.textBaseline = "middle";
    ctx.fillText(String(laneNo), 18, 60);
    const marks = ["7 /", "X", "9 -", "8 1", "X", "6 /", "", "", "", ""];
    let total = 0;
    for (let f = 0; f < 10; f++) {
      const x = 58 + f * 44;
      ctx.strokeStyle = "rgba(155, 231, 255, 0.55)";
      ctx.lineWidth = 2;
      ctx.strokeRect(x, 22, 40, 76);
      const mark = marks[(f + laneNo) % marks.length];
      if (f < 4 + (laneNo % 3)) {
        ctx.fillStyle = "#f2f8ff";
        ctx.font = "700 17px system-ui, sans-serif";
        ctx.fillText(mark || "8 -", x + 6, 40);
        total += 11 + ((f * 7 + laneNo * 5) % 17);
        ctx.fillStyle = "#ffe14d";
        ctx.font = "800 19px system-ui, sans-serif";
        ctx.fillText(String(total), x + 6, 76);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPinGeometry(): THREE.LatheGeometry {
  // Classic USBC curved maple pin silhouette (~0.95 m tall for big-screen readability)
  const pts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.105, 0.0),
    new THREE.Vector2(0.122, 0.06),
    new THREE.Vector2(0.148, 0.17),
    new THREE.Vector2(0.168, 0.30),
    new THREE.Vector2(0.162, 0.41),
    new THREE.Vector2(0.132, 0.52),
    new THREE.Vector2(0.088, 0.62),
    new THREE.Vector2(0.070, 0.71),
    new THREE.Vector2(0.088, 0.79),
    new THREE.Vector2(0.100, 0.855),
    new THREE.Vector2(0.086, 0.915),
    new THREE.Vector2(0.048, 0.946),
    new THREE.Vector2(0.0, 0.955),
  ];
  return new THREE.LatheGeometry(pts, 28);
}

function loadSavedStrikeRate(): StrikeRateMode {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === "100") return 100;
      if (saved === "0") return 0;
      if (saved === "50") return 50;
    }
  } catch {
    // ignore storage errors
  }
  return 50;
}

function saveStrikeRate(rate: StrikeRateMode): void {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.setItem(STORAGE_KEY, String(rate));
    }
  } catch {
    // ignore storage errors
  }
}

export class BowlingMode implements GameMode, HqSource {
  readonly id = "bowling" as const;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(48, 16 / 9, 0.1, 180);

  private readonly audio: GameAudio;
  private readonly ctx: ModeContext;

  readonly ball: THREE.Mesh;
  private readonly ballShadow = createContactShadow(BALL_RADIUS * 1.45, 0.58);
  private readonly tee = createGolfTee(0.11);
  private readonly teeMat = createTeeMat(0.46, 0x1d2b57);
  private readonly readyRing = createReadyRing(0x38e8ff, 0.38);
  private readonly trail = new BallTrail(0xffe066, 110);

  private readonly leftBumperMat = new THREE.MeshStandardMaterial({
    color: 0x22e8ff,
    emissive: 0x0aa6cc,
    emissiveIntensity: 1.65,
    roughness: 0.25,
    metalness: 0.2,
  });
  private readonly rightBumperMat = new THREE.MeshStandardMaterial({
    color: 0xff4db8,
    emissive: 0xc21b7d,
    emissiveIntensity: 1.65,
    roughness: 0.25,
    metalness: 0.2,
  });
  private readonly archMats: THREE.MeshBasicMaterial[] = [];
  private readonly bannerCanvas: HTMLCanvasElement;
  private readonly bannerTexture: THREE.CanvasTexture;
  private readonly pins: PinState[] = [];
  private readonly sparks: Particle[] = [];
  private readonly confetti: Particle[] = [];
  private readonly aaa = createAaaSceneHandle(this.scene, "bowling-neon");
  private atmosphere: AtmosphereHandle | null = null;
  private readonly fx = new AaaFxSystem(80);
  /** The trophies the players have found, on a board beside the lane. */
  private trophies: FindBoard | null = null;
  private readonly shake = new CameraShake();
  private readonly followTracker = new FollowTracker(FOLLOW_PRESETS.bowling);
  private readonly camLook = new THREE.Vector3(0, 0.85, -14.5);

  private sideRack?: THREE.InstancedMesh;
  private sideHomes: THREE.Matrix4[] = [];
  private sideHits: number[] = [];
  private crossed = false;
  private challenge = new BowlingChallenge();
  private previousRoll = new THREE.Vector3();
  private round = new BowlingRound();
  private classic = false;
  private get level() { return this.classic ? -1 : this.round.level; }

  private aimX(predicted: number) {
    if (this.classic) return 0;
    let closest = Infinity;
    for (const [i, spot] of this.round.rack.entries()) {
      if (this.round.fallen.has(i)) continue;
      const x = this.round.rolls ? spot.x : spot.pocket;
      if (Math.abs(x - predicted) < Math.abs(closest - predicted)) closest = x;
    }
    return Number.isFinite(closest) ? closest : 0;
  }
  private readonly laneOptions: HTMLButtonElement[] = [];
  private laneButton: HTMLDivElement | null = null;

  private showClassicGoal(): void {
    const text = this.shots ? "Strikes · " + this.strikes : L("Fäll käglorna!", "Knock down the pins!");
    this.ctx.setHint(text, { label: L("Klot", "Ball"), current: this.shots % CHEER_EVERY + 1, total: CHEER_EVERY });
  }

  private updateLaneButton(): void {
    if (!this.laneButton) return;
    const active = this.level >= 0;
    this.laneButton.setAttribute("aria-label", L("Välj bowlingläge", "Choose bowling mode"));
    const buttons = this.laneOptions;
    buttons[0].textContent = L("Hinderbana", "Challenge");
    buttons[1].textContent = L("Klassisk", "Classic");
    buttons[0].setAttribute("aria-pressed", String(active));
    buttons[1].setAttribute("aria-pressed", String(!active));
  }

  setChallenge(enabled: boolean): void {
    if (this.phase !== "ready" || enabled === (this.level >= 0)) return;
    this.classic = !enabled;
    this.ctx.showStats(null);
    this.showLane();
  }

  private showLane() {
    this.resetPins();
    this.challenge.build(this.round.open ? -1 : this.level);
    this.updateLaneButton();
    if (this.level<0) {
      this.drawBanner(this.modeTitle(), this.modeLine(), false);
      this.showClassicGoal();
      return;
    }
    const [sv,en] = lanes[this.level];
    const cue = this.round.open ? L("Fri bana", "Open lane") : L(sv,en);
    const left = this.round.remaining;
    const objective = this.round.rolls ? left + L(" kvar", " left")
      : L("Fäll alla ", "Clear all ") + left;
    const route = this.round.open ? "" : this.level === 1 ? L("Starta vänster och skruva höger", "Start left and bend right")
      : this.level === 2 ? L("Starta höger och skruva vänster", "Start right and bend left")
      : this.level === 3 ? L("Chippa över eller ta rampen", "Chip over or use the ramp") : "";
    const hint = (route || cue) + " · " + objective;
    const last = this.round.rolls + 1 === this.round.limit;
    const goal = (last ? L("Sista klotet", "Last ball") :
      L("Klot ", "Ball ") + (this.round.rolls + 1) + "/" + this.round.limit)
      + " · " + "★".repeat(this.round.availableStars);
    this.drawBanner(cue, goal, false);
    this.ctx.setHint(last ? L("Sista klotet · ", "Last ball · ") + hint : hint, { label: L("Nivå", "Level"), current: this.level+1, total: lanes.length });
  }

  private hudBtn: HTMLButtonElement | null = null;
  private unsubLocale: (() => void) | null = null;
  private keyHandler: ((e: KeyboardEvent) => void) | null = null;

  phase: Phase = "ready";
  strikeRate: StrikeRateMode = loadSavedStrikeRate();
  shots = 0;
  strikes = 0;
  totalPins = 0;
  pinsDownThisShot = 0;
  bumperBounces = 0;
  totalBumperBounces = 0;
  score = 0;
  lastOutcome: BowlingOutcome | null = null;

  private pos = new THREE.Vector3(0, BALL_RADIUS, TEE_Z);
  private vel = new THREE.Vector3();
  private sidespinAccel = 0;
  private golfDelivery = false;
  private shotResolved = false;
  /** True once this ball has either been given the hook or been refused it (50 %). */
  private hookDecided = false;
  /** Lateral target (m) the helped ball is curving to, or null when it rolls on its own line. */
  hookTargetX: number | null = null;
  inGutter = false;
  private readonly bumperGroup = new THREE.Group();
  private readonly assistance = new ShotAssistance();
  private timer = 0;
  private clock = 0;
  private leftBumperFlash = 0;
  private rightBumperFlash = 0;
  private strikeFlash = 0;
  private lastStats: ShotStatsView | null = null;

  constructor(audio: GameAudio, ctx: ModeContext) {
    this.audio = audio;
    this.ctx = ctx;

    this.ball = new THREE.Mesh(
      new THREE.SphereGeometry(BALL_RADIUS, 36, 28),
      new THREE.MeshPhysicalMaterial({
        map: createBallTexture(),
        roughness: 0.08,
        metalness: 0.36,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        envMapIntensity: 1.5,
      }),
    );

    this.bannerCanvas = document.createElement("canvas");
    this.bannerCanvas.width = 768;
    this.bannerCanvas.height = 192;
    this.bannerTexture = new THREE.CanvasTexture(this.bannerCanvas);
    this.bannerTexture.colorSpace = THREE.SRGBColorSpace;

    this.buildAlley();
    this.buildPins();
    this.buildParticles();
    this.drawBanner("BUMPER BOWLING", L("Slå bollen — studsa på sidkanterna!", "Hit the ball — bounce off the bumpers!"), false);
  }

  private pocketHalfWidth(): number {
    return this.strikeRate === 0 ? POCKET_HALF_W * 0.75 : POCKET_HALF_W * getProfileForgiveness(this.assistance.junior ? "kids" : "adult").hitRadiusScale;
  }

  /** Where the ball would cross the head pin if left alone (same stepping as the roll: friction and bumper bounces included). */
  private predictImpactX(): number {
    let x = this.pos.x;
    let z = this.pos.z;
    let vx = this.vel.x;
    let vz = this.vel.z;
    const h = 1 / 60;
    for (let i = 0; i < 600 && z > PIN_CONTACT_Z; i++) {
      vx += this.sidespinAccel * h;
      vz = Math.min(vz * (1 - h * 0.08), -5.4);
      x += vx * h;
      z += vz * h;
      if (x <= -BUMPER_LIMIT_X && vx < 0) { x = -BUMPER_LIMIT_X; vx = -vx * 0.92; vz = Math.min(vz, -5.8); }
      else if (x >= BUMPER_LIMIT_X && vx > 0) { x = BUMPER_LIMIT_X; vx = -vx * 0.92; vz = Math.min(vz, -5.8); }
    }
    return x;
  }

  /**
   * Strike help, looked at every frame of the last good second before the pins: a ball heading for the
   * pocket is left alone; one that is not gets hooked in to the pocket — always at 100 %, every other
   * such ball at 50 %. The ball curves there; it is never given a strike from where it is.
   */
  private updateHookHelp(timeToPins: number): void {
    if (this.hookTargetX !== null || this.hookDecided || this.strikeRate === 0 || this.inGutter) return;
    if (timeToPins > HOOK_LEAD_S || timeToPins < 0.05) return;
    const predicted = this.predictImpactX();
    const aim = this.aimX(predicted);
    if (Math.abs(predicted - aim) <= this.pocketHalfWidth() * 0.55) return;
    this.hookDecided = true;
    if (this.strikeRate === 100 || this.assistance.correctMiss()) {
      // Come into the pocket from the side the ball is on, like a real hook.
      this.hookTargetX = this.classic ? (this.pos.x >= 0 ? 1 : -1) * 0.2 : aim;
      this.ctx.setHint(L("Klotet skruvar mot käglorna…", "Hooking toward the pins…"));
    }
  }

  private buildAlley(): void {
    this.scene.background = new THREE.Color(0x0f0e18);
    this.scene.fog = new THREE.Fog(0x13111c, 34, 95);

    this.scene.add(new THREE.HemisphereLight(0xfff1dc, 0x261a2e, 1.15));
    const keyLight = new THREE.DirectionalLight(0xffe9c8, 1.85);
    keyLight.position.set(3, 16, 7);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.left = -9;
    keyLight.shadow.camera.right = 9;
    keyLight.shadow.camera.top = 14;
    keyLight.shadow.camera.bottom = -22;
    keyLight.shadow.bias = -0.0005;
    this.scene.add(keyLight);

    // Focused warm pin-deck showcase spotlight
    const pinLight = new THREE.PointLight(0xfff3d4, 3.2, 22);
    pinLight.position.set(0, 3.8, PIN_HEAD_Z + 0.4);
    this.scene.add(pinLight);

    // Subtle boutique lounge cyan & warm amber rim lights
    const leftNeon = new THREE.PointLight(0x38d9ff, 1.1, 18);
    leftNeon.position.set(-4.2, 2.2, -9);
    const rightNeon = new THREE.PointLight(0xffb454, 1.1, 18);
    rightNeon.position.set(4.2, 2.2, -9);
    this.scene.add(leftNeon, rightNeon);

    // Dark polished lounge floor beneath the lanes
    const surround = new THREE.Mesh(
      new THREE.PlaneGeometry(8.6, 34.0),
      new THREE.MeshStandardMaterial({ color: 0x1a120d, roughness: 0.42, metalness: 0.12 }),
    );
    surround.rotation.x = -Math.PI / 2;
    surround.position.set(0, -0.06, -5.0);
    surround.receiveShadow = true;
    this.scene.add(surround);

    // Photorealistic glossy oiled maple bowling lane with high clearcoat mirror sheen
    const proMaple = loadArenaTexture("/assets/arenas/maple-lane-pro.webp", { repeatX: 1, repeatY: 6.5 });
    const procMaple = getOiledMapleTextures();
    const laneTex = proMaple ?? procMaple?.map ?? createLaneTexture();
    const lane = new THREE.Mesh(
      new THREE.BoxGeometry(LANE_HALF_W * 2, 0.14, 32.0),
      new THREE.MeshPhysicalMaterial({
        color: proMaple ? 0xfff8ee : 0xffffff,
        map: laneTex,
        ...(procMaple?.roughnessMap ? { roughnessMap: procMaple.roughnessMap } : {}),
        ...(procMaple?.bumpMap ? { bumpMap: procMaple.bumpMap, bumpScale: 0.005 } : {}),
        roughness: 0.14,
        metalness: 0.04,
        clearcoat: 0.95,
        clearcoatRoughness: 0.08,
        envMapIntensity: 1.4,
      }),
    );
    lane.position.set(0, -0.07, -4.9);
    lane.receiveShadow = true;
    this.ball.castShadow = true;
    this.scene.add(lane, this.fx.group);
    this.buildHall(lane.geometry, lane.material as THREE.Material);
    this.atmosphere = createAtmosphere(this.scene, "bowling-lounge");

    // Crisp USBC inlaid foul line, approach dots, and 7 dark walnut directional lane arrows
    const foulMat = new THREE.MeshStandardMaterial({ color: 0x18141e, roughness: 0.35, metalness: 0.25 });
    const foulAccentMat = new THREE.MeshBasicMaterial({ color: 0xf43f5e });
    const foulBar = new THREE.Mesh(new THREE.PlaneGeometry(LANE_HALF_W * 2, 0.12), foulMat);
    foulBar.rotation.x = -Math.PI / 2;
    foulBar.position.set(0, 0.004, -1.65);
    const foulLine = new THREE.Mesh(new THREE.PlaneGeometry(LANE_HALF_W * 2, 0.03), foulAccentMat);
    foulLine.rotation.x = -Math.PI / 2;
    foulLine.position.set(0, 0.006, -1.65);
    this.scene.add(foulBar, foulLine);

    const arrowMat = new THREE.MeshStandardMaterial({ color: 0x2b180a, roughness: 0.25, metalness: 0.05 });
    const centerArrowMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.25, metalness: 0.05 });
    const arrowShape = new THREE.Shape();
    arrowShape.moveTo(0, 0.28);
    arrowShape.lineTo(-0.085, -0.14);
    arrowShape.lineTo(0.085, -0.14);
    arrowShape.closePath();
    const arrowGeo = new THREE.ShapeGeometry(arrowShape);
    arrowGeo.rotateX(-Math.PI / 2);
    for (let i = -3; i <= 3; i++) {
      const a = new THREE.Mesh(arrowGeo, i === 0 ? centerArrowMat : arrowMat);
      a.position.set(i * 0.56, 0.005, -6.4 - (3 - Math.abs(i)) * 0.34);
      this.scene.add(a);
    }

    // Sleek dark oiled walnut lane-divider curbs outside the gutters (lets photorealistic lounge surround shine!)
    const curbWalnutMat = new THREE.MeshPhysicalMaterial({
      color: 0x2a1a12,
      roughness: 0.34,
      metalness: 0.08,
      clearcoat: 0.65,
      clearcoatRoughness: 0.2,
    });
    const brassTrimMat = new THREE.MeshStandardMaterial({ color: 0xc89b54, roughness: 0.28, metalness: 0.82 });
    for (const side of [-1, 1]) {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.18, 32.0), curbWalnutMat);
      curb.position.set(side * (LANE_HALF_W + 0.94), 0.01, -5.0);
      curb.receiveShadow = true;
      const trim = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, 32.0), brassTrimMat);
      trim.position.set(side * (LANE_HALF_W + 0.72), 0.11, -5.0);
      this.scene.add(curb, trim);
    }

    // Recessed brushed-graphite gutters outside the lane
    const gutterMat = new THREE.MeshStandardMaterial({ color: 0x0c0e14, roughness: 0.42, metalness: 0.38 });
    for (const side of [-1, 1]) {
      const gutter = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.12, 31.0), gutterMat);
      gutter.position.set(side * (LANE_HALF_W + 0.36), -0.1, -5.2);
      this.scene.add(gutter);
    }

    // Sleek illuminated bumper rails (sidkanter) along both edges of the lane
    const bumperGeo = new THREE.CylinderGeometry(0.078, 0.078, 20.0, 20);
    bumperGeo.rotateX(Math.PI / 2);

    const leftBumper = new THREE.Mesh(bumperGeo, this.leftBumperMat);
    leftBumper.position.set(-LANE_HALF_W - 0.02, 0.17, -10.3);
    const rightBumper = new THREE.Mesh(bumperGeo, this.rightBumperMat);
    rightBumper.position.set(LANE_HALF_W + 0.02, 0.17, -10.3);
    this.bumperGroup.add(leftBumper, rightBumper);
    this.scene.add(this.bumperGroup);

    // Brushed titanium support stanchions & low architectural rail base
    const postMat = new THREE.MeshStandardMaterial({ color: 0xd5deeb, roughness: 0.2, metalness: 0.85 });
    const skirtMat = new THREE.MeshStandardMaterial({ color: 0x1a1e2e, roughness: 0.38, metalness: 0.45 });
    for (const side of [-1, 1]) {
      const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 20.0), skirtMat);
      skirt.position.set(side * (LANE_HALF_W + 0.11), 0.08, -10.3);
      this.bumperGroup.add(skirt);

      for (let z = -1.2; z >= -19.2; z -= 3.0) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.048, 0.28, 12), postMat);
        post.position.set(side * (LANE_HALF_W + 0.12), 0.14, z);
        this.bumperGroup.add(post);
      }
    }

    // Sleek architectural dark-walnut & anodized charcoal pinsetter masking hood
    const hoodMat = new THREE.MeshStandardMaterial({ color: 0x171923, roughness: 0.36, metalness: 0.42 });
    const trimWalnutMat = new THREE.MeshStandardMaterial({ color: 0x452b1c, roughness: 0.48, metalness: 0.1 });
    const pinDeckBack = new THREE.Mesh(
      new THREE.BoxGeometry(LANE_HALF_W * 2 + 1.2, 1.9, 0.35),
      new THREE.MeshStandardMaterial({ color: 0x0b0c12, roughness: 0.85, metalness: 0.1 }),
    );
    pinDeckBack.position.set(0, 0.9, BACK_WALL_Z - 0.1);
    const hood = new THREE.Mesh(new THREE.BoxGeometry(7.8, 2.35, 2.2), hoodMat);
    hood.position.set(0, 3.05, -19.65);
    const hoodBottomTrim = new THREE.Mesh(new THREE.BoxGeometry(7.92, 0.11, 2.3), trimWalnutMat);
    hoodBottomTrim.position.set(0, 1.9, -19.62);
    this.scene.add(pinDeckBack, hood, hoodBottomTrim);

    // Subtle indirect glowing accent strips on pinsetter hood (pulsed on strikes via archMats)
    const accentCols = [0x38e8ff, 0xffb347];
    for (let i = 0; i < 2; i++) {
      const stripMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(accentCols[i]).multiplyScalar(1.5),
        toneMapped: false,
      });
      this.archMats.push(stripMat);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.045, 0.06), stripMat);
      strip.position.set(0, i === 0 ? 1.86 : 3.76, -18.52);
      this.scene.add(strip);
    }

    // Slim recessed overhead score display integrated into the masking hood
    const bannerFrame = new THREE.Mesh(
      new THREE.BoxGeometry(5.85, 1.48, 0.12),
      new THREE.MeshStandardMaterial({ color: 0x0c0f18, roughness: 0.28, metalness: 0.6 }),
    );
    bannerFrame.position.set(0, 2.84, -18.54);
    const bannerScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(5.6, 1.32),
      new THREE.MeshBasicMaterial({ map: this.bannerTexture }),
    );
    bannerScreen.position.set(0, 2.84, -18.47);
    this.scene.add(bannerFrame, bannerScreen);

    // Approach setup + soft ball contact shadow
    this.teeMat.visible = false;
    this.tee.visible = false;
    (this.readyRing.material as THREE.MeshBasicMaterial).opacity = 0.32;
    this.readyRing.position.set(0, 0.016, TEE_Z);
    this.ballShadow.position.set(0, 0.012, TEE_Z);
    this.scene.add(this.readyRing, this.ballShadow, this.ball, this.trail.line);
  }

  /**
   * The room around the lane: two more lanes on each side with their own pins, gutters, ball
   * returns and score screens, one masking unit running wall to wall, side walls, and a ceiling
   * with light panels. All geometry — no backdrop picture.
   */
  private buildHall(laneGeo: THREE.BufferGeometry, laneMat: THREE.Material): void {
    const hall = new THREE.Group();
    const frontZ = 15;
    const backZ = -22.6;
    const depth = frontZ - backZ;
    const midZ = (frontZ + backZ) / 2;

    const subFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(HALL_HALF_W * 2, depth),
      new THREE.MeshStandardMaterial({ color: 0x17110d, roughness: 0.5, metalness: 0.1 }),
    );
    subFloor.rotation.x = -Math.PI / 2;
    subFloor.position.set(0, -0.065, midZ);
    subFloor.receiveShadow = true;
    hall.add(subFloor);

    // The approach: one wooden floor in front of every foul line.
    const approach = new THREE.Mesh(
      new THREE.PlaneGeometry(HALL_HALF_W * 2, frontZ + 1.65),
      new THREE.MeshPhysicalMaterial({ color: 0x8f6238, roughness: 0.32, metalness: 0.02, clearcoat: 0.5, clearcoatRoughness: 0.25 }),
    );
    approach.rotation.x = -Math.PI / 2;
    approach.position.set(0, -0.012, (frontZ - 1.65) / 2);
    approach.receiveShadow = true;
    hall.add(approach);

    const gutterMat = new THREE.MeshStandardMaterial({ color: 0x0c0e14, roughness: 0.42, metalness: 0.38 });
    const curbMat = new THREE.MeshPhysicalMaterial({ color: 0x2a1a12, roughness: 0.34, metalness: 0.08, clearcoat: 0.65, clearcoatRoughness: 0.2 });
    const hoodMat = new THREE.MeshStandardMaterial({ color: 0x171923, roughness: 0.36, metalness: 0.42 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x452b1c, roughness: 0.48, metalness: 0.1 });
    const pitMat = new THREE.MeshStandardMaterial({ color: 0x0b0c12, roughness: 0.85, metalness: 0.1 });
    const foulMat = new THREE.MeshBasicMaterial({ color: 0xf43f5e });
    const returnMat = new THREE.MeshStandardMaterial({ color: 0x20222c, roughness: 0.3, metalness: 0.6 });
    const ballCols = [0x2d6cdf, 0xd9342b, 0x2fa866, 0xe0a020, 0x8a3fd0];
    const ballGeo = new THREE.SphereGeometry(0.27, 20, 14);

    const lanes = [-2, -1, 1, 2];
    const pinMesh = new THREE.InstancedMesh(
      createPinGeometry(),
      new THREE.MeshStandardMaterial({ color: 0xfffaf0, roughness: 0.2, emissive: 0x2a2620 }),
      lanes.length * 10,
    );
    const m4 = new THREE.Matrix4();
    let pinIdx = 0;

    for (const k of lanes) {
      const x0 = k * LANE_PITCH;
      const lane = new THREE.Mesh(laneGeo, laneMat);
      lane.position.set(x0, -0.07, -4.9);
      lane.receiveShadow = true;
      hall.add(lane);

      const foul = new THREE.Mesh(new THREE.PlaneGeometry(LANE_HALF_W * 2, 0.05), foulMat);
      foul.rotation.x = -Math.PI / 2;
      foul.position.set(x0, 0.006, -1.65);
      hall.add(foul);

      for (const side of [-1, 1]) {
        const gutter = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.12, 31.0), gutterMat);
        gutter.position.set(x0 + side * GUTTER_X, -0.1, -5.2);
        hall.add(gutter);
      }
      // The curb on the far side of this lane (the near one is shared with its neighbour).
      const outer = Math.sign(k);
      const curb = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.18, 32.0), curbMat);
      curb.position.set(x0 + outer * (LANE_HALF_W + 0.94), 0.01, -5.0);
      hall.add(curb);

      for (let row = 0; row < 4; row++) {
        for (let col = 0; col <= row; col++) {
          m4.makeTranslation(x0 + (col - row / 2) * PIN_COL_STEP, 0, PIN_HEAD_Z - row * PIN_ROW_STEP);
          this.sideHomes.push(m4.clone());
          pinMesh.setMatrixAt(pinIdx++, m4);
        }
      }

      const pit = new THREE.Mesh(new THREE.BoxGeometry(LANE_PITCH, 1.9, 0.35), pitMat);
      pit.position.set(x0, 0.9, BACK_WALL_Z - 0.1);
      const hood = new THREE.Mesh(new THREE.BoxGeometry(LANE_PITCH, 2.35, 2.2), hoodMat);
      hood.position.set(x0, 3.05, -19.65);
      const hoodTrim = new THREE.Mesh(new THREE.BoxGeometry(LANE_PITCH, 0.11, 2.3), trimMat);
      hoodTrim.position.set(x0, 1.9, -19.62);
      hall.add(pit, hood, hoodTrim);

      const screen = new THREE.Mesh(
        new THREE.PlaneGeometry(5.6, 1.32),
        new THREE.MeshBasicMaterial({ map: createLaneScreenTexture(k + 3) }),
      );
      screen.position.set(x0, 2.84, -18.52);
      hall.add(screen);
    }
    pinMesh.instanceMatrix.needsUpdate = true;
    this.sideRack=pinMesh;
    hall.add(pinMesh);

    // Kickback boards between the pin decks and a ball return on every second curb.
    for (let b = -2; b <= 2; b++) {
      const bx = (b + (b < 0 ? 0.5 : -0.5)) * LANE_PITCH;
      if (b === 0) continue;
      const kick = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.9, 4.2), hoodMat);
      kick.position.set(bx, 0.95, -18.7);
      hall.add(kick);
    }
    for (const bx of [-0.5 * LANE_PITCH, 0.5 * LANE_PITCH, -1.5 * LANE_PITCH, 1.5 * LANE_PITCH]) {
      const unit = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.62, 2.3), returnMat);
      unit.position.set(bx, 0.31, 1.2);
      unit.castShadow = true;
      const hoodCap = new THREE.Mesh(new THREE.SphereGeometry(0.42, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2), returnMat);
      hoodCap.position.set(bx, 0.62, 0.35);
      hall.add(unit, hoodCap);
      for (let i = 0; i < 3; i++) {
        const b = new THREE.Mesh(
          ballGeo,
          new THREE.MeshPhysicalMaterial({ color: ballCols[(i + Math.abs(Math.round(bx))) % ballCols.length], roughness: 0.12, clearcoat: 1 }),
        );
        b.position.set(bx, 0.62 + 0.25, 1.0 + i * 0.56);
        b.castShadow = true;
        hall.add(b);
      }
    }

    // Wall above the masking units, side walls, and the ceiling.
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x251b2e, roughness: 0.82 });
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(HALL_HALF_W * 2, HALL_CEIL_Y - 4.2, 0.4), wallMat);
    backWall.position.set(0, (HALL_CEIL_Y + 4.2) / 2, -20.4);
    hall.add(backWall);
    // The masking unit carries on to the side walls past the outer lanes.
    const outerW = HALL_HALF_W - 2.5 * LANE_PITCH;
    if (outerW > 0.05) {
      for (const side of [-1, 1]) {
        const filler = new THREE.Mesh(new THREE.BoxGeometry(outerW, 4.3, 2.2), hoodMat);
        filler.position.set(side * (2.5 * LANE_PITCH + outerW / 2), 2.1, -19.65);
        hall.add(filler);
      }
    }
    const stripCols = [0x38d9ff, 0xffb454];
    for (let s = 0; s < 2; s++) {
      const side = s === 0 ? -1 : 1;
      const wall = new THREE.Mesh(new THREE.PlaneGeometry(depth, HALL_CEIL_Y), wallMat);
      wall.rotation.y = -side * Math.PI / 2;
      wall.position.set(side * HALL_HALF_W, HALL_CEIL_Y / 2, midZ);
      const wainscot = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.3, depth), trimMat);
      wainscot.position.set(side * (HALL_HALF_W - 0.06), 0.65, midZ);
      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, 0.07, depth),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(stripCols[s]).multiplyScalar(1.4), toneMapped: false }),
      );
      strip.position.set(side * (HALL_HALF_W - 0.1), 1.42, midZ);
      hall.add(wall, wainscot, strip);
    }
    const ceiling = new THREE.Mesh(
      new THREE.PlaneGeometry(HALL_HALF_W * 2, depth),
      new THREE.MeshStandardMaterial({ color: 0x36324a, emissive: 0x14101f, roughness: 0.8 }),
    );
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.set(0, HALL_CEIL_Y, midZ);
    hall.add(ceiling);
    const panelMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffe9c4).multiplyScalar(1.25), toneMapped: false });
    const beamMat = new THREE.MeshStandardMaterial({ color: 0x0d0c12, roughness: 0.7 });
    for (let k = -2; k <= 2; k++) {
      for (const z of [9, 2.5, -4, -10.5, -16.5]) {
        const panel = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.05, 2.6), panelMat);
        panel.position.set(k * LANE_PITCH, HALL_CEIL_Y - 0.04, z);
        hall.add(panel);
      }
      if (k < 2) {
        const beam = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.4, depth), beamMat);
        beam.position.set((k + 0.5) * LANE_PITCH, HALL_CEIL_Y - 0.2, midZ);
        hall.add(beam);
      }
    }
    const cove = new THREE.MeshBasicMaterial({color:0xffbd73});
    for (const k of [-1.5,-.5,.5,1.5]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(.13,.08,depth),cove);
      strip.position.set(k*LANE_PITCH,HALL_CEIL_Y-.41,midZ);
      hall.add(strip);
    }
    hall.add(new THREE.HemisphereLight(0xffdfbf,0x645076,.42));
    this.scene.add(hall);

    this.trophies = buildFindBoard("trophies", { width: 1.9 });
    if (this.trophies) {
      this.trophies.group.position.set(-6.3, 2.25, -5);
      this.trophies.group.rotation.y = 0.3;
      this.scene.add(this.trophies.group);
    }
  }

  private buildPins(): void {
    const pinGeo = createPinGeometry();
    const whiteMat = new THREE.MeshPhysicalMaterial({
      color: 0xfffcf4,
      roughness: 0.1,
      metalness: 0.04,
      clearcoat: 0.96,
      clearcoatRoughness: 0.05,
      envMapIntensity: 1.35,
    });
    const redMat = new THREE.MeshStandardMaterial({
      color: 0xe6203b,
      roughness: 0.28,
    });
    const stripeGeo = new THREE.TorusGeometry(0.082, 0.018, 8, 18);
    stripeGeo.rotateX(Math.PI / 2);

    // Classic 1-2-3-4 triangle formation
    for (let row = 0; row < 4; row++) {
      const count = row + 1;
      const z = PIN_HEAD_Z - row * PIN_ROW_STEP;
      for (let col = 0; col < count; col++) {
        const x = (col - (count - 1) / 2) * PIN_COL_STEP;
        const group = new THREE.Group();
        const body = new THREE.Mesh(pinGeo, whiteMat);
        body.castShadow = true;
        body.receiveShadow = true;
        const stripe1 = new THREE.Mesh(stripeGeo, redMat);
        stripe1.position.y = 0.64;
        const stripe2 = new THREE.Mesh(stripeGeo, redMat);
        stripe2.position.y = 0.71;
        stripe2.scale.setScalar(0.92);
        group.add(body, stripe1, stripe2);

        const home = new THREE.Vector3(x, 0, z);
        group.position.copy(home);
        this.scene.add(group);

        this.pins.push({
          mesh: group,
          home,
          pos: home.clone(),
          vel: new THREE.Vector3(),
          rot: new THREE.Euler(),
          angVel: new THREE.Vector3(),
          knocked: false,
          delay: 0,
          triggered: false,
        });
      }
    }
  }

  private buildParticles(): void {
    const sparkGeo = new THREE.OctahedronGeometry(0.09, 0);
    for (let i = 0; i < 28; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0xffe46b : 0x5cf2ff });
      const mesh = new THREE.Mesh(sparkGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.sparks.push({
        mesh,
        vel: new THREE.Vector3(),
        angVel: new THREE.Vector3(),
        life: 0,
        maxLife: 0.45,
      });
    }

    const confettiColors = [0xff4fd8, 0x38e8ff, 0xffe14d, 0x4dff88, 0xff6b3d];
    const confGeo = new THREE.PlaneGeometry(0.22, 0.14);
    for (let i = 0; i < 72; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: confettiColors[i % confettiColors.length],
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(confGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.confetti.push({
        mesh,
        vel: new THREE.Vector3(),
        angVel: new THREE.Vector3(),
        life: 0,
        maxLife: 1.5,
      });
    }
  }

  private drawBanner(title: string, sub: string, celebrate: boolean): void {
    const ctx = this.bannerCanvas.getContext("2d");
    if (!ctx) return;
    const w = this.bannerCanvas.width;
    const h = this.bannerCanvas.height;

    ctx.fillStyle = celebrate ? "#2e0d4d" : "#0e1430";
    ctx.fillRect(0, 0, w, h);

    // Glowing border
    ctx.strokeStyle = celebrate ? "#ffe14d" : this.strikeRate === 100 ? "#ff4fd8" : "#38e8ff";
    ctx.lineWidth = celebrate ? 14 : 8;
    ctx.strokeRect(8, 8, w - 16, h - 16);

    // Main title
    ctx.fillStyle = celebrate ? "#ffe44d" : "#ffffff";
    ctx.font = "900 66px 'Avenir Next', system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(title, w / 2, h * 0.42);

    // Subtitle
    ctx.fillStyle = celebrate ? "#7affc8" : "#9be7ff";
    ctx.font = "700 30px 'Avenir Next', system-ui, sans-serif";
    ctx.fillText(sub, w / 2, h * 0.78);

    this.bannerTexture.needsUpdate = true;
  }

  private mountHud(): void {
    if (typeof document === "undefined" || !document.body || typeof document.createElement !== "function") {
      return;
    }
    if (!this.hudBtn) {
      const btn = document.createElement("button");
      btn.className = "bw-strike-btn";
      btn.type = "button";
      btn.dataset.bowlingStrikeToggle = "1";
      btn.addEventListener("pointerdown", (e) => e.stopPropagation());
      btn.addEventListener("click", (e) => { e.stopPropagation(); this.toggleStrikeRate(); });
      document.body.appendChild(btn);
      this.hudBtn = btn;
      const lane = document.createElement("div");
      lane.className = "bw-lane-btn";
      lane.setAttribute("role", "group");
      lane.addEventListener("pointerdown", e => e.stopPropagation());
      for (const enabled of [true, false]) {
        const option = document.createElement("button");
        option.type = "button";
        option.onclick = e => {
          e.stopPropagation();
          this.setChallenge(enabled);
        };
        this.laneOptions.push(option);
        lane.appendChild(option);
      }
      this.laneButton=lane;
      document.body.appendChild(lane);
      this.unsubLocale = onLocaleChange(() => {
        this.updateHudButton();
        this.updateLaneButton();
      });
    }
    this.updateHudButton();

    if (!this.keyHandler && typeof window !== "undefined" && typeof window.addEventListener === "function") {
      this.keyHandler = (e: KeyboardEvent) => {
        if (e.repeat || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || document.querySelector("dialog[open]")) return;
        if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
        if (e.key === "s" || e.key === "S") {
          this.toggleStrikeRate();
        }
      };
      window.addEventListener("keydown", this.keyHandler);
    }
  }

  private unmountHud(): void {
    this.laneButton?.remove();
    this.laneButton=null;
    this.laneOptions.length = 0;
    this.unsubLocale?.();
    this.unsubLocale = null;
    if (this.hudBtn) {
      this.hudBtn.remove();
      this.hudBtn = null;
    }
    if (this.keyHandler && typeof window !== "undefined" && typeof window.removeEventListener === "function") {
      window.removeEventListener("keydown", this.keyHandler);
      this.keyHandler = null;
    }
  }

  private updateHudButton(): void {
    if (!this.hudBtn) return;
    this.hudBtn.setAttribute("aria-keyshortcuts", "S");
    this.hudBtn.title = L("Klicka eller tryck S för att byta skruvhjälp. I autoläget får vuxna hjälp med vartannat snett klot och barn med tre av fyra.", "Click or press S to change hook assistance for off-target balls. Auto helps adults on 1 in 2 misses and kids on 3 in 4.");
    if (this.strikeRate === 0) {
      this.hudBtn.textContent = L("Skruvhjälp av\nÖppna rännor", "Hook assist off\nOpen gutters");
      this.hudBtn.style.background = "rgba(22, 34, 46, 0.86)";
      this.hudBtn.style.color = "#cbd5e1";
      this.hudBtn.style.border = "1px solid rgba(255, 255, 255, 0.16)";
    } else if (this.strikeRate === 100) {
      this.hudBtn.textContent = L("Skruvhjälp på\nAlla sneda klot", "Hook assist on\nEvery off-target ball");
      this.hudBtn.style.background = "#1e88e5";
      this.hudBtn.style.color = "#ffffff";
      this.hudBtn.style.border = "1px solid #60a5fa";
    } else {
      this.hudBtn.textContent = L("Skruvar in sneda klot\nOftare för barn", "Hooks wayward balls\nMore often for kids");
      this.hudBtn.style.background = "rgba(20, 42, 68, 0.9)";
      this.hudBtn.style.color = "#ffffff";
      this.hudBtn.style.border = "1px solid rgba(30, 136, 229, 0.85)";
    }
  }

  setStrikeRate(rate: StrikeRateMode): void {
    this.strikeRate = rate;
    saveStrikeRate(rate);
    this.updateHudButton();
    if (this.phase === "ready") this.showLane();
  }

  toggleStrikeRate(): void {
    this.audio.ui();
    this.setStrikeRate(this.strikeRate === 0 ? 50 : this.strikeRate === 50 ? 100 : 0);
  }

  private modeTitle(): string {
    return this.strikeRate === 0 ? "BOWLING" : "BUMPER BOWLING";
  }

  private modeLine(): string {
    if (this.strikeRate === 100) return L("Strike-hjälp 100 % — klotet skruvar alltid in i mitten", "Strike help 100% — the ball always hooks into the middle");
    if (this.strikeRate === 50) return L("Sidkanter på · Automatisk skruvhjälp", "Bumpers on · Auto hook");
    return L("Utan hjälp — rännor, inga sidkanter", "No help — gutters, no bumpers");
  }

  private modeShort(): string {
    return this.strikeRate === 0 ? L("utan hjälp", "no help") : this.strikeRate === 50 ? L("Automatisk skruv", "Auto hook") : L("Full skruvhjälp", "Full hook assist");
  }

  start(): void {
    this.shots = 0;
    this.strikes = 0;
    this.totalPins = 0;
    this.totalBumperBounces = 0;
    this.score = 0;
    this.lastOutcome = null;
    this.assistance.reset();
    this.lastStats = null;
    this.scene.add(this.challenge.root);
    this.mountHud();
    this.resetRoll();
    this.ctx.setChoice(null);
    this.ctx.showResults(false);
    this.ctx.showStats(null);
    this.ctx.setHint(L("🎳 Fäll käglorna!", "🎳 Knock them down!"));
    this.drawBanner(
      this.modeTitle(),
      this.modeLine(),
      false,
    );
    this.round = new BowlingRound();
    this.showLane();
  }

  restart(): void {
    this.start();
  }

  gates(): { ready: boolean; shot: boolean } {
    return { ready: this.phase === "ready", shot: this.phase === "ready" };
  }

  onBallReady(_event: BallReadyEvent): void {
    if (this.phase !== "ready") return;
    this.readyRing.visible = true;
  }

  onImpact(): void {
    if (this.phase !== "ready") return;
    this.audio.hit();
  }

  private resetPins(): void {
    const rack = this.classic ? classicRack : this.round.rack;
    for (const [id, pin] of this.pins.entries()) {
      const spot = rack[id];
      pin.mesh.visible = !!spot && (this.classic || !this.round.fallen.has(id));
      pin.knocked = false;
      if (!pin.mesh.visible) continue;
      pin.home.set(spot.x, 0, PIN_HEAD_Z - spot.row * PIN_ROW_STEP);
      pin.pos.copy(pin.home);
      pin.vel.set(0, 0, 0);
      pin.rot.set(0, 0, 0);
      pin.angVel.set(0, 0, 0);
      pin.knocked = false;
      pin.triggered = false;
      pin.delay = 0;
      pin.mesh.position.copy(pin.home);
      pin.mesh.rotation.set(0, 0, 0);
      pin.mesh.visible = true;
    }
  }

  private resetRoll(): void {
    this.phase = "ready";
    this.timer = 0;
    this.shotResolved = false;
    this.bumperBounces = 0;
    this.pinsDownThisShot = 0;
    this.strikeFlash = 0;
    this.pos.set(0, BALL_RADIUS, TEE_Z);
    this.vel.set(0, 0, 0);
    this.sidespinAccel = 0;
    this.hookDecided = false;
    this.hookTargetX = null;
    this.inGutter = false;
    this.bumperGroup.visible = this.strikeRate !== 0;
    this.ball.position.copy(this.pos);
    this.ballShadow.position.set(this.pos.x, 0.012, this.pos.z);
    this.ball.rotation.set(0, 0, 0);
    this.ball.visible = true;
    this.tee.visible = false;
    this.readyRing.visible = true;
    this.trail.clear();
    this.crossed=false;
    if(this.sideRack && this.sideHits.length) {
      for(const i of this.sideHits) this.sideRack.setMatrixAt(i,this.sideHomes[i]);
      this.sideRack.instanceMatrix.needsUpdate=true;
      this.sideHits=[];
    }
    if (this.classic) this.resetPins();
    this.camera.position.set(0, READY_CAM_Y, READY_CAM_Z);
    this.camLook.set(0, 0.85, -14.5);
    this.camera.lookAt(this.camLook);
  }

  /** Shift + click: the ball is rolled over the spot under the mouse (on the lane, or among the pins), and on. */
  clickTarget(event: PointerEvent): ClickSpot | null {
    if (this.phase !== "ready") return null;
    const { origin, direction } = pointerRay(event, this.camera).ray;
    let spot: ClickSpot;
    const t = direction.y < -1e-5 ? -origin.y / direction.y : Infinity;
    const gz = origin.z + direction.z * t;
    if (Number.isFinite(t) && t >= 0 && gz > PIN_CONTACT_Z + 0.05) {
      spot = { x: origin.x + direction.x * t, y: BALL_RADIUS, z: gz };
    } else {
      const tg = (PIN_CONTACT_Z - origin.z) / Math.min(-1e-5, direction.z);
      spot = { x: origin.x + direction.x * tg, y: BALL_RADIUS, z: PIN_CONTACT_Z };
    }
    const from = this.pos;
    const near = TEE_Z - 2;
    if (spot.z <= from.z - 1e-3) {
      // Extend a too-near click forward along the same direction to the minimum rolling distance.
      if (spot.z > near) {
        const dz = from.z - spot.z;
        const k = (from.z - near) / dz;
        spot.x = from.x + (spot.x - from.x) * k;
        spot.z = near;
      }
      if (playerAssistLevel(getParty().active) < 3 && !this.strikeRate && Math.abs(spot.x)>=LANE_PITCH-LANE_HALF_W && spot.z<-12)
        return clampAlongShot(spot,from,{minX:-LANE_PITCH-LANE_HALF_W,maxX:LANE_PITCH+LANE_HALF_W,minZ:PIN_CONTACT_Z});
      // Stop at the first side bumper or at the pins, keeping the direction from the ball.
      return clampAlongShot(spot, from, { minX: -BUMPER_LIMIT_X, maxX: BUMPER_LIMIT_X, minZ: PIN_CONTACT_Z });
    }
    // A click level with or behind the ball cannot be rolled toward: the bowling ball only rolls forward.
    spot.z = near;
    spot.x = Math.min(BUMPER_LIMIT_X, Math.max(-BUMPER_LIMIT_X, spot.x));
    return spot;
  }

  onShot(event: ShotEvent): void {
    if (this.phase !== "ready") return;
    this.followTracker.reset();
    this.assistance.beginShot();
    this.phase = "roll";
    this.shots += 1;
    this.shotResolved = false;
    this.hookDecided = false;
    this.hookTargetX = null;
    this.inGutter = false;
    this.bumperBounces = 0;
    this.pinsDownThisShot = 0;
    this.timer = 0;
    this.tee.visible = false;
    this.readyRing.visible = false;
    this.trail.clear();
    this.trail.push(this.pos.x, this.pos.y, this.pos.z);

    const launch = launchFromShot(event);
    this.golfDelivery = !this.classic && !event.landAt &&
      (event.ballSpeedMs !== undefined || event.launchAngle !== undefined ||
        event.sidespinRpm !== undefined || event.spinAxisDeg !== undefined);
    const angle = launch.launchAngle;
    let laneSpeed = clamp(7.2 + (launch.ballSpeedMs - 5.0) * 0.34, 7.2, 22.0);
    const chip = this.golfDelivery && angle > .08;
    // Preserve short-shot ballistic carry and launch slope using the lane's
    // gravity. Compress long drives so the first bounce precedes the rack.
    if (chip) {
      const horizontal = launch.ballSpeedMs * Math.cos(angle) * Math.sqrt(14.5 / 9.81);
      laneSpeed = clamp(horizontal, 7.2, Math.min(22, Math.sqrt(15 * 14.5 / (2 * Math.tan(angle)))));
    }
    const dir = clamp(launch.direction, -0.95, 0.95);
    const vx = Math.sin(dir) * laneSpeed;
    const vz = -Math.max(Math.cos(dir) * laneSpeed, 6.4);
    const vy = chip ? laneSpeed * Math.tan(angle) : launch.launchAngle > 0.08 ? Math.sin(launch.launchAngle) * Math.min(laneSpeed * 0.48, 8.2) : 0;

    this.vel.set(vx, vy, vz);
    // Positive spin bends right. A monitor can provide either signed side
    // RPM or axis tilt. Never add them together when it reports both.
    const spin = this.golfDelivery && event.sidespinRpm === undefined
      ? launch.backspinRpm * Math.tan(clamp(event.spinAxisDeg ?? 0,-75,75) * Math.PI / 180)
      : launch.sidespinRpm;
    const shaped = this.golfDelivery && Math.abs(spin) >= 150;
    this.sidespinAccel = this.golfDelivery
      ? clamp(spin / 1000, -1.6, 1.6) * .019 * vz * vz
      : clamp(spin * .00055, -2.4, 2.4);
    if (shaped && !this.assistance.junior) this.hookDecided = true;
    if (event.landAt) {
      // played with the mouse: straight over the spot that was clicked, and nothing bends it
      const pace = 15;
      const time = -Math.log(1 - ((this.pos.z - event.landAt.z) * 0.08) / pace) / 0.08;
      this.vel.set((event.landAt.x - this.pos.x) / time, 0, -pace);
      if (!this.assistance.junior && !this.strikeRate && Math.abs(event.landAt.x)>=LANE_PITCH-LANE_HALF_W)
        this.vel.y=7.2;
      this.sidespinAccel = 0;
      this.hookDecided = true;
    }

    this.audio.whoosh();
    this.lastStats = {
      shotLabel: L("Bowling · Klot ", "Bowling · Ball ") + this.shots,
      measured: Boolean(event.ballSpeedMs),
      distanceM: 18,
      ballSpeedMs: launch.ballSpeedMs,
      launchAngleDeg: (launch.launchAngle * 180) / Math.PI,
      scoreLabel: this.classic ? "Strikes" : L("Stjärnor", "Stars"),
      scoreValue: this.classic ? String(this.strikes) : this.round.stars + "/30",
    };
    this.ctx.showStats(this.lastStats);
    this.ctx.setHint(shaped ? (spin > 0 ? L("Skruv åt höger ↗", "Curving right ↗") : L("Skruv åt vänster ↖", "Curving left ↖"))
      : chip ? L("Chip", "Chip") : L("Klotet rullar mot käglorna…", "The ball rolls toward the pins…"));
  }

  private spawnSparks(x: number, y: number, z: number, bumperSide: -1 | 1): void {
    let spawned = 0;
    for (const p of this.sparks) {
      if (p.life > 0) continue;
      p.life = 0.38 + (spawned % 4) * 0.06;
      p.maxLife = p.life;
      p.mesh.position.set(x, y, z);
      p.mesh.visible = true;
      p.mesh.scale.setScalar(1);
      const spread = ((spawned % 7) - 3) * 0.65;
      p.vel.set(
        -bumperSide * (2.6 + (spawned % 5) * 0.7),
        2.0 + (spawned % 4) * 0.8,
        spread,
      );
      p.angVel.set(6, 8, 5);
      spawned += 1;
      if (spawned >= 10) break;
    }
  }

  private spawnConfetti(): void {
    for (let i = 0; i < this.confetti.length; i++) {
      const c = this.confetti[i];
      c.life = 1.2 + (i % 6) * 0.16;
      c.maxLife = c.life;
      const angle = (i / this.confetti.length) * Math.PI * 2;
      const radius = 0.4 + (i % 5) * 0.45;
      c.mesh.position.set(
        Math.cos(angle) * radius,
        1.5 + (i % 4) * 0.45,
        PIN_HEAD_Z - 0.8 + Math.sin(angle) * radius * 0.5,
      );
      c.mesh.visible = true;
      c.vel.set(
        Math.cos(angle) * (2.5 + (i % 4) * 0.9),
        3.6 + (i % 5) * 0.85,
        Math.sin(angle) * 2.2 + 1.4,
      );
      c.angVel.set(5 + (i % 5), 7 + (i % 4), 4 + (i % 6));
    }
  }

  private triggerPins(): void {
    if (this.shotResolved) return;
    this.shotResolved = true;
    this.phase = "resolve";
    this.timer = 0;

    // The result comes from where the ball actually meets the pins — no strikes from the edge.
    // Help never changes the count: it bends the ball into the pocket on the way down the lane.
    let isStrike = !this.inGutter && Math.abs(this.pos.x) <= this.pocketHalfWidth();
    const reach = this.strikeRate === 0 ? PIN_REACH - 0.15 : this.assistance.junior ? PIN_REACH + 0.2 : PIN_REACH;

    // Sort pins by distance from ball impact point for realistic chain-reaction wave
    const ranked = this.pins
      .map((pin, id) => ({
        pin, id,
        dist: Math.hypot(pin.home.x - this.pos.x, pin.home.z - this.pos.z),
        off: Math.abs(pin.home.x - this.pos.x),
      }))
      .filter(r => r.pin.mesh.visible)
      .sort((a, b) => a.dist - b.dist);

    let countToKnock = 10;
    let earned = 0;
    if (!this.classic) {
      // Only a pocket that still contains pins can transfer energy to its bank.
      const hits = ranked.filter(r => !this.crossed && !this.inGutter && (
        r.off <= reach || Math.abs(this.pos.x - this.round.rack[r.id].pocket) <= this.pocketHalfWidth()
      ));
      countToKnock = hits.length;
      ranked.splice(0, ranked.length, ...hits);
      earned = this.round.record(hits.map(r => r.id));
      isStrike = earned > 0 && this.round.rolls === 1;
    } else if (!isStrike) {
      // Pins on the ball's line go down, the ones it never came near stay up.
      countToKnock = this.inGutter ? 0 : Math.min(9, ranked.filter((r) => r.off <= reach).length);
      ranked.sort((a, b) => a.off - b.off || a.dist - b.dist);
    }

    const impactSpeed = Math.max(Math.hypot(this.vel.x, this.vel.z), 9.0);
    for (let i = 0; i < countToKnock; i++) {
      const { pin, dist } = ranked[i];
      pin.knocked = true;
      pin.delay = Math.min(dist * 0.045, 0.18);
      pin.triggered = false;

      const dx = pin.home.x - this.pos.x;
      const dz = pin.home.z - this.pos.z;
      const len = Math.max(Math.hypot(dx, dz), 0.15);
      const sideKick = (dx / len) * (3.2 + (i % 3) * 1.1) + ((i % 2 === 0 ? 1 : -1) * 1.2);
      const backKick = (dz / len) * (impactSpeed * 0.45) - 3.0;
      const upKick = isStrike ? 3.8 + (i % 4) * 0.85 : 2.6 + (i % 3) * 0.6;

      // Transfer the actual incoming lateral momentum, including a bend
      // back towards the pocket or a deflection from a rail.
      const lateral = this.golfDelivery && i === 0 ? (dx / len) * 3.2 + .68 * this.vel.x : sideKick;
      pin.vel.set(lateral, upKick, backKick);
      pin.angVel.set(
        (i % 2 === 0 ? 1 : -1) * (8 + (i % 5) * 1.8),
        (i % 3 - 1) * 6,
        (dx >= 0 ? -1 : 1) * (7 + (i % 4) * 2.1),
      );
    }

    this.pinsDownThisShot = countToKnock;
    kidsResult(countToKnock > 0 ? (isStrike ? "super" : "hit") : "miss", kidsScreenOf(this.ball.position, this.camera), isStrike ? "STRIKE!" : undefined);
    this.totalPins += countToKnock;

    const movingOn = !this.classic && this.round.done && this.round.remaining > 0;
    const nextLane = () => this.level === lanes.length - 1 ? "★ " + this.round.stars + "/30"
      : L("Nästa · ", "Next · ") + L(lanes[this.level+1][0], lanes[this.level+1][1]);
    if (this.crossed && this.sideRack) {
      for (let i=0;i<this.sideHomes.length;i++) {
        const x=this.sideHomes[i].elements[12];
        if(Math.abs(x-this.pos.x)<1.12) this.sideHits.push(i);
      }
      this.lastOutcome="pins";
      if(this.sideHits.length) this.audio.collapse();
      const sub = movingOn ? nextLane() : L("Grannens käglor räknas inte","Those pins don't count");
      this.drawBanner(L("FEL BANA!", "WRONG LANE!"), sub, false);
      this.ctx.setHint(L("På grannbanan · 0 poäng","Wrong lane · 0 points") + (movingOn ? " · " + sub : ""));
    } else if (!this.classic) {
      this.lastOutcome = isStrike ? "strike" : "pins";
      this.score += countToKnock * 15 + earned * 50;
      if (isStrike) this.strikes++;
      if (countToKnock) this.audio.collapse();
      else this.audio.blockHit();
      const left = this.round.remaining;
      const result = earned ? "★".repeat(earned) + " " + (isStrike ? "STRIKE!" : L("Klart!", "Clear!"))
        : movingOn ? (this.round.rack.length-left) + "/" + this.round.rack.length + L(" käglor", " pins")
        : countToKnock ? L("Bra träff!", "Nice hit!") : L("Försök igen", "Try again");
      const next = this.round.done ? nextLane() : left + L(" kvar", " left");
      if (earned) {
        this.strikeFlash = 1.4;
        this.spawnConfetti();
        this.audio.goal();
      }
      this.drawBanner(result, next, !!earned);
      this.ctx.setHint(result + " · " + next);
    } else if (isStrike) {
      this.strikes += 1;
      this.score += 300;
      this.lastOutcome = "strike";
      this.strikeFlash = 1.4;
      this.spawnConfetti();
      this.audio.collapse();
      this.audio.goal();
      this.audio.cheer();

      const bounceNote = this.bumperBounces > 0
        ? " efter " + this.bumperBounces + " kantstuds" + (this.bumperBounces > 1 ? "ar" : "") + "!"
        : "!";
      this.drawBanner("STRIKE!", L("Alla 10 käglor ner", "All 10 pins down") + bounceNote, true);
      this.ctx.setHint(L("STRIKE! Alla 10 käglor ner", "STRIKE! All 10 pins down") + bounceNote + " · Strikes: " + this.strikes);
    } else if (countToKnock === 0) {
      this.lastOutcome = "pins";
      this.audio.blockHit();
      this.drawBanner(
        this.inGutter ? L("RÄNNA!", "GUTTER!") : L("MISS!", "MISS!"),
        this.inGutter ? L("Klotet gick i rännan — sikta mer mot mitten", "The ball went in the gutter — aim nearer the middle") : L("Klotet gick förbi käglorna", "The ball went past the pins"),
        false,
      );
      this.ctx.setHint(L("0 av 10 käglor · Strikes: ", "0 of 10 pins · Strikes: ") + this.strikes);
    } else {
      this.score += countToKnock * 15;
      this.lastOutcome = "pins";
      this.audio.blockHit();
      this.audio.collapse();
      this.drawBanner(countToKnock + L(" / 10 KÄGLOR!", " / 10 PINS!"), L("Snyggt rull! Redo för nästa klot", "Nice roll! Ready for the next ball"), false);
      this.ctx.setHint(countToKnock + L(" av 10 käglor ner! · Strikes: ", " of 10 pins down! · Strikes: ") + this.strikes);
    }

    if (this.lastStats) {
      this.lastStats.scoreValue = !this.classic ? this.round.stars + "/30" : this.strikes + " strikes · " + this.totalPins + L(" käglor", " pins");
      this.ctx.showStats(this.lastStats);
    }
  }

  private updateParticles(dt: number): void {
    for (const p of this.sparks) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.mesh.visible = false;
        continue;
      }
      p.vel.y -= 11.5 * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.x += p.angVel.x * dt;
      p.mesh.rotation.y += p.angVel.y * dt;
      p.mesh.scale.setScalar(clamp(p.life / p.maxLife, 0.1, 1));
    }

    for (const c of this.confetti) {
      if (c.life <= 0) continue;
      c.life -= dt;
      if (c.life <= 0) {
        c.mesh.visible = false;
        continue;
      }
      c.vel.y -= 4.8 * dt;
      c.vel.x *= Math.max(0, 1 - dt * 0.6);
      c.mesh.position.addScaledVector(c.vel, dt);
      c.mesh.rotation.x += c.angVel.x * dt;
      c.mesh.rotation.y += c.angVel.y * dt;
      c.mesh.rotation.z += c.angVel.z * dt;
    }
  }

  private updatePins(dt: number): void {
    for (const pin of this.pins) {
      if (!pin.knocked) continue;
      if (!pin.triggered) {
        pin.delay -= dt;
        if (pin.delay > 0) continue;
        pin.triggered = true;
      }
      pin.vel.y -= 15.0 * dt;
      pin.pos.addScaledVector(pin.vel, dt);
      pin.rot.x += pin.angVel.x * dt;
      pin.rot.y += pin.angVel.y * dt;
      pin.rot.z += pin.angVel.z * dt;

      if (pin.pos.y < 0.14) {
        pin.pos.y = 0.14;
        pin.vel.y = Math.abs(pin.vel.y) * 0.36;
        pin.vel.x *= 0.84;
        pin.vel.z *= 0.84;
        pin.angVel.multiplyScalar(0.86);
      }
      if (pin.pos.z < BACK_WALL_Z + 0.3) {
        pin.pos.z = BACK_WALL_Z + 0.3;
        pin.vel.z = Math.abs(pin.vel.z) * 0.4;
      }
      if (Math.abs(pin.pos.x) > LANE_HALF_W + 0.6) {
        pin.pos.x = Math.sign(pin.pos.x) * (LANE_HALF_W + 0.6);
        pin.vel.x = -pin.vel.x * 0.45;
      }

      pin.mesh.position.copy(pin.pos);
      pin.mesh.rotation.copy(pin.rot);
    }
  }

  private updateLights(dt: number): void {
    this.clock += dt;

    if (this.leftBumperFlash > 0) {
      this.leftBumperFlash = Math.max(0, this.leftBumperFlash - dt * 3.0);
    }
    if (this.rightBumperFlash > 0) {
      this.rightBumperFlash = Math.max(0, this.rightBumperFlash - dt * 3.0);
    }

    const pulse = 0.72 + Math.sin(this.clock * 4.0) * 0.16;
    this.leftBumperMat.emissiveIntensity = pulse + this.leftBumperFlash * 2.2;
    this.leftBumperMat.color.setHex(this.leftBumperFlash > 0.25 ? 0xfff3a0 : 0x22e8ff);

    this.rightBumperMat.emissiveIntensity = pulse + this.rightBumperFlash * 2.2;
    this.rightBumperMat.color.setHex(this.rightBumperFlash > 0.25 ? 0xfff3a0 : 0xff4db8);

    if (this.strikeFlash > 0) {
      this.strikeFlash = Math.max(0, this.strikeFlash - dt);
      const flashColors = [0xffe14d, 0xff4fd8, 0x38e8ff, 0x4dff88];
      const step = Math.floor(this.clock * 14);
      this.archMats.forEach((mat, i) => {
        mat.color.setHex(flashColors[(step + i) % flashColors.length]);
      });
    } else {
      const baseColors = [0x38e8ff, 0xff4fd8, 0xffd94a, 0x38e8ff];
      this.archMats.forEach((mat, i) => {
        mat.color.setHex(baseColors[i % baseColors.length]);
      });
    }
  }

  update(dt: number): void {
    this.fx.update(dt);
    this.shake.update(dt);
    const stepDt = Math.min(dt, 0.05);
    this.updateLights(stepDt);
    if(this.laneButton) this.laneButton.hidden=this.phase!=="ready";
    this.challenge.update(this.clock);
    this.updateParticles(stepDt);
    this.updatePins(stepDt);

    if (this.phase === "ready") {
      const s = 1 + Math.sin(this.clock * 4.2) * 0.07;
      this.readyRing.scale.setScalar(s);
      return;
    }

    if (this.phase === "roll") {
      const timeToPins = (this.pos.z - PIN_CONTACT_Z) / Math.max(-this.vel.z, 0.1);
      this.updateHookHelp(timeToPins);

      if (this.inGutter) {
        // In the gutter the ball just runs along it to the pit.
        this.vel.x = 0;
        this.pos.x += (Math.sign(this.pos.x) * (this.crossed ? LANE_PITCH+GUTTER_X : GUTTER_X) - this.pos.x) * Math.min(1, stepDt * 14);
      } else if (this.hookTargetX !== null && timeToPins > 0.02) {
        // The one sideways push that brings the ball to the pocket exactly at the head pin.
        const need = (this.hookTargetX - this.pos.x - this.vel.x * timeToPins) * 2 / (timeToPins * timeToPins);
        this.vel.x += clamp(need, -160, 160) * stepDt;
      } else {
        // Sidespin lateral hook
        this.vel.x += this.sidespinAccel * stepDt;
      }

      // Gravity for lofted shots bouncing onto the lane
      if (this.pos.y > BALL_RADIUS || this.vel.y > 0) {
        this.vel.y -= 14.5 * stepDt;
      }

      // Gentle lane friction with forgiving forward momentum so ball always reaches pins
      this.vel.z = Math.min(this.vel.z * (1 - stepDt * 0.08), -5.4);

      this.previousRoll.copy(this.pos);
      this.pos.addScaledVector(this.vel, stepDt);
      if(this.level>=0 && !this.inGutter) {
        const contact=this.challenge.roll(this.previousRoll,this.pos,this.vel,BALL_RADIUS);
        if(contact==="jump") this.audio.whoosh();
        if(contact==="rail") {
          this.audio.boardBounce();
          this.spawnSparks(this.pos.x,this.pos.y,this.pos.z,this.vel.x<0?-1:1);
          this.shake.kick(.16);
        }
      }

      // Vertical floor bounce
      const floorY = this.inGutter ? BALL_RADIUS - 0.1 : BALL_RADIUS;
      if (this.pos.y <= floorY) {
        this.pos.y = floorY;
        if (this.vel.y < -1.2) {
          this.vel.y = -this.vel.y * (this.golfDelivery ? .26 : .46);
          this.audio.blockHit();
        } else {
          this.vel.y = 0;
        }
      }

      // Without help there are no bumpers: over the edge means the gutter.
      if (this.strikeRate === 0) {
        // An airborne adult shot must clear the divider. Ordinary ground
        // balls still enter the gutter, as do short hops that land in it.
        const airborne=!this.assistance.junior && this.pos.y>BALL_RADIUS+.26;
        if(!this.inGutter && airborne && Math.abs(this.pos.x)>LANE_PITCH-LANE_HALF_W) this.crossed=true;
        const laneX=this.crossed ? Math.sign(this.pos.x)*LANE_PITCH : 0;
        if (!airborne && !this.inGutter && Math.abs(this.pos.x-laneX) >= BUMPER_LIMIT_X + 0.1 && this.pos.z < -1.65) {
          this.inGutter = true;
          this.audio.gutterThud();
          this.ctx.setHint(L("I rännan!", "In the gutter!"));
        }
      } else
      // Side bumpers (sidkanter) — lively zigzag bounce back across the lane!
      if (this.pos.x <= -BUMPER_LIMIT_X && this.vel.x < 0) {
        this.pos.x = -BUMPER_LIMIT_X;
        this.vel.x = -this.vel.x * 0.92;
        this.vel.z = Math.min(this.vel.z, -5.8);
        this.bumperBounces += 1;
        this.totalBumperBounces += 1;
        this.leftBumperFlash = 1.0;
        this.spawnSparks(-LANE_HALF_W + 0.08, this.pos.y + 0.08, this.pos.z, -1);
        this.fx.spawnShockwave(new THREE.Vector3(-LANE_HALF_W + 0.1, 0.22, this.pos.z), 0x38e8ff, 1.4, true);
        this.shake.kick(0.2);
        this.audio.boardBounce();
      } else if (this.pos.x >= BUMPER_LIMIT_X && this.vel.x > 0) {
        this.pos.x = BUMPER_LIMIT_X;
        this.vel.x = -this.vel.x * 0.92;
        this.vel.z = Math.min(this.vel.z, -5.8);
        this.bumperBounces += 1;
        this.totalBumperBounces += 1;
        this.rightBumperFlash = 1.0;
        this.spawnSparks(LANE_HALF_W - 0.08, this.pos.y + 0.08, this.pos.z, 1);
        this.fx.spawnShockwave(new THREE.Vector3(LANE_HALF_W - 0.1, 0.22, this.pos.z), 0xff4fd8, 1.4, true);
        this.shake.kick(0.2);
        this.audio.boardBounce();
      }

      // Visible ball roll rotation
      this.ball.position.copy(this.pos);
      this.ballShadow.position.set(this.pos.x, 0.012, this.pos.z);
      this.ball.rotation.x += (this.vel.z / BALL_RADIUS) * stepDt;
      this.ball.rotation.z -= (this.vel.x / BALL_RADIUS) * stepDt;
      this.trail.push(this.pos.x, this.pos.y, this.pos.z);

      // lane camera: hold calmly at approach while ball rolls out, then glide smoothly after it
      const distFromTee = Math.hypot(this.pos.x, TEE_Z - this.pos.z);
      const followBlend = this.followTracker.step(stepDt, distFromTee);
      const camZ = READY_CAM_Z - followBlend * 11.4;
      const camY = READY_CAM_Y - followBlend * 0.50;
      const camX = this.pos.x * (this.crossed ? .68 : .22) * followBlend;
      this.camera.position.lerp(new THREE.Vector3(camX, camY, camZ), 1 - Math.exp(-5.5 * stepDt));
      this.camLook.lerp(
        new THREE.Vector3(this.pos.x * 0.4, Math.max(0.55, this.pos.y + 0.35), Math.min(this.pos.z - 6.5, PIN_HEAD_Z)),
        1 - Math.exp(-7 * stepDt),
      );
      this.camera.lookAt(this.camLook);

      if (this.pos.z <= PIN_CONTACT_Z) {
        this.triggerPins();
      }
    } else if (this.phase === "resolve") {
      this.timer += stepDt;
      if(this.sideRack && this.sideHits.length) {
        const mat=new THREE.Matrix4();
        for(const i of this.sideHits) {
          const h=this.sideHomes[i].elements;
          const t=clamp((this.timer-(PIN_HEAD_Z-h[14])*.047)*3,0,1);
          mat.makeRotationX(-1.5*t).setPosition(h[12]+(i%2?.32:-.32)*t,.15*t+.34*Math.sin(Math.PI*t),h[14]-.55*t);
          this.sideRack.setMatrixAt(i,mat);
        }
        this.sideRack.instanceMatrix.needsUpdate=true;
      }

      // Ball continues into pin pit and slows down
      if (this.pos.z > BACK_WALL_Z + 0.4) {
        this.pos.addScaledVector(this.vel, stepDt);
        this.vel.multiplyScalar(Math.max(0, 1 - stepDt * 2.4));
        this.ball.position.copy(this.pos);
        this.ballShadow.position.set(this.pos.x, 0.012, this.pos.z);
      this.ballShadow.position.set(this.pos.x, 0.012, this.pos.z);
        this.ball.rotation.x += (this.vel.z / BALL_RADIUS) * stepDt;
      } else {
        this.ball.visible = false;
      }

      const waitDuration = this.lastOutcome === "strike" ? 1.55 : 1.15;
      if (this.timer >= waitDuration) {
        this.resetRoll();
        if(this.level>=0) {
          if (!this.round.remaining && this.level === lanes.length - 1) this.audio.cheer();
          this.round.advance();
          this.showLane();
          return;
        }
        if (this.shots % CHEER_EVERY === 0) this.audio.cheer();
        this.drawBanner(
          this.modeTitle(),
          L("Klot ", "Ball ") + (this.shots + 1) + " · Strikes: " + this.strikes + " · " + this.modeShort(),
          false,
        );
        this.showClassicGoal();
      }
    }
  }

  render(renderer: THREE.WebGLRenderer): void {
    this.aaa.ensure(renderer);
    const off = this.shake.offset;
    this.camera.position.add(off);
    const target = this.pins.find(pin => pin.mesh.visible && !pin.knocked);
    if (target) kidsTarget(target.home.clone().setY(0.3), this.camera, undefined, renderer.domElement);
    renderer.render(this.scene, this.camera);
    this.camera.position.sub(off);
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(height, 1);
    this.camera.updateProjectionMatrix();
  }

  dispose(): void {
    this.atmosphere?.dispose();
    this.atmosphere = null;
    this.unmountHud();
    this.challenge.dispose();
    this.trail.dispose();
    this.bannerTexture.dispose();
    this.trophies?.dispose();
    disposeObject3D(this.scene);
  }

  // Unreal HQ Integration (HqSource)
  hqKey(): string | null {
    // The HQ lane only synchronizes pins. Keep obstacle collisions and
    // the visible geometry together until HQ also supports moving gates.
    return this.level >= 0 ? null : "bowling/1/summer/day/";
  }

  hqHole(): ArrayBuffer {
    return buildMiniGameHqHole("bowling", this.hqKey()!, { tee: [0, 0, 6.0], pin: [0, 0.2, -17.4] });
  }

  hqFrame(): HqFrame {
    const bp = this.ball.position;
    const cp = this.camera.position;
    const lp = this.camLook;
    const mgProps: HqMgProp[] = this.pins.slice(0, 10).map((pin, idx) => ({
      id: `pin_${idx}`,
      x: pin.pos.x,
      y: pin.pos.y,
      z: pin.pos.z,
      rx: pin.rot.x,
      ry: pin.rot.y,
      rz: pin.rot.z,
      visible: pin.mesh.visible,
      state: pin.knocked ? "down" : "up",
    }));
    return {
      t: performance.now() * 0.001,
      ball: [bp.x, bp.y, bp.z],
      ballR: 0.11,
      flying: this.phase === "roll",
      cam: [cp.x, cp.y, cp.z],
      look: [lp.x, lp.y, lp.z],
      fov: this.camera.fov,
      wind: [0, 0],
      title: "Bowling",
      info: "",
      toPin: 23,
      shot: "",
      callout: "",
      over: false,
      course: "bowling",
      mgProps,
    };
  }
}
