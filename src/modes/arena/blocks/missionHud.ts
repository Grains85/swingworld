/**
 * What the screen says about the mission, made to be understood without reading: the card (the
 * building's picture, its life bar, the stars still to be had and the balls left before one
 * falls), the three pictures "ball, building, bang" when a mission begins, one big word after a
 * shot, and the stars when the building has come down.
 */
import { L } from "../../../i18n/index";
import type { IconKind } from "./challenges";
import type { PowerBallId } from "./missions";
import { arrowIcon, ballIcon, bangIcon, buildingIcon, goldIcon, heartIcon, powerIcon, starIcon } from "./missionIcons";
import type { WorldId } from "./worlds";

export type MissionView = {
  /** The building's id: a new id is a new mission (the stars are set up again, none falls). */
  id: string;
  kind: IconKind | undefined;
  worldId: WorldId;
  name: string;
  distanceM: number;
  /** 1 untouched, 0 fallen. */
  life: number;
  starsInReach: 1 | 2 | 3;
  ballsBeforeStarFalls: number;
  /** Stars earned in this world, ever. */
  totalStars: number;
  boss: boolean;
  /** The word over the name: what to do with it. */
  verb: string;
  /** Which of the world's challenges it is, from 1, of how many. */
  number: number;
  of: number;
  /** A building gives gold for the power ball; the other challenges have no use for one. */
  usesPower: boolean;
  /** Gold gathered towards the next power ball, 0..1, and the power ball the next shot is played with. */
  gold: number;
  nextPower: PowerBallId;
  power: PowerBallId | null;
};

export type CalloutTone = "hit" | "boom" | "miss" | "fall" | "boss" | "power";

export function powerName(id: PowerBallId): string {
  return id === "bomb" ? L("BOMBBOLL!", "BOMB BALL!") : id === "giant" ? L("JÄTTEBOLL!", "GIANT BALL!") : L("TRIPPELBOLL!", "TRIPLE BALL!");
}

const MAX_BALLS_DRAWN = 6;

const TRAVEL_SHADES: Record<WorldId, readonly string[]> = {
  "gron-borg": ["#5aaa3c", "#4f9a35", "#68b948", "#7a5634"],
  "oken-pyramider": ["#e2cc82", "#dcb46e", "#efdb98", "#c99c55"],
  isrike: ["#9fe0fa", "#7ed4f7", "#eaf6ff", "#5cb9e4"],
  lavaborg: ["#3a2f4d", "#2c2340", "#ff5a1f", "#4b3d63"],
};

const CSS = `
  .bm-card, .bm-callout, .bm-ceremony, .bm-intro {
    --bm: clamp(11px, 1.05vw, 21px);
    font-family: inherit;
    pointer-events: none;
  }
  .bm-card {
    position: relative;
    display: flex;
    align-items: center;
    gap: .75em;
    min-width: 20em;
    padding: .65em .85em;
    font-size: var(--bm);
    color: #fff;
    background: rgba(18, 29, 40, 0.92);
    border: 2px solid #ffd21f;
    border-radius: 4px;
    box-shadow: 0 6px 22px rgba(0, 0, 0, 0.45);
  }
  .bm-card.hidden { display: none; }
  .bm-card.hurt { animation: bm-hurt .38s ease-out; }
  .bm-icon { flex: none; width: 4.6em; height: 4.25em; filter: drop-shadow(0 .14em 0 rgba(0, 0, 0, .55)); }
  .bm-icon svg, .bm-heart svg, .bm-star svg, .bm-ball svg, .bm-pic svg, .bm-cer-star svg, .bm-arrow svg {
    display: block; width: 100%; height: 100%;
  }
  .bm-body { flex: 1; min-width: 0; }
  .bm-verb { font-size: .74em; font-weight: 800; letter-spacing: .16em; text-transform: uppercase; color: #ffd21f; }
  .bm-name { font-size: 1.2em; font-weight: 800; line-height: 1.12; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .bm-life { display: flex; align-items: center; gap: .45em; margin-top: .35em; }
  .bm-heart { flex: none; width: 1.3em; height: 1.16em; }
  .bm-bar { flex: 1; height: .9em; background: #0a121b; border: 2px solid rgba(255, 255, 255, .55); border-radius: 2px; overflow: hidden; }
  .bm-bar i { display: block; height: 100%; width: 100%; background: #5be04a; transition: width .4s cubic-bezier(.2, .9, .3, 1.15), background-color .3s; }
  .bm-dist { flex: none; min-width: 3.3em; text-align: right; font-size: .82em; font-weight: 700; color: #cbd5e1; }
  .bm-row { display: flex; align-items: center; gap: .32em; margin-top: .42em; }
  .bm-star { flex: none; width: 1.55em; height: 1.55em; }
  .bm-star.fall { animation: bm-fall .95s ease-in; }
  .bm-sep { flex: none; width: 2px; height: 1.25em; margin: 0 .35em; background: rgba(255, 255, 255, .25); }
  .bm-ball { flex: none; width: 1.02em; height: 1.02em; }
  .bm-more { font-size: .85em; font-weight: 800; color: #cbd5e1; }
  .bm-card.boss { border-color: #ff4a3a; }
  .bm-card.boss .bm-verb { color: #ff7a6a; }
  .bm-gold { display: flex; align-items: center; gap: .45em; margin-top: .45em; }
  .bm-gold .bm-g { flex: none; width: 1.15em; height: 1.15em; }
  .bm-gold .bm-p { flex: none; width: 1.7em; height: 1.7em; opacity: .55; }
  .bm-gold .bm-g svg, .bm-gold .bm-p svg { display: block; width: 100%; height: 100%; }
  .bm-gold .bm-bar { height: .6em; }
  .bm-gold .bm-bar i { background: #ffd21f; }
  .bm-gold b { display: none; flex: 1; font-size: 1.05em; font-weight: 900; color: #6ee7ff; }
  .bm-gold.ready .bm-bar { display: none; }
  .bm-gold.ready b { display: block; }
  .bm-gold.ready .bm-p { opacity: 1; width: 2.3em; height: 2.3em; animation: bm-ready .8s ease-in-out infinite; }
  @keyframes bm-ready { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.2) rotate(-6deg); } }
  .bm-total {
    position: absolute; top: -.75em; right: -.6em;
    display: flex; align-items: center; gap: .25em;
    padding: .12em .5em .12em .35em;
    font-size: .92em; font-weight: 800; color: #ffd21f;
    background: #121a26; border: 2px solid #ffd21f; border-radius: 2px;
  }
  .bm-total .bm-star { width: 1.05em; height: 1.05em; }

  .bm-callout {
    position: fixed; left: 50%; top: 61%; z-index: 46;
    transform: translate(-50%, -50%) scale(.4);
    font-size: clamp(34px, 6.4vw, 132px); font-weight: 900; letter-spacing: .03em; white-space: nowrap;
    color: #fff; opacity: 0;
    -webkit-text-stroke: .035em #121a26; paint-order: stroke fill;
    text-shadow: 0 .07em 0 #121a26, 0 .12em .35em rgba(0, 0, 0, .55);
  }
  .bm-callout.show { animation: bm-pop 1.55s ease-out forwards; }
  .bm-callout.boss { color: #ff5a4a; }
  .bm-callout.power { color: #6ee7ff; }
  .bm-callout.hit { color: #8dff6b; }
  .bm-callout.boom { color: #ffae2b; }
  .bm-callout.fall { color: #ffd21f; }
  .bm-callout.miss { color: #d5e6ff; font-size: clamp(24px, 4vw, 84px); }

  .bm-ceremony {
    position: fixed; left: 50%; top: 46%; z-index: 47;
    display: none; flex-direction: column; align-items: center; gap: .35em;
    transform: translate(-50%, -50%);
    font-size: var(--bm); color: #fff; text-align: center;
  }
  .bm-ceremony.show { display: flex; animation: bm-cer 3.5s ease forwards; }
  .bm-cer-title {
    font-size: 4.6em; font-weight: 900; line-height: 1; color: #ffd21f;
    -webkit-text-stroke: .035em #121a26; paint-order: stroke fill;
    text-shadow: 0 .07em 0 #121a26, 0 .12em .35em rgba(0, 0, 0, .55);
  }
  .bm-cer-name { font-size: 1.5em; font-weight: 800; text-shadow: 0 .1em .25em rgba(0, 0, 0, .8); }
  .bm-cer-stars { display: flex; gap: .7em; margin-top: .4em; }
  .bm-cer-star { width: 6.4em; height: 6.4em; transform: scale(0); filter: drop-shadow(0 .3em .2em rgba(0, 0, 0, .5)); }
  .bm-ceremony.show .bm-cer-star { animation: bm-star-in .55s cubic-bezier(.2, 1.7, .4, 1) forwards; animation-delay: calc(.45s + var(--i) * .42s); }
  .bm-ceremony.show .bm-cer-star.off { animation-name: bm-star-off; }
  .bm-cer-best {
    margin-top: .5em; padding: .15em .7em; font-size: 1.15em; font-weight: 800;
    color: #1a2432; background: #ffd21f; border-radius: 2px; opacity: 0;
  }
  .bm-ceremony.show .bm-cer-best.on { animation: bm-best 1.6s ease forwards; animation-delay: 1.8s; }

  .bm-intro {
    position: fixed; right: 2vw; bottom: 13vh; z-index: 46; max-width: 29vw;
    display: none; flex-direction: column; align-items: center; gap: .55em;
    transform-origin: bottom right;
    padding: .8em;
    font-size: var(--bm); color: #fff; text-align: center;
    background: rgba(14, 23, 32, .88); border: 2px solid rgba(255, 255, 255, .22); border-radius: 6px;
    box-shadow: 0 8px 30px rgba(0, 0, 0, .5);
  }
  .bm-intro.show { display: flex; animation: bm-intro-in .45s cubic-bezier(.2, 1.3, .4, 1); }
  .bm-intro.short .bm-intro-sub { display: none; }
  .bm-pics { display: flex; align-items: center; gap: 1.1em; }
  .bm-pic { width: 5.6em; height: 5.2em; filter: drop-shadow(0 .16em 0 rgba(0, 0, 0, .55)); animation: bm-turn 2.7s ease-in-out infinite; }
  .bm-pic.ball { width: 3.5em; height: 3.5em; }
  .bm-pic.bang { animation-delay: 1.8s; }
  .bm-pic.building { animation-delay: .9s; }
  .bm-arrow { width: 3.1em; height: 1.9em; opacity: .9; }
  .bm-intro-text { font-size: 1.45em; font-weight: 800; }
  .bm-intro-sub { display: flex; align-items: center; gap: .3em; font-size: 1.05em; font-weight: 700; color: #ffd21f; }
  .bm-intro-sub .bm-star { width: 1.3em; height: 1.3em; }
  .bm-intro-sub .bm-ball { width: .95em; height: .95em; }

  .bm-travel { position: fixed; inset: 0; z-index: 60; display: none; pointer-events: none; font-size: clamp(12px, 1.3vw, 26px); }
  .bm-travel.show { display: block; }
  .bm-travel-grid { position: absolute; inset: 0; display: grid; grid-template: repeat(8, 1fr) / repeat(12, 1fr); }
  .bm-travel-grid i {
    margin: -.5px; transform: scale(0); box-shadow: inset 0 0 0 .22em rgba(0, 0, 0, .12);
    animation: bm-block-in .42s cubic-bezier(.3, 1.3, .5, 1) var(--w) forwards;
  }
  .bm-travel.open .bm-travel-grid i { animation: bm-block-out .42s ease-in calc(.1s + var(--w)) both; }
  .bm-travel.open .bm-travel-text { animation: bm-travel-off .25s ease forwards; }
  .bm-travel-text {
    position: absolute; left: 50%; top: 46%; transform: translate(-50%, -50%); display: flex; flex-direction: column; align-items: center;
    font-weight: 900; line-height: 1.1; white-space: nowrap; color: #ffd21f; opacity: 0;
    padding: .8em 2.2em 1em; background: #121a26; border: .25em solid #ffd21f; border-radius: .4em;
    animation: bm-travel-word .3s ease .55s forwards;
  }
  .bm-travel-text span { font-size: 5em; }
  .bm-travel-text b { font-size: 3em; color: #fff; }
  @keyframes bm-block-in { to { transform: scale(1.02); } }
  @keyframes bm-block-out { from { transform: scale(1.02); } to { transform: scale(0); } }
  @keyframes bm-travel-word { to { opacity: 1; } }
  @keyframes bm-travel-off { from { opacity: 1; } to { opacity: 0; } }
  @keyframes bm-hurt { 0% { transform: translateX(0); } 20% { transform: translateX(-.35em); } 45% { transform: translateX(.3em); } 70% { transform: translateX(-.15em); } 100% { transform: translateX(0); } }
  @keyframes bm-fall { 0% { transform: translateY(0) rotate(0); opacity: 1; } 25% { transform: translateY(-.5em) rotate(-12deg); } 100% { transform: translateY(2.6em) rotate(70deg); opacity: 0; } }
  @keyframes bm-pop {
    0% { opacity: 0; transform: translate(-50%, -50%) scale(.4); }
    14% { opacity: 1; transform: translate(-50%, -50%) scale(1.18); }
    26% { transform: translate(-50%, -50%) scale(1); }
    72% { opacity: 1; transform: translate(-50%, -50%) scale(1); }
    100% { opacity: 0; transform: translate(-50%, -62%) scale(1.04); }
  }
  @keyframes bm-cer { 0% { opacity: 0; } 8% { opacity: 1; } 86% { opacity: 1; } 100% { opacity: 0; } }
  @keyframes bm-star-in { 0% { transform: scale(0) rotate(-40deg); } 100% { transform: scale(1) rotate(0); } }
  @keyframes bm-star-off { 0% { transform: scale(0); } 100% { transform: scale(.72); } }
  @keyframes bm-best { 0% { opacity: 0; transform: scale(.6); } 20% { opacity: 1; transform: scale(1.1); } 30% { transform: scale(1); } 100% { opacity: 1; } }
  @keyframes bm-intro-in { 0% { opacity: 0; transform: translateY(12px) scale(.9); } 100% { opacity: 1; transform: none; } }
  @keyframes bm-turn { 0%, 22%, 100% { transform: scale(1); } 9% { transform: scale(1.22); } }

  @media (max-width: 760px) {
    .bm-card { min-width: 0; }
    .bm-intro { padding: .6em; }
    .bm-intro .bm-pics, .bm-intro .bm-intro-sub { display: none; }
    .bm-pic { width: 4.2em; height: 3.9em; }
    .bm-pic.ball { width: 2.6em; height: 2.6em; }
    .bm-arrow { width: 2em; height: 1.2em; }
  }
`;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, html?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (html !== undefined) node.innerHTML = html;
  return node;
}

export class MissionHud {
  /** The mission card: BlocksHud sets it in its column. Null where there is no page (the tests). */
  readonly card: HTMLDivElement | null = null;

  private styleEl: HTMLStyleElement | null = null;
  private iconEl: HTMLDivElement | null = null;
  private nameEl: HTMLDivElement | null = null;
  private verbEl: HTMLDivElement | null = null;
  private barFill: HTMLElement | null = null;
  private distEl: HTMLSpanElement | null = null;
  private rowEl: HTMLDivElement | null = null;
  private goldEl: HTMLDivElement | null = null;
  private shownPower = "";
  private totalEl: HTMLDivElement | null = null;
  private calloutEl: HTMLDivElement | null = null;
  private ceremonyEl: HTMLDivElement | null = null;
  private introEl: HTMLDivElement | null = null;
  private travelEl: HTMLDivElement | null = null;
  private travelTimer: ReturnType<typeof setTimeout> | null = null;
  private introTimer: ReturnType<typeof setTimeout> | null = null;

  private shownId = "";
  private shownIcon = "";
  private shownStars = 0;
  private shownBalls = -1;
  private shownLife = 1;

  constructor() {
    if (typeof document === "undefined" || !document.body) return;
    const style = document.createElement("style");
    style.textContent = CSS;
    document.head.appendChild(style);
    this.styleEl = style;

    const card = el("div", "bm-card hidden");
    this.iconEl = el("div", "bm-icon");
    const body = el("div", "bm-body");
    this.verbEl = el("div", "bm-verb");
    this.nameEl = el("div", "bm-name");
    const life = el("div", "bm-life");
    const bar = el("div", "bm-bar");
    this.barFill = document.createElement("i");
    bar.appendChild(this.barFill);
    this.distEl = el("span", "bm-dist");
    life.append(el("span", "bm-heart", heartIcon()), bar, this.distEl);
    this.rowEl = el("div", "bm-row");
    this.goldEl = el("div", "bm-gold", `<span class="bm-g">${goldIcon()}</span><span class="bm-bar"><i></i></span><span class="bm-p"></span><b></b>`);
    body.append(this.verbEl, this.nameEl, life, this.rowEl, this.goldEl);
    this.totalEl = el("div", "bm-total");
    card.append(this.iconEl, body, this.totalEl);
    this.card = card;

    this.calloutEl = el("div", "bm-callout");
    this.ceremonyEl = el("div", "bm-ceremony");
    this.introEl = el("div", "bm-intro");
    this.travelEl = el("div", "bm-travel");
    document.body.append(this.calloutEl, this.ceremonyEl, this.introEl, this.travelEl);
  }

  /** The card as the mission stands; null hides it (the range, or nothing left to bring down). */
  setMission(view: MissionView | null): void {
    const card = this.card;
    if (!card || !this.iconEl || !this.nameEl || !this.verbEl || !this.barFill || !this.distEl || !this.rowEl || !this.totalEl) return;
    card.classList.toggle("hidden", view === null);
    if (!view) {
      this.shownId = "";
      return;
    }
    const fresh = view.id !== this.shownId;
    const iconKey = view.kind + "/" + view.worldId;
    if (fresh || iconKey !== this.shownIcon) {
      this.iconEl.innerHTML = buildingIcon(view.kind, view.worldId);
      this.shownIcon = iconKey;
    }
    this.verbEl.textContent = view.number + "/" + view.of + " · " + view.verb;
    card.classList.toggle("boss", view.boss);
    if (this.goldEl) {
      this.goldEl.style.display = view.usesPower ? "" : "none";
      const drawn = view.power ?? view.nextPower;
      this.goldEl.classList.toggle("ready", view.power !== null);
      const pic = this.goldEl.querySelector(".bm-p");
      if (pic && drawn !== this.shownPower) pic.innerHTML = powerIcon(drawn);
      this.shownPower = drawn;
      const fill = this.goldEl.querySelector<HTMLElement>("i");
      if (fill) fill.style.width = Math.round(Math.min(1, view.gold) * 100) + "%";
      const word = this.goldEl.querySelector("b");
      if (word) word.textContent = powerName(drawn);
    }
    this.nameEl.textContent = view.name;
    this.distEl.textContent = Math.round(view.distanceM) + " m";

    const life = Math.min(1, Math.max(0, view.life));
    this.barFill.style.width = (life * 100).toFixed(1) + "%";
    this.barFill.style.backgroundColor = life > 0.55 ? "#5be04a" : life > 0.28 ? "#ffd21f" : "#ff4a3a";
    if (!fresh && life < this.shownLife - 0.004) {
      card.classList.remove("hurt");
      void card.offsetWidth; // the shake plays again
      card.classList.add("hurt");
    }
    this.shownLife = life;

    const balls = view.ballsBeforeStarFalls;
    if (fresh || view.starsInReach !== this.shownStars || balls !== this.shownBalls) {
      const fell = !fresh && view.starsInReach < this.shownStars;
      let html = "";
      for (let i = 0; i < 3; i++) {
        const on = i < view.starsInReach;
        // the star that has just been lost is seen to fall, and leaves its hollow behind
        const falling = fell && i >= view.starsInReach && i < this.shownStars;
        html += falling
          ? `<span class="bm-star" style="position:relative">${starIcon(false)}<span class="bm-star fall" style="position:absolute;inset:0">${starIcon(true)}</span></span>`
          : `<span class="bm-star">${starIcon(on)}</span>`;
      }
      if (balls > 0) {
        html += `<span class="bm-sep"></span>`;
        for (let i = 0; i < Math.min(balls, MAX_BALLS_DRAWN); i++) html += `<span class="bm-ball">${ballIcon()}</span>`;
        if (balls > MAX_BALLS_DRAWN) html += `<span class="bm-more">+${balls - MAX_BALLS_DRAWN}</span>`;
      }
      this.rowEl.innerHTML = html;
      if (fell) {
        // the falling copy has done its fall
        const row = this.rowEl;
        setTimeout(() => row.querySelectorAll(".bm-star.fall").forEach((n) => n.remove()), 950);
      }
      this.shownStars = view.starsInReach;
      this.shownBalls = balls;
    }
    this.totalEl.innerHTML = `<span class="bm-star">${starIcon(true)}</span>${view.totalStars}`;
    this.shownId = view.id;
  }

  /** One big word after a shot. */
  callout(tone: CalloutTone, text: string): void {
    const node = this.calloutEl;
    if (!node) return;
    if (tone === "boss" || tone === "power") this.ceremonyEl?.classList.remove("show");
    node.className = "bm-callout " + tone;
    node.textContent = text;
    void node.offsetWidth;
    node.classList.add("show");
  }

  /** The building is down: its name and its stars, one after another. */
  ceremony(stars: number, name: string, newBest: boolean, title: string): void {
    const node = this.ceremonyEl;
    if (!node) return;
    this.hideIntro();
    this.calloutEl?.classList.remove("show");
    let starsHtml = "";
    for (let i = 0; i < 3; i++) {
      starsHtml += `<span class="bm-cer-star${i < stars ? "" : " off"}" style="--i:${i}">${starIcon(i < stars)}</span>`;
    }
    node.innerHTML =
      `<div class="bm-cer-title">${title}</div>` +
      `<div class="bm-cer-name"></div>` +
      `<div class="bm-cer-stars">${starsHtml}</div>` +
      `<div class="bm-cer-best${newBest ? " on" : ""}">${L("Nytt rekord!", "New best!")}</div>`;
    const nameEl = node.querySelector(".bm-cer-name");
    if (nameEl) nameEl.textContent = name;
    node.classList.remove("show");
    void node.offsetWidth;
    node.classList.add("show");
  }

  /**
   * The three pictures: ball, building, bang. Long (the first mission): with the words and the
   * rule of the stars under them, and it stays until the first swing or eight seconds. Short
   * (every mission after): the pictures and the building's name for three seconds.
   */
  intro(kind: IconKind | undefined, worldId: WorldId, name: string, long: boolean, task: string | null = null): void {
    const node = this.introEl;
    if (!node) return;
    this.calloutEl?.classList.remove("show");
    this.ceremonyEl?.classList.remove("show");
    const pics =
      `<span class="bm-pic ball">${ballIcon()}</span>` +
      `<span class="bm-arrow">${arrowIcon()}</span>` +
      `<span class="bm-pic building">${buildingIcon(kind, worldId)}</span>` +
      `<span class="bm-arrow">${arrowIcon()}</span>` +
      `<span class="bm-pic bang">${bangIcon()}</span>`;
    const star = `<span class="bm-star">${starIcon(true)}</span>`;
    const ball = `<span class="bm-ball">${ballIcon()}</span>`;
    node.innerHTML =
      `<div class="bm-pics">${pics}</div>` +
      `<div class="bm-intro-text"></div>` +
      `<div class="bm-intro-sub">${ball}${ball} = ${star}${star}${star}<span>&nbsp;${L("Få bollar ger flest stjärnor", "Few balls give the most stars")}</span></div>`;
    const text = node.querySelector(".bm-intro-text");
    if (text) {
      text.textContent = long
        ? task ?? L("Slå bollen på huset med pilen – tills det rasar!", "Hit the building under the arrow – until it falls!")
        : name;
    }
    node.classList.toggle("short", !long);
    node.classList.remove("show");
    void node.offsetWidth;
    node.classList.add("show");
    if (this.introTimer) clearTimeout(this.introTimer);
    this.introTimer = setTimeout(() => this.hideIntro(), long ? 5500 : 3000);
  }

  /** Blocks in the next world's colours close over the screen and say where we are going. They stay until arrive(). */
  travel(worldId: WorldId, name: string, title = L("NY VÄRLD!", "NEW WORLD!")): void {
    const node = this.travelEl;
    if (!node) return;
    this.clear();
    const shades = TRAVEL_SHADES[worldId];
    const cols = 12;
    const rows = 8;
    let cells = "";
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const shade = shades[(x * 7 + y * 5 + ((x * y) % 3)) % shades.length];
        // from the lower left corner to the upper right
        const wait = ((x / cols + (rows - 1 - y) / rows) * 0.32).toFixed(2);
        cells += `<i style="background:${shade};--w:${wait}s"></i>`;
      }
    }
    node.innerHTML =
      `<div class="bm-travel-grid">${cells}</div>` +
      `<div class="bm-travel-text"><span>${title}</span><b></b></div>`;
    const word = node.querySelector("b");
    if (word) word.textContent = name;
    if (this.travelTimer) clearTimeout(this.travelTimer);
    node.classList.remove("show", "open");
    void node.offsetWidth;
    node.classList.add("show");
  }

  /** The new world stands: the blocks open on it. */
  arrive(): void {
    const node = this.travelEl;
    if (!node) return;
    node.classList.add("open");
    if (this.travelTimer) clearTimeout(this.travelTimer);
    this.travelTimer = setTimeout(() => {
      node.classList.remove("show", "open");
      node.innerHTML = "";
    }, 1200);
  }

  hideIntro(): void {
    if (this.introTimer) clearTimeout(this.introTimer);
    this.introTimer = null;
    this.introEl?.classList.remove("show");
  }

  /** Nothing of a mission is left on the screen (the world is built again, the game is left). */
  clear(): void {
    this.hideIntro();
    this.calloutEl?.classList.remove("show");
    this.ceremonyEl?.classList.remove("show");
  }

  dispose(): void {
    this.clear();
    this.card?.remove();
    this.calloutEl?.remove();
    this.ceremonyEl?.remove();
    this.introEl?.remove();
    if (this.travelTimer) clearTimeout(this.travelTimer);
    this.travelEl?.remove();
    this.styleEl?.remove();
  }
}
