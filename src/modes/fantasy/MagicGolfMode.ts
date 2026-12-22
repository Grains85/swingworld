import * as THREE from "three";
import { L } from "../../i18n/index";
import type { GameAudio } from "../../core/audio";
import type { BallReadyEvent, ShotEvent, ShotImpactEvent } from "../../core/events";
import { clamp, damp } from "../../core/events";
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
  applyMushroomTrampoline,
  computeFantasyLaunch,
  createFantasyBall,
  stepFantasyBall,
  type FantasyBallState,
} from "./fantasyPhysics";
import {
  getFairyCobbleTextures,
  getFairyGrassTextures,
  getMushroomCapTextures,
  getRainbowBridgeTextures,
  getTreasureWoodTextures,
} from "./fantasyTextures";

type MagicHoleConfig = FantasyHoleMeta & {
  chestPos: [number, number]; // x, z
  mushrooms: [number, number, number, string][]; // x, z, radius, color
  rainbows: [number, number, number, number][]; // x, z, width, length
  hasDragon?: boolean;
  hasUnicorns?: boolean;
  hasWaterfall?: boolean;
  hasWindmill?: boolean;
  hasTreehouse?: boolean;
  hasCastle?: boolean;
  starRings?: [number, number, number][]; // x, y, z
};

export const MAGIC_GOLF_HOLES: MagicHoleConfig[] = [
  {
    nameSv: "Svampängen",
    nameEn: "Mushroom Meadow",
    tipSv: "Studsa på jättesvamparna för extra kraft mot skattkistan!",
    tipEn: "Bounce off the giant mushrooms for extra power toward the treasure chest!",
    distanceM: 35,
    chestPos: [0, -35],
    mushrooms: [[-4.5, -16, 2.3, "#ef4444"], [4.5, -18, 2.3, "#ec4899"], [0, -24, 2.1, "#f59e0b"]],
    rainbows: [],
    hasUnicorns: true,
  },
  {
    nameSv: "Regnbågsbron",
    nameEn: "Rainbow Crossing",
    tipSv: "Rulla över regnbågsbron för turbo-boost hela vägen till skatten!",
    tipEn: "Roll onto the rainbow bridge for a turbo boost all the way to the treasure!",
    distanceM: 48,
    chestPos: [0, -48],
    mushrooms: [[-6, -30, 2.2, "#ec4899"], [6, -30, 2.2, "#ef4444"]],
    rainbows: [[0, -20, 6.2, 16]],
  },
  {
    nameSv: "Drakgrottan",
    nameEn: "Sleeping Dragon Cave",
    tipSv: "Skjut förbi den snälla draken och väck kristallglittret!",
    tipEn: "Shoot past the friendly sleeping dragon to wake the crystal sparkles!",
    distanceM: 52,
    chestPos: [2.5, -52],
    mushrooms: [[-3.5, -22, 2.3, "#a855f7"], [3.5, -34, 2.2, "#ef4444"]],
    rainbows: [[0, -14, 5.4, 10]],
    hasDragon: true,
  },
  {
    nameSv: "Enhörningsgläntan",
    nameEn: "Unicorn Glade",
    tipSv: "Passera enhörningarna för glittrande bonuspoäng på väg till kistan!",
    tipEn: "Pass near the unicorns for sparkling bonus points on your way to the chest!",
    distanceM: 44,
    chestPos: [-2, -44],
    mushrooms: [[3, -18, 2.1, "#ec4899"], [-4.5, -29, 2.2, "#f59e0b"]],
    rainbows: [[0, -24, 5.2, 11]],
    hasUnicorns: true,
  },
  {
    nameSv: "Kristallfallet",
    nameEn: "Crystal Waterfall",
    tipSv: "Använd svamparna för att hoppa över bäcken mot kristallskatten!",
    tipEn: "Use the mushrooms to leap across the stream toward the crystal treasure!",
    distanceM: 58,
    chestPos: [0, -58],
    mushrooms: [[0, -22, 2.5, "#ef4444"], [-5.5, -38, 2.2, "#a855f7"], [5.5, -38, 2.2, "#ec4899"]],
    rainbows: [[0, -34, 5.6, 12]],
    hasWaterfall: true,
  },
  {
    nameSv: "Förtrollade Väderkvarnen",
    nameEn: "Enchanted Windmill",
    tipSv: "Tajma väderkvarnens vingar eller studsa runt på sidan!",
    tipEn: "Time the spinning windmill sails or bounce around the sides!",
    distanceM: 50,
    chestPos: [0, -50],
    mushrooms: [[-6.5, -24, 2.3, "#f59e0b"], [6.5, -24, 2.3, "#ef4444"]],
    rainbows: [[-5.5, -36, 4.4, 11], [5.5, -36, 4.4, 11]],
    hasWindmill: true,
  },
  {
    nameSv: "Älvornas Trädkoja",
    nameEn: "Fairy Treehouse",
    tipSv: "Flyg genom stjärnringarna upp mot älvornas magiska skatt!",
    tipEn: "Fly through the star rings toward the fairies' magical treasure!",
    distanceM: 62,
    chestPos: [1.5, -62],
    mushrooms: [[0, -18, 2.4, "#ec4899"], [-4, -40, 2.3, "#a855f7"]],
    rainbows: [[0, -30, 5.5, 13]],
    hasTreehouse: true,
    starRings: [[0, 6.5, -28], [1, 7.5, -46]],
  },
  {
    nameSv: "Stjärnljusbron",
    nameEn: "Starlight Bridge",
    tipSv: "Kedja dubbla regnbågsboostar genom stjärnringarna!",
    tipEn: "Chain double rainbow boosts straight through the star rings!",
    distanceM: 68,
    chestPos: [0, -68],
    mushrooms: [[-5.5, -36, 2.3, "#ef4444"], [5.5, -36, 2.3, "#f59e0b"]],
    rainbows: [[0, -18, 5.8, 14], [0, -44, 5.8, 14]],
    starRings: [[0, 6, -32], [0, 7, -54]],
    hasUnicorns: true,
  },
  {
    nameSv: "Stora Drakskatten",
    nameEn: "Grand Dragon Treasury",
    tipSv: "Finalhålet! Studsa, boosta och öppna den gyllene drakskatten!",
    tipEn: "The grand finale! Bounce, boost, and unlock the golden dragon treasury!",
    distanceM: 74,
    chestPos: [0, -74],
    mushrooms: [[0, -20, 2.6, "#ef4444"], [-5.5, -40, 2.4, "#ec4899"], [5.5, -40, 2.4, "#a855f7"]],
    rainbows: [[0, -32, 6.4, 14], [0, -54, 5.8, 12]],
    hasDragon: true,
    hasCastle: true,
    starRings: [[0, 7, -48]],
  },
];

const THEME: FantasyWorldTheme = {
  worldClass: "fantasy-magic",
  badgeEmoji: "🍄",
  titleSv: "Magiska Äventyrsgolfen",
  titleEn: "Magical Adventure Golf",
  accent: "#facc15",
  accentSoft: "rgba(250, 204, 21, 0.32)",
  bgTint: "#1a2e22",
};

type MushroomObj = {
  x: number;
  z: number;
  radius: number;
  mesh: THREE.Group;
  squish: number;
  cooldown: number;
};

type RainbowObj = {
  x: number;
  z: number;
  w: number;
  len: number;
  cooldown: number;
};

type StarRingObj = {
  pos: THREE.Vector3;
  mesh: THREE.Mesh;
  hit: boolean;
};

export class MagicGolfMode implements GameMode {
  readonly id = "magic-golf" as const;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.2, 420);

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

  private readonly holeGroup = new THREE.Group();
  private readonly ballMesh = createGolfBall(0.24);
  private readonly trailPoints: THREE.Vector3[] = [];
  private readonly trailLine: THREE.Line;
  private readonly trailMat = new THREE.LineBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.88 });

  private session: FantasySession;
  private readonly hud: FantasyHud;

  private ball: FantasyBallState | null = null;
  private shotPoints = 0;
  private shotHitSomething = false;
  private shotHoled = false;
  private shotSettleTimer = 0;
  private time = 0;

  private mushrooms: MushroomObj[] = [];
  private rainbows: RainbowObj[] = [];
  private starRings: StarRingObj[] = [];
  private chestPos = new THREE.Vector3(0, 0, -35);
  private chestLid: THREE.Object3D | null = null;
  private chestOpenProgress = 0;
  private windmillBlades: THREE.Object3D | null = null;
  private dragonGroup: THREE.Object3D | null = null;
  private unicorns: THREE.Object3D[] = [];
  private butterflies: { mesh: THREE.Object3D; base: THREE.Vector3; phase: number }[] = [];
  private unicornBonusAwarded = false;
  private dragonBonusAwarded = false;

  constructor(audio: GameAudio, ctx: ModeContext) {
    this.audio = audio;
    this.ctx = ctx;

    this.scene.background = new THREE.Color(0x88d4ff);
    this.scene.fog = new THREE.FogExp2(0xa7e8ff, 0.0046);

    this.aaa = createAaaSceneHandle(this.scene, "blocks-fantasy");
    this.fx = new FantasyFxSystem(this.scene);

    // Warm golden fairytale lighting
    const hemi = new THREE.HemisphereLight(0xfffbeb, 0x2f855a, 0.95);
    this.scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xfff4d6, 2.2);
    sun.position.set(28, 46, 22);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -45;
    sun.shadow.camera.right = 45;
    sun.shadow.camera.top = 45;
    sun.shadow.camera.bottom = -85;
    this.scene.add(sun);

    this.buildStaticFairytaleBackdrop();
    this.scene.add(this.holeGroup);

    this.ballMesh.position.set(0, 0.24, 0);
    this.scene.add(this.ballMesh);

    const trailGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0.24, 0)]);
    this.trailLine = new THREE.Line(trailGeo, this.trailMat);
    this.scene.add(this.trailLine);

    this.session = createFantasySession(1, MAGIC_GOLF_HOLES.length);
    this.hud = new FantasyHud(THEME, MAGIC_GOLF_HOLES, {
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

    this.camera.position.set(0, 5.2, 10.5);
    this.camera.lookAt(0, 1.8, -22);
  }

  private buildStaticFairytaleBackdrop(): void {
    const grassTex = getFairyGrassTextures(16, 24);
    const groundMat = new THREE.MeshStandardMaterial({
      color: grassTex ? 0xffffff : 0x3ca55c,
      map: grassTex?.map ?? null,
      bumpMap: grassTex?.bumpMap ?? null,
      bumpScale: 0.14,
      roughness: 0.85,
    });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(240, 260), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, 0, -55);
    ground.receiveShadow = true;
    this.scene.add(ground);

    // Fairy cobblestone tee mat
    const cobbleTex = getFairyCobbleTextures(2, 2);
    const teeMat = new THREE.MeshStandardMaterial({
      color: cobbleTex ? 0xffffff : 0xd6d3d1,
      map: cobbleTex?.map ?? null,
      bumpMap: cobbleTex?.bumpMap ?? null,
      bumpScale: 0.18,
      roughness: 0.72,
    });
    const tee = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.14, 4.4), teeMat);
    tee.position.set(0, 0.05, 0);
    tee.receiveShadow = true;
    this.scene.add(tee);

    // Rolling pastel hills & enchanted pine/blossom trees framing the horizon
    const hillColors = [0x4ade80, 0x22c55e, 0x34d399, 0x16a34a];
    for (let i = 0; i < 16; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const x = side * (24 + (i % 4) * 14);
      const z = -10 - i * 8.5;
      const r = 10 + (i % 3) * 6;
      const hill = new THREE.Mesh(
        new THREE.SphereGeometry(r, 18, 12),
        new THREE.MeshStandardMaterial({ color: hillColors[i % hillColors.length], roughness: 0.9 }),
      );
      hill.scale.set(1.4, 0.55, 1.2);
      hill.position.set(x, -r * 0.25, z);
      hill.receiveShadow = true;
      this.scene.add(hill);

      // Blossom / fairy tree on each hill
      const tree = new THREE.Group();
      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.45, 0.75, 4.6, 8),
        new THREE.MeshStandardMaterial({ color: 0x7c4a26, roughness: 0.9 }),
      );
      trunk.position.y = 2.3;
      const canopyColor = i % 3 === 0 ? 0xf9a8d4 : i % 3 === 1 ? 0x4ade80 : 0xa7f3d0;
      const canopy = new THREE.Mesh(
        new THREE.DodecahedronGeometry(3.2, 1),
        new THREE.MeshStandardMaterial({ color: canopyColor, roughness: 0.75 }),
      );
      canopy.position.y = 5.6;
      canopy.castShadow = true;
      tree.add(trunk, canopy);
      tree.position.set(side * (16 + (i % 3) * 6), 0, -6 - i * 6.8);
      this.scene.add(tree);
    }

    // Fluffy sunlit clouds & giant fairy rainbow arc in the sky
    const cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, emissive: 0xfffbeb, emissiveIntensity: 0.15 });
    for (let i = 0; i < 10; i++) {
      const c = new THREE.Group();
      for (let j = 0; j < 3; j++) {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(3.5 + j * 0.8, 12, 10), cloudMat);
        puff.position.set((j - 1) * 3.4, (j === 1 ? 1.1 : 0), 0);
        c.add(puff);
      }
      c.position.set(-48 + i * 11.5, 28 + (i % 3) * 4, -95 - (i % 4) * 14);
      this.scene.add(c);
    }

    // Giant sky rainbow framing the background
    const rainbowColors = [0xff4d6d, 0xff9e00, 0xffd60a, 0x38b000, 0x00bbf9, 0x8338ec];
    rainbowColors.forEach((col, i) => {
      const arc = new THREE.Mesh(
        new THREE.TorusGeometry(54 - i * 1.6, 0.75, 10, 48, Math.PI),
        new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.48 }),
      );
      arc.position.set(0, -4, -108);
      this.scene.add(arc);
    });
  }

  private clearHole(): void {
    while (this.holeGroup.children.length > 0) {
      this.holeGroup.remove(this.holeGroup.children[0]);
    }
    this.mushrooms = [];
    this.rainbows = [];
    this.starRings = [];
    this.chestLid = null;
    this.chestOpenProgress = 0;
    this.windmillBlades = null;
    this.dragonGroup = null;
    this.unicorns = [];
    this.butterflies = [];
    this.unicornBonusAwarded = false;
    this.dragonBonusAwarded = false;
  }

  private buildMushroom(x: number, z: number, radius: number, color: string): MushroomObj {
    const g = new THREE.Group();
    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.34, radius * 0.48, 1.9, 14),
      new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.7 }),
    );
    stem.position.y = 0.95;
    stem.castShadow = true;

    const capTex = getMushroomCapTextures(color);
    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(radius, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.56),
      new THREE.MeshStandardMaterial({
        color: capTex ? 0xffffff : color,
        map: capTex?.map ?? null,
        bumpMap: capTex?.bumpMap ?? null,
        bumpScale: 0.16,
        roughness: 0.38,
        emissive: new THREE.Color(color),
        emissiveIntensity: 0.14,
      }),
    );
    cap.position.y = 1.45;
    cap.castShadow = true;
    g.add(stem, cap);
    g.position.set(x, 0, z);
    this.holeGroup.add(g);
    return { x, z, radius, mesh: g, squish: 0, cooldown: 0 };
  }

  private buildTreasureChest(x: number, z: number): void {
    this.chestPos.set(x, 0, z);
    const g = new THREE.Group();

    // Glowing golden target ring around the chest
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(2.6, 3.3, 36),
      new THREE.MeshBasicMaterial({ color: 0xfde047, side: THREE.DoubleSide, transparent: true, opacity: 0.75 }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.06;
    g.add(ring);

    const woodTex = getTreasureWoodTextures();
    const chestMat = new THREE.MeshStandardMaterial({
      color: woodTex ? 0xffffff : 0x8c4a22,
      map: woodTex?.map ?? null,
      bumpMap: woodTex?.bumpMap ?? null,
      bumpScale: 0.15,
      roughness: 0.45,
      metalness: 0.25,
    });
    const base = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.5, 2.2), chestMat);
    base.position.y = 0.75;
    base.castShadow = true;
    g.add(base);

    // Gold coin mound inside
    const gold = new THREE.Mesh(
      new THREE.SphereGeometry(1.15, 14, 10),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xf59e0b, emissiveIntensity: 0.55, metalness: 0.85, roughness: 0.2 }),
    );
    gold.scale.set(1.2, 0.55, 0.85);
    gold.position.y = 1.4;
    g.add(gold);

    // Hinged lid
    const lidPivot = new THREE.Group();
    lidPivot.position.set(0, 1.5, -1.1);
    const lid = new THREE.Mesh(
      new THREE.CylinderGeometry(1.1, 1.1, 3.2, 16, 1, false, 0, Math.PI),
      chestMat,
    );
    lid.rotation.z = Math.PI / 2;
    lid.position.set(0, 0, 1.1);
    lid.castShadow = true;
    lidPivot.add(lid);
    g.add(lidPivot);
    this.chestLid = lidPivot;

    // Beacon beam so kids spot the hole instantly on 4x3m screen
    const beacon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 1.4, 14, 16, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false }),
    );
    beacon.position.y = 7.5;
    g.add(beacon);

    g.position.set(x, 0, z);
    this.holeGroup.add(g);
  }

  private buildUnicorn(x: number, z: number, facing: number): void {
    const u = new THREE.Group();
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35 });
    const maneMat = new THREE.MeshStandardMaterial({ color: 0xf472b6, emissive: 0xec4899, emissiveIntensity: 0.25, roughness: 0.4 });
    const hornMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xfde047, emissiveIntensity: 0.6, metalness: 0.7, roughness: 0.2 });

    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.75, 1.7, 8, 14), whiteMat);
    body.rotation.z = Math.PI / 2;
    body.position.y = 1.85;
    body.castShadow = true;
    u.add(body);

    for (const [lx, lz] of [[-0.65, -0.35], [0.65, -0.35], [-0.65, 0.35], [0.65, 0.35]]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.13, 1.5, 8), whiteMat);
      leg.position.set(lx, 0.75, lz);
      u.add(leg);
    }

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.44, 1.35, 10), whiteMat);
    neck.position.set(1.05, 2.55, 0);
    neck.rotation.z = -0.35;
    u.add(neck);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.46, 12, 10), whiteMat);
    head.scale.set(1.3, 0.9, 0.85);
    head.position.set(1.48, 3.1, 0);
    u.add(head);

    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.95, 10), hornMat);
    horn.position.set(1.78, 3.65, 0);
    horn.rotation.z = -0.55;
    u.add(horn);

    const mane = new THREE.Mesh(new THREE.BoxGeometry(0.32, 1.25, 0.25), maneMat);
    mane.position.set(0.8, 2.65, 0);
    mane.rotation.z = -0.35;
    u.add(mane);

    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.28, 1.2, 8), maneMat);
    tail.position.set(-1.35, 1.65, 0);
    tail.rotation.z = 0.65;
    u.add(tail);

    u.position.set(x, 0, z);
    u.rotation.y = facing;
    this.holeGroup.add(u);
    this.unicorns.push(u);
  }

  private buildFriendlyDragon(x: number, z: number): void {
    const d = new THREE.Group();
    const scaleMat = new THREE.MeshStandardMaterial({ color: 0x10b981, roughness: 0.42, metalness: 0.12 });
    const bellyMat = new THREE.MeshStandardMaterial({ color: 0xfde047, roughness: 0.55 });
    const wingMat = new THREE.MeshStandardMaterial({ color: 0x059669, roughness: 0.5, side: THREE.DoubleSide });

    const body = new THREE.Mesh(new THREE.SphereGeometry(2.4, 16, 14), scaleMat);
    body.scale.set(1.4, 0.85, 1.0);
    body.position.y = 1.8;
    body.castShadow = true;
    d.add(body);

    const belly = new THREE.Mesh(new THREE.SphereGeometry(1.9, 14, 12), bellyMat);
    belly.scale.set(1.2, 0.6, 0.9);
    belly.position.set(0.2, 1.4, 0.5);
    d.add(belly);

    const head = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.3, 1.4), scaleMat);
    head.position.set(3.2, 2.7, 0.3);
    d.add(head);

    // Friendly glowing eyes & crystal
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    for (const ez of [-0.35, 0.35]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 8), eyeMat);
      eye.position.set(4.0, 2.95, 0.3 + ez);
      d.add(eye);
    }

    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.ConeGeometry(2.2, 3.6, 4), wingMat);
      wing.position.set(0, 3.4, side * 2.2);
      wing.rotation.x = side * 0.7;
      wing.rotation.z = -0.35;
      d.add(wing);
    }

    // Glowing crystal orb beside dragon
    const crystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(1.1, 0),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 0.85, roughness: 0.15 }),
    );
    crystal.position.set(4.5, 1.3, 1.8);
    d.add(crystal);

    d.position.set(x, 0, z);
    d.rotation.y = -0.45;
    this.holeGroup.add(d);
    this.dragonGroup = d;
  }

  private buildWindmill(z: number): void {
    const g = new THREE.Group();
    const tower = new THREE.Mesh(
      new THREE.CylinderGeometry(1.6, 2.5, 9.5, 12),
      new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.7 }),
    );
    tower.position.y = 4.75;
    tower.castShadow = true;
    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(2.3, 3.2, 12),
      new THREE.MeshStandardMaterial({ color: 0xec4899, roughness: 0.45 }),
    );
    roof.position.y = 11.0;
    g.add(tower, roof);

    const hub = new THREE.Group();
    hub.position.set(0, 7.2, 2.0);
    const sailMat = new THREE.MeshStandardMaterial({ color: 0xfde047, emissive: 0xf59e0b, emissiveIntensity: 0.15, roughness: 0.45 });
    for (let i = 0; i < 4; i++) {
      const sail = new THREE.Mesh(new THREE.BoxGeometry(0.95, 5.4, 0.16), sailMat);
      sail.position.y = 2.7;
      const arm = new THREE.Group();
      arm.rotation.z = (i * Math.PI) / 2;
      arm.add(sail);
      hub.add(arm);
    }
    g.add(hub);
    this.windmillBlades = hub;
    g.position.set(0, 0, z);
    this.holeGroup.add(g);
  }

  private loadHole(index: number): void {
    const holeIdx = selectFantasyHole(this.session, index);
    const cfg = MAGIC_GOLF_HOLES[holeIdx];
    this.clearHole();

    // Fairway path leading to chest
    const cobbleTex = getFairyCobbleTextures(3, Math.max(6, Math.round(cfg.distanceM / 6)));
    const fairway = new THREE.Mesh(
      new THREE.PlaneGeometry(14, cfg.distanceM + 8),
      new THREE.MeshStandardMaterial({
        color: cobbleTex ? 0xd9f99d : 0x4ade80,
        map: cobbleTex?.map ?? null,
        bumpMap: cobbleTex?.bumpMap ?? null,
        bumpScale: 0.08,
        roughness: 0.78,
      }),
    );
    fairway.rotation.x = -Math.PI / 2;
    fairway.position.set(cfg.chestPos[0] * 0.4, 0.02, -cfg.distanceM * 0.5);
    fairway.receiveShadow = true;
    this.holeGroup.add(fairway);

    // Mushrooms
    for (const [mx, mz, mr, mc] of cfg.mushrooms) {
      this.mushrooms.push(this.buildMushroom(mx, mz, mr, mc));
    }

    // Rainbow boost pads
    const rbTex = getRainbowBridgeTextures();
    for (const [rx, rz, rw, rl] of cfg.rainbows) {
      const pad = new THREE.Mesh(
        new THREE.BoxGeometry(rw, 0.16, rl),
        new THREE.MeshStandardMaterial({
          color: rbTex ? 0xffffff : 0x38bdf8,
          map: rbTex?.map ?? null,
          bumpMap: rbTex?.bumpMap ?? null,
          bumpScale: 0.12,
          emissive: 0xffffff,
          emissiveIntensity: 0.18,
          roughness: 0.25,
        }),
      );
      pad.position.set(rx, 0.1, rz);
      this.holeGroup.add(pad);
      this.rainbows.push({ x: rx, z: rz, w: rw, len: rl, cooldown: 0 });
    }

    // Star rings
    for (const [sx, sy, sz] of cfg.starRings ?? []) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(2.8, 0.26, 12, 32),
        new THREE.MeshStandardMaterial({ color: 0xfde047, emissive: 0xfacc15, emissiveIntensity: 0.75, metalness: 0.6, roughness: 0.2 }),
      );
      ring.position.set(sx, sy, sz);
      this.holeGroup.add(ring);
      this.starRings.push({ pos: new THREE.Vector3(sx, sy, sz), mesh: ring, hit: false });
    }

    if (cfg.hasUnicorns) {
      this.buildUnicorn(-9.5, -cfg.distanceM * 0.45, 0.85);
      this.buildUnicorn(9.5, -cfg.distanceM * 0.62, -2.25);
    }
    if (cfg.hasDragon) {
      this.buildFriendlyDragon(-8.5, -cfg.distanceM * 0.55);
    }
    if (cfg.hasWindmill) {
      this.buildWindmill(-27);
    }
    if (cfg.hasWaterfall) {
      const wf = new THREE.Mesh(
        new THREE.BoxGeometry(16, 14, 1.5),
        new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 0.45, transparent: true, opacity: 0.78 }),
      );
      wf.position.set(0, 7, -cfg.distanceM - 10);
      this.holeGroup.add(wf);
    }
    if (cfg.hasTreehouse) {
      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(2.4, 3.2, 14, 12),
        new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9 }),
      );
      trunk.position.set(11, 7, -cfg.distanceM + 4);
      const house = new THREE.Mesh(
        new THREE.BoxGeometry(6.5, 4.2, 5.2),
        new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 0.22 }),
      );
      house.position.set(11, 13.5, -cfg.distanceM + 4);
      this.holeGroup.add(trunk, house);
    }
    if (cfg.hasCastle) {
      const wallMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.6 });
      const spireMat = new THREE.MeshStandardMaterial({ color: 0x8b5cf6, roughness: 0.35 });
      for (const sx of [-11, 11]) {
        const tower = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.5, 16, 12), wallMat);
        tower.position.set(sx, 8, -cfg.distanceM - 8);
        const spire = new THREE.Mesh(new THREE.ConeGeometry(2.9, 5.5, 12), spireMat);
        spire.position.set(sx, 18.5, -cfg.distanceM - 8);
        this.holeGroup.add(tower, spire);
      }
    }

    // Glowing fluttering butterflies around the meadow
    const bfColors = [0xf472b6, 0x38bdf8, 0xfacc15, 0xa855f7];
    for (let i = 0; i < 8; i++) {
      const bf = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.32, 0),
        new THREE.MeshBasicMaterial({ color: bfColors[i % bfColors.length] }),
      );
      const base = new THREE.Vector3((i % 2 === 0 ? -1 : 1) * (5 + (i % 4) * 2.5), 2.5 + (i % 3) * 1.4, -10 - i * 6);
      bf.position.copy(base);
      this.holeGroup.add(bf);
      this.butterflies.push({ mesh: bf, base, phase: i * 1.3 });
    }

    this.buildTreasureChest(cfg.chestPos[0], cfg.chestPos[1]);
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
    this.shotHitSomething = false;
    this.shotHoled = false;
    this.shotSettleTimer = 0;
  }

  private nextHole(): void {
    const res = advanceFantasyHole(this.session);
    if (res.finished) {
      this.audio.podiumFanfare();
      this.fx.confettiBurst(new THREE.Vector3(0, 3, -12), 70, 1.5);
      this.hud.sync(this.session);
    } else {
      this.loadHole(res.hole);
      this.hud.showTurnBanner(this.session);
    }
  }

  start(): void {
    this.loadHole(0);
    this.audio.fairyChime();
  }

  restart(): void {
    this.session = createFantasySession(this.session.players.length, MAGIC_GOLF_HOLES.length);
    this.loadHole(0);
    this.audio.fairyChime();
  }

  onBallReady(_event: BallReadyEvent): void {
    if (!this.ball) this.resetBallToTee();
  }

  onImpact(_event: ShotImpactEvent): void {
    this.audio.fairyChime();
  }

  onShot(event: ShotEvent): void {
    if (this.session.roundFinished) return;
    const raw = launchFromShot(event);
    const kids = isKidsMode();
    const launch = computeFantasyLaunch(raw.ballSpeedMs, raw.launchAngle, raw.direction, kids, 0.85);
    this.ball = createFantasyBall({ x: 0, y: 0.28, z: 0 }, launch.speedMs, launch.launchAngleRad, launch.directionRad, 0.24);
    this.trailPoints.length = 0;
    this.trailPoints.push(new THREE.Vector3(0, 0.28, 0));
    this.follow.reset();
    this.shotPoints = 0;
    this.shotHitSomething = false;
    this.shotHoled = false;
    this.shotSettleTimer = 0;
    this.unicornBonusAwarded = false;
    this.dragonBonusAwarded = false;
    this.audio.hit(0.85);
    this.fx.magicSparkles(new THREE.Vector3(0, 0.4, 0), 0xfef08a, 14);
  }

  onCanvasPointer(event: PointerEvent): boolean {
    if (!event.shiftKey) return false;
    const nx = (event.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
    const ny = 1 - event.clientY / Math.max(1, window.innerHeight);
    this.onShot({
      speed: clamp(0.45 + ny * 0.45, 0.3, 0.95),
      direction: clamp(nx * 0.6, -0.7, 0.7),
      loft: clamp(0.2 + ny * 0.45, 0.1, 0.75),
      ballSpeedMs: 22 + ny * 26,
      launchAngle: 0.18 + ny * 0.3,
      side: nx < -0.1 ? "left" : nx > 0.1 ? "right" : "straight",
      source: "keyboard",
      at: performance.now(),
    });
    return true;
  }

  private finishShot(): void {
    const kids = isKidsMode();
    const distToChest = this.ball
      ? Math.hypot(this.ball.pos.x - this.chestPos.x, this.ball.pos.z - this.chestPos.z)
      : 99;

    // Proximity points even if not directly holed so kids ALWAYS feel rewarded!
    let stars = 0;
    if (this.shotHoled) {
      stars = 3;
    } else if (distToChest < (kids ? 9.5 : 5.5)) {
      this.shotPoints += 180;
      stars = 2;
      this.hud.showCallout(L("✨ NÄRA SKATTEN! +180", "✨ SO CLOSE TO THE TREASURE! +180"));
    } else if (distToChest < (kids ? 18 : 11)) {
      this.shotPoints += 90;
      stars = 1;
    } else if (this.shotPoints > 0) {
      stars = 1;
    }

    const res = recordFantasyShot(this.session, {
      points: this.shotPoints,
      starsEarned: stars,
      holeCleared: this.shotHoled,
      hitSomething: this.shotHitSomething || stars > 0,
    });
    this.hud.sync(this.session);
    if (res.turnChanged) {
      this.hud.showTurnBanner(this.session);
    }
    this.ball = null;
  }

  update(dt: number): void {
    const step = Math.min(dt, 0.05);
    this.time += step;

    // Animate fairy world props
    if (this.windmillBlades) this.windmillBlades.rotation.z -= step * 1.15;
    if (this.dragonGroup) {
      this.dragonGroup.scale.y = 1 + Math.sin(this.time * 2.2) * 0.04;
    }
    this.unicorns.forEach((u, i) => {
      u.position.y = Math.abs(Math.sin(this.time * 2.5 + i)) * 0.32;
    });
    for (const bf of this.butterflies) {
      bf.mesh.position.x = bf.base.x + Math.sin(this.time * 2.4 + bf.phase) * 1.6;
      bf.mesh.position.y = bf.base.y + Math.cos(this.time * 3.1 + bf.phase) * 0.7;
      bf.mesh.rotation.y += step * 4;
    }
    if (this.chestLid && this.chestOpenProgress > 0) {
      this.chestLid.rotation.x = damp(this.chestLid.rotation.x, -1.35 * this.chestOpenProgress, 6, step);
    }

    for (const m of this.mushrooms) {
      if (m.cooldown > 0) m.cooldown -= step;
      if (m.squish > 0) {
        m.squish = Math.max(0, m.squish - step * 3.5);
        const s = 1 + Math.sin(m.squish * Math.PI) * 0.25;
        m.mesh.scale.set(s, 1 / s, s);
      } else {
        m.mesh.scale.set(1, 1, 1);
      }
    }
    for (const r of this.rainbows) {
      if (r.cooldown > 0) r.cooldown -= step;
    }

    // Step ball physics
    if (this.ball && this.ball.active) {
      const substeps = 3;
      const subDt = step / substeps;
      const kids = isKidsMode();

      for (let s = 0; s < substeps; s++) {
        if (!this.ball.active) break;
        const ev = stepFantasyBall(this.ball, subDt, {
          gravityScale: 0.92,
          restitution: 0.52,
          rollingFriction: 0.985,
        });
        if (ev.bouncedGround) {
          this.fx.magicSparkles(new THREE.Vector3(this.ball.pos.x, 0.25, this.ball.pos.z), 0x86efac, 6);
        }

        // Mushroom trampoline bounce!
        for (const m of this.mushrooms) {
          if (m.cooldown > 0) continue;
          const d = Math.hypot(this.ball.pos.x - m.x, this.ball.pos.z - m.z);
          if (d < m.radius + 0.65 && this.ball.pos.y < 3.4) {
            applyMushroomTrampoline(this.ball, kids ? 1.32 : 1.2, kids ? 14.5 : 13.0);
            m.squish = 1;
            m.cooldown = 0.45;
            this.shotPoints += 150;
            this.shotHitSomething = true;
            this.audio.mushroomBoing();
            this.shake.kick(0.22);
            this.fx.magicSparkles(new THREE.Vector3(m.x, 2.2, m.z), 0xf472b6, 20);
            this.hud.showCallout(L("🍄 SVAMP-STUDS! +150", "🍄 MUSHROOM BOUNCE! +150"));
          }
        }

        // Rainbow boost pads!
        for (const r of this.rainbows) {
          if (r.cooldown > 0) continue;
          if (
            Math.abs(this.ball.pos.x - r.x) < r.w * 0.55 &&
            Math.abs(this.ball.pos.z - r.z) < r.len * 0.5 &&
            this.ball.pos.y < 2.2
          ) {
            applyBoostPad(this.ball, kids ? 16 : 13, 6.2);
            r.cooldown = 0.6;
            this.shotPoints += 200;
            this.shotHitSomething = true;
            this.audio.rainbowBoost();
            this.fx.confettiBurst(new THREE.Vector3(this.ball.pos.x, 0.8, this.ball.pos.z), 20, 0.8);
            this.hud.showCallout(L("🌈 REGNBÅGS-BOOST! +200", "🌈 RAINBOW BOOST! +200"));
          }
        }

        // Star rings!
        for (const ring of this.starRings) {
          if (ring.hit) continue;
          const d = Math.hypot(this.ball.pos.x - ring.pos.x, this.ball.pos.y - ring.pos.y);
          if (Math.abs(this.ball.pos.z - ring.pos.z) < 2.2 && d < (kids ? 4.2 : 3.1)) {
            ring.hit = true;
            this.shotPoints += 300;
            this.shotHitSomething = true;
            this.audio.fairyChime();
            this.fx.magicSparkles(ring.pos, 0xfde047, 28);
            this.hud.showCallout(L("⭐ STJÄRNRING! +300", "⭐ STAR RING! +300"));
          }
        }

        // Unicorn proximity delight!
        if (!this.unicornBonusAwarded && this.unicorns.length > 0) {
          for (const u of this.unicorns) {
            const d = Math.hypot(this.ball.pos.x - u.position.x, this.ball.pos.z - u.position.z);
            if (d < 8.5) {
              this.unicornBonusAwarded = true;
              this.shotPoints += 120;
              this.shotHitSomething = true;
              this.audio.fairyChime();
              this.fx.heartBurst(u.position, 18);
              this.hud.showCallout(L("🦄 ENHÖRNINGSBONUS! +120", "🦄 UNICORN BONUS! +120"));
              break;
            }
          }
        }

        // Dragon sparkle bonus!
        if (!this.dragonBonusAwarded && this.dragonGroup) {
          const d = Math.hypot(this.ball.pos.x - this.dragonGroup.position.x, this.ball.pos.z - this.dragonGroup.position.z);
          if (d < 9.5) {
            this.dragonBonusAwarded = true;
            this.shotPoints += 220;
            this.shotHitSomething = true;
            this.audio.fairyChime();
            this.fx.magicSparkles(this.dragonGroup.position.clone().add(new THREE.Vector3(3, 2, 1)), 0x38bdf8, 28);
            this.hud.showCallout(L("🐉 DRAKGLITTER! +220", "🐉 DRAGON SPARKLE! +220"));
          }
        }

        // Treasure Chest Hole capture!
        const captureR = kids ? 4.4 : 2.8;
        const distChest = Math.hypot(this.ball.pos.x - this.chestPos.x, this.ball.pos.z - this.chestPos.z);
        if (distChest < captureR && this.ball.pos.y < 3.4) {
          this.shotHoled = true;
          this.shotPoints += 500;
          this.shotHitSomething = true;
          this.ball.active = false;
          this.chestOpenProgress = 1;
          this.audio.treasureOpen();
          this.shake.kick(0.35);
          this.fx.goldCoinFountain(this.chestPos, 42);
          this.fx.confettiBurst(this.chestPos, 36, 1.1);
          this.hud.showCallout(L("💰 SKATTKISTAN ÖPPNAD! +500 ★★★", "💰 TREASURE CHEST UNLOCKED! +500 ★★★"), 3000);
          break;
        }

        // Out-of-bounds safety cap
        if (this.ball.pos.z < -115 || Math.abs(this.ball.pos.x) > 55 || this.ball.flightTime > 9.5) {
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
      if (this.shotSettleTimer > 1.25) {
        this.finishShot();
      }
    }

    // Smooth GSPro tee-hold camera
    const teePos = new THREE.Vector3(0, 5.2, 10.5);
    const teeLook = new THREE.Vector3(this.chestPos.x * 0.35, 1.8, this.chestPos.z * 0.65);
    if (this.ball) {
      const b = this.follow.blend;
      const followPos = new THREE.Vector3(
        this.ball.pos.x * 0.65,
        Math.max(4.6, this.ball.pos.y + 4.2),
        this.ball.pos.z + 13.5,
      );
      const targetPos = teePos.clone().lerp(followPos, b);
      this.camera.position.lerp(targetPos, 1 - Math.exp(-5.5 * step));
      const lookTarget = teeLook.clone().lerp(new THREE.Vector3(this.ball.pos.x, Math.max(1.2, this.ball.pos.y), this.ball.pos.z - 6), Math.max(0.35, b));
      this.camera.lookAt(lookTarget);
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
