import * as THREE from "three";
import { L } from "../../i18n/index";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import type { GameAudio } from "../../core/audio";
import type { BallReadyEvent, ShotEvent } from "../../core/events";
import { launchFromShot } from "../../physics/launch";
import { groundUnderPointer, type ClickSpot } from "../shared/clickPoint";
import { trajectory, trajectoryTo } from "./trajectory";
import type { GameMode } from "../types";
import { createAaaSceneHandle } from "../shared/aaaVisuals";
import { TrainWorld, elements } from "./TrainWorld";
import { ShotCamera } from "./shotCamera";
import { kidsRoundStarted, kidsClearTarget, kidsResult, kidsScreenOf, kidsTargetScreen } from "../../ui/kidsResult";
import { KidsRobotField } from "./KidsRobotField";
import { KidsToyStage } from "../shared/kidsToyStage";
import { isKidsMode } from "../../core/playerProfile";

import { robotEffect, type RobotEffect } from "./robotEffect";

type Phase = "travel" | "wait" | "ready" | "shot" | "resolve" | "results";

export type TrainStats = ReturnType<typeof trajectory>["stats"];
export type TrainHud = {
  station: (shot: number, name: string, color: number) => void;
  stats: (values: TrainStats) => void;
  score: (hits: number, total: number, progress: number) => void;
  setHint: (text: string) => void;
  showResults: (show: boolean, text?: string) => void;
};

/**
 * The robot swarm: the train pulls up five times, and each time one golf shot is sent through the
 * massed robots ahead with its own element (ice, fire, spikes, water). Played under "Robotfältet".
 */
export class TrainMode implements GameMode {
  readonly id: "train" | "robotfaltet";
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  private readonly world: TrainWorld;
  private readonly audio: GameAudio;
  private readonly hud: TrainHud;
  private readonly composer: EffectComposer;
  private readonly aaa: ReturnType<typeof createAaaSceneHandle>;
  private readonly rendererRef: THREE.WebGLRenderer;
  private readonly shotCam = new ShotCamera({
    teeOffset: new THREE.Vector3(0, 2.05, 6.2),
    teeLookOffset: new THREE.Vector3(0, 0.95, -18),
    baseFov: 56,
    zoomFov: 40,
    impactFov: 50,
    minHoldTime: 0.65,
    maxHoldTime: 1.05,
    holdFraction: 0.36,
    chaseBack: 9.2,
    chaseUp: 3.1,
    chaseSide: 2.7,
    minY: 2.1,
  });
  private phase: Phase = "travel";
  private shots = 0;
  private knockedTotal = 0;
  private hits = 0;
  /** What the ball itself ran over, before it blew up: that is what the praise is for. */
  private swept = 0;
  private effect: RobotEffect = "normal";
  private fuse = 0;
  private blastAge = -1;
  private readonly pullFrom = new THREE.Vector3();
  private readonly lookFrom = new THREE.Vector3();
  private element = 0;
  private timer = 0;
  private soundCooldown = 0;
  private path: THREE.Vector3[] = [];
  private cursor = 0;
  private duration = 0;
  private heading = 0;
  private speed = 0;
  private readonly previous = new THREE.Vector3();
  private readonly kidsField: KidsRobotField;
  private kidsStage: KidsToyStage | null = null;

  constructor(audio: GameAudio, hud: TrainHud, renderer: THREE.WebGLRenderer, id: "train" | "robotfaltet" = "train") {
    this.id = id;
    this.audio = audio;
    this.hud = hud;
    this.world = new TrainWorld();
    this.scene = this.world.scene;
    this.rendererRef = renderer;
    this.aaa = createAaaSceneHandle(this.scene, "night-train");
    this.camera = new THREE.PerspectiveCamera(56, 1, 0.1, 1250);
    this.composer = new EffectComposer(renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.kidsField = new KidsRobotField(this.world);
    this.composer.addPass(
      new UnrealBloomPass(new THREE.Vector2(1280, 720), 0.22, 0.28, 0.98),
    );
  }

  start(): void {
    this.restart();
  }

  gates(): { ready: boolean; shot: boolean } {
    return {
      ready:
        this.phase === "wait" ||
        this.phase === "ready",
      shot:
        this.phase === "wait" ||
        this.phase === "ready",
    };
  }

  onImpact(): void {
    if (this.phase === "ready") this.audio.hit();
  }

  onBallReady(_event: BallReadyEvent): void {
    if (this.phase !== "wait") return;
    this.phase = "ready";
    this.prompt();
  }

  private prompt() {
    this.hud.setHint(this.effect === "tnt" ? L("TNT · Hela fältet!", "TNT · Entire field!")
      : this.effect === "bomb" ? L("Bomb · Träffa en grupp!", "Bomb · Hit a group!")
      : L("Träffa robotarna!", "Hit the robots!"));
  }

  /** Shift + click: the ball is played to the spot under the mouse. */
  clickTarget(event: PointerEvent): ClickSpot | null {
    if (this.phase !== "ready" && this.phase !== "wait") return null;
    if (this.id === "robotfaltet" && isKidsMode()) {
      if (this.kidsStage) {
        const active = this.world.swarm.kidsActive();
        if (active && this.kidsStage.contains(event)) return { x: active.x, y: 0.48, z: active.z };
        return groundUnderPointer(event, this.camera, this.world.energy.position, { ground: 0.48, reach: 100, scene: this.scene });
      }
      // clicking a visible robot plays the ball to its feet
      for (const r of this.world.swarm.kidsRobots()) {
        const foot = new THREE.Vector3(r.pos.x, 0.48, r.pos.z);
        const top = kidsScreenOf(new THREE.Vector3(r.pos.x, 1.65 * r.scale, r.pos.z), this.camera);
        const bottom = kidsScreenOf(new THREE.Vector3(r.pos.x, 0, r.pos.z), this.camera);
        if (!top || !bottom) continue;
        const h = bottom.y - top.y;
        const chest = kidsScreenOf(new THREE.Vector3(r.pos.x, r.pos.y - 0.12 * r.scale, r.pos.z + 0.36 * r.scale), this.camera);
        const inBody = event.clientY >= top.y && event.clientY <= bottom.y && Math.abs(event.clientX - bottom.x) <= h * 0.42;
        const active = r.pos === this.world.swarm.kidsActive();
        const inRing = active && !!chest && Math.hypot(event.clientX - chest.x, event.clientY - chest.y) <= 100 * Math.min(1.25, Math.max(0.7, window.innerHeight / 1080));
        if (inBody || inRing) return { x: foot.x, y: foot.y, z: foot.z };
      }
    }
    return groundUnderPointer(event, this.camera, this.world.energy.position, { ground: 0.48, reach: 100, scene: this.scene });
  }

  onShot(event: ShotEvent): void {
    if (this.phase !== "ready" && this.phase !== "wait") return;
    this.kidsStage?.reset();
    if (event.side === "unknown") {
      this.hud.setHint(L("Kunde inte läsa riktningen. Slå igen!", "Could not read direction. Swing again!"));
      this.audio.retry();
      return;
    }
    this.phase = "shot";
    this.shots++;
    const flight = event.landAt
      ? trajectoryTo(this.world.energy.position.clone(), event.landAt)
      : trajectory(launchFromShot(event), this.world.energy.position, event.totalDistance);
    const launch = flight.stats.launch;
    this.heading = launch.direction;
    this.speed = launch.ballSpeedMs * 10;
    this.path = flight.path;
    this.duration = flight.duration;
    this.timer = 0;
    this.hud.stats(flight.stats);
    this.cursor = 1;
    this.soundCooldown = 0;
    this.hud.setHint("");
    this.audio.whoosh();
    this.shotCam.beginShot(
      this.camera,
      this.world.energy.position,
      this.path,
      this.duration,
      this.heading,
    );
  }

  update(dt: number): void {
    const w = this.world;
    w.animate(dt, ["travel", "ready", "wait"].includes(this.phase));
    if (this.phase === "results") {
      if ((this.timer -= dt) <= 0) this.restart();
    } else if (this.phase === "travel") {
      this.timer = Math.max(0, this.timer - dt);
      w.train.position.z =
        -this.shots * 100 + this.timer * this.timer * (this.shots ? 25 : 18);
      w.energy.position.z = w.train.position.z - 8;
      if (!this.timer) {
        this.phase = "wait";
        this.prompt();
      }
    } else if (this.phase === "shot") {
      this.advance(dt);
    } else if (this.phase === "resolve") {
      if (this.blastAge >= 0) {
        const previous = this.blastAge;
        this.blastAge += dt;
        // Let the robots clear the middle before the full-screen reward.
        if (w.swarm.kidsLayout && previous < .8 && this.blastAge >= .8)
          kidsResult("hit", kidsScreenOf(w.energy.position, this.camera));
      }
      if (this.fuse > 0) {
        this.fuse = Math.max(0, this.fuse - dt);
        if (!this.fuse) this.finishShot();
      } else this.timer -= dt;
      // kids: the next robot steps forward only once the celebration has played
      if (this.world.swarm.kidsLayout && this.timer < 0.9) this.world.swarm.kidsHold = false;
      if (this.timer <= 0) {
        if (this.shots === 5) {
          this.phase = "results";
          this.timer = 2.5;
          this.hud.setHint("");
          this.hud.showResults(
            true,
            L("Du slog ut ", "You knocked out ") + this.knockedTotal + L(" robotar på 5 slag", " robots in 5 shots"),
          );
        } else this.nextStation();
      }
    }
    if (
      this.phase === "shot" ||
      this.phase === "resolve" ||
      this.phase === "results" ||
      w.swarm.kidsLayout
    )
      w.swarm.update(dt);
    this.placeCamera(dt);
  }

  render(): void {
    const kids = this.id === "robotfaltet" && isKidsMode();
    this.syncKids();
    if (kids && (this.phase === "wait" || this.phase === "ready")) {
      this.kidsField.layout(this.camera);
      this.kidsField.apply(true, this.camera);
    }
    // kids: companions stay hidden in every phase, also during the celebration after a hit
    if (kids) this.kidsField.companions(this.camera);
    // kids: no foreground wireframe reticle; the glowing chest is the target
    this.kidsField.apply(kids, this.camera);
    if (kids) {
      if (!this.kidsStage) {
        this.kidsStage = new KidsToyStage("robot");
        this.world.scene.userData.kidsToyStage = this.kidsStage;
      }
      const ready = this.phase === "ready" || this.phase === "wait";
      let miss = 0;
      const end = this.path[this.path.length - 1];
      const active = this.world.swarm.kidsActive();
      if (end && active && Math.abs(end.x - active.x) > Math.max(1.8, this.world.swarm.kidsActiveScale() * .9)) {
        miss = THREE.MathUtils.clamp((end.x - active.x) / 25, -.4, .4);
      }
      this.kidsStage.render(this.rendererRef, this.camera.aspect, {
        ready,
        effect: this.effect,
        fuse: this.fuse,
        blastAge: this.blastAge,
        flight: this.phase === "shot" ? this.timer / Math.max(.001, this.duration) : null,
        miss,
        hero: !!active && !this.world.swarm.kidsHold && !this.world.swarm.kidsShotPendingCentre(),
      });
      if (ready && active) {
        const t = this.kidsStage.target();
        kidsTargetScreen(t, t.r * 2);
      } else kidsClearTarget();
      return;
    }
    this.aaa.ensure(this.rendererRef);
    const exposure = this.rendererRef.toneMappingExposure;
    if (kids) this.rendererRef.toneMappingExposure = exposure * 1.05;
    this.composer.render();
    if (kids) this.rendererRef.toneMappingExposure = exposure;
  }

  private syncKids(): void {
    const kids = this.id === "robotfaltet" && isKidsMode();
    const swarm = this.world.swarm;
    if (swarm.kidsLayout === kids) return;
    swarm.kidsLayout = kids;
    if (kids) this.kidsField.layout(this.camera);
    swarm.reset(this.world.energy.position.z, elements[this.element].impact);
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(height, 1);
    this.camera.updateProjectionMatrix();
    this.composer.setSize(width, height);
  }

  restart(): void {
    kidsRoundStarted();
    this.shots = this.knockedTotal = 0;
    this.hud.showResults(false);
    this.nextStation();
    this.camera.position.set(0, 4.2, 24);
    this.shotCam.snapToTee(this.camera, this.world.energy.position);
  }

  dispose(): void {
    this.kidsStage?.dispose();
    delete this.world.scene.userData.kidsToyStage;
    this.aaa.dispose();
    for (const pass of this.composer.passes) pass.dispose();
    this.composer.dispose();
    this.world.dispose();
  }

  private nextStation() {
    this.world.swarm.kidsLayout = this.id === "robotfaltet" && isKidsMode();
    this.phase = "travel";
    this.timer = this.shots ? 2 : 1;
    this.hits = 0;
    this.fuse = 0;
    this.blastAge = -1;
    this.effect = this.id === "robotfaltet" ? robotEffect(Math.random()) : "bomb";
    this.element = Math.floor(Math.random() * elements.length);
    this.hud.station(
      this.shots + 1,
      this.effect === "normal" ? elements[this.element].name : this.effect === "bomb" ? "Bomb" : "TNT",
      this.effect === "normal" ? elements[this.element].color : this.effect === "bomb" ? 0xffb52c : 0xff3838,
    );
    this.world.prepare(this.element, -this.shots * 100 - 8);
    this.hud.setHint(L("Tåget rullar vidare", "The train rolls on"));
  }

  private advance(dt: number) {
    const w = this.world;
    const ball = w.energy.position;
    const type = elements[this.element];
    this.soundCooldown -= dt;
    // Play back at a readable speed, sweeping every segment even on slow frames.
    const power = Math.min(1, this.speed / 700);
    const lift = type.lift * (1 + 0.5 * power);
    this.timer += dt;
    const frame =
      Math.min(1, this.timer / this.duration) * (this.path.length - 1);
    const start = ball.clone();
    let hits = 0;
    while (this.cursor <= frame) {
      const next = this.path[this.cursor];
      this.previous.copy(this.path[this.cursor - 1]);
      ball.copy(next);
      w.trace(this.previous, ball);
      hits += w.swarm.sweep(this.previous, ball, lift);
      this.cursor++;
    }
    if (this.cursor < this.path.length)
      ball.lerpVectors(
        this.path[this.cursor - 1],
        this.path[this.cursor],
        frame - this.cursor + 1,
      );
    const airborne = ball.y > 0.481;
    const spinDistance = airborne
      ? -Math.min(9 * dt, start.distanceTo(ball))
      : start.distanceTo(ball);
    w.roll(spinDistance, this.heading);
    if (this.cursor === this.path.length) {
      this.swept = this.hits + hits;
      this.phase = "resolve";
      this.timer = w.swarm.kidsLayout ? 2.6 : 1.65;
      if (this.effect === "tnt") {
        this.fuse = .8;
        this.pullFrom.copy(this.camera.position);
        this.camera.getWorldDirection(this.lookFrom).multiplyScalar(15).add(this.pullFrom);
        this.hud.setHint("TNT!");
      }
    } else if (hits && this.soundCooldown <= 0) {
      this.audio.robotImpact(type.impact);
      this.soundCooldown = 0.24;
    }
    if (hits) {
      this.hits += hits;
      this.knockedTotal += hits;
    }
    this.hud.score(this.hits, this.knockedTotal, this.cursor - 1);
    if (this.phase === "resolve" && !this.fuse) this.finishShot();
  }

  private finishShot() {
    const w = this.world;
    const ball = w.energy.position;
    const tnt = this.effect === "tnt";
    const kids = w.swarm.kidsLayout;
    // Keep the child aiming tolerance independent of the special effect.
    const landed = kids ? w.swarm.landKids(ball) : 0;
    const detonate = this.effect !== "normal" && (!kids || this.swept + landed > 0);
    const extra = detonate ? w.swarm.blast(ball, this.camera.position, tnt ? Infinity : 11) : 0;
    this.hits += extra + landed;
    this.knockedTotal += extra + landed;
    this.hud.score(this.hits, this.knockedTotal, this.cursor - 1);
    if (!kids || !detonate) kidsResult(this.hits > 0 ? "hit" : "miss", kidsScreenOf(ball, this.camera));
    w.energy.visible = false;
    if (detonate) {
      this.blastAge = 0;
      if (tnt) this.audio.tnt();
      else this.audio.explode();
      this.shotCam.triggerImpact(tnt ? .85 : .45, .7);
    }
    this.hud.setHint(
        this.hits >= 150
          ? L("Fantastiskt slag!", "Fantastic shot!")
          : this.hits
            ? L("Bra slag!", "Good shot!")
            : L("Prova lite längre!", "Try a little longer!"),
      );
  }

  private placeCamera(dt: number) {
    const w = this.world;
    const ball = w.energy.position;
    if (this.id === "robotfaltet" && isKidsMode() && (this.phase === "shot" || this.phase === "resolve" || this.phase === "results")) {
      // kids keep the whole formation in view, so the next robot can be seen stepping forward
      this.shotCam.updateTee(this.camera, new THREE.Vector3(0, 0.84, - (this.shots - 1) * 100 - 8), dt, false);
    } else if (this.phase === "resolve" && this.effect === "tnt") {
      const t = THREE.MathUtils.smoothstep(1 - this.fuse / .8, 0, 1);
      const z = -(this.shots - 1) * 100 - 8;
      const distance = 115 / (Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * Math.min(this.camera.aspect, 1.8));
      this.camera.position.lerpVectors(this.pullFrom, new THREE.Vector3(0, distance * .8, z - 50 + distance * .75), t);
      this.camera.lookAt(new THREE.Vector3(0, 0, z - 50).lerp(this.lookFrom, 1 - t));
    } else if (this.phase === "shot") {
      const progress = this.duration > 0 ? this.timer / this.duration : 1;
      this.shotCam.updateFlight(
        this.camera,
        ball,
        this.path,
        this.cursor,
        progress,
        dt,
      );
    } else if (this.phase === "resolve" || this.phase === "results") {
      const pullback =
        this.phase === "resolve" ? 1 - Math.max(0, this.timer) / 1.65 : 1;
      this.shotCam.updateResolve(this.camera, ball, pullback, dt);
    } else {
      this.shotCam.updateTee(
        this.camera,
        ball,
        dt,
        this.phase === "travel",
      );
    }
    w.atmosphere.group.position.set(this.camera.position.x, 0, this.camera.position.z);
  }
}

