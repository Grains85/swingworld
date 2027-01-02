// Trädgårdsförsvar 3D: the little that is written on the screen. One bar (which level, how far; the boss's hearts
// while there is a boss), a big word that sweeps past without stopping anything, and the end credits.
import { L } from "../../../i18n/index";
import { ZOMBIES_PER_LEVEL, BOSS_NAMES, LAST_LEVEL, LOOKS, type BossKind, type LevelPlan, type GardenProgress } from "./levels";

export class GardenHud {
  private readonly root: HTMLElement | null;
  private shown = "";

  constructor() {
    this.root = typeof document !== "undefined" && document.body ? document.createElement("div") : null;
    if (!this.root) return;
    this.root.className = "gd-hud";
    this.root.innerHTML =
      '<div class="gd-bar"><strong></strong><span class="gd-goal"></span>' +
      '<span class="gd-track" role="progressbar"><i></i></span>' +
      '<span class="gd-total"></span><span class="gd-next"></span></div>' +
      '<div class="gd-call"></div><div class="gd-credits"></div><div class="gd-again"></div>';
    document.body.append(this.root);
  }

  private q(sel: string): HTMLElement | null {
    return this.root?.querySelector<HTMLElement>(sel) ?? null;
  }

  /** Null means the boss has not arrived. Zero stays visible until level advancement. */
  level(plan: Pick<LevelPlan, "level" | "hearts" | "bosses">, knocked: number, hearts: number | null, quota = ZOMBIES_PER_LEVEL, last = LAST_LEVEL): void {
    if (!this.root) return;
    const label = L("Nivå ", "Level ");
    const boss = hearts !== null;
    const wave = plan.bosses.length > 1;
    const count = Math.min(knocked, quota);
    const key = [label, plan.level, count, hearts, quota, last, plan.hearts, plan.bosses.length].join("|");
    if (key === this.shown) return;
    this.shown = key;
    const bar = this.q(".gd-bar")!;
    bar.classList.toggle("boss", boss);
    this.q(".gd-bar strong")!.textContent = label + plan.level;
    const goal = boss ? (wave ? L("Träffa bossarna", "Hit the bosses") : L("Träffa bossen", "Hit the boss")) : L("Träffa zombier", "Hit zombies");
    this.q(".gd-goal")!.textContent = boss && !wave ? L("Träffa bossen", "Hit the boss") : "";
    const track = this.q(".gd-track")!;
    const remaining = hearts ?? (quota - count);
    const total = boss ? plan.hearts * plan.bosses.length : quota;
    const done = total - remaining;
    track.dataset.progress = done + "/" + total;
    track.setAttribute("aria-label", goal);
    track.setAttribute("aria-valuemax", String(total));
    track.setAttribute("aria-valuenow", String(done));
    this.q(".gd-track i")!.style.width = (100 * done / total) + "%";
    const unit = !boss ? L("zombie", "zombie") : wave ? L("boss", "boss") : L("träff", "hit");
    const plural = !boss ? L("zombier", "zombies") : wave ? L("bossar", "bosses") : L("träffar", "hits");
    const action = !boss ? L("Träffa ", "Hit ") : L("Besegra ", "Defeat ");
    const targets = remaining + " " + (remaining === 1 ? unit : plural);
    const objective = remaining && (!boss || wave)
      ? action + (done ? L(targets + " till", remaining + " more " + (remaining === 1 ? unit : plural)) : targets)
      : targets + L(" kvar", " left");
    this.q(".gd-total")!.textContent = objective;
    track.setAttribute("aria-valuetext", objective);
    const next = plan.level === last ? L("Mål", "Finish") : label + (plan.level + 1);
    const upcoming = this.q(".gd-next")!;
    const icon = !boss && !wave;
    upcoming.classList.toggle("gd-crown", icon);
    upcoming.textContent = icon ? "→" : "→ " + (boss ? next : L("Bossvåg", "Boss wave"));
    upcoming.setAttribute("aria-label", icon ? L("Nästa: boss", "Next: boss") : upcoming.textContent);
  }

  /** A word across the sky for a couple of seconds; the game goes on under it. */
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

  credits(p: GardenProgress, players: string[]): void {
    const el = this.q(".gd-credits");
    if (!el || !this.root) return;
    const num = (n: number) => n.toLocaleString(L("sv-SE", "en-US"));
    const boss = (Object.keys(BOSS_NAMES) as BossKind[]).map((b) => L(BOSS_NAMES[b].sv, BOSS_NAMES[b].en));
    const blocks: [string, string[]][] = [
      [L("Trädgården är räddad!", "The garden is saved!"), [L("Alla ", "All ") + LAST_LEVEL + L(" nivåer klarade", " levels done")]],
      [L("Trädgårdens hjältar", "Heroes of the garden"), players],
      [L("Så gick det till", "How it was done"), [num(p.shots) + L(" slag", " swings"), num(p.zombies) + L(" zombier i luften", " zombies in the air"), num(p.bosses) + L(" bossar nere", " bosses down")]],
      [L("Bossarna", "The bosses"), boss],
      [L("Trädgårdens försvar", "The garden's defence"), [L("Två coola solrosor", "Two cool sunflowers"), L("Två vattenkannor", "Two watering cans"), L("En igelkott i ekollonhjälm", "A hedgehog in an acorn helmet"), L("Fyra tomtar som stod helt stilla", "Four gnomes who stood quite still")]],
      [L("Bomber", "Bombs"), [L("Fyrverkeritårtan", "The firework cake"), L("Isglassen", "The ice lolly"), L("Jättetomaten", "The giant tomato")]],
      [L("Väder och ljus", "Weather and light"), LOOKS.map((l) => L(l.sv, l.en))],
      [L("Zombierna", "The zombies"), [L("som sig själva", "as themselves"), L("Ingen zombie kom till skada. De tyckte det var kul.", "No zombie was hurt. They thought it was fun.")]],
      [L("Tack för att du spelade!", "Thank you for playing!"), ["Swingworld"]],
    ];
    el.textContent = "";
    const roll = document.createElement("div");
    blocks.forEach(([head, lines], i) => {
      const part = document.createElement("section");
      if (i === 0 || i === blocks.length - 1) part.className = "big";
      const h = document.createElement("h2");
      h.textContent = head;
      part.append(h);
      for (const line of lines) {
        const row = document.createElement("p");
        row.textContent = line;
        part.append(row);
      }
      roll.append(part);
    });
    el.append(roll);
    this.root.classList.add("finale");
  }

  /** The line at the foot of the finale. */
  again(show: boolean): void {
    const el = this.q(".gd-again");
    if (!el) return;
    el.textContent = show ? L("Slå en boll så börjar vi om!", "Hit a ball and we start again!") : "";
    el.classList.toggle("show", show);
  }

  endFinale(): void {
    this.root?.classList.remove("finale");
    const el = this.q(".gd-credits");
    if (el) el.textContent = "";
    this.again(false);
  }

  dispose(): void {
    this.root?.remove();
  }
}
