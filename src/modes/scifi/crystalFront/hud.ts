// Kristallfronten's panel, in the colours of the expedition: cream, orange and turquoise. A strip at the top,
// the four things one can call for down the left side, and a round chart of the crater at the bottom right.
import { L } from "../../../i18n/index";
import { BUILD_COSTS, type BuildOptionId, type ConquestSim } from "./conquestSim";
import { CRYSTAL_FRONT_BASES, isPlayableGround, lakeDepth, MAP_HALF_SIZE, type BaseId, type Owner } from "./mapLayout";

export type HudPlayMode = "conquest" | "survival";

export type CrystalFrontHudState = {
  playMode: HudPlayMode;
  shards: number;
  glow: number;
  kills: number;
  streak: number;
  lastShotDistM: number | null;
  aimDistM: number;
  /** Distance to the nearest living crab (null: none left). */
  nearestEnemyM?: number | null;
  nestsLeft: number;
  nestsTotal: number;
  heartOwner: Owner;
  controlledBases: BaseId[];
  starArmed: boolean;
  victory: boolean;
  totalShots: number;
  /** Survival: which wave, how much of it is done (0-1), the furthest anybody got here, and what the queen has left (null: she is not here). */
  wave: number;
  waveDone: number;
  bestWave: number;
  queen: number | null;
  playerX: number;
  playerZ: number;
  aimX: number;
  aimZ: number;
};

export type CrystalFrontHudCallbacks = {
  onSwitchMode: (mode: HudPlayMode) => void;
  onBuild: (option: BuildOptionId) => void;
  onMinimapAim: (wx: number, wz: number) => void;
  onRepositionBase: (baseId: BaseId) => void;
};

const INK = "#24313c";
const CREAM = "rgba(255,249,236,0.94)";
const ORANGE = "#f07a1c";
const TEAL = "#0f8f9c";
const PINK = "#d43fa4";
const CARD = "background:" + CREAM + ";color:" + INK + ";box-shadow:0 6px 20px rgba(20,30,40,0.32);pointer-events:auto;";

const ICON_SHARD = '<svg width="15" height="15" viewBox="0 0 16 16" style="vertical-align:-2px"><path d="M8 0 L12 6 L9.5 16 H6.5 L4 6 Z" fill="#e05ac0"/><path d="M8 0 L9 6 L8 16 L6.5 16 L4 6 Z" fill="#ff9be4"/></svg>';
const ICON_GLOW = '<svg width="15" height="15" viewBox="0 0 16 16" style="vertical-align:-2px"><circle cx="8" cy="8" r="7.5" fill="#ffd36a" opacity=".45"/><circle cx="8" cy="8" r="4.4" fill="#ffa51f"/></svg>';

const OPTIONS: { id: BuildOptionId; sv: string; en: string; art: string }[] = [
  { id: "rangers", sv: "Fyra utforskare", en: "Four explorers", art: '<circle cx="16" cy="12" r="8" fill="#bfeefa" stroke="#fff" stroke-width="2"/><circle cx="16" cy="13" r="4.6" fill="#e0a878"/><path d="M6 31 C6 22 26 22 26 31 Z" fill="#f07a1c"/>' },
  { id: "dome", sv: "Skyddskupol", en: "Shelter dome", art: '<path d="M4 25 A12 12 0 0 1 28 25 Z" fill="#fff" stroke="#24313c" stroke-width="1.4"/><path d="M16 13 V25 M9 16 L23 25 M23 16 L9 25" stroke="#b9c4cc" stroke-width="1.2"/><rect x="3" y="24" width="26" height="4" rx="2" fill="#f07a1c"/>' },
  { id: "rover", sv: "Extra rover", en: "Extra rover", art: '<rect x="4" y="13" width="24" height="9" rx="4" fill="#fff" stroke="#24313c" stroke-width="1.4"/><path d="M14 13 L26 6" stroke="#0f8f9c" stroke-width="4" stroke-linecap="round"/><circle cx="8" cy="24" r="4" fill="#24313c"/><circle cx="16" cy="24" r="4" fill="#24313c"/><circle cx="24" cy="24" r="4" fill="#24313c"/>' },
  { id: "star", sv: "Stjärnfall", en: "Shooting star", art: '<path d="M3 5 L18 17" stroke="#ffc65a" stroke-width="4" stroke-linecap="round" opacity=".7"/><path d="M20 9 L22.6 16 L30 16.4 L24.2 21 L26.2 28 L20 24 L13.8 28 L15.8 21 L10 16.4 L17.4 16 Z" fill="#ffa51f" stroke="#fff" stroke-width="1.2"/>' },
];

const BASE_SHORT: Record<BaseId, [string, string]> = {
  south: ["Hem", "Home"], center: ["Kristallen", "Crystal"], west: ["Ormbunkarna", "Ferns"], east: ["Solklippan", "Sun Rock"], north: ["Drottningen", "Queen"],
};

function el(css: string, parent?: HTMLElement): HTMLDivElement {
  const d = document.createElement("div"); d.className = "cf-root";
  d.style.cssText = css;
  parent?.appendChild(d);
  return d;
}

export class CrystalFrontHud {
  private root: HTMLDivElement | null = null;
  private stats: HTMLDivElement | null = null;
  private tabs: Partial<Record<HudPlayMode, HTMLButtonElement>> = {};
  private side: HTMLDivElement | null = null;
  private purse: HTMLDivElement | null = null;
  private buttons: Partial<Record<BuildOptionId, HTMLButtonElement>> = {};
  private distances: HTMLButtonElement | null = null;
  private lastStats = "";
  private lastPurse = "";
  get showDistances(): boolean {
    return this.distances?.getAttribute("aria-pressed") === "true";
  }

  private chart: HTMLDivElement | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private ground: HTMLCanvasElement | null = null;
  private jumps: HTMLDivElement | null = null;
  private toast: HTMLDivElement | null = null;
  private toastTimer = 0;
  private banner: HTMLDivElement | null = null;
  private locale = "";
  private readonly callbacks: CrystalFrontHudCallbacks;

  constructor(callbacks: CrystalFrontHudCallbacks) {
    this.callbacks = callbacks;
  }

  mount(): void {
    if (typeof document === "undefined" || this.root) return;
    const root = el("position:fixed;inset:0;pointer-events:none;z-index:25;font-family:system-ui,-apple-system,sans-serif;");
    root.id = "crystal-front-hud";
    // (a tap on the panel is not a tap on the ground behind it)
    root.addEventListener("pointerdown", (e) => e.stopPropagation());

    const top = el("position:absolute;top:14px;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:16px;border-radius:999px;padding:6px 20px 6px 7px;" + CARD, root);
    for (const mode of ["survival", "conquest"] as const) {
      const b = document.createElement("button");
      b.type = "button";
      b.onclick = () => this.callbacks.onSwitchMode(mode);
      top.appendChild(b);
      this.tabs[mode] = b;
    }
    this.stats = el("display:flex;gap:18px;font-size:14px;font-weight:700;white-space:nowrap;", top);

    this.side = el("position:absolute;top:84px;left:16px;display:flex;flex-direction:column;gap:9px;align-items:flex-start;", root);
    this.purse = el("display:flex;gap:14px;border-radius:999px;padding:7px 16px;font-size:16px;font-weight:800;" + CARD, this.side);
    OPTIONS.forEach((o) => {
      const b = document.createElement("button");
      b.type = "button";
      b.dataset.buildId = o.id;
      b.onclick = () => this.callbacks.onBuild(o.id);
      this.side?.appendChild(b);
      this.buttons[o.id] = b;
    });

    this.chart = el("position:absolute;right:18px;bottom:52px;display:flex;flex-direction:column;align-items:flex-end;gap:8px;", root);
    this.jumps = el("display:flex;flex-direction:column;align-items:flex-end;gap:5px;", this.chart);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 380;
    canvas.style.cssText = "width:190px;height:190px;border-radius:50%;border:5px solid " + CREAM + ";box-shadow:0 6px 20px rgba(20,30,40,0.35);cursor:crosshair;pointer-events:auto;";
    canvas.onclick = (ev) => {
      const r = canvas.getBoundingClientRect();
      const nx = ((ev.clientX - r.left) / r.width) * 2 - 1;
      const nz = ((ev.clientY - r.top) / r.height) * 2 - 1;
      this.callbacks.onMinimapAim(nx * MAP_HALF_SIZE, nz * MAP_HALF_SIZE);
    };
    this.chart.appendChild(canvas);
    this.canvas = canvas;
    const distances = document.createElement("button");
    distances.type = "button";
    distances.setAttribute("aria-pressed", "false");
    distances.style.cssText = "align-self:center;cursor:pointer;border:none;border-radius:22px;padding:8px 18px;font-size:15px;font-weight:800;" + CARD;
    distances.onclick = () => {
      distances.setAttribute("aria-pressed", String(!this.showDistances));
      this.writeDistanceLabel();
    };
    this.chart.appendChild(distances);
    this.distances = distances;

    this.toast = el("position:absolute;top:78px;left:50%;transform:translateX(-50%);padding:9px 22px;border-radius:999px;font-size:16px;font-weight:800;opacity:0;transition:opacity .2s;" + CARD + "pointer-events:none;", root);
    this.banner = el("position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);display:none;flex-direction:column;align-items:center;gap:12px;border-radius:28px;padding:28px 44px;text-align:center;" + CARD, root);

    document.body.appendChild(root);
    this.root = root;
  }

  showToast(message: string, durationSec = 2.4): void {
    if (!this.toast) return;
    this.toast.textContent = message;
    this.toast.style.opacity = "1";
    this.toastTimer = durationSec;
  }

  tickToast(dt: number): void {
    if (this.toastTimer <= 0) return;
    this.toastTimer -= dt;
    if (this.toastTimer <= 0 && this.toast) this.toast.style.opacity = "0";
  }

  /** The words on the buttons, set again when the language changes. */
  private writeDistanceLabel(): void {
    if (!this.distances) return;
    this.distances.textContent = this.showDistances ? L("Dölj avstånd", "Hide distances") : L("Visa avstånd", "Show distances");
  }

  private writeLabels(): void {
    const locale = L("sv", "en");
    if (locale === this.locale) return;
    this.locale = locale;
    this.writeDistanceLabel();
    if (this.jumps) this.jumps.dataset.bases = "";
    OPTIONS.forEach((o, i) => {
      const b = this.buttons[o.id];
      if (!b) return;
      const cost = BUILD_COSTS[o.id];
      b.innerHTML =
        '<svg width="38" height="38" viewBox="0 0 32 32">' + o.art + '</svg><span style="display:flex;flex-direction:column;align-items:flex-start;gap:1px"><b style="font-size:14px">' +
        L(o.sv, o.en) + '</b><span style="font-size:13px;font-weight:700">' + ICON_SHARD + " " + cost.shards + (cost.glow ? "&nbsp; " + ICON_GLOW + " " + cost.glow : "") +
        '</span></span><span style="margin-left:auto;font-size:12px;font-weight:800;color:' + TEAL + '">' + (i + 1) + "</span>";
    });
  }

  render(state: CrystalFrontHudState, sim: ConquestSim): void {
    if (!this.root || !this.stats) return;
    this.writeLabels();
    const conquest = state.playMode === "conquest";
    const names: Record<HudPlayMode, string> = { conquest: L("Expedition", "Expedition"), survival: L("Överlevnad", "Survival") };
    for (const mode of ["survival", "conquest"] as const) {
      const b = this.tabs[mode];
      if (!b) continue;
      b.textContent = names[mode];
      const on = mode === state.playMode;
      b.style.cssText = "border:none;border-radius:999px;padding:7px 15px;margin-right:-10px;font-size:14px;font-weight:800;cursor:pointer;color:" + (on ? "#fff" : INK) + ";background:" + (on ? ORANGE : "transparent") + ";";
    }

    const stat = (label: string, value: string | number, color = INK) => "<span>" + label + ' <b style="color:' + color + ';font-size:16px">' + value + "</b></span>";
    const parts: string[] = [];
    if (conquest) {
      parts.push(stat(L("Bon kvar", "Nests left"), state.nestsLeft, PINK));
      if (this.showDistances) parts.push(stat(L("Mål", "Aim"), Math.round(state.aimDistM) + " m", ORANGE));
      if (this.showDistances && state.nearestEnemyM != null) parts.push(stat(L("Närmaste krabba", "Nearest crab"), Math.round(state.nearestEnemyM) + " m", TEAL));
    } else {
      const queen = state.queen !== null;
      const full = queen ? state.queen! : state.waveDone;
      parts.push(stat(L("Våg", "Wave"), state.wave, PINK));
      parts.push('<span style="display:inline-flex;align-items:center;gap:7px">' + (queen ? L("Drottningen", "The Queen") : "") + '<i style="display:block;width:130px;height:12px;border-radius:9px;background:rgba(36,49,60,.16);overflow:hidden"><i style="display:block;height:100%;border-radius:9px;width:' + Math.round(full * 100) + "%;background:" + (queen ? PINK : TEAL) + '"></i></i></span>');
      if (state.nearestEnemyM != null) parts.push(stat(L("Närmaste krabba", "Nearest crab"), Math.round(state.nearestEnemyM) + " m", TEAL));
      if (state.bestWave > state.wave) parts.push(stat(L("Rekord", "Best"), L("våg ", "wave ") + state.bestWave, ORANGE));
    }
    parts.push(stat(L("Skingrade", "Scattered"), state.kills));
    const stats = parts.join("");
    if (stats !== this.lastStats) this.stats.innerHTML = this.lastStats = stats;

    if (this.side) this.side.style.display = conquest ? "flex" : "none";
    if (this.chart) this.chart.style.display = conquest ? "flex" : "none";
    if (conquest) {
      const purse = "<span>" + ICON_SHARD + " " + Math.floor(state.shards) + "</span><span>" + ICON_GLOW + " " + Math.floor(state.glow) + "</span>";
      if (this.purse && purse !== this.lastPurse) this.purse.innerHTML = this.lastPurse = purse;
      for (const o of OPTIONS) {
        const b = this.buttons[o.id];
        if (!b) continue;
        const cost = BUILD_COSTS[o.id];
        const armed = o.id === "star" && state.starArmed;
        const ok = armed || (state.shards >= cost.shards && state.glow >= cost.glow);
        b.style.cssText = "display:flex;align-items:center;gap:10px;width:186px;border:3px solid " + (armed ? ORANGE : ok ? TEAL : "transparent") + ";border-radius:18px;padding:5px 11px 5px 7px;text-align:left;cursor:pointer;" + CARD + (ok ? "" : "background:#e2e7ec;color:#405160;border-color:#94a2af;");
      }
      this.renderJumps(state);
      this.drawChart(state, sim);
    }

    if (this.banner) {
      const show = state.victory && conquest;
      if (show && this.banner.style.display === "none") {
        this.banner.innerHTML =
          '<div style="font-size:30px;font-weight:900;color:' + ORANGE + '">' + L("Kratern är er!", "The crater is yours!") + '</div><div style="font-size:16px">' +
          L("Slag", "Shots") + " <b>" + state.totalShots + "</b> · " + L("Skingrade krabbor", "Crabs scattered") + " <b>" + state.kills + "</b></div>";
      }
      this.banner.style.display = show ? "flex" : "none";
    }
  }

  /** One button for every place the rover can move to. */
  private renderJumps(state: CrystalFrontHudState): void {
    const key = state.controlledBases.join(",");
    if (!this.jumps || this.jumps.dataset.bases === key) return;
    this.jumps.dataset.bases = key;
    this.jumps.innerHTML = "";
    if (state.controlledBases.length < 2) return;
    for (const id of state.controlledBases) {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = "➜ " + L(...BASE_SHORT[id]);
      b.style.cssText = "border:none;border-radius:999px;padding:6px 14px;font-size:13px;font-weight:800;cursor:pointer;" + CARD;
      b.onclick = () => this.callbacks.onRepositionBase(id);
      this.jumps.appendChild(b);
    }
  }

  /** The chart's ground, painted once from the land itself. */
  private chartGround(): HTMLCanvasElement {
    if (this.ground) return this.ground;
    const c = document.createElement("canvas");
    c.width = c.height = 95;
    const ctx = c.getContext("2d");
    for (let j = 0; ctx && j < 95; j++) {
      for (let i = 0; i < 95; i++) {
        const x = (i / 47 - 1) * MAP_HALF_SIZE;
        const z = (j / 47 - 1) * MAP_HALF_SIZE;
        const mesa = (["south", "north", "west", "east"] as const).some((id) => Math.hypot(x - CRYSTAL_FRONT_BASES[id].x, z - CRYSTAL_FRONT_BASES[id].z) < 25);
        ctx.fillStyle = lakeDepth(x, z) > 0.3 ? "#58c8d6" : !isPlayableGround(x, z) ? "#a5745c" : mesa ? "#c4dc8e" : Math.hypot(x, z) < 24 ? "#d8cfae" : "#8cc26a";
        ctx.fillRect(i, j, 1, 1);
      }
    }
    this.ground = c;
    return c;
  }

  private drawChart(state: CrystalFrontHudState, sim: ConquestSim): void {
    const ctx = this.canvas?.getContext("2d");
    if (!this.canvas || !ctx) return;
    const W = this.canvas.width;
    const at = (v: number) => ((v + MAP_HALF_SIZE) / (MAP_HALF_SIZE * 2)) * W;
    const dot = (x: number, z: number, r: number, color: string) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(at(x), at(z), r, 0, Math.PI * 2);
      ctx.fill();
    };
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.chartGround(), 0, 0, W, W);
    for (const id of state.controlledBases) {
      const b = CRYSTAL_FRONT_BASES[id];
      ctx.strokeStyle = ORANGE;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(at(b.x), at(b.z), 24, 0, Math.PI * 2);
      ctx.stroke();
    }
    dot(0, 0, 11, state.heartOwner === "ours" ? ORANGE : "#fff");
    for (const u of sim.enemies) if (u.alive) dot(u.x, u.z, u.kind === "brute" ? 7 : 3.6, PINK);
    for (const s of sim.structures) {
      if (!s.alive) continue;
      dot(s.x, s.z, s.kind === "thorn" ? 7 : 15, "#fff");
      dot(s.x, s.z, s.kind === "thorn" ? 4.5 : 11, PINK);
    }
    for (const f of sim.friendlies) if (f.alive) dot(f.x, f.z, f.kind === "ranger" ? 4.5 : 8, TEAL);

    // the way the ball will go, and the rover itself as an arrow
    const px = at(state.playerX);
    const py = at(state.playerZ);
    const ax = at(state.aimX);
    const ay = at(state.aimZ);
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(ax, ay);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(ax, ay, 13, 0, Math.PI * 2);
    ctx.stroke();
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(Math.atan2(ax - px, py - ay));
    ctx.beginPath();
    ctx.moveTo(0, -20);
    ctx.lineTo(14, 14);
    ctx.lineTo(0, 7);
    ctx.lineTo(-14, 14);
    ctx.closePath();
    ctx.fillStyle = ORANGE;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.restore();
  }

  dispose(): void {
    this.root?.remove?.();
    this.root = this.stats = this.side = this.purse = this.chart = this.jumps = this.toast = this.banner = null;
    this.canvas = this.ground = null;
    this.distances = null;
    this.lastStats = this.lastPurse = "";
    this.tabs = {};
    this.buttons = {};
    this.locale = "";
  }
}
