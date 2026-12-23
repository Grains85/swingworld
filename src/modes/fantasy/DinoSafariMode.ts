import type { GameAudio } from "../../core/audio";
import type { ModeContext } from "../types";
import { FantasyCourseMode } from "./course/courseEngine";
import { DINO_SAFARI_HOLES } from "./course/realCourses/dinoSafari";

// The 18 holes are built from a real course layout by scripts/import-real-layouts.mjs.
export { DINO_SAFARI_HOLES };


export class DinoSafariMode extends FantasyCourseMode {
  constructor(_audio: GameAudio, ctx: ModeContext) {
    super(ctx, {
      id: "dino-safari",
      aaaPreset: "countryside-golden",
      hudTheme: {
        worldClass: "fg-dino",
        badgeEmoji: "🦕",
        titleSv: "Dino-Safari",
        titleEn: "Dino Safari",
        accent: "#4ade80",
        accentSoft: "rgba(74, 222, 128, 0.34)",
        bgTint: "#102819",
      },
      holes: DINO_SAFARI_HOLES,
      ballColor: 0x86efac,
    });
  }
}

