// Trädgårdskriget: three stone paths, seen from the top of the garden wall. The rules (gardenWar.ts) let the world
// wait for the player: a ball down one of the paths, a bang, and then everybody takes one step.
import * as THREE from "three";
import { L, onLocaleChange } from "../../i18n/index";
import type { GameAudio } from "../../core/audio";
import type { BallReadyEvent, ShotEvent } from "../../core/events";
import { simulateCarry } from "../../physics/golfBall";
import { launchFromShot } from "../../physics/launch";
import { createHorizonCylinder, loadArenaTexture } from "../arena/proArenaAssets";
import { AaaFxSystem, CameraShake, createAaaSceneHandle } from "../shared/aaaVisuals";
import { groundUnderPointer, type ClickSpot } from "../shared/clickPoint";
import { castShadows, Kit, weld } from "../shared/figureKit";
import { BallTrail, createGolfBall, createReadyRing, disposeObject3D } from "../shared/golfBallMesh";
import { getStoneCourtyardTextures } from "../shared/proceduralTextures";
import type { GameMode, ModeContext } from "../types";
import { buildBomb, buildBoss, buildFriend, type BossModel } from "./garden/cast";
import { buildCartoonZombie as buildZombie } from "./garden/cartoonZombie";
import { GardenHud } from "./garden/hud";
import { BOSS_NAMES, LOOKS, type BossKind } from "./garden/levels";
import { Fireworks, GardenSky } from "./garden/sky";
import { modelZombies, shamble, zombieLimbs, type ZombieLimbs } from "./garden/zombie";
import { getParty } from "../../core/party";
import { playerAssistLevel } from "../fantasy/course/roundSetup";
import { GardenWar, laneOf, LANES, quotaOf, ROWS, rowOf, type Foe, type Gift, type ShotNews, type WarKind } from "./gardenWar";
import { kidsResult, kidsScreenOf } from "../../ui/kidsResult";

const LANE_W = 9.2;
const STEP = 5.4;
const WALL_H = 2.4;
const TEE = new THREE.Vector3(0, WALL_H + 0.24, 1.7);
const BACK_Z = -4 - ROWS * STEP;
const KEEP = "swingworld.tradgardskriget";
/** Up to forty at once over the levels, seen from a distance: modelled a little coarser. */
const GRAIN = 1.4;
const BOSSES: readonly BossKind[] = ["golfer", "mushroom", "snail", "pumpkin", "bee", "gnome", "caterpillar", "snowman", "mower", "king"];
const HATS = ["moss", "cap", "flowerpot", "horns", "witch", "beanie"] as const;
const CLOTHES = [0x3f6fb0, 0x9a4634, 0x5a6a3a, 0x6a4a8a];

const laneX = (lane: number) => (lane - (LANES - 1) / 2) * LANE_W;
const rowZ = (row: number) => -3.2 - row * STEP;

type Phase = "ready" | "flight" | "blast";
type Walker = { foe: Foe; group: THREE.Group; limbs: ZombieLimbs; phase: number; aside: number; rise: number; scale: number };
type Flyer = { obj: THREE.Object3D; vel: THREE.Vector3; spin: THREE.Vector3; age: number };
type Beam = { mesh: THREE.Mesh; age: number };

export class GardenWarMode implements GameMode {
  readonly id = "tradgardskriget" as const;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 700);
  war = new GardenWar();
  phase: Phase = "ready";
  lastShot: ShotNews | null = null;

  private readonly audio: GameAudio;
  private readonly ctx: ModeContext;
  private readonly aaa = createAaaSceneHandle(this.scene, "stadium-day");
  private readonly fx = new AaaFxSystem();
  private readonly shake = new CameraShake();
  private readonly fireworks = new Fireworks();
  private readonly hud = new GardenHud();
  private readonly sky: GardenSky;
  private readonly ball = new THREE.Group();
  private readonly ring = createReadyRing();
  private readonly trail = new BallTrail();
  private readonly walkers = new Map<number, Walker>();
  private readonly gifts = new Map<number, THREE.Group>();
  private readonly flyers: Flyer[] = [];
  private readonly beams: Beam[] = [];
  private readonly moulds = new Map<string, THREE.Group>();
  private readonly crystals: { head: THREE.Object3D; light: THREE.Mesh }[] = [];
  private readonly lamps: THREE.MeshBasicMaterial[] = [];
  private readonly beamMat = new THREE.MeshBasicMaterial({ color: 0x7dffb0, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
  private readonly beamGeo = new THREE.CylinderGeometry(0.22, 0.22, 1, 10).rotateX(Math.PI / 2);
  private boss: { model: BossModel; hurt: number; z: number } | null = null;
  private clock = 0;
  private timer = 0;
  private readonly to = new THREE.Vector3();
  private carry = 0;
  private measured = false;
  private launch = { speed: 0, angle: 0 };
  private bossFell = false;
  private readonly camHome = new THREE.Vector3(0, 19.8, 16.8);
  private readonly unsubLocale: () => void;

  constructor(audio: GameAudio, ctx: ModeContext) {
    this.audio = audio;
    this.ctx = ctx;
    modelZombies(GRAIN);
    this.sky = this.buildWorld();
    this.ball.add(createGolfBall(0.24), new THREE.Mesh(new THREE.SphereGeometry(0.42, 14, 12), new THREE.MeshBasicMaterial({ color: 0xffe27a, transparent: true, opacity: 0.28, depthWrite: false })));
    this.ring.position.set(TEE.x, WALL_H + 0.05, TEE.z);
    this.ring.scale.setScalar(1.5);
    this.scene.add(this.ball, this.ring, this.trail.line, this.fx.group, this.fireworks.points);
    this.fireworks.onBurst = () => this.audio.barrelChainBoom(1);
    this.camera.position.copy(this.camHome);
    this.camera.lookAt(0, 0, -15);
    this.unsubLocale = onLocaleChange(() => this.showLevel());
  }

  // ---------------------------------------------------------------- the garden

  private buildWorld(): GardenSky {
    const scene = this.scene;
    scene.background = new THREE.Color(0x52b6f5);
    scene.fog = new THREE.Fog(0x98dcfa, 110, 320);
    const hemi = new THREE.HemisphereLight(0xeef8ff, 0x4ca832, 1.45);
    const sun = new THREE.DirectionalLight(0xfff2c2, 2.25);
    sun.position.set(26, 40, 16);
    sun.target.position.set(0, 0, -18);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { near: 5, far: 120, left: -34, right: 34, top: 34, bottom: -34 });
    sun.shadow.normalBias = 0.04;
    const street = createHorizonCylinder({ url: "/assets/arenas/gallop-meadow-horizon.webp", radius: 175, height: 100, bottomY: -12, centerZ: -30, repeatX: 2, fallbackColor: 0x8fc4dc, fog: false, rotationY: Math.PI * 0.5 });
    scene.add(hemi, sun, sun.target, street);

    const flat = (w: number, d: number, m: THREE.Material, x: number, y: number, z: number) => {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(w, d), m);
      p.rotation.x = -Math.PI / 2;
      p.position.set(x, y, z);
      p.receiveShadow = true;
      scene.add(p);
      return p;
    };
    const lawn = loadArenaTexture("/assets/arenas/garden-lawn-pro.webp", { repeatX: 26, repeatY: 26 });
    flat(340, 340, new THREE.MeshStandardMaterial({ color: lawn ? 0xafce9b : 0x42b838, ...(lawn ? { map: lawn } : {}), roughness: 0.88 }), 0, 0, -30);

    // the three paths, with a line of light along each side of them
    const stone = getStoneCourtyardTextures();
    const length = ROWS * STEP + 5;
    const slabs = new THREE.MeshStandardMaterial({ color: stone ? 0xdad2c0 : 0xc8beaa, roughness: 0.86 });
    if (stone) {
      slabs.map = stone.map.clone();
      slabs.map.wrapS = slabs.map.wrapT = THREE.RepeatWrapping;
      slabs.map.repeat.set(1, length / 6);
      slabs.map.needsUpdate = true;
    }
    const k = new Kit();
    const masonry = new THREE.Group();
    const rock = k.mat(0xcba679, 0.95);
    const dark = k.mat(0x895749, 0.95);
    for (let lane = 0; lane < LANES; lane++) {
      flat(6, length, slabs, laneX(lane), 0.03, BACK_Z / 2 - 0.5);
      const lamp = new THREE.MeshBasicMaterial({ color: 0xffd76a, transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false });
      this.lamps.push(lamp);
      for (const s of [-1, 1]) {
        k.box(masonry, 0.42, 0.34, length, rock, [laneX(lane) + s * 3.15, 0.15, BACK_Z / 2 - 0.5]);
        flat(0.6, length - 1, lamp, laneX(lane) + s * 2.6, 0.06, BACK_Z / 2 - 0.5);
      }
    }

    // the garden wall one stands on, with a crystal over each path
    const wide = LANES * LANE_W + 12;
    k.box(masonry, wide, WALL_H, 9, rock, [0, WALL_H / 2, 3.6]);
    k.box(masonry, wide + 0.5, 0.3, 0.7, dark, [0, WALL_H, -0.8]);
    for (let i = 0; i < 16; i++) {
      const x = -wide / 2 + 1.2 + (i * (wide - 2.4)) / 15;
      if (Math.abs(x - laneX(Math.round(x / LANE_W) + 1)) < 1.5) continue;
      k.box(masonry, 1.35, 0.85, 0.75, i % 2 ? rock : dark, [x, WALL_H + 0.5, -0.75]);
    }
    const top = slabs.clone();
    if (stone && slabs.map) {
      top.map = slabs.map.clone();
      top.map.repeat.set(wide / 6, 1.4);
      top.map.needsUpdate = true;
    }
    flat(wide, 8.6, top, 0, WALL_H + 0.02, 3.8);
    for (let row = 0; row < 3; row++) for (let i = 0; i < 24; i++) k.box(masonry, 1.5, 0.66, 0.12, (i * 7 + row * 3) % 5 < 2 ? dark : rock, [-wide / 2 + 0.9 + i * 1.64 + (row % 2) * 0.7, 0.45 + row * 0.75, -0.93]);
    // and the far one, with a gate for each path
    const far = BACK_Z - 2.4;
    k.box(masonry, wide + 34, 6.4, 2.4, rock, [0, 3.2, far - 1.6]);
    for (let i = 0; i < 26; i++) k.box(masonry, 1.3, 1.0, 1.2, i % 2 ? rock : dark, [-(wide + 32) / 2 + i * 2.8, 6.8, far - 0.9]);
    const cream = k.mat(0xffdfa1);
    const brass = k.mat(0xe69836,.38,.35);
    const jade = k.mat(0x14614b);
    const lime = k.mat(0x72ae37);
    const rose = k.mat(0xf64e70);
    const bloom = k.mat(0xffacbf);
    const water = k.mat(0x37bfc5,.24,.1,.18);
    const spray = k.mat(0xacfaff,.25,0,.4);
    const bud = new THREE.IcosahedronGeometry(1,0);
    // Rose garlands on the actual hedges, clear of the active lanes.
    for (const x of [-1.5,-.5,.5,1.5]) {
      for (let i=0;i<13;i++) {
        const z=-3.6-i*3;
        const cx=x*LANE_W+.28*Math.sin(i*3.6);
        k.add(masonry,bud,jade,[cx,1.12,z],[.76,.52,.92]);
        for (let j=0;j<5;j++) {
          const a=j*2.4+i;
          k.add(masonry,bud,[rose,bloom,cream][(i+j)%3],
            [cx+.39*Math.cos(a),1.58+.1*Math.sin(j),z+.53*Math.sin(a)],.23);
        }
      }
    }
    for (const sign of [-1,1]) {
      const x=sign*18.6;
      // Twin stepped fountains. The jets are baked into the static batch.
      for (const z of [-17,-32]) {
        k.tube(masonry,3.55,3.7,.64,cream,[x,.32,z]);
        k.tube(masonry,3.22,3.22,.14,water,[x,.61,z]);
        k.tube(masonry,.38,1.03,2,brass,[x,1.52,z]);
        k.tube(masonry,1.63,.65,.6,cream,[x,2.4,z]);
        k.tube(masonry,1.46,1.46,.12,water,[x,2.69,z]);
        k.add(masonry,bud,spray,[x,3,z],[.3,.86,.3]);
        for(let j=0;j<8;j++){
          const a=j*Math.PI/4;
          for(let n=0;n<12;n++){
            const t=n/11, r=.14+2.25*t;
            k.add(masonry,bud,spray,[x+r*Math.cos(a),3+3*t-5.3*t*t,z+r*Math.sin(a)],[.09,.15+.17*t,.09]);
          }
        }
      }
      for(const z of [-9,-24,-39]){
        k.tube(masonry,.29,.51,3.6,dark,[x,1.8,z]);
        for(let i=0;i<7;i++){
          const a=i*2.4;
          k.add(masonry,new THREE.IcosahedronGeometry(1,1),i%3 ? bloom : rose,
            [x+1.6*Math.cos(a),3.7+i*.36,z+1.55*Math.sin(a)],[1.84,1.51,1.77]);
        }
        for(const offset of [-3,3]) {
          k.tube(masonry,.2,1.35,5,jade,[x+offset,2.5,z]);
          k.tube(masonry,.04,1.07,3.7,lime,[x+offset,4,z]);
        }
      }
    }
    for (let lane = 0; lane < LANES; lane++) {
      const x = laneX(lane);
      const hole = k.mat(0x442236, 1);
      const silk = [rose,brass,water][lane];
      for(let j=0;j<15;j++){
        const a=(j+.5)*Math.PI/15;
        k.box(masonry,j===7 ? 1.1 : .86,.58,.82,j===7 ? brass : j%2 ? cream : rock,
          [x+2.67*Math.cos(a),3.4+2.67*Math.sin(a),far+.04],[0,0,a]);
      }
      for (const side of [-1,1]) {
        const cx=x+side*2.68;
        for(let j=0;j<5;j++) k.box(masonry,.84,.65,.84,j%2 ? cream : rock,[cx,.34+j*.68,far+.05]);
        k.box(masonry,1.16,.27,1,brass,[cx,3.35,far+.08]);
        k.box(masonry,1.26,2.7,.16,silk,[x+side*3.82,5.13,far-.13]);
        k.box(masonry,.61,.61,.17,cream,[x+side*3.82,4.84,far],[0,0,Math.PI/4]);
        for(let j=0;j<7;j++) k.add(masonry,bud,j%2 ? jade : lime,
          [x+side*(4.44-.32*Math.sin(j)),6.53-j*.42,far+.17],.51-j*.035);
      }
      const rim=k.mat(0xffb341,.42,.1,.66);
      k.add(masonry,new THREE.TorusGeometry(2.12,.083,6,24,Math.PI),rim,[x,3.4,far-.12]);
      for(const side of [-1,1]) k.box(masonry,.16,3.4,.15,rim,[x+side*2.12,1.7,far-.12]);
      k.box(masonry, 4.6, 3.4, 0.2, hole, [x, 1.7, far - 0.33]);
      k.tube(masonry, 2.3, 2.3, 0.2, hole, [x, 3.4, far - 0.33], [Math.PI / 2, 0, 0], 24);
      k.add(masonry, new THREE.TorusGeometry(2.5, 0.34, 8, 24, Math.PI), dark, [x, 3.4, far - 0.25]);
      for (const s of [-1, 1]) {
        k.box(masonry, 0.68, 3.4, 0.7, dark, [x + s * 2.5, 1.7, far - 0.25]);
        k.ball(masonry, 0.3, k.mat(0xff9a3a, 0.2, 0, 2), [x + s * 3.5, 3.3, far - 0.1]);
        k.tube(masonry, 0.07, 0.1, 1.1, k.mat(0x2a2e34, 0.5, 0.6), [x + s * 3.5, 2.6, far - 0.15], [0, 0, 0], 8);
      }
    }
    for (const s of [-1, 1]) {
      k.tube(masonry, 3.6, 4.1, 11, rock, [s * (wide / 2 + 2), 5.5, far - 1.8], [0, 0, 0], 20);
      k.tube(masonry, 4.2, 3.8, 1.2, dark, [s * (wide / 2 + 2), 11.2, far - 1.8], [0, 0, 0], 20);
      k.add(masonry, new THREE.ConeGeometry(4.3, 5.2, 20), k.mat(0x3c4a5e, 0.7), [s * (wide / 2 + 2), 14.4, far - 1.8]);
    }
    weld(masonry);
    castShadows(masonry);
    masonry.traverse((o) => (o.receiveShadow = true));
    scene.add(masonry);

    // hedges between the paths and along the sides: a few hundred clumps of leaves, all in one
    const leaf = new THREE.MeshStandardMaterial({ color: 0x369467, roughness: 0.95 });
    const spots: [number, number, number, number][] = [];
    for (const x of [-LANE_W * 1.5, -LANE_W / 2, LANE_W / 2, LANE_W * 1.5]) {
      for (let i = 0; i < 74; i++) {
        const z = -2.6 - (i / 73) * (length - 6);
        spots.push([x + Math.sin(i * 5.1) * 0.42, 0.62 + Math.sin(i * 3.7) * 0.22, z + Math.sin(i * 7.7) * 0.2, 0.82 + Math.sin(i * 2.3) * 0.16]);
      }
    }
    for (let i = 0; i < 70; i++) {
      // bushes and round trees outside
      const s = i % 2 ? 1 : -1;
      spots.push([s * (LANE_W * 1.5 + 11 + ((i * 37) % 23)), 0.8 + (i % 3) * 0.5, 2 - ((i * 13) % 46), 1.5 + (i % 4) * 0.5]);
    }
    const hedge = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), leaf, spots.length);
    const at = new THREE.Object3D();
    const tint = new THREE.Color();
    spots.forEach(([x, y, z, s], i) => {
      at.position.set(x, y, z);
      at.scale.set(s, s * 0.86, s);
      at.rotation.set(i, i * 2, i * 3);
      at.updateMatrix();
      hedge.setMatrixAt(i, at.matrix);
      hedge.setColorAt(i, tint.setHSL(0.27 + Math.sin(i * 1.3) * 0.025, 0.5, 0.62 + Math.sin(i * 2.9) * 0.12));
    });
    hedge.castShadow = hedge.receiveShadow = true;
    scene.add(hedge);

    for (let lane = 0; lane < LANES; lane++) {
      const { group, head } = buildFriend("sunflower");
      group.position.set(laneX(lane), WALL_H + 0.1, -0.6);
      group.rotation.y = Math.PI;
      const light = new THREE.Mesh(new THREE.SphereGeometry(0.85, 18, 12), new THREE.MeshBasicMaterial({ color: 0x4dff9a, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false }));
      light.position.set(0, 1.7, 0);
      group.add(light);
      scene.add(group);
      this.crystals.push({ head, light });
    }
    return new GardenSky({ scene, sun, hemi, street, leaves: [leaf] }, LOOKS[0]);
  }

  private mould(key: string, make: () => THREE.Group): THREE.Group {
    let m = this.moulds.get(key);
    if (!m) this.moulds.set(key, (m = make()));
    return m.clone(true);
  }

  private zombie(f: Foe, risen: boolean): void {
    const n = f.id;
    const build: Record<WarKind, number> = { walker: n % 2 ? 0 : 2, runner: 0, brute: 1 };
    const hat = f.kind === "brute" ? "horns" : f.kind === "runner" ? "beanie" : HATS[(n * 5) % 3];
    const colour = f.kind === "brute" ? 0x5a3f9a : f.kind === "runner" ? 0xb8322c : CLOTHES[n % 4];
    const group = this.mould([build[f.kind], hat, colour].join(), () => buildZombie(hat, colour, build[f.kind], GRAIN));
    const scale = f.kind === "brute" ? 2.15 : f.kind === "runner" ? 1.6 : 1.75;
    // (two on the same flagstones walk side by side)
    const beside = this.war.foes.filter((o) => o !== f && o.lane === f.lane && Math.abs(o.row - f.row) < 0.7).length;
    const aside = beside ? (beside % 2 ? 1.6 : -1.6) : ((n * 7) % 5) * 0.3 - 0.6;
    group.scale.setScalar(scale);
    group.position.set(laneX(f.lane) + aside, 0, risen ? rowZ(f.row) : BACK_Z - 2.6);
    this.scene.add(group);
    this.walkers.set(f.id, { foe: f, group, limbs: zombieLimbs(group), phase: n * 1.7, aside, rise: 0, scale });
  }

  private giftUp(g: Gift): void {
    const group = this.mould("gift-" + g.kind, () => {
      const m = new THREE.Group();
      const icon = buildBomb(g.kind === "bomb" ? "rocket" : "ice");
      icon.scale.setScalar(1.7);
      icon.position.y = 1.7;
      const glow = new THREE.Mesh(new THREE.RingGeometry(1.5, 2.1, 40), new THREE.MeshBasicMaterial({ color: g.kind === "bomb" ? 0xffa53a : 0x5fe4ff, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false }));
      glow.rotation.x = -Math.PI / 2;
      glow.position.y = 0.1;
      m.add(icon, glow);
      return m;
    });
    group.position.set(laneX(g.lane), 0, rowZ(g.row));
    this.scene.add(group);
    this.gifts.set(g.id, group);
    this.audio.sparkle();
  }

  // ---------------------------------------------------------------- the game

  start(): void {
    let level = 1;
    try {
      level = Math.max(1, Math.min(999, Number(JSON.parse(window.localStorage.getItem(KEEP) ?? "{}")?.level) || 1));
    } catch {
      // (nothing kept: from the beginning)
    }
    this.begin(level);
  }

  restart(): void {
    this.begin(1);
  }

  private begin(level: number): void {
    for (const w of this.walkers.values()) this.scene.remove(w.group);
    for (const g of this.gifts.values()) this.scene.remove(g);
    for (const f of this.flyers) this.scene.remove(f.obj);
    if (this.boss) this.scene.remove(this.boss.model.group);
    this.walkers.clear();
    this.gifts.clear();
    this.flyers.length = 0;
    this.boss = null;
    this.bossFell = false;
    this.war = new GardenWar(level);
    this.keep();
    for (const f of this.war.foes) this.zombie(f, true);
    this.sky.setLook(LOOKS[(level - 1) % LOOKS.length], true);
    this.fireworks.clear();
    this.ctx.showResults(false);
    this.ctx.setChoice(null);
    this.ctx.showStats(null);
    this.showLevel();
    this.tee();
    this.ctx.setHint(L("🌻 Välj bana!", "🌻 Pick a lane!"));
  }

  private keep(): void {
    try {
      window.localStorage.setItem(KEEP, JSON.stringify({ level: this.war.level }));
    } catch {
      // (no storage here)
    }
  }

  private bossKind(): BossKind {
    return BOSSES[(this.war.level - 1) % BOSSES.length];
  }

  private showLevel(): void {
    const b = this.war.boss;
    this.hud.level(
      { level: this.war.level, bosses: [this.bossKind()], hearts: b?.full ?? 0 },
      this.war.done, b?.hearts ?? null, quotaOf(this.war.level), Infinity,
    );
  }

  private tee(): void {
    this.phase = "ready";
    this.ball.position.copy(TEE);
    this.ball.visible = this.ring.visible = true;
    this.trail.clear();
  }

  gates(): { ready: boolean; shot: boolean } {
    return { ready: this.phase === "ready", shot: this.phase === "ready" };
  }

  onBallReady(_event: BallReadyEvent): void {}
  onImpact(): void {}

  clickTarget(event: PointerEvent): ClickSpot | null {
    if (this.phase !== "ready") return null;
    return groundUnderPointer(event, this.camera, TEE, { ground: 0, reach: 70, scene: this.scene, solids: [...this.walkers.values()].map((w) => w.group) });
  }

  onShot(event: ShotEvent): void {
    if (this.phase !== "ready") return;
    const launch = launchFromShot(event);
    let lane = laneOf(launch.direction);
    let row: number;
    if (event.landAt) {
      lane = Math.max(0, Math.min(LANES - 1, Math.round(event.landAt.x / LANE_W + (LANES - 1) / 2)));
      row = Math.max(0, Math.min(ROWS - 1, (-3.2 - event.landAt.z) / STEP));
      this.carry = Math.hypot(event.landAt.x, event.landAt.z - TEE.z);
    } else {
      this.carry = simulateCarry(launch).carry;
      row = rowOf(this.carry);
    }
    this.measured = Boolean(event.ballSpeedMs && event.ballSpeedMs > 0);
    this.launch = { speed: launch.ballSpeedMs, angle: (launch.launchAngle * 180) / Math.PI };
    if (event.landAt) {
      // played with the mouse: the ball comes down on the spot that was clicked, and only a foe within its hit radius falls
      this.lastShot = this.war.shootAt(event.landAt.x, event.landAt.z, playerAssistLevel(getParty().shooter) >= 3 ? 5.5 : 4);
      this.to.set(event.landAt.x, 0.4, event.landAt.z);
    } else {
      this.lastShot = this.war.shoot(lane, row);
      this.to.set(laneX(this.lastShot.lane), 0.4, rowZ(this.lastShot.row));
    }
    this.timer = 0;
    this.phase = "flight";
    this.ring.visible = false;
    if (this.war.shots === 2) this.ctx.setHint("");
    this.audio.hit(1);
    this.audio.whoosh(0.8);
  }

  private bang(): void {
    const s = this.lastShot!;
    this.phase = "blast";
    this.timer = 0;
    this.ball.visible = false;
    const big = s.gift?.kind === "bomb" || s.bossDown;
    this.fx.spawnShockwave(this.to, s.gift?.kind === "frost" ? 0x7fe9ff : 0xffb04a, big ? 9 : 5.5);
    this.fx.burstSparks(this.to, 0xffd76a, big ? 60 : 34);
    this.fireworks.burst(this.to.x, 1.6, this.to.z, "ball", s.gift?.kind === "frost" ? 0x7fe9ff : 0xff9a3a, big ? 0.75 : 0.42);
    this.shake.kick(big ? 0.9 : 0.42);
    this.audio.explode();
    if (big) this.audio.tnt();
    if (s.gift) {
      const g = this.gifts.get(s.gift.id);
      if (g) this.scene.remove(g);
      this.gifts.delete(s.gift.id);
      if (s.gift.kind === "bomb") for (let r = 0; r < ROWS; r++) this.fx.spawnShockwave(new THREE.Vector3(this.to.x, 0.3, rowZ(r)), 0xff7a2a, 3.4);
      else {
        this.audio.glassTinkle(1);
        this.hud.call(L("Fruset!", "Frozen!"), L("De står still i fyra slag", "They stand still for four swings"));
      }
    }
    for (const f of s.gone) this.send(f, this.to, big ? 1.5 : 1.1);
    for (const f of s.sparked) {
      const w = this.walkers.get(f.id);
      if (w) this.ray(this.to, w.group.position, 0xffd76a);
      this.send(f, w ? w.group.position.clone().add(new THREE.Vector3(0, 0, 1)) : this.to, 0.9);
    }
    for (const f of s.hurt) this.walkers.get(f.id)?.group.rotation.set(-0.35, 0, 0);
    if (this.boss) {
      this.boss.hurt = 1;
      const p = this.boss.model.group.position;
      if (Math.hypot(p.x - this.to.x, p.z - this.to.z) > 4) this.ray(this.to, p, 0xffd76a);
      this.fx.burstSparks(p.clone().setY(3), 0xff6a4a, 30);
      this.audio.coreHit();
      if (s.bossDown) this.bossGoes();
    }
    this.bossFell = s.bossDown;
    const n = s.gone.length + s.sparked.length;
    if (n >= 4 && !s.bossDown) this.audio.cheer();
    this.ctx.showStats({
      shotLabel: L("Nivå ", "Level ") + this.war.level + L(" · Slag ", " · Shot ") + this.war.shots,
      measured: this.measured,
      distanceM: Math.round(this.carry * 10) / 10,
      ballSpeedMs: this.launch.speed,
      launchAngleDeg: this.launch.angle,
      scoreLabel: L("Zombier", "Zombies"),
      scoreValue: String(n),
    });
    kidsResult(n > 0 || s.bossHit || s.bossDown ? "hit" : "miss", kidsScreenOf(this.to, this.camera));
    if (n === 0 && s.bossHit) this.ctx.reward?.({ hit: true });
    this.showLevel();
  }

  private bossGoes(): void {
    const g = this.boss!.model.group;
    this.flyers.push({ obj: g, vel: new THREE.Vector3(3, 17, -13), spin: new THREE.Vector3(-4, 2, 3), age: 0 });
    this.boss = null;
    for (let i = 0; i < 7; i++) this.fireworks.rocket(laneX(i % 3) + (i - 3) * 1.4, BACK_Z + 4 + (i % 4) * 4, 13 + (i % 3) * 4);
    this.audio.podiumFanfare();
    this.audio.cheer();
  }

  /** Off he flies, in a high curve, away from where it went bang. */
  private send(f: Foe, from: THREE.Vector3, power: number): void {
    const w = this.walkers.get(f.id);
    if (!w) return;
    this.walkers.delete(f.id);
    const p = w.group.position;
    const dx = p.x - from.x;
    const dz = p.z - from.z;
    const l = Math.max(0.6, Math.hypot(dx, dz));
    this.flyers.push({
      obj: w.group,
      vel: new THREE.Vector3((dx / l) * 6 + Math.sin(f.id) * 3, 11 + (f.id % 4) * 1.6, (dz / l) * 5 - 6).multiplyScalar(power),
      spin: new THREE.Vector3(-5 - (f.id % 3) * 2, Math.sin(f.id * 2) * 5, Math.cos(f.id * 3) * 6),
      age: 0,
    });
  }

  private ray(from: THREE.Vector3, to: THREE.Vector3, color: number): void {
    const m = new THREE.Mesh(this.beamGeo, this.beamMat.clone());
    (m.material as THREE.MeshBasicMaterial).color.setHex(color);
    const a = from.clone().setY(Math.max(1.4, from.y));
    const b = to.clone().setY(1.6);
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.lookAt(b);
    m.scale.set(1, 1, a.distanceTo(b));
    this.scene.add(m);
    this.beams.push({ mesh: m, age: 0 });
  }

  /** The ball is dealt with: now it is the zombies' turn, and the next ball is on its tee at once. */
  private stepOn(): void {
    const news = this.war.step(this.bossFell);
    this.bossFell = false;
    for (const f of news.zapped) {
      const w = this.walkers.get(f.id);
      if (!w) continue;
      const from = new THREE.Vector3(laneX(f.lane), WALL_H + 2, -0.6);
      this.ray(from, w.group.position, 0x6bffac);
      this.fx.burstSparks(w.group.position.clone().setY(1.6), 0x6bffac, 24);
      this.send(f, new THREE.Vector3(w.group.position.x, 0, 0), 1.25);
    }
    if (news.zapped.length) this.audio.zap();
    for (const f of news.came) this.zombie(f, false);
    if (news.gift) this.giftUp(news.gift);
    if (news.bossCame) {
      const kind = this.bossKind();
      const model = buildBoss(kind);
      model.group.scale.setScalar(1.25);
      model.group.position.set(laneX(1), 0, BACK_Z - 1);
      this.scene.add(model.group);
      this.boss = { model, hurt: 0, z: BACK_Z - 1 };
      this.hud.call(L(BOSS_NAMES[kind].sv, BOSS_NAMES[kind].en), L("Varje boll träffar", "Every ball hits"), "boss");
      this.audio.trexRoar();
      this.shake.kick(0.6);
    }
    if (news.level) {
      this.keep();
      this.sky.setLook(LOOKS[(news.level - 1) % LOOKS.length]);
      this.hud.call(L("Nivå ", "Level ") + news.level);
    }
    this.showLevel();
    this.tee();
  }

  update(dt: number): void {
    const step = Math.min(dt, 0.05);
    this.clock += step;
    this.timer += step;
    if (this.phase === "flight") {
      const long = 0.6 + Math.abs(this.to.z) * 0.012;
      const p = Math.min(1, this.timer / long);
      this.ball.position.lerpVectors(TEE, this.to, p);
      this.ball.position.y += Math.sin(p * Math.PI) * (4.5 + Math.abs(this.to.z) * 0.12);
      this.trail.push(this.ball.position.x, this.ball.position.y, this.ball.position.z);
      if (p >= 1) this.bang();
    } else if (this.phase === "blast" && this.timer > (this.bossFell ? 1.5 : 0.55)) this.stepOn();

    const frozen = this.war.frost > 0;
    for (const w of this.walkers.values()) {
      const g = w.group;
      const z = rowZ(w.foe.row);
      const far = z - g.position.z;
      const go = Math.min(Math.abs(far), step * (Math.abs(far) > STEP * 1.4 ? 9 : 5.2));
      g.position.z += Math.sign(far) * go;
      const walking = Math.abs(far) > 0.05;
      const knocking = w.foe.row < 0.3 && !walking;
      if (!frozen || walking) shamble(w.limbs, this.clock * (walking ? 8 : knocking ? 6 : 1.6) + w.phase, walking ? 1 : 0);
      g.rotation.x += (0 - g.rotation.x) * Math.min(1, step * 5);
      g.rotation.z = frozen ? 0 : Math.sin(this.clock * (walking ? 8 : 1.2) + w.phase) * (walking ? 0.06 : 0.03);
      if (knocking) g.position.y = Math.abs(Math.sin(this.clock * 5 + w.phase)) * 0.14;
    }
    if (this.boss && this.war.boss) {
      const b = this.boss;
      const z = rowZ(this.war.boss.row);
      b.z += Math.sign(z - b.z) * Math.min(Math.abs(z - b.z), step * 6);
      b.hurt = Math.max(0, b.hurt - step * 1.4);
      b.model.group.position.set(laneX(1), 0, b.z);
      b.model.animate(this.clock, b.hurt);
    }
    for (const g of this.gifts.values()) {
      g.children[0].rotation.y = this.clock * 1.4;
      g.children[0].position.y = 1.8 + Math.sin(this.clock * 2.4) * 0.22;
    }
    for (let i = this.flyers.length - 1; i >= 0; i--) {
      const f = this.flyers[i];
      f.age += step;
      f.vel.y -= 24 * step;
      f.obj.position.addScaledVector(f.vel, step);
      f.obj.rotation.x += f.spin.x * step;
      f.obj.rotation.y += f.spin.y * step;
      f.obj.rotation.z += f.spin.z * step;
      if (f.obj.position.y < 0.3 && f.vel.y < 0) {
        f.vel.set(f.vel.x * 0.6, -f.vel.y * 0.4, f.vel.z * 0.6);
        f.obj.position.y = 0.3;
      }
      if (f.age > 1.3) f.obj.scale.multiplyScalar(Math.exp(-10 * step));
      if (f.age < 1.65) continue;
      this.fx.burstSparks(f.obj.position, 0xfff0a0, 5);
      this.scene.remove(f.obj);
      this.flyers.splice(i, 1);
    }
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i];
      b.age += step;
      const m = b.mesh.material as THREE.MeshBasicMaterial;
      m.opacity = Math.max(0, 1 - b.age / 0.35);
      if (b.age < 0.35) continue;
      this.scene.remove(b.mesh);
      m.dispose();
      this.beams.splice(i, 1);
    }

    // the path that is worth most glows, and a crystal that has fired is dim until it is ready again
    const best = this.phase === "ready" ? this.war.bestLane() : -1;
    this.lamps.forEach((m, i) => (m.opacity += ((i === best ? 0.62 + Math.sin(this.clock * 3.2) * 0.2 : 0.06) - m.opacity) * Math.min(1, step * 5)));
    this.crystals.forEach((c, i) => {
      const ready = this.war.crystals[i] === 0;
      const m = c.light.material as THREE.MeshBasicMaterial;
      m.opacity += ((ready ? 0.24 + Math.sin(this.clock * 2 + i) * 0.06 : 0) - m.opacity) * Math.min(1, step * 4);
      c.head.rotation.y = Math.sin(this.clock * 0.6 + i) * 0.4;
    });
    this.ring.rotation.y = this.clock;
    this.fx.update(step);
    this.sky.update(step);
    this.fireworks.update(step);
    this.camera.position.copy(this.camHome).add(this.shake.update(step));
  }

  render(renderer: THREE.WebGLRenderer): void {
    this.aaa.ensure(renderer);
    this.sky.beforeRender();
    renderer.render(this.scene, this.camera);
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(1, height);
    // (all three paths are in the picture on a narrow screen too)
    this.camera.fov = Math.min(75, this.camera.aspect > 1.6 ? 40 : (Math.atan(Math.tan((40 * Math.PI) / 360) * (1.6 / this.camera.aspect)) * 360) / Math.PI);
    this.camera.updateProjectionMatrix();
  }

  dispose(): void {
    this.unsubLocale();
    this.hud.dispose();
    this.sky.dispose();
    this.fireworks.dispose();
    this.fx.dispose();
    this.aaa.dispose();
    this.beamGeo.dispose();
    this.beamMat.dispose();
    this.ctx.showStats(null);
    this.ctx.setHint("");
    for (const m of this.moulds.values()) disposeObject3D(m);
    disposeObject3D(this.scene);
  }
}
