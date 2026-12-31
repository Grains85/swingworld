// Trädgårdsäventyret: the garden's own adventure. One travels with the hedgehog through eight lands to the Dream
// Castle to fetch the big alarm clock, and plays all the way there: every ball gets the deed at hand done (it may
// be aimed as badly as you like, a trail of sparks then runs to the right place), and after every ball one runs,
// slides, bounces or flies on along the road. Nothing ever stops to ask. The journey itself is in journey/story.ts.
import * as THREE from "three";
import { L, onLocaleChange } from "../../i18n/index";
import type { GameAudio } from "../../core/audio";
import type { ShotEvent } from "../../core/events";
import { clamp } from "../../core/events";
import { launchFromShot } from "../../physics/launch";
import { AaaFxSystem, CameraShake, createAaaSceneHandle } from "../shared/aaaVisuals";
import { BombBlast } from "../shared/bombBlast";
import { groundUnderPointer, type ClickSpot } from "../shared/clickPoint";
import { castShadows, Kit, weld } from "../shared/figureKit";
import { BallTrail, createGolfBall, createGolfTee, createReadyRing } from "../shared/golfBallMesh";
import type { GameMode, ModeContext } from "../types";
import { buildBomb, buildBoss, buildFriend, buildZombie, type BossModel, type FriendKind } from "./garden/cast";
import { BOSS_NAMES } from "./garden/levels";
import { Fireworks } from "./garden/sky";
import { modelZombies, shamble, zombieLimbs, type ZombieLimbs } from "./garden/zombie";
import { Hero } from "./journey/hero";
import { JourneyHud } from "./journey/hud";
import { AHEAD, deedZ, groundY, JourneyWorld, roadX, roadY, stopZ } from "./journey/land";
import { RoadLife } from "./journey/life";
import { kidsGardenUniform, weather as wear } from "./journey/nature";
import { BOSS_HEARTS, CHATTER, freshJourney, GATHERINGS, LANDS, loadJourney, saveJourney, STOPS, type Gathering, type Journey, type Stop } from "./journey/story";
import { kidsClearTarget, kidsResult, kidsScreenOf, kidsTarget } from "../../ui/kidsResult";
import { isKidsMode } from "../../core/playerProfile";
import { buildKidsFriendlyZombie, type KidsFriendlyZombie } from "./kidsFriendlyZombie";
import { KidsBall } from "./kidsBall";
import { kidsCalmFoliage } from "../fantasy/course/realistic/forest";
import { KidsEnchantedGarden, type GardenStop } from "./kidsEnchantedGarden";

type Phase = "ready" | "flight" | "sparks" | "blast" | "travel" | "finale" | "away";

/** There may be forty zombies along the road at once: each is modelled a little coarser than in the garden. */
const CROWD_GRAIN = 1.5;
/** Reach of the bang where the ball comes down, and of the one that does the deed. */
const BANG = 9.5;
/** The clock has been ringing this long before a ball begins the next journey. */
const FINALE_HOLD = 6;
const BALL_UP = 0.2;
/** How far the drawbridge leans back while it is up (radians; it used to stand straight up like a door). */
const BRIDGE_UP = -1.12;
/** ...and turned a little to the side, so one sees its railings and thickness instead of a flat face. */
const BRIDGE_TURN = 0.62;

type Sleeper = { group: THREE.Group; limbs: ZombieLimbs; hat: THREE.Object3D | null; x: number; z: number; y: number; phase: number; turn: number; stop: number; gait: Gathering };
/** `own`: made for this one thing, so its shapes can go when it has flown. */
type Flyer = { obj: THREE.Object3D; vel: THREE.Vector3; ang: THREE.Vector3; age: number; life: number; own: boolean };
/** What stands at a stop and waits for the ball. */
type Deed = { stop: Stop; group: THREE.Group; pieces: THREE.Object3D[]; at: THREE.Vector3; hinge: THREE.Object3D | null; friend: Pal | null; fallen: number };
type Pal = { group: THREE.Group; head: THREE.Object3D; phase: number; place: number; x: number; z: number };

/** One piece of a wall: blocks of stone, logs in the wood, ice in the snow, crates in the mine. */
function brick(k: Kit, g: THREE.Group, land: string, nr: number): void {
  const askew = Math.sin(nr * 7.7) * 0.05;
  if (land === "mushrooms") {
    k.tube(g, 0.47, 0.47, 1.86, k.mat(0x5a4230, 0.95), [0, 0, 0], [askew, 0, Math.PI / 2], 16);
    for (const s of [-1, 1]) k.tube(g, 0.4, 0.4, 0.03, k.mat(0xb08a5a, 0.9), [s * 0.94, 0, 0], [0, 0, Math.PI / 2], 16);
  } else if (land === "snow") {
    // clear, deep crystal blue with bright edges, so the wall stands out against the snow
    const ice = k.mat([0x2f8fe0, 0x3fb4ee, 0x2576cc][nr % 3], 0.12, 0.05, 0.22);
    k.box(g, 1.84, 0.88, 1.3, ice, [0, 0, 0], [0, askew, 0]);
    k.box(g, 1.86, 0.07, 1.32, k.mat(0xd8fbff, 0.2, 0, 0.9), [0, 0.4, 0], [0, askew, 0]);
    k.box(g, 1.86, 0.06, 1.32, k.mat(0x1b4f9c, 0.3, 0, 0.05), [0, -0.41, 0], [0, askew, 0]);
    if (nr % 2 === 0) k.add(g, new THREE.OctahedronGeometry(0.34, 0), k.mat(0x8ff0ff, 0.1, 0, 0.7), [Math.sin(nr * 3.1) * 0.5, 0.62, 0.1], [0.7, 1.4, 1.1]);
  } else if (land === "mine") {
    k.box(g, 1.7, 0.88, 1.25, k.mat([0x8a6a44, 0x78583a, 0x82603e][nr % 3], 0.9), [0, 0, 0]);
    for (const y of [-0.36, 0.36]) k.box(g, 1.78, 0.14, 1.33, k.mat(0x4e3a28, 0.9), [0, y, 0]);
    for (const s of [-1, 1]) k.box(g, 0.16, 0.9, 1.33, k.mat(0x33363a, 0.5, 0.6), [s * 0.8, 0, 0]);
  } else {
    k.box(g, 1.86, 0.9, 1.3, k.mat(land === "castle" ? [0x6c6e74, 0x7a7c80, 0x62646c][nr % 3] : [0x9a9284, 0x8a8478, 0xa59c8a][nr % 3], 0.95), [0, 0, 0], [askew * 0.5, askew, 0]);
  }
}

/** Gives back the shapes of something that was built for one stop. (Zombies share theirs and are not scrapped.) */
function scrap(o: THREE.Object3D): void {
  o.traverse((c) => (c as THREE.Mesh).geometry?.dispose());
}

export class GardenAdventureMode implements GameMode {
  readonly id = "garden-adventure" as const;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(52, 16 / 9, 0.1, 700);

  phase: Phase = "ready";
  journey: Journey = freshJourney();
  ball: THREE.Group;

  private readonly audio: GameAudio;
  private readonly ctx: ModeContext;
  private readonly aaa = createAaaSceneHandle(this.scene, "stadium-day");
  private readonly world: JourneyWorld;
  private readonly hero = new Hero();
  private readonly life = new RoadLife();
  private readonly hud = new JourneyHud();
  private readonly blast = new BombBlast();
  private readonly fx = new AaaFxSystem(160);
  private readonly fireworks = new Fireworks();
  private readonly shake = new CameraShake();
  private readonly trail = new BallTrail(0xffe27a, 90);
  private readonly tee = createGolfTee(0.16);
  private readonly ring = createReadyRing(0xffd84a, 0.46);
  private readonly aim: THREE.Group;
  private readonly unLocale: () => void;

  private readonly moulds = new Map<string, THREE.Group>();
  private readonly toBuild: (() => boolean)[] = [];
  private readonly kit = new Kit();
  private curtain = 1;
  private waited = 0;
  private readonly sleepers: Sleeper[] = [];
  private readonly flyers: Flyer[] = [];
  private readonly deeds = new Map<number, Deed>();
  private readonly pals: Pal[] = [];
  private boss: { model: BossModel; hearts: number; hurt: number; x: number; z: number; from: number; hop: number; land: number; stamp: number } | null = null;

  private clock = 0;
  private timer = 0;
  private travel = 0;
  private travelTime = 2;
  private onFoot = true;
  private travelBounces = false;
  private sun = 0;
  private said = 0;
  private strayed = false;
  private idle = 0;
  private finaleTime = 0;
  private nextRocket = 0;
  private knocked = 0;
  private lastKnocked = 0;
  private readonly from = new THREE.Vector3();
  private readonly to = new THREE.Vector3();
  private readonly heading = new THREE.Vector3(0, 0, -1);
  private readonly right = new THREE.Vector3(1, 0, 0);
  private flight = { from: new THREE.Vector3(), to: new THREE.Vector3(), time: 1, age: 0, up: 6 };
  private sparks = { from: new THREE.Vector3(), to: new THREE.Vector3(), age: 0, time: 0.6, next: 0 };
  private shot = { speed: 0, angle: 0, measured: false, distance: 0, exact: false };
  private readonly camAt = new THREE.Vector3();
  private readonly camLook = new THREE.Vector3();
  private readonly wantAt = new THREE.Vector3();
  private readonly wantLook = new THREE.Vector3();

  constructor(audio: GameAudio, ctx: ModeContext) {
    this.audio = audio;
    this.ctx = ctx;
    modelZombies(CROWD_GRAIN);
    this.world = new JourneyWorld(this.scene);
    this.ball = new THREE.Group();
    this.ball.add(createGolfBall(0.15));
    const glow = new THREE.Mesh(new THREE.SphereGeometry(0.26, 14, 12), new THREE.MeshBasicMaterial({ color: 0xffe27a, transparent: true, opacity: 0.3, depthWrite: false }));
    this.ball.add(glow);
    // a soft ring on the ground where the next deed waits
    this.aim = new THREE.Group();
    for (const [r, w] of [[3.2, 0.34], [2.1, 0.2]]) {
      const m = new THREE.Mesh(new THREE.RingGeometry(r - w, r, 44), new THREE.MeshBasicMaterial({ color: 0xfff0a0, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }));
      m.rotation.x = -Math.PI / 2;
      this.aim.add(m);
    }
    this.scene.add(this.hero.group, this.life.group, this.ball, this.tee, this.ring, this.aim, this.trail.line, this.blast.points, this.fx.group, this.fireworks.points);
    this.fireworks.onLaunch = () => this.audio.whoosh(0.5);
    this.fireworks.onBurst = (_c, size) => {
      this.world.glow(0.2 * size);
      this.audio.barrelChainBoom(Math.floor(Math.random() * 4));
    };
    this.unLocale = onLocaleChange(() => this.hud.again(this.boss?.hearts ?? BOSS_HEARTS));
  }

  start(): void {
    this.begin(loadJourney());
  }

  /** "Börja om" is from the garden's gate. */
  restart(): void {
    this.begin(freshJourney());
    saveJourney(this.journey);
  }

  private begin(journey: Journey): void {
    this.journey = journey;
    for (const n of [...this.deeds.keys()]) this.clearDeed(n);
    for (const s of this.sleepers.splice(0)) this.scene.remove(s.group);
    for (const f of this.flyers.splice(0)) this.scene.remove(f.obj);
    for (const p of this.pals.splice(0)) this.scene.remove(p.group);
    this.dropBoss();
    this.blast.clear();
    this.fireworks.clear();
    this.hud.invite(false);
    this.hud.veil(0);
    this.knocked = 0;
    this.finaleTime = 0;
    this.world.castle.clock.rotation.set(0, 0, 0);
    this.world.hour = journey.lap - 1;
    this.ctx.setChoice(null);
    this.ctx.showResults(false);
    this.ctx.showStats(null);
    this.ctx.setHint("");
    // friends who came along earlier are still there
    for (let i = 0; i < Math.min(5, this.journey.friends); i++) this.join((["sunflower", "can", "hedgehog"] as const)[i % 3], roadX(stopZ(this.stop.n) + 5), stopZ(this.stop.n) + 5 + i);
    // taken up again halfway: the bridge just behind us is down already, and the boss has the hearts it had
    for (const s of STOPS.slice(Math.max(0, this.stop.n - 2), this.stop.n)) {
      if (s.kind !== "bridge") continue;
      this.build(s);
      const d = this.deeds.get(s.n)!;
      d.fallen = 1;
      d.hinge!.rotation.x = 0;
    }
    this.prepare(this.stop.n);
    this.buildSome(true);
    if (this.stop.kind === "boss" && this.stop.i > 0) {
      this.bossComes(this.stop.land, this.deeds.get(this.stop.n)!.at);
      this.boss!.hearts = BOSS_HEARTS - this.stop.i;
    }
    this.arrive(true);
    this.updateCamera(1, true);
  }

  private get stop(): Stop {
    return STOPS[this.journey.stop];
  }

  // ---- what stands along the road

  /** Everything for this stop and the two after it: one sees what is coming. */
  private prepare(n: number): void {
    for (const k of [...this.deeds.keys()]) if (k < n - 3) this.clearDeed(k); // (a bridge is crossed a stop later)
    for (let i = this.sleepers.length - 1; i >= 0; i--) {
      if (this.sleepers[i].stop >= n - 1) continue;
      this.scene.remove(this.sleepers[i].group);
      this.sleepers.splice(i, 1);
    }
    this.toBuild.length = 0;
    for (let i = n; i < Math.min(STOPS.length, n + 3); i++) {
      if (this.deeds.has(i)) continue;
      const { land } = STOPS[i];
      for (let z = 0; z < 8; z++) this.toBuild.push(() => this.mould(land, z) === null);
      this.toBuild.push(() => (this.build(STOPS[i]), true));
    }
  }

  /** What is ahead is put up a little at a time while other things are going on, so that no picture has to wait for it. */
  private buildSome(all = false): void {
    while (this.toBuild.length) if (this.toBuild.shift()!() && !all) return;
  }

  private clearDeed(n: number): void {
    const d = this.deeds.get(n);
    if (!d) return;
    this.scene.remove(d.group);
    scrap(d.group);
    this.deeds.delete(n);
  }

  private zombie(land: number, i: number): THREE.Group {
    this.mould(land, i);
    return this.moulds.get(this.mouldKey(land, i))!.clone(true);
  }

  private mouldKey(land: number, i: number): string {
    return [land, this.journey.lap % 3, i % 8].join();
  }

  /** Models one of the eight zombies of a land. Null when it was made just now. */
  private mould(land: number, i: number): THREE.Group | null {
    const key = this.mouldKey(land, i);
    const have = this.moulds.get(key);
    if (have) return have;
    const l = LANDS[land];
    // (the second journey they have changed clothes)
    const shift = (this.journey.lap - 1) % 3;
    const hat = i % 4 === 1 ? "flowerpot" : i % 4 === 2 ? "birdhouse" : i % 4 === 3 ? "moss" : l.hats[(i >> 2) % 2];
    const c = new THREE.Color(l.clothes[i % 2]);
    if (shift) c.offsetHSL(shift * 0.31, 0, 0);
    this.moulds.set(key, buildZombie(hat, c.getHex(), i + land, CROWD_GRAIN));
    return null;
  }

  private sleeper(stop: Stop, i: number, x: number, z: number, y = groundY(x, z), size = 1, gait: Gathering = "crowd"): void {
    const group = this.zombie(stop.land, i + stop.n);
    group.position.set(x, y, z);
    group.scale.setScalar(size * 1.18);
    this.scene.add(group);
    this.sleepers.push({ group, limbs: zombieLimbs(group), hat: group.getObjectByName("hat") ?? null, x, z, y, phase: i * 1.7 + stop.n, turn: 0, stop: stop.n, gait });
  }

  private build(stop: Stop): void {
    const z = deedZ(stop.n);
    const at = new THREE.Vector3(roadX(z), roadY(z), z);
    const group = new THREE.Group();
    group.position.copy(at);
    const ahead = new THREE.Vector3(roadX(z - 3) - roadX(z + 3), 0, -6).normalize();
    group.rotation.y = Math.atan2(-ahead.x, -ahead.z);
    const deed: Deed = { stop, group, pieces: [], at, hinge: null, friend: null, fallen: 0 };
    this.deeds.set(stop.n, deed);
    this.scene.add(group);
    const k = this.kit;
    const wood = k.mat(0x80603f, 0.9);
    const dark = k.mat(0x4e3a28, 0.92);
    // (local: +z is towards the player)
    const piece = (make: (g: THREE.Group) => void, x: number, y: number, pz: number): THREE.Group => {
      const g = new THREE.Group();
      make(g);
      weld(g);
      wear(g, 0.3);
      castShadows(g);
      g.position.set(x, y, pz);
      group.add(g);
      deed.pieces.push(g);
      return g;
    };
    const crowd = (n: number, spread: number, back = 0) => {
      for (let i = 0; i < n; i++) {
        const a = i * 2.39996 + stop.n;
        const r = spread * Math.sqrt((i + 0.6) / n);
        const px = at.x + Math.cos(a) * r;
        const pz = at.z + Math.sin(a) * r * 0.75 - back;
        this.sleeper(stop, i, px, pz, undefined, i % 5 === 4 ? 0.74 : 1);
      }
    };

    switch (stop.kind) {
      case "zombies":
        this.gather(stop, at, crowd);
        break;
      case "cage": {
        // a friend in a birdcage, and somebody asleep on guard on each side
        const friend = this.friend((["sunflower", "can", "hedgehog"] as const)[stop.n % 3]);
        friend.group.position.set(0, 0.35, 0);
        group.add(friend.group);
        deed.friend = { group: friend.group, head: friend.head, phase: stop.n, place: 0, x: 0, z: 0 };
        const gold = k.mat(0xf0b83a, 0.3, 0.6);
        piece((g) => k.tube(g, 1.7, 1.85, 0.35, gold, [0, 0, 0], [0, 0, 0], 26), 0, 0.17, 0);
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          piece((g) => {
            k.tube(g, 0.06, 0.06, 3, gold, [0, 1.5, 0], [0, 0, 0], 8);
            k.tube(g, 0.055, 0.055, 1.9, gold, [-Math.cos(a) * 0.75, 3.5, -Math.sin(a) * 0.75], [Math.sin(a) * -0.95, 0, Math.cos(a) * 0.95], 8);
          }, Math.cos(a) * 1.6, 0.3, Math.sin(a) * 1.6);
        }
        piece((g) => {
          k.ball(g, 0.35, gold, [0, 0, 0]);
          k.add(g, new THREE.TorusGeometry(0.4, 0.08, 8, 20), gold, [0, 0.7, 0]);
        }, 0, 4.4, 0);
        for (let i = 0; i < 4; i++) this.sleeper(stop, i, at.x + (i % 2 ? 1 : -1) * (3.4 + (i >> 1) * 1.7), at.z + (i >> 1) * -1.6);
        break;
      }
      case "wall":
        for (let row = 0; row < 4; row++) {
          for (let i = 0; i < 6 - row; i++) {
            const land = LANDS[stop.land].id;
            const nr = i * 2 + row + stop.n;
            piece((g) => brick(k, g, land, nr), (i - (5 - row) / 2) * 1.95, 0.48 + row * 0.92, (row % 2) * 0.2);
          }
        }
        for (let i = 0; i < 2; i++) this.sleeper(stop, i, at.x + (i ? 1.1 : -1.1), at.z, at.y + 4.0, 0.8);
        for (let i = 0; i < 3; i++) this.sleeper(stop, i + 2, at.x + (i - 1) * 3, at.z - 3.4);
        break;
      case "tower": {
        for (const x of [-1.2, 1.2]) for (const pz of [-1.2, 1.2]) piece((g) => k.tube(g, 0.17, 0.22, 5.4, wood, [0, 0, 0], [0, 0, 0], 10), x, 2.7, pz);
        for (const y of [1.6, 3.6]) for (const s of [-1, 1]) piece((g) => k.box(g, 2.9, 0.2, 0.14, dark, [0, 0, 0], [0, 0, s * 0.5]), 0, y, s * 1.3);
        piece((g) => {
          k.box(g, 3.6, 0.28, 3.6, wood, [0, 0, 0]);
          for (const s of [-1, 1]) {
            k.box(g, 3.6, 0.5, 0.14, dark, [0, 0.6, s * 1.75]);
            k.box(g, 0.14, 0.5, 3.6, dark, [s * 1.75, 0.6, 0]);
          }
        }, 0, 5.5, 0);
        piece((g) => {
          for (const x of [-1.5, 1.5]) for (const q of [-1.5, 1.5]) k.tube(g, 0.09, 0.09, 2.9, wood, [x, -1.4, q], [0, 0, 0], 8);
          k.add(g, new THREE.ConeGeometry(3, 1.7, 4), k.mat(0x4c4a48, 0.9), [0, 0.8, 0], 1, [0, Math.PI / 4, 0]);
        }, 0, 8.6, 0);
        this.sleeper(stop, 0, at.x, at.z, at.y + 5.65, 0.85);
        for (let i = 1; i < 5; i++) this.sleeper(stop, i, at.x + (i % 2 ? 1 : -1) * (2.8 + (i >> 1)), at.z + 1.2 - (i >> 1) * 1.8);
        break;
      }
      case "cake":
        // a cart piled with fireworks
        piece((g) => {
          k.box(g, 4.2, 0.4, 2.4, wood, [0, 0, 0]);
          for (const x of [-1.5, 1.5]) for (const s of [-1, 1]) k.tube(g, 0.62, 0.62, 0.22, dark, [x, -0.3, s * 1.3], [Math.PI / 2, 0, 0], 20);
        }, 0, 0.95, 0);
        for (let i = 0; i < 5; i++) {
          const g = buildBomb(i === 2 ? "tomato" : "rocket");
          g.scale.setScalar(1.5);
          g.position.set((i - 2) * 0.95, 2.0 + (i % 2) * 0.35, (i % 2) * 0.5 - 0.2);
          group.add(g);
          deed.pieces.push(g);
        }
        crowd(6, 6);
        break;
      case "water": {
        for (let i = 0; i < 4; i++) piece((g) => k.tube(g, 0.2, 0.26, 5, dark, [0, 0, 0], [0, 0, 0], 10), Math.cos(i * 1.571 + 0.785) * 1.7, 2.5, Math.sin(i * 1.571 + 0.785) * 1.7);
        piece((g) => {
          k.tube(g, 2.3, 2.3, 3.2, wood, [0, 0, 0], [0, 0, 0], 26);
          for (const y of [-1.1, 0, 1.1]) k.add(g, new THREE.TorusGeometry(2.33, 0.11, 8, 30), k.mat(0x33363a, 0.5, 0.6), [0, y, 0], 1, [Math.PI / 2, 0, 0]);
          k.add(g, new THREE.ConeGeometry(2.7, 1.5, 26), k.mat(0x4c4a48, 0.9), [0, 2.35, 0]);
        }, 0, 6.5, 0);
        crowd(6, 6.4);
        break;
      }
      case "bridge": {
        // a drawbridge pulled up on the far side, leaning back so one sees its deck, with railings, ropes and a striped beam:
        // never a flat dark door. Its ropes run over two posts with red knobs to shoot at.
        const plank = k.mat(0xc08a4e, 0.85);
        const plankDark = k.mat(0x9a6836, 0.88);
        const rail = k.mat(0xe0b070, 0.8);
        const deck = new THREE.Group();
        for (let i = 0; i < 9; i++) k.box(deck, 5.4, 0.26, 1.06, i % 2 ? plank : plankDark, [0, 0, 0.6 + i * 1.14]);
        for (const sx of [-1, 1]) {
          for (let i = 0; i < 4; i++) k.box(deck, 0.2, 1.25, 0.2, rail, [sx * 2.7, 0.75, 0.7 + i * 3.1]);
          k.box(deck, 0.22, 0.2, 10.2, rail, [sx * 2.7, 1.4, 5.1]);
          k.box(deck, 0.14, 0.12, 10.2, plankDark, [sx * 2.7, 0.8, 5.1]);
        }
        // striped beams across the top end, and bright diagonal braces on both faces so whichever side shows reads as a bridge
        for (let i = 0; i < 6; i++) for (const yy of [-0.2, 0.2]) k.box(deck, 0.9, 0.5, 0.12, k.mat(i % 2 ? 0xf4f0e4 : 0xe0433a, 0.6), [-2.25 + i * 0.9, yy, 10.25]);
        for (const yy of [-0.2, 0.34]) {
          const len = Math.hypot(5.0, 8.6);
          const ang = Math.atan2(5.0, 8.6);
          for (const sx of [-1, 1]) k.box(deck, 0.26, 0.12, len, k.mat(0xf2c27a, 0.8), [0, yy, 5.1], [0, sx * ang, 0]);
        }
        for (const sx of [-1, 1]) for (let i = 0; i < 4; i++) k.box(deck, 0.2, 1.25, 0.2, rail, [sx * 2.7, -0.75, 0.7 + i * 3.1]);
        for (const sx of [-1, 1]) k.box(deck, 0.22, 0.2, 10.2, rail, [sx * 2.7, -1.4, 5.1]);
        weld(deck);
        wear(deck, 0.18);
        castShadows(deck);
        deck.position.set(0, 0.06, -5.2);
        deck.rotation.x = BRIDGE_UP;
        deck.rotation.y = BRIDGE_TURN;
        group.add(deck);
        deed.hinge = deck;
        for (const sx of [-1, 1]) {
          piece((g) => {
            k.tube(g, 0.3, 0.36, 6.4, wood, [0, 0, 0], [0, 0, 0], 12);
            k.ball(g, 0.5, k.mat(0xe0433a, 0.4), [0, 3.4, 0]);
            k.tube(g, 0.07, 0.07, 3.6, k.mat(0xe8d8a8, 0.9), [0, 3.1, 1.6], [1.15, 0, 0], 8);
          }, sx * 3.3, 3.2, -4.6);
        }
        for (let i = 0; i < 5; i++) this.sleeper(stop, i, at.x + (i - 2) * 1.9, at.z - 8 - (i % 2) * 1.8);
        break;
      }
      case "lantern": {
        // a string of paper lanterns hung between two poles across the road, dark until the ball lights them
        for (const sx of [-1, 1]) {
          piece((g) => {
            k.tube(g, 0.16, 0.2, 5.6, wood, [0, 2.8, 0], [0, 0, 0], 10);
            k.ball(g, 0.26, k.mat(0xf0b83a, 0.35, 0.6), [0, 5.7, 0]);
          }, sx * 4.2, 0, 0);
        }
        piece((g) => k.tube(g, 0.035, 0.035, 8.4, dark, [0, 0, 0], [0, 0, Math.PI / 2], 6), 0, 5.35, 0);
        const colors = [0xff3b4e, 0xffb020, 0xff4fa8, 0xff7a1a, 0xf43f6e, 0xffc83a];
        for (let i = 0; i < 6; i++) {
          const x = -3.3 + i * 1.32;
          const y = 4.55 - Math.sin((i / 5) * Math.PI) * 0.55;
          piece((g) => {
            k.tube(g, 0.025, 0.025, 0.5, dark, [0, 0.62, 0], [0, 0, 0], 6);
            const paper = k.mat(colors[i], 0.55, 0, 0.12);
            k.ball(g, 0.46, paper, [0, 0, 0], [1, 1.2, 1]);
            for (const yy of [-0.5, 0.5]) k.tube(g, 0.17, 0.17, 0.1, k.mat(0x3a2a20, 0.7), [0, yy, 0], [0, 0, 0], 12);
            k.tube(g, 0.03, 0.03, 0.34, k.mat(0xffd24a, 0.6), [0, -0.7, 0], [0, 0, 0], 6);
          }, x, y, 0);
        }
        for (let i = 0; i < 3; i++) this.sleeper(stop, i, at.x + (i - 1) * 3.2, at.z - 3.2);
        break;
      }
      case "chest": {
        // a big treasure chest: warm wood, gold bands and lock, a rounded lid with a gold ridge
        const chestWood = k.mat(0xd0702c, 0.7);
        const chestDark = k.mat(0x8a4418, 0.8);
        const gold = k.mat(0xffcc3a, 0.28, 0.75, 0.25);
        piece((g) => {
          k.box(g, 4.2, 1.9, 2.7, chestWood, [0, 0.95, 0]);
          k.box(g, 4.26, 0.22, 2.76, chestDark, [0, 0.2, 0]);
          for (const sx of [-1.35, 1.35]) k.box(g, 0.36, 1.94, 2.76, gold, [sx, 0.95, 0]);
          k.box(g, 4.3, 0.2, 2.8, gold, [0, 1.86, 0]);
        }, 0, 0, 0);
        const lid = piece((g) => {
          k.box(g, 4.2, 0.7, 2.7, chestWood, [0, 0.35, -1.35]);
          const dome = new THREE.CylinderGeometry(1.35, 1.35, 4.2, 20, 1, false, 0, Math.PI);
          dome.rotateZ(Math.PI / 2);
          dome.rotateY(Math.PI / 2);
          k.add(g, dome, chestWood, [0, 0.7, -1.35]);
          for (const sx of [-1.35, 1.35]) k.box(g, 0.38, 0.74, 2.76, gold, [sx, 0.35, -1.35]);
          k.box(g, 0.7, 0.9, 0.18, gold, [0, 0.2, 0.06]);
          k.box(g, 0.22, 0.3, 0.22, chestDark, [0, 0.12, 0.1]);
        }, 0, 1.92, 1.35);
        lid.name = "lid";
        for (let i = 0; i < 4; i++) this.sleeper(stop, i, at.x + (i % 2 ? 1 : -1) * (3.6 + (i >> 1) * 1.4), at.z - (i >> 1) * 1.8 + 0.6);
        break;
      }
      case "boss":
        if (stop.i === 0) this.bossComes(stop.land, at);
        crowd(stop.i === 2 ? 0 : 3, 7, 3);
        break;
      case "bell":
        break;
    }
  }

  /** Zombies are not always just a crowd. */
  private gather(stop: Stop, at: THREE.Vector3, crowd: (n: number, spread: number) => void): void {
    const how = this.gathering(stop);
    if (how === "crowd") crowd(6 + (stop.n % 2), 5.6);
    else if (how === "pins") {
      // ten of them, set up like skittles
      for (let row = 0, i = 0; row < 4; row++) for (let n = 0; n <= row; n++, i++) this.sleeper(stop, i, at.x + (n - row / 2) * 1.75, at.z + 1.8 - row * 1.5, undefined, 0.86, how);
    } else if (how === "tower") {
      // three, two, one, on each other's shoulders
      for (let row = 0, i = 0; row < 3; row++) for (let n = 0; n < 3 - row; n++, i++) this.sleeper(stop, i, at.x + (n - (2 - row) / 2) * 1.5, at.z, at.y + row * 2.35 + (row ? 0.01 : 0), 0.95, how);
    } else if (how === "line") {
      // one behind the other, all the way over the road and back
      for (let i = 0; i < 8; i++) this.sleeper(stop, i, at.x, at.z, undefined, 0.92, how);
    } else for (let i = 0; i < 8; i++) this.sleeper(stop, i, at.x, at.z, undefined, 0.95, how);
  }

  private gathering(stop: Stop): Gathering {
    return GATHERINGS[STOPS.slice(0, stop.n).filter((s) => s.kind === "zombies").length % GATHERINGS.length];
  }

  private bossComes(land: number, at: THREE.Vector3): void {
    this.dropBoss();
    const model = buildBoss(LANDS[land].boss);
    model.group.position.copy(at);
    model.group.scale.setScalar(0.92);
    this.scene.add(model.group);
    this.boss = { model, hearts: BOSS_HEARTS, hurt: 0, x: at.x, z: at.z, from: at.z, hop: 1, land, stamp: 2.5 };
  }

  private dropBoss(): void {
    if (this.boss) {
      this.scene.remove(this.boss.model.group);
      scrap(this.boss.model.group);
    }
    this.boss = null;
  }

  /** A new friend, of the same shapes as the last of its kind. */
  private friend(kind: FriendKind): { group: THREE.Group; head: THREE.Object3D } {
    let m = this.moulds.get(kind);
    if (!m) {
      const f = buildFriend(kind);
      f.head.name = "head";
      this.moulds.set(kind, (m = f.group));
    }
    const group = m.clone(true);
    group.userData.gardenFriendKind = kind;
    return { group, head: group.getObjectByName("head") ?? group };
  }

  /** A friend comes along (the first five; after that they stand by the road and wave). */
  private join(kind: FriendKind | THREE.Group, x: number, z: number, head?: THREE.Object3D): void {
    let group: THREE.Group;
    if (typeof kind === "string") {
      const f = this.friend(kind);
      group = f.group;
      head = f.head;
    } else group = kind;
    group.scale.setScalar(0.62);
    this.scene.add(group);
    const place = this.pals.length;
    this.pals.push({ group, head: head ?? new THREE.Object3D(), phase: place * 1.3, place, x, z });
    if (this.pals.length > 5) {
      const gone = this.pals.shift()!;
      this.scene.remove(gone.group);
      this.pals.forEach((p, i) => (p.place = i));
    }
  }

  // ---- the round: ready, the ball flies, it goes off, and on we go

  private arrive(first = false): void {
    const s = this.stop;
    this.phase = "ready";
    this.hero.mount(null);
    const z = stopZ(s.n);
    const deed = this.deeds.get(s.n)!;
    this.from.set(roadX(z), roadY(z), z);
    this.heading.set(deed.at.x - this.from.x, 0, deed.at.z - this.from.z).normalize();
    this.right.set(-this.heading.z, 0, this.heading.x);
    this.ball.visible = this.tee.visible = this.ring.visible = true;
    this.ball.position.set(this.from.x, this.from.y + BALL_UP, z);
    this.tee.position.set(this.from.x, this.from.y + 0.04, z);
    this.ring.position.set(this.from.x, this.from.y + 0.09, z);
    this.aim.visible = s.kind !== "bell";
    this.aim.position.set(deed.at.x, deed.at.y + 0.16, deed.at.z);
    this.hero.group.position.copy(this.from).addScaledVector(this.right, -0.86);
    this.hero.group.rotation.y = Math.atan2(this.right.x, this.right.z);
    this.trail.clear();
    this.life.arrive(s.n);
    const l = LANDS[s.land];
    this.world.setWeather(l.weather);
    this.hud.stop(s, this.boss?.hearts ?? BOSS_HEARTS);
    const entered = s.n === 0 || STOPS[s.n - 1].land !== s.land;
    if (entered || first) {
      this.hud.call(L(l.sv, l.en));
      this.hud.say(l.hello);
      if (entered && !first) this.audio.podiumFanfare();
    } else if (s.kind === "boss" && s.i === 0) {
      this.hud.call(L(BOSS_NAMES[l.boss].sv, BOSS_NAMES[l.boss].en) + "!", "", "boss");
      this.hud.say(l.bossTalk);
      this.audio.trexRoar();
      this.shake.kick(0.4);
    } else if (s.kind === "bell") {
      this.hud.say({ sv: "Där hänger den! Slå på klockan så att hela världen vaknar!", en: "There it hangs! Hit the clock and wake the whole world!" });
    } else if (s.i === 0 && s.kind === "cage") this.hud.say({ sv: "Hör du? Någon ropar inifrån buren!", en: "Do you hear? Somebody is calling from the cage!" });
    else if (s.i === 0 && s.kind === "lantern") this.hud.say({ sv: "Lyktorna är släckta. Tänd dem, så blir det fest!", en: "The lanterns are out. Light them, and the party begins!" });
    else if (s.i === 0 && s.kind === "chest") this.hud.say({ sv: "En skattkista! Vad kan det vara i den?", en: "A treasure chest! What could be inside?" });
    else if (s.i === 0 && s.kind === "bridge" && s.n > 30) this.hud.say({ sv: "En bro till. Du vet hur man gör!", en: "Another bridge. You know what to do!" });
  }

  gates(): { ready: boolean; shot: boolean } {
    const open = this.phase === "ready" || (this.phase === "finale" && this.finaleTime >= FINALE_HOLD);
    return { ready: open, shot: open };
  }

  onBallReady(): void {
    if (this.phase === "ready") this.ring.visible = true;
  }

  onImpact(): void {}

  /** Shift + click: the ball is played to the spot under the mouse. */
  private kidsChest(): THREE.Vector3 | null {
    const lead = this.kidsLead;
    if (!isKidsMode() || !lead || !lead.group.visible || lead.stop !== this.stop.n) return null;
    const g = lead.group;
    const h = (g.userData.kidsHeight as number | undefined) ?? 2.8;
    const bull = g.getObjectByName("kids-chest-bullseye");
    if (bull) {
      g.updateMatrixWorld(true);
      return bull.getWorldPosition(new THREE.Vector3());
    }
    // upper body / chest: 60 % of the zombie's height
    return g.position.clone().setY(g.position.y + h * g.scale.y * 0.6);
  }

  clickTarget(event: PointerEvent): ClickSpot | null {
    if (this.phase !== "ready") return null;
    const d = this.deeds.get(this.stop.n);
    // stops without a zombie (boss, cage, water, chest ...) show the ring on the stop itself
    const chest = this.kidsChest() ?? (isKidsMode() && d ? d.at.clone().setY(d.at.y + 1.6) : null);
    if (chest && d) {
      // a click on the zombie's body or inside the displayed chest ring sends the ball to this stop
      const c = kidsScreenOf(chest, this.camera);
      const g = this.kidsLead?.group;
      const h = g ? ((g.userData.kidsHeight as number | undefined) ?? 2.8) * g.scale.y : 0;
      const top = g ? kidsScreenOf(g.position.clone().setY(g.position.y + h), this.camera) : null;
      const feet = g ? kidsScreenOf(g.position, this.camera) : null;
      const k = Math.min(1.25, Math.max(0.7, window.innerHeight / 1080));
      let ringRadius = Math.max(130 * k, window.innerHeight * 0.085);
      const bull = isKidsMode() && this.kidsChest() ? g?.getObjectByName("kids-chest-bullseye") : undefined;
      if (bull && c) {
        bull.updateMatrixWorld(true);
        // the clickable target covers the whole displayed bullseye, including its outline
        for (let i = 0; i < 16; i++) {
          const a = i / 16 * Math.PI * 2;
          const p = kidsScreenOf(bull.localToWorld(new THREE.Vector3(Math.cos(a), Math.sin(a), 0)), this.camera);
          if (p) ringRadius = Math.max(ringRadius, Math.hypot(p.x - c.x, p.y - c.y) * 1.03);
        }
      }
      // Render places the lead in the composed lane. A simulation tick
      // between the draw and pointerdown may have moved its model home.
      const centre = this.drawnTarget?.stop === this.stop.n ? this.drawnTarget : c;
      const inRing = !!centre && Math.hypot(event.clientX - centre.x, event.clientY - centre.y) <= ringRadius;
      const inBody = !!g && !!c && !!top && !!feet && event.clientY >= top.y && event.clientY <= feet.y && Math.abs(event.clientX - c.x) <= Math.abs(feet.y - top.y) * 0.2;
      if (inRing || inBody) {
        const t = this.goal(d);
        return { x: t.x, y: t.y, z: t.z };
      }
    }
    return groundUnderPointer(event, this.camera, this.from, { ground: (x, z) => groundY(x, z), reach: 60, solids: this.sleepers.map((s) => s.group), scene: this.scene });
  }

  onShot(event: ShotEvent): void {
    if (this.phase === "finale" && this.finaleTime >= FINALE_HOLD) {
      this.nextJourney();
      return;
    }
    if (this.phase !== "ready") return;
    const deed = this.deeds.get(this.stop.n)!;
    const launch = launchFromShot(event);
    this.journey.shots += 1;
    this.lastKnocked = 0;
    const f = this.flight;
    f.from.copy(this.ball.position);
    f.age = 0;
    const target = this.goal(deed);
    if (event.landAt) f.to.set(event.landAt.x, event.landAt.y, event.landAt.z);
    else if (this.stop.kind === "bell") f.to.copy(target); // (nobody misses a clock as big as a house)
    else {
      // the swing decides: harder is further, and the ball starts where it was sent; near enough is drawn to the mark
      const reach = clamp(11 + launch.ballSpeedMs * 0.5, 14, 42);
      const a = clamp(launch.direction * 0.8, -0.6, 0.6);
      const x = this.from.x + (this.heading.x * Math.cos(a) + this.right.x * Math.sin(a)) * reach;
      const z = this.from.z + (this.heading.z * Math.cos(a) + this.right.z * Math.sin(a)) * reach;
      f.to.set(x, groundY(x, z) + BALL_UP, z);
      const off = Math.hypot(x - target.x, z - target.z);
      if (off < 9) f.to.lerp(target, clamp(1.25 - off / 9, 0, 1));
    }
    const way = Math.hypot(f.to.x - f.from.x, f.to.z - f.from.z);
    const angle = clamp(launch.launchAngle, 0.12, 0.9);
    f.up = clamp(way * 0.16 + angle * 9, 2.5, 13);
    f.time = clamp(0.75 + way / 48 + f.up * 0.03, 0.8, 1.9);
    this.shot = { speed: launch.ballSpeedMs, angle: (launch.launchAngle * 180) / Math.PI, measured: Boolean(event.ballSpeedMs && event.ballSpeedMs > 0), distance: way, exact: false };
    this.phase = "flight";
    this.ring.visible = false;
    this.hero.swing();
    this.audio.hit(clamp(event.speed, 0.4, 1));
    this.audio.whoosh(clamp(event.speed, 0.4, 1));
    this.ctx.setHint("");
  }

  /** The spot that does the deed. */
  private goal(d: Deed): THREE.Vector3 {
    if (d.stop.kind === "bell") {
      const c = this.world.castle.clock.getWorldPosition(new THREE.Vector3());
      return c.add(new THREE.Vector3(0, 0, 1.6));
    }
    if (d.stop.kind === "boss" && this.boss) return new THREE.Vector3(this.boss.x, groundY(this.boss.x, this.boss.z) + 1.2, this.boss.z);
    return new THREE.Vector3(d.at.x, d.at.y + (d.stop.kind === "tower" || d.stop.kind === "water" ? 1.6 : BALL_UP), d.at.z);
  }

  private bang(at: THREE.Vector3, size: number): void {
    // kids: no brown smoke cloud; the celebration is the portal and the stars
    if (!isKidsMode()) {
      this.blast.explode(at, size);
      this.fx.spawnShockwave(new THREE.Vector3(at.x, at.y + 0.1, at.z), 0xffd84a, 6 * size);
    }
    if (!isKidsMode()) this.fx.burstTurfDivots(at, Math.round(14 * size));
    this.world.glow(0.35 * size);
    this.shake.kick(0.45 * size);
    this.life.scare(at);
    this.audio.explode();
  }

  private landed(): void {
    const deed = this.deeds.get(this.stop.n)!;
    const at = this.flight.to.clone();
    this.ball.visible = false;
    this.tee.visible = false;
    const target = this.goal(deed);
    const off = Math.hypot(at.x - target.x, at.z - target.z);
    this.shot.exact = off < 2.5;
    this.strayed = false;
    if (off < BANG * 0.7 || this.stop.kind === "bell") {
      this.bang(this.stop.kind === "bell" ? at : at.clone().setY(at.y + 0.3), 1.25);
      this.launchNear(at, BANG);
      this.done(deed, at);
      return;
    }
    // it came down somewhere else: that spot blows up all the same, and from there a trail of sparks runs to the mark
    this.bang(at, 0.8);
    this.launchNear(at, BANG * 0.8);
    this.sparks = { from: at, to: target, age: 0, time: clamp(off / 38, 0.35, 0.95), next: 0 };
    this.phase = "sparks";
    this.strayed = true;
    this.audio.spaceLaunch();
  }

  private launchNear(at: THREE.Vector3, reach: number): void {
    for (let i = this.sleepers.length - 1; i >= 0; i--) {
      const s = this.sleepers[i];
      // The visible children's target represents the current stop. Its
      // staged pose is camera-relative and must not drive a world-space hit.
      const lane = isKidsMode() && s.stop === this.stop.n && s === this.kidsLead;
      const centre = lane ? this.deeds.get(s.stop)?.at ?? s.group.position : s.group.position;
      if (Math.hypot(centre.x - at.x, centre.z - at.z) <= reach) this.launch(i, at);
    }
  }

  /** Off goes a zombie, arms and legs and hat, home to bed. */
  private launch(i: number, at: THREE.Vector3): void {
    const s = this.sleepers.splice(i, 1)[0];
    const p = s.group.position;
    const dx = p.x - at.x;
    const dz = p.z - at.z;
    const d = Math.hypot(dx, dz) || 1;
    const push = 6 + Math.random() * 6;
    if (isKidsMode() && s.group.visible) {
      // kids: the zombie flies off to the right, still in view, leaving a golden trail
      s.group.userData.kidsFlyer = true;
      s.group.userData.kidsLimbs = s.limbs;
      s.group.userData.kidsWasLead = s === this.kidsLead;
      this.fly(s.group, new THREE.Vector3(7.5, 7.5, -1.5), 1.2, 3.2);
    } else this.fly(s.group, new THREE.Vector3((dx / d) * push + (Math.random() - 0.5) * 4, 11 + Math.random() * 7, (dz / d) * push - 3), 9, 1.9);
    if (s.hat) {
      const w = s.hat.getWorldPosition(new THREE.Vector3());
      const size = s.group.scale.x;
      s.hat.removeFromParent();
      s.hat.position.copy(w);
      s.hat.scale.setScalar(size);
      this.scene.add(s.hat);
      // kids: no small flying debris in front of the homecoming portal
      if (isKidsMode()) s.hat.visible = false;
      this.fly(s.hat, new THREE.Vector3((Math.random() - 0.5) * 8, 14 + Math.random() * 6, (Math.random() - 0.5) * 8), 13, 2);
    }
    this.lastKnocked += 1;
    this.knocked += 1;
    this.journey.zombies += 1;
  }

  private fly(obj: THREE.Object3D, vel: THREE.Vector3, spin: number, life: number, own = false): void {
    this.flyers.push({ obj, vel, ang: new THREE.Vector3((Math.random() - 0.5) * spin, (Math.random() - 0.5) * spin, (Math.random() - 0.5) * spin), age: 0, life, own });
  }

  /** The things that stood there take to the air. */
  private scatter(d: Deed, at: THREE.Vector3, power = 1): void {
    d.group.updateMatrixWorld(true);
    for (const p of d.pieces) {
      this.scene.attach(p);
      const dx = p.position.x - at.x;
      const dz = p.position.z - at.z;
      const r = Math.hypot(dx, dz) || 1;
      const push = (3 + Math.random() * 7) * power;
      this.fly(p, new THREE.Vector3((dx / r) * push + (Math.random() - 0.5) * 3, (7 + Math.random() * 9) * power, (dz / r) * push - 2 * power), 11, 2.2, true);
    }
    d.pieces.length = 0;
  }

  private done(d: Deed, at: THREE.Vector3): void {
    // a ball that came down somewhere else is a miss, even though the spark trail then finishes the stop
    kidsResult(this.strayed ? "miss" : this.lastKnocked > 0 || d.stop.kind !== "zombies" ? "hit" : "miss", kidsScreenOf(at, this.camera));
    const { kind, land } = d.stop;
    this.phase = "blast";
    this.timer = 1.0;
    this.aim.visible = false;
    if (kind !== "boss") for (let i = this.sleepers.length - 1; i >= 0; i--) if (this.sleepers[i].stop === d.stop.n) {
      // keep hidden companions hidden when the visible zombie goes home
      const hidden = isKidsMode() && !this.sleepers[i].group.visible;
      const g = this.sleepers[i].group;
      this.launch(i, at);
      if (hidden) g.visible = false;
    }
    let word = "";
    if (kind === "cage" && d.friend) {
      this.scatter(d, at, 0.9);
      const f = d.friend;
      const w = f.group.getWorldPosition(new THREE.Vector3());
      f.group.removeFromParent();
      f.group.position.copy(w);
      this.join(f.group, w.x, w.z, f.head);
      d.friend = null;
      this.journey.friends += 1;
      this.audio.fairyChime();
      this.fx.burstConfetti(w.setY(w.y + 2), 34);
      word = L("Fri!", "Free!");
    } else if (kind === "wall" || kind === "tower") {
      this.scatter(d, at, kind === "wall" ? 1.15 : 1);
      this.audio.collapse();
      word = kind === "tower" ? L("Timmer!", "Timber!") : L("Vägen är öppen!", "The way is open!");
    } else if (kind === "cake") {
      this.scatter(d, at, 1.4);
      for (let i = 0; i < 9; i++) this.fireworks.rocket(d.at.x + (i - 4) * 5, d.at.z - 20 - (i % 3) * 9, 20 + (i % 4) * 6);
      this.audio.tnt();
      this.timer = 1.7;
      word = L("Fyrverkeri!", "Fireworks!");
    } else if (kind === "water") {
      this.scatter(d, at, 0.9);
      const w = new THREE.Vector3(d.at.x, d.at.y + 3, d.at.z);
      this.fx.burstIceSpray(w, 0, 1, 60);
      this.fx.burstIceSpray(w, 0, -1, 60);
      for (let i = 0; i < 3; i++) this.fx.spawnShockwave(new THREE.Vector3(d.at.x, d.at.y + 0.2 + i * 0.1, d.at.z), 0x7fdcff, 12 + i * 5);
      this.launchNear(d.at, 24);
      this.audio.waterSkip();
      word = L("Plask!", "Splash!");
    } else if (kind === "lantern") {
      // the lanterns light up warm and bright, bob up on their strings and let go of a shower of sparks
      for (const p of d.pieces.slice(2)) {
        p.traverse((c) => {
          const m = (c as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
          if (m?.isMeshStandardMaterial) m.emissiveIntensity = 2.6;
        });
        this.fx.burstSparks(p.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.4, 0)), 0xffc23a, 10);
      }
      d.fallen = 0;
      this.world.glow(0.8);
      this.audio.fairyChime();
      this.fx.burstConfetti(d.at.clone().setY(d.at.y + 4), 40);
      word = L("Lyktorna lyser!", "The lanterns are lit!");
    } else if (kind === "chest") {
      const lid = d.group.getObjectByName("lid");
      if (lid) lid.rotation.x = -1.9;
      const w = d.at.clone().setY(d.at.y + 1.8);
      this.fx.burstConfetti(w, 60);
      this.fx.burstSparks(w, 0xffd84a, 40);
      for (let i = 0; i < 5; i++) this.fireworks.rocket(d.at.x + (i - 2) * 6, d.at.z - 18 - (i % 2) * 8, 18 + (i % 3) * 6);
      this.audio.fairyChime();
      this.audio.cheer();
      this.timer = 1.6;
      word = L("En skatt!", "Treasure!");
    } else if (kind === "bridge") {
      d.fallen = 0.001;
      this.timer = 1.75;
      this.audio.gate();
      word = L("Bron är nere!", "The bridge is down!");
    } else if (kind === "boss") word = this.hitBoss();
    else if (kind === "bell") {
      this.ringTheClock();
      return;
    } else word = this.gathering(d.stop) === "pins" ? "Strike!" : this.lastKnocked >= 6 ? L("Alla flög!", "They all flew!") : L("God natt!", "Good night!");

    this.fx.burstSparks(at, 0xffe27a, 24);
    this.hero.cheer(1.6);
    if (this.lastKnocked >= 5) this.audio.cheer();
    else if (this.lastKnocked > 0) this.audio.zombieDance();
    const down = kind === "boss" && this.boss === null;
    if (!down) this.ctx.setHint((this.shot.exact ? L("Mitt i prick! ", "Bullseye! ") : "") + word);
    this.stats();
    if (down) {
      this.hud.call(L("Vägen är fri!", "The road is clear!"), L(LANDS[Math.min(land + 1, LANDS.length - 1)].sv, LANDS[Math.min(land + 1, LANDS.length - 1)].en), "grand");
      this.audio.podiumFanfare();
      this.timer = 1.9;
    }
    else if (!this.hud.talking && kind !== "cage" && this.journey.shots % 3 === 0) this.chat(this.strayed ? "astray" : "good");
    const next = STOPS[Math.min(STOPS.length - 1, this.journey.stop + 1)];
    this.prepare(next.n);
    // (it is the next stop that is remembered: what has been done is done)
    saveJourney({ ...this.journey, stop: next.n });
  }

  private chat(about: keyof typeof CHATTER): void {
    this.hud.say(CHATTER[about][this.said++ % CHATTER[about].length]);
  }

  private stats(): void {
    this.ctx.showStats({
      shotLabel: L(LANDS[this.stop.land].sv, LANDS[this.stop.land].en) + L(" · Slag ", " · Shot ") + this.journey.shots,
      measured: this.shot.measured,
      distanceM: Math.round(this.shot.distance * 10) / 10,
      ballSpeedMs: this.shot.speed,
      launchAngleDeg: this.shot.angle,
      scoreLabel: "Zombies",
      scoreValue: String(this.knocked),
    });
    // (the tally counts zombies in the air; whatever else was done was a hit all the same)
    if (this.lastKnocked === 0) this.ctx.reward?.({ hit: true });
  }

  private hitBoss(): string {
    const b = this.boss;
    if (!b) return "";
    const name = L(BOSS_NAMES[LANDS[b.land].boss].sv, BOSS_NAMES[LANDS[b.land].boss].en);
    b.hearts -= 1;
    b.hurt = 1;
    this.audio.coreHit();
    this.hud.stop(this.stop, b.hearts);
    if (b.hearts > 0) {
      // back it goes to where the next ball is waiting for it
      b.from = b.z;
      b.hop = 0;
      b.z = deedZ(this.stop.n + 1);
      return L("Träff på ", "You hit ") + name + "!";
    }
    const g = b.model.group;
    this.bang(g.position.clone().setY(g.position.y + 1.5), 1.7);
    this.fly(g, new THREE.Vector3((Math.random() - 0.5) * 6, 25, -9), 7, 2.6, true);
    this.fx.burstConfetti(g.position.clone().setY(g.position.y + 4), 70);
    for (let i = 0; i < 7; i++) this.fireworks.rocket(g.position.x + (i - 3) * 8, g.position.z - 22 - (i % 2) * 10, 22 + (i % 3) * 7);
    this.audio.tnt();
    this.boss = null;
    return name + L(" flög!", " went flying!");
  }

  private setOff(): void {
    const next = this.stop.n + 1;
    this.journey.stop = next;
    this.phase = "travel";
    this.travel = 0;
    this.trail.clear();
    const z = stopZ(next);
    this.to.set(roadX(z), roadY(z), z);
    // the first leg of a deed's worth of road is run on foot; the lands have their own ways of getting on
    const l = LANDS[STOPS[next].land];
    const ride = l.ride !== "run" && next % 3 !== 0 && STOPS[next - 1].land === STOPS[next].land ? l.ride : "run";
    this.travelTime = { run: 1.9, hop: 2.0, sled: 1.6, cart: 1.6, balloon: 2.7 }[ride];
    this.hero.mount(ride);
    this.sun = 0;
    this.onFoot = ride === "run";
    this.travelBounces = ride === "hop";
    if (ride === "hop") this.audio.mushroomBoing();
    else if (ride === "balloon") this.audio.ufoBeam();
    else if (ride !== "run") this.audio.roll();
    this.ctx.setHint("");
  }

  private updateTravel(step: number): void {
    const before = this.travel;
    this.travel = Math.min(1, this.travel + step / this.travelTime);
    const t = this.travel;
    const k = t < 0.12 ? (t * t) / 0.24 / 0.88 : t > 0.88 ? 1 - ((1 - t) * (1 - t)) / 0.24 / 0.88 : (t - 0.06) / 0.88;
    const z = THREE.MathUtils.lerp(this.from.z, this.to.z, k);
    const lift = this.hero.lift(k);
    const g = this.hero.group;
    g.position.set(roadX(z), roadY(z) + lift, z);
    g.rotation.y = Math.atan2(roadX(z - 1.5) - roadX(z + 1.5), -3);
    this.hero.update(step, Math.min(1, Math.min(t, 1 - t) * 9));
    // drops of sun along the road, each a note higher than the last
    for (const p of this.life.collect(z - 0.8)) {
      this.fx.burstSparks(p, 0xffe27a, 9);
      this.audio.warpRingChime(++this.sun);
    }
    if (this.onFoot && Math.floor(before * this.travelTime * 4.2) !== Math.floor(t * this.travelTime * 4.2)) this.audio.bounce(0.14);
    if (this.travelBounces && before < 0.5 && t >= 0.5) this.audio.mushroomBoing();
    if (t >= 1) {
      this.buildSome(true);
      this.arrive();
    }
  }

  // ---- the clock rings, everybody wakes, and the next ball begins a new journey

  private ringTheClock(): void {
    this.phase = "finale";
    this.finaleTime = 0;
    this.nextRocket = 0.3;
    this.stats();
    this.hud.finale(true);
    this.hud.call(L("RIIING!", "RIIING!"), L("Hela världen vaknar", "The whole world wakes up"), "grand");
    this.hud.say({ sv: "De vaknar! Titta, de dansar! Nu blir det frukost för alla.", en: "They are waking up! Look, they are dancing! Breakfast for everyone." });
    this.audio.tnt();
    this.audio.cheer();
    this.audio.podiumFanfare();
    this.shake.kick(0.9);
    this.hero.cheer(60);
    this.ctx.setHint("");
    // everybody who was sent home to bed is up again
    const last = this.stop;
    for (let i = 0; i < 14; i++) {
      const z = stopZ(last.n) - 9 - (i % 3) * 4.2;
      this.sleeper(last, i + (i % 8) * 4, roadX(z) + (i - 6.5) * 2.05, z);
    }
    saveJourney({ ...this.journey, stop: 0, lap: this.journey.lap + 1 });
  }

  private updateFinale(step: number): void {
    const before = this.finaleTime;
    this.finaleTime += step;
    const t = this.finaleTime;
    const ring = Math.max(0.15, 1 - t / 14);
    this.world.castle.clock.rotation.z = Math.sin(t * 42) * 0.09 * ring;
    this.world.castle.clock.position.y = 16.4 + Math.abs(Math.sin(t * 21)) * 0.8 * ring;
    if (Math.floor(before * 2.5) !== Math.floor(t * 2.5) && t < 7) this.audio.fairyChime();
    this.nextRocket -= step;
    if (this.nextRocket <= 0) {
      this.nextRocket = t < 16 ? 0.2 + Math.random() * 0.25 : 0.7 + Math.random() * 0.7;
      const c = this.world.castle.group.position;
      this.fireworks.rocket(c.x + (Math.random() - 0.5) * 80, c.z - 6 - Math.random() * 26, 34 + Math.random() * 22, undefined, undefined, 1.1 + Math.random() * 0.5);
    }
    if (Math.floor(before / 6) !== Math.floor(t / 6)) {
      this.audio.cheer();
      this.fx.burstConfetti(this.hero.group.position.clone().add(new THREE.Vector3(0, 5, -7)), 60);
    }
    const at = (when: number) => before < when && t >= when;
    if (at(1.2)) this.trail.clear();
    if (at(3.6)) this.hud.call(this.journey.shots + L(" slag", " swings"), this.journey.zombies + L(" zombier hem i säng", " zombies sent to bed"), "grand");
    if (at(7.2)) this.hud.call(this.journey.friends + L(" vänner räddade", " friends set free"), L("Tack för hjälpen!", "Thank you for your help!"), "grand");
    if (at(10.4)) this.hud.call(L("Vilken resa!", "What a journey!"), LANDS.length + L(" länder, ", " lands, ") + this.journey.shots + L(" slag och massor av skratt", " swings and lots of laughter"), "grand");
    if (before < FINALE_HOLD && t >= FINALE_HOLD) {
      this.hud.invite(true);
      this.ball.visible = this.ring.visible = this.tee.visible = true;
      this.ball.position.set(this.from.x, this.from.y + BALL_UP, this.from.z);
    }
  }

  private nextJourney(): void {
    this.phase = "away";
    this.timer = 0;
    this.hud.invite(false);
    this.hero.swing();
    this.audio.hit(1);
    this.audio.spaceLaunch();
  }

  /** The ball goes up like a rocket and takes us home to the garden's gate. */
  private updateAway(step: number): void {
    this.timer += step;
    const p = this.ball.position;
    p.y += step * (10 + this.timer * 34);
    p.z -= step * 16;
    this.fireworks.trail(p.x, p.y, p.z, 0xffd84a, 1.1);
    this.hud.veil(clamp((this.timer - 0.7) / 0.6, 0, 1));
    if (this.timer < 1.4) return;
    this.begin({ ...this.journey, stop: 0, lap: this.journey.lap + 1 });
    saveJourney(this.journey);
  }

  // ---- every frame

  update(dt: number): void {
    const step = Math.min(dt, 0.05);
    this.clock += step;
    // it opens like a curtain, once the woods stand there (and at the latest after a few seconds)
    if (this.curtain > 0) {
      this.waited += step;
      if (this.world.ready || this.waited > 7) this.curtain = Math.max(0, this.curtain - step * 1.6);
      this.hud.veil(this.curtain);
    }
    if (this.phase === "travel" || (this.phase === "blast" && this.timer < 0.7)) this.buildSome();
    // (nobody has hit anything for a while: a friendly word, now and then)
    this.idle = this.phase === "ready" ? this.idle + step : 0;
    if (this.idle > 22 && !this.hud.talking) {
      this.idle = -20;
      this.chat("waiting");
    }
    switch (this.phase) {
      case "flight": {
        const f = this.flight;
        f.age += step;
        const k = Math.min(1, f.age / f.time);
        this.ball.position.lerpVectors(f.from, f.to, k);
        this.ball.position.y += 4 * f.up * k * (1 - k);
        this.ball.rotation.x -= step * 15;
        this.trail.push(this.ball.position.x, this.ball.position.y, this.ball.position.z);
        if (k >= 1) this.landed();
        break;
      }
      case "sparks": {
        const s = this.sparks;
        s.age += step;
        const k = Math.min(1, s.age / s.time);
        const p = s.from.clone().lerp(s.to, k);
        p.y = groundY(p.x, p.z) + 0.4;
        s.next -= step;
        if (s.next <= 0 && k < 1) {
          s.next = 0.055;
          this.blast.explode(p, 0.3);
          this.fx.burstSparks(p, 0xffc23a, 6);
        }
        if (k >= 1) {
          this.bang(s.to.clone(), 1.3);
          this.launchNear(s.to, BANG);
          this.done(this.deeds.get(this.stop.n)!, s.to);
        }
        break;
      }
      case "blast":
        this.timer -= step;
        if (this.timer <= 0) this.setOff();
        break;
      case "travel":
        this.updateTravel(step);
        break;
      case "finale":
        this.updateFinale(step);
        break;
      case "away":
        this.updateAway(step);
        break;
    }
    if (this.phase !== "travel") this.hero.update(step, 0);
    if (this.ring.visible) this.ring.scale.setScalar(1 + Math.sin(this.clock * 4.5) * 0.08);
    this.aim.scale.setScalar(1 + Math.sin(this.clock * 3) * 0.06);

    this.updateCrowd(step);
    this.updateFlyers(step);
    this.updateDeeds(step);
    this.updateBoss(step);
    this.updatePals(step);
    this.life.update(step);
    this.updateCamera(step);
    this.world.update(step, this.hero.group.position);
    this.blast.update(step);
    this.fx.update(step);
    this.fireworks.update(step);
    this.hud.update(step);
  }

  /** They walk in their sleep: a step here and a step there, arms out, heads nodding. Woken, they dance. */
  private updateCrowd(step: number): void {
    const party = this.phase === "finale" || this.phase === "away";
    // (a ball in the air: every head turns after it)
    const eye = this.phase === "flight" ? this.ball.position : this.hero.group.position;
    if (!party) {
      this.life.breathe(() => {
        const near = this.sleepers.filter((s) => s.stop <= this.stop.n + 1 && s.stop >= this.stop.n);
        const s = near[Math.floor(this.clock * 7.3) % Math.max(1, near.length)];
        return s ? s.group.position.clone().add(new THREE.Vector3(((this.clock * 5.1) % 1.6) - 0.8, 0.6 + ((this.clock * 7.7) % 2.2), 0.6)) : null;
      }, step);
    }
    for (const s of this.sleepers) {
      const w = this.clock * (party ? 7 : 3.4) + s.phase;
      const stands = s.gait === "pins" || s.gait === "tower" || s.y > groundY(s.x, s.z) + 1;
      const high = s.y > groundY(s.x, s.z) + 1;
      let x = stands ? s.x : s.x + Math.sin(this.clock * 0.5 + s.phase) * 1.1;
      let z = stands ? s.z : s.z + Math.cos(this.clock * 0.37 + s.phase * 1.7) * 0.9;
      let way: number | null = null;
      if (s.gait === "line" || s.gait === "ring") {
        // (the phase counts them: 1.7 to each)
        const nr = (s.phase - s.stop) / 1.7;
        const a = this.clock * (s.gait === "ring" ? 0.55 : 0.42) - nr * (s.gait === "ring" ? Math.PI / 4 : 0.36);
        const [rx, rz] = s.gait === "ring" ? [3.4, 3.0] : [6.4, 2.2];
        x = s.x + Math.cos(a) * rx;
        z = s.z + Math.sin(s.gait === "ring" ? a : a * 2) * rz;
        way = Math.atan2(-Math.sin(a) * rx, Math.cos(s.gait === "ring" ? a : a * 2) * rz * (s.gait === "ring" ? 1 : 2));
      }
      const near = s.stop - this.stop.n > 1 ? 0 : 1;
      s.group.position.set(x, (high ? s.y : groundY(x, z)) + Math.abs(Math.sin(w)) * (party ? 0.7 : s.gait === "tower" ? 0 : 0.03) * near, z);
      const face = way ?? Math.atan2(eye.x - x, eye.z - z);
      s.turn += Math.atan2(Math.sin(face - s.turn), Math.cos(face - s.turn)) * Math.min(1, step * (way === null ? 2 : 6));
      s.group.rotation.set(0, party ? s.turn + Math.sin(w * 0.5) * 0.7 : s.turn + Math.sin(this.clock * 0.6 + s.phase) * 0.35, s.gait === "tower" && !party ? Math.sin(this.clock * 1.6) * 0.05 : Math.sin(w) * (party ? 0.18 : 0.05));
      shamble(s.limbs, w, s.gait === "line" || s.gait === "ring" ? 1 : stands ? 0 : 0.35, party);
      s.limbs.head.rotation.x = party ? -0.15 : this.phase === "flight" ? -0.45 : 0.1 + Math.sin(w * 0.35) * 0.12;
    }
  }

  private updateFlyers(step: number): void {
    for (let i = this.flyers.length - 1; i >= 0; i--) {
      const f = this.flyers[i];
      f.age += step;
      f.vel.y -= 21 * step;
      const p = f.obj.position.addScaledVector(f.vel, step);
      f.obj.rotation.x += f.ang.x * step;
      f.obj.rotation.y += f.ang.y * step;
      f.obj.rotation.z += f.ang.z * step;
      if (f.obj.userData.kidsFlyer) {
        f.obj.rotation.set(0, f.obj.rotation.y, -0.35);
      }
      const floor = groundY(p.x, p.z) + 0.25;
      if (p.y < floor && f.vel.y < 0) {
        p.y = floor;
        f.vel.y *= -0.42;
        f.vel.x *= 0.7;
        f.vel.z *= 0.7;
      }
      if (f.age > f.life - 0.3) f.obj.scale.multiplyScalar(Math.exp(-9 * step));
      if (f.age < f.life) continue;
      this.fx.burstSparks(p, 0xfff0a0, 5);
      this.scene.remove(f.obj);
      if (f.own) scrap(f.obj);
      this.flyers.splice(i, 1);
    }
  }

  private updateDeeds(step: number): void {
    for (const d of this.deeds.values()) {
      if (d.friend) {
        d.friend.group.position.y = 0.35 + Math.abs(Math.sin(this.clock * 4)) * 0.18;
        d.friend.head.rotation.z = Math.sin(this.clock * 7) * 0.2;
      }
      if (!d.hinge || d.fallen === 0 || d.fallen >= 1) continue;
      // the bridge comes down, and bounces once
      const before = d.fallen;
      d.fallen = Math.min(1, d.fallen + step * 1.05);
      const k = d.fallen;
      const a = k < 0.7 ? (k / 0.7) ** 2.4 : 1 - Math.sin(((k - 0.7) / 0.3) * Math.PI) * 0.06;
      d.hinge.rotation.x = BRIDGE_UP * (1 - a);
      d.hinge.rotation.y = BRIDGE_TURN * (1 - a);
      if (before < 0.7 && k >= 0.7) {
        this.shake.kick(0.6);
        this.audio.collapse();
        for (let i = -1; i <= 1; i++) this.fx.burstTurfDivots(new THREE.Vector3(d.at.x + i * 2, d.at.y + 0.2, d.at.z + 5), 12);
      }
    }
  }

  private updateBoss(step: number): void {
    const b = this.boss;
    if (!b) return;
    b.hurt = Math.max(0, b.hurt - step * 1.5);
    b.model.animate(this.clock, b.hurt);
    // it stamps its foot, to look dangerous
    b.stamp -= step;
    if (b.stamp <= 0 && b.hop >= 1 && this.phase === "ready") {
      b.stamp = 3.6;
      b.from = b.z;
      b.hop = 0.35;
      this.audio.trexRoar();
    }
    const before = b.hop;
    b.hop = Math.min(1, b.hop + step / 0.95);
    const k = b.hop;
    const z = THREE.MathUtils.lerp(b.from, b.z, k);
    b.x = roadX(b.z);
    const g = b.model.group;
    g.position.set(roadX(z), groundY(roadX(z), z) + Math.sin(k * Math.PI) * (b.from === b.z ? 2.2 : 6), z);
    const eye = this.hero.group.position;
    g.rotation.y = Math.atan2(eye.x - g.position.x, eye.z - z);
    if (before < 1 && k >= 1) {
      this.shake.kick(0.5);
      this.fx.burstTurfDivots(g.position, 26);
      this.fx.spawnShockwave(g.position.clone().setY(g.position.y + 0.15), 0xffe0a0, 7);
      this.audio.barrelChainBoom(1);
    }
  }

  private updatePals(step: number): void {
    const h = this.hero.group.position;
    const moving = this.phase === "travel";
    const glad = this.phase === "blast" || this.phase === "finale";
    for (const p of this.pals) {
      // on both sides of the traveller, never between him and the camera
      const side = (p.place % 2 ? 1 : -1) * (2.2 + (p.place >> 1) * 0.55);
      const back = moving ? -0.9 - (p.place >> 1) * 1.7 : 0.4 - (p.place >> 1) * 1.5;
      const wx = this.phase === "travel" ? roadX(h.z + back) + side : this.from.x + this.right.x * side - this.heading.x * back;
      const wz = this.phase === "travel" ? h.z + back : this.from.z + this.right.z * side - this.heading.z * back;
      const k = 1 - Math.exp(-(moving ? 7 : 4.5) * step);
      const dx = wx - p.x;
      const dz = wz - p.z;
      p.x += dx * k;
      p.z += dz * k;
      const pace = Math.min(1, Math.hypot(dx, dz) * 1.2);
      const y = Math.max(groundY(p.x, p.z), Math.abs(p.x - roadX(p.z)) < 4 ? roadY(p.z) : -99);
      p.group.position.set(p.x, y + Math.abs(Math.sin(this.clock * (glad ? 11 : 9) + p.phase)) * (glad ? 0.55 : 0.42 * pace + 0.03), p.z);
      const face = moving || pace > 0.4 ? Math.atan2(dx, dz) : Math.atan2(this.heading.x, this.heading.z) + (p.place % 2 ? 0.5 : -0.5);
      p.group.rotation.y += Math.atan2(Math.sin(face - p.group.rotation.y), Math.cos(face - p.group.rotation.y)) * Math.min(1, step * 8);
      p.head.rotation.z = Math.sin(this.clock * (glad ? 14 : 3) + p.phase) * (glad ? 0.25 : 0.1);
    }
  }

  private updateCamera(step: number, now = false): void {
    const h = this.hero.group.position;
    const at = this.wantAt;
    const look = this.wantLook;
    let quick = 4.5;
    if (this.phase === "travel") {
      const f = new THREE.Vector3(roadX(h.z - 6) - roadX(h.z), 0, -6).normalize();
      const far = this.travelTime > 2.5 ? 9.5 : 6.4;
      at.copy(h).addScaledVector(f, -far).add(new THREE.Vector3(Math.sin(this.travel * Math.PI) * 1.6, 2.9, 0));
      look.copy(h).addScaledVector(f, 9).add(new THREE.Vector3(0, 0.7, 0));
      quick = 5.5;
    } else {
      at.copy(this.from).addScaledVector(this.heading, -6.9).addScaledVector(this.right, 0.9);
      at.y += 3.5;
      look.copy(this.from).addScaledVector(this.heading, 15);
      look.y = this.from.y + clamp((roadY(this.from.z - AHEAD) - this.from.y) * 0.55, -2, 1.6) + 0.55;
      if (this.stop.kind === "bell") {
        look.y += 3.6;
        at.addScaledVector(this.heading, this.phase === "finale" ? -4.5 : -2.5);
      }
      if (isKidsMode()) {
        // kids: camera straight behind the ball, so ball, chevrons and zombie share the centre line
        at.copy(this.from).addScaledVector(this.heading, -6.9);
        at.y = this.from.y + 3.5;
        look.copy(this.from).addScaledVector(this.heading, 15);
        look.y = this.from.y + 0.55;
      }
      if (!isKidsMode() && (this.phase === "flight" || this.phase === "sparks" || this.phase === "blast")) {
        // in after the ball, close enough to see them fly
        const p = this.phase === "flight" ? this.ball.position : this.phase === "sparks" ? this.sparks.to : this.flight.to;
        const k = this.phase === "flight" ? THREE.MathUtils.smoothstep(this.flight.age / this.flight.time, 0.15, 1) : 1;
        const close = new THREE.Vector3().copy(p).addScaledVector(this.heading, -13.5);
        close.y = Math.max(groundY(close.x, close.z) + 4.4, p.y * 0.35 + this.from.y * 0.65 + 4.4);
        if (this.stop.kind !== "bell") at.lerp(close, k * 0.86);
        look.lerp(new THREE.Vector3(p.x, p.y + 1.6, p.z), 0.35 + k * 0.65);
        quick = 6;
      }
    }
    at.y = Math.max(at.y, groundY(at.x, at.z) + 1.5);
    const k = now ? 1 : 1 - Math.exp(-quick * step);
    this.camAt.lerp(at, k);
    this.camLook.lerp(look, k);
    this.camera.position.copy(this.camAt).add(this.shake.update(step));
    this.camera.lookAt(this.camLook);
    if (isKidsMode() && this.phase !== "travel") {
      // hold exactly the composed frame on arrival, during the shot and through the celebration
      const c = this.kidsStageCamera();
      this.camAt.copy(c.position);
      this.camera.position.copy(c.position);
      this.camera.quaternion.copy(c.quaternion);
    }
  }

  private kidsProps: THREE.Group | null = null;
  private kidsLaneArt: THREE.Group | null = null;
  private kidsDisc: THREE.Group | null = null;
  private readonly kidsThinned = new Map<THREE.InstancedMesh, { i: number; m: THREE.Matrix4 }[]>();
  private kidsSavedExposure = -1;
  private kidsRim: THREE.DirectionalLight | null = null;
  private kidsReadyCamera = new THREE.PerspectiveCamera();
  private kidsStageCamera(): THREE.PerspectiveCamera {
    KidsEnchantedGarden.pose(this.kidsGardenStop(), this.kidsReadyCamera, this.camera.aspect);
    return this.kidsReadyCamera;
  }
  /** Only these objects are drawn in the children's Garden. Lights are kept separately. */
  private kidsAllowed(): Set<THREE.Object3D> {
    const out = new Set<THREE.Object3D>();
    const add = (o: THREE.Object3D | null | undefined): void => {
      if (!o) return;
      let root = o;
      while (root.parent && root.parent !== this.scene) root = root.parent;
      if (root.parent === this.scene) out.add(root);
    };
    add(this.kidsBall?.group);
    add(this.kidsLaneArt);
    add(this.kidsShadow);
    add(this.kidsLead?.group);
    add(this.kidsCelebrating?.obj);
    if (this.kidsCelebrating) add(this.kidsShortTrail);
    return out;
  }

  private kidsGardenStop(): GardenStop {
    return { n: this.stop.n, from: this.from, heading: this.heading };
  }
  private kidsShadow: THREE.Mesh | null = null;
  private kidsEnchanted: KidsEnchantedGarden | null = null;
  private kidsLead: Sleeper | null = null;
  private drawnTarget: { stop: number; x: number; y: number } | null = null;
  private readonly kidsLightSaved = new Map<THREE.Light, { color: THREE.Color; ground: THREE.Color | null; intensity: number }>();
  private kidsPostSaved: { post: { bloomStrength: number }; bloom: number } | null = null;

  private suppressKidsShadow(o: THREE.Object3D): void {
    if (o.userData.kidsAdultCastShadow === undefined) o.userData.kidsAdultCastShadow = o.castShadow;
    o.castShadow = false;
  }
  private restoreAdultShadow(o: THREE.Object3D): void {
    if (o.userData.kidsAdultCastShadow !== undefined) {
      o.castShadow = o.userData.kidsAdultCastShadow as boolean;
      delete o.userData.kidsAdultCastShadow;
    }
  }

  /** Kids: swap the sculpted zombie for the friendly mint and purple one; adult mode gets the sculpted one back. */
  private dressKidsZombie(g: THREE.Object3D, kids: boolean): void {
    let art = g.userData.kidsFriendly as KidsFriendlyZombie | undefined;
    if (kids && !art) {
      art = buildKidsFriendlyZombie();
      g.add(art.group);
      g.userData.kidsFriendly = art;
    }
    if (!art && !kids) return;
    for (const c of g.children) {
      if (art && c === art.group) continue;
      if (kids) {
        if (c.visible) { c.userData.kidsWasVisible = true; c.visible = false; }
      } else if (c.userData.kidsWasVisible) {
        c.visible = true;
        delete c.userData.kidsWasVisible;
      }
    }
    if (art) art.group.visible = kids;
  }

  /** Kids: one big zombie of the current stop in the middle of the lane, the others of that stop and later stops hidden. */
  private applyKidsStage(): void {
    const kids = isKidsMode();
    const here = this.sleepers.filter((s) => s.stop === this.stop.n);
    let lead: Sleeper | null = null;
    const d = this.deeds.get(this.stop.n);
    if (kids && here.length && d) {
      lead = here.reduce((a, b) => (Math.hypot(a.x - d.at.x, a.z - d.at.z) <= Math.hypot(b.x - d.at.x, b.z - d.at.z) ? a : b));
    }
    this.kidsLead = lead;
    // kids: every zombie wears the friendly kids look (also the one that flies off in the celebration)
    for (const s of this.sleepers) this.dressKidsZombie(s.group, kids);
    for (const f of this.flyers) if (f.obj.userData.kidsFriendly) {
      this.dressKidsZombie(f.obj, kids);
      if (!kids) f.obj.traverse((o) => this.restoreAdultShadow(o));
    }
    for (const s of this.sleepers) {
      if (!kids) {
        if (s.group.userData.kidsHidden) { s.group.visible = true; s.group.userData.kidsHidden = false; }
        s.group.traverse((o) => {
          if (o.userData.kidsBlob) o.visible = true;
          this.restoreAdultShadow(o);
        });
        const savedScale = s.group.userData.kidsAdultScale as THREE.Vector3 | undefined;
        if (savedScale) {
          s.group.scale.copy(savedScale);
          const savedRotation = s.group.userData.kidsAdultRotation as THREE.Euler | undefined;
          if (savedRotation) s.group.rotation.copy(savedRotation);
          if (typeof s.group.userData.kidsAdultTurn === "number") s.turn = s.group.userData.kidsAdultTurn;
          const savedPosition = s.group.userData.kidsAdultPosition as THREE.Vector3 | undefined;
          if (savedPosition) s.group.position.copy(savedPosition);
          delete s.group.userData.kidsAdultScale;
          delete s.group.userData.kidsAdultRotation;
          delete s.group.userData.kidsAdultTurn;
          delete s.group.userData.kidsAdultPosition;
        }
        continue;
      }
      if (s === lead && d) {
        s.group.visible = true;
        s.group.userData.kidsHidden = false;
        // R16: feet on the garden lawn, whole figure centred at x 50 %, y 47 %, 37 % of the frame tall
        const art = s.group.userData.kidsFriendly as KidsFriendlyZombie | undefined;
        if (!s.group.userData.kidsAdultScale) {
          s.group.userData.kidsAdultScale = s.group.scale.clone();
          s.group.userData.kidsAdultRotation = s.group.rotation.clone();
          s.group.userData.kidsAdultTurn = s.turn;
          s.group.userData.kidsAdultPosition = s.group.position.clone();
        }
        if (s.group.userData.kidsHeight === undefined) {
          s.group.scale.setScalar(1);
          s.group.updateMatrixWorld(true);
          const box = new THREE.Box3().setFromObject(s.group);
          s.group.userData.kidsHeight = Math.max(1, box.max.y - s.group.position.y);
        }
        const height = s.group.userData.kidsHeight as number;
        const cam = this.kidsStageCamera();
        let lo = 7.5, hi = 70;
        const f = this.heading.clone().setY(0).normalize();
        const base = cam.position.clone(); base.y = this.from.y;
        const screen = (p: THREE.Vector3) => { const q = p.clone().project(cam); return { x: (q.x + 1) / 2, y: (1 - q.y) / 2 }; };
        for (let k = 0; k < 24; k++) {
          const mid = (lo + hi) / 2;
          const p = base.clone().addScaledVector(f, mid);
          if (screen(p).y > 0.655) lo = mid; else hi = mid;
        }
        s.group.position.copy(base).addScaledVector(f, (lo + hi) / 2);
        const localBottom = art ? -0.015 : 0;
        const localTop = art ? 3.582 : height;
        let sc = 1.4;
        for (let k = 0; k < 5; k++) {
          const feet = screen(s.group.position.clone().add(new THREE.Vector3(0, localBottom * sc, 0)));
          const head = screen(s.group.position.clone().add(new THREE.Vector3(0, localTop * sc, 0)));
          sc *= 0.44 / Math.max(0.01, feet.y - head.y);
        }
        s.group.scale.setScalar(sc);
        const bull = art?.group.getObjectByName("kids-chest-bullseye");
        if (bull) {
          bull.position.set(0, 1.62, 0.66);
          s.group.updateMatrixWorld(true);
          // measure the projected diameter, including the small difference in depth
          let r = 0.74;
          bull.scale.setScalar(1);
          for (let k = 0; k < 3; k++) {
            bull.updateMatrixWorld(true);
            const top = screen(bull.localToWorld(new THREE.Vector3(0, r, 0)));
            const bottom = screen(bull.localToWorld(new THREE.Vector3(0, -r, 0)));
            r *= 0.23 / Math.max(.001, bottom.y - top.y);
          }
          bull.scale.setScalar(r);
        }
        // the model faces +z: turn it to the player, no sway away
        const eye = this.camera.position;
        s.group.rotation.set(0, Math.atan2(eye.x - s.group.position.x, eye.z - s.group.position.z), 0);
        s.turn = s.group.rotation.y;
        s.group.traverse((o) => {
          this.suppressKidsShadow(o);
          // the zombie's own soft blob is a pale disc; kids get a darker contact shadow instead
          const mesh = o as THREE.Mesh;
          if (mesh.isMesh && mesh.geometry.type === "PlaneGeometry") { mesh.visible = false; mesh.userData.kidsBlob = true; }
        });
      } else if (s.stop >= this.stop.n) {
        s.group.visible = false;
        s.group.userData.kidsHidden = true;
      }
    }
    // kids: the golden birdcage never stands in front of the big zombie; it goes behind it (or is hidden at the first stop)
    for (const dd of this.deeds.values()) {
      if (dd.stop.kind !== "cage") continue;
      if (!kids) {
        if (dd.group.userData.kidsMoved) { dd.group.position.z = dd.group.userData.kidsZ; dd.group.visible = true; dd.group.userData.kidsMoved = false; }
        continue;
      }
      if (dd.group.userData.kidsZ === undefined) dd.group.userData.kidsZ = dd.group.position.z;
      dd.group.userData.kidsMoved = true;
      if (this.stop.n === 0) dd.group.visible = false;
      else dd.group.position.z = (dd.group.userData.kidsZ as number) - 7;
    }
  }

  /** Kids: three gold chevrons on the lane pointing at the zombie. */
  /** Kids: a calm turquoise disc with a gold rim and navy outline behind the big zombie. */
  private placeKidsDisc(kids: boolean): void {
    if (!this.kidsDisc) {
      if (!kids) return;
      const g = new THREE.Group();
      g.name = "kids-garden-disc";
      const mk = (r: number, color: number, z: number) => {
        const mesh = new THREE.Mesh(new THREE.CircleGeometry(r, 64), new THREE.MeshBasicMaterial({ color, toneMapped: false, fog: false }));
        mesh.position.z = z;
        return mesh;
      };
      g.add(mk(1.0, 0x163451, -0.03), mk(0.956, 0xffbe32, -0.02), mk(0.86, 0x16bdb7, -0.01));
      this.scene.add(g);
      this.kidsDisc = g;
    }
    const lead = this.kidsLead;
    const on = kids && !!lead && lead.group.visible && (this.phase === "ready");
    this.kidsDisc.visible = on;
    if (!on || !lead) return;
    const g = lead.group;
    const h = ((g.userData.kidsHeight as number | undefined) ?? 2.8) * g.scale.y;
    const centre = g.position.clone().setY(g.position.y + h * 0.50);
    const away = centre.clone().sub(this.camera.position).normalize();
    this.kidsDisc.position.copy(centre).addScaledVector(away, h * 0.45);
    this.kidsDisc.quaternion.copy(this.camera.quaternion);
    const dist = this.kidsDisc.position.distanceTo(this.camera.position);
    const halfH = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * dist;
    this.kidsDisc.scale.setScalar(halfH * 0.36);
  }

  /** Kids: fewer grass tufts and flowers in the middle of the lane, so the way to the zombie is calm. */
  private thinKidsLane(kids: boolean): void {
    if (!kids) {
      for (const [mesh, list] of this.kidsThinned) {
        for (const s of list) mesh.setMatrixAt(s.i, s.m);
        mesh.instanceMatrix.needsUpdate = true;
        delete mesh.userData.kidsThinChecked;
      }
      this.kidsThinned.clear();
      return;
    }
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    this.scene.traverse((o) => {
      const mesh = o as THREE.InstancedMesh;
      if (!mesh.isInstancedMesh || mesh.userData.kidsThinChecked) return;
      const parent = mesh.parent;
      if (!parent || parent.children.length < 6) return;
      mesh.userData.kidsThinChecked = true;
      let changed = false;
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, m);
        p.setFromMatrixPosition(m).applyMatrix4(mesh.matrixWorld);
        const off = Math.abs(p.x - roadX(p.z));
        if (off > 3.2) continue;
        const k = off < 1.8 ? 0.0001 : ((i * 7) % 5 === 0 ? 1 : 0.0001);
        if (k === 1) continue;
        const list = this.kidsThinned.get(mesh) ?? [];
        list.push({ i, m: m.clone() });
        this.kidsThinned.set(mesh, list);
        m.scale(new THREE.Vector3(k, k, k));
        mesh.setMatrixAt(i, m);
        changed = true;
      }
      if (changed) mesh.instanceMatrix.needsUpdate = true;
    });
  }

  private kidsBall: KidsBall | null = null;
  private kidsCelebrateUntil = 0;
  private kidsCelebrating: Flyer | null = null;
  private readonly kidsCelebrationHidden = new Set<THREE.Object3D>();
  private kidsShortTrail: THREE.Group | null = null;

  /** Kids: during the reward, one happy zombie flies at the upper right; every other zombie is hidden. */
  private placeKidsCelebration(kids: boolean): void {
    const now = performance.now();
    const cam = this.camera;
    const point = (sx: number, sy: number, depth: number): THREE.Vector3 => {
      const t = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
      return cam.localToWorld(new THREE.Vector3((sx * 2 - 1) * t * cam.aspect * depth, (1 - sy * 2) * t * depth, -depth));
    };
    if (kids) {
      const fresh = this.flyers.filter((f) => f.obj.userData.kidsFlyer && !f.obj.userData.kidsCelebrated);
      if (fresh.length) {
        for (const f of fresh) f.obj.userData.kidsCelebrated = true;
        const pick = fresh.find((f) => f.obj.userData.kidsWasLead) ?? fresh[0];
        this.kidsCelebrating = pick;
        pick.life = Math.max(pick.life, 2.4);
        this.kidsCelebrateUntil = now + 1900;
        const limbs = pick.obj.userData.kidsLimbs as ZombieLimbs | undefined;
        if (limbs && !limbs.head.getObjectByName("kids-happy-smile")) {
          // a cheerful smile for the flight home
          const smile = new THREE.Mesh(
            new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
              new THREE.Vector3(-0.13, -0.11, 0.30), new THREE.Vector3(-0.07, -0.17, 0.325),
              new THREE.Vector3(0, -0.19, 0.33), new THREE.Vector3(0.07, -0.17, 0.325), new THREE.Vector3(0.13, -0.11, 0.30),
            ]), 12, 0.022, 6, false),
            new THREE.MeshBasicMaterial({ color: 0x173052, toneMapped: false }),
          );
          // cover the open mouth first
          const cheek = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshBasicMaterial({ color: 0x8fcf72, toneMapped: false }));
          cheek.scale.set(0.16, 0.12, 0.035); cheek.position.set(0, -0.15, 0.285);
          const face = new THREE.Group(); face.name = "kids-happy-smile"; face.add(cheek, smile);
          limbs.head.add(face);
        }
      }
    }
    const f = this.kidsCelebrating;
    const on = kids && !!f && now < this.kidsCelebrateUntil && this.flyers.includes(f);
    if (!on || !f) {
      for (const o of this.kidsCelebrationHidden) {
        // standing zombies of later stops are set again by applyKidsStage
        if (this.flyers.some((x) => x.obj === o) || !this.sleepers.some((s) => s.group === o)) o.visible = false;
        else o.visible = true;
      }
      this.kidsCelebrationHidden.clear();
      this.kidsCelebrating = null;
      if (this.kidsShortTrail) this.kidsShortTrail.visible = false;
      if (kids) for (const x of this.flyers) if (x.obj.userData.kidsFlyer) x.obj.visible = false;
      return;
    }
    const hide = (o: THREE.Object3D) => {
      if (o === f.obj || !o.visible) return;
      o.visible = false;
      this.kidsCelebrationHidden.add(o);
    };
    for (const x of this.flyers) hide(x.obj);
    for (const s of this.sleepers) hide(s.group);

    cam.updateMatrixWorld();
    const o = f.obj;
    const height = o.userData.kidsFriendly ? 3.582 : ((o.userData.kidsHeight as number | undefined) ?? 2.8);
    const depth = 10;
    const worldH = 2 * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * depth * 0.30;
    const sc = worldH / height;
    const bob = Math.sin(f.age * 7) * 0.006;
    o.visible = true;
    o.traverse((c) => { this.suppressKidsShadow(c); });
    o.scale.setScalar(sc);
    o.rotation.set(0, 0, 0);
    o.quaternion.copy(cam.quaternion);
    o.rotateZ(0.06);
    const centre = point(0.76, 0.45 + bob, depth);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(o.quaternion);
    const feet = centre.addScaledVector(up, -worldH * 0.5);
    o.position.copy(o.parent ? o.parent.worldToLocal(feet.clone()) : feet);
    const friendly = o.userData.kidsFriendly as KidsFriendlyZombie | undefined;
    const jumpBull = friendly?.group.getObjectByName("kids-chest-bullseye");
    if (jumpBull) { jumpBull.position.set(0, 1.62, .66); jumpBull.scale.setScalar(.90); }
    const limbs = friendly ? { head: friendly.head, arms: friendly.arms, legs: friendly.legs } : o.userData.kidsLimbs as ZombieLimbs | undefined;
    if (limbs) {
      limbs.arms.forEach((arm, i) => {
        const side = i === 0 ? -1 : 1;
        if (friendly) arm.rotation.set(0, 0, side * 2.45);
        else arm.quaternion.setFromUnitVectors(new THREE.Vector3(0, -0.12, 0.99).normalize(), new THREE.Vector3(side * 0.62, 0.78, 0.08).normalize());
      });
      limbs.head.rotation.set(0, 0, 0.08);
      limbs.legs.forEach((leg, i) => leg.rotation.set(0, 0, i === 0 ? -0.22 : 0.22));
    }
    if (!this.kidsShortTrail) {
      const g = new THREE.Group();
      g.name = "kids-garden-short-trail";
      for (const [k, color] of [[0, 0x21d9d1], [1, 0xffffff]] as const) {
        const off = k * 0.035;
        const curve = new THREE.QuadraticBezierCurve3(
          new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.5, 0.05, 0), new THREE.Vector3(1, 1, 0));
        void curve; void off;
        const mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.92, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
        mesh.frustumCulled = false;
        mesh.renderOrder = 5;
        g.add(mesh);
      }
      this.scene.add(g);
      this.kidsShortTrail = g;
    }
    const trail = this.kidsShortTrail;
    trail.visible = false;
    trail.children.forEach((child, k) => {
      const mesh = child as THREE.Mesh;
      const curve = new THREE.QuadraticBezierCurve3(
        point(0.72 + k * 0.025, 0.57 - k * 0.005, depth + 2),
        point(0.79 + k * 0.022, 0.48, depth + 2),
        point(0.715 + k * 0.035, 0.35 + k * 0.02, depth + 2));
      const pos: number[] = [];
      const n = 16;
      const width = 2 * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * depth * (k === 0 ? 0.02 : 0.012);
      for (let j = 0; j <= n; j++) {
        const u = j / n;
        const c = curve.getPoint(u);
        const t = curve.getTangent(u);
        const side = new THREE.Vector3().crossVectors(t, cam.getWorldDirection(new THREE.Vector3())).normalize();
        side.multiplyScalar(width * 0.5 * Math.sin(Math.PI * Math.min(1, 0.08 + u * 0.92)));
        pos.push(...c.clone().add(side).toArray(), ...c.clone().sub(side).toArray());
      }
      const idx: number[] = [];
      for (let j = 0; j < n; j++) { const a = j * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      mesh.geometry.dispose();
      mesh.geometry = new THREE.BufferGeometry();
      mesh.geometry.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      mesh.geometry.setIndex(idx);
    });
  }

  private placeKidsLaneArt(): void {
    if (!this.kidsLaneArt) {
      const g = new THREE.Group();
      g.name = "kids-garden-lane-art";
      const ivory = new THREE.MeshBasicMaterial({ color: 0xfffce0, toneMapped: false, fog: false, transparent: true, opacity: 1, depthWrite: false, depthTest: false, side: THREE.DoubleSide });
      const edge = new THREE.MeshBasicMaterial({ color: 0x10213d, toneMapped: false, fog: false, transparent: true, opacity: 1, depthWrite: false, depthTest: false, side: THREE.DoubleSide });
      const make = (pts: number[][]) => {
        const shape = new THREE.Shape();
        pts.forEach(([x, y], i) => { if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y); });
        shape.closePath();
        return new THREE.ShapeGeometry(shape);
      };
      const inner = make([[-1.02, -0.16], [0, 0.40], [1.02, -0.16], [1.02, -0.64], [0, -0.08], [-1.02, -0.64]]);
      const outer = make([[-1.22, -0.06], [0, 0.62], [1.22, -0.06], [1.22, -0.86], [0, -0.30], [-1.22, -0.86]]);
      for (let i = 0; i < 3; i++) {
        const o = new THREE.Group();
        o.userData.chev = i;
        const rim = new THREE.Mesh(outer, edge);
        rim.renderOrder = 20;
        const m = new THREE.Mesh(inner, ivory.clone());
        m.position.z = 0.01;
        m.renderOrder = 21;
        o.add(rim, m);
        o.traverse((c) => { c.raycast = () => {}; });
        g.add(o);
      }
      this.scene.add(g);
      this.kidsLaneArt = g;
      window.addEventListener("pointerdown", this.onKidsLanePointer, true);
    }
    const g = this.kidsLaneArt;
    g.visible = this.phase === "ready" || this.phase === "flight";
    const cam = this.camera;
    cam.updateMatrixWorld();
    const now = performance.now();
    if (this.phase !== "ready") this.kidsLaneAimedAt = -1;
    const aiming = this.kidsLaneAimedAt >= 0 && this.phase === "ready";
    for (const o of g.children) {
      const i = o.userData.chev as number;
      // three gold arrows along the centre line, between the ball and the zombie
      const phase = (((now - this.kidsLaneAimedAt) / 650 - i / 3) % 1 + 1) % 1;
      const wave = aiming ? Math.pow(.5 + .5 * Math.cos(phase * Math.PI * 2), 2) : 0;
      const sy = [0.80, 0.765, 0.73][i];
      const sx = 0.5;
      const depth = 8 + i * 0.7;
      const viewH = 2 * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * depth;
      o.position.copy(cam.localToWorld(new THREE.Vector3((sx * 2 - 1) * viewH * cam.aspect / 2, (1 - sy * 2) * viewH / 2, -depth)));
      o.quaternion.copy(cam.quaternion);
      const arrowSize = viewH * (aiming ? .044 : .036) / 1.48;
      o.scale.set(arrowSize, arrowSize, 1);
      // a light runs from the ball towards the target when aiming
      const fill = (o.children[1] as THREE.Mesh).material as THREE.MeshBasicMaterial;
      fill.color.set(0xfffbe0);
      if (aiming) fill.color.set(0xffaa08).lerp(new THREE.Color(0xfff79b), wave);
      fill.opacity = 1;
      o.visible = true;
    }
    const bull = this.kidsLead?.group.getObjectByName("kids-chest-bullseye");
    if (bull) {
      let rim = bull.getObjectByName("kids-garden-outer-pulse") as THREE.Mesh | undefined;
      if (!rim) {
        rim = new THREE.Mesh(new THREE.RingGeometry(.97, 1.08, 64), new THREE.MeshBasicMaterial({
          color: 0xffdf83, transparent: true, opacity: .9, depthWrite: false, toneMapped: false, fog: false, side: THREE.DoubleSide,
        }));
        rim.name = "kids-garden-outer-pulse";
        rim.position.z = .006;
        rim.renderOrder = 5;
        rim.raycast = () => {};
        bull.add(rim);
      }
      const phase = (now / 1300) % 1;
      rim.visible = aiming;
      rim.scale.setScalar(1.06 + .22 * phase);
      (rim.material as THREE.MeshBasicMaterial).opacity = 1 - .55 * phase;
    }
  }

  private kidsLaneAimedAt = -1;
  private readonly onKidsLanePointer = (e: PointerEvent): void => {
    if (e.target instanceof HTMLCanvasElement && !e.shiftKey && this.phase === "ready") this.kidsLaneAimedAt = performance.now();
  };

  private buildKidsProps(): void {
    if (this.kidsProps) return;
    const g = new THREE.Group();
    g.name = "kids-garden-props";
    const stem = new THREE.MeshStandardMaterial({ color: 0xfff1d6, roughness: 0.8 });
    const caps = [0xff4f6d, 0xffb12e, 0xb45cff, 0xff6fb5];
    const petal = [0xff5fa2, 0xffd23f, 0xff8a3d, 0xc77dff];
    const leaf = new THREE.MeshStandardMaterial({ color: 0x3f9a2e, roughness: 0.8 });
    for (let i = 0; i < 8; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const z = 2 - i * 4.2;
      const off = 11 + (i % 3) * 1.5;
      const x = roadX(z) + side * off;
      const y = groundY(x, z);
      const item = new THREE.Group();
      if (i % 3 !== 1) {
        const h = 1.6 + (i % 2) * 0.5;
        const st = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, h, 10), stem);
        st.position.y = h / 2;
        const cap = new THREE.Mesh(new THREE.SphereGeometry(1.25, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: caps[i % caps.length], roughness: 0.55 }));
        cap.position.y = h;
        cap.scale.y = 0.7;
        item.add(st, cap);
        for (let k = 0; k < 4; k++) {
          const dot = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), stem);
          const a = k * 1.7 + i;
          dot.position.set(Math.cos(a) * 0.7, h + 0.45, Math.sin(a) * 0.7);
          item.add(dot);
        }
      } else {
        const h = 2.2;
        const st = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, h, 6), leaf);
        st.position.y = h / 2;
        item.add(st);
        const c = new THREE.MeshStandardMaterial({ color: petal[i % petal.length], roughness: 0.6 });
        for (let k = 0; k < 7; k++) {
          const a = (k / 7) * Math.PI * 2;
          const pp = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8), c);
          pp.scale.set(1, 0.45, 1);
          pp.position.set(Math.cos(a) * 0.75, h, Math.sin(a) * 0.75);
          item.add(pp);
        }
        const mid = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), new THREE.MeshStandardMaterial({ color: 0xffe066, roughness: 0.5 }));
        mid.position.y = h + 0.1;
        item.add(mid);
      }
      item.position.set(x, y, z);
      item.userData.side = side;
      item.userData.off0 = off;
      item.scale.setScalar(1.0);
      g.add(item);
    }
    this.scene.add(g);
    this.kidsProps = g;
  }

  /** Kids: warm rim light from behind the big zombie and a soft contact shadow under its feet. */
  private placeKidsZombieLight(): void {
    if (!this.kidsRim) {
      this.kidsRim = new THREE.DirectionalLight(0xfff0c8, 2.2);
      this.kidsRim.name = "kids-garden-rim";
      this.scene.add(this.kidsRim, this.kidsRim.target);
      const sh = new THREE.Mesh(
        new THREE.CircleGeometry(1, 28),
        new THREE.MeshBasicMaterial({ color: 0x1d3a1a, transparent: true, opacity: 0.6, depthWrite: false }),
      );
      sh.rotation.x = -Math.PI / 2;
      sh.name = "kids-garden-contact";
      const sc = document.createElement("canvas");
      sc.width = sc.height = 128;
      const sx = sc.getContext("2d")!;
      const grad = sx.createRadialGradient(64, 64, 2, 64, 64, 64);
      grad.addColorStop(0, "rgba(12,48,30,.78)");
      grad.addColorStop(0.5, "rgba(12,48,30,.46)");
      grad.addColorStop(1, "rgba(12,48,30,0)");
      sx.fillStyle = grad; sx.fillRect(0, 0, 128, 128);
      (sh.material as THREE.MeshBasicMaterial).dispose();
      sh.material = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false, toneMapped: false, fog: false });
      sh.renderOrder = 2;
      this.scene.add(sh);
      this.kidsShadow = sh;
    }
    const lead = this.kidsLead;
    const on = !!lead && lead.group.visible;
    const celebrating = this.kidsCelebrating?.obj;
    const jump = !!celebrating && celebrating.visible && performance.now() < this.kidsCelebrateUntil;
    this.kidsRim.visible = on || jump;
    if (this.kidsShadow) this.kidsShadow.visible = on;
    if (!on && !jump) return;
    const p = jump && celebrating ? celebrating.getWorldPosition(new THREE.Vector3()) : lead!.group.position;
    const fwd = this.camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
    const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();
    // warm sunlight from the upper right and slightly in front
    this.kidsRim.color.set(0xfff2d5);
    this.kidsRim.position.copy(p).addScaledVector(right, 9).addScaledVector(fwd, -12).add(new THREE.Vector3(0, 13, 0));
    this.kidsRim.intensity = jump ? 3.4 : 2.0;
    this.kidsRim.target.position.copy(p).add(new THREE.Vector3(0, jump ? 1.5 : 4, 0));
    this.kidsRim.target.updateMatrixWorld();
    if (this.kidsShadow && lead && on) {
      this.kidsShadow.position.copy(p).addScaledVector(right, -0.08).addScaledVector(fwd, -0.10);
      this.kidsShadow.position.y = p.y + 0.025;
      this.kidsShadow.scale.set(1.45 * lead.group.scale.x / 1.4, 1.25 * lead.group.scale.x / 1.4, 1);
    }
  }

  private kidsMiddleLight: HTMLDivElement | null = null;
  /** Kids: the middle of the lawn is the brightest part; the sides fall off gently. */
  private placeKidsMiddleLight(kids: boolean): void {
    if (typeof document === "undefined") return;
    if (!this.kidsMiddleLight) {
      if (!kids) return;
      const d = document.createElement("div");
      d.id = "kids-garden-middle-light";
      d.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:1;background:radial-gradient(ellipse 42% 48% at 50% 58%, rgba(255,248,214,.20) 0%, rgba(255,248,214,.10) 45%, rgba(20,40,10,0) 62%, rgba(16,34,10,.16) 100%);";
      document.body.appendChild(d);
      this.kidsMiddleLight = d;
    }
    this.kidsMiddleLight.style.display = "none"; // R16: no yellow-white veil over the garden
  }

  private restoreKidsLight(): void {
    if (this.kidsProps) this.kidsProps.visible = false;
    if (this.kidsLaneArt) this.kidsLaneArt.visible = false;
    if (this.kidsRim) this.kidsRim.visible = false;
    if (this.kidsShadow) this.kidsShadow.visible = false;
    if (this.kidsSavedExposure >= 0) {
      this.kidsSavedExposure = -1;
    }
    for (const [l, s] of this.kidsLightSaved) {
      l.color.copy(s.color);
      l.intensity = s.intensity;
      const savedSun = l.userData.kidsSunSaved as { pos: THREE.Vector3; radius: number } | undefined;
      if (savedSun) {
        l.position.copy(savedSun.pos);
        (l as THREE.DirectionalLight).shadow.radius = savedSun.radius;
        delete l.userData.kidsSunSaved;
      }
      if (s.ground && (l as THREE.HemisphereLight).isHemisphereLight) (l as THREE.HemisphereLight).groundColor.copy(s.ground);
    }
    this.kidsLightSaved.clear();
    if (this.kidsPostSaved) {
      this.kidsPostSaved.post.bloomStrength = this.kidsPostSaved.bloom;
      this.kidsPostSaved = null;
    }
  }

  render(renderer: THREE.WebGLRenderer): void {
    const kids = isKidsMode();
    // The kids stage covers the journey sky. On software WebGL avoid
    // convolving a second stadium panorama behind it.
    if (!kids || renderer.getPixelRatio() >= 0.5) this.aaa.ensure(renderer);
    kidsGardenUniform.value = kids ? 1 : 0;
    kidsCalmFoliage.value = kids ? 1 : 0;
    if (!isKidsMode()) this.drawnTarget = null;
    this.applyKidsStage();
    this.placeKidsDisc(kids);
    if (kids && !this.kidsEnchanted) this.kidsEnchanted = new KidsEnchantedGarden(this.scene, renderer.getPixelRatio() < 0.5);
    if (this.kidsEnchanted) this.kidsEnchanted.update(kids, this.camera, this.kidsLead ? this.kidsLead.group : null, this.phase !== "ready", kids ? this.kidsGardenStop() : undefined, this.phase === "travel", this.kidsAllowed());
    if (kids && this.kidsDisc) this.kidsDisc.visible = false;
    this.thinKidsLane(kids);
    // kids: the child holding the real club is the golfer, so no extra golfer in the foreground
    if (kids) {
      if (!this.hero.group.userData.kidsHidden) {
        this.hero.group.userData.kidsHidden = true;
        this.hero.group.userData.kidsWasVisible = this.hero.group.visible;
      }
      this.hero.group.visible = false;
    } else if (this.hero.group.userData.kidsHidden) {
      this.hero.group.visible = this.hero.group.userData.kidsWasVisible !== false;
      delete this.hero.group.userData.kidsHidden;
    }
    if (!this.kidsBall && kids) this.kidsBall = new KidsBall(this.scene, true);
    this.kidsBall?.update(kids, this.ball, this.camera, this.phase === "ready", 0.15);
    this.kidsBall?.setGardenShadow(kids && this.phase === "ready");
    if (kids && this.kidsBall && this.phase === "ready") {
      const cam = this.camera;
      cam.updateMatrixWorld();
      const local = this.kidsBall.group.position.clone().applyMatrix4(cam.matrixWorldInverse);
      local.x = 0;
      const viewH = 2 * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * -local.z;
      local.y = Math.min(local.y, (1 - 2 * 0.862) * viewH / 2);
      this.kidsBall.group.position.copy(cam.localToWorld(local));
      this.kidsBall.group.scale.multiplyScalar(0.08 / (0.05 * 125 / 128));
    }
    this.placeKidsCelebration(kids);
    this.placeKidsMiddleLight(kids);
    // kids: no crystal turret in the foreground; adult mode keeps it
    // also hide the other companion turrets that follow beside the ball
    for (const pal of this.pals) {
      const o = pal.group;
      if (kids && o.visible) { o.visible = false; o.userData.kidsCrystalHidden = true; }
      else if (!kids && o.userData.kidsCrystalHidden) { o.visible = true; delete o.userData.kidsCrystalHidden; }
    }
    this.scene.traverse((o) => {
      if (o.userData.gardenFriendKind !== "sunflower") return;
      if (kids && o.visible) { o.visible = false; o.userData.kidsCrystalHidden = true; }
      else if (!kids && o.userData.kidsCrystalHidden) { o.visible = true; delete o.userData.kidsCrystalHidden; }
    });
    if (kids) {
      this.placeKidsLaneArt();
      this.buildKidsProps();
      if (this.kidsProps) {
        this.kidsProps.visible = true;
        // the props were laid out around z = 0; slide them along the road to where the camera is now
        const cz = this.camera.position.z;
        this.kidsProps.position.z = cz - 6;
        for (const item of this.kidsProps.children) {
          const wz = item.position.z + this.kidsProps.position.z;
          const side = item.userData.side as number;
          const base0 = item.userData.off0 as number;
          const cam = this.camera;
          const measure = (off: number, sc: number) => {
            const x = roadX(wz) + side * off;
            const y = groundY(x, wz);
            let x0 = 9, x1 = -9, y0 = 9, y1 = -9, behind = false;
            for (const dx of [-1.3 * sc, 1.3 * sc]) for (const dy of [0, 2.6 * sc]) for (const dz of [-1.3 * sc, 1.3 * sc]) {
              const v = new THREE.Vector3(x + dx, y + dy, wz + dz);
              const cp = v.clone().applyMatrix4(cam.matrixWorldInverse);
              if (cp.z > -0.5) behind = true;
              const q = v.project(cam);
              x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y);
            }
            return { x, y, x0: (x0 + 1) / 2, x1: (x1 + 1) / 2, h: (y1 - y0) / 2, behind };
          };
          let sc = 1, off = base0;
          let m = measure(off, sc);
          for (let t = 0; t < 12 && !m.behind && m.h > 0.18; t++) { sc *= Math.max(0.5, 0.17 / m.h); m = measure(off, sc); }
          // fully inside the outer 20 % of its side, and not cut off by the frame edge
          for (let t = 0; t < 24 && !m.behind; t++) {
            const tooIn = side < 0 ? m.x1 > 0.2 : m.x0 < 0.8;
            const cut = side < 0 ? m.x0 < 0.005 : m.x1 > 0.995;
            if (!tooIn && !cut) break;
            off += tooIn ? 1.0 : -1.0;
            m = measure(off, sc);
          }
          if (!m.behind && m.h > 0.18) { sc *= 0.165 / m.h; m = measure(off, sc); }
          item.scale.setScalar(sc);
          item.position.x = m.x;
          item.position.y = m.y;
          const base = new THREE.Vector3(m.x, m.y, wz).project(cam);
          item.visible = !m.behind && m.h <= 0.2 && (side < 0 ? m.x1 <= 0.205 && m.x0 >= -0.01 : m.x0 >= 0.795 && m.x1 <= 1.01) && base.y >= -0.96;
        }
      }
      this.placeKidsZombieLight();
    if (isKidsMode() && this.kidsEnchanted) {
      const celebrating = this.kidsCelebrating?.obj ?? null;
      this.kidsEnchanted.celebrationObject = celebrating && performance.now() < this.kidsCelebrateUntil ? celebrating : null;
      this.kidsEnchanted.update(true, this.camera, this.kidsLead ? this.kidsLead.group : null, this.phase !== "ready", this.kidsGardenStop(), this.phase === "travel", this.kidsAllowed());
    }
      // kids: golden midday; keep the ground saturated (the AAA preset resets exposure every frame)
      if (this.kidsSavedExposure < 0) this.kidsSavedExposure = renderer.toneMappingExposure;
      renderer.toneMappingExposure = this.kidsSavedExposure * 0.78;
      const post = this.scene.userData.__aaaPost as { bloomStrength: number } | undefined;
      if (post && typeof post.bloomStrength === "number") {
        if (!this.kidsPostSaved) this.kidsPostSaved = { post, bloom: post.bloomStrength };
        post.bloomStrength = 0;
      }
      this.scene.traverse((o) => {
        const l = o as THREE.Light;
        if (o === this.kidsRim) return;
        if ((l as THREE.DirectionalLight).isDirectionalLight || (l as THREE.HemisphereLight).isHemisphereLight) {
          if (!this.kidsLightSaved.has(l)) {
            const h = l as THREE.HemisphereLight;
            this.kidsLightSaved.set(l, { color: l.color.clone(), ground: h.isHemisphereLight ? h.groundColor.clone() : null, intensity: l.intensity });
          }
          const saved = this.kidsLightSaved.get(l)!;
          if ((l as THREE.DirectionalLight).isDirectionalLight) {
            l.color.set(0xfff1ad);
            l.intensity = saved.intensity * 0.95;
            // R15: warm light from the upper right, with soft shadows
            const dl = l as THREE.DirectionalLight;
            if (dl === this.world.sun) {
              if (!dl.userData.kidsSunSaved) dl.userData.kidsSunSaved = { pos: dl.position.clone(), radius: dl.shadow.radius };
              const fwd = this.camera.getWorldDirection(new THREE.Vector3());
              const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();
              const target = dl.target.position;
              dl.position.copy(target).addScaledVector(right, 60).addScaledVector(fwd, -28).add(new THREE.Vector3(0, 72, 0));
              dl.shadow.radius = 6;
            }
          } else {
            const h = l as THREE.HemisphereLight;
            h.color.set(0xffffff);
            h.groundColor.set(0x456e52);
            h.intensity = saved.intensity * 0.65;
          }
        }
      });
    } else {
      this.restoreKidsLight();
    }
    if (kids) {
      // kids: clear midday air, no haze over the road ahead
      const fog = this.scene.fog as THREE.Fog | null;
      if (fog && (fog as THREE.Fog).isFog) {
        fog.near = Math.max(fog.near, 260);
        fog.far = Math.max(fog.far, 1400);
      }
      // the ring sits on the chest of the big zombie, or on the current stop's gate
      const d = this.deeds.get(this.stop.n);
      if (d) {
        const over = this.phase === "blast" || this.phase === "sparks" || this.phase === "travel" || this.phase === "finale" || this.phase === "away";
        this.drawnTarget = null;
        if (over) kidsClearTarget();
        else {
          const aim = this.kidsChest() ?? d.at.clone().setY(d.at.y + 1.6);
          const centre = kidsScreenOf(aim, this.camera, renderer.domElement);
          if (centre && this.phase === "ready") this.drawnTarget = { stop: this.stop.n, ...centre };
          kidsTarget(aim, this.camera, undefined, renderer.domElement);
        }
      }
    }
    this.world.beforeRender(renderer, this.camera);
    if (isKidsMode() && this.kidsEnchanted) this.kidsEnchanted.update(true, this.camera, this.kidsLead ? this.kidsLead.group : null, this.phase !== "ready", this.kidsGardenStop(), this.phase === "travel", this.kidsAllowed(), true);
    if (isKidsMode() && this.kidsDisc) this.kidsDisc.visible = false;
    try {
      renderer.render(this.scene, this.camera);
    } finally {
      // filtering lasts only for the draw, so game logic and the adult view keep their own visibility
      this.kidsEnchanted?.endFrame();
    }
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(height, 1);
    this.camera.updateProjectionMatrix();
  }

  dispose(): void {
    window.removeEventListener("pointerdown", this.onKidsLanePointer, true);
    this.kidsMiddleLight?.remove();
    this.kidsMiddleLight = null;
    this.kidsBall?.dispose();
    this.kidsEnchanted?.dispose();
    this.thinKidsLane(false);
    kidsCalmFoliage.value = 0;
    this.unLocale();
    this.hud.dispose();
    this.world.dispose();
    this.blast.dispose();
    this.fx.dispose();
    this.fireworks.dispose();
    this.trail.dispose();
    this.aaa.dispose();
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    const collect = (o: THREE.Object3D) => o.traverse((c) => {
      const m = c as THREE.Mesh;
      if (!m.isMesh) return;
      geometries.add(m.geometry);
      for (const mat of Array.isArray(m.material) ? m.material : [m.material]) materials.add(mat);
    });
    collect(this.scene);
    for (const m of this.moulds.values()) collect(m);
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
  }
}
