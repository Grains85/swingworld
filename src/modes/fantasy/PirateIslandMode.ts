import type { GameAudio } from "../../core/audio";
import type { ModeContext } from "../types";
import { FantasyCourseMode } from "./course/courseEngine";
import { PIRATE_ISLAND_HOLES } from "./course/realCourses/pirateIsland";

// The 18 holes are built from a real course layout by scripts/import-real-layouts.mjs.
export { PIRATE_ISLAND_HOLES };


export class PirateIslandMode extends FantasyCourseMode {
  constructor(_audio: GameAudio, ctx: ModeContext) {
    super(ctx, {
      id: "pirate-island",
      aaaPreset: "stadium-day",
      hudTheme: {
        worldClass: "fg-pirate",
        badgeEmoji: "🏴‍☠️",
        titleSv: "Piratön",
        titleEn: "Pirate Island",
        accent: "#38bdf8",
        accentSoft: "rgba(56, 189, 248, 0.34)",
        bgTint: "#0b2236",
      },
      holes: PIRATE_ISLAND_HOLES,
      waterSkipEnabled: true,
      ballColor: 0x38bdf8,
    });
  }
}

