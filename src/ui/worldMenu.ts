import type { MenuChoice, MenuView, PlayableModeId } from "../catalog/types";
import { getLocale, onLocaleChange, setLocale, t, type Locale } from "../i18n/index";
import { getPlayerProfile, onPlayerProfileChange, setPlayerProfile, type PlayerProfile } from "../core/playerProfile";
import { getBackdropUrl, getCardArtUrl, getFallbackArtUrl, getThemeMeta } from "./menuArtwork";
import { MenuBallFlight, type MenuFlightSide, type MenuShotInput } from "./menuBallFlight";
import { GolfCourseSelector } from "./golfCourseSelector";

const KIDS_CARD_ICONS: Record<string, string> = {
  "fantasy-golf": "⛳", "pony-world": "🐴", "sports": "⚽", "blocks": "🧱", "robot-zombie": "🤖",
  "horse-walk": "🌲", "pony": "🐴", "runt-hagen": "🚧", "knattecupen": "🏆", "hopptavling": "🏇",
  "galopplopp": "⚡", "guldapplejakt": "🍎", "ponnyspa": "💖",
  "goal-shots": "⚽", "bowling": "🎳", "dart": "🎯", "bullseye": "⭕", "duck-pond": "🦆", "bubble-shooter": "🫧", "mini-golf": "⛳",
  "blockkaos-story": "🏰", "blockkaos-bomb": "💣", "blockkaos-range": "🎯",
  "boss-battle": "👾", "train": "🚂", "robotfaltet": "🤖", "zombietaget": "🧟", "tradgardskriget": "🌻",
  "garden-3d": "🛡️", "garden-adventure": "🏡", "crystal-front": "💎", "desert-marksman": "🦊",
};
const KIDS_SHORT_LABELS_SV: Record<string, string> = {
  "fantasy-golf": "Golf", "pony-world": "Häst", "sports": "Sport", "blocks": "Blockkaos", "robot-zombie": "Robotar",
  "horse-walk": "Skogsritt", "bullseye": "Pricka mitten", "bubble-shooter": "Bubblor",
  "blockkaos-story": "Äventyr", "blockkaos-bomb": "Bomba", "blockkaos-range": "Träna",
  "boss-battle": "Bossen", "train": "Robottåget", "robotfaltet": "Robotar", "zombietaget": "Zombier",
  "tradgardskriget": "Trädgården", "garden-3d": "Försvara", "garden-adventure": "Äventyret",
  "crystal-front": "Kristaller", "desert-marksman": "Rävarna",
};
const KIDS_VIEW_TITLES_SV: Record<string, string> = {
  "root": "VÄLJ VÄRLD!", "pony-world": "VÄLJ HÄSTLEK!", "sports": "VÄLJ SPORTLEK!",
  "blocks": "BLOCKKAOS!", "robot-zombie": "ROBOTAR & ZOMBIES!",
};

export type WorldMenuCallbacks = {
  onSelectChoice?: (index: number) => void;
  onLaunchMode?: (modeId: PlayableModeId) => void;
  onBack?: () => void;
  onFullscreen?: () => void;
  onHover?: () => void;
};

export class WorldMenu {
  readonly root: HTMLElement;
  private readonly scene: HTMLElement;
  private readonly bgA: HTMLImageElement;
  private readonly bgB: HTMLImageElement;
  private readonly heroKicker: HTMLElement;
  private readonly heroTitle: HTMLElement;
  private readonly heroSub: HTMLElement;
  private readonly cardsEl: HTMLElement;
  private readonly promptEl: HTMLElement;
  private readonly previewEl: HTMLElement;
  private readonly previewTitle: HTMLElement;
  private readonly backBtn: HTMLElement;
  private readonly backLabel: HTMLElement;
  private readonly fullBtn: HTMLElement;
  private readonly langBtns: HTMLButtonElement[];
  private readonly profileBtns: HTMLButtonElement[];
  private readonly unsubLocale: () => void;
  private readonly unsubProfile: () => void;
  private readonly flight: MenuBallFlight;
  private readonly golfSelector: GolfCourseSelector;

  private callbacks: WorldMenuCallbacks;
  private currentView: MenuView | null = null;
  private cardEls: HTMLButtonElement[] = [];
  private focusedIndex = -1;
  private activeBgLayer: "a" | "b" = "a";
  private lastBgId = "";
  private lastBgUrl = "";
  private visible = false;
  private leaveTimer = 0;
  private hitTimer = 0;

  constructor(parent: HTMLElement, callbacks: WorldMenuCallbacks = {}) {
    this.callbacks = callbacks;
    this.root = document.createElement("section");
    this.root.className = "world-menu hidden";
    this.root.innerHTML = [
      '<div class="world-scene gs-scene" data-scene>',
      '  <div class="gs-backdrop">',
      '    <img class="gs-bg-layer active" data-bg-a alt="" draggable="false" />',
      '    <img class="gs-bg-layer" data-bg-b alt="" draggable="false" hidden />',
      '    <div class="gs-scrim"></div>',
      '  </div>',
      '  <header class="gs-topbar">',
      '    <div class="gs-top-left">',
      '      <button class="gs-top-btn hidden" data-back-sign type="button">',
      '        <span class="gs-btn-icon" aria-hidden="true">←</span>',
      '        <span data-back-label>TILLBAKA</span>',
      '      </button>',
      '      <span class="gs-top-tag" data-root-tag>GOLF SIMULATOR</span>',
      '    </div>',
      '    <div class="gs-brand" aria-label="Swingworld">',
      '      <span class="gs-brand-main">SWING</span>',
      '      <span class="gs-brand-pill">WORLD</span>',
      '    </div>',
      '    <div class="gs-top-right">',
      '      <div class="gs-lang-switch gs-profile-switch" data-profile-switch role="group" aria-label="Player profile">',
      '        <button class="gs-lang-btn gs-profile-btn" data-profile="kids" type="button">BARN</button>',
      '        <button class="gs-lang-btn gs-profile-btn" data-profile="adult" type="button">VUXEN</button>',
      '      </div>',
      '      <div class="gs-lang-switch" data-lang-switch role="group" aria-label="Language">',
      '        <button class="gs-lang-btn" data-lang="sv" type="button">SV</button>',
      '        <button class="gs-lang-btn" data-lang="en" type="button">EN</button>',
      '      </div>',
      '      <button class="gs-top-btn" data-menu-full type="button">HELSKÄRM</button>',
      '    </div>',
      '  </header>',
      '  <div class="gs-hero" data-hero>',
      '    <p class="gs-hero-kicker hidden" data-hero-kicker></p>',
      '    <h1 class="gs-hero-title" data-hero-title>SWINGWORLD</h1>',
      '    <p class="gs-hero-sub" data-hero-sub></p>',
      '  </div>',
      '  <div class="gs-cards-wrap" data-cards-wrap>',
      '    <div class="gs-cards" data-cards></div>',
      '  </div>',
      '  <p class="gs-footer-hint" data-prompt>Klicka på ett kort eller slå golfbollen mot det</p>',
      '  <canvas class="world-flight" data-flight></canvas>',
      '  <div class="world-preview hidden" data-preview>',
      '    <p data-preview-title></p>',
      '  </div>',
      '</div>',
    ].join("\n");
    parent.append(this.root);

    this.scene = this.q("[data-scene]");
    this.bgA = this.q("[data-bg-a]") as HTMLImageElement;
    this.bgB = this.q("[data-bg-b]") as HTMLImageElement;
    this.heroKicker = this.q("[data-hero-kicker]");
    this.heroTitle = this.q("[data-hero-title]");
    this.heroSub = this.q("[data-hero-sub]");
    this.cardsEl = this.q("[data-cards]");
    this.promptEl = this.q("[data-prompt]");
    this.previewEl = this.q("[data-preview]");
    this.previewTitle = this.q("[data-preview-title]");
    this.backBtn = this.q("[data-back-sign]");
    this.backLabel = this.q("[data-back-label]");
    this.fullBtn = this.q("[data-menu-full]");
    this.langBtns = Array.from(this.root.querySelectorAll<HTMLButtonElement>("[data-lang]"));
    for (const btn of this.langBtns) {
      btn.addEventListener("pointerdown", (event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.stopPropagation();
        const lang = btn.dataset.lang as Locale | undefined;
        if (lang === "sv" || lang === "en") setLocale(lang);
      });
      btn.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        const lang = btn.dataset.lang as Locale | undefined;
        if (lang === "sv" || lang === "en") setLocale(lang);
      });
    }
    this.profileBtns = Array.from(this.root.querySelectorAll<HTMLButtonElement>("[data-profile]"));
    for (const btn of this.profileBtns) {
      const handleProfile = (event: Event) => {
        event.preventDefault();
        event.stopPropagation();
        const profile = btn.dataset.profile as PlayerProfile | undefined;
        if (profile === "kids" || profile === "adult") setPlayerProfile(profile);
      };
      btn.addEventListener("pointerdown", (event) => {
        if (event.button !== 0) return;
        handleProfile(event);
      });
      btn.addEventListener("click", handleProfile);
    }
    this.applyLocale();
    this.applyProfile();
    this.unsubLocale = onLocaleChange(() => this.applyLocale());
    this.unsubProfile = onPlayerProfileChange(() => this.applyProfile());

    const flightCanvas = this.q("[data-flight]") as HTMLCanvasElement;
    this.flight = new MenuBallFlight(
      flightCanvas,
      this.scene,
      (side) => this.nudgeCard(side === "left" ? 0 : Math.max(0, this.cardEls.length - 1)),
      (index) => this.nudgeCard(index),
    );

    this.backBtn.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      this.callbacks.onBack?.();
    });
    this.fullBtn.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      this.callbacks.onFullscreen?.();
    });

    this.golfSelector = new GolfCourseSelector(this.root, {
      onSelectChoice: (index) => this.callbacks.onSelectChoice?.(index),
      onLaunchMode: (modeId) => this.callbacks.onLaunchMode?.(modeId),
      onBack: () => this.callbacks.onBack?.(),
      onFullscreen: () => this.callbacks.onFullscreen?.(),
    });

    window.addEventListener("keydown", this.onKeyDown);
  }

  /**
   * A swing while the golf course list is up: the list is played with a cursor (see swingFocus.ts)
   * instead of by hitting at one of its many rows. Returns false when the list is not showing.
   */
  swingGolfSelector(side: "left" | "right" | "straight"): boolean {
    if (!this.visible || !this.golfSelector.isVisible()) return false;
    if (side !== "straight") this.golfSelector.swing(side);
    return true;
  }

  setCallbacks(callbacks: WorldMenuCallbacks): void {
    this.callbacks = { ...this.callbacks, ...callbacks };
  }

  show(view: MenuView, prompt = t("menu.prompt")): void {
    this.visible = true;
    this.currentView = view;
    this.focusedIndex = -1;
    this.clearTransitionTimers();
    this.flight.stop();
    this.root.classList.remove("hidden", "leaving", "to-left", "to-right");
    this.scene.style.transform = "";
    this.scene.dataset.count = String(view.choices.length);

    const rootTag = this.root.querySelector("[data-root-tag]");
    this.backBtn.classList.toggle("hidden", view.isRoot);
    if (rootTag instanceof HTMLElement) {
      rootTag.classList.toggle("hidden", !view.isRoot);
    }

    this.promptEl.textContent = prompt;
    this.previewEl.classList.add("hidden");
    this.renderCards(view);
    this.applyViewHero(view);
    this.crossfadeBackdrop(view.groupId, true);
    this.scene.style.setProperty("--gs-accent", getThemeMeta(view.groupId).accent);
    if (view.groupId === "fantasy-golf") {
      this.scene.classList.add("sw-golf-active");
      this.golfSelector.show(view);
    } else {
      this.scene.classList.remove("sw-golf-active");
      this.golfSelector.hide();
    }
  }

  updateView(view: MenuView, prompt = t("menu.prompt")): void {
    if (!this.visible) {
      this.currentView = view;
      return;
    }
    const prevFocus = this.focusedIndex;
    this.currentView = view;
    this.promptEl.textContent = prompt;
    this.renderCards(view);
    if (prevFocus >= 0 && prevFocus < view.choices.length) {
      this.focusIndex(prevFocus, true);
    } else {
      this.applyViewHero(view);
    }
    if (view.groupId === "fantasy-golf") {
      this.scene.classList.add("sw-golf-active");
      this.golfSelector.show(view);
    } else {
      this.scene.classList.remove("sw-golf-active");
      this.golfSelector.hide();
    }
  }

  private applyLocale(): void {
    const loc = getLocale();
    this.backLabel.textContent = t("menu.backUpper");
    this.fullBtn.textContent = t("menu.fullscreenUpper");
    const langGroup = this.root.querySelector("[data-lang-switch]");
    if (langGroup) langGroup.setAttribute("aria-label", t("lang.aria"));
    for (const btn of this.langBtns) {
      const active = btn.dataset.lang === loc;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    }
    this.applyProfile();
  }

  private applyProfile(): void {
    const profile = getPlayerProfile();
    this.root.dataset.profile = profile;
    document.body.dataset.profile = profile;
    this.root.dataset.profile = profile;
    const profileGroup = this.root.querySelector("[data-profile-switch]");
    if (profileGroup) {
      profileGroup.setAttribute("aria-label", t("profile.aria"));
      profileGroup.setAttribute("data-active-profile", profile);
    }
    for (const btn of this.profileBtns) {
      const p = btn.dataset.profile as PlayerProfile | undefined;
      if (p === "kids") btn.textContent = t("profile.kids");
      else if (p === "adult") btn.textContent = t("profile.adult");
      const active = p === profile;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    }
    for (const card of this.cardEls) {
      const id = card.dataset.choiceId;
      if (!id) continue;
      const img = card.querySelector<HTMLImageElement>(".gs-card-art");
      if (img) {
        const nextUrl = getCardArtUrl(id, profile);
        if (img.getAttribute("src") !== nextUrl) {
          img.onerror = () => {
            img.onerror = null;
            img.src = getFallbackArtUrl(id);
          };
          img.src = nextUrl;
        }
      }
    }
    if (this.currentView && this.visible) {
      this.renderCards(this.currentView);
      this.applyViewHero(this.currentView);
    }
    if (this.lastBgId) {
      this.crossfadeBackdrop(this.lastBgId, false);
    }
  }

  hide(): void {
    this.visible = false;
    this.clearTransitionTimers();
    this.flight.stop();
    this.scene.classList.remove("sw-golf-active");
    this.golfSelector.hide();
    this.root.classList.add("hidden");
  }

  setPrompt(text: string): void {
    this.promptEl.textContent = text;
  }

  focusIndex(index: number, instant = false): void {
    if (!this.currentView || this.cardEls.length === 0) return;
    const clamped = Math.max(0, Math.min(this.cardEls.length - 1, index));
    this.focusedIndex = clamped;
    this.cardEls.forEach((el, i) => {
      el.classList.toggle("focused", i === clamped);
      el.setAttribute("aria-selected", i === clamped ? "true" : "false");
    });

    const choice = this.currentView.choices[clamped];
    if (!choice) return;
    this.applyChoiceHero(this.currentView, choice);
    this.crossfadeBackdrop(choice.id, instant);
    this.scene.style.setProperty("--gs-accent", getThemeMeta(choice.id).accent);
  }

  getCardElement(index: number): HTMLElement | null {
    return this.cardEls[index] ?? null;
  }

  flashChoiceIndex(index: number | "pending"): void {
    this.cardEls.forEach((el, i) => {
      el.classList.toggle("pending", index === "pending");
      el.classList.toggle("picked", typeof index === "number" && i === index);
    });
    if (typeof index === "number") {
      this.focusIndex(index);
    }
  }

  flash(side: "left" | "right" | "pending"): void {
    if (side === "pending") {
      this.flashChoiceIndex("pending");
      return;
    }
    this.flashChoiceIndex(side === "left" ? 0 : Math.max(0, this.cardEls.length - 1));
  }

  playImpact(): void {
    if (!this.visible) return;
    this.flight.playImpact();
  }

  playShotToCard(index: number, shot?: MenuShotInput): void {
    if (!this.visible || !shot) return;
    const el = this.getCardElement(index);
    const side: MenuFlightSide =
      this.cardEls.length <= 1
        ? "straight"
        : index < this.cardEls.length / 2
          ? "left"
          : "right";
    this.flashChoiceIndex(index);
    this.flight.playShotToCard(index, el, shot, side);
  }

  playShot(side: MenuFlightSide, shot?: MenuShotInput): void {
    if (!this.visible || !shot) return;
    const idx =
      side === "left"
        ? 0
        : side === "right"
          ? Math.max(0, this.cardEls.length - 1)
          : Math.floor(this.cardEls.length / 2);
    this.playShotToCard(idx, shot);
  }

  showPreview(title: string): void {
    this.previewTitle.textContent = title;
    this.previewEl.classList.remove("hidden");
  }

  playLeave(side: "left" | "right", delayMs = 340): Promise<void> {
    this.clearLeaveTimer();
    return new Promise((resolve) => {
      const trigger = (): void => {
        this.leaveTimer = 0;
        if (!this.visible) {
          resolve();
          return;
        }
        this.root.classList.add("leaving", side === "left" ? "to-left" : "to-right");
        window.setTimeout(resolve, 320);
      };
      if (delayMs > 0) {
        this.leaveTimer = window.setTimeout(trigger, delayMs);
      } else {
        trigger();
      }
    });
  }

  playEnter(): void {
    this.root.classList.remove("leaving", "to-left", "to-right");
    this.root.classList.add("entering");
    window.setTimeout(() => this.root.classList.remove("entering"), 480);
  }

  dispose(): void {
    this.unsubLocale();
    this.unsubProfile();
    window.removeEventListener("keydown", this.onKeyDown);
    this.clearTransitionTimers();
    this.golfSelector.dispose();
    this.flight.dispose();
    this.root.remove();
  }

  private createCardButton(choice: MenuChoice, index: number, featured = false): HTMLButtonElement {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = featured ? "gs-card gs-card-featured" : "gs-card";
    btn.dataset.choiceId = choice.id;
    btn.dataset.choiceIndex = String(index);

    const profile = getPlayerProfile();
    const artUrl = getCardArtUrl(choice.id, profile);
    const fallbackUrl = getFallbackArtUrl(choice.id);
    const displayName = (profile === "kids" && getLocale() === "sv" && KIDS_SHORT_LABELS_SV[choice.id]) ? KIDS_SHORT_LABELS_SV[choice.id] : choice.name;
    const kidsIco = profile === "kids" && KIDS_CARD_ICONS[choice.id] ? '<span class="gs-card-ico" aria-hidden="true">' + KIDS_CARD_ICONS[choice.id] + '</span>' : "";

    if (featured) {
      btn.innerHTML = [
        `<img class="gs-card-art" src="${artUrl}" alt="" draggable="false" onerror="this.onerror=null;this.src='${fallbackUrl}'" />`,
        '<div class="gs-card-vignette gs-card-vignette-featured"></div>', kidsIco,
        '<div class="gs-card-footer gs-card-footer-featured">',
        `  <span class="gs-card-title${displayName.length > 15 ? " long" : ""}">${displayName.toUpperCase()}</span>`,
        '</div>',
      ].join("");
    } else {
      btn.innerHTML = [
        `<img class="gs-card-art" src="${artUrl}" alt="" draggable="false" onerror="this.onerror=null;this.src='${fallbackUrl}'" />`,
        '<div class="gs-card-vignette"></div>', kidsIco,
        '<div class="gs-card-footer">',
        `  <span class="gs-card-title${displayName.length > 15 ? " long" : ""}">${displayName.toUpperCase()}</span>`,
        '</div>',
      ].join("");
    }

    btn.addEventListener("pointerenter", () => {
      if (index !== this.focusedIndex) this.callbacks.onHover?.();
      this.focusIndex(index);
    });
    btn.addEventListener("focus", () => this.focusIndex(index));
    btn.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      this.focusIndex(index);
      this.callbacks.onSelectChoice?.(index);
    });
    return btn;
  }

  private renderCards(view: MenuView): void {
    this.cardsEl.innerHTML = "";
    this.cardsEl.dataset.count = String(view.choices.length);
    this.cardEls = new Array(view.choices.length);

    if (view.isRoot && getPlayerProfile() === "kids") {
      this.cardsEl.classList.remove("gs-cards-home");
      this.cardsEl.classList.add("gs-cards-kids-root");
      const order = ["fantasy-golf", "pony-world", "sports", "blocks", "robot-zombie"];
      const sorted = view.choices.map((choice, index) => ({ choice, index })).sort((a, b) => {
        const ai = order.indexOf(a.choice.id); const bi = order.indexOf(b.choice.id);
        return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi);
      });
      for (const { choice, index } of sorted) {
        const btn = this.createCardButton(choice, index, false);
        this.cardsEl.append(btn); this.cardEls[index] = btn;
      }
      return;
    }
    this.cardsEl.classList.remove("gs-cards-kids-root");
    if (view.isRoot && view.choices.length >= 2 && view.choices[0].id === "fantasy-golf") {
      this.cardsEl.classList.add("gs-cards-home");

      const golfCol = document.createElement("div");
      golfCol.className = "gs-section gs-section-golf";
      golfCol.innerHTML = `<div class="gs-section-head"><span class="gs-section-kicker">${t("menu.sectionGolf")}</span></div>`;
      const golfCard = this.createCardButton(view.choices[0], 0, true);
      golfCol.append(golfCard);
      this.cardEls[0] = golfCard;

      const miniCol = document.createElement("div");
      miniCol.className = "gs-section gs-section-mini";
      miniCol.innerHTML = `<div class="gs-section-head"><span class="gs-section-kicker">${t("menu.sectionMinigames")}</span></div>`;
      const miniGrid = document.createElement("div");
      miniGrid.className = "gs-mini-grid";

      const miniOrder = view.choices
        .map((choice, index) => ({ choice, index }))
        .slice(1)
        .sort((a, b) => {
          const prio = (id: string) =>
            id === "pony-world" ? 0 :
            id === "blocks" ? 1 :
            id === "sports" ? 2 :
            id === "bowling" ? 3 :
            id === "robot-zombie" ? 4 :
            id === "dart" ? 5 : 9;
          return prio(a.choice.id) - prio(b.choice.id);
        });

      for (const { choice, index } of miniOrder) {
        const card = this.createCardButton(choice, index, false);
        miniGrid.append(card);
        this.cardEls[index] = card;
      }

      miniCol.append(miniGrid);
      this.cardsEl.append(golfCol, miniCol);
      return;
    }

    this.cardsEl.classList.remove("gs-cards-home");
    view.choices.forEach((choice, index) => {
      const btn = this.createCardButton(choice, index, false);
      this.cardsEl.append(btn);
      this.cardEls[index] = btn;
    });
  }

  private applyViewHero(view: MenuView): void {
    if (view.isRoot) {
      this.heroKicker.classList.add("hidden");
      this.heroKicker.textContent = "";
    } else {
      this.heroKicker.classList.remove("hidden");
      this.heroKicker.textContent = "SWINGWORLD";
    }
    const kidsTitle = getPlayerProfile() === "kids" && getLocale() === "sv" ? (view.isRoot ? KIDS_VIEW_TITLES_SV["root"] : KIDS_VIEW_TITLES_SV[view.groupId]) : undefined;
    this.heroTitle.textContent = (kidsTitle ?? view.name).toUpperCase();
    this.heroSub.textContent = view.tagline ?? "";
  }

  private applyChoiceHero(view: MenuView, choice: MenuChoice): void {
    if (view.isRoot) {
      this.heroKicker.classList.add("hidden");
      this.heroKicker.textContent = "";
    } else {
      this.heroKicker.classList.remove("hidden");
      this.heroKicker.textContent = view.name.toUpperCase();
    }
    if (getPlayerProfile() !== "kids") this.heroTitle.textContent = choice.name.toUpperCase();
    this.heroSub.textContent = choice.tagline ?? view.tagline ?? "";
  }

  private crossfadeBackdrop(artId: string, instant: boolean): void {
    const url = getBackdropUrl(artId);
    // Same resolved backdrop image (e.g. hovering sibling games in the same submenu):
    // do nothing so the background never blinks, reloads, or restarts its crossfade.
    if (url === this.lastBgUrl && !instant) {
      this.lastBgId = artId;
      return;
    }
    this.lastBgId = artId;
    this.lastBgUrl = url;

    const applySafeSrc = (img: HTMLImageElement, src: string, onReady?: () => void) => {
      img.onerror = () => {
        img.onerror = null;
        img.onload = null;
        img.src = getFallbackArtUrl(artId);
        onReady?.();
      };
      img.onload = () => {
        img.onload = null;
        onReady?.();
      };
      img.hidden = false;
      if (img.getAttribute("src") === src && img.complete && img.naturalWidth > 0) {
        img.onload = null;
        onReady?.();
      } else {
        img.src = src;
      }
    };

    if (instant) {
      applySafeSrc(this.bgA, url);
      this.bgA.classList.add("active");
      this.bgB.classList.remove("active");
      this.activeBgLayer = "a";
      return;
    }

    const nextLayer = this.activeBgLayer === "a" ? this.bgB : this.bgA;
    const prevLayer = this.activeBgLayer === "a" ? this.bgA : this.bgB;
    const targetUrl = url;
    applySafeSrc(nextLayer, url, () => {
      if (this.lastBgUrl !== targetUrl) return;
      nextLayer.classList.add("active");
      prevLayer.classList.remove("active");
      this.activeBgLayer = this.activeBgLayer === "a" ? "b" : "a";
    });
  }

  private nudgeCard(index: number): void {
    const el = this.cardEls[index];
    if (!el) return;
    this.clearHitTimer();
    el.classList.remove("hit");
    void el.offsetWidth;
    el.classList.add("hit");
    this.hitTimer = window.setTimeout(() => {
      el.classList.remove("hit");
      this.hitTimer = 0;
    }, 340);
  }

  private onKeyDown = (event: KeyboardEvent): void => {
    if (!this.visible || !this.currentView) return;
    if (this.golfSelector.isVisible()) {
      if (this.golfSelector.isOptionsOpen()) return;
      const tag = (event.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
      if (event.key === "ArrowDown" || event.key === "ArrowRight") {
        event.preventDefault();
        this.golfSelector.moveSelection(1);
        return;
      }
      if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
        event.preventDefault();
        this.golfSelector.moveSelection(-1);
        return;
      }
      if (event.key === "Enter" || event.key === " ") {
        // Launch exactly the highlighted course (previously launched choice #0 = Autumn Ridge).
        event.preventDefault();
        this.golfSelector.launchSelected();
        return;
      }
    }
    if (event.key === "ArrowRight") {
      event.preventDefault();
      const next = this.focusedIndex < 0 ? 0 : (this.focusedIndex + 1) % this.cardEls.length;
      this.focusIndex(next);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      const next =
        this.focusedIndex < 0
          ? this.cardEls.length - 1
          : (this.focusedIndex - 1 + this.cardEls.length) % this.cardEls.length;
      this.focusIndex(next);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      this.callbacks.onSelectChoice?.(Math.max(0, this.focusedIndex));
    } else if (event.key === "Escape" || event.key === "Backspace") {
      if (!this.currentView.isRoot) {
        event.preventDefault();
        this.callbacks.onBack?.();
      }
    }
  };

  private clearLeaveTimer(): void {
    if (this.leaveTimer) {
      window.clearTimeout(this.leaveTimer);
      this.leaveTimer = 0;
    }
  }

  private clearHitTimer(): void {
    if (this.hitTimer) {
      window.clearTimeout(this.hitTimer);
      this.hitTimer = 0;
    }
  }

  private clearTransitionTimers(): void {
    this.clearLeaveTimer();
    this.clearHitTimer();
  }

  private q(selector: string): HTMLElement {
    const el = this.root.querySelector(selector);
    if (!(el instanceof HTMLElement)) {
      throw new Error(`WorldMenu missing element: ${selector}`);
    }
    return el;
  }
}

