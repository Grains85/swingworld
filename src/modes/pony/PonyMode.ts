import * as THREE from "three";
import { L, t } from "../../i18n/index";
import type { HorseAssets } from "../../core/assets";
import type { GameAudio } from "../../core/audio";
import type { BallReadyEvent, ShotEvent } from "../../core/events";
import { clamp, damp } from "../../core/events";
import {
  createBallState,
  stepBall,
  type BallState,
} from "../../physics/golfBall";
import { launchFromShot } from "../../physics/launch";
import { planToRest, type RollToRest } from "../../physics/clickShot";
import { clampAlongShot, groundUnderPointer, type ClickSpot } from "../shared/clickPoint";
import type { GameMode } from "../types";
import { FOLLOW_PRESETS, FollowTracker } from "../../core/followCamera";
import { HorseActor } from "./HorseActor";
import { PADDOCK, PaddockWorld, TEE } from "./PaddockWorld";

import { herd, ponyIds, type PonyChoice } from "./herd";
import { partyFound } from "../../core/collectionParty";
import { onPlayersChange } from "../../core/players";
import { kidsResult, kidsScreenOf } from "../../ui/kidsResult";
import { kidsTarget } from "../../ui/kidsResult";

/** Where the player stands as far as the ponies are concerned: they turn this way to be fed. */
const FEED_VIEWER = new THREE.Vector3(0, 1.4, 16);
export type { PonyChoice } from "./herd";

const BALL_REST_Y = 0.09;

type Phase =
  | "choose"
  | "idle"
  | "ready"
  | "flight"
  | "fetch"
  | "pickup"
  | "return"
  | "reward"
  | "eat";

export type PonyHud = {
  setHint: (text: string) => void;
  showReward: (show: boolean) => void;
  showPonySelect: (show: boolean) => void;
  showFeed?: (pony: PonyChoice | null) => void;
  showEat?: (kind: "apple" | "carrot") => void;
  showPlay?: (pony: PonyChoice) => void;
  showPlayState?: (state: "idle" | "flight" | "fetch") => void;
  /** A pony has been fed: the swing that sent the ball out counts as a hit (towards the next horse for the stable). */
  reward?: () => void;
};

/** Where the ponies stand: the chosen one first; the last three are for horses that walk in while the game is played. */
const SPOTS: readonly (readonly [number, number])[] = [
  [-2.25, 6.05],
  [3.8, 2.1],
  [-5.7, -2.8],
  [4.5, -4.2],
  [-8.75, -8],
  [9.9, -9.6],
  [-1.95, -11],
  [2.5, -13.6],
  [-8, -16.2],
  [8.8, -16.5],
  [-12.2, -12.4],
  [12.6, -13.4],
  [0.4, -17.6],
];
/** Ponies in the paddock when the game starts. */
const HERD_SIZE = 10;
/** Where a horse found during the game comes in: the far end of the paddock. */
const GATE = new THREE.Vector3(0, 0, -19);

export class PonyMode implements GameMode {
  readonly id = "pony" as const;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  private readonly world: PaddockWorld;
  private readonly assets: HorseAssets;
  private readonly audio: GameAudio;
  private readonly hud: PonyHud;
  private horses: HorseActor[] = [];
  private chosen: HorseActor | null = null;
  private fetchPace = 5.4;
  private watchTime = .2;
  private fetcher: HorseActor | null = null;
  private phase: Phase = "choose";
  private ballState: BallState | null = null;
  private roll: RollToRest | null = null;
  private flightTime = 0;
  private camPos = new THREE.Vector3(0, 2.15, 12.8);
  private pickupTime = 0;
  private eatTimer = 0;
  private wanderClock = 0;
  private greetingTime = 0;
  private readonly tmp = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  private readonly smoothLook = new THREE.Vector3(-0.2, 1.05, -0.4);
  private readonly followTracker = new FollowTracker(FOLLOW_PRESETS.paddock);
  private readonly shotTeeCamPos = new THREE.Vector3(0.2, 1.85, 12.6);
  private readonly flightChaseCamPos = new THREE.Vector3();
  private flightWaiting = false;
  private readonly flightChaseLook = new THREE.Vector3();
  /** The stable's horses that are in the paddock (ids, see core/collection.ts). */
  private stableShown: PonyChoice[] = [];
  private readonly stopListening: () => void;

  constructor(assets: HorseAssets, audio: GameAudio, hud: PonyHud) {
    this.assets = assets;
    this.audio = audio;
    this.hud = hud;
    this.world = new PaddockWorld();
    this.scene = this.world.scene;
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.08, 600);
    this.camera.position.copy(this.camPos);
    // a horse found while the game is played walks in
    this.stopListening = onPlayersChange(() => this.welcomeFound());
  }

  start(): void {
    this.hud.showReward(false);
    this.choosePony("sol");
  }

  selectAgain(): void {
    this.clearHorses();
    this.spawnHerd(null);
    this.phase = "choose";
    this.world.setFeedView(true);
    this.hud.showPonySelect(true);
  }

  choosePony(choice: PonyChoice): void {
    this.clearHorses();
    this.spawnHerd(choice);
    this.greetingTime = 10;
    this.hud.showPonySelect(false);
    this.hud.showFeed?.(null);
    this.hud.showPlay?.(choice);
    this.hud.showPlayState?.("idle");
    this.world.setFeedView(false);
    this.phase = "idle";
    this.hud.setHint(L("Slå ut bollen!", "Hit the ball out!"));
    this.resetBall();
  }

  gates(): { ready: boolean; shot: boolean } {
    return {
      ready:
        this.phase === "idle" ||
        this.phase === "choose" ||
        this.phase === "reward",
      shot:
        this.phase === "idle" ||
        this.phase === "ready" ||
        this.phase === "choose" ||
        this.phase === "reward",
    };
  }

  onImpact(): void {
    if (
      this.phase === "ready" ||
      this.phase === "choose" ||
      this.phase === "reward"
    ) {
      this.audio.hit();
    }
  }

  onBallReady(_event: BallReadyEvent): void {
    if (this.phase !== "idle") return;
    this.phase = "ready";
    this.resetBall();
    this.hud.setHint(L("Slå ut bollen!", "Hit the ball out!"));
    for (const horse of this.horses) {
      horse.busy = horse === this.chosen;
      horse.setLookTarget(this.camera.position);
      if (horse === this.chosen) {
        horse.play("Idle");
        this.audio.nicker();
      }
    }
  }

  /** Shift + click: the ball is played to the spot under the mouse. */
  clickTarget(event: PointerEvent): ClickSpot | null {
    if (this.phase !== "ready") return null;
    const spot = groundUnderPointer(event, this.camera, TEE, { ground: 0, scene: this.scene });
    // the paddock's fence keeps the ball in
    clampAlongShot(spot, TEE, {
      minX: PADDOCK.minX + 0.7, maxX: PADDOCK.maxX - 0.7,
      minZ: PADDOCK.minZ + 0.7, maxZ: Math.max(PADDOCK.maxZ, TEE.z) + 0.7,
    });
    return spot;
  }

  onShot(event: ShotEvent): void {
    if (this.phase !== "ready") return;
    this.phase = "flight";
    this.hud.showPlayState?.("flight");
    this.hud.setHint(
      event.speed < 0.28
        ? L("Kort rulle – ponnyn hämtar ändå", "Short roll – the pony fetches it anyway")
        : L("Bollen är iväg!", "The ball is away!"),
    );
    this.audio.whoosh();
    const click = event.landAt ? planToRest({ x: TEE.x, y: BALL_REST_Y, z: TEE.z }, event.landAt) : null;
    this.roll = click?.roll ?? null;
    const launch = launchFromShot(event);
    this.fetchPace = clamp(1.65 + launch.ballSpeedMs * .34, 2.2, 5.4);
    this.watchTime = clamp(launch.launchAngle * .6, .14, .32);
    this.ballState = click?.ball ?? createBallState(
      { x: TEE.x, y: BALL_REST_Y, z: TEE.z },
      launch.ballSpeedMs,
      launch.launchAngle,
      launch.direction,
      launch.backspinRpm,
      launch.sidespinRpm,
    );
    // Predict the resting point so the closest pony can start galloping
    // while the shot is still in flight, including rebounds off the fence.
    const preview = structuredClone(this.ballState);
    for (let i = 0; i < 14 * 60; i++) {
      const { stopped } = stepBall(preview, 1 / 60, BALL_REST_Y);
      this.bounceOffFence(preview);
      if (stopped) break;
    }
    this.fetcher = this.nearestHorse(event.landAt ?? preview.pos);
    for (const horse of this.horses) {
      horse.busy = horse === this.fetcher;
      horse.play("Idle");
    }
    this.followTracker.reset();
    this.shotTeeCamPos.copy(this.camera.position);
    this.flightTime = 0;
    this.syncBallMesh(0);
    for (const horse of this.horses)
      horse.setLookTarget(this.world.ball.position);
  }

  update(dt: number): void {
    this.world.update(dt);
    this.wanderClock += dt;
    for (const horse of this.horses) {
      if (!horse.root.visible) continue;
      horse.detail(this.camera.position);
      horse.update(dt);
    }

    if (this.phase === "idle") this.updateWander(dt);
    if (this.phase === "ready") this.updateReady(dt);
    if (this.phase === "flight") this.updateFlight(dt);
    else if (this.phase === "fetch") this.updateFetch(dt);
    else if (this.phase === "pickup") this.updatePickup(dt);
    else if (this.phase === "return") this.updateReturn(dt);
    if (this.phase === "reward")
      this.fetcher?.faceToward(FEED_VIEWER, dt, 5);
    if (this.phase === "eat") this.updateEat(dt);

    this.world.meadow.advance(
      dt,
      this.world.ball,
      this.phase === "choose"
        ? this.horses.filter((h) => h.root.visible)
        : this.horses,
    );
    this.updateCamera(dt);
    this.world.sun.target.position.set(0, 0, -2);
  }

  render(renderer: THREE.WebGLRenderer): void {
    this.world.prepareRender(renderer);
    { const h = this.chosen ?? this.horses[0]; if (h) kidsTarget(h.position.clone().setY(h.position.y + 0.9), this.camera, undefined, renderer.domElement); }
    renderer.render(this.scene, this.camera);
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(height, 1);
    this.camera.updateProjectionMatrix();
    this.placePreview();
  }

  restart(): void {
    const choice = this.chosen?.id;
    this.hud.showReward(false);
    this.world.hideTreat();
    this.resetBall();
    if (choice) this.choosePony(choice);
    else this.start();
  }

  giveTreat(kind: "apple" | "carrot"): void {
    if (this.phase !== "reward" || !this.fetcher) return;
    this.phase = "eat";
    this.eatTimer = 2.6;
    this.hud.showReward(false);
    this.hud.showEat?.(kind);
    this.hud.setHint(
      kind === "apple" ? L("Äpple! Ponnyn blir glad", "Apple! The pony is happy") : L("Morot! Ponnyn blir glad", "Carrot! The pony is happy"),
    );
    const mouth = this.fetcher.mouthWorld(this.tmp);
    this.world.showTreat(kind, mouth);
    this.hud.reward?.();
    kidsResult("hit", kidsScreenOf(this.world.ball.position, this.camera));
    this.fetcher.play("Eating");
    this.fetcher.setLookTarget(this.camera.position);
    this.audio.eat();
  }

  dispose(): void {
    this.stopListening();
    this.clearHorses();
    this.world.dispose();
  }

  /** The stable's horses the players at the screen have found, in the order they were found. */
  private foundForStable(): PonyChoice[] {
    return partyFound("stable")
      .map((find) => find.id)
      .filter((id): id is PonyChoice => id in herd);
  }

  private spawnHerd(choice: PonyChoice | null): void {
    let roster = [...ponyIds];
    this.stableShown = [];
    if (choice) {
      const index = Math.max(0, roster.indexOf(choice));
      [roster[0], roster[index]] = [roster[index], roster[0]];
      // The horses found for the stable stand next to the chosen pony, and the paddock stays ten
      // strong: each found horse takes the place of one of the ponies that were there from the start.
      // (While a pony is being chosen the paddock holds the ten there are to choose from.)
      this.stableShown = this.foundForStable().slice(0, HERD_SIZE - 1);
      roster = [roster[0], ...this.stableShown, ...roster.slice(1)].slice(0, HERD_SIZE);
    }
    roster.forEach((id, index) => this.addHorse(id, new THREE.Vector3(SPOTS[index][0], 0, SPOTS[index][1]), choice === id));
  }

  private addHorse(id: PonyChoice, spot: THREE.Vector3, chosen: boolean, from: THREE.Vector3 = spot): HorseActor {
    const horse = new HorseActor(this.assets.sol, id);
    horse.home.copy(spot);
    horse.position.copy(from);
    horse.wanderTarget.copy(spot);
    horse.onHoof = () => this.audio.gallop();
    horse.chosen = chosen;
    if (chosen) this.chosen = horse;
    horse.faceToward(this.camera.position, 1, 100);
    this.world.scene.add(horse.root);
    this.horses.push(horse);
    return horse;
  }

  /** A horse has been found for the stable while the game is played: it comes in at the far end and walks to a place of its own. */
  private welcomeFound(): void {
    if (this.phase === "choose" || this.horses.length === 0) return;
    for (const id of this.foundForStable()) {
      if (this.stableShown.includes(id) || this.horses.length >= SPOTS.length) continue;
      this.stableShown.push(id);
      const spot = SPOTS[this.horses.length];
      this.addHorse(id, new THREE.Vector3(spot[0], 0, spot[1]), false, GATE);
      this.audio.nicker();
    }
  }

  private preview: PonyChoice[][] = [];
  previewPonies(left: PonyChoice[], right: PonyChoice[]) {
    this.preview = [left, right];
    this.placePreview();
  }

  private placePreview() {
    if (this.phase !== "choose") return;
    for (const horse of this.horses) horse.root.visible = false;
    const aspect = this.camera.aspect;
    const width = Math.min(aspect, 16 / 9);
    this.preview.forEach((group, side) => {
      const depth = Math.max(4.7, (group.length * 2.92) / width);
      group.forEach((id, i) => {
        const h = this.horses.find((h) => h.id === id)!;
        const x =
          (side ? 1 : -1) * 0.255 * width * (depth + (i % 2) * 0.55) +
          (i - (group.length - 1) / 2) * 1.12;
        h.position.set(x, 0, 10 - depth - (i % 2) * 0.55);
        h.root.visible = true;
        h.faceToward(this.tmp.set(0, 1.5, 10), 1, 100);
        h.play("Idle");
        h.setLookTarget(this.camera.position);
      });
    });
  }

  private updateWander(dt: number): void {
    this.greetingTime = Math.max(0, this.greetingTime - dt);
    for (const horse of this.horses) {
      if (horse.busy) continue;
      if (horse.chosen && this.greetingTime > 0) {
        horse.play("Idle_2");
        horse.faceToward(this.camera.position, dt, 3.5);
        continue;
      }
      if (
        this.wanderClock > 3.5 &&
        horse.position.distanceTo(horse.wanderTarget) < 0.4
      ) {
        horse.wanderTarget.set(
          clamp(
            horse.home.x + (Math.random() - 0.5) * 2.4,
            PADDOCK.minX + 2,
            PADDOCK.maxX - 2,
          ),
          0,
          clamp(
            horse.home.z + (Math.random() - 0.5) * 2.4,
            PADDOCK.minZ + 2,
            PADDOCK.maxZ - 2,
          ),
        );
      }
      const dist = horse.position.distanceTo(horse.wanderTarget);
      if (dist > 0.35) horse.moveToward(horse.wanderTarget, 1.15, dt);
      else {
        horse.play(
          Math.sin(this.wanderClock + horse.home.x) > 0.2
            ? "Idle_Headlow"
            : "Idle_2",
        );
        horse.faceToward(
          horse.chosen
            ? this.camera.position
            : this.tmp.set(
                horse.position.x - Math.sign(horse.home.x),
                0,
                horse.position.z + Math.sin(horse.home.z),
              ),
          dt,
          1.5,
        );
      }
    }
    if (this.wanderClock > 3.5) this.wanderClock = 0;
  }

  private updateReady(dt: number): void {
    if (!this.chosen) return;
    this.chosen.faceToward(this.camera.position, dt, 4);
    this.chosen.play("Idle");
    this.chosen.setLookTarget(this.camera.position);
    for (const horse of this.horses) {
      if (horse !== this.chosen) horse.setLookTarget(this.world.ball.position);
    }
  }

  private updateFlight(dt: number): void {
    const state = this.ballState;
    if (!state) return;
    this.flightTime += dt;
    const result = stepBall(state, dt, BALL_REST_Y);
    this.roll?.follow(state, result, dt);
    this.bounceOffFence(state);
    this.syncBallMesh(dt);
    const horse = this.fetcher;
    if (horse && this.flightTime > this.watchTime) {
      const ball = this.world.ball.position;
      const distance = Math.hypot(
        ball.x - horse.position.x,
        ball.z - horse.position.z,
      );
      // Run to the ball; stand and watch once it is at the pony's feet. Two distances, so a ball
      // rolling about right at the limit cannot flip the pony between running and standing every frame.
      if (distance > (this.flightWaiting ? 2.3 : 1.25)) {
        this.flightWaiting = false;
        horse.moveToward(ball, this.fetchPace, dt);
      } else {
        if (!this.flightWaiting) horse.stopMoving();
        this.flightWaiting = true;
        horse.faceToward(ball, dt);
        horse.play("Idle", 0.35);
      }
    }
    if (result.bounced) this.world.burstDust(this.world.ball.position);
    if (result.stopped || this.flightTime > 14) {
      state.vel.x = 0;
      state.vel.y = 0;
      state.vel.z = 0;
      state.airborne = false;
      this.syncBallMesh(dt);
      this.beginFetch();
    }
  }

  private bounceOffFence(state: BallState): void {
    const minX = PADDOCK.minX + 0.6;
    const maxX = PADDOCK.maxX - 0.6;
    const minZ = PADDOCK.minZ + 0.6;
    const maxZ = Math.max(PADDOCK.maxZ, TEE.z) + 0.8;
    if (state.pos.x < minX) {
      state.pos.x = minX;
      state.vel.x = Math.abs(state.vel.x) * 0.34;
    } else if (state.pos.x > maxX) {
      state.pos.x = maxX;
      state.vel.x = -Math.abs(state.vel.x) * 0.34;
    }
    if (state.pos.z < minZ) {
      state.pos.z = minZ;
      state.vel.z = Math.abs(state.vel.z) * 0.34;
    } else if (state.pos.z > maxZ) {
      state.pos.z = maxZ;
      state.vel.z = -Math.abs(state.vel.z) * 0.34;
    }
  }

  private syncBallMesh(dt: number): void {
    const state = this.ballState;
    const ball = this.world.ball;
    if (!state) {
      ball.position.set(TEE.x, BALL_REST_Y, TEE.z);
      return;
    }
    ball.position.set(state.pos.x, state.pos.y, state.pos.z);
    ball.rotation.x += state.spin.x * dt;
    ball.rotation.y += state.spin.y * dt;
    ball.rotation.z += state.spin.z * dt;
  }

  private nearestHorse(point: { x: number; z: number }): HorseActor {
    const distance = (horse: HorseActor) =>
      Math.hypot(point.x - horse.position.x, point.z - horse.position.z);
    return this.horses.reduce(
      (best, horse) => (distance(horse) < distance(best) ? horse : best),
      this.chosen ?? this.horses[0],
    );
  }

  private beginFetch(): void {
    const nearest = this.nearestHorse(this.world.ball.position);
    if (this.fetcher && this.fetcher !== nearest) {
      this.fetcher.play("Idle");
      this.fetcher.busy = false;
    }
    this.fetcher = nearest;
    nearest.busy = true;
    this.phase = "fetch";
    this.hud.showPlayState?.("fetch");
    this.hud.setHint(nearest.name + L(" hämtar bollen", " is fetching the ball"));
  }

  private updateFetch(dt: number): void {
    const horse = this.fetcher;
    if (!horse) return;
    const ball = this.world.ball.position;
    const dist = horse.moveToward(ball, this.fetchPace, dt);
    if (dist < 1.05) {
      horse.stopMoving();
      horse.play("Idle_Headlow", 0.4);
      this.pickupTime = 0;
      this.phase = "pickup";
    }
  }

  private updatePickup(dt: number): void {
    const horse = this.fetcher!;
    this.pickupTime += dt;
    horse.faceToward(this.world.ball.position, dt);
    if (this.pickupTime > 0.3) {
      this.world.ball.position.lerp(
        horse.mouthWorld(this.tmp),
        1 - Math.exp(-15 * dt),
      );
    }
    if (this.pickupTime < 0.55) return;
    this.phase = "return";
    this.hud.setHint(horse.name + L(" kommer tillbaka med bollen", " is bringing the ball back"));
  }

  private updateReturn(dt: number): void {
    const horse = this.fetcher;
    if (!horse) return;

    this.look.set(0, 0, 4.4);
    const dist = horse.moveToward(this.look, 4.6, dt);
    horse.mouthWorld(this.world.ball.position);
    horse.setLookTarget(this.camera.position);
    if (dist < 0.5) {
      horse.stopMoving();
      horse.play("Idle", 0.45);
      horse.faceToward(FEED_VIEWER, dt, 8);
      this.phase = "reward";
      this.hud.setHint(t("choice.prompt"));
      this.world.setFeedView(true);
      this.hud.showFeed?.(horse.id);
      this.hud.showReward(true);
      this.audio.nicker();
    }
  }

  private updateEat(dt: number): void {
    const horse = this.fetcher;
    if (!horse) return;
    this.eatTimer -= dt;
    horse.faceToward(FEED_VIEWER, dt, 5);
    const mouth = horse.mouthWorld(this.tmp);
    this.world.treat.position.lerp(mouth, 0.2);
    this.world.ball.position.set(TEE.x, BALL_REST_Y, TEE.z);
    if (this.eatTimer < 1.1) horse.play("Idle_HitReact_Left");
    if (this.eatTimer <= 0) {
      this.world.hideTreat();
      this.world.setFeedView(false);
      this.hud.showFeed?.(null);
      horse.busy = false;
      horse.wanderTarget.copy(horse.home);
      this.fetcher = null;
      this.phase = "idle";
      this.hud.showPlayState?.("idle");
      this.hud.setHint(L("Slå ut bollen!", "Hit the ball out!"));
      for (const other of this.horses) {
        other.busy = false;
        other.setLookTarget(null);
      }
    }
  }

  private updateCamera(dt: number): void {
    const ball = this.world.ball.position;
    if (this.phase === "choose") {
      this.look.set(0, 0.67, 4);
      this.camPos.set(0, 1.46, 10);
      this.camera.position.copy(this.camPos);
    } else if (this.phase === "flight") {
      const runner = this.fetcher!.position;
      const span = Math.hypot(ball.x - runner.x, ball.z - runner.z);
      const distFromTee = Math.hypot(ball.x - TEE.x, ball.z - TEE.z);
      const followBlend = this.followTracker.step(dt, distFromTee);
      this.flightChaseLook.lerpVectors(runner, ball, 0.5);
      this.flightChaseLook.y = 0.75 + ball.y * 0.45;
      this.flightChaseCamPos.set(
        this.flightChaseLook.x + 1.6,
        2.6 + span * 0.12,
        Math.max(runner.z, ball.z) + 6 + span * 0.35 + ball.y,
      );
      this.camPos.lerpVectors(this.shotTeeCamPos, this.flightChaseCamPos, followBlend);
      this.camPos.y += Math.sin(followBlend * Math.PI) * 0.7;
      this.look.set(ball.x, Math.max(0.65, ball.y), ball.z).lerp(this.flightChaseLook, followBlend);
    } else if (
      (this.phase === "fetch" ||
        this.phase === "pickup" ||
        this.phase === "return") &&
      this.fetcher
    ) {
      const p = this.fetcher.position;
      this.look.set(p.x, 1.15, p.z);
      this.camPos.set(p.x * 0.85, 2.35, p.z + 5.6);
    } else if (this.phase === "reward" || this.phase === "eat") {
      const p = this.fetcher?.position ?? this.chosen?.position ?? TEE;
      const scale = this.fetcher ? herd[this.fetcher.id].height / 1.72 : 1;
      // Three-quarter view from in front of the pony. The pony stands facing the player's side of the
      // paddock (not the lens), and the camera keeps its distance from the whole animal — measured from
      // the body plus the reach of the head, which a small pony has almost as much of as a big one — so
      // the head can never come through the lens while it eats.
      const fx = FEED_VIEWER.x - p.x;
      const fz = FEED_VIEWER.z - p.z;
      const fl = Math.hypot(fx, fz) || 1;
      const ux = fx / fl;
      const uz = fz / fl;
      const ahead = 2.2 + 1.4 * scale;
      const aside = 1.7;
      this.look.set(p.x + ux * 0.7 * scale, 1.0 * scale, p.z + uz * 0.7 * scale);
      this.camPos.set(p.x + ux * ahead + uz * aside, 1.2 + 0.45 * scale, p.z + uz * ahead - ux * aside);
    } else if (this.phase === "ready" && this.chosen) {
      this.look.set(-0.4, 1.15, 0.4);
      this.camPos.set(0.2, 1.85, 12.6);
    } else {
      this.look.set(-0.12, 0.93, -0.4);
      this.camPos.set(0.12, 1.39, 11.65);
    }

    this.camera.position.x = damp(
      this.camera.position.x,
      this.camPos.x,
      2.4,
      dt,
    );
    this.camera.position.y = damp(
      this.camera.position.y,
      this.camPos.y,
      2.4,
      dt,
    );
    this.camera.position.z = damp(
      this.camera.position.z,
      this.camPos.z,
      2.4,
      dt,
    );
    if (this.phase === "choose") {
      this.smoothLook.copy(this.look);
    } else {
      const lookRate = this.phase === "flight" ? 6.5 : 5.5;
      this.smoothLook.lerp(this.look, 1 - Math.exp(-lookRate * dt));
    }
    this.camera.lookAt(this.smoothLook);
    this.camera.updateMatrixWorld();
    this.world.frameLandscape(this.camera);
  }

  private resetBall(): void {
    this.ballState = null;
    this.flightTime = 0;
    this.world.ball.position.set(TEE.x, BALL_REST_Y, TEE.z);
    this.world.ball.rotation.set(0, 0, 0);
  }

  private clearHorses(): void {
    for (const horse of this.horses) horse.dispose();
    this.horses = [];
    this.chosen = null;
    this.fetcher = null;
  }
}
