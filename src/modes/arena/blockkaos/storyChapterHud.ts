
// ============================================================================
// Blockkaos Story — Chapter 1 (Smaragddalen) adventure layer
// Picture map with progress, quest-giver / thank-you character card with icons
// (readable for a non-reading child), collected reward items, stuck-player help.
// DOM only: no renderer, shader or packet changes.
// ============================================================================

import { L } from "../../../i18n/index";
import { isRegion1Stage, type StoryQuestProgress } from "./storyQuest";

type ChapterView = {
  progress: StoryQuestProgress;
  stageIndex: number;
  shotsTaken: number;
  isTraveling: boolean;
  missStreak: number;
  kids: boolean;
  stageClear: boolean;
};

const PLACES = [
  { sv: "Solbyn", en: "Sunlit Village", icon: "🔔", color: "#ffcf3a" },
  { sv: "Kvarnbron", en: "Mill Bridge", icon: "🌉", color: "#4fc3ff" },
  { sv: "Borgen", en: "Castle", icon: "👑", color: "#7dff5a" },
];

const GIVE = [
  { sv: "Ring i klockan! Öppna byporten!", en: "Ring the bell! Open the village gate!", icons: "🔔➜🚪" },
  { sv: "Bron är raserad! Spräng stenarna!", en: "The bridge is broken! Blast the stones!", icons: "💥➜🌉" },
  { sv: "Krossa kristallerna, slå kronan!", en: "Smash the crystals, hit the crown!", icons: "💎💎➜👑" },
];
const THANKS = [
  { sv: "Tack! Porten är öppen!", en: "Thank you! The gate is open!", icons: "🚪✅ 🪙", reward: { sv: "Byggarens mynt", en: "Builder's Coin" } },
  { sv: "Tack! Bron är lagad!", en: "Thank you! The bridge is repaired!", icons: "🌉✅ 💚", reward: { sv: "Smaragdskärva", en: "Emerald Shard" } },
  { sv: "Tack, hjälte! Dalen är fri!", en: "Thank you, hero! The valley is free!", icons: "👑✅ 🔑", reward: { sv: "Smaragdnyckeln", en: "Emerald Key" } },
];

export class StoryChapterHud {
  private map: HTMLDivElement | null = null;
  private card: HTMLDivElement | null = null;
  private intro: HTMLDivElement | null = null;
  private introShownAt = 0;
  private introDone = false;
  onRestart: (() => void) | null = null;

  mount(): void {
    if (typeof document === "undefined" || !document.body || this.map) return;
    const font = "font-family:'Segoe UI','Inter',system-ui,-apple-system,sans-serif;";
    const map = document.createElement("div");
    map.className = "bk-chapter-map";
    map.style.cssText = "position:fixed;right:18px;bottom:18px;z-index:21;pointer-events:auto;" + font;
    document.body.append(map);
    this.map = map;
    const card = document.createElement("div");
    card.className = "bk-chapter-card";
    card.style.cssText = "position:fixed;left:50%;bottom:22px;transform:translateX(-50%);z-index:22;pointer-events:none;" + font;
    document.body.append(card);
    this.card = card;
    const intro = document.createElement("div");
    intro.className = "bk-chapter-intro";
    intro.style.cssText = "position:fixed;inset:0;z-index:30;display:none;align-items:center;justify-content:center;background:rgba(6,14,28,0.55);pointer-events:auto;" + font;
    document.body.append(intro);
    this.intro = intro;
    intro.onclick = () => { this.introDone = true; intro.style.display = "none"; };
  }

  unmount(): void {
    this.map?.remove(); this.card?.remove(); this.intro?.remove();
    this.map = this.card = this.intro = null;
  }

  /** Show the big picture map again (e.g. from tests / storyboard capture). */
  showIntro(): void { this.introDone = false; this.introShownAt = 0; }

  private placeDone(p: StoryQuestProgress, i: number): boolean {
    const r = p.region1;
    return i === 0 ? r.bellRung : i === 1 ? r.tntLeft && r.tntRight : r.bossDefeated;
  }

  private mapHtml(p: StoryQuestProgress, stage: number, big: boolean): string {
    const w = big ? 640 : 250;
    const h = big ? 380 : 150;
    const pts = big ? [[120, 290], [320, 190], [520, 90]] : [[48, 116], [126, 76], [204, 36]];
    const done = [0, 1, 2].map((i) => this.placeDone(p, i));
    let roads = "";
    for (let i = 0; i < 2; i++) {
      const [x1, y1] = pts[i]; const [x2, y2] = pts[i + 1];
      const open = done[i];
      roads += "<path d='M" + x1 + " " + y1 + " Q " + (x1 + x2) / 2 + " " + (y1 - (big ? 40 : 16)) + " " + x2 + " " + y2 + "' fill='none' stroke='" + (open ? "#ffe08a" : "#d8c9a0") + "' stroke-width='" + (big ? 12 : 6) + "' stroke-dasharray='" + (big ? "18 12" : "8 6") + "' stroke-linecap='round'/>";
    }
    let nodes = "";
    for (let i = 0; i < 3; i++) {
      const [x, y] = pts[i];
      const r = big ? 40 : 17;
      const locked = i > 0 && !done[i - 1];
      const fill = done[i] ? "#3fd36a" : i === stage ? PLACES[i].color : locked ? "#8a8f99" : "#f4e7c5";
      nodes += "<circle cx='" + x + "' cy='" + y + "' r='" + r + "' fill='" + fill + "' stroke='#3a2a14' stroke-width='" + (big ? 5 : 3) + "'/>";
      nodes += "<text x='" + x + "' y='" + (y + r * 0.38) + "' text-anchor='middle' font-size='" + (big ? 40 : 17) + "'>" + (done[i] ? "✔" : locked ? "🔒" : PLACES[i].icon) + "</text>";
      if (i === stage && !done[i]) nodes += "<text x='" + x + "' y='" + (y - r - (big ? 10 : 4)) + "' text-anchor='middle' font-size='" + (big ? 44 : 20) + "'>⛳</text>";
      nodes += "<text x='" + x + "' y='" + (y + r + (big ? 30 : 14)) + "' text-anchor='middle' font-size='" + (big ? 24 : 11) + "' font-weight='900' fill='#fff' stroke='#2a1c0a' stroke-width='" + (big ? 5 : 3) + "' paint-order='stroke'>" + L(PLACES[i].sv, PLACES[i].en) + "</text>";
    }
    const bg = "<rect x='0' y='0' width='" + w + "' height='" + h + "' rx='" + (big ? 26 : 14) + "' fill='#3f8f3a'/>" +
      "<path d='M0 " + h * 0.55 + " Q " + w * 0.3 + " " + h * 0.35 + " " + w * 0.55 + " " + h * 0.6 + " T " + w + " " + h * 0.5 + "' stroke='#3fb6e8' stroke-width='" + (big ? 26 : 11) + "' fill='none' opacity='0.85'/>" +
      "<path d='M0 " + h * 0.2 + " L " + w * 0.2 + " 0 L " + w * 0.42 + " " + h * 0.18 + " L " + w * 0.62 + " 0 L " + w + " " + h * 0.16 + " L " + w + " 0 L 0 0 Z' fill='#7fa6c9' opacity='0.9'/>";
    return "<svg viewBox='0 0 " + w + " " + h + "' width='" + w + "' height='" + h + "' style='display:block;border:" + (big ? 6 : 3) + "px solid #6b4a22;border-radius:" + (big ? 30 : 16) + "px;box-shadow:0 6px 22px rgba(0,0,0,0.45);'>" + bg + roads + nodes + "</svg>";
  }

  update(v: ChapterView): void {
    if (!this.map || !this.card || !this.intro) return;
    const inR1 = isRegion1Stage(v.stageIndex);
    this.map.style.display = inR1 ? "block" : "none";
    this.card.style.display = inR1 ? "block" : "none";
    if (!inR1) { this.intro.style.display = "none"; return; }
    const p = v.progress;
    const s = v.stageIndex;
    const done = this.placeDone(p, s);

    // picture map (small, always visible) + restart
    this.map.innerHTML = this.mapHtml(p, s, false) +
      "<div style='display:flex;justify-content:flex-end;margin-top:4px;'><button data-chapter-restart style='pointer-events:auto;cursor:pointer;border:2px solid #6b4a22;background:#ffe08a;color:#2a1c0a;font-weight:900;font-size:12px;border-radius:8px;padding:3px 8px;'>↻ " + L("Börja om", "Restart") + "</button></div>";
    const rb = this.map.querySelector<HTMLButtonElement>("[data-chapter-restart]");
    if (rb) rb.onclick = () => this.onRestart?.();

    // big picture map at chapter start
    const fresh = s === 0 && !p.region1.bellRung && v.shotsTaken === 0;
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    if (fresh && !this.introDone) {
      if (!this.introShownAt) this.introShownAt = now;
      if (now - this.introShownAt < 6000) {
        this.intro.style.display = "flex";
        this.intro.innerHTML = "<div style='text-align:center;'><div style='color:#fff;font-size:34px;font-weight:900;text-shadow:0 3px 0 #2a1c0a;margin-bottom:10px;'>🗺️ " + L("Kapitel 1 · Smaragddalen", "Chapter 1 · Emerald Valley") + "</div>" +
          this.mapHtml(p, 0, true) +
          "<div style='margin-top:12px;display:inline-block;background:#ffcf3a;color:#2a1c0a;font-size:22px;font-weight:900;border-radius:14px;padding:8px 22px;border:3px solid #6b4a22;'>▶ " + L("Börja äventyret", "Start the adventure") + "</div></div>";
      } else { this.introDone = true; this.intro.style.display = "none"; }
    } else {
      this.intro.style.display = "none";
    }

    // character card: giver (!) before, thanks (?) + reward after
    const portrait = "<div style='width:58px;height:58px;border-radius:50%;background:#f2c48a;border:3px solid #6b4a22;display:flex;align-items:center;justify-content:center;font-size:34px;position:relative;flex:none;'>🧔<span style='position:absolute;top:-14px;right:-10px;font-size:30px;font-weight:900;color:" + (done ? "#ffe14a" : "#ffd21f") + ";text-shadow:0 2px 0 #3a2a14,0 0 6px #000;'>" + (done ? "?" : "!") + "</span></div>";
    let body = "";
    if (v.isTraveling) {
      const next = Math.min(2, s);
      body = "<div style='font-size:26px;'>" + PLACES[next].icon + " ➜</div><div style='font-weight:900;font-size:18px;color:#fff;'>" + L("På väg till ", "On the way to ") + L(PLACES[next].sv, PLACES[next].en) + "</div>";
    } else if (done) {
      const t = THANKS[s];
      body = "<div><div style='color:#9ff0b8;font-size:12px;font-weight:900;'>TURE " + L("TACKAR", "THANKS YOU") + "</div><div style='color:#fff;font-size:18px;font-weight:900;'>“" + L(t.sv, t.en) + "”</div>" +
        "<div style='font-size:24px;margin-top:2px;'>" + t.icons + " <span style='font-size:14px;color:#ffe08a;font-weight:900;'>+ " + L(t.reward.sv, t.reward.en) + "</span></div></div>";
    } else {
      const g = GIVE[s];
      const help = v.missStreak >= (v.kids ? 2 : 3);
      body = "<div><div style='color:#ffd21f;font-size:12px;font-weight:900;'>TURE " + L("BER OM HJÄLP", "ASKS FOR HELP") + "</div><div style='color:#fff;font-size:18px;font-weight:900;'>“" + L(g.sv, g.en) + "”</div>" +
        "<div style='font-size:28px;margin-top:2px;'>" + g.icons + "</div>" +
        (help ? "<div style='margin-top:4px;background:#ff8a1f;color:#1a1005;font-weight:900;border-radius:8px;padding:3px 8px;font-size:15px;'>💡 " + L("Hjälp: sikta på det lysande målet!", "Help: aim at the glowing target!") + " 🎯</div>" : "") +
        "</div>";
    }
    // collected items row
    const items = [p.region1.bellRung ? "🪙" : "", p.region1.tntLeft && p.region1.tntRight ? "💚" : "", p.region1.bossDefeated ? "🔑" : ""].join("");
    this.card.innerHTML = "<div style='display:flex;align-items:center;gap:12px;background:rgba(14,22,40,0.88);border:3px solid " + (done ? "#3fd36a" : "#ffd21f") + ";border-radius:16px;padding:8px 16px 8px 10px;box-shadow:0 6px 20px rgba(0,0,0,0.45);'>" +
      portrait + body + (items ? "<div style='margin-left:8px;font-size:24px;border-left:2px solid rgba(255,255,255,0.25);padding-left:10px;'>" + items + "</div>" : "") + "</div>";
    void v.stageClear;
  }
}
