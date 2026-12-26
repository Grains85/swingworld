import type { GameAudio } from "../../core/audio";
import type { ModeContext } from "../types";
import { FantasyCourseMode } from "./course/courseEngine";
import { OLD_HEATH_HOLES } from "./course/realCourses/oldHeath";

export { OLD_HEATH_HOLES };

export class OldHeathMode extends FantasyCourseMode {
  constructor(_audio: GameAudio, ctx: ModeContext) {
    super(ctx, {
      id: "old-heath",
      aaaPreset: "countryside-golden",
      hudTheme: {
        worldClass: "fantasy-old-heath",
        badgeEmoji: "🏴󠁧󠁢󠁳󠁣󠁴󠁿",
        titleSv: "Gamla Heden",
        titleEn: "The Old Heath",
        accent: "#10b981",
        accentSoft: "rgba(16, 185, 129, 0.55)",
        bgTint: "rgba(14, 26, 22, 0.88)",
      },
      holes: OLD_HEATH_HOLES,
      ballColor: 0xffffff,
    });
  }
}
