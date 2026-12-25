/**
 * The four bosses, one in every world and none like another: a stone troll, a giant cobra, an ice
 * mammoth and a lava dragon. Each is drawn in slices from the front to the back, top row first;
 * the world builds it from them (worldBuilder.prepareBoss) and the card and the book draw its
 * picture from the same slices (bossRows), so that a boss always looks like itself.
 *
 * w hide, a crown (horns, crystals, markings), b brow, s white (eyes, teeth, tusks), p pupil,
 * m the dark of the mouth, y a glowing eye, g fire, T dynamite.
 */
import { Block, type BlockId, type WorldId } from "./worlds";

export type BossModel = {
  slices: readonly (readonly string[])[];
  blocks: Record<string, BlockId>;
  /** The same in the picture. */
  colours: Record<string, string>;
};

const times = <T>(n: number, slice: T): T[] => Array.from({ length: n }, () => slice);

const TROLL_BACK = [
  "...a...a...a...",
  "...aa.aaa.aa...",
  ...times(9, "...wwwwwwwww..."),
];
const TROLL_FISTS = [...times(7, "..............."), "aa...........aa", ...times(3, "ww...........ww")];

const COBRA_COIL = [...times(7, "............."), "....wwwww....", "..wwwwwwwww..", ".waawwwwwaaw.", ".wwwwwwwwwww."];

const MAMMOTH_BODY = [
  "....wawawaw....",
  ...times(7, "...wwwwwwwww..."),
  ...times(2, "...www...www..."),
];

const DRAGON_BODY = [
  ...times(3, "..................."),
  ".........a.........",
  "........aaa........",
  "......wwwwwww......",
  ...times(5, ".....wwwwwwwww....."),
];

export const BOSSES: Record<WorldId, BossModel> = {
  // a square head with fists before it, and dynamite between its teeth
  "gron-borg": {
    slices: [
      TROLL_FISTS,
      TROLL_FISTS,
      [
        "...a...a...a...",
        "...aa.aaa.aa...",
        "...wwwwwwwww...",
        "...bbwwwwwbb...",
        "...wbbwwwbbw...",
        "...wsswwwssw...",
        "...wspwwwpsw...",
        "...wwwwwwwww...",
        "...wsmsmsmsw...",
        "...wmmmTmmmw...",
        "...wwwwwwwww...",
      ],
      ...times(4, TROLL_BACK),
    ],
    blocks: { w: Block.COBBLE, a: Block.GOLD, b: Block.OBSIDIAN, s: Block.BONE, p: Block.OBSIDIAN, m: Block.OBSIDIAN, T: Block.TNT },
    colours: { w: "#a3a5b0", a: "#f7c948", b: "#1b1626", s: "#ffffff", p: "#1b1626", m: "#1b1626", T: "#ff4a3a" },
  },
  // reared up out of its coils, with its hood spread and two long teeth
  "oken-pyramider": {
    slices: [
      [
        ".............",
        "....wwwww....",
        "....wwwww....",
        "....spwps....",
        "....wwwww....",
        "....smTms....",
        "....s...s....",
        ".....aaa.....",
        ".....www.....",
        "..wwwaaawww..",
        "..wwwwwwwww..",
      ],
      [
        "....wwwww....",
        "..wwwwwwwww..",
        ".wwwwwwwwwww.",
        "waawwwwwwwaaw",
        "waawwwwwwwaaw",
        "waawwwwwwwaaw",
        "..wwwwwwwww..",
        "....wwwww....",
        "....wwTww....",
        "..wwwwwwwww..",
        ".wwwwwwwwwww.",
      ],
      [
        "....wwwww....",
        "..wwwwwwwww..",
        ".wwwwwwwwwww.",
        ...times(3, "wwwwwwwwwwwww"),
        "..wwwwwwwww..",
        "....wwwww....",
        "....wwwww....",
        ".wwwwwwwwwww.",
        "wwwwwwwwwwwww",
      ],
      COBRA_COIL,
      COBRA_COIL,
      [...times(9, "............."), "...wwwwwww...", "..wwwwwwwww.."],
    ],
    blocks: { w: Block.LEAVES, a: Block.GOLD, b: Block.OBSIDIAN, s: Block.BONE, p: Block.OBSIDIAN, m: Block.OBSIDIAN, T: Block.TNT },
    colours: { w: "#4aa83c", a: "#f7c948", b: "#1b1626", s: "#ffffff", p: "#1b1626", m: "#5a0b12", T: "#ff4a3a" },
  },
  // brown and shaggy on the snow, tusks and trunk before it, ice along its back
  isrike: {
    slices: [
      [
        ...times(4, "..............."),
        "......www......",
        ".s....www....s.",
        ".ss...www...ss.",
        "..sss.www.sss..",
        "......www......",
        "......www......",
      ],
      [
        "....aaaaaaa....",
        "...wwwwwwwww...",
        ".wwwwwwwwwwwww.",
        "wwwwbbwwwbbwwww",
        "wwwwspwwwpswwww",
        "wsswwwwwwwwwssw",
        ".wswwTwwwTwwsw.",
        "...wwwwwwwww...",
        "...www...www...",
        "...www...www...",
      ],
      [
        "....waaaaaw....",
        "...wwwwwwwww...",
        ".wwwwwwwwwwwww.",
        ...times(2, "wwwwwwwwwwwwwww"),
        ".wwwwwwwwwwwww.",
        ...times(2, "...wwwwwwwww..."),
        ...times(2, "...www...www..."),
      ],
      ...times(3, MAMMOTH_BODY),
    ],
    blocks: { w: Block.FUR, a: Block.CRYSTAL, b: Block.OBSIDIAN, s: Block.BONE, p: Block.OBSIDIAN, m: Block.OBSIDIAN, T: Block.TNT },
    colours: { w: "#94602f", a: "#8df0ff", b: "#2a1708", s: "#ffffff", p: "#1b1626", m: "#2a1708", T: "#ff4a3a" },
  },
  // wings out, horns up, fire in its belly
  lavaborg: {
    slices: [
      [
        ...times(5, "..................."),
        "......wgwwwgw......",
        "......smsTsms......",
        "......wwwwwww......",
        ".......wwwww.......",
        ".......wwwww.......",
        "......wwwwwww......",
      ],
      [
        "....a.........a....",
        "....aa.......aa....",
        ".....awwwwwwwa.....",
        "......wwwwwww......",
        "......yywwwyy......",
        "......wwwwwww......",
        "......wwwwwww......",
        "......wwwwwww......",
        ".....wwgggggww.....",
        ".....wwggTggww.....",
        ".....wwwwwwwww.....",
      ],
      [
        "w.................w",
        "ww...............ww",
        "wgw...wwwwwww...wgw",
        "wggw..wwwwwww..wggw",
        "wgwgwwwwwwwwwwwgwgw",
        "wggwgwwwwwwwwwgwggw",
        "wgwwwwwwwwwwwwwwwgw",
        "ww.ww.wwwwwww.ww.ww",
        "w....wwwwwwwww....w",
        "w....wwwwwwwww....w",
        "w....wwwwwwwww....w",
      ],
      DRAGON_BODY,
      DRAGON_BODY,
    ],
    blocks: { w: Block.SCALES, a: Block.GOLD, y: Block.CRYSTAL, s: Block.BONE, m: Block.MAGMA, g: Block.MAGMA, T: Block.TNT },
    colours: { w: "#d23a30", a: "#f7c948", y: "#7df4ff", s: "#ffffff", m: "#ff5a1f", g: "#ff7a24", T: "#ff4a3a" },
  },
};
/** The boss as it is seen from the front. */
export function bossRows(model: BossModel): string[] {
  return model.slices[0].map((row, y) =>
    [...row].map((_, x) => model.slices.map((slice) => slice[y][x]).find((c) => c !== ".") ?? ".").join(""),
  );
}
