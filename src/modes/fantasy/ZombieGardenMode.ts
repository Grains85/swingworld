import type { GameAudio } from "../../core/audio";
import type { ModeContext } from "../types";
import { FantasyCourseMode } from "./course/courseEngine";
import { ZOMBIE_GARDEN_HOLES } from "./course/realCourses/zombieGarden";

// The 18 holes are built from a real course layout by scripts/import-real-layouts.mjs.
export { ZOMBIE_GARDEN_HOLES };


export class ZombieGardenMode extends FantasyCourseMode {
  constructor(_audio: GameAudio, ctx: ModeContext) {
    super(ctx, {
      id: "zombie-garden",
      aaaPreset: "stadium-day",
      hudTheme: {
        worldClass: "zombie-garden",
        badgeEmoji: "🌻",
        titleSv: "Zombieträdgården",
        titleEn: "Garden Links",
        accent: "#a3e635",
        accentSoft: "rgba(163, 230, 53, 0.24)",
        bgTint: "rgba(22, 46, 20, 0.72)",
      },
      holes: ZOMBIE_GARDEN_HOLES,
      ballColor: 0xa3e635,
    });
  }
}
