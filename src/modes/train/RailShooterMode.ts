// Robottåget: a rail shooter. The train rolls the whole way — desert, canyon bridge, factory,
// terminus — while robots come at it: drones that hover alongside and fire, gun towers by the
// track, walkers striding along, and a gate-keeper at the end. Every real golf shot is a shot back:
// where you hit decides where the blast ball goes, how hard decides how big the blast is.
//
// A golfer needs ten or fifteen seconds between shots, so everything here is slow and announced:
// a robot's eye glows before it fires, towers are seen long before they are in range, and the
// train's own little gun picks off part of what is thrown at it.
import * as THREE from "three";
import { L, t } from "../../i18n/index";
import type { GameAudio } from "../../core/audio";
import type { BallReadyEvent, ShotEvent } from "../../core/events";
import { getPlayerProfile } from "../../core/playerProfile";
import { launchFromShot } from "../../physics/launch";
import { simulateCarry } from "../../physics/golfBall";
import { disposeObject3D } from "../shared/golfBallMesh";
import type { GameMode, ModeContext } from "../types";
import { Impacts } from "./Impacts";
import { createSkyDome } from "../../render/sky";
import { CameraShake, createAaaSceneHandle } from "../shared/aaaVisuals";

type Phase = "run" | "results";
type EnemyKind = "drone" | "tower" | "walker" | "boss";

export type RailEnemy = {
  kind: EnemyKind;
  group: THREE.Group;
  eye: THREE.Mesh;
  legs: THREE.Object3D[];
  hp: number;
  /** position relative to the train (the train sits at the origin, heading -z) */
  pos: THREE.Vector3;
  /** where a flyer or walker wants to be */
  station: THREE.Vector3;
  radius: number;
  fireIn: number;
  charge: number;
  age: number;
  alive: boolean;
  dying: number;
};

type Bolt = { mesh: THREE.Mesh; pos: THREE.Vector3; vel: THREE.Vector3; life: number; checked: boolean };

type Spawn = { at: number; kind: EnemyKind; side: number; count: number };

const TRAIN_SPEED = 14;
const TOTAL_M = 3400;
const ZONES = [
  { from: 0, sv: "Öknen", en: "The Desert", ground: 0x8a6a45, fog: 0xd9b78a },
  { from: 800, sv: "Kanjonbron", en: "Canyon Bridge", ground: 0x6b5a4c, fog: 0xb8a48e },
  { from: 1600, sv: "Fabriken", en: "The Factory", ground: 0x3d4654, fog: 0x55657a },
  { from: 2500, sv: "Slutstationen", en: "The Terminus", ground: 0x2c3140, fog: 0x3a3550 },
] as const;
const MUZZLE = new THREE.Vector3(0, 4.3, -7.5);
const SCORE: Record<EnemyKind, number> = { drone: 100, tower: 150, walker: 300, boss: 1000 };

function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

function zoneIndex(dist: number): number {
  let z = 0;
  for (let i = 0; i < ZONES.length; i++) if (dist >= ZONES[i].from) z = i;
  return z;
}

/** The order of battle for a run: what comes, where along the line, from which side. */
export function buildRailSchedule(seed: number): Spawn[] {
  const rnd = mulberry(seed);
  const out: Spawn[] = [];
  let d = 110;
  while (d < TOTAL_M - 950) {
    const zone = zoneIndex(d);
    const r = rnd();
    const side = rnd() < 0.5 ? -1 : 1;
    if (zone === 0) out.push(r < 0.6 ? { at: d, kind: "drone", side, count: 1 } : { at: d, kind: "tower", side, count: 1 });
    else if (zone === 1) out.push(r < 0.45 ? { at: d, kind: "drone", side, count: 2 } : r < 0.75 ? { at: d, kind: "walker", side, count: 1 } : { at: d, kind: "tower", side, count: 1 });
    else out.push(r < 0.35 ? { at: d, kind: "tower", side, count: 2 } : r < 0.65 ? { at: d, kind: "walker", side, count: 1 } : { at: d, kind: "drone", side, count: 2 + (rnd() < 0.4 ? 1 : 0) });
    d += 200 + rnd() * 90;
  }
  out.push({ at: TOTAL_M - 820, kind: "boss", side: 0, count: 1 });
  return out;
}

export class RailShooterMode implements GameMode {
  readonly id = "train" as const;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(58, 1, 0.1, 900);
  private readonly audio: GameAudio;
  private readonly ctx: ModeContext;
  private readonly aaa = createAaaSceneHandle(this.scene, "night-train");
  private readonly impacts = new Impacts();
  private readonly shake = new CameraShake();
  private readonly train = new THREE.Group();
  private readonly turret = new THREE.Group();
  private readonly scenery: { obj: THREE.Object3D; z0: number; span: number; zone: number; lastZ: number }[] = [];
  private readonly sleepers: THREE.InstancedMesh;
  private readonly ground: THREE.Mesh;
  private readonly groundMat: THREE.MeshStandardMaterial;
  private readonly fog = new THREE.Fog(0xd9b78a, 120, 520);
  private readonly ball: THREE.Mesh;
  private readonly ballLight: THREE.PointLight;
  private readonly blast: THREE.Mesh;
  private readonly smoke: THREE.Mesh[] = [];
  private readonly tracer: THREE.Mesh;
  private readonly boltGeo = new THREE.SphereGeometry(0.55, 10, 8);
  private readonly boltMat = new THREE.MeshBasicMaterial({ color: 0xff3b2f });
  private readonly hudEl: HTMLDivElement | null = null;
  private readonly dummy = new THREE.Object3D();
  private readonly tmp = new THREE.Vector3();
  private readonly tmp2 = new THREE.Vector3();

  phase: Phase = "run";
  dist = 0;
  hull = 6;
  hullMax = 6;
  score = 0;
  shots = 0;
  destroyed = 0;
  bossDown = false;
  readonly enemies: RailEnemy[] = [];
  private bolts: Bolt[] = [];
  private schedule: Spawn[] = [];
  private nextSpawn = 0;
  private runs = 0;
  private rnd = mulberry(1);
  private time = 0;
  private lastZone = -1;
  private ballActive = false;
  private ballVel = new THREE.Vector3();
  private ballPower = 0;
  private ballLife = 0;
  private ballTarget: RailEnemy | null = null;
  private blastTimer = 0;
  private blastRadius = 0;
  private gunIn = 0;
  private tracerTimer = 0;
  private endTimer = 0;
  private kids = false;

  constructor(audio: GameAudio, ctx: ModeContext) {
    this.audio = audio;
    this.ctx = ctx;
    this.scene.fog = this.fog;
    this.scene.background = new THREE.Color(0x1a2338);
    this.scene.add(createSkyDome(0x16233f, 0xd88a55, 0x3a2c2a));
    this.scene.add(new THREE.HemisphereLight(0xffe2bd, 0x3a3140, 1.15));
    const sun = new THREE.DirectionalLight(0xffd2a0, 1.9);
    sun.position.set(-30, 34, 18);
    this.scene.add(sun);
    const rim = new THREE.DirectionalLight(0x6fb8ff, 0.6);
    rim.position.set(26, 14, -40);
    this.scene.add(rim);

    this.groundMat = new THREE.MeshStandardMaterial({ color: 0x8a6a45, roughness: 0.95 });
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), this.groundMat);
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.position.set(0, 0, -300);
    this.scene.add(this.ground);

    // the line: ballast, two rails, sleepers that slide past under the train
    const ballast = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.3, 900), new THREE.MeshStandardMaterial({ color: 0x55504a, roughness: 1 }));
    ballast.position.set(0, 0.15, -300);
    this.scene.add(ballast);
    const railMat = new THREE.MeshStandardMaterial({ color: 0xaab2bd, roughness: 0.35, metalness: 0.8 });
    for (const x of [-1.1, 1.1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.22, 900), railMat);
      rail.position.set(x, 0.5, -300);
      this.scene.add(rail);
    }
    this.sleepers = new THREE.InstancedMesh(new THREE.BoxGeometry(3.4, 0.18, 0.42), new THREE.MeshStandardMaterial({ color: 0x4a3524, roughness: 0.9 }), 260);
    this.sleepers.frustumCulled = false;
    this.scene.add(this.sleepers);

    this.buildTrain();
    this.buildScenery();

    this.ball = new THREE.Mesh(new THREE.SphereGeometry(0.6, 16, 12), new THREE.MeshBasicMaterial({ color: 0x7df9ff }));
    this.ball.visible = false;
    this.ballLight = new THREE.PointLight(0x4ef2ff, 0, 60, 1.6);
    this.ball.add(this.ballLight);
    this.blast = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshBasicMaterial({ color: 0xbff8ff, transparent: true, opacity: 0.6, depthWrite: false }));
    this.blast.visible = false;
    this.tracer = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1, 5), new THREE.MeshBasicMaterial({ color: 0xffe07a, transparent: true, opacity: 0.9 }));
    this.tracer.visible = false;
    this.scene.add(this.train, this.impacts, this.ball, this.blast, this.tracer);
    this.impacts.reset("fire");

    if (typeof document !== "undefined" && typeof document.getElementById === "function") {
      const ui = document.getElementById("ui");
      const el = document.createElement("div");
      el.className = "rail-hud";
      (ui ?? document.body).append(el);
      this.hudEl = el;
    }
    this.camera.position.set(0, 10.5, 15.5);
    this.camera.lookAt(0, 5.2, -46);
  }

  // -------------------------------------------------------------------------
  // The train
  // -------------------------------------------------------------------------
  private buildTrain(): void {
    const body = (color: number, metal = 0.5): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: metal });
    const red = body(0xb3261e);
    const dark = body(0x23272f, 0.7);
    const brass = body(0xd8a640, 0.85);
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = this.train): THREE.Mesh => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      parent.add(m);
      return m;
    };
    // locomotive, far end from the camera
    add(new THREE.BoxGeometry(3, 1, 9), dark, 0, 1.3, -17);
    const boiler = add(new THREE.CylinderGeometry(1.35, 1.35, 6.4, 20), red, 0, 2.9, -18.3);
    boiler.rotation.x = Math.PI / 2;
    add(new THREE.BoxGeometry(2.9, 3, 2.6), red, 0, 3.2, -13.6);
    add(new THREE.BoxGeometry(3.2, 0.25, 3), dark, 0, 4.8, -13.6);
    add(new THREE.CylinderGeometry(0.42, 0.55, 1.5, 12), dark, 0, 4.9, -20.2);
    add(new THREE.CylinderGeometry(0.5, 0.5, 0.5, 12), brass, 0, 4.5, -18);
    const lamp = add(new THREE.SphereGeometry(0.45, 12, 10), new THREE.MeshBasicMaterial({ color: 0xfff1c2 }), 0, 3, -21.7);
    const beam = new THREE.SpotLight(0xfff1c2, 400, 160, 0.4, 0.5, 1.4);
    beam.position.copy(lamp.position);
    beam.target.position.set(0, 0, -90);
    this.train.add(beam, beam.target);
    const cow = add(new THREE.ConeGeometry(1.6, 1.6, 4), dark, 0, 0.9, -22.2);
    cow.rotation.x = -Math.PI / 2;
    cow.rotation.z = Math.PI / 4;
    // the gun wagon and the armoured wagon nearest the camera
    add(new THREE.BoxGeometry(3, 1.6, 7.2), body(0x33506b), 0, 1.6, -7.2);
    add(new THREE.BoxGeometry(3.1, 2.6, 8), body(0x2d3a47), 0, 2.1, 1.6);
    add(new THREE.BoxGeometry(3.3, 0.3, 8.3), dark, 0, 3.55, 1.6);
    for (const z of [-20.5, -17.5, -14.5, -9.6, -4.8, -1.2, 4.4]) {
      for (const x of [-1.25, 1.25]) {
        const w = add(new THREE.CylinderGeometry(0.62, 0.62, 0.3, 14), dark, x, 0.75, z);
        w.rotation.z = Math.PI / 2;
        w.userData.wheel = true;
      }
    }
    // the blast cannon on the gun wagon: turns towards where the ball went
    this.turret.position.set(0, 2.9, -7.5);
    add(new THREE.CylinderGeometry(1.15, 1.3, 0.8, 16), brass, 0, 0, 0, this.turret);
    add(new THREE.SphereGeometry(0.95, 16, 12), body(0x4c6f94), 0, 0.7, 0, this.turret);
    const barrel = add(new THREE.CylinderGeometry(0.3, 0.38, 3.6, 12), dark, 0, 1.1, -1.9, this.turret);
    barrel.rotation.x = Math.PI / 2 - 0.25;
    this.train.add(this.turret);
    for (let i = 0; i < 7; i++) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshStandardMaterial({ color: 0xd9d9de, transparent: true, opacity: 0.55, roughness: 1 }));
      this.smoke.push(puff);
      this.scene.add(puff);
    }
  }

  // -------------------------------------------------------------------------
  // What slides past: rocks and cactus in the desert, bridge girders, factory stacks, the terminus
  // -------------------------------------------------------------------------
  private buildScenery(): void {
    const rnd = mulberry(99);
    const mat = (color: number, emissive = 0): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ color, roughness: 0.9, emissive, emissiveIntensity: emissive ? 1.2 : 0 });
    const rock = mat(0x9b7650);
    const cactus = mat(0x4f8a3c);
    const steel = mat(0x56606e);
    const lit = mat(0x2b3442, 0xffb14a);
    const put = (obj: THREE.Object3D, zone: number, x: number, z0: number, span: number): void => {
      obj.position.x = x;
      this.scenery.push({ obj, z0, span, zone, lastZ: 0 });
      this.scene.add(obj);
    };
    for (let i = 0; i < 46; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const x = side * (12 + rnd() * 70);
      const z0 = -rnd() * 640;
      // desert: mesas and cactus
      const mesa = new THREE.Mesh(new THREE.CylinderGeometry(3 + rnd() * 7, 5 + rnd() * 9, 4 + rnd() * 22, 7), rock);
      mesa.position.y = 4;
      put(mesa, 0, x, z0, 640);
      if (i % 2 === 0) {
        const c = new THREE.Group();
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.5, 4.6, 8), cactus);
        trunk.position.y = 2.3;
        const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 1.8, 8), cactus);
        arm.position.set(0.9, 2.9, 0);
        c.add(trunk, arm);
        put(c, 0, side * (7 + rnd() * 14), -rnd() * 640, 640);
      }
      // canyon bridge: girders close by, cliffs far out
      if (i < 30) {
        const girder = new THREE.Group();
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.5, 9, 0.5), steel);
        post.position.y = 4.5;
        const diag = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 22), steel);
        diag.position.set(0, 6, -10);
        diag.rotation.x = i % 4 < 2 ? 0.38 : -0.38;
        girder.add(post, diag);
        put(girder, 1, side * 5.2, -i * 21.5, 645);
      }
      const cliff = new THREE.Mesh(new THREE.BoxGeometry(26 + rnd() * 30, 30 + rnd() * 40, 30 + rnd() * 40), rock);
      cliff.position.y = 4;
      put(cliff, 1, side * (58 + rnd() * 60), -rnd() * 640, 640);
      // factory: chimneys, halls with lit windows
      const hall = new THREE.Group();
      const h = 8 + rnd() * 16;
      const shed = new THREE.Mesh(new THREE.BoxGeometry(14 + rnd() * 16, h, 18 + rnd() * 22), steel);
      shed.position.y = h / 2;
      const windows = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1.2, 12), lit);
      windows.position.set(-side * 8, h * 0.6, 0);
      const stack = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.6, h + 14, 10), steel);
      stack.position.set(side * 3, (h + 14) / 2, 5);
      hall.add(shed, windows, stack);
      put(hall, 2, side * (20 + rnd() * 48), -rnd() * 640, 640);
      // terminus: platform lamps and signal gantries
      const lampPost = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 7, 8), steel);
      pole.position.y = 3.5;
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffd98a }));
      bulb.position.y = 7.1;
      lampPost.add(pole, bulb);
      put(lampPost, 3, side * 7.5, -i * 14, 644);
    }
  }

  // -------------------------------------------------------------------------
  // Robots
  // -------------------------------------------------------------------------
  private makeEnemy(kind: EnemyKind, side: number, slot: number): RailEnemy {
    const g = new THREE.Group();
    const metal = new THREE.MeshStandardMaterial({ color: kind === "boss" ? 0x5a2b6f : kind === "walker" ? 0x8c5a2e : 0x6f7c8c, roughness: 0.4, metalness: 0.75 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x1c2029, roughness: 0.5, metalness: 0.6 });
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff3b2f });
    const legs: THREE.Object3D[] = [];
    const part = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number): THREE.Mesh => {
      const mesh = new THREE.Mesh(geo, m);
      mesh.position.set(x, y, z);
      g.add(mesh);
      return mesh;
    };
    let eye: THREE.Mesh;
    let hp = 1;
    let radius = 2.4;
    const pos = new THREE.Vector3();
    const station = new THREE.Vector3();
    if (kind === "drone") {
      part(new THREE.SphereGeometry(1.5, 14, 10), metal, 0, 0, 0);
      for (const sx of [-1, 1]) {
        part(new THREE.BoxGeometry(2.6, 0.2, 0.8), dark, sx * 2.3, 0.3, 0);
        const rotor = part(new THREE.CylinderGeometry(1.1, 1.1, 0.08, 12), new THREE.MeshBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.45 }), sx * 3.4, 0.5, 0);
        rotor.userData.rotor = true;
      }
      eye = part(new THREE.SphereGeometry(0.55, 10, 8), eyeMat, 0, -0.1, 1.25);
      hp = 1;
      radius = 3.4;
      pos.set(side * (50 + slot * 14), 22 + slot * 5, -230);
      station.set(side * (11 + slot * 7.5), 8 + slot * 2.6, -46 - slot * 9);
    } else if (kind === "tower") {
      part(new THREE.CylinderGeometry(1.2, 2, 8, 10), dark, 0, 4, 0);
      part(new THREE.BoxGeometry(3.6, 2.2, 3.6), metal, 0, 9, 0);
      const gun = part(new THREE.CylinderGeometry(0.4, 0.5, 3.6, 10), dark, -side * 1.6, 9.2, 0.8);
      gun.rotation.z = Math.PI / 2;
      eye = part(new THREE.SphereGeometry(0.6, 10, 8), eyeMat, -side * 1.85, 9.4, 1.2);
      hp = 2;
      radius = 4;
      pos.set(side * (15 + slot * 5), 0, -330 - slot * 60);
      station.copy(pos);
    } else if (kind === "walker") {
      part(new THREE.BoxGeometry(4.6, 4, 5), metal, 0, 9.5, 0);
      part(new THREE.BoxGeometry(3, 2, 3), dark, 0, 12.4, 0.4);
      for (const sx of [-1, 1]) {
        const leg = new THREE.Group();
        leg.position.set(sx * 1.9, 7.6, 0);
        const shin = new THREE.Mesh(new THREE.BoxGeometry(1, 7.6, 1.2), dark);
        shin.position.y = -3.8;
        const foot = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.7, 2.8), metal);
        foot.position.set(0, -7.3, 0.4);
        leg.add(shin, foot);
        g.add(leg);
        legs.push(leg);
        const arm = part(new THREE.CylinderGeometry(0.5, 0.6, 4, 10), dark, sx * 3, 9.6, 1.4);
        arm.rotation.x = Math.PI / 2;
      }
      eye = part(new THREE.SphereGeometry(0.75, 10, 8), eyeMat, 0, 12.5, 1.95);
      hp = 4;
      radius = 5.5;
      pos.set(side * 24, 0, -260);
      station.set(side * 21, 0, -34);
    } else {
      // the gate-keeper: a giant astride the line
      for (const sx of [-1, 1]) {
        part(new THREE.BoxGeometry(5, 26, 6), metal, sx * 10, 13, 0);
        part(new THREE.BoxGeometry(7, 3, 8), dark, sx * 10, 1.5, 0);
        const fist = part(new THREE.SphereGeometry(3, 14, 10), dark, sx * 15, 17, 2);
        fist.userData.fist = sx;
      }
      part(new THREE.BoxGeometry(27, 8, 7), metal, 0, 27, 0);
      part(new THREE.BoxGeometry(9, 7, 8), dark, 0, 33.5, 0.5);
      eye = part(new THREE.SphereGeometry(2.1, 14, 10), eyeMat, 0, 33.5, 4.4);
      hp = 10;
      radius = 12;
      pos.set(0, 0, -420);
      station.set(0, 0, -128);
    }
    g.position.copy(pos);
    this.scene.add(g);
    const first = kind === "tower" ? 99 : kind === "boss" ? 9 : (this.kids ? 13 : 9.5) + slot * 2.2;
    return { kind, group: g, eye, legs, hp, pos, station, radius, fireIn: first, charge: 0, age: 0, alive: true, dying: 0 };
  }

  /** Where on the robot a blast has to land (its body, not its feet). */
  private aimPoint(e: RailEnemy, out: THREE.Vector3): THREE.Vector3 {
    const lift = e.kind === "tower" ? 9 : e.kind === "walker" ? 10 : e.kind === "boss" ? 28 : 0;
    return out.set(e.pos.x, e.pos.y + lift, e.pos.z);
  }

  private spawn(s: Spawn): void {
    for (let i = 0; i < s.count; i++) {
      const side = s.kind === "boss" ? 0 : s.count > 1 && i % 2 === 1 ? -s.side : s.side;
      this.enemies.push(this.makeEnemy(s.kind, side, i));
    }
    if (s.kind === "boss") {
      this.ctx.setHint(L("Portvakten spärrar slutstationen — skjut ögat!", "The Gate-keeper blocks the terminus — hit the eye!"));
      this.audio.trexRoar();
    }
  }

  // -------------------------------------------------------------------------
  // Game flow
  // -------------------------------------------------------------------------
  start(): void {
    this.restart();
  }

  restart(): void {
    for (const e of this.enemies) this.scene.remove(e.group);
    this.enemies.length = 0;
    for (const b of this.bolts) this.scene.remove(b.mesh);
    this.bolts = [];
    this.runs++;
    this.kids = getPlayerProfile() === "kids";
    this.rnd = mulberry(this.runs * 7919 + 13);
    this.schedule = buildRailSchedule(this.runs * 104729 + 7);
    this.nextSpawn = 0;
    this.phase = "run";
    this.dist = 0;
    this.time = 0;
    this.hullMax = this.kids ? 9 : 6;
    this.hull = this.hullMax;
    this.score = 0;
    this.shots = 0;
    this.destroyed = 0;
    this.bossDown = false;
    this.lastZone = -1;
    this.ballActive = false;
    this.ball.visible = false;
    this.blast.visible = false;
    this.endTimer = 0;
    for (const sc of this.scenery) {
      sc.obj.visible = sc.zone === 0;
      sc.lastZ = -1e9;
    }
    this.ctx.showResults(false);
    this.ctx.showStats(null);
    this.ctx.setChoice(null);
    this.ctx.setHint(L("Robottåget rullar! Slå bollen mot robotarna — hårdare slag, större smäll", "The Robot Train is rolling! Hit the ball at the robots — a harder shot, a bigger blast"));
    this.renderHud();
  }

  gates(): { ready: boolean; shot: boolean } {
    return { ready: true, shot: true };
  }

  hasUnfinishedPlay(): boolean {
    return this.phase === "run" && this.shots > 0;
  }

  onBallReady(_event: BallReadyEvent): void {}

  onImpact(): void {
    if (this.phase === "run") this.audio.hit();
  }

  onShot(event: ShotEvent): void {
    if (this.phase !== "run") return;
    if (event.side === "unknown") {
      this.ctx.setHint(L("Kunde inte läsa riktningen. Slå igen!", "Could not read direction. Swing again!"));
      this.audio.retry();
      return;
    }
    const launch = launchFromShot(event);
    this.shots++;
    // the swing is the aim: left and right of the target line sweep the whole field of fire
    const yaw = Math.max(-1.05, Math.min(1.05, launch.direction * 2.4));
    const pitch = Math.max(0.05, Math.min(0.6, launch.launchAngle * 0.9 + 0.06));
    const dir = this.tmp.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
    this.ballPower = Math.max(0.15, Math.min(1, launch.ballSpeedMs / 62));
    // nearest robot to where the shot points, inside a forgiving cone
    const cone = this.kids ? 0.5 : 0.3;
    let best: RailEnemy | null = null;
    let bestAngle = cone;
    for (const e of this.enemies) {
      if (!e.alive || e.pos.z > 12 || e.pos.z < -330) continue;
      const to = this.aimPoint(e, this.tmp2).sub(MUZZLE);
      // (height matters little: the cannon lobs the ball up to a drone or down to a tower)
      const flat = Math.atan2(to.x, -to.z);
      const angle = Math.abs(flat - yaw) + Math.abs(Math.atan2(to.y, Math.hypot(to.x, to.z)) - pitch) * 0.25;
      if (angle < bestAngle) {
        bestAngle = angle;
        best = e;
      }
    }
    this.ballTarget = best;
    this.ball.position.copy(MUZZLE);
    this.ballVel.copy(dir).multiplyScalar(70 + this.ballPower * 50);
    this.ballLife = 0;
    this.ballActive = true;
    this.ball.visible = true;
    this.ballLight.intensity = 260;
    this.turret.rotation.y = -yaw;
    this.audio.whoosh();
    this.shake.kick(0.12);
    this.ctx.showStats({
      shotLabel: L("Skott ", "Shot ") + this.shots,
      measured: event.ballSpeedMs !== undefined,
      // what the shot itself was worth: its measured length, or the carry its launch gives
      distanceM: Math.round(event.totalDistance ?? simulateCarry({ ballSpeedMs: launch.ballSpeedMs, launchAngle: launch.launchAngle, backspinRpm: launch.backspinRpm }).carry),
      ballSpeedMs: launch.ballSpeedMs,
      launchAngleDeg: (launch.launchAngle * 180) / Math.PI,
      scoreLabel: L("Poäng", "Score"),
      scoreValue: String(this.score),
    });
  }

  private explode(at: THREE.Vector3): void {
    this.ballActive = false;
    this.ball.visible = false;
    this.ballLight.intensity = 0;
    this.blastRadius = 7 + this.ballPower * 10;
    this.blastTimer = 0.45;
    this.blast.position.copy(at);
    this.blast.visible = true;
    this.impacts.burst(at, true);
    this.audio.explode();
    this.shake.kick(0.2 + this.ballPower * 0.2);
    const damage = 1 + (this.ballPower > 0.5 ? 1 : 0) + (this.ballPower > 0.82 ? 1 : 0);
    let kills = 0;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const d = this.aimPoint(e, this.tmp2).distanceTo(at);
      if (d > this.blastRadius + e.radius) continue;
      e.hp -= damage;
      if (e.hp <= 0) {
        this.kill(e);
        kills++;
      } else {
        this.audio.robotImpact("spikes");
        this.ctx.setHint(L("Träff! ", "Hit! ") + e.hp + L(" kvar på ", " left on the ") + this.nameOf(e.kind));
      }
    }
    if (kills > 1) {
      this.score += kills * 50;
      this.ctx.setHint(kills + L(" robotar i en smäll! +", " robots in one blast! +") + kills * 50);
    } else if (kills === 1 && !this.bossDown) {
      this.audio.robotImpact("fire");
      this.ctx.setHint(L("Robot nedskjuten!", "Robot down!"));
    }
    this.renderHud();
  }

  private kill(e: RailEnemy, byPlayer = true): void {
    e.alive = false;
    e.dying = 0.9;
    // (what the train's own little gun wears down is not the player's score)
    if (byPlayer) {
      this.destroyed++;
      this.score += SCORE[e.kind];
    }
    this.impacts.burst(this.aimPoint(e, this.tmp2), true);
    if (e.kind === "boss") {
      this.bossDown = true;
      this.audio.podiumFanfare();
      this.ctx.setHint(L("PORTVAKTEN FALLER! Fri väg till slutstationen!", "THE GATE-KEEPER FALLS! The line to the terminus is clear!"));
    }
  }

  private nameOf(kind: EnemyKind): string {
    return kind === "drone" ? L("drönaren", "drone") : kind === "tower" ? L("tornet", "tower") : kind === "walker" ? L("gångaren", "walker") : L("Portvakten", "Gate-keeper");
  }

  private fire(e: RailEnemy): void {
    const from = this.aimPoint(e, this.tmp).clone();
    const volleys = e.kind === "boss" ? 3 : 1;
    for (let i = 0; i < volleys; i++) {
      const target = new THREE.Vector3((this.rnd() - 0.5) * 2, 2.6, -16 + this.rnd() * 20);
      const mesh = new THREE.Mesh(this.boltGeo, this.boltMat);
      mesh.position.copy(from);
      this.scene.add(mesh);
      const vel = target.sub(from).normalize().multiplyScalar(e.kind === "boss" ? 34 : 26);
      this.bolts.push({ mesh, pos: from.clone(), vel, life: 0, checked: false });
    }
    this.audio.zap();
  }

  private hitTrain(at: THREE.Vector3): void {
    this.hull = Math.max(0, this.hull - 1);
    this.impacts.burst(at);
    this.shake.kick(0.45);
    this.audio.collapse();
    this.ctx.setHint(this.hull > 0 ? L("Tåget träffat! Sköldar kvar: ", "The train is hit! Shields left: ") + this.hull : L("Sköldarna är slut!", "The shields are gone!"));
    this.renderHud();
    if (this.hull <= 0 && this.phase === "run") this.finish(false);
  }

  private finish(arrived: boolean): void {
    if (this.phase === "results") return;
    this.phase = "results";
    this.endTimer = 0;
    const pct = Math.min(100, Math.round((this.dist / TOTAL_M) * 100));
    if (arrived) {
      this.score += this.hull * 100 + (this.bossDown ? 500 : 0);
      this.audio.cheer();
    }
    const head = arrived
      ? this.bossDown ? L("Slutstationen nådd — Portvakten besegrad!", "Terminus reached — the Gate-keeper is beaten!") : L("Slutstationen nådd!", "Terminus reached!")
      : L("Tåget stoppades efter ", "The train was stopped after ") + pct + " %";
    this.ctx.showResults(true, L("Robottåget: ", "Robot Train: ") + head + " · " + this.destroyed + L(" robotar · ", " robots · ") + this.score + L(" poäng", " points"));
    this.ctx.setChoice({
      left: t("common.playAgain"),
      right: t("common.menu"),
      prompt: L("Vänster för att köra igen · Höger för meny", "Left to ride again · Right for menu"),
      onLeft: () => this.restart(),
      onRight: () => this.ctx.enterWorld(),
      onStraightDouble: () => this.ctx.enterWorld(),
    });
    this.renderHud();
  }

  update(dt: number): void {
    dt = Math.min(dt, 0.05);
    this.time += dt;
    this.impacts.update(dt);
    this.shake.update(dt);
    const rolling = this.phase === "run" || (this.phase === "results" && this.hull > 0);
    const speed = rolling ? TRAIN_SPEED * (this.phase === "results" ? Math.max(0, 1 - this.endTimer / 3) : 1) : 0;
    if (this.phase === "results") this.endTimer += dt;
    if (this.phase === "run") this.dist += speed * dt;

    // zone: colour of the land, the haze, what stands beside the line
    const zone = zoneIndex(this.dist);
    if (zone !== this.lastZone) {
      this.lastZone = zone;
      if (this.dist > 1 && this.phase === "run") {
        this.ctx.setHint(L("Nu: ", "Now: ") + L(ZONES[zone].sv, ZONES[zone].en));
        this.audio.whistle();
      }
      this.renderHud();
    }
    const zc = ZONES[zone];
    this.groundMat.color.lerp(this.tmpColor.setHex(zc.ground), 1 - Math.exp(-1.2 * dt));
    this.fog.color.lerp(this.tmpColor.setHex(zc.fog), 1 - Math.exp(-1.2 * dt));

    // the world slides past
    const travelled = this.dist;
    for (const s of this.scenery) {
      const z = ((s.z0 + travelled) % s.span + s.span) % s.span - (s.span - 40);
      s.obj.position.z = z;
      // each stretch of line shows its own things: a piece changes over when it comes round again,
      // far ahead in the haze
      if (z < s.lastZ - 100) s.obj.visible = s.zone === zone;
      s.lastZ = z;
    }
    const off = travelled % 1.2;
    for (let i = 0; i < 260; i++) {
      this.dummy.position.set(0, 0.36, 22 - i * 1.2 + off);
      this.dummy.updateMatrix();
      this.sleepers.setMatrixAt(i, this.dummy.matrix);
    }
    this.sleepers.instanceMatrix.needsUpdate = true;
    for (const c of this.train.children) if (c.userData.wheel) c.rotation.x -= (speed / 0.62) * dt;
    this.train.position.y = Math.sin(this.time * 9) * 0.03 * (speed / TRAIN_SPEED);
    this.smoke.forEach((p, i) => {
      const life = (this.time * 0.5 + i / this.smoke.length) % 1;
      // (drifts off to one side so it never hangs between the player and the robots)
      p.position.set(-life * 9 + Math.sin(i * 2.1) * life, 5.6 + life * 6, -20.2 + life * (6 + speed * 1.2));
      p.scale.setScalar(0.5 + life * 1.8);
      (p.material as THREE.MeshStandardMaterial).opacity = 0.42 * (1 - life);
    });

    if (this.phase === "run") {
      while (this.nextSpawn < this.schedule.length && this.schedule[this.nextSpawn].at <= this.dist) this.spawn(this.schedule[this.nextSpawn++]);
      if (this.dist >= TOTAL_M) this.finish(true);
    }

    this.updateEnemies(dt, speed);
    this.updateBolts(dt);
    this.updateBall(dt);
    this.updateGun(dt);

    if (this.blastTimer > 0) {
      this.blastTimer -= dt;
      const k = 1 - Math.max(0, this.blastTimer) / 0.45;
      this.blast.scale.setScalar(this.blastRadius * (0.25 + 0.75 * k));
      (this.blast.material as THREE.MeshBasicMaterial).opacity = 0.6 * (1 - k);
      if (this.blastTimer <= 0) this.blast.visible = false;
    }

    // the view from above the last wagon, leaning a little into where the action is
    let lookX = 0;
    let n = 0;
    for (const e of this.enemies) {
      if (e.alive && e.pos.z > -150 && e.pos.z < 0) {
        lookX += e.pos.x;
        n++;
      }
    }
    lookX = n ? Math.max(-9, Math.min(9, (lookX / n) * 0.35)) : 0;
    this.camLook += (lookX - this.camLook) * (1 - Math.exp(-1.6 * dt));
    this.camera.position.set(this.camLook * 0.25, 10.5, 15.5);
    this.camera.lookAt(this.camLook, 5.2, -46);
  }

  private camLook = 0;
  private readonly tmpColor = new THREE.Color();

  private updateEnemies(dt: number, speed: number): void {
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      e.age += dt;
      if (!e.alive) {
        // falls behind, tumbling
        e.dying -= dt;
        e.pos.z += speed * dt * 0.8;
        e.pos.y -= dt * (e.kind === "drone" ? 9 : 2);
        e.group.rotation.x += dt * 2.2;
        e.group.rotation.z += dt * 1.4;
        e.group.scale.setScalar(Math.max(0.01, e.dying / 0.9));
        e.group.position.copy(e.pos);
        if (e.dying <= 0) {
          this.scene.remove(e.group);
          disposeObject3D(e.group);
          this.enemies.splice(i, 1);
        }
        continue;
      }
      if (e.kind === "tower") {
        // stands by the line: the train comes to it and leaves it behind
        e.pos.z += speed * dt;
        if (e.pos.z > -100 && e.fireIn > 50) e.fireIn = this.kids ? 3.4 : 2.4;
        if (e.pos.z > 26) {
          this.scene.remove(e.group);
          disposeObject3D(e.group);
          this.enemies.splice(i, 1);
          continue;
        }
      } else {
        // keeps pace with the train, closing in on its station beside it
        const k = 1 - Math.exp(-(e.kind === "boss" ? 0.35 : 0.5) * dt);
        e.pos.lerp(e.station, k);
        if (e.kind === "drone") {
          e.pos.y += Math.sin(e.age * 1.7 + i) * 0.02;
          e.pos.x += Math.cos(e.age * 0.9 + i * 2) * 0.03;
          e.group.rotation.z = Math.sin(e.age * 1.3) * 0.15;
          for (const c of e.group.children) if (c.userData.rotor) c.rotation.y += dt * 40;
        } else if (e.kind === "walker") {
          const stride = Math.sin(e.age * 3.2);
          e.legs[0].rotation.x = stride * 0.5;
          e.legs[1].rotation.x = -stride * 0.5;
          e.group.position.y = Math.abs(Math.cos(e.age * 3.2)) * 0.5;
        } else {
          for (const c of e.group.children) if (c.userData.fist) c.position.y = 17 + Math.sin(e.age * 1.4 + (c.userData.fist as number)) * 2.5;
        }
      }
      e.group.position.x = e.pos.x;
      e.group.position.z = e.pos.z;
      if (e.kind !== "walker") e.group.position.y = e.pos.y;
      // face the train
      e.group.rotation.y = e.kind === "boss" ? 0 : Math.atan2(-e.pos.x, -(e.pos.z + 6));

      // the eye glows before a shot: that is the warning
      if (this.phase !== "run") continue;
      e.fireIn -= dt;
      const warn = 1.5;
      if (e.fireIn <= warn && e.charge === 0 && e.fireIn > 0) e.charge = 0.001;
      if (e.charge > 0) {
        e.charge = Math.min(1, 1 - e.fireIn / warn);
        e.eye.scale.setScalar(1 + e.charge * 1.4);
        (e.eye.material as THREE.MeshBasicMaterial).color.setRGB(1, 0.25 + e.charge * 0.75, 0.2 + e.charge * 0.6);
      }
      if (e.fireIn <= 0) {
        this.fire(e);
        e.charge = 0;
        e.eye.scale.setScalar(1);
        (e.eye.material as THREE.MeshBasicMaterial).color.setHex(0xff3b2f);
        e.fireIn = e.kind === "tower" ? 4.2 : e.kind === "boss" ? 8 : e.kind === "walker" ? 9 : this.kids ? 14 : 11;
      }
    }
  }

  private updateBolts(dt: number): void {
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      b.life += dt;
      b.pos.addScaledVector(b.vel, dt);
      b.mesh.position.copy(b.pos);
      b.mesh.scale.setScalar(1 + Math.sin(b.life * 30) * 0.2);
      const toTrain = Math.hypot(b.pos.x, b.pos.z + 6);
      // the train's own gun gets some of them
      if (!b.checked && toTrain < 30) {
        b.checked = true;
        if (this.rnd() < (this.kids ? 0.6 : 0.35)) {
          this.showTracer(b.pos);
          this.impacts.burst(b.pos);
          this.scene.remove(b.mesh);
          this.bolts.splice(i, 1);
          continue;
        }
      }
      if (toTrain < 3.2 || b.pos.y < 0.4 || b.life > 12) {
        if (toTrain < 3.2 && this.phase === "run") this.hitTrain(b.pos);
        this.scene.remove(b.mesh);
        this.bolts.splice(i, 1);
      }
    }
  }

  private updateBall(dt: number): void {
    if (!this.ballActive) return;
    this.ballLife += dt;
    const target = this.ballTarget && this.ballTarget.alive ? this.ballTarget : null;
    if (target) {
      // steer towards the robot the shot pointed at
      const to = this.aimPoint(target, this.tmp).sub(this.ball.position);
      const d = to.length();
      const speed = this.ballVel.length();
      to.normalize().multiplyScalar(speed);
      this.ballVel.lerp(to, 1 - Math.exp(-5.5 * dt));
      this.ballVel.setLength(speed);
      if (d < 2.5 + target.radius * 0.6) {
        this.explode(this.ball.position.clone());
        return;
      }
    } else {
      this.ballVel.y -= 9.81 * 0.7 * dt;
    }
    this.ball.position.addScaledVector(this.ballVel, dt);
    if (this.ball.position.y < 0.5 || this.ballLife > 4.5 || this.ball.position.z < -420) {
      this.ball.position.y = Math.max(0.5, this.ball.position.y);
      this.explode(this.ball.position.clone());
    }
  }

  /** The little gun on the last wagon: keeps the screen alive and nibbles at whatever is nearest. */
  private updateGun(dt: number): void {
    if (this.tracerTimer > 0) {
      this.tracerTimer -= dt;
      if (this.tracerTimer <= 0) this.tracer.visible = false;
    }
    if (this.phase !== "run") return;
    this.gunIn -= dt;
    if (this.gunIn > 0) return;
    this.gunIn = 0.55;
    let near: RailEnemy | null = null;
    let best = 150;
    for (const e of this.enemies) {
      if (!e.alive || e.kind === "boss") continue;
      const d = Math.hypot(e.pos.x, e.pos.z);
      if (d < best) {
        best = d;
        near = e;
      }
    }
    if (!near) return;
    this.showTracer(this.aimPoint(near, this.tmp));
    near.hp -= 0.012;
    if (near.hp <= 0) this.kill(near, false);
  }

  private showTracer(to: THREE.Vector3): void {
    const from = this.tmp2.set(0, 4.2, 3.2);
    const len = from.distanceTo(to);
    this.tracer.position.copy(from).lerp(to, 0.5);
    this.tracer.scale.set(1, len, 1);
    this.tracer.lookAt(to);
    this.tracer.rotateX(Math.PI / 2);
    this.tracer.visible = true;
    this.tracerTimer = 0.07;
  }

  private renderHud(): void {
    if (!this.hudEl) return;
    const zone = ZONES[zoneIndex(this.dist)];
    const pct = Math.min(100, (this.dist / TOTAL_M) * 100);
    let shields = "";
    for (let i = 0; i < this.hullMax; i++) shields += `<i class="${i < this.hull ? "on" : ""}"></i>`;
    this.hudEl.innerHTML =
      `<div class="rail-hud-zone">${L(zone.sv, zone.en)}</div>` +
      `<div class="rail-hud-bar"><b style="width:${pct.toFixed(1)}%"></b></div>` +
      `<div class="rail-hud-row"><span class="rail-hud-shields">${shields}</span><span class="rail-hud-score">${this.score} ${L("p", "pts")}</span></div>`;
  }

  private hudClock = 0;

  render(renderer: THREE.WebGLRenderer): void {
    this.aaa.ensure(renderer);
    this.hudClock++;
    if (this.hudClock % 20 === 0 && this.phase === "run") this.renderHud();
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
    this.hudEl?.remove();
    this.aaa.dispose();
    this.boltGeo.dispose();
    this.boltMat.dispose();
    disposeObject3D(this.scene);
  }
}
