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
  classifyDinoTrajectory,
  computeFantasyLaunch,
  createFantasyBall,
  stepFantasyBall,
  type FantasyBallState,
} from "./fantasyPhysics";
import {
  getDinoEggTextures,
  getDinoScaleTextures,
  getJungleTerrainTextures,
  getVolcanoBasaltTextures,
} from "./fantasyTextures";

type DinoTargetDef = {
  kind: "triceratops" | "stego" | "egg" | "brachi" | "volcano";
  x: number;
  y: number;
  z: number;
  radius: number;
  points: number;
};

type DinoStageConfig = FantasyHoleMeta & {
  targets: DinoTargetDef[];
  hasLavaRiver?: boolean;
  hasPterodactyls?: boolean;
};

export const DINO_SAFARI_HOLES: DinoStageConfig[] = [
  {
    nameSv: "Triceratops-dalen",
    nameEn: "Triceratops Valley",
    tipSv: "Slå låga rullslag för att mata Triceratops eller mellanhöga för att kläcka ägg!",
    tipEn: "Hit low rollers to feed Triceratops or mid shots to hatch glowing eggs!",
    distanceM: 38,
    targets: [
      { kind: "triceratops", x: -6, y: 1.5, z: -26, radius: 4.5, points: 250 },
      { kind: "egg", x: 0, y: 1.2, z: -34, radius: 3.6, points: 300 },
      { kind: "triceratops", x: 7, y: 1.5, z: -38, radius: 4.5, points: 250 },
    ],
  },
  {
    nameSv: "Stego-åsen",
    nameEn: "Stego Ridge",
    tipSv: "Mata de snälla Stegosaurusarna längs åsen och kläck glödande ägg!",
    tipEn: "Feed the friendly Stegosaurus along the ridge and hatch glowing eggs!",
    distanceM: 46,
    targets: [
      { kind: "stego", x: -7, y: 1.5, z: -30, radius: 4.5, points: 260 },
      { kind: "egg", x: 0, y: 1.4, z: -40, radius: 3.8, points: 320 },
      { kind: "stego", x: 7.5, y: 1.5, z: -46, radius: 4.5, points: 260 },
    ],
  },
  {
    nameSv: "Lysande Äggkanjonen",
    nameEn: "Glowing Nest Canyon",
    tipSv: "Mellanhöga slag kläcker dino-äggen så bebisknopparna hoppar ut!",
    tipEn: "Mid-trajectory shots crack the dino eggs so baby dinos hop out!",
    distanceM: 50,
    targets: [
      { kind: "egg", x: -7.5, y: 1.3, z: -34, radius: 3.8, points: 320 },
      { kind: "egg", x: 0, y: 1.4, z: -45, radius: 4.0, points: 360 },
      { kind: "egg", x: 7.5, y: 1.3, z: -36, radius: 3.8, points: 320 },
      { kind: "triceratops", x: 0, y: 1.5, z: -26, radius: 4.2, points: 240 },
    ],
  },
  {
    nameSv: "Brachi-trädtopparna",
    nameEn: "Brachi Treetops",
    tipSv: "Slå HÖGA slag mot trädtopparna för att mata Brachiosaurus (+500)!",
    tipEn: "Hit HIGH lofted shots toward the treetops to feed Brachiosaurus (+500)!",
    distanceM: 56,
    targets: [
      { kind: "brachi", x: 0, y: 11.5, z: -48, radius: 6.2, points: 500 },
      { kind: "brachi", x: -11, y: 10.5, z: -56, radius: 5.8, points: 500 },
      { kind: "egg", x: 6, y: 1.3, z: -36, radius: 3.8, points: 300 },
    ],
    hasPterodactyls: true,
  },
  {
    nameSv: "Raptor-ravinen",
    nameEn: "Raptor Ravine",
    tipSv: "Blanda låga och mellanhöga slag genom ravinen!",
    tipEn: "Mix low and mid shots right through the ravine!",
    distanceM: 54,
    targets: [
      { kind: "triceratops", x: -6, y: 1.5, z: -28, radius: 4.4, points: 250 },
      { kind: "egg", x: 5, y: 1.3, z: -38, radius: 3.8, points: 320 },
      { kind: "stego", x: -4, y: 1.5, z: -48, radius: 4.6, points: 280 },
      { kind: "brachi", x: 9, y: 11.0, z: -54, radius: 5.8, points: 500 },
    ],
  },
  {
    nameSv: "Bärnstensfallen",
    nameEn: "Amber Falls",
    tipSv: "Kläck de gyllene bärnstensäggen och mata jättarna vid fallen!",
    tipEn: "Hatch the golden amber eggs and feed the giants by the falls!",
    distanceM: 60,
    targets: [
      { kind: "egg", x: -5, y: 1.3, z: -42, radius: 4.0, points: 350 },
      { kind: "egg", x: 5, y: 1.3, z: -44, radius: 4.0, points: 350 },
      { kind: "brachi", x: 0, y: 11.5, z: -58, radius: 6.4, points: 520 },
    ],
    hasPterodactyls: true,
  },
  {
    nameSv: "Pterodactyl-valvet",
    nameEn: "Pterodactyl Arch",
    tipSv: "Lyft bollen högt under Pterodactylerna mot Brachiosaurus!",
    tipEn: "Loft the ball high beneath the soaring Pterodactyls to Brachiosaurus!",
    distanceM: 64,
    targets: [
      { kind: "brachi", x: -8, y: 11.0, z: -52, radius: 6.0, points: 520 },
      { kind: "brachi", x: 8, y: 11.5, z: -58, radius: 6.0, points: 520 },
      { kind: "egg", x: 0, y: 1.4, z: -40, radius: 4.0, points: 340 },
    ],
    hasPterodactyls: true,
  },
  {
    nameSv: "Lavafloden",
    nameEn: "Lava River",
    tipSv: "Skjut över den glödande lavafloden till äggen och vulkanen!",
    tipEn: "Launch over the glowing lava river to the nests and volcano!",
    distanceM: 68,
    targets: [
      { kind: "egg", x: -6, y: 1.3, z: -48, radius: 4.0, points: 360 },
      { kind: "egg", x: 6, y: 1.3, z: -50, radius: 4.0, points: 360 },
      { kind: "volcano", x: 0, y: 12.0, z: -68, radius: 8.0, points: 750 },
    ],
    hasLavaRiver: true,
  },
  {
    nameSv: "T-Rex Vulkantoppen",
    nameEn: "T-Rex Volcano Peak",
    tipSv: "Final! Träffa vulkanen för T-Rex Ryt Mega-Bonus och lavafyrverkeri!",
    tipEn: "Finale! Hit the volcano rim for the T-Rex Roar Mega-Bonus & lava fireworks!",
    distanceM: 76,
    targets: [
      { kind: "triceratops", x: -9, y: 1.5, z: -34, radius: 4.6, points: 280 },
      { kind: "egg", x: 0, y: 1.4, z: -46, radius: 4.2, points: 360 },
      { kind: "brachi", x: 10, y: 11.5, z: -56, radius: 6.2, points: 550 },
      { kind: "volcano", x: 0, y: 13.0, z: -74, radius: 9.0, points: 900 },
    ],
    hasLavaRiver: true,
    hasPterodactyls: true,
  },
];

const THEME: FantasyWorldTheme = {
  worldClass: "fantasy-dino",
  badgeEmoji: "🦖",
  titleSv: "Dino-Safari",
  titleEn: "Dino Safari",
  accent: "#4ade80",
  accentSoft: "rgba(74, 222, 128, 0.32)",
  bgTint: "#1a2e14",
};

type LiveDinoTarget = {
  def: DinoTargetDef;
  mesh: THREE.Group;
  hit: boolean;
  happyTimer: number;
  babyMesh?: THREE.Group;
};

export class DinoSafariMode implements GameMode {
  readonly id = "dino-safari" as const;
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
    fullFollowDistance: 30,
  });

  private readonly stageGroup = new THREE.Group();
  private readonly ballMesh = createGolfBall(0.24);
  private readonly trailPoints: THREE.Vector3[] = [];
  private readonly trailLine: THREE.Line;
  private readonly trailMat = new THREE.LineBasicMaterial({ color: 0x86efac, transparent: true, opacity: 0.9 });

  private session: FantasySession;
  private readonly hud: FantasyHud;

  private ball: FantasyBallState | null = null;
  private targets: LiveDinoTarget[] = [];
  private pterodactyls: { mesh: THREE.Group; radius: number; speed: number; y: number; phase: number }[] = [];
  private shotPoints = 0;
  private shotHits = 0;
  private shotSettleTimer = 0;
  private time = 0;

  constructor(audio: GameAudio, ctx: ModeContext) {
    this.audio = audio;
    this.ctx = ctx;

    this.scene.background = new THREE.Color(0x7dd3fc);
    this.scene.fog = new THREE.FogExp2(0xbae6fd, 0.0042);

    this.aaa = createAaaSceneHandle(this.scene, "countryside-golden");
    this.fx = new FantasyFxSystem(this.scene);

    const hemi = new THREE.HemisphereLight(0xfef3c7, 0x365314, 1.0);
    this.scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xfff1c9, 2.35);
    sun.position.set(32, 50, 26);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    this.scene.add(sun);

    this.buildJurassicBackdrop();
    this.scene.add(this.stageGroup);

    this.ballMesh.position.set(0, 0.24, 0);
    this.scene.add(this.ballMesh);

    const trailGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0.24, 0)]);
    this.trailLine = new THREE.Line(trailGeo, this.trailMat);
    this.scene.add(this.trailLine);

    this.session = createFantasySession(1, DINO_SAFARI_HOLES.length);
    this.hud = new FantasyHud(THEME, DINO_SAFARI_HOLES, {
      onSelectHole: (idx) => this.loadStage(idx),
      onNextHole: () => this.nextStage(),
      onSetPlayerCount: (count) => {
        this.session = setFantasyPlayerCount(this.session, count);
        this.loadStage(0);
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

    this.camera.position.set(0, 5.2, 9.6);
    this.camera.lookAt(0, 2.2, -30);
  }

  private buildJurassicBackdrop(): void {
    const terrainTex = getJungleTerrainTextures(16, 24);
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(260, 280),
      new THREE.MeshStandardMaterial({
        color: terrainTex ? 0xffffff : 0x4d7c0f,
        map: terrainTex?.map ?? null,
        bumpMap: terrainTex?.bumpMap ?? null,
        bumpScale: 0.2,
        roughness: 0.88,
      }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, 0, -60);
    ground.receiveShadow = true;
    this.scene.add(ground);

    // Towering smoking Jurassic Volcano on the horizon!
    const basaltTex = getVolcanoBasaltTextures(4, 3);
    const volcano = new THREE.Mesh(
      new THREE.CylinderGeometry(10.5, 40, 44, 24),
      new THREE.MeshStandardMaterial({
        color: basaltTex ? 0xffffff : 0x292524,
        map: basaltTex?.map ?? null,
        bumpMap: basaltTex?.bumpMap ?? null,
        bumpScale: 0.34,
        roughness: 0.84,
      }),
    );
    volcano.position.set(0, 20, -114);
    this.scene.add(volcano);

    const lavaGlow = new THREE.Mesh(
      new THREE.CircleGeometry(10.2, 24),
      new THREE.MeshBasicMaterial({ color: 0xff5500 }),
    );
    lavaGlow.rotation.x = -Math.PI / 2;
    lavaGlow.position.set(0, 42.1, -114);
    this.scene.add(lavaGlow);

    // Billowing volcano smoke puffs
    const smokeMat = new THREE.MeshStandardMaterial({ color: 0xd6d3d1, roughness: 0.95, transparent: true, opacity: 0.72 });
    for (let s = 0; s < 5; s++) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(5.5 + s * 1.8, 12, 10), smokeMat);
      puff.position.set((s - 2) * 3.8, 46 + s * 5.2, -114 - s * 2);
      this.scene.add(puff);
    }

    // Lush rolling Jurassic hills framing the horizon
    const hillMat = new THREE.MeshStandardMaterial({ color: 0x3f6212, roughness: 0.9 });
    for (let h = 0; h < 12; h++) {
      const side = h % 2 === 0 ? -1 : 1;
      const hill = new THREE.Mesh(new THREE.SphereGeometry(22 + (h % 3) * 8, 16, 12), hillMat);
      hill.scale.set(1.8, 0.55, 1.1);
      hill.position.set(side * (48 + (h % 3) * 18), -6, -34 - h * 11);
      this.scene.add(hill);
    }

    // Wooden safari tee pad + glowing ring so ball pops clearly on 4x3m screen
    const safariTee = new THREE.Mesh(
      new THREE.BoxGeometry(5.2, 0.16, 4.2),
      new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.85 }),
    );
    safariTee.position.set(0, 0.06, 0);
    this.scene.add(safariTee);

    // Lush Jurassic palms & giant ferns framing the valley
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x713f12, roughness: 0.9 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.65, side: THREE.DoubleSide });
    for (let i = 0; i < 18; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const palm = new THREE.Group();
      const h = 7 + (i % 4) * 2.5;
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.55, h, 8), trunkMat);
      trunk.position.y = h * 0.5;
      palm.add(trunk);
      for (let f = 0; f < 6; f++) {
        const frond = new THREE.Mesh(new THREE.ConeGeometry(1.1, 4.4, 5), leafMat);
        frond.position.y = h;
        frond.rotation.z = 1.15;
        frond.rotation.y = (f * Math.PI * 2) / 6;
        palm.add(frond);
      }
      palm.position.set(side * (18 + (i % 3) * 7), 0, -8 - i * 6.5);
      this.scene.add(palm);
    }
  }

  private buildTriceratops(): THREE.Group {
    const g = new THREE.Group();
    const tex = getDinoScaleTextures("#0d9488", "#5eead4");
    const mat = new THREE.MeshStandardMaterial({
      color: tex ? 0xffffff : 0x0d9488,
      map: tex?.map ?? null,
      bumpMap: tex?.bumpMap ?? null,
      bumpScale: 0.14,
      roughness: 0.55,
    });
    const hornMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.35 });

    const body = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.0, 4.0), mat);
    body.position.y = 2.0;
    body.castShadow = true;
    g.add(body);

    const frill = new THREE.Mesh(new THREE.CylinderGeometry(1.85, 1.5, 0.35, 14), mat);
    frill.rotation.x = Math.PI / 2.4;
    frill.position.set(0, 2.7, 2.1);
    g.add(frill);

    const head = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.2, 1.8), mat);
    head.position.set(0, 2.2, 2.8);
    g.add(head);

    // 3 iconic horns
    for (const hx of [-0.55, 0.55]) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.16, 1.3, 8), hornMat);
      horn.rotation.x = Math.PI / 2.4;
      horn.position.set(hx, 2.75, 3.6);
      g.add(horn);
    }
    const noseHorn = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.75, 8), hornMat);
    noseHorn.rotation.x = Math.PI / 3;
    noseHorn.position.set(0, 2.55, 3.7);
    g.add(noseHorn);

    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });
    for (const ex of [-0.55, 0.55]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), eyeMat);
      eye.position.set(ex, 2.45, 3.65);
      g.add(eye);
    }
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.65, 2.8, 8), mat);
    tail.rotation.x = -Math.PI / 2.2;
    tail.position.set(0, 1.85, -3.1);
    g.add(tail);
    for (const [lx, lz] of [[-0.95, -1.3], [0.95, -1.3], [-0.95, 1.2], [0.95, 1.2]]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.32, 1.6, 8), mat);
      leg.position.set(lx, 0.8, lz);
      g.add(leg);
    }
    return g;
  }

  private buildStego(): THREE.Group {
    const g = new THREE.Group();
    const tex = getDinoScaleTextures("#65a30d", "#bef264");
    const mat = new THREE.MeshStandardMaterial({
      color: tex ? 0xffffff : 0x65a30d,
      map: tex?.map ?? null,
      bumpMap: tex?.bumpMap ?? null,
      bumpScale: 0.14,
      roughness: 0.58,
    });
    const plateMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xd97706, emissiveIntensity: 0.2, roughness: 0.4 });

    const body = new THREE.Mesh(new THREE.SphereGeometry(1.8, 14, 12), mat);
    body.scale.set(0.95, 0.9, 1.55);
    body.position.y = 2.0;
    g.add(body);

    for (let i = 0; i < 5; i++) {
      const plate = new THREE.Mesh(new THREE.OctahedronGeometry(0.62, 0), plateMat);
      plate.scale.set(0.25, 1.15, 0.9);
      plate.position.set(0, 3.55 - Math.abs(i - 2) * 0.22, -1.8 + i * 0.95);
      g.add(plate);
    }

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.65, 10, 8), mat);
    head.position.set(0, 1.9, 3.0);
    g.add(head);
    return g;
  }

  private buildDinoEgg(): { group: THREE.Group; baby: THREE.Group } {
    const g = new THREE.Group();
    // Cozy twig nest
    const nest = new THREE.Mesh(
      new THREE.TorusGeometry(1.55, 0.42, 8, 18),
      new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.95 }),
    );
    nest.rotation.x = Math.PI / 2;
    nest.position.y = 0.35;
    g.add(nest);

    const eggTex = getDinoEggTextures("#fef3c7", "#22c55e");
    const egg = new THREE.Mesh(
      new THREE.SphereGeometry(1.25, 16, 14),
      new THREE.MeshStandardMaterial({
        color: eggTex ? 0xffffff : 0xfef3c7,
        map: eggTex?.map ?? null,
        bumpMap: eggTex?.bumpMap ?? null,
        bumpScale: 0.14,
        emissive: 0x4ade80,
        emissiveIntensity: 0.22,
        roughness: 0.35,
      }),
    );
    egg.scale.set(0.88, 1.25, 0.88);
    egg.position.y = 1.5;
    egg.name = "eggShell";
    g.add(egg);

    // Cute hidden baby dino that pops out on hatch!
    const baby = new THREE.Group();
    const babyMat = new THREE.MeshStandardMaterial({ color: 0x4ade80, emissive: 0x22c55e, emissiveIntensity: 0.25, roughness: 0.4 });
    const bBody = new THREE.Mesh(new THREE.SphereGeometry(0.75, 12, 10), babyMat);
    bBody.position.y = 0.9;
    const bHead = new THREE.Mesh(new THREE.SphereGeometry(0.58, 12, 10), babyMat);
    bHead.position.set(0, 1.85, 0.35);
    baby.add(bBody, bHead);
    baby.visible = false;
    g.add(baby);

    return { group: g, baby };
  }

  private buildBrachiosaurus(): THREE.Group {
    const g = new THREE.Group();
    const tex = getDinoScaleTextures("#15803d", "#86efac");
    const mat = new THREE.MeshStandardMaterial({
      color: tex ? 0xffffff : 0x15803d,
      map: tex?.map ?? null,
      bumpMap: tex?.bumpMap ?? null,
      bumpScale: 0.15,
      roughness: 0.55,
    });

    const body = new THREE.Mesh(new THREE.SphereGeometry(2.6, 14, 12), mat);
    body.scale.set(1.0, 1.0, 1.6);
    body.position.set(0, 3.6, 0);
    g.add(body);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 1.15, 9.5, 12), mat);
    neck.position.set(0, 8.5, 2.2);
    neck.rotation.x = 0.22;
    g.add(neck);

    const head = new THREE.Mesh(new THREE.SphereGeometry(1.15, 12, 10), mat);
    head.scale.set(0.95, 0.85, 1.35);
    head.position.set(0, 13.0, 3.3);
    g.add(head);

    // Glowing leaf target ring around Brachiosaurus's head so kids aim high!
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(3.2, 0.24, 10, 28),
      new THREE.MeshBasicMaterial({ color: 0xfacc15 }),
    );
    ring.position.set(0, 11.8, 3.5);
    g.add(ring);

    return g;
  }

  private buildVolcanoTarget(): THREE.Group {
    const g = new THREE.Group();
    const basaltTex = getVolcanoBasaltTextures(2, 2);
    const cone = new THREE.Mesh(
      new THREE.CylinderGeometry(4.5, 9.5, 12, 16),
      new THREE.MeshStandardMaterial({
        color: basaltTex ? 0xffffff : 0x292524,
        map: basaltTex?.map ?? null,
        bumpMap: basaltTex?.bumpMap ?? null,
        bumpScale: 0.28,
        roughness: 0.85,
      }),
    );
    cone.position.y = 6;
    g.add(cone);

    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(4.8, 0.55, 12, 28),
      new THREE.MeshStandardMaterial({ color: 0xff5500, emissive: 0xff4500, emissiveIntensity: 0.9 }),
    );
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 12.1;
    g.add(rim);

    // Friendly-fierce T-Rex silhouette standing proud on the ridge
    const trexMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.5 });
    const trexBody = new THREE.Mesh(new THREE.BoxGeometry(2.4, 3.2, 3.8), trexMat);
    trexBody.position.set(7.5, 4.2, 1);
    const trexHead = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.8, 2.8), trexMat);
    trexHead.position.set(7.5, 6.6, 3.2);
    g.add(trexBody, trexHead);

    return g;
  }

  private loadStage(index: number): void {
    const stageIdx = selectFantasyHole(this.session, index);
    const cfg = DINO_SAFARI_HOLES[stageIdx];

    while (this.stageGroup.children.length > 0) {
      this.stageGroup.remove(this.stageGroup.children[0]);
    }
    this.targets = [];
    this.pterodactyls = [];

    if (cfg.hasLavaRiver) {
      const lava = new THREE.Mesh(
        new THREE.PlaneGeometry(90, 9),
        new THREE.MeshStandardMaterial({ color: 0xff5500, emissive: 0xff3b00, emissiveIntensity: 0.85, roughness: 0.3 }),
      );
      lava.rotation.x = -Math.PI / 2;
      lava.position.set(0, 0.06, -34);
      this.stageGroup.add(lava);
    }

    if (cfg.hasPterodactyls) {
      const pMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.5 });
      for (let i = 0; i < 3; i++) {
        const p = new THREE.Group();
        const body = new THREE.Mesh(new THREE.ConeGeometry(0.45, 2.4, 6), pMat);
        body.rotation.x = Math.PI / 2;
        const wings = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.14, 1.1), pMat);
        p.add(body, wings);
        this.stageGroup.add(p);
        this.pterodactyls.push({ mesh: p, radius: 14 + i * 5, speed: 0.7 + i * 0.2, y: 15 + i * 2.5, phase: i * 2.1 });
      }
    }

    for (const def of cfg.targets) {
      let mesh: THREE.Group;
      let babyMesh: THREE.Group | undefined;
      if (def.kind === "triceratops") {
        mesh = this.buildTriceratops();
      } else if (def.kind === "stego") {
        mesh = this.buildStego();
      } else if (def.kind === "egg") {
        const built = this.buildDinoEgg();
        mesh = built.group;
        babyMesh = built.baby;
      } else if (def.kind === "brachi") {
        mesh = this.buildBrachiosaurus();
      } else {
        mesh = this.buildVolcanoTarget();
      }
      mesh.position.set(def.x, 0, def.z);
      if (def.kind === "triceratops" || def.kind === "stego") {
        mesh.rotation.y = def.x < 0 ? 0.55 : -0.55;
      }
      this.stageGroup.add(mesh);
      this.targets.push({ def, mesh, hit: false, happyTimer: 0, babyMesh });
    }

    this.resetBallToTee();
    this.hud.sync(this.session);
  }

  private resetBallToTee(): void {
    this.ball = null;
    this.ballMesh.position.set(0, 0.24, 0);
    this.trailPoints.length = 0;
    this.trailLine.geometry.setFromPoints([new THREE.Vector3(0, 0.24, 0)]);
    this.follow.reset();
    this.shotPoints = 0;
    this.shotHits = 0;
    this.shotSettleTimer = 0;
  }

  private nextStage(): void {
    const res = advanceFantasyHole(this.session);
    if (res.finished) {
      this.audio.podiumFanfare();
      this.fx.confettiBurst(new THREE.Vector3(0, 3, -15), 70, 1.5);
      this.hud.sync(this.session);
    } else {
      this.loadStage(res.hole);
      this.hud.showTurnBanner(this.session);
    }
  }

  start(): void {
    this.loadStage(0);
    this.audio.dinoHappyCall();
  }

  restart(): void {
    this.session = createFantasySession(this.session.players.length, DINO_SAFARI_HOLES.length);
    this.loadStage(0);
    this.audio.dinoHappyCall();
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
    const launch = computeFantasyLaunch(raw.ballSpeedMs, raw.launchAngle, raw.direction, kids, 0.96);
    this.ball = createFantasyBall({ x: 0, y: 0.28, z: 0 }, launch.speedMs, launch.launchAngleRad, launch.directionRad, 0.24);
    this.trailPoints.length = 0;
    this.trailPoints.push(new THREE.Vector3(0, 0.28, 0));
    this.follow.reset();
    this.shotPoints = 0;
    this.shotHits = 0;
    this.shotSettleTimer = 0;
    this.audio.hit(0.85);
  }

  onCanvasPointer(event: PointerEvent): boolean {
    if (!event.shiftKey) return false;
    const nx = (event.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
    const ny = 1 - event.clientY / Math.max(1, window.innerHeight);
    this.onShot({
      speed: clamp(0.4 + ny * 0.52, 0.25, 0.96),
      direction: clamp(nx * 0.65, -0.75, 0.75),
      loft: clamp(0.1 + ny * 0.72, 0.06, 0.85),
      ballSpeedMs: 20 + ny * 32,
      launchAngle: 0.08 + ny * 0.48,
      side: nx < -0.1 ? "left" : nx > 0.1 ? "right" : "straight",
      source: "keyboard",
      at: performance.now(),
    });
    return true;
  }

  private finishShot(): void {
    const band = classifyDinoTrajectory(this.ball?.maxHeight ?? 0);
    if (this.shotHits === 0) {
      // Reward trajectory exploration even on near misses!
      const bandLabel =
        band === "high"
          ? L("🌿 HÖG BÅGE! +60", "🌿 HIGH LOFT ARC! +60")
          : band === "mid"
            ? L("🥚 MELLANHÖGT SLAG! +50", "🥚 MID TRAJECTORY! +50")
            : L("🦕 LÅGT RULLSLAG! +40", "🦕 LOW ROLLER! +40");
      this.shotPoints += band === "high" ? 60 : band === "mid" ? 50 : 40;
      this.hud.showCallout(bandLabel, 1800);
    }

    const totalHitCount = this.targets.filter((t) => t.hit).length;
    const stars = totalHitCount >= 3 || this.shotPoints >= 500 ? 3 : totalHitCount >= 2 || this.shotPoints >= 250 ? 2 : 1;
    const allCleared = totalHitCount >= Math.min(2, this.targets.length);

    const res = recordFantasyShot(this.session, {
      points: this.shotPoints,
      starsEarned: stars,
      holeCleared: allCleared,
      hitSomething: this.shotHits > 0,
    });
    this.hud.sync(this.session);
    if (res.turnChanged) this.hud.showTurnBanner(this.session);
    this.ball = null;
  }

  update(dt: number): void {
    const step = Math.min(dt, 0.05);
    this.time += step;

    for (const p of this.pterodactyls) {
      const ang = this.time * p.speed + p.phase;
      p.mesh.position.set(Math.cos(ang) * p.radius, p.y + Math.sin(ang * 2) * 1.4, -44 + Math.sin(ang) * 10);
      p.mesh.rotation.y = -ang;
    }

    for (const t of this.targets) {
      if (t.happyTimer > 0) {
        t.happyTimer = Math.max(0, t.happyTimer - step);
        t.mesh.position.y = Math.abs(Math.sin(t.happyTimer * 12)) * 1.1;
      } else {
        t.mesh.position.y = 0;
      }
      if (t.babyMesh && t.babyMesh.visible) {
        t.babyMesh.position.y = Math.abs(Math.sin(this.time * 6)) * 0.85;
      }
    }

    if (this.ball && this.ball.active) {
      const kids = isKidsMode();
      const hitScale = kids ? 1.35 : 1.0;
      const substeps = 3;
      const subDt = step / substeps;

      for (let s = 0; s < substeps; s++) {
        if (!this.ball.active) break;
        stepFantasyBall(this.ball, subDt, { gravityScale: 0.96, restitution: 0.45 });

        for (const t of this.targets) {
          if (t.hit) continue;
          const dx = this.ball.pos.x - t.def.x;
          const dy = this.ball.pos.y - t.def.y;
          const dz = this.ball.pos.z - t.def.z;
          const dist3 = Math.hypot(dx, dy * 0.8, dz);
          if (dist3 < t.def.radius * hitScale) {
            t.hit = true;
            t.happyTimer = 1.6;
            this.shotHits += 1;
            this.shotPoints += t.def.points;

            const pos = new THREE.Vector3(t.def.x, Math.max(1.5, t.def.y), t.def.z);
            if (t.def.kind === "egg") {
              const shell = t.mesh.getObjectByName("eggShell");
              if (shell) shell.visible = false;
              if (t.babyMesh) t.babyMesh.visible = true;
              this.audio.dinoEggCrack();
              this.fx.dinoEggHatch(pos);
              this.hud.showCallout(L(`🥚 DINO-ÄGG KLÄCKT! +${t.def.points}`, `🥚 DINO EGG HATCHED! +${t.def.points}`));
            } else if (t.def.kind === "volcano") {
              this.audio.trexRoar();
              this.shake.kick(0.55);
              this.fx.cannonExplosion(pos, 1.7);
              this.fx.confettiBurst(pos, 48, 1.4);
              this.hud.showCallout(L(`🌋 T-REX RYT MEGA-BONUS! +${t.def.points}`, `🌋 T-REX ROAR MEGA-BONUS! +${t.def.points}`), 3000);
            } else if (t.def.kind === "brachi") {
              this.audio.dinoHappyCall();
              this.fx.heartBurst(pos, 26);
              this.fx.confettiBurst(pos, 26, 1.0);
              this.hud.showCallout(L(`🦕 BRACHIOSAURUS MATAD! +${t.def.points}`, `🦕 BRACHIOSAURUS FED! +${t.def.points}`));
            } else {
              this.audio.dinoHappyCall();
              this.fx.heartBurst(pos, 20);
              this.hud.showCallout(L(`🦖 DINO MATAD! +${t.def.points}`, `🦖 DINO FED! +${t.def.points}`));
            }
          }
        }

        if (this.ball.pos.z < -118 || Math.abs(this.ball.pos.x) > 58 || this.ball.flightTime > 9.0) {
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

    const teePos = new THREE.Vector3(0, 5.2, 9.6);
    const teeLook = new THREE.Vector3(0, 2.2, -32);
    if (this.ball) {
      const b = this.follow.blend;
      const followPos = new THREE.Vector3(this.ball.pos.x * 0.6, Math.max(5.0, this.ball.pos.y + 4.5), this.ball.pos.z + 15);
      this.camera.position.lerp(teePos.clone().lerp(followPos, b), 1 - Math.exp(-5.2 * step));
      this.camera.lookAt(teeLook.clone().lerp(new THREE.Vector3(this.ball.pos.x, Math.max(2, this.ball.pos.y), this.ball.pos.z - 8), Math.max(0.35, b)));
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
