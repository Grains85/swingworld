import * as THREE from "three";
import { L, t } from "../../i18n/index";
import { AaaFxSystem, buildCountrysideBackdrop, createAaaSceneHandle, type CountrysideHandle } from "../shared/aaaVisuals";
import { createAtmosphere, type AtmosphereHandle } from "../../core/atmosphere";
import { buildFlowerBox, buildNordicSpruce, buildOrganicDeciduousTree, buildWildflowerMeadow, createArenaSandMaterial, createPastureGroundMaterial } from "./ponyScenery";
import type { HorseAssets } from "../../core/assets";
import type { GameAudio } from "../../core/audio";
import type { BallReadyEvent, ShotEvent } from "../../core/events";
import { clamp, damp } from "../../core/events";
import { createBallState, stepBall, type BallState } from "../../physics/golfBall";
import { launchFromShot } from "../../physics/launch";
import { BallTrail, createGolfBall, createGolfTee, createReadyRing, disposeObject3D } from "../shared/golfBallMesh";
import type { GameMode, ModeContext } from "../types";
import { HorseActor } from "./HorseActor";

type Phase = "choose-course" | "ready" | "jump" | "land" | "victory" | "milestone" | "results";

type Obstacle = {
  group: THREE.Group;
  flagMat: THREE.MeshStandardMaterial;
  z: number;
  x: number;
  height: number;
  cleared: boolean;
};

export class KnattecupenMode implements GameMode {
  readonly id = "knattecupen" as const;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(52, 1, 0.1, 650);
  private readonly aaa = createAaaSceneHandle(this.scene, "countryside-golden");
  private atmosphere: AtmosphereHandle | null = null;
  private readonly fx = new AaaFxSystem(90);
  private countryside: CountrysideHandle | null = null;

  private readonly assets: HorseAssets;
  private readonly audio: GameAudio;
  private readonly ctx: ModeContext;
  private readonly ball = createGolfBall(0.095);
  private readonly tee = createGolfTee(0.11);
  private readonly readyRing = createReadyRing(0xffe46b, 0.3);
  private readonly trail = new BallTrail(0xfff0a8, 70);
  private horse: HorseActor | null = null;
  private obstacles: Obstacle[] = [];
  private confetti: THREE.Points | null = null;
  private confettiVel: Float32Array = new Float32Array(0);

  phase: Phase = "choose-course";
  freeJump = false;
  totalObstacles = 5;
  clearedCount = 0;
  currentIndex = 0;
  score = 0;

  private ballState: BallState | null = null;
  private jumpTimer = 0;
  private jumpDuration = 1.4;
  private jumpStart = new THREE.Vector3();
  private jumpEnd = new THREE.Vector3();
  private jumpHeight = 1.3;
  private jumpQuality: "small" | "good" | "great" = "good";
  private victoryAngle = 0;
  private victoryTimer = 0;
  private readonly camPos = new THREE.Vector3(0, 2.3, 12.2);
  private readonly camLook = new THREE.Vector3(0, 1.0, 0);

  constructor(assets: HorseAssets, audio: GameAudio, ctx: ModeContext) {
    this.assets = assets;
    this.audio = audio;
    this.ctx = ctx;
    this.buildArena();
  }

  private buildArena(): void {
    this.scene.background = new THREE.Color(0x88c9f8);
    this.scene.fog = new THREE.Fog(0xdce6d4, 185, 540);

    this.scene.add(new THREE.HemisphereLight(0xf6fbff, 0x4b873b, 1.15));
    const sun = new THREE.DirectionalLight(0xfff2d6, 1.5);
    sun.position.set(18, 28, 14);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0005;
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 90;
    const d = 32;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    this.scene.add(sun);
    this.atmosphere = createAtmosphere(this.scene, "sunny-countryside", { radius: 460, horizonY: -12 });
    this.countryside = buildCountrysideBackdrop({
      radius: 56,
      horizonVariant: "equestrian-arena",
      horizonRadius: 215,
      horizonHeight: 175,
      horizonBottomY: -56,
      horizonCenterZ: -35,
    });
    this.scene.add(this.countryside.group, this.fx.group);

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(420, 420),
      createPastureGroundMaterial(42, 42),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, 0, -35);
    ground.receiveShadow = true;
    this.scene.add(ground);

    const lane = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 110),
      createArenaSandMaterial(2.5, 20, 0xfaf2e2),
    );
    lane.rotation.x = -Math.PI / 2;
    lane.position.set(0, 0.01, -36);
    lane.receiveShadow = true;
    this.scene.add(lane);

    const railMat = new THREE.MeshStandardMaterial({ color: 0xf7f5ef, roughness: 0.6 });
    for (const side of [-1, 1]) {
      for (let z = 12; z >= -90; z -= 6) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.15, 0.16), railMat);
        post.position.set(side * 10.5, 0.58, z);
        post.castShadow = true;
        this.scene.add(post);
      }
      const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, 102), railMat);
      topRail.position.set(side * 10.5, 1.0, -39);
      this.scene.add(topRail);
      const midRail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 102), railMat);
      midRail.position.set(side * 10.5, 0.55, -39);
      this.scene.add(midRail);
    }

    for (let i = 0; i < 18; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const x = side * (16 + (i % 4) * 4.5);
      const z = 4 - i * 5.8;
      const tree =
        i % 3 === 0
          ? buildOrganicDeciduousTree("birch", i * 7 + 1).group
          : i % 3 === 1
            ? buildOrganicDeciduousTree("oak", i * 11 + 3).group
            : buildNordicSpruce(i * 13 + 5);
      tree.position.set(x, 0, z);
      tree.scale.setScalar(0.85 + (i % 3) * 0.14);
      this.scene.add(tree);
    }
    this.scene.add(
      buildWildflowerMeadow({
        count: 140,
        minX: -28,
        maxX: 28,
        minZ: -75,
        maxZ: 12,
        excludeRect: { minX: -10.5, maxX: 10.5, minZ: -80, maxZ: 14 },
        seed: 71,
      }),
    );

    this.scene.add(this.readyRing, this.tee, this.ball, this.trail.line);
  }

  private buildObstacles(count: number): void {
    for (const obs of this.obstacles) {
      this.scene.remove(obs.group);
      disposeObject3D(obs.group);
    }
    this.obstacles = [];

    const postMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 });
    const redMat = new THREE.MeshStandardMaterial({ color: 0xe03d34, roughness: 0.45 });
    const blueMat = new THREE.MeshStandardMaterial({ color: 0x2f79d8, roughness: 0.45 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xf4c542, roughness: 0.4 });

    for (let i = 0; i < count; i++) {
      const group = new THREE.Group();
      const z = -2 - i * 14;
      const x = Math.sin(i * 1.15) * 1.8;
      const height = 0.85 + Math.min(0.45, i * 0.08);
      group.position.set(x, 0, z);

      for (const s of [-1, 1]) {
        const std = new THREE.Mesh(new THREE.BoxGeometry(0.22, height + 0.55, 0.22), postMat);
        std.position.set(s * 2.4, (height + 0.55) / 2, 0);
        std.castShadow = true;
        group.add(std);
        const fb = buildFlowerBox(0.95, i * 3 + (s > 0 ? 1 : 0));
        fb.position.set(s * 2.55, 0, 0.28);
        group.add(fb);
      }

      const barColor = i % 3 === 0 ? redMat : i % 3 === 1 ? blueMat : goldMat;
      for (let b = 0; b < 2; b++) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 4.7, 10), b === 0 ? barColor : postMat);
        pole.rotation.z = Math.PI / 2;
        pole.position.y = height - b * 0.34;
        pole.castShadow = true;
        group.add(pole);
      }

      const flagPole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.1, 6), postMat);
      flagPole.position.set(2.4, height + 0.9, 0);
      const flagMat = new THREE.MeshStandardMaterial({ color: 0xe6493a, roughness: 0.5, side: THREE.DoubleSide });
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.68, 0.42), flagMat);
      flag.position.set(2.74, height + 1.2, 0);
      group.add(flagPole, flag);

      this.scene.add(group);
      this.obstacles.push({ group, flagMat, z, x, height, cleared: false });
    }
  }

  private spawnHorse(): void {
    if (this.horse) this.scene.remove(this.horse.root);
    this.horse = new HorseActor(this.assets.sol, "sol");
    this.horse.position.set(-1.8, 0, 5.5);
    this.horse.play("Idle");
    this.scene.add(this.horse.root);
  }

  private spawnConfetti(center: THREE.Vector3): void {
    if (this.confetti) {
      this.scene.remove(this.confetti);
      this.confetti.geometry.dispose();
      (this.confetti.material as THREE.Material).dispose();
    }
    const count = 120;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    this.confettiVel = new Float32Array(count * 3);
    const palette = [0xffd23f, 0xff5964, 0x3bceac, 0x4ea8de, 0xffffff];
    const c = new THREE.Color();
    for (let i = 0; i < count; i++) {
      pos[i * 3] = center.x + (Math.random() - 0.5) * 6;
      pos[i * 3 + 1] = 2 + Math.random() * 4;
      pos[i * 3 + 2] = center.z + (Math.random() - 0.5) * 6;
      this.confettiVel[i * 3] = (Math.random() - 0.5) * 3;
      this.confettiVel[i * 3 + 1] = 2 + Math.random() * 3.5;
      this.confettiVel[i * 3 + 2] = (Math.random() - 0.5) * 3;
      c.setHex(palette[i % palette.length]);
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;
    }
    const geom = new THREE.BufferGeometry();
    geom.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geom.setAttribute("color", new THREE.BufferAttribute(col, 3));
    this.confetti = new THREE.Points(geom, new THREE.PointsMaterial({ size: 0.28, vertexColors: true }));
    this.scene.add(this.confetti);
  }

  start(): void {
    this.restart();
  }

  restart(): void {
    this.clearedCount = 0;
    this.currentIndex = 0;
    this.score = 0;
    this.ballState = null;
    this.trail.clear();
    this.ctx.showResults(false);
    this.ctx.showStats(null);
    this.buildObstacles(5);
    this.spawnHorse();
    this.positionForObstacle(0);
    this.phase = "choose-course";
    this.ctx.setHint(L("Välj hopprunda eller fri hoppning!", "Choose a jump round or free jumping!"));
    this.ctx.setChoice({
      left: L("Hopprunda (5)", "Jump round (5)"),
      right: L("Fri hoppning", "Free jump"),
      prompt: L("Slå vänster för 5 hinder eller höger för fri hoppning", "Hit left for 5 fences or right for free jumping"),
      onLeft: () => this.beginCourse(false, 5),
      onRight: () => this.beginCourse(true, 6),
      onStraightDouble: () => this.ctx.enterWorld(),
    });
  }

  beginCourse(free: boolean, count = 5): void {
    this.freeJump = free;
    this.totalObstacles = count;
    this.clearedCount = 0;
    this.currentIndex = 0;
    this.score = 0;
    this.buildObstacles(count);
    this.positionForObstacle(0);
    this.phase = "ready";
    this.ctx.setChoice(null);
    this.ctx.setHint(free ? L("Fri hoppning! Slå bollen för att hoppa!", "Free jumping! Hit the ball to jump!") : L("Hinder 1 / ", "Fence 1 / ") + this.totalObstacles + L(" · Slå bollen!", " · Hit the ball!"));
  }

  private positionForObstacle(index: number): void {
    const obs = this.obstacles[index % this.obstacles.length];
    if (!obs) return;
    const teeZ = obs.z + 7.5;
    this.tee.position.set(obs.x, 0, teeZ);
    this.tee.visible = true;
    this.ball.position.set(obs.x, 0.14, teeZ);
    this.ball.visible = true;
    this.trail.clear();

    if (this.horse) {
      this.horse.position.set(obs.x - 1.6, 0, teeZ + 0.6);
      this.horse.root.position.copy(this.horse.position);
      this.horse.root.rotation.y = Math.atan2(obs.x - this.horse.position.x, obs.z - this.horse.position.z);
      this.horse.play("Idle");
      this.horse.setLookTarget(new THREE.Vector3(obs.x, obs.height, obs.z));
    }

    this.camPos.set(obs.x, 2.35, teeZ + 5.8);
    this.camLook.set(obs.x, 1.15, obs.z - 2.0);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  gates(): { ready: boolean; shot: boolean } {
    const open = this.phase === "ready" || this.phase === "choose-course" || this.phase === "results" || this.phase === "milestone";
    return { ready: open, shot: open };
  }

  onBallReady(_event: BallReadyEvent): void {
    if (this.phase !== "ready") return;
    const obs = this.obstacles[this.currentIndex % this.obstacles.length];
    if (this.horse && obs) {
      this.horse.setLookTarget(new THREE.Vector3(obs.x, obs.height + 0.4, obs.z));
      this.horse.play("Idle");
      this.audio.nicker();
    }
  }

  onImpact(): void {
    if (this.phase === "ready") {
      this.audio.hit();
      this.horse?.play("Gallop");
    }
  }

  onShot(event: ShotEvent): void {
    if (this.phase !== "ready") return;
    const obs = this.obstacles[this.currentIndex % this.obstacles.length];
    if (!obs) return;

    const launch = launchFromShot(event);
    this.ballState = createBallState(
      { x: this.ball.position.x, y: 0.14, z: this.ball.position.z },
      clamp(launch.ballSpeedMs * 0.45, 5, 32),
      clamp(launch.launchAngle, 0.04, 0.55),
      clamp(launch.direction * 0.5, -0.55, 0.55),
      launch.backspinRpm,
      launch.sidespinRpm,
    );
    this.tee.visible = false;

    const power = clamp(launch.ballSpeedMs / 38, 0.15, 1.2);
    const accuracy = 1 - clamp(Math.abs(launch.direction) / 0.65, 0, 0.7);
    if (event.speed < 0.22 || launch.ballSpeedMs < 11) {
      this.jumpQuality = "small";
      this.jumpHeight = obs.height + 0.35;
      this.score += 10;
      this.ctx.setHint(L("Gulligt minihopp! Ponnyn skuttar över!", "Cute mini-hop! The pony skips right over!"));
    } else if (power > 0.65 && accuracy > 0.65) {
      this.jumpQuality = "great";
      this.jumpHeight = obs.height + 1.35;
      this.score += 30;
      this.ctx.setHint(L("Superhopp! Rakt över hindret!", "Super jump! Straight over the fence!"));
    } else {
      this.jumpQuality = "good";
      this.jumpHeight = obs.height + 0.85;
      this.score += 20;
      this.ctx.setHint(L("Snyggt språng!", "Lovely leap!"));
    }

    this.jumpStart.copy(this.horse ? this.horse.position : this.ball.position);
    this.jumpEnd.set(obs.x, 0, obs.z - 5.2);
    this.jumpDuration = this.jumpQuality === "small" ? 1.55 : 1.3;
    this.jumpTimer = 0;
    this.phase = "jump";
    this.audio.jump();

    const estDist = event.totalDistance ?? Math.round(launch.ballSpeedMs * 2.1);
    this.ctx.showStats({
      shotLabel: this.freeJump ? L("Hopp ", "Jump ") + (this.clearedCount + 1) : L("Hinder ", "Fence ") + (this.currentIndex + 1) + " / " + this.totalObstacles,
      measured: event.totalDistance !== undefined,
      distanceM: estDist,
      ballSpeedMs: launch.ballSpeedMs,
      launchAngleDeg: (launch.launchAngle * 180) / Math.PI,
      scoreLabel: L("Poäng", "Score"),
      scoreValue: String(this.score),
    });
  }

  update(dt: number): void {
    this.countryside?.update(dt);
    this.fx.update(dt);
    this.horse?.update(dt);

    if (this.ballState) {
      const step = stepBall(this.ballState, dt, 0.095);
      this.ball.position.set(this.ballState.pos.x, this.ballState.pos.y, this.ballState.pos.z);
      this.trail.push(this.ball.position.x, this.ball.position.y, this.ball.position.z);
      if (step.stopped) this.ballState = null;
    }

    if (this.phase === "jump" && this.horse) {
      this.jumpTimer += dt;
      const t = clamp(this.jumpTimer / this.jumpDuration, 0, 1);
      this.horse.position.lerpVectors(this.jumpStart, this.jumpEnd, t);
      const arc = Math.sin(t * Math.PI);
      const jumpY = arc * this.jumpHeight;
      this.horse.root.position.set(this.horse.position.x, jumpY, this.horse.position.z);
      this.horse.root.rotation.x = Math.cos(t * Math.PI) * -0.24;
      this.horse.root.rotation.y = Math.atan2(this.jumpEnd.x - this.jumpStart.x, this.jumpEnd.z - this.jumpStart.z);

      const obs = this.obstacles[this.currentIndex % this.obstacles.length];
      if (obs && !obs.cleared && t >= 0.55) {
        obs.cleared = true;
        obs.flagMat.color.setHex(0xffd23f);
        this.clearedCount += 1;
        this.audio.cheer();
      }

      const targetCam = new THREE.Vector3(this.horse.position.x + 2.6, 2.6 + jumpY * 0.4, this.horse.position.z + 6.4);
      this.camera.position.lerp(targetCam, 1 - Math.exp(-5 * dt));
      this.camLook.lerp(new THREE.Vector3(this.horse.position.x, 1.1 + jumpY * 0.5, this.horse.position.z - 1.5), 1 - Math.exp(-6 * dt));
      this.camera.lookAt(this.camLook);

      if (t >= 1) {
        this.horse.root.rotation.x = 0;
        this.horse.root.position.y = 0;
        this.phase = "land";
        this.jumpTimer = 0;
      }
    } else if (this.phase === "land") {
      this.jumpTimer += dt;
      if (this.jumpTimer >= 0.55) {
        this.currentIndex += 1;
        if (!this.freeJump && this.currentIndex >= this.totalObstacles) {
          this.phase = "victory";
          this.victoryAngle = 0;
          this.victoryTimer = 0;
          this.audio.cheer();
          this.ctx.setHint(L("Ärevarv! Alla hinder klarade!", "Victory lap! All fences cleared!"));
          if (this.horse) {
            this.horse.play("Gallop");
            this.spawnConfetti(this.horse.position);
          }
        } else if (this.freeJump && this.clearedCount > 0 && this.clearedCount % 5 === 0) {
          this.phase = "milestone";
          this.ctx.setHint(this.clearedCount + L(" hinder klarade! Vill du hoppa mer?", " fences cleared! Want to jump more?"));
          this.ctx.setChoice({
            left: L("Hoppa mer", "Jump more"),
            right: t("common.menu"),
            prompt: L("Vänster för att fortsätta · Höger för meny", "Left to continue · Right for menu"),
            onLeft: () => {
              this.currentIndex = 0;
              for (const o of this.obstacles) {
                o.cleared = false;
                o.flagMat.color.setHex(0xe6493a);
              }
              this.positionForObstacle(0);
              this.phase = "ready";
              this.ctx.setChoice(null);
              this.ctx.setHint(L("Fri hoppning! Slå bollen!", "Free jumping! Hit the ball!"));
            },
            onRight: () => this.ctx.enterWorld(),
            onStraightDouble: () => this.ctx.enterWorld(),
          });
        } else {
          if (this.currentIndex >= this.obstacles.length) {
            this.currentIndex = 0;
            for (const o of this.obstacles) {
              o.cleared = false;
              o.flagMat.color.setHex(0xe6493a);
            }
          }
          this.positionForObstacle(this.currentIndex);
          this.phase = "ready";
          this.ctx.setHint(
            this.freeJump
              ? L("Hopp ", "Jump ") + (this.clearedCount + 1) + L(" · Slå bollen!", " · Hit the ball!")
              : L("Hinder ", "Fence ") + (this.currentIndex + 1) + " / " + this.totalObstacles + L(" · Slå bollen!", " · Hit the ball!"),
          );
        }
      }
    } else if (this.phase === "victory" && this.horse) {
      this.victoryTimer += dt;
      this.victoryAngle += dt * 1.45;
      const centerZ = this.obstacles[this.obstacles.length - 1]?.z ?? -50;
      const rx = Math.cos(this.victoryAngle) * 5.2;
      const rz = centerZ - 4 + Math.sin(this.victoryAngle) * 5.2;
      this.horse.position.set(rx, 0, rz);
      this.horse.root.position.copy(this.horse.position);
      this.horse.root.rotation.y = Math.atan2(-Math.sin(this.victoryAngle), Math.cos(this.victoryAngle));
      this.camera.position.set(0, 4.5, centerZ + 8);
      this.camera.lookAt(rx, 1.1, rz);

      if (this.confetti) {
        const attr = this.confetti.geometry.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < attr.count; i++) {
          this.confettiVel[i * 3 + 1] -= 4.5 * dt;
          attr.setXYZ(
            i,
            attr.getX(i) + this.confettiVel[i * 3] * dt,
            Math.max(0.1, attr.getY(i) + this.confettiVel[i * 3 + 1] * dt),
            attr.getZ(i) + this.confettiVel[i * 3 + 2] * dt,
          );
        }
        attr.needsUpdate = true;
      }

      if (this.victoryTimer >= 1.9) {
        this.phase = "results";
        this.ctx.showResults(true, L("Knattecupen klar! ", "Junior Cup complete! ") + this.clearedCount + L(" hinder · ", " fences · ") + this.score + L(" poäng", " points"));
        this.ctx.setChoice({
          left: t("common.playAgain"),
          right: t("common.menu"),
          prompt: L("Vänster för att spela igen · Höger för meny", "Left to play again · Right for menu"),
          onLeft: () => this.restart(),
          onRight: () => this.ctx.enterWorld(),
          onStraightDouble: () => this.ctx.enterWorld(),
        });
      }
    } else {
      this.camera.position.y = damp(this.camera.position.y, this.camPos.y, 4, dt);
      this.camera.lookAt(this.camLook);
    }
  }

  render(renderer: THREE.WebGLRenderer): void {
    this.aaa.ensure(renderer);
    renderer.render(this.scene, this.camera);
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(height, 1);
    this.camera.updateProjectionMatrix();
  }

  dispose(): void {
    this.atmosphere?.dispose();
    this.atmosphere = null;
    this.aaa.dispose();
    this.fx.dispose();
    this.trail.dispose();
    disposeObject3D(this.scene);
  }
}