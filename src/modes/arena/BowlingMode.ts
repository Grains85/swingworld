import * as THREE from "three";
import { AaaFxSystem, CameraShake, createAaaSceneHandle } from "../shared/aaaVisuals";
import { getOiledMapleTextures } from "../shared/proceduralTextures";
import type { GameAudio } from "../../core/audio";
import type { BallReadyEvent, ShotEvent } from "../../core/events";
import { clamp } from "../../core/events";
import { launchFromShot } from "../../physics/launch";
import {
  BallTrail,
  createGolfTee,
  createReadyRing,
  createTeeMat,
  disposeObject3D,
} from "../shared/golfBallMesh";
import type { GameMode, ModeContext, ShotStatsView } from "../types";

type Phase = "ready" | "roll" | "resolve" | "results";
export type BowlingOutcome = "strike" | "pins";
export type StrikeRateMode = 50 | 100;

const STORAGE_KEY = "swingworld.bowling.strikeRate";
const CHECKIN_EVERY = 10;

const LANE_HALF_W = 2.65;
const BALL_RADIUS = 0.28;
const BUMPER_LIMIT_X = LANE_HALF_W - BALL_RADIUS - 0.08;
const PIN_HEAD_Z = -17.4;
const BACK_WALL_Z = -20.6;
const PIN_ROW_STEP = 0.66;
const PIN_COL_STEP = 0.82;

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
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#1967ff";
    ctx.fillRect(0, 0, 256, 128);
    // Vibrant arcade swirl bands so rolling spin is unmistakably visible
    const bands = [
      { y: 12, h: 18, color: "#38f3ff" },
      { y: 44, h: 16, color: "#ff4fd8" },
      { y: 74, h: 18, color: "#ffe14d" },
      { y: 102, h: 14, color: "#38f3ff" },
    ];
    for (const b of bands) {
      ctx.fillStyle = b.color;
      ctx.fillRect(0, b.y, 256, b.h);
    }
    // Classic three finger holes
    ctx.fillStyle = "#0a1024";
    for (const [hx, hy, r] of [
      [114, 54, 8],
      [134, 54, 8],
      [124, 78, 9],
    ] as const) {
      ctx.beginPath();
      ctx.arc(hx, hy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createPinGeometry(): THREE.LatheGeometry {
  // Classic bowling pin profile (~0.94 m tall for big-screen readability)
  const pts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.11, 0.0),
    new THREE.Vector2(0.135, 0.14),
    new THREE.Vector2(0.165, 0.32),
    new THREE.Vector2(0.145, 0.48),
    new THREE.Vector2(0.088, 0.62),
    new THREE.Vector2(0.072, 0.72),
    new THREE.Vector2(0.098, 0.82),
    new THREE.Vector2(0.086, 0.91),
    new THREE.Vector2(0.0, 0.95),
  ];
  return new THREE.LatheGeometry(pts, 18);
}

function loadSavedStrikeRate(): StrikeRateMode {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === "100") return 100;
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

export class BowlingMode implements GameMode {
  readonly id = "bowling" as const;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(52, 16 / 9, 0.1, 180);

  private readonly audio: GameAudio;
  private readonly ctx: ModeContext;

  readonly ball: THREE.Mesh;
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
  private readonly fx = new AaaFxSystem(80);
  private readonly shake = new CameraShake();

  private hudBtn: HTMLButtonElement | null = null;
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

  private pos = new THREE.Vector3(0, BALL_RADIUS, 0);
  private vel = new THREE.Vector3();
  private sidespinAccel = 0;
  private shotResolved = false;
  /** Deterministic alternating 50% strike luck on non-center hits. */
  luckFlip = false;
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
      new THREE.SphereGeometry(BALL_RADIUS, 24, 20),
      new THREE.MeshStandardMaterial({
        map: createBallTexture(),
        roughness: 0.1,
        metalness: 0.22,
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
    this.drawBanner("BUMPER BOWLING", "Slå bollen — studsa på sidkanterna!", false);
  }

  private lucky(): boolean {
    this.luckFlip = !this.luckFlip;
    return this.luckFlip;
  }

  private buildAlley(): void {
    this.scene.background = new THREE.Color(0x11152c);
    this.scene.fog = new THREE.Fog(0x11152c, 42, 125);

    this.scene.add(new THREE.HemisphereLight(0xf6f0ff, 0x35254d, 1.35));
    const keyLight = new THREE.DirectionalLight(0xfff4e0, 1.55);
    keyLight.position.set(2, 18, 6);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.left = -10;
    keyLight.shadow.camera.right = 10;
    keyLight.shadow.camera.top = 16;
    keyLight.shadow.camera.bottom = -22;
    keyLight.shadow.bias = -0.0006;
    this.scene.add(keyLight);

    const pinLight = new THREE.PointLight(0xfff0c2, 2.2, 22);
    pinLight.position.set(0, 4.4, PIN_HEAD_Z);
    this.scene.add(pinLight);

    const leftNeon = new THREE.PointLight(0x22e8ff, 1.4, 20);
    leftNeon.position.set(-4.2, 2.6, -9);
    const rightNeon = new THREE.PointLight(0xff4db8, 1.4, 20);
    rightNeon.position.set(4.2, 2.6, -9);
    this.scene.add(leftNeon, rightNeon);

    // Alley dark floor surrounding the lane
    const surround = new THREE.Mesh(
      new THREE.PlaneGeometry(42, 46),
      new THREE.MeshStandardMaterial({ color: 0x0d1126, roughness: 0.92, metalness: 0.05 }),
    );
    surround.rotation.x = -Math.PI / 2;
    surround.position.set(0, -0.06, -9);
    this.scene.add(surround);

    // Polished oiled maple bowling lane with PBR roughness map
    const maple = getOiledMapleTextures();
    const laneTex = maple?.map ?? createLaneTexture();
    const lane = new THREE.Mesh(
      new THREE.BoxGeometry(LANE_HALF_W * 2, 0.14, 24.4),
      new THREE.MeshPhysicalMaterial({
        map: laneTex,
        ...(maple?.roughnessMap ? { roughnessMap: maple.roughnessMap } : {}),
        ...(maple?.bumpMap ? { bumpMap: maple.bumpMap, bumpScale: 0.008 } : {}),
        roughness: 0.2,
        metalness: 0.06,
        clearcoat: 0.78,
        clearcoatRoughness: 0.16,
      }),
    );
    lane.position.set(0, -0.07, -8.7);
    lane.receiveShadow = true;
    this.ball.castShadow = true;
    this.scene.add(lane, this.fx.group);

    // Decorative neighboring maple lanes + luxury walnut lounge walls, warm sconces & acoustic ceiling
    const neighborMat = new THREE.MeshPhysicalMaterial({
      map: laneTex,
      color: 0xc9b49a,
      roughness: 0.28,
      metalness: 0.06,
      clearcoat: 0.65,
      clearcoatRoughness: 0.18,
    });
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x24192a, roughness: 0.78, metalness: 0.1 });
    const slatMat = new THREE.MeshStandardMaterial({ color: 0x3b261b, roughness: 0.62, metalness: 0.08 });
    const sconceGlowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.9, 1.35, 0.65), toneMapped: false });
    const ceilMat = new THREE.MeshStandardMaterial({ color: 0x161426, roughness: 0.85, metalness: 0.12 });

    // Overhead dark acoustic ceiling + timber beams
    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(24, 30), ceilMat);
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.set(0, 6.2, -9);
    this.scene.add(ceiling);
    for (let bz = 1; bz >= -20; bz -= 3.5) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(20, 0.26, 0.34), slatMat);
      beam.position.set(0, 6.02, bz);
      this.scene.add(beam);
    }

    for (const side of [-1, 1]) {
      const nLane = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.1, 24.4), neighborMat);
      nLane.position.set(side * (LANE_HALF_W + 3.1), -0.08, -8.7);
      this.scene.add(nLane);

      // Luxury dark lounge side wall + vertical walnut slats + warm amber wall sconces
      const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.5, 6.6, 30), wallMat);
      sideWall.position.set(side * 9.8, 3.1, -9);
      this.scene.add(sideWall);

      for (let wz = 1; wz >= -19; wz -= 2.5) {
        const slat = new THREE.Mesh(new THREE.BoxGeometry(0.18, 5.8, 0.36), slatMat);
        slat.position.set(side * 9.48, 2.9, wz);
        this.scene.add(slat);
      }
      for (let sz = -2; sz >= -17; sz -= 5.0) {
        const sconce = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.35, 0.18), sconceGlowMat);
        sconce.position.set(side * 9.42, 3.2, sz);
        this.scene.add(sconce);
      }
    }

    // Recessed gutters outside the lane
    const gutterMat = new THREE.MeshStandardMaterial({ color: 0x0b0e1e, roughness: 0.7 });
    for (const side of [-1, 1]) {
      const gutter = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.12, 23.0), gutterMat);
      gutter.position.set(side * (LANE_HALF_W + 0.36), -0.1, -9.2);
      this.scene.add(gutter);
    }

    // Bright glowing side bumpers (sidkanter) along both edges of the lane!
    const bumperGeo = new THREE.CylinderGeometry(0.14, 0.14, 20.0, 14);
    bumperGeo.rotateX(Math.PI / 2);

    const leftBumper = new THREE.Mesh(bumperGeo, this.leftBumperMat);
    leftBumper.position.set(-LANE_HALF_W - 0.02, 0.2, -10.3);
    const rightBumper = new THREE.Mesh(bumperGeo, this.rightBumperMat);
    rightBumper.position.set(LANE_HALF_W + 0.02, 0.2, -10.3);
    this.scene.add(leftBumper, rightBumper);

    // Lower bumper skirt + chrome support posts
    const postMat = new THREE.MeshStandardMaterial({ color: 0xd9e6ff, roughness: 0.25, metalness: 0.75 });
    const skirtMat = new THREE.MeshStandardMaterial({ color: 0x262d54, roughness: 0.5 });
    for (const side of [-1, 1]) {
      const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.2, 20.0), skirtMat);
      skirt.position.set(side * (LANE_HALF_W + 0.14), 0.08, -10.3);
      this.scene.add(skirt);

      for (let pz = -1.4; pz >= -19.4; pz -= 3.0) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.34, 10), postMat);
        post.position.set(side * (LANE_HALF_W + 0.15), 0.16, pz);
        this.scene.add(post);
      }
    }

    // Overhead glowing neon arcade arches
    const archColors = [0x38e8ff, 0xff4fd8, 0xffd94a, 0x38e8ff];
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x23294d, roughness: 0.5, metalness: 0.3 });
    const archZList = [-3.2, -8.2, -13.2, -18.0];
    archZList.forEach((az, idx) => {
      const col = archColors[idx % archColors.length];
      const stripMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(1.65), toneMapped: false });
      this.archMats.push(stripMat);

      for (const side of [-1, 1]) {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.36, 5.4, 0.36), pillarMat);
        pillar.position.set(side * 4.5, 2.7, az);
        const sideStrip = new THREE.Mesh(new THREE.BoxGeometry(0.12, 4.8, 0.14), stripMat);
        sideStrip.position.set(side * 4.3, 2.6, az + 0.15);
        this.scene.add(pillar, sideStrip);
      }
      const topBeam = new THREE.Mesh(new THREE.BoxGeometry(9.4, 0.36, 0.4), pillarMat);
      topBeam.position.set(0, 5.4, az);
      const topStrip = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.14, 0.18), stripMat);
      topStrip.position.set(0, 5.18, az + 0.14);
      this.scene.add(topBeam, topStrip);
    });

    // Pinsetter hood & back wall
    const hoodMat = new THREE.MeshStandardMaterial({ color: 0x1e2548, roughness: 0.42, metalness: 0.25 });
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(10.5, 6.2, 0.6), hoodMat);
    backWall.position.set(0, 2.8, BACK_WALL_Z - 0.5);
    const hood = new THREE.Mesh(new THREE.BoxGeometry(6.8, 2.3, 2.4), hoodMat);
    hood.position.set(0, 3.35, -19.8);
    this.scene.add(backWall, hood);

    // Animated overhead score banner on the pinsetter hood
    const bannerFrame = new THREE.Mesh(
      new THREE.BoxGeometry(6.1, 1.65, 0.18),
      new THREE.MeshStandardMaterial({ color: 0x12162e, roughness: 0.35, metalness: 0.4 }),
    );
    bannerFrame.position.set(0, 3.3, -18.56);
    const bannerScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(5.8, 1.44),
      new THREE.MeshBasicMaterial({ map: this.bannerTexture }),
    );
    bannerScreen.position.set(0, 3.3, -18.45);
    this.scene.add(bannerFrame, bannerScreen);

    // Tee setup at approach
    this.teeMat.position.set(0, 0.006, 0);
    this.tee.position.set(0, 0, 0);
    this.readyRing.position.set(0, 0.02, 0);
    this.scene.add(this.teeMat, this.tee, this.readyRing, this.ball, this.trail.line);
  }

  private buildPins(): void {
    const pinGeo = createPinGeometry();
    const whiteMat = new THREE.MeshPhysicalMaterial({
      color: 0xfffdf8,
      roughness: 0.1,
      metalness: 0.06,
      clearcoat: 0.92,
      clearcoatRoughness: 0.08,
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
      btn.type = "button";
      btn.dataset.bowlingStrikeToggle = "1";
      btn.style.position = "fixed";
      btn.style.bottom = "24px";
      btn.style.right = "24px";
      btn.style.zIndex = "30";
      btn.style.padding = "12px 22px";
      btn.style.borderRadius = "999px";
      btn.style.fontFamily = "'Avenir Next', system-ui, sans-serif";
      btn.style.fontSize = "clamp(1rem, 1.35vw, 1.3rem)";
      btn.style.fontWeight = "800";
      btn.style.letterSpacing = "0.02em";
      btn.style.cursor = "pointer";
      btn.style.backdropFilter = "blur(8px)";
      btn.style.boxShadow = "0 8px 24px rgba(0, 0, 0, 0.38)";
      btn.style.transition = "transform 120ms ease, background 150ms ease, border-color 150ms ease";
      btn.addEventListener("click", () => this.toggleStrikeRate());
      document.body.appendChild(btn);
      this.hudBtn = btn;
    }
    this.updateHudButton();

    if (!this.keyHandler && typeof window !== "undefined" && typeof window.addEventListener === "function") {
      this.keyHandler = (e: KeyboardEvent) => {
        if (e.repeat) return;
        if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
        if (e.key === "s" || e.key === "S") {
          this.toggleStrikeRate();
        }
      };
      window.addEventListener("keydown", this.keyHandler);
    }
  }

  private unmountHud(): void {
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
    if (this.strikeRate === 100) {
      this.hudBtn.textContent = "Strike-läge: 100 % (S)";
      this.hudBtn.style.background = "linear-gradient(135deg, rgba(255, 79, 216, 0.92), rgba(255, 166, 43, 0.92))";
      this.hudBtn.style.color = "#180a26";
      this.hudBtn.style.border = "2px solid #ffe46b";
    } else {
      this.hudBtn.textContent = "Strike-läge: 50 % (S)";
      this.hudBtn.style.background = "rgba(14, 24, 52, 0.86)";
      this.hudBtn.style.color = "#f2f8ff";
      this.hudBtn.style.border = "2px solid rgba(56, 232, 255, 0.72)";
    }
  }

  setStrikeRate(rate: StrikeRateMode): void {
    this.strikeRate = rate;
    saveStrikeRate(rate);
    this.updateHudButton();
    if (this.phase === "ready") {
      this.drawBanner(
        "BUMPER BOWLING",
        rate === 100 ? "Strike-fest 100 % — alla slag blir strike!" : "Sidkanter PÅ · Strike-läge 50 %",
        false,
      );
      this.ctx.setHint(
        "Klot " + (this.shots + 1) + " · Strikes: " + this.strikes + " · Strike-läge: " + this.strikeRate + " %",
      );
    }
  }

  toggleStrikeRate(): void {
    this.audio.ui();
    this.setStrikeRate(this.strikeRate === 50 ? 100 : 50);
  }

  start(): void {
    this.shots = 0;
    this.strikes = 0;
    this.totalPins = 0;
    this.totalBumperBounces = 0;
    this.score = 0;
    this.lastOutcome = null;
    this.luckFlip = false;
    this.lastStats = null;
    this.mountHud();
    this.resetRoll();
    this.ctx.setChoice(null);
    this.ctx.showResults(false);
    this.ctx.showStats(null);
    this.ctx.setHint("Bowling med sidkanter! Strike-läge: " + this.strikeRate + " %");
    this.drawBanner(
      "BUMPER BOWLING",
      this.strikeRate === 100 ? "Strike-fest 100 % — slå iväg klotet!" : "Sidkanter PÅ · Strike-läge 50 %",
      false,
    );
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
    for (const pin of this.pins) {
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
    this.pos.set(0, BALL_RADIUS, 0);
    this.vel.set(0, 0, 0);
    this.sidespinAccel = 0;
    this.ball.position.copy(this.pos);
    this.ball.rotation.set(0, 0, 0);
    this.ball.visible = true;
    this.tee.visible = true;
    this.readyRing.visible = true;
    this.trail.clear();
    this.resetPins();
    this.camera.position.set(0, 2.45, 4.1);
    this.camera.lookAt(0, 0.72, -13.5);
  }

  onShot(event: ShotEvent): void {
    if (this.phase !== "ready") return;
    this.phase = "roll";
    this.shots += 1;
    this.shotResolved = false;
    this.bumperBounces = 0;
    this.pinsDownThisShot = 0;
    this.timer = 0;
    this.tee.visible = false;
    this.readyRing.visible = false;
    this.trail.clear();
    this.trail.push(this.pos.x, this.pos.y, this.pos.z);

    const launch = launchFromShot(event);
    const laneSpeed = clamp(7.2 + (launch.ballSpeedMs - 5.0) * 0.34, 7.2, 22.0);
    const dir = clamp(launch.direction, -0.95, 0.95);
    const vx = Math.sin(dir) * laneSpeed;
    const vz = -Math.max(Math.cos(dir) * laneSpeed, 6.4);
    const vy = launch.launchAngle > 0.08 ? Math.sin(launch.launchAngle) * Math.min(laneSpeed * 0.48, 8.2) : 0;

    this.vel.set(vx, vy, vz);
    this.sidespinAccel = clamp((launch.sidespinRpm ?? 0) * 0.00055, -2.4, 2.4);

    this.audio.whoosh();
    this.lastStats = {
      shotLabel: "Bowling · Klot " + this.shots,
      measured: Boolean(event.ballSpeedMs),
      distanceM: 18,
      ballSpeedMs: launch.ballSpeedMs,
      launchAngleDeg: (launch.launchAngle * 180) / Math.PI,
      scoreLabel: "Strikes",
      scoreValue: String(this.strikes),
    };
    this.ctx.showStats(this.lastStats);
    this.ctx.setHint("Klotet rullar mot käglorna…");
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

    const cleanPocket = Math.abs(this.pos.x) <= 0.62;
    const isStrike = this.strikeRate === 100 || cleanPocket || this.lucky();

    // Sort pins by distance from ball impact point for realistic chain-reaction wave
    const ranked = this.pins
      .map((pin) => ({
        pin,
        dist: Math.hypot(pin.home.x - this.pos.x, pin.home.z - this.pos.z),
      }))
      .sort((a, b) => a.dist - b.dist);

    let countToKnock = 10;
    if (!isStrike) {
      // Generous 6–9 pins knocked even when not a strike
      const proximityBonus = Math.round(clamp(1 - Math.abs(this.pos.x) / BUMPER_LIMIT_X, 0, 1) * 3);
      countToKnock = clamp(6 + proximityBonus, 6, 9);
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

      pin.vel.set(sideKick, upKick, backKick);
      pin.angVel.set(
        (i % 2 === 0 ? 1 : -1) * (8 + (i % 5) * 1.8),
        (i % 3 - 1) * 6,
        (dx >= 0 ? -1 : 1) * (7 + (i % 4) * 2.1),
      );
    }

    this.pinsDownThisShot = countToKnock;
    this.totalPins += countToKnock;

    if (isStrike) {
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
      this.drawBanner("STRIKE!", "Alla 10 käglor ner" + bounceNote, true);
      this.ctx.setHint("STRIKE! Alla 10 käglor ner" + bounceNote + " · Strikes: " + this.strikes);
    } else {
      this.score += countToKnock * 15;
      this.lastOutcome = "pins";
      this.audio.blockHit();
      this.audio.collapse();
      this.drawBanner(countToKnock + " / 10 KÄGLOR!", "Snyggt rull! Redo för nästa klot", false);
      this.ctx.setHint(countToKnock + " av 10 käglor ner! · Strikes: " + this.strikes);
    }

    if (this.lastStats) {
      this.lastStats.scoreValue = this.strikes + " strikes · " + this.totalPins + " käglor";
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
    this.updateParticles(stepDt);
    this.updatePins(stepDt);

    if (this.phase === "ready") {
      const s = 1 + Math.sin(this.clock * 4.2) * 0.07;
      this.readyRing.scale.setScalar(s);
      return;
    }

    if (this.phase === "roll") {
      // Sidespin lateral hook
      this.vel.x += this.sidespinAccel * stepDt;

      // Gravity for lofted shots bouncing onto the lane
      if (this.pos.y > BALL_RADIUS || this.vel.y > 0) {
        this.vel.y -= 14.5 * stepDt;
      }

      // Gentle lane friction with forgiving forward momentum so ball always reaches pins
      this.vel.z = Math.min(this.vel.z * (1 - stepDt * 0.08), -5.4);

      this.pos.addScaledVector(this.vel, stepDt);

      // Vertical floor bounce
      if (this.pos.y <= BALL_RADIUS) {
        this.pos.y = BALL_RADIUS;
        if (this.vel.y < -1.2) {
          this.vel.y = -this.vel.y * 0.46;
          this.audio.blockHit();
        } else {
          this.vel.y = 0;
        }
      }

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
      this.ball.rotation.x += (this.vel.z / BALL_RADIUS) * stepDt;
      this.ball.rotation.z -= (this.vel.x / BALL_RADIUS) * stepDt;
      this.trail.push(this.pos.x, this.pos.y, this.pos.z);

      // Smooth dynamic camera following the ball down the lane
      const progress = clamp(-this.pos.z / Math.abs(PIN_HEAD_Z), 0, 1);
      const camZ = 4.1 - progress * 8.2;
      const camY = 2.45 - progress * 0.45;
      const camX = this.pos.x * 0.22;
      this.camera.position.lerp(new THREE.Vector3(camX, camY, camZ), Math.min(1, stepDt * 6));
      this.camera.lookAt(this.pos.x * 0.25, 0.68, Math.min(this.pos.z - 6.0, PIN_HEAD_Z));

      if (this.pos.z <= PIN_HEAD_Z + 0.45) {
        this.triggerPins();
      }
    } else if (this.phase === "resolve") {
      this.timer += stepDt;

      // Ball continues into pin pit and slows down
      if (this.pos.z > BACK_WALL_Z + 0.4) {
        this.pos.addScaledVector(this.vel, stepDt);
        this.vel.multiplyScalar(Math.max(0, 1 - stepDt * 2.4));
        this.ball.position.copy(this.pos);
        this.ball.rotation.x += (this.vel.z / BALL_RADIUS) * stepDt;
      } else {
        this.ball.visible = false;
      }

      const waitDuration = this.lastOutcome === "strike" ? 1.55 : 1.15;
      if (this.timer >= waitDuration) {
        this.resetRoll();
        if (this.shots % CHECKIN_EVERY === 0) {
          this.phase = "results";
          this.audio.cheer();
          this.ctx.setChoice({
            left: "Fortsätt bowla",
            right: "Meny",
            prompt:
              this.strikes +
              " strikes på " +
              this.shots +
              " klot! Vänster = fortsätt · Höger = meny",
            onLeft: () => {
              this.ctx.setChoice(null);
              this.resetRoll();
              this.ctx.setHint(
                "Klot " + (this.shots + 1) + " · Strikes: " + this.strikes + " · Strike-läge: " + this.strikeRate + " %",
              );
            },
            onRight: () => this.ctx.enterWorld(),
            onStraightDouble: () => this.ctx.enterWorld(),
          });
        } else {
          this.drawBanner(
            "BUMPER BOWLING",
            "Klot " + (this.shots + 1) + " · Strikes: " + this.strikes + " · " + this.strikeRate + " %",
            false,
          );
          this.ctx.setHint(
            "Klot " + (this.shots + 1) + " · Strikes: " + this.strikes + " · Strike-läge: " + this.strikeRate + " %",
          );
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
    this.unmountHud();
    this.trail.dispose();
    this.bannerTexture.dispose();
    disposeObject3D(this.scene);
  }
}

