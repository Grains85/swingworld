// Robottåget: a duel on the roof of a train at full speed.
//
// The train tears along its line — the coast, an alpine viaduct, a city at night in the rain — and
// on each stretch a machine rides the roof in front of you. At speed there is no shot to take. But
// at every station the world drops into slow motion, the machine's targets light up, and there is
// time for one golf shot. Where you aim is where the ball goes; the nearer the middle of a target,
// the more it takes. Three balls a machine, three machines.
//
// The pictures are painted plates (the concept paintings for the game, with their read-outs and
// ball painted out), shown through a shader that gives them speed, weight and damage; the ball,
// its trail, the sparks, the rain and the read-outs are drawn live in front of them.
import * as THREE from "three";
import { L } from "../../i18n/index";
import type { GameAudio } from "../../core/audio";
import type { BallReadyEvent, ShotEvent } from "../../core/events";
import { partyAssistance } from "../../core/party";
import { launchFromShot } from "../../physics/launch";
import { pointerRay, type ClickSpot } from "../shared/clickPoint";
import { simulateCarry } from "../../physics/golfBall";
import { BombBlast } from "../shared/bombBlast";
import { AaaFxSystem, CameraShake } from "../shared/aaaVisuals";
import { createGolfBall, disposeObject3D } from "../shared/golfBallMesh";
import type { GameMode, ModeContext } from "../types";
import { kidsRoundStarted, kidsResult, kidsScreenOf } from "../../ui/kidsResult";
import { buildExpress, dressValley } from "./railApproach";
import { buildTrainWorldScenery } from "./trainScenery";
import { kidsClearTarget, kidsTarget } from "../../ui/kidsResult";

export type RailPhase = "rush" | "aim" | "shot" | "impact" | "kill" | "escape" | "tunnel" | "results";
export type RailHit = "bullseye" | "inner" | "outer" | "armour" | "miss";

/** A point or a shape on a plate, in the plate's own pixels (x from the left, y from the top). */
export type RailTarget = { x: number; y: number; r: number };
type Ellipse = { x: number; y: number; rx: number; ry: number };

export type RailStage = {
  id: "coast" | "alps" | "city";
  file: string;
  sv: string;
  en: string;
  nameSv: string;
  nameEn: string;
  hpMax: number;
  /** The target discs. */
  targets: RailTarget[];
  /** The machine's armour, roughly: a ball that meets it away from a disc still does a little. */
  armour: Ellipse[];
  /** The part of the picture that is the machine (it is what sways, recoils and burns). */
  body: Ellipse;
  /** Where the line runs to: the point the speed streams out of. */
  focus: [number, number];
  glow: number;
  key: number;
  keyDir: [number, number, number];
  fill: [number, number, number];
  motes: { color: number; count: number; fall: number; opacity: number };
};

const PLATE_W = 1672;
const PLATE_H = 941;

export const RAIL_STAGES: RailStage[] = [
  {
    id: "coast",
    file: "/assets/train/plate-coast.webp",
    sv: "Kustlinjen",
    en: "The Coast Line",
    nameSv: "VAKTEN",
    nameEn: "THE SENTINEL",
    hpMax: 90,
    targets: [{ x: 862, y: 455, r: 170 }],
    armour: [
      { x: 862, y: 420, rx: 300, ry: 330 },
      { x: 500, y: 420, rx: 110, ry: 200 },
      { x: 1225, y: 420, rx: 110, ry: 200 },
    ],
    body: { x: 862, y: 400, rx: 560, ry: 400 },
    focus: [850, 470],
    glow: 0xffa21a,
    key: 0xfff4e0,
    keyDir: [-0.4, 1, 0.8],
    fill: [0xdff0ff, 0xb9c4cc, 2.4],
    motes: { color: 0xe8f6ff, count: 150, fall: 0, opacity: 0.4 },
  },
  {
    id: "alps",
    file: "/assets/train/plate-alps.webp",
    sv: "Alpviadukten",
    en: "The Alpine Viaduct",
    nameSv: "KROSSAREN",
    nameEn: "THE CRUSHER",
    hpMax: 110,
    targets: [
      { x: 632, y: 310, r: 106 },
      { x: 1068, y: 308, r: 102 },
      { x: 848, y: 486, r: 128 },
    ],
    armour: [
      { x: 850, y: 380, rx: 470, ry: 290 },
      { x: 330, y: 620, rx: 220, ry: 230 },
      { x: 1290, y: 620, rx: 220, ry: 230 },
    ],
    body: { x: 840, y: 460, rx: 860, ry: 470 },
    focus: [850, 430],
    glow: 0xffd21a,
    key: 0xffb066,
    keyDir: [-0.9, 0.5, 0.6],
    fill: [0xe6d4f4, 0x9a7f84, 2.0],
    motes: { color: 0xffb45a, count: 190, fall: -3, opacity: 0.7 },
  },
  {
    id: "city",
    file: "/assets/train/plate-city.webp",
    sv: "Neonstaden",
    en: "Neon City",
    nameSv: "STORMEN",
    nameEn: "THE STORM",
    hpMax: 130,
    targets: [
      { x: 522, y: 270, r: 116 },
      { x: 1166, y: 273, r: 114 },
    ],
    armour: [
      { x: 845, y: 400, rx: 330, ry: 300 },
      { x: 845, y: 640, rx: 380, ry: 130 },
      { x: 330, y: 480, rx: 130, ry: 170 },
      { x: 1330, y: 480, rx: 130, ry: 170 },
    ],
    body: { x: 845, y: 440, rx: 760, ry: 450 },
    focus: [845, 500],
    glow: 0xffa21a,
    key: 0x9fc4ff,
    keyDir: [0.3, 1, 0.7],
    fill: [0x8fa4f0, 0x4a5078, 2.2],
    motes: { color: 0xa8c8ff, count: 420, fall: 15, opacity: 0.6 },
  },
];

const DAMAGE: Record<RailHit, number> = { bullseye: 60, inner: 45, outer: 30, armour: 12, miss: 0 };
const BALLS = 3;
const SLOW = 0.05; // how fast time runs at a station
const RUSH_S = 1.35; // between stations
const KMH = 350;
const PX_PER_DEG = 36; // a degree of aim, across the picture
const AIM_EDGE = 700;
const PLATE_Z = 30; // how far in front of the eye the picture stands
const FOV = 50;
const OVERSCAN = 1.045; // the picture is a little larger than the screen, so it can shake and push in
const BALL_R = 0.3;
const BALL_HOME = new THREE.Vector3(0, -1.9, -6.5);
const MOTES_MAX = 420;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const smooth = (k: number) => k * k * (3 - 2 * k);

function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

function blankTexture(r = 255, g = 255, b = 255, a = 255): THREE.Texture {
  const tex = new THREE.DataTexture(new Uint8Array([r, g, b, a]), 1, 1);
  tex.needsUpdate = true;
  return tex;
}

/** A texture painted on a canvas — or a plain one where there is no canvas to paint on (the headless tests). */
function painted(size: number, draw: (c: CanvasRenderingContext2D, s: number) => void): THREE.Texture {
  try {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const c = canvas.getContext("2d");
    if (!c) return blankTexture();
    draw(c, size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  } catch {
    return blankTexture();
  }
}

function loadPlate(url: string): THREE.Texture {
  try {
    const tex = new THREE.TextureLoader().load(url);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    return tex;
  } catch {
    return blankTexture(40, 60, 90);
  }
}

// a soft round glow
const paintGlow = (c: CanvasRenderingContext2D, s: number) => {
  const g = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.3, "rgba(255,255,255,0.7)");
  g.addColorStop(0.65, "rgba(255,255,255,0.2)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  c.fillStyle = g;
  c.fillRect(0, 0, s, s);
};

// the lock-on: a thin ring in four arcs with ticks, turning round a target while there is a shot to take
const paintLock = (c: CanvasRenderingContext2D, s: number) => {
  const m = s / 2;
  c.clearRect(0, 0, s, s);
  c.strokeStyle = "rgba(255,255,255,0.95)";
  c.lineCap = "butt";
  c.lineWidth = s * 0.012;
  for (let i = 0; i < 4; i++) {
    c.beginPath();
    c.arc(m, m, s * 0.455, (i * Math.PI) / 2 + 0.2, ((i + 1) * Math.PI) / 2 - 0.2);
    c.stroke();
  }
  c.lineWidth = s * 0.02;
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    c.beginPath();
    c.moveTo(m + Math.cos(a) * s * 0.4, m + Math.sin(a) * s * 0.4);
    c.lineTo(m + Math.cos(a) * s * 0.49, m + Math.sin(a) * s * 0.49);
    c.stroke();
  }
  c.lineWidth = s * 0.005;
  c.beginPath();
  c.arc(m, m, s * 0.41, 0, Math.PI * 2);
  c.stroke();
};

// what a ball leaves behind on armour: a burst of soot streaked outward, and metal still glowing at the middle
const paintScorch = (c: CanvasRenderingContext2D, s: number) => {
  const m = s / 2;
  c.clearRect(0, 0, s, s);
  const soot = c.createRadialGradient(m, m, 0, m, m, m * 0.92);
  soot.addColorStop(0, "rgba(6,5,6,0.96)");
  soot.addColorStop(0.28, "rgba(10,8,9,0.86)");
  soot.addColorStop(0.55, "rgba(16,12,12,0.46)");
  soot.addColorStop(1, "rgba(16,12,12,0)");
  c.fillStyle = soot;
  c.fillRect(0, 0, s, s);
  // streaks thrown outward
  const r = mulberry(7);
  c.lineCap = "round";
  for (let i = 0; i < 46; i++) {
    const a = r() * Math.PI * 2;
    const r0 = s * (0.1 + r() * 0.12);
    const r1 = s * (0.26 + r() * 0.22);
    const g = c.createLinearGradient(m + Math.cos(a) * r0, m + Math.sin(a) * r0, m + Math.cos(a) * r1, m + Math.sin(a) * r1);
    g.addColorStop(0, "rgba(8,6,6,0.8)");
    g.addColorStop(1, "rgba(8,6,6,0)");
    c.strokeStyle = g;
    c.lineWidth = s * (0.006 + r() * 0.016);
    c.beginPath();
    c.moveTo(m + Math.cos(a) * r0, m + Math.sin(a) * r0);
    c.lineTo(m + Math.cos(a) * r1, m + Math.sin(a) * r1);
    c.stroke();
  }
  // the dent: a hot rim round a dark pit
  const hot = c.createRadialGradient(m, m, s * 0.02, m, m, s * 0.15);
  hot.addColorStop(0, "rgba(20,8,4,0.9)");
  hot.addColorStop(0.5, "rgba(255,96,16,0.85)");
  hot.addColorStop(0.72, "rgba(255,190,80,0.6)");
  hot.addColorStop(1, "rgba(255,120,20,0)");
  c.fillStyle = hot;
  c.beginPath();
  c.arc(m, m, s * 0.15, 0, Math.PI * 2);
  c.fill();
};

// the ball's trail: a cyan beam, white-hot down the middle, soft at the edges
const paintTrail = (c: CanvasRenderingContext2D, s: number) => {
  const g = c.createLinearGradient(0, 0, s, 0);
  g.addColorStop(0, "rgba(20,200,255,0)");
  g.addColorStop(0.14, "rgba(24,205,255,0.5)");
  g.addColorStop(0.3, "rgba(40,225,255,0.95)");
  g.addColorStop(0.42, "rgba(150,245,255,1)");
  g.addColorStop(0.5, "rgba(240,255,255,1)");
  g.addColorStop(0.58, "rgba(150,245,255,1)");
  g.addColorStop(0.7, "rgba(40,225,255,0.95)");
  g.addColorStop(0.86, "rgba(24,205,255,0.5)");
  g.addColorStop(1, "rgba(20,200,255,0)");
  c.fillStyle = g;
  c.fillRect(0, 0, s, s);
};

const PLATE_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

// The plate. It is pushed in and shaken about a point (the line's vanishing point), smeared outward
// from that point by the speed, and the part of it that is the machine sways on its own, jolts when
// it is hit and chars when it is beaten.
const PLATE_FRAG = /* glsl */ `
uniform sampler2D map;
uniform vec2 uFocus;
uniform vec2 uShake;
uniform vec2 uSway;
uniform vec2 uBodyC;
uniform vec2 uBodyR;
uniform float uZoom;
uniform float uBlur;
uniform float uHit;
uniform float uBurn;
uniform float uSlow;
uniform float uTime;
uniform vec3 uGlow;
varying vec2 vUv;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) { return noise(p) * 0.5 + noise(p * 2.03) * 0.3 + noise(p * 4.1) * 0.2; }
float body(vec2 p) { return 1.0 - smoothstep(0.62, 1.0, length((p - uBodyC) / uBodyR)); }

void main() {
  vec2 p = uFocus + (vUv - uFocus) / uZoom + uShake;
  float m = body(p);
  p -= uSway * m;
  vec2 dir = p - uFocus;
  // the speed: everything streams out from the point the line runs to; the machine, riding with you, far less
  float reach = smoothstep(0.02, 0.55, length(dir * vec2(1.777, 1.0)));
  float w = uBlur * reach * (1.0 - 0.8 * m);
  vec3 col = vec3(0.0);
  float jitter = hash(vUv * 913.0 + uTime) - 0.5;
  for (int i = 0; i < 14; i++) {
    float s = 1.0 - w * ((float(i) + jitter) / 13.0);
    col += texture2D(map, clamp(uFocus + dir * s, 0.001, 0.999)).rgb;
  }
  col /= 14.0;
  // slow motion: a harder, cooler picture
  vec3 hard = col * col * (3.0 - 2.0 * col);
  col = mix(col, hard, 0.3 * uSlow);
  // hit: the machine flares
  col += m * uHit * (uGlow * 0.3 + 0.08);
  // beaten: it chars, with fire in the cracks
  float n = fbm(p * vec2(34.0, 19.0)) * 0.7 + fbm(p * vec2(110.0, 62.0)) * 0.3;
  float edge = uBurn * 1.35 - n;
  float charred = smoothstep(0.0, 0.1, edge) * smoothstep(0.3, 0.85, m);
  float ember = smoothstep(0.0, 0.015, edge) * (1.0 - smoothstep(0.015, 0.07, edge)) * m;
  col = mix(col, col * 0.035 + vec3(0.004, 0.003, 0.003), charred);
  col += ember * vec3(3.0, 0.9, 0.14);
  // and the heat of it lights what is left
  col += m * uBurn * (1.0 - uBurn) * vec3(0.2, 0.05, 0.008);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

type Flash = { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; life: number; span: number; size: number };
type Scorch = { mesh: THREE.Mesh; x: number; y: number };

export class RailShooterMode implements GameMode {
  readonly id = "train" as const;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(FOV, 16 / 9, 0.1, 200);

  // what the tests (and the read-outs) look at
  phase: RailPhase = "rush";
  stage = 0;
  ballsLeft = BALLS;
  bossHp = 0;
  score = 0;
  kills = 0;
  shots = 0;
  timeScale = 1;
  lastHit: RailHit | null = null;
  boss: RailStage = RAIL_STAGES[0];

  private readonly audio: GameAudio;
  private readonly ctx: ModeContext;
  private readonly plates: THREE.Texture[];
  private readonly plateMat: THREE.ShaderMaterial;
  private readonly plate: THREE.Mesh;
  private readonly hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
  private readonly key = new THREE.DirectionalLight(0xffffff, 3.4);
  private readonly fx = new AaaFxSystem(260);
  private readonly blast = new BombBlast(false);
  private readonly shake = new CameraShake();
  private readonly ball = createGolfBall(BALL_R);
  private readonly ballShadow: THREE.Mesh;
  private readonly trail: THREE.Mesh;
  private readonly trailPos: Float32Array;
  private readonly glowTex: THREE.Texture;
  private readonly scorchTex: THREE.Texture;
  private readonly rings: { halo: THREE.Mesh; lock: THREE.Mesh }[] = [];
  private readonly flashes: Flash[] = [];
  private readonly scorches: Scorch[] = [];
  private readonly motes: THREE.LineSegments;
  private readonly motePos: Float32Array;
  private readonly moteSeed: Float32Array;
  private pw = 1;
  private ph = 1;
  private clock = 0;
  private phaseT = 0;
  private readonly approach = new THREE.Scene();
  private readonly chase = new THREE.PerspectiveCamera(54, 1, .08, 620);
  private readonly locomotive = new THREE.Group();
  private readonly railway = buildTrainWorldScenery(true);
  private readonly skyLight = new THREE.HemisphereLight(0xfff4e3, 0x637397, 2);
  private rushU = 0;
  private rushSpan = RUSH_S;
  private zoom = 1.04;
  private blur = 0.2;
  private hitGlow = 0;
  private burn = 0;
  private kick = 0;
  private aimK = 0;
  private trailFade = 0;
  private shotTo = new THREE.Vector3();
  private shotPx: [number, number] = [0, 0];
  private shotHit: RailHit = "miss";
  private swapped = false;
  private smokeT = 0;
  private readonly bombAt = new THREE.Vector3();
  private bombSize = 1;
  private hud: {
    root: HTMLElement;
    name: HTMLElement;
    fill: HTMLElement;
    balls: HTMLElement;
    stage: HTMLElement;
    speed: HTMLElement;
    veil: HTMLElement;
    call: HTMLElement;
    dark: HTMLElement;
    white: HTMLElement;
  } | null = null;
  private callT = 0;
  private lastSpeed = -1;

  constructor(audio: GameAudio, ctx: ModeContext) {
    this.audio = audio;
    this.ctx = ctx;
    // shown as painted: the plates carry their own light and colour, so the 3D games' bloom and grade stay off
    this.scene.userData.flat = true;
    this.scene.background = new THREE.Color(0x05070c);
    this.camera.position.set(0, 0, 0);
    this.camera.lookAt(0, 0, -1);

    buildExpress(this.locomotive);
    dressValley(this.railway.group);
    const rim = new THREE.DirectionalLight(0xffe6c6, 3.4);
    rim.position.set(8, 12, -6);
    this.approach.add(this.locomotive, this.railway.group, this.skyLight, rim);
    this.plates = RAIL_STAGES.map((st) => loadPlate(st.file));
    this.plateMat = new THREE.ShaderMaterial({
      vertexShader: PLATE_VERT,
      fragmentShader: PLATE_FRAG,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
      uniforms: {
        map: { value: this.plates[0] },
        uFocus: { value: new THREE.Vector2(0.5, 0.5) },
        uShake: { value: new THREE.Vector2() },
        uSway: { value: new THREE.Vector2() },
        uBodyC: { value: new THREE.Vector2(0.5, 0.5) },
        uBodyR: { value: new THREE.Vector2(0.4, 0.4) },
        uZoom: { value: 1 },
        uBlur: { value: 0 },
        uHit: { value: 0 },
        uBurn: { value: 0 },
        uSlow: { value: 0 },
        uTime: { value: 0 },
        uGlow: { value: new THREE.Color(0xffa21a) },
      },
    });
    this.plate = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.plateMat);
    this.plate.position.z = -PLATE_Z;
    this.plate.renderOrder = -10;
    this.plate.frustumCulled = false;
    this.scene.add(this.plate);

    this.glowTex = painted(128, paintGlow);
    this.scorchTex = painted(256, paintScorch);
    const lockTex = painted(256, paintLock);
    for (let i = 0; i < 3; i++) {
      const halo = new THREE.Mesh(
        new THREE.PlaneGeometry(1, 1),
        new THREE.MeshBasicMaterial({ map: this.glowTex, color: 0xffa21a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, toneMapped: false }),
      );
      const lock = new THREE.Mesh(
        new THREE.PlaneGeometry(1, 1),
        new THREE.MeshBasicMaterial({ map: lockTex, color: 0x7ff0ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, toneMapped: false }),
      );
      halo.renderOrder = -6;
      lock.renderOrder = -5;
      halo.visible = lock.visible = false;
      this.scene.add(halo, lock);
      this.rings.push({ halo, lock });
    }
    for (let i = 0; i < 8; i++) {
      const mat = new THREE.MeshBasicMaterial({ map: this.glowTex, color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, toneMapped: false });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
      mesh.visible = false;
      mesh.renderOrder = 5;
      this.scene.add(mesh);
      this.flashes.push({ mesh, mat, life: 0, span: 1, size: 1 });
    }

    // the ball, waiting on the roof; and its trail, a ribbon that faces the eye
    this.ball.position.copy(BALL_HOME);
    this.ballShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: this.glowTex, color: 0x000000, transparent: true, opacity: 0.55, depthTest: false, depthWrite: false, toneMapped: false }),
    );
    this.ballShadow.scale.set(BALL_R * 3.4, BALL_R * 1.1, 1);
    this.ballShadow.position.set(BALL_HOME.x, BALL_HOME.y - BALL_R * 0.92, BALL_HOME.z);
    this.ballShadow.renderOrder = 1;
    const trailN = 40;
    this.trailPos = new Float32Array(trailN * 2 * 3);
    const trailUv = new Float32Array(trailN * 2 * 2);
    const trailIdx: number[] = [];
    for (let i = 0; i < trailN; i++) {
      trailUv.set([0, i / (trailN - 1), 1, i / (trailN - 1)], i * 4);
      if (i < trailN - 1) trailIdx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute("position", new THREE.BufferAttribute(this.trailPos, 3));
    trailGeo.setAttribute("uv", new THREE.BufferAttribute(trailUv, 2));
    trailGeo.setIndex(trailIdx);
    this.trail = new THREE.Mesh(
      trailGeo,
      new THREE.MeshBasicMaterial({ map: painted(64, paintTrail), color: 0xffffff, transparent: true, opacity: 0, blending: THREE.NormalBlending, depthTest: false, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
    );
    this.trail.frustumCulled = false;
    this.trail.renderOrder = 2;
    this.ball.renderOrder = 3;
    this.scene.add(this.hemi, this.key, this.ballShadow, this.trail, this.ball, this.fx.group, this.blast.points);

    // what is in the air between you and the machine: spray, embers, rain. Its streaks are as long as
    // the speed, so at a station every drop all but hangs where it is.
    this.motePos = new Float32Array(MOTES_MAX * 6);
    this.moteSeed = new Float32Array(MOTES_MAX * 3);
    const r = mulberry(99);
    for (let i = 0; i < MOTES_MAX; i++) {
      this.moteSeed[i * 3] = (r() - 0.5) * 30;
      this.moteSeed[i * 3 + 1] = (r() - 0.5) * 18;
      this.moteSeed[i * 3 + 2] = -PLATE_Z + 2 + r() * (PLATE_Z - 3);
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute("position", new THREE.BufferAttribute(this.motePos, 3));
    this.motes = new THREE.LineSegments(moteGeo, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, toneMapped: false }));
    this.motes.frustumCulled = false;
    this.motes.renderOrder = 4;
    this.scene.add(this.motes);

    this.fitPlate();
    this.buildHud();
  }

  // ------------------------------------------------------------------ the picture

  /** The plate covers the screen whatever its shape, with a little to spare. */
  private fitPlate(): void {
    const viewH = 2 * PLATE_Z * Math.tan((FOV * Math.PI) / 360);
    const viewW = viewH * this.camera.aspect;
    this.ph = Math.max(viewH, (viewW * PLATE_H) / PLATE_W) * OVERSCAN;
    this.pw = (this.ph * PLATE_W) / PLATE_H;
    this.plate.scale.set(this.pw, this.ph, 1);
  }

  /** Where a point of the plate (in its pixels) stands in front of the eye right now, with the push-in and the machine's sway. */
  private platePoint(px: number, py: number, out: THREE.Vector3, depth = 0.4): THREE.Vector3 {
    const u = this.plateMat.uniforms;
    const focus = u.uFocus.value as THREE.Vector2;
    const sway = u.uSway.value as THREE.Vector2;
    const shake = u.uShake.value as THREE.Vector2;
    const qx = px / PLATE_W + sway.x - shake.x;
    const qy = 1 - py / PLATE_H + sway.y - shake.y;
    const ux = focus.x + (qx - focus.x) * this.zoom;
    const uy = focus.y + (qy - focus.y) * this.zoom;
    // the point lies on the eye's ray to the plate, a little in front of it
    const k = (PLATE_Z - depth) / PLATE_Z;
    return out.set((ux - 0.5) * this.pw * k, (uy - 0.5) * this.ph * k, -(PLATE_Z - depth));
  }

  /** World units to a plate pixel, where the machine is. */
  private get unitPerPx(): number {
    return (this.ph / PLATE_H) * this.zoom;
  }

  private flash(at: THREE.Vector3, size: number, color: number, span = 0.3): void {
    const f = this.flashes.find((x) => x.life <= 0) ?? this.flashes[0];
    f.life = f.span = span;
    f.size = size;
    f.mat.color.setHex(color);
    f.mat.opacity = 1;
    f.mesh.position.copy(at);
    f.mesh.scale.setScalar(size * 0.4);
    f.mesh.visible = true;
  }

  private bomb(at: THREE.Vector3, size: number): void {
    this.bombAt.copy(at);
    this.bombSize = size;
    this.flash(at, 24 * size, 0xff8a2a, 0.6);
    this.flash(at, 14 * size, 0xffd27a, 0.42);
    this.flash(at, 9 * size, 0xffffff, 0.26);
    this.blast.explode(at, 1.05 * size, false);
    this.fx.burstSparks(at, 0xffc21a, 60);
    this.fx.burstSparks(at, 0xff6a1a, 40);
    this.fx.spawnShockwave(at, 0xffd9a0, 8 * size, true);
    this.shake.kick(0.75 * size);
    this.audio.explode();
  }

  private scorch(px: number, py: number, size: number): void {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: this.scorchTex, transparent: true, opacity: 0.92, depthTest: false, depthWrite: false, toneMapped: false }),
    );
    mesh.rotation.z = Math.random() * Math.PI * 2;
    mesh.userData.size = size;
    mesh.renderOrder = -7;
    this.scene.add(mesh);
    this.scorches.push({ mesh, x: px, y: py });
  }

  private clearScorches(): void {
    for (const s of this.scorches) {
      this.scene.remove(s.mesh);
      s.mesh.geometry.dispose();
      (s.mesh.material as THREE.Material).dispose();
    }
    this.scorches.length = 0;
  }

  // ------------------------------------------------------------------ read-outs

  private buildHud(): void {
    if (typeof document === "undefined") return;
    try {
      const root = document.createElement("div");
      root.className = "rail2";
      root.innerHTML =
        '<div class="rail2-veil" data-r-veil></div>' +
        '<div class="rail2-white" data-r-white></div>' +
        '<div class="rail2-dark" data-r-dark></div>' +
        '<div class="rail2-boss"><span data-r-name></span><div class="rail2-bar"><i data-r-fill></i></div></div>' +
        '<div class="rail2-stage"><b data-r-stage></b><span data-r-speed></span></div>' +
        '<div class="rail2-balls" data-r-balls></div>' +
        '<div class="rail2-call" data-r-call></div>';
      document.body.appendChild(root);
      const q = (sel: string) => root.querySelector<HTMLElement>(sel);
      const name = q("[data-r-name]");
      const fill = q("[data-r-fill]");
      const balls = q("[data-r-balls]");
      const stage = q("[data-r-stage]");
      const speed = q("[data-r-speed]");
      const veil = q("[data-r-veil]");
      const call = q("[data-r-call]");
      const dark = q("[data-r-dark]");
      const white = q("[data-r-white]");
      if (name && fill && balls && stage && speed && veil && call && dark && white) this.hud = { root, name, fill, balls, stage, speed, veil, call, dark, white };
    } catch {
      this.hud = null;
    }
  }

  private syncHud(): void {
    const h = this.hud;
    if (!h) return;
    const st = this.boss;
    h.name.textContent = L(st.nameSv, st.nameEn);
    h.fill.style.width = Math.round(clamp(this.bossHp / st.hpMax, 0, 1) * 100) + "%";
    h.stage.textContent = L("STRÄCKA ", "STRETCH ") + (this.stage + 1) + "/" + RAIL_STAGES.length + " · " + L(st.sv, st.en).toUpperCase();
    let dots = "";
    for (let i = 0; i < BALLS; i++) dots += '<i class="' + (i < this.ballsLeft ? "on" : "") + '"></i>';
    h.balls.innerHTML = dots;
  }

  private callOut(text: string, tone: "hot" | "cool" | "dim" = "hot"): void {
    const h = this.hud;
    if (!h) return;
    h.call.textContent = text;
    h.call.className = "rail2-call show " + tone;
    this.callT = 1.5;
  }

  // ------------------------------------------------------------------ the run

  start(): void {
    this.restart();
  }

  restart(): void {
    kidsRoundStarted();
    this.score = 0;
    this.kills = 0;
    this.shots = 0;
    this.lastHit = null;
    this.ctx.showResults(false);
    this.ctx.showStats(null);
    this.ctx.setChoice(null);
    this.hud?.root.classList.remove("done");
    this.enterStage(0);
  }

  private enterStage(index: number): void {
    this.stage = index;
    const st = RAIL_STAGES[index];
    this.boss = st;
    const u = this.plateMat.uniforms;
    u.map.value = this.plates[index];
    (u.uFocus.value as THREE.Vector2).set(st.focus[0] / PLATE_W, 1 - st.focus[1] / PLATE_H);
    (u.uBodyC.value as THREE.Vector2).set(st.body.x / PLATE_W, 1 - st.body.y / PLATE_H);
    (u.uBodyR.value as THREE.Vector2).set(st.body.rx / PLATE_W, st.body.ry / PLATE_H);
    (u.uGlow.value as THREE.Color).setHex(st.glow);
    this.hemi.color.setHex(st.fill[0]);
    this.hemi.groundColor.setHex(st.fill[1]);
    this.hemi.intensity = st.fill[2];
    this.key.color.setHex(st.key);
    this.key.position.set(st.keyDir[0], st.keyDir[1], st.keyDir[2]);
    const mm = this.motes.material as THREE.LineBasicMaterial;
    mm.color.setHex(st.motes.color);
    this.motes.geometry.setDrawRange(0, st.motes.count * 2);
    this.rings.forEach((ring, i) => {
      const on = i < st.targets.length;
      ring.halo.visible = ring.lock.visible = on;
      (ring.halo.material as THREE.MeshBasicMaterial).color.setHex(st.glow);
    });
    this.clearScorches();
    this.bossHp = st.hpMax;
    this.ballsLeft = BALLS;
    this.burn = 0;
    this.hitGlow = 0;
    const sky = [0xa2c7d9, 0xb7e6ff, 0x283765][index];
    this.approach.background = new THREE.Color(sky);
    this.approach.fog = new THREE.FogExp2(sky, .005);
    this.skyLight.intensity = index === 2 ? .72 : 2;
    this.beginRush(4.2);
    this.travel(0);
    this.syncHud();
  }

  // One tracking shot per new opponent. The last second belongs to the robot.
  private get travelling() {
    return this.ballsLeft === BALLS && this.rushU < .76 &&
      (this.phase === "rush" || (this.phase === "tunnel" && this.swapped));
  }

  private travel(dt: number) {
    this.railway.update(dt);
    const t = clamp(this.rushU / .76, 0, 1);
    const z = -32 - this.stage * 100 - 76*t;
    this.locomotive.position.set(0, .18, z);
    const arc = smooth(clamp((t-.05)/.84, 0, 1));
    const angle = 2.37*(1-arc);
    const radius = 8.3 - 5.4*smooth(clamp((t-.6)/.4,0,1));
    const side = this.stage === 1 ? -1 : 1;
    this.chase.position.set(side * Math.sin(angle)*radius, 2.55 + 1.65*Math.sin(Math.PI*t) + .42*t, z + Math.cos(angle)*radius);
    this.chase.lookAt(0, 1.1 + 1.5*arc, z - .4 - 9*arc*arc);
  }

  private beginRush(span = RUSH_S): void {
    this.phase = "rush";
    this.phaseT = 0;
    this.rushU = 0;
    this.rushSpan = span;
    this.ball.visible = false;
    this.ballShadow.visible = false;
    this.ctx.setHint(this.travelling ? L("På väg till stationen", "Approaching the station") : L("🤖 Träffa roboten!", "🤖 Hit the robot!"));
  }

  private beginAim(): void {
    this.phase = "aim";
    this.phaseT = 0;
    this.ball.visible = true;
    this.ballShadow.visible = true;
    this.ball.position.copy(BALL_HOME);
    this.ball.scale.setScalar(1);
    const n = this.boss.targets.length;
    this.ctx.setHint(L("Tåget väntar på ditt slag. ", "The train waits for your shot. ") + (n === 1 ? L("Sikta mitt i tavlan", "Aim for the middle of the target") : n === 2 ? L("Sikta vänster eller höger", "Aim left or right") : L("Vänster, höger eller rakt fram", "Left, right or straight ahead")));
    this.syncHud();
  }

  gates(): { ready: boolean; shot: boolean } {
    return { ready: true, shot: this.phase === "aim" };
  }

  onBallReady(_event: BallReadyEvent): void {}

  onImpact(): void {
    if (this.phase === "aim") this.audio.hit();
  }

  /** Shift + click: the ball goes to the point of the picture under the mouse (x and y in the plate's pixels). */
  clickTarget(event: PointerEvent): ClickSpot | null {
    if (this.phase !== "aim") return null;
    const { origin, direction } = pointerRay(event, this.camera).ray;
    const a = this.platePoint(0, 0, new THREE.Vector3());
    const b = this.platePoint(PLATE_W, PLATE_H, new THREE.Vector3());
    const t = (a.z - origin.z) / direction.z;
    return {
      x: ((origin.x + direction.x * t - a.x) / (b.x - a.x)) * PLATE_W,
      y: ((origin.y + direction.y * t - a.y) / (b.y - a.y)) * PLATE_H,
      z: 0,
    };
  }

  onShot(event: ShotEvent): void {
    if (this.phase !== "aim") return;
    if (event.side === "unknown") {
      this.ctx.setHint(L("Kunde inte läsa riktningen. Slå igen!", "Could not read direction. Swing again!"));
      this.audio.retry();
      return;
    }
    const launch = launchFromShot(event);
    const carry = event.totalDistance ?? simulateCarry({ ballSpeedMs: launch.ballSpeedMs, launchAngle: launch.launchAngle, backspinRpm: launch.backspinRpm }).carry;
    // Where the ball meets the machine. The aim decides: a ball on line with a target goes to that
    // target, and the launch only moves it up or down within the disc (a clean 14° strikes the middle).
    // Off line, the height is what the launch gave it, and it finds armour or air.
    const kids = partyAssistance("shooter");
    const deg = (launch.launchAngle * 180) / Math.PI;
    let x = PLATE_W / 2 + clamp(((launch.direction * 180) / Math.PI) * PX_PER_DEG, -AIM_EDGE, AIM_EDGE);
    let y = 760 - clamp((deg - 4) / 26, 0, 1) * 640;
    let near = this.boss.targets[0];
    for (const tg of this.boss.targets) if (Math.abs(x - tg.x) < Math.abs(x - near.x)) near = tg;
    if (Math.abs(x - near.x) < near.r * (kids ? 2.2 : 1.15)) {
      y = near.y - clamp((deg - 14) / 16, -1, 1) * near.r * (kids ? 0.3 : 0.8);
      if (kids) x += (near.x - x) * 0.6;
    }
    if (event.landAt) this.fire(event.landAt.x, event.landAt.y);
    else this.fire(x, y);
    this.ctx.showStats({
      shotLabel: L("Boll ", "Ball ") + (BALLS - this.ballsLeft) + "/" + BALLS,
      measured: event.totalDistance !== undefined,
      distanceM: Math.round(carry),
      ballSpeedMs: launch.ballSpeedMs,
      launchAngleDeg: deg,
      scoreLabel: L("Poäng", "Score"),
      scoreValue: String(this.score),
    });
  }

  /** What a ball meets at a point of the picture (in the plate's pixels). */
  hitAt(x: number, y: number): RailHit {
    let hit: RailHit = "miss";
    for (const tg of this.boss.targets) {
      const d = Math.hypot(x - tg.x, y - tg.y) / tg.r;
      const h: RailHit | null = d <= 0.34 ? "bullseye" : d <= 0.68 ? "inner" : d <= 1 ? "outer" : null;
      if (h && DAMAGE[h] > DAMAGE[hit]) hit = h;
    }
    if (hit === "miss" && this.boss.armour.some((e) => ((x - e.x) / e.rx) ** 2 + ((y - e.y) / e.ry) ** 2 <= 1)) hit = "armour";
    return hit;
  }

  /** A ball sent at a point of the picture (in the plate's pixels). The tests come in here too. */
  fire(x: number, y: number): void {
    if (this.phase !== "aim") return;
    this.shotHit = this.hitAt(x, y);
    this.shotPx = [x, y];
    this.shots += 1;
    this.ballsLeft -= 1;
    this.phase = "shot";
    this.phaseT = 0;
    this.trailFade = 1;
    this.ballShadow.visible = false;
    this.ctx.setHint("");
    this.audio.whoosh();
    this.syncHud();
  }

  private strike(): void {
    const st = this.boss;
    const hit = this.shotHit;
    this.lastHit = hit;
    const dmg = DAMAGE[hit];
    this.phase = "impact";
    this.phaseT = 0;
    this.ball.visible = false;
    // the ball is a bomb: wherever it ends up, it goes off
    kidsResult(hit === "miss" ? "miss" : hit === "bullseye" ? "super" : "hit", kidsScreenOf(hit === "miss" ? this.ball.position : this.shotTo, this.camera));
    if (hit === "miss") {
      this.bomb(this.ball.position.clone(), 0.75);
      this.callOut(L("MISS", "MISS"), "dim");
    } else {
      this.bossHp = Math.max(0, this.bossHp - dmg);
      this.score += dmg * 10 + (hit === "bullseye" ? 200 : 0);
      const big = hit !== "armour";
      this.hitGlow = big ? 1 : 0.35;
      this.kick = big ? 1 : 0.4;
      const at = this.shotTo.clone();
      this.bomb(at, hit === "bullseye" ? 1.35 : big ? 1.1 : 0.8);
      this.fx.spawnShockwave(at, big ? st.glow : 0xdfe8ff, hit === "bullseye" ? 7 : big ? 4.6 : 2.4, true);
      this.scorch(this.shotPx[0], this.shotPx[1], hit === "bullseye" ? 250 : big ? 210 : 130);
      if (!big) this.audio.blockHit();
      this.callOut(
        hit === "bullseye" ? "BULLSEYE  −" + dmg : hit === "armour" ? L("PANSAR  −", "ARMOUR  −") + dmg : L("TRÄFF  −", "HIT  −") + dmg,
        big ? "hot" : "dim",
      );
    }
    this.syncHud();
  }

  private afterImpact(): void {
    const st = this.boss;
    if (this.bossHp <= 0) {
      // it burns out where it stands
      this.phase = "kill";
      this.phaseT = 0;
      this.kills += 1;
      this.score += 500 + this.ballsLeft * 250;
      this.audio.collapse();
      this.callOut(L(st.nameSv, st.nameEn) + L(" FALLER!", " FALLS!"), "hot");
      this.syncHud();
      return;
    }
    if (this.ballsLeft <= 0) {
      // out of balls: it has its blow at the train, and the train is into the tunnel
      this.phase = "escape";
      this.phaseT = 0;
      this.shake.kick(1);
      this.kick = 1;
      this.audio.collapse();
      this.callOut(L(st.nameSv, st.nameEn) + L(" KOMMER UNDAN", " GETS AWAY"), "dim");
      return;
    }
    this.beginRush();
  }

  private leaveStage(): void {
    if (this.stage + 1 >= RAIL_STAGES.length) {
      this.finish();
      return;
    }
    this.phase = "tunnel";
    this.phaseT = 0;
    this.swapped = false;
    this.audio.whistle();
    this.ctx.setHint(L("Tunnel …", "Tunnel …"));
  }

  private finish(): void {
    this.phase = "results";
    this.phaseT = 0;
    this.ctx.setHint("");
    this.hud?.root.classList.add("done"); // the read-outs go; the picture stays, dimmed, behind the result
    this.audio.podiumFanfare();
    this.ctx.showResults(
      true,
      L("Robottåget: ", "Robot Train: ") + this.kills + "/" + RAIL_STAGES.length + L(" maskiner nedkämpade · ", " machines brought down · ") + this.score + L(" poäng", " points"),
    );

  }

  /** Where the ball is, k of the way from the roof to the point it was sent at. */
  private ballAt(k: number, out: THREE.Vector3): THREE.Vector3 {
    out.lerpVectors(BALL_HOME, this.shotTo, k);
    out.y += Math.sin(k * Math.PI) * 1.5;
    return out;
  }

  update(dt: number): void {
    const real = Math.min(dt, 0.05);
    this.clock += real;
    this.phaseT += real;
    if (this.phase === "results" && this.phaseT >= 2.5) { this.restart(); return; }
    const st = this.boss;
    const u = this.plateMat.uniforms;

    // how fast time runs, how hard the picture is pushed in and smeared
    let wantTime = 1;
    let wantZoom = 1.05;
    let wantBlur = 0.2;
    if (this.phase === "rush") {
      const land = smooth(clamp((this.rushU - 0.76) / 0.24, 0, 1));
      wantTime = 1 - land * (1 - SLOW);
      wantZoom = 1.05 - land * 0.045;
      wantBlur = 0.2 * (1 - land) + 0.012;
    } else if (this.phase === "aim") {
      wantTime = SLOW;
      wantZoom = 1.005 + Math.min(this.phaseT, 30) * 0.001; // it comes slowly nearer
      wantBlur = 0.012;
    } else if (this.phase === "shot" || this.phase === "impact") {
      wantTime = this.phase === "shot" ? 0.1 : 0.14;
      wantZoom = this.zoom;
      wantBlur = 0.012;
    } else if (this.phase === "kill") {
      wantTime = 0.3;
      wantZoom = 1.04;
      wantBlur = 0.03;
    } else if (this.phase === "escape") {
      wantTime = 0.7;
      wantZoom = 1.05;
      wantBlur = 0.12;
    } else if (this.phase === "tunnel") {
      wantZoom = 1.06;
      wantBlur = 0.26;
    } else {
      wantTime = 0.25;
      wantZoom = 1.03;
      wantBlur = 0.03;
    }
    this.timeScale += (wantTime - this.timeScale) * Math.min(1, real * 5);
    this.zoom += (wantZoom - this.zoom) * Math.min(1, real * 3.5);
    this.blur += (wantBlur - this.blur) * Math.min(1, real * 5);
    const ts = this.timeScale;
    const speedK = clamp(ts, 0, 1);
    this.kick = Math.max(0, this.kick - real * 2.6);
    this.hitGlow = Math.max(0, this.hitGlow - real * 2.2);

    // ---- what happens
    if (this.phase === "rush") {
      const arriving = this.travelling;
      this.rushU = Math.min(1, this.rushU + real / this.rushSpan);
      if (this.travelling) this.travel(real);
      else if (arriving) this.audio.whoosh(.75);
      if (this.rushU >= 1) {
        this.audio.whoosh(0.5);
        this.beginAim();
      }
    } else if (this.phase === "shot") {
      const k = clamp(this.phaseT / 0.85, 0, 1);
      this.platePoint(this.shotPx[0], this.shotPx[1], this.shotTo, 0.5);
      this.ballAt(k, this.ball.position);
      this.ball.rotation.x -= real * 26;
      // (the ball is drawn larger the farther it has flown, or it would be a speck by the time it strikes)
      this.ball.scale.setScalar((1 + k * 1.5) * (this.shotHit === "miss" ? 1 - smooth(clamp((k - 0.55) / 0.45, 0, 1)) * 0.8 : 1));
      this.drawTrail(k);
      if (k >= 1) this.strike();
    } else if (this.phase === "impact") {
      // (and goes on going off for a moment, all round the place it struck)
      if (this.phaseT < 0.5 && Math.floor(this.phaseT / 0.08) !== Math.floor((this.phaseT - real) / 0.08)) {
        const a = Math.random() * Math.PI * 2;
        const at = this.bombAt.clone().add(new THREE.Vector3(Math.cos(a), Math.sin(a), 0).multiplyScalar((1 + Math.random() * 2.2) * this.bombSize));
        this.flash(at, (8 + Math.random() * 8) * this.bombSize, Math.random() < 0.5 ? 0xff9a2a : 0xff5a1a, 0.42);
        this.fx.burstSparks(at, 0xffc21a, 14);
      }
      if (this.phaseT >= 0.95) this.afterImpact();
    } else if (this.phase === "kill") {
      this.burn = clamp(this.phaseT / 1.9, 0, 1);
      if (this.phaseT < 2.1 && Math.floor(this.phaseT / 0.11) !== Math.floor((this.phaseT - real) / 0.11)) {
        const a = Math.random() * Math.PI * 2;
        const d = Math.sqrt(Math.random()) * 0.55;
        const at = this.platePoint(st.body.x + Math.cos(a) * st.body.rx * d, st.body.y + Math.sin(a) * st.body.ry * d, new THREE.Vector3(), 0.6);
        const size = 16 + Math.random() * 14;
        this.flash(at, size, Math.random() < 0.5 ? 0xff9a2a : 0xff6a1a, 0.55);
        this.flash(at, size * 0.5, 0xfff2c8, 0.32);
        this.fx.burstSparks(at, 0xffc21a, 36);
        this.shake.kick(0.4);
        this.kick = Math.max(this.kick, 0.5);
        if (Math.floor(this.phaseT / 0.11) % 3 === 0) this.audio.explode();
      }
      if (this.phaseT >= 2.7) this.leaveStage();
    } else if (this.phase === "escape") {
      if (this.phaseT >= 1.6) this.leaveStage();
    } else if (this.phase === "tunnel") {
      // dark for a breath (a tunnel), and out into the next stretch
      if (!this.swapped && this.phaseT >= 0.6) {
        this.swapped = true;
        this.enterStage(this.stage + 1);
        this.phase = "tunnel";
        this.phaseT = 0.6;
      }
      if (this.swapped && this.phaseT >= 1.2) {
        this.phase = "rush";
        this.phaseT = 0;
      }
    }

    // ---- the picture
    const buzz = speedK * 0.0016;
    const cam = this.shake.update(real);
    (u.uShake.value as THREE.Vector2).set(Math.sin(this.clock * 61) * buzz, Math.cos(this.clock * 53) * buzz);
    // the machine's own movement: thrown about at speed, a slow breath at a station, a jolt when it is hit
    (u.uSway.value as THREE.Vector2).set(
      Math.sin(this.clock * 2.7) * 0.006 * speedK + Math.sin(this.clock * 0.9) * 0.0012,
      Math.sin(this.clock * 6.1) * 0.006 * speedK + Math.sin(this.clock * 1.3) * 0.004 * (1 - speedK) + this.kick * 0.012,
    );
    u.uZoom.value = this.zoom + this.kick * 0.02;
    u.uBlur.value = this.blur + this.kick * 0.025;
    u.uHit.value = this.hitGlow;
    u.uBurn.value = this.burn;
    u.uSlow.value = 1 - speedK;
    u.uTime.value = this.clock % 100;
    this.camera.position.set(clamp(cam.x * 2.4, -0.5, 0.5), clamp(cam.y * 2.4, -0.5, 0.5), 0);

    // the targets: a glow that beats, and a ring that closes on each while there is a shot to take
    this.aimK += ((this.phase === "aim" ? 1 : 0) - this.aimK) * Math.min(1, real * (this.phase === "aim" ? 3 : 8));
    const upp = this.unitPerPx;
    st.targets.forEach((tg, i) => {
      const ring = this.rings[i];
      if (!ring) return;
      this.platePoint(tg.x, tg.y, ring.halo.position, 0.2);
      ring.lock.position.copy(ring.halo.position);
      ring.halo.scale.setScalar(tg.r * 3 * upp);
      ring.lock.scale.setScalar(tg.r * 2.42 * upp * (1.7 - 0.7 * smooth(clamp(this.aimK, 0, 1))));
      ring.lock.rotation.z = this.clock * 0.5 * (i % 2 ? -1 : 1);
      (ring.halo.material as THREE.MeshBasicMaterial).opacity = this.aimK * (0.2 + 0.14 * Math.sin(this.clock * 5.2 + i));
      (ring.lock.material as THREE.MeshBasicMaterial).opacity = this.aimK * 0.95;
    });
    for (const s of this.scorches) {
      this.platePoint(s.x, s.y, s.mesh.position, 0.3);
      s.mesh.scale.setScalar((s.mesh.userData.size as number) * upp);
      (s.mesh.material as THREE.MeshBasicMaterial).opacity = 0.92 * (1 - this.burn);
    }
    for (const f of this.flashes) {
      if (f.life <= 0) continue;
      f.life -= real;
      const k = clamp(f.life / f.span, 0, 1);
      f.mat.opacity = k * k;
      f.mesh.scale.setScalar(f.size * (0.45 + 0.55 * (1 - k)));
      if (f.life <= 0) f.mesh.visible = false;
    }
    // a hurt machine smokes from where it was struck
    if (this.scorches.length && this.bossHp < st.hpMax * 0.7 && this.phase !== "tunnel" && this.phase !== "results") {
      this.smokeT -= real * Math.max(ts, 0.3);
      if (this.smokeT <= 0) {
        this.smokeT = 0.12;
        const s = this.scorches[Math.floor(Math.random() * this.scorches.length)];
        this.fx.emitSteam(this.platePoint(s.x, s.y, new THREE.Vector3(), 0.7), 0x30303a, 1);
      }
    }
    // the trail lingers a moment after the ball has struck
    if (this.phase !== "shot") this.trailFade = Math.max(0, this.trailFade - real * 2.4);
    (this.trail.material as THREE.MeshBasicMaterial).opacity = this.trailFade * 0.9;

    // what is in the air
    const mo = st.motes;
    const rush = 70 * ts;
    const fall = mo.fall * Math.max(ts, 0.02);
    const tail = Math.max(0.05, rush * 0.045);
    for (let i = 0; i < mo.count; i++) {
      const o = i * 3;
      let x = this.moteSeed[o];
      let y = this.moteSeed[o + 1] - fall * real;
      let z = this.moteSeed[o + 2] + rush * real * (0.55 + (i % 7) * 0.1);
      if (z > -1.2) {
        z -= PLATE_Z - 3;
        x = (Math.random() - 0.5) * 30;
      }
      if (y < -9) y += 18;
      else if (y > 9) y -= 18;
      this.moteSeed[o] = x;
      this.moteSeed[o + 1] = y;
      this.moteSeed[o + 2] = z;
      const p = i * 6;
      this.motePos[p] = x;
      this.motePos[p + 1] = y;
      this.motePos[p + 2] = z;
      this.motePos[p + 3] = x;
      this.motePos[p + 4] = y + (mo.fall > 0 ? 0.16 : 0) + fall * 0.045;
      this.motePos[p + 5] = z - tail;
    }
    (this.motes.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.motes.material as THREE.LineBasicMaterial).opacity = mo.opacity * (0.5 + 0.5 * speedK);

    this.fx.update(real * Math.max(ts * 2.2, 0.4));
    this.blast.update(real);

    // ---- read-outs
    const h = this.hud;
    if (h) {
      h.veil.style.opacity = String(clamp((1 - ts) * 0.9, 0, 0.9));
      const kmh = this.phase === "aim" ? 0 : Math.round(KMH * clamp(ts, 0, 1));
      if (kmh !== this.lastSpeed) {
        this.lastSpeed = kmh;
        h.speed.textContent = this.phase === "aim" ? L("Inväntar slag", "Awaiting shot") : kmh + " km/h";
      }
      if (this.callT > 0) {
        this.callT -= real;
        if (this.callT <= 0) h.call.className = "rail2-call";
      }
      const dark = this.phase === "tunnel" ? 1 - Math.abs(this.phaseT - 0.6) / 0.6 : 0;
      const arrival = this.phase === "rush" && this.ballsLeft === BALLS
        ? 1 - Math.abs(this.rushU - .76) / .055 : 0;
      h.dark.style.opacity = String(clamp(Math.max(dark * 1.7, arrival * 1.25), 0, 1));
      // beaten: the picture goes out in a white glare
      const white = this.phase === "kill" ? smooth(clamp((this.phaseT - 2.1) / 0.5, 0, 1)) : this.phase === "tunnel" && !this.swapped ? 1 - clamp(this.phaseT / 0.5, 0, 1) : 0;
      h.white.style.opacity = String(white);
    }
  }

  /** The trail: a beam from the roof to the ball along the way it has come. It runs up the screen, so its width lies across. */
  private drawTrail(k: number): void {
    const n = this.trailPos.length / 6;
    const a = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      // (it comes up from under the edge of the screen, through where the ball lay)
      const f = Math.max(0, (i - 1) / (n - 2));
      if (i === 0) a.set(BALL_HOME.x, BALL_HOME.y - 1.6, BALL_HOME.z + 0.4);
      else this.ballAt(k * f, a);
      // (drawn wider the farther off it is, like the ball, or it would thin to a hair)
      const w = 0.34 * (1 + k * f * 1.2);
      const o = i * 6;
      this.trailPos[o] = a.x - w;
      this.trailPos[o + 1] = a.y;
      this.trailPos[o + 2] = a.z;
      this.trailPos[o + 3] = a.x + w;
      this.trailPos[o + 4] = a.y;
      this.trailPos[o + 5] = a.z;
    }
    (this.trail.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }

  render(renderer: THREE.WebGLRenderer): void {
    if (this.travelling) {
      kidsClearTarget();
      renderer.render(this.approach, this.chase);
      return;
    }
    kidsTarget(this.plate.position, this.camera, undefined, renderer.domElement);
    renderer.render(this.scene, this.camera);
  }

  resize(width: number, height: number): void {
    this.chase.aspect = width / Math.max(height, 1);
    this.chase.updateProjectionMatrix();
    this.camera.aspect = width / Math.max(height, 1);
    this.camera.updateProjectionMatrix();
    this.fitPlate();
  }

  dispose(): void {
    this.hud?.root.remove();
    this.hud = null;
    this.clearScorches();
    for (const tex of this.plates) tex.dispose();
    this.fx.dispose();
    this.blast.dispose();
    this.approach.traverse(node => { if (node instanceof THREE.InstancedMesh) node.dispose(); });
    disposeObject3D(this.approach);
    disposeObject3D(this.scene);
  }
}
