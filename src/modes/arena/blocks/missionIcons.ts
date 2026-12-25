/**
 * The pictures of the mission card: each kind of building as a little block drawing in its world's
 * own stone, and the star, the heart, the ball and the bang beside it. Drawn as SVG squares, so
 * they are as sharp on the 4 x 3 m screen as on a phone. Strings only: no DOM is needed to make them.
 */
import type { IconKind, TargetKind } from "./challenges";
import type { LandmarkKind, PowerBallId } from "./missions";
import type { WorldId } from "./worlds";

/** The boss: s the white of its eyes and teeth, p its brows, pupils and mouth. */
/** w wall, d wall in shade, a the gold or crystal trim, r roof, k a door or window. */
const BUILDINGS: Record<LandmarkKind, readonly string[]> = {
  arch: [
    "......a......",
    "..a.a.a.a.a..",
    "..wwwwwwwww..",
    "..wdwwwwwdw..",
    "..www...www..",
    "..wdw...wdw..",
    "..www...www..",
    "..wdw...wdw..",
    "..www...www..",
    "..wdw...wdw..",
    "..www...www..",
    "..www...www..",
  ],
  castle: [
    "a.a...a...a.a",
    "www..aaa..www",
    "www..rrr..www",
    "wdw..rdr..wdw",
    "www.wrrrw.www",
    "wwwwwwwwwwwww",
    "wdwwwdwdwwwdw",
    "wwwwwwwwwwwww",
    "wwwww.k.wwwww",
    "wdwwwkkkwwwdw",
    "wwwwwkkkwwwww",
    "wwwwwkkkwwwww",
  ],
  pyramid: [
    "......a......",
    ".....aaa.....",
    ".....wdw.....",
    "....wwwww....",
    "....wdwdw....",
    "...wwwwwww...",
    "...wdwdwdw...",
    "..wwwwwwwww..",
    "..wdwdwdwdw..",
    ".wwwwwwwwwww.",
    ".wdwdwkwdwdw.",
    "wwwwwwkwwwwww",
  ],
  village: [
    ".............",
    "..r..........",
    ".rrr.....a...",
    "rrrrr...aaa..",
    "rrrrr..aaaaa.",
    "wwwww..aaaaa.",
    "wdwdw..wwwww.",
    "wwwww..wdwdw.",
    "wwkww..wwwww.",
    "wwkww..wwkww.",
    "wwkww..wwkww.",
    ".............",
  ],
  windmill: [
    "r.....a.....r",
    ".r...aaa...r.",
    "..r..wdw..r..",
    "...r.www.r...",
    "....rwwwr....",
    ".....rar.....",
    "....rwwwr....",
    "...r.wdw.r...",
    "..r.wwwww.r..",
    ".r..wdwdw..r.",
    "r...wwwww...r",
    "....wwkww....",
  ],
  tower: [
    ".....a.a.....",
    "....a.a.a....",
    "...aaaaaaa...",
    "...wwwwwww...",
    "...wdwwwdw...",
    "....wwwww....",
    "....wdwdw....",
    "....wwwww....",
    "....wdwdw....",
    "....wwwww....",
    "....wwkww....",
    "....wwkww....",
  ],
  temple: [
    "......a......",
    ".....aaa.....",
    "...aaaaaaa...",
    ".wwwwwwwwwww.",
    ".wdwdwdwdwdw.",
    "..w.w.w.w.w..",
    "..w.w.w.w.w..",
    "..w.w.w.w.w..",
    "..w.w.w.w.w..",
    "..w.w.w.w.w..",
    ".wwwwwwwwwww.",
    "wdwdwdwdwdwdw",
  ],
  obelisks: [
    "...a.....a...",
    "..aaa...aaa..",
    "..www...www..",
    "..wdw...wdw..",
    "..www...www..",
    "..wdw...wdw..",
    "..www...www..",
    "..wdw...wdw..",
    "..www...www..",
    "..wdw...wdw..",
    ".wwwww.wwwww.",
    ".wdwdw.wdwdw.",
  ],
  bridge: [
    ".............",
    ".............",
    ".............",
    "a...a...a...a",
    "wwwwwwwwwwwww",
    "wdwdwdwdwdwdw",
    "www.......www",
    "ww...www...ww",
    "ww...wdw...ww",
    "ww...www...ww",
    "ww...wdw...ww",
    "ww...www...ww",
  ],
  boss: [
    "..a...a...a..",
    "..aa.aaa.aa..",
    "..wwwwwwwww..",
    "..ppwwwwwpp..",
    "..wppwwwppw..",
    "..wsswwwssw..",
    "..wspwwwpsw..",
    "..wwwwwwwww..",
    "aawspspspswaa",
    "wwwpppppppwww",
    "wwwwwwwwwwwww",
    "ww.........ww",
  ],
};

/** The challenges that are not buildings, in colours of their own. */
const TARGETS: Record<TargetKind, readonly string[]> = {
  balloons: [
    "..RRR........",
    ".RWRRR..YYY..",
    ".RRRRR.YWYYY.",
    ".RRRRR.YYYYY.",
    "..RRR..YYYYY.",
    "...R....YYY..",
    "...x.BBB.Y...",
    "...xBWBBBx...",
    "....BBBBBx...",
    "....BBBBBx...",
    ".....BBB.....",
    "......x......",
  ],
  rings: [
    "....YYYYY....",
    "...YY...YY...",
    "..YY.....YY..",
    ".YY.......YY.",
    ".YY.......YY.",
    ".YY..WWW..YY.",
    ".YY.WWWWW.YY.",
    ".YY.WWWWW.YY.",
    ".YY..WWW..YY.",
    "..YY.....YY..",
    "...YY...YY...",
    "....YYYYY....",
  ],
  bullseye: [
    "....RRRRR....",
    "..RRRRRRRRR..",
    ".RRWWWWWWWRR.",
    ".RWWWWWWWWWR.",
    "RRWWRRRRRWWRR",
    "RRWWRYYYRWWRR",
    "RRWWRYYYRWWRR",
    "RRWWRRRRRWWRR",
    ".RWWWWWWWWWR.",
    ".RRWWWWWWWRR.",
    "..RRRRRRRRR..",
    "....RRRRR....",
  ],
  cart: [
    ".............",
    ".....YYY.....",
    "..YY.YYY.YY..",
    ".YYYYYYYYYYY.",
    "OOOOOOOOOOOOO",
    ".OoOOoOOoOOO.",
    ".OOOOOOOOOOO.",
    ".OOoOOoOOoOO.",
    "..OOOOOOOOO..",
    ".KKK.....KKK.",
    ".KWK.....KWK.",
    ".KKK.....KKK.",
  ],
  domino: [
    "WWWW.........",
    "WRRW.........",
    "WWWW..WWW....",
    "WBBW..WYWW...",
    "WWWW..WWYW...",
    "WYYW...WWWW..",
    "WWWW...WBWW..",
    "WGGW....WWBW.",
    "WWWW....WWWW.",
    "WRRW.WWWWWWWW",
    "WWWW.WRWBWYWW",
    "WWWW.WWWWWWWW",
  ],
  longshot: [
    ".........K...",
    ".........KRR.",
    ".........KRRR",
    "...WW....KRR.",
    "..WWWW...K...",
    "..WWWW...K...",
    "...WW....K...",
    ".x.......K...",
    "x........K...",
    ".........K...",
    "CCCCCCCCCCCCC",
    "CCCCCCCCCCCCC",
  ],
};
const TARGET_COLOURS: Record<string, string> = {
  R: "#ff4a4a", Y: "#ffd21f", B: "#3aa0ff", G: "#5be04a", W: "#ffffff", K: "#2b3242", O: "#a8632f", o: "#7c451d", x: "#cbd5e1", C: "#4ef4ff",
};

type Stone = { w: string; d: string; a: string; r: string; k: string };

const STONE: Record<WorldId, Stone> = {
  "gron-borg": { w: "#a3a5b0", d: "#787a86", a: "#f7c948", r: "#c08f4c", k: "#2a2c36" },
  "oken-pyramider": { w: "#cf7f5a", d: "#9c5437", a: "#ffd84a", r: "#f0dc98", k: "#5a4320" },
  isrike: { w: "#74b9ea", d: "#3f82bd", a: "#e8fbff", r: "#f1f9ff", k: "#1f5a80" },
  lavaborg: { w: "#5d4d7c", d: "#3a2f52", a: "#55f0ff", r: "#f7c948", k: "#170f24" },
};

function pixels(rows: readonly string[], colours: Record<string, string>, label: string): string {
  const width = Math.max(...rows.map((row) => row.length));
  let cells = "";
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const fill = colours[row[x]];
      // a hair over one square, so that no seam shows between two when the picture is scaled
      if (fill) cells += `<rect x="${x}" y="${y}" width="1.03" height="1.03" fill="${fill}"/>`;
    }
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${rows.length}" shape-rendering="crispEdges" role="img" aria-label="${label}">${cells}</svg>`;
}

/** A building of this kind, in the stone of its world. */
export function buildingIcon(kind: IconKind | undefined, worldId: WorldId): string {
  const drawn = TARGETS[kind as TargetKind];
  if (drawn) return pixels(drawn, TARGET_COLOURS, kind ?? "");
  const stone = { ...(STONE[worldId] ?? STONE["gron-borg"]), s: "#ffffff", p: worldId === "lavaborg" ? "#f7c948" : "#1b1626" };
  return pixels(BUILDINGS[(kind ?? "tower") as LandmarkKind] ?? BUILDINGS.tower, stone, kind ?? "tower");
}

const STAR = [
  ".....k.....",
  "....kyk....",
  "....kyk....",
  "kkkkyyykkkk",
  "kyyyyyyyyyk",
  ".kyyyyyyyk.",
  "..kyyyyyk..",
  "..kyyyyyk..",
  ".kyyykyyyk.",
  ".kykk.kkyk.",
  "kkk.....kkk",
];

/** A star: gold when it is earned or still to be had, hollow when it is lost. */
export function starIcon(on: boolean): string {
  return pixels(
    STAR,
    on ? { y: "#ffd21f", k: "#7a4b00" } : { y: "rgba(255,255,255,0.14)", k: "rgba(255,255,255,0.42)" },
    on ? "star" : "no star",
  );
}

const HEART = [
  ".kk...kk.",
  "krrk.krrk",
  "krwrkrrrk",
  "krrrrrrrk",
  ".krrrrrk.",
  "..krrrk..",
  "...krk...",
  "....k....",
];

export function heartIcon(): string {
  return pixels(HEART, { r: "#ff4a4a", w: "#ffc2c2", k: "#5a0b12" }, "life");
}

const BALL = [
  "..kkkk..",
  ".kwwwwk.",
  "kwwwwwgk",
  "kwwwwwgk",
  "kwwwwggk",
  "kwwgggsk",
  ".kggssk.",
  "..kkkk..",
];

export function ballIcon(): string {
  return pixels(BALL, { w: "#ffffff", g: "#dfe6ee", s: "#b9c4d2", k: "#243042" }, "ball");
}

const BANG = [
  "....o...o....",
  ".o..oo.oo..o.",
  ".oo.oyoyo.oo.",
  "..oooyyyooo..",
  "ooyyyywyyyyoo",
  ".ooyywwwyyoo.",
  "..oyywwwyyo..",
  ".ooyywwwyyoo.",
  "ooyyyywyyyyoo",
  "..oooyyyooo..",
  ".oo.oyoyo.oo.",
  ".o..oo.oo..o.",
  "....o...o....",
];

export function bangIcon(): string {
  return pixels(BANG, { o: "#ff5a1f", y: "#ffd21f", w: "#fff7c2" }, "bang");
}

const ARROW = [
  "..........k....",
  "..........kk...",
  "kkkkkkkkkkkyk..",
  "kyyyyyyyyyyyyk.",
  "kyyyyyyyyyyyyyk",
  "kyyyyyyyyyyyyk.",
  "kkkkkkkkkkkyk..",
  "..........kk...",
  "..........k....",
];

/** The arrow between the pictures of "ball, building, bang". */
export function arrowIcon(): string {
  return pixels(ARROW, { y: "#ffffff", k: "#1a2432" }, "then");
}

const GOLD_BLOCK = ["kkkkkkkk", "kwyyyyyk", "kyyyyyok", "kyyyyyok", "kyyyyyok", "kyyyyyok", "kyoooook", "kkkkkkkk"];

/** A block of gold: what the power ball is made of. */
export function goldIcon(): string {
  return pixels(GOLD_BLOCK, { y: "#ffd21f", w: "#fff7c2", o: "#d99a12", k: "#7a4b00" }, "gold");
}

const POWER: Record<PowerBallId, readonly string[]> = {
  bomb: [
    "........oy..",
    ".......b.oy.",
    "......b.....",
    "...kkkbk....",
    "..kkkkkkkk..",
    ".kkwwkkkkkk.",
    ".kwwkkkkkkk.",
    ".kwkkkkkkkk.",
    ".kkkkkkkkkk.",
    ".kkkkkkkkkk.",
    "..kkkkkkkk..",
    "....kkkk....",
  ],
  giant: [
    "...kkkkkk...",
    "..kwwwwwwk..",
    ".kwwwwwwwgk.",
    "kwwgwwgwwwgk",
    "kwwwwwwwwwgk",
    "kwgwwgwwgwgk",
    "kwwwwwwwwwgk",
    "kwwgwwgwwggk",
    "kwwwwwwwgggk",
    ".kwwwwwgggk.",
    "..kggggggk..",
    "...kkkkkk...",
  ],
  cluster: [
    "....kkkk....",
    "...krwrrk...",
    "...krrrrk...",
    "...krrrrk...",
    "....kkkk....",
    ".kkkk..kkkk.",
    "kywyykkbwbbk",
    "kyyyykkbbbbk",
    "kyyyykkbbbbk",
    ".kkkk..kkkk.",
    "............",
  ],
};
const POWER_COLOURS: Record<PowerBallId, Record<string, string>> = {
  bomb: { k: "#2b2f3d", w: "#b9c4d2", b: "#c08f4c", o: "#ff5a1f", y: "#ffd21f" },
  giant: { k: "#243042", w: "#ffffff", g: "#c9d3df" },
  cluster: { k: "#1b2230", w: "#ffffff", r: "#ff4a4a", y: "#ffd21f", b: "#3aa0ff" },
};

export function powerIcon(id: PowerBallId): string {
  return pixels(POWER[id], POWER_COLOURS[id], id);
}

/** Each drawing's rows, for the test that they are drawn square. */
export const ICON_ROWS: Record<string, readonly string[]> = { ...BUILDINGS, ...TARGETS, STAR, HEART, BALL, BANG, ARROW, GOLD_BLOCK, ...POWER };
