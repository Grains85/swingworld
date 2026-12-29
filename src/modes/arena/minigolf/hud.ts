// What is written over the minigolf course: the hole's plate, the card, the calls and the results.
import { L, getLocale } from "../../../i18n/index";
import { HOLES } from "./holes";
import { parText, toPar, total, type Round } from "./round";
import type { Hole } from "./physics";
import type { CourseId } from "./sunshine";

export type HudPlayer = { name: string; color: string; level: string };

const CSS = `
.mg-hud { position: fixed; inset: 0; z-index: 11; pointer-events: none; font-family: inherit; color: #fff; --mg: clamp(8.5px, 0.92vw, 18px); }
.mg-plate { position: absolute; left: calc(var(--mg) * 1.4); bottom: calc(var(--mg) * 1.4); width: calc(var(--mg) * 35); border-radius: calc(var(--mg) * 0.9); overflow: hidden;
  background: linear-gradient(180deg, rgba(20, 44, 34, 0.93), rgba(10, 24, 20, 0.95)); box-shadow: 0 calc(var(--mg) * 0.5) calc(var(--mg) * 2) rgba(0, 0, 0, 0.42), inset 0 0 0 1px rgba(255, 233, 176, 0.3); }
.mg-courses { display: flex; gap: calc(var(--mg) * 0.4); padding: calc(var(--mg) * 0.5) calc(var(--mg) * 1) 0; }
.mg-courses button { all: unset; pointer-events: auto; cursor: pointer; flex: 1; text-align: center; padding: calc(var(--mg) * 0.5) 0; border-radius: 0.45em; font-size: calc(var(--mg) * 1.3); font-weight: 900; color: #fff; background: rgba(255, 255, 255, 0.16); box-shadow: inset 0 0 0 1px rgba(255,255,255,.35); }
.mg-courses button.now { background: #ffc93f; color: #3a1d06; }
.mg-top { display: flex; align-items: center; gap: calc(var(--mg) * 0.9); padding: calc(var(--mg) * 0.8) calc(var(--mg) * 1); }
.mg-no { flex: none; width: calc(var(--mg) * 3.5); height: calc(var(--mg) * 3.5); display: grid; place-items: center; border-radius: 50%; font-size: calc(var(--mg) * 2.1); font-weight: 900; color: #3a1d06;
  background: radial-gradient(circle at 35% 28%, #fff4c4, #ffc93f 60%, #ee9d1c); box-shadow: 0 2px 8px rgba(0, 0, 0, 0.4); }
.mg-name { flex: 1; min-width: 0; font-size: calc(var(--mg) * 1.7); font-weight: 900; line-height: 1.12; }
.mg-par { flex: none; text-align: center; font-size: calc(var(--mg) * 0.85); font-weight: 800; letter-spacing: 0.12em; color: #ffe1a0; }
.mg-par b { display: block; font-size: calc(var(--mg) * 1.9); letter-spacing: 0; line-height: 1; color: #fff; }
.mg-dist { flex: none; padding: calc(var(--mg) * 0.32) calc(var(--mg) * 0.72); border-radius: calc(var(--mg) * 0.55); background: rgba(255, 255, 255, 0.09); text-align: center; font-size: calc(var(--mg) * 0.78); font-weight: 800; letter-spacing: 0.08em; color: #bfe6cc; }
.mg-dist b { display: block; font-size: calc(var(--mg) * 1.45); letter-spacing: 0; line-height: 1.05; color: #fff; font-variant-numeric: tabular-nums; }
.mg-card { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: calc(var(--mg) * 1.05); font-variant-numeric: tabular-nums; }
.mg-card th, .mg-card td { padding: calc(var(--mg) * 0.36) 0; text-align: center; font-weight: 700; }
.mg-card thead th { color: #a9cbb4; font-size: calc(var(--mg) * 0.95); background: rgba(255, 255, 255, 0.06); }
.mg-card th:first-child { width: calc(var(--mg) * 11.6); padding-left: calc(var(--mg) * 1); text-align: left; }
.mg-who { display: flex; align-items: center; }
.mg-who b { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 700; }
.mg-who > :not(b) { flex: none; }
.mg-card th:last-child, .mg-card td:last-child { width: calc(var(--mg) * 6); padding-right: calc(var(--mg) * 0.5); font-weight: 900; white-space: nowrap; }
.mg-card thead button { all: unset; pointer-events: auto; cursor: pointer; width: 1.7em; line-height: 1.7em; border-radius: 50%; }
.mg-card thead button:hover { background: rgba(255, 255, 255, 0.2); color: #fff; }
.mg-card thead .now button { background: #ffc93f; color: #3a1d06; }
.mg-card tbody tr { border-top: 1px solid rgba(255, 255, 255, 0.08); }
.mg-card tbody tr.on { background: rgba(255, 201, 63, 0.17); }
.mg-card td.live { color: #ffe1a0; }
.mg-card td span { display: inline-block; min-width: 1.6em; line-height: 1.6em; border-radius: 0.25em; }
.mg-card td .ace { border-radius: 50%; background: #ffc93f; color: #3a1d06; }
.mg-card td .under { border-radius: 50%; box-shadow: inset 0 0 0 2px #6fe08a; }
.mg-card td .over { box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.3); }
.mg-dot { display: inline-block; width: 0.7em; height: 0.7em; margin-right: 0.45em; border-radius: 50%; box-shadow: 0 0 0 1.5px rgba(255, 255, 255, 0.6); }
.mg-lvl { all: unset; pointer-events: auto; cursor: pointer; margin-left: 0.5em; padding: 0.05em 0.5em; border-radius: 0.8em; font-size: 0.72em; font-weight: 800; color: #cfe6d6; background: rgba(255, 255, 255, 0.12); }
.mg-lvl:hover { background: rgba(255, 255, 255, 0.28); color: #fff; }
.mg-call { position: absolute; left: 50%; top: 25%; translate: -50% -50%; text-align: center; white-space: nowrap; font-size: calc(var(--mg) * 6.2); font-weight: 900; line-height: 1; opacity: 0;
  color: #fff; -webkit-text-stroke: calc(var(--mg) * 0.85) #17402c; paint-order: stroke fill; filter: drop-shadow(0 calc(var(--mg) * 0.35) 0 rgba(8, 28, 18, 0.55)); }
.mg-call small { display: block; margin-top: calc(var(--mg) * 0.7); font-size: 0.36em; font-weight: 800; -webkit-text-stroke-width: calc(var(--mg) * 0.5); }
.mg-call.great { color: #ffd84f; -webkit-text-stroke-color: #6a2a05; }
.mg-call.miss { color: #ffe3da; -webkit-text-stroke-color: #7a2418; }
.mg-call.show { animation: mg-call 1.9s cubic-bezier(0.2, 1.2, 0.3, 1) both; }
@keyframes mg-call { 0% { opacity: 0; scale: 0.5; } 12% { opacity: 1; scale: 1.08; } 20% { scale: 1; } 82% { opacity: 1; } 100% { opacity: 0; transform: translateY(-14%); } }
.mg-result { position: absolute; left: 50%; top: 44%; translate: -50% -50%; min-width: calc(var(--mg) * 34); padding: calc(var(--mg) * 2) calc(var(--mg) * 2.6); box-sizing: border-box; text-align: center; border-radius: calc(var(--mg) * 1.5); visibility: hidden; opacity: 0;
  background: linear-gradient(180deg, rgba(27, 62, 46, 0.97), rgba(11, 28, 23, 0.98)); box-shadow: 0 calc(var(--mg) * 1) calc(var(--mg) * 4) rgba(0, 0, 0, 0.55), inset 0 0 0 calc(var(--mg) * 0.18) #ffc93f; }
.mg-result.show { visibility: visible; opacity: 1; animation: mg-in 0.5s cubic-bezier(0.2, 1.3, 0.3, 1) both; }
@keyframes mg-in { 0% { opacity: 0; scale: 0.7; } }
.mg-result h2 { margin: 0 0 calc(var(--mg) * 1.1); font-size: calc(var(--mg) * 3.2); font-weight: 900; color: #ffe08a; }
.mg-rank { display: flex; align-items: center; gap: calc(var(--mg) * 1); padding: calc(var(--mg) * 0.6) calc(var(--mg) * 1); font-size: calc(var(--mg) * 1.9); font-weight: 800; border-radius: calc(var(--mg) * 0.6); }
.mg-rank.win { background: rgba(255, 201, 63, 0.18); }
.mg-rank b { flex: 1; text-align: left; }
.mg-rank i { min-width: 2.4em; font-style: normal; text-align: right; font-weight: 700; color: #cfe6d6; }
.mg-rank strong { min-width: 1.6em; text-align: right; font-size: 1.35em; font-weight: 900; }
.mg-result p { margin: calc(var(--mg) * 1.2) 0 0; font-size: calc(var(--mg) * 1.5); font-weight: 800; color: #ffe1a0; }
.mg-actions { display: flex; gap: calc(var(--mg) * 0.8); margin-top: calc(var(--mg) * 1.4); }
.mg-actions button { all: unset; box-sizing: border-box; flex: 1; pointer-events: auto; cursor: pointer; text-align: center; padding: calc(var(--mg) * 0.9) calc(var(--mg) * 1.1); border-radius: calc(var(--mg) * 0.7); background: #fff; color: #123a2c; font-size: calc(var(--mg) * 1.55); font-weight: 900; white-space: nowrap; }
.mg-actions button small { display: block; font-size: 0.7em; font-weight: 700; margin-top: 0.2em; }
.mg-actions button[data-result="again"] { background: #ffc93f; color: #3a1d06; }
.mg-actions button:hover, .mg-actions button:focus-visible { outline: 3px solid #fff; outline-offset: 2px; filter: brightness(1.08); }
/* the course keeps its own card and turns: the shared frame's list and banner stand back */
[data-mode="mini-golf"] .gf-players, [data-mode="mini-golf"] .gf-turn { display: none; }
[data-theme="arena"][data-mode="mini-golf"] .hint { top: 14px; bottom: auto; padding: 9px 22px; border-radius: 999px; font-size: clamp(14px, 1.35vw, 26px); font-weight: 800; max-width: 50vw; }
[data-theme="arena"][data-mode="mini-golf"] .hint:empty { display: none; }
body:has([data-mode="mini-golf"]) .sw-card { left: auto; right: 16px; bottom: 24px; transform: translateY(10px); }
body:has([data-mode="mini-golf"]) .sw-banner { left: auto; right: 16px; top: auto; bottom: 84px; max-width: min(29vw, 420px); transform: translateY(10px); }
body:has([data-mode="mini-golf"]) .sw-banner.show { transform: none; }
body:has([data-mode="mini-golf"]) .sw-card.show { transform: none; }
`;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);

export class MiniGolfHud {
  readonly root = document.createElement("div");
  private style = document.createElement("style");
  private plate: HTMLElement;
  private callEl: HTMLElement;
  private result: HTMLElement;
  holes: readonly Hole[] = HOLES;
  course: CourseId = "classic";

  constructor(hooks: { onHole: (i: number) => void; onLevel: (seat: number) => void; onCourse: (c: CourseId) => void; onAgain: () => void }) {
    this.style.textContent = CSS;
    this.root.className = "mg-hud";
    this.root.innerHTML = '<div class="mg-plate"></div><div class="mg-call"></div><div class="mg-result"></div>';
    [this.plate, this.callEl, this.result] = Array.from(this.root.children) as HTMLElement[];
    this.plate.addEventListener("click", (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>("button");
      if (!el) return;
      e.stopPropagation();
      if (el.dataset.hole) hooks.onHole(Number(el.dataset.hole));
      if (el.dataset.level) hooks.onLevel(Number(el.dataset.level));
      if (el.dataset.course) hooks.onCourse(el.dataset.course === "sunshine" ? "sunshine" : "classic");
    });
    for (const type of ["pointerdown", "pointerup", "mousedown", "mouseup"]) this.result.addEventListener(type, (e) => e.stopPropagation());
    this.result.addEventListener("click", (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>("button");
      e.stopPropagation();
      if (!el || !this.result.classList.contains("show")) return;
      if (el.dataset.result === "again") hooks.onAgain();
      if (el.dataset.result === "switch") hooks.onCourse(this.course === "sunshine" ? "classic" : "sunshine");
    });
  }

  mount(): void {
    document.head.append(this.style);
    document.body.append(this.root);
  }

  dispose(): void {
    this.root.remove();
    this.style.remove();
  }

  render(round: Round, players: HudPlayer[], distM?: number): void {
    const holes = this.holes;
    const hole = holes[round.hole];
    const sv = getLocale() === "sv" ? 0 : 1;
    const pars = holes.map((h) => h.par);
    const lines = players
      .map((p, i) => {
        const cells = holes.map((h, k) => {
          const s = round.card[i][k];
          if (k === round.hole && !round.seats[i].done) return `<td class="live">${round.seats[i].strokes || "·"}</td>`;
          return s ? `<td><span class="${s === 1 ? "ace" : s < h.par ? "under" : s > h.par ? "over" : ""}">${s}</span></td>` : "<td></td>";
        }).join("");
        const played = round.card[i].some((s) => s > 0);
        return `<tr class="${players.length > 1 && i === round.active ? "on" : ""}"><th><div class="mg-who"><span class="mg-dot" style="background:${p.color}"></span><b>${esc(p.name)}</b><button class="mg-lvl" type="button" data-level="${i}" title="${L("Byt svårighetsnivå", "Change level")}">${p.level}</button></div></th>${cells}<td>${played ? total(round.card[i]) + " (" + parText(toPar(round.card[i], pars)) + ")" : "–"}</td></tr>`;
      })
      .join("");
    const distHtml = distM !== undefined ? `<div class="mg-dist">${L("KVAR", "LEFT")}<b>${distM.toFixed(1)} m</b></div>` : "";
    const tab = (id: CourseId, label: string) => `<button type="button" data-course="${id}" class="${this.course === id ? "now" : ""}">${label}</button>`;
    this.plate.innerHTML =
      `<div class="mg-courses">${tab("classic", L("Klassiska banan", "Classic course"))}${tab("sunshine", L("Solskensparken", "Sunshine Park"))}</div>` +
      `<div class="mg-top"><div class="mg-no">${round.hole + 1}</div><div class="mg-name">${hole.name[sv]}</div>${distHtml}<div class="mg-par">PAR<b>${hole.par}</b></div></div>` +
      `<table class="mg-card"><thead><tr><th>${L("Hål", "Hole")}</th>${holes.map((h, i) => `<th class="${i === round.hole ? "now" : ""}"><button type="button" data-hole="${i}" title="${h.name[sv]}">${i + 1}</button></th>`).join("")}<th>${L("Summa", "Total")}</th></tr></thead><tbody>${lines}</tbody></table>`;
  }

  call(text: string, tone: "good" | "great" | "miss" = "good", sub = ""): void {
    this.callEl.textContent = text;
    if (sub) {
      const el = document.createElement("small");
      el.textContent = sub;
      this.callEl.append(el);
    }
    this.callEl.className = "mg-call";
    void this.callEl.offsetWidth;
    this.callEl.className = "mg-call show " + tone;
  }

  showResult(title: string, round: Round, players: HudPlayer[], foot: string): void {
    const pars = this.holes.map((h) => h.par);
    const order = players.map((p, i) => ({ p, s: total(round.card[i]), par: toPar(round.card[i], pars) })).sort((a, b) => a.s - b.s);
    this.result.innerHTML =
      `<h2>${esc(title)}</h2>` +
      order.map((o) => `<div class="mg-rank${players.length > 1 && o.s === order[0].s ? " win" : ""}"><span class="mg-dot" style="background:${o.p.color}"></span><b>${esc(o.p.name)}</b><i>${parText(o.par)}</i><strong>${o.s}</strong></div>`).join("") +
      `<p>${esc(foot)}</p>` +
      '<div class="mg-actions">' +
      '<button type="button" data-result="again">' + L("Börja om", "Start again") + '</button>' +
      '<button type="button" data-result="switch">' + L("Byt bana", "Switch course") + '<small>' + (this.course === "sunshine" ? L("Klassiska banan", "Classic course") : L("Solskensparken", "Sunshine Park")) + '</small></button>' +
      '</div>';
    this.callEl.className = "mg-call";
    this.result.className = "mg-result show";
  }

  hideResult(): void {
    this.result.className = "mg-result";
  }
}
