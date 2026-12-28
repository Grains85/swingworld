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
import { AaaFxSystem, buildStadiumEnclosure, CameraShake, createAaaSceneHandle, GoalNetRig, type StadiumHandle } from "../shared/aaaVisuals";
import { createAtmosphere, type AtmosphereHandle } from "../../core/atmosphere";
import { getIceRinkTextures, getSoftGlowTexture } from "../shared/proceduralTextures";
import { createContactShadow, loadArenaTexture } from "./proArenaAssets";
import { createProGoalie, type ProGoalieHandle } from "./proGoalie";
import { buildFindBoard, type FindBoard } from "../shared/findBoard";
import { buildSwedishCrowd, type SwedishCrowdHandle } from "./swedishCrowd";
import { BallTrail, createGolfBall, createGolfTee, createReadyRing, createTeeMat, disposeObject3D } from "../shared/golfBallMesh";
import type { GameMode, ModeContext, ShotStatsView } from "../types";
import { FOLLOW_PRESETS, FollowTracker } from "../../core/followCamera";

type Phase = "ready" | "glide" | "resolve" | "results";
export type HockeyOutcome = "direct-goal" | "bank-goal" | "save" | "miss";

const CHECKIN_EVERY = 10; // endless: only a soft optional check-in every 10 shots
const RINK_HALF_W = 6.8;
const GOAL_Z = -10; // shooting from the high slot
const GOAL_HALF_W = 2.6; // bold, kid-sized cage that fills the frame
const GOAL_H = 1.75;

export class HockeyMode implements GameMode {
  readonly id = "hockey" as const;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(32, 1, 0.1, 200);

  private readonly audio: GameAudio;
  private readonly ctx: ModeContext;
  private readonly golfBall = createGolfBall(0.13);
  private readonly tee = createGolfTee(0.11);
  private readonly teeMat = createTeeMat(0.46, 0x16385c);
  private readonly readyRing = createReadyRing(0x38e8ff, 0.36);
  private readonly puckGroup = new THREE.Group();
  private readonly trail = new BallTrail(0x18e0ff, 90);
  private readonly goalieRig: ProGoalieHandle = createProGoalie("hockey");
  private readonly goalie = this.goalieRig.group;
  private readonly puckShadow = createContactShadow(0.26, 0.45);
  private clock = 0;
  private readonly goalLightMat = new THREE.MeshStandardMaterial({ color: 0x440808, emissive: 0x220000, emissiveIntensity: 0.4, roughness: 0.18, metalness: 0.1 });
  private readonly aaa = createAaaSceneHandle(this.scene, "indoor-arena");
  private atmosphere: AtmosphereHandle | null = null;
  private readonly fx = new AaaFxSystem(130);
  private readonly shake = new CameraShake();
  private readonly followTracker = new FollowTracker(FOLLOW_PRESETS.hockey);
  private readonly camLook = new THREE.Vector3(0, 0.64, GOAL_Z);
  private readonly netRig = new GoalNetRig(GOAL_HALF_W * 2, GOAL_H, 1.15, 0xf2f8ff);
  private stadium: StadiumHandle | null = null;
  private crowd: SwedishCrowdHandle | null = null;
  private trophies: FindBoard | null = null;
  private lampHalo: THREE.Sprite | null = null;
  private cheerTimer = 0;

  phase: Phase = "ready";
  shots = 0;
  goals = 0;
  bankGoals = 0;
  boardBounces = 0;
  score = 0;
  lastOutcome: HockeyOutcome | null = null;

  private pos = new THREE.Vector3();
  private vel = new THREE.Vector3();
  private bouncedThisShot = false;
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
  private assist: "none" | "bounce" | "curve" | "keeper-miss" = "none";
  private assistTargetX = 0;
  private sidespinAccel = 0;
  private roll: RollToRest | null = null;
  private goalieX = 0;
  private goalieDir = 1;
  private goalieSide = 0;
  private reachX = 0;
  private reachY = 0;
  private timer = 0;
  private lastStats: ShotStatsView | null = null;

  constructor(audio: GameAudio, ctx: ModeContext) {
    this.audio = audio;
    this.ctx = ctx;
    this.buildIndoorRink();
  }

  private buildIndoorRink(): void {
    this.scene.background = new THREE.Color(0x09111f);
    this.scene.fog = new THREE.Fog(0x0c1626, 56, 155);
    this.atmosphere = createAtmosphere(this.scene, "indoor-hockey-arena");

    // Crisp SHL/NHL overhead arena broadcast lighting
    this.scene.add(new THREE.HemisphereLight(0xf2f8ff, 0x263c5c, 1.15));
    const arenaLight = new THREE.DirectionalLight(0xf8fcff, 1.9);
    arenaLight.position.set(4, 24, 8);
    arenaLight.castShadow = true;
    arenaLight.shadow.mapSize.set(2048, 2048);
    arenaLight.shadow.camera.left = -12;
    arenaLight.shadow.camera.right = 12;
    arenaLight.shadow.camera.top = 14;
    arenaLight.shadow.camera.bottom = -14;
    arenaLight.shadow.bias = -0.0005;
    this.scene.add(arenaLight);
    const rimLight = new THREE.DirectionalLight(0x88ccff, 0.65);
    rimLight.position.set(-10, 12, -20);
    this.scene.add(rimLight);

    // Photorealistic pro NHL ice surface with skate scratches & glossy clearcoat sheen
    const proIce = loadArenaTexture("/assets/arenas/ice-hockey-pro.webp", { repeatX: 2.5, repeatY: 4.5 });
    const iceTex = getIceRinkTextures();
    if (iceTex?.bumpMap) iceTex.bumpMap.repeat.set(3, 6);
    if (iceTex?.roughnessMap) iceTex.roughnessMap.repeat.set(3, 6);
    const ice = new THREE.Mesh(
      new THREE.PlaneGeometry(RINK_HALF_W * 2 + 0.6, 34),
      new THREE.MeshPhysicalMaterial({
        color: proIce ? 0xf6fbff : 0xe6f4ff,
        ...(proIce ? { map: proIce } : (iceTex ? { map: iceTex.map } : {})),
        ...(iceTex?.roughnessMap ? { roughnessMap: iceTex.roughnessMap } : {}),
        ...(iceTex?.bumpMap ? { bumpMap: iceTex.bumpMap, bumpScale: 0.012 } : {}),
        roughness: 0.14,
        metalness: 0.05,
        clearcoat: 0.92,
        clearcoatRoughness: 0.10,
        envMapIntensity: 1.35,
      }),
    );
    ice.rotation.x = -Math.PI / 2;
    ice.position.set(0, 0, -9);
    ice.receiveShadow = true;
    this.scene.add(ice);

    // Under-ice painted blue goalie crease with crisp red outline & red goal line
    const crease = new THREE.Mesh(
      new THREE.CircleGeometry(3.05, 36, 0, Math.PI),
      new THREE.MeshBasicMaterial({ color: 0x3b9be8, transparent: true, opacity: 0.44, depthWrite: false }),
    );
    crease.rotation.x = -Math.PI / 2;
    crease.position.set(0, 0.012, GOAL_Z);
    const creaseOutline = new THREE.Mesh(
      new THREE.RingGeometry(2.98, 3.09, 36, 1, 0, Math.PI),
      new THREE.MeshBasicMaterial({ color: 0xc81e1e, transparent: true, opacity: 0.85, depthWrite: false }),
    );
    creaseOutline.rotation.x = -Math.PI / 2;
    creaseOutline.position.set(0, 0.014, GOAL_Z);
    const goalLine = new THREE.Mesh(
      new THREE.PlaneGeometry(RINK_HALF_W * 2, 0.12),
      new THREE.MeshBasicMaterial({ color: 0xc81e1e, transparent: true, opacity: 0.85 }),
    );
    goalLine.rotation.x = -Math.PI / 2;
    goalLine.position.set(0, 0.015, GOAL_Z);
    const blueLine = new THREE.Mesh(
      new THREE.PlaneGeometry(RINK_HALF_W * 2, 0.28),
      new THREE.MeshBasicMaterial({ color: 0x1d4ed8, transparent: true, opacity: 0.62, depthWrite: false }),
    );
    blueLine.rotation.x = -Math.PI / 2;
    blueLine.position.set(0, 0.013, -1.8);
    const shotDot = new THREE.Mesh(
      new THREE.CircleGeometry(0.24, 24),
      new THREE.MeshBasicMaterial({ color: 0xc81e1e, transparent: true, opacity: 0.72, depthWrite: false }),
    );
    shotDot.rotation.x = -Math.PI / 2;
    shotDot.position.set(0, 0.014, 1.5);
    this.scene.add(crease, creaseOutline, goalLine, blueLine, shotDot);

    // Crisp side dasher boards + yellow kickplate + red top rail + reflective plexiglass + stanchions
    const boardMat = new THREE.MeshStandardMaterial({ color: 0xf4f7fb, roughness: 0.38, metalness: 0.06 });
    const kickMat = new THREE.MeshStandardMaterial({ color: 0xf5c82e, roughness: 0.45 });
    const railMat = new THREE.MeshStandardMaterial({ color: 0xd62b2b, roughness: 0.36 });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xd6f0ff,
      roughness: 0.06,
      metalness: 0.1,
      transparent: true,
      opacity: 0.18,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
    });
    const stanchionMat = new THREE.MeshStandardMaterial({ color: 0x263244, roughness: 0.35, metalness: 0.7 });
    for (const s of [-1, 1]) {
      const bx = s * (RINK_HALF_W + 0.18);
      const wall = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.15, 22.4), boardMat);
      wall.position.set(bx, 0.575, -3.0);
      wall.receiveShadow = true;
      const kick = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.22, 22.4), kickMat);
      kick.position.set(bx, 0.11, -3.0);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.08, 22.4), railMat);
      rail.position.set(bx, 1.18, -3.0);
      const glass = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.85, 22.4), glassMat);
      glass.position.set(bx, 2.14, -3.0);
      this.scene.add(wall, kick, rail, glass);
      for (const pz of [-12, -8, -4, 0, 4]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.075, 1.88, 0.055), stanchionMat);
        post.position.set(bx, 2.14, pz);
        this.scene.add(post);
      }
    }

    // Authentic NHL red steel goal frame + base skirt + mounted red goal lamp
    const frameMat = new THREE.MeshPhysicalMaterial({
      color: 0xd92626,
      roughness: 0.24,
      metalness: 0.35,
      clearcoat: 0.65,
      clearcoatRoughness: 0.18,
    });
    for (const s of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, GOAL_H, 16), frameMat);
      post.position.set(s * GOAL_HALF_W, GOAL_H / 2, GOAL_Z);
      post.castShadow = true;
      const sideBase = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.25, 10), frameMat);
      sideBase.rotation.x = Math.PI / 2;
      sideBase.position.set(s * GOAL_HALF_W, 0.05, GOAL_Z - 0.62);
      this.scene.add(post, sideBase);
    }
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, GOAL_HALF_W * 2 + 0.18, 16), frameMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, GOAL_H, GOAL_Z);
    bar.castShadow = true;
    const backBase = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, GOAL_HALF_W * 2, 10), frameMat);
    backBase.rotation.z = Math.PI / 2;
    backBase.position.set(0, 0.05, GOAL_Z - 1.22);
    this.netRig.group.position.set(0, 0, GOAL_Z);

    // Mounted red goal lamp on steel bracket behind top crossbar
    const bracketMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.7, roughness: 0.3 });
    const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, 0.12, 14), bracketMat);
    lampBase.position.set(0, GOAL_H + 0.11, GOAL_Z - 0.18);
    const lampStem = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.12, 0.22), bracketMat);
    lampStem.position.set(0, GOAL_H + 0.04, GOAL_Z - 0.1);
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.13, 0.22, 16), this.goalLightMat);
    lamp.position.set(0, GOAL_H + 0.27, GOAL_Z - 0.18);
    const lampCap = new THREE.Mesh(new THREE.SphereGeometry(0.12, 14, 10), this.goalLightMat);
    lampCap.position.set(0, GOAL_H + 0.38, GOAL_Z - 0.18);
    const glowTex = getSoftGlowTexture();
    if (glowTex) {
      this.lampHalo = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: glowTex,
          color: 0xff2233,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      this.lampHalo.position.set(0, GOAL_H + 0.33, GOAL_Z - 0.18);
      this.lampHalo.scale.set(2.4, 2.4, 1);
      this.scene.add(this.lampHalo);
    }
    this.scene.add(bar, backBase, this.netRig.group, lampBase, lampStem, lamp, lampCap, this.fx.group);

    // Photorealistic packed SHL/NHL indoor arena bowl + back dasher boards & plexiglass
    this.stadium = buildStadiumEnclosure({
      variant: "hockey",
      halfWidth: RINK_HALF_W + 0.18,
      backZ: GOAL_Z - 5.2,
      frontZ: 8,
      indoor: true,
    });
    this.scene.add(this.stadium.group);

    // Packed Swedish crowd behind the plexiglass: blue & yellow tiers, waving flags and Tre Kronor banners
    this.crowd = buildSwedishCrowd({
      variant: "hockey",
      backFrontZ: GOAL_Z - 6.2,
      backHalfWidth: 22,
      sideInnerX: RINK_HALF_W + 1.6,
      sideFrontZ: 3,
      sideBackZ: GOAL_Z - 6.2,
    });
    this.scene.add(this.crowd.group);

    // The trophies the players have found, on a board in the corner beside the goal
    this.trophies = buildFindBoard("trophies", { width: 2.1 });
    if (this.trophies) {
      this.trophies.group.position.set(-4.9, 0, GOAL_Z - 0.9);
      this.trophies.group.rotation.y = 0.32;
      this.scene.add(this.trophies.group);
    }

    // Sculpted pro NHL hockey goalie in crouching butterfly ready stance
    this.goalie.position.set(0, 0, GOAL_Z + 0.85);
    this.goalie.scale.setScalar(1.16);
    this.scene.add(this.goalie);

    // Authentic vulcanized black hockey puck with subtle milled edge & ice contact shadow
    const puckBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.20, 0.20, 0.085, 28),
      new THREE.MeshPhysicalMaterial({ color: 0x0b0e14, roughness: 0.38, metalness: 0.12, clearcoat: 0.25 }),
    );
    puckBody.castShadow = true;
    const puckRim = new THREE.Mesh(
      new THREE.TorusGeometry(0.205, 0.012, 8, 28),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.55 }),
    );
    puckRim.rotation.x = Math.PI / 2;
    puckRim.position.y = 0.042;
    this.puckGroup.add(puckBody, puckRim);
    this.puckGroup.position.set(0, 0.045, 1.5);
    this.puckShadow.position.set(0, 0.012, 1.5);

    // Hide clunky golf tee/mat on the ice — show authentic puck ready on ice with subtle ring
    this.teeMat.visible = false;
    this.tee.visible = false;
    this.golfBall.visible = false;
    (this.readyRing.material as THREE.MeshBasicMaterial).opacity = 0.32;
    this.readyRing.position.set(0, 0.016, 1.5);
    this.scene.add(this.readyRing, this.puckShadow, this.puckGroup, this.trail.line);
  }

  start(): void {
    this.restart();
  }

  restart(): void {
    this.shots = 0;
    this.luckFlip = false;
    this.goals = 0;
    this.bankGoals = 0;
    this.boardBounces = 0;
    this.score = 0;
    this.lastOutcome = null;
    this.resetShot();
    this.ctx.showResults(false);
    this.ctx.showStats(null);
    this.ctx.setChoice(null);
    this.ctx.setHint(L("Hockey! Skjut direkt eller använd sargstuds för bonus!", "Ice Hockey! Shoot direct or bank off the boards for a bonus!"));
  }

  private resetShot(): void {
    this.goalieSide = 0;
    this.shotResolved = false;
    this.bouncedThisShot = false;
    this.assist = "none";
    this.assistTargetX = 0;
    this.sidespinAccel = 0;
    this.pendingLuckyHint = null;
    this.lastOutcome = null;
    this.goalLightMat.color.setHex(0x440808);
    this.goalLightMat.emissive.setHex(0x220000);
    this.goalLightMat.emissiveIntensity = 0.4;
    if (this.lampHalo) (this.lampHalo.material as THREE.SpriteMaterial).opacity = 0;
    this.pos.set(0, 0.05, 1.5);
    this.vel.set(0, 0, 0);
    this.tee.position.set(0, 0, 1.5);
    this.tee.visible = false;
    this.golfBall.visible = false;
    this.readyRing.visible = true;
    this.puckGroup.position.set(0, 0.045, 1.5);
    this.puckGroup.visible = true;
    this.puckShadow.position.set(0, 0.012, 1.5);
    this.puckShadow.visible = true;
    this.trail.clear();
    this.camera.position.set(0, 2.05, 7.65);
    this.camLook.set(0, 0.64, GOAL_Z);
    this.camera.lookAt(this.camLook);
    this.phase = "ready";
  }

  gates(): { ready: boolean; shot: boolean } {
    const open = this.phase === "ready" || this.phase === "results";
    return { ready: open, shot: open };
  }

  onBallReady(_event: BallReadyEvent): void {
    if (this.phase === "ready") this.ctx.setHint("Puck " + (this.shots + 1) + L(" · Direkt eller via sargen!", " · Direct or off the boards!"));
  }

  onImpact(): void {
    if (this.phase === "ready") this.audio.hit();
  }

  /** Shift + click: the ball is played to the spot under the mouse. */
  clickTarget(event: PointerEvent): ClickSpot | null {
    if (this.phase !== "ready") return null;
    return goalOrGroundUnderPointer(event, this.camera, GOAL_Z, { halfW: RINK_HALF_W - 0.4, maxY: 5, restY: 0.05 });
  }

  onShot(event: ShotEvent): void {
    if (this.phase !== "ready") return;
    this.followTracker.reset();
    this.shots += 1;
    this.shotResolved = false;
    this.bouncedThisShot = false;
    this.lastOutcome = null;
    this.tee.visible = false;
    this.golfBall.visible = false;
    this.readyRing.visible = false;
    this.puckGroup.visible = true;
    this.trail.clear();

    const launch = launchFromShot(event);
    // Real struck shot: preserve soft/short speeds, loft pop, direction, and spin; angled shots hit boards!
    const speed = arenaStrikeSpeed(launch.ballSpeedMs, 0.78, 0.98, 10, 24, 4.2, 50);
    const dir = clamp(launch.direction * 0.85, -0.78, 0.78);
    const vy = launch.launchAngle > 0.08 ? clamp(Math.sin(launch.launchAngle) * speed * 0.32, 0, 4.2) : 0;
    this.pos.set(0, 0.05, 1.5);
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
      const t = -Math.log(1 - (away * 0.24) / pace) / 0.24;
      const rise = at.y - this.pos.y;
      this.vel.set((dx / away) * pace, toGoal && rise > 0.2 ? rise / t + 4.905 * t : 0, (dz / away) * pace);
      if (!toGoal) this.roll = new RollToRest(at);
    }
    this.sidespinAccel = clamp(launch.sidespinRpm * 0.0006, -3.0, 3.0);

    const dist = 1.5 - GOAL_Z; // 19.5 m
    const predictedX = at ? at.x : Math.tan(dir) * dist;
    const isShort = speed < 6.4;
    const willHitBoard = Math.abs(predictedX) >= RINK_HALF_W - 0.5;
    const isWide = !willHitBoard && Math.abs(predictedX) > GOAL_HALF_W - 0.15;

    this.assist = "none";
    this.pendingLuckyHint = null;
    if (at) {
      // it goes where the mouse was, with no help and no luck
    } else if (isShort) {
      if (this.lucky()) {
        this.assist = "bounce";
        this.assistTargetX = clamp(predictedX, -GOAL_HALF_W * 0.55, GOAL_HALF_W * 0.55);
        this.pendingLuckyHint = L("MÅÅÅL! Pucken studsade hela vägen in!", "GOAAAL! The puck bounced all the way in!");
      }
    } else if (isWide) {
      if (this.lucky()) {
        this.assist = "curve";
        this.assistTargetX = Math.sign(dir || 1) * (GOAL_HALF_W * 0.5);
        this.pendingLuckyHint = L("MÅÅÅL! Vilken skruv in i mål!", "GOAAAL! What a wicked bend into the net!");
      }
    } else if (!willHitBoard && Math.abs(predictedX - this.goalieX) < 1.1) {
      if (this.lucky()) {
        this.assist = "keeper-miss";
        this.pendingLuckyHint = L("MÅÅÅL! Målvakten gled åt fel håll!", "GOAAAL! The goalie slid the wrong way!");
      }
    }
    this.puckGroup.position.copy(this.pos);
    this.phase = "glide";
    this.audio.whoosh();
    this.lastStats = {
      shotLabel: "Hockey " + this.shots,
      measured: event.totalDistance !== undefined,
      distanceM: event.totalDistance ?? Math.round(launch.ballSpeedMs * 1.9),
      ballSpeedMs: launch.ballSpeedMs,
      launchAngleDeg: (launch.launchAngle * 180) / Math.PI,
      scoreLabel: L("Poäng", "Score"),
      scoreValue: String(this.score),
    };
    this.ctx.showStats(this.lastStats);
  }

  private pendingLuckyHint: string | null = null;

  private resolveShot(outcome: HockeyOutcome): void {
    if (this.shotResolved) return; // Guarantee goal counted EXACTLY ONCE
    this.shotResolved = true;
    this.lastOutcome = outcome;
    if (outcome === "save" || outcome === "miss") this.pendingLuckyHint = null;
    if (outcome === "bank-goal") {
      this.goals += 1;
      this.bankGoals += 1;
      this.score += 100;
      this.goalLightMat.color.setHex(0xff3333);
      this.goalLightMat.emissive.setHex(0xff1818);
      this.goalLightMat.emissiveIntensity = 2.6;
      if (this.lampHalo) (this.lampHalo.material as THREE.SpriteMaterial).opacity = 0.92;
      this.cheerTimer = 1.6;
      this.crowd?.triggerCheer();
      this.netRig.triggerImpact(this.pos.x, this.pos.y - GOAL_H * 0.5, 1.35);
      this.fx.burstIceSpray(new THREE.Vector3(this.pos.x, 0.15, GOAL_Z), 0, -1, 22);
      this.fx.burstConfetti(new THREE.Vector3(this.pos.x, GOAL_H * 0.8, GOAL_Z), 34);
      this.fx.spawnShockwave(new THREE.Vector3(this.pos.x, 0.08, GOAL_Z), 0xff2b3a, 2.8);
      this.shake.kick(0.45);
      this.audio.hockeyGoalHorn();
      this.audio.goal();
      this.ctx.setHint(this.pendingLuckyHint ?? L("SARG-MÅÅÅL! +100 bonuspoäng!", "BOARD BANK GOAL! +100 bonus points!"));
    } else if (outcome === "direct-goal") {
      this.goals += 1;
      this.score += 50;
      this.goalLightMat.color.setHex(0xff3333);
      this.goalLightMat.emissive.setHex(0xff1818);
      this.goalLightMat.emissiveIntensity = 2.6;
      if (this.lampHalo) (this.lampHalo.material as THREE.SpriteMaterial).opacity = 0.92;
      this.cheerTimer = 1.6;
      this.crowd?.triggerCheer();
      this.netRig.triggerImpact(this.pos.x, this.pos.y - GOAL_H * 0.5, 1.35);
      this.fx.burstIceSpray(new THREE.Vector3(this.pos.x, 0.15, GOAL_Z), 0, -1, 22);
      this.fx.burstConfetti(new THREE.Vector3(this.pos.x, GOAL_H * 0.8, GOAL_Z), 34);
      this.fx.spawnShockwave(new THREE.Vector3(this.pos.x, 0.08, GOAL_Z), 0xff2b3a, 2.8);
      this.shake.kick(0.45);
      this.audio.hockeyGoalHorn();
      this.audio.goal();
      this.ctx.setHint(this.pendingLuckyHint ?? L("DIREKTMÅL! +50 poäng!", "DIRECT GOAL! +50 points!"));
    } else if (outcome === "save") {
      this.audio.save();
      this.ctx.setHint(L("PLOCKAD! Målvakten stoppade pucken!", "GLOVE SAVE! The goalie stopped the puck!"));
    } else {
      this.audio.retry();
      this.ctx.setHint(L("Utanför! Testa en studspuck mot sargen!", "Wide! Try banking it off the boards!"));
    }
    if (this.lastStats) {
      this.lastStats = { ...this.lastStats, scoreValue: String(this.score) };
      this.ctx.showStats(this.lastStats);
    }
    this.pendingLuckyHint = null;
    this.phase = "resolve";
    this.timer = 0;
  }

  update(dt: number): void {
    this.netRig.update(dt);
    this.fx.update(dt);
    this.cheerTimer = Math.max(0, this.cheerTimer - dt);
    this.stadium?.update(dt, this.cheerTimer > 0 ? 1 : 0);
    this.crowd?.update(dt);
    this.shake.update(dt);
    // The goalie patrols the crease. On a forgiven shot he has slid the wrong way; on a bounced or
    // curled one he goes for it and comes up a glove short; a puck he has saved he holds.
    if (this.phase === "glide" && this.assist === "keeper-miss") {
      const awaySide = this.pos.x >= 0 ? -1.8 : 1.8;
      this.goalieX += (awaySide - this.goalieX) * Math.min(1, dt * 4.5);
    } else if (this.phase === "glide" && (this.assist === "bounce" || this.assist === "curve" || this.bouncedThisShot)) {
      if (this.goalieSide === 0) this.goalieSide = this.pos.x >= this.goalieX ? 1 : -1;
      const short = clamp(this.pos.x - this.goalieSide * 1.45, -1.9, 1.9);
      this.goalieX += (short - this.goalieX) * Math.min(1, dt * 4.5);
    } else if (this.phase === "resolve" && this.lastOutcome === "save") {
      // stays on it
    } else {
      this.goalieX += this.goalieDir * dt * 2.1;
      if (this.goalieX > 1.7) { this.goalieX = 1.7; this.goalieDir = -1; }
      if (this.goalieX < -1.7) { this.goalieX = -1.7; this.goalieDir = 1; }
    }
    this.clock += dt;
    const prevGX = this.goalie.position.x;
    this.goalie.position.x = this.goalieX;
    const coming = this.phase === "glide" && this.vel.z < 0 && this.pos.z < GOAL_Z + 6;
    if (coming) {
      this.reachX = this.pos.x - this.goalieX;
      this.reachY = this.pos.y;
    }
    const holding = this.phase === "resolve" && (this.lastOutcome === "save" || this.timer < 0.35);
    this.goalieRig.update(dt, {
      clock: this.clock,
      moveVelX: (this.goalieX - prevGX) / Math.max(dt, 0.001),
      ...(coming || holding ? { reach: { x: this.reachX, y: this.reachY, amount: 1 } } : {}),
    });

    if (this.phase === "glide") {
      const prevZ = this.pos.z;
      const prevX = this.pos.x;
      const progress = clamp((1.5 - prevZ) / (1.5 - GOAL_Z), 0, 1);

      this.vel.x += this.sidespinAccel * dt;
      if (this.assist === "curve" && progress > 0.2 && !this.bouncedThisShot) {
        const vz = Math.max(-this.vel.z, 4.5);
        const tRem = Math.max(0.08, (prevZ - GOAL_Z) / vz);
        const projX = prevX + this.vel.x * tRem;
        const ax = clamp((2 * (this.assistTargetX - projX)) / (tRem * tRem), -170, 170);
        this.vel.x += ax * dt;
      }

      this.roll?.follow({ pos: this.pos, vel: this.vel }, { bounced: false, stopped: false }, dt);
      const drag = this.roll ? 1 : Math.exp(-0.24 * dt);
      this.vel.x *= drag;
      this.vel.z *= drag;
      if (this.pos.y > 0.05 || this.vel.y > 0) {
        this.vel.y -= 9.81 * dt;
      }
      this.pos.addScaledVector(this.vel, dt);

      if (this.pos.y <= 0.05) {
        this.pos.y = 0.05;
        if (this.assist === "bounce" && this.pos.z > GOAL_Z && -this.vel.z < 7.5) {
          // Physical forward hop across the ice
          this.vel.y = 2.5;
          this.vel.z = -Math.max(-this.vel.z + 2.2, 8.8);
          const tRem = Math.max(0.25, (this.pos.z - GOAL_Z) / (-this.vel.z));
          this.vel.x = clamp((this.assistTargetX - this.pos.x) / tRem, -3.0, 3.0);
        } else {
          this.vel.y = Math.abs(this.vel.y) > 0.6 ? -this.vel.y * 0.32 : 0;
        }
      }

      // Board rebounds (sargstuds)
      if (Math.abs(this.pos.x) >= RINK_HALF_W - 0.28) {
        this.pos.x = Math.sign(this.pos.x) * (RINK_HALF_W - 0.28);
        this.vel.x = -this.vel.x * 0.92;
        this.bouncedThisShot = true;
        this.boardBounces += 1;
        this.audio.boardBounce();
        this.fx.burstIceSpray(new THREE.Vector3(this.pos.x, 0.25, this.pos.z), -Math.sign(this.pos.x), -0.6, 18);
        this.fx.spawnShockwave(new THREE.Vector3(this.pos.x, 0.35, this.pos.z), 0x38e8ff, 1.6, true);
        this.shake.kick(0.2);
      }

      this.puckGroup.position.copy(this.pos);
      this.trail.push(this.pos.x, Math.max(0.08, this.pos.y + 0.03), this.pos.z);

      const distFromTee = Math.hypot(this.pos.x, 1.5 - this.pos.z);
      const followBlend = this.followTracker.step(dt, distFromTee);
      const targetCam = new THREE.Vector3(0, 2.05, 7.65).lerp(
        new THREE.Vector3(this.pos.x * 0.25, 2.9, Math.max(GOAL_Z + 8, this.pos.z + 6.5)),
        followBlend,
      );
      this.camera.position.lerp(targetCam, 1 - Math.exp(-5.5 * dt));
      this.camLook.lerp(
        new THREE.Vector3(this.pos.x * 0.45, Math.max(0.64, this.pos.y * 0.7), GOAL_Z),
        1 - Math.exp(-7 * dt),
      );
      this.camera.lookAt(this.camLook);

      if (!this.shotResolved && prevZ > GOAL_Z && this.pos.z <= GOAL_Z) {
        const ax = Math.abs(this.pos.x);
        const inGoal = ax <= GOAL_HALF_W + 0.2 && this.pos.y <= GOAL_H + 0.2;
        const atGoalie = inGoal && this.assist === "none" && !this.bouncedThisShot && Math.abs(this.pos.x - this.goalieX) < 0.8;
        if (atGoalie) {
          this.vel.z = Math.abs(this.vel.z) * 0.4;
          this.resolveShot("save");
        } else if (inGoal) {
          this.resolveShot(this.bouncedThisShot ? "bank-goal" : "direct-goal");
        } else {
          this.resolveShot("miss");
        }
      } else if (!this.shotResolved && (this.roll ? this.roll.done : Math.hypot(this.vel.x, this.vel.z) < 0.8)) {
        this.resolveShot("miss");
      }
    } else if (this.phase === "resolve") {
      this.timer += dt;
      if (this.timer >= 0.85) {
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
          this.ctx.setHint("Puck " + (this.shots + 1) + L(" · Mål: ", " · Goals: ") + this.goals);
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
    const bp = this.pos;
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
      ballR: 0.06,
      flying: this.phase === "glide",
      cam: [cp.x, cp.y, cp.z],
      look: [lp.x, lp.y, lp.z],
      fov: this.camera.fov,
      wind: [0, 0],
      title: "Ishockey",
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