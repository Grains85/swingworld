import type { GameAudio } from "../../core/audio";
import type { ModeContext } from "../types";
import { FantasyCourseMode } from "./course/courseEngine";
import { AUTUMN_RIDGE_HOLES } from "./course/realCourses/autumnRidge";

// The 18 holes are built from a real course layout by scripts/import-real-layouts.mjs.
export { AUTUMN_RIDGE_HOLES };


export class AutumnRidgeMode extends FantasyCourseMode {
  constructor(_audio: GameAudio, ctx: ModeContext) {
    super(ctx, {
      id: "autumn-ridge",
      aaaPreset: "countryside-golden",
      defaultVisualStyle: "realistic",
      hudTheme: {
        worldClass: "fantasy-autumn-ridge",
        badgeEmoji: "🍁",
        titleSv: "Höstparken",
        titleEn: "Autumn Ridge",
        accent: "#d97706",
        accentSoft: "rgba(217, 119, 6, 0.55)",
        bgTint: "rgba(18, 26, 20, 0.88)",
      },
      holes: AUTUMN_RIDGE_HOLES,
      ballColor: 0xfef3c7,
    });
  }
}
