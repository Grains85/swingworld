// =============================================================================
// Ball Data dock preferences: which launch-monitor metrics are shown, and whether
// Ball Speed / Club Speed read in mph or km/h. Shared by the golf-course dock and the
// mini-game dock, persisted in localStorage.
// ============================================================================

export type BallMetricId =
  | "carry" | "total" | "rawCarry" | "rawTotal" | "offline" | "peak"
  | "ballSpeed" | "launch" | "hla" | "backspin" | "sidespin" | "spinAxis" | "descent"
  | "clubSpeed" | "smash" | "path" | "face" | "faceToPath" | "attack" | "dynamicLoft";

export type BallMetricGroup = "distance" | "ball" | "club";

export type BallMetricDef = {
  id: BallMetricId;
  group: BallMetricGroup;
  sv: string;
  en: string;
  /** On in the clean default subset. */
  byDefault: boolean;
};

export const BALL_METRICS: readonly BallMetricDef[] = [
  { id: "carry", group: "distance", sv: "Carry", en: "Carry", byDefault: true },
  { id: "total", group: "distance", sv: "Total", en: "Total", byDefault: true },
  { id: "rawCarry", group: "distance", sv: "Raw Carry", en: "Raw Carry", byDefault: true },
  { id: "rawTotal", group: "distance", sv: "Raw Total", en: "Raw Total", byDefault: true },
  { id: "offline", group: "distance", sv: "Offline", en: "Offline", byDefault: true },
  { id: "peak", group: "distance", sv: "Högsta höjd", en: "Peak Height", byDefault: true },
  { id: "ballSpeed", group: "ball", sv: "Bollfart", en: "Ball Speed", byDefault: true },
  { id: "launch", group: "ball", sv: "Launch (VLA)", en: "Launch (VLA)", byDefault: true },
  { id: "hla", group: "ball", sv: "Sidlaunch (HLA)", en: "Launch Dir (HLA)", byDefault: true },
  { id: "backspin", group: "ball", sv: "Backspin", en: "Backspin", byDefault: true },
  { id: "sidespin", group: "ball", sv: "Sidospinn", en: "Sidespin", byDefault: true },
  { id: "spinAxis", group: "ball", sv: "Spinnaxel", en: "Spin Axis", byDefault: false },
  { id: "descent", group: "ball", sv: "Landningsvinkel", en: "Descent Angle", byDefault: false },
  { id: "clubSpeed", group: "club", sv: "Klubbfart", en: "Club Speed", byDefault: true },
  { id: "smash", group: "club", sv: "Smash Factor", en: "Smash Factor", byDefault: true },
  { id: "path", group: "club", sv: "Klubbana (Path)", en: "Club Path", byDefault: true },
  { id: "face", group: "club", sv: "Klubblad (Face)", en: "Face Angle", byDefault: true },
  { id: "faceToPath", group: "club", sv: "Face to Path", en: "Face to Path", byDefault: false },
  { id: "attack", group: "club", sv: "Attackvinkel (AoA)", en: "Attack Angle (AoA)", byDefault: true },
  { id: "dynamicLoft", group: "club", sv: "Dynamisk loft", en: "Dynamic Loft", byDefault: false },
];

export const BALL_METRIC_GROUPS: readonly { id: BallMetricGroup; sv: string; en: string }[] = [
  { id: "distance", sv: "Distans", en: "Distance" },
  { id: "ball", sv: "Boll", en: "Ball" },
  { id: "club", sv: "Klubbdata", en: "Club data" },
];

export type SpeedUnit = "mph" | "kmh";

export type BallDataPrefs = {
  speedUnit: SpeedUnit;
  enabled: Record<BallMetricId, boolean>;
  /** Metrics the user switched on himself in the settings (kept across reloads). */
  chosen?: Partial<Record<BallMetricId, boolean>>;
};

const KEY = "swingworld.ballData.v1";
const listeners = new Set<() => void>();

function defaults(): BallDataPrefs {
  const enabled = {} as Record<BallMetricId, boolean>;
  for (const m of BALL_METRICS) enabled[m.id] = m.byDefault;
  return { speedUnit: "mph", enabled };
}

function load(): BallDataPrefs {
  const prefs = defaults();
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem(KEY) : null;
    if (!raw) return prefs;
    const saved = JSON.parse(raw) as Partial<BallDataPrefs>;
    if (saved.speedUnit === "mph" || saved.speedUnit === "kmh") prefs.speedUnit = saved.speedUnit;
    if (saved.chosen && typeof saved.chosen === "object") {
      prefs.chosen = {};
      for (const m of BALL_METRICS) if ((saved.chosen as Record<string, unknown>)[m.id] === true) prefs.chosen[m.id] = true;
    }
    if (saved.enabled && typeof saved.enabled === "object") {
      for (const m of BALL_METRICS) {
        const v = (saved.enabled as Record<string, unknown>)[m.id];
        if (typeof v === "boolean") prefs.enabled[m.id] = v;
      }
    }
  } catch {
    /* private mode or damaged value: defaults */
  }
  return prefs;
}

let current: BallDataPrefs | null = null;

export function getBallDataPrefs(): BallDataPrefs {
  if (!current) current = load();
  return current;
}

function save(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* ignore */
  }
  for (const fn of listeners) fn();
}

export function setSpeedUnit(unit: SpeedUnit): void {
  getBallDataPrefs();
  current!.speedUnit = unit;
  save();
}

export function setBallMetricEnabled(id: BallMetricId, on: boolean): void {
  getBallDataPrefs();
  current!.enabled[id] = on;
  current!.chosen = { ...(current!.chosen ?? {}), [id]: on };
  save();
}

export function resetBallMetrics(): void {
  const unit = getBallDataPrefs().speedUnit;
  current = defaults();
  current.speedUnit = unit;
  save();
}

export function showAllBallMetrics(): void {
  getBallDataPrefs();
  for (const m of BALL_METRICS) current!.enabled[m.id] = true;
  current!.chosen = Object.fromEntries(BALL_METRICS.map((m) => [m.id, true]));
  save();
}

export function onBallDataPrefsChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export const MS_TO_MPH = 2.236936;

/** Speed from m/s in the chosen unit, with its unit label. */
export function formatSpeedMs(ms: number, unit: SpeedUnit = getBallDataPrefs().speedUnit): string {
  return unit === "kmh" ? (ms * 3.6).toFixed(1) + " km/h" : (ms * MS_TO_MPH).toFixed(1) + " mph";
}

/** Speed from mph in the chosen unit, with its unit label. */
export function formatSpeedMph(mph: number, unit: SpeedUnit = getBallDataPrefs().speedUnit): string {
  return unit === "kmh" ? (mph * 1.609344).toFixed(1) + " km/h" : mph.toFixed(1) + " mph";
}

const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);

/** Inner HTML of the settings popover (speed unit + grouped metric checkboxes). */
export function ballDataSettingsHtml(sv: boolean, metrics: readonly BallMetricDef[] = BALL_METRICS): string {
  const p = getBallDataPrefs();
  const unitBtn = (u: SpeedUnit, label: string) =>
    '<button type="button" class="bd-seg-btn' + (p.speedUnit === u ? " active" : "") + '" data-bd-unit="' + u + '" aria-pressed="' + (p.speedUnit === u) + '">' + label + "</button>";
  let html =
    '<div class="bd-set-title">' + (sv ? "BOLLDATA-INSTÄLLNINGAR" : "BALL DATA SETTINGS") + "</div>" +
    '<div class="bd-set-row"><span class="bd-set-lbl">' + (sv ? "Fartenhet" : "Speed unit") + '</span>' +
    '<div class="bd-seg" role="group">' + unitBtn("mph", "mph") + unitBtn("kmh", "km/h") + "</div></div>";
  for (const g of BALL_METRIC_GROUPS) {
    const list = metrics.filter((m) => m.group === g.id);
    if (!list.length) continue;
    html += '<div class="bd-set-group">' + (sv ? g.sv : g.en) + '</div><div class="bd-set-checks">';
    for (const m of list) {
      html +=
        '<label class="bd-check"><input type="checkbox" data-bd-metric="' + m.id + '"' + (p.enabled[m.id] ? " checked" : "") + " /><span>" +
        esc(sv ? m.sv : m.en) + "</span></label>";
    }
    html += "</div>";
  }
  html +=
    '<div class="bd-set-actions"><button type="button" class="bd-act" data-bd-reset>' + (sv ? "Återställ standard" : "Reset default") +
    '</button><button type="button" class="bd-act" data-bd-all>' + (sv ? "Visa alla" : "Show all") + "</button></div>";
  return html;
}

/** Wire the popover's controls once; changes are saved and broadcast to every dock. */
export function wireBallDataSettings(pop: HTMLElement): void {
  for (const ev of ["pointerdown", "mousedown", "click", "touchstart"]) pop.addEventListener(ev, (e) => e.stopPropagation());
  pop.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    const unit = t.closest<HTMLElement>("[data-bd-unit]")?.dataset.bdUnit;
    if (unit === "mph" || unit === "kmh") setSpeedUnit(unit);
    else if (t.closest("[data-bd-reset]")) resetBallMetrics();
    else if (t.closest("[data-bd-all]")) showAllBallMetrics();
  });
  pop.addEventListener("change", (e) => {
    const input = e.target as HTMLInputElement;
    const id = input.dataset?.bdMetric as BallMetricId | undefined;
    if (id) setBallMetricEnabled(id, input.checked);
  });
}

/** Refresh control states in place (keeps checkbox focus). */
export function refreshBallDataSettings(pop: HTMLElement): void {
  const p = getBallDataPrefs();
  pop.querySelectorAll<HTMLElement>("[data-bd-unit]").forEach((b) => {
    const on = b.dataset.bdUnit === p.speedUnit;
    b.classList.toggle("active", on);
    b.setAttribute("aria-pressed", String(on));
  });
  pop.querySelectorAll<HTMLInputElement>("[data-bd-metric]").forEach((c) => {
    c.checked = p.enabled[c.dataset.bdMetric as BallMetricId];
  });
}

export const BALL_DATA_SETTINGS_CSS = [
  ".bd-gear{all:unset;box-sizing:border-box;flex:0 0 auto;width:26px;height:32px;display:flex;align-items:center;justify-content:center;font-size:15px;line-height:1;color:#dbeafe;cursor:pointer;pointer-events:auto;background:rgba(14,23,32,0.92);transition:background 110ms ease,color 110ms ease;}",
  ".bd-gear:hover,.bd-gear.open{background:rgba(30,136,229,0.38);color:#ffffff;}",
  ".bd-gear:focus-visible{outline:2px solid #60a5fa;outline-offset:-2px;}",
  ".bd-settings{position:absolute;top:calc(100% + 6px);right:0;width:300px;max-height:calc(100vh - 120px);overflow-y:auto;box-sizing:border-box;padding:10px 12px 12px;background:rgba(15,23,33,0.97);border:1px solid rgba(147,197,253,0.45);border-radius:4px;box-shadow:0 12px 32px rgba(0,0,0,0.6);color:#f1f5f9;pointer-events:auto;z-index:40;font-family:'Segoe UI','Inter',system-ui,sans-serif;text-align:left;}",
  ".bd-settings[hidden]{display:none !important;}",
  ".bd-set-title{font-size:11px;font-weight:800;letter-spacing:0.08em;color:#93c5fd;margin-bottom:8px;}",
  ".bd-set-row{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;}",
  ".bd-set-lbl{font-size:12.5px;font-weight:700;color:#f8fafc;}",
  ".bd-seg{display:flex;border:1px solid rgba(255,255,255,0.25);border-radius:3px;overflow:hidden;}",
  ".bd-seg-btn{all:unset;box-sizing:border-box;padding:4px 14px;font-size:12.5px;font-weight:800;color:#e2e8f0;cursor:pointer;pointer-events:auto;background:rgba(255,255,255,0.05);}",
  ".bd-seg-btn + .bd-seg-btn{border-left:1px solid rgba(255,255,255,0.25);}",
  ".bd-seg-btn.active{background:#1d8cf8;color:#ffffff;}",
  ".bd-set-group{font-size:10.5px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:#fcd34d;margin:8px 0 4px;border-top:1px solid rgba(255,255,255,0.12);padding-top:6px;}",
  ".bd-set-checks{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:3px 8px;}",
  ".bd-check{display:flex;align-items:center;gap:6px;font-size:12.5px;font-weight:600;color:#f1f5f9;cursor:pointer;pointer-events:auto;min-height:22px;}",
  ".bd-check input{width:15px;height:15px;margin:0;accent-color:#1d8cf8;cursor:pointer;flex:0 0 auto;}",
  ".bd-set-actions{display:flex;gap:6px;margin-top:10px;}",
  ".bd-act{all:unset;box-sizing:border-box;flex:1 1 0;text-align:center;padding:6px 4px;font-size:12px;font-weight:800;color:#ffffff;background:rgba(255,255,255,0.08);border:1px solid rgba(255,255,255,0.22);border-radius:3px;cursor:pointer;pointer-events:auto;}",
  ".bd-act:hover{background:rgba(30,136,229,0.38);border-color:rgba(96,165,250,0.7);}",
].join("\n");

/** Put the popover styles on the page once (the golf HUD also carries them in its own sheet). */
export function ensureBallDataSettingsCss(): void {
  if (typeof document === "undefined" || document.getElementById("bd-settings-style")) return;
  const style = document.createElement("style");
  style.id = "bd-settings-style";
  style.textContent =
    BALL_DATA_SETTINGS_CSS +
    "\n.shot-stats{position:relative;overflow:visible !important;}\n.sw-dock-bar{display:flex;align-items:stretch;width:100%;}\n.sw-dock-bar .sw-dock-head{flex:1 1 auto;width:auto;min-width:0;}\n.shot-stats .bd-settings{top:36px;}";
  document.head.appendChild(style);
}
