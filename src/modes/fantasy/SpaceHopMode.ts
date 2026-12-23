import type { GameAudio } from "../../core/audio";
import type { ModeContext } from "../types";
import { FantasyCourseMode } from "./course/courseEngine";
import { SPACE_HOP_HOLES } from "./course/realCourses/spaceHop";

// The 18 holes are built from a real course layout by scripts/import-real-layouts.mjs.
export { SPACE_HOP_HOLES };


export class SpaceHopMode extends FantasyCourseMode {
  constructor(_audio: GameAudio, ctx: ModeContext) {
    super(ctx, {
      id: "space-hop",
      aaaPreset: "night-train",
      hudTheme: {
        worldClass: "fg-space",
        badgeEmoji: "🚀",
        titleSv: "Rymdhopp",
        titleEn: "Space Hop",
        accent: "#c084fc",
        accentSoft: "rgba(192, 132, 252, 0.36)",
        bgTint: "#0b1026",
      },
      holes: SPACE_HOP_HOLES,
      // No hidden gravity of its own: the ball flies in the gravity that is set in the round settings.
      // Moon gravity is what the course suggests (pre-selected the first time), not something it forces.
      ballColor: 0x38bdf8,
    });
  }
}

