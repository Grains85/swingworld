import { netStrokes, stablefordPoints } from "../modes/fantasy/fantasyMultiplayer";
import { L } from "../i18n/index";
import type { FantasyHoleMeta } from "../modes/fantasy/fantasyHud";
import type { FantasySession } from "../modes/fantasy/fantasyMultiplayer";

const STYLE_ID = "swingworld-pga-scorecard-style";
const SCORECARD_CSS = [
  ".pga-sc-modal:has(.pga-standing tbody tr:nth-child(3)){gap:10px;padding-block:14px;}",
  ".pga-sc-modal:has(.pga-standing tbody tr:nth-child(3)) :is(th,td){padding-block:4px;}",
  ".pga-sc-table.mixed{table-layout:fixed;min-width:880px;}",
  ".pga-sc-table.mixed td.pga-name{white-space:normal;overflow-wrap:anywhere;}",
  ".pga-sc-table.mixed :is(td,th){padding-inline:3px;}",
  ".pga-sc-table .pga-credit{background:#153145;color:#7ddfff;font-weight:800;white-space:nowrap;}",
  ".pga-sc-table th.pga-points,.pga-sc-table td.pga-points{background:#123d3c;color:#8cffcb;font-weight:900;}",
  ".pga-sc-table td.pga-points{font-size:1.2em;}",
  ".pga-standing{width:100%;border-spacing:0;border-radius:12px;overflow:hidden;background:#16293f;font-size:19px;font-variant-numeric:tabular-nums;}",
  ".pga-standing :is(th,td){text-align:center;padding:8px 10px;}",
  ".pga-standing th{font-size:16px;background:#203753;color:#dae9fc;font-weight:650;}",
  ".pga-standing td{border-top:1px solid #ffffff15;font-weight:700;}",
  ".pga-standing :is(th,td):first-child{text-align:left;padding-left:16px;}",
  ".pga-standing :is(th,td):last-child{background:#123d3c;color:#8cffcb;}",
  ".pga-standing td:last-child{font-size:25px;font-weight:900;}",
  ".pga-standing .award,.pga-award{color:#86e5ff;}",
  ".pga-award{font-size:16px;font-weight:650;}",
  ".pga-sc-table .pga-credit span{border:1px dashed #7ddfff;border-radius:6px;display:inline-block;padding:3px 4px;}",
  ".pga-sc-table.mixed col.current{background:#144669;}",
  ".pga-sc-table.mixed th{font-size:14px;}",
  ".pga-sc-table td.pga-split{color:#a7c7da;font-weight:650;}",

  ".pga-sc-backdrop{position:fixed;inset:0;display:none;align-items:center;justify-content:center;background:rgba(4,9,18,0.78);backdrop-filter:blur(10px);z-index:45;pointer-events:auto;font-family:'SF Pro Display','Segoe UI',system-ui,sans-serif;color:#f8fafc;}",
  ".pga-sc-backdrop.open{display:flex;}",
  ".pga-sc-modal{width:min(1120px,95vw);max-height:88vh;overflow:auto;padding:22px 26px;border-radius:22px;background:linear-gradient(160deg,#0c1526,#09101d);border:1.5px solid rgba(56,189,248,0.38);box-shadow:0 28px 80px rgba(0,0,0,0.72);display:flex;flex-direction:column;gap:16px;}",
  ".pga-sc-head{display:flex;align-items:center;justify-content:space-between;gap:12px;}",
  ".pga-sc-title{font-size:28px;font-weight:900;letter-spacing:0.03em;display:flex;align-items:center;gap:10px;}",
  ".pga-sc-sub{font-size:15px;font-weight:700;color:#cbd5e1;}",
  ".pga-sc-close{appearance:none;border:1px solid rgba(255,255,255,0.2);background:rgba(255,255,255,0.08);color:#f8fafc;font-weight:900;font-size:15px;padding:9px 18px;border-radius:10px;cursor:pointer;}",
  ".pga-sc-close:hover{background:rgba(255,255,255,0.18);}",
  ".pga-sc-table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums;font-size:15px;}",
  ".pga-sc-table th,.pga-sc-table td{padding:9px 6px;text-align:center;border:1px solid rgba(255,255,255,0.1);}",
  ".pga-sc-table th{background:rgba(255,255,255,0.06);color:#cbd5e1;font-weight:900;font-size:13px;letter-spacing:0.06em;text-transform:uppercase;}",
  ".pga-sc-table th.pga-cur{background:rgba(56,189,248,0.24);color:#38bdf8;}",
  ".pga-sc-table td.pga-name{text-align:left;padding:7px 12px;font-weight:900;min-width:130px;white-space:nowrap;}",
  ".pga-sc-table tr.pga-par-row td{background:rgba(56,189,248,0.08);color:#cbd5e1;font-weight:800;}",
  ".pga-sc-table td.pga-tot{background:rgba(255,255,255,0.05);font-weight:900;color:#fff;}",
  ".pga-mark{display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;font-weight:900;font-size:15px;line-height:1;}",
  ".pga-mark.eagle{border-radius:50%;border:2px solid #facc15;box-shadow:inset 0 0 0 2px #0c1526, inset 0 0 0 4px #facc15;color:#fef08a;background:rgba(250,204,21,0.16);}",
  ".pga-mark.birdie{border-radius:50%;border:2px solid #f87171;color:#fecaca;background:rgba(239,68,68,0.18);}",
  ".pga-mark.par{color:#e2e8f0;}",
  ".pga-mark.bogey{border-radius:4px;border:2px solid #60a5fa;color:#bfdbfe;background:rgba(59,130,246,0.16);}",
  ".pga-mark.double{border-radius:4px;border:2px solid #818cf8;box-shadow:inset 0 0 0 2px #0c1526, inset 0 0 0 4px #818cf8;color:#c7d2fe;background:rgba(99,102,241,0.18);}",
  ".pga-sc-legend{display:flex;flex-wrap:wrap;gap:20px;align-items:center;font-size:16px;font-weight:700;color:#cbd5e1;padding-top:4px;}",
  ".pga-sc-legend-item{display:inline-flex;align-items:center;gap:6px;}",
].join("\n");

function ensureScorecardStyle(): void {
  if (typeof document === "undefined") return;
  if (document.getElementById(STYLE_ID)) return;
  const s = document.createElement("style");
  s.id = STYLE_ID;
  s.textContent = SCORECARD_CSS;
  document.head.appendChild(s);
}

function scoreMarkClass(strokes: number, par: number): string {
  const diff = strokes - par;
  if (diff <= -2) return "eagle";
  if (diff === -1) return "birdie";
  if (diff === 0) return "par";
  if (diff === 1) return "bogey";
  return "double";
}

function formatToPar(diff: number): string {
  if (diff === 0) return "E";
  return diff > 0 ? "+" + diff : String(diff);
}

export class GolfScorecardModal {
  private readonly onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape" && this.backdrop?.classList.contains("open")) {
      e.preventDefault();
      this.close();
    }
  };
  private readonly backdrop: HTMLDivElement | null = null;
  private readonly contentEl: HTMLDivElement | null = null;
  private openState = false;

  constructor() {
    if (typeof document === "undefined") return;
    ensureScorecardStyle();
    const bd = document.createElement("div");
    bd.className = "pga-sc-backdrop";
    bd.innerHTML = '<div class="pga-sc-modal" data-pga-sc-body></div>';
    bd.addEventListener("pointerdown", (e) => {
      if (e.target === bd) this.close();
    });
    document.body.appendChild(bd);
    this.backdrop = bd;
    window.addEventListener("keydown", this.onKeyDown);
    this.contentEl = bd.querySelector<HTMLDivElement>("[data-pga-sc-body]");
  }

  isOpen(): boolean {
    return this.openState;
  }

  open(courseTitle: string, holes: FantasyHoleMeta[], session: FantasySession): void {
    this.render(courseTitle, holes, session);
    this.openState = true;
    this.backdrop?.classList.add("open");
  }

  close(): void {
    this.openState = false;
    this.backdrop?.classList.remove("open");
  }

  toggle(courseTitle: string, holes: FantasyHoleMeta[], session: FantasySession): void {
    if (this.openState) this.close();
    else this.open(courseTitle, holes, session);
  }

  render(courseTitle: string, holes: FantasyHoleMeta[], session: FantasySession): void {
    if (!this.contentEl) return;
    const totalHoles = Math.min(18, holes.length);
    const hasBack9 = totalHoles > 9;
    const frontCount = Math.min(9, totalHoles);

    const parOf = (i: number) => holes[i]?.par ?? 4;
    const parOut = Array.from({ length: frontCount }, (_, i) => parOf(i)).reduce((a, b) => a + b, 0);
    const parIn = hasBack9
      ? Array.from({ length: totalHoles - 9 }, (_, i) => parOf(9 + i)).reduce((a, b) => a + b, 0)
      : 0;
    const parTot = parOut + parIn;
    const mixed = session.players.some(p => p.missedHoles?.length);
    const pars = Array.from({length: totalHoles}, (_, i) => parOf(i));
    const useHcp = session.players.some(p => p.hcp);

    const outLabel = L("UT", "OUT");
    const inLabel = L("IN", "IN");

    const buildSection = (start: number, end: number, sumLabel: string, parSum: number, includeTot: boolean) => {
      let th = "<tr><th class=\"pga-name\">" + L("SPELARE", "PLAYER") + "</th>";
      for (let i = start; i < end; i++) {
        const cls = i === session.currentHole ? " class=\"pga-cur\"" : "";
        th += "<th" + cls + ">" + (i + 1) + "</th>";
      }
      th += "<th>" + sumLabel + "</th>";
      if (includeTot) th += "<th>" + L("SLAG", "GROSS") + "</th><th>+/-</th>";
      if (includeTot && useHcp) th += "<th>" + L("NETTO", "NET") + "</th>";
      if (includeTot && mixed) th += '<th class="pga-points">' + L("TOTALPOÄNG", "TOTAL PTS") + "</th>";
      if (mixed && !includeTot) th += '<th colspan="' + (useHcp ? 4 : 3) + '">' + L("Poäng hål 1–9", "Points 1–9") + '</th>';
      th += "</tr>";

      let parRow = "<tr class=\"pga-par-row\"><td class=\"pga-name\">PAR</td>";
      for (let i = start; i < end; i++) parRow += "<td>" + parOf(i) + "</td>";
      parRow += "<td class=\"pga-tot\">" + parSum + "</td>";
      if (includeTot) parRow += "<td class=\"pga-tot\">" + parTot + "</td><td class=\"pga-tot\">E</td>";
      if (includeTot && useHcp) parRow += "<td></td>";
      if (mixed && !includeTot) parRow += '<td colspan="' + (useHcp ? 4 : 3) + '"></td>';
      if (includeTot && mixed) parRow += "<td></td>";
      parRow += "</tr>";
      if (useHcp) {
        parRow += '<tr class="pga-par-row"><td class="pga-name">INDEX</td>';
        for (let i=start; i<end; i++) parRow += "<td>" + (session.indexes?.[i] ?? "—") + "</td>";
        parRow += '<td colspan="' + (mixed ? 5 : includeTot ? 4 : 1) + '"></td></tr>';
      }

      let rows = "";
      for (const p of session.players) {
        let sectionSum = 0;
        let sectionPlayed = 0;
        let r = "<tr><td class=\"pga-name\" style=\"color:" + p.color + "\">" + p.avatar + " " + p.name.replaceAll("&", "&amp;").replaceAll("<", "&lt;") +
          (useHcp ? " · HCP " + (p.hcp ?? 0) : "") + "</td>";
        for (let i = start; i < end; i++) {
          const st = p.strokesByHole[i] ?? 0;
          const allowance = p.received?.[i] ?? 0;
          const dots = allowance ? '<sup style="color:#67e8f9">' + "•".repeat(allowance) + "</sup>" : "";
          if (st > 0) {
            sectionSum += st;
            sectionPlayed++;
            const mc = scoreMarkClass(st, parOf(i));
            r += "<td><span class=\"pga-mark " + mc + "\">" + st + "</span>" + dots + "</td>";
          } else if (p.missedHoles?.includes(i)) {
            r += '<td class="pga-credit"><span>2p</span></td>';
          } else {
            r += "<td style=\"color: #8596ae\">—" + dots + "</td>";
          }
        }
        r += "<td class=\"pga-tot\">" + (sectionPlayed > 0 ? sectionSum : "—") + "</td>";
        if (includeTot) {
          let tot = 0;
          let parPlayed = 0;
          for (let i = 0; i < totalHoles; i++) {
            const st = p.strokesByHole[i] ?? 0;
            if (st > 0) { tot += st; parPlayed += parOf(i); }
          }
          r += "<td class=\"pga-tot\">" + (tot > 0 ? tot : "—") + "</td>";
          r += "<td class=\"pga-tot\">" + (tot > 0 ? formatToPar(tot - parPlayed) : "—") + "</td>";
          if (useHcp) r += '<td class="pga-tot">' + (tot ? netStrokes(p) : "—") + "</td>";
        }
        if (mixed && !includeTot) {
          const front = stablefordPoints({...p, strokesByHole:p.strokesByHole.slice(0,end)}, pars);
          r += '<td class="pga-split" colspan="' + (useHcp ? 4 : 3) + '">' + front + ' p</td>';
        }
        if (includeTot && mixed) r += '<td class="pga-points">' + stablefordPoints(p,pars) + '</td>';
        r += "</tr>";
        rows += r;
      }
      const columns = mixed ? '<colgroup><col style="width:22%">' +
        Array.from({length: end-start}, (_,i) => start+i===session.currentHole ? '<col class="current">' : '<col>').join("") +
        '<col><col><col>' + (useHcp ? '<col style="width:8%">' : '') + '<col style="width:13%"></colgroup>' : "";
      return '<table class="pga-sc-table' + (mixed ? ' mixed' : '') + '">' + columns + "<thead>" + th + "</thead><tbody>" + parRow + rows + "</tbody></table>";
    };

    const frontTable = buildSection(0, frontCount, outLabel, parOut, !hasBack9);
    const backTable = hasBack9 ? buildSection(9, totalHoles, inLabel, parIn, true) : "";

    this.contentEl.innerHTML = [
      '<div class="pga-sc-head">',
      '  <div>',
      '    <div class="pga-sc-title">📋 ' + courseTitle + ' — ' + L("SCOREKORT", "SCORECARD") + '</div>',
      '    <div class="pga-sc-sub">' + totalHoles + " " + L("HÅL", "HOLES") + " · PAR " + parTot +
        (mixed ? L(" · POÄNGBOGEY · HÅL ", " · STABLEFORD · HOLE ") + (session.currentHole+1) : "") +
        (useHcp ? L(" · • = ett extraslag · SLAG = brutto", " · • = one stroke received · GROSS = total strokes") : "") + '</div>',
      '  </div>',
      '  <button class="pga-sc-close" data-pga-sc-close type="button">✕ ' + L("Stäng", "Close") + '</button>',
      '</div>',
      mixed ? '<table class="pga-standing"><thead><tr>' + [
        L("Spelare", "Player"), L("Starthål", "Start hole"), L("Spelade hål", "Holes played"),
        L("Intjänade poäng", "Earned points"), L("Startpoäng", "Starting points"), L("Totalpoäng", "Total points")
      ].map(label => "<th>" + label + "</th>").join("") + "</tr></thead><tbody>" +
      session.players.map(p => {
        const credit = (p.missedHoles?.length ?? 0) * 2;
        const total = stablefordPoints(p, pars);
        const name = p.name.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
        const played = p.strokesByHole.filter(strokes => strokes > 0).length;
        const first = p.joinedOn ?? p.strokesByHole.findIndex(n => n > 0);
        return `<tr><td>${p.avatar} ${name}</td><td>${first < 0 ? "—" : first+1}</td><td>${played}</td>
          <td>${total-credit}</td><td class="award">${credit}</td><td>${total} p</td></tr>`;
      }).join("") + "</tbody></table>" : "",
      mixed ? '<div class="pga-award">' + L("2p · Två startpoäng per missat hål. Övriga siffror i hålrutorna visar slag.",
        "2p · Two starting points per missed hole. Other numbers in hole cells show strokes.") + '</div>' : "",
      frontTable,
      backTable,
      '<div class="pga-sc-legend">',
      '  <span class="pga-sc-legend-item"><span class="pga-mark eagle">2</span> Eagle / Albatross</span>',
      '  <span class="pga-sc-legend-item"><span class="pga-mark birdie">3</span> Birdie</span>',
      '  <span class="pga-sc-legend-item"><span class="pga-mark par">4</span> Par</span>',
      '  <span class="pga-sc-legend-item"><span class="pga-mark bogey">5</span> Bogey</span>',
      `  <span class="pga-sc-legend-item"><span class="pga-mark double">6</span> ${L("Dubbel+", "Double+")}</span>`,
      '</div>',
    ].join("\n");

    this.contentEl.querySelector("[data-pga-sc-close]")?.addEventListener("click", () => this.close());
  }

  dispose(): void {
    window.removeEventListener("keydown", this.onKeyDown);
    this.backdrop?.remove();
  }
}
