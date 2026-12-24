// ============================================================================
// Two target games on one practice ground (the rules are in targetGames.ts):
//
//   bullseye    Rings on the ground. A player's first ball sets how far out
//               their target stands; the next five are played at it.
//   tre-i-rad   Nine panels in a frame. Alone: break all nine. Two or more:
//               noughts and crosses.
//
// Turns pass through the shared party (core/party.ts): the game asks it whose
// ball this was. Everything is said on the screen with the shared hint line and
// stats panel, so the game frame, the players' coins and the narrator work as
// in every other game.
// ============================================================================
import * as THREE from "three";
import { L } from "../../i18n/index";
import { createSkyDome } from "../../render/sky";
import type { BallReadyEvent, ShotEvent } from "../../core/events";
import { clamp } from "../../core/events";
import { getParty } from "../../core/party";
import { createBallState, stepBall, type BallState } from "../../physics/golfBall";
import { launchFromShot } from "../../physics/launch";
import { createPastureGroundMaterial } from "../pony/ponyScenery";
import {
  AaaFxSystem, buildCountrysideBackdrop, buildStadiumEnclosure, CameraShake, createAaaSceneHandle,
  type CountrysideHandle, type StadiumHandle,
} from "../shared/aaaVisuals";
import { BallTrail, createGolfBall, createGolfTee, createReadyRing, disposeObject3D } from "../shared/golfBallMesh";
import { buildFindBoard, type FindBoard } from "../shared/findBoard";
import { getMowedTurfTextures, getSoftGlowTexture, getStadiumTurfTextures } from "../shared/proceduralTextures";
import type { GameMode, ModeContext } from "../types";
import { createContactShadow, loadArenaTexture } from "./proArenaAssets";
import { arenaStrikeSpeed, strikeBlend } from "./strikeSpeed";
import {
  BULLSEYE_BALLS, BULLSEYE_POINTS, BULLSEYE_RINGS, bullseyeBall, bullseyeScale, markOfSeat, newBullseyePlayer, playPanel,
  type BullseyePlayer, type Mark, type PanelFrame,
} from "./targetGames";

export type TargetGameVariant = "bullseye" | "tre-i-rad";

type Phase = "ready" | "flight" | "show";

/** The rings as they are painted, the bullseye first: gold, red, blue, navy, white (an archery target's colours). */
const RING_PAINT = ["#ffd23f", "#e5383b", "#2a7de1", "#1d2a44", "#f4f6f8"];
const RING_HEX = [0xffd23f, 0xe5383b, 0x2a7de1, 0x6f86b8, 0xf4f6f8];
const WALL_Z = -14;
const FRAME: PanelFrame = { halfW: 3.75, bottom: 0.35, top: 3.95 };
/** Neon colours of the two marks. */
const X_NEON = 0xff3d81;
const O_NEON = 0x35d6ff;
/** How long the result of a ball is shown before the next player is up (s). */
const SHOW_S = 2.4;
/** A ball that has not stopped by now is taken where it is (s). */
const FLIGHT_MAX_S = 24;

export class TargetGameMode implements GameMode {
  readonly id: TargetGameVariant;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(34, 1, 0.1, 1400);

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
  private clock = 0;
  private flightT = 0;
  private showT = 0;
  private shooter = 0;
  private shotSpeedMs = 0;
  private shotAngleDeg = 0;
  private measured = false;
  private cheer = 0;
  private readonly camPos = new THREE.Vector3(0, 2, 6);
  private readonly camLook = new THREE.Vector3(0, 1, -30);
  private readonly tmp = new THREE.Vector3();

  // bullseye
  private readonly players: BullseyePlayer[] = [0, 1, 2, 3].map(() => newBullseyePlayer());
  private readonly rings = new THREE.Group();
  private ringsAtM = 0;
  /** Seconds left of the look at the target from above, before the camera comes down behind the ball. */
  private overviewT = 0;
  private countryside: CountrysideHandle | null = null;
  private flag: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial> | null = null;
  private bullGlow: THREE.Sprite | null = null;

  // three in a row
  private board: Mark[] = Array<Mark>(9).fill(null);
  private stadium: StadiumHandle | null = null;
  private readonly panes: THREE.Mesh[] = [];
  private readonly paneCentres: THREE.Vector3[] = [];
  private readonly neon: { x: THREE.Group; o: THREE.Group; pop: number }[] = [];
  private winLine: readonly number[] | null = null;
  private crossed = false;
  private wins = [0, 0];
  private marksMade = 0;
  private clearBoardAfterShow = false;

  constructor(ctx: ModeContext, variant: TargetGameVariant) {
    this.ctx = ctx;
    this.id = variant;
    this.camera.fov = variant === "tre-i-rad" ? 30 : 46;
    this.camera.updateProjectionMatrix();
    this.aaa = createAaaSceneHandle(this.scene, variant === "bullseye" ? "countryside-golden" : "stadium-day");
    if (variant === "bullseye") this.buildRange();
    else this.buildStadium();
    this.ball.castShadow = true;
    (this.readyRing.material as THREE.MeshBasicMaterial).opacity = 0.3;
    this.readyRing.position.set(0, 0.016, 0);
    this.scene.add(this.ball, this.ballShadow, this.tee, this.readyRing, this.trail.line, this.fx.group);
    this.trophies = buildFindBoard("trophies", { width: variant === "bullseye" ? 3.2 : 2.5 });
    if (this.trophies) {
      if (variant === "bullseye") this.trophies.group.position.set(-7.4, 0, -13);
      else this.trophies.group.position.set(-6.1, 0, WALL_Z + 0.4);
      this.trophies.group.rotation.y = 0.3;
      this.scene.add(this.trophies.group);
    }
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
      horizonBottomY: -80,
      horizonCenterZ: -110,
    });
    this.scene.add(this.countryside.group);

    // the meadow, and down the middle of it a mown range with its stripes
    const meadow = new THREE.Mesh(new THREE.PlaneGeometry(760, 760), createPastureGroundMaterial(44, 44));
    meadow.rotation.x = -Math.PI / 2;
    meadow.position.set(0, 0, -150);
    meadow.receiveShadow = true;
    this.scene.add(meadow);
    const mown = getMowedTurfTextures();
    if (mown) {
      const map = mown.map.clone();
      map.wrapS = THREE.RepeatWrapping;
      map.wrapT = THREE.RepeatWrapping;
      map.repeat.set(40, 70);
      map.needsUpdate = true;
      const lane = new THREE.Mesh(new THREE.PlaneGeometry(430, 740), new THREE.MeshStandardMaterial({ map, roughness: 0.9, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
      lane.rotation.x = -Math.PI / 2;
      lane.position.set(0, 0.008, -300);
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
    for (let dist = 50; dist <= 200; dist += 50) {
      for (const sx of [-1, 1]) this.scene.add(this.distanceBoard(dist, sx * 27));
    }

    this.buildTarget();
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
    g.position.set(x, 0, -dist);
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
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(outer, 96),
      new THREE.MeshStandardMaterial({ color: map ? 0xffffff : 0xe5383b, map, roughness: 0.92, metalness: 0, transparent: true, opacity: 0.97, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }),
    );
    disc.rotation.x = -Math.PI / 2;
    disc.position.y = 0.02;
    disc.receiveShadow = true;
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
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.2, 6), stickMat);
      stick.position.set(Math.cos(a) * (outer + 0.6), 1.1, Math.sin(a) * (outer + 0.6));
      const pennant = new THREE.Mesh(tri, pennantMat[i % 2]);
      pennant.position.set(stick.position.x, 1.85, stick.position.z);
      pennant.rotation.y = -a + Math.PI / 2;
      this.rings.add(stick, pennant);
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
    this.rings.visible = false;
    this.scene.add(this.rings);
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
    this.rings.position.set(0, 0, -p.targetM);
    // the painted rings grow with the distance; the flag and the pennants only a little
    this.rings.scale.set(k, 0.7 + 0.3 * k, k);
    // a target that has just been put out (or is another player's) is first shown from above
    if (this.ringsAtM !== p.targetM) this.overviewT = 2.6;
    this.ringsAtM = p.targetM;
  }

  // -------------------------------------------------------------------------
  // Three in a row: a frame of glass panes in the stadium
  // -------------------------------------------------------------------------

  private buildStadium(): void {
    this.scene.background = new THREE.Color(0x5289c4);
    this.scene.fog = new THREE.Fog(0xaecce6, 95, 260);
    this.scene.add(createSkyDome(0x1b5eb0, 0xd8d2c5, 0x2d5e2e));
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
    sun.target.position.set(0, 1, WALL_Z);
    this.scene.add(sun, sun.target);
    const rim = new THREE.DirectionalLight(0x9cc8ff, 0.55);
    rim.position.set(-18, 12, -26);
    this.scene.add(rim);

    // the pitch
    const proTurf = loadArenaTexture("/assets/arenas/turf-football-pro.webp", { repeatX: 5, repeatY: 6 });
    const procTurf = getStadiumTurfTextures();
    const pitch = new THREE.Mesh(
      new THREE.PlaneGeometry(110, 110),
      new THREE.MeshStandardMaterial({
        color: proTurf ? 0xf2f7f0 : procTurf ? 0xffffff : 0x2f7d32,
        ...(proTurf ? { map: proTurf } : procTurf ? { map: procTurf.map } : {}),
        ...(procTurf?.bumpMap ? { bumpMap: procTurf.bumpMap, bumpScale: 0.032 } : {}),
        roughness: 0.86,
        metalness: 0.02,
      }),
    );
    pitch.rotation.x = -Math.PI / 2;
    pitch.position.set(0, 0, -22);
    pitch.receiveShadow = true;
    this.scene.add(pitch);
    const lineMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.88 });
    const addLine = (w: number, h: number, x: number, z: number): void => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), lineMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, 0.012, z);
      m.receiveShadow = true;
      this.scene.add(m);
    };
    addLine(44, 0.13, 0, WALL_Z);
    addLine(20, 0.12, 0, WALL_Z + 12.5);
    addLine(0.12, 12.5, -10, WALL_Z + 6.25);
    addLine(0.12, 12.5, 10, WALL_Z + 6.25);
    const spot = new THREE.Mesh(new THREE.CircleGeometry(0.155, 24), lineMat);
    spot.rotation.x = -Math.PI / 2;
    spot.position.set(0, 0.013, 0);
    this.scene.add(spot);

    this.stadium = buildStadiumEnclosure({ variant: "football", halfWidth: 16, backZ: WALL_Z - 7.5, frontZ: 8 });
    this.scene.add(this.stadium.group);

    this.buildFrame();
  }

  private buildFrame(): void {
    const w = (FRAME.halfW * 2) / 3;
    const h = (FRAME.top - FRAME.bottom) / 3;
    const midY = (FRAME.top + FRAME.bottom) / 2;
    // powder-coated aluminium, as the goal posts of the penalty games
    const postMat = new THREE.MeshPhysicalMaterial({ color: 0xf8fafc, roughness: 0.2, metalness: 0.25, clearcoat: 0.72, clearcoatRoughness: 0.14 });
    const stayMat = new THREE.MeshStandardMaterial({ color: 0xdbe4ef, roughness: 0.35, metalness: 0.45 });
    const tube = (len: number, radius: number, mat: THREE.Material): THREE.Mesh => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, 16), mat);
      m.castShadow = true;
      return m;
    };
    for (let i = 0; i <= 3; i++) {
      const edge = i === 0 || i === 3;
      const post = tube(FRAME.top + (edge ? 0 : -FRAME.bottom), edge ? 0.075 : 0.045, postMat);
      post.position.set(-FRAME.halfW + i * w, edge ? FRAME.top / 2 : midY, WALL_Z);
      const bar = tube(FRAME.halfW * 2 + 0.15, edge ? 0.075 : 0.045, postMat);
      bar.rotation.z = Math.PI / 2;
      bar.position.set(0, FRAME.bottom + i * h, WALL_Z);
      this.scene.add(post, bar);
    }
    // stays behind the two outer posts, so the frame stands as a goal does
    for (const sx of [-1, 1]) {
      const stay = tube(FRAME.top + 0.4, 0.036, stayMat);
      stay.position.set(sx * FRAME.halfW, FRAME.top / 2, WALL_Z - 1.3);
      stay.rotation.x = -0.3;
      const foot = tube(2.2, 0.036, stayMat);
      foot.rotation.x = Math.PI / 2;
      foot.position.set(sx * FRAME.halfW, 0.04, WALL_Z - 1.0);
      this.scene.add(stay, foot);
    }

    // nine panes of glass, each with a faint target ring; behind each, the neon mark it becomes
    const glass = new THREE.MeshPhysicalMaterial({ color: 0x073354, roughness: 0.22, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.02, transparent: true, opacity: 0.84, envMapIntensity: 0.35, side: THREE.DoubleSide, depthWrite: false });
    // the sheen of glass: light lying across the pane in slanted bands
    let sheen: THREE.CanvasTexture | null = null;
    if (typeof document !== "undefined") {
      const canvas = document.createElement("canvas");
      canvas.width = 256;
      canvas.height = 256;
      const c = canvas.getContext("2d");
      if (c) {
        const grad = c.createLinearGradient(0, 256, 256, 0);
        grad.addColorStop(0.0, "rgba(255,255,255,0)");
        grad.addColorStop(0.3, "rgba(255,255,255,0.02)");
        grad.addColorStop(0.42, "rgba(255,255,255,0.34)");
        grad.addColorStop(0.5, "rgba(255,255,255,0.05)");
        grad.addColorStop(0.6, "rgba(255,255,255,0.2)");
        grad.addColorStop(0.68, "rgba(255,255,255,0.02)");
        grad.addColorStop(1.0, "rgba(255,255,255,0)");
        c.fillStyle = grad;
        c.fillRect(0, 0, 256, 256);
        // a bright edge all round, as the cut edge of a pane catches the light
        c.strokeStyle = "rgba(210,240,255,0.75)";
        c.lineWidth = 6;
        c.strokeRect(3, 3, 250, 250);
        sheen = new THREE.CanvasTexture(canvas);
        sheen.colorSpace = THREE.SRGBColorSpace;
      }
    }
    const sheenMat = new THREE.MeshBasicMaterial({ map: sheen, transparent: true, opacity: sheen ? 0.48 : 0, depthWrite: false, side: THREE.DoubleSide });
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x83efff, transparent: true, opacity: 0.93, side: THREE.DoubleSide, depthWrite: false });
    // neon: brighter than white, so the bloom of the picture makes it glow
    const xMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(X_NEON).multiplyScalar(2.4), toneMapped: false });
    const oMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(O_NEON).multiplyScalar(2.4), toneMapped: false });
    const plateMat = new THREE.MeshStandardMaterial({ color: 0x0a1222, roughness: 0.35, metalness: 0.4, transparent: true, opacity: 0.72, side: THREE.DoubleSide });
    const glowTex = getSoftGlowTexture();
    const halo = (color: number): THREE.Sprite | null => {
      if (!glowTex) return null;
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending }));
      sp.scale.set(w * 1.25, h * 1.5, 1);
      sp.position.z = 0.05;
      return sp;
    };
    const size = Math.min(w, h) * 0.34;
    const tubeR = 0.085;
    for (let i = 0; i < 9; i++) {
      const col = i % 3;
      const row = Math.floor(i / 3);
      const centre = new THREE.Vector3(-FRAME.halfW + (col + 0.5) * w, FRAME.top - (row + 0.5) * h, WALL_Z);
      this.paneCentres.push(centre);
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.1, h - 0.1), glass);
      pane.position.copy(centre);
      const shine = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.1, h - 0.1), sheenMat);
      shine.position.z = 0.005;
      const ring = new THREE.Mesh(new THREE.RingGeometry(size * 0.74, size * 0.82, 48), ringMat);
      ring.position.z = 0.01;
      const dot = new THREE.Mesh(new THREE.CircleGeometry(size * 0.1, 20), ringMat);
      dot.position.z = 0.01;
      pane.add(shine, ring, dot);
      this.scene.add(pane);
      this.panes.push(pane);

      // a taken pane: a dark plate, the mark in neon on it and its light around it
      const x = new THREE.Group();
      x.add(new THREE.Mesh(new THREE.PlaneGeometry(w - 0.1, h - 0.1), plateMat));
      for (const rot of [Math.PI / 4, -Math.PI / 4]) {
        const arm = new THREE.Mesh(new THREE.CapsuleGeometry(tubeR, size * 2.3, 6, 14), xMat);
        arm.rotation.z = rot;
        arm.position.z = 0.1;
        arm.userData.pop = true;
        x.add(arm);
      }
      const xHalo = halo(X_NEON);
      if (xHalo) x.add(xHalo);
      x.position.copy(centre);
      x.visible = false;
      const o = new THREE.Group();
      o.add(new THREE.Mesh(new THREE.PlaneGeometry(w - 0.1, h - 0.1), plateMat));
      const torus = new THREE.Mesh(new THREE.TorusGeometry(size * 0.86, tubeR, 14, 56), oMat);
      torus.position.z = 0.1;
      torus.userData.pop = true;
      o.add(torus);
      const oHalo = halo(O_NEON);
      if (oHalo) o.add(oHalo);
      o.position.copy(centre);
      o.visible = false;
      this.scene.add(x, o);
      this.neon.push({ x, o, pop: 1 });
    }
  }

  private paintBoard(winLine: readonly number[] | null = null): void {
    this.winLine = winLine;
    for (let i = 0; i < 9; i++) {
      const m = this.board[i];
      this.panes[i].visible = m === null;
      this.neon[i].x.visible = m === "X";
      this.neon[i].o.visible = m === "O";
    }
  }

  // -------------------------------------------------------------------------
  // Playing
  // -------------------------------------------------------------------------

  start(): void {
    this.restart();
  }

  restart(): void {
    for (let i = 0; i < 4; i++) this.players[i] = newBullseyePlayer();
    this.board = Array<Mark>(9).fill(null);
    this.wins = [0, 0];
    this.marksMade = 0;
    this.clearBoardAfterShow = false;
    if (this.id === "tre-i-rad") this.paintBoard();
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
    this.crossed = false;
    if (this.id === "bullseye") this.showTargetFor(getParty().active);
  }

  /** What the player who is up is to do, on the hint line. */
  private announce(): void {
    const party = getParty();
    const who = party.count > 1 ? (party.players[party.active]?.name ?? "") + ": " : "";
    if (this.id === "bullseye") {
      const p = this.players[party.active];
      if (p.targetM === null) this.ctx.setHint(who + L("Slå ditt bästa slag! Där bollen stannar hamnar din måltavla.", "Hit your best shot! Your target goes where the ball stops."));
      else this.ctx.setHint(who + L(`Träffa tavlan ${Math.round(p.targetM)} m bort · boll ${p.balls + 1} av ${BULLSEYE_BALLS}`, `Hit the target ${Math.round(p.targetM)} m out · ball ${p.balls + 1} of ${BULLSEYE_BALLS}`));
    } else if (party.count > 1) {
      const mark = markOfSeat(party.active, party.count);
      this.ctx.setHint(who + L(`Du är ${mark}. Slå bollen genom en hel ruta!`, `You are ${mark}. Hit the ball through a whole pane!`));
    } else {
      this.ctx.setHint(L(`Krossa alla nio rutor! ${9 - this.board.filter((m) => m).length} kvar.`, `Break all nine panes! ${9 - this.board.filter((m) => m).length} left.`));
    }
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

  onShot(event: ShotEvent): void {
    if (this.phase !== "ready") return;
    // (the shared party has already counted this swing: its shooter is whose ball this is)
    this.shooter = getParty().shooter;
    const launch = launchFromShot(event);
    this.measured = event.ballSpeedMs !== undefined;
    this.shotSpeedMs = launch.ballSpeedMs;
    this.shotAngleDeg = (launch.launchAngle * 180) / Math.PI;
    this.tee.visible = false;
    this.readyRing.visible = false;
    this.trail.clear();
    this.ctx.audio.hit(clamp(launch.ballSpeedMs / 60, 0.3, 1));
    this.fx.burstTurfDivots(this.tmp.set(0, 0.05, -0.1), 8);
    if (this.id === "bullseye") {
      // the ball as it was struck, over open ground
      this.state = createBallState({ x: 0, y: 0.12, z: 0 }, launch.ballSpeedMs, launch.launchAngle, launch.direction, launch.backspinRpm, launch.sidespinRpm);
    } else {
      // an arena strike, as in the penalty games: a soft touch keeps its pace, a full swing arrives as a shot
      const full = strikeBlend(launch.ballSpeedMs, 16, 26);
      const speed = arenaStrikeSpeed(launch.ballSpeedMs, 0.58, 0.9, 16, 26, 3.8, 42);
      const loft = clamp(launch.launchAngle * (0.95 - 0.2 * full), 0.005, 0.5);
      const dir = clamp(launch.direction * 0.42, -0.56, 0.56);
      this.state = createBallState({ x: 0, y: 0.2, z: 0 }, speed, loft, dir, launch.backspinRpm, launch.sidespinRpm);
    }
    this.flightT = 0;
    this.phase = "flight";
  }

  update(dt: number): void {
    const step = Math.min(dt, 0.05);
    this.clock += step;
    this.fx.update(step);
    this.shake.update(step);
    this.cheer = Math.max(0, this.cheer - step * 0.5);
    this.stadium?.update(step, this.cheer);
    this.countryside?.update(step);
    this.animateTarget();
    this.animateNeon(step);

    if (this.phase === "flight" && this.state) {
      const before = this.state.pos.z;
      const beforeX = this.state.pos.x;
      const beforeY = this.state.pos.y;
      const res = stepBall(this.state, step, 0.085);
      this.flightT += step;
      this.moveBall();
      if (res.bounced) {
        this.ctx.audio.bounce(0.5);
        this.fx.burstTurfDivots(this.tmp.set(this.state.pos.x, 0.05, this.state.pos.z), 10);
      }
      if (this.id === "tre-i-rad" && !this.crossed && before > WALL_Z && this.state.pos.z <= WALL_Z) {
        // where the ball crosses the frame
        this.crossed = true;
        const t = (before - WALL_Z) / Math.max(1e-6, before - this.state.pos.z);
        this.resolvePanel(beforeX + (this.state.pos.x - beforeX) * t, beforeY + (this.state.pos.y - beforeY) * t);
      } else if (res.stopped || this.flightT > FLIGHT_MAX_S) {
        if (this.id === "bullseye") this.resolveBullseye(-this.state.pos.z, this.state.pos.x);
        else this.resolvePanel(99, 99); // never reached the frame
      }
    } else if (this.phase === "show") {
      // the ball that went through the frame flies on behind it
      if (this.state && this.id === "tre-i-rad" && this.flightT < FLIGHT_MAX_S) {
        stepBall(this.state, step, 0.085);
        this.flightT += step;
        this.moveBall();
      }
      this.showT -= step;
      if (this.showT <= 0) {
        if (this.clearBoardAfterShow) {
          this.board = Array<Mark>(9).fill(null);
          this.clearBoardAfterShow = false;
          this.paintBoard();
        }
        this.phase = "ready";
        this.resetBall();
        this.announce();
      }
    }
    this.placeCamera(step);
  }

  private moveBall(): void {
    if (!this.state) return;
    const p = this.state.pos;
    this.ball.position.set(p.x, p.y, p.z);
    this.ball.rotation.x -= 0.3;
    this.ballShadow.position.set(p.x, 0.015, p.z);
    this.ballShadow.scale.setScalar(clamp(1 - p.y * 0.05, 0.3, 1));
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

  /** A mark that has just been lit pops in; the three of a finished line pulse. */
  private animateNeon(dt: number): void {
    for (let i = 0; i < this.neon.length; i++) {
      const n = this.neon[i];
      n.pop = Math.min(1, n.pop + dt * 4.5);
      // overshoot, then settle
      const s = n.pop < 1 ? 1 + Math.sin(n.pop * Math.PI) * 0.35 - (1 - n.pop) * 0.6 : 1;
      const pulse = this.winLine?.includes(i) ? 1 + Math.sin(this.clock * 9) * 0.1 : 1;
      const k = Math.max(0.05, s) * pulse;
      // (the plate stays the pane's size: only what stands on it swells)
      for (const g of [n.x, n.o]) for (const child of g.children) if (child.userData.pop === true) child.scale.setScalar(k);
    }
  }

  private stats(distanceM: number): void {
    const total = this.id === "bullseye" ? this.players.reduce((a, p) => a + p.points, 0) : this.marksMade + 3 * (this.wins[0] + this.wins[1]);
    this.ctx.showStats({
      shotLabel: this.id === "bullseye" ? L("Träff", "Result") : L("Ruta", "Pane"),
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
    const at = this.tmp.set(sideM, 0.08, -forwardM).clone();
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
        this.fx.burstConfetti(at.clone().setY(1.5), 60);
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

  private resolvePanel(x: number, y: number): void {
    const party = getParty();
    const mark = markOfSeat(this.shooter, party.count);
    const res = playPanel(this.board, x, y, FRAME, mark);
    if (res.kind === "mark") {
      this.marksMade += 1;
      this.paintBoard(res.win?.line ?? null);
      this.neon[res.panel].pop = 0;
      // the pane goes: shards, sparks in the mark's colour, a ring of light, and the camera feels it
      const centre = this.paneCentres[res.panel];
      const color = mark === "X" ? X_NEON : O_NEON;
      this.fx.burstIceSpray(centre, 0, -1, 30);
      this.fx.burstSparks(centre, color, 24);
      this.fx.spawnShockwave(centre, color, 1.9, true);
      this.shake.kick(0.32);
      if (res.win) {
        this.wins[res.win.mark === "X" ? 0 : 1] += 1;
        this.ctx.audio.treasureOpen();
        this.cheer = 1;
        this.shake.kick(0.45);
        for (const i of res.win.line) this.fx.burstConfetti(this.paneCentres[i], 28);
        this.ctx.setHint(party.count > 1 ? L(`TRE I RAD! ${res.win.mark} vinner!`, `THREE IN A ROW! ${res.win.mark} wins!`) : L("TRE I RAD!", "THREE IN A ROW!"));
        // noughts and crosses ends on a line; alone the frame is played until all nine panes are broken
        this.clearBoardAfterShow = party.count > 1 || res.full;
      } else if (res.full) {
        this.ctx.audio.cheer();
        this.cheer = 1;
        this.ctx.setHint(party.count > 1 ? L("Oavgjort! Ny omgång.", "A draw! A new round.") : L("Alla nio rutor krossade!", "All nine panes broken!"));
        this.clearBoardAfterShow = true;
      } else {
        this.ctx.audio.cheer();
        this.cheer = Math.max(this.cheer, 0.6);
        this.ctx.setHint(L("KRASCH! Rutan är din.", "SMASH! The pane is yours."));
      }
    } else {
      this.ctx.audio.retry();
      this.ctx.setHint(res.kind === "taken" ? L("Den rutan är redan tagen.", "That pane is already taken.") : L("Utanför ramen. Försök igen!", "Outside the frame. Try again!"));
    }
    this.stats(Math.abs(WALL_Z));
    this.phase = "show";
    this.showT = SHOW_S + (res.kind === "mark" && (res.win || res.full) ? 1.4 : 0);
  }

  // -------------------------------------------------------------------------
  // The camera
  // -------------------------------------------------------------------------

  private placeCamera(dt: number): void {
    const want = this.tmp;
    if (this.id === "tre-i-rad") {
      // as at a penalty: low behind the ball, the frame filling the screen
      this.camPos.set(0, 1.25, 5.6);
      this.camLook.set(0, 1.75, WALL_Z);
    } else if (this.phase !== "ready" && this.state) {
      // behind and above the ball, higher the farther out it is
      const out = -this.state.pos.z;
      want.set(this.state.pos.x * 0.6, 2.6 + out * 0.055 + this.state.pos.y * 0.45, this.state.pos.z + 8 + out * 0.07);
      this.camPos.lerp(want, 1 - Math.exp(-4 * dt));
      want.set(this.state.pos.x, this.state.pos.y * 0.6, this.state.pos.z - 8);
      this.camLook.lerp(want, 1 - Math.exp(-6 * dt));
    } else {
      const at = this.ringsAtM > 0 ? this.ringsAtM : 70;
      this.overviewT = Math.max(0, this.overviewT - dt);
      if (this.overviewT > 0 && this.ringsAtM > 0) {
        // from above and in front of the target: the rings and what they are worth, read at a glance
        const k = bullseyeScale(at);
        want.set(0, 12.5 * k, -at + 46 * k);
        this.camPos.lerp(want, 1 - Math.exp(-3.2 * dt));
        want.set(0, 1.5, -at - 14 * k);
        this.camLook.lerp(want, 1 - Math.exp(-4 * dt));
      } else {
        // behind the ball on the tee, the target down the range
        want.set(0, 2.3, 4.4);
        this.camPos.lerp(want, 1 - Math.exp(-2.6 * dt));
        want.set(0, 0.9, -at);
        this.camLook.lerp(want, 1 - Math.exp(-3.4 * dt));
      }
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
    this.camera.updateProjectionMatrix();
  }

  dispose(): void {
    this.aaa.dispose();
    this.fx.dispose();
    this.trail.dispose();
    this.trophies?.dispose();
    disposeObject3D(this.scene);
  }
}
