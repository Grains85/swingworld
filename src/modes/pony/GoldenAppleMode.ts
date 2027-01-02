import * as THREE from "three";
import { L } from "../../i18n/index";
import { AaaFxSystem } from "../shared/aaaVisuals";
import { buildCosyLandscape, applyCosyAtmosphere, buildCosyFraming, buildCosyGround, buildCosyWoodland, cosyRender, rectOutside, scatterCosyDetails } from "./forest/cosyKit";
import { getRusticWoodTextures } from "../shared/proceduralTextures";
import { buildFlowerPlanterBox, buildOrchardCrateCluster, buildOrganicDeciduousTree, buildPennantGarland, buildWildflowerMeadow } from "./ponyScenery";
import type { HorseAssets } from "../../core/assets";
import type { GameAudio } from "../../core/audio";
import type { BallReadyEvent, ShotEvent } from "../../core/events";
import { clamp } from "../../core/events";
import { createBallState, stepBall, type BallState } from "../../physics/golfBall";
import { launchFromShot } from "../../physics/launch";
import { planToRest, type RollToRest } from "../../physics/clickShot";
import { clampAlongShot, groundUnderPointer, type ClickSpot } from "../shared/clickPoint";
import {
  BallTrail,
  createGolfBall,
  createGolfTee,
  createReadyRing,
  createTeeMat,
  disposeObject3D,
} from "../shared/golfBallMesh";
import type { GameMode, ModeContext } from "../types";
import { HorseActor } from "./HorseActor";
import { kidsResult, kidsScreenOf } from "../../ui/kidsResult";

type Phase = "ready" | "flight" | "trotting" | "munch" | "return";

type TargetKind = "tree" | "hay" | "ring";

type OrchardTarget = {
  group: THREE.Group;
  kind: TargetKind;
  label: string;
  pos: THREE.Vector3;
  radius: number;
  shakeTimer: number;
  ringMesh?: THREE.Mesh;
};

type DroppedTreat = {
  mesh: THREE.Group;
  vel: THREE.Vector3;
  kind: "apple" | "carrot" | "star";
};

type HeartParticle = {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
};

const TEE_POS = new THREE.Vector3(0, 0, 8);
const HOME_POS = new THREE.Vector3(-1.9, 0, 7.6);

export class GoldenAppleMode implements GameMode {
  readonly id = "guldapplejakt" as const;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(52, 1, 0.1, 650);
  private readonly fx = new AaaFxSystem(90);

  private readonly assets: HorseAssets;
  private readonly audio: GameAudio;
  private readonly ctx: ModeContext;
  private readonly ball = createGolfBall(0.095);
  private readonly tee = createGolfTee(0.11);
  private readonly teeMat = createTeeMat(0.45, 0x26753d);
  private readonly readyRing = createReadyRing(0xffd23f, 0.34);
  private readonly trail = new BallTrail(0xffdf6b, 85, 0.14);

  private horse: HorseActor | null = null;
  private buddy: HorseActor | null = null;
  private targets: OrchardTarget[] = [];
  private treats: DroppedTreat[] = [];
  private hearts: HeartParticle[] = [];
  private ballState: BallState | null = null;
  private roll: RollToRest | null = null;

  phase: Phase = "ready";
  shots = 0;
  treasures = 0;
  goldenApples = 0;

  private clock = 0;
  private flightTimer = 0;
  private munchTimer = 0;
  private munchSpot = new THREE.Vector3();
  lastTarget: string | null = null;
  private readonly camLook = new THREE.Vector3(0, 1.4, -12);

  private readonly inDay: boolean;
  private readonly snackSpot = new THREE.Vector3();
  private readonly muzzle = new THREE.Vector3();
  private readonly detailEye = new THREE.Vector3();
  private readonly detailLook = new THREE.Vector3();
  private snack?: DroppedTreat;

  constructor(assets: HorseAssets, audio: GameAudio, ctx: ModeContext, inDay = false) {
    this.inDay = inDay;
    this.assets = assets;
    this.audio = audio;
    this.ctx = ctx;
    this.buildOrchard();
    // Shared cosy horse look from Horse Forest Walk: woodland frame, bushes, flower clumps and animals.
    {
      const wood = buildCosyWoodland({
        seed: 167,
        minX: -150,
        maxX: 150,
        minZ: -220,
        maxZ: 60,
        spacing: 6.4,
        keepOut: (x, z) => (x > -26 && x < 26 && z > -56 && z < 22),
        animals: [{ kind: "rabbit", x: -24, z: 4, faceYaw: 1.2 }, { kind: "deer", x: 30, z: -40, faceYaw: -1.8 }],
      });
      this.scene.add(wood.group);
      this.scene.add(
        scatterCosyDetails({
          seed: 217,
          count: 120,
          area: { minX: -60, maxX: 60, minZ: -130, maxZ: 30 },
          keepOut: (x, z) => (x > -26 && x < 26 && z > -56 && z < 22),
        }),
      );
      applyCosyAtmosphere(this.scene, { fogNear: 120, fogFar: 420 });
    this.scene.add(buildCosyFraming({ seed: 305, camX: 0, camZ: 14.4, side: 11, fenceReturns: false, hay: true }));
    // Structural cosy landscape shared with Hopptavling: side banks, wooded hillside, foreground trees and canopy.
    this.scene.add(buildCosyLandscape({ seed: 514, camZ: 14.4, sideX: 30 }).group);
    }
  }

  private buildOrchard(): void {
    this.scene.background = new THREE.Color(0x80ccf9);

    this.scene.add(new THREE.HemisphereLight(0xfffdf2, 0x4f913d, 1.25));
    const sun = new THREE.DirectionalLight(0xfff0c8, 1.55);
    sun.position.set(18, 30, 16);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0005;
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 110;
    const d = 42;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    this.scene.add(sun);
    this.scene.add(this.fx.group);

    // Sunlit photorealistic orchard pasture
    const grass = buildCosyGround({ size: 420, centerZ: -30, y: -0.004, segments: 170, hills: { flat: rectOutside(-60, 60, -170, 40), amplitude: 4.6 }, patches: [{ kind: "path", points: [{ x: 0, z: 9 }, { x: -1.5, z: -4 }, { x: 1.5, z: -16 }, { x: 0, z: -30 }], halfWidth: 1.2, feather: 0.8 }] });
    grass.position.set(0, 0, -25);
    grass.receiveShadow = true;
    this.scene.add(grass);

    // Warm wooden orchard fence around perimeter
    const rustic = getRusticWoodTextures();
    const woodMat = new THREE.MeshStandardMaterial({ color: rustic ? 0xe8d5bc : 0x9c6b3b, ...(rustic ? { map: rustic.map, bumpMap: rustic.bumpMap, bumpScale: 0.03 } : {}), roughness: 0.8 });
    for (const side of [-1, 1]) {
      for (let z = 14; z >= -52; z -= 6) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.15, 0.18), woodMat);
        post.position.set(side * 22, 0.58, z);
        this.scene.add(post);
      }
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, 68), woodMat);
      rail.position.set(side * 22, 0.92, -19);
      this.scene.add(rail);
    }

    this.scene.add(
      buildWildflowerMeadow({
        count: 165,
        minX: -21,
        maxX: 21,
        minZ: -44,
        maxZ: 10,
        excludeRect: { minX: -2.2, maxX: 2.2, minZ: 4, maxZ: 11 },
        seed: 91,
      }),
    );

    // Build interactive orchard targets
    const treeSpots: [number, number][] = [
      [-8.5, -9],
      [8.5, -10],
      [-4.2, -20],
      [4.5, -22],
      [0, -31],
      [-11, -26],
      [11, -27],
    ];
    for (const [x, z] of treeSpots) this.addAppleTree(x, z);

    const haySpots: [number, number][] = [
      [-3.5, -7],
      [3.8, -8],
      [0, -15],
      [-7.5, -17],
      [7.8, -18],
    ];
    for (const [x, z] of haySpots) this.addHayBale(x, z);

    const ringSpots: [number, number][] = [
      [0, -6.5],
      [-5.5, -13],
      [5.5, -13.5],
      [0, -24],
    ];
    for (const [x, z] of ringSpots) this.addGoldenRing(x, z);

    // Orchard charm: apple crates, cider barrels, flower planters & festive garlands
    for (const [cx, cz, rot] of [[-12.5, -2.5, 0.45], [12.5, -3.5, -0.5], [-16.5, -16, 0.8], [16.5, -18, -0.7]] as const) {
      const cluster = buildOrchardCrateCluster(Math.abs(Math.round(cx + cz)));
      cluster.position.set(cx, 0, cz);
      cluster.rotation.y = rot;
      this.scene.add(cluster);
    }
    for (let z = 2; z >= -34; z -= 12) {
      for (const side of [-1, 1]) {
        const box = buildFlowerPlanterBox(Math.abs(z) + (side > 0 ? 9 : 3));
        box.position.set(side * 19.8, 0, z);
        box.rotation.y = Math.PI / 2;
        this.scene.add(box);
      }
    }
    this.scene.add(buildPennantGarland(-21, -6, -21, -24, 2.7, 0.45));
    this.scene.add(buildPennantGarland(21, -6, 21, -24, 2.7, 0.45));

    this.teeMat.position.set(TEE_POS.x, 0.015, TEE_POS.z);
    this.readyRing.position.set(TEE_POS.x, 0.03, TEE_POS.z);
    this.tee.position.set(TEE_POS.x, 0.025, TEE_POS.z);
    this.scene.add(this.teeMat, this.readyRing, this.tee, this.ball, this.trail.line);
  }

  private addAppleTree(x: number, z: number): void {
    const seed = Math.abs(Math.round(x * 13 + z * 7)) + 1;
    const { group: g } = buildOrganicDeciduousTree("apple", seed);
    g.position.set(x, 0, z);
    g.scale.setScalar(1.08);
    // Bright midday apple-green crowns instead of the dark realistic foliage.
    const bright = [0x4cc93f, 0x6ad84a, 0x3fb84a];
    let li = 0;
    g.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mm of mats) {
        const sm = mm as THREE.MeshStandardMaterial;
        if (!sm.color) continue;
        const c = sm.color;
        if (c.g > c.r && c.g > c.b && c.g < 0.45) {
          const clone = sm.clone();
          clone.color.setHex(bright[li++ % bright.length]);
          if (clone.map) clone.map = null;
          mesh.material = clone;
        }
      }
    });
    this.scene.add(g);
    this.targets.push({
      group: g,
      kind: "tree",
      get label() { return L("Guldäppelträd", "Golden Apple Tree"); },
      pos: new THREE.Vector3(x, 0, z),
      radius: 3.4,
      shakeTimer: 0,
    });
  }

  private addHayBale(x: number, z: number): void {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const strawTex = getRusticWoodTextures();
    const bale = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95, 0.95, 1.5, 16),
      new THREE.MeshStandardMaterial({
        color: 0xe6be5c,
        ...(strawTex?.bumpMap ? { bumpMap: strawTex.bumpMap, bumpScale: 0.06 } : {}),
        roughness: 0.9,
      }),
    );
    const twineMat = new THREE.MeshStandardMaterial({ color: 0x6b4520, roughness: 0.85 });
    for (const tx of [-0.42, 0.42]) {
      const twine = new THREE.Mesh(new THREE.TorusGeometry(0.96, 0.03, 6, 20), twineMat);
      twine.rotation.y = Math.PI / 2;
      twine.position.set(tx, 0.95, 0);
      g.add(twine);
    }
    bale.rotation.z = Math.PI / 2;
    bale.position.y = 0.95;
    bale.castShadow = true;
    g.add(bale);

    // Crunchy carrots perched on top
    const carrotMat = new THREE.MeshStandardMaterial({ color: 0xff7b24, roughness: 0.5 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x3da34d, roughness: 0.6 });
    for (const dx of [-0.3, 0.3]) {
      const body = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.6, 8), carrotMat);
      body.rotation.z = -Math.PI / 2.2;
      body.position.set(dx, 1.95, 0);
      const top = new THREE.Mesh(new THREE.SphereGeometry(0.12, 6, 5), leafMat);
      top.position.set(dx - 0.28, 2.0, 0);
      g.add(body, top);
    }

    this.scene.add(g);
    this.targets.push({
      group: g,
      kind: "hay",
      get label() { return L("Höbal med morötter", "Hay Bale with Carrots"); },
      pos: new THREE.Vector3(x, 0, z),
      radius: 2.6,
      shakeTimer: 0,
    });
  }

  private addFruit(treasure: THREE.Group) {
    const gold = new THREE.MeshStandardMaterial({
      color: 0xffb400, emissive: 0xff8800, emissiveIntensity: .34, roughness: .24, metalness: .22,
    });
    const lobe = new THREE.SphereGeometry(.78, 20, 14);
    for (const side of [-1,1]) {
      const fruit = new THREE.Mesh(lobe, gold);
      fruit.scale.set(.91, 1.06, .92);
      fruit.position.set(side*.295, -.12, 0);
      fruit.rotation.z = -side*.29;
      treasure.add(fruit);
    }
    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(.065,.085,.52,8), new THREE.MeshStandardMaterial({color:0x734119}));
    stalk.position.set(.03,.81,0);
    stalk.rotation.z = -.26;
    treasure.add(stalk);
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(.4,12,7), new THREE.MeshStandardMaterial({color:0x70c517}));
    leaf.position.set(-.29,.94,0);
    leaf.scale.set(1,.42,.3);
    leaf.rotation.z = -.48;
    treasure.add(leaf);
  }

  private addGoldenRing(x: number, z: number): void {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.45, 0.14, 10, 24),
      new THREE.MeshStandardMaterial({
        color: 0xffd23f,
        emissive: 0xaa7400,
        emissiveIntensity: 0.55,
        roughness: 0.2,
        metalness: 0.5,
      }),
    );
    ring.position.y = 2.35;
    g.add(ring);
    // A real treasure inside the animated target, using the same scoring volume.
    const treasure = new THREE.Group();
    treasure.scale.setScalar(.85);
    ring.add(treasure);
    const glint = new THREE.MeshBasicMaterial({ color: 0xfffbd7 });
    for (const axis of [-1, 1]) {
      const spark = new THREE.Mesh(new THREE.OctahedronGeometry(.2), glint);
      spark.scale.set(.18, axis > 0 ? 1.4 : 1, .18);
      spark.rotation.z = axis * Math.PI / 4;
      spark.position.set(-.53, .35, .63);
      treasure.add(spark);
    }
    this.addFruit(treasure);
    this.scene.add(g);
    this.targets.push({
      group: g,
      kind: "ring",
      get label() { return L("Gyllene ring", "Golden Ring"); },
      pos: new THREE.Vector3(x, 0, z),
      radius: 2.8,
      shakeTimer: 0,
      ringMesh: ring,
    });
  }

  private spawnHorses(): void {
    if (this.horse && this.buddy) return;

    this.horse = new HorseActor(this.assets.sol, "sol");
    this.horse.saddleUp();
    if (this.inDay) this.horse.prepareTrot();
    this.horse.onHoof = () => this.audio.gallop();
    this.horse.position.copy(HOME_POS);
    this.horse.root.position.copy(HOME_POS);
    this.horse.root.rotation.y = Math.PI;
    this.horse.play("Idle");
    this.scene.add(this.horse.root);

    // Cute Shetland buddy cheering from the side of the orchard
    this.buddy = new HorseActor(this.assets.sol, "havre");
    this.buddy.position.set(6.5, 0, 5.2);
    this.buddy.root.position.set(6.5, 0, 5.2);
    this.buddy.root.rotation.y = -2.2;
    this.buddy.play("Idle_Headlow");
    this.scene.add(this.buddy.root);
  }

  private spawnTreatShower(origin: THREE.Vector3, kind: TargetKind): void {
    this.clearTreats();
    const count = kind === "ring" ? 6 : 5;
    for (let i = 0; i < count; i++) {
      const g = new THREE.Group();
      const treatKind: DroppedTreat["kind"] =
        kind === "hay" ? (i % 2 === 0 ? "carrot" : "apple") : kind === "ring" ? (i % 2 === 0 ? "star" : "apple") : "apple";

      if (treatKind === "apple") {
        const apple = new THREE.Group();
        this.addFruit(apple);
        apple.scale.setScalar(.24);
        apple.rotation.y = Math.PI / 2;
        g.add(apple);
      } else if (treatKind === "carrot") {
        const cone = new THREE.Mesh(
          new THREE.ConeGeometry(0.14, 0.58, 8),
          new THREE.MeshStandardMaterial({ color: 0xff7b24, roughness: 0.5 }),
        );
        cone.rotation.z = Math.PI / 2;
        g.add(cone);
      } else {
        const star = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.26, 0),
          new THREE.MeshStandardMaterial({
            color: [0xff5964, 0xffd23f, 0x3bceac, 0x4ea8de][i % 4],
            emissive: 0x444444,
            emissiveIntensity: 0.35,
            roughness: 0.2,
          }),
        );
        g.add(star);
      }

      const startY = kind === "tree" ? 3.2 : 1.9;
      g.position.set(origin.x, startY, origin.z);
      this.scene.add(g);
      const ang = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      this.treats.push({
        mesh: g,
        vel: new THREE.Vector3(Math.cos(ang) * 2.2, 3.2 + Math.random() * 2.0, Math.sin(ang) * 2.2),
        kind: treatKind,
      });
    }
  }

  private clearTreats(): void {
    for (const t of this.treats) {
      this.scene.remove(t.mesh);
      disposeObject3D(t.mesh);
    }
    this.treats = [];
    this.snack = undefined;
  }

  private spawnHearts(center: THREE.Vector3, count = 12): void {
    const colors = [0xff5d8f, 0xff85a1, 0xffd23f];
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.16, 0),
        new THREE.MeshBasicMaterial({ color: colors[i % colors.length] }),
      );
      mesh.position.set(
        center.x + (Math.random() - 0.5) * 1.4,
        1.2 + Math.random() * 0.8,
        center.z + (Math.random() - 0.5) * 1.4,
      );
      this.scene.add(mesh);
      this.hearts.push({
        mesh,
        vel: new THREE.Vector3((Math.random() - 0.5) * 1.2, 1.5 + Math.random() * 1.4, (Math.random() - 0.5) * 1.2),
        life: 0,
        maxLife: 1.1 + Math.random() * 0.5,
      });
    }
  }

  private clearHearts(): void {
    for (const h of this.hearts) {
      this.scene.remove(h.mesh);
      h.mesh.geometry.dispose();
      (h.mesh.material as THREE.Material).dispose();
    }
    this.hearts = [];
  }

  private setupReady(): void {
    this.ball.position.set(TEE_POS.x, 0.15, TEE_POS.z);
    this.ball.visible = true;
    this.tee.visible = true;
    this.readyRing.visible = true;
    for (const target of this.targets) {
      target.shakeTimer = 0;
      target.group.rotation.z = 0;
      target.ringMesh?.scale.setScalar(1);
    }
    this.trail.clear();

    if (this.horse) {
      this.horse.position.copy(HOME_POS);
      this.horse.root.position.copy(HOME_POS);
      this.horse.stopMoving();
      this.horse.faceToward(this.detailLook.set(HOME_POS.x, 0, -10), 1, 100);
      this.horse.play("Idle");
      this.horse.setLookTarget(new THREE.Vector3(0, 1.5, -10));
    }
    this.camera.position.set(0.4, 3.0, TEE_POS.z + 6.4);
    this.camLook.set(0, 1.6, -12);
    this.camera.lookAt(this.camLook);
  }

  // Only the automatic handoff from the stable uses this entrance.
  // Curve onto the path with the tangent pointing down the orchard at rest.
  walkIn(t: number, dt: number): void {
    const sol = this.horse;
    if (!sol) return;
    const remaining = 1 - THREE.MathUtils.smoothstep(t,0,1);
    sol.position.set(HOME_POS.x - 1.85*remaining*remaining, 0, HOME_POS.z + 1.65*remaining);
    sol.faceToward(this.detailLook.set(sol.position.x+3.7*remaining,0,sol.position.z-1.65),1,100);
    sol.play(t < .9 ? "Walk" : "Idle", .16);
    sol.update(dt);
    this.buddy?.update(dt);
    const pull = 1 - remaining;
    this.camera.position.set(.4, 1.45+1.55*pull, TEE_POS.z+3.65+2.75*pull);
    // Blend directions at equal depth to avoid panning past Sol too early.
    this.camLook.set(-3.7,-.4,-3.05).normalize()
      .lerp(this.detailLook.set(-.4,-1.4,-26.4).normalize(),pull)
      .add(this.camera.position);
    if (t === 1) this.camLook.set(0,1.6,-12);
    this.camera.lookAt(this.camLook);
    this.ball.visible = this.tee.visible = this.readyRing.visible = t === 1;
  }

  start(): void {
    this.restart();
  }

  restart(): void {
    this.shots = 0;
    this.treasures = 0;
    this.goldenApples = 0;
    this.roll = null;
    this.ballState = null;
    this.lastTarget = null;
    this.clearTreats();
    this.clearHearts();
    this.ctx.setChoice(null);
    this.ctx.showResults(false);
    this.ctx.showStats(null);
    this.spawnHorses();
    this.setupReady();
    this.phase = "ready";
    this.ctx.setHint(L("🍎 Samla äpplen!", "🍎 Collect apples!"));
  }

  gates(): { ready: boolean; shot: boolean } {
    const open = this.phase === "ready";
    return { ready: open, shot: open };
  }

  onBallReady(_event: BallReadyEvent): void {
    if (this.phase !== "ready") return;
    this.audio.nicker();
  }

  onImpact(): void {
    if (this.phase === "ready") {
      this.audio.hit();
      this.horse?.play("Idle_2");
    }
  }

  /** Shift + click: the ball is played to the spot under the mouse. */
  clickTarget(event: PointerEvent): ClickSpot | null {
    if (this.phase !== "ready") return null;
    const spot = groundUnderPointer(event, this.camera, TEE_POS, { ground: 0, reach: 70, solids: this.targets.map((t) => t.group), scene: this.scene });
    clampAlongShot(spot, TEE_POS, { minZ: -41.5 });
    return spot;
  }

  onShot(event: ShotEvent): void {
    if (this.phase !== "ready") return;
    this.shots += 1;
    const click = event.landAt ? planToRest({ x: TEE_POS.x, y: 0.15, z: TEE_POS.z }, event.landAt) : null;
    this.roll = click?.roll ?? null;
    const launch = launchFromShot(event);
    this.approachSpeed = this.inDay ? clamp(3.9 + launch.ballSpeedMs*.05,4.2,5.5) : clamp(4 + launch.ballSpeedMs*.21,5,11.5);
    this.bend = clamp(launch.direction * 3,-1.7,1.7);
    this.ballState = click?.ball ?? createBallState(
      { x: TEE_POS.x, y: 0.15, z: TEE_POS.z },
      clamp(launch.ballSpeedMs * 0.52, 7.5, 36),
      clamp(launch.launchAngle, 0.08, 0.55),
      clamp(launch.direction * 0.72, -0.75, 0.75),
      launch.backspinRpm,
      launch.sidespinRpm,
    );
    this.tee.visible = false;
    this.readyRing.visible = false;
    this.lastTarget = null;
    this.flightTimer = 0;
    this.phase = "flight";
    this.audio.whoosh();
    this.ctx.setHint(L("Bollen flyger in i äppellunden!", "The ball flies into the apple grove!"));

    const estDist = event.totalDistance ?? Math.round(launch.ballSpeedMs * 2.1);
    if (!this.inDay) this.ctx.showStats({
      shotLabel: L("Slag ", "Shot ") + this.shots,
      measured: event.totalDistance !== undefined,
      distanceM: estDist,
      ballSpeedMs: launch.ballSpeedMs,
      launchAngleDeg: (launch.launchAngle * 180) / Math.PI,
      scoreLabel: L("Skatter", "Treasures"),
      scoreValue: String(this.treasures),
    });
  }

  private approach = new THREE.Vector3();
  private approachSpeed = 8;
  private bend = 0;
  private onApproach = false;

  private triggerTarget(target: OrchardTarget): void {
    kidsResult("hit", kidsScreenOf(target.pos, this.camera), "ÄPPLE!");
    this.lastTarget = target.kind;
    target.shakeTimer = 0.75;
    if (this.inDay) {
      this.ball.visible = false;
      this.trail.clear();
    }

    const reward = target.kind === "ring" ? 4 : target.kind === "tree" ? 3 : 2;
    this.treasures += reward;
    if (target.kind === "tree" || target.kind === "ring") this.goldenApples += reward;
    this.spawnTreatShower(target.pos, target.kind);
    this.audio.cheer();

    this.munchSpot.set(target.pos.x, 0, target.pos.z + 1.8);
    if (this.horse) {
      this.approach.lerpVectors(this.horse.position,this.munchSpot,.54);
      this.approach.x += this.bend;
      // One of the falling apples lands just ahead of the final hoof position.
      this.snack = this.treats.find(t => t.kind === "apple");
      this.snackSpot.subVectors(this.munchSpot, this.approach).normalize().multiplyScalar(1.16).add(this.munchSpot);
      this.snackSpot.y = .16;
      if (this.snack) {
        const { mesh, vel } = this.snack;
        mesh.scale.setScalar(.66);
        const fall = (vel.y + Math.sqrt(vel.y ** 2 + 19 * (mesh.position.y - .16))) / 9.5;
        vel.x = (this.snackSpot.x - mesh.position.x) / fall;
        vel.z = (this.snackSpot.z - mesh.position.z) / fall;
      }
      this.horse.setLookTarget(this.snackSpot);
      this.onApproach = this.horse.position.distanceTo(this.munchSpot)>5;
    }
    this.phase = "trotting";
    this.ctx.setHint(L("Träff på ", "Hit the ") + target.label + "! +" + reward + L(" skatter! Sol springer och smaskar!", " treasures! Sol trots over for a treat!"));
    if (!this.inDay) this.ctx.showStats({
      shotLabel: L("Slag ", "Shot ") + this.shots + " · " + target.label,
      measured: false,
      distanceM: Math.round(target.pos.distanceTo(TEE_POS)),
      ballSpeedMs: 0,
      launchAngleDeg: 0,
      scoreLabel: L("Skatter", "Treasures"),
      scoreValue: String(this.treasures),
    });
  }

  update(dt: number): void {
    this.fx.update(dt);
    this.clock += dt;
    this.horse?.update(dt);
    this.buddy?.update(dt);

    // Animate golden rings and tree/bale shakes
    for (const t of this.targets) {
      if (t.ringMesh) {
        if (this.inDay && t.shakeTimer > 0) {
          t.ringMesh.scale.setScalar(THREE.MathUtils.smoothstep(t.shakeTimer, .1, .7));
        }
        t.ringMesh.rotation.y = Math.sin(this.clock * 1.7 + t.pos.x) * .46;
        t.ringMesh.position.y = 2.35 + Math.sin(this.clock * 2.5 + t.pos.z) * 0.16;
      }
      if (t.shakeTimer > 0) {
        t.shakeTimer = Math.max(0, t.shakeTimer - dt);
        t.group.rotation.z = Math.sin(t.shakeTimer * 36) * 0.11 * t.shakeTimer;
      } else {
        t.group.rotation.z = 0;
      }
    }

    // Drop treats physics
    for (const tr of this.treats) {
      if (tr === this.snack) {
        if (tr.vel.y || tr.mesh.position.y > .16) {
          tr.mesh.position.addScaledVector(tr.vel, dt);
          tr.mesh.position.y -= 4.75 * dt * dt;
          tr.vel.y -= 9.5 * dt;
          if (tr.mesh.position.y <= .16) {
            tr.mesh.position.copy(this.snackSpot);
            tr.vel.set(0,0,0);
          }
        }
        continue;
      }
      if (tr.mesh.position.y > 0.24 || tr.vel.y > 0) {
        tr.vel.y -= 9.5 * dt;
        tr.mesh.position.addScaledVector(tr.vel, dt);
        if (tr.mesh.position.y < 0.24) {
          tr.mesh.position.y = 0.24;
          tr.vel.multiplyScalar(0.35);
          tr.vel.y = Math.abs(tr.vel.y) > 0.4 ? Math.abs(tr.vel.y) * 0.4 : 0;
        }
      }
      tr.mesh.rotation.y += 2.2 * dt;
    }

    // Floating hearts
    for (let i = this.hearts.length - 1; i >= 0; i--) {
      const h = this.hearts[i];
      h.life += dt;
      h.mesh.position.addScaledVector(h.vel, dt);
      h.mesh.rotation.y += 4 * dt;
      h.mesh.scale.setScalar(Math.max(0.01, 1 - h.life / h.maxLife));
      if (h.life >= h.maxLife) {
        this.scene.remove(h.mesh);
        h.mesh.geometry.dispose();
        (h.mesh.material as THREE.Material).dispose();
        this.hearts.splice(i, 1);
      }
    }

    if (this.phase === "flight" && this.ballState) {
      this.flightTimer += dt;
      const step = stepBall(this.ballState, dt, 0.095);
      this.roll?.follow(this.ballState, step, dt);
      this.ball.position.set(this.ballState.pos.x, this.ballState.pos.y, this.ballState.pos.z);
      this.trail.push(this.ball.position.x, this.ball.position.y, this.ball.position.z);

      this.camLook.lerp(this.ball.position, 1 - Math.exp(-5 * dt));
      this.camera.lookAt(this.camLook);

      // Generous hit check against any target (a ball sent to a clicked spot is let through to it)
      for (const target of this.roll ? [] : this.targets) {
        const dx = this.ball.position.x - target.pos.x;
        const dz = this.ball.position.z - target.pos.z;
        if (Math.hypot(dx, dz) <= target.radius) {
          this.ballState = null;
          this.triggerTarget(target);
          return;
        }
      }

      if (step.stopped || this.flightTimer >= (this.roll ? 9 : 2.2) || this.ball.position.z < -42) {
        // Super forgiving: shake the nearest orchard target to where the ball landed!
        let best = this.targets[0];
        let bestDist = Infinity;
        for (const target of this.targets) {
          const d = Math.hypot(this.ball.position.x - target.pos.x, this.ball.position.z - target.pos.z);
          if (d < bestDist) {
            bestDist = d;
            best = target;
          }
        }
        this.ballState = null;
        if (best) this.triggerTarget(best);
      }
    } else if (this.phase === "trotting" && this.horse) {
      if (this.onApproach && this.horse.position.distanceTo(this.approach) < 1.2) this.onApproach=false;
      const remaining = this.horse.position.distanceTo(this.munchSpot);
      const pace = Math.min(this.approachSpeed, 1.65 + remaining * 1.12);
      const rem = this.horse.moveToward(this.onApproach ? this.approach : this.munchSpot, pace, dt, 1.1, this.inDay);
      const desiredCam = new THREE.Vector3(
        this.horse.position.x + 3.2,
        2.8,
        this.horse.position.z + 6.5,
      );
      this.camera.position.lerp(desiredCam, 1 - Math.exp(-4.5 * dt));
      this.camLook.lerp(new THREE.Vector3(this.horse.position.x, 1.1, this.horse.position.z - 1.2), 1 - Math.exp(-6 * dt));
      this.camera.lookAt(this.camLook);
      if (!this.onApproach && rem < 4) this.frameSnack(dt, 1 - rem / 4);
      if (!this.onApproach && rem <= 0.08) {
        this.horse.stopMoving();
        this.horse.setLookTarget(null);
        this.phase = "munch";
        this.munchTimer = 0;
        this.horse.play("Eating");
        this.ctx.setHint(L("En paus i äppellunden", "A break in the orchard"));
      }
    } else if (this.phase === "munch" && this.horse) {
      this.munchTimer += dt;
      this.frameSnack(dt, 1);
      if (this.snack) {
        const bite = THREE.MathUtils.smoothstep(this.munchTimer, .54, .93);
        this.horse.mouthWorld(this.muzzle);
        this.snack.mesh.position.lerpVectors(this.snackSpot, this.muzzle, bite);
        this.snack.mesh.scale.setScalar(.66 * (1 - bite));
        if (this.munchTimer >= .72 && this.munchTimer - dt < .72) {
          this.audio.eat();
          this.spawnHearts(this.horse.position, 5);
        }
      }
      if (this.munchTimer >= 1.6) {
        this.clearTreats();
        // The day dissolves into jumping here. Only free play needs the tee again.
        this.phase = this.inDay ? "ready" : "return";
      }
    } else if (this.phase === "return" && this.horse) {
      const rem = this.horse.moveToward(HOME_POS, 12.5, dt);
      const desiredCam = new THREE.Vector3(0.4, 3.0, TEE_POS.z + 6.4);
      this.camera.position.lerp(desiredCam, 1 - Math.exp(-4.5 * dt));
      this.camLook.lerp(new THREE.Vector3(0, 1.6, -12), 1 - Math.exp(-4.5 * dt));
      this.camera.lookAt(this.camLook);
      if (rem <= 0.3) {
        this.setupReady();
        this.phase = "ready";
        this.ctx.setHint(L("Guldäpplejakt · ", "Golden Apple Hunt · ") + this.treasures + L(" skatter · Slå bollen!", " treasures · Hit the ball!"));
      }
    } else if (this.phase === "ready") {
      this.readyRing.scale.setScalar(0.92 + Math.sin(this.clock * 4) * 0.1);
    }
  }

  private frameSnack(dt: number, weight: number) {
    if (!this.horse) return;
    const pos = this.horse.position;
    const dx = this.snackSpot.x - this.munchSpot.x;
    const dz = this.snackSpot.z - this.munchSpot.z;
    this.detailEye.set(pos.x - dz * 2.9, 1.28, pos.z + dx * 2.9);
    this.detailLook.set(pos.x + dx * .32, .78, pos.z + dz * .32);
    const blend = 1 - Math.exp(-6 * dt * weight);
    this.camera.position.lerp(this.detailEye, blend);
    this.camLook.lerp(this.detailLook, blend);
    this.camera.lookAt(this.camLook);
  }

  render(renderer: THREE.WebGLRenderer): void {
    cosyRender(renderer, this.scene);
    renderer.render(this.scene, this.camera);
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  dispose(): void {
    this.fx.dispose();
    this.clearTreats();
    this.clearHearts();
    this.horse?.dispose();
    this.buddy?.dispose();
    this.horse = null;
    this.buddy = null;
    disposeObject3D(this.scene);
  }
}

