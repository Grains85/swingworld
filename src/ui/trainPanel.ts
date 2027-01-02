import { getLocale, L, onLocaleChange, t } from "../i18n/index";
import type { TrainStats } from "../modes/train/TrainMode";

const decimalSv = new Intl.NumberFormat("sv-SE", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
const decimalEn = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
const fmt = (n: number) => (getLocale() === "en" ? decimalEn : decimalSv).format(n);

export class TrainPanel {
  private root = document.createElement("section");
  private profile: number[][] = [];
  private lastShot = 0;
  private lastTotal: number | null = null;
  constructor(parent: HTMLElement) {
    this.root.className = "train-panel";
    this.root.innerHTML = `
      <div class="train-score"><small data-station></small>
        <strong data-element></strong>
        <div class="train-dots"></div>
        <span><b data-hits>0</b> <i data-robots-lbl></i></span> <small data-sum></small>
      </div>
      <div class="train-stats" hidden>
        <small data-source></small>
        <div class="train-dist"><div><span data-real-lbl></span><strong data-real></strong></div><div><span data-game-lbl></span><strong data-game></strong></div></div>
        <svg viewBox="0 0 200 55" data-arc-svg aria-label="Ball flight side view">
          <path d="M4 50H196 M4 27H196 M4 4H196" stroke="#688db455" stroke-dasharray="3 3"/>
          <polyline stroke="var(--shot)" stroke-width="2" fill="none"/>
          <circle r="3.3" fill="white"/>
        </svg>
        <div class="train-dist"><div><span data-speed-lbl></span><b data-speed></b></div><div><span data-angle-lbl></span><b data-angle></b></div></div>
      </div>`;
    parent.append(this.root);
    this.applyLocale();
    onLocaleChange(() => this.applyLocale());
  }
  private applyLocale() {
    this.el("[data-robots-lbl]").textContent = L("robotar", "robots");
    this.el("[data-real-lbl]").textContent = t("stats.distance");
    this.el("[data-game-lbl]").textContent = L("Spelet ×10", "Game ×10");
    this.el("[data-speed-lbl]").textContent = t("stats.ballSpeed");
    this.el("[data-angle-lbl]").textContent = L("Utgångsvinkel", "Launch angle");
    this.el("[data-arc-svg]").setAttribute("aria-label", L("Bollbana från sidan", "Side ball trajectory"));
    if (this.lastShot > 0) {
      this.el("[data-station]").textContent = L("Utslag ", "Shot ") + this.lastShot + " / 5";
    }
    if (this.lastTotal !== null) {
      this.el("[data-sum]").textContent = L("Totalt ", "Total ") + this.lastTotal;
    }
  }
  private el(selector: string) {
    return this.root.querySelector<HTMLElement>(selector)!;
  }
  station(shot: number, name: string, color: number) {
    this.root.style.setProperty(
      "--element",
      "#" + color.toString(16).padStart(6, "0"),
    );
    this.lastShot = shot;
    this.el("[data-station]").textContent = L("Utslag ", "Shot ") + shot + " / 5";
    this.el("[data-element]").textContent = L("Boll · ", "Ball · ") + name;
    this.el(".train-dots").innerHTML = Array.from({ length: 5 }, (_, i) =>
      i < shot ? "<i class=lit></i>" : "<i></i>",
    ).join("");
    this.el("[data-hits]").textContent = "0";
    if (shot === 1) {
      this.el(".train-stats").hidden = true;
      this.lastTotal = null;
      this.el("[data-sum]").textContent = "";
      this.profile = [];
    }
  }
  stats(s: TrainStats) {
    const panel = this.el(".train-stats");
    panel.hidden = false;
    panel.style.setProperty(
      "--shot",
      this.root.style.getPropertyValue("--element"),
    );
    this.el("[data-source]").textContent =
      this.el("[data-station]").textContent!.split(" /")[0] +
      (s.measured ? " · " + L("Uppmätt", "Measured") : " · " + t("stats.calculated"));
    this.el("[data-real]").textContent = fmt(s.distance) + " m";
    this.el("[data-game]").textContent = fmt(s.gameDistance) + " m";
    this.el("[data-speed]").textContent = fmt(s.launch.ballSpeedMs) + " m/s";
    this.el("[data-angle]").textContent =
      fmt((s.launch.launchAngle * 180) / Math.PI) + "°";
    this.profile = s.profile;
    this.el("polyline").setAttribute(
      "points",
      s.profile.map(([x, y]) => x.toFixed(2) + "," + y.toFixed(2)).join(" "),
    );
    this.move(0);
  }
  private move(index: number) {
    const [x, y] = this.profile[index];
    this.el("circle").setAttribute("cx", String(x));
    this.el("circle").setAttribute("cy", String(y));
  }
  score(hits: number, total: number, index: number) {
    this.el("[data-hits]").textContent = String(hits);
    this.lastTotal = total;
    this.el("[data-sum]").textContent = L("Totalt ", "Total ") + total;
    this.move(index);
  }
}
