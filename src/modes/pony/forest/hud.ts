// Skogspromenad med häst: projector-friendly 7-biome HUD with biome markers, active biome label, animal callout, and coat picker.
import { L } from "../../../i18n/index";
import { isKidsMode } from "../../../core/playerProfile";
import { herd, type PonyChoice } from "../herd";
import {
  ANIMAL_CALLOUT,
  FOREST_STRETCHES,
  WALK_ICON,
  WALK_PROMPT,
  WALK_STOPS,
  firstWalkStopOf,
  type AnimalKind,
  type WalkStop,
} from "./story";

export class ForestWalkHud {
  private readonly root: HTMLElement | null;
  private talkTimer = 0;
  private currentStop: WalkStop | null = null;
  private currentCoat: PonyChoice = "sol";
  private readonly onCycleCoat: () => void;

  constructor(onCycleCoat: () => void) {
    this.onCycleCoat = onCycleCoat;
    this.root = typeof document !== "undefined" && document.body ? document.createElement("div") : null;
    if (!this.root) return;
    this.root.className = "gd-hud ja-hud fw-hud";
    this.root.innerHTML =
      '<div class="ja-top"><div class="ja-road fw-road"><i></i>' +
      FOREST_STRETCHES.map(
        (st, i) =>
          '<span title="' +
          st.sv +
          '" style="left:' +
          ((firstWalkStopOf(i) + 1) / WALK_STOPS.length) * 100 +
          '%"></span>',
      ).join("") +
      '<b></b></div><div class="ja-deed fw-deed"><span></span><strong></strong><em></em></div></div>' +
      '<button type="button" class="fw-coat-btn" aria-label="Byt häst"></button>' +
      '<div class="ja-talk fw-talk"><span>🐾</span><p></p></div>' +
      '<div class="gd-call"></div><div class="gd-again"></div>';
    document.body.append(this.root);

    const coatBtn = this.q(".fw-coat-btn");
    coatBtn?.addEventListener("click", (e) => {
      e.stopPropagation();
      this.onCycleCoat();
    });
  }

  private q(sel: string): HTMLElement | null {
    return this.root?.querySelector<HTMLElement>(sel) ?? null;
  }

  setCoat(coat: PonyChoice): void {
    this.currentCoat = coat;
    const btn = this.q(".fw-coat-btn");
    if (!btn) return;
    const p = herd[coat];
    btn.textContent = `🐴 ${p.name} · ${L("Byt häst", "Switch horse")}`;
  }

  stop(s: WalkStop): void {
    this.currentStop = s;
    const deed = this.q(".fw-deed");
    if (!deed) return;
    const at = ((s.n + 0.5) / WALK_STOPS.length) * 100;
    const bar = this.q(".fw-road i");
    const marker = this.q(".fw-road b");
    if (bar) bar.style.width = at + "%";
    if (marker) marker.style.left = at + "%";
    this.root?.querySelectorAll(".fw-road span").forEach((el, i) => el.classList.toggle("done", i <= s.land));

    const st = FOREST_STRETCHES[s.land];
    const prompt = WALK_PROMPT[s.kind];
    deed.children[0].textContent = `${st.icon} ${WALK_ICON[s.kind]}`;
    deed.children[1].textContent = isKidsMode() ? L("🐴 Följ stigen!", "Follow the path!") : `${L(st.sv, st.en)} — ${L(prompt.sv, prompt.en)}`;
    deed.children[2].textContent = `${s.n + 1}/${WALK_STOPS.length}`;
    deed.classList.toggle("boss", s.kind === "finale");
    deed.style.opacity = "1";
  }

  refreshLocale(): void {
    this.setCoat(this.currentCoat);
    if (this.currentStop) this.stop(this.currentStop);
  }

  sayAnimal(kind: AnimalKind): void {
    const c = ANIMAL_CALLOUT[kind];
    this.say(c.icon, { sv: c.sv, en: c.en });
  }

  say(icon: string, words: { sv: string; en: string }): void {
    const el = this.q(".fw-talk");
    if (!el) return;
    el.children[0].textContent = icon;
    el.children[1].textContent = L(words.sv, words.en);
    el.classList.add("show");
    this.talkTimer = 5.2;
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

  invite(on: boolean): void {
    const el = this.q(".gd-again");
    if (!el) return;
    el.textContent = L("Slå en boll för en ny magisk vandring!", "Hit a ball for a new magical trek!");
    el.classList.toggle("show", on);
  }

  update(dt: number): void {
    if (this.talkTimer <= 0) return;
    this.talkTimer -= dt;
    if (this.talkTimer <= 0) this.q(".fw-talk")?.classList.remove("show");
  }

  dispose(): void {
    this.root?.remove();
  }
}

