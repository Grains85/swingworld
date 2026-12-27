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
        badgeEmoji: "🌸",
        titleSv: "Körsbärsdalen",
        titleEn: "Sakura Valley",
        accent: "#f472b6",
        accentSoft: "rgba(244, 114, 182, 0.55)",
        bgTint: "rgba(28, 16, 26, 0.88)",
      },
      holes: OLD_HEATH_HOLES,
      ballColor: 0xffffff,
    });
  }
}
