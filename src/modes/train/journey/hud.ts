// Trädgårdsäventyret: the little that is written on the screen. The journey as a string of beads at the top, what
// is to be done just now under it, a word that sweeps past at a new land, and what the hedgehog has to say.
import { L } from "../../../i18n/index";
import { BOSS_NAMES } from "../garden/levels";
import { DEED_ICON, DEED_WORDS, WALL_WORDS, LANDS, STOPS, firstStopOf, type Stop } from "./story";

const DOT: Record<string, string> = { garden: "🏡", pumpkins: "🎃", mill: "🌊", mushrooms: "🍄", snow: "❄️", beach: "🏖️", mine: "💎", castle: "⏰" };

export class JourneyHud {
  private readonly root: HTMLElement | null;
  private talk = 0;
  private shown: Stop | null = null;

  constructor() {
    this.root = typeof document !== "undefined" && document.body ? document.createElement("div") : null;
    if (!this.root) return;
    this.root.className = "gd-hud ja-hud";
    this.root.innerHTML =
      '<div class="ja-top"><div class="ja-road"><i></i>' + LANDS.map((l, i) => '<span style="left:' + ((firstStopOf(i) + 5) / STOPS.length) * 100 + '%">' + DOT[l.id] + "</span>").join("") +
      '<b></b></div><div class="ja-deed"><span></span><strong></strong><em></em></div></div>' +
      '<div class="ja-talk"><span>🦔</span><p></p></div><div class="gd-call"></div><div class="gd-again"></div><div class="ja-veil"></div>';
    document.body.append(this.root);
  }

  private q(sel: string): HTMLElement | null {
    return this.root?.querySelector<HTMLElement>(sel) ?? null;
  }

  /** Where we are and what the next ball is for. */
  stop(s: Stop, bossHearts: number): void {
    this.shown = s;
    const deed = this.q(".ja-deed");
    if (!deed) return;
    const at = ((s.n + 0.5) / STOPS.length) * 100;
    (this.q(".ja-road i") as HTMLElement).style.width = at + "%";
    (this.q(".ja-road b") as HTMLElement).style.left = at + "%";
    const boss = BOSS_NAMES[LANDS[s.land].boss];
    const words = s.kind === "boss" ? boss : (s.kind === "wall" && WALL_WORDS[LANDS[s.land].id]) || DEED_WORDS[s.kind];
    deed.children[0].textContent = DEED_ICON[s.kind];
    deed.children[1].textContent = L(words.sv, words.en);
    deed.children[2].textContent = s.kind === "boss" ? "♥".repeat(bossHearts) + "♡".repeat(Math.max(0, s.of - bossHearts)) : s.of > 1 ? "●".repeat(s.i) + "○".repeat(s.of - s.i) : "";
    deed.classList.toggle("boss", s.kind === "boss" || s.kind === "bell");
    deed.style.opacity = "1";
  }

  /** The language has been changed. */
  again(bossHearts: number): void {
    if (this.shown) this.stop(this.shown, bossHearts);
  }

  say(words: { sv: string; en: string }): void {
    const el = this.q(".ja-talk");
    if (!el) return;
    el.children[1].textContent = L(words.sv, words.en);
    el.classList.add("show");
    this.talk = 5.5;
  }

  get talking(): boolean {
    return this.talk > 0;
  }

  call(text: string, sub = "", tone: "level" | "boss" | "grand" = "level"): void {
    const el = this.q(".gd-call");
    if (!el) return;
    el.textContent = "";
    for (const [tag, line] of [["b", text], ["small", sub]]) {
      if (!line) continue;
      const row = document.createElement(tag);
      row.textContent = line;
      row.dataset.text = line;
      el.append(row);
    }
    el.className = "gd-call";
    void el.offsetWidth;
    el.className = "gd-call show " + tone;
  }

  finale(on: boolean): void {
    const deed = this.q(".ja-deed");
    if (deed && on) deed.style.opacity = "0";
  }

  invite(on: boolean): void {
    const el = this.q(".gd-again");
    if (!el) return;
    el.textContent = L("Slå en boll så börjar en ny resa!", "Hit a ball and a new journey begins!");
    el.classList.toggle("show", on);
  }

  veil(amount: number): void {
    const el = this.q(".ja-veil");
    if (el) el.style.opacity = String(amount);
  }

  update(dt: number): void {
    if (this.talk <= 0) return;
    this.talk -= dt;
    if (this.talk <= 0) this.q(".ja-talk")?.classList.remove("show");
  }

  dispose(): void {
    this.root?.remove();
  }
}
