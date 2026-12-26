import { L, onLocaleChange, setLocale, getLocale } from "../i18n/index";
import { hqInstalled, lookForHq, setGraphics, type GraphicsChoice } from "../core/hq";
import { sideFromShot, type ShotEvent } from "../core/events";

// ============================================================================
// The question at the start: run HQ (Unreal) or run in the web browser?
// Asked once per browser session, over the main menu. Not asked when the address
// says what to do (?dev=1, ?graphics=web|hq), so tests and deep links go straight in.
// ============================================================================

const SESSION_KEY = "swingworld.startupChoice";
const GRAPHICS_KEY = "swingworld.graphics";

let openChoice: StartupChoice | null = null;

export function isStartupChoiceOpen(): boolean {
  return openChoice !== null;
}

/** A swing while the question is up: left picks Web, right picks HQ, straight picks the highlighted card. */
export function startupChoiceShot(event: ShotEvent): void {
  if (!openChoice) return;
  const side = event.side && event.side !== "unknown" ? event.side : sideFromShot(event.direction);
  openChoice.shot(side);
}

function savedChoice(): GraphicsChoice {
  try {
    return window.localStorage.getItem(GRAPHICS_KEY) === "hq" ? "hq" : "default";
  } catch {
    return "default";
  }
}

function markAsked(): void {
  try {
    window.sessionStorage.setItem(SESSION_KEY, "1");
  } catch {
    // storage is optional
  }
}

function askedAlready(): boolean {
  try {
    return window.sessionStorage.getItem(SESSION_KEY) === "1";
  } catch {
    return false;
  }
}

/** Show the question if this start should ask it. */
export function maybeShowStartupChoice(): void {
  if (typeof window === "undefined" || typeof document === "undefined" || openChoice) return;
  let params = new URLSearchParams();
  try {
    params = new URLSearchParams(window.location.search);
  } catch {
    // no address
  }
  const forced = params.get("graphics")?.toLowerCase();
  if (forced === "web" || forced === "default" || forced === "hq") {
    setGraphics(forced === "hq" ? "hq" : "default");
    markAsked();
    return;
  }
  if (params.get("dev") === "1" || params.has("dev")) return;
  if (askedAlready()) return;
  openChoice = new StartupChoice();
}

class StartupChoice {
  private readonly root: HTMLDivElement;
  private readonly webCard: HTMLButtonElement;
  private readonly hqCard: HTMLButtonElement;
  private focus: GraphicsChoice;
  private closing = false;
  private readonly unsubLocale: () => void;

  constructor() {
    const saved = savedChoice();
    this.focus = saved === "hq" && hqInstalled() !== false ? "hq" : "default";

    this.root = document.createElement("div");
    this.root.className = "sw-start";
    this.root.dataset.startupChoice = "1";
    this.root.innerHTML =
      '<div class="sw-start-panel" role="dialog" aria-modal="true" aria-labelledby="sw-start-title">' +
      '<div class="sw-start-lang" role="group">' +
      '<button type="button" class="sw-start-lang-btn" data-lang="sv">SV</button>' +
      '<button type="button" class="sw-start-lang-btn" data-lang="en">EN</button>' +
      "</div>" +
      '<p class="sw-start-kicker">SWINGWORLD</p>' +
      '<h1 class="sw-start-title" id="sw-start-title"></h1>' +
      '<p class="sw-start-sub"></p>' +
      '<div class="sw-start-cards">' +
      '<button type="button" class="sw-start-card" data-choice="default">' +
      '<span class="sw-start-art"><img src="/assets/menu/adult/fantasy-golf.webp" alt="" draggable="false" />' +
      '<span class="sw-start-tag sw-start-tag-web"></span></span>' +
      '<span class="sw-start-body"><span class="sw-start-name"></span><span class="sw-start-desc"></span>' +
      '<span class="sw-start-foot"><span class="sw-start-badge sw-start-badge-web"></span><span class="sw-start-go"></span></span></span>' +
      "</button>" +
      '<button type="button" class="sw-start-card" data-choice="hq">' +
      '<span class="sw-start-art"><img src="/assets/loading/autumn-ridge.webp" alt="" draggable="false" />' +
      '<span class="sw-start-tag sw-start-tag-hq">UNREAL ENGINE</span></span>' +
      '<span class="sw-start-body"><span class="sw-start-name"></span><span class="sw-start-desc"></span>' +
      '<span class="sw-start-foot"><span class="sw-start-badge sw-start-badge-hq" data-hq-badge></span><span class="sw-start-go"></span></span></span>' +
      "</button>" +
      "</div>" +
      '<p class="sw-start-hint"></p>' +
      '<p class="sw-start-note"></p>' +
      "</div>";
    this.webCard = this.root.querySelector('[data-choice="default"]') as HTMLButtonElement;
    this.hqCard = this.root.querySelector('[data-choice="hq"]') as HTMLButtonElement;

    for (const card of [this.webCard, this.hqCard]) {
      const choice = card.dataset.choice as GraphicsChoice;
      card.addEventListener("pointerenter", () => {
        if (choice === "hq" && this.hqUnavailable()) return;
        this.setFocus(choice);
      });
      card.addEventListener("click", (e) => {
        e.stopPropagation();
        this.pick(choice);
      });
    }
    for (const btn of this.root.querySelectorAll<HTMLButtonElement>(".sw-start-lang-btn")) {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        setLocale(btn.dataset.lang === "en" ? "en" : "sv");
      });
    }
    // clicks on the backdrop must not reach the menu or fire a test swing
    this.root.addEventListener("pointerdown", (e) => e.stopPropagation());

    this.unsubLocale = onLocaleChange(() => this.applyText());
    window.addEventListener("keydown", this.onKey, true);
    document.body.append(this.root);
    this.applyText();
    this.applyStatus();
    requestAnimationFrame(() => this.root.classList.add("shown"));
    (this.focus === "hq" ? this.hqCard : this.webCard).focus({ preventScroll: true });

    void lookForHq().then(() => {
      if (openChoice !== this) return;
      this.applyStatus();
    });
  }

  shot(side: "left" | "right" | "straight"): void {
    if (side === "left") this.pick("default");
    else if (side === "right") this.pick("hq");
    else this.pick(this.focus);
  }

  private hqUnavailable(): boolean {
    return hqInstalled() === false;
  }

  private setFocus(choice: GraphicsChoice): void {
    this.focus = choice;
    this.webCard.classList.toggle("focused", choice === "default");
    this.hqCard.classList.toggle("focused", choice === "hq");
  }

  private pick(choice: GraphicsChoice): void {
    if (this.closing) return;
    if (choice === "hq" && this.hqUnavailable()) {
      // HQ is not on this computer: say so, and stay on the question
      this.setFocus("default");
      const badge = this.root.querySelector("[data-hq-badge]") as HTMLElement | null;
      badge?.classList.remove("shake");
      void badge?.offsetWidth;
      badge?.classList.add("shake");
      return;
    }
    setGraphics(choice);
    markAsked();
    this.close();
  }

  private close(): void {
    this.closing = true;
    window.removeEventListener("keydown", this.onKey, true);
    this.unsubLocale();
    this.root.classList.remove("shown");
    this.root.classList.add("leaving");
    window.setTimeout(() => this.root.remove(), 260);
    openChoice = null;
  }

  private onKey = (e: KeyboardEvent): void => {
    const key = e.key;
    const k = key.toLowerCase();
    const swallow = () => {
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    if (key === "ArrowLeft" || k === "a") {
      swallow();
      this.setFocus("default");
    } else if (key === "ArrowRight" || k === "d") {
      swallow();
      if (!this.hqUnavailable()) this.setFocus("hq");
    } else if (key === "Enter" || key === " ") {
      swallow();
      if (!e.repeat) this.pick(this.focus);
    } else if (key === "1") {
      swallow();
      this.pick("default");
    } else if (key === "2") {
      swallow();
      this.pick("hq");
    } else if (key === "Escape") {
      // keep what was saved last time
      swallow();
      const saved = savedChoice();
      this.pick(saved === "hq" && !this.hqUnavailable() ? "hq" : "default");
    } else if (key === "Tab") {
      swallow();
      this.setFocus(this.focus === "default" && !this.hqUnavailable() ? "hq" : "default");
    } else if (k === "f") {
      // fullscreen still works
    } else {
      // nothing behind the question reacts to keys (Backspace restart, R ready, …)
      e.stopImmediatePropagation();
    }
  };

  private applyStatus(): void {
    const state = hqInstalled();
    const badge = this.root.querySelector("[data-hq-badge]") as HTMLElement;
    badge.classList.remove("ready", "missing", "checking");
    if (state === true) {
      badge.classList.add("ready");
      badge.textContent = L("Redo", "Ready");
    } else if (state === false) {
      badge.classList.add("missing");
      badge.textContent = L("Inte installerad än (npm run hq)", "Not installed yet (npm run hq)");
    } else {
      badge.classList.add("checking");
      badge.textContent = L("Kontrollerar …", "Checking …");
    }
    this.hqCard.classList.toggle("unavailable", state === false);
    this.hqCard.setAttribute("aria-disabled", state === false ? "true" : "false");
    if (state === false && this.focus === "hq") this.setFocus("default");
    else this.setFocus(this.focus);
  }

  private applyText(): void {
    const q = (sel: string) => this.root.querySelector(sel) as HTMLElement;
    q(".sw-start-title").textContent = L("Hur vill du köra Swingworld?", "How would you like to run Swingworld?");
    q(".sw-start-sub").textContent = L("Välj en gång per start – du kommer direkt in i menyn sedan.", "Choose once per start — you go straight to the menu afterwards.");
    const web = this.webCard;
    (web.querySelector(".sw-start-name") as HTMLElement).textContent = L("Kör via webb", "Run in Web");
    (web.querySelector(".sw-start-desc") as HTMLElement).textContent = L(
      "Snabb start direkt i webbläsaren — alla banor och minispel.",
      "Fast start right in the browser — all courses and mini-games.",
    );
    (web.querySelector(".sw-start-tag-web") as HTMLElement).textContent = L("STANDARD", "DEFAULT");
    (web.querySelector(".sw-start-badge-web") as HTMLElement).textContent = L("Alltid tillgänglig", "Always available");
    (this.hqCard.querySelector(".sw-start-name") as HTMLElement).textContent = L("Kör HQ (Unreal)", "Run HQ (Unreal)");
    (this.hqCard.querySelector(".sw-start-desc") as HTMLElement).textContent = L(
      "Högsta grafik i Unreal Engine på riktiga golfbanor.",
      "Highest graphics in Unreal Engine on real golf courses.",
    );
    for (const go of this.root.querySelectorAll<HTMLElement>(".sw-start-go")) go.textContent = L("Välj  ›", "Choose  ›");
    q(".sw-start-hint").textContent = L(
      "Klicka på ett kort, slå åt vänster för webb eller åt höger för HQ, eller använd ← → och Enter.",
      "Click a card, swing left for Web or right for HQ, or use ← → and Enter.",
    );
    q(".sw-start-note").textContent = L(
      "Du kan alltid byta mellan HQ och webb i Rundinställningar.",
      "You can always switch between HQ and Web in Round Settings.",
    );
    const lang = getLocale();
    for (const btn of this.root.querySelectorAll<HTMLButtonElement>(".sw-start-lang-btn")) {
      btn.classList.toggle("active", btn.dataset.lang === lang);
    }
    this.applyStatus();
  }
}
