// ============================================================================
// Two target games on one practice ground (the rules are in targetGames.ts):
//
//   bullseye    Rings on the ground. A player's first ball sets how far out
//               their target stands; the next five are played at it.
//   tre-i-rad   Nine panels in a frame. Alone: break all nine. Two or more:
//               noughts and crosses.
//
// Turns pass through the shared party (core/party.ts): the game asks it whose
// ball this was. Everything is said on the screen with the shared hint line and
// stats panel, so the game frame, the players' coins and the narrator work as
// in every other game.
// ============================================================================
import * as THREE from "three";
import { L } from "../../i18n/index";
import { createSkyDome } from "../../render/sky";
import type { BallReadyEvent, ShotEvent } from "../../core/events";
import { clamp } from "../../core/events";
import { getParty } from "../../core/party";
import { createBallState, stepBall, type BallState } from "../../physics/golfBall";
import { launchFromShot } from "../../physics/launch";
import { createGolfBall, createGolfTee, disposeObject3D } from "../shared/golfBallMesh";
import type { GameMode, ModeContext } from "../types";
import { arenaStrikeSpeed, strikeBlend } from "./strikeSpeed";
import {
  BULLSEYE_BALLS, BULLSEYE_POINTS, BULLSEYE_RINGS, bullseyeBall, bullseyeScale, markOfSeat, newBullseyePlayer, playPanel,
  type BullseyePlayer, type Mark, type PanelFrame,
} from "./targetGames";

export type TargetGameVariant = "bullseye" | "tre-i-rad";

type Phase = "ready" | "flight" | "show";

const RING_COLORS = [0xe53935, 0xffffff, 0x1e88e5, 0xffffff, 0x1e88e5];
const WALL_Z = -14;
const FRAME: PanelFrame = { halfW: 3.75, bottom: 0.35, top: 3.95 };
const X_COLOR = 0xff5c8a;
const O_COLOR = 0x4fc3f7;
const FREE_COLOR = 0xdfe9f2;
/** How long the result of a ball is shown before the next player is up (s). */
const SHOW_S = 2.4;
/** A ball that has not stopped by now is taken where it is (s). */
const FLIGHT_MAX_S = 24;

export class TargetGameMode implements GameMode {
  readonly id: TargetGameVariant;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(36, 1, 0.1, 1200);

  private readonly ctx: ModeContext;
  private readonly ball = createGolfBall(0.1);
  private readonly tee = createGolfTee(0.12);
  private phase: Phase = "ready";
  private state: BallState | null = null;
  private flightT = 0;
  private showT = 0;
  private shooter = 0;
  private shotSpeedMs = 0;
  private shotAngleDeg = 0;
  private measured = false;
  private readonly camPos = new THREE.Vector3();
  private readonly camLook = new THREE.Vector3();
  private readonly tmp = new THREE.Vector3();

  // bullseye
  private readonly players: BullseyePlayer[] = [0, 1, 2, 3].map(() => newBullseyePlayer());
  private readonly rings = new THREE.Group();
  private ringsAtM = 0;

  // three in a row
  private board: Mark[] = Array<Mark>(9).fill(null);
  private readonly panels: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>[] = [];
  private readonly marks: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[] = [];
  private markTextures: Record<"X" | "O", THREE.Texture> | null = null;
  private crossed = false;
  private wins = [0, 0];
  private marksMade = 0;
  private clearBoardAfterShow = false;

  constructor(ctx: ModeContext, variant: TargetGameVariant) {
    this.ctx = ctx;
    this.id = variant;
    this.buildGround();
    if (variant === "bullseye") this.buildRings();
    else this.buildFrame();
    this.scene.add(this.ball, this.tee);
    this.resetBall();
  }

  // -------------------------------------------------------------------------
  // The ground
  // -------------------------------------------------------------------------

  private buildGround(): void {
    this.scene.add(createSkyDome(0x3f8fe0, 0xcfe8ff, 0xe9f3ea));
    this.scene.fog = new THREE.Fog(0xcfe8ff, 260, 900);
    this.scene.add(new THREE.HemisphereLight(0xdff1ff, 0x49743a, 1.15));
    const sun = new THREE.DirectionalLight(0xfff2d6, 1.9);
    sun.position.set(-40, 70, 30);
    this.scene.add(sun);

    // mown stripes across the line of play, drawn once into a small texture
    let map: THREE.Texture | null = null;
    if (typeof document !== "undefined") {
      const canvas = document.createElement("canvas");
      canvas.width = 8;
      canvas.height = 64;
      const g = canvas.getContext("2d");
      if (g) {
        for (let y = 0; y < 64; y++) {
          g.fillStyle = Math.floor(y / 32) % 2 === 0 ? "#4f9a3c" : "#458e35";
          g.fillRect(0, y, 8, 1);
        }
        map = new THREE.CanvasTexture(canvas);
        map.wrapS = THREE.RepeatWrapping;
        map.wrapT = THREE.RepeatWrapping;
        map.repeat.set(1, 60);
        map.colorSpace = THREE.SRGBColorSpace;
      }
    }
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(900, 1200), new THREE.MeshStandardMaterial({ color: map ? 0xffffff : 0x4b943a, map, roughness: 0.95 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.z = -420;
    this.scene.add(ground);

    // a tee mat, and a line of trees far off on either side so the ground has an edge
    const mat = new THREE.Mesh(new THREE.CircleGeometry(1.1, 40), new THREE.MeshStandardMaterial({ color: 0x1f5f33, roughness: 0.9 }));
    mat.rotation.x = -Math.PI / 2;
    mat.position.y = 0.01;
    this.scene.add(mat);
    const trunk = new THREE.CylinderGeometry(0.5, 0.7, 5, 6);
    const crown = new THREE.ConeGeometry(5, 14, 7);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2f, roughness: 1 });
    const crownMat = new THREE.MeshStandardMaterial({ color: 0x2f6f3a, roughness: 1 });
    for (let i = 0; i < 44; i++) {
      for (const side of [-1, 1]) {
        const x = side * (62 + ((i * 37) % 23));
        const z = 20 - i * 22 - ((i * 53) % 9);
        const s = 0.8 + ((i * 29) % 10) / 14;
        const t = new THREE.Mesh(trunk, trunkMat);
        t.position.set(x, 2.5 * s, z);
        t.scale.setScalar(s);
        const c = new THREE.Mesh(crown, crownMat);
        c.position.set(x, (5 + 6.5) * s, z);
        c.scale.setScalar(s);
        this.scene.add(t, c);
      }
    }
  }

  // -------------------------------------------------------------------------
  // Bullseye
  // -------------------------------------------------------------------------

  private buildRings(): void {
    // largest first, each a little above the last, so the smaller ones lie on top
    for (let i = BULLSEYE_RINGS.length - 1; i >= 0; i--) {
      const disc = new THREE.Mesh(new THREE.CircleGeometry(BULLSEYE_RINGS[i], 72), new THREE.MeshStandardMaterial({ color: RING_COLORS[i], roughness: 0.85 }));
      disc.rotation.x = -Math.PI / 2;
      disc.position.y = 0.02 + (BULLSEYE_RINGS.length - i) * 0.01;
      this.rings.add(disc);
    }
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 5, 8), new THREE.MeshStandardMaterial({ color: 0xffffff }));
    pole.position.y = 2.5;
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1), new THREE.MeshStandardMaterial({ color: 0xffd257, side: THREE.DoubleSide }));
    flag.position.set(0.8, 4.4, 0);
    this.rings.add(pole, flag);
    this.rings.visible = false;
    this.scene.add(this.rings);
  }

  /** The rings are put where the player who is up has their target (or put away until their first ball has set it). */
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
    this.rings.scale.set(k, 1, k);
    this.ringsAtM = p.targetM;
  }

  // -------------------------------------------------------------------------
  // Three in a row
  // -------------------------------------------------------------------------

  private buildFrame(): void {
    const w = (FRAME.halfW * 2) / 3;
    const h = (FRAME.top - FRAME.bottom) / 3;
    const steel = new THREE.MeshStandardMaterial({ color: 0x27323d, roughness: 0.5, metalness: 0.6 });
    const bar = (bw: number, bh: number, x: number, y: number): void => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, 0.22), steel);
      m.position.set(x, y, WALL_Z);
      this.scene.add(m);
    };
    for (let i = 0; i <= 3; i++) {
      bar(0.16, FRAME.top - FRAME.bottom + 0.16, -FRAME.halfW + i * w, (FRAME.top + FRAME.bottom) / 2);
      bar(FRAME.halfW * 2 + 0.16, 0.16, 0, FRAME.bottom + i * h);
    }
    for (const x of [-FRAME.halfW, FRAME.halfW]) bar(0.2, FRAME.bottom, x, FRAME.bottom / 2);
    for (let i = 0; i < 9; i++) {
      const col = i % 3;
      const row = Math.floor(i / 3);
      const x = -FRAME.halfW + (col + 0.5) * w;
      const y = FRAME.top - (row + 0.5) * h;
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.2, h - 0.2), new THREE.MeshStandardMaterial({ color: FREE_COLOR, roughness: 0.25, metalness: 0.1, transparent: true, opacity: 0.82 }));
      panel.position.set(x, y, WALL_Z);
      const mark = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(w, h) * 0.78, Math.min(w, h) * 0.78), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
      mark.position.set(x, y, WALL_Z + 0.03);
      mark.visible = false;
      this.scene.add(panel, mark);
      this.panels.push(panel);
      this.marks.push(mark);
    }
  }

  private markTexture(mark: "X" | "O"): THREE.Texture | null {
    if (!this.markTextures && typeof document !== "undefined") {
      const draw = (which: "X" | "O"): THREE.Texture => {
        const canvas = document.createElement("canvas");
        canvas.width = 128;
        canvas.height = 128;
        const g = canvas.getContext("2d");
        if (g) {
          g.lineWidth = 20;
          g.lineCap = "round";
          g.strokeStyle = "#ffffff";
          g.beginPath();
          if (which === "X") {
            g.moveTo(24, 24);
            g.lineTo(104, 104);
            g.moveTo(104, 24);
            g.lineTo(24, 104);
          } else {
            g.arc(64, 64, 42, 0, Math.PI * 2);
          }
          g.stroke();
        }
        const tex = new THREE.CanvasTexture(canvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        return tex;
      };
      this.markTextures = { X: draw("X"), O: draw("O") };
    }
    return this.markTextures ? this.markTextures[mark] : null;
  }

  private paintBoard(winLine: readonly number[] | null = null): void {
    for (let i = 0; i < 9; i++) {
      const m = this.board[i];
      const panel = this.panels[i];
      panel.material.color.setHex(m === "X" ? X_COLOR : m === "O" ? O_COLOR : FREE_COLOR);
      panel.material.opacity = m ? 0.96 : 0.82;
      panel.material.emissive.setHex(winLine?.includes(i) ? 0xffd257 : 0x000000);
      panel.material.emissiveIntensity = winLine?.includes(i) ? 0.9 : 0;
      const mark = this.marks[i];
      mark.visible = m !== null;
      if (m) {
        mark.material.map = this.markTexture(m);
        mark.material.needsUpdate = true;
      }
    }
  }

  // -------------------------------------------------------------------------
  // Playing
  // -------------------------------------------------------------------------

  start(): void {
    this.restart();
  }

  restart(): void {
    for (let i = 0; i < 4; i++) this.players[i] = newBullseyePlayer();
    this.board = Array<Mark>(9).fill(null);
    this.wins = [0, 0];
    this.marksMade = 0;
    this.clearBoardAfterShow = false;
    if (this.id === "tre-i-rad") this.paintBoard();
    this.ctx.showResults(false);
    this.ctx.showStats(null);
    this.ctx.setChoice(null);
    this.phase = "ready";
    this.resetBall();
    this.announce();
  }

  private resetBall(): void {
    this.state = null;
    this.ball.position.set(0, 0.22, 0);
    this.tee.visible = true;
    this.crossed = false;
    if (this.id === "bullseye") this.showTargetFor(getParty().active);
  }

  /** What the player who is up is to do, on the hint line. */
  private announce(): void {
    const party = getParty();
    const who = party.count > 1 ? (party.players[party.active]?.name ?? "") + ": " : "";
    if (this.id === "bullseye") {
      const p = this.players[party.active];
      if (p.targetM === null) this.ctx.setHint(who + L("Slå ditt bästa slag! Där bollen stannar hamnar din måltavla.", "Hit your best shot! Your target goes where the ball stops."));
      else this.ctx.setHint(who + L(`Träffa tavlan ${Math.round(p.targetM)} m bort · boll ${p.balls + 1} av ${BULLSEYE_BALLS}`, `Hit the target ${Math.round(p.targetM)} m out · ball ${p.balls + 1} of ${BULLSEYE_BALLS}`));
    } else if (party.count > 1) {
      const mark = markOfSeat(party.active, party.count);
      this.ctx.setHint(who + L(`Du är ${mark}. Slå bollen genom en ledig ruta!`, `You are ${mark}. Hit the ball through a free panel!`));
    } else {
      this.ctx.setHint(L(`Krossa alla nio rutor! ${9 - this.board.filter((m) => m).length} kvar.`, `Break all nine panels! ${9 - this.board.filter((m) => m).length} left.`));
    }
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
    this.ctx.audio.hit(clamp(launch.ballSpeedMs / 60, 0.3, 1));
    if (this.id === "bullseye") {
      // the ball as it was struck, over open ground
      this.state = createBallState({ x: 0, y: 0.12, z: 0 }, launch.ballSpeedMs, launch.launchAngle, launch.direction, launch.backspinRpm, launch.sidespinRpm);
    } else {
      // an arena strike, as in the penalty games: a soft touch keeps its pace, a full swing arrives as a shot
      const full = strikeBlend(launch.ballSpeedMs, 16, 26);
      const speed = arenaStrikeSpeed(launch.ballSpeedMs, 0.58, 0.9, 16, 26, 3.8, 42);
      const loft = clamp(launch.launchAngle * (0.95 - 0.2 * full), 0.005, 0.5);
      const dir = clamp(launch.direction * 0.42, -0.56, 0.56);
      this.state = createBallState({ x: 0, y: 0.2, z: 0 }, speed, loft, dir, launch.backspinRpm, launch.sidespinRpm);
    }
    this.flightT = 0;
    this.phase = "flight";
  }

  update(dt: number): void {
    const step = Math.min(dt, 0.05);
    if (this.phase === "flight" && this.state) {
      const before = this.state.pos.z;
      const beforeX = this.state.pos.x;
      const beforeY = this.state.pos.y;
      const res = stepBall(this.state, step, 0.1);
      this.flightT += step;
      this.ball.position.set(this.state.pos.x, this.state.pos.y, this.state.pos.z);
      if (res.bounced) this.ctx.audio.bounce(0.5);
      if (this.id === "tre-i-rad" && !this.crossed && before > WALL_Z && this.state.pos.z <= WALL_Z) {
        // where the ball crosses the frame
        this.crossed = true;
        const t = (before - WALL_Z) / Math.max(1e-6, before - this.state.pos.z);
        this.resolvePanel(beforeX + (this.state.pos.x - beforeX) * t, beforeY + (this.state.pos.y - beforeY) * t);
      } else if (res.stopped || this.flightT > FLIGHT_MAX_S) {
        if (this.id === "bullseye") this.resolveBullseye(-this.state.pos.z, this.state.pos.x);
        else this.resolvePanel(99, 99); // never reached the frame
      }
    } else if (this.phase === "show") {
      // the ball that went through the frame flies on behind it
      if (this.state && this.id === "tre-i-rad" && this.flightT < FLIGHT_MAX_S) {
        stepBall(this.state, step, 0.1);
        this.ball.position.set(this.state.pos.x, this.state.pos.y, this.state.pos.z);
      }
      this.showT -= step;
      if (this.showT <= 0) {
        if (this.clearBoardAfterShow) {
          this.board = Array<Mark>(9).fill(null);
          this.clearBoardAfterShow = false;
          this.paintBoard();
        }
        this.phase = "ready";
        this.resetBall();
        this.announce();
      }
    }
    this.placeCamera(step);
  }

  private stats(points: number, distanceM: number): void {
    const total = this.id === "bullseye" ? this.players.reduce((a, p) => a + p.points, 0) : this.marksMade + 3 * (this.wins[0] + this.wins[1]);
    this.ctx.showStats({
      shotLabel: this.id === "bullseye" ? L("Träff", "Result") : L("Ruta", "Panel"),
      measured: this.measured,
      distanceM: Math.round(distanceM),
      ballSpeedMs: this.shotSpeedMs,
      launchAngleDeg: this.shotAngleDeg,
      scoreLabel: L("Poäng", "Points"),
      scoreValue: String(total),
    });
    void points;
  }

  private resolveBullseye(forwardM: number, sideM: number): void {
    const p = this.players[this.shooter];
    const res = bullseyeBall(p, forwardM, sideM);
    if (res.kind === "set") {
      this.showTargetFor(this.shooter);
      this.ctx.audio.choose();
      this.ctx.setHint(L(`Din måltavla står ${Math.round(res.targetM)} m bort. Nu gäller det att göra om det!`, `Your target stands ${Math.round(res.targetM)} m out. Now do it again!`));
    } else if (res.points > 0) {
      if (res.ring === 0) this.ctx.audio.treasureOpen();
      else this.ctx.audio.cheer();
      const name = res.ring === 0 ? L("MITT I PRICK!", "BULLSEYE!") : L(`Ring ${res.ring + 1}!`, `Ring ${res.ring + 1}!`);
      this.ctx.setHint(`${name} +${res.points} ${L("poäng", "points")} · ${res.missM.toFixed(1)} m ${L("från mitten", "from the middle")}` + (res.roundOver ? L(" · Ny tavla nästa gång!", " · A new target next time!") : ""));
    } else {
      this.ctx.audio.retry();
      this.ctx.setHint(L(`Utanför tavlan, ${res.missM.toFixed(1)} m från mitten.`, `Off the target, ${res.missM.toFixed(1)} m from the middle.`) + (res.roundOver ? L(" Ny tavla nästa gång!", " A new target next time!") : ""));
    }
    this.stats(res.kind === "ball" ? res.points : 0, Math.hypot(forwardM, sideM));
    this.phase = "show";
    this.showT = SHOW_S;
  }

  private resolvePanel(x: number, y: number): void {
    const party = getParty();
    const mark = markOfSeat(this.shooter, party.count);
    const res = playPanel(this.board, x, y, FRAME, mark);
    if (res.kind === "mark") {
      this.marksMade += 1;
      this.paintBoard(res.win?.line ?? null);
      if (res.win) {
        this.wins[res.win.mark === "X" ? 0 : 1] += 1;
        this.ctx.audio.treasureOpen();
        this.ctx.setHint(party.count > 1 ? L(`TRE I RAD! ${res.win.mark} vinner!`, `THREE IN A ROW! ${res.win.mark} wins!`) : L("TRE I RAD!", "THREE IN A ROW!"));
        // noughts and crosses ends on a line; alone the board is played until all nine are broken
        this.clearBoardAfterShow = party.count > 1 || res.full;
      } else if (res.full) {
        this.ctx.audio.cheer();
        this.ctx.setHint(party.count > 1 ? L("Oavgjort! Ny omgång.", "A draw! A new round.") : L("Alla nio rutor krossade!", "All nine panels broken!"));
        this.clearBoardAfterShow = true;
      } else {
        this.ctx.audio.cheer();
        this.ctx.setHint(L("Träff! Rutan är din.", "A hit! The panel is yours."));
      }
    } else {
      this.ctx.audio.retry();
      this.ctx.setHint(res.kind === "taken" ? L("Den rutan är redan tagen.", "That panel is already taken.") : L("Utanför ramen. Försök igen!", "Outside the frame. Try again!"));
    }
    this.stats(res.kind === "mark" ? 1 : 0, Math.abs(WALL_Z));
    this.phase = "show";
    this.showT = SHOW_S + (res.kind === "mark" && (res.win || res.full) ? 1.2 : 0);
  }

  // -------------------------------------------------------------------------
  // The camera
  // -------------------------------------------------------------------------

  private placeCamera(dt: number): void {
    const wantPos = this.tmp;
    if (this.id === "tre-i-rad") {
      this.camPos.set(0, 1.6, 5.4);
      this.camLook.set(0, 2.0, WALL_Z);
    } else if (this.phase !== "ready" && this.state) {
      // behind and above the ball, higher the farther out it is
      const out = -this.state.pos.z;
      wantPos.set(this.state.pos.x * 0.6, 3 + out * 0.06 + this.state.pos.y * 0.5, this.state.pos.z + 9 + out * 0.08);
      this.camPos.lerp(wantPos, 1 - Math.exp(-4 * dt));
      wantPos.set(this.state.pos.x, this.state.pos.y, this.state.pos.z - 6);
      this.camLook.lerp(wantPos, 1 - Math.exp(-6 * dt));
    } else {
      // on the tee, looking down the range at the target (or at where one will stand)
      const at = this.ringsAtM > 0 ? this.ringsAtM : 60;
      this.camPos.set(0, 2.1 + at * 0.02, 6.5);
      this.camLook.set(0, 0.5, -at);
    }
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  render(renderer: THREE.WebGLRenderer): void {
    renderer.render(this.scene, this.camera);
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(height, 1);
    this.camera.updateProjectionMatrix();
  }

  dispose(): void {
    this.markTextures?.X.dispose();
    this.markTextures?.O.dispose();
    disposeObject3D(this.scene);
  }
}

/** What each ring is worth, for the game's card (the bullseye first). */
export const BULLSEYE_LEGEND = BULLSEYE_POINTS.join(" · ");
