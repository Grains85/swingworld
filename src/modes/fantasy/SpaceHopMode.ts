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
  applyBumperBounce,
  applyWarpRingBoost,
  computeFantasyLaunch,
  createFantasyBall,
  stepFantasyBall,
  type FantasyBallState,
} from "./fantasyPhysics";
import {
  getAsteroidRockTextures,
  getLunarRegolithTextures,
  getSaturnBandTextures,
} from "./fantasyTextures";

type SpaceHoleConfig = FantasyHoleMeta & {
  craterPos: [number, number]; // x, z
  warpRings: [number, number, number, number][]; // x, y, z, color
  asteroids: [number, number, number, number][]; // x, y, z, radius
  ufos: [number, number, number][]; // x, y, z
};

export const SPACE_HOP_HOLES: SpaceHoleConfig[] = [
  {
    nameSv: "Månkratrarna",
    nameEn: "Lunar Craters",
    tipSv: "Låg gravitation! Även ett mjukt slag flyger jättelångt mot månkratern!",
    tipEn: "Low gravity! Even a gentle swing soars far toward the glowing moon crater!",
    distanceM: 45,
    craterPos: [0, -45],
    warpRings: [[0, 6.5, -24, 0x38bdf8]],
    asteroids: [[-7, 4.5, -32, 2.4], [7, 4.5, -32, 2.4]],
    ufos: [],
  },
  {
    nameSv: "Warp-ringloppet",
    nameEn: "Warp Ring Run",
    tipSv: "Flyg rakt igenom de lysande warp-ringarna för super-combo!",
    tipEn: "Fly straight through the glowing warp rings for a super combo!",
    distanceM: 56,
    craterPos: [0, -56],
    warpRings: [[0, 6.0, -22, 0x38bdf8], [0, 8.5, -38, 0xe879f9]],
    asteroids: [[-8, 5, -30, 2.6], [8, 5, -42, 2.6]],
    ufos: [],
  },
  {
    nameSv: "Asteroid-flipper",
    nameEn: "Asteroid Pinball",
    tipSv: "Studsa mot asteroiderna i rymd-flipper mot månkratern!",
    tipEn: "Ricochet off the bouncy asteroids in cosmic pinball toward the crater!",
    distanceM: 60,
    craterPos: [2, -60],
    warpRings: [[0, 7.0, -28, 0x22d3ee]],
    asteroids: [[-5, 3.8, -26, 2.8], [5, 4.2, -36, 2.8], [-4, 4.5, -46, 2.8]],
    ufos: [],
  },
  {
    nameSv: "UFO-besöket",
    nameEn: "UFO Abduction",
    tipSv: "Träffa de snälla UFO:na för regnbågs-strålar och bonusstjärnor!",
    tipEn: "Hit the friendly hovering UFOs for rainbow tractor beams & bonus stars!",
    distanceM: 64,
    craterPos: [0, -64],
    warpRings: [[0, 7.5, -26, 0xa855f7]],
    asteroids: [[-9, 5, -40, 2.5]],
    ufos: [[-6, 9.5, -38], [6, 10.5, -48]],
  },
  {
    nameSv: "Saturnus-hoppet",
    nameEn: "Saturn Ring Jump",
    tipSv: "Sväva högt under Saturnus ringar genom dubbla warp-portar!",
    tipEn: "Float high beneath Saturn's rings through double warp gates!",
    distanceM: 68,
    craterPos: [-2, -68],
    warpRings: [[0, 7.0, -24, 0xfacc15], [-1, 9.5, -46, 0x38bdf8]],
    asteroids: [[6, 5.5, -34, 2.8], [-7, 5.5, -52, 2.8]],
    ufos: [[0, 11.5, -56]],
  },
  {
    nameSv: "Mars-kanjonen",
    nameEn: "Mars Canyon",
    tipSv: "Segla mellan asteroiderna i Mars-kanjonen!",
    tipEn: "Glide between the canyon asteroids into the glowing Mars crater!",
    distanceM: 72,
    craterPos: [0, -72],
    warpRings: [[0, 6.5, -30, 0xf97316], [0, 8.5, -52, 0xfacc15]],
    asteroids: [[-6, 4.5, -24, 2.7], [6, 4.5, -38, 2.7], [-6, 4.5, -56, 2.7]],
    ufos: [[7, 10.0, -48]],
  },
  {
    nameSv: "Komet-slungan",
    nameEn: "Comet Slingshot",
    tipSv: "Tre warp-ringar i rad ger raketfart över hela månen!",
    tipEn: "Three warp rings in a row give rocket speed across the moon!",
    distanceM: 76,
    craterPos: [0, -76],
    warpRings: [[0, 6.0, -20, 0x38bdf8], [0, 8.0, -38, 0xe879f9], [0, 9.0, -56, 0xfacc15]],
    asteroids: [[-8, 5, -46, 2.5], [8, 5, -46, 2.5]],
    ufos: [],
  },
  {
    nameSv: "Nebulosa-maskhålet",
    nameEn: "Nebula Wormhole",
    tipSv: "Flyg genom nebulosans warp-ringar och vinka till UFO-skvadronen!",
    tipEn: "Soar through the nebula warp rings and greet the UFO squad!",
    distanceM: 80,
    craterPos: [0, -80],
    warpRings: [[0, 7.5, -26, 0xc084fc], [0, 10.0, -50, 0x22d3ee]],
    asteroids: [[-7, 5, -38, 2.8], [7, 5, -60, 2.8]],
    ufos: [[-8, 10.5, -42], [8, 10.5, -58]],
  },
  {
    nameSv: "Galaktisk Supernova",
    nameEn: "Galactic Supernova",
    tipSv: "Rymdfinal! Kedja warp-ringar, asteroider och UFO:n in i Supernova-kratern!",
    tipEn: "Cosmic finale! Chain warp rings, asteroids & UFOs into the Supernova Crater!",
    distanceM: 88,
    craterPos: [0, -88],
    warpRings: [[0, 6.5, -22, 0x38bdf8], [0, 9.0, -44, 0xe879f9], [0, 10.0, -66, 0xfacc15]],
    asteroids: [[-6, 4.5, -32, 2.8], [6, 4.5, -54, 2.8]],
    ufos: [[-8, 11.0, -46], [8, 11.0, -68]],
  },
];

const THEME: FantasyWorldTheme = {
  worldClass: "fantasy-space",
  badgeEmoji: "🚀",
  titleSv: "Rymdhopp",
  titleEn: "Space Hop",
  accent: "#c084fc",
  accentSoft: "rgba(192, 132, 252, 0.36)",
  bgTint: "#0b0f26",
};

type LiveWarpRing = { pos: THREE.Vector3; mesh: THREE.Mesh; hit: boolean; color: number };
type LiveAsteroid = { pos: THREE.Vector3; radius: number; mesh: THREE.Mesh; cooldown: number };
type LiveUfo = { base: THREE.Vector3; mesh: THREE.Group; hit: boolean; phase: number };

export class SpaceHopMode implements GameMode {
  readonly id = "space-hop" as const;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(52, 16 / 9, 0.2, 520);

  private readonly audio: GameAudio;
  private readonly ctx: ModeContext;
  private readonly aaa: AaaSceneHandle;
  private readonly fx: FantasyFxSystem;
  private readonly shake = new CameraShake();
  private readonly follow = new GsproFollowTracker({
    holdSeconds: 0.72,
    rampSeconds: 0.9,
    minDistance: 10,
    fullFollowDistance: 34,
  });

  private readonly stageGroup = new THREE.Group();
  private readonly ballMesh = createGolfBall(0.28);
  private readonly trailPoints: THREE.Vector3[] = [];
  private readonly trailLine: THREE.Line;
  private readonly trailMat = new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.92 });

  private session: FantasySession;
  private readonly hud: FantasyHud;

  private ball: FantasyBallState | null = null;
  private craterPos = new THREE.Vector3(0, 0, -45);
  private moonFlag: THREE.Group | null = null;
  private warpRings: LiveWarpRing[] = [];
  private asteroids: LiveAsteroid[] = [];
  private ufos: LiveUfo[] = [];
  private ringCombo = 0;
  private shotPoints = 0;
  private shotHits = 0;
  private shotHoled = false;
  private shotSettleTimer = 0;
  private time = 0;

  constructor(audio: GameAudio, ctx: ModeContext) {
    this.audio = audio;
    this.ctx = ctx;

    this.scene.background = new THREE.Color(0x070b1e);
    this.scene.fog = new THREE.FogExp2(0x0d1230, 0.0032);

    this.aaa = createAaaSceneHandle(this.scene, "night-train");
    this.fx = new FantasyFxSystem(this.scene);

    const hemi = new THREE.HemisphereLight(0xc4b5fd, 0x1e293b, 0.95);
    this.scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xe0f2fe, 2.2);
    sun.position.set(30, 48, 22);
    sun.castShadow = true;
    this.scene.add(sun);

    this.buildCosmicBackdrop();
    this.scene.add(this.stageGroup);

    // Glowing cosmic golf ball
    this.ballMesh.position.set(0, 0.28, 0);
    this.scene.add(this.ballMesh);

    const trailGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0.28, 0)]);
    this.trailLine = new THREE.Line(trailGeo, this.trailMat);
    this.scene.add(this.trailLine);

    this.session = createFantasySession(1, SPACE_HOP_HOLES.length);
    this.hud = new FantasyHud(THEME, SPACE_HOP_HOLES, {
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

    this.camera.position.set(0, 5.2, 9.6);
    this.camera.lookAt(0, 2.8, -32);
  }

  private buildCosmicBackdrop(): void {
    // Textured lunar crater surface
    const lunarTex = getLunarRegolithTextures(16, 24);
    const moonGround = new THREE.Mesh(
      new THREE.PlaneGeometry(280, 320),
      new THREE.MeshStandardMaterial({
        color: lunarTex ? 0xe2e8f0 : 0x6b7280,
        map: lunarTex?.map ?? null,
        bumpMap: lunarTex?.bumpMap ?? null,
        bumpScale: 0.28,
        roughness: 0.9,
      }),
    );
    moonGround.rotation.x = -Math.PI / 2;
    moonGround.position.set(0, 0, -75);
    moonGround.receiveShadow = true;
    this.scene.add(moonGround);

    // Glowing launch pad at tee
    const teePad = new THREE.Mesh(
      new THREE.CylinderGeometry(2.6, 3.0, 0.22, 24),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.55, metalness: 0.6, roughness: 0.25 }),
    );
    teePad.position.set(0, 0.08, 0);
    this.scene.add(teePad);

    // Jagged lunar crater ridge mountains framing the horizon
    const ridgeMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.92, flatShading: true });
    for (let m = 0; m < 16; m++) {
      const ang = -Math.PI * 0.95 + (m / 15) * Math.PI * 0.9;
      const dist = 122 + (m % 3) * 14;
      const h = 14 + (m % 4) * 7;
      const peak = new THREE.Mesh(new THREE.ConeGeometry(16 + (m % 3) * 6, h, 7), ridgeMat);
      peak.position.set(Math.cos(ang) * dist, h * 0.42, Math.sin(ang) * dist - 30);
      this.scene.add(peak);
    }

    // Giant ringed Saturn & colorful planets in the starry sky!
    const saturnTex = getSaturnBandTextures();
    const saturn = new THREE.Mesh(
      new THREE.SphereGeometry(22, 28, 24),
      new THREE.MeshStandardMaterial({
        color: saturnTex ? 0xffffff : 0xfbbf24,
        map: saturnTex?.map ?? null,
        roughness: 0.6,
      }),
    );
    saturn.position.set(42, 48, -148);
    this.scene.add(saturn);

    const saturnRings = new THREE.Mesh(
      new THREE.RingGeometry(27, 42, 48),
      new THREE.MeshBasicMaterial({ color: 0xfde68a, side: THREE.DoubleSide, transparent: true, opacity: 0.62 }),
    );
    saturnRings.position.copy(saturn.position);
    saturnRings.rotation.x = 1.25;
    saturnRings.rotation.y = 0.28;
    this.scene.add(saturnRings);

    // Neon cyan/purple planet on the left
    const planet2 = new THREE.Mesh(
      new THREE.SphereGeometry(14, 22, 18),
      new THREE.MeshStandardMaterial({ color: 0x8b5cf6, emissive: 0x4c1d95, emissiveIntensity: 0.35, roughness: 0.45 }),
    );
    planet2.position.set(-48, 38, -135);
    this.scene.add(planet2);

    // Twinkling starfield
    const starPositions: number[] = [];
    for (let i = 0; i < 600; i++) {
      const ang = Math.random() * Math.PI * 2;
      const rad = 120 + Math.random() * 140;
      const y = 12 + Math.random() * 120;
      starPositions.push(Math.cos(ang) * rad, y, Math.sin(ang) * rad - 40);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.Float32BufferAttribute(starPositions, 3));
    const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 1.4 }));
    this.scene.add(stars);
  }

  private loadHole(index: number): void {
    const holeIdx = selectFantasyHole(this.session, index);
    const cfg = SPACE_HOP_HOLES[holeIdx];

    while (this.stageGroup.children.length > 0) {
      this.stageGroup.remove(this.stageGroup.children[0]);
    }
    this.warpRings = [];
    this.asteroids = [];
    this.ufos = [];
    this.moonFlag = null;

    // Glowing Moon Crater Target
    this.craterPos.set(cfg.craterPos[0], 0, cfg.craterPos[1]);
    const craterGroup = new THREE.Group();
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(4.2, 0.55, 12, 32),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 0.75 }),
    );
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.25;
    const core = new THREE.Mesh(
      new THREE.CircleGeometry(3.8, 28),
      new THREE.MeshBasicMaterial({ color: 0x1d4ed8, transparent: true, opacity: 0.55 }),
    );
    core.rotation.x = -Math.PI / 2;
    core.position.y = 0.08;
    const beacon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.5, 2.2, 18, 16, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }),
    );
    beacon.position.y = 9;
    craterGroup.add(rim, core, beacon);

    // Moon flag (pops up when crater is reached!)
    const flag = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 5.2, 8), new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.8 }));
    pole.position.y = 2.6;
    const banner = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.3, 0.12), new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xeab308, emissiveIntensity: 0.5 }));
    banner.position.set(1.2, 4.4, 0);
    flag.add(pole, banner);
    flag.visible = false;
    craterGroup.add(flag);
    this.moonFlag = flag;

    craterGroup.position.copy(this.craterPos);
    this.stageGroup.add(craterGroup);

    // Warp Rings
    for (const [wx, wy, wz, col] of cfg.warpRings) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(3.6, 0.32, 12, 32),
        new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.9, roughness: 0.2 }),
      );
      ring.position.set(wx, wy, wz);
      this.stageGroup.add(ring);
      this.warpRings.push({ pos: new THREE.Vector3(wx, wy, wz), mesh: ring, hit: false, color: col });
    }

    // Bouncy Asteroids
    const astTex = getAsteroidRockTextures();
    for (const [ax, ay, az, ar] of cfg.asteroids) {
      const mesh = new THREE.Mesh(
        new THREE.DodecahedronGeometry(ar, 1),
        new THREE.MeshStandardMaterial({
          color: astTex ? 0xffffff : 0x71717a,
          map: astTex?.map ?? null,
          bumpMap: astTex?.bumpMap ?? null,
          bumpScale: 0.28,
          roughness: 0.72,
          metalness: 0.25,
        }),
      );
      mesh.position.set(ax, ay, az);
      this.stageGroup.add(mesh);
      this.asteroids.push({ pos: new THREE.Vector3(ax, ay, az), radius: ar, mesh, cooldown: 0 });
    }

    // Friendly Hovering UFOs
    for (let i = 0; i < cfg.ufos.length; i++) {
      const [ux, uy, uz] = cfg.ufos[i];
      const u = new THREE.Group();
      const saucer = new THREE.Mesh(
        new THREE.CylinderGeometry(1.6, 3.2, 0.9, 20),
        new THREE.MeshStandardMaterial({ color: 0xc084fc, emissive: 0x9333ea, emissiveIntensity: 0.45, metalness: 0.6, roughness: 0.25 }),
      );
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(1.5, 14, 12, 0, Math.PI * 2, 0, Math.PI / 2),
        new THREE.MeshStandardMaterial({ color: 0x67e8f9, emissive: 0x06b6d4, emissiveIntensity: 0.6, transparent: true, opacity: 0.8 }),
      );
      dome.position.y = 0.45;
      const beam = new THREE.Mesh(
        new THREE.ConeGeometry(2.6, 7.5, 16, 1, true),
        new THREE.MeshBasicMaterial({ color: 0x4ade80, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false }),
      );
      beam.position.y = -4.0;
      u.add(saucer, dome, beam);
      u.position.set(ux, uy, uz);
      this.stageGroup.add(u);
      this.ufos.push({ base: new THREE.Vector3(ux, uy, uz), mesh: u, hit: false, phase: i * 2.0 });
    }

    this.resetBallToTee();
    this.hud.sync(this.session);
  }

  private resetBallToTee(): void {
    this.ball = null;
    this.ballMesh.position.set(0, 0.28, 0);
    this.trailPoints.length = 0;
    this.trailLine.geometry.setFromPoints([new THREE.Vector3(0, 0.28, 0)]);
    this.follow.reset();
    this.ringCombo = 0;
    this.shotPoints = 0;
    this.shotHits = 0;
    this.shotHoled = false;
    this.shotSettleTimer = 0;
  }

  private nextHole(): void {
    const res = advanceFantasyHole(this.session);
    if (res.finished) {
      this.audio.podiumFanfare();
      this.fx.confettiBurst(new THREE.Vector3(0, 4, -18), 70, 1.5);
      this.hud.sync(this.session);
    } else {
      this.loadHole(res.hole);
      this.hud.showTurnBanner(this.session);
    }
  }

  start(): void {
    this.loadHole(0);
    this.audio.spaceLaunch();
  }

  restart(): void {
    this.session = createFantasySession(this.session.players.length, SPACE_HOP_HOLES.length);
    this.loadHole(0);
  }

  onBallReady(_event: BallReadyEvent): void {
    if (!this.ball) this.resetBallToTee();
  }

  onImpact(_event: ShotImpactEvent): void {
    this.audio.spaceLaunch();
  }

  onShot(event: ShotEvent): void {
    if (this.session.roundFinished) return;
    const raw = launchFromShot(event);
    const kids = isKidsMode();
    // Low-gravity tuning so kids get awesome majestic arcs without flying off into deep space
    const launch = computeFantasyLaunch(raw.ballSpeedMs, raw.launchAngle, raw.direction, kids, 0.62);
    this.ball = createFantasyBall({ x: 0, y: 0.3, z: 0 }, launch.speedMs, launch.launchAngleRad, launch.directionRad, 0.28);
    this.trailPoints.length = 0;
    this.trailPoints.push(new THREE.Vector3(0, 0.3, 0));
    this.follow.reset();
    this.ringCombo = 0;
    this.shotPoints = 0;
    this.shotHits = 0;
    this.shotHoled = false;
    this.shotSettleTimer = 0;
    this.audio.spaceLaunch();
    this.fx.warpRingFlash(new THREE.Vector3(0, 0.3, 0), 0x38bdf8, 0.8, 5.5);
  }

  onCanvasPointer(event: PointerEvent): boolean {
    if (!event.shiftKey) return false;
    const nx = (event.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
    const ny = 1 - event.clientY / Math.max(1, window.innerHeight);
    this.onShot({
      speed: clamp(0.4 + ny * 0.45, 0.25, 0.95),
      direction: clamp(nx * 0.55, -0.65, 0.65),
      loft: clamp(0.18 + ny * 0.48, 0.12, 0.72),
      ballSpeedMs: 18 + ny * 26,
      launchAngle: 0.16 + ny * 0.34,
      side: nx < -0.1 ? "left" : nx > 0.1 ? "right" : "straight",
      source: "keyboard",
      at: performance.now(),
    });
    return true;
  }

  private finishShot(): void {
    const kids = isKidsMode();
    const dist = this.ball ? Math.hypot(this.ball.pos.x - this.craterPos.x, this.ball.pos.z - this.craterPos.z) : 99;
    let stars = 0;
    if (this.shotHoled) {
      stars = 3;
    } else if (dist < (kids ? 12 : 7)) {
      this.shotPoints += 200;
      stars = 2;
      this.hud.showCallout(L("🌙 NÄRA MÅNKRATERN! +200", "🌙 CLOSE TO THE MOON CRATER! +200"));
    } else if (this.shotHits > 0 || dist < 24) {
      this.shotPoints += 90;
      stars = 1;
    }

    const res = recordFantasyShot(this.session, {
      points: this.shotPoints,
      starsEarned: stars,
      holeCleared: this.shotHoled || stars >= 2,
      hitSomething: this.shotHits > 0 || stars > 0,
    });
    this.hud.sync(this.session);
    if (res.turnChanged) this.hud.showTurnBanner(this.session);
    this.ball = null;
  }

  update(dt: number): void {
    const step = Math.min(dt, 0.05);
    this.time += step;

    for (const r of this.warpRings) {
      r.mesh.rotation.z += step * 1.4;
    }
    for (const a of this.asteroids) {
      a.mesh.rotation.x += step * 0.55;
      a.mesh.rotation.y += step * 0.7;
      if (a.cooldown > 0) a.cooldown -= step;
    }
    for (const u of this.ufos) {
      u.mesh.position.x = u.base.x + Math.sin(this.time * 1.5 + u.phase) * 3.8;
      u.mesh.position.y = u.base.y + Math.cos(this.time * 2.2 + u.phase) * 0.9;
      u.mesh.rotation.y += step * 1.2;
    }

    if (this.ball && this.ball.active) {
      const kids = isKidsMode();
      const substeps = 3;
      const subDt = step / substeps;

      for (let s = 0; s < substeps; s++) {
        if (!this.ball.active) break;
        // Signature Space Hop 0.30x Low Gravity!
        stepFantasyBall(this.ball, subDt, {
          gravityScale: 0.30,
          drag: 0.004,
          restitution: 0.62,
          rollingFriction: 0.986,
        });

        // Warp Ring pass-through!
        for (const r of this.warpRings) {
          if (r.hit) continue;
          const dxy = Math.hypot(this.ball.pos.x - r.pos.x, this.ball.pos.y - r.pos.y);
          if (Math.abs(this.ball.pos.z - r.pos.z) < 2.6 && dxy < (kids ? 5.2 : 3.8)) {
            r.hit = true;
            this.ringCombo += 1;
            this.shotHits += 1;
            const pts = 250 * this.ringCombo;
            this.shotPoints += pts;
            applyWarpRingBoost(this.ball);
            this.audio.warpRingChime(this.ringCombo);
            this.fx.warpRingFlash(r.pos, r.color, 1.2, 8.5);
            this.hud.showCallout(L(`🌀 WARP-RING ×${this.ringCombo}! +${pts}`, `🌀 WARP RING ×${this.ringCombo}! +${pts}`));
          }
        }

        // Bouncy Asteroid ricochet!
        for (const a of this.asteroids) {
          if (a.cooldown > 0) continue;
          const d = Math.hypot(this.ball.pos.x - a.pos.x, this.ball.pos.y - a.pos.y, this.ball.pos.z - a.pos.z);
          if (d < a.radius + 1.0) {
            a.cooldown = 0.45;
            applyBumperBounce(this.ball, a.pos, 1.15, true);
            this.shotHits += 1;
            this.shotPoints += 180;
            this.audio.gummyBounce();
            this.shake.kick(0.24);
            this.fx.magicSparkles(a.pos, 0xc084fc, 18);
            this.hud.showCallout(L("☄️ ASTEROID-STUDS! +180", "☄️ ASTEROID PINBALL! +180"));
          }
        }

        // Friendly UFO hit!
        for (const u of this.ufos) {
          if (u.hit) continue;
          const d = Math.hypot(
            this.ball.pos.x - u.mesh.position.x,
            this.ball.pos.y - u.mesh.position.y,
            this.ball.pos.z - u.mesh.position.z,
          );
          if (d < (kids ? 5.8 : 4.2)) {
            u.hit = true;
            this.shotHits += 1;
            this.shotPoints += 420;
            this.audio.ufoBeam();
            this.fx.confettiBurst(u.mesh.position, 32, 1.1);
            this.hud.showCallout(L("🛸 UFO-STRÅLE BONUS! +420", "🛸 UFO TRACTOR BONUS! +420"));
          }
        }

        // Moon Crater capture!
        const distCrater = Math.hypot(this.ball.pos.x - this.craterPos.x, this.ball.pos.z - this.craterPos.z);
        if (distCrater < (kids ? 5.8 : 4.2) && this.ball.pos.y < 3.6) {
          this.shotHoled = true;
          this.shotHits += 1;
          this.shotPoints += 550;
          this.ball.active = false;
          if (this.moonFlag) this.moonFlag.visible = true;
          this.audio.podiumFanfare();
          this.fx.goldCoinFountain(this.craterPos, 36);
          this.fx.confettiBurst(this.craterPos, 38, 1.3);
          this.hud.showCallout(L("🚩 MÅNFLAGGA PLANTERAD! +550 ★★★", "🚩 MOON FLAG PLANTED! +550 ★★★"), 3000);
          break;
        }

        if (this.ball.pos.z < -135 || Math.abs(this.ball.pos.x) > 65 || this.ball.flightTime > 12.5) {
          this.ball.active = false;
        }
      }

      this.ballMesh.position.set(this.ball.pos.x, this.ball.pos.y, this.ball.pos.z);
      this.trailPoints.push(this.ballMesh.position.clone());
      if (this.trailPoints.length > 110) this.trailPoints.shift();
      this.trailLine.geometry.dispose(); this.trailLine.geometry = new THREE.BufferGeometry().setFromPoints(this.trailPoints);
      this.follow.step(step, Math.hypot(this.ball.pos.x, this.ball.pos.z));
    } else if (this.ball && !this.ball.active) {
      this.shotSettleTimer += step;
      if (this.shotSettleTimer > 1.25) this.finishShot();
    }

    const teePos = new THREE.Vector3(0, 5.2, 9.6);
    const teeLook = new THREE.Vector3(0, 2.8, -34);
    if (this.ball) {
      const b = this.follow.blend;
      const followPos = new THREE.Vector3(this.ball.pos.x * 0.6, Math.max(5.0, this.ball.pos.y + 4.8), this.ball.pos.z + 16);
      this.camera.position.lerp(teePos.clone().lerp(followPos, b), 1 - Math.exp(-5.0 * step));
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
