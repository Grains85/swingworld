// ============================================================================
// Bullseye on a practice ground (the rules are in targetGames.ts): rings on the
// ground. A player's first ball sets how far out their target stands; the next
// five are played at it.
//
// Turns pass through the shared party (core/party.ts): the game asks it whose
// ball this was. Everything is said on the screen with the shared hint line and
// stats panel, so the game frame, the players' coins and the narrator work as
// in every other game.
// ============================================================================
import * as THREE from "three";
import { L } from "../../i18n/index";
import type { BallReadyEvent, ShotEvent } from "../../core/events";
import { clamp } from "../../core/events";
import { getParty } from "../../core/party";
import { createBallState, stepBall, type BallState } from "../../physics/golfBall";
import { launchFromShot } from "../../physics/launch";
import { createPastureGroundMaterial } from "../pony/ponyScenery";
import { AaaFxSystem, buildCountrysideBackdrop, CameraShake, createAaaSceneHandle, type CountrysideHandle } from "../shared/aaaVisuals";
import { createAtmosphere, type AtmosphereHandle } from "../../core/atmosphere";
import { BallTrail, createGolfBall, createGolfTee, createReadyRing, disposeObject3D } from "../shared/golfBallMesh";
import { buildFindBoard, type FindBoard } from "../shared/findBoard";
import { getMowedTurfTextures, getSoftGlowTexture } from "../shared/proceduralTextures";
import type { GameMode, ModeContext } from "../types";
import { createContactShadow } from "./proArenaAssets";
import { BULLSEYE_BALLS, BULLSEYE_POINTS, BULLSEYE_RINGS, bullseyeBall, bullseyeScale, newBullseyePlayer, type BullseyePlayer } from "./targetGames";

type Phase = "ready" | "flight" | "show";

/** The rings as they are painted, the bullseye first: gold, red, blue, navy, white (an archery target's colours). */
const RING_PAINT = ["#ffd23f", "#e5383b", "#2a7de1", "#1d2a44", "#f4f6f8"];
const RING_HEX = [0xffd23f, 0xe5383b, 0x2a7de1, 0x6f86b8, 0xf4f6f8];
/** How long the result of a ball is shown before the next player is up (s). */
const SHOW_S = 2.4;
/** A ball that has not stopped by now is taken where it is (s). */
const FLIGHT_MAX_S = 24;

export class TargetGameMode implements GameMode {
  readonly id = "bullseye";
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(46, 1, 0.1, 1400);

  private readonly ctx: ModeContext;
  private readonly aaa;
  private readonly fx = new AaaFxSystem(180);
  /** The trophies the players have found, on a board to the left of the target. */
  private trophies: FindBoard | null = null;
  private readonly shake = new CameraShake();
  private readonly ball = createGolfBall(0.085);
  private readonly ballShadow = createContactShadow(0.2, 0.5);
  private readonly tee = createGolfTee(0.12);
  private readonly readyRing = createReadyRing(0xffffff, 0.26);
  private readonly trail = new BallTrail(0xffffff, 110);
  private phase: Phase = "ready";
  private state: BallState | null = null;
  private clock = 0;
  private flightT = 0;
  private showT = 0;
  private shooter = 0;
  private shotSpeedMs = 0;
  private shotAngleDeg = 0;
  private measured = false;
  private readonly camPos = new THREE.Vector3(0, 2, 6);
  private readonly camLook = new THREE.Vector3(0, 1, -30);
  private readonly tmp = new THREE.Vector3();

  private readonly players: BullseyePlayer[] = [0, 1, 2, 3].map(() => newBullseyePlayer());
  private readonly rings = new THREE.Group();
  private ringsAtM = 0;
  /** Seconds left of the look at the target from above, before the camera comes down behind the ball. */
  private overviewT = 0;
  private countryside: CountrysideHandle | null = null;
  private atmosphere: AtmosphereHandle | null = null;
  private flag: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial> | null = null;
  private bullGlow: THREE.Sprite | null = null;

  constructor(ctx: ModeContext) {
    this.ctx = ctx;
    this.aaa = createAaaSceneHandle(this.scene, "countryside-golden");
    this.buildRange();
    this.ball.castShadow = true;
    (this.readyRing.material as THREE.MeshBasicMaterial).opacity = 0.3;
    this.readyRing.position.set(0, 0.016, 0);
    this.scene.add(this.ball, this.ballShadow, this.tee, this.readyRing, this.trail.line, this.fx.group);
    this.trophies = buildFindBoard("trophies", { width: 3.2 });
    if (this.trophies) {
      this.trophies.group.position.set(-7.4, 0, -13);
      this.trophies.group.rotation.y = 0.3;
      this.scene.add(this.trophies.group);
    }
    this.resetBall();
  }

  // -------------------------------------------------------------------------
  // Bullseye: a meadow range in the evening sun
  // -------------------------------------------------------------------------

  private buildRange(): void {
    this.scene.background = new THREE.Color(0x78c7f7);
    this.scene.fog = new THREE.Fog(0xe6e2c4, 170, 640);
    this.scene.add(new THREE.HemisphereLight(0xf6fbff, 0x4f913d, 1.15));
    const sun = new THREE.DirectionalLight(0xfff1cf, 1.7);
    sun.position.set(26, 36, 20);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0005;
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 140;
    const d = 30;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    this.scene.add(sun);

    this.countryside = buildCountrysideBackdrop({
      radius: 96,
      horizonVariant: "gallop-meadow",
      horizonRadius: 330,
      horizonHeight: 240,
      horizonBottomY: -80,
      horizonCenterZ: -110,
    });
    this.scene.add(this.countryside.group);
    this.atmosphere = createAtmosphere(this.scene, "sunny-countryside", { radius: 480, centerZ: -110, horizonY: -14 });

    // the meadow, and down the middle of it a mown range with its stripes
    const meadow = new THREE.Mesh(new THREE.PlaneGeometry(760, 760), createPastureGroundMaterial(44, 44));
    meadow.rotation.x = -Math.PI / 2;
    meadow.position.set(0, 0, -150);
    meadow.receiveShadow = true;
    this.scene.add(meadow);
    const mown = getMowedTurfTextures();
    if (mown) {
      const map = mown.map.clone();
      map.wrapS = THREE.RepeatWrapping;
      map.wrapT = THREE.RepeatWrapping;
      map.repeat.set(40, 70);
      map.needsUpdate = true;
      const lane = new THREE.Mesh(new THREE.PlaneGeometry(430, 740), new THREE.MeshStandardMaterial({ map, roughness: 0.9, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
      lane.rotation.x = -Math.PI / 2;
      lane.position.set(0, 0.008, -300);
      lane.receiveShadow = true;
      this.scene.add(lane);
    }

    // the tee: a mat of darker turf between two white markers
    const mat = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 2.6), new THREE.MeshStandardMaterial({ color: 0x2c6b33, roughness: 0.95 }));
    mat.rotation.x = -Math.PI / 2;
    mat.position.set(0, 0.012, 0.2);
    mat.receiveShadow = true;
    this.scene.add(mat);
    const marker = new THREE.MeshPhysicalMaterial({ color: 0xf8fafc, roughness: 0.25, clearcoat: 0.8 });
    for (const sx of [-1, 1]) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.09, 20, 14), marker);
      m.position.set(sx * 1.5, 0.09, -0.6);
      m.castShadow = true;
      this.scene.add(m);
    }

    // yardage boards down both sides, every 50 m
    for (let dist = 50; dist <= 200; dist += 50) {
      for (const sx of [-1, 1]) this.scene.add(this.distanceBoard(dist, sx * 27));
    }

    this.buildTarget();
  }

  private distanceBoard(dist: number, x: number): THREE.Group {
    const g = new THREE.Group();
    let map: THREE.CanvasTexture | null = null;
    if (typeof document !== "undefined") {
      const canvas = document.createElement("canvas");
      canvas.width = 256;
      canvas.height = 128;
      const c = canvas.getContext("2d");
      if (c) {
        c.fillStyle = "#12233a";
        c.fillRect(0, 0, 256, 128);
        c.strokeStyle = "#ffd23f";
        c.lineWidth = 8;
        c.strokeRect(6, 6, 244, 116);
        c.fillStyle = "#ffffff";
        c.font = "800 84px 'Avenir Next', 'Segoe UI', sans-serif";
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.fillText(String(dist), 128, 68);
        map = new THREE.CanvasTexture(canvas);
        map.colorSpace = THREE.SRGBColorSpace;
      }
    }
    const board = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.1, 0.12), new THREE.MeshStandardMaterial({ color: map ? 0xffffff : 0x12233a, map, roughness: 0.5 }));
    board.position.y = 2.3;
    board.castShadow = true;
    const legMat = new THREE.MeshStandardMaterial({ color: 0x8b6f47, roughness: 0.85 });
    for (const sx of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.4, 8), legMat);
      leg.position.set(sx * 1.7, 1.2, 0);
      g.add(leg);
    }
    g.add(board);
    g.position.set(x, 0, -dist);
    g.rotation.y = x > 0 ? -0.35 : 0.35;
    return g;
  }

  /** The target: rings painted on the grass, their numbers, a flag in the middle and pennants round the rim. */
  private buildTarget(): void {
    const outer = BULLSEYE_RINGS[BULLSEYE_RINGS.length - 1];
    let map: THREE.CanvasTexture | null = null;
    if (typeof document !== "undefined") {
      const S = 1024;
      const canvas = document.createElement("canvas");
      canvas.width = S;
      canvas.height = S;
      const c = canvas.getContext("2d");
      if (c) {
        const mid = S / 2;
        const R = S / 2 - 8;
        const px = (m: number): number => (m / outer) * R;
        for (let i = BULLSEYE_RINGS.length - 1; i >= 0; i--) {
          c.fillStyle = RING_PAINT[i];
          c.beginPath();
          c.arc(mid, mid, px(BULLSEYE_RINGS[i]), 0, Math.PI * 2);
          c.fill();
        }
        // the lines between the rings, and a dark edge round the whole target
        c.lineWidth = 5;
        c.strokeStyle = "rgba(255,255,255,0.92)";
        for (let i = 0; i < BULLSEYE_RINGS.length - 1; i++) {
          c.beginPath();
          c.arc(mid, mid, px(BULLSEYE_RINGS[i]), 0, Math.PI * 2);
          c.stroke();
        }
        c.lineWidth = 9;
        c.strokeStyle = "#0e1a2d";
        c.beginPath();
        c.arc(mid, mid, R, 0, Math.PI * 2);
        c.stroke();
        // paint on grass: the blades show through here and there
        let seed = 9173;
        const rnd = (): number => {
          seed = (seed * 16807) % 2147483647;
          return seed / 2147483647;
        };
        for (let i = 0; i < 9000; i++) {
          const a = rnd() * Math.PI * 2;
          const r = Math.sqrt(rnd()) * R;
          c.fillStyle = rnd() < 0.5 ? "rgba(20,60,24,0.10)" : "rgba(255,255,255,0.07)";
          c.fillRect(mid + Math.cos(a) * r, mid + Math.sin(a) * r, 2 + rnd() * 3, 1 + rnd() * 2);
        }
        // what each ring is worth, readable from the tee
        c.textAlign = "center";
        c.textBaseline = "middle";
        const label = (text: string, atM: number, size: number, color: string): void => {
          c.font = `900 ${size}px 'Avenir Next', 'Segoe UI', sans-serif`;
          c.fillStyle = color;
          c.fillText(text, mid, mid + px(atM));
        };
        label(String(BULLSEYE_POINTS[0]), 0, 74, "#1d2a44");
        label(String(BULLSEYE_POINTS[1]), 5, 60, "#ffffff");
        label(String(BULLSEYE_POINTS[2]), 9, 60, "#ffffff");
        label(String(BULLSEYE_POINTS[3]), 13, 60, "#ffffff");
        label(String(BULLSEYE_POINTS[4]), 17, 60, "#1d2a44");
        map = new THREE.CanvasTexture(canvas);
        map.colorSpace = THREE.SRGBColorSpace;
        map.anisotropy = 8;
      }
    }
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(outer, 96),
      new THREE.MeshStandardMaterial({ color: map ? 0xffffff : 0xe5383b, map, roughness: 0.92, metalness: 0, transparent: true, opacity: 0.97, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }),
    );
    disc.rotation.x = -Math.PI / 2;
    disc.position.y = 0.02;
    disc.receiveShadow = true;
    this.rings.add(disc);

    // the flag: a striped pole and a cloth that moves in the wind
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 6.4, 12), new THREE.MeshPhysicalMaterial({ color: 0xf8fafc, roughness: 0.3, clearcoat: 0.6 }));
    pole.position.y = 3.2;
    pole.castShadow = true;
    for (let i = 0; i < 4; i++) {
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.066, 0.5, 12), new THREE.MeshStandardMaterial({ color: 0xe5383b, roughness: 0.5 }));
      band.position.y = 0.6 + i * 1.5;
      this.rings.add(band);
    }
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.5, 14, 6), new THREE.MeshStandardMaterial({ color: 0xffd23f, roughness: 0.7, side: THREE.DoubleSide }));
    flag.position.set(1.2, 5.55, 0);
    flag.castShadow = true;
    this.flag = flag;
    this.rings.add(pole, flag);

    // pennants round the rim
    const pennantMat = [new THREE.MeshStandardMaterial({ color: 0xe5383b, roughness: 0.7, side: THREE.DoubleSide }), new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.7, side: THREE.DoubleSide })];
    const stickMat = new THREE.MeshStandardMaterial({ color: 0xdfe6ee, roughness: 0.4, metalness: 0.4 });
    const tri = new THREE.BufferGeometry();
    tri.setAttribute("position", new THREE.BufferAttribute(new Float32Array([0, 0.35, 0, 0, -0.35, 0, 1.1, 0, 0]), 3));
    tri.computeVertexNormals();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.2, 6), stickMat);
      stick.position.set(Math.cos(a) * (outer + 0.6), 1.1, Math.sin(a) * (outer + 0.6));
      const pennant = new THREE.Mesh(tri, pennantMat[i % 2]);
      pennant.position.set(stick.position.x, 1.85, stick.position.z);
      pennant.rotation.y = -a + Math.PI / 2;
      this.rings.add(stick, pennant);
    }

    // a soft light over the bullseye, so the middle is found at a glance from 200 m
    const glowTex = getSoftGlowTexture();
    if (glowTex) {
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffe27a, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
      glow.position.y = 1.4;
      glow.scale.set(9, 9, 1);
      this.bullGlow = glow;
      this.rings.add(glow);
      // ... and a pillar of light standing on it, which is what is seen of a flat target from the tee
      const beam = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffe9a0, transparent: true, opacity: 0.34, depthWrite: false, blending: THREE.AdditiveBlending }));
      beam.position.y = 11;
      beam.scale.set(5, 30, 1);
      this.rings.add(beam);
    }
    this.rings.visible = false;
    this.scene.add(this.rings);
  }

  /** The target is put where the player who is up has theirs (or put away until their first ball has set it). */
  private showTargetFor(seat: number): void {
    const p = this.players[seat];
    if (p.targetM === null) {
      this.rings.visible = false;
      this.ringsAtM = 0;
      return;
    }
    const k = bullseyeScale(p.targetM);
    this.rings.visible = true;
    this.rings.position.set(0, 0, -p.targetM);
    // the painted rings grow with the distance; the flag and the pennants only a little
    this.rings.scale.set(k, 0.7 + 0.3 * k, k);
    // a target that has just been put out (or is another player's) is first shown from above
    if (this.ringsAtM !== p.targetM) this.overviewT = 2.6;
    this.ringsAtM = p.targetM;
  }

  // -------------------------------------------------------------------------
  // Playing
  // -------------------------------------------------------------------------

  start(): void {
    this.restart();
  }

  restart(): void {
    for (let i = 0; i < 4; i++) this.players[i] = newBullseyePlayer();
    this.ctx.showResults(false);
    this.ctx.showStats(null);
    this.ctx.setChoice(null);
    this.phase = "ready";
    this.resetBall();
    this.announce();
  }

  private resetBall(): void {
    this.state = null;
    this.ball.position.set(0, 0.205, 0);
    this.ballShadow.position.set(0, 0.015, 0);
    this.ballShadow.scale.setScalar(1);
    this.tee.visible = true;
    this.readyRing.visible = true;
    this.trail.clear();
    this.showTargetFor(getParty().active);
  }

  /** What the player who is up is to do, on the hint line. */
  private announce(): void {
    const party = getParty();
    const who = party.count > 1 ? (party.players[party.active]?.name ?? "") + ": " : "";
    const p = this.players[party.active];
    if (p.targetM === null) this.ctx.setHint(who + L("Slå ditt bästa slag! Där bollen stannar hamnar din måltavla.", "Hit your best shot! Your target goes where the ball stops."));
    else this.ctx.setHint(who + L(`Träffa tavlan ${Math.round(p.targetM)} m bort · boll ${p.balls + 1} av ${BULLSEYE_BALLS}`, `Hit the target ${Math.round(p.targetM)} m out · ball ${p.balls + 1} of ${BULLSEYE_BALLS}`));
  }

  gates(): { ready: boolean; shot: boolean } {
    return { ready: true, shot: this.phase === "ready" };
  }

  onBallReady(_event: BallReadyEvent): void {
    if (this.phase === "ready") this.announce();
  }

  onImpact(): void {
    if (this.phase === "ready") this.ctx.audio.whoosh();
  }

  onShot(event: ShotEvent): void {
    if (this.phase !== "ready") return;
    // (the shared party has already counted this swing: its shooter is whose ball this is)
    this.shooter = getParty().shooter;
    const launch = launchFromShot(event);
    this.measured = event.ballSpeedMs !== undefined;
    this.shotSpeedMs = launch.ballSpeedMs;
    this.shotAngleDeg = (launch.launchAngle * 180) / Math.PI;
    this.tee.visible = false;
    this.readyRing.visible = false;
    this.trail.clear();
    this.ctx.audio.hit(clamp(launch.ballSpeedMs / 60, 0.3, 1));
    this.fx.burstTurfDivots(this.tmp.set(0, 0.05, -0.1), 8);
    // the ball as it was struck, over open ground
    this.state = createBallState({ x: 0, y: 0.12, z: 0 }, launch.ballSpeedMs, launch.launchAngle, launch.direction, launch.backspinRpm, launch.sidespinRpm);
    this.flightT = 0;
    this.phase = "flight";
  }

  update(dt: number): void {
    const step = Math.min(dt, 0.05);
    this.clock += step;
    this.fx.update(step);
    this.shake.update(step);
    this.countryside?.update(step);
    this.atmosphere?.update(step);
    this.animateTarget();

    if (this.phase === "flight" && this.state) {
      const res = stepBall(this.state, step, 0.085);
      this.flightT += step;
      this.moveBall();
      if (res.bounced) {
        this.ctx.audio.bounce(0.5);
        this.fx.burstTurfDivots(this.tmp.set(this.state.pos.x, 0.05, this.state.pos.z), 10);
      }
      if (res.stopped || this.flightT > FLIGHT_MAX_S) this.resolveBullseye(-this.state.pos.z, this.state.pos.x);
    } else if (this.phase === "show") {
      this.showT -= step;
      if (this.showT <= 0) {
        this.phase = "ready";
        this.resetBall();
        this.announce();
      }
    }
    this.placeCamera(step);
  }

  private moveBall(): void {
    if (!this.state) return;
    const p = this.state.pos;
    this.ball.position.set(p.x, p.y, p.z);
    this.ball.rotation.x -= 0.3;
    this.ballShadow.position.set(p.x, 0.015, p.z);
    this.ballShadow.scale.setScalar(clamp(1 - p.y * 0.05, 0.3, 1));
    this.trail.push(p.x, p.y, p.z);
  }

  /** The flag moves in the wind and the light over the bullseye breathes. */
  private animateTarget(): void {
    if (!this.rings.visible) return;
    const flag = this.flag;
    if (flag) {
      const pos = flag.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const along = (pos.getX(i) + 1.2) / 2.4; // 0 at the pole, 1 at the fly
        pos.setZ(i, Math.sin(along * 7 - this.clock * 6) * 0.16 * along + Math.sin(pos.getY(i) * 3 + this.clock * 4) * 0.03 * along);
      }
      pos.needsUpdate = true;
      flag.geometry.computeVertexNormals();
    }
    if (this.bullGlow) this.bullGlow.material.opacity = 0.42 + Math.sin(this.clock * 2.4) * 0.14;
  }

  private stats(distanceM: number): void {
    const total = this.players.reduce((a, p) => a + p.points, 0);
    this.ctx.showStats({
      shotLabel: L("Träff", "Result"),
      measured: this.measured,
      distanceM: Math.round(distanceM),
      ballSpeedMs: this.shotSpeedMs,
      launchAngleDeg: this.shotAngleDeg,
      scoreLabel: L("Poäng", "Points"),
      scoreValue: String(total),
    });
  }

  private resolveBullseye(forwardM: number, sideM: number): void {
    const p = this.players[this.shooter];
    const res = bullseyeBall(p, forwardM, sideM);
    const at = this.tmp.set(sideM, 0.08, -forwardM).clone();
    if (res.kind === "set") {
      this.showTargetFor(this.shooter);
      this.ctx.audio.choose();
      this.fx.spawnShockwave(at, 0xffd23f, 19 * bullseyeScale(res.targetM));
      this.ctx.setHint(L(`Din måltavla står ${Math.round(res.targetM)} m bort. Nu gäller det att göra om det!`, `Your target stands ${Math.round(res.targetM)} m out. Now do it again!`));
    } else if (res.points > 0) {
      this.fx.spawnShockwave(at, RING_HEX[res.ring], 4.5);
      this.fx.burstSparks(at, RING_HEX[res.ring], 26);
      if (res.ring === 0) {
        this.ctx.audio.treasureOpen();
        this.fx.burstConfetti(at.clone().setY(1.5), 60);
        this.shake.kick(0.5);
      } else {
        this.ctx.audio.cheer();
      }
      const name = res.ring === 0 ? L("MITT I PRICK!", "BULLSEYE!") : L(`Ring ${res.ring + 1}!`, `Ring ${res.ring + 1}!`);
      this.ctx.setHint(`${name} +${res.points} ${L("poäng", "points")} · ${res.missM.toFixed(1)} m ${L("från mitten", "from the middle")}` + (res.roundOver ? L(" · Ny tavla nästa gång!", " · A new target next time!") : ""));
    } else {
      this.ctx.audio.retry();
      this.fx.spawnShockwave(at, 0xffffff, 2.2);
      this.ctx.setHint(L(`Utanför tavlan, ${res.missM.toFixed(1)} m från mitten.`, `Off the target, ${res.missM.toFixed(1)} m from the middle.`) + (res.roundOver ? L(" Ny tavla nästa gång!", " A new target next time!") : ""));
    }
    this.stats(Math.hypot(forwardM, sideM));
    this.phase = "show";
    this.showT = SHOW_S;
  }

  // -------------------------------------------------------------------------
  // The camera
  // -------------------------------------------------------------------------

  private placeCamera(dt: number): void {
    const want = this.tmp;
    if (this.phase !== "ready" && this.state) {
      // behind and above the ball, higher the farther out it is
      const out = -this.state.pos.z;
      want.set(this.state.pos.x * 0.6, 2.6 + out * 0.055 + this.state.pos.y * 0.45, this.state.pos.z + 8 + out * 0.07);
      this.camPos.lerp(want, 1 - Math.exp(-4 * dt));
      want.set(this.state.pos.x, this.state.pos.y * 0.6, this.state.pos.z - 8);
      this.camLook.lerp(want, 1 - Math.exp(-6 * dt));
    } else {
      const at = this.ringsAtM > 0 ? this.ringsAtM : 70;
      this.overviewT = Math.max(0, this.overviewT - dt);
      if (this.overviewT > 0 && this.ringsAtM > 0) {
        // from above and in front of the target: the rings and what they are worth, read at a glance
        const k = bullseyeScale(at);
        want.set(0, 12.5 * k, -at + 46 * k);
        this.camPos.lerp(want, 1 - Math.exp(-3.2 * dt));
        want.set(0, 1.5, -at - 14 * k);
        this.camLook.lerp(want, 1 - Math.exp(-4 * dt));
      } else {
        // behind the ball on the tee, the target down the range
        want.set(0, 2.3, 4.4);
        this.camPos.lerp(want, 1 - Math.exp(-2.6 * dt));
        want.set(0, 0.9, -at);
        this.camLook.lerp(want, 1 - Math.exp(-3.4 * dt));
      }
    }
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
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
    this.trophies?.dispose();
    disposeObject3D(this.scene);
  }
}
