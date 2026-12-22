import * as THREE from "three";
import { L } from "../../i18n/index";
import type { GameAudio } from "../../core/audio";
import type { BallReadyEvent, ShotEvent, ShotImpactEvent } from "../../core/events";
import { clamp } from "../../core/events";
import { GsproFollowTracker } from "../../core/gsproFollow";
import { isKidsMode } from "../../core/playerProfile";
import { launchFromShot } from "../../physics/launch";
import { CameraShake, createAaaSceneHandle, type AaaSceneHandle } from "../shared/aaaVisuals";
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
  computeFantasyLaunch,
  createFantasyBall,
  resolveBarrelChain,
  stepFantasyBall,
  type FantasyBallState,
} from "./fantasyPhysics";
import {
  getCaribbeanWaterTextures,
  getPirateDeckTextures,
  getRumBarrelTextures,
  getTreasureWoodTextures,
  getTropicalSandTextures,
} from "./fantasyTextures";

type PirateTargetDef = {
  kind: "raft" | "duck" | "barrel" | "kraken" | "chest";
  x: number;
  z: number;
  radius: number;
  points: number;
};

type PirateHoleConfig = FantasyHoleMeta & {
  targets: PirateTargetDef[];
  hasIsland?: boolean;
  hasGhostShip?: boolean;
};

export const PIRATE_ISLAND_HOLES: PirateHoleConfig[] = [
  {
    nameSv: "Vikstudsen",
    nameEn: "Cove Skim",
    tipSv: "Skjut flacka kanonskott så kulan studsar på vattnet rakt in i piratflottarna!",
    tipEn: "Fire low cannonballs to skip across the turquoise water into pirate rafts!",
    distanceM: 40,
    targets: [
      { kind: "raft", x: -5, z: -26, radius: 4.0, points: 220 },
      { kind: "barrel", x: 0, z: -32, radius: 3.4, points: 260 },
      { kind: "chest", x: 0, z: -40, radius: 4.4, points: 450 },
    ],
  },
  {
    nameSv: "Badanks-armadan",
    nameEn: "Rubber Duck Armada",
    tipSv: "Sänk jättebadankorna och spräng tunnorna i viken!",
    tipEn: "Splash the giant rubber ducks and blast the floating barrels!",
    distanceM: 45,
    targets: [
      { kind: "duck", x: -7, z: -28, radius: 4.2, points: 250 },
      { kind: "duck", x: 7, z: -30, radius: 4.2, points: 250 },
      { kind: "barrel", x: 0, z: -35, radius: 3.6, points: 260 },
      { kind: "chest", x: 0, z: -45, radius: 4.4, points: 480 },
    ],
  },
  {
    nameSv: "Tunn-kedjan",
    nameEn: "Rum Barrel Chain",
    tipSv: "Träffa EN kruttunna så utlöser du en gigantisk kedjereaktion!",
    tipEn: "Hit ONE rum barrel to trigger a massive chain-reaction explosion!",
    distanceM: 50,
    targets: [
      { kind: "barrel", x: -6, z: -30, radius: 3.6, points: 250 },
      { kind: "barrel", x: 0, z: -34, radius: 3.6, points: 250 },
      { kind: "barrel", x: 6, z: -38, radius: 3.6, points: 250 },
      { kind: "barrel", x: 0, z: -43, radius: 3.6, points: 250 },
      { kind: "chest", x: 0, z: -50, radius: 4.4, points: 500 },
    ],
  },
  {
    nameSv: "Kraken-viken",
    nameEn: "Kraken Bay",
    tipSv: "Träffa Kraken-tentaklerna som guppar upp ur havet!",
    tipEn: "Blast the giant Kraken tentacles rising from the waves!",
    distanceM: 54,
    targets: [
      { kind: "kraken", x: -6, z: -32, radius: 4.4, points: 340 },
      { kind: "kraken", x: 6, z: -38, radius: 4.4, points: 340 },
      { kind: "barrel", x: 0, z: -44, radius: 3.6, points: 260 },
      { kind: "chest", x: 0, z: -54, radius: 4.5, points: 500 },
    ],
  },
  {
    nameSv: "Skeppsvraksrevet",
    nameEn: "Shipwreck Reef",
    tipSv: "Studsa förbi skeppsvraket och spräng tunnorna på revet!",
    tipEn: "Skip past the shipwreck and blast the barrels on the reef!",
    distanceM: 56,
    hasIsland: true,
    targets: [
      { kind: "raft", x: -8, z: -30, radius: 4.0, points: 240 },
      { kind: "barrel", x: -2, z: -38, radius: 3.6, points: 260 },
      { kind: "barrel", x: 5, z: -42, radius: 3.6, points: 260 },
      { kind: "chest", x: 0, z: -56, radius: 4.6, points: 520 },
    ],
  },
  {
    nameSv: "Palmatollen",
    nameEn: "Palm Atoll",
    tipSv: "Skimma över lagunen hela vägen upp på palmatollens skattstrand!",
    tipEn: "Skim across the lagoon right onto the palm atoll's treasure beach!",
    distanceM: 60,
    hasIsland: true,
    targets: [
      { kind: "duck", x: -6, z: -32, radius: 4.2, points: 260 },
      { kind: "kraken", x: 6, z: -40, radius: 4.4, points: 340 },
      { kind: "barrel", x: 0, z: -48, radius: 3.6, points: 280 },
      { kind: "chest", x: 0, z: -60, radius: 4.6, points: 540 },
    ],
  },
  {
    nameSv: "Sjöfortet",
    nameEn: "Sea Fort",
    tipSv: "Krossa krutdepån vid sjöfortet i en enda kanonsalva!",
    tipEn: "Demolish the sea fort powder depot in one mighty cannon blast!",
    distanceM: 64,
    hasIsland: true,
    targets: [
      { kind: "barrel", x: -7, z: -38, radius: 3.6, points: 260 },
      { kind: "barrel", x: 0, z: -42, radius: 3.6, points: 260 },
      { kind: "barrel", x: 7, z: -46, radius: 3.6, points: 260 },
      { kind: "raft", x: 0, z: -52, radius: 4.2, points: 280 },
      { kind: "chest", x: 0, z: -64, radius: 4.8, points: 560 },
    ],
  },
  {
    nameSv: "Spökgaleonen",
    nameEn: "Ghost Galleon",
    tipSv: "Beskjut spökgaleonen och dess Kraken-vakt!",
    tipEn: "Fire broadsides at the glowing ghost galleon and its Kraken guard!",
    distanceM: 68,
    hasGhostShip: true,
    targets: [
      { kind: "kraken", x: -7, z: -36, radius: 4.5, points: 360 },
      { kind: "barrel", x: 0, z: -44, radius: 3.8, points: 280 },
      { kind: "barrel", x: 6, z: -50, radius: 3.8, points: 280 },
      { kind: "chest", x: 0, z: -68, radius: 4.8, points: 600 },
    ],
  },
  {
    nameSv: "Svartskäggs Skattö",
    nameEn: "Blackbeard's Treasure Island",
    tipSv: "Piratfinal! Kedjespräng tunnorna, besegra Kraken och ta Svartskäggs guld!",
    tipEn: "Pirate finale! Chain-blast the barrels, beat the Kraken & claim Blackbeard's gold!",
    distanceM: 75,
    hasIsland: true,
    hasGhostShip: true,
    targets: [
      { kind: "duck", x: -8, z: -32, radius: 4.3, points: 280 },
      { kind: "barrel", x: -4, z: -42, radius: 3.8, points: 280 },
      { kind: "barrel", x: 3, z: -46, radius: 3.8, points: 280 },
      { kind: "barrel", x: 0, z: -54, radius: 3.8, points: 280 },
      { kind: "kraken", x: 8, z: -58, radius: 4.6, points: 380 },
      { kind: "chest", x: 0, z: -74, radius: 5.2, points: 750 },
    ],
  },
];

const THEME: FantasyWorldTheme = {
  worldClass: "fantasy-pirate",
  badgeEmoji: "🏴‍☠️",
  titleSv: "Piratön",
  titleEn: "Pirate Island",
  accent: "#38bdf8",
  accentSoft: "rgba(56, 189, 248, 0.34)",
  bgTint: "#0c2d3d",
};

type LivePirateTarget = {
  def: PirateTargetDef;
  mesh: THREE.Group;
  intact: boolean;
  phase: number;
};

export class PirateIslandMode implements GameMode {
  readonly id = "pirate-island" as const;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.2, 460);

  private readonly audio: GameAudio;
  private readonly ctx: ModeContext;
  private readonly aaa: AaaSceneHandle;
  private readonly fx: FantasyFxSystem;
  private readonly shake = new CameraShake();
  private readonly follow = new GsproFollowTracker({
    holdSeconds: 0.7,
    rampSeconds: 0.85,
    minDistance: 9,
    fullFollowDistance: 30,
  });

  private readonly stageGroup = new THREE.Group();
  private readonly cannonballMesh: THREE.Mesh;
  private readonly trailPoints: THREE.Vector3[] = [];
  private readonly trailLine: THREE.Line;
  private readonly trailMat = new THREE.LineBasicMaterial({ color: 0xfb923c, transparent: true, opacity: 0.88 });
  private waterTexMap: THREE.CanvasTexture | null = null;

  private session: FantasySession;
  private readonly hud: FantasyHud;

  private ball: FantasyBallState | null = null;
  private targets: LivePirateTarget[] = [];
  private shotPoints = 0;
  private shotHits = 0;
  private shotSettleTimer = 0;
  private time = 0;

  constructor(audio: GameAudio, ctx: ModeContext) {
    this.audio = audio;
    this.ctx = ctx;

    this.scene.background = new THREE.Color(0x56ccf2);
    this.scene.fog = new THREE.FogExp2(0x9be7ff, 0.004);

    this.aaa = createAaaSceneHandle(this.scene, "stadium-day");
    this.fx = new FantasyFxSystem(this.scene);

    const hemi = new THREE.HemisphereLight(0xfffbeb, 0x0e7490, 1.05);
    this.scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xfff5d6, 2.4);
    sun.position.set(28, 48, 24);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    this.scene.add(sun);

    this.buildCaribbeanCove();
    this.scene.add(this.stageGroup);

    // Smoking heavy iron pirate cannonball!
    this.cannonballMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 18, 16),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.82, roughness: 0.28, emissive: 0x7c2d12, emissiveIntensity: 0.25 }),
    );
    this.cannonballMesh.castShadow = true;
    this.cannonballMesh.position.set(0, 1.65, 0);
    this.scene.add(this.cannonballMesh);

    const trailGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 1.65, 0)]);
    this.trailLine = new THREE.Line(trailGeo, this.trailMat);
    this.scene.add(this.trailLine);

    this.session = createFantasySession(1, PIRATE_ISLAND_HOLES.length);
    this.hud = new FantasyHud(THEME, PIRATE_ISLAND_HOLES, {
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

    this.camera.position.set(0, 5.8, 10.2);
    this.camera.lookAt(0, 1.5, -34);
  }

  private buildCaribbeanCove(): void {
    // Sparkling turquoise Caribbean sea
    const waterTex = getCaribbeanWaterTextures(20, 24);
    this.waterTexMap = waterTex?.map ?? null;
    const sea = new THREE.Mesh(
      new THREE.PlaneGeometry(300, 300),
      new THREE.MeshStandardMaterial({
        color: waterTex ? 0xffffff : 0x06b6d4,
        map: waterTex?.map ?? null,
        bumpMap: waterTex?.bumpMap ?? null,
        bumpScale: 0.22,
        roughness: 0.18,
        metalness: 0.25,
      }),
    );
    sea.rotation.x = -Math.PI / 2;
    sea.position.set(0, 0, -70);
    sea.receiveShadow = true;
    this.scene.add(sea);

    // Weathered pirate ship deck at the tee!
    const deckTex = getPirateDeckTextures(4, 3);
    const deckMat = new THREE.MeshStandardMaterial({
      color: deckTex ? 0xffffff : 0x854d27,
      map: deckTex?.map ?? null,
      bumpMap: deckTex?.bumpMap ?? null,
      bumpScale: 0.2,
      roughness: 0.78,
    });
    const deck = new THREE.Mesh(new THREE.BoxGeometry(12, 1.4, 9), deckMat);
    deck.position.set(0, 0.7, 2.2);
    deck.receiveShadow = true;
    this.scene.add(deck);

    // Ship railings & decorative side cannons
    const railMat = new THREE.MeshStandardMaterial({ color: 0x5c3317, roughness: 0.85 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.85, roughness: 0.3 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.8, roughness: 0.25 });
    for (const sx of [-5.8, 5.8]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.2, 9), railMat);
      rail.position.set(sx, 1.9, 2.2);
      this.scene.add(rail);
      // Flanking deck cannons on wooden carriages!
      const carriage = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.7, 1.8), railMat);
      carriage.position.set(sx * 0.72, 1.75, -0.8);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.38, 2.6, 14), ironMat);
      barrel.rotation.x = Math.PI / 2 - 0.1;
      barrel.position.set(sx * 0.72, 2.2, -1.6);
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.06, 8, 16), brassMat);
      band.position.set(sx * 0.72, 2.3, -2.5);
      this.scene.add(carriage, barrel, band);
    }

    // Tropical palm islands framing the cove horizon
    const sandTex = getTropicalSandTextures(4, 4);
    const sandMat = new THREE.MeshStandardMaterial({
      color: sandTex ? 0xffffff : 0xf4d38c,
      map: sandTex?.map ?? null,
      bumpMap: sandTex?.bumpMap ?? null,
      bumpScale: 0.12,
      roughness: 0.9,
    });
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.65, side: THREE.DoubleSide });

    for (const [ix, iz, ir] of [[-32, -46, 13], [34, -54, 15], [0, -98, 26]]) {
      const isl = new THREE.Mesh(new THREE.CylinderGeometry(ir * 0.7, ir, 3.2, 16), sandMat);
      isl.position.set(ix, 0.6, iz);
      this.scene.add(isl);
      for (let p = 0; p < 3; p++) {
        const palm = new THREE.Group();
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.48, 8, 8), trunkMat);
        trunk.position.y = 4;
        trunk.rotation.z = (p - 1) * 0.18;
        palm.add(trunk);
        for (let f = 0; f < 5; f++) {
          const frond = new THREE.Mesh(new THREE.ConeGeometry(0.95, 3.8, 5), leafMat);
          frond.position.set((p - 1) * 0.7, 7.8, 0);
          frond.rotation.z = 1.2;
          frond.rotation.y = (f * Math.PI * 2) / 5;
          palm.add(frond);
        }
        palm.position.set(ix + (p - 1) * 3.5, 1.8, iz + (p % 2) * 2.5);
        this.scene.add(palm);
      }
    }
  }

  private buildTargetMesh(kind: PirateTargetDef["kind"]): THREE.Group {
    const g = new THREE.Group();
    if (kind === "raft") {
      const deckTex = getPirateDeckTextures(2, 2);
      const base = new THREE.Mesh(
        new THREE.BoxGeometry(4.6, 0.65, 3.4),
        new THREE.MeshStandardMaterial({ color: deckTex ? 0xffffff : 0x854d27, map: deckTex?.map ?? null, roughness: 0.8 }),
      );
      base.position.y = 0.25;
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 4.8, 8), new THREE.MeshStandardMaterial({ color: 0x451a03 }));
      mast.position.y = 2.6;
      const sail = new THREE.Mesh(
        new THREE.BoxGeometry(2.8, 2.2, 0.14),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 }),
      );
      sail.position.set(0, 3.2, 0.2);
      const skull = new THREE.Mesh(new THREE.SphereGeometry(0.52, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      skull.position.set(0, 3.2, 0.34);
      g.add(base, mast, sail, skull);
    } else if (kind === "duck") {
      const yellow = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.25, emissive: 0xeab308, emissiveIntensity: 0.15 });
      const orange = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.35 });
      const body = new THREE.Mesh(new THREE.SphereGeometry(1.75, 16, 14), yellow);
      body.scale.set(1.0, 0.85, 1.3);
      body.position.y = 1.1;
      const head = new THREE.Mesh(new THREE.SphereGeometry(1.1, 14, 12), yellow);
      head.position.set(0, 2.75, 1.25);
      const beak = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.1, 8), orange);
      beak.rotation.x = Math.PI / 2;
      beak.position.set(0, 2.6, 2.45);
      g.add(body, head, beak);
    } else if (kind === "barrel") {
      const bTex = getRumBarrelTextures();
      const barrel = new THREE.Mesh(
        new THREE.CylinderGeometry(1.2, 1.2, 2.5, 16),
        new THREE.MeshStandardMaterial({
          color: bTex ? 0xffffff : 0xdc2626,
          map: bTex?.map ?? null,
          bumpMap: bTex?.bumpMap ?? null,
          bumpScale: 0.18,
          roughness: 0.52,
        }),
      );
      barrel.position.y = 1.1;
      const fuse = new THREE.Mesh(
        new THREE.SphereGeometry(0.32, 8, 8),
        new THREE.MeshBasicMaterial({ color: 0xfef08a }),
      );
      fuse.position.y = 2.6;
      g.add(barrel, fuse);
    } else if (kind === "kraken") {
      const tentMat = new THREE.MeshStandardMaterial({ color: 0x9333ea, emissive: 0x7e22ce, emissiveIntensity: 0.25, roughness: 0.35 });
      const suckerMat = new THREE.MeshStandardMaterial({ color: 0xf9a8d4, roughness: 0.4 });
      for (let i = 0; i < 4; i++) {
        const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.55 - i * 0.1, 0.7 - i * 0.1, 1.6, 10), tentMat);
        seg.position.set(Math.sin(i * 0.7) * 0.55, 0.8 + i * 1.4, 0);
        seg.rotation.z = Math.cos(i * 0.7) * 0.24;
        g.add(seg);
        const sucker = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), suckerMat);
        sucker.position.set(Math.sin(i * 0.7) * 0.55, 0.8 + i * 1.4, 0.5);
        g.add(sucker);
      }
    } else {
      const woodTex = getTreasureWoodTextures();
      const chest = new THREE.Mesh(
        new THREE.BoxGeometry(3.4, 1.9, 2.4),
        new THREE.MeshStandardMaterial({
          color: woodTex ? 0xffffff : 0x854d27,
          map: woodTex?.map ?? null,
          bumpMap: woodTex?.bumpMap ?? null,
          bumpScale: 0.16,
          roughness: 0.42,
        }),
      );
      chest.position.y = 1.0;
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(2.6, 3.3, 32),
        new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.08;
      g.add(chest, ring);
    }
    return g;
  }

  private loadHole(index: number): void {
    const holeIdx = selectFantasyHole(this.session, index);
    const cfg = PIRATE_ISLAND_HOLES[holeIdx];

    while (this.stageGroup.children.length > 0) {
      this.stageGroup.remove(this.stageGroup.children[0]);
    }
    this.targets = [];

    if (cfg.hasIsland) {
      const sandTex = getTropicalSandTextures(4, 4);
      const bank = new THREE.Mesh(
        new THREE.CylinderGeometry(9.5, 12.5, 1.2, 20),
        new THREE.MeshStandardMaterial({ color: sandTex ? 0xffffff : 0xf4d38c, map: sandTex?.map ?? null, roughness: 0.88 }),
      );
      bank.position.set(0, 0.1, -cfg.distanceM);
      this.stageGroup.add(bank);
    }

    if (cfg.hasGhostShip) {
      const ghostMat = new THREE.MeshStandardMaterial({
        color: 0x34d399,
        emissive: 0x10b981,
        emissiveIntensity: 0.55,
        transparent: true,
        opacity: 0.62,
      });
      const hull = new THREE.Mesh(new THREE.BoxGeometry(12, 3.6, 5.2), ghostMat);
      hull.position.set(-14, 1.8, -cfg.distanceM + 8);
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.35, 11, 8), ghostMat);
      mast.position.set(-14, 8, -cfg.distanceM + 8);
      this.stageGroup.add(hull, mast);
    }

    cfg.targets.forEach((def, idx) => {
      const mesh = this.buildTargetMesh(def.kind);
      mesh.position.set(def.x, 0, def.z);
      this.stageGroup.add(mesh);
      this.targets.push({ def, mesh, intact: true, phase: idx * 1.4 });
    });

    this.resetBallToTee();
    this.hud.sync(this.session);
  }

  private resetBallToTee(): void {
    this.ball = null;
    this.cannonballMesh.position.set(0, 1.65, 0);
    this.trailPoints.length = 0;
    this.trailLine.geometry.setFromPoints([new THREE.Vector3(0, 1.65, 0)]);
    this.follow.reset();
    this.shotPoints = 0;
    this.shotHits = 0;
    this.shotSettleTimer = 0;
  }

  private nextHole(): void {
    const res = advanceFantasyHole(this.session);
    if (res.finished) {
      this.audio.podiumFanfare();
      this.fx.confettiBurst(new THREE.Vector3(0, 4, -15), 70, 1.5);
      this.hud.sync(this.session);
    } else {
      this.loadHole(res.hole);
      this.hud.showTurnBanner(this.session);
    }
  }

  start(): void {
    this.loadHole(0);
    this.audio.cannonBoom();
  }

  restart(): void {
    this.session = createFantasySession(this.session.players.length, PIRATE_ISLAND_HOLES.length);
    this.loadHole(0);
  }

  onBallReady(_event: BallReadyEvent): void {
    if (!this.ball) this.resetBallToTee();
  }

  onImpact(_event: ShotImpactEvent): void {
    this.audio.cannonBoom();
  }

  onShot(event: ShotEvent): void {
    if (this.session.roundFinished) return;
    const raw = launchFromShot(event);
    const kids = isKidsMode();
    const launch = computeFantasyLaunch(raw.ballSpeedMs, raw.launchAngle, raw.direction, kids, 0.94);
    this.ball = createFantasyBall({ x: 0, y: 1.65, z: 0 }, launch.speedMs, launch.launchAngleRad, launch.directionRad, 0.32);
    this.trailPoints.length = 0;
    this.trailPoints.push(new THREE.Vector3(0, 1.65, 0));
    this.follow.reset();
    this.shotPoints = 0;
    this.shotHits = 0;
    this.shotSettleTimer = 0;
    this.audio.cannonBoom();
    this.shake.kick(0.32);
    this.fx.cannonExplosion(new THREE.Vector3(0, 1.6, -1.2), 0.7);
  }

  onCanvasPointer(event: PointerEvent): boolean {
    if (!event.shiftKey) return false;
    const nx = (event.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
    const ny = 1 - event.clientY / Math.max(1, window.innerHeight);
    this.onShot({
      speed: clamp(0.45 + ny * 0.45, 0.3, 0.95),
      direction: clamp(nx * 0.6, -0.7, 0.7),
      loft: clamp(0.08 + ny * 0.32, 0.06, 0.48),
      ballSpeedMs: 24 + ny * 28,
      launchAngle: 0.09 + ny * 0.22,
      side: nx < -0.1 ? "left" : nx > 0.1 ? "right" : "straight",
      source: "keyboard",
      at: performance.now(),
    });
    return true;
  }

  private detonateTarget(target: LivePirateTarget): void {
    if (!target.intact) return;
    target.intact = false;
    target.mesh.visible = false;
    this.shotHits += 1;
    this.shotPoints += target.def.points;

    const pos = new THREE.Vector3(target.def.x, 1.2, target.def.z);
    if (target.def.kind === "chest") {
      this.audio.treasureOpen();
      this.fx.goldCoinFountain(pos, 42);
      this.fx.confettiBurst(pos, 34, 1.2);
      this.hud.showCallout(L(`💰 PIRATSKATT SÄNKT! +${target.def.points}`, `💰 PIRATE TREASURE CLAIMED! +${target.def.points}`));
    } else if (target.def.kind === "barrel") {
      // Trigger cascading chain reaction across nearby barrels!
      const barrels = this.targets.filter((t) => t.def.kind === "barrel");
      const barrelCoords = barrels.map((b) => ({ x: b.def.x, z: b.def.z, intact: b === target ? true : b.intact }));
      const startIdx = barrels.indexOf(target);
      const chain = resolveBarrelChain(startIdx, barrelCoords, 13.5);
      chain.forEach((bIdx, order) => {
        const b = barrels[bIdx];
        if (b !== target && b.intact) {
          b.intact = false;
          b.mesh.visible = false;
          this.shotHits += 1;
          this.shotPoints += b.def.points + order * 60;
        }
        const bp = new THREE.Vector3(b.def.x, 1.2, b.def.z);
        this.audio.barrelChainBoom(order);
        this.fx.cannonExplosion(bp, 1.25);
      });
      this.shake.kick(0.5);
      if (chain.length > 1) {
        this.hud.showCallout(L(`💥 TUNN-KEDJEREAKTION ×${chain.length}!`, `💥 BARREL CHAIN REACTION ×${chain.length}!`), 2600);
      } else {
        this.hud.showCallout(L(`💥 KRUTTUNNA SPRÄNGD! +${target.def.points}`, `💥 RUM BARREL BLASTED! +${target.def.points}`));
      }
    } else if (target.def.kind === "kraken") {
      this.audio.barrelChainBoom(1);
      this.fx.waterPlume(pos, 1.5);
      this.fx.confettiBurst(pos, 26, 1.0);
      this.hud.showCallout(L(`🐙 KRAKEN TRÄFFAD! +${target.def.points}`, `🐙 KRAKEN SPLASHED! +${target.def.points}`));
    } else {
      this.audio.waterSkip();
      this.fx.waterPlume(pos, 1.3);
      this.hud.showCallout(L(`🦆 FULLTRÄFF I VIKEN! +${target.def.points}`, `🦆 COVE DIRECT HIT! +${target.def.points}`));
    }
  }

  private finishShot(): void {
    const skips = this.ball?.waterSkips ?? 0;
    if (skips > 0) {
      this.shotPoints += skips * 50;
    }
    const destroyedCount = this.targets.filter((t) => !t.intact).length;
    const stars = destroyedCount >= 3 || this.shotPoints >= 600 ? 3 : destroyedCount >= 2 || this.shotPoints >= 280 ? 2 : 1;
    const cleared = destroyedCount >= Math.min(2, this.targets.length);

    const res = recordFantasyShot(this.session, {
      points: this.shotPoints,
      starsEarned: stars,
      holeCleared: cleared,
      hitSomething: this.shotHits > 0 || skips > 0,
    });
    this.hud.sync(this.session);
    if (res.turnChanged) this.hud.showTurnBanner(this.session);
    this.ball = null;
  }

  update(dt: number): void {
    const step = Math.min(dt, 0.05);
    this.time += step;

    if (this.waterTexMap) {
      this.waterTexMap.offset.y -= step * 0.14;
      this.waterTexMap.offset.x += Math.sin(this.time * 0.4) * step * 0.04;
    }

    for (const t of this.targets) {
      if (!t.intact) continue;
      if (t.def.kind === "kraken") {
        t.mesh.position.y = Math.sin(this.time * 2.4 + t.phase) * 0.9;
        t.mesh.rotation.y = Math.sin(this.time * 1.4 + t.phase) * 0.35;
      } else {
        t.mesh.position.y = Math.sin(this.time * 2.2 + t.phase) * 0.22;
        t.mesh.rotation.z = Math.cos(this.time * 1.8 + t.phase) * 0.07;
      }
    }

    if (this.ball && this.ball.active) {
      const kids = isKidsMode();
      const hitScale = kids ? 1.38 : 1.0;
      const substeps = 3;
      const subDt = step / substeps;

      for (let s = 0; s < substeps; s++) {
        if (!this.ball.active) break;
        const ev = stepFantasyBall(this.ball, subDt, {
          gravityScale: 0.94,
          waterSurfaceY: 0,
          maxWaterSkips: kids ? 6 : 4,
        });

        if (ev.waterSkipped) {
          this.audio.waterSkip();
          this.fx.waterPlume(new THREE.Vector3(this.ball.pos.x, 0.1, this.ball.pos.z), 0.9);
          this.hud.showCallout(L(`🌊 VATTENSTUDS ×${this.ball.waterSkips}! +50`, `🌊 WATER SKIP ×${this.ball.waterSkips}! +50`), 1400);
        } else if (ev.sankInWater) {
          this.audio.waterSkip();
          this.fx.waterPlume(new THREE.Vector3(this.ball.pos.x, 0.1, this.ball.pos.z), 1.3);
        }

        for (const t of this.targets) {
          if (!t.intact) continue;
          const d = Math.hypot(this.ball.pos.x - t.def.x, this.ball.pos.z - t.def.z);
          if (d < t.def.radius * hitScale && this.ball.pos.y < 5.5) {
            this.detonateTarget(t);
          }
        }

        if (this.ball.pos.z < -118 || Math.abs(this.ball.pos.x) > 58 || this.ball.flightTime > 8.5) {
          this.ball.active = false;
        }
      }

      this.cannonballMesh.position.set(this.ball.pos.x, Math.max(0.1, this.ball.pos.y), this.ball.pos.z);
      this.trailPoints.push(this.cannonballMesh.position.clone());
      if (this.trailPoints.length > 90) this.trailPoints.shift();
      this.trailLine.geometry.dispose(); this.trailLine.geometry = new THREE.BufferGeometry().setFromPoints(this.trailPoints);
      this.follow.step(step, Math.hypot(this.ball.pos.x, this.ball.pos.z));
    } else if (this.ball && !this.ball.active) {
      this.shotSettleTimer += step;
      if (this.shotSettleTimer > 1.2) this.finishShot();
    }

    const teePos = new THREE.Vector3(0, 5.8, 10.2);
    const teeLook = new THREE.Vector3(0, 1.5, -36);
    if (this.ball) {
      const b = this.follow.blend;
      const followPos = new THREE.Vector3(this.ball.pos.x * 0.6, Math.max(4.8, this.ball.pos.y + 4.2), this.ball.pos.z + 14);
      this.camera.position.lerp(teePos.clone().lerp(followPos, b), 1 - Math.exp(-5.4 * step));
      this.camera.lookAt(teeLook.clone().lerp(new THREE.Vector3(this.ball.pos.x, Math.max(1.2, this.ball.pos.y), this.ball.pos.z - 8), Math.max(0.35, b)));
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
