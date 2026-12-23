import type { GameAudio } from "../../core/audio";
import type { ModeContext } from "../types";
import { FantasyCourseMode } from "./course/courseEngine";
import { PEBBLE_BEACH_HOLES } from "./course/realCourses/pebbleBeach";

export { PEBBLE_BEACH_HOLES };

export class PebbleBeachMode extends FantasyCourseMode {
  constructor(_audio: GameAudio, ctx: ModeContext) {
    super(ctx, {
      id: "pebble-beach",
      aaaPreset: "countryside-golden",
      defaultVisualStyle: "realistic",
      hudTheme: {
        worldClass: "fantasy-pebble-beach",
        badgeEmoji: "🌊",
        titleSv: "Pebble Beach",
        titleEn: "Pebble Beach",
        accent: "#0ea5e9",
        accentSoft: "rgba(14, 165, 233, 0.55)",
        bgTint: "rgba(12, 24, 34, 0.88)",
      },
      holes: PEBBLE_BEACH_HOLES,
      ballColor: 0xffffff,
    });
  }
}
