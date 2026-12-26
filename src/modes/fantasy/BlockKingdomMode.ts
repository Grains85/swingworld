import type { GameAudio } from "../../core/audio";
import type { ModeContext } from "../types";
import { FantasyCourseMode } from "./course/courseEngine";
import { BLOCK_KINGDOM_HOLES as REAL_LAYOUT_HOLES } from "./course/realCourses/blockKingdom";
import { withBlockWorld } from "./course/blockField";

/**
 * Blockriket: 18 holes through a kingdom built of blocks. A castle, towers, a river bridge, a harbour, caves,
 * volcanoes, a desert temple, mesas and islands in the sky. Plays in all four looks (Block, Sommar, Höst, Tecknat).
 */
// The 18 holes are built from a real course layout by scripts/import-real-layouts.mjs.
// ...and each hole is then set in a Block World of its own: a biome, a tee on a tower (blockField.ts).
export const BLOCK_KINGDOM_HOLES = withBlockWorld(REAL_LAYOUT_HOLES, "block-kingdom");


export class BlockKingdomMode extends FantasyCourseMode {
  constructor(_audio: GameAudio, ctx: ModeContext) {
    super(ctx, {
      id: "block-kingdom",
      aaaPreset: "blocks-fantasy",
      hudTheme: {
        worldClass: "fantasy-block-kingdom",
        badgeEmoji: "⛏️",
        titleSv: "Blockriket",
        titleEn: "Block Kingdom",
        accent: "#10b981",
        accentSoft: "rgba(16, 185, 129, 0.35)",
        bgTint: "rgba(14, 30, 22, 0.86)",
      },
      holes: BLOCK_KINGDOM_HOLES,
      ballColor: 0xffffff,
    });
  }
}
