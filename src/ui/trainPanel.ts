import type { TrainStats } from "../modes/train/TrainMode";

const decimal = new Intl.NumberFormat("sv-SE", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
const fmt = (n: number) => decimal.format(n);

export class TrainPanel {
  private root = document.createElement("section");
  private profile: number[][] = [];
  constructor(parent: HTMLElement) {
    this.root.className = "train-panel";
    this.root.innerHTML = `
      <div class="train-score"><small data-station></small>
        <strong data-element></strong>
        <div class="train-dots"></div>
        <span><b data-hits>0</b> robotar</span> <small data-sum></small>
      </div>
      <div class="train-stats" hidden>
        <small data-source></small>
        <div class="train-dist"><div>Slaglängd<strong data-real></strong></div><div>Spelet ×10<strong data-game></strong></div></div>
        <svg viewBox="0 0 200 55" aria-label="Bollbana från sidan">
          <path d="M4 50H196 M4 27H196 M4 4H196" stroke="#688db455" stroke-dasharray="3 3"/>
          <polyline stroke="var(--shot)" stroke-width="2" fill="none"/>
          <circle r="3.3" fill="white"/>
        </svg>
        <div class="train-dist"><div>Bollfart<b data-speed></b></div><div>Utgångsvinkel<b data-angle></b></div></div>
      </div>`;
    parent.append(this.root);
  }
  private el(selector: string) {
    return this.root.querySelector<HTMLElement>(selector)!;
  }
  station(shot: number, name: string, color: number) {
    this.root.style.setProperty(
      "--element",
      "#" + color.toString(16).padStart(6, "0"),
    );
    this.el("[data-station]").textContent = "Utslag " + shot + " / 5";
    this.el("[data-element]").textContent = name + " ×10";
    this.el(".train-dots").innerHTML = Array.from({ length: 5 }, (_, i) =>
      i < shot ? "<i class=lit></i>" : "<i></i>",
    ).join("");
    this.el("[data-hits]").textContent = "0";
    if (shot === 1) {
      this.el(".train-stats").hidden = true;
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
      (s.measured ? " · GSPro" : " · Beräknat");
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
    this.el("[data-sum]").textContent = "Totalt " + total;
    this.move(index);
  }
}
