// Skogspromenad med häst (Horse Forest Walk): a magical, forgiving woodland trail adventure built on trail.ts.
// Every shot advances your horse down the sunlit forest path: it munches berries at bushes until you swing,
// lowers its head to drink from sparkling brooks until you swing, shakes down apples, crosses mossy duck bridges,
// lights forest lanterns, canters across flower meadows, and meets woodland animals along the way!
import * as THREE from "three";
import { L, onLocaleChange } from "../../i18n/index";
import type { HorseAssets } from "../../core/assets";
import type { GameAudio } from "../../core/audio";
import { clamp, damp, type BallReadyEvent, type ShotEvent, type ShotImpactEvent } from "../../core/events";
import { groundUnderPointer } from "../shared/clickPoint";
import { BallTrail, createGolfBall, createGolfTee, createReadyRing } from "../shared/golfBallMesh";
import type { GameMode, ModeContext } from "../types";
import { HorseActor, type HorseClip } from "./HorseActor";
import type { PonyChoice } from "./herd";
import { ForestWalkHud } from "./forest/hud";
import { groundY, pathX, pathY, stopZ } from "./forest/path";
import {
  ANIMAL_BY_STOP,
  FOREST_STRETCHES,
  STOP_REACTION,
  WALK_COATS,
  WALK_STOPS,
  entersForestStretch,
  freshForestWalk,
  loadForestWalk,
  saveForestWalk,
  type ForestWalkSave,
  type WalkKind,
} from "./forest/story";
import { ForestWorld } from "./forest/world";
import { kidsResult, kidsScreenOf } from "../../ui/kidsResult";

export type WalkPhase = "ready" | "flight" | "react" | "travel" | "finale";

type Spark = {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  age: number;
  life: number;
};

interface WalkHorseLike {
  readonly root: THREE.Group;
  readonly position: THREE.Vector3;
  foldForelegs?(amount: number): void;
  currentClip: HorseClip;
  play(clip: HorseClip, fade?: number): void;
  faceToward(target: THREE.Vector3, dt: number, rate?: number): void;
  celebrate(duration?: number): void;
  update(dt: number): void;
}

class StubHorse implements WalkHorseLike {
  readonly root = new THREE.Group();
  currentClip: HorseClip = "Idle";
  get position(): THREE.Vector3 {
    return this.root.position;
  }
  play(clip: HorseClip): void {
    this.currentClip = clip;
  }
  faceToward(target: THREE.Vector3): void {
    const dx = target.x - this.root.position.x;
    const dz = target.z - this.root.position.z;
    if (dx * dx + dz * dz > 0.0001) this.root.rotation.y = Math.atan2(dx, dz);
  }
  celebrate(): void {}
  update(): void {}
}

function wrapHorseActor(actor: HorseActor): WalkHorseLike {
  let clip: HorseClip = "Idle_Headlow";
  return {
    foldForelegs: amount => actor.foldForelegs(amount),
    get root() {
      return actor.root;
    },
    get position() {
      return actor.position;
    },
    get currentClip() {
      return clip;
    },
    set currentClip(v: HorseClip) {
      clip = v;
    },
    play(name: HorseClip, fade = 0.22) {
      clip = name;
      actor.play(name, fade);
    },
    faceToward(target: THREE.Vector3, dt: number, rate = 6) {
      actor.faceToward(target, dt, rate);
    },
    celebrate(duration = 1.2) {
      actor.celebrate(duration);
    },
    update(dt: number) {
      actor.update(dt);
    },
  };
}

export class HorseForestWalkMode implements GameMode {
  readonly id = "horse-walk" as const;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(48, 16 / 9, 0.2, 520);

  phase: WalkPhase = "ready";
  save: ForestWalkSave;
  readonly world: ForestWorld;
  readonly ball: THREE.Object3D;
  private readonly tee: THREE.Object3D;
  private readonly readyRing: THREE.Mesh;
  private readonly trail: BallTrail;
  private readonly hud: ForestWalkHud;
  private readonly fog: THREE.Fog;
  private readonly sun: THREE.DirectionalLight;
  private readonly hemi: THREE.HemisphereLight;
  private readonly assets: HorseAssets;
  private readonly audio: GameAudio;
  private readonly ctx?: ModeContext;

  horse!: WalkHorseLike;
  private clock = 0;
  private phaseTimer = 0;
  private idleFxTimer = 0;
  private travelFrom = new THREE.Vector3();
  private travelTo = new THREE.Vector3();
  private travelDuration = 2.0;
  private travelGallop = false;
  private travelJump = false;
  private trailSide = 0;
  private trailPace = .5;
  private stepHeight = 0;
  private hoofTimer = 0;
  private excitedStop = -1;
  private finaleHold = 0;

  private ballStart = new THREE.Vector3();
  private ballTarget = new THREE.Vector3();
  private ballFlightDuration = 0.72;
  private ballFlightAge = 0;
  private clickMiss = false;
  private ballArcHeight = 3.2;

  private readonly camPos = new THREE.Vector3();
  private readonly camLook = new THREE.Vector3();
  private readonly sparks: Spark[] = [];
  private readonly sparkGeo = new THREE.SphereGeometry(0.11, 7, 7);
  private readonly stopLocale: () => void;
  private readonly onKeyDown: (e: KeyboardEvent) => void;

  constructor(assets: HorseAssets, audio: GameAudio, ctx?: ModeContext) {
    this.assets = assets;
    this.audio = audio;
    this.ctx = ctx;
    this.save = loadForestWalk();

    // Bright sunlit forest atmosphere (saturated & warm for golf simulator projector)
    this.fog = new THREE.Fog(FOREST_STRETCHES[0].fog, 55, 195);
    this.scene.fog = this.fog;

    this.hemi = new THREE.HemisphereLight(0xdff5ff, 0x3b8a34, 1.35);
    this.scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight(FOREST_STRETCHES[0].sun, 2.05);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.camera.near = 5;
    this.sun.shadow.camera.far = 110;
    const d = 28;
    this.sun.shadow.camera.left = -d;
    this.sun.shadow.camera.right = d;
    this.sun.shadow.camera.top = d;
    this.sun.shadow.camera.bottom = -d;
    this.sun.shadow.bias = -0.0005;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);

    this.world = new ForestWorld(this.scene);

    // Golf ball, tee, ready ring & sparkling trail
    this.ball = createGolfBall();
    this.tee = createGolfTee();
    this.readyRing = createReadyRing();
    this.trail = new BallTrail(0xfff08a);
    this.scene.add(this.ball, this.tee, this.readyRing, this.trail.line);

    this.hud = new ForestWalkHud(() => this.cycleCoat());
    this.mountHorse(this.save.coat);

    this.stopLocale = onLocaleChange(() => this.hud.refreshLocale());
    this.onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "c" || e.key === "C") this.cycleCoat();
    };
    if (typeof window !== "undefined") window.addEventListener?.("keydown", this.onKeyDown);

    if (typeof window !== "undefined" && window.location?.search) {
      const qs = new URLSearchParams(window.location.search);
      const qStop = qs.get("stop");
      const qLand = qs.get("land");
      if (qStop !== null && Number.isFinite(Number(qStop))) {
        this.save.stop = clamp(Math.round(Number(qStop)), 0, WALK_STOPS.length - 1);
      } else if (qLand !== null && Number.isFinite(Number(qLand))) {
        const li = clamp(Math.round(Number(qLand)), 0, FOREST_STRETCHES.length - 1);
        const first = WALK_STOPS.findIndex((s) => s.land === li);
        if (first >= 0) this.save.stop = first;
      }
    }
    this.begin(this.save, true);
  }

  private mountHorse(coat: PonyChoice): void {
    const prevPos = this.horse ? this.horse.position.clone() : null;
    const prevRotY = this.horse ? this.horse.root.rotation.y : 0;
    const prevClip: HorseClip = this.horse ? this.horse.currentClip : "Idle_Headlow";

    if (this.horse) {
      this.scene.remove(this.horse.root);
    }

    if (this.assets?.sol) {
      const actor = new HorseActor(this.assets.sol, coat);
      actor.onHoof = () => {
        if (this.phase === "travel") this.audio.gallop();
      };
      this.horse = wrapHorseActor(actor);
    } else {
      this.horse = new StubHorse();
    }

    this.horse.root.scale.setScalar(1.08);
    if (prevPos) {
      this.horse.position.copy(prevPos);
      this.horse.root.rotation.y = prevRotY;
    }
    this.scene.add(this.horse.root);
    this.horse.play(prevClip, 0.12);
    this.hud.setCoat(coat);
  }

  cycleCoat(): PonyChoice {
    const idx = WALK_COATS.indexOf(this.save.coat);
    const next = WALK_COATS[(idx + 1) % WALK_COATS.length];
    this.save.coat = next;
    saveForestWalk(this.save);
    this.mountHorse(next);
    this.audio.nicker();
    return next;
  }

  /** Jump directly to a saved stop (used on start, restart, and automated tests). */
  begin(state: Partial<ForestWalkSave>, silent = false): void {
    const stopIdx = clamp(Math.round(state.stop ?? 0), 0, WALK_STOPS.length - 1);
    const coat = state.coat && WALK_COATS.includes(state.coat) ? state.coat : this.save.coat;
    this.save = {
      stop: stopIdx,
      lap: Math.max(1, Math.round(state.lap ?? this.save.lap)),
      shots: Math.max(0, Math.round(state.shots ?? this.save.shots)),
      coat,
      animalsSeen: Math.max(0, Math.round(state.animalsSeen ?? this.save.animalsSeen)),
    };
    saveForestWalk(this.save);
    this.world.resetPropsFrom(stopIdx);

    const prop = this.world.props[stopIdx];
    this.horse.position.copy(prop.horseSpot);
    this.horse.faceToward(prop.lookAt, 1, 99);
    this.applyIdleBehavior(prop.stop.kind);
    this.placeBallAtStop(stopIdx);

    this.phase = prop.stop.kind === "finale" ? "finale" : "ready";
    this.phaseTimer = 0;
    this.idleFxTimer = 0.6;
    this.finaleHold = prop.stop.kind === "finale" ? 1.5 : 0;
    this.excitedStop = stopIdx;

    // Snap camera cleanly behind the horse looking down the sunlit trail
    const desired = this.desiredCamera(stopIdx);
    this.camPos.copy(desired.pos);
    this.camLook.copy(desired.look);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);

    this.hud.stop(prop.stop);
    this.hud.invite(this.phase === "finale");
    this.ctx?.setHint("");

    if (!silent) {
      const animal = ANIMAL_BY_STOP[stopIdx];
      if (animal) this.hud.sayAnimal(animal);
    }
  }

  private applyIdleBehavior(kind: WalkKind): void {
    if (kind === "eat") {
      this.horse.play("Eating", 0.25);
    } else if (kind === "drink") {
      this.horse.play("Idle_Headlow", 0.28);
    } else if (kind === "meadow") {
      this.horse.play("Idle_2", 0.25);
    } else if (kind === "finale") {
      this.horse.play("Idle", 0.25);
      this.horse.celebrate(1.6);
    } else {
      this.horse.play("Idle", 0.25);
    }
  }

  private placeBallAtStop(stopIdx: number): void {
    const z = stopZ(stopIdx) + 4.3;
    const x = pathX(z) - 0.55;
    const y = pathY(z);
    this.tee.position.set(x, y, z);
    this.ball.position.set(x, y + 0.16, z);
    this.readyRing.position.set(x, y + 0.03, z);
    this.tee.visible = true;
    this.ball.visible = true;
    this.readyRing.visible = true;
    this.trail.clear();
  }

  private desiredCamera(stopIdx: number): { pos: THREE.Vector3; look: THREE.Vector3 } {
    const prop = this.world.props[stopIdx];
    const hx = this.horse.position.x;
    const hy = this.horse.position.y;
    const hz = this.horse.position.z;

    // Slight side offset so the player clearly sees the horse eating at the bush or drinking at the brook!
    const sideOffset = prop.stop.kind === "drink" ? -2.6 : prop.stop.kind === "eat" ? (stopIdx % 2 === 0 ? -2.3 : 2.3) : -1.4;
    const camX = hx + sideOffset;
    const camZ = hz + 7.9;
    const camY = Math.max(hy + 2.95, groundY(camX, camZ) + 1.85);

    const lookX = hx * 0.65 + prop.lookAt.x * 0.35;
    const aheadY = pathY(hz - 8);
    const lookY = Math.max(hy + 1.35, aheadY + 0.9);
    const lookZ = hz - 3.6;
    return {
      pos: new THREE.Vector3(camX, camY, camZ),
      look: new THREE.Vector3(lookX, lookY, lookZ),
    };
  }

  start(): void {
    this.audio.unlock();
    // The persistent trail HUD already names the glade and shows the next task.
    const animal = ANIMAL_BY_STOP[this.save.stop];
    if (animal) this.hud.sayAnimal(animal);
  }

  restart(): void {
    this.begin(freshForestWalk(1, this.save.coat), false);
    const stretch = FOREST_STRETCHES[0];
    this.hud.call(L(stretch.sv, stretch.en), L("Ny skogspromenad!", "New forest walk!"), "level");
  }

  onBallReady(_event?: BallReadyEvent): void {
    this.audio.ui();
  }

  onImpact(_event?: ShotImpactEvent): void {}

  onShot(event: ShotEvent): void {
    // Allow a new walk right from the finale once the short celebration hold passes
    if (this.phase === "finale") {
      if (this.finaleHold <= 0) {
        this.begin(freshForestWalk(this.save.lap + 1, this.save.coat), false);
        const s0 = FOREST_STRETCHES[0];
        this.hud.call(L(s0.sv, s0.en), L(`Runda ${this.save.lap}`, `Walk ${this.save.lap}`), "level");
      }
      return;
    }

    // Forgiving: accept shots when ready (or ignore while already traveling)
    if (this.phase !== "ready") return;

    const prop = this.world.props[this.save.stop];
    const power = clamp(event.speed || 0.55, 0.2, 1.0);
    this.save.shots += 1;
    saveForestWalk(this.save);

    this.audio.hit(power);
    this.audio.whoosh(power);

    this.ballStart.copy(this.ball.position);
    this.ballTarget.copy(prop.target);
    // Shift + click: the ball flies to the clicked spot; it counts as reaching the stop when it lands near it.
    this.clickMiss = false;
    if (event.landAt) {
      this.ballTarget.set(event.landAt.x, groundY(event.landAt.x, event.landAt.z) + 0.16, event.landAt.z);
      this.clickMiss = Math.hypot(event.landAt.x - prop.target.x, event.landAt.z - prop.target.z) > 5;
    }
    this.ballFlightDuration = clamp(0.62 + (1 - power) * 0.22, 0.52, 0.85);
    this.ballFlightAge = 0;
    this.ballArcHeight = clamp(2.3 + (event.loft ?? 0.35) * 3.2, 2.0, 5.2);

    const bridge = prop.stop.kind === "bridge" || this.world.props[this.save.stop+1]?.stop.kind === "bridge";
    this.trailSide = bridge ? 0 : clamp(event.direction*1.65,-.62,.62);
    this.trailPace = bridge ? .22 : power;
    this.travelGallop = !bridge && power > .64;
    this.travelJump = !bridge && prop.stop.kind === "meadow" && event.loft > .18;
    this.stepHeight = clamp(event.loft*1.6,.32,.94);

    this.readyRing.visible = false;
    this.phase = "flight";
    this.phaseTimer = 0;
  }

  private triggerStopReaction(): void {
    const prop = this.world.props[this.save.stop];
    prop.triggered = true;
    this.excitedStop = this.save.stop;
    kidsResult("hit", kidsScreenOf(prop.target, this.camera));
    this.ctx?.reward?.({ hit: true });

    const kind = prop.stop.kind;
    if (kind === "eat") {
      this.audio.sparkle();
      this.spawnBurst(prop.target, [0xff4d6d, 0x4ade80, 0xfef08a], 18);
    } else if (kind === "drink") {
      this.audio.waterSkip();
      this.audio.sparkle();
      this.spawnBurst(prop.target, [0x38bdf8, 0xe0faff, 0x7dd3fc], 20);
    } else if (kind === "apple") {
      this.audio.eat();
      this.audio.sparkle();
      for (const a of prop.apples) {
        a.dropped = true;
        a.vel.set((Math.random() - 0.5) * 2.4, 1.5 + Math.random() * 1.4, (Math.random() - 0.5) * 2.4);
      }
      this.spawnBurst(prop.target, [0xef4444, 0x4ade80, 0xfef08a], 22);
    } else if (kind === "bridge") {
      this.audio.duckQuack();
      this.audio.waterSkip();
      this.spawnBurst(prop.target, [0x38bdf8, 0xfacc15, 0xffffff], 18);
    } else if (kind === "lantern") {
      this.audio.fairyChime();
      for (const l of prop.lanterns) {
        l.mat.emissiveIntensity = 1.9;
        if (l.light) l.light.intensity = 3.5;
      }
      this.spawnBurst(prop.target, [0xfef08a, 0xffb84d, 0xf472b6], 26);
    } else if (kind === "meadow") {
      this.audio.jump();
      this.audio.rainbowBoost();
      this.spawnBurst(prop.target, [0xfef08a, 0xff6b9d, 0x38bdf8, 0x4ade80], 24);
    } else if (kind === "finale") {
      this.audio.podiumFanfare();
      this.audio.nicker();
      this.audio.cheer();
      this.horse.celebrate(2.0);
      this.spawnBurst(prop.target, [0xfacc15, 0xff4d6d, 0x38bdf8, 0x4ade80, 0xc084fc], 45);
    }

    this.hud.say(kind === "finale" ? "🏆" : "✨", STOP_REACTION[kind]);
    this.phase = "react";
    this.phaseTimer = 0.55;
  }

  private beginTravelToNext(): void {
    const nextIdx = this.save.stop + 1;
    if (nextIdx >= WALK_STOPS.length) {
      this.phase = "finale";
      this.finaleHold = 2.0;
      this.hud.invite(true);
      return;
    }

    const nextProp = this.world.props[nextIdx];
    this.travelFrom.copy(this.horse.position);
    this.travelTo.copy(nextProp.horseSpot);
    this.travelDuration = 2.7 - 1.22*this.trailPace;
    this.phaseTimer = 0;
    this.hoofTimer = 0.12;
    this.ball.visible = false;
    this.tee.visible = false;

    this.horse.play(this.travelGallop ? "Gallop" : "Walk", 0.22);
    if (entersForestStretch(nextIdx) || this.travelGallop) this.audio.nicker();
    this.phase = "travel";
  }

  private arriveAtNextStop(): void {
    const nextIdx = Math.min(WALK_STOPS.length - 1, this.save.stop + 1);
    const prevLand = WALK_STOPS[this.save.stop].land;
    this.save.stop = nextIdx;
    this.save.animalsSeen += 1;
    saveForestWalk(this.save);

    const prop = this.world.props[nextIdx];
    this.horse.position.copy(prop.horseSpot);
    this.horse.faceToward(prop.lookAt, 1, 14);
    this.applyIdleBehavior(prop.stop.kind);
    this.placeBallAtStop(nextIdx);
    this.hud.stop(prop.stop);
    this.excitedStop = nextIdx;

    if (prop.stop.kind === "finale") {
      this.phase = "finale";
      this.finaleHold = 2.4;
      this.audio.podiumFanfare();
      this.audio.nicker();
      this.audio.cheer();
      this.horse.celebrate(2.2);
      this.spawnBurst(prop.target, [0xfacc15, 0xff4d6d, 0x38bdf8, 0x4ade80, 0xc084fc], 50);
      this.hud.call(
        L("Gyllene Målhagen!", "Golden Meadow Finale!"),
        L("Alla skogens djur firar din skogspromenad!", "All the woodland friends celebrate your walk!"),
        "grand",
      );
      this.hud.invite(true);
      return;
    }

    if (prop.stop.land !== prevLand) {
      const st = FOREST_STRETCHES[prop.stop.land];
      this.hud.call(L(st.sv, st.en), L("Ny glänta i skogen!", "A new forest glade!"), "level");
    }

    const animal = ANIMAL_BY_STOP[nextIdx];
    if (animal) this.hud.sayAnimal(animal);

    this.phase = "ready";
    this.idleFxTimer = 0.8;
  }

  private spawnBurst(origin: THREE.Vector3, colors: readonly number[], count: number): void {
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(
        this.sparkGeo,
        new THREE.MeshBasicMaterial({ color: colors[i % colors.length], transparent: true, opacity: 0.95 }),
      );
      m.position.copy(origin);
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const spd = 1.6 + Math.random() * 3.8;
      this.scene.add(m);
      this.sparks.push({
        mesh: m,
        vel: new THREE.Vector3(Math.cos(a) * spd, 2.2 + Math.random() * 3.4, Math.sin(a) * spd),
        age: 0,
        life: 0.75 + Math.random() * 0.55,
      });
    }
  }

  update(rawDt: number): void {
    const dt = Math.min(0.05, Math.max(0.0001, rawDt));
    this.clock += dt;

    const currentProp = this.world.props[this.save.stop];

    if (this.phase === "ready") {
      // Gently keep the horse oriented toward its berry bush or brook cove
      this.horse.faceToward(currentProp.lookAt, dt, 4.5);
      // Ready ring pulse
      const s = 1 + Math.sin(this.clock * 4.5) * 0.1;
      this.readyRing.scale.set(s, s, 1);

      // Ambient eating / drinking particles & subtle SFX while waiting for the player's next shot!
      this.idleFxTimer -= dt;
      if (this.idleFxTimer <= 0) {
        if (currentProp.stop.kind === "eat") {
          this.idleFxTimer = 2.6;
          this.spawnBurst(currentProp.lookAt, [0x4ade80, 0xff4d6d, 0xfef08a], 5);
        } else if (currentProp.stop.kind === "drink") {
          this.idleFxTimer = 2.8;
          this.spawnBurst(currentProp.lookAt, [0x38bdf8, 0xe0faff], 5);
        } else {
          this.idleFxTimer = 3.5;
        }
      }
    } else if (this.phase === "flight") {
      this.ballFlightAge += dt;
      const u = clamp(this.ballFlightAge / this.ballFlightDuration, 0, 1);
      this.ball.position.lerpVectors(this.ballStart, this.ballTarget, u);
      this.ball.position.y += Math.sin(u * Math.PI) * this.ballArcHeight;
      this.trail.push(this.ball.position.x, this.ball.position.y, this.ball.position.z);
      if (u >= 1 && this.clickMiss) {
        this.clickMiss = false;
        this.phase = "ready";
        this.readyRing.visible = true;
      } else if (u >= 1) this.triggerStopReaction();
    } else if (this.phase === "react") {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) this.beginTravelToNext();
    } else if (this.phase === "travel") {
      this.phaseTimer += dt;
      const u = clamp(this.phaseTimer / this.travelDuration, 0, 1);
      // Smooth ease-in-out along the winding forest trail
      const eased = u * u * (3 - 2 * u);
      const z = THREE.MathUtils.lerp(this.travelFrom.z, this.travelTo.z, eased);
      const straight = THREE.MathUtils.lerp(this.travelFrom.x, this.travelTo.x, eased);
      const x = THREE.MathUtils.lerp(straight,pathX(z)+this.trailSide, Math.sin(Math.PI*eased)*.83);
      let y = pathY(z);
      if (this.travelJump && u > 0.25 && u < 0.72) {
        const ju = (u - 0.25) / 0.47;
        y += 4*ju*(1-ju)*this.stepHeight;
      }
      this.horse.position.set(x, y, z);
      this.horse.faceToward(new THREE.Vector3(pathX(z - 4), pathY(z - 4), z - 4), dt, 7.5);

      this.hoofTimer -= dt;
      if (this.hoofTimer <= 0) {
        this.hoofTimer = this.travelGallop ? 0.26 : 0.42;
        this.audio.gallop();
      }

      if (u >= 1) this.arriveAtNextStop();
    } else if (this.phase === "finale") {
      if (this.finaleHold > 0) this.finaleHold = Math.max(0, this.finaleHold - dt);
      this.idleFxTimer -= dt;
      if (this.idleFxTimer <= 0) {
        this.idleFxTimer = 1.8;
        this.spawnBurst(currentProp.target, [0xfacc15, 0xff4d6d, 0x38bdf8, 0x4ade80], 14);
      }
    }

    // Update horse animation & shadows
    this.horse.update(dt);
    if (this.phase === "travel" && this.travelJump) {
      const jump = (this.phaseTimer / this.travelDuration - .25) / .47;
      if (jump > 0 && jump < 1) this.horse.foldForelegs?.(Math.sin(jump * Math.PI) * .65);
    }

    // Update forest world (atmosphere, ripples, rustling bushes, falling apples, lanterns, woodland animals)
    const horseEating = this.phase === "ready" && currentProp.stop.kind === "eat";
    const horseDrinking = this.phase === "ready" && currentProp.stop.kind === "drink";
    this.world.updateAtmosphere(this.horse.position.x, this.horse.position.y, this.horse.position.z, this.fog, this.sun, this.hemi, this.clock);
    this.world.update(this.clock, dt, this.save.stop, this.horse.position, horseEating, horseDrinking, this.excitedStop);

    // Keep directional sun shadow centered on the horse
    this.sun.position.set(this.horse.position.x + 18, this.horse.position.y + 30, this.horse.position.z + 14);
    this.sun.target.position.copy(this.horse.position);

    // Update sparks / particles
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i];
      sp.age += dt;
      if (sp.age >= sp.life) {
        this.scene.remove(sp.mesh);
        (sp.mesh.material as THREE.Material).dispose();
        this.sparks.splice(i, 1);
        continue;
      }
      sp.vel.y -= 8.5 * dt;
      sp.mesh.position.addScaledVector(sp.vel, dt);
      const fade = 1 - sp.age / sp.life;
      sp.mesh.scale.setScalar(Math.max(0.01, fade));
      (sp.mesh.material as THREE.MeshBasicMaterial).opacity = fade;
    }

    // Smooth camera glide
    const desired = this.desiredCamera(this.save.stop);
    const rate = this.phase === "travel" ? 4.2 : 3.0;
    this.camPos.x = damp(this.camPos.x, desired.pos.x, rate, dt);
    this.camPos.y = Math.max(groundY(this.camPos.x, this.camPos.z) + 1.4, damp(this.camPos.y, desired.pos.y, rate, dt));
    this.camPos.z = damp(this.camPos.z, desired.pos.z, rate, dt);
    this.camLook.x = damp(this.camLook.x, desired.look.x, rate + 1, dt);
    this.camLook.y = damp(this.camLook.y, desired.look.y, rate + 1, dt);
    this.camLook.z = damp(this.camLook.z, desired.look.z, rate + 1, dt);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);

    this.hud.update(dt);
  }

  render(renderer: THREE.WebGLRenderer): void {
    renderer.render(this.scene, this.camera);
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  clickTarget(event: PointerEvent): { x: number; y: number; z: number } | null {
    return groundUnderPointer(event, this.camera, this.ball.position, { ground: (x, z) => groundY(x, z), scene: this.scene });
  }

  gates(): { ready: boolean; shot: boolean } {
    return {
      ready: this.phase === "ready",
      shot: this.phase === "ready" || (this.phase === "finale" && this.finaleHold <= 0),
    };
  }

  dispose(): void {
    this.stopLocale();
    if (typeof window !== "undefined") window.removeEventListener?.("keydown", this.onKeyDown);
    this.hud.dispose();
    for (const sp of this.sparks) {
      this.scene.remove(sp.mesh);
      (sp.mesh.material as THREE.Material).dispose();
    }
    this.sparks.length = 0;
    this.sparkGeo.dispose();
  }
}

