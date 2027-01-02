import { LegRinse, StableCare } from "./StableCare";
import * as THREE from "three";
import { L } from "../../i18n/index";
import { AaaFxSystem } from "../shared/aaaVisuals";
import { buildCosyLandscape, applyCosyAtmosphere, buildCosyFraming, buildCosyFence, buildCosyGround, buildCosyWoodland, cosyRender, rectOutside, scatterCosyDetails } from "./forest/cosyKit";
import { getRusticWoodTextures, getSoftGlowTexture, getStoneCourtyardTextures } from "../shared/proceduralTextures";
import { buildFaluBarn, buildFlowerBox, buildFlowerPlanterBox, buildSpaPergolaArch, buildWildflowerMeadow, createArenaSandMaterial } from "./ponyScenery";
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

type Phase = "ready" | "flight" | "pamper" | "approach" | "care";

type StationId = "brush" | "bubbles" | "braid" | "sugar";

type SpaStation = {
  id: StationId;
  label: string;
  color: number;
  pos: THREE.Vector3;
  group: THREE.Group;
  ring: THREE.Mesh;
};

type SpaParticle = {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  wobble: number;
};

const TEE_POS = new THREE.Vector3(0, 0, 9.5);
const PONY_POS = new THREE.Vector3(0, .08, -2.5); // Top of the stone wash pad

export class PonySpaMode implements GameMode {
  readonly id = "ponnyspa" as const;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(50, 1, 0.1, 650);
  private readonly fx = new AaaFxSystem(90);

  private readonly assets: HorseAssets;
  private readonly audio: GameAudio;
  private readonly ctx: ModeContext;
  private readonly ball = createGolfBall(0.095);
  private readonly tee = createGolfTee(0.11);
  private readonly teeMat = createTeeMat(0.45, 0x2e7d47);
  private readonly readyRing = createReadyRing(0xff9ad5, 0.34);
  private readonly trail = new BallTrail(0xffd6ec, 80, 0.14);

  private horse: HorseActor | null = null;
  private crownGroup: THREE.Group | null = null;
  private stations: SpaStation[] = [];
  private particles: SpaParticle[] = [];
  private ballState: BallState | null = null;
  private roll: RollToRest | null = null;

  phase: Phase = "ready";
  shots = 0;
  happiness = 0;
  lastStation: StationId | null = null;

  private clock = 0;
  private flightTimer = 0;
  private pamperTimer = 0;
  private activeStation: SpaStation | null = null;
  private crownColorIndex = 0;
  private readonly camLook = new THREE.Vector3(0, 1.35, -3);

  private readonly ambientBubbles = new THREE.Group();
  private care?: StableCare;
  private approachDuration = 0;
  private readonly approachEye = new THREE.Vector3();
  private readonly approachRotation = new THREE.Quaternion();
  private rinse?: LegRinse;
  get carePending() { return this.dayStation === "brush" && (this.care?.step ?? 4) < 4; }
  get careHint() {
    if (!this.carePending) return "";
    const hint = this.care!.hint;
    return this.phase === "ready" ? hint : hint.split(" · ").slice(0, 2).join(" · ");
  }
  private dayStation: StationId = "bubbles";
  private readonly day: boolean;
  constructor(assets: HorseAssets, audio: GameAudio, ctx: ModeContext, day = false) {
    this.day = day;
    this.assets = assets;
    this.audio = audio;
    this.ctx = ctx;
    this.buildPaddock();
    // Shared cosy horse look from Horse Forest Walk: woodland frame, bushes, flower clumps and animals.
    {
      const wood = buildCosyWoodland({
        seed: 166,
        minX: -150,
        maxX: 150,
        minZ: -220,
        maxZ: 60,
        spacing: 6.4,
        keepOut: (x, z) => (x > -20 && x < 20 && z > -28 && z < 20),
        animals: [{ kind: "rabbit", x: -18, z: 2, faceYaw: 1.2 }, { kind: "squirrel", x: 18.5, z: -8, faceYaw: -1.5 }],
      });
      this.scene.add(wood.group);
      this.scene.add(
        scatterCosyDetails({
          seed: 216,
          count: 120,
          area: { minX: -60, maxX: 60, minZ: -130, maxZ: 30 },
          keepOut: (x, z) => (x > -20 && x < 20 && z > -28 && z < 20),
        }),
      );
      applyCosyAtmosphere(this.scene, { fogNear: 120, fogFar: 420 });
    this.scene.add(buildCosyFraming({ seed: 304, camX: 0, camZ: 14, side: 11, fenceReturns: false, hay: true }));
    // Structural cosy landscape shared with Hopptavling: side banks, wooded hillside, foreground trees and canopy.
    this.scene.add(buildCosyLandscape({ seed: 513, camZ: 15.8, sideX: 28 }).group);
    }
  }

  private walkwayMap: THREE.Texture | null = null;

  // Image loading can finish after the stable's first draw. Upload the
  // decoded map while the other activities are still warming up.
  warmWalkway(renderer: THREE.WebGLRenderer): boolean {
    if (!this.walkwayMap) return true;
    if (!this.walkwayMap.image) return false;
    renderer.initTexture(this.walkwayMap);
    this.walkwayMap = null;
    return true;
  }

  private readonly sun = new THREE.DirectionalLight(0xfff2da, 1.45);

  // The wash pose stays still from preload until its first update. Reuse
  // its populated depth map while the transition is covering the stable.
  rememberWashLighting(): void {
    if (this.day && this.sun.shadow.map) this.sun.shadow.autoUpdate = false;
  }

  private buildPaddock(): void {
    this.scene.background = new THREE.Color(0x94d8fc);

    this.scene.add(new THREE.HemisphereLight(0xfffaf5, 0x5c9c4a, 1.25));
    const sun = this.sun;
    sun.position.set(16, 28, 18);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0005;
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 90;
    const d = 28;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    this.scene.add(sun);
    this.scene.add(this.fx.group);

    // Photorealistic Scandinavian meadow
    const grass = buildCosyGround({ size: 400, centerZ: -30, y: -0.004, segments: 170, hills: { flat: rectOutside(-60, 60, -170, 40), amplitude: 4.6 }, patches: [{ kind: "path", points: [{ x: 0, z: 8 }, { x: 0, z: -1 }], halfWidth: 1.5, feather: 0.8 }] });
    grass.position.set(0, 0, -8);
    grass.receiveShadow = true;
    this.scene.add(grass);

    // Groomed warm sand walkway connecting tee cleanly to cobblestone spa courtyard rim
    const walkway = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 7.8),
      createArenaSandMaterial(1.0, 2.5, 0xfaf2e2),
    );
    if (this.day) this.walkwayMap = walkway.material.map;
    walkway.rotation.x = -Math.PI / 2;
    walkway.position.set(0, 0.014, 3.55);
    walkway.receiveShadow = true;
    this.scene.add(walkway);
    const curbMat = new THREE.MeshStandardMaterial({ color: 0x6f4e32, roughness: 0.86 });
    for (const sx of [-1.66, 1.66]) {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 7.8), curbMat);
      curb.position.set(sx, 0.05, 3.55);
      curb.castShadow = true;
      curb.receiveShadow = true;
      this.scene.add(curb);
    }

    // Scandinavian cobblestone courtyard around the pony
    const stoneTex = getStoneCourtyardTextures();
    if (stoneTex) {
      stoneTex.map.repeat.set(3, 3);
      if (stoneTex.bumpMap) stoneTex.bumpMap.repeat.set(3, 3);
    }
    const pad = new THREE.Mesh(
      new THREE.CylinderGeometry(3.65, 3.85, 0.08, 36),
      new THREE.MeshStandardMaterial({
        color: stoneTex ? 0xf2e9dc : 0xd9cbb8,
        ...(stoneTex ? { map: stoneTex.map, ...(stoneTex.bumpMap ? { bumpMap: stoneTex.bumpMap, bumpScale: 0.06 } : {}) } : {}),
        roughness: 0.84,
      }),
    );
    pad.position.set(PONY_POS.x, 0.04, PONY_POS.z);
    pad.receiveShadow = true;
    const padRim = new THREE.Mesh(
      new THREE.TorusGeometry(3.75, 0.12, 8, 40),
      new THREE.MeshStandardMaterial({ color: 0xb0a492, roughness: 0.9 }),
    );
    padRim.rotation.x = Math.PI / 2;
    padRim.position.set(PONY_POS.x, 0.06, PONY_POS.z);
    this.scene.add(pad, padRim);
    // Lush summer flower boxes flanking the cobblestone grooming courtyard
    for (const [fx, fz, ry, seed] of [
      [-3.15, -2.55, 0.55, 41],
      [3.15, -2.55, -0.55, 53],
      [-3.65, -8.35, -0.45, 67],
      [3.65, -8.35, 0.45, 79],
    ] as [number, number, number, number][]) {
      const fb = buildFlowerBox(1.55, seed);
      fb.position.set(fx, 0, fz);
      fb.rotation.y = ry;
      this.scene.add(fb);
    }

    // Warm glowing brass spa garden lanterns framing the courtyard
    const glowTex = getSoftGlowTexture();
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xb88b3a, roughness: 0.28, metalness: 0.86 });
    const lampMat = new THREE.MeshStandardMaterial({ color: 0xfff2c2, emissive: 0xffc04a, emissiveIntensity: 1.85, roughness: 0.2 });
    for (const [lx, lz] of [[-4.3, -2.5], [4.3, -2.5], [-5.2, -9.8], [5.2, -9.8]] as [number, number][]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.35, 8), brassMat);
      post.position.set(lx, 0.68, lz);
      post.castShadow = true;
      const bulb = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.11, 0.3, 8), lampMat);
      bulb.position.set(lx, 1.48, lz);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.16, 6), brassMat);
      cap.position.set(lx, 1.68, lz);
      this.scene.add(post, bulb, cap);
      if (glowTex) {
        const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffd078, transparent: true, opacity: 0.52, blending: THREE.AdditiveBlending, depthWrite: false }));
        halo.position.set(lx, 1.48, lz);
        halo.scale.set(2.1, 2.1, 1);
        this.scene.add(halo);
      }
    }

    // Flagship Scandinavian Falu-red Pony Spa Stable with glowing windows & timber porch
    const stable = buildFaluBarn({ isSpa: true, warmGlow: true, width: 15.5, height: 5.0, depth: 7.4 });
    stable.position.set(0, 0, -20.5);
    this.scene.add(stable);

    // Crafted white wooden paddock fence & lush wildflowers
    this.scene.add(buildCosyFence(-15.5, -18, -15.5, 11));
    this.scene.add(buildCosyFence(15.5, -18, 15.5, 11));
    this.scene.add(buildCosyFence(-15.5, -18, -8.2, -18));
    this.scene.add(buildCosyFence(8.2, -18, 15.5, -18));
    this.scene.add(
      buildWildflowerMeadow({
        count: 150,
        minX: -18,
        maxX: 18,
        minZ: -17,
        maxZ: 10,
        excludeRect: { minX: -5.5, maxX: 5.5, minZ: -9.5, maxZ: 10 },
        seed: 64,
      }),
    );

    // Flowering timber garden pergola framing the spa courtyard + flower planter boxes + ambient bubbles
    const pergola = buildSpaPergolaArch(13.2, 4.4);
    pergola.position.set(0, 0, -11.4);
    this.scene.add(pergola);
    for (const [fx, fz, rot] of [
      [-9.8, -1.5, 0.4], [9.8, -1.5, -0.4],
      [-11.8, -8.5, 1.3], [11.8, -8.5, -1.3],
      [-5.2, 1.8, 0.15], [5.2, 1.8, -0.15],
    ] as const) {
      const box = buildFlowerPlanterBox(Math.abs(Math.round(fx * 3 + fz)));
      box.position.set(fx, 0, fz);
      box.rotation.y = rot;
      this.scene.add(box);
    }
    this.scene.add(this.ambientBubbles);
    const bubbleMat = new THREE.MeshStandardMaterial({
      color: 0xd8f8ff,
      emissive: 0x7ae7ff,
      emissiveIntensity: 0.35,
      transparent: true,
      opacity: 0.55,
      roughness: 0.1,
      metalness: 0.25,
    });
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      const r = 3.2 + (i % 4) * 1.45;
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.11 + (i % 3) * 0.05, 10, 10), bubbleMat);
      b.position.set(Math.cos(a) * r, 1.5 + (i % 5) * 0.55, -5.8 + Math.sin(a) * (r * 0.55));
      this.ambientBubbles.add(b);
    }

    // Build 4 big, unmistakable colorful grooming stations in a wide arc!
    if (this.day) {
      this.addStation("bubbles", L("Bubbelbad", "Bubble Bath"), 0x35c9f2, new THREE.Vector3(-4, 0, -5));
      this.addStation("brush", L("Borsta", "Brush"), 0xff6b8b, new THREE.Vector3(4, 0, -5));
    } else {
      this.addStation("brush", L("Borsta", "Brush"), 0xff6b8b, new THREE.Vector3(-7.4, 0, -5.2));
      this.addStation("bubbles", L("Bubbelbad", "Bubble Bath"), 0x35c9f2, new THREE.Vector3(-2.8, 0, -7.4));
      this.addStation("braid", L("Fläta & Rosett", "Braid & Bow"), 0xb172f5, new THREE.Vector3(2.8, 0, -7.4));
      this.addStation("sugar", L("Sockerbit & Gos", "Sugar Cube & Cuddles"), 0xffc93c, new THREE.Vector3(7.4, 0, -5.2));
    }

    this.teeMat.position.set(TEE_POS.x, 0.015, TEE_POS.z);
    this.readyRing.position.set(TEE_POS.x, 0.03, TEE_POS.z);
    this.tee.position.set(TEE_POS.x, 0.025, TEE_POS.z);
    this.scene.add(this.teeMat, this.readyRing, this.tee, this.ball, this.trail.line);
  }

  private addStation(id: StationId, label: string, color: number, pos: THREE.Vector3): void {
    const g = new THREE.Group();
    g.position.copy(pos);

    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.45 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 });

    // Glowing ground target ring
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.5, 1.95, 28),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.78, side: THREE.DoubleSide }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.04;
    g.add(ring);

    // Colorful station kiosk / prop
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.25, 0.42, 18), whiteMat);
    base.position.y = 0.21;
    base.castShadow = true;
    g.add(base);

    if (id === "brush") {
      // Grooming arch + giant pastel brush
      const arch = new THREE.Mesh(new THREE.TorusGeometry(1.22, 0.15, 10, 22, Math.PI), mat);
      arch.position.y = 1.42;
      for (const lx of [-1.22, 1.22]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 1.22, 10), whiteMat);
        leg.position.set(lx, 0.82, 0);
        leg.castShadow = true;
        g.add(leg);
      }
      const brushBack = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.34, 0.45), mat);
      brushBack.position.y = 0.85;
      const bristles = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.22, 0.38), whiteMat);
      bristles.position.y = 0.6;
      const fb = buildFlowerBox(1.3, 19);
      fb.position.set(0, 0, 1.05);
      if (this.day) {
        brushBack.scale.set(2.6, 2, 2);
        brushBack.position.y = 1.65;
        const handle = new THREE.Mesh(new THREE.CylinderGeometry(.19, .23, 1.65, 12), mat);
        handle.rotation.z = -1.32;
        handle.position.set(1.82, 1.82, 0);
        const teeth = new THREE.BoxGeometry(.14, .83, .68);
        for (let i = -5; i <= 5; i++) {
          const tooth = new THREE.Mesh(teeth, whiteMat);
          tooth.position.set(i * .21, .94, 0);
          g.add(tooth);
        }
        g.add(handle, brushBack);
      } else {
        g.add(arch, brushBack, bristles, fb);
      }
    } else if (id === "bubbles") {
      const woodTex = getRusticWoodTextures();
      const tub = new THREE.Mesh(
        new THREE.CylinderGeometry(1.12, 0.94, 0.96, 22),
        new THREE.MeshStandardMaterial({
          color: 0x32b8df,
          ...(woodTex?.bumpMap ? { bumpMap: woodTex.bumpMap, bumpScale: 0.03 } : {}),
          roughness: 0.32,
          metalness: 0.1,
        }),
      );
      tub.position.y = 0.86;
      tub.castShadow = true;
      const rim = new THREE.Mesh(
        new THREE.TorusGeometry(1.12, 0.08, 10, 24),
        new THREE.MeshStandardMaterial({ color: 0xf7f3ea, roughness: 0.45 }),
      );
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 1.34;
      const water = new THREE.Mesh(
        new THREE.CircleGeometry(1.06, 22),
        new THREE.MeshPhysicalMaterial({ color: 0x5be2ff, roughness: 0.06, metalness: 0.12, clearcoat: 1.0, envMapIntensity: 1.5 }),
      );
      water.rotation.x = -Math.PI / 2;
      water.position.y = 1.3;
      g.add(tub, rim, water);
      const bubbleMat = new THREE.MeshPhysicalMaterial({
        color: 0xb8f3ff,
        emissive: 0x38b6e6,
        emissiveIntensity: 0.3,
        roughness: 0.05,
        metalness: 0.12,
        clearcoat: 1.0,
        transparent: true,
        opacity: 0.62,
        envMapIntensity: 1.6,
      });
      for (let b = 0; b < 9; b++) {
        const ang = (b / 9) * Math.PI * 2;
        const dist = b < 6 ? 0.52 : 0.22;
        const bub = new THREE.Mesh(new THREE.SphereGeometry(0.2 + (b % 3) * 0.08, 14, 12), bubbleMat);
        bub.position.set(Math.cos(ang) * dist, 1.44 + (b % 3) * 0.18, Math.sin(ang) * dist);
        g.add(bub);
      }
      const steamTex = getSoftGlowTexture();
      if (steamTex) {
        for (let s = 0; s < 3; s++) {
          const steam = new THREE.Sprite(new THREE.SpriteMaterial({ map: steamTex, color: 0xfff8ee, transparent: true, opacity: 0.26, depthWrite: false }));
          steam.position.set((s - 1) * 0.45, 2.1 + s * 0.32, 0);
          steam.scale.set(1.5, 1.5, 1);
          g.add(steam);
        }
      }
    } else if (id === "braid") {
      // Lavender rosette & mirror stand
      const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 2.2, 10), mat);
      stand.position.y = 1.1;
      const rosette = new THREE.Mesh(
        new THREE.CylinderGeometry(0.68, 0.68, 0.14, 16),
        new THREE.MeshStandardMaterial({ color: 0xffd648, emissive: 0xffa810, emissiveIntensity: 0.85, roughness: 0.18, metalness: 0.86 }),
      );
      rosette.rotation.x = Math.PI / 2;
      rosette.position.set(0, 2.15, 0.15);
      const gem = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), mat);
      gem.position.set(0, 2.15, 0.25);
      g.add(stand, rosette, gem);
    } else {
      // Sunny yellow sugar cube & carrot treat table
      const table = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 0.9, 0.9, 16), mat);
      table.position.y = 0.85;
      table.castShadow = true;
      g.add(table);
      for (let c = 0; c < 4; c++) {
        const cube = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 0.32), whiteMat);
        cube.position.set(-0.35 + (c % 2) * 0.7, 1.48 + Math.floor(c / 2) * 0.32, -0.15 + (c % 2) * 0.3);
        g.add(cube);
      }
      const appleMesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.22, 12, 10),
        new THREE.MeshStandardMaterial({ color: 0xd8322a, roughness: 0.25, metalness: 0.08 }),
      );
      appleMesh.position.set(0.05, 1.48, 0.42);
      g.add(appleMesh);
      const carrotMat = new THREE.MeshStandardMaterial({ color: 0xf07820, roughness: 0.45 });
      for (const cx of [-0.55, 0.55]) {
        const carrot = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.52, 8), carrotMat);
        carrot.rotation.z = cx > 0 ? -1.15 : 1.15;
        carrot.position.set(cx, 1.42, 0.35);
        g.add(carrot);
      }
    }

    if (this.day) {
      const arrow = new THREE.Mesh(new THREE.ConeGeometry(.48, .74, 4), new THREE.MeshBasicMaterial({ color: id === "brush" ? 0xff1879 : 0x00cef5 }));
      arrow.rotation.z = Math.PI;
      arrow.position.y = 3.2;
      g.add(arrow);
      g.visible = id === "bubbles";
    }
    this.scene.add(g);
    this.stations.push({ id, label, color, pos, group: g, ring });
  }

  private spawnHorse(): void {
    if (this.day && this.horse) return;
    if (this.horse) this.horse.dispose();
    this.crownGroup = null;

    this.horse = new HorseActor(this.assets.sol, this.day ? "sol" : "sno");
    this.horse.position.copy(PONY_POS);
    this.horse.root.position.copy(PONY_POS);
    this.horse.root.rotation.y = 0.35;
    this.horse.play("Idle");
    this.horse.setLookTarget(TEE_POS.clone().setY(1.2));
    this.scene.add(this.horse.root);
    if (this.day) {
      this.care = new StableCare(this.horse.root);
      this.rinse = new LegRinse(this.horse.root, this.care.mudEdge);
    }
  }

  private attachFlowerCrown(): void {
    if (!this.horse) return;
    if (this.crownGroup) {
      this.crownGroup.removeFromParent();
      disposeObject3D(this.crownGroup);
    }
    const g = new THREE.Group();
    const palettes = [
      [0xff5d8f, 0xffd23f, 0xb172f5],
      [0x35c9f2, 0x3bceac, 0xffd23f],
      [0xff8552, 0xff5d8f, 0xffffff],
    ];
    const pal = palettes[this.crownColorIndex % palettes.length];
    this.crownColorIndex += 1;

    // Flower crown floating right over the pony's brow + rosette on shoulder
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const flower = new THREE.Mesh(
        new THREE.SphereGeometry(0.11, 8, 6),
        new THREE.MeshStandardMaterial({ color: pal[i % pal.length], roughness: 0.4 }),
      );
      flower.position.set(Math.cos(ang) * 0.28, 1.88, 0.55 + Math.sin(ang) * 0.28);
      g.add(flower);
    }
    const rosette = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.18, 0.06, 12),
      new THREE.MeshStandardMaterial({ color: pal[0], emissive: 0x331122, emissiveIntensity: 0.3 }),
    );
    rosette.rotation.z = Math.PI / 2;
    rosette.position.set(0.36, 1.32, 0.25);
    g.add(rosette);

    this.horse.root.add(g);
    this.crownGroup = g;
  }

  private spawnSpaParticles(kind: StationId): void {
    const center = PONY_POS;
    const count = kind === "bubbles" ? 28 : 22;
    const palette =
      kind === "brush"
        ? [0xffd23f, 0xfff5b8, 0xff9ad5]
        : kind === "bubbles"
          ? [0x9beeff, 0xd9f9ff, 0xffffff]
          : kind === "braid"
            ? [0xb172f5, 0xff5d8f, 0xffd23f]
            : [0xff5d8f, 0xff85a1, 0xffd23f];

    for (let i = 0; i < count; i++) {
      const geom =
        kind === "bubbles"
          ? new THREE.SphereGeometry(0.14 + Math.random() * 0.14, 10, 8)
          : new THREE.OctahedronGeometry(0.14, 0);
      const mat = new THREE.MeshBasicMaterial({
        color: palette[i % palette.length],
        transparent: kind === "bubbles",
        opacity: kind === "bubbles" ? 0.72 : 1,
      });
      const mesh = new THREE.Mesh(geom, mat);
      mesh.position.set(
        center.x + (Math.random() - 0.5) * 2.8,
        0.5 + Math.random() * 1.6,
        center.z + (Math.random() - 0.5) * 2.4,
      );
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 1.2,
          1.1 + Math.random() * 1.6,
          (Math.random() - 0.5) * 1.2,
        ),
        life: 0,
        maxLife: 1.3 + Math.random() * 0.7,
        wobble: Math.random() * Math.PI * 2,
      });
    }
  }

  private clearParticles(): void {
    for (const p of this.particles) {
      this.scene.remove(p.mesh);
      p.mesh.geometry.dispose();
      (p.mesh.material as THREE.Material).dispose();
    }
    this.particles = [];
  }

  selectCare(station: "bubbles" | "brush", fromRinse = false): void {
    if (!this.day) return;
    this.dayStation = station;
    this.setupReady(fromRinse);
  }

  private approachCare(seconds: number) {
    this.phase = "approach";
    this.approachDuration = seconds;
    this.pamperTimer = 0;
    this.approachEye.copy(this.camera.position);
    this.approachRotation.copy(this.camera.quaternion);
  }

  private setupReady(fromRinse = false): void {
    this.sun.shadow.autoUpdate = true;
    const grooming = this.day && this.dayStation === "brush";
    this.care?.restoreLeg();
    if (!fromRinse) this.rinse?.reset();
    if (this.care) {
      this.care.root.visible = grooming;
      this.care.mudEdge.setScalar(.535);
    }
    if (this.day) {
      this.clearParticles();
      this.ambientBubbles.visible = this.dayStation === "bubbles";
      for (const station of this.stations) {
        station.group.visible = !grooming && station.id === this.dayStation;
        station.ring.visible = station.group.visible;
      }
    }
    if (grooming && this.horse && this.care) {
      this.ball.visible = this.tee.visible = this.readyRing.visible = false;
      this.trail.clear();
      this.horse.root.rotation.y = Math.PI / 2;
      this.horse.setLookTarget(null);
      this.horse.play("Idle");
      this.care.start(this.camera, fromRinse ? this.camLook : undefined);
      if (fromRinse) this.approachCare(1.05);
      return;
    }
    this.ball.position.set(TEE_POS.x, 0.15, TEE_POS.z);
    this.ball.visible = true;
    this.tee.visible = true;
    this.readyRing.visible = true;
    this.trail.clear();
    if (this.horse) {
      this.horse.root.rotation.y = 0.3;
      this.horse.play("Idle");
      this.horse.setLookTarget(TEE_POS.clone().setY(1.2));
    }
    this.camera.position.set(0, 3.2, TEE_POS.z + 6.3);
    this.camLook.set(0, 1.4, -4.5);
    this.camera.lookAt(this.camLook);
  }

  start(): void {
    this.restart();
  }

  restart(): void {
    this.shots = 0;
    this.happiness = 0;
    this.dayStation = "bubbles";
    this.lastStation = null;
    this.activeStation = null;
    this.ballState = null;
    this.clearParticles();
    this.ctx.setChoice(null);
    this.ctx.showResults(false);
    this.ctx.showStats(null);
    this.spawnHorse();
    this.setupReady();
    this.phase = "ready";
    this.ctx.setHint(L("💖 Pyssla om ponnyn!", "💖 Pamper the pony!"));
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
    }
  }

  /** Shift + click: the ball is played to the spot under the mouse. */
  clickTarget(event: PointerEvent): ClickSpot | null {
    if (this.phase !== "ready") return null;
    const spot = groundUnderPointer(event, this.camera, TEE_POS, { ground: 0, reach: 40, solids: this.stations.map((s) => s.group), scene: this.scene });
    clampAlongShot(spot, TEE_POS, { minZ: -12.5 });
    return spot;
  }

  onShot(event: ShotEvent): void {
    if (this.phase !== "ready") return;
    this.shots += 1;
    if (this.carePending && this.care) {
      this.pamperTimer = 0;
      this.care!.stroke(event.direction,event.loft,event.speed);
      this.phase = "care";
      this.lastStation = "brush";
      this.audio.whoosh();
      this.ctx.setHint(this.careHint);
      return;
    }
    this.rinse?.direct(event.direction,event.loft);
    const target = this.day
      ? this.stations.find(s => s.id === this.dayStation)?.pos
      : event.landAt;
    const click = target ? planToRest({ x: TEE_POS.x, y: 0.15, z: TEE_POS.z }, target) : null;
    this.roll = click?.roll ?? null;
    const launch = launchFromShot(event);
    this.ballState = click?.ball ?? createBallState(
      { x: TEE_POS.x, y: 0.15, z: TEE_POS.z },
      clamp(launch.ballSpeedMs * 0.45, 7, 30),
      clamp(launch.launchAngle, 0.06, 0.48),
      clamp(launch.direction * 0.8, -0.78, 0.78),
      launch.backspinRpm,
      launch.sidespinRpm,
    );
    this.tee.visible = false;
    this.readyRing.visible = false;
    this.flightTimer = 0;
    this.activeStation = null;
    this.phase = "flight";
    this.audio.whoosh();
    this.ctx.setHint(L("Bollen rullar mot spa-stationerna!", "The ball rolls toward the spa stations!"));
  }

  private activateStation(station: SpaStation): void {
    kidsResult("hit", kidsScreenOf(station.pos ?? this.ball.position, this.camera));
    this.activeStation = station;
    this.lastStation = station.id;
    this.happiness += 1;
    this.pamperTimer = 0;
    this.phase = "pamper";
    if (this.rinse && station.id === "bubbles") {
      this.ball.visible = false;
      this.trail.clear();
      this.ambientBubbles.visible = false;
      station.group.visible = false;
      this.horse?.setLookTarget(null);
      this.horse?.play("Idle_Headlow");
      this.ctx.setHint(L("Skölj benen på Sol", "Rinse Sol’s legs"));
      return;
    }
    this.spawnSpaParticles(station.id);

    if (station.id === "brush") {
      this.audio.nicker();
      this.horse?.play("Idle_2");
      this.ctx.setHint(this.day ? L("Sol glänser!", "Sol shines!") : L("Borsta! Snös päls glittrar som guld! ✨", "Brush! Snö's coat sparkles like gold! ✨"));
    } else if (station.id === "bubbles") {
      this.audio.cheer();
      this.horse?.play("Idle_HitReact_Left");
      this.horse?.celebrate(1.15);
      this.ctx.setHint(L("Bubbelbad! Såpbubblor överallt! 🫧", "Bubble Bath! Soap bubbles everywhere! 🫧"));
    } else if (station.id === "braid") {
      this.attachFlowerCrown();
      this.audio.cheer();
      this.horse?.play("Idle_2");
      this.ctx.setHint(L("Fläta & Rosett! Snö fick en fin blomsterkrans! 🌸", "Braid & Bow! Snö got a lovely flower crown! 🌸"));
    } else {
      this.audio.eat();
      this.audio.nicker();
      this.horse?.play("Eating");
      this.ctx.setHint(L("Sockerbit & Gos! Snö dansar av glädje! 💖", "Sugar Cube & Cuddles! Snö dances with joy! 💖"));
    }

    this.ctx.showStats({
      shotLabel: L("Pyssel ", "Pamper ") + this.shots + " · " + station.label,
      measured: false,
      distanceM: Math.round(station.pos.distanceTo(TEE_POS)),
      ballSpeedMs: 0,
      launchAngleDeg: 0,
      scoreLabel: L("Lycka", "Happiness"),
      scoreValue: "❤️ " + this.happiness,
    });
  }

  private steamClock = 0;
  update(dt: number): void {
    this.sun.shadow.autoUpdate = true;
    this.fx.update(dt);
    this.steamClock += dt;
    if (this.steamClock >= 0.35 && !this.day) {
      this.steamClock = 0;
      this.fx.emitSteam(new THREE.Vector3(PONY_POS.x + 2.4, 0.35, PONY_POS.z - 0.6), 0xfff5fb, 1);
    }
    this.clock += dt;
    this.care?.restoreLeg();
    this.horse?.update(dt);

    if (this.care?.root.visible) {
      if (this.phase === "approach") {
        this.pamperTimer += dt;
        const t = Math.min(1, this.pamperTimer / this.approachDuration);
        const ease = THREE.MathUtils.smoothstep(t, 0, 1);
        if (this.care.step === 0 && this.care.part === 0) this.rinse?.dry(ease);
        this.care.frame(this.camera, 0, 1, t);
        this.camera.position.lerp(this.approachEye, 1 - ease);
        this.camera.quaternion.slerp(this.approachRotation, 1 - ease);
        if (t >= 1) {
          this.phase = "ready";
          this.ctx.setHint(this.careHint);
        }
        return;
      }
      const active = this.phase === "care";
      if (active) this.pamperTimer += dt;
      const duration = [2.05, 2.2, 3.2, 2.5][this.care.step];
      this.care.frame(this.camera, active ? this.pamperTimer / duration : 0, 1-Math.exp(-7*dt));
      if (active && this.pamperTimer >= duration) {
        this.care.advance();
        if (this.carePending) {
          this.approachCare(.62);
          this.care.frame(this.camera, 0, 0, 0);
        } else this.phase = "ready";
        this.audio.nicker();
        this.ctx.setHint(this.carePending ? this.careHint : L("Sol är redo för ridturen!", "Sol is ready to ride!"));
      }
      return;
    }
    // Gentle pulse on station rings
    for (let i = 0; i < this.stations.length; i++) {
      const s = this.stations[i];
      const sc = 0.94 + Math.sin(this.clock * 3 + i) * 0.07;
      const active = s.id === this.dayStation;
      s.ring.visible = !this.day || active;
      s.ring.scale.setScalar(this.day ? sc * 1.22 : sc);
    }

    // Update spa particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      p.mesh.position.x += (p.vel.x + Math.sin(this.clock * 4 + p.wobble) * 0.45) * dt;
      p.mesh.position.y += p.vel.y * dt;
      p.mesh.position.z += p.vel.z * dt;
      p.mesh.rotation.y += 3 * dt;
      p.mesh.scale.setScalar(Math.max(0.01, 1 - p.life / p.maxLife));
      if (p.life >= p.maxLife) {
        this.scene.remove(p.mesh);
        p.mesh.geometry.dispose();
        (p.mesh.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
      }
    }

    if (this.phase === "flight" && this.ballState) {
      this.flightTimer += dt;
      const step = stepBall(this.ballState, dt, 0.095);
      this.roll?.follow(this.ballState, step, dt);
      this.ball.position.set(this.ballState.pos.x, this.ballState.pos.y, this.ballState.pos.z);
      this.trail.push(this.ball.position.x, this.ball.position.y, this.ball.position.z);

      // (a ball sent to a clicked spot is let through to it)
      for (const s of this.roll ? [] : this.stations) {
        if (Math.hypot(this.ball.position.x - s.pos.x, this.ball.position.z - s.pos.z) <= 2.4) {
          this.ballState = null;
          this.activateStation(s);
          return;
        }
      }

      if (step.stopped || this.flightTimer >= (this.roll ? 9 : 1.75) || this.ball.position.z < -13) {
        // Forgiving: pick the station closest to the ball's X/Z!
        let best = this.stations[0];
        let bestDist = Infinity;
        for (const s of this.stations) {
          const ballAng = Math.atan2(this.ball.position.x - TEE_POS.x, TEE_POS.z - this.ball.position.z); const stAng = Math.atan2(s.pos.x - TEE_POS.x, TEE_POS.z - s.pos.z); const d = Math.abs(ballAng - stAng);
          if (d < bestDist) {
            bestDist = d;
            best = s;
          }
        }
        this.ballState = null;
        if (best) this.activateStation(best);
      }
    } else if (this.phase === "pamper" && this.horse) {
      this.pamperTimer += dt;
      if (this.rinse && this.activeStation?.id === "bubbles") {
        const t = Math.min(1,this.pamperTimer / 3.6);
        this.horse.root.rotation.y = .3 + (Math.PI/2 - .3)*THREE.MathUtils.smoothstep(t,0,.2);
        this.rinse.frame(t,this.camera,this.camLook,PONY_POS,dt);
        if (t >= 1) {
          this.audio.nicker();
          // Hold the close shot until the day switches to hoof picking.
          this.phase = "ready";
        }
        return;
      }
      // Happy spin dance on sugar station, gentle joyful sway on others
      if (this.activeStation?.id === "sugar") {
        this.horse.root.rotation.y += dt * 3.8;
      } else {
        this.horse.root.rotation.y = 0.3 + Math.sin(this.pamperTimer * 4.5) * 0.35;
      }
      const zoomCam = new THREE.Vector3(1.6, 1.58, PONY_POS.z + 3.2);
      this.camera.position.lerp(zoomCam, 1 - Math.exp(-4.5 * dt));
      this.camLook.lerp(new THREE.Vector3(PONY_POS.x, 1.35, PONY_POS.z), 1 - Math.exp(-5 * dt));
      this.camera.lookAt(this.camLook);

      if (this.pamperTimer >= 1.55) {
        this.setupReady();
        this.phase = "ready";
        this.ctx.setHint(L("Ponnyspa · ❤️ ", "Pony Spa · ❤️ ") + this.happiness + L(" · Slå mot nästa station!", " · Aim for the next station!"));
      }
    } else if (this.phase === "ready") {
      this.readyRing.scale.setScalar(0.92 + Math.sin(this.clock * 4) * 0.1);
    }
  }

  render(renderer: THREE.WebGLRenderer): void {
    if (this.horse) this.rinse?.trackCoat(this.horse.root);
    cosyRender(renderer, this.scene);
    renderer.render(this.scene, this.camera);
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  dispose(): void {
    this.fx.dispose();
    this.clearParticles();
    this.rinse?.dispose();
    this.care?.dispose();
    this.horse?.dispose();
    this.horse = null;
    this.crownGroup = null;
    disposeObject3D(this.scene);
  }
}

