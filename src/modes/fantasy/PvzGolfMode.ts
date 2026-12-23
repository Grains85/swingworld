import type { GameAudio } from "../../core/audio";
import type { ModeContext } from "../types";
import { FantasyCourseMode } from "./course/courseEngine";
import { PVZ_GOLF_HOLES } from "./course/realCourses/pvzGolf";

// The 18 holes are built from a real course layout by scripts/import-real-layouts.mjs.
export { PVZ_GOLF_HOLES };


export class PvzGolfMode extends FantasyCourseMode {
  constructor(_audio: GameAudio, ctx: ModeContext) {
    super(ctx, {
      id: "pvz-golf",
      aaaPreset: "stadium-day",
      hudTheme: {
        worldClass: "pvz-golf",
        badgeEmoji: "🌻",
        titleSv: "Zombieträdgården",
        titleEn: "Garden Links",
        accent: "#a3e635",
        accentSoft: "rgba(163, 230, 53, 0.24)",
        bgTint: "rgba(22, 46, 20, 0.72)",
      },
      holes: PVZ_GOLF_HOLES,
      ballColor: 0xa3e635,
    });
  }
}
