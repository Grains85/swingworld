import * as THREE from "three";
import { L, onLocaleChange, t } from "../../i18n/index";
import type { BallReadyEvent, ShotEvent, ShotImpactEvent } from "../../core/events";
import { clamp, damp } from "../../core/events";
import { applyBallOffsetToCamera, ballOffsetNdcX, onBallOffsetChange } from "../../core/ballOffset";
import { getProfileForgiveness, isKidsMode } from "../../core/playerProfile";
import { createAtmosphere, type AtmosphereHandle } from "../../core/atmosphere";
import { AaaFxSystem, CameraShake, createAaaSceneHandle, type AaaSceneHandle } from "../shared/aaaVisuals";
import type { GameMode, ModeContext } from "../types";
import { AwpRig } from "./awpRig";
import { createHorizonCylinder } from "../arena/proArenaAssets";
import { buildDust2Map, type Dust2MapResult, type Dust2SectorSpec } from "./dust2Map";
import { createDust2Textures, type Dust2TextureBundle } from "./dust2Textures";
import { TacticalBot } from "./tacticalBot";

export type Dust2Phase = "aiming" | "sector-clear" | "rail-moving";

export type KillFeedEntry = {
  victim: string;
  headshot: boolean;
  wallbang: boolean;
  points: number;
  ttl: number;
};

export type ShotOutcome = {
  hit: boolean;
  headshot: boolean;
  wallbang: boolean;
  victimName: string | null;
  points: number;
  ndcX: number;
  ndcY: number;
  impactPoint: THREE.Vector3;
};

const HUD_STYLE = [
  ".d2-hud{position:fixed;inset:0;pointer-events:none;z-index:12;font-family:'Segoe UI',system-ui,-apple-system,sans-serif;color:#f5f0e6;user-select:none;}",
  ".d2-vignette{position:absolute;inset:0;background:radial-gradient(circle at 50% 50%,rgba(0,0,0,0) 56%,rgba(8,10,12,0.42) 86%,rgba(4,6,8,0.74) 100%);}",
  ".d2-scope{position:absolute;left:50%;top:50%;width:0;height:0;transform:translate(-50%,-50%);transition:filter 0.08s ease;}",
  ".d2-scope-ring{position:absolute;left:-155px;top:-155px;width:310px;height:310px;border-radius:50%;border:2px solid rgba(15,18,22,0.72);box-shadow:0 0 0 1px rgba(255,224,130,0.16),inset 0 0 28px rgba(0,0,0,0.22);}",
  ".d2-line-h{position:absolute;left:-155px;top:-0.5px;width:310px;height:1px;background:linear-gradient(90deg,rgba(12,14,18,0.85) 0%,rgba(12,14,18,0.85) 45%,transparent 45%,transparent 55%,rgba(12,14,18,0.85) 55%,rgba(12,14,18,0.85) 100%);}",
  ".d2-line-v{position:absolute;top:-155px;left:-0.5px;height:310px;width:1px;background:linear-gradient(180deg,rgba(12,14,18,0.85) 0%,rgba(12,14,18,0.85) 45%,transparent 45%,transparent 55%,rgba(12,14,18,0.85) 55%,rgba(12,14,18,0.85) 100%);}",
  ".d2-ticks-h{position:absolute;left:-96px;top:-4px;width:192px;height:9px;background:repeating-linear-gradient(90deg,rgba(12,14,18,0.8) 0 1.5px,transparent 1.5px 24px);}",
  ".d2-ticks-v{position:absolute;top:-96px;left:-4px;height:192px;width:9px;background:repeating-linear-gradient(180deg,rgba(12,14,18,0.8) 0 1.5px,transparent 1.5px 24px);}",
  ".d2-dot{position:absolute;left:-3.5px;top:-3.5px;width:7px;height:7px;border-radius:50%;background:#ff3b2f;box-shadow:0 0 8px rgba(255,59,47,0.95);}",
  ".d2-hitmarker{position:absolute;left:-14px;top:-14px;width:28px;height:28px;opacity:0;transition:opacity 0.14s ease;}",
  ".d2-hitmarker.show{opacity:1;}",
  ".d2-hitmarker.head svg{stroke:#ffd43b;filter:drop-shadow(0 0 6px rgba(255,212,59,0.95));}",
  ".d2-hitmarker.body svg{stroke:#ff4d4d;filter:drop-shadow(0 0 5px rgba(255,77,77,0.9));}",
  ".d2-shot-pip{position:absolute;width:16px;height:16px;margin-left:-8px;margin-top:-8px;border-radius:50%;border:2px solid #ffd43b;box-shadow:0 0 10px rgba(255,212,59,0.85);opacity:0;transition:opacity 0.2s ease;}",
  ".d2-shot-pip.show{opacity:0.95;}",
  ".d2-shot-pip.miss{border-color:#ff7b4a;box-shadow:0 0 8px rgba(255,123,74,0.85);}",
  ".d2-top-left{position:absolute;top:64px;left:12px;background:rgba(14,18,24,0.78);border:1px solid rgba(235,198,128,0.34);border-left:4px solid #e6a93c;border-radius:6px;padding:10px 16px;backdrop-filter:blur(6px);min-width:270px;box-shadow:0 8px 24px rgba(0,0,0,0.35);}",
  ".d2-round{font-size:11px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:#e6b65c;}",
  ".d2-sector{font-size:20px;font-weight:800;letter-spacing:0.03em;margin-top:2px;color:#fff8ea;}",
  ".d2-targets-row{display:flex;align-items:center;gap:8px;margin-top:7px;font-size:13px;font-weight:600;color:#d6cbb8;}",
  ".d2-pips{display:flex;gap:5px;}",
  ".d2-pip{width:11px;height:11px;border-radius:2px;background:#f59f00;box-shadow:0 0 6px rgba(245,159,0,0.65);}",
  ".d2-pip.dead{background:rgba(255,255,255,0.16);box-shadow:none;}",
  ".d2-killfeed{position:absolute;top:238px;right:24px;display:flex;flex-direction:column;gap:6px;align-items:flex-end;}",
  ".d2-kf-row{background:rgba(14,18,24,0.82);border:1px solid rgba(255,255,255,0.16);border-right:3px solid #e6a93c;border-radius:4px;padding:6px 12px;font-size:13px;font-weight:700;display:flex;align-items:center;gap:8px;box-shadow:0 4px 14px rgba(0,0,0,0.32);}",
  ".d2-kf-me{color:#66d9ff;}",
  ".d2-kf-awp{color:#e6b65c;font-family:monospace;font-size:12px;background:rgba(230,182,92,0.14);padding:1px 6px;border-radius:3px;}",
  ".d2-kf-hs{color:#ffd43b;font-size:14px;}",
  ".d2-kf-wb{color:#d99b66;font-size:11px;letter-spacing:0.05em;}",
  ".d2-kf-victim{color:#ff8787;}",
  ".d2-banner{position:absolute;left:50%;top:22%;transform:translate(-50%,-50%) scale(0.95);opacity:0;padding:10px 24px;border-radius:8px;background:rgba(14,18,24,0.86);border:1px solid rgba(255,212,59,0.55);font-size:24px;font-weight:900;letter-spacing:0.08em;text-transform:uppercase;color:#ffd43b;text-shadow:0 2px 12px rgba(0,0,0,0.65);transition:opacity 0.16s ease,transform 0.16s ease;white-space:nowrap;}",
  ".d2-banner.show{opacity:1;transform:translate(-50%,-50%) scale(1);}",
  ".d2-banner.clear{color:#74f29e;border-color:rgba(116,242,158,0.55);}",
  ".d2-banner.miss{color:#ff9b6a;border-color:rgba(255,155,106,0.45);font-size:18px;}",
  ".d2-bottom{position:absolute;left:16px;bottom:108px;display:flex;justify-content:flex-start;align-items:flex-end;gap:12px;}",
  ".d2-stats{display:flex;gap:12px;background:rgba(14,18,24,0.78);border:1px solid rgba(235,198,128,0.28);border-radius:6px;padding:9px 16px;backdrop-filter:blur(6px);}",
  ".d2-stat{display:flex;flex-direction:column;min-width:74px;}",
  ".d2-stat-lbl{font-size:10px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#b8ad99;}",
  ".d2-stat-val{font-size:20px;font-weight:800;color:#fff8ea;line-height:1.15;}",
  ".d2-stat-val.gold{color:#ffd43b;}",
  ".d2-controls-tip{background:rgba(14,18,24,0.72);border:1px solid rgba(255,255,255,0.14);border-radius:6px;padding:8px 14px;font-size:12px;font-weight:600;color:#d6cbb8;letter-spacing:0.02em;}",
  ".d2-autoaim-btn{margin-top:10px;pointer-events:auto;appearance:none;display:inline-flex;align-items:center;gap:8px;padding:7px 13px;border-radius:8px;border:1px solid rgba(255,255,255,0.2);background:rgba(18,22,28,0.88);color:#d6cbb8;font-size:12px;font-weight:800;letter-spacing:0.07em;text-transform:uppercase;cursor:pointer;transition:all 0.16s ease;}",
  ".d2-autoaim-btn:hover{border-color:rgba(255,212,59,0.65);color:#fff8ea;}",
  ".d2-autoaim-btn.on{background:linear-gradient(135deg,rgba(16,185,129,0.28),rgba(5,150,105,0.34));border-color:rgba(52,211,153,0.82);color:#a7f3d0;box-shadow:0 0 16px rgba(16,185,129,0.32);}",
  ".d2-autoaim-dot{width:8px;height:8px;border-radius:50%;background:#64748b;transition:all 0.16s ease;}",
  ".d2-autoaim-btn.on .d2-autoaim-dot{background:#34d399;box-shadow:0 0 8px #34d399;}",
].join('');

export class Dust2AwpMode implements GameMode {
  readonly id = "dust2-awp" as const;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.08, 380);

  private readonly ctx: ModeContext;
  private readonly aaa: AaaSceneHandle;
  private readonly atmosphere: AtmosphereHandle;
  private readonly fx = new AaaFxSystem(160);
  private readonly shake = new CameraShake();
  private readonly awp = new AwpRig();
  private readonly textures: Dust2TextureBundle | null;
  private readonly map: Dust2MapResult;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly sunTarget = new THREE.Object3D();
  private readonly raycaster = new THREE.Raycaster();

  private sectorBots: TacticalBot[][] = [];
  private currentBotsGroup = new THREE.Group();

  phase: Dust2Phase = "aiming";
  sectorIndex = 0;
  round = 1;
  score = 0;
  kills = 0;
  headshots = 0;
  wallbangs = 0;
  shotsFired = 0;
  hits = 0;
  streak = 0;
  bestStreak = 0;

  /** Optional Auto-aim assist: when ON, every golf swing locks onto an active target and guarantees a hit. */
  autoAim = false;

  /** GSPro click-to-aim scope zero in NDC (-0.78..0.78, -0.58..0.58). */
  aimOffsetX = 0;
  aimOffsetY = 0;
  private aimTargetX = 0;
  private aimTargetY = 0;

  private clearTimer = 0;
  private railTimer = 0;
  private railDuration = 2.1;
  private railCurve: THREE.CatmullRomCurve3 | null = null;
  private railFromLook = new THREE.Vector3();
  private railToLook = new THREE.Vector3();
  private railFromFov = 38;
  private railToFov = 38;

  private bannerTimer = 0;
  private hitmarkerTimer = 0;
  private shotPipTimer = 0;
  private readonly killFeed: KillFeedEntry[] = [];

  // Optional DOM HUD (only created in browser, null in headless Node tests)
  private hudRoot: HTMLDivElement | null = null;
  private unsubLocale: (() => void) | null = null;
  private unsubBallOffset: (() => void) | null = null;
  private lastBallOffsetNdcX = ballOffsetNdcX();
  private scopeEl: HTMLDivElement | null = null;
  private hitmarkerEl: HTMLDivElement | null = null;
  private shotPipEl: HTMLDivElement | null = null;
  private roundEl: HTMLDivElement | null = null;
  private sectorEl: HTMLDivElement | null = null;
  private targetsCountEl: HTMLSpanElement | null = null;
  private pipsEl: HTMLDivElement | null = null;
  private killFeedEl: HTMLDivElement | null = null;
  private bannerEl: HTMLDivElement | null = null;
  private scoreEl: HTMLDivElement | null = null;
  private hsEl: HTMLDivElement | null = null;
  private accEl: HTMLDivElement | null = null;
  private streakEl: HTMLDivElement | null = null;
  private autoAimBtn: HTMLButtonElement | null = null;

  constructor(ctx: ModeContext) {
    this.ctx = ctx;
    this.aaa = createAaaSceneHandle(this.scene, "desert-sun");
    this.scene.fog = new THREE.FogExp2(0xe2cba0, 0.0095);
    this.atmosphere = createAtmosphere(this.scene, "dust2-desert", { centerZ: -20 });

    // Warm sun-baked desert lighting + crisp shadows
    const hemi = new THREE.HemisphereLight(0xfff4dc, 0xb58f5e, 0.82);
    this.scene.add(hemi);

    this.sunLight = new THREE.DirectionalLight(0xfff1d4, 2.35);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 110;
    this.sunLight.shadow.camera.left = -28;
    this.sunLight.shadow.camera.right = 28;
    this.sunLight.shadow.camera.top = 28;
    this.sunLight.shadow.camera.bottom = -28;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunTarget);
    this.sunLight.target = this.sunTarget;

    // Subtle warm bounce fill from desert sand
    const fill = new THREE.DirectionalLight(0xf2c98a, 0.45);
    fill.position.set(-22, 14, -18);
    this.scene.add(fill);

    this.textures = createDust2Textures();
    this.map = buildDust2Map(this.textures);
    const desertHorizon = createHorizonCylinder({
      url: "/assets/arenas/dust2-desert-horizon.webp",
      radius: 165,
      height: 82,
      bottomY: 2,
      repeatX: 2,
      fallbackColor: 0xd9c29c,
      fog: false,
    });
    this.scene.add(desertHorizon);
    this.scene.add(this.map.group);
    this.scene.add(this.currentBotsGroup);
    this.scene.add(this.fx.group);
    this.scene.add(this.awp.worldFxGroup);

    // Mount 3D AWP viewmodel to camera
    this.camera.add(this.awp.viewGroup);
    this.scene.add(this.camera);

    // Build all 5 sectors' tactical bots
    this.sectorBots = this.map.sectors.map((sec) =>
      sec.bots.map((spec) => {
        const bot = new TacticalBot(spec);
        this.currentBotsGroup.add(bot.group);
        return bot;
      }),
    );

    try {
      if (typeof localStorage !== "undefined") {
        this.autoAim = localStorage.getItem("swingworld.dust2.autoAim") === "1";
      }
    } catch {
      // ignore storage errors
    }
    this.mountHud();
  }

  setAutoAim(enabled: boolean): void {
    this.autoAim = Boolean(enabled);
    try {
      if (typeof localStorage !== "undefined") {
        localStorage.setItem("swingworld.dust2.autoAim", this.autoAim ? "1" : "0");
      }
    } catch {
      // ignore storage errors
    }
    this.refreshHud();
  }

  toggleAutoAim(): boolean {
    this.setAutoAim(!this.autoAim);
    this.ctx.audio.ui();
    this.ctx.setHint(
      this.autoAim
        ? L("Auto-sikte PÅ — varje golfslag låser på mål och träffar!", "Auto-aim ON — every golf swing locks onto a target and hits!")
        : L("Auto-sikte AV — sikta med klick och träffa själv!", "Auto-aim OFF — click to aim manually!"),
    );
    return this.autoAim;
  }

  /** Auto-träff whiff gate: only near-zero taps or shanks far outside the 4x3 m screen (~±30° at 3.4 m) miss. */
  static isAutoAimWhiff(event: ShotEvent): boolean {
    if (!(event.speed > 0.03)) return true; // near-zero tap / sensor noise
    if (Math.abs(event.direction ?? 0) > 1.15) return true; // >~66°, far outside the screen
    return false;
  }

  /** Picks the best alive target in the current sector and computes its projected NDC coordinates. */
  private pickAutoAimTarget(): { bot: TacticalBot; ndcX: number; ndcY: number; isHeadshot: boolean } | null {
    const alive = this.getActiveBots().filter((b) => b.alive);
    if (alive.length === 0) return null;

    applyBallOffsetToCamera(this.camera);
    this.camera.updateMatrixWorld(true);
    let best: { bot: TacticalBot; ndcX: number; ndcY: number; isHeadshot: boolean; distSq: number } | null = null;
    for (const bot of alive) {
      bot.group.updateMatrixWorld(true);
      const worldPt = bot.getHeadWorldPos();
      const proj = worldPt.clone().project(this.camera);
      const ndcX = clamp(proj.x, -0.92, 0.92);
      const ndcY = clamp(proj.y, -0.82, 0.82);
      const dx = ndcX - this.aimOffsetX;
      const dy = ndcY - this.aimOffsetY;
      // Prefer bots that are actually visible/peeking and in front of the camera
      const hiddenPenalty = (proj.z > 1 ? 50 : 0) + (bot.getPeekFactor() < 0.25 ? 4 : 0);
      const distSq = dx * dx + dy * dy + hiddenPenalty;
      if (!best || distSq < best.distSq) {
        best = { bot, ndcX, ndcY, isHeadshot: true, distSq };
      }
    }
    return best ? { bot: best.bot, ndcX: best.ndcX, ndcY: best.ndcY, isHeadshot: best.isHeadshot } : null;
  }

  getSectorCount(): number {
    return this.map.sectors.length;
  }

  getCurrentSector(): Dust2SectorSpec {
    return this.map.sectors[this.sectorIndex];
  }

  getActiveBots(): TacticalBot[] {
    return this.sectorBots[this.sectorIndex] ?? [];
  }

  getAliveCount(): number {
    let n = 0;
    for (const b of this.getActiveBots()) if (b.alive) n++;
    return n;
  }

  start(): void {
    this.aaa.ensure(this.ctx.renderer);
    this.restart();
  }

  restart(): void {
    this.round = 1;
    this.score = 0;
    this.kills = 0;
    this.headshots = 0;
    this.wallbangs = 0;
    this.shotsFired = 0;
    this.hits = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.killFeed.length = 0;
    this.jumpToSector(0);
    this.showBanner(L("DUST 2 AWP · REDO!", "DUST 2 AWP · READY!"), "clear", 1.8);
    this.ctx.showResults(false);
    this.ctx.showStats(null);
    this.ctx.setChoice(null);
    this.ctx.setHint(L("Sikta med klick, skjut golfbollen för AWP-skott!", "Click to aim, hit the golf ball to fire AWP!"));
  }

  /** Immediately snap camera & active targets to a sector (used on start, restart, and tests). */
  jumpToSector(index: number): void {
    this.sectorIndex = ((index % this.map.sectors.length) + this.map.sectors.length) % this.map.sectors.length;
    this.phase = "aiming";
    this.clearTimer = 0;
    this.railTimer = 0;
    this.railCurve = null;
    const centerNdcX = ballOffsetNdcX();
    this.lastBallOffsetNdcX = centerNdcX;
    this.aimOffsetX = centerNdcX;
    this.aimOffsetY = 0;
    this.aimTargetX = centerNdcX;
    this.aimTargetY = 0;

    const sec = this.getCurrentSector();
    this.camera.fov = sec.fov;
    this.camera.updateProjectionMatrix();
    this.camera.position.copy(sec.cameraPos);
    this.camera.lookAt(sec.lookTarget);
    this.scene.updateMatrixWorld(true);
    this.updateSunForSector(sec);

    const speedMult = 1 + (this.round - 1) * 0.22;
    for (let i = 0; i < this.sectorBots.length; i++) {
      const active = i === this.sectorIndex;
      for (const bot of this.sectorBots[i]) {
        if (active) {
          bot.reset(speedMult);
        } else {
          bot.group.visible = false;
        }
      }
    }
    this.awp.setMoveBob(0);
    this.refreshHud();
  }

  gates(): { ready: boolean; shot: boolean } {
    const ready = this.phase === "aiming";
    return { ready, shot: ready };
  }

  onBallReady(_event: BallReadyEvent): void {
    if (this.phase === "aiming") {
      this.ctx.setHint(L("Boll redo · Slå för att avlossa AWP!", "Ball ready · Swing to fire AWP!"));
    }
  }

  onImpact(_event: ShotImpactEvent): void {
    // Sound triggered directly on AWP shot in fireAtNdc
  }

  /** GSPro-style click-to-aim (plain click) + Shift+Click debug AWP shot. */
  onCanvasPointer(event: PointerEvent): boolean {
    const target = event.target as HTMLElement | null;
    if (target && target.closest("[data-d2-autoaim]")) return false;
    if (this.phase !== "aiming") return true;
    const canvas = this.ctx.renderer?.domElement;
    const rect = canvas?.getBoundingClientRect?.() ?? {
      left: 0,
      top: 0,
      width: typeof window !== "undefined" ? window.innerWidth : 1920,
      height: typeof window !== "undefined" ? window.innerHeight : 1080,
    };
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    const ndcX = clamp(((event.clientX - rect.left) / w) * 2 - 1, -0.95, 0.95);
    const ndcY = clamp(-(((event.clientY - rect.top) / h) * 2 - 1), -0.85, 0.85);

    if (event.shiftKey) {
      // Shift+Click: instant debug/test AWP shot at clicked screen coordinate
      this.fireAtNdc(ndcX, ndcY);
      return true;
    }

    // Plain click: GSPro-style scope zeroing without firing
    this.aimTargetX = clamp(ndcX, -0.78, 0.78);
    this.aimTargetY = clamp(ndcY, -0.58, 0.58);
    this.ctx.audio.ui();
    this.ctx.setHint(L("Sikte inriktat · Slå golfbollen för att skjuta AWP!", "Scope locked · Hit the golf ball to fire AWP!"));
    return true;
  }

  /** Real golf simulator shot maps horizontal direction + launch angle to AWP bullet impact. */
  onShot(event: ShotEvent): void {
    if (this.phase !== "aiming") return;

    if (this.autoAim) {
      // Auto-träff: ultra-forgiving. Anything that reaches the impact screen (even soft kids' chips,
      // toe/heel shots, tops and skies) snaps to the nearest live enemy. Only true whiffs miss.
      const lock = Dust2AwpMode.isAutoAimWhiff(event) ? null : this.pickAutoAimTarget();
      if (lock) {
        this.aimOffsetX = clamp(lock.ndcX, -0.78, 0.78);
        this.aimOffsetY = clamp(lock.ndcY, -0.58, 0.58);
        this.aimTargetX = this.aimOffsetX;
        this.aimTargetY = this.aimOffsetY;
        this.fireAtNdc(lock.ndcX, lock.ndcY, event, lock.bot);
        return;
      }
    }

    // Horizontal: event.direction in radians (neg = left, pos = right)
    const horizOffset = event.direction * 2.1;

    // Vertical: use measured launchAngle (neutral ~0.21 rad = 12 deg) or loft (neutral ~0.32)
    let vertOffset: number;
    if (event.launchAngle !== undefined) {
      vertOffset = (event.launchAngle - 0.21) * 2.2;
    } else {
      vertOffset = (event.loft - 0.32) * 0.95;
    }
    // Slight drop on very soft chips/rolls
    if (event.speed < 0.25) {
      vertOffset -= (0.25 - event.speed) * 0.6;
    }

    const ndcX = clamp(this.aimOffsetX + horizOffset, -0.95, 0.95);
    const ndcY = clamp(this.aimOffsetY + vertOffset, -0.85, 0.85);
    this.fireAtNdc(ndcX, ndcY, event);
  }

  /** Fires the AWP at the exact NDC coordinate, resolves headshot/body/wallbang/miss, and updates HUD. */
  fireAtNdc(ndcX: number, ndcY: number, shotEvent?: ShotEvent, guaranteedTarget?: TacticalBot): ShotOutcome {
    const sec = this.getCurrentSector();
    this.scene.updateMatrixWorld(true);
    this.shotsFired += 1;

    applyBallOffsetToCamera(this.camera);
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    const ray = this.raycaster.ray;

    // Check if ray passes through a wallbangable wooden door edge
    let wallbangDist = Infinity;
    const wbHitPt = new THREE.Vector3();
    for (const box of sec.wallbangBoxes) {
      if (ray.intersectBox(box, wbHitPt)) {
        const d = wbHitPt.distanceTo(ray.origin);
        if (d < wallbangDist) wallbangDist = d;
      }
    }

    // Check alive bots in current sector (prioritize headshots!)
    let hitBot: TacticalBot | null = null;
    let isHeadshot = false;
    let bestBotDist = Infinity;
    let bestPoint = new THREE.Vector3();

    for (const bot of this.getActiveBots()) {
      if (!bot.alive) continue;
      bot.group.updateMatrixWorld(true);
      const headHits = this.raycaster.intersectObject(bot.headHitMesh, false);
      if (headHits.length > 0 && headHits[0].distance < bestBotDist) {
        bestBotDist = headHits[0].distance;
        hitBot = bot;
        isHeadshot = true;
        bestPoint.copy(headHits[0].point);
        continue;
      }
      const bodyHits = this.raycaster.intersectObject(bot.bodyHitMesh, false);
      if (bodyHits.length > 0 && bodyHits[0].distance < bestBotDist) {
        bestBotDist = bodyHits[0].distance;
        hitBot = bot;
        isHeadshot = false;
        bestPoint.copy(bodyHits[0].point);
      }
    }

    // Check solid map colliders for wall/crate occlusion or miss point
    const wallHits = this.raycaster.intersectObjects(sec.colliders, false);
    const nearestWallDist = wallHits.length > 0 ? wallHits[0].distance : Infinity;
    const wallbang = wallbangDist < bestBotDist && wallbangDist < Infinity;

    // If a non-wallbang solid wall is strictly closer than the bot, it blocks the shot
    if (hitBot && !wallbang && nearestWallDist + 0.15 < bestBotDist) {
      hitBot = null;
      isHeadshot = false;
    }
    if (!hitBot && isKidsMode()) {
      const forgiveRadius = 0.12 * getProfileForgiveness().hitRadiusScale;
      let bestNdcDist = forgiveRadius;
      for (const bot of this.getActiveBots()) {
        if (!bot.alive) continue;
        bot.group.updateMatrixWorld(true);
        const headPos = bot.getHeadWorldPos();
        const headProj = headPos.clone().project(this.camera);
        const headDist = Math.hypot(headProj.x - ndcX, headProj.y - ndcY);
        const bodyPos = headPos.clone();
        bodyPos.y -= 0.45;
        const bodyProj = bodyPos.clone().project(this.camera);
        const bodyDist = Math.hypot(bodyProj.x - ndcX, bodyProj.y - ndcY);
        const d = Math.min(headDist, bodyDist);
        if (d < bestNdcDist) {
          bestNdcDist = d;
          hitBot = bot;
          isHeadshot = headDist <= bodyDist * 1.05;
          bestPoint.copy(isHeadshot ? headPos : bodyPos);
        }
      }
    }
    // Auto-aim guarantee: if a locked target was provided and partially occluded mid-peek, still land a clean hit
    if (!hitBot && guaranteedTarget && guaranteedTarget.alive) {
      hitBot = guaranteedTarget;
      isHeadshot = true;
      bestPoint.copy(guaranteedTarget.getHeadWorldPos());
    }

    // Determine final 3D impact point
    let impactPoint: THREE.Vector3;
    if (hitBot) {
      impactPoint = bestPoint;
    } else if (wallHits.length > 0) {
      impactPoint = wallHits[0].point.clone();
    } else {
      impactPoint = ray.origin.clone().addScaledVector(ray.direction, 45);
    }

    // Trigger AWP 3D recoil, tracer, camera shake & sound!
    this.awp.triggerFire(impactPoint, Boolean(hitBot));
    this.shake.kick(0.58);
    this.ctx.audio.explode();
    this.showShotPip(ndcX, ndcY, Boolean(hitBot));

    let points = 0;
    let victimName: string | null = null;

    if (hitBot) {
      hitBot.kill(isHeadshot);
      victimName = hitBot.name;
      this.hits += 1;
      this.kills += 1;
      this.streak += 1;
      if (this.streak > this.bestStreak) this.bestStreak = this.streak;

      const roundMult = this.round;
      points = (isHeadshot ? 300 : 100) * roundMult;
      if (wallbang) {
        points += 150 * roundMult;
        this.wallbangs += 1;
      }
      if (isHeadshot) this.headshots += 1;
      this.score += points;

      // Impact FX & audio
      if (isHeadshot) {
        this.fx.burstSparks(impactPoint, 0xffd43b, 30);
        this.fx.spawnShockwave(impactPoint, 0xffd43b, 1.4, true);
        this.ctx.audio.gold();
      } else {
        this.fx.burstSparks(impactPoint, 0xff6b4a, 20);
        this.ctx.audio.blockHit();
      }
      if (wallbang) {
        this.fx.burstTurfDivots(ray.origin.clone().addScaledVector(ray.direction, wallbangDist), 12);
      }

      this.killFeed.unshift({
        victim: hitBot.name,
        headshot: isHeadshot,
        wallbang,
        points,
        ttl: 4.8,
      });
      if (this.killFeed.length > 5) this.killFeed.pop();

      const label = wallbang
        ? (isHeadshot ? "WALLBANG HEADSHOT! +" : "WALLBANG! +") + points
        : (isHeadshot ? "HEADSHOT! +" : L("ELIMINERAD! +", "ELIMINATED! +")) + points;
      this.showBanner(label, "hit", 1.35);
      this.showHitmarker(isHeadshot ? "head" : "body");

      // Check if sector is cleared!
      if (this.getAliveCount() === 0) {
        this.onSectorCleared();
      }
    } else {
      // Missed shot: sandstone dust puff + directional feedback so player can adjust!
      this.streak = 0;
      this.fx.burstSparks(impactPoint, 0xd9be94, 14);
      this.fx.emitSteam(impactPoint, 0xdec49a, 4);
      this.ctx.audio.post();

      const dx = ndcX - this.aimOffsetX;
      const dy = ndcY - this.aimOffsetY;
      const dirs: string[] = [];
      if (dx < -0.08) dirs.push(L("Vänster", "Left"));
      else if (dx > 0.08) dirs.push(L("Höger", "Right"));
      if (dy > 0.08) dirs.push(L("Hög", "High"));
      else if (dy < -0.08) dirs.push(L("Låg", "Low"));
      const missMsg = dirs.length > 0 ? "MISS · " + dirs.join(" / ") : L("MISS · Justera sikte", "MISS · Adjust aim");
      this.showBanner(missMsg, "miss", 1.05);
    }

    if (shotEvent) {
      const speedMs = shotEvent.ballSpeedMs ?? 20 + shotEvent.speed * 42;
      const launchDeg = shotEvent.launchAngle !== undefined
        ? (shotEvent.launchAngle * 180) / Math.PI
        : 6 + shotEvent.loft * 20;
      this.ctx.showStats({
        shotLabel: hitBot ? (isHeadshot ? "HEADSHOT" : L("AWP TRÄFF", "AWP HIT")) : "AWP MISS",
        measured: shotEvent.ballSpeedMs !== undefined,
        distanceM: Math.round(impactPoint.distanceTo(this.camera.position)),
        ballSpeedMs: speedMs,
        launchAngleDeg: launchDeg,
        scoreLabel: L("Poäng", "Score"),
        scoreValue: String(this.score),
      });
    }

    this.refreshHud();
    return {
      hit: Boolean(hitBot),
      headshot: isHeadshot,
      wallbang,
      victimName,
      points,
      ndcX,
      ndcY,
      impactPoint,
    };
  }

  private onSectorCleared(): void {
    this.phase = "sector-clear";
    this.clearTimer = 1.55;
    this.ctx.audio.cheer();

    const nextIdx = (this.sectorIndex + 1) % this.map.sectors.length;
    const isRoundEnd = nextIdx === 0;
    const nextSec = this.map.sectors[nextIdx];
    if (isRoundEnd) {
      this.showBanner(
        L("RUNDA ", "ROUND ") + this.round + L(" KLAR! → RUNDA ", " CLEAR! → ROUND ") + (this.round + 1),
        "clear",
        1.7,
      );
      this.ctx.setHint(L("Runda klar! Förflyttar till nästa runda…", "Round cleared! Moving to next round…"));
    } else {
      this.showBanner(L("SEKTOR RENSAD! → ", "SECTOR CLEARED! → ") + nextSec.name, "clear", 1.55);
      this.ctx.setHint(L("Sektor rensad! Rycker fram till ", "Sector cleared! Advancing to ") + nextSec.name + "…");
    }
  }

  private beginRailTransition(): void {
    const prevSec = this.getCurrentSector();
    const nextIdx = (this.sectorIndex + 1) % this.map.sectors.length;
    if (nextIdx === 0) {
      this.round += 1;
    }
    this.sectorIndex = nextIdx;
    const nextSec = this.getCurrentSector();

    const pts: THREE.Vector3[] = [prevSec.cameraPos.clone()];
    if (nextIdx === 0) {
      // Sweeping arc back to T-Spawn Mid Double Doors for the new round
      pts.push(new THREE.Vector3(120, 6.5, 28));
      pts.push(new THREE.Vector3(45, 5.5, 26));
      pts.push(nextSec.cameraPos.clone());
      this.railDuration = 2.4;
    } else {
      for (const wp of nextSec.railApproach) pts.push(wp.clone());
      this.railDuration = 2.0;
    }

    this.railCurve = new THREE.CatmullRomCurve3(pts);
    this.railFromLook.copy(prevSec.lookTarget);
    this.railToLook.copy(nextSec.lookTarget);
    this.railFromFov = this.camera.fov;
    this.railToFov = nextSec.fov;
    this.railTimer = 0;
    this.phase = "rail-moving";
    this.lastBallOffsetNdcX = ballOffsetNdcX();
    this.aimTargetX = this.lastBallOffsetNdcX;
    this.aimTargetY = 0;

    // Pre-spawn next sector bots so they are already peeking as you arrive!
    const speedMult = 1 + (this.round - 1) * 0.22;
    for (const bot of this.getActiveBots()) {
      bot.reset(speedMult);
    }
    this.awp.setMoveBob(1);
    this.refreshHud();
  }

  update(dt: number): void {
    const safeDt = Math.min(dt, 0.05);

    // Smooth GSPro scope zero interpolation
    this.aimOffsetX = damp(this.aimOffsetX, this.aimTargetX, 14, safeDt);
    this.aimOffsetY = damp(this.aimOffsetY, this.aimTargetY, 14, safeDt);

    // Update active bots
    for (const bot of this.getActiveBots()) {
      bot.update(safeDt);
    }

    // Update sector-clear delay & smooth rail movement
    if (this.phase === "sector-clear") {
      this.clearTimer -= safeDt;
      if (this.clearTimer <= 0) {
        this.beginRailTransition();
      }
    } else if (this.phase === "rail-moving" && this.railCurve) {
      this.railTimer += safeDt;
      const rawT = clamp(this.railTimer / this.railDuration, 0, 1);
      // Smoothstep easing
      const t = rawT * rawT * (3 - 2 * rawT);
      const pos = this.railCurve.getPoint(t);
      // Tactical footstep head-bob during rail advance
      const bob = Math.sin(rawT * Math.PI * 10) * 0.075 * Math.sin(rawT * Math.PI);
      this.camera.position.set(pos.x, pos.y + bob, pos.z);
      const look = new THREE.Vector3().lerpVectors(this.railFromLook, this.railToLook, t);
      this.camera.lookAt(look);
      this.camera.fov = this.railFromFov + (this.railToFov - this.railFromFov) * t;
      this.camera.updateProjectionMatrix();

      if (rawT >= 1) {
        this.phase = "aiming";
        this.railCurve = null;
        this.awp.setMoveBob(0);
        const sec = this.getCurrentSector();
        this.camera.position.copy(sec.cameraPos);
        this.camera.lookAt(sec.lookTarget);
        this.updateSunForSector(sec);
        // Hide previous sector bots
        for (let i = 0; i < this.sectorBots.length; i++) {
          if (i !== this.sectorIndex) {
            for (const b of this.sectorBots[i]) b.group.visible = false;
          }
        }
        this.ctx.setHint(sec.name + L(" · Sikta med klick, slå bollen för AWP!", " · Click to aim, hit ball to fire AWP!"));
        this.refreshHud();
      }
    } else {
      // Apply subtle camera shake while locked at sniper vantage point
      const sec = this.getCurrentSector();
      const shakeOff = this.shake.update(safeDt);
      this.camera.position.copy(sec.cameraPos).add(shakeOff);
      this.camera.lookAt(sec.lookTarget);
    }

    this.awp.update(safeDt, this.aimOffsetX, this.aimOffsetY);
    this.fx.update(safeDt);
    this.atmosphere.update(safeDt);

    // Update HUD timers
    if (this.bannerTimer > 0) {
      this.bannerTimer -= safeDt;
      if (this.bannerTimer <= 0 && this.bannerEl) this.bannerEl.classList.remove("show");
    }
    if (this.hitmarkerTimer > 0) {
      this.hitmarkerTimer -= safeDt;
      if (this.hitmarkerTimer <= 0 && this.hitmarkerEl) this.hitmarkerEl.classList.remove("show");
    }
    if (this.shotPipTimer > 0) {
      this.shotPipTimer -= safeDt;
      if (this.shotPipTimer <= 0 && this.shotPipEl) this.shotPipEl.classList.remove("show");
    }

    let kfChanged = false;
    for (let i = this.killFeed.length - 1; i >= 0; i--) {
      this.killFeed[i].ttl -= safeDt;
      if (this.killFeed[i].ttl <= 0) {
        this.killFeed.splice(i, 1);
        kfChanged = true;
      }
    }
    if (kfChanged) this.renderKillFeed();

    // Move AWP scope reticle smoothly to aimOffset
    if (this.scopeEl) {
      const leftPct = (this.aimOffsetX * 0.5 + 0.5) * 100;
      const topPct = (-this.aimOffsetY * 0.5 + 0.5) * 100;
      this.scopeEl.style.left = leftPct.toFixed(2) + "%";
      this.scopeEl.style.top = topPct.toFixed(2) + "%";
      this.scopeEl.style.opacity = this.phase === "rail-moving" ? "0.28" : "1";
    }
  }

  render(renderer: THREE.WebGLRenderer): void {
    this.aaa.ensure(renderer);
    renderer.render(this.scene, this.camera);
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  private updateSunForSector(sec: Dust2SectorSpec): void {
    const cx = sec.cameraPos.x;
    this.sunTarget.position.set(cx, 0, -6);
    this.sunLight.position.set(cx + 26, 46, 22);
    this.sunTarget.updateMatrixWorld();
  }

  private mountHud(): void {
    if (typeof document === "undefined") return;
    const root = document.createElement("div");
    root.className = "d2-hud";
    const style = document.createElement("style");
    style.textContent = HUD_STYLE;
    root.appendChild(style);

    root.innerHTML += [
      '<div class="d2-vignette"></div>',
      '<div class="d2-scope" data-d2-scope>',
      '  <div class="d2-scope-ring"></div>',
      '  <div class="d2-line-h"></div>',
      '  <div class="d2-line-v"></div>',
      '  <div class="d2-ticks-h"></div>',
      '  <div class="d2-ticks-v"></div>',
      '  <div class="d2-dot"></div>',
      '  <div class="d2-hitmarker" data-d2-hm><svg viewBox="0 0 28 28" width="28" height="28" fill="none" stroke-width="2.5" stroke-linecap="round"><line x1="3" y1="3" x2="10" y2="10"/><line x1="25" y1="3" x2="18" y2="10"/><line x1="3" y1="25" x2="10" y2="18"/><line x1="25" y1="25" x2="18" y2="18"/></svg></div>',
      '</div>',
      '<div class="d2-shot-pip" data-d2-pip></div>',
      '<div class="d2-top-left">',
      '  <div class="d2-round" data-d2-round>RUNDA 1 · 1/5</div>',
      '  <div class="d2-sector" data-d2-sector>Mid Double Doors</div>',
      '  <div class="d2-targets-row"><span><span data-d2-tlabel>' + L("MÅL KVAR:", "TARGETS LEFT:") + '</span> <strong data-d2-tcount>3</strong></span><div class="d2-pips" data-d2-pips></div></div>',
      '  <button type="button" class="d2-autoaim-btn" data-d2-autoaim><span class="d2-autoaim-dot"></span><span data-d2-autoaim-lbl>' + t("dust2.autoAimOff") + '</span></button>',
      '</div>',
      '<div class="d2-killfeed" data-d2-kf></div>',
      '<div class="d2-banner" data-d2-banner></div>',
      '<div class="d2-bottom">',
      '  <div class="d2-stats">',
      '    <div class="d2-stat"><span class="d2-stat-lbl" data-d2-lbl-score>' + L("Poäng", "Score") + '</span><span class="d2-stat-val gold" data-d2-score>0</span></div>',
      '    <div class="d2-stat"><span class="d2-stat-lbl">Headshots</span><span class="d2-stat-val" data-d2-hs>0</span></div>',
      '    <div class="d2-stat"><span class="d2-stat-lbl" data-d2-lbl-acc>' + L("Träff %", "Acc %") + '</span><span class="d2-stat-val" data-d2-acc>100%</span></div>',
      '    <div class="d2-stat"><span class="d2-stat-lbl" data-d2-lbl-streak>' + L("Svit", "Streak") + '</span><span class="d2-stat-val" data-d2-streak>0</span></div>',
      '  </div>',
      '  <div class="d2-controls-tip" data-d2-tip>' + L("Klicka: sikta · Shift+klick: testskott · Golfslag: avlossa AWP", "Click: aim · Shift+click: test shot · Golf swing: fire AWP") + '</div>',
      '</div>',
    ].join("");

    document.body.appendChild(root);
    this.hudRoot = root;
    this.scopeEl = root.querySelector("[data-d2-scope]");
    this.hitmarkerEl = root.querySelector("[data-d2-hm]");
    this.shotPipEl = root.querySelector("[data-d2-pip]");
    this.roundEl = root.querySelector("[data-d2-round]");
    this.sectorEl = root.querySelector("[data-d2-sector]");
    this.targetsCountEl = root.querySelector("[data-d2-tcount]");
    this.pipsEl = root.querySelector("[data-d2-pips]");
    this.killFeedEl = root.querySelector("[data-d2-kf]");
    this.bannerEl = root.querySelector("[data-d2-banner]");
    this.scoreEl = root.querySelector("[data-d2-score]");
    this.hsEl = root.querySelector("[data-d2-hs]");
    this.accEl = root.querySelector("[data-d2-acc]");
    this.streakEl = root.querySelector("[data-d2-streak]");
    this.autoAimBtn = root.querySelector("[data-d2-autoaim]");
    root.querySelector(".d2-top-left")?.addEventListener("pointerdown", (e) => e.stopPropagation());
    this.autoAimBtn?.addEventListener("pointerdown", (e) => e.stopPropagation());
    this.autoAimBtn?.addEventListener("click", (e) => {
      e.stopPropagation();
      this.toggleAutoAim();
    });
    this.unsubLocale = onLocaleChange(() => this.refreshHud());
    this.unsubBallOffset = onBallOffsetChange(() => {
      const nextNdc = ballOffsetNdcX();
      const delta = nextNdc - this.lastBallOffsetNdcX;
      this.lastBallOffsetNdcX = nextNdc;
      this.aimOffsetX = clamp(this.aimOffsetX + delta, -0.78, 0.78);
      this.aimTargetX = clamp(this.aimTargetX + delta, -0.78, 0.78);
    });
  }

  private showBanner(text: string, kind: "hit" | "clear" | "miss", durationSec: number): void {
    this.bannerTimer = durationSec;
    if (!this.bannerEl) return;
    this.bannerEl.textContent = text;
    this.bannerEl.className = "d2-banner show" + (kind === "clear" ? " clear" : kind === "miss" ? " miss" : "");
  }

  private showHitmarker(kind: "head" | "body"): void {
    this.hitmarkerTimer = 0.28;
    if (!this.hitmarkerEl) return;
    this.hitmarkerEl.className = "d2-hitmarker show " + kind;
  }

  private showShotPip(ndcX: number, ndcY: number, isHit: boolean): void {
    this.shotPipTimer = 1.35;
    if (!this.shotPipEl) return;
    const leftPct = (ndcX * 0.5 + 0.5) * 100;
    const topPct = (-ndcY * 0.5 + 0.5) * 100;
    this.shotPipEl.style.left = leftPct.toFixed(2) + "%";
    this.shotPipEl.style.top = topPct.toFixed(2) + "%";
    this.shotPipEl.className = "d2-shot-pip show" + (isHit ? "" : " miss");
  }

  private renderKillFeed(): void {
    if (!this.killFeedEl) return;
    this.killFeedEl.innerHTML = this.killFeed
      .map((entry) => {
        const hs = entry.headshot ? '<span class="d2-kf-hs">⌖</span>' : "";
        const wb = entry.wallbang ? '<span class="d2-kf-wb">WALLBANG</span>' : "";
        return '<div class="d2-kf-row"><span class="d2-kf-me">Du</span><span class="d2-kf-awp">[AWP]</span>' + wb + hs + '<span class="d2-kf-victim">' + entry.victim + "</span></div>";
      })
      .join("");
  }

  private refreshHud(): void {
    if (!this.hudRoot) return;
    const sec = this.getCurrentSector();
    const bots = this.getActiveBots();
    const alive = this.getAliveCount();
    if (this.roundEl) {
      this.roundEl.textContent = L("RUNDA ", "ROUND ") + this.round + " · " + (this.sectorIndex + 1) + "/" + this.map.sectors.length + " · " + sec.callout;
    const tLabel = this.hudRoot?.querySelector("[data-d2-tlabel]");
    if (tLabel) tLabel.textContent = L("MÅL KVAR:", "TARGETS LEFT:");
    const lScore = this.hudRoot?.querySelector("[data-d2-lbl-score]");
    if (lScore) lScore.textContent = L("Poäng", "Score");
    const lAcc = this.hudRoot?.querySelector("[data-d2-lbl-acc]");
    if (lAcc) lAcc.textContent = L("Träff %", "Acc %");
    const lStreak = this.hudRoot?.querySelector("[data-d2-lbl-streak]");
    if (lStreak) lStreak.textContent = L("Svit", "Streak");
    const tip = this.hudRoot?.querySelector("[data-d2-tip]");
    if (tip) tip.textContent = L("Klicka: sikta · Shift+klick: testskott · Golfslag: avlossa AWP", "Click: aim · Shift+click: test shot · Golf swing: fire AWP");
    }
    if (this.sectorEl) this.sectorEl.textContent = sec.name;
    if (this.targetsCountEl) this.targetsCountEl.textContent = String(alive);
    if (this.pipsEl) {
      this.pipsEl.innerHTML = bots
        .map((b) => '<span class="d2-pip' + (b.alive ? "" : " dead") + '"></span>')
        .join("");
    }
    if (this.scoreEl) this.scoreEl.textContent = String(this.score);
    if (this.hsEl) this.hsEl.textContent = String(this.headshots);
    if (this.accEl) {
      const pct = this.shotsFired > 0 ? Math.round((this.hits / this.shotsFired) * 100) : 100;
      this.accEl.textContent = pct + "%";
    }
    if (this.streakEl) this.streakEl.textContent = String(this.streak);
    if (this.autoAimBtn) {
      this.autoAimBtn.classList.toggle("on", this.autoAim);
      const lbl = this.autoAimBtn.querySelector("[data-d2-autoaim-lbl]");
      if (lbl) lbl.textContent = this.autoAim ? t("dust2.autoAimOn") : t("dust2.autoAimOff");
    }
    this.renderKillFeed();
  }

  dispose(): void {
    this.atmosphere.dispose();
    this.unsubLocale?.();
    this.unsubLocale = null;
    this.unsubBallOffset?.();
    this.unsubBallOffset = null;
    if (this.hudRoot) {
      this.hudRoot.remove();
      this.hudRoot = null;
    }
    for (const group of this.sectorBots) {
      for (const bot of group) bot.dispose();
    }
    this.awp.dispose();
    this.fx.dispose();
    this.map.dispose();
    this.textures?.dispose();
    this.aaa.dispose();
  }
}
