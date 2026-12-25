import { L } from "../i18n/index";
import {
  ASSIST_LEVELS,
  BOOST_STEPS,
  GRAVITY_PRESETS,
  getBallDynamics,
  setBallDynamics,
  type AssistLevel,
  type GravityPreset,
} from "../modes/fantasy/course/ballDynamics";
import {
  getCourseLookPreset,
  getGolfLaunchOptions,
  setCourseLookPreset,
  setGolfLaunchOptions,
  type CourseLookPreset,
  type GimmeDistanceM,
} from "../modes/fantasy/course/golfLaunchOptions";
import type { WindMode } from "../modes/fantasy/course/courseWind";
import {
  getRoundSetup,
  PLAYER_COLORS,
  playerAssistLevel,
  setRoundPlayer,
  setRoundSetup,
  STROKE_CAPS,
  TIMES_OF_DAY,
  type StrokeCap,
  type TimeOfDay,
} from "../modes/fantasy/course/roundSetup";
import { TEE_CHOICES, TEE_INFO, type TeeChoice } from "../modes/fantasy/course/courseTees";
import { courseTeeTotal, metresLabel, renderCourseLayoutHtml } from "./courseLayoutMap";
import { ensureSwingFocusStyle, NAME_PRESETS, SWING_FOCUS_CLASS, swingHintHtml } from "./swingFocus";

// ============================================================================
// Round Settings: the screen between choosing a course and playing it, after
// GSPro's. Three tabs - PLAYERS (how many, names, colour, adult / child and
// forgiveness level per player), MATCH (round, course and assistance in three
// cards) and HOLES (the layout of the course; pick the hole to start on).
// Every control writes straight to the shared settings the round reads.
// ============================================================================

export type RoundSettingsCallbacks = {
  onPlay: () => void;
  onClose: () => void;
  onRange?: () => void;
};

type Tab = "players" | "match" | "holes";

const LEVEL_NAMES: Record<AssistLevel, [string, string]> = {
  1: ["Pro / Original", "Pro / Original"],
  2: ["Klubbspelare", "Club player"],
  3: ["Familj / Barn", "Family / Kids"],
  4: ["Superhjälp", "Super assist"],
  5: ["Hole-in-One / Magnet", "Hole-in-One / Magnet"],
};
const LEVEL_BLURBS: Record<AssistLevel, [string, string]> = {
  1: ["100 % rå launch monitor-fysik, ingen hjälp", "100 % raw launch-monitor physics, no help"],
  2: ["Lätt riktningshjälp, mjukare slice och hook", "A little help with direction, softer slice and hook"],
  3: ["Generös sikthjälp, fria droppar, större kopp", "Generous aim help, free drops, a wider cup"],
  4: ["Stark riktningskorrigering och extra carry mot green", "Strong direction correction and extra carry towards the green"],
  5: ["Bollen dras magnetiskt mot flaggan", "The ball is drawn to the flag like a magnet"],
};
const GRAVITY_LABEL: Record<GravityPreset, [string, string]> = {
  normal: ["Normal 1.0g", "Normal 1.0g"],
  arcade: ["Arkad 0.75g", "Arcade 0.75g"],
  moon: ["Måne 0.45g", "Moon 0.45g"],
  heavy: ["Tung 1.2g", "Heavy 1.2g"],
};

function esc(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);
}

const SPACE_GRAVITY_CHOSEN = "swingworld.spaceHop.gravity";
const GRAVITY_BEFORE_SPACE = "swingworld.spaceHop.gravityBefore";

function readFlag(key: string): string | null {
  try {
    return typeof window !== "undefined" ? window.localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function storeFlag(key: string, value: string | null): void {
  try {
    if (typeof window === "undefined") return;
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // storage is optional
  }
}

// ---------------------------------------------------------------------------
// Live previews under Spelform, Gimme and Tid på dagen: a one-line explanation
// of the game format, a small top-down green that shows how big the gimme
// circle is next to a putter (~1 m), and a little sky scene for the time of day.
// ---------------------------------------------------------------------------

const FORMAT_BLURB: Record<string, [string, string]> = {
  stroke: ["Lägst totalt antal slag över hela rundan vinner.", "Lowest total strokes across the full round wins."],
  skins: ["Varje hål är värt 1 poäng (skin) – vid delat hål rullar potten vidare till nästa hål!", "Each hole is worth 1 point (skin) — tied holes carry over to the next hole!"],
  match: ["Vinn flest enskilda hål mot motståndarna – varje hål avgörs 1–0.", "Win the most individual holes head-to-head — each hole is decided 1–0."],
};

function formatPreviewHtml(format: string): string {
  const b = FORMAT_BLURB[format] ?? FORMAT_BLURB.stroke;
  return `<div class="rs-format-blurb" data-rs-format-blurb="${esc(format)}">${L(b[0], b[1])}</div>`;
}

const GIMME_BLURB: Record<string, [string, string]> = {
  "0": ["Alla puttar slås ända ner i koppen.", "Every putt must be holed out."],
  "1.5": ["≈ 1,5 putterlängder från flaggan — bara riktigt korta puttar ges.", "≈ 1.5 putter lengths — only tap-ins are conceded."],
  "2": ["≈ 2 putterlängder — lagom för smidigt spel.", "≈ 2 putter lengths — balanced pace of play."],
  "3": ["≈ 3 putterlängder — generös cirkel, få krångliga puttar.", "≈ 3 putter lengths — generous circle, fewer tricky putts."],
  none: ["Auto-putt så fort bollen stannar på green (+1 inom 2,5 m, annars +2/+3).", "Auto-putt as soon as the ball rests on the green (+1 within 2.5 m, else +2/+3)."],
};

/** Top-down mini green. The green is drawn about 9 m across, so 1 m ≈ 6.2 px and the 3 m circle stays inside. */
function gimmeGreenSvg(gimme: number): string {
  const cx = 58;
  const cy = 22;
  const pxPerM = 6.2;
  const none = gimme < 0;
  const r = gimme > 0 ? gimme * pxPerM : 0;
  const ring =
    r > 0
      ? `<circle cx="${cx}" cy="${cy}" r="${r.toFixed(1)}" fill="rgba(255,214,90,.24)" stroke="#ffd65a" stroke-width="1.5" stroke-dasharray="3 2"/>` +
        `<circle cx="${(cx + r * 0.7).toFixed(1)}" cy="${(cy - r * 0.7).toFixed(1)}" r="1.8" fill="#fff" stroke="#334155" stroke-width=".5"/>`
      : `<circle cx="${cx}" cy="${cy}" r="4.6" fill="none" stroke="rgba(255,255,255,.55)" stroke-width=".9" stroke-dasharray="1.6 1.4"/>`;
  const whole = none
    ? `<path d="M14 23 C12 9 34 3 58 4 C86 3 104 10 102 23 C104 37 84 42 58 41 C32 42 12 37 14 23 Z" fill="rgba(255,214,90,.38)" stroke="#ffd65a" stroke-width="1.8"/>` +
      `<circle cx="90" cy="10" r="6.5" fill="#22c55e" stroke="#fff" stroke-width="1.2"/>` +
      `<path d="M86.8 10.2 l2.2 2.2 l4.2 -4.4" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`
    : "";
  // a putter lying along the bottom: its length is the ~1 m reference
  const x0 = 14;
  const x1 = x0 + pxPerM;
  const putter =
    `<g>` +
    `<line x1="${x0}" y1="48" x2="${(x1 - 1.6).toFixed(1)}" y2="48" stroke="#f1f5f9" stroke-width="1.4" stroke-linecap="round"/>` +
    `<rect x="${(x1 - 1.8).toFixed(1)}" y="46.2" width="2.6" height="3.6" rx=".7" fill="#f8fafc"/>` +
    `<line x1="${x0}" y1="46" x2="${x0}" y2="50" stroke="#f1f5f9" stroke-width=".9"/>` +
    `<line x1="${x1.toFixed(1)}" y1="46" x2="${x1.toFixed(1)}" y2="50" stroke="#f1f5f9" stroke-width=".9"/>` +
    `<text x="${(x1 + 3).toFixed(1)}" y="50.6" font-size="7" font-weight="800" fill="#f8fafc" font-family="inherit">≈ 1 m</text>` +
    `</g>`;
  return (
    `<svg class="rs-gimme-svg" viewBox="0 0 116 54" width="116" height="54" aria-hidden="true">` +
    `<defs><radialGradient id="rsGreenGrad" cx="50%" cy="45%" r="65%"><stop offset="0" stop-color="#7ed36a"/><stop offset="1" stop-color="#3f9a45"/></radialGradient></defs>` +
    `<rect x="0" y="0" width="116" height="54" rx="5" fill="#1f5a2c"/>` +
    `<path d="M10 23 C8 7 32 1 58 2 C88 1 108 8 106 23 C108 39 86 45 58 44 C30 45 8 39 10 23 Z" fill="#2f7a36"/>` +
    `<path d="M14 23 C12 9 34 3 58 4 C86 3 104 10 102 23 C104 37 84 42 58 41 C32 42 12 37 14 23 Z" fill="url(#rsGreenGrad)"/>` +
    whole +
    ring +
    `<ellipse cx="${cx}" cy="${cy + 0.5}" rx="2.6" ry="2.1" fill="#0b1220"/>` +
    `<line x1="${cx}" y1="${cy}" x2="${cx}" y2="${cy - 15}" stroke="#f8fafc" stroke-width="1.1"/>` +
    `<path d="M${cx} ${cy - 15} l8.5 2.8 l-8.5 2.8 Z" fill="#ef4444"/>` +
    putter +
    `</svg>`
  );
}

function gimmePreviewHtml(gimme: number): string {
  const key = gimme < 0 ? "none" : String(gimme);
  const b = GIMME_BLURB[key] ?? GIMME_BLURB["0"];
  return (
    `<div class="rs-preview rs-gimme-preview" data-rs-gimme-preview="${key}">` +
    gimmeGreenSvg(gimme) +
    `<div class="rs-preview-text">${L(b[0], b[1])}</div></div>`
  );
}

const TIME_BLURB: Record<TimeOfDay, [string, string]> = {
  day: ["Klart, ljust dagsljus och högt stående sol.", "Bright, crisp daylight with high sun."],
  morning: ["Svalt, friskt morgonljus med mjukt dis.", "Fresh, cool morning light with soft mist."],
  afternoon: ["Varmt eftermiddagsljus med längre skuggor.", "Warm afternoon sun with longer shadows."],
  evening: ["Låg kvällssol och gyllene skymningsljus.", "Low evening sun and rich golden-hour glow."],
};

type SkyScene = {
  sky: [string, string, string];
  sun: [number, number];
  sunColor: string;
  glow: number;
  cloud: string;
  mist: number;
  far: string;
  near: string;
  shadow: number;
};

const SKY_SCENES: Record<TimeOfDay, SkyScene> = {
  day: { sky: ["#2f86e6", "#6fb4f2", "#c9e8ff"], sun: [96, 9], sunColor: "#fffbe6", glow: 9, cloud: "#ffffff", mist: 0, far: "#5cb35a", near: "#3f9a45", shadow: 5 },
  morning: { sky: ["#8fb4dc", "#e9c9cf", "#fbe6cf"], sun: [30, 27], sunColor: "#fff1cf", glow: 12, cloud: "#fdf2ee", mist: 0.55, far: "#7fae86", near: "#5f9a6a", shadow: 20 },
  afternoon: { sky: ["#3b86d8", "#86b8e6", "#f6dfb0"], sun: [112, 18], sunColor: "#fff4c8", glow: 11, cloud: "#fffaf0", mist: 0, far: "#6cb356", near: "#4a9c42", shadow: 15 },
  evening: { sky: ["#4a5fa8", "#e08a6a", "#ffc46b"], sun: [40, 31], sunColor: "#ffd27a", glow: 16, cloud: "#ffd9b8", mist: 0.15, far: "#6d8a4a", near: "#4f7338", shadow: 34 },
};

function skySceneSvg(t: TimeOfDay): string {
  const s = SKY_SCENES[t] ?? SKY_SCENES.day;
  const id = `rsSky-${t}`;
  const [sx, sy] = s.sun;
  // shadow falls away from the sun, longer the lower the sun stands
  const dir = sx < 75 ? 1 : -1;
  const tx = 62;
  const ty = 41;
  const shadow =
    `<ellipse cx="${tx + dir * s.shadow * 0.5}" cy="${ty + 1}" rx="${s.shadow * 0.55 + 3}" ry="1.8" fill="rgba(10,30,20,${t === "day" ? 0.22 : 0.32})"/>`;
  const tree = `<rect x="${tx - 0.8}" y="${ty - 8}" width="1.6" height="8" fill="#5b3a22"/><circle cx="${tx}" cy="${ty - 11}" r="5" fill="${t === "evening" ? "#3f6a33" : "#2f7d3a"}"/>`;
  const mist = s.mist > 0 ? `<rect x="0" y="28" width="150" height="9" fill="#ffffff" opacity="${s.mist * 0.6}"/>` : "";
  return (
    `<svg class="rs-sky-svg" viewBox="0 0 150 52" width="150" height="52" preserveAspectRatio="xMidYMid slice" aria-hidden="true">` +
    `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${s.sky[0]}"/><stop offset=".6" stop-color="${s.sky[1]}"/><stop offset="1" stop-color="${s.sky[2]}"/></linearGradient>` +
    `<radialGradient id="${id}-g"><stop offset="0" stop-color="${s.sunColor}" stop-opacity=".85"/><stop offset="1" stop-color="${s.sunColor}" stop-opacity="0"/></radialGradient></defs>` +
    `<rect width="150" height="52" fill="url(#${id})"/>` +
    `<circle cx="${sx}" cy="${sy}" r="${s.glow}" fill="url(#${id}-g)"/>` +
    `<circle cx="${sx}" cy="${sy}" r="4.2" fill="${s.sunColor}"/>` +
    `<g fill="${s.cloud}" opacity=".85"><ellipse cx="52" cy="13" rx="11" ry="3.2"/><ellipse cx="58" cy="11" rx="6" ry="3.4"/><ellipse cx="124" cy="22" rx="9" ry="2.6"/></g>` +
    `<path d="M0 36 Q30 28 62 33 T150 31 L150 52 L0 52 Z" fill="${s.far}"/>` +
    mist +
    `<path d="M0 43 Q40 37 80 41 T150 40 L150 52 L0 52 Z" fill="${s.near}"/>` +
    `<path d="M70 52 Q92 44 118 46 L150 45 L150 52 Z" fill="${t === "evening" ? "#c9b27a" : "#d8cf9a"}" opacity=".9"/>` +
    shadow +
    tree +
    `<line x1="20" y1="46" x2="20" y2="36" stroke="#f8fafc" stroke-width=".9"/><path d="M20 36 l5 1.6 l-5 1.6 Z" fill="#ef4444"/>` +
    `</svg>`
  );
}

function timePreviewHtml(t: TimeOfDay): string {
  const b = TIME_BLURB[t] ?? TIME_BLURB.day;
  return (
    `<div class="rs-preview rs-time-preview" data-rs-time-preview="${t}">` +
    skySceneSvg(t) +
    `<div class="rs-preview-text">${L(b[0], b[1])}</div></div>`
  );
}

export class RoundSettingsScreen {
  /** The control the swing cursor is on (see swingFocus.ts); null until a swing has been played here. */
  private swingKey: string | null = null;
  private readonly root: HTMLDivElement;
  private readonly callbacks: RoundSettingsCallbacks;
  private tab: Tab = "match";
  private open_ = false;
  private courseId = "";
  private courseName = "";
  private hasRange = false;

  constructor(parent: HTMLElement, callbacks: RoundSettingsCallbacks) {
    this.callbacks = callbacks;
    const root = document.createElement("div");
    root.className = "rs-screen hidden";
    root.dataset.rsScreen = "1";
    this.root = root;
    parent.appendChild(root);
    // nothing in here may reach the world-menu surface behind (it treats taps as shots)
    for (const ev of ["pointerdown", "mousedown", "touchstart"]) root.addEventListener(ev, (e) => e.stopPropagation());
    root.addEventListener("click", (e) => {
      e.stopPropagation();
      const el = (e.target as HTMLElement).closest<HTMLElement>("[data-rs]");
      if (el) this.act(el.dataset.rs ?? "");
    });
    root.addEventListener("input", (e) => {
      const t = e.target as HTMLInputElement;
      if (t.dataset.rsName !== undefined) setRoundPlayer(Number(t.dataset.rsName), { name: t.value });
    });
    root.addEventListener("change", (e) => {
      const t = e.target as HTMLSelectElement;
      if (t.dataset.rsLevel !== undefined) {
        setRoundPlayer(Number(t.dataset.rsLevel), { assist: t.value === "" ? null : (Number(t.value) as AssistLevel) });
        this.render();
      } else if (t.dataset.rsTee !== undefined) {
        setRoundPlayer(Number(t.dataset.rsTee), { tee: t.value === "" ? null : (t.value as TeeChoice) });
        this.render();
      } else if (t.dataset.rsStart !== undefined) {
        setGolfLaunchOptions({ startHole: Number(t.value) });
        this.render();
      }
    });
    root.addEventListener("keydown", (e) => e.stopPropagation());
    window.addEventListener(
      "keydown",
      (e) => {
        if (!this.open_) return;
        const typing = (e.target as HTMLElement | null)?.tagName === "INPUT";
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopImmediatePropagation();
          this.close();
        } else if (e.key === "Enter" && !typing) {
          e.preventDefault();
          e.stopImmediatePropagation();
          this.play();
        } else if (!typing) {
          // the course list behind must not react to arrows, space or letters while this is open
          e.stopImmediatePropagation();
        }
      },
      true,
    );
  }

  isOpen(): boolean {
    return this.open_;
  }

  /**
   * Space Hop is the low-gravity course, but the gravity that is set is the gravity you get: there
   * is nothing hidden on top. So the course only pre-selects Moon — the player's last own choice for
   * it if there is one — and going to any other course puts back what was set before.
   */
  private suggestCourseGravity(courseId: string): void {
    const before = readFlag(GRAVITY_BEFORE_SPACE);
    if (courseId === "space-hop") {
      // Already on this course since the suggestion was made: whatever is set now (also from the
      // in-round menu) is the player's doing and stays.
      if (before !== null) return;
      const own = readFlag(SPACE_GRAVITY_CHOSEN);
      const want = (own && (GRAVITY_PRESETS as readonly string[]).includes(own) ? own : "moon") as GravityPreset;
      const now = getBallDynamics().gravity;
      if (now !== want) {
        if (before === null) storeFlag(GRAVITY_BEFORE_SPACE, now);
        setBallDynamics({ gravity: want });
      }
    } else if (before !== null) {
      if ((GRAVITY_PRESETS as readonly string[]).includes(before)) setBallDynamics({ gravity: before as GravityPreset });
      storeFlag(GRAVITY_BEFORE_SPACE, null);
    }
  }

  open(course: { id: string; name: string; accent?: string; hasRange?: boolean }): void {
    this.courseId = course.id;
    this.suggestCourseGravity(course.id);
    this.courseName = course.name;
    this.hasRange = Boolean(course.hasRange);
    this.root.style.setProperty("--course-accent", course.accent ?? "#1d8cf8");
    this.swingKey = null;
    this.open_ = true;
    this.root.classList.remove("hidden");
    this.render();
  }

  close(): void {
    if (!this.open_) return;
    this.open_ = false;
    this.root.classList.add("hidden");
    this.callbacks.onClose();
  }

  /** The cursor is put on PLAY (the screen was opened with a swing: one more to the right starts the round). */
  showSwingFocus(): void {
    if (!this.open_) return;
    ensureSwingFocusStyle();
    this.swingKey = "rs:play";
    this.applySwingFocus();
  }

  /**
   * Played with the ball: a swing to the left moves the cursor on to the next control, a swing to the
   * right uses the one it is on (a button is pressed, a list steps to its next value, a name steps to
   * the next one to pick from). The cursor starts on PLAY.
   */
  swing(side: "left" | "right"): void {
    if (!this.open_) return;
    ensureSwingFocusStyle();
    const items = this.swingItems();
    if (items.length === 0) return;
    let at = items.findIndex((it) => it.key === this.swingKey);
    if (at < 0) {
      at = 0;
      this.swingKey = items[0].key;
      if (side === "left") {
        // the first swing to the left only shows where the cursor is
        this.applySwingFocus();
        return;
      }
    }
    if (side === "left") {
      this.swingKey = items[(at + 1) % items.length].key;
      this.applySwingFocus();
      return;
    }
    const el = items[at].el;
    if (el instanceof HTMLSelectElement) {
      el.selectedIndex = (el.selectedIndex + 1) % Math.max(1, el.options.length);
      el.dispatchEvent(new Event("change", { bubbles: true }));
    } else if (el instanceof HTMLInputElement) {
      el.value = NAME_PRESETS[(NAME_PRESETS.indexOf(el.value.trim()) + 1) % NAME_PRESETS.length];
      el.dispatchEvent(new Event("input", { bubbles: true }));
    } else {
      this.act(el.dataset.rs ?? "");
    }
    if (this.open_) this.applySwingFocus();
  }

  /** Everything the cursor can stand on, PLAY first, then as laid out on the screen. */
  private swingItems(): { key: string; el: HTMLElement }[] {
    const items = Array.from(this.root.querySelectorAll<HTMLElement>("[data-rs], select[data-rs-level], select[data-rs-tee], select[data-rs-start], input[data-rs-name]"))
      .filter((el) => !(el as HTMLButtonElement).disabled && el.offsetParent !== null)
      .map((el) => ({
        el,
        key:
          el.dataset.rs !== undefined ? "rs:" + el.dataset.rs
          : el.dataset.rsLevel !== undefined ? "level:" + el.dataset.rsLevel
          : el.dataset.rsTee !== undefined ? "ptee:" + el.dataset.rsTee
          : el.dataset.rsName !== undefined ? "name:" + el.dataset.rsName
          : "start",
      }));
    const play = items.findIndex((it) => it.key === "rs:play");
    if (play > 0) items.unshift(...items.splice(play, 1));
    return items;
  }

  private applySwingFocus(): void {
    this.root.querySelectorAll("." + SWING_FOCUS_CLASS).forEach((el) => el.classList.remove(SWING_FOCUS_CLASS));
    if (this.swingKey === null) return;
    const item = this.swingItems().find((it) => it.key === this.swingKey);
    item?.el.classList.add(SWING_FOCUS_CLASS);
    item?.el.scrollIntoView?.({ block: "nearest" });
    if (!this.root.querySelector("[data-swing-hint]")) this.root.insertAdjacentHTML("beforeend", swingHintHtml());
  }

  private play(): void {
    this.open_ = false;
    this.root.classList.add("hidden");
    this.callbacks.onPlay();
  }

  private act(action: string): void {
    const i = action.indexOf(":");
    const key = i < 0 ? action : action.slice(0, i);
    const val = i < 0 ? "" : action.slice(i + 1);
    switch (key) {
      case "back":
        this.close();
        return;
      case "play":
        this.play();
        return;
      case "range":
        this.open_ = false;
        this.root.classList.add("hidden");
        this.callbacks.onRange?.();
        return;
      case "tab":
        this.tab = val as Tab;
        break;
      case "count":
        setGolfLaunchOptions({ playerCount: Number(val) });
        break;
      case "color": {
        const idx = Number(val);
        const cur = getRoundSetup().players[idx]?.color;
        const next = PLAYER_COLORS[(PLAYER_COLORS.indexOf(cur) + 1) % PLAYER_COLORS.length];
        setRoundPlayer(idx, { color: next });
        break;
      }
      case "adult":
        setRoundPlayer(Number(val), { assist: 1 });
        break;
      case "child":
        setRoundPlayer(Number(val), { assist: 3 });
        break;
      case "start":
        setGolfLaunchOptions({ startHole: Number(val) });
        break;
      case "gimme":
        setGolfLaunchOptions({ gimmeDistanceM: (val === "none" ? -1 : Number(val)) as GimmeDistanceM });
        break;
      case "mull":
        setRoundSetup({ mulligans: val === "1" });
        break;
      case "format":
        if (val === "stroke" || val === "skins" || val === "match") setRoundSetup({ format: val });
        break;
      case "cap":
        setRoundSetup({ strokeCap: (val === "auto" ? "auto" : Number(val)) as StrokeCap });
        break;
      case "look":
        setCourseLookPreset(val as CourseLookPreset);
        break;
      case "time":
        setRoundSetup({ timeOfDay: val as TimeOfDay, timeOfDayPicked: true });
        break;
      case "wind":
        setGolfLaunchOptions({ windMode: val as WindMode });
        break;
      case "chars":
        setRoundSetup({ characters: val === "1" });
        break;
      case "tee":
        // one tee for everybody: clears the per-player picks
        setRoundSetup({ tee: val as TeeChoice });
        for (let p = 0; p < 4; p++) setRoundPlayer(p, { tee: null });
        break;
      case "gravity":
        setBallDynamics({ gravity: val as GravityPreset });
        // from now on this is the player's own choice for this course
        if (this.courseId === "space-hop") storeFlag(SPACE_GRAVITY_CHOSEN, val);
        storeFlag(GRAVITY_BEFORE_SPACE, null);
        break;
      case "assist":
        // one level for everybody: clears the per-player picks
        setBallDynamics({ assist: Number(val) as AssistLevel });
        for (let p = 0; p < 4; p++) setRoundPlayer(p, { assist: null });
        break;
      case "boost":
        setBallDynamics({ boostPct: Number(val) });
        break;
      default:
        return;
    }
    this.render();
  }

  private render(): void {
    const o = getGolfLaunchOptions();
    const dyn = getBallDynamics();
    const setup = getRoundSetup();
    const sv = L("sv", "en") === "sv";
    const seg = (key: string, opts: { v: string; label: string; title?: string }[], current: string, cls = ""): string =>
      `<div class="rs-seg ${cls}">` +
      opts.map((x) => `<button type="button" class="rs-seg-btn${x.v === current ? " active" : ""}" data-rs="${key}:${x.v}"${x.title ? ` title="${esc(x.title)}"` : ""}>${x.label}</button>`).join("") +
      `</div>`;
    const row = (label: string, control: string, hint = ""): string =>
      `<div class="rs-row"><div class="rs-label">${label}${hint ? `<small>${hint}</small>` : ""}</div><div class="rs-control">${control}</div></div>`;
    const tabBtn = (t: Tab, label: string): string => `<button type="button" class="rs-tab${this.tab === t ? " active" : ""}" data-rs="tab:${t}">${label}</button>`;

    // the tees, each with the length of this course from it
    const teeName = (t: TeeChoice): string => (t === "auto" ? L("Efter nivå", "By level") : L(TEE_INFO[t].sv, TEE_INFO[t].en));
    const teeLen = (t: TeeChoice, level: AssistLevel): string => {
      const m = courseTeeTotal(this.courseId, t, level);
      return m === null ? "" : metresLabel(m);
    };
    const ownTees = setup.players.slice(0, o.playerCount).some((p) => p.tee !== null);
    const teeRow = row(
      L("Tee för alla", "Tee for everyone"),
      `<div class="rs-seg rs-tees">` +
        TEE_CHOICES.map(
          (t) =>
            `<button type="button" class="rs-seg-btn${!ownTees && t === setup.tee ? " active" : ""}" data-rs="tee:${t}">` +
            `<span>${t === "auto" ? "" : `<i class="gsp-tee-dot" style="background:${TEE_INFO[t].css}"></i>`}${teeName(t)}</span>` +
            `<small>${t === "auto" ? L("barn slår närmare", "children closer") : teeLen(t, 1)}</small></button>`,
        ).join("") +
        `</div>`,
      ownTees
        ? L("spelarna har egna tees; välj här för att ge alla samma", "players have their own tees; pick here to give everyone the same")
        : L("hela banans längd från varje tee", "the whole course from each tee"),
    );

    let body = "";
    if (this.tab === "players") {
      const players: string[] = [];
      for (let i = 0; i < o.playerCount; i++) {
        const p = setup.players[i];
        const level = playerAssistLevel(i);
        const levelOpts =
          `<option value=""${p.assist === null ? " selected" : ""}>${L("Som alla", "As everyone")} (${dyn.assist} · ${L(LEVEL_NAMES[dyn.assist][0], LEVEL_NAMES[dyn.assist][1])})</option>` +
          ASSIST_LEVELS.map((lv) => `<option value="${lv}"${p.assist === lv ? " selected" : ""}>${lv} · ${L(LEVEL_NAMES[lv][0], LEVEL_NAMES[lv][1])}</option>`).join("");
        const teeOpts =
          `<option value=""${p.tee === null ? " selected" : ""}>${L("Som alla", "As everyone")} (${teeName(setup.tee)} · ${teeLen(setup.tee, level)})</option>` +
          TEE_CHOICES.map((t) => `<option value="${t}"${p.tee === t ? " selected" : ""}>${teeName(t)} · ${teeLen(t, level)}</option>`).join("");
        players.push(
          `<div class="rs-player" data-rs-player="${i}">` +
            `<button type="button" class="rs-color" style="background:${p.color}" data-rs="color:${i}" title="${L("Byt färg", "Change colour")}"></button>` +
            `<input class="rs-name" data-rs-name="${i}" maxlength="16" value="${esc(p.name)}" placeholder="${L(`Spelare ${i + 1}`, `Player ${i + 1}`)}" spellcheck="false" autocomplete="off" />` +
            `<div class="rs-seg"><button type="button" class="rs-seg-btn${level <= 2 ? " active" : ""}" data-rs="adult:${i}">${L("Vuxen", "Adult")}</button>` +
            `<button type="button" class="rs-seg-btn${level >= 3 ? " active" : ""}" data-rs="child:${i}">${L("Barn", "Child")}</button></div>` +
            `<select class="rs-select" data-rs-level="${i}" title="${L("Hjälpnivå", "Forgiveness level")}">${levelOpts}</select>` +
            `<select class="rs-select" data-rs-tee="${i}" title="${L("Tee", "Tee")}">${teeOpts}</select>` +
            `<div class="rs-player-blurb">${L(LEVEL_BLURBS[level][0], LEVEL_BLURBS[level][1])}</div>` +
            `</div>`,
        );
      }
      body =
        `<div class="rs-card rs-card-wide"><h3>${L("SPELARE", "PLAYERS")}</h3>` +
        row(L("Antal spelare", "Number of players"), seg("count", [1, 2, 3, 4].map((n) => ({ v: String(n), label: String(n) })), String(o.playerCount))) +
        teeRow +
        `<div class="rs-players">${players.join("")}</div>` +
        `<div class="rs-note">${L(
          "Varje spelare har sin egen nivå: pappa kan spela Pro medan barnen spelar Familj eller Magnet i samma runda. Vuxen = nivå 1, Barn = nivå 3; finjustera i listan. Var och en kan också slå från sin egen tee.",
          "Every player has their own level: a parent can play Pro while the children play Family or Magnet in the same round. Adult = level 1, Child = level 3; fine-tune in the list. Each can play from their own tee as well.",
        )}</div></div>`;
    } else if (this.tab === "match") {
      const holeOpts = Array.from({ length: 18 }, (_, k) => `<option value="${k + 1}"${o.startHole === k + 1 ? " selected" : ""}>${L("Hål", "Hole")} ${k + 1}</option>`).join("");
      const round =
        `<div class="rs-card"><h3>${L("RUNDA", "ROUND")}</h3>` +
        row(
          L("Spelform", "Game mode"),
          seg(
            "format",
            [
              { v: "stroke", label: L("Slagspel", "Stroke play"), title: L("Alla slag räknas", "Every stroke counts") },
              { v: "skins", label: "Skins", title: L("Bäst ensam på hålet tar hålets skin; delat hål går vidare till nästa", "Best alone on a hole takes its skin; a tied hole carries over") },
              { v: "match", label: L("Hålspel", "Hole play"), title: L("Bäst ensam på hålet vinner hålet", "Best alone on a hole wins the hole") },
            ],
            setup.format,
            "rs-seg-wrap",
          ),
        ) +
        formatPreviewHtml(setup.format) +
        row(L("Starthål", "Starting hole"), `<select class="rs-select" data-rs-start>${holeOpts}</select>`) +
        row(
          L("Gimme", "Gimme"),
          seg("gimme", [0, 1.5, 2, 3].map((g) => ({ v: String(g), label: g === 0 ? L("Av", "Off") : String(g).replace(".", L(",", ".")) + " m" })).concat([{ v: "none", label: L("Ingen puttning", "No putting") }]), o.gimmeDistanceM < 0 ? "none" : String(o.gimmeDistanceM), "rs-seg-wrap rs-seg-gimme"),
          L("så nära flaggan räknas bollen som i hål", "this close to the flag the ball counts as holed"),
        ) +
        gimmePreviewHtml(o.gimmeDistanceM) +
        row(L("Mulligans", "Mulligans"), seg("mull", [{ v: "1", label: L("På", "On") }, { v: "0", label: L("Av", "Off") }], setup.mulligans ? "1" : "0")) +
        row(
          L("Max slag per hål", "Concede"),
          seg("cap", STROKE_CAPS.map((c) => ({ v: String(c), label: c === "auto" ? "Auto" : `Par +${c}` })), String(setup.strokeCap), "rs-seg-small rs-seg-wrap"),
          L("Auto: par +4 med familjeregler, annars par +5", "Auto: par +4 with the family rules, otherwise par +5"),
        ) +
        `</div>`;
      const look = getCourseLookPreset();
      const course =
        `<div class="rs-card"><h3>${L("BANA", "COURSE")}</h3>` +
        row(
          L("Utseende", "Course look"),
          seg("look", [
            { v: "summer", label: L("Sommar", "Summer") },
            { v: "autumn", label: L("Höst", "Autumn") },
            { v: "cartoon", label: L("Tecknat", "Cartoon") },
            { v: "block", label: "Block" },
          ], look, "rs-seg-small rs-seg-wrap"),
        ) +
        row(
          L("Tid på dagen", "Time of day"),
          seg("time", TIMES_OF_DAY.map((t) => ({ v: t, label: t === "day" ? L("På dagen", "Day") : t === "morning" ? L("Morgon", "Morning") : t === "afternoon" ? L("Eftermiddag", "Afternoon") : L("Gyllene kväll", "Golden hour") })), setup.timeOfDay, "rs-seg-small rs-seg-grid2"),
          L("gäller Sommar och Höst", "applies to Summer and Autumn"),
        ) +
        timePreviewHtml(setup.timeOfDay) +
        row(L("Vind", "Wind"), seg("wind", [{ v: "calm", label: L("Lugnt", "Calm") }, { v: "breeze", label: L("Bris", "Breeze") }, { v: "windy", label: L("Blåsigt", "Windy") }], o.windMode)) +
        row(
          L("Karaktärer", "Characters"),
          seg("chars", [{ v: "1", label: L("Med", "On") }, { v: "0", label: L("Utan", "Off") }], setup.characters ? "1" : "0"),
          L("robotar, zombier, svampar, boostar m.m.", "robots, zombies, mushrooms, boosts and so on"),
        ) +
        teeRow +
        row(L("Gravitation", "Gravity"), seg("gravity", GRAVITY_PRESETS.map((g) => ({ v: g, label: L(GRAVITY_LABEL[g][0], GRAVITY_LABEL[g][1]) })), dyn.gravity, "rs-seg-small rs-seg-grid2")) +
        `</div>`;
      const mixed = setup.players.slice(0, o.playerCount).some((p) => p.assist !== null);
      const assist =
        `<div class="rs-card"><h3>${L("HJÄLP", "ASSISTANCE")}</h3>` +
        row(
          L("Hjälpnivå för alla", "Level for everyone"),
          seg("assist", ASSIST_LEVELS.map((lv) => ({ v: String(lv), label: String(lv), title: L(LEVEL_NAMES[lv][0], LEVEL_NAMES[lv][1]) })), mixed ? "" : String(dyn.assist)),
        ) +
        `<div class="rs-blurb"><b>${mixed ? L("Olika nivåer per spelare", "Different levels per player") : `${dyn.assist} · ${L(LEVEL_NAMES[dyn.assist][0], LEVEL_NAMES[dyn.assist][1])}`}</b><br>` +
        `${mixed ? L("Inställt under fliken Spelare. Välj en nivå här för att ge alla samma.", "Set on the Players tab. Pick a level here to give everyone the same.") : L(LEVEL_BLURBS[dyn.assist][0], LEVEL_BLURBS[dyn.assist][1])}</div>` +
        row(
          L("Extra skjutkraft", "Extra ball speed"),
          seg("boost", BOOST_STEPS.map((b) => ({ v: String(b), label: b + "%" })), String(dyn.boostPct), "rs-seg-small rs-seg-wrap"),
          L("för yngre barn med låg bollfart", "for young children with low ball speed"),
        ) +
        `</div>`;
      body = round + course + assist;
    } else {
      body =
        `<div class="rs-card rs-card-wide rs-holes"><h3>${L("HÅL", "HOLES")} · ${L("starta på hål", "start on hole")} ${o.startHole}</h3>` +
        renderCourseLayoutHtml(this.courseId, sv, o.startHole).replace(/data-gsp-hole-tile="(\d+)"/g, 'data-rs="start:$1"').replace(/data-gsp-tee="(\w+)"/g, 'data-rs="tee:$1"') +
        `</div>`;
    }

    const prevName = (document.activeElement as HTMLInputElement | null)?.dataset?.rsName;
    this.root.innerHTML =
      `<div class="rs-top"><button type="button" class="rs-back" data-rs="back">← ${L("TILLBAKA", "BACK")}</button>` +
      `<div class="rs-title">${L("RUNDINSTÄLLNINGAR", "ROUND SETTINGS")}<small>${esc(this.courseName)}</small></div><div class="rs-top-spacer"></div></div>` +
      `<div class="rs-tabs">${tabBtn("players", L("SPELARE", "PLAYERS"))}${tabBtn("match", "MATCH")}${tabBtn("holes", L("HÅL", "HOLES"))}</div>` +
      `<div class="rs-body rs-body-${this.tab}">${body}</div>` +
      `<div class="rs-foot"><div class="rs-foot-note">${L("Inställningarna sparas till nästa runda.", "Settings are kept for the next round.")}</div>` +
      (this.hasRange || this.callbacks.onRange ? `<button type="button" class="rs-range" data-rs="range">${L("TILL RANGEN", "HEAD TO THE RANGE")}</button>` : "") +
      `<button type="button" class="rs-play" data-rs="play" data-rs-play>▶ ${L("SPELA", "PLAY")} ${esc(this.courseName.toUpperCase())}</button></div>`;
    if (prevName !== undefined) this.root.querySelector<HTMLInputElement>(`[data-rs-name="${prevName}"]`)?.focus();
    if (this.swingKey !== null) this.applySwingFocus();
  }
}
