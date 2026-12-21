import * as THREE from "three";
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
import { addHorizonBackdrop } from "./trainScenery";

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
const CORE_POS = new THREE.Vector3(0, 1.5, -52);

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
    minHoldTime: 0.45,
    maxHoldTime: 0.9,
    holdFraction: 0.34,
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

  constructor(audio: GameAudio, ctx: ModeContext) {
    this.audio = audio;
    this.ctx = ctx;
    const botGeo = new THREE.BoxGeometry(0.95, 1.25, 0.85);
    const metalTex = getBrushedMetalTextures();
    const botMat = new THREE.MeshStandardMaterial({ color: 0xc2e2ff, emissive: 0x0c3c6e, emissiveIntensity: 0.55, ...(metalTex ? { map: metalTex.map, bumpMap: metalTex.bumpMap, bumpScale: 0.025 } : {}), roughness: 0.26, metalness: 0.58 });
    this.botMesh = new THREE.InstancedMesh(botGeo, botMat, 1200);
    this.botMesh.frustumCulled = false;
    this.buildArena();
  }

  private buildArena(): void {
    this.scene.background = new THREE.Color(0x0f1f38);
    this.scene.fog = new THREE.Fog(0x0f1f38, 85, 290);

    this.scene.add(createSkyDome(0x0a1430, 0x1e3c72, 0x101c34));
    this.scene.add(new THREE.HemisphereLight(0x9be7ff, 0x1a2740, 1.15));
    const dir = new THREE.DirectionalLight(0xeef8ff, 1.35);
    dir.position.set(16, 36, 18);
    this.scene.add(dir);

    // Arena grid floor
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(130, 130),
      new THREE.MeshStandardMaterial({ color: 0x162c4f, roughness: 0.32, metalness: 0.35 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, -34);
    this.scene.add(floor);

    const grid = new THREE.GridHelper(110, 44, 0x29c7ff, 0x1e436d);
    grid.position.set(0, 0.02, -34);
    this.scene.add(grid);

    // Glowing energy core at far center with tall vertical beacon
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(2.6, 0), this.coreMat);
    crystal.position.y = 1.4;
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(3.8, 0.22, 10, 32),
      new THREE.MeshBasicMaterial({ color: 0x62f5ff }),
    );
    ring.rotation.x = Math.PI / 2;
    const beacon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 1.35, 22, 12, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x4ef2ff, transparent: true, opacity: 0.26, side: THREE.DoubleSide }),
    );
    beacon.position.y = 11;
    const coreGlow = getSoftGlowTexture();
    if (coreGlow) {
      const halo = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: coreGlow,
          color: 0x3ef0ff,
          transparent: true,
          opacity: 0.72,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      halo.position.y = 1.6;
      halo.scale.set(11, 11, 1);
      this.coreGroup.add(halo);
    }
    this.coreGroup.add(crystal, ring, beacon);
    this.coreGroup.position.copy(CORE_POS);
    this.scene.add(this.coreGroup);

    // Arena perimeter pylons
    const pylonMat = new THREE.MeshStandardMaterial({ color: 0x243b61, emissive: 0x0a2540, roughness: 0.5 });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const pylon = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.8, 9, 8), pylonMat);
      pylon.position.set(Math.cos(a) * 44, 4.5, -34 + Math.sin(a) * 44);
      this.scene.add(pylon);
    }

    this.readyRing.position.set(0, 0.032, 2.2);
    addHorizonBackdrop(this.scene, {
      centerZ: -34,
      innerRadius: 56,
      mountainColor: 0x193152,
      snowColor: 0x9ec8eb,
      pineColor: 0x1b4744,
      cloudColor: 0x6f9cc4,
    });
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
      this.botMesh.setMatrixAt(count++, this.dummy.matrix);
    }
    this.botMesh.count = count;
    this.botMesh.instanceMatrix.needsUpdate = true;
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
    this.ctx.setHint("Robotfältet! Röj en korridor mot den lysande kärnan (5 slag)");
  }

  private resetBall(): void {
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
    if (this.phase === "ready") this.ctx.setHint("Slag " + (this.shots + 1) + " / " + TOTAL_SHOTS + " · Sikta på nya robotar!");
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
      if (distXZ <= 2.3 && nearest.y < 3.5) {
        bot.cleared = true;
        bot.fallTimer = 0.55;
        newlyHit += 1;
        this.clearedTotal += 1;
        this.score += 10;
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
        this.ctx.setHint("KÄRNTRÄFF! +150 bonuspoäng!");
      }
    }
    return newlyHit;
  }

  onShot(event: ShotEvent): void {
    if (this.phase !== "ready") return;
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
    this.gsproCam.beginShot(this.camera, this.ball.position, this.path, this.duration, launch.direction);
    this.ctx.showStats({
      shotLabel: "Slag " + this.shots + " / " + TOTAL_SHOTS,
      measured: flight.stats.measured,
      distanceM: Math.round(flight.stats.distance * 10) / 10,
      gameDistanceM: Math.round(flight.stats.gameDistance),
      multiplierLabel: "×10",
      ballSpeedMs: launch.ballSpeedMs,
      launchAngleDeg: (launch.launchAngle * 180) / Math.PI,
      scoreLabel: "Täckning",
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
            this.audio.robotImpact("ice");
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
        this.ctx.setHint(this.lastShotHits > 0 ? this.lastShotHits + " nya robotar röjda! Täckning " + this.coveragePercent() + "%" : "Redan röjt område! Sikta åt ett nytt håll!");
      }
    } else if (this.phase === "resolve") {
      this.timer += dt;
      this.gsproCam.updateResolve(this.camera, this.ball.position, this.timer / 0.7, dt);
      if (this.timer >= 0.7) {
        if (this.shots >= TOTAL_SHOTS) {
          this.phase = "overview";
          this.overviewTimer = 0;
          this.audio.cheer();
          this.ctx.setHint("Översikt över ditt röjda mönster!");
        } else {
          this.resetBall();
          this.phase = "ready";
          this.ctx.setHint("Slag " + (this.shots + 1) + " / " + TOTAL_SHOTS + " · Täckning " + this.coveragePercent() + "%");
        }
      }
    } else if (this.phase === "overview") {
      this.overviewTimer += dt;
      this.camera.position.lerp(new THREE.Vector3(0, 56, -24), 1 - Math.exp(-3.5 * dt));
      this.camera.lookAt(0, 0, -32);
      if (this.overviewTimer >= 1.8) {
        this.phase = "results";
        const coreTxt = this.coreHit ? " · Kärnträff!" : "";
        this.ctx.showResults(true, "Robotfältet: " + this.clearedTotal + " robotar (" + this.coveragePercent() + "%)" + coreTxt + " · " + this.score + " p");
        this.ctx.setChoice({
          left: "Spela igen",
          right: "Meny",
          prompt: "Vänster för att spela igen · Höger för meny",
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