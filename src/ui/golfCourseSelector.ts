import type { MenuChoice, MenuView, PlayableModeId } from "../catalog/types";
import { COURSE_COPY } from "./courseCopy";
import { RoundSettingsScreen } from "./roundSettings";
import { ensureSwingFocusStyle, SWING_FOCUS_CLASS, swingHintHtml } from "./swingFocus";
import { courseLengthLabel, renderCourseLayoutHtml } from "./courseLayoutMap";
import { getRoundSetup, onRoundSetupChange, setRoundPlayer, setRoundSetup } from "../modes/fantasy/course/roundSetup";
import type { TeeId } from "../modes/fantasy/course/courseTees";
import { getLocale, L, onLocaleChange } from "../i18n/index";
import { getPlayerProfile, onPlayerProfileChange } from "../core/playerProfile";
import { focusCourseLook, getGolfLaunchOptions, setGolfLaunchOptions } from "../modes/fantasy/course/golfLaunchOptions";
import { getBackdropUrl, getCardArtUrl, getFallbackArtUrl } from "./menuArtwork";

type CourseStyleKey = "all" | "realistic" | "robot" | "voxel" | "garden" | "pony" | "fantasy" | "jungle" | "coastal" | "space" | "candy";

type CourseExtraMeta = {
  style: Exclude<CourseStyleKey, "all">;
  badgeSv: string;
  badgeEn: string;
  accent: string;
  lengthLabel: string;
  kidRating: string;
  highlightSv: string;
  highlightEn: string;
  rangeModeId?: PlayableModeId;
  rangeTitleSv?: string;
  rangeTitleEn?: string;
};

const COURSE_META: Record<string, CourseExtraMeta> = {
  "cliff-coast": {
    style: "realistic",
    badgeSv: "KUST",
    badgeEn: "COASTAL",
    accent: "#0ea5e9",
    lengthLabel: "18 HÅL · PAR 72 · 6 776 M",
    kidRating: "★★★★★",
    highlightSv: "Nio hål ute på klippkanten, 91 bunkrar och havet hela vägen hem",
    highlightEn: "Nine holes out on the cliff edge, 91 bunkers and the sea all the way home",
  },
  "block-kingdom": {
    style: "voxel",
    badgeSv: "BLOCK",
    badgeEn: "BLOCKS",
    accent: "#10b981",
    lengthLabel: "18 HÅL · PAR 72 · 6 197 M",
    kidRating: "★★★★★",
    highlightSv: "18-håls mästerskapsbana i en riktig blockvärld: utslagstorn, grottor, vulkaner, svävande öar, byar och blockdjur — och kungaborgen vid horisonten.",
    highlightEn: "An 18-hole championship course in a true block world: tee towers, caves, volcanoes, floating islands, villages and block animals — and the royal castle on the horizon.",
  },
  "old-heath": {
    style: "realistic",
    badgeSv: "VÅRDAL",
    badgeEn: "SAKURA VALLEY",
    accent: "#f472b6",
    lengthLabel: "18 HÅL · PAR 72",
    kidRating: "★★★★★",
    highlightSv: "Japansk vårdal i körsbärsblom med cypresser, bambudungar, röda broar, lavendel & spegeldammar",
    highlightEn: "Japanese spring valley in full cherry bloom with cypress groves, bamboo, arched bridges, lavender & koi ponds",
  },
  "autumn-ridge": {
    style: "realistic",
    badgeSv: "REALISTISK",
    badgeEn: "REALISTIC",
    accent: "#d97706",
    lengthLabel: "18 HÅL · PAR 72",
    kidRating: "★★★★★",
    highlightSv: "Fotorealistisk mästerskapsbana med spegelblank höstsjö, tät höstskog på kullarna & gyllene fescue-ruff",
    highlightEn: "Photorealistic championship course with mirror-reflective autumn lake, dense foliage hills & golden fescue rough",
  },
  "robot-golf": {
    style: "robot",
    badgeSv: "ROBOT",
    badgeEn: "ROBOT",
    accent: "#06b6d4",
    lengthLabel: "18 HÅL · PAR 72",
    kidRating: "★★★★★",
    highlightSv: "Tokiga springande robotar som sprängs vid träff, turboband, batterier & Robottåget som Range-läge",
    highlightEn: "Goofy running robots that explode on impact, conveyor boosts, batteries & Robot Train Range mode",
    rangeModeId: "train",
    rangeTitleSv: "Robottåget — Range-läge",
    rangeTitleEn: "Robot Train — Range Mode",
  },
  "horse-golf": {
    style: "pony",
    badgeSv: "HÄST",
    badgeEn: "PONY",
    accent: "#fbbf24",
    lengthLabel: "18 HÅL · PAR 72",
    kidRating: "★★★★★",
    highlightSv: "Travande hästar i hagen, faluröda stall, ridhinder & glittrande guldäpplen",
    highlightEn: "Trotting pasture horses, red Swedish stables, riding hurdles & golden apples",
  },
  "block-valley": {
    style: "voxel",
    badgeSv: "VOXEL",
    badgeEn: "VOXEL",
    accent: "#4ade80",
    lengthLabel: "18 HÅL · PAR 72",
    kidRating: "★★★★★",
    highlightSv: "Riktig blockvärld: skyhöga utslagstorn, grottor, vulkaner med lava, svävande öar, byar och blockdjur — plus slemstuds och dynamit",
    highlightEn: "A true block world: sky-high tee towers, caves, volcanoes with lava, floating islands, villages and block animals — plus slime pads and dynamite",
  },
  "zombie-garden": {
    style: "garden",
    badgeSv: "TRÄDGÅRD",
    badgeEn: "GARDEN",
    accent: "#a3e635",
    lengthLabel: "18 HÅL · PAR 72",
    kidRating: "★★★★★",
    highlightSv: "Rutig trädgårdsfairway med jättesolrosor, majskanoner, pumpor & busiga zombier",
    highlightEn: "Checkered suburban lawn with giant sunflowers, corn cannons, pumpkins & goofy zombies",
  },
  "giant-garden": {
    style: "garden",
    badgeSv: "JÄTTETRÄDGÅRD",
    badgeEn: "GIANT GARDEN",
    accent: "#f97316",
    lengthLabel: "18 HÅL · PAR 71",
    kidRating: "★★★★★",
    highlightSv: "Liten som en myra: grässtrån och blommor höga som träd, nyckelpigor, sniglar & vattenspridare",
    highlightEn: "Ant-sized: grass and flowers as tall as trees, ladybirds, snails & a lawn sprinkler",
  },
  "magic-golf": {
    style: "fantasy",
    badgeSv: "SAGOLAND",
    badgeEn: "FANTASY",
    accent: "#4ade80",
    lengthLabel: "18 HÅL · PAR 72",
    kidRating: "★★★★★",
    highlightSv: "Gröna sagofairways, slott i horisonten, studssvampar & regnbågsboost",
    highlightEn: "Lush storybook fairways, hilltop castle, bounce mushrooms & rainbow boosts",
  },
  "dino-safari": {
    style: "jungle",
    badgeSv: "DJUNGEL",
    badgeEn: "JUNGLE",
    accent: "#f59e0b",
    lengthLabel: "18 HÅL · PAR 72",
    kidRating: "★★★★★",
    highlightSv: "Tropisk parkbana med rykande vulkan, palmer, dino-ägg & vattenfall",
    highlightEn: "Tropical jungle course with smoking volcano, palms, dino eggs & waterfalls",
  },
  "pirate-island": {
    style: "coastal",
    badgeSv: "KUST",
    badgeEn: "COASTAL",
    accent: "#38bdf8",
    lengthLabel: "18 HÅL · PAR 72",
    kidRating: "★★★★★",
    highlightSv: "Karibisk ö-golf med laguner, vattenstuds, kruttunnor & piratgaleon",
    highlightEn: "Caribbean island golf with lagoons, water skips, powder kegs & pirate galleon",
  },
  "space-hop": {
    style: "space",
    badgeSv: "RYMD",
    badgeEn: "SPACE",
    accent: "#818cf8",
    lengthLabel: "18 HÅL · PAR 72",
    kidRating: "★★★★★",
    highlightSv: "Mångravitation förvald (0,45 g), warp-ringar, månkrater-greener & Saturnus",
    highlightEn: "Moon gravity pre-selected (0.45 g), warp rings, lunar crater greens & Saturn horizon",
  },
  "candy-land": {
    style: "candy",
    badgeSv: "GODISLAND",
    badgeEn: "CANDY",
    accent: "#f472b6",
    lengthLabel: "18 HÅL · PAR 72",
    kidRating: "★★★★★",
    highlightSv: "Blommande sagobana med gräddalper, piñatas, polkagrisramper & gelébjörnar",
    highlightEn: "Blossoming meadow course with cream peaks, piñatas, candy ramps & gummy bumpers",
  },
};

/** Flagship courses with full custom-3D-asset Unreal HQ overhauls (no TODO badge). */
const FINISHED_HQ_COURSES = new Set<string>([
  "autumn-ridge", "cliff-coast", "old-heath", "dino-safari", "pirate-island", "magic-golf",
  "block-kingdom", "block-valley", "candy-land", "giant-garden",
  "horse-golf", "robot-golf", "space-hop", "zombie-garden",
]);

const STYLE_FILTERS: { key: CourseStyleKey; sv: string; en: string }[] = [
  { key: "all", sv: "ALLA", en: "ALL" },
  { key: "realistic", sv: "REALISTISK", en: "REALISTIC" },
  { key: "robot", sv: "ROBOT", en: "ROBOT" },
  { key: "voxel", sv: "VOXEL", en: "VOXEL" },
  { key: "garden", sv: "TRÄDGÅRD", en: "GARDEN" },
  { key: "pony", sv: "HÄST", en: "PONY" },
  { key: "fantasy", sv: "SAGOLAND", en: "FANTASY" },
  { key: "jungle", sv: "DJUNGEL", en: "JUNGLE" },
  { key: "coastal", sv: "KUST", en: "COASTAL" },
  { key: "space", sv: "RYMD", en: "SPACE" },
  { key: "candy", sv: "GODIS", en: "CANDY" },
];

export type GolfCourseSelectorCallbacks = {
  onSelectChoice: (choiceIndex: number) => void;
  onLaunchMode?: (modeId: PlayableModeId) => void;
  onBack: () => void;
  onFullscreen?: () => void;
};

/**
 * The "SELECT COURSE / VÄLJ BANA" screen for Swingworld Golf.
 * Dark navy/teal UI, course list/grid with large 16:9 photorealistic course images,
 * search bar, style filters, 1–4 player selector, starting hole (1–18), Barn/Vuxen toggle,
 * and Play Random Course button.
 */
export class GolfCourseSelector {
  readonly root: HTMLElement;
  private readonly callbacks: GolfCourseSelectorCallbacks;
  private readonly searchInput: HTMLInputElement;
  private readonly listEl: HTMLElement;
  private readonly countEl: HTMLElement;
  private readonly styleWrap: HTMLElement;
  private readonly viewListBtn: HTMLButtonElement;
  private readonly viewGridBtn: HTMLButtonElement;
  private readonly unsubLocale: () => void;
  private readonly unsubProfile: () => void;
  private readonly unsubTee: () => void;

  private readonly roundSettings: RoundSettingsScreen;
  private currentView: MenuView | null = null;
  private visible = false;
  private viewMode: "list" | "grid" = "list";
  private activeStyle: CourseStyleKey = "all";
  private searchQuery = "";
  private selectedChoiceIndex = 0;
  private kidsPage = 0;

  constructor(parent: HTMLElement, callbacks: GolfCourseSelectorCallbacks) {
    this.callbacks = callbacks;
    this.root = document.createElement("div");
    this.root.className = "sw-selector hidden";
    this.root.innerHTML = [
      '<div class="gsp-backdrop" aria-hidden="true">',
      '  <img class="gsp-bg-img" data-gsp-bg alt="" draggable="false" />',
      '  <div class="gsp-bg-scrim"></div>',
      '</div>',
      '<header class="gsp-topbar gsp-topbar-min">',
      '  <div class="gsp-top-left">',
      '    <button class="gsp-back-btn" data-gsp-back type="button">',
      '      <span class="gsp-back-arrow" aria-hidden="true">←</span>',
      '      <span data-gsp-back-label>TILLBAKA</span>',
      '    </button>',
      '  </div>',
      '  <div class="gsp-top-center">',
      '    <h1 class="gsp-title" data-gsp-title>VÄLJ BANA</h1>',
      '    <div class="gsp-search-wrap">',
      '      <span class="gsp-search-icon" aria-hidden="true">🔍</span>',
      '      <input class="gsp-search" data-gsp-search type="text" placeholder="Sök bana..." autocomplete="off" />',
      '    </div>',
      '  </div>',
      '  <div class="gsp-top-right">',
      '    <button class="gsp-options-btn" data-gsp-options-open type="button" aria-haspopup="dialog" aria-expanded="false"><svg class="gsp-filter-ico" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false"><path d="M3.5 5h17l-6.6 7.6v5.6l-3.8 1.9v-7.5z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg><span data-gsp-options-label>FILTER</span><span class="gsp-filter-dot" data-gsp-filter-dot hidden></span></button>',
      '    <button class="gsp-icon-btn" data-gsp-full type="button" title="Helskärm">⛶</button>',
      '  </div>',
      '</header>',
      '<div class="gsp-body">',
      '  <main class="gsp-main">',
      '    <button class="gsp-kids-pager-arrow prev" data-gsp-prev type="button" aria-label="Föregående">◀</button>',
      '    <div class="gsp-course-list" data-gsp-list></div>',
      '    <button class="gsp-kids-pager-arrow next" data-gsp-next type="button" aria-label="Nästa">▶</button>',
      '    <div class="gsp-kids-dots" data-gsp-dots></div>',
      '  </main>',
      '  <aside class="gsp-sidebar">',
      '    <section class="gsp-details" data-gsp-details aria-live="polite"></section>',
      '  </aside>',
      '</div>',
      '<div class="gsp-options-backdrop hidden" data-gsp-options-backdrop></div>',
      '<div class="gsp-options hidden" data-gsp-options role="dialog" aria-modal="true">',
      '  <div class="gsp-options-head">',
      '    <span class="gsp-options-title" data-gsp-options-title><svg class="gsp-filter-ico" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false"><path d="M3.5 5h17l-6.6 7.6v5.6l-3.8 1.9v-7.5z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg><span data-gsp-options-title-text>FILTER</span></span>',
      '    <button class="gsp-options-close" data-gsp-options-close type="button" aria-label="Stäng">✕</button>',
      '  </div>',
      '  <div class="gsp-options-scroll">',
      '    <div class="gsp-side-head">',
      '      <span class="gsp-side-title" data-gsp-filters-title>BANTYP</span>',
      '      <span class="gsp-side-count" data-gsp-count>5 BANOR</span>',
      '    </div>',
      '    <div class="gsp-side-section">',
      '      <div class="gsp-pill-grid" data-gsp-styles></div>',
      '    </div>',
      '    <div class="gsp-side-actions">',
      '      <button class="gsp-random-btn" data-gsp-random type="button">SLUMPA BANA</button>',
      '      <button class="gsp-reset-btn" data-gsp-reset type="button">ÅTERSTÄLL FILTER</button>',
      '    </div>',
      '    <div class="gsp-side-section gsp-side-other">',
      '      <label class="gsp-side-label" data-gsp-modes-label>ANDRA LÄGEN</label>',
      '      <div class="gsp-diff-row">',
      '        <button class="gsp-pill-btn gsp-dr-btn" data-gsp-driving-range type="button">🎯 DRIVING RANGE</button>',
      '      </div>',
      '    </div>',
      '    <div class="gsp-view-toggle" role="group" aria-label="View mode" hidden>',
      '      <button class="gsp-view-btn active" data-gsp-view="list" type="button">☰</button>',
      '      <button class="gsp-view-btn" data-gsp-view="grid" type="button">⊞</button>',
      '    </div>',
      '  </div>',
      '</div>',
    ].join("\n");

    parent.append(this.root);

    this.searchInput = this.q("[data-gsp-search]") as HTMLInputElement;
    this.listEl = this.q("[data-gsp-list]");
    this.countEl = this.q("[data-gsp-count]");
    this.styleWrap = this.q("[data-gsp-styles]");
    this.viewListBtn = this.q('[data-gsp-view="list"]') as HTMLButtonElement;
    this.viewGridBtn = this.q('[data-gsp-view="grid"]') as HTMLButtonElement;

    this.roundSettings = new RoundSettingsScreen(this.root, {
      onPlay: () => this.callbacks.onSelectChoice(this.selectedChoiceIndex),
      onClose: () => {
        this.syncLaunchControls();
        this.renderDetails();
      },
      onRange: () => this.callbacks.onLaunchMode?.("driving-range"),
    });

    this.bindEvents();
    this.buildStaticControls();
    this.applyLocaleAndState();

    this.unsubLocale = onLocaleChange(() => this.applyLocaleAndState());
    this.unsubProfile = onPlayerProfileChange(() => this.applyLocaleAndState());
    let tee = getRoundSetup().tee;
    this.unsubTee = onRoundSetupChange((s) => {
      if (s.tee === tee) return;
      tee = s.tee;
      this.syncCourseLengths();
    });
  }

  /** The swing cursor has gone past the last course and stands on BACK. */
  private swingOnBack = false;

  /**
   * The list played with the ball (see swingFocus.ts): a swing to the left goes on to the next course
   * and, after the last one, to BACK; a swing to the right opens Round Settings for the course (its
   * cursor on PLAY, so one more swing to the right starts the round) or goes back.
   */
  swing(side: "left" | "right"): void {
    if (!this.visible) return;
    ensureSwingFocusStyle();
    if (this.roundSettings.isOpen()) {
      this.roundSettings.swing(side);
      return;
    }
    if (this.optionsOpen) this.setOptionsOpen(false);
    const back = this.q("[data-gsp-back]");
    if (side === "left") {
      const items = this.getFilteredChoices();
      const at = items.findIndex((i) => i.originalIndex === this.selectedChoiceIndex);
      if (this.swingOnBack) {
        this.swingOnBack = false;
        if (items[0]) this.selectCourse(items[0].originalIndex);
      } else if (at >= items.length - 1) {
        this.swingOnBack = true;
      } else {
        this.selectCourse(items[at + 1].originalIndex);
      }
    } else if (this.swingOnBack) {
      this.swingOnBack = false;
      back.classList.remove(SWING_FOCUS_CLASS);
      this.callbacks.onBack();
      return;
    } else {
      const choice = this.currentView?.choices[this.selectedChoiceIndex];
      if (!choice) return;
      if (choice.id === "driving-range" || choice.id === "boss-battle") {
        // these two have no Round Settings: they start at once
        this.callbacks.onSelectChoice(this.selectedChoiceIndex);
        return;
      }
      this.launchSelected();
      this.roundSettings.showSwingFocus();
    }
    back.classList.toggle(SWING_FOCUS_CLASS, this.swingOnBack);
    if (!this.root.querySelector("[data-swing-hint]")) this.root.insertAdjacentHTML("beforeend", swingHintHtml());
  }

  show(view: MenuView): void {
    this.currentView = view;
    this.swingOnBack = false;
    this.root.querySelector("." + SWING_FOCUS_CLASS)?.classList.remove(SWING_FOCUS_CLASS);
    this.visible = true;
    this.root.classList.remove("hidden");
    this.applyLocaleAndState();
  }

  hide(): void {
    this.visible = false;
    this.setOptionsOpen(false);
    this.root.classList.add("hidden");
  }

  isVisible(): boolean {
    return this.visible;
  }

  dispose(): void {
    this.ac.abort();
    this.unsubLocale();
    this.unsubProfile();
    this.unsubTee();
    this.root.remove();
  }

  private q(selector: string): HTMLElement {
    const el = this.root.querySelector(selector);
    if (!(el instanceof HTMLElement)) {
      throw new Error(`GolfCourseSelector missing element: ${selector}`);
    }
    return el;
  }

  /** Index (in the current view's choices) of the course highlighted in the list. */
  getSelectedChoiceIndex(): number {
    return this.selectedChoiceIndex;
  }

  /** Launch exactly the highlighted course (Play / Spela, Enter). */
  /** A course was picked: show Round Settings; the round starts from its PLAY button. */
  launchSelected(): void {
    if (this.optionsOpen || this.roundSettings.isOpen()) return;
    const view = this.currentView;
    if (!view) return;
    const choice = view.choices[this.selectedChoiceIndex];
    if (!choice || choice.id === "driving-range" || choice.id === "boss-battle") return;
    this.roundSettings.open({ id: choice.id, name: choice.name, accent: COURSE_META[choice.id]?.accent });
  }

  /** Move the highlight by +/-1 within the filtered list (keyboard arrows). */
  moveSelection(delta: number): void {
    const items = this.getFilteredChoices();
    if (items.length === 0) return;
    const cur = items.findIndex((i) => i.originalIndex === this.selectedChoiceIndex);
    const next = items[(Math.max(0, cur) + delta + items.length) % items.length];
    this.selectCourse(next.originalIndex);
  }

  private selectCourse(originalIndex: number): void {
    this.selectedChoiceIndex = originalIndex;
    this.listEl.querySelectorAll<HTMLElement>(".gsp-course-row").forEach((el) => {
      el.classList.toggle("selected", Number(el.dataset.choiceIndex) === originalIndex);
    });
    this.listEl.querySelector<HTMLElement>(".gsp-course-row.selected")?.scrollIntoView({ block: "nearest" });
    this.renderDetails();
  }

  private ensureValidSelection(): void {
    const items = this.getFilteredChoices();
    if (items.length === 0) return;
    if (!items.some((i) => i.originalIndex === this.selectedChoiceIndex)) {
      this.selectedChoiceIndex = items[0].originalIndex;
    }
  }

  /**
   * The look shown and picked here is the highlighted course's: each course opens in its own
   * (COURSE_DEFAULT_LOOK), and a look picked for one is dropped when another is highlighted.
   * (Not while a round is on: then the look belongs to the course being played.)
   */
  private focusLookOnSelected(): void {
    if (!this.visible) return;
    const id = this.currentView?.choices[this.selectedChoiceIndex]?.id;
    if (id) focusCourseLook(id);
  }

  /** The lengths in the list are those from the tee set for everyone. */
  private syncCourseLengths(): void {
    this.listEl.querySelectorAll<HTMLElement>(".gsp-course-row").forEach((row) => {
      const label = courseLengthLabel(row.dataset.courseId ?? "", getLocale() !== "en");
      const meta = row.querySelector(".gsp-course-meta");
      if (label && meta) meta.textContent = label;
    });
  }

  private renderDetails(): void {
    const el = this.q("[data-gsp-details]");
    const choice = this.currentView?.choices[this.selectedChoiceIndex];
    if (!choice) {
      el.innerHTML = "";
      return;
    }
    this.focusLookOnSelected();
    const loc = getLocale();
    const meta = COURSE_META[choice.id];
    const badge = meta ? (loc === "en" ? meta.badgeEn : meta.badgeSv) : "GOLF";
    const copy = COURSE_COPY[choice.id];
    const desc = copy ? (loc === "en" ? copy.en : copy.sv) : meta ? (loc === "en" ? meta.highlightEn : meta.highlightSv) : (choice.tagline ?? "");
    const pitch = copy ? (loc === "en" ? copy.pitchEn : copy.pitchSv) : "";
    const holes = courseLengthLabel(choice.id, loc !== "en") ?? (loc === "en" ? "18 HOLES · PAR 72" : (meta?.lengthLabel ?? "18 HÅL · PAR 72"));
    const layoutHtml = renderCourseLayoutHtml(choice.id, loc !== "en", getGolfLaunchOptions().startHole);
    const playLabel = L(`▶ SPELA ${choice.name.toUpperCase()}`, `▶ PLAY ${choice.name.toUpperCase()}`);
    el.style.setProperty("--course-accent", meta?.accent ?? "#1d8cf8");
    el.dataset.courseId = choice.id;
    // Play comes first and stays in view: the button heads the panel and sticks to its top while
    // the map and the scorecard scroll under it.
    el.innerHTML = [
      '<div class="gsp-details-head">',
      `  <button class="gsp-details-play" data-gsp-details-play type="button">${playLabel}</button>`,
      meta?.rangeModeId ? `  <div class="gsp-details-head-row"><button class="gsp-details-range" data-gsp-details-range type="button">${loc === "en" ? (meta.rangeTitleEn ?? "Range Mode") : (meta.rangeTitleSv ?? "Range-läge")}</button></div>` : "",
      '</div>',
      '<div class="gsp-details-art">',
      `  <img src="${getCardArtUrl(choice.id)}" alt="${choice.name}" draggable="false" onerror="this.onerror=null;this.src='${getFallbackArtUrl(choice.id)}'" />`,
      `  <span class="gsp-thumb-badge">${badge}</span>`,
      !FINISHED_HQ_COURSES.has(choice.id) ? `  <span class="gsp-thumb-todo" data-gsp-todo-badge>${L("TODO · UNDER ARBETE", "TODO")}</span>` : "",
      '</div>',
      `<div class="gsp-details-kicker">${L("VALD BANA", "SELECTED COURSE")}</div>`,
      `<h2 class="gsp-details-name" data-gsp-details-name>${choice.name}</h2>`,
      `<div class="gsp-details-meta">${holes} · <span aria-label="Kid-friendly rating">${meta?.kidRating ?? "★★★★★"}</span></div>`,
      pitch ? `<div class="gsp-details-pitch" data-gsp-details-pitch>${pitch}</div>` : "",
      `<p class="gsp-details-desc">${desc}</p>`,
      layoutHtml,
    ].join("");
    el.querySelector("[data-gsp-details-play]")?.addEventListener("pointerdown", (e) => {
      if ((e as PointerEvent).button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      this.launchSelected();
    });
    // a hole of the layout: start the round there
    el.querySelectorAll<HTMLButtonElement>("[data-gsp-hole-tile]").forEach((tile) => {
      tile.addEventListener("pointerdown", (e) => {
        if ((e as PointerEvent).button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        setGolfLaunchOptions({ startHole: Number(tile.dataset.gspHoleTile || "1") });
        this.syncLaunchControls();
        this.renderDetails();
      });
    });
    // a tee: everyone plays from it
    el.querySelectorAll<HTMLButtonElement>("[data-gsp-tee]").forEach((btn) => {
      btn.addEventListener("pointerdown", (e) => {
        if ((e as PointerEvent).button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        setRoundSetup({ tee: btn.dataset.gspTee as TeeId });
        for (let p = 0; p < 4; p++) setRoundPlayer(p, { tee: null });
        this.renderDetails();
      });
    });
    el.querySelector("[data-gsp-details-range]")?.addEventListener("pointerdown", (e) => {
      if ((e as PointerEvent).button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      if (meta?.rangeModeId) this.callbacks.onLaunchMode?.(meta.rangeModeId);
    });
  }

  private optionsOpen = false;
  private readonly ac = new AbortController();

  isOptionsOpen(): boolean {
    return this.optionsOpen || this.roundSettings.isOpen();
  }

  setOptionsOpen(open: boolean): void {
    this.optionsOpen = open;
    this.q("[data-gsp-options]").classList.toggle("hidden", !open);
    this.q("[data-gsp-options-backdrop]").classList.toggle("hidden", !open);
    this.q("[data-gsp-options-open]").setAttribute("aria-expanded", String(open));
    if (!open) this.renderDetails();
  }

  private bindEvents(): void {
    window.addEventListener("keydown", (e) => {
      if (!this.visible || !this.optionsOpen || e.key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      this.setOptionsOpen(false);
    }, { capture: true, signal: this.ac.signal });
    // Never let pointer events inside the selector bubble to the world-menu surface:
    // that surface treats any tap as a virtual "shot" picked by screen-x, which used to
    // launch choice #0 (Autumn Ridge) whenever a course card was clicked.
    this.root.addEventListener("pointerdown", (e) => e.stopPropagation());
    const stopAndRun = (el: Element, fn: () => void) => {
      el.addEventListener("pointerdown", (e) => {
        if ((e as PointerEvent).button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        fn();
      });
      el.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
      });
    };

    stopAndRun(this.q("[data-gsp-back]"), () => this.callbacks.onBack());
    stopAndRun(this.q("[data-gsp-prev]"), () => { if (this.kidsPage > 0) { this.kidsPage--; this.renderCourses(); } });
    stopAndRun(this.q("[data-gsp-next]"), () => { this.kidsPage++; this.renderCourses(); });
    stopAndRun(this.q("[data-gsp-driving-range]"), () => this.callbacks.onLaunchMode?.("driving-range"));
    stopAndRun(this.q("[data-gsp-full]"), () => this.callbacks.onFullscreen?.());
    stopAndRun(this.q("[data-gsp-options-open]"), () => this.setOptionsOpen(!this.optionsOpen));
    stopAndRun(this.q("[data-gsp-options-close]"), () => this.setOptionsOpen(false));
    stopAndRun(this.q("[data-gsp-options-backdrop]"), () => this.setOptionsOpen(false));

    stopAndRun(this.viewListBtn, () => {
      this.viewMode = "list";
      this.renderCourses();
    });
    stopAndRun(this.viewGridBtn, () => {
      this.viewMode = "grid";
      this.renderCourses();
    });

    this.searchInput.addEventListener("input", () => {
      this.searchQuery = this.searchInput.value.trim().toLowerCase();
      this.renderCourses();
    });
    this.searchInput.addEventListener("keydown", (e) => {
      e.stopPropagation();
    });

    stopAndRun(this.q("[data-gsp-reset]"), () => {
      this.activeStyle = "all";
      this.searchQuery = "";
      this.searchInput.value = "";
      this.applyLocaleAndState();
    });

    stopAndRun(this.q("[data-gsp-random]"), () => {
      const filtered = this.getFilteredChoices();
      if (filtered.length === 0) return;
      const pick = filtered[Math.floor(Math.random() * filtered.length)];
      this.callbacks.onSelectChoice(pick.originalIndex);
    });
  }

  private buildStaticControls(): void {
    // The Filter drawer has no static controls: its course-type chips are rebuilt per locale.
  }

  private applyLocaleAndState(): void {
    const activeProfile = getPlayerProfile();
    this.root.dataset.profile = activeProfile;
    const bgEl = this.root.querySelector<HTMLImageElement>("[data-gsp-bg]");
    if (bgEl) {
      const nextBg = getBackdropUrl("fantasy-golf");
      if (bgEl.getAttribute("src") !== nextBg) {
        bgEl.onerror = () => {
          bgEl.onerror = null;
          bgEl.src = getFallbackArtUrl("fantasy-golf");
        };
        bgEl.src = nextBg;
      }
    }
    const loc = getLocale();
    const profile = getPlayerProfile();
    document.body.dataset.profile = profile;
    this.root.dataset.profile = profile;

    this.q("[data-gsp-back-label]").textContent = L("TILLBAKA", "BACK");
    this.q("[data-gsp-title]").textContent = L("VÄLJ BANA", "SELECT COURSE");
    this.q("[data-gsp-options-label]").textContent = L("FILTER", "FILTER");
    this.q("[data-gsp-options-title-text]").textContent = L("FILTER", "FILTER");
    this.q("[data-gsp-modes-label]").textContent = L("ANDRA LÄGEN", "OTHER MODES");
    this.searchInput.placeholder = L("Sök bana...", "Search courses...");
    this.q("[data-gsp-filters-title]").textContent = L("BANTYP", "COURSE TYPE");
    this.q("[data-gsp-reset]").textContent = L("ÅTERSTÄLL FILTER", "RESET FILTERS");
    this.q("[data-gsp-random]").textContent = L("SLUMPA BANA", "PLAY RANDOM COURSE");

    // Style filter pills
    this.styleWrap.innerHTML = "";
    for (const sf of STYLE_FILTERS) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "gsp-pill-btn" + (this.activeStyle === sf.key ? " active" : "");
      const n = this.countCoursesOfStyle(sf.key);
      btn.dataset.gspStyleCount = String(n);
      btn.innerHTML = "";
      const name = document.createElement("span");
      name.textContent = loc === "en" ? sf.en : sf.sv;
      const count = document.createElement("span");
      count.className = "gsp-pill-count";
      count.textContent = String(n);
      btn.append(name, count);
      if (n === 0 && sf.key !== "all") btn.classList.add("is-empty");
      btn.addEventListener("pointerdown", (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        this.activeStyle = sf.key;
        this.applyLocaleAndState();
      });
      this.styleWrap.append(btn);
    }

    this.syncLaunchControls();
    this.renderCourses();
  }

  private syncLaunchControls(): void {
    this.focusLookOnSelected();
    this.syncFilterIndicator();
  }

  /** Marks the Filter button while a course type or a search narrows the list. */
  private syncFilterIndicator(): void {
    const active = (this.activeStyle !== "all" ? 1 : 0) + (this.searchQuery ? 1 : 0);
    const btn = this.q("[data-gsp-options-open]");
    btn.classList.toggle("is-filtered", active > 0);
    const dot = this.q("[data-gsp-filter-dot]");
    dot.hidden = active === 0;
    dot.textContent = String(active);
    btn.setAttribute(
      "aria-label",
      active > 0 ? L(`Filter, ${active} aktivt`, `Filter, ${active} active`) : L("Filter", "Filter"),
    );
    const reset = this.root.querySelector<HTMLButtonElement>("[data-gsp-reset]");
    if (reset) reset.disabled = active === 0;
  }


  /** How many courses in the list belong to a course type ("all" = every course shown). */
  private countCoursesOfStyle(key: CourseStyleKey): number {
    if (!this.currentView) return 0;
    return this.currentView.choices.filter((choice) => {
      if (choice.id === "driving-range" || choice.id === "boss-battle") return false;
      if (key === "all") return true;
      return COURSE_META[choice.id]?.style === key;
    }).length;
  }

  private getFilteredChoices(): { choice: MenuChoice; originalIndex: number }[] {
    if (!this.currentView) return [];
    const results: { choice: MenuChoice; originalIndex: number }[] = [];
    this.currentView.choices.forEach((choice, idx) => {
      if (choice.id === "driving-range" || choice.id === "boss-battle") return;
      const meta = COURSE_META[choice.id];
      if (this.activeStyle !== "all" && meta && meta.style !== this.activeStyle) return;
      if (this.searchQuery) {
        const hay = `${choice.name} ${choice.tagline ?? ""} ${meta?.badgeSv ?? ""} ${meta?.badgeEn ?? ""} ${meta?.highlightSv ?? ""} ${meta?.highlightEn ?? ""}`.toLowerCase();
        if (!hay.includes(this.searchQuery)) return;
      }
      results.push({ choice, originalIndex: idx });
    });
    return results;
  }

  private renderCourses(): void {
    this.viewListBtn.classList.toggle("active", this.viewMode === "list");
    this.viewGridBtn.classList.toggle("active", this.viewMode === "grid");
    this.listEl.classList.toggle("grid-view", this.viewMode === "grid");

    this.ensureValidSelection();
    const items = this.getFilteredChoices();
    const loc = getLocale();
    this.renderDetails();
    this.countEl.textContent = L(
      `${items.length} ${items.length === 1 ? "BANA" : "BANOR"}`,
      `${items.length} ${items.length === 1 ? "COURSE" : "COURSES"}`,
    );

    this.listEl.innerHTML = "";
    if (items.length === 0) {
      const empty = document.createElement("div");
      empty.className = "gsp-empty";
      empty.textContent = L("Inga banor matchar ditt filter.", "No courses match your filter.");
      this.listEl.append(empty);
      return;
    }

    const isKids = getPlayerProfile() === "kids";
    const pageSize = 6;
    const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
    if (this.kidsPage >= totalPages) this.kidsPage = totalPages - 1;
    if (this.kidsPage < 0) this.kidsPage = 0;
    const visibleItems = isKids ? items.slice(this.kidsPage * pageSize, (this.kidsPage + 1) * pageSize) : items;
    const prevBtn = this.root.querySelector<HTMLButtonElement>("[data-gsp-prev]");
    const nextBtn = this.root.querySelector<HTMLButtonElement>("[data-gsp-next]");
    if (prevBtn) prevBtn.disabled = this.kidsPage <= 0;
    if (nextBtn) nextBtn.disabled = this.kidsPage >= totalPages - 1;
    const dotsEl = this.root.querySelector<HTMLElement>("[data-gsp-dots]");
    if (dotsEl) {
      dotsEl.innerHTML = "";
      if (isKids && totalPages > 1) {
        for (let p = 0; p < totalPages; p++) {
          const d = document.createElement("button"); d.type = "button";
          d.className = "gsp-kids-dot" + (p === this.kidsPage ? " active" : "");
          d.addEventListener("pointerdown", (ev) => { ev.preventDefault(); ev.stopPropagation(); this.kidsPage = p; this.renderCourses(); });
          dotsEl.append(d);
        }
      }
    }
    const titleEl = this.root.querySelector<HTMLElement>("[data-gsp-title]");
    if (titleEl && isKids) titleEl.textContent = L("VÄLJ BANA!", "PICK A COURSE!");
    for (const { choice, originalIndex } of visibleItems) {
      const meta = COURSE_META[choice.id] ?? {
        style: "fantasy",
        badgeSv: "GOLF",
        badgeEn: "GOLF",
        accent: "#1d8cf8",
        lengthLabel: "18 HÅL · PAR 72",
        kidRating: "★★★★★",
        highlightSv: choice.tagline ?? "",
        highlightEn: choice.tagline ?? "",
      };

      const row = document.createElement("div");
      row.className = "gsp-course-row" + (this.selectedChoiceIndex === originalIndex ? " selected" : "");
      row.dataset.courseId = choice.id;
      row.dataset.choiceIndex = String(originalIndex);
      row.style.setProperty("--course-accent", meta.accent);

      const artUrl = getCardArtUrl(choice.id);
      const badge = loc === "en" ? meta.badgeEn : meta.badgeSv;
      const copy = COURSE_COPY[choice.id];
      const desc = copy ? (loc === "en" ? copy.en : copy.sv) : loc === "en" ? meta.highlightEn : meta.highlightSv;
      const pitch = copy ? (loc === "en" ? copy.pitchEn : copy.pitchSv) : "";
      const holesLabel = courseLengthLabel(choice.id, loc !== "en") ?? (loc === "en" ? "18 HOLES · PAR 72" : meta.lengthLabel);

      row.innerHTML = [
        '<div class="gsp-thumb-wrap">',
        `  <img class="gsp-thumb" src="${artUrl}" alt="${choice.name}" draggable="false" onerror="this.onerror=null;this.src='${getFallbackArtUrl(choice.id)}'" />`,
        `  <span class="gsp-thumb-badge">${badge}</span>${!FINISHED_HQ_COURSES.has(choice.id) ? `<span class="gsp-thumb-todo" data-gsp-todo-badge>${L("TODO · UNDER ARBETE", "TODO")}</span>` : ""}`,
        '</div>',
        '<div class="gsp-course-info">',
        '  <div class="gsp-course-top">',
        `    <h2 class="gsp-course-name">${choice.name}</h2>`,
        `    <span class="gsp-course-stars" aria-label="Kid-friendly rating">${meta.kidRating}</span>`,
        '  </div>',
        `  <div class="gsp-course-meta">${holesLabel}</div>`,
        pitch ? `  <div class="gsp-course-pitch">${pitch}</div>` : "",
        `  <p class="gsp-course-desc">${desc}</p>`,
        '</div>',
        // Play, right in the list: one click on it picks the course and opens the round settings
        `<button class="gsp-row-play" data-gsp-row-play type="button" aria-label="${L("Spela", "Play")} ${choice.name}"><span class="gsp-row-play-ico">▶</span>${L("SPELA", "PLAY")}</button>`,
      ].join("\n");

      row.addEventListener("pointerdown", (e) => {
        if (e.button !== 0) return;
        const target = e.target as HTMLElement;
        if (target.closest(".gsp-range-btn") && meta.rangeModeId) {
          e.preventDefault();
          e.stopPropagation();
          this.callbacks.onLaunchMode?.(meta.rangeModeId);
          return;
        }
        if (target.closest("[data-gsp-row-play]")) {
          e.preventDefault();
          e.stopPropagation();
          this.selectCourse(originalIndex);
          this.launchSelected();
          return;
        }
        // In Kids mode, a single click on a big course card launches right away!
        this.selectCourse(originalIndex);
        if (getPlayerProfile() === "kids") {
          e.preventDefault();
          e.stopPropagation();
          this.launchSelected();
        }
      });
      row.addEventListener("dblclick", (e) => {
        e.preventDefault();
        this.selectCourse(originalIndex);
        this.launchSelected();
      });

      this.listEl.append(row);
    }
  }
}
