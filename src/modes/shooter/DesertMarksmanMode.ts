import * as THREE from "three";
import { L, onLocaleChange, t } from "../../i18n/index";
import type { BallReadyEvent, ShotEvent, ShotImpactEvent } from "../../core/events";
import { clamp, damp } from "../../core/events";
import { applyBallOffsetToCamera, ballOffsetNdcX, onBallOffsetChange } from "../../core/ballOffset";
import { getProfileForgiveness, isKidsMode } from "../../core/playerProfile";
import { createAtmosphere, type AtmosphereHandle } from "../../core/atmosphere";
import { AaaFxSystem, CameraShake, createAaaSceneHandle, type AaaSceneHandle } from "../shared/aaaVisuals";
import type { GameMode, ModeContext } from "../types";
import { SpyglassRig } from "./spyglassRig";
import { createHorizonCylinder } from "../arena/proArenaAssets";
import { buildDesertMap, type DesertMap, type DesertPlace } from "./desertMap";
import { TinFox } from "./tinFox";
import { kidsResult } from "../../ui/kidsResult";

export type DesertPhase = "aiming" | "place-clear" | "rail-moving";

export type ShotOutcome = {
  hit: boolean;
  headHit: boolean;
  cloth: boolean;
  victimName: string | null;
  points: number;
  ndcX: number;
  ndcY: number;
  impactPoint: THREE.Vector3;
};

const HUD_STYLE = [
  ".dm-hud{position:fixed;inset:0;pointer-events:none;z-index:12;font-family:system-ui,-apple-system,sans-serif;color:#3a2a22;user-select:none;}",
  // the sight: a brass ring with four little arrows, open in the middle
  ".dm-sight{position:absolute;width:0;height:0;left:50%;top:50%;}",
  ".dm-sight svg{position:absolute;left:-110px;top:-110px;filter:drop-shadow(0 2px 3px rgba(60,30,0,.45));}",
  ".dm-sight.found svg{animation:dm-pop .3s ease;}",
  "@keyframes dm-pop{40%{transform:scale(1.16);}}",
  ".dm-mark{position:absolute;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;border:4px solid #fff;background:#f2a01c;opacity:0;transition:opacity .2s;}",
  ".dm-mark.show{opacity:1;}",
  ".dm-mark.miss{background:#a07a5a;}",
  ".dm-card{position:absolute;top:84px;left:16px;background:rgba(255,247,230,.94);border-radius:22px;padding:14px 20px;box-shadow:0 6px 20px rgba(70,40,10,.3);}",
  ".dm-place{font-size:24px;font-weight:900;color:#b0452c;}",
  ".dm-note{font-size:14px;font-weight:600;color:#7a5a44;}",
  ".dm-foxes{display:flex;gap:7px;margin:9px 0 11px;}",
  ".dm-foxes svg{width:32px;height:32px;}",
  ".dm-foxes .gone{opacity:.25;filter:grayscale(1);}",
  ".dm-numbers{display:flex;gap:18px;font-size:14px;font-weight:700;}",
  ".dm-numbers b{font-size:19px;color:#0f7f82;}",
  ".dm-help{margin-top:11px;pointer-events:auto;border:none;border-radius:999px;padding:9px 16px;background:#e8d8bc;color:#3a2a22;font-size:14px;font-weight:800;cursor:pointer;}",
  ".dm-help.on{background:#1f9a9a;color:#fff;}",
  ".dm-banner{position:absolute;left:50%;top:21%;transform:translate(-50%,-50%) scale(.9);opacity:0;padding:11px 28px;border-radius:999px;background:rgba(255,247,230,.95);font-size:27px;font-weight:900;color:#b0452c;transition:opacity .16s,transform .16s;white-space:nowrap;box-shadow:0 6px 20px rgba(70,40,10,.3);}",
  ".dm-banner.show{opacity:1;transform:translate(-50%,-50%) scale(1);}",
  ".dm-banner.clear{color:#0f7f82;}",
  ".dm-banner.miss{color:#7a5a44;font-size:20px;}",
].join("");

const FOX_ICON = '<svg viewBox="0 0 32 32"><path d="M5 2 L13 12 L4 17 Z M27 2 L19 12 L28 17 Z" fill="#f08a3c"/><circle cx="16" cy="18" r="10" fill="#f08a3c"/><ellipse cx="16" cy="22" rx="6.5" ry="5" fill="#fff0d8"/><circle cx="12" cy="16" r="1.8" fill="#2a2028"/><circle cx="20" cy="16" r="1.8" fill="#2a2028"/><circle cx="16" cy="20.5" r="1.7" fill="#2a2028"/></svg>';
const SIGHT =
  '<svg width="220" height="220" viewBox="-110 -110 220 220" fill="none"><circle r="92" stroke="#e6b04a" stroke-width="7"/><circle r="97" stroke="#7a4426" stroke-width="2"/><circle r="87" stroke="#7a4426" stroke-width="1.5"/>' +
  [0, 90, 180, 270].map((a) => '<path d="M0 -62 L-7 -80 H7 Z" fill="#fff" stroke="#7a4426" stroke-width="1.5" transform="rotate(' + a + ')"/>').join("") +
  '<circle r="13" stroke="#fff" stroke-width="3.5"/><circle r="3.4" fill="#f2a01c"/></svg>';

export class DesertMarksmanMode implements GameMode {
  readonly id = "desert-marksman" as const;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.08, 380);

  private readonly ctx: ModeContext;
  private readonly aaa: AaaSceneHandle;
  private readonly atmosphere: AtmosphereHandle;
  private readonly fx = new AaaFxSystem(160);
  private readonly shake = new CameraShake();
  private readonly spyglass = new SpyglassRig();
  private readonly map: DesertMap;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly sunTarget = new THREE.Object3D();
  private readonly raycaster = new THREE.Raycaster();

  private foxes: TinFox[][] = [];
  private foxGroup = new THREE.Group();

  phase: DesertPhase = "aiming";
  sectorIndex = 0;
  round = 1;
  score = 0;
  found = 0;
  headHits = 0;
  throughCloth = 0;
  shotsFired = 0;
  hits = 0;
  streak = 0;
  bestStreak = 0;

  /** Optional Auto-aim assist: when ON, every golf swing locks onto an active target and guarantees a hit. */
  autoAim = false;

  /** click-to-aim scope zero in NDC (-0.78..0.78, -0.58..0.58). */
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
  private foundTimer = 0;
  private markTimer = 0;

  // Optional DOM HUD (only created in browser, null in headless Node tests)
  private hudRoot: HTMLDivElement | null = null;
  private unsubLocale: (() => void) | null = null;
  private unsubBallOffset: (() => void) | null = null;
  private lastBallOffsetNdcX = ballOffsetNdcX();
  private sightEl: HTMLDivElement | null = null;
  private markEl: HTMLDivElement | null = null;
  private placeEl: HTMLDivElement | null = null;
  private noteEl: HTMLDivElement | null = null;
  private foxesEl: HTMLDivElement | null = null;
  private numbersEl: HTMLDivElement | null = null;
  private bannerEl: HTMLDivElement | null = null;
  private autoAimBtn: HTMLButtonElement | null = null;

  constructor(ctx: ModeContext) {
    this.ctx = ctx;
    this.aaa = createAaaSceneHandle(this.scene, "desert-sun");
    this.scene.fog = new THREE.FogExp2(0xf2d8b0, 0.0062);
    this.atmosphere = createAtmosphere(this.scene, "desert-town", { centerZ: -20 });

    // Warm sun-baked desert lighting + crisp shadows
    const hemi = new THREE.HemisphereLight(0xfff4dc, 0xb58f5e, 0.82);
    this.scene.add(hemi);

    this.sunLight = new THREE.DirectionalLight(0xfff1d4, 1.95);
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

    this.map = buildDesertMap();
    const desertHorizon = createHorizonCylinder({
      url: "/assets/arenas/desert-horizon.webp",
      radius: 165,
      height: 105,
      bottomY: -40,
      repeatX: 6,
      fallbackColor: 0xd9c29c,
      fog: false,
    });
    this.scene.add(desertHorizon);
    this.scene.add(this.map.group);
    this.scene.add(this.foxGroup);
    this.scene.add(this.fx.group);
    this.scene.add(this.spyglass.worldFxGroup);

    // The spyglass is held in front of the camera
    this.camera.add(this.spyglass.viewGroup);
    this.scene.add(this.camera);

    // The foxes of all five places
    this.foxes = this.map.places.map((sec) =>
      sec.foxes.map((spec, i) => {
        const fox = new TinFox(spec, i);
        this.foxGroup.add(fox.group);
        return fox;
      }),
    );

    try {
      if (typeof localStorage !== "undefined") {
        this.autoAim = localStorage.getItem("swingworld.desert.autoAim") === "1";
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
        localStorage.setItem("swingworld.desert.autoAim", this.autoAim ? "1" : "0");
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
  private pickAutoAimTarget(): { fox: TinFox; ndcX: number; ndcY: number; onTheHead: boolean } | null {
    const alive = this.getActiveFoxes().filter((b) => b.alive);
    if (alive.length === 0) return null;

    applyBallOffsetToCamera(this.camera);
    this.camera.updateMatrixWorld(true);
    let best: { fox: TinFox; ndcX: number; ndcY: number; onTheHead: boolean; distSq: number } | null = null;
    for (const fox of alive) {
      fox.group.updateMatrixWorld(true);
      const worldPt = fox.getHeadWorldPos();
      const proj = worldPt.clone().project(this.camera);
      const ndcX = clamp(proj.x, -0.92, 0.92);
      const ndcY = clamp(proj.y, -0.82, 0.82);
      const dx = ndcX - this.aimOffsetX;
      const dy = ndcY - this.aimOffsetY;
      // Prefer foxes that are actually visible/peeking and in front of the camera
      const hiddenPenalty = (proj.z > 1 ? 50 : 0) + (fox.getPeekFactor() < 0.25 ? 4 : 0);
      const distSq = dx * dx + dy * dy + hiddenPenalty;
      if (!best || distSq < best.distSq) {
        best = { fox, ndcX, ndcY, onTheHead: true, distSq };
      }
    }
    return best ? { fox: best.fox, ndcX: best.ndcX, ndcY: best.ndcY, onTheHead: best.onTheHead } : null;
  }

  getSectorCount(): number {
    return this.map.places.length;
  }

  getCurrentSector(): DesertPlace {
    return this.map.places[this.sectorIndex];
  }

  getActiveFoxes(): TinFox[] {
    return this.foxes[this.sectorIndex] ?? [];
  }

  getAliveCount(): number {
    let n = 0;
    for (const b of this.getActiveFoxes()) if (b.alive) n++;
    return n;
  }

  start(): void {
    this.aaa.ensure(this.ctx.renderer);
    this.restart();
  }

  restart(): void {
    this.round = 1;
    this.score = 0;
    this.found = 0;
    this.headHits = 0;
    this.throughCloth = 0;
    this.shotsFired = 0;
    this.hits = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.jumpToSector(0);
    this.showBanner(L("Ökenspanarna har intagit utposten!", "Armored sentries hold the canyon outpost!"), "clear", 1.8);
    this.ctx.showResults(false);
    this.ctx.showStats(null);
    this.ctx.setChoice(null);
    this.ctx.setHint(L("🦊 Hitta räven!", "🦊 Hit the foxes!"));
  }

  /** Immediately snap camera & active targets to a sector (used on start, restart, and tests). */
  jumpToSector(index: number): void {
    this.sectorIndex = ((index % this.map.places.length) + this.map.places.length) % this.map.places.length;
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
    for (let i = 0; i < this.foxes.length; i++) {
      const active = i === this.sectorIndex;
      for (const fox of this.foxes[i]) {
        if (active) {
          fox.reset(speedMult);
        } else {
          fox.group.visible = false;
        }
      }
    }
    this.spyglass.setWalking(0);
    this.refreshHud();
  }

  gates(): { ready: boolean; shot: boolean } {
    const ready = this.phase === "aiming";
    return { ready, shot: ready };
  }

  onBallReady(_event: BallReadyEvent): void {
    if (this.phase === "aiming") {
      this.ctx.setHint(L("Bollen är klar – slå!", "The ball is ready – swing!"));
    }
  }

  onImpact(_event: ShotImpactEvent): void {
    // (the sound comes with the shot itself, in fireAtNdc)
  }

  /** click-to-aim (plain click) + Shift+Click test shot. */
  onCanvasPointer(event: PointerEvent): boolean {
    const target = event.target as HTMLElement | null;
    if (target && target.closest("[data-dm-autoaim]")) return false;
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
      // Shift+Click: instant test shot at clicked screen coordinate
      this.fireAtNdc(ndcX, ndcY);
      return true;
    }

    // Plain click: scope zeroing without firing
    this.aimTargetX = clamp(ndcX, -0.78, 0.78);
    this.aimTargetY = clamp(ndcY, -0.58, 0.58);
    this.ctx.audio.ui();
    this.ctx.setHint(L("Siktet är inställt – slå!", "The sight is set – swing!"));
    return true;
  }

  /** Real golf simulator shot maps horizontal direction + launch angle to where the ball lands. */
  onShot(event: ShotEvent): void {
    if (this.phase !== "aiming") return;

    if (this.autoAim) {
      // Auto-träff: ultra-forgiving. Anything that reaches the impact screen (even soft kids' chips,
      // toe/heel shots, tops and skies) snaps to the nearest live enemy. Only true whiffs miss.
      const lock = DesertMarksmanMode.isAutoAimWhiff(event) ? null : this.pickAutoAimTarget();
      if (lock) {
        this.aimOffsetX = clamp(lock.ndcX, -0.78, 0.78);
        this.aimOffsetY = clamp(lock.ndcY, -0.58, 0.58);
        this.aimTargetX = this.aimOffsetX;
        this.aimTargetY = this.aimOffsetY;
        this.fireAtNdc(lock.ndcX, lock.ndcY, event, lock.fox);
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

  /** Shoots at one point of the picture: finds out who, if anyone, is hit there. */
  fireAtNdc(ndcX: number, ndcY: number, shotEvent?: ShotEvent, sure?: TinFox): ShotOutcome {
    const sec = this.getCurrentSector();
    this.scene.updateMatrixWorld(true);
    this.shotsFired += 1;

    applyBallOffsetToCamera(this.camera);
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    const ray = this.raycaster.ray;

    // Does it go through a hanging cloth?
    let clothDist = Infinity;
    const wbHitPt = new THREE.Vector3();
    for (const box of sec.cloths) {
      if (ray.intersectBox(box, wbHitPt)) {
        const d = wbHitPt.distanceTo(ray.origin);
        if (d < clothDist) clothDist = d;
      }
    }

    // Check alive foxes in current sector 
    let hitFox: TinFox | null = null;
    let onTheHead = false;
    let bestDist = Infinity;
    let bestPoint = new THREE.Vector3();

    for (const fox of this.getActiveFoxes()) {
      if (!fox.alive) continue;
      fox.group.updateMatrixWorld(true);
      const headHits = this.raycaster.intersectObject(fox.headHitMesh, false);
      if (headHits.length > 0 && headHits[0].distance < bestDist) {
        bestDist = headHits[0].distance;
        hitFox = fox;
        onTheHead = true;
        bestPoint.copy(headHits[0].point);
        continue;
      }
      const bodyHits = this.raycaster.intersectObject(fox.bodyHitMesh, false);
      if (bodyHits.length > 0 && bodyHits[0].distance < bestDist) {
        bestDist = bodyHits[0].distance;
        hitFox = fox;
        onTheHead = false;
        bestPoint.copy(bodyHits[0].point);
      }
    }

    // Check solid map colliders for wall/crate occlusion or miss point
    const wallHits = this.raycaster.intersectObjects(sec.colliders, false);
    const nearestWallDist = wallHits.length > 0 ? wallHits[0].distance : Infinity;
    const cloth = clothDist < bestDist && clothDist < Infinity;

    // If a wall is strictly closer than the fox, it blocks the shot
    if (hitFox && !cloth && nearestWallDist + 0.15 < bestDist) {
      hitFox = null;
      onTheHead = false;
    }
    if (!hitFox && isKidsMode()) {
      const forgiveRadius = 0.12 * getProfileForgiveness().hitRadiusScale;
      let bestNdcDist = forgiveRadius;
      for (const fox of this.getActiveFoxes()) {
        if (!fox.alive) continue;
        fox.group.updateMatrixWorld(true);
        const headPos = fox.getHeadWorldPos();
        const headProj = headPos.clone().project(this.camera);
        const headDist = Math.hypot(headProj.x - ndcX, headProj.y - ndcY);
        const bodyPos = headPos.clone();
        bodyPos.y -= 0.45;
        const bodyProj = bodyPos.clone().project(this.camera);
        const bodyDist = Math.hypot(bodyProj.x - ndcX, bodyProj.y - ndcY);
        const d = Math.min(headDist, bodyDist);
        if (d < bestNdcDist) {
          bestNdcDist = d;
          hitFox = fox;
          onTheHead = headDist <= bodyDist * 1.05;
          bestPoint.copy(onTheHead ? headPos : bodyPos);
        }
      }
    }
    // Auto-aim guarantee: if a locked target was provided and partially occluded mid-peek, still land a clean hit
    if (!hitFox && sure && sure.alive) {
      hitFox = sure;
      onTheHead = true;
      bestPoint.copy(sure.getHeadWorldPos());
    }

    // Determine final 3D impact point
    let impactPoint: THREE.Vector3;
    if (hitFox) {
      impactPoint = bestPoint;
    } else if (wallHits.length > 0) {
      impactPoint = wallHits[0].point.clone();
    } else {
      impactPoint = ray.origin.clone().addScaledVector(ray.direction, 45);
    }

    // The shot itself
    this.spyglass.fire(impactPoint, Boolean(hitFox));
    this.shake.kick(0.58);
    this.ctx.audio.explode();
    this.showMark(ndcX, ndcY, Boolean(hitFox));
    {
      const cv = this.ctx.renderer.domElement.getBoundingClientRect();
      kidsResult(hitFox ? "hit" : "miss", { x: cv.left + (ndcX * 0.5 + 0.5) * cv.width, y: cv.top + (-ndcY * 0.5 + 0.5) * cv.height });
    }

    let points = 0;
    let victimName: string | null = null;

    if (hitFox) {
      hitFox.knockOut(onTheHead);
      victimName = hitFox.name;
      this.hits += 1;
      this.found += 1;
      this.streak += 1;
      if (this.streak > this.bestStreak) this.bestStreak = this.streak;

      const roundMult = this.round;
      points = (onTheHead ? 300 : 100) * roundMult;
      if (cloth) {
        points += 150 * roundMult;
        this.throughCloth += 1;
      }
      if (onTheHead) this.headHits += 1;
      this.score += points;

      // Impact FX & audio
      if (onTheHead) {
        this.fx.burstSparks(impactPoint, 0xffd43b, 30);
        this.fx.spawnShockwave(impactPoint, 0xffd43b, 1.4, true);
        this.ctx.audio.gold();
      } else {
        this.fx.burstSparks(impactPoint, 0xff6b4a, 20);
        this.ctx.audio.blockHit();
      }
      if (cloth) {
        this.fx.burstTurfDivots(ray.origin.clone().addScaledVector(ray.direction, clothDist), 12);
      }

      const label = (cloth ? L("Rakt genom tyget! +", "Right through the cloth! +") : onTheHead ? L("Mitt mellan öronen! +", "Between the ears! +") : L("Träff! +", "Hit! +")) + points;
      this.showBanner(label, "hit", 1.35);
      this.popSight();

      // Check if sector is cleared!
      if (this.getAliveCount() === 0) {
        this.onPlaceCleared();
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
      const missMsg = dirs.length > 0 ? L("Bom – ", "Missed – ") + dirs.join(", ").toLowerCase() : L("Nära!", "Close!");
      this.showBanner(missMsg, "miss", 1.05);
    }

    if (shotEvent) {
      const speedMs = shotEvent.ballSpeedMs ?? 20 + shotEvent.speed * 42;
      const launchDeg = shotEvent.launchAngle !== undefined
        ? (shotEvent.launchAngle * 180) / Math.PI
        : 6 + shotEvent.loft * 20;
      this.ctx.showStats({
        shotLabel: hitFox ? L("Träff", "Hit") : L("Bom", "Miss"),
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
      hit: Boolean(hitFox),
      headHit: onTheHead,
      cloth,
      victimName,
      points,
      ndcX,
      ndcY,
      impactPoint,
    };
  }

  private onPlaceCleared(): void {
    this.phase = "place-clear";
    this.clearTimer = 1.55;
    this.ctx.audio.cheer();

    const nextIdx = (this.sectorIndex + 1) % this.map.places.length;
    const isRoundEnd = nextIdx === 0;
    const nextSec = this.map.places[nextIdx];
    if (isRoundEnd) {
      this.showBanner(L("Hela staden är fri! Ett varv till", "The whole town is free! Once more"), "clear", 1.7);
    } else {
      this.showBanner(L("Fri! Vidare till ", "Clear! On to ") + nextSec.name(), "clear", 1.55);
    }
    this.ctx.setHint("");
  }

  private beginRailTransition(): void {
    const prevSec = this.getCurrentSector();
    const nextIdx = (this.sectorIndex + 1) % this.map.places.length;
    if (nextIdx === 0) {
      this.round += 1;
    }
    this.sectorIndex = nextIdx;
    const nextSec = this.getCurrentSector();

    const pts: THREE.Vector3[] = [prevSec.cameraPos.clone()];
    if (nextIdx === 0) {
      // Over the roofs, back to the well
      pts.push(new THREE.Vector3(120, 6.5, 28));
      pts.push(new THREE.Vector3(45, 5.5, 26));
      pts.push(nextSec.cameraPos.clone());
      this.railDuration = 2.4;
    } else {
      for (const wp of nextSec.path) pts.push(wp.clone());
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

    // Pre-spawn next sector foxes so they are already peeking as you arrive!
    const speedMult = 1 + (this.round - 1) * 0.22;
    for (const fox of this.getActiveFoxes()) {
      fox.reset(speedMult);
    }
    this.spyglass.setWalking(1);
    this.refreshHud();
  }

  update(dt: number): void {
    const safeDt = Math.min(dt, 0.05);

    // Smooth scope zero interpolation
    this.aimOffsetX = damp(this.aimOffsetX, this.aimTargetX, 14, safeDt);
    this.aimOffsetY = damp(this.aimOffsetY, this.aimTargetY, 14, safeDt);

    // Update active foxes
    for (const fox of this.getActiveFoxes()) {
      fox.update(safeDt);
    }

    // Update place-clear delay & smooth rail movement
    if (this.phase === "place-clear") {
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
      // A little walk in the step
      const bob = Math.sin(rawT * Math.PI * 10) * 0.075 * Math.sin(rawT * Math.PI);
      this.camera.position.set(pos.x, pos.y + bob, pos.z);
      const look = new THREE.Vector3().lerpVectors(this.railFromLook, this.railToLook, t);
      this.camera.lookAt(look);
      this.camera.fov = this.railFromFov + (this.railToFov - this.railFromFov) * t;
      this.camera.updateProjectionMatrix();

      if (rawT >= 1) {
        this.phase = "aiming";
        this.railCurve = null;
        this.spyglass.setWalking(0);
        const sec = this.getCurrentSector();
        this.camera.position.copy(sec.cameraPos);
        this.camera.lookAt(sec.lookTarget);
        this.updateSunForSector(sec);
        // Hide previous sector foxes
        for (let i = 0; i < this.foxes.length; i++) {
          if (i !== this.sectorIndex) {
            for (const b of this.foxes[i]) b.group.visible = false;
          }
        }
        this.ctx.setHint("");
        this.refreshHud();
      }
    } else {
      // Apply subtle camera shake while locked at the spot
      const sec = this.getCurrentSector();
      const shakeOff = this.shake.update(safeDt);
      this.camera.position.copy(sec.cameraPos).add(shakeOff);
      this.camera.lookAt(sec.lookTarget);
    }

    this.spyglass.update(safeDt, this.aimOffsetX, this.aimOffsetY);
    this.fx.update(safeDt);
    this.atmosphere.update(safeDt);

    // Update HUD timers
    if (this.bannerTimer > 0) {
      this.bannerTimer -= safeDt;
      if (this.bannerTimer <= 0 && this.bannerEl) this.bannerEl.classList.remove("show");
    }
    if (this.foundTimer > 0) {
      this.foundTimer -= safeDt;
      if (this.foundTimer <= 0 && this.sightEl) this.sightEl.classList.remove("found");
    }
    if (this.markTimer > 0) {
      this.markTimer -= safeDt;
      if (this.markTimer <= 0 && this.markEl) this.markEl.classList.remove("show");
    }

    // The sight glides to where it was put
    if (this.sightEl) {
      const leftPct = (this.aimOffsetX * 0.5 + 0.5) * 100;
      const topPct = (-this.aimOffsetY * 0.5 + 0.5) * 100;
      this.sightEl.style.left = leftPct.toFixed(2) + "%";
      this.sightEl.style.top = topPct.toFixed(2) + "%";
      this.sightEl.style.opacity = this.phase === "rail-moving" ? "0.28" : "1";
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

  private updateSunForSector(sec: DesertPlace): void {
    const cx = sec.cameraPos.x;
    this.sunTarget.position.set(cx, 0, -6);
    this.sunLight.position.set(cx + 26, 46, 22);
    this.sunTarget.updateMatrixWorld();
  }

  private mountHud(): void {
    if (typeof document === "undefined") return;
    const root = document.createElement("div");
    root.className = "dm-hud";
    root.innerHTML =
      "<style>" + HUD_STYLE + '</style><div class="dm-sight" data-dm-sight>' + SIGHT + '</div><div class="dm-mark" data-dm-mark></div>' +
      '<div class="dm-card" data-dm-card><div class="dm-place" data-dm-place></div><div class="dm-note" data-dm-note></div><div class="dm-foxes" data-dm-foxes></div>' +
      '<div class="dm-numbers" data-dm-numbers></div><button type="button" class="dm-help" data-dm-autoaim></button></div><div class="dm-banner" data-dm-banner></div>';
    document.body.appendChild(root);
    this.hudRoot = root;
    this.sightEl = root.querySelector("[data-dm-sight]");
    this.markEl = root.querySelector("[data-dm-mark]");
    this.placeEl = root.querySelector("[data-dm-place]");
    this.noteEl = root.querySelector("[data-dm-note]");
    this.foxesEl = root.querySelector("[data-dm-foxes]");
    this.numbersEl = root.querySelector("[data-dm-numbers]");
    this.bannerEl = root.querySelector("[data-dm-banner]");
    this.autoAimBtn = root.querySelector("[data-dm-autoaim]");
    root.querySelector("[data-dm-card]")?.addEventListener("pointerdown", (e) => e.stopPropagation());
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
    this.bannerEl.className = "dm-banner show" + (kind === "clear" ? " clear" : kind === "miss" ? " miss" : "");
  }

  private popSight(): void {
    this.foundTimer = 0.32;
    this.sightEl?.classList.add("found");
  }

  private showMark(ndcX: number, ndcY: number, isHit: boolean): void {
    this.markTimer = 1.35;
    if (!this.markEl) return;
    const leftPct = (ndcX * 0.5 + 0.5) * 100;
    const topPct = (-ndcY * 0.5 + 0.5) * 100;
    this.markEl.style.left = leftPct.toFixed(2) + "%";
    this.markEl.style.top = topPct.toFixed(2) + "%";
    this.markEl.className = "dm-mark show" + (isHit ? "" : " miss");
  }

  private refreshHud(): void {
    if (!this.hudRoot) return;
    const sec = this.getCurrentSector();
    if (this.placeEl) this.placeEl.textContent = sec.name();
    if (this.noteEl) this.noteEl.textContent = sec.note();
    if (this.foxesEl) this.foxesEl.innerHTML = this.getActiveFoxes().map((f) => "<span" + (f.alive ? "" : ' class="gone"') + ">" + FOX_ICON + "</span>").join("");
    if (this.numbersEl) {
      const n = (label: string, value: string | number) => "<span>" + label + " <b>" + value + "</b></span>";
      this.numbersEl.innerHTML = n(L("Poäng", "Score"), this.score) + n(L("I rad", "In a row"), this.streak) + (this.round > 1 ? n(L("Varv", "Lap"), this.round) : "");
    }
    if (this.autoAimBtn) {
      this.autoAimBtn.classList.toggle("on", this.autoAim);
      this.autoAimBtn.textContent = this.autoAim ? t("desert.autoAimOn") : t("desert.autoAimOff");
    }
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
    for (const group of this.foxes) {
      for (const fox of group) fox.dispose();
    }
    this.spyglass.dispose();
    this.fx.dispose();
    this.map.dispose();
    this.aaa.dispose();
  }
}
