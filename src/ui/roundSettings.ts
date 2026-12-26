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
import { getGraphics, hqDraws, hqInstalled, isHqHost, launchHqWindow, lookForHq, setGraphics, switchToWebBrowser } from "../core/hq";
import { askConfirm } from "./confirmDialog";
import { courseTeeTotal, getCourseLayout, metresLabel, renderCourseLayoutHtml } from "./courseLayoutMap";
import { previewCourseHoles, TeeShotPreview } from "./teeShotPreview";
import { ensureSwingFocusStyle, NAME_PRESETS, SWING_FOCUS_CLASS, swingHintHtml } from "./swingFocus";

// ============================================================================
// Round Settings: the screen between choosing a course and playing it, after
// Swingworld's own. Three tabs - PLAYERS (how many, names, colour, adult / child and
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
// Spelform keeps its one-line explanation. Gimme and Tid på dagen no longer
// show a small inline preview: an eye button beside each label opens a
// side-by-side comparison of real Autumn Ridge screenshots.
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
  "5": ["5 m från flaggan — mycket generös, nästan alla puttar på greenen ges.", "5 m from the flag — very generous, nearly every putt on the green is conceded."],
  "8": ["8 m från flaggan — enorm cirkel för avslappnat spel och för barn.", "8 m from the flag — a huge circle for relaxed play and for kids."],
  none: ["Auto-putt så fort bollen stannar på green (+1 inom 2,5 m, annars +2/+3).", "Auto-putt as soon as the ball rests on the green (+1 within 2.5 m, else +2/+3)."],
};

const TIME_BLURB: Record<TimeOfDay, [string, string]> = {
  day: ["Klart, ljust dagsljus och högt stående sol.", "Bright, crisp daylight with high sun."],
  morning: ["Svalt, friskt morgonljus med mjukt dis.", "Fresh, cool morning light with soft mist."],
  afternoon: ["Varmt eftermiddagsljus med längre skuggor.", "Warm afternoon sun with longer shadows."],
  evening: ["Låg kvällssol och gyllene skymningsljus.", "Low evening sun and rich golden-hour glow."],
};

type CompareKind = "time" | "gimme";

const EYE_SVG =
  `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">` +
  `<path d="M2.2 12S6 5.6 12 5.6 21.8 12 21.8 12 18 18.4 12 18.4 2.2 12 2.2 12Z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/>` +
  `<circle cx="12" cy="12" r="3" fill="currentColor"/></svg>`;

function compareButtonHtml(kind: CompareKind): string {
  const tip = L("Jämför alternativ", "Compare options");
  return `<button type="button" class="rs-compare-btn" data-rs="compare:${kind}" title="${esc(tip)}" aria-label="${esc(tip)}" aria-haspopup="dialog">${EYE_SVG}</button>`;
}

function compareCardHtml(action: string, active: boolean, title: string, desc: string, img: string | null, extra = ""): string {
  const media = img
    ? `<img class="rs-compare-img" src="${img}" alt="" draggable="false" width="960" height="540" />`
    : `<div class="rs-compare-icon" aria-hidden="true">${extra}</div>`;
  return (
    `<button type="button" class="rs-compare-card${active ? " active" : ""}" data-rs="${action}" aria-pressed="${active ? "true" : "false"}">` +
    media +
    `<span class="rs-compare-card-body"><span class="rs-compare-card-title">${title}${active ? `<span class="rs-compare-check">✓ ${L("Vald", "Selected")}</span>` : ""}</span>` +
    `<span class="rs-compare-card-desc">${desc}</span></span></button>`
  );
}

function compareModalHtml(kind: CompareKind, time: TimeOfDay, gimme: number): string {
  const close = L("Stäng", "Close");
  let title: string;
  let sub: string;
  let body: string;
  if (kind === "time") {
    title = L("Jämför tid på dagen", "Compare time of day");
    sub = L("Samma utslag på hål 1 på Autumn Ridge, i sommarljus.", "The same tee shot on Autumn Ridge hole 1, in summer.");
    const order: TimeOfDay[] = ["day", "morning", "afternoon", "evening"];
    const names: Record<TimeOfDay, string> = {
      day: L("På dagen", "Day"),
      morning: L("Morgon", "Morning"),
      afternoon: L("Eftermiddag", "Afternoon"),
      evening: L("Gyllene kväll", "Golden Evening"),
    };
    body =
      `<div class="rs-compare-grid rs-compare-grid-time">` +
      order.map((t) => compareCardHtml(`time:${t}`, t === time, names[t], L(TIME_BLURB[t][0], TIME_BLURB[t][1]), `/assets/previews/time-${t}.webp`)).join("") +
      `</div>`;
  } else {
    title = L("Jämför gimme", "Compare gimme");
    sub = L("Samma green på hål 1 på Autumn Ridge. Ringen visar avståndet från flaggan, bollen står vid kanten.", "The same green on Autumn Ridge hole 1. The ring shows the distance from the flag, with the ball at its edge.");
    const cur = gimme < 0 ? "none" : String(gimme);
    const rings = (["1.5", "2", "3", "5", "8"] as const).map((g) =>
      compareCardHtml(`gimme:${g}`, cur === g, `${g.replace(".", L(",", "."))} m`, L(GIMME_BLURB[g][0], GIMME_BLURB[g][1]), `/assets/previews/gimme-${g}.webp`),
    );
    const offIcon = `<svg viewBox="0 0 48 48" width="46" height="46"><circle cx="24" cy="26" r="9" fill="#1f2937"/><circle cx="24" cy="26" r="12" fill="none" stroke="#fff" stroke-width="2.4"/><path d="M24 26 V6" stroke="#f8fafc" stroke-width="2.4"/><path d="M24 6 l12 4 -12 4Z" fill="#ef4444"/></svg>`;
    const autoIcon = `<svg viewBox="0 0 48 48" width="46" height="46"><circle cx="24" cy="24" r="18" fill="#16a34a"/><path d="M15 24.5 l6 6 l12 -13" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    const plain = [
      compareCardHtml("gimme:0", cur === "0", L("Av (putta ut)", "Off (putt out)"), L(GIMME_BLURB["0"][0], GIMME_BLURB["0"][1]), null, offIcon),
      compareCardHtml(
        "gimme:none",
        cur === "none",
        L("Ingen puttning (auto-putt)", "No Putting (auto-putt)"),
        L("+1 ≤ 2,5 m · +2 vid 2,5–12 m · +2/+3 över 12 m", "+1 ≤ 2.5 m · +2 at 2.5–12 m · +2/+3 over 12 m"),
        null,
        autoIcon,
      ),
    ];
    body =
      `<div class="rs-compare-grid rs-compare-grid-gimme">${rings.join("")}</div>` +
      `<div class="rs-compare-grid rs-compare-grid-plain">${plain.join("")}</div>`;
  }
  return (
    `<div class="rs-compare" data-rs-compare="${kind}">` +
    `<div class="rs-compare-dialog" role="dialog" aria-modal="true" aria-label="${esc(title)}">` +
    `<div class="rs-compare-head"><div><div class="rs-compare-title">${title}</div><div class="rs-compare-sub">${sub}</div></div>` +
    `<button type="button" class="rs-compare-close" data-rs="compare-close" aria-label="${esc(close)}" title="${esc(close)}">✕</button></div>` +
    body +
    `<div class="rs-compare-foot">${L("Klicka på ett alternativ för att välja det.", "Click an option to choose it.")}</div>` +
    `</div></div>`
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
  private compare: CompareKind | null = null;
  private preview: TeeShotPreview | null = null;
  /** A short note after switching between the HQ app and the web browser. */
  private switchNote = "";
  private switching = false;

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
      if ((e.target as HTMLElement).classList.contains("rs-compare")) {
        this.compare = null;
        this.render();
        return;
      }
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
          if (this.preview) {
            this.preview.close();
            return;
          }
          if (this.compare) {
            this.compare = null;
            this.render();
            return;
          }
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
    this.compare = null;
    this.switchNote = "";
    this.root.classList.remove("hidden");
    this.render();
    // (HQ may have been put on this computer since the last look)
    if (hqDraws(course.id) || !isHqHost()) {
      const before = hqInstalled();
      void lookForHq().then((now) => {
        if (now !== before && this.open_ && this.courseId === course.id) this.render();
      });
    }
  }

  close(): void {
    if (!this.open_) return;
    this.closePreview();
    this.open_ = false;
    this.compare = null;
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

  /** HQ app → browser, or browser → HQ app (only when HQ is on this computer). */
  private switchButtonHtml(): string {
    if (isHqHost()) {
      return `<button type="button" class="rs-switch" data-rs="switch-web" title="${esc(L("Swingworld-appen avslutas och spelet öppnas i webbläsaren", "The Swingworld app closes and the game opens in the web browser"))}">⧉ ${L("VÄXLA TILL WEBBLÄSARE", "SWITCH TO BROWSER")}</button>`;
    }
    if (hqInstalled() !== true) return "";
    return `<button type="button" class="rs-switch" data-rs="switch-hq" title="${esc(L("Öppnar Swingworld HQ-appen med Unreal-grafik", "Opens the Swingworld HQ app with Unreal graphics"))}">▣ ${L("VÄXLA TILL HQ-APPEN", "SWITCH TO HQ APP")}</button>`;
  }

  private async switchToBrowser(): Promise<void> {
    if (this.switching) return;
    const yes = await askConfirm({
      title: L("Växla till webbläsare?", "Switch to browser?"),
      text: L(
        "Swingworld-appen avslutas och spelet öppnas i din webbläsare i stället.",
        "The Swingworld desktop app will close and open the game in your web browser instead.",
      ),
      yes: L("Växla till webbläsare", "Switch to browser"),
      no: L("Avbryt", "Cancel"),
    });
    if (!yes) return;
    this.switching = true;
    setGraphics("default");
    const ok = await switchToWebBrowser(`${window.location.origin}/?graphics=web`);
    if (!ok) {
      this.switching = false;
      this.switchNote = L("Kunde inte öppna webbläsaren. Försök igen.", "Could not open the web browser. Please try again.");
      if (this.open_) this.render();
    }
  }

  private async switchToHqApp(): Promise<void> {
    if (this.switching) return;
    const yes = await askConfirm({
      title: L("Öppna Swingworld HQ-appen?", "Open the Swingworld HQ app?"),
      text: L(
        "Skrivbordsappen startas med Unreal-grafik. Du kan sedan stänga den här webbläsarfliken.",
        "The desktop app starts with Unreal graphics. You can then close this browser tab.",
      ),
      yes: L("Växla till HQ-appen", "Switch to HQ app"),
      no: L("Avbryt", "Cancel"),
    });
    if (!yes) return;
    this.switching = true;
    setGraphics("hq");
    const ok = await launchHqWindow();
    this.switching = false;
    this.switchNote = ok
      ? L("Swingworld HQ-appen startar. Du kan stänga den här fliken.", "The Swingworld HQ app is starting. You can close this tab.")
      : L("Kunde inte starta HQ-appen. Kontrollera att den är installerad.", "Could not start the HQ app. Check that it is installed.");
    if (this.open_) this.render();
  }

  private play(): void {
    this.closePreview();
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
      case "switch-web":
        void this.switchToBrowser();
        return;
      case "switch-hq":
        void this.switchToHqApp();
        return;
      case "range":
        this.closePreview();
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
      case "tee-preview":
        this.openPreview();
        return;
      case "gimme":
        setGolfLaunchOptions({ gimmeDistanceM: (val === "none" ? -1 : Number(val)) as GimmeDistanceM });
        this.compare = null;
        break;
      case "compare":
        this.compare = val === "time" || val === "gimme" ? val : null;
        break;
      case "compare-close":
        this.compare = null;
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
      case "graphics":
        setGraphics(val === "hq" ? "hq" : "default");
        // HQ draws the photoreal looks only
        if (val === "hq" && !["summer", "autumn"].includes(getCourseLookPreset())) setCourseLookPreset(this.courseId === "autumn-ridge" ? "autumn" : "summer");
        break;
      case "time":
        setRoundSetup({ timeOfDay: val as TimeOfDay, timeOfDayPicked: true });
        this.compare = null;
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

  /** The eye beside Starthål: a look at the tee shot of the chosen starting hole before the round starts. */
  private previewButtonHtml(withText: boolean): string {
    if (!previewCourseHoles(this.courseId)) return "";
    const tip = L("Förhandstitt på utslaget", "Preview tee shot");
    return (
      `<button type="button" class="rs-preview-btn${withText ? "" : " rs-preview-btn-inline"}" data-rs="tee-preview" title="${esc(tip)}" aria-label="${esc(tip)}" aria-haspopup="dialog">` +
      EYE_SVG +
      (withText ? `<span>${L("Förhandstitt", "Preview")}</span>` : "") +
      `</button>`
    );
  }

  private openPreview(): void {
    if (this.preview || !previewCourseHoles(this.courseId)) return;
    this.compare = null;
    const hole = Math.max(1, Math.round(getGolfLaunchOptions().startHole) || 1);
    this.root.classList.add("rs-previewing");
    this.preview = new TeeShotPreview({
      courseId: this.courseId,
      courseName: this.courseName,
      hole,
      onHole: (h) => {
        if (getGolfLaunchOptions().startHole !== h) setGolfLaunchOptions({ startHole: h });
      },
      onClose: () => {
        this.preview = null;
        this.root.classList.remove("rs-previewing");
        // Closing the tee preview returns to Round Settings; it must stay open and usable.
        if (this.open_) {
          this.root.classList.remove("hidden");
          this.render();
        }
      },
    });
  }

  private closePreview(): void {
    const p = this.preview;
    if (!p) return;
    p.close();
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
      const layout = getCourseLayout(this.courseId);
      const teeChoice = setup.players[0]?.tee ?? setup.tee;
      const level0 = playerAssistLevel(0);
      const holeCount = layout?.holes.length ?? 18;
      const holeOpts = Array.from({ length: holeCount }, (_, k) => {
        const h = layout?.holes[k];
        const lenM = h ? (teeChoice === "auto" ? h.byLevel[level0] : h.tees[teeChoice]) : null;
        const info = h && lenM != null ? ` · Par ${h.par} · ${metresLabel(lenM)}` : "";
        return `<option value="${k + 1}"${o.startHole === k + 1 ? " selected" : ""}>${L("Hål", "Hole")} ${k + 1}${info}</option>`;
      }).join("");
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
        row(L("Starthål", "Starting hole"), `<div class="rs-start-pick"><select class="rs-select" data-rs-start>${holeOpts}</select>${this.previewButtonHtml(true)}</div>`) +
        row(
          `${L("Gimme", "Gimme")}${compareButtonHtml("gimme")}`,
          seg("gimme", [0, 1.5, 2, 3, 5, 8].map((g) => ({ v: String(g), label: g === 0 ? L("Av", "Off") : String(g).replace(".", L(",", ".")) + " m" })).concat([{ v: "none", label: L("Ingen puttning", "No putting") }]), o.gimmeDistanceM < 0 ? "none" : String(o.gimmeDistanceM), "rs-seg-wrap rs-seg-gimme"),
          L("så nära flaggan räknas bollen som i hål", "this close to the flag the ball counts as holed"),
        ) +
        row(L("Mulligans", "Mulligans"), seg("mull", [{ v: "1", label: L("På", "On") }, { v: "0", label: L("Av", "Off") }], setup.mulligans ? "1" : "0")) +
        row(
          L("Max slag per hål", "Concede"),
          seg("cap", STROKE_CAPS.map((c) => ({ v: String(c), label: c === "auto" ? "Auto" : `Par +${c}` })), String(setup.strokeCap), "rs-seg-small rs-seg-wrap"),
          L("Auto: par +4 med familjeregler, annars par +5", "Auto: par +4 with the family rules, otherwise par +5"),
        ) +
        `</div>`;
      const look = getCourseLookPreset();
      const photoreal = look === "summer" || look === "autumn";
      const hq = photoreal && getGraphics() === "hq";
      const canHq = hqInstalled() === true;
      const graphics = !hqDraws(this.courseId)
        ? ""
        : row(
            L("Grafik", "Graphics"),
            `<div class="rs-seg">` +
              `<button type="button" class="rs-seg-btn${hq ? "" : " active"}" data-rs="graphics:default">Default</button>` +
              `<button type="button" class="rs-seg-btn${hq ? " active" : ""}" data-rs="graphics:hq"${canHq ? "" : " disabled"}>HQ</button>` +
              `</div>`,
            canHq ? L("HQ ritas av Unreal, i Sommar och Höst", "HQ is drawn by Unreal, in Summer and Autumn") : L("HQ är inte installerat på den här datorn", "HQ is not installed on this computer"),
          );
      const course =
        `<div class="rs-card"><h3>${L("BANA", "COURSE")}</h3>` +
        graphics +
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
          `${L("Tid på dagen", "Time of day")}${compareButtonHtml("time")}`,
          seg("time", TIMES_OF_DAY.map((t) => ({ v: t, label: t === "day" ? L("På dagen", "Day") : t === "morning" ? L("Morgon", "Morning") : t === "afternoon" ? L("Eftermiddag", "Afternoon") : L("Gyllene kväll", "Golden hour") })), setup.timeOfDay, "rs-seg-small rs-seg-grid2"),
          L("gäller Sommar och Höst", "applies to Summer and Autumn"),
        ) +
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
        `<div class="rs-card rs-card-wide rs-holes"><h3 class="rs-holes-head"><span>${L("HÅL", "HOLES")} · ${L("starta på hål", "start on hole")} ${o.startHole}</span>${this.previewButtonHtml(false)}</h3>` +
        renderCourseLayoutHtml(this.courseId, sv, o.startHole).replace(/data-gsp-hole-tile="(\d+)"/g, 'data-rs="start:$1"').replace(/data-gsp-tee="(\w+)"/g, 'data-rs="tee:$1"') +
        `</div>`;
    }

    const prevName = (document.activeElement as HTMLInputElement | null)?.dataset?.rsName;
    this.root.innerHTML =
      `<div class="rs-top"><button type="button" class="rs-back" data-rs="back">← ${L("TILLBAKA", "BACK")}</button>` +
      `<div class="rs-title">${L("RUNDINSTÄLLNINGAR", "ROUND SETTINGS")}<small>${esc(this.courseName)}</small></div><div class="rs-top-spacer"></div></div>` +
      `<div class="rs-tabs">${tabBtn("players", L("SPELARE", "PLAYERS"))}${tabBtn("match", "MATCH")}${tabBtn("holes", L("HÅL", "HOLES"))}</div>` +
      `<div class="rs-body rs-body-${this.tab}">${body}</div>` +
      `<div class="rs-foot"><div class="rs-foot-note">${this.switchNote ? `<span class="rs-switch-note">${esc(this.switchNote)}</span>` : L("Inställningarna sparas till nästa runda.", "Settings are kept for the next round.")}</div>` +
      this.switchButtonHtml() +

      (this.hasRange || this.callbacks.onRange ? `<button type="button" class="rs-range" data-rs="range">${L("TILL RANGEN", "HEAD TO THE RANGE")}</button>` : "") +
      `<button type="button" class="rs-play" data-rs="play" data-rs-play>▶ ${L("SPELA", "PLAY")} ${esc(this.courseName.toUpperCase())}</button></div>` +
      (this.compare ? compareModalHtml(this.compare, setup.timeOfDay, o.gimmeDistanceM) : "");
    if (prevName !== undefined) this.root.querySelector<HTMLInputElement>(`[data-rs-name="${prevName}"]`)?.focus();
    if (this.swingKey !== null) this.applySwingFocus();
  }
}
