import { SKY_HOLES } from "../modes/fantasy/course/skyIslands";
import { getLoadingArtUrl } from "./menuArtwork";
import { getCourseLookPreset } from "../modes/fantasy/course/golfLaunchOptions";
import * as THREE from "three";
import { L, getLocale } from "../i18n/index";
import { hqDraws, isHqHost } from "../core/hq";
import { createSkyDome } from "../render/sky";
import { CourseField, buildCourseTerrain, type BuiltCourseTerrain } from "../modes/fantasy/course/courseTerrain";
import { buildCourseFoliage, type BuiltCourseFoliage } from "../modes/fantasy/course/courseFoliage";
import { getEffectivePalette, type CourseThemeId, type GolfHoleSpec } from "../modes/fantasy/course/courseTypes";
import type { VisualStyle } from "../modes/fantasy/course/golfLaunchOptions";
import { getSeason, getVisualStyle } from "../modes/fantasy/course/golfLaunchOptions";
import { getRoundSetup, playerAssistLevel, playerTeeChoice, resolveTee } from "../modes/fantasy/course/roundSetup";
import { TEE_INFO, type TeeId } from "../modes/fantasy/course/courseTees";
import { smartAimHeading } from "../modes/fantasy/course/smartAim";
import { inferHoleArchitecture, type LandscapeZone } from "../modes/fantasy/course/courseArchitecture";
import { buildHqHole, type HqTeeMarker } from "../modes/fantasy/course/hq/hqHole";
import { RealisticSceneController } from "../modes/fantasy/course/realistic/sceneController";
import { AUTUMN_RIDGE_HOLES } from "../modes/fantasy/AutumnRidgeMode";
import { CANDY_LAND_HOLES } from "../modes/fantasy/CandyLandMode";
import { DINO_SAFARI_HOLES } from "../modes/fantasy/DinoSafariMode";
import { BLOCK_KINGDOM_HOLES } from "../modes/fantasy/BlockKingdomMode";
import { HORSE_GOLF_HOLES } from "../modes/fantasy/HorseGolfMode";
import { MAGIC_GOLF_HOLES } from "../modes/fantasy/MagicGolfMode";
import { BLOCK_VALLEY_HOLES } from "../modes/fantasy/BlockValleyMode";
import { PIRATE_ISLAND_HOLES } from "../modes/fantasy/PirateIslandMode";
import { ZOMBIE_GARDEN_HOLES } from "../modes/fantasy/ZombieGardenMode";
import { GIANT_GARDEN_HOLES } from "../modes/fantasy/GiantGardenMode";
import { ROBOT_GOLF_HOLES } from "../modes/fantasy/RobotGolfMode";
import { SPACE_HOP_HOLES } from "../modes/fantasy/SpaceHopMode";
import { CLIFF_COAST_HOLES } from "../modes/fantasy/course/realCourses/cliffCoast";
import { OLD_HEATH_HOLES } from "../modes/fantasy/course/realCourses/oldHeath";

// ============================================================================
// Tee-shot preview for Round Settings: the chosen starting hole seen from the tee
// the first player plays, looking where the game sets the player up to look
// (smart aim). In the Swingworld HQ app the hole is handed to Unreal, which draws
// it behind the page; everywhere else a live three.js picture of the same hole is
// drawn in the look picked for the course.
// ============================================================================

const COURSE_HOLES: Record<string, GolfHoleSpec[]> = {
  "autumn-ridge": AUTUMN_RIDGE_HOLES,
  "cliff-coast": CLIFF_COAST_HOLES,
  "old-heath": OLD_HEATH_HOLES,
  "block-kingdom": BLOCK_KINGDOM_HOLES,
  "wind-gate": SKY_HOLES,
  "magic-golf": MAGIC_GOLF_HOLES,
  "dino-safari": DINO_SAFARI_HOLES,
  "pirate-island": PIRATE_ISLAND_HOLES,
  "block-valley": BLOCK_VALLEY_HOLES,
  "zombie-garden": ZOMBIE_GARDEN_HOLES,
  "giant-garden": GIANT_GARDEN_HOLES,
  "horse-golf": HORSE_GOLF_HOLES,
  "robot-golf": ROBOT_GOLF_HOLES,
  "space-hop": SPACE_HOP_HOLES,
  "candy-land": CANDY_LAND_HOLES,
};

export function previewCourseHoles(courseId: string): GolfHoleSpec[] | null {
  return COURSE_HOLES[courseId] ?? null;
}

const ZONE_LABEL: Record<LandscapeZone, [string, string]> = {
  "open-meadow": ["Öppen fescue-äng", "Open fescue meadow"],
  "granite-ridge": ["Granitåsen", "Granite ridge"],
  "mirror-lake": ["Spegelsjön", "Mirror lake"],
  "forest-valley": ["Skogsdalen", "Forest valley"],
  "resort-parkland": ["Resort & klubbhus", "Resort & clubhouse"],
  "coastal-cliff": ["Kustklipporna", "Coastal cliffs"],
  heathland: ["Hedlandskapet", "Heathland"],
  "alpine-bowl": ["Fjällskålen", "Alpine bowl"],
};

export type TeePreviewMeta = {
  courseId: string;
  /** 1-based */
  holeNumber: number;
  holeCount: number;
  par: number;
  nameSv: string;
  nameEn: string;
  teeId: TeeId;
  /** metres left from that tee */
  lengthM: number;
  zone: LandscapeZone;
  zoneSv: string;
  zoneEn: string;
  tee: { x: number; z: number };
  heading: number;
};

const fieldCache = new Map<string, CourseField>();

export function previewField(courseId: string, holeNumber: number): CourseField | null {
  const holes = COURSE_HOLES[courseId];
  if (!holes || holeNumber < 1 || holeNumber > holes.length) return null;
  const key = `${courseId}/${holeNumber}`;
  let f = fieldCache.get(key);
  if (!f) {
    f = new CourseField(holes[holeNumber - 1], courseId === "wind-gate" ? "magic-golf" : courseId as CourseThemeId);
    fieldCache.set(key, f);
  }
  return f;
}

/** What the preview badge says about a starting hole, from the tee player 1 plays. */
export function teePreviewMeta(courseId: string, holeNumber: number): TeePreviewMeta | null {
  const field = previewField(courseId, holeNumber);
  if (!field) return null;
  const { spot, id } = resolveTee(field, playerTeeChoice(0), playerAssistLevel(0));
  const arch = inferHoleArchitecture(field.hole, courseId);
  const zone = ZONE_LABEL[arch.zone] ?? ZONE_LABEL["resort-parkland"];
  return {
    courseId,
    holeNumber,
    holeCount: COURSE_HOLES[courseId].length,
    par: field.hole.par,
    nameSv: field.hole.nameSv,
    nameEn: field.hole.nameEn,
    teeId: id,
    lengthM: Math.round(spot.lengthM),
    zone: arch.zone,
    zoneSv: zone[0],
    zoneEn: zone[1],
    tee: { x: spot.x, z: spot.z },
    heading: smartAimHeading(field, spot.x, spot.z, field.hole.par),
  };
}

export type TeeCameraPose = {
  cam: [number, number, number];
  look: [number, number, number];
  fov: number;
  heading: number;
  ball: [number, number, number];
};

const TEE_EYE_M = 1.7;
const TEE_EYE_MAX_M = 2.3;
const HIGH_TEE_EYE_MAX_M = 4.4;
const HIGH_TEE_BACK_M = 6.6;
const BALL_CARRY_M = 0.15;
export const PREVIEW_FOV = 50;

/**
 * The camera the game puts behind the ball on the tee (courseEngine syncCameraToAim, preset 0):
 * a standing player's eye, raised only where the land ahead would hide the hole, looking down the
 * smart-aim line with the ball low in the picture.
 */
export function teeCameraPose(field: CourseField, teeX: number, teeZ: number, aspect: number, fov = PREVIEW_FOV): TeeCameraPose {
  const heading = smartAimHeading(field, teeX, teeZ, field.hole.par);
  const dirX = Math.sin(heading);
  const dirZ = -Math.cos(heading);
  const [pinX, pinZ] = field.pinPos;
  const ground = field.sampleHeight(teeX, teeZ);
  const ballY = ground + BALL_CARRY_M;
  const high =
    (field.teeRise > 0 || (field.hole.blockTower ?? 0) > 0) && Math.hypot(teeX - field.hole.teePos[0], teeZ - field.hole.teePos[1]) < 6;
  const halfWidth = Math.tan(THREE.MathUtils.degToRad(fov / 2)) * aspect;
  const share = aspect < 1.5 ? 0.6 : 0.63;
  const teeBack = Math.min(6.1, Math.max(3.4, 2.25 / (halfWidth * share)));
  const backEye = high ? HIGH_TEE_BACK_M : teeBack;
  const toPin = Math.hypot(pinX - teeX, pinZ - teeZ);
  const eyeFor = (x: number, z: number, over: number): number => {
    const d = Math.hypot(x - teeX, z - teeZ) || 1;
    const ex = teeX - ((x - teeX) / d) * backEye;
    const ez = teeZ - ((z - teeZ) / d) * backEye;
    const y = field.sampleHeight(x, z) + over;
    let least = 0;
    for (let s = 2; s < d + backEye - 3; s += s < 40 ? 1.5 : 4) {
      const k = s / (d + backEye);
      least = Math.max(least, (field.sampleHeight(ex + (x - ex) * k, ez + (z - ez) * k) + 0.1 - y * k) / (1 - k) - ground);
    }
    return least;
  };
  const needs: number[] = [];
  const step = Math.max(1, Math.floor(field.samples.length / 16));
  for (let i = 0; i < field.samples.length; i += step) {
    const p = field.samples[i];
    if (Math.hypot(p.x - teeX, p.z - teeZ) < Math.min(60, toPin * 0.5) || Math.hypot(p.x - pinX, p.z - pinZ) > toPin) continue;
    needs.push(eyeFor(p.x, p.z, 0.3));
  }
  needs.sort((a, b) => a - b);
  const fairway = needs.length > 0 ? needs[Math.floor(needs.length / 3)] : 0;
  const need = field.hole.par === 3 ? eyeFor(pinX, pinZ, 2) : fairway;
  const eye = Math.min(high ? HIGH_TEE_EYE_MAX_M : TEE_EYE_MAX_M, Math.max(TEE_EYE_M, need + 0.1));

  const up = eye - BALL_CARRY_M;
  const back = Math.min(high ? HIGH_TEE_BACK_M : 6.2, teeBack * (up / (TEE_EYE_M - BALL_CARRY_M)));
  const camX = teeX - dirX * back;
  const camZ = teeZ - dirZ * back;
  const groundAtCam = Math.max(field.waterLevel, field.sampleHeight(camX, camZ));
  const camY = Math.max(ballY + up, groundAtCam + 1.5);
  const lookDist = Math.min(68, Math.max(16, toPin * 0.38));
  const lookX = teeX + dirX * lookDist;
  const lookZ = teeZ + dirZ * lookDist;
  const pitch = Math.atan2(camY - ballY, back);
  const sight = camY - (back + lookDist) * Math.tan(pitch - 0.285);
  return {
    cam: [camX, camY, camZ],
    look: [lookX, sight, lookZ],
    fov,
    heading,
    ball: [teeX, ballY, teeZ],
  };
}

/** The look the preview draws the course in (the one picked for it in the selector). */
export function previewStyle(_courseId: string): VisualStyle {
  return getVisualStyle();
}

/** Unreal HQ draws the preview: inside the HQ app, an HQ course, in a photoreal look. */
/**
 * True while a course is being played (the page is not on the main menu). The server keeps one
 * game link to Unreal, so a preview opened then must never open its own HQ link, hand Unreal
 * another hole or clear the hole: it draws the self-contained web 3D picture instead.
 */
export function previewRoundActive(): boolean {
  if (typeof document === "undefined") return false;
  const mode = document.getElementById("ui")?.dataset.mode;
  if (mode && mode !== "menu") return true;
  // Unreal is drawing a live hole behind the page, and this preview did not put it there.
  const overlay = document.documentElement.classList.contains("hq-overlay-active") || document.body.classList.contains("hq-overlay-active");
  return overlay && !document.documentElement.classList.contains("sw-tee-preview-hq");
}

/** Unreal HQ draws the preview: inside the HQ app, an HQ course, in a photoreal look, from the main menu. */
export function previewUsesHq(courseId: string): boolean {
  return isHqHost() && hqDraws(courseId) && previewStyle(courseId) === "realistic" && !previewRoundActive();
}

function esc(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);
}

const HQ_ORIGIN = "http://127.0.0.1:8787";

/** Overlay timing: grace before it appears, minimum time on screen, fade-out, and the safety cap. */
const LOADER_GRACE_MS = 90;
const LOADER_MIN_MS = 300;
const LOADER_FADE_MS = 220;
const LOADER_MAX_MS = 20000;

/** Pre-rendered tee-shot picture of a hole, if one has been rendered for it. */
export function stillPreviewUrl(courseId: string, hole: number): string {
  if (courseId === "wind-gate") return getLoadingArtUrl(courseId, getVisualStyle() === "block" ? "block" : "cartoon", hole);
  return "/assets/previews/" + courseId + "/h" + String(hole).padStart(2, "0") + ".webp";
}

export type TeeShotPreviewOptions = {
  courseId: string;
  courseName: string;
  hole: number;
  /** The hole on show changed (1-based): Round Settings keeps it as the starting hole. */
  onHole: (hole: number) => void;
  onClose: () => void;
};

export class TeeShotPreview {
  private readonly o: TeeShotPreviewOptions;
  private readonly root: HTMLDivElement;
  private hole: number;
  private closed = false;
  private readonly hq: boolean;
  private token = 0;
  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private realistic: RealisticSceneController | null = null;
  private terrain: BuiltCourseTerrain | null = null;
  private foliage: BuiltCourseFoliage | null = null;
  private sky: THREE.Mesh | null = null;
  private raf = 0;
  private started = performance.now();
  private socket: WebSocket | null = null;
  private frameTimer = 0;
  private pose: TeeCameraPose | null = null;
  private meta: TeePreviewMeta | null = null;
  private hqKey = "";
  private hadOverlay = false;
  private hadBodyOverlay = false;
  // Loading overlay (covers the empty sky / floating tee while a hole is built)
  private loader: HTMLDivElement | null = null;
  private loaderShownAt = 0;
  private loaderUp = false;
  private loaderDelay = 0;
  private loaderHideTimer = 0;
  private loaderGoneTimer = 0;
  private loaderMaxTimer = 0;
  // Pre-rendered hole pictures (/assets/previews/<course>/hNN.webp)
  private still: HTMLImageElement | null = null;
  private stillProbe: HTMLImageElement | null = null;
  private stillShownFor = 0;
  private static readonly missingStills = new Set<string>();

  private readonly onKey = (e: KeyboardEvent): void => {
    if (this.closed) return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopImmediatePropagation();
      this.close();
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      e.stopImmediatePropagation();
      this.step(-1);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      e.stopImmediatePropagation();
      this.step(1);
    } else if (e.key !== "F11") {
      e.stopImmediatePropagation();
    }
  };
  private readonly onResize = (): void => this.resize();

  constructor(o: TeeShotPreviewOptions) {
    this.o = o;
    this.hole = o.hole;
    this.hq = previewUsesHq(o.courseId);
    const root = document.createElement("div");
    root.className = "tp-preview" + (this.hq ? " tp-hq" : "");
    root.dataset.teePreview = this.hq ? "hq" : "web";
    this.root = root;
    for (const ev of ["pointerdown", "mousedown", "mouseup", "pointerup", "touchstart", "click"]) {
      root.addEventListener(ev, (e) => e.stopPropagation());
    }
    root.addEventListener("click", (e) => {
      e.stopPropagation();
      const t = e.target as Node;
      const el = (t instanceof Element ? t : t.parentElement)?.closest<HTMLElement>("[data-tp]");
      const a = el?.dataset.tp;
      if (a === "prev" || a === "next" || a === "back") e.stopPropagation();
      if (a === "prev") this.step(-1);
      else if (a === "next") this.step(1);
      else if (a === "back") this.close();
    });
    document.body.append(root);
    window.addEventListener("keydown", this.onKey, true);
    window.addEventListener("resize", this.onResize);
    this.ensureLayers();
    this.show(this.hole);
  }

  isOpen(): boolean {
    return !this.closed;
  }

  private step(d: number): void {
    const n = COURSE_HOLES[this.o.courseId]?.length ?? 18;
    this.show(((this.hole - 1 + d + n) % n) + 1);
  }

  private show(hole: number): void {
    this.hole = hole;
    this.o.onHole(hole);
    const meta = teePreviewMeta(this.o.courseId, hole);
    this.meta = meta;
    this.renderBar(meta, false);
    const mine = ++this.token;
    this.beginLoad(meta);
    if (!meta) {
      this.failLoad(mine);
      return;
    }
    // A pre-rendered picture of this hole shows at once, with no Unreal build at all.
    const url = stillPreviewUrl(this.o.courseId, hole);
    if (!TeeShotPreview.missingStills.has(url)) {
      const probe = new Image();
      this.stillProbe = probe;
      probe.decoding = "async";
      probe.onload = () => {
        if (this.closed || mine !== this.token) return;
        if (probe.naturalWidth > 0) this.showStill(probe, hole, mine);
        else this.stillMissing(url, meta, mine);
      };
      probe.onerror = () => {
        if (this.closed || mine !== this.token) return;
        this.stillMissing(url, meta, mine);
      };
      probe.src = url;
      if (probe.complete && probe.naturalWidth > 0) this.showStill(probe, hole, mine);
      return;
    }
    this.startLive(meta, mine);
  }

  private stillMissing(url: string, meta: TeePreviewMeta, mine: number): void {
    TeeShotPreview.missingStills.add(url);
    this.startLive(meta, mine);
  }

  private showStill(img: HTMLImageElement, hole: number, mine: number): void {
    if (this.stillShownFor === hole && this.still?.getAttribute("src") === img.src && this.still.classList.contains("on")) return;
    this.stillShownFor = hole;
    this.ensureLayers();
    const still = this.still!;
    if (still.getAttribute("src") !== img.src) still.src = img.src;
    still.classList.add("on");
    this.root.dataset.teePreviewSource = "still";
    // Nothing to build: the picture is the preview.
    this.hqKey = "";
    this.finishLoad(mine, 0);
  }

  private hideStill(): void {
    this.stillShownFor = 0;
    this.still?.classList.remove("on");
  }

  private startLive(meta: TeePreviewMeta, mine: number): void {
    if (this.closed || mine !== this.token) return;
    this.hideStill();
    this.root.dataset.teePreviewSource = this.hq ? "hq" : "web";
    if (this.hq && !this.frameTimer) this.openHq();
    if (!this.hq && !this.renderer) this.openWeb();
    // The live build is coming: make sure the overlay is up (it may still be in its short grace delay).
    this.showLoaderNow(mine);
    // (let the bar and the loading overlay paint before the hole is built)
    window.setTimeout(() => {
      if (this.closed || mine !== this.token) return;
      try {
        if (this.hq) {
          void this.showHq(meta, mine);
          return;
        }
        this.showWeb(meta);
        this.renderBar(meta, false);
        // Web 3D is drawn synchronously: reveal after the next painted frame.
        requestAnimationFrame(() => requestAnimationFrame(() => this.finishLoad(mine)));
      } catch (err) {
        console.warn("tee preview failed", err);
        this.failLoad(mine);
      }
    }, 30);
  }

  // ------------------------------------------------------ loading overlay ----

  private ensureLayers(): void {
    if (!this.still) {
      const img = document.createElement("img");
      img.className = "tp-still";
      img.alt = "";
      img.draggable = false;
      img.decoding = "async";
      this.still = img;
    }
    if (!this.loader) {
      const el = document.createElement("div");
      el.className = "tp-load";
      el.dataset.tpLoad = "1";
      el.setAttribute("role", "status");
      el.setAttribute("aria-live", "polite");
      el.style.display = "none";
      el.innerHTML =
        '<div class="tp-load-art" data-tp-load-art></div>' +
        '<div class="tp-load-shade"></div>' +
        '<div class="tp-load-card">' +
        '<div class="tp-load-ring" aria-hidden="true"><i></i></div>' +
        '<div class="tp-load-kicker">' + L("FÖRHANDSTITT PÅ UTSLAGET", "TEE SHOT PREVIEW") + "</div>" +
        '<div class="tp-load-course" data-tp-load-course></div>' +
        '<div class="tp-load-badge" data-tp-load-badge></div>' +
        '<div class="tp-load-status" data-tp-load-status></div>' +
        "</div>";
      this.loader = el;
    }
    if (this.still.parentElement !== this.root) this.root.append(this.still);
    if (this.loader.parentElement !== this.root) this.root.append(this.loader);
  }

  private paintLoader(meta: TeePreviewMeta | null, failed = false): void {
    const el = this.loader;
    if (!el) return;
    const course = el.querySelector<HTMLElement>("[data-tp-load-course]");
    const badge = el.querySelector<HTMLElement>("[data-tp-load-badge]");
    const status = el.querySelector<HTMLElement>("[data-tp-load-status]");
    const art = el.querySelector<HTMLElement>("[data-tp-load-art]");
    if (course) course.textContent = this.o.courseName;
    if (badge) badge.textContent = meta ? L("Hål", "Hole") + " " + meta.holeNumber + " · Par " + meta.par + " · " + meta.lengthM + "\u00a0m" : "";
    if (status) status.textContent = failed ? L("Förhandstitten kunde inte visas.", "The preview could not be shown.") : L("Laddar hålvy…", "Loading hole preview…");
    el.classList.toggle("failed", failed);
    if (art) {
      const pic = getLoadingArtUrl(this.o.courseId, getCourseLookPreset(), this.hole);
      if (art.dataset.pic !== pic) {
        art.dataset.pic = pic;
        art.style.backgroundImage = 'url("' + pic + '")';
      }
    }
  }

  /** A new hole is on its way: arm the overlay (shown after a short grace so instant pictures never flash it). */
  private beginLoad(meta: TeePreviewMeta | null): void {
    this.ensureLayers();
    window.clearTimeout(this.loaderDelay);
    window.clearTimeout(this.loaderHideTimer);
    window.clearTimeout(this.loaderGoneTimer);
    window.clearTimeout(this.loaderMaxTimer);
    this.paintLoader(meta);
    const mine = this.token;
    if (this.loaderUp) {
      // Already covering (quick stepping): keep it up and just update the text.
      this.loader!.classList.remove("leaving");
      this.loader!.style.display = "flex";
    } else {
      this.loaderDelay = window.setTimeout(() => this.showLoaderNow(mine), LOADER_GRACE_MS);
    }
    // Never stuck: whatever happens, the overlay leaves after the safety timeout.
    this.loaderMaxTimer = window.setTimeout(() => this.finishLoad(mine, 0), LOADER_MAX_MS);
  }

  private showLoaderNow(mine: number): void {
    if (this.closed || mine !== this.token || !this.loader) return;
    window.clearTimeout(this.loaderDelay);
    if (this.loaderUp) return;
    this.loaderUp = true;
    this.loaderShownAt = performance.now();
    this.loader.classList.remove("leaving");
    this.loader.style.display = "flex";
    this.root.classList.add("tp-loading-active");
  }

  /** The hole (or its picture) is ready: fade the overlay out, honouring the minimum display time. */
  private finishLoad(mine: number, minMs = LOADER_MIN_MS): void {
    if (this.closed || mine !== this.token) return;
    window.clearTimeout(this.loaderDelay);
    window.clearTimeout(this.loaderMaxTimer);
    if (!this.loaderUp || !this.loader) {
      this.root.classList.remove("tp-loading-active");
      if (this.loader) this.loader.style.display = "none";
      return;
    }
    const wait = Math.max(0, minMs - (performance.now() - this.loaderShownAt));
    window.clearTimeout(this.loaderHideTimer);
    this.loaderHideTimer = window.setTimeout(() => {
      if (this.closed || mine !== this.token || !this.loader) return;
      this.loaderUp = false;
      this.loader.classList.add("leaving");
      this.root.classList.remove("tp-loading-active");
      const el = this.loader;
      window.clearTimeout(this.loaderGoneTimer);
      this.loaderGoneTimer = window.setTimeout(() => {
        if (!this.loaderUp) {
          el.style.display = "none";
          el.classList.remove("leaving");
        }
      }, LOADER_FADE_MS + 40);
    }, wait);
  }

  private failLoad(mine: number): void {
    if (this.closed || mine !== this.token) return;
    this.paintLoader(this.meta, true);
    this.showLoaderNow(mine);
    // Leave the message up briefly, then uncover the view so the player can step or go back.
    window.clearTimeout(this.loaderMaxTimer);
    this.loaderMaxTimer = window.setTimeout(() => this.finishLoad(mine, 0), 2600);
  }

  private teardownLoader(): void {
    window.clearTimeout(this.loaderDelay);
    window.clearTimeout(this.loaderHideTimer);
    window.clearTimeout(this.loaderGoneTimer);
    window.clearTimeout(this.loaderMaxTimer);
    if (this.stillProbe) {
      this.stillProbe.onload = null;
      this.stillProbe.onerror = null;
      this.stillProbe = null;
    }
    this.loaderUp = false;
    this.loader?.remove();
    this.still?.remove();
  }


  private renderBar(meta: TeePreviewMeta | null, loading: boolean, failed = false): void {
    const sv = getLocale() !== "en";
    const badge = meta ? `${L("Hål", "Hole")} ${meta.holeNumber} · Par ${meta.par} · ${meta.lengthM}\u00a0m` : "";
    const name = meta ? (sv ? meta.nameSv : meta.nameEn) : "";
    const zone = meta ? (sv ? meta.zoneSv : meta.zoneEn) : "";
    const tee = meta ? TEE_INFO[meta.teeId] : null;
    const canvas = this.renderer?.domElement ?? null;
    // (innerHTML drops the persistent picture + loading layers: they are re-attached below)
    this.root.innerHTML =
      `<div class="tp-stage" data-tp-stage></div>` +
      (failed ? `<div class="tp-loading">${L("Förhandstitten kunde inte visas.", "The preview could not be shown.")}</div>` : "") +
      `<div class="tp-top"><span class="tp-kicker">${L("FÖRHANDSTITT PÅ UTSLAGET", "TEE SHOT PREVIEW")} · ${esc(this.o.courseName)}</span></div>` +
      `<div class="tp-bar" role="dialog" aria-label="${esc(L("Förhandstitt på utslaget", "Tee shot preview"))}">` +
      `<button type="button" class="tp-step" data-tp="prev" aria-label="${esc(L("Föregående hål", "Previous hole"))}" title="${esc(L("Föregående hål", "Previous hole"))}">◀</button>` +
      `<div class="tp-info">` +
      `<div class="tp-badge">${esc(badge)}${tee ? `<i class="tp-tee-dot" style="background:${tee.css}" title="${esc(L(tee.sv, tee.en))}"></i>` : ""}</div>` +
      `<div class="tp-sub">${esc(name)}${name && zone ? " · " : ""}${esc(zone)}<span class="tp-count"> · ${meta?.holeNumber ?? ""}/${meta?.holeCount ?? ""}</span></div>` +
      `</div>` +
      `<button type="button" class="tp-step" data-tp="next" aria-label="${esc(L("Nästa hål", "Next hole"))}" title="${esc(L("Nästa hål", "Next hole"))}">▶</button>` +
      `<button type="button" class="tp-back" data-tp="back">↩ ${L("Tillbaka till Rundinställningar", "Back to Round Settings")}</button>` +
      `</div>`;
    const stage = this.root.querySelector("[data-tp-stage]");
    if (canvas && stage) stage.append(canvas);
    if (this.still || this.loader) this.ensureLayers();
    void loading;
  }

  // ---------------------------------------------------------------- web ----

  private openWeb(): void {
    const canvas = document.createElement("canvas");
    canvas.className = "tp-canvas";
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(PREVIEW_FOV, 16 / 9, 0.25, 2400);
    this.resize();
    const loop = (): void => {
      if (this.closed) return;
      this.raf = requestAnimationFrame(loop);
      if (!this.renderer || !this.scene || !this.camera || !this.terrain) return;
      const t = (performance.now() - this.started) / 1000;
      this.terrain.update(t);
      this.foliage?.update(t);
      if (this.realistic && previewStyle(this.o.courseId) === "realistic") this.realistic.render(this.renderer);
      else this.renderer.render(this.scene, this.camera);
    };
    this.raf = requestAnimationFrame(loop);
  }

  private clearWebHole(): void {
    if (this.scene && this.terrain) this.scene.remove(this.terrain.group);
    if (this.scene && this.foliage) this.scene.remove(this.foliage.group);
    this.terrain?.dispose();
    this.foliage?.dispose();
    this.terrain = null;
    this.foliage = null;
  }

  private showWeb(meta: TeePreviewMeta): void {
    const scene = this.scene;
    const camera = this.camera;
    if (!scene || !camera || !this.renderer) return;
    const field = previewField(meta.courseId, meta.holeNumber);
    if (!field) return;
    const style = previewStyle(meta.courseId);
    // The photoreal controller owns the sky dome and the bounce light. Hand the scene back
    // before the old hole's lights are cleared: otherwise those lights are stripped here and
    // setEnabled(true) below is a no-op (already enabled), so every hole after the first is dark.
    if (this.realistic?.isEnabled) this.realistic.setEnabled(false, []);
    this.clearWebHole();
    if (this.sky) {
      scene.remove(this.sky);
      this.sky.geometry.dispose();
      (this.sky.material as THREE.Material).dispose();
      this.sky = null;
    }
    for (const l of [...scene.children]) if (l instanceof THREE.Light || (l as THREE.Object3D & { isLight?: boolean }).isLight) scene.remove(l);

    const palette = getEffectivePalette(meta.courseId === "wind-gate" ? "magic-golf" : meta.courseId as CourseThemeId, style);
    const hemi = new THREE.HemisphereLight(palette.hemiSky, palette.hemiGround, palette.hemiIntensity);
    const sun = new THREE.DirectionalLight(palette.sunColor, palette.sunIntensity);
    const midX = (field.hole.teePos[0] + field.hole.greenPos[0]) * 0.5;
    const midZ = (field.hole.teePos[1] + field.hole.greenPos[1]) * 0.5;
    const az = field.teeHeading + 0.84;
    sun.position.set(midX + Math.sin(az) * 104, 56, midZ + Math.cos(az) * 104);
    sun.target.position.set(midX, 0, midZ);
    sun.castShadow = true;
    const sm = style === "realistic" ? 4096 : 2048;
    sun.shadow.mapSize.set(sm, sm);
    Object.assign(sun.shadow.camera, { near: 10, far: 270, left: -78, right: 78, top: 82, bottom: -82 });
    sun.shadow.bias = -0.00035;
    scene.add(hemi, sun, sun.target);

    this.terrain = buildCourseTerrain(field, 0, style);
    this.foliage = buildCourseFoliage(field, style);
    scene.add(this.terrain.group, this.foliage.group);

    if (style === "realistic") {
      if (!this.realistic) this.realistic = new RealisticSceneController(scene, camera);
      this.realistic.setTheme(meta.courseId === "wind-gate" ? "magic-golf" : meta.courseId as CourseThemeId);
      this.realistic.setTimeOfDay(getRoundSetup().timeOfDay);
      this.realistic.setEnabled(true, [hemi, sun]);
      this.realistic.setSunFromHeading(field.teeHeading);
      this.realistic.setBall(new THREE.Vector3(meta.tee.x, field.sampleHeight(meta.tee.x, meta.tee.z) + 0.02, meta.tee.z), 0.0213, true);
    } else {
      this.realistic?.setEnabled(false, [hemi, sun]);
      this.sky = createSkyDome(palette.skyTop, palette.skyHorizon, palette.skyBottom);
      scene.add(this.sky);
      scene.fog = new THREE.Fog(palette.fogColor, palette.fogNear, palette.fogFar);
    }
    this.placeWebCamera(field, meta);
  }

  private placeWebCamera(field: CourseField, meta: TeePreviewMeta): void {
    const camera = this.camera;
    if (!camera) return;
    const pose = teeCameraPose(field, meta.tee.x, meta.tee.z, camera.aspect);
    camera.fov = pose.fov;
    camera.position.set(...pose.cam);
    camera.lookAt(...pose.look);
    camera.updateProjectionMatrix();
    if (this.sky) this.sky.position.copy(camera.position);
  }

  private resize(): void {
    if (this.closed) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (this.renderer && this.camera) {
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / Math.max(1, h);
      this.camera.updateProjectionMatrix();
      const field = previewField(this.o.courseId, this.hole);
      if (field && this.meta && this.terrain) this.placeWebCamera(field, this.meta);
    }
    if (this.hq && this.meta) {
      const field = previewField(this.o.courseId, this.hole);
      if (field) this.pose = teeCameraPose(field, this.meta.tee.x, this.meta.tee.z, w / Math.max(1, h));
    }
  }

  // ----------------------------------------------------------------- hq ----

  private openHq(): void {
    this.hadOverlay = document.documentElement.classList.contains("hq-overlay-active");
    this.hadBodyOverlay = document.body.classList.contains("hq-overlay-active");
    document.documentElement.classList.add("sw-tee-preview-hq");
    try {
      const socket = new WebSocket(`${HQ_ORIGIN.replace("http", "ws")}/hq/link?role=game&host=1`);
      this.socket = socket;
      socket.onclose = () => {
        if (this.socket === socket) this.socket = null;
      };
      // Unreal reports {type:"shown", key} once the hole is built and the picture has settled.
      socket.onmessage = (e) => {
        let m: { type?: string; key?: string; connected?: boolean };
        try {
          m = JSON.parse(String(e.data));
        } catch {
          return;
        }
        if (m.type === "shown" && this.hqKey && m.key === this.hqKey) this.finishLoad(this.token);
        else if (m.type === "view" && m.connected === false && this.hqKey) this.finishLoad(this.token, 0);
      };
    } catch {
      this.socket = null;
    }
    this.frameTimer = window.setInterval(() => this.sendHqFrame(), 1000 / 30);
  }

  private async showHq(meta: TeePreviewMeta, mine: number): Promise<void> {
    const field = previewField(meta.courseId, meta.holeNumber);
    if (!field) return;
    try {
      const season = getSeason(meta.courseId === "autumn-ridge" ? "autumn" : "summer");
      const az = field.teeHeading + 0.84;
      const sun = new THREE.Vector3(Math.sin(az) * 104, 56, Math.cos(az) * 104).normalize();
      const extraTees: HqTeeMarker[] = [
        { id: meta.teeId, x: meta.tee.x, y: field.sampleHeight(meta.tee.x, meta.tee.z), z: meta.tee.z, heading: meta.heading, ahead: 0 },
      ];
      const key = `${field.hole.skyIslands ? "wind-gate/" : ""}preview/${meta.courseId}/${meta.holeNumber}/${season}/${getRoundSetup().timeOfDay}/${meta.teeId}/${mine}`;
      const body = buildHqHole(field, key, {
        autumn: season === "autumn",
        timeOfDay: getRoundSetup().timeOfDay,
        sun: { x: sun.x, y: sun.y, z: sun.z },
        extraTees,
      });
      this.pose = teeCameraPose(field, meta.tee.x, meta.tee.z, window.innerWidth / Math.max(1, window.innerHeight));
      this.hqKey = key;
      await fetch(`${HQ_ORIGIN}/hq/hole?key=${encodeURIComponent(key)}`, { method: "POST", body });
      if (this.closed || mine !== this.token) return;
      // Unreal has the hole: let it show through the page
      document.documentElement.classList.add("hq-overlay-active");
      // The menu's Three.js canvas (#view, sky blue) is only hidden by body.hq-overlay-active,
      // and the body must be transparent too, or it covers the Unreal picture.
      document.body.classList.add("hq-overlay-active");
      this.sendHqFrame();
      this.renderBar(meta, false);
      // (the overlay stays until Unreal says "shown" for this key, or the safety timeout)
    } catch (err) {
      console.warn("tee preview (HQ) failed", err);
      if (!this.closed && mine === this.token) this.failLoad(mine);
    }
  }

  private sendHqFrame(): void {
    const pose = this.pose;
    const meta = this.meta;
    const s = this.socket;
    if (!pose || !meta || !s || s.readyState !== WebSocket.OPEN || !this.hqKey) return;
    if (s.bufferedAmount >= 16384) return;
    s.send(
      JSON.stringify({
        type: "frame",
        t: (performance.now() - this.started) / 1000,
        ball: pose.ball,
        ballR: 0.0213,
        flying: false,
        cam: pose.cam,
        look: pose.look,
        fov: pose.fov,
        wind: [0, 0],
        title: "",
        info: "",
        toPin: meta.lengthM,
        shot: "",
        callout: "",
        over: false,
        lang: getLocale() === "en" ? "en" : "sv",
        holeNum: meta.holeNumber,
        par: meta.par,
      }),
    );
  }

  // -------------------------------------------------------------- close ----

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.token++;
    window.removeEventListener("keydown", this.onKey, true);
    window.removeEventListener("resize", this.onResize);
    cancelAnimationFrame(this.raf);
    window.clearInterval(this.frameTimer);
    this.teardownLoader();
    if (this.hq) {
      const s = this.socket;
      this.socket = null;
      if (s) {
        s.onclose = null;
        // (the server clears the hole in Unreal when the hosted game link closes)
        try {
          if (s.readyState === WebSocket.OPEN) s.send('{"type":"clear"}');
        } catch {
          // ignore
        }
        s.close();
      }
      document.documentElement.classList.remove("sw-tee-preview-hq");
      if (!this.hadOverlay) document.documentElement.classList.remove("hq-overlay-active");
      if (!this.hadBodyOverlay) document.body.classList.remove("hq-overlay-active");
    }
    this.clearWebHole();
    if (this.sky) {
      this.sky.geometry.dispose();
      (this.sky.material as THREE.Material).dispose();
      this.sky = null;
    }
    this.realistic?.dispose();
    this.realistic = null;
    if (this.renderer) {
      this.renderer.dispose();
      this.renderer.forceContextLoss();
      this.renderer = null;
    }
    this.scene = null;
    this.root.remove();
    this.o.onClose();
  }
}
