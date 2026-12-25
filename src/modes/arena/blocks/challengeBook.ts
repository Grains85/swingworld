/**
 * The book of challenges: every challenge of every world on one spread, with its picture, its name
 * and the stars it has given. A click on one goes straight to it. Nothing is locked.
 */
import { L } from "../../../i18n/index";
import { CHALLENGES, challengeName, iconOf } from "./challenges";
import { buildingIcon, starIcon } from "./missionIcons";
import { WORLD_THEMES, type WorldId } from "./worlds";

const PAGE: Record<WorldId, { back: string; tile: string; edge: string }> = {
  "gron-borg": { back: "#2f6b32", tile: "#1f4a24", edge: "#7fd05c" },
  "oken-pyramider": { back: "#a8652f", tile: "#6e3d1b", edge: "#ffd58a" },
  isrike: { back: "#2f6da8", tile: "#1b4470", edge: "#b5e6ff" },
  lavaborg: { back: "#4a2436", tile: "#2a1522", edge: "#ff7a3a" },
};

const CSS = `
  .bk { position: fixed; inset: 0; z-index: 70; display: none; align-items: center; justify-content: center; padding: 1.2vmin;
    background: rgba(8, 13, 20, .78); font-family: inherit; color: #fff; font-size: min(1.12vw, 1.75vh); }
  .bk.show { display: flex; }
  .bk-spread { width: 100%; max-width: 88em; max-height: 100%; overflow: auto; padding: 1.2em 1.5em 1.5em; box-sizing: border-box;
    background: #17212e; border: .22em solid #ffd21f; border-radius: .5em; box-shadow: 0 1em 4em rgba(0, 0, 0, .6); }
  .bk-top { display: flex; align-items: center; gap: 1.2em; margin-bottom: 1em; }
  .bk-top h2 { margin: 0; flex: 1; font-size: 2.1em; font-weight: 900; line-height: 1.1; }
  .bk-sum { display: flex; align-items: center; gap: .3em; font-size: 1.7em; font-weight: 900; color: #ffd21f; }
  .bk-sum svg { width: 1.2em; height: 1.2em; display: block; }
  .bk-close { width: 2.4em; height: 2.4em; font: inherit; font-size: 1.4em; font-weight: 900; line-height: 1; cursor: pointer;
    color: #1a2432; background: #ffd21f; border: .14em solid #7a4b00; border-radius: .25em; }
  .bk-pages { display: grid; grid-template-columns: 1fr 1fr; gap: 1em; }
  .bk-page { padding: .8em; border-radius: .35em; }
  .bk-page h3 { display: flex; justify-content: space-between; align-items: center; margin: 0 0 .55em; font-size: 1.4em; font-weight: 900; line-height: 1.15; }
  .bk-page h3 span { display: flex; align-items: center; gap: .25em; font-size: .85em; }
  .bk-page h3 svg { width: 1.1em; height: 1.1em; display: block; }
  .bk-tiles { display: grid; grid-template-columns: repeat(4, 1fr); gap: .6em; }
  .bk-tile { position: relative; display: flex; flex-direction: column; align-items: center; gap: .3em; min-width: 0; padding: .65em .3em .6em;
    font: inherit; color: #fff; cursor: pointer; border: .18em solid transparent; border-radius: .3em; transition: transform .12s ease; }
  .bk-tile:hover, .bk-tile:focus-visible { transform: scale(1.05); border-color: #fff; outline: none; }
  .bk-tile.here { border-color: #ffd21f; }
  .bk-num { position: absolute; top: .3em; left: .45em; font-size: 1.05em; font-weight: 900; opacity: .85; }
  .bk-pic { width: 4.5em; height: 4.15em; }
  .bk-pic svg { display: block; width: 100%; height: 100%; }
  .bk-name { max-width: 100%; font-size: 1.05em; font-weight: 800; text-align: center; line-height: 1.12; overflow-wrap: anywhere; }
  .bk-stars { display: flex; gap: .12em; margin-top: auto; }
  .bk-stars svg { display: block; width: 1.35em; height: 1.35em; }
  @media (max-width: 760px) { .bk { font-size: 11px; } .bk-pages { grid-template-columns: 1fr; } }
`;

export class ChallengeBook {
  isOpen = false;
  private readonly onPick: (world: WorldId, stage: number) => void;
  private root: HTMLDivElement | null = null;
  private style: HTMLStyleElement | null = null;
  private readonly onKey = (e: KeyboardEvent): void => {
    if (!this.isOpen || e.key !== "Escape") return;
    // the book closes, and the game behind it is not left
    e.preventDefault();
    e.stopImmediatePropagation();
    this.close();
  };

  constructor(onPick: (world: WorldId, stage: number) => void) {
    this.onPick = onPick;
    if (typeof document === "undefined" || !document.body) return;
    this.style = document.createElement("style");
    this.style.textContent = CSS;
    document.head.appendChild(this.style);
    const root = document.createElement("div");
    root.className = "bk";
    root.addEventListener("pointerdown", (e) => {
      e.stopPropagation();
      if (e.target === root) this.close();
    });
    document.body.appendChild(root);
    this.root = root;
    window.addEventListener?.("keydown", this.onKey, true);
  }

  open(hereWorld: WorldId, hereStage: number, stars: (world: WorldId, stage: number) => number): void {
    const root = this.root;
    if (!root) return;
    const star = starIcon(true);
    let all = 0;
    let most = 0;
    let pages = "";
    for (const theme of WORLD_THEMES) {
      const colours = PAGE[theme.id];
      let sum = 0;
      let tiles = "";
      CHALLENGES[theme.id].forEach((challenge, i) => {
        const got = stars(theme.id, i);
        sum += got;
        const here = theme.id === hereWorld && i === hereStage;
        const name = challengeName(theme.id, challenge);
        tiles +=
          `<button type="button" class="bk-tile${here ? " here" : ""}" style="background:${colours.tile}" data-world="${theme.id}" data-stage="${i}" aria-label="${theme.shortName} ${i + 1}: ${name}">` +
          `<span class="bk-num">${i + 1}</span><span class="bk-pic">${buildingIcon(iconOf(challenge), theme.id)}</span>` +
          `<span class="bk-name">${name}</span><span class="bk-stars">${[1, 2, 3].map((n) => starIcon(n <= got)).join("")}</span></button>`;
      });
      const of = CHALLENGES[theme.id].length * 3;
      all += sum;
      most += of;
      pages += `<section class="bk-page" style="background:${colours.back};box-shadow:inset 0 0 0 .15em ${colours.edge}"><h3>${theme.name}<span>${star}${sum}/${of}</span></h3><div class="bk-tiles">${tiles}</div></section>`;
    }
    root.innerHTML =
      `<div class="bk-spread"><div class="bk-top"><h2>${L("Välj utmaning", "Pick a challenge")}</h2>` +
      `<div class="bk-sum">${star}${all}/${most}</div><button type="button" class="bk-close" aria-label="${L("Stäng", "Close")}">✕</button></div>` +
      `<div class="bk-pages">${pages}</div></div>`;
    root.querySelector(".bk-close")?.addEventListener("click", () => this.close());
    root.querySelectorAll<HTMLButtonElement>(".bk-tile").forEach((tile) =>
      tile.addEventListener("click", () => this.onPick(tile.dataset.world as WorldId, Number(tile.dataset.stage))),
    );
    root.classList.add("show");
    this.isOpen = true;
  }

  close(): void {
    this.isOpen = false;
    this.root?.classList.remove("show");
  }

  dispose(): void {
    this.close();
    if (typeof window !== "undefined") window.removeEventListener?.("keydown", this.onKey, true);
    this.root?.remove();
    this.style?.remove();
  }
}
