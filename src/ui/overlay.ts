import { chooseAssist } from "./assistPicker";
import { editParty, partyLabel } from "./partySetup";
import {
  BALL_METRICS,
  ballDataSettingsHtml,
  ensureBallDataSettingsCss,
  formatSpeedMph,
  formatSpeedMs,
  getBallDataPrefs,
  onBallDataPrefsChange,
  refreshBallDataSettings,
  wireBallDataSettings,
  type BallMetricId,
} from "./ballDataPrefs";
import { getParty, partyScore, partyShot, partyShotDelivered, resetParty } from "../core/party";
import { playerAssistLevel, setRoundPlayer } from "../modes/fantasy/course/roundSetup";
import type { AssistLevel } from "../modes/fantasy/course/ballDynamics";
import { L, getLocale, onLocaleChange, setLocale, t, type Locale } from "../i18n/index";
import { getPlayerProfile, onPlayerProfileChange, setPlayerProfile, syncProfileDom, type PlayerProfile } from "../core/playerProfile";
import { TrainPanel } from "./trainPanel";
import type { MenuView, PlayableModeId } from "../catalog/types";
import type { ObjectiveStep, ShotStatsView } from "../modes/types";
import type { ShotEvent } from "../core/events";
import { PonyStage, type FeedPony } from "./ponyStage";
import { WorldMenu } from "./worldMenu";

/** Metrics the mini-game dock can show (it has no raw/offline/peak/descent figures). */
const OVERLAY_BALL_METRICS = BALL_METRICS.filter((m) =>
  (["carry", "total", "ballSpeed", "launch", "hla", "backspin", "sidespin", "spinAxis", "clubSpeed", "smash", "path", "face", "faceToPath", "attack", "dynamicLoft"] as BallMetricId[]).includes(m.id),
);

export type OverlayHandlers = {
  onStart: () => void;
  onPony: () => void;
  onTrain: () => void;
  onFullscreen: () => void;
  onRestart: () => void;
  onBack: () => void;
  onWorld: () => void;
  onChoosePony: (id: FeedPony) => void;
  onTreat: (kind: "apple" | "carrot") => void;
  onReady: () => void;
  onTest: (kind: "roll" | "slice-left" | "slice-right" | "drive") => void;
  onSide: (side: "left" | "right" | "straight") => void;
  onPlayAgain: () => void;
  onPointer: (clientX: number, side?: "left" | "right") => void;
  onMenuChoice?: (index: number) => void;
  onLaunchMode?: (modeId: PlayableModeId) => void;
  onMenuHover?: () => void;
};

export type ChoiceView = {
  left: string;
  right: string;
  prompt?: string;
};

export class Overlay {
  private readonly root: HTMLElement;
  private readonly loaderEl: HTMLElement;
  private loaderArtToken = 0;
  private hintEl!: HTMLElement;
  private startEl!: HTMLElement;
  private hudEl!: HTMLElement;
  private choiceEl!: HTMLElement;
  private leftEl!: HTMLElement;
  private rightEl!: HTMLElement;
  private leftLabel!: HTMLElement;
  private rightLabel!: HTMLElement;
  private promptEl!: HTMLElement;
  private resultsText!: HTMLElement;
  private loadEl!: HTMLElement;
  private controlsEl!: HTMLElement;
  private topbarEl!: HTMLElement;
  private gameBackEl!: HTMLElement;
  private statsEl!: HTMLElement;
  readonly train: TrainPanel;
  readonly world: WorldMenu;
  readonly pony: PonyStage;
  private worldActive = false;
  private ponyActive = false;
  private ponyFeed = false;
  private choicesActive = false;
  private leftBadgeEl!: HTMLElement;
  private rightBadgeEl!: HTMLElement;
  private lastStats: ShotStatsView | null = null;
  private statsExpanded = true;
  private gardenStatsExpanded = false;
  private statsSettingsOpen = false;
  private statsOutsideWired = false;
  /** The swing behind the stats on screen: where the club data rows come from, in every game. */
  private lastShot: ShotEvent | null = null;
  /** Counts stats panels shown, so the game can tell whether a mode showed one for a shot. */
  statsShown = 0;

  constructor(root: HTMLElement, handlers: OverlayHandlers) {
    this.root = root;
    const dev = new URLSearchParams(window.location.search).has("dev");
    this.root.dataset.dev = dev ? "1" : "0";
    this.root.innerHTML = `
      <div class="load" data-load>Laddar Swingworld…</div>
      <section class="start" data-start>
        <div class="start-scrim" aria-hidden="true"></div>
        <div class="start-panel">
          <div class="start-eyebrow">
            <span class="start-live-dot" aria-hidden="true"></span>
            <span data-start-eyebrow>GOLF SIMULATOR</span>
          </div>
          <h1 class="start-title" aria-label="Swingworld">
            <span class="start-title-main">SWING</span><span class="start-title-accent">WORLD</span>
          </h1>
          <p class="lead" data-start-lead>Lägg upp bollen och slå.</p>
          <div class="start-cta-row">
            <button class="big start-primary-btn" data-start-btn>
              <span data-start-btn-label>Starta</span>
              <span class="start-cta-arrow" aria-hidden="true">→</span>
            </button>
          </div>
          <div class="menu-row start-dock">
            <button type="button" class="gs-top-btn" data-start-players aria-haspopup="dialog"></button>
            <div class="gs-lang-switch start-lang-switch" data-overlay-lang-switch role="group" aria-label="Language">
              <button class="gs-lang-btn" data-overlay-lang="sv" type="button">SV</button>
              <button class="gs-lang-btn" data-overlay-lang="en" type="button">EN</button>
            </div>
            <button class="start-full-btn" data-full type="button">Helskärm</button>
          </div>
        </div>
      </section>
      <section class="hud hidden" data-hud>
        <div class="topbar" data-topbar>
          <button data-back>Meny</button>
          <button data-restart>Börja om</button>
          <button data-full>Helskärm</button>
          <div class="gs-lang-switch topbar-lang-switch" data-overlay-lang-switch role="group" aria-label="Language">
            <button class="gs-lang-btn" data-overlay-lang="sv" type="button">SV</button>
            <button class="gs-lang-btn" data-overlay-lang="en" type="button">EN</button>
          </div>
        </div>
        <p class="hint hidden" data-hint></p>
        <div class="gf-frame hidden" data-game-frame>
          <div class="gf-card">
            <div class="gf-card-mark" data-gf-mark></div>
            <div class="gf-card-meta"><div class="gf-card-title" data-gf-title></div><div class="gf-card-sub" data-gf-sub></div></div>
          </div>
          <div class="gf-party-tools">
            <button class="gf-count" type="button" data-edit-party aria-haspopup="dialog"></button>
            <button class="gf-expand" type="button" aria-controls="gf-roster" aria-expanded="false"></button>
          </div>
          <div class="gf-players" id="gf-roster" data-gf-players></div>
          <div class="robot-profile" data-profile-switch role="group">
            <span data-robot-seat></span>
            <button data-overlay-profile="kids" type="button">Barn</button>
            <button data-overlay-profile="adult" type="button">Vuxen</button>
          </div>
          <div class="shot-stats hidden" data-shot-stats></div>
        </div>
        <div class="gf-turn" data-gf-turn></div>
        <div class="controls" data-controls>
          <button data-ready>Boll redo (R)</button>
          <button data-left>Vänster (2)</button>
          <button data-right>Höger (3)</button>
          <button data-straight>Rakt (5)</button>
          <button data-roll>Kort rulle (1)</button>
          <span data-controls-space>Mellanslag slår · Skift+klick slår dit du klickar · testläge</span>
        </div>
      </section>
      <section class="choices hidden" data-choices>
        <div class="world-sign left" data-left-card>
          <img class="sign-art" src="/menu/sign-wood.png" alt="" />
          <span class="sign-badge" data-left-badge aria-hidden="true"></span>
          <img class="sign-arrow left" src="/menu/arrow-left.png" alt="" />
          <span class="sign-label" data-left-label></span>
        </div>
        <div class="world-sign right" data-right-card>
          <img class="sign-art" src="/menu/sign-enamel.png" alt="" />
          <span class="sign-badge" data-right-badge aria-hidden="true"></span>
          <img class="sign-arrow right" src="/menu/arrow-right.png" alt="" />
          <span class="sign-label" data-right-label></span>
        </div>
        <p class="choice-prompt world-prompt" data-prompt>Slå åt vänster eller höger</p>
      </section>
        <p class="results-line hidden" data-results-text></p>
        <button class="game-back gs-game-back hidden" data-game-back type="button">
          <span class="gs-btn-icon" aria-hidden="true">←</span>
          <span class="sign-label" data-game-back-label>Meny</span>
        </button>
    `;

    // The loading page for a golf course: over everything (menus included) while the course is built
    // and warmed up, so the course is the next thing seen, complete.
    this.loaderEl = document.createElement("div");
    this.loaderEl.className = "course-loader hidden";
    this.loaderEl.innerHTML = `
      <div class="course-loader-art"><img data-cl-art alt="" decoding="sync" draggable="false" /></div>
      <div class="course-loader-shade"></div>
      <div class="course-loader-card">
        <div class="course-loader-kicker" data-cl-kicker></div>
        <div class="course-loader-title" data-cl-title></div>
        <div class="course-loader-bar"><i data-cl-fill></i></div>
        <div class="course-loader-step" data-cl-step></div>
      </div>`;
    document.body.appendChild(this.loaderEl);

    this.world = new WorldMenu(this.root, {
      onSelectChoice: (index) => handlers.onMenuChoice?.(index),
      onLaunchMode: (modeId) => handlers.onLaunchMode?.(modeId),
      onHover: () => handlers.onMenuHover?.(),
      onBack: handlers.onBack,
      onFullscreen: handlers.onFullscreen,
    });
    this.pony = new PonyStage(this.root);
    this.loadEl = this.q("[data-load]");
    this.startEl = this.q("[data-start]");
    this.hudEl = this.q("[data-hud]");
    this.train = new TrainPanel(this.hudEl);
    this.hintEl = this.q("[data-hint]");
    this.choiceEl = this.q("[data-choices]");
    this.leftEl = this.q("[data-left-card]");
    this.rightEl = this.q("[data-right-card]");
    this.leftLabel = this.q("[data-left-label]");
    this.rightLabel = this.q("[data-right-label]");
    this.leftBadgeEl = this.q("[data-left-badge]");
    this.rightBadgeEl = this.q("[data-right-badge]");
    this.promptEl = this.q("[data-prompt]");
    this.resultsText = this.q("[data-results-text]");
    this.controlsEl = this.q("[data-controls]");
    this.topbarEl = this.q("[data-topbar]");
    this.gameBackEl = this.q("[data-game-back]");
    this.statsEl = this.q("[data-shot-stats]");

    const startPlayers = this.root.querySelector<HTMLButtonElement>("[data-start-players]")!;
    const gamePlayers = this.root.querySelector<HTMLButtonElement>("[data-hud] [data-edit-party]")!;
    gamePlayers.onclick = () => editParty(gamePlayers, () => this.renderParty());
    const expand = this.q(".gf-expand");
    expand.addEventListener("pointerdown", (e) => e.stopPropagation());
    expand.onclick = (e) => {
      e.stopPropagation();
      expand.setAttribute("aria-expanded", String(expand.getAttribute("aria-expanded") !== "true"));
    };
    startPlayers.onclick = () => editParty(startPlayers);
    this.q("[data-start-btn]").addEventListener("click", handlers.onStart);
    this.root.querySelectorAll("[data-full]").forEach((el) => el.addEventListener("click", handlers.onFullscreen));
    this.root.querySelectorAll("[data-back]").forEach((el) => el.addEventListener("click", handlers.onWorld));
    gamePlayers.addEventListener("pointerdown", (event) => event.stopPropagation());
    this.q("[data-gf-players]").addEventListener("click", (e) => {
      const btn = (e.target as HTMLElement | null)?.closest<HTMLElement>("[data-party-assist]");
      if (!btn) return;
      e.stopPropagation();
      const seat = Number(btn.dataset.partyAssist);
      const player = getParty(getLocale() === "sv").players[seat];
      if (!player) return;
      const change = (assist: AssistLevel | null) => {
        setRoundPlayer(seat, { assist });
        this.renderParty();
      };
      chooseAssist(btn, player.name, playerAssistLevel(seat), change, () => change(null));
    });
    // WorldMenu binds its own topbar back button via callbacks
    this.bindBackClick(this.gameBackEl, handlers.onBack);
    this.q("[data-restart]").addEventListener("click", handlers.onRestart);
    this.q("[data-ready]").addEventListener("click", handlers.onReady);
    this.q("[data-roll]").addEventListener("click", () => handlers.onTest("roll"));
    this.q("[data-left]").addEventListener("click", () => handlers.onSide("left"));
    this.q("[data-right]").addEventListener("click", () => handlers.onSide("right"));
    this.q("[data-straight]").addEventListener("click", () => handlers.onSide("straight"));
    this.bindSideClick(this.leftEl, "left", handlers.onPointer);
    this.bindSideClick(this.rightEl, "right", handlers.onPointer);
    // WorldMenu binds its own multi-card clicks via callbacks
    this.bindSideClick(this.pony.root.querySelector("[data-treat-left]"), "left", handlers.onPointer);
    this.bindSideClick(this.pony.root.querySelector("[data-treat-right]"), "right", handlers.onPointer);
    this.bindSideClick(this.pony.root.querySelector("[data-play-left]"), "left", handlers.onPointer);
    this.bindSideClick(this.pony.root.querySelector("[data-play-right]"), "right", handlers.onPointer);
    // Empty-space mouse clicks in menus/choices must NEVER fire a shot or pick a nearest card.
    this.world.root.addEventListener("pointerdown", (event) => event.stopPropagation());
    this.choiceEl.addEventListener("pointerdown", (event) => event.stopPropagation());
    this.topbarEl.addEventListener("pointerdown", (event) => event.stopPropagation());
    this.controlsEl.addEventListener("pointerdown", (event) => event.stopPropagation());

    this.root.querySelectorAll<HTMLButtonElement>("[data-overlay-lang]").forEach((btn) => {
      btn.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        const lang = btn.dataset.overlayLang as Locale | undefined;
        if (lang === "sv" || lang === "en") setLocale(lang);
      });
    });

    this.controlsEl.classList.toggle("hidden", !dev);
    this.topbarEl.classList.toggle("hidden", !dev);
    this.root.querySelectorAll<HTMLButtonElement>("[data-overlay-profile]").forEach((btn) => {
      const handleProfile = (event: Event) => {
        event.preventDefault();
        event.stopPropagation();
        const profile = btn.dataset.overlayProfile as PlayerProfile | undefined;
        if (profile !== "kids" && profile !== "adult") return;
        if (btn.closest(".robot-profile")) {
          setRoundPlayer(getParty().active, { assist: profile === "kids" ? 3 : 1 });
          this.renderParty();
        }
        setPlayerProfile(profile);
      };
      btn.addEventListener("pointerdown", (event) => {
        if (event.button !== 0) return;
        handleProfile(event);
      });
      btn.addEventListener("click", handleProfile);
    });

    this.applyLocale();
    this.applyProfile();
    onLocaleChange(() => this.applyLocale());
    onPlayerProfileChange(() => {
      this.applyProfile();
      this.syncRobotAssist();
      this.statsSettingsOpen = false;
      if (this.lastStats) this.showStats(this.lastStats);
    });
  }

  private applyLocale(): void {
    const loc = getLocale();
    this.q("[data-start-players]").textContent = partyLabel();
    this.renderParty();
    this.q("[data-start-eyebrow]").textContent = t("start.eyebrow");
    this.q("[data-start-lead]").textContent = t("start.lead");
    this.q("[data-start-btn-label]").textContent = t("start.btn");
    this.root.querySelectorAll("[data-full]").forEach((el) => {
      el.textContent = t("common.fullscreen");
    });
    this.root.querySelectorAll("[data-back]").forEach((el) => {
      el.textContent = t("common.menu");
    });
    this.q("[data-restart]").textContent = t("common.restart");
    this.q("[data-ready]").textContent = t("controls.ready");
    this.q("[data-left]").textContent = t("controls.left");
    this.q("[data-right]").textContent = t("controls.right");
    this.q("[data-straight]").textContent = t("controls.straight");
    this.q("[data-roll]").textContent = t("controls.roll");
    this.q("[data-controls-space]").textContent = t("controls.space");
    this.q("[data-game-back-label]").textContent = t("common.menu");
    this.root.querySelectorAll("[data-overlay-lang-switch]").forEach((el) => {
      el.setAttribute("aria-label", t("lang.aria"));
    });
    this.root.querySelectorAll<HTMLButtonElement>("[data-overlay-lang]").forEach((btn) => {
      const active = btn.dataset.overlayLang === loc;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });
    this.applyProfile();
    if (this.lastStats) {
      this.showStats(this.lastStats);
    }
  }

  private applyProfile(): void {
    const profile = getPlayerProfile();
    this.root.querySelectorAll("[data-profile-switch]").forEach((el) => {
      el.setAttribute("aria-label", t("profile.aria"));
      el.setAttribute("data-active-profile", profile);
    });
    this.root.querySelectorAll<HTMLButtonElement>("[data-overlay-profile]").forEach((btn) => {
      const p = btn.dataset.overlayProfile as PlayerProfile | undefined;
      if (p === "kids") btn.textContent = t("profile.kids");
      else if (p === "adult") btn.textContent = t("profile.adult");
      const active = p === profile;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });
  }

  private bindSideClick(
    el: Element | null,
    side: "left" | "right",
    onPointer: OverlayHandlers["onPointer"],
  ): void {
    if (!(el instanceof HTMLElement)) throw new Error(`Saknar klickyta för ${side}`);
    el.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      onPointer(event.clientX, side);
    });
  }

  private bindBackClick(el: Element | null, onBack: () => void): void {
    if (!(el instanceof HTMLElement)) throw new Error("Saknar Tillbaka-skylt");
    el.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      onBack();
    });
  }

  setLoading(show: boolean, text = t("load.default")): void {
    this.loadEl.textContent = text;
    this.loadEl.classList.toggle("hidden", !show);
  }

  showStart(): void {
    this.startEl.classList.remove("hidden");
    this.hudEl.classList.add("hidden");
    this.choiceEl.classList.add("hidden");
    this.resultsText.classList.add("hidden");
    this.worldActive = false;
    this.setGameBack(false);
  }

  showPlay(): void {
    this.startEl.classList.add("hidden");
    this.hudEl.classList.remove("hidden");
  }

  setHint(text: string, step?: ObjectiveStep): void {
    this.hintEl.classList.remove("step-hint");
    if (this.worldActive) {
      this.world.setPrompt(text);
      this.hintEl.textContent = "";
      this.hintEl.classList.add("hidden");
      return;
    }
    if (this.ponyActive) {
      this.pony.setHint(text);
      this.hintEl.textContent = "";
      this.hintEl.classList.add("hidden");
      return;
    }
    if (this.choicesActive) {
      this.promptEl.textContent = text;
      this.hintEl.classList.add("hidden");
      return;
    }
    this.hintEl.textContent = text;
    if (step && text && step.current >= 1 && step.current <= step.total) {
      this.hintEl.classList.add("step-hint");
      const badge = document.createElement("span");
      badge.className = "step-badge";
      badge.textContent = step.label + " " + step.current + "/" + step.total;
      const goal = document.createElement("span");
      goal.textContent = text;
      this.hintEl.replaceChildren(badge, goal);
    }
    this.hintEl.classList.toggle("hidden", !text.trim());
  }

  showWorldMenu(view: MenuView, prompt = t("menu.prompt")): void {
    this.worldActive = true;
    this.showPlay();
    this.choiceEl.classList.add("hidden");
    this.hintEl.classList.add("hidden");
    this.hintEl.textContent = "";
    this.setGameBack(false);
    this.world.show(view, prompt);
  }

  hideWorldMenu(): void {
    this.worldActive = false;
    this.world.hide();
    this.hintEl.classList.toggle("hidden", !(this.hintEl.textContent ?? "").trim());
  }

  showPonyPlay(hint = getLocale() === "en" ? "Hit the ball out!" : "Slå ut bollen!", pony: FeedPony = "sol"): void {
    this.ponyActive = true;
    this.ponyFeed = false;
    this.worldActive = false;
    this.world.hide();
    this.choiceEl.classList.add("hidden");
    this.hintEl.classList.add("hidden");
    this.setGameBack(true);
    this.pony.showPlay(hint, pony);
  }

  showPonyPlayState(state: "idle" | "flight" | "fetch"): void {
    this.pony.setPlayState(state);
  }

  showPonyFeed(pony: FeedPony | null): void {
    if (!pony) {
      this.ponyFeed = false;
      if (this.ponyActive) this.pony.showPlay(getLocale() === "en" ? "Hit the ball out!" : "Slå ut bollen!");
      return;
    }
    this.ponyActive = true;
    this.ponyFeed = true;
    this.choiceEl.classList.add("hidden");
    this.hintEl.classList.add("hidden");
    this.setGameBack(true);
    this.pony.showFeed(pony);
  }

  showPonyEat(kind: "apple" | "carrot"): void {
    this.pony.showEat(kind);
  }

  hidePonyStage(): void {
    this.ponyActive = false;
    this.ponyFeed = false;
    this.pony.hide();
    this.hintEl.classList.toggle("hidden", !(this.hintEl.textContent ?? "").trim());
    this.setGameBack(false);
  }

  showChoices(view: ChoiceView | null): void {
    this.setStraightWarn(false);
    if (!view) {
      this.choicesActive = false;
      this.choiceEl.classList.add("hidden");
      this.leftEl.classList.remove("picked", "pending");
      this.rightEl.classList.remove("picked", "pending");
      if (this.ponyActive) this.pony.hideChoices();
      else if (!this.worldActive) this.hintEl.classList.toggle("hidden", !(this.hintEl.textContent ?? "").trim());
      return;
    }
    if (this.worldActive) return;
    if (this.ponyActive) {
      this.choiceEl.classList.add("hidden");
      if (this.ponyFeed) this.pony.setChoices(view.left, view.right);
      else this.pony.showSelect(view.left, view.right, view.prompt ?? t("choice.prompt"));
      return;
    }
    this.choicesActive = true;
    this.choiceEl.classList.remove("hidden");
    this.hintEl.classList.add("hidden");
    this.leftLabel.textContent = view.left;
    this.rightLabel.textContent = view.right;
    this.applyBadge(this.leftBadgeEl, view.left);
    this.applyBadge(this.rightBadgeEl, view.right);
    this.leftEl.classList.toggle("wide", view.left.length >= 11);
    this.rightEl.classList.toggle("wide", view.right.length >= 11);
    this.promptEl.textContent = view.prompt ?? t("choice.prompt");
    this.leftEl.classList.remove("picked");
    this.rightEl.classList.remove("picked");
  }

  flashChoice(side: "left" | "right" | "pending"): void {
    if (this.worldActive) {
      this.world.flash(side);
      return;
    }
    if (this.ponyActive) {
      this.pony.flash(side);
      return;
    }
    this.leftEl.classList.toggle("picked", side === "left" || side === "pending");
    this.rightEl.classList.toggle("picked", side === "right" || side === "pending");
    this.leftEl.classList.toggle("pending", side === "pending");
    this.rightEl.classList.toggle("pending", side === "pending");
  }

  showPonySelect(show: boolean): void {
    if (!show) {
      this.pony.hideChoices();
      return;
    }
    this.ponyActive = true;
    this.ponyFeed = false;
    this.choiceEl.classList.add("hidden");
    this.hintEl.classList.add("hidden");
    this.setGameBack(true);

  }

  showReward(show: boolean): void {
    void show;
  }

  showResults(show: boolean, text = ""): void {
    this.resultsText.classList.toggle("hidden", !show);
    this.resultsText.textContent = text;
  }

  /** Called by the game for every swing, before the mode gets it. */
  setShotData(shot: ShotEvent | null): void {
    this.lastShot = shot;
  }

  // -------------------------------------------------------------------------
  // The frame every game outside golf shares: what is being played (the same card the golf HUD
  // shows a hole on), whose turn it is, and the players' tally.
  // -------------------------------------------------------------------------
  private frame: { title: string; sub: string; art: string } | null = null;
  private showingShooter = false;
  private turnTimer: number | null = null;

  /** The loading page: shown at once when a course is chosen, with what is being done and how far it has come. */
  showCourseLoading(info: { segments?: number; title: string; art?: string; fallbackArt?: string; kicker: string; step: string; progress: number }): void {
    const q = (sel: string) => this.loaderEl.querySelector<HTMLElement>(sel);
    const art = this.loaderEl.querySelector<HTMLImageElement>("img[data-cl-art]");
    if (art) {
      // The picture fades in once it is decoded, so the page never shows a half-loaded image; if the
      // dedicated loading picture cannot be loaded, the menu preview stands in for it.
      const token = String(++this.loaderArtToken);
      art.dataset.token = token;
      art.classList.remove("ready");
      art.onload = null;
      art.onerror = null;
      const reveal = () => {
        if (art.dataset.token !== token) return;
        const done = () => { if (art.dataset.token === token) art.classList.add("ready"); };
        if (typeof art.decode === "function") art.decode().then(done, done);
        else done();
      };
      art.onload = reveal;
      art.onerror = () => {
        if (art.dataset.token !== token) return;
        const fallback = info.fallbackArt;
        if (fallback && art.getAttribute("src") !== fallback) {
          art.src = fallback;
        } else {
          art.classList.remove("ready");
        }
      };
      if (info.art) {
        if (art.getAttribute("src") === info.art && art.complete && art.naturalWidth > 0) reveal();
        else art.src = info.art;
      } else {
        art.removeAttribute("src");
      }
    }
    const title = q("[data-cl-title]");
    if (title) title.textContent = info.title;
    const kicker = q("[data-cl-kicker]");
    if (kicker) kicker.textContent = info.kicker;
    const bar = q(".course-loader-bar");
    if (bar) {
      bar.querySelectorAll("span").forEach(segment => segment.remove());
      bar.classList.toggle("segmented", !!info.segments);
      for (let i = 0; i < (info.segments ?? 0); i++) bar.appendChild(document.createElement("span"));
    }
    this.loaderEl.classList.remove("hidden", "leaving");
    this.setCourseLoading(info.progress, info.step);
  }

  setCourseLoading(progress: number, step?: string): void {
    const fill = this.loaderEl.querySelector<HTMLElement>("[data-cl-fill]");
    if (fill) fill.style.width = Math.round(Math.max(0, Math.min(1, progress)) * 100) + "%";
    const segments = this.loaderEl.querySelectorAll(".course-loader-bar span");
    const complete = Math.round(progress * segments.length);
    segments.forEach((segment, i) => {
      segment.classList.toggle("done", i < complete);
      segment.classList.toggle("current", i === complete);
    });
    if (step !== undefined) {
      const el = this.loaderEl.querySelector<HTMLElement>("[data-cl-step]");
      if (el) el.textContent = step;
    }
  }

  hideCourseLoading(complete = true): void {
    if (this.loaderEl.classList.contains("hidden")) return;
    if (complete) this.setCourseLoading(1, L("Klart!", "Ready!"));
    this.loaderEl.classList.add("leaving");
    window.setTimeout(() => this.loaderEl.classList.add("hidden"), 280);
  }

  get courseLoadingShown(): boolean {
    return !this.loaderEl.classList.contains("hidden");
  }

  private usesPartyButton(): boolean {
    const mode = this.root.dataset.mode;
    return mode === "dart" || mode === "crystal-front" || mode === "driving-range";
  }

  /** Show the shared frame for a game (null: the game has its own, as golf does). */
  setGameFrame(frame: { title: string; sub: string; art: string } | null): void {
    this.clearTurn();
    this.frame = frame;
    const el = this.q("[data-game-frame]");
    el.classList.toggle("hidden", !frame);
    // Keep the full roster editor available without the developer toolbar.
    const players = this.q("[data-hud] [data-edit-party]");
    // These games have their own scoreboard but share party turn order.
    if (!frame && this.usesPartyButton()) {
      this.hudEl.append(players);
      resetParty();
      this.renderParty();
      return;
    }
    if (!frame) {
      this.topbarEl.prepend(players);
      return;
    }
    this.q(".gf-party-tools").prepend(players);
    this.q(".gf-expand").setAttribute("aria-expanded", "false");
    resetParty();
    this.q("[data-gf-title]").textContent = frame.title;
    this.q("[data-gf-sub]").textContent = frame.sub;
    this.q("[data-gf-mark]").style.background = `#16222e url("${frame.art}") center / cover no-repeat`;
    this.renderParty();
  }

  /** The game starts over: so does the players' tally, with the first player up. */
  restartParty(): void {
    this.clearTurn();
    if (!this.frame && !this.usesPartyButton()) return;
    resetParty();
    this.renderParty();
  }

  private clearTurn(): void {
    this.showingShooter = false;
    if (this.turnTimer == null) return;
    window.clearTimeout(this.turnTimer);
    this.turnTimer = null;
    this.q("[data-gf-turn]").classList.remove("show");
  }

  /** The next swing already belongs to the next seat. Keep the visual
   * credit with the shooter until the game accepts that swing. */
  partyTeeReady(): void {
    if (!this.showingShooter) return;
    this.clearTurn();
    this.renderParty();
    const party = getParty(getLocale() === "sv");
    if (this.frame && party.count > 1) this.announceTurn(L("På tur: ", "Up now: "), party.players[party.active]);
  }

  private announceTurn(label: string, player: { name: string; color: string }): void {
    const banner = this.q("[data-gf-turn]");
    banner.textContent = label + player.name;
    banner.style.borderColor = player.color;
    banner.classList.add("show");
    this.turnTimer = window.setTimeout(() => banner.classList.remove("show"), 2600);
  }

  /** A swing has gone to the game: it is counted for the player whose turn it was, and the turn passes on. */
  notePartyShot(): void {
    if (!this.frame && !this.usesPartyButton()) return;
    const before = getParty(getLocale() === "sv");
    this.clearTurn();
    const next = partyShot();
    this.showingShooter = before.count > 1 && (this.root.dataset.mode === "garden-3d" || this.root.dataset.mode === "crystal-front" || this.root.dataset.mode === "driving-range");
    this.renderParty();
    if (!this.frame || before.count < 2 || this.showingShooter) return;
    this.turnTimer = window.setTimeout(() => {
      const party = getParty(getLocale() === "sv");
      if (party.count > 1 && party.active === next)
        this.announceTurn(L("Nästa spelare: ", "Next player: "), party.players[next]);
    }, 2400);
  }

  /** The game has taken the swing (see partyScore: what it shows next is this shot's result). */
  partyShotDelivered(): void {
    partyShotDelivered();
  }

  private syncRobotAssist(): void {
    const party = getParty();
    const assist = party.players[party.active].assist;
    const profile = assist === null ? getPlayerProfile() : assist >= 3 ? "kids" : "adult";
    this.root.querySelectorAll<HTMLButtonElement>(".robot-profile button").forEach(btn =>
      btn.setAttribute("aria-pressed", String(btn.dataset.overlayProfile === profile)));
  }

  private renderParty(): void {
    const party = getParty(getLocale() === "sv");
    const dart = this.root.dataset.mode === "dart";
    const edit = this.q("[data-hud] [data-edit-party]");
    edit.title = dart ? L("Ändra spelare · Gemensam poäng", "Edit players · Shared score") : "";
    edit.textContent = partyLabel() + L(" · Ändra", " · Edit");
    const host = this.q("[data-gf-players]");
    const sv = getLocale() === "sv";
    const assistShort = (lvl: AssistLevel): string =>
      lvl === 1 ? "Pro" : lvl === 2 ? (sv ? "Klubb" : "Club") : lvl === 3 ? (sv ? "Barn" : "Family") : lvl === 4 ? "Super" : "Magnet";
    if (this.usesPartyButton()) {
      const line = (tag: "strong" | "span" | "b", text: string) => {
        const row = document.createElement(tag);
        row.textContent = text;
        return row;
      };
      const seat = this.showingShooter ? party.shooter : party.active;
      if (!dart) edit.style.setProperty("--range-seat", party.players[seat].color);
      const next = (seat + 1) % party.count;
      const describe = (seat: number) => party.players[seat].name + " · " + assistShort(playerAssistLevel(seat));
      edit.replaceChildren(line("strong", (this.showingShooter ? L("Slag · ", "Shot · ") : L("På tur · ", "Up now · ")) + describe(seat)));
      if (party.count > 1) {
        edit.append(line("span", L("Nästa · ", "Next · ") + describe(next)));
        edit.append(line("span", dart ? L("Gemensam poäng", "Shared score") : L("Gemensam statistik", "Shared stats")));
      }
      edit.append(line("b", L("Ändra spelare", "Edit players")));
    }
    host.innerHTML = party.players
      .map((p, i) => {
        const on = i === (this.showingShooter ? party.shooter : party.active);
        const eff = p.assist ?? playerAssistLevel(i);
        const bowling = this.root.dataset.mode === "bowling";
        const unit = bowling ? (sv ? " klot" : p.shots === 1 ? " ball" : " balls")
          : (sv ? " slag" : p.shots === 1 ? " shot" : " shots");
        const shots = p.shots + unit;
        const points = Math.round(p.points * 10) / 10 + " p";
        const tally = party.scored ? shots + " · " + points : shots;
        const badge = `<button class="gf-assist-pill${p.assist !== null ? " custom" : ""}" data-party-assist="${i}" type="button" title="${sv ? "Byt svårighetsnivå för spelaren" : "Choose player assistance"}">${on ? L("Hjälp · ", "Assist · ") : ""}${assistShort(eff)}</button>`;
        return `<div class="gf-player${on ? " on" : ""}"><b style="border-color:${p.color}">${escapeHtml(p.name)}</b>${on ? '<strong>' + (this.showingShooter ? L("Slog nyss", "Just hit") : L("Spelar nu", "Playing")) + '</strong>' : ''}<span title="${tally}">${!on && party.scored ? points : tally}</span>${badge}</div>`;
      })
      .join("");
    host.classList.toggle("single", party.count < 2);
    const expand = this.q(".gf-expand");
    expand.setAttribute("aria-label", L("Alla spelares resultat", "All player scores"));
    if (party.count < 2) expand.setAttribute("aria-expanded", "false");
    this.q("[data-robot-seat]").textContent = party.count > 1 ? party.players[party.active].name : "";
    this.syncRobotAssist();
  }

  /**
   * Club and spin data for the last swing, the same rows in every game. Rows the launch monitor did
   * not measure are left out rather than shown as zero.
   */
  private clubDataRows(): string {
    const shot = this.lastShot;
    if (!shot) return "";
    const sv = getLocale() === "sv";
    const prefs = getBallDataPrefs();
    const on = prefs.enabled;
    const row = (id: BallMetricId, label: string, value: string) =>
      on[id] ? "<div><span>" + label + "</span><strong>" + value + "</strong></div>" : "";
    const sided = (deg: number, pos: string, neg: string) =>
      Math.abs(deg) < 0.05 ? "0.0°" : Math.abs(deg).toFixed(1) + "° " + (deg > 0 ? pos : neg);
    const rows: string[] = [];
    const dirDeg = (shot.direction * 180) / Math.PI;
    rows.push(row("hla", sv ? "Riktning" : "Direction", sided(dirDeg, sv ? "höger" : "right", sv ? "vänster" : "left")));
    if (shot.backspinRpm !== undefined) rows.push(row("backspin", "Backspin", Math.round(shot.backspinRpm) + " rpm"));
    if (shot.sidespinRpm !== undefined) {
      const side = shot.sidespinRpm;
      rows.push(
        row(
          "sidespin",
          sv ? "Sidspinn" : "Sidespin",
          Math.round(Math.abs(side)) + " rpm" + (Math.abs(side) < 1 ? "" : " " + (side > 0 ? (sv ? "höger" : "right") : sv ? "vänster" : "left")),
        ),
      );
    }
    if (shot.spinAxisDeg !== undefined) {
      rows.push(row("spinAxis", sv ? "Spinnaxel" : "Spin axis", sided(shot.spinAxisDeg, sv ? "höger" : "right", sv ? "vänster" : "left")));
    }
    if (shot.clubSpeedMph !== undefined && shot.clubSpeedMph > 0) {
      const clubMs = shot.clubSpeedMph * 0.44704;
      rows.push(row("clubSpeed", sv ? "Klubbfart" : "Club speed", formatSpeedMph(shot.clubSpeedMph, prefs.speedUnit)));
      const ballMs = shot.rawBallSpeedMs ?? shot.ballSpeedMs;
      if (ballMs !== undefined && ballMs > 0) rows.push(row("smash", "Smash", (ballMs / clubMs).toFixed(2)));
    }
    if (shot.clubPathDeg !== undefined) {
      rows.push(row("path", sv ? "Klubbana" : "Club path", sided(shot.clubPathDeg, sv ? "inifrån" : "in-to-out", sv ? "utifrån" : "out-to-in")));
    }
    if (shot.faceAngleDeg !== undefined) {
      rows.push(row("face", sv ? "Klubblad" : "Face", sided(shot.faceAngleDeg, sv ? "öppet" : "open", sv ? "stängt" : "closed")));
    }
    if (shot.faceAngleDeg !== undefined && shot.clubPathDeg !== undefined) {
      rows.push(row("faceToPath", "Face to path", sided(shot.faceAngleDeg - shot.clubPathDeg, sv ? "öppet" : "open", sv ? "stängt" : "closed")));
    }
    if (shot.attackAngleDeg !== undefined) {
      rows.push(row("attack", sv ? "Attackvinkel" : "Attack angle", sided(shot.attackAngleDeg, sv ? "upp" : "up", sv ? "ner" : "down")));
    }
    if (shot.dynamicLoftDeg !== undefined) {
      rows.push(row("dynamicLoft", sv ? "Dynamisk loft" : "Dynamic loft", shot.dynamicLoftDeg.toFixed(1) + "°"));
    }
    const body = rows.filter(Boolean).join("");
    if (!body) return "";
    return '<div class="stat-club-head">' + (sv ? "Klubbdata" : "Club data") + '</div><div class="stat-grid stat-club">' + body + "</div>";
  }

  showStats(stats: ShotStatsView | null): void {
    this.lastStats = stats;
    if (stats) this.statsShown += 1;
    if (stats && this.frame) {
      partyScore(stats.scoreValue);
      this.renderParty();
    }
    if (!stats) {
      this.statsEl.classList.add("hidden");
      this.statsEl.innerHTML = "";
      return;
    }
    this.statsEl.classList.remove("hidden");
    const src = stats.measured ? t("stats.measured") : t("stats.calculated");
    const gameRow = stats.gameDistanceM !== undefined
      ? "<div><span>" + t("stats.gameDistance") + " " + (stats.multiplierLabel ?? "") + "</span><strong>" + stats.gameDistanceM + " m</strong></div>"
      : "";
    const totalRow = stats.totalM !== undefined
      ? "<div><span>" + t("stats.total") + "</span><strong>" + stats.totalM + " m</strong></div>"
      : "";
    const scoreRow = stats.scoreLabel
      ? "<div class=\"stat-score\"><span>" + stats.scoreLabel + "</span><strong>" + (stats.scoreValue ?? "") + "</strong></div>"
      : "";
    const peak = Math.max(4, Math.min(30, stats.launchAngleDeg * 1.15));
    const endX = Math.max(45, Math.min(170, 35 + stats.distanceM * 0.95));
    const ctrlX = endX * 0.52;
    const ctrlY = 36 - peak;
    const arcSvg =
      "<svg class=\"stat-arc\" viewBox=\"0 0 180 42\" aria-hidden=\"true\">" +
      "<line x1=\"6\" y1=\"36\" x2=\"174\" y2=\"36\" stroke=\"rgba(190,225,255,0.22)\" stroke-dasharray=\"3 4\"/>" +
      "<path d=\"M 8 36 Q " + ctrlX.toFixed(1) + " " + ctrlY.toFixed(1) + " " + endX.toFixed(1) + " 36\" fill=\"none\" stroke=\"#62e8ff\" stroke-width=\"3\" stroke-linecap=\"round\"/>" +
      "<circle cx=\"" + endX.toFixed(1) + "\" cy=\"36\" r=\"4.2\" fill=\"#fff7d6\" stroke=\"#62e8ff\" stroke-width=\"1.6\"/>" +
      "</svg>";
    const sv = getLocale() === "sv";
    const dockTitle = sv ? "BOLLDATA" : "BALL DATA";
    // A tall dock hides airborne zombies. Remember the player's choice
    // separately so opening the garden never changes the other games.
    const garden = this.root.dataset.mode === "garden-3d";
    const expanded = garden ? this.gardenStatsExpanded : this.statsExpanded;
    this.statsEl.classList.toggle("collapsed", !expanded);
    ensureBallDataSettingsCss();
    if (!this.statsOutsideWired) {
      this.statsOutsideWired = true;
      onBallDataPrefsChange(() => {
        const pop = this.statsEl.querySelector<HTMLElement>("[data-stats-settings-pop]");
        if (pop && this.statsSettingsOpen) refreshBallDataSettings(pop);
        if (this.lastStats) this.showStats(this.lastStats);
      });
      document.addEventListener("pointerdown", (e) => {
        if (!this.statsSettingsOpen) return;
        const t = e.target as Node | null;
        if (t && this.statsEl.contains(t)) return;
        this.statsSettingsOpen = false;
        if (this.lastStats) this.showStats(this.lastStats);
      });
    }
    const prefs = getBallDataPrefs();
    const on = prefs.enabled;
    const speedText = formatSpeedMs(this.lastShot?.rawBallSpeedMs ?? stats.ballSpeedMs, prefs.speedUnit);
    const cell = (id: BallMetricId, label: string, value: string) =>
      on[id] ? "<div><span>" + label + "</span><strong>" + value + "</strong></div>" : "";
    const headerHtml =
      '<div class="sw-dock-bar">' +
      '<button type="button" class="sw-dock-head" data-stats-toggle aria-expanded="' + String(expanded) + '">' +
      '<span class="sw-dock-head-lbl">📊 ' + dockTitle + '</span>' +
      '<span class="sw-dock-head-sum">' + (expanded ? "" : stats.distanceM + " m") + '</span>' +
      '<span class="sw-dock-head-chev">' + (expanded ? "▴" : "▾") + '</span>' +
      '</button>' +
      '<button type="button" class="bd-gear' + (this.statsSettingsOpen ? " open" : "") + '" data-stats-settings aria-haspopup="true" aria-expanded="' + String(this.statsSettingsOpen) + '" title="' +
      (sv ? "Inställningar för bolldata" : "Ball data settings") + '">⚙</button>' +
      '</div>' +
      '<div class="bd-settings" data-stats-settings-pop' + (this.statsSettingsOpen ? "" : " hidden") + '>' +
      (this.statsSettingsOpen ? ballDataSettingsHtml(sv, OVERLAY_BALL_METRICS) : "") +
      "</div>";
    if (!expanded) {
      this.statsEl.innerHTML = headerHtml;
    } else {
      this.statsEl.innerHTML =
        headerHtml +
        '<div class="sw-dock-body">' +
        '<div class="stat-head">' + stats.shotLabel + ' · ' + src + '</div>' +
        arcSvg +
        '<div class="stat-grid">' +
        cell("carry", t('stats.distance'), stats.distanceM + ' m') +
        (on.total ? gameRow : "") +
        (on.total ? totalRow : "") +
        cell("ballSpeed", t('stats.ballSpeed'), speedText) +
        cell("launch", t('stats.angle'), stats.launchAngleDeg.toFixed(1) + '°') +
        scoreRow +
        '</div>' +
        this.clubDataRows() +
        '</div>';
    }
    const toggleBtn = this.statsEl.querySelector<HTMLButtonElement>('[data-stats-toggle]');
    if (toggleBtn) {
      toggleBtn.onclick = (e) => {
        e.stopPropagation();
        if (garden) this.gardenStatsExpanded = !expanded;
        else this.statsExpanded = !expanded;
        if (expanded) this.statsSettingsOpen = false;
        this.showStats(this.lastStats);
      };
    }
    const gear = this.statsEl.querySelector<HTMLButtonElement>("[data-stats-settings]");
    if (gear) {
      for (const ev of ["pointerdown", "mousedown", "touchstart"]) gear.addEventListener(ev, (e) => e.stopPropagation());
      gear.onclick = (e) => {
        e.stopPropagation();
        e.preventDefault();
        this.statsSettingsOpen = !this.statsSettingsOpen;
        if (this.statsSettingsOpen) this.statsExpanded = true;
        this.showStats(this.lastStats);
      };
    }
    const pop = this.statsEl.querySelector<HTMLElement>("[data-stats-settings-pop]");
    if (pop && this.statsSettingsOpen) wireBallDataSettings(pop);
  }

  setTheme(mode: "menu" | "pony" | "train" | "arena", modeId?: string): void {
    if (typeof document !== "undefined" && document.body) {
      const mId = modeId ?? mode;
      document.body.dataset.mode = mId;
      document.body.dataset.modeKind =
        mId === "menu" ? "menu"
        : new Set(["autumn-ridge","cliff-coast","old-heath","block-kingdom","magic-golf","robot-golf","block-valley","zombie-garden","giant-garden","horse-golf","dino-safari","pirate-island","space-hop","candy-land"]).has(mId) ? "golf"
        : new Set(["blockkaos-story","blockkaos-bomb","blockkaos-range"]).has(mId) ? "blockkaos"
        : "minigame";
      syncProfileDom();
    }
    this.root.dataset.theme = mode;
    this.root.dataset.mode = modeId ?? mode;
    this.setGameBack(mode !== "menu");
    this.setStraightWarn(false);
  }

  setStraightWarn(active: boolean): void {
    this.gameBackEl.classList.toggle("straight-warn", active);
    const worldBack = this.world.root.querySelector(".world-back");
    worldBack?.classList.toggle("straight-warn", active);
  }

  private applyBadge(el: HTMLElement, label: string): void {
    const icon = choiceIconFor(label);
    el.textContent = icon;
    el.classList.toggle("hidden", !icon);
  }

  setGameBack(show: boolean): void {
    this.gameBackEl.classList.toggle("hidden", !show);
  }

  private q(selector: string): HTMLElement {
    const el = this.root.querySelector(selector);
    if (!(el instanceof HTMLElement)) throw new Error(`Saknar ${selector}`);
    return el;
  }
}

function choiceIconFor(label: string): string {
  const l = label.toLowerCase();
  if (l.includes("spela igen") || l.includes("play again")) return "🔁";
  if (l.includes("meny") || l.includes("menu")) return "🗺️";
  if (l.includes("hopprunda") || l.includes("jump round")) return "🏆";
  if (l.includes("fri hoppning") || l.includes("free jump")) return "🐴";
  if (l.includes("knattecupen") || l.includes("junior cup")) return "🏆";
  if (l.includes("runt hagen") || l.includes("around the farm")) return "🌉";
  if (l.includes("ponnylekar") || l.includes("ponny") || l.includes("pony")) return "🐴";
  if (l.includes("robotfältet") || l.includes("robot field")) return "⚡";
  if (l.includes("zombiefältet") || l.includes("zombie field") || l.includes("zombietåget") || l.includes("zombie train")) return "🧟";
  if (l.includes("robot")) return "🤖";
  if (l.includes("bygg om") || l.includes("rebuild")) return "🧱";
  if (l.includes("nästa") || l.includes("fortsätt") || l.includes("next") || l.includes("continue") || l.includes("keep ")) return "▶️";
  return "";
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);
}
