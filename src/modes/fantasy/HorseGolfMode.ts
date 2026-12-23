import type { GameAudio } from "../../core/audio";
import type { ModeContext } from "../types";
import { FantasyCourseMode } from "./course/courseEngine";
import { HORSE_GOLF_HOLES } from "./course/realCourses/horseGolf";

// The 18 holes are built from a real course layout by scripts/import-real-layouts.mjs.
export { HORSE_GOLF_HOLES };


export class HorseGolfMode extends FantasyCourseMode {
  constructor(_audio: GameAudio, ctx: ModeContext) {
    super(ctx, {
      id: "horse-golf",
      aaaPreset: "countryside-golden",
      hudTheme: {
        worldClass: "horse-golf",
        badgeEmoji: "🐴",
        titleSv: "Hästgården",
        titleEn: "Pony Meadow",
        accent: "#fbbf24",
        accentSoft: "rgba(251, 191, 36, 0.24)",
        bgTint: "rgba(42, 28, 18, 0.72)",
      },
      holes: HORSE_GOLF_HOLES,
      ballColor: 0xfbbf24,
    });
  }
}
