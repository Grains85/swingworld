import type { HqFrame, HqMgProp } from "../fantasy/course/hq/hqHole";
import * as THREE from "three";
import { L, t } from "../../i18n/index";
import type { GameAudio } from "../../core/audio";
import type { BallReadyEvent, ShotEvent } from "../../core/events";
import { clamp } from "../../core/events";
import { isKidsMode } from "../../core/playerProfile";
import { launchFromShot } from "../../physics/launch";
import { RollToRest } from "../../physics/clickShot";
import { goalOrGroundUnderPointer, type ClickSpot } from "../shared/clickPoint";
import { arenaStrikeSpeed } from "./strikeSpeed";
import { createAtmosphere, type AtmosphereHandle } from "../../core/atmosphere";
import { buildNordicSpruce } from "../pony/ponyScenery";
import { AaaFxSystem, buildStadiumEnclosure, CameraShake, createAaaSceneHandle, GoalNetRig, type StadiumHandle } from "../shared/aaaVisuals";
import { getIceRinkTextures, getSnowflakeTexture } from "../shared/proceduralTextures";
import { createContactShadow, loadArenaTexture } from "./proArenaAssets";
import { createProGoalie, type ProGoalieHandle } from "./proGoalie";
import { buildFindBoard, type FindBoard } from "../shared/findBoard";
import { buildSwedishCrowd, type SwedishCrowdHandle } from "./swedishCrowd";
import { BallTrail, createGolfBall, createGolfTee, createReadyRing, createTeeMat, disposeObject3D } from "../shared/golfBallMesh";
import type { GameMode, ModeContext, ShotStatsView } from "../types";
import { FOLLOW_PRESETS, FollowTracker } from "../../core/followCamera";

type Phase = "ready" | "glide" | "resolve" | "results";

type IceGate = {
  x: number;
  z: number;
  halfWidth: number;
  passed: boolean;
  leftMat: THREE.MeshStandardMaterial;
  rightMat: THREE.MeshStandardMaterial;
};

const CHECKIN_EVERY = 10; // endless: only a soft optional check-in every 10 shots
const GOAL_Z = -16; // closer shot so the big bandy goal fills the screen
const GOAL_HALF_W = 3.7; // big, wide, inviting bandy cage
const GOAL_H = 2.3;

export class BandyMode implements GameMode {
  readonly id = "bandy" as const;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(30, 1, 0.1, 260);

  private readonly audio: GameAudio;
  private readonly ctx: ModeContext;
  private readonly golfBall = createGolfBall(0.13);
  private readonly goalieRig: ProGoalieHandle = createProGoalie("bandy");
  private readonly ballShadow = createContactShadow(0.22, 0.48);
  private clock = 0;
  private goalieX = 0;
  private goalieDir = 1;
  private goalieSide = 0;
  private reachX = 0;
  private reachY = 0;
  private readonly bandyBall = new THREE.Mesh(
    new THREE.SphereGeometry(0.19, 18, 14),
    new THREE.MeshStandardMaterial({ color: 0xff4e14, emissive: 0x701a00, roughness: 0.3 }),
  );
  private readonly tee = createGolfTee(0.11);
  private readonly teeMat = createTeeMat(0.46, 0x164a32);
  private readonly readyRing = createReadyRing(0xff7d3b, 0.36);
  private readonly trail = new BallTrail(0xff7d3b, 100);
  private readonly gatesGroup = new THREE.Group();
  private readonly aaa = createAaaSceneHandle(this.scene, "stadium-twilight");
  private atmosphere: AtmosphereHandle | null = null;
  private readonly fx = new AaaFxSystem(130);
  private readonly shake = new CameraShake();
  private readonly followTracker = new FollowTracker(FOLLOW_PRESETS.bandy);
  private readonly camLook = new THREE.Vector3(0, 0.76, GOAL_Z);
  private readonly netRig = new GoalNetRig(GOAL_HALF_W * 2, GOAL_H, 1.65, 0xf2f8ff);
  private stadium: StadiumHandle | null = null;
  private crowd: SwedishCrowdHandle | null = null;
  private trophies: FindBoard | null = null;
  private snowPoints: THREE.Points | null = null;
  private cheerTimer = 0;

  readonly iceGates: IceGate[] = [];
  phase: Phase = "ready";
  shots = 0;
  goals = 0;
  gatesPassedTotal = 0;
  score = 0;
  lastShotScored = false;
  lastShotGates = 0;

  private pos = new THREE.Vector3();
  private vel = new THREE.Vector3();
  private shotResolved = false;
  /** Deterministic 50% luck for non-ideal shots (alternates: first one goes in). */
  private luckFlip = false;
  private kidsLuckCount = 0;
  private lucky(): boolean {
    if (isKidsMode()) {
      this.kidsLuckCount += 1;
      return this.kidsLuckCount % 4 !== 0;
    }
    this.luckFlip = !this.luckFlip;
    return this.luckFlip;
  }
  private assist: "none" | "bounce" | "curve" = "none";
  private assistTargetX = 0;
  private assistHint: string | null = null;
  private sidespinAccel = 0;
  private roll: RollToRest | null = null;
  private timer = 0;
  private lastStats: ShotStatsView | null = null;

  constructor(audio: GameAudio, ctx: ModeContext) {
    this.audio = audio;
    this.ctx = ctx;
    this.buildOutdoorRink();
  }

  private buildOutdoorRink(): void {
    this.scene.background = new THREE.Color(0x1b365d);
    this.scene.fog = new THREE.Fog(0x3a5d8a, 90, 260);
    this.atmosphere = createAtmosphere(this.scene, "nordic-winter-stadium", { centerZ: -18 });

    // Crisp Nordic winter twilight stadium lighting
    this.scene.add(new THREE.HemisphereLight(0xdceeff, 0x456688, 1.05));
    const sun = new THREE.DirectionalLight(0xffe6bf, 1.85);
    sun.position.set(20, 28, 14);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -20;
    sun.shadow.camera.right = 20;
    sun.shadow.camera.top = 20;
    sun.shadow.camera.bottom = -20;
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 85;
    sun.shadow.bias = -0.0005;
    this.scene.add(sun);
    const rimLight = new THREE.DirectionalLight(0x8bc5ff, 0.7);
    rimLight.position.set(-18, 14, -26);
    this.scene.add(rimLight);

    // Snowbanks outside rink
    const snow = new THREE.Mesh(
      new THREE.PlaneGeometry(180, 180),
      new THREE.MeshStandardMaterial({ color: 0xdce8f4, roughness: 0.92 }),
    );
    snow.rotation.x = -Math.PI / 2;
    snow.position.set(0, -0.04, -24);
    this.scene.add(snow);

    // Photorealistic Nordic outdoor bandy ice sheet with crisp clearcoat sheen
    const proIce = loadArenaTexture("/assets/arenas/ice-bandy-pro.webp", { repeatX: 4, repeatY: 7 });
    const iceTex = getIceRinkTextures();
    if (iceTex?.bumpMap) iceTex.bumpMap.repeat.set(4, 7);
    if (iceTex?.roughnessMap) iceTex.roughnessMap.repeat.set(4, 7);
    const ice = new THREE.Mesh(
      new THREE.PlaneGeometry(34, 62),
      new THREE.MeshPhysicalMaterial({
        color: proIce ? 0xf4faff : 0xdff3ff,
        ...(proIce ? { map: proIce } : (iceTex ? { map: iceTex.map } : {})),
        ...(iceTex?.roughnessMap ? { roughnessMap: iceTex.roughnessMap } : {}),
        ...(iceTex?.bumpMap ? { bumpMap: iceTex.bumpMap, bumpScale: 0.01 } : {}),
        roughness: 0.16,
        metalness: 0.06,
        clearcoat: 0.88,
        clearcoatRoughness: 0.12,
        envMapIntensity: 1.25,
      }),
    );
    ice.rotation.x = -Math.PI / 2;
    ice.position.set(0, 0, -18);
    ice.receiveShadow = true;
    this.scene.add(ice);

    // Crisp painted under-ice red bandy rink markings
    const redLineMat = new THREE.MeshBasicMaterial({ color: 0xc8232c, transparent: true, opacity: 0.82 });
    const goalLine = new THREE.Mesh(new THREE.PlaneGeometry(34, 0.16), redLineMat);
    goalLine.rotation.x = -Math.PI / 2;
    goalLine.position.set(0, 0.014, GOAL_Z);
    this.scene.add(goalLine);

    const penaltyArc = new THREE.Mesh(
      new THREE.RingGeometry(8.5, 8.72, 44, 1, 0, Math.PI),
      redLineMat,
    );
    penaltyArc.rotation.x = -Math.PI / 2;
    penaltyArc.position.set(0, 0.014, GOAL_Z);
    this.scene.add(penaltyArc);

    // Low white wooden Swedish bandy rink sideboards
    const boardMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.48 });
    const capMat = new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.5 });
    for (const s of [-1, 1]) {
      const side = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.48, 33.5), boardMat);
      side.position.set(s * 17, 0.24, -4.75);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.06, 33.5), capMat);
      cap.position.set(s * 17, 0.50, -4.75);
      this.scene.add(side, cap);
    }

    // Wide red bandy goal with rear stanchions & base frame
    const frameMat = new THREE.MeshPhysicalMaterial({
      color: 0xd62828,
      roughness: 0.26,
      metalness: 0.3,
      clearcoat: 0.6,
    });
    for (const s of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.10, GOAL_H, 16), frameMat);
      post.position.set(s * GOAL_HALF_W, GOAL_H / 2, GOAL_Z);
      post.castShadow = true;
      const sideBase = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.4, 10), frameMat);
      sideBase.rotation.x = Math.PI / 2;
      sideBase.position.set(s * GOAL_HALF_W, 0.05, GOAL_Z - 0.7);
      this.scene.add(post, sideBase);
    }
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.10, GOAL_HALF_W * 2 + 0.2, 16), frameMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, GOAL_H, GOAL_Z);
    bar.castShadow = true;
    const backBase = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, GOAL_HALF_W * 2, 10), frameMat);
    backBase.rotation.z = Math.PI / 2;
    backBase.position.set(0, 0.05, GOAL_Z - 1.38);
    this.netRig.group.position.set(0, 0, GOAL_Z);
    this.scene.add(bar, backBase, this.netRig.group, this.fx.group);

    // Sculpted pro Nordic bandy goalkeeper (authentic catching gloves, no stick!)
    this.goalieRig.group.position.set(0, 0, GOAL_Z + 0.7);
    this.goalieRig.group.scale.setScalar(1.18);
    this.scene.add(this.goalieRig.group);

    // Photorealistic Nordic outdoor winter bandy stadium surround (zero Lego pegs, zero cone pines!)
    this.stadium = buildStadiumEnclosure({ variant: "bandy", halfWidth: 17.5, backZ: GOAL_Z - 6.5, frontZ: 8 });
    // Snow-dusted Nordic pines & Swedish corner flags framing the outdoor winter bandy rink
    const flagPoleMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.35, metalness: 0.5 });
    const flagBlueMat = new THREE.MeshStandardMaterial({ color: 0x005aa7, roughness: 0.65, side: THREE.DoubleSide });
    const flagGoldMat = new THREE.MeshStandardMaterial({ color: 0xffcd00, roughness: 0.55, side: THREE.DoubleSide });
    for (const side of [-1, 1]) {
      for (let i = 0; i < 6; i++) {
        const tree = buildNordicSpruce(i * 19 + (side > 0 ? 7 : 3));
        tree.scale.setScalar(0.85 + (i % 3) * 0.2);
        tree.position.set(side * (21.5 + (i % 2) * 3.8), -0.04, -22 + i * 6.8);
        this.scene.add(tree);
      }
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 1.55, 8), flagPoleMat);
      pole.position.set(side * 16.7, 0.78, GOAL_Z);
      const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.65, 0.42), side < 0 ? flagBlueMat : flagGoldMat);
      cloth.position.set(side * 16.7 - side * 0.34, 1.32, GOAL_Z);
      this.scene.add(pole, cloth);
    }
    this.scene.add(this.stadium.group);

    // Packed Swedish crowd: blue & yellow stands, waving flags and banners behind the goal
    this.crowd = buildSwedishCrowd({
      variant: "bandy",
      backFrontZ: GOAL_Z - 8.5,
      backHalfWidth: 30,
      sideInnerX: 19.5,
      sideFrontZ: 4,
      sideBackZ: GOAL_Z - 8.5,
    });
    this.scene.add(this.crowd.group);

    // The trophies the players have found, on a board beside the goal
    this.trophies = buildFindBoard("trophies", { width: 2.7 });
    if (this.trophies) {
      this.trophies.group.position.set(-6.6, 0, GOAL_Z - 0.3);
      this.trophies.group.rotation.y = 0.3;
      this.scene.add(this.trophies.group);
    }

    // Soft alpine snow flurries
    const snowCount = 150;
    const snowPos = new Float32Array(snowCount * 3);
    for (let i = 0; i < snowCount; i++) {
      snowPos[i * 3] = (Math.random() - 0.5) * 44;
      snowPos[i * 3 + 1] = Math.random() * 16;
      snowPos[i * 3 + 2] = -36 + Math.random() * 48;
    }
    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute("position", new THREE.BufferAttribute(snowPos, 3));
    const snowTex = getSnowflakeTexture();
    this.snowPoints = new THREE.Points(
      snowGeo,
      new THREE.PointsMaterial({
        color: 0xffffff,
        size: 0.2,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
        ...(snowTex ? { map: snowTex } : {}),
      }),
    );
    this.scene.add(this.snowPoints);

    // Show bright cerise-red bandy ball cleanly on the ice (no golf tee or green mat!)
    this.teeMat.visible = false;
    this.tee.visible = false;
    this.golfBall.visible = false;
    this.bandyBall.position.set(0, 0.14, 2.5);
    this.bandyBall.visible = true;
    this.ballShadow.position.set(0, 0.013, 2.5);
    (this.readyRing.material as THREE.MeshBasicMaterial).opacity = 0.32;
    this.readyRing.position.set(0, 0.016, 2.5);
    this.scene.add(this.gatesGroup, this.readyRing, this.ballShadow, this.bandyBall, this.trail.line);
  }

  private buildGatesForShot(shotIdx: number): void {
    while (this.gatesGroup.children.length > 0) {
      const ch = this.gatesGroup.children[0];
      this.gatesGroup.remove(ch);
      disposeObject3D(ch);
    }
    this.iceGates.length = 0;

    const layouts: [number, number, number][][] = [
      [[0, -14, 2.4], [0, -24, 2.4]],
      [[-2.2, -15, 2.3], [1.4, -25, 2.3]],
      [[2.2, -15, 2.3], [-1.4, -25, 2.3]],
      [[0, -13, 2.2], [-2.5, -24, 2.2], [2.5, -24, 2.2]],
      [[0, -16, 2.1], [0, -26, 2.1]],
    ];
    const specs = layouts[shotIdx % layouts.length];
    for (const [gx, gzRaw, hw] of specs) {
      const gz = gzRaw * 0.5; // gates scaled to the closer goal
      const leftMat = new THREE.MeshStandardMaterial({ color: 0x38d0ff, emissive: 0x0090ff, emissiveIntensity: 0.75, roughness: 0.22, metalness: 0.2 });
      const rightMat = new THREE.MeshStandardMaterial({ color: 0x38d0ff, emissive: 0x0090ff, emissiveIntensity: 0.75, roughness: 0.22, metalness: 0.2 });
      const leftPost = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.046, 1.05, 14), leftMat);
      leftPost.position.set(gx - hw, 0.525, gz);
      const rightPost = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.046, 1.05, 14), rightMat);
      rightPost.position.set(gx + hw, 0.525, gz);
      const strip = new THREE.Mesh(
        new THREE.PlaneGeometry(hw * 2, 0.14),
        new THREE.MeshBasicMaterial({ color: 0x56dcff, transparent: true, opacity: 0.36 }),
      );
      strip.rotation.x = -Math.PI / 2;
      strip.position.set(gx, 0.02, gz);
      this.gatesGroup.add(leftPost, rightPost, strip);
      this.iceGates.push({ x: gx, z: gz, halfWidth: hw, passed: false, leftMat, rightMat });
    }
  }

  start(): void {
    this.restart();
  }

  restart(): void {
    this.shots = 0;
    this.luckFlip = false;
    this.goals = 0;
    this.gatesPassedTotal = 0;
    this.score = 0;
    this.lastShotScored = false;
    this.lastShotGates = 0;
    this.resetShot();
    this.ctx.showResults(false);
    this.ctx.showStats(null);
    this.ctx.setChoice(null);
    this.ctx.setHint(L("Bandy! Sikta genom portarna på isen och sätt bollen i mål!", "Bandy! Aim through the ice gates and put the ball in the net!"));
  }

  private resetShot(): void {
    this.goalieSide = 0;
    this.shotResolved = false;
    this.lastShotScored = false;
    this.assist = "none";
    this.assistTargetX = 0;
    this.assistHint = null;
    this.sidespinAccel = 0;
    this.lastShotGates = 0;
    this.buildGatesForShot(this.shots);
    this.pos.set(0, 0.16, 2.5);
    this.vel.set(0, 0, 0);
    this.tee.position.set(0, 0, 2.5);
    this.tee.visible = false;
    this.golfBall.visible = false;
    this.bandyBall.position.set(0, 0.14, 2.5);
    this.bandyBall.visible = true;
    this.ballShadow.position.set(0, 0.013, 2.5);
    this.readyRing.visible = true;
    this.bandyBall.visible = true;
    this.trail.clear();
    this.camera.position.set(0, 2.12, 10.1);
    this.camLook.set(0, 0.76, GOAL_Z);
    this.camera.lookAt(this.camLook);
    this.phase = "ready";
  }

  gates(): { ready: boolean; shot: boolean } {
    const open = this.phase === "ready" || this.phase === "results";
    return { ready: open, shot: open };
  }

  onBallReady(_event: BallReadyEvent): void {
    if (this.phase === "ready") this.ctx.setHint(L("Skott ", "Shot ") + (this.shots + 1) + L(" · Sikta genom isportarna!", " · Aim through the ice gates!"));
  }

  onImpact(): void {
    if (this.phase === "ready") this.audio.hit();
  }

  /** Shift + click: the ball is played to the spot under the mouse. */
  clickTarget(event: PointerEvent): ClickSpot | null {
    if (this.phase !== "ready") return null;
    return goalOrGroundUnderPointer(event, this.camera, GOAL_Z, { halfW: 12, maxY: 5, restY: 0.16 });
  }

  onShot(event: ShotEvent): void {
    if (this.phase !== "ready") return;
    this.followTracker.reset();
    this.shots += 1;
    this.shotResolved = false;
    this.lastShotScored = false;
    this.lastShotGates = 0;
    this.tee.visible = false;
    this.golfBall.visible = false;
    this.readyRing.visible = false;
    this.bandyBall.visible = true;
    this.trail.clear();

    const launch = launchFromShot(event);
    // Real struck shot: preserve soft/short speeds, loft, direction, and sidespin
    const speed = arenaStrikeSpeed(launch.ballSpeedMs, 0.72, 0.95, 14, 26, 4.8, 48);
    const dir = clamp(launch.direction * 0.36, -0.48, 0.48);
    const vy = clamp(Math.sin(launch.launchAngle) * speed * 0.42, 0, 5.2);
    this.pos.set(0, 0.16, 2.5);
    this.vel.set(Math.sin(dir) * speed, vy, -Math.cos(dir) * speed);
    // played with the mouse: to rest on the ice, or to the point of the goal that was clicked
    const at = event.landAt ?? null;
    this.roll = null;
    if (at) {
      const dx = at.x - this.pos.x;
      const dz = at.z - this.pos.z;
      const away = Math.max(0.1, Math.hypot(dx, dz));
      const toGoal = at.z <= GOAL_Z + 0.01;
      const pace = toGoal ? 26 : Math.max(5, away * 1.3);
      const t = -Math.log(1 - (away * 0.22) / pace) / 0.22;
      const rise = at.y - this.pos.y;
      this.vel.set((dx / away) * pace, toGoal && rise > 0.2 ? rise / t + 4.905 * t : 0, (dz / away) * pace);
      if (!toGoal) this.roll = new RollToRest(at);
    }
    this.sidespinAccel = clamp(launch.sidespinRpm * 0.0008, -3.5, 3.5);

    const dist = 2.5 - GOAL_Z; // 36.5 m
    const predictedX = at ? at.x : Math.tan(dir) * dist;
    const isShort = speed < 9.4;
    const isWide = Math.abs(predictedX) > GOAL_HALF_W - 0.25;

    this.assist = "none";
    this.assistHint = null;
    if (at) {
      // it goes where the mouse was, with no help and no luck
    } else if (isShort) {
      if (this.lucky()) {
        this.assist = "bounce";
        this.assistTargetX = clamp(predictedX, -GOAL_HALF_W * 0.6, GOAL_HALF_W * 0.6);
        this.assistHint = L("MÅÅÅL! Den studsade hela vägen in!", "GOAAAL! It bounced all the way in!");
      }
    } else if (isWide && Math.abs(predictedX) <= GOAL_HALF_W + 12) {
      if (this.lucky()) {
        this.assist = "curve";
        this.assistTargetX = Math.sign(dir || 1) * (GOAL_HALF_W * 0.5);
        this.assistHint = L("MÅÅÅL! Vilken skruv in i mål!", "GOAAAL! What a curler into the net!");
      }
    }
    this.bandyBall.position.copy(this.pos);
    this.phase = "glide";
    this.audio.whoosh();
    this.lastStats = {
      shotLabel: "Bandy " + this.shots,
      measured: event.totalDistance !== undefined,
      distanceM: event.totalDistance ?? Math.round(launch.ballSpeedMs * 2.4),
      ballSpeedMs: launch.ballSpeedMs,
      launchAngleDeg: (launch.launchAngle * 180) / Math.PI,
      scoreLabel: L("Poäng", "Score"),
      scoreValue: String(this.score),
    };
    this.ctx.showStats(this.lastStats);
  }

  private finishShot(scored: boolean, luckyHint?: string): void {
    if (this.shotResolved) return; // Guarantee goal counted EXACTLY ONCE
    this.shotResolved = true;

    this.lastShotScored = scored;
    if (scored) {
      this.goals += 1;
      this.cheerTimer = 1.6;
      this.crowd?.triggerCheer();
      this.netRig.triggerImpact(this.pos.x, this.pos.y - GOAL_H * 0.5, 1.35);
      this.fx.burstIceSpray(new THREE.Vector3(this.pos.x, 0.2, GOAL_Z), 0, -1, 24);
      this.fx.burstConfetti(new THREE.Vector3(this.pos.x, GOAL_H * 0.75, GOAL_Z), 38);
      this.fx.spawnShockwave(new THREE.Vector3(this.pos.x, 0.08, GOAL_Z), 0x38bdf8, 3.0);
      this.shake.kick(0.45);
      const bonus = this.lastShotGates > 0 ? 100 : 50;
      this.score += bonus;
      this.audio.hockeyGoalHorn();
      this.audio.goal();
      this.ctx.setHint(this.lastShotGates > 0 ? L("PORT-MÅÅÅL! +", "GATE GOAL! +") + bonus + L(" poäng!", " points!") : (luckyHint ?? L("MÅÅÅL! Snyggt bandyskott!", "GOAAAL! Great bandy shot!")));
    } else {
      this.audio.retry();
      this.ctx.setHint(this.lastShotGates > 0 ? L("Snyggt genom porten! Lite närmare mål nästa gång!", "Nice through the gate! Aim closer to goal next time!") : L("Utanför mål! Sikta genom portarna!", "Wide of goal! Aim through the gates!"));
    }
    if (this.lastStats) {
      this.lastStats = { ...this.lastStats, scoreValue: String(this.score) };
      this.ctx.showStats(this.lastStats);
    }
    this.phase = "resolve";
    this.timer = 0;
  }

  update(dt: number): void {
    this.netRig.update(dt);
    this.fx.update(dt);
    this.cheerTimer = Math.max(0, this.cheerTimer - dt);
    this.stadium?.update(dt, this.cheerTimer > 0 ? 1 : 0);
    this.crowd?.update(dt);
    this.atmosphere?.update(dt);
    this.clock += dt;
    const prevGX = this.goalieX;
    if (this.phase === "glide") {
      // he goes for every ball and comes up a glove short (every ball on target is a goal here)
      if (this.goalieSide === 0) this.goalieSide = this.pos.x >= this.goalieX ? 1 : -1;
      const short = clamp(this.pos.x - this.goalieSide * 1.4, -2.2, 2.2);
      this.goalieX += (short - this.goalieX) * Math.min(1, dt * 3.8);
    } else if (this.phase === "resolve" && this.timer < 0.5) {
      // stretched out where the ball went past
    } else {
      this.goalieX += this.goalieDir * dt * 1.45;
      if (this.goalieX > 1.8) { this.goalieX = 1.8; this.goalieDir = -1; }
      if (this.goalieX < -1.8) { this.goalieX = -1.8; this.goalieDir = 1; }
    }
    this.goalieRig.group.position.x = this.goalieX;
    const coming = this.phase === "glide" && this.vel.z < 0 && this.pos.z < GOAL_Z + 8;
    if (coming) {
      this.reachX = this.pos.x - this.goalieX;
      this.reachY = this.pos.y;
    }
    const held = this.phase === "resolve" && this.timer < 0.5;
    this.goalieRig.update(dt, {
      clock: this.clock,
      moveVelX: (this.goalieX - prevGX) / Math.max(dt, 0.001),
      ...(coming || held ? { reach: { x: this.reachX, y: this.reachY, amount: 1 } } : {}),
    });
    this.shake.update(dt);
    if (this.snowPoints) {
      const pos = this.snowPoints.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        let y = pos.getY(i) - dt * (1.1 + (i % 4) * 0.25);
        let x = pos.getX(i) + Math.sin(y * 0.8 + i) * dt * 0.35;
        if (y < 0.05) y = 15.5;
        if (x > 22) x = -22;
        if (x < -22) x = 22;
        pos.setXY(i, x, y);
      }
      pos.needsUpdate = true;
    }
    if (this.phase === "glide") {
      const prevZ = this.pos.z;
      const prevX = this.pos.x;
      const progress = clamp((2.5 - prevZ) / (2.5 - GOAL_Z), 0, 1);

      // Natural player sidespin + smooth forgiving curve after initial struck flight
      this.vel.x += this.sidespinAccel * dt;
      if (this.assist === "curve" && progress > 0.2) {
        const vz = Math.max(-this.vel.z, 5.0);
        const tRem = Math.max(0.1, (prevZ - GOAL_Z) / vz);
        const projX = prevX + this.vel.x * tRem;
        const ax = clamp((2 * (this.assistTargetX - projX)) / (tRem * tRem), -150, 150);
        this.vel.x += ax * dt;
      }

      // Long low-friction ice glide
      this.roll?.follow({ pos: this.pos, vel: this.vel }, { bounced: false, stopped: false }, dt);
      const drag = this.roll ? 1 : Math.exp(-0.22 * dt);
      this.vel.x *= drag;
      this.vel.z *= drag;
      if (this.pos.y > 0.16 || this.vel.y > 0) {
        this.vel.y -= 9.81 * dt;
      }
      this.pos.addScaledVector(this.vel, dt);
      if (this.pos.y <= 0.16) {
        this.pos.y = 0.16;
        if (this.assist === "bounce" && this.pos.z > GOAL_Z && -this.vel.z < 9.5) {
          // Lively physical forward hop along the ice
          this.vel.y = 2.9;
          this.vel.z = -Math.max(-this.vel.z + 2.5, 10.5);
          const tRem = Math.max(0.3, (this.pos.z - GOAL_Z) / (-this.vel.z));
          this.vel.x = clamp((this.assistTargetX - this.pos.x) / tRem, -3.5, 3.5);
        } else {
          this.vel.y = Math.abs(this.vel.y) > 0.6 ? -this.vel.y * 0.38 : 0;
        }
      }
      // Side boards soft bounce
      if (Math.abs(this.pos.x) > 16.5) {
        this.pos.x = Math.sign(this.pos.x) * 16.5;
        this.vel.x *= -0.7;
        this.audio.boardBounce();
      }

      this.bandyBall.position.copy(this.pos);
      this.trail.push(this.pos.x, this.pos.y, this.pos.z);

      // Check ice gates
      for (const gate of this.iceGates) {
        if (gate.passed) continue;
        if (prevZ > gate.z && this.pos.z <= gate.z && Math.abs(this.pos.x - gate.x) <= gate.halfWidth) {
          gate.passed = true;
          this.lastShotGates += 1;
          this.gatesPassedTotal += 1;
          this.score += 25;
          gate.leftMat.color.setHex(0xffd23f);
          gate.leftMat.emissive.setHex(0xff9a00);
          gate.rightMat.color.setHex(0xffd23f);
          gate.rightMat.emissive.setHex(0xff9a00);
          this.audio.gate();
          this.fx.burstSparks(new THREE.Vector3(this.pos.x, 0.5, gate.z), 0xffd23f, 16);
          this.fx.spawnShockwave(new THREE.Vector3(this.pos.x, 0.06, gate.z), 0xffd23f, 2.2);
        }
      }

      const distFromTee = Math.hypot(this.pos.x, 2.5 - this.pos.z);
      const followBlend = this.followTracker.step(dt, distFromTee);
      const targetCam = new THREE.Vector3(0, 2.12, 10.1).lerp(
        new THREE.Vector3(this.pos.x * 0.4, 3.0, Math.max(GOAL_Z + 8, this.pos.z + 7.5)),
        followBlend,
      );
      this.camera.position.lerp(targetCam, 1 - Math.exp(-5 * dt));
      this.camLook.lerp(
        new THREE.Vector3(this.pos.x * 0.55, Math.max(0.76, this.pos.y * 0.65), GOAL_Z),
        1 - Math.exp(-7 * dt),
      );
      this.camera.lookAt(this.camLook);

      if (!this.shotResolved && prevZ > GOAL_Z && this.pos.z <= GOAL_Z) {
        const ax = Math.abs(this.pos.x);
        const inGoal = ax <= GOAL_HALF_W + 0.25 && this.pos.y <= GOAL_H + 0.25;
        if (inGoal) this.finishShot(true, this.assistHint ?? undefined);
        else this.finishShot(false);
      } else if (!this.shotResolved && (this.roll ? this.roll.done : Math.hypot(this.vel.x, this.vel.z) < 0.7)) {
        this.finishShot(false);
      }
    } else if (this.phase === "resolve") {
      this.timer += dt;
      if (this.timer >= 0.95) {
        this.resetShot();
        if (this.shots % CHECKIN_EVERY === 0) {
          // Soft optional check-in: primary choice keeps shooting
          this.phase = "results";
          this.audio.cheer();
          this.ctx.setChoice({
            left: L("Fortsätt skjuta", "Keep shooting"),
            right: t("common.menu"),
            prompt: this.goals + L(" mål på ", " goals in ") + this.shots + L(" skott! Vänster = fortsätt · Höger = meny", " shots! Left = continue · Right = menu"),
            onLeft: () => {
              this.ctx.setChoice(null);
              this.resetShot();
              this.ctx.setHint(L("Kör på! Mål: ", "Keep going! Goals: ") + this.goals);
            },
            onRight: () => this.ctx.enterWorld(),
            onStraightDouble: () => this.ctx.enterWorld(),
          });
        } else {
          this.ctx.setHint(L("Skott ", "Shot ") + (this.shots + 1) + L(" · Mål: ", " · Goals: ") + this.goals + L(" · Portar: ", " · Gates: ") + this.gatesPassedTotal);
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

  getHqFrame(): HqFrame {
    const bp = this.bandyBall.position;
    const cp = this.camera.position;
    const lp = this.camLook;
    const kp = this.goalieRig.group.position;
    const kr = this.goalieRig.group.rotation;
    const mgProps: HqMgProp[] = [
      { id: "keeper", x: kp.x, y: kp.y, z: kp.z, rx: kr.x, ry: kr.y, rz: kr.z, visible: true, state: this.phase },
    ];
    return {
      t: performance.now() * 0.001,
      ball: [bp.x, bp.y, bp.z],
      ballR: 0.075,
      flying: this.phase === "glide",
      cam: [cp.x, cp.y, cp.z],
      look: [lp.x, lp.y, lp.z],
      fov: this.camera.fov,
      wind: [0, 0],
      title: "Bandy",
      info: "",
      toPin: Math.abs(GOAL_Z),
      shot: "",
      callout: "",
      over: false,
      course: "goal-shots",
      mgProps,
    };
  }

  dispose(): void {
    this.atmosphere?.dispose();
    this.atmosphere = null;
    this.crowd?.dispose();
    this.crowd = null;
    this.aaa.dispose();
    this.fx.dispose();
    this.trail.dispose();
    this.trophies?.dispose();
    disposeObject3D(this.scene);
  }
}