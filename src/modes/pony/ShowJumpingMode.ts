import * as THREE from "three";
import { L, t } from "../../i18n/index";
import { AaaFxSystem } from "../shared/aaaVisuals";
import { mulberry32, buildCosyBush, applyCosyAtmosphere, buildCosyFraming, buildCosyRelief, buildCosyHeroTree, buildCosyGround, buildCosyStand, buildCosyWoodland, cosyRender, rectOutside, scatterCosyDetails, COSY, cosyStd } from "./forest/cosyKit";
import { getFaluRedPlankTextures, getRusticWoodTextures } from "../shared/proceduralTextures";
import { buildFlowerBox, buildFlowerPlanterBox, buildPennantGarland, buildWildflowerMeadow, createArenaSandMaterial } from "./ponyScenery";
import type { HorseAssets } from "../../core/assets";
import type { GameAudio } from "../../core/audio";
import type { BallReadyEvent, ShotEvent } from "../../core/events";
import { clamp } from "../../core/events";
import { createBallState, stepBall, type BallState } from "../../physics/golfBall";
import { launchFromShot } from "../../physics/launch";
import { planToRest, type RollToRest } from "../../physics/clickShot";
import { groundUnderPointer, type ClickSpot } from "../shared/clickPoint";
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

type Phase = "ready" | "jump" | "land" | "milestone";

type ObstacleKind = "oxer" | "water" | "rainbow" | "rose";

type ArenaObstacle = {
  group: THREE.Group;
  rosette: THREE.Group;
  kind: ObstacleKind;
  label: string;
  z: number;
  x: number;
  height: number;
  cleared: boolean;
};

type Sparkle = {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
};

const OBSTACLE_CYCLE: { kind: ObstacleKind; label: string; height: number }[] = [
  { kind: "oxer", get label() { return L("Blomster-oxer", "Flower Oxer"); }, height: 1.05 },
  { kind: "water", get label() { return L("Vattengrav", "Water Jump"); }, height: 0.9 },
  { kind: "rainbow", get label() { return L("Regnbågsmur", "Rainbow Wall"); }, height: 1.15 },
  { kind: "rose", get label() { return L("Rosenhäck", "Rose Hedge"); }, height: 1.0 },
];

export class ShowJumpingMode implements GameMode {
  readonly id = "hopptavling" as const;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(50, 1, 0.1, 650);
  private readonly fx = new AaaFxSystem(90);

  private readonly assets: HorseAssets;
  private readonly audio: GameAudio;
  private readonly ctx: ModeContext;
  private readonly ball = createGolfBall(0.095);
  private readonly tee = createGolfTee(0.11);
  private readonly teeMat = createTeeMat(0.45, 0x2c7a43);
  private readonly readyRing = createReadyRing(0xffe46b, 0.32);
  private readonly trail = new BallTrail(0xfff1a8, 75, 0.14);

  private horse: HorseActor | null = null;
  private obstacles: ArenaObstacle[] = [];
  private sparkles: Sparkle[] = [];
  private ballState: BallState | null = null;
  private roll: RollToRest | null = null;

  phase: Phase = "ready";
  shots = 0;
  rosettes = 0;
  score = 0;
  currentIndex = 0;

  private clock = 0;
  private jumpTimer = 0;
  private jumpDuration = 1.35;
  private jumpStart = new THREE.Vector3();
  private jumpEnd = new THREE.Vector3();
  private jumpHeight = 1.6;
  private jumpOutcome: "great" | "good" | "bounce" | "tap" = "good";
  private readonly camPos = new THREE.Vector3(0, 2.5, 12.5);
  private readonly camLook = new THREE.Vector3(0, 1.2, 0);

  constructor(assets: HorseAssets, audio: GameAudio, ctx: ModeContext) {
    this.assets = assets;
    this.audio = audio;
    this.ctx = ctx;
    this.buildArena();
    // Shared cosy horse look from Horse Forest Walk: woodland frame, bushes, flower clumps and animals.
    {
      const wood = buildCosyWoodland({
        seed: 164,
        minX: -150,
        maxX: 150,
        minZ: -220,
        maxZ: 60,
        spacing: 6.4,
        keepOut: () => true,
        animals: [{ kind: "rabbit", x: -22, z: -4, faceYaw: 1.0 }, { kind: "fox", x: 27, z: -50, faceYaw: -2.0 }],
      });
      this.scene.add(wood.group);
      this.scene.add(
        scatterCosyDetails({
          seed: 214,
          count: 120,
          area: { minX: -60, maxX: 60, minZ: -130, maxZ: 30 },
          keepOut: () => true,
        }),
      );
      applyCosyAtmosphere(this.scene, { fogNear: 90, fogFar: 300 });
    this.scene.add(buildCosyFraming({ seed: 302, camX: 0, camZ: 12.5, side: 11.5, fenceReturns: true, hay: true }));
    // Structural cosy landscape: banks and wooded hills rising right outside the arena on both sides,
    // a wooded hillside closing the far end, and big foreground trees framing the top corners.
    {
      const hills = [];
      for (let z = 22; z >= -120; z -= 13) {
        const wob = Math.sin(z * 0.21) * 2.5;
        hills.push({ x: -27 + wob, z, r: 15, h: 5.5 + 2.2 * Math.sin(z * 0.13 + 1) ** 2, sz: 1.25 });
        hills.push({ x: 28 - wob, z: z - 6, r: 15, h: 5.5 + 2.2 * Math.cos(z * 0.11) ** 2, sz: 1.25 });
      }
      for (let x = -60; x <= 60; x += 14) {
        hills.push({ x, z: -128 - Math.abs(x) * 0.08, r: 20, h: (Math.abs(x) < 10 ? 3.2 : 7.5) + 2.5 * Math.sin(x * 0.17) ** 2, sz: 1.1 });
      }
      for (let x = -70; x <= 70; x += 16) {
        hills.push({ x, z: -165, r: 26, h: 13, sz: 1.0 });
      }
      const relief = buildCosyRelief({
        hills,
        seed: 501,
        area: { minX: -170, maxX: 170, minZ: -230, maxZ: 50 },
        treeSpacing: 5.4,
        treeScale: 1.0,
      });
      this.scene.add(relief.group);
      // Big near-camera trees: trunks at the frame edges, crowns running out of the top corners
      // and reaching inward over the upper frame like Horse Forest Walk.
      const hero: [number, number, "birch" | "oak", number][] = [
        [-10.4, 3.5, "birch", 2.7],
        [10.8, 2.5, "birch", 2.7],
        [-12.5, -9, "oak", 2.4],
        [12.8, -11, "birch", 2.6],
        [-9.6, 12.5, "birch", 2.3],
        [10.0, 13.5, "birch", 2.4],
      ];
      for (const [hx, hz, kind, sc] of hero) {
        const t = buildCosyHeroTree(kind, sc);
        t.traverse((o) => { o.castShadow = false; });
        t.position.set(hx, relief.heightAt(hx, hz) - 0.15, hz);
        this.scene.add(t);
      }
      // canopy hanging in front of the camera (z≈5.1) inside the horizontal view cone; y is the
      // group origin, the crown sits ~5 m (scaled) above it
      // canopy hanging in front of the camera (z≈5.1) inside the horizontal view cone; y is the
      // group origin, the crown sits ~5 m (scaled) above it
      const overhang: [number, number, number, number][] = [
        [-7.4, 0.4, -4.0, 2.3],
        [7.6, 0.6, -4.5, 2.4],
        [-4.9, 1.6, -2.0, 2.0],
        [5.1, 1.8, -2.5, 2.1],
      ];
      for (const [ox, oy, oz, os] of overhang) {
        const lobe = buildCosyHeroTree("birch", os * 0.55);
        lobe.children[0].visible = false; // crown only: hides the trunk and its bark marks
        lobe.traverse((o) => { o.castShadow = false; });
        lobe.position.set(ox, oy, oz);
        this.scene.add(lobe);
      }
      // foreground clusters at the lower corners: bushes, boulders and flowers
      const fg = scatterCosyDetails({
        seed: 77,
        count: 40,
        area: { minX: -22, maxX: 22, minZ: -2, maxZ: 16 },
        keepOut: (x: number) => Math.abs(x) < 8.2,
        bushes: 0.4,
        rocks: 0.3,
        groundY: relief.heightAt,
      });
      this.scene.add(fg);
      // chunky foreground clusters at the lower corners, on the grass beside the sandy lane
      {
        const rr = mulberry32(4242);
        const spots: [number, number][] = [[-6.8, -7], [-7.4, -12], [6.9, -7.5], [7.4, -13], [-8.4, -17], [8.6, -18]];
        for (const [sx, sz] of spots) {
          const bush = buildCosyBush(rr);
          bush.position.set(sx, relief.heightAt(sx, sz), sz);
          bush.scale.setScalar(1.15);
          this.scene.add(bush);
          const bush2 = buildCosyBush(rr);
          bush2.position.set(sx + (sx < 0 ? -1.4 : 1.4), relief.heightAt(sx, sz), sz + 1.6);
          bush2.scale.setScalar(0.9);
          this.scene.add(bush2);
        }
        for (const [rx, rz, rs] of [[-7.6, 3.6, 1.3], [-11.8, -0.5, 1.6], [7.8, 3.2, 1.2], [12.0, -1.0, 1.7], [-8.0, -7, 1.1], [8.2, -7.5, 1.2]] as const) {
          const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.85, 0), cosyStd(0x7d8791, 0.88));
          rock.position.set(rx, relief.heightAt(rx, rz) + 0.3 * rs, rz);
          rock.scale.set(rs * 1.2, rs * 0.75, rs);
          rock.rotation.y = rx;
          rock.castShadow = true;
          this.scene.add(rock);
        }
      }
    }
    }
  }

  private buildArena(): void {
    this.scene.background = new THREE.Color(0x7cc8f8);

    this.scene.add(new THREE.HemisphereLight(0xf8fcff, 0x569644, 1.2));
    const sun = new THREE.DirectionalLight(0xfff3d4, 1.55);
    sun.position.set(20, 32, 16);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0005;
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 110;
    const d = 38;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    this.scene.add(sun);
    this.scene.add(this.fx.group);

    // Outer photorealistic pasture meadow
    const meadow = buildCosyGround({ size: 540, centerZ: -30, y: -0.004, segments: 170, hills: { flat: rectOutside(-60, 60, -170, 40), amplitude: 4.6 }, patches: [{ kind: "rect", minX: -7.4, maxX: 7.4, minZ: -110, maxZ: -8, feather: 1.6, color: 0xefc27e }, { kind: "path", points: [{ x: 0, z: -10 }, { x: 0.6, z: 4 }, { x: -0.4, z: 12 }, { x: 0, z: 26 }], halfWidth: 3.9, feather: 1.5, color: 0xefc27e }] });
    meadow.position.set(0, 0, -44);
    meadow.receiveShadow = true;
    this.scene.add(meadow);

    // Groomed Nordic show-jumping quartz/fiber sand ring
    const sand = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 130),
      createArenaSandMaterial(3.5, 24, 0xfaf2e2),
    );
    const curbWoodTex = getRusticWoodTextures();
    const curbMat = new THREE.MeshStandardMaterial({
      color: curbWoodTex ? 0xc8a984 : 0x7e532d,
      ...(curbWoodTex ? { map: curbWoodTex.map } : {}),
      roughness: 0.85,
    });
    for (const sx of [-9.1, 9.1]) {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 130), curbMat);
      curb.position.set(sx, 0.07, -44);
      curb.receiveShadow = true;
      this.scene.add(curb);
    }
    sand.rotation.x = -Math.PI / 2;
    sand.position.set(0, 0.012, -44);
    sand.receiveShadow = true;
    sand.visible = false; // sand is painted softly into the cosy ground instead
    this.scene.add(sand);

    // White arena rails + festive bunting poles
    const railMat = cosyStd(COSY.fenceRail, 0.82);
    const buntingColors = [0xff5964, 0xffd23f, 0x3bceac, 0x4ea8de, 0xf77fbe];
    for (const side of [-1, 1]) {
      for (let z = 14; z >= -104; z -= 6) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.15, 0.18), railMat);
        post.position.set(side * 10.2, 0.58, z);
        post.castShadow = true;
        this.scene.add(post);

        // Little triangular bunting flag on every second post
        if (Math.abs(z) % 36 === 2) {
          const flag = new THREE.Mesh(
            new THREE.ConeGeometry(0.28, 0.5, 3),
            new THREE.MeshStandardMaterial({
              color: buntingColors[Math.abs(z) % buntingColors.length],
              roughness: 0.5,
            }),
          );
          flag.rotation.z = side * 0.4;
          flag.position.set(side * 10.2, 1.38, z);
          this.scene.add(flag);
        }
      }
      const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.13, 120), railMat);
      topRail.position.set(side * 10.2, 1.0, -45);
      const midRail = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.1, 120), railMat);
      midRail.position.set(side * 10.2, 0.55, -45);
      this.scene.add(topRail, midRail);
    }

    // Crafted wooden spectator pavilions on the right side
    const faluTex = getFaluRedPlankTextures();
    const standBackMat = new THREE.MeshStandardMaterial({
      color: faluTex ? 0xffffff : 0xa62820,
      ...(faluTex ? { map: faluTex.map, ...(faluTex.bumpMap ? { bumpMap: faluTex.bumpMap, bumpScale: 0.05 } : {}) } : {}),
      roughness: 0.82,
    });
    const standWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf7f3ea, roughness: 0.65 });
    const standRoofMat = new THREE.MeshStandardMaterial({ color: 0x3b3531, roughness: 0.82 });
    void standBackMat; void standWhiteMat; void standRoofMat;
    for (let i = 0; i < 2; i++) {
      const gz = -8 - i * 40;
      const pav = buildCosyStandFromOpts({ length: 12.0, seed: 30 + i * 7, facing: -1 });
      pav.position.set(14.8, 0, gz);
      this.scene.add(pav);
    }
    const leftPav = buildCosyStandFromOpts({ length: 12.0, seed: 91, facing: 1 });
    leftPav.position.set(-14.8, 0, -24);
    this.scene.add(leftPav);
    for (let z = 0; z >= -64; z -= 20) {
      for (const side of [-1, 1]) {
        const planter = buildFlowerPlanterBox(Math.abs(z) + (side > 0 ? 5 : 2));
        planter.position.set(side * 9.0, 0, z);
        planter.rotation.y = Math.PI / 2;
        this.scene.add(planter);
      }
    }

    // Organic Nordic birches, oaks & spruces framing the ring
    // Cartoon blob trees replaced by the realistic golf forest in swedishCountryside
    this.scene.add(
      buildWildflowerMeadow({
        count: 140,
        minX: -32,
        maxX: 32,
        minZ: -95,
        maxZ: 14,
        excludeRect: { minX: -10.5, maxX: 16.5, minZ: -105, maxZ: 16 },
        seed: 83,
      }),
    );

    // Festive Swedish equestrian bunting garlands along the arena rails
    for (const z of [-8, -40]) {
      this.scene.add(buildPennantGarland(-10.2, z, -10.2, z - 12, 2.55, 0.42));
    }
    for (const z of [-8, -48]) {
      this.scene.add(buildPennantGarland(10.2, z, 10.2, z - 12, 2.55, 0.42));
    }
    this.scene.add(this.teeMat, this.readyRing, this.tee, this.ball, this.trail.line);
  }

  private buildRosette(): THREE.Group {
    const g = new THREE.Group();
    const ring = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.42, 0.08, 16),
      new THREE.MeshStandardMaterial({
        color: 0xffd23f,
        emissive: 0x6b4b00,
        emissiveIntensity: 0.4,
        roughness: 0.3,
        metalness: 0.35,
      }),
    );
    ring.rotation.x = Math.PI / 2;
    const center = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.22, 0.1, 14),
      new THREE.MeshStandardMaterial({ color: 0x2a7de1, roughness: 0.4 }),
    );
    center.rotation.x = Math.PI / 2;
    const tailMat = new THREE.MeshStandardMaterial({ color: 0xff5964, roughness: 0.45 });
    const t1 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.55, 0.04), tailMat);
    t1.position.set(-0.12, -0.45, 0);
    t1.rotation.z = 0.18;
    const t2 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.55, 0.04), tailMat);
    t2.position.set(0.12, -0.45, 0);
    t2.rotation.z = -0.18;
    g.add(ring, center, t1, t2);
    return g;
  }

  private buildObstacles(): void {
    for (const obs of this.obstacles) {
      this.scene.remove(obs.group);
      disposeObject3D(obs.group);
    }
    this.obstacles = [];

    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45 });

    for (let i = 0; i < 6; i++) {
      const spec = OBSTACLE_CYCLE[i % OBSTACLE_CYCLE.length];
      const group = new THREE.Group();
      const z = -8 - i * 16;
      const x = i % 2 === 0 ? -0.6 : 0.6;
      group.position.set(x, 0, z);

      // Side wings / standards
      for (const side of [-1, 1]) {
        const wing = new THREE.Mesh(new THREE.BoxGeometry(0.24, spec.height + 0.65, 0.24), whiteMat);
        wing.position.set(side * 2.55, (spec.height + 0.65) * 0.5, 0);
        wing.castShadow = true;
        group.add(wing);

        // Lush wooden flower box at each wing base
        const fbox = buildFlowerBox(1.05, i * 5 + (side > 0 ? 2 : 1));
        fbox.position.set(side * 2.55, 0, 0.22);
        group.add(fbox);
      }

      if (spec.kind === "oxer") {
        // Double striped flower oxer
        for (const dz of [-0.32, 0.32]) {
          for (let seg = 0; seg < 6; seg++) {
            const pole = new THREE.Mesh(
              new THREE.CylinderGeometry(0.065, 0.065, 0.82, 10),
              new THREE.MeshStandardMaterial({
                color: seg % 2 === 0 ? 0xe84855 : 0xffffff,
                roughness: 0.4,
              }),
            );
            pole.rotation.z = Math.PI / 2;
            pole.position.set(-2.05 + seg * 0.82, spec.height - (dz > 0 ? 0.12 : 0), dz);
            pole.castShadow = true;
            group.add(pole);
          }
        }
      } else if (spec.kind === "water") {
        // Sparkling blue water tray + low blue/white pole
        const water = new THREE.Mesh(
          new THREE.BoxGeometry(4.8, 0.08, 2.2),
          new THREE.MeshPhysicalMaterial({
            color: 0x2aa8d8,
            emissive: 0x0a4468,
            emissiveIntensity: 0.18,
            roughness: 0.06,
            metalness: 0.15,
            clearcoat: 1.0,
            envMapIntensity: 1.5,
          }),
        );
        water.position.set(0, 0.04, 0);
        group.add(water);
        for (let seg = 0; seg < 6; seg++) {
          const pole = new THREE.Mesh(
            new THREE.CylinderGeometry(0.06, 0.06, 0.82, 10),
            new THREE.MeshStandardMaterial({
              color: seg % 2 === 0 ? 0x1e88e5 : 0xffffff,
              roughness: 0.4,
            }),
          );
          pole.rotation.z = Math.PI / 2;
          pole.position.set(-2.05 + seg * 0.82, spec.height * 0.72, 0.6);
          group.add(pole);
        }
      } else if (spec.kind === "rainbow") {
        // Cheerful rainbow striped wall
        const rainbow = [0xff5964, 0xff9f1c, 0xffd23f, 0x3bceac, 0x4ea8de];
        const bandH = spec.height / rainbow.length;
        for (let b = 0; b < rainbow.length; b++) {
          const band = new THREE.Mesh(
            new THREE.BoxGeometry(4.85, bandH, 0.34),
            new THREE.MeshStandardMaterial({ color: rainbow[b], roughness: 0.5 }),
          );
          band.position.set(0, bandH * (b + 0.5), 0);
          band.castShadow = true;
          group.add(band);
        }
      } else {
        // Rose hedge fence
        const hedge = new THREE.Mesh(
          new THREE.BoxGeometry(4.85, spec.height * 0.78, 0.55),
          new THREE.MeshStandardMaterial({ color: 0x2f7d32, roughness: 0.9 }),
        );
        hedge.position.set(0, spec.height * 0.39, 0);
        hedge.castShadow = true;
        group.add(hedge);
        for (let r = 0; r < 7; r++) {
          const rose = new THREE.Mesh(
            new THREE.SphereGeometry(0.13, 8, 6),
            new THREE.MeshStandardMaterial({ color: r % 2 === 0 ? 0xff5d8f : 0xffacc5, roughness: 0.45 }),
          );
          rose.position.set(-2.0 + r * 0.66, spec.height * 0.8, 0.12);
          group.add(rose);
        }
        const topBar = new THREE.Mesh(
          new THREE.CylinderGeometry(0.055, 0.055, 4.9, 10),
          new THREE.MeshStandardMaterial({ color: 0xffd23f, roughness: 0.35 }),
        );
        topBar.rotation.z = Math.PI / 2;
        topBar.position.set(0, spec.height, 0);
        group.add(topBar);
      }

      const rosette = this.buildRosette();
      rosette.position.set(0, spec.height + 1.05, 0);
      group.add(rosette);

      this.scene.add(group);
      this.obstacles.push({
        group,
        rosette,
        kind: spec.kind,
        label: spec.label,
        z,
        x,
        height: spec.height,
        cleared: false,
      });
    }
  }

  private spawnHorse(): void {
    if (this.horse) this.horse.dispose();
    this.horse = new HorseActor(this.assets.sol, "sol");
    this.horse.onHoof = () => this.audio.gallop();
    this.scene.add(this.horse.root);
  }

  private spawnSparkles(center: THREE.Vector3, count = 24): void {
    const colors = [0xffd23f, 0xff5964, 0x3bceac, 0x4ea8de, 0xffffff];
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.13, 0),
        new THREE.MeshBasicMaterial({ color: colors[i % colors.length] }),
      );
      mesh.position.copy(center);
      this.scene.add(mesh);
      this.sparkles.push({
        mesh,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 6,
          2.2 + Math.random() * 4.2,
          (Math.random() - 0.5) * 5,
        ),
        life: 0,
        maxLife: 1.0 + Math.random() * 0.6,
      });
    }
  }

  private clearSparkles(): void {
    for (const s of this.sparkles) {
      this.scene.remove(s.mesh);
      s.mesh.geometry.dispose();
      (s.mesh.material as THREE.Material).dispose();
    }
    this.sparkles = [];
  }

  private positionForObstacle(index: number): void {
    const obs = this.obstacles[index % this.obstacles.length];
    if (!obs) return;
    const teeZ = obs.z + 7.4;
    this.teeMat.position.set(obs.x, 0.014, teeZ);
    this.readyRing.position.set(obs.x, 0.03, teeZ);
    this.readyRing.visible = true;
    this.tee.position.set(obs.x, 0.025, teeZ);
    this.tee.visible = true;
    this.ball.position.set(obs.x, 0.15, teeZ);
    this.ball.visible = true;
    this.trail.clear();

    if (this.horse) {
      this.horse.position.set(obs.x - 2.3, 0, teeZ - 2.2); // fully visible above the bottom HUD
      this.horse.root.position.copy(this.horse.position);
      this.horse.root.rotation.set(0, Math.atan2(obs.x - this.horse.position.x, obs.z - this.horse.position.z), 0);
      this.horse.play("Idle");
      this.horse.setLookTarget(new THREE.Vector3(obs.x, obs.height + 0.4, obs.z));
    }

    this.camPos.set(obs.x + 0.4, 2.45, teeZ + 5.7);
    this.camLook.set(obs.x, 1.25, obs.z - 2.0);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  start(): void {
    this.restart();
  }

  restart(): void {
    this.shots = 0;
    this.rosettes = 0;
    this.score = 0;
    this.currentIndex = 0;
    this.ballState = null;
    this.trail.clear();
    this.clearSparkles();
    this.ctx.setChoice(null);
    this.ctx.showResults(false);
    this.ctx.showStats(null);
    this.buildObstacles();
    this.spawnHorse();
    this.positionForObstacle(0);
    this.phase = "ready";
    this.ctx.setHint(L("Hopptävling! Hinder 1: Blomster-oxer · Slå bollen!", "Show Jumping! Fence 1: Flower Oxer · Hit the ball!"));
  }

  gates(): { ready: boolean; shot: boolean } {
    const open = this.phase === "ready" || this.phase === "milestone";
    return { ready: open, shot: open };
  }

  onBallReady(_event: BallReadyEvent): void {
    if (this.phase !== "ready") return;
    const obs = this.obstacles[this.currentIndex % this.obstacles.length];
    if (this.horse && obs) {
      this.horse.setLookTarget(new THREE.Vector3(obs.x, obs.height + 0.5, obs.z));
      this.horse.play("Idle");
      this.audio.nicker();
    }
  }

  onImpact(): void {
    if (this.phase === "ready") {
      this.audio.hit();
      this.horse?.play("Gallop");
    }
  }

  /** Shift + click: the ball is played to the spot under the mouse. */
  clickTarget(event: PointerEvent): ClickSpot | null {
    if (this.phase !== "ready") return null;
    return groundUnderPointer(event, this.camera, this.ball.position, { ground: 0.095, reach: 70 });
  }

  onShot(event: ShotEvent): void {
    if (this.phase !== "ready") return;
    const obs = this.obstacles[this.currentIndex % this.obstacles.length];
    if (!obs) return;

    this.shots += 1;
    const click = event.landAt ? planToRest({ x: this.ball.position.x, y: 0.15, z: this.ball.position.z }, event.landAt) : null;
    this.roll = click?.roll ?? null;
    const launch = launchFromShot(event);
    this.ballState = click?.ball ?? createBallState(
      { x: this.ball.position.x, y: 0.15, z: this.ball.position.z },
      clamp(launch.ballSpeedMs * 0.45, 5.5, 34),
      clamp(launch.launchAngle, 0.05, 0.55),
      clamp(launch.direction * 0.45, -0.5, 0.5),
      launch.backspinRpm,
      launch.sidespinRpm,
    );
    this.tee.visible = false;
    this.readyRing.visible = false;

    const power = clamp(launch.ballSpeedMs / 36, 0.15, 1.25);
    const accuracy = 1 - clamp(Math.abs(launch.direction) / 0.7, 0, 0.7);
    if (power >= 0.62 && accuracy >= 0.6) {
      this.jumpOutcome = "great";
      this.jumpHeight = obs.height + 1.45;
      this.score += 30;
      this.rosettes += 1;
      this.ctx.setHint(L("Praktfullt språng över ", "Magnificent leap over ") + obs.label + L("! Guldrosett!", "! Gold rosette!"));
    } else if (power >= 0.34) {
      this.jumpOutcome = "good";
      this.jumpHeight = obs.height + 0.95;
      this.score += 20;
      this.rosettes += 1;
      this.ctx.setHint(L("Fint hopp över ", "Great jump over ") + obs.label + L("! Rosett!", "! Rosette!"));
    } else if (this.shots % 5 !== 0) {
      // Very forgiving bounce-clear on gentle shots
      this.jumpOutcome = "bounce";
      this.jumpHeight = obs.height + 0.5;
      this.score += 15;
      this.rosettes += 1;
      this.ctx.setHint(L("Gulligt studshopp! Ponnyn klarar ", "Cute bouncy hop! The pony clears ") + obs.label + "!");
    } else {
      this.jumpOutcome = "tap";
      this.jumpHeight = obs.height + 0.28;
      this.score += 10;
      this.ctx.setHint(L("Liten petning — men ponnyn skuttar glatt vidare!", "Light rail tap — the pony happily hops on!"));
    }

    this.jumpStart.copy(this.horse ? this.horse.position : this.ball.position);
    this.jumpEnd.set(obs.x, 0, obs.z - 5.2);
    this.jumpDuration = this.jumpOutcome === "bounce" || this.jumpOutcome === "tap" ? 1.5 : 1.28;
    this.jumpTimer = 0;
    this.phase = "jump";
    this.audio.jump();

    const estDist = event.totalDistance ?? Math.round(launch.ballSpeedMs * 2.1);
    this.ctx.showStats({
      shotLabel: L("Hopp ", "Jump ") + this.shots + " · " + obs.label,
      measured: event.totalDistance !== undefined,
      distanceM: estDist,
      ballSpeedMs: launch.ballSpeedMs,
      launchAngleDeg: (launch.launchAngle * 180) / Math.PI,
      scoreLabel: L("Rosetter", "Rosettes"),
      scoreValue: String(this.rosettes),
    });
  }

  update(dt: number): void {
    this.fx.update(dt);
    this.clock += dt;
    this.horse?.update(dt);

    // Animate floating rosettes
    for (const obs of this.obstacles) {
      if (!obs.cleared) {
        obs.rosette.rotation.y = this.clock * 1.8;
        obs.rosette.position.y = obs.height + 1.05 + Math.sin(this.clock * 3.1 + obs.z) * 0.14;
      }
    }

    // Update sparkles
    for (let i = this.sparkles.length - 1; i >= 0; i--) {
      const s = this.sparkles[i];
      s.life += dt;
      s.vel.y -= 7.5 * dt;
      s.mesh.position.addScaledVector(s.vel, dt);
      s.mesh.rotation.x += 5 * dt;
      s.mesh.rotation.y += 4 * dt;
      const scale = Math.max(0.01, 1 - s.life / s.maxLife);
      s.mesh.scale.setScalar(scale);
      if (s.life >= s.maxLife) {
        this.scene.remove(s.mesh);
        s.mesh.geometry.dispose();
        (s.mesh.material as THREE.Material).dispose();
        this.sparkles.splice(i, 1);
      }
    }

    if (this.ballState) {
      const step = stepBall(this.ballState, dt, 0.095);
      this.roll?.follow(this.ballState, step, dt);
      this.ball.position.set(this.ballState.pos.x, this.ballState.pos.y, this.ballState.pos.z);
      this.trail.push(this.ball.position.x, this.ball.position.y, this.ball.position.z);
      if (step.stopped) this.ballState = null;
    }

    if (this.phase === "jump" && this.horse) {
      this.jumpTimer += dt;
      const t = clamp(this.jumpTimer / this.jumpDuration, 0, 1);
      this.horse.position.lerpVectors(this.jumpStart, this.jumpEnd, t);
      const jumpY = Math.sin(t * Math.PI) * this.jumpHeight;
      this.horse.root.position.set(this.horse.position.x, jumpY, this.horse.position.z);
      this.horse.root.rotation.x = Math.cos(t * Math.PI) * -0.25;
      this.horse.root.rotation.y = Math.atan2(this.jumpEnd.x - this.jumpStart.x, this.jumpEnd.z - this.jumpStart.z);

      const obs = this.obstacles[this.currentIndex % this.obstacles.length];
      if (obs && !obs.cleared && t >= 0.52) {
        obs.cleared = true;
        obs.rosette.visible = false;
        this.spawnSparkles(new THREE.Vector3(obs.x, obs.height + 1.1, obs.z), 28);
        this.horse?.celebrate(1.05);
        this.audio.cheer();
      }

      const targetCam = new THREE.Vector3(
        this.horse.position.x + 2.8,
        2.6 + jumpY * 0.35,
        this.horse.position.z + 6.5,
      );
      this.camera.position.lerp(targetCam, 1 - Math.exp(-5 * dt));
      this.camLook.lerp(
        new THREE.Vector3(this.horse.position.x, 1.1 + jumpY * 0.45, this.horse.position.z - 1.5),
        1 - Math.exp(-6 * dt),
      );
      this.camera.lookAt(this.camLook);

      if (t >= 1) {
        this.horse.root.rotation.x = 0;
        this.horse.root.position.y = 0;
        this.phase = "land";
        this.jumpTimer = 0;
      }
    } else if (this.phase === "land") {
      this.jumpTimer += dt;
      if (this.jumpTimer >= 0.5) {
        this.currentIndex += 1;
        if (this.currentIndex >= this.obstacles.length) {
          this.currentIndex = 0;
          for (const o of this.obstacles) {
            o.cleared = false;
            o.rosette.visible = true;
          }
        }
        if (this.shots > 0 && this.shots % 10 === 0) {
          this.phase = "milestone";
          this.ctx.setHint(this.rosettes + L(" rosetter efter ", " rosettes in ") + this.shots + L(" hopp! Fortsätt?", " jumps! Continue?"));
          this.ctx.setChoice({
            left: L("Fortsätt hoppa", "Keep jumping"),
            right: t("common.menu"),
            prompt: L("Vänster: Fortsätt hoppa · Höger eller 2×rakt: Meny", "Left: Keep jumping · Right or 2×straight: Menu"),
            onLeft: () => {
              this.positionForObstacle(this.currentIndex);
              this.phase = "ready";
              this.ctx.setChoice(null);
              const next = this.obstacles[this.currentIndex];
              this.ctx.setHint(L("Hopp ", "Jump ") + (this.shots + 1) + ": " + next.label + L(" · Slå bollen!", " · Hit the ball!"));
            },
            onRight: () => this.ctx.enterWorld(),
            onStraightDouble: () => this.ctx.enterWorld(),
          });
        } else {
          this.positionForObstacle(this.currentIndex);
          this.phase = "ready";
          const next = this.obstacles[this.currentIndex];
          this.ctx.setHint(L("Hopp ", "Jump ") + (this.shots + 1) + ": " + next.label + L(" · Slå bollen!", " · Hit the ball!"));
        }
      }
    } else if (this.phase === "ready") {
      const pulse = 0.92 + Math.sin(this.clock * 4) * 0.1;
      this.readyRing.scale.setScalar(pulse);
    }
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
    this.clearSparkles();
    this.horse?.dispose();
    this.horse = null;
    disposeObject3D(this.scene);
  }
}

/** Cosy wooden stand using the old spectator-stand call shape. */
function buildCosyStandFromOpts(opts: { length?: number; seed?: number; facing?: 1 | -1 } = {}): THREE.Group {
  return buildCosyStand(Math.min(opts.length ?? 9, 9), opts.facing ?? -1);
}
