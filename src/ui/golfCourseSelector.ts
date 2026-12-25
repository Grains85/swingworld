import type { MenuChoice, MenuView, PlayableModeId } from "../catalog/types";
import { COURSE_COPY } from "./courseCopy";
import { RoundSettingsScreen } from "./roundSettings";
import { ensureSwingFocusStyle, SWING_FOCUS_CLASS, swingHintHtml } from "./swingFocus";
import { courseLengthLabel, renderCourseLayoutHtml } from "./courseLayoutMap";
import { getRoundSetup, onRoundSetupChange, setRoundPlayer, setRoundSetup } from "../modes/fantasy/course/roundSetup";
import type { TeeId } from "../modes/fantasy/course/courseTees";
import { getLocale, L, onLocaleChange, setLocale, type Locale } from "../i18n/index";
import {
  getPlayerProfile,
  onPlayerProfileChange,
  setPlayerProfile,
  type PlayerProfile,
} from "../core/playerProfile";
import { focusCourseLook, getCourseLookPreset, getGolfLaunchOptions, onSeasonChange, onVisualStyleChange, resetGolfLaunchDefaultsForProfile, setCourseLookPreset, setGolfLaunchOptions, type CourseLookPreset, type GimmeDistanceM } from "../modes/fantasy/course/golfLaunchOptions";
import type { WindMode } from "../modes/fantasy/course/courseWind";
import { ASSIST_LEVELS, BOOST_STEPS, getBallDynamics, GRAVITY_PRESETS, onBallDynamicsChange, setBallDynamics, type AssistLevel, type GravityPreset } from "../modes/fantasy/course/ballDynamics";
import { getBackdropUrl, getCardArtUrl, getFallbackArtUrl } from "./menuArtwork";

type CourseStyleKey = "all" | "real" | "realistic" | "robot" | "voxel" | "garden" | "pony" | "fantasy" | "jungle" | "coastal" | "space" | "candy";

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
  "pebble-beach": {
    style: "real",
    badgeSv: "VERKLIG BANA",
    badgeEn: "REAL COURSE",
    accent: "#0ea5e9",
    lengthLabel: "18 HÅL · PAR 72 · 6 437 M",
    kidRating: "★★★★★",
    highlightSv: "Importerad från OpenStreetMap + höjddata (DEM): Kaliforniens ikoniska kustbana med 148 bunkrar, klippor & Carmel Bay",
    highlightEn: "Imported from OpenStreetMap + DEM elevation: California's iconic coastal links with 148 bunkers, ocean cliffs & Carmel Bay",
  },
  "galekin-minecraft": {
    style: "voxel",
    badgeSv: "MINECRAFT-KARTA",
    badgeEn: "MINECRAFT MAP",
    accent: "#10b981",
    lengthLabel: "18 HÅL · PAR 72 · 6 197 M",
    kidRating: "★★★★★",
    highlightSv: "Minecraft-kartan Kingdom of Galekin som 18-håls mästerskapsbana i en riktig blockvärld: utslagstorn, grottor, vulkaner, svävande öar, byar och mobbar — och Borgen Galekin vid horisonten.",
    highlightEn: "The Kingdom of Galekin Minecraft map as an 18-hole championship course in a true block world: tee towers, caves, volcanoes, floating islands, villages and mobs — and Galekin Keep on the horizon.",
  },
  "st-andrews": {
    style: "real",
    badgeSv: "VERKLIG BANA",
    badgeEn: "REAL COURSE",
    accent: "#10b981",
    lengthLabel: "18 HÅL · PAR 72 · 6 362 M",
    kidRating: "★★★★★",
    highlightSv: "Importerad från OpenStreetMap + höjddata (DEM): Golfens hemvist i Skottland med 147 pot-bunkrar, dubbelgreener, Swilcan Burn & Road Hole",
    highlightEn: "Imported from OpenStreetMap + DEM elevation: The Home of Golf in Scotland with 147 pot bunkers, double greens, Swilcan Burn & Road Hole",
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
  "minecraft-golf": {
    style: "voxel",
    badgeSv: "VOXEL",
    badgeEn: "VOXEL",
    accent: "#4ade80",
    lengthLabel: "18 HÅL · PAR 72",
    kidRating: "★★★★★",
    highlightSv: "Riktig blockvärld: skyhöga utslagstorn, grottor, vulkaner med lava, svävande öar, byar och mobbar — plus slime-studs och TNT-boost",
    highlightEn: "A true block world: sky-high tee towers, caves, volcanoes with lava, floating islands, villages and mobs — plus slime pads and TNT boosts",
  },
  "pvz-golf": {
    style: "garden",
    badgeSv: "TRÄDGÅRD",
    badgeEn: "GARDEN",
    accent: "#a3e635",
    lengthLabel: "18 HÅL · PAR 72",
    kidRating: "★★★★★",
    highlightSv: "Rutig trädgårdsfairway med solrosor, ärtskjutare, valnötter & busiga zombies",
    highlightEn: "Checkered suburban lawn with Sunflowers, Peashooters, Wall-nuts & goofy Zombies",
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

const STYLE_FILTERS: { key: CourseStyleKey; sv: string; en: string }[] = [
  { key: "all", sv: "ALLA", en: "ALL" },
  { key: "real", sv: "VERKLIGA", en: "REAL" },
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
 * Authentic GSPro-inspired "SELECT COURSE / VÄLJ BANA" screen for Swingworld Golf.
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
  private readonly playerWrap: HTMLElement;
  private readonly holeSelect: HTMLSelectElement;
  private readonly holeQuickBtns: HTMLButtonElement[];
  private readonly viewListBtn: HTMLButtonElement;
  private readonly viewGridBtn: HTMLButtonElement;
  private readonly unsubLocale: () => void;
  private readonly unsubProfile: () => void;
  private readonly unsubVisualStyle: () => void;
  private readonly unsubSeason: () => void;
  private readonly unsubDynamics: () => void;
  private readonly unsubTee: () => void;

  private readonly roundSettings: RoundSettingsScreen;
  private currentView: MenuView | null = null;
  private visible = false;
  private viewMode: "list" | "grid" = "list";
  private activeStyle: CourseStyleKey = "all";
  private searchQuery = "";
  private selectedChoiceIndex = 0;

  constructor(parent: HTMLElement, callbacks: GolfCourseSelectorCallbacks) {
    this.callbacks = callbacks;
    this.root = document.createElement("div");
    this.root.className = "gspro-selector hidden";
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
      '    <button class="gsp-options-btn" data-gsp-options-open type="button" aria-haspopup="dialog" aria-expanded="false">⚙ <span data-gsp-options-label>INSTÄLLNINGAR</span></button>',
      '    <button class="gsp-icon-btn" data-gsp-full type="button" title="Helskärm">⛶</button>',
      '  </div>',
      '</header>',
      '<div class="gsp-body">',
      '  <main class="gsp-main">',
      '    <div class="gsp-course-list" data-gsp-list></div>',
      '  </main>',
      '  <aside class="gsp-sidebar">',
      '    <section class="gsp-details" data-gsp-details aria-live="polite"></section>',
      '  </aside>',
      '</div>',
      '<div class="gsp-options-backdrop hidden" data-gsp-options-backdrop></div>',
      '<div class="gsp-options hidden" data-gsp-options role="dialog" aria-modal="true">',
      '  <div class="gsp-options-head">',
      '    <span class="gsp-options-title" data-gsp-options-title>⚙ INSTÄLLNINGAR</span>',
      '    <button class="gsp-options-close" data-gsp-options-close type="button" aria-label="Stäng">✕</button>',
      '  </div>',
      '  <div class="gsp-options-scroll">',
      '    <div class="gsp-side-head">',
      '      <span class="gsp-side-title" data-gsp-filters-title>FILTER & INSTÄLLNINGAR</span>',
      '      <span class="gsp-side-count" data-gsp-count>5 BANOR</span>',
      '    </div>',
      '    <div class="gsp-side-section">',
      '      <label class="gsp-side-label" data-gsp-style-label>BANTYP</label>',
      '      <div class="gsp-pill-grid" data-gsp-styles></div>',
      '    </div>',
      '    <div class="gsp-side-section">',
      '      <label class="gsp-side-label" data-gsp-players-label>ANTAL SPELARE</label>',
      '      <div class="gsp-player-row" data-gsp-players></div>',
      '    </div>',
      '    <div class="gsp-side-section">',
      '      <label class="gsp-side-label" data-gsp-hole-label>STARTHÅL</label>',
      '      <div class="gsp-hole-quick">',
      '        <button class="gsp-pill-btn active" data-gsp-hole-quick="1" type="button">HÅL 1 (FRAM 9)</button>',
      '        <button class="gsp-pill-btn" data-gsp-hole-quick="10" type="button">HÅL 10 (BAK 9)</button>',
      '      </div>',
      '      <select class="gsp-select" data-gsp-hole-select></select>',
      '    </div>',
      '    <div class="gsp-side-section">',
      '      <label class="gsp-side-label" data-gsp-vstyle-label>BANSTIL</label>',
      '      <div class="gsp-look-grid">',
      '        <button class="gsp-pill-btn" data-gsp-look-opt="summer" type="button">SOMMAR</button>',
      '        <button class="gsp-pill-btn" data-gsp-look-opt="autumn" type="button">HÖST</button>',
      '        <button class="gsp-pill-btn" data-gsp-look-opt="cartoon" type="button">TECKNAT</button>',
      '        <button class="gsp-pill-btn" data-gsp-look-opt="block" type="button">BLOCK</button>',
      '      </div>',
      '    </div>',
      '    <div class="gsp-side-section">',
      '      <label class="gsp-side-label" data-gsp-diff-label>SPELKÄNSLA</label>',
      '      <div class="gsp-diff-row">',
      '        <button class="gsp-pill-btn" data-gsp-diff="kids" type="button">BARN · FÖRLÅTANDE</button>',
      '        <button class="gsp-pill-btn" data-gsp-diff="adult" type="button">VUXEN · STANDARD</button>',
      '      </div>',
      '    </div>',
      '    <div class="gsp-side-section">',
      '      <label class="gsp-side-label" data-gsp-wind-label>VIND</label>',
      '      <div class="gsp-diff-row gsp-opt-row">',
      '        <button class="gsp-pill-btn" data-gsp-wind-opt="calm" type="button">LUGNT</button>',
      '        <button class="gsp-pill-btn" data-gsp-wind-opt="breeze" type="button">BRIS</button>',
      '        <button class="gsp-pill-btn" data-gsp-wind-opt="windy" type="button">BLÅSIGT</button>',
      '      </div>',
      '    </div>',
      '    <div class="gsp-side-section">',
      '      <label class="gsp-side-label" data-gsp-gimme-label>GIMME-CIRKEL</label>',
      '      <div class="gsp-diff-row gsp-opt-row">',
      '        <button class="gsp-pill-btn" data-gsp-gimme-opt="3" type="button">3 M</button>',
      '        <button class="gsp-pill-btn" data-gsp-gimme-opt="2" type="button">2 M</button>',
      '        <button class="gsp-pill-btn" data-gsp-gimme-opt="1.5" type="button">1.5 M</button>',
      '        <button class="gsp-pill-btn" data-gsp-gimme-opt="0" type="button">AV</button>',
      '      </div>',
      '    </div>',
      '    <div class="gsp-side-section">',
      '      <label class="gsp-side-label" data-gsp-gravity-label>GRAVITATION</label>',
      '      <div class="gsp-diff-row gsp-opt-row">',
      '        <button class="gsp-pill-btn" data-gsp-gravity-opt="normal" type="button">Normal</button>',
      '        <button class="gsp-pill-btn" data-gsp-gravity-opt="arcade" type="button">Arkad</button>',
      '        <button class="gsp-pill-btn" data-gsp-gravity-opt="moon" type="button">Måne</button>',
      '        <button class="gsp-pill-btn" data-gsp-gravity-opt="heavy" type="button">Tung</button>',
      '      </div>',
      '    </div>',
      '    <div class="gsp-side-section">',
      '      <label class="gsp-side-label" data-gsp-assist-label>AUTO-HJÄLP (1–5)</label>',
      '      <div class="gsp-diff-row gsp-opt-row">',
      '        <button class="gsp-pill-btn" data-gsp-assist-opt="1" type="button">1 Pro</button>',
      '        <button class="gsp-pill-btn" data-gsp-assist-opt="2" type="button">2 Klubb</button>',
      '        <button class="gsp-pill-btn" data-gsp-assist-opt="3" type="button">3 Barn</button>',
      '        <button class="gsp-pill-btn" data-gsp-assist-opt="4" type="button">4 Super</button>',
      '        <button class="gsp-pill-btn" data-gsp-assist-opt="5" type="button">5 Magnet</button>',
      '      </div>',
      '    </div>',
      '    <div class="gsp-side-section">',
      '      <label class="gsp-side-label" data-gsp-boost-label>EXTRA KRAFT</label>',
      '      <div class="gsp-diff-row gsp-opt-row">',
      '        <button class="gsp-pill-btn" data-gsp-boost-opt="100" type="button">100%</button>',
      '        <button class="gsp-pill-btn" data-gsp-boost-opt="115" type="button">115%</button>',
      '        <button class="gsp-pill-btn" data-gsp-boost-opt="130" type="button">130%</button>',
      '        <button class="gsp-pill-btn" data-gsp-boost-opt="145" type="button">145%</button>',
      '        <button class="gsp-pill-btn" data-gsp-boost-opt="160" type="button">160%</button>',
      '      </div>',
      '    </div>',
      '    <div class="gsp-side-actions">',
      '      <button class="gsp-reset-btn" data-gsp-reset type="button">ÅTERSTÄLL FILTER</button>',
      '      <button class="gsp-random-btn" data-gsp-random type="button">SLUMPA BANA</button>',
      '    </div>',
      '    <div class="gsp-side-section">',
      '      <label class="gsp-side-label" data-gsp-lang-label>SPRÅK</label>',
      '      <div class="gsp-seg" data-gsp-lang-seg>',
      '        <button class="gsp-seg-btn" data-gsp-lang="sv" type="button">SV</button>',
      '        <button class="gsp-seg-btn" data-gsp-lang="en" type="button">EN</button>',
      '      </div>',
      '    </div>',
      '    <div class="gsp-side-section">',
      '      <label class="gsp-side-label" data-gsp-modes-label>ANDRA LÄGEN</label>',
      '      <div class="gsp-diff-row">',
      '        <button class="gsp-pill-btn gsp-dr-btn" data-gsp-driving-range type="button">🎯 DRIVING RANGE</button>',
      '      </div>',
      '    </div>',
      '    <div class="gsp-view-toggle" role="group" aria-label="View mode" hidden>',
      '      <button class="gsp-view-btn active" data-gsp-view="list" type="button">☰</button>',
      '      <button class="gsp-view-btn" data-gsp-view="grid" type="button">⊞</button>',
      '    </div>',
      '    <span data-gsp-players-pill hidden></span>',
      '  </div>',
      '</div>',
    ].join("\n");

    parent.append(this.root);

    this.searchInput = this.q("[data-gsp-search]") as HTMLInputElement;
    this.listEl = this.q("[data-gsp-list]");
    this.countEl = this.q("[data-gsp-count]");
    this.styleWrap = this.q("[data-gsp-styles]");
    this.playerWrap = this.q("[data-gsp-players]");
    this.holeSelect = this.q("[data-gsp-hole-select]") as HTMLSelectElement;
    this.holeQuickBtns = Array.from(this.root.querySelectorAll<HTMLButtonElement>("[data-gsp-hole-quick]"));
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
    this.unsubVisualStyle = onVisualStyleChange(() => this.syncLaunchControls());
    this.unsubSeason = onSeasonChange(() => this.syncLaunchControls());
    this.unsubDynamics = onBallDynamicsChange(() => this.syncLaunchControls());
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
    this.unsubLocale();
    this.unsubProfile();
    this.unsubVisualStyle();
    this.unsubSeason();
    this.unsubDynamics();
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
      '  <div class="gsp-details-head-row">',
      `    <button class="gsp-settings-chip" data-gsp-settings-chip type="button">${this.settingsSummary()} <span class="gsp-chip-edit">${L("⚙ Ändra", "⚙ Edit")}</span></button>`,
      meta?.rangeModeId ? `    <button class="gsp-details-range" data-gsp-details-range type="button">${loc === "en" ? (meta.rangeTitleEn ?? "Range Mode") : (meta.rangeTitleSv ?? "Range-läge")}</button>` : "",
      '  </div>',
      '</div>',
      '<div class="gsp-details-art">',
      `  <img src="${getCardArtUrl(choice.id)}" alt="${choice.name}" draggable="false" onerror="this.onerror=null;this.src='${getFallbackArtUrl(choice.id)}'" />`,
      `  <span class="gsp-thumb-badge">${badge}</span>`,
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
    el.querySelector("[data-gsp-settings-chip]")?.addEventListener("pointerdown", (e) => {
      if ((e as PointerEvent).button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      this.setOptionsOpen(true);
    });
    el.querySelector("[data-gsp-details-range]")?.addEventListener("pointerdown", (e) => {
      if ((e as PointerEvent).button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      if (meta?.rangeModeId) this.callbacks.onLaunchMode?.(meta.rangeModeId);
    });
  }

  private settingsSummary(): string {
    const o = getGolfLaunchOptions();
    const look = getCourseLookPreset("summer");
    const lookLbl = look === "autumn" ? L("Höst", "Autumn") : look === "cartoon" ? L("Tecknat", "Cartoon") : look === "block" ? "Block" : L("Sommar", "Summer");
    const prof = getPlayerProfile() === "kids" ? L("Barn", "Kids") : L("Vuxen", "Adult");
    const wind = o.windMode === "calm" ? L("Lugnt", "Calm") : o.windMode === "windy" ? L("Blåsigt", "Windy") : L("Bris", "Breeze");
    return `${o.playerCount}P · ${L("Hål", "Hole")} ${o.startHole} · ${lookLbl} · ${prof} · ${wind}`;
  }

  private optionsOpen = false;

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
    }, true);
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
    stopAndRun(this.q("[data-gsp-driving-range]"), () => this.callbacks.onLaunchMode?.("driving-range"));
    stopAndRun(this.q("[data-gsp-full]"), () => this.callbacks.onFullscreen?.());
    stopAndRun(this.q("[data-gsp-options-open]"), () => this.setOptionsOpen(!this.optionsOpen));
    stopAndRun(this.q("[data-gsp-options-close]"), () => this.setOptionsOpen(false));
    stopAndRun(this.q("[data-gsp-options-backdrop]"), () => this.setOptionsOpen(false));

    this.root.querySelectorAll<HTMLButtonElement>("[data-gsp-lang]").forEach((btn) => {
      stopAndRun(btn, () => {
        const lang = btn.dataset.gspLang as Locale | undefined;
        if (lang === "sv" || lang === "en") setLocale(lang);
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>("[data-gsp-profile], [data-gsp-diff]").forEach((btn) => {
      stopAndRun(btn, () => {
        const p = (btn.dataset.gspProfile ?? btn.dataset.gspDiff) as PlayerProfile | undefined;
        if (p === "kids" || p === "adult") { resetGolfLaunchDefaultsForProfile(); setPlayerProfile(p); }
      });
    });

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

    this.holeQuickBtns.forEach((btn) => {
      stopAndRun(btn, () => {
        const h = Number(btn.dataset.gspHoleQuick || "1");
        setGolfLaunchOptions({ startHole: h });
        this.syncLaunchControls();
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>("[data-gsp-look], [data-gsp-look-opt]").forEach((btn) => {
      stopAndRun(btn, () => {
        const preset = (btn.dataset.gspLook ?? btn.dataset.gspLookOpt) as CourseLookPreset | undefined;
        if (preset === "summer" || preset === "autumn" || preset === "cartoon" || preset === "block") {
          setCourseLookPreset(preset);
          this.syncLaunchControls();
        }
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>("[data-gsp-wind-opt]").forEach((btn) => {
      stopAndRun(btn, () => {
        const w = btn.dataset.gspWindOpt as WindMode;
        if (w === "calm" || w === "breeze" || w === "windy") { setGolfLaunchOptions({ windMode: w }); this.syncLaunchControls(); }
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>("[data-gsp-gimme-opt]").forEach((btn) => {
      stopAndRun(btn, () => {
        const g = Number(btn.dataset.gspGimmeOpt) as GimmeDistanceM;
        setGolfLaunchOptions({ gimmeDistanceM: g });
        this.syncLaunchControls();
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>("[data-gsp-gravity-opt]").forEach((btn) => {
      stopAndRun(btn, () => {
        const g = btn.dataset.gspGravityOpt as GravityPreset;
        if ((GRAVITY_PRESETS as readonly string[]).includes(g)) {
          setBallDynamics({ gravity: g });
          this.syncLaunchControls();
        }
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>("[data-gsp-assist-opt]").forEach((btn) => {
      stopAndRun(btn, () => {
        const a = Number(btn.dataset.gspAssistOpt) as AssistLevel;
        if ((ASSIST_LEVELS as readonly number[]).includes(a)) {
          setBallDynamics({ assist: a });
          this.syncLaunchControls();
        }
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>("[data-gsp-boost-opt]").forEach((btn) => {
      stopAndRun(btn, () => {
        const b = Number(btn.dataset.gspBoostOpt);
        if ((BOOST_STEPS as readonly number[]).includes(b)) {
          setBallDynamics({ boostPct: b });
          this.syncLaunchControls();
        }
      });
    });
    this.holeSelect.addEventListener("change", () => {
      setGolfLaunchOptions({ startHole: Number(this.holeSelect.value || "1") });
      this.syncLaunchControls();
    });

    stopAndRun(this.q("[data-gsp-reset]"), () => {
      this.activeStyle = "all";
      this.searchQuery = "";
      this.searchInput.value = "";
      resetGolfLaunchDefaultsForProfile();
      setGolfLaunchOptions({ playerCount: 1, startHole: 1 });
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
    // 1P..4P player pills
    this.playerWrap.innerHTML = "";
    for (let n = 1; n <= 4; n++) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "gsp-pill-btn";
      btn.dataset.gspPcount = String(n);
      btn.textContent = `${n}P`;
      btn.addEventListener("pointerdown", (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        setGolfLaunchOptions({ playerCount: n });
        this.syncLaunchControls();
      });
      this.playerWrap.append(btn);
    }
  }

  private applyLocaleAndState(): void {
    const activeProfile = getPlayerProfile();
    this.root.dataset.profile = activeProfile;
    const bgEl = this.root.querySelector<HTMLImageElement>("[data-gsp-bg]");
    if (bgEl) {
      const nextBg = getBackdropUrl("fantasy-golf", activeProfile);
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
    this.q("[data-gsp-options-label]").textContent = L("INSTÄLLNINGAR", "OPTIONS");
    this.q("[data-gsp-options-title]").textContent = L("⚙ INSTÄLLNINGAR", "⚙ OPTIONS");
    this.q("[data-gsp-lang-label]").textContent = L("SPRÅK", "LANGUAGE");
    this.q("[data-gsp-modes-label]").textContent = L("ANDRA LÄGEN", "OTHER MODES");
    this.searchInput.placeholder = L("Sök bana...", "Search courses...");
    this.q("[data-gsp-filters-title]").textContent = L("KATEGORI", "FILTER");
    this.q("[data-gsp-style-label]").textContent = L("BANTYP", "COURSE STYLE");
    this.q("[data-gsp-players-label]").textContent = L("ANTAL SPELARE", "PLAYERS");
    this.q("[data-gsp-hole-label]").textContent = L("STARTHÅL", "STARTING HOLE");
    this.q("[data-gsp-wind-label]").textContent = L("VIND", "WIND");
    this.q("[data-gsp-gimme-label]").textContent = L("GIMME-CIRKEL", "GIMME CIRCLE");
    this.q("[data-gsp-gravity-label]").textContent = L("GRAVITATION", "GRAVITY");
    this.q("[data-gsp-assist-label]").textContent = L("AUTO-HJÄLP (1–5)", "AUTO-ASSIST (1–5)");
    this.q("[data-gsp-boost-label]").textContent = L("EXTRA KRAFT", "POWER BOOST");
    this.root.querySelectorAll<HTMLButtonElement>("[data-gsp-gravity-opt]").forEach((btn) => {
      const g = btn.dataset.gspGravityOpt;
      btn.textContent = g === "normal" ? L("Normal", "Normal") : g === "arcade" ? L("Arkad", "Arcade") : g === "moon" ? L("Måne", "Moon") : L("Tung", "Heavy");
    });
    this.root.querySelectorAll<HTMLButtonElement>("[data-gsp-assist-opt]").forEach((btn) => {
      const a = Number(btn.dataset.gspAssistOpt);
      btn.textContent = a === 1 ? "1 Pro" : a === 2 ? L("2 Klubb", "2 Club") : a === 3 ? L("3 Barn", "3 Family") : a === 4 ? "4 Super" : "5 Magnet";
    });
    this.q("[data-gsp-vstyle-label]").textContent = L("UTFÖRANDE", "STYLE");
    this.q("[data-gsp-diff-label]").textContent = L("SPELKÄNSLA", "DIFFICULTY");
    this.root.querySelectorAll<HTMLButtonElement>("[data-gsp-wind-opt]").forEach((btn) => {
      const w = btn.dataset.gspWindOpt;
      btn.textContent = w === "calm" ? L("Lugnt 0 m/s", "Calm 0 m/s") : w === "breeze" ? L("Bris 3–5", "Breeze 3–5") : L("Blåsigt 7–10", "Windy 7–10");
    });
    this.root.querySelectorAll<HTMLButtonElement>("[data-gsp-gimme-opt]").forEach((btn) => {
      const g = Number(btn.dataset.gspGimmeOpt);
      btn.textContent = g === 0 ? L("Av", "Off") : g.toFixed(1) + "m";
    });
    this.q("[data-gsp-reset]").textContent = L("ÅTERSTÄLL FILTER", "RESET FILTERS");
    this.q("[data-gsp-random]").textContent = L("SLUMPA BANA", "PLAY RANDOM COURSE");

    // Quick hole buttons
    if (this.holeQuickBtns[0]) this.holeQuickBtns[0].textContent = L("HÅL 1 (FRAM 9)", "HOLE 1 (FRONT 9)");
    if (this.holeQuickBtns[1]) this.holeQuickBtns[1].textContent = L("HÅL 10 (BAK 9)", "HOLE 10 (BACK 9)");

    // Rebuild 1..18 hole options in current language
    const launch = getGolfLaunchOptions();
    this.holeSelect.innerHTML = "";
    for (let h = 1; h <= 18; h++) {
      const opt = document.createElement("option");
      opt.value = String(h);
      opt.textContent = L(`Starta på Hål ${h}`, `Start on Hole ${h}`);
      if (h === launch.startHole) opt.selected = true;
      this.holeSelect.append(opt);
    }

    // Style filter pills
    this.styleWrap.innerHTML = "";
    for (const sf of STYLE_FILTERS) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "gsp-pill-btn" + (this.activeStyle === sf.key ? " active" : "");
      btn.textContent = loc === "en" ? sf.en : sf.sv;
      btn.addEventListener("pointerdown", (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        this.activeStyle = sf.key;
        this.applyLocaleAndState();
      });
      this.styleWrap.append(btn);
    }

    // Topbar language & profile toggles
    this.root.querySelectorAll<HTMLButtonElement>("[data-gsp-lang]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.gspLang === loc);
    });
    this.root.querySelectorAll<HTMLButtonElement>("[data-gsp-profile]").forEach((btn) => {
      const p = btn.dataset.gspProfile;
      btn.textContent = p === "kids" ? L("BARN", "KIDS") : L("VUXEN", "ADULT");
      btn.classList.toggle("active", p === profile);
    });
    this.root.querySelectorAll<HTMLButtonElement>("[data-gsp-diff]").forEach((btn) => {
      const p = btn.dataset.gspDiff;
      btn.textContent = p === "kids" ? L("BARN · FÖRLÅTANDE", "KIDS · FORGIVING") : L("VUXEN · STANDARD", "ADULT · STANDARD");
      btn.classList.toggle("active", p === profile);
    });

    this.syncLaunchControls();
    this.renderCourses();
  }

  private syncLaunchControls(): void {
    this.focusLookOnSelected();
    const launch = getGolfLaunchOptions();
    this.q("[data-gsp-players-pill]").textContent = L(
      `${launch.playerCount} ${launch.playerCount === 1 ? "SPELARE" : "SPELARE"}`,
      `${launch.playerCount} ${launch.playerCount === 1 ? "PLAYER" : "PLAYERS"}`,
    );
    this.playerWrap.querySelectorAll<HTMLButtonElement>("[data-gsp-pcount]").forEach((btn) => {
      btn.classList.toggle("active", Number(btn.dataset.gspPcount) === launch.playerCount);
    });
    this.holeQuickBtns.forEach((btn) => {
      btn.classList.toggle("active", Number(btn.dataset.gspHoleQuick) === launch.startHole);
    });
    this.holeSelect.value = String(launch.startHole);
    this.root.querySelectorAll<HTMLButtonElement>("[data-gsp-wind-opt]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.gspWindOpt === launch.windMode);
    });
    const chip = this.root.querySelector("[data-gsp-settings-chip]");
    if (chip?.firstChild) chip.firstChild.textContent = this.settingsSummary() + " ";
    const activeLook = getCourseLookPreset("summer");
    this.root.querySelectorAll<HTMLButtonElement>("[data-gsp-look], [data-gsp-look-opt]").forEach((btn) => {
      const preset = (btn.dataset.gspLook ?? btn.dataset.gspLookOpt) as CourseLookPreset | undefined;
      if (preset === "summer") btn.textContent = L("SOMMAR", "SUMMER");
      else if (preset === "autumn") btn.textContent = L("HÖST", "AUTUMN");
      else if (preset === "cartoon") btn.textContent = L("TECKNAT", "CARTOON");
      else if (preset === "block") btn.textContent = L("BLOCK", "BLOCK");
      btn.classList.toggle("active", preset === activeLook);
    });
    this.root.querySelectorAll<HTMLButtonElement>("[data-gsp-gimme-opt]").forEach((btn) => {
      btn.classList.toggle("active", Number(btn.dataset.gspGimmeOpt) === launch.gimmeDistanceM);
    });
    const dyn = getBallDynamics();
    this.root.querySelectorAll<HTMLButtonElement>("[data-gsp-gravity-opt]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.gspGravityOpt === dyn.gravity);
    });
    this.root.querySelectorAll<HTMLButtonElement>("[data-gsp-assist-opt]").forEach((btn) => {
      btn.classList.toggle("active", Number(btn.dataset.gspAssistOpt) === dyn.assist);
    });
    this.root.querySelectorAll<HTMLButtonElement>("[data-gsp-boost-opt]").forEach((btn) => {
      btn.classList.toggle("active", Number(btn.dataset.gspBoostOpt) === dyn.boostPct);
    });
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

    for (const { choice, originalIndex } of items) {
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
        `  <span class="gsp-thumb-badge">${badge}</span>`,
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
        // Clicking a course selects it and shows its details — Play (or a double click) launches.
        this.selectCourse(originalIndex);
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
