// ============================================================================
// Bullseye on a practice ground (the rules are in targetGames.ts): rings on the
// ground. A player's first ball sets how far out their target stands; the next
// five are played at it. The tee is a deck high on a hillside, so that the
// rings are seen from above, and a sign over the flag says how far away and how
// far below the tee the target lies.
//
// Turns pass through the shared party (core/party.ts): the game asks it whose
// ball this was. Everything is said on the screen with the shared hint line and
// stats panel, so the game frame, the players' coins and the narrator work as
// in every other game.
// ============================================================================
import * as THREE from "three";
import { L } from "../../i18n/index";
import type { BallReadyEvent, ShotEvent } from "../../core/events";
import { clamp } from "../../core/events";
import { getParty } from "../../core/party";
import { createBallState, GRAVITY, stepBall, type BallState } from "../../physics/golfBall";
import { launchFromShot } from "../../physics/launch";
import { planToRest, type RollToRest } from "../../physics/clickShot";
import { groundUnderPointer, type ClickSpot } from "../shared/clickPoint";
import { createPastureGroundMaterial } from "../pony/ponyScenery";
import { AaaFxSystem, buildCountrysideBackdrop, CameraShake, createAaaSceneHandle, type CountrysideHandle } from "../shared/aaaVisuals";
import { createAtmosphere, type AtmosphereHandle } from "../../core/atmosphere";
import { BallTrail, createGolfBall, createGolfTee, createReadyRing, disposeObject3D } from "../shared/golfBallMesh";
import { buildFindBoard, type FindBoard } from "../shared/findBoard";
import { getMowedTurfTextures, getSoftGlowTexture } from "../shared/proceduralTextures";
import type { GameMode, ModeContext } from "../types";
import { createContactShadow } from "./proArenaAssets";
import { BULLSEYE_BALLS, BULLSEYE_POINTS, BULLSEYE_RINGS, BULLSEYE_DECK_EDGE_M, bullseyeBall, bullseyeDrop, bullseyeScale, bullseyeSlope, newBullseyePlayer, type BullseyePlayer } from "./targetGames";

type Phase = "ready" | "flight" | "show";

/** The rings as they are painted, the bullseye first: gold, red, blue, navy, white (an archery target's colours). */
const RING_PAINT = ["#ffd23f", "#e5383b", "#2a7de1", "#1d2a44", "#f4f6f8"];
const RING_HEX = [0xffd23f, 0xe5383b, 0x2a7de1, 0x6f86b8, 0xf4f6f8];
/** The backdrop goes down with the valley, so that its painted fields meet the far end of the range (m). */
const HORIZON_DOWN_M = 32;
/** How far down the range the trophy board stands. */
const TROPHIES_Z = -24;
/** ... and how high its posts lift it, so that it is seen over the edge of the deck (m). */
const TROPHIES_UP_M = 4.2;
/** The camera's angle, and the narrowest it goes for a target far away. */
const FOV_WIDE = 46;
const FOV_FAR = 36;
/** The sign over the flag, as it is drawn (px). */
const SIGN_W = 460;
const SIGN_H = 256;
/** ... and how much of the screen's height it takes. */
const SIGN_SCREEN = 0.12;
/** How long the result of a ball is shown before the next player is up (s). */
const SHOW_S = 2.4;
/** A ball that has not stopped by now is taken where it is (s). */
const FLIGHT_MAX_S = 24;
/** The ball's middle over the ground it lies on (m). */
const BALL_R = 0.085;
/** How much of the hill's pull a rolling ball feels: the grass on it is long enough to hold a ball, so a short shot stays short. */
const HILL_ROLL = 0.2;
/** The range is level from side to side this far out from its middle (m); beyond it the ground rises to low hills. */
const VALLEY_HALF_M = 62;

/** Half the deck's width, and how far back it reaches (m). */
const DECK_HALF_M = 6;
const DECK_BACK_M = 11;

/** How high the ground lies (m); the tee is at 0. */
function groundY(x: number, z: number): number {
  const out = Math.max(0, Math.abs(x) - VALLEY_HALF_M);
  const rise = out === 0 ? 0 : (1 - Math.exp(-(out * out) / 5200)) * (13 + 5 * Math.sin(z * 0.021 + (x > 0 ? 1.3 : 0)) + 3 * Math.sin(z * 0.047 + x * 0.02));
  return rise - bullseyeDrop(-z);
}

/** What a ball lands on: the deck by the tee, otherwise the ground. */
function floorY(x: number, z: number): number {
  return Math.abs(x) <= DECK_HALF_M && z >= -BULLSEYE_DECK_EDGE_M ? 0 : groundY(x, z);
}

/** ... and how high a ball's middle is when it lies there. */
function ballOn(x: number, z: number): number {
  return floorY(x, z) + BALL_R;
}

/** Ground from z `near` to `far`, `width` across, laid over the hill; rows lie closer together where it bends the most. */
function groundGeometry(width: number, near: number, far: number, columns: number): THREE.BufferGeometry {
  const rows: number[] = [near];
  for (let z = near; z > far; ) {
    z = Math.max(far, z - (z > 4 ? 12 : z > -60 ? 2 : 6));
    rows.push(z);
  }
  // (a plane's first row is its far one: the other way round the ground would face down)
  rows.reverse();
  const geo = new THREE.PlaneGeometry(1, 1, columns, rows.length - 1);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) * width;
    const z = rows[Math.floor(i / (columns + 1))];
    pos.setXYZ(i, x, groundY(x, z), z);
    uv.setY(i, (near - z) / (near - far));
  }
  geo.computeVertexNormals();
  return geo;
}

export class TargetGameMode implements GameMode {
  readonly id = "bullseye";
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(FOV_WIDE, 1, 0.1, 1400);

  private readonly ctx: ModeContext;
  private readonly aaa;
  private readonly fx = new AaaFxSystem(180);
  /** The trophies the players have found, on a board to the left of the target. */
  private trophies: FindBoard | null = null;
  private readonly shake = new CameraShake();
  private readonly ball = createGolfBall(0.085);
  private readonly ballShadow = createContactShadow(0.2, 0.5);
  private readonly tee = createGolfTee(0.12);
  private readonly readyRing = createReadyRing(0xffffff, 0.26);
  private readonly trail = new BallTrail(0xffffff, 110);
  private phase: Phase = "ready";
  private state: BallState | null = null;
  private roll: RollToRest | null = null;
  private clock = 0;
  private flightT = 0;
  private showT = 0;
  private shooter = 0;
  private shotSpeedMs = 0;
  private shotAngleDeg = 0;
  private measured = false;
  private readonly camPos = new THREE.Vector3(0, 2.9, 5.6);
  private readonly camLook = new THREE.Vector3(0, groundY(0, -90) - 2, -90);
  private readonly tmp = new THREE.Vector3();

  private readonly players: BullseyePlayer[] = [0, 1, 2, 3].map(() => newBullseyePlayer());
  private readonly rings = new THREE.Group();
  private ringsAtM = 0;
  /** Seconds left of the look at the target from above, before the camera comes down behind the ball. */
  private overviewT = 0;
  private countryside: CountrysideHandle | null = null;
  private atmosphere: AtmosphereHandle | null = null;
  private flag: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial> | null = null;
  private bullGlow: THREE.Sprite | null = null;
  /** The painted rings, laid over the ground wherever the target is put. */
  private disc: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> | null = null;
  private readonly pennants: THREE.Object3D[] = [];
  /** The sign over the flag: how far away the target is, and how far below the tee. */
  private sign: THREE.Sprite | null = null;
  private signCanvas: HTMLCanvasElement | null = null;

  constructor(ctx: ModeContext) {
    this.ctx = ctx;
    this.aaa = createAaaSceneHandle(this.scene, "countryside-golden");
    this.buildRange();
    this.ball.castShadow = true;
    (this.readyRing.material as THREE.MeshBasicMaterial).opacity = 0.3;
    this.readyRing.position.set(0, 0.016, 0);
    this.scene.add(this.ball, this.ballShadow, this.tee, this.readyRing, this.trail.line, this.fx.group);
    this.trophies = buildFindBoard("trophies", { width: 5 });
    if (this.trophies) {
      this.trophies.group.position.set(-14, groundY(-14, TROPHIES_Z) + TROPHIES_UP_M, TROPHIES_Z);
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

  // -------------------------------------------------------------------------
  // Bullseye: a meadow range in the evening sun
  // -------------------------------------------------------------------------

  private buildRange(): void {
    this.scene.background = new THREE.Color(0x78c7f7);
    this.scene.fog = new THREE.Fog(0xe6e2c4, 170, 640);
    this.scene.add(new THREE.HemisphereLight(0xf6fbff, 0x4f913d, 1.15));
    const sun = new THREE.DirectionalLight(0xfff1cf, 1.7);
    sun.position.set(26, 36, 20);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0005;
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 140;
    const d = 30;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    this.scene.add(sun);

    this.countryside = buildCountrysideBackdrop({
      radius: 96,
      horizonVariant: "gallop-meadow",
      horizonRadius: 330,
      horizonHeight: 240,
      horizonBottomY: -80 - HORIZON_DOWN_M,
      horizonCenterZ: -110,
    });
    this.scene.add(this.countryside.group);
    this.atmosphere = createAtmosphere(this.scene, "sunny-countryside", { radius: 480, centerZ: -110, horizonY: -14 - HORIZON_DOWN_M });
    this.plantOnHill(this.countryside.group);

    // the meadow, and down the middle of it a mown range with its stripes
    const meadow = new THREE.Mesh(groundGeometry(760, 90, -530, 76), createPastureGroundMaterial(44, 36, 0xc4ec9a));
    meadow.receiveShadow = true;
    this.scene.add(meadow);
    const mown = getMowedTurfTextures();
    if (mown) {
      const map = mown.map.clone();
      map.wrapS = THREE.RepeatWrapping;
      map.wrapT = THREE.RepeatWrapping;
      map.repeat.set(12, 58);
      map.needsUpdate = true;
      const lane = new THREE.Mesh(groundGeometry(VALLEY_HALF_M * 2, 90, -530, 8), new THREE.MeshStandardMaterial({ map, roughness: 0.9, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
      lane.position.y = 0.008;
      lane.receiveShadow = true;
      this.scene.add(lane);
    }

    // the tee: a mat of darker turf between two white markers
    const mat = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 2.6), new THREE.MeshStandardMaterial({ color: 0x2c6b33, roughness: 0.95 }));
    mat.rotation.x = -Math.PI / 2;
    mat.position.set(0, 0.012, 0.2);
    mat.receiveShadow = true;
    this.scene.add(mat);
    const marker = new THREE.MeshPhysicalMaterial({ color: 0xf8fafc, roughness: 0.25, clearcoat: 0.8 });
    for (const sx of [-1, 1]) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.09, 20, 14), marker);
      m.position.set(sx * 1.5, 0.09, -0.6);
      m.castShadow = true;
      this.scene.add(m);
    }

    // yardage boards down both sides, every 50 m
    for (let dist = 50; dist <= 250; dist += 50) {
      // (clear of the rings of a target set at that distance)
      const side = BULLSEYE_RINGS[BULLSEYE_RINGS.length - 1] * bullseyeScale(dist) + 7;
      // (the trophy board stands where the left one at 50 m would)
      for (const sx of dist === 50 ? [1] : [-1, 1]) this.scene.add(this.distanceBoard(dist, sx * side));
    }

    this.buildDeck();
    this.buildTarget();
  }

  /** The deck the ball is hit from: planks on posts, with a rail down either side. */
  private buildDeck(): void {
    const long = BULLSEYE_DECK_EDGE_M + DECK_BACK_M;
    const midZ = (DECK_BACK_M - BULLSEYE_DECK_EDGE_M) / 2;
    const plank = [0x9c7146, 0xa87c4f, 0x8f673f].map((color) => new THREE.MeshStandardMaterial({ color, roughness: 0.82 }));
    const beamMat = new THREE.MeshStandardMaterial({ color: 0x6b4526, roughness: 0.85 });
    const plankM = 0.3;
    const plankGeo = new THREE.BoxGeometry(DECK_HALF_M * 2, 0.08, plankM - 0.02);
    const count = Math.round(long / plankM);
    for (let m = 0; m < plank.length; m++) {
      const mine: number[] = [];
      for (let i = 0; i < count; i++) if ((i * 7 + (i >> 2)) % 3 === m) mine.push(i);
      const planks = new THREE.InstancedMesh(plankGeo, plank[m], mine.length);
      const at = new THREE.Matrix4();
      mine.forEach((i, n) => planks.setMatrixAt(n, at.makeTranslation(0, -0.04, -BULLSEYE_DECK_EDGE_M + (i + 0.5) * plankM)));
      planks.receiveShadow = true;
      this.scene.add(planks);
    }
    const front = new THREE.Mesh(new THREE.BoxGeometry(DECK_HALF_M * 2 + 0.1, 0.34, 0.12), beamMat);
    front.position.set(0, -0.2, -BULLSEYE_DECK_EDGE_M - 0.04);
    this.scene.add(front);
    const railGeo = new THREE.BoxGeometry(0.1, 0.1, long);
    const postGeo = new THREE.BoxGeometry(0.14, 1.05, 0.14);
    const legGeo = new THREE.CylinderGeometry(0.16, 0.18, 7, 10);
    for (const sx of [-1, 1]) {
      const x = sx * (DECK_HALF_M - 0.12);
      for (const y of [0.55, 1.02]) {
        const rail = new THREE.Mesh(railGeo, beamMat);
        rail.position.set(x, y, midZ);
        rail.castShadow = true;
        this.scene.add(rail);
      }
      for (let i = 0; i <= 5; i++) {
        const post = new THREE.Mesh(postGeo, beamMat);
        post.position.set(x, 0.52, -BULLSEYE_DECK_EDGE_M + 0.1 + (i / 5) * (long - 0.2));
        post.castShadow = true;
        this.scene.add(post);
      }
      for (const z of [-BULLSEYE_DECK_EDGE_M + 0.3, DECK_BACK_M - 0.3]) {
        const leg = new THREE.Mesh(legGeo, beamMat);
        leg.position.set(x, -3.6, z);
        this.scene.add(leg);
      }
    }
  }

  /** Trees and barn stand on the ground where they are, and out of the way of the rings. */
  private plantOnHill(group: THREE.Group): void {
    const trees: THREE.Object3D[] = [];
    for (const thing of group.children) {
      // (the painted horizon and the motes in the air are not Groups)
      if (!(thing instanceof THREE.Group)) continue;
      const p = thing.position;
      const clear = 16 + Math.max(0, -p.z) * 0.42;
      if (Math.abs(p.x) < clear) p.x = Math.sign(p.x || 1) * clear;
      p.y = groundY(p.x, p.z) - 0.05;
      if (p.z < -20 && trees.length < 8 && Math.hypot(p.x + 50, p.z + 60) > 14) trees.push(thing);
    }
    // more of the same trees up the sides of the valley, all the way out
    if (trees.length === 0) return;
    for (let i = 0; i < 30; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const z = -70 - i * 9.5;
      const x = side * (VALLEY_HALF_M + 12 + ((i * 37) % 60));
      const tree = trees[(i * 5) % trees.length].clone();
      tree.position.set(x, groundY(x, z) - 0.1, z);
      tree.rotation.y = i * 1.7;
      tree.scale.setScalar(1.3 + ((i * 13) % 7) * 0.12);
      group.add(tree);
    }
  }

  private distanceBoard(dist: number, x: number): THREE.Group {
    const g = new THREE.Group();
    let map: THREE.CanvasTexture | null = null;
    if (typeof document !== "undefined") {
      const canvas = document.createElement("canvas");
      canvas.width = 256;
      canvas.height = 128;
      const c = canvas.getContext("2d");
      if (c) {
        c.fillStyle = "#12233a";
        c.fillRect(0, 0, 256, 128);
        c.strokeStyle = "#ffd23f";
        c.lineWidth = 8;
        c.strokeRect(6, 6, 244, 116);
        c.fillStyle = "#ffffff";
        c.font = "800 84px 'Avenir Next', 'Segoe UI', sans-serif";
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.fillText(String(dist), 128, 68);
        map = new THREE.CanvasTexture(canvas);
        map.colorSpace = THREE.SRGBColorSpace;
      }
    }
    const board = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.1, 0.12), new THREE.MeshStandardMaterial({ color: map ? 0xffffff : 0x12233a, map, roughness: 0.5 }));
    board.position.y = 2.3;
    board.castShadow = true;
    const legMat = new THREE.MeshStandardMaterial({ color: 0x8b6f47, roughness: 0.85 });
    for (const sx of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.4, 8), legMat);
      leg.position.set(sx * 1.7, 1.2, 0);
      g.add(leg);
    }
    g.add(board);
    g.position.set(x, groundY(x, -dist), -dist);
    g.rotation.y = x > 0 ? -0.35 : 0.35;
    return g;
  }

  /** The target: rings painted on the grass, their numbers, a flag in the middle and pennants round the rim. */
  private buildTarget(): void {
    const outer = BULLSEYE_RINGS[BULLSEYE_RINGS.length - 1];
    let map: THREE.CanvasTexture | null = null;
    if (typeof document !== "undefined") {
      const S = 1024;
      const canvas = document.createElement("canvas");
      canvas.width = S;
      canvas.height = S;
      const c = canvas.getContext("2d");
      if (c) {
        const mid = S / 2;
        const R = S / 2 - 8;
        const px = (m: number): number => (m / outer) * R;
        for (let i = BULLSEYE_RINGS.length - 1; i >= 0; i--) {
          c.fillStyle = RING_PAINT[i];
          c.beginPath();
          c.arc(mid, mid, px(BULLSEYE_RINGS[i]), 0, Math.PI * 2);
          c.fill();
        }
        // the lines between the rings, and a dark edge round the whole target
        c.lineWidth = 5;
        c.strokeStyle = "rgba(255,255,255,0.92)";
        for (let i = 0; i < BULLSEYE_RINGS.length - 1; i++) {
          c.beginPath();
          c.arc(mid, mid, px(BULLSEYE_RINGS[i]), 0, Math.PI * 2);
          c.stroke();
        }
        c.lineWidth = 9;
        c.strokeStyle = "#0e1a2d";
        c.beginPath();
        c.arc(mid, mid, R, 0, Math.PI * 2);
        c.stroke();
        // paint on grass: the blades show through here and there
        let seed = 9173;
        const rnd = (): number => {
          seed = (seed * 16807) % 2147483647;
          return seed / 2147483647;
        };
        for (let i = 0; i < 9000; i++) {
          const a = rnd() * Math.PI * 2;
          const r = Math.sqrt(rnd()) * R;
          c.fillStyle = rnd() < 0.5 ? "rgba(20,60,24,0.10)" : "rgba(255,255,255,0.07)";
          c.fillRect(mid + Math.cos(a) * r, mid + Math.sin(a) * r, 2 + rnd() * 3, 1 + rnd() * 2);
        }
        // what each ring is worth, readable from the tee
        c.textAlign = "center";
        c.textBaseline = "middle";
        const label = (text: string, atM: number, size: number, color: string): void => {
          c.font = `900 ${size}px 'Avenir Next', 'Segoe UI', sans-serif`;
          c.fillStyle = color;
          c.fillText(text, mid, mid + px(atM));
        };
        label(String(BULLSEYE_POINTS[0]), 0, 74, "#1d2a44");
        label(String(BULLSEYE_POINTS[1]), 5, 60, "#ffffff");
        label(String(BULLSEYE_POINTS[2]), 9, 60, "#ffffff");
        label(String(BULLSEYE_POINTS[3]), 13, 60, "#ffffff");
        label(String(BULLSEYE_POINTS[4]), 17, 60, "#1d2a44");
        map = new THREE.CanvasTexture(canvas);
        map.colorSpace = THREE.SRGBColorSpace;
        map.anisotropy = 8;
      }
    }
    // (a grid of rings and spokes rather than a flat plate, so that it can follow the slope)
    const discGeo = new THREE.RingGeometry(0.001, outer, 96, 28);
    discGeo.rotateX(-Math.PI / 2);
    const disc = new THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>(
      discGeo,
      new THREE.MeshStandardMaterial({ color: map ? 0xffffff : 0xe5383b, map, roughness: 0.92, metalness: 0, transparent: true, opacity: 0.97, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }),
    );
    disc.receiveShadow = true;
    this.disc = disc;
    this.rings.add(disc);

    // the flag: a striped pole and a cloth that moves in the wind
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 6.4, 12), new THREE.MeshPhysicalMaterial({ color: 0xf8fafc, roughness: 0.3, clearcoat: 0.6 }));
    pole.position.y = 3.2;
    pole.castShadow = true;
    for (let i = 0; i < 4; i++) {
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.066, 0.5, 12), new THREE.MeshStandardMaterial({ color: 0xe5383b, roughness: 0.5 }));
      band.position.y = 0.6 + i * 1.5;
      this.rings.add(band);
    }
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.5, 14, 6), new THREE.MeshStandardMaterial({ color: 0xffd23f, roughness: 0.7, side: THREE.DoubleSide }));
    flag.position.set(1.2, 5.55, 0);
    flag.castShadow = true;
    this.flag = flag;
    this.rings.add(pole, flag);

    // pennants round the rim
    const pennantMat = [new THREE.MeshStandardMaterial({ color: 0xe5383b, roughness: 0.7, side: THREE.DoubleSide }), new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.7, side: THREE.DoubleSide })];
    const stickMat = new THREE.MeshStandardMaterial({ color: 0xdfe6ee, roughness: 0.4, metalness: 0.4 });
    const tri = new THREE.BufferGeometry();
    tri.setAttribute("position", new THREE.BufferAttribute(new Float32Array([0, 0.35, 0, 0, -0.35, 0, 1.1, 0, 0]), 3));
    tri.computeVertexNormals();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const post = new THREE.Group();
      post.position.set(Math.cos(a) * (outer + 0.6), 0, Math.sin(a) * (outer + 0.6));
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.2, 6), stickMat);
      stick.position.y = 1.1;
      const pennant = new THREE.Mesh(tri, pennantMat[i % 2]);
      pennant.position.y = 1.85;
      pennant.rotation.y = -a + Math.PI / 2;
      post.add(stick, pennant);
      this.pennants.push(post);
      this.rings.add(post);
    }

    // a soft light over the bullseye, so the middle is found at a glance from 200 m
    const glowTex = getSoftGlowTexture();
    if (glowTex) {
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffe27a, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
      glow.position.y = 1.4;
      glow.scale.set(9, 9, 1);
      this.bullGlow = glow;
      this.rings.add(glow);
      // ... and a pillar of light standing on it, which is what is seen of a flat target from the tee
      const beam = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffe9a0, transparent: true, opacity: 0.34, depthWrite: false, blending: THREE.AdditiveBlending }));
      beam.position.y = 11;
      beam.scale.set(5, 30, 1);
      this.rings.add(beam);
    }
    this.buildSign();
    this.rings.visible = false;
    this.scene.add(this.rings);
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
    sign.renderOrder = 20;
    sign.visible = false;
    this.signCanvas = canvas;
    this.sign = sign;
    this.scene.add(sign);
  }

  /** Writes the distance and the height difference on the sign: "157 m", "▼ 23 m lägre". */
  private writeSign(targetM: number): void {
    const sign = this.sign;
    const c = this.signCanvas?.getContext("2d");
    if (!sign || !c) return;
    const boxH = SIGN_H - 44;
    c.clearRect(0, 0, SIGN_W, SIGN_H);
    c.fillStyle = "rgba(14, 26, 45, 0.9)";
    c.strokeStyle = "#ffd23f";
    c.lineWidth = 8;
    c.lineJoin = "round";
    // a plate with a point at the bottom, on the flag
    c.beginPath();
    c.moveTo(34, 6);
    c.arcTo(SIGN_W - 6, 6, SIGN_W - 6, boxH, 28);
    c.arcTo(SIGN_W - 6, boxH, 6, boxH, 28);
    c.lineTo(SIGN_W / 2 + 30, boxH);
    c.lineTo(SIGN_W / 2, SIGN_H - 6);
    c.lineTo(SIGN_W / 2 - 30, boxH);
    c.arcTo(6, boxH, 6, 6, 28);
    c.arcTo(6, 6, SIGN_W - 6, 6, 28);
    c.closePath();
    c.fill();
    c.stroke();
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillStyle = "#ffffff";
    c.font = "900 118px 'Avenir Next', 'Segoe UI', sans-serif";
    c.fillText(`${Math.round(targetM)} m`, SIGN_W / 2, 78);
    const below = Math.round(bullseyeDrop(targetM));
    c.fillStyle = "#ffd23f";
    c.font = "800 56px 'Avenir Next', 'Segoe UI', sans-serif";
    c.fillText(L(`▼ ${below} m lägre`, `▼ ${below} m lower`), SIGN_W / 2, 172);
    const map = sign.material.map;
    if (map) map.needsUpdate = true;
  }

  /** Lays the painted rings and the pennants on the slope they stand on. */
  private drapeTarget(targetM: number, scaleXZ: number, scaleY: number): void {
    const base = groundY(0, -targetM);
    const over = (x: number, z: number): number => (groundY(x * scaleXZ, z * scaleXZ - targetM) - base) / scaleY;
    if (this.disc) {
      const pos = this.disc.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) pos.setY(i, over(pos.getX(i), pos.getZ(i)) + 0.05 / scaleY);
      pos.needsUpdate = true;
      this.disc.geometry.computeVertexNormals();
      this.disc.geometry.computeBoundingSphere();
    }
    for (const post of this.pennants) post.position.y = over(post.position.x, post.position.z);
  }

  /** The target is put where the player who is up has theirs (or put away until their first ball has set it). */
  private showTargetFor(seat: number): void {
    const p = this.players[seat];
    if (p.targetM === null) {
      this.rings.visible = false;
      this.ringsAtM = 0;
      return;
    }
    const k = bullseyeScale(p.targetM);
    this.rings.visible = true;
    const ky = 0.7 + 0.3 * k;
    this.rings.position.set(0, groundY(0, -p.targetM), -p.targetM);
    // the painted rings grow with the distance; the flag and the pennants only a little
    this.rings.scale.set(k, ky, k);
    this.drapeTarget(p.targetM, k, ky);
    this.writeSign(p.targetM);
    this.sign?.position.set(0, this.rings.position.y + 6.9 * ky, -p.targetM);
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
    for (let i = 0; i < 4; i++) this.players[i] = newBullseyePlayer();
    this.ctx.showResults(false);
    this.ctx.showStats(null);
    this.ctx.setChoice(null);
    this.phase = "ready";
    this.resetBall();
    this.announce();
  }

  private resetBall(): void {
    this.state = null;
    this.ball.position.set(0, 0.205, 0);
    this.ballShadow.position.set(0, 0.015, 0);
    this.ballShadow.scale.setScalar(1);
    this.tee.visible = true;
    this.readyRing.visible = true;
    this.trail.clear();
    this.showTargetFor(getParty().active);
  }

  /** What the player who is up is to do, on the hint line. */
  private announce(): void {
    const party = getParty();
    const who = party.count > 1 ? (party.players[party.active]?.name ?? "") + ": " : "";
    const p = this.players[party.active];
    if (p.targetM === null) this.ctx.setHint(who + L("Slå ditt bästa slag! Där bollen stannar hamnar din måltavla.", "Hit your best shot! Your target goes where the ball stops."));
    else this.ctx.setHint(who + L(`Träffa tavlan ${Math.round(p.targetM)} m bort · boll ${p.balls + 1} av ${BULLSEYE_BALLS}`, `Hit the target ${Math.round(p.targetM)} m out · ball ${p.balls + 1} of ${BULLSEYE_BALLS}`));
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
    return groundUnderPointer(event, this.camera, { x: 0, z: 0 }, { ground: ballOn, reach: 260 });
  }

  onShot(event: ShotEvent): void {
    if (this.phase !== "ready") return;
    // (the shared party has already counted this swing: its shooter is whose ball this is)
    this.shooter = getParty().shooter;
    const click = event.landAt ? planToRest({ x: 0, y: 0.12, z: 0 }, event.landAt, { groundAt: ballOn }) : null;
    this.roll = click?.roll ?? null;
    const launch = click?.launch ?? launchFromShot(event);
    this.measured = event.ballSpeedMs !== undefined;
    this.shotSpeedMs = launch.ballSpeedMs;
    this.shotAngleDeg = (launch.launchAngle * 180) / Math.PI;
    this.tee.visible = false;
    this.readyRing.visible = false;
    this.trail.clear();
    this.ctx.audio.hit(clamp(launch.ballSpeedMs / 60, 0.3, 1));
    this.fx.burstTurfDivots(this.tmp.set(0, 0.05, -0.1), 8);
    // the ball as it was struck, over open ground
    this.state = click?.ball ?? createBallState({ x: 0, y: 0.12, z: 0 }, launch.ballSpeedMs, launch.launchAngle, launch.direction, launch.backspinRpm, launch.sidespinRpm);
    this.flightT = 0;
    this.phase = "flight";
  }

  update(dt: number): void {
    const step = Math.min(dt, 0.05);
    this.clock += step;
    this.fx.update(step);
    this.shake.update(step);
    this.countryside?.update(step);
    this.atmosphere?.update(step);
    this.animateTarget();

    if (this.phase === "flight" && this.state) {
      const res = this.stepOverHill(this.state, step);
      this.flightT += step;
      this.moveBall();
      if (res.bounced) {
        this.ctx.audio.bounce(0.5);
        this.fx.burstTurfDivots(this.tmp.set(this.state.pos.x, this.state.pos.y, this.state.pos.z), 10);
      }
      if (res.stopped || this.flightT > FLIGHT_MAX_S) this.resolveBullseye(-this.state.pos.z, this.state.pos.x);
    } else if (this.phase === "show") {
      this.showT -= step;
      if (this.showT <= 0) {
        this.phase = "ready";
        this.resetBall();
        this.announce();
      }
    }
    this.placeCamera(step);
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
      // (a ball that rolls off the deck falls)
      if (state.pos.y - floorY(state.pos.x, state.pos.z) > 0.5) state.airborne = true;
      else if (!this.roll && state.pos.z < -BULLSEYE_DECK_EDGE_M) state.vel.z -= GRAVITY * bullseyeSlope(-state.pos.z) * HILL_ROLL * h;
    }
    return { bounced, stopped: false };
  }

  private moveBall(): void {
    if (!this.state) return;
    const p = this.state.pos;
    const ground = floorY(p.x, p.z);
    this.ball.position.set(p.x, p.y, p.z);
    this.ball.rotation.x -= 0.3;
    this.ballShadow.position.set(p.x, ground + 0.02, p.z);
    this.ballShadow.scale.setScalar(clamp(1 - (p.y - ground) * 0.05, 0.3, 1));
    this.trail.push(p.x, p.y, p.z);
  }

  /** The flag moves in the wind and the light over the bullseye breathes. */
  private animateTarget(): void {
    if (!this.rings.visible) return;
    const flag = this.flag;
    if (flag) {
      const pos = flag.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const along = (pos.getX(i) + 1.2) / 2.4; // 0 at the pole, 1 at the fly
        pos.setZ(i, Math.sin(along * 7 - this.clock * 6) * 0.16 * along + Math.sin(pos.getY(i) * 3 + this.clock * 4) * 0.03 * along);
      }
      pos.needsUpdate = true;
      flag.geometry.computeVertexNormals();
    }
    if (this.bullGlow) this.bullGlow.material.opacity = 0.42 + Math.sin(this.clock * 2.4) * 0.14;
  }

  private stats(distanceM: number): void {
    const total = this.players.reduce((a, p) => a + p.points, 0);
    this.ctx.showStats({
      shotLabel: L("Träff", "Result"),
      measured: this.measured,
      distanceM: Math.round(distanceM),
      ballSpeedMs: this.shotSpeedMs,
      launchAngleDeg: this.shotAngleDeg,
      scoreLabel: L("Poäng", "Points"),
      scoreValue: String(total),
    });
  }

  private resolveBullseye(forwardM: number, sideM: number): void {
    const p = this.players[this.shooter];
    const res = bullseyeBall(p, forwardM, sideM);
    const at = this.tmp.set(sideM, groundY(sideM, -forwardM) + 0.08, -forwardM).clone();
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
    this.stats(Math.hypot(forwardM, sideM));
    this.phase = "show";
    this.showT = SHOW_S;
  }

  // -------------------------------------------------------------------------
  // The camera
  // -------------------------------------------------------------------------

  private placeCamera(dt: number): void {
    const want = this.tmp;
    let fov = FOV_WIDE;
    if (this.phase !== "ready" && this.state) {
      // behind and above the ball, higher the farther out it is
      const { x, y, z } = this.state.pos;
      const out = Math.max(0, -z);
      const ground = floorY(x, z);
      const camZ = z + 8 + out * 0.07;
      // (the hill is higher behind the ball than under it)
      want.set(x * 0.6, Math.max(ground + 2.6 + out * 0.055 + (y - ground) * 0.45, floorY(x * 0.6, camZ) + 1.8), camZ);
      this.camPos.lerp(want, 1 - Math.exp(-4 * dt));
      want.set(x, ground + (y - ground) * 0.6, z - 8);
      this.camLook.lerp(want, 1 - Math.exp(-6 * dt));
    } else {
      const at = this.ringsAtM > 0 ? this.ringsAtM : 90;
      const ground = groundY(0, -at);
      this.overviewT = Math.max(0, this.overviewT - dt);
      if (this.overviewT > 0 && this.ringsAtM > 0) {
        // from above and in front of the target: the rings and what they are worth, read at a glance
        const k = bullseyeScale(at);
        const camZ = -at + 46 * k;
        want.set(0, Math.max(ground + 16 * k, groundY(0, camZ) + 6 * k), camZ);
        this.camPos.lerp(want, 1 - Math.exp(-3.2 * dt));
        want.set(0, ground + 1.5, -at - 6 * k);
        this.camLook.lerp(want, 1 - Math.exp(-4 * dt));
      } else {
        // behind the ball on the hill, looking down on the target; a far one is brought a little closer
        fov = clamp(FOV_WIDE - (at - 60) * 0.085, FOV_FAR, FOV_WIDE);
        // (and for one close by it stands higher, to see down over the edge of the deck)
        want.set(0, 2.9 + 2.6 * clamp((50 - at) / 35, 0, 1), 5.6);
        this.camPos.lerp(want, 1 - Math.exp(-2.6 * dt));
        // (a far target sits a little above the middle of the picture, with the ball in view below it; one close by a little under it)
        want.set(0, ground + 2.8 * clamp((50 - at) / 35, 0, 1) - Math.max(0, at - 50) * 0.05, -at);
        this.camLook.lerp(want, 1 - Math.exp(-3.4 * dt));
      }
    }
    // (on the way over the hill the camera never goes into it)
    this.camPos.y = Math.max(this.camPos.y, floorY(this.camPos.x, this.camPos.z) + 1.4);
    if (Math.abs(this.camera.fov - fov) > 0.01) {
      this.camera.fov += (fov - this.camera.fov) * (1 - Math.exp(-3 * dt));
      this.camera.updateProjectionMatrix();
    }
    if (this.sign) {
      // (put away when the camera follows a ball in to the target: it has said what it had to)
      this.sign.visible = this.rings.visible && (this.phase === "ready" || this.camPos.distanceTo(this.sign.position) > 70);
      const h = SIGN_SCREEN * 2 * Math.tan((this.camera.fov * Math.PI) / 360);
      this.sign.scale.set((h * SIGN_W) / SIGN_H, h, 1);
    }
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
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
    // the trophy board stands out at the side of the picture, on a wide screen and a narrow one
    if (this.trophies) {
      const x = -clamp(this.camera.aspect * 7.4, 11.4, 16);
      this.trophies.group.position.set(x, groundY(x, TROPHIES_Z) + TROPHIES_UP_M, TROPHIES_Z);
    }
    this.camera.updateProjectionMatrix();
  }

  dispose(): void {
    this.atmosphere?.dispose();
    this.atmosphere = null;
    this.aaa.dispose();
    this.fx.dispose();
    this.trail.dispose();
    this.trophies?.dispose();
    disposeObject3D(this.scene);
  }
}
