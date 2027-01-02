import * as THREE from "three";
import { L } from "../../i18n/index";
import { AaaFxSystem } from "../shared/aaaVisuals";
import { DERBY_LAP, derbyPoint } from "./derbyOval";
import { instanceCosyDecor, applyCosyAtmosphere, buildCosyGround, buildCosyStand, buildCosyWoodland, cosyRender, rectOutside, scatterCosyDetails, COSY, cosyStd } from "./forest/cosyKit";
import { buildFlowerPlanterBox, buildWildflowerMeadow } from "./ponyScenery";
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
import type { PonyChoice } from "./herd";
import { HorseActor } from "./HorseActor";
import { kidsResult, kidsScreenOf } from "../../ui/kidsResult";

type Phase = "ready" | "gallop" | "finish";

type Racer = {
  actor: HorseActor;
  laneX: number;
  z: number;
  startZ: number;
  targetZ: number;
  brakeZ: number;
  advance: number;
  isPlayer: boolean;
};

type Spark = {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
};

const FINISH_Z = -DERBY_LAP;
const LANE_X = [-3.9, -1.3, 1.3, 3.9];
const RACER_IDS: PonyChoice[] = ["sno", "sol", "domino", "kanel"];

export class GallopRaceMode implements GameMode {
  readonly id = "galopplopp" as const;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(52, 1, 0.1, 700);
  private readonly finishFill = new THREE.DirectionalLight(0xffe2bd, 0);
  private readonly trackSun = new THREE.DirectionalLight(0xfff1cf, 1.55);
  private readonly fx = new AaaFxSystem(90);

  private readonly assets: HorseAssets;
  private readonly audio: GameAudio;
  private readonly ctx: ModeContext;
  private readonly ball = createGolfBall(0.095);
  private readonly tee = createGolfTee(0.11);
  private readonly teeMat = createTeeMat(0.45, 0x25743c);
  private readonly paceMarks = new THREE.Group();
  private readonly readyRing = createReadyRing(0xffe46b, 0.48);
  private readonly trail = new BallTrail(0xffe066, 80, 0.15);

  private racers: Racer[] = [];
  private sparks: Spark[] = [];
  private ballState: BallState | null = null;
  private roll: RollToRest | null = null;

  phase: Phase = "ready";
  shots = 0;
  readonly lapLength = DERBY_LAP;
  private readonly stadium = new THREE.Group();
  private lastMetres = -1;
  racesWon = 0;
  raceNumber = 1;
  lastPlace = 0;
  private raceLeg = 0;
  private stamina = 1;
  private finishPlace = 1;

  private clock = 0;
  private moveTimer = 0;
  private moveDuration = 1.45;
  private finishTimer = 0;
  private sparkAccum = 0;
  private readonly camLook = new THREE.Vector3(0, 1.2, -10);

  private readonly dayRound: boolean;
  get dayComplete() {
    return this.dayRound && this.phase === "finish" && this.finishTimer >= 1.55;
  }

  constructor(assets: HorseAssets, audio: GameAudio, ctx: ModeContext, dayRound = false) {
    this.dayRound = dayRound;
    this.assets = assets;
    this.audio = audio;
    this.ctx = ctx;
    this.buildTrack();
    if (dayRound) {
      this.finishFill.position.set(-2, 4, -7);
      this.scene.add(this.finishFill);
    }
    // Shared cosy horse look from Horse Forest Walk: woodland frame, bushes, flower clumps and animals.
    {
      const wood = buildCosyWoodland({
        seed: 165,
        minX: -150,
        maxX: 150,
        minZ: -135,
        maxZ: 130,
        spacing: 6.4,
        keepOut: (x, z) => (x > -58 && x < 18 && z > -53 && z < 70),
        animals: [{ kind: "rabbit", x: -19, z: -8, faceYaw: 1.1 }, { kind: "deer", x: 24, z: -60, faceYaw: -1.7 }],
      });
      this.scene.add(wood.group);
      this.scene.add(
        scatterCosyDetails({
          seed: 215,
          count: 120,
          area: { minX: -60, maxX: 60, minZ: -130, maxZ: 30 },
          keepOut: (x, z) => (x > -58 && x < 18 && z > -53 && z < 70),
        }),
      );
      applyCosyAtmosphere(this.scene, { fogNear: 120, fogFar: 420 });
    }
    // Batch the scenery once before putting it in the rider's local frame.
    instanceCosyDecor(this.scene);
    for (const o of [...this.scene.children]) {
      if (!(o instanceof THREE.Light) && o !== this.trackSun.target && o !== this.fx.group &&
          o !== this.teeMat && o !== this.readyRing && o !== this.tee && o !== this.ball &&
          o !== this.trail.line && o !== this.paceMarks) this.stadium.add(o);
    }
    this.scene.add(this.stadium);
  }

  private alignStadium() {
    // Golf physics, targeting and camera stay in straight metres. Bring the
    // oval tangent to Sol, then place each rival at its own point on the bend.
    const z = this.player()?.z ?? 0;
    const here = derbyPoint(-z);
    const c = Math.cos(here.yaw), s = Math.sin(here.yaw);
    this.stadium.rotation.y = -here.yaw;
    this.stadium.position.set(-c*here.x+s*here.z, 0, z-s*here.x-c*here.z);
    for (const r of this.racers) {
      const pt = derbyPoint(-r.z, r.laneX);
      const dx = pt.x-here.x, dz = pt.z-here.z;
      r.actor.root.position.set(c*dx-s*dz, 0, z+s*dx+c*dz);
      r.actor.root.rotation.y = Math.PI + pt.yaw - here.yaw;
    }
  }

  private buildTrack(): void {
    this.scene.background = new THREE.Color(0x78c7f7);

    this.scene.add(new THREE.HemisphereLight(0xf6fbff, 0x4f913d, 1.2));
    const sun = this.trackSun;
    sun.position.set(22, 34, 18);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0005;
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 140;
    const d = 46;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    this.scene.add(sun, sun.target);
    this.scene.add(this.fx.group);

    // Wide photorealistic Scandinavian meadow
    const meadow = buildCosyGround({ size: 520, centerZ: -30, y: -0.004, segments: 170, hills: { flat: rectOutside(-70, 60, -100, 110), amplitude: 4.6 } });
    meadow.position.set(0, 0, 0);
    meadow.receiveShadow = true;
    this.scene.add(meadow);

    // Four vivid alternating sunlit Swedish Derby racing turf lanes
    // Tile one deterministic sand surface across all four lanes.
    const sand = new Uint8Array(128 * 256 * 4);
    let seed = 41;
    for (let i = 0; i < sand.length / 4; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const x = i % 128;
      const y = Math.floor(i / 128);
      const bend = 5 * Math.sin(y * Math.PI / 64) + 2 * Math.cos(y * Math.PI / 16);
      const hoofTrack = Math.abs(Math.abs(x - 64 + bend) - 13);
      sand.fill(184 + (seed >>> 26) - Math.max(0, 9 - hoofTrack) * (1.5 + 1.4 * Math.cos(y*Math.PI/16)), i*4, i*4+3);
      sand[i*4+3] = 255;
    }
    const grain = new THREE.DataTexture(sand, 128, 256, THREE.RGBAFormat);
    grain.wrapS = grain.wrapT = THREE.RepeatWrapping;

    grain.generateMipmaps = true;
    grain.minFilter = THREE.LinearMipmapLinearFilter;
    grain.magFilter = THREE.LinearFilter;
    grain.needsUpdate = true;
    const laneMatLight = cosyStd(0xe2b878, 0.92);
    const laneMatDark = cosyStd(0xd2a464, 0.92);
    laneMatLight.map = laneMatDark.map = grain;
    grain.repeat.set(1, DERBY_LAP / 5);
    for (let i = 0; i < 4; i++) {
      const geometry = new THREE.PlaneGeometry(2.6, DERBY_LAP, 1, DERBY_LAP);
      const points = geometry.attributes.position;
      for (let k=0; k<points.count; k++) {
        const pt = derbyPoint(points.getY(k) + DERBY_LAP/2, LANE_X[i]+points.getX(k));
        points.setXYZ(k,pt.x,-pt.z,0);
      }
      const lane = new THREE.Mesh(geometry, i % 2 === 0 ? laneMatLight : laneMatDark);
      lane.rotation.x = -Math.PI / 2;
      lane.position.y = .012;
      lane.receiveShadow = true;
      this.scene.add(lane);
    }

    // White lane dividers + white side rails with bunting flags
    const railMat = cosyStd(COSY.fenceRail, 0.82);
    const buntingColors = [0xff5964, 0xffd23f, 0x3bceac, 0x4ea8de, 0xf77fbe];
    const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(.16,1.1,.16),railMat,64);
    const flags = new THREE.InstancedMesh(new THREE.ConeGeometry(.24,.45,3),cosyStd(0xffffff,.45),64);
    const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(.055,.075,5,8),railMat,16);
    const banners = new THREE.InstancedMesh(new THREE.BoxGeometry(.08,2.4,.95),cosyStd(0xffffff,.6),16);
    const pole = new THREE.Object3D();
    posts.castShadow = true;
    this.scene.add(posts,flags,poles,banners);
    let idx = 0;
    for (const side of [-1, 1]) {
      const rx = side * 6.2;
      for (let d=0; d<DERBY_LAP; d+=7) {
        const {x,z,yaw} = derbyPoint(d, rx);
        const color = new THREE.Color(buntingColors[idx % buntingColors.length]);
        pole.position.set(x,.55,z);
        pole.rotation.set(0,yaw,0);
        pole.updateMatrix();
        posts.setMatrixAt(idx,pole.matrix);
        pole.position.y = 1.32;
        pole.rotation.z = side*.35;
        pole.updateMatrix();
        flags.setMatrixAt(idx,pole.matrix);
        flags.setColorAt(idx,color);
        if (idx%4 === 0) {
          const pt = derbyPoint(d, side*8.6);
          pole.position.set(pt.x,2.5,pt.z);
          pole.rotation.set(0,yaw,0);
          pole.updateMatrix();
          poles.setMatrixAt(idx/4,pole.matrix);
          pole.translateZ(.5);
          pole.position.y = 3.75;
          pole.updateMatrix();
          banners.setMatrixAt(idx/4,pole.matrix);
          banners.setColorAt(idx/4,color);
        }
        idx++;
      }
      const rail = new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1), railMat, DERBY_LAP);
      const piece = new THREE.Object3D();
      for (let d=0; d<DERBY_LAP; d+=2) {
        const start = derbyPoint(d, rx), end = derbyPoint(d+2, rx);
        const dx = end.x-start.x, dz = end.z-start.z;
        piece.rotation.y = Math.atan2(dx, dz);
        piece.scale.set(.1,.11,Math.hypot(dx,dz)+.025);
        for (let j=0; j<2; j++) {
          piece.position.set((start.x+end.x)/2, .54+j*.44, (start.z+end.z)/2);
          piece.updateMatrix();
          rail.setMatrixAt(d+j,piece.matrix);
        }
      }
      this.scene.add(rail);
    }

    this.scene.add(
      buildWildflowerMeadow({
        count: 160,
        minX: -30,
        maxX: -11,
        minZ: -10,
        maxZ: 25,
        excludeRect: { minX: -6.8, maxX: 6.8, minZ: -135, maxZ: 16 },
        seed: 55,
      }),
    );
    // Derby spectator grandstands + flower planter boxes lining both rails
    for (let i = 0; i < 3; i++) {
      const gz = -9 + i * 15;
      const rightStand = buildCosyStandFromOpts({ length: 13, seed: 41 + i * 5, facing: -1 });
      rightStand.position.set(10.8, 0, gz);
      const leftStand = buildCosyStandFromOpts({ length: 13, seed: 61 + i * 5, facing: 1 });
      leftStand.position.set(derbyPoint(DERBY_LAP/2).x - 10.8, 0, gz);
      this.scene.add(rightStand, leftStand);
    }
    for (let z = 0; z > -DERBY_LAP; z -= 28) {
      for (const side of [-1, 1]) {
        const box = buildFlowerPlanterBox(Math.abs(z) + (side > 0 ? 4 : 1));
        const pt = derbyPoint(-z, side*7.2);
        box.position.set(pt.x,0,pt.z);
        box.rotation.y = Math.PI/2 + pt.yaw;
        this.scene.add(box);
      }
    }

    // Checkered Finish Arch at FINISH_Z
    const archGroup = new THREE.Group();
    archGroup.position.set(0, 0, 0);
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0xe84855, roughness: 0.5 });
    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.25, 5.2, 12), pillarMat);
      pillar.position.set(side * 6.2, 2.6, 0);
      pillar.castShadow = true;
      archGroup.add(pillar);
    }
    // Checkered banner across the top
    for (let c = 0; c < 12; c++) {
      const sq = new THREE.Mesh(
        new THREE.BoxGeometry(1.05, 0.95, 0.22),
        new THREE.MeshStandardMaterial({
          color: c % 2 === 0 ? 0xffffff : 0x222634,
          roughness: 0.45,
        }),
      );
      sq.position.set(-5.75 + c * 1.05, 4.75, 0);
      archGroup.add(sq);
    }
    // White finish line on the grass
    const finishLine = new THREE.Mesh(
      new THREE.PlaneGeometry(11.6, 0.9),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 }),
    );
    finishLine.rotation.x = -Math.PI / 2;
    finishLine.position.set(0, 0.025, 0);
    archGroup.add(finishLine);
    this.scene.add(archGroup);

    // Distance marker gates along the way
    for (const mz of [1,2,3]) {
      const stripe = new THREE.Mesh(
        new THREE.PlaneGeometry(11.2, 0.28),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45 }),
      );
      stripe.rotation.x = -Math.PI / 2;
      const pt = derbyPoint(mz*DERBY_LAP/4);
      stripe.rotateZ(pt.yaw);
      stripe.position.set(pt.x, 0.02, pt.z);
      this.scene.add(stripe);
    }

    // Back-to-back spectators inside the final straight.
    for (const side of [-1,1] as const) {
      const stand = buildCosyStand(12,side);
      stand.position.set(derbyPoint(112).x/2 + side*6,0,9);
      this.scene.add(stand);
    }

    // Ground chevrons lead from the playable ball down Sol's lane.
    const wing = new THREE.BoxGeometry(.62, .018, .16);
    for (let i=0; i<3; i++) {
      const paint = new THREE.MeshBasicMaterial({ color: 0xfff5aa });
      const mark = new THREE.Group();
      for (const side of [-1,1]) {
        const bar = new THREE.Mesh(wing, paint);
        bar.position.x = side * .24;
        bar.rotation.y = -side * .55;
        bar.raycast = () => {};
        mark.add(bar);
      }
      mark.position.z = -1.15 - i * .83;
      this.paceMarks.add(mark);
    }
    this.scene.add(this.paceMarks);
    this.scene.add(this.teeMat, this.readyRing, this.tee, this.ball, this.trail.line);
  }

  private solBadge?: THREE.Sprite;

  private markSol(): void {
    if (typeof document === "undefined" || !document.createElement) return;
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 128;
    const pen = canvas.getContext?.("2d");
    if (!pen?.roundRect) return;
    pen.fillStyle = "#ffcf42";
    pen.beginPath();
    pen.moveTo(106, 90);
    pen.lineTo(128, 124);
    pen.lineTo(150, 90);
    pen.fill();
    pen.beginPath();
    pen.roundRect(6, 6, 244, 90, 45);
    pen.fill();
    pen.fillStyle = "#162e44";
    pen.font = "900 68px system-ui";
    pen.textAlign = "center";
    pen.fillText("SOL", 128, 76);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const badge = this.solBadge = new THREE.Sprite(new THREE.SpriteMaterial({
      map, depthWrite: false, toneMapped: false, sizeAttenuation: false,
    }));
    badge.scale.set(.092, .046, 1);
    this.scene.add(badge);
  }

  private spawnRacers(): void {
    if (this.racers.length) return;

    for (let i = 0; i < 4; i++) {
      const id = RACER_IDS[i];
      const actor = new HorseActor(this.assets.sol, id);
      const isPlayer = i === 1;
      if (isPlayer) { this.markSol(); actor.saddleUp(); }

      const laneX = LANE_X[i];
      actor.position.set(laneX, 0, 0);
      actor.root.position.set(laneX, 0, 0);
      actor.root.rotation.y = Math.PI;
      actor.play("Idle");
      this.scene.add(actor.root);
      this.racers.push({
        actor,
        laneX,
        z: 0,
        startZ: 0,
        targetZ: 0,
        brakeZ: 0,
        advance: 0,
        isPlayer,
      });
    }
  }

  private player(): Racer | undefined {
    return this.racers.find((r) => r.isPlayer);
  }

  private setupTeeAtPlayer(): void {
    // A long shot can outlive the sprint. Retire it before positioning the next ball.
    this.ballState = null;
    this.roll = null;
    const p = this.player();
    const pz = p ? p.z : 0;
    const px = p ? p.laneX : -1.3;
    const teeZ = pz - 1.4;
    const teeX = px + .85;
    // Centre the shadow frustum along this sprint, including the finish.
    this.trackSun.target.position.z = pz - 24;
    this.trackSun.position.z = this.trackSun.target.position.z + 18;
    this.teeMat.position.set(teeX, 0.015, teeZ);
    this.readyRing.position.set(teeX, 0.03, teeZ);
    this.readyRing.visible = true;
    this.paceMarks.position.set(teeX, .04, teeZ);
    this.paceMarks.visible = true;
    this.tee.position.set(teeX, 0.025, teeZ);
    this.tee.visible = true;
    this.ball.position.set(teeX, 0.15, teeZ);
    this.ball.visible = true;
    this.trail.clear();

    if (p) this.followStride(p, 0);
  }

  // Blend into the chase shot and back in Sol's moving frame. Both ends
  // match the tee camera exactly, even if a targeted roll outlasts the boost.
  private followStride(p: Racer, t: number) {
    const chase = Math.sin(Math.PI * t) ** 2;
    this.camera.position.set(p.laneX + 4.2 - 2.4 * chase, 4.4 - 1.4 * chase, p.z + 6.8 + 2.4 * chase);
    this.camLook.set(p.laneX * (1 - chase), 1.1 + .1 * chase, p.z - 6 - 4 * chase);
    this.camera.lookAt(this.camLook);
  }

  private spawnBurst(pos: THREE.Vector3, count = 18): void {
    const palette = [0xffd23f, 0xfff3a8, 0xff5964, 0x3bceac, 0x4ea8de];
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.13, 0),
        new THREE.MeshBasicMaterial({ color: palette[i % palette.length] }),
      );
      mesh.position.copy(pos);
      this.scene.add(mesh);
      this.sparks.push({
        mesh,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 4.5,
          1.4 + Math.random() * 3.5,
          (Math.random() - 0.5) * 4.5,
        ),
        life: 0,
        maxLife: 0.75 + Math.random() * 0.55,
      });
    }
  }

  private clearSparks(): void {
    for (const s of this.sparks) {
      this.scene.remove(s.mesh);
      s.mesh.geometry.dispose();
      (s.mesh.material as THREE.Material).dispose();
    }
    this.sparks = [];
  }

  private resetLapPositions(): void {
    this.lastMetres = -1;
    this.raceLeg = 0;
    this.stamina = 1;
    for (const r of this.racers) {
      r.z = 0;
      r.startZ = 0;
      r.targetZ = 0;
      r.brakeZ = 0;
      r.actor.position.set(r.laneX, 0, 0);
      r.actor.root.position.set(r.laneX, 0, 0);
      r.actor.root.rotation.y = Math.PI;
      r.actor.play("Idle");
    }
    this.setupTeeAtPlayer();
  }

  start(): void {
    this.restart();
  }

  restart(): void {
    this.shots = 0;
    this.racesWon = 0;
    this.lastPlace = 0;
    this.finishFill.intensity = 0;
    this.raceNumber = 1;
    this.ballState = null;
    this.trail.clear();
    this.clearSparks();
    this.ctx.setChoice(null);
    this.ctx.showResults(false);
    this.ctx.showStats(null);
    this.spawnRacers();
    this.resetLapPositions();
    this.phase = "ready";
    this.ctx.setHint(L("🏁 Ett varv · ", "🏁 One lap · ") + DERBY_LAP + " m");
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
      for (const r of this.racers) r.actor.play("Gallop");
    }
  }

  /** Shift + click: the ball is played to the spot under the mouse. */
  clickTarget(event: PointerEvent): ClickSpot | null {
    if (this.phase !== "ready") return null;
    return groundUnderPointer(event, this.camera, this.ball.position, { ground: 0, reach: 70, scene: this.scene });
  }

  onShot(event: ShotEvent): void {
    if (this.phase !== "ready") return;
    const player = this.player();
    if (!player) return;

    this.shots += 1;
    const click = event.landAt ? planToRest({ x: this.ball.position.x, y: 0.15, z: this.ball.position.z }, event.landAt) : null;
    this.roll = click?.roll ?? null;
    const launch = launchFromShot(event);
    this.ballState = click?.ball ?? createBallState(
      { x: this.ball.position.x, y: 0.15, z: this.ball.position.z },
      clamp(launch.ballSpeedMs * 0.55, 8, 42),
      clamp(launch.launchAngle, 0.05, 0.5),
      clamp(launch.direction * 0.35, -0.35, 0.35),
      launch.backspinRpm,
      launch.sidespinRpm,
    );
    this.tee.visible = false;
    this.readyRing.visible = false;
    this.paceMarks.visible = false;

    // A straight, even canter conserves energy. Spend the reserve in the finish.
    const power = clamp(launch.ballSpeedMs / 40, .15, 1.25);
    const line = 1 - .25 * clamp(Math.abs(launch.direction) / .42, 0, 1);
    const playerAdvance = (24 + power * 24) * line * (.82 + .18 * this.stamina);
    this.stamina = clamp(this.stamina + (.73-power)*.8, 0, 1);
    const advances = [39 + Math.min(this.raceLeg,6)*.85, playerAdvance, 44-Math.min(this.raceLeg,6)*1.35, 37.5];
    this.raceLeg++;
    this.planStride(player, advances, true);
    this.moveDuration = 1.45;
    this.moveTimer = 0;
    this.sparkAccum = 0;
    this.phase = "gallop";
    this.audio.jump();
    this.spawnBurst(new THREE.Vector3(player.laneX, 1.1, player.z), 14);

    const remaining = Math.max(0, Math.round(player.targetZ - FINISH_Z));
    this.ctx.setHint(
      remaining <= 0
        ? L("Spurt mot mållinjen! Heja Sol!", "Sprint to the finish line! Go Sol!")
        : power > 0.6
          ? L("Guldgalopp! ", "Golden gallop! ") + remaining + L(" m kvar till mål!", " m to the finish!")
          : L("Bra fart framåt! ", "Great speed ahead! ") + remaining + L(" m kvar till mål!", " m to the finish!"),
    );

    const estDist = event.totalDistance ?? Math.round(launch.ballSpeedMs * 2.1);
    this.ctx.showStats({
      shotLabel: L("Lopp ", "Race ") + this.raceNumber + L(" · Slag ", " · Shot ") + this.shots,
      measured: event.totalDistance !== undefined,
      distanceM: estDist,
      gameDistanceM: Math.round(playerAdvance),
      ballSpeedMs: launch.ballSpeedMs,
      launchAngleDeg: (launch.launchAngle * 180) / Math.PI,
      scoreLabel: L("Ork", "Stamina"),
      scoreValue: Math.round(this.stamina*100) + "%",
    });
  }

  private planStride(player:Racer, advances:number[], boost:boolean) {
    const timeToLine = (r:Racer, metres:number) => (r.z-FINISH_Z) / metres;
    const crossing = timeToLine(player, advances[this.racers.indexOf(player)]);
    this.finishPlace = 1;
    for (const [i,r] of this.racers.entries()) {
      if (!r.isPlayer && timeToLine(r, advances[i]) < crossing) this.finishPlace++;
      r.startZ = r.z;
      r.advance = advances[i];
      r.targetZ = Math.max(FINISH_Z - 5, r.z - r.advance);
    }
    // Preserve the order in which the noses crossed the line. A shared
    // five-metre run-out parked every finisher side by side for the photo.
    // Only shorten the run-out after crossing, never the approach.
    for (const r of this.racers) {
      if (r.startZ > FINISH_Z && r.targetZ <= FINISH_Z) {
        const ahead = this.racers.filter(other => other.startZ <= FINISH_Z ||
          timeToLine(other, other.advance) < timeToLine(r, r.advance)).length;
        r.brakeZ = FINISH_Z - [5, 2.4, 1.4, .6][ahead];
      }
      // A runner that barely crossed last turn can still coast to its mark.
      if (r.targetZ <= FINISH_Z) r.targetZ = Math.max(r.targetZ, r.brakeZ);
      if (boost && r.targetZ < r.startZ) r.actor.play("Gallop");
    }

  }

  // The opening shot starts the clock. Sol keeps moving while the player
  // lines up another shot, but the pack has a slightly faster cruising pace.
  private cruise(dt:number, rolling = false) {
    const player = this.player()!;
    this.planStride(player, [5.4*dt, 4.7*dt, 5.2*dt, 5*dt], false);
    if (player.targetZ <= FINISH_Z) {
      // Reuse the finish camera, podium and scoring even without a last shot.
      this.moveTimer = this.moveDuration;
      this.phase = "gallop";
      this.tee.visible = this.readyRing.visible = this.paceMarks.visible = this.ball.visible = false;
      return;
    }
    const dz = player.targetZ-player.z;
    for (const r of this.racers) {
      if (r.z > r.targetZ && r.targetZ === r.brakeZ) r.actor.play("Idle");
      r.actor.position.z = r.actor.root.position.z = r.z = r.targetZ;
    }
    for (const o of [this.teeMat,this.tee,this.readyRing,this.paceMarks,this.trackSun,this.trackSun.target,this.camera]) o.position.z += dz;
    if (!rolling) this.ball.position.z += dz;
    this.camLook.z += dz;
    if (Math.floor(this.clock*4) !== Math.floor((this.clock-dt)*4)) {
      this.audio.gallop();
      this.fx.hoofDust(player.laneX,player.z,Math.floor(this.clock*4)%2 ? -1 : 1);
    }
  }

  update(dt: number): void {
    this.fx.update(dt);
    this.clock += dt;
    for (const r of this.racers) r.actor.update(dt);

    // Update golden trail sparks
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.life += dt;
      s.vel.y -= 6.5 * dt;
      s.mesh.position.addScaledVector(s.vel, dt);
      s.mesh.rotation.y += 6 * dt;
      s.mesh.scale.setScalar(Math.max(0.01, 1 - s.life / s.maxLife));
      if (s.life >= s.maxLife) {
        this.scene.remove(s.mesh);
        s.mesh.geometry.dispose();
        (s.mesh.material as THREE.Material).dispose();
        this.sparks.splice(i, 1);
      }
    }

    // Finish a targeted roll and present its landing before re-teeing.
    const rollingToTarget = this.ballState && this.roll && !this.roll.done;
    if (this.ballState) {
      const step = stepBall(this.ballState, dt, 0.095);
      this.roll?.follow(this.ballState, step, dt);
      this.ball.position.set(this.ballState.pos.x, this.ballState.pos.y, this.ballState.pos.z);
      this.trail.push(this.ball.position.x, this.ball.position.y, this.ball.position.z);
      if (step.stopped) this.ballState = null;
    }

    // A long shift-click roll can outlast the sprint. Keep the horse and
    // camera moving without dragging the simulated ball away from its target.
    if (this.phase === "gallop" && rollingToTarget && this.moveTimer >= this.moveDuration &&
        this.player()!.z > FINISH_Z) {
      this.cruise(dt, true);
      if (this.player()!.targetZ > FINISH_Z) return;
    }
    if (this.phase === "ready" && this.raceLeg > 0) this.cruise(dt);
    if (this.phase === "gallop") {
      const previousTime = this.moveTimer;
      this.moveTimer += dt;
      const t = clamp(this.moveTimer / this.moveDuration, 0, 1);
      const ease = t * (1.72 - .72*t);

      for (const r of this.racers) {
        r.z = Math.max(r.targetZ,r.startZ - r.advance * ease);
        // The race interpolates position directly, bypassing HorseActor.moveToward
        // and its hoof callback. Stagger contacts and stop as the horses slow.
        const offset = (r.laneX + 4) * .039;
        const beat = Math.floor((this.moveTimer + offset) / .155);
        if (r.z > r.targetZ && t < .88 && beat !== Math.floor((previousTime + offset) / .155)) {
          this.fx.hoofDust(r.laneX, r.z, beat % 2 ? -1 : 1);
          if (r.isPlayer && beat % 2) this.audio.gallop();
        }
        r.actor.position.set(r.laneX, 0, r.z);
        r.actor.root.position.set(r.laneX, 0, r.z);
        r.actor.root.rotation.y = Math.PI;
      }

      const p = this.player();
      if (p) {
        this.sparkAccum += dt;
        if (this.sparkAccum > 0.09) {
          this.sparkAccum = 0;
          this.spawnBurst(new THREE.Vector3(p.laneX, 0.8, p.z + 1.1), 3);
        }
        if (p.targetZ <= FINISH_Z && t >= .44) {
          // A single broadcast cut for the last stride. Stay beyond the
          // finish arch, keeping the outer lanes in frame on narrow screens.
          if (this.dayRound) this.finishFill.intensity = 1.15;
          const focus = this.dayRound && this.finishPlace === 1;
          const back = focus ? Math.max(4.95, 8.9 / this.camera.aspect) : Math.max(5.3, 9.8 / this.camera.aspect);
          const cameraZ = this.dayRound && !focus ? Math.min(...this.racers.map(r => r.z)) - 11.6 / this.camera.aspect : p.z - back;
          this.camera.position.set(focus ? p.laneX : this.dayRound ? 0 : -.65, 1.07, Math.min(FINISH_Z - 1, cameraZ));
          this.camLook.set(focus ? p.laneX : this.dayRound ? 0 : -.25, 1.05, p.z);
          this.camera.lookAt(this.camLook);
        } else {
          this.followStride(p, t);
        }
      }

      if (t >= 1 && !rollingToTarget) {
        for (const r of this.racers) if (r.z <= FINISH_Z || (p && p.z <= FINISH_Z)) r.actor.play("Idle");
        if (p && p.z <= FINISH_Z) {
          this.lastPlace = this.finishPlace;
          if (this.lastPlace === 1) this.racesWon += 1;
          kidsResult(this.lastPlace === 1 ? "super" : "hit", kidsScreenOf(new THREE.Vector3(p.laneX, 1.5, p.z), this.camera), "I MÅL!");
          this.phase = "finish";
          this.finishTimer = 0;
          this.audio.cheer();
          if (this.lastPlace === 1) {
            if (this.dayRound) {
              for (const side of [-1, 1]) this.spawnBurst(new THREE.Vector3(p.laneX + side * 1.3, 1.5, p.z + 1), 18);
            } else this.spawnBurst(new THREE.Vector3(p.laneX, 2.2, FINISH_Z), 36);
          }
          this.ctx.setHint(this.dayRound ? "" : this.lastPlace === 1 ? L("Sol vinner!", "Sol wins!") : L("I mål · Plats ", "Finish · Place ") + this.lastPlace + "/4");
        } else {
          kidsResult("hit", kidsScreenOf(p ? new THREE.Vector3(p.laneX, 1.2, p.z) : null, this.camera));
          this.afterMoveCheck();
        }
      }
    } else if (this.phase === "finish") {
      this.finishTimer += dt;
      // Horse Day dissolves directly from the finish into the paddock.
      // Only a standalone race needs another starting grid.
      if (!this.dayRound && this.finishTimer >= 1.55) {
        this.raceNumber += 1;
        this.resetLapPositions();
        this.afterMoveCheck();
      }
    } else if (this.phase === "ready") {
      if (this.raceLeg > 0) this.showRemaining();
      for (let i=0; i<this.paceMarks.children.length; i++) {
        const mark = this.paceMarks.children[i];
        const pulse = Math.max(0, Math.cos(this.clock * 5 - i * 1.3));
        mark.scale.setScalar(.9 + pulse * .32);
        const bar = mark.children[0] as THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>;
        bar.material.color.setRGB(1, .53 + .44 * pulse, .035 + .55 * pulse);
      }
      this.readyRing.scale.setScalar(0.92 + Math.sin(this.clock * 4) * 0.1);
    }
  }

  private afterMoveCheck(): void {
    this.setupTeeAtPlayer();
    this.phase = "ready";
    this.lastMetres = -1;
    this.showRemaining();
  }

  private showRemaining() {
    const player = this.player()!;
    const metres = Math.ceil(player.z-FINISH_Z);
    if (metres === this.lastMetres) return;
    this.lastMetres = metres;
    const place = 1 + this.racers.filter(r => r.z < player.z).length;
    const cue = player.z < FINISH_Z + 48 ? L("Spurta!", "Sprint!") : L("Slå för att öka farten", "Shoot to speed up");
    this.ctx.setHint(L("Plats ", "Place ") + place + "/4 · " + metres + " m · " + cue);
  }

  render(renderer: THREE.WebGLRenderer): void {
    const player = this.player();
    if (player && this.solBadge) this.solBadge.position.set(player.laneX, 2.45, player.z);
    this.alignStadium();
    cosyRender(renderer, this.scene);
    renderer.render(this.scene, this.camera);
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  dispose(): void {
    if (this.solBadge) {
      this.scene.remove(this.solBadge);
      this.solBadge.material.map?.dispose();
      this.solBadge.material.dispose();
    }
    this.fx.dispose();
    this.clearSparks();
    for (const r of this.racers) r.actor.dispose();
    this.racers = [];
    disposeObject3D(this.scene);
  }
}

/** Cosy wooden stand using the old spectator-stand call shape. */
function buildCosyStandFromOpts(opts: { length?: number; seed?: number; facing?: 1 | -1 } = {}): THREE.Group {
  return buildCosyStand(Math.min(opts.length ?? 9, 9), opts.facing ?? -1);
}
