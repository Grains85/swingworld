// Trädgårdsförsvar 3D: the little that is written on the screen. One bar (which level, how far; the boss's hearts
// while there is a boss), a big word that sweeps past without stopping anything, and the end credits.
import { L } from "../../../i18n/index";
import { ZOMBIES_PER_LEVEL, BOSS_NAMES, LAST_LEVEL, LOOKS, type BossKind, type GardenProgress } from "./levels";

export class GardenHud {
  private readonly root: HTMLElement | null;
  private shown = "";

  constructor() {
    this.root = typeof document !== "undefined" && document.body ? document.createElement("div") : null;
    if (!this.root) return;
    this.root.className = "gd-hud";
    this.root.innerHTML =
      '<div class="gd-bar"><strong></strong><span class="gd-track"><i></i></span><span class="gd-hearts"></span><span class="gd-total"></span></div>' +
      '<div class="gd-call"></div><div class="gd-credits"></div><div class="gd-again"></div>';
    document.body.append(this.root);
  }

  private q(sel: string): HTMLElement | null {
    return this.root?.querySelector<HTMLElement>(sel) ?? null;
  }

  /** The bar at the top. With bosses out it is theirs: a name and hearts. */
  level(level: number, done: number, bosses: readonly { kind: BossKind; hearts: number; full: number }[]): void {
    if (!this.root) return;
    const names = bosses.length === 1 ? L(BOSS_NAMES[bosses[0].kind].sv, BOSS_NAMES[bosses[0].kind].en) : L("Bossvåg", "Boss wave");
    const title = bosses.length ? names : L("Nivå ", "Level ") + level;
    const hearts = bosses.map((b) => "♥".repeat(b.hearts) + "♡".repeat(Math.max(0, b.full - b.hearts))).join("");
    const key = [title, hearts, done].join("|");
    if (key === this.shown) return;
    this.shown = key;
    const bar = this.q(".gd-bar");
    if (!bar) return;
    bar.classList.toggle("boss", bosses.length > 0);
    bar.children[0].textContent = title;
    (this.q(".gd-track i") as HTMLElement).style.width = (Math.max(0, Math.min(1, done)) * 100).toFixed(1) + "%";
    bar.children[2].textContent = hearts;
    bar.children[3].textContent = bosses.length ? "" : Math.min(Math.round(done * ZOMBIES_PER_LEVEL), ZOMBIES_PER_LEVEL) + " / " + ZOMBIES_PER_LEVEL;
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
