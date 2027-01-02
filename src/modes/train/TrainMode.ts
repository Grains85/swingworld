import { partyAssistance } from "../../core/party";
import * as THREE from "three";
import { L } from "../../i18n/index";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { CopyShader } from "three/addons/shaders/CopyShader.js";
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
import { kidsRoundStarted, kidsClearTarget, kidsResult, kidsScreenOf, kidsTarget } from "../../ui/kidsResult";

import { RobotHighlight } from "./robotHighlight";
import { robotBlast } from "./robotBlast";
import { robotEffect, type RobotEffect } from "./robotEffect";

type Phase = "travel" | "wait" | "ready" | "shot" | "resolve" | "results";

export type TrainStats = ReturnType<typeof trajectory>["stats"];
export type TrainHud = {
  station: (shot: number, name: string, color: number) => void;
  stats: (values: TrainStats) => void;
  score: (hits: number, total: number, progress: number) => void;
  setHint: import("../types").ModeContext["setHint"];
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
  private readonly highlight = new RobotHighlight();
  private readonly rainbowDir = new THREE.Vector3();
  private readonly rainbowStart = new THREE.Vector3();
  private readonly vortexDuration = 1.4;
  private effect: RobotEffect = "normal";
  private fuse = 0;
  private blastAge = -1;
  private readonly bloom: UnrealBloomPass;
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
  private readonly drawBlast: ReturnType<typeof robotBlast>;

  constructor(audio: GameAudio, hud: TrainHud, renderer: THREE.WebGLRenderer, id: "train" | "robotfaltet" = "train") {
    this.id = id;
    this.audio = audio;
    this.hud = hud;
    if (id === "robotfaltet") {
      const gl = renderer.getContext?.();
      const info = gl?.getExtension?.("WEBGL_debug_renderer_info");
      this.software = !!info && /SwiftShader|llvmpipe|softpipe/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL));
    }
    this.world = new TrainWorld(this.software);
    this.world.swarm.useTrainLayout = id === "train";
    this.scene = this.world.scene;
    this.rendererRef = renderer;
    this.aaa = createAaaSceneHandle(this.scene, "night-train");
    this.camera = new THREE.PerspectiveCamera(56, 1, 0.1, 1250);
    this.composer = new EffectComposer(renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.drawBlast = robotBlast(this.scene, renderer);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1280, 720), 0.22, 0.28, 0.98);
    this.composer.addPass(this.bloom);
    // Without a final pass, RenderPass draws at canvas resolution even
    // when the composer's intermediate buffers have been downscaled.
    this.blit.enabled = false;
    this.composer.addPass(this.blit);
    if (this.software) this.setReduced(true);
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
      : this.effect === "vortex" ? L("Svart hål · Suger in alla robotar!", "Black hole · Pull in every robot!")
      : this.effect === "rainbow" ? L("Regnbåge · Svep genom leden!", "Rainbow · Sweep the ranks!")
      : this.effect === "bomb" ? L("Bomb · Träffa en grupp!", "Bomb · Hit a group!")
      : L("Träffa robotarna!", "Hit the robots!"),
      this.id === "robotfaltet" ? { label: L("Slag", "Shot"), current: this.shots + 1, total: 5 } : undefined);
  }

  /** Shift + click: the ball is played to the spot under the mouse. */
  clickTarget(event: PointerEvent): ClickSpot | null {
    if (this.phase !== "ready" && this.phase !== "wait") return null;
    return groundUnderPointer(event, this.camera, this.world.energy.position, { ground: .48, reach: 100, scene: this.scene });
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
    // The party has already advanced to the next seat when onShot runs.
    const junior = partyAssistance("shooter");
    const flight = event.landAt
      ? trajectoryTo(this.world.energy.position.clone(), event.landAt)
      : trajectory(launchFromShot(event), this.world.energy.position, event.totalDistance, this.id === "robotfaltet" && junior);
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
    w.swarm.eye.copy(this.camera.position);
    w.animate(dt, ["travel", "ready", "wait"].includes(this.phase));
    if (this.phase === "results") {
      if ((this.timer -= dt) <= 0) this.restart();
    } else if (this.phase === "travel") {
      this.timer = Math.max(0, this.timer - dt);
      w.train.position.z =
        -this.shots * 100 + this.timer * this.timer * (this.shots ? 25 : 18);
      w.energy.position.z = w.train.position.z - 8;
      if (!this.timer) {
        this.highlight.beforeAim();
        this.phase = "wait";
        // Detail changes during travel used the moving camera. Refresh the
        // ranks once at the final tee instead of freezing a distant LOD.
        if (this.id === "robotfaltet") {
          w.swarm.eye.copy(w.energy.position).add(new THREE.Vector3(0, 2.05, 6.2));
          w.swarm.update(0);
        }
        this.prompt();
      }
    } else if (this.phase === "shot") {
      this.advance(dt);
    } else if (this.phase === "resolve") {
      if (this.blastAge >= 0) {
        const previous = this.blastAge;
        this.blastAge += dt;
        if (previous < .86 && this.blastAge >= .86) this.highlight.reward(this.effect, this.hits);
        // Let the robots clear the middle before the full-screen reward.
        if (previous < .95 && this.blastAge >= .95)
          kidsResult(this.hits > 0 ? "hit" : "miss", kidsScreenOf(w.energy.position, this.camera));
      }
      if (this.fuse > 0) {
        const before = this.fuse;
        this.fuse = Math.max(0, this.fuse - dt);
        if (this.effect === "vortex") {
          const t = 1 - this.fuse / this.vortexDuration;
          w.swarm.pullIntoVortex(w.energy.position, 1 - before / this.vortexDuration, t);
          w.vortex.scale.setScalar(1 + 6 * Math.sin(Math.PI * t));
        }
        if (this.effect === "rainbow") {
          const t=1-this.fuse/this.vortexDuration;
          const p=w.rainbow.position;
          this.previous.copy(p);
          p.copy(this.rainbowStart).addScaledVector(this.rainbowDir,32*THREE.MathUtils.smoothstep(t,.12,.92));
          w.rainbow.scale.setScalar(Math.min(1,.18+7*t,(1-t)*10));
          const hits=w.swarm.rainbowSweep(this.previous,p,this.rainbowDir);
          this.swept+=hits;
          this.hits=this.swept;
          this.knockedTotal+=hits;
          this.hud.score(this.hits,this.knockedTotal,this.cursor-1);
          if (!this.fuse) w.rainbow.visible=false;
        }
        if (!this.fuse) this.finishShot();
      } else this.timer -= dt;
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
      this.phase === "results"
    )
      w.swarm.update(dt, this.software);
    this.placeCamera(dt);
  }

  private readonly blit = new ShaderPass(CopyShader);
  private lastDraw = 0;
  private slowFrames = 0;
  private fastFrames = 0;
  private reduced = false;
  private readonly software: boolean = false;

  private setReduced(value: boolean): void {
    this.reduced = value;
    this.bloom.enabled = !value;
    this.blit.enabled = value;
    this.world.swarm.setReducedDetail(value);
    this.composer.setPixelRatio(this.rendererRef.getPixelRatio() * (value ? .55 : 1));
  }

  render(): void {
    // Measure real frame intervals. The simulation delta is capped at 50 ms.
    // Avoid switching on a single load stall or immediately switching back.
    if (this.id === "robotfaltet" && !this.software) {
      const now = performance.now();
      const elapsed = now - this.lastDraw;
      this.lastDraw = now;
      this.slowFrames = elapsed > 90 ? this.slowFrames + 1 : 0;
      this.fastFrames = elapsed < 21 ? this.fastFrames + 1 : 0;
      if ((!this.reduced && this.slowFrames >= 4) || (this.reduced && this.fastFrames >= 180)) {
        this.setReduced(!this.reduced);
      }
    }
    if ((this.phase === "wait" || this.phase === "ready") && partyAssistance("active")) {
      const centre = this.world.energy.position.clone();
      centre.z -= 20;
      kidsTarget(centre, this.camera, 60, this.rendererRef.domElement);
    } else kidsClearTarget();
    this.aaa.ensure(this.rendererRef);
    this.bloom.strength = this.effect === "bomb" && this.blastAge >= 0 ? .065 : this.id === "robotfaltet" ? .105 : .22;
    this.drawBlast(this.blastAge, this.effect === "tnt", this.world.energy.position, this.world.swarm.waveRadius, this.effect === "vortex");
    if (this.software) this.world.swarm.prepareDraw(this.camera);
    this.world.faceCharge(this.camera, this.effect === "vortex" ? this.blastAge : -1);
    this.composer.render();
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(height, 1);
    this.camera.updateProjectionMatrix();
    this.composer.setSize(width, height);
  }

  restart(): void {
    this.highlight.clear();
    kidsRoundStarted();
    this.shots = this.knockedTotal = 0;
    this.hud.showResults(false);
    this.nextStation();
    this.camera.position.set(0, 4.2, 24);
    this.shotCam.snapToTee(this.camera, this.world.energy.position);
  }

  dispose(): void {
    this.highlight.clear();
    kidsClearTarget();
    this.aaa.dispose();
    for (const pass of this.composer.passes) pass.dispose();
    this.composer.dispose();
    this.world.dispose();
  }

  private nextStation() {
    this.phase = "travel";
    this.timer = this.shots ? 2 : 1;
    this.hits = 0;
    this.fuse = 0;
    this.blastAge = -1;
    this.effect = this.id === "robotfaltet" ? robotEffect(Math.random()) : "bomb";
    if (this.id === "robotfaltet") this.highlight.prepare(this.effect);
    this.element = Math.floor(Math.random() * elements.length);
    this.hud.station(
      this.shots + 1,
      this.effect === "normal" ? L(elements[this.element].name, elements[this.element].nameEn) : this.effect === "rainbow" ? L("Regnbågsvirvel","Rainbow vortex") : this.effect === "bomb" ? "Bomb" : this.effect === "vortex" ? L("Svart hål", "Black hole") : "TNT",
      this.effect === "normal" ? elements[this.element].color : this.effect === "rainbow" ? 0x45ffdf : this.effect === "bomb" ? 0xffb52c : this.effect === "vortex" ? 0xc36aff : 0xff3838,
    );
    this.world.swarm.eye.set(0, 2, -this.shots * 100 - 2);
    this.world.prepare(this.element, -this.shots * 100 - 8, this.effect === "tnt", this.effect === "vortex", this.effect === "rainbow");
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
      this.timer = 1.65;
      if (this.effect === "rainbow") {
        this.fuse = this.vortexDuration;
        this.pullFrom.copy(this.camera.position);
        this.camera.getWorldDirection(this.lookFrom).multiplyScalar(15).add(this.pullFrom);
        const origin=this.path[0];
        this.rainbowDir.subVectors(ball,origin).setY(0);
        const range=this.rainbowDir.length();
        if (range<.001) this.rainbowDir.set(0,0,-1);
        else this.rainbowDir.normalize();
        this.rainbowStart.copy(origin).setY(0).addScaledVector(this.rainbowDir,THREE.MathUtils.clamp(range-6,4,65));
        w.energy.visible=false;
        w.rainbow.position.copy(this.rainbowStart);
        this.hud.setHint(L("Regnbågsvirvel!", "Rainbow vortex!"));
        this.audio.explode();
      } else if (this.effect === "tnt" || this.effect === "vortex") {
        this.fuse = this.effect === "vortex" ? this.vortexDuration : .8;
        this.pullFrom.copy(this.camera.position);
        this.camera.getWorldDirection(this.lookFrom).multiplyScalar(15).add(this.pullFrom);
        this.hud.setHint(this.effect === "vortex" ? L("Svart hål!", "Black hole!") : "TNT!");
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
    const detonate = this.effect !== "normal" && this.effect !== "rainbow";
    const vortex = this.effect === "vortex";
    const extra = detonate ? w.swarm.blast(ball, this.camera.position, tnt || vortex ? Infinity : 11, vortex) : 0;
    this.hits = this.swept + extra;
    this.knockedTotal += extra;
    this.hud.score(this.hits, this.knockedTotal, this.cursor - 1);
    if (!detonate) kidsResult(this.hits > 0 ? "hit" : "miss", kidsScreenOf(ball, this.camera));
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
    if (this.phase === "resolve" && this.effect === "rainbow") {
      const t=THREE.MathUtils.smoothstep(1-this.fuse/this.vortexDuration,0,.32);
      const focus=w.rainbow.position;
      this.camera.position.lerpVectors(this.pullFrom,new THREE.Vector3(focus.x+11,18,focus.z+23),t);
      this.camera.lookAt(new THREE.Vector3(focus.x,5,focus.z).lerp(this.lookFrom,1-t));
    } else if (this.phase === "resolve" && this.effect === "vortex") {
      const progress = 1 - this.fuse / this.vortexDuration;
      const t = THREE.MathUtils.smoothstep(progress, 0, .45);
      const zoom = 1 + 2.05 * (1 - THREE.MathUtils.smoothstep(progress, .45, 1));
      this.camera.position.lerpVectors(this.pullFrom, new THREE.Vector3(ball.x, ball.y+24*zoom+24*(zoom-1), ball.z+32*zoom), t);
      this.camera.lookAt(new THREE.Vector3(ball.x, ball.y+4, ball.z).lerp(this.lookFrom, 1-t));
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

