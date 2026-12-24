import * as THREE from "three";
import { L, t } from "../../i18n/index";
import type { GameAudio } from "../../core/audio";
import type { BallReadyEvent, ShotEvent } from "../../core/events";
import { clamp } from "../../core/events";
import { launchFromShot } from "../../physics/launch";
import { BallTrail, createGolfBall, createGolfTee, createReadyRing, disposeObject3D } from "../shared/golfBallMesh";
import type { GameMode, ModeContext } from "../types";
import { Impacts } from "./Impacts";
import { trajectory } from "./trajectory";
import { GsproCamera } from "./gsproCamera";
import { createSkyDome } from "../../render/sky";
import { AaaFxSystem, CameraShake, createAaaSceneHandle } from "../shared/aaaVisuals";
import { getBrushedMetalTextures, getSoftGlowTexture } from "../shared/proceduralTextures";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { createHorizonCylinder, loadArenaTexture } from "../arena/proArenaAssets";

type Phase = "ready" | "shot" | "resolve" | "overview" | "results";

type FieldBot = {
  x: number;
  z: number;
  cleared: boolean;
  fallTimer: number;
  vx: number;
  vy: number;
  vz: number;
};

const TOTAL_SHOTS = 5;

/**
 * The four kinds of ball (they used to belong to the old Robot Train, which was this game on
 * rails; the two are now one). Each shot is the next kind, and each clears the field its own way.
 */
export const FIELD_BALLS = [
  { id: "ice", sv: "Isboll", en: "Ice ball", color: 0x31dfff, hintSv: "fryser en bred gata", hintEn: "freezes a wide lane" },
  { id: "fire", sv: "Eldboll", en: "Fire ball", color: 0xff5414, hintSv: "exploderar där den landar", hintEn: "explodes where it lands" },
  { id: "spikes", sv: "Taggboll", en: "Spike ball", color: 0xdc53ff, hintSv: "borrar sig rakt igenom", hintEn: "drills straight on through" },
  { id: "water", sv: "Vattenboll", en: "Water ball", color: 0x267aff, hintSv: "en våg sköljer åt sidorna", hintEn: "a wave washes out to both sides" },
] as const;
const CORE_POS = new THREE.Vector3(0, 1.5, -52);

function createFieldRobotGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  function addPart(rawGeo: THREE.BufferGeometry, color: number, light = 1) {
    const part = rawGeo.index ? rawGeo.toNonIndexed() : rawGeo;
    if (!part.attributes.normal) part.computeVertexNormals();
    if (!part.attributes.uv) {
      part.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(part.attributes.position.count * 2), 2));
    }
    const tint = new THREE.Color(color).multiplyScalar(light);
    const colors = new THREE.BufferAttribute(new Float32Array(part.attributes.position.count * 3), 3);
    for (let i = 0; i < colors.count; i++) colors.setXYZ(i, tint.r, tint.g, tint.b);
    part.setAttribute("color", colors);
    parts.push(part);
  }

  // Grounded dark contact shadow disc at foot level (y = -0.62 since bot stands at y = 0.65)
  addPart(new THREE.CylinderGeometry(0.56, 0.56, 0.02, 12).translate(0, -0.63, 0), 0x060b14, 0.6);

  // Domed futuristic head + matte obsidian faceplate + glowing HDR cyan visor
  addPart(new THREE.SphereGeometry(0.32, 10, 8).scale(1.1, 0.9, 1.05).translate(0, 0.44, 0), 0x7c9ec4);
  addPart(new THREE.CylinderGeometry(0.31, 0.29, 0.2, 10).translate(0, 0.36, 0.05), 0x101829);
  addPart(new THREE.BoxGeometry(0.48, 0.1, 0.12).translate(0, 0.38, 0.3), 0x26e8ff, 2.3);
  // Dual comms antennae
  addPart(new THREE.CylinderGeometry(0.025, 0.035, 0.28, 6).rotateZ(-0.2).translate(-0.24, 0.68, -0.06), 0xff9130, 1.4);

  // Tapered armored metallic chest chassis + glowing HDR orange power core
  addPart(new THREE.CylinderGeometry(0.39, 0.27, 0.56, 8).scale(1.12, 1, 0.85).translate(0, -0.08, 0), 0x3b5d8a);
  addPart(new THREE.BoxGeometry(0.52, 0.32, 0.22).translate(0, -0.04, 0.22), 0x9ec0e6);
  addPart(new THREE.CylinderGeometry(0.12, 0.12, 0.08, 10).rotateX(Math.PI / 2).translate(0, -0.04, 0.33), 0xff7a1a, 2.2);
  addPart(new THREE.BoxGeometry(0.42, 0.34, 0.2).translate(0, -0.06, -0.28), 0x1e2e47);

  // Articulated pauldrons, arms & armored legs
  for (const s of [-1, 1]) {
    addPart(new THREE.SphereGeometry(0.18, 8, 6).translate(s * 0.48, 0.12, 0), 0xff8a24);
    addPart(new THREE.CylinderGeometry(0.1, 0.085, 0.32, 7).rotateZ(s * 0.18).translate(s * 0.52, -0.08, 0.02), 0x273b59);
    addPart(new THREE.CylinderGeometry(0.11, 0.09, 0.26, 7).rotateX(0.32).translate(s * 0.54, -0.26, 0.12), 0xb8d4f2);
    addPart(new THREE.CylinderGeometry(0.12, 0.1, 0.34, 7).translate(s * 0.19, -0.46, 0), 0x23354f);
    addPart(new THREE.BoxGeometry(0.24, 0.14, 0.38).translate(s * 0.19, -0.58, 0.06), 0x162236);
  }
  return mergeGeometries(parts, false);
}

export class RobotFieldMode implements GameMode {
  readonly id = "robotfaltet" as const;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(56, 1, 0.1, 360);
  private readonly gsproCam = new GsproCamera({
    teeOffset: new THREE.Vector3(0, 3.48, 7.0),
    teeLookOffset: new THREE.Vector3(0, 0.68, -26),
    baseFov: 56,
    zoomFov: 41,
    impactFov: 50,
    minHoldTime: 0.62,
    maxHoldTime: 1.0,
    holdFraction: 0.36,
    chaseBack: 10.5,
    chaseUp: 3.4,
    chaseSide: 2.5,
    minY: 2.6,
  });

  private readonly audio: GameAudio;
  private readonly ctx: ModeContext;
  private readonly ball = createGolfBall(0.16);
  private readonly tee = createGolfTee(0.18);
  private readonly readyRing = createReadyRing(0x4ef2ff, 0.44);
  private readonly trail = new BallTrail(0x4ef2ff, 100);
  private readonly impacts = new Impacts();
  private readonly aaa = createAaaSceneHandle(this.scene, "cyber-field");
  private readonly fx = new AaaFxSystem(130);
  private readonly shake = new CameraShake();
  private readonly dummy = new THREE.Object3D();
  private readonly botMesh: THREE.InstancedMesh;
  private readonly coreGroup = new THREE.Group();
  private readonly coreMat = new THREE.MeshStandardMaterial({ color: 0x00f0ff, emissive: 0x00a8ff, emissiveIntensity: 1.4, roughness: 0.2 });

  readonly bots: FieldBot[] = [];
  phase: Phase = "ready";
  shots = 0;
  clearedTotal = 0;
  lastShotHits = 0;
  coreHit = false;
  score = 0;

  private path: THREE.Vector3[] = [];
  private duration = 0;
  private timer = 0;
  private cursor = 1;
  private overviewTimer = 0;
  private pulseClock = 0;
  private soundCooldown = 0;
  /** Which kind of ball the current (or next) shot is. */
  ballKind = 0;
  private hitRadius = 2.3;

  constructor(audio: GameAudio, ctx: ModeContext) {
    this.audio = audio;
    this.ctx = ctx;
    const botGeo = createFieldRobotGeometry();
    const metalTex = getBrushedMetalTextures();
    const botMat = new THREE.MeshPhysicalMaterial({
      vertexColors: true,
      ...(metalTex ? { bumpMap: metalTex.bumpMap, bumpScale: 0.02 } : {}),
      roughness: 0.24,
      metalness: 0.74,
      clearcoat: 0.65,
      clearcoatRoughness: 0.18,
    });
    this.botMesh = new THREE.InstancedMesh(botGeo, botMat, 1200);
    this.botMesh.frustumCulled = false;
    this.buildArena();
  }

  private buildArena(): void {
    this.scene.background = new THREE.Color(0x0c1729);
    this.scene.fog = new THREE.Fog(0x0e1c32, 130, 350);

    this.scene.add(createSkyDome(0x081326, 0x1a345c, 0x101c30));
    this.scene.add(new THREE.HemisphereLight(0xa8e8ff, 0x263448, 1.25));
    const dir = new THREE.DirectionalLight(0xfff0dd, 1.65);
    dir.position.set(22, 40, 20);
    this.scene.add(dir);
    const rim = new THREE.DirectionalLight(0x46d4ff, 0.95);
    rim.position.set(-28, 22, -48);
    this.scene.add(rim);

    // Photorealistic sci-fi industrial robotics proving ground horizon (zero seam!)
    this.scene.add(
      createHorizonCylinder({
        url: "/assets/arenas/cyber-field-horizon.webp",
        radius: 175,
        height: 120,
        bottomY: -15,
        centerZ: -34,
        repeatX: 2,
        fallbackColor: 0x101d32,
        fog: false,
        rotationY: Math.PI * 0.5,
      }),
    );

    // Photorealistic PBR industrial gravel/metallic proving ground floor (16x anisotropy)
    const groundTex = loadArenaTexture("/assets/arenas/rail-gravel-pro.webp", {
      repeatX: 26,
      repeatY: 26,
    });
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(260, 260),
      new THREE.MeshStandardMaterial({
        color: groundTex ? 0x4b5c72 : 0x1a2d4a,
        ...(groundTex ? { map: groundTex } : {}),
        roughness: 0.72,
        metalness: 0.28,
      }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, -34);
    this.scene.add(floor);

    // Subtle tactical range grid & glowing HDR distance arcs catching UnrealBloomPass
    const grid = new THREE.GridHelper(112, 44, 0x25a8e0, 0x183454);
    grid.position.set(0, 0.015, -34);
    this.scene.add(grid);

    const arcCyan = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.22, 1.15, 1.65),
      transparent: true,
      opacity: 0.75,
      side: THREE.DoubleSide,
    });
    const arcAmber = new THREE.MeshBasicMaterial({
      color: new THREE.Color(2.0, 1.05, 0.25),
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
    });
    for (const [idx, dist] of [18, 32, 46, 60].entries()) {
      const arc = new THREE.Mesh(
        new THREE.RingGeometry(dist - 0.16, dist + 0.16, 48, 1, Math.PI * 0.18, Math.PI * 0.64),
        idx % 2 === 0 ? arcCyan : arcAmber,
      );
      arc.rotation.x = -Math.PI / 2;
      arc.position.set(0, 0.025, 2.2);
      this.scene.add(arc);
    }

    // Sleek metallic tee firing deck
    const deckMat = new THREE.MeshPhysicalMaterial({
      color: 0x22334a,
      metalness: 0.78,
      roughness: 0.26,
      clearcoat: 0.5,
    });
    const deck = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 3.4, 0.12, 24), deckMat);
    deck.position.set(0, 0.04, 2.2);
    const deckRim = new THREE.Mesh(new THREE.TorusGeometry(3.2, 0.07, 8, 32), arcCyan);
    deckRim.rotation.x = Math.PI / 2;
    deckRim.position.set(0, 0.11, 2.2);
    this.scene.add(deck, deckRim);

    // Sculpted glowing energy core at far center with containment rings & tall beacon
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(2.6, 1), this.coreMat);
    crystal.position.y = 2.0;
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(3.9, 0.22, 12, 36),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 2.1, 2.6) }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 1.6;
    const outerRing = new THREE.Mesh(
      new THREE.TorusGeometry(4.6, 0.12, 10, 36),
      new THREE.MeshStandardMaterial({ color: 0x3b5878, metalness: 0.85, roughness: 0.2 }),
    );
    outerRing.rotation.x = Math.PI / 2;
    outerRing.position.y = 0.45;
    const beacon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 1.4, 24, 14, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x4ef2ff,
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    beacon.position.y = 12;
    const coreGlow = getSoftGlowTexture();
    if (coreGlow) {
      const halo = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: coreGlow,
          color: 0x3ef0ff,
          transparent: true,
          opacity: 0.78,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      halo.position.y = 2.0;
      halo.scale.set(12, 12, 1);
      this.coreGroup.add(halo);
    }
    this.coreGroup.add(crystal, ring, outerRing, beacon);
    this.coreGroup.position.copy(CORE_POS);
    this.scene.add(this.coreGroup);

    // Sculpted futuristic perimeter energy pylons
    const pylonMat = new THREE.MeshPhysicalMaterial({
      color: 0x263a56,
      metalness: 0.8,
      roughness: 0.26,
      clearcoat: 0.45,
    });
    const pylonTrim = new THREE.MeshStandardMaterial({ color: 0x6c88ab, metalness: 0.85, roughness: 0.22 });
    const pylonGlowCyan = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 1.9, 2.5) });
    const pylonGlowAmber = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.2, 0.3) });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const pylonGroup = new THREE.Group();
      const base = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.45, 1.2, 8), pylonMat);
      base.position.y = 0.6;
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.82, 8.6, 8), pylonMat);
      shaft.position.y = 5.4;
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.74, 0.11, 8, 16), i % 2 === 0 ? pylonGlowCyan : pylonGlowAmber);
      collar.rotation.x = Math.PI / 2;
      collar.position.y = 7.8;
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.52, 0.9, 8), pylonTrim);
      cap.position.y = 10.0;
      const tip = new THREE.Mesh(new THREE.OctahedronGeometry(0.46, 0), i % 2 === 0 ? pylonGlowCyan : pylonGlowAmber);
      tip.position.y = 10.85;
      pylonGroup.add(base, shaft, collar, cap, tip);
      pylonGroup.position.set(Math.cos(a) * 46, 0, -34 + Math.sin(a) * 46);
      this.scene.add(pylonGroup);
    }

    this.readyRing.position.set(0, 0.125, 2.2);
    this.scene.add(this.botMesh, this.impacts, this.fx.group, this.readyRing, this.tee, this.ball, this.trail.line);
  }

  private buildSwarm(): void {
    this.bots.length = 0;
    for (let row = 0; row < 24; row++) {
      const z = -7 - row * 2.0;
      const cols = 13;
      for (let col = -Math.floor(cols / 2); col <= Math.floor(cols / 2); col++) {
        const x = col * 2.1 + (row % 2) * 0.9;
        if (Math.hypot(x - CORE_POS.x, z - CORE_POS.z) < 4.0) continue;
        this.bots.push({ x, z, cleared: false, fallTimer: 0, vx: 0, vy: 0, vz: 0 });
      }
    }
    this.syncBotInstances();
  }

  private syncBotInstances(): void {
    let count = 0;
    for (const bot of this.bots) {
      if (bot.cleared && bot.fallTimer <= 0) continue;
      if (!bot.cleared) {
        this.dummy.position.set(bot.x, 0.65, bot.z);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.set(1, 1, 1);
      } else {
        const s = clamp(bot.fallTimer / 0.55, 0.01, 1);
        this.dummy.position.set(bot.x, 0.65 + (1 - s) * 2.2, bot.z);
        this.dummy.rotation.set((1 - s) * 4, (1 - s) * 3, 0);
        this.dummy.scale.setScalar(s);
      }
      this.dummy.updateMatrix();
      this.botMesh.setMatrixAt(count, this.dummy.matrix);
      const tint = new THREE.Color().setHSL(
        0.57 + ((Math.abs(Math.round(bot.z)) % 3) * 0.03),
        0.18,
        0.84 + ((Math.abs(Math.round(bot.x)) % 2) * 0.1),
      );
      this.botMesh.setColorAt(count, tint);
      count++;
    }
    this.botMesh.count = count;
    this.botMesh.instanceMatrix.needsUpdate = true;
    if (this.botMesh.instanceColor) this.botMesh.instanceColor.needsUpdate = true;
  }

  coveragePercent(): number {
    if (this.bots.length === 0) return 0;
    return Math.round((this.clearedTotal / this.bots.length) * 100);
  }

  start(): void {
    this.restart();
  }

  restart(): void {
    this.shots = 0;
    this.clearedTotal = 0;
    this.lastShotHits = 0;
    this.coreHit = false;
    this.score = 0;
    this.path = [];
    this.cursor = 1;
    this.timer = 0;
    this.impacts.reset("ice");
    this.trail.clear();
    this.coreMat.color.setHex(0x00f0ff);
    this.coreMat.emissive.setHex(0x00a8ff);
    this.buildSwarm();
    this.resetBall();
    this.phase = "ready";
    this.ctx.showResults(false);
    this.ctx.showStats(null);
    this.ctx.setChoice(null);
    this.ballKind = 0;
    this.ctx.setHint(L("Robotfältet! Röj en korridor mot den lysande kärnan (5 slag) · först: ", "Robot Field! Clear a corridor toward the glowing core (5 shots) · first: ") + L(FIELD_BALLS[0].sv, FIELD_BALLS[0].en));
  }

  private resetBall(): void {
    // ring and trail in the colour of the ball that is up next
    const tint = FIELD_BALLS[this.shots % FIELD_BALLS.length].color;
    ((this.readyRing.material as THREE.MeshBasicMaterial).color as THREE.Color | undefined)?.setHex(tint);
    this.trail.setColor(tint);
    this.tee.position.set(0, 0, 2.2);
    this.tee.visible = true;
    this.ball.position.set(0, 0.32, 2.2);
    this.ball.visible = true;
    this.trail.clear();
    this.gsproCam.snapToTee(this.camera, this.ball.position);
  }

  gates(): { ready: boolean; shot: boolean } {
    const open = this.phase === "ready" || this.phase === "results";
    return { ready: open, shot: open };
  }

  onBallReady(_event: BallReadyEvent): void {
    if (this.phase === "ready") this.ctx.setHint(this.nextBallHint());
  }

  onImpact(): void {
    if (this.phase === "ready") this.audio.hit();
  }

  sweepSegment(from: THREE.Vector3, to: THREE.Vector3): number {
    let newlyHit = 0;
    const seg = new THREE.Line3(from, to);
    const nearest = new THREE.Vector3();
    const botPos = new THREE.Vector3();
    for (const bot of this.bots) {
      if (bot.cleared) continue;
      botPos.set(bot.x, 0.65, bot.z);
      seg.closestPointToPoint(botPos, true, nearest);
      const distXZ = Math.hypot(nearest.x - bot.x, nearest.z - bot.z);
      if (distXZ <= this.hitRadius && nearest.y < 3.5) {
        this.clearBot(bot);
        newlyHit += 1;
        this.impacts.burst(botPos);
      }
    }
    if (!this.coreHit) {
      seg.closestPointToPoint(CORE_POS, true, nearest);
      if (nearest.distanceTo(CORE_POS) <= 4.2) {
        this.coreHit = true;
        this.score += 150;
        this.coreMat.color.setHex(0xffd23f);
        this.coreMat.emissive.setHex(0xff9a00);
        this.audio.coreHit();
        this.ctx.setHint(L("KÄRNTRÄFF! +150 bonuspoäng!", "CORE HIT! +150 bonus points!"));
      }
    }
    return newlyHit;
  }

  private clearBot(bot: FieldBot): void {
    bot.cleared = true;
    bot.fallTimer = 0.55;
    this.clearedTotal += 1;
    this.score += 10;
  }

  /** What the ball does where it comes down, by its kind. Returns the robots it cleared. */
  private landingEffect(at: THREE.Vector3, heading: number): number {
    const kind = FIELD_BALLS[this.ballKind].id;
    let hit = 0;
    const botPos = new THREE.Vector3();
    if (kind === "fire" || kind === "water") {
      for (const bot of this.bots) {
        if (bot.cleared) continue;
        const dx = bot.x - at.x;
        const dz = bot.z - at.z;
        // fire: a blast all round; water: a wave out to both sides of the line of the shot
        const across = dx * Math.cos(heading) + dz * Math.sin(heading);
        const along = -dx * Math.sin(heading) + dz * Math.cos(heading);
        const inside = kind === "fire" ? Math.hypot(dx, dz) <= 7.5 : Math.abs(across) <= 12 && Math.abs(along) <= 2.4;
        if (!inside) continue;
        this.clearBot(bot);
        hit++;
        if (hit % 3 === 0) this.impacts.burst(botPos.set(bot.x, 0.65, bot.z));
      }
    } else if (kind === "spikes") {
      // on along the ground, the way it was going
      const to = at.clone().add(new THREE.Vector3(Math.sin(heading) * 26, 0, -Math.cos(heading) * 26));
      const from = at.clone().setY(0.6);
      to.y = 0.6;
      hit = this.sweepSegment(from, to);
      this.trail.push(to.x, 0.6, to.z);
    }
    if (hit > 0) this.syncBotInstances();
    return hit;
  }

  private nextBallHint(): string {
    const b = FIELD_BALLS[this.ballKind];
    return L("Slag ", "Shot ") + (this.shots + 1) + " / " + TOTAL_SHOTS + " · " + L(b.sv, b.en) + ": " + L(b.hintSv, b.hintEn);
  }

  private shotHeading = 0;

  onShot(event: ShotEvent): void {
    if (this.phase !== "ready") return;
    this.ballKind = this.shots % FIELD_BALLS.length;
    this.hitRadius = FIELD_BALLS[this.ballKind].id === "ice" ? 3.7 : 2.3;
    this.impacts.reset(FIELD_BALLS[this.ballKind].id);
    this.shots += 1;
    this.lastShotHits = 0;
    this.tee.visible = false;
    const launch = launchFromShot(event);
    const flight = trajectory(launch, this.ball.position.clone(), event.totalDistance);
    this.path = flight.path;
    this.duration = Math.max(0.85, flight.duration * 0.85);
    this.timer = 0;
    this.cursor = 1;
    this.phase = "shot";
    this.audio.whoosh();
    this.shotHeading = launch.direction;
    this.gsproCam.beginShot(this.camera, this.ball.position, this.path, this.duration, launch.direction);
    this.ctx.showStats({
      shotLabel: L("Slag ", "Shot ") + this.shots + " / " + TOTAL_SHOTS,
      measured: flight.stats.measured,
      distanceM: Math.round(flight.stats.distance * 10) / 10,
      gameDistanceM: Math.round(flight.stats.gameDistance),
      multiplierLabel: "×10",
      ballSpeedMs: launch.ballSpeedMs,
      launchAngleDeg: (launch.launchAngle * 180) / Math.PI,
      scoreLabel: L("Täckning", "Coverage"),
      scoreValue: this.coveragePercent() + "%",
    });
  }

  update(dt: number): void {
    this.pulseClock += dt;
    this.coreGroup.rotation.y += dt * 1.3;
    this.coreGroup.position.y = CORE_POS.y + Math.sin(this.pulseClock * 3) * 0.25;
    this.impacts.update(dt);
    this.fx.update(dt);
    this.shake.update(dt);
    this.soundCooldown = Math.max(0, this.soundCooldown - dt);

    let dirty = false;
    for (const bot of this.bots) {
      if (bot.cleared && bot.fallTimer > 0) {
        bot.fallTimer = Math.max(0, bot.fallTimer - dt);
        dirty = true;
      }
    }
    if (dirty) this.syncBotInstances();

    if (this.phase === "shot" && this.path.length > 1) {
      this.timer += dt;
      const progress = clamp(this.timer / this.duration, 0, 1);
      const targetIdx = Math.min(this.path.length - 1, Math.floor(progress * (this.path.length - 1)));
      while (this.cursor <= targetIdx) {
        const a = this.path[this.cursor - 1];
        const b = this.path[this.cursor];
        const hitNow = this.sweepSegment(a, b);
        if (hitNow > 0) {
          this.lastShotHits += hitNow;
          this.syncBotInstances();
          if (this.soundCooldown <= 0) {
            this.audio.robotImpact(FIELD_BALLS[this.ballKind].id);
            this.soundCooldown = 0.08;
          }
        }
        this.trail.push(b.x, b.y, b.z);
        this.cursor += 1;
      }
      const cur = this.path[Math.min(this.cursor - 1, this.path.length - 1)];
      this.ball.position.copy(cur);
      this.gsproCam.updateFlight(this.camera, cur, this.path, this.cursor, progress, dt);

      if (progress >= 1) {
        this.phase = "resolve";
        this.gsproCam.triggerImpact(0.2, 0.25);
        this.timer = 0;
        const extra = this.landingEffect(cur, this.shotHeading);
        if (extra > 0) {
          this.lastShotHits += extra;
          this.audio.robotImpact(FIELD_BALLS[this.ballKind].id);
        }
        this.ctx.setHint(this.lastShotHits > 0 ? this.lastShotHits + L(" nya robotar röjda! Täckning ", " new robots cleared! Coverage ") + this.coveragePercent() + "%" : L("Redan röjt område! Sikta åt ett nytt håll!", "Already cleared! Aim a new way!"));
      }
    } else if (this.phase === "resolve") {
      this.timer += dt;
      this.gsproCam.updateResolve(this.camera, this.ball.position, this.timer / 0.7, dt);
      if (this.timer >= 0.7) {
        if (this.shots >= TOTAL_SHOTS) {
          this.phase = "overview";
          this.overviewTimer = 0;
          this.audio.cheer();
          this.ctx.setHint(L("Översikt över ditt röjda mönster!", "Overview of your cleared pattern!"));
        } else {
          this.resetBall();
          this.phase = "ready";
          this.ballKind = this.shots % FIELD_BALLS.length;
          this.ctx.setHint(this.nextBallHint() + L(" · Täckning ", " · Coverage ") + this.coveragePercent() + "%");
        }
      }
    } else if (this.phase === "overview") {
      this.overviewTimer += dt;
      this.camera.position.lerp(new THREE.Vector3(0, 56, -24), 1 - Math.exp(-3.5 * dt));
      this.camera.lookAt(0, 0, -32);
      if (this.overviewTimer >= 1.8) {
        this.phase = "results";
        const coreTxt = this.coreHit ? L(" · Kärnträff!", " · Core hit!") : "";
        this.ctx.showResults(true, L("Robotfältet: ", "Robot Field: ") + this.clearedTotal + L(" robotar (", " robots (") + this.coveragePercent() + "%)" + coreTxt + " · " + this.score + L(" p", " pts"));
        this.ctx.setChoice({
          left: t("common.playAgain"),
          right: t("common.menu"),
          prompt: L("Vänster för att spela igen · Höger för meny", "Left to play again · Right for menu"),
          onLeft: () => this.restart(),
          onRight: () => this.ctx.enterWorld(),
          onStraightDouble: () => this.ctx.enterWorld(),
        });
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
    this.aaa.dispose();
    this.fx.dispose();
    this.trail.dispose();
    disposeObject3D(this.scene);
  }
}