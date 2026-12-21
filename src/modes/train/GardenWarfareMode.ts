import * as THREE from "three";
import type { GameAudio } from "../../core/audio";
import type { BallReadyEvent, ShotEvent } from "../../core/events";
import { clamp } from "../../core/events";
import { BALL_RADIUS, createBallState, stepBall, type BallState } from "../../physics/golfBall";
import { launchFromShot } from "../../physics/launch";
import { createSkyDome, makeCanvasTexture } from "../../render/sky";
import { AaaFxSystem, CameraShake, createAaaSceneHandle } from "../shared/aaaVisuals";
import { getMeadowGrassTextures, getRusticWoodTextures } from "../shared/proceduralTextures";
import {
  BallTrail,
  createGolfTee,
  createReadyRing,
  createTeeMat,
  disposeObject3D,
} from "../shared/golfBallMesh";
import type { GameMode, ModeContext, ShotStatsView } from "../types";

type Phase = "ready" | "shot" | "resolve" | "milestone";
export type ZombieKind = "normal" | "cone" | "bucket" | "boss";
export type PowerUpKind = "chili" | "ice" | "cherry";

type ZombieEntity = {
  kind: ZombieKind;
  group: THREE.Group;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  head: THREE.Object3D;
  hat: THREE.Object3D | null;
  iceBlock: THREE.Mesh;
  x: number;
  z: number;
  baseY: number;
  speed: number;
  wobblePhase: number;
  hp: number;
  frozenTimer: number;
  knocked: boolean;
  flyTimer: number;
  vel: THREE.Vector3;
  angVel: THREE.Vector3;
  hatDetached: boolean;
  hatPos: THREE.Vector3;
  hatVel: THREE.Vector3;
  hatAngVel: THREE.Vector3;
};

type PowerUpEntity = {
  kind: PowerUpKind;
  group: THREE.Group;
  ring: THREE.Mesh;
  x: number;
  z: number;
  active: boolean;
  bobPhase: number;
};

type PlantDefender = {
  kind: "sunflower" | "peashooter";
  group: THREE.Group;
  head: THREE.Object3D;
  baseY: number;
  phase: number;
  cheerTimer: number;
};

type Particle = {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  angVel: THREE.Vector3;
  life: number;
  maxLife: number;
  gravity: number;
};

type BlastRing = {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
  maxScale: number;
};

const CHECKIN_EVERY = 10;
const TEE_POS = new THREE.Vector3(0, 0.22, 0);
const FENCE_LIMIT_Z = -6.2;
const LAWN_HALF_W = 12.0;

export class GardenWarfareMode implements GameMode {
  readonly id = "tradgardskriget" as const;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(54, 16 / 9, 0.1, 360);

  private readonly audio: GameAudio;
  private readonly ctx: ModeContext;

  private readonly peaGroup = new THREE.Group();
  private readonly peaCore: THREE.Mesh;
  private readonly peaGlow: THREE.Mesh;
  private readonly tee = createGolfTee(0.18);
  private readonly teeMat = createTeeMat(0.56, 0x3ba832);
  private readonly readyRing = createReadyRing(0x9dff3b, 0.48);
  private readonly trail = new BallTrail(0x9dff3b, 110);

  private readonly zombies: ZombieEntity[] = [];
  private readonly powerUps: PowerUpEntity[] = [];
  private readonly plants: PlantDefender[] = [];
  private readonly clouds: THREE.Group[] = [];
  private readonly particles: Particle[] = [];
  private readonly blastRings: BlastRing[] = [];
  private readonly zombieContainer = new THREE.Group();
  private readonly powerUpContainer = new THREE.Group();
  private readonly fxContainer = new THREE.Group();
  private readonly aaa = createAaaSceneHandle(this.scene, "stadium-day");
  private readonly fx = new AaaFxSystem(160);
  private readonly camShake = new CameraShake();

  private readonly camPos = new THREE.Vector3(0, 3.6, 6.6);
  private readonly camLook = new THREE.Vector3(0, 1.5, -24);
  private readonly camTargetPos = new THREE.Vector3(0, 3.6, 6.6);
  private readonly camTargetLook = new THREE.Vector3(0, 1.5, -24);

  phase: Phase = "ready";
  shots = 0;
  wave = 1;
  wavesCleared = 0;
  zombiesKnocked = 0;
  powerUpsTriggered = 0;
  bossesDefeated = 0;
  score = 0;
  lastShotKnocked = 0;
  lastPowerUp: PowerUpKind | null = null;

  private ballState: BallState | null = null;
  private shotTime = 0;
  private shotBounces = 0;
  private bonusHopDone = false;
  private shotPeakY = 0;
  private shotLaunchSpeedMs = 0;
  private shotLaunchAngleDeg = 0;
  private shotMeasured = false;
  private resolveTimer = 0;
  private waveClearDelay = 0;
  private clock = 0;
  private shieldFlashTimer = 0;
  private shieldLineMat: THREE.MeshBasicMaterial | null = null;

  constructor(audio: GameAudio, ctx: ModeContext) {
    this.audio = audio;
    this.ctx = ctx;

    this.peaCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.19, 18, 14),
      new THREE.MeshStandardMaterial({
        color: 0x7eff3b,
        emissive: 0x2d8a12,
        emissiveIntensity: 0.55,
        roughness: 0.25,
      }),
    );
    this.peaGlow = new THREE.Mesh(
      new THREE.SphereGeometry(0.3, 14, 12),
      new THREE.MeshBasicMaterial({
        color: 0xd8ff66,
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
      }),
    );
    this.peaGroup.add(this.peaCore, this.peaGlow);

    this.buildGardenWorld();
    this.buildDefendingPlants();
    this.scene.add(this.zombieContainer, this.powerUpContainer, this.fxContainer, this.fx.group);

    this.teeMat.position.set(0, 0.015, 0);
    this.tee.position.set(0, 0.01, 0);
    this.readyRing.position.set(0, 0.03, 0);
    this.peaGroup.position.copy(TEE_POS);
    this.scene.add(this.teeMat, this.tee, this.readyRing, this.peaGroup, this.trail.line);

    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  private buildGardenWorld(): void {
    this.scene.background = new THREE.Color(0x7fd4ff);
    this.scene.fog = new THREE.Fog(0x9ee2ff, 88, 235);
    this.scene.add(createSkyDome(0x2392f7, 0x9fe4ff, 0x56b843));

    // Cheerful sunny lighting with crisp 2048x2048 shadows
    this.scene.add(new THREE.HemisphereLight(0xd8f5ff, 0x4aa338, 1.05));
    const sunLight = new THREE.DirectionalLight(0xfff5d6, 1.55);
    sunLight.position.set(26, 44, 18);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(2048, 2048);
    sunLight.shadow.camera.near = 6;
    sunLight.shadow.camera.far = 140;
    sunLight.shadow.camera.left = -28;
    sunLight.shadow.camera.right = 28;
    sunLight.shadow.camera.top = 18;
    sunLight.shadow.camera.bottom = -86;
    sunLight.shadow.bias = -0.0004;
    sunLight.shadow.normalBias = 0.03;
    this.scene.add(sunLight);

    // Cartoon sun + halo
    const sunGroup = new THREE.Group();
    const sunCore = new THREE.Mesh(
      new THREE.SphereGeometry(6.4, 20, 16),
      new THREE.MeshBasicMaterial({ color: 0xfff078 }),
    );
    const sunHalo = new THREE.Mesh(
      new THREE.SphereGeometry(9.5, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0xffe46b, transparent: true, opacity: 0.24, depthWrite: false }),
    );
    sunGroup.add(sunCore, sunHalo);
    sunGroup.position.set(46, 46, -118);
    this.scene.add(sunGroup);

    // Fluffy drifting cartoon clouds
    const cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92 });
    const cloudPositions = [
      [-48, 34, -95, 1.3],
      [-14, 38, -115, 1.1],
      [22, 32, -98, 1.25],
      [58, 36, -108, 1.0],
      [-62, 28, -68, 0.9],
      [64, 30, -72, 0.95],
    ];
    for (const [cx, cy, cz, scale] of cloudPositions) {
      const cloud = new THREE.Group();
      const puffs = [
        [0, 0, 0, 4.2],
        [-3.5, -0.6, 0.5, 3.1],
        [3.6, -0.4, -0.3, 3.4],
        [1.2, 1.8, 0.2, 3.0],
      ];
      for (const [px, py, pz, r] of puffs) {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), cloudMat);
        puff.position.set(px, py, pz);
        cloud.add(puff);
      }
      cloud.position.set(cx, cy, cz);
      cloud.scale.setScalar(scale);
      this.clouds.push(cloud);
      this.scene.add(cloud);
    }

    // Surrounding neighborhood grass hills
    const outerGround = new THREE.Mesh(
      new THREE.PlaneGeometry(320, 320),
      new THREE.MeshStandardMaterial({ color: 0x4db840, roughness: 0.95 }),
    );
    outerGround.rotation.x = -Math.PI / 2;
    outerGround.position.set(0, -0.05, -60);
    this.scene.add(outerGround);

    // Classic PvZ checkered lawn!
    const lawnTex = makeCanvasTexture(512, (ctx, size) => {
      const cells = 4;
      const step = size / cells;
      for (let y = 0; y < cells; y++) {
        for (let x = 0; x < cells; x++) {
          ctx.fillStyle = (x + y) % 2 === 0 ? "#49bd3f" : "#62d64f";
          ctx.fillRect(x * step, y * step, step, step);
          // Subtle playful grass blades
          ctx.fillStyle = (x + y) % 2 === 0 ? "#3ea835" : "#56c444";
          for (let i = 0; i < 24; i++) {
            const gx = x * step + ((i * 37) % Math.floor(step));
            const gy = y * step + ((i * 53) % Math.floor(step));
            ctx.fillRect(gx, gy, 3, 10);
          }
        }
      }
    });
    const grassPbr = getMeadowGrassTextures();
    const woodPbr = getRusticWoodTextures();
    const lawnBump = grassPbr?.bumpMap ? grassPbr.bumpMap.clone() : undefined;
    const lawnRough = grassPbr?.roughnessMap ? grassPbr.roughnessMap.clone() : undefined;
    if (lawnBump) {
      lawnBump.repeat.set(6, 16);
      lawnBump.needsUpdate = true;
    }
    if (lawnRough) {
      lawnRough.repeat.set(6, 16);
      lawnRough.needsUpdate = true;
    }
    lawnTex.repeat.set(4, 11);
    const lawn = new THREE.Mesh(
      new THREE.PlaneGeometry(29, 86),
      new THREE.MeshStandardMaterial({
        map: lawnTex,
        ...(lawnBump ? { bumpMap: lawnBump, bumpScale: 0.06 } : {}),
        ...(lawnRough ? { roughnessMap: lawnRough } : {}),
        roughness: 0.86,
      }),
    );
    lawn.rotation.x = -Math.PI / 2;
    lawn.position.set(0, 0.0, -39);
    lawn.receiveShadow = true;
    this.scene.add(lawn);

    // Cozy stone patio under the tee
    const patioTex = makeCanvasTexture(256, (ctx, size) => {
      ctx.fillStyle = "#d9c6a3";
      ctx.fillRect(0, 0, size, size);
      ctx.strokeStyle = "#b59d78";
      ctx.lineWidth = 4;
      for (let y = 0; y < 4; y++) {
        for (let x = 0; x < 4; x++) {
          const offset = (y % 2) * 32;
          ctx.strokeRect(((x * 64 + offset) % size), y * 64, 64, 64);
        }
      }
    });
    patioTex.repeat.set(3, 2);
    const patio = new THREE.Mesh(
      new THREE.PlaneGeometry(16, 10),
      new THREE.MeshStandardMaterial({ map: patioTex, roughness: 0.86 }),
    );
    patio.rotation.x = -Math.PI / 2;
    patio.position.set(0, 0.01, 2.2);
    patio.receiveShadow = true;
    this.scene.add(patio);

    // Sunny garden shield line in front of plants
    this.shieldLineMat = new THREE.MeshBasicMaterial({
      color: 0xfff078,
      transparent: true,
      opacity: 0.42,
    });
    const shieldLine = new THREE.Mesh(new THREE.PlaneGeometry(27, 0.32), this.shieldLineMat);
    shieldLine.rotation.x = -Math.PI / 2;
    shieldLine.position.set(0, 0.025, FENCE_LIMIT_Z);
    this.scene.add(shieldLine);

    // White picket fences along both sides of the lawn
    const fenceMat = new THREE.MeshStandardMaterial({
      color: 0xfbfaf5,
      ...(woodPbr?.bumpMap ? { bumpMap: woodPbr.bumpMap, bumpScale: 0.03 } : {}),
      roughness: 0.62,
    });
    const picketGeo = new THREE.BoxGeometry(0.18, 1.55, 0.28);
    const tipGeo = new THREE.ConeGeometry(0.16, 0.32, 4);
    const railGeo = new THREE.BoxGeometry(0.12, 0.14, 78);

    for (const side of [-1, 1]) {
      const fx = side * 14.5;
      const topRail = new THREE.Mesh(railGeo, fenceMat);
      topRail.position.set(fx, 1.2, -35);
      const lowRail = new THREE.Mesh(railGeo, fenceMat);
      lowRail.position.set(fx, 0.45, -35);
      this.scene.add(topRail, lowRail);

      for (let z = 3; z >= -72; z -= 1.25) {
        const picket = new THREE.Mesh(picketGeo, fenceMat);
        picket.position.set(fx, 0.78, z);
        const tip = new THREE.Mesh(tipGeo, fenceMat);
        tip.position.set(fx, 1.71, z);
        tip.rotation.y = Math.PI / 4;
        this.scene.add(picket, tip);
      }
    }

    // Back garden wooden fence & colorful suburban street behind zombies
    const backFenceMat = new THREE.MeshStandardMaterial({
      color: woodPbr ? 0xd2b393 : 0x9b6639,
      ...(woodPbr ? { map: woodPbr.map, ...(woodPbr.bumpMap ? { bumpMap: woodPbr.bumpMap, bumpScale: 0.06 } : {}) } : {}),
      roughness: 0.82,
    });
    for (let x = -15; x <= 15; x += 2.2) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.8, 0.25), backFenceMat);
      post.position.set(x, 0.9, -74);
      this.scene.add(post);
    }

    // Colorful flower beds inside the picket fences
    const flowerColors = [0xff4fa3, 0xffe14d, 0xff7b38, 0x9d6bff, 0xff5252];
    const stemMat = new THREE.MeshStandardMaterial({ color: 0x2d8f34, roughness: 0.8 });
    const soilMat = new THREE.MeshStandardMaterial({ color: 0x6b4426, roughness: 0.95 });
    for (const side of [-1, 1]) {
      const bed = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.18, 66), soilMat);
      bed.position.set(side * 13.4, 0.08, -36);
      this.scene.add(bed);

      for (let i = 0; i < 24; i++) {
        const z = -6 - i * 2.6;
        const fx = side * (13.0 + (i % 2) * 0.6);
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.55, 6), stemMat);
        stem.position.set(fx, 0.42, z);
        const petalMat = new THREE.MeshStandardMaterial({
          color: flowerColors[(i + (side > 0 ? 2 : 0)) % flowerColors.length],
          roughness: 0.55,
        });
        const bloom = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), petalMat);
        bloom.scale.set(1.2, 0.65, 1.2);
        bloom.position.set(fx, 0.72, z);
        this.scene.add(stem, bloom);
      }
    }

    // Quirky Garden Gnomes guarding the lawn corners!
    this.addGardenGnome(-12.2, -7.2, 0.35);
    this.addGardenGnome(12.2, -7.2, -0.35);
    this.addGardenGnome(-12.4, -26, 0.4);
    this.addGardenGnome(12.4, -26, -0.4);

    // Cozy cartoon suburban houses framing the sides & horizon
    this.addSuburbanHouse(-24, -14, 0xfff0c2, 0xd9483b, Math.PI * 0.14);
    this.addSuburbanHouse(24, -16, 0xd6f0ff, 0x3b6fd9, -Math.PI * 0.14);
    this.addSuburbanHouse(-28, -58, 0xffe0d6, 0xe07a2f, Math.PI * 0.08);
    this.addSuburbanHouse(29, -62, 0xe5ffd6, 0xb8408a, -Math.PI * 0.1);
    this.addSuburbanHouse(0, -96, 0xfff4cc, 0xd6453a, 0);

    // Rolling cartoon hills & lush trees in background
    const hillMat = new THREE.MeshStandardMaterial({ color: 0x3da83a, roughness: 0.92 });
    const hills = [
      [-55, -8, -118, 38, 18, 28],
      [0, -9, -135, 48, 22, 32],
      [58, -8, -120, 40, 19, 28],
    ];
    for (const [hx, hy, hz, sx, sy, sz] of hills) {
      const hill = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), hillMat);
      hill.position.set(hx, hy, hz);
      hill.scale.set(sx, sy, sz);
      this.scene.add(hill);
    }

    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x7a4a24, roughness: 0.9 });
    const leafMats = [
      new THREE.MeshStandardMaterial({ color: 0x2ea63a, roughness: 0.8 }),
      new THREE.MeshStandardMaterial({ color: 0x45bf3d, roughness: 0.8 }),
      new THREE.MeshStandardMaterial({ color: 0x248f38, roughness: 0.8 }),
    ];
    const treeSpots = [
      [-18, -32], [-21, -48], [-19, -72], [-34, -36],
      [18, -34], [21, -50], [19, -74], [34, -38],
      [-12, -84], [14, -86], [-28, -88], [28, -88],
    ];
    for (let i = 0; i < treeSpots.length; i++) {
      const [tx, tz] = treeSpots[i];
      const tree = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.58, 3.6, 8), trunkMat);
      trunk.position.y = 1.8;
      const crown1 = new THREE.Mesh(new THREE.SphereGeometry(2.3, 12, 10), leafMats[i % leafMats.length]);
      crown1.position.set(0, 4.4, 0);
      const crown2 = new THREE.Mesh(new THREE.SphereGeometry(1.6, 10, 8), leafMats[(i + 1) % leafMats.length]);
      crown2.position.set(1.1, 3.8, 0.6);
      const crown3 = new THREE.Mesh(new THREE.SphereGeometry(1.5, 10, 8), leafMats[(i + 2) % leafMats.length]);
      crown3.position.set(-1.1, 3.9, -0.5);
      tree.add(trunk, crown1, crown2, crown3);
      tree.position.set(tx, 0, tz);
      const s = 0.85 + (i % 3) * 0.22;
      tree.scale.setScalar(s);
      this.scene.add(tree);
    }
  }

  private addGardenGnome(x: number, z: number, rotY: number): void {
    const gnome = new THREE.Group();
    const tunic = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.42, 0.72, 10),
      new THREE.MeshStandardMaterial({ color: 0x2a78e4, roughness: 0.7 }),
    );
    tunic.position.y = 0.36;
    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.26, 10, 10),
      new THREE.MeshStandardMaterial({ color: 0xffd5b0, roughness: 0.6 }),
    );
    head.position.y = 0.88;
    const beard = new THREE.Mesh(
      new THREE.ConeGeometry(0.22, 0.45, 8),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 }),
    );
    beard.rotation.x = Math.PI;
    beard.position.set(0, 0.66, 0.16);
    const hat = new THREE.Mesh(
      new THREE.ConeGeometry(0.28, 0.75, 10),
      new THREE.MeshStandardMaterial({ color: 0xe63535, roughness: 0.55 }),
    );
    hat.position.y = 1.4;
    gnome.add(tunic, head, beard, hat);
    gnome.position.set(x, 0, z);
    gnome.rotation.y = rotY;
    this.scene.add(gnome);
  }

  private addSuburbanHouse(x: number, z: number, wallColor: number, roofColor: number, rotY: number): void {
    const house = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(10, 6.4, 8),
      new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.82 }),
    );
    body.position.y = 3.2;
    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(7.8, 4.2, 4),
      new THREE.MeshStandardMaterial({ color: roofColor, roughness: 0.72 }),
    );
    roof.rotation.y = Math.PI / 4;
    roof.position.y = 8.4;
    const door = new THREE.Mesh(
      new THREE.BoxGeometry(1.6, 2.9, 0.25),
      new THREE.MeshStandardMaterial({ color: 0x8a4b24, roughness: 0.75 }),
    );
    door.position.set(0, 1.45, 4.05);
    const winMat = new THREE.MeshStandardMaterial({ color: 0x9ce8ff, emissive: 0x3b7899, emissiveIntensity: 0.25 });
    for (const wx of [-2.8, 2.8]) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.6, 0.22), winMat);
      win.position.set(wx, 3.8, 4.05);
      house.add(win);
    }
    house.add(body, roof, door);
    house.position.set(x, 0, z);
    house.rotation.y = rotY;
    this.scene.add(house);
  }

  private buildDefendingPlants(): void {
    // 2 cheerful Sunflowers & 2 Peashooters flanking the tee!
    this.plants.push(this.createSunflower(-4.3, -3.7, 0));
    this.plants.push(this.createSunflower(4.3, -3.7, 1.8));
    this.plants.push(this.createPeashooter(-2.55, -4.5, 0.6));
    this.plants.push(this.createPeashooter(2.55, -4.5, 2.4));
    for (const p of this.plants) this.scene.add(p.group);
    for (const p of this.plants) {
      p.group.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) obj.castShadow = true;
      });
    }
  }

  private createSunflower(x: number, z: number, phase: number): PlantDefender {
    const group = new THREE.Group();
    const stemMat = new THREE.MeshStandardMaterial({ color: 0x37a832, roughness: 0.65 });
    const pot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 0.4, 0.5, 10),
      new THREE.MeshStandardMaterial({ color: 0xc96532, roughness: 0.8 }),
    );
    pot.position.y = 0.25;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 1.2, 8), stemMat);
    stem.position.y = 0.95;

    for (const side of [-1, 1]) {
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 6), stemMat);
      leaf.scale.set(1.4, 0.3, 0.7);
      leaf.position.set(side * 0.38, 0.72, 0);
      leaf.rotation.z = side * 0.35;
      group.add(leaf);
    }

    const head = new THREE.Group();
    head.position.set(0, 1.65, 0);
    const face = new THREE.Mesh(
      new THREE.SphereGeometry(0.52, 14, 12),
      new THREE.MeshStandardMaterial({ color: 0x6b3e1a, roughness: 0.65 }),
    );
    face.scale.set(1, 1, 0.58);
    head.add(face);

    const petalMat = new THREE.MeshStandardMaterial({
      color: 0xffd52e,
      emissive: 0x805500,
      emissiveIntensity: 0.2,
      roughness: 0.45,
    });
    for (let i = 0; i < 12; i++) {
      const angle = (i / 12) * Math.PI * 2;
      const petal = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), petalMat);
      petal.scale.set(0.75, 1.5, 0.35);
      petal.position.set(Math.cos(angle) * 0.62, Math.sin(angle) * 0.62, -0.02);
      petal.rotation.z = angle - Math.PI / 2;
      head.add(petal);
    }

    // Cute eyes on both sides (so visible from tee and lawn!)
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x1a120a });
    const shineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), eyeMat);
      eye.position.set(s * 0.18, 0.12, 0.28);
      const shine = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 6), shineMat);
      shine.position.set(s * 0.16, 0.15, 0.35);
      head.add(eye, shine);
    }

    group.add(pot, stem, head);
    group.position.set(x, 0, z);
    // Face slightly toward the lawn & tee
    group.rotation.y = x < 0 ? 0.35 : -0.35;
    return { kind: "sunflower", group, head, baseY: 0, phase, cheerTimer: 0 };
  }

  private createPeashooter(x: number, z: number, phase: number): PlantDefender {
    const group = new THREE.Group();
    const greenMat = new THREE.MeshStandardMaterial({ color: 0x56d936, roughness: 0.5 });
    const darkGreenMat = new THREE.MeshStandardMaterial({ color: 0x2f9924, roughness: 0.65 });

    // Base leaves
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.38, 8, 6), darkGreenMat);
      leaf.scale.set(1.3, 0.28, 0.75);
      leaf.position.set(Math.cos(a) * 0.42, 0.18, Math.sin(a) * 0.42);
      leaf.rotation.y = -a;
      group.add(leaf);
    }

    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 1.05, 8), darkGreenMat);
    stem.position.y = 0.65;

    const head = new THREE.Group();
    head.position.set(0, 1.38, 0);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.46, 14, 12), greenMat);
    // Cannon snout pointing downrange (-Z)
    const snout = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.18, 0.68, 12), greenMat);
    snout.rotation.x = Math.PI / 2;
    snout.position.set(0, 0.02, -0.52);
    const mouthHole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.17, 0.17, 0.08, 10),
      new THREE.MeshBasicMaterial({ color: 0x102e0b }),
    );
    mouthHole.rotation.x = Math.PI / 2;
    mouthHole.position.set(0, 0.02, -0.84);
    const backLeaf = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.45, 6), darkGreenMat);
    backLeaf.rotation.x = 0.85;
    backLeaf.position.set(0, 0.28, 0.45);

    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x111111 });
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), eyeMat);
      eye.position.set(s * 0.26, 0.16, -0.28);
      head.add(eye);
    }
    head.add(skull, snout, mouthHole, backLeaf);
    group.add(stem, head);
    group.position.set(x, 0, z);
    return { kind: "peashooter", group, head, baseY: 0, phase, cheerTimer: 0 };
  }

  private createZombie(kind: ZombieKind, x: number, z: number, index: number): ZombieEntity {
    const group = new THREE.Group();
    const isBoss = kind === "boss";
    const scale = isBoss ? 1.72 : 1.0;

    const skinMat = new THREE.MeshStandardMaterial({
      color: isBoss ? 0x76c957 : 0x86e060,
      roughness: 0.62,
    });
    const shirtColor = isBoss
      ? 0x7b3fe4
      : kind === "bucket"
        ? 0x3a6cc9
        : kind === "cone"
          ? 0x8c5630
          : index % 2 === 0
            ? 0x7d4c2a
            : 0x4b7040;
    const shirtMat = new THREE.MeshStandardMaterial({ color: shirtColor, roughness: 0.78 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: 0x324b7a, roughness: 0.85 });

    // Legs
    for (const s of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.82, 0.28), pantsMat);
      leg.position.set(s * 0.2, 0.41, 0);
      group.add(leg);
    }

    // Torso + goofy red tie
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.96, 0.44), shirtMat);
    torso.position.y = 1.28;
    const tie = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.56, 0.08),
      new THREE.MeshStandardMaterial({ color: isBoss ? 0xffd23f : 0xe83b3b, roughness: 0.5 }),
    );
    tie.position.set(0, 1.26, 0.25);
    tie.rotation.z = 0.08;
    group.add(torso, tie);

    // Outstretched wobbling arms
    const armGeo = new THREE.BoxGeometry(0.22, 0.22, 0.86);
    const leftArm = new THREE.Group();
    leftArm.position.set(-0.5, 1.56, 0.05);
    const leftArmMesh = new THREE.Mesh(armGeo, shirtMat);
    leftArmMesh.position.z = 0.4;
    const leftHand = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 8), skinMat);
    leftHand.position.z = 0.82;
    leftArm.add(leftArmMesh, leftHand);

    const rightArm = new THREE.Group();
    rightArm.position.set(0.5, 1.56, 0.05);
    const rightArmMesh = new THREE.Mesh(armGeo, shirtMat);
    rightArmMesh.position.z = 0.4;
    const rightHand = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 8), skinMat);
    rightHand.position.z = 0.82;
    rightArm.add(rightArmMesh, rightHand);
    group.add(leftArm, rightArm);

    // Big goofy head with uneven googly eyes & cheeky tooth grin!
    const head = new THREE.Group();
    head.position.set(0, 2.08, 0.04);
    const cranium = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.68, 0.64), skinMat);
    head.add(cranium);

    const whiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const pupilMat = new THREE.MeshBasicMaterial({ color: 0x111111 });
    const leftEye = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), whiteMat);
    leftEye.position.set(-0.16, 0.08, 0.31);
    const rightEye = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), whiteMat);
    rightEye.position.set(0.17, 0.11, 0.31);
    const leftPupil = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), pupilMat);
    leftPupil.position.set(-0.14, 0.06, 0.42);
    const rightPupil = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 8), pupilMat);
    rightPupil.position.set(0.19, 0.13, 0.39);
    const smile = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.12, 0.08), pupilMat);
    smile.position.set(0, -0.16, 0.31);
    const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.09, 0.09), whiteMat);
    tooth.position.set(-0.07, -0.13, 0.33);
    head.add(leftEye, rightEye, leftPupil, rightPupil, smile, tooth);

    // Hats! Cone / Bucket / Boss Crown
    let hat: THREE.Object3D | null = null;
    if (kind === "cone") {
      const coneGroup = new THREE.Group();
      const coneMat = new THREE.MeshStandardMaterial({ color: 0xff6b1a, roughness: 0.45 });
      const stripeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 });
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.09, 0.68), coneMat);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.86, 12), coneMat);
      cone.position.y = 0.45;
      const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.21, 0.18, 12), stripeMat);
      stripe.position.y = 0.34;
      coneGroup.add(base, cone, stripe);
      coneGroup.position.set(0.03, 0.36, 0);
      coneGroup.rotation.z = -0.14;
      head.add(coneGroup);
      hat = coneGroup;
    } else if (kind === "bucket") {
      const bucketGroup = new THREE.Group();
      const metalMat = new THREE.MeshStandardMaterial({
        color: 0xc8daec,
        metalness: 0.86,
        roughness: 0.2,
      });
      const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.4, 0.58, 14), metalMat);
      bucket.position.y = 0.26;
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.04, 8, 16), metalMat);
      rim.rotation.x = Math.PI / 2;
      bucketGroup.add(bucket, rim);
      bucketGroup.position.set(-0.04, 0.32, 0);
      bucketGroup.rotation.z = 0.18;
      head.add(bucketGroup);
      hat = bucketGroup;
    } else if (kind === "boss") {
      const crownGroup = new THREE.Group();
      const goldMat = new THREE.MeshStandardMaterial({
        color: 0xffdb4d,
        emissive: 0x6b4800,
        emissiveIntensity: 0.3,
        metalness: 0.88,
        roughness: 0.18,
      });
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.36, 0.26, 12), goldMat);
      band.position.y = 0.16;
      for (let p = 0; p < 5; p++) {
        const a = (p / 5) * Math.PI * 2;
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.28, 6), goldMat);
        spike.position.set(Math.cos(a) * 0.28, 0.38, Math.sin(a) * 0.28);
        crownGroup.add(spike);
      }
      crownGroup.add(band);
      crownGroup.position.set(0, 0.35, 0);
      head.add(crownGroup);
      hat = crownGroup;

      // Golden boss aura ring on ground
      const aura = new THREE.Mesh(
        new THREE.RingGeometry(0.68, 0.95, 20),
        new THREE.MeshBasicMaterial({ color: 0xffd740, side: THREE.DoubleSide, transparent: true, opacity: 0.65 }),
      );
      aura.rotation.x = -Math.PI / 2;
      aura.position.y = 0.04;
      group.add(aura);
    }

    group.add(head);

    // Translucent ice cube (visible only when frozen by Is-ärta)
    const iceBlock = new THREE.Mesh(
      new THREE.BoxGeometry(1.25, 2.55, 1.15),
      new THREE.MeshStandardMaterial({
        color: 0x8ef5ff,
        emissive: 0x1680b8,
        emissiveIntensity: 0.3,
        transparent: true,
        opacity: 0.62,
        metalness: 0.16,
        roughness: 0.08,
      }),
    );
    iceBlock.position.y = 1.3;
    iceBlock.visible = false;
    group.add(iceBlock);

    group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh && obj !== iceBlock) {
        obj.castShadow = true;
      }
    });
    group.scale.setScalar(scale);
    group.position.set(x, 0, z);
    this.zombieContainer.add(group);

    return {
      kind,
      group,
      leftArm,
      rightArm,
      head,
      hat,
      iceBlock,
      x,
      z,
      baseY: 0,
      speed: isBoss ? 0.58 : 0.72 + (index % 4) * 0.1,
      wobblePhase: index * 1.15,
      hp: 1,
      frozenTimer: 0,
      knocked: false,
      flyTimer: 0,
      vel: new THREE.Vector3(),
      angVel: new THREE.Vector3(),
      hatDetached: false,
      hatPos: new THREE.Vector3(),
      hatVel: new THREE.Vector3(),
      hatAngVel: new THREE.Vector3(),
    };
  }

  private createPowerUp(kind: PowerUpKind, x: number, z: number, index: number): PowerUpEntity {
    const group = new THREE.Group();
    const ringColor = kind === "chili" ? 0xff5226 : kind === "ice" ? 0x45f0ff : 0xff2e63;

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 1.35, 24),
      new THREE.MeshBasicMaterial({
        color: ringColor,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.78,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.04;
    group.add(ring);

    const icon = new THREE.Group();
    icon.position.y = 1.05;

    if (kind === "chili") {
      // Glowing fiery red chili pepper
      const chiliMat = new THREE.MeshStandardMaterial({
        color: 0xff2c1a,
        emissive: 0xcc2200,
        emissiveIntensity: 0.55,
        roughness: 0.3,
      });
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.78, 8, 12), chiliMat);
      body.rotation.z = 0.55;
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.5, 10), chiliMat);
      tip.position.set(0.45, -0.45, 0);
      tip.rotation.z = -2.25;
      const stem = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.08, 0.35, 6),
        new THREE.MeshStandardMaterial({ color: 0x3bd43b, roughness: 0.5 }),
      );
      stem.position.set(-0.36, 0.56, 0);
      stem.rotation.z = 0.45;
      icon.add(body, tip, stem);
    } else if (kind === "ice") {
      // Glowing cyan frost pea orb with crystal spikes
      const iceMat = new THREE.MeshStandardMaterial({
        color: 0x5ef2ff,
        emissive: 0x0ea5e9,
        emissiveIntensity: 0.6,
        roughness: 0.15,
      });
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.55, 16, 14), iceMat);
      icon.add(orb);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), iceMat);
        crystal.position.set(Math.cos(a) * 0.62, Math.sin(a * 2) * 0.18, Math.sin(a) * 0.62);
        icon.add(crystal);
      }
    } else {
      // Twin plump red Cherry Bomb
      const cherryMat = new THREE.MeshStandardMaterial({
        color: 0xe61c4b,
        emissive: 0x8f0d2b,
        emissiveIntensity: 0.45,
        roughness: 0.28,
      });
      const leftCherry = new THREE.Mesh(new THREE.SphereGeometry(0.44, 14, 12), cherryMat);
      leftCherry.position.set(-0.38, -0.1, 0);
      const rightCherry = new THREE.Mesh(new THREE.SphereGeometry(0.44, 14, 12), cherryMat);
      rightCherry.position.set(0.38, -0.05, 0.1);
      const stemMat = new THREE.MeshStandardMaterial({ color: 0x3ec936, roughness: 0.6 });
      const stemL = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.85, 6), stemMat);
      stemL.position.set(-0.18, 0.48, 0);
      stemL.rotation.z = -0.35;
      const stemR = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.85, 6), stemMat);
      stemR.position.set(0.18, 0.48, 0.05);
      stemR.rotation.z = 0.35;
      icon.add(leftCherry, rightCherry, stemL, stemR);
    }

    group.add(icon);
    group.position.set(x, 0, z);
    this.powerUpContainer.add(group);

    return {
      kind,
      group,
      ring,
      x,
      z,
      active: true,
      bobPhase: index * 1.9,
    };
  }

  private clearWaveObjects(): void {
    for (const z of this.zombies) {
      if (z.hat && z.hatDetached) {
        this.fxContainer.remove(z.hat);
        disposeObject3D(z.hat);
      }
      this.zombieContainer.remove(z.group);
      disposeObject3D(z.group);
    }
    this.zombies.length = 0;

    for (const p of this.powerUps) {
      this.powerUpContainer.remove(p.group);
      disposeObject3D(p.group);
    }
    this.powerUps.length = 0;
  }

  private spawnWave(waveNum: number): void {
    this.clearWaveObjects();
    const count = Math.min(8 + waveNum, 12);
    const hasBoss = waveNum % 2 === 0;

    for (let i = 0; i < count; i++) {
      const col = i % 4;
      const row = Math.floor(i / 4);
      const jitterX = Math.sin(waveNum * 3.1 + i * 2.3) * 1.3;
      const x = clamp(-8.2 + col * 5.4 + jitterX, -10.5, 10.5);
      const z = -19 - row * 10.5 - (i % 2) * 3.2;

      let kind: ZombieKind = "normal";
      if (hasBoss && i === count - 1) {
        kind = "boss";
      } else if (i % 3 === 1) {
        kind = "cone";
      } else if (i % 3 === 2) {
        kind = "bucket";
      }

      const entity = this.createZombie(kind, kind === "boss" ? 0 : x, kind === "boss" ? -38 : z, i);
      this.zombies.push(entity);
    }

    // Spawn 3 colorful explosive garden power-ups across the lawn!
    const layout: Array<[PowerUpKind, number, number]> = [
      ["chili", -6.2, -26],
      ["ice", 0.0, -23],
      ["cherry", 6.2, -28],
    ];
    for (let i = 0; i < layout.length; i++) {
      const [kind, px, pz] = layout[i];
      const shiftX = ((waveNum + i) % 3 - 1) * 1.2;
      this.powerUps.push(this.createPowerUp(kind, clamp(px + shiftX, -9.5, 9.5), pz - (waveNum % 2) * 2.5, i));
    }
  }

  private spawnBurst(pos: THREE.Vector3, colors: number[], count: number, speed = 8.5): void {
    const geo = new THREE.BoxGeometry(0.28, 0.28, 0.28);
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: colors[i % colors.length] });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(pos);
      const theta = (i / count) * Math.PI * 2 + Math.random() * 0.6;
      const spd = speed * (0.45 + Math.random() * 0.85);
      const vel = new THREE.Vector3(
        Math.cos(theta) * spd,
        3.5 + Math.random() * (speed * 0.9),
        Math.sin(theta) * spd,
      );
      const angVel = new THREE.Vector3(
        (Math.random() - 0.5) * 12,
        (Math.random() - 0.5) * 12,
        (Math.random() - 0.5) * 12,
      );
      this.fxContainer.add(mesh);
      this.particles.push({ mesh, vel, angVel, life: 0, maxLife: 0.75 + Math.random() * 0.55, gravity: 15 });
    }
  }

  private spawnBlastRing(pos: THREE.Vector3, color: number, maxScale: number): void {
    const mat = new THREE.MeshBasicMaterial({
      color,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.85, 28), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(pos.x, 0.08, pos.z);
    this.fxContainer.add(mesh);
    this.blastRings.push({ mesh, mat, life: 0, maxLife: 0.52, maxScale });
  }

  private cheerPlants(duration = 1.2): void {
    for (const p of this.plants) {
      p.cheerTimer = Math.max(p.cheerTimer, duration);
    }
  }

  private launchZombie(z: ZombieEntity, blastCenter: THREE.Vector3, strength = 1.0): void {
    if (z.knocked) return;
    z.knocked = true;
    z.flyTimer = 0;
    z.frozenTimer = 0;
    z.iceBlock.visible = false;

    const dx = z.x - blastCenter.x;
    const dz = z.z - blastCenter.z;
    const dist = Math.hypot(dx, dz) || 1;
    const nx = dx / dist;
    const nz = dz / dist;

    const impulse = (7.5 + Math.random() * 4.5) * strength;
    z.vel.set(nx * impulse + (Math.random() - 0.5) * 3, 9.5 + Math.random() * 5.0 * strength, nz * impulse - 3.5);
    z.angVel.set((Math.random() - 0.5) * 11, (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 11);

    // Detach cone / bucket / crown so it spins wildly through the air!
    if (z.hat && !z.hatDetached) {
      const worldPos = new THREE.Vector3();
      z.hat.getWorldPosition(worldPos);
      z.head.remove(z.hat);
      z.hat.position.copy(worldPos);
      this.fxContainer.add(z.hat);
      z.hatDetached = true;
      z.hatPos.copy(worldPos);
      z.hatVel.set((Math.random() - 0.5) * 7, 11 + Math.random() * 4, -4 + (Math.random() - 0.5) * 5);
      z.hatAngVel.set(9 + Math.random() * 6, 7, 8 + Math.random() * 5);
    }

    this.zombiesKnocked += 1;
    this.lastShotKnocked += 1;
    if (z.kind === "boss") {
      this.bossesDefeated += 1;
      this.score += 500;
      this.audio.tnt();
      this.spawnBurst(new THREE.Vector3(z.x, 2.2, z.z), [0xffd740, 0x9b5de5, 0x7eff3b, 0xff6ad5], 28, 11);
    } else {
      this.score += z.kind === "bucket" ? 150 : z.kind === "cone" ? 120 : 100;
      this.spawnBurst(new THREE.Vector3(z.x, 1.4, z.z), [0x86e060, 0xffe45e, 0xff6b1a, 0x5ef2ff], 10, 7.5);
    }
  }

  private triggerPowerUp(p: PowerUpEntity): void {
    if (!p.active) return;
    p.active = false;
    p.group.visible = false;
    this.powerUpsTriggered += 1;
    this.lastPowerUp = p.kind;
    const center = new THREE.Vector3(p.x, 0.8, p.z);

    if (p.kind === "chili") {
      this.audio.tnt();
      this.spawnBlastRing(center, 0xff4d1a, 14);
      this.spawnBurst(center, [0xff2a00, 0xff8800, 0xffe45e], 34, 12.5);
      this.fx.spawnShockwave(center, 0xff4d1a, 11.0);
      this.fx.burstSparks(center, 0xff6a00, 30);
      this.camShake.kick(0.65);
      for (const z of this.zombies) {
        if (!z.knocked && Math.abs(z.x - p.x) <= 5.8 && Math.abs(z.z - p.z) <= 18) {
          this.launchZombie(z, center, 1.35);
        }
      }
    } else if (p.kind === "ice") {
      this.audio.robotImpact("ice");
      this.spawnBlastRing(center, 0x45f0ff, 15);
      this.spawnBurst(center, [0x45f0ff, 0xb8f8ff, 0xffffff], 30, 10.5);
      this.fx.spawnShockwave(center, 0x45f0ff, 12.0);
      this.fx.burstIceSpray(center, 0, -1, 32);
      this.camShake.kick(0.45);
      for (const z of this.zombies) {
        if (z.knocked) continue;
        const d = Math.hypot(z.x - p.x, z.z - p.z);
        if (d <= 7.5) {
          this.launchZombie(z, center, 1.1);
        } else if (d <= 16.0) {
          z.frozenTimer = 6.5;
          z.iceBlock.visible = true;
        }
      }
    } else {
      // Cherry Bomb — huge radial boom!
      this.audio.explode();
      this.spawnBlastRing(center, 0xff2e63, 16);
      this.spawnBurst(center, [0xff2e63, 0xffe45e, 0xff8a2b, 0xffffff], 38, 13.0);
      this.fx.spawnShockwave(center, 0xff2e63, 13.0);
      this.fx.burstSparks(center, 0xff3d6b, 32);
      this.fx.burstConfetti(center, 22);
      this.camShake.kick(0.75);
      for (const z of this.zombies) {
        if (!z.knocked && Math.hypot(z.x - p.x, z.z - p.z) <= 14.0) {
          this.launchZombie(z, center, 1.4);
        }
      }
    }
  }

  private detonatePea(pos: THREE.Vector3): void {
    this.audio.explode();
    this.spawnBlastRing(pos, 0x9dff3b, 8.5);
    this.spawnBurst(pos, [0x9dff3b, 0xffe45e, 0xffffff, 0x46e042], 24, 9.5);
    this.fx.spawnShockwave(new THREE.Vector3(pos.x, 0.25, pos.z), 0x9dff3b, 6.2);
    this.fx.burstTurfDivots(new THREE.Vector3(pos.x, 0.1, pos.z), 16);
    this.fx.burstSparks(pos, 0xc8ff54, 18);
    this.camShake.kick(0.32);
    this.cheerPlants(1.4);

    // Trigger any nearby power-ups first for awesome chain reactions!
    for (const p of this.powerUps) {
      if (p.active && Math.hypot(p.x - pos.x, p.z - pos.z) <= 5.2) {
        this.triggerPowerUp(p);
      }
    }

    // Generous splash knockdown around the pea impact
    const splashRadius = 7.0;
    let bossHit = false;
    for (const z of this.zombies) {
      if (!z.knocked && Math.hypot(z.x - pos.x, z.z - pos.z) <= splashRadius) {
        if (z.kind === "boss") bossHit = true;
        this.launchZombie(z, pos, 1.1);
      }
    }

    // Super-forgiving kid helper: if zero zombies were caught in splash, knock down the nearest zombie within 11 m!
    if (this.lastShotKnocked === 0) {
      let nearest: ZombieEntity | null = null;
      let bestD = 11.5;
      for (const z of this.zombies) {
        if (z.knocked) continue;
        const d = Math.hypot(z.x - pos.x, z.z - pos.z);
        if (d < bestD) {
          bestD = d;
          nearest = z;
        }
      }
      if (nearest) {
        if (nearest.kind === "boss") bossHit = true;
        this.launchZombie(nearest, pos, 1.0);
      }
    }

    if (this.lastShotKnocked >= 3) {
      this.audio.cheer();
    } else if (this.lastShotKnocked > 0) {
      this.audio.zombieDance();
    }

    // Joyful kid-friendly combo callout
    let banner = "";
    if (bossHit) {
      banner = "JÄTTE-ZOMBIE NERE! 💥 " + this.lastShotKnocked + " zombies flög!";
    } else if (this.lastPowerUp === "chili") {
      banner = "CHILIBOMB! 🔥 " + this.lastShotKnocked + " zombies flög i luften!";
    } else if (this.lastPowerUp === "ice") {
      banner = "IS-ÄRTA! ❄️ " + this.lastShotKnocked + " nedslagna & resten frusna!";
    } else if (this.lastPowerUp === "cherry") {
      banner = "KÖRSBÄRSBOMB! 🍒 " + this.lastShotKnocked + " zombies flög!";
    } else if (this.lastShotKnocked >= 4) {
      banner = "SUPER-ÄRTA! " + this.lastShotKnocked + " zombies flög! 🌟";
    } else if (this.lastShotKnocked > 0) {
      banner = "TRÄFF! " + this.lastShotKnocked + (this.lastShotKnocked === 1 ? " zombie flög!" : " zombies flög!");
    } else {
      banner = "Snyggt försök! Sikta mot zombierna eller bomberna!";
    }
    this.ctx.setHint(banner);

    const distM = Math.round(Math.max(4, Math.hypot(pos.x, pos.z)) * 10) / 10;
    const stats: ShotStatsView = {
      shotLabel: "Våg " + this.wave + " · Slag " + this.shots,
      measured: this.shotMeasured,
      distanceM: distM,
      ballSpeedMs: this.shotLaunchSpeedMs,
      launchAngleDeg: this.shotLaunchAngleDeg,
      scoreLabel: "Zombies",
      scoreValue: String(this.zombiesKnocked),
    };
    this.ctx.showStats(stats);

    this.peaGroup.visible = false;
    this.ballState = null;
    this.phase = "resolve";
    this.resolveTimer = 1.35;

    // Focus camera nicely on the splash & flying zombies
    this.camTargetPos.set(clamp(pos.x * 0.45, -6, 6), 5.0, clamp(pos.z + 13.5, -24, 5.5));
    this.camTargetLook.set(clamp(pos.x * 0.75, -9, 9), 1.6, clamp(pos.z - 5, -56, -12));
  }

  private resetBallAtTee(): void {
    this.peaGroup.visible = true;
    this.peaGroup.position.copy(TEE_POS);
    this.readyRing.visible = true;
    this.trail.clear();
    this.camTargetPos.set(0, 3.6, 6.6);
    this.camTargetLook.set(0, 1.5, -24);
  }

  private readyHint(): string {
    const alive = this.zombies.filter((z) => !z.knocked).length;
    return (
      "Trädgårdskriget · Våg " +
      this.wave +
      " · Zombies kvar: " +
      alive +
      " · Nedslagna: " +
      this.zombiesKnocked
    );
  }

  private openMilestoneCheckIn(): void {
    this.phase = "milestone";
    this.ctx.setHint("Grymt försvar! " + this.zombiesKnocked + " zombies nedslagna i Våg " + this.wave + "!");
    this.ctx.setChoice({
      prompt: "Fortsätta försvara trädgården?",
      left: "Fortsätt försvara",
      right: "Meny",
      onLeft: () => {
        this.audio.choose();
        this.ctx.setChoice(null);
        this.phase = "ready";
        this.resetBallAtTee();
        this.ctx.setHint(this.readyHint());
      },
      onRight: () => {
        this.audio.choose();
        this.ctx.setChoice(null);
        this.ctx.enterWorld();
      },
      onStraightDouble: () => {
        this.audio.choose();
        this.ctx.setChoice(null);
        this.ctx.enterWorld();
      },
    });
  }

  start(): void {
    this.shots = 0;
    this.wave = 1;
    this.wavesCleared = 0;
    this.zombiesKnocked = 0;
    this.powerUpsTriggered = 0;
    this.bossesDefeated = 0;
    this.score = 0;
    this.lastShotKnocked = 0;
    this.lastPowerUp = null;
    this.phase = "ready";
    this.waveClearDelay = 0;

    this.ctx.setChoice(null);
    this.ctx.showResults(false);
    this.ctx.showStats(null);

    this.spawnWave(1);
    this.resetBallAtTee();
    this.camPos.copy(this.camTargetPos);
    this.camLook.copy(this.camTargetLook);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
    this.ctx.setHint(this.readyHint());
  }

  restart(): void {
    this.start();
  }

  onBallReady(_event: BallReadyEvent): void {
    if (this.phase === "ready") {
      this.readyRing.visible = true;
    }
  }

  onImpact(): void {
    if (this.phase === "ready") {
      this.cheerPlants(0.7);
    }
  }

  onShot(event: ShotEvent): void {
    if (this.phase !== "ready") return;

    const launch = launchFromShot(event);
    this.shots += 1;
    this.lastShotKnocked = 0;
    this.lastPowerUp = null;
    this.shotMeasured = Boolean(event.ballSpeedMs && event.ballSpeedMs > 0);
    this.shotLaunchSpeedMs = launch.ballSpeedMs;
    this.shotLaunchAngleDeg = (launch.launchAngle * 180) / Math.PI;

    // Map real golf shot into joyful Garden Warfare lawn range
    // Gentle kid shots still fly happily into the front zombie ranks!
    const effectiveSpeed = clamp(Math.max(launch.ballSpeedMs * 0.65, 16.5), 16.5, 36.0);
    const effectiveAngle = clamp(Math.max(launch.launchAngle, 0.14), 0.12, 0.44);
    const effectiveDir = clamp(launch.direction * 0.62, -0.44, 0.44);

    this.ballState = createBallState(
      { x: TEE_POS.x, y: TEE_POS.y, z: TEE_POS.z },
      effectiveSpeed,
      effectiveAngle,
      effectiveDir,
      launch.backspinRpm * 0.55,
      launch.sidespinRpm * 0.55,
    );
    this.shotTime = 0;
    this.shotBounces = 0;
    this.bonusHopDone = false;
    this.shotPeakY = TEE_POS.y;

    this.phase = "shot";
    this.readyRing.visible = false;
    this.trail.clear();
    this.trail.push(TEE_POS.x, TEE_POS.y, TEE_POS.z);

    this.audio.hit(clamp(event.speed, 0.4, 1));
    this.audio.whoosh(clamp(event.speed, 0.4, 1));
    this.cheerPlants(0.8);
    this.ctx.setHint("SUPER-ÄRTA PÅ VÄG! 🟢");
  }

  update(dt: number): void {
    const step = Math.min(dt, 0.05);
    this.clock += step;

    // Drift fluffy clouds
    for (let i = 0; i < this.clouds.length; i++) {
      const c = this.clouds[i];
      c.position.x += step * (0.45 + (i % 3) * 0.18);
      if (c.position.x > 85) c.position.x = -85;
    }

    // Pulse ready ring
    if (this.readyRing.visible) {
      const pulse = 1 + Math.sin(this.clock * 4.5) * 0.08;
      this.readyRing.scale.set(pulse, pulse, 1);
    }

    // Shield line flash decay
    if (this.shieldFlashTimer > 0 && this.shieldLineMat) {
      this.shieldFlashTimer = Math.max(0, this.shieldFlashTimer - step);
      this.shieldLineMat.opacity = 0.42 + this.shieldFlashTimer * 0.55;
    }

    // Animate cheerful defending plants
    for (const p of this.plants) {
      const bob = Math.sin(this.clock * 3.2 + p.phase);
      if (p.cheerTimer > 0) {
        p.cheerTimer = Math.max(0, p.cheerTimer - step);
        const hop = Math.abs(Math.sin(this.clock * 14 + p.phase)) * 0.34;
        p.group.position.y = p.baseY + hop;
        p.head.rotation.z = Math.sin(this.clock * 16 + p.phase) * 0.24;
      } else {
        p.group.position.y = p.baseY;
        p.head.rotation.z = bob * 0.1;
        p.head.rotation.x = Math.cos(this.clock * 2.4 + p.phase) * 0.06;
      }
    }

    // Animate power-ups
    for (const p of this.powerUps) {
      if (!p.active) continue;
      p.group.children[1].position.y = 1.05 + Math.sin(this.clock * 3.6 + p.bobPhase) * 0.18;
      p.group.children[1].rotation.y += step * 1.8;
      const s = 1 + Math.sin(this.clock * 4.2 + p.bobPhase) * 0.09;
      p.ring.scale.set(s, s, 1);
    }

    // Animate zombies (marching, frozen, or hilariously flying!)
    for (const z of this.zombies) {
      if (z.knocked) {
        z.flyTimer += step;
        z.vel.y -= 21 * step;
        z.group.position.x += z.vel.x * step;
        z.group.position.y += z.vel.y * step;
        z.group.position.z += z.vel.z * step;
        z.group.rotation.x += z.angVel.x * step;
        z.group.rotation.y += z.angVel.y * step;
        z.group.rotation.z += z.angVel.z * step;
        if (z.group.position.y < 0.25 && z.vel.y < 0) {
          z.group.position.y = 0.25;
          z.vel.y = -z.vel.y * 0.42;
          z.vel.x *= 0.72;
          z.vel.z *= 0.72;
        }
        if (z.flyTimer > 1.25 && z.group.visible) {
          z.group.visible = false;
          this.spawnBurst(z.group.position, [0xffe45e, 0x9dff3b, 0xff6ad5], 8, 5.5);
        }
        if (z.hat && z.hatDetached) {
          z.hatVel.y -= 20 * step;
          z.hatPos.addScaledVector(z.hatVel, step);
          if (z.hatPos.y < 0.2 && z.hatVel.y < 0) {
            z.hatPos.y = 0.2;
            z.hatVel.y = -z.hatVel.y * 0.45;
          }
          z.hat.position.copy(z.hatPos);
          z.hat.rotation.x += z.hatAngVel.x * step;
          z.hat.rotation.y += z.hatAngVel.y * step;
          z.hat.rotation.z += z.hatAngVel.z * step;
          if (z.flyTimer > 1.35) z.hat.visible = false;
        }
        continue;
      }

      if (z.frozenTimer > 0) {
        z.frozenTimer = Math.max(0, z.frozenTimer - step);
        z.group.position.x = z.x + Math.sin(this.clock * 28 + z.wobblePhase) * 0.04;
        if (z.frozenTimer === 0) z.iceBlock.visible = false;
        continue;
      }

      // Cheerful silly march toward the garden fence (only while actively playing)
      if (this.phase === "ready" || this.phase === "shot") {
        z.z += z.speed * step;
        z.x = clamp(z.x + Math.sin(this.clock * 1.4 + z.wobblePhase) * 0.22 * step, -LAWN_HALF_W + 1, LAWN_HALF_W - 1);
      }

      // Zero-frustration Sunflower Shield Puff if a zombie reaches the garden fence!
      if (z.z >= FENCE_LIMIT_Z) {
        z.z = -24 - Math.random() * 8;
        this.shieldFlashTimer = 1.0;
        this.audio.sparkle();
        this.cheerPlants(1.0);
        this.spawnBlastRing(new THREE.Vector3(z.x, 0.2, FENCE_LIMIT_Z), 0xffe45e, 4.5);
        this.spawnBurst(new THREE.Vector3(z.x, 1.2, FENCE_LIMIT_Z), [0xffe45e, 0xffffff, 0x9dff3b], 12, 7);
        if (this.phase === "ready") {
          this.ctx.setHint("Solrosorna knuffade tillbaka en zombie! 🌻 Slå ut bollen!");
        }
      }

      const w = this.clock * 5.2 + z.wobblePhase;
      z.group.position.set(z.x, Math.abs(Math.sin(w)) * 0.14, z.z);
      z.group.rotation.z = Math.sin(w) * 0.11;
      z.leftArm.rotation.x = Math.sin(w) * 0.28;
      z.rightArm.rotation.x = -Math.sin(w) * 0.28;
      z.head.rotation.z = Math.sin(w * 0.7) * 0.12;
    }

    // Update active pea-ball flight
    if (this.phase === "shot" && this.ballState) {
      this.shotTime += step;
      const res = stepBall(this.ballState, step, BALL_RADIUS);
      const pos = this.ballState.pos;
      this.shotPeakY = Math.max(this.shotPeakY, pos.y);

      // Keep ball inside the fenced garden
      if (Math.abs(pos.x) > LAWN_HALF_W) {
        pos.x = Math.sign(pos.x) * LAWN_HALF_W;
        this.ballState.vel.x = -this.ballState.vel.x * 0.65;
        this.audio.bounce(0.5);
      }

      // Playful pea-bounce boost on short kid shots so ball hops into the zombie ranks!
      if (res.bounced) {
        this.shotBounces += 1;
        this.audio.bounce(0.65);
        if (!this.bonusHopDone && pos.z > -16) {
          this.bonusHopDone = true;
          this.ballState.vel.z = Math.min(this.ballState.vel.z, -14.5);
          this.ballState.vel.y = Math.max(this.ballState.vel.y, 4.2);
        }
      }

      const peaPos = new THREE.Vector3(pos.x, Math.max(pos.y, 0.2), pos.z);
      this.peaGroup.position.copy(peaPos);
      this.peaCore.rotation.x -= step * 14;
      this.trail.push(peaPos.x, peaPos.y, peaPos.z);

      // GSPro-inspired camera: stay briefly at tee, then smoothly chase toward impact
      if (this.shotTime < 0.35) {
        this.camTargetPos.set(0, 3.6, 6.6);
        this.camTargetLook.set(peaPos.x * 0.5, Math.max(1.2, peaPos.y * 0.7), Math.min(-16, peaPos.z - 8));
      } else {
        this.camTargetPos.set(
          clamp(peaPos.x * 0.5, -7, 7),
          clamp(3.6 + peaPos.y * 0.25, 3.4, 7.0),
          clamp(peaPos.z + 11.5, -36, 6.2),
        );
        this.camTargetLook.set(peaPos.x * 0.85, Math.max(1.1, peaPos.y * 0.5), peaPos.z - 8);
      }

      // Check direct hit against power-ups or zombies!
      let directHit = false;
      for (const p of this.powerUps) {
        if (p.active && Math.hypot(peaPos.x - p.x, peaPos.z - p.z) < 2.1 && peaPos.y < 3.2) {
          directHit = true;
          break;
        }
      }
      if (!directHit) {
        for (const z of this.zombies) {
          if (z.knocked) continue;
          const hitR = z.kind === "boss" ? 2.2 : 1.5;
          const hitH = z.kind === "boss" ? 4.4 : 2.9;
          if (Math.hypot(peaPos.x - z.x, peaPos.z - z.z) < hitR && peaPos.y < hitH) {
            directHit = true;
            break;
          }
        }
      }

      const landed =
        directHit ||
        (this.shotBounces >= 2 && peaPos.z <= -14) ||
        peaPos.z <= -58 ||
        res.stopped ||
        this.shotTime >= 3.2;

      if (landed) {
        this.detonatePea(peaPos);
      }
    }

    // Resolve phase -> wave clear check -> next shot or optional 10-shot check-in
    if (this.phase === "resolve") {
      this.resolveTimer -= step;
      if (this.resolveTimer <= 0) {
        const remaining = this.zombies.filter((z) => !z.knocked).length;
        if (remaining === 0) {
          this.wavesCleared += 1;
          this.wave += 1;
          this.audio.cheer();
          this.cheerPlants(1.8);
          this.spawnBurst(new THREE.Vector3(0, 3, -18), [0xffe45e, 0x9dff3b, 0xff6ad5, 0x45f0ff], 36, 10);
          this.spawnWave(this.wave);
          this.waveClearDelay = 0.2;
          this.ctx.setHint(
            "VÅG " + (this.wave - 1) + " KLAR! 🎉 Våg " + this.wave + (this.wave % 2 === 0 ? " (JÄTTE-ZOMBIE!)" : "") + " marscherar in!",
          );
        }

        if (this.shots > 0 && this.shots % CHECKIN_EVERY === 0) {
          this.openMilestoneCheckIn();
        } else {
          this.phase = "ready";
          this.resetBallAtTee();
          if (this.waveClearDelay <= 0) {
            this.ctx.setHint(this.readyHint());
          } else {
            this.waveClearDelay = 0;
          }
        }
      }
    }

    // Update particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += step;
      if (p.life >= p.maxLife) {
        this.fxContainer.remove(p.mesh);
        p.mesh.geometry.dispose();
        (p.mesh.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
        continue;
      }
      p.vel.y -= p.gravity * step;
      p.mesh.position.addScaledVector(p.vel, step);
      p.mesh.rotation.x += p.angVel.x * step;
      p.mesh.rotation.y += p.angVel.y * step;
      const scale = Math.max(0.01, 1 - p.life / p.maxLife);
      p.mesh.scale.setScalar(scale);
    }

    // Update expanding blast rings
    for (let i = this.blastRings.length - 1; i >= 0; i--) {
      const r = this.blastRings[i];
      r.life += step;
      if (r.life >= r.maxLife) {
        this.fxContainer.remove(r.mesh);
        r.mesh.geometry.dispose();
        r.mat.dispose();
        this.blastRings.splice(i, 1);
        continue;
      }
      const t = r.life / r.maxLife;
      const s = 1 + t * r.maxScale;
      r.mesh.scale.set(s, s, 1);
      r.mat.opacity = (1 - t) * 0.85;
    }

    this.fx.update(step);
    const shakeOff = this.camShake.update(step);

    // Smooth camera glide + impact micro-shake
    const lerpAlpha = 1 - Math.exp(-5.5 * step);
    this.camPos.lerp(this.camTargetPos, lerpAlpha);
    this.camLook.lerp(this.camTargetLook, lerpAlpha);
    this.camera.position.copy(this.camPos).add(shakeOff);
    this.camera.lookAt(this.camLook);
  }

  render(renderer: THREE.WebGLRenderer): void {
    this.aaa.ensure(renderer);
    renderer.render(this.scene, this.camera);
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(height, 1);
    this.camera.updateProjectionMatrix();
  }

  gates(): { ready: boolean; shot: boolean } {
    return {
      ready: this.phase === "ready",
      shot: this.phase === "ready",
    };
  }

  dispose(): void {
    this.aaa.dispose();
    this.ctx.setChoice(null);
    this.ctx.showStats(null);
    this.clearWaveObjects();
    for (const p of this.particles) {
      this.fxContainer.remove(p.mesh);
      p.mesh.geometry.dispose();
      (p.mesh.material as THREE.Material).dispose();
    }
    this.particles.length = 0;
    for (const r of this.blastRings) {
      this.fxContainer.remove(r.mesh);
      r.mesh.geometry.dispose();
      r.mat.dispose();
    }
    this.blastRings.length = 0;
    disposeObject3D(this.scene);
  }
}

