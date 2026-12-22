import * as THREE from "three";
import { L } from "../../i18n/index";
import type { GameAudio } from "../../core/audio";
import type { BallReadyEvent, ShotEvent, ShotImpactEvent } from "../../core/events";
import { clamp } from "../../core/events";
import { GsproFollowTracker } from "../../core/gsproFollow";
import { isKidsMode } from "../../core/playerProfile";
import { launchFromShot } from "../../physics/launch";
import { CameraShake, createAaaSceneHandle, type AaaSceneHandle } from "../shared/aaaVisuals";
import { createGolfBall } from "../shared/golfBallMesh";
import type { GameMode, ModeContext } from "../types";
import { FantasyFxSystem } from "./fantasyFx";
import { FantasyHud, type FantasyHoleMeta, type FantasyWorldTheme } from "./fantasyHud";
import {
  advanceFantasyHole,
  advanceToNextPlayer,
  createFantasySession,
  recordFantasyShot,
  selectFantasyHole,
  setFantasyPlayerCount,
  type FantasySession,
} from "./fantasyMultiplayer";
import {
  applyBoostPad,
  applyBumperBounce,
  computeFantasyLaunch,
  createFantasyBall,
  stepFantasyBall,
  type FantasyBallState,
} from "./fantasyPhysics";
import {
  getFrostingGrassTextures,
  getPeppermintStripeTextures,
  getPinataFringeTextures,
  getWaffleConeTextures,
} from "./fantasyTextures";

type CandyHoleConfig = FantasyHoleMeta & {
  pinatas: [number, number, number, number][]; // x, y, z, scale
  ramps: [number, number, number, number][]; // x, z, w, len
  gummies: [number, number, number][]; // x, z, color
  lollipops: [number, number, number][]; // x, z, color
  hasChocolateRiver?: boolean;
};

export const CANDY_LAND_HOLES: CandyHoleConfig[] = [
  {
    nameSv: "Piñata-torget",
    nameEn: "Piñata Plaza",
    tipSv: "Träffa jätte-piñatan så exploderar den i konfetti och godisregn!",
    tipEn: "Smash the giant swaying piñata for a confetti & candy shower explosion!",
    distanceM: 34,
    pinatas: [[0, 4.6, -28, 1.3], [-7, 4.2, -34, 1.0], [7, 4.2, -34, 1.0]],
    ramps: [],
    gummies: [[-9, -18, 0xf43f5e], [9, -18, 0x34d399]],
    lollipops: [[-5, -24, 0xec4899], [5, -24, 0x38bdf8]],
  },
  {
    nameSv: "Polkagris-hoppet",
    nameEn: "Peppermint Jump",
    tipSv: "Rulla upp på polkagrisrampen för att flyga rakt in i piñatorna!",
    tipEn: "Roll up the peppermint ramp to launch straight into the hanging piñatas!",
    distanceM: 42,
    pinatas: [[0, 6.2, -36, 1.35], [-6, 5.2, -42, 1.0], [6, 5.2, -42, 1.0]],
    ramps: [[0, -18, 6.2, 12]],
    gummies: [[-9, -28, 0xfacc15], [9, -28, 0xa855f7]],
    lollipops: [[-4, -30, 0xf472b6], [4, -30, 0x34d399]],
  },
  {
    nameSv: "Gummibjörns-allén",
    nameEn: "Gummy Bumper Alley",
    tipSv: "Gummibjörnarna studsar tillbaka sneda slag rakt mot godismålen!",
    tipEn: "The bouncy gummy-bear bumpers deflect errant shots right into the candy targets!",
    distanceM: 46,
    pinatas: [[0, 4.8, -42, 1.35]],
    ramps: [[0, -24, 5.4, 10]],
    gummies: [[-6.5, -16, 0xf43f5e], [6.5, -16, 0x22c55e], [-6.5, -30, 0x38bdf8], [6.5, -30, 0xfacc15]],
    lollipops: [[-3, -22, 0xf472b6], [3, -34, 0xc084fc]],
  },
  {
    nameSv: "Chokladfloden",
    nameEn: "Chocolate River",
    tipSv: "Hoppa över chokladfloden med polkagrisrampen mot cupcake-målen!",
    tipEn: "Leap across the chocolate river off the peppermint ramp into the piñatas!",
    distanceM: 50,
    hasChocolateRiver: true,
    pinatas: [[0, 6.0, -46, 1.4], [-7, 5.0, -50, 1.1], [7, 5.0, -50, 1.1]],
    ramps: [[0, -18, 6.8, 12]],
    gummies: [[-9, -36, 0x34d399], [9, -36, 0xf472b6]],
    lollipops: [[-5, -42, 0xfacc15], [5, -42, 0x38bdf8]],
  },
  {
    nameSv: "Glassbergen",
    nameEn: "Ice-Cream Peaks",
    tipSv: "Skjut mellan våffel-glassbergen och spräng tvilling-piñatorna!",
    tipEn: "Aim between the waffle-cone ice-cream peaks to pop the twin piñatas!",
    distanceM: 54,
    pinatas: [[-5, 5.5, -44, 1.25], [5, 5.5, -44, 1.25], [0, 6.5, -54, 1.45]],
    ramps: [[0, -22, 5.8, 12]],
    gummies: [[-8.5, -24, 0xa855f7], [8.5, -24, 0xfb923c]],
    lollipops: [[0, -34, 0xec4899]],
  },
  {
    nameSv: "Klubbskogen",
    nameEn: "Lollipop Forest",
    tipSv: "Snurra alla jätteklubbor i skogen för massor av strösselpoäng!",
    tipEn: "Spin all the giant lollipops in the forest for heaps of sprinkle points!",
    distanceM: 56,
    pinatas: [[0, 5.2, -52, 1.4]],
    ramps: [[0, -20, 5.6, 11]],
    gummies: [[-9, -32, 0xf43f5e], [9, -32, 0x22c55e]],
    lollipops: [[-6, -24, 0xf472b6], [6, -26, 0x38bdf8], [-4, -38, 0xfacc15], [4, -40, 0xc084fc]],
  },
  {
    nameSv: "Cupcake-slottet",
    nameEn: "Cupcake Castle",
    tipSv: "Storma Cupcake-slottet med gummibjörnsstuds och dubbla piñator!",
    tipEn: "Storm Cupcake Castle with gummy-bear bounces and double piñatas!",
    distanceM: 60,
    pinatas: [[-6, 5.5, -46, 1.25], [6, 5.5, -46, 1.25], [0, 6.2, -58, 1.5]],
    ramps: [[0, -24, 6.0, 12]],
    gummies: [[-8, -18, 0x38bdf8], [8, -18, 0xfacc15], [-8, -38, 0xf43f5e], [8, -38, 0x34d399]],
    lollipops: [[0, -38, 0xec4899]],
  },
  {
    nameSv: "Strösselvulkanen",
    nameEn: "Sprinkle Volcano",
    tipSv: "Skjut över chokladfloden mot strösselvulkanens jätte-piñata!",
    tipEn: "Launch over the chocolate river toward the Sprinkle Volcano's giant piñata!",
    distanceM: 64,
    hasChocolateRiver: true,
    pinatas: [[0, 7.0, -56, 1.55], [-8, 5.4, -48, 1.15], [8, 5.4, -48, 1.15]],
    ramps: [[0, -19, 6.5, 13]],
    gummies: [[-9, -36, 0xa855f7], [9, -36, 0xfb923c]],
    lollipops: [[-4, -44, 0xf472b6], [4, -44, 0x22c55e]],
  },
  {
    nameSv: "Mega Kalas-Piñatan",
    nameEn: "Mega Birthday Piñata",
    tipSv: "Kalasfinal! Poppa Mega-Piñatan för det största godisregnet i Swingworld!",
    tipEn: "Party finale! Pop the Mega Birthday Piñata for the biggest candy shower ever!",
    distanceM: 70,
    pinatas: [[-7, 5.2, -40, 1.2], [7, 5.2, -40, 1.2], [0, 6.8, -62, 1.9]],
    ramps: [[0, -18, 6.4, 12], [0, -44, 6.0, 11]],
    gummies: [[-8.5, -24, 0xf43f5e], [8.5, -24, 0x34d399], [-8.5, -48, 0x38bdf8], [8.5, -48, 0xfacc15]],
    lollipops: [[-5, -32, 0xec4899], [5, -32, 0xc084fc]],
  },
];

const THEME: FantasyWorldTheme = {
  worldClass: "fantasy-candy",
  badgeEmoji: "🍬",
  titleSv: "Godislandet",
  titleEn: "Candy Land",
  accent: "#f472b6",
  accentSoft: "rgba(244, 114, 182, 0.36)",
  bgTint: "#3a1530",
};

type LivePinata = {
  base: THREE.Vector3;
  scale: number;
  mesh: THREE.Group;
  popped: boolean;
  phase: number;
};

type LiveRamp = { x: number; z: number; w: number; len: number; cooldown: number };
type LiveGummy = { pos: THREE.Vector3; mesh: THREE.Group; cooldown: number; squish: number };
type LiveLollipop = { pos: THREE.Vector3; mesh: THREE.Group; hit: boolean; spinBoost: number };

export class CandyLandMode implements GameMode {
  readonly id = "candy-land" as const;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.2, 460);

  private readonly audio: GameAudio;
  private readonly ctx: ModeContext;
  private readonly aaa: AaaSceneHandle;
  private readonly fx: FantasyFxSystem;
  private readonly shake = new CameraShake();
  private readonly follow = new GsproFollowTracker({
    holdSeconds: 0.72,
    rampSeconds: 0.85,
    minDistance: 9,
    fullFollowDistance: 28,
  });

  private readonly stageGroup = new THREE.Group();
  private readonly ballMesh = createGolfBall(0.25);
  private readonly trailPoints: THREE.Vector3[] = [];
  private readonly trailLine: THREE.Line;
  private readonly trailMat = new THREE.LineBasicMaterial({ color: 0xf472b6, transparent: true, opacity: 0.92 });

  private session: FantasySession;
  private readonly hud: FantasyHud;

  private ball: FantasyBallState | null = null;
  private pinatas: LivePinata[] = [];
  private ramps: LiveRamp[] = [];
  private gummies: LiveGummy[] = [];
  private lollipops: LiveLollipop[] = [];
  private shotPoints = 0;
  private shotHits = 0;
  private shotSettleTimer = 0;
  private time = 0;

  constructor(audio: GameAudio, ctx: ModeContext) {
    this.audio = audio;
    this.ctx = ctx;

    this.scene.background = new THREE.Color(0xffc8e8);
    this.scene.fog = new THREE.FogExp2(0xffd6ec, 0.0044);

    this.aaa = createAaaSceneHandle(this.scene, "blocks-fantasy");
    this.fx = new FantasyFxSystem(this.scene);

    const hemi = new THREE.HemisphereLight(0xfff5f8, 0xf472b6, 1.05);
    this.scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xfff7ed, 2.3);
    sun.position.set(28, 48, 22);
    sun.castShadow = true;
    this.scene.add(sun);

    this.buildCandyKingdomBackdrop();
    this.scene.add(this.stageGroup);

    this.ballMesh.position.set(0, 0.25, 0);
    this.scene.add(this.ballMesh);

    const trailGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0.25, 0)]);
    this.trailLine = new THREE.Line(trailGeo, this.trailMat);
    this.scene.add(this.trailLine);

    this.session = createFantasySession(1, CANDY_LAND_HOLES.length);
    this.hud = new FantasyHud(THEME, CANDY_LAND_HOLES, {
      onSelectHole: (idx) => this.loadHole(idx),
      onNextHole: () => this.nextHole(),
      onSetPlayerCount: (count) => {
        this.session = setFantasyPlayerCount(this.session, count);
        this.loadHole(0);
        this.hud.showTurnBanner(this.session);
      },
      onNextPlayer: () => {
        advanceToNextPlayer(this.session);
        this.hud.sync(this.session);
        this.hud.showTurnBanner(this.session);
      },
      onRestart: () => this.restart(),
      onExitMenu: () => this.ctx.enterWorld(),
    });

    this.camera.position.set(0, 5.0, 9.4);
    this.camera.lookAt(0, 2.5, -28);
  }

  private buildCandyKingdomBackdrop(): void {
    // Pastel frosting fairway with rainbow sprinkles!
    const frostTex = getFrostingGrassTextures(16, 24);
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(250, 270),
      new THREE.MeshStandardMaterial({
        color: frostTex ? 0xffffff : 0xfbcfe8,
        map: frostTex?.map ?? null,
        bumpMap: frostTex?.bumpMap ?? null,
        bumpScale: 0.14,
        roughness: 0.65,
      }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, 0, -58);
    ground.receiveShadow = true;
    this.scene.add(ground);

    // Peppermint tee mat
    const mintTex = getPeppermintStripeTextures(2, 2);
    const tee = new THREE.Mesh(
      new THREE.CylinderGeometry(2.6, 2.8, 0.16, 24),
      new THREE.MeshStandardMaterial({
        color: mintTex ? 0xffffff : 0xff4d6d,
        map: mintTex?.map ?? null,
        roughness: 0.35,
      }),
    );
    tee.position.set(0, 0.06, 0);
    this.scene.add(tee);

    // Giant waffle-cone Ice-Cream Mountains framing the kingdom!
    const waffleTex = getWaffleConeTextures(3, 3);
    const waffleMat = new THREE.MeshStandardMaterial({
      color: waffleTex ? 0xffffff : 0xd99b43,
      map: waffleTex?.map ?? null,
      bumpMap: waffleTex?.bumpMap ?? null,
      bumpScale: 0.24,
      roughness: 0.72,
    });
    const scoopColors = [0xf9a8d4, 0x86efac, 0xfef08a, 0x93c5fd, 0xd8b4fe];

    for (let i = 0; i < 12; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const x = side * (22 + (i % 3) * 10);
      const z = -18 - i * 9;
      const mtn = new THREE.Group();
      const cone = new THREE.Mesh(new THREE.ConeGeometry(8.5, 19, 16), waffleMat);
      cone.position.y = 9.5;
      const scoop = new THREE.Mesh(
        new THREE.SphereGeometry(6.8, 16, 14),
        new THREE.MeshStandardMaterial({ color: scoopColors[i % scoopColors.length], roughness: 0.45 }),
      );
      scoop.position.y = 18.2;
      const cherry = new THREE.Mesh(
        new THREE.SphereGeometry(1.4, 12, 10),
        new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.15, metalness: 0.1 }),
      );
      cherry.position.y = 24.8;
      mtn.add(cone, scoop, cherry);
      mtn.position.set(x, 0, z);
      this.scene.add(mtn);
    }

    // Giant candy-cane arches in the distance
    const archMat = new THREE.MeshStandardMaterial({
      color: mintTex ? 0xffffff : 0xef4444,
      map: mintTex?.map ?? null,
      roughness: 0.3,
    });
    const arch = new THREE.Mesh(new THREE.TorusGeometry(28, 1.8, 12, 40, Math.PI), archMat);
    arch.position.set(0, 0, -92);
    this.scene.add(arch);
  }

  private buildPinata(scale: number): THREE.Group {
    const g = new THREE.Group();
    const pTex = getPinataFringeTextures();
    const mat = new THREE.MeshStandardMaterial({
      color: pTex ? 0xffffff : 0xff4d6d,
      map: pTex?.map ?? null,
      bumpMap: pTex?.bumpMap ?? null,
      bumpScale: 0.2,
      roughness: 0.45,
      emissive: 0xf472b6,
      emissiveIntensity: 0.18,
    });
    // Festive star/donkey piñata body with colorful cones!
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(2.1 * scale, 1), mat);
    g.add(core);
    const dirs = [
      [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
    ];
    for (const [dx, dy, dz] of dirs) {
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.75 * scale, 2.2 * scale, 8), mat);
      spike.position.set(dx * 2.2 * scale, dy * 2.2 * scale, dz * 2.2 * scale);
      spike.lookAt(dx * 5, dy * 5, dz * 5);
      spike.rotateX(Math.PI / 2);
      g.add(spike);
    }
    // Hanging ribbon up to the sky
    const string = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.08, 16, 6),
      new THREE.MeshBasicMaterial({ color: 0xfef08a }),
    );
    string.position.y = 8 + 2 * scale;
    g.add(string);
    return g;
  }

  private buildGummyBear(color: number): THREE.Group {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.25,
      roughness: 0.18,
      transparent: true,
      opacity: 0.88,
    });
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(1.4, 1.8, 10, 16), mat);
    body.position.y = 2.1;
    const head = new THREE.Mesh(new THREE.SphereGeometry(1.25, 14, 12), mat);
    head.position.y = 4.1;
    const earL = new THREE.Mesh(new THREE.SphereGeometry(0.45, 10, 8), mat);
    earL.position.set(-0.9, 5.1, 0);
    const earR = new THREE.Mesh(new THREE.SphereGeometry(0.45, 10, 8), mat);
    earR.position.set(0.9, 5.1, 0);
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });
    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), eyeMat);
    eyeL.position.set(-0.42, 4.3, 1.15);
    const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), eyeMat);
    eyeR.position.set(0.42, 4.3, 1.15);
    const snout = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 }));
    snout.position.set(0, 3.9, 1.18);
    g.add(body, head, earL, earR, eyeL, eyeR, snout);
    return g;
  }

  private buildLollipop(color: number): THREE.Group {
    const g = new THREE.Group();
    const stick = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.18, 4.4, 8),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35 }),
    );
    stick.position.y = 2.2;
    const candy = new THREE.Mesh(
      new THREE.CylinderGeometry(1.9, 1.9, 0.55, 24),
      new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.28, roughness: 0.2 }),
    );
    candy.rotation.x = Math.PI / 2;
    candy.position.y = 5.4;
    const swirl = new THREE.Mesh(
      new THREE.TorusGeometry(1.1, 0.22, 8, 20),
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
    );
    swirl.position.set(0, 5.4, 0.3);
    g.add(stick, candy, swirl);
    return g;
  }

  private loadHole(index: number): void {
    const holeIdx = selectFantasyHole(this.session, index);
    const cfg = CANDY_LAND_HOLES[holeIdx];

    while (this.stageGroup.children.length > 0) {
      this.stageGroup.remove(this.stageGroup.children[0]);
    }
    this.pinatas = [];
    this.ramps = [];
    this.gummies = [];
    this.lollipops = [];

    if (cfg.hasChocolateRiver) {
      const choco = new THREE.Mesh(
        new THREE.PlaneGeometry(90, 10),
        new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.18, metalness: 0.15 }),
      );
      choco.rotation.x = -Math.PI / 2;
      choco.position.set(0, 0.06, -30);
      this.stageGroup.add(choco);
    }

    const mintTex = getPeppermintStripeTextures(1, 3);
    for (const [rx, rz, rw, rl] of cfg.ramps) {
      const ramp = new THREE.Mesh(
        new THREE.BoxGeometry(rw, 0.35, rl),
        new THREE.MeshStandardMaterial({
          color: mintTex ? 0xffffff : 0xef4444,
          map: mintTex?.map ?? null,
          emissive: 0xff4d6d,
          emissiveIntensity: 0.16,
          roughness: 0.28,
        }),
      );
      ramp.position.set(rx, 0.45, rz);
      ramp.rotation.x = 0.14;
      this.stageGroup.add(ramp);
      this.ramps.push({ x: rx, z: rz, w: rw, len: rl, cooldown: 0 });
    }

    cfg.pinatas.forEach(([px, py, pz, ps], i) => {
      const mesh = this.buildPinata(ps);
      mesh.position.set(px, py, pz);
      this.stageGroup.add(mesh);
      this.pinatas.push({ base: new THREE.Vector3(px, py, pz), scale: ps, mesh, popped: false, phase: i * 1.7 });
    });

    for (const [gx, gz, gc] of cfg.gummies) {
      const mesh = this.buildGummyBear(gc);
      mesh.position.set(gx, 0, gz);
      this.stageGroup.add(mesh);
      this.gummies.push({ pos: new THREE.Vector3(gx, 0, gz), mesh, cooldown: 0, squish: 0 });
    }

    for (const [lx, lz, lc] of cfg.lollipops) {
      const mesh = this.buildLollipop(lc);
      mesh.position.set(lx, 0, lz);
      this.stageGroup.add(mesh);
      this.lollipops.push({ pos: new THREE.Vector3(lx, 0, lz), mesh, hit: false, spinBoost: 0 });
    }

    this.resetBallToTee();
    this.hud.sync(this.session);
  }

  private resetBallToTee(): void {
    this.ball = null;
    this.ballMesh.position.set(0, 0.25, 0);
    this.trailPoints.length = 0;
    this.trailLine.geometry.setFromPoints([new THREE.Vector3(0, 0.25, 0)]);
    this.follow.reset();
    this.shotPoints = 0;
    this.shotHits = 0;
    this.shotSettleTimer = 0;
  }

  private nextHole(): void {
    const res = advanceFantasyHole(this.session);
    if (res.finished) {
      this.audio.podiumFanfare();
      this.fx.candyShower(new THREE.Vector3(0, 5, -18), 65);
      this.fx.confettiBurst(new THREE.Vector3(0, 5, -18), 65, 1.5);
      this.hud.sync(this.session);
    } else {
      this.loadHole(res.hole);
      this.hud.showTurnBanner(this.session);
    }
  }

  start(): void {
    this.loadHole(0);
    this.audio.candyRain();
  }

  restart(): void {
    this.session = createFantasySession(this.session.players.length, CANDY_LAND_HOLES.length);
    this.loadHole(0);
  }

  onBallReady(_event: BallReadyEvent): void {
    if (!this.ball) this.resetBallToTee();
  }

  onImpact(_event: ShotImpactEvent): void {
    this.audio.hit(0.85);
  }

  onShot(event: ShotEvent): void {
    if (this.session.roundFinished) return;
    const raw = launchFromShot(event);
    const kids = isKidsMode();
    const launch = computeFantasyLaunch(raw.ballSpeedMs, raw.launchAngle, raw.direction, kids, 0.92);
    this.ball = createFantasyBall({ x: 0, y: 0.28, z: 0 }, launch.speedMs, launch.launchAngleRad, launch.directionRad, 0.25);
    this.trailPoints.length = 0;
    this.trailPoints.push(new THREE.Vector3(0, 0.28, 0));
    this.follow.reset();
    this.shotPoints = 0;
    this.shotHits = 0;
    this.shotSettleTimer = 0;
    this.audio.hit(0.85);
    this.fx.confettiBurst(new THREE.Vector3(0, 0.5, 0), 14, 0.65);
  }

  onCanvasPointer(event: PointerEvent): boolean {
    if (!event.shiftKey) return false;
    const nx = (event.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
    const ny = 1 - event.clientY / Math.max(1, window.innerHeight);
    this.onShot({
      speed: clamp(0.45 + ny * 0.45, 0.3, 0.95),
      direction: clamp(nx * 0.6, -0.7, 0.7),
      loft: clamp(0.16 + ny * 0.44, 0.1, 0.72),
      ballSpeedMs: 22 + ny * 26,
      launchAngle: 0.16 + ny * 0.32,
      side: nx < -0.1 ? "left" : nx > 0.1 ? "right" : "straight",
      source: "keyboard",
      at: performance.now(),
    });
    return true;
  }

  private finishShot(): void {
    if (this.shotHits === 0) {
      // Every swing in Candy Land gives a cheerful sprinkle bonus for preschoolers!
      this.shotPoints += 80;
      this.fx.candyShower(new THREE.Vector3(this.ball?.pos.x ?? 0, 1.5, this.ball?.pos.z ?? -20), 22);
      this.audio.candyRain();
      this.hud.showCallout(L("✨ STRÖSSEL-BONUS! +80", "✨ SPRINKLE BONUS! +80"));
    }
    const poppedCount = this.pinatas.filter((p) => p.popped).length;
    const stars = poppedCount >= 2 || this.shotPoints >= 500 ? 3 : poppedCount >= 1 || this.shotPoints >= 220 ? 2 : 1;
    const cleared = poppedCount >= 1;

    const res = recordFantasyShot(this.session, {
      points: this.shotPoints,
      starsEarned: stars,
      holeCleared: cleared,
      hitSomething: true,
    });
    this.hud.sync(this.session);
    if (res.turnChanged) this.hud.showTurnBanner(this.session);
    this.ball = null;
  }

  update(dt: number): void {
    const step = Math.min(dt, 0.05);
    this.time += step;

    for (const p of this.pinatas) {
      if (p.popped) continue;
      p.mesh.position.x = p.base.x + Math.sin(this.time * 1.8 + p.phase) * 1.4;
      p.mesh.rotation.y += step * 0.9;
      p.mesh.rotation.z = Math.sin(this.time * 2.1 + p.phase) * 0.14;
    }
    for (const r of this.ramps) {
      if (r.cooldown > 0) r.cooldown -= step;
    }
    for (const g of this.gummies) {
      if (g.cooldown > 0) g.cooldown -= step;
      if (g.squish > 0) {
        g.squish = Math.max(0, g.squish - step * 4);
        const s = 1 + Math.sin(g.squish * Math.PI) * 0.25;
        g.mesh.scale.set(s, 1 / s, s);
      } else {
        g.mesh.scale.set(1, 1, 1);
      }
    }
    for (const l of this.lollipops) {
      if (l.spinBoost > 0) {
        l.mesh.rotation.y += step * (2 + l.spinBoost * 10);
        l.spinBoost = Math.max(0, l.spinBoost - step * 0.8);
      }
    }

    if (this.ball && this.ball.active) {
      const kids = isKidsMode();
      const hitScale = kids ? 1.4 : 1.0;
      const substeps = 3;
      const subDt = step / substeps;

      for (let s = 0; s < substeps; s++) {
        if (!this.ball.active) break;
        stepFantasyBall(this.ball, subDt, {
          gravityScale: 0.88,
          restitution: 0.58,
          rollingFriction: 0.986,
        });

        // Peppermint Boost Ramps!
        for (const r of this.ramps) {
          if (r.cooldown > 0) continue;
          if (
            Math.abs(this.ball.pos.x - r.x) < r.w * 0.55 &&
            Math.abs(this.ball.pos.z - r.z) < r.len * 0.5 &&
            this.ball.pos.y < 2.6
          ) {
            r.cooldown = 0.6;
            applyBoostPad(this.ball, kids ? 15 : 12, 9.8);
            this.shotHits += 1;
            this.shotPoints += 180;
            this.audio.rainbowBoost();
            this.fx.candyShower(new THREE.Vector3(this.ball.pos.x, 1.2, this.ball.pos.z), 20);
            this.hud.showCallout(L("🍬 POLKAGRIS-HOPP! +180", "🍬 PEPPERMINT LAUNCH! +180"));
          }
        }

        // Gummy-Bear Pinball Bumpers!
        for (const g of this.gummies) {
          if (g.cooldown > 0) continue;
          const d = Math.hypot(this.ball.pos.x - g.pos.x, this.ball.pos.z - g.pos.z);
          if (d < 3.2 && this.ball.pos.y < 6.0) {
            g.cooldown = 0.4;
            g.squish = 1;
            applyBumperBounce(this.ball, g.pos, 1.15, true);
            this.shotHits += 1;
            this.shotPoints += 150;
            this.audio.gummyBounce();
            this.fx.confettiBurst(g.pos.clone().add(new THREE.Vector3(0, 2.5, 0)), 16, 0.8);
            this.hud.showCallout(L("🐻 GUMMIBJÖRN-STUDS! +150", "🐻 GUMMY BEAR BOUNCE! +150"));
          }
        }

        // Giant Swaying Piñatas!
        for (const p of this.pinatas) {
          if (p.popped) continue;
          const d = Math.hypot(
            this.ball.pos.x - p.mesh.position.x,
            this.ball.pos.y - p.mesh.position.y,
            this.ball.pos.z - p.mesh.position.z,
          );
          if (d < (3.4 * p.scale) * hitScale) {
            p.popped = true;
            p.mesh.visible = false;
            this.shotHits += 1;
            const pts = Math.round(400 * p.scale);
            this.shotPoints += pts;
            this.audio.pinataPop();
            this.shake.kick(0.45);
            this.fx.candyShower(p.mesh.position, 52);
            this.fx.confettiBurst(p.mesh.position, 48, 1.35);
            this.hud.showCallout(L(`🎉 PIÑATA POP! +${pts}`, `🎉 PIÑATA POP! +${pts}`), 2600);
          }
        }

        // Spinning Lollipop Targets!
        for (const l of this.lollipops) {
          if (l.hit) continue;
          const d = Math.hypot(this.ball.pos.x - l.pos.x, this.ball.pos.z - l.pos.z);
          if (d < 3.4 * hitScale && this.ball.pos.y < 7.5) {
            l.hit = true;
            l.spinBoost = 1.5;
            this.shotHits += 1;
            this.shotPoints += 200;
            this.audio.candyRain();
            this.fx.magicSparkles(l.pos.clone().add(new THREE.Vector3(0, 4.5, 0)), 0xf472b6, 24);
            this.hud.showCallout(L("🍭 KLUBBSNURR! +200", "🍭 LOLLIPOP SPIN! +200"));
          }
        }

        if (this.ball.pos.z < -115 || Math.abs(this.ball.pos.x) > 55 || this.ball.flightTime > 9.0) {
          this.ball.active = false;
        }
      }

      this.ballMesh.position.set(this.ball.pos.x, this.ball.pos.y, this.ball.pos.z);
      this.trailPoints.push(this.ballMesh.position.clone());
      if (this.trailPoints.length > 90) this.trailPoints.shift();
      this.trailLine.geometry.dispose(); this.trailLine.geometry = new THREE.BufferGeometry().setFromPoints(this.trailPoints);
      this.follow.step(step, Math.hypot(this.ball.pos.x, this.ball.pos.z));
    } else if (this.ball && !this.ball.active) {
      this.shotSettleTimer += step;
      if (this.shotSettleTimer > 1.2) this.finishShot();
    }

    const teePos = new THREE.Vector3(0, 5.0, 9.4);
    const teeLook = new THREE.Vector3(0, 2.5, -28);
    if (this.ball) {
      const b = this.follow.blend;
      const followPos = new THREE.Vector3(this.ball.pos.x * 0.6, Math.max(4.8, this.ball.pos.y + 4.2), this.ball.pos.z + 14.5);
      this.camera.position.lerp(teePos.clone().lerp(followPos, b), 1 - Math.exp(-5.4 * step));
      this.camera.lookAt(teeLook.clone().lerp(new THREE.Vector3(this.ball.pos.x, Math.max(2.0, this.ball.pos.y), this.ball.pos.z - 8), Math.max(0.35, b)));
    } else {
      this.camera.position.lerp(teePos, 1 - Math.exp(-4.0 * step));
      this.camera.lookAt(teeLook);
    }

    this.camera.position.add(this.shake.update(step));
    this.fx.update(step);
  }

  render(renderer: THREE.WebGLRenderer): void {
    this.aaa.ensure(renderer);
    renderer.render(this.scene, this.camera);
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  gates(): { ready: boolean; shot: boolean } {
    return { ready: true, shot: !this.ball?.active && !this.session.roundFinished };
  }

  dispose(): void {
    this.hud.dispose();
    this.fx.dispose();
    this.aaa.dispose();
    this.trailLine.geometry.dispose();
    this.trailMat.dispose();
  }
}
