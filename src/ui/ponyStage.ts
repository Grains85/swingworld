import { L, t } from "../i18n/index";
import { herd,type PonyChoice } from "../modes/pony/herd";
export type FeedPony=PonyChoice;

const PRELOAD = [
  "/pony/apple.png",
  "/pony/carrot.png",
  "/menu/sign-wood.png",
  "/menu/arrow-left.png",
  "/menu/arrow-right.png",
];

export class PonyStage {
  readonly root: HTMLElement;
  private readonly play: HTMLElement;
  private readonly feed: HTMLElement;
  private readonly playHint: HTMLElement;
  private readonly feedHint: HTMLElement;
  private readonly left: HTMLElement;
  private readonly right: HTMLElement;
  private readonly leftLabel: HTMLElement;
  private readonly rightLabel: HTMLElement;
  private readonly leftArt: HTMLImageElement;
  private readonly rightArt: HTMLImageElement;
  private readonly playLeft: HTMLElement;
  private readonly playRight: HTMLElement;
  private readonly playLeftLabel: HTMLElement;
  private readonly playRightLabel: HTMLElement;
  private visible = false;
  private chosen: FeedPony = "sol";

  constructor(parent: HTMLElement) {
    this.root = document.createElement("section");
    this.root.className = "pony-stage hidden";
    this.root.innerHTML = `
      <div class="pony-play" data-play>
        <div class="world-sign left play-sign hidden" data-play-left>
          <img class="sign-art" src="/menu/sign-wood.png" alt="" />
          <img class="sign-arrow left" src="/menu/arrow-left.png" alt="" />
          <span class="sign-label" data-play-left-label></span>
        </div>
        <div class="world-sign right play-sign hidden" data-play-right>
          <img class="sign-art" src="/menu/sign-enamel.png" alt="" />
          <img class="sign-arrow right" src="/menu/arrow-right.png" alt="" />
          <span class="sign-label" data-play-right-label></span>
        </div>
        <p class="pony-play-hint" data-play-hint>Slå ut bollen!</p>
      </div>
      <div class="pony-feed hidden" data-feed>
        <div class="pony-treat left" data-treat-left>
          <img class="treat-art" data-treat-left-art src="/pony/apple.png" alt="" />
          <div class="world-sign left feed-sign">
            <img class="sign-art" src="/menu/sign-wood.png" alt="" />
            <img class="sign-arrow left" src="/menu/arrow-left.png" alt="" />
            <span class="sign-label" data-treat-left-label>Äpple</span>
          </div>
        </div>
        <div class="pony-treat right" data-treat-right>
          <img class="treat-art" data-treat-right-art src="/pony/carrot.png" alt="" />
          <div class="world-sign right feed-sign">
            <img class="sign-art" src="/menu/sign-wood.png" alt="" />
            <img class="sign-arrow right" src="/menu/arrow-right.png" alt="" />
            <span class="sign-label" data-treat-right-label>Morot</span>
          </div>
        </div>
        <p class="pony-feed-hint" data-feed-hint>Slå åt vänster eller höger</p>
      </div>
    `;
    parent.append(this.root);
    this.play = this.q("[data-play]");
    this.feed = this.q("[data-feed]");
    this.playHint = this.q("[data-play-hint]");
    this.feedHint = this.q("[data-feed-hint]");
    this.left = this.q("[data-treat-left]");
    this.right = this.q("[data-treat-right]");
    this.leftLabel = this.q("[data-treat-left-label]");
    this.rightLabel = this.q("[data-treat-right-label]");
    this.leftArt = this.q("[data-treat-left-art]") as HTMLImageElement;
    this.rightArt = this.q("[data-treat-right-art]") as HTMLImageElement;
    this.playLeft = this.q("[data-play-left]");
    this.playRight = this.q("[data-play-right]");
    this.playLeftLabel = this.q("[data-play-left-label]");
    this.playRightLabel = this.q("[data-play-right-label]");
    this.preload();
  }

  showPlay(hint = L("Slå ut bollen!", "Hit the ball out!"), pony: FeedPony = this.chosen): void {
    this.visible = true;
    this.chosen = pony;
    this.root.classList.remove("hidden");
    this.play.classList.remove("hidden");
    this.feed.classList.add("hidden");
    this.play.classList.remove("flight", "fetch", "choosing");
    this.playHint.textContent = hint;
    this.hidePlayChoices();
  }

  setPlayState(state: "idle" | "flight" | "fetch"): void {
    if (!this.visible || this.feed.classList.contains("hidden") === false) return;
    this.play.classList.toggle("flight", state === "flight");
    this.play.classList.toggle("fetch", state === "fetch");
  }

  showFeed(pony: FeedPony, hint = t("choice.prompt")): void {
    this.visible = true;
    this.chosen = pony;
    this.root.classList.remove("hidden");
    this.play.classList.add("hidden");
    this.feed.classList.remove("hidden");
    this.feed.classList.remove("eating");
    this.feedHint.textContent = hint;
    this.feed.dataset.pony=herd[pony].name;
    this.left.classList.remove("picked", "pending", "hidden");
    this.right.classList.remove("picked", "pending", "hidden");
    this.setChoices(L("Äpple", "Apple"), L("Morot", "Carrot"));
  }

  showSelect(left: string, right: string, hint = t("choice.prompt")): void {
    this.visible = true;
    this.root.classList.remove("hidden");
    this.play.classList.remove("hidden");
    this.feed.classList.add("hidden");
    this.play.classList.add("choosing");
    this.play.classList.remove("flight", "fetch");
    this.playHint.textContent = hint;
    this.playLeftLabel.textContent = left;
    this.playRightLabel.textContent = right;
    this.playLeft.classList.toggle("wide", left.length >= 12);
    this.playRight.classList.toggle("wide", right.length >= 12);
    this.playLeft.classList.remove("hidden", "picked", "pending");
    this.playRight.classList.remove("hidden", "picked", "pending");
  }

  setChoices(left: string, right: string): void {
    if (!this.feed.classList.contains("hidden")) {
      this.leftLabel.textContent = left;
      this.rightLabel.textContent = right;
      this.applyTreatArt(this.left, this.leftArt, left);
      this.applyTreatArt(this.right, this.rightArt, right);
      this.left.querySelector(".world-sign")?.classList.toggle("wide", left.length >= 12);
      this.right.querySelector(".world-sign")?.classList.toggle("wide", right.length >= 12);
      return;
    }
    if (this.play.classList.contains("choosing")) {
      this.playLeftLabel.textContent = left;
      this.playRightLabel.textContent = right;
    }
  }

  hideChoices(): void {
    this.hidePlayChoices();
  }

  showEat(kind: "apple" | "carrot"): void {
    this.feed.classList.add("eating");
    this.left.classList.toggle("picked", kind === "apple");
    this.right.classList.toggle("picked", kind === "carrot");
    this.feedHint.textContent = kind === "apple" ? L("Äpple! Ponnyn blir glad", "Apple! The pony is happy") : L("Morot! Ponnyn blir glad", "Carrot! The pony is happy");
  }

  hide(): void {
    this.visible = false;
    this.root.classList.add("hidden");
  }

  setHint(text: string): void {
    if (!this.visible) return;
    if (!this.feed.classList.contains("hidden")) this.feedHint.textContent = text;
    else this.playHint.textContent = text;
  }

  flash(side: "left" | "right" | "pending"): void {
    const left = this.feed.classList.contains("hidden") ? this.playLeft : this.left;
    const right = this.feed.classList.contains("hidden") ? this.playRight : this.right;
    left.classList.toggle("pending", side === "pending");
    right.classList.toggle("pending", side === "pending");
    left.classList.toggle("picked", side === "left");
    right.classList.toggle("picked", side === "right");
  }

  dispose(): void {
    this.root.remove();
  }

  private hidePlayChoices(): void {
    this.play.classList.remove("choosing");
    this.playLeft.classList.add("hidden");
    this.playRight.classList.add("hidden");
    this.playLeft.classList.remove("picked", "pending");
    this.playRight.classList.remove("picked", "pending");
  }

  private applyTreatArt(card: HTMLElement, art: HTMLImageElement, label: string): void {
    const isApple = label === "Äpple" || label === "Apple";
    const isCarrot = label === "Morot" || label === "Carrot";
    const treat = isApple || isCarrot;
    card.classList.toggle("plain", !treat);
    art.classList.toggle("hidden", !treat);
    if (isApple) art.src = "/pony/apple.png";
    if (isCarrot) art.src = "/pony/carrot.png";
  }

  private preload(): void {
    for (const src of PRELOAD) {
      const image = new Image();
      image.src = src;
    }
  }

  private q(selector: string): HTMLElement {
    const el = this.root.querySelector(selector);
    if (!(el instanceof HTMLElement)) throw new Error(`Saknar ${selector}`);
    return el;
  }
}
