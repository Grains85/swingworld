import * as THREE from "three";
import { L, t } from "../../i18n/index";
import type { GameAudio } from "../../core/audio";
import type { BallReadyEvent, ShotEvent } from "../../core/events";
import { clamp } from "../../core/events";
import { buildFindBoard, type FindBoard } from "../shared/findBoard";
import { launchFromShot } from "../../physics/launch";
import { groundUnderPointer, type ClickSpot } from "../shared/clickPoint";
import { BallTrail, createGolfBall, createGolfTee, createReadyRing, disposeObject3D } from "../shared/golfBallMesh";
import type { GameMode, ModeContext } from "../types";
import { trajectory, trajectoryTo } from "./trajectory";
import { GsproCamera } from "./gsproCamera";
import { createAtmosphere, type AtmosphereHandle } from "../../core/atmosphere";
import { AaaFxSystem, CameraShake, createAaaSceneHandle } from "../shared/aaaVisuals";
import { getSoftGlowTexture } from "../shared/proceduralTextures";
import { createContactShadow, createHorizonCylinder, loadArenaTexture } from "../arena/proArenaAssets";
import { buildNordicSpruce, buildOrganicDeciduousTree } from "../pony/ponyScenery";

type Phase = "ready" | "shot" | "resolve" | "results";

type Zombie = {
  group: THREE.Group;
  hat: THREE.Mesh;
  bodyMat: THREE.MeshStandardMaterial;
  x: number;
  z: number;
  dancing: boolean;
  dancePhase: number;
  hatVelY: number;
};

const TOTAL_SHOTS = 5;

export class ZombieTrainMode implements GameMode {
  readonly id = "zombietaget" as const;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(56, 1, 0.1, 340);
  private readonly gsproCam = new GsproCamera({
    teeOffset: new THREE.Vector3(0, 2.9, 6.4),
    teeLookOffset: new THREE.Vector3(0, 1.0, -20),
    baseFov: 56,
    zoomFov: 41,
    impactFov: 50,
    minHoldTime: 0.62,
    maxHoldTime: 1.0,
    holdFraction: 0.36,
    chaseBack: 9.2,
    chaseUp: 2.6,
    chaseSide: 2.4,
    minY: 2.4,
  });

  private readonly audio: GameAudio;
  private readonly ctx: ModeContext;
  private readonly ball = createGolfBall(0.15);
  private readonly tee = createGolfTee(0.17);
  private readonly readyRing = createReadyRing(0x7bff6b, 0.44);
  private readonly trail = new BallTrail(0xff77e9, 95);
  private readonly zombies: Zombie[] = [];
  private readonly aaa = createAaaSceneHandle(this.scene, "night-train");
  private atmosphere: AtmosphereHandle | null = null;
  private readonly fx = new AaaFxSystem(110);
  private garden: FindBoard | null = null;
  private readonly shake = new CameraShake();
  private confetti: THREE.Points | null = null;
  private confettiPos = new Float32Array(0);
  private confettiVel = new Float32Array(0);
  private confettiLife = new Float32Array(0);
  private confettiCursor = 0;

  phase: Phase = "ready";
  shots = 0;
  dancingTotal = 0;
  bestCombo = 0;
  currentCombo = 0;
  score = 0;

  private path: THREE.Vector3[] = [];
  private duration = 0;
  private timer = 0;
  private cursor = 1;
  private clock = 0;
  private soundCooldown = 0;

  constructor(audio: GameAudio, ctx: ModeContext) {
    this.audio = audio;
    this.ctx = ctx;
    this.buildNightWorld();
  }

  private buildNightWorld(): void {
    this.scene.background = new THREE.Color(0x0c1724);
    this.scene.fog = new THREE.Fog(0x132234, 98, 290);

    this.atmosphere = createAtmosphere(this.scene, "zombie-eclipse", { centerZ: -40 });
    this.scene.add(new THREE.HemisphereLight(0x88f0dc, 0x1c2b2f, 1.15));
    const moonLight = new THREE.DirectionalLight(0xc2fff0, 1.55);
    moonLight.position.set(22, 38, -26);
    this.scene.add(moonLight);
    const fillLight = new THREE.DirectionalLight(0xa38cff, 0.7);
    fillLight.position.set(-20, 18, 26);
    this.scene.add(fillLight);

    const glowTex = getSoftGlowTexture();

    // Photorealistic moonlit spooky graveyard/ranch valley panorama (zero seam!)
    this.scene.add(
      createHorizonCylinder({
        url: "/assets/arenas/zombie-night-horizon.webp",
        radius: 185,
        height: 118,
        bottomY: -12,
        centerZ: -45,
        repeatX: 2,
        fallbackColor: 0x122230,
        fog: false,
        rotationY: Math.PI * 0.5,
      }),
    );

    // Photorealistic PBR moonlit crushed gravel & railway embankment (16x anisotropy)
    const groundTex = loadArenaTexture("/assets/arenas/rail-gravel-pro.webp", {
      repeatX: 26,
      repeatY: 26,
    });
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(260, 260),
      new THREE.MeshStandardMaterial({
        color: groundTex ? 0x3b5752 : 0x1d3533,
        ...(groundTex ? { map: groundTex } : {}),
        roughness: 0.92,
      }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, 0, -45);
    this.scene.add(ground);

    const ballastTex = loadArenaTexture("/assets/arenas/rail-gravel-pro.webp", {
      repeatX: 3.4,
      repeatY: 24,
    });
    const track = new THREE.Mesh(
      new THREE.BoxGeometry(17.5, 0.1, 126),
      new THREE.MeshStandardMaterial({
        color: ballastTex ? 0x6b7485 : 0x2c2e48,
        ...(ballastTex ? { map: ballastTex } : {}),
        roughness: 0.9,
      }),
    );
    track.position.set(0, -0.02, -45);
    this.scene.add(track);

    // Wooden railway sleepers & weathered steel tracks along the zombie lane
    const sleeperMat = new THREE.MeshStandardMaterial({ color: 0x3a2d28, roughness: 0.92 });
    const sleeperGeo = new THREE.BoxGeometry(10.8, 0.06, 0.34);
    for (let z = 6; z >= -94; z -= 1.65) {
      const sleeper = new THREE.Mesh(sleeperGeo, sleeperMat);
      sleeper.position.set(0, 0.035, z);
      this.scene.add(sleeper);
    }
    const steelRailMat = new THREE.MeshStandardMaterial({ color: 0x8da0b0, metalness: 0.82, roughness: 0.32 });
    const spectralRailMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.35, 1.9, 1.55),
      transparent: true,
      opacity: 0.72,
    });
    for (const sx of [-4.4, 4.4]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 102), steelRailMat);
      rail.position.set(sx, 0.08, -44);
      const glowStrip = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 100), spectralRailMat);
      glowStrip.rotation.x = -Math.PI / 2;
      glowStrip.position.set(sx * 0.92, 0.05, -44);
      this.scene.add(rail, glowStrip);
    }

    // Weathered ghostly/rusted iron train carriages flanking the corridor on sidings
    const rustHullMat = new THREE.MeshStandardMaterial({ color: 0x3c3442, metalness: 0.58, roughness: 0.62 });
    const rustRoofMat = new THREE.MeshStandardMaterial({ color: 0x282330, metalness: 0.65, roughness: 0.55 });
    const trimIronMat = new THREE.MeshStandardMaterial({ color: 0x5c4b44, metalness: 0.72, roughness: 0.45 });
    const emeraldGlowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.24, 1.48, 1.12) });
    const carriageSpecs = [
      { x: -15.5, z: -22, rotY: 0.03 },
      { x: -15.8, z: -48, rotY: -0.02 },
      { x: 15.5, z: -28, rotY: -0.03 },
      { x: 15.8, z: -56, rotY: 0.02 },
    ];
    for (const cs of carriageSpecs) {
      const car = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.8, 12.2), rustHullMat);
      body.position.y = 2.0;
      const roof = new THREE.Mesh(new THREE.CylinderGeometry(1.72, 1.78, 12.4, 10, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2), rustRoofMat);
      roof.scale.set(1.0, 0.42, 1.0);
      roof.position.y = 3.4;
      const chassis = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.45, 13.0), trimIronMat);
      chassis.position.y = 0.68;
      car.add(body, roof, chassis);

      // Glowing emerald carriage windows & hanging iron lanterns catching UnrealBloomPass
      for (const wz of [-4.0, -1.35, 1.35, 4.0]) {
        const frame = new THREE.Mesh(new THREE.BoxGeometry(3.5, 1.06, 1.68), trimIronMat);
        frame.position.set(0, 2.35, wz);
        const win = new THREE.Mesh(new THREE.BoxGeometry(3.54, 0.86, 1.44), emeraldGlowMat);
        win.position.set(0, 2.35, wz);
        const mullion = new THREE.Mesh(new THREE.BoxGeometry(3.58, 0.92, 0.1), trimIronMat);
        mullion.position.set(0, 2.35, wz);
        car.add(frame, win, mullion);
      }
      for (const wz of [-4.6, -2.6, 2.6, 4.6]) {
        for (const ws of [-1.45, 1.45]) {
          const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.22, 12), trimIronMat);
          wheel.rotation.z = Math.PI / 2;
          wheel.position.set(ws, 0.45, wz);
          car.add(wheel);
        }
      }
      // Front & rear emerald lantern
      const lantern = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), emeraldGlowMat);
      lantern.position.set(cs.x < 0 ? 1.85 : -1.85, 2.75, 6.1);
      car.add(lantern);

      car.position.set(cs.x, 0, cs.z);
      car.rotation.y = cs.rotY;
      this.scene.add(car);
    }

    // Wrought-iron gothic lantern posts & weathered wooden fence along both sides
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x2a2d3d, metalness: 0.72, roughness: 0.42 });
    const fenceMat = new THREE.MeshStandardMaterial({ color: 0x3b354a, roughness: 0.88 });
    for (let i = 0; i < 9; i++) {
      const z = -6 - i * 10.5;
      for (const s of [-1, 1]) {
        const lamp = new THREE.Group();
        const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 0.6, 6), ironMat);
        plinth.position.y = 0.3;
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.13, 4.3, 8), ironMat);
        post.position.y = 2.4;
        post.rotation.z = s * 0.05;
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.09, 0.09), ironMat);
        arm.position.set(-s * 0.45, 4.45, 0);
        const cap = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.32, 6), ironMat);
        cap.position.set(-s * 0.82, 4.38, 0);
        const lanternCore = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.14, 0.44, 6), emeraldGlowMat);
        lanternCore.position.set(-s * 0.82, 4.04, 0);
        lamp.add(plinth, post, arm, cap, lanternCore);
        if (glowTex) {
          const lHalo = new THREE.Sprite(
            new THREE.SpriteMaterial({
              map: glowTex,
              color: 0x4ef7d0,
              transparent: true,
              opacity: 0.65,
              depthWrite: false,
              blending: THREE.AdditiveBlending,
            }),
          );
          lHalo.position.set(-s * 0.82, 4.04, 0);
          lHalo.scale.set(3.2, 3.2, 1);
          lamp.add(lHalo);
        }
        lamp.position.set(s * 10.8, 0, z);
        this.scene.add(lamp);

        const picket = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.35, 0.28), fenceMat);
        picket.position.set(s * 9.8, 0.68, z + 3.2);
        picket.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.1;
        this.scene.add(picket);
      }
    }

    // Flanking nocturnal organic trees outside the sidings
    const treeCoords: [number, number, number][] = [
      [-23, -12, 1.2], [23, -14, 1.15],
      [-26, -34, 1.35], [25, -36, 1.3],
      [-24, -62, 1.4], [24, -65, 1.35],
      [-32, -82, 1.5], [32, -84, 1.5],
    ];
    treeCoords.forEach(([tx, tz, sc], idx) => {
      const tree = idx % 2 === 0 ? buildNordicSpruce(300 + idx) : buildOrganicDeciduousTree("oak", 350 + idx).group;
      tree.position.set(tx, 0, tz);
      tree.scale.setScalar(sc);
      this.scene.add(tree);
    });

    // Confetti pool
    const maxConf = 260;
    this.confettiPos = new Float32Array(maxConf * 3);
    this.confettiVel = new Float32Array(maxConf * 3);
    this.confettiLife = new Float32Array(maxConf);
    const colors = new Float32Array(maxConf * 3);
    const palette = [0xff6ad5, 0x56f5d5, 0xffe45e, 0x9b5de5, 0x00bbf9];
    const c = new THREE.Color();
    for (let i = 0; i < maxConf; i++) {
      this.confettiPos[i * 3 + 1] = -20;
      c.setHex(palette[i % palette.length]);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    const confGeo = new THREE.BufferGeometry();
    confGeo.setAttribute("position", new THREE.BufferAttribute(this.confettiPos, 3));
    confGeo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    this.confetti = new THREE.Points(confGeo, new THREE.PointsMaterial({ size: 0.34, vertexColors: true }));
    this.confetti.frustumCulled = false;

    this.readyRing.position.set(0, 0.055, 2.2);
    this.scene.add(this.readyRing, this.confetti, this.tee, this.ball, this.trail.line);

    // The plants the players have found for the garden patch, on a board beside the track
    this.garden = buildFindBoard("garden", { width: 3.4 });
    if (this.garden) {
      this.garden.group.position.set(-9.1, 0, -8.5);
      this.garden.group.rotation.y = 0.42;
      this.scene.add(this.garden.group);
    }
  }

  private spawnZombies(): void {
    for (const z of this.zombies) {
      this.scene.remove(z.group);
      disposeObject3D(z.group);
    }
    this.zombies.length = 0;

    const skinMat = new THREE.MeshStandardMaterial({ color: 0x76cc68, roughness: 0.56 });
    const darkSkinMat = new THREE.MeshStandardMaterial({ color: 0x59a64f, roughness: 0.65 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: 0x2b3248, roughness: 0.85 });
    const bootMat = new THREE.MeshStandardMaterial({ color: 0x1d1a24, roughness: 0.72 });
    const shirtMat = new THREE.MeshStandardMaterial({ color: 0xe6e0d2, roughness: 0.78 });
    const tieMat = new THREE.MeshStandardMaterial({ color: 0xd9384a, roughness: 0.55 });
    const scleraMat = new THREE.MeshStandardMaterial({ color: 0xf4ffd6, emissive: 0x99ff33, emissiveIntensity: 0.65 });
    const pupilMat = new THREE.MeshBasicMaterial({ color: 0x141022 });
    const jacketColors = [0x4c3f6e, 0x3b4d63, 0x5c4238, 0x395449];
    const hatColors = [0xff6ad5, 0x56f5d5, 0xffe45e, 0x9b5de5];

    for (let row = 0; row < 12; row++) {
      const zPos = -7 - row * 5.2;
      for (let col = -2; col <= 2; col++) {
        const xPos = col * 2.8 + (row % 2) * 1.1;
        const group = new THREE.Group();
        group.position.set(xPos, 0, zPos);

        // Grounded contact shadow
        group.add(createContactShadow(0.68, 0.58));

        // Legs & clunky boots
        for (const s of [-1, 1]) {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.11, 0.58, 8), pantsMat);
          leg.position.set(s * 0.18, 0.34, 0);
          const boot = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 0.34), bootMat);
          boot.position.set(s * 0.18, 0.09, 0.06);
          group.add(leg, boot);
        }

        // Sculpted hunched tattered jacket torso + collar + tie
        const bodyMat = new THREE.MeshStandardMaterial({
          color: jacketColors[(row + col + 10) % jacketColors.length],
          roughness: 0.72,
        });
        const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.3, 0.78, 10), bodyMat);
        torso.scale.set(1.12, 1, 0.82);
        torso.position.set(0, 0.96, 0.02);
        torso.rotation.x = 0.1;

        const shirtV = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.34, 4), shirtMat);
        shirtV.rotation.x = Math.PI;
        shirtV.position.set(0, 1.14, 0.25);

        const tie = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.36, 0.04), tieMat);
        tie.position.set(0, 1.0, 0.29);
        tie.rotation.z = 0.1;

        // Hunched shoulders & outstretched goofy arms
        for (const s of [-1, 1]) {
          const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 8), bodyMat);
          shoulder.position.set(s * 0.42, 1.24, 0.06);
          const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.085, 0.56, 8), bodyMat);
          arm.rotation.x = Math.PI * 0.42;
          arm.rotation.z = -s * 0.12;
          arm.position.set(s * 0.44, 1.16, 0.34);
          const hand = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), skinMat);
          hand.position.set(s * 0.45, 1.1, 0.62);
          group.add(shoulder, arm, hand);
        }

        // Rounded sculpted expressive zombie head + underbite jaw + glowing eyes
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.35, 12, 10), skinMat);
        head.scale.set(0.96, 1.08, 0.98);
        head.position.set(0, 1.66, 0.08);
        head.rotation.z = ((row + col) % 2 === 0 ? 1 : -1) * 0.12;
        const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.16, 0.32), darkSkinMat);
        jaw.position.set(0, 1.38, 0.16);
        const brow = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.09, 0.16), darkSkinMat);
        brow.position.set(0, 1.79, 0.33);
        brow.rotation.z = (col % 2 === 0 ? 1 : -1) * 0.08;

        for (const [idx, s] of [-0.13, 0.13].entries()) {
          const eye = new THREE.Mesh(new THREE.SphereGeometry(idx === 0 ? 0.095 : 0.08, 8, 8), scleraMat);
          eye.position.set(s, 1.68 + (idx === 0 ? 0.02 : -0.01), 0.36);
          const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.042, 6, 6), pupilMat);
          pupil.position.set(s * 1.04, 1.68 + (idx === 0 ? 0.02 : -0.01), 0.43);
          group.add(eye, pupil);
        }

        const hat = new THREE.Mesh(
          new THREE.ConeGeometry(0.28, 0.5, 10),
          new THREE.MeshStandardMaterial({ color: hatColors[(row + col + 10) % hatColors.length], roughness: 0.38 }),
        );
        hat.position.set(0.04, 2.18, 0.06);
        hat.rotation.z = -0.12;
        group.add(torso, shirtV, tie, head, jaw, brow, hat);
        this.scene.add(group);

        this.zombies.push({
          group,
          hat,
          bodyMat,
          x: xPos,
          z: zPos,
          dancing: false,
          dancePhase: Math.random() * Math.PI * 2,
          hatVelY: 0,
        });
      }
    }
  }

  private burstConfetti(x: number, y: number, z: number): void {
    const maxConf = this.confettiLife.length;
    for (let i = 0; i < 14; i++) {
      const idx = this.confettiCursor % maxConf;
      this.confettiCursor += 1;
      this.confettiPos[idx * 3] = x;
      this.confettiPos[idx * 3 + 1] = y + 1.4;
      this.confettiPos[idx * 3 + 2] = z;
      this.confettiVel[idx * 3] = (Math.random() - 0.5) * 6;
      this.confettiVel[idx * 3 + 1] = 3.5 + Math.random() * 4.5;
      this.confettiVel[idx * 3 + 2] = (Math.random() - 0.5) * 6;
      this.confettiLife[idx] = 1.1;
    }
  }

  start(): void {
    this.restart();
  }

  restart(): void {
    this.shots = 0;
    this.dancingTotal = 0;
    this.bestCombo = 0;
    this.currentCombo = 0;
    this.score = 0;
    this.path = [];
    this.cursor = 1;
    this.spawnZombies();
    this.resetBall();
    this.phase = "ready";
    this.ctx.showResults(false);
    this.ctx.showStats(null);
    this.ctx.setChoice(null);
    this.ctx.setHint(L("Zombiefältet! Väck sömniga zombier till dansfest (5 slag)", "Zombie Field! Wake up sleepy zombies for a dance party (5 shots)"));
  }

  private resetBall(): void {
    this.tee.position.set(0, 0, 2.2);
    this.tee.visible = true;
    this.ball.position.set(0, 0.3, 2.2);
    this.ball.visible = true;
    this.trail.clear();
    this.gsproCam.snapToTee(this.camera, this.ball.position);
  }

  gates(): { ready: boolean; shot: boolean } {
    const open = this.phase === "ready" || this.phase === "results";
    return { ready: open, shot: open };
  }

  onBallReady(_event: BallReadyEvent): void {
    if (this.phase === "ready") this.ctx.setHint(L("Slag ", "Shot ") + (this.shots + 1) + " / " + TOTAL_SHOTS + L(" · Starta zombiedansen!", " · Start the zombie dance!"));
  }

  onImpact(): void {
    if (this.phase === "ready") this.audio.hit();
  }

  /** Shift + click: the ball is played to the spot under the mouse. */
  clickTarget(event: PointerEvent): ClickSpot | null {
    if (this.phase !== "ready") return null;
    return groundUnderPointer(event, this.camera, this.ball.position, { ground: this.ball.position.y, reach: 100, solids: this.zombies.map((z) => z.group) });
  }

  onShot(event: ShotEvent): void {
    if (this.phase !== "ready") return;
    this.shots += 1;
    this.currentCombo = 0;
    this.tee.visible = false;
    const flight = event.landAt
      ? trajectoryTo(this.ball.position.clone(), event.landAt)
      : trajectory(launchFromShot(event), this.ball.position.clone(), event.totalDistance);
    const launch = flight.stats.launch;
    this.path = flight.path;
    this.duration = Math.max(0.85, flight.duration * 0.85);
    this.timer = 0;
    this.cursor = 1;
    this.phase = "shot";
    this.audio.whoosh();
    this.gsproCam.beginShot(this.camera, this.ball.position, this.path, this.duration, launch.direction);
    this.ctx.showStats({
      shotLabel: L("Slag ", "Shot ") + this.shots + " / " + TOTAL_SHOTS,
      measured: flight.stats.measured,
      distanceM: Math.round(flight.stats.distance * 10) / 10,
      gameDistanceM: Math.round(flight.stats.gameDistance),
      multiplierLabel: "×10",
      ballSpeedMs: launch.ballSpeedMs,
      launchAngleDeg: (launch.launchAngle * 180) / Math.PI,
      scoreLabel: L("Danspoäng", "Dance score"),
      scoreValue: String(this.score),
    });
  }

  update(dt: number): void {
    this.fx.update(dt);
    this.atmosphere?.update(dt);
    this.shake.update(dt);
    this.clock += dt;
    this.soundCooldown = Math.max(0, this.soundCooldown - dt);

    for (const z of this.zombies) {
      if (!z.dancing) {
        z.group.rotation.z = Math.sin(this.clock * 1.4 + z.dancePhase) * 0.08;
      } else {
        z.dancePhase += dt * 9.5;
        z.group.position.y = Math.abs(Math.sin(z.dancePhase)) * 0.65;
        z.group.rotation.y += dt * 4.5;
        z.group.rotation.z = Math.sin(z.dancePhase) * 0.22;
        z.hat.position.y = 2.15 + Math.abs(Math.sin(z.dancePhase * 1.3)) * 0.7;
      }
    }

    if (this.confetti) {
      const attr = this.confetti.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < this.confettiLife.length; i++) {
        if (this.confettiLife[i] <= 0) continue;
        this.confettiLife[i] -= dt;
        this.confettiVel[i * 3 + 1] -= 7.5 * dt;
        this.confettiPos[i * 3] += this.confettiVel[i * 3] * dt;
        this.confettiPos[i * 3 + 1] = Math.max(0.05, this.confettiPos[i * 3 + 1] + this.confettiVel[i * 3 + 1] * dt);
        this.confettiPos[i * 3 + 2] += this.confettiVel[i * 3 + 2] * dt;
      }
      attr.needsUpdate = true;
    }

    if (this.phase === "shot" && this.path.length > 1) {
      this.timer += dt;
      const progress = clamp(this.timer / this.duration, 0, 1);
      const targetIdx = Math.min(this.path.length - 1, Math.floor(progress * (this.path.length - 1)));
      while (this.cursor <= targetIdx) {
        const a = this.path[this.cursor - 1];
        const b = this.path[this.cursor];
        const seg = new THREE.Line3(a, b);
        const near = new THREE.Vector3();
        for (const z of this.zombies) {
          if (z.dancing) continue;
          seg.closestPointToPoint(new THREE.Vector3(z.x, 1.0, z.z), true, near);
          if (Math.hypot(near.x - z.x, near.z - z.z) <= 2.6 && near.y < 3.8) {
            z.dancing = true;
          this.fx.burstSparks(new THREE.Vector3(z.x, 1.1, z.z), 0xff77e9, 10);
          this.fx.spawnShockwave(new THREE.Vector3(z.x, 0.08, z.z), 0x7bff6b, 2.0);
          this.shake.kick(0.14);
            z.bodyMat.color.setHex(0xff6ad5);
            z.bodyMat.emissive.setHex(0x6b1866);
            this.dancingTotal += 1;
            this.currentCombo += 1;
            this.bestCombo = Math.max(this.bestCombo, this.currentCombo);
            this.score += 10 + this.currentCombo * 5;
            this.burstConfetti(z.x, 0, z.z);
            if (this.soundCooldown <= 0) {
              this.audio.zombieDance();
              this.soundCooldown = 0.09;
            }
          }
        }
        this.trail.push(b.x, b.y, b.z);
        this.cursor += 1;
      }
      const cur = this.path[Math.min(this.cursor - 1, this.path.length - 1)];
      this.ball.position.copy(cur);
      this.gsproCam.updateFlight(this.camera, cur, this.path, this.cursor, progress, dt);

      if (progress >= 1) {
        this.phase = "resolve";
        this.gsproCam.triggerImpact(0.18, 0.25);
        this.timer = 0;
        this.ctx.setHint(this.currentCombo > 0 ? L("Danskombo ×", "Dance combo ×") + this.currentCombo + "! " + this.dancingTotal + L(" dansande vänner!", " dancing friends!") : L("Prova rakt mot gänget nästa slag!", "Try aiming straight at the crowd next shot!"));
      }
    } else if (this.phase === "resolve") {
      this.timer += dt;
      this.gsproCam.updateResolve(this.camera, this.ball.position, this.timer / 0.75, dt);
      if (this.timer >= 0.75) {
        if (this.shots >= TOTAL_SHOTS) {
          this.phase = "results";
          this.audio.cheer();
          this.ctx.showResults(true, L("Zombiefältet: ", "Zombie Field: ") + this.dancingTotal + L(" dansande vänner · Bästa kombo ×", " dancing friends · Best combo ×") + this.bestCombo + " · " + this.score + L(" p", " pts"));
          this.ctx.setChoice({
            left: t("common.playAgain"),
            right: t("common.menu"),
            prompt: L("Vänster för att spela igen · Höger för meny", "Left to play again · Right for menu"),
            onLeft: () => this.restart(),
            onRight: () => this.ctx.enterWorld(),
            onStraightDouble: () => this.ctx.enterWorld(),
          });
        } else {
          this.resetBall();
          this.phase = "ready";
          this.ctx.setHint(L("Slag ", "Shot ") + (this.shots + 1) + " / " + TOTAL_SHOTS + L(" · Fler zombier vill dansa!", " · More zombies want to dance!"));
        }
      }
    }
  }

  render(renderer: THREE.WebGLRenderer): void {
    this.aaa.ensure(renderer);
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
    this.atmosphere?.dispose();
    this.atmosphere = null;
    this.aaa.dispose();
    this.fx.dispose();
    this.trail.dispose();
    this.garden?.dispose();
    disposeObject3D(this.scene);
  }
}