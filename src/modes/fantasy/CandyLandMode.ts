import type { GameAudio } from "../../core/audio";
import type { ModeContext } from "../types";
import { FantasyCourseMode } from "./course/courseEngine";
import { CANDY_LAND_HOLES } from "./course/realCourses/candyLand";

// The 18 holes are built from a real course layout by scripts/import-real-layouts.mjs.
export { CANDY_LAND_HOLES };


export class CandyLandMode extends FantasyCourseMode {
  constructor(_audio: GameAudio, ctx: ModeContext) {
    super(ctx, {
      id: "candy-land",
      aaaPreset: "countryside-golden",
      hudTheme: {
        worldClass: "fg-candy",
        badgeEmoji: "🍬",
        titleSv: "Godislandet",
        titleEn: "Candy Land",
        accent: "#f472b6",
        accentSoft: "rgba(244, 114, 182, 0.36)",
        bgTint: "#281326",
      },
      holes: CANDY_LAND_HOLES,
      ballColor: 0xf472b6,
    });
  }
}

