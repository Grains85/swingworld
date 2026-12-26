import type { GameAudio } from "../../core/audio";
import type { ModeContext } from "../types";
import { FantasyCourseMode } from "./course/courseEngine";
import { CLIFF_COAST_HOLES } from "./course/realCourses/cliffCoast";

export { CLIFF_COAST_HOLES };

export class CliffCoastMode extends FantasyCourseMode {
  constructor(_audio: GameAudio, ctx: ModeContext) {
    super(ctx, {
      id: "cliff-coast",
      aaaPreset: "countryside-golden",
      hudTheme: {
        worldClass: "fantasy-cliff-coast",
        badgeEmoji: "🌊",
        titleSv: "Klippkusten",
        titleEn: "Clifftop Coast",
        accent: "#0ea5e9",
        accentSoft: "rgba(14, 165, 233, 0.55)",
        bgTint: "rgba(12, 24, 34, 0.88)",
      },
      holes: CLIFF_COAST_HOLES,
      ballColor: 0xffffff,
    });
  }
}
