import {
  classifyShotShape,
  clubSpeedMph,
  combineScore,
  curveM,
  faceToPathDeg,
  formatDistance,
  longDriveScore,
  MS_TO_MPH,
  shotsToCsv,
  smashFactor,
  spinAxisDeg,
  summariseClubs,
  totalSpinRpm,
  type AnalyticsShot,
  type DistanceUnit,
} from "./golfAnalytics";

// ============================================================================
// Driving range analysis panel (Trackman / GSPro inspired):
//   Slagdata  - every launch-monitor number for one shot, incl. club data and shot shape
//   Slaglista - session history, pick or delete a shot, CSV export
//   Klubbor   - bag mapping / gapping per club
//   Träning   - Combine test (scored approach shots + long drive) and closest-to-the-pin
// ============================================================================

export type PracticeTarget = { label: string; distanceM: number; x: number; z: number };
type Tab = "data" | "list" | "clubs" | "practice";
type Translate = (sv: string, en: string) => string;

const STYLE_ID = "swingworld-range-analysis-style";
const CSS = [
  ".dra-toggle{pointer-events:auto;cursor:pointer;padding:8px 14px;border-radius:14px;background:rgba(8,14,26,0.86);border:1.5px solid rgba(56,189,248,0.4);color:#e0f2fe;font:800 14px system-ui,sans-serif;backdrop-filter:blur(14px);box-shadow:0 10px 28px rgba(0,0,0,0.45);}",
  ".dra-toggle.on{background:#38bdf8;color:#05101d;}",
  ".dra-panel{position:fixed;left:18px;top:118px;width:min(700px,calc(100vw - 350px));max-height:calc(100vh - 250px);display:none;flex-direction:column;border-radius:18px;background:rgba(7,12,24,0.93);border:1.5px solid rgba(56,189,248,0.34);backdrop-filter:blur(16px);box-shadow:0 18px 44px rgba(0,0,0,0.6);color:#e5eefb;font:600 13px system-ui,sans-serif;pointer-events:auto;overflow:hidden;z-index:30;}",
  ".dra-panel.open{display:flex;}",
  ".dra-tabs{display:flex;gap:6px;padding:10px 12px;border-bottom:1px solid rgba(148,163,184,0.2);align-items:center;}",
  ".dra-tab{cursor:pointer;padding:7px 12px;border-radius:10px;border:1px solid rgba(148,163,184,0.25);background:transparent;color:#cbd5e1;font:800 12.5px system-ui,sans-serif;}",
  ".dra-tab.on{background:#38bdf8;color:#05101d;border-color:#7dd3fc;}",
  ".dra-spacer{flex:1;}",
  ".dra-mini{cursor:pointer;padding:6px 10px;border-radius:9px;border:1px solid rgba(148,163,184,0.3);background:rgba(15,23,42,0.7);color:#e2e8f0;font:700 12px system-ui,sans-serif;}",
  ".dra-body{padding:12px;overflow:auto;}",
  ".dra-table th,.dra-table td{white-space:nowrap;}",
  ".dra-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;}",
  ".dra-tile{padding:9px 10px;border-radius:12px;background:rgba(15,23,42,0.78);border:1px solid rgba(148,163,184,0.18);}",
  ".dra-tile .l{font:800 10.5px system-ui,sans-serif;letter-spacing:.06em;color:#7dd3fc;text-transform:uppercase;}",
  ".dra-tile .v{font:900 21px system-ui,sans-serif;color:#fff;margin-top:2px;}",
  ".dra-tile .u{font:600 11px system-ui,sans-serif;color:#94a3b8;}",
  ".dra-tile.wide{grid-column:span 2;}",
  ".dra-head{display:flex;align-items:center;gap:10px;margin-bottom:10px;font:800 14px system-ui,sans-serif;}",
  ".dra-shape{padding:4px 10px;border-radius:999px;background:rgba(56,189,248,0.18);border:1px solid rgba(56,189,248,0.5);color:#bae6fd;font:800 12px system-ui,sans-serif;}",
  ".dra-table{width:100%;border-collapse:collapse;font:600 12.5px system-ui,sans-serif;}",
  ".dra-table th{text-align:right;padding:6px 7px;color:#7dd3fc;font:800 10.5px system-ui,sans-serif;letter-spacing:.05em;text-transform:uppercase;border-bottom:1px solid rgba(148,163,184,0.25);position:sticky;top:0;background:rgba(7,12,24,0.98);}",
  ".dra-table td{text-align:right;padding:6px 7px;border-bottom:1px solid rgba(148,163,184,0.1);}",
  ".dra-table th:first-child,.dra-table td:first-child,.dra-table th:nth-child(2),.dra-table td:nth-child(2){text-align:left;}",
  ".dra-table tr.sel td{background:rgba(56,189,248,0.16);}",
  ".dra-table tbody tr{cursor:pointer;}",
  ".dra-dot{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:6px;}",
  ".dra-del{cursor:pointer;border:none;background:transparent;color:#f87171;font:900 14px system-ui,sans-serif;}",
  ".dra-bar{position:relative;height:14px;border-radius:7px;background:rgba(148,163,184,0.14);min-width:84px;}",
  ".dra-bar i{position:absolute;top:2px;bottom:2px;border-radius:5px;background:linear-gradient(90deg,#38bdf8,#22c55e);}",
  ".dra-bar b{position:absolute;top:-2px;bottom:-2px;width:2px;background:#fff;}",
  ".dra-empty{padding:26px 8px;text-align:center;color:#94a3b8;}",
  ".dra-practice{display:flex;flex-direction:column;gap:10px;}",
  ".dra-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center;}",
  ".dra-big{font:900 34px system-ui,sans-serif;color:#fff;}",
  ".dra-note{color:#94a3b8;font:600 12px system-ui,sans-serif;}",
].join("");

function ensureStyle(): void {
  if (typeof document === "undefined" || document.getElementById(STYLE_ID)) return;
  const st = document.createElement("style");
  st.id = STYLE_ID;
  st.textContent = CSS;
  document.head.appendChild(st);
}

type PracticeState =
  | { kind: "none" }
  | { kind: "combine"; step: number; scores: { label: string; score: number; missM: number }[]; done: boolean }
  | { kind: "ctp"; target: PracticeTarget; best: { index: number; missM: number }[] };

const COMBINE_SHOTS_PER_TARGET = 2;

export class RangeAnalysisPanel {
  readonly toggleButton: HTMLButtonElement;
  private readonly panel: HTMLDivElement;
  private readonly body: HTMLDivElement;
  private readonly tabsEl: HTMLDivElement;
  private tab: Tab = "data";
  private unit: DistanceUnit = "m";
  private shots: AnalyticsShot[] = [];
  private colors = new Map<number, string>();
  private selected: number | null = null;
  private practice: PracticeState = { kind: "none" };
  private readonly targets: PracticeTarget[];
  private readonly clubOrder: string[];
  private readonly L: Translate;
  private readonly onDelete: (index: number) => void;

  constructor(host: HTMLElement, targets: PracticeTarget[], clubOrder: string[], L: Translate, onDelete: (index: number) => void) {
    ensureStyle();
    this.targets = targets;
    this.clubOrder = clubOrder;
    this.L = L;
    this.onDelete = onDelete;
    this.toggleButton = document.createElement("button");
    this.toggleButton.type = "button";
    this.toggleButton.className = "dra-toggle";
    this.toggleButton.onclick = () => this.toggle();
    this.panel = document.createElement("div");
    this.panel.className = "dra-panel";
    this.tabsEl = document.createElement("div");
    this.tabsEl.className = "dra-tabs";
    this.body = document.createElement("div");
    this.body.className = "dra-body";
    this.panel.append(this.tabsEl, this.body);
    host.appendChild(this.panel);
    this.panel.addEventListener("pointerdown", (e) => e.stopPropagation());
    this.panel.addEventListener("click", (e) => this.onClick(e));
    this.refresh();
  }

  get isOpen(): boolean {
    return this.panel.classList.contains("open");
  }

  toggle(force?: boolean): void {
    const open = force ?? !this.isOpen;
    this.panel.classList.toggle("open", open);
    this.toggleButton.classList.toggle("on", open);
    if (open) this.render();
  }

  /** Current practice target (so the range can point the player at it), if a game is running. */
  currentTarget(): PracticeTarget | null {
    if (this.practice.kind === "ctp") return this.practice.target;
    if (this.practice.kind === "combine" && !this.practice.done) return this.combineTarget(this.practice.step);
    return null;
  }

  private combineSequence(): (PracticeTarget | null)[] {
    // approach targets from short to long, then the long drive (null)
    const approach = this.targets.filter((t) => t.distanceM >= 50 && t.distanceM <= 180);
    return [...approach, null];
  }
  private combineTarget(step: number): PracticeTarget | null {
    const seq = this.combineSequence();
    return seq[Math.min(seq.length - 1, Math.floor(step / COMBINE_SHOTS_PER_TARGET))];
  }
  private combineTotalShots(): number {
    return this.combineSequence().length * COMBINE_SHOTS_PER_TARGET;
  }

  setShots(shots: AnalyticsShot[], colors: Map<number, string>): void {
    this.shots = shots;
    this.colors = colors;
    if (this.selected !== null && !shots.some((s) => s.index === this.selected)) this.selected = null;
    if (this.isOpen) this.render();
  }

  /**
   * Score a finished shot for the running practice game. Mutates the shot (target, miss, score)
   * and returns a short call-out for the range HUD, or null when no game is running.
   */
  scoreShot(shot: AnalyticsShot, landing: { x: number; z: number }): { sv: string; en: string } | null {
    const p = this.practice;
    if (p.kind === "combine" && !p.done) {
      const target = this.combineTarget(p.step);
      let score: number;
      let label: string;
      let missM: number;
      if (target) {
        missM = Math.hypot(landing.x - target.x, landing.z - target.z);
        score = combineScore(missM, target.distanceM);
        label = target.label;
      } else {
        missM = Math.abs(shot.offlineM);
        score = longDriveScore(shot.carryM, shot.offlineM);
        label = "Long drive";
      }
      shot.targetLabel = label;
      shot.targetMissM = missM;
      shot.score = score;
      p.scores.push({ label, score, missM });
      p.step += 1;
      if (p.step >= this.combineTotalShots()) p.done = true;
      const avg = Math.round(p.scores.reduce((a, s) => a + s.score, 0) / p.scores.length);
      return p.done
        ? { sv: `Combine klar! Totalpoäng ${avg} / 100`, en: `Combine complete! Total score ${avg} / 100` }
        : { sv: `${label}: ${score} poäng (snitt ${avg})`, en: `${label}: ${score} pts (avg ${avg})` };
    }
    if (p.kind === "ctp") {
      const missM = Math.hypot(landing.x - p.target.x, landing.z - p.target.z);
      shot.targetLabel = p.target.label;
      shot.targetMissM = missM;
      p.best.push({ index: shot.index, missM });
      p.best.sort((a, b) => a.missM - b.missM);
      const rank = p.best.findIndex((b) => b.index === shot.index) + 1;
      return rank === 1 && p.best.length > 1
        ? { sv: `Ny ledare! ${missM.toFixed(1)} m från ${p.target.label}`, en: `New leader! ${missM.toFixed(1)} m from ${p.target.label}` }
        : { sv: `${missM.toFixed(1)} m från ${p.target.label} (plats ${rank})`, en: `${missM.toFixed(1)} m from ${p.target.label} (rank ${rank})` };
    }
    return null;
  }

  refresh(): void {
    this.toggleButton.textContent = "📊 " + this.L("Analys", "Analysis");
    this.render();
  }

  private onClick(e: MouseEvent): void {
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-a]");
    if (!el) return;
    const a = el.dataset.a;
    const v = el.dataset.v ?? "";
    if (a === "tab") this.tab = v as Tab;
    else if (a === "unit") this.unit = this.unit === "m" ? "yd" : "m";
    else if (a === "sel") {
      this.selected = Number(v);
      this.tab = "data";
    } else if (a === "del") {
      e.stopPropagation();
      this.onDelete(Number(v));
      return;
    } else if (a === "csv") this.exportCsv();
    else if (a === "combine") this.practice = { kind: "combine", step: 0, scores: [], done: false };
    else if (a === "ctp") {
      const t = this.targets.find((x) => x.label === v);
      if (t) this.practice = { kind: "ctp", target: t, best: [] };
    } else if (a === "stop") this.practice = { kind: "none" };
    this.render();
  }

  private exportCsv(): void {
    if (typeof document === "undefined" || !this.shots.length) return;
    const blob = new Blob([shotsToCsv(this.shots, this.unit)], { type: "text/csv" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "swingworld-range-" + new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-") + ".csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  private d(m: number, digits = 1): string {
    return formatDistance(m, this.unit, digits);
  }

  private render(): void {
    const L = this.L;
    const tabs: [Tab, string][] = [
      ["data", L("Slagdata", "Shot data")],
      ["list", L("Slaglista", "Shot list")],
      ["clubs", L("Klubbor", "Clubs")],
      ["practice", L("Träning", "Practice")],
    ];
    this.tabsEl.innerHTML =
      tabs.map(([id, label]) => `<button type="button" class="dra-tab${this.tab === id ? " on" : ""}" data-a="tab" data-v="${id}">${label}</button>`).join("") +
      `<span class="dra-spacer"></span><button type="button" class="dra-mini" data-a="unit">${this.unit === "m" ? L("meter", "metres") : "yards"}</button>` +
      `<button type="button" class="dra-mini" data-a="csv">CSV ⬇</button>`;
    if (this.tab === "data") this.body.innerHTML = this.renderData();
    else if (this.tab === "list") this.body.innerHTML = this.renderList();
    else if (this.tab === "clubs") this.body.innerHTML = this.renderClubs();
    else this.body.innerHTML = this.renderPractice();
  }

  private renderData(): string {
    const L = this.L;
    const shot = this.shots.find((s) => s.index === this.selected) ?? this.shots[this.shots.length - 1];
    if (!shot) return `<div class="dra-empty">${L("Slå ett slag så visas all slagdata här.", "Hit a shot to see the full shot data here.")}</div>`;
    const u = this.unit;
    const cs = clubSpeedMph(shot);
    const smash = smashFactor(shot);
    const shape = classifyShotShape(shot);
    const ftp = faceToPathDeg(shot);
    const side = (m: number): string => (Math.abs(m) < 0.15 ? "0.0" : this.d(Math.abs(m)) + (m < 0 ? " L" : " R"));
    const deg = (v: number): string => (Math.abs(v) < 0.05 ? "0.0" : Math.abs(v).toFixed(1) + (v < 0 ? " L" : " R"));
    const est = (flag: boolean): string => (flag ? ` <span class="u">(${L("beräknad", "est.")})</span>` : "");
    const tile = (label: string, value: string, unit = "", cls = ""): string => `<div class="dra-tile ${cls}"><div class="l">${label}</div><div class="v">${value} <span class="u">${unit}</span></div></div>`;
    const tiles = [
      tile("Carry", this.d(shot.carryM), u),
      tile("Total", this.d(shot.totalM), u),
      tile(L("Sida", "Side"), side(shot.offlineM), u),
      tile(L("Kurva", "Curve"), side(curveM(shot)), u),
      tile(L("Bollfart", "Ball speed"), (shot.ballSpeedMs * MS_TO_MPH).toFixed(1), "mph"),
      tile(L("Klubbfart", "Club speed"), cs.mph.toFixed(1) + est(cs.estimated), "mph"),
      tile("Smash", smash.value.toFixed(2) + est(smash.estimated)),
      tile(L("Utgångsvinkel", "Launch angle"), shot.launchDeg.toFixed(1), "°"),
      tile(L("Startriktning", "Launch dir."), deg(shot.launchDirDeg), "°"),
      tile("Backspin", String(Math.round(shot.backspinRpm)), "rpm"),
      tile(L("Spinnaxel", "Spin axis"), deg(spinAxisDeg(shot.backspinRpm, shot.sidespinRpm)), "°"),
      tile(L("Totalspinn", "Total spin"), String(Math.round(totalSpinRpm(shot.backspinRpm, shot.sidespinRpm))), "rpm"),
      tile(L("Maxhöjd", "Apex"), this.d(shot.peakHeightM), u),
      tile(L("Landningsvinkel", "Descent"), shot.descentDeg.toFixed(0), "°"),
      tile(L("Hängtid", "Hang time"), shot.hangTimeS.toFixed(1), "s"),
      tile(L("Klubbana", "Club path"), shot.clubPathDeg === undefined ? "—" : deg(shot.clubPathDeg), shot.clubPathDeg === undefined ? "" : "°"),
      tile(L("Bladvinkel", "Face angle"), shot.faceAngleDeg === undefined ? "—" : deg(shot.faceAngleDeg), shot.faceAngleDeg === undefined ? "" : "°"),
      tile("Face to path", ftp === null ? "—" : deg(ftp), ftp === null ? "" : "°"),
    ];
    if (shot.score !== undefined) tiles.push(tile(L("Poäng", "Score"), String(shot.score), "/ 100"));
    if (shot.targetMissM !== undefined) tiles.push(tile(L("Från mål", "From target") + " " + (shot.targetLabel ?? ""), this.d(shot.targetMissM), u));
    const clubNote = shot.clubPathDeg === undefined ? `<div class="dra-note" style="margin-top:8px">${L("Klubbana och bladvinkel visas när launch monitorn skickar klubbdata.", "Club path and face angle appear when the launch monitor sends club data.")}</div>` : "";
    return (
      `<div class="dra-head"><span class="dra-dot" style="background:${this.colors.get(shot.index) ?? "#38bdf8"}"></span>${L("Slag", "Shot")} ${shot.index} · ${shot.club}<span class="dra-shape">${L(shape.sv, shape.en)}</span></div>` +
      `<div class="dra-grid">${tiles.join("")}</div>${clubNote}`
    );
  }

  private renderList(): string {
    const L = this.L;
    if (!this.shots.length) return `<div class="dra-empty">${L("Inga slag ännu.", "No shots yet.")}</div>`;
    const u = this.unit;
    const rows = [...this.shots]
      .reverse()
      .map((s) => {
        const shape = classifyShotShape(s);
        return (
          `<tr class="${s.index === this.selected ? "sel" : ""}" data-a="sel" data-v="${s.index}"><td><span class="dra-dot" style="background:${this.colors.get(s.index) ?? "#38bdf8"}"></span>${s.index}</td><td>${s.club}</td>` +
          `<td>${this.d(s.carryM)}</td><td>${this.d(s.totalM)}</td><td>${Math.abs(s.offlineM) < 0.15 ? "0" : this.d(Math.abs(s.offlineM)) + (s.offlineM < 0 ? "L" : "R")}</td>` +
          `<td>${(s.ballSpeedMs * MS_TO_MPH).toFixed(0)}</td><td>${s.launchDeg.toFixed(1)}</td><td>${Math.round(s.backspinRpm)}</td><td>${this.d(s.peakHeightM, 0)}</td>` +
          `<td>${L(shape.sv, shape.en)}</td><td>${s.score ?? ""}</td><td><button type="button" class="dra-del" data-a="del" data-v="${s.index}" title="${L("Ta bort slaget", "Delete shot")}">×</button></td></tr>`
        );
      })
      .join("");
    return (
      `<table class="dra-table"><thead><tr><th>#</th><th>${L("Klubba", "Club")}</th><th>Carry ${u}</th><th>Total</th><th>${L("Sida", "Side")}</th><th>mph</th><th>${L("Vinkel", "Launch")}°</th><th>Spin</th><th>${L("Höjd", "Apex")}</th><th>${L("Form", "Shape")}</th><th>${L("Poäng", "Pts")}</th><th></th></tr></thead>` +
      `<tbody>${rows}</tbody></table>`
    );
  }

  private renderClubs(): string {
    const L = this.L;
    const sums = summariseClubs(this.shots, this.clubOrder);
    if (!sums.length) return `<div class="dra-empty">${L("Slå några slag per klubba för att se dina längder.", "Hit a few shots per club to map your distances.")}</div>`;
    const u = this.unit;
    const max = Math.max(...sums.map((s) => s.maxCarryM), 50) * 1.05;
    const rows = sums
      .map((s) => {
        const left = (s.minCarryM / max) * 100;
        const width = Math.max(1.5, ((s.maxCarryM - s.minCarryM) / max) * 100);
        return (
          `<tr><td><b>${s.club}</b></td><td>${s.count}</td><td><b>${this.d(s.avgCarryM)}</b></td><td>${this.d(s.avgTotalM)}</td><td>±${this.d(s.sdCarryM)}</td><td>±${this.d(s.sdOfflineM)}</td>` +
          `<td>${(s.avgBallSpeedMs * MS_TO_MPH).toFixed(0)}</td><td>${s.avgLaunchDeg.toFixed(1)}</td><td>${Math.round(s.avgBackspinRpm)}</td>` +
          `<td><div class="dra-bar"><i style="left:${left.toFixed(1)}%;width:${width.toFixed(1)}%"></i><b style="left:${((s.avgCarryM / max) * 100).toFixed(1)}%"></b></div></td></tr>`
        );
      })
      .join("");
    return (
      `<table class="dra-table"><thead><tr><th>${L("Klubba", "Club")}</th><th>${L("Slag", "Shots")}</th><th>Carry ${u}</th><th>Total</th><th>${L("Längd ±", "Depth ±")}</th><th>${L("Sida ±", "Side ±")}</th><th>mph</th><th>${L("Vinkel", "Launch")}°</th><th>Spin</th><th>${L("Carry-spann", "Carry range")}</th></tr></thead><tbody>${rows}</tbody></table>` +
      `<div class="dra-note" style="margin-top:8px">${L("Stapeln visar kortaste till längsta carry, strecket är snittet.", "The bar spans shortest to longest carry; the tick marks the average.")}</div>`
    );
  }

  private renderPractice(): string {
    const L = this.L;
    const p = this.practice;
    if (p.kind === "combine") {
      const total = this.combineTotalShots();
      const avg = p.scores.length ? Math.round(p.scores.reduce((a, s) => a + s.score, 0) / p.scores.length) : 0;
      const target = this.combineTarget(p.step);
      const rows = p.scores.map((s, i) => `<tr><td>${i + 1}</td><td>${s.label}</td><td>${this.d(s.missM)} ${this.unit}</td><td><b>${s.score}</b></td></tr>`).join("");
      const now = p.done
        ? `<div class="dra-big">${avg} <span class="dra-note">/ 100</span></div><div class="dra-note">${L("Combine klar. Starta om för att slå ditt resultat.", "Combine complete. Restart to beat your score.")}</div>`
        : `<div class="dra-row"><div><div class="dra-note">${L("Sikta på", "Aim at")}</div><div class="dra-big">${target ? target.label : L("Long drive", "Long drive")}</div></div>` +
          `<div><div class="dra-note">${L("Slag", "Shot")}</div><div class="dra-big">${p.step + 1}<span class="dra-note"> / ${total}</span></div></div>` +
          `<div><div class="dra-note">${L("Snitt", "Average")}</div><div class="dra-big">${avg}</div></div></div>` +
          `<div class="dra-note">${target ? L("Poäng efter avstånd till flaggan, 100 = i hål.", "Scored by distance to the pin, 100 = holed.") : L("Längsta carry inom 36 m bredd räknas.", "Longest carry inside a 36 m wide grid counts.")}</div>`;
      return (
        `<div class="dra-practice">${now}<div class="dra-row"><button type="button" class="dra-mini" data-a="combine">${L("Starta om", "Restart")}</button><button type="button" class="dra-mini" data-a="stop">${L("Avsluta", "Stop")}</button></div>` +
        (rows ? `<table class="dra-table"><thead><tr><th>#</th><th>${L("Mål", "Target")}</th><th>${L("Miss", "Miss")}</th><th>${L("Poäng", "Score")}</th></tr></thead><tbody>${rows}</tbody></table>` : "") +
        `</div>`
      );
    }
    if (p.kind === "ctp") {
      const rows = p.best
        .slice(0, 8)
        .map((b, i) => `<tr data-a="sel" data-v="${b.index}"><td>${i + 1}</td><td>${L("Slag", "Shot")} ${b.index}</td><td><b>${this.d(b.missM)} ${this.unit}</b></td></tr>`)
        .join("");
      return (
        `<div class="dra-practice"><div class="dra-row"><div><div class="dra-note">${L("Närmast flaggan", "Closest to the pin")}</div><div class="dra-big">${p.target.label}</div></div>` +
        `<div><div class="dra-note">${L("Bästa", "Best")}</div><div class="dra-big">${p.best.length ? this.d(p.best[0].missM) + " " + this.unit : "—"}</div></div></div>` +
        `<div class="dra-row"><button type="button" class="dra-mini" data-a="stop">${L("Avsluta", "Stop")}</button></div>` +
        (rows ? `<table class="dra-table"><thead><tr><th>#</th><th></th><th>${L("Från flaggan", "From pin")}</th></tr></thead><tbody>${rows}</tbody></table>` : `<div class="dra-note">${L("Slå mot flaggan – varje slag rankas.", "Hit at the pin – every shot is ranked.")}</div>`) +
        `</div>`
      );
    }
    const pins = this.targets.map((t) => `<button type="button" class="dra-mini" data-a="ctp" data-v="${t.label}">${t.label}</button>`).join("");
    return (
      `<div class="dra-practice"><div><b>Combine-test</b><div class="dra-note">${L(
        "Två slag mot varje flagga från kort till lång och två long drives. Varje slag ger 0–100 poäng.",
        "Two shots at every pin from short to long plus two long drives. Every shot scores 0–100.",
      )}</div></div><div class="dra-row"><button type="button" class="dra-tab on" data-a="combine">${L("Starta Combine", "Start Combine")}</button></div>` +
      `<div style="margin-top:6px"><b>${L("Närmast flaggan", "Closest to the pin")}</b><div class="dra-note">${L("Välj en flagga och tävla om att komma närmast.", "Pick a pin and compete to get closest.")}</div></div><div class="dra-row">${pins}</div></div>`
    );
  }

  dispose(): void {
    this.panel.remove();
    this.toggleButton.remove();
  }
}
