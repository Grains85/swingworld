import type { GameAudio } from "../../core/audio";
import type { ModeContext } from "../types";
import { FantasyCourseMode } from "./course/courseEngine";
import { ST_ANDREWS_HOLES } from "./course/realCourses/stAndrews";

export { ST_ANDREWS_HOLES };

export class StAndrewsMode extends FantasyCourseMode {
  constructor(_audio: GameAudio, ctx: ModeContext) {
    super(ctx, {
      id: "st-andrews",
      aaaPreset: "countryside-golden",
      defaultVisualStyle: "realistic",
      hudTheme: {
        worldClass: "fantasy-st-andrews",
        badgeEmoji: "🏴󠁧󠁢󠁳󠁣󠁴󠁿",
        titleSv: "St Andrews Old Course",
        titleEn: "St Andrews Old Course",
        accent: "#10b981",
        accentSoft: "rgba(16, 185, 129, 0.55)",
        bgTint: "rgba(14, 26, 22, 0.88)",
      },
      holes: ST_ANDREWS_HOLES,
      ballColor: 0xffffff,
    });
  }
}
