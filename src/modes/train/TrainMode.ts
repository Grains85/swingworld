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
import { kidsResult, kidsScreenOf } from "../../ui/kidsResult";
import { isKidsMode } from "../../core/playerProfile";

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
  private element = 0;
  private timer = 0;
  private soundCooldown = 0;
  private path: THREE.Vector3[] = [];
  private cursor = 0;
  private duration = 0;
  private heading = 0;
  private speed = 0;
  private readonly previous = new THREE.Vector3();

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
        this.phase === "ready" ||
        this.phase === "results",
      shot:
        this.phase === "wait" ||
        this.phase === "ready" ||
        this.phase === "results",
    };
  }

  onImpact(): void {
    if (this.phase === "ready" || this.phase === "results") this.audio.hit();
  }

  onBallReady(_event: BallReadyEvent): void {
    if (this.phase !== "wait") return;
    this.phase = "ready";
    this.prompt();
  }

  private prompt() {
    this.hud.setHint(L("🤖 Träffa robotarna!", "🤖 Hit the robots!"));
  }

  /** Shift + click: the ball is played to the spot under the mouse. */
  clickTarget(event: PointerEvent): ClickSpot | null {
    if (this.phase !== "ready" && this.phase !== "wait") return null;
    return groundUnderPointer(event, this.camera, this.world.energy.position, { ground: 0.48, reach: 100 });
  }

  onShot(event: ShotEvent): void {
    if (this.phase !== "ready" && this.phase !== "wait") return;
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
    if (this.phase === "travel") {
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
      this.timer -= dt;
      if (this.timer <= 0) {
        if (this.shots === 5) {
          this.phase = "results";
          this.hud.setHint(L("Slå åt vänster eller höger", "Hit left or right"));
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
      this.phase === "results"
    )
      w.swarm.update(dt);
    this.placeCamera(dt);
  }

  render(): void {
    // kids in Robotfältet: the two faint headlight cones lie over the track and read as ghost robots
    // standing in front of the swarm, so they are hidden and the rows stay clear
    if (this.id === "robotfaltet" && isKidsMode()) {
      this.world.train.traverse((o) => {
        if (o.name === "train-headlight-beam") o.visible = false;
      });
    }
    this.aaa.ensure(this.rendererRef);
    this.composer.render();
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(height, 1);
    this.camera.updateProjectionMatrix();
    this.composer.setSize(width, height);
  }

  restart(): void {
    this.shots = this.knockedTotal = 0;
    this.hud.showResults(false);
    this.nextStation();
    this.camera.position.set(0, 4.2, 24);
    this.shotCam.snapToTee(this.camera, this.world.energy.position);
  }

  dispose(): void {
    this.aaa.dispose();
    for (const pass of this.composer.passes) pass.dispose();
    this.composer.dispose();
    this.world.dispose();
  }

  private nextStation() {
    this.phase = "travel";
    this.timer = this.shots ? 2 : 1;
    this.hits = 0;
    this.element = Math.floor(Math.random() * elements.length);
    this.hud.station(
      this.shots + 1,
      elements[this.element].name,
      elements[this.element].color,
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
      // the ball has stopped: it blows up, and takes the robots round it along
      this.phase = "resolve";
      this.timer = 1.65;
      this.swept = this.hits + hits;
      hits += w.swarm.blast(ball, this.camera.position);
      kidsResult(this.swept > 0 ? "hit" : "miss", kidsScreenOf(ball, this.camera));
      w.energy.visible = false;
      this.audio.explode();
      this.audio.tnt();
      this.shotCam.triggerImpact(0.62, 0.7);
    } else if (hits && this.soundCooldown <= 0) {
      this.audio.robotImpact(type.impact);
      this.soundCooldown = 0.24;
    }
    if (hits) {
      this.hits += hits;
      this.knockedTotal += hits;
    }
    this.hud.score(this.hits, this.knockedTotal, this.cursor - 1);
    if (this.phase === "resolve")
      this.hud.setHint(
        this.swept >= 150
          ? L("Fantastiskt slag!", "Fantastic shot!")
          : this.swept
            ? L("Bra slag!", "Good shot!")
            : L("Prova lite längre!", "Try a little longer!"),
      );
  }

  private placeCamera(dt: number) {
    const w = this.world;
    const ball = w.energy.position;
    if (this.phase === "shot") {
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

