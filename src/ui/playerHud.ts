// ============================================================================
// What the saved player sees of their own progress: after every swing a small
// card with their name, rank and coins (after a hit, how far it is to the next
// find in that game's world); a banner for a new sticker, a new rank, a new
// find and for the moment the game has learnt how they swing; and the sticker
// book (everyone saved, their coins, rank, stickers and what they have found in
// each world).
//
// Its own element and its own styles, so no game's screen has to make room: the
// card sits above the hint line for a few seconds and takes no clicks away
// from the game. Where there is no page (the Node tests) it does nothing.
// ============================================================================
import { getLocale } from "../i18n/index";
import { specialBall } from "../core/specialBalls";
import { COLLECTION_WORLDS, foundCount, hitsToNext, type CollectionStep } from "../core/collection";
import { findArt } from "./collectionArt";
import { playerIdFor, levelFor, listPlayers, nextLevel, STICKERS, SWINGS_TO_CALIBRATE, type HitOutcome, type Level, type PlayerRecord, type Sticker, type SwingOutcome } from "../core/players";

const CARD_MS = 3400;
const BANNER_MS = 3000;

const CSS = `
.sw-players { position: fixed; inset: 0; pointer-events: none; z-index: 40; font-family: inherit; }
.sw-card { position: absolute; left: 50%; bottom: clamp(118px, 14vh, 170px); transform: translate(-50%, 10px); opacity: 0; transition: opacity .22s ease, transform .22s ease;
  display: flex; align-items: center; gap: 14px; padding: 9px 18px 9px 12px; border-radius: 999px; pointer-events: none;
  background: rgba(14, 22, 36, 0.86); border: 1.5px solid rgba(255, 248, 220, 0.28); color: #fffaf0; box-shadow: 0 8px 26px rgba(0,0,0,.35); }
.sw-card.show { opacity: 1; transform: translate(-50%, 0); pointer-events: auto; cursor: pointer; }
/* The Story ball sits 12.7% above the bottom edge. Keep its lane clear. */
body[data-mode="blockkaos-story"] .sw-card { bottom: 5vh; padding-block: .35vh; }
.sw-card .sw-dot { width: 16px; height: 16px; border-radius: 50%; flex: none; box-shadow: 0 0 0 2px rgba(255,255,255,.35); }
.sw-card b { font-size: clamp(1rem, 1.3vw, 1.35rem); font-weight: 800; white-space: nowrap; }
.sw-card span { font-size: clamp(.82rem, 1vw, 1.05rem); font-weight: 700; opacity: .82; white-space: nowrap; }
.sw-card em { font-style: normal; font-size: clamp(1rem, 1.3vw, 1.35rem); font-weight: 800; color: #ffd257; white-space: nowrap; font-variant-numeric: tabular-nums; }
.sw-card em small { font-size: .78em; color: #9df3a8; margin-left: 6px; }
.sw-coin { display: inline-block; width: .95em; height: .95em; margin-right: .3em; vertical-align: -0.12em; border-radius: 50%;
  background: radial-gradient(circle at 35% 30%, #fff3b0 0 18%, #ffd257 38%, #e2a21c 100%); box-shadow: inset 0 0 0 .09em #b8790c, 0 1px 2px rgba(0,0,0,.4); }
.sw-card .sw-bar { width: 86px; height: 7px; border-radius: 4px; background: rgba(255,255,255,.16); overflow: hidden; }
.sw-card .sw-bar u { display: block; height: 100%; background: #ffd257; border-radius: 4px; text-decoration: none; }
.sw-banner { position: absolute; left: 50%; top: 22%; transform: translate(-50%, -14px) scale(.94); opacity: 0; transition: opacity .25s ease, transform .25s cubic-bezier(.2,1.4,.4,1);
  display: flex; align-items: center; gap: 18px; padding: 16px 30px 16px 20px; border-radius: 18px; max-width: min(820px, calc(100% - 40px));
  background: linear-gradient(180deg, rgba(40, 30, 74, .95), rgba(22, 18, 48, .95)); border: 2px solid #ffd257; color: #fffaf0; box-shadow: 0 14px 44px rgba(0,0,0,.45); }
.sw-banner.show { opacity: 1; transform: translate(-50%, 0) scale(1); }
.sw-banner .sw-icon { font-size: clamp(2.4rem, 4vw, 4rem); line-height: 1; }
.sw-banner .sw-icon .sw-art { display: block; width: clamp(4.4rem, 7vw, 7rem); height: clamp(4.4rem, 7vw, 7rem); }
.sw-banner .sw-icon .sw-art-emoji { font-size: clamp(3.6rem, 6vw, 6rem); line-height: clamp(4.4rem, 7vw, 7rem); text-align: center; }
.sw-banner strong { display: block; font-size: clamp(.9rem, 1.1vw, 1.15rem); font-weight: 800; letter-spacing: .06em; text-transform: uppercase; color: #ffd257; }
.sw-banner p { margin: 2px 0 0; font-size: clamp(1.3rem, 2vw, 2.1rem); font-weight: 800; }
/* Leave the sight line to the target clear while a reward is shown. */
@media (min-width: 760px) {
  .sw-banner { left: 16px; top: auto; bottom: 17%; transform: translateY(10px);
    padding: 9px 14px; gap: 10px; max-width: 29vw; border-radius: 9px; }
  .sw-banner.show { transform: none; }
  .sw-banner strong { font-size: clamp(10px, .85vw, 15px); }
  .sw-banner p { font-size: clamp(14px, 1.15vw, 21px); }
  .sw-banner .sw-icon { font-size: 28px; }
  .sw-banner .sw-icon .sw-art { width: 44px; height: 44px; }
  .sw-banner .sw-icon .sw-art-emoji { font-size: 32px; line-height: 44px; }
}
.sw-book { position: absolute; inset: 0; display: none; align-items: center; justify-content: center; background: rgba(8, 10, 20, .72); pointer-events: auto; }
.sw-book.show { display: flex; }
.sw-book-panel { width: min(1560px, calc(100% - 48px)); max-height: calc(100% - 48px); overflow: auto; padding: 26px 30px; border-radius: 20px;
  background: rgba(20, 26, 44, .97); border: 1.5px solid rgba(255, 248, 220, .25); color: #fffaf0; }
.sw-book-panel h2 { margin: 0 0 4px; font-size: clamp(1.4rem, 2vw, 2rem); }
.sw-book-panel > p { margin: 0 0 18px; opacity: .75; font-weight: 600; }
.sw-book-player { padding: 14px 0; border-top: 1px solid rgba(255,255,255,.12); }
.sw-book-player header { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px 18px; margin-bottom: 10px; }
.sw-book-player header b { font-size: clamp(1.1rem, 1.5vw, 1.5rem); }
.sw-book-player header span { opacity: .8; font-weight: 700; }
.sw-book-player header em { font-style: normal; color: #ffd257; font-weight: 800; }
.sw-stickers { display: grid; grid-template-columns: repeat(auto-fill, minmax(132px, 1fr)); gap: 8px; }
.sw-sticker { display: flex; align-items: center; gap: 8px; padding: 8px 10px; border-radius: 12px; background: rgba(255,255,255,.07); font-weight: 700; font-size: .92rem; }
.sw-sticker.off { opacity: .32; filter: grayscale(1); }
.sw-sticker i { font-style: normal; font-size: 1.5rem; }
.sw-worlds { display: grid; grid-template-columns: repeat(auto-fill, minmax(400px, 1fr)); gap: 10px; margin-top: 12px; }
.sw-world { padding: 10px 12px 8px; border-radius: 14px; background: rgba(255,255,255,.06); }
.sw-world h3 { display: flex; align-items: baseline; gap: 8px; margin: 0 0 6px; font-size: 1rem; font-weight: 800; }
.sw-world h3 span { margin-left: auto; font-size: .85rem; font-weight: 700; opacity: .75; }
.sw-world h3 em { font-style: normal; color: #ffd257; font-variant-numeric: tabular-nums; }
.sw-finds { display: grid; grid-template-columns: repeat(8, 1fr); gap: 4px; }
.sw-find { min-width: 0; text-align: center; font-size: .66rem; font-weight: 700; line-height: 1.15; }
.sw-find .sw-art { display: block; width: 100%; max-width: 58px; aspect-ratio: 1; margin: 0 auto 2px; }
.sw-find .sw-art-emoji { font-size: 2.3rem; line-height: 58px; height: 58px; aspect-ratio: auto; }
.sw-find b { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 700; }
.sw-find.off .sw-art { filter: brightness(0) invert(1); opacity: .2; }
.sw-find.off b { opacity: .4; }
`;

/** `art`: markup of the game's own making (a find's picture) shown in place of the icon. */
type Banner = { ballOwner?: string; icon: string; art?: string; title: string; text: string };

const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);

export class PlayerHud {
  private readonly root: HTMLElement | null = null;
  private readonly card: HTMLElement | null = null;
  private readonly banner: HTMLElement | null = null;
  private readonly book: HTMLElement | null = null;
  private cardTimer: number | null = null;
  private bannerTimer: number | null = null;
  private ballTurn: { seat: number; name: string; id: string } | null = null;
  private showingBall: Banner | null = null;
  private readonly banners: Banner[] = [];

  constructor() {
    if (typeof document === "undefined" || !document.body || typeof document.createElement !== "function" || !document.head) return;
    const style = document.createElement("style");
    style.textContent = CSS;
    document.head.appendChild(style);
    const root = document.createElement("div");
    root.className = "sw-players";
    root.innerHTML = '<div class="sw-card" data-sw-card></div><div class="sw-banner" data-sw-banner></div><div class="sw-book" data-sw-book></div>';
    document.body.appendChild(root);
    this.root = root;
    this.card = root.querySelector<HTMLElement>("[data-sw-card]");
    this.banner = root.querySelector<HTMLElement>("[data-sw-banner]");
    this.book = root.querySelector<HTMLElement>("[data-sw-book]");
    this.card?.addEventListener("click", () => this.toggleBook(true));
    this.book?.addEventListener("click", () => this.toggleBook(false));
  }

  private sv(): boolean {
    return getLocale() === "sv";
  }

  private nameOf(p: PlayerRecord, seat: number): string {
    return p.name || (this.sv() ? "Spelare " : "Player ") + (seat + 1);
  }

  /** A swing has been played: the player's card, and whatever the swing brought. */
  swing(seat: number, color: string, out: SwingOutcome, measured: boolean): void {
    if (!this.root) return;
    const sv = this.sv();
    let note = "";
    if (out.calibrated) {
      this.queue({ icon: "📏", title: this.nameOf(out.player, seat), text: sv ? "Nu vet spelet hur du svingar!" : "The game now knows how you swing!" });
    } else if (measured && out.swingsToCalibrate > 0) {
      const done = SWINGS_TO_CALIBRATE - out.swingsToCalibrate;
      note = sv ? `Mäter din sving ${done}/${SWINGS_TO_CALIBRATE}` : `Measuring your swing ${done}/${SWINGS_TO_CALIBRATE}`;
    }
    this.showCard(seat, color, out.player, out.coins, note);
    this.celebrate(out.player, seat, out.stickers, out.levelUp, out.balls);
  }

  /** Coins or a hit from the game itself. */
  reward(seat: number, color: string, out: HitOutcome): void {
    if (!this.root) return;
    if (out.coins > 0) this.showCard(seat, color, out.player, out.coins, out.collection ? this.collectionNote(out.collection) : "");
    if (out.collection) this.found(out.player, seat, out.collection);
    this.celebrate(out.player, seat, out.stickers, out.levelUp, out.balls);
  }

  /** On the card after a hit: how much of the world is found, and how far it is to the next find. */
  private collectionNote(step: CollectionStep): string {
    const sv = this.sv();
    const w = step.world;
    const have = `${w.icon} ${step.have}/${w.finds.length}`;
    if (step.left === null) return have;
    return sv
      ? `${have} · ${step.left} ${step.left === 1 ? "träff" : "träffar"} till nästa ${w.svOne}`
      : `${have} · ${step.left} ${step.left === 1 ? "hit" : "hits"} to the next ${w.enOne}`;
  }

  /** A banner for what a hit found, and one more when it was the last of its world. */
  private found(p: PlayerRecord, seat: number, step: CollectionStep): void {
    const sv = this.sv();
    const w = step.world;
    for (const f of step.found) {
      this.queue({ icon: w.icon, art: findArt(f.look), title: (sv ? w.svFound : w.enFound) + " · " + this.nameOf(p, seat), text: sv ? f.sv : f.en });
    }
    if (step.complete) this.queue({ icon: w.icon, title: this.nameOf(p, seat), text: sv ? `${w.sv} är komplett!` : `${w.en} is complete!` });
  }

  private celebrate(p: PlayerRecord, seat: number, stickers: Sticker[], levelUp: Level | null, balls: string[]): void {
    const sv = this.sv();
    for (const s of stickers) this.queue({ icon: s.icon, title: (sv ? "Nytt klistermärke · " : "New sticker · ") + this.nameOf(p, seat), text: sv ? s.sv : s.en });
    if (levelUp) this.queue({ icon: "⭐", title: (sv ? "Ny nivå · " : "New level · ") + this.nameOf(p, seat), text: sv ? levelUp.sv : levelUp.en });
    for (const id of balls) {
      const ball = specialBall(id);
      if (!ball) continue;
      this.queue({
        ballOwner: p.id,
        icon: ball.icon,
        title: (sv ? "Specialboll till nästa golfslag · " : "Special ball for the next golf swing · ") + this.nameOf(p, seat),
        text: sv ? `${ball.sv}: ${ball.svNote}` : `${ball.en}: ${ball.enNote}`,
      });
    }
  }

  private showCard(seat: number, color: string, p: PlayerRecord, gained: number, note: string): void {
    if (!this.card) return;
    const sv = this.sv();
    const level = levelFor(p.coins);
    const next = nextLevel(p.coins);
    const owner = document.body?.classList?.contains?.("bb-active") ? (sv ? "Belöning · " : "Reward · ") : "";
    const share = next ? (p.coins - level.coins) / Math.max(1, next.level.coins - level.coins) : 1;
    this.card.innerHTML =
      `<i class="sw-dot" style="background:${esc(color)}"></i><b>${owner}${esc(this.nameOf(p, seat))}</b>` +
      `<span>${esc(note || (sv ? level.sv : level.en))}</span>` +
      `<div class="sw-bar"><u style="width:${Math.round(Math.max(0, Math.min(1, share)) * 100)}%"></u></div>` +
      `<em><i class="sw-coin"></i>${p.coins}${gained > 0 ? `<small>+${gained}</small>` : ""}</em>`;
    this.card.classList.add("show");
    if (this.cardTimer !== null) window.clearTimeout(this.cardTimer);
    this.cardTimer = window.setTimeout(() => this.card?.classList.remove("show"), CARD_MS);
  }

  clearNotifications(): void {
    if (this.cardTimer !== null) window.clearTimeout(this.cardTimer);
    if (this.bannerTimer !== null) window.clearTimeout(this.bannerTimer);
    this.cardTimer = this.bannerTimer = null;
    this.banners.length = 0;
    this.ballTurn = null;
    this.showingBall = null;
    this.card?.classList.remove("show");
    this.banner?.classList.remove("show");
  }

  /** A golf reward can arrive during flight, or just before the turn rotates.
   * Keep it for its owner without delaying stickers, coins or discoveries. */
  setBallTurn(seat: number, name: string): void {
    if (this.ballTurn?.seat === seat && this.ballTurn.name === name) return;
    this.ballTurn = { seat, name, id: playerIdFor(name, seat) };
    if (this.showingBall && this.showingBall.ballOwner !== this.ballTurn.id) {
      this.banners.unshift(this.showingBall);
      this.showingBall = null;
      this.banner?.classList.remove("show");
      if (this.bannerTimer !== null) window.clearTimeout(this.bannerTimer);
      this.bannerTimer = null;
    }
    if (this.bannerTimer === null && this.banners.length) this.nextBanner();
  }

  private queue(b: Banner): void {
    this.banners.push(b);
    if (this.bannerTimer === null) this.nextBanner();
  }

  private nextBanner(): void {
    const el = this.banner;
    const index = this.banners.findIndex(b => !b.ballOwner || !this.ballTurn || b.ballOwner === this.ballTurn.id);
    const b = index < 0 ? undefined : this.banners.splice(index, 1)[0];
    if (!el || !b) {
      this.bannerTimer = null;
      return;
    }
    this.showingBall = b.ballOwner ? b : null;
    el.innerHTML = `<div class="sw-icon">${b.art ?? esc(b.icon)}</div><div><strong>${esc(b.title)}</strong><p>${esc(b.text)}</p></div>`;
    el.classList.add("show");
    this.bannerTimer = window.setTimeout(() => {
      this.showingBall = null;
      el.classList.remove("show");
      this.bannerTimer = window.setTimeout(() => this.nextBanner(), 320);
    }, BANNER_MS);
  }

  get bookOpen(): boolean {
    return this.book?.classList.contains("show") === true;
  }

  /** A player's worlds in the book: every find there is, the ones not found yet as shapes without a name. */
  private worldsOf(p: PlayerRecord): string {
    const sv = this.sv();
    return COLLECTION_WORLDS.map((w) => {
      const hits = p.finds[w.id] ?? 0;
      const have = foundCount(w, hits);
      const left = hitsToNext(w, hits);
      const next =
        left === null
          ? sv ? "Komplett!" : "Complete!"
          : sv ? `${left} ${left === 1 ? "träff" : "träffar"} till nästa` : `${left} ${left === 1 ? "hit" : "hits"} to the next`;
      const finds = w.finds
        .map((f, i) => `<div class="sw-find${i < have ? "" : " off"}">${findArt(f.look)}<b>${i < have ? esc(sv ? f.sv : f.en) : "?"}</b></div>`)
        .join("");
      return `<div class="sw-world"><h3>${esc(w.icon)} ${esc(sv ? w.sv : w.en)} <em>${have}/${w.finds.length}</em><span>${esc(next)}</span></h3><div class="sw-finds">${finds}</div></div>`;
    }).join("");
  }

  /** The sticker book: everyone saved, latest player first. */
  toggleBook(show = !this.bookOpen): void {
    if (!this.book) return;
    if (!show) {
      this.book.classList.remove("show");
      return;
    }
    const sv = this.sv();
    const players = listPlayers().filter((p) => p.totalShots > 0);
    const rows = players
      .map((p) => {
        const level = levelFor(p.coins);
        const next = nextLevel(p.coins);
        const name = p.name || (sv ? "Spelare " : "Player ") + p.id.replace("seat-", "");
        const swing =
          p.referenceBallSpeedMs !== null
            ? (sv ? "Sving " : "Swing ") + Math.round(p.referenceBallSpeedMs * 3.6) + " km/h"
            : sv ? "Sving inte mätt än" : "Swing not measured yet";
        const stickers = STICKERS.map((s) => `<div class="sw-sticker${p.stickers.includes(s.id) ? "" : " off"}"><i>${esc(s.icon)}</i>${esc(sv ? s.sv : s.en)}</div>`).join("");
        return (
          `<section class="sw-book-player"><header><b>${esc(name)}</b><span>${esc(sv ? level.sv : level.en)}</span><em><i class="sw-coin"></i>${p.coins}</em>` +
          `<span>${next ? esc((sv ? "Nästa nivå om " : "Next level in ") + next.coinsLeft + (sv ? " mynt" : " coins")) : ""}</span>` +
          `<span>${p.totalShots} ${sv ? "slag" : "swings"}</span><span>${esc(swing)}</span></header><div class="sw-stickers">${stickers}</div>` +
          `<div class="sw-worlds">${this.worldsOf(p)}</div></section>`
        );
      })
      .join("");
    this.book.innerHTML =
      `<div class="sw-book-panel"><h2>${sv ? "Klistermärkesboken" : "The sticker book"}</h2>` +
      `<p>${sv ? "Ett mynt för varje slag, fler för träffar. Varje träff i en värld är ett steg mot nästa fynd där. Slå en boll eller klicka för att stänga." : "A coin for every swing, more for hits. Every hit in a world is a step towards the next find there. Hit a ball or click to close."}</p>` +
      (rows || `<p>${sv ? "Ingen har spelat än." : "Nobody has played yet."}</p>`) +
      `</div>`;
    this.book.classList.add("show");
  }
}
