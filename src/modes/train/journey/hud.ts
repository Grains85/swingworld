// Trädgårdsäventyret: the little that is written on the screen. The journey as a string of beads at the top, what
// is to be done just now under it, a word that sweeps past at a new land, and what the hedgehog has to say.
import { L } from "../../../i18n/index";
import { BOSS_NAMES } from "../garden/levels";
import { DEED_ICON, DEED_WORDS, WALL_WORDS, LANDS, STOPS, firstStopOf, type Stop } from "./story";

function objectiveDots(s: Stop, completed = s.i): string {
  if (s.of <= 1) return "";
  const label = s.kind === "zombies" ? L("Vågor ", "Waves ") : "";
  return label + "●".repeat(completed) + "○".repeat(s.of - completed);
}

export class JourneyHud {
  private readonly root: HTMLElement | null;
  private talk = 0;
  private shown: Stop | null = null;

  constructor() {
    this.root = typeof document !== "undefined" && document.body ? document.createElement("div") : null;
    if (!this.root) return;
    this.root.className = "gd-hud ja-hud";
    this.root.innerHTML =
      '<div class="ja-top"><div class="ja-progress"><strong></strong><div class="ja-road"><i></i>' + LANDS.map((_, i) => '<span style="left:' + ((firstStopOf(i) + 0.5) / STOPS.length) * 100 + '%"></span>').join("") +
      '<b></b></div><small></small></div><div class="ja-deed"><span></span><strong></strong><em></em></div></div>' +
      '<div class="ja-hit" role="status"></div><div class="ja-talk"><span>🦔</span><p></p></div><div class="gd-call"></div><div class="gd-again"></div><div class="ja-veil"></div>';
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
    this.q(".ja-hit")?.classList.remove("show");
    const land = LANDS[s.land];
    const start = firstStopOf(s.land);
    const end = s.land + 1 < LANDS.length ? firstStopOf(s.land + 1) : STOPS.length;
    this.q(".ja-progress strong")!.textContent = L("Nivå ", "Level ") + (s.land + 1) + "/" + LANDS.length;
    this.q(".ja-progress small")!.textContent = L(land.sv, land.en) + L(" · Stopp ", " · Stop ") + (s.n - start + 1) + "/" + (end - start);
    const at = ((s.n + 0.5) / STOPS.length) * 100;
    (this.q(".ja-road i") as HTMLElement).style.width = at + "%";
    (this.q(".ja-road b") as HTMLElement).style.left = at + "%";
    this.root?.querySelectorAll(".ja-road span").forEach((el, i) => el.classList.toggle("done", i <= s.land));
    const boss = BOSS_NAMES[LANDS[s.land].boss];
    const words = s.kind === "boss" ? boss : (s.kind === "wall" && WALL_WORDS[LANDS[s.land].id]) || DEED_WORDS[s.kind];
    deed.children[0].textContent = DEED_ICON[s.kind];
    deed.children[1].textContent = L(words.sv, words.en);
    deed.children[2].textContent = s.kind === "boss" ? "♥".repeat(bossHearts) + "♡".repeat(Math.max(0, s.of - bossHearts)) : objectiveDots(s);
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

  hits(count: number): void {
    const el = this.q(".ja-hit");
    if (!el || count < 1) return;
    el.textContent = count + (count === 1 ? " zombie!" : L(" zombier!", " zombies!"));
    const s = this.shown;
    if (s?.kind === "zombies" && s.of > 1) {
      const wave = document.createElement("small");
      wave.textContent = L("Våg ", "Wave ") + (s.i + 1) + "/" + s.of + L(" klar", " cleared");
      el.append(wave);
      this.q(".ja-deed em")!.textContent = objectiveDots(s, s.i + 1);
    }
    el.classList.add("show");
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
