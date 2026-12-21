import * as THREE from "three";
import type { GameAudio } from "../../core/audio";
import type { BallReadyEvent, ShotEvent } from "../../core/events";
import { clamp } from "../../core/events";
import { launchFromShot } from "../../physics/launch";
import { createSkyDome } from "../../render/sky";
import { AaaFxSystem, buildStadiumEnclosure, CameraShake, createAaaSceneHandle, GoalNetRig, type StadiumHandle } from "../shared/aaaVisuals";
import { getIceRinkTextures, getSnowflakeTexture } from "../shared/proceduralTextures";
import { BallTrail, createGolfBall, createGolfTee, createReadyRing, createTeeMat, disposeObject3D } from "../shared/golfBallMesh";
import type { GameMode, ModeContext, ShotStatsView } from "../types";

type Phase = "ready" | "glide" | "resolve" | "results";

type IceGate = {
  x: number;
  z: number;
  halfWidth: number;
  passed: boolean;
  leftMat: THREE.MeshStandardMaterial;
  rightMat: THREE.MeshStandardMaterial;
};

const CHECKIN_EVERY = 10; // endless: only a soft optional check-in every 10 shots
const GOAL_Z = -16; // closer shot so the big bandy goal fills the screen
const GOAL_HALF_W = 3.7; // big, wide, inviting bandy cage
const GOAL_H = 2.3;

export class BandyMode implements GameMode {
  readonly id = "bandy" as const;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(30, 1, 0.1, 260);

  private readonly audio: GameAudio;
  private readonly ctx: ModeContext;
  private readonly golfBall = createGolfBall(0.13);
  private readonly bandyBall = new THREE.Mesh(
    new THREE.SphereGeometry(0.19, 18, 14),
    new THREE.MeshStandardMaterial({ color: 0xff4e14, emissive: 0x701a00, roughness: 0.3 }),
  );
  private readonly tee = createGolfTee(0.11);
  private readonly teeMat = createTeeMat(0.46, 0x164a32);
  private readonly readyRing = createReadyRing(0xff7d3b, 0.36);
  private readonly trail = new BallTrail(0xff7d3b, 100);
  private readonly gatesGroup = new THREE.Group();
  private readonly aaa = createAaaSceneHandle(this.scene, "stadium-twilight");
  private readonly fx = new AaaFxSystem(130);
  private readonly shake = new CameraShake();
  private readonly netRig = new GoalNetRig(GOAL_HALF_W * 2, GOAL_H, 1.65, 0xf2f8ff);
  private stadium: StadiumHandle | null = null;
  private snowPoints: THREE.Points | null = null;
  private cheerTimer = 0;

  readonly iceGates: IceGate[] = [];
  phase: Phase = "ready";
  shots = 0;
  goals = 0;
  gatesPassedTotal = 0;
  score = 0;
  lastShotScored = false;
  lastShotGates = 0;

  private pos = new THREE.Vector3();
  private vel = new THREE.Vector3();
  private shotResolved = false;
  /** Deterministic 50% luck for non-ideal shots (alternates: first one goes in). */
  private luckFlip = false;
  private lucky(): boolean {
    this.luckFlip = !this.luckFlip;
    return this.luckFlip;
  }
  private assist: "none" | "bounce" | "curve" = "none";
  private assistTargetX = 0;
  private assistHint: string | null = null;
  private sidespinAccel = 0;
  private timer = 0;
  private lastStats: ShotStatsView | null = null;

  constructor(audio: GameAudio, ctx: ModeContext) {
    this.audio = audio;
    this.ctx = ctx;
    this.buildOutdoorRink();
  }

  private buildOutdoorRink(): void {
    this.scene.background = new THREE.Color(0x28568f);
    this.scene.fog = new THREE.Fog(0x7ca8d4, 72, 235);
    this.scene.add(createSkyDome(0x132f62, 0x7cb8ea, 0xc9e2f8));

    this.scene.add(new THREE.HemisphereLight(0xeef6ff, 0x6b92b8, 1.15));
    const sun = new THREE.DirectionalLight(0xfff0d4, 1.65);
    sun.position.set(20, 32, 16);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -22;
    sun.shadow.camera.right = 22;
    sun.shadow.camera.top = 22;
    sun.shadow.camera.bottom = -22;
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 85;
    sun.shadow.bias = -0.0006;
    this.scene.add(sun);
    const rimLight = new THREE.DirectionalLight(0x9bd0ff, 0.6);
    rimLight.position.set(16, 14, -26);
    this.scene.add(rimLight);

    // Snowbanks outside rink
    const snow = new THREE.Mesh(
      new THREE.PlaneGeometry(200, 220),
      new THREE.MeshStandardMaterial({ color: 0xeef5fc, roughness: 0.92 }),
    );
    snow.rotation.x = -Math.PI / 2;
    snow.position.set(0, -0.04, -24);
    this.scene.add(snow);

    // Large bright outdoor ice sheet
    const iceTex = getIceRinkTextures();
    if (iceTex) {
      iceTex.map.repeat.set(4, 7);
      if (iceTex.roughnessMap) iceTex.roughnessMap.repeat.set(4, 7);
      if (iceTex.bumpMap) iceTex.bumpMap.repeat.set(4, 7);
    }
    const ice = new THREE.Mesh(
      new THREE.PlaneGeometry(34, 62),
      new THREE.MeshStandardMaterial({
        color: iceTex ? 0xf5fbff : 0xdff3ff,
        ...(iceTex ? { map: iceTex.map, roughnessMap: iceTex.roughnessMap, bumpMap: iceTex.bumpMap, bumpScale: 0.012 } : {}),
        roughness: 0.24,
        metalness: 0.14,
      }),
    );
    ice.rotation.x = -Math.PI / 2;
    ice.position.set(0, 0, -18);
    ice.receiveShadow = true;
    this.scene.add(ice);

    // Crisp red & blue bandy rink markings
    const redLineMat = new THREE.MeshBasicMaterial({ color: 0xd63636 });
    const goalLine = new THREE.Mesh(new THREE.PlaneGeometry(34, 0.18), redLineMat);
    goalLine.rotation.x = -Math.PI / 2;
    goalLine.position.set(0, 0.015, GOAL_Z);
    this.scene.add(goalLine);

    const penaltyArc = new THREE.Mesh(
      new THREE.RingGeometry(8.5, 8.75, 36, 1, 0, Math.PI),
      redLineMat,
    );
    penaltyArc.rotation.x = -Math.PI / 2;
    penaltyArc.position.set(0, 0.015, GOAL_Z);
    this.scene.add(penaltyArc);

    // Low wooden snow-rink boards
    const boardMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 });
    for (const s of [-1, 1]) {
      const side = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.5, 62), boardMat);
      side.position.set(s * 17, 0.25, -18);
      this.scene.add(side);
    }

    // Wide red bandy goal
    const frameMat = new THREE.MeshStandardMaterial({ color: 0xd92929, roughness: 0.4 });
    for (const s of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, GOAL_H, 14), frameMat);
      post.position.set(s * GOAL_HALF_W, GOAL_H / 2, GOAL_Z);
      this.scene.add(post);
    }
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, GOAL_HALF_W * 2 + 0.26, 14), frameMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, GOAL_H, GOAL_Z);
    this.netRig.group.position.set(0, 0, GOAL_Z);
    this.scene.add(bar, this.netRig.group, this.fx.group);
    this.stadium = buildStadiumEnclosure({ variant: "bandy", halfWidth: 17.5, backZ: GOAL_Z - 6.5, frontZ: 8, crowdRows: 5 });
    this.scene.add(this.stadium.group);

    // Soft alpine snow flurries
    const snowCount = 160;
    const snowPos = new Float32Array(snowCount * 3);
    for (let i = 0; i < snowCount; i++) {
      snowPos[i * 3] = (Math.random() - 0.5) * 44;
      snowPos[i * 3 + 1] = Math.random() * 16;
      snowPos[i * 3 + 2] = -36 + Math.random() * 48;
    }
    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute("position", new THREE.BufferAttribute(snowPos, 3));
    const snowTex = getSnowflakeTexture();
    this.snowPoints = new THREE.Points(
      snowGeo,
      new THREE.PointsMaterial({
        color: 0xffffff,
        size: 0.22,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        ...(snowTex ? { map: snowTex } : {}),
      }),
    );
    this.scene.add(this.snowPoints);

    // Winter evergreen pines & floodlight towers
    const pineMat = new THREE.MeshStandardMaterial({ color: 0x265e3b, roughness: 0.85 });
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x45586b, roughness: 0.6 });
    const lightMat = new THREE.MeshBasicMaterial({ color: 0xfffbe0 });
    for (let i = 0; i < 12; i++) {
      const s = i % 2 === 0 ? -1 : 1;
      const z = -4 - i * 4.5;
      const pine = new THREE.Mesh(new THREE.ConeGeometry(2.0, 5.5, 8), pineMat);
      pine.position.set(s * 22, 2.75, z);
      this.scene.add(pine);
    }
    for (const sx of [-19, 19]) {
      for (const sz of [-10, -34]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.28, 15, 8), poleMat);
        pole.position.set(sx, 7.5, sz);
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.9, 0.5), lightMat);
        lamp.position.set(sx, 15.2, sz);
        this.scene.add(pole, lamp);
      }
    }

    this.bandyBall.visible = false;
    this.teeMat.position.set(0, 0.014, 2.5);
    this.readyRing.position.set(0, 0.032, 2.5);
    this.scene.add(this.gatesGroup, this.teeMat, this.readyRing, this.tee, this.golfBall, this.bandyBall, this.trail.line);
  }

  private buildGatesForShot(shotIdx: number): void {
    while (this.gatesGroup.children.length > 0) {
      const ch = this.gatesGroup.children[0];
      this.gatesGroup.remove(ch);
      disposeObject3D(ch);
    }
    this.iceGates.length = 0;

    const layouts: [number, number, number][][] = [
      [[0, -14, 2.4], [0, -24, 2.4]],
      [[-2.2, -15, 2.3], [1.4, -25, 2.3]],
      [[2.2, -15, 2.3], [-1.4, -25, 2.3]],
      [[0, -13, 2.2], [-2.5, -24, 2.2], [2.5, -24, 2.2]],
      [[0, -16, 2.1], [0, -26, 2.1]],
    ];
    const specs = layouts[shotIdx % layouts.length];
    for (const [gx, gzRaw, hw] of specs) {
      const gz = gzRaw * 0.5; // gates scaled to the closer goal
      const leftMat = new THREE.MeshStandardMaterial({ color: 0x38d0ff, emissive: 0x0090ff, emissiveIntensity: 1.5, roughness: 0.22, metalness: 0.2 });
      const rightMat = new THREE.MeshStandardMaterial({ color: 0x38d0ff, emissive: 0x0090ff, emissiveIntensity: 1.5, roughness: 0.22, metalness: 0.2 });
      const leftPost = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 1.5, 10), leftMat);
      leftPost.position.set(gx - hw, 0.75, gz);
      const rightPost = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 1.5, 10), rightMat);
      rightPost.position.set(gx + hw, 0.75, gz);
      const strip = new THREE.Mesh(
        new THREE.PlaneGeometry(hw * 2, 0.35),
        new THREE.MeshBasicMaterial({ color: 0x56dcff, transparent: true, opacity: 0.55 }),
      );
      strip.rotation.x = -Math.PI / 2;
      strip.position.set(gx, 0.02, gz);
      this.gatesGroup.add(leftPost, rightPost, strip);
      this.iceGates.push({ x: gx, z: gz, halfWidth: hw, passed: false, leftMat, rightMat });
    }
  }

  start(): void {
    this.restart();
  }

  restart(): void {
    this.shots = 0;
    this.luckFlip = false;
    this.goals = 0;
    this.gatesPassedTotal = 0;
    this.score = 0;
    this.lastShotScored = false;
    this.lastShotGates = 0;
    this.resetShot();
    this.ctx.showResults(false);
    this.ctx.showStats(null);
    this.ctx.setChoice(null);
    this.ctx.setHint("Bandy! Sikta genom portarna på isen och sätt bollen i mål!");
  }

  private resetShot(): void {
    this.shotResolved = false;
    this.lastShotScored = false;
    this.assist = "none";
    this.assistTargetX = 0;
    this.assistHint = null;
    this.sidespinAccel = 0;
    this.lastShotGates = 0;
    this.buildGatesForShot(this.shots);
    this.pos.set(0, 0.16, 2.5);
    this.vel.set(0, 0, 0);
    this.tee.position.set(0, 0, 2.5);
    this.tee.visible = true;
    this.golfBall.position.set(0, 0.18, 2.5);
    this.golfBall.visible = true;
    this.readyRing.visible = true;
    this.bandyBall.visible = false;
    this.trail.clear();
    this.camera.position.set(0, 2.5, 8.5);
    this.camera.lookAt(0, 1.0, GOAL_Z);
    this.phase = "ready";
  }

  gates(): { ready: boolean; shot: boolean } {
    const open = this.phase === "ready" || this.phase === "results";
    return { ready: open, shot: open };
  }

  onBallReady(_event: BallReadyEvent): void {
    if (this.phase === "ready") this.ctx.setHint("Skott " + (this.shots + 1) + " · Sikta genom isportarna!");
  }

  onImpact(): void {
    if (this.phase === "ready") this.audio.hit();
  }

  onShot(event: ShotEvent): void {
    if (this.phase !== "ready") return;
    this.shots += 1;
    this.shotResolved = false;
    this.lastShotScored = false;
    this.lastShotGates = 0;
    this.tee.visible = false;
    this.golfBall.visible = false;
    this.readyRing.visible = false;
    this.bandyBall.visible = true;
    this.trail.clear();

    const launch = launchFromShot(event);
    // Real struck shot: preserve soft/short speeds, loft, direction, and sidespin
    const speed = clamp(launch.ballSpeedMs * 0.72, 4.8, 44);
    const dir = clamp(launch.direction * 0.36, -0.48, 0.48);
    const vy = clamp(Math.sin(launch.launchAngle) * speed * 0.42, 0, 5.2);
    this.pos.set(0, 0.16, 2.5);
    this.vel.set(Math.sin(dir) * speed, vy, -Math.cos(dir) * speed);
    this.sidespinAccel = clamp(launch.sidespinRpm * 0.0008, -3.5, 3.5);

    const dist = 2.5 - GOAL_Z; // 36.5 m
    const predictedX = Math.tan(dir) * dist;
    const isShort = speed < 9.4;
    const isWide = Math.abs(predictedX) > GOAL_HALF_W - 0.25;

    this.assist = "none";
    this.assistHint = null;
    if (isShort) {
      if (this.lucky()) {
        this.assist = "bounce";
        this.assistTargetX = clamp(predictedX, -GOAL_HALF_W * 0.6, GOAL_HALF_W * 0.6);
        this.assistHint = "MÅÅÅL! Den studsade hela vägen in!";
      }
    } else if (isWide && Math.abs(predictedX) <= GOAL_HALF_W + 12) {
      if (this.lucky()) {
        this.assist = "curve";
        this.assistTargetX = Math.sign(dir || 1) * (GOAL_HALF_W * 0.5);
        this.assistHint = "MÅÅÅL! Vilken skruv in i mål!";
      }
    }
    this.bandyBall.position.copy(this.pos);
    this.phase = "glide";
    this.audio.whoosh();
    this.lastStats = {
      shotLabel: "Bandy " + this.shots,
      measured: event.totalDistance !== undefined,
      distanceM: event.totalDistance ?? Math.round(launch.ballSpeedMs * 2.4),
      ballSpeedMs: launch.ballSpeedMs,
      launchAngleDeg: (launch.launchAngle * 180) / Math.PI,
      scoreLabel: "Poäng",
      scoreValue: String(this.score),
    };
    this.ctx.showStats(this.lastStats);
  }

  private finishShot(scored: boolean, luckyHint?: string): void {
    if (this.shotResolved) return; // Guarantee goal counted EXACTLY ONCE
    this.shotResolved = true;

    this.lastShotScored = scored;
    if (scored) {
      this.goals += 1;
      this.cheerTimer = 1.6;
      this.netRig.triggerImpact(this.pos.x, this.pos.y - GOAL_H * 0.5, 1.35);
      this.fx.burstIceSpray(new THREE.Vector3(this.pos.x, 0.2, GOAL_Z), 0, -1, 24);
      this.fx.burstConfetti(new THREE.Vector3(this.pos.x, GOAL_H * 0.75, GOAL_Z), 38);
      this.fx.spawnShockwave(new THREE.Vector3(this.pos.x, 0.08, GOAL_Z), 0x38bdf8, 3.0);
      this.shake.kick(0.45);
      const bonus = this.lastShotGates > 0 ? 100 : 50;
      this.score += bonus;
      this.audio.goal();
      this.ctx.setHint(this.lastShotGates > 0 ? "PORT-MÅÅÅL! +" + bonus + " poäng!" : (luckyHint ?? "MÅÅÅL! Snyggt bandyskott!"));
    } else {
      this.audio.retry();
      this.ctx.setHint(this.lastShotGates > 0 ? "Snyggt genom porten! Lite närmare mål nästa gång!" : "Utanför mål! Sikta genom portarna!");
    }
    if (this.lastStats) {
      this.lastStats = { ...this.lastStats, scoreValue: String(this.score) };
      this.ctx.showStats(this.lastStats);
    }
    this.phase = "resolve";
    this.timer = 0;
  }

  update(dt: number): void {
    this.netRig.update(dt);
    this.fx.update(dt);
    this.cheerTimer = Math.max(0, this.cheerTimer - dt);
    this.stadium?.update(dt, this.cheerTimer > 0 ? 1 : 0);
    this.shake.update(dt);
    if (this.snowPoints) {
      const pos = this.snowPoints.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        let y = pos.getY(i) - dt * (1.1 + (i % 4) * 0.25);
        let x = pos.getX(i) + Math.sin(y * 0.8 + i) * dt * 0.35;
        if (y < 0.05) y = 15.5;
        if (x > 22) x = -22;
        if (x < -22) x = 22;
        pos.setXY(i, x, y);
      }
      pos.needsUpdate = true;
    }
    if (this.phase === "glide") {
      const prevZ = this.pos.z;
      const prevX = this.pos.x;
      const progress = clamp((2.5 - prevZ) / (2.5 - GOAL_Z), 0, 1);

      // Natural player sidespin + smooth forgiving curve after initial struck flight
      this.vel.x += this.sidespinAccel * dt;
      if (this.assist === "curve" && progress > 0.2) {
        const vz = Math.max(-this.vel.z, 5.0);
        const tRem = Math.max(0.1, (prevZ - GOAL_Z) / vz);
        const projX = prevX + this.vel.x * tRem;
        const ax = clamp((2 * (this.assistTargetX - projX)) / (tRem * tRem), -55, 55);
        this.vel.x += ax * dt;
      }

      // Long low-friction ice glide
      const drag = Math.exp(-0.22 * dt);
      this.vel.x *= drag;
      this.vel.z *= drag;
      if (this.pos.y > 0.16 || this.vel.y > 0) {
        this.vel.y -= 9.81 * dt;
      }
      this.pos.addScaledVector(this.vel, dt);
      if (this.pos.y <= 0.16) {
        this.pos.y = 0.16;
        if (this.assist === "bounce" && this.pos.z > GOAL_Z && -this.vel.z < 9.5) {
          // Lively physical forward hop along the ice
          this.vel.y = 2.9;
          this.vel.z = -Math.max(-this.vel.z + 2.5, 10.5);
          const tRem = Math.max(0.3, (this.pos.z - GOAL_Z) / (-this.vel.z));
          this.vel.x = clamp((this.assistTargetX - this.pos.x) / tRem, -3.5, 3.5);
        } else {
          this.vel.y = Math.abs(this.vel.y) > 0.6 ? -this.vel.y * 0.38 : 0;
        }
      }
      // Side boards soft bounce
      if (Math.abs(this.pos.x) > 16.5) {
        this.pos.x = Math.sign(this.pos.x) * 16.5;
        this.vel.x *= -0.7;
        this.audio.boardBounce();
      }

      this.bandyBall.position.copy(this.pos);
      this.trail.push(this.pos.x, this.pos.y, this.pos.z);

      // Check ice gates
      for (const gate of this.iceGates) {
        if (gate.passed) continue;
        if (prevZ > gate.z && this.pos.z <= gate.z && Math.abs(this.pos.x - gate.x) <= gate.halfWidth) {
          gate.passed = true;
          this.lastShotGates += 1;
          this.gatesPassedTotal += 1;
          this.score += 25;
          gate.leftMat.color.setHex(0xffd23f);
          gate.leftMat.emissive.setHex(0xff9a00);
          gate.rightMat.color.setHex(0xffd23f);
          gate.rightMat.emissive.setHex(0xff9a00);
          this.audio.gate();
          this.fx.burstSparks(new THREE.Vector3(this.pos.x, 0.5, gate.z), 0xffd23f, 16);
          this.fx.spawnShockwave(new THREE.Vector3(this.pos.x, 0.06, gate.z), 0xffd23f, 2.2);
        }
      }

      this.camera.position.lerp(new THREE.Vector3(this.pos.x * 0.4, 3.0, Math.max(GOAL_Z + 8, this.pos.z + 7.5)), 1 - Math.exp(-5 * dt));
      this.camera.lookAt(this.pos.x * 0.5, 0.9, GOAL_Z);

      if (!this.shotResolved && prevZ > GOAL_Z && this.pos.z <= GOAL_Z) {
        const ax = Math.abs(this.pos.x);
        const inGoal = ax <= GOAL_HALF_W + 0.25 && this.pos.y <= GOAL_H + 0.25;
        if (inGoal) this.finishShot(true, this.assistHint ?? undefined);
        else this.finishShot(false);
      } else if (!this.shotResolved && Math.hypot(this.vel.x, this.vel.z) < 0.7) {
        this.finishShot(false);
      }
    } else if (this.phase === "resolve") {
      this.timer += dt;
      if (this.timer >= 0.95) {
        this.resetShot();
        if (this.shots % CHECKIN_EVERY === 0) {
          // Soft optional check-in: primary choice keeps shooting
          this.phase = "results";
          this.audio.cheer();
          this.ctx.setChoice({
            left: "Fortsätt skjuta",
            right: "Meny",
            prompt: this.goals + " mål på " + this.shots + " skott! Vänster = fortsätt · Höger = meny",
            onLeft: () => {
              this.ctx.setChoice(null);
              this.resetShot();
              this.ctx.setHint("Kör på! Mål: " + this.goals);
            },
            onRight: () => this.ctx.enterWorld(),
            onStraightDouble: () => this.ctx.enterWorld(),
          });
        } else {
          this.ctx.setHint("Skott " + (this.shots + 1) + " · Mål: " + this.goals + " · Portar: " + this.gatesPassedTotal);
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