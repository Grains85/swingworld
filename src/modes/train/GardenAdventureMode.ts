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
import { Hero } from "./journey/hero";
import { JourneyHud } from "./journey/hud";
import { AHEAD, deedZ, groundY, JourneyWorld, roadX, roadY, stopZ } from "./journey/land";
import { BOSS_HEARTS, freshJourney, LANDS, loadJourney, saveJourney, STOPS, type Journey, type Stop } from "./journey/story";

type Phase = "ready" | "flight" | "sparks" | "blast" | "travel" | "finale" | "away";

/** Reach of the bang where the ball comes down, and of the one that does the deed. */
const BANG = 9.5;
/** The clock has been ringing this long before a ball begins the next journey. */
const FINALE_HOLD = 6;
const BALL_UP = 0.2;

type Sleeper = { group: THREE.Group; head: THREE.Object3D; arms: THREE.Object3D[]; hat: THREE.Object3D | null; x: number; z: number; y: number; phase: number; turn: number; stop: number };
/** `own`: made for this one thing, so its shapes can go when it has flown. */
type Flyer = { obj: THREE.Object3D; vel: THREE.Vector3; ang: THREE.Vector3; age: number; life: number; own: boolean };
/** What stands at a stop and waits for the ball. */
type Deed = { stop: Stop; group: THREE.Group; pieces: THREE.Object3D[]; at: THREE.Vector3; hinge: THREE.Object3D | null; friend: Pal | null; fallen: number };
type Pal = { group: THREE.Group; head: THREE.Object3D; phase: number; place: number; x: number; z: number };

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
  private readonly kit = new Kit();
  private readonly sleepers: Sleeper[] = [];
  private readonly flyers: Flyer[] = [];
  private readonly deeds = new Map<number, Deed>();
  private readonly pals: Pal[] = [];
  private boss: { model: BossModel; hearts: number; hurt: number; x: number; z: number; from: number; hop: number; land: number } | null = null;

  private clock = 0;
  private timer = 0;
  private travel = 0;
  private travelTime = 2;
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
    this.scene.add(this.hero.group, this.ball, this.tee, this.ring, this.aim, this.trail.line, this.blast.points, this.fx.group, this.fireworks.points);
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
    for (let i = n; i < Math.min(STOPS.length, n + 3); i++) if (!this.deeds.has(i)) this.build(STOPS[i]);
  }

  private clearDeed(n: number): void {
    const d = this.deeds.get(n);
    if (!d) return;
    this.scene.remove(d.group);
    scrap(d.group);
    this.deeds.delete(n);
  }

  private zombie(land: number, i: number): THREE.Group {
    const l = LANDS[land];
    // (the second journey they have changed pyjamas)
    const shift = (this.journey.lap - 1) % 3;
    const hat = i % 4 === 1 ? "flowerpot" : i % 4 === 2 ? "birdhouse" : i % 4 === 3 ? "nightcap" : l.hats[(i >> 2) % 2];
    const key = [land, shift, hat, i % 2].join();
    let m = this.moulds.get(key);
    if (!m) {
      const c = new THREE.Color(l.pyjamas[i % 2]);
      if (shift) c.offsetHSL(shift * 0.31, 0, 0);
      m = buildZombie(hat, c.getHex(), i % 2);
      this.moulds.set(key, m);
    }
    return m.clone(true);
  }

  private sleeper(stop: Stop, i: number, x: number, z: number, y = groundY(x, z), size = 1): void {
    const group = this.zombie(stop.land, i + stop.n);
    group.position.set(x, y, z);
    group.scale.setScalar(size * 1.18);
    this.scene.add(group);
    const part = (n: string) => group.getObjectByName(n) ?? new THREE.Object3D();
    this.sleepers.push({ group, head: part("head"), arms: [part("leftArm"), part("rightArm")], hat: group.getObjectByName("hat") ?? null, x, z, y, phase: i * 1.7 + stop.n, turn: 0, stop: stop.n });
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
    const wood = k.mat(0xb07a4c, 0.8);
    const dark = k.mat(0x6a4630, 0.9);
    // (local: +z is towards the player)
    const piece = (make: (g: THREE.Group) => void, x: number, y: number, pz: number): THREE.Group => {
      const g = new THREE.Group();
      make(g);
      weld(g);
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
        crowd(5 + stop.i + (stop.n % 2), 5.6);
        break;
      case "cage": {
        // a friend in a birdcage, and somebody asleep on guard on each side
        const friend = buildFriend((["sunflower", "can", "hedgehog"] as const)[stop.n % 3] as FriendKind);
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
            const c = [0xff8ab4, 0x7fb4ff, 0xffd65a, 0x8fe0b0, 0xc49aff][(i * 2 + row + stop.n) % 5];
            piece((g) => {
              k.ball(g, 0.95, k.mat(c, 0.95), [0, 0, 0], [1.12, 0.52, 0.8]);
              for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.ball(g, 0.14, k.mat(0xffffff, 0.9), [a * 0.95, 0, b * 0.55]);
            }, (i - (5 - row) / 2) * 1.95, 0.45 + row * 0.92, (row % 2) * 0.2);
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
          k.add(g, new THREE.ConeGeometry(3, 1.7, 4), k.mat(0xd8553f, 0.8), [0, 0.8, 0], 1, [0, Math.PI / 4, 0]);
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
          k.tube(g, 2.3, 2.3, 3.2, k.mat(0x3fa8d8, 0.6), [0, 0, 0], [0, 0, 0], 26);
          for (const y of [-1.1, 0, 1.1]) k.add(g, new THREE.TorusGeometry(2.33, 0.11, 8, 30), k.mat(0xeaf4fa, 0.4), [0, y, 0], 1, [Math.PI / 2, 0, 0]);
          k.add(g, new THREE.ConeGeometry(2.7, 1.5, 26), k.mat(0xffffff, 0.7), [0, 2.35, 0]);
          k.ball(g, 0.75, k.mat(0xbfeeff, 0.1), [0, -0.1, 2.0], [0.8, 1.15, 0.45]);
        }, 0, 6.5, 0);
        crowd(6, 6.4);
        break;
      }
      case "bridge": {
        // the bridge stands on end on the far side; its rope runs over a post with a red knot to shoot at
        const deck = new THREE.Group();
        for (let i = 0; i < 9; i++) k.box(deck, 5.4, 0.26, 1.06, i % 2 ? wood : dark, [0, 0, 0.6 + i * 1.14]);
        for (const s of [-1, 1]) k.box(deck, 0.22, 0.9, 10.2, wood, [s * 2.7, 0.35, 5.1]);
        weld(deck);
        castShadows(deck);
        deck.position.set(0, 0.06, -5.2);
        deck.rotation.x = -1.42;
        group.add(deck);
        deed.hinge = deck;
        for (const s of [-1, 1]) {
          piece((g) => {
            k.tube(g, 0.3, 0.36, 6.4, wood, [0, 0, 0], [0, 0, 0], 12);
            k.ball(g, 0.5, k.mat(0xe0433a, 0.4), [0, 3.4, 0]);
          }, s * 3.3, 3.2, -4.6);
        }
        for (let i = 0; i < 5; i++) this.sleeper(stop, i, at.x + (i - 2) * 1.9, at.z - 8 - (i % 2) * 1.8);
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

  private bossComes(land: number, at: THREE.Vector3): void {
    this.dropBoss();
    const model = buildBoss(LANDS[land].boss);
    model.group.position.copy(at);
    model.group.scale.setScalar(0.92);
    this.scene.add(model.group);
    this.boss = { model, hearts: BOSS_HEARTS, hurt: 0, x: at.x, z: at.z, from: at.z, hop: 1, land };
  }

  private dropBoss(): void {
    if (this.boss) {
      this.scene.remove(this.boss.model.group);
      scrap(this.boss.model.group);
    }
    this.boss = null;
  }

  /** A friend comes along (the first five; after that they stand by the road and wave). */
  private join(kind: FriendKind | THREE.Group, x: number, z: number, head?: THREE.Object3D): void {
    let group: THREE.Group;
    if (typeof kind === "string") {
      const f = buildFriend(kind);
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
  clickTarget(event: PointerEvent): ClickSpot | null {
    if (this.phase !== "ready") return null;
    return groundUnderPointer(event, this.camera, this.from, { ground: (x, z) => groundY(x, z) + BALL_UP, reach: 60, solids: this.sleepers.map((s) => s.group) });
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
    this.blast.explode(at, size);
    this.fx.spawnShockwave(new THREE.Vector3(at.x, at.y + 0.1, at.z), 0xffd84a, 6 * size);
    this.fx.burstTurfDivots(at, Math.round(14 * size));
    this.world.glow(0.35 * size);
    this.shake.kick(0.45 * size);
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
    this.audio.spaceLaunch();
  }

  private launchNear(at: THREE.Vector3, reach: number): void {
    for (let i = this.sleepers.length - 1; i >= 0; i--) {
      const s = this.sleepers[i];
      if (Math.hypot(s.group.position.x - at.x, s.group.position.z - at.z) <= reach) this.launch(i, at);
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
    this.fly(s.group, new THREE.Vector3((dx / d) * push + (Math.random() - 0.5) * 4, 11 + Math.random() * 7, (dz / d) * push - 3), 9, 1.9);
    if (s.hat) {
      const w = s.hat.getWorldPosition(new THREE.Vector3());
      const size = s.group.scale.x;
      s.hat.removeFromParent();
      s.hat.position.copy(w);
      s.hat.scale.setScalar(size);
      this.scene.add(s.hat);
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
    const { kind, land } = d.stop;
    this.phase = "blast";
    this.timer = 1.15;
    this.aim.visible = false;
    if (kind !== "boss") for (let i = this.sleepers.length - 1; i >= 0; i--) if (this.sleepers[i].stop === d.stop.n) this.launch(i, at);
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
      word = kind === "wall" ? L("Kuddkrig!", "Pillow fight!") : L("Timmer!", "Timber!");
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
    } else if (kind === "bridge") {
      d.fallen = 0.001;
      this.timer = 1.75;
      this.audio.gate();
      word = L("Bron är nere!", "The bridge is down!");
    } else if (kind === "boss") word = this.hitBoss();
    else if (kind === "bell") {
      this.ringTheClock();
      return;
    } else word = this.lastKnocked >= 6 ? L("Alla flög!", "They all flew!") : L("God natt!", "Good night!");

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
    const next = STOPS[Math.min(STOPS.length - 1, this.journey.stop + 1)];
    this.prepare(next.n);
    // (it is the next stop that is remembered: what has been done is done)
    saveJourney({ ...this.journey, stop: next.n });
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
    this.travelTime = { run: 2.15, hop: 2.1, sled: 1.75, cart: 1.7, balloon: 3.0 }[ride];
    this.hero.mount(ride);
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
    const slope = (roadY(z - 1) - roadY(z + 1)) / 2;
    g.rotation.y = Math.atan2(roadX(z - 1.5) - roadX(z + 1.5), -3);
    this.hero.update(step, Math.min(1, Math.min(t, 1 - t) * 9));
    // sun drops along the road
    for (let i = 1; i < 6; i++) {
      if (before < i / 6 && t >= i / 6) {
        this.fx.burstSparks(new THREE.Vector3(g.position.x, g.position.y + 1.4, z - 1), 0xffe27a, 8);
        this.audio.warpRingChime(i);
        if (this.hero.lift(0.25) > 3 && i % 3 === 0) this.audio.mushroomBoing();
      }
    }
    if (slope > 2) this.shake.kick(0);
    if (t >= 1) {
      this.prepare(this.stop.n);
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
    const eye = this.hero.group.position;
    for (const s of this.sleepers) {
      const w = this.clock * (party ? 7 : 3.4) + s.phase;
      const high = s.y > groundY(s.x, s.z) + 1;
      const x = high ? s.x : s.x + Math.sin(this.clock * 0.5 + s.phase) * 1.1;
      const z = high ? s.z : s.z + Math.cos(this.clock * 0.37 + s.phase * 1.7) * 0.9;
      const near = s.stop - this.stop.n > 1 ? 0 : 1;
      s.group.position.set(x, (high ? s.y : groundY(x, z)) + Math.abs(Math.sin(w)) * (party ? 0.7 : 0.13) * near, z);
      const face = Math.atan2(eye.x - x, eye.z - z);
      s.turn += (face - s.turn) * Math.min(1, step * 2);
      s.group.rotation.set(0, party ? s.turn + Math.sin(w * 0.5) * 0.7 : s.turn + Math.sin(this.clock * 0.6 + s.phase) * 0.35, Math.sin(w) * (party ? 0.2 : 0.09));
      s.head.rotation.z = Math.sin(w * 0.7) * 0.14;
      s.head.rotation.x = party ? -0.15 : 0.1 + Math.sin(w * 0.35) * 0.12;
      s.arms.forEach((a, i) => (a.rotation.x = (party ? -1.4 : 0) + Math.sin(w + i * Math.PI) * 0.26));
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
      d.hinge.rotation.x = -1.42 * (1 - a);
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
    const before = b.hop;
    b.hop = Math.min(1, b.hop + step / 0.95);
    const k = b.hop;
    const z = THREE.MathUtils.lerp(b.from, b.z, k);
    b.x = roadX(b.z);
    const g = b.model.group;
    g.position.set(roadX(z), groundY(roadX(z), z) + Math.sin(k * Math.PI) * 6, z);
    const eye = this.hero.group.position;
    g.rotation.y = Math.atan2(eye.x - g.position.x, eye.z - z);
    if (before < 1 && k >= 1) {
      this.shake.kick(0.5);
      this.fx.burstTurfDivots(g.position, 26);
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
      const far = this.travelTime > 2.6 ? 9.5 : 6.4;
      at.copy(h).addScaledVector(f, -far).add(new THREE.Vector3(Math.sin(this.travel * Math.PI) * 1.6, 2.9, 0));
      look.copy(h).addScaledVector(f, 9).add(new THREE.Vector3(0, 0.7, 0));
      quick = 5.5;
    } else {
      at.copy(this.from).addScaledVector(this.heading, -6.9).addScaledVector(this.right, 0.9);
      at.y += 3.5;
      look.copy(this.from).addScaledVector(this.heading, 15);
      look.y = THREE.MathUtils.lerp(this.from.y, roadY(this.from.z - AHEAD), 0.55) + 0.55;
      if (this.stop.kind === "bell") {
        look.y += this.phase === "ready" ? 3.6 : 7;
        at.addScaledVector(this.heading, -2.5);
      }
      if (this.phase === "flight" || this.phase === "sparks" || this.phase === "blast") {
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
  }

  render(renderer: THREE.WebGLRenderer): void {
    this.aaa.ensure(renderer);
    this.world.beforeRender();
    renderer.render(this.scene, this.camera);
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(height, 1);
    this.camera.updateProjectionMatrix();
  }

  dispose(): void {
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
