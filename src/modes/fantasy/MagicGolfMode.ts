import type { GameAudio } from "../../core/audio";
import type { ModeContext } from "../types";
import { FantasyCourseMode } from "./course/courseEngine";
import { MAGIC_GOLF_HOLES } from "./course/realCourses/magicGolf";

// The 18 holes are built from a real course layout by scripts/import-real-layouts.mjs.
export { MAGIC_GOLF_HOLES };


export class MagicGolfMode extends FantasyCourseMode {
  constructor(_audio: GameAudio, ctx: ModeContext) {
    super(ctx, {
      id: "magic-golf",
      aaaPreset: "countryside-golden",
      hudTheme: {
        worldClass: "fg-magic",
        badgeEmoji: "🏰",
        titleSv: "Magiska Äventyrsgolfen",
        titleEn: "Magical Adventure Golf",
        accent: "#facc15",
        accentSoft: "rgba(250, 204, 21, 0.34)",
        bgTint: "#132a1b",
      },
      holes: MAGIC_GOLF_HOLES,
      ballColor: 0xfef08a,
    });
  }
}

