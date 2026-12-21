import * as THREE from "three";
import type { GameAudio } from "../../core/audio";
import type { BallReadyEvent, ShotEvent } from "../../core/events";
import { clamp } from "../../core/events";
import { launchFromShot } from "../../physics/launch";
import { BallTrail, createGolfBall, createGolfTee, createReadyRing, disposeObject3D } from "../shared/golfBallMesh";
import type { GameMode, ModeContext } from "../types";
import { trajectory } from "./trajectory";
import { GsproCamera } from "./gsproCamera";
import { createSkyDome } from "../../render/sky";
import { AaaFxSystem, CameraShake, createAaaSceneHandle } from "../shared/aaaVisuals";
import { getSoftGlowTexture } from "../shared/proceduralTextures";
import { addHorizonBackdrop } from "./trainScenery";

type Phase = "ready" | "shot" | "resolve" | "results";

type Zombie = {
  group: THREE.Group;
  hat: THREE.Mesh;
  bodyMat: THREE.MeshStandardMaterial;
  x: number;
  z: number;
  dancing: boolean;
  dancePhase: number;
  hatVelY: number;
};

const TOTAL_SHOTS = 5;

export class ZombieTrainMode implements GameMode {
  readonly id = "zombietaget" as const;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(56, 1, 0.1, 340);
  private readonly gsproCam = new GsproCamera({
    teeOffset: new THREE.Vector3(0, 2.9, 6.4),
    teeLookOffset: new THREE.Vector3(0, 1.0, -20),
    baseFov: 56,
    zoomFov: 41,
    impactFov: 50,
    minHoldTime: 0.45,
    maxHoldTime: 0.9,
    holdFraction: 0.34,
    chaseBack: 9.2,
    chaseUp: 2.6,
    chaseSide: 2.4,
    minY: 2.4,
  });

  private readonly audio: GameAudio;
  private readonly ctx: ModeContext;
  private readonly ball = createGolfBall(0.15);
  private readonly tee = createGolfTee(0.17);
  private readonly readyRing = createReadyRing(0x7bff6b, 0.44);
  private readonly trail = new BallTrail(0xff77e9, 95);
  private readonly zombies: Zombie[] = [];
  private readonly aaa = createAaaSceneHandle(this.scene, "night-train");
  private readonly fx = new AaaFxSystem(110);
  private readonly shake = new CameraShake();
  private confetti: THREE.Points | null = null;
  private confettiPos = new Float32Array(0);
  private confettiVel = new Float32Array(0);
  private confettiLife = new Float32Array(0);
  private confettiCursor = 0;

  phase: Phase = "ready";
  shots = 0;
  dancingTotal = 0;
  bestCombo = 0;
  currentCombo = 0;
  score = 0;

  private path: THREE.Vector3[] = [];
  private duration = 0;
  private timer = 0;
  private cursor = 1;
  private clock = 0;
  private soundCooldown = 0;

  constructor(audio: GameAudio, ctx: ModeContext) {
    this.audio = audio;
    this.ctx = ctx;
    this.buildNightWorld();
  }

  private buildNightWorld(): void {
    this.scene.background = new THREE.Color(0x1b1536);
    this.scene.fog = new THREE.Fog(0x231b46, 65, 250);

    this.scene.add(createSkyDome(0x120c2b, 0x35256b, 0x1a2634));
    this.scene.add(new THREE.HemisphereLight(0xa494ff, 0x1e3838, 1.15));
    const moonLight = new THREE.DirectionalLight(0xd9e8ff, 1.25);
    moonLight.position.set(-18, 34, -22);
    this.scene.add(moonLight);

    // Big friendly glowing cartoon moon
    const moon = new THREE.Mesh(
      new THREE.SphereGeometry(8.5, 20, 16),
      new THREE.MeshBasicMaterial({ color: 0xfff6c7 }),
    );
    moon.position.set(-28, 36, -95);
    this.scene.add(moon, this.fx.group);
    const glowTex = getSoftGlowTexture();
    if (glowTex) {
      const moonHalo = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: glowTex,
          color: 0xffeeb0,
          transparent: true,
          opacity: 0.55,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      moonHalo.position.copy(moon.position);
      moonHalo.scale.set(34, 34, 1);
      this.scene.add(moonHalo);
    }

    // Night-time grass & cobbled train lane
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(160, 180),
      new THREE.MeshStandardMaterial({ color: 0x203b3a, roughness: 0.92 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, 0, -45);
    this.scene.add(ground);

    const track = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 120),
      new THREE.MeshStandardMaterial({ color: 0x2c274d, roughness: 0.85 }),
    );
    track.rotation.x = -Math.PI / 2;
    track.position.set(0, 0.02, -45);
    this.scene.add(track);

    // Crooked playful streetlamps along both sides
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x3b355c, roughness: 0.7 });
    const bulbMat = new THREE.MeshBasicMaterial({ color: 0x56f5d5 });
    const fenceMat = new THREE.MeshStandardMaterial({ color: 0x4b3f6b, roughness: 0.85 });
    for (let i = 0; i < 10; i++) {
      const z = -6 - i * 10;
      for (const s of [-1, 1]) {
        const lamp = new THREE.Group();
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 4.2, 6), poleMat);
        post.position.y = 2.1;
        post.rotation.z = s * 0.08;
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.38, 10, 8), bulbMat);
        bulb.position.set(-s * 0.35, 4.2, 0);
        lamp.add(post, bulb);
        if (glowTex) {
          const lHalo = new THREE.Sprite(
            new THREE.SpriteMaterial({
              map: glowTex,
              color: 0x56f5d5,
              transparent: true,
              opacity: 0.55,
              depthWrite: false,
              blending: THREE.AdditiveBlending,
            }),
          );
          lHalo.position.set(-s * 0.35, 4.2, 0);
          lHalo.scale.set(2.8, 2.8, 1);
          lamp.add(lHalo);
        }
        lamp.position.set(s * 11, 0, z);
        this.scene.add(lamp);

        const picket = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.3, 0.8), fenceMat);
        picket.position.set(s * 10.2, 0.65, z + 3);
        picket.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.12;
        this.scene.add(picket);
      }
    }

    // Confetti pool
    const maxConf = 260;
    this.confettiPos = new Float32Array(maxConf * 3);
    this.confettiVel = new Float32Array(maxConf * 3);
    this.confettiLife = new Float32Array(maxConf);
    const colors = new Float32Array(maxConf * 3);
    const palette = [0xff6ad5, 0x56f5d5, 0xffe45e, 0x9b5de5, 0x00bbf9];
    const c = new THREE.Color();
    for (let i = 0; i < maxConf; i++) {
      this.confettiPos[i * 3 + 1] = -20;
      c.setHex(palette[i % palette.length]);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    const confGeo = new THREE.BufferGeometry();
    confGeo.setAttribute("position", new THREE.BufferAttribute(this.confettiPos, 3));
    confGeo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    this.confetti = new THREE.Points(confGeo, new THREE.PointsMaterial({ size: 0.34, vertexColors: true }));
    this.confetti.frustumCulled = false;
    const railMat = new THREE.MeshBasicMaterial({ color: 0x9b5cff, transparent: true, opacity: 0.55 });
    for (const sx of [-4.2, 4.2]) {
      const rail = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 96), railMat);
      rail.rotation.x = -Math.PI / 2;
      rail.position.set(sx, 0.03, -44);
      this.scene.add(rail);
    }
    this.readyRing.position.set(0, 0.032, 2.2);
    this.scene.add(this.readyRing);
    addHorizonBackdrop(this.scene, { centerZ: -45, innerRadius: 58, mountainColor: 0x2a2054, snowColor: 0xb7a6f0, pineColor: 0x1d4048, cloudColor: 0x6f65a6 });
    this.scene.add(this.confetti, this.tee, this.ball, this.trail.line);
  }

  private spawnZombies(): void {
    for (const z of this.zombies) {
      this.scene.remove(z.group);
      disposeObject3D(z.group);
    }
    this.zombies.length = 0;

    const headMat = new THREE.MeshStandardMaterial({ color: 0x7be07d, roughness: 0.55 });
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x1d1633 });
    const hatColors = [0xff6ad5, 0x56f5d5, 0xffe45e, 0x9b5de5];

    for (let row = 0; row < 12; row++) {
      const zPos = -7 - row * 5.2;
      for (let col = -2; col <= 2; col++) {
        const xPos = col * 2.8 + (row % 2) * 1.1;
        const group = new THREE.Group();
        group.position.set(xPos, 0, zPos);

        const bodyMat = new THREE.MeshStandardMaterial({ color: 0x5d4c8c, roughness: 0.65 });
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.75, 1.0, 0.55), bodyMat);
        body.position.y = 0.65;
        const head = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.68, 0.68), headMat);
        head.position.y = 1.5;
        for (const s of [-0.15, 0.15]) {
          const eye = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.05), eyeMat);
          eye.position.set(s, 1.55, 0.35);
          group.add(eye);
        }
        const hat = new THREE.Mesh(
          new THREE.ConeGeometry(0.38, 0.62, 8),
          new THREE.MeshStandardMaterial({ color: hatColors[(row + col + 10) % hatColors.length], roughness: 0.4 }),
        );
        hat.position.y = 2.15;
        group.add(body, head, hat);
        this.scene.add(group);

        this.zombies.push({
          group,
          hat,
          bodyMat,
          x: xPos,
          z: zPos,
          dancing: false,
          dancePhase: Math.random() * Math.PI * 2,
          hatVelY: 0,
        });
      }
    }
  }

  private burstConfetti(x: number, y: number, z: number): void {
    const maxConf = this.confettiLife.length;
    for (let i = 0; i < 14; i++) {
      const idx = this.confettiCursor % maxConf;
      this.confettiCursor += 1;
      this.confettiPos[idx * 3] = x;
      this.confettiPos[idx * 3 + 1] = y + 1.4;
      this.confettiPos[idx * 3 + 2] = z;
      this.confettiVel[idx * 3] = (Math.random() - 0.5) * 6;
      this.confettiVel[idx * 3 + 1] = 3.5 + Math.random() * 4.5;
      this.confettiVel[idx * 3 + 2] = (Math.random() - 0.5) * 6;
      this.confettiLife[idx] = 1.1;
    }
  }

  start(): void {
    this.restart();
  }

  restart(): void {
    this.shots = 0;
    this.dancingTotal = 0;
    this.bestCombo = 0;
    this.currentCombo = 0;
    this.score = 0;
    this.path = [];
    this.cursor = 1;
    this.spawnZombies();
    this.resetBall();
    this.phase = "ready";
    this.ctx.showResults(false);
    this.ctx.showStats(null);
    this.ctx.setChoice(null);
    this.ctx.setHint("Zombietåget! Väck sömniga zombier till dansfest (5 slag)");
  }

  private resetBall(): void {
    this.tee.position.set(0, 0, 2.2);
    this.tee.visible = true;
    this.ball.position.set(0, 0.3, 2.2);
    this.ball.visible = true;
    this.trail.clear();
    this.gsproCam.snapToTee(this.camera, this.ball.position);
  }

  gates(): { ready: boolean; shot: boolean } {
    const open = this.phase === "ready" || this.phase === "results";
    return { ready: open, shot: open };
  }

  onBallReady(_event: BallReadyEvent): void {
    if (this.phase === "ready") this.ctx.setHint("Slag " + (this.shots + 1) + " / " + TOTAL_SHOTS + " · Starta zombiedansen!");
  }

  onImpact(): void {
    if (this.phase === "ready") this.audio.hit();
  }

  onShot(event: ShotEvent): void {
    if (this.phase !== "ready") return;
    this.shots += 1;
    this.currentCombo = 0;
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
      scoreLabel: "Danspoäng",
      scoreValue: String(this.score),
    });
  }

  update(dt: number): void {
    this.fx.update(dt);
    this.shake.update(dt);
    this.clock += dt;
    this.soundCooldown = Math.max(0, this.soundCooldown - dt);

    for (const z of this.zombies) {
      if (!z.dancing) {
        z.group.rotation.z = Math.sin(this.clock * 1.4 + z.dancePhase) * 0.08;
      } else {
        z.dancePhase += dt * 9.5;
        z.group.position.y = Math.abs(Math.sin(z.dancePhase)) * 0.65;
        z.group.rotation.y += dt * 4.5;
        z.group.rotation.z = Math.sin(z.dancePhase) * 0.22;
        z.hat.position.y = 2.15 + Math.abs(Math.sin(z.dancePhase * 1.3)) * 0.7;
      }
    }

    if (this.confetti) {
      const attr = this.confetti.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < this.confettiLife.length; i++) {
        if (this.confettiLife[i] <= 0) continue;
        this.confettiLife[i] -= dt;
        this.confettiVel[i * 3 + 1] -= 7.5 * dt;
        this.confettiPos[i * 3] += this.confettiVel[i * 3] * dt;
        this.confettiPos[i * 3 + 1] = Math.max(0.05, this.confettiPos[i * 3 + 1] + this.confettiVel[i * 3 + 1] * dt);
        this.confettiPos[i * 3 + 2] += this.confettiVel[i * 3 + 2] * dt;
      }
      attr.needsUpdate = true;
    }

    if (this.phase === "shot" && this.path.length > 1) {
      this.timer += dt;
      const progress = clamp(this.timer / this.duration, 0, 1);
      const targetIdx = Math.min(this.path.length - 1, Math.floor(progress * (this.path.length - 1)));
      while (this.cursor <= targetIdx) {
        const a = this.path[this.cursor - 1];
        const b = this.path[this.cursor];
        const seg = new THREE.Line3(a, b);
        const near = new THREE.Vector3();
        for (const z of this.zombies) {
          if (z.dancing) continue;
          seg.closestPointToPoint(new THREE.Vector3(z.x, 1.0, z.z), true, near);
          if (Math.hypot(near.x - z.x, near.z - z.z) <= 2.6 && near.y < 3.8) {
            z.dancing = true;
          this.fx.burstSparks(new THREE.Vector3(z.x, 1.1, z.z), 0xff77e9, 10);
          this.fx.spawnShockwave(new THREE.Vector3(z.x, 0.08, z.z), 0x7bff6b, 2.0);
          this.shake.kick(0.14);
            z.bodyMat.color.setHex(0xff6ad5);
            z.bodyMat.emissive.setHex(0x6b1866);
            this.dancingTotal += 1;
            this.currentCombo += 1;
            this.bestCombo = Math.max(this.bestCombo, this.currentCombo);
            this.score += 10 + this.currentCombo * 5;
            this.burstConfetti(z.x, 0, z.z);
            if (this.soundCooldown <= 0) {
              this.audio.zombieDance();
              this.soundCooldown = 0.09;
            }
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
        this.gsproCam.triggerImpact(0.18, 0.25);
        this.timer = 0;
        this.ctx.setHint(this.currentCombo > 0 ? "Danskombo ×" + this.currentCombo + "! " + this.dancingTotal + " dansande vänner!" : "Prova rakt mot gänget nästa slag!");
      }
    } else if (this.phase === "resolve") {
      this.timer += dt;
      this.gsproCam.updateResolve(this.camera, this.ball.position, this.timer / 0.75, dt);
      if (this.timer >= 0.75) {
        if (this.shots >= TOTAL_SHOTS) {
          this.phase = "results";
          this.audio.cheer();
          this.ctx.showResults(true, "Zombietåget: " + this.dancingTotal + " dansande vänner · Bästa kombo ×" + this.bestCombo + " · " + this.score + " p");
          this.ctx.setChoice({
            left: "Spela igen",
            right: "Meny",
            prompt: "Vänster för att spela igen · Höger för meny",
            onLeft: () => this.restart(),
            onRight: () => this.ctx.enterWorld(),
            onStraightDouble: () => this.ctx.enterWorld(),
          });
        } else {
          this.resetBall();
          this.phase = "ready";
          this.ctx.setHint("Slag " + (this.shots + 1) + " / " + TOTAL_SHOTS + " · Fler zombier vill dansa!");
        }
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