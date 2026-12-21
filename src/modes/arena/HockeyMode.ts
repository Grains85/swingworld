import * as THREE from "three";
import type { GameAudio } from "../../core/audio";
import type { BallReadyEvent, ShotEvent } from "../../core/events";
import { clamp } from "../../core/events";
import { launchFromShot } from "../../physics/launch";
import { AaaFxSystem, buildStadiumEnclosure, CameraShake, createAaaSceneHandle, GoalNetRig, type StadiumHandle } from "../shared/aaaVisuals";
import { getIceRinkTextures, getSoftGlowTexture } from "../shared/proceduralTextures";
import { BallTrail, createGolfBall, createGolfTee, createReadyRing, createTeeMat, disposeObject3D } from "../shared/golfBallMesh";
import type { GameMode, ModeContext, ShotStatsView } from "../types";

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
  private readonly goalie = new THREE.Group();
  private readonly goalLightMat = new THREE.MeshStandardMaterial({ color: 0x440808, emissive: 0x220000, emissiveIntensity: 0.4, roughness: 0.18, metalness: 0.1 });
  private readonly aaa = createAaaSceneHandle(this.scene, "indoor-arena");
  private readonly fx = new AaaFxSystem(130);
  private readonly shake = new CameraShake();
  private readonly netRig = new GoalNetRig(GOAL_HALF_W * 2, GOAL_H, 1.15, 0xf2f8ff);
  private stadium: StadiumHandle | null = null;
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
  private lucky(): boolean {
    this.luckFlip = !this.luckFlip;
    return this.luckFlip;
  }
  private assist: "none" | "bounce" | "curve" | "keeper-miss" = "none";
  private assistTargetX = 0;
  private sidespinAccel = 0;
  private goalieX = 0;
  private goalieDir = 1;
  private timer = 0;
  private lastStats: ShotStatsView | null = null;

  constructor(audio: GameAudio, ctx: ModeContext) {
    this.audio = audio;
    this.ctx = ctx;
    this.buildIndoorRink();
  }

  private buildIndoorRink(): void {
    this.scene.background = new THREE.Color(0x121d2f);
    this.scene.fog = new THREE.Fog(0x121d2f, 45, 130);

    this.scene.add(new THREE.HemisphereLight(0xf0f8ff, 0x314a6e, 1.3));
    const arenaLight = new THREE.DirectionalLight(0xf6fbff, 1.55);
    arenaLight.position.set(3, 22, 6);
    arenaLight.castShadow = true;
    arenaLight.shadow.mapSize.set(2048, 2048);
    arenaLight.shadow.camera.left = -14;
    arenaLight.shadow.camera.right = 14;
    arenaLight.shadow.camera.top = 16;
    arenaLight.shadow.camera.bottom = -16;
    arenaLight.shadow.bias = -0.0006;
    this.scene.add(arenaLight);
    const rimLight = new THREE.DirectionalLight(0x88ccff, 0.55);
    rimLight.position.set(-8, 10, -24);
    this.scene.add(rimLight);

    // Overhead arena light bars & rafters so upper half feels like a real rink
    const rafterMat = new THREE.MeshStandardMaterial({ color: 0x22334d, roughness: 0.7 });
    const lightBarMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.9, 2.2, 2.45), toneMapped: false });
    for (const rz of [-4, -12, -20]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(16, 0.35, 0.45), rafterMat);
      beam.position.set(0, 7.6, rz);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.14, 0.24), lightBarMat);
      strip.position.set(0, 7.36, rz);
      this.scene.add(beam, strip);
    }

    // Bright indoor ice surface
    const iceTex = getIceRinkTextures();
    if (iceTex) {
      iceTex.map.repeat.set(3, 6);
      if (iceTex.roughnessMap) iceTex.roughnessMap.repeat.set(3, 6);
      if (iceTex.bumpMap) iceTex.bumpMap.repeat.set(3, 6);
    }
    const ice = new THREE.Mesh(
      new THREE.PlaneGeometry(RINK_HALF_W * 2, 34),
      new THREE.MeshPhysicalMaterial({
        color: iceTex ? 0xf6fcff : 0xe6f4ff,
        ...(iceTex ? { map: iceTex.map, roughnessMap: iceTex.roughnessMap, bumpMap: iceTex.bumpMap, bumpScale: 0.015 } : {}),
        roughness: 0.16,
        metalness: 0.06,
        clearcoat: 0.88,
        clearcoatRoughness: 0.1,
      }),
    );
    ice.rotation.x = -Math.PI / 2;
    ice.position.set(0, 0, -9);
    ice.receiveShadow = true;
    this.scene.add(ice);

    // Blue crease & red goal line
    const crease = new THREE.Mesh(
      new THREE.CircleGeometry(3.1, 28, 0, Math.PI),
      new THREE.MeshBasicMaterial({ color: 0x6ec6ff, transparent: true, opacity: 0.65 }),
    );
    crease.rotation.x = -Math.PI / 2;
    crease.position.set(0, 0.015, GOAL_Z);
    const goalLine = new THREE.Mesh(
      new THREE.PlaneGeometry(RINK_HALF_W * 2, 0.14),
      new THREE.MeshBasicMaterial({ color: 0xd92929 }),
    );
    goalLine.rotation.x = -Math.PI / 2;
    goalLine.position.set(0, 0.016, GOAL_Z);
    this.scene.add(crease, goalLine);

    // High white boards + yellow kickplate + red top rail + translucent plexiglass
    const boardMat = new THREE.MeshStandardMaterial({ color: 0xf7f9fc, roughness: 0.45 });
    const kickMat = new THREE.MeshStandardMaterial({ color: 0xf5c82e, roughness: 0.5 });
    const railMat = new THREE.MeshStandardMaterial({ color: 0xd62b2b, roughness: 0.4 });
    const glassMat = new THREE.MeshPhysicalMaterial({ color: 0xbce6ff, roughness: 0.08, metalness: 0.12, transparent: true, opacity: 0.22, clearcoat: 1.0, clearcoatRoughness: 0.06 });
    for (const s of [-1, 1]) {
      const bx = s * (RINK_HALF_W + 0.18);
      const wall = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.15, 34), boardMat);
      wall.position.set(bx, 0.58, -9);
      const kick = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.22, 34), kickMat);
      kick.position.set(bx, 0.11, -9);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.08, 34), railMat);
      rail.position.set(bx, 1.18, -9);
      const glass = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.8, 34), glassMat);
      glass.position.set(bx, 2.1, -9);
      this.scene.add(wall, kick, rail, glass);
    }

    // Compact hockey goal + red goal light
    const frameMat = new THREE.MeshStandardMaterial({ color: 0xd92626, roughness: 0.35 });
    for (const s of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, GOAL_H, 14), frameMat);
      post.position.set(s * GOAL_HALF_W, GOAL_H / 2, GOAL_Z);
      this.scene.add(post);
    }
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, GOAL_HALF_W * 2 + 0.22, 14), frameMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, GOAL_H, GOAL_Z);
    this.netRig.group.position.set(0, 0, GOAL_Z);
    // Cleanly mounted red goal lamp on a steel bracket right on the top rear crossbar
    const bracketMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.7, roughness: 0.3 });
    const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.19, 0.14, 14), bracketMat);
    lampBase.position.set(0, GOAL_H + 0.12, GOAL_Z - 0.18);
    const lampStem = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.14, 0.24), bracketMat);
    lampStem.position.set(0, GOAL_H + 0.04, GOAL_Z - 0.1);
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.15, 0.26, 16), this.goalLightMat);
    lamp.position.set(0, GOAL_H + 0.3, GOAL_Z - 0.18);
    const lampCap = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 10), this.goalLightMat);
    lampCap.position.set(0, GOAL_H + 0.43, GOAL_Z - 0.18);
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
      this.lampHalo.position.set(0, GOAL_H + 0.36, GOAL_Z - 0.18);
      this.lampHalo.scale.set(2.4, 2.4, 1);
      this.scene.add(this.lampHalo);
    }
    this.scene.add(bar, this.netRig.group, lampBase, lampStem, lamp, lampCap, this.fx.group);

    this.stadium = buildStadiumEnclosure({
      variant: "hockey",
      halfWidth: RINK_HALF_W + 0.8,
      backZ: GOAL_Z - 5.2,
      frontZ: 8,
      indoor: true,
      crowdRows: 5,
    });
    this.scene.add(this.stadium.group);

    // Detailed hockey goalie with leg pads, jersey, blocker, trapper mitt, mask & stick
    const jerseyMat = new THREE.MeshStandardMaterial({ color: 0x164ea6, roughness: 0.42, metalness: 0.08 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.38 });
    const padWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf5f8ff, roughness: 0.36, metalness: 0.06 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x182235, roughness: 0.5 });
    const stickMat = new THREE.MeshStandardMaterial({ color: 0xd9a76a, roughness: 0.45 });
    for (const s of [-1, 1]) {
      const legPad = new THREE.Mesh(new THREE.CapsuleGeometry(0.145, 0.34, 6, 12), padWhiteMat);
      legPad.scale.set(1.0, 1.0, 0.85);
      legPad.position.set(s * 0.21, 0.31, 0.08);
      legPad.castShadow = true;
      const padStripe = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.12, 12), jerseyMat);
      padStripe.scale.set(1.0, 1.0, 0.86);
      padStripe.position.set(s * 0.21, 0.36, 0.08);
      this.goalie.add(legPad, padStripe);
    }
    const pants = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.35, 0.26, 16), darkMat);
    pants.scale.set(1.12, 1.0, 0.65);
    pants.position.y = 0.62;
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.24, 8, 16), jerseyMat);
    torso.scale.set(1.32, 1.0, 0.72);
    torso.position.y = 0.96;
    torso.castShadow = true;
    const chestStripe = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.11, 16), trimMat);
    chestStripe.scale.set(1.06, 1.0, 0.58);
    chestStripe.position.y = 0.97;
    const blocker = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.28, 0.14), padWhiteMat);
    blocker.position.set(0.5, 0.82, 0.16);
    const trapper = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), jerseyMat);
    trapper.scale.set(1.1, 1.2, 0.65);
    trapper.position.set(-0.52, 0.88, 0.14);
    const mask = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 10), padWhiteMat);
    mask.position.y = 1.36;
    mask.castShadow = true;
    const cage = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.12), darkMat);
    cage.position.set(0, 1.32, 0.15);
    const stickShaft = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.95, 0.04), stickMat);
    stickShaft.position.set(0.42, 0.48, 0.24);
    stickShaft.rotation.z = 0.22;
    const stickBlade = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.11, 0.05), darkMat);
    stickBlade.position.set(0.18, 0.06, 0.26);
    this.goalie.add(pants, torso, chestStripe, blocker, trapper, mask, cage, stickShaft, stickBlade);
    this.goalie.position.set(0, 0, GOAL_Z + 0.85);
    this.goalie.scale.setScalar(1.35);
    this.scene.add(this.goalie);

    // High-contrast black hockey puck with bright cyan rim ring so it is ALWAYS visible on ice
    const puckBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.22, 0.09, 20),
      new THREE.MeshStandardMaterial({ color: 0x0b0e14, roughness: 0.35, metalness: 0.15 }),
    );
    const puckRim = new THREE.Mesh(
      new THREE.TorusGeometry(0.25, 0.035, 8, 24),
      new THREE.MeshBasicMaterial({ color: 0x18e0ff }),
    );
    puckRim.rotation.x = Math.PI / 2;
    this.puckGroup.add(puckBody, puckRim);
    this.puckGroup.visible = false;

    this.teeMat.position.set(0, 0.014, 1.5);
    this.readyRing.position.set(0, 0.032, 1.5);
    this.scene.add(this.teeMat, this.readyRing, this.tee, this.golfBall, this.puckGroup, this.trail.line);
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
    this.ctx.setHint("Hockey! Skjut direkt eller använd sargstuds för bonus!");
  }

  private resetShot(): void {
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
    this.tee.visible = true;
    this.golfBall.position.set(0, 0.16, 1.5);
    this.golfBall.visible = true;
    this.readyRing.visible = true;
    this.puckGroup.visible = false;
    this.trail.clear();
    this.camera.position.set(0, 2.4, 6.0);
    this.camera.lookAt(0, 0.85, GOAL_Z);
    this.phase = "ready";
  }

  gates(): { ready: boolean; shot: boolean } {
    const open = this.phase === "ready" || this.phase === "results";
    return { ready: open, shot: open };
  }

  onBallReady(_event: BallReadyEvent): void {
    if (this.phase === "ready") this.ctx.setHint("Puck " + (this.shots + 1) + " · Direkt eller via sargen!");
  }

  onImpact(): void {
    if (this.phase === "ready") this.audio.hit();
  }

  onShot(event: ShotEvent): void {
    if (this.phase !== "ready") return;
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
    const speed = clamp(launch.ballSpeedMs * 0.78, 4.2, 46);
    const dir = clamp(launch.direction * 0.85, -0.78, 0.78);
    const vy = launch.launchAngle > 0.08 ? clamp(Math.sin(launch.launchAngle) * speed * 0.32, 0, 4.2) : 0;
    this.pos.set(0, 0.05, 1.5);
    this.vel.set(Math.sin(dir) * speed, vy, -Math.cos(dir) * speed);
    this.sidespinAccel = clamp(launch.sidespinRpm * 0.0006, -3.0, 3.0);

    const dist = 1.5 - GOAL_Z; // 19.5 m
    const predictedX = Math.tan(dir) * dist;
    const isShort = speed < 6.4;
    const willHitBoard = Math.abs(predictedX) >= RINK_HALF_W - 0.5;
    const isWide = !willHitBoard && Math.abs(predictedX) > GOAL_HALF_W - 0.15;

    this.assist = "none";
    this.pendingLuckyHint = null;
    if (isShort) {
      if (this.lucky()) {
        this.assist = "bounce";
        this.assistTargetX = clamp(predictedX, -GOAL_HALF_W * 0.55, GOAL_HALF_W * 0.55);
        this.pendingLuckyHint = "MÅÅÅL! Pucken studsade hela vägen in!";
      }
    } else if (isWide) {
      if (this.lucky()) {
        this.assist = "curve";
        this.assistTargetX = Math.sign(dir || 1) * (GOAL_HALF_W * 0.5);
        this.pendingLuckyHint = "MÅÅÅL! Vilken skruv in i mål!";
      }
    } else if (!willHitBoard && Math.abs(predictedX - this.goalieX) < 1.1) {
      if (this.lucky()) {
        this.assist = "keeper-miss";
        this.pendingLuckyHint = "MÅÅÅL! Målvakten gled åt fel håll!";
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
      scoreLabel: "Poäng",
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
      this.netRig.triggerImpact(this.pos.x, this.pos.y - GOAL_H * 0.5, 1.35);
      this.fx.burstIceSpray(new THREE.Vector3(this.pos.x, 0.15, GOAL_Z), 0, -1, 22);
      this.fx.burstConfetti(new THREE.Vector3(this.pos.x, GOAL_H * 0.8, GOAL_Z), 34);
      this.fx.spawnShockwave(new THREE.Vector3(this.pos.x, 0.08, GOAL_Z), 0xff2b3a, 2.8);
      this.shake.kick(0.45);
      this.audio.goal();
      this.ctx.setHint(this.pendingLuckyHint ?? "SARG-MÅÅÅL! +100 bonuspoäng!");
    } else if (outcome === "direct-goal") {
      this.goals += 1;
      this.score += 50;
      this.goalLightMat.color.setHex(0xff3333);
      this.goalLightMat.emissive.setHex(0xff1818);
      this.goalLightMat.emissiveIntensity = 2.6;
      if (this.lampHalo) (this.lampHalo.material as THREE.SpriteMaterial).opacity = 0.92;
      this.cheerTimer = 1.6;
      this.netRig.triggerImpact(this.pos.x, this.pos.y - GOAL_H * 0.5, 1.35);
      this.fx.burstIceSpray(new THREE.Vector3(this.pos.x, 0.15, GOAL_Z), 0, -1, 22);
      this.fx.burstConfetti(new THREE.Vector3(this.pos.x, GOAL_H * 0.8, GOAL_Z), 34);
      this.fx.spawnShockwave(new THREE.Vector3(this.pos.x, 0.08, GOAL_Z), 0xff2b3a, 2.8);
      this.shake.kick(0.45);
      this.audio.goal();
      this.ctx.setHint(this.pendingLuckyHint ?? "DIREKTMÅL! +50 poäng!");
    } else if (outcome === "save") {
      this.audio.save();
      this.ctx.setHint("PLOCKAD! Målvakten stoppade pucken!");
    } else {
      this.audio.retry();
      this.ctx.setHint("Utanför! Testa en studspuck mot sargen!");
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
    this.shake.update(dt);
    // Goalie patrols crease; slides smoothly out of the way on forgiven shots or late on bank shots
    if (this.phase === "glide" && (this.assist === "keeper-miss" || this.assist === "bounce" || this.assist === "curve" || this.bouncedThisShot)) {
      const awaySide = this.pos.x >= 0 ? -1.8 : 1.8;
      this.goalieX += (awaySide - this.goalieX) * Math.min(1, dt * 4.5);
    } else {
      this.goalieX += this.goalieDir * dt * 2.1;
      if (this.goalieX > 1.7) { this.goalieX = 1.7; this.goalieDir = -1; }
      if (this.goalieX < -1.7) { this.goalieX = -1.7; this.goalieDir = 1; }
    }
    this.goalie.position.x = this.goalieX;

    if (this.phase === "glide") {
      const prevZ = this.pos.z;
      const prevX = this.pos.x;
      const progress = clamp((1.5 - prevZ) / (1.5 - GOAL_Z), 0, 1);

      this.vel.x += this.sidespinAccel * dt;
      if (this.assist === "curve" && progress > 0.2 && !this.bouncedThisShot) {
        const vz = Math.max(-this.vel.z, 4.5);
        const tRem = Math.max(0.08, (prevZ - GOAL_Z) / vz);
        const projX = prevX + this.vel.x * tRem;
        const ax = clamp((2 * (this.assistTargetX - projX)) / (tRem * tRem), -55, 55);
        this.vel.x += ax * dt;
      }

      const drag = Math.exp(-0.24 * dt);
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

      this.camera.position.lerp(new THREE.Vector3(this.pos.x * 0.25, 2.9, Math.max(GOAL_Z + 8, this.pos.z + 6.5)), 1 - Math.exp(-6 * dt));
      this.camera.lookAt(0, 0.7, GOAL_Z);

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
      } else if (!this.shotResolved && Math.hypot(this.vel.x, this.vel.z) < 0.8) {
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
            left: "Fortsätt skjuta",
            right: "Meny",
            prompt: this.goals + " mål på " + this.shots + " skott! Vänster = fortsätt · Höger = meny",
            onLeft: () => {
              this.ctx.setChoice(null);
              this.resetShot();
              this.ctx.setHint("Kör på! Mål: " + this.goals);
            },
            onRight: () => this.ctx.enterWorld(),
            onStraightDouble: () => this.ctx.enterWorld(),
          });
        } else {
          this.ctx.setHint("Puck " + (this.shots + 1) + " · Mål: " + this.goals);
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
    this.aaa.dispose();
    this.fx.dispose();
    this.trail.dispose();
    disposeObject3D(this.scene);
  }
}