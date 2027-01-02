
// ============================================================================
// Blockkaos Story — Chapter 1 (Smaragddalen) adventure layer
// Picture map with progress (block-art landmarks, drawn SVG icons, no emoji),
// quest-giver / thank-you character card with drawn icons, collected rewards,
// stuck-player help. DOM only: no renderer, shader or packet changes.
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
  { sv: "Solbyn", en: "Sunlit Village", color: "#ffcf3a" },
  { sv: "Kvarnbron", en: "Mill Bridge", color: "#4fc3ff" },
  { sv: "Borgen", en: "Castle", color: "#7dff5a" },
];

// Drawn icons (SVG), consistent on every system unlike emoji.
function icon(kind: string, size = 26): string {
  const s = "width='" + size + "' height='" + size + "' viewBox='0 0 32 32' style='vertical-align:middle;display:inline-block;'";
  switch (kind) {
    case "bell": return "<svg " + s + "><path d='M16 4c-5 0-8 4-8 9v6l-3 4h22l-3-4v-6c0-5-3-9-8-9z' fill='#ffd23a' stroke='#7a5200' stroke-width='2'/><circle cx='16' cy='26' r='2.6' fill='#7a5200'/></svg>";
    case "gate": return "<svg " + s + "><path d='M5 28V14a11 11 0 0 1 22 0v14' fill='none' stroke='#8a8f99' stroke-width='4'/><path d='M11 28V15a5 5 0 0 1 10 0v13z' fill='#8a5a2b' stroke='#3a2410' stroke-width='1.5'/></svg>";
    case "bridge": return "<svg " + s + "><path d='M3 22h26' stroke='#c99652' stroke-width='4'/><path d='M6 22a10 8 0 0 1 20 0' fill='none' stroke='#9aa0a8' stroke-width='4'/><path d='M3 27h26' stroke='#3fb6e8' stroke-width='3'/></svg>";
    case "blast": return "<svg " + s + "><path d='M16 2l3 8 8-4-4 8 8 3-8 3 4 8-8-4-3 8-3-8-8 4 4-8-8-3 8-3-4-8 8 4z' fill='#ff8a1f' stroke='#8a2a00' stroke-width='1.5'/></svg>";
    case "crystal": return "<svg " + s + "><path d='M16 2l7 9-7 19-7-19z' fill='#e050ff' stroke='#5a1070' stroke-width='1.5'/><path d='M16 2l2 9-2 19' stroke='#ffd0ff' stroke-width='1.5'/></svg>";
    case "crown": return "<svg " + s + "><path d='M4 24l-1-14 8 6 5-10 5 10 8-6-1 14z' fill='#ffd23a' stroke='#7a5200' stroke-width='2'/><circle cx='16' cy='20' r='2.2' fill='#e050ff'/></svg>";
    case "coin": return "<svg " + s + "><circle cx='16' cy='16' r='12' fill='#ffd23a' stroke='#9a6a00' stroke-width='2.5'/><circle cx='16' cy='16' r='7' fill='none' stroke='#c89000' stroke-width='2'/></svg>";
    case "shard": return "<svg " + s + "><path d='M16 2l9 8-3 18h-12l-3-18z' fill='#2ee58a' stroke='#0b6a3a' stroke-width='2'/></svg>";
    case "key": return "<svg " + s + "><circle cx='10' cy='16' r='6' fill='none' stroke='#2ee58a' stroke-width='4'/><path d='M16 16h13M24 16v6M28 16v4' stroke='#2ee58a' stroke-width='4'/></svg>";
    case "check": return "<svg " + s + "><circle cx='16' cy='16' r='13' fill='#3fd36a' stroke='#155a2a' stroke-width='2'/><path d='M9 16l5 5 9-10' fill='none' stroke='#fff' stroke-width='4' stroke-linecap='round'/></svg>";
    case "lock": return "<svg " + s + "><rect x='7' y='14' width='18' height='14' rx='2' fill='#c9ced6' stroke='#3a3f48' stroke-width='2'/><path d='M11 14v-4a5 5 0 0 1 10 0v4' fill='none' stroke='#3a3f48' stroke-width='3'/></svg>";
    case "arrow": return "<svg " + s + "><path d='M4 16h20M17 8l8 8-8 8' fill='none' stroke='#fff' stroke-width='4' stroke-linecap='round'/></svg>";
    case "flag": return "<svg " + s + "><path d='M9 3v26' stroke='#fff' stroke-width='3'/><path d='M10 4h15l-4 5 4 5H10z' fill='#ff3b3b' stroke='#7a0000' stroke-width='1.5'/></svg>";
    case "target": return "<svg " + s + "><circle cx='16' cy='16' r='12' fill='none' stroke='#fff' stroke-width='3'/><circle cx='16' cy='16' r='5' fill='#ff3b3b'/></svg>";
    case "help": return "<svg " + s + "><circle cx='16' cy='16' r='13' fill='#ffe14a' stroke='#7a5200' stroke-width='2'/><path d='M12 12a4 4 0 1 1 5 4v3' fill='none' stroke='#3a2a14' stroke-width='3'/><circle cx='17' cy='24' r='1.8' fill='#3a2a14'/></svg>";
    case "play": return "<svg " + s + "><path d='M9 5l18 11-18 11z' fill='#2a1c0a'/></svg>";
    case "restart": return "<svg " + s + "><path d='M25 16a9 9 0 1 1-3-6.7' fill='none' stroke='#2a1c0a' stroke-width='3.5'/><path d='M23 4v6h-6' fill='none' stroke='#2a1c0a' stroke-width='3.5'/></svg>";
    case "map": return "<svg " + s + "><path d='M3 7l8-3 10 3 8-3v21l-8 3-10-3-8 3z' fill='#f4e7c5' stroke='#6b4a22' stroke-width='2'/><path d='M11 4v21M21 7v21' stroke='#6b4a22' stroke-width='1.5'/></svg>";
    default: return "";
  }
}
const ico = (kind: string, size: number, x: number, y: number) =>
  "<g transform='translate(" + (x - size / 2) + " " + (y - size / 2) + ")'>" + icon(kind, size) + "</g>";

const GIVE = [
  { sv: "Ring i klockan! Öppna byporten!", en: "Ring the bell! Open the village gate!", kidsSv: "Ring klockan!", kidsEn: "Ring the bell!", icons: ["bell", "arrow", "gate"] },
  { sv: "Bron är raserad! Spräng stenarna!", en: "The bridge is broken! Blast the stones!", kidsSv: "Laga bron!", kidsEn: "Fix the bridge!", icons: ["blast", "arrow", "bridge"] },
  { sv: "Krossa kristallerna, slå kronan!", en: "Smash the crystals, hit the crown!", kidsSv: "Slå kronan!", kidsEn: "Hit the crown!", icons: ["crystal", "crystal", "arrow", "crown"] },
];
const THANKS = [
  { sv: "Tack! Porten är öppen!", en: "Thank you! The gate is open!", kidsSv: "Tack!", kidsEn: "Thanks!", icons: ["gate", "check"], reward: "coin", rewardName: { sv: "Byggarens mynt", en: "Builder's Coin" } },
  { sv: "Tack! Bron är lagad!", en: "Thank you! The bridge is repaired!", kidsSv: "Tack!", kidsEn: "Thanks!", icons: ["bridge", "check"], reward: "shard", rewardName: { sv: "Smaragdskärva", en: "Emerald Shard" } },
  { sv: "Tack, hjälte! Dalen är fri!", en: "Thank you, hero! The valley is free!", kidsSv: "Tack, hjälte!", kidsEn: "Thanks, hero!", icons: ["crown", "check"], reward: "key", rewardName: { sv: "Smaragdnyckeln", en: "Emerald Key" } },
];

// --- block-art landmarks for the picture map (isometric voxel drawings) ---
function cube(x: number, y: number, w: number, h: number, top: string, left: string, right: string): string {
  const d = w * 0.5;
  return "<polygon points='" + x + "," + y + " " + (x + d) + "," + (y - d * 0.5) + " " + (x + w) + "," + y + " " + (x + d) + "," + (y + d * 0.5) + "' fill='" + top + "'/>" +
    "<polygon points='" + x + "," + y + " " + (x + d) + "," + (y + d * 0.5) + " " + (x + d) + "," + (y + d * 0.5 + h) + " " + x + "," + (y + h) + "' fill='" + left + "'/>" +
    "<polygon points='" + (x + d) + "," + (y + d * 0.5) + " " + (x + w) + "," + y + " " + (x + w) + "," + (y + h) + " " + (x + d) + "," + (y + d * 0.5 + h) + "' fill='" + right + "'/>";
}
function tree(x: number, y: number, s: number): string {
  return "<rect x='" + (x - s * 0.12) + "' y='" + (y - s * 0.5) + "' width='" + s * 0.24 + "' height='" + s * 0.5 + "' fill='#6b4422'/>" +
    cube(x - s * 0.5, y - s * 0.55, s, s * 0.55, "#4cc24a", "#2f8a30", "#3aa53a") +
    cube(x - s * 0.36, y - s * 1.0, s * 0.72, s * 0.45, "#5fd45a", "#33963a", "#43b244");
}
function villageArt(x: number, y: number, k: number): string {
  let g = "<g transform='translate(" + x + " " + y + ") scale(" + k + ")'>";
  g += tree(-46, 6, 18) + tree(44, 2, 16);
  // two cottages with red roofs
  g += cube(-36, -6, 26, 16, "#f0dcb4", "#c9a878", "#dcbd8c");
  g += "<polygon points='-38,-6 -23,-20 -10,-6 -23,1' fill='#c83c30'/><polygon points='-23,-20 -8,-8 -10,-6 -23,-13' fill='#a82b20'/>";
  g += cube(8, -2, 24, 15, "#f0dcb4", "#c9a878", "#dcbd8c");
  g += "<polygon points='6,-2 20,-15 32,-2 20,4' fill='#c83c30'/>";
  // gate towers + bell
  g += cube(-12, -14, 10, 26, "#e8d0a4", "#b59c76", "#cdb38a") + cube(4, -14, 10, 26, "#e8d0a4", "#b59c76", "#cdb38a");
  g += "<rect x='-4' y='-22' width='10' height='4' fill='#d8bc8e'/>";
  g += ico("bell", 11, 1, -12);
  g += "</g>";
  return g;
}
function millArt(x: number, y: number, k: number): string {
  let g = "<g transform='translate(" + x + " " + y + ") scale(" + k + ")'>";
  // waterfall cliff + falling streams
  g += cube(-50, -34, 34, 40, "#8fa08a", "#6d7a6a", "#7d8a78");
  for (const sx of [-40, -34, -28]) g += "<rect x='" + sx + "' y='-30' width='3.2' height='34' fill='#bff2ff'/><rect x='" + (sx + 1) + "' y='-30' width='1.2' height='34' fill='#ffffff'/>";
  g += "<ellipse cx='-33' cy='6' rx='16' ry='4' fill='#e8fbff'/>";
  // river
  g += "<path d='M-50 10 Q -10 16 40 8' stroke='#3fb6e8' stroke-width='9' fill='none'/>";
  // stone bridge with arch
  g += "<rect x='-16' y='2' width='36' height='6' fill='#b8a888'/><path d='M-8 8a10 8 0 0 1 20 0' fill='#3fb6e8'/>";
  // mill house + wheel
  g += cube(14, -14, 26, 20, "#e8d0a4", "#a8763e", "#c08a4c");
  g += "<polygon points='12,-14 27,-26 40,-14 27,-8' fill='#3b5fa8'/>";
  g += "<circle cx='14' cy='2' r='8' fill='none' stroke='#6e4422' stroke-width='3'/><path d='M6 2h16M14 -6v16M8 -4l12 12M20 -4L8 8' stroke='#6e4422' stroke-width='1.6'/>";
  g += tree(46, -4, 16);
  g += "</g>";
  return g;
}
function castleArt(x: number, y: number, k: number): string {
  let g = "<g transform='translate(" + x + " " + y + ") scale(" + k + ")'>";
  g += "<polygon points='-44,8 0,-8 44,8 0,22' fill='#5cb848'/>";
  const tower = (tx: number, ty: number, h: number, roof: string) =>
    cube(tx, ty, 14, h, "#f0dcb4", "#c0a478", "#d8bc8e") + "<polygon points='" + (tx - 2) + "," + ty + " " + (tx + 7) + "," + (ty - 14) + " " + (tx + 16) + "," + ty + "' fill='" + roof + "'/>";
  g += tower(-34, -10, 26, "#c83c30") + tower(20, -10, 26, "#2458b8");
  g += cube(-14, -22, 28, 34, "#f0dcb4", "#c0a478", "#d8bc8e");
  g += "<polygon points='-17,-22 0,-40 17,-22' fill='#2458b8'/>";
  g += "<rect x='-1' y='-46' width='2' height='8' fill='#6b4422'/><polygon points='1,-46 10,-43 1,-40' fill='#e03030'/>";
  g += ico("crown", 12, 0, 2);
  g += "</g>";
  return g;
}

export class StoryChapterHud {
  private map: HTMLDivElement | null = null;
  private card: HTMLDivElement | null = null;
  private intro: HTMLDivElement | null = null;
  private introShownAt = 0;
  private introDone = false;
  onRestart: (() => void) | null = null;
  private seenDone: boolean[] | null = null;
  private pulseIdx = -1;
  private pulseUntil = 0;
  private fly: HTMLDivElement | null = null;

  mount(): void {
    if (typeof document === "undefined" || !document.body || this.map) return;
    const font = "font-family:'Segoe UI','Inter',system-ui,-apple-system,sans-serif;";
    const map = document.createElement("div");
    map.className = "bk-chapter-map";
    map.style.cssText = "position:fixed;right:14px;bottom:14px;z-index:21;pointer-events:auto;" + font;
    document.body.append(map);
    this.map = map;
    const card = document.createElement("div");
    card.className = "bk-chapter-card";
    card.style.cssText = "position:fixed;z-index:22;pointer-events:none;" + font;
    document.body.append(card);
    this.card = card;
    const intro = document.createElement("div");
    intro.className = "bk-chapter-intro";
    intro.style.cssText = "position:fixed;inset:0;z-index:40;display:none;align-items:center;justify-content:center;background:rgba(6,14,28,0.94);pointer-events:auto;" + font;
    document.body.append(intro);
    this.intro = intro;
    intro.onclick = () => { this.introDone = true; intro.style.display = "none"; };
  }

  unmount(): void {
    this.map?.remove(); this.card?.remove(); this.intro?.remove();
    this.map = this.card = this.intro = null;
  }

  showIntro(): void { this.introDone = false; this.introShownAt = 0; }

  get introOpen(): boolean { return !!this.intro && this.intro.style.display === "flex"; }

  private placeDone(p: StoryQuestProgress, i: number): boolean {
    const r = p.region1;
    return i === 0 ? r.bellRung : i === 1 ? r.tntLeft && r.tntRight : r.bossDefeated;
  }

  private mapHtml(p: StoryQuestProgress, stage: number, big: boolean): string {
    const w = big ? 860 : 176;
    const h = big ? 470 : 104;
    const pts = big ? [[180, 350], [430, 245], [680, 135]] : [[36, 76], [88, 52], [140, 28]];
    const done = [0, 1, 2].map((i) => this.placeDone(p, i));
    let bg = "<defs><linearGradient id='bkSky" + (big ? 1 : 0) + "' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#4fb0ff'/><stop offset='1' stop-color='#bfe8ff'/></linearGradient>" +
      "<clipPath id='bkClip" + (big ? 1 : 0) + "'><rect x='0' y='0' width='" + w + "' height='" + h + "' rx='" + (big ? 26 : 12) + "'/></clipPath></defs>";
    bg += "<g clip-path='url(#bkClip" + (big ? 1 : 0) + ")'>";
    bg += "<rect x='0' y='0' width='" + w + "' height='" + h + "' fill='url(#bkSky" + (big ? 1 : 0) + ")'/>";
    // block mountains with snow caps along the top
    const mtn = (pts: number[][], fill: string) => "<path d='M" + pts.map((q) => q[0] * w + "," + q[1] * h).join(" L") + " Z' fill='" + fill + "'/>";
    bg += mtn([[0, 0.34], [0.06, 0.12], [0.11, 0.2], [0.17, 0.05], [0.24, 0.2], [0.3, 0.14], [0.36, 0.32]], "#7f9fc4");
    bg += mtn([[0.15, 0.1], [0.17, 0.05], [0.2, 0.11], [0.185, 0.1], [0.17, 0.12]], "#f4fbff");
    bg += mtn([[0.62, 0.3], [0.7, 0.1], [0.75, 0.18], [0.82, 0.03], [0.9, 0.17], [0.95, 0.1], [1, 0.28]], "#8aaad0");
    bg += mtn([[0.79, 0.09], [0.82, 0.03], [0.86, 0.1], [0.83, 0.09], [0.815, 0.11]], "#f4fbff");
    // green valley filling the frame, stepped block terraces
    bg += "<path d='M0," + h * 0.26 + " Q " + w * 0.25 + "," + h * 0.16 + " " + w * 0.5 + "," + h * 0.27 + " T " + w + "," + h * 0.22 + " L " + w + "," + h + " L 0," + h + " Z' fill='#62c44a'/>";
    bg += "<path d='M0," + h * 0.5 + " Q " + w * 0.3 + "," + h * 0.4 + " " + w * 0.6 + "," + h * 0.52 + " T " + w + "," + h * 0.46 + " L " + w + "," + h + " L 0," + h + " Z' fill='#4fb23e'/>";
    bg += "<path d='M0," + h * 0.8 + " Q " + w * 0.35 + "," + h * 0.72 + " " + w * 0.65 + "," + h * 0.84 + " T " + w + "," + h * 0.78 + " L " + w + "," + h + " L 0," + h + " Z' fill='#3f9c34'/>";
    // river from the falls past the mill to the village
    bg += "<path d='M" + w * 0.0 + "," + h * 0.86 + " Q " + w * 0.3 + "," + h * 0.66 + " " + w * 0.52 + "," + h * 0.72 + " T " + w + "," + h * 0.42 + "' stroke='#2f6fa8' stroke-width='" + (big ? 40 : 11) + "' fill='none' stroke-linecap='round'/>";
    bg += "<path d='M" + w * 0.0 + "," + h * 0.86 + " Q " + w * 0.3 + "," + h * 0.66 + " " + w * 0.52 + "," + h * 0.72 + " T " + w + "," + h * 0.42 + "' stroke='#3fb6e8' stroke-width='" + (big ? 30 : 8) + "' fill='none' stroke-linecap='round'/>";
    if (big) {
      const spots: number[][] = [[30, 250], [250, 370], [440, 360], [650, 330], [640, 230], [300, 110], [40, 150], [470, 250], [200, 200], [560, 380], [120, 380], [380, 40]];
      for (const [tx, ty] of spots) bg += tree(tx, ty, 34);
    } else {
      for (const [tx, ty] of [[14, 60], [160, 90], [70, 96]]) bg += tree(tx, ty, 12);
    }
    bg += "</g>";
    let roads = "";
    for (let i = 0; i < 2; i++) {
      const [x1, y1] = pts[i]; const [x2, y2] = pts[i + 1];
      roads += "<path d='M" + x1 + " " + y1 + " Q " + (x1 + x2) / 2 + " " + (y1 - (big ? 30 : 10)) + " " + x2 + " " + y2 + "' fill='none' stroke='" + (done[i] ? "#ffe08a" : "#e8d2a0") + "' stroke-width='" + (big ? 12 : 5) + "' stroke-dasharray='" + (big ? "16 10" : "6 4") + "' stroke-linecap='round'/>";
    }
    let nodes = "";
    // pulse highlight ring for the newly opened place
    for (let i = 0; i < 3; i++) {
      const [x, y] = pts[i];
      const locked = i > 0 && !done[i - 1];
      const pulse = i === this.pulseIdx ? "<animate attributeName='opacity' values='1;0.45;1' dur='0.6s' repeatCount='5'/>" : "";
      if (big) {
        const k = 3.0;
        nodes += "<g opacity='1'>" + (i === 0 ? villageArt(x, y, k) : i === 1 ? millArt(x, y, k) : castleArt(x, y, k)) + "</g>";
      } else {
        nodes += "<circle cx='" + x + "' cy='" + y + "' r='11' fill='" + (done[i] ? "#3fd36a" : i === stage ? PLACES[i].color : "#f4e7c5") + "' stroke='#3a2a14' stroke-width='2'/>";
        nodes += ico(done[i] ? "check" : locked ? "lock" : ["bell", "bridge", "crown"][i], 14, x, y);
      }
      if (big) {
        const bx = x + 44, by = y - 44;
        nodes += "<circle cx='" + bx + "' cy='" + by + "' r='15' fill='" + (done[i] ? "#3fd36a" : locked ? "#c9ced6" : "#fff4cc") + "' stroke='#3a2a14' stroke-width='3'/>";
        nodes += ico(done[i] ? "check" : locked ? "lock" : ["bell", "bridge", "crown"][i], 20, bx, by);
        if (i === stage && !done[i]) nodes += ico("flag", 34, x - 50, y - 50);
      } else if (i === stage && !done[i]) {
        nodes += "<circle cx='" + x + "' cy='" + y + "' r='14' fill='none' stroke='#fff' stroke-width='2.5'/>";
      }
      if (i === this.pulseIdx) {
        nodes += "<circle cx='" + x + "' cy='" + (y - (big ? 20 : 0)) + "' r='" + (big ? 92 : 17) + "' fill='none' stroke='#fff36a' stroke-width='" + (big ? 8 : 4) + "'><animate attributeName='r' values='" + (big ? "80;100;80" : "14;20;14") + "' dur='0.6s' repeatCount='5'/><animate attributeName='opacity' values='1;0.3;1' dur='0.6s' repeatCount='5'/></circle>";
      }
      void pulse;
      if (big || true) {
        nodes += "<text x='" + x + "' y='" + (y + (big ? 104 : 24)) + "' text-anchor='middle' font-size='" + (big ? 24 : 10) + "' font-weight='900' fill='#fff' stroke='#2a1c0a' stroke-width='" + (big ? 5 : 2.5) + "' paint-order='stroke'>" + L(PLACES[i].sv, PLACES[i].en) + "</text>";
      }
    }
    return "<svg class='bk-chapter-map-svg' viewBox='0 0 " + w + " " + h + "' width='" + w + "' height='" + h + "' style='display:block;border:" + (big ? 6 : 3) + "px solid #6b4a22;border-radius:" + (big ? 30 : 14) + "px;box-shadow:0 6px 22px rgba(0,0,0,0.45);'>" + bg + roads + nodes + "</svg>";
  }

  private flyReward(i: number): void {
    if (typeof document === "undefined" || !document.body) return;
    this.fly?.remove();
    const el = document.createElement("div");
    el.className = "bk-chapter-fly";
    const kind = ["coin", "shard", "key"][i];
    el.innerHTML = icon(kind, 64);
    el.style.cssText = "position:fixed;left:50%;top:46%;z-index:45;pointer-events:none;transform:translate(-50%,-50%) scale(0.4);transition:left 1.3s cubic-bezier(.3,.7,.4,1),top 1.3s cubic-bezier(.3,.7,.4,1),transform 1.3s ease;filter:drop-shadow(0 0 14px #ffe36a);";
    document.body.append(el);
    this.fly = el;
    const target = this.map?.getBoundingClientRect();
    requestAnimationFrame(() => {
      const tx = target ? target.left + target.width * 0.5 : window.innerWidth - 90;
      const ty = target ? target.top + target.height * 0.45 : window.innerHeight - 70;
      el.style.left = tx + "px"; el.style.top = ty + "px";
      el.style.transform = "translate(-50%,-50%) scale(1.25)";
    });
    setTimeout(() => { el.style.transform = "translate(-50%,-50%) scale(0.5)"; el.style.opacity = "0"; el.style.transition += ",opacity 0.4s"; }, 1400);
    setTimeout(() => { el.remove(); if (this.fly === el) this.fly = null; }, 1900);
  }

  update(v: ChapterView): void {
    if (!this.map || !this.card || !this.intro) return;
    const inR1 = isRegion1Stage(v.stageIndex);
    if (!inR1) { this.card.classList.remove("is-visible"); this.map.style.display = "none"; this.card.style.display = "none"; this.intro.style.display = "none"; return; }
    const p = v.progress;
    const s = v.stageIndex;
    const done = this.placeDone(p, s);
    const nowDone = [0, 1, 2].map((i) => this.placeDone(p, i));
    const tNow = typeof performance !== "undefined" ? performance.now() : Date.now();
    if (this.seenDone) {
      for (let i = 0; i < 3; i++) {
        if (nowDone[i] && !this.seenDone[i]) {
          if (i < 2) { this.pulseIdx = i + 1; this.pulseUntil = tNow + 3200; }
          this.flyReward(i);
        }
      }
    }
    this.seenDone = nowDone;
    if (this.pulseIdx >= 0 && tNow > this.pulseUntil) this.pulseIdx = -1;

    const debugMap = typeof location !== 'undefined' && new URLSearchParams(location.search).get('debug') === '1' && typeof window !== 'undefined' && (window as unknown as { __bkShowMap?: boolean }).__bkShowMap === true;
    const fresh = (s === 0 && !p.region1.bellRung && v.shotsTaken === 0) || debugMap;
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    let introVisible = false;
    if (fresh && !this.introDone) {
      if (!this.introShownAt) this.introShownAt = now;
      if (now - this.introShownAt < 7000) {
        introVisible = true;
        this.intro.style.display = "flex";
        this.intro.innerHTML = "<div style='text-align:center;'><div style='color:#fff;font-size:36px;font-weight:900;text-shadow:0 3px 0 #2a1c0a;margin-bottom:12px;display:flex;gap:12px;align-items:center;justify-content:center;'>" + icon("map", 40) + L("Kapitel 1 · Smaragddalen", "Chapter 1 · Emerald Valley") + "</div>" +
          this.mapHtml(p, 0, true) +
          "<div style='margin-top:14px;display:inline-flex;align-items:center;gap:8px;background:#ffcf3a;color:#2a1c0a;font-size:22px;font-weight:900;border-radius:14px;padding:8px 22px;border:3px solid #6b4a22;'>" + icon("play", 24) + (p.region1.bossDefeated || p.region1.completed ? L("Nästa kapitel", "Next chapter") : L("Börja äventyret", "Start the adventure")) + "</div></div>";
      } else { this.introDone = true; }
    }
    if (!introVisible) this.intro.style.display = "none";

    // while the big map is open, hide everything else
    this.map.style.display = introVisible ? "none" : "block";
    this.card.classList.toggle("is-visible", !introVisible);
    this.card.style.display = introVisible ? "none" : "block";
    if (typeof document !== "undefined") {
      document.querySelectorAll<HTMLElement>(".bk-story-quest-hud").forEach((el) => { el.style.visibility = introVisible ? "hidden" : ""; });
    }
    if (introVisible) return;

    this.map.innerHTML = this.mapHtml(p, s, false) +
      "<div style='display:flex;justify-content:flex-end;margin-top:3px;'><button data-chapter-restart style='pointer-events:auto;cursor:pointer;border:2px solid #6b4a22;background:#ffe08a;color:#2a1c0a;font-weight:900;font-size:11px;border-radius:8px;padding:2px 6px;display:inline-flex;align-items:center;gap:4px;'>" + icon("restart", 14) + L("Börja om", "Restart") + "</button></div>";
    const rb = this.map.querySelector<HTMLButtonElement>("[data-chapter-restart]");
    if (rb) rb.onclick = () => this.onRestart?.();

    const kids = v.kids;
    const mark = "<span style='position:absolute;top:-16px;right:-12px;font-size:32px;font-weight:900;color:#ffd21f;text-shadow:0 2px 0 #3a2a14,0 0 6px #000;'>" + (done ? "?" : "!") + "</span>";
    const portrait = "<div style='width:54px;height:54px;border-radius:50%;background:#f2c48a;border:3px solid #6b4a22;position:relative;flex:none;overflow:visible;'>" +
      "<div style='position:absolute;inset:6px 10px 4px;border-radius:50% 50% 40% 40%;background:#ffd9b0;'></div>" +
      "<div style='position:absolute;left:8px;right:8px;top:4px;height:16px;border-radius:12px 12px 4px 4px;background:#6b4422;'></div>" +
      "<div style='position:absolute;left:19px;top:26px;width:4px;height:5px;background:#2a1c0a;border-radius:2px;'></div><div style='position:absolute;right:19px;top:26px;width:4px;height:5px;background:#2a1c0a;border-radius:2px;'></div>" +
      "<div style='position:absolute;left:18px;right:18px;bottom:9px;height:8px;border-radius:0 0 10px 10px;background:#8a5a2b;'></div>" + mark + "</div>";
    const iconsHtml = (arr: string[]) => arr.map((k) => icon(k, kids ? 34 : 26)).join("");
    let body = "";
    if (v.isTraveling) {
      const next = Math.min(2, s);
      body = "<div style='display:flex;align-items:center;gap:8px;color:#fff;font-weight:900;font-size:18px;'>" + icon("arrow", 26) + (kids ? "" : L("På väg till ", "On the way to ")) + L(PLACES[next].sv, PLACES[next].en) + "</div>";
    } else if (done) {
      const t = THANKS[s];
      body = "<div>" + (kids ? "" : "<div style='color:#9ff0b8;font-size:12px;font-weight:900;'>TURE " + L("TACKAR", "THANKS YOU") + "</div>") +
        "<div style='color:#fff;font-size:" + (kids ? 24 : 18) + "px;font-weight:900;'>" + (kids ? L(t.kidsSv, t.kidsEn) : "“" + L(t.sv, t.en) + "”") + "</div>" +
        "<div style='margin-top:2px;display:flex;align-items:center;gap:4px;'>" + iconsHtml(t.icons) + icon(t.reward, kids ? 34 : 26) + (kids ? "" : "<span style='font-size:14px;color:#ffe08a;font-weight:900;margin-left:4px;'>+ " + L(t.rewardName.sv, t.rewardName.en) + "</span>") + "</div></div>";
    } else {
      const g = GIVE[s];
      const help = v.missStreak >= (kids ? 2 : 3);
      body = "<div>" + (kids ? "" : "<div style='color:#ffd21f;font-size:12px;font-weight:900;'>TURE " + L("BER OM HJÄLP", "ASKS FOR HELP") + "</div>") +
        "<div style='color:#fff;font-size:" + (kids ? 24 : 18) + "px;font-weight:900;'>" + (kids ? L(g.kidsSv, g.kidsEn) : "“" + L(g.sv, g.en) + "”") + "</div>" +
        "<div style='margin-top:2px;display:flex;align-items:center;gap:4px;'>" + iconsHtml(g.icons) + "</div>" +
        (help ? "<div style='margin-top:4px;background:#ff8a1f;color:#1a1005;font-weight:900;border-radius:8px;padding:3px 8px;font-size:15px;display:inline-flex;align-items:center;gap:6px;'>" + icon("help", 20) + (kids ? icon("target", 22) : L("Hjälp: sikta på det lysande målet!", "Help: aim at the glowing target!")) + "</div>" : "") +
        "</div>";
    }
    const items = [p.region1.bellRung ? icon("coin", 26) : "", p.region1.tntLeft && p.region1.tntRight ? icon("shard", 26) : "", p.region1.bossDefeated ? icon("key", 26) : ""].join("");
    this.card.innerHTML = "<div style='display:flex;align-items:center;gap:12px;background:rgba(14,22,40,0.88);border:3px solid " + (done ? "#3fd36a" : "#ffd21f") + ";border-radius:16px;padding:8px 16px 8px 10px;box-shadow:0 6px 20px rgba(0,0,0,0.45);'>" +
      portrait + body + (items ? "<div style='margin-left:8px;display:flex;gap:3px;border-left:2px solid rgba(255,255,255,0.25);padding-left:10px;'>" + items + "</div>" : "") + "</div>";
    void v.stageClear;
  }
}
